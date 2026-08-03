/**
 * excel办公用品统计分析系统 - 主应用入口
 */

class App {
  constructor() {
    this.uploadInstance = null;
    this.currentTab = 'overview';
    this.isAnalyzed = false;
    this.analysisResult = null;

    this.multiImport = new MultiFileImport();
    this.planManager = new AnalysisPlanManager();
    this.currentPlan = null;
    this.records = [];
    this.anomalies = null;
    this.budgets = {};
    this.batchGroupBy = 'source';
    this._suppressRemoveCallback = false;

    this.tabChartsRendered = {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false,
      batchCompare: false,
      budget: false,
      anomalies: false
    };
  }

  init() {
    console.log('excel办公用品统计分析系统初始化...');
    this.initUpload();
    this.bindEvents();
    this.initTabs();
    this.refreshPlanSelect();
    console.log('系统初始化完成');
  }

  initUpload() {
    const uploadContainer = document.getElementById('uploadArea');
    if (!uploadContainer) return;

    this.uploadInstance = ElUpload.create({
      el: uploadContainer,
      accept: '.xlsx,.xls,.csv',
      multiple: true,
      limit: 20,
      onBatchSuccess: (addedFiles, allFiles) => {
        this.handleFilesAdded(allFiles);
      },
      onRemove: (file, files) => {
        this.handleFileRemoved(file, files);
      }
    });
  }

  async handleFilesAdded(fileList) {
    const existingNames = new Set(this.multiImport.files.map(f => f.file.name + '|' + f.file.size));
    const incoming = Array.isArray(fileList) ? fileList : [fileList];
    const newFiles = incoming.filter(f => !existingNames.has(f.name + '|' + f.size));

    if (newFiles.length > 0) {
      const loading = ElLoading.service({ text: '正在读取文件...', fullscreen: true });
      try {
        await this.multiImport.addFiles(newFiles.map(f => f.raw));
        if (this.currentPlan) {
          this.multiImport.setPlan(this.currentPlan);
        }
        ElMessage.success(`已导入 ${this.multiImport.files.length} 份文件`);
      } catch (e) {
        ElMessage.error('文件读取失败: ' + (e.error || e.message));
      } finally {
        loading.close();
      }
    }

    this.renderFileList();
    this.renderMappingSection();
    this.updateActionButtons();
  }

  handleFileRemoved(removedFile, remainingFiles) {
    if (this._suppressRemoveCallback) return;

    const removed = this.multiImport.files.find(f => f.file.name === removedFile.name && f.file.size === removedFile.size);
    if (removed) {
      this.multiImport.removeFile(removed.uid);
    }
    const remainingNames = new Set((remainingFiles || []).map(f => f.name + '|' + f.size));
    this.multiImport.files = this.multiImport.files.filter(f => remainingNames.has(f.file.name + '|' + f.file.size));

    this.clearAnalysisResults();
    this.renderFileList();
    this.renderMappingSection();
    this.updateActionButtons();
  }

  removeFile(uid) {
    const entry = this.multiImport.files.find(f => f.uid === uid);
    this.multiImport.removeFile(uid);

    if (this.uploadInstance && entry) {
      const uploadFiles = this.uploadInstance.getFiles();
      const match = uploadFiles.find(f => f.name === entry.meta.name && f.size === entry.meta.size);
      if (match) {
        this._suppressRemoveCallback = true;
        try {
          this.uploadInstance.removeFile(match.uid);
        } finally {
          this._suppressRemoveCallback = false;
        }
      }
    }

    this.clearAnalysisResults();
    this.renderFileList();
    this.renderMappingSection();
    this.updateActionButtons();
  }

