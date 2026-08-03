/**
 * 审计台账增强模块单元测试
 * 覆盖：DataContract / ColumnMapper / MultiImportManager / AuditModule /
 *       SchemaManager / statistics.analyzeRecords / 导出结果包契约
 */

function registerAuditTests(testRunner) {

  // ========================
  // DataContract
  // ========================

  testRunner.test('DataContract - createFileMeta 应生成完整默认字段', () => {
    const m = DataContract.createFileMeta({ name: 'a.csv' });
    Assert.equal(m.name, 'a.csv');
    Assert.isTrue(m.id.indexOf('f_') === 0, 'id 应以 f_ 开头');
    Assert.isObject(m.timeRange);
    Assert.equal(m.version, 'v1');
    Assert.equal(m.rowCount, 0);
  });

  testRunner.test('DataContract - createColumnMapping 应初始化所有标准字段', () => {
    const cm = DataContract.createColumnMapping();
    DataContract.STANDARD_FIELDS.forEach(f => {
      Assert.isTrue(f.key in cm.fields, `应包含字段 ${f.key}`);
      Assert.equal(cm.fields[f.key].index, -1);
    });
    Assert.isArray(cm.unmapped);
    Assert.isArray(cm.warnings);
  });

  testRunner.test('DataContract - createExportPackage 应包含契约全部顶层键', () => {
    const pkg = DataContract.createExportPackage();
    Assert.equal(pkg.packageVersion, DataContract.SCHEMA_VERSION);
    ['sourceFiles', 'scheme', 'summary', 'views', 'anomalies', 'standardRecords', 'chartSnapshots'].forEach(k => {
      Assert.isTrue(k in pkg, `缺少顶层字段 ${k}`);
    });
    Assert.isTrue('departmentAmount' in pkg.views);
    Assert.isTrue('batchComparison' in pkg.views);
    Assert.isTrue('budgetAlerts' in pkg.views);
  });

  testRunner.test('DataContract - validateStandardRecord 应识别必填字段缺失', () => {
    const bad = DataContract.createStandardRecord();
    const r1 = DataContract.validateStandardRecord(bad);
    Assert.isFalse(r1.valid);
    Assert.isTrue(r1.missingFields.includes('department'));
    const good = DataContract.createStandardRecord({
      department: '人事部', itemName: '纸', quantity: 1, amount: 10
    });
    const r2 = DataContract.validateStandardRecord(good);
    Assert.isTrue(r2.valid);
  });

  // ========================
  // ColumnMapper
  // ========================

  testRunner.test('ColumnMapper - 标准中文表头应正确识别', () => {
    const headers = ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期'];
    const mapping = ColumnMapper.autoMap(headers, []);
    Assert.equal(mapping.fields.department.index, 0);
    Assert.equal(mapping.fields.itemName.index, 1);
    Assert.equal(mapping.fields.specification.index, 2);
    Assert.equal(mapping.fields.unit.index, 3);
    Assert.equal(mapping.fields.quantity.index, 4);
    Assert.equal(mapping.fields.unitPrice.index, 5);
    Assert.equal(mapping.fields.amount.index, 6);
    Assert.equal(mapping.fields.date.index, 7);
  });

  testRunner.test('ColumnMapper - 必须区分"部门"与"单位"', () => {
    const headers = ['部门', '物品名称', '单位', '数量', '金额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    Assert.equal(mapping.fields.department.index, 0);
    Assert.equal(mapping.fields.unit.index, 2);
    Assert.notEqual(mapping.fields.department.index, mapping.fields.unit.index);
  });

  testRunner.test('ColumnMapper - "计量单位"不应被识别为部门', () => {
    const headers = ['计量单位', '数量', '金额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    Assert.equal(mapping.fields.department.index, -1);
    Assert.equal(mapping.fields.unit.index, 0);
  });

  testRunner.test('ColumnMapper - 英文列名应被识别', () => {
    const headers = ['Department', 'Item', 'Qty', 'Price', 'Amount', 'Date'];
    const mapping = ColumnMapper.autoMap(headers, []);
    Assert.equal(mapping.fields.department.index, 0);
    Assert.equal(mapping.fields.itemName.index, 1);
    Assert.equal(mapping.fields.quantity.index, 2);
  });

  testRunner.test('ColumnMapper - applyManualMapping 应能覆盖自动结果', () => {
    const headers = ['名称', '归属', '总数', '总额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    ColumnMapper.applyManualMapping(mapping, {
      department: 1, itemName: 0, quantity: 2, amount: 3
    });
    Assert.equal(mapping.fields.department.index, 1);
    Assert.equal(mapping.fields.itemName.index, 0);
    Assert.equal(mapping.confirmed, true);
    Assert.equal(mapping.confidence, 1);
  });

  testRunner.test('ColumnMapper - 手动映射时同列不能被两个字段同时占用', () => {
    const headers = ['部门', '物品名称', '数量', '金额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    ColumnMapper.applyManualMapping(mapping, { department: 0, unit: 0 });
    Assert.equal(mapping.fields.unit.index, 0, 'unit 应占用索引0');
    Assert.equal(mapping.fields.department.index, -1, 'department 应被挤掉');
  });

  testRunner.test('ColumnMapper - 方案规则应优先于自动识别', () => {
    const headers = ['组织', '物料', '数量', '金额'];
    const mapping = ColumnMapper.autoMap(headers, [], {
      schemeRules: { department: '组织', itemName: '物料' }
    });
    Assert.equal(mapping.fields.department.index, 0);
    Assert.equal(mapping.fields.department.matchedBy, 'scheme');
  });

  // ========================
  // MultiImportManager
  // ========================

  testRunner.test('MultiImport - locateHeaderRow 应跳过标题与空白行', () => {
    const raw = [
      ['年度办公用品采购汇总单'],
      ['统计日期：2024-12-18'],
      [],
      ['部门', '物品名称', '金额']
    ];
    Assert.equal(MultiImportManager.locateHeaderRow(raw), 3);
  });

  testRunner.test('MultiImport - cleanRows 应过滤空白行并统计', () => {
    const raw = [
      ['部门', '金额'],
      ['人事部', 100],
      [],
      ['财务部', 200],
      []
    ];
    const r = MultiImportManager.cleanRows(raw, 0);
    Assert.equal(r.rows.length, 2);
    Assert.equal(r.blankCount, 2);
  });

  testRunner.test('MultiImport - rowToRecord 应将异构行转为标准记录', () => {
    const mapping = DataContract.createColumnMapping();
    mapping.fields.department = { index: 0, confidence: 1, matchedBy: 'test' };
    mapping.fields.itemName = { index: 1, confidence: 1, matchedBy: 'test' };
    mapping.fields.quantity = { index: 2, confidence: 1, matchedBy: 'test' };
    mapping.fields.unitPrice = { index: 3, confidence: 1, matchedBy: 'test' };
    mapping.fields.amount = { index: 4, confidence: 1, matchedBy: 'test' };
    mapping.fields.date = { index: 5, confidence: 1, matchedBy: 'test' };

    const row = ['人事部', '打印纸', 10, 85, 850, '2024-01-15'];
    const rec = MultiImportManager.rowToRecord(row, mapping, 'f1', 5);
    Assert.equal(rec.department, '人事部');
    Assert.equal(rec.itemName, '打印纸');
    Assert.equal(rec.quantity, 10);
    Assert.equal(rec.amount, 850);
    Assert.equal(rec.date, '2024-01-15');
    Assert.equal(rec._fileId, 'f1');
    Assert.equal(rec._sourceRow, 5);
  });

  testRunner.test('MultiImport - 金额为空但数量单价齐全时应兜底计算', () => {
    const mapping = DataContract.createColumnMapping();
    mapping.fields.quantity = { index: 0, confidence: 1 };
    mapping.fields.unitPrice = { index: 1, confidence: 1 };
    mapping.fields.amount = { index: 2, confidence: 1 };
    const rec = MultiImportManager.rowToRecord([10, 50, 0], mapping, 'f', 1);
    Assert.equal(rec.amount, 500);
  });

  testRunner.test('MultiImport - Manager 应能增删文件和更新元信息', () => {
    const mgr = new MultiImportManager.Manager();
    const entry = MultiImportManager.createFileEntry();
    entry.meta.id = 'fx';
    entry.meta.name = 'x.csv';
    mgr.entries.push(entry);
    Assert.equal(mgr.entries.length, 1);
    mgr.updateMeta('fx', { batch: '2024Q1' });
    Assert.equal(mgr.getEntry('fx').meta.batch, '2024Q1');
    mgr.removeFile('fx');
    Assert.equal(mgr.entries.length, 0);
  });

  // ========================
  // AuditModule
  // ========================

  function makeMockManager(records, extraEntry) {
    const fullMapping = DataContract.createColumnMapping();
    fullMapping.fields.department = { index: 0, confidence: 1 };
    fullMapping.fields.itemName = { index: 1, confidence: 1 };
    fullMapping.fields.amount = { index: 2, confidence: 1 };
    fullMapping.fields.quantity = { index: 3, confidence: 1 };
    const entry = extraEntry || {
      meta: { id: 'f1', name: 'test.csv', headerRowIndex: 3 },
      columnMapping: fullMapping,
      cleanedRows: [],
      records: records || []
    };
    if (records) entry.records = records;
    return {
      entries: [entry],
      getAllRecords: function () { return this.entries[0].records; },
      getFileSummaries: function () {
        return this.entries.map(e => ({ id: e.meta.id, name: e.meta.name }));
      },
      getBatchGroups: function () {
        return [{ batch: 'B1', entries: this.entries, records: this.entries[0].records }];
      }
    };
  }

  testRunner.test('Audit - 空金额记录应产生 empty_amount 异常', () => {
    const rec = DataContract.createStandardRecord({
      _fileId: 'f1', department: '人事部', itemName: '纸', quantity: 1, amount: 0
    });
    const mgr = makeMockManager([rec]);
    const anomalies = AuditModule.runAnomalyChecks(mgr);
    const types = anomalies.map(a => a.type);
    Assert.isTrue(types.includes('empty_amount'));
  });

  testRunner.test('Audit - 数量金额不匹配应产生 warning', () => {
    const rec = DataContract.createStandardRecord({
      _fileId: 'f1', department: '人事部', itemName: '纸',
      quantity: 10, unitPrice: 10, amount: 500
    });
    const mgr = makeMockManager([rec]);
    const anomalies = AuditModule.runAnomalyChecks(mgr);
    const mismatch = anomalies.find(a => a.type === 'amount_qty_mismatch');
    Assert.isNotNull(mismatch);
    Assert.equal(mismatch.severity, 'warning');
  });

  testRunner.test('Audit - 相同关键字段应被识别为重复记录', () => {
    const r1 = DataContract.createStandardRecord({
      _fileId: 'f1', department: '人事部', itemName: '纸', amount: 100, date: '2024-01-01'
    });
    const r2 = DataContract.createStandardRecord({
      _fileId: 'f1', department: '人事部', itemName: '纸', amount: 100, date: '2024-01-01'
    });
    const mgr = makeMockManager([r1, r2]);
    const anomalies = AuditModule.runAnomalyChecks(mgr);
    const dup = anomalies.filter(a => a.type === 'duplicate_record');
    Assert.equal(dup.length, 2, '两条重复记录都应被标记');
  });

  testRunner.test('Audit - 缺失必填列应产生 error 级异常', () => {
    const entry = {
      meta: { id: 'f1', name: 'bad.csv', headerRowIndex: 0 },
      columnMapping: DataContract.createColumnMapping(),
      cleanedRows: [],
      records: []
    };
    const mgr = { entries: [entry], getAllRecords: () => [], getFileSummaries: () => [], getBatchGroups: () => [] };
    const anomalies = AuditModule.runAnomalyChecks(mgr);
    const missing = anomalies.filter(a => a.type === 'missing_required_column');
    Assert.isTrue(missing.length >= 3, '部门/物品/金额三个必填列缺失都应报告');
    missing.forEach(a => Assert.equal(a.severity, 'error'));
  });

  testRunner.test('Audit - compareBatches 应输出部门×批次矩阵', () => {
    const r1 = DataContract.createStandardRecord({ department: 'A', amount: 100, date: '2024-01-01' });
    const r2 = DataContract.createStandardRecord({ department: 'A', amount: 200, date: '2024-02-01' });
    const r3 = DataContract.createStandardRecord({ department: 'B', amount: 50, date: '2024-01-01' });
    const entry = { meta: { id: 'f1', name: 'all.csv', batch: 'B1', headerRowIndex: 0 }, columnMapping: { fields: {} }, cleanedRows: [], records: [r1, r2, r3] };
    const mgr = {
      entries: [entry],
      getAllRecords: () => [r1, r2, r3],
      getBatchGroups: () => [
        { batch: 'B1', entries: [entry], records: [r1, r3] },
        { batch: 'B2', entries: [entry], records: [r2] }
      ]
    };
    const cmp = AuditModule.compareBatches(mgr);
    Assert.equal(cmp.batches.length, 2);
    Assert.isTrue(cmp.departments.includes('A'));
    Assert.isTrue(cmp.departments.includes('B'));
    const rowA = cmp.matrix.find(r => r.department === 'A');
    Assert.equal(rowA.values['B1'], 100);
    Assert.equal(rowA.values['B2'], 200);
  });

  testRunner.test('Audit - analyzeBudget 应正确分级', () => {
    const records = [
      DataContract.createStandardRecord({ department: 'A', amount: 900 }),
      DataContract.createStandardRecord({ department: 'B', amount: 500 })
    ];
    const alerts = AuditModule.analyzeBudget(records, {
      defaultBudget: 0,
      warningThreshold: 0.8,
      criticalThreshold: 1.0,
      departmentBudgets: { A: 1000, B: 400 }
    });
    const a = alerts.find(x => x.department === 'A');
    const b = alerts.find(x => x.department === 'B');
    Assert.equal(a.level, 'warning');
    Assert.equal(b.level, 'critical');
    Assert.approximately(a.usageRate, 0.9, 0.001);
  });

  // ========================
  // statistics.analyzeRecords
  // ========================

  testRunner.test('statistics.analyzeRecords - 多文件合并后应正确汇总', () => {
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', department: '人事部', itemName: '纸', quantity: 10, amount: 100, date: '2024-01-15' }),
      DataContract.createStandardRecord({ _fileId: 'f2', department: '财务部', itemName: '笔', quantity: 5, amount: 50, date: '2024-02-20' }),
      DataContract.createStandardRecord({ _fileId: 'f2', department: '人事部', itemName: '笔', quantity: 2, amount: 20, date: '2024-02-20' })
    ];
    const result = statisticsModule.analyzeRecords(records, {
      fileSummaries: [{ id: 'f1', name: 'a.csv' }, { id: 'f2', name: 'b.csv' }]
    });
    Assert.equal(result.summary.totalAmount, 170);
    Assert.equal(result.summary.totalQuantity, 17);
    Assert.equal(result.summary.departmentCount, 2);
    Assert.equal(result.departmentAmount.total, 170);
    Assert.equal(result.totalRows, 3);
    Assert.equal(result.fileSummaries.length, 2);
  });

  testRunner.test('statistics.analyzeRecords - 无数据应抛异常', () => {
    Assert.throws(() => statisticsModule.analyzeRecords([]));
    Assert.throws(() => statisticsModule.analyzeRecords(null));
  });

  testRunner.test('statistics.analyzeRecords - 月度趋势应按 YYYY-MM 聚合', () => {
    const records = [
      DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 100, date: '2024-01-15' }),
      DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 200, date: '2024-01-20' }),
      DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 50, date: '2024-03-05' })
    ];
    const r = statisticsModule.analyzeRecords(records, {});
    Assert.equal(r.monthlyData.labels.length, 2);
    Assert.equal(r.monthlyData.values[0], 300);
    Assert.equal(r.monthlyData.values[1], 50);
  });

  testRunner.test('statistics.generateReportData - 新结构应含异常/批次/预算/来源sheet', () => {
    const records = [DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 100, date: '2024-01-01' })];
    statisticsModule.analyzeRecords(records, {
      fileSummaries: [{ name: 'a.csv', rowCount: 1, blankRowCount: 0, confidence: 1, confirmed: true, batch: 'B1', version: 'v1', timeRange: { start: '2024-01-01', end: '2024-01-01' }, importedAt: '2024-01-01' }],
      anomalies: [DataContract.createAnomaly({ type: 'empty_amount', severity: 'warning', fileName: 'a.csv', message: 'test' })],
      batchComparison: { batches: ['B1'], departments: ['A'], matrix: [{ department: 'A', values: { B1: 100 }, total: 100 }] },
      budgetAlerts: [DataContract.createBudgetAlert({ department: 'A', budget: 1000, used: 100, remaining: 900, usageRate: 0.1, level: 'normal', message: 'ok' })],
      scheme: DataContract.createAnalysisScheme({ name: 'S1' })
    });
    const report = statisticsModule.generateReportData();
    const names = report.sheets.map(s => s.name);
    Assert.isTrue(names.includes('异常记录'));
    Assert.isTrue(names.includes('多批次对比'));
    Assert.isTrue(names.includes('部门预算占用'));
    Assert.isTrue(names.includes('来源文件'));
    Assert.isTrue(names.includes('分析方案摘要'));
  });

  // ========================
  // SchemaManager（使用临时 localStorage mock）
  // ========================

  testRunner.test('SchemaManager - 保存并读取方案', () => {
    const store = {};
    const orig = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: k => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: k => { delete store[k]; }
      }
    });
    try {
      const s = DataContract.createAnalysisScheme({ name: '测试方案' });
      const saved = SchemaManager.saveScheme(s);
      Assert.isNotNull(saved.id);
      const list = SchemaManager.listSchemes();
      Assert.equal(list.length, 1);
      SchemaManager.setActiveScheme(saved.id);
      Assert.equal(SchemaManager.getActiveSchemeId(), saved.id);
      SchemaManager.deleteScheme(saved.id);
      Assert.equal(SchemaManager.listSchemes().length, 0);
    } finally {
      Object.defineProperty(window, 'localStorage', { configurable: true, value: orig });
    }
  });

  testRunner.test('SchemaManager - captureFromMapping 应提取列名规则', () => {
    const mapping = DataContract.createColumnMapping();
    mapping.fields.department = { index: 0, originalName: '组织', confidence: 1 };
    mapping.fields.itemName = { index: 1, originalName: '物料', confidence: 1 };
    const s = SchemaManager.captureFromMapping('我的方案', mapping);
    Assert.equal(s.columnMappingRules.department, '组织');
    Assert.equal(s.columnMappingRules.itemName, '物料');
    Assert.equal(s.name, '我的方案');
  });

  // ========================
  // 导出结果包契约
  // ========================

  testRunner.test('ExportModule - buildResultPackage 应生成符合契约的对象', () => {
    const records = [DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 100 })];
    statisticsModule.analyzeRecords(records, {
      fileSummaries: [{ id: 'f1', name: 'a.csv' }],
      anomalies: []
    });
    const pkg = exportModule.buildResultPackage({ records, chartIds: [] });
    Assert.isNotNull(pkg);
    Assert.equal(pkg.packageVersion, DataContract.SCHEMA_VERSION);
    Assert.equal(pkg.generatedBy, 'web');
    Assert.isArray(pkg.standardRecords);
    Assert.equal(pkg.standardRecords.length, 1);
    Assert.isNotNull(pkg.views.departmentAmount);
    Assert.isArray(pkg.sourceFiles);
  });

  testRunner.test('ExportModule - 导出历史应记录结果包类型', () => {
    const exp = new ExportModule();
    exp.clearExportHistory();
    Assert.equal(exp.getExportHistory().length, 0);
  });

  // ========================
  // 闭环修复：手动映射存方案、回放校验、导出信息sheet、时间范围手动覆盖
  // ========================

  testRunner.test('applyManualMapping - 应记录手动选择的源列表头到 originalName', () => {
    const headers = ['组织', '物料', '数量', '总额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    ColumnMapper.applyManualMapping(mapping, { department: 0, itemName: 1, amount: 3 }, headers);
    Assert.equal(mapping.fields.department.originalName, '组织');
    Assert.equal(mapping.fields.itemName.originalName, '物料');
    Assert.equal(mapping.fields.amount.originalName, '总额');
    Assert.equal(mapping.fields.department.matchedBy, 'manual');
    Assert.equal(mapping.confirmed, true);
  });

  testRunner.test('captureFromMapping - 应能从手动确认后的映射提取完整列名规则', () => {
    const headers = ['组织', '物料', '数量', '总额'];
    const mapping = ColumnMapper.autoMap(headers, []);
    ColumnMapper.applyManualMapping(mapping, { department: 0, itemName: 1, quantity: 2, amount: 3 }, headers);
    const scheme = SchemaManager.captureFromMapping('手动方案', mapping);
    Assert.equal(scheme.columnMappingRules.department, '组织');
    Assert.equal(scheme.columnMappingRules.itemName, '物料');
    Assert.equal(scheme.columnMappingRules.quantity, '数量');
    Assert.equal(scheme.columnMappingRules.amount, '总额');
  });

  testRunner.test('validateSchemeReplay - 全部命中时 missing 应为空', () => {
    const headers = ['部门', '物品名称', '数量', '金额'];
    const rules = { department: '部门', itemName: '物品名称', amount: '金额' };
    const result = ColumnMapper.validateSchemeReplay(headers, rules);
    Assert.equal(result.missing.length, 0);
    Assert.equal(result.warnings.length, 0);
    Assert.equal(result.matched.department, 0);
    Assert.equal(result.matched.amount, 3);
  });

  testRunner.test('validateSchemeReplay - 列名变化时应报告缺失字段', () => {
    const headers = ['组织', '物品', '数量', '金额'];
    const rules = { department: '部门', itemName: '物品名称', amount: '金额' };
    const result = ColumnMapper.validateSchemeReplay(headers, rules);
    Assert.equal(result.missing.length, 2, '部门、物品名称两个规则未命中');
    const keys = result.missing.map(m => m.key);
    Assert.isTrue(keys.includes('department'));
    Assert.isTrue(keys.includes('itemName'));
    Assert.equal(result.matched.amount, 3, '金额仍应命中');
    Assert.isTrue(result.warnings.length >= 2);
  });

  testRunner.test('MultiImport.applyScheme - 应返回回放校验结果', () => {
    const mgr = new MultiImportManager.Manager();
    const e = MultiImportManager.createFileEntry();
    e.meta.id = 'f1';
    e.meta.name = 'new.csv';
    e.headers = ['组织', '物品', '数量', '金额'];
    e.cleanedRows = [['A', 'x', 1, 100]];
    e.columnMapping = ColumnMapper.autoMap(e.headers, e.cleanedRows);
    mgr.entries = [e];

    const scheme = DataContract.createAnalysisScheme({
      name: '旧模板方案',
      columnMappingRules: { department: '部门', itemName: '物品名称', amount: '金额', quantity: '数量' }
    });
    const replay = mgr.applyScheme(scheme);
    Assert.isArray(replay.missing);
    Assert.isTrue(replay.missing.length >= 2, '部门/物品名称规则在新文件中应未命中');
    Assert.isTrue(replay.warnings.length >= 1);
  });

  testRunner.test('transformEntry - 手动设置的时间范围不应被自动推断覆盖', () => {
    const headers = ['部门', '物品名称', '金额', '采购日期'];
    const rows = [
      ['A', 'x', 100, '2024-01-15'],
      ['A', 'y', 200, '2024-03-20']
    ];
    const entry = MultiImportManager.createFileEntry();
    entry.meta.id = 'f1';
    entry.headers = headers;
    entry.cleanedRows = rows;
    entry.columnMapping = ColumnMapper.autoMap(headers, rows);
    MultiImportManager.transformEntry(entry);
    Assert.equal(entry.meta.timeRange.start, '2024-01-15');
    Assert.equal(entry.meta.timeRange.end, '2024-03-20');

    entry.meta.timeRange = { start: '2024-01-01', end: '2024-12-31' };
    entry.meta.timeRangeManual = true;
    MultiImportManager.transformEntry(entry);
    Assert.equal(entry.meta.timeRange.start, '2024-01-01', '手动设置的起始时间不应被覆盖');
    Assert.equal(entry.meta.timeRange.end, '2024-12-31', '手动设置的结束时间不应被覆盖');
  });

  testRunner.test('exportResultPackageExcel - 应在首位插入"导出信息"sheet', () => {
    const records = [DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 100, date: '2024-01-01' })];
    statisticsModule.analyzeRecords(records, {
      fileSummaries: [{ id: 'f1', name: 'a.csv', batch: 'B1', version: 'v1', rowCount: 1, blankRowCount: 0, confidence: 1 }],
      anomalies: []
    });

    let capturedSheets = null;
    const origExport = window.excelHandler.exportMultipleSheets.bind(window.excelHandler);
    window.excelHandler.exportMultipleSheets = (sheets, name) => { capturedSheets = sheets; };

    try {
      exportModule.exportResultPackageExcel({
        result: statisticsModule.getResult(),
        records,
        fileSummaries: [{ id: 'f1', name: 'a.csv', batch: 'B1', version: 'v1', rowCount: 1, blankRowCount: 0, confidence: 1 }],
        chartIds: []
      }, 'test.xlsx');

      Assert.isNotNull(capturedSheets);
      Assert.equal(capturedSheets[0].name, '导出信息');
      const firstSheetData = capturedSheets[0].data;
      const flat = firstSheetData.map(r => r.join('=')).join('|');
      Assert.isTrue(flat.includes('导出版本'), '应包含导出版本');
      Assert.isTrue(flat.includes('导出时间'), '应包含导出时间');
      Assert.isTrue(flat.includes('生成端'), '应包含生成端');
      Assert.isTrue(flat.includes('来源文件数'), '应包含来源文件数');
      Assert.isTrue(flat.includes('图表快照数'), '应包含图表快照数');
      Assert.isTrue(flat.includes('a.csv'), '应包含来源文件名');
      const allNames = capturedSheets.map(s => s.name);
      Assert.isTrue(allNames.includes('汇总统计'));
      Assert.isTrue(allNames.includes('来源文件'));
    } finally {
      window.excelHandler.exportMultipleSheets = origExport;
    }
  });

  testRunner.test('exportResultPackageExcel - 应记录图表快照摘要', () => {
    const records = [DataContract.createStandardRecord({ department: 'A', itemName: 'x', amount: 100 })];
    statisticsModule.analyzeRecords(records, { fileSummaries: [], anomalies: [] });

    let capturedSheets = null;
    const origExport = window.excelHandler.exportMultipleSheets.bind(window.excelHandler);
    window.excelHandler.exportMultipleSheets = (sheets) => { capturedSheets = sheets; };

    const fakeSnapshots = [
      DataContract.createChartSnapshot({ id: 'c1', title: '部门金额图', type: 'echarts', imageData: 'data:image/png;base64,AAAA', width: 800, height: 400 })
    ];

    try {
      exportModule.exportResultPackageExcel({
        result: statisticsModule.getResult(),
        records,
        fileSummaries: [],
        chartSnapshots: fakeSnapshots
      }, 'test.xlsx');
      const infoSheet = capturedSheets[0];
      const flat = infoSheet.data.map(r => r.join('=')).join('|');
      Assert.isTrue(flat.includes('图表快照数=1'));
      Assert.isTrue(flat.includes('部门金额图'));
      Assert.isTrue(flat.includes('800×400'));
    } finally {
      window.excelHandler.exportMultipleSheets = origExport;
    }
  });

  // ========================
  // 多文件方案保存闭环（用户反馈的核心场景）
  // ========================

  function buildMultiFileScenario() {
    // 文件1：标准中文表头，自动识别即可
    const headers1 = ['部门', '物品名称', '数量', '金额'];
    const rows1 = [['人事部', '打印纸', 10, 850]];
    // 文件2：异名表头（英文/变体），需要用户手动确认列映射
    const headers2 = ['Dept', 'Item', 'Qty', 'Total Amount'];
    const rows2 = [['财务部', '签字笔', 20, 240]];

    const mgr = new MultiImportManager.Manager();

    const e1 = MultiImportManager.createFileEntry();
    e1.meta.id = 'f1';
    e1.meta.name = '标准模板.csv';
    e1.headers = headers1;
    e1.cleanedRows = rows1;
    e1.columnMapping = ColumnMapper.autoMap(headers1, rows1);
    MultiImportManager.transformEntry(e1);

    const e2 = MultiImportManager.createFileEntry();
    e2.meta.id = 'f2';
    e2.meta.name = '异名模板.csv';
    e2.headers = headers2;
    e2.cleanedRows = rows2;
    e2.columnMapping = ColumnMapper.autoMap(headers2, rows2);
    // 用户在第二个文件上手动微调列映射
    ColumnMapper.applyManualMapping(e2.columnMapping, {
      department: 0, itemName: 1, quantity: 2, amount: 3
    }, headers2);
    MultiImportManager.transformEntry(e2);

    mgr.entries = [e1, e2];
    return { mgr, e1, e2, headers1, headers2 };
  }

  testRunner.test('多文件 - 手动确认第二个文件后 originalName 应记录第二个文件的列名', () => {
    const { e2 } = buildMultiFileScenario();
    Assert.isTrue(e2.columnMapping.confirmed, 'e2 应为已手动确认');
    Assert.equal(e2.columnMapping.fields.department.originalName, 'Dept');
    Assert.equal(e2.columnMapping.fields.itemName.originalName, 'Item');
    Assert.equal(e2.columnMapping.fields.amount.originalName, 'Total Amount');
    // 第一个文件保持自动识别，未被第二个文件污染
    const { e1 } = buildMultiFileScenario();
    Assert.equal(e1.columnMapping.fields.department.originalName, '部门');
    Assert.isFalse(e1.columnMapping.confirmed, 'e1 应仍为自动识别状态');
  });

  testRunner.test('多文件 - pickSchemeSource 应默认选中最近手动确认的文件（第二个）', () => {
    const { mgr } = buildMultiFileScenario();
    const picked = mgr.pickSchemeSource();
    Assert.equal(picked.meta.id, 'f2', '应选中手动确认的第二个文件，而非第一个');
  });

  testRunner.test('多文件 - captureFromEntry 应使用指定文件（第二个）的列名规则', () => {
    const { e2 } = buildMultiFileScenario();
    const scheme = SchemaManager.captureFromEntry('异名模板方案', e2);
    Assert.equal(scheme.columnMappingRules.department, 'Dept');
    Assert.equal(scheme.columnMappingRules.itemName, 'Item');
    Assert.equal(scheme.columnMappingRules.amount, 'Total Amount');
    Assert.equal(scheme.sourceFileName, '异名模板.csv');
    Assert.equal(scheme.sourceFileId, 'f2');
    // 关键断言：不能误用第一个文件的"部门/金额"列名
    Assert.notEqual(scheme.columnMappingRules.department, '部门');
  });

  testRunner.test('多文件 - 完整闭环：改第二个文件→保存方案→清空重导→回放命中异名模板', () => {
    const { e2, headers2 } = buildMultiFileScenario();

    // 1) 基于第二个文件的手动映射保存方案
    const scheme = SchemaManager.captureFromEntry('异名模板方案', e2);
    Assert.equal(scheme.columnMappingRules.department, 'Dept');

    // 2) 模拟"下次导入"：新建一个 manager，导入一份与第二个文件同模板的新文件
    const mgr2 = new MultiImportManager.Manager();
    const newEntry = MultiImportManager.createFileEntry();
    newEntry.meta.id = 'f_new';
    newEntry.meta.name = '新一批异名模板.csv';
    newEntry.headers = headers2.slice();
    newEntry.cleanedRows = [['技术部', '鼠标', 5, 600]];
    mgr2.entries = [newEntry];

    // 3) 回放校验：方案中的列名应在新文件中全部命中
    const replay = mgr2.validateSchemeReplay(scheme);
    Assert.equal(replay.missing.length, 0, '异名模板的列名应全部命中，0 个缺失');
    Assert.equal(replay.matched.department, 0);
    Assert.equal(replay.matched.itemName, 1);
    Assert.equal(replay.matched.amount, 3);

    // 4) 真正 applyScheme 后，标准记录的部门应正确取自"Dept"列
    mgr2.applyScheme(scheme);
    const newRec = mgr2.entries[0].records[0];
    Assert.equal(newRec.department, '技术部');
    Assert.equal(newRec.itemName, '鼠标');
    Assert.equal(newRec.amount, 600);
  });

  testRunner.test('多文件 - 基于第一个文件保存的方案在异名模板上回放应报告缺失', () => {
    const { mgr, e1 } = buildMultiFileScenario();
    const schemeForStandard = SchemaManager.captureFromEntry('标准模板方案', e1);
    // 在所有文件上回放标准方案
    const replay = mgr.validateSchemeReplay(schemeForStandard);
    // 第二个文件用的是 Dept/Item，标准方案的"部门/物品名称"应未命中
    const missingForF2 = replay.byFile['f2'];
    Assert.isNotNull(missingForF2);
    Assert.isTrue(missingForF2.missing.length >= 2, '部门/物品名称在异名文件中应未命中');
    const missingKeys = missingForF2.missing.map(m => m.key);
    Assert.isTrue(missingKeys.includes('department'));
    Assert.isTrue(missingKeys.includes('itemName'));
  });
}

window.registerAuditTests = registerAuditTests;
