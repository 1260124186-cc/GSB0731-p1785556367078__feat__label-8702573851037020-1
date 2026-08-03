/**
 * 分析方案模块单元测试
 * 测试 AnalysisPlanStore 的方案保存、签名/相似模板匹配与恢复
 */

function registerPlanTests(testRunner) {

  function makeRaw() {
    return [
      ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期'],
      ['人事部', '打印纸', 'A4', '箱', 15, 85, 1275, '2024-01-15']
    ];
  }

  // 每个用例使用独立 storageKey，避免相互污染
  function makeStore() {
    return new AnalysisPlanStore(`test_plans_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`);
  }

  function makeConfirmedMeta(dm, fileName, raw) {
    const meta = dm.ingestRaw(fileName, raw);
    dm.updateMapping(meta.fileId, {});
    return dm.getFileEntry(meta.fileId).meta;
  }

  // ========================
  // 方案创建
  // ========================

  testRunner.test('createFromFileMeta - 应生成完整方案契约', () => {
    const store = makeStore();
    const dm = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm, '模板.csv', makeRaw());

    const plan = store.createFromFileMeta('年度方案', confirmedMeta, { '人事部': 5000 }, { mismatchToleranceRatio: 0.02 });

    Assert.isNotNull(plan.planId);
    Assert.equal(plan.name, '年度方案');
    Assert.equal(plan.templateFileName, '模板.csv');
    Assert.equal(plan.headerSignature, confirmedMeta.headerSignature);
    Assert.equal(plan.mappingByName.department.headerName, '部门');
    Assert.equal(plan.mappingByName.department.index, 0);
    Assert.equal(plan.mappingByName.amount.headerName, '金额');
    Assert.equal(plan.budgets['人事部'], 5000);
    Assert.equal(plan.options.mismatchToleranceRatio, 0.02);
  });

  // ========================
  // 方案保存与查找
  // ========================

  testRunner.test('save/findBySignature - 保存后应按签名找到', () => {
    const store = makeStore();
    const dm = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm, '模板.csv', makeRaw());

    const plan = store.createFromFileMeta('方案A', confirmedMeta, {});
    store.save(plan);

    const found = store.findBySignature(confirmedMeta.headerSignature);
    Assert.equal(found.length, 1);
    Assert.equal(found[0].name, '方案A');
  });

  testRunner.test('save - 同名同签名应更新而非新增', () => {
    const store = makeStore();
    const dm = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm, '模板.csv', makeRaw());

    store.save(store.createFromFileMeta('方案A', confirmedMeta, { '人事部': 1000 }));
    store.save(store.createFromFileMeta('方案A', confirmedMeta, { '人事部': 2000 }));

    Assert.equal(store.list().length, 1, '同名同签名应覆盖');
    Assert.equal(store.list()[0].budgets['人事部'], 2000);
  });

  // ========================
  // 方案恢复：同签名模板
  // ========================

  testRunner.test('applyToFile - 同签名文件应恢复列映射（含用户微调）', () => {
    const store = makeStore();

    const dm1 = new DatasetManager();
    const meta1 = dm1.ingestRaw('一月.csv', makeRaw());
    dm1.updateMapping(meta1.fileId, { unit: 3 });
    const plan = store.createFromFileMeta('月度模板', dm1.getFileEntry(meta1.fileId).meta, { '人事部': 3000 });

    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('二月.csv', makeRaw());
    const result = store.applyToFile(plan, meta2);

    Assert.isNotNull(result);
    Assert.equal(result.matchType, 'exact');
    Assert.equal(result.mapping.department, 0);
    Assert.equal(result.mapping.amount, 6);
    Assert.equal(result.mapping.unit, 3, '用户微调过的映射应被恢复');
    Assert.equal(result.mapping.category, -1, '无类别列应为-1');
    Assert.equal(result.score, 1, '同签名应全字段命中');
  });

  // ========================
  // 方案恢复：相似模板（列名变化/顺序变化/列缺失）
  // ========================

  testRunner.test('applyToFile - 列顺序变化的相似模板应按列名恢复', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '一月.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    // 列顺序打乱但列名相同
    const rawShuffled = [
      ['物品名称', '部门', '数量', '单价', '金额', '规格型号', '单位', '采购日期'],
      ['打印纸', '人事部', 15, 85, 1275, 'A4', '箱', '2024-01-15']
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('换位.csv', rawShuffled);
    const result = store.applyToFile(plan, meta2);

    Assert.isNotNull(result, '相似模板（顺序变化）应可复用');
    Assert.equal(result.matchType, 'similar');
    Assert.equal(result.mapping.department, 1);
    Assert.equal(result.mapping.itemName, 0);
    Assert.equal(result.mapping.amount, 4);
    Assert.equal(result.score, 1, '列名全命中应为满分');
  });

  testRunner.test('applyToFile - 相似列名（采购部门/品名/采购数量/总金额）应模糊命中', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '标准模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    const rawVariant = [
      ['采购部门', '品名', '规格型号', '计量单位', '采购数量', '单价', '总金额', '日期'],
      ['技术部', '鼠标', '无线', '个', 10, 50, 500, '2024-03-01']
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('变体.csv', rawVariant);
    const result = store.applyToFile(plan, meta2);

    Assert.isNotNull(result, '相似列名模板应可复用');
    Assert.equal(result.mapping.department, 0, '"部门"应命中"采购部门"');
    Assert.equal(result.mapping.itemName, 1, '"物品名称"应命中"品名"');
    Assert.equal(result.mapping.unit, 3, '"单位"应命中"计量单位"');
    Assert.equal(result.mapping.quantity, 4, '"数量"应命中"采购数量"');
    Assert.equal(result.mapping.amount, 6, '"金额"应命中"总金额"');
    Assert.equal(result.mapping.date, 7, '"采购日期"应命中"日期"');
  });

  testRunner.test('applyToFile - "部门"与"单位"不应互相误配', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '标准模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    // 文件同时含"单位"和"部门"：部门必须命中部门列
    const rawBoth = [
      ['单位', '部门', '物品名称', '数量', '金额'],
      ['箱', '人事部', '打印纸', 10, 500]
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('双列.csv', rawBoth);
    const result = store.applyToFile(plan, meta2);

    Assert.isNotNull(result);
    Assert.equal(result.mapping.department, 1, '部门应命中"部门"列而非"单位"列');
    Assert.equal(result.mapping.unit, 0, '单位应命中"单位"列');
  });

  testRunner.test('applyToFile - 只有"单位"没有"部门"时不可复用', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '标准模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    const rawNoDept = [
      ['单位', '物品名称', '数量', '金额'],
      ['箱', '打印纸', 10, 500]
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('无部门.csv', rawNoDept);

    Assert.isNull(store.applyToFile(plan, meta2), '缺部门列（单位≠部门）应判定不可复用');
  });

  testRunner.test('applyToFile - 列名完全不同且无法推算金额时返回null', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '标准模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    const rawOther = [
      ['产品', '价钱', '说明'],
      ['鼠标', 50, '无线']
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('其他.csv', rawOther);

    Assert.isNull(store.applyToFile(plan, meta2), '关键字段无法满足时不应强行复用');
  });

  testRunner.test('applyToFile - 无金额列但有数量×单价的相似模板仍可复用', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '标准模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    const rawNoAmount = [
      ['采购部门', '物品名称', '采购数量', '单价'],
      ['技术部', '鼠标', 10, 50]
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('无金额.csv', rawNoAmount);
    const result = store.applyToFile(plan, meta2);

    Assert.isNotNull(result, '数量×单价可推算金额时应可复用');
    Assert.equal(result.mapping.amount, -1);
    Assert.equal(result.mapping.quantity, 2);
    Assert.equal(result.mapping.unitPrice, 3);
  });

  testRunner.test('applyToFile - 同签名时错误索引应按列名纠正', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '模板.csv', makeRaw());
    const plan = store.createFromFileMeta('模板', confirmedMeta, {});

    const planManual = {
      ...plan,
      mappingByName: {
        department: { headerName: '部门', index: 5 }, // 索引故意写错
        itemName: { headerName: '物品名称', index: 0 },
        quantity: { headerName: '数量', index: 0 },
        amount: { headerName: '金额', index: 0 }
      }
    };
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('二月.csv', makeRaw());
    const result = store.applyToFile(planManual, meta2);

    Assert.isNotNull(result);
    Assert.equal(result.mapping.department, 0, '应按列名纠正错误索引');
    Assert.equal(result.mapping.amount, 6, '应按列名纠正错误索引');
  });

  // ========================
  // findSimilar：候选排序与阈值
  // ========================

  testRunner.test('findSimilar - 同签名应排在相似模板之前', () => {
    const store = makeStore();

    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '一月.csv', makeRaw());
    store.save(store.createFromFileMeta('同签名方案', confirmedMeta, {}));

    // 另一个只有部分列名相似的方案
    const rawPartial = [
      ['部门', '物品名称', '数量', '金额'],
      ['人事部', '打印纸', 10, 500]
    ];
    const dm2 = new DatasetManager();
    const partialMeta = makeConfirmedMeta(dm2, '简化.csv', rawPartial);
    store.save(store.createFromFileMeta('简化方案', partialMeta, {}));

    // 新文件与一月.csv同签名
    const dm3 = new DatasetManager();
    const meta3 = dm3.ingestRaw('三月.csv', makeRaw());
    const candidates = store.findSimilar(meta3);

    Assert.greaterThanOrEqual(candidates.length, 1);
    Assert.equal(candidates[0].plan.name, '同签名方案');
    Assert.equal(candidates[0].matchType, 'exact');
  });

  testRunner.test('findSimilar - 无可用方案时应返回空数组', () => {
    const store = makeStore();
    const dm1 = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm1, '模板.csv', makeRaw());
    store.save(store.createFromFileMeta('方案A', confirmedMeta, {}));

    const rawOther = [
      ['产品', '价钱', '说明'],
      ['鼠标', 50, '无线']
    ];
    const dm2 = new DatasetManager();
    const meta2 = dm2.ingestRaw('其他.csv', rawOther);

    Assert.deepEqual(store.findSimilar(meta2), []);
  });

  // ========================
  // 方案摘要
  // ========================

  testRunner.test('summarize - 摘要应只含导出所需字段', () => {
    const store = makeStore();
    const dm = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm, '模板.csv', makeRaw());
    const plan = store.createFromFileMeta('方案A', confirmedMeta, { '人事部': 1000 });

    const summary = store.summarize(plan);
    Assert.equal(summary.name, '方案A');
    Assert.equal(summary.mapping.department, '部门', '摘要映射应为列名');
    Assert.equal(summary.budgets['人事部'], 1000);
    Assert.isUndefined(summary.headers, '摘要不应包含完整表头数组');
    Assert.isNull(store.summarize(null));
  });

  // ========================
  // 删除
  // ========================

  testRunner.test('delete - 应能删除方案', () => {
    const store = makeStore();
    const dm = new DatasetManager();
    const confirmedMeta = makeConfirmedMeta(dm, '模板.csv', makeRaw());
    const plan = store.createFromFileMeta('方案A', confirmedMeta, {});
    store.save(plan);
    Assert.equal(store.list().length, 1);

    store.delete(plan.planId);
    Assert.equal(store.list().length, 0);
  });
}

window.registerPlanTests = registerPlanTests;
