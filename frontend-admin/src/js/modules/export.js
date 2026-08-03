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
   * 构建完整导出结果包
   * @param {Object} context - { sourceFiles, analysisPlan, records, anomalies, statistics, chartIds }
   * @returns {Object} 导出包结构
   */
  buildExportPackage(context) {
    const { sourceFiles, analysisPlan, records, anomalies, statistics, chartIds } = context;
    const result = statistics && (statistics.analysisResult || statistics.getResult ? statistics.getResult() : statistics);

    const reportData = window.statisticsModule.generateReportData();
    const sheets = reportData ? reportData.sheets : [];

    const chartSnapshots = this.captureChartSnapshots(chartIds || []);
    const exportedAt = new Date().toISOString();
    const anomalyList = anomalies ? anomalies.anomalies : [];

    const exportInfoSheet = {
      name: '导出信息',
      headers: ['项目', '内容'],
      data: [
        ['系统版本', DataContract.VERSION],
        ['导出时间', new Date(exportedAt).toLocaleString('zh-CN')],
        ['来源文件数', (sourceFiles || []).length],
        ['记录总数', result && result.summary ? result.summary.totalItems : (records ? records.length : 0)],
        ['异常记录数', anomalyList.length],
        ['部门数', result && result.summary ? result.summary.departmentCount : 0],
        ['物品种类数', result && result.summary ? result.summary.categoryCount : 0],
        ['分析方案', analysisPlan ? analysisPlan.name : '默认方案'],
        ['图表快照数', chartSnapshots.length]
      ]
    };
    sheets.unshift(exportInfoSheet);

    if (chartSnapshots.length > 0) {
      sheets.push({
        name: '图表快照清单',
        headers: ['图表ID', '标题', '类型', '状态'],
        data: chartSnapshots.map(s => [s.id, s.title, s.type, s.status])
      });
    }

    const sourceFileSheet = {
      name: '来源文件清单',
      headers: ['文件名', '来源标签', '时间范围', '批次备注', '数据版本', '记录数', '导入时间'],
      data: (sourceFiles || []).map(f => [
        f.name, f.source, f.timeRange, f.batchNote, f.dataVersion, f.rowCount,
        f.importedAt ? new Date(f.importedAt).toLocaleString('zh-CN') : ''
      ])
    };
    sheets.push(sourceFileSheet);

    if (analysisPlan) {
      const summary = window.analysisPlanManager ?
        window.analysisPlanManager.summarize(analysisPlan) : analysisPlan;
      sheets.push({
        name: '分析方案摘要',
        headers: ['项目', '内容'],
        data: [
          ['方案名称', analysisPlan.name || ''],
          ['方案说明', analysisPlan.description || ''],
          ['更新时间', analysisPlan.updatedAt || ''],
          ['预算部门数', summary.budgetCount || 0],
          ['金额偏差阈值', analysisPlan.anomalyRules ?
            (analysisPlan.anomalyRules.qtyAmountTolerance * 100) + '%' : '']
        ]
      });
    }

    const pkg = DataContract.createExportPackage({
      exportedAt,
      sourceFiles: sourceFiles || [],
      analysisPlan: analysisPlan || null,
      summary: result ? result.summary : null,
      anomalies: anomalyList,
      views: result ? {
        departmentAmount: result.departmentAmount,
        departmentQuantity: result.departmentQuantity,
        categoryData: result.categoryData,
        monthlyData: result.monthlyData,
        batchCompare: result.batchCompare || null,
        budgetAlerts: result.budgetAlerts || null
      } : {},
      chartSnapshots,
      sheets
    });

    return pkg;
  }

  /**
   * 捕获图表快照信息（Web 版可获取 base64 图片）
   */
  captureChartSnapshots(chartIds) {
    const snapshots = [];
    const titleMap = {
      deptAmountBar: '各部门采购金额对比柱状图',
      deptAmountPie: '各部门采购金额占比饼图',
      deptQuantityBar: '各部门采购数量对比柱状图',
      deptQuantityPie: '各部门采购数量占比饼图',
      monthlyTrend: '月度采购金额趋势图',
      categoryBar: '物品分类金额柱状图',
      categoryPie: '物品分类金额占比饼图',
      deptAmountBarDetail: '部门采购金额明细柱状图',
      deptQuantityBarDetail: '部门采购数量明细柱状图',
      batchCompareBar: '多批次金额对比图',
      budgetBar: '部门预算占用图'
    };

    chartIds.forEach(id => {
      const snapshot = {
        id,
        title: titleMap[id] || id,
        type: id.includes('Pie') ? 'pie' : (id.includes('Line') || id === 'monthlyTrend' ? 'line' : 'bar'),
        status: 'skipped',
        image: null
      };
      try {
        if (window.chartManager && typeof window.chartManager.getChartImage === 'function') {
          const img = window.chartManager.getChartImage(id);
          if (img) {
            snapshot.status = 'rendered';
            snapshot.image = img;
          }
        }
      } catch (e) {
        snapshot.status = 'error';
      }
      snapshots.push(snapshot);
    });

    return snapshots;
  }

  /**
   * 导出完整结果包为 Excel（多工作表，Web/VBA 通用能力边界内）
   */
  exportPackageExcel(pkg, filename = '办公用品分析结果包.xlsx') {
    if (!pkg || !pkg.sheets || pkg.sheets.length === 0) {
      if (window.ElMessage) ElMessage.error('没有可导出的数据');
      return;
    }
    try {
      window.excelHandler.exportMultipleSheets(pkg.sheets, filename);
      this.recordExport(filename, 'package-excel', pkg);
    } catch (error) {
      console.error('结果包导出失败:', error);
      if (window.ElMessage) ElMessage.error('结果包导出失败: ' + error.message);
    }
  }

  /**
   * 导出完整结果包为 JSON（仅 Web 版支持，VBA 不支持 JSON）
   */
  exportPackageJSON(pkg, filename = '办公用品分析结果包.json') {
    if (!pkg) {
      if (window.ElMessage) ElMessage.error('没有可导出的数据');
      return;
    }
    try {
      const jsonStr = JSON.stringify(pkg, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 100);
      this.recordExport(filename, 'package-json', pkg);
      if (window.ElMessage) ElMessage.success('完整结果包(JSON)导出成功！');
    } catch (error) {
      console.error('JSON结果包导出失败:', error);
      if (window.ElMessage) ElMessage.error('JSON结果包导出失败：' + error.message);
    }
  }

  recordExport(filename, type, pkg) {
    const record = {
      filename,
      timestamp: new Date().toISOString(),
      type
    };
    if (pkg && pkg.sourceFiles) {
      record.fileCount = pkg.sourceFiles.length;
      record.totalRows = pkg.summary ? pkg.summary.totalItems : 0;
      record.anomalyCount = pkg.anomalies ? pkg.anomalies.length : 0;
    }
    this.exportHistory.push(record);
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
