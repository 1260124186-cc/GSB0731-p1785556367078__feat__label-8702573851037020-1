/**
 * 表格组件
 * 仿 Element Plus Table 组件
 */

class Table {
  constructor() {
    this.instances = new Map();
  }

  /**
   * 创建表格
   * @param {Object} options - 配置选项
   * @returns {Object} 表格实例
   */
  create(options) {
    const {
      el,
      columns = [],
      data = [],
      border = true,
      stripe = true,
      maxHeight = null,
      showHeader = true,
      emptyText = '暂无数据',
      rowKey = null,
      onRowClick = null,
      onSelectionChange = null
    } = options;

    const container = typeof el === 'string' ? document.querySelector(el) : el;
    if (!container) {
      console.error('表格容器不存在');
      return null;
    }

    const id = `table_${Date.now()}`;

    // 创建实例
    const instance = {
      id,
      container,
      columns,
      data,
      options: { border, stripe, maxHeight, showHeader, emptyText, rowKey, onRowClick, onSelectionChange },
      selectedRows: []
    };

    // 渲染表格
    this.render(instance);

    // 存储实例
    this.instances.set(id, instance);

    return {
      id,
      setData: (newData) => this.setData(id, newData),
      getData: () => [...instance.data],
      getSelectedRows: () => [...instance.selectedRows],
      clearSelection: () => this.clearSelection(id),
      refresh: () => this.render(instance),
      destroy: () => this.destroy(id)
    };
  }

  /**
   * 渲染表格
   */
  render(instance) {
    const { container, columns, data, options } = instance;
    const { border, stripe, maxHeight, showHeader, emptyText } = options;

    // 构建表格类名
    const tableClass = [
      'el-table',
      border ? 'el-table--border' : '',
      stripe ? 'el-table--striped' : ''
    ].filter(Boolean).join(' ');

    // 构建表格HTML - 使用单一滚动容器
    let html = `
      <div class="table-scroll-container" ${maxHeight ? `style="max-height: ${maxHeight}px;"` : ''}>
        <table class="${tableClass}">
    `;

    // 表头
    if (showHeader) {
      html += '<thead><tr>';
      for (const col of columns) {
        const width = col.width ? `style="width: ${col.width}px; min-width: ${col.width}px;"` : '';
        const align = col.align ? `class="text-${col.align}"` : '';
        html += `<th ${width} ${align}>${this.escapeHtml(col.label || col.prop)}</th>`;
      }
      html += '</tr></thead>';
    }

    // 表体
    html += '<tbody>';
    if (data.length === 0) {
      html += `
        <tr>
          <td colspan="${columns.length}" class="text-center" style="padding: 40px; color: #909399;">
            ${this.escapeHtml(emptyText)}
          </td>
        </tr>
      `;
    } else {
      for (let rowIndex = 0; rowIndex < data.length; rowIndex++) {
        const row = data[rowIndex];
        html += `<tr data-row-index="${rowIndex}">`;
        for (const col of columns) {
          const align = col.align ? `class="text-${col.align}"` : '';
          let cellValue = row[col.prop];
          
          // 自定义格式化
          if (typeof col.formatter === 'function') {
            cellValue = col.formatter(row, col, cellValue, rowIndex);
          } else if (cellValue === null || cellValue === undefined) {
            cellValue = '';
          } else if (col.type === 'currency') {
            cellValue = this.formatCurrency(cellValue);
          } else if (typeof cellValue === 'number') {
            cellValue = this.formatNumber(cellValue);
          } else {
            // 确保字符串正确转义
            cellValue = this.escapeHtml(String(cellValue));
          }
          
          html += `<td ${align}>${cellValue}</td>`;
        }
        html += '</tr>';
      }
    }
    html += '</tbody></table></div>'; // 关闭 table-scroll-container

    container.innerHTML = html;

    // 绑定行点击事件
    if (typeof instance.options.onRowClick === 'function') {
      const rows = container.querySelectorAll('tbody tr[data-row-index]');
      rows.forEach(row => {
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => {
          const rowIndex = parseInt(row.dataset.rowIndex, 10);
          instance.options.onRowClick(data[rowIndex], rowIndex);
        });
      });
    }
  }

  /**
   * 设置数据
   */
  setData(id, newData) {
    const instance = this.instances.get(id);
    if (!instance) return;

    instance.data = newData;
    this.render(instance);
  }

  /**
   * 清除选择
   */
  clearSelection(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    instance.selectedRows = [];
  }

  /**
   * 格式化数字
   */
  formatNumber(num) {
    if (num === null || num === undefined) return '';
    return num.toLocaleString('zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    });
  }

  /**
   * 格式化货币
   */
  formatCurrency(num) {
    if (num === null || num === undefined) return '';
    return '¥' + num.toLocaleString('zh-CN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  /**
   * HTML转义
   */
  escapeHtml(text) {
    if (typeof text !== 'string') return text;
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * 销毁实例
   */
  destroy(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    instance.container.innerHTML = '';
    this.instances.delete(id);
  }
}

// 创建全局实例
window.ElTable = new Table();
