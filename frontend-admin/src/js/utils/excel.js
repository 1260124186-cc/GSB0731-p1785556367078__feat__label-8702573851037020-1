/**
 * Excel 处理工具类
 * 使用 SheetJS (xlsx) 库进行Excel文件读写
 */

class ExcelHandler {
  constructor() {
    this.workbook = null;
    this.rawData = null;
    this.cleanedData = null;
    this.headers = [];
  }

  /**
   * 读取Excel文件
   * @param {File} file - 文件对象
   * @returns {Promise<Object>} 解析后的数据
   */
  async readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          this.workbook = XLSX.read(data, { 
            type: 'array',
            codepage: 65001,  // UTF-8
            raw: false
          });
          
          // 获取第一个工作表
          const firstSheetName = this.workbook.SheetNames[0];
          const worksheet = this.workbook.Sheets[firstSheetName];
          
          // 转换为JSON
          this.rawData = XLSX.utils.sheet_to_json(worksheet, { 
            header: 1,
            defval: '',
            blankrows: true
          });
          
          // 清洗数据
          this.cleanedData = this.cleanData(this.rawData);
          
          resolve({
            success: true,
            sheetNames: this.workbook.SheetNames,
            rawData: this.rawData,
            cleanedData: this.cleanedData,
            headers: this.headers,
            rowCount: this.cleanedData.length,
            colCount: this.headers.length
          });
        } catch (error) {
          reject({
            success: false,
            error: error.message
          });
        }
      };
      
      reader.onerror = () => {
        reject({
          success: false,
          error: '文件读取失败'
        });
      };
      
      reader.readAsArrayBuffer(file);
    });
  }

  /**
   * 清洗数据 - 移除空白行
   * @param {Array} data - 原始数据
   * @returns {Array} 清洗后的数据
   */
  cleanData(data) {
    if (!data || data.length === 0) return [];

    // 识别表头行：真实台账常见"标题行 + 统计日期行 + 空白行 + 真表头"混排，
    // 仅取"第一个≥2非空的行"会把"统计日期,2024-12-18"这类两列行误判成表头。
    // 因此改为：在前若干行里按"像字段名的单元格数量"打分，取分最高者；
    // 没有任何行命中已知字段词时，回退旧口径（第一个≥2非空行），保证向后兼容。
    const headerIndex = this._detectHeaderRow(data);

    // 提取表头
    this.headers = data[headerIndex].map((header, index) => {
      return header || `列${index + 1}`;
    });
    
    // 过滤数据行（移除空白行）
    const cleanedRows = [];
    for (let i = headerIndex + 1; i < data.length; i++) {
      const row = data[i];
      // 检查行是否有有效数据
      if (row && row.some(cell => cell !== '' && cell !== null && cell !== undefined)) {
        cleanedRows.push(row);
      }
    }
    
    return cleanedRows;
  }

  /**
   * 探测表头行下标。
   * 打分策略：某行里"像已知字段名"的单元格越多，越可能是表头；
   * 同分时取更靠前、非空单元格更多的行。
   * 全表都不含已知字段词时，回退到"第一个≥2非空单元格的行"。
   * @param {Array} data 原始二维数组
   * @returns {number} 表头行下标
   */
  _detectHeaderRow(data) {
    // 已知字段关键词（与 columnmapper 的口径保持一致，含真实台账别名）
    const KEYWORDS = [
      '部门', '科室', '物品', '品名', '名称', '用品', '货物', '项目',
      '数量', '单价', '价格', '金额', '合计', '总价', '价税',
      '日期', '时间', '类别', '分类', '品类', '单位', '规格', '型号'
    ];
    // 明显是"标题/统计信息"而非表头的行特征词
    const TITLE_HINTS = ['汇总单', '统计日期', '统计时间', '制表', '填报', '说明', '备注：'];

    const scoreRow = (row) => {
      if (!row) return { score: -1, nonEmpty: 0 };
      const cells = row.map(c => (c == null ? '' : String(c).trim()));
      const nonEmpty = cells.filter(c => c !== '').length;
      if (nonEmpty < 2) return { score: -1, nonEmpty };
      // 命中字段关键词的单元格数
      let hits = 0;
      let titleLike = 0;
      cells.forEach(c => {
        if (!c) return;
        if (KEYWORDS.some(k => c.includes(k))) hits++;
        if (TITLE_HINTS.some(t => c.includes(t))) titleLike++;
      });
      // 表头行通常多个短字段名；标题行往往单格长文本或含"统计日期"等
      let score = hits;
      if (titleLike > 0) score -= 2;
      return { score, nonEmpty };
    };

    // 只在前 30 行内找表头，避免超大表全表扫描
    const limit = Math.min(data.length, 30);
    let best = { index: -1, score: 0, nonEmpty: 0 };
    for (let i = 0; i < limit; i++) {
      const { score, nonEmpty } = scoreRow(data[i]);
      // 至少命中 2 个字段词才认定为"像表头"
      if (score >= 2 && (score > best.score || (score === best.score && nonEmpty > best.nonEmpty))) {
        best = { index: i, score, nonEmpty };
      }
    }
    if (best.index !== -1) return best.index;

    // 回退：旧口径——第一个≥2非空单元格的行
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      if (row && row.filter(c => c !== '' && c !== null && c !== undefined).length >= 2) {
        return i;
      }
    }
    return 0;
  }

  /**
   * 获取指定列的数据
   * @param {number} colIndex - 列索引
   * @returns {Array} 列数据
   */
  getColumnData(colIndex) {
    if (!this.cleanedData) return [];
    return this.cleanedData.map(row => row[colIndex]);
  }

  /**
   * 根据列名获取列数据
   * @param {string} colName - 列名
   * @returns {Array} 列数据
   */
  getColumnByName(colName) {
    const colIndex = this.headers.findIndex(h => h === colName || h.includes(colName));
    if (colIndex === -1) return [];
    return this.getColumnData(colIndex);
  }

  /**
   * 获取列索引
   * @param {string} colName - 列名（支持模糊匹配）
   * @returns {number} 列索引，未找到返回-1
   */
  getColumnIndex(colName) {
    return this.headers.findIndex(h => 
      h === colName || 
      h.includes(colName) || 
      colName.includes(h)
    );
  }

  /**
   * 按指定列进行分组统计
   * @param {string} groupCol - 分组列名
   * @param {string} valueCol - 值列名
   * @param {string} operation - 操作类型 (sum/count/avg)
   * @returns {Object} 分组统计结果
   */
  groupBy(groupCol, valueCol, operation = 'sum') {
    const groupIndex = this.getColumnIndex(groupCol);
    const valueIndex = this.getColumnIndex(valueCol);
    
    if (groupIndex === -1) {
      console.error(`未找到分组列: ${groupCol}`);
      return {};
    }
    
    const result = {};
    
    for (const row of this.cleanedData) {
      const groupValue = String(row[groupIndex] || '').trim();
      if (!groupValue) continue;
      
      let value = 0;
      if (valueIndex !== -1) {
        const cellValue = row[valueIndex];
        value = this.parseNumber(cellValue);
      }
      
      if (!result[groupValue]) {
        result[groupValue] = {
          sum: 0,
          count: 0,
          values: []
        };
      }
      
      result[groupValue].sum += value;
      result[groupValue].count += 1;
      result[groupValue].values.push(value);
    }
    
    // 根据操作类型返回结果
    const finalResult = {};
    for (const [key, data] of Object.entries(result)) {
      switch (operation) {
        case 'sum':
          finalResult[key] = data.sum;
          break;
        case 'count':
          finalResult[key] = data.count;
          break;
        case 'avg':
          finalResult[key] = data.count > 0 ? data.sum / data.count : 0;
          break;
        default:
          finalResult[key] = data;
      }
    }
    
    return finalResult;
  }

  /**
   * 解析数字
   * @param {any} value - 值
   * @returns {number}
   */
  parseNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      // 移除千分位分隔符和货币符号
      const cleaned = value.replace(/[,，￥$]/g, '').trim();
      const num = parseFloat(cleaned);
      return isNaN(num) ? 0 : num;
    }
    return 0;
  }

  /**
   * 获取统计摘要
   * @param {string} valueCol - 值列名
   * @returns {Object} 统计摘要
   */
  getSummary(valueCol) {
    const valueIndex = this.getColumnIndex(valueCol);
    if (valueIndex === -1) return null;
    
    const values = this.cleanedData
      .map(row => this.parseNumber(row[valueIndex]))
      .filter(v => v !== 0);
    
    if (values.length === 0) {
      return { sum: 0, avg: 0, min: 0, max: 0, count: 0 };
    }
    
    const sum = values.reduce((a, b) => a + b, 0);
    
    return {
      sum: sum,
      avg: sum / values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      count: values.length
    };
  }

  /**
   * 导出数据到Excel
   * @param {Array} data - 要导出的数据
   * @param {Array} headers - 表头
   * @param {string} filename - 文件名
   * @param {string} sheetName - 工作表名
   */
  exportToExcel(data, headers, filename = '统计结果.xlsx', sheetName = '统计结果') {
    // 创建工作簿
    const wb = XLSX.utils.book_new();
    
    // 准备数据（添加表头）
    const exportData = [headers, ...data];
    
    // 创建工作表
    const ws = XLSX.utils.aoa_to_sheet(exportData);
    
    // 设置列宽
    const colWidths = headers.map(h => ({ wch: Math.max(h.length * 2, 12) }));
    ws['!cols'] = colWidths;
    
    // 添加到工作簿
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    
    // 下载文件
    XLSX.writeFile(wb, filename);
  }

  /**
   * 导出多个工作表
   * @param {Array} sheets - 工作表数组 [{name, headers, data}]
   * @param {string} filename - 文件名
   */
  exportMultipleSheets(sheets, filename = '统计结果.xlsx') {
    const wb = XLSX.utils.book_new();
    
    for (const sheet of sheets) {
      const { name, headers, data } = sheet;
      const exportData = [headers, ...data];
      const ws = XLSX.utils.aoa_to_sheet(exportData);
      
      // 设置列宽
      const colWidths = headers.map(h => ({ wch: Math.max(String(h).length * 2, 12) }));
      ws['!cols'] = colWidths;
      
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
    
    XLSX.writeFile(wb, filename);
  }

  /**
   * 获取数据预览
   * @param {number} limit - 限制行数
   * @returns {Object} 预览数据
   */
  getPreview(limit = 10) {
    return {
      headers: this.headers,
      data: this.cleanedData.slice(0, limit),
      totalRows: this.cleanedData.length
    };
  }

  /**
   * 获取唯一值
   * @param {string} colName - 列名
   * @returns {Array} 唯一值数组
   */
  getUniqueValues(colName) {
    const colIndex = this.getColumnIndex(colName);
    if (colIndex === -1) return [];
    
    const values = new Set();
    for (const row of this.cleanedData) {
      const value = String(row[colIndex] || '').trim();
      if (value) {
        values.add(value);
      }
    }
    
    return Array.from(values).sort();
  }

  /**
   * 重置数据
   */
  reset() {
    this.workbook = null;
    this.rawData = null;
    this.cleanedData = null;
    this.headers = [];
  }
}

// 创建全局实例
window.excelHandler = new ExcelHandler();
