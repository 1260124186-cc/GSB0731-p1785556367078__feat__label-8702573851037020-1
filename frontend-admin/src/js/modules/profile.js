/**
 * 分析方案模块 (Analysis Profile)
 * ---------------------------------------------------------------------------
 * 把"这套模板怎么识别列、怎么判异常、部门预算是多少"固化为一个分析方案，
 * 保存到 localStorage，下次导入相似模板时可直接复用/微调。
 *
 * 复用衔接：
 *  - 保存时记录 headerSignature（表头指纹）与 fieldMappingByHeader（按表头文本的
 *    列映射偏好）。因为按"表头文本"而非"列索引"记录，所以即便下次文件列顺序变化，
 *    也能通过 ColumnMapper.fromHeaderPreference 正确恢复。
 *  - 导入时用 recommendForHeaders 根据表头相似度推荐最匹配的方案。
 * ---------------------------------------------------------------------------
 */

class ProfileModule {
  constructor(storageKey = 'office_supply_analysis_profiles_v1') {
    this.storageKey = storageKey;
  }

  _storage() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* 隐私模式等 */ }
    // 内存兜底，保证无 localStorage 环境（含测试）也能工作
    if (!this._mem) {
      const store = {};
      this._mem = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      };
    }
    return this._mem;
  }

  /**
   * 读取全部方案
   * @returns {Array<AnalysisProfile>}
   */
  list() {
    const raw = this._storage().getItem(this.storageKey);
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  get(profileId) {
    return this.list().find(p => p.profileId === profileId) || null;
  }

  _persist(profiles) {
    this._storage().setItem(this.storageKey, JSON.stringify(profiles));
  }

  /**
   * 从一份列映射 + 规则/预算构建方案对象（不落盘）。
   * 首套模板即由该列映射生成；后续可用 addTemplate 追加更多表头模板。
   * @param {Object} params
   *  - name, description
   *  - mapping: ColumnMapping（取其 headers 与映射偏好）
   *  - mapper: ColumnMapper（用于导出 header 偏好）
   *  - templateName: 首套模板名（默认"默认模板"）
   *  - anomalyRules, departmentBudgets, budgetWarnThreshold
   * @returns {AnalysisProfile}
   */
  buildProfile(params) {
    const {
      name, description = '',
      mapping,
      mapper = (typeof columnMapper !== 'undefined' ? columnMapper : new ColumnMapper()),
      templateName = '默认模板',
      anomalyRules = {}, departmentBudgets = {}, budgetWarnThreshold = 0.8,
      profileId = null, createdAt = null
    } = params;

    const templates = [];
    if (mapping) {
      templates.push(this.buildTemplate({ name: templateName, mapping, mapper }));
    }

    return DataContract.createAnalysisProfile({
      profileId: profileId || undefined,
      name,
      description,
      createdAt: createdAt || undefined,
      updatedAt: new Date().toISOString(),
      templates,
      anomalyRules,
      departmentBudgets,
      budgetWarnThreshold
    });
  }

  /**
   * 由一份列映射构建一套表头模板（HeaderTemplate）。
   */
  buildTemplate(params) {
    const {
      name = '未命名模板', mapping,
      mapper = (typeof columnMapper !== 'undefined' ? columnMapper : new ColumnMapper())
    } = params;
    const headers = (mapping && mapping.headers) || [];
    return DataContract.createHeaderTemplate({
      name,
      headerSignature: this._signature(headers),
      fieldMappingByHeader: mapping ? mapper.toHeaderPreference(mapping) : {}
    });
  }

  /**
   * 向已有方案追加一套表头模板；若同签名模板已存在则覆盖其映射。
   * @returns {AnalysisProfile} 更新后的方案（已落盘）
   */
  addTemplate(profileId, template) {
    const profile = this.get(profileId);
    if (!profile) throw new Error('方案不存在: ' + profileId);
    if (!Array.isArray(profile.templates)) profile.templates = [];

    const sig = JSON.stringify(this._signature(template.headerSignature));
    const idx = profile.templates.findIndex(t => JSON.stringify(this._signature(t.headerSignature)) === sig);
    if (idx === -1) {
      profile.templates.push(template);
    } else {
      // 保留原 templateId/name，更新映射
      profile.templates[idx].fieldMappingByHeader = template.fieldMappingByHeader;
    }
    // 同步主模板镜像
    const primary = profile.templates[0];
    if (primary) {
      profile.headerSignature = primary.headerSignature;
      profile.fieldMappingByHeader = primary.fieldMappingByHeader;
    }
    return this.save(profile);
  }

  /**
   * 从方案里删除一套模板。
   */
  removeTemplate(profileId, templateId) {
    const profile = this.get(profileId);
    if (!profile) return null;
    profile.templates = (profile.templates || []).filter(t => t.templateId !== templateId);
    const primary = profile.templates[0];
    profile.headerSignature = primary ? primary.headerSignature : [];
    profile.fieldMappingByHeader = primary ? primary.fieldMappingByHeader : {};
    return this.save(profile);
  }

  /**
   * 读取方案里的模板列表（对旧结构做兼容折叠）。
   */
  getTemplates(profile) {
    if (!profile) return [];
    if (Array.isArray(profile.templates) && profile.templates.length) return profile.templates;
    // 旧结构兜底：把顶层单模板折叠出来
    if ((profile.headerSignature && profile.headerSignature.length) ||
        (profile.fieldMappingByHeader && Object.keys(profile.fieldMappingByHeader).length)) {
      return [DataContract.createHeaderTemplate({
        name: '默认模板',
        headerSignature: profile.headerSignature,
        fieldMappingByHeader: profile.fieldMappingByHeader
      })];
    }
    return [];
  }

  /**
   * 在一个方案内，为给定表头挑选最匹配的模板。
   * @returns {{template, score}|null}
   */
  matchTemplate(profile, headers) {
    let best = null;
    this.getTemplates(profile).forEach(t => {
      const score = this.similarity(headers, t.headerSignature);
      if (!best || score > best.score) best = { template: t, score };
    });
    return best;
  }

  /**
   * 保存（新增或按 profileId 覆盖）
   * @returns {AnalysisProfile}
   */
  save(profile) {
    const v = DataContract.validateAnalysisProfile(profile);
    if (!v.valid) {
      throw new Error('分析方案不合法: ' + v.errors.join('; '));
    }
    const profiles = this.list();
    const idx = profiles.findIndex(p => p.profileId === profile.profileId);
    profile.updatedAt = new Date().toISOString();
    if (idx === -1) {
      profiles.push(profile);
    } else {
      profiles[idx] = profile;
    }
    this._persist(profiles);
    return profile;
  }

  remove(profileId) {
    const profiles = this.list().filter(p => p.profileId !== profileId);
    this._persist(profiles);
  }

  /**
   * 表头指纹：归一化并排序，便于相似度比较。
   */
  _signature(headers) {
    return (headers || [])
      .map(h => String(h == null ? '' : h).trim())
      .filter(Boolean)
      .sort();
  }

  /**
   * 计算两个表头集合的相似度（Jaccard）。
   * @returns {number} 0~1
   */
  similarity(headersA, headersB) {
    const a = new Set(this._signature(headersA));
    const b = new Set(this._signature(headersB));
    if (a.size === 0 && b.size === 0) return 1;
    let inter = 0;
    a.forEach(x => { if (b.has(x)) inter++; });
    const union = a.size + b.size - inter;
    return union === 0 ? 0 : inter / union;
  }

  /**
   * 根据当前文件表头，推荐最匹配的已存方案。
   * 会遍历每个方案下的每套模板，取全局最高分（这样多模板方案对多种表头都能命中）。
   * @param {Array} headers
   * @param {number} minScore 最低相似度阈值
   * @returns {{profile, template, score}|null}
   */
  recommendForHeaders(headers, minScore = 0.6) {
    let best = null;
    this.list().forEach(p => {
      const m = this.matchTemplate(p, headers);
      if (m && (!best || m.score > best.score)) {
        best = { profile: p, template: m.template, score: m.score };
      }
    });
    if (best && best.score >= minScore) return best;
    return null;
  }

  /**
   * 恢复：用方案里最匹配当前表头的那套模板重建 ColumnMapping。
   * 若显式传入 template 则优先用它。
   * @returns {Object} ColumnMapping
   */
  restoreMapping(profile, headers, mapper = (typeof columnMapper !== 'undefined' ? columnMapper : new ColumnMapper()), template = null) {
    let pref = {};
    if (template && template.fieldMappingByHeader) {
      pref = template.fieldMappingByHeader;
    } else {
      const m = this.matchTemplate(profile, headers);
      pref = (m && m.template && m.template.fieldMappingByHeader) || profile.fieldMappingByHeader || {};
    }
    return mapper.fromHeaderPreference(headers, pref);
  }

  /**
   * 生成用于导出包的方案摘要。
   */
  toSummary(profile) {
    if (!profile) return null;
    const templates = this.getTemplates(profile);
    return {
      profileId: profile.profileId,
      name: profile.name,
      description: profile.description,
      updatedAt: profile.updatedAt,
      templateCount: templates.length,
      templates: templates.map(t => ({ name: t.name, headers: t.headerSignature })),
      fieldMappingByHeader: profile.fieldMappingByHeader,
      anomalyRules: profile.anomalyRules,
      departmentBudgets: profile.departmentBudgets,
      budgetWarnThreshold: profile.budgetWarnThreshold
    };
  }
}

if (typeof window !== 'undefined') {
  window.ProfileModule = ProfileModule;
  window.profileModule = new ProfileModule();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ProfileModule };
}
