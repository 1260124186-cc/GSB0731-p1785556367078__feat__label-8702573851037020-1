/**
 * 数据集管理模块
 * 负责多文件导入、文件元信息管理、列映射确认、标准记录合并
 *
 * 数据契约：
 * - FileMeta（导入文件元信息）
 * - ColumnMapping（列映射，key 与 statistics.identifyColumns 保持一致）
 * - StandardRecord（清洗后的标准记录）
 */

// 标准字段定义（与 StatisticsModule.identifyColumns 的 key 一一对应）
const STANDARD_FIELDS = [
  { key: 'department',    label: '部门',     required: true  },
  { key: 'itemName',      label: '物品名称', required: true  },
  { key: 'specification', label: '规格型号', required: false },
  { key: 'unit',          label: '单位',     required: false },
  { key: 'quantity',      label: '数量',     required: true  },
  { key: 'unitPrice',     label: '单价',     required: false },
  { key: 'amount',        label: '金额',     required: true  },
  { key: 'date',          label: '采购日期', required: false },
  { key: 'category',      label: '类别',     required: false }
];

// 标准表头（虚拟表头，用于把多文件合并结果喂给现有 StatisticsModule）
const STANDARD_HEADERS_CN = STANDARD_FIELDS.map(f => f.label);

class DatasetManager {
  constructor() {
    this.files = [];      // FileMeta 列表
    this.records = [];    // StandardRecord 列表（合并后）
    this._fileSeq = 0;
    this._recordSeq = 0;
  }

