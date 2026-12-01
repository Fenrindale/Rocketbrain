'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { pickRowSearchOptions, pickRowSearchDialog, searchDialogRequest, searchIssue } = require('../src/db/row-search-vscode');

const catalog = { database: 'app', coverage: { indexes: 'loaded' }, tables: [
  { name: 'indexed', kind: 'table', columns: [{ name: 'text', type: 'varchar(40)' }],
    indexes: [{ name: 'text_ft', type: 'FULLTEXT', columns: [{ name: 'text', prefixLength: null }] }] },
  { name: 'unindexed', kind: 'table', columns: [{ name: 'text', type: 'varchar(40)' }], indexes: [] }
], views: [] };

function host(steps) {
  const calls = [], warnings = [];
  const next = kind => {
    const step = steps.shift();
    assert.equal(step?.kind, kind, 'unexpected or missing UI interaction');
    return step;
  };
  const vscode = { window: {
    async showQuickPick(items, options) {
      const step = next('pick');
      calls.push({ kind: 'pick', title: options.title, items });
      assert.equal(options.title, step.title);
      if (step.cancel) return;
      const choice = items.find(item => step.action ? item.action === step.action : item.value === step.value);
      assert.ok(choice, `${step.action ?? step.value} must be visible in ${options.title}`);
      return choice;
    },
    async showInputBox(options) {
      const step = next('input');
      calls.push({ kind: 'input', title: options.title, value: options.value, validateInput: options.validateInput });
      assert.equal(options.title, step.title);
      return step.value;
    },
    async showWarningMessage(message) { warnings.push(message); }
  } };
  return { vscode, calls, warnings, remaining: () => steps.length };
}

const menu = action => ({ kind: 'pick', title: 'Full-Text Search', action });
const pick = (title, value) => ({ kind: 'pick', title, value });
const input = (title, value) => ({ kind: 'input', title, value });

test('full-text search options remain editable and retain entered values across fields', async () => {
  const ui = host([
    menu('term'), input('Full-Text Search · Search for', 'first'),
    menu('matchMode'), pick('Full-Text Search · Match mode', 'startsWith'),
    menu('columnScope'), pick('Full-Text Search · Columns', 'text'),
    menu('caseSensitive'),
    menu('maxMatchesPerTable'), input('Full-Text Search · Show first N matches per table/view', '3'),
    menu('term'), input('Full-Text Search · Search for', 'final'),
    menu('search')
  ]);
  const options = await pickRowSearchOptions(ui.vscode, { catalog });
  assert.deepEqual(options, { term: 'final', matchMode: 'startsWith', columnScope: 'text',
    caseSensitive: true, maxMatchesPerTable: 3 });
  assert.deepEqual(ui.calls.filter(call => call.kind === 'input').map(call => call.value), ['', '', 'first']);
  assert.equal(ui.warnings.length, 0);
  assert.equal(ui.remaining(), 0);
});

test('Escape from a field keeps the draft; Cancel from the main picker closes it', async () => {
  const ui = host([menu('term'), input('Full-Text Search · Search for', undefined), menu('cancel')]);
  assert.equal(await pickRowSearchOptions(ui.vscode, { initial: { term: 'saved' } }), undefined);
  assert.equal(ui.calls.at(-1).items.find(item => item.action === 'term').description, 'saved');
  assert.equal(ui.remaining(), 0);
  const closed = host([{ kind: 'pick', title: 'Full-Text Search', cancel: true }]);
  assert.equal(await pickRowSearchOptions(closed.vscode), undefined);
});

test('FULLTEXT incompatible options explain the constraint and do not silently reset values', async () => {
  const ui = host([
    menu('search'), menu('caseSensitive'), menu('search'),
    menu('matchMode'), pick('Full-Text Search · Match mode', 'contains'), menu('search')
  ]);
  const options = await pickRowSearchOptions(ui.vscode, { catalog, tables: ['indexed'],
    initial: { term: 'needle', matchMode: 'startsWith', columnScope: 'fullTextIndex', caseSensitive: true } });
  assert.deepEqual(options, { term: 'needle', matchMode: 'contains', columnScope: 'fullTextIndex',
    caseSensitive: false, maxMatchesPerTable: undefined });
  assert.equal(ui.warnings.length, 2);
  assert.ok(ui.warnings.every(message => /natural-language matching/.test(message)));
  assert.equal(ui.remaining(), 0);
});

test('FULLTEXT metadata and every selected table must be supported before Search', async () => {
  const draft = { term: 'needle', matchMode: 'contains', columnScope: 'fullTextIndex', caseSensitive: false };
  assert.match(searchIssue(draft, { catalog: { ...catalog, coverage: { indexes: 'unavailable' } } }), /metadata is unavailable/);
  assert.match(searchIssue(draft, { catalog, tables: ['indexed', 'unindexed'] }), /No supported single-column FULLTEXT/);
  const ui = host([menu('search'), menu('cancel')]);
  assert.equal(await pickRowSearchOptions(ui.vscode, { catalog, tables: ['unindexed'], initial: draft }), undefined);
  assert.equal(ui.warnings.length, 1);
  assert.match(ui.warnings[0], /No supported single-column FULLTEXT/);
});

