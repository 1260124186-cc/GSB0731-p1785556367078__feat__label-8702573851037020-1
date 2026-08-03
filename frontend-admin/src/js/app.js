/**
 * excel办公用品统计分析系统 - 主应用入口
 */

class App {
  constructor() {
    this.currentFile = null;
    this.analysisModal = null;
    this.uploadInstance = null;
    this.currentTab = 'overview';
    this.isAnalyzed = false;
    this.analysisResult = null;
    // 记录每个tab的图表是否已渲染
    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false
    };
  }

  /**
   * 初始化应用
   */
  init() {
    console.log('excel办公用品统计分析系统初始化...');
    
    // 初始化上传组件
    this.initUpload();
    
    // 绑定事件
    this.bindEvents();
    
    // 初始化标签页
    this.initTabs();
    
    console.log('系统初始化完成');
  }

  /**
   * 初始化上传组件
   */
  initUpload() {
    const uploadContainer = document.getElementById('uploadArea');
    if (!uploadContainer) return;

    this.uploadInstance = ElUpload.create({
      el: uploadContainer,
      accept: '.xlsx,.xls,.csv',
      limit: 1,
      onSuccess: (file, files) => {
        this.handleFileSelect(file);
      },
      onRemove: () => {
        this.resetAnalysis();
      }
    });
  }

  /**
   * 处理文件选择
   */
  async handleFileSelect(fileInfo) {
    this.currentFile = fileInfo;
    
    // 显示加载
    const loading = ElLoading.service({
      text: '正在读取文件...',
      fullscreen: true
    });

    try {
      // 读取Excel文件
      const result = await excelHandler.readFile(fileInfo.raw);
      
      if (result.success) {
        ElMessage.success(`文件读取成功，共 ${result.rowCount} 条数据`);
        
        // 显示数据预览
        this.showDataPreview(result);
        
        // 启用分析按钮
        const analyzeBtn = document.getElementById('analyzeBtn');
        if (analyzeBtn) {
          analyzeBtn.disabled = false;
          analyzeBtn.classList.remove('is-disabled');
        }
      } else {
        ElMessage.error('文件读取失败');
      }
    } catch (error) {
      console.error('文件读取错误:', error);
      ElMessage.error(error.error || '文件读取失败');
    } finally {
      loading.close();
    }
  }

  /**
   * 显示数据预览
   */
  showDataPreview(result) {
    const previewContainer = document.getElementById('dataPreview');
    if (!previewContainer) return;

    // 获取全部数据
    const preview = excelHandler.getPreview(result.rowCount);
    
    previewContainer.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            数据预览 (共 ${result.rowCount} 条)
          </div>
        </div>
        <div class="section-body">
          <div class="data-preview" id="previewTable"></div>
        </div>
      </div>
    `;

    // 创建预览表格（显示全部数据）
    ElTable.create({
      el: '#previewTable',
      columns: preview.headers.map((header, index) => ({
        prop: `col_${index}`,
        label: header,
        width: 150
      })),
      data: preview.data.map(row => {
        const obj = {};
        row.forEach((cell, index) => {
          obj[`col_${index}`] = cell;
        });
        return obj;
      }),
      maxHeight: 500
    });

    previewContainer.classList.remove('hidden');
  }

  /**
   * 执行数据分析
   */
  async analyzeData() {
    if (!this.currentFile) {
      ElMessage.warning('请先上传Excel文件');
      return;
    }

    const loading = ElLoading.service({
      text: '正在分析数据...',
      fullscreen: true
    });

    try {
      // 执行统计分析
      const result = statisticsModule.analyze(excelHandler);
      
      // 显示分析结果
      this.showAnalysisResult(result);
      
      this.isAnalyzed = true;
      ElMessage.success('数据分析完成！');
      
      // 切换到概览标签
      this.switchTab('overview');
      
    } catch (error) {
      console.error('分析错误:', error);
      ElMessage.error(error.message || '数据分析失败');
    } finally {
      loading.close();
    }
  }

  /**
   * 显示分析结果
   */
  showAnalysisResult(result) {
    // 保存分析结果用于懒加载
    this.analysisResult = result;
    
    // 重置tab图表渲染状态
    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false
    };
    
    // 更新统计卡片
    this.updateStatCards(result.summary);
    
    // 显示结果区域
    const resultSection = document.getElementById('resultSection');
    if (resultSection) {
      resultSection.classList.remove('hidden');
    }

    // 只渲染当前活动tab的图表（懒加载）
    this.renderCurrentTabCharts();
    
    // 渲染数据表格
    this.renderDataTables(result);
    
    // 启用导出按钮
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.classList.remove('is-disabled');
    }
  }

  /**
   * 更新统计卡片
   */
  updateStatCards(summary) {
    const cards = [
      { id: 'totalAmount', value: `¥${summary.totalAmount.toLocaleString()}`, label: '采购总金额' },
      { id: 'totalQuantity', value: summary.totalQuantity.toLocaleString(), label: '采购总数量' },
      { id: 'departmentCount', value: summary.departmentCount, label: '涉及部门' },
      { id: 'categoryCount', value: summary.categoryCount, label: '物品种类' }
    ];

    cards.forEach(card => {
      const valueEl = document.getElementById(card.id);
      if (valueEl) {
        valueEl.textContent = card.value;
        valueEl.classList.add('fade-in');
      }
    });
  }

  /**
   * 渲染当前活动tab的图表（懒加载）
   */
  renderCurrentTabCharts() {
    if (!this.analysisResult) return;
    
    const result = this.analysisResult;
    const tabName = this.currentTab;
    
    // 如果该tab的图表已渲染，静默resize
    if (this.tabChartsRendered[tabName]) {
      // 等待布局稳定后执行resize
      requestAnimationFrame(() => {
        chartManager.resizeAll();
      });
      return;
    }
    
    // 首次渲染：等待DOM完全显示后执行
    requestAnimationFrame(() => {
      switch (tabName) {
        case 'overview':
          this.renderOverviewCharts(result);
          break;
        case 'deptAmount':
          this.renderDeptAmountCharts(result);
          break;
        case 'deptQuantity':
          this.renderDeptQuantityCharts(result);
          break;
        case 'category':
          this.renderCategoryCharts(result);
          break;
      }
      
      // 标记该tab图表已渲染
      this.tabChartsRendered[tabName] = true;
      
      // 刷新图表尺寸
      requestAnimationFrame(() => {
        chartManager.resizeAll();
      });
    });
  }

  /**
   * 渲染概览面板图表
   */
  renderOverviewCharts(result) {
    const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie', 'monthlyTrend'];
    
    // 先设置所有图表容器为加载状态
    chartIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('chart-loading');
        el.classList.remove('chart-ready');
      }
    });

    // 部门金额柱状图
    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart('deptAmountBar', {
        title: '',
        xAxisData: result.departmentAmount.labels,
        seriesData: result.departmentAmount.values,
        seriesName: '采购金额',
        showPercentage: true
      });

      // 部门金额饼图
      chartManager.createPieChart('deptAmountPie', {
        title: '',
        data: result.departmentAmount.details.map(d => ({
          name: d.name,
          value: d.amount
        }))
      });
    }

    // 部门数量柱状图
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart('deptQuantityBar', {
        title: '',
        xAxisData: result.departmentQuantity.labels,
        seriesData: result.departmentQuantity.values,
        seriesName: '采购数量',
        showPercentage: true
      });

      // 部门数量饼图
      chartManager.createPieChart('deptQuantityPie', {
        title: '',
        data: result.departmentQuantity.details.map(d => ({
          name: d.name,
          value: d.quantity
        }))
      });
    }

    // 月度趋势图
    if (result.monthlyData.labels.length > 0) {
      chartManager.createLineChart('monthlyTrend', {
        title: '月度采购金额趋势',
        xAxisData: result.monthlyData.labels,
        seriesData: result.monthlyData.values,
        seriesName: '采购金额',
        areaStyle: true
      });
    }

    // 显示图表
    setTimeout(() => {
      chartIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.classList.remove('chart-loading');
          el.classList.add('chart-ready');
        }
      });
    }, 50);
  }

  /**
   * 渲染部门金额面板图表
   */
  renderDeptAmountCharts(result) {
    const chartId = 'deptAmountBarDetail';
    const el = document.getElementById(chartId);
    
    if (el) {
      el.classList.add('chart-loading');
      el.classList.remove('chart-ready');
    }

    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart(chartId, {
        title: '各部门采购金额统计',
        xAxisData: result.departmentAmount.labels,
        seriesData: result.departmentAmount.values,
        seriesName: '采购金额',
        showPercentage: true
      });
    }

    setTimeout(() => {
      if (el) {
        el.classList.remove('chart-loading');
        el.classList.add('chart-ready');
      }
    }, 50);
  }

  /**
   * 渲染部门数量面板图表
   */
  renderDeptQuantityCharts(result) {
    const chartId = 'deptQuantityBarDetail';
    const el = document.getElementById(chartId);
    
    if (el) {
      el.classList.add('chart-loading');
      el.classList.remove('chart-ready');
    }

    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart(chartId, {
        title: '各部门采购数量统计',
        xAxisData: result.departmentQuantity.labels,
        seriesData: result.departmentQuantity.values,
        seriesName: '采购数量',
        showPercentage: true
      });
    }

    setTimeout(() => {
      if (el) {
        el.classList.remove('chart-loading');
        el.classList.add('chart-ready');
      }
    }, 50);
  }

  /**
   * 渲染物品分类面板图表
   */
  renderCategoryCharts(result) {
    const chartIds = ['categoryBar', 'categoryPie'];
    
    chartIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('chart-loading');
        el.classList.remove('chart-ready');
      }
    });

    if (result.categoryData.labels.length > 0) {
      chartManager.createBarChart('categoryBar', {
        title: '',
        xAxisData: result.categoryData.labels.slice(0, 10),
        seriesData: result.categoryData.values.slice(0, 10),
        seriesName: '金额'
      });

      chartManager.createPieChart('categoryPie', {
        title: '',
        data: result.categoryData.details.slice(0, 10).map(d => ({
          name: d.name,
          value: d.amount
        }))
      });
    }

    setTimeout(() => {
      chartIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.classList.remove('chart-loading');
          el.classList.add('chart-ready');
        }
      });
    }, 50);
  }

  /**
   * 渲染图表（兼容旧调用，现在使用懒加载）
   */
  renderCharts(result) {
    // 保存结果并触发当前tab渲染
    this.analysisResult = result;
    this.renderCurrentTabCharts();
  }

  /**
   * 渲染数据表格
   */
  renderDataTables(result) {
    // 部门金额明细表
    const deptAmountTableEl = document.getElementById('deptAmountTable');
    if (deptAmountTableEl && result.departmentAmount.details.length > 0) {
      ElTable.create({
        el: deptAmountTableEl,
        columns: [
          { prop: 'name', label: '部门名称', width: 200 },
          { prop: 'amount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: (row) => row.percentage + '%' }
        ],
        data: result.departmentAmount.details
      });
    }

    // 部门数量明细表
    const deptQuantityTableEl = document.getElementById('deptQuantityTable');
    if (deptQuantityTableEl && result.departmentQuantity.details.length > 0) {
      ElTable.create({
        el: deptQuantityTableEl,
        columns: [
          { prop: 'name', label: '部门名称', width: 200 },
          { prop: 'quantity', label: '采购数量', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: (row) => row.percentage + '%' }
        ],
        data: result.departmentQuantity.details
      });
    }

    // 物品分类明细表
    const categoryTableEl = document.getElementById('categoryTable');
    if (categoryTableEl && result.categoryData.details.length > 0) {
      ElTable.create({
        el: categoryTableEl,
        columns: [
          { prop: 'name', label: '物品名称', width: 200 },
          { prop: 'amount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'quantity', label: '采购数量', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: (row) => row.percentage + '%' }
        ],
        data: result.categoryData.details
      });
    }
  }

  /**
   * 绑定事件
   */
  bindEvents() {
    // 分析按钮
    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) {
      analyzeBtn.addEventListener('click', () => this.analyzeData());
    }

    // 导出按钮
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => this.showExportOptions());
    }

    // 重新上传按钮
    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => this.resetAnalysis());
    }

    // 窗口大小变化时刷新图表
    window.addEventListener('resize', () => {
      chartManager.resizeAll();
    });
  }

  /**
   * 初始化标签页
   */
  initTabs() {
    const tabs = document.querySelectorAll('.el-tabs__item');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const tabName = tab.dataset.tab;
        this.switchTab(tabName);
      });
    });
  }

  /**
   * 切换标签页
   */
  switchTab(tabName) {
    // 更新标签状态
    const tabs = document.querySelectorAll('.el-tabs__item');
    tabs.forEach(tab => {
      if (tab.dataset.tab === tabName) {
        tab.classList.add('is-active');
      } else {
        tab.classList.remove('is-active');
      }
    });

    // 更新面板显示
    const panes = document.querySelectorAll('.el-tab-pane');
    panes.forEach(pane => {
      if (pane.id === `pane-${tabName}`) {
        pane.classList.add('is-active');
      } else {
        pane.classList.remove('is-active');
      }
    });

    this.currentTab = tabName;

    // 懒加载：渲染当前tab的图表
    if (this.isAnalyzed && this.analysisResult) {
      this.renderCurrentTabCharts();
    }
  }

  /**
   * 显示导出选项
   */
  showExportOptions() {
    const result = statisticsModule.getResult();
    if (!result) {
      ElMessage.warning('请先进行数据分析');
      return;
    }

    const modal = ElModal.create({
      title: '导出统计结果',
      width: '500px',
      content: `
        <div class="export-options">
          <div class="form-group">
            <label class="form-label">选择导出格式</label>
            <div class="export-format-options">
              <label class="export-option">
                <input type="radio" name="exportFormat" value="excel" checked>
                <span class="export-option__label">
                  <span class="export-option__icon">📊</span>
                  <span class="export-option__text">
                    <strong>Excel 文件</strong>
                    <small>包含所有统计表格</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="charts">
                <span class="export-option__label">
                  <span class="export-option__icon">📈</span>
                  <span class="export-option__text">
                    <strong>图表图片</strong>
                    <small>导出所有统计图表</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="json">
                <span class="export-option__label">
                  <span class="export-option__icon">📝</span>
                  <span class="export-option__text">
                    <strong>JSON 数据</strong>
                    <small>原始统计数据</small>
                  </span>
                </span>
              </label>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">文件名</label>
            <div class="el-input">
              <div class="el-input__wrapper">
                <input type="text" class="el-input__inner" id="exportFilename" 
                  value="办公用品采购统计结果" placeholder="输入文件名">
              </div>
            </div>
          </div>
        </div>
        <style>
          .export-options { padding: 10px 0; }
          .export-format-options { display: flex; flex-direction: column; gap: 12px; }
          .export-option { display: flex; align-items: center; cursor: pointer; }
          .export-option input { display: none; }
          .export-option__label {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 12px 16px;
            border: 1px solid var(--el-border-color);
            border-radius: var(--el-border-radius-base);
            width: 100%;
            transition: var(--el-transition-all);
          }
          .export-option input:checked + .export-option__label {
            border-color: var(--el-color-primary);
            background-color: var(--el-color-primary-light-9);
          }
          .export-option__icon { font-size: 24px; }
          .export-option__text { display: flex; flex-direction: column; }
          .export-option__text strong { font-size: 14px; color: var(--el-text-color-primary); }
          .export-option__text small { font-size: 12px; color: var(--el-text-color-secondary); }
        </style>
      `,
      onConfirm: () => {
        this.executeExport(modal);
        return true;
      }
    });

    modal.open();
  }

  /**
   * 执行导出
   */
  executeExport(modal) {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'excel';
    const filename = document.getElementById('exportFilename')?.value || '办公用品采购统计结果';
    const result = statisticsModule.getResult();

    switch (format) {
      case 'excel':
        exportModule.exportToExcel(result, `${filename}.xlsx`);
        break;
      case 'charts':
        const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie', 'categoryBar', 'categoryPie'];
        exportModule.exportAllCharts(chartIds, filename);
        break;
      case 'json':
        exportModule.exportToJSON(result, `${filename}.json`);
        break;
    }
  }

  /**
   * 重置分析
   */
  resetAnalysis() {
    // 重置状态
    this.currentFile = null;
    this.isAnalyzed = false;
    this.analysisResult = null;
    
    // 重置tab图表渲染状态
    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false
    };

    // 重置Excel处理器
    excelHandler.reset();

    // 重置统计模块
    statisticsModule.reset();

    // 隐藏预览和结果区域
    const previewContainer = document.getElementById('dataPreview');
    if (previewContainer) {
      previewContainer.classList.add('hidden');
      previewContainer.innerHTML = '';
    }

    const resultSection = document.getElementById('resultSection');
    if (resultSection) {
      resultSection.classList.add('hidden');
    }

    // 重置统计卡片
    ['totalAmount', 'totalQuantity', 'departmentCount', 'categoryCount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '--';
    });

    // 禁用按钮
    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) {
      analyzeBtn.disabled = true;
      analyzeBtn.classList.add('is-disabled');
    }

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
      exportBtn.disabled = true;
      exportBtn.classList.add('is-disabled');
    }

    // 销毁图表
    chartManager.disposeAll();

    // 重置上传组件
    if (this.uploadInstance) {
      this.uploadInstance.reset();
    }

    ElMessage.info('已重置，可以重新上传文件');
  }

  /**
   * 打开统计弹窗
   */
  openStatisticsModal() {
    if (this.analysisModal) {
      this.analysisModal.open();
      return;
    }

    // 创建模态框内容
    const contentEl = document.createElement('div');
    contentEl.innerHTML = this.getModalContent();

    this.analysisModal = ElModal.create({
      id: 'statisticsModal',
      title: '办公用品采购统计',
      width: '90%',
      content: contentEl,
      showFooter: false,
      onOpen: () => {
        this.initModalComponents();
      }
    });

    this.analysisModal.open();
  }

  /**
   * 获取模态框内容
   */
  getModalContent() {
    return `
      <div class="statistics-modal-content">
        <div class="modal-upload-section">
          <div id="modalUploadArea"></div>
        </div>
        <div class="modal-preview-section hidden" id="modalPreview"></div>
        <div class="modal-actions">
          <button type="button" class="el-button el-button--primary" id="modalAnalyzeBtn" disabled>
            开始分析
          </button>
          <button type="button" class="el-button el-button--success" id="modalExportBtn" disabled>
            导出结果
          </button>
        </div>
      </div>
    `;
  }

  /**
   * 初始化模态框组件
   */
  initModalComponents() {
    // 初始化模态框内的上传组件
    ElUpload.create({
      el: '#modalUploadArea',
      accept: '.xlsx,.xls,.csv',
      limit: 1,
      onSuccess: (file) => {
        this.handleFileSelect(file);
        const btn = document.getElementById('modalAnalyzeBtn');
        if (btn) btn.disabled = false;
      }
    });
  }
}

// 创建应用实例
const app = new App();

// DOM加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
  app.init();
});

// 导出到全局
window.app = app;
