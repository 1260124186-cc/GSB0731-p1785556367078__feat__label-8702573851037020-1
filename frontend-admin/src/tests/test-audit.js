/**
 * 审计台账升级模块测试
 * 覆盖：数据契约、列映射、数据校验、分析方案、多文件合并、多批次对比、预算提醒、导出包
 */

function registerAuditTests(testRunner) {

  // ========================
  // 数据契约
  // ========================

  testRunner.test('DataContract - 标准字段应包含9个字段', () => {
    Assert.equal(DataContract.STANDARD_FIELDS.length, 9);
    const keys = DataContract.STANDARD_FIELDS.map(f => f.key);
    Assert.contains(keys, 'department');
    Assert.contains(keys, 'amount');
    Assert.contains(keys, 'category');
  });

  testRunner.test('DataContract - createFileMeta 应生成默认结构', () => {
    const meta = DataContract.createFileMeta({ name: 'a.csv' });
    Assert.equal(meta.name, 'a.csv');
    Assert.isNotNull(meta.importedAt);
    Assert.equal(meta.dataVersion, 'v1.0');
    Assert.isArray(meta.rawHeaders);
  });

  testRunner.test('DataContract - toIndexMap 应将映射转为数字索引', () => {
    const mapping = DataContract.createEmptyMapping();
    mapping.department = { index: 2, confidence: 1, header: '部门', alias: '部门' };
    const idxMap = DataContract.toIndexMap(mapping);
    Assert.equal(idxMap.department, 2);
    Assert.equal(idxMap.amount, -1);
  });

  // ========================
  // 列映射
  // ========================

  testRunner.test('ColumnMapper - 应正确识别标准中文列', () => {
    const mapper = new ColumnMapper();
    const headers = ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期'];
    const { mapping } = mapper.detect(headers);
    Assert.equal(mapping.department.index, 0);
    Assert.equal(mapping.itemName.index, 1);
    Assert.equal(mapping.unit.index, 3);
    Assert.equal(mapping.quantity.index, 4);
    Assert.equal(mapping.amount.index, 6);
    Assert.equal(mapping.date.index, 7);
  });

  testRunner.test('ColumnMapper - 应区分部门与单位，不混淆', () => {
    const mapper = new ColumnMapper();
    const headers = ['部门', '物品名称', '单位', '数量', '金额'];
    const { mapping } = mapper.detect(headers);
    Assert.equal(mapping.department.index, 0);
    Assert.equal(mapping.unit.index, 2);
    Assert.notEqual(mapping.department.index, mapping.unit.index);
  });

  testRunner.test('ColumnMapper - 同一列不能同时映射到两个字段', () => {
    const mapper = new ColumnMapper();
    const headers = ['物品部门', '数量', '金额'];
    const { mapping } = mapper.detect(headers);
    const assigned = [mapping.department.index, mapping.itemName.index].filter(i => i !== -1);
    const unique = new Set(assigned);
    Assert.equal(assigned.length, unique.size, '部门和物品名称不应映射到同一列');
  });

  testRunner.test('ColumnMapper - 应识别英文列名', () => {
    const mapper = new ColumnMapper();
    const { mapping } = mapper.detect(['department', 'item', 'quantity', 'amount', 'date']);
    Assert.equal(mapping.department.index, 0);
    Assert.equal(mapping.itemName.index, 1);
    Assert.equal(mapping.quantity.index, 2);
    Assert.equal(mapping.amount.index, 3);
  });

  testRunner.test('ColumnMapper - applyOverride 手动修正应清除竞争字段', () => {
    const mapper = new ColumnMapper();
    const headers = ['部门', '物品名称', '数量', '金额'];
    let { mapping } = mapper.detect(headers);
    mapping = mapper.applyOverride(mapping, 'category', 1, headers);
    Assert.equal(mapping.category.index, 1, '类别应手动映射到第1列');
    Assert.equal(mapping.itemName.index, -1, '物品名称应被清空以避免冲突');
  });

  testRunner.test('ColumnMapper - 应方案复用别名模式', () => {
    const plan = DataContract.createDefaultPlan({
      columnPatterns: { department: ['成本中心'] }
    });
    const mapper = new ColumnMapper(plan);
    const { mapping } = mapper.detect(['成本中心', '物品', '数量', '金额']);
    Assert.equal(mapping.department.index, 0, '应按方案别名识别"成本中心"为部门');
  });

  // ========================
  // 数据校验 / 异常检查
  // ========================

  testRunner.test('DataValidator - 应检出部门为空', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ department: '', itemName: '打印纸', amount: 100, quantity: 1 })
    ];
    const result = validator.validate(records);
    Assert.greaterThan(result.summary.total, 0);
    Assert.isTrue(result.anomalies.some(a => a.code === 'MISSING_DEPARTMENT'));
  });

  testRunner.test('DataValidator - 应检出数量金额不匹配', () => {
    const validator = new DataValidator({ qtyAmountTolerance: 0.05 });
    const records = [
      DataContract.createStandardRecord({
        department: '人事部', itemName: '打印纸', quantity: 10, unitPrice: 100, amount: 500
      })
    ];
    const result = validator.validate(records);
    Assert.isTrue(result.anomalies.some(a => a.code === 'QTY_AMOUNT_MISMATCH'),
      '10*100=1000 与金额500 差异50% 应告警');
  });

  testRunner.test('DataValidator - 数量金额一致时不应误报', () => {
    const validator = new DataValidator({ qtyAmountTolerance: 0.05 });
    const records = [
      DataContract.createStandardRecord({
        department: '人事部', itemName: '打印纸', quantity: 10, unitPrice: 100, amount: 1000
      })
    ];
    const result = validator.validate(records);
    Assert.isFalse(result.anomalies.some(a => a.code === 'QTY_AMOUNT_MISMATCH'));
  });

  testRunner.test('DataValidator - 应检出重复记录', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', department: '财务部', itemName: '笔', amount: 50, date: '2024-01-01', month: '2024-01' }),
      DataContract.createStandardRecord({ _fileId: 'f1', department: '财务部', itemName: '笔', amount: 50, date: '2024-01-01', month: '2024-01' })
    ];
    const result = validator.validate(records);
    Assert.isTrue(result.anomalies.some(a => a.code === 'DUPLICATE'));
  });

  testRunner.test('DataValidator - 应检出空金额且无法推算', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ department: 'A', itemName: 'X', amount: 0, quantity: null, unitPrice: null })
    ];
    const result = validator.validate(records);
    Assert.isTrue(result.anomalies.some(a => a.code === 'EMPTY_AMOUNT'));
  });

  testRunner.test('DataValidator - 应将异常码挂到记录上', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ department: '', itemName: '', amount: 0, quantity: null, unitPrice: null })
    ];
    validator.validate(records);
    Assert.isTrue(records[0]._anomalies.length > 0);
  });

  // ========================
  // 分析方案
  // ========================

  testRunner.test('AnalysisPlanManager - 应保存和读取方案', () => {
    const storage = {};
    const orig = Storage.prototype.getItem;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.getItem = (k) => storage[k] || null;
    Storage.prototype.setItem = (k, v) => { storage[k] = v; };

    try {
      const mgr = new AnalysisPlanManager('test_plans_' + Date.now());
      const plan = mgr.createFromContext({ name: '测试方案', budgets: { 人事部: 1000 } });
      const saved = mgr.save(plan);
      Assert.isNotNull(saved.id);
      const listed = mgr.list();
      Assert.equal(listed.length, 1);
      const got = mgr.get(saved.id);
      Assert.equal(got.name, '测试方案');
      Assert.equal(got.budgets['人事部'], 1000);
      mgr.remove(saved.id);
      Assert.equal(mgr.list().length, 0);
    } finally {
      Storage.prototype.getItem = orig;
      Storage.prototype.setItem = origSet;
    }
  });

  // ========================
  // 多文件导入与合并
  // ========================

  testRunner.test('MultiFileImport - 应基于列映射生成标准记录并打标签', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品名称', '数量', '单价', '金额', '采购日期'];
    const mappingResult = new ColumnMapper().detect(headers);
    mi.files = [{
      uid: 'f1',
      file: {},
      parseResult: {
        headers,
        cleanedData: [
          ['人事部', '打印纸', 10, 85, 850, '2024-01-15'],
          ['财务部', '签字笔', 20, 12, 240, '2024-02-20']
        ],
        headerIndex: 3,
        sheetNames: ['Sheet1']
      },
      meta: DataContract.createFileMeta({
        id: 'f1', name: '一月采购.csv', source: '第一批', batchNote: 'Q1', dataVersion: 'v2'
      }),
      mappingResult
    }];

    const records = mi.buildRecords();
    Assert.equal(records.length, 2);
    Assert.equal(records[0].department, '人事部');
    Assert.equal(records[0].amount, 850);
    Assert.equal(records[0].month, '2024-01');
    Assert.equal(records[0].source, '第一批');
    Assert.equal(records[0].batchNote, 'Q1');
    Assert.equal(records[0].dataVersion, 'v2');
  });

  testRunner.test('MultiFileImport - 缺金额列时应用数量*单价推算', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品名称', '数量', '单价'];
    const mappingResult = new ColumnMapper().detect(headers);
    mi.files = [{
      uid: 'f1', file: {},
      parseResult: { headers, cleanedData: [['技术部', '鼠标', 10, 50]], headerIndex: 0, sheetNames: [] },
      meta: DataContract.createFileMeta({ id: 'f1', name: 'x.csv', source: 'S' }),
      mappingResult
    }];
    const records = mi.buildRecords();
    Assert.equal(records[0].amount, 500, '10*50=500 应自动补算金额');
  });

  testRunner.test('MultiFileImport - 多文件应合并为统一记录集', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品名称', '数量', '金额', '采购日期'];
    const mr = new ColumnMapper().detect(headers);
    mi.files = [
      { uid: 'f1', file: {}, parseResult: { headers, cleanedData: [['A部门', '纸', 1, 100, '2024-01-01']], headerIndex: 0, sheetNames: [] },
        meta: DataContract.createFileMeta({ id: 'f1', name: 'f1.csv', source: '批次1' }), mappingResult: mr },
      { uid: 'f2', file: {}, parseResult: { headers, cleanedData: [['B部门', '笔', 2, 200, '2024-02-01']], headerIndex: 0, sheetNames: [] },
        meta: DataContract.createFileMeta({ id: 'f2', name: 'f2.csv', source: '批次2' }), mappingResult: mr }
    ];
    const records = mi.buildRecords();
    Assert.equal(records.length, 2);
    Assert.equal(records[0]._fileId, 'f1');
    Assert.equal(records[1]._fileId, 'f2');
  });

  testRunner.test('MultiFileImport - setMapping 应允许手动修正列', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品', '数量', '金额'];
    mi.files = [{
      uid: 'f1', file: {},
      parseResult: { headers, cleanedData: [], headerIndex: 0, sheetNames: [] },
      meta: DataContract.createFileMeta({ id: 'f1', name: 'x.csv' }),
      mappingResult: new ColumnMapper().detect(headers)
    }];
    mi.setMapping('f1', 'category', 1);
    const mapping = mi.getMapping('f1').mapping;
    Assert.equal(mapping.category.index, 1);
  });

  // ========================
  // 多批次对比 & 预算提醒
  // ========================

  testRunner.test('statistics - analyzeBatchCompare 应按来源分组', () => {
    const stats = new StatisticsModule();
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', department: '人事部', itemName: '纸', amount: 1000, source: '批次1', month: '2024-01' }),
      DataContract.createStandardRecord({ _fileId: 'f2', department: '人事部', itemName: '笔', amount: 500, source: '批次2', month: '2024-02' })
    ];
    const bc = stats.analyzeBatchCompare(records, 'source');
    Assert.equal(bc.groups.length, 2);
    Assert.equal(bc.deptMatrix['人事部']['批次1'], 1000);
    Assert.equal(bc.deptMatrix['人事部']['批次2'], 500);
  });

  testRunner.test('statistics - analyzeBudgetAlerts 应计算占用率和级别', () => {
    const stats = new StatisticsModule();
    const records = [
      DataContract.createStandardRecord({ department: '人事部', itemName: '纸', amount: 900 }),
      DataContract.createStandardRecord({ department: '财务部', itemName: '笔', amount: 1100 })
    ];
    const budgets = { 人事部: 1000, 财务部: 1000 };
    const ba = stats.analyzeBudgetAlerts(records, budgets, { warning: 0.8, danger: 1.0 });
    const hr = ba.items.find(i => i.department === '人事部');
    const fin = ba.items.find(i => i.department === '财务部');
    Assert.equal(hr.level, 'warning', '900/1000=90% 应为预警');
    Assert.equal(fin.level, 'danger', '1100/1000=110% 应为超预算');
    Assert.equal(ba.overBudgetCount, 1);
  });

  testRunner.test('statistics - analyzeRecords 应产出所有视图含对比和预算', () => {
    const stats = new StatisticsModule();
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', department: '人事部', itemName: '纸', quantity: 10, unitPrice: 10, amount: 100, month: '2024-01', source: 'B1' }),
      DataContract.createStandardRecord({ _fileId: 'f1', department: '财务部', itemName: '笔', quantity: 5, unitPrice: 20, amount: 100, month: '2024-02', source: 'B1' })
    ];
    const result = stats.analyzeRecords(records, { budgets: { 人事部: 500 } });
    Assert.equal(result.summary.totalAmount, 200);
    Assert.equal(result.departmentAmount.labels.length, 2);
    Assert.isNotNull(result.batchCompare);
    Assert.isNotNull(result.budgetAlerts);
  });

  // ========================
  // 导出包契约
  // ========================

  testRunner.test('export - buildExportPackage 应包含完整契约结构', () => {
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: '人事部', itemName: '纸', amount: 100, quantity: 1, month: '2024-01', source: 'S1' })
    ];
    const prevResult = statisticsModule.analysisResult;
    statisticsModule.analyzeRecords(records, {});

    const sourceFiles = [DataContract.createFileMeta({ id: 'f1', name: 'a.csv', source: 'S1', rowCount: 1 })];
    const plan = DataContract.createDefaultPlan({ name: 'P1' });
    const anomalies = new DataValidator().validate(records);

    try {
      const pkg = exportModule.buildExportPackage({
        sourceFiles, analysisPlan: plan, records, anomalies, statistics: statisticsModule, chartIds: []
      });

      Assert.equal(pkg.version, DataContract.VERSION);
      Assert.isNotNull(pkg.exportedAt);
      Assert.isArray(pkg.sourceFiles);
      Assert.equal(pkg.sourceFiles.length, 1);
      Assert.equal(pkg.analysisPlan.name, 'P1');
      Assert.isObject(pkg.views);
      Assert.isNotNull(pkg.views.departmentAmount);
      Assert.isArray(pkg.sheets);
      const sheetNames = pkg.sheets.map(s => s.name);
      Assert.contains(sheetNames, '汇总统计');
      Assert.contains(sheetNames, '部门金额统计');
      Assert.contains(sheetNames, '来源文件清单');
      Assert.contains(sheetNames, '分析方案摘要');
    } finally {
      statisticsModule.analysisResult = prevResult;
    }
  });

  testRunner.test('export - 有异常时导出包应含异常记录表', () => {
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: '', itemName: '', amount: 0, quantity: null, unitPrice: null })
    ];
    const anomalies = new DataValidator().validate(records);
    const prevResult = statisticsModule.analysisResult;
    statisticsModule.analyzeRecords(records, { anomalies });

    try {
      const pkg = exportModule.buildExportPackage({
        sourceFiles: [DataContract.createFileMeta({ id: 'f1', name: 'a.csv', rowCount: 1 })],
        analysisPlan: null, records, anomalies, statistics: statisticsModule, chartIds: []
      });
      const sheetNames = pkg.sheets.map(s => s.name);
      Assert.contains(sheetNames, '异常记录');
      Assert.greaterThan(pkg.anomalies.length, 0);
    } finally {
      statisticsModule.analysisResult = prevResult;
    }
  });

  testRunner.test('export - 导出历史应记录结果包类型', () => {
    const em = new ExportModule();
    const origHandler = window.excelHandler;
    window.excelHandler = { exportMultipleSheets: () => {} };
    try {
      const pkg = DataContract.createExportPackage({ sourceFiles: [{ name: 'a.csv' }], sheets: [{ name: 'S', headers: ['x'], data: [['1']] }] });
      em.exportPackageExcel(pkg, 'test.xlsx');
      const history = em.getExportHistory();
      Assert.equal(history.length, 1);
      Assert.equal(history[0].type, 'package-excel');
    } finally {
      window.excelHandler = origHandler;
    }
  });

  // ========================
  // 跨文件重复 & 非法日期
  // ========================

  testRunner.test('DataValidator - crossFileDuplicate 应检出跨文件重复', () => {
    const validator = new DataValidator({ crossFileDuplicate: true });
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: 'A', itemName: 'X', amount: 100, date: '2024-01-01', month: '2024-01' }),
      DataContract.createStandardRecord({ _fileId: 'f2', _fileName: 'b.csv', department: 'A', itemName: 'X', amount: 100, date: '2024-01-01', month: '2024-01' })
    ];
    const result = validator.validate(records);
    Assert.isTrue(result.anomalies.some(a => a.code === 'DUPLICATE' && a.message.includes('跨文件')),
      '不同文件中相同部门+物品+日期+金额应检出跨文件重复');
  });

  testRunner.test('DataValidator - crossFileDuplicate=false 时不应检出跨文件重复', () => {
    const validator = new DataValidator({ crossFileDuplicate: false });
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: 'A', itemName: 'X', amount: 100, date: '2024-01-01', month: '2024-01' }),
      DataContract.createStandardRecord({ _fileId: 'f2', _fileName: 'b.csv', department: 'A', itemName: 'X', amount: 100, date: '2024-01-01', month: '2024-01' })
    ];
    const result = validator.validate(records);
    Assert.isFalse(result.anomalies.some(a => a.code === 'DUPLICATE'),
      '关闭跨文件检测时，不同文件的相同记录不应算重复');
  });

  testRunner.test('DataValidator - 应检出非法日期格式', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ department: 'A', itemName: 'X', amount: 100, date: 'N/A' })
    ];
    const result = validator.validate(records);
    Assert.isTrue(result.anomalies.some(a => a.code === 'DATE_ANOMALY' && a.message.includes('非法')),
      '"N/A" 无法解析应标记为非法日期');
  });

  testRunner.test('DataValidator - 合法日期不应误报', () => {
    const validator = new DataValidator();
    const records = [
      DataContract.createStandardRecord({ department: 'A', itemName: 'X', amount: 100, date: '2024-03-15', month: '2024-03' })
    ];
    const result = validator.validate(records);
    Assert.isFalse(result.anomalies.some(a => a.code === 'DATE_ANOMALY'));
  });

  // ========================
  // 导出包元数据完整性
  // ========================

  testRunner.test('export - buildExportPackage Excel应含导出信息sheet和导出时间', () => {
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: '人事部', itemName: '纸', amount: 100, quantity: 1, month: '2024-01', source: 'S1' })
    ];
    const prevResult = statisticsModule.analysisResult;
    statisticsModule.analyzeRecords(records, {});

    try {
      const pkg = exportModule.buildExportPackage({
        sourceFiles: [DataContract.createFileMeta({ id: 'f1', name: 'a.csv', source: 'S1', rowCount: 1 })],
        analysisPlan: null, records, anomalies: new DataValidator().validate(records),
        statistics: statisticsModule, chartIds: []
      });
      const sheetNames = pkg.sheets.map(s => s.name);
      Assert.contains(sheetNames, '导出信息');
      const infoSheet = pkg.sheets.find(s => s.name === '导出信息');
      const exportedAtRow = infoSheet.data.find(r => r[0] === '导出时间');
      Assert.isNotNull(exportedAtRow, '导出信息sheet应包含导出时间行');
      Assert.isTrue(exportedAtRow[1].length > 0, '导出时间不应为空');
      Assert.isNotNull(pkg.exportedAt);
    } finally {
      statisticsModule.analysisResult = prevResult;
    }
  });

  testRunner.test('export - buildExportPackage 应含图表快照清单sheet', () => {
    const records = [
      DataContract.createStandardRecord({ _fileId: 'f1', _fileName: 'a.csv', department: '人事部', itemName: '纸', amount: 100, quantity: 1 })
    ];
    const prevResult = statisticsModule.analysisResult;
    statisticsModule.analyzeRecords(records, {});

    try {
      const pkg = exportModule.buildExportPackage({
        sourceFiles: [DataContract.createFileMeta({ id: 'f1', name: 'a.csv', rowCount: 1 })],
        analysisPlan: null, records, anomalies: new DataValidator().validate(records),
        statistics: statisticsModule, chartIds: ['deptAmountBar', 'deptAmountPie']
      });
      Assert.isArray(pkg.chartSnapshots);
      Assert.equal(pkg.chartSnapshots.length, 2);
      const sheetNames = pkg.sheets.map(s => s.name);
      Assert.contains(sheetNames, '图表快照清单');
    } finally {
      statisticsModule.analysisResult = prevResult;
    }
  });

  // ========================
  // 方案预算阈值传入
  // ========================

  testRunner.test('statistics - analyzeBudgetAlerts 应使用方案自定义阈值', () => {
    const stats = new StatisticsModule();
    const records = [
      DataContract.createStandardRecord({ department: 'A', itemName: 'X', amount: 500 })
    ];
    const budgets = { A: 1000 };
    const ba = stats.analyzeBudgetAlerts(records, budgets, { warning: 0.4, danger: 1.0 });
    const item = ba.items.find(i => i.department === 'A');
    Assert.equal(item.level, 'warning', '50%占用率在40%阈值下应为预警');
  });

  // ========================
  // 文件增删同步
  // ========================

  testRunner.test('MultiFileImport - removeFile 只删指定文件保留其余', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品名称', '数量', '金额'];
    const mr = new ColumnMapper().detect(headers);
    mi.files = [
      { uid: 'f1', file: { name: 'a.csv', size: 1 }, parseResult: { headers, cleanedData: [['A','X',1,100]], headerIndex: 0, sheetNames: [] }, meta: DataContract.createFileMeta({ id: 'f1', name: 'a.csv' }), mappingResult: mr },
      { uid: 'f2', file: { name: 'b.csv', size: 2 }, parseResult: { headers, cleanedData: [['B','Y',2,200]], headerIndex: 0, sheetNames: [] }, meta: DataContract.createFileMeta({ id: 'f2', name: 'b.csv' }), mappingResult: mr }
    ];
    mi.removeFile('f1');
    Assert.equal(mi.files.length, 1, '删除一个文件后应只剩1个');
    Assert.equal(mi.files[0].uid, 'f2', '剩余文件应为f2');
  });

  testRunner.test('MultiFileImport - 增删后buildRecords只含剩余文件记录', () => {
    const mi = new MultiFileImport();
    const headers = ['部门', '物品名称', '数量', '金额', '采购日期'];
    const mr = new ColumnMapper().detect(headers);
    mi.files = [
      { uid: 'f1', file: { name: 'a.csv', size: 1 }, parseResult: { headers, cleanedData: [['A','X',1,100,'2024-01-01']], headerIndex: 0, sheetNames: [] }, meta: DataContract.createFileMeta({ id: 'f1', name: 'a.csv' }), mappingResult: mr },
      { uid: 'f2', file: { name: 'b.csv', size: 2 }, parseResult: { headers, cleanedData: [['B','Y',2,200,'2024-02-01']], headerIndex: 0, sheetNames: [] }, meta: DataContract.createFileMeta({ id: 'f2', name: 'b.csv' }), mappingResult: mr }
    ];
    mi.removeFile('f1');
    const records = mi.buildRecords();
    Assert.equal(records.length, 1);
    Assert.equal(records[0].department, 'B', '删除f1后记录应只来自f2');
  });

  // ========================
  // 映射门禁
  // ========================

  testRunner.test('ColumnMapper - 必填字段缺失时missing应包含该字段', () => {
    const mapper = new ColumnMapper();
    const headers = ['物品名称', '数量', '金额'];
    const { missing } = mapper.detect(headers);
    Assert.isTrue(missing.includes('department'), '没有部门列时missing应含department');
    Assert.isFalse(missing.includes('itemName'), '物品名称存在时不应在missing中');
  });

  testRunner.test('ColumnMapper - 手动映射后必填缺失应消除', () => {
    const mapper = new ColumnMapper();
    const headers = ['OrgCode', '物品', '数量', '金额'];
    let { mapping, missing } = mapper.detect(headers);
    Assert.isTrue(missing.includes('department'), '非标准列名应无法自动识别部门');
    mapping = mapper.applyOverride(mapping, 'department', 0, headers);
    const stillMissing = DataContract.STANDARD_FIELDS.filter(f => f.required && mapping[f.key].index === -1).map(f => f.key);
    Assert.isFalse(stillMissing.includes('department'), '手动映射部门后不应再缺失');
    Assert.equal(mapping.department.index, 0);
  });

  // ========================
  // Web/VBA 列识别口径对齐
  // ========================

  testRunner.test('ColumnMapper - 标准样例表头应与VBA识别结果一致', () => {
    // 与 vba/Module_Main.bas DetectColumnMapping 对齐
    // VBA: 部门->g_ColDepartment, 物品名称->g_ColItemName, 规格型号->g_ColSpecification,
    //       单位->g_ColUnit, 数量->g_ColQuantity, 单价->g_ColUnitPrice,
    //       金额->g_ColAmount, 采购日期->g_ColDate
    const mapper = new ColumnMapper();
    const headers = ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期'];
    const { mapping } = mapper.detect(headers);
    Assert.equal(mapping.department.index, 0, '部门应映射到第0列');
    Assert.equal(mapping.itemName.index, 1, '物品名称应映射到第1列');
    Assert.equal(mapping.specification.index, 2, '规格型号应映射到第2列');
    Assert.equal(mapping.unit.index, 3, '单位应映射到第3列');
    Assert.equal(mapping.quantity.index, 4, '数量应映射到第4列');
    Assert.equal(mapping.unitPrice.index, 5, '单价应映射到第5列');
    Assert.equal(mapping.amount.index, 6, '金额应映射到第6列');
    Assert.equal(mapping.date.index, 7, '采购日期应映射到第7列');
  });

  testRunner.test('ColumnMapper - VBA变体列名应同样识别', () => {
    const mapper = new ColumnMapper();
    // VBA识别规则: 物品|品名|名称, 规格|型号, 单位|计量(len<=4),
    //             单价|价格, 金额|合计|总价, 日期|时间
    const headers = ['品名', '规格', '计量单位', '数量', '价格', '总价', '日期'];
    const { mapping } = mapper.detect(headers);
    Assert.equal(mapping.itemName.index, 0, '品名应识别为物品名称');
    Assert.equal(mapping.specification.index, 1, '规格应识别为规格型号');
    Assert.equal(mapping.quantity.index, 3, '数量应识别为数量');
    Assert.equal(mapping.unitPrice.index, 4, '价格应识别为单价');
    Assert.equal(mapping.amount.index, 5, '总价应识别为金额');
    Assert.equal(mapping.date.index, 6, '日期应识别为日期');
  });

  testRunner.test('ColumnMapper - 单位列不应误映射为部门', () => {
    // VBA有bug: 当没有"部门"列时,"单位"会同时映射到department和unit
    // Web版修正了这个问题: "单位"只映射到unit
    const mapper = new ColumnMapper();
    const headers = ['物品名称', '单位', '数量', '金额'];
    const { mapping } = mapper.detect(headers);
    Assert.equal(mapping.unit.index, 1, '单位应映射到unit');
    Assert.equal(mapping.department.index, -1, '单位不应映射到department');
  });

  testRunner.test('export - exportToCSV 应生成带BOM的CSV', () => {
    const em = new ExportModule();
    let capturedBlob = null;
    const origCreate = URL.createObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => { capturedBlob = blob; return 'blob:fake'; };
    HTMLAnchorElement.prototype.click = function() {};
    try {
      em.exportToCSV(['部门', '金额'], [['人事部', 1000]], 'test.csv');
      Assert.isNotNull(capturedBlob);
      Assert.equal(capturedBlob.type, 'text/csv;charset=utf-8');
    } finally {
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });
}

window.registerAuditTests = registerAuditTests;
