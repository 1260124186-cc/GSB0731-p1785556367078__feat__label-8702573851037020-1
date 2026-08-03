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
}

// 创建全局实例
window.exportModule = new ExportModule();