  /**
   * 解析数字（与 ExcelHandler.parseNumber 同口径，不依赖 this）
   */
  static parseNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      const cleaned = value.replace(/[,，￥$]/g, '').trim();
      const num = parseFloat(cleaned);
      return isNaN(num) ? 0 : num;
    }
    return 0;
  }

  /**
   * 判断字符串是否可解析为有效数字（区别于 parseNumber 的"失败归 0"）
   */
  static isNumericValue(value) {
    if (typeof value === 'number') return !isNaN(value);
    if (typeof value === 'string') {
      const cleaned = value.replace(/[,，￥$]/g, '').trim();
      if (cleaned === '') return false;
      return !isNaN(parseFloat(cleaned));
    }
    return false;
  }

  /**
   * 解析日期值
   * @returns {{iso: string|null, month: string|null}} iso=YYYY-MM-DD, month=YYYY-MM
   */
  static parseDateValue(value) {
    if (value === null || value === undefined || value === '') {
      return { iso: null, month: null };
    }

    // Excel 日期序列号
    if (typeof value === 'number') {
      if (value <= 0) return { iso: null, month: null };
      const date = new Date((value - 25569) * 86400 * 1000);
      if (isNaN(date.getTime())) return { iso: null, month: null };
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return { iso: `${y}-${m}-${d}`, month: `${y}-${m}` };
    }

    const str = String(value).trim();
    const match = str.match(/(\d{4})[-\/年.](\d{1,2})(?:[-\/月.](\d{1,2}))?/);
    if (match) {
      const y = match[1];
      const m = match[2].padStart(2, '0');
      const d = match[3] ? match[3].padStart(2, '0') : null;
      return { iso: d ? `${y}-${m}-${d}` : null, month: `${y}-${m}` };
    }

    return { iso: null, month: null };
  }

  /**
   * 计算表头签名（用于分析方案匹配相似模板）
   */
  static headerSignature(headers) {
    return headers.map(h => String(h).trim().toLowerCase()).join('|');
  }

  /**
   * 导入一个 File 对象（浏览器环境，异步读取）
   * @param {File} file - File 对象
   * @param {Object} meta - 初始元信息（可选）
   * @returns {Promise<Object>} FileMeta
   */
  async addFile(file, meta = {}) {
    const handler = new ExcelHandler();
    const result = await handler.readFile(file);
    if (!result.success) {
      throw new Error(result.error || `文件 ${file.name} 读取失败`);
    }
    return this._registerFile(file.name, file.size, result.rawData, handler, meta);
  }

  /**
   * 直接注入已解析的原始二维数据（便于测试与非 File 来源）
   * @param {string} fileName - 文件名
   * @param {Array} rawData - 原始二维数组（含标题行/空白行）
   * @param {Object} meta - 初始元信息（可选）
   * @returns {Object} FileMeta
   */
  ingestRaw(fileName, rawData, meta = {}) {
    const handler = new ExcelHandler();
    handler.rawData = rawData;
    handler.cleanedData = handler.cleanData(rawData); // cleanData 内部会设置 handler.headers
    return this._registerFile(fileName, 0, rawData, handler, meta);
  }

  /**
   * 注册文件元信息并自动识别列映射
   */
  _registerFile(fileName, fileSize, rawData, handler, meta) {
    this._fileSeq += 1;
    const fileId = `F${String(this._fileSeq).padStart(3, '0')}`;

    const headers = handler.headers || [];
    // 自动列识别复用现有 StatisticsModule.identifyColumns 口径
    const autoMapping = statisticsModule.identifyColumns(headers);

    const fileMeta = {
      // —— 契约：导入文件元信息 ——
      fileId,
      fileName,
      fileSize,
      importedAt: new Date().toISOString(),
      headers: [...headers],
      headerSignature: DatasetManager.headerSignature(headers),
      // 来源标签 / 时间范围 / 批次备注 / 数据版本
      sourceLabel: meta.sourceLabel || fileName.replace(/\.[^.]+$/, ''),
      periodStart: meta.periodStart || '',
      periodEnd: meta.periodEnd || '',
      batchNote: meta.batchNote || '',
      dataVersion: meta.dataVersion || 'v1',
      // 列映射
      mapping: { ...autoMapping },
      mappingConfirmed: false,
      appliedPlanId: null,
      // 解析统计
      rawRowCount: rawData ? rawData.length : 0,
      rowCount: handler.cleanedData ? handler.cleanedData.length : 0,
      blankRowsRemoved: (rawData ? rawData.length : 0) - (handler.cleanedData ? handler.cleanedData.length + 1 : 0),
      status: 'parsed',
      error: null
    };

    fileMeta.batchLabel = meta.batchLabel || fileMeta.sourceLabel || fileMeta.fileName;

    // 保存 handler 引用以便后续取数（不入导出契约）
    this.files.push({ meta: fileMeta, handler });
    return fileMeta;
  }

  /**
   * 获取文件条目（meta + handler）
   */
  getFileEntry(fileId) {
    return this.files.find(f => f.meta.fileId === fileId) || null;
  }

  /**
   * 更新文件元信息（来源标签、时间范围、批次备注、数据版本）
   */
  updateMeta(fileId, fields) {
    const entry = this.getFileEntry(fileId);
    if (!entry) return null;
    const allowed = ['sourceLabel', 'periodStart', 'periodEnd', 'batchNote', 'dataVersion', 'batchLabel'];
    for (const key of allowed) {
      if (fields[key] !== undefined) {
        entry.meta[key] = fields[key];
      }
    }
    if (!fields.batchLabel && fields.sourceLabel) {
      entry.meta.batchLabel = fields.sourceLabel;
    }
    return entry.meta;
  }

  /**
   * 确认/微调列映射
   * @param {string} fileId
   * @param {Object} mapping - { fieldKey: colIndex|-1 }
   */
  updateMapping(fileId, mapping) {
    const entry = this.getFileEntry(fileId);
    if (!entry) return null;
    for (const field of STANDARD_FIELDS) {
      if (mapping[field.key] !== undefined) {
        entry.meta.mapping[field.key] = mapping[field.key];
      }
    }
    entry.meta.mappingConfirmed = true;
    entry.meta.status = 'mapped';
    return entry.meta;
  }

  /**
   * 移除文件
   */
  removeFile(fileId) {
    const idx = this.files.findIndex(f => f.meta.fileId === fileId);
    if (idx !== -1) {
      this.files.splice(idx, 1);
    }
    // 记录需重新合并
    this.records = [];
  }

  /**
   * 所有文件是否均已确认映射
   */
  allMappingsConfirmed() {
    return this.files.length > 0 && this.files.every(f => f.meta.mappingConfirmed);
  }

  /**
   * 把单个文件按列映射转换为标准记录
   * @returns {Array} StandardRecord
   */
  buildRecordsForFile(fileId) {
    const entry = this.getFileEntry(fileId);
    if (!entry) return [];
    const { meta, handler } = entry;
    const m = meta.mapping;
    const records = [];

    const cell = (row, key) => (m[key] !== undefined && m[key] >= 0 ? row[m[key]] : '');

    (handler.cleanedData || []).forEach((row, i) => {
      const quantity = DatasetManager.parseNumber(cell(row, 'quantity'));
      const unitPrice = DatasetManager.parseNumber(cell(row, 'unitPrice'));
      const hasAmountCol = m.amount !== undefined && m.amount >= 0;
      const amountCell = cell(row, 'amount');
      const amountValid = hasAmountCol && DatasetManager.isNumericValue(amountCell);

      // 与 StatisticsModule 同口径：无有效金额时用 数量×单价 兜底
      let amount = 0;
      let amountComputed = false;
      if (amountValid) {
        amount = DatasetManager.parseNumber(amountCell);
      } else if (DatasetManager.isNumericValue(cell(row, 'quantity')) && DatasetManager.isNumericValue(cell(row, 'unitPrice'))) {
        amount = quantity * unitPrice;
        amountComputed = true;
      }

      const dateParsed = DatasetManager.parseDateValue(cell(row, 'date'));

      this._recordSeq += 1;
      records.push({
        // —— 契约：标准记录 ——
        recordId: `${meta.fileId}-R${i + 1}`,
        sourceFileId: meta.fileId,
        sourceFileName: meta.fileName,
        batchLabel: meta.batchLabel,
        rowIndex: i + 1,                    // 源文件内数据行号（从1起，不含表头）
        department: String(cell(row, 'department') || '').trim(),
        itemName: String(cell(row, 'itemName') || '').trim(),
        specification: String(cell(row, 'specification') || '').trim(),
        unit: String(cell(row, 'unit') || '').trim(),
        category: String(cell(row, 'category') || '').trim(),
        quantity,
        unitPrice,
        amount: Math.round(amount * 100) / 100,
        amountComputed,                     // true 表示金额由 数量×单价 推算
        amountMissing: !amountValid && !amountComputed,
        dateRaw: String(cell(row, 'date') || '').trim(),
        date: dateParsed.iso,
        month: dateParsed.month,
        raw: [...row]
      });
    });

    return records;
  }

  /**
   * 合并所有已确认映射文件的标准记录
   * @returns {Array} StandardRecord
   */
  mergeRecords() {
    this.records = [];
    for (const f of this.files) {
      if (f.meta.mappingConfirmed || f.meta.status === 'mapped' || f.meta.status === 'parsed') {
        this.records.push(...this.buildRecordsForFile(f.meta.fileId));
      }
    }
    return this.records;
  }

  /**
   * 生成"虚拟 ExcelHandler"：把合并后的标准记录伪装成单一数据源，
   * 使现有 StatisticsModule.analyze(excelHandler) 无需修改即可复用
   */
  createVirtualHandler(records = this.records) {
    return {
      headers: [...STANDARD_HEADERS_CN],
      cleanedData: records.map(r => [
        r.department, r.itemName, r.specification, r.unit,
        r.quantity, r.unitPrice, r.amount, r.date || r.dateRaw, r.category
      ]),
      parseNumber: DatasetManager.parseNumber
    };
  }

  /**
   * 来源文件摘要（用于导出包，不含 handler 等内部引用）
   */
  getFileSummaries() {
    return this.files.map(f => ({
      fileId: f.meta.fileId,
      fileName: f.meta.fileName,
      fileSize: f.meta.fileSize,
      importedAt: f.meta.importedAt,
      sourceLabel: f.meta.sourceLabel,
      batchLabel: f.meta.batchLabel,
      periodStart: f.meta.periodStart,
      periodEnd: f.meta.periodEnd,
      batchNote: f.meta.batchNote,
      dataVersion: f.meta.dataVersion,
      rowCount: f.meta.rowCount,
      blankRowsRemoved: f.meta.blankRowsRemoved,
      mappingConfirmed: f.meta.mappingConfirmed,
      appliedPlanId: f.meta.appliedPlanId,
      mapping: f.meta.headers.reduce((acc, h, idx) => {
        for (const field of STANDARD_FIELDS) {
          if (f.meta.mapping[field.key] === idx) {
            acc[field.key] = h;
          }
        }
        return acc;
      }, {})
    }));
  }

  /**
   * 重置
   */
  reset() {
    this.files = [];
    this.records = [];
    this._fileSeq = 0;
    this._recordSeq = 0;
  }
}

// 创建全局实例
window.datasetManager = new DatasetManager();
window.STANDARD_FIELDS = STANDARD_FIELDS;
