/**
 * 列映射识别与确认 单元测试
 * 覆盖：自动识别、部门/单位区分、变体列名、候选与置信度、手动确认、方案偏好恢复
 */
function registerColumnMapperTests(testRunner) {

  testRunner.test('ColumnMapper - 应识别标准表头', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '物品名称', '数量', '单价', '金额', '采购日期']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), 0);
    Assert.equal(DataContract.resolveColumnIndex(m, 'itemName'), 1);
    Assert.equal(DataContract.resolveColumnIndex(m, 'quantity'), 2);
    Assert.equal(DataContract.resolveColumnIndex(m, 'unitPrice'), 3);
    Assert.equal(DataContract.resolveColumnIndex(m, 'amount'), 4);
    Assert.equal(DataContract.resolveColumnIndex(m, 'date'), 5);
  });

  testRunner.test('ColumnMapper - 应严格区分"部门"和"单位"', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '物品名称', '单位', '数量', '单价', '金额']);
    const dept = DataContract.resolveColumnIndex(m, 'department');
    const unit = DataContract.resolveColumnIndex(m, 'unit');
    Assert.equal(dept, 0, '部门应为0');
    Assert.equal(unit, 2, '单位应为2');
    Assert.notEqual(dept, unit, '部门与单位必须不同列');
  });

  testRunner.test('ColumnMapper - 存在单位列时应给出歧义告警', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '物品名称', '单位', '数量', '金额']);
    const hasDeptWarn = m.warnings.some(w => w.field === 'department');
    Assert.isTrue(hasDeptWarn, '应提醒部门/单位复核');
  });

  testRunner.test('ColumnMapper - 应识别变体列名', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['采购部门', '品名', '规格型号', '采购数量', '合计']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), 0);
    Assert.equal(DataContract.resolveColumnIndex(m, 'itemName'), 1);
    Assert.equal(DataContract.resolveColumnIndex(m, 'specification'), 2);
    Assert.equal(DataContract.resolveColumnIndex(m, 'quantity'), 3);
    Assert.equal(DataContract.resolveColumnIndex(m, 'amount'), 4);
  });

  testRunner.test('ColumnMapper - 一对一分配：单位不会被部门抢占', () => {
    const cm = new ColumnMapper();
    // 只有"计量单位"，没有"部门"
    const m = cm.identify(['计量单位', '物品名称', '金额']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'unit'), 0, '计量单位应映射到unit');
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), -1, '无部门列应为-1');
  });

  testRunner.test('ColumnMapper - 精确匹配置信度应为1', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '金额']);
    Assert.equal(m.fields.department.confidence, 1);
  });

  testRunner.test('ColumnMapper - 应提供候选列', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '金额']);
    Assert.isArray(m.fields.department.candidates);
    Assert.greaterThan(m.fields.department.candidates.length, 0);
  });

  testRunner.test('ColumnMapper - applyConfirmation 应覆盖自动识别', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['A列', 'B列', 'C列']);
    // 自动识别不到部门
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), -1);
    const m2 = cm.applyConfirmation(m, { department: 0, amount: 2 });
    Assert.equal(DataContract.resolveColumnIndex(m2, 'department'), 0, '确认后部门应为0');
    Assert.equal(DataContract.resolveColumnIndex(m2, 'amount'), 2);
    Assert.isTrue(m2.confirmed);
  });

  testRunner.test('ColumnMapper - applyConfirmation 传-1应清除映射', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '金额']);
    const m2 = cm.applyConfirmation(m, { department: -1 });
    Assert.equal(DataContract.resolveColumnIndex(m2, 'department'), -1);
  });

  testRunner.test('ColumnMapper - toHeaderPreference/fromHeaderPreference 往返一致', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['部门', '物品名称', '数量', '金额']);
    const pref = cm.toHeaderPreference(m);
    Assert.equal(pref.department, '部门');
    Assert.equal(pref.amount, '金额');
    // 列顺序变化时仍能恢复
    const m2 = cm.fromHeaderPreference(['金额', '部门', '物品名称', '数量'], pref);
    Assert.equal(m2.headers[DataContract.resolveColumnIndex(m2, 'department')], '部门');
    Assert.equal(m2.headers[DataContract.resolveColumnIndex(m2, 'amount')], '金额');
  });

  // ========================
  // 真实审计台账表头识别
  // ========================

  testRunner.test('ColumnMapper - 应识别"使用部门/办公用品名称/领用数量/金额(元)"真实台账表头', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['使用部门', '办公用品名称', '规格型号', '计量单位', '领用数量', '含税单价', '金额(元)', '领用日期']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), 0, '使用部门→部门');
    Assert.equal(DataContract.resolveColumnIndex(m, 'itemName'), 1, '办公用品名称→物品');
    Assert.equal(DataContract.resolveColumnIndex(m, 'specification'), 2);
    Assert.equal(DataContract.resolveColumnIndex(m, 'unit'), 3, '计量单位→单位');
    Assert.equal(DataContract.resolveColumnIndex(m, 'quantity'), 4, '领用数量→数量');
    Assert.equal(DataContract.resolveColumnIndex(m, 'unitPrice'), 5, '含税单价→单价');
    Assert.equal(DataContract.resolveColumnIndex(m, 'amount'), 6, '金额(元)→金额');
    Assert.equal(DataContract.resolveColumnIndex(m, 'date'), 7, '领用日期→日期');
  });

  testRunner.test('ColumnMapper - 应对全角括号/空格/斜杠后缀去噪匹配', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['申请部门', '项目名称', '规格/型号', '数量/个', '采购金额（元）', '开票日期']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), 0, '申请部门→部门');
    Assert.equal(DataContract.resolveColumnIndex(m, 'itemName'), 1, '项目名称→物品');
    Assert.equal(DataContract.resolveColumnIndex(m, 'specification'), 2, '规格/型号→规格');
    Assert.equal(DataContract.resolveColumnIndex(m, 'quantity'), 3, '数量/个→数量');
    Assert.equal(DataContract.resolveColumnIndex(m, 'amount'), 4, '采购金额（元）→金额');
    Assert.equal(DataContract.resolveColumnIndex(m, 'date'), 5, '开票日期→日期');
  });

  testRunner.test('ColumnMapper - "价税合计"应识别为金额', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['科室', '货物名称', '数量', '价税合计']);
    Assert.equal(DataContract.resolveColumnIndex(m, 'department'), 0, '科室→部门');
    Assert.equal(DataContract.resolveColumnIndex(m, 'amount'), 3, '价税合计→金额');
  });

  testRunner.test('ColumnMapper - denoise 应剥离单位/币种后缀', () => {
    const cm = new ColumnMapper();
    Assert.equal(cm.denoise('金额(元)'), '金额');
    Assert.equal(cm.denoise('采购金额（元）'), '采购金额');
    Assert.equal(cm.denoise('数量/个'), '数量');
    Assert.equal(cm.denoise('含税 单价'), '含税单价');
  });

  testRunner.test('ColumnMapper - 真实台账仍严格区分部门与计量单位', () => {
    const cm = new ColumnMapper();
    const m = cm.identify(['领用部门', '办公用品名称', '计量单位', '领用数量', '金额(元)']);
    const dept = DataContract.resolveColumnIndex(m, 'department');
    const unit = DataContract.resolveColumnIndex(m, 'unit');
    Assert.equal(dept, 0, '领用部门→部门');
    Assert.equal(unit, 2, '计量单位→单位');
    Assert.notEqual(dept, unit);
  });
}

window.registerColumnMapperTests = registerColumnMapperTests;
