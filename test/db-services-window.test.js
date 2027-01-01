'use strict';

// The extension's half of the Services window (src/db/services-window-vscode.js) with a stand-in for VS Code and for the database workbench.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerServicesWindow } = require('../src/db/services-window-vscode');
const { servicesSnapshot } = require('../src/db/services-model');

const uriOf = text => ({ toString: () => text, scheme: 'file' });
const settle = () => new Promise(resolve => setTimeout(resolve, 15));

function host({ trusted = true, closing = { state: 'closed' }, mode = 'datagrip' } = {}) {
  const sent = [], calls = [], commands = new Map(), settings = {}, listeners = new Set();
  const documents = ['console', 'console_1'].map(name => ({ uri: uriOf(`file:///consoles/${name}.sql`), languageId: 'sql', isClosed: false, name }));
  const tab = document => ({ input: { uri: document.uri }, isDirty: false });
  const group = { tabs: documents.map(tab) };
  const sessions = [{ id: 's1', connected: true, connectionId: 7, autocommit: true, inTransaction: false, busy: false }], bound = new Map([['file:///consoles/console.sql', 's1']]);
  const tables = [], entries = [], closed = [];
  const vscode = {
    Uri: { parse: uriOf },
    workspace: { isTrusted: trusted, textDocuments: documents, getConfiguration: section => ({ get: (name, standard) => settings[`${section}.${name}`] ?? standard }), openTextDocument: async uri => documents.find(item => item.uri.toString() === uri.toString()) },
    window: { tabGroups: { all: [group], close: async tabs => { calls.push(['closeTabs', tabs.map(item => item.input.uri.toString())]); group.tabs = group.tabs.filter(item => !tabs.includes(item)); } }, activeTextEditor: { document: documents[0] },
      showTextDocument: async document => { calls.push(['show', document.name]); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, value) => { sent.push([id.split('.').at(-1), value]); } }
  };
  const port = { log: () => entries, onDidChangeLog(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }, clearLog: ids => calls.push(['clear', ids]), tables: () => tables, tableTransaction: async (id, action) => calls.push(['table', id, action]),
    nameOf: ({ uri }) => `${uri.toString().split('/').at(-1).slice(0, -4)} [shop]`, sourceOf: document => document && 'one', closedConsoles: () => closed, isBound: document => bound.has(document.uri.toString()),
    setMode: async (id, auto) => calls.push(['mode', id, auto]), endTransaction: async (...args) => calls.push(['end', ...args]), moveConsole: async (...args) => calls.push(['move', ...args]), cancel: id => calls.push(['cancel', id]) };
  const observe = () => servicesSnapshot({ trusted, profiles: [{ id: 'one', revision: 3, profile: { id: 'one', name: 'shop', database: 'app' } }],
    sessions: sessions.map(item => ({ ...item, profile: { id: 'one' } })), documents: [...bound].map(([uri, binding]) => ({ uri, binding, scheme: 'file', open: true })) });
  const tabs = new Set(), window = registerServicesWindow(vscode, { database: { servicePort: port, onDidChangeSourceSessions(listener) { tabs.add(listener); return { dispose: () => tabs.delete(listener) }; }, activateResult: id => calls.push(['result', id]), closeServiceTable: async id => { calls.push(['closeTable', id]); return { state: 'closed' }; } }, observe, delay: 1, getMode: () => mode,
    closeSession: async node => { calls.push(['close', node.sessionId, node.connectionId, node.revision]); if (closing.state === 'closed') sessions.length = 0, bound.clear(); return closing; },
    disconnectSource: async node => { calls.push(['disconnect', node.sourceId]); return { state: 'disconnected' }; }, clientId: (uri, id) => `${id}|${uri}`, aboutSource: () => ({ engine: 'postgresql', label: 'PostgreSQL', told: { product: 'PostgreSQL', version: '18.7', driver: 'A driver', driverVersion: '42', names: { fold: 'lower', mark: '"' } } }) });
  const log = entry => { entries.push({ id: String(entries.length), timestamp: '2027-01-01T00:00:00.000Z', clientId: 's1|file:///consoles/console.sql', sessionId: 's1', status: 'done', elapsedMs: 12, finishedAt: '2027-01-01T00:00:01.000Z', ...entry }); for (const listener of listeners) listener(); };
  const last = name => sent.findLast(([id]) => id === name)?.[1];
  return { window, sent, calls, sessions, bound, closed, tabs, tables, documents, group, settings, log, last, vscode, run: request => commands.get('rocketbrain.dbServices.window')(request) };
}

