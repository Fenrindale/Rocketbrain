'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const { ResultsView } = require('../src/results');
const { TableEditor } = require('../src/table-editor');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
const config = configPath ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : null;

test('central table double-click and Ctrl+Enter persist a cell on an owned database server',
  { skip: runtime.skip || (!config && 'Use an owned disposable MySQL or MariaDB fixture.'), timeout: 90000 }, async t => {
    const marker = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
    assert.ok(['RocketbrainDisposableOracleMysqlFixture-v1', 'RocketbrainDisposableMariaDbFixture-v1'].includes(marker.kind));
    const observer = await mysql.createConnection(config);
    const name = 'rb_direct_' + crypto.randomBytes(5).toString('hex');
    const service = new MysqlService(config);
    t.after(async () => {
      await service.dispose();
      await observer.query('DROP TABLE IF EXISTS `' + name + '`');
      await observer.end();
    });
    await observer.query('CREATE TABLE `' + name + '` (id INT PRIMARY KEY, value_text VARCHAR(100) NOT NULL) ENGINE=InnoDB');
    await observer.execute('INSERT INTO `' + name + '` VALUES (?, ?)', [1, 'original']);
    await service.openSession('direct-cell', { readOnly: true });

    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', route => {
      const file = route.request().url().split('/').at(-1);
      if (file === 'results.js' || file === 'results.css') return route.fulfill({
        contentType: file.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', file), 'utf8')
      });
      return route.abort();
    });

    let receive, pending = Promise.resolve(), editor;
    const panel = {
      visible: true,
      webview: {
        cspSource: 'https://rocketbrain.test',
        asWebviewUri: uri => 'https://rocketbrain.test/' + path.posix.basename(uri),
        onDidReceiveMessage(callback) { receive = callback; return { dispose() {} }; },
        postMessage(data) {
          pending = pending.then(() => page.evaluate(message =>
            window.dispatchEvent(new MessageEvent('message', { data: message })), data));
          return pending;
        }
      },
      onDidDispose() {}
    };
    const results = new ResultsView({
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 },
      window: { createWebviewPanel: () => panel, showErrorMessage: message => { throw Error(message); } }
    }, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {
      editAction: (id, message) => editor.handle(id, message)
    });
    editor = new TableEditor({ results,
      connection: () => ({ db: service, mysql: true, epoch: 1, label: 'Owned database' }),
      trusted: () => true, withSession: async (_id, action) => action() });
    t.after(() => editor.dispose());
    const id = await editor.open({ table: name, sessionId: 'direct-cell',
      sql: 'SELECT * FROM `' + name + '`', surface: 'table', tableKey: name });
    results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await pending;

    const cell = page.locator('#grid tbody tr').first().locator('td').nth(2);
    await cell.waitFor({ state: 'visible' });
    assert.equal(await cell.textContent(), 'original');
    assert.equal(service.getSessionState('direct-cell').readOnly, true);
    await cell.dblclick();
    const input = page.locator('#grid td .inline-cell-input');
    await input.waitFor({ state: 'visible' });
    assert.equal(service.getSessionState('direct-cell').readOnly, false);
    assert.equal(service.getSessionState('direct-cell').autocommit, true);
    await input.fill('direct-cell-commit');
    await input.press('Enter');
    await page.locator('#grid td.modified').waitFor({ state: 'visible' });
    assert.equal((await observer.query('SELECT value_text FROM `' + name + '` WHERE id=1'))[0][0].value_text, 'original');
    await cell.focus();
    await cell.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#draft-count')?.textContent === '0 staged row changes');
    assert.equal((await observer.query('SELECT value_text FROM `' + name + '` WHERE id=1'))[0][0].value_text,
      'direct-cell-commit');
    await cell.dblclick();
    await input.waitFor({ state: 'visible' });
    await input.fill('direct-inline-shortcut');
    await input.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#draft-count')?.textContent === '0 staged row changes');
    assert.equal((await observer.query('SELECT value_text FROM `' + name + '` WHERE id=1'))[0][0].value_text,
      'direct-inline-shortcut');
    await page.locator('#table-toolbar-more-toggle').click();
    await page.locator('#transaction-mode').selectOption('manual');
    await page.waitForFunction(() => document.querySelector('#transaction-mode')?.value === 'manual' &&
      !document.querySelector('#transaction-mode')?.disabled);
    assert.equal(service.getSessionState('direct-cell').autocommit, false);
    await page.locator('#table-toolbar-more-toggle').click();
    await cell.dblclick();
    await input.waitFor({ state: 'visible' });
    await input.fill('direct-manual-shortcut');
    await input.press('Control+Alt+Shift+Enter');
    await page.waitForFunction(() => document.querySelector('#draft-count')?.textContent === '0 staged row changes');
    assert.equal((await observer.query('SELECT value_text FROM `' + name + '` WHERE id=1'))[0][0].value_text,
      'direct-manual-shortcut');
    assert.deepEqual(pageErrors, []);
    const version = (await observer.query('SELECT VERSION() AS version'))[0][0].version;
    t.diagnostic('Owned server: ' + version + '; grid/inline Ctrl+Enter and inline Ctrl+Alt+Shift+Enter persisted.');
  });
