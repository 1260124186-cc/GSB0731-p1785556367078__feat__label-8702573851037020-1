// 回归验证脚本：相似模板方案复用 + 双端导出契约 + 双端列识别口径
// 用法：node tests/regression-check.js（在 frontend-admin/src 目录下执行）
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = path.join(__dirname, '..', 'js');
const vbaDir = path.join(__dirname, '..', '..', 'vba');

const storage = {};
const sandbox = {
  console,
  localStorage: {
    getItem: k => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: k => { delete storage[k]; }
  }
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['utils/excel.js', 'modules/statistics.js', 'modules/dataset.js', 'modules/anomalies.js', 'modules/comparison.js', 'modules/plans.js', 'modules/export.js']) {
  vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), sandbox, { filename: f });
}

let failed = 0;
const t = (name, fn) => {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.log('FAIL', name, '->', e.message); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'assert failed'); };

// ===== 1. 相似模板方案复用（多文件导入场景） =====
vm.runInContext(`
  var store = new AnalysisPlanStore('regress_plans');
  var dm1 = new DatasetManager();
  var m1 = dm1.ingestRaw('一月标准.csv', [
    ['部门','物品名称','规格型号','单位','数量','单价','金额','采购日期'],
    ['人事部','打印纸','A4','箱',15,85,1275,'2024-01-15']
  ]);
  dm1.updateMapping(m1.fileId, {});
  store.save(store.createFromFileMeta('月度方案', dm1.getFileEntry(m1.fileId).meta, { '人事部': 5000 }));

  // 相似模板：列名相近 + 顺序不同 + 少列
  var dm2 = new DatasetManager();
  var m2 = dm2.ingestRaw('三月变体.csv', [
    ['品名','采购部门','采购数量','单价','总金额','日期'],
    ['鼠标','技术部',10,50,500,'2024-03-01']
  ]);
  var candidates = store.findSimilar(m2);
  var applied = candidates.length ? store.applyToFile(candidates[0].plan, m2) : null;
`, sandbox);

t('相似模板方案复用（列名相近+顺序不同+少列）', () => {
  const cands = vm.runInContext('candidates', sandbox);
  const applied = vm.runInContext('applied', sandbox);
  assert(cands.length === 1, '应有1个候选方案');
  assert(applied && applied.matchType === 'similar', '应为相似匹配');
  assert(applied.mapping.department === 1, `dept=${applied.mapping.department}`);
  assert(applied.mapping.itemName === 0, `item=${applied.mapping.itemName}`);
  assert(applied.mapping.quantity === 2, `qty=${applied.mapping.quantity}`);
  assert(applied.mapping.amount === 4, `amount=${applied.mapping.amount}`);
  // 应用后能走通完整合并+统计
  vm.runInContext(`
    dm2.updateMapping(m2.fileId, applied.mapping);
    var recs = dm2.mergeRecords();
    var statsRes = new StatisticsModule().analyze(dm2.createVirtualHandler(recs));
  `, sandbox);
  assert(vm.runInContext('statsRes.summary.totalAmount', sandbox) === 500, '统计应走通');
});

// ===== 2. 双端导出契约：工作表命名对齐 =====
const exportJs = fs.readFileSync(path.join(src, 'modules/export.js'), 'utf8');
const webSheets = [...exportJs.matchAll(/name: '([^']+)'/g)].map(m => m[1]);

const vbaFiles = ['Module_Main.bas', 'Module_DataProcess.bas', 'Module_ExportPackage.bas']
  .map(f => fs.readFileSync(path.join(vbaDir, f), 'utf8')).join('\n');

const expectedCommon = ['汇总统计', '部门金额统计', '部门数量统计', '物品分类统计', '异常记录', '来源文件', '方案摘要'];

