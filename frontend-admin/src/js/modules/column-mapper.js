/**
 * 列映射识别模块
 * 在原 statistics.identifyColumns 的硬编码关键词匹配基础上升级：
 *  1. 基于别名表做精确/包含/归一化匹配，输出 0~1 的置信度；
 *  2. 结合前若干行数据内容采样（数值列、日期列）做二次校验；
 *  3. 显式处理"部门 vs 单位"这类近形字段——"部门"精确命中优先级最高，
 *     "单位/计量单位"只映射到 unit 字段，不参与 department 候选；
 *  4. 支持用户手动覆盖：applyManualMapping 将用户选择固化回 mapping.fields；
 *  5. 支持应用历史分析方案中保存的列名规则（scheme.columnMappingRules）。
 */

const ColumnMapper = (function () {

  function normalize(s) {
    return String(s == null ? '' : s)
      .trim()
      .toLowerCase()
      .replace(/[\s_\-()（）\[\]【】]/g, '');
  }

  function scoreAlias(header, aliases) {
    const n = normalize(header);
    if (!n) return 0;
    let best = 0;
    for (const alias of aliases) {
      const a = normalize(alias);
      if (!a) continue;
      if (n === a) { best = Math.max(best, 1); continue; }
      if (n.includes(a) || a.includes(n)) {
        const shorter = Math.min(n.length, a.length);
        const longer = Math.max(n.length, a.length);
        best = Math.max(best, 0.7 * shorter / longer + 0.2);
      }
    }
    return Math.min(best, 1);
  }

  function isNumericColumn(rows, colIndex, sampleSize) {
    if (colIndex === -1 || !rows || rows.length === 0) return 0;
    let numeric = 0;
    let total = 0;
    const limit = Math.min(sampleSize || 10, rows.length);
    for (let i = 0; i < limit; i++) {
      const v = rows[i] && rows[i][colIndex];
      if (v === '' || v === null || v === undefined) continue;
      total++;
      if (typeof v === 'number') { numeric++; continue; }
      const cleaned = String(v).replace(/[,，￥$\s]/g, '');
      if (cleaned !== '' && !isNaN(parseFloat(cleaned)) && isFinite(cleaned)) numeric++;
    }
    return total === 0 ? 0 : numeric / total;
  }

  function isDateColumn(rows, colIndex, sampleSize) {
    if (colIndex === -1 || !rows || rows.length === 0) return 0;
    let dateLike = 0;
    let total = 0;
    const limit = Math.min(sampleSize || 10, rows.length);
    const dateRe = /\d{4}[-\/年]\d{1,2}([-\/月]\d{1,2})?/;
    for (let i = 0; i < limit; i++) {
      const v = rows[i] && rows[i][colIndex];
      if (v === '' || v === null || v === undefined) continue;
      total++;
      if (typeof v === 'number' && v > 20000 && v < 80000) { dateLike++; continue; }
      if (typeof v === 'string' && dateRe.test(v)) dateLike++;
    }
    return total === 0 ? 0 : dateLike / total;
  }

  function autoMap(headers, dataRows, options) {
    options = options || {};
    const fields = DataContract.STANDARD_FIELDS;
    const mapping = DataContract.createColumnMapping();
    const usedIndices = new Set();

    const candidates = {};
    fields.forEach(f => { candidates[f.key] = []; });

    headers.forEach((header, index) => {
      fields.forEach(f => {
        let score = scoreAlias(header, f.aliases);
        if (f.key === 'unit' && normalize(header) === '部门') score = 0;
        if (f.key === 'department' && normalize(header) === '单位') score = 0;
        if (f.key === 'department' && normalize(header) === '计量单位') score = 0;
        if (score > 0) {
          candidates[f.key].push({ index, score, header, matchedBy: 'alias' });
        }
      });
    });

    if (dataRows && dataRows.length > 0) {
      headers.forEach((header, index) => {
        const numScore = isNumericColumn(dataRows, index, 10);
        const dateScore = isDateColumn(dataRows, index, 10);
        if (numScore >= 0.7) {
          ['quantity', 'unitPrice', 'amount'].forEach(k => {
            if (!candidates[k].some(c => c.index === index)) {
              candidates[k].push({ index, score: 0.3 * numScore, header, matchedBy: 'content' });
            }
          });
        }
        if (dateScore >= 0.7) {
          if (!candidates.date.some(c => c.index === index)) {
            candidates.date.push({ index, score: 0.3 * dateScore, header, matchedBy: 'content' });
          }
        }
      });
    }

    const fieldOrder = ['department', 'itemName', 'amount', 'quantity', 'date', 'unit', 'unitPrice', 'specification', 'category'];
    fieldOrder.forEach(key => {
      const list = candidates[key]
        .filter(c => !usedIndices.has(c.index))
        .sort((a, b) => b.score - a.score);
      if (list.length > 0 && list[0].score >= 0.5) {
        const best = list[0];
        mapping.fields[key] = {
          index: best.index,
          matchedBy: best.matchedBy,
          confidence: Math.round(best.score * 100) / 100,
          originalName: best.header
        };
        usedIndices.add(best.index);
      }
    });

    headers.forEach((header, index) => {
      if (!usedIndices.has(index)) {
        mapping.unmapped.push({ index, header: header || `列${index + 1}` });
      }
    });

    fields.forEach(f => {
      if (f.required && mapping.fields[f.key].index === -1) {
        mapping.warnings.push(`未识别到必填列：${f.label}`);
      }
    });

    let totalConf = 0;
    let mappedCount = 0;
    fields.forEach(f => {
      if (mapping.fields[f.key].index !== -1) {
        totalConf += mapping.fields[f.key].confidence;
        mappedCount++;
      }
    });
    mapping.confidence = mappedCount === 0 ? 0 : Math.round((totalConf / mappedCount) * 100) / 100;
    mapping.confirmed = false;

    if (options.schemeRules && typeof options.schemeRules === 'object') {
      applySchemeRules(mapping, headers, options.schemeRules);
    }

    return mapping;
  }

  function applySchemeRules(mapping, headers, rules) {
    if (!rules) return mapping;
    Object.keys(rules).forEach(key => {
      const preferred = rules[key];
      if (!preferred) return;
      const idx = headers.findIndex(h => normalize(h) === normalize(preferred));
      if (idx !== -1) {
        Object.keys(mapping.fields).forEach(k => {
          if (mapping.fields[k].index === idx && k !== key) {
            mapping.fields[k] = { index: -1, matchedBy: null, confidence: 0, originalName: null };
          }
        });
        mapping.fields[key] = {
          index: idx,
          matchedBy: 'scheme',
          confidence: 1,
          originalName: headers[idx]
        };
      }
    });
    return mapping;
  }

  function applyManualMapping(mapping, manualSelections, headers) {
    if (!manualSelections) return mapping;
    const usedIndices = new Set();
    Object.keys(manualSelections).forEach(key => {
      const idx = manualSelections[key];
      if (idx === -1 || idx === '-1' || idx === '' || idx === null || idx === undefined) {
        mapping.fields[key] = { index: -1, matchedBy: null, confidence: 0, originalName: null };
      } else {
        const numIdx = Number(idx);
        Object.keys(mapping.fields).forEach(k => {
          if (mapping.fields[k].index === numIdx && k !== key) {
            mapping.fields[k] = { index: -1, matchedBy: null, confidence: 0, originalName: null };
          }
        });
        const originalName = (headers && headers[numIdx] != null) ? headers[numIdx] : null;
        mapping.fields[key] = {
          index: numIdx,
          matchedBy: 'manual',
          confidence: 1,
          originalName: originalName
        };
        usedIndices.add(numIdx);
      }
    });
    mapping.confirmed = true;
    mapping.confidence = 1;
    mapping.warnings = [];
    DataContract.STANDARD_FIELDS.forEach(f => {
      if (f.required && mapping.fields[f.key].index === -1) {
        mapping.warnings.push(`未识别到必填列：${f.label}`);
      }
    });
    return mapping;
  }

  function toLegacyIndexMap(mapping) {
    const legacy = {};
    Object.keys(mapping.fields).forEach(key => {
      legacy[key] = mapping.fields[key].index;
    });
    return legacy;
  }

  /**
   * 回放校验：将方案中保存的 columnMappingRules 与当前文件的 headers 比对，
   * 返回每个标准字段的命中情况，用于提示用户哪些规则在新文件中找不到对应列。
   * @param {Array<string>} headers - 当前文件表头
   * @param {Object} rules - 方案中的 columnMappingRules（字段key→源列名）
   * @returns {Object} { matched: {key: index}, missing: [{key, expectedName}], warnings: string[] }
   */
  function validateSchemeReplay(headers, rules) {
    const matched = {};
    const missing = [];
    const warnings = [];
    if (!rules) return { matched, missing, warnings };

    const normalizedHeaders = (headers || []).map(h => ({ original: h, norm: normalize(h) }));

    Object.keys(rules).forEach(key => {
      const expected = rules[key];
      if (!expected) return;
      const expectedNorm = normalize(expected);
      const hit = normalizedHeaders.findIndex(h => h.norm === expectedNorm);
      if (hit !== -1) {
        matched[key] = hit;
      } else {
        missing.push({ key, expectedName: expected });
        const fieldDef = DataContract.STANDARD_FIELDS.find(f => f.key === key);
        const label = fieldDef ? fieldDef.label : key;
        warnings.push(`方案中的"${label}"列（${expected}）在当前文件中未找到`);
      }
    });

    return { matched, missing, warnings };
  }

  return {
    normalize,
    scoreAlias,
    isNumericColumn,
    isDateColumn,
    autoMap,
    applyManualMapping,
    applySchemeRules,
    validateSchemeReplay,
    toLegacyIndexMap
  };
})();

if (typeof window !== 'undefined') {
  window.ColumnMapper = ColumnMapper;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ColumnMapper;
}
