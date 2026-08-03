/**
 * excel办公用品统计分析系统 - 主应用入口
 * ---------------------------------------------------------------------------
 * 审计台账升级：在保留原有轻量结构（标签页、统计卡片、图表区、懒加载）的
 * 前提下，接入多文件导入、列映射确认、异常复核、分析方案、多批次对比与
 * 部门预算占用，并把导出升级为完整结果包。
 *
 * 兼容策略：单文件仍可直接分析；多文件走 ingest → merge →
 * statistics.analyzeFromRecords 的记录路径，产出与原来同结构的结果，
 * 因此现有图表/表格渲染、懒加载逻辑完全复用。
 * ---------------------------------------------------------------------------
 */

class App {
  constructor() {
    this.uploadInstance = null;
    this.currentTab = 'overview';
    this.isAnalyzed = false;
    this.analysisResult = null;

    // 审计台账升级状态
    this.mergedRecords = [];      // 合并后的标准记录
    this.comparison = null;       // { multiBatch, budget }
    this.anomalyResult = null;    // { anomalies, stats }
    this.activeProfile = null;    // 当前生效的分析方案
    this.departmentBudgets = {};  // 部门预算 { 部门: 金额 }
    this.multiBatchGroupBy = 'sourceLabel';

    // 记录每个tab的图表是否已渲染（新增 multiBatch）
    this.tabChartsRendered = this._blankChartState();
  }

  _blankChartState() {
    return {
      overview: false,
      deptAmount: false,
      deptQuantity: false,
      category: false,
      multiBatch: false,
      budget: false,
      anomaly: false
    };
  }

  init() {
    console.log('excel办公用品统计分析系统初始化...');
    this.initUpload();
    this.bindEvents();
    this.initTabs();
    this.refreshProfileSelect();
    console.log('系统初始化完成');
  }

  /**
   * 初始化上传组件（升级为多文件）
   */
  initUpload() {
    const uploadContainer = document.getElementById('uploadArea');
    if (!uploadContainer) return;

    // 导入队列：一次选多份文件时，onSuccess 会被逐个同步触发，
    // 这里排队串行处理，避免并发读文件导致多个全屏 loading 叠加与预览竞态。
    this._importQueue = [];
    this._importing = false;

    this.uploadInstance = ElUpload.create({
      el: uploadContainer,
      accept: '.xlsx,.xls,.csv',
      multiple: true,
      limit: 20,
      onSuccess: (fileInfo) => {
        this._importQueue.push(fileInfo);
        this._drainImportQueue();
      },
      onRemove: (removedFile) => {
        // 用户从上传组件的文件列表里点"移除"：同步删除对应的已导入记录
        this._removeIngestByUploadUid(removedFile && removedFile.uid);
      }
    });
  }

  /**
   * 串行消费导入队列：单个 loading、逐份导入，最后统一渲染一次。
   */
  async _drainImportQueue() {
    if (this._importing) return;
    this._importing = true;

    const loading = ElLoading.service({ text: '正在读取文件...', fullscreen: true });
    let okCount = 0;
    let lastEntry = null;
    const matchedProfiles = new Set();

    try {
      while (this._importQueue.length > 0) {
        const fileInfo = this._importQueue.shift();
        try {
          const entry = await this._importOne(fileInfo);
          if (entry) {
            lastEntry = entry;
            okCount++;
            if (entry._matchedProfileName) matchedProfiles.add(entry._matchedProfileName);
          }
        } catch (error) {
          console.error('文件读取错误:', error);
          ElMessage.error(`「${fileInfo.name}」导入失败：` + ((error && (error.error || error.message)) || '未知错误'));
        }
      }
    } finally {
      loading.close();
      this._importing = false;
    }

    if (okCount > 0) {
      let msg = okCount === 1
        ? `已导入「${lastEntry.meta.fileName}」，有效 ${lastEntry.meta.rowCount} 条`
        : `已导入 ${okCount} 份文件，累计 ${ingestModule.merge().totalRows} 条记录`;
      if (matchedProfiles.size > 0 && !this.activeProfile) {
        msg += `（自动匹配方案：${Array.from(matchedProfiles).join('、')}）`;
      }
      ElMessage.success(msg);

      this.renderImportedFiles();
      if (lastEntry) this.showDataPreviewFromEntry(lastEntry);

      const analyzeBtn = document.getElementById('analyzeBtn');
      if (analyzeBtn) { analyzeBtn.disabled = false; analyzeBtn.classList.remove('is-disabled'); }
      const panel = document.getElementById('ingestPanel');
      if (panel) panel.classList.remove('hidden');
    }
  }

