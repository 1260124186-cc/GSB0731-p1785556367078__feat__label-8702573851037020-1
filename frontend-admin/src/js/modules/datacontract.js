/**
 * 数据契约模块 (Data Contract)
 * ---------------------------------------------------------------------------
 * 这是整套"审计台账"升级的地基：先把结构定义清楚，其余模块（导入合并、
 * 列映射、异常检查、分析方案、对比分析、导出包）都围绕这里的结构协作，
 * 保证语义一致、双端（Web / VBA）可对齐。
 *
 * 本模块为纯逻辑，不依赖 DOM，也不依赖其它业务模块，方便单元测试。
 *
 * 契约版本用于向后兼容判断（例如分析方案跨版本复用时）。
 *
 * 七类核心结构：
 *   1. SourceFileMeta   —— 导入文件元信息（来源标签、时间范围、批次、版本）
 *   2. ColumnMapping    —— 列映射（自动识别 + 用户确认/微调 + 歧义告警）
 *   3. StandardRecord   —— 清洗后的标准记录（多文件统一后的行）
 *   4. AnomalyRecord    —— 异常记录（缺列/空金额/量额不符/重复/日期异常/无法归类）
 *   5. AnalysisProfile  —— 分析方案（列映射 + 规则 + 预算等，可保存复用）
 *   6. ComparisonResult —— 对比分析结果（多批次对比 / 部门预算占用）
 *   7. ExportPackage    —— 导出包（汇总、异常、各视图数据、图表快照、摘要）
 * ---------------------------------------------------------------------------
 */

const DATA_CONTRACT_VERSION = '1.0.0';

