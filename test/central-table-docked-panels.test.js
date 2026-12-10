'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('central table docks Record and Chart around the current grid and retains guarded edits',
  { skip: runtime.skip, timeout: 60000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
    page.setDefaultTimeout(5000);
    const errors = [], actions = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (!['results.js', 'results.css'].includes(asset)) return route.abort();
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    });
    let panel;
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 },
      workspace: { isTrusted: true, getConfiguration: () => ({ get: (_, fallback) => fallback }),
        onDidChangeConfiguration: () => ({ dispose() {} }) },
      window: { showErrorMessage: message => errors.push(message), createWebviewPanel() {
        let receive;
        panel = { visible: true, onDidDispose() {}, receive: message => receive(message), webview: {
          cspSource: 'https://rocketbrain.test', html: '',
          asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
          onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; },
          postMessage: message => page.evaluate(payload =>
            window.dispatchEvent(new MessageEvent('message', { data: payload })), message)
        } };
        return panel;
      } }
    };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] },
      { editAction: async (id, message) => {
        actions.push({ id, type: message.type });
        host.editState(id, { editResponseId: message.requestId });
      } });
    const rows = Array.from({ length: 120 }, (_, index) => [index + 1, `row${index + 1}`, index % 5]);
    const query = { page: 0, pageSize: 120, sort: [], filters: [] };
    const id = host.begin('SELECT * FROM rb_page_probe', 'Maria page fixture',
      { surface: 'table', table: 'rb_page_probe', tableKey: 'rb_page_probe', sessionId: 'fixture', readOnly: false });
    host.finish(id, { columns: ['id', 'label', 'group_id'], rows, rowCount: 120, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: true },
      edit: { table: 'rb_page_probe', modelId: 'maria-page', canEdit: true,
        rowIds: rows.map((_, index) => `row-${index + 1}`), query,
        columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true, editable: false },
          { name: 'label', kind: 'text', type: 'varchar(40)', editable: true },
          { name: 'group_id', kind: 'integer', type: 'int', editable: true }] }
    }, undefined, { autocommit: true });
    host.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
        getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await page.locator('#grid tbody tr').first().waitFor();
    const pagerBefore = await page.locator('#browse-pagination').boundingBox();

    await page.getByRole('button', { name: 'Local Filter id' }).click();
    await page.getByRole('checkbox', { name: 'Include 1', exact: true }).check();
    await page.locator('#result-local-filter-popup').press('Escape');
    assert.equal(await page.locator('#grid tbody tr:visible').count(), 1);
    assert.equal(actions.some(action => action.type === 'browseTable'), false,
      'the loaded-row filter does not request a server page');

    await page.locator('#grid tbody tr:visible td[data-result-column="1"]').click();
    await page.locator('#table-toolbar-record').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#grid tbody tr:visible').count(), 1);
    assert.equal(await page.locator('#result-record-panel').isVisible(), true);
    const recordBounds = await page.evaluate(() => ({
      grid: document.getElementById('grid').getBoundingClientRect().toJSON(),
      panel: document.getElementById('result-record-panel').getBoundingClientRect().toJSON(),
      pager: document.getElementById('browse-pagination').getBoundingClientRect().toJSON()
    }));
    assert.ok(recordBounds.grid.right <= recordBounds.panel.left + 1);
    assert.ok(recordBounds.panel.right <= 900);
    assert.ok(Math.abs((recordBounds.pager.left + recordBounds.pager.right) / 2 -
      (recordBounds.grid.left + recordBounds.grid.right) / 2) < 2);
    assert.deepEqual(await page.locator('.docked-record-fields dd').allTextContents(), ['1', 'row1', '0']);
    await page.getByRole('button', { name: 'Record panel settings' }).click();
    await page.getByRole('checkbox', { name: 'Show column types' }).check();
    assert.match(await page.locator('.docked-record-fields dt').nth(1).textContent(), /label · varchar/);
    await page.getByRole('tab', { name: 'Value' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Selected cell value' }).inputValue(), 'row1');
    await page.getByRole('tab', { name: 'Aggregates' }).click();
    const aggregates = await page.locator('.docked-record-aggregates').textContent();
    for (const expected of ['ROWS1', 'COUNT1', 'COLS1', 'COUNT_NUMS0', 'SUM0'])
      assert.ok(aggregates.includes(expected), `selected label aggregate includes ${expected}`);
    await page.getByRole('tab', { name: 'Value' }).click();
    await page.locator('#table-toolbar-local-filter').click();
    await page.locator('#grid tbody tr').nth(1).locator('td[data-result-column="1"]').click();
    assert.equal(await page.getByRole('textbox', { name: 'Selected cell value' }).inputValue(), 'row2',
      'Value follows grid selection without replacing the grid');
    await page.locator('#grid tbody tr').first().locator('td[data-result-column="1"]').click();
    await page.locator('#grid tbody tr').nth(1).locator('td[data-result-column="2"]').click({ modifiers: ['Shift'] });
    await page.getByRole('tab', { name: 'Aggregates' }).click();
    const rangeAggregates = await page.locator('.docked-record-aggregates').textContent();
    for (const expected of ['ROWS2', 'COLS2', 'COUNT4', 'COUNT_NUMS2', 'SUM1'])
      assert.ok(rangeAggregates.includes(expected), `selected range aggregate includes ${expected}`);
    await page.locator('#grid tbody tr').nth(1).locator('td[data-result-column="1"]').click();
    await page.getByRole('tab', { name: 'Record' }).click();
    await page.locator('#result-record-panel').getByRole('button', { name: 'Edit row row-2 column label' }).press('Enter');
    await page.locator('#cell-value').fill('edited row2');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.equal(await page.locator('#result-record-panel dd.modified').nth(0).textContent(), 'edited row2');
    assert.equal(await page.locator('#grid tbody tr').nth(1).locator('td[data-result-column="1"]').textContent(), 'edited row2');
    await page.getByRole('button', { name: 'Close Record View' }).click();
    assert.equal(await page.locator('#result-record-panel').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'table-toolbar-record');
    // Ctrl+Shift+Enter (Show Record View) opens the Record tab beside the grid and focuses the cell's field.
    await page.locator('#grid tbody tr').nth(1).locator('td[data-result-column="1"]').click();
    await page.keyboard.press('Control+Shift+Enter');
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#result-record-panel').isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Edit row row-2 column label');
    await page.getByRole('button', { name: 'Close Record View' }).click();
    await page.getByRole('button', { name: 'More table actions' }).click();
    await page.locator('#discard').click();
    await page.locator('#table-toolbar-local-filter').click();
    assert.equal(await page.locator('#grid tbody tr:visible').count(), 1);

    await page.locator('#table-toolbar-chart').click();
    await page.waitForFunction(() => /120 captured rows.*120 plotted categories/.test(
      document.getElementById('chart-status').textContent));
    assert.equal(await page.locator('#grid tbody tr:visible').count(), 1,
      'the one-row local filter remains visual while Chart analyzes 120 captured rows');
    assert.equal(await page.locator('#chart-panel-body .chart-data tbody tr').count(), 120);
    assert.equal(await page.locator('#chart-shape').inputValue(), 'line');
    assert.equal(await page.locator('#chart-operation').inputValue(), 'values');
    assert.equal(await page.locator('#chart-category').inputValue(), '0');
    assert.equal(await page.locator('#chart-measure').inputValue(), '2');
    assert.equal(await page.locator('#chart-panel-body .result-chart-canvas').evaluate(canvas =>
      canvas.width > 0 && canvas.height > 0 &&
      canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0)), true,
    'the docked chart paints its 120 captured points');
    const chartBounds = await page.evaluate(() => ({
      grid: document.getElementById('grid').getBoundingClientRect().toJSON(),
      panel: document.getElementById('result-chart-panel').getBoundingClientRect().toJSON(),
      pager: document.getElementById('browse-pagination').getBoundingClientRect().toJSON()
    }));
    assert.ok(chartBounds.grid.bottom <= chartBounds.panel.top + 1);
    assert.ok(chartBounds.pager.bottom <= chartBounds.panel.top + 1);
    await page.getByRole('button', { name: 'Chart settings' }).click();
    assert.equal(await page.locator('#chart-tools').isVisible(), true);
    await page.getByRole('button', { name: 'Close Chart' }).click();
    assert.equal(await page.locator('#result-chart-panel').isVisible(), false);
    const pagerAfter = await page.locator('#browse-pagination').boundingBox();
    assert.ok(Math.abs(pagerBefore.y - pagerAfter.y) < 2, 'closing restores the original pager height');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'table-toolbar-chart');
    assert.deepEqual(errors, []);
  });
