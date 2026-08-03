/**
 * 异常检查模块 (Anomaly)
 * ---------------------------------------------------------------------------
 * 基于合并后的标准记录 + 每份文件的列映射，生成异常记录表，供用户复核。
 * 覆盖用户要求的六类：
 *   1. 缺失关键列   —— 文件级：列映射里部门/金额(或数量+单价)缺失
 *   2. 空金额       —— 行级：金额为空或无法解析
 *   3. 量额不匹配   —— 行级：数量×单价 与 金额 明显不符（相对容差可配）
 *   4. 重复记录     —— 行级：部门+物品+规格+数量+金额+日期 全同
 *   5. 日期异常     —— 行级：无法解析 / 超出合理范围
 *   6. 无法归类     —— 行级：缺部门 或 缺物品名称/类别
 *
 * 判定语义沿用 VBA Module_DataProcess.ValidateData（空部门 / 空物品 / 无效金额），
 * 并按审计需要扩展为结构化 AnomalyRecord（DataContract 结构）。
 * ---------------------------------------------------------------------------
 */

class AnomalyModule {
  constructor() {
    this.lastResult = null;
  }

  _defaultRules() {
    return {
      amountMismatchTolerance: 0.01,
      checkDuplicate: true,
      checkInvalidDate: true,
      dateMin: '2000-01',
      dateMax: null // null => 当前月
    };
  }

  _currentMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  /**
   * 主入口。
   * @param {Object} params
   *  - records: StandardRecord[]（合并后的全部记录）
   *  - files: [{ meta, mapping }]（用于文件级"缺失关键列"检查）
   *  - rules: 覆盖默认规则（通常来自 AnalysisProfile.anomalyRules）
   * @returns {Object} { anomalies, stats }
   */
  detect({ records = [], files = [], rules = {} } = {}) {
    const R = Object.assign(this._defaultRules(), rules || {});
    const dateMax = R.dateMax || this._currentMonth();
    const anomalies = [];

    // ---- 文件级：缺失关键列 ----
    files.forEach(f => {
      const mapping = f.mapping;
      const meta = f.meta || {};
      const dept = DataContract.resolveColumnIndex(mapping, 'department');
      const amount = DataContract.resolveColumnIndex(mapping, 'amount');
      const qty = DataContract.resolveColumnIndex(mapping, 'quantity');
      const price = DataContract.resolveColumnIndex(mapping, 'unitPrice');

      if (dept === -1) {
        anomalies.push(DataContract.createAnomalyRecord({
          type: DataContract.ANOMALY_TYPES.MISSING_KEY_COLUMN,
          severity: DataContract.ANOMALY_SEVERITY.ERROR,
          fileId: meta.fileId, sourceLabel: meta.sourceLabel,
          field: 'department',
          message: `文件"${meta.fileName || meta.sourceLabel}"缺失关键列：部门`
        }));
      }
      if (amount === -1 && !(qty !== -1 && price !== -1)) {
        anomalies.push(DataContract.createAnomalyRecord({
          type: DataContract.ANOMALY_TYPES.MISSING_KEY_COLUMN,
          severity: DataContract.ANOMALY_SEVERITY.ERROR,
          fileId: meta.fileId, sourceLabel: meta.sourceLabel,
          field: 'amount',
          message: `文件"${meta.fileName || meta.sourceLabel}"缺失金额列，且无数量+单价可推算`
        }));
      }
    });

    // ---- 行级检查 ----
    const seen = new Map(); // 去重键 -> 首次出现的 recordId

    records.forEach(rec => {
      // 6. 无法归类：缺部门 或 缺物品(且缺类别)
      const hasCategory = (rec.category && rec.category.length) || (rec.itemName && rec.itemName.length);
      if (!rec.department || !hasCategory) {
        anomalies.push(this._row(rec, {
          type: DataContract.ANOMALY_TYPES.UNCLASSIFIED,
          severity: DataContract.ANOMALY_SEVERITY.ERROR,
          field: !rec.department ? 'department' : 'itemName',
          message: !rec.department ? '记录缺少部门，无法归类' : '记录缺少物品名称/类别，无法归类'
        }));
      }

      // 2. 空金额
      if (rec.amount === null || rec.amount === undefined || rec.amount === 0 || Number.isNaN(rec.amount)) {
        // 金额为 0 也提示（采购金额为 0 属于需复核项）
        anomalies.push(this._row(rec, {
          type: DataContract.ANOMALY_TYPES.EMPTY_AMOUNT,
          severity: DataContract.ANOMALY_SEVERITY.WARNING,
          field: 'amount',
          message: '金额为空或为0，请复核',
          detail: { amount: rec.amount }
        }));
      }

      // 3. 量额不匹配：有数量、单价、金额三者时校验
      if (rec.quantity != null && rec.unitPrice != null && rec.amount != null &&
          rec.quantity !== 0 && rec.unitPrice !== 0 && rec.amount !== 0) {
        const expected = rec.quantity * rec.unitPrice;
        const denom = Math.max(Math.abs(expected), Math.abs(rec.amount), 1);
        const relDiff = Math.abs(expected - rec.amount) / denom;
        if (relDiff > R.amountMismatchTolerance) {
          anomalies.push(this._row(rec, {
            type: DataContract.ANOMALY_TYPES.AMOUNT_MISMATCH,
            severity: DataContract.ANOMALY_SEVERITY.WARNING,
            field: 'amount',
            message: `数量×单价(${this._round(expected)}) 与 金额(${this._round(rec.amount)}) 不匹配`,
            detail: { expected: this._round(expected), actual: this._round(rec.amount), relDiff: this._round(relDiff) }
          }));
        }
      }

      // 5. 日期异常
      if (R.checkInvalidDate) {
        const hasDateText = rec.date && String(rec.date).trim().length > 0;
        if (hasDateText && !rec.month) {
          anomalies.push(this._row(rec, {
            type: DataContract.ANOMALY_TYPES.INVALID_DATE,
            severity: DataContract.ANOMALY_SEVERITY.WARNING,
            field: 'date',
            message: `日期"${rec.date}"无法解析`,
            detail: { date: rec.date }
          }));
        } else if (rec.month) {
          if (rec.month < R.dateMin || rec.month > dateMax) {
            anomalies.push(this._row(rec, {
              type: DataContract.ANOMALY_TYPES.INVALID_DATE,
              severity: DataContract.ANOMALY_SEVERITY.WARNING,
              field: 'date',
              message: `日期${rec.month}超出合理范围(${R.dateMin} ~ ${dateMax})`,
              detail: { month: rec.month, min: R.dateMin, max: dateMax }
            }));
          }
        }
      }

      // 4. 重复记录
      if (R.checkDuplicate) {
        const key = this._dupKey(rec);
        if (seen.has(key)) {
          anomalies.push(this._row(rec, {
            type: DataContract.ANOMALY_TYPES.DUPLICATE,
            severity: DataContract.ANOMALY_SEVERITY.WARNING,
            field: '',
            message: '疑似重复记录（部门/物品/规格/数量/金额/日期全同）',
            detail: { duplicateOf: seen.get(key) }
          }));
        } else {
          seen.set(key, rec.recordId);
        }
      }
    });

    const stats = this._summarize(anomalies);
    this.lastResult = { anomalies, stats };
    return this.lastResult;
  }

