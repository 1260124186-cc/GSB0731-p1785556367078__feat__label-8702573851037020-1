/**
 * 异常检查模块单元测试
 * 测试 AnomalyChecker 的六类异常判定规则
 */

function registerAnomalyTests(testRunner) {

  // 构造标准记录的辅助函数
  function makeRecord(overrides = {}) {
    return {
      recordId: overrides.recordId || 'F001-R1',
      sourceFileId: overrides.sourceFileId || 'F001',
      sourceFileName: overrides.sourceFileName || '文件A.csv',
      batchLabel: overrides.batchLabel || '批次1',
      rowIndex: overrides.rowIndex ?? 1,
      department: overrides.department ?? '人事部',
      itemName: overrides.itemName ?? '打印纸',
      specification: overrides.specification ?? 'A4',
      unit: overrides.unit ?? '箱',
      category: overrides.category ?? '',
      quantity: overrides.quantity ?? 10,
      unitPrice: overrides.unitPrice ?? 50,
      amount: overrides.amount ?? 500,
      amountComputed: overrides.amountComputed ?? false,
      amountMissing: overrides.amountMissing ?? false,
      dateRaw: overrides.dateRaw ?? '2024-01-15',
      date: overrides.date ?? '2024-01-15',
      month: overrides.month ?? '2024-01',
      raw: overrides.raw ?? []
    };
  }

  // ========================
  // 文件级：缺失关键列
  // ========================

  testRunner.test('checkFiles - 缺部门列应报缺失关键列', () => {
    const checker = new AnomalyChecker();
    const fakeDataset = {
      files: [{
        meta: {
          fileId: 'F001', fileName: '缺部门.csv',
          headers: ['物品名称', '金额'],
          mapping: { department: -1, itemName: 0, amount: 1, quantity: -1, unitPrice: -1 }
        }
      }]
    };

    const issues = checker.checkFiles(fakeDataset);
    Assert.equal(issues.length, 1);
    Assert.equal(issues[0].type, 'missingKeyColumn');
    Assert.equal(issues[0].severity, 'error');
    Assert.includes(issues[0].description, '部门');
  });

  testRunner.test('checkFiles - 无金额但有数量×单价时不应报金额缺失', () => {
    const checker = new AnomalyChecker();
    const fakeDataset = {
      files: [{
        meta: {
          fileId: 'F001', fileName: '无金额列.csv',
          headers: ['部门', '物品名称', '数量', '单价'],
          mapping: { department: 0, itemName: 1, amount: -1, quantity: 2, unitPrice: 3 }
        }
      }]
    };

    const issues = checker.checkFiles(fakeDataset);
    Assert.equal(issues.length, 0, '数量×单价可推算金额时不算缺失');
  });

  // ========================
  // 记录级：空金额
  // ========================

  testRunner.test('checkRecords - 金额缺失行应报空金额', () => {
    const checker = new AnomalyChecker();
    const records = [makeRecord({ amountMissing: true, amount: 0 })];

    const issues = checker.checkRecords(records);
    const emptyAmount = issues.filter(i => i.type === 'emptyAmount');
    Assert.equal(emptyAmount.length, 1);
    Assert.equal(emptyAmount[0].rowIndex, 1);
    Assert.isNotNull(emptyAmount[0].snapshot, '异常记录应带记录快照');
  });

  // ========================
  // 记录级：数量金额不匹配
  // ========================

  testRunner.test('checkRecords - 金额与数量×单价偏差大应报不匹配', () => {
    const checker = new AnomalyChecker();
    // 10 × 50 = 500，但金额填了 800
    const records = [makeRecord({ quantity: 10, unitPrice: 50, amount: 800 })];

    const issues = checker.checkRecords(records);
    const mismatch = issues.filter(i => i.type === 'amountMismatch');
    Assert.equal(mismatch.length, 1);
    Assert.includes(mismatch[0].description, '800');
  });

  testRunner.test('checkRecords - 微小误差在容忍范围内不应报不匹配', () => {
    const checker = new AnomalyChecker();
    // 3 × 33.33 = 99.99，金额 100，差异 0.01 < 容忍
    const records = [makeRecord({ quantity: 3, unitPrice: 33.33, amount: 100 })];

    const issues = checker.checkRecords(records);
    const mismatch = issues.filter(i => i.type === 'amountMismatch');
    Assert.equal(mismatch.length, 0);
  });

  testRunner.test('checkRecords - 推算金额的行不应再报不匹配', () => {
    const checker = new AnomalyChecker();
    const records = [makeRecord({ amountComputed: true, quantity: 10, unitPrice: 50, amount: 500 })];

    const issues = checker.checkRecords(records);
    const mismatch = issues.filter(i => i.type === 'amountMismatch');
    Assert.equal(mismatch.length, 0);
  });

  // ========================
  // 记录级：重复记录
  // ========================

  testRunner.test('checkRecords - 完全一致的记录应报重复（含跨文件）', () => {
    const checker = new AnomalyChecker();
    const r1 = makeRecord({ recordId: 'F001-R1', sourceFileId: 'F001' });
    const r2 = makeRecord({ recordId: 'F002-R3', sourceFileId: 'F002', sourceFileName: '文件B.csv', rowIndex: 3 });

    const issues = checker.checkRecords([r1, r2]);
    const dups = issues.filter(i => i.type === 'duplicate');
    Assert.equal(dups.length, 1, '第二条应被判为重复');
    Assert.equal(dups[0].sourceFileId, 'F002');
  });

  testRunner.test('checkRecords - 数量不同的记录不应报重复', () => {
    const checker = new AnomalyChecker();
    const r1 = makeRecord({ recordId: 'F001-R1' });
    const r2 = makeRecord({ recordId: 'F001-R2', rowIndex: 2, quantity: 20, amount: 1000 });

    const issues = checker.checkRecords([r1, r2]);
    Assert.equal(issues.filter(i => i.type === 'duplicate').length, 0);
  });

  // ========================
  // 记录级：日期异常
  // ========================

  testRunner.test('checkRecords - 无法解析的日期应报日期异常', () => {
    const checker = new AnomalyChecker();
    const record = makeRecord({});
    record.dateRaw = '某年某月';
    record.date = null;
    record.month = null;

    const issues = checker.checkRecords([record]);
    Assert.equal(issues.filter(i => i.type === 'dateAnomaly').length, 1);
  });

  testRunner.test('checkRecords - 未来日期应报日期异常', () => {
    const checker = new AnomalyChecker();
    const records = [makeRecord({ dateRaw: '2999-01-01', date: '2999-01-01', month: '2999-01' })];

    const issues = checker.checkRecords(records);
    const dateIssues = issues.filter(i => i.type === 'dateAnomaly');
    Assert.equal(dateIssues.length, 1);
    Assert.includes(dateIssues[0].description, '晚于今天');
  });

  testRunner.test('checkRecords - 超出文件声明期间应报日期异常', () => {
    const checker = new AnomalyChecker();
    const records = [makeRecord({ date: '2024-06-15', month: '2024-06' })];
    const fileMetaMap = { F001: { periodStart: '2024-01-01', periodEnd: '2024-03-31' } };

    const issues = checker.checkRecords(records, fileMetaMap);
    const dateIssues = issues.filter(i => i.type === 'dateAnomaly');
    Assert.equal(dateIssues.length, 1);
    Assert.equal(dateIssues[0].severity, 'info', '超期间应为提示级别');
  });

  // ========================
  // 记录级：无法归类
  // ========================

  testRunner.test('checkRecords - 部门或物品为空应报无法归类', () => {
    const checker = new AnomalyChecker();
    const records = [
      makeRecord({ recordId: 'R1', department: '', amountMissing: true }),
      makeRecord({ recordId: 'R2', itemName: '', rowIndex: 2 })
    ];

    const issues = checker.checkRecords(records);
    const unclassified = issues.filter(i => i.type === 'unclassifiable');
    Assert.equal(unclassified.length, 2);
  });

  // ========================
  // 完整报告结构
  // ========================

  testRunner.test('check - 应输出完整的异常检查结果契约', () => {
    const dm = new DatasetManager();
    const raw = [
      ['部门', '物品名称', '数量', '单价', '金额', '采购日期'],
      ['人事部', '打印纸', 10, 50, 500, '2024-01-15'],
      ['', '签字笔', 5, 12, 60, '2024-01-16']
    ];
    const meta = dm.ingestRaw('测试.csv', raw);
    dm.updateMapping(meta.fileId, {});
    dm.mergeRecords();

    const checker = new AnomalyChecker();
    const report = checker.check(dm);

    Assert.isNotNull(report.checkedAt);
    Assert.equal(report.totalRecords, 2);
    Assert.equal(report.totalFiles, 1);
    Assert.isTrue(report.issueCount >= 1, '空部门行应被判异常');
    Assert.isObject(report.byType);
    Assert.equal(report.byType.unclassifiable, 1);
    Assert.isArray(report.issues);
    // 契约字段
    const issue = report.issues[0];
    Assert.isDefined(issue.anomalyId);
    Assert.isDefined(issue.type);
    Assert.isDefined(issue.typeLabel);
    Assert.isDefined(issue.severity);
    Assert.isDefined(issue.description);
  });
}

window.registerAnomalyTests = registerAnomalyTests;
