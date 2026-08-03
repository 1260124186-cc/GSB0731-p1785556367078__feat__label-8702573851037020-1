/**
 * 对比分析模块单元测试
 * 测试 ComparisonModule 的多批次对比与预算占用
 */

function registerComparisonTests(testRunner) {

  function makeRecord(dept, batch, amount, quantity = 10, month = '2024-01') {
    return {
      recordId: `${batch}-${dept}-${Math.random().toString(36).substr(2, 5)}`,
      sourceFileId: 'F001',
      sourceFileName: `${batch}.csv`,
      batchLabel: batch,
      rowIndex: 1,
      department: dept,
      itemName: '打印纸',
      quantity,
      unitPrice: 0,
      amount,
      amountComputed: false,
      amountMissing: false,
      dateRaw: `${month}-15`,
      date: `${month}-15`,
      month
    };
  }

  // ========================
  // 多批次对比
  // ========================

  testRunner.test('compareByBatch - 应按批次聚合金额/数量/记录数', () => {
    const cmp = new ComparisonModule();
    const records = [
      makeRecord('人事部', '1月批次', 1000, 20, '2024-01'),
      makeRecord('财务部', '1月批次', 500, 10, '2024-01'),
      makeRecord('人事部', '2月批次', 2000, 30, '2024-02')
    ];

    const result = cmp.compareByBatch(records);

    Assert.equal(result.batchCount, 2);
    Assert.deepEqual(result.batchLabels, ['1月批次', '2月批次'], '应按月份排序批次');

    const b1 = result.batches[0];
    Assert.equal(b1.totalAmount, 1500);
    Assert.equal(b1.totalQuantity, 30);
    Assert.equal(b1.recordCount, 2);
    Assert.equal(b1.departmentCount, 2);
    Assert.equal(b1.firstMonth, '2024-01');
    Assert.isNull(b1.amountChange, '首个批次无环比');

    const b2 = result.batches[1];
    Assert.equal(b2.totalAmount, 2000);
    Assert.equal(b2.amountChange, 500, '环比变化 = 2000-1500');
    Assert.approximately(b2.amountChangeRate, 33.33, 0.01);
  });

  testRunner.test('compareByBatch - 应生成部门×批次矩阵', () => {
    const cmp = new ComparisonModule();
    const records = [
      makeRecord('人事部', '1月批次', 1000),
      makeRecord('人事部', '2月批次', 2000),
      makeRecord('财务部', '2月批次', 500)
    ];

    const result = cmp.compareByBatch(records);

    Assert.equal(result.departments.length, 2);
    // 人事部总额3000 > 财务部500，应排第一
    Assert.equal(result.departments[0].department, '人事部');
    Assert.equal(result.departments[0].total, 3000);
    // byBatch 顺序与 batchLabels 对齐
    Assert.deepEqual(result.departments[0].byBatch, [1000, 2000]);
    Assert.deepEqual(result.departments[1].byBatch, [0, 500], '无记录的批次应填0');
  });

  testRunner.test('compareByBatch - 无批次标签时应回退到文件名', () => {
    const cmp = new ComparisonModule();
    const r = makeRecord('人事部', '', 100);
    r.batchLabel = '';
    r.sourceFileName = '默认文件.csv';

    const result = cmp.compareByBatch([r]);
    Assert.equal(result.batches[0].batchLabel, '默认文件.csv');
  });

  // ========================
  // 预算占用
  // ========================

  testRunner.test('budgetUsage - 应正确分级 normal/warning/exceeded', () => {
    const cmp = new ComparisonModule();
    const records = [
      makeRecord('A部', '批次1', 500),
      makeRecord('B部', '批次1', 850),
      makeRecord('C部', '批次1', 1200)
    ];
    const budgets = { 'A部': 1000, 'B部': 1000, 'C部': 1000 };

    const result = cmp.budgetUsage(records, budgets);

    Assert.isTrue(result.hasBudget);
    Assert.equal(result.exceededCount, 1);
    Assert.equal(result.warningCount, 1);

    const byDept = {};
    result.items.forEach(i => { byDept[i.department] = i; });
    Assert.equal(byDept['A部'].level, 'normal', '50% 应为正常');
    Assert.equal(byDept['A部'].ratio, 50);
    Assert.equal(byDept['B部'].level, 'warning', '85% 应为接近上限');
    Assert.equal(byDept['C部'].level, 'exceeded', '120% 应为已超支');
    Assert.equal(byDept['C部'].remaining, -200);

    // 排序：超支在最前
    Assert.equal(result.items[0].level, 'exceeded');
  });

  testRunner.test('budgetUsage - 未设预算的部门应标记none', () => {
    const cmp = new ComparisonModule();
    const records = [makeRecord('A部', '批次1', 500), makeRecord('D部', '批次1', 300)];

    const result = cmp.budgetUsage(records, { 'A部': 1000 });

    const dDept = result.items.find(i => i.department === 'D部');
    Assert.equal(dDept.level, 'none');
    Assert.isNull(dDept.budget);
    Assert.isNull(dDept.ratio);
    Assert.equal(dDept.used, 300, '未设预算也要展示实际消费');
  });

  testRunner.test('budgetUsage - 有预算无消费的部门也应列出', () => {
    const cmp = new ComparisonModule();
    const records = [makeRecord('A部', '批次1', 500)];

    const result = cmp.budgetUsage(records, { 'A部': 1000, 'E部': 2000 });

    const eDept = result.items.find(i => i.department === 'E部');
    Assert.isNotNull(eDept, '设置了预算的部门即使无消费也应出现');
    Assert.equal(eDept.used, 0);
    Assert.equal(eDept.level, 'normal');
  });

  testRunner.test('budgetUsage - 完全无预算时 hasBudget 应为 false', () => {
    const cmp = new ComparisonModule();
    const records = [makeRecord('A部', '批次1', 500)];

    const result = cmp.budgetUsage(records, {});
    Assert.isFalse(result.hasBudget);
  });
}

window.registerComparisonTests = registerComparisonTests;
