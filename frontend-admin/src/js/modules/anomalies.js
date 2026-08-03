/**
 * 异常检查模块
 * 对合并后的标准记录执行异常判定，输出异常记录供用户复核
 *
 * 数据契约：
 * - AnomalyRecord（异常记录）
 * - AnomalyReport（异常检查结果）
 */

// 异常类型定义（契约常量）
const ANOMALY_TYPES = {
  MISSING_KEY_COLUMN: 'missingKeyColumn',   // 缺失关键列（文件级）
  EMPTY_AMOUNT: 'emptyAmount',              // 空金额/金额无法识别且无法推算
  AMOUNT_MISMATCH: 'amountMismatch',        // 数量×单价 与 金额 明显不匹配
  DUPLICATE: 'duplicate',                   // 重复记录
  DATE_ANOMALY: 'dateAnomaly',              // 日期异常（无法解析/超出声明期间/未来日期）
  UNCLASSIFIABLE: 'unclassifiable'          // 无法归类（部门或物品名称为空）
};

const ANOMALY_TYPE_LABELS = {
  missingKeyColumn: '缺失关键列',
  emptyAmount: '空金额',
  amountMismatch: '数量金额不匹配',
  duplicate: '重复记录',
  dateAnomaly: '日期异常',
  unclassifiable: '无法归类'
};

class AnomalyChecker {
  /**
   * @param {Object} options
   *   mismatchToleranceRatio 金额不匹配容忍比例（默认 1%）
   *   mismatchToleranceAbs   金额不匹配容忍绝对值（默认 1 元）
   */
  constructor(options = {}) {
    this.options = {
      mismatchToleranceRatio: options.mismatchToleranceRatio ?? 0.01,
      mismatchToleranceAbs: options.mismatchToleranceAbs ?? 1
    };
  }

  /**
   * 文件级检查：缺失关键列
   * 关键列 = 部门、物品名称、（金额 或 数量×单价 可推算）
   * @param {DatasetManager} dataset
   * @returns {Array} AnomalyRecord
   */
  checkFiles(dataset) {
    const issues = [];
    for (const f of dataset.files) {
      const m = f.meta.mapping;
      const missing = [];
      if (m.department === undefined || m.department < 0) missing.push('部门');
      if (m.itemName === undefined || m.itemName < 0) missing.push('物品名称');
      const hasAmount = m.amount >= 0;
      const canCompute = m.quantity >= 0 && m.unitPrice >= 0;
      if (!hasAmount && !canCompute) missing.push('金额（且无数量×单价可推算）');

      if (missing.length > 0) {
        issues.push(this._makeIssue({
          type: ANOMALY_TYPES.MISSING_KEY_COLUMN,
          severity: 'error',
          sourceFileId: f.meta.fileId,
          sourceFileName: f.meta.fileName,
          rowIndex: null,
          description: `文件缺失关键列：${missing.join('、')}`,
          snapshot: { headers: f.meta.headers }
        }));
      }
    }
    return issues;
  }

