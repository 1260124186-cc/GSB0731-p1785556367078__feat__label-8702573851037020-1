/**
 * 分析方案管理模块
 * 将"列映射规则 + 异常判定阈值 + 预算配置 + 品类映射"打包成一个可命名、
 * 可持久化、可复用的方案。Web 版使用 localStorage 保存；VBA 版不支持 JSON，
 * 但其导出的 Excel 中"分析方案摘要"sheet 采用相同的键名与字段顺序，
 * 便于人工对照或迁移到 Web 端复用。
 */

const SchemaManager = (function () {
  const STORAGE_KEY = 'office_supply_analysis_schemes_v2';
  const ACTIVE_KEY = 'office_supply_active_scheme_v2';

  function safeStorage() {
    try {
      const k = '__test__';
      window.localStorage.setItem(k, k);
      window.localStorage.removeItem(k);
      return window.localStorage;
    } catch (e) {
      return null;
    }
  }

  function listSchemes() {
    const ls = safeStorage();
    if (!ls) return [];
    try {
      const raw = ls.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveScheme(scheme) {
    const ls = safeStorage();
    if (!ls) return null;
    const all = listSchemes();
    const now = new Date().toISOString();
    if (!scheme.id) {
      scheme = DataContract.createAnalysisScheme(scheme);
    }
    scheme.updatedAt = now;
    const idx = all.findIndex(s => s.id === scheme.id);
    if (idx === -1) {
      scheme.createdAt = now;
      all.push(scheme);
    } else {
      scheme.createdAt = all[idx].createdAt;
      all[idx] = scheme;
    }
    ls.setItem(STORAGE_KEY, JSON.stringify(all));
    return scheme;
  }

  function deleteScheme(id) {
    const ls = safeStorage();
    if (!ls) return;
    const all = listSchemes().filter(s => s.id !== id);
    ls.setItem(STORAGE_KEY, JSON.stringify(all));
    if (getActiveSchemeId() === id) {
      ls.removeItem(ACTIVE_KEY);
    }
  }

  function getScheme(id) {
    return listSchemes().find(s => s.id === id) || null;
  }

  function setActiveScheme(id) {
    const ls = safeStorage();
    if (!ls) return;
    if (id) ls.setItem(ACTIVE_KEY, id);
    else ls.removeItem(ACTIVE_KEY);
  }

  function getActiveSchemeId() {
    const ls = safeStorage();
    return ls ? ls.getItem(ACTIVE_KEY) : null;
  }

  function getActiveScheme() {
    const id = getActiveSchemeId();
    return id ? getScheme(id) : null;
  }

  function captureFromMapping(name, mapping, options) {
    options = options || {};
    const rules = {};
    if (mapping && mapping.fields) {
      Object.keys(mapping.fields).forEach(key => {
        const f = mapping.fields[key];
        if (f && f.index !== -1 && f.originalName) {
          rules[key] = f.originalName;
        }
      });
    }
    return DataContract.createAnalysisScheme({
      name: name || '自定义方案',
      columnMappingRules: rules,
      anomalyRules: options.anomalyRules || undefined,
      budgetConfig: options.budgetConfig || undefined,
      categoryMapping: options.categoryMapping || {}
    });
  }

  /**
   * 基于某个已导入文件 entry 构建分析方案。
   * 多文件场景下方案保存的是"指定文件"的列映射，而非默认取第一个文件。
   * @param {string} name - 方案名称
   * @param {Object} entry - { meta, columnMapping }
   * @param {Object} options - { anomalyRules, budgetConfig, categoryMapping }
   */
  function captureFromEntry(name, entry, options) {
    options = options || {};
    const scheme = captureFromMapping(name, entry ? entry.columnMapping : null, options);
    if (entry && entry.meta) {
      scheme.sourceFileName = entry.meta.name || '';
      scheme.sourceFileId = entry.meta.id || '';
    }
    return scheme;
  }

  function exportSchemesJSON() {
    return JSON.stringify(listSchemes(), null, 2);
  }

  function importSchemesJSON(json) {
    let arr;
    try { arr = JSON.parse(json); } catch (e) { throw new Error('JSON 解析失败'); }
    if (!Array.isArray(arr)) throw new Error('方案文件格式不正确');
    const ls = safeStorage();
    if (!ls) return 0;
    const all = listSchemes();
    let count = 0;
    arr.forEach(s => {
      const scheme = DataContract.createAnalysisScheme(s);
      const idx = all.findIndex(x => x.id === scheme.id);
      if (idx === -1) all.push(scheme); else all[idx] = scheme;
      count++;
    });
    ls.setItem(STORAGE_KEY, JSON.stringify(all));
    return count;
  }

  return {
    listSchemes,
    saveScheme,
    deleteScheme,
    getScheme,
    setActiveScheme,
    getActiveSchemeId,
    getActiveScheme,
    captureFromMapping,
    captureFromEntry,
    exportSchemesJSON,
    importSchemesJSON
  };
})();

if (typeof window !== 'undefined') {
  window.SchemaManager = SchemaManager;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SchemaManager;
}
