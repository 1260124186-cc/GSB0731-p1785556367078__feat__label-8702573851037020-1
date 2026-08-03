/**
 * 分析方案保存与复用 单元测试
 * 覆盖：构建、保存、列出、相似度推荐、映射恢复、跨列顺序复用
 * 使用独立 storageKey，避免污染真实方案。
 */
function registerProfileTests(testRunner) {

  function freshPM() {
    const pm = new ProfileModule('__test_profiles__' + Math.random().toString(36).slice(2));
    return pm;
  }

  testRunner.test('Profile - buildProfile 应记录表头指纹与映射偏好', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '物品名称', '数量', '金额']);
    const p = pm.buildProfile({ name: '模板A', mapping, mapper: cm });
    Assert.equal(p.name, '模板A');
    Assert.isArray(p.headerSignature);
    Assert.equal(p.fieldMappingByHeader.department, '部门');
    Assert.equal(p.fieldMappingByHeader.amount, '金额');
  });

  testRunner.test('Profile - save/list 应持久化方案', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '金额']);
    const p = pm.buildProfile({ name: 'T', mapping, mapper: cm });
    pm.save(p);
    Assert.equal(pm.list().length, 1);
    Assert.equal(pm.get(p.profileId).name, 'T');
  });

  testRunner.test('Profile - save 同ID应覆盖而非新增', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '金额']);
    const p = pm.buildProfile({ name: 'T1', mapping, mapper: cm });
    pm.save(p);
    p.name = 'T1-改';
    pm.save(p);
    Assert.equal(pm.list().length, 1, '应只有一条');
    Assert.equal(pm.get(p.profileId).name, 'T1-改');
  });

  testRunner.test('Profile - remove 应删除方案', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: 'X', mapping: cm.identify(['部门', '金额']), mapper: cm });
    pm.save(p);
    pm.remove(p.profileId);
    Assert.equal(pm.list().length, 0);
  });

  testRunner.test('Profile - similarity 相同表头应为1', () => {
    const pm = freshPM();
    const s = pm.similarity(['部门', '金额', '数量'], ['数量', '部门', '金额']);
    Assert.equal(s, 1);
  });

  testRunner.test('Profile - recommendForHeaders 应推荐相似方案', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '月度模板', mapping: cm.identify(['部门', '物品名称', '数量', '单价', '金额', '采购日期']), mapper: cm });
    pm.save(p);
    const rec = pm.recommendForHeaders(['部门', '物品名称', '数量', '单价', '金额', '采购日期']);
    Assert.isNotNull(rec);
    Assert.equal(rec.profile.name, '月度模板');
    Assert.equal(rec.score, 1);
  });

  testRunner.test('Profile - recommendForHeaders 差异过大应不推荐', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: 'A', mapping: cm.identify(['部门', '金额']), mapper: cm });
    pm.save(p);
    const rec = pm.recommendForHeaders(['姓名', '工号', '薪资', '岗位'], 0.6);
    Assert.isNull(rec, '完全不同的表头不应推荐');
  });

  testRunner.test('Profile - restoreMapping 跨列顺序仍能恢复', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: 'A', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm });
    pm.save(p);
    // 新文件列顺序打乱
    const restored = pm.restoreMapping(p, ['金额', '数量', '部门', '物品名称'], cm);
    Assert.equal(restored.headers[DataContract.resolveColumnIndex(restored, 'department')], '部门');
    Assert.equal(restored.headers[DataContract.resolveColumnIndex(restored, 'amount')], '金额');
  });

  testRunner.test('Profile - 应保存部门预算与异常规则', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({
      name: 'B', mapping: cm.identify(['部门', '金额']), mapper: cm,
      departmentBudgets: { '人事部': 10000 },
      anomalyRules: { amountMismatchTolerance: 0.05 }
    });
    pm.save(p);
    const got = pm.get(p.profileId);
    Assert.equal(got.departmentBudgets['人事部'], 10000);
    Assert.equal(got.anomalyRules.amountMismatchTolerance, 0.05);
  });

  // ========================
  // 多表头模板
  // ========================

  testRunner.test('Profile - buildProfile 应生成含一套模板的 templates', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '金额']), mapper: cm });
    Assert.isArray(p.templates);
    Assert.equal(p.templates.length, 1, '首套模板');
    // 主模板镜像仍可用（向后兼容）
    Assert.equal(p.fieldMappingByHeader.department, '部门');
  });

  testRunner.test('Profile - addTemplate 应向方案追加第二套表头模板', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm });
    pm.save(p);
    // 第二套：真实台账另一种表头版式
    const tpl2 = pm.buildTemplate({ name: '版式B', mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']), mapper: cm });
    const updated = pm.addTemplate(p.profileId, tpl2);
    Assert.equal(pm.getTemplates(updated).length, 2, '现应有2套模板');
  });

  testRunner.test('Profile - addTemplate 同签名模板应覆盖而非重复', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: 'X', mapping: cm.identify(['部门', '金额']), mapper: cm });
    pm.save(p);
    const same = pm.buildTemplate({ name: '重复', mapping: cm.identify(['部门', '金额']), mapper: cm });
    const updated = pm.addTemplate(p.profileId, same);
    Assert.equal(pm.getTemplates(updated).length, 1, '同签名不新增');
  });

  testRunner.test('Profile - matchTemplate 应在多模板中选最匹配', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: 'M', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({ name: 'B', mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']), mapper: cm }));
    const prof = pm.get(p.profileId);
    // 用版式B的表头去匹配，应命中第二套
    const m = pm.matchTemplate(prof, ['使用部门', '办公用品名称', '领用数量', '金额(元)']);
    Assert.equal(m.score, 1, '应完全匹配版式B');
  });

  testRunner.test('Profile - recommendForHeaders 跨多模板命中并返回 template', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({ name: 'B', mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']), mapper: cm }));
    const rec = pm.recommendForHeaders(['使用部门', '办公用品名称', '领用数量', '金额(元)']);
    Assert.isNotNull(rec);
    Assert.equal(rec.profile.profileId, p.profileId);
    Assert.isNotNull(rec.template, '应带回命中的模板');
    Assert.equal(rec.score, 1);
  });

  testRunner.test('Profile - restoreMapping 用最匹配模板恢复(版式B)', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({ name: 'B', mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']), mapper: cm }));
    const prof = pm.get(p.profileId);
    // 传入版式B的乱序表头，应按版式B模板恢复
    const restored = pm.restoreMapping(prof, ['金额(元)', '使用部门', '领用数量', '办公用品名称'], cm);
    Assert.equal(restored.headers[DataContract.resolveColumnIndex(restored, 'department')], '使用部门');
    Assert.equal(restored.headers[DataContract.resolveColumnIndex(restored, 'amount')], '金额(元)');
  });

  testRunner.test('Profile - 旧结构(无 templates)应兼容折叠', () => {
    const pm = freshPM();
    // 手工构造一个旧版方案对象（只有顶层 headerSignature/fieldMappingByHeader）
    const legacy = {
      profileId: 'legacy1', name: '旧方案',
      headerSignature: ['金额', '部门'],
      fieldMappingByHeader: { department: '部门', amount: '金额' }
    };
    const templates = pm.getTemplates(legacy);
    Assert.equal(templates.length, 1, '旧结构应折叠出1套模板');
    Assert.equal(templates[0].fieldMappingByHeader.department, '部门');
  });

  testRunner.test('Profile - toSummary 应含模板数量与列表', () => {
    const pm = freshPM();
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '金额']), mapper: cm });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({ name: 'B', mapping: cm.identify(['使用部门', '金额(元)']), mapper: cm }));
    const sum = pm.toSummary(pm.get(p.profileId));
    Assert.equal(sum.templateCount, 2);
    Assert.isArray(sum.templates);
  });

}

window.registerProfileTests = registerProfileTests;