const DataContract = {
  version: DATA_CONTRACT_VERSION,

  /** 标准字段名集合，供各模块统一引用，避免各处硬编码字符串 */
  FIELDS: Object.freeze({
    department: 'department',
    itemName: 'itemName',
    quantity: 'quantity',
    unitPrice: 'unitPrice',
    amount: 'amount',
    date: 'date',
    category: 'category',
    unit: 'unit',
    specification: 'specification'
  }),

  /** 异常类型枚举——与 anomaly.js 判定一一对应 */
  ANOMALY_TYPES: Object.freeze({
    MISSING_KEY_COLUMN: 'missing_key_column',   // 缺失关键列
    EMPTY_AMOUNT: 'empty_amount',               // 空金额
    AMOUNT_MISMATCH: 'amount_mismatch',         // 数量×单价与金额明显不匹配
    DUPLICATE: 'duplicate',                     // 重复记录
    INVALID_DATE: 'invalid_date',               // 日期异常
    UNCLASSIFIED: 'unclassified'                // 无法归类（缺部门/物品）
  }),

  ANOMALY_SEVERITY: Object.freeze({
    ERROR: 'error',
    WARNING: 'warning'
  }),

  // =========================================================================
  // 1. 导入文件元信息
  // =========================================================================
  /**
   * 创建导入文件元信息
   * @param {Object} o
   * @returns {Object} SourceFileMeta
   */
  createSourceFileMeta(o = {}) {
    return {
      fileId: o.fileId || DataContract._genId('file'),
      fileName: o.fileName || '未命名文件',
      // 来源标签：如 "华东分部"、"总部行政"，便于合并后区分
      sourceLabel: o.sourceLabel || '',
      // 时间范围：{ start, end }，可由数据自动推断，也可人工填写
      timeRange: o.timeRange || { start: null, end: null },
      // 批次备注：如 "2024Q1第一批"
      batchNote: o.batchNote || '',
      // 数据版本：同一来源多次导入时区分修订
      dataVersion: o.dataVersion || 'v1',
      importedAt: o.importedAt || new Date().toISOString(),
      rowCount: o.rowCount || 0,       // 清洗后有效行数
      rawRowCount: o.rawRowCount || 0, // 原始行数（含空白行/标题行）
      headerRowIndex: o.headerRowIndex != null ? o.headerRowIndex : -1,
      originalHeaders: o.originalHeaders || []
    };
  },

  validateSourceFileMeta(meta) {
    const errors = [];
    if (!meta || typeof meta !== 'object') {
      return { valid: false, errors: ['元信息必须为对象'] };
    }
    if (!meta.fileId) errors.push('缺少 fileId');
    if (!meta.fileName) errors.push('缺少 fileName');
    if (!meta.timeRange || typeof meta.timeRange !== 'object') {
      errors.push('timeRange 结构不合法');
    }
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 2. 列映射
  // =========================================================================
  /**
   * 创建列映射结构。
   * fields 为标准字段 -> 列信息 的映射；每个字段包含自动识别结果与用户确认结果，
   * 这样"自动识别 + 手动确认"两个阶段可以在同一结构里衔接。
   * @param {Object} o
   * @returns {Object} ColumnMapping
   */
  createColumnMapping(o = {}) {
    const fields = {};
    Object.keys(DataContract.FIELDS).forEach(f => {
      const src = (o.fields && o.fields[f]) || {};
      fields[f] = {
        // 自动识别命中的列索引（-1 表示未识别）
        autoIndex: src.autoIndex != null ? src.autoIndex : -1,
        // 用户确认/微调后的列索引（null 表示尚未人工干预，回退到 autoIndex）
        confirmedIndex: src.confirmedIndex != null ? src.confirmedIndex : null,
        // 识别置信度 0~1
        confidence: src.confidence != null ? src.confidence : 0,
        // 候选列（供用户在下拉里微调）：[{index, header, score}]
        candidates: src.candidates || []
      };
    });
    return {
      headers: o.headers || [],
      fields,
      // 歧义告警：如"部门"与"单位"都能匹配到相近列时提示用户复核
      warnings: o.warnings || [],
      // 是否已被用户确认过
      confirmed: o.confirmed || false
    };
  },

  /**
   * 取某个标准字段最终生效的列索引（确认值优先，否则自动值）
   * @returns {number} 列索引，-1 表示无
   */
  resolveColumnIndex(mapping, field) {
    if (!mapping || !mapping.fields || !mapping.fields[field]) return -1;
    const f = mapping.fields[field];
    return f.confirmedIndex != null ? f.confirmedIndex : f.autoIndex;
  },

  /**
   * 把列映射折叠为 statistics.js 兼容的扁平映射 {department: idx, ...}
   * 保证与既有统计口径无缝衔接。
   */
  toFlatColMapping(mapping) {
    const flat = {};
    Object.keys(DataContract.FIELDS).forEach(f => {
      flat[f] = DataContract.resolveColumnIndex(mapping, f);
    });
    return flat;
  },

  validateColumnMapping(mapping) {
    const errors = [];
    if (!mapping || typeof mapping !== 'object') {
      return { valid: false, errors: ['列映射必须为对象'] };
    }
    if (!Array.isArray(mapping.headers)) errors.push('headers 必须为数组');
    if (!mapping.fields || typeof mapping.fields !== 'object') {
      errors.push('fields 必须为对象');
    }
    // 关键字段：部门 + (金额 或 数量+单价)
    const dept = DataContract.resolveColumnIndex(mapping, 'department');
    const amount = DataContract.resolveColumnIndex(mapping, 'amount');
    const qty = DataContract.resolveColumnIndex(mapping, 'quantity');
    const price = DataContract.resolveColumnIndex(mapping, 'unitPrice');
    if (dept === -1) errors.push('未映射"部门"关键列');
    if (amount === -1 && !(qty !== -1 && price !== -1)) {
      errors.push('未映射"金额"列，且无法通过数量×单价推算');
    }
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 3. 标准记录
  // =========================================================================
  /**
   * 创建清洗后的标准记录。数值字段已解析为数字，来源字段带上文件溯源信息。
   * @param {Object} o
   * @returns {Object} StandardRecord
   */
  createStandardRecord(o = {}) {
    return {
      recordId: o.recordId || DataContract._genId('rec'),
      // 溯源：来自哪个文件、哪个来源标签、哪个批次
      fileId: o.fileId || '',
      sourceLabel: o.sourceLabel || '',
      batchNote: o.batchNote || '',
      dataVersion: o.dataVersion || 'v1',
      rowIndex: o.rowIndex != null ? o.rowIndex : -1, // 在源文件清洗后数据里的行号

      department: o.department != null ? o.department : '',
      itemName: o.itemName != null ? o.itemName : '',
      specification: o.specification != null ? o.specification : '',
      unit: o.unit != null ? o.unit : '',
      quantity: o.quantity != null ? o.quantity : null,
      unitPrice: o.unitPrice != null ? o.unitPrice : null,
      amount: o.amount != null ? o.amount : null,
      category: o.category != null ? o.category : '',
      date: o.date != null ? o.date : '',
      month: o.month || null, // 归一化后的 YYYY-MM

      // 原始行（数组），保留以便复核与导出
      raw: o.raw || []
    };
  },

  validateStandardRecord(rec) {
    const errors = [];
    if (!rec || typeof rec !== 'object') {
      return { valid: false, errors: ['记录必须为对象'] };
    }
    if (!rec.recordId) errors.push('缺少 recordId');
    if (!rec.fileId) errors.push('缺少 fileId 溯源');
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 4. 异常记录
  // =========================================================================
  createAnomalyRecord(o = {}) {
    return {
      anomalyId: o.anomalyId || DataContract._genId('ano'),
      type: o.type || '',
      severity: o.severity || DataContract.ANOMALY_SEVERITY.WARNING,
      // 关联的标准记录（可为空，例如"缺失关键列"是文件级问题）
      recordId: o.recordId || null,
      fileId: o.fileId || '',
      sourceLabel: o.sourceLabel || '',
      rowIndex: o.rowIndex != null ? o.rowIndex : -1,
      field: o.field || '',        // 涉及的字段
      message: o.message || '',    // 人类可读的描述
      detail: o.detail || {}       // 结构化细节，如 {expected, actual}
    };
  },

  validateAnomalyRecord(a) {
    const errors = [];
    if (!a || typeof a !== 'object') {
      return { valid: false, errors: ['异常记录必须为对象'] };
    }
    if (!a.type) errors.push('缺少异常 type');
    const validTypes = Object.values(DataContract.ANOMALY_TYPES);
    if (a.type && !validTypes.includes(a.type)) {
      errors.push(`未知异常类型: ${a.type}`);
    }
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 5. 分析方案
  // =========================================================================
  /**
   * 创建分析方案：把"这套模板怎么识别、怎么判异常、预算多少"固化下来，
   * 下次导入相似模板可直接复用。
   * @param {Object} o
   * @returns {Object} AnalysisProfile
   */
  createAnalysisProfile(o = {}) {
    // 多表头模板：一个方案可容纳多套模板，真实台账常见"同一业务、多种表头版式"。
    // 兼容旧结构：若只传了顶层 headerSignature/fieldMappingByHeader，则自动折叠为
    // templates 里的第一套模板；同时保留顶层字段作为"主模板"镜像，便于旧代码读取。
    let templates = Array.isArray(o.templates) ? o.templates.slice() : [];
    if (templates.length === 0 &&
        ((o.headerSignature && o.headerSignature.length) ||
         (o.fieldMappingByHeader && Object.keys(o.fieldMappingByHeader).length))) {
      templates = [DataContract.createHeaderTemplate({
        name: '默认模板',
        headerSignature: o.headerSignature,
        fieldMappingByHeader: o.fieldMappingByHeader
      })];
    }
    // 主模板镜像（顶层字段）——取第一套模板，保证 profile.headerSignature 等旧访问仍可用
    const primary = templates[0] || null;

    return {
      profileId: o.profileId || DataContract._genId('prof'),
      name: o.name || '未命名方案',
      description: o.description || '',
      contractVersion: o.contractVersion || DATA_CONTRACT_VERSION,
      createdAt: o.createdAt || new Date().toISOString(),
      updatedAt: o.updatedAt || new Date().toISOString(),

      // 【多模板】一个方案内可保存多套表头模板
      templates: templates,

      // 主模板镜像（向后兼容旧字段访问；等于 templates[0]）
      headerSignature: primary ? primary.headerSignature : (o.headerSignature || []),
      fieldMappingByHeader: primary ? primary.fieldMappingByHeader : (o.fieldMappingByHeader || {}),

      // 异常判定规则（可覆盖默认值）
      anomalyRules: Object.assign({
        amountMismatchTolerance: 0.01, // 量额不符相对容差（1%）
        checkDuplicate: true,
        checkInvalidDate: true,
        dateMin: '2000-01', // 合理日期下界（YYYY-MM）
        dateMax: null       // null 表示不超过当前月
      }, o.anomalyRules || {}),

      // 部门预算（用于预算占用提醒）：{ 部门名: 预算金额 }
      departmentBudgets: o.departmentBudgets || {},
      budgetWarnThreshold: o.budgetWarnThreshold != null ? o.budgetWarnThreshold : 0.8
    };
  },

  /**
   * 创建一套表头模板（分析方案的组成单元）。
   * @param {Object} o
   * @returns {Object} HeaderTemplate
   */
  createHeaderTemplate(o = {}) {
    return {
      templateId: o.templateId || DataContract._genId('tpl'),
      name: o.name || '未命名模板',
      headerSignature: o.headerSignature || [],
      fieldMappingByHeader: o.fieldMappingByHeader || {}
    };
  },

  validateAnalysisProfile(p) {
    const errors = [];
    if (!p || typeof p !== 'object') {
      return { valid: false, errors: ['分析方案必须为对象'] };
    }
    if (!p.profileId) errors.push('缺少 profileId');
    if (!p.name) errors.push('缺少方案名称');
    if (p.anomalyRules && typeof p.anomalyRules !== 'object') {
      errors.push('anomalyRules 结构不合法');
    }
    if (p.departmentBudgets && typeof p.departmentBudgets !== 'object') {
      errors.push('departmentBudgets 结构不合法');
    }
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 6. 对比分析结果
  // =========================================================================
  /**
   * 创建对比分析结果容器（多批次对比 + 部门预算占用提醒）
   * @param {Object} o
   * @returns {Object} ComparisonResult
   */
  createComparisonResult(o = {}) {
    return {
      // 多批次对比：按维度（部门）× 分组（来源/批次）的金额矩阵
      multiBatch: o.multiBatch || {
        dimension: 'department', // 对比维度
        groupBy: 'sourceLabel',  // 分组依据：sourceLabel | batchNote | dataVersion
        groups: [],              // 分组名列表（如各来源标签）
        rows: []                 // [{ name, values:[按group的金额], total }]
      },
      // 部门预算占用提醒
      budget: o.budget || {
        threshold: 0.8,
        items: [] // [{ department, used, budget, usageRatio, status }]
      }
    };
  },

  validateComparisonResult(c) {
    const errors = [];
    if (!c || typeof c !== 'object') {
      return { valid: false, errors: ['对比结果必须为对象'] };
    }
    if (!c.multiBatch || typeof c.multiBatch !== 'object') {
      errors.push('缺少 multiBatch');
    }
    if (!c.budget || typeof c.budget !== 'object') {
      errors.push('缺少 budget');
    }
    return { valid: errors.length === 0, errors };
  },

  // =========================================================================
  // 7. 导出包
  // =========================================================================
  /**
   * 创建导出包结构。这是"完整结果包"的契约，Web 与 VBA 都以此为准，
   * 只是序列化载体不同（Web 可 JSON，VBA 落地为多工作表）。
   * @param {Object} o
   * @returns {Object} ExportPackage
   */
  createExportPackage(o = {}) {
    return {
      contractVersion: o.contractVersion || DATA_CONTRACT_VERSION,
      exportedAt: o.exportedAt || new Date().toISOString(),
      // 生成端：web | vba —— 用于说明能力差异
      generator: o.generator || 'web',
      capabilities: o.capabilities || DataContract.getCapabilities(o.generator || 'web'),

      // 汇总结果表
      summary: o.summary || null,
      // 来源文件摘要
      sourceFiles: o.sourceFiles || [],
      // 分析方案摘要
      profileSummary: o.profileSummary || null,

      // 各分析视图对应的数据
      views: o.views || {
        departmentAmount: null,
        departmentQuantity: null,
        category: null,
        monthly: null,
        multiBatch: null,
        budget: null
      },

      // 异常记录表
      anomalies: o.anomalies || [],

      // 图表快照信息（Web 为 dataURL，VBA 为图片文件引用）
      chartSnapshots: o.chartSnapshots || []
    };
  },

  validateExportPackage(pkg) {
    const errors = [];
    if (!pkg || typeof pkg !== 'object') {
      return { valid: false, errors: ['导出包必须为对象'] };
    }
    if (!pkg.exportedAt) errors.push('缺少 exportedAt 导出时间');
    if (!pkg.summary) errors.push('缺少 summary 汇总结果');
    if (!Array.isArray(pkg.sourceFiles)) errors.push('sourceFiles 必须为数组');
    if (!Array.isArray(pkg.anomalies)) errors.push('anomalies 必须为数组');
    if (!pkg.views || typeof pkg.views !== 'object') errors.push('缺少 views');
    if (!Array.isArray(pkg.chartSnapshots)) errors.push('chartSnapshots 必须为数组');
    return { valid: errors.length === 0, errors };
  },

  /**
   * 双端能力声明。这里集中定义 Web / VBA 的差异，导出包据此自描述。
   * 契约本身对两端一致；差异只体现在"可序列化格式"上。
   */
  getCapabilities(generator) {
    if (generator === 'vba') {
      return {
        excel: true,
        csv: true,
        chartImage: true,
        json: false,       // VBA 环境限制，不支持 JSON
        packageFormat: 'workbook' // 结果包以多工作表 + 图片文件承载
      };
    }
    // web
    return {
      excel: true,
      csv: true,
      chartImage: true,
      json: true,
      packageFormat: 'json+workbook'
    };
  },

  // =========================================================================
  // 工具
  // =========================================================================
  _genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
};

// 浏览器全局
if (typeof window !== 'undefined') {
  window.DataContract = DataContract;
  window.DATA_CONTRACT_VERSION = DATA_CONTRACT_VERSION;
}
// Node/测试环境
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DataContract, DATA_CONTRACT_VERSION };
}
