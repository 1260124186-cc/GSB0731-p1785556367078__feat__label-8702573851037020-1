/**
 * 多文件导入合并模块 (Ingest)
 * ---------------------------------------------------------------------------
 * 支持一次导入多份采购文件（不同月份 / 不同批次 / 列名不完全一样），
 * 逐份沿用 ExcelHandler 的【表头识别 + 空白行清洗】口径，再按各自的列映射
 * 转换为统一的 StandardRecord，并打上来源标签 / 时间范围 / 批次备注 / 数据版本，
 * 最终合并成一个可统一分析、对比的数据集。
 *
 * 设计要点：
 *  - 不重写清洗逻辑：每份文件用一个独立的 ExcelHandler 实例，复用其 cleanData /
 *    parseNumber，保证与既有单文件行为一致。
 *  - 每份文件可有独立列映射（列名不一样也能各自识别 / 复用方案）。
 *  - 合并结果既保留逐文件视图（files），也提供扁平化的全部标准记录（records）。
 * ---------------------------------------------------------------------------
 */

class IngestModule {
  constructor() {
    // 已导入的文件：[{ meta, mapping, records, handler }]
    this.files = [];
  }

  /**
   * 读取单个文件为原始清洗数据（复用 ExcelHandler）。
   * @param {File} rawFile 浏览器 File 对象
   * @returns {Promise<{handler, headers, cleanedData, rawRowCount}>}
   */
  async readOne(rawFile) {
    const handler = new ExcelHandler();
    const result = await handler.readFile(rawFile);
    return {
      handler,
      headers: handler.headers,
      cleanedData: handler.cleanedData,
      rawRowCount: (handler.rawData || []).length,
      headerRowIndex: this._findHeaderRowIndex(handler.rawData)
    };
  }

