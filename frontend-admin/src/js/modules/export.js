/**
 * 导出模块
 * 处理统计结果的导出功能
 */

class ExportModule {
  constructor() {
    this.exportHistory = [];
  }

  /**
   * 导出统计结果到Excel
   * @param {Object} statisticsResult - 统计结果
   * @param {string} filename - 文件名
   */
  exportToExcel(statisticsResult, filename = '办公用品采购统计结果.xlsx') {
    if (!statisticsResult) {
      ElMessage.error('没有可导出的统计结果');
      return;
    }

    const reportData = window.statisticsModule.generateReportData();
    if (!reportData) {
      ElMessage.error('生成报告数据失败');
      return;
    }

    try {
      window.excelHandler.exportMultipleSheets(reportData.sheets, filename);

      // 记录导出历史
      this.exportHistory.push({
        filename,
        timestamp: new Date().toISOString(),
        type: 'excel'
      });
    } catch (error) {
      console.error('导出失败:', error);
      ElMessage.error('导出失败: ' + error.message);
    }
  }

  /**
   * 导出图表为图片
   * @param {string} chartId - 图表容器ID
   * @param {string} filename - 文件名
   */
  exportChartAsImage(chartId, filename = 'chart.png') {
    const imageData = window.chartManager.getChartImage(chartId);
    if (!imageData) {
      ElMessage.error('获取图表图片失败');
      return;
    }

    // 创建下载链接
    const link = document.createElement('a');
    link.download = filename;
    link.href = imageData;
    link.click();

    ElMessage.success('图表导出成功！');
  }

  /**
   * 导出所有图表
   * @param {Array} chartIds - 图表ID数组
   * @param {string} prefix - 文件名前缀
   */
  exportAllCharts(chartIds, prefix = '统计图表') {
    let successCount = 0;

    chartIds.forEach((id, index) => {
      const imageData = window.chartManager.getChartImage(id);
      if (imageData) {
        setTimeout(() => {
          const link = document.createElement('a');
          link.download = `${prefix}_${index + 1}.png`;
          link.href = imageData;
          link.click();
        }, index * 500); // 延迟下载，避免浏览器阻止
        successCount++;
      }
    });

    if (successCount > 0) {
      ElMessage.success(`成功导出 ${successCount} 个图表`);
    }
  }

  /**
   * 导出为PDF（简单实现，使用浏览器打印）
   */
  exportToPDF() {
    // 隐藏不需要打印的元素
    const style = document.createElement('style');
    style.id = 'print-style';
    style.textContent = `
      @media print {
        .app-header,
        .action-buttons,
        .el-button,
        .upload-area,
        .toolbar {
          display: none !important;
        }
        .chart-container {
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `;
    document.head.appendChild(style);

    // 调用打印
    window.print();

    // 移除样式
    setTimeout(() => {
      style.remove();
    }, 1000);
  }

