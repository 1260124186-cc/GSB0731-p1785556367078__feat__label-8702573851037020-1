/**
 * 分析方案模块
 * 将列别名模式、异常规则、预算配置保存为可复用的"分析方案"
 * 使用 localStorage 持久化（Web 版能力，VBA 不支持）
 */

class AnalysisPlanManager {
  constructor(storageKey) {
    this.storageKey = storageKey || 'office_supply_analysis_plans';
  }

  list() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  get(id) {
    return this.list().find(p => p.id === id) || null;
  }

  save(plan) {
    const plans = this.list();
    const now = new Date().toISOString();
    if (!plan.id) {
      plan.id = 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      plan.createdAt = now;
    }
    plan.updatedAt = now;

    const idx = plans.findIndex(p => p.id === plan.id);
    if (idx >= 0) {
      plans[idx] = plan;
    } else {
      plans.push(plan);
    }
    this.persist(plans);
    return plan;
  }

  remove(id) {
    const plans = this.list().filter(p => p.id !== id);
    this.persist(plans);
  }

  persist(plans) {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(plans));
    } catch (e) {
      console.warn('分析方案保存失败:', e);
    }
  }

  createFromContext(context) {
    const plan = DataContract.createDefaultPlan({
      name: context.name || '自定义方案',
      description: context.description || ''
    });

    if (context.columnPatterns) {
      Object.assign(plan.columnPatterns, context.columnPatterns);
    }
    if (context.anomalyRules) {
      Object.assign(plan.anomalyRules, context.anomalyRules);
    }
    if (context.budgets) {
      plan.budgets = context.budgets;
    }
    if (context.budgetThresholds) {
      plan.budgetThresholds = context.budgetThresholds;
    }
    if (context.defaultSource) plan.defaultSource = context.defaultSource;
    if (context.defaultDataVersion) plan.defaultDataVersion = context.defaultDataVersion;

    return plan;
  }

  summarize(plan) {
    if (!plan) return null;
    return {
      id: plan.id,
      name: plan.name,
      description: plan.description,
      updatedAt: plan.updatedAt,
      hasBudgets: !!(plan.budgets && Object.keys(plan.budgets).length > 0),
      budgetCount: plan.budgets ? Object.keys(plan.budgets).length : 0,
      tolerance: plan.anomalyRules ? plan.anomalyRules.qtyAmountTolerance : null
    };
  }
}

if (typeof window !== 'undefined') {
  window.AnalysisPlanManager = AnalysisPlanManager;
}
