'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

test('Data Editor settings declare the window scope used by the shared results view', () => {
  const properties = require('../package.json').contributes.configuration.properties;
  for (const key of ['pageSize', 'filterHistorySize', 'localFilterByDefault', 'sortViaOrderBy',
    'paginationPosition', 'inEditorPagingByDefault', 'submitChangesImmediately',
    'showQuickActionsPopupToolbar', 'customizeQuickActionsPopupToolbar',
    'quickActionRelatedRows', 'quickActionOpenUrl', 'quickActionOpenFile', 'customFont', 'fontFamily', 'fontSize', 'lineHeight',
    'alternateRowColors', 'booleanDisplay']) {
    assert.equal(properties[`rocketbrain.database.dataEditor.${key}`].scope, 'window');
  }
});

test('Data Editor settings are validated and sent to active results when Apply changes configuration', () => {
  const values = new Map([
    ['dataEditor.filterHistorySize', 2],
    ['dataEditor.localFilterByDefault', true],
    ['dataEditor.sortViaOrderBy', false],
    ['dataEditor.submitChangesImmediately', true],
    ['dataEditor.paginationPosition', 'gridBottomRight'],
    ['dataEditor.inEditorPagingByDefault', true],
    ['dataEditor.pageSize', 100],
    ['dataEditor.customFont', true],
    ['dataEditor.fontFamily', '  Cascadia Mono '],
    ['dataEditor.fontSize', 15],
    ['dataEditor.lineHeight', 1.5],
    ['dataEditor.alternateRowColors', true],
    ['dataEditor.booleanDisplay', 'checkboxes']
  ]);
  let changed;
  const messages = [];
  const vscode = { workspace: {
    getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
    onDidChangeConfiguration: listener => { changed = listener; return { dispose() {} }; }
  } };
  const view = new ResultsView(vscode, { subscriptions: [], workspaceState: { get() {} } });
  view.panelView = { webview: { postMessage: message => messages.push(message) } };
  view.send();
  assert.deepEqual(messages.at(-1).dataEditorPreferences,
    { customFont: true, fontFamily: 'Cascadia Mono', fontSize: 15, lineHeight: 1.5, alternateRowColors: true, booleanDisplay: 'checkboxes',
      pageSize: 100, filterHistorySize: 2, localFilterByDefault: true, sortViaOrderBy: false,
      submitChangesImmediately: true,
      inEditorPagingByDefault: true,
      showQuickActionsPopupToolbar: true, customizeQuickActionsPopupToolbar: true,
      quickActionRelatedRows: true, quickActionOpenUrl: true, quickActionOpenFile: true,
      paginationPosition: 'gridBottomRight', documentation: { popupFirst: true, onHover: true, fontSize: 13 } });
  values.set('dataEditor.filterHistorySize', 1000);
  values.set('dataEditor.localFilterByDefault', 'true');
  values.set('dataEditor.sortViaOrderBy', false);
  values.set('dataEditor.submitChangesImmediately', 'true');
  values.set('dataEditor.paginationPosition', 'not-a-position');
  values.set('dataEditor.inEditorPagingByDefault', 'true');
  values.set('dataEditor.pageSize', 123);
  values.set('dataEditor.customFont', 'true');
  values.set('dataEditor.fontFamily', 42);
  values.set('dataEditor.fontSize', 200);
  values.set('dataEditor.lineHeight', 0.1);
  values.set('dataEditor.alternateRowColors', 'yes');
  values.set('dataEditor.booleanDisplay', 'boxes');
  changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
  assert.deepEqual(messages.at(-1).dataEditorPreferences,
    { customFont: false, fontFamily: '', fontSize: 13, lineHeight: 1.2, alternateRowColors: false, booleanDisplay: 'text',
      pageSize: 500, filterHistorySize: 10, localFilterByDefault: true, sortViaOrderBy: false,
      submitChangesImmediately: false,
      inEditorPagingByDefault: false,
      showQuickActionsPopupToolbar: true, customizeQuickActionsPopupToolbar: true,
      quickActionRelatedRows: true, quickActionOpenUrl: true, quickActionOpenFile: true,
      paginationPosition: 'gridBottom', documentation: { popupFirst: true, onHover: true, fontSize: 13 } });
  // The choices of the Documentation tool window go out alone, so an open grid keeps its cells.
  values.set('documentationPopupFirst', false); values.set('documentationFontSize', 16);
  changed({ affectsConfiguration: key => key === 'rocketbrain.database.documentationFontSize' });
  assert.deepEqual(messages.at(-1), { type: 'documentationOptions', documentation: { popupFirst: false, onHover: true, fontSize: 16 } });
});

