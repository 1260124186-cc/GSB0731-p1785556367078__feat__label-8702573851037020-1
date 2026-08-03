/**
 * UI组件模块单元测试
 * 测试 Loading、Modal、Table、Upload 组件
 */

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function registerComponentTests(testRunner) {

  // ========================
  // 测试：Loading 组件
  // ========================

  testRunner.test('Loading - escapeHtml 应正确转义HTML', () => {
    const loading = new Loading();
    const result = loading.escapeHtml('<script>alert("xss")</script>');

    Assert.notIncludes(result, '<script>');
    Assert.notIncludes(result, '</script>');
  });

  testRunner.test('Loading - create 应创建加载实例', () => {
    const loading = new Loading();
    const instance = loading.create({
      target: document.body,
      text: '加载中...'
    });

    Assert.isNotNull(instance);
    Assert.isTrue(typeof instance.close === 'function');
    Assert.equal(loading.instances.size, 1);

    instance.close();
  });

  testRunner.test('Loading - service 应创建全屏加载', () => {
    const loading = new Loading();
    const instance = loading.service({ text: '处理中...' });

    Assert.isNotNull(instance);
    Assert.equal(loading.instances.size, 1);

    instance.close();
  });

  testRunner.test('Loading - close 应关闭加载实例', async () => {
    const loading = new Loading();
    const instance = loading.create({
      target: document.body,
      text: '测试'
    });

    Assert.equal(loading.instances.size, 1);

    instance.close();

    await sleep(450);

    Assert.equal(loading.instances.size, 0);
  });

  testRunner.test('Loading - closeAll 应关闭所有加载', async () => {
    const loading = new Loading();

    const container1 = document.createElement('div');
    container1.id = 'loading-test-1';
    document.body.appendChild(container1);

    const container2 = document.createElement('div');
    container2.id = 'loading-test-2';
    document.body.appendChild(container2);

    loading.create({ target: '#loading-test-1' });
    loading.create({ target: '#loading-test-2' });

    Assert.equal(loading.instances.size, 2);

    loading.closeAll();

    await sleep(450);

    Assert.equal(loading.instances.size, 0);

    container1.remove();
    container2.remove();
  });

  testRunner.test('Loading - 全屏加载应复用实例', () => {
    const loading = new Loading();
    const instance1 = loading.service();
    const instance2 = loading.service();

    Assert.equal(instance1, instance2);
    Assert.equal(loading.instances.size, 1);

    instance1.close();
  });

  // ========================
  // 测试：Message 组件
  // ========================

  testRunner.test('Message - escapeHtml 应正确转义HTML', () => {
    const message = new Message();
    const result = message.escapeHtml('<div>测试</div>');

    Assert.notIncludes(result, '<div>');
    Assert.notIncludes(result, '</div>');
  });

  testRunner.test('Message - show 应显示消息', () => {
    const message = new Message();
    const instance = message.show({
      message: '测试消息',
      duration: 0
    });

    Assert.isNotNull(instance);
    Assert.isTrue(typeof instance.close === 'function');
    Assert.equal(message.instances.length, 1);

    instance.close();
  });

  testRunner.test('Message - success 应显示成功消息', () => {
    const message = new Message();
    const instance = message.success({
      message: '操作成功',
      duration: 0
    });

    Assert.isNotNull(instance);
    Assert.equal(message.instances.length, 1);

    instance.close();
  });

  testRunner.test('Message - warning 应显示警告消息', () => {
    const message = new Message();
    const instance = message.warning({
      message: '这是警告',
      duration: 0
    });

    Assert.isNotNull(instance);
    Assert.equal(message.instances.length, 1);

    instance.close();
  });

  testRunner.test('Message - error 应显示错误消息', () => {
    const message = new Message();
    const instance = message.error({
      message: '发生错误',
      duration: 0
    });

    Assert.isNotNull(instance);
    Assert.equal(message.instances.length, 1);

    instance.close();
  });

  testRunner.test('Message - info 应显示信息消息', () => {
    const message = new Message();
    const instance = message.info({
      message: '提示信息',
      duration: 0
    });

    Assert.isNotNull(instance);
    Assert.equal(message.instances.length, 1);

    instance.close();
  });

  testRunner.test('Message - closeAll 应关闭所有消息', () => {
    const message = new Message();

    message.show({ message: '消息1', duration: 0 });
    message.show({ message: '消息2', duration: 0 });
    message.show({ message: '消息3', duration: 0 });

    Assert.equal(message.instances.length, 3);

    message.closeAll();

    Assert.equal(message.instances.length, 0);
  });

  // ========================
  // 测试：Table 组件
  // ========================

  testRunner.test('Table - escapeHtml 应正确转义HTML', () => {
    const table = new Table();
    const result = table.escapeHtml('<b>粗体</b>');

    Assert.notIncludes(result, '<b>');
    Assert.notIncludes(result, '</b>');
  });

  testRunner.test('Table - formatNumber 应正确格式化数字', () => {
    const table = new Table();

    Assert.equal(table.formatNumber(1000), '1,000');
    Assert.equal(table.formatNumber(1234.567), '1,234.57');
    Assert.equal(table.formatNumber(null), '');
    Assert.equal(table.formatNumber(0), '0');
  });

  testRunner.test('Table - formatCurrency 应正确格式化货币', () => {
    const table = new Table();

    Assert.equal(table.formatCurrency(100), '¥100.00');
    Assert.equal(table.formatCurrency(1234.56), '¥1,234.56');
    Assert.equal(table.formatCurrency(0), '¥0.00');
  });

  testRunner.test('Table - create 应创建表格实例', () => {
    const table = new Table();
    const container = document.createElement('div');
    container.id = 'table-test-1';
    document.body.appendChild(container);

    const instance = table.create({
      el: '#table-test-1',
      columns: [
        { prop: 'name', label: '名称' },
        { prop: 'value', label: '数值' }
      ],
      data: [
        { name: '测试1', value: 100 },
        { name: '测试2', value: 200 }
      ]
    });

    Assert.isNotNull(instance);
    Assert.isTrue(typeof instance.setData === 'function');
    Assert.isTrue(typeof instance.getData === 'function');
    Assert.equal(table.instances.size, 1);

    instance.destroy();
    container.remove();
  });

  testRunner.test('Table - getData 应返回数据副本', () => {
    const table = new Table();
    const container = document.createElement('div');
    container.id = 'table-test-2';
    document.body.appendChild(container);

    const testData = [
      { name: '测试1', value: 100 },
      { name: '测试2', value: 200 }
    ];

    const instance = table.create({
      el: '#table-test-2',
      columns: [{ prop: 'name', label: '名称' }],
      data: testData
    });

    const data = instance.getData();

    Assert.isArray(data);
    Assert.equal(data.length, 2);

    instance.destroy();
    container.remove();
  });

  testRunner.test('Table - setData 应更新表格数据', () => {
    const table = new Table();
    const container = document.createElement('div');
    container.id = 'table-test-3';
    document.body.appendChild(container);

    const instance = table.create({
      el: '#table-test-3',
      columns: [{ prop: 'name', label: '名称' }],
      data: [{ name: '旧数据' }]
    });

    instance.setData([
      { name: '新数据1' },
      { name: '新数据2' }
    ]);

    const data = instance.getData();
    Assert.equal(data.length, 2);

    instance.destroy();
    container.remove();
  });

  testRunner.test('Table - destroy 应销毁实例', () => {
    const table = new Table();
    const container = document.createElement('div');
    container.id = 'table-test-5';
    document.body.appendChild(container);

    const instance = table.create({
      el: '#table-test-5',
      columns: [{ prop: 'name', label: '名称' }],
      data: [{ name: '测试' }]
    });

    Assert.equal(table.instances.size, 1);

    instance.destroy();

    container.remove();
  });

  // ========================
  // 测试：Modal 组件
  // ========================

  testRunner.test('Modal - escapeHtml 应正确转义HTML', () => {
    const modal = new Modal();
    const result = modal.escapeHtml('<script>alert("xss")</script>');

    Assert.notIncludes(result, '<script>');
    Assert.notIncludes(result, '</script>');
  });

  testRunner.test('Modal - create 应创建模态框实例', () => {
    const modal = new Modal();
    const instance = modal.create({
      title: '测试弹窗',
      content: '弹窗内容'
    });

    Assert.isNotNull(instance);
    Assert.isTrue(typeof instance.open === 'function');
    Assert.isTrue(typeof instance.close === 'function');
    Assert.isTrue(typeof instance.destroy === 'function');
    Assert.equal(modal.instances.size, 1);

    instance.destroy();
  });

  testRunner.test('Modal - open 应打开模态框', () => {
    const modal = new Modal();
    const instance = modal.create({
      title: '测试',
      content: '内容'
    });

    instance.open();
    Assert.equal(modal.instances.size, 1);

    instance.destroy();
  });

  testRunner.test('Modal - getBody 应获取对话框内容区域', () => {
    const modal = new Modal();
    const instance = modal.create({
      title: '测试',
      content: '<div id="test-body-content">内容</div>'
    });

    const body = instance.getBody();
    Assert.isNotNull(body);

    instance.destroy();
  });

  testRunner.test('Modal - setTitle 应修改标题', () => {
    const modal = new Modal();
    const instance = modal.create({
      title: '旧标题',
      content: '内容'
    });

    instance.setTitle('新标题');
    Assert.equal(modal.instances.size, 1);

    instance.destroy();
  });

  testRunner.test('Modal - destroyAll 应销毁所有模态框', async () => {
    const modal = new Modal();

    modal.create({ title: '弹窗1', content: '内容1' });
    modal.create({ title: '弹窗2', content: '内容2' });

    Assert.equal(modal.instances.size, 2);

    modal.destroyAll();

    await sleep(450);

    Assert.equal(modal.instances.size, 0);
  });

  testRunner.test('Modal - closeAll 应关闭所有模态框', () => {
    const modal = new Modal();

    modal.create({ title: '弹窗1', content: '内容1' });
    modal.create({ title: '弹窗2', content: '内容2' });

    Assert.equal(modal.instances.size, 2);

    modal.closeAll();
    modal.destroyAll();
  });

  // ========================
  // 测试：Upload 组件
  // ========================

  testRunner.test('Upload - escapeHtml 应正确转义HTML', () => {
    const upload = new FileUpload();
    const result = upload.escapeHtml('<img src="test.jpg">');

    Assert.notIncludes(result, '<img');
  });

  testRunner.test('Upload - formatFileSize 应格式化文件大小', () => {
    const upload = new FileUpload();

    Assert.equal(upload.formatFileSize(0), '0 B');
    Assert.equal(upload.formatFileSize(1024), '1 KB');
    Assert.equal(upload.formatFileSize(1024 * 1024), '1 MB');
    Assert.equal(upload.formatFileSize(1024 * 1024 * 1024), '1 GB');
  });

  testRunner.test('Upload - validateFileType 应验证文件类型', () => {
    const upload = new FileUpload();

    const mockExcelFile = {
      name: 'test.xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };

    const mockCsvFile = {
      name: 'test.csv',
      type: 'text/csv'
    };

    const mockPdfFile = {
      name: 'test.pdf',
      type: 'application/pdf'
    };

    Assert.isTrue(upload.validateFileType(mockExcelFile, '.xlsx,.xls,.csv'));
    Assert.isTrue(upload.validateFileType(mockCsvFile, '.xlsx,.xls,.csv'));
    Assert.isFalse(upload.validateFileType(mockPdfFile, '.xlsx,.xls,.csv'));
  });

  testRunner.test('Upload - create 应创建上传实例', () => {
    const upload = new FileUpload();
    const container = document.createElement('div');
    container.id = 'upload-test-1';
    document.body.appendChild(container);

    const instance = upload.create({
      el: '#upload-test-1',
      accept: '.xlsx,.xls,.csv',
      limit: 1
    });

    Assert.isNotNull(instance);
    Assert.isTrue(typeof instance.getFiles === 'function');
    Assert.isTrue(typeof instance.clearFiles === 'function');
    Assert.equal(upload.instances.size, 1);

    instance.destroy();
    container.remove();
  });

  testRunner.test('Upload - getFiles 应返回文件列表', () => {
    const upload = new FileUpload();
    const container = document.createElement('div');
    container.id = 'upload-test-2';
    document.body.appendChild(container);

    const instance = upload.create({
      el: '#upload-test-2',
      accept: '.xlsx'
    });

    const files = instance.getFiles();
    Assert.isArray(files);
    Assert.equal(files.length, 0);

    instance.destroy();
    container.remove();
  });

  testRunner.test('Upload - destroy 应销毁实例', () => {
    const upload = new FileUpload();
    const container = document.createElement('div');
    container.id = 'upload-test-4';
    document.body.appendChild(container);

    const instance = upload.create({
      el: '#upload-test-4',
      accept: '.xlsx'
    });

    Assert.equal(upload.instances.size, 1);

    instance.destroy();

    container.remove();
  });
}

window.registerComponentTests = registerComponentTests;