  clearAnalysisResults() {
    this.isAnalyzed = false;
    this.analysisResult = null;
    this.records = [];
    this.anomalies = null;

    this.tabChartsRendered = {
      overview: false, deptAmount: false, deptQuantity: false, category: false,
      batchCompare: false, budget: false, anomalies: false
    };

    statisticsModule.reset();

    const anomalyBanner = document.getElementById('anomalyBanner');
    if (anomalyBanner) { anomalyBanner.classList.add('hidden'); anomalyBanner.innerHTML = ''; }

    const resultSection = document.getElementById('resultSection');
    if (resultSection) resultSection.classList.add('hidden');

    ['totalAmount', 'totalQuantity', 'departmentCount', 'categoryCount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '--';
    });

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) { exportBtn.disabled = true; exportBtn.classList.add('is-disabled'); }

    if (window.chartManager) chartManager.disposeAll();
  }

  renderFileList() {
    const section = document.getElementById('fileListSection');
    if (!section) return;

    if (this.multiImport.files.length === 0) {
      section.classList.add('hidden');
      section.innerHTML = '';
      return;
    }

    const totalRows = this.multiImport.files.reduce((s, f) => s + f.meta.rowCount, 0);
    section.classList.remove('hidden');
    section.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            来源文件清单（共 ${this.multiImport.files.length} 份，${totalRows} 条记录）
          </div>
        </div>
        <div class="section-body">
          <div id="fileListContainer" style="display:flex; flex-direction:column; gap:12px;"></div>
        </div>
      </div>
    `;

    const container = document.getElementById('fileListContainer');
    this.multiImport.files.forEach(entry => {
      const meta = entry.meta;
      const card = document.createElement('div');
      card.style.cssText = 'border:1px solid #ebeef5; border-radius:8px; padding:14px; background:#fafafa;';
      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <div style="font-weight:600; color:#303133;">📄 ${this.escapeHtml(meta.name)}</div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:12px; color:#909399;">${meta.rowCount} 条 · ${this.formatSize(meta.size)}</span>
            <button type="button" class="el-button el-button--danger el-button--small" data-action="remove-file" data-uid="${meta.id}">移除</button>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
          <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; color:#909399;">
            来源标签
            <input type="text" data-field="source" data-uid="${meta.id}" value="${this.escapeHtml(meta.source)}" style="height:32px; padding:0 8px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px; color:#303133;">
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; color:#909399;">
            时间范围
            <input type="text" data-field="timeRange" data-uid="${meta.id}" value="${this.escapeHtml(meta.timeRange)}" style="height:32px; padding:0 8px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px; color:#303133;">
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; color:#909399;">
            批次备注
            <input type="text" data-field="batchNote" data-uid="${meta.id}" value="${this.escapeHtml(meta.batchNote)}" style="height:32px; padding:0 8px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px; color:#303133;">
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; color:#909399;">
            数据版本
            <input type="text" data-field="dataVersion" data-uid="${meta.id}" value="${this.escapeHtml(meta.dataVersion)}" style="height:32px; padding:0 8px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px; color:#303133;">
          </label>
        </div>
      `;
      container.appendChild(card);
    });

    container.querySelectorAll('input[data-field]').forEach(input => {
      input.addEventListener('change', (e) => {
        const uid = e.target.dataset.uid;
        const field = e.target.dataset.field;
        this.multiImport.updateMeta(uid, { [field]: e.target.value });
      });
    });
    container.querySelectorAll('[data-action="remove-file"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const uid = e.currentTarget.dataset.uid;
        this.removeFile(uid);
      });
    });
  }

  renderMappingSection() {
    const section = document.getElementById('mappingSection');
    if (!section) return;

    if (this.multiImport.files.length === 0) {
      section.classList.add('hidden');
      section.innerHTML = '';
      return;
    }

    section.classList.remove('hidden');
    let hasIssue = false;
    const tables = this.multiImport.files.map(entry => {
      const { mappingResult, parseResult, meta } = entry;
      const headers = parseResult.headers;
      const rows = DataContract.STANDARD_FIELDS.map(field => {
        const m = mappingResult.mapping[field.key];
        const isMissing = field.required && m.index === -1;
        const amb = mappingResult.ambiguous.find(a => a.field === field.key);
        if (isMissing || amb) hasIssue = true;
        const statusHtml = m.index === -1
          ? (field.required ? '<span style="color:#f56c6c;">必填缺失</span>' : '<span style="color:#909399;">未识别</span>')
          : (amb ? '<span style="color:#e6a23c;">需确认</span>' : '<span style="color:#67c23a;">已识别</span>');
        const conf = m.index !== -1 ? `<span style="font-size:12px;color:#909399;">${Math.round(m.confidence*100)}%</span>` : '';
        const options = [`<option value="-1">— 未映射 —</option>`].concat(
          headers.map((h, i) => `<option value="${i}" ${m.index === i ? 'selected' : ''}>${this.escapeHtml(h)}</option>`)
        ).join('');
        return `
          <tr>
            <td style="padding:8px 10px;">${field.label}${field.required ? '<span style="color:#f56c6c;">*</span>' : ''}</td>
            <td style="padding:8px 10px;">
              <select data-uid="${meta.id}" data-field="${field.key}" class="mapping-select" style="width:100%; height:30px; padding:0 6px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px;">
                ${options}
              </select>
            </td>
            <td style="padding:8px 10px; text-align:center;">${conf}</td>
            <td style="padding:8px 10px; text-align:center;">${statusHtml}</td>
          </tr>
        `;
      }).join('');

      return `
        <div style="margin-bottom:16px;">
          <div style="font-weight:600; margin-bottom:8px; color:#303133;">📄 ${this.escapeHtml(meta.name)}</div>
          <table style="width:100%; border-collapse:collapse; font-size:13px; border:1px solid #ebeef5;">
            <thead>
              <tr style="background:#f5f7fa;">
                <th style="padding:8px 10px; text-align:left; width:120px;">标准字段</th>
                <th style="padding:8px 10px; text-align:left;">映射到源列</th>
                <th style="padding:8px 10px; width:80px;">置信度</th>
                <th style="padding:8px 10px; width:100px;">状态</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }).join('');

    section.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            列映射确认
            ${hasIssue ? '<span style="color:#e6a23c; font-size:13px; font-weight:normal; margin-left:10px;">部分字段需确认或缺失，请检查后再分析</span>' : '<span style="color:#67c23a; font-size:13px; font-weight:normal; margin-left:10px;">识别完成，可直接分析或微调</span>'}
          </div>
        </div>
        <div class="section-body">
          ${tables}
        </div>
      </div>
    `;

    section.querySelectorAll('.mapping-select').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const uid = e.target.dataset.uid;
        const field = e.target.dataset.field;
        this.multiImport.setMapping(uid, field, e.target.value);
        this.renderMappingSection();
        this.updateActionButtons();
      });
    });
  }

  getMappingIssues() {
    const missing = [];
    const ambiguous = [];
    this.multiImport.files.forEach(f => {
      // 动态计算必填缺失（反映手动映射后的最新状态）
      DataContract.STANDARD_FIELDS.filter(s => s.required).forEach(field => {
        if (f.mappingResult.mapping[field.key].index === -1) {
          missing.push(f.meta.name + ': ' + field.label);
        }
      });
      f.mappingResult.ambiguous.forEach(a => {
        const field = DataContract.STANDARD_FIELDS.find(s => s.key === a.field);
        if (field) ambiguous.push(f.meta.name + ': ' + field.label);
      });
    });
    return { missing, ambiguous };
  }

  updateActionButtons() {
    const hasFiles = this.multiImport.files.length > 0;
    const { missing } = this.getMappingIssues();
    const canAnalyze = hasFiles && missing.length === 0;
    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) {
      analyzeBtn.disabled = !canAnalyze;
      analyzeBtn.classList.toggle('is-disabled', !canAnalyze);
      analyzeBtn.title = (hasFiles && missing.length > 0) ? '请先在列映射确认中补全必填字段' : '';
    }
  }

  async analyzeData() {
    if (this.multiImport.files.length === 0) {
      ElMessage.warning('请先上传采购文件');
      return;
    }

    const { missing, ambiguous } = this.getMappingIssues();

    if (missing.length > 0) {
      ElMessage.error('以下必填字段未识别，请先在"列映射确认"中完成映射：' + missing.join('；'));
      document.getElementById('mappingSection')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const doAnalyze = () => {
      this._runAnalysis();
    };

    if (ambiguous.length > 0) {
      ElModal.confirm({
        title: '列映射需确认',
        message: '以下字段置信度较低，建议确认后再分析：\n' + ambiguous.join('；') + '\n\n是否仍要继续分析？',
        confirmText: '继续分析',
        cancelText: '返回修改',
        type: 'warning'
      }).then(doAnalyze).catch(() => {
        document.getElementById('mappingSection')?.scrollIntoView({ behavior: 'smooth' });
      });
      return;
    }

    this._runAnalysis();
  }

  _runAnalysis() {
    const loading = ElLoading.service({ text: '正在识别、清洗、合并并分析数据...', fullscreen: true });

    try {
      this.records = this.multiImport.buildRecords();

      const baseRules = this.currentPlan ? this.currentPlan.anomalyRules : null;
      const rules = Object.assign({}, DataContract.DEFAULT_ANOMALY_RULES, baseRules || {}, {
        crossFileDuplicate: true
      });
      const validator = new DataValidator(rules);
      this.anomalies = validator.validate(this.records);

      if (this.currentPlan && this.currentPlan.budgets) {
        this.budgets = { ...this.currentPlan.budgets };
      }

      const budgetThresholds = this.currentPlan && this.currentPlan.budgetThresholds
        ? this.currentPlan.budgetThresholds
        : undefined;

      const options = {
        batchGroupBy: this.batchGroupBy,
        budgets: this.budgets,
        budgetThresholds,
        anomalies: this.anomalies
      };

      const result = statisticsModule.analyzeRecords(this.records, options);
      this.showAnalysisResult(result);
      this.showAnomalyBanner();
      this.isAnalyzed = true;
      ElMessage.success(`数据分析完成，共 ${this.records.length} 条记录，${this.anomalies.summary.total} 条异常待复核`);
      this.switchTab('overview');
    } catch (error) {
      console.error('分析错误:', error);
      ElMessage.error(error.message || '数据分析失败');
    } finally {
      loading.close();
    }
  }

  showAnomalyBanner() {
    const banner = document.getElementById('anomalyBanner');
    if (!banner || !this.anomalies) return;
    const { summary } = this.anomalies;
    if (summary.total === 0) {
      banner.classList.add('hidden');
      return;
    }
    banner.classList.remove('hidden');
    const color = summary.error > 0 ? '#f56c6c' : '#e6a23c';
    banner.innerHTML = `
      <div style="background:${color}10; border:1px solid ${color}50; border-radius:8px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
        <div style="color:${color}; font-size:14px;">
          ⚠️ 检测到 <strong>${summary.total}</strong> 条异常记录
          （错误 ${summary.error}、警告 ${summary.warning}、提示 ${summary.info}），请前往「异常复核」标签页核对。
        </div>
        <button type="button" class="el-button el-button--text el-button--small" id="gotoAnomalyBtn">查看详情 →</button>
      </div>
    `;
    const btn = document.getElementById('gotoAnomalyBtn');
    if (btn) btn.addEventListener('click', () => this.switchTab('anomalies'));
  }

  showAnalysisResult(result) {
    this.analysisResult = result;
    this.tabChartsRendered = {
      overview: false, deptAmount: false, deptQuantity: false, category: false,
      batchCompare: false, budget: false, anomalies: false
    };

    this.updateStatCards(result.summary);

    const resultSection = document.getElementById('resultSection');
    if (resultSection) resultSection.classList.remove('hidden');

    this.renderCurrentTabCharts();
    this.renderDataTables(result);
    this.renderBatchCompare(result.batchCompare);
    this.renderBudget(result.budgetAlerts);
    this.renderAnomalies(result.anomalies);

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.classList.remove('is-disabled');
    }
  }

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

  renderCurrentTabCharts() {
    if (!this.analysisResult) return;
    const result = this.analysisResult;
    const tabName = this.currentTab;

    if (this.tabChartsRendered[tabName]) {
      requestAnimationFrame(() => chartManager.resizeAll());
      return;
    }

    requestAnimationFrame(() => {
      switch (tabName) {
        case 'overview': this.renderOverviewCharts(result); break;
        case 'deptAmount': this.renderDeptAmountCharts(result); break;
        case 'deptQuantity': this.renderDeptQuantityCharts(result); break;
        case 'category': this.renderCategoryCharts(result); break;
        case 'batchCompare': this.renderBatchCompareCharts(result); break;
        case 'budget': this.renderBudgetCharts(result); break;
      }
      this.tabChartsRendered[tabName] = true;
      requestAnimationFrame(() => chartManager.resizeAll());
    });
  }

  renderOverviewCharts(result) {
    const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie', 'monthlyTrend'];
    chartIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    });

    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart('deptAmountBar', {
        title: '', xAxisData: result.departmentAmount.labels,
        seriesData: result.departmentAmount.values, seriesName: '采购金额', showPercentage: true
      });
      chartManager.createPieChart('deptAmountPie', {
        title: '', data: result.departmentAmount.details.map(d => ({ name: d.name, value: d.amount }))
      });
    }
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart('deptQuantityBar', {
        title: '', xAxisData: result.departmentQuantity.labels,
        seriesData: result.departmentQuantity.values, seriesName: '采购数量', showPercentage: true
      });
      chartManager.createPieChart('deptQuantityPie', {
        title: '', data: result.departmentQuantity.details.map(d => ({ name: d.name, value: d.quantity }))
      });
    }
    if (result.monthlyData.labels.length > 0) {
      chartManager.createLineChart('monthlyTrend', {
        title: '月度采购金额趋势', xAxisData: result.monthlyData.labels,
        seriesData: result.monthlyData.values, seriesName: '采购金额', areaStyle: true
      });
    }

    setTimeout(() => {
      chartIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); }
      });
    }, 50);
  }

  renderDeptAmountCharts(result) {
    const chartId = 'deptAmountBarDetail';
    const el = document.getElementById(chartId);
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart(chartId, {
        title: '各部门采购金额统计', xAxisData: result.departmentAmount.labels,
        seriesData: result.departmentAmount.values, seriesName: '采购金额', showPercentage: true
      });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderDeptQuantityCharts(result) {
    const chartId = 'deptQuantityBarDetail';
    const el = document.getElementById(chartId);
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart(chartId, {
        title: '各部门采购数量统计', xAxisData: result.departmentQuantity.labels,
        seriesData: result.departmentQuantity.values, seriesName: '采购数量', showPercentage: true
      });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderCategoryCharts(result) {
    const chartIds = ['categoryBar', 'categoryPie'];
    chartIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    });
    if (result.categoryData.labels.length > 0) {
      chartManager.createBarChart('categoryBar', {
        title: '', xAxisData: result.categoryData.labels.slice(0, 10),
        seriesData: result.categoryData.values.slice(0, 10), seriesName: '金额'
      });
      chartManager.createPieChart('categoryPie', {
        title: '', data: result.categoryData.details.slice(0, 10).map(d => ({ name: d.name, value: d.amount }))
      });
    }
    setTimeout(() => {
      chartIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); }
      });
    }, 50);
  }

  renderBatchCompareCharts(result) {
    const bc = result.batchCompare;
    if (!bc || bc.groups.length === 0) return;
    const el = document.getElementById('batchCompareBar');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    chartManager.createBarChart('batchCompareBar', {
      title: '', xAxisData: bc.labels,
      seriesData: bc.groups.map(g => g.totalAmount), seriesName: '采购金额', showPercentage: false
    });
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderBudgetCharts(result) {
    const ba = result.budgetAlerts;
    if (!ba) return;
    const el = document.getElementById('budgetBar');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (ba.items.length > 0) {
      chartManager.createBarChart('budgetBar', {
        title: '部门预算占用率(%)', xAxisData: ba.items.map(i => i.department),
        seriesData: ba.items.map(i => i.usageRate), seriesName: '占用率(%)', showPercentage: false
      });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderDataTables(result) {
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

  renderBatchCompare(bc) {
    if (!bc) return;
    const tableEl = document.getElementById('batchCompareTable');
    if (tableEl && bc.groups.length > 0) {
      ElTable.create({
        el: tableEl,
        columns: [
          { prop: 'label', label: '批次', width: 180 },
          { prop: 'recordCount', label: '记录数', align: 'center' },
          { prop: 'totalAmount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'totalQuantity', label: '采购数量', align: 'right' },
          { prop: 'fileIds', label: '来源文件数', align: 'center', formatter: (row) => row.fileIds.length }
        ],
        data: bc.groups
      });
    }

    const matrixEl = document.getElementById('batchMatrixTable');
    if (matrixEl && bc.departments.length > 0) {
      const columns = [
        { prop: '_dept', label: '部门', width: 160 },
        ...bc.groups.map(g => ({ prop: g.key, label: g.label, align: 'right', type: 'currency' }))
      ];
      const data = bc.departments.map(dept => {
        const row = { _dept: dept };
        bc.groups.forEach(g => { row[g.key] = bc.deptMatrix[dept][g.key] || 0; });
        return row;
      });
      ElTable.create({ el: matrixEl, columns, data });
    }
  }

  renderBudget(ba) {
    if (!ba) return;
    const tableEl = document.getElementById('budgetTable');
    if (!tableEl) return;

    const columns = [
      { prop: 'department', label: '部门', width: 160 },
      { prop: 'budget', label: '预算金额', align: 'right', type: 'currency' },
      { prop: 'used', label: '已用金额', align: 'right', type: 'currency' },
      { prop: 'remaining', label: '剩余金额', align: 'right', type: 'currency' },
      { prop: 'usageRate', label: '占用率', align: 'center', formatter: (row) => row.usageRate + '%' },
      { prop: 'level', label: '状态', align: 'center', formatter: (row) => {
        const map = { ok: '正常', warning: '预警', danger: '超预算', unset: '未设置' };
        return map[row.level] || row.level;
      }}
    ];

    const data = ba.items.map(i => ({ ...i }));
    ElTable.create({ el: tableEl, columns, data });

    this.renderBudgetEditor(ba);
  }

  renderBudgetEditor(ba) {
    const tableEl = document.getElementById('budgetTable');
    if (!tableEl) return;
    const depts = ba.items.map(i => i.department);
    if (depts.length === 0) return;

    let editor = document.getElementById('budgetEditor');
    if (!editor) {
      editor = document.createElement('div');
      editor.id = 'budgetEditor';
      editor.style.cssText = 'margin-top:16px; padding:12px; background:#f5f7fa; border-radius:8px;';
      tableEl.parentNode.appendChild(editor);
    }

    editor.innerHTML = `
      <div style="font-weight:600; margin-bottom:10px; color:#303133;">设置各部门年度预算（留空表示不设预算）</div>
      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px;" id="budgetInputs"></div>
    `;
    const inputs = document.getElementById('budgetInputs');
    depts.forEach(dept => {
      const val = this.budgets[dept] != null ? this.budgets[dept] : '';
      const wrap = document.createElement('label');
      wrap.style.cssText = 'display:flex; flex-direction:column; gap:4px; font-size:12px; color:#909399;';
      wrap.innerHTML = `
        ${this.escapeHtml(dept)}
        <input type="number" min="0" data-dept="${this.escapeHtml(dept)}" value="${val}" style="height:32px; padding:0 8px; border:1px solid #dcdfe6; border-radius:4px; font-size:13px; color:#303133;">
      `;
      inputs.appendChild(wrap);
    });
  }

  applyBudget() {
    const inputs = document.querySelectorAll('#budgetInputs input[data-dept]');
    const newBudgets = {};
    inputs.forEach(input => {
      const v = parseFloat(input.value);
      if (!isNaN(v) && v > 0) newBudgets[input.dataset.dept] = v;
    });
    this.budgets = newBudgets;

    const warningInput = document.getElementById('budgetWarning');
    const warningVal = warningInput ? (parseFloat(warningInput.value) / 100) : 0.8;
    const thresholds = { warning: warningVal, danger: 1.0 };

    const ba = statisticsModule.analyzeBudgetAlerts(this.records, this.budgets, thresholds);
    this.analysisResult.budgetAlerts = ba;
    this.tabChartsRendered.budget = false;
    this.renderBudget(ba);
    this.renderCurrentTabCharts();
    ElMessage.success('预算已应用');
  }

  renderAnomalies(anomalyResult) {
    const tableEl = document.getElementById('anomalyTable');
    if (!tableEl) return;
    if (!anomalyResult || anomalyResult.anomalies.length === 0) {
      tableEl.innerHTML = '<div style="padding:24px; text-align:center; color:#67c23a;">✅ 未检测到异常记录</div>';
      return;
    }
    ElTable.create({
      el: tableEl,
      columns: [
        { prop: 'fileName', label: '来源文件', width: 200 },
        { prop: 'rowIndex', label: '行号', align: 'center', width: 70 },
        { prop: 'level', label: '级别', align: 'center', width: 80, formatter: (row) => {
          const map = { error: '错误', warning: '警告', info: '提示' };
          return map[row.level] || row.level;
        }},
        { prop: 'code', label: '异常类型', width: 180 },
        { prop: 'message', label: '说明' },
        { prop: 'department', label: '部门', width: 120, formatter: (row) => row.record.department },
        { prop: 'itemName', label: '物品', width: 140, formatter: (row) => row.record.itemName },
        { prop: 'amount', label: '金额', align: 'right', formatter: (row) => row.record.amount }
      ],
      data: anomalyResult.anomalies
    });
  }

  rebatchCompare() {
    const sel = document.getElementById('batchGroupBy');
    if (sel) this.batchGroupBy = sel.value;
    const bc = statisticsModule.analyzeBatchCompare(this.records, this.batchGroupBy);
    this.analysisResult.batchCompare = bc;
    this.tabChartsRendered.batchCompare = false;
    this.renderBatchCompare(bc);
    this.renderCurrentTabCharts();
  }

  bindEvents() {
    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', () => this.analyzeData());

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', () => this.showExportOptions());

    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => this.resetAnalysis());

    const applyBudgetBtn = document.getElementById('applyBudgetBtn');
    if (applyBudgetBtn) applyBudgetBtn.addEventListener('click', () => this.applyBudget());

    const batchGroupBy = document.getElementById('batchGroupBy');
    if (batchGroupBy) batchGroupBy.addEventListener('change', () => this.rebatchCompare());

    const savePlanBtn = document.getElementById('savePlanBtn');
    if (savePlanBtn) savePlanBtn.addEventListener('click', () => this.saveCurrentPlan());

    const managePlanBtn = document.getElementById('managePlanBtn');
    if (managePlanBtn) managePlanBtn.addEventListener('click', () => this.managePlans());

    const planSelect = document.getElementById('planSelect');
    if (planSelect) planSelect.addEventListener('change', (e) => this.loadPlan(e.target.value));

    window.addEventListener('resize', () => chartManager.resizeAll());
  }

  refreshPlanSelect() {
    const sel = document.getElementById('planSelect');
    if (!sel) return;
    const plans = this.planManager.list();
    sel.innerHTML = '<option value="">默认方案</option>' +
      plans.map(p => `<option value="${p.id}">${this.escapeHtml(p.name)}</option>`).join('');
  }

  loadPlan(planId) {
    if (!planId) {
      this.currentPlan = null;
      this.multiImport.setPlan(null);
      if (this.multiImport.files.length > 0) this.renderMappingSection();
      ElMessage.info('已切换为默认方案');
      return;
    }
    const plan = this.planManager.get(planId);
    if (!plan) return;
    this.currentPlan = plan;
    this.multiImport.setPlan(plan);
    if (plan.budgets) this.budgets = { ...plan.budgets };
    if (this.multiImport.files.length > 0) this.renderMappingSection();
    ElMessage.success(`已加载方案：${plan.name}`);
  }

  saveCurrentPlan() {
    const name = prompt('请输入分析方案名称：', this.currentPlan ? this.currentPlan.name : '我的分析方案');
    if (!name) return;

    const columnPatterns = {};
    if (this.multiImport.files.length > 0) {
      const first = this.multiImport.files[0];
      const mapper = new ColumnMapper();
      Object.assign(columnPatterns, mapper.extractPatterns(first.parseResult.headers, first.mappingResult.mapping));
    }

    const plan = this.planManager.createFromContext({
      name,
      description: '',
      columnPatterns,
      anomalyRules: this.currentPlan ? this.currentPlan.anomalyRules : null,
      budgets: this.budgets,
      defaultSource: this.currentPlan ? this.currentPlan.defaultSource : '',
      defaultDataVersion: this.currentPlan ? this.currentPlan.defaultDataVersion : 'v1.0'
    });

    if (this.currentPlan && this.currentPlan.id) {
      plan.id = this.currentPlan.id;
      plan.createdAt = this.currentPlan.createdAt;
    }
    this.planManager.save(plan);
    this.currentPlan = plan;
    this.refreshPlanSelect();
    const sel = document.getElementById('planSelect');
    if (sel) sel.value = plan.id;
    ElMessage.success(`方案「${name}」已保存`);
  }

  managePlans() {
    const plans = this.planManager.list();
    if (plans.length === 0) {
      ElMessage.info('暂无已保存的方案');
      return;
    }
    const listHtml = plans.map(p => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; border-bottom:1px solid #ebeef5;">
        <div>
          <div style="font-weight:600; color:#303133;">${this.escapeHtml(p.name)}</div>
          <div style="font-size:12px; color:#909399;">更新于 ${new Date(p.updatedAt).toLocaleString('zh-CN')} · 预算部门 ${p.budgets ? Object.keys(p.budgets).length : 0} 个</div>
        </div>
        <button type="button" class="el-button el-button--danger el-button--small" data-plan-id="${p.id}">删除</button>
      </div>
    `).join('');

    const modal = ElModal.create({
      title: '管理分析方案',
      width: '480px',
      content: `<div>${listHtml}</div>`,
      showFooter: true,
      onConfirm: () => true
    });
    modal.open();

    setTimeout(() => {
      const body = modal.getBody();
      if (!body) return;
      body.querySelectorAll('[data-plan-id]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const id = e.currentTarget.dataset.planId;
          this.planManager.remove(id);
          if (this.currentPlan && this.currentPlan.id === id) {
            this.currentPlan = null;
            const sel = document.getElementById('planSelect');
            if (sel) sel.value = '';
          }
          this.refreshPlanSelect();
          modal.close();
          ElMessage.success('方案已删除');
        });
      });
    }, 50);
  }

  initTabs() {
    const tabs = document.querySelectorAll('.el-tabs__item');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
    });
  }

  switchTab(tabName) {
    const tabs = document.querySelectorAll('.el-tabs__item');
    tabs.forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.tab === tabName);
    });
    const panes = document.querySelectorAll('.el-tab-pane');
    panes.forEach(pane => {
      pane.classList.toggle('is-active', pane.id === `pane-${tabName}`);
    });
    this.currentTab = tabName;
    if (this.isAnalyzed && this.analysisResult) {
      this.renderCurrentTabCharts();
    }
  }

  showExportOptions() {
    const result = statisticsModule.getResult();
    if (!result) {
      ElMessage.warning('请先进行数据分析');
      return;
    }

    const modal = ElModal.create({
      title: '导出统计结果',
      width: '560px',
      content: `
        <div class="export-options">
          <div class="form-group">
            <label class="form-label">选择导出格式</label>
            <div class="export-format-options">
              <label class="export-option">
                <input type="radio" name="exportFormat" value="packageExcel" checked>
                <span class="export-option__label">
                  <span class="export-option__icon">📦</span>
                  <span class="export-option__text">
                    <strong>完整结果包 (Excel)</strong>
                    <small>汇总/异常/对比/预算/来源/方案，多工作表</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="packageJSON">
                <span class="export-option__label">
                  <span class="export-option__icon">📦</span>
                  <span class="export-option__text">
                    <strong>完整结果包 (JSON)</strong>
                    <small>含图表快照，仅Web版支持（VBA不支持JSON）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="excel">
                <span class="export-option__label">
                  <span class="export-option__icon">📊</span>
                  <span class="export-option__text">
                    <strong>Excel 统计报表</strong>
                    <small>原有统计表格（兼容VBA口径）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="charts">
                <span class="export-option__label">
                  <span class="export-option__icon">📈</span>
                  <span class="export-option__text">
                    <strong>图表图片</strong>
                    <small>导出所有统计图表为PNG</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="json">
                <span class="export-option__label">
                  <span class="export-option__icon">📝</span>
                  <span class="export-option__text">
                    <strong>JSON 数据</strong>
                    <small>原始统计数据（仅Web版）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="csv">
                <span class="export-option__label">
                  <span class="export-option__icon">📋</span>
                  <span class="export-option__text">
                    <strong>CSV 明细</strong>
                    <small>导出清洗后的标准记录为CSV</small>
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
            display: flex; align-items: center; gap: 12px;
            padding: 12px 16px; border: 1px solid var(--el-border-color);
            border-radius: var(--el-border-radius-base); width: 100%; transition: var(--el-transition-all);
          }
          .export-option input:checked + .export-option__label {
            border-color: var(--el-color-primary); background-color: var(--el-color-primary-light-9);
          }
          .export-option__icon { font-size: 24px; }
          .export-option__text { display: flex; flex-direction: column; }
          .export-option__text strong { font-size: 14px; color: var(--el-text-color-primary); }
          .export-option__text small { font-size: 12px; color: var(--el-text-color-secondary); }
        </style>
      `,
      onConfirm: () => { this.executeExport(modal); return true; }
    });
    modal.open();
  }

  executeExport(modal) {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'packageExcel';
    const filename = document.getElementById('exportFilename')?.value || '办公用品采购统计结果';
    const result = statisticsModule.getResult();

    const chartIds = [
      'deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie',
      'monthlyTrend', 'categoryBar', 'categoryPie',
      'deptAmountBarDetail', 'deptQuantityBarDetail',
      'batchCompareBar', 'budgetBar'
    ];

    if (format === 'packageExcel' || format === 'packageJSON') {
      const pkg = exportModule.buildExportPackage({
        sourceFiles: this.multiImport.getFilesSummary(),
        analysisPlan: this.currentPlan,
        records: this.records,
        anomalies: this.anomalies,
        statistics: statisticsModule,
        chartIds: format === 'packageJSON' ? chartIds : []
      });
      if (format === 'packageExcel') {
        exportModule.exportPackageExcel(pkg, `${filename}.xlsx`);
      } else {
        exportModule.exportPackageJSON(pkg, `${filename}.json`);
      }
      return;
    }

    switch (format) {
      case 'excel':
        exportModule.exportToExcel(result, `${filename}.xlsx`);
        break;
      case 'charts':
        exportModule.exportAllCharts(chartIds, filename);
        break;
      case 'json':
        exportModule.exportToJSON(result, `${filename}.json`);
        break;
      case 'csv':
        this.exportRecordsCSV(filename);
        break;
    }
  }

  exportRecordsCSV(filename) {
    if (!this.records || this.records.length === 0) {
      ElMessage.warning('没有可导出的记录');
      return;
    }
    const headers = ['来源文件', '部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '日期', '月份', '来源标签', '批次备注', '数据版本'];
    const data = this.records.map(r => [
      r._fileName || '', r.department, r.itemName, r.specification, r.unit,
      r.quantity, r.unitPrice, r.amount, r.date || '', r.month || '',
      r.source, r.batchNote, r.dataVersion
    ]);
    exportModule.exportToCSV(headers, data, `${filename}.csv`);
  }

  resetAnalysis(showMessage = true) {
    this.clearAnalysisResults();
    this.budgets = {};
    this.multiImport.reset();

    const previewContainer = document.getElementById('dataPreview');
    if (previewContainer) { previewContainer.classList.add('hidden'); previewContainer.innerHTML = ''; }

    const fileListSection = document.getElementById('fileListSection');
    if (fileListSection) { fileListSection.classList.add('hidden'); fileListSection.innerHTML = ''; }

    const mappingSection = document.getElementById('mappingSection');
    if (mappingSection) { mappingSection.classList.add('hidden'); mappingSection.innerHTML = ''; }

    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) { analyzeBtn.disabled = true; analyzeBtn.classList.add('is-disabled'); }

    if (this.uploadInstance) this.uploadInstance.reset();

    if (showMessage) ElMessage.info('已重置，可以重新上传文件');
  }

  escapeHtml(text) {
    if (text == null) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
  }

  formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

const app = new App();
document.addEventListener('DOMContentLoaded', () => app.init());
window.app = app;
