'use strict';

// The function names of a DuckDB query (src/db/duckdb-vscode.js). A process of the DuckDB client reads them; here a stand-in with real
// files counts how often it is asked. No client is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { registerDuckDb } = require('../src/db/duckdb-vscode');

const NAMES = ['read_csv', 'READ_CSV_AUTO', 'read_json', 'read_json_auto', 'read_parquet', 'regexp_matches', 'regexp_replace', ...Array.from({ length: 120 }, (_, at) => `list_${String(at).padStart(3, '0')}`)];

async function host(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-duck-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const client = path.join(folder, 'client'), files = ['a.duckdb', 'b.duckdb'].map(name => path.join(folder, name)); for (const file of [client, ...files]) fs.writeFileSync(file, 'x');
  const nothing = { dispose() {} }, commands = new Map(), own = {}, asked = [], server = { names: NAMES, gate: undefined, fails: false }, closed = [], context = { subscriptions: [] };
  let number = 0;
  const document = text => { const uri = `untitled:${++number}`; return { uri: { toString: () => uri }, languageId: 'duckdb-sql', getText: () => text, lineAt: () => ({ text }), offsetAt: position => position.character, positionAt: character => ({ line: 0, character }),
    getWordRangeAtPosition(position, sign) { for (const found of this.getText().matchAll(new RegExp(sign, 'gu'))) if (found.index <= position.character && position.character <= found.index + found[0].length) return { start: { character: found.index }, end: { character: found.index + found[0].length } }; } }; };
  const vscode = {
    CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: { Function: 2 }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, MarkdownString: class { value = ''; appendText(text) { this.value += text; return this; } appendMarkdown(text) { this.value += text; return this; } appendCodeblock(text) { this.value += text; return this; } },
    Hover: class { constructor(contents) { this.contents = contents; } }, ViewColumn: { Beside: 2 }, ProgressLocation: { Notification: 1 },
    workspace: { isTrusted: true, onDidCloseTextDocument: run => { closed.push(run); return nothing; }, openTextDocument: async ({ content }) => document(content) },
    window: { activeTextEditor: undefined, async showTextDocument(shown) { return this.activeTextEditor = { document: shown, selection: { isEmpty: true } }; }, showErrorMessage: async message => assert.fail(message) },
    commands: { registerCommand(id, run) { commands.set(id, run); return nothing; }, executeCommand: async (id, ...args) => commands.get(id)?.(...args) },
    languages: { registerCompletionItemProvider(_selector, provider) { own.completion = provider; return nothing; }, registerHoverProvider(_selector, provider) { own.hover = provider; return nothing; } }
  };
  const api = registerDuckDb(context, vscode, { openDatabase: async (bin, file) => ({ source: { name: path.basename(file), version: '1.5.6', client: bin, path: file },
    query: async () => { await server.gate; return { columns: [], rows: [] }; },
    async manageExtension() { return {}; },
    async functions(search, { exact, signal }) {
      asked.push([search, Boolean(exact)]); await server.gate; if (signal.aborted) throw Error('Stopped.'); if (server.fails) throw Error('No answer.');
      const term = search.toLowerCase(), found = server.names.filter(name => exact ? name.toLowerCase() === term : name.toLowerCase().startsWith(term)).sort((a, b) => Number(b.toLowerCase() === term) - Number(a.toLowerCase() === term) || (a < b ? -1 : 1));
      return { matches: found.slice(0, 100).map(name => ({ name, kind: 'scalar', return_type: 'VARCHAR', parameters: '[]', description: `about ${name}` })), truncated: found.length > 100 };
    } }) });
  t.after(() => { for (const item of context.subscriptions) item.dispose(); });
  const opened = await api.open(client, files[0]);
  const bound = async () => { await commands.get('rocketbrain.duckdb.newQuery')(); return vscode.window.activeTextEditor.document; };
  let target = await bound();
  const inText = text => Object.assign(target, { getText: range => range ? text.slice(range.start.character, range.end.character) : text, lineAt: () => ({ text }) });
  // Those that the database named: the others are a fixed list of the editor.
  const labels = list => list.filter(item => item.detail).map(item => item.label);
  return { api, client, files, server, asked, opened, async rebind() { target = await bound(); },
    async type(name, token = {}) { inText(`select ${name}`); return labels(await own.completion.provideCompletionItems(target, { line: 0, character: 7 + name.length }, token) ?? []); },
    async hover(name) { inText(`select ${name}(1)`); return JSON.stringify((await own.hover.provideHover(target, { line: 0, character: 9 }, {}))?.contents ?? null); } };
}

