'use strict';

// The field of the Evaluate window: its editor and keys (desktop/workbench/rocketbrainSqlField.ts) with stand-ins for Code OSS, and what the extension answers for its text (src/db/evaluate-field.js).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { isEvaluateField, withEvaluateFields } = require('../src/db/evaluate-field');

const uriOf = text => { const [, scheme, authority = '', own = '', query = ''] = /^([a-z]+):(?:\/\/([^/]*))?([^?]*)(?:\?(.*))?$/u.exec(text); return { scheme, authority, path: own, fsPath: own, query, toString: () => text }; };
const documentOf = (address, text, more) => ({ uri: uriOf(address), languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: ({ character }) => character, positionAt: offset => ({ line: 0, character: offset, translate: (_, by) => ({ line: 0, character: offset + by, isEqual: other => other.character === offset + by }), isEqual: other => other.character === offset }), lineAt: () => ({ text }), ...more });
const CONSOLE = 'file:///c/console.sql', FIELD = `inmemory://rocketbrain-evaluate/console.sql?${CONSOLE}`;

function workbench() {
  const code = buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainSqlField.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['../../base/*', '../../editor/*', '../../platform/*'] }).outputFiles[0].text, own = { exports: {} }, commands = new Map();
  class Widget { constructor(box, options, more) { Object.assign(this, { box, options, more, ran: [] }); } setModel(model) { this.model = model; } setSelection(range) { this.selection = range; } setPosition(at) { this.at = at; } focus() { this.isFocused = true; } updateOptions(options) { Object.assign(this.options, options); } executeEdits(_, [{ text }]) { this.model.value = text; } getAction(id) { return { run: async () => { this.ran.push(id); } }; } trigger(_, id) { this.ran.push(id); } dispose() { this.isGone = true; } }
  new Function('module', 'exports', 'require', code)(own, own.exports, name => /keyboardEvent/u.test(name) ? { StandardKeyboardEvent: class { constructor(event) { this.event = event; } } } : /uri\.js$/u.test(name) ? { URI: { from: parts => parts } } : /editorExtensions/u.test(name) ? { EditorExtensionsRegistry: { getSomeEditorContributions: ids => ids } }
    : /codeEditorWidget/u.test(name) ? { CodeEditorWidget: Widget } : /commands\.js$/u.test(name) ? { CommandsRegistry: { registerCommand: (id, run) => commands.set(id, run) } } : new Proxy({}, { get: (_, key) => String(key) }));
  return { ...own.exports, Widget, commands };
}

test('the keys of the field: its own commands, Evaluate, the bulb and the list, and nothing of the editor behind it', () => {
  const { fieldKey } = workbench(), at = (keys, command, open = false) => { const parts = keys.split('+'), key = parts.pop(); return fieldKey({ key: key === 'Space' ? ' ' : key, code: key === 'Space' ? 'Space' : '', ctrlKey: parts.includes('ctrl'), shiftKey: parts.includes('shift'), altKey: parts.includes('alt') }, command, open); };
  assert.deepEqual([at('Enter'), at('Enter', 'acceptSelectedSuggestion'), at('shift+Enter'), at('Enter', undefined, true), at('ctrl+Enter', 'rocketbrain.runQuery', true), at('ctrl+Enter', 'rocketbrain.runQuery')], ['run', 'give', 'stay', 'stay', 'run', 'run']);
  assert.deepEqual([at('Escape'), at('Escape', 'cancelSelection'), at('Escape', 'hideSuggestWidget'), at('Tab', 'tab'), at('Tab', 'insertBestCompletion'), at('Tab', 'jumpToNextSnippetPlaceholder'), at('shift+Tab', 'outdent')], ['leave', 'leave', 'give', 'leave', 'give', 'give', 'leave']);
  assert.deepEqual([at('alt+Enter', 'editor.action.quickFix'), at('ctrl+.'), at('ctrl+Space'), at('ArrowLeft', 'cursorLeft'), at('ArrowDown', 'selectNextSuggestion'), at('ctrl+z', 'undo'), at('ctrl+c', 'editor.action.clipboardCopyAction'), at('a')], ['fix', 'fix', 'suggest', 'give', 'give', 'give', 'give', 'stay']);
  for (const command of ['rocketbrain.runQuery', 'editor.action.revealDefinition', 'workbench.action.quickOpen', 'editor.action.rename', 'rocketbrain.sql.widerCompletion', 'undoSomething']) assert.equal(at('F12', command), 'stay', command);
});