test('the workbench gets the sessions with their consoles, and an open console without a connection', async t => {
  const { window, last, sent } = host(); t.after(() => window.dispose()); await settle();
  const { sources: [source], front, resultsIn } = last('update');
  assert.deepEqual([source.name, source.sessions.map(item => [item.name, item.connected, item.clients.length])], ['shop', [['console_1', false, 1], ['console', true, 1]]]);
  assert.deepEqual([front, resultsIn, source.info.map(line => `${line.name}: ${line.value}`)], ['file:///consoles/console.sql', 'databaseOutput', ['Dialect: PostgreSQL', 'DBMS: PostgreSQL (ver. 18.7)', 'Case sensitivity: plain=lower, delimited=exact', 'Driver: A driver (ver. 42)', 'Schema: app']]);
  assert.equal(source.catalogToken, undefined);
  window.later(); window.later(); await settle(); assert.equal(sent.length, 1, 'nothing changed, so nothing is sent');
});

test('a statement gives its time, and only the lines of the chosen row are sent', async t => {
  const { window, last, log, run, sent } = host(); t.after(() => window.dispose()); await settle();
  log({ sql: 'select 1', message: '1 row retrieved' }); await settle();
  assert.equal(last('update').sources[0].sessions[1].time, '12 ms'); assert.equal(last('lines'), undefined);
  await run({ do: 'watch', sessionId: 's1' }); await settle();
  assert.deepEqual(last('lines').entries.map(entry => [entry.sql, entry.message]), [['select 1', '1 row retrieved']]);
  log({ clientId: 'other', sql: 'select 2' }); await settle(); assert.equal(sent.filter(([id]) => id === 'lines').length, 1, 'the statement of another session');
});

test('what the state of a session does not allow is refused with its reason', async t => {
  const { window, run, sessions, calls } = host(); t.after(() => window.dispose()); await settle();
  await assert.rejects(run({ do: 'end', sessionId: 's1', how: 'commit' }), /no open transaction/); await assert.rejects(run({ do: 'cancel', sessionId: 's1' }), /No statement runs/);
  sessions[0].inTransaction = true; await assert.rejects(run({ do: 'mode', sessionId: 's1', auto: true }), /Commit or roll back/);
  await run({ do: 'end', sessionId: 's1', how: 'rollback' }); assert.deepEqual(calls, [['end', 's1', 'rollback', 7]]);
  await assert.rejects(run({ do: 'end', sessionId: 'gone', how: 'commit' }), /not there any more/); await assert.rejects(run({ do: 'constructor' }), /does not know/);
});

test('Close Session closes the editors with it, and nothing where the question was answered with no', async t => {
  const kept = host({ closing: { state: 'retained' } }); t.after(() => kept.window.dispose()); await settle();
  assert.equal((await kept.run({ do: 'close', sessionId: 's1' })).state, 'retained'); assert.ok(!kept.calls.some(([name]) => name === 'closeTabs'));
  const { window, run, calls, last } = host(); t.after(() => window.dispose()); await settle();
  await run({ do: 'close', sessionId: 's1' }); await settle();
  assert.deepEqual(calls, [['close', 's1', 7, 3], ['closeTabs', ['file:///consoles/console.sql']]]); assert.deepEqual(last('update').sources[0].sessions.map(item => item.name), ['console_1']);
  await run({ do: 'closeAll', sourceId: 'one' }); await settle(); assert.deepEqual(last('update').sources, []);
});

test('a data tab is a client with a session of its own', async t => {
  const { window, run, tables, tabs, calls, last } = host(); t.after(() => window.dispose()); await settle();
  const key = JSON.stringify(['postgresql', 'one', 'public', 'shelf']); tables.push({ key, clientId: 'table-1', sourceId: 'one', resultId: 4, state: { connected: true, autocommit: false, inTransaction: true } });
  for (const tell of tabs) tell(); await settle(); const row = last('update').sources[0].sessions.find(item => item.id === key);
  assert.deepEqual([row.name, row.manual, row.inTransaction, row.clients[0].kind], ['shelf', true, true, 'table']);
  await run({ do: 'end', sessionId: key, how: 'commit' }); await run({ do: 'open', sessionId: key }); await run({ do: 'close', sessionId: key });
  assert.deepEqual(calls, [['table', 'table-1', 'commit'], ['result', 4], ['closeTable', key]]);
});

test('Rename and Switch Session, and nothing in an untrusted workspace or in the Java mode', async t => {
  const { window, run, last, calls } = host(); t.after(() => window.dispose()); await settle();
  await run({ do: 'rename', sessionId: 's1', name: ' loads ' }); await settle(); const row = last('update').sources[0].sessions.find(item => item.id === 's1');
  assert.deepEqual([row.name, row.clients[0].note], ['loads', '[session: loads]']);
  await run({ do: 'move', sessionId: 's1', clientId: 'file:///consoles/console.sql', target: undefined }); assert.deepEqual(calls, [['move', 'file:///consoles/console.sql', undefined]]);
  const strange = host({ trusted: false }); t.after(() => strange.window.dispose()); await settle(); assert.deepEqual(strange.last('update').sources, []); await assert.rejects(strange.run({ do: 'watch' }), /Trust this workspace/);
  const java = host({ mode: 'intellij' }); t.after(() => java.window.dispose()); await settle(); assert.deepEqual(java.sent, []);
});

