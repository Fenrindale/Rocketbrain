'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { gridNames, gridCell, wireGridEdit } = require('../src/db/postgresql-grid');
const { gridHtml, openPostgreSqlGrid } = require('../src/db/postgresql-grid-vscode');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { verifyPostgreSqlGrid } = require('./postgresql-grid-host');

test('PostgreSQL grid requires a distinct write approval and preserves exact typed values', () => {
  const postgresql = { schema: 'pilot' };
  assert.throws(() => gridNames({ postgresql }, 'people'), /approved/);
  assert.throws(() => gridNames({ postgresql, postgresqlGridEditing: 'true' }, 'people'), /approved/);
  assert.deepEqual(gridNames({ postgresql, postgresqlGridEditing: true }, 'people'), { schema: 'pilot', table: 'people' });
  const text = { name: 'note', type: 'text', nullable: true, number: 2, typeModifier: -1 };
  assert.equal(gridCell('0009007199254740994', { type: 'int8' }), '9007199254740994');
  assert.equal(gridCell('', text), '');
  assert.equal(gridCell(null, text), null);
  assert.throws(() => gridCell('2147483648', { type: 'int4' }), /exceeds/);
  assert.throws(() => gridCell('text\0another', text), /UTF-8/);
  assert.throws(() => gridCell('\ud800', text), /UTF-8/);
  const good = { relation: '5', rowVersion: '8', identity: { column: 'id', type: 'int8', number: 1, value: '123' },
    column: text, original: null, replacement: '' };
  assert.deepEqual(wireGridEdit(good).split('\0').slice(7), ['0', '', '1', '', '1', '2', '-1']);
});

test('PostgreSQL webview shows a stable row key and safely escapes editable table data', () => {
  const html = gridHtml({ schema: 'pilot', table: 'people', columns: [{ name: 'id', type: 'int8' }, { name: 'note', type: 'text' }],
    rows: [{ values: ['123', '<script>alert(1)</script>'] }, { values: ['124', null] }] }, 'knownnonce');
  assert.match(html, /<th scope="row">123<\/th>/);
  assert.match(html, /data-row="0" data-field="1"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /SQL NULL/);
  assert.match(html, /script-src 'nonce-knownnonce'/);
});

test('PostgreSQL grid command writes only after the exact cell confirmation', async () => {
  const preview = { id: 'preview', schema: 'pilot', table: 'people',
    columns: [{ name: 'id', type: 'int8' }, { name: 'note', type: 'text', nullable: false }],
    rows: [{ values: ['9007199254740994', 'before'] }] };
  const edit = { id: 'reviewed', database: 'fixture', schema: 'pilot', table: 'people',
    identity: { column: 'id', value: '9007199254740994' }, column: { name: 'note' }, original: 'before', replacement: 'after' };
  const disposed = { dispose() {} };
  let receive, approve = false, committed = false, previews = 0;
  const confirmations = [], writes = [], messages = [];
  const panel = { webview: { onDidReceiveMessage(fn) { receive = fn; return disposed; }, async postMessage(value) { messages.push(value); } },
    onDidDispose() { return disposed; } };
  const vscode = { ViewColumn: { Active: 1 }, window: {
    createWebviewPanel() { return panel; },
    async showInputBox() { return 'after'; },
    async showWarningMessage(message, options, button) {
      confirmations.push({ message, detail: options.detail });
      return approve ? button : undefined;
    }
  } };
  let selected = 'shop';
  const api = { sourceId: () => selected, supportsPostgreSqlGrid: id => id === 'shop', async previewPostgreSqlGrid(_table, { sourceId }) {
    assert.equal(sourceId, 'shop');
    previews++;
    return committed ? { ...preview, id: 'refreshed', rows: [{ values: ['9007199254740994', 'after'] }] } : preview;
  },
    preparePostgreSqlGridEdit(...args) { assert.deepEqual(args, ['preview', 0, 1, 'after', 'shop']); return edit; },
    async applyPostgreSqlGridEdit(id, approved, { sourceId }) { assert.equal(sourceId, 'shop'); writes.push({ id, approved }); committed = true; } };
  await openPostgreSqlGrid({ vscode, api, progress: async (_, action) => action(), table: 'people' });
  selected = 'copy';
  await receive({ type: 'edit', row: 0, field: 0 });
  assert.deepEqual(confirmations, []);
  await receive({ type: 'edit', row: 0, field: 1 });
  assert.match(confirmations[0].detail, /id = 9007199254740994\nnote before  "before"\nnote after  "after"/);
  assert.deepEqual(writes, []);
  approve = true;
  await receive({ type: 'edit', row: 0, field: 1 });
  assert.deepEqual(writes, [{ id: 'reviewed', approved: true }]);
  assert.equal(messages[0].type, 'completed');
  assert.equal(previews, 2, 'commit reloads a new grid snapshot in the same panel');
  assert.match(panel.webview.html, /current value after/);
  assert.match(panel.webview.html, /Committed one cell and refreshed the current rows/);
});

