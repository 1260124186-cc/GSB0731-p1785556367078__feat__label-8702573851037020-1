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

  /**
   * 构建完整审计结果包（内存对象，不直接下载）
   * 这是导出契约的核心：所有下游（JSON 导出 / Excel 导出 / 图表快照）都从这里取数据。
   * 注意：standardRecords 不包含原始大字段，避免包体过大。
   * @param {Object} options - { result, records, fileSummaries, scheme, chartIds }
   */
  buildResultPackage(options) {
    options = options || {};
    const result = options.result || (window.statisticsModule && window.statisticsModule.getResult());
    if (!result) return null;

    const pkg = DataContract.createExportPackage({
      generatedBy: 'web',
      sourceFiles: options.fileSummaries || result.fileSummaries || [],
      scheme: options.scheme || result.scheme || null,
      summary: result.summary || null,
      views: {
        departmentAmount: result.departmentAmount || null,
        departmentQuantity: result.departmentQuantity || null,
        categoryData: result.categoryData || null,
        monthlyData: result.monthlyData || null,
        batchComparison: result.batchComparison || null,
        budgetAlerts: result.budgetAlerts || []
      },
      anomalies: result.anomalies || [],
      standardRecords: options.records || []
    });

    if (Array.isArray(options.chartIds) && options.chartIds.length && window.chartManager) {
      pkg.chartSnapshots = options.chartIds.map(id => {
        const el = document.getElementById(id);
        const snap = DataContract.createChartSnapshot({
          id,
          title: el ? (el.getAttribute('data-title') || id) : id,
          type: 'echarts',
          imageData: window.chartManager.getChartImage(id)
        });
        if (el) {
          snap.width = el.clientWidth || 0;
          snap.height = el.clientHeight || 0;
        }
        return snap;
      }).filter(s => s.imageData);
    }

    return pkg;
  }

  /**
   * 导出完整结果包为 JSON（Web 版专属能力）
   * VBA 版不支持 JSON，此方法在 Web 版提供全量契约持久化；
   * 导出的 JSON 可通过"导入方案"重新加载，或被外部审计系统消费。
   */
  exportResultPackageJSON(options, filename) {
    const pkg = this.buildResultPackage(options);
    if (!pkg) {
      if (window.ElMessage) ElMessage.error('没有可导出的结果');
      return;
    }
    this.exportToJSON(pkg, filename || '审计分析结果包.json');

    this.exportHistory.push({
      filename: filename || '审计分析结果包.json',
      timestamp: new Date().toISOString(),
      type: 'package-json',
      packageVersion: pkg.packageVersion
    });
  }

  /**
   * 导出完整结果包为 Excel（Web/VBA 共享的能力边界）
   * Web 版直接调用；VBA 版由于不支持 JSON，采用同样的 sheet 组织，
   * 从而保证两端在"导出信息/汇总/异常/来源/对比/预算/方案摘要"等 sheet 上完全对齐。
   * @param {Object} options - { result, records, fileSummaries, scheme, chartIds, chartSnapshots }
   */
  exportResultPackageExcel(options, filename) {
    options = options || {};
    const result = options.result || (window.statisticsModule && window.statisticsModule.getResult());
    if (!result) {
      if (window.ElMessage) ElMessage.error('没有可导出的结果');
      return;
    }
    const reportData = window.statisticsModule.generateReportData();
    if (!reportData) {
      if (window.ElMessage) ElMessage.error('生成报告数据失败');
      return;
    }

    const exportedAt = new Date();
    const exportedAtStr = exportedAt.toISOString();
    const exportedAtLocal = exportedAt.toLocaleString('zh-CN', { hour12: false });

    const sourceFiles = options.fileSummaries || result.fileSummaries || [];
    const chartSnapshots = options.chartSnapshots || this._collectChartSnapshots(options.chartIds);

    const exportInfoRows = [
      ['导出版本', (typeof DataContract !== 'undefined') ? DataContract.SCHEMA_VERSION : '2.0.0'],
      ['导出时间(UTC)', exportedAtStr],
      ['导出时间(本地)', exportedAtLocal],
      ['生成端', 'Web'],
      ['来源文件数', sourceFiles.length],
      ['标准记录数', (options.records || result.totalRows || 0)],
      ['异常记录数', (result.anomalies || []).length],
      ['图表快照数', chartSnapshots.length],
      ['', ''],
      ['—— 来源文件摘要 ——', '']
    ];
    sourceFiles.forEach((f, i) => {
      exportInfoRows.push([
        `${i + 1}. ${f.name}`,
        `批次:${f.batch || '—'} | 版本:${f.version || 'v1'} | 记录:${f.rowCount} | 空白行:${f.blankRowCount} | 置信度:${f.confidence != null ? Math.round(f.confidence * 100) + '%' : '—'}`
      ]);
    });
    if (chartSnapshots.length > 0) {
      exportInfoRows.push(['', '']);
      exportInfoRows.push(['—— 图表快照摘要 ——', '']);
      chartSnapshots.forEach((c, i) => {
        const sizeKb = c.imageData ? Math.round((c.imageData.length * 0.75) / 1024) : 0;
        exportInfoRows.push([
          `${i + 1}. ${c.title || c.id}`,
          `类型:${c.type || 'echarts'} | 尺寸:${c.width}×${c.height} | 约${sizeKb}KB`
        ]);
      });
    }
    if (result.scheme) {
      exportInfoRows.push(['', '']);
      exportInfoRows.push(['—— 分析方案摘要 ——', '']);
      exportInfoRows.push(['方案名称', result.scheme.name || '']);
      exportInfoRows.push(['方案ID', result.scheme.id || '']);
      exportInfoRows.push(['更新时间', result.scheme.updatedAt || '']);
    }

    const exportInfoSheet = {
      name: '导出信息',
      headers: ['项目', '内容'],
      data: exportInfoRows
    };

    const finalName = filename || '审计分析结果包.xlsx';
    window.excelHandler.exportMultipleSheets([exportInfoSheet].concat(reportData.sheets), finalName);

    this.exportHistory.push({
      filename: finalName,
      timestamp: exportedAtStr,
      type: 'package-excel',
      sheetCount: reportData.sheets.length + 1,
      chartSnapshotCount: chartSnapshots.length
    });
  }

  _collectChartSnapshots(chartIds) {
    if (!Array.isArray(chartIds) || !window.chartManager) return [];
    return chartIds.map(id => {
      const el = document.getElementById(id);
      const imageData = window.chartManager.getChartImage(id);
      if (!imageData) return null;
      return {
        id,
        title: el ? (el.getAttribute('data-title') || id) : id,
        type: 'echarts',
        imageData,
        width: el ? el.clientWidth : 0,
        height: el ? el.clientHeight : 0,
        exportedAt: new Date().toISOString()
      };
    }).filter(Boolean);
  }
}

// 创建全局实例
window.exportModule = new ExportModule();
