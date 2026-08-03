/**
 * 多文件导入与合并模块
 * 职责：
 *  1. 逐文件读取（复用 ExcelHandler 的 SheetJS 读取能力），定位表头行、清洗空白行；
 *  2. 为每份文件生成独立的 FileMeta 与 ColumnMapping；
 *  3. 将异构行按各自映射转换成统一的 StandardRecord，并打上 _fileId/_sourceRow；
 *  4. 管理文件列表（增/删/元信息编辑），支持重新识别列、应用手动映射、应用方案；
 *  5. 合并输出统一的标准记录数组与文件元信息，供统计/审计/导出模块消费。
 *
 * 与原单文件路径的关系：App 仍可只导入一个文件，本模块会退化为单条 fileMeta，
 * 完全复用 sample CSV 的识别结果，不破坏既有行为。
 */

const MultiImportManager = (function () {

  function createFileEntry() {
    return {
      meta: DataContract.createFileMeta(),
      headers: [],
      rawData: [],
      cleanedRows: [],
      columnMapping: DataContract.createColumnMapping(),
      records: [],
      parseError: null
    };
  }

  function locateHeaderRow(rawData) {
    if (!rawData || rawData.length === 0) return 0;
    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      if (row && row.some(c => c !== '' && c !== null && c !== undefined)) {
        const nonEmpty = row.filter(c => c !== '' && c !== null && c !== undefined);
        if (nonEmpty.length >= 2) return i;
      }
    }
    return 0;
  }

  function cleanRows(rawData, headerIndex) {
    const cleaned = [];
    let blankCount = 0;
    for (let i = headerIndex + 1; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row || !row.some(c => c !== '' && c !== null && c !== undefined)) {
        blankCount++;
        continue;
      }
      cleaned.push(row);
    }
    return { rows: cleaned, blankCount };
  }

  function parseCell(v) {
    if (v === null || v === undefined || v === '') return '';
    return v;
  }

  function parseAmount(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const cleaned = v.replace(/[,，￥$\s]/g, '');
      const n = parseFloat(cleaned);
      return isNaN(n) ? 0 : n;
    }
    return 0;
  }

  function parseDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
      const d = new Date((v - 25569) * 86400 * 1000);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
      return null;
    }
    const str = String(v);
    const m = str.match(/(\d{4})[-\/年](\d{1,2})(?:[-\/月](\d{1,2}))?/);
    if (m) {
      const y = m[1];
      const mo = String(m[2]).padStart(2, '0');
      const d = m[3] ? String(m[3]).padStart(2, '0') : '01';
      return `${y}-${mo}-${d}`;
    }
    const d2 = new Date(str);
    if (!isNaN(d2.getTime())) return d2.toISOString().slice(0, 10);
    return null;
  }

  function rowToRecord(row, mapping, fileId, sourceRow) {
    const f = mapping.fields;
    const get = (key) => {
      const idx = f[key] ? f[key].index : -1;
      return idx === -1 ? '' : parseCell(row[idx]);
    };
    const qty = parseAmount(get('quantity'));
    const price = parseAmount(get('unitPrice'));
    let amount = parseAmount(get('amount'));
    if (amount === 0 && qty > 0 && price > 0) {
      amount = Math.round(qty * price * 100) / 100;
    }
    const date = parseDate(get('date'));
    return DataContract.createStandardRecord({
      _recordId: `${fileId}_r${sourceRow}`,
      _fileId: fileId,
      _sourceRow: sourceRow,
      department: String(get('department') || '').trim(),
      itemName: String(get('itemName') || '').trim(),
      specification: String(get('specification') || '').trim(),
      unit: String(get('unit') || '').trim(),
      quantity: qty,
      unitPrice: price,
      amount: amount,
      date: date,
      category: String(get('category') || '').trim()
    });
  }

  function transformEntry(entry, options) {
    const mapping = entry.columnMapping;
    const records = [];
    entry.cleanedRows.forEach((row, i) => {
      const rec = rowToRecord(row, mapping, entry.meta.id, i + entry.meta.headerRowIndex + 2);
      records.push(rec);
    });
    entry.records = records;
    entry.meta.validRowCount = records.length;

    if (!entry.meta.timeRange) entry.meta.timeRange = { start: null, end: null };

    // 仅在用户未手动设置时间范围时，才用日期列自动推断覆盖
    if (!entry.meta.timeRangeManual) {
      let start = null, end = null;
      records.forEach(r => {
        if (r.date) {
          if (!start || r.date < start) start = r.date;
          if (!end || r.date > end) end = r.date;
        }
      });
      entry.meta.timeRange.start = start;
      entry.meta.timeRange.end = end;
    }

    if (options && options.schemeCategoryMapping) {
      records.forEach(r => {
        if (!r.category) {
          const mapped = options.schemeCategoryMapping[r.itemName];
          if (mapped) r.category = mapped;
        }
      });
    }
  }

  class Manager {
    constructor() {
      this.entries = [];
      this.activeScheme = null;
    }

    async addFile(file, metaOverrides) {
      const entry = createFileEntry();
      entry.meta.name = file.name;
      entry.meta.size = file.size;
      if (metaOverrides) Object.assign(entry.meta, metaOverrides);

      try {
        const result = await this._readFile(file);
        entry.rawData = result.rawData;
        entry.meta.headerRowIndex = locateHeaderRow(result.rawData);
        const cleaned = cleanRows(result.rawData, entry.meta.headerRowIndex);
        entry.cleanedRows = cleaned.rows;
        entry.meta.blankRowCount = cleaned.blankCount;
        entry.meta.rowCount = entry.cleanedRows.length;
        entry.headers = (result.rawData[entry.meta.headerRowIndex] || []).map((h, i) => h || `列${i + 1}`);
        entry.columnMapping = ColumnMapper.autoMap(entry.headers, entry.cleanedRows, {
          schemeRules: this.activeScheme ? this.activeScheme.columnMappingRules : null
        });
        transformEntry(entry, {
          schemeCategoryMapping: this.activeScheme ? this.activeScheme.categoryMapping : null
        });
      } catch (e) {
        entry.parseError = e.message || String(e);
      }

      this.entries.push(entry);
      return entry;
    }

    async _readFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const data = new Uint8Array(e.target.result);
            const wb = XLSX.read(data, { type: 'array', codepage: 65001, raw: false });
            const sheetName = wb.SheetNames[0];
            const ws = wb.Sheets[sheetName];
            const rawData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: true });
            resolve({ rawData, sheetName });
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(new Error('文件读取失败'));
        reader.readAsArrayBuffer(file);
      });
    }

    removeFile(fileId) {
      const idx = this.entries.findIndex(e => e.meta.id === fileId);
      if (idx !== -1) this.entries.splice(idx, 1);
    }

    updateMeta(fileId, patch) {
      const entry = this.getEntry(fileId);
      if (!entry) return;
      Object.assign(entry.meta, patch || {});
    }

    getEntry(fileId) {
      return this.entries.find(e => e.meta.id === fileId);
    }

    updateMapping(fileId, manualSelections) {
      const entry = this.getEntry(fileId);
      if (!entry) return null;
      ColumnMapper.applyManualMapping(entry.columnMapping, manualSelections, entry.headers);
      transformEntry(entry, {
        schemeCategoryMapping: this.activeScheme ? this.activeScheme.categoryMapping : null
      });
      return entry.columnMapping;
    }

    remapAll(mappingRules) {
      this.entries.forEach(entry => {
        entry.columnMapping = ColumnMapper.autoMap(entry.headers, entry.cleanedRows, {
          schemeRules: mappingRules || (this.activeScheme ? this.activeScheme.columnMappingRules : null)
        });
        transformEntry(entry, {
          schemeCategoryMapping: this.activeScheme ? this.activeScheme.categoryMapping : null
        });
      });
    }

    applyScheme(scheme) {
      this.activeScheme = scheme;
      this.remapAll(scheme ? scheme.columnMappingRules : null);
      return this.validateSchemeReplay(scheme);
    }

    /**
     * 对所有已导入文件执行方案回放校验，汇总缺失的列映射。
     * @returns {{ matched: Object, missing: Array, byFile: Object, warnings: string[] }}
     */
    validateSchemeReplay(scheme) {
      const rules = scheme ? scheme.columnMappingRules : null;
      const byFile = {};
      const missingAgg = [];
      const matchedMap = {};
      if (!rules) {
        return { matched: {}, missing: [], byFile: {}, warnings: [] };
      }
      this.entries.forEach(entry => {
        const result = ColumnMapper.validateSchemeReplay(entry.headers, rules);
        byFile[entry.meta.id] = {
          fileName: entry.meta.name,
          matched: Object.keys(result.matched),
          missing: result.missing,
          warnings: result.warnings
        };
        Object.keys(result.matched).forEach(k => {
          if (!(k in matchedMap)) matchedMap[k] = result.matched[k];
        });
        result.missing.forEach(m => {
          missingAgg.push({ fileId: entry.meta.id, fileName: entry.meta.name, ...m });
        });
      });
      const warnings = [];
      if (missingAgg.length > 0) {
        const files = new Set(missingAgg.map(m => m.fileName));
        warnings.push(`方案中 ${missingAgg.length} 个列映射在 ${files.size} 个文件中未命中，请检查列名或手动微调`);
      }
      return {
        matched: matchedMap,
        missing: missingAgg,
        byFile,
        warnings
      };
    }

    clear() {
      this.entries = [];
      this.activeScheme = null;
    }

    getAllRecords() {
      const all = [];
      this.entries.forEach(e => {
        if (e.records && e.records.length) all.push.apply(all, e.records);
      });
      return all;
    }

    getFileSummaries() {
      return this.entries.map(e => ({
        id: e.meta.id,
        name: e.meta.name,
        size: e.meta.size,
        batch: e.meta.batch,
        version: e.meta.version,
        source: e.meta.source,
        remark: e.meta.remark,
        timeRange: e.meta.timeRange,
        rowCount: e.meta.rowCount,
        validRowCount: e.meta.validRowCount,
        blankRowCount: e.meta.blankRowCount,
        importedAt: e.meta.importedAt,
        confidence: e.columnMapping.confidence,
        confirmed: !!e.columnMapping.confirmed,
        parseError: e.parseError
      }));
    }

    hasRequiredColumns() {
      return this.entries.every(e =>
        e.columnMapping.fields.department.index !== -1 &&
        e.columnMapping.fields.amount.index !== -1 &&
        e.columnMapping.fields.itemName.index !== -1
      );
    }

    /**
     * 选择保存方案时的默认来源文件：
     * 1. 优先取最近手动确认（confirmed=true）的文件；
     * 2. 其次取识别置信度最高的文件；
     * 3. 都没有则取第一个。
     * @returns {Object|null} entry
     */
    pickSchemeSource() {
      if (this.entries.length === 0) return null;
      const confirmed = this.entries.filter(e => e.columnMapping && e.columnMapping.confirmed);
      if (confirmed.length > 0) return confirmed[confirmed.length - 1];
      return this.entries.slice().sort((a, b) =>
        (b.columnMapping.confidence || 0) - (a.columnMapping.confidence || 0)
      )[0];
    }

    getBatchGroups() {
      const groups = {};
      this.entries.forEach(e => {
        const b = e.meta.batch || e.meta.name;
        if (!groups[b]) groups[b] = { batch: b, entries: [], records: [] };
        groups[b].entries.push(e);
        groups[b].records.push.apply(groups[b].records, e.records);
      });
      return Object.values(groups);
    }
  }

  return {
    Manager,
    createFileEntry,
    locateHeaderRow,
    cleanRows,
    rowToRecord,
    transformEntry,
    parseDate,
    parseAmount
  };
})();

if (typeof window !== 'undefined') {
  window.MultiImportManager = MultiImportManager;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = MultiImportManager;
}
