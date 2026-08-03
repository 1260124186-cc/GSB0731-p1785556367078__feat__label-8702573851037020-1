/**
 * 列映射识别与确认模块 (Column Mapper)
 * ---------------------------------------------------------------------------
 * 目标：把 statistics.js 里 identifyColumns 的"精确 + 变体"匹配口径保留下来，
 * 但升级为带【置信度 / 候选列 / 歧义告警】的 ColumnMapping 结构，从而支持
 * "自动识别 → 用户确认/微调"两个阶段的衔接。
 *
 * 关键点：
 *  - 沿用既有语义，尤其是刻意区分"部门"与"单位"（原代码把 unit 放在 department
 *    之后判断，本模块显式给出歧义告警，让用户复核，避免认错）。
 *  - 输出 DataContract.createColumnMapping 结构，供 ingest / statistics / export 共用。
 * ---------------------------------------------------------------------------
 */

class ColumnMapper {
  constructor() {
    // 每个标准字段的匹配规则：exact 精确、includes 包含、regex 正则；分数越高越优先
    // 分数用于置信度与候选排序，规则顺序与 statistics.identifyColumns 对齐。
    this.rules = {
      department: {
        // 真实台账里"部门"有多种叫法：使用/申请/领用/需求/报销部门、科室、单位名称等
        exact: ['部门', '所属部门', '采购部门', '使用部门', '申请部门', '领用部门',
                '需求部门', '报销部门', '归属部门', '科室', 'department', 'dept'],
        includes: ['部门', '科室'],
        // 明确不应命中的词，避免"单位"(计量单位)被误当部门
        exclude: ['单位', '计量单位']
      },
      itemName: {
        exact: ['物品名称', '办公用品名称', '用品名称', '商品名称', '货物名称', '品名',
                '名称', '物品', '项目名称', 'item', 'name', 'itemname'],
        includes: ['物品', '品名', '用品', '商品名']
      },
      quantity: {
        exact: ['数量', '采购数量', '领用数量', '请购数量', '申购数量', '入库数量',
                'qty', 'quantity', 'amount(qty)'],
        includes: ['数量', 'qty']
      },
      unitPrice: {
        exact: ['单价', '含税单价', '不含税单价', '采购单价', '价格', '参考单价',
                'price', 'unitprice'],
        includes: ['单价']
      },
      amount: {
        exact: ['金额', '采购金额', '采购金额(元)', '金额(元)', '含税金额', '价税合计',
                '合计', '合计金额', '总价', '总金额', '小计', 'amount', 'total'],
        includes: ['金额', '总价', '价税合计']
      },
      date: {
        exact: ['日期', '采购日期', '领用日期', '入库日期', '申请日期', '开票日期',
                '时间', 'date'],
        includes: ['日期', '时间']
      },
      category: {
        exact: ['类别', '分类', '物品类别', '用品类别', '品类', 'category'],
        includes: ['类别', '分类', '品类']
      },
      unit: {
        exact: ['单位', '计量单位', '基本单位'],
        includes: ['计量单位']
      },
      specification: {
        exact: ['规格', '型号', '规格型号', '规格/型号', '型号规格'],
        includes: ['规格', '型号']
      }
    };
  }

  /**
   * 归一化表头文本
   */
  normalize(header) {
    return String(header == null ? '' : header).trim();
  }