test('PostgreSQL grid keeps a committed result distinct from later row changes, deletion or reload failure', async () => {
  const before = { id: 'before', schema: 'pilot', table: 'people',
    columns: [{ name: 'id', type: 'int8' }, { name: 'note', type: 'text' }],
    rows: [{ values: ['123', 'old'] }] };
  for (const after of [{ ...before, id: 'changed', rows: [{ values: ['123', 'peer value'] }] },
    { ...before, id: 'deleted', rows: [] }, Error('connection lost')]) {
    let receive, reads = 0, commits = 0;
    const messages = [], errors = [];
    const disposed = { dispose() {} };
    const panel = { webview: { onDidReceiveMessage(fn) { receive = fn; return disposed; },
      async postMessage(value) { messages.push(value); } }, onDidDispose() { return disposed; } };
    const vscode = { ViewColumn: { Active: 1 }, window: {
      createWebviewPanel() { return panel; }, async showInputBox() { return 'new'; },
      async showWarningMessage(_text, _options, button) { return button; },
      async showErrorMessage(value) { errors.push(value); }
    } };
    const api = { supportsPostgreSqlGrid: () => true, async previewPostgreSqlGrid() {
      return ++reads === 1 ? before : after instanceof Error ? Promise.reject(after) : after;
    }, preparePostgreSqlGridEdit() { return { id: 'edit', database: 'fixture', schema: 'pilot', table: 'people',
      identity: { column: 'id', value: '123' }, column: { name: 'note' }, original: 'old', replacement: 'new' }; },
    async applyPostgreSqlGridEdit() { commits++; return { committed: true }; } };
    await openPostgreSqlGrid({ vscode, api, progress: async (_label, action) => action(), table: 'people' });
    await receive({ type: 'edit', row: 0, field: 1 });
    assert.equal(commits, 1);
    assert.equal(reads, 2);
    assert.deepEqual(errors, [], 'a confirmed commit followed by a reload problem is not reported as a failed write');
    if (after instanceof Error) {
      assert.equal(messages.at(-1).type, 'completed');
      assert.match(messages.at(-1).message, /cell was committed, but the grid could not refresh/);
      assert.doesNotMatch(panel.webview.html, /Committed one cell and refreshed/);
    } else {
      assert.match(panel.webview.html, /row is no longer visible with that value/);
      assert.doesNotMatch(panel.webview.html, /Committed one cell and refreshed/);
    }
  }
});

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar, ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;
test('actual PostgreSQL JDBC grid binds approval, row version and typed commit to one cell', { skip: !bin || !jar || !javaHome, timeout: 180000 }, async t => {
  let saved;
  const api = createJdbcProfiles({ state: { get: () => saved, async update(_, value) { saved = value; } },
    getJavaHome: () => javaHome, isTrusted: () => true });
  try { t.diagnostic(JSON.stringify(await verifyPostgreSqlGrid(api, { bin, jar }))); }
  finally { api.dispose(); }
});
