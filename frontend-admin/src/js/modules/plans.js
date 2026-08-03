/**
 * 分析方案模块
 * 把一套列映射 + 预算 + 异常判定选项保存为"分析方案"，
 * 下次导入相似模板（表头签名一致）时可直接复用
 *
 * 数据契约：
 * - AnalysisPlan（分析方案）
 */

class AnalysisPlanStore {
  constructor(storageKey = 'oa_analysis_plans') {
    this.storageKey = storageKey;
    this._memoryFallback = [];   // localStorage 不可用时的降级
  }

  _readAll() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [...this._memoryFallback];
    }
  }

  _writeAll(plans) {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(plans));
    } catch (e) {
      this._memoryFallback = [...plans];
    }
  }

  /**
   * 列出全部方案
   */
  list() {
    return this._readAll();
  }

  get(planId) {
    return this._readAll().find(p => p.planId === planId) || null;
  }

  /**
   * 按表头签名查找可复用的方案
   */
  findBySignature(headerSignature) {
    return this._readAll().filter(p => p.headerSignature === headerSignature);
  }

  /**
   * 表头规范化
   */
  static normalizeHeader(h) {
    return String(h ?? '').trim().toLowerCase();
  }

  /**
   * 在目标表头中查找保存的列名
   * 精确匹配优先；失败则模糊匹配（互相包含且长度≥2，避免"单位/部门"这类单字误配）
   * @returns {number} 列索引，未命中返回 -1
   */
  static matchHeaderIndex(savedName, headers) {
    const target = AnalysisPlanStore.normalizeHeader(savedName);
    if (!target) return -1;

    // 1) 精确匹配
    let idx = headers.findIndex(h => AnalysisPlanStore.normalizeHeader(h) === target);
    if (idx !== -1) return idx;

    // 2) 模糊匹配（如方案存"部门"，文件列为"采购部门"；方案存"数量"，文件列为"采购数量"）
    if (target.length >= 2) {
      idx = headers.findIndex(h => {
        const hn = AnalysisPlanStore.normalizeHeader(h);
        return hn.length >= 2 && (hn.includes(target) || target.includes(hn));
      });
    }
    return idx;
  }

  /**
   * 校验恢复出的映射是否满足分析所需的关键字段
   * 与 AnomalyChecker 的关键列口径一致：部门 + 物品名称 +（金额 或 数量×单价）
   */
  static requiredSatisfied(mapping) {
    if (mapping.department === undefined || mapping.department < 0) return false;
    if (mapping.itemName === undefined || mapping.itemName < 0) return false;
    const hasAmount = mapping.amount >= 0;
    const canCompute = mapping.quantity >= 0 && mapping.unitPrice >= 0;
    return hasAmount || canCompute;
  }

  /**
   * 计算方案与目标文件的匹配度
   * @returns {{score: number, matchType: 'exact'|'similar'}} score=命中字段数/方案保存字段数
   */
  matchScore(plan, fileMeta) {
    let saved = 0;
    let matched = 0;
    for (const field of STANDARD_FIELDS) {
      const s = plan.mappingByName[field.key];
      if (!s) continue;
      saved++;
      if (AnalysisPlanStore.matchHeaderIndex(s.headerName, fileMeta.headers) !== -1) {
        matched++;
      }
    }
    return {
      score: saved > 0 ? matched / saved : 0,
      matchType: plan.headerSignature === fileMeta.headerSignature ? 'exact' : 'similar'
    };
  }

  /**
   * 查找可复用于目标文件的方案（覆盖相似模板）
   * @param {Object} fileMeta - 目标 FileMeta
   * @param {number} minScore - 最低匹配度（默认 0.5）
   * @returns {Array} [{plan, score, matchType}] 按匹配度降序，只含必填字段可满足的
   */
  findSimilar(fileMeta, minScore = 0.5) {
    const candidates = [];
    for (const plan of this._readAll()) {
      const result = this.applyToFile(plan, fileMeta);
      if (!result) continue;
      const { score, matchType } = this.matchScore(plan, fileMeta);
      // 同签名方案不受 minScore 限制
      if (matchType === 'exact' || score >= minScore) {
        candidates.push({ plan, score, matchType });
      }
    }
    return candidates.sort((a, b) => {
      if ((a.matchType === 'exact') !== (b.matchType === 'exact')) {
        return a.matchType === 'exact' ? -1 : 1;
      }
      return b.score - a.score;
    });
  }

  /**
   * 删除方案
   */
  delete(planId) {
    this._writeAll(this._readAll().filter(p => p.planId !== planId));
  }

  /**
   * 从当前数据集生成方案
   * @param {string} name - 方案名
   * @param {Object} fileMeta - 作为模板的 FileMeta（取第一个已确认映射的文件）
   * @param {Object} budgets - 部门预算 { 部门: 金额 }
   * @param {Object} options - 异常判定选项
   * @returns {Object} AnalysisPlan
   */
  createFromFileMeta(name, fileMeta, budgets = {}, options = {}) {
    // 映射同时记录列名和列索引：恢复时优先按列名匹配，索引兜底
    const mappingByName = {};
    for (const field of STANDARD_FIELDS) {
      const idx = fileMeta.mapping[field.key];
      if (idx >= 0) {
        mappingByName[field.key] = { headerName: fileMeta.headers[idx], index: idx };
      }
    }

    return {
      // —— 契约：分析方案 ——
      planId: `P-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      name: name || `方案-${fileMeta.sourceLabel || fileMeta.fileName}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      templateFileName: fileMeta.fileName,
      headerSignature: fileMeta.headerSignature,
      headers: [...fileMeta.headers],
      mappingByName,                                  // { fieldKey: {headerName, index} }
      sourceLabel: fileMeta.sourceLabel,
      budgets: { ...budgets },                        // { 部门: 预算金额 }
      options: {
        mismatchToleranceRatio: options.mismatchToleranceRatio ?? 0.01,
        mismatchToleranceAbs: options.mismatchToleranceAbs ?? 1
      }
    };
  }

  /**
   * 保存方案（同名同签名则更新）
   */
  save(plan) {
    const plans = this._readAll();
    const existing = plans.findIndex(p =>
      p.planId === plan.planId ||
      (p.headerSignature === plan.headerSignature && p.name === plan.name)
    );
    plan.updatedAt = new Date().toISOString();
    if (existing >= 0) {
      plans[existing] = plan;
    } else {
      plans.push(plan);
    }
    this._writeAll(plans);
    return plan;
  }

  /**
   * 把方案应用到某个文件：按列名恢复列映射（精确优先、相似列名模糊匹配、
   * 同签名时索引兜底），并校验关键字段是否齐全
   * @param {Object} plan - AnalysisPlan
   * @param {Object} fileMeta - 目标 FileMeta
   * @returns {Object|null} { mapping, score, matchType }；关键字段无法满足时返回 null
   */
  applyToFile(plan, fileMeta) {
    const sameSignature = plan.headerSignature === fileMeta.headerSignature;
    const mapping = {};

    for (const field of STANDARD_FIELDS) {
      const saved = plan.mappingByName[field.key];
      if (!saved) {
        mapping[field.key] = -1;
        continue;
      }
      // 1) 列名匹配（精确 + 相似）
      let idx = AnalysisPlanStore.matchHeaderIndex(saved.headerName, fileMeta.headers);
      // 2) 索引兜底：仅限完全同签名模板（列位置可信）
      if (idx === -1 && sameSignature && saved.index >= 0 && saved.index < fileMeta.headers.length) {
        idx = saved.index;
      }
      mapping[field.key] = idx;
    }

    // 关键字段不满足（缺部门/物品，或既无金额也无法推算）则不可复用
    if (!AnalysisPlanStore.requiredSatisfied(mapping)) return null;

    const { score, matchType } = this.matchScore(plan, fileMeta);
    return { mapping, score, matchType };
  }

  /**
   * 生成方案摘要（用于导出包，剔除大字段）
   */
  summarize(plan) {
    if (!plan) return null;
    return {
      planId: plan.planId,
      name: plan.name,
      templateFileName: plan.templateFileName,
      updatedAt: plan.updatedAt,
      source: 'saved',                              // 来源：已保存方案
      mapping: Object.entries(plan.mappingByName).reduce((acc, [k, v]) => {
        acc[k] = v.headerName;
        return acc;
      }, {}),
      budgets: { ...plan.budgets },
      options: { ...plan.options }
    };
  }
}

// 创建全局实例
window.analysisPlanStore = new AnalysisPlanStore();
