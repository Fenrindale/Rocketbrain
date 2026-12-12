'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('central table uses one action row and one filter row while keeping every table action reachable',
  { timeout: 60000, skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 570, height: 800 } });
    const errors = [], unexpected = [], actions = [], definitions = [];
    const sourceIdentity = { connection: 'owned-source-1', epoch: 4, database: 'app' };
    let currentSourceIdentity = sourceIdentity;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') await route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')
      });
      else { unexpected.push(route.request().url()); await route.abort(); }
    });
    let panel;
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 },
      workspace: { isTrusted: true },
      window: {
        showErrorMessage: message => { errors.push(message); },
        createWebviewPanel(kind, title, column) {
          let receive;
          panel = { kind, title, column, visible: true, webview: {
            cspSource: 'https://rocketbrain.test', html: '',
            asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
            onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; },
            postMessage: data => page.evaluate(value => window.dispatchEvent(new MessageEvent('message', { data: value })), data)
          }, onDidDispose() {}, receive: message => receive(message) };
          return panel;
        }
      }
    };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] },
      { editAction: async (id, message) => {
        actions.push({ id, type: message.type });
        host.editState(id, { editResponseId: message.requestId,
          ...(message.type === 'setTransactionMode' && { sessionState: { autocommit: false } }) });
      },
        openObjectDefinition: async (catalog, target, assertCurrent) => {
          assertCurrent();
          if (catalog !== currentSourceIdentity) throw Error('The table belongs to another data source.');
          definitions.push({ catalog, target });
        } });
    const query = { page: 0, pageSize: 200, sort: [], filters: [] };
    const id = host.begin('SELECT * FROM items', 'Owned database', {
      surface: 'table', table: 'items', tableKey: 'items', sessionId: 'table-session', readOnly: true,
      catalogIdentity: sourceIdentity
    });
    host.finish(id, {
      columns: ['id', 'label'], rows: [[1, 'first']], rowCount: 1, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'items', modelId: 'items-model', rowIds: ['row-one'], canEdit: true,
        columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
          { name: 'label', kind: 'text', type: 'varchar(50)', editable: true }], query }
    }, undefined, { autocommit: true });
    host.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.exposeFunction('__definitionCount', () => definitions.length);
    await page.exposeFunction('__errorCount', () => errors.length);
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
        getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    assert.match(await page.locator('body').innerText(), /first/,
      JSON.stringify({ errors, ready: host.tablePanels.get(id)?.ready, content: await page.locator('body').innerText() }));
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);

    const layout = await page.evaluate(() => {
      const rect = id => document.getElementById(id).getBoundingClientRect();
      return { toolbar: rect('result-toolbar').toJSON(), filter: rect('browse-query-bar').toJSON(),
        grid: rect('grid').toJSON() };
    });
    assert.ok(layout.toolbar.height <= 36, `Action row is ${layout.toolbar.height}px`);
    assert.ok(layout.filter.height <= 34, `Filter row is ${layout.filter.height}px`);
    assert.ok(Math.abs(layout.grid.top - layout.filter.bottom) <= 1,
      `Extra rows separate filter and grid: ${layout.grid.top - layout.filter.bottom}px`);
    await page.setViewportSize({ width: 920, height: 800 });
    const wide = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      return {
        toolbar: rect('#result-toolbar').toJSON(),
        filter: rect('#browse-query-bar').toJSON(),
        order: rect('#browse-query-bar label[for="browse-order"]').toJSON(),
        reload: rect('[data-command="reload"]').toJSON(),
        transaction: rect('#transaction-mode').toJSON(),
        ddl: rect('#table-toolbar-ddl').toJSON(),
        sql: rect('[data-command="show-result-sql"]').toJSON(),
        export: rect('[data-command="export"]').toJSON(),
        headerRow: rect('#grid thead tr').toJSON(),
        firstRow: rect('#grid tbody tr').toJSON()
      };
    });
    assert.ok(wide.reload.right < wide.transaction.left && wide.transaction.right < wide.ddl.left,
      'table actions precede Tx and DDL on a full result surface');
    assert.ok(wide.ddl.right < wide.sql.left && wide.sql.right < wide.export.left,
      'SQL and export stay in the trailing toolbar group');
    assert.ok(wide.toolbar.right - wide.export.right < 70,
      'export stays beside the right edge instead of the editing actions');
    assert.ok(wide.order.left > wide.filter.left + wide.filter.width * 0.4 &&
      wide.order.left < wide.filter.left + wide.filter.width * 0.6,
    'ORDER BY begins near the middle of the filter row');
    assert.ok(wide.headerRow.height <= 29 && wide.firstRow.height <= 29,
      'table header and rows match the compact DataGrip grid density');
    assert.equal(await page.locator('#transaction-mode-label').isVisible(), true);
    assert.equal(await page.locator('#transaction-mode').inputValue(), 'auto');
    assert.equal(await page.locator('#transaction-mode').isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Open table DDL' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Show table SQL' }).isVisible(), true);
    await page.getByRole('button', { name: 'Open table DDL' }).click();
    await page.waitForFunction(async () => (await window.__definitionCount()) === 1);
    assert.deepEqual(definitions, [{ catalog: sourceIdentity, target: { schema: 'app', name: 'items', column: undefined } }]);
    await page.getByRole('button', { name: 'Show table SQL' }).click();
    assert.equal(await page.locator('#result-sql').isVisible(), true);
    assert.equal(await page.locator('#result-sql-text').textContent(), 'SELECT * FROM items');
    assert.equal(await page.getByRole('button', { name: 'Show table SQL' }).getAttribute('aria-expanded'), 'true');
    await page.getByRole('button', { name: 'Show table SQL' }).click();
    assert.equal(await page.locator('#result-sql').isVisible(), false);
    currentSourceIdentity = { connection: 'other-source', epoch: 5, database: 'app' };
    await page.getByRole('button', { name: 'Open table DDL' }).click();
    await page.waitForFunction(async () => (await window.__errorCount()) === 1);
    assert.match(errors[0], /another data source/);
    assert.equal(definitions.length, 1, 'a changed source never opens another definition');
    await page.setViewportSize({ width: 320, height: 800 });
    const narrow = await page.evaluate(() => ({
      toolbar: document.getElementById('result-toolbar').getBoundingClientRect().toJSON(),
      filter: document.getElementById('browse-query-bar').getBoundingClientRect().toJSON(),
      more: document.getElementById('table-toolbar-more-toggle').getBoundingClientRect().toJSON(),
      tx: document.getElementById('transaction-mode').getBoundingClientRect().toJSON(),
      ddl: document.getElementById('table-toolbar-ddl').getBoundingClientRect().toJSON(),
      sql: document.querySelector('[data-command="show-result-sql"]').getBoundingClientRect().toJSON(),
      grid: document.getElementById('grid').getBoundingClientRect().toJSON()
    }));
    assert.ok(narrow.filter.height <= 34, `Narrow filter row is ${narrow.filter.height}px`);
    assert.ok(narrow.more.right <= 320 && narrow.more.left >= 0, 'Overflow remains reachable at 320px');
    for (const control of [narrow.tx, narrow.ddl, narrow.sql]) {
      assert.ok(control.left >= 0 && control.right <= narrow.more.left,
        'Tx, DDL and SQL remain visible before the overflow menu at 320px');
    }
    assert.ok(Math.abs(narrow.grid.top - narrow.filter.bottom) <= 1);
    assert.equal(await page.locator('#edit-tools').isVisible(), false);
    await page.getByRole('button', { name: 'Refresh table' }).click();
    await page.waitForFunction(() => document.getElementById('table-toolbar-more-toggle') !== null);
    assert.ok(actions.some(item => item.id === id && item.type === 'reloadTable'));

    await page.getByRole('button', { name: 'More table actions' }).click();
    assert.equal(await page.locator('#edit-tools').isVisible(), true);
    assert.equal(await page.locator('#browse-tools').isVisible(), true);
    assert.equal(await page.locator('#result-layout').isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Enable Editing' }).isVisible(), true);
    assert.equal(await page.getByRole('combobox', { name: 'WHERE history' }).isVisible(), true);
    assert.equal(await page.locator('.table-compact-views').isVisible(), false);
    assert.equal(await page.locator('#table-more-view-actions').isVisible(), true);
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-find"]').click();
    assert.equal(await page.locator('#result-find').isVisible(), true);
    await page.locator('#result-find-close').click();
    await page.getByRole('button', { name: 'More table actions' }).click();
    // The local filter starts on, as in DataGrip, so the overflow action turns it off.
    assert.equal(await page.locator('#table-toolbar-local-filter').getAttribute('aria-pressed'), 'true');
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-local-filter"]').click();
    assert.equal(await page.locator('#table-toolbar-local-filter').getAttribute('aria-pressed'), 'false');
    await page.getByRole('button', { name: 'More table actions' }).click();
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-record"]').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#result-record-panel').isVisible(), true);
    const narrowRecord = await page.locator('#result-record-panel').boundingBox();
    assert.ok(narrowRecord && narrowRecord.x >= 0 && narrowRecord.x + narrowRecord.width <= 320);
    await page.getByRole('button', { name: 'More table actions' }).click();
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-record"]').click();
    assert.equal(await page.locator('#result-record-panel').isVisible(), false);
    await page.getByRole('button', { name: 'More table actions' }).click();
    assert.equal(await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-geo"]').isDisabled(), true);
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-chart"]').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#result-chart-panel').isVisible(), true);
    const narrowChart = await page.locator('#result-chart-panel').boundingBox();
    assert.ok(narrowChart && narrowChart.x >= 0 && narrowChart.x + narrowChart.width <= 320);
    await page.getByRole('button', { name: 'More table actions' }).click();
    await page.locator('#table-more-view-actions [data-overflow-action="table-toolbar-chart"]').click();
    assert.equal(await page.locator('#result-chart-panel').isVisible(), false);
    await page.getByRole('button', { name: 'More table actions' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#table-toolbar-more').isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'More table actions' }).getAttribute('aria-expanded'), 'false');
    host.editState(id, { editError: 'Fixture conflict requires review.' });
    const status = page.getByRole('button', { name: 'Table status: Fixture conflict requires review.' });
    await status.waitFor();
    await status.click();
    assert.equal(await page.locator('#edit-status').isVisible(), true);
    assert.match(await page.locator('#edit-status').textContent(), /Fixture conflict requires review/);
    host.editState(id, { readOnly: false });
    await page.waitForFunction(() => !document.getElementById('transaction-mode').disabled);
    await page.locator('#transaction-mode').selectOption('manual');
    assert.ok(actions.some(item => item.id === id && item.type === 'setTransactionMode'));
    await page.waitForFunction(() => {
      const mode = document.getElementById('transaction-mode');
      return mode && mode.value === 'manual' && !mode.disabled;
    });
    host.finish(id, undefined, 'Connection refused: connect');
    await page.getByText('Connection refused: connect').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Open table DDL' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Open table DDL' }).isDisabled(), true);
    assert.equal(await page.locator('#transaction-mode').isVisible(), true);
    assert.equal(await page.locator('#transaction-mode').isDisabled(), true);
    await page.getByRole('button', { name: 'Show table SQL' }).click();
    assert.equal(await page.locator('#result-sql-text').textContent(), 'SELECT * FROM items');
  });