test('the editor of the field holds a text that names its console, and everything of it goes with the window', () => {
  const { commands, Widget } = workbench(), made = [], hung = [], element = () => { const heard = {}; return { heard, style: {}, addEventListener: (name, run) => { heard[name] = run; }, removeEventListener: name => { delete heard[name]; }, remove() { this.isGone = true; } }; }, given = []; let found, editor, isBroken = false;
  const model = { getValue: () => model.value, getFullModelRange: () => ({ getEndPosition: () => 'end' }), dispose() { this.isGone = true; } }, services = { IInstantiationService: { createInstance(_, ...rest) { if (isBroken) throw Error('no'); return editor = new Widget(...rest); } }, IModelService: { createModel(value, language, uri) { Object.assign(model, { value, language, uri, isGone: false }); return model; } }, ILanguageService: { createById: id => id },
    IKeybindingService: { softDispatch: () => ({ commandId: found }), dispatchEvent: () => { given.push(found); return true; } }, IConfigurationService: { getValue: () => ({ fontFamily: 'Mono' }) } };
  const make = commands.get('rocketbrain.desktop.sqlField')({ get: id => services[id] }), over = { ownerDocument: { createElement: () => { const own = element(); made.push(own); return own; } }, append: node => hung.push(node) }, field = make({ value: 'select 1', label: 'Expression', console: CONSOLE, over, enter: () => given.push('enter') });
  assert.deepEqual([model.language, model.uri], ['sql', { scheme: 'inmemory', authority: 'rocketbrain-evaluate', path: '/console.sql', query: CONSOLE }]); assert.equal(isEvaluateField({ uri: model.uri }), true); assert.equal(editor.more.isSimpleWidget, true); assert.equal(editor.options.overflowWidgetsDomNode, hung[0]); assert.equal(editor.options.fontFamily, 'Mono');
  const press = (key, command, more) => { found = command; const did = []; made[0].heard.keydown({ key, code: '', target: made[0], ...more, preventDefault: () => did.push('prevent'), stopPropagation: () => did.push('stop') }); return did; };
  assert.deepEqual([press('Enter'), press('Escape'), press('ArrowLeft', 'cursorLeft'), press('F5', 'rocketbrain.runQuery'), press('.', undefined, { ctrlKey: true }), press('Control')], [['stop', 'prevent'], [], ['stop', 'prevent'], ['stop'], ['stop', 'prevent'], []]); assert.deepEqual([given, editor.ran], [['enter', 'cursorLeft'], ['editor.action.quickFix']]);
  field.show('select 2'); assert.equal(field.text(), 'select 2'); field.grow(true); assert.equal(editor.options.scrollbar.vertical, 'auto'); assert.deepEqual(press('Enter'), ['stop'], 'a new line, as it is open'); field.box.focus(); assert.equal(editor.isFocused, true);
  field.dispose(); assert.deepEqual([editor.isGone, model.isGone, hung[0].isGone, made[0].heard.keydown], [true, true, true, undefined]); isBroken = true; assert.throws(() => make({ value: '', label: '', console: CONSOLE, over, enter() {} })); assert.deepEqual([model.isGone, hung[1].isGone], [true, true], 'nothing is left of one that could not be made');
});

test('the field has the data source of its console while that is open', async () => {
  const own = documentOf(CONSOLE, 'select 1'), field = documentOf(FIELD, 'select '), vscode = { workspace: { textDocuments: [field, own] } }, asked = [];
  const database = { state: 'kept', isProfileSql: document => document === own, liveConsoleDialect: document => document === own ? 'sqlite' : undefined, consoleSourceId: document => document === own ? 'a' : undefined, editorSource: uri => uri === own.uri ? { profileId: 'a', database: 'main' } : undefined, describeEditorFile: () => undefined, canRunSql: document => document === own,
    profileCatalog: { key: document => document === own ? 'key' : undefined, read: async (document, named) => { asked.push([document === own, named]); return { tables: [] }; } } };
  const read = withEvaluateFields(vscode, database); assert.deepEqual([read.isProfileSql(field), read.liveConsoleDialect(field), read.consoleSourceId(field), read.editorSource(field.uri), read.profileCatalog.key(field), read.consoleUri(field.uri), read.state], [true, 'sqlite', 'a', { profileId: 'a', database: 'main' }, 'key', own.uri, 'kept']);
  await read.profileCatalog.read(field, ['t']); assert.deepEqual(asked, [[true, ['t']]]); assert.equal(read.canRunSql(field), false, 'nothing runs from it'); assert.equal(read.isProfileSql(own), true); assert.equal(database.isProfileSql(field), false, 'the others know nothing of it');
  own.isClosed = true; assert.deepEqual([read.isProfileSql(field), read.consoleSourceId(field), read.editorSource(field.uri), read.consoleUri(field.uri)], [false, undefined, undefined, field.uri]); assert.equal(isEvaluateField(documentOf('inmemory://other/console.sql', '')), false); assert.equal(isEvaluateField(undefined), false);
});

test('the field is checked, mended and completed with the catalog of its console', async t => {
  const { sqlDesk, shop } = require('./helpers/sql-desk'), catalog = shop('sqlite'), desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: 'sqlite', catalog } } });
  // The desk knows a console by its name, which the field of the window has too.
  const document = desk.open('/project/console.sql', 'select nme from customer where id = 1'); Object.defineProperty(document, 'uri', { value: { ...document.uri, scheme: 'inmemory', authority: 'rocketbrain-evaluate', query: CONSOLE, toString: () => FIELD } });
  desk.sql.consoleCatalog(document); document.set(document.getText()); const marks = await desk.settled(document); assert.ok(marks.some(mark => /SqlResolve/u.test(mark)), marks.join('\n'));
  const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode'), code = { ...desk.vscode, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: {}, CompletionList: class { constructor(items) { this.items = items; } }, SnippetString: class {} };
  const { provideCompletionItems } = registerSqlSuggestions(code, { catalogOf: desk.sql.catalogOf, dialectOf: () => 'sqlite' }), position = { line: 0, character: 9, translate: () => position, isEqual: () => true }; const named = (await provideCompletionItems(document, position)).items.map(({ label }) => label.label); for (const name of ['id', 'name', 'city']) assert.ok(named.includes(name), `${name} in ${named.slice(0, 20)}`);
  const fixes = await desk.actions(document, 'nme'); assert.ok(fixes.every(fix => fix.edit || !/Add|Create|Refresh|Choose|Rename/u.test(fix.title)), fixes.map(fix => fix.title).join(', '));
});
