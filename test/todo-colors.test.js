'use strict';

// The color of TODO items in the editors (src/db/todo-colors-vscode.js), on texts that are held here in place of an editor.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerTodoColors } = require('../src/db/todo-colors-vscode');

function desk(settings = {}, now) {
  const heard = {}, listen = name => listener => { (heard[name] ??= new Set()).add(listener); return { dispose: () => heard[name].delete(listener) }; }, looks = [], context = { subscriptions: [] };
  const vscode = {
    ThemeColor: class { constructor(id) { this.id = id; } }, Range: class { constructor(...at) { this.at = at; } }, OverviewRulerLane: { Right: 4 }, DecorationRangeBehavior: { ClosedOpen: 3 },
    window: { visibleTextEditors: [], createTextEditorDecorationType: options => { const look = { options, dispose() { look.isGone = true; } }; looks.push(look); return look; }, onDidChangeVisibleTextEditors: listen('visible') },
    workspace: { getConfiguration: () => ({ get: (name, usual) => settings[name] ?? usual }), onDidChangeTextDocument: listen('text'), onDidOpenTextDocument: listen('open'), onDidCloseTextDocument: listen('close'), onDidChangeConfiguration: listen('settings') }
  };
  const editor = (text, path = '/box/Box.java', languageId = 'java', scheme = 'file') => {
    const document = { text, languageId, fileName: path, uri: { scheme, path }, reads: 0, getText() { this.reads++; return this.text; } }, own = { document, sets: [] };
    own.setDecorations = (look, ranges) => { assert.equal(look, looks[0]); own.sets.push(ranges.map(range => { const [line, from, , to] = range.at; return document.text.split('\n')[line].slice(from, to); })); };
    return own;
  };
  const tell = (name, value) => { for (const listener of heard[name] ?? []) listener(value); };
  return { vscode, editor, tell, looks, settings, heard, context, start: () => registerTodoColors(context, vscode, now && { now }), show(...editors) { vscode.window.visibleTextEditors = editors; tell('visible', editors); },
    write(document, text) { document.text = text; tell('text', { document, contentChanges: [{}] }); } };
}

test('the items of every editor in sight get the colors of the scheme', () => {
  const app = desk(), java = app.editor('// so TODO weigh\n//        the box\nint a;'), plain = app.editor('int a;'), sql = app.editor('SELECT 1 -- FIXME lid', 'Untitled-1', 'sql', 'untitled'), left = app.editor('// TODO no', 'log', 'java', 'output');
  app.vscode.window.visibleTextEditors = [java, plain]; app.start();
  const { color, fontStyle, overviewRulerColor, rangeBehavior } = app.looks[0].options;
  assert.deepEqual([color.id, fontStyle, overviewRulerColor.id, rangeBehavior], ['rocketbrain.todoForeground', 'italic', 'rocketbrain.todoMark', 3]);
  assert.deepEqual([java.sets, plain.sets], [[['TODO weigh', 'the box']], []]);
  app.show(java, sql, left); assert.deepEqual([sql.sets, left.sets], [[['FIXME lid']], []]);
  // The language that was chosen counts more than the name; one the editor does not know is plain text for it.
  const chosen = app.editor('TODO no -- TODO lid', '/box/a.txt', 'sql'), named = app.editor('a = TODO # TODO lid', '/box/a.toml', 'plaintext'), words = app.editor('so TODO weigh', '/box/a.conf', 'plaintext'), none = app.editor('TODO no', '/box/a.bin', 'binary-things');
  app.show(chosen, named, words, none); assert.deepEqual([chosen, named, words, none].map(item => item.sets), [[['TODO lid']], [['TODO lid']], [['TODO weigh']], []]);
  // Two editors with one text: it is read once.
  const other = { ...java, sets: [] }; other.setDecorations = (_, ranges) => other.sets.push(ranges.length); java.document.reads = 0; app.show(java, other); assert.deepEqual([other.sets, java.document.reads], [[2], 1]);
});