  /**
   * 导入单份文件（供队列调用）。返回 ingest 条目，并把上传组件的 uid 关联进去，
   * 使"上传列表"与"已导入文件列表"两处状态可以双向同步。
   */
  async _importOne(fileInfo) {
    const read = await ingestModule.readOne(fileInfo.raw);
    const recommend = profileModule.recommendForHeaders(read.headers);
    const profile = (this.activeProfile) || (recommend ? recommend.profile : null);
    // 命中的具体模板：优先用推荐结果里的模板；若用户已手动应用了 activeProfile，
    // 则在该方案内按当前文件表头挑最匹配的模板。
    let template = recommend ? recommend.template : null;
    if (this.activeProfile) {
      const m = profileModule.matchTemplate(this.activeProfile, read.headers);
      template = m ? m.template : null;
    }

    const entry = await ingestModule.importFile({
      rawFile: fileInfo.raw,
      mapper: columnMapper,
      profile,
      template
    });

    // 关联上传组件的 uid，便于两端联动删除
    entry.uploadUid = fileInfo.uid;
    if (recommend) entry._matchedProfileName = recommend.profile.name;
    return entry;
  }

  /**
   * 兼容旧调用：直接处理单个文件（内部走队列）
   */
  handleFileSelect(fileInfo) {
    this._importQueue.push(fileInfo);
    this._drainImportQueue();
  }

  /**
   * 上传组件里移除某文件时，同步删除对应的已导入记录（避免 files 计数虚高、状态不一致）
   */
  _removeIngestByUploadUid(uploadUid) {
    if (!uploadUid) return;
    const entry = ingestModule.getFiles().find(f => f.uploadUid === uploadUid);
    if (entry) {
      ingestModule.removeFile(entry.meta.fileId);
      this.renderImportedFiles();
      this._afterFilesChanged();
    }
  }

  /**
   * 文件集合变化后的收尾：无文件则收起面板、禁用按钮
   */
  _afterFilesChanged() {
    if (ingestModule.getFiles().length === 0) {
      const analyzeBtn = document.getElementById('analyzeBtn');
      if (analyzeBtn) { analyzeBtn.disabled = true; analyzeBtn.classList.add('is-disabled'); }
      const panel = document.getElementById('ingestPanel');
      if (panel) panel.classList.add('hidden');
      const previewContainer = document.getElementById('dataPreview');
      if (previewContainer) { previewContainer.classList.add('hidden'); previewContainer.innerHTML = ''; }
    }
  }

  /**
   * 已导入文件列表（含来源/时间/批次/版本/列映射状态 + 操作）
   */
  renderImportedFiles() {
    const el = document.getElementById('importedFilesTable');
    if (!el) return;
    const files = ingestModule.getFiles();

    if (files.length === 0) {
      ElTable.create({ el, columns: [{ prop: 'x', label: '文件' }], data: [] });
      return;
    }

    const data = files.map(f => {
      const m = f.meta;
      const warnCount = (f.mapping.warnings || []).length;
      return {
        fileId: m.fileId,
        fileName: m.fileName,
        sourceLabel: m.sourceLabel,
        timeRange: `${(m.timeRange && m.timeRange.start) || '-'} ~ ${(m.timeRange && m.timeRange.end) || '-'}`,
        batchNote: m.batchNote || '-',
        dataVersion: m.dataVersion,
        rows: m.rowCount,
        mappingStatus: warnCount > 0 ? `⚠️ ${warnCount}项待确认` : '✅ 已识别'
      };
    });

    ElTable.create({
      el,
      columns: [
        { prop: 'fileName', label: '文件名', width: 200 },
        { prop: 'sourceLabel', label: '来源标签', width: 120 },
        { prop: 'timeRange', label: '时间范围', width: 150 },
        { prop: 'batchNote', label: '批次备注', width: 120 },
        { prop: 'dataVersion', label: '版本', width: 70, align: 'center' },
        { prop: 'rows', label: '有效行', width: 70, align: 'center' },
        { prop: 'mappingStatus', label: '列映射', width: 120 },
        {
          prop: 'ops', label: '操作', width: 180,
          formatter: (row) => `
            <button class="el-button el-button--small" onclick="app.openMetaEditor('${row.fileId}')">编辑</button>
            <button class="el-button el-button--small el-button--primary" onclick="app.openMappingConfirm('${row.fileId}')">列映射</button>
            <button class="el-button el-button--small el-button--danger" onclick="app.removeImportedFile('${row.fileId}')">移除</button>
          `
        }
      ],
      data
    });
  }

