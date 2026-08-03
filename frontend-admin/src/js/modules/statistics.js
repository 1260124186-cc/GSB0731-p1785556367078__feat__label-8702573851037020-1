/**
 * 统计分析模块
 * 处理办公用品采购数据的统计分析
 */

class StatisticsModule {
  constructor() {
    this.analysisResult = null;
    this.departmentAmountData = null;
    this.departmentQuantityData = null;
    this.categoryData = null;
    this.monthlyData = null;
  }

  /**
   * 执行完整的数据分析（兼容旧单文件路径）
   * @param {Object} excelHandler - Excel处理器实例
   * @returns {Object} 分析结果
   */
  analyze(excelHandler) {
    if (!excelHandler || !excelHandler.cleanedData || excelHandler.cleanedData.length === 0) {
      throw new Error('没有可分析的数据');
    }

    const headers = excelHandler.headers;
    const data = excelHandler.cleanedData;

    // 自动识别列（保留旧的硬编码识别作为兜底路径）
    const colMapping = this.identifyColumns(headers);

    // 执行各项分析
    this.departmentAmountData = this.analyzeDepartmentAmount(excelHandler, colMapping);
    this.departmentQuantityData = this.analyzeDepartmentQuantity(excelHandler, colMapping);
    this.categoryData = this.analyzeCategoryData(excelHandler, colMapping);
    this.monthlyData = this.analyzeMonthlyData(excelHandler, colMapping);

    // 汇总统计
    const summary = this.calculateSummary(excelHandler, colMapping);

    this.analysisResult = {
      departmentAmount: this.departmentAmountData,
      departmentQuantity: this.departmentQuantityData,
      categoryData: this.categoryData,
      monthlyData: this.monthlyData,
      summary: summary,
      colMapping: colMapping,
      totalRows: data.length
    };

    return this.analysisResult;
  }

  /**
   * 基于标准记录数组执行分析（多文件/审计台账路径）
   * 这是新增能力的核心入口：所有列映射、清洗、合并已由 MultiImportManager 完成，
   * 本方法只关心字段化后的记录，确保同一口径既服务于单文件也服务于多文件合并。
   * @param {Array} records - StandardRecord 数组
   * @param {Object} options - { fileSummaries, scheme, batchComparison, budgetAlerts, anomalies }
   * @returns {Object} 分析结果
   */
  analyzeRecords(records, options) {
    options = options || {};
    if (!Array.isArray(records) || records.length === 0) {
      throw new Error('没有可分析的数据');
    }

    this.departmentAmountData = this._deptAmountFromRecords(records);
    this.departmentQuantityData = this._deptQuantityFromRecords(records);
    this.categoryData = this._categoryFromRecords(records);
    this.monthlyData = this._monthlyFromRecords(records);
    const summary = this._summaryFromRecords(records);

    this.analysisResult = {
      departmentAmount: this.departmentAmountData,
      departmentQuantity: this.departmentQuantityData,
      categoryData: this.categoryData,
      monthlyData: this.monthlyData,
      summary: summary,
      totalRows: records.length,
      fileSummaries: options.fileSummaries || [],
      scheme: options.scheme || null,
      batchComparison: options.batchComparison || null,
      budgetAlerts: options.budgetAlerts || [],
      anomalies: options.anomalies || [],
      anomalySummary: options.anomalies
        ? AuditModule.summarizeAnomalies(options.anomalies)
        : { total: 0, byType: {}, bySeverity: { error: 0, warning: 0, info: 0 } }
    };

    return this.analysisResult;
  }

  _round2(v) { return Math.round(v * 100) / 100; }

