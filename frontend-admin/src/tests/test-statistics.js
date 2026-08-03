/**
 * 统计分析模块单元测试
 * 测试 StatisticsModule 的核心功能
 */

function registerStatisticsTests(testRunner) {
  
  // ========================
  // 测试：列识别功能
  // ========================
  
  testRunner.test('identifyColumns - 应正确识别部门列', () => {
    const stats = new StatisticsModule();
    const headers = ['部门', '物品名称', '数量', '金额'];
    const result = stats.identifyColumns(headers);
    
    Assert.equal(result.department, 0, '部门列应为索引0');
    Assert.equal(result.itemName, 1, '物品名称列应为索引1');
    Assert.equal(result.quantity, 2, '数量列应为索引2');
    Assert.equal(result.amount, 3, '金额列应为索引3');
  });

  testRunner.test('identifyColumns - 应区分"部门"和"单位"列', () => {
    const stats = new StatisticsModule();
    const headers = ['部门', '物品名称', '单位', '数量', '单价', '金额'];
    const result = stats.identifyColumns(headers);
    
    Assert.equal(result.department, 0, '部门列应为索引0');
    Assert.equal(result.unit, 2, '单位列应为索引2');
    Assert.notEqual(result.department, result.unit, '部门和单位应为不同列');
  });

  testRunner.test('identifyColumns - 应识别英文列名', () => {
    const stats = new StatisticsModule();
    const headers = ['department', 'item', 'quantity', 'amount', 'date'];
    const result = stats.identifyColumns(headers);
    
    Assert.equal(result.department, 0);
    Assert.equal(result.itemName, 1);
    Assert.equal(result.quantity, 2);
    Assert.equal(result.amount, 3);
    Assert.equal(result.date, 4);
  });

  testRunner.test('identifyColumns - 应识别变体列名', () => {
    const stats = new StatisticsModule();
    const headers = ['采购部门', '品名', '规格型号', '采购数量', '合计'];
    const result = stats.identifyColumns(headers);
    
    Assert.equal(result.department, 0, '应识别"采购部门"');
    Assert.equal(result.itemName, 1, '应识别"品名"');
    Assert.equal(result.specification, 2, '应识别"规格型号"');
    Assert.equal(result.quantity, 3, '应识别"采购数量"');
  });

  // ========================
  // 测试：月份解析功能
  // ========================

  testRunner.test('parseMonth - 应解析字符串日期 YYYY-MM-DD', () => {
    const stats = new StatisticsModule();
    const result = stats.parseMonth('2024-03-15');
    Assert.equal(result, '2024-03', '应返回 2024-03');
  });

  testRunner.test('parseMonth - 应解析字符串日期 YYYY/MM/DD', () => {
    const stats = new StatisticsModule();
    const result = stats.parseMonth('2024/06/20');
    Assert.equal(result, '2024-06', '应返回 2024-06');
  });

  testRunner.test('parseMonth - 应解析中文日期格式', () => {
    const stats = new StatisticsModule();
    const result = stats.parseMonth('2024年11月');
    Assert.equal(result, '2024-11', '应返回 2024-11');
  });

  testRunner.test('parseMonth - 应处理Excel数字日期', () => {
    const stats = new StatisticsModule();
    // Excel日期 45000 约等于 2023-03-15
    const result = stats.parseMonth(45000);
    Assert.isNotNull(result, '应能解析Excel数字日期');
    Assert.isTrue(result.startsWith('2023-'), '年份应为2023');
  });

  testRunner.test('parseMonth - 空值应返回null', () => {
    const stats = new StatisticsModule();
    Assert.isNull(stats.parseMonth(null));
    Assert.isNull(stats.parseMonth(''));
    Assert.isNull(stats.parseMonth(undefined));
  });

  // ========================
  // 测试：部门金额分析
  // ========================

  testRunner.test('analyzeDepartmentAmount - 应正确汇总部门金额', () => {
    const stats = new StatisticsModule();
    
    // 模拟excelHandler
    const mockHandler = {
      cleanedData: [
        ['人事部', '打印纸', 10, 85, 850],
        ['人事部', '签字笔', 20, 12, 240],
        ['财务部', '计算器', 5, 68, 340],
        ['财务部', '账本', 10, 15, 150]
      ],
      parseNumber: (val) => typeof val === 'number' ? val : parseFloat(val) || 0
    };
    
    const colMapping = {
      department: 0,
      itemName: 1,
      quantity: 2,
      unitPrice: 3,
      amount: 4
    };
    
    const result = stats.analyzeDepartmentAmount(mockHandler, colMapping);
    
    Assert.isArray(result.labels);
    Assert.isArray(result.values);
    Assert.equal(result.labels.length, 2, '应有2个部门');
    
    // 人事部总金额: 850 + 240 = 1090
    // 财务部总金额: 340 + 150 = 490
    Assert.equal(result.total, 1580, '总金额应为1580');
  });

  testRunner.test('analyzeDepartmentAmount - 无部门列时应返回空结果', () => {
    const stats = new StatisticsModule();
    
    const mockHandler = {
      cleanedData: [['打印纸', 10, 850]],
      parseNumber: (val) => parseFloat(val) || 0
    };
    
    const colMapping = { department: -1, amount: 2 };
    const result = stats.analyzeDepartmentAmount(mockHandler, colMapping);
    
    Assert.deepEqual(result.labels, []);
    Assert.deepEqual(result.values, []);
  });

  testRunner.test('analyzeDepartmentAmount - 应能通过数量*单价计算金额', () => {
    const stats = new StatisticsModule();
    
    const mockHandler = {
      cleanedData: [
        ['技术部', '鼠标', 10, 50],  // 数量=10, 单价=50
        ['技术部', '键盘', 5, 120]   // 数量=5, 单价=120
      ],
      parseNumber: (val) => typeof val === 'number' ? val : parseFloat(val) || 0
    };
    
    const colMapping = {
      department: 0,
      itemName: 1,
      quantity: 2,
      unitPrice: 3,
      amount: -1  // 无金额列
    };
    
    const result = stats.analyzeDepartmentAmount(mockHandler, colMapping);
    
    // 10*50 + 5*120 = 500 + 600 = 1100
    Assert.equal(result.total, 1100, '应通过数量*单价计算');
  });

  // ========================
  // 测试：部门数量分析
  // ========================

  testRunner.test('analyzeDepartmentQuantity - 应正确汇总部门数量', () => {
    const stats = new StatisticsModule();
    
    const mockHandler = {
      cleanedData: [
        ['行政部', '纸杯', 100],
        ['行政部', '垃圾袋', 50],
        ['市场部', '名片', 200],
        ['市场部', '文件夹', 30]
      ],
      parseNumber: (val) => typeof val === 'number' ? val : parseFloat(val) || 0
    };
    
    const colMapping = { department: 0, itemName: 1, quantity: 2 };
    const result = stats.analyzeDepartmentQuantity(mockHandler, colMapping);
    
    Assert.equal(result.labels.length, 2, '应有2个部门');
    Assert.equal(result.total, 380, '总数量应为380');
  });

  // ========================
  // 测试：汇总统计
  // ========================

  testRunner.test('calculateSummary - 应正确计算汇总数据', () => {
    const stats = new StatisticsModule();
    
    const mockHandler = {
      cleanedData: [
        ['人事部', '打印纸', 10, 850],
        ['财务部', '计算器', 5, 340],
        ['技术部', '鼠标', 20, 600]
      ],
      parseNumber: (val) => typeof val === 'number' ? val : parseFloat(val) || 0
    };
    
    const colMapping = {
      department: 0,
      itemName: 1,
      quantity: 2,
      amount: 3
    };
    
    const result = stats.calculateSummary(mockHandler, colMapping);
    
    Assert.equal(result.totalAmount, 1790, '总金额应为1790');
    Assert.equal(result.totalQuantity, 35, '总数量应为35');
    Assert.equal(result.totalItems, 3, '记录数应为3');
    Assert.equal(result.departmentCount, 3, '部门数应为3');
  });

  // ========================
  // 测试：完整分析流程
  // ========================

  testRunner.test('analyze - 无数据时应抛出异常', () => {
    const stats = new StatisticsModule();
    
    Assert.throws(() => {
      stats.analyze(null);
    }, '空数据应抛出异常');
    
    Assert.throws(() => {
      stats.analyze({ cleanedData: [] });
    }, '空数组应抛出异常');
  });

  testRunner.test('reset - 应清空所有分析结果', () => {
    const stats = new StatisticsModule();
    stats.analysisResult = { some: 'data' };
    stats.departmentAmountData = { test: true };
    
    stats.reset();
    
    Assert.isNull(stats.analysisResult);
    Assert.isNull(stats.departmentAmountData);
    Assert.isNull(stats.departmentQuantityData);
  });

  // ========================
  // 测试：百分比计算
  // ========================

  testRunner.test('analyzeDepartmentAmount - 应正确计算百分比', () => {
    const stats = new StatisticsModule();
    
    const mockHandler = {
      cleanedData: [
        ['A部门', '物品1', 10, 100, 1000],  // 50%
        ['B部门', '物品2', 10, 50, 500],    // 25%
        ['C部门', '物品3', 10, 50, 500]     // 25%
      ],
      parseNumber: (val) => typeof val === 'number' ? val : parseFloat(val) || 0
    };
    
    const colMapping = { department: 0, amount: 4 };
    const result = stats.analyzeDepartmentAmount(mockHandler, colMapping);
    
    Assert.equal(result.details[0].percentage, '50.00', 'A部门应占50%');
    Assert.equal(result.details[1].percentage, '25.00', 'B部门应占25%');
    Assert.equal(result.details[2].percentage, '25.00', 'C部门应占25%');
  });

  // ========================
  // 测试：报告生成
  // ========================

  testRunner.test('generateReportData - 无分析结果时应返回null', () => {
    const stats = new StatisticsModule();
    stats.analysisResult = null;
    
    const result = stats.generateReportData();
    Assert.isNull(result);
  });

  testRunner.test('generateReportData - 应生成正确的报告结构', () => {
    const stats = new StatisticsModule();
    
    // 模拟分析结果
    stats.analysisResult = {
      departmentAmount: {
        labels: ['A部门'],
        values: [1000],
        details: [{ name: 'A部门', amount: 1000, count: 2, percentage: '100.00' }]
      },
      departmentQuantity: {
        labels: ['A部门'],
        values: [50],
        details: [{ name: 'A部门', quantity: 50, count: 2, percentage: '100.00' }]
      },
      categoryData: {
        labels: ['打印纸'],
        values: [500],
        details: [{ name: '打印纸', amount: 500, quantity: 10, count: 1, percentage: '100.00' }]
      },
      summary: {
        totalAmount: 1000,
        totalQuantity: 50,
        totalItems: 2,
        departmentCount: 1,
        categoryCount: 1,
        avgAmountPerItem: 500
      }
    };
    
    const report = stats.generateReportData();
    
    Assert.isNotNull(report);
    Assert.isArray(report.sheets);
    Assert.equal(report.sheets.length, 4, '应有4个工作表');
    Assert.equal(report.sheets[0].name, '汇总统计');
    Assert.equal(report.sheets[1].name, '部门金额统计');
    Assert.equal(report.sheets[2].name, '部门数量统计');
    Assert.equal(report.sheets[3].name, '物品分类统计');
  });
}

// 导出测试注册函数
window.registerStatisticsTests = registerStatisticsTests;
