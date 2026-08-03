/**
 * 加载组件
 * 仿 Element Plus Loading 组件
 */

class Loading {
  constructor() {
    this.instances = new Map();
    this.fullscreenInstance = null;
  }

  /**
   * 创建加载遮罩
   * @param {Object} options - 配置选项
   * @returns {Object} 加载实例
   */
  create(options = {}) {
    const {
      target = null,
      text = '加载中...',
      background = 'rgba(255, 255, 255, 0.9)',
      spinner = true,
      fullscreen = false,
      lock = true
    } = options;

    // 如果是全屏加载且已存在实例，返回现有实例
    if (fullscreen && this.fullscreenInstance) {
      return this.fullscreenInstance;
    }

    const id = `loading_${Date.now()}_${Loading._seed = (Loading._seed || 0) + 1}`;
    
    // 确定目标元素
    let targetEl = null;
    if (fullscreen) {
      targetEl = document.body;
    } else if (target) {
      targetEl = typeof target === 'string' ? document.querySelector(target) : target;
    }

    if (!targetEl) {
      console.error('加载目标元素不存在');
      return null;
    }

    // 创建加载遮罩
    const mask = document.createElement('div');
    mask.className = 'el-loading-mask';
    mask.id = id;
    mask.style.backgroundColor = background;

    if (fullscreen) {
      mask.style.position = 'fixed';
      mask.style.zIndex = '2100';
    }

    // 创建加载内容
    mask.innerHTML = `
      <div class="el-loading-spinner">
        ${spinner ? `
          <svg class="circular" viewBox="25 25 50 50">
            <circle class="path" cx="50" cy="50" r="20" fill="none"></circle>
          </svg>
        ` : ''}
        ${text ? `<p class="el-loading-text">${this.escapeHtml(text)}</p>` : ''}
      </div>
    `;

    // 设置目标元素样式
    if (!fullscreen) {
      const position = getComputedStyle(targetEl).position;
      if (position === 'static') {
        targetEl.style.position = 'relative';
      }
    }

    // 添加到目标元素
    targetEl.appendChild(mask);

    // 锁定滚动
    if (fullscreen && lock) {
      document.body.style.overflow = 'hidden';
    }

    // 创建实例对象
    const instance = {
      id,
      mask,
      targetEl,
      fullscreen,
      lock,
      close: () => this.close(id)
    };

    // 存储实例
    this.instances.set(id, instance);
    if (fullscreen) {
      this.fullscreenInstance = instance;
    }

    return instance;
  }

  /**
   * 关闭加载
   * @param {string} id - 加载ID
   */
  close(id) {
    const instance = this.instances.get(id);
    if (!instance) return;

    const { mask, targetEl, fullscreen, lock } = instance;

    // 淡出动画
    mask.style.opacity = '0';
    mask.style.transition = 'opacity 0.3s';

    setTimeout(() => {
      mask.remove();
      
      // 恢复滚动
      if (fullscreen && lock) {
        document.body.style.overflow = '';
      }

      // 移除实例
      this.instances.delete(id);
      if (fullscreen) {
        this.fullscreenInstance = null;
      }
    }, 300);
  }

  /**
   * 服务方式调用
   * @param {Object} options - 配置选项
   * @returns {Object} 加载实例
   */
  service(options = {}) {
    return this.create({
      fullscreen: true,
      ...options
    });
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
   * 关闭所有加载
   */
  closeAll() {
    for (const id of this.instances.keys()) {
      this.close(id);
    }
  }
}

// 创建全局实例
window.ElLoading = new Loading();
