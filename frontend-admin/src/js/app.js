/**
 * excel办公用品统计分析系统 - 主应用入口（审计台账增强版）
 *
 * 保持原有的标签页 + 图表懒加载架构，新增：
 *  - 多文件导入（MultiImportManager）
 *  - 列映射自动识别 + 手动确认（ColumnMapper）
 *  - 异常检查、多批次对比、部门预算提醒（AuditModule）
 *  - 分析方案保存/复用（SchemaManager）
 *  - 完整结果包导出（Excel/JSON，Web/VBA 对齐）
 */

class App {
  constructor() {
    this.importManager = new MultiImportManager.Manager();
    this.currentTab = 'overview';
    this.isAnalyzed = false;
    this.analysisResult = null;
    this.activeScheme = null;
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
    console.log('excel办公用品统计分析系统初始化（审计台账版）...');
    this.initUpload();
    this.bindEvents();
    this.initTabs();
    this.loadActiveScheme();
    console.log('系统初始化完成');
  }

  loadActiveScheme() {
    const scheme = SchemaManager.getActiveScheme();
    if (scheme) {
      this.activeScheme = scheme;
      const replay = this.importManager.applyScheme(scheme);
      if (replay.missing.length > 0) {
        ElMessage.warning(`方案"${scheme.name}"已加载，但 ${replay.missing.length} 个列映射未在当前文件中命中，请检查`);
      } else {
        ElMessage.success(`已加载分析方案：${scheme.name}`);
      }
    }
  }

  initUpload() {
    const uploadContainer = document.getElementById('uploadArea');
    if (!uploadContainer) return;

    this.uploadInstance = ElUpload.create({
      el: uploadContainer,
      accept: '.xlsx,.xls,.csv',
      multiple: true,
      limit: 20,
      onSuccess: (file, files) => this.handleFileAdded(file, files),
      onRemove: () => this.checkAnalyzeState()
    });
  }

  async handleFileAdded(fileInfo) {
    const loading = ElLoading.service({ text: '正在读取文件...', fullscreen: true });
    try {
      const entry = await this.importManager.addFile(fileInfo.raw);
      if (entry.parseError) {
        ElMessage.error(`${fileInfo.name} 读取失败：${entry.parseError}`);
      } else {
        const warn = entry.columnMapping.warnings;
        if (warn && warn.length) {
          ElMessage.warning(`${fileInfo.name}：${warn.join('；')}`);
        } else {
          ElMessage.success(`${fileInfo.name} 读取成功，共 ${entry.meta.rowCount} 条数据`);
        }
      }
      this.renderFileMetaPanel();
      this.checkAnalyzeState();
    } catch (error) {
      console.error('文件读取错误:', error);
      ElMessage.error(error.error || error.message || '文件读取失败');
    } finally {
      loading.close();
    }
  }

