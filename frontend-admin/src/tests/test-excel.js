/**
 * Excel处理模块单元测试
 * 测试 ExcelHandler 的核心功能
 */

function registerExcelTests(testRunner) {

  // ========================
  // 测试：数据清洗功能
  // ========================

  testRunner.test('cleanData - 应正确识别表头行', () => {
    const handler = new ExcelHandler();
    
    const rawData = [
      ['', '', ''],  // 空行
      ['部门', '物品名称', '金额'],  // 表头
      ['人事部', '打印纸', 850],
      ['财务部', '计算器', 340]
    ];
    
    const result = handler.cleanData(rawData);
    
    Assert.deepEqual(handler.headers, ['部门', '物品名称', '金额']);
    Assert.equal(result.length, 2, '应有2行数据');
  });

  testRunner.test('cleanData - 应移除空白行', () => {
    const handler = new ExcelHandler();
    
    const rawData = [
      ['部门', '物品名称', '金额'],
      ['人事部', '打印纸', 850],
      ['', '', ''],  // 空行
      ['', '', ''],  // 空行
      ['财务部', '计算器', 340],
      ['', '', '']   // 空行
    ];
    
    const result = handler.cleanData(rawData);
    
    Assert.equal(result.length, 2, '应过滤空白行，保留2行数据');
  });

  testRunner.test('cleanData - 应处理空数据', () => {
    const handler = new ExcelHandler();
    
    Assert.deepEqual(handler.cleanData([]), []);
    Assert.deepEqual(handler.cleanData(null), []);
    Assert.deepEqual(handler.cleanData(undefined), []);
  });

  testRunner.test('cleanData - 应为空列名生成默认名称', () => {
    const handler = new ExcelHandler();
    
    const rawData = [
      ['部门', '', '金额'],  // 第二列为空
      ['人事部', '打印纸', 850]
    ];
    
    handler.cleanData(rawData);
    
    Assert.equal(handler.headers[0], '部门');
    Assert.equal(handler.headers[1], '列2', '空列名应生成默认名称');
    Assert.equal(handler.headers[2], '金额');
  });

  // ========================
  // 测试：真实台账表头识别（标题行/统计日期/空白行混排）
  // ========================

  testRunner.test('cleanData - 应跳过标题行与统计日期行定位真表头', () => {
    const handler = new ExcelHandler();
    const rawData = [
      ['年度办公用品采购汇总单', '', '', ''],   // 标题行（单格长文本）
      ['统计日期', '2024-12-18', '', ''],        // 统计信息行（2非空，但应被排除）
      ['', '', '', ''],                          // 空白行
      ['部门', '物品名称', '数量', '金额'],       // 真表头
      ['人事部', '打印纸', 10, 850],
      ['财务部', '计算器', 5, 340]
    ];
    const rows = handler.cleanData(rawData);
    Assert.deepEqual(handler.headers, ['部门', '物品名称', '数量', '金额'], '应定位到真表头');
    Assert.equal(rows.length, 2, '应只保留2条数据行');
  });

  testRunner.test('cleanData - "统计日期"两列行不应被误判为表头', () => {
    const handler = new ExcelHandler();
    const rawData = [
      ['统计日期：2024年12月18日', ''],
      ['部门', '金额'],
      ['人事部', 850]
    ];
    handler.cleanData(rawData);
    Assert.equal(handler.headers[0], '部门', '不应把统计日期行当表头');
    Assert.equal(handler.headers[1], '金额');
  });

  testRunner.test('cleanData - 真实台账变体表头(使用部门/金额(元))应被识别', () => {
    const handler = new ExcelHandler();
    const rawData = [
      ['办公用品领用台账', '', '', ''],
      ['统计日期', '2024年12月', '', ''],
      ['', '', '', ''],
      ['使用部门', '办公用品名称', '领用数量', '金额(元)'],
      ['研发部', '打印纸', 10, 850]
    ];
    const rows = handler.cleanData(rawData);
    Assert.deepEqual(handler.headers, ['使用部门', '办公用品名称', '领用数量', '金额(元)']);
    Assert.equal(rows.length, 1);
  });

  testRunner.test('cleanData - 无已知字段词时回退旧口径(第一个≥2非空行)', () => {
    const handler = new ExcelHandler();
    const rawData = [
      ['', '', ''],
      ['列A', '列B', '列C'],   // 无字段关键词，但≥2非空
      ['x', 'y', 'z']
    ];
    const rows = handler.cleanData(rawData);
    Assert.deepEqual(handler.headers, ['列A', '列B', '列C'], '回退到第一个≥2非空行');
    Assert.equal(rows.length, 1);
  });

  // ========================
  // 测试：数字解析功能
  // ========================

  testRunner.test('parseNumber - 应正确解析整数', () => {
    const handler = new ExcelHandler();
    
    Assert.equal(handler.parseNumber(100), 100);
    Assert.equal(handler.parseNumber(0), 0);
    Assert.equal(handler.parseNumber(-50), -50);
  });

  testRunner.test('parseNumber - 应正确解析浮点数', () => {
    const handler = new ExcelHandler();
    
    Assert.approximately(handler.parseNumber(3.14), 3.14, 0.001);
    Assert.approximately(handler.parseNumber(0.5), 0.5, 0.001);
  });

  testRunner.test('parseNumber - 应正确解析数字字符串', () => {
    const handler = new ExcelHandler();
    
    Assert.equal(handler.parseNumber('100'), 100);
    Assert.approximately(handler.parseNumber('3.14'), 3.14, 0.001);
    Assert.equal(handler.parseNumber('  50  '), 50, '应去除空格');
  });

  testRunner.test('parseNumber - 应正确处理千分位分隔符', () => {
    const handler = new ExcelHandler();
    
    Assert.equal(handler.parseNumber('1,000'), 1000);
    Assert.equal(handler.parseNumber('1,234,567'), 1234567);
    Assert.equal(handler.parseNumber('1，000'), 1000, '应处理中文逗号');
  });

  testRunner.test('parseNumber - 应正确处理货币符号', () => {
    const handler = new ExcelHandler();
    
    Assert.equal(handler.parseNumber('￥100'), 100);
    Assert.equal(handler.parseNumber('$50'), 50);
    Assert.equal(handler.parseNumber('￥1,000'), 1000);
  });

  testRunner.test('parseNumber - 无效值应返回0', () => {
    const handler = new ExcelHandler();
    
    Assert.equal(handler.parseNumber('abc'), 0);
    Assert.equal(handler.parseNumber(''), 0);
    Assert.equal(handler.parseNumber(null), 0);
    Assert.equal(handler.parseNumber(undefined), 0);
    Assert.equal(handler.parseNumber({}), 0);
  });

  // ========================
  // 测试：列索引查找功能
  // ========================

  testRunner.test('getColumnIndex - 应找到精确匹配的列', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品名称', '数量', '金额'];
    
    Assert.equal(handler.getColumnIndex('部门'), 0);
    Assert.equal(handler.getColumnIndex('金额'), 3);
  });

  testRunner.test('getColumnIndex - 应支持模糊匹配', () => {
    const handler = new ExcelHandler();
    handler.headers = ['采购部门', '物品名称', '采购数量', '总金额'];
    
    Assert.equal(handler.getColumnIndex('部门'), 0);
    Assert.equal(handler.getColumnIndex('金额'), 3);
  });

  testRunner.test('getColumnIndex - 未找到应返回-1', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品名称'];
    
    Assert.equal(handler.getColumnIndex('不存在的列'), -1);
  });

  // ========================
  // 测试：列数据获取功能
  // ========================

  testRunner.test('getColumnData - 应返回指定列的数据', () => {
    const handler = new ExcelHandler();
    handler.cleanedData = [
      ['人事部', '打印纸', 850],
      ['财务部', '计算器', 340],
      ['技术部', '鼠标', 600]
    ];
    
    const result = handler.getColumnData(0);
    
    Assert.deepEqual(result, ['人事部', '财务部', '技术部']);
  });

  testRunner.test('getColumnData - 无数据时应返回空数组', () => {
    const handler = new ExcelHandler();
    handler.cleanedData = null;
    
    Assert.deepEqual(handler.getColumnData(0), []);
  });

  testRunner.test('getColumnByName - 应按列名获取数据', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品', '金额'];
    handler.cleanedData = [
      ['人事部', '打印纸', 850],
      ['财务部', '计算器', 340]
    ];
    
    const result = handler.getColumnByName('部门');
    
    Assert.deepEqual(result, ['人事部', '财务部']);
  });

  // ========================
  // 测试：分组统计功能
  // ========================

  testRunner.test('groupBy - 应正确按列分组求和', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品', '金额'];
    handler.cleanedData = [
      ['人事部', '打印纸', 850],
      ['人事部', '签字笔', 150],
      ['财务部', '计算器', 340]
    ];
    
    const result = handler.groupBy('部门', '金额', 'sum');
    
    Assert.equal(result['人事部'], 1000, '人事部总金额应为1000');
    Assert.equal(result['财务部'], 340, '财务部总金额应为340');
  });

  testRunner.test('groupBy - 应正确按列分组计数', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品', '金额'];
    handler.cleanedData = [
      ['人事部', '打印纸', 850],
      ['人事部', '签字笔', 150],
      ['人事部', '文件夹', 200],
      ['财务部', '计算器', 340]
    ];
    
    const result = handler.groupBy('部门', '金额', 'count');
    
    Assert.equal(result['人事部'], 3, '人事部应有3条记录');
    Assert.equal(result['财务部'], 1, '财务部应有1条记录');
  });

  testRunner.test('groupBy - 应正确按列分组求平均', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品', '金额'];
    handler.cleanedData = [
      ['人事部', '打印纸', 100],
      ['人事部', '签字笔', 200],
      ['人事部', '文件夹', 300]
    ];
    
    const result = handler.groupBy('部门', '金额', 'avg');
    
    Assert.equal(result['人事部'], 200, '平均金额应为200');
  });

  testRunner.test('groupBy - 分组列不存在时应返回空对象', () => {
    const handler = new ExcelHandler();
    handler.headers = ['物品', '金额'];
    handler.cleanedData = [['打印纸', 850]];
    
    const result = handler.groupBy('部门', '金额', 'sum');
    
    Assert.deepEqual(result, {});
  });

  // ========================
  // 测试：统计摘要功能
  // ========================

  testRunner.test('getSummary - 应正确计算统计摘要', () => {
    const handler = new ExcelHandler();
    handler.headers = ['物品', '金额'];
    handler.cleanedData = [
      ['打印纸', 100],
      ['签字笔', 200],
      ['计算器', 300],
      ['文件夹', 400]
    ];
    
    const result = handler.getSummary('金额');
    
    Assert.equal(result.sum, 1000);
    Assert.equal(result.avg, 250);
    Assert.equal(result.min, 100);
    Assert.equal(result.max, 400);
    Assert.equal(result.count, 4);
  });

  testRunner.test('getSummary - 列不存在时应返回null', () => {
    const handler = new ExcelHandler();
    handler.headers = ['物品'];
    handler.cleanedData = [['打印纸']];
    
    const result = handler.getSummary('金额');
    
    Assert.isNull(result);
  });

  testRunner.test('getSummary - 无有效数据时应返回零值', () => {
    const handler = new ExcelHandler();
    handler.headers = ['物品', '金额'];
    handler.cleanedData = [
      ['打印纸', ''],
      ['签字笔', null]
    ];
    
    const result = handler.getSummary('金额');
    
    Assert.equal(result.sum, 0);
    Assert.equal(result.count, 0);
  });

  // ========================
  // 测试：唯一值获取功能
  // ========================

  testRunner.test('getUniqueValues - 应返回去重后的值', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '物品'];
    handler.cleanedData = [
      ['人事部', '打印纸'],
      ['财务部', '计算器'],
      ['人事部', '签字笔'],
      ['技术部', '鼠标'],
      ['财务部', '账本']
    ];
    
    const result = handler.getUniqueValues('部门');
    
    Assert.equal(result.length, 3, '应有3个唯一部门');
    Assert.contains(result, '人事部');
    Assert.contains(result, '财务部');
    Assert.contains(result, '技术部');
  });

  testRunner.test('getUniqueValues - 应过滤空值', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门'];
    handler.cleanedData = [
      ['人事部'],
      [''],
      [null],
      ['财务部'],
      ['  ']
    ];
    
    const result = handler.getUniqueValues('部门');
    
    Assert.equal(result.length, 2, '应过滤空值');
  });

  testRunner.test('getUniqueValues - 列不存在时应返回空数组', () => {
    const handler = new ExcelHandler();
    handler.headers = ['物品'];
    handler.cleanedData = [['打印纸']];
    
    const result = handler.getUniqueValues('部门');
    
    Assert.deepEqual(result, []);
  });

  // ========================
  // 测试：数据预览功能
  // ========================

  testRunner.test('getPreview - 应返回限制行数的预览', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门', '金额'];
    handler.cleanedData = [];
    for (let i = 0; i < 20; i++) {
      handler.cleanedData.push([`部门${i}`, i * 100]);
    }
    
    const result = handler.getPreview(5);
    
    Assert.equal(result.data.length, 5, '预览应限制为5行');
    Assert.equal(result.totalRows, 20, '总行数应为20');
    Assert.deepEqual(result.headers, ['部门', '金额']);
  });

  testRunner.test('getPreview - 默认返回10行', () => {
    const handler = new ExcelHandler();
    handler.headers = ['部门'];
    handler.cleanedData = [];
    for (let i = 0; i < 50; i++) {
      handler.cleanedData.push([`部门${i}`]);
    }
    
    const result = handler.getPreview();
    
    Assert.equal(result.data.length, 10, '默认应返回10行');
  });

  // ========================
  // 测试：重置功能
  // ========================

  testRunner.test('reset - 应清空所有数据', () => {
    const handler = new ExcelHandler();
    handler.workbook = { test: true };
    handler.rawData = [['test']];
    handler.cleanedData = [['test']];
    handler.headers = ['test'];
    
    handler.reset();
    
    Assert.isNull(handler.workbook);
    Assert.isNull(handler.rawData);
    Assert.isNull(handler.cleanedData);
    Assert.deepEqual(handler.headers, []);
  });
}

// 导出测试注册函数
window.registerExcelTests = registerExcelTests;
