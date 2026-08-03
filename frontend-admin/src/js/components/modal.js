/**
 * 模态框组件
 * 仿 Element Plus Dialog 组件
 */

class Modal {
  constructor() {
    this.instances = new Map();
    this.seed = 1;
    this.zIndex = 2000;
  }

  /**
   * 创建模态框
   * @param {Object} options - 配置选项
   * @returns {Object} 模态框实例
   */
  create(options) {
    const {
      id = `modal_${this.seed++}`,
      title = '提示',
      content = '',
      width = '50%',
      showClose = true,
      closeOnClickModal = true,
      closeOnPressEscape = true,
      footer = null,
      onOpen = null,
      onClose = null,
      onConfirm = null,
      onCancel = null,
      showFooter = true,
      confirmText = '确定',
      cancelText = '取消',
      customClass = ''
    } = options;

    // 创建遮罩层
    const overlay = document.createElement('div');
    overlay.className = 'el-overlay';
    overlay.id = `${id}_overlay`;
    overlay.style.zIndex = this.zIndex++;

    // 创建对话框
    const dialog = document.createElement('div');
    dialog.className = `el-dialog ${customClass}`;
    dialog.style.width = width;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    // 构建对话框内容
    dialog.innerHTML = `
      <div class="el-dialog__header">
        <span class="el-dialog__title">${this.escapeHtml(title)}</span>
        ${showClose ? '<button type="button" class="el-dialog__headerbtn" aria-label="关闭">✕</button>' : ''}
      </div>
      <div class="el-dialog__body">
        ${typeof content === 'string' ? content : ''}
      </div>
      ${showFooter ? `
        <div class="el-dialog__footer">
          ${footer !== null ? footer : `
            <button type="button" class="el-button" data-action="cancel">${this.escapeHtml(cancelText)}</button>
            <button type="button" class="el-button el-button--primary" data-action="confirm">${this.escapeHtml(confirmText)}</button>
          `}
        </div>
      ` : ''}
    `;

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    // 如果content是元素，则插入
    if (content instanceof HTMLElement) {
      const bodyEl = dialog.querySelector('.el-dialog__body');
      bodyEl.innerHTML = '';
      bodyEl.appendChild(content);
    }

    // 创建实例对象
    const instance = {
      id,
      overlay,
      dialog,
      options,
      isOpen: false
    };

    // 绑定事件
    this.bindEvents(instance);

    // 存储实例
    this.instances.set(id, instance);

    return {
      id,
      open: () => this.open(id),
      close: () => this.close(id),
      destroy: () => this.destroy(id),
      getBody: () => dialog.querySelector('.el-dialog__body'),
      setTitle: (newTitle) => {
        const titleEl = dialog.querySelector('.el-dialog__title');
        if (titleEl) titleEl.textContent = newTitle;
      }
    };
  }