t('双端工作表命名契约', () => {
  for (const name of expectedCommon) {
    assert(webSheets.includes(name), `Web 缺工作表 ${name}`);
    // VBA 侧表名可能以 ws.Name="x" 或参数字面量形式出现
    assert(vbaFiles.includes(`"${name}"`), `VBA 缺工作表 ${name}`);
  }
  // VBA 不应再出现旧命名
  assert(!vbaFiles.includes('"概览"'), 'VBA 不应再有"概览"');
  assert(!vbaFiles.includes('"Top物品统计"'), 'VBA 不应再有"Top物品统计"');
});

// ===== 2b. 双端字段级契约：来源文件表头 + 方案摘要行结构 =====
// Web 侧实际构建一个带方案的导出包，取真实输出字段
vm.runInContext(`
  var dmC = new DatasetManager();
  var mC = dmC.ingestRaw('一月.csv', [
    ['部门','物品名称','规格型号','单位','数量','单价','金额','采购日期'],
    ['人事部','打印纸','A4','箱',15,85,1275,'2024-01-15']
  ]);
  dmC.updateMapping(mC.fileId, {});
  var recsC = dmC.mergeRecords();
  var statsC = new StatisticsModule().analyze(dmC.createVirtualHandler(recsC));
  var storeC = new AnalysisPlanStore('regress_plans_contract');
  var planC = storeC.createFromFileMeta('契约方案', dmC.getFileEntry(mC.fileId).meta, {});
  var pkgC = new ExportModule().buildExportPackage({
    dataset: dmC, statsResult: statsC,
    anomalyReport: new AnomalyChecker().check(dmC),
    comparison: null, budgetUsage: null, plan: planC, chartSnapshots: []
  });
  var sheetsC = new ExportModule().getPackageSheets(pkgC);
  var webSourceHeaders = sheetsC.find(s => s.name === '来源文件').headers;
  var webPlanRows = sheetsC.find(s => s.name === '方案摘要').data.map(r => r[0]);
`, sandbox);

t('双端字段契约：来源文件表头逐列一致', () => {
  const webHeaders = vm.runInContext('webSourceHeaders', sandbox);
  // 解析 VBA CreateSourceFileSheet 的 headers = Array(...)
  const pkg = fs.readFileSync(path.join(vbaDir, 'Module_ExportPackage.bas'), 'utf8');
  const srcFn = pkg.slice(pkg.indexOf('Public Sub CreateSourceFileSheet'), pkg.indexOf('End Sub', pkg.indexOf('Public Sub CreateSourceFileSheet')));
  const arrMatch = srcFn.match(/headers = Array\(([^)]+)\)/);
  assert(arrMatch, 'VBA 来源文件表未找到 headers Array');
  const vbaHeaders = arrMatch[1].split(',').map(s => s.trim().replace(/^"|"$/g, ''));
  assert(JSON.stringify(vbaHeaders) === JSON.stringify(webHeaders),
    `表头不一致:\nVBA=${JSON.stringify(vbaHeaders)}\nWeb=${JSON.stringify(webHeaders)}`);
});