  /**
   * 去噪归一化：用于匹配（不改变展示用的原文）。
   * 真实台账表头常带计量/币种后缀或空格，如"金额(元)"、"采购金额（元）"、
   * "含税 单价"、"数量/个"。这里统一：全角转半角括号、去掉括号内后缀、去空格与斜杠后缀。
   */
  denoise(header) {
    let h = this.normalize(header);
    if (!h) return '';
    // 全角括号转半角
    h = h.replace(/（/g, '(').replace(/）/g, ')');
    // 去掉括号及其内容（多为单位/币种，如 (元)(个)(RMB)）
    h = h.replace(/\([^)]*\)/g, '');
    // 去掉斜杠后缀（如 数量/个 -> 数量）
    h = h.replace(/\/.*$/, '');
    // 去掉所有空白
    h = h.replace(/\s+/g, '');
    return h.trim();
  }

  /**
   * 对单个字段 + 单个表头打分。
   * @returns {number} 0~1 的匹配分；0 表示不匹配
   */
  scoreHeaderForField(field, header) {
    const rule = this.rules[field];
    if (!rule) return 0;
    // 用去噪后的文本做匹配，兼容"金额(元)"等真实台账写法
    const h = this.denoise(header);
    if (!h) return 0;
    const hLower = h.toLowerCase();

    // 排除词：直接判 0（例如 department 遇到"单位"）
    if (rule.exclude && rule.exclude.some(ex => h === this.denoise(ex))) {
      return 0;
    }

    // 精确匹配（含大小写不敏感的英文；对规则关键词同样去噪比较）
    if (rule.exact.some(k => { const dk = this.denoise(k); return h === dk || hLower === dk.toLowerCase(); })) {
      return 1;
    }
    // 包含匹配
    if (rule.includes && rule.includes.some(k => { const dk = this.denoise(k); return h.includes(dk) || hLower.includes(dk.toLowerCase()); })) {
      return 0.6;
    }
    return 0;
  }

  /**
   * 自动识别列映射。
   * 采用"字段-列一对一"贪心分配：先算全字段×全列分数矩阵，
   * 再按分数从高到低分配，保证同一列不被两个字段抢占（例如"单位"被 unit 拿走后
   * department 不会再误取它）。
   *
   * @param {Array} headers 表头数组
   * @returns {Object} ColumnMapping（DataContract 结构）
   */
  identify(headers) {
    const H = Array.isArray(headers) ? headers.map(h => this.normalize(h)) : [];
    const fields = Object.keys(this.rules);

    // 1. 计算候选：field -> [{index, header, score}]
    const candidatesByField = {};
    fields.forEach(f => {
      const list = [];
      H.forEach((header, index) => {
        const score = this.scoreHeaderForField(f, header);
        if (score > 0) list.push({ index, header, score });
      });
      list.sort((a, b) => b.score - a.score || a.index - b.index);
      candidatesByField[f] = list;
    });

    // 2. 贪心一对一分配
    const assignments = []; // {field, index, score}
    fields.forEach(f => {
      candidatesByField[f].forEach(c => {
        assignments.push({ field: f, index: c.index, score: c.score });
      });
    });
    assignments.sort((a, b) => b.score - a.score);

    const usedColumns = new Set();
    const usedFields = new Set();
    const chosen = {}; // field -> {index, score}
    assignments.forEach(a => {
      if (usedFields.has(a.field) || usedColumns.has(a.index)) return;
      chosen[a.field] = { index: a.index, score: a.score };
      usedFields.add(a.field);
      usedColumns.add(a.index);
    });

    // 3. 组装 ColumnMapping
    const mappingFields = {};
    fields.forEach(f => {
      const pick = chosen[f];
      mappingFields[f] = {
        autoIndex: pick ? pick.index : -1,
        confirmedIndex: null,
        confidence: pick ? pick.score : 0,
        candidates: candidatesByField[f].slice(0, 5)
      };
    });

    const mapping = DataContract.createColumnMapping({
      headers: H,
      fields: mappingFields
    });

    mapping.warnings = this.detectAmbiguities(H, mapping);
    return mapping;
  }

  /**
   * 检测歧义告警。重点：部门 vs 单位相近字段认错风险。
   * @returns {Array<{field, message, columns}>}
   */
  detectAmbiguities(headers, mapping) {
    const warnings = [];
    const H = headers;

    // 部门 / 单位 同时存在时，提醒用户确认没有对调
    const deptIdx = DataContract.resolveColumnIndex(mapping, 'department');
    const unitIdx = DataContract.resolveColumnIndex(mapping, 'unit');
    const hasUnitHeader = H.some(h => h === '单位' || h === '计量单位');
    if (deptIdx !== -1 && hasUnitHeader) {
      warnings.push({
        field: 'department',
        message: '检测到"部门"与"单位"两个相近字段，请确认列映射未发生对调',
        columns: [deptIdx, unitIdx].filter(i => i !== -1)
      });
    }

    // 关键列缺失告警
    if (deptIdx === -1) {
      warnings.push({ field: 'department', message: '未能自动识别"部门"列，请手动指定', columns: [] });
    }
    const amountIdx = DataContract.resolveColumnIndex(mapping, 'amount');
    const qtyIdx = DataContract.resolveColumnIndex(mapping, 'quantity');
    const priceIdx = DataContract.resolveColumnIndex(mapping, 'unitPrice');
    if (amountIdx === -1 && !(qtyIdx !== -1 && priceIdx !== -1)) {
      warnings.push({
        field: 'amount',
        message: '未识别"金额"列，且缺少"数量+单价"无法推算金额，请手动指定',
        columns: []
      });
    }

    // 低置信度字段提醒
    Object.keys(mapping.fields).forEach(f => {
      const info = mapping.fields[f];
      if (info.autoIndex !== -1 && info.confidence > 0 && info.confidence < 1) {
        warnings.push({
          field: f,
          message: `字段"${f}"为模糊匹配（列：${H[info.autoIndex]}），建议确认`,
          columns: [info.autoIndex]
        });
      }
    });

    return warnings;
  }

  /**
   * 应用用户的手动确认/微调。
   * @param {Object} mapping 现有 ColumnMapping
   * @param {Object} overrides { field: columnIndex }（-1 表示清除该字段映射）
   * @returns {Object} 新的 ColumnMapping（已标记 confirmed）
   */
  applyConfirmation(mapping, overrides = {}) {
    const next = DataContract.createColumnMapping(mapping);
    next.headers = mapping.headers;
    Object.keys(overrides).forEach(field => {
      if (!next.fields[field]) return;
      const idx = overrides[field];
      next.fields[field].confirmedIndex = (idx == null || idx === -1) ? -1 : idx;
    });
    next.confirmed = true;
    // 确认后重新计算歧义（用户可能已解决/引入新歧义）
    next.warnings = this.detectAmbiguities(next.headers, next);
    return next;
  }

  /**
   * 依据表头文本生成映射（用于从分析方案 fieldMappingByHeader 恢复）。
   * @param {Array} headers 当前文件表头
   * @param {Object} fieldMappingByHeader { field: headerText }
   * @returns {Object} ColumnMapping
   */
  fromHeaderPreference(headers, fieldMappingByHeader = {}) {
    const mapping = this.identify(headers);
    const H = mapping.headers;
    const overrides = {};
    Object.keys(fieldMappingByHeader).forEach(field => {
      const wantHeader = this.normalize(fieldMappingByHeader[field]);
      const idx = H.findIndex(h => h === wantHeader);
      if (idx !== -1) overrides[field] = idx;
    });
    return this.applyConfirmation(mapping, overrides);
  }

  /**
   * 把当前映射导出为"按表头文本"的偏好，便于存入分析方案跨文件复用。
   * @returns {Object} { field: headerText }
   */
  toHeaderPreference(mapping) {
    const pref = {};
    const H = mapping.headers || [];
    Object.keys(mapping.fields).forEach(field => {
      const idx = DataContract.resolveColumnIndex(mapping, field);
      if (idx !== -1 && H[idx] != null) pref[field] = H[idx];
    });
    return pref;
  }
}

if (typeof window !== 'undefined') {
  window.ColumnMapper = ColumnMapper;
  window.columnMapper = new ColumnMapper();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ColumnMapper };
}
