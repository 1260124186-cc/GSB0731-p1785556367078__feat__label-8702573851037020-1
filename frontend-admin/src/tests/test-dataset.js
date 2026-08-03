/**
 * 数据集管理模块单元测试
 * 测试 DatasetManager 的多文件导入、列映射、标准记录合并
 */

function registerDatasetTests(testRunner) {

  // 构造与 sample CSV 结构一致的原始数据（标题行 + 统计日期行 + 空白行）
  function makeSampleRaw() {
    return [
      ['年度办公用品采购汇总单'],
      ['统计日期：2024年12月18日'],
      ['', '', '', '', '', '', '', ''],
      ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期'],
      ['人事部', '打印纸', 'A4 70g', '箱', 15, 85, 1275, '2024-01-15'],
      ['', '', '', '', '', '', '', ''],
      ['人事部', '签字笔', '0.5mm黑色', '盒', 30, 12, 360, '2024-01-20'],
      ['财务部', '计算器', '科学型', '个', 8, 68, 544, '2024-02-15']
    ];
  }

  // ========================
  // 测试：多文件导入与清洗
  // ========================

  testRunner.test('ingestRaw - 应跳过标题行并清理空白行', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('文件A.csv', makeSampleRaw());

    Assert.equal(meta.fileName, '文件A.csv');
    Assert.equal(meta.rowCount, 3, '应有3条有效数据');
    Assert.equal(meta.headers[0], '部门', '表头应正确识别');
    Assert.isTrue(meta.blankRowsRemoved >= 2, '应记录清理的空白行数');
  });

  testRunner.test('ingestRaw - 应自动生成文件元信息', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('一季度采购.csv', makeSampleRaw());

    Assert.isNotNull(meta.fileId);
    Assert.equal(meta.sourceLabel, '一季度采购', '来源标签应默认取文件名（去扩展名）');
    Assert.equal(meta.batchLabel, '一季度采购');
    Assert.equal(meta.dataVersion, 'v1');
    Assert.isFalse(meta.mappingConfirmed, '映射默认未确认');
  });

  testRunner.test('ingestRaw - 列名不同的文件应各自识别映射', () => {
    const dm = new DatasetManager();
    dm.ingestRaw('标准列.csv', makeSampleRaw());

    // 第二份文件使用不同列名
    const raw2 = [
      ['采购部门', '品名', '采购数量', '单价', '合计', '日期'],
      ['技术部', '鼠标', 10, 50, 500, '2024-03-01'],
      ['技术部', '键盘', 5, 120, 600, '2024-03-02']
    ];
    const meta2 = dm.ingestRaw('变体列.csv', raw2);

    Assert.equal(meta2.mapping.department, 0, '应识别"采购部门"');
    Assert.equal(meta2.mapping.itemName, 1, '应识别"品名"');
    Assert.equal(meta2.mapping.quantity, 2, '应识别"采购数量"');
    Assert.equal(meta2.mapping.amount, 4, '应识别"合计"');
    Assert.equal(meta2.mapping.unit, -1, '无单位列应为-1，且不应误认部门列');
  });

  // ========================
  // 测试：元信息更新
  // ========================

  testRunner.test('updateMeta - 应更新来源标签/期间/备注/版本', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('文件A.csv', makeSampleRaw());

    dm.updateMeta(meta.fileId, {
      sourceLabel: '行政采购',
      periodStart: '2024-01-01',
      periodEnd: '2024-03-31',
      batchNote: '第一批',
      dataVersion: 'v2'
    });

    const updated = dm.getFileEntry(meta.fileId).meta;
    Assert.equal(updated.sourceLabel, '行政采购');
    Assert.equal(updated.batchLabel, '行政采购', '未显式设置批次时应跟随来源标签');
    Assert.equal(updated.periodStart, '2024-01-01');
    Assert.equal(updated.periodEnd, '2024-03-31');
    Assert.equal(updated.batchNote, '第一批');
    Assert.equal(updated.dataVersion, 'v2');
  });

  // ========================
  // 测试：列映射确认
  // ========================

  testRunner.test('updateMapping - 手动微调后应标记为已确认', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('文件A.csv', makeSampleRaw());

    // 模拟用户把"单位"误识别修正
    dm.updateMapping(meta.fileId, { unit: 3, department: 0 });

    const updated = dm.getFileEntry(meta.fileId).meta;
    Assert.isTrue(updated.mappingConfirmed);
    Assert.equal(updated.mapping.unit, 3);
    Assert.equal(updated.mapping.department, 0, '部门列不应受单位列调整影响');
    Assert.equal(updated.status, 'mapped');
  });

  testRunner.test('allMappingsConfirmed - 所有文件确认后才返回true', () => {
    const dm = new DatasetManager();
    const m1 = dm.ingestRaw('A.csv', makeSampleRaw());
    dm.ingestRaw('B.csv', makeSampleRaw());

    Assert.isFalse(dm.allMappingsConfirmed());

    dm.updateMapping(m1.fileId, {});
    Assert.isFalse(dm.allMappingsConfirmed(), '还有一个文件未确认');

    dm.files.forEach(f => dm.updateMapping(f.meta.fileId, {}));
    Assert.isTrue(dm.allMappingsConfirmed());
  });

  // ========================
  // 测试：标准记录合并
  // ========================

  testRunner.test('mergeRecords - 多文件应合并为统一标准记录', () => {
    const dm = new DatasetManager();
    const m1 = dm.ingestRaw('一月.csv', makeSampleRaw(), { batchLabel: '1月批次' });

    const raw2 = [
      ['采购部门', '品名', '采购数量', '单价', '合计', '日期'],
      ['技术部', '鼠标', 10, 50, 500, '2024-03-01']
    ];
    const m2 = dm.ingestRaw('三月.csv', raw2, { batchLabel: '3月批次' });

    dm.updateMapping(m1.fileId, {});
    dm.updateMapping(m2.fileId, {});

    const records = dm.mergeRecords();
    Assert.equal(records.length, 4, '应合并 3+1 条记录');

    const r = records[0];
    Assert.equal(r.department, '人事部');
    Assert.equal(r.itemName, '打印纸');
    Assert.equal(r.quantity, 15);
    Assert.equal(r.amount, 1275);
    Assert.equal(r.month, '2024-01');
    Assert.equal(r.date, '2024-01-15');
    Assert.equal(r.batchLabel, '1月批次');
    Assert.equal(r.sourceFileName, '一月.csv');
    Assert.equal(r.rowIndex, 1);

    const r2 = records[3];
    Assert.equal(r2.department, '技术部', '变体列名文件应正确取部门');
    Assert.equal(r2.amount, 500, '变体列名文件应正确取金额');
    Assert.equal(r2.batchLabel, '3月批次');
  });

  testRunner.test('mergeRecords - 无金额列时应按数量×单价推算', () => {
    const dm = new DatasetManager();
    const raw = [
      ['部门', '物品名称', '数量', '单价'],
      ['人事部', '打印纸', 10, 50]
    ];
    const meta = dm.ingestRaw('无金额.csv', raw);
    dm.updateMapping(meta.fileId, {});

    const records = dm.mergeRecords();
    Assert.equal(records[0].amount, 500);
    Assert.isTrue(records[0].amountComputed, '应标记为推算金额');
    Assert.isFalse(records[0].amountMissing);
  });

  testRunner.test('mergeRecords - 金额为空且无法推算时应标记缺失', () => {
    const dm = new DatasetManager();
    const raw = [
      ['部门', '物品名称', '数量', '金额'],
      ['人事部', '打印纸', 10, '']
    ];
    const meta = dm.ingestRaw('空金额.csv', raw);
    dm.updateMapping(meta.fileId, {});

    const records = dm.mergeRecords();
    Assert.isTrue(records[0].amountMissing, '无单价可推算时应标记金额缺失');
  });

  // ========================
  // 测试：虚拟handler与现有统计口径衔接
  // ========================

  testRunner.test('createVirtualHandler - 应能直接驱动 StatisticsModule.analyze', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('一月.csv', makeSampleRaw());
    dm.updateMapping(meta.fileId, {});
    const records = dm.mergeRecords();

    const handler = dm.createVirtualHandler(records);
    const stats = new StatisticsModule();
    const result = stats.analyze(handler);

    // 总金额 1275+360+544 = 2179
    Assert.equal(result.summary.totalAmount, 2179);
    Assert.equal(result.summary.departmentCount, 2);
    Assert.equal(result.monthlyData.labels.length, 2, '应有2024-01和2024-02两个月');
  });

  // ========================
  // 测试：表头签名
  // ========================

  testRunner.test('headerSignature - 同模板文件签名应一致', () => {
    const dm = new DatasetManager();
    const m1 = dm.ingestRaw('A.csv', makeSampleRaw());
    const m2 = dm.ingestRaw('B.csv', makeSampleRaw());

    Assert.equal(m1.headerSignature, m2.headerSignature);
  });

  // ========================
  // 测试：来源文件摘要（导出契约）
  // ========================

  testRunner.test('getFileSummaries - 应输出契约字段且不含内部引用', () => {
    const dm = new DatasetManager();
    const meta = dm.ingestRaw('一月.csv', makeSampleRaw(), { batchNote: '首批' });
    dm.updateMapping(meta.fileId, {});

    const summaries = dm.getFileSummaries();
    Assert.equal(summaries.length, 1);
    const s = summaries[0];
    Assert.equal(s.fileName, '一月.csv');
    Assert.equal(s.batchNote, '首批');
    Assert.equal(s.rowCount, 3);
    Assert.equal(s.mapping.department, '部门', '摘要中的映射应为列名');
    Assert.equal(s.mapping.amount, '金额');
    Assert.isTrue(s.handler === undefined, '摘要不应包含handler');
  });

  // ========================
  // 测试：日期与数字解析
  // ========================

  testRunner.test('parseDateValue - 应支持多种日期格式', () => {
    Assert.deepEqual(DatasetManager.parseDateValue('2024-03-15'), { iso: '2024-03-15', month: '2024-03' });
    Assert.deepEqual(DatasetManager.parseDateValue('2024/6/5'), { iso: '2024-06-05', month: '2024-06' });
    Assert.equal(DatasetManager.parseDateValue('2024年11月').month, '2024-11');
    Assert.equal(DatasetManager.parseDateValue(45000).month.startsWith('2023-'), true);
    Assert.deepEqual(DatasetManager.parseDateValue(''), { iso: null, month: null });
    Assert.deepEqual(DatasetManager.parseDateValue('abc'), { iso: null, month: null });
  });

  testRunner.test('isNumericValue - 应区分真空与非数字', () => {
    Assert.isTrue(DatasetManager.isNumericValue(100));
    Assert.isTrue(DatasetManager.isNumericValue('1,000'));
    Assert.isFalse(DatasetManager.isNumericValue(''));
    Assert.isFalse(DatasetManager.isNumericValue('abc'));
    Assert.isFalse(DatasetManager.isNumericValue(null));
  });

  // ========================
  // 测试：移除文件
  // ========================

  testRunner.test('removeFile - 移除后记录需重新合并', () => {
    const dm = new DatasetManager();
    const m1 = dm.ingestRaw('A.csv', makeSampleRaw());
    dm.ingestRaw('B.csv', makeSampleRaw());
    dm.files.forEach(f => dm.updateMapping(f.meta.fileId, {}));
    dm.mergeRecords();
    Assert.equal(dm.records.length, 6);

    dm.removeFile(m1.fileId);
    Assert.equal(dm.files.length, 1);
    Assert.equal(dm.records.length, 0, '移除文件后合并记录应失效');
  });
}

window.registerDatasetTests = registerDatasetTests;
