/**
 * excel办公用品统计分析系统 - 主应用入口
 * 支持多文件导入、列映射确认、元信息标注、异常复核、多批次对比与预算提醒
 */

class App {
  constructor() {
    this.currentFile = null;
    this.analysisModal = null;
    this.uploadInstance = null;
    this.currentTab = 'overview';
    this.isAnalyzed = false;
    this.analysisResult = null;
    // 新增：审计台账相关状态
    this.anomalyReport = null;       // 异常检查结果
    this.comparisonResult = null;    // 多批次对比结果
    this.budgetResult = null;        // 预算占用结果
    this.budgets = {};               // 部门预算 { 部门: 金额 }
    this.currentPlan = null;         // 当前应用/保存的分析方案
    // 记录每个tab的图表是否已渲染
    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false,
      multiBatch: false,
      budget: false,
      anomalies: false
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
   * 初始化上传组件（多文件）
   */
  initUpload() {
    const uploadContainer = document.getElementById('uploadArea');
    if (!uploadContainer) return;

    this.uploadInstance = ElUpload.create({
      el: uploadContainer,
      accept: '.xlsx,.xls,.csv',
      multiple: true,
      limit: 20,
      onSuccess: (file) => {
        this.handleFileAdded(file);
      },
      onRemove: (fileInfo) => {
        this.handleFileRemoved(fileInfo);
      }
    });
  }

  /**
   * 新文件上传后：解析入数据集，弹出列映射确认
   */
  async handleFileAdded(fileInfo) {
    const loading = ElLoading.service({
      text: `正在读取 ${fileInfo.name}...`,
      fullscreen: true
    });

    try {
      const meta = await datasetManager.addFile(fileInfo.raw, {});
      // 把上传组件 uid 与 fileId 关联，便于删除时联动
      fileInfo.datasetFileId = meta.fileId;

      // 尝试匹配可复用的分析方案（同签名优先，相似模板兜底）
      const matched = analysisPlanStore.findSimilar(meta);
      if (matched.length > 0) {
        const { plan: matchedPlan, score, matchType } = matched[0];
        const applied = analysisPlanStore.applyToFile(matchedPlan, meta);
        if (applied) {
          datasetManager.updateMapping(meta.fileId, applied.mapping);
          const entry = datasetManager.getFileEntry(meta.fileId);
          entry.meta.appliedPlanId = matchedPlan.planId;
          // 方案中的预算一并恢复（不覆盖用户当前已设预算）
          if (matchedPlan.budgets && Object.keys(this.budgets).length === 0) {
            this.budgets = { ...matchedPlan.budgets };
          }
          this.currentPlan = matchedPlan;
          if (matchType === 'exact') {
            ElMessage.success(`「${fileInfo.name}」已复用分析方案：${matchedPlan.name}`);
          } else {
            ElMessage.success(`「${fileInfo.name}」按相似模板复用方案：${matchedPlan.name}（匹配度 ${Math.round(score * 100)}%，请核对列映射）`);
          }
        }
      } else {
        ElMessage.success(`「${fileInfo.name}」读取成功，共 ${meta.rowCount} 条数据`);
      }

      // 弹出列映射确认（未确认的文件）
      this.showMappingModal();

      // 渲染来源文件管理区
      this.renderFileMetaSection();

      // 启用分析按钮
      const analyzeBtn = document.getElementById('analyzeBtn');
      if (analyzeBtn) {
        analyzeBtn.disabled = false;
        analyzeBtn.classList.remove('is-disabled');
      }
    } catch (error) {
      console.error('文件读取错误:', error);
      ElMessage.error(error.error || error.message || '文件读取失败');
    } finally {
      loading.close();
    }
  }

  /**
   * 文件移除联动
   */
  handleFileRemoved(fileInfo) {
    if (fileInfo.datasetFileId) {
      datasetManager.removeFile(fileInfo.datasetFileId);
    }
    if (datasetManager.files.length === 0) {
      this.resetAnalysis();
    } else {
      this.renderFileMetaSection();
      this.isAnalyzed = false;
    }
  }

  /**
   * 渲染来源文件管理区：来源标签/时间范围/批次备注/数据版本
   */
  renderFileMetaSection() {
    const container = document.getElementById('fileMetaSection');
    if (!container) return;

    if (datasetManager.files.length === 0) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }

    const rows = datasetManager.files.map(f => {
      const m = f.meta;
      const planTag = m.appliedPlanId ? ' <span style="color:#67c23a;font-size:12px;">✓ 已应用方案</span>' : '';
      const mappingTag = m.mappingConfirmed
        ? '<span style="color:#67c23a;font-size:12px;">✓ 映射已确认</span>'
        : '<span style="color:#e6a23c;font-size:12px;">待确认映射</span>';
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #ebeef5;">
            <div style="font-weight:500;color:#303133;">${this.escapeHtml(m.fileName)}</div>
            <div style="font-size:12px;color:#909399;">${m.rowCount} 条记录 · ${m.fileId} ${planTag} ${mappingTag}</div>
          </td>
          <td style="padding:8px 6px;border-bottom:1px solid #ebeef5;">
            <input class="el-input__inner" data-file="${m.fileId}" data-field="sourceLabel" value="${this.escapeHtml(m.sourceLabel)}" placeholder="来源标签" style="width:110px;">
          </td>
          <td style="padding:8px 6px;border-bottom:1px solid #ebeef5;">
            <input class="el-input__inner" data-file="${m.fileId}" data-field="batchLabel" value="${this.escapeHtml(m.batchLabel)}" placeholder="批次" style="width:100px;">
          </td>
          <td style="padding:8px 6px;border-bottom:1px solid #ebeef5;white-space:nowrap;">
            <input class="el-input__inner" type="date" data-file="${m.fileId}" data-field="periodStart" value="${m.periodStart}" style="width:135px;">
            <input class="el-input__inner" type="date" data-file="${m.fileId}" data-field="periodEnd" value="${m.periodEnd}" style="width:135px;margin-top:4px;">
          </td>
          <td style="padding:8px 6px;border-bottom:1px solid #ebeef5;">
            <input class="el-input__inner" data-file="${m.fileId}" data-field="batchNote" value="${this.escapeHtml(m.batchNote)}" placeholder="批次备注" style="width:130px;">
          </td>
          <td style="padding:8px 6px;border-bottom:1px solid #ebeef5;">
            <input class="el-input__inner" data-file="${m.fileId}" data-field="dataVersion" value="${this.escapeHtml(m.dataVersion)}" placeholder="v1" style="width:64px;">
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            来源文件管理（共 ${datasetManager.files.length} 份）
          </div>
          <button type="button" class="el-button el-button--small" id="mappingBtn">🧭 列映射确认</button>
        </div>
        <div class="section-body" style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f5f7fa;">
                <th style="padding:8px 10px;text-align:left;">文件</th>
                <th style="padding:8px 6px;text-align:left;">来源标签</th>
                <th style="padding:8px 6px;text-align:left;">批次</th>
                <th style="padding:8px 6px;text-align:left;">时间范围（起/止）</th>
                <th style="padding:8px 6px;text-align:left;">批次备注</th>
                <th style="padding:8px 6px;text-align:left;">版本</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;

    container.classList.remove('hidden');

    // 绑定元信息编辑
    container.querySelectorAll('input[data-file]').forEach(input => {
      input.addEventListener('change', () => {
        const fileId = input.dataset.file;
        const field = input.dataset.field;
        datasetManager.updateMeta(fileId, { [field]: input.value });
        this.isAnalyzed = false; // 元信息变化后需要重新分析
      });
    });

    // 列映射按钮
    const mappingBtn = document.getElementById('mappingBtn');
    if (mappingBtn) {
      mappingBtn.addEventListener('click', () => this.showMappingModal(true));
    }
  }

  /**
   * 列映射确认弹窗：展示自动识别结果，允许用户微调
   * @param {boolean} showAll - true 时展示全部文件（用于事后调整）
   */
  showMappingModal(showAll = false) {
    const entries = datasetManager.files.filter(f => showAll || !f.meta.mappingConfirmed);
    if (entries.length === 0) return;

    const fieldOptions = (meta, fieldKey) => {
      const current = meta.mapping[fieldKey];
      const opts = [`<option value="-1"${current < 0 ? ' selected' : ''}>（无）</option>`];
      meta.headers.forEach((h, idx) => {
        opts.push(`<option value="${idx}"${current === idx ? ' selected' : ''}>${this.escapeHtml(String(h))}</option>`);
      });
      return opts.join('');
    };

    const fileSections = entries.map(f => {
      const m = f.meta;
      const planTag = m.appliedPlanId
        ? '<span style="color:#67c23a;font-size:12px;margin-left:8px;">已按分析方案预填</span>'
        : '<span style="color:#909399;font-size:12px;margin-left:8px;">自动识别，请核对</span>';
      const fieldRows = STANDARD_FIELDS.map(field => `
        <tr>
          <td style="padding:6px 8px;color:#303133;">
            ${field.label}${field.required ? ' <span style="color:#f56c6c;">*</span>' : ''}
          </td>
          <td style="padding:6px 8px;">
            <select class="el-input__inner" data-mapping-file="${m.fileId}" data-mapping-field="${field.key}" style="width:100%;">
              ${fieldOptions(m, field.key)}
            </select>
          </td>
        </tr>
      `).join('');

      return `
        <div style="margin-bottom:16px;border:1px solid #ebeef5;border-radius:8px;overflow:hidden;">
          <div style="padding:10px 12px;background:#f5f7fa;font-weight:600;color:#303133;font-size:14px;">
            📄 ${this.escapeHtml(m.fileName)}${planTag}
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#fafafa;">
                <th style="padding:6px 8px;text-align:left;width:140px;">标准字段</th>
                <th style="padding:6px 8px;text-align:left;">对应列</th>
              </tr>
            </thead>
            <tbody>${fieldRows}</tbody>
          </table>
        </div>
      `;
    }).join('');

    const contentEl = document.createElement('div');
    contentEl.innerHTML = `
      <div style="max-height:55vh;overflow-y:auto;padding-right:4px;">${fileSections}</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:8px;padding-top:12px;border-top:1px solid #ebeef5;">
        <input class="el-input__inner" id="planNameInput" placeholder="方案名称（保存后下次同模板自动复用）" style="flex:1;">
        <button type="button" class="el-button" id="savePlanBtn">保存为分析方案</button>
      </div>
    `;

    const modal = ElModal.create({
      title: '列映射确认（请核对自动识别结果，特别是"部门"与"单位"）',
      width: '720px',
      content: contentEl,
      confirmText: '确认映射',
      onConfirm: () => {
        // 收集所有微调结果
        const selects = contentEl.querySelectorAll('select[data-mapping-file]');
        const byFile = {};
        selects.forEach(sel => {
          const fileId = sel.dataset.mappingFile;
          const field = sel.dataset.mappingField;
          if (!byFile[fileId]) byFile[fileId] = {};
          byFile[fileId][field] = parseInt(sel.value, 10);
        });
        for (const [fileId, mapping] of Object.entries(byFile)) {
          datasetManager.updateMapping(fileId, mapping);
        }
        ElMessage.success('列映射已确认');
        this.renderFileMetaSection();
        this.showMergedPreview();
        return true;
      }
    });

    // 保存方案按钮
    contentEl.querySelector('#savePlanBtn').addEventListener('click', () => {
      // 先按当前选择更新映射（未点确认也允许保存）
      const selects = contentEl.querySelectorAll('select[data-mapping-file]');
      const byFile = {};
      selects.forEach(sel => {
        const fileId = sel.dataset.mappingFile;
        const field = sel.dataset.mappingField;
        if (!byFile[fileId]) byFile[fileId] = {};
        byFile[fileId][field] = parseInt(sel.value, 10);
      });
      for (const [fileId, mapping] of Object.entries(byFile)) {
        datasetManager.updateMapping(fileId, mapping);
      }

      const firstEntry = datasetManager.files.find(f => f.meta.mappingConfirmed);
      if (!firstEntry) {
        ElMessage.warning('没有可保存的映射');
        return;
      }
      const planName = contentEl.querySelector('#planNameInput').value.trim();
      const plan = analysisPlanStore.createFromFileMeta(planName, firstEntry.meta, this.budgets, anomalyChecker.options);
      analysisPlanStore.save(plan);
      this.currentPlan = plan;
      ElMessage.success(`分析方案「${plan.name}」已保存，下次同模板文件将自动复用`);
    });

    modal.open();
  }

  /**
   * 显示合并后的数据预览（标准记录）
   */
  showMergedPreview() {
    const previewContainer = document.getElementById('dataPreview');
    if (!previewContainer) return;

    const records = datasetManager.mergeRecords();
    if (records.length === 0) {
      previewContainer.classList.add('hidden');
      return;
    }

    const preview = records.slice(0, 100);

    previewContainer.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            合并数据预览（共 ${records.length} 条，来自 ${datasetManager.files.length} 份文件${records.length > 100 ? '，仅显示前100条' : ''}）
          </div>
        </div>
        <div class="section-body">
          <div class="data-preview" id="previewTable"></div>
        </div>
      </div>
    `;

    ElTable.create({
      el: '#previewTable',
      columns: [
        { prop: 'batchLabel', label: '批次', width: 110 },
        { prop: 'sourceFileName', label: '来源文件', width: 180 },
        { prop: 'department', label: '部门', width: 100 },
        { prop: 'itemName', label: '物品名称', width: 120 },
        { prop: 'specification', label: '规格型号', width: 110 },
        { prop: 'unit', label: '单位', width: 70 },
        { prop: 'quantity', label: '数量', width: 80 },
        { prop: 'unitPrice', label: '单价', width: 80 },
        { prop: 'amount', label: '金额', type: 'currency', align: 'right' },
        { prop: 'date', label: '采购日期', width: 110 }
      ],
      data: preview,
      maxHeight: 500
    });

    previewContainer.classList.remove('hidden');
  }

  /**
   * 执行数据分析（合并多文件 → 统计 → 异常 → 对比 → 预算）
   */
  async analyzeData() {
    if (datasetManager.files.length === 0) {
      ElMessage.warning('请先上传采购文件');
      return;
    }

    // 有文件未确认映射时，先弹确认
    if (!datasetManager.allMappingsConfirmed()) {
      ElMessage.warning('请先完成列映射确认');
      this.showMappingModal();
      return;
    }

    const loading = ElLoading.service({
      text: '正在分析数据...',
      fullscreen: true
    });

    try {
      // 1. 合并标准记录
      const records = datasetManager.mergeRecords();
      if (records.length === 0) {
        throw new Error('没有可分析的数据');
      }

      // 2. 复用现有统计口径：虚拟 handler 喂给 StatisticsModule
      const virtualHandler = datasetManager.createVirtualHandler(records);
      const result = statisticsModule.analyze(virtualHandler);

      // 3. 异常检查
      this.anomalyReport = anomalyChecker.check(datasetManager);

      // 4. 多批次对比 + 预算占用
      this.comparisonResult = comparisonModule.compareByBatch(records);
      this.budgetResult = comparisonModule.budgetUsage(records, this.budgets);

      // 5. 展示
      this.showAnalysisResult(result);

      this.isAnalyzed = true;
      const issueTip = this.anomalyReport.issueCount > 0
        ? `，发现 ${this.anomalyReport.issueCount} 条待复核异常`
        : '';
      ElMessage.success(`数据分析完成！共合并 ${records.length} 条记录${issueTip}`);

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
      category: false,
      multiBatch: false,
      budget: false,
      anomalies: false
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
        case 'multiBatch':
          this.renderMultiBatchCharts();
          break;
        case 'budget':
          this.renderBudgetCharts();
          break;
        case 'anomalies':
          // 异常复核为纯表格，无图表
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
   * 渲染多批次对比面板图表
   */
  renderMultiBatchCharts() {
    const chartId = 'batchCompareBar';
    const el = document.getElementById(chartId);
    const cmp = this.comparisonResult;

    if (el) {
      el.classList.add('chart-loading');
      el.classList.remove('chart-ready');
    }

    if (cmp && cmp.batches.length > 0) {
      chartManager.createBarChart(chartId, {
        title: '各批次采购金额对比',
        xAxisData: cmp.batchLabels,
        seriesData: cmp.batches.map(b => b.totalAmount),
        seriesName: '采购金额'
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
   * 渲染预算占用面板图表
   */
  renderBudgetCharts() {
    const chartId = 'budgetBar';
    const el = document.getElementById(chartId);
    const budget = this.budgetResult;

    if (el) {
      el.classList.add('chart-loading');
      el.classList.remove('chart-ready');
    }

    const hintEl = document.getElementById('budgetHint');
    if (hintEl) {
      if (!budget || !budget.hasBudget) {
        hintEl.textContent = '尚未设置部门预算，点击右上角「设置预算」后此处将展示预算占用对比。';
      } else {
        hintEl.textContent = `已设置预算的部门中：超支 ${budget.exceededCount} 个，接近上限 ${budget.warningCount} 个。`;
      }
    }

    if (budget && budget.hasBudget) {
      const items = budget.items.filter(i => i.budget !== null);
      chartManager.createMultiBarChart(chartId, {
        title: '部门预算 vs 实际占用',
        xAxisData: items.map(i => i.department),
        series: [
          { name: '预算金额', data: items.map(i => i.budget) },
          { name: '已用金额', data: items.map(i => i.used) }
        ]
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

    // 多批次对比表
    this.renderComparisonTables();

    // 预算占用表
    this.renderBudgetTable();

    // 异常记录表
    this.renderAnomalyTable();
  }

  /**
   * 渲染多批次对比表格
   */
  renderComparisonTables() {
    const cmp = this.comparisonResult;
    if (!cmp) return;

    const batchTableEl = document.getElementById('batchCompareTable');
    if (batchTableEl) {
      ElTable.create({
        el: batchTableEl,
        columns: [
          { prop: 'batchLabel', label: '批次', width: 130 },
          { prop: 'totalAmount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'totalQuantity', label: '采购数量', align: 'right' },
          { prop: 'recordCount', label: '记录数', align: 'center' },
          { prop: 'departmentCount', label: '部门数', align: 'center' },
          {
            prop: 'amountChangeRate', label: '金额环比', align: 'center',
            formatter: (row) => row.amountChangeRate === null ? '-' : `${row.amountChangeRate > 0 ? '+' : ''}${row.amountChangeRate}%`
          }
        ],
        data: cmp.batches
      });
    }

    const matrixTableEl = document.getElementById('batchMatrixTable');
    if (matrixTableEl) {
      const columns = [
        { prop: 'department', label: '部门', width: 110 },
        ...cmp.batchLabels.map((bl, idx) => ({
          prop: `b${idx}`, label: bl, align: 'right',
          formatter: (row) => row.byBatch[idx] === 0 ? '-' : row.byBatch[idx].toLocaleString()
        })),
        { prop: 'total', label: '合计', type: 'currency', align: 'right' }
      ];
      ElTable.create({
        el: matrixTableEl,
        columns,
        data: cmp.departments
      });
    }
  }

  /**
   * 渲染预算占用表格
   */
  renderBudgetTable() {
    const budget = this.budgetResult;
    const tableEl = document.getElementById('budgetTable');
    if (!tableEl || !budget) return;

    const levelColors = { normal: '#67c23a', warning: '#e6a23c', exceeded: '#f56c6c', none: '#909399' };

    ElTable.create({
      el: tableEl,
      columns: [
        { prop: 'department', label: '部门', width: 120 },
        {
          prop: 'budget', label: '预算金额', align: 'right',
          formatter: (row) => row.budget === null ? '未设置' : `¥${row.budget.toLocaleString()}`
        },
        { prop: 'used', label: '已用金额', type: 'currency', align: 'right' },
        {
          prop: 'remaining', label: '剩余额度', align: 'right',
          formatter: (row) => row.remaining === null ? '-' : `¥${row.remaining.toLocaleString()}`
        },
        {
          prop: 'ratio', label: '占用率', align: 'center',
          formatter: (row) => row.ratio === null ? '-' : `${row.ratio}%`
        },
        {
          prop: 'levelLabel', label: '状态', align: 'center',
          formatter: (row) => `<span style="color:${levelColors[row.level]};font-weight:600;">${row.levelLabel}</span>`
        }
      ],
      data: budget.items
    });
  }

  /**
   * 渲染异常记录表格
   */
  renderAnomalyTable() {
    const report = this.anomalyReport;
    const tableEl = document.getElementById('anomalyTable');
    const summaryEl = document.getElementById('anomalySummary');
    if (!tableEl || !report) return;

    if (summaryEl) {
      const parts = Object.entries(report.byType)
        .filter(([, count]) => count > 0)
        .map(([type, count]) => `${ANOMALY_TYPE_LABELS[type]} ${count} 条`);
      summaryEl.textContent = report.issueCount === 0
        ? `共检查 ${report.totalRecords} 条记录，未发现异常。`
        : `共检查 ${report.totalRecords} 条记录，发现 ${report.issueCount} 条待复核：${parts.join('，')}。`;
    }

    if (report.issues.length === 0) {
      tableEl.innerHTML = '<div style="color:#67c23a;padding:16px;text-align:center;">✅ 数据检查通过，无异常记录</div>';
      return;
    }

    const severityColors = { error: '#f56c6c', warning: '#e6a23c', info: '#909399' };
    const severityLabels = { error: '严重', warning: '警告', info: '提示' };

    ElTable.create({
      el: tableEl,
      columns: [
        { prop: 'typeLabel', label: '异常类型', width: 120 },
        {
          prop: 'severity', label: '级别', width: 70, align: 'center',
          formatter: (row) => `<span style="color:${severityColors[row.severity]};">${severityLabels[row.severity]}</span>`
        },
        { prop: 'sourceFileName', label: '来源文件', width: 170 },
        { prop: 'batchLabel', label: '批次', width: 100 },
        { prop: 'rowIndex', label: '行号', width: 70, align: 'center', formatter: (row) => row.rowIndex ?? '-' },
        { prop: 'description', label: '说明' }
      ],
      data: report.issues,
      maxHeight: 500
    });
  }

  /**
   * 打开预算设置弹窗
   */
  showBudgetModal() {
    // 部门清单：优先取分析结果，其次取标准记录
    let deptNames = [];
    if (this.analysisResult && this.analysisResult.departmentAmount.details.length > 0) {
      deptNames = this.analysisResult.departmentAmount.details.map(d => d.name);
    } else if (datasetManager.records.length > 0) {
      deptNames = Array.from(new Set(datasetManager.records.map(r => r.department).filter(Boolean)));
    }

    if (deptNames.length === 0) {
      ElMessage.warning('请先完成数据分析');
      return;
    }

    const rows = deptNames.map(dept => `
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
        <span style="width:120px;color:#303133;font-size:14px;">${this.escapeHtml(dept)}</span>
        <input class="el-input__inner" type="number" min="0" step="100"
          data-budget-dept="${this.escapeHtml(dept)}"
          value="${this.budgets[dept] ?? ''}" placeholder="不设置则留空"
          style="flex:1;">
      </div>
    `).join('');

    const contentEl = document.createElement('div');
    contentEl.innerHTML = `
      <div style="max-height:50vh;overflow-y:auto;">${rows}</div>
      <div style="color:#909399;font-size:12px;margin-top:8px;">
        占用率 ≥80% 标记为"接近上限"，&gt;100% 标记为"已超支"。预算会随分析方案一并保存。
      </div>
    `;

    const modal = ElModal.create({
      title: '设置部门年度预算',
      width: '480px',
      content: contentEl,
      onConfirm: () => {
        const budgets = {};
        contentEl.querySelectorAll('input[data-budget-dept]').forEach(input => {
          const val = parseFloat(input.value);
          if (!isNaN(val) && val > 0) {
            budgets[input.dataset.budgetDept] = val;
          }
        });
        this.budgets = budgets;
        // 重算预算占用并刷新
        if (datasetManager.records.length > 0) {
          this.budgetResult = comparisonModule.budgetUsage(datasetManager.records, this.budgets);
          this.tabChartsRendered.budget = false;
          this.renderBudgetTable();
          if (this.currentTab === 'budget') {
            this.renderCurrentTabCharts();
          }
        }
        ElMessage.success('预算已更新');
        return true;
      }
    });

    modal.open();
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

    // 预算设置按钮
    const budgetSettingBtn = document.getElementById('budgetSettingBtn');
    if (budgetSettingBtn) {
      budgetSettingBtn.addEventListener('click', () => this.showBudgetModal());
    }

    // 异常记录导出按钮
    const exportAnomaliesBtn = document.getElementById('exportAnomaliesBtn');
    if (exportAnomaliesBtn) {
      exportAnomaliesBtn.addEventListener('click', () => {
        if (this.anomalyReport) {
          exportModule.exportAnomaliesToCSV(this.anomalyReport);
        } else {
          ElMessage.warning('请先完成数据分析');
        }
      });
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
                <input type="radio" name="exportFormat" value="package" checked>
                <span class="export-option__label">
                  <span class="export-option__icon">📦</span>
                  <span class="export-option__text">
                    <strong>完整结果包（Excel）</strong>
                    <small>汇总/各分析视图/异常记录/来源文件/方案摘要</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="packageJson">
                <span class="export-option__label">
                  <span class="export-option__icon">🧾</span>
                  <span class="export-option__text">
                    <strong>完整结果包（JSON，仅Web版）</strong>
                    <small>含图表快照，VBA版不支持</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="excel">
                <span class="export-option__label">
                  <span class="export-option__icon">📊</span>
                  <span class="export-option__text">
                    <strong>Excel 文件</strong>
                    <small>经典4表：汇总/部门金额/部门数量/物品分类</small>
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
   * 构建完整导出结果包
   */
  buildPackage(includeChartImages = false) {
    const chartDefs = [
      { id: 'deptAmountBar', title: '各部门采购金额对比' },
      { id: 'deptAmountPie', title: '各部门采购金额占比' },
      { id: 'deptQuantityBar', title: '各部门采购数量对比' },
      { id: 'deptQuantityPie', title: '各部门采购数量占比' },
      { id: 'monthlyTrend', title: '月度采购金额趋势' },
      { id: 'categoryBar', title: '物品分类金额统计' },
      { id: 'categoryPie', title: '物品分类金额占比' },
      { id: 'batchCompareBar', title: '各批次采购金额对比' },
      { id: 'budgetBar', title: '部门预算占用' }
    ];
    return exportModule.buildExportPackage({
      dataset: datasetManager,
      statsResult: statisticsModule.getResult(),
      anomalyReport: this.anomalyReport,
      comparison: this.comparisonResult,
      budgetUsage: this.budgetResult,
      plan: this.currentPlan,
      budgets: this.budgets,
      options: anomalyChecker.options,
      chartSnapshots: exportModule.collectChartSnapshots(chartDefs, includeChartImages)
    });
  }

  /**
   * 执行导出
   */
  executeExport(modal) {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'package';
    const filename = document.getElementById('exportFilename')?.value || '办公用品采购统计结果';
    const result = statisticsModule.getResult();

    switch (format) {
      case 'package':
        exportModule.exportPackageToExcel(this.buildPackage(false), `${filename}-结果包.xlsx`);
        break;
      case 'packageJson':
        exportModule.exportPackageToJSON(this.buildPackage(true), `${filename}-结果包.json`);
        break;
      case 'excel':
        exportModule.exportToExcel(result, `${filename}.xlsx`);
        break;
      case 'charts': {
        const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie', 'categoryBar', 'categoryPie'];
        exportModule.exportAllCharts(chartIds, filename);
        break;
      }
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
    this.anomalyReport = null;
    this.comparisonResult = null;
    this.budgetResult = null;
    this.budgets = {};
    this.currentPlan = null;

    // 重置tab图表渲染状态
    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false,
      multiBatch: false,
      budget: false,
      anomalies: false
    };

    // 重置Excel处理器
    excelHandler.reset();

    // 重置数据集管理器
    datasetManager.reset();

    // 重置统计模块
    statisticsModule.reset();

    // 重置对比模块
    comparisonModule.reset();

    // 隐藏预览/来源文件/结果区域
    const previewContainer = document.getElementById('dataPreview');
    if (previewContainer) {
      previewContainer.classList.add('hidden');
      previewContainer.innerHTML = '';
    }

    const metaSection = document.getElementById('fileMetaSection');
    if (metaSection) {
      metaSection.classList.add('hidden');
      metaSection.innerHTML = '';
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
   * HTML 转义
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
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
      multiple: true,
      limit: 20,
      onSuccess: (file) => {
        this.handleFileAdded(file);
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
