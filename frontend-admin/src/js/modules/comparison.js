/**
 * 对比分析模块
 * 提供多批次对比与部门预算占用分析
 *
 * 数据契约：
 * - BatchComparisonResult（多批次对比结果）
 * - BudgetUsageResult（部门预算占用结果）
 */

// 预算占用级别（契约常量）
const BUDGET_LEVELS = {
  NONE: 'none',         // 未设置预算
  NORMAL: 'normal',     // 占用 < 80%
  WARNING: 'warning',   // 80% <= 占用 <= 100%
  EXCEEDED: 'exceeded'  // 占用 > 100%
};

const BUDGET_LEVEL_LABELS = {
  none: '未设预算',
  normal: '正常',
  warning: '接近上限',
  exceeded: '已超支'
};

class ComparisonModule {
  constructor() {
    this.comparisonResult = null;
    this.budgetResult = null;
  }

  /**
   * 多批次对比
   * @param {Array} records - StandardRecord 列表
   * @returns {Object} BatchComparisonResult
   */
  compareByBatch(records) {
    const batchMap = new Map();   // batchLabel -> 聚合
    const deptBatch = {};         // dept -> { batch -> amount }

    for (const r of records) {
      const batch = r.batchLabel || r.sourceFileName || '未标记批次';
      if (!batchMap.has(batch)) {
        batchMap.set(batch, {
          batchLabel: batch,
          totalAmount: 0,
          totalQuantity: 0,
          recordCount: 0,
          departments: new Set(),
          months: new Set()
        });
      }
      const agg = batchMap.get(batch);
      agg.totalAmount += r.amount;
      agg.totalQuantity += r.quantity;
      agg.recordCount += 1;
      if (r.department) agg.departments.add(r.department);
      if (r.month) agg.months.add(r.month);

      if (r.department) {
        if (!deptBatch[r.department]) deptBatch[r.department] = {};
        deptBatch[r.department][batch] = Math.round(((deptBatch[r.department][batch] || 0) + r.amount) * 100) / 100;
      }
    }

    // 按批次内最早月份排序（无月份则按名称）
    const batches = Array.from(batchMap.values())
      .map(b => ({
        batchLabel: b.batchLabel,
        totalAmount: Math.round(b.totalAmount * 100) / 100,
        totalQuantity: b.totalQuantity,
        recordCount: b.recordCount,
        departmentCount: b.departments.size,
        firstMonth: Array.from(b.months).sort()[0] || '',
        lastMonth: Array.from(b.months).sort().slice(-1)[0] || ''
      }))
      .sort((a, b) => (a.firstMonth || a.batchLabel).localeCompare(b.firstMonth || b.batchLabel));

    // 环比：相邻批次金额变化
    for (let i = 0; i < batches.length; i++) {
      if (i === 0) {
        batches[i].amountChange = null;
        batches[i].amountChangeRate = null;
      } else {
        const prev = batches[i - 1].totalAmount;
        const cur = batches[i].totalAmount;
        batches[i].amountChange = Math.round((cur - prev) * 100) / 100;
        batches[i].amountChangeRate = prev !== 0
          ? Math.round(((cur - prev) / prev) * 10000) / 100
          : null;
      }
    }

    // 部门×批次金额矩阵（行=部门，列=批次，按部门总额降序）
    const batchLabels = batches.map(b => b.batchLabel);
    const departments = Object.entries(deptBatch)
      .map(([dept, byBatch]) => {
        const total = Object.values(byBatch).reduce((s, v) => s + v, 0);
        return {
          department: dept,
          total: Math.round(total * 100) / 100,
          byBatch: batchLabels.map(bl => byBatch[bl] ?? 0)
        };
      })
      .sort((a, b) => b.total - a.total);

    this.comparisonResult = {
      // —— 契约：多批次对比结果 ——
      batchCount: batches.length,
      batches,                                  // [{batchLabel,totalAmount,totalQuantity,recordCount,departmentCount,firstMonth,lastMonth,amountChange,amountChangeRate}]
      batchLabels,
      departments                               // [{department,total,byBatch:[按 batchLabels 顺序]}]
    };
    return this.comparisonResult;
  }

  /**
   * 部门预算占用分析
   * @param {Array} records - StandardRecord 列表
   * @param {Object} budgets - { 部门名: 预算金额 }
   * @returns {Object} BudgetUsageResult
   */
  budgetUsage(records, budgets = {}) {
    const deptUsed = {};
    for (const r of records) {
      if (!r.department) continue;
      deptUsed[r.department] = Math.round(((deptUsed[r.department] || 0) + r.amount) * 100) / 100;
    }

    // 合并：有消费的部门 + 设置了预算的部门
    const deptNames = Array.from(new Set([...Object.keys(deptUsed), ...Object.keys(budgets)]));

    const items = deptNames.map(dept => {
      const used = deptUsed[dept] || 0;
      const budget = typeof budgets[dept] === 'number' && budgets[dept] > 0 ? budgets[dept] : null;
      let level = BUDGET_LEVELS.NONE;
      let ratio = null;
      if (budget !== null) {
        ratio = Math.round((used / budget) * 10000) / 100; // 百分比
        if (ratio > 100) level = BUDGET_LEVELS.EXCEEDED;
        else if (ratio >= 80) level = BUDGET_LEVELS.WARNING;
        else level = BUDGET_LEVELS.NORMAL;
      }
      return {
        department: dept,
        budget,
        used,
        remaining: budget !== null ? Math.round((budget - used) * 100) / 100 : null,
        ratio,                                    // 占用率（%），无预算为 null
        level,
        levelLabel: BUDGET_LEVEL_LABELS[level]
      };
    }).sort((a, b) => {
      // 超支 > 接近上限 > 正常 > 未设预算；同级按占用率降序
      const order = { exceeded: 0, warning: 1, normal: 2, none: 3 };
      if (order[a.level] !== order[b.level]) return order[a.level] - order[b.level];
      return (b.ratio ?? -1) - (a.ratio ?? -1);
    });

    this.budgetResult = {
      // —— 契约：部门预算占用结果 ——
      hasBudget: items.some(i => i.budget !== null),
      exceededCount: items.filter(i => i.level === BUDGET_LEVELS.EXCEEDED).length,
      warningCount: items.filter(i => i.level === BUDGET_LEVELS.WARNING).length,
      items
    };
    return this.budgetResult;
  }

  reset() {
    this.comparisonResult = null;
    this.budgetResult = null;
  }
}

// 创建全局实例
window.comparisonModule = new ComparisonModule();
window.BUDGET_LEVELS = BUDGET_LEVELS;
window.BUDGET_LEVEL_LABELS = BUDGET_LEVEL_LABELS;
