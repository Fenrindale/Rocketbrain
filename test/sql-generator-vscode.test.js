'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { captureSelectedObject, commandId, registerSqlGenerator } = require('../src/db/sql-generator-vscode');

const source = 'CREATE TABLE `people` (`id` int PRIMARY KEY) ENGINE=InnoDB';

function host({ savedAs = '/review.sql', kind = 'table', choices = ['source', 'copy'], definitions = [source, source], replay } = {}) {
  const table = { name: kind === 'view' ? 'people_view' : 'people', kind, columns: [{ name: 'id', type: 'int' }] };
  const target = { kind: 'table', table, parent: { kind: 'profile', profileId: 'active' } };
  let live = { connection: 'connection-1', epoch: 4, database: 'app' };
  const calls = { picks: [], saves: [], source: [], replay: [], documents: [], shown: [], clipboard: [], saved: [], errors: [] };
  const providers = new Map(), commands = new Map();
  const database = {
    liveCatalogIdentity: () => live,
    activeConnectionProfile: () => ({ id: 'active' }),
    schema: () => [structuredClone(table)]
  };
  const objectSources = { async open(object) {
    calls.source.push(object);
    const sql = definitions[Math.min(calls.source.length - 1, definitions.length - 1)];
    return { object, source: sql, settings: { sql_mode: '' }, dialect: 'mysql', version: '8.0.40' };
  } };
  const ddlExport = { async prepare(options) {
    calls.replay.push(options);
    return replay ?? { database: 'app', state: 'account-visible-scope', omitted: [], unavailableAreas: [],
      statements: [{ kind, name: table.name, sql: source }], sql: '-- reviewed replay\n' + source + ';',
      fingerprint: 'same', sourceIdentity: 'server', executedSql: false, rowDataIncluded: false };
  } };
  const vscode = {
    workspace: {
      isTrusted: true,
      fs: { async writeFile(uri, bytes) { calls.saved.push({ uri, sql: Buffer.from(bytes).toString('utf8') }); } },
      registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose() { providers.delete(scheme); } }; },
      async openTextDocument(argument) {
        const document = typeof argument === 'object' && 'language' in argument
          ? { uri: { scheme: 'untitled' }, languageId: argument.language, text: argument.content }
          : { uri: argument, languageId: 'sql', text: providers.get(argument.scheme)?.provideTextDocumentContent(argument) };
        calls.documents.push(document);
        return document;
      }
    },
    Uri: { parse(value) {
      const match = /^([^:]+):(.+)$/.exec(value);
      return { scheme: match[1], path: match[2], toString: () => value };
    } },
    window: {
      async showQuickPick(items, options) {
        calls.picks.push({ items, title: options.title });
        const next = choices.shift();
        return items.find(item => item.mode === next || item.action === next);
      },
      async showTextDocument(document) { calls.shown.push(document); },
      async showSaveDialog(options) { calls.saves.push(options); return { scheme: 'file', authority: '', path: savedAs, toString: () => `file://${savedAs}` }; },
      async showErrorMessage(message) { calls.errors.push(message); }
    },
    env: { clipboard: { async writeText(text) { calls.clipboard.push(text); } } },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return { dispose() { commands.delete(id); } }; } }
  };
  const api = registerSqlGenerator({}, vscode, { database, objectSources, ddlExport });
  return { api, vscode, target, table, database, objectSources, ddlExport, calls, commands,
    switchConnection() { live = { ...live, epoch: live.epoch + 1 }; } };
}

test('original server DDL is reviewed and copied exactly without executing SQL', async () => {
  const ui = host();
  assert.ok(ui.commands.has(commandId));
  const result = await ui.api.generate(ui.target);
  assert.deepEqual(result, { state: 'copied', object: { schema: 'app', name: 'people', kind: 'table' },
    mode: 'source', executedSql: false });
  assert.equal(ui.calls.source.length, 2, 'the server source must be checked again after review');
  assert.deepEqual(ui.calls.clipboard, [source]);
  assert.deepEqual(ui.calls.picks.map(item => item.title), ['SQL Generator · Generation options', 'SQL Generator · Review']);
  assert.equal(ui.calls.documents.length, 0, 'the existing object source editor provides the read-only preview');
  ui.api.dispose();
  assert.equal(ui.commands.has(commandId), false);
});

