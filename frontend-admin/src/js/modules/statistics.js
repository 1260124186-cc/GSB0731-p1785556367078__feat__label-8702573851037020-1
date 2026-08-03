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
    this.batchCompareData = null;
    this.budgetAlertsData = null;
    this.anomalyData = null;
  }

  /**
   * 执行完整的数据分析
   * @param {Object} excelHandler - Excel处理器实例
   * @returns {Object} 分析结果
   */
  analyze(excelHandler) {
    if (!excelHandler || !excelHandler.cleanedData || excelHandler.cleanedData.length === 0) {
      throw new Error('没有可分析的数据');
    }

    const headers = excelHandler.headers;
    const data = excelHandler.cleanedData;

    // 自动识别列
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
   * 基于标准记录执行完整分析（多文件导入统一入口）
   * @param {Array} records - 标准记录数组
   * @param {Object} options - { batchGroupBy, budgets, budgetThresholds, anomalies }
   */
  analyzeRecords(records, options = {}) {
    if (!records || records.length === 0) {
      throw new Error('没有可分析的数据');
    }

    this.departmentAmountData = this.recordsDepartmentAmount(records);
    this.departmentQuantityData = this.recordsDepartmentQuantity(records);
    this.categoryData = this.recordsCategoryData(records);
    this.monthlyData = this.recordsMonthlyData(records);

    const summary = this.recordsSummary(records);

    this.batchCompareData = this.analyzeBatchCompare(records, options.batchGroupBy || 'source');
    this.budgetAlertsData = this.analyzeBudgetAlerts(
      records,
      options.budgets || {},
      options.budgetThresholds || DataContract.DEFAULT_BUDGET_THRESHOLDS
    );
    this.anomalyData = options.anomalies || null;

    this.analysisResult = {
      departmentAmount: this.departmentAmountData,
      departmentQuantity: this.departmentQuantityData,
      categoryData: this.categoryData,
      monthlyData: this.monthlyData,
      summary,
      colMapping: null,
      totalRows: records.length,
      batchCompare: this.batchCompareData,
      budgetAlerts: this.budgetAlertsData,
      anomalies: this.anomalyData
    };

    return this.analysisResult;
  }

  recordsDepartmentAmount(records) {
    const map = {};
    for (const r of records) {
      const dept = r.department;
      if (!dept) continue;
      const amount = this.resolveAmount(r);
      if (!map[dept]) map[dept] = { amount: 0, count: 0 };
      map[dept].amount += amount;
      map[dept].count += 1;
    }
    return this.sortedGroupResult(map, 'amount', 'name');
  }

  recordsDepartmentQuantity(records) {
    const map = {};
    for (const r of records) {
      const dept = r.department;
      if (!dept) continue;
      if (!map[dept]) map[dept] = { quantity: 0, count: 0 };
      map[dept].quantity += (r.quantity || 0);
      map[dept].count += 1;
    }
    return this.sortedGroupResult(map, 'quantity', 'name');
  }

  recordsCategoryData(records) {
    const map = {};
    for (const r of records) {
      const cat = r.category || r.itemName;
      if (!cat) continue;
      const amount = this.resolveAmount(r);
      if (!map[cat]) map[cat] = { amount: 0, quantity: 0, count: 0 };
      map[cat].amount += amount;
      map[cat].quantity += (r.quantity || 0);
      map[cat].count += 1;
    }
    const entries = Object.entries(map)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 15);
    const total = entries.reduce((s, e) => s + e.amount, 0);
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

  recordsMonthlyData(records) {
    const map = {};
    for (const r of records) {
      const month = r.month;
      if (!month) continue;
      const amount = this.resolveAmount(r);
      if (!map[month]) map[month] = { amount: 0, count: 0 };
      map[month].amount += amount;
      map[month].count += 1;
    }
    const sorted = Object.keys(map).sort();
    return {
      labels: sorted,
      values: sorted.map(m => Math.round(map[m].amount * 100) / 100),
      details: sorted.map(m => ({
        month: m,
        amount: Math.round(map[m].amount * 100) / 100,
        count: map[m].count
      }))
    };
  }

  recordsSummary(records) {
    let totalAmount = 0, totalQuantity = 0;
    const departments = new Set(), categories = new Set();
    for (const r of records) {
      totalAmount += this.resolveAmount(r);
      totalQuantity += (r.quantity || 0);
      if (r.department) departments.add(r.department);
      const cat = r.category || r.itemName;
      if (cat) categories.add(cat);
    }
    const totalItems = records.length;
    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalQuantity,
      totalItems,
      departmentCount: departments.size,
      categoryCount: categories.size,
      avgAmountPerItem: totalItems > 0 ? Math.round((totalAmount / totalItems) * 100) / 100 : 0,
      avgQuantityPerItem: totalItems > 0 ? Math.round((totalQuantity / totalItems) * 100) / 100 : 0
    };
  }

  sortedGroupResult(map, valueKey, nameKey) {
    const entries = Object.entries(map)
      .map(([name, data]) => ({ [nameKey]: name, ...data }))
      .sort((a, b) => b[valueKey] - a[valueKey]);
    const total = entries.reduce((s, e) => s + e[valueKey], 0);
    const labels = entries.map(e => e[nameKey]);
    const values = entries.map(e => Math.round(e[valueKey] * 100) / 100);
    const details = entries.map(e => {
      const item = { [nameKey]: e[nameKey], [valueKey]: Math.round(e[valueKey] * 100) / 100, count: e.count };
      item.percentage = total > 0 ? ((e[valueKey] / total) * 100).toFixed(2) : '0.00';
      return item;
    });
    return { labels, values, details, total: Math.round(total * 100) / 100 };
  }

  resolveAmount(r) {
    if (r.amount !== null && r.amount !== undefined && !isNaN(r.amount) && r.amount !== 0) {
      return r.amount;
    }
    if (r.quantity !== null && r.unitPrice !== null && !isNaN(r.quantity) && !isNaN(r.unitPrice)) {
      return r.quantity * r.unitPrice;
    }
    return r.amount || 0;
  }

  /**
   * 多批次对比分析
   * @param {Array} records - 标准记录
   * @param {string} groupBy - 分组字段：source / batchNote / dataVersion / month / fileId
   */
  analyzeBatchCompare(records, groupBy = 'source') {
    const groups = {};

    for (const r of records) {
      let key = r[groupBy];
      if (groupBy === 'fileId') key = r._fileId;
      if (!key) key = '未分组';
      const label = groupBy === 'fileId' ? (r._fileName || key) : key;

      if (!groups[key]) {
        groups[key] = {
          key,
          label,
          fileIds: new Set(),
          totalAmount: 0,
          totalQuantity: 0,
          recordCount: 0,
          byDept: {},
          byMonth: {},
          byCategory: {}
        };
      }
      const g = groups[key];
      g.fileIds.add(r._fileId);
      const amount = this.resolveAmount(r);
      g.totalAmount += amount;
      g.totalQuantity += (r.quantity || 0);
      g.recordCount += 1;

      if (r.department) g.byDept[r.department] = (g.byDept[r.department] || 0) + amount;
      if (r.month) g.byMonth[r.month] = (g.byMonth[r.month] || 0) + amount;
      const cat = r.category || r.itemName;
      if (cat) g.byCategory[cat] = (g.byCategory[cat] || 0) + amount;
    }

    const groupList = Object.values(groups).map(g => ({
      key: g.key,
      label: g.label,
      fileIds: Array.from(g.fileIds),
      totalAmount: Math.round(g.totalAmount * 100) / 100,
      totalQuantity: g.totalQuantity,
      recordCount: g.recordCount,
      byDept: g.byDept,
      byMonth: g.byMonth,
      byCategory: g.byCategory
    })).sort((a, b) => b.totalAmount - a.totalAmount);

    const allDepts = new Set();
    const allMonths = new Set();
    groupList.forEach(g => {
      Object.keys(g.byDept).forEach(d => allDepts.add(d));
      Object.keys(g.byMonth).forEach(m => allMonths.add(m));
    });

    const deptMatrix = {};
    for (const dept of allDepts) {
      deptMatrix[dept] = {};
      groupList.forEach(g => {
        deptMatrix[dept][g.key] = Math.round((g.byDept[dept] || 0) * 100) / 100;
      });
    }

    const monthMatrix = {};
    for (const month of Array.from(allMonths).sort()) {
      monthMatrix[month] = {};
      groupList.forEach(g => {
        monthMatrix[month][g.key] = Math.round((g.byMonth[month] || 0) * 100) / 100;
      });
    }

    return {
      groupBy,
      groups: groupList,
      labels: groupList.map(g => g.label),
      deptMatrix,
      monthMatrix,
      departments: Array.from(allDepts),
      months: Array.from(allMonths).sort()
    };
  }

  /**
   * 部门预算占用提醒
   */
  analyzeBudgetAlerts(records, budgets, thresholds) {
    const t = Object.assign({}, DataContract.DEFAULT_BUDGET_THRESHOLDS, thresholds || {});
    const used = {};
    for (const r of records) {
      if (!r.department) continue;
      used[r.department] = (used[r.department] || 0) + this.resolveAmount(r);
    }

    const allDepts = new Set([...Object.keys(budgets || {}), ...Object.keys(used)]);
    const items = Array.from(allDepts).map(dept => {
      const budget = (budgets && budgets[dept]) || 0;
      const usedAmount = Math.round((used[dept] || 0) * 100) / 100;
      const remaining = Math.round((budget - usedAmount) * 100) / 100;
      const usageRate = budget > 0 ? usedAmount / budget : 0;
      let level = 'ok';
      if (budget > 0) {
        if (usageRate >= t.danger) level = 'danger';
        else if (usageRate >= t.warning) level = 'warning';
      } else {
        level = 'unset';
      }
      return {
        department: dept,
        budget,
        used: usedAmount,
        remaining,
        usageRate: Math.round(usageRate * 10000) / 100,
        level
      };
    }).sort((a, b) => b.usageRate - a.usageRate);

    return {
      thresholds: t,
      items,
      hasBudgets: Object.keys(budgets || {}).length > 0,
      overBudgetCount: items.filter(i => i.level === 'danger').length,
      warningCount: items.filter(i => i.level === 'warning').length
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
   */
  generateReportData() {
    if (!this.analysisResult) return null;

    const { departmentAmount, departmentQuantity, categoryData, summary,
      monthlyData, batchCompare, budgetAlerts, anomalies } = this.analysisResult;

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
        data: departmentAmount.details.map(d => [d.name, d.amount, d.count, `${d.percentage}%`])
      },
      {
        name: '部门数量统计',
        headers: ['部门', '采购数量', '采购次数', '占比'],
        data: departmentQuantity.details.map(d => [d.name, d.quantity, d.count, `${d.percentage}%`])
      },
      {
        name: '物品分类统计',
        headers: ['物品名称', '采购金额', '采购数量', '采购次数', '占比'],
        data: categoryData.details.map(d => [d.name, d.amount, d.quantity, d.count, `${d.percentage}%`])
      }
    ];

    if (monthlyData && monthlyData.details && monthlyData.details.length > 0) {
      sheets.push({
        name: '月度趋势',
        headers: ['月份', '采购金额', '采购次数'],
        data: monthlyData.details.map(d => [d.month, d.amount, d.count])
      });
    }

    if (batchCompare && batchCompare.groups && batchCompare.groups.length > 0) {
      sheets.push({
        name: '多批次对比',
        headers: ['批次', '记录数', '采购金额', '采购数量'],
        data: batchCompare.groups.map(g => [g.label, g.recordCount, g.totalAmount, g.totalQuantity])
      });
      if (batchCompare.departments.length > 0) {
        sheets.push({
          name: '批次-部门金额矩阵',
          headers: ['部门', ...batchCompare.groups.map(g => g.label)],
          data: batchCompare.departments.map(dept => [
            dept,
            ...batchCompare.groups.map(g => batchCompare.deptMatrix[dept][g.key] || 0)
          ])
        });
      }
    }

    if (budgetAlerts && budgetAlerts.items && budgetAlerts.items.length > 0) {
      sheets.push({
        name: '部门预算占用',
        headers: ['部门', '预算金额', '已用金额', '剩余金额', '占用率', '状态'],
        data: budgetAlerts.items.map(i => {
          const levelMap = { ok: '正常', warning: '预警', danger: '超预算', unset: '未设置预算' };
          return [i.department, i.budget, i.used, i.remaining, `${i.usageRate}%`, levelMap[i.level] || i.level];
        })
      });
    }

    if (anomalies && anomalies.anomalies && anomalies.anomalies.length > 0) {
      sheets.push({
        name: '异常记录',
        headers: ['来源文件', '行号', '异常级别', '异常类型', '说明', '部门', '物品名称', '数量', '金额', '日期'],
        data: anomalies.anomalies.map(a => [
          a.fileName, a.rowIndex, a.level, a.code, a.message,
          a.record.department, a.record.itemName, a.record.quantity, a.record.amount, a.record.date
        ])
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
    this.batchCompareData = null;
    this.budgetAlertsData = null;
    this.anomalyData = null;
  }
}

// 创建全局实例
window.statisticsModule = new StatisticsModule();
