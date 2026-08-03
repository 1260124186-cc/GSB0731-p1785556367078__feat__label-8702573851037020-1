/**
 * 文件上传组件
 * 仿 Element Plus Upload 组件
 */

class FileUpload {
  constructor() {
    this.instances = new Map();
  }

  /**
   * 初始化上传组件
   * @param {Object} options - 配置选项
   * @returns {Object} 上传实例
   */
  create(options) {
    const {
      el,
      accept = '.xlsx,.xls,.csv',
      multiple = false,
      drag = true,
      limit = 1,
      beforeUpload = null,
      onSuccess = null,
      onBatchSuccess = null,
      onError = null,
      onChange = null,
      onExceed = null,
      onRemove = null
    } = options;

    const container = typeof el === 'string' ? document.querySelector(el) : el;
    if (!container) {
      console.error('上传容器不存在');
      return null;
    }

    const id = `upload_${Date.now()}`;
    const files = [];

    // 创建上传区域HTML
    container.innerHTML = this.createUploadHTML(id, { accept, drag, multiple });

    // 获取元素
    const inputEl = container.querySelector(`#${id}_input`);
    const dropArea = container.querySelector('.upload-area');
    const fileListEl = container.querySelector('.upload-file-list');

    // 创建实例
    const instance = {
      id,
      container,
      inputEl,
      dropArea,
      fileListEl,
      files,
      options: { accept, multiple, drag, limit, beforeUpload, onSuccess, onBatchSuccess, onError, onChange, onExceed, onRemove }
    };

    // 绑定事件
    this.bindEvents(instance);

    // 存储实例
    this.instances.set(id, instance);

    return {
      id,
      getFiles: () => [...instance.files],
      clearFiles: () => this.clearFiles(id),
      removeFile: (uid) => this.removeFile(id, uid),
      submit: () => this.submit(id),
      reset: () => this.reset(id),
      destroy: () => this.destroy(id)
    };
  }

  /**
   * 创建上传区域HTML
   */
  createUploadHTML(id, { accept, drag, multiple }) {
    const hint = multiple ? '支持多文件上传，可来自不同月份/批次' : '仅支持单个文件上传';
    return `
      <input type="file" id="${id}_input" accept="${accept}" ${multiple ? 'multiple' : ''} style="display: none;">
      ${drag ? `
        <div class="upload-area">
          <div class="upload-area__icon">📁</div>
          <div class="upload-area__title">将文件拖到此处，或 <em>点击上传</em></div>
          <div class="upload-area__subtitle">支持 Excel 文件格式 (.xlsx, .xls, .csv)</div>
          <div class="upload-area__hint">${hint}</div>
        </div>
      ` : `
        <button type="button" class="el-button el-button--primary upload-btn">
          <span>选择文件</span>
        </button>
      `}
      <div class="upload-file-list"></div>
    `;
  }