test('per-table cap input validates the exact engine bound and keeps the prior value after an invalid input', async () => {
  const ui = host([
    menu('maxMatchesPerTable'), input('Full-Text Search · Show first N matches per table/view', '0'),
    menu('maxMatchesPerTable'), input('Full-Text Search · Show first N matches per table/view', '7'),
    menu('search')
  ]);
  const result = await pickRowSearchOptions(ui.vscode, { initial: { term: 'needle', maxMatchesPerTable: 5 } });
  assert.equal(result.maxMatchesPerTable, 7);
  assert.deepEqual(ui.calls.filter(call => call.kind === 'input').map(call => call.value), ['5', '5']);
  assert.match(ui.warnings[0], /whole number/);
});

test('invalid initial options fail before a UI prompt', async () => {
  const ui = host([]);
  await assert.rejects(pickRowSearchOptions(ui.vscode, { initial: { matchMode: 'regex' } }), /initial full-text search options/);
  assert.deepEqual(ui.calls, []);
});

test('one-screen search request validates current objects, scope and FULLTEXT restrictions', () => {
  const base = { term: 'needle', matchMode: 'contains', columnScope: 'text',
    caseSensitive: false, maxMatchesPerTable: '7' };
  assert.deepEqual(searchDialogRequest({ ...base, scope: 'focused' }, { catalog, focused: catalog.tables[0] }),
    { options: { term: 'needle', matchMode: 'contains', columnScope: 'text',
      caseSensitive: false, maxMatchesPerTable: 7 }, tables: ['indexed'] });
  assert.deepEqual(searchDialogRequest({ ...base, scope: 'all', maxMatchesPerTable: '' }, { catalog }).tables, undefined);
  assert.throws(() => searchDialogRequest({ ...base, scope: 'selected', tables: ['elsewhere'] }, { catalog }),
    /searchable tables or views/);
  assert.throws(() => searchDialogRequest({ ...base, scope: 'focused' }, { catalog }), /focused table/);
  assert.throws(() => searchDialogRequest({ ...base, scope: 'selected', tables: ['indexed', 'indexed'] }, { catalog }),
    /searchable tables or views/);
  assert.throws(() => searchDialogRequest({ ...base, scope: 'all', maxMatchesPerTable: '1e2' }, { catalog }),
    /whole number/);
  assert.throws(() => searchDialogRequest({ ...base, scope: 'all', columnScope: 'fullTextIndex', caseSensitive: true },
    { catalog }), /natural-language matching/);
});

test('one-screen dialog keeps invalid input visible, then submits a validated request', async () => {
  const sent = [];
  let onMessage, onDispose, disposed = false;
  const panel = { webview: {
    postMessage: async message => { sent.push(message); },
    onDidReceiveMessage: listener => { onMessage = listener; },
    set html(value) {
      assert.match(value, /Full-Text Search/);
      assert.match(value, /Selected tables and views/);
      const script = value.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];
      assert.ok(script, 'the search form must include its interactive script');
      new vm.Script(script);
    }
  }, onDidDispose: listener => { onDispose = listener; }, dispose() { disposed = true; onDispose(); } };
  const vscode = { ViewColumn: { One: 1 }, window: { createWebviewPanel: (...args) => {
    assert.equal(args[0], 'rocketbrain.rowSearch');
    assert.equal(args[3].enableScripts, true);
    return panel;
  } } };
  const pending = pickRowSearchDialog(vscode, { catalog, focused: catalog.tables[0], label: 'Local MariaDB' });
  await onMessage({ type: 'ready' });
  assert.equal(sent[0].catalog.database, 'app');
  assert.equal(sent[0].catalog.label, 'Local MariaDB');
  assert.equal(sent[0].focused, 'indexed');
  await onMessage({ type: 'submit', request: { term: 'needle', matchMode: 'contains', columnScope: 'text',
    caseSensitive: false, scope: 'selected', tables: ['missing'] } });
  assert.match(sent[1].message, /searchable tables or views/);
  assert.equal(disposed, false);
  await onMessage({ type: 'submit', request: { term: 'needle', matchMode: 'contains', columnScope: 'text',
    caseSensitive: false, scope: 'selected', tables: ['indexed'] } });
  assert.deepEqual(await pending, { options: { term: 'needle', matchMode: 'contains', columnScope: 'text',
    caseSensitive: false, maxMatchesPerTable: undefined }, tables: ['indexed'] });
  assert.equal(disposed, true);
});

test('closing one-screen dialog returns without searching', async () => {
  let onDispose;
  const panel = { webview: { onDidReceiveMessage() {}, set html(_) {} },
    onDidDispose: listener => { onDispose = listener; }, dispose() { onDispose(); } };
  const vscode = { ViewColumn: { One: 1 }, window: { createWebviewPanel: () => panel } };
  const pending = pickRowSearchDialog(vscode, { catalog });
  onDispose();
  assert.equal(await pending, undefined);
});