  _findHeaderRowIndex(rawData) {
    if (!rawData) return -1;
    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      if (row && row.filter(c => c !== '' && c !== null && c !== undefined).length >= 2) {
        return i;
      }
    }
    return -1;
  }

  /**
   * 把一份清洗后的表格 + 列映射转换为标准记录数组。
   * 数值口径与 statistics.js 完全一致：金额缺失时用 数量×单价 兜底。
   *
   * @param {Object} params
   *  - handler: ExcelHandler 实例（提供 parseNumber）
   *  - cleanedData: 清洗后的二维数组
   *  - mapping: ColumnMapping
   *  - meta: SourceFileMeta
   * @returns {Array<StandardRecord>}
   */
  toStandardRecords({ handler, cleanedData, mapping, meta }) {
    const flat = DataContract.toFlatColMapping(mapping);
    const records = [];
    const needCalcAmount = flat.amount === -1 && flat.quantity !== -1 && flat.unitPrice !== -1;

    (cleanedData || []).forEach((row, rowIndex) => {
      const get = (idx) => (idx !== -1 ? row[idx] : undefined);
      const num = (idx) => (idx !== -1 ? handler.parseNumber(row[idx]) : null);

      let amount = null;
      if (flat.amount !== -1) {
        amount = handler.parseNumber(row[flat.amount]);
      } else if (needCalcAmount) {
        amount = handler.parseNumber(row[flat.quantity]) * handler.parseNumber(row[flat.unitPrice]);
      }

      const dateVal = get(flat.date);
      const rec = DataContract.createStandardRecord({
        fileId: meta.fileId,
        sourceLabel: meta.sourceLabel,
        batchNote: meta.batchNote,
        dataVersion: meta.dataVersion,
        rowIndex,
        department: this._str(get(flat.department)),
        itemName: this._str(get(flat.itemName)),
        specification: this._str(get(flat.specification)),
        unit: this._str(get(flat.unit)),
        quantity: flat.quantity !== -1 ? num(flat.quantity) : null,
        unitPrice: flat.unitPrice !== -1 ? num(flat.unitPrice) : null,
        amount: amount,
        category: this._str(get(flat.category)),
        date: this._str(dateVal),
        month: this.parseMonth(dateVal),
        raw: row.slice()
      });
      records.push(rec);
    });

    return records;
  }

  _str(v) {
    return v == null ? '' : String(v).trim();
  }

  /**
   * 月份归一化——与 statistics.parseMonth 完全同口径，避免月度统计出现分叉。
   */
  parseMonth(dateValue) {
    if (dateValue === null || dateValue === undefined || dateValue === '') return null;
    if (typeof dateValue === 'number') {
      const date = new Date((dateValue - 25569) * 86400 * 1000);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }
    const str = String(dateValue);
    const match = str.match(/(\d{4})[-\/年](\d{1,2})/);
    if (match) {
      return `${match[1]}-${match[2].padStart(2, '0')}`;
    }
    return null;
  }

  /**
   * 从标准记录自动推断时间范围（YYYY-MM），用于回填文件元信息。
   */
  inferTimeRange(records) {
    const months = records.map(r => r.month).filter(Boolean).sort();
    if (months.length === 0) return { start: null, end: null };
    return { start: months[0], end: months[months.length - 1] };
  }

  /**
   * 导入一份文件的完整流程：读取 → 识别列 →（可选复用方案/用户覆盖）→ 转标准记录。
   *
   * @param {Object} params
   *  - rawFile: File
   *  - sourceLabel/batchNote/dataVersion: 来源信息（可后续再改）
   *  - mapper: ColumnMapper 实例
   *  - profile: 可选，分析方案（若表头相似则复用其列映射偏好）
   *  - template: 可选，方案内命中的具体表头模板（多模板复用时优先按它恢复）
   *  - mappingOverrides: 可选，用户手动确认 { field: colIndex }
   * @returns {Promise<Object>} 该文件的导入条目 { meta, mapping, records, handler }
   */
  async importFile(params) {
    const {
      rawFile,
      sourceLabel = '',
      batchNote = '',
      dataVersion = 'v1',
      mapper = (typeof columnMapper !== 'undefined' ? columnMapper : new ColumnMapper()),
      profile = null,
      template = null,
      mappingOverrides = null
    } = params;

    const read = await this.readOne(rawFile);

    // 列映射优先级：命中的具体模板 > 方案主模板偏好 > 自动识别。
    // 多模板方案里，"变体表头"文件必须按它命中的那套模板恢复，而不是主模板。
    let mapping;
    const templatePref = template && template.fieldMappingByHeader
      ? template.fieldMappingByHeader : null;
    if (templatePref && Object.keys(templatePref).length) {
      mapping = mapper.fromHeaderPreference(read.headers, templatePref);
    } else if (profile && typeof profileModule !== 'undefined' && profileModule.restoreMapping) {
      // 有方案但未显式传模板：让 profileModule 在方案内自动挑最匹配的模板恢复
      mapping = profileModule.restoreMapping(profile, read.headers, mapper);
    } else if (profile && profile.fieldMappingByHeader && Object.keys(profile.fieldMappingByHeader).length) {
      mapping = mapper.fromHeaderPreference(read.headers, profile.fieldMappingByHeader);
    } else {
      mapping = mapper.identify(read.headers);
    }
    if (mappingOverrides) {
      mapping = mapper.applyConfirmation(mapping, mappingOverrides);
    }

    const meta = DataContract.createSourceFileMeta({
      fileName: rawFile.name,
      sourceLabel: sourceLabel || rawFile.name.replace(/\.(xlsx|xls|csv)$/i, ''),
      batchNote,
      dataVersion,
      rowCount: read.cleanedData.length,
      rawRowCount: read.rawRowCount,
      headerRowIndex: read.headerRowIndex,
      originalHeaders: read.headers.slice()
    });

    const records = this.toStandardRecords({
      handler: read.handler,
      cleanedData: read.cleanedData,
      mapping,
      meta
    });

    // 回填时间范围
    meta.timeRange = this.inferTimeRange(records);

    const entry = { meta, mapping, records, handler: read.handler };
    this.files.push(entry);
    return entry;
  }

  /**
   * 更新某文件的元信息（来源标签 / 批次 / 版本 / 手填时间范围）。
   */
  updateMeta(fileId, patch = {}) {
    const entry = this.files.find(f => f.meta.fileId === fileId);
    if (!entry) return null;
    Object.assign(entry.meta, patch);
    // 同步溯源字段到记录
    entry.records.forEach(r => {
      if (patch.sourceLabel !== undefined) r.sourceLabel = patch.sourceLabel;
      if (patch.batchNote !== undefined) r.batchNote = patch.batchNote;
      if (patch.dataVersion !== undefined) r.dataVersion = patch.dataVersion;
    });
    return entry;
  }

  /**
   * 对某文件重新应用列映射（用户在确认面板微调后调用），重算标准记录。
   */
  remapFile(fileId, mapping) {
    const entry = this.files.find(f => f.meta.fileId === fileId);
    if (!entry) return null;
    entry.mapping = mapping;
    entry.records = this.toStandardRecords({
      handler: entry.handler,
      cleanedData: entry.handler.cleanedData,
      mapping,
      meta: entry.meta
    });
    entry.meta.timeRange = this.inferTimeRange(entry.records);
    return entry;
  }

  removeFile(fileId) {
    const idx = this.files.findIndex(f => f.meta.fileId === fileId);
    if (idx !== -1) this.files.splice(idx, 1);
  }

  /**
   * 合并所有文件为统一数据集。
   * @returns {Object} { records, metas, mappings, fileCount, totalRows }
   */
  merge() {
    const records = [];
    const metas = [];
    const mappings = {};
    this.files.forEach(f => {
      records.push(...f.records);
      metas.push(f.meta);
      mappings[f.meta.fileId] = f.mapping;
    });
    return {
      records,
      metas,
      mappings,
      fileCount: this.files.length,
      totalRows: records.length
    };
  }

  getFiles() {
    return this.files.slice();
  }

  getFile(fileId) {
    return this.files.find(f => f.meta.fileId === fileId) || null;
  }

  reset() {
    this.files = [];
  }
}

if (typeof window !== 'undefined') {
  window.IngestModule = IngestModule;
  window.ingestModule = new IngestModule();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { IngestModule };
}