const runtime = browserRuntime();
test('new grids use Data Editor defaults while current grid choices survive Apply',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (asset === 'results.js' || asset === 'results.css') {
        return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
          body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
      }
      return route.abort();
    });
    const values = new Map([
      ['dataEditor.filterHistorySize', 2],
      ['dataEditor.localFilterByDefault', true],
      ['dataEditor.sortViaOrderBy', false]
    ]);
    let configurationChanged;
    let receive;
    let posted = Promise.resolve();
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: {
        isTrusted: true,
        getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
        onDidChangeConfiguration: listener => { configurationChanged = listener; return { dispose() {} }; }
      },
      window: { showErrorMessage: message => { throw Error(message); } }
    };
    const panel = { visible: true, onDidDispose() {}, webview: {
      cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
      onDidReceiveMessage: callback => { receive = callback; return { dispose() {} }; },
      postMessage(message) {
        posted = posted.then(() => page.evaluate(payload =>
          window.dispatchEvent(new MessageEvent('message', { data: payload })), message));
        return posted;
      }
    } };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [],
      workspaceState: { get() {} } });
    host.resolveWebviewView(panel);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => {
      window.__savedState = { filterBarHistory: [['fixture',
        { where: ['id=1', 'id=2', 'id=3'], order: ['id ASC', 'id DESC', 'label ASC'] }]] };
      window.acquireVsCodeApi = () => ({
        postMessage: message => window.__postToHost(message),
        getState: () => window.__savedState,
        setState: state => { window.__savedState = structuredClone(state); }
      });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    const table = name => {
      const id = host.begin(`SELECT * FROM ${name}`, 'DB', { readOnly: false });
      const query = { page: 0, pageSize: 25, sort: [], filters: [] };
      host.finish(id, { columns: ['id', 'label'], rows: [[1, 'One'], [2, 'Two']], rowCount: 2,
        browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
        edit: { table: name, modelId: `model-${id}`, rowIds: ['one', 'two'], canEdit: true,
          columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
            { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query } });
      return id;
    };
    const first = table('first_table');
    await posted;
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Table Result Local Filter' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), false);
    assert.deepEqual(await page.evaluate(() => window.__savedState.filterBarHistory[0][1]),
      { where: ['id=1', 'id=2'], order: ['id ASC', 'id DESC'] });

    await page.getByRole('button', { name: 'Table Result Local Filter' }).click();
    await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).check();
    values.set('dataEditor.filterHistorySize', 0);
    values.set('dataEditor.localFilterByDefault', false);
    values.set('dataEditor.sortViaOrderBy', false);
    configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
    await posted;
    assert.equal(await page.getByRole('button', { name: 'Table Result Local Filter' }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), true);
    assert.deepEqual(await page.evaluate(() => window.__savedState.filterBarHistory), []);

    const second = table('second_table');
    await posted;
    await page.getByRole('tab', { name: `Result ${second}`, exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Table Result Local Filter' }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), false);
    assert.deepEqual(errors, []);
  });

test('table pagination moves between all four Data Editor positions and keeps page controls active',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
    const errors = [], actions = [], values = new Map([['dataEditor.paginationPosition', 'gridBottom']]);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (!['results.js', 'results.css'].includes(asset)) return route.abort();
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    });
    let changed, panel;
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 },
      workspace: { isTrusted: true,
        getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback,
          update: async (key, value) => { values.set(key, value);
            changed({ affectsConfiguration: name => name === 'rocketbrain.database.dataEditor' }); } }),
        onDidChangeConfiguration: listener => { changed = listener; return { dispose() {} }; } },
      window: {
        showErrorMessage: message => errors.push(message),
        createWebviewPanel() {
          let receive;
          panel = { visible: true, onDidDispose() {}, receive: message => receive(message), webview: {
            cspSource: 'https://rocketbrain.test', html: '',
            asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
            onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; },
            postMessage: message => page.evaluate(payload =>
              window.dispatchEvent(new MessageEvent('message', { data: payload })), message)
          } };
          return panel;
        }
      }
    };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] },
      { editAction: async (id, message) => {
        actions.push({ id, type: message.type, query: message.query });
        host.editState(id, { editResponseId: message.requestId });
      } });
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    const id = host.begin('SELECT * FROM items', 'Owned table fixture',
      { surface: 'table', table: 'items', tableKey: 'items', sessionId: 'fixture', readOnly: true });
    host.finish(id, {
      columns: ['id', 'label'], rows: [[1, 'one']], rowCount: 1, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: true },
      edit: { table: 'items', modelId: 'items-model', rowIds: ['one'], canEdit: true,
        columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
          { name: 'label', kind: 'text', type: 'varchar(40)', editable: true }], query }
    }, undefined, { autocommit: true });
    host.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
        getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await page.locator('#browse-pagination').waitFor({ state: 'visible' });
    await page.waitForFunction(() => !document.getElementById('table-toolbar-find').disabled);
    const gridWidth = await page.evaluate(() => {
      const grid = document.getElementById('grid').getBoundingClientRect();
      const table = document.querySelector('#grid table').getBoundingClientRect();
      return { grid: grid.width, table: table.width, blank: grid.right - table.right };
    });
    assert.ok(gridWidth.table < gridWidth.grid && gridWidth.blank > 100,
      'default columns leave editor space after the last column: ' + JSON.stringify(gridWidth));
    await page.getByRole('button', { name: 'Find on Current Page' }).click();
    await page.locator('#result-find-input').fill('one');
    assert.match(await page.locator('#result-find-status').textContent(), /1 of 1 matches/);
    await page.locator('#result-find-close').click();
    // DataGrip turns the local filter on by default.
    await page.waitForFunction(() => document.getElementById('table-toolbar-local-filter').getAttribute('aria-pressed') === 'true');
    assert.equal(await page.locator('#grid .result-local-filter-icon').count(), 2);
    await page.locator('#table-toolbar-local-filter').click();
    await page.waitForFunction(() => document.getElementById('table-toolbar-local-filter').getAttribute('aria-pressed') === 'false');
    await page.locator('#grid tbody tr td[data-result-column="1"]').click();
    await page.locator('#table-toolbar-record').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#result-record-panel').isVisible(), true);
    assert.equal(await page.locator('#grid tbody tr').count(), 1, 'the grid remains beside Record');
    const recordGeometry = await page.evaluate(() => ({
      grid: document.getElementById('grid').getBoundingClientRect().toJSON(),
      panel: document.getElementById('result-record-panel').getBoundingClientRect().toJSON(),
      pager: document.getElementById('browse-pagination').getBoundingClientRect().toJSON()
    }));
    assert.ok(recordGeometry.grid.right <= recordGeometry.panel.left + 1);
    assert.ok(Math.abs((recordGeometry.pager.left + recordGeometry.pager.right) / 2 -
      (recordGeometry.grid.left + recordGeometry.grid.right) / 2) < 2);
    assert.equal(await page.locator('.docked-record-fields dd').nth(1).textContent(), 'one');
    await page.getByRole('tab', { name: 'Value' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Selected cell value' }).inputValue(), 'one');
    await page.getByRole('tab', { name: 'Aggregates' }).click();
    const aggregate = await page.locator('.docked-record-aggregates').textContent();
    assert.match(aggregate, /COLS1/);
    assert.match(aggregate, /COUNT1/);
    assert.match(aggregate, /ROWS1/);
    await page.getByRole('button', { name: 'Close Record View' }).click();
    assert.equal(await page.locator('#result-record-panel').isVisible(), false);
    await page.locator('#table-toolbar-record').click();
    await page.getByRole('tab', { name: 'Value' }).focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#result-record-panel').isVisible(), false);
    assert.equal(await page.locator('#table-toolbar-geo').isDisabled(), true);
    await page.locator('#table-toolbar-chart').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    assert.equal(await page.locator('#result-chart-panel').isVisible(), true);
    const chartGeometry = await page.evaluate(() => ({
      grid: document.getElementById('grid').getBoundingClientRect().toJSON(),
      panel: document.getElementById('result-chart-panel').getBoundingClientRect().toJSON(),
      pager: document.getElementById('browse-pagination').getBoundingClientRect().toJSON()
    }));
    assert.ok(chartGeometry.grid.bottom <= chartGeometry.panel.top + 1);
    assert.ok(chartGeometry.pager.bottom <= chartGeometry.panel.top + 1);
    await page.getByRole('button', { name: 'Close Chart' }).click();
    assert.equal(await page.locator('#result-chart-panel').isVisible(), false);
    const placement = () => page.evaluate(() => {
      const control = document.getElementById('browse-pagination');
      const rectangle = control.getBoundingClientRect();
      return { parent: control.parentElement.id || control.parentElement.tagName,
        left: rectangle.left, right: rectangle.right, top: rectangle.top, bottom: rectangle.bottom,
        toolbarTop: document.getElementById('result-toolbar').getBoundingClientRect().top,
        toolbarBottom: document.getElementById('result-toolbar').getBoundingClientRect().bottom,
        visible: getComputedStyle(control).display !== 'none' };
    });
    let position = await placement();
    assert.equal(position.parent, 'BODY');
    assert.ok(Math.abs((position.left + position.right) / 2 - 450) < 2);
    assert.ok(Math.abs(position.bottom - 639) < 2);
    assert.equal(await page.locator('#browse-tools').isVisible(), false,
      'the floating control remains visible while table actions are in More');
    await page.locator('#row-count-more').focus();
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => document.activeElement.id), 'page-size',
      'the hidden legacy page-size selector must not take keyboard focus');
    assert.equal(await page.locator('#page-size').getAttribute('tabindex'), '-1');
    await page.locator('#page-next').click();
    await page.waitForTimeout(20);
    assert.deepEqual(actions[0], { id, type: 'browseTable', query: { ...query, page: 1 } });
    await page.locator('#page-size').selectOption('50');
    await page.waitForTimeout(20);
    assert.deepEqual(actions[1], { id, type: 'browseTable', query: { ...query, pageSize: 50 } });
    assert.equal(await page.locator('#row-count-button').textContent(), '1-1 ∨');
    assert.equal(await page.locator('#row-count-total').textContent(), 'of 2+');
    await page.locator('#row-count-button').click();
    assert.equal(await page.locator('#row-count-menu').isVisible(), true);
    const menuPosition = await page.evaluate(() => ({
      menu: document.getElementById('row-count-menu').getBoundingClientRect().toJSON(),
      button: document.getElementById('row-count-button').getBoundingClientRect().toJSON()
    }));
    assert.ok(menuPosition.menu.bottom <= menuPosition.button.top,
      'the page-size menu opens above the row-count button');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.pageSize), '10');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'row-count-exact');
    await page.locator('#row-count-exact').click();
    await page.waitForTimeout(20);
    assert.equal(actions[2].type, 'countTableRows');
    host.editState(id, { countedRows: '61', countedRowsModelId: 'items-model' });
    await page.waitForFunction(() => document.getElementById('row-count-total').textContent === 'of 61');
    await page.locator('#row-count-total').click();
    await page.waitForTimeout(20);
    assert.equal(actions[3].type, 'countTableRows', 'the total itself recounts directly');
    await page.locator('#row-count-button').click();
    assert.equal(await page.locator('#row-count-menu [data-page-size="500"]').textContent(), '500 Default');
    await page.locator('#row-count-menu [data-page-size="1000"]').click();
    await page.waitForTimeout(20);
    assert.deepEqual(actions[4], { id, type: 'browseTable', query: { ...query, pageSize: 1000 } });
    await page.locator('#page-last').click();
    await page.waitForTimeout(20);
    assert.equal(actions[5].type, 'lastTablePage');
    await page.locator('#row-count-button').click();
    await page.keyboard.press('a');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'row-count-all');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(20);
    assert.equal(actions[6].type, 'allTableRows');
    await page.locator('#row-count-button').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#row-count-menu').isVisible(), false);
    assert.equal(await page.locator('#row-count-button').getAttribute('aria-expanded'), 'false');
    await page.locator('#row-count-button').click();
    await page.locator('#row-count-custom').click();
    assert.equal(await page.getByRole('dialog', { name: 'Change Page Size' }).isVisible(), true);
    assert.equal(await page.locator('#row-count-custom-limited').isChecked(), true);
    await page.locator('#row-count-custom-limited').uncheck();
    assert.equal(await page.locator('#row-count-custom-size').isDisabled(), true);
    await page.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await page.locator('#row-count-custom-dialog').isVisible(), false);
    const existing = host.history.find(record => record.id === id).result;
    const allQuery = { ...query, pageSize: 1250, all: true };
    host.finish(id, { ...existing,
      rows: Array.from({ length: 1250 }, (_, index) => [index + 1, `row${index + 1}`]),
      rowCount: 1250,
      browse: { ...allQuery, pageable: true, hasPrevious: false, hasNext: false },
      edit: { ...existing.edit, modelId: 'all-model', query: allQuery,
        rowIds: Array.from({ length: 1250 }, (_, index) => `all-${index + 1}`) }
    }, undefined, { autocommit: true });
    await page.waitForFunction(() => document.getElementById('row-count-button').textContent === '1,250 rows ∨');
    assert.equal(await page.locator('#page-next').isVisible(), false);
    assert.equal(await page.locator('#row-count-more').isVisible(), true);
    await page.locator('#row-count-button').click();
    assert.equal(await page.locator('#row-count-all').getAttribute('aria-checked'), 'true');
    await page.locator('#row-count-custom').click();
    assert.equal(await page.locator('#row-count-custom-limited').isChecked(), false);
    assert.equal(await page.locator('#row-count-custom-size').inputValue(), '500');
    assert.equal(await page.locator('#row-count-custom-size').isDisabled(), true);
    await page.locator('#row-count-custom-limited').check();
    await page.locator('#row-count-custom-size').fill('120');
    await page.getByRole('button', { name: 'OK' }).click();
    await page.waitForTimeout(20);
    assert.deepEqual(actions[7], { id, type: 'browseTable', query: { ...query, pageSize: 120 } });
    await page.locator('#row-count-more').click();
    const positionChoices = () => page.locator('#row-count-position-menu button:not([hidden])').allTextContents();
    assert.deepEqual(await positionChoices(), ['Move This Paging To Left',
      'Move This Paging To Right', 'Move This Paging To Editor Toolbar']);
    await page.getByRole('menuitem', { name: 'Move This Paging To Left' }).click();
    await page.waitForFunction(() => document.body.dataset.paginationPosition === 'gridBottomLeft');
    assert.equal(values.get('dataEditor.paginationPosition'), 'gridBottomLeft');
    await page.locator('#row-count-more').click();
    assert.deepEqual(await positionChoices(), ['Move This Paging To Right',
      'Move This Paging To Center', 'Move This Paging To Editor Toolbar']);
    const leftMenu = await page.locator('#row-count-position-menu').boundingBox();
    assert.ok(leftMenu && leftMenu.x >= 0 && leftMenu.x + leftMenu.width <= 900,
      'the left paging menu stays inside the editor: ' + JSON.stringify(leftMenu));
    await page.getByRole('menuitem', { name: 'Move This Paging To Center' }).click();
    await page.waitForFunction(() => document.body.dataset.paginationPosition === 'gridBottom');
    assert.equal(values.get('dataEditor.paginationPosition'), 'gridBottom');
    for (const [setting, edge] of [['gridBottomLeft', 'left'], ['gridBottomRight', 'right']]) {
      values.set('dataEditor.paginationPosition', setting);
      changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
      await page.waitForFunction(value => document.body.dataset.paginationPosition === value, setting);
      position = await placement();
      assert.equal(position.parent, 'BODY');
      assert.ok(Math.abs((edge === 'left' ? position.left : 900 - position.right) - 8) < 2);
      assert.equal(position.visible, true);
    }
    values.set('dataEditor.paginationPosition', 'toolbar');
    changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
    await page.waitForFunction(() => document.body.dataset.paginationPosition === 'toolbar');
    position = await placement();
    assert.equal(position.parent, 'table-compact-actions');
    assert.ok(position.top >= position.toolbarTop && position.bottom <= position.toolbarBottom + 1);
    await page.locator('#row-count-more').click();
    assert.equal(await page.locator('#row-count-position-menu').isVisible(), true);
    const toolbarMenu = await page.locator('#row-count-position-menu').boundingBox();
    assert.ok(toolbarMenu && toolbarMenu.x >= 0 && toolbarMenu.y >= 0 &&
      toolbarMenu.x + toolbarMenu.width <= 900, 'the toolbar paging menu remains on screen: ' + JSON.stringify(toolbarMenu));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#row-count-position-menu').isVisible(), false);
    assert.deepEqual(errors, []);
  });