test('view source can open as an editable SQL draft while retaining the exact observed CREATE text', async () => {
  const viewSource = 'CREATE VIEW `people_view` AS SELECT id FROM people';
  const ui = host({ kind: 'view', choices: ['source', 'open'], definitions: [viewSource, viewSource] });
  const result = await ui.api.generate(ui.target);
  assert.equal(result.state, 'opened');
  assert.equal(result.object.kind, 'view');
  assert.deepEqual(ui.calls.clipboard, []);
  assert.equal(ui.calls.documents[0].uri.scheme, 'untitled');
  assert.equal(ui.calls.documents[0].text, viewSource);
  assert.equal(ui.calls.shown[0], ui.calls.documents[0]);
});

test('saving generated SQL writes only the reviewed local script after checking the source again', async () => {
  const ui = host({ choices: ['source', 'save'] });
  const result = await ui.api.generate(ui.target);
  assert.equal(result.state, 'saved');
  assert.equal(result.uri, 'file:///review.sql');
  assert.equal(ui.calls.source.length, 2);
  assert.equal(ui.calls.saved.length, 1);
  assert.equal(ui.calls.saved[0].sql, source);
  assert.deepEqual(ui.calls.clipboard, []);
  // The names the editor opens as SQL are as good, and no other.
  const view = host({ choices: ['source', 'save'], savedAs: '/review.VW' }); assert.equal((await view.api.generate(view.target)).uri, 'file:///review.VW'); assert.ok(view.calls.saves[0].filters['SQL script'].includes('vw'));
  const text = host({ choices: ['source', 'save'], savedAs: '/review.txt' }); assert.notEqual((await text.api.generate(text.target).catch(() => undefined))?.state, 'saved'); assert.deepEqual(text.calls.saved, []);
});

test('dependency-checked replay uses the existing exporter and previews exact reviewed SQL', async () => {
  const ui = host({ choices: ['replay', 'copy'] });
  const result = await ui.api.generate(ui.target);
  assert.equal(result.mode, 'replay');
  assert.deepEqual(ui.calls.replay, [
    { tables: ['people'], includeStored: false }, { tables: ['people'], includeStored: false }
  ]);
  assert.match(ui.calls.documents[0].text, /reviewed replay/);
  assert.equal(ui.calls.shown[0], ui.calls.documents[0]);
  assert.deepEqual(ui.calls.clipboard, [ui.calls.documents[0].text]);
  assert.equal(ui.calls.source.length, 0);
});

test('partial replay and changed definitions fail before clipboard or editable editor output', async () => {
  const partial = host({ choices: ['replay'], replay: { database: 'app', state: 'partial', omitted: [
    { kind: 'view', name: 'people', reason: 'required definition missing' }
  ], statements: [], sql: '-- omitted', executedSql: false, rowDataIncluded: false } });
  await assert.rejects(partial.api.generate(partial.target), /complete replay script.*unavailable/);
  assert.deepEqual(partial.calls.clipboard, []);
  assert.deepEqual(partial.calls.documents, []);
  const changed = host({ definitions: [source, source + ' /* changed */'] });
  await assert.rejects(changed.api.generate(changed.target), /definition changed after review/);
  assert.deepEqual(changed.calls.clipboard, []);
  assert.deepEqual(changed.calls.documents, []);
});

test('stale, foreign and JDBC selections are rejected before opening SQL Generator', async () => {
  const ui = host();
  const stale = { ...ui.target, table: { ...ui.table, columns: [] } };
  assert.throws(() => captureSelectedObject(ui.vscode, ui.database, stale), /outdated database catalog/);
  const foreign = { ...ui.target, parent: { kind: 'profile', profileId: 'other' } };
  assert.throws(() => captureSelectedObject(ui.vscode, ui.database, foreign), /not in the active/);
  const jdbc = { ...ui.target, kind: 'jdbc-table' };
  assert.throws(() => captureSelectedObject(ui.vscode, ui.database, jdbc), /Select one current table or view/);
  assert.deepEqual(ui.calls.picks, []);
  assert.deepEqual(ui.calls.source, []);
});

test('connection switch or Cancel during review prevents any output', async () => {
  const ui = host({ choices: ['source', 'cancel'] });
  assert.equal(await ui.api.generate(ui.target), undefined);
  assert.equal(ui.calls.source.length, 1);
  assert.deepEqual(ui.calls.clipboard, []);
  const switched = host();
  const originalPick = switched.vscode.window.showQuickPick;
  switched.vscode.window.showQuickPick = async (...args) => {
    const result = await originalPick(...args);
    if (args[1].title === 'SQL Generator · Review') switched.switchConnection();
    return result;
  };
  await assert.rejects(switched.api.generate(switched.target), /connection changed/);
  assert.equal(switched.calls.source.length, 1);
  assert.deepEqual(switched.calls.clipboard, []);
});