  renderFileMetaPanel() {
    const panel = document.getElementById('fileMetaPanel');
    if (!panel) return;
    const summaries = this.importManager.getFileSummaries();
    if (summaries.length === 0) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      return;
    }
    panel.classList.remove('hidden');
    panel.innerHTML = `
      <div class="file-meta-header">
        <span>已导入 ${summaries.length} 个文件</span>
        <button type="button" class="el-button el-button--small el-button--primary" id="editAllMetaBtn">批量编辑标签/批次</button>
      </div>
      <div class="file-meta-list">
        ${summaries.map(f => `
          <div class="file-meta-item" data-fid="${f.id}">
            <div class="file-meta-item__head">
              <span class="file-meta-item__name" title="${this.escapeHtml(f.name)}">📄 ${this.escapeHtml(f.name)}</span>
              <span class="file-meta-item__badge ${f.confirmed ? 'is-ok' : (f.confidence >= 0.8 ? 'is-warn' : 'is-err')}">
                ${f.parseError ? '解析失败' : (f.confirmed ? '已确认' : `识别 ${Math.round(f.confidence * 100)}%`)}
              </span>
              <button type="button" class="el-button el-button--text el-button--small" data-act="edit-meta">编辑</button>
              <button type="button" class="el-button el-button--text el-button--small" data-act="edit-map">列映射</button>
              <button type="button" class="el-button el-button--text el-button--small is-danger" data-act="remove">移除</button>
            </div>
            <div class="file-meta-item__meta">
              <span>${f.rowCount} 行 · 清洗空白行 ${f.blankRowCount}</span>
              <span>时间范围：${(f.timeRange && f.timeRange.start) || '—'} ~ ${(f.timeRange && f.timeRange.end) || '—'}</span>
              <span>批次：<strong>${this.escapeHtml(f.batch || '未设置')}</strong></span>
              <span>版本：${this.escapeHtml(f.version || 'v1')}</span>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    panel.querySelectorAll('.file-meta-item').forEach(item => {
      const fid = item.dataset.fid;
      item.querySelector('[data-act="edit-meta"]').addEventListener('click', () => this.openMetaEditor(fid));
      item.querySelector('[data-act="edit-map"]').addEventListener('click', () => this.openMappingEditor(fid));
      item.querySelector('[data-act="remove"]').addEventListener('click', () => {
        this.importManager.removeFile(fid);
        this.renderFileMetaPanel();
        this.checkAnalyzeState();
      });
    });
    const editAllBtn = document.getElementById('editAllMetaBtn');
    if (editAllBtn) editAllBtn.addEventListener('click', () => this.openBatchMetaEditor());
  }

  openMetaEditor(fileId) {
    const entry = this.importManager.getEntry(fileId);
    if (!entry) return;
    const m = entry.meta;
    const tr = m.timeRange || {};
    const detectedHint = (tr.start || tr.end)
      ? `<div style="font-size:12px;color:#909399;margin-top:4px;">系统根据日期列自动识别，如有偏差可手动覆盖</div>`
      : '';
    const modal = ElModal.create({
      title: `编辑文件信息：${m.name}`,
      width: '520px',
      content: `
        <div class="form-group">
          <label class="form-label">来源标签</label>
          <input type="text" class="el-input__inner" id="meta_source" value="${this.escapeHtml(m.source || '')}" placeholder="如：总部、华东区、供应商A">
        </div>
        <div class="form-group">
          <label class="form-label">批次</label>
          <input type="text" class="el-input__inner" id="meta_batch" value="${this.escapeHtml(m.batch || '')}" placeholder="如：2024Q1、12月批次">
        </div>
        <div class="form-group">
          <label class="form-label">数据版本</label>
          <input type="text" class="el-input__inner" id="meta_version" value="${this.escapeHtml(m.version || 'v1')}">
        </div>
        <div class="form-group">
          <label class="form-label">数据时间范围（可手动覆盖自动识别结果）</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="date" class="el-input__inner" id="meta_dateStart" value="${tr.start || ''}">
            <span style="color:#909399;">至</span>
            <input type="date" class="el-input__inner" id="meta_dateEnd" value="${tr.end || ''}">
          </div>
          ${detectedHint}
        </div>
        <div class="form-group">
          <label class="form-label">备注</label>
          <textarea class="el-textarea__inner" id="meta_remark" rows="3">${this.escapeHtml(m.remark || '')}</textarea>
        </div>
        <style>.form-group{margin-bottom:14px;}.form-label{display:block;margin-bottom:6px;font-size:13px;color:#606266;}.el-input__inner,.el-textarea__inner{width:100%;padding:8px 12px;border:1px solid #dcdfe6;border-radius:4px;box-sizing:border-box;font-size:14px;}</style>
      `,
      onConfirm: () => {
        const start = document.getElementById('meta_dateStart').value || null;
        const end = document.getElementById('meta_dateEnd').value || null;
        if (start && end && start > end) {
          ElMessage.error('时间范围起始日期不能晚于结束日期');
          return false;
        }
        this.importManager.updateMeta(fileId, {
          source: document.getElementById('meta_source').value.trim(),
          batch: document.getElementById('meta_batch').value.trim(),
          version: document.getElementById('meta_version').value.trim() || 'v1',
          timeRange: { start, end },
          timeRangeManual: !!(start || end),
          remark: document.getElementById('meta_remark').value.trim()
        });
        this.renderFileMetaPanel();
        return true;
      }
    });
    modal.open();
  }

  openBatchMetaEditor() {
    const batch = window.prompt('请输入统一批次名称（将应用到所有文件，留空则不修改）：', '');
    if (batch === null) return;
    this.importManager.entries.forEach(e => {
      if (batch.trim()) e.meta.batch = batch.trim();
    });
    this.renderFileMetaPanel();
    ElMessage.success('批次信息已更新');
  }

  openMappingEditor(fileId) {
    const entry = fileId ? this.importManager.getEntry(fileId) : this.importManager.entries[0];
    if (!entry) return;
    this.showMappingModal(entry);
  }

  showMappingModal(entry) {
    const headers = entry.headers;
    const f = entry.columnMapping.fields;
    const fields = DataContract.STANDARD_FIELDS;

    const buildOptions = (selectedIdx) => {
      let html = '<option value="-1">-- 不映射 --</option>';
      headers.forEach((h, i) => {
        const sel = i === selectedIdx ? 'selected' : '';
        html += `<option value="${i}" ${sel}>${this.escapeHtml(h || `列${i + 1}`)}</option>`;
      });
      return html;
    };

    const modal = ElModal.create({
      title: `列映射确认 - ${entry.meta.name}`,
      width: '680px',
      content: `
        <div style="margin-bottom:12px;padding:10px 14px;background:#f4f4f5;border-radius:6px;font-size:13px;color:#606266;">
          系统已按表头名称自动识别列映射。请确认"部门"与"单位"等相近字段未被认错，
          识别不准时可在下拉框中手动调整。
        </div>
        <table class="mapping-table">
          <thead><tr><th>标准字段</th><th>必填</th><th>当前映射的源列</th><th>置信度</th></tr></thead>
          <tbody>
            ${fields.map(field => {
              const cur = f[field.key];
              return `
                <tr>
                  <td><strong>${field.label}</strong><br><small style="color:#909399;">${field.key}</small></td>
                  <td>${field.required ? '<span style="color:#f56c6c;">是</span>' : '否'}</td>
                  <td><select class="el-input__inner map-select" data-field="${field.key}">${buildOptions(cur.index)}</select></td>
                  <td>${cur.index === -1 ? '<span style="color:#909399;">未映射</span>' :
                        `<span style="color:${cur.confidence >= 0.8 ? '#67c23a' : (cur.confidence >= 0.5 ? '#e6a23c' : '#f56c6c')};">${Math.round(cur.confidence * 100)}% · ${cur.matchedBy || ''}</span>`}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <style>
          .mapping-table{width:100%;border-collapse:collapse;font-size:13px;}
          .mapping-table th,.mapping-table td{border:1px solid #ebeef5;padding:8px 10px;text-align:left;vertical-align:middle;}
          .mapping-table th{background:#f5f7fa;}
          .map-select{padding:6px 8px;}
        </style>
      `,
      confirmText: '确认并应用',
      onConfirm: () => {
        const selects = modal.getBody().querySelectorAll('.map-select');
        const selections = {};
        selects.forEach(s => { selections[s.dataset.field] = s.value; });
        this.importManager.updateMapping(entry.meta.id, selections);
        this.renderFileMetaPanel();
        ElMessage.success('列映射已更新');
        return true;
      }
    });
    modal.open();
  }

  checkAnalyzeState() {
    const hasFiles = this.importManager.entries.length > 0;
    const hasValid = this.importManager.entries.some(e => !e.parseError);
    const analyzeBtn = document.getElementById('analyzeBtn');
    const mappingBtn = document.getElementById('mappingBtn');
    if (analyzeBtn) {
      analyzeBtn.disabled = !(hasFiles && hasValid);
      analyzeBtn.classList.toggle('is-disabled', !(hasFiles && hasValid));
    }
    if (mappingBtn) {
      mappingBtn.disabled = !hasValid;
      mappingBtn.classList.toggle('is-disabled', !hasValid);
    }
  }

  async analyzeData() {
    if (this.importManager.entries.length === 0) {
      ElMessage.warning('请先上传采购数据文件');
      return;
    }

    const loading = ElLoading.service({ text: '正在分析数据...', fullscreen: true });
    try {
      const records = this.importManager.getAllRecords();
      if (records.length === 0) throw new Error('没有可分析的数据');

      const anomalies = AuditModule.runAnomalyChecks(this.importManager, this.activeScheme);
      const batchComparison = AuditModule.compareBatches(this.importManager);
      const budgetConfig = (this.activeScheme && this.activeScheme.budgetConfig) || { defaultBudget: 0, departmentBudgets: {} };
      const budgetAlerts = AuditModule.analyzeBudget(records, budgetConfig);

      const result = statisticsModule.analyzeRecords(records, {
        fileSummaries: this.importManager.getFileSummaries(),
        scheme: this.activeScheme,
        batchComparison,
        budgetAlerts,
        anomalies
      });

      this.showAnalysisResult(result);
      this.isAnalyzed = true;
      const errCount = anomalies.filter(a => a.severity === 'error').length;
      ElMessage.success(`分析完成！${anomalies.length} 条异常${errCount ? `（其中 ${errCount} 个错误）` : ''}`);
      this.switchTab('overview');
    } catch (error) {
      console.error('分析错误:', error);
      ElMessage.error(error.message || '数据分析失败');
    } finally {
      loading.close();
    }
  }

  showAnalysisResult(result) {
    this.analysisResult = result;
    this.tabChartsRendered = {
      overview: false, deptAmount: false, deptQuantity: false,
      category: false, batchCompare: false, budget: false, anomalies: false
    };
    this.updateStatCards(result.summary, result.anomalySummary);
    document.getElementById('resultSection').classList.remove('hidden');
    this.renderCurrentTabCharts();
    this.renderDataTables(result);
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) { exportBtn.disabled = false; exportBtn.classList.remove('is-disabled'); }
  }

  updateStatCards(summary, anomalySummary) {
    const cards = [
      { id: 'totalAmount', value: `¥${summary.totalAmount.toLocaleString()}`, label: '采购总金额' },
      { id: 'totalQuantity', value: summary.totalQuantity.toLocaleString(), label: '采购总数量' },
      { id: 'departmentCount', value: summary.departmentCount, label: '涉及部门' },
      { id: 'categoryCount', value: summary.categoryCount, label: '物品种类' }
    ];
    cards.forEach(card => {
      const el = document.getElementById(card.id);
      if (el) { el.textContent = card.value; el.classList.add('fade-in'); }
    });
    if (anomalySummary) {
      const summaryEl = document.getElementById('anomalySummary');
      if (summaryEl) {
        const labels = DataContract.ANOMALY_LABELS;
        summaryEl.innerHTML = `
          <div class="anomaly-cards">
            <div class="anomaly-card anomaly-card--${anomalySummary.bySeverity.error > 0 ? 'error' : 'ok'}">
              <div class="anomaly-card__num">${anomalySummary.bySeverity.error}</div>
              <div class="anomaly-card__label">错误</div>
            </div>
            <div class="anomaly-card anomaly-card--${anomalySummary.bySeverity.warning > 0 ? 'warning' : 'ok'}">
              <div class="anomaly-card__num">${anomalySummary.bySeverity.warning}</div>
              <div class="anomaly-card__label">警告</div>
            </div>
            <div class="anomaly-card anomaly-card--info">
              <div class="anomaly-card__num">${anomalySummary.bySeverity.info}</div>
              <div class="anomaly-card__label">提示</div>
            </div>
            <div class="anomaly-card anomaly-card--total">
              <div class="anomaly-card__num">${anomalySummary.total}</div>
              <div class="anomaly-card__label">异常总数</div>
            </div>
          </div>
        `;
      }
    }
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
      chartManager.createBarChart('deptAmountBar', { xAxisData: result.departmentAmount.labels, seriesData: result.departmentAmount.values, seriesName: '采购金额', showPercentage: true });
      chartManager.createPieChart('deptAmountPie', { data: result.departmentAmount.details.map(d => ({ name: d.name, value: d.amount })) });
    }
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart('deptQuantityBar', { xAxisData: result.departmentQuantity.labels, seriesData: result.departmentQuantity.values, seriesName: '采购数量', showPercentage: true });
      chartManager.createPieChart('deptQuantityPie', { data: result.departmentQuantity.details.map(d => ({ name: d.name, value: d.quantity })) });
    }
    if (result.monthlyData.labels.length > 0) {
      chartManager.createLineChart('monthlyTrend', { title: '月度采购金额趋势', xAxisData: result.monthlyData.labels, seriesData: result.monthlyData.values, seriesName: '采购金额', areaStyle: true });
    }
    setTimeout(() => {
      chartIds.forEach(id => { const el = document.getElementById(id); if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } });
    }, 50);
  }

  renderDeptAmountCharts(result) {
    const el = document.getElementById('deptAmountBarDetail');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart('deptAmountBarDetail', { title: '各部门采购金额统计', xAxisData: result.departmentAmount.labels, seriesData: result.departmentAmount.values, seriesName: '采购金额', showPercentage: true });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderDeptQuantityCharts(result) {
    const el = document.getElementById('deptQuantityBarDetail');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart('deptQuantityBarDetail', { title: '各部门采购数量统计', xAxisData: result.departmentQuantity.labels, seriesData: result.departmentQuantity.values, seriesName: '采购数量', showPercentage: true });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderCategoryCharts(result) {
    ['categoryBar', 'categoryPie'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    });
    if (result.categoryData.labels.length > 0) {
      chartManager.createBarChart('categoryBar', { xAxisData: result.categoryData.labels.slice(0, 10), seriesData: result.categoryData.values.slice(0, 10), seriesName: '金额' });
      chartManager.createPieChart('categoryPie', { data: result.categoryData.details.slice(0, 10).map(d => ({ name: d.name, value: d.amount })) });
    }
    setTimeout(() => {
      ['categoryBar', 'categoryPie'].forEach(id => { const el = document.getElementById(id); if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } });
    }, 50);
  }

  renderBatchCompareCharts(result) {
    const cmp = result.batchComparison;
    const el = document.getElementById('batchCompareChart');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (!cmp || cmp.batches.length === 0) {
      if (el) el.classList.remove('chart-loading');
      return;
    }
    const series = cmp.batches.map(batch => ({
      name: batch,
      type: 'bar',
      data: cmp.matrix.map(row => row.values[batch] || 0)
    }));
    const chart = chartManager.getChart('batchCompareChart');
    if (chart) {
      chart.setOption({
        title: { text: '各部门在不同批次的采购金额对比', left: 'center', textStyle: { fontSize: 16, fontWeight: 600 } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 30, data: cmp.batches },
        grid: { left: '3%', right: '4%', bottom: '3%', top: 70, containLabel: true },
        xAxis: { type: 'category', data: cmp.departments, axisLabel: { interval: 0, rotate: cmp.departments.length > 6 ? 30 : 0 } },
        yAxis: { type: 'value' },
        color: chartManager.defaultColors,
        series
      }, true);
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderDataTables(result) {
    if (result.departmentAmount.details.length > 0) {
      ElTable.create({
        el: '#deptAmountTable',
        columns: [
          { prop: 'name', label: '部门名称', width: 200 },
          { prop: 'amount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: row => row.percentage + '%' }
        ],
        data: result.departmentAmount.details
      });
    }
    if (result.departmentQuantity.details.length > 0) {
      ElTable.create({
        el: '#deptQuantityTable',
        columns: [
          { prop: 'name', label: '部门名称', width: 200 },
          { prop: 'quantity', label: '采购数量', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: row => row.percentage + '%' }
        ],
        data: result.departmentQuantity.details
      });
    }
    if (result.categoryData.details.length > 0) {
      ElTable.create({
        el: '#categoryTable',
        columns: [
          { prop: 'name', label: '物品名称', width: 200 },
          { prop: 'amount', label: '采购金额', type: 'currency', align: 'right' },
          { prop: 'quantity', label: '采购数量', align: 'right' },
          { prop: 'count', label: '采购次数', align: 'center' },
          { prop: 'percentage', label: '占比', align: 'center', formatter: row => row.percentage + '%' }
        ],
        data: result.categoryData.details
      });
    }
    this.renderBatchCompareTable(result);
    this.renderBudgetTable(result);
    this.renderAnomaliesTable(result);
  }

  renderBatchCompareTable(result) {
    const cmp = result.batchComparison;
    const el = document.getElementById('batchCompareTable');
    if (!el || !cmp || cmp.batches.length === 0) return;
    const columns = [
      { prop: 'department', label: '部门', width: 160 }
    ].concat(cmp.batches.map(b => ({ prop: 'b_' + b, label: b, align: 'right', type: 'currency' })))
     .concat([{ prop: 'total', label: '合计', align: 'right', type: 'currency' }]);
    const data = cmp.matrix.map(row => {
      const obj = { department: row.department, total: row.total };
      cmp.batches.forEach(b => { obj['b_' + b] = row.values[b] || 0; });
      return obj;
    });
    ElTable.create({ el, columns, data });
  }

  renderBudgetTable(result) {
    const el = document.getElementById('budgetAlertsTable');
    if (!el) return;
    const alerts = result.budgetAlerts || [];
    const levelMap = { normal: '正常', info: '未配置', warning: '预警', critical: '超支' };
    const levelColor = { normal: '#67c23a', info: '#909399', warning: '#e6a23c', critical: '#f56c6c' };
    ElTable.create({
      el,
      columns: [
        { prop: 'department', label: '部门', width: 160 },
        { prop: 'budget', label: '预算', align: 'right', type: 'currency' },
        { prop: 'used', label: '已用', align: 'right', type: 'currency' },
        { prop: 'remaining', label: '剩余', align: 'right', type: 'currency' },
        { prop: 'usageRate', label: '使用率', align: 'center', formatter: r => (r.usageRate * 100).toFixed(1) + '%' },
        { prop: 'level', label: '状态', align: 'center', formatter: r => `<span style="color:${levelColor[r.level] || '#606266'};font-weight:600;">${levelMap[r.level] || r.level}</span>` },
        { prop: 'message', label: '说明' }
      ],
      data: alerts
    });
  }

  renderAnomaliesTable(result) {
    const el = document.getElementById('anomaliesTable');
    if (!el) return;
    const anomalies = result.anomalies || [];
    const labels = DataContract.ANOMALY_LABELS;
    const sevColor = { error: '#f56c6c', warning: '#e6a23c', info: '#909399' };
    ElTable.create({
      el,
      columns: [
        { prop: 'severity', label: '级别', align: 'center', width: 70, formatter: r => `<span style="color:${sevColor[r.severity] || '#606266'};font-weight:600;">${r.severity === 'error' ? '错误' : (r.severity === 'warning' ? '警告' : '提示')}</span>` },
        { prop: 'type', label: '类型', align: 'center', width: 130, formatter: r => labels[r.type] || r.type },
        { prop: 'fileName', label: '文件', width: 200 },
        { prop: 'rowIndex', label: '行号', align: 'center', width: 70, formatter: r => (r.rowIndex != null && r.rowIndex >= 0 ? r.rowIndex : '') },
        { prop: 'field', label: '字段', align: 'center', width: 100 },
        { prop: 'message', label: '说明' }
      ],
      data: anomalies
    });
  }

  bindEvents() {
    document.getElementById('analyzeBtn').addEventListener('click', () => this.analyzeData());
    document.getElementById('exportBtn').addEventListener('click', () => this.showExportOptions());
    document.getElementById('resetBtn').addEventListener('click', () => this.resetAnalysis());
    const mappingBtn = document.getElementById('mappingBtn');
    if (mappingBtn) mappingBtn.addEventListener('click', () => this.openMappingEditor(null));
    const schemeBtn = document.getElementById('schemeBtn');
    if (schemeBtn) schemeBtn.addEventListener('click', () => this.showSchemeManager());
    const budgetConfigBtn = document.getElementById('budgetConfigBtn');
    if (budgetConfigBtn) budgetConfigBtn.addEventListener('click', () => this.openBudgetConfig());
    window.addEventListener('resize', () => chartManager.resizeAll());
  }

  initTabs() {
    document.querySelectorAll('.el-tabs__item').forEach(tab => {
      tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
    });
  }

  switchTab(tabName) {
    document.querySelectorAll('.el-tabs__item').forEach(t => t.classList.toggle('is-active', t.dataset.tab === tabName));
    document.querySelectorAll('.el-tab-pane').forEach(p => p.classList.toggle('is-active', p.id === `pane-${tabName}`));
    this.currentTab = tabName;
    if (this.isAnalyzed && this.analysisResult) this.renderCurrentTabCharts();
  }

  showExportOptions() {
    const result = statisticsModule.getResult();
    if (!result) { ElMessage.warning('请先进行数据分析'); return; }

    const modal = ElModal.create({
      title: '导出审计结果包',
      width: '560px',
      content: `
        <div class="export-options">
          <div class="form-group">
            <label class="form-label">选择导出格式</label>
            <div class="export-format-options">
              <label class="export-option">
                <input type="radio" name="exportFormat" value="package-excel" checked>
                <span class="export-option__label">
                  <span class="export-option__icon">📊</span>
                  <span class="export-option__text">
                    <strong>完整结果包（Excel）</strong>
                    <small>含汇总、异常、来源、批次对比、预算、方案摘要（与VBA版对齐）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="package-json">
                <span class="export-option__label">
                  <span class="export-option__icon">📦</span>
                  <span class="export-option__text">
                    <strong>完整结果包（JSON）</strong>
                    <small>含标准记录、图表快照、全量契约（仅Web版，VBA不支持）</small>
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
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">文件名</label>
            <div class="el-input"><div class="el-input__wrapper">
              <input type="text" class="el-input__inner" id="exportFilename" value="审计分析结果包" placeholder="输入文件名">
            </div></div>
          </div>
        </div>
        <style>
          .export-options{padding:10px 0;}.form-group{margin-bottom:16px;}.form-label{display:block;margin-bottom:8px;font-size:13px;color:#606266;}
          .export-format-options{display:flex;flex-direction:column;gap:10px;}
          .export-option{display:flex;align-items:center;cursor:pointer;}.export-option input{display:none;}
          .export-option__label{display:flex;align-items:center;gap:12px;padding:12px 16px;border:1px solid var(--el-border-color,#dcdfe6);border-radius:6px;width:100%;}
          .export-option input:checked + .export-option__label{border-color:#409eff;background-color:#ecf5ff;}
          .export-option__icon{font-size:24px;}.export-option__text{display:flex;flex-direction:column;}
          .export-option__text strong{font-size:14px;color:#303133;}.export-option__text small{font-size:12px;color:#909399;}
        </style>
      `,
      onConfirm: () => { this.executeExport(modal); return true; }
    });
    modal.open();
  }

  executeExport(modal) {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'package-excel';
    const filename = document.getElementById('exportFilename')?.value || '审计分析结果包';
    const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie', 'categoryBar', 'categoryPie', 'monthlyTrend', 'deptAmountBarDetail', 'deptQuantityBarDetail', 'batchCompareChart'];
    const exportOpts = {
      result: this.analysisResult,
      records: this.importManager.getAllRecords(),
      fileSummaries: this.importManager.getFileSummaries(),
      scheme: this.activeScheme,
      chartIds
    };
    switch (format) {
      case 'package-excel':
        exportModule.exportResultPackageExcel(exportOpts, `${filename}.xlsx`);
        break;
      case 'package-json':
        exportModule.exportResultPackageJSON(exportOpts, `${filename}.json`);
        break;
      case 'charts':
        exportModule.exportAllCharts(chartIds, filename);
        break;
    }
  }

  showSchemeManager() {
    const schemes = SchemaManager.listSchemes();
    const modal = ElModal.create({
      title: '分析方案管理',
      width: '640px',
      content: `
        <div style="margin-bottom:12px;display:flex;gap:8px;">
          <button type="button" class="el-button el-button--primary el-button--small" id="saveSchemeBtn">💾 保存当前列映射为方案</button>
          <button type="button" class="el-button el-button--small" id="exportSchemeBtn">📤 导出方案</button>
          <button type="button" class="el-button el-button--small" id="importSchemeBtn">📥 导入方案</button>
        </div>
        <div style="margin-bottom:8px;font-size:13px;color:#909399;">方案保存了列名映射规则、异常判定阈值、部门预算配置，下次导入相似模板可直接复用。</div>
        <table class="scheme-table" style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead><tr style="background:#f5f7fa;"><th style="padding:8px;border:1px solid #ebeef5;text-align:left;">方案名</th><th style="padding:8px;border:1px solid #ebeef5;">更新时间</th><th style="padding:8px;border:1px solid #ebeef5;width:180px;">操作</th></tr></thead>
          <tbody>
            ${schemes.length === 0 ? '<tr><td colspan="3" style="padding:20px;text-align:center;color:#909399;">暂无已保存方案</td></tr>' :
              schemes.map(s => `
                <tr>
                  <td style="padding:8px;border:1px solid #ebeef5;"><strong>${this.escapeHtml(s.name)}</strong><br><small style="color:#909399;">${this.escapeHtml(s.description || '')}</small></td>
                  <td style="padding:8px;border:1px solid #ebeef5;text-align:center;font-size:12px;color:#909399;">${(s.updatedAt || '').slice(0, 19).replace('T', ' ')}</td>
                  <td style="padding:8px;border:1px solid #ebeef5;text-align:center;">
                    <button class="el-button el-button--text el-button--small" data-act="use" data-id="${s.id}">应用</button>
                    <button class="el-button el-button--text el-button--small" data-act="del" data-id="${s.id}">删除</button>
                  </td>
                </tr>
              `).join('')}
          </tbody>
        </table>
        <input type="file" id="schemeImportInput" accept=".json" style="display:none;">
      `,
      showFooter: false
    });
    modal.open();

    modal.getBody().querySelectorAll('[data-act="use"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const scheme = SchemaManager.getScheme(btn.dataset.id);
        if (scheme) {
          this.activeScheme = scheme;
          SchemaManager.setActiveScheme(scheme.id);
          const replay = this.importManager.applyScheme(scheme);
          this.renderFileMetaPanel();
          if (this.isAnalyzed) this.analyzeData();
          if (replay.missing.length > 0) {
            ElMessage.warning(`方案已应用，但 ${replay.missing.length} 个列映射未命中：${replay.missing.map(m => m.expectedName).join('、')}`);
          } else {
            ElMessage.success(`已应用方案：${scheme.name}`);
          }
          modal.close();
        }
      });
    });
    modal.getBody().querySelectorAll('[data-act="del"]').forEach(btn => {
      btn.addEventListener('click', () => {
        SchemaManager.deleteScheme(btn.dataset.id);
        modal.close();
        this.showSchemeManager();
      });
    });
    modal.getBody().querySelector('#saveSchemeBtn').addEventListener('click', () => this.saveCurrentScheme(modal));
    modal.getBody().querySelector('#exportSchemeBtn').addEventListener('click', () => {
      exportModule.exportToJSON(SchemaManager.listSchemes(), '分析方案集.json');
    });
    const importInput = modal.getBody().querySelector('#schemeImportInput');
    modal.getBody().querySelector('#importSchemeBtn').addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const n = SchemaManager.importSchemesJSON(ev.target.result);
          ElMessage.success(`成功导入 ${n} 个方案`);
          modal.close();
          this.showSchemeManager();
        } catch (err) { ElMessage.error(err.message); }
      };
      reader.readAsText(file);
    });
  }

  saveCurrentScheme(parentModal) {
    if (this.importManager.entries.length === 0) {
      ElMessage.warning('请先导入文件');
      return;
    }

    const entries = this.importManager.entries;
    const buildOptions = (selectedId) => entries.map(e => {
      const m = e.columnMapping;
      const confirmed = m.confirmed;
      const confPct = Math.round((m.confidence || 0) * 100);
      const label = `${e.meta.name} · ${confirmed ? '已手动确认' : '自动识别 ' + confPct + '%'}`;
      return `<option value="${e.meta.id}" ${e.meta.id === selectedId ? 'selected' : ''}>${this.escapeHtml(label)}</option>`;
    }).join('');

    const defaultEntry = this.pickDefaultSchemeSource();
    const defaultName = (this.activeScheme && this.activeScheme.name) || '我的分析方案';

    const modal = ElModal.create({
      title: '保存为分析方案',
      width: '520px',
      content: `
        <div class="form-group">
          <label class="form-label">方案名称</label>
          <input type="text" class="el-input__inner" id="schemeName" value="${this.escapeHtml(defaultName)}">
        </div>
        <div class="form-group">
          <label class="form-label">以哪个文件的列映射作为方案模板？</label>
          <select class="el-input__inner" id="schemeSourceFile">
            ${buildOptions(defaultEntry ? defaultEntry.meta.id : '')}
          </select>
          <div style="font-size:12px;color:#909399;margin-top:4px;">
            默认选中最近手动确认过的文件。方案将记录该文件每个标准字段对应的源列名，下次导入相同模板的文件时可直接复用。
          </div>
        </div>
        <style>.form-group{margin-bottom:14px;}.form-label{display:block;margin-bottom:6px;font-size:13px;color:#606266;}.el-input__inner{width:100%;padding:8px 12px;border:1px solid #dcdfe6;border-radius:4px;box-sizing:border-box;font-size:14px;}</style>
      `,
      confirmText: '保存方案',
      onConfirm: () => {
        const name = document.getElementById('schemeName').value.trim();
        if (!name) { ElMessage.warning('请输入方案名称'); return false; }
        const fileId = document.getElementById('schemeSourceFile').value;
        const entry = this.importManager.getEntry(fileId);
        if (!entry) { ElMessage.error('未找到所选文件'); return false; }

        const scheme = this.buildSchemeFromFile(name, entry);
        const saved = SchemaManager.saveScheme(scheme);
        SchemaManager.setActiveScheme(saved.id);
        this.activeScheme = saved;
        const replay = this.importManager.applyScheme(saved);
        if (parentModal) parentModal.close();
        if (replay.missing.length > 0) {
          ElMessage.warning(`方案"${name}"已保存，但 ${replay.missing.length} 个映射在其他文件中未命中`);
        } else {
          ElMessage.success(`方案"${name}"已保存（基于文件：${entry.meta.name}）`);
        }
        this.showSchemeManager();
        return true;
      }
    });
    modal.open();
  }

  /**
   * 选择保存方案时的默认来源文件，委托给 importManager。
   */
  pickDefaultSchemeSource() {
    return this.importManager.pickSchemeSource();
  }

  /**
   * 基于指定文件的列映射构建分析方案对象（纯逻辑，便于测试）。
   * 同时合并当前生效的异常规则和预算配置。
   */
  buildSchemeFromFile(name, entry) {
    let budgetConfig = this.activeScheme ? this.activeScheme.budgetConfig : undefined;
    if (this.analysisResult && this.analysisResult.budgetAlerts && this.analysisResult.budgetAlerts.length) {
      const departmentBudgets = {};
      this.analysisResult.budgetAlerts.forEach(a => { if (a.budget > 0) departmentBudgets[a.department] = a.budget; });
      budgetConfig = Object.assign({}, budgetConfig || {}, { departmentBudgets });
    }
    return SchemaManager.captureFromEntry(name, entry, {
      anomalyRules: this.activeScheme ? this.activeScheme.anomalyRules : undefined,
      budgetConfig
    });
  }

  openBudgetConfig() {
    const current = (this.activeScheme && this.activeScheme.budgetConfig) || { defaultBudget: 0, departmentBudgets: {}, warningThreshold: 0.8, criticalThreshold: 1.0 };
    const records = this.importManager.getAllRecords();
    const depts = Array.from(new Set(records.map(r => r.department).filter(Boolean))).sort();
    const rows = depts.map(d => {
      const v = current.departmentBudgets[d] != null ? current.departmentBudgets[d] : current.defaultBudget;
      return `<tr><td style="padding:6px;border:1px solid #ebeef5;">${this.escapeHtml(d)}</td><td style="padding:6px;border:1px solid #ebeef5;"><input type="number" class="el-input__inner budget-input" data-dept="${this.escapeHtml(d)}" value="${v || 0}" min="0" step="100"></td></tr>`;
    }).join('');
    const modal = ElModal.create({
      title: '部门预算配置',
      width: '520px',
      content: `
        <div class="form-group">
          <label class="form-label">默认预算（未单独配置的部门使用）</label>
          <input type="number" class="el-input__inner" id="defaultBudget" value="${current.defaultBudget || 0}" min="0" step="100">
        </div>
        <div class="form-group" style="display:flex;gap:12px;">
          <div style="flex:1;"><label class="form-label">预警阈值</label><input type="number" class="el-input__inner" id="warnThreshold" value="${(current.warningThreshold * 100).toFixed(0)}" min="0" max="200">%</div>
          <div style="flex:1;"><label class="form-label">超支阈值</label><input type="number" class="el-input__inner" id="critThreshold" value="${(current.criticalThreshold * 100).toFixed(0)}" min="0" max="200">%</div>
        </div>
        <div class="form-group">
          <label class="form-label">各部门预算（元）</label>
          <div style="max-height:260px;overflow-y:auto;border:1px solid #ebeef5;border-radius:4px;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
              <thead><tr style="background:#f5f7fa;"><th style="padding:6px;border:1px solid #ebeef5;text-align:left;">部门</th><th style="padding:6px;border:1px solid #ebeef5;text-align:left;">预算金额</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="2" style="padding:16px;text-align:center;color:#909399;">暂无部门数据</td></tr>'}</tbody>
            </table>
          </div>
        </div>
        <style>.form-group{margin-bottom:14px;}.form-label{display:block;margin-bottom:6px;font-size:13px;color:#606266;}.el-input__inner{width:100%;padding:8px 12px;border:1px solid #dcdfe6;border-radius:4px;box-sizing:border-box;}</style>
      `,
      onConfirm: () => {
        const departmentBudgets = {};
        modal.getBody().querySelectorAll('.budget-input').forEach(inp => {
          const v = parseFloat(inp.value) || 0;
          if (v > 0) departmentBudgets[inp.dataset.dept] = v;
        });
        const budgetConfig = {
          defaultBudget: parseFloat(document.getElementById('defaultBudget').value) || 0,
          warningThreshold: (parseFloat(document.getElementById('warnThreshold').value) || 80) / 100,
          criticalThreshold: (parseFloat(document.getElementById('critThreshold').value) || 100) / 100,
          departmentBudgets
        };
        if (!this.activeScheme) {
          this.activeScheme = DataContract.createAnalysisScheme({ name: '自定义方案', budgetConfig });
        } else {
          this.activeScheme.budgetConfig = budgetConfig;
          this.activeScheme.updatedAt = new Date().toISOString();
          SchemaManager.saveScheme(this.activeScheme);
        }
        if (this.isAnalyzed) this.analyzeData();
        ElMessage.success('预算配置已保存');
        return true;
      }
    });
    modal.open();
  }

  resetAnalysis() {
    this.importManager.clear();
    this.activeScheme = null;
    this.isAnalyzed = false;
    this.analysisResult = null;
    this.tabChartsRendered = { overview: false, deptAmount: false, deptQuantity: false, category: false, batchCompare: false, budget: false, anomalies: false };
    statisticsModule.reset();
    document.getElementById('dataPreview').classList.add('hidden');
    document.getElementById('dataPreview').innerHTML = '';
    document.getElementById('resultSection').classList.add('hidden');
    const panel = document.getElementById('fileMetaPanel');
    if (panel) { panel.classList.add('hidden'); panel.innerHTML = ''; }
    ['totalAmount', 'totalQuantity', 'departmentCount', 'categoryCount'].forEach(id => {
      const el = document.getElementById(id); if (el) el.textContent = '--';
    });
    ['analyzeBtn', 'exportBtn', 'mappingBtn'].forEach(id => {
      const el = document.getElementById(id); if (el) { el.disabled = true; el.classList.add('is-disabled'); }
    });
    chartManager.disposeAll();
    if (this.uploadInstance) this.uploadInstance.reset();
    ElMessage.info('已重置，可以重新上传文件');
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }
}

const app = new App();
document.addEventListener('DOMContentLoaded', () => app.init());
window.app = app;
