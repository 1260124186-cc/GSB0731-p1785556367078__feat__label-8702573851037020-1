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
   * 无状态解析单个文件（供多文件导入使用，不修改实例状态）
   * @param {File} file - 文件对象
   * @returns {Promise<Object>}
   */
  static async parseFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array', codepage: 65001, raw: false });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const rawData = XLSX.utils.sheet_to_json(worksheet, {
            header: 1, defval: '', blankrows: true
          });
          const { headers, cleanedData, headerIndex } = ExcelHandler.extractHeadersAndClean(rawData);
          resolve({
            success: true,
            sheetNames: workbook.SheetNames,
            rawData,
            cleanedData,
            headers,
            headerIndex,
            rowCount: cleanedData.length,
            colCount: headers.length
          });
        } catch (error) {
          reject({ success: false, error: error.message });
        }
      };
      reader.onerror = () => reject({ success: false, error: '文件读取失败' });
      reader.readAsArrayBuffer(file);
    });
  }

  /**
   * 从原始二维数据中提取表头并清洗空白行（纯函数，供实例和静态方法共用）
   */
  static extractHeadersAndClean(data) {
    if (!data || data.length === 0) {
      return { headers: [], cleanedData: [], headerIndex: 0 };
    }

    let headerIndex = 0;
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      if (row && row.some(cell => cell !== '' && cell !== null && cell !== undefined)) {
        const nonEmptyCells = row.filter(cell => cell !== '' && cell !== null && cell !== undefined);
        if (nonEmptyCells.length >= 2) {
          headerIndex = i;
          break;
        }
      }
    }

    const headers = (data[headerIndex] || []).map((header, index) => header || `列${index + 1}`);

    const cleanedRows = [];
    for (let i = headerIndex + 1; i < data.length; i++) {
      const row = data[i];
      if (row && row.some(cell => cell !== '' && cell !== null && cell !== undefined)) {
        cleanedRows.push(row);
      }
    }

    return { headers, cleanedData: cleanedRows, headerIndex };
  }

  /**
   * 清洗数据 - 移除空白行
   * @param {Array} data - 原始数据
   * @returns {Array} 清洗后的数据
   */
  cleanData(data) {
    const { headers, cleanedData } = ExcelHandler.extractHeadersAndClean(data);
    this.headers = headers;
    return cleanedData;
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
