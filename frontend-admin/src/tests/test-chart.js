/**
 * 图表管理模块单元测试
 * 测试 ChartManager 的核心功能
 */

function registerChartTests(testRunner) {

  // ========================
  // 测试：构造函数
  // ========================

  testRunner.test('ChartManager - 构造函数应初始化图表存储', () => {
    const chartManager = new ChartManager();
    
    Assert.isTrue(chartManager.charts instanceof Map);
    Assert.equal(chartManager.charts.size, 0);
    Assert.isArray(chartManager.defaultColors);
    Assert.greaterThan(chartManager.defaultColors.length, 0);
  });

  // ========================
  // 测试：格式化数字
  // ========================

  testRunner.test('ChartManager - formatNumber 应处理空值', () => {
    const chartManager = new ChartManager();
    
    Assert.equal(chartManager.formatNumber(null), '0');
    Assert.equal(chartManager.formatNumber(undefined), '0');
  });

  testRunner.test('ChartManager - formatNumber 应正确格式化整数', () => {
    const chartManager = new ChartManager();
    
    Assert.equal(chartManager.formatNumber(0), '0');
    Assert.equal(chartManager.formatNumber(100), '100');
    Assert.equal(chartManager.formatNumber(1234), '1,234');
    Assert.equal(chartManager.formatNumber(1234567), '1,234,567');
  });

  testRunner.test('ChartManager - formatNumber 应正确格式化小数', () => {
    const chartManager = new ChartManager();
    
    Assert.equal(chartManager.formatNumber(123.45), '123.45');
    Assert.equal(chartManager.formatNumber(123.456), '123.46');
  });

  testRunner.test('ChartManager - formatNumber short模式应使用万和亿', () => {
    const chartManager = new ChartManager();
    
    Assert.equal(chartManager.formatNumber(10000, true), '1.00万');
    Assert.equal(chartManager.formatNumber(15000, true), '1.50万');
    Assert.equal(chartManager.formatNumber(100000000, true), '1.00亿');
    Assert.equal(chartManager.formatNumber(150000000, true), '1.50亿');
  });

  testRunner.test('ChartManager - formatNumber short模式下小数不应用短格式', () => {
    const chartManager = new ChartManager();
    
    Assert.equal(chartManager.formatNumber(9999, true), '9,999');
    Assert.equal(chartManager.formatNumber(1000, true), '1,000');
  });

  // ========================
  // 测试：图表获取（模拟）
  // ========================

  testRunner.test('ChartManager - getChart 无容器时应返回null', () => {
    const chartManager = new ChartManager();
    
    const chart = chartManager.getChart('non-existent-container');
    
    Assert.isNull(chart);
  });

  // ========================
  // 测试：图表管理方法
  // ========================

  testRunner.test('ChartManager - dispose 应移除图表', () => {
    const chartManager = new ChartManager();
    
    const mockChart = {
      dispose: () => {}
    };
    
    chartManager.charts.set('test-chart', mockChart);
    Assert.equal(chartManager.charts.size, 1);
    
    chartManager.dispose('test-chart');
    
    Assert.equal(chartManager.charts.size, 0);
  });

  testRunner.test('ChartManager - dispose 不存在的图表不应报错', () => {
    const chartManager = new ChartManager();
    
    Assert.doesNotThrow(() => {
      chartManager.dispose('non-existent-chart');
    });
  });

  testRunner.test('ChartManager - disposeAll 应清空所有图表', () => {
    const chartManager = new ChartManager();
    
    const mockChart1 = { dispose: () => {} };
    const mockChart2 = { dispose: () => {} };
    
    chartManager.charts.set('chart1', mockChart1);
    chartManager.charts.set('chart2', mockChart2);
    
    Assert.equal(chartManager.charts.size, 2);
    
    chartManager.disposeAll();
    
    Assert.equal(chartManager.charts.size, 0);
  });

  testRunner.test('ChartManager - resizeAll 应调整所有图表', () => {
    const chartManager = new ChartManager();
    
    let resizeCallCount = 0;
    const mockChart1 = { resize: () => { resizeCallCount++; } };
    const mockChart2 = { resize: () => { resizeCallCount++; } };
    
    chartManager.charts.set('chart1', mockChart1);
    chartManager.charts.set('chart2', mockChart2);
    
    chartManager.resizeAll();
    
    Assert.equal(resizeCallCount, 2);
  });

  // ========================
  // 测试：获取图表图片
  // ========================

  testRunner.test('ChartManager - getChartImage 无图表时应返回null', () => {
    const chartManager = new ChartManager();
    
    const image = chartManager.getChartImage('non-existent-chart');
    
    Assert.isNull(image);
  });

  testRunner.test('ChartManager - getChartImage 有图表时应调用getDataURL', () => {
    const chartManager = new ChartManager();
    
    const mockImageData = 'data:image/png;base64,mockdata';
    const mockChart = {
      getDataURL: (options) => mockImageData
    };
    
    chartManager.charts.set('test-chart', mockChart);
    
    const image = chartManager.getChartImage('test-chart');
    
    Assert.equal(image, mockImageData);
  });

  // ========================
  // 测试：图表创建方法（无ECharts环境时的边界情况）
  // ========================

  testRunner.test('ChartManager - createBarChart 无图表实例时应返回undefined', () => {
    const chartManager = new ChartManager();
    
    const originalGetChart = chartManager.getChart;
    chartManager.getChart = (containerId) => null;
    
    const result = chartManager.createBarChart('test-container', {
      xAxisData: ['A', 'B'],
      seriesData: [10, 20]
    });
    
    Assert.isUndefined(result);
    
    chartManager.getChart = originalGetChart;
  });

  testRunner.test('ChartManager - createPieChart 无图表实例时应返回undefined', () => {
    const chartManager = new ChartManager();
    
    const originalGetChart = chartManager.getChart;
    chartManager.getChart = (containerId) => null;
    
    const result = chartManager.createPieChart('test-container', {
      data: [{ name: 'A', value: 10 }]
    });
    
    Assert.isUndefined(result);
    
    chartManager.getChart = originalGetChart;
  });

  testRunner.test('ChartManager - createLineChart 无图表实例时应返回undefined', () => {
    const chartManager = new ChartManager();
    
    const originalGetChart = chartManager.getChart;
    chartManager.getChart = (containerId) => null;
    
    const result = chartManager.createLineChart('test-container', {
      xAxisData: ['A', 'B'],
      seriesData: [10, 20]
    });
    
    Assert.isUndefined(result);
    
    chartManager.getChart = originalGetChart;
  });

  testRunner.test('ChartManager - createMultiBarChart 无图表实例时应返回undefined', () => {
    const chartManager = new ChartManager();
    
    const originalGetChart = chartManager.getChart;
    chartManager.getChart = (containerId) => null;
    
    const result = chartManager.createMultiBarChart('test-container', {
      xAxisData: ['A', 'B'],
      series: [{ name: 'S1', data: [10, 20] }]
    });
    
    Assert.isUndefined(result);
    
    chartManager.getChart = originalGetChart;
  });

  testRunner.test('ChartManager - createDualCharts 无图表时应正常执行', () => {
    const chartManager = new ChartManager();
    
    const originalGetChart = chartManager.getChart;
    chartManager.getChart = (containerId) => null;
    
    const originalCreateBarChart = chartManager.createBarChart;
    const originalCreatePieChart = chartManager.createPieChart;
    
    let barChartCalled = false;
    let pieChartCalled = false;
    
    chartManager.createBarChart = () => { barChartCalled = true; };
    chartManager.createPieChart = () => { pieChartCalled = true; };
    
    chartManager.createDualCharts('bar-container', 'pie-container', {
      labels: ['A', 'B'],
      values: [10, 20]
    });
    
    Assert.isTrue(barChartCalled);
    Assert.isTrue(pieChartCalled);
    
    chartManager.getChart = originalGetChart;
    chartManager.createBarChart = originalCreateBarChart;
    chartManager.createPieChart = originalCreatePieChart;
  });

  // ========================
  // 测试：默认颜色
  // ========================

  testRunner.test('ChartManager - defaultColors 应包含足够的颜色', () => {
    const chartManager = new ChartManager();
    
    Assert.greaterThan(chartManager.defaultColors.length, 5);
    
    for (const color of chartManager.defaultColors) {
      Assert.isTrue(color.startsWith('#'));
      Assert.equal(color.length, 7);
    }
  });
}

window.registerChartTests = registerChartTests;