  removeImportedFile(fileId) {
    const entry = ingestModule.getFile(fileId);
    // 先同步从上传组件移除（避免其内部 files 计数与本列表脱节）
    if (entry && entry.uploadUid && this.uploadInstance && this.uploadInstance.removeFile) {
      // 注意：upload.removeFile 会触发 onRemove → _removeIngestByUploadUid，
      // 那里已完成 ingest 删除与重渲染，这里直接返回，避免重复删除。
      this.uploadInstance.removeFile(entry.uploadUid);
      ElMessage.info('已移除该文件');
      return;
    }
    ingestModule.removeFile(fileId);
    this.renderImportedFiles();
    this._afterFilesChanged();
    ElMessage.info('已移除该文件');
  }

  /**
   * 编辑文件元信息（来源标签/批次/版本/时间范围）——页内确认，不用浏览器弹窗
   */
  openMetaEditor(fileId) {
    const entry = ingestModule.getFile(fileId);
    if (!entry) return;
    const m = entry.meta;
    const modal = ElModal.create({
      title: '编辑来源信息',
      width: '480px',
      content: `
        <div class="form-group"><label class="form-label">来源标签</label>
          <div class="el-input"><div class="el-input__wrapper">
            <input type="text" class="el-input__inner" id="metaSource" value="${this._esc(m.sourceLabel)}"></div></div></div>
        <div class="form-group"><label class="form-label">批次备注</label>
          <div class="el-input"><div class="el-input__wrapper">
            <input type="text" class="el-input__inner" id="metaBatch" value="${this._esc(m.batchNote)}"></div></div></div>
        <div class="form-group"><label class="form-label">数据版本</label>
          <div class="el-input"><div class="el-input__wrapper">
            <input type="text" class="el-input__inner" id="metaVersion" value="${this._esc(m.dataVersion)}"></div></div></div>
        <div class="form-group"><label class="form-label">时间范围（YYYY-MM，留空自动推断）</label>
          <div style="display:flex; gap:8px;">
            <div class="el-input"><div class="el-input__wrapper">
              <input type="text" class="el-input__inner" id="metaStart" placeholder="起" value="${this._esc((m.timeRange&&m.timeRange.start)||'')}"></div></div>
            <div class="el-input"><div class="el-input__wrapper">
              <input type="text" class="el-input__inner" id="metaEnd" placeholder="止" value="${this._esc((m.timeRange&&m.timeRange.end)||'')}"></div></div>
          </div></div>
      `,
      onConfirm: () => {
        const patch = {
          sourceLabel: document.getElementById('metaSource').value.trim(),
          batchNote: document.getElementById('metaBatch').value.trim(),
          dataVersion: document.getElementById('metaVersion').value.trim() || 'v1'
        };
        const start = document.getElementById('metaStart').value.trim();
        const end = document.getElementById('metaEnd').value.trim();
        if (start || end) patch.timeRange = { start: start || null, end: end || null };
        ingestModule.updateMeta(fileId, patch);
        this.renderImportedFiles();
        ElMessage.success('来源信息已更新');
        return true;
      }
    });
    modal.open();
  }

  /**
   * 列映射确认面板：展示自动识别结果 + 允许用户微调（部门/单位不认错）
   */
  openMappingConfirm(fileId) {
    const entry = ingestModule.getFile(fileId);
    if (!entry) return;
    const mapping = entry.mapping;
    const headers = mapping.headers;
    const fieldLabels = {
      department: '部门', itemName: '物品名称', quantity: '数量', unitPrice: '单价',
      amount: '金额', date: '采购日期', category: '类别', unit: '单位', specification: '规格型号'
    };

    const optionsHtml = (selectedIdx) => {
      let opts = `<option value="-1">— 未映射 —</option>`;
      headers.forEach((h, i) => {
        opts += `<option value="${i}" ${i === selectedIdx ? 'selected' : ''}>${this._esc(h)}</option>`;
      });
      return opts;
    };

    let rows = '';
    Object.keys(fieldLabels).forEach(field => {
      const idx = DataContract.resolveColumnIndex(mapping, field);
      const conf = mapping.fields[field].confidence;
      const confText = idx === -1 ? '-' : (conf >= 1 ? '精确' : '模糊');
      rows += `
        <tr>
          <td style="padding:6px 8px;">${fieldLabels[field]}</td>
          <td style="padding:6px 8px;">
            <select class="el-input__inner" data-field="${field}" style="height:32px;">${optionsHtml(idx)}</select>
          </td>
          <td style="padding:6px 8px; color:#909399;">${confText}</td>
        </tr>`;
    });

    const warningsHtml = (mapping.warnings || []).map(w =>
      `<li style="color:#e6a23c; font-size:13px;">${this._esc(w.message)}</li>`).join('');

    const modal = ElModal.create({
      title: `列映射确认 - ${this._esc(entry.meta.fileName)}`,
      width: '620px',
      content: `
        ${warningsHtml ? `<ul style="margin:0 0 12px 18px;">${warningsHtml}</ul>` : ''}
        <table style="width:100%; border-collapse:collapse;">
          <thead><tr style="background:#f5f7fa;">
            <th style="padding:8px; text-align:left;">标准字段</th>
            <th style="padding:8px; text-align:left;">对应列</th>
            <th style="padding:8px; text-align:left;">识别</th>
          </tr></thead>
          <tbody id="mappingRows">${rows}</tbody>
        </table>
      `,
      onConfirm: () => {
        const overrides = {};
        document.querySelectorAll('#mappingRows select[data-field]').forEach(sel => {
          overrides[sel.dataset.field] = parseInt(sel.value, 10);
        });
        const newMapping = columnMapper.applyConfirmation(mapping, overrides);
        const check = DataContract.validateColumnMapping(newMapping);
        if (!check.valid) {
          ElMessage.warning('列映射不完整：' + check.errors.join('；'));
          return false; // 阻止关闭，让用户继续调整
        }
        ingestModule.remapFile(fileId, newMapping);
        this.renderImportedFiles();
        ElMessage.success('列映射已确认');
        return true;
      }
    });
    modal.open();
  }