test('in-editor query results apply the paging default only to new grids and move the captured-row control',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (!['results.js', 'results.css'].includes(asset)) return route.abort();
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    });
    const values = new Map([
      ['dataEditor.inEditorPagingByDefault', false],
      ['dataEditor.paginationPosition', 'gridBottom']
    ]);
    const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: { getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }) } };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] });
    const panel = { webview: { cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}` } };
    host.buildWebview(panel, 'inline');
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage() {}, getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    const rows = Array.from({ length: 205 }, (_, index) => [index + 1]);
    const record = id => ({ id, sql: 'SELECT id FROM items', source: 'Query fixture', state: 'done',
      readOnly: true, result: { columns: ['id'], rows, rowCount: rows.length, durationMs: 1,
        state: { autocommit: true } } });
    const send = async (records, selected) => page.evaluate(payload =>
      window.dispatchEvent(new MessageEvent('message', { data: payload })),
      { type: 'results', history: records, selectedResultId: selected,
        visibleResultIds: records.map(item => item.id), dataEditorPreferences: host.dataEditorPreferences() });
    const visibleRows = () => page.locator('#grid tbody tr:visible').count();
    await send([record(1)], 1);
    assert.equal(await page.locator('#query-page-toggle').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#browse-pagination').isVisible(), false);
    assert.equal(await visibleRows(), 205);

    values.set('dataEditor.inEditorPagingByDefault', true);
    await send([record(1), record(2)], 1);
    assert.equal(await page.locator('#query-page-toggle').getAttribute('aria-pressed'), 'false',
      'changing the default keeps an already opened result unchanged');
    await send([record(1), record(2)], 2);
    assert.equal(await page.locator('#query-page-toggle').getAttribute('aria-pressed'), 'true');
    assert.equal(await visibleRows(), 200);
    assert.match(await page.locator('#page-label').innerText(), /Page 1 of 2 · 205 captured rows/);
    await page.locator('#page-next').click();
    assert.equal(await visibleRows(), 5);
    assert.equal(await page.locator('#grid tbody tr:visible').first().locator('td.row-number').innerText(), '201');
    await page.locator('#grid tbody tr:visible').first().locator('td[data-result-cell]').press('Control+G');
    await page.locator('#result-row-choice').fill('1');
    await page.locator('#result-row-form button[type="submit"]').click();
    assert.match(await page.locator('#page-label').innerText(), /Page 1 of 2/);
    assert.equal(await page.locator('#grid tbody tr:visible').first().locator('td.row-number').innerText(), '1');
    await page.locator('#page-size').selectOption('100');
    assert.equal(await visibleRows(), 100);
    assert.match(await page.locator('#page-label').innerText(), /Page 1 of 3/);
    for (const [setting, edge] of [['gridBottomLeft', 'left'], ['gridBottomRight', 'right']]) {
      values.set('dataEditor.paginationPosition', setting);
      await send([record(1), record(2)], 2);
      const bounds = await page.locator('#browse-pagination').boundingBox();
      assert.ok(Math.abs((edge === 'left' ? bounds.x : 900 - bounds.x - bounds.width) - 8) < 2);
      assert.equal(await visibleRows(), 100);
    }
    values.set('dataEditor.paginationPosition', 'toolbar');
    await send([record(1), record(2)], 2);
    assert.equal(await page.locator('#browse-pagination').evaluate(element => element.parentElement.id), 'result-toolbar');
    assert.equal(await page.locator('#browse-pagination').isVisible(), true);
    await page.locator('#query-page-toggle').click();
    assert.equal(await page.locator('#browse-pagination').isVisible(), false);
    assert.equal(await visibleRows(), 205);
    assert.deepEqual(errors, []);
  });