test('letters typed at once are read once, a text without items is left alone, and the last item takes its color along', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = desk({}, () => 0), java = app.editor('int a;'); app.start(); app.show(java); assert.deepEqual(java.sets, []);
  java.document.reads = 0; for (const text of ['int a; //', 'int a; // TO', 'int a; // TODO']) { app.write(java.document, text); t.mock.timers.tick(10); } assert.equal(java.document.reads, 0);
  t.mock.timers.tick(20); assert.deepEqual([java.document.reads, java.sets], [1, [['TODO']]]);
  app.write(java.document, 'int a;'); t.mock.timers.tick(20); assert.deepEqual(java.sets.at(-1), []);
  app.write(java.document, 'int b;'); t.mock.timers.tick(20); assert.equal(java.sets.length, 2);
  // A change of a text nobody sees is not read at all.
  app.show(); java.document.reads = 0; app.write(java.document, '// TODO'); t.mock.timers.tick(1000); assert.equal(java.document.reads, 0);
});

test('a text that takes long waits longer after a letter, but not for ever', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock = 0, slow = 10; const app = desk({}, () => clock), java = app.editor('// TODO'), { document } = java, read = document.getText; document.getText = function () { clock += slow; return read.call(this); };
  app.start(); app.show(java); app.write(document, '// TODO a'); t.mock.timers.tick(199); assert.equal(java.sets.length, 1); t.mock.timers.tick(1); assert.equal(java.sets.length, 2);
  slow = 9000; app.write(document, '// TODO b'); t.mock.timers.tick(200); app.write(document, '// TODO c'); t.mock.timers.tick(499); assert.equal(java.sets.length, 3); t.mock.timers.tick(1); assert.deepEqual(java.sets.at(-1), ['TODO c']);
});

test('a pattern with a look of its own has it, until the settings say another one', () => {
  const look = { bold: true, italic: false, foreground: '#112233', mark: '#445566', effect: '#778899', effectType: 'Dotted Line' }, pattern = (id, more) => ({ id, pattern: `\\b${id.toUpperCase()}\\b.*`, icon: 'info', caseSensitive: false, ...more });
  const app = desk({ todoPatterns: [pattern('todo'), pattern('fixme', { look }), pattern('note', { look })] }), java = app.editor('// TODO a\n// FIXME b\n// NOTE c'), drawn = new Map(); java.setDecorations = (type, ranges) => drawn.set(type, ranges.map(range => range.at[0]));
  app.start(); app.show(java); assert.equal(app.looks.length, 2, 'two patterns with one look share it'); assert.deepEqual([...drawn.values()], [[0], [1, 2]]);
  assert.deepEqual({ ...app.looks[1].options }, { fontWeight: 'bold', color: '#112233', textDecoration: 'underline dotted #778899', overviewRulerColor: '#445566', overviewRulerLane: 4, rangeBehavior: 3 });
  app.settings.todoPatterns = [pattern('todo'), pattern('fixme')]; app.tell('settings', { affectsConfiguration: () => true }); assert.equal(app.looks[1].isGone, true); assert.deepEqual(drawn.get(app.looks[0]), [0, 1]);
});

test('the patterns and the row of further lines are those of the settings', () => {
  const app = desk(), java = app.editor('// TODO weigh\n//   the box\n// COST 2'); app.start(); app.show(java);
  const change = (name, value) => { app.settings[name] = value; app.tell('settings', { affectsConfiguration: key => key === `rocketbrain.database.${name}` }); };
  change('todoMultiline', false); assert.deepEqual(java.sets.at(-1), ['TODO weigh']);
  change('todoPatterns', [{ id: 'cost', pattern: '\\bCOST\\b.*', icon: 'star', caseSensitive: false }]); assert.deepEqual(java.sets.at(-1), ['COST 2']);
  const { length } = java.sets; change('todoFilters', []); assert.equal(java.sets.length, length);
  // Patterns that cannot be used leave the usual ones.
  change('todoPatterns', [{ id: 'bad', pattern: '(', icon: 'star', caseSensitive: false }]); assert.deepEqual(java.sets.at(-1), ['TODO weigh']);
});

test('a text of more than 1 MiB has no items, as in the tool window, and nothing goes on after the end', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = desk(), java = app.editor(`// TODO\n${' '.repeat(1024 * 1024)}`); app.start(); app.show(java); assert.deepEqual(java.sets, []);
  app.write(java.document, '// TODO'); app.context.subscriptions[0].dispose(); t.mock.timers.tick(1000);
  assert.deepEqual([java.sets, app.looks[0].isGone, Object.values(app.heard).every(listeners => !listeners.size)], [[], true, true]);
});
