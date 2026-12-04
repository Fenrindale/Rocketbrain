'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const { ResultsView } = require('../src/results');
const { TableEditor } = require('../src/table-editor');
const { browserRuntime } = require('./helpers/browser-runtime');

const browser = browserRuntime();
const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
const config = process.env.ROCKETBRAIN_TEST_MYSQL_JSON ? JSON.parse(process.env.ROCKETBRAIN_TEST_MYSQL_JSON)
  : configPath ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : null;

test('central table tab restores a local draft and commits through its own MySQL/MariaDB session', {
  timeout: 90000, skip: browser.skip || (!config && 'Run with an owned disposable MySQL or MariaDB fixture.')
}, async t => {
  if (configPath) {
    const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  }
  const server = await mysql.createConnection(config);
  const table = 'rb_central_' + crypto.randomBytes(5).toString('hex');
  let service, page, chrome;
  t.after(async () => {
    await service?.dispose();
    await server.query('DROP TABLE IF EXISTS `' + table + '`');
    await server.end();
    await page?.close();
    await chrome?.close();
  });
  await server.query('CREATE TABLE `' + table + '` (id INT PRIMARY KEY, title LONGTEXT NOT NULL) ENGINE=InnoDB');
  await server.query('INSERT INTO `' + table + '` VALUES (1,\'Before\')');
  service = new MysqlService(config);
  chrome = await browser.chromium.launch({ executablePath: browser.executablePath, headless: true });
  page = await chrome.newPage({ viewport: { width: 1300, height: 800 } });
  const unexpected = [], pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const name = route.request().url().split('/').at(-1);
    if (name === 'results.js' || name === 'results.css') await route.fulfill({
      contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
      body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')
    });
    else { unexpected.push(route.request().url()); await route.abort(); }
  });
  let activePanel, lastPost = Promise.resolve(), editor;
  const panels = [];
  const vscode = {
    Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    ViewColumn: { Active: 1 }, workspace: { isTrusted: true },
    window: {
      showErrorMessage: message => { throw Error(message); },
      createWebviewPanel(kind, title, column) {
        let receive, dispose;
        const panel = {
          kind, title, column, visible: true, webview: {
            cspSource: 'https://rocketbrain.test', html: '',
            asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
            onDidReceiveMessage: callback => { receive = callback; return { dispose() {} }; },
            postMessage(message) {
              lastPost = lastPost.then(() => page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), message));
              return lastPost;
            }
          },
          onDidDispose: callback => { dispose = callback; },
          reveal() { activePanel = panel; },
          dispose() { if (!panel.disposed) { panel.disposed = true; dispose?.(); } },
          receive: message => receive(message)
        };
        panels.push(panel); activePanel = panel; return panel;
      }
    }
  };
  const results = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {
    editAction: (id, message) => editor.handle(id, message), tablePanelClosed: () => {}
  });
  editor = new TableEditor({ results, connection: () => ({ db: service, mysql: true, epoch: 1, label: 'Owned database' }),
    trusted: () => true, withSession: (id, action) => action(id) });
  await page.exposeFunction('__postToHost', message => activePanel.receive(message));
  await page.evaluate(() => {
    window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
      getState: () => window.__savedState, setState: value => { window.__savedState = structuredClone(value); } });
  });
  const sql = 'SELECT * FROM `' + table + '` LIMIT 200;';
  let connectionAttempts = 0;
  const id = await editor.open({ table, sessionId: 'central-table-test', sql, surface: 'table', tableKey: table,
    onBegin: opened => results.openTablePanel(opened), connect: async () => {
      if (++connectionAttempts === 1) throw Error('Temporary connection refusal');
      await service.openSession('central-table-test', { readOnly: true });
    } });
  assert.equal(results.history.find(record => record.id === id)?.state, 'error');
  assert.equal(results.databaseOutput.snapshot().length, 0);
  assert.equal(panels[0].column.viewColumn, 1);
  await page.setContent(panels[0].webview.html, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Retry Table Load' }).click();
  await page.waitForFunction(() => document.querySelector('#message').textContent === '');
  assert.equal(results.history.find(record => record.id === id)?.state, 'done');
  assert.equal(connectionAttempts, 2);
  assert.equal(panels.length, 1);
  await page.getByText('Before', { exact: true }).waitFor();
  assert.equal(await page.locator('#database-output-tabs').isVisible(), false);
  assert.equal(await page.locator('#tabs').isVisible(), false);
  assert.equal(await page.locator('#edit-tools').isVisible(), false);
  const clickTableCommand = async command => {
    if (await page.locator('#table-toolbar-more').isHidden()) {
      await page.getByRole('button', { name: 'More table actions' }).click();
    }
    await page.locator('#' + command).click();
  };
  await page.getByRole('button', { name: 'More table actions' }).click();
  assert.equal(await page.locator('#edit-tools').isVisible(), true);

  await clickTableCommand('enable-edit');
  await page.waitForFunction(() => document.querySelector('#enable-edit').hidden);
  const cell = page.locator('td[role="button"][aria-label^="Edit row "][aria-label$="column title"]');
  await cell.first().dblclick();
  await page.locator('#grid td .inline-cell-input').fill('After');
  await page.locator('#grid td .inline-cell-input').press('Enter');
  await page.waitForFunction(() => /1 staged/.test(document.querySelector('#draft-count').textContent));
  await lastPost;
  assert.ok(results.tableRecord(table)?.localDraft?.updates.length);
  panels[0].dispose();
  await page.close();
  page = await chrome.newPage({ viewport: { width: 1300, height: 800 } });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const name = route.request().url().split('/').at(-1);
    if (name === 'results.js' || name === 'results.css') await route.fulfill({
      contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
      body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')
    });
    else { unexpected.push(route.request().url()); await route.abort(); }
  });
  await page.exposeFunction('__postToHost', message => activePanel.receive(message));
  await page.evaluate(() => {
    window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
      getState: () => window.__savedState, setState: value => { window.__savedState = structuredClone(value); } });
  });
  lastPost = Promise.resolve();
  results.openTablePanel(id);
  await page.setContent(panels[1].webview.html, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => /1 staged/.test(document.querySelector('#draft-count').textContent));
  assert.equal(results.tableRecord(table)?.hasDraft, true);
  await clickTableCommand('submit-commit');
  await page.waitForFunction(() => /committed/i.test(document.querySelector('#edit-status').textContent));
  const [rows] = await server.query('SELECT title FROM `' + table + '` WHERE id=1');
  assert.equal(rows[0].title, 'After');
  await page.locator('td[role="button"][aria-label$="column title"]').first().dblclick();
  await page.locator('#grid td .inline-cell-input').fill('Pending before close');
  await page.locator('#grid td .inline-cell-input').press('Enter');
  await lastPost;
  const beforeClose = structuredClone(results.tableRecord(table).localDraft);
  panels[1].dispose();
  results.tableRecord(table).draftRecoveryPending = true;
  await page.close();
  page = await chrome.newPage({ viewport: { width: 1300, height: 800 } });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const name = route.request().url().split('/').at(-1);
    if (name === 'results.js' || name === 'results.css') await route.fulfill({
      contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
      body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')
    });
    else { unexpected.push(route.request().url()); await route.abort(); }
  });
  await page.exposeFunction('__postToHost', message => activePanel.receive(message));
  await page.evaluate(() => {
    window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
      getState: () => window.__savedState, setState: value => { window.__savedState = structuredClone(value); } });
  });
  lastPost = Promise.resolve();
  results.openTablePanel(id);
  await page.setContent(panels[2].webview.html, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'More table actions' }).click();
  await page.getByText('Previous tab draft pending · Resume or discard to continue').waitFor();
  assert.equal(await page.locator('#submit-changes').isEnabled(), false);
  const delayed = { ...beforeClose, revision: beforeClose.revision + 1,
    updates: beforeClose.updates.map(([rowId, values]) => [rowId, { ...values, title: { kind: 'value', text: 'Recovered after close' } }]) };
  await panels[1].receive({ type: 'draftChanged', id, modelId: delayed.modelId, count: 1,
    draftRevision: delayed.revision, localDraft: delayed });
  await page.getByText('Recovered after close', { exact: true }).waitFor();
  await clickTableCommand('resume-draft');
  await page.waitForFunction(() => document.querySelector('#submit-changes').disabled === false);
  assert.equal(results.tableRecord(table).draftRecoveryPending, undefined);
  await clickTableCommand('discard');
  await lastPost;
  const retained = results.tableRecord(table);
  retained.draftRecoveryPending = true;
  retained.hasDraft = true;
  results.send();
  await page.waitForFunction(() => document.querySelector('#draft-count').textContent ===
    'Previous tab draft pending · Resume or discard to continue');
  await page.getByRole('button', { name: 'More table actions' }).click();
  assert.equal(await page.locator('#discard').isEnabled(), true);
  assert.equal(await page.locator('#resume-draft').isVisible(), false);
  await clickTableCommand('discard');
  await lastPost;
  assert.equal(retained.draftRecoveryPending, undefined);
  retained.localDraft = undefined;
  retained.localDraftUnavailable = true;
  retained.hasDraft = true;
  results.send();
  await page.waitForFunction(() => document.querySelector('#draft-count').textContent ===
    'Draft could not be restored · Discard Draft to continue');
  await page.getByRole('button', { name: 'More table actions' }).click();
  assert.equal(await page.locator('#discard').isEnabled(), true);
  assert.equal(await page.locator('#submit-changes').isEnabled(), false);
  await clickTableCommand('discard');
  await page.waitForFunction(() => document.querySelector('#draft-count').textContent === '0 staged row changes');
  assert.equal(results.tableRecord(table).hasDraft, false);
  assert.equal(results.tableRecord(table).localDraftUnavailable, undefined);
  await server.query('INSERT INTO `' + table + '` VALUES (2,\'Before\'),(3,\'Before\'),(4,\'Before\'),(5,\'Before\'),(6,\'Before\'),(7,\'Before\'),(8,\'Before\')');
  await page.getByRole('button', { name: 'Refresh table' }).click();
  await page.waitForFunction(() => document.querySelectorAll('td[role="button"][aria-label$="column title"]').length === 8);
  let rejectedOversize = false;
  for (let index = 0; index < 8; index++) {
    await page.locator('td[role="button"][aria-label$="column title"]').nth(index).dblclick();
    const inline = page.locator('#grid td .inline-cell-input');
    await inline.fill('x'.repeat(120000));
    await inline.press('Enter');
    if (await inline.count() && await inline.getAttribute('aria-invalid') === 'true') {
      assert.match(await inline.evaluate(input => input.validationMessage), /recovery limit/);
      rejectedOversize = true;
      await inline.press('Escape');
      break;
    }
    await lastPost;
  }
  assert.equal(rejectedOversize, true, 'a central tab must refuse a draft it cannot restore after closing');
  assert.equal(results.tableRecord(table).localDraftUnavailable, undefined);
  await clickTableCommand('discard');
  await lastPost;
  assert.equal(results.tableRecord(table).hasDraft, false);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(unexpected, []);
});
