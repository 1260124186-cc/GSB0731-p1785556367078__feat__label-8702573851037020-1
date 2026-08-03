/**
 * 审计分析模块
 * 提供三类管理视角能力：
 *  1. 异常检查：缺失关键列、空金额、数量金额不匹配、重复记录、日期异常、无法归类等；
 *  2. 多批次对比：按"批次"（文件 meta.batch，缺省回退到文件名）分组，
 *     输出各批次在各部门上的金额矩阵，便于横向对比；
 *  3. 部门预算占用：依据分析方案中的预算配置，计算每个部门预算使用率，
 *     给出 normal/warning/critical 三档提醒。
 *
 * 所有输入均为 MultiImportManager 产出的标准记录与文件摘要，
 * 不直接依赖原始 Excel 行，保证 Web/VBA 两端口径一致。
 */

const AuditModule = (function () {

  const T = DataContract.ANOMALY_TYPES;

  function checkColumnMapping(entry) {
    const anomalies = [];
    const f = entry.columnMapping.fields;
    DataContract.STANDARD_FIELDS.forEach(field => {
      if (field.required && f[field.key].index === -1) {
        anomalies.push(DataContract.createAnomaly({
          type: T.MISSING_REQUIRED_COLUMN,
          severity: DataContract.ANOMALY_SEVERITY[T.MISSING_REQUIRED_COLUMN],
          fileId: entry.meta.id,
          fileName: entry.meta.name,
          field: field.key,
          message: `文件缺少必填列：${field.label}`
        }));
      }
    });
    return anomalies;
  }

  function checkRecord(rec, entry, rules) {
    const anomalies = [];
    rules = rules || {};
    const tolerance = rules.amountQtyTolerance != null ? rules.amountQtyTolerance : 0.01;

    if (!rec.department) {
      anomalies.push(DataContract.createAnomaly({
        type: T.EMPTY_DEPARTMENT,
        severity: DataContract.ANOMALY_SEVERITY[T.EMPTY_DEPARTMENT],
        fileId: rec._fileId,
        fileName: entry.meta.name,
        rowIndex: rec._sourceRow,
        recordId: rec._recordId,
        field: 'department',
        message: '部门字段为空'
      }));
    }

    if (rec.amount === 0 || rec.amount === null || rec.amount === undefined) {
      anomalies.push(DataContract.createAnomaly({
        type: T.EMPTY_AMOUNT,
        severity: DataContract.ANOMALY_SEVERITY[T.EMPTY_AMOUNT],
        fileId: rec._fileId,
        fileName: entry.meta.name,
        rowIndex: rec._sourceRow,
        recordId: rec._recordId,
        field: 'amount',
        message: '金额为空或为0'
      }));
    }

    if (rec.amount < 0 || rec.quantity < 0 || rec.unitPrice < 0) {
      anomalies.push(DataContract.createAnomaly({
        type: T.NEGATIVE_VALUE,
        severity: DataContract.ANOMALY_SEVERITY[T.NEGATIVE_VALUE],
        fileId: rec._fileId,
        fileName: entry.meta.name,
        rowIndex: rec._sourceRow,
        recordId: rec._recordId,
        message: '存在负值（金额/数量/单价）',
        actual: { amount: rec.amount, quantity: rec.quantity, unitPrice: rec.unitPrice }
      }));
    }

    if (rec.unitPrice > 0 && rec.quantity > 0 && rec.amount > 0) {
      const calc = Math.round(rec.quantity * rec.unitPrice * 100) / 100;
      const diff = Math.abs(calc - rec.amount);
      const base = Math.max(Math.abs(rec.amount), 1);
      if (diff / base > tolerance && diff > 0.05) {
        anomalies.push(DataContract.createAnomaly({
          type: T.AMOUNT_QTY_MISMATCH,
          severity: DataContract.ANOMALY_SEVERITY[T.AMOUNT_QTY_MISMATCH],
          fileId: rec._fileId,
          fileName: entry.meta.name,
          rowIndex: rec._sourceRow,
          recordId: rec._recordId,
          message: `金额 ${rec.amount} 与 数量×单价 ${calc} 不匹配`,
          expected: calc,
          actual: rec.amount
        }));
      }
    }

    const f = entry.columnMapping.fields;
    if (f.date && f.date.index !== -1) {
      const raw = entry.cleanedRows[rec._sourceRow - entry.meta.headerRowIndex - 2];
      if (raw) {
        const rawDate = raw[f.date.index];
        if (rawDate && !rec.date) {
          anomalies.push(DataContract.createAnomaly({
            type: T.INVALID_DATE,
            severity: DataContract.ANOMALY_SEVERITY[T.INVALID_DATE],
            fileId: rec._fileId,
            fileName: entry.meta.name,
            rowIndex: rec._sourceRow,
            recordId: rec._recordId,
            field: 'date',
            message: `日期无法解析：${rawDate}`,
            actual: rawDate
          }));
        }
      }
    }

    if (!rec.itemName) {
      anomalies.push(DataContract.createAnomaly({
        type: T.UNCATEGORIZED,
        severity: DataContract.ANOMALY_SEVERITY[T.UNCATEGORIZED],
        fileId: rec._fileId,
        fileName: entry.meta.name,
        rowIndex: rec._sourceRow,
        recordId: rec._recordId,
        field: 'itemName',
        message: '物品名称为空，无法归类'
      }));
    }

    return anomalies;
  }

  function detectDuplicates(records, rules) {
    rules = rules || {};
    if (rules.detectDuplicates === false) return [];
    const fields = rules.duplicateFields && rules.duplicateFields.length
      ? rules.duplicateFields
      : ['department', 'itemName', 'amount', 'date'];

    const groups = {};
    records.forEach(rec => {
      const key = fields.map(k => String(rec[k] == null ? '' : rec[k]).trim()).join('||');
      if (!groups[key]) groups[key] = [];
      groups[key].push(rec);
    });

    const anomalies = [];
    Object.keys(groups).forEach(key => {
      const list = groups[key];
      if (list.length > 1 && key.replace(/\|/g, '') !== '') {
        list.forEach(rec => {
          anomalies.push(DataContract.createAnomaly({
            type: T.DUPLICATE_RECORD,
            severity: DataContract.ANOMALY_SEVERITY[T.DUPLICATE_RECORD],
            fileId: rec._fileId,
            fileName: '',
            rowIndex: rec._sourceRow,
            recordId: rec._recordId,
            message: `疑似重复记录（共${list.length}条）：${key.replace(/\|\|/g, ' / ')}`
          }));
        });
      }
    });
    return anomalies;
  }

  function runAnomalyChecks(manager, scheme) {
    const anomalies = [];
    const rules = scheme ? scheme.anomalyRules : null;

    manager.entries.forEach(entry => {
      anomalies.push.apply(anomalies, checkColumnMapping(entry));
      if (entry.parseError) {
        anomalies.push(DataContract.createAnomaly({
          type: T.MISSING_REQUIRED_COLUMN,
          severity: 'error',
          fileId: entry.meta.id,
          fileName: entry.meta.name,
          message: '文件解析失败：' + entry.parseError
        }));
        return;
      }
      entry.records.forEach(rec => {
        anomalies.push.apply(anomalies, checkRecord(rec, entry, rules));
      });
    });

    anomalies.push.apply(anomalies, detectDuplicates(manager.getAllRecords(), rules));

    const fileMap = {};
    manager.entries.forEach(e => { fileMap[e.meta.id] = e.meta.name; });
    anomalies.forEach(a => { if (!a.fileName && fileMap[a.fileId]) a.fileName = fileMap[a.fileId]; });

    return anomalies;
  }

  function compareBatches(manager) {
    const result = DataContract.createBatchComparison();
    const groups = manager.getBatchGroups();
    const deptSet = new Set();
    const batchTotals = {};

    groups.forEach(g => {
      result.batches.push(g.batch);
      batchTotals[g.batch] = 0;
      g.records.forEach(r => {
        if (r.department) deptSet.add(r.department);
        batchTotals[g.batch] += Number(r.amount) || 0;
      });
    });

    result.departments = Array.from(deptSet).sort();

    result.departments.forEach(dept => {
      const row = { department: dept, values: {}, total: 0 };
      groups.forEach(g => {
        const sum = g.records
          .filter(r => r.department === dept)
          .reduce((s, r) => s + (Number(r.amount) || 0), 0);
        row.values[g.batch] = Math.round(sum * 100) / 100;
        row.total += sum;
      });
      row.total = Math.round(row.total * 100) / 100;
      result.matrix.push(row);
    });

    const totals = Object.values(batchTotals);
    result.summary = {
      totalBatches: groups.length,
      totalAmount: Math.round(totals.reduce((a, b) => a + b, 0) * 100) / 100,
      maxBatchAmount: totals.length ? Math.round(Math.max.apply(null, totals) * 100) / 100 : 0,
      minBatchAmount: totals.length ? Math.round(Math.min.apply(null, totals) * 100) / 100 : 0,
      avgBatchAmount: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100 : 0
    };

    return result;
  }

  function analyzeBudget(records, budgetConfig) {
    const config = budgetConfig || {};
    const warn = config.warningThreshold != null ? config.warningThreshold : 0.8;
    const crit = config.criticalThreshold != null ? config.criticalThreshold : 1.0;
    const defaultBudget = config.defaultBudget || 0;
    const departmentBudgets = config.departmentBudgets || {};

    const used = {};
    records.forEach(r => {
      if (!r.department) return;
      used[r.department] = (used[r.department] || 0) + (Number(r.amount) || 0);
    });

    const allDepts = new Set(Object.keys(used).concat(Object.keys(departmentBudgets)));
    const alerts = [];
    allDepts.forEach(dept => {
      const budget = departmentBudgets[dept] != null ? Number(departmentBudgets[dept]) : defaultBudget;
      const u = Math.round((used[dept] || 0) * 100) / 100;
      const rate = budget > 0 ? u / budget : 0;
      let level = 'normal';
      let message = '预算使用正常';
      if (budget <= 0) {
        level = 'info';
        message = '未配置预算';
      } else if (rate >= crit) {
        level = 'critical';
        message = `预算已超支（${(rate * 100).toFixed(1)}%）`;
      } else if (rate >= warn) {
        level = 'warning';
        message = `预算使用接近上限（${(rate * 100).toFixed(1)}%）`;
      } else {
        message = `预算使用 ${(rate * 100).toFixed(1)}%`;
      }
      alerts.push(DataContract.createBudgetAlert({
        department: dept,
        budget: Math.round(budget * 100) / 100,
        used: u,
        remaining: Math.round((budget - u) * 100) / 100,
        usageRate: Math.round(rate * 1000) / 1000,
        level,
        message
      }));
    });

    alerts.sort((a, b) => b.usageRate - a.usageRate);
    return alerts;
  }

  function summarizeAnomalies(anomalies) {
    const byType = {};
    const bySeverity = { error: 0, warning: 0, info: 0 };
    anomalies.forEach(a => {
      byType[a.type] = (byType[a.type] || 0) + 1;
      if (bySeverity[a.severity] !== undefined) bySeverity[a.severity]++;
    });
    return { total: anomalies.length, byType, bySeverity };
  }

  return {
    runAnomalyChecks,
    compareBatches,
    analyzeBudget,
    summarizeAnomalies,
    checkRecord,
    checkColumnMapping,
    detectDuplicates
  };
})();

if (typeof window !== 'undefined') {
  window.AuditModule = AuditModule;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AuditModule;
}
