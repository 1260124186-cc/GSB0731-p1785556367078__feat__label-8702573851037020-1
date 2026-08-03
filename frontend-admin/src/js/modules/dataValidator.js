/**
 * 数据校验模块
 * 对清洗后的标准记录执行异常检查，生成异常记录供用户复核
 */

class DataValidator {
  constructor(rules) {
    this.rules = Object.assign({}, DataContract.DEFAULT_ANOMALY_RULES, rules || {});
  }

  parseNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      const cleaned = value.replace(/[,，￥$]/g, '').trim();
      const num = parseFloat(cleaned);
      return isNaN(num) ? null : num;
    }
    return null;
  }

  parseDate(value) {
    if (!value) return null;
    if (value instanceof Date && !isNaN(value)) return value;
    if (typeof value === 'number') {
      return new Date((value - 25569) * 86400 * 1000);
    }
    const str = String(value).trim();
    const match = str.match(/(\d{4})[-\/年](\d{1,2})(?:[-\/月](\d{1,2}))?/);
    if (match) {
      const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3] || 1));
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  validate(records) {
    const anomalies = [];
    const seen = new Map();

    for (const record of records) {
      const rowAnomalies = [];
      const base = {
        fileId: record._fileId,
        fileName: record._fileName || '',
        rowIndex: record._rowIndex
      };

      if (!record.department) {
        rowAnomalies.push('MISSING_DEPARTMENT');
        anomalies.push(this.makeAnomaly(base, 'MISSING_DEPARTMENT', record));
      }
      if (!record.itemName) {
        rowAnomalies.push('MISSING_ITEM_NAME');
        anomalies.push(this.makeAnomaly(base, 'MISSING_ITEM_NAME', record));
      }
      if (!record.department && !record.itemName) {
        rowAnomalies.push('UNCATEGORIZABLE');
        anomalies.push(this.makeAnomaly(base, 'UNCATEGORIZABLE', record));
      }

      const qty = record.quantity;
      const price = record.unitPrice;
      const amount = record.amount;

      if (amount === null || amount === undefined || isNaN(amount) || amount === 0) {
        const canCalc = qty !== null && price !== null && !isNaN(qty) && !isNaN(price);
        if (!canCalc) {
          rowAnomalies.push('EMPTY_AMOUNT');
          anomalies.push(this.makeAnomaly(base, 'EMPTY_AMOUNT', record));
        }
      }

      if (qty !== null && !isNaN(qty) && qty <= 0) {
        rowAnomalies.push('ZERO_OR_NEGATIVE');
        anomalies.push(this.makeAnomaly(base, 'ZERO_OR_NEGATIVE', record, '数量为非正数'));
      }
      if (amount !== null && !isNaN(amount) && amount < 0) {
        rowAnomalies.push('ZERO_OR_NEGATIVE');
        anomalies.push(this.makeAnomaly(base, 'ZERO_OR_NEGATIVE', record, '金额为负数'));
      }

      if (qty !== null && price !== null && amount !== null &&
          !isNaN(qty) && !isNaN(price) && !isNaN(amount) && qty > 0 && price > 0) {
        const calc = Math.round(qty * price * 100) / 100;
        const diff = Math.abs(calc - amount);
        const tolerance = this.rules.qtyAmountTolerance;
        if (amount > 0 && diff / amount > tolerance) {
          rowAnomalies.push('QTY_AMOUNT_MISMATCH');
          anomalies.push(this.makeAnomaly(
            base, 'QTY_AMOUNT_MISMATCH', record,
            `数量×单价=${calc}，金额=${amount}，偏差${((diff / amount) * 100).toFixed(1)}%`
          ));
        }
      }

      if (this.rules.detectDateAnomaly) {
        if (!record.date) {
          rowAnomalies.push('DATE_ANOMALY');
          anomalies.push(this.makeAnomaly(base, 'DATE_ANOMALY', record, '日期缺失'));
        } else {
          const d = this.parseDate(record.date);
          if (!d) {
            rowAnomalies.push('DATE_ANOMALY');
            anomalies.push(this.makeAnomaly(base, 'DATE_ANOMALY', record, `日期格式非法: ${record.date}`));
          } else if (this.rules.dateRange && this.rules.dateRange.length === 2) {
            const [start, end] = this.rules.dateRange;
            if ((start && d < new Date(start)) || (end && d > new Date(end))) {
              rowAnomalies.push('DATE_ANOMALY');
              anomalies.push(this.makeAnomaly(base, 'DATE_ANOMALY', record, `日期 ${record.date} 超出范围`));
            }
          }
        }
      }

      if (this.rules.detectDuplicates) {
        const keyParts = this.rules.duplicateKeys.map(k => {
          if (k === 'date') return record.month || record.date || '';
          return record[k] != null ? String(record[k]) : '';
        });
        const scopePrefix = this.rules.crossFileDuplicate ? '' : `${record._fileId}::`;
        const key = `${scopePrefix}${keyParts.join('|')}`;
        if (seen.has(key)) {
          rowAnomalies.push('DUPLICATE');
          const prev = seen.get(key);
          const detail = this.rules.crossFileDuplicate
            ? `与 ${prev.fileName} 第 ${prev.rowIndex} 行重复（跨文件）`
            : `与第 ${prev.rowIndex} 行重复`;
          anomalies.push(this.makeAnomaly(base, 'DUPLICATE', record, detail));
        } else {
          seen.set(key, { rowIndex: record._rowIndex, fileName: record._fileName || '' });
        }
      }

      record._anomalies = rowAnomalies;
    }

    const summary = { total: anomalies.length, error: 0, warning: 0, info: 0 };
    anomalies.forEach(a => { summary[a.level]++; });

    return { anomalies, summary, records };
  }

  makeAnomaly(base, codeKey, record, detail) {
    const def = DataContract.ANOMALY[codeKey];
    return {
      fileId: base.fileId,
      fileName: base.fileName,
      rowIndex: base.rowIndex,
      code: def.code,
      level: def.level,
      message: detail || def.message,
      record: this.snapshotRecord(record)
    };
  }

  snapshotRecord(record) {
    return {
      department: record.department,
      itemName: record.itemName,
      specification: record.specification,
      unit: record.unit,
      quantity: record.quantity,
      unitPrice: record.unitPrice,
      amount: record.amount,
      date: record.date,
      source: record.source,
      batchNote: record.batchNote
    };
  }
}

if (typeof window !== 'undefined') {
  window.DataValidator = DataValidator;
}