test('the results view beside the tree has the tabs of one client only, also after its connection is gone', async () => {
  const { ResultsView, sqlClientId } = require('../src/results'), messages = [], revealed = []; let location = 'services', receive;
  const editors = ['a', 'b'].map(name => ({ document: { uri: uriOf(`file:/${name}.sql`) } }));
  const host = new ResultsView({ Uri: { joinPath: (root, ...parts) => [root, ...parts].join('/') }, workspace: { getConfiguration: () => ({ get: (name, standard) => name === 'showResultsIn' ? location : standard }) },
    commands: { executeCommand: async id => { revealed.push(id); } }, window: { activeTextEditor: editors[0], onDidChangeActiveTextEditor: () => ({ dispose() {} }) } }, { extensionUri: '/extension', subscriptions: [] }, { querySessionForEditor: editor => editor.document.uri.toString()[6] });
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: { cspSource: 'x', asWebviewUri: uri => uri, postMessage(message) { messages.push(structuredClone(message)); }, onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; } } });
  await receive({ type: 'ready' });
  const ids = ['a', 'b'].map(name => { const id = host.begin(`SELECT ${name}`, 'shop', { sessionId: name, queryEditor: { uri: `file:/${name}.sql` } }); host.finish(id, { columns: ['value'], rows: [[name]], rowCount: 1 }); return id; }), last = type => messages.findLast(item => item.type === type);
  host.showClient({ uri: 'file:/a.sql', sessionId: 'a', label: 'a.sql', sourceLabel: 'shop' });
  assert.deepEqual([last('results').visibleResultIds, last('results').selectedResultId, last('results').besideServices, last('databaseOutput').selectedClient.id], [[ids[0]], ids[0], true, sqlClientId('file:/a.sql', 'a')]);
  // A row without a connection knows only the file.
  host.showClient({ uri: 'file:/b.sql', sessionId: 'waiting:file:/b.sql', label: 'b.sql', sourceLabel: 'shop' }); assert.deepEqual(last('results').visibleResultIds, [ids[1]]);
  host.onReveal = async id => { revealed.push(id); };
  await host.focus(); assert.deepEqual(revealed, [sqlClientId('file:/b.sql', 'b'), 'rocketbrain.results.focus'], 'the row is chosen before the view comes to the front');
  location = 'databaseOutput'; host.send(); assert.deepEqual([last('results').visibleResultIds, last('results').besideServices], [undefined, undefined]);
  await host.focus(); assert.equal(revealed.length, 3, 'in Database Output nothing has to be chosen');
});

test('a console whose editor was closed stays with its session, and opens again from there', async t => {
  const { window, run, bound, closed, documents, sessions, last, calls, vscode } = host(); t.after(() => window.dispose()); await settle();
  const [document] = documents.splice(0, 1); document.isClosed = true; bound.clear(); sessions[0].inTransaction = true; closed.push({ sessionId: 's1', uri: document.uri }); window.later(); await settle();
  const row = last('update').sources[0].sessions.find(item => item.id === 's1'); assert.deepEqual([row.name, row.inTransaction, row.clients.map(client => [client.name, client.kind, client.isOpen])], ['console', true, [['console', 'console', false]]]);
  vscode.workspace.openTextDocument = async uri => { calls.push(['read', uri.toString()]); return document; };
  await run({ do: 'open', sessionId: 's1', clientId: row.clients[0].id }); assert.deepEqual(calls, [['read', 'file:///consoles/console.sql'], ['show', 'console']]);
  sessions[0].inTransaction = false; window.later(); await settle(); assert.deepEqual(await run({ do: 'isolation', sessionId: 's1' }), { levels: [] }, 'Auto and Manual can still be chosen');
});

test('a console without a connection keeps the lines of the one it had', async t => {
  const { window, run, sessions, bound, last, log, calls } = host(); t.after(() => window.dispose()); await settle();
  log({ sql: 'select 1', message: '1 row retrieved', clientUri: 'file:///consoles/console.sql' }); sessions.length = 0; bound.clear(); window.later(); await settle();
  const row = last('update').sources[0].sessions.find(item => item.name === 'console'); assert.deepEqual([row.kind, row.connected, row.time], ['waiting', false, undefined]);
  await run({ do: 'watch', sessionId: row.id }); await settle(); assert.deepEqual(last('lines').entries.map(entry => entry.sql), ['select 1']);
  await run({ do: 'clear', sessionId: row.id }); assert.deepEqual(calls.at(-1), ['clear', ['s1']]);
});