  _row(rec, o) {
    return DataContract.createAnomalyRecord(Object.assign({
      recordId: rec.recordId,
      fileId: rec.fileId,
      sourceLabel: rec.sourceLabel,
      rowIndex: rec.rowIndex
    }, o));
  }

  _dupKey(rec) {
    return [rec.department, rec.itemName, rec.specification, rec.quantity, rec.amount, rec.date].join('||');
  }

  _round(n) {
    return Math.round(n * 100) / 100;
  }

  _summarize(anomalies) {
    const byType = {};
    Object.values(DataContract.ANOMALY_TYPES).forEach(t => { byType[t] = 0; });
    let errorCount = 0, warningCount = 0;
    anomalies.forEach(a => {
      byType[a.type] = (byType[a.type] || 0) + 1;
      if (a.severity === DataContract.ANOMALY_SEVERITY.ERROR) errorCount++;
      else warningCount++;
    });
    return { total: anomalies.length, byType, errorCount, warningCount };
  }

  /**
   * 转为导出/表格友好的行数组。
   */
  toRows(anomalies) {
    const typeLabels = {
      [DataContract.ANOMALY_TYPES.MISSING_KEY_COLUMN]: '缺失关键列',
      [DataContract.ANOMALY_TYPES.EMPTY_AMOUNT]: '空金额',
      [DataContract.ANOMALY_TYPES.AMOUNT_MISMATCH]: '量额不匹配',
      [DataContract.ANOMALY_TYPES.DUPLICATE]: '重复记录',
      [DataContract.ANOMALY_TYPES.INVALID_DATE]: '日期异常',
      [DataContract.ANOMALY_TYPES.UNCLASSIFIED]: '无法归类'
    };
    return anomalies.map(a => ({
      type: typeLabels[a.type] || a.type,
      severity: a.severity === 'error' ? '错误' : '警告',
      sourceLabel: a.sourceLabel || '',
      rowIndex: a.rowIndex >= 0 ? a.rowIndex + 1 : '',
      field: a.field || '',
      message: a.message || ''
    }));
  }

  reset() {
    this.lastResult = null;
  }
}

if (typeof window !== 'undefined') {
  window.AnomalyModule = AnomalyModule;
  window.anomalyModule = new AnomalyModule();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AnomalyModule };
}