  /**
   * 记录级检查
   * @param {Array} records - StandardRecord 列表
   * @param {Object} fileMetaMap - { fileId: FileMeta }（用于期间校验）
   * @returns {Array} AnomalyRecord
   */
  checkRecords(records, fileMetaMap = {}) {
    const issues = [];
    const seenKeys = new Map(); // 重复检测：key -> 首条 recordId
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    for (const r of records) {
      const meta = fileMetaMap[r.sourceFileId] || {};

      // 1) 无法归类：部门或物品名称为空
      if (!r.department || !r.itemName) {
        issues.push(this._makeIssue({
          type: ANOMALY_TYPES.UNCLASSIFIABLE,
          severity: 'warning',
          record: r,
          description: `第${r.rowIndex}行无法归类：${!r.department ? '部门为空' : ''}${!r.department && !r.itemName ? '、' : ''}${!r.itemName ? '物品名称为空' : ''}`
        }));
      }

      // 2) 空金额
      if (r.amountMissing) {
        issues.push(this._makeIssue({
          type: ANOMALY_TYPES.EMPTY_AMOUNT,
          severity: 'warning',
          record: r,
          description: `第${r.rowIndex}行金额为空或无法识别，且无法通过数量×单价推算`
        }));
      }

      // 3) 数量×单价 与 金额 明显不匹配（三者均有效时才判定）
      if (!r.amountMissing && !r.amountComputed &&
          DatasetManager.isNumericValue(r.quantity) && DatasetManager.isNumericValue(r.unitPrice) &&
          r.quantity !== 0 && r.unitPrice !== 0) {
        const expected = r.quantity * r.unitPrice;
        const diff = Math.abs(expected - r.amount);
        const tolerance = Math.max(this.options.mismatchToleranceAbs,
                                   Math.abs(r.amount) * this.options.mismatchToleranceRatio);
        if (diff > tolerance) {
          issues.push(this._makeIssue({
            type: ANOMALY_TYPES.AMOUNT_MISMATCH,
            severity: 'warning',
            record: r,
            description: `第${r.rowIndex}行金额(${r.amount})与数量×单价(${Math.round(expected * 100) / 100})差异 ${Math.round(diff * 100) / 100} 超出容忍范围`
          }));
        }
      }

      // 4) 重复记录（跨文件同样判定，键：部门+物品+数量+金额+日期）
      const dupKey = [r.department, r.itemName, r.specification, r.quantity, r.amount, r.date || r.dateRaw].join('¦');
      if (r.department && r.itemName) {
        if (seenKeys.has(dupKey)) {
          issues.push(this._makeIssue({
            type: ANOMALY_TYPES.DUPLICATE,
            severity: 'warning',
            record: r,
            description: `第${r.rowIndex}行与记录 ${seenKeys.get(dupKey)} 内容重复（部门/物品/规格/数量/金额/日期一致）`
          }));
        } else {
          seenKeys.set(dupKey, r.recordId);
        }
      }

      // 5) 日期异常
      if (r.dateRaw && !r.date && !r.month) {
        issues.push(this._makeIssue({
          type: ANOMALY_TYPES.DATE_ANOMALY,
          severity: 'warning',
          record: r,
          description: `第${r.rowIndex}行日期「${r.dateRaw}」无法解析`
        }));
      } else if (r.date) {
        if (r.date > todayIso) {
          issues.push(this._makeIssue({
            type: ANOMALY_TYPES.DATE_ANOMALY,
            severity: 'warning',
            record: r,
            description: `第${r.rowIndex}行日期(${r.date})晚于今天`
          }));
        } else if (meta.periodStart && r.date < meta.periodStart) {
          issues.push(this._makeIssue({
            type: ANOMALY_TYPES.DATE_ANOMALY,
            severity: 'info',
            record: r,
            description: `第${r.rowIndex}行日期(${r.date})早于文件声明期间起点(${meta.periodStart})`
          }));
        } else if (meta.periodEnd && r.date > meta.periodEnd) {
          issues.push(this._makeIssue({
            type: ANOMALY_TYPES.DATE_ANOMALY,
            severity: 'info',
            record: r,
            description: `第${r.rowIndex}行日期(${r.date})晚于文件声明期间终点(${meta.periodEnd})`
          }));
        }
      }
    }

    return issues;
  }

  /**
   * 完整检查：文件级 + 记录级
   * @param {DatasetManager} dataset
   * @returns {Object} AnomalyReport
   */
  check(dataset) {
    const records = dataset.records && dataset.records.length > 0
      ? dataset.records
      : dataset.mergeRecords();

    const fileMetaMap = {};
    for (const f of dataset.files) {
      fileMetaMap[f.meta.fileId] = f.meta;
    }

    const fileIssues = this.checkFiles(dataset);
    const recordIssues = this.checkRecords(records, fileMetaMap);
    const all = [...fileIssues, ...recordIssues];

    const byType = {};
    for (const type of Object.values(ANOMALY_TYPES)) {
      byType[type] = all.filter(a => a.type === type).length;
    }

    return {
      // —— 契约：异常检查结果 ——
      checkedAt: new Date().toISOString(),
      totalRecords: records.length,
      totalFiles: dataset.files.length,
      issueCount: all.length,
      errorCount: all.filter(a => a.severity === 'error').length,
      byType,
      issues: all
    };
  }

  _makeIssue({ type, severity, record = null, sourceFileId = null, sourceFileName = null, rowIndex = null, description, snapshot = null }) {
    return {
      // —— 契约：异常记录 ——
      anomalyId: `A-${type}-${Math.random().toString(36).substr(2, 8)}`,
      type,
      typeLabel: ANOMALY_TYPE_LABELS[type] || type,
      severity,                               // error | warning | info
      sourceFileId: record ? record.sourceFileId : sourceFileId,
      sourceFileName: record ? record.sourceFileName : sourceFileName,
      batchLabel: record ? record.batchLabel : '',
      rowIndex: record ? record.rowIndex : rowIndex,
      description,
      snapshot: snapshot || (record ? {
        department: record.department,
        itemName: record.itemName,
        specification: record.specification,
        quantity: record.quantity,
        unitPrice: record.unitPrice,
        amount: record.amount,
        date: record.date || record.dateRaw
      } : null)
    };
  }
}

// 创建全局实例
window.anomalyChecker = new AnomalyChecker();
window.ANOMALY_TYPES = ANOMALY_TYPES;
window.ANOMALY_TYPE_LABELS = ANOMALY_TYPE_LABELS;
