/**
 * 数据契约模块
 * 定义审计台账系统所有核心数据结构及工厂函数、校验逻辑。
 * 本模块是 Web 版与 VBA 版共享的"语义契约"：
 *  - Web 版以 JSON 形式完整持久化以下结构；
 *  - VBA 版不支持 JSON，但导出的 Excel 多 Sheet 包按相同的 sheet 命名与列顺序组织，
 *    从而保证两端在"汇总结果表 / 异常记录表 / 来源文件摘要 / 分析方案摘要"上口径一致。
 */

const DataContract = (function () {

  const SCHEMA_VERSION = '2.0.0';

  const STANDARD_FIELDS = [
    { key: 'department',  label: '部门',     required: true,  aliases: ['部门', '采购部门', '所属部门', 'department', 'dept'] },
    { key: 'itemName',    label: '物品名称', required: true,  aliases: ['物品名称', '品名', '名称', '物品', 'item', 'name', 'itemname'] },
    { key: 'quantity',    label: '数量',     required: true,  aliases: ['数量', '采购数量', 'qty', 'quantity'] },
    { key: 'unitPrice',   label: '单价',     required: false, aliases: ['单价', '价格', 'price', 'unitprice'] },
    { key: 'amount',      label: '金额',     required: true,  aliases: ['金额', '合计', '总价', '总金额', 'amount', 'total'] },
    { key: 'date',        label: '采购日期', required: false, aliases: ['日期', '采购日期', '时间', 'date'] },
    { key: 'category',    label: '类别',     required: false, aliases: ['类别', '分类', 'category'] },
    { key: 'unit',        label: '单位',     required: false, aliases: ['单位', '计量单位', 'unit'] },
    { key: 'specification', label: '规格型号', required: false, aliases: ['规格', '型号', '规格型号', 'spec', 'specification'] }
  ];

  const FIELD_KEYS = STANDARD_FIELDS.map(f => f.key);

  function createFileMeta(overrides) {
    const base = {
      id: 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      name: '',
      size: 0,
      source: '',
      timeRange: { start: null, end: null },
      batch: '',
      remark: '',
      version: 'v1',
      importedAt: new Date().toISOString(),
      rowCount: 0,
      validRowCount: 0,
      headerRowIndex: 0,
      blankRowCount: 0
    };
    return Object.assign(base, overrides || {});
  }

  function createColumnMapping(overrides) {
    const mapping = { confidence: 0, fields: {}, unmapped: [], warnings: [] };
    STANDARD_FIELDS.forEach(f => {
      mapping.fields[f.key] = { index: -1, matchedBy: null, confidence: 0, originalName: null };
    });
    return Object.assign(mapping, overrides || {});
  }

  function createStandardRecord(overrides) {
    const rec = {
      _recordId: '',
      _fileId: '',
      _sourceRow: -1,
      department: '',
      itemName: '',
      specification: '',
      unit: '',
      quantity: 0,
      unitPrice: 0,
      amount: 0,
      date: null,
      category: ''
    };
    return Object.assign(rec, overrides || {});
  }

  const ANOMALY_TYPES = {
    MISSING_REQUIRED_COLUMN: 'missing_required_column',
    EMPTY_AMOUNT: 'empty_amount',
    AMOUNT_QTY_MISMATCH: 'amount_qty_mismatch',
    DUPLICATE_RECORD: 'duplicate_record',
    INVALID_DATE: 'invalid_date',
    UNCATEGORIZED: 'uncategorized',
    EMPTY_DEPARTMENT: 'empty_department',
    NEGATIVE_VALUE: 'negative_value'
  };

  const ANOMALY_SEVERITY = {
    missing_required_column: 'error',
    empty_amount: 'error',
    amount_qty_mismatch: 'warning',
    duplicate_record: 'warning',
    invalid_date: 'warning',
    uncategorized: 'info',
    empty_department: 'error',
    negative_value: 'error'
  };

  const ANOMALY_LABELS = {
    missing_required_column: '缺失关键列',
    empty_amount: '空金额',
    amount_qty_mismatch: '数量金额不匹配',
    duplicate_record: '重复记录',
    invalid_date: '日期异常',
    uncategorized: '无法归类',
    empty_department: '部门为空',
    negative_value: '负值异常'
  };

  function createAnomaly(overrides) {
    const a = {
      type: '',
      severity: 'warning',
      fileId: '',
      fileName: '',
      rowIndex: -1,
      recordId: '',
      field: '',
      message: '',
      expected: null,
      actual: null,
      raw: null
    };
    return Object.assign(a, overrides || {});
  }

  function createAnalysisScheme(overrides) {
    const s = {
      id: 'scheme_' + Date.now(),
      name: '默认分析方案',
      description: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      columnMappingRules: {},
      anomalyRules: {
        amountQtyTolerance: 0.01,
        detectDuplicates: true,
        duplicateFields: ['department', 'itemName', 'amount', 'date'],
        requireDate: false,
        requireCategory: false
      },
      budgetConfig: {
        defaultBudget: 0,
        departmentBudgets: {},
        warningThreshold: 0.8,
        criticalThreshold: 1.0
      },
      categoryMapping: {}
    };
    return Object.assign(s, overrides || {});
  }

  function createBatchComparison(overrides) {
    const c = {
      batches: [],
      departments: [],
      matrix: [],
      summary: {
        totalBatches: 0,
        totalAmount: 0,
        maxBatchAmount: 0,
        minBatchAmount: 0,
        avgBatchAmount: 0
      }
    };
    return Object.assign(c, overrides || {});
  }

  function createBudgetAlert(overrides) {
    const a = {
      department: '',
      budget: 0,
      used: 0,
      remaining: 0,
      usageRate: 0,
      level: 'normal',
      message: ''
    };
    return Object.assign(a, overrides || {});
  }

  function createChartSnapshot(overrides) {
    const c = {
      id: '',
      title: '',
      type: '',
      imageData: null,
      width: 0,
      height: 0,
      exportedAt: new Date().toISOString()
    };
    return Object.assign(c, overrides || {});
  }

  function createExportPackage(overrides) {
    const pkg = {
      packageVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      generatedBy: 'web',
      sourceFiles: [],
      scheme: null,
      summary: null,
      views: {
        departmentAmount: null,
        departmentQuantity: null,
        categoryData: null,
        monthlyData: null,
        batchComparison: null,
        budgetAlerts: null
      },
      anomalies: [],
      standardRecords: [],
      chartSnapshots: []
    };
    return Object.assign(pkg, overrides || {});
  }

  function validateStandardRecord(record) {
    const errors = [];
    if (!record.department) errors.push('department');
    if (!record.itemName) errors.push('itemName');
    const amount = Number(record.amount);
    if (isNaN(amount)) errors.push('amount');
    const qty = Number(record.quantity);
    if (isNaN(qty)) errors.push('quantity');
    return { valid: errors.length === 0, missingFields: errors };
  }

  return {
    SCHEMA_VERSION,
    STANDARD_FIELDS,
    FIELD_KEYS,
    ANOMALY_TYPES,
    ANOMALY_SEVERITY,
    ANOMALY_LABELS,
    createFileMeta,
    createColumnMapping,
    createStandardRecord,
    createAnomaly,
    createAnalysisScheme,
    createBatchComparison,
    createBudgetAlert,
    createChartSnapshot,
    createExportPackage,
    validateStandardRecord
  };
})();

if (typeof window !== 'undefined') {
  window.DataContract = DataContract;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DataContract;
}
