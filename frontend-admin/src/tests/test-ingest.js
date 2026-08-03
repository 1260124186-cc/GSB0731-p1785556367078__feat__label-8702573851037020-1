/**
 * 多文件导入合并 单元测试
 * 覆盖：标准记录转换、金额兜底、月份归一化、时间范围推断、多文件合并、
 *       来源标签同步、重映射
 * 说明：readFile 依赖浏览器 File，此处直接测试可单测的纯转换/合并逻辑。
 */
function registerIngestTests(testRunner) {

  function mockHandler() {
    return {
      parseNumber: (v) => {
        if (typeof v === 'number') return v;
        if (v == null) return 0;
        const n = parseFloat(String(v).replace(/[,，￥$]/g, '').trim());
        return isNaN(n) ? 0 : n;
      }
    };
  }

  testRunner.test('Ingest - toStandardRecords 应正确转换标准记录', () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '物品名称', '数量', '单价', '金额', '采购日期']);
    const meta = DataContract.createSourceFileMeta({ fileName: 'a.csv', sourceLabel: '总部' });
    const cleanedData = [
      ['人事部', '打印纸', 10, 85, 850, '2024-01-15'],
      ['财务部', '计算器', 5, 68, 340, '2024-02-20']
    ];
    const recs = ing.toStandardRecords({ handler: mockHandler(), cleanedData, mapping, meta });
    Assert.equal(recs.length, 2);
    Assert.equal(recs[0].department, '人事部');
    Assert.equal(recs[0].amount, 850);
    Assert.equal(recs[0].month, '2024-01');
    Assert.equal(recs[0].sourceLabel, '总部', '应带上来源标签');
    Assert.equal(recs[0].fileId, meta.fileId, '应带上文件溯源');
  });

  testRunner.test('Ingest - 无金额列时应用 数量×单价 兜底', () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '物品名称', '数量', '单价']); // 无金额
    const meta = DataContract.createSourceFileMeta({ fileName: 'b.csv' });
    const recs = ing.toStandardRecords({
      handler: mockHandler(),
      cleanedData: [['技术部', '鼠标', 10, 50]],
      mapping, meta
    });
    Assert.equal(recs[0].amount, 500, '10*50=500');
  });

  testRunner.test('Ingest - parseMonth 与 statistics 同口径', () => {
    const ing = new IngestModule();
    Assert.equal(ing.parseMonth('2024-03-15'), '2024-03');
    Assert.equal(ing.parseMonth('2024/06/20'), '2024-06');
    Assert.equal(ing.parseMonth('2024年11月'), '2024-11');
    Assert.isNull(ing.parseMonth(''));
    Assert.isNull(ing.parseMonth(null));
  });

  testRunner.test('Ingest - inferTimeRange 应推断起止月份', () => {
    const ing = new IngestModule();
    const recs = [
      DataContract.createStandardRecord({ month: '2024-05' }),
      DataContract.createStandardRecord({ month: '2024-01' }),
      DataContract.createStandardRecord({ month: '2024-08' })
    ];
    const range = ing.inferTimeRange(recs);
    Assert.equal(range.start, '2024-01');
    Assert.equal(range.end, '2024-08');
  });

  testRunner.test('Ingest - merge 应合并多文件记录', () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '物品名称', '数量', '金额']);
    const meta1 = DataContract.createSourceFileMeta({ fileName: '1.csv', sourceLabel: '华东' });
    const meta2 = DataContract.createSourceFileMeta({ fileName: '2.csv', sourceLabel: '华南' });
    // 手动塞入 files（绕过 readFile）
    ing.files.push({
      meta: meta1, mapping,
      records: ing.toStandardRecords({ handler: mockHandler(), cleanedData: [['A部', '纸', 1, 100]], mapping, meta: meta1 }),
      handler: mockHandler()
    });
    ing.files.push({
      meta: meta2, mapping,
      records: ing.toStandardRecords({ handler: mockHandler(), cleanedData: [['B部', '笔', 2, 200]], mapping, meta: meta2 }),
      handler: mockHandler()
    });
    const merged = ing.merge();
    Assert.equal(merged.fileCount, 2);
    Assert.equal(merged.totalRows, 2);
    Assert.equal(merged.records[0].sourceLabel, '华东');
    Assert.equal(merged.records[1].sourceLabel, '华南');
  });

  testRunner.test('Ingest - updateMeta 应同步溯源到记录', () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    const mapping = cm.identify(['部门', '金额']);
    const meta = DataContract.createSourceFileMeta({ fileName: 'x.csv', sourceLabel: '旧' });
    ing.files.push({
      meta, mapping,
      records: ing.toStandardRecords({ handler: mockHandler(), cleanedData: [['A部', 100]], mapping, meta }),
      handler: mockHandler()
    });
    ing.updateMeta(meta.fileId, { sourceLabel: '新来源', batchNote: 'Q1' });
    Assert.equal(ing.getFile(meta.fileId).meta.sourceLabel, '新来源');
    Assert.equal(ing.getFile(meta.fileId).records[0].sourceLabel, '新来源', '记录应同步');
    Assert.equal(ing.getFile(meta.fileId).records[0].batchNote, 'Q1');
  });

  testRunner.test('Ingest - remapFile 应按新映射重算记录', () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    // 初始未识别到部门（列名怪异）
    const mapping = cm.identify(['列1', '列2']);
    const meta = DataContract.createSourceFileMeta({ fileName: 'y.csv' });
    const handler = mockHandler();
    handler.cleanedData = [['研发部', 300]];
    ing.files.push({
      meta, mapping,
      records: ing.toStandardRecords({ handler, cleanedData: handler.cleanedData, mapping, meta }),
      handler
    });
    Assert.equal(ing.getFile(meta.fileId).records[0].department, '', '初始识别不到部门');
    const fixed = cm.applyConfirmation(mapping, { department: 0, amount: 1 });
    ing.remapFile(meta.fileId, fixed);
    Assert.equal(ing.getFile(meta.fileId).records[0].department, '研发部', '重映射后应识别');
    Assert.equal(ing.getFile(meta.fileId).records[0].amount, 300);
  });

  // ========================
  // 导入即复用多模板（命中模板接进主链路）
  // ========================

  // 用受控 readOne 桩，避免依赖浏览器 File/FileReader/XLSX，Node 与浏览器均可跑
  function stubReadOne(ing, headers, cleanedData) {
    ing.readOne = async () => ({
      handler: mockHandler(),
      headers,
      cleanedData,
      rawRowCount: cleanedData.length,
      headerRowIndex: 0
    });
  }

  testRunner.test('Ingest - importFile 传入 template 应按该模板恢复列映射', async () => {
    const ing = new IngestModule();
    const cm = new ColumnMapper();
    // 变体表头：与"标准版"字段名不同
    const variantHeaders = ['使用部门', '办公用品名称', '领用数量', '金额(元)'];
    stubReadOne(ing, variantHeaders, [['研发部', '打印纸', 10, 850]]);

    // 命中的模板：按变体表头文本记录的偏好
    const template = DataContract.createHeaderTemplate({
      name: '变体版',
      headerSignature: variantHeaders.slice().sort(),
      fieldMappingByHeader: { department: '使用部门', itemName: '办公用品名称', quantity: '领用数量', amount: '金额(元)' }
    });

    const entry = await ing.importFile({ rawFile: { name: 'v.csv' }, mapper: cm, template });
    Assert.equal(DataContract.resolveColumnIndex(entry.mapping, 'department'), 0, '使用部门→部门');
    Assert.equal(DataContract.resolveColumnIndex(entry.mapping, 'amount'), 3, '金额(元)→金额');
    Assert.equal(entry.records[0].department, '研发部');
    Assert.equal(entry.records[0].amount, 850);
  });

  testRunner.test('Ingest - 导入即复用：多模板方案里变体文件应命中第二套模板', async () => {
    // 构造含两套模板的方案：标准版 + 变体版
    const pm = new ProfileModule('__ingest_reuse_test__' + Math.random().toString(36).slice(2));
    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm, templateName: '标准版' });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({
      name: '变体版',
      mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']),
      mapper: cm
    }));
    const profile = pm.get(p.profileId);

    // 模拟主链路：按变体表头挑模板，再传给 importFile
    const variantHeaders = ['使用部门', '办公用品名称', '领用数量', '金额(元)'];
    const match = pm.matchTemplate(profile, variantHeaders);
    Assert.equal(match.template.name, '变体版', '应命中变体版模板');

    const ing = new IngestModule();
    stubReadOne(ing, variantHeaders, [['行政部', '文件夹', 50, 400]]);
    const entry = await ing.importFile({ rawFile: { name: 'v.csv' }, mapper: cm, profile, template: match.template });

    Assert.equal(DataContract.resolveColumnIndex(entry.mapping, 'department'), 0, '按变体模板→使用部门为部门');
    Assert.equal(DataContract.resolveColumnIndex(entry.mapping, 'amount'), 3, '按变体模板→金额(元)为金额');
    Assert.equal(entry.records[0].department, '行政部');
    Assert.equal(entry.records[0].amount, 400);
  });

  testRunner.test('Ingest - 仅传 profile(不传 template) 应自动挑最匹配模板恢复', async () => {
    const pm = new ProfileModule('__ingest_auto_test__' + Math.random().toString(36).slice(2));
    // 让 importFile 内部能取到 profileModule（浏览器为全局；此处显式挂到 window 兜底）
    const prevPM = (typeof window !== 'undefined') ? window.profileModule : undefined;
    if (typeof window !== 'undefined') window.profileModule = pm;

    const cm = new ColumnMapper();
    const p = pm.buildProfile({ name: '台账', mapping: cm.identify(['部门', '物品名称', '数量', '金额']), mapper: cm, templateName: '标准版' });
    pm.save(p);
    pm.addTemplate(p.profileId, pm.buildTemplate({
      name: '变体版', mapping: cm.identify(['使用部门', '办公用品名称', '领用数量', '金额(元)']), mapper: cm
    }));
    const profile = pm.get(p.profileId);

    const ing = new IngestModule();
    const variantHeaders = ['使用部门', '办公用品名称', '领用数量', '金额(元)'];
    stubReadOne(ing, variantHeaders, [['市场部', '名片', 100, 2500]]);
    const entry = await ing.importFile({ rawFile: { name: 'v.csv' }, mapper: cm, profile });

    Assert.equal(entry.records[0].department, '市场部', '自动挑变体模板恢复成功');
    Assert.equal(entry.records[0].amount, 2500);

    if (typeof window !== 'undefined') window.profileModule = prevPM;
  });
}

window.registerIngestTests = registerIngestTests;
