/**
 * 消息提示工具类
 * 仿 Element Plus Message 组件
 */

class Message {
  constructor() {
    this.instances = [];
    this.seed = 1;
    this.gapSize = 16;
  }

  /**
   * 显示消息
   * @param {Object|string} options - 配置项或消息文本
   */
  show(options) {
    if (typeof options === 'string') {
      options = { message: options };
    }

    const id = `message_${this.seed++}`;
    const {
      message = '',
      type = 'info',
      duration = 3000,
      showClose = false,
      onClose = null
    } = options;

    // 创建消息元素
    const messageEl = document.createElement('div');
    messageEl.className = `el-message el-message--${type}`;
    messageEl.id = id;
    messageEl.setAttribute('role', 'alert');

    // 图标 - 使用更美观的SVG图标
    const iconMap = {
      success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
      warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
      error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
      info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
    };

    messageEl.innerHTML = `
      <span class="el-message__icon">${iconMap[type] || iconMap.info}</span>
      <span class="el-message__content">${this.escapeHtml(message)}</span>
      ${showClose ? '<span class="el-message__closeBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></span>' : ''}
    `;

    document.body.appendChild(messageEl);

    // 计算位置
    const offset = this.calculateOffset();
    messageEl.style.top = `${offset}px`;

    // 存储实例信息
    const instance = {
      id,
      el: messageEl,
      height: 0,
      onClose
    };
    this.instances.push(instance);

    // 显示动画
    requestAnimationFrame(() => {
      messageEl.classList.add('is-visible');
      instance.height = messageEl.offsetHeight;
    });

    // 关闭按钮事件
    if (showClose) {
      const closeBtn = messageEl.querySelector('.el-message__closeBtn');
      closeBtn.addEventListener('click', () => this.close(id));
    }

    // 自动关闭
    if (duration > 0) {
      setTimeout(() => this.close(id), duration);
    }

    return {
      close: () => this.close(id)
    };
  }

  /**
   * 关闭消息
   * @param {string} id - 消息ID
   */
  close(id) {
    const index = this.instances.findIndex(inst => inst.id === id);
    if (index === -1) return;

    const instance = this.instances[index];
    const { el, onClose, height } = instance;

    // 移除动画
    el.classList.remove('is-visible');

    // 更新后续消息位置
    const removedHeight = height + this.gapSize;
    for (let i = index + 1; i < this.instances.length; i++) {
      const currentTop = parseInt(this.instances[i].el.style.top, 10);
      this.instances[i].el.style.top = `${currentTop - removedHeight}px`;
    }

    // 移除实例
    this.instances.splice(index, 1);

    // 延迟移除DOM
    setTimeout(() => {
      el.remove();
      if (typeof onClose === 'function') {
        onClose();
      }
    }, 300);
  }

  /**
   * 计算消息偏移量
   */
  calculateOffset() {
    let offset = 20;
    for (const instance of this.instances) {
      offset += instance.height + this.gapSize;
    }
    return offset;
  }

  /**
   * HTML转义
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * 成功消息
   */
  success(options) {
    if (typeof options === 'string') {
      options = { message: options };
    }
    return this.show({ ...options, type: 'success' });
  }

  /**
   * 警告消息
   */
  warning(options) {
    if (typeof options === 'string') {
      options = { message: options };
    }
    return this.show({ ...options, type: 'warning' });
  }

  /**
   * 错误消息
   */
  error(options) {
    if (typeof options === 'string') {
      options = { message: options };
    }
    return this.show({ ...options, type: 'error' });
  }

  /**
   * 信息消息
   */
  info(options) {
    if (typeof options === 'string') {
      options = { message: options };
    }
    return this.show({ ...options, type: 'info' });
  }

  /**
   * 关闭所有消息
   */
  closeAll() {
    for (let i = this.instances.length - 1; i >= 0; i--) {
      this.close(this.instances[i].id);
    }
  }
}

// 创建全局实例
window.ElMessage = new Message();
