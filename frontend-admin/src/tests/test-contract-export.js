/**
 * 数据契约 + 导出结果包 单元测试
 * 覆盖：七类结构工厂/校验、双端能力声明、导出包组装、多批次/预算/异常展开、
 *       Web 支持 JSON / VBA 不支持 JSON 的差异
 */
function registerContractExportTests(testRunner) {

  // ---------------- 数据契约结构 ----------------

  testRunner.test('Contract - createColumnMapping 结构完整', () => {
    const m = DataContract.createColumnMapping({ headers: ['部门', '金额'] });
    Assert.isArray(m.headers);
    Assert.isObject(m.fields);
    Assert.isDefined(m.fields.department);
    Assert.equal(m.fields.department.autoIndex, -1);
  });

  testRunner.test('Contract - validateColumnMapping 缺部门应不合法', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['物品名称', '数量']);
    const v = DataContract.validateColumnMapping(m);
    Assert.isFalse(v.valid);
  });

  testRunner.test('Contract - validateColumnMapping 有部门+金额应合法', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '金额']);
    const v = DataContract.validateColumnMapping(m);
    Assert.isTrue(v.valid);
  });

  testRunner.test('Contract - 数量+单价可替代金额通过校验', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '数量', '单价']);
    const v = DataContract.validateColumnMapping(m);
    Assert.isTrue(v.valid, '无金额但有数量+单价应合法');
  });

  testRunner.test('Contract - createSourceFileMeta 默认值合理', () => {
    const meta = DataContract.createSourceFileMeta({ fileName: 'a.csv' });
    Assert.equal(meta.fileName, 'a.csv');
    Assert.equal(meta.dataVersion, 'v1');
    Assert.isObject(meta.timeRange);
    Assert.isNotNull(meta.fileId);
  });

  testRunner.test('Contract - validateAnomalyRecord 未知类型应报错', () => {
    const a = DataContract.createAnomalyRecord({ type: 'xxx' });
    const v = DataContract.validateAnomalyRecord(a);
    Assert.isFalse(v.valid);
  });

  testRunner.test('Contract - getCapabilities web 支持JSON, vba 不支持', () => {
    Assert.isTrue(DataContract.getCapabilities('web').json);
    Assert.isFalse(DataContract.getCapabilities('vba').json);
    // 其余能力两端一致
    Assert.isTrue(DataContract.getCapabilities('vba').excel);
    Assert.isTrue(DataContract.getCapabilities('vba').csv);
    Assert.isTrue(DataContract.getCapabilities('vba').chartImage);
  });

  testRunner.test('Contract - validateAnalysisProfile 缺名称应报错', () => {
    const p = DataContract.createAnalysisProfile({ name: '' });
    p.name = '';
    const v = DataContract.validateAnalysisProfile(p);
    Assert.isFalse(v.valid);
  });

  // ---------------- 导出结果包 ----------------

  function fakeAnalysis() {
    return {
      summary: { totalAmount: 1000, totalQuantity: 50, totalItems: 3, departmentCount: 2, categoryCount: 2 },
      departmentAmount: { labels: ['A部'], values: [1000], details: [{ name: 'A部', amount: 1000, count: 3, percentage: '100.00' }] },
      departmentQuantity: { labels: ['A部'], values: [50], details: [{ name: 'A部', quantity: 50, count: 3, percentage: '100.00' }] },
      categoryData: { labels: ['纸'], values: [1000], details: [{ name: '纸', amount: 1000, quantity: 50, count: 3, percentage: '100.00' }] },
      monthlyData: { labels: ['2024-01'], values: [1000], details: [{ month: '2024-01', amount: 1000, count: 3 }] }
    };
  }

  testRunner.test('Export - buildExportPackage 应包含全部契约字段', () => {
    const em = new ExportModule();
    const pkg = em.buildExportPackage({
      analysisResult: fakeAnalysis(),
      comparison: { multiBatch: { dimension: 'department', groupBy: 'sourceLabel', groups: ['华东'], rows: [{ name: 'A部', values: [1000], total: 1000 }] }, budget: { threshold: 0.8, items: [{ department: 'A部', used: 1000, budget: 2000, usageRatio: 0.5, status: 'ok' }] } },
      anomalies: [DataContract.createAnomalyRecord({ type: DataContract.ANOMALY_TYPES.EMPTY_AMOUNT, message: '空金额' })],
      sourceMetas: [DataContract.createSourceFileMeta({ fileName: 'a.csv', sourceLabel: '华东' })],
      profileSummary: { name: '模板A' },
      chartIds: [],
      generator: 'web'
    });
    const v = DataContract.validateExportPackage(pkg);
    Assert.isTrue(v.valid, '导出包应合法: ' + v.errors.join(';'));
    Assert.isNotNull(pkg.summary);
    Assert.equal(pkg.sourceFiles.length, 1);
    Assert.equal(pkg.anomalies.length, 1);
    Assert.isNotNull(pkg.views.multiBatch);
    Assert.isNotNull(pkg.views.budget);
    Assert.equal(pkg.profileSummary.name, '模板A');
    Assert.isDefined(pkg.exportedAt);
  });

  testRunner.test('Export - web 包能力应支持JSON, vba 不支持', () => {
    const em = new ExportModule();
    const web = em.buildExportPackage({ analysisResult: fakeAnalysis(), generator: 'web' });
    const vba = em.buildExportPackage({ analysisResult: fakeAnalysis(), generator: 'vba' });
    Assert.isTrue(web.capabilities.json);
    Assert.isFalse(vba.capabilities.json);
  });

  testRunner.test('Export - packageToSheets 应展开各视图为工作表', () => {
    const em = new ExportModule();
    const pkg = em.buildExportPackage({
      analysisResult: fakeAnalysis(),
      comparison: { multiBatch: { dimension: 'department', groupBy: 'sourceLabel', groups: ['华东', '华南'], rows: [{ name: 'A部', values: [600, 400], total: 1000 }] }, budget: { threshold: 0.8, items: [{ department: 'A部', used: 1000, budget: 2000, usageRatio: 0.5, status: 'ok' }] } },
      anomalies: [DataContract.createAnomalyRecord({ type: DataContract.ANOMALY_TYPES.DUPLICATE, message: '重复' })],
      sourceMetas: [DataContract.createSourceFileMeta({ fileName: 'a.csv' })],
      generator: 'web'
    });
    const sheets = em.packageToSheets(pkg);
    const names = sheets.map(s => s.name);
    Assert.contains(names, '导出信息与汇总');
    Assert.contains(names, '来源文件摘要');
    Assert.contains(names, '部门金额统计');
    Assert.contains(names, '多批次对比');
    Assert.contains(names, '部门预算占用');
    Assert.contains(names, '异常记录');
    Assert.contains(names, '图表快照索引');
  });

  testRunner.test('Export - 多批次工作表列头应含各分组+合计', () => {
    const em = new ExportModule();
    const pkg = em.buildExportPackage({
      analysisResult: fakeAnalysis(),
      comparison: { multiBatch: { dimension: 'department', groupBy: 'sourceLabel', groups: ['华东', '华南'], rows: [{ name: 'A部', values: [600, 400], total: 1000 }] }, budget: { threshold: 0.8, items: [] } },
      generator: 'web'
    });
    const sheets = em.packageToSheets(pkg);
    const mb = sheets.find(s => s.name === '多批次对比');
    Assert.deepEqual(mb.headers, ['部门', '华东', '华南', '合计']);
    Assert.deepEqual(mb.data[0], ['A部', 600, 400, 1000]);
  });

  testRunner.test('Export - exportPackage 非法包应返回false', () => {
    const em = new ExportModule();
    const origErr = window.ElMessage;
    window.ElMessage = { error: () => {}, warning: () => {} };
    const bad = { exportedAt: '', summary: null };
    const ok = em.exportPackage(bad, 'excel', 'x');
    Assert.isFalse(ok);
    window.ElMessage = origErr;
  });

  testRunner.test('Export - vba 生成端导出JSON应被拒绝', () => {
    const em = new ExportModule();
    const origMsg = window.ElMessage;
    window.ElMessage = { warning: () => {}, error: () => {}, success: () => {} };
    const pkg = em.buildExportPackage({ analysisResult: fakeAnalysis(), generator: 'vba' });
    const ok = em.exportPackageAsJSON(pkg, 'x.json');
    Assert.isFalse(ok, 'VBA端不支持JSON');
    window.ElMessage = origMsg;
  });

  // ---------------- 结果包 CSV 导出 ----------------

  testRunner.test('Export - exportPackageAsCSV 应生成带BOM的分段CSV', () => {
    const em = new ExportModule();
    const pkg = em.buildExportPackage({
      analysisResult: fakeAnalysis(),
      comparison: { multiBatch: { dimension: 'department', groupBy: 'sourceLabel', groups: ['华东'], rows: [{ name: 'A部', values: [1000], total: 1000 }] }, budget: { threshold: 0.8, items: [] } },
      anomalies: [DataContract.createAnomalyRecord({ type: DataContract.ANOMALY_TYPES.EMPTY_AMOUNT, message: '空金额' })],
      sourceMetas: [DataContract.createSourceFileMeta({ fileName: 'a.csv' })],
      generator: 'web'
    });

    // 捕获生成的 CSV blob 内容
    let capturedText = null;
    const oCreate = URL.createObjectURL, oRevoke = URL.revokeObjectURL;
    const oCE = document.createElement, oMsg = window.ElMessage;
    const oAppend = document.body.appendChild, oRemove = document.body.removeChild;
    URL.createObjectURL = (blob) => { capturedText = blob._text || null; return 'mock'; };
    URL.revokeObjectURL = () => {};
    // 让 Blob 记住文本，便于断言
    const OrigBlob = window.Blob;
    window.Blob = function (parts, opts) { const b = new OrigBlob(parts, opts); b._text = (parts || []).join(''); return b; };
    document.createElement = (tag) => { const el = oCE.call(document, tag); if (tag === 'a') el.click = () => {}; return el; };
    document.body.appendChild = () => {};
    document.body.removeChild = () => {};
    window.ElMessage = { success: () => {}, error: () => {}, warning: () => {} };

    const ok = em.exportPackageAsCSV(pkg, 'x.csv');
    Assert.isTrue(ok);
    Assert.isNotNull(capturedText);
    Assert.isTrue(capturedText.charCodeAt(0) === 0xFEFF, '应以 UTF-8 BOM 开头');
    Assert.includes(capturedText, '# 导出信息与汇总');
    Assert.includes(capturedText, '# 异常记录');
    Assert.includes(capturedText, '# 多批次对比');

    URL.createObjectURL = oCreate; URL.revokeObjectURL = oRevoke;
    document.createElement = oCE; window.Blob = OrigBlob;
    document.body.appendChild = oAppend; document.body.removeChild = oRemove;
    window.ElMessage = oMsg;
  });

  testRunner.test('Export - exportPackage 支持 csv 分支', () => {
    const em = new ExportModule();
    let called = null;
    em.exportPackageAsCSV = (pkg, fn) => { called = fn; return true; };
    const pkg = em.buildExportPackage({ analysisResult: fakeAnalysis(), generator: 'web' });
    const ok = em.exportPackage(pkg, 'csv', '结果包');
    Assert.isTrue(ok);
    Assert.equal(called, '结果包.csv');
  });

  testRunner.test('Export - vba 结果包也支持 CSV(能力声明)', () => {
    const em = new ExportModule();
    const vba = em.buildExportPackage({ analysisResult: fakeAnalysis(), generator: 'vba' });
    Assert.isTrue(vba.capabilities.csv, 'VBA 端应支持 CSV');
  });
}

window.registerContractExportTests = registerContractExportTests;