  /**
   * 导出数据为JSON
   * @param {Object} data - 要导出的数据
   * @param {string} filename - 文件名
   */
  exportToJSON(data, filename = 'statistics_data.json') {
    try {
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      
      // 延迟移除和释放
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 100);
      
      ElMessage.success('JSON数据导出成功！');
    } catch (error) {
      console.error('JSON导出失败:', error);
      ElMessage.error('JSON导出失败：' + error.message);
    }
  }

  /**
   * 导出数据为CSV
   * @param {Array} headers - 表头
   * @param {Array} data - 数据
   * @param {string} filename - 文件名
   */
  exportToCSV(headers, data, filename = 'data.csv') {
    const BOM = '\uFEFF'; // UTF-8 BOM
    let csv = BOM;

    // 添加表头
    csv += headers.map(h => this.escapeCSV(h)).join(',') + '\n';

    // 添加数据行
    for (const row of data) {
      csv += row.map(cell => this.escapeCSV(cell)).join(',') + '\n';
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.click();

    URL.revokeObjectURL(url);
    ElMessage.success('CSV数据导出成功！');
  }

  /**
   * CSV字段转义
   */
  escapeCSV(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  /**
   * 复制到剪贴板
   * @param {string} text - 要复制的文本
   */
  async copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      ElMessage.success('已复制到剪贴板');
    } catch (error) {
      // 降级方案
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      ElMessage.success('已复制到剪贴板');
    }
  }

  /**
   * 生成分享链接（将数据编码到URL）
   * @param {Object} data - 要分享的数据摘要
   */
  generateShareLink(data) {
    const summary = {
      totalAmount: data.summary?.totalAmount,
      totalQuantity: data.summary?.totalQuantity,
      departmentCount: data.summary?.departmentCount,
      timestamp: new Date().toISOString()
    };

    const encoded = btoa(encodeURIComponent(JSON.stringify(summary)));
    const url = `${window.location.origin}${window.location.pathname}?data=${encoded}`;

    this.copyToClipboard(url);
    return url;
  }

  /**
   * 未命中已保存方案时，从本次会话配置合成方案摘要：
   * 取第一个已确认映射文件的列映射 + 当前预算 + 异常判定规则
   * @returns {Object|null} 与 AnalysisPlanStore.summarize 同构的摘要
   */
  buildSessionPlanSummary(dataset, budgets = {}, options = {}) {
    if (!dataset) return null;
    const summaries = dataset.getFileSummaries();
    const first = summaries.find(f => f.mappingConfirmed) || summaries[0];
    if (!first) return null;
    return {
      planId: null,
      name: '（未保存方案）',
      templateFileName: first.fileName,
      updatedAt: new Date().toISOString(),
      source: 'session',                            // 来源：本次会话配置
      mapping: { ...first.mapping },                // fieldKey -> 列名
      budgets: { ...budgets },
      options: { ...options }
    };
  }

  /**
   * 构建完整导出结果包（数据契约：ExportPackage）
   * Web 版以此结构导出 JSON；Excel 导出由 getPackageSheets 转成多工作表；
   * VBA 版不支持 JSON，采用同名工作表结构保持一致（见 vba/README）
   *
   * @param {Object} input
   *   dataset        - DatasetManager 实例（来源文件摘要）
   *   statsResult    - StatisticsModule 分析结果
   *   anomalyReport  - AnomalyChecker 检查结果
   *   comparison     - 多批次对比结果（可空）
   *   budgetUsage    - 部门预算占用结果（可空）
   *   plan           - AnalysisPlan（可空；为空时用 budgets/options 合成会话摘要）
   *   budgets        - 当前部门预算（合成会话摘要用）
   *   options        - 异常判定规则（合成会话摘要用）
   *   chartSnapshots - 图表快照数组（可空）
   * @returns {Object} ExportPackage
   */
  buildExportPackage({ dataset, statsResult, anomalyReport, comparison, budgetUsage, plan, budgets, options, chartSnapshots }) {
    // 方案摘要稳定导出：命中已保存方案用 saved 摘要，否则用本次会话配置合成
    const planSummary = plan
      ? window.analysisPlanStore.summarize(plan)
      : this.buildSessionPlanSummary(dataset, budgets, options);
    return {
      // —— 契约：导出结果包 ——
      packageVersion: '1.0',
      platform: 'web',
      exportedAt: new Date().toISOString(),
      sourceFiles: dataset ? dataset.getFileSummaries() : [],
      plan: planSummary,
      summary: statsResult ? statsResult.summary : null,
      views: {
        departmentAmount: statsResult ? statsResult.departmentAmount : null,
        departmentQuantity: statsResult ? statsResult.departmentQuantity : null,
        categoryData: statsResult ? statsResult.categoryData : null,
        monthlyData: statsResult ? statsResult.monthlyData : null,
        batchComparison: comparison || null,
        budgetUsage: budgetUsage || null
      },
      anomalies: anomalyReport || null,
      chartSnapshots: chartSnapshots || []
    };
  }

  /**
   * 收集图表快照信息（当前已渲染的图表）
   * @param {Array} chartDefs - [{id, title}]
   * @param {boolean} includeImage - 是否内嵌 PNG dataURL（JSON 包用）
   */
  collectChartSnapshots(chartDefs, includeImage = false) {
    const snapshots = [];
    for (const def of chartDefs) {
      const dataUrl = window.chartManager ? window.chartManager.getChartImage(def.id) : null;
      const snap = {
        chartId: def.id,
        title: def.title || def.id,
        type: 'image/png',
        captured: !!dataUrl,
        capturedAt: new Date().toISOString()
      };
      if (includeImage && dataUrl) {
        snap.dataUrl = dataUrl;
      }
      snapshots.push(snap);
    }
    return snapshots;
  }

  /**
   * 把导出包转换为多工作表结构（纯函数，供测试与 Excel 导出共用）
   * 工作表命名与 VBA 版导出包保持一致
   * @param {Object} pkg - ExportPackage
   * @returns {Array} [{name, headers, data}]
   */
  getPackageSheets(pkg) {
    const sheets = [];

    // 1. 汇总统计
    const s = pkg.summary || {};
    sheets.push({
      name: '汇总统计',
      headers: ['统计项', '数值'],
      data: [
        ['采购总金额', s.totalAmount ?? 0],
        ['采购总数量', s.totalQuantity ?? 0],
        ['采购记录数', s.totalItems ?? 0],
        ['涉及部门数', s.departmentCount ?? 0],
        ['物品种类数', s.categoryCount ?? 0],
        ['导出时间', pkg.exportedAt],
        ['来源文件数', pkg.sourceFiles.length],
        ['异常记录数', pkg.anomalies ? pkg.anomalies.issueCount : 0]
      ]
    });

    // 2-4. 既有分析视图
    if (pkg.views.departmentAmount) {
      sheets.push({
        name: '部门金额统计',
        headers: ['部门', '采购金额', '采购次数', '占比'],
        data: pkg.views.departmentAmount.details.map(d => [d.name, d.amount, d.count, `${d.percentage}%`])
      });
    }
    if (pkg.views.departmentQuantity) {
      sheets.push({
        name: '部门数量统计',
        headers: ['部门', '采购数量', '采购次数', '占比'],
        data: pkg.views.departmentQuantity.details.map(d => [d.name, d.quantity, d.count, `${d.percentage}%`])
      });
    }
    if (pkg.views.categoryData) {
      sheets.push({
        name: '物品分类统计',
        headers: ['物品名称', '采购金额', '采购数量', '采购次数', '占比'],
        data: pkg.views.categoryData.details.map(d => [d.name, d.amount, d.quantity, d.count, `${d.percentage}%`])
      });
    }
    if (pkg.views.monthlyData && pkg.views.monthlyData.details.length > 0) {
      sheets.push({
        name: '月度趋势',
        headers: ['月份', '采购金额', '采购笔数'],
        data: pkg.views.monthlyData.details.map(d => [d.month, d.amount, d.count])
      });
    }

    // 5. 多批次对比
    if (pkg.views.batchComparison) {
      const bc = pkg.views.batchComparison;
      sheets.push({
        name: '批次对比',
        headers: ['批次', '采购金额', '采购数量', '记录数', '涉及部门数', '起始月份', '截止月份', '环比金额变化', '环比变化率%'],
        data: bc.batches.map(b => [
          b.batchLabel, b.totalAmount, b.totalQuantity, b.recordCount, b.departmentCount,
          b.firstMonth, b.lastMonth,
          b.amountChange === null ? '-' : b.amountChange,
          b.amountChangeRate === null ? '-' : b.amountChangeRate
        ])
      });
      // 部门×批次矩阵
      sheets.push({
        name: '部门批次矩阵',
        headers: ['部门', ...bc.batchLabels, '合计'],
        data: bc.departments.map(d => [d.department, ...d.byBatch, d.total])
      });
    }

    // 6. 预算占用
    if (pkg.views.budgetUsage) {
      sheets.push({
        name: '预算占用',
        headers: ['部门', '预算金额', '已用金额', '剩余额度', '占用率%', '状态'],
        data: pkg.views.budgetUsage.items.map(i => [
          i.department,
          i.budget === null ? '未设置' : i.budget,
          i.used,
          i.remaining === null ? '-' : i.remaining,
          i.ratio === null ? '-' : i.ratio,
          i.levelLabel
        ])
      });
    }

    // 7. 异常记录
    sheets.push({
      name: '异常记录',
      headers: ['异常类型', '级别', '来源文件', '批次', '行号', '部门', '物品名称', '数量', '单价', '金额', '日期', '说明'],
      data: (pkg.anomalies ? pkg.anomalies.issues : []).map(a => [
        a.typeLabel, a.severity, a.sourceFileName || '', a.batchLabel || '',
        a.rowIndex === null ? '-' : a.rowIndex,
        a.snapshot ? a.snapshot.department : '',
        a.snapshot ? a.snapshot.itemName : '',
        a.snapshot ? a.snapshot.quantity : '',
        a.snapshot ? a.snapshot.unitPrice : '',
        a.snapshot ? a.snapshot.amount : '',
        a.snapshot ? a.snapshot.date : '',
        a.description
      ])
    });

    // 8. 来源文件摘要
    sheets.push({
      name: '来源文件',
      headers: ['文件ID', '文件名', '来源标签', '批次', '期间起', '期间止', '批次备注', '数据版本', '有效记录数', '清理空白行数', '导入时间'],
      data: pkg.sourceFiles.map(f => [
        f.fileId, f.fileName, f.sourceLabel, f.batchLabel,
        f.periodStart || '-', f.periodEnd || '-', f.batchNote || '-',
        f.dataVersion, f.rowCount, f.blankRowsRemoved, f.importedAt
      ])
    });

    // 9. 分析方案摘要（契约要求稳定导出：命中方案为 saved 摘要，否则为 session 摘要）
    if (pkg.plan) {
      // 行标签与 VBA 版"方案摘要"工作表一致（中文字段标签）
      const fieldLabels = (typeof STANDARD_FIELDS !== 'undefined')
        ? STANDARD_FIELDS.reduce((acc, f) => { acc[f.key] = f.label; return acc; }, {})
        : {};
      const mappingRows = Object.entries(pkg.plan.mapping).map(([k, v]) => [`列映射 ${fieldLabels[k] || k}`, v]);
      // 规则摘要（异常判定口径，与 VBA 行标签一致）
      const opts = pkg.plan.options || {};
      const ruleRows = [];
      if (opts.mismatchToleranceRatio !== undefined) {
        ruleRows.push(['规则 金额不匹配容忍比例', opts.mismatchToleranceRatio]);
      }
      if (opts.mismatchToleranceAbs !== undefined) {
        ruleRows.push(['规则 金额不匹配容忍绝对值', opts.mismatchToleranceAbs]);
      }
      const budgetRows = Object.entries(pkg.plan.budgets || {}).map(([k, v]) => [`预算 ${k}`, v]);
      const noteRows = pkg.plan.source === 'session'
        ? [['说明', '未保存方案；本表为本次确认后的列映射与规则摘要']]
        : [];
      sheets.push({
        name: '方案摘要',
        headers: ['项目', '内容'],
        data: [
          ['方案名称', pkg.plan.name],
          ['模板文件', pkg.plan.templateFileName || '-'],
          ['更新时间', pkg.plan.updatedAt || '-'],
          ...mappingRows,
          ...ruleRows,
          ...budgetRows,
          ...noteRows
        ]
      });
    }

    // 10. 图表快照信息（Excel 内仅记录元信息，图片本体经"图表图片"导出）
    if (pkg.chartSnapshots && pkg.chartSnapshots.length > 0) {
      sheets.push({
        name: '图表快照',
        headers: ['图表ID', '标题', '格式', '是否已捕获', '捕获时间'],
        data: pkg.chartSnapshots.map(c => [c.chartId, c.title, c.type, c.captured ? '是' : '否', c.capturedAt])
      });
    }

    return sheets;
  }

  /**
   * 导出完整结果包为 Excel（多工作表）
   */
  exportPackageToExcel(pkg, filename = '办公用品分析结果包.xlsx') {
    try {
      const sheets = this.getPackageSheets(pkg);
      window.excelHandler.exportMultipleSheets(sheets, filename);
      this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'package-excel' });
      ElMessage.success('结果包导出成功！');
    } catch (error) {
      console.error('结果包导出失败:', error);
      ElMessage.error('结果包导出失败: ' + error.message);
    }
  }

  /**
   * 导出完整结果包为 JSON（仅 Web 版支持，VBA 边界见 vba/README）
   */
  exportPackageToJSON(pkg, filename = '办公用品分析结果包.json') {
    this.exportToJSON(pkg, filename);
    this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'package-json' });
  }

  /**
   * 单独导出异常记录为 CSV
   */
  exportAnomaliesToCSV(anomalyReport, filename = '异常记录.csv') {
    const headers = ['异常类型', '级别', '来源文件', '批次', '行号', '部门', '物品名称', '数量', '单价', '金额', '日期', '说明'];
    const data = (anomalyReport ? anomalyReport.issues : []).map(a => [
      a.typeLabel, a.severity, a.sourceFileName || '', a.batchLabel || '',
      a.rowIndex === null ? '-' : a.rowIndex,
      a.snapshot ? a.snapshot.department : '',
      a.snapshot ? a.snapshot.itemName : '',
      a.snapshot ? a.snapshot.quantity : '',
      a.snapshot ? a.snapshot.unitPrice : '',
      a.snapshot ? a.snapshot.amount : '',
      a.snapshot ? a.snapshot.date : '',
      a.description
    ]);
    this.exportToCSV(headers, data, filename);
    this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'anomaly-csv' });
  }

  /**
   * 获取导出历史
   */
  getExportHistory() {
    return [...this.exportHistory];
  }

  /**
   * 清除导出历史
   */
  clearExportHistory() {
    this.exportHistory = [];
  }
}

// 创建全局实例
window.exportModule = new ExportModule();
