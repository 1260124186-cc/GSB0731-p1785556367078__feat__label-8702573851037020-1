/**
 * 列映射模块
 * 基于置信度的表头自动识别，支持歧义检测、手动修正和分析方案复用
 * 与 statistics.identifyColumns 语义保持一致（区分"部门"与"单位"）
 */

class ColumnMapper {
  constructor(plan) {
    this.plan = plan || null;
  }

  getPatterns(fieldKey) {
    if (this.plan && this.plan.columnPatterns && this.plan.columnPatterns[fieldKey]) {
      return this.plan.columnPatterns[fieldKey];
    }
    const field = DataContract.STANDARD_FIELDS.find(f => f.key === fieldKey);
    return field ? field.aliases : [];
  }

  normalize(value) {
    return String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, '');
  }

  scoreHeader(header, aliases) {
    const h = this.normalize(header);
    if (!h) return { confidence: 0, alias: '' };

    let best = 0;
    let bestAlias = '';

    for (const alias of aliases) {
      const a = this.normalize(alias);
      if (!a) continue;

      if (h === a) {
        if (1.0 > best) { best = 1.0; bestAlias = alias; }
      } else if (h.includes(a)) {
        if (0.82 > best) { best = 0.82; bestAlias = alias; }
      } else if (a.length >= 2 && a.includes(h)) {
        if (0.6 > best) { best = 0.6; bestAlias = alias; }
      }
    }

    return { confidence: Math.round(best * 100) / 100, alias: bestAlias };
  }

  detect(headers) {
    const mapping = DataContract.createEmptyMapping();
    const assigned = new Set();

    const columnScores = headers.map((header, colIndex) => {
      const scores = {};
      DataContract.STANDARD_FIELDS.forEach(field => {
        const patterns = this.getPatterns(field.key);
        const { confidence, alias } = this.scoreHeader(header, patterns);
        scores[field.key] = { confidence, alias };
      });
      return { colIndex, header, scores };
    });

    const candidates = [];
    columnScores.forEach(col => {
      DataContract.STANDARD_FIELDS.forEach(field => {
        const s = col.scores[field.key];
        if (s.confidence >= 0.6) {
          candidates.push({
            field: field.key,
            colIndex: col.colIndex,
            header: col.header,
            confidence: s.confidence,
            alias: s.alias
          });
        }
      });
    });

    candidates.sort((a, b) => b.confidence - a.confidence);

    for (const cand of candidates) {
      if (assigned.has(cand.colIndex)) continue;
      if (mapping[cand.field].index !== -1) continue;
      mapping[cand.field] = {
        index: cand.colIndex,
        confidence: cand.confidence,
        header: String(cand.header),
        alias: cand.alias
      };
      assigned.add(cand.colIndex);
    }

    const ambiguous = [];
    const missing = [];

    DataContract.STANDARD_FIELDS.forEach(field => {
      const m = mapping[field.key];
      if (m.index === -1) {
        if (field.required) missing.push(field.key);
        return;
      }
      const colScore = columnScores[m.index];
      const sorted = Object.entries(colScore.scores)
        .filter(([k]) => k !== field.key)
        .map(([k, v]) => ({ field: k, confidence: v.confidence }))
        .sort((a, b) => b.confidence - a.confidence);
      if (sorted.length > 0 && sorted[0].confidence >= 0.6 && (m.confidence - sorted[0].confidence) <= 0.15) {
        ambiguous.push({ field: field.key, competitor: sorted[0].field, confidence: m.confidence });
      }
      if (m.confidence < 0.8) {
        if (!ambiguous.find(a => a.field === field.key)) {
          ambiguous.push({ field: field.key, competitor: null, confidence: m.confidence });
        }
      }
    });

    if (mapping.amount.index === -1 && (mapping.quantity.index === -1 || mapping.unitPrice.index === -1)) {
      if (!missing.includes('amount')) missing.push('amount');
    }

    return { mapping, ambiguous, missing, columnScores };
  }

  applyOverride(mapping, fieldKey, colIndex, headers) {
    const next = JSON.parse(JSON.stringify(mapping));
    if (colIndex === -1 || colIndex === '' || colIndex === null) {
      next[fieldKey] = { index: -1, confidence: 1, header: '', alias: 'manual' };
    } else {
      const idx = Number(colIndex);
      DataContract.STANDARD_FIELDS.forEach(f => {
        if (f.key !== fieldKey && next[f.key].index === idx) {
          next[f.key] = { index: -1, confidence: 0, header: '', alias: '' };
        }
      });
      next[fieldKey] = {
        index: idx,
        confidence: 1,
        header: String(headers[idx] || ''),
        alias: 'manual'
      };
    }
    return next;
  }

  extractPatterns(headers, mapping) {
    const patterns = {};
    DataContract.STANDARD_FIELDS.forEach(field => {
      const m = mapping[field.key];
      if (m && m.index !== -1 && headers[m.index]) {
        patterns[field.key] = [String(headers[m.index]).trim()];
      } else {
        patterns[field.key] = [];
      }
    });
    return patterns;
  }
}

if (typeof window !== 'undefined') {
  window.ColumnMapper = ColumnMapper;
}