t('双端字段契约：方案摘要行结构一致', () => {
  const webRows = vm.runInContext('webPlanRows', sandbox);
  // 解析 VBA CreatePlanNoteSheet 的数据行标签序列（第4行起，跳过标题行与表头行）
  const pkg = fs.readFileSync(path.join(vbaDir, 'Module_ExportPackage.bas'), 'utf8');
  const planFn = pkg.slice(pkg.indexOf('Public Sub CreatePlanNoteSheet'), pkg.indexOf('End Sub', pkg.indexOf('Public Sub CreatePlanNoteSheet')));
  const vbaRows = [...planFn.matchAll(/ws\.Cells\(([4-9]|\d{2,}), 1\)\.Value = "([^"]+)"/g)].map(m => m[2]);
  // Web 无预算时行 = 方案名称/模板文件/更新时间/列映射×8/规则×2；VBA 额外带一行"说明"
  assert(JSON.stringify(vbaRows.slice(0, webRows.length)) === JSON.stringify(webRows),
    `行结构不一致:\nVBA=${JSON.stringify(vbaRows)}\nWeb=${JSON.stringify(webRows)}`);
  // 列映射标签必须是中文标签而非英文 key
  assert(webRows.includes('列映射 部门'), 'Web 方案摘要应使用中文标签"列映射 部门"');
  assert(!webRows.some(r => r === '列映射 department'), 'Web 方案摘要不应使用英文 key');

  // 未保存方案（session 摘要）时行结构同样要与 VBA 对齐（含说明行）
  const sessionRows = vm.runInContext(`
    (function() {
      var pkgS = new ExportModule().buildExportPackage({
        dataset: dmC, statsResult: statsC,
        anomalyReport: new AnomalyChecker().check(dmC),
        comparison: null, budgetUsage: null, plan: null,
        budgets: {}, options: { mismatchToleranceRatio: 0.01, mismatchToleranceAbs: 1 },
        chartSnapshots: []
      });
      return new ExportModule().getPackageSheets(pkgS).find(s => s.name === '方案摘要').data.map(r => r[0]);
    })();
  `, sandbox);
  assert(JSON.stringify(vbaRows) === JSON.stringify(sessionRows),
    `session 摘要行结构与 VBA 不一致:\nVBA=${JSON.stringify(vbaRows)}\nWeb(session)=${JSON.stringify(sessionRows)}`);
});

// ===== 3. 双端列识别口径：VBA ElseIf 链与 Web identifyColumns 逐字段对齐 =====
t('双端列识别口径（关键词集合对齐）', () => {
  const main = fs.readFileSync(path.join(vbaDir, 'Module_Main.bas'), 'utf8');
  // 抽取 DetectColumnMapping 函数体
  const fn = main.slice(main.indexOf('Private Function DetectColumnMapping'), main.indexOf('End Function', main.indexOf('Private Function DetectColumnMapping')));
  const fieldKeywords = {
    department: ['部门', '所属部门', '采购部门', 'department'],
    itemName: ['物品名称', '品名', '名称', '物品', 'item', 'name'],
    quantity: ['数量', '采购数量', 'qty', 'quantity'],
    unitPrice: ['单价', '价格', 'price'],
    amount: ['金额', '合计', '总价', '总金额', 'amount', 'total'],
    date: ['日期', '采购日期', '时间', 'date'],
    unit: ['单位', '计量单位'],
    specification: ['规格', '型号', '规格型号']
  };
  for (const [field, kws] of Object.entries(fieldKeywords)) {
    for (const kw of kws) {
      assert(fn.includes(`"${kw}"`), `VBA 列识别缺少 [${field}] 关键词 "${kw}"`);
    }
  }
  // 旧 bug 模式不应存在：部门判定块中不得把"单位"列当作部门
  const deptStart = fn.indexOf('If headerValue = "部门"');
  const deptEnd = fn.indexOf('g_ColDepartment = j');
  const deptBlock = fn.slice(deptStart, deptEnd);
  assert(!deptBlock.includes('headerValue = "单位"'), '部门判定块不应再包含"单位"列判定');
});

// ===== 4. Web 端同口径对照：identifyColumns 与 VBA 同关键词 =====
t('Web identifyColumns 与 VBA 同关键词集', () => {
  const m = vm.runInContext(`
    new StatisticsModule().identifyColumns(['部门','物品名称','规格型号','单位','数量','单价','金额','采购日期']);
  `, sandbox);
  assert(m.department === 0 && m.unit === 3 && m.amount === 6, 'Web 基线');
  // "单位"不应被认成部门（与 VBA 修复点同口径）
  const m2 = vm.runInContext(`
    new StatisticsModule().identifyColumns(['单位','物品名称','数量','金额']);
  `, sandbox);
  assert(m2.department === -1 && m2.unit === 0, '单位≠部门');
});

console.log(failed === 0 ? 'ALL REGRESSION PASS' : `${failed} FAILED`);
process.exitCode = failed ? 1 : 0;