test('the letters typed on choose from what the first ones brought, and one process reads it', async t => {
  const { type, hover, asked } = await host(t), expected = prefix => NAMES.filter(name => name.toLowerCase().startsWith(prefix)).sort((a, b) => Number(b.toLowerCase() === prefix) - Number(a.toLowerCase() === prefix) || (a < b ? -1 : 1));
  for (const prefix of ['rea', 'read', 'read_', 'read_c', 'read_csv', 'read_csv_', 'read_cs', 'read_j', 'READ_J', 'read_json', 'read_x']) assert.deepEqual(await type(prefix), expected(prefix.toLowerCase()), prefix);
  assert.match(await hover('read_json'), /about read_json/);
  assert.deepEqual(asked, [['rea', false]]);
  // More names than one answer holds: a longer beginning is asked for, and the same one is not asked for twice.
  assert.equal((await type('lis')).length, 100); await type('lis'); assert.deepEqual(await type('list_11'), expected('list_11')); await type('list_119');
  assert.deepEqual(asked.slice(1), [['lis', false], ['list_11', false]]);
});

test('letters that come while the names are read wait for them', async t => {
  const { type, asked, server } = await host(t); let answer; server.gate = new Promise(resolve => { answer = resolve; });
  const token = { isCancellationRequested: false, onCancellationRequested: run => { token.cancel = run; return { dispose() {} }; } }, first = type('rea', token);
  await new Promise(resolve => { setTimeout(resolve, 20); }); token.isCancellationRequested = true; token.cancel?.();
  const second = type('read_c'); await new Promise(resolve => { setTimeout(resolve, 20); }); answer(); await first;
  assert.deepEqual([await second, asked.length], [['READ_CSV_AUTO', 'read_csv'], 1]);
});

test('a name typed while another one is read gets its functions, one process after the other', async t => {
  const { type, asked, server } = await host(t), turn = () => new Promise(resolve => { setTimeout(resolve, 20); }); let answer; server.gate = new Promise(resolve => { answer = resolve; });
  const left = {}, first = type('lis', left); await turn(); left.isCancellationRequested = true;
  // The letters of the next name: those that were typed over ask for nothing.
  const over = {}, second = type('reg', over); await turn(); over.isCancellationRequested = true;
  const third = type('rege'), fourth = type('regexp_r'); await turn();
  assert.deepEqual(asked, [['lis', false]], 'one process at a time');
  answer(); await first;
  assert.deepEqual([await second, await third, await fourth], [[], ['regexp_matches', 'regexp_replace'], ['regexp_replace']]);
  assert.deepEqual(asked, [['lis', false], ['rege', false]]);
});

test('another database, client, extension or a failure is read anew', async t => {
  const { api, type, hover, asked, server, client, files, rebind } = await host(t);
  await type('rea'); await type('read'); assert.equal(asked.length, 1);
  server.names = [...NAMES, 'read_new'];
  fs.writeFileSync(files[0], 'changed'); assert.ok((await type('read_n')).includes('read_new')); assert.equal(asked.length, 2);
  fs.writeFileSync(`${files[0]}.wal`, 'log'); await type('read_n'); assert.equal(asked.length, 3);
  fs.writeFileSync(client, 'another version'); await type('read_n'); await type('read_ne'); assert.equal(asked.length, 4);
  await api.manageExtension('install', 'json').catch(() => {}); await type('read_n'); assert.equal(asked.length, 5);
  await api.open(client, files[1]); await rebind(); await type('read_n'); assert.equal(asked.length, 6);
  server.fails = true; assert.deepEqual(await type('reg'), []); server.fails = false; assert.deepEqual(await type('reg'), ['regexp_matches', 'regexp_replace']); assert.equal(asked.length, 8);
  assert.match(await hover('list_004'), /about list_004/); assert.match(await hover('list_004'), /about list_004/); assert.deepEqual(asked.slice(8), [['list_004', true]]);
  // Nothing tells of a change of files that cannot be looked at.
  fs.rmSync(files[1]); await type('reg'); await type('reg'); assert.equal(asked.length, 11);
});