  _deptAmountFromRecords(records) {
    const map = {};
    records.forEach(r => {
      if (!r.department) return;
      if (!map[r.department]) map[r.department] = { amount: 0, count: 0 };
      map[r.department].amount += Number(r.amount) || 0;
      map[r.department].count += 1;
    });
    const entries = Object.keys(map).map(k => ({ name: k, amount: this._round2(map[k].amount), count: map[k].count }))
      .sort((a, b) => b.amount - a.amount);
    const total = this._round2(entries.reduce((s, e) => s + e.amount, 0));
    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => e.amount),
      details: entries.map(e => ({
        name: e.name, amount: e.amount, count: e.count,
        percentage: total > 0 ? ((e.amount / total) * 100).toFixed(2) : '0.00'
      })),
      total
    };
  }

  _deptQuantityFromRecords(records) {
    const map = {};
    records.forEach(r => {
      if (!r.department) return;
      if (!map[r.department]) map[r.department] = { quantity: 0, count: 0 };
      map[r.department].quantity += Number(r.quantity) || 0;
      map[r.department].count += 1;
    });
    const entries = Object.keys(map).map(k => ({ name: k, quantity: map[k].quantity, count: map[k].count }))
      .sort((a, b) => b.quantity - a.quantity);
    const total = entries.reduce((s, e) => s + e.quantity, 0);
    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => e.quantity),
      details: entries.map(e => ({
        name: e.name, quantity: e.quantity, count: e.count,
        percentage: total > 0 ? ((e.quantity / total) * 100).toFixed(2) : '0.00'
      })),
      total
    };
  }

  _categoryFromRecords(records) {
    const map = {};
    records.forEach(r => {
      const key = r.category || r.itemName;
      if (!key) return;
      if (!map[key]) map[key] = { amount: 0, quantity: 0, count: 0 };
      map[key].amount += Number(r.amount) || 0;
      map[key].quantity += Number(r.quantity) || 0;
      map[key].count += 1;
    });
    const entries = Object.keys(map).map(k => ({
      name: k,
      amount: this._round2(map[k].amount),
      quantity: map[k].quantity,
      count: map[k].count
    })).sort((a, b) => b.amount - a.amount).slice(0, 15);
    const total = this._round2(entries.reduce((s, e) => s + e.amount, 0));
    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => e.amount),
      details: entries.map(e => ({
        name: e.name, amount: e.amount, quantity: e.quantity, count: e.count,
        percentage: total > 0 ? ((e.amount / total) * 100).toFixed(2) : '0.00'
      })),
      total
    };
  }

  _monthlyFromRecords(records) {
    const map = {};
    records.forEach(r => {
      if (!r.date) return;
      const month = String(r.date).slice(0, 7);
      if (!month) return;
      if (!map[month]) map[month] = { amount: 0, count: 0 };
      map[month].amount += Number(r.amount) || 0;
      map[month].count += 1;
    });
    const sorted = Object.keys(map).sort();
    return {
      labels: sorted,
      values: sorted.map(m => this._round2(map[m].amount)),
      details: sorted.map(m => ({ month: m, amount: this._round2(map[m].amount), count: map[m].count }))
    };
  }

  _summaryFromRecords(records) {
    let totalAmount = 0, totalQuantity = 0;
    const depts = new Set(), cats = new Set(), months = new Set();
    records.forEach(r => {
      totalAmount += Number(r.amount) || 0;
      totalQuantity += Number(r.quantity) || 0;
      if (r.department) depts.add(r.department);
      const c = r.category || r.itemName;
      if (c) cats.add(c);
      if (r.date) months.add(String(r.date).slice(0, 7));
    });
    const totalItems = records.length;
    return {
      totalAmount: this._round2(totalAmount),
      totalQuantity,
      totalItems,
      departmentCount: depts.size,
      categoryCount: cats.size,
      monthCount: months.size,
      avgAmountPerItem: totalItems > 0 ? this._round2(totalAmount / totalItems) : 0,
      avgQuantityPerItem: totalItems > 0 ? this._round2(totalQuantity / totalItems) : 0
    };
  }

  /**
   * 自动识别列
   * @param {Array} headers - 表头
   * @returns {Object} 列映射
   */
  identifyColumns(headers) {
    const mapping = {
      department: -1,     // 部门
      itemName: -1,       // 物品名称
      quantity: -1,       // 数量
      unitPrice: -1,      // 单价
      amount: -1,         // 金额
      date: -1,           // 日期
      category: -1,       // 类别
      unit: -1,           // 单位（计量单位）
      specification: -1   // 规格
    };

    headers.forEach((header, index) => {
      const h = String(header).trim();
      const hLower = h.toLowerCase();

      // 精确匹配部门列（避免与"单位"混淆）
      if (h === '部门' || hLower === 'department' || h === '所属部门' || h === '采购部门') {
        mapping.department = index;
      }
      // 物品名称
      else if (h === '物品名称' || h === '品名' || h === '名称' || h === '物品' || hLower === 'item' || hLower === 'name') {
        mapping.itemName = index;
      }
      // 数量
      else if (h === '数量' || h === '采购数量' || hLower === 'qty' || hLower === 'quantity' || hLower.includes('数量') || hLower.includes('qty')) {
        mapping.quantity = index;
      }
      // 单价
      else if (h === '单价' || hLower === 'price' || h === '价格') {
        mapping.unitPrice = index;
      }
      // 金额
      else if (h === '金额' || h === '合计' || h === '总价' || h === '总金额' || hLower === 'amount' || hLower === 'total') {
        mapping.amount = index;
      }
      // 日期
      else if (h === '日期' || h === '采购日期' || h === '时间' || hLower === 'date') {
        mapping.date = index;
      }
      // 类别
      else if (h === '类别' || h === '分类' || hLower === 'category') {
        mapping.category = index;
      }
      // 计量单位（放在部门之后判断）
      else if (h === '单位' || h === '计量单位') {
        mapping.unit = index;
      }
      // 规格
      else if (h === '规格' || h === '型号' || h === '规格型号') {
        mapping.specification = index;
      }
    });

    return mapping;
  }

  /**
   * 分析各部门采购金额
   */
  analyzeDepartmentAmount(excelHandler, colMapping) {
    if (colMapping.department === -1) {
      return { labels: [], values: [], details: [] };
    }

    let amountCol = colMapping.amount;

    // 如果没有金额列，尝试用数量*单价计算
    const needCalculate = amountCol === -1 &&
                          colMapping.quantity !== -1 &&
                          colMapping.unitPrice !== -1;

    const departmentData = {};

    for (const row of excelHandler.cleanedData) {
      const department = String(row[colMapping.department] || '').trim();
      if (!department) continue;

      let amount = 0;
      if (needCalculate) {
        const qty = excelHandler.parseNumber(row[colMapping.quantity]);
        const price = excelHandler.parseNumber(row[colMapping.unitPrice]);
        amount = qty * price;
      } else if (amountCol !== -1) {
        amount = excelHandler.parseNumber(row[amountCol]);
      }

      if (!departmentData[department]) {
        departmentData[department] = {
          amount: 0,
          count: 0
        };
      }
      departmentData[department].amount += amount;
      departmentData[department].count += 1;
    }

    // 转换为数组并排序
    const entries = Object.entries(departmentData)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.amount - a.amount);

    const total = entries.reduce((sum, item) => sum + item.amount, 0);

    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => Math.round(e.amount * 100) / 100),
      details: entries.map(e => ({
        name: e.name,
        amount: Math.round(e.amount * 100) / 100,
        count: e.count,
        percentage: total > 0 ? ((e.amount / total) * 100).toFixed(2) : '0.00'
      })),
      total: Math.round(total * 100) / 100
    };
  }

  /**
   * 分析各部门采购数量
   */
  analyzeDepartmentQuantity(excelHandler, colMapping) {
    if (colMapping.department === -1 || colMapping.quantity === -1) {
      return { labels: [], values: [], details: [] };
    }

    const departmentData = {};

    for (const row of excelHandler.cleanedData) {
      const department = String(row[colMapping.department] || '').trim();
      if (!department) continue;

      const quantity = excelHandler.parseNumber(row[colMapping.quantity]);

      if (!departmentData[department]) {
        departmentData[department] = {
          quantity: 0,
          count: 0
        };
      }
      departmentData[department].quantity += quantity;
      departmentData[department].count += 1;
    }

    const entries = Object.entries(departmentData)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.quantity - a.quantity);

    const total = entries.reduce((sum, item) => sum + item.quantity, 0);

    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => e.quantity),
      details: entries.map(e => ({
        name: e.name,
        quantity: e.quantity,
        count: e.count,
        percentage: total > 0 ? ((e.quantity / total) * 100).toFixed(2) : '0.00'
      })),
      total: total
    };
  }

  /**
   * 分析物品类别数据
   */
  analyzeCategoryData(excelHandler, colMapping) {
    // 优先使用类别列，其次使用物品名称列
    const categoryCol = colMapping.category !== -1 ? colMapping.category : colMapping.itemName;

    if (categoryCol === -1) {
      return { labels: [], values: [], details: [] };
    }

    let amountCol = colMapping.amount;
    const needCalculate = amountCol === -1 &&
                          colMapping.quantity !== -1 &&
                          colMapping.unitPrice !== -1;

    const categoryData = {};

    for (const row of excelHandler.cleanedData) {
      const category = String(row[categoryCol] || '').trim();
      if (!category) continue;

      let amount = 0;
      if (needCalculate) {
        const qty = excelHandler.parseNumber(row[colMapping.quantity]);
        const price = excelHandler.parseNumber(row[colMapping.unitPrice]);
        amount = qty * price;
      } else if (amountCol !== -1) {
        amount = excelHandler.parseNumber(row[amountCol]);
      }

      const quantity = colMapping.quantity !== -1 ?
        excelHandler.parseNumber(row[colMapping.quantity]) : 1;

      if (!categoryData[category]) {
        categoryData[category] = {
          amount: 0,
          quantity: 0,
          count: 0
        };
      }
      categoryData[category].amount += amount;
      categoryData[category].quantity += quantity;
      categoryData[category].count += 1;
    }

    const entries = Object.entries(categoryData)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 15); // 只取前15项

    const total = entries.reduce((sum, item) => sum + item.amount, 0);

    return {
      labels: entries.map(e => e.name),
      values: entries.map(e => Math.round(e.amount * 100) / 100),
      details: entries.map(e => ({
        name: e.name,
        amount: Math.round(e.amount * 100) / 100,
        quantity: e.quantity,
        count: e.count,
        percentage: total > 0 ? ((e.amount / total) * 100).toFixed(2) : '0.00'
      })),
      total: Math.round(total * 100) / 100
    };
  }

  /**
   * 分析月度数据
   */
  analyzeMonthlyData(excelHandler, colMapping) {
    if (colMapping.date === -1) {
      return { labels: [], values: [], details: [] };
    }

    let amountCol = colMapping.amount;
    const needCalculate = amountCol === -1 &&
                          colMapping.quantity !== -1 &&
                          colMapping.unitPrice !== -1;

    const monthlyData = {};

    for (const row of excelHandler.cleanedData) {
      const dateValue = row[colMapping.date];
      const month = this.parseMonth(dateValue);
      if (!month) continue;

      let amount = 0;
      if (needCalculate) {
        const qty = excelHandler.parseNumber(row[colMapping.quantity]);
        const price = excelHandler.parseNumber(row[colMapping.unitPrice]);
        amount = qty * price;
      } else if (amountCol !== -1) {
        amount = excelHandler.parseNumber(row[amountCol]);
      }

      if (!monthlyData[month]) {
        monthlyData[month] = {
          amount: 0,
          count: 0
        };
      }
      monthlyData[month].amount += amount;
      monthlyData[month].count += 1;
    }

    // 按月份排序
    const sortedMonths = Object.keys(monthlyData).sort();

    return {
      labels: sortedMonths,
      values: sortedMonths.map(m => Math.round(monthlyData[m].amount * 100) / 100),
      details: sortedMonths.map(m => ({
        month: m,
        amount: Math.round(monthlyData[m].amount * 100) / 100,
        count: monthlyData[m].count
      }))
    };
  }

  /**
   * 解析月份
   */
  parseMonth(dateValue) {
    if (!dateValue) return null;

    // Excel日期数字
    if (typeof dateValue === 'number') {
      const date = new Date((dateValue - 25569) * 86400 * 1000);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }

    // 字符串日期
    const str = String(dateValue);
    const match = str.match(/(\d{4})[-\/年](\d{1,2})/);
    if (match) {
      return `${match[1]}-${match[2].padStart(2, '0')}`;
    }

    return null;
  }

  /**
   * 计算汇总统计
   */
  calculateSummary(excelHandler, colMapping) {
    let totalAmount = 0;
    let totalQuantity = 0;
    let totalItems = excelHandler.cleanedData.length;

    const amountCol = colMapping.amount;
    const needCalculate = amountCol === -1 &&
                          colMapping.quantity !== -1 &&
                          colMapping.unitPrice !== -1;

    const departments = new Set();
    const categories = new Set();

    for (const row of excelHandler.cleanedData) {
      // 金额
      if (needCalculate) {
        const qty = excelHandler.parseNumber(row[colMapping.quantity]);
        const price = excelHandler.parseNumber(row[colMapping.unitPrice]);
        totalAmount += qty * price;
      } else if (amountCol !== -1) {
        totalAmount += excelHandler.parseNumber(row[amountCol]);
      }

      // 数量
      if (colMapping.quantity !== -1) {
        totalQuantity += excelHandler.parseNumber(row[colMapping.quantity]);
      }

      // 部门
      if (colMapping.department !== -1) {
        const dept = String(row[colMapping.department] || '').trim();
        if (dept) departments.add(dept);
      }

      // 类别
      const catCol = colMapping.category !== -1 ? colMapping.category : colMapping.itemName;
      if (catCol !== -1) {
        const cat = String(row[catCol] || '').trim();
        if (cat) categories.add(cat);
      }
    }

    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalQuantity: totalQuantity,
      totalItems: totalItems,
      departmentCount: departments.size,
      categoryCount: categories.size,
      avgAmountPerItem: totalItems > 0 ? Math.round((totalAmount / totalItems) * 100) / 100 : 0,
      avgQuantityPerItem: totalItems > 0 ? Math.round((totalQuantity / totalItems) * 100) / 100 : 0
    };
  }

  /**
   * 获取分析结果
   */
  getResult() {
    return this.analysisResult;
  }

  /**
   * 生成分析报告数据（用于导出）
   * 新结构下会额外生成：来源文件、异常记录、多批次对比、预算占用、方案摘要等 sheet。
   * 旧的单文件分析路径仍只产出原来的 4 个 sheet，保持完全向后兼容。
   */
  generateReportData() {
    if (!this.analysisResult) return null;

    const r = this.analysisResult;
    const { departmentAmount, departmentQuantity, categoryData, monthlyData, summary } = r;

    const sheets = [
      {
        name: '汇总统计',
        headers: ['统计项', '数值'],
        data: [
          ['采购总金额', `¥${summary.totalAmount.toLocaleString()}`],
          ['采购总数量', summary.totalQuantity],
          ['采购记录数', summary.totalItems],
          ['涉及部门数', summary.departmentCount],
          ['物品种类数', summary.categoryCount],
          ['平均每项金额', `¥${summary.avgAmountPerItem.toLocaleString()}`]
        ]
      },
      {
        name: '部门金额统计',
        headers: ['部门', '采购金额', '采购次数', '占比'],
        data: (departmentAmount.details || []).map(d => [d.name, d.amount, d.count, `${d.percentage}%`])
      },
      {
        name: '部门数量统计',
        headers: ['部门', '采购数量', '采购次数', '占比'],
        data: (departmentQuantity.details || []).map(d => [d.name, d.quantity, d.count, `${d.percentage}%`])
      },
      {
        name: '物品分类统计',
        headers: ['物品名称', '采购金额', '采购数量', '采购次数', '占比'],
        data: (categoryData.details || []).map(d => [d.name, d.amount, d.quantity, d.count, `${d.percentage}%`])
      }
    ];

    if (monthlyData && monthlyData.details && monthlyData.details.length) {
      sheets.push({
        name: '月度趋势',
        headers: ['月份', '采购金额', '采购次数'],
        data: monthlyData.details.map(d => [d.month, d.amount, d.count])
      });
    }

    if (Array.isArray(r.fileSummaries) && r.fileSummaries.length) {
      sheets.push({
        name: '来源文件',
        headers: ['文件名', '批次', '版本', '时间范围起', '时间范围止', '记录数', '空白行', '识别置信度', '已确认', '备注', '导入时间'],
        data: r.fileSummaries.map(f => [
          f.name, f.batch || '', f.version || '',
          (f.timeRange && f.timeRange.start) || '',
          (f.timeRange && f.timeRange.end) || '',
          f.rowCount, f.blankRowCount,
          f.confidence != null ? `${Math.round(f.confidence * 100)}%` : '',
          f.confirmed ? '是' : '否',
          f.remark || '',
          f.importedAt || ''
        ])
      });
    }

    if (Array.isArray(r.anomalies) && r.anomalies.length) {
      const labels = (typeof DataContract !== 'undefined') ? DataContract.ANOMALY_LABELS : {};
      sheets.push({
        name: '异常记录',
        headers: ['严重级别', '异常类型', '文件', '行号', '字段', '说明'],
        data: r.anomalies.map(a => [
          a.severity || '',
          labels[a.type] || a.type,
          a.fileName || '',
          a.rowIndex != null && a.rowIndex >= 0 ? a.rowIndex : '',
          a.field || '',
          a.message || ''
        ])
      });
    }

    if (r.batchComparison && r.batchComparison.batches && r.batchComparison.batches.length) {
      const headers = ['部门'].concat(r.batchComparison.batches).concat(['合计']);
      const data = r.batchComparison.matrix.map(row => {
        const vals = r.batchComparison.batches.map(b => row.values[b] != null ? row.values[b] : 0);
        return [row.department].concat(vals).concat([row.total]);
      });
      const totalRow = ['合计'];
      let grandTotal = 0;
      r.batchComparison.batches.forEach(b => {
        const sum = r.batchComparison.matrix.reduce((s, row) => s + (row.values[b] || 0), 0);
        totalRow.push(Math.round(sum * 100) / 100);
        grandTotal += sum;
      });
      totalRow.push(Math.round(grandTotal * 100) / 100);
      data.push(totalRow);
      sheets.push({ name: '多批次对比', headers, data });
    }

    if (Array.isArray(r.budgetAlerts) && r.budgetAlerts.length) {
      const levelMap = { normal: '正常', info: '提示', warning: '预警', critical: '超支' };
      sheets.push({
        name: '部门预算占用',
        headers: ['部门', '预算', '已用', '剩余', '使用率', '状态', '说明'],
        data: r.budgetAlerts.map(a => [
          a.department, a.budget, a.used, a.remaining,
          `${(a.usageRate * 100).toFixed(1)}%`,
          levelMap[a.level] || a.level,
          a.message
        ])
      });
    }

    if (r.scheme) {
      sheets.push({
        name: '分析方案摘要',
        headers: ['项目', '内容'],
        data: [
          ['方案名称', r.scheme.name || ''],
          ['方案ID', r.scheme.id || ''],
          ['描述', r.scheme.description || ''],
          ['更新时间', r.scheme.updatedAt || ''],
          ['金额校验容差', r.scheme.anomalyRules ? r.scheme.anomalyRules.amountQtyTolerance : ''],
          ['重复检测', r.scheme.anomalyRules && r.scheme.anomalyRules.detectDuplicates ? '开启' : '关闭'],
          ['预警阈值', r.scheme.budgetConfig ? `${(r.scheme.budgetConfig.warningThreshold * 100).toFixed(0)}%` : ''],
          ['超支阈值', r.scheme.budgetConfig ? `${(r.scheme.budgetConfig.criticalThreshold * 100).toFixed(0)}%` : '']
        ]
      });
    }

    return { sheets };
  }

  /**
   * 重置分析结果
   */
  reset() {
    this.analysisResult = null;
    this.departmentAmountData = null;
    this.departmentQuantityData = null;
    this.categoryData = null;
    this.monthlyData = null;
  }
}

// 创建全局实例
window.statisticsModule = new StatisticsModule();