  /**
   * 绑定事件
   * @param {Object} instance - 模态框实例
   */
  bindEvents(instance) {
    const { overlay, dialog, options } = instance;
    const { closeOnClickModal, closeOnPressEscape, onConfirm, onCancel, onClose } = options;

    // 关闭按钮
    const closeBtn = dialog.querySelector('.el-dialog__headerbtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.close(instance.id);
      });
    }

    // 点击遮罩关闭
    if (closeOnClickModal) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          this.close(instance.id);
        }
      });
    }

    // ESC键关闭
    if (closeOnPressEscape) {
      const escHandler = (e) => {
        if (e.key === 'Escape' && instance.isOpen) {
          this.close(instance.id);
        }
      };
      document.addEventListener('keydown', escHandler);
      instance.escHandler = escHandler;
    }

    // 底部按钮事件
    const confirmBtn = dialog.querySelector('[data-action="confirm"]');
    const cancelBtn = dialog.querySelector('[data-action="cancel"]');

    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        if (typeof onConfirm === 'function') {
          const result = onConfirm();
          if (result !== false) {
            this.close(instance.id);
          }
        } else {
          this.close(instance.id);
        }
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (typeof onCancel === 'function') {
          onCancel();
        }
        this.close(instance.id);
      });
    }

    // 阻止对话框内的点击事件冒泡
    dialog.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  /**
   * 打开模态框
   * @param {string} id - 模态框ID
   */
  open(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    const { overlay, options } = instance;

    // 禁止body滚动
    document.body.style.overflow = 'hidden';

    // 显示模态框
    requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
      instance.isOpen = true;

      if (typeof options.onOpen === 'function') {
        options.onOpen();
      }
    });
  }

  /**
   * 关闭模态框
   * @param {string} id - 模态框ID
   */
  close(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    const { overlay, options } = instance;

    // 隐藏模态框
    overlay.classList.remove('is-visible');
    instance.isOpen = false;

    // 恢复body滚动（如果没有其他打开的模态框）
    let hasOpenModal = false;
    for (const inst of this.instances.values()) {
      if (inst.isOpen) {
        hasOpenModal = true;
        break;
      }
    }
    if (!hasOpenModal) {
      document.body.style.overflow = '';
    }

    if (typeof options.onClose === 'function') {
      options.onClose();
    }
  }

  /**
   * 销毁模态框
   * @param {string} id - 模态框ID
   */
  destroy(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    // 关闭模态框
    this.close(id);

    // 移除ESC事件监听
    if (instance.escHandler) {
      document.removeEventListener('keydown', instance.escHandler);
    }

    // 延迟移除DOM（等待动画完成）
    setTimeout(() => {
      instance.overlay.remove();
      this.instances.delete(id);
    }, 300);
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
   * 确认对话框
   * @param {Object} options - 配置选项
   * @returns {Promise}
   */
  confirm(options) {
    return new Promise((resolve, reject) => {
      const {
        title = '确认',
        message = '确定执行此操作吗？',
        confirmText = '确定',
        cancelText = '取消',
        type = 'warning'
      } = options;

      const iconMap = {
        success: { icon: '✓', color: '#67c23a' },
        warning: { icon: '⚠', color: '#e6a23c' },
        error: { icon: '✕', color: '#f56c6c' },
        info: { icon: 'ℹ', color: '#909399' }
      };

      const iconInfo = iconMap[type] || iconMap.warning;

      const content = `
        <div style="display: flex; align-items: flex-start; gap: 12px;">
          <span style="font-size: 24px; color: ${iconInfo.color};">${iconInfo.icon}</span>
          <span style="color: #606266; line-height: 24px;">${this.escapeHtml(message)}</span>
        </div>
      `;

      const modal = this.create({
        title,
        content,
        width: '420px',
        confirmText,
        cancelText,
        onConfirm: () => {
          resolve(true);
          return true;
        },
        onCancel: () => {
          reject(false);
        },
        onClose: () => {
          setTimeout(() => modal.destroy(), 100);
        }
      });

      modal.open();
    });
  }

  /**
   * 提示对话框
   * @param {Object} options - 配置选项
   */
  alert(options) {
    return new Promise((resolve) => {
      const {
        title = '提示',
        message = '',
        confirmText = '确定',
        type = 'info'
      } = options;

      const iconMap = {
        success: { icon: '✓', color: '#67c23a' },
        warning: { icon: '⚠', color: '#e6a23c' },
        error: { icon: '✕', color: '#f56c6c' },
        info: { icon: 'ℹ', color: '#909399' }
      };

      const iconInfo = iconMap[type] || iconMap.info;

      const content = `
        <div style="display: flex; align-items: flex-start; gap: 12px;">
          <span style="font-size: 24px; color: ${iconInfo.color};">${iconInfo.icon}</span>
          <span style="color: #606266; line-height: 24px;">${this.escapeHtml(message)}</span>
        </div>
      `;

      const footer = `
        <button type="button" class="el-button el-button--primary" data-action="confirm">${this.escapeHtml(confirmText)}</button>
      `;

      const modal = this.create({
        title,
        content,
        width: '420px',
        footer,
        closeOnClickModal: false,
        onConfirm: () => {
          resolve(true);
          return true;
        },
        onClose: () => {
          setTimeout(() => modal.destroy(), 100);
        }
      });

      modal.open();
    });
  }

  /**
   * 关闭所有模态框
   */
  closeAll() {
    for (const id of this.instances.keys()) {
      this.close(id);
    }
  }

  /**
   * 销毁所有模态框
   */
  destroyAll() {
    for (const id of this.instances.keys()) {
      this.destroy(id);
    }
  }
}

// 创建全局实例
window.ElModal = new Modal();
