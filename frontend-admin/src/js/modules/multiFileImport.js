/**
 * 多文件导入模块
 * 负责一次导入多份采购文件，统一识别、清洗、打标签、合并为标准记录
 */

class MultiFileImport {
  constructor(plan) {
    this.plan = plan || null;
    this.files = [];
    this.columnMapper = new ColumnMapper(plan);
  }

  setPlan(plan) {
    this.plan = plan;
    this.columnMapper = new ColumnMapper(plan);
    this.files.forEach(f => {
      f.mappingResult = this.columnMapper.detect(f.parseResult.headers);
    });
  }

  async addFiles(fileList) {
    const added = [];
    for (const file of fileList) {
      try {
        const parseResult = await ExcelHandler.parseFile(file);
        const meta = DataContract.createFileMeta({
          id: 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
          name: file.name,
          size: file.size,
          source: this.extractSourceFromName(file.name),
          timeRange: this.guessTimeRange(parseResult),
          batchNote: '',
          dataVersion: (this.plan && this.plan.defaultDataVersion) || 'v1.0',
          headerRowIndex: parseResult.headerIndex,
          rawHeaders: parseResult.headers,
          rowCount: parseResult.cleanedData.length,
          sheetNames: parseResult.sheetNames
        });
        const mappingResult = this.columnMapper.detect(parseResult.headers);
        const entry = {
          uid: meta.id,
          file,
          parseResult,
          meta,
          mappingResult,
          records: []
        };
        this.files.push(entry);
        added.push(entry);
      } catch (e) {
        console.error('文件解析失败:', file.name, e);
      }
    }
    return added;
  }

  extractSourceFromName(name) {
    const base = String(name).replace(/\.[^.]+$/, '');
    const cleaned = base.replace(/年度办公用品采购汇总单?/g, '').replace(/[-_\s]+/g, ' ').trim();
    return cleaned || base;
  }

  guessTimeRange(parseResult) {
    const idx = this.columnMapper.detect(parseResult.headers);
    const dateCol = idx.mapping.date.index;
    if (dateCol === -1) return '';
    const months = new Set();
    for (const row of parseResult.cleanedData) {
      const m = this.parseMonth(row[dateCol]);
      if (m) months.add(m);
    }
    const sorted = Array.from(months).sort();
    if (sorted.length === 0) return '';
    if (sorted.length === 1) return sorted[0];
    return sorted[0] + ' ~ ' + sorted[sorted.length - 1];
  }

  parseMonth(dateValue) {
    if (!dateValue) return null;
    if (typeof dateValue === 'number') {
      const d = new Date((dateValue - 25569) * 86400 * 1000);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
    const str = String(dateValue);
    const m = str.match(/(\d{4})[-\/年](\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0');
    return null;
  }

  removeFile(uid) {
    this.files = this.files.filter(f => f.uid !== uid);
  }

  updateMeta(uid, patch) {
    const entry = this.files.find(f => f.uid === uid);
    if (entry) Object.assign(entry.meta, patch);
  }

  setMapping(uid, fieldKey, colIndex) {
    const entry = this.files.find(f => f.uid === uid);
    if (!entry) return;
    entry.mappingResult.mapping = this.columnMapper.applyOverride(
      entry.mappingResult.mapping, fieldKey, colIndex, entry.parseResult.headers
    );
    entry.mappingResult.ambiguous = entry.mappingResult.ambiguous.filter(a => a.field !== fieldKey);
  }

  getMapping(uid) {
    const entry = this.files.find(f => f.uid === uid);
    return entry ? entry.mappingResult : null;
  }

  hasAmbiguity() {
    return this.files.some(f => f.mappingResult.ambiguous.length > 0 || f.mappingResult.missing.length > 0);
  }

  buildRecords() {
    const allRecords = [];
    for (const entry of this.files) {
      const records = this.buildRecordsForFile(entry);
      entry.records = records;
      allRecords.push(...records);
    }
    return allRecords;
  }

  buildRecordsForFile(entry) {
    const { parseResult, meta, mappingResult } = entry;
    const mapping = DataContract.toIndexMap(mappingResult.mapping);
    const records = [];

    parseResult.cleanedData.forEach((row, rowIdx) => {
      const rec = DataContract.createStandardRecord({
        _fileId: meta.id,
        _fileName: meta.name,
        _rowIndex: rowIdx + meta.headerRowIndex + 2,
        department: this.cellStr(row, mapping.department),
        itemName: this.cellStr(row, mapping.itemName),
        specification: this.cellStr(row, mapping.specification),
        unit: this.cellStr(row, mapping.unit),
        quantity: this.cellNum(row, mapping.quantity),
        unitPrice: this.cellNum(row, mapping.unitPrice),
        amount: this.cellNum(row, mapping.amount),
        date: this.cellDate(row, mapping.date),
        month: null,
        category: '',
        source: meta.source,
        batchNote: meta.batchNote,
        dataVersion: meta.dataVersion
      });

      if (mapping.category !== -1) {
        rec.category = this.cellStr(row, mapping.category);
      } else {
        rec.category = rec.itemName;
      }

      if (rec.date) {
        rec.month = this.parseMonth(rec.date);
      }

      if ((rec.amount === null || isNaN(rec.amount) || rec.amount === 0) &&
          rec.quantity !== null && rec.unitPrice !== null &&
          !isNaN(rec.quantity) && !isNaN(rec.unitPrice)) {
        rec.amount = Math.round(rec.quantity * rec.unitPrice * 100) / 100;
      }

      records.push(rec);
    });

    return records;
  }

  cellStr(row, idx) {
    if (idx === -1 || idx === undefined || idx === null) return '';
    const v = row[idx];
    return v == null ? '' : String(v).trim();
  }

  cellNum(row, idx) {
    if (idx === -1 || idx === undefined || idx === null) return null;
    const v = row[idx];
    if (v === '' || v == null) return null;
    if (typeof v === 'number') return v;
    const cleaned = String(v).replace(/[,，￥$]/g, '').trim();
    const num = parseFloat(cleaned);
    return isNaN(num) ? null : num;
  }

  cellDate(row, idx) {
    if (idx === -1 || idx === undefined || idx === null) return null;
    const v = row[idx];
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    return String(v).trim();
  }

  getFilesSummary() {
    return this.files.map(f => ({
      id: f.meta.id,
      name: f.meta.name,
      size: f.meta.size,
      source: f.meta.source,
      timeRange: f.meta.timeRange,
      batchNote: f.meta.batchNote,
      dataVersion: f.meta.dataVersion,
      rowCount: f.meta.rowCount,
      importedAt: f.meta.importedAt,
      ambiguous: f.mappingResult.ambiguous.length,
      missing: f.mappingResult.missing.length
    }));
  }

  reset() {
    this.files = [];
  }
}

if (typeof window !== 'undefined') {
  window.MultiFileImport = MultiFileImport;
}
