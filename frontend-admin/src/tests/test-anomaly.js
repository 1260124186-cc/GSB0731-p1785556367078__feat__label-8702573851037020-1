/**
 * 异常检查 单元测试
 * 覆盖六类异常：缺失关键列、空金额、量额不匹配、重复记录、日期异常、无法归类
 */
function registerAnomalyTests(testRunner) {

  const T = () => DataContract.ANOMALY_TYPES;

  function rec(o) { return DataContract.createStandardRecord(o); }

  testRunner.test('Anomaly - 缺失关键列(文件级)应报错', () => {
    const am = new AnomalyModule();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['物品名称', '数量']); // 无部门、无金额
    const meta = DataContract.createSourceFileMeta({ fileName: 'bad.csv' });
    const r = am.detect({ records: [], files: [{ meta, mapping }], rules: {} });
    Assert.greaterThan(r.stats.byType[T().MISSING_KEY_COLUMN], 0, '应检出缺失关键列');
  });

  testRunner.test('Anomaly - 空金额应告警', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', amount: null })];
    const r = am.detect({ records: recs, files: [] });
    Assert.greaterThan(r.stats.byType[T().EMPTY_AMOUNT], 0);
  });

  testRunner.test('Anomaly - 金额为0也应告警', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', amount: 0 })];
    const r = am.detect({ records: recs, files: [] });
    Assert.greaterThan(r.stats.byType[T().EMPTY_AMOUNT], 0);
  });

  testRunner.test('Anomaly - 量额不匹配应检出', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', quantity: 10, unitPrice: 5, amount: 999 })];
    const r = am.detect({ records: recs, files: [] });
    Assert.greaterThan(r.stats.byType[T().AMOUNT_MISMATCH], 0, '10*5=50 ≠ 999');
  });

  testRunner.test('Anomaly - 量额匹配(在容差内)不应告警', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', quantity: 10, unitPrice: 5, amount: 50 })];
    const r = am.detect({ records: recs, files: [] });
    Assert.equal(r.stats.byType[T().AMOUNT_MISMATCH], 0);
  });

  testRunner.test('Anomaly - 重复记录应检出', () => {
    const am = new AnomalyModule();
    const base = { fileId: 'f', department: '人事部', itemName: '纸', specification: 'A4', quantity: 10, amount: 50, date: '2024-01-01', month: '2024-01' };
    const recs = [rec(base), rec(base)];
    const r = am.detect({ records: recs, files: [] });
    Assert.equal(r.stats.byType[T().DUPLICATE], 1, '第二条为重复');
  });

  testRunner.test('Anomaly - 日期无法解析应告警', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', amount: 50, date: '不是日期', month: null })];
    const r = am.detect({ records: recs, files: [] });
    Assert.greaterThan(r.stats.byType[T().INVALID_DATE], 0);
  });

  testRunner.test('Anomaly - 日期超出范围应告警', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '人事部', itemName: '纸', amount: 50, date: '1990-01-01', month: '1990-01' })];
    const r = am.detect({ records: recs, files: [], rules: { dateMin: '2000-01', dateMax: '2030-12' } });
    Assert.greaterThan(r.stats.byType[T().INVALID_DATE], 0);
  });

  testRunner.test('Anomaly - 缺部门应判无法归类', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '', itemName: '纸', amount: 50 })];
    const r = am.detect({ records: recs, files: [] });
    Assert.greaterThan(r.stats.byType[T().UNCLASSIFIED], 0);
  });

  testRunner.test('Anomaly - checkDuplicate=false 时不检重复', () => {
    const am = new AnomalyModule();
    const base = { fileId: 'f', department: '人事部', itemName: '纸', quantity: 10, amount: 50, date: '2024-01-01' };
    const recs = [rec(base), rec(base)];
    const r = am.detect({ records: recs, files: [], rules: { checkDuplicate: false } });
    Assert.equal(r.stats.byType[T().DUPLICATE], 0);
  });

  testRunner.test('Anomaly - toRows 应输出中文可读表格行', () => {
    const am = new AnomalyModule();
    const recs = [rec({ fileId: 'f', department: '', itemName: '纸', amount: 50 })];
    const r = am.detect({ records: recs, files: [] });
    const rows = am.toRows(r.anomalies);
    Assert.greaterThan(rows.length, 0);
    Assert.isDefined(rows[0].type);
    Assert.isDefined(rows[0].message);
  });
}

window.registerAnomalyTests = registerAnomalyTests;
