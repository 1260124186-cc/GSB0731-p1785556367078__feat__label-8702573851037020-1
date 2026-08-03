/**
 * 导出结果包契约单元测试
 * 测试 ExportModule.buildExportPackage / getPackageSheets 的结构契约
 */

function registerPackageTests(testRunner) {

  // 构建一个最小可用的导出包输入
  function makePackageInput() {
    const dm = new DatasetManager();
    const raw = [
      ['部门', '物品名称', '数量', '单价', '金额', '采购日期'],
      ['人事部', '打印纸', 10, 50, 500, '2024-01-15'],
      ['财务部', '计算器', 5, 68, 340, '2024-02-15']
    ];
    const meta = dm.ingestRaw('一月.csv', raw, { batchLabel: '1月批次', batchNote: '首批' });
    dm.updateMapping(meta.fileId, {});
    const records = dm.mergeRecords();

    const stats = new StatisticsModule();
    const statsResult = stats.analyze(dm.createVirtualHandler(records));

    const anomalyReport = new AnomalyChecker().check(dm);
    const comparison = new ComparisonModule().compareByBatch(records);
    const budgetUsage = new ComparisonModule().budgetUsage(records, { '人事部': 1000 });

    return { dataset: dm, statsResult, anomalyReport, comparison, budgetUsage, records };
  }

  // ========================
  // 导出包结构契约
  // ========================

  testRunner.test('buildExportPackage - 应包含全部契约字段', () => {
    const em = new ExportModule();
    const input = makePackageInput();

    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      chartSnapshots: []
    });

    Assert.equal(pkg.packageVersion, '1.0');
    Assert.equal(pkg.platform, 'web');
    Assert.isNotNull(pkg.exportedAt, '应包含导出时间');
    Assert.isArray(pkg.sourceFiles, '应包含来源文件摘要');
    Assert.equal(pkg.sourceFiles.length, 1);
    Assert.equal(pkg.sourceFiles[0].batchNote, '首批');
    Assert.isNotNull(pkg.summary, '应包含汇总结果');
    Assert.equal(pkg.summary.totalAmount, 840);
    Assert.isNotNull(pkg.views.departmentAmount, '应包含部门金额视图');
    Assert.isNotNull(pkg.views.departmentQuantity, '应包含部门数量视图');
    Assert.isNotNull(pkg.views.categoryData, '应包含品类视图');
    Assert.isNotNull(pkg.views.monthlyData, '应包含月度趋势视图');
    Assert.isNotNull(pkg.views.batchComparison, '应包含批次对比视图');
    Assert.isNotNull(pkg.views.budgetUsage, '应包含预算占用视图');
    Assert.isNotNull(pkg.anomalies, '应包含异常检查结果');
    Assert.isArray(pkg.chartSnapshots, '应包含图表快照信息');
    Assert.isNotNull(pkg.plan, '契约要求方案摘要稳定导出：未保存方案时应合成 session 摘要');
    Assert.equal(pkg.plan.source, 'session');
    Assert.equal(pkg.plan.mapping.department, '部门', 'session 摘要应含本次确认的列映射');
  });

  testRunner.test('buildExportPackage - 未保存方案时 session 摘要应含规则与预算', () => {
    const em = new ExportModule();
    const input = makePackageInput();

    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      budgets: { '人事部': 2000 },
      options: { mismatchToleranceRatio: 0.05, mismatchToleranceAbs: 2 },
      chartSnapshots: []
    });

    Assert.equal(pkg.plan.name, '（未保存方案）');
    Assert.equal(pkg.plan.templateFileName, '一月.csv', '模板文件应取第一个已确认文件');
    Assert.equal(pkg.plan.budgets['人事部'], 2000, '应含当前预算');
    Assert.equal(pkg.plan.options.mismatchToleranceRatio, 0.05, '应含异常判定规则');

    // 方案摘要表必须出现在工作表集合中（契约：稳定导出）
    const sheets = em.getPackageSheets(pkg);
    const planSheet = sheets.find(s => s.name === '方案摘要');
    Assert.isNotNull(planSheet, '未保存方案时方案摘要表也应导出');
    const rowLabels = planSheet.data.map(r => r[0]);
    Assert.contains(rowLabels, '列映射 部门');
    Assert.contains(rowLabels, '规则 金额不匹配容忍比例');
    Assert.contains(rowLabels, '规则 金额不匹配容忍绝对值');
    Assert.contains(rowLabels, '预算 人事部');
    Assert.contains(rowLabels, '说明', 'session 摘要应带说明行');
  });

  testRunner.test('buildExportPackage - 有方案时应输出方案摘要', () => {
    const em = new ExportModule();
    const input = makePackageInput();

    const store = new AnalysisPlanStore(`test_pkg_plans_${Date.now()}`);
    const fileMeta = input.dataset.getFileEntry(input.dataset.files[0].meta.fileId).meta;
    const plan = store.createFromFileMeta('测试方案', fileMeta, { '人事部': 1000 });

    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan,
      chartSnapshots: []
    });

    Assert.isNotNull(pkg.plan);
    Assert.equal(pkg.plan.name, '测试方案');
    Assert.equal(pkg.plan.budgets['人事部'], 1000);
    Assert.equal(pkg.plan.mapping.department, '部门');
  });

  // ========================
  // 多工作表结构契约（Excel / VBA 共用命名）
  // ========================

  testRunner.test('getPackageSheets - 应生成约定的工作表集合', () => {
    const em = new ExportModule();
    const input = makePackageInput();
    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      chartSnapshots: [{ chartId: 'c1', title: '图1', type: 'image/png', captured: true, capturedAt: 'now' }]
    });

    const sheets = em.getPackageSheets(pkg);
    const names = sheets.map(s => s.name);

    // 必备工作表
    Assert.contains(names, '汇总统计');
    Assert.contains(names, '部门金额统计');
    Assert.contains(names, '部门数量统计');
    Assert.contains(names, '物品分类统计');
    Assert.contains(names, '月度趋势');
    Assert.contains(names, '批次对比');
    Assert.contains(names, '部门批次矩阵');
    Assert.contains(names, '预算占用');
    Assert.contains(names, '异常记录');
    Assert.contains(names, '来源文件');
    Assert.contains(names, '图表快照');

    // 每个 sheet 必须符合 {name, headers, data} 结构
    for (const sheet of sheets) {
      Assert.isArray(sheet.headers, `${sheet.name} 应有表头`);
      Assert.isArray(sheet.data, `${sheet.name} 应有数据`);
    }
  });

  testRunner.test('getPackageSheets - 来源文件表应包含元信息字段', () => {
    const em = new ExportModule();
    const input = makePackageInput();
    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      chartSnapshots: []
    });

    const sheets = em.getPackageSheets(pkg);
    const sourceSheet = sheets.find(s => s.name === '来源文件');

    Assert.deepEqual(sourceSheet.headers,
      ['文件ID', '文件名', '来源标签', '批次', '期间起', '期间止', '批次备注', '数据版本', '有效记录数', '清理空白行数', '导入时间']);
    Assert.equal(sourceSheet.data.length, 1);
    Assert.equal(sourceSheet.data[0][1], '一月.csv');
    Assert.equal(sourceSheet.data[0][3], '1月批次');
    Assert.equal(sourceSheet.data[0][6], '首批');
  });

  testRunner.test('getPackageSheets - 异常记录表应逐条列出异常', () => {
    const em = new ExportModule();
    const dm = new DatasetManager();
    const raw = [
      ['部门', '物品名称', '数量', '单价', '金额', '采购日期'],
      ['人事部', '打印纸', 10, 50, 9999, '2024-01-15'],  // 金额不匹配
      ['', '签字笔', 5, 12, 60, '2024-01-16']            // 无法归类
    ];
    const meta = dm.ingestRaw('异常.csv', raw);
    dm.updateMapping(meta.fileId, {});
    const records = dm.mergeRecords();
    const stats = new StatisticsModule();
    const statsResult = stats.analyze(dm.createVirtualHandler(records));
    const anomalyReport = new AnomalyChecker().check(dm);

    const pkg = em.buildExportPackage({
      dataset: dm, statsResult, anomalyReport,
      comparison: null, budgetUsage: null, plan: null, chartSnapshots: []
    });

    const sheets = em.getPackageSheets(pkg);
    const anomalySheet = sheets.find(s => s.name === '异常记录');

    Assert.greaterThanOrEqual(anomalySheet.data.length, 2, '应至少有不匹配和无法归类两条');
    const types = anomalySheet.data.map(row => row[0]);
    Assert.contains(types, '数量金额不匹配');
    Assert.contains(types, '无法归类');
  });

  testRunner.test('getPackageSheets - 汇总统计应含导出时间与来源文件数', () => {
    const em = new ExportModule();
    const input = makePackageInput();
    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      chartSnapshots: []
    });

    const sheets = em.getPackageSheets(pkg);
    const summarySheet = sheets.find(s => s.name === '汇总统计');
    const items = summarySheet.data.map(row => row[0]);

    Assert.contains(items, '采购总金额');
    Assert.contains(items, '导出时间');
    Assert.contains(items, '来源文件数');
    Assert.contains(items, '异常记录数');
  });

  testRunner.test('getPackageSheets - 方案摘要应使用中文列映射标签（与VBA对齐）', () => {
    const em = new ExportModule();
    const input = makePackageInput();

    const store = new AnalysisPlanStore(`test_pkg_label_${Date.now()}`);
    const fileMeta = input.dataset.getFileEntry(input.dataset.files[0].meta.fileId).meta;
    const plan = store.createFromFileMeta('标签方案', fileMeta, {});

    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan,
      chartSnapshots: []
    });

    const sheets = em.getPackageSheets(pkg);
    const planSheet = sheets.find(s => s.name === '方案摘要');
    Assert.isNotNull(planSheet, '有方案时应生成方案摘要表');

    const rowLabels = planSheet.data.map(r => r[0]);
    Assert.equal(rowLabels[0], '方案名称');
    Assert.equal(rowLabels[1], '模板文件');
    Assert.equal(rowLabels[2], '更新时间');
    Assert.contains(rowLabels, '列映射 部门', '列映射应使用中文标签');
    Assert.contains(rowLabels, '列映射 物品名称');
    Assert.contains(rowLabels, '列映射 金额');
    Assert.isFalse(rowLabels.some(l => l === '列映射 department'), '不应使用英文key作为行标签');
  });

  // ========================
  // 图表快照
  // ========================

  testRunner.test('collectChartSnapshots - 应记录快照元信息', () => {
    const em = new ExportModule();

    const originalChartManager = window.chartManager;
    window.chartManager = {
      getChartImage: (id) => id === 'ok' ? 'data:image/png;base64,xxx' : null
    };

    const snaps = em.collectChartSnapshots([
      { id: 'ok', title: '有效图' },
      { id: 'missing', title: '未渲染图' }
    ], false);

    Assert.equal(snaps.length, 2);
    Assert.isTrue(snaps[0].captured);
    Assert.isFalse(snaps[1].captured);
    Assert.isUndefined(snaps[0].dataUrl, '不含图片时不应有dataUrl');

    const snapsWithImg = em.collectChartSnapshots([{ id: 'ok', title: '有效图' }], true);
    Assert.isNotNull(snapsWithImg[0].dataUrl, 'JSON包应内嵌图片');

    window.chartManager = originalChartManager;
  });

  // ========================
  // 导出历史
  // ========================

  testRunner.test('exportPackageToExcel - 应记录导出历史', () => {
    const em = new ExportModule();
    const input = makePackageInput();
    const pkg = em.buildExportPackage({
      dataset: input.dataset,
      statsResult: input.statsResult,
      anomalyReport: input.anomalyReport,
      comparison: input.comparison,
      budgetUsage: input.budgetUsage,
      plan: null,
      chartSnapshots: []
    });

    // mock exportMultipleSheets 与 ElMessage
    const originalHandler = window.excelHandler;
    const originalElMessage = window.ElMessage;
    let exportedSheets = null;
    window.excelHandler = {
      exportMultipleSheets: (sheets, filename) => { exportedSheets = sheets; }
    };
    window.ElMessage = { success: () => {}, error: () => {} };

    em.exportPackageToExcel(pkg, '测试包.xlsx');

    Assert.isNotNull(exportedSheets);
    Assert.equal(em.exportHistory.length, 1);
    Assert.equal(em.exportHistory[0].type, 'package-excel');

    window.excelHandler = originalHandler;
    window.ElMessage = originalElMessage;
  });
}

window.registerPackageTests = registerPackageTests;
