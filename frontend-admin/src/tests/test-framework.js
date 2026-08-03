/**
 * 简单的单元测试框架
 * 用于测试核心JavaScript模块
 */

class TestFramework {
  constructor() {
    this.tests = [];
    this.results = {
      passed: 0,
      failed: 0,
      total: 0,
      details: []
    };
  }

  /**
   * 注册测试用例
   * @param {string} name - 测试名称
   * @param {Function} fn - 测试函数
   */
  test(name, fn) {
    this.tests.push({ name, fn });
  }

  /**
   * 注册测试套件
   * @param {string} suiteName - 套件名称
   * @param {Function} fn - 包含测试用例的函数
   */
  describe(suiteName, fn) {
    this.currentSuite = suiteName;
    fn();
    this.currentSuite = null;
  }

  /**
   * 运行所有测试
   */
  async runAll() {
    this.results = {
      passed: 0,
      failed: 0,
      total: this.tests.length,
      details: []
    };

    console.log('🧪 开始运行单元测试...\n');
    console.log('═'.repeat(60));

    for (const test of this.tests) {
      try {
        await test.fn();
        this.results.passed++;
        this.results.details.push({
          name: test.name,
          status: 'passed',
          message: '✅ 通过'
        });
        console.log(`✅ ${test.name}`);
      } catch (error) {
        this.results.failed++;
        this.results.details.push({
          name: test.name,
          status: 'failed',
          message: `❌ 失败: ${error.message}`
        });
        console.error(`❌ ${test.name}`);
        console.error(`   错误: ${error.message}`);
      }
    }

    console.log('\n' + '═'.repeat(60));
    this.printSummary();
    
    return this.results;
  }

  /**
   * 打印测试摘要
   */
  printSummary() {
    const { passed, failed, total } = this.results;
    const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : 0;
    
    console.log(`\n📊 测试结果摘要:`);
    console.log(`   总计: ${total} 个测试`);
    console.log(`   通过: ${passed} 个 (${passRate}%)`);
    console.log(`   失败: ${failed} 个`);
    
    if (failed === 0) {
      console.log('\n🎉 所有测试通过!');
    } else {
      console.log('\n⚠️ 部分测试未通过，请检查失败的测试用例。');
    }
  }

  /**
   * 获取HTML格式的测试报告
   */
  getHTMLReport() {
    const { passed, failed, total, details } = this.results;
    const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : 0;
    
    let html = `
      <div class="test-summary">
        <h3>测试结果摘要</h3>
        <div class="summary-stats">
          <div class="stat">
            <span class="stat-value">${total}</span>
            <span class="stat-label">总计</span>
          </div>
          <div class="stat stat-passed">
            <span class="stat-value">${passed}</span>
            <span class="stat-label">通过</span>
          </div>
          <div class="stat stat-failed">
            <span class="stat-value">${failed}</span>
            <span class="stat-label">失败</span>
          </div>
          <div class="stat">
            <span class="stat-value">${passRate}%</span>
            <span class="stat-label">通过率</span>
          </div>
        </div>
      </div>
      <div class="test-details">
        <h3>测试详情</h3>
        <ul class="test-list">
    `;
    
    for (const detail of details) {
      const statusClass = detail.status === 'passed' ? 'test-passed' : 'test-failed';
      html += `
        <li class="test-item ${statusClass}">
          <span class="test-icon">${detail.status === 'passed' ? '✅' : '❌'}</span>
          <span class="test-name">${detail.name}</span>
          ${detail.status === 'failed' ? `<span class="test-error">${detail.message}</span>` : ''}
        </li>
      `;
    }
    
    html += `
        </ul>
      </div>
    `;
    
    return html;
  }

  /**
   * 重置测试
   */
  reset() {
    this.tests = [];
    this.results = {
      passed: 0,
      failed: 0,
      total: 0,
      details: []
    };
  }
}

/**
 * 断言工具类
 */
class Assert {
  /**
   * 断言相等
   */
  static equal(actual, expected, message = '') {
    if (actual !== expected) {
      throw new Error(message || `期望 ${expected}，实际 ${actual}`);
    }
  }

  /**
   * 断言深度相等
   */
  static deepEqual(actual, expected, message = '') {
    const actualStr = JSON.stringify(actual);
    const expectedStr = JSON.stringify(expected);
    if (actualStr !== expectedStr) {
      throw new Error(message || `期望 ${expectedStr}，实际 ${actualStr}`);
    }
  }

