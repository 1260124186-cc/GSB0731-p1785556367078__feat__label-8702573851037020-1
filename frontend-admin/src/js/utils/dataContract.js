/**
 * 数据契约定义
 * 统一多文件导入、列映射、标准记录、异常记录、分析方案、对比结果、导出包的结构
 * 所有新增模块均以此为唯一数据源，保证 Web 与 VBA 语义对齐
 */

const DataContract = {
  VERSION: '2.0',

  STANDARD_FIELDS: [
    { key: 'department', label: '部门', required: true, aliases: ['部门', '所属部门', '采购部门', '申请部门', '成本中心', 'department', 'dept', 'costcenter'] },
    { key: 'itemName', label: '物品名称', required: true, aliases: ['物品名称', '品名', '物品', '名称', '物料名称', '物料', 'item', 'name', 'itemname'] },
    { key: 'specification', label: '规格型号', required: false, aliases: ['规格型号', '规格', '型号', 'spec', 'specification'] },
    { key: 'unit', label: '单位', required: false, aliases: ['单位', '计量单位', 'unit'] },
    { key: 'quantity', label: '数量', required: true, aliases: ['数量', '采购数量', 'qty', 'quantity', '数 量'] },
    { key: 'unitPrice', label: '单价', required: false, aliases: ['单价', '价格', '含税单价', 'price', 'unitprice'] },
    { key: 'amount', label: '金额', required: false, aliases: ['金额', '合计', '总价', '总金额', '价税合计', 'amount', 'total'] },
    { key: 'date', label: '采购日期', required: false, aliases: ['采购日期', '日期', '时间', 'date'] },
    { key: 'category', label: '类别', required: false, aliases: ['类别', '分类', '物品类别', '品类', 'category'] }
  ],

  ANOMALY: {
    MISSING_DEPARTMENT: { code: 'MISSING_DEPARTMENT', level: 'error', message: '部门为空' },
    MISSING_ITEM_NAME: { code: 'MISSING_ITEM_NAME', level: 'error', message: '物品名称为空' },
    EMPTY_AMOUNT: { code: 'EMPTY_AMOUNT', level: 'warning', message: '金额为空或为0' },
    QTY_AMOUNT_MISMATCH: { code: 'QTY_AMOUNT_MISMATCH', level: 'warning', message: '数量×单价与金额差异过大' },
    DUPLICATE: { code: 'DUPLICATE', level: 'warning', message: '疑似重复记录' },
    DATE_ANOMALY: { code: 'DATE_ANOMALY', level: 'warning', message: '日期缺失或异常' },
    INVALID_NUMBER: { code: 'INVALID_NUMBER', level: 'warning', message: '数值字段无法解析' },
    ZERO_OR_NEGATIVE: { code: 'ZERO_OR_NEGATIVE', level: 'warning', message: '数量或金额为非正数' },
    UNCATEGORIZABLE: { code: 'UNCATEGORIZABLE', level: 'info', message: '无法归类（缺少部门和物品名称）' }
  },

  DEFAULT_ANOMALY_RULES: {
    qtyAmountTolerance: 0.05,
    dateRange: null,
    detectDuplicates: true,
    crossFileDuplicate: true,
    duplicateKeys: ['department', 'itemName', 'date', 'amount'],
    detectDateAnomaly: true
  },

  DEFAULT_BUDGET_THRESHOLDS: {
    warning: 0.8,
    danger: 1.0
  },

  createFileMeta(overrides = {}) {
    return {
      id: '',
      name: '',
      size: 0,
      source: '',
      timeRange: '',
      batchNote: '',
      dataVersion: 'v1.0',
      importedAt: new Date().toISOString(),
      headerRowIndex: 0,
      rawHeaders: [],
      rowCount: 0,
      sheetNames: [],
      ...overrides
    };
  },

  createStandardRecord(overrides = {}) {
    return {
      _fileId: '',
      _rowIndex: -1,
      department: '',
      itemName: '',
      specification: '',
      unit: '',
      quantity: 0,
      unitPrice: 0,
      amount: 0,
      date: null,
      month: null,
      category: '',
      source: '',
      batchNote: '',
      dataVersion: '',
      _anomalies: [],
      ...overrides
    };
  },

  createEmptyMapping() {
    const mapping = {};
    this.STANDARD_FIELDS.forEach(f => {
      mapping[f.key] = { index: -1, confidence: 0, header: '', alias: '' };
    });
    return mapping;
  },

  createDefaultPlan(overrides = {}) {
    const columnPatterns = {};
    this.STANDARD_FIELDS.forEach(f => {
      columnPatterns[f.key] = [...f.aliases];
    });
    return {
      id: '',
      name: '默认方案',
      description: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      columnPatterns,
      anomalyRules: { ...this.DEFAULT_ANOMALY_RULES },
      budgets: {},
      budgetThresholds: { ...this.DEFAULT_BUDGET_THRESHOLDS },
      defaultSource: '',
      defaultDataVersion: 'v1.0',
      ...overrides
    };
  },

  createExportPackage(overrides = {}) {
    return {
      version: this.VERSION,
      exportedAt: new Date().toISOString(),
      sourceFiles: [],
      analysisPlan: null,
      summary: null,
      anomalies: [],
      views: {},
      chartSnapshots: [],
      sheets: [],
      ...overrides
    };
  },

  toIndexMap(mapping) {
    const result = {};
    this.STANDARD_FIELDS.forEach(f => {
      const m = mapping[f.key];
      result[f.key] = m && typeof m.index === 'number' ? m.index : -1;
    });
    return result;
  }
};

if (typeof window !== 'undefined') {
  window.DataContract = DataContract;
}
