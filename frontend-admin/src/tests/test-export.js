/**
 * 导出模块单元测试
 * 测试 ExportModule 的核心功能
 */

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function registerExportTests(testRunner) {

  // ========================
  // 测试：构造函数
  // ========================

  testRunner.test('ExportModule - 构造函数应初始化导出历史', () => {
    const exportModule = new ExportModule();
    
    Assert.isArray(exportModule.exportHistory);
    Assert.equal(exportModule.exportHistory.length, 0);
  });

  // ========================
  // 测试：导出历史管理
  // ========================

  testRunner.test('ExportModule - getExportHistory 应返回历史副本', () => {
    const exportModule = new ExportModule();
    
    exportModule.exportHistory.push({
      filename: 'test.xlsx',
      timestamp: new Date().toISOString(),
      type: 'excel'
    });
    
    const history = exportModule.getExportHistory();
    
    Assert.isArray(history);
    Assert.equal(history.length, 1);
  });

  testRunner.test('ExportModule - clearExportHistory 应清空历史', () => {
    const exportModule = new ExportModule();
    
    exportModule.exportHistory.push({
      filename: 'test.xlsx',
      timestamp: new Date().toISOString(),
      type: 'excel'
    });
    
    Assert.equal(exportModule.exportHistory.length, 1);
    
    exportModule.clearExportHistory();
    
    Assert.equal(exportModule.exportHistory.length, 0);
  });

  // ========================
  // 测试：CSV转义
  // ========================

  testRunner.test('ExportModule - escapeCSV 应正确处理简单值', () => {
    const exportModule = new ExportModule();
    
    Assert.equal(exportModule.escapeCSV('测试'), '测试');
    Assert.equal(exportModule.escapeCSV(123), '123');
    Assert.equal(exportModule.escapeCSV(null), '');
    Assert.equal(exportModule.escapeCSV(undefined), '');
  });

  testRunner.test('ExportModule - escapeCSV 应转义包含逗号的值', () => {
    const exportModule = new ExportModule();
    
    const result = exportModule.escapeCSV('测试,值');
    Assert.equal(result, '"测试,值"');
  });

  testRunner.test('ExportModule - escapeCSV 应转义包含双引号的值', () => {
    const exportModule = new ExportModule();
    
    const result = exportModule.escapeCSV('测试"值');
    Assert.equal(result, '"测试""值"');
  });

  testRunner.test('ExportModule - escapeCSV 应转义包含换行的值', () => {
    const exportModule = new ExportModule();
    
    const result = exportModule.escapeCSV('第一行\n第二行');
    Assert.equal(result, '"第一行\n第二行"');
  });

  // ========================
  // 测试：导出到CSV（模拟）
  // ========================

  testRunner.test('ExportModule - exportToCSV 应处理表头和数据', () => {
    const exportModule = new ExportModule();
    
    const headers = ['名称', '金额', '数量'];
    const data = [
      ['打印纸', 100, 10],
      ['签字笔', 50, 20]
    ];
    
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    
    let capturedBlob = null;
    URL.createObjectURL = (blob) => {
      capturedBlob = blob;
      return 'mock-url';
    };
    URL.revokeObjectURL = () => {};
    
    const originalCreateElement = document.createElement;
    document.createElement = (tag) => {
      if (tag === 'a') {
        const link = originalCreateElement.call(document, tag);
        link.click = () => {};
        return link;
      }
      return originalCreateElement.call(document, tag);
    };
    
    exportModule.exportToCSV(headers, data, 'test.csv');
    
    Assert.isNotNull(capturedBlob);
    Assert.equal(capturedBlob.type, 'text/csv;charset=utf-8');
    
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    document.createElement = originalCreateElement;
  });

  // ========================
  // 测试：导出到JSON（模拟）
  // ========================

  testRunner.test('ExportModule - exportToJSON 应处理数据', () => {
    const exportModule = new ExportModule();
    
    const testData = {
      name: '测试',
      value: 100,
      items: ['a', 'b', 'c']
    };
    
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      return 'mock-url';
    };
    
    const originalCreateElement = document.createElement;
    document.createElement = (tag) => {
      const el = originalCreateElement.call(document, tag);
      if (tag === 'a') {
        el.click = () => {};
      }
      return el;
    };
    
    const originalAppendChild = document.body.appendChild;
    const originalRemoveChild = document.body.removeChild;
    document.body.appendChild = (el) => el;
    document.body.removeChild = (el) => el;
    
    exportModule.exportToJSON(testData, 'test.json');
    
    URL.createObjectURL = originalCreateObjectURL;
    document.createElement = originalCreateElement;
    document.body.appendChild = originalAppendChild;
    document.body.removeChild = originalRemoveChild;
  });

  // ========================
  // 测试：导出到Excel（无数据情况）
  // ========================

  testRunner.test('ExportModule - exportToExcel 无统计结果时应返回', () => {
    const exportModule = new ExportModule();
    
    const originalElMessage = window.ElMessage;
    let errorCalled = false;
    window.ElMessage = {
      error: (msg) => { errorCalled = true; }
    };
    
    exportModule.exportToExcel(null);
    
    Assert.isTrue(errorCalled);
    
    window.ElMessage = originalElMessage;
  });

  // ========================
  // 测试：复制到剪贴板（模拟）
  // ========================

  testRunner.test('ExportModule - copyToClipboard 应处理剪贴板API', async () => {
    const exportModule = new ExportModule();
    
    const originalElMessage = window.ElMessage;
    let successCalled = false;
    window.ElMessage = {
      success: (msg) => { successCalled = true; },
      error: (msg) => {}
    };
    
    await exportModule.copyToClipboard('测试文本');
    
    Assert.isTrue(successCalled, '应该调用 ElMessage.success');
    
    window.ElMessage = originalElMessage;
  });

  // ========================
  // 测试：生成分享链接
  // ========================

  testRunner.test('ExportModule - generateShareLink 应生成编码链接', () => {
    const exportModule = new ExportModule();
    
    const testData = {
      summary: {
        totalAmount: 1000,
        totalQuantity: 50,
        departmentCount: 3
      }
    };
    
    const originalCopyToClipboard = exportModule.copyToClipboard;
    exportModule.copyToClipboard = (url) => url;
    
    const url = exportModule.generateShareLink(testData);
    
    Assert.isTrue(url.includes('?data='));
    Assert.greaterThan(url.length, 0);
    
    exportModule.copyToClipboard = originalCopyToClipboard;
  });

  testRunner.test('ExportModule - generateShareLink 无摘要数据应也能生成', () => {
    const exportModule = new ExportModule();
    
    const testData = {};
    
    const originalCopyToClipboard = exportModule.copyToClipboard;
    exportModule.copyToClipboard = (url) => url;
    
    const url = exportModule.generateShareLink(testData);
    
    Assert.isTrue(url.includes('?data='));
    
    exportModule.copyToClipboard = originalCopyToClipboard;
  });

  // ========================
  // 测试：导出图表图片（无图表情况）
  // ========================

  testRunner.test('ExportModule - exportChartAsImage 无图表时应返回', () => {
    const exportModule = new ExportModule();
    
    const originalChartManager = window.chartManager;
    const originalElMessage = window.ElMessage;
    
    window.chartManager = {
      getChartImage: (id) => null
    };
    
    let errorCalled = false;
    window.ElMessage = {
      error: (msg) => { errorCalled = true; }
    };
    
    exportModule.exportChartAsImage('non-existent-chart');
    
    Assert.isTrue(errorCalled);
    
    window.chartManager = originalChartManager;
    window.ElMessage = originalElMessage;
  });

  // ========================
  // 测试：导出所有图表
  // ========================

  testRunner.test('ExportModule - exportAllCharts 应处理图表数组', () => {
    const exportModule = new ExportModule();
    
    const chartIds = ['chart1', 'chart2', 'chart3'];
    let getChartImageCallCount = 0;
    
    const originalChartManager = window.chartManager;
    const originalElMessage = window.ElMessage;
    
    window.chartManager = {
      getChartImage: (id) => {
        getChartImageCallCount++;
        return `data:image/png;base64,mock_${id}`;
      }
    };
    
    const originalCreateElement = document.createElement;
    document.createElement = (tag) => {
      const el = originalCreateElement.call(document, tag);
      if (tag === 'a') {
        el.click = () => {};
      }
      return el;
    };
    
    window.ElMessage = {
      success: (msg) => {}
    };
    
    exportModule.exportAllCharts(chartIds, 'test');
    
    Assert.equal(getChartImageCallCount, 3);
    
    window.chartManager = originalChartManager;
    document.createElement = originalCreateElement;
    window.ElMessage = originalElMessage;
  });

  testRunner.test('ExportModule - exportAllCharts 无有效图表时不应调用成功', () => {
    const exportModule = new ExportModule();
    
    const chartIds = ['chart1', 'chart2'];
    
    const originalChartManager = window.chartManager;
    const originalElMessage = window.ElMessage;
    
    window.chartManager = {
      getChartImage: (id) => null
    };
    
    let successCalled = false;
    window.ElMessage = {
      success: (msg) => { successCalled = true; }
    };
    
    exportModule.exportAllCharts(chartIds, 'test');
    
    Assert.isFalse(successCalled);
    
    window.chartManager = originalChartManager;
    window.ElMessage = originalElMessage;
  });

  // ========================
  // 测试：导出到PDF
  // ========================

  testRunner.test('ExportModule - exportToPDF 应调用打印功能', () => {
    const exportModule = new ExportModule();
    
    const originalPrint = window.print;
    let printCalled = false;
    window.print = () => { printCalled = true; };
    
    exportModule.exportToPDF();
    
    Assert.isTrue(printCalled);
    
    window.print = originalPrint;
  });

  testRunner.test('ExportModule - exportToPDF 应添加和移除打印样式', async () => {
    const exportModule = new ExportModule();
    
    const originalPrint = window.print;
    window.print = () => {};
    
    exportModule.exportToPDF();
    
    const styleEl = document.getElementById('print-style');
    Assert.isNotNull(styleEl);
    
    await sleep(1200);
    
    const styleElAfter = document.getElementById('print-style');
    Assert.isNull(styleElAfter);
    
    window.print = originalPrint;
  });
}

window.registerExportTests = registerExportTests;