  /**
   * 断言为真
   */
  static isTrue(value, message = '') {
    if (value !== true) {
      throw new Error(message || `期望为 true，实际为 ${value}`);
    }
  }

  /**
   * 断言为假
   */
  static isFalse(value, message = '') {
    if (value !== false) {
      throw new Error(message || `期望为 false，实际为 ${value}`);
    }
  }

  /**
   * 断言不为空
   */
  static isNotNull(value, message = '') {
    if (value === null || value === undefined) {
      throw new Error(message || `期望不为空，实际为 ${value}`);
    }
  }

  /**
   * 断言为空
   */
  static isNull(value, message = '') {
    if (value !== null && value !== undefined) {
      throw new Error(message || `期望为空，实际为 ${value}`);
    }
  }

  /**
   * 断言数组包含
   */
  static contains(array, item, message = '') {
    if (!Array.isArray(array) || !array.includes(item)) {
      throw new Error(message || `数组不包含 ${item}`);
    }
  }

  /**
   * 断言数组长度
   */
  static lengthOf(array, length, message = '') {
    if (!Array.isArray(array) || array.length !== length) {
      throw new Error(message || `期望长度 ${length}，实际 ${array ? array.length : 'N/A'}`);
    }
  }

  /**
   * 断言大于
   */
  static greaterThan(actual, expected, message = '') {
    if (actual <= expected) {
      throw new Error(message || `期望 ${actual} > ${expected}`);
    }
  }

  /**
   * 断言大于等于
   */
  static greaterThanOrEqual(actual, expected, message = '') {
    if (actual < expected) {
      throw new Error(message || `期望 ${actual} >= ${expected}`);
    }
  }

  /**
   * 断言小于
   */
  static lessThan(actual, expected, message = '') {
    if (actual >= expected) {
      throw new Error(message || `期望 ${actual} < ${expected}`);
    }
  }

  /**
   * 断言类型
   */
  static typeOf(value, type, message = '') {
    if (typeof value !== type) {
      throw new Error(message || `期望类型 ${type}，实际 ${typeof value}`);
    }
  }

  /**
   * 断言是数组
   */
  static isArray(value, message = '') {
    if (!Array.isArray(value)) {
      throw new Error(message || `期望为数组，实际为 ${typeof value}`);
    }
  }

  /**
   * 断言是对象
   */
  static isObject(value, message = '') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error(message || `期望为对象，实际为 ${typeof value}`);
    }
  }

  /**
   * 断言抛出异常
   */
  static throws(fn, message = '') {
    let threw = false;
    try {
      fn();
    } catch (e) {
      threw = true;
    }
    if (!threw) {
      throw new Error(message || '期望抛出异常，但没有抛出');
    }
  }

  /**
   * 断言近似相等（用于浮点数）
   */
  static approximately(actual, expected, delta = 0.01, message = '') {
    if (Math.abs(actual - expected) > delta) {
      throw new Error(message || `期望 ${expected} ± ${delta}，实际 ${actual}`);
    }
  }

  /**
   * 断言不抛出异常
   */
  static doesNotThrow(fn, message = '') {
    try {
      fn();
    } catch (e) {
      throw new Error(message || `期望不抛出异常，但抛出了: ${e.message}`);
    }
  }

  /**
   * 断言包含字符串
   */
  static includes(str, substr, message = '') {
    if (!String(str).includes(String(substr))) {
      throw new Error(message || `期望 "${str}" 包含 "${substr}"`);
    }
  }

  /**
   * 断言不包含字符串
   */
  static notIncludes(str, substr, message = '') {
    if (String(str).includes(String(substr))) {
      throw new Error(message || `期望 "${str}" 不包含 "${substr}"`);
    }
  }

  /**
   * 断言为undefined
   */
  static isUndefined(value, message = '') {
    if (value !== undefined) {
      throw new Error(message || `期望为 undefined，实际为 ${value}`);
    }
  }

  /**
   * 断言已定义（不为undefined）
   */
  static isDefined(value, message = '') {
    if (value === undefined) {
      throw new Error(message || '期望已定义，但实际为 undefined');
    }
  }

  /**
   * 断言不相等
   */
  static notEqual(actual, expected, message = '') {
    if (actual === expected) {
      throw new Error(message || `期望不等于 ${expected}，实际等于`);
    }
  }
}

// 导出全局变量
window.TestFramework = TestFramework;
window.Assert = Assert;
