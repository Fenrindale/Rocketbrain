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
    'prefetchSize', 'maxBytesPerValue', 'showFirstRows', 'previewRows', 'detectBinaryText', 'detectBinaryUuid', 'immediateCompletion', 'timeZone', 'sortByPrimaryKey', 'primaryKeyOrder',
    'addColumnsToSorting', 'editJoins', 'joinDmlPreview', 'openHttpsLinks', 'openHttpLinks', 'openFileLinks', 'assumeHttp',
    'alternateRowColors', 'booleanDisplay', 'transposeTables', 'decimalSeparator', 'groupingSeparatorEnabled', 'groupingSeparator', 'infinity', 'nan',
    'numberPatternEnabled', 'numberPattern', ...['dateTimePattern', 'dateTimeZonePattern', 'timePattern', 'timeZonePattern', 'datePattern'].flatMap(name => [name + 'Enabled', name])]) {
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
    ['dataEditor.booleanDisplay', 'checkboxes'],
    ['dataEditor.transposeTables', 'oneRow'],
    ['dataEditor.decimalSeparator', ',']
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
      transposeTables: 'oneRow', formats: { number: { least: 1, size: 3, shift: 0, positive: ['', ''], negative: ['-', ''], group: '', decimal: ',', infinity: 'Infinity', nan: 'NaN' } },
      pageSize: 100, filterHistorySize: 2, localFilterByDefault: true, sortViaOrderBy: false,
      submitChangesImmediately: true, joinDmlPreview: true, immediateCompletion: true, addColumnsByClick: false, detectBinary: { text: true, uuid: true }, links: { https: false, http: false, file: false, assumeHttp: false },
      inEditorPagingByDefault: true,
      showQuickActionsPopupToolbar: true, customizeQuickActionsPopupToolbar: true,
      quickActionRelatedRows: true, quickActionOpenUrl: true, quickActionOpenFile: true,
      paginationPosition: 'gridBottomRight', documentation: { popupFirst: true, onHover: true, fontSize: 13 },
      csvFormats: [['csv', 'CSV'], ['tsv', 'TSV'], ['pipe', 'Pipe-separated'], ['semicolon', 'Semicolon-separated']] });
  values.set('dataEditor.filterHistorySize', 1000);
  values.set('dataEditor.localFilterByDefault', 'true');
  values.set('dataEditor.sortViaOrderBy', false);
  values.set('dataEditor.submitChangesImmediately', 'true');
  values.set('dataEditor.paginationPosition', 'not-a-position');
  values.set('dataEditor.inEditorPagingByDefault', 'true');
  values.set('dataEditor.pageSize', -1);
  values.set('dataEditor.customFont', 'true');
  values.set('dataEditor.fontFamily', 42);
  values.set('dataEditor.fontSize', 200);
  values.set('dataEditor.lineHeight', 0.1);
  values.set('dataEditor.alternateRowColors', 'yes');
  values.set('dataEditor.booleanDisplay', 'boxes');
  values.set('dataEditor.transposeTables', 'sometimes');
  values.set('dataEditor.decimalSeparator', 7);
  values.set('dataEditor.datePatternEnabled', 'true');
  changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
  assert.deepEqual(messages.at(-1).dataEditorPreferences,
    { customFont: false, fontFamily: '', fontSize: 13, lineHeight: 1.2, alternateRowColors: false, booleanDisplay: 'text', transposeTables: 'never', formats: undefined,
      pageSize: 500, filterHistorySize: 10, localFilterByDefault: true, sortViaOrderBy: false,
      submitChangesImmediately: false, joinDmlPreview: true, immediateCompletion: true, addColumnsByClick: false, detectBinary: { text: true, uuid: true }, links: { https: false, http: false, file: false, assumeHttp: false },
      inEditorPagingByDefault: false,
      showQuickActionsPopupToolbar: true, customizeQuickActionsPopupToolbar: true,
      quickActionRelatedRows: true, quickActionOpenUrl: true, quickActionOpenFile: true,
      paginationPosition: 'gridBottom', documentation: { popupFirst: true, onHover: true, fontSize: 13 },
      csvFormats: [['csv', 'CSV'], ['tsv', 'TSV'], ['pipe', 'Pipe-separated'], ['semicolon', 'Semicolon-separated']] });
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