  /**
   * 数据预览（沿用原样式，展示某文件清洗后数据）
   */
  showDataPreviewFromEntry(entry) {
    const previewContainer = document.getElementById('dataPreview');
    if (!previewContainer) return;
    const headers = entry.handler.headers;
    const data = entry.handler.cleanedData;

    previewContainer.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <div class="section-title">
            <span class="section-title__icon"></span>
            数据预览：${this._esc(entry.meta.fileName)}（共 ${data.length} 条）
          </div>
        </div>
        <div class="section-body"><div class="data-preview" id="previewTable"></div></div>
      </div>`;

    ElTable.create({
      el: '#previewTable',
      columns: headers.map((header, index) => ({ prop: `col_${index}`, label: header, width: 150 })),
      data: data.map(row => {
        const obj = {};
        row.forEach((cell, index) => { obj[`col_${index}`] = cell; });
        return obj;
      }),
      maxHeight: 400
    });
    previewContainer.classList.remove('hidden');
  }

  /**
   * 执行数据分析（多文件合并 → 记录路径统计 + 对比 + 异常）
   */
  async analyzeData() {
    const files = ingestModule.getFiles();
    if (files.length === 0) {
      ElMessage.warning('请先上传采购文件');
      return;
    }

    const loading = ElLoading.service({ text: '正在分析数据...', fullscreen: true });
    try {
      const merged = ingestModule.merge();
      this.mergedRecords = merged.records;

      // 统计（复用记录路径，与既有口径一致）
      const result = statisticsModule.analyzeFromRecords(merged.records);

      // 多批次对比 + 预算占用
      this.comparison = DataContract.createComparisonResult({
        multiBatch: statisticsModule.compareMultiBatch(merged.records, this.multiBatchGroupBy),
        budget: statisticsModule.analyzeBudget(
          merged.records, this.departmentBudgets,
          this.activeProfile ? this.activeProfile.budgetWarnThreshold : 0.8
        )
      });

      // 异常检查
      const rules = this.activeProfile ? this.activeProfile.anomalyRules : {};
      this.anomalyResult = anomalyModule.detect({
        records: merged.records,
        files: files.map(f => ({ meta: f.meta, mapping: f.mapping })),
        rules
      });

      this.showAnalysisResult(result);
      this.isAnalyzed = true;
      ElMessage.success(`分析完成！合并 ${merged.fileCount} 份文件，共 ${merged.totalRows} 条记录`);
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
    this.tabChartsRendered = this._blankChartState();

    this.updateStatCards(result.summary);

    const resultSection = document.getElementById('resultSection');
    if (resultSection) resultSection.classList.remove('hidden');

    this.renderCurrentTabCharts();
    this.renderDataTables(result);
    this.renderComparisonTables();
    this.renderAnomalyPane();

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) { exportBtn.disabled = false; exportBtn.classList.remove('is-disabled'); }
  }

  updateStatCards(summary) {
    const cards = [
      { id: 'totalAmount', value: `¥${summary.totalAmount.toLocaleString()}` },
      { id: 'totalQuantity', value: summary.totalQuantity.toLocaleString() },
      { id: 'departmentCount', value: summary.departmentCount },
      { id: 'categoryCount', value: summary.categoryCount }
    ];
    cards.forEach(card => {
      const valueEl = document.getElementById(card.id);
      if (valueEl) { valueEl.textContent = card.value; valueEl.classList.add('fade-in'); }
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
        case 'multiBatch': this.renderMultiBatchChart(); break;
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
    const el = document.getElementById('deptAmountBarDetail');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentAmount.labels.length > 0) {
      chartManager.createBarChart('deptAmountBarDetail', {
        title: '各部门采购金额统计', xAxisData: result.departmentAmount.labels,
        seriesData: result.departmentAmount.values, seriesName: '采购金额', showPercentage: true
      });
    }
    setTimeout(() => { if (el) { el.classList.remove('chart-loading'); el.classList.add('chart-ready'); } }, 50);
  }

  renderDeptQuantityCharts(result) {
    const el = document.getElementById('deptQuantityBarDetail');
    if (el) { el.classList.add('chart-loading'); el.classList.remove('chart-ready'); }
    if (result.departmentQuantity.labels.length > 0) {
      chartManager.createBarChart('deptQuantityBarDetail', {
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

  /**
   * 多批次对比图（分组堆叠柱状图）
   */
  renderMultiBatchChart() {
    if (!this.comparison || !this.comparison.multiBatch) return;
    const mb = this.comparison.multiBatch;
    if (!mb.groups.length || !mb.rows.length) return;
    const series = mb.groups.map((g, gi) => ({
      name: g,
      data: mb.rows.map(r => r.values[gi])
    }));
    chartManager.createMultiBarChart('multiBatchChart', {
      title: '各部门多批次金额对比',
      xAxisData: mb.rows.map(r => r.name),
      series
    });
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

  /**
   * 对比 / 预算表格
   */
  renderComparisonTables() {
    if (!this.comparison) return;

    // 多批次对比明细
    const mbEl = document.getElementById('multiBatchTable');
    const mb = this.comparison.multiBatch;
    if (mbEl) {
      const columns = [{ prop: 'name', label: '部门', width: 160 }];
      mb.groups.forEach((g, i) => {
        columns.push({ prop: `g${i}`, label: g, type: 'currency', align: 'right' });
      });
      columns.push({ prop: 'total', label: '合计', type: 'currency', align: 'right' });
      const data = mb.rows.map(r => {
        const obj = { name: r.name, total: r.total };
        r.values.forEach((v, i) => { obj[`g${i}`] = v; });
        return obj;
      });
      ElTable.create({ el: mbEl, columns, data });
    }

    // 预算占用
    const budEl = document.getElementById('budgetTable');
    const bud = this.comparison.budget;
    if (budEl) {
      const statusLabel = { over: '🔴 超支', warn: '🟠 接近预算', ok: '🟢 正常', no_budget: '⚪ 未设预算' };
      ElTable.create({
        el: budEl,
        columns: [
          { prop: 'department', label: '部门', width: 160 },
          { prop: 'used', label: '已用金额', type: 'currency', align: 'right' },
          { prop: 'budget', label: '预算', align: 'right', formatter: (r) => r.budget == null ? '—' : '¥' + r.budget.toLocaleString() },
          { prop: 'usageRatio', label: '占用率', align: 'center', formatter: (r) => r.usageRatio == null ? '—' : (r.usageRatio * 100).toFixed(1) + '%' },
          { prop: 'status', label: '状态', align: 'center', formatter: (r) => statusLabel[r.status] || r.status }
        ],
        data: bud.items
      });
    }
  }

  /**
   * 异常复核面板
   */
  renderAnomalyPane() {
    if (!this.anomalyResult) return;
    const summaryEl = document.getElementById('anomalySummary');
    const s = this.anomalyResult.stats;
    if (summaryEl) {
      summaryEl.textContent = `共 ${s.total} 项（错误 ${s.errorCount} / 警告 ${s.warningCount}）`;
    }
    const tableEl = document.getElementById('anomalyTable');
    if (tableEl) {
      ElTable.create({
        el: tableEl,
        columns: [
          { prop: 'type', label: '异常类型', width: 120 },
          { prop: 'severity', label: '级别', width: 70, align: 'center' },
          { prop: 'sourceLabel', label: '来源', width: 120 },
          { prop: 'rowIndex', label: '行号', width: 70, align: 'center' },
          { prop: 'field', label: '字段', width: 100 },
          { prop: 'message', label: '说明' }
        ],
        data: anomalyModule.toRows(this.anomalyResult.anomalies),
        maxHeight: 500
      });
    }
  }

  // ---------------- 分析方案 ----------------

  refreshProfileSelect() {
    const sel = document.getElementById('profileSelect');
    if (!sel) return;
    const profiles = profileModule.list();
    sel.innerHTML = `<option value="">— 选择分析方案复用 —</option>` +
      profiles.map(p => `<option value="${p.profileId}">${this._esc(p.name)}</option>`).join('');
  }

  applySelectedProfile() {
    const sel = document.getElementById('profileSelect');
    const pid = sel ? sel.value : '';
    if (!pid) { ElMessage.warning('请先选择一个分析方案'); return; }
    const profile = profileModule.get(pid);
    if (!profile) { ElMessage.error('方案不存在'); return; }

    this.activeProfile = profile;
    this.departmentBudgets = Object.assign({}, profile.departmentBudgets || {});

    // 对已导入文件按方案重建列映射
    ingestModule.getFiles().forEach(entry => {
      const mapping = profileModule.restoreMapping(profile, entry.mapping.headers, columnMapper);
      ingestModule.remapFile(entry.meta.fileId, mapping);
    });
    this.renderImportedFiles();
    ElMessage.success(`已应用方案「${profile.name}」，列映射与预算规则已恢复`);
  }

  saveCurrentAsProfile() {
    const files = ingestModule.getFiles();
    if (files.length === 0) { ElMessage.warning('请先导入文件'); return; }

    // 从已导入文件里收集互不相同的表头版式，每种存成一套模板——
    // 真实台账常是"同一业务、多份不同表头版式的文件"，一次即可覆盖全部版式。
    const distinct = [];
    const seenSig = new Set();
    files.forEach(f => {
      const sig = JSON.stringify((f.mapping.headers || []).map(h => String(h).trim()).filter(Boolean).sort());
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        distinct.push(f);
      }
    });

    const existingProfiles = profileModule.list();
    const targetOptions = `<option value="__new__">➕ 新建方案</option>` +
      existingProfiles.map(p => `<option value="${p.profileId}">${this._esc(p.name)}（现有 ${profileModule.getTemplates(p).length} 套模板）</option>`).join('');

    const modal = ElModal.create({
      title: '保存 / 追加 分析方案',
      width: '500px',
      content: `
        <div class="form-group"><label class="form-label">保存到</label>
          <select id="profTarget" class="el-input__inner" style="height:32px;">${targetOptions}</select>
        </div>
        <div class="form-group" id="newProfFields">
          <label class="form-label">方案名称</label>
          <div class="el-input"><div class="el-input__wrapper">
            <input type="text" class="el-input__inner" id="profName" placeholder="如：办公用品采购台账"></div></div>
          <label class="form-label" style="margin-top:8px;">描述（可选）</label>
          <div class="el-input"><div class="el-input__wrapper">
            <input type="text" class="el-input__inner" id="profDesc" placeholder="记录该方案适用范围"></div></div>
        </div>
        <p style="color:#606266; font-size:13px; margin:8px 0 0;">
          将从已导入文件中提取 <strong>${distinct.length}</strong> 套不同表头模板保存进方案；
          同时保存异常规则与部门预算。下次导入相似模板可直接复用。
        </p>
      `,
      onConfirm: () => {
        const targetSel = document.getElementById('profTarget');
        const target = targetSel ? targetSel.value : '__new__';

        if (target === '__new__') {
          const name = document.getElementById('profName').value.trim();
          if (!name) { ElMessage.warning('请输入方案名称'); return false; }
          // 首套模板建方案，其余用 addTemplate 追加
          const profile = profileModule.buildProfile({
            name,
            description: document.getElementById('profDesc').value.trim(),
            mapping: distinct[0].mapping,
            mapper: columnMapper,
            templateName: distinct[0].meta.sourceLabel || distinct[0].meta.fileName,
            anomalyRules: this.activeProfile ? this.activeProfile.anomalyRules : {},
            departmentBudgets: this.departmentBudgets,
            budgetWarnThreshold: this.activeProfile ? this.activeProfile.budgetWarnThreshold : 0.8
          });
          profileModule.save(profile);
          distinct.slice(1).forEach(f => {
            profileModule.addTemplate(profile.profileId, profileModule.buildTemplate({
              name: f.meta.sourceLabel || f.meta.fileName, mapping: f.mapping, mapper: columnMapper
            }));
          });
          this.activeProfile = profileModule.get(profile.profileId);
          this.refreshProfileSelect();
          const sel = document.getElementById('profileSelect');
          if (sel) sel.value = profile.profileId;
          ElMessage.success(`已保存方案「${name}」，含 ${distinct.length} 套表头模板`);
        } else {
          // 追加到现有方案
          distinct.forEach(f => {
            profileModule.addTemplate(target, profileModule.buildTemplate({
              name: f.meta.sourceLabel || f.meta.fileName, mapping: f.mapping, mapper: columnMapper
            }));
          });
          this.activeProfile = profileModule.get(target);
          this.refreshProfileSelect();
          const sel = document.getElementById('profileSelect');
          if (sel) sel.value = target;
          ElMessage.success(`已向方案「${this.activeProfile.name}」追加模板，现共 ${profileModule.getTemplates(this.activeProfile).length} 套`);
        }
        return true;
      }
    });
    modal.open();

    // 切换"保存到"时，显隐新建字段
    setTimeout(() => {
      const targetSel = document.getElementById('profTarget');
      const newFields = document.getElementById('newProfFields');
      if (targetSel && newFields) {
        targetSel.addEventListener('change', () => {
          newFields.style.display = targetSel.value === '__new__' ? '' : 'none';
        });
      }
    }, 0);
  }

  /**
   * 设置部门预算（页内确认）
   */
  openBudgetEditor() {
    const depts = this.analysisResult ? this.analysisResult.departmentAmount.labels : [];
    if (depts.length === 0) { ElMessage.warning('请先完成分析'); return; }
    let rows = '';
    depts.forEach(d => {
      const val = this.departmentBudgets[d] != null ? this.departmentBudgets[d] : '';
      rows += `
        <tr>
          <td style="padding:6px 8px;">${this._esc(d)}</td>
          <td style="padding:6px 8px;">
            <input type="number" class="el-input__inner" data-dept="${this._esc(d)}" value="${val}" style="height:30px;" placeholder="预算金额">
          </td>
        </tr>`;
    });
    const modal = ElModal.create({
      title: '设置部门预算',
      width: '460px',
      content: `
        <table style="width:100%; border-collapse:collapse;">
          <thead><tr style="background:#f5f7fa;">
            <th style="padding:8px; text-align:left;">部门</th>
            <th style="padding:8px; text-align:left;">年度预算金额</th>
          </tr></thead>
          <tbody id="budgetRows">${rows}</tbody>
        </table>
      `,
      onConfirm: () => {
        const budgets = {};
        document.querySelectorAll('#budgetRows input[data-dept]').forEach(inp => {
          const v = parseFloat(inp.value);
          if (!Number.isNaN(v) && v > 0) budgets[inp.dataset.dept] = v;
        });
        this.departmentBudgets = budgets;
        // 重算预算占用
        this.comparison.budget = statisticsModule.analyzeBudget(
          this.mergedRecords, budgets,
          this.activeProfile ? this.activeProfile.budgetWarnThreshold : 0.8
        );
        this.renderComparisonTables();
        ElMessage.success('预算已更新');
        return true;
      }
    });
    modal.open();
  }

  // ---------------- 事件 / 标签页 ----------------

  bindEvents() {
    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', () => this.analyzeData());

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', () => this.showExportOptions());

    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => this.resetAnalysis());

    const applyProfileBtn = document.getElementById('applyProfileBtn');
    if (applyProfileBtn) applyProfileBtn.addEventListener('click', () => this.applySelectedProfile());

    const saveProfileBtn = document.getElementById('saveProfileBtn');
    if (saveProfileBtn) saveProfileBtn.addEventListener('click', () => this.saveCurrentAsProfile());

    const setBudgetBtn = document.getElementById('setBudgetBtn');
    if (setBudgetBtn) setBudgetBtn.addEventListener('click', () => this.openBudgetEditor());

    const mbGroupBy = document.getElementById('multiBatchGroupBy');
    if (mbGroupBy) mbGroupBy.addEventListener('change', (e) => {
      this.multiBatchGroupBy = e.target.value;
      if (this.mergedRecords.length) {
        this.comparison.multiBatch = statisticsModule.compareMultiBatch(this.mergedRecords, this.multiBatchGroupBy);
        this.tabChartsRendered.multiBatch = false;
        this.renderComparisonTables();
        this.renderMultiBatchChart();
        this.tabChartsRendered.multiBatch = true;
      }
    });

    window.addEventListener('resize', () => chartManager.resizeAll());
  }

  initTabs() {
    const tabs = document.querySelectorAll('.el-tabs__item');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
    });
  }

  switchTab(tabName) {
    document.querySelectorAll('.el-tabs__item').forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.tab === tabName);
    });
    document.querySelectorAll('.el-tab-pane').forEach(pane => {
      pane.classList.toggle('is-active', pane.id === `pane-${tabName}`);
    });
    this.currentTab = tabName;
    if (this.isAnalyzed && this.analysisResult) this.renderCurrentTabCharts();
  }

  /**
   * 导出选项（升级为结果包）
   */
  showExportOptions() {
    if (!this.analysisResult) { ElMessage.warning('请先进行数据分析'); return; }

    const modal = ElModal.create({
      title: '导出分析结果包',
      width: '520px',
      content: `
        <div class="export-options">
          <div class="form-group">
            <label class="form-label">选择导出格式</label>
            <div class="export-format-options">
              <label class="export-option">
                <input type="radio" name="exportFormat" value="package-excel" checked>
                <span class="export-option__label">
                  <span class="export-option__icon">📦</span>
                  <span class="export-option__text">
                    <strong>Excel 结果包（多工作表）</strong>
                    <small>汇总/各视图/多批次/预算/异常/来源摘要/图表索引</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="package-json">
                <span class="export-option__label">
                  <span class="export-option__icon">📝</span>
                  <span class="export-option__text">
                    <strong>JSON 结果包</strong>
                    <small>完整契约结构（仅 Web 版支持）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="package-csv">
                <span class="export-option__label">
                  <span class="export-option__icon">📄</span>
                  <span class="export-option__text">
                    <strong>CSV 结果包（分段）</strong>
                    <small>各视图分段合并为一个 CSV（Web / VBA 均支持）</small>
                  </span>
                </span>
              </label>
              <label class="export-option">
                <input type="radio" name="exportFormat" value="charts">
                <span class="export-option__label">
                  <span class="export-option__icon">📈</span>
                  <span class="export-option__text">
                    <strong>图表图片</strong>
                    <small>导出当前已渲染图表快照</small>
                  </span>
                </span>
              </label>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">文件名</label>
            <div class="el-input"><div class="el-input__wrapper">
              <input type="text" class="el-input__inner" id="exportFilename" value="办公用品采购分析结果包" placeholder="输入文件名"></div></div>
          </div>
          <p style="color:#909399; font-size:12px; margin:4px 0 0;">
            说明：VBA 版不支持 JSON，等价场景请使用 Excel 结果包；两端结果包结构一致，仅序列化载体不同。
          </p>
        </div>
        <style>
          .export-options { padding: 10px 0; }
          .export-format-options { display: flex; flex-direction: column; gap: 12px; }
          .export-option { display: flex; align-items: center; cursor: pointer; }
          .export-option input { display: none; }
          .export-option__label { display: flex; align-items: center; gap: 12px; padding: 12px 16px;
            border: 1px solid var(--el-border-color); border-radius: var(--el-border-radius-base);
            width: 100%; transition: var(--el-transition-all); }
          .export-option input:checked + .export-option__label {
            border-color: var(--el-color-primary); background-color: var(--el-color-primary-light-9); }
          .export-option__icon { font-size: 24px; }
          .export-option__text { display: flex; flex-direction: column; }
          .export-option__text strong { font-size: 14px; color: var(--el-text-color-primary); }
          .export-option__text small { font-size: 12px; color: var(--el-text-color-secondary); }
        </style>
      `,
      onConfirm: () => { this.executeExport(); return true; }
    });
    modal.open();
  }

  executeExport() {
    const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'package-excel';
    const filename = document.getElementById('exportFilename')?.value || '办公用品采购分析结果包';

    const chartIds = ['deptAmountBar', 'deptAmountPie', 'deptQuantityBar', 'deptQuantityPie',
      'categoryBar', 'categoryPie', 'monthlyTrend', 'multiBatchChart'];

    const pkg = exportModule.buildExportPackage({
      analysisResult: this.analysisResult,
      comparison: this.comparison,
      anomalies: this.anomalyResult ? this.anomalyResult.anomalies : [],
      sourceMetas: ingestModule.getFiles().map(f => f.meta),
      profileSummary: profileModule.toSummary(this.activeProfile),
      chartIds,
      generator: 'web'
    });

    switch (format) {
      case 'package-json': exportModule.exportPackage(pkg, 'json', filename); break;
      case 'package-csv': exportModule.exportPackage(pkg, 'csv', filename); break;
      case 'charts': exportModule.exportPackage(pkg, 'charts', filename); break;
      case 'package-excel':
      default: exportModule.exportPackage(pkg, 'excel', filename); break;
    }
  }

  resetAnalysis() {
    this.isAnalyzed = false;
    this.analysisResult = null;
    this.mergedRecords = [];
    this.comparison = null;
    this.anomalyResult = null;
    this.tabChartsRendered = this._blankChartState();

    ingestModule.reset();
    statisticsModule.reset();
    anomalyModule.reset();

    const previewContainer = document.getElementById('dataPreview');
    if (previewContainer) { previewContainer.classList.add('hidden'); previewContainer.innerHTML = ''; }

    const ingestPanel = document.getElementById('ingestPanel');
    if (ingestPanel) ingestPanel.classList.add('hidden');

    const resultSection = document.getElementById('resultSection');
    if (resultSection) resultSection.classList.add('hidden');

    ['totalAmount', 'totalQuantity', 'departmentCount', 'categoryCount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '--';
    });

    const analyzeBtn = document.getElementById('analyzeBtn');
    if (analyzeBtn) { analyzeBtn.disabled = true; analyzeBtn.classList.add('is-disabled'); }
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) { exportBtn.disabled = true; exportBtn.classList.add('is-disabled'); }

    chartManager.disposeAll();
    if (this.uploadInstance) this.uploadInstance.reset();
    ElMessage.info('已重置，可以重新上传文件');
  }

  _esc(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }
}

// 创建应用实例
const app = new App();
document.addEventListener('DOMContentLoaded', () => app.init());
window.app = app;