  /**
   * 绑定事件
   */
  bindEvents(instance) {
    const { inputEl, dropArea, container, options } = instance;

    // 点击上传
    if (dropArea) {
      dropArea.addEventListener('click', () => {
        inputEl.click();
      });

      // 拖拽事件
      dropArea.addEventListener('dragenter', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.add('is-dragover');
      });

      dropArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.add('is-dragover');
      });

      dropArea.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.remove('is-dragover');
      });

      dropArea.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropArea.classList.remove('is-dragover');

        const files = e.dataTransfer.files;
        if (files.length > 0) {
          this.handleFiles(instance, files);
        }
      });
    }

    // 点击按钮上传
    const uploadBtn = container.querySelector('.upload-btn');
    if (uploadBtn) {
      uploadBtn.addEventListener('click', () => {
        inputEl.click();
      });
    }

    // 文件选择变化
    inputEl.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files.length > 0) {
        this.handleFiles(instance, files);
      }
      // 重置input，允许选择相同文件
      inputEl.value = '';
    });
  }

  /**
   * 处理文件
   */
  handleFiles(instance, fileList) {
    const { options, files } = instance;
    const { limit, beforeUpload, onSuccess, onBatchSuccess, onError, onChange, onExceed, accept } = options;

    // 检查文件数量限制
    if (limit && files.length + fileList.length > limit) {
      if (typeof onExceed === 'function') {
        onExceed(fileList, files);
      } else {
        ElMessage.warning(`最多只能上传 ${limit} 个文件`);
      }
      return;
    }

    const addedFiles = [];

    for (const file of fileList) {
      // 检查文件类型
      if (!this.validateFileType(file, accept)) {
        ElMessage.error(`文件类型不支持: ${file.name}`);
        continue;
      }

      // 前置钩子
      if (typeof beforeUpload === 'function') {
        const result = beforeUpload(file);
        if (result === false) {
          continue;
        }
        if (result instanceof Promise) {
          result.then(() => {
            const fi = this.addFile(instance, file, true);
            if (fi) addedFiles.push(fi);
          }).catch(() => {
            // 上传被取消
          });
          continue;
        }
      }

      const fi = this.addFile(instance, file, true);
      if (fi) addedFiles.push(fi);
    }

    // 批量回调：多选文件时只触发一次
    if (addedFiles.length > 0) {
      if (typeof onBatchSuccess === 'function') {
        onBatchSuccess(addedFiles, instance.files);
      } else if (typeof onSuccess === 'function') {
        // 向后兼容：对每个添加的文件触发 onSuccess
        addedFiles.forEach(fi => onSuccess(fi, instance.files));
      }
    }
  }

  /**
   * 验证文件类型
   */
  validateFileType(file, accept) {
    if (!accept) return true;

    const acceptTypes = accept.split(',').map(type => type.trim().toLowerCase());
    const fileName = file.name.toLowerCase();
    const fileExt = '.' + fileName.split('.').pop();
    const fileType = file.type.toLowerCase();

    return acceptTypes.some(type => {
      if (type.startsWith('.')) {
        return fileExt === type;
      }
      if (type.endsWith('/*')) {
        return fileType.startsWith(type.replace('/*', '/'));
      }
      return fileType === type;
    });
  }

  /**
   * 添加文件
   */
  addFile(instance, file, suppressCallback) {
    const { files, options } = instance;
    const { onChange } = options;

    // 创建文件对象
    const fileInfo = {
      uid: Date.now() + Math.random().toString(36).substr(2, 9),
      name: file.name,
      size: file.size,
      type: file.type,
      raw: file,
      status: 'ready'
    };

    // 清除之前的文件（单文件模式）
    if (options.limit === 1) {
      instance.files.length = 0;
    }

    files.push(fileInfo);

    // 更新文件列表UI
    this.updateFileList(instance);

    // 触发onChange（不受suppress影响）
    if (typeof onChange === 'function') {
      onChange(fileInfo, files);
    }

    // 批量模式下不单独触发onSuccess，由handleFiles统一回调
    if (!suppressCallback) {
      const { onSuccess } = options;
      if (typeof onSuccess === 'function') {
        onSuccess(fileInfo, files);
      }
    }

    return fileInfo;
  }

  /**
   * 更新文件列表UI
   */
  updateFileList(instance) {
    const { fileListEl, files, id } = instance;
    const dropArea = instance.container.querySelector('.upload-area');

    if (files.length === 0) {
      fileListEl.innerHTML = '';
      if (dropArea) {
        dropArea.style.display = '';
        dropArea.classList.remove('has-file');
        const isMultiple = instance.options.multiple;
        const hint = isMultiple ? '支持多文件上传，可来自不同月份/批次' : '仅支持单个文件上传';
        dropArea.innerHTML = `
          <div class="upload-area__icon">📁</div>
          <div class="upload-area__title">将文件拖到此处，或 <em>点击上传</em></div>
          <div class="upload-area__subtitle">支持 Excel 文件格式 (.xlsx, .xls, .csv)</div>
          <div class="upload-area__hint">${hint}</div>
        `;
      }
      return;
    }

    if (instance.options.limit === 1 && dropArea) {
      dropArea.classList.add('has-file');
      dropArea.innerHTML = `
        <div class="upload-area__icon">✅</div>
        <div class="upload-area__title">${this.escapeHtml(files[0].name)}</div>
        <div class="upload-area__subtitle">${this.formatFileSize(files[0].size)} · 文件已就绪</div>
        <div class="upload-area__actions">
          <button type="button" class="el-button el-button--danger el-button--small" data-action="remove" data-uid="${files[0].uid}">
            删除文件
          </button>
        </div>
        <div class="upload-area__hint">点击此区域可重新选择文件</div>
      `;

      const removeBtn = dropArea.querySelector('[data-action="remove"]');
      if (removeBtn) {
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const uid = removeBtn.dataset.uid;
          this.confirmRemoveFile(instance, uid, files[0].name);
        });
      }
    } else if (instance.options.limit > 1 || instance.options.multiple) {
      if (dropArea) {
        dropArea.style.display = '';
        dropArea.classList.remove('has-file');
      }
      fileListEl.innerHTML = files.map(f => `
        <div class="upload-file-item" data-uid="${f.uid}" style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border:1px solid #ebeef5;border-radius:6px;margin-top:8px;background:#fafafa;">
          <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;">
            <span style="font-size:18px;">📄</span>
            <div style="min-width:0;flex:1;">
              <div style="font-size:13px;color:#303133;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${this.escapeHtml(f.name)}</div>
              <div style="font-size:12px;color:#909399;">${this.formatFileSize(f.size)} · 已就绪</div>
            </div>
          </div>
          <button type="button" class="el-button el-button--danger el-button--small" data-action="remove-multi" data-uid="${f.uid}" style="margin-left:10px;">移除</button>
        </div>
      `).join('');

      fileListEl.querySelectorAll('[data-action="remove-multi"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const uid = btn.dataset.uid;
          const f = files.find(x => x.uid === uid);
          if (f) this.removeFile(instance, uid);
        });
      });
    }
  }

  /**
   * 确认删除文件
   */
  confirmRemoveFile(instance, uid, fileName) {
    // 创建确认弹窗
    const overlayId = `confirm_overlay_${Date.now()}`;
    const overlay = document.createElement('div');
    overlay.id = overlayId;
    overlay.className = 'el-overlay';
    overlay.innerHTML = `
      <div class="el-dialog confirm-dialog" style="width: 420px; max-width: 90%;">
        <div class="el-dialog__header">
          <span class="el-dialog__title">确认删除</span>
          <button type="button" class="el-dialog__headerbtn" data-action="cancel">✕</button>
        </div>
        <div class="el-dialog__body">
          <div style="display: flex; align-items: flex-start; gap: 12px;">
            <span style="font-size: 24px; color: #e6a23c;">⚠</span>
            <div>
              <p style="margin: 0 0 8px 0; color: #303133; font-size: 15px; font-weight: 500;">确定要删除该文件吗？</p>
              <p style="margin: 0; color: #909399; font-size: 13px;">文件名：${this.escapeHtml(fileName)}</p>
              <p style="margin: 8px 0 0 0; color: #909399; font-size: 13px;">删除后需要重新上传文件。</p>
            </div>
          </div>
        </div>
        <div class="el-dialog__footer">
          <button type="button" class="el-button" data-action="cancel">取消</button>
          <button type="button" class="el-button el-button--danger" data-action="confirm">确定删除</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';

    // 显示弹窗
    requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
    });

    // 关闭弹窗函数
    const closeDialog = () => {
      overlay.classList.remove('is-visible');
      document.body.style.overflow = '';
      setTimeout(() => overlay.remove(), 300);
    };

    // 绑定事件
    const confirmBtn = overlay.querySelector('[data-action="confirm"]');
    const cancelBtns = overlay.querySelectorAll('[data-action="cancel"]');

    confirmBtn.addEventListener('click', () => {
      closeDialog();
      this.removeFile(instance, uid);
    });

    cancelBtns.forEach(btn => {
      btn.addEventListener('click', closeDialog);
    });

    // 点击遮罩关闭
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeDialog();
      }
    });

    // ESC关闭
    const escHandler = (e) => {
      if (e.key === 'Escape') {
        closeDialog();
        document.removeEventListener('keydown', escHandler);
      }
    };
    document.addEventListener('keydown', escHandler);
  }

  /**
   * 移除文件
   */
  removeFile(instance, uid) {
    const { files, options } = instance;
    const { onRemove } = options;

    const index = files.findIndex(f => f.uid === uid);
    if (index === -1) return;

    const removedFile = files.splice(index, 1)[0];

    // 更新UI
    this.updateFileList(instance);

    // 触发回调
    if (typeof onRemove === 'function') {
      onRemove(removedFile, files);
    }
  }

  /**
   * 清空文件
   */
  clearFiles(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    instance.files.length = 0;
    this.updateFileList(instance);
  }

  /**
   * 重置上传组件
   */
  reset(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    instance.files.length = 0;
    instance.inputEl.value = '';
    this.updateFileList(instance);
  }

  /**
   * 格式化文件大小
   */
  formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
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
window.ElUpload = new FileUpload();