/** The page of a surface with its host. Settings change through `set`. */
async function gridPage(t, settings, surface) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 650 } }), errors = [], actions = [], panels = [], values = new Map(Object.entries(settings));
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const asset = route.request().url().split('/').at(-1);
    if (!['results.js', 'results.css'].includes(asset)) return route.abort();
    return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
  });
  let changed, posted = Promise.resolve(), sample;
  const makePanel = () => {
    let receive;
    const panel = { visible: true, onDidDispose() {}, receive: message => receive(message), webview: { cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`, onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; },
      postMessage: message => posted = posted.then(() => page.evaluate(payload => window.dispatchEvent(new MessageEvent('message', { data: payload })), message)) } };
    panels.push(panel);
    return panel;
  };
  const host = new ResultsView({ Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) }, ViewColumn: { Active: 1 },
    commands: { registerCommand: (id, run) => { if (id === 'rocketbrain.results.formatSample') sample = run; return { dispose() {} }; } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
      onDidChangeConfiguration: listener => { changed = listener; return { dispose() {} }; } },
    window: { showErrorMessage: message => errors.push(message), createWebviewPanel: makePanel } },
  { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get() {} } },
  { editAction: async (id, message) => { actions.push(message); host.editState(id, { editResponseId: message.requestId }); } });
  if (surface !== 'table') host.resolveWebviewView(makePanel());
  await page.exposeFunction('__postToHost', message => panels.at(-1).receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {} }); });
  return { page, host, errors, actions, sample: request => sample(request), settled: () => posted,
    async show() { await page.setContent(panels.at(-1).webview.html, { waitUntil: 'networkidle' }); await posted; },
    async set(more) { for (const [key, value] of Object.entries(more)) values.set(key, value); changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' }); await posted; } };
}

const formatTable = rows => { const query = { page: 0, pageSize: 25, sort: [], filters: [] }, types = ['int', 'decimal(14,4)', 'varchar(40)', 'date', 'datetime'];
  return { columns: ['id', 'price', 'note', 'day', 'at'], rows, rowCount: rows.length, durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
    edit: { table: 'items', modelId: 'items-' + rows.length, rowIds: rows.map((_, index) => 'row' + index), canEdit: true, query,
      columns: types.map((type, index) => ({ name: ['id', 'price', 'note', 'day', 'at'][index], type, editable: true, primaryKey: index === 0, kind: ['integer', 'decimal', 'text', 'datetime', 'datetime'][index] })) } }; };

test('number and date formats change what a grid shows, at once and only there', { skip: runtime.skip, timeout: 30000 }, async t => {
  const grid = await gridPage(t, {}, 'table'), { page, host } = grid;
  const id = host.begin('SELECT * FROM items', 'DB', { surface: 'table', table: 'items', tableKey: 'items', sessionId: 'fixture', readOnly: false });
  host.finish(id, formatTable([[1234567, '1234567.8900', '1234567', '2026-03-04', '2026-03-04 13:05:09'], [2, '-0.5000', null, '0000-00-00', null]]), undefined, { autocommit: true });
  host.openTablePanel(id);
  await grid.show();
  await page.locator('#grid tbody tr').nth(1).waitFor();
  const shown = () => page.locator('#grid tbody tr').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('td[data-result-column]')].map(cell => cell.textContent)));
  const plain = [['1234567', '1234567.8900', '1234567', '2026-03-04', '2026-03-04 13:05:09'], ['2', '-0.5000', '<null>', '0000-00-00', '<null>']];
  assert.deepEqual(await shown(), plain);
  await grid.set({ 'dataEditor.groupingSeparatorEnabled': true, 'dataEditor.groupingSeparator': '.', 'dataEditor.decimalSeparator': ',',
    'dataEditor.datePatternEnabled': true, 'dataEditor.datePattern': 'dd.MM.yy', 'dataEditor.dateTimePatternEnabled': true, 'dataEditor.dateTimePattern': 'dd/MM/yyyy HH:mm' });
  assert.deepEqual(await shown(), [['1.234.567', '1.234.567,8900', '1234567', '04.03.26', '04/03/2026 13:05'], ['2', '-0,5000', '<null>', '0000-00-00', '<null>']]);
  const price = page.locator('#grid tbody tr').first().locator('td[data-result-column="1"]');
  assert.equal(await price.evaluate(cell => cell.classList.contains('numeric')), true, 'a number stays at the right end');
  // The field of a cell holds the value, not its look.
  for (const [column, value] of [[1, '1234567.8900'], [4, '2026-03-04 13:05:09']]) {
    await page.locator('#grid tbody tr').first().locator(`td[data-result-column="${column}"]`).dblclick();
    assert.equal(await page.locator('#grid .inline-cell-input').evaluate(field => field.value ?? field.textContent), value);
    await page.keyboard.press('Escape');
  }
  assert.equal((await shown())[0][1], '1.234.567,8900', 'the look comes back after Escape');
  await grid.set({ 'dataEditor.numberPatternEnabled': true, 'dataEditor.numberPattern': '0,0,0' });
  assert.deepEqual((await shown())[0].slice(0, 2), ['1234567', '1234567.8900'], 'a wrong pattern shows the numbers as they come');
  await grid.set({ 'dataEditor.numberPatternEnabled': false, 'dataEditor.groupingSeparatorEnabled': false, 'dataEditor.decimalSeparator': '.',
    'dataEditor.datePatternEnabled': false, 'dataEditor.dateTimePatternEnabled': false });
  assert.deepEqual(await shown(), plain);
  assert.deepEqual(grid.sample({ kind: 'date', pattern: "yyyy 'a" }), { problem: "Invalid pattern: a ' is missing at the end." });
  assert.deepEqual(grid.errors, []);
});

for (const [asked, count, mode] of [['never', 1, 'grid'], ['oneRow', 1, 'transpose'], ['oneRow', 2, 'grid'], ['always', 2, 'transpose']]) {
  test(`a table with ${count} row(s) opens as ${mode} when tables are transposed: ${asked}`, { skip: runtime.skip, timeout: 30000 }, async t => {
    const grid = await gridPage(t, { 'dataEditor.transposeTables': asked, 'dataEditor.groupingSeparatorEnabled': true, 'dataEditor.groupingSeparator': ',' }, 'table'), { page, host } = grid;
    const rows = [[1234567, '1.5000', 'one', '2026-03-04', null], [2, '2.0000', 'two', null, null]].slice(0, count);
    const id = host.begin('SELECT * FROM items', 'DB', { surface: 'table', table: 'items', tableKey: 'items', sessionId: 'fixture', readOnly: false });
    host.finish(id, formatTable(rows), undefined, { autocommit: true });
    host.openTablePanel(id);
    await grid.show();
    await page.waitForFunction(() => /1,234,567/u.test(document.getElementById('grid').textContent));
    assert.equal(await page.locator('#result-view').inputValue(), mode);
    const other = mode === 'grid' ? 'transpose' : 'grid';
    await page.evaluate(value => { const view = document.getElementById('result-view'); view.value = value; view.dispatchEvent(new Event('change', { bubbles: true })); }, other);
    await grid.set({ 'dataEditor.transposeTables': 'always' });
    host.finish(id, formatTable(rows.slice(0, 1)), undefined, { autocommit: true });
    await grid.settled();
    assert.equal(await page.locator('#result-view').inputValue(), other, 'a table that is open keeps the view that was chosen');
    assert.deepEqual(grid.errors, []);
  });
}

test('the result of a query is not transposed on its own', { skip: runtime.skip, timeout: 30000 }, async t => {
  const grid = await gridPage(t, { 'dataEditor.transposeTables': 'always' }), { page, host } = grid;
  await grid.show();
  const id = host.begin('SELECT 1 AS one', 'DB', { readOnly: true });
  host.finish(id, { columns: ['one'], rows: [[1]], rowCount: 1, durationMs: 1 });
  await grid.settled();
  await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
  assert.equal(await page.locator('#result-view').inputValue(), 'grid');
  assert.deepEqual(grid.errors, []);
});
