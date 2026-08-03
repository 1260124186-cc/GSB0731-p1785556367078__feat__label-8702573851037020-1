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

  // =========================================================================
  // 审计台账升级：完整结果包 (ExportPackage)
  // -------------------------------------------------------------------------
  // 不再只是"一个下载按钮"，而是产出一个自描述的结果包，包含：
  // 汇总结果表、异常记录表、各分析视图数据、图表快照信息、导出时间、
  // 来源文件摘要、分析方案摘要。
  //
  // 双端一致性策略：
  //  - 契约（ExportPackage 结构）Web / VBA 完全一致；
  //  - 差异只在"可序列化载体"：Web 支持 JSON（integral 结构一次落地），
  //    也支持展开为多工作表 Excel；VBA 不支持 JSON，只能落地为多工作表 +
  //    图片文件。包内 capabilities 字段自描述该差异，便于对端读取时对齐。
  // =========================================================================

  /**
   * 组装导出包（不落盘），供 JSON / Excel / 预览共用。
   * @param {Object} params
   *  - analysisResult: statistics 分析结果
   *  - comparison: { multiBatch, budget }（可选）
   *  - anomalies: AnomalyRecord[]（可选）
   *  - sourceMetas: SourceFileMeta[]（可选）
   *  - profileSummary: 方案摘要（可选）
   *  - chartIds: 需要抓快照的图表容器ID数组（可选）
   *  - generator: 'web' | 'vba'
   * @returns {Object} ExportPackage
   */
  buildExportPackage(params = {}) {
    const {
      analysisResult = null,
      comparison = null,
      anomalies = [],
      sourceMetas = [],
      profileSummary = null,
      chartIds = [],
      generator = 'web'
    } = params;

    if (!analysisResult) {
      throw new Error('缺少分析结果，无法组装导出包');
    }

    // 图表快照信息（Web: dataURL；无图表时给出占位说明）
    const chartSnapshots = [];
    chartIds.forEach(id => {
      let dataURL = null;
      if (window.chartManager && typeof window.chartManager.getChartImage === 'function') {
        dataURL = window.chartManager.getChartImage(id);
      }
      chartSnapshots.push({
        chartId: id,
        available: !!dataURL,
        // VBA 端无 dataURL，仅记录引用名；Web 端带 base64
        dataURL: generator === 'vba' ? null : dataURL,
        ref: `${id}.png`
      });
    });

    const views = {
      departmentAmount: analysisResult.departmentAmount || null,
      departmentQuantity: analysisResult.departmentQuantity || null,
      category: analysisResult.categoryData || null,
      monthly: analysisResult.monthlyData || null,
      multiBatch: comparison ? comparison.multiBatch : null,
      budget: comparison ? comparison.budget : null
    };

    return DataContract.createExportPackage({
      generator,
      summary: analysisResult.summary || null,
      sourceFiles: sourceMetas.map(m => ({
        fileName: m.fileName,
        sourceLabel: m.sourceLabel,
        batchNote: m.batchNote,
        dataVersion: m.dataVersion,
        timeRange: m.timeRange,
        rowCount: m.rowCount,
        rawRowCount: m.rawRowCount
      })),
      profileSummary,
      views,
      anomalies,
      chartSnapshots
    });
  }

  /**
   * 把导出包展开为多工作表结构（Web/VBA 共用的表格化表示）。
   * @param {Object} pkg ExportPackage
   * @returns {Array<{name, headers, data}>}
   */
  packageToSheets(pkg) {
    const sheets = [];

    // 1. 导出信息 + 摘要
    const infoData = [
      ['导出时间', pkg.exportedAt],
      ['生成端', pkg.generator],
      ['契约版本', pkg.contractVersion],
      ['支持JSON导出', pkg.capabilities.json ? '是' : '否']
    ];
    if (pkg.summary) {
      infoData.push(
        ['采购总金额', pkg.summary.totalAmount],
        ['采购总数量', pkg.summary.totalQuantity],
        ['采购记录数', pkg.summary.totalItems],
        ['涉及部门数', pkg.summary.departmentCount],
        ['物品种类数', pkg.summary.categoryCount]
      );
    }
    sheets.push({ name: '导出信息与汇总', headers: ['项目', '数值'], data: infoData });

    // 2. 来源文件摘要
    sheets.push({
      name: '来源文件摘要',
      headers: ['文件名', '来源标签', '批次备注', '数据版本', '时间范围', '有效行数', '原始行数'],
      data: (pkg.sourceFiles || []).map(f => [
        f.fileName, f.sourceLabel, f.batchNote, f.dataVersion,
        f.timeRange ? `${f.timeRange.start || ''} ~ ${f.timeRange.end || ''}` : '',
        f.rowCount, f.rawRowCount
      ])
    });

    // 3. 各视图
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
    if (pkg.views.category) {
      sheets.push({
        name: '物品分类统计',
        headers: ['物品名称', '采购金额', '采购数量', '采购次数', '占比'],
        data: pkg.views.category.details.map(d => [d.name, d.amount, d.quantity, d.count, `${d.percentage}%`])
      });
    }
    if (pkg.views.monthly) {
      sheets.push({
        name: '月度趋势',
        headers: ['月份', '采购金额', '记录数'],
        data: pkg.views.monthly.details.map(d => [d.month, d.amount, d.count])
      });
    }

    // 4. 多批次对比
    if (pkg.views.multiBatch && pkg.views.multiBatch.groups.length) {
      const mb = pkg.views.multiBatch;
      sheets.push({
        name: '多批次对比',
        headers: ['部门', ...mb.groups, '合计'],
        data: mb.rows.map(r => [r.name, ...r.values, r.total])
      });
    }

    // 5. 预算占用
    if (pkg.views.budget && pkg.views.budget.items.length) {
      const statusLabel = { over: '超支', warn: '接近预算', ok: '正常', no_budget: '未设预算' };
      sheets.push({
        name: '部门预算占用',
        headers: ['部门', '已用金额', '预算', '占用率', '状态'],
        data: pkg.views.budget.items.map(i => [
          i.department, i.used, i.budget == null ? '' : i.budget,
          i.usageRatio == null ? '' : `${(i.usageRatio * 100).toFixed(2)}%`,
          statusLabel[i.status] || i.status
        ])
      });
    }

    // 6. 异常记录表
    const anomalyRows = (window.anomalyModule && typeof window.anomalyModule.toRows === 'function')
      ? window.anomalyModule.toRows(pkg.anomalies)
      : pkg.anomalies.map(a => ({
          type: a.type, severity: a.severity, sourceLabel: a.sourceLabel,
          rowIndex: a.rowIndex, field: a.field, message: a.message
        }));
    sheets.push({
      name: '异常记录',
      headers: ['异常类型', '级别', '来源', '行号', '字段', '说明'],
      data: anomalyRows.map(r => [r.type, r.severity, r.sourceLabel, r.rowIndex, r.field, r.message])
    });

    // 7. 图表快照索引
    sheets.push({
      name: '图表快照索引',
      headers: ['图表ID', '是否可用', '引用文件'],
      data: (pkg.chartSnapshots || []).map(s => [s.chartId, s.available ? '是' : '否', s.ref])
    });

    return sheets;
  }

  /**
   * 导出结果包为 Excel（多工作表）。Web / VBA 均支持。
   */
  exportPackageAsExcel(pkg, filename = '办公用品采购分析结果包.xlsx') {
    const sheets = this.packageToSheets(pkg);
    window.excelHandler.exportMultipleSheets(sheets, filename);
    this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'package-excel' });
  }

  /**
   * 导出结果包为 JSON（仅 Web 支持）。
   * VBA 端调用等价流程时应改用 exportPackageAsExcel。
   */
  exportPackageAsJSON(pkg, filename = '办公用品采购分析结果包.json') {
    if (!pkg.capabilities.json) {
      if (window.ElMessage) ElMessage.warning('当前生成端不支持 JSON 导出，请使用 Excel 结果包');
      return false;
    }
    this.exportToJSON(pkg, filename);
    this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'package-json' });
    return true;
  }

  /**
   * 导出结果包为 CSV（Web / VBA 均支持）。
   * 由于结果包是多张表，这里拼成一个"分段 CSV"：每段以 [表名] 分隔，
   * 段内为该表的表头 + 数据行。带 UTF-8 BOM 保证中文在 Excel 正常显示。
   */
  exportPackageAsCSV(pkg, filename = '办公用品采购分析结果包.csv') {
    const sheets = this.packageToSheets(pkg);
    const BOM = '\uFEFF';
    let csv = BOM;

    sheets.forEach((sheet, i) => {
      if (i > 0) csv += '\n';
      csv += `# ${sheet.name}\n`;
      csv += (sheet.headers || []).map(h => this.escapeCSV(h)).join(',') + '\n';
      (sheet.data || []).forEach(row => {
        csv += row.map(cell => this.escapeCSV(cell)).join(',') + '\n';
      });
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (link.parentNode) document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 100);

    this.exportHistory.push({ filename, timestamp: new Date().toISOString(), type: 'package-csv' });
    if (window.ElMessage) ElMessage.success('CSV 结果包导出成功！');
    return true;
  }

  /**
   * 统一入口：按格式导出结果包。
   * @param {Object} pkg ExportPackage
   * @param {string} format 'excel' | 'json' | 'csv' | 'charts'
   * @param {string} filename 基础文件名（不含扩展名）
   */
  exportPackage(pkg, format = 'excel', filename = '办公用品采购分析结果包') {
    const v = DataContract.validateExportPackage(pkg);
    if (!v.valid) {
      if (window.ElMessage) ElMessage.error('结果包不合法: ' + v.errors.join('; '));
      return false;
    }
    switch (format) {
      case 'json':
        return this.exportPackageAsJSON(pkg, `${filename}.json`);
      case 'csv':
        return this.exportPackageAsCSV(pkg, `${filename}.csv`);
      case 'charts': {
        const ids = (pkg.chartSnapshots || []).filter(s => s.available).map(s => s.chartId);
        this.exportAllCharts(ids, filename);
        return true;
      }
      case 'excel':
      default:
        this.exportPackageAsExcel(pkg, `${filename}.xlsx`);
        return true;
    }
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
