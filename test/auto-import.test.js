'use strict';

// Imports that come by themselves (docs/desktop-05580-auto-import.md): src/java/auto-import.js and auto-import-vscode.js. What names mean is told here by a list of classes; the last test
// asks the inspector of an installed app: ROCKETBRAIN_ENGINE_EXTENSION.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { copiedNames, engineFilters, engineStatics, entriesOf, excludable, hasSpareImports, isExcluded, isShownStatic, lackedNames, movedRanges, pastedRanges, staticMembers } = require('../src/java/auto-import');
const { COPIED, EDIT, excludedNames, registerAutoImport } = require('../src/java/auto-import-vscode');
const { kindOf } = require('../src/java/import-hint-vscode');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');

test('an entry leaves out its class or package with all below, and a * stands for anything', () => {
  for (const [name, entries, is] of [['java.awt.List', ['java.awt'], true], ['java.awt.event.MouseEvent', ['java.awt'], true], ['java.awtful.List', ['java.awt'], false], ['java.util.List', ['java.util.List'], true], ['java.util.ListIterator', ['java.util.List'], false],
    ['java.util.List', ['java.util.L*'], true], ['org.a.internal.X', ['*.internal'], true], ['org.a.internals.X', ['*.internal'], false], ['java.util.Objects.requireNonNull', ['java.util.Objects'], true], ['java.util.Map', [], false]]) assert.equal(isExcluded(name, entries), is, `${name} ${entries}`);
  assert.deepEqual(excludable('java.util.List'), ['java.util.List', 'java.util']); assert.deepEqual(excludable('java.awt.event.MouseEvent'), ['java.awt.event.MouseEvent', 'java.awt.event', 'java.awt']); assert.deepEqual(excludable('other.Ledger'), ['other.Ledger']);
  assert.deepEqual(entriesOf([' java.awt ', 'java.awt', '', 5, 'a b', 'java.util.*']), ['java.awt', 'java.util.*']); assert.deepEqual(entriesOf('java.awt'), []);
  assert.deepEqual(engineFilters(['java.awt', 'org.x.*']).slice(-3), ['java.awt', 'java.awt.*', 'org.x.*']); assert.ok(engineFilters([]).includes('com.sun.*') && !engineFilters([]).includes('java.awt.*'));
});

test('the list of static members names classes and members, and a minus sign takes one away', () => {
  const list = staticMembers(['java.util.Objects', 'org.junit.jupiter.api.Assertions.*', '-java.util.Objects.requireNonNull', 7]); assert.deepEqual(list, { shown: ['java.util.Objects', 'org.junit.jupiter.api.Assertions'], left: ['java.util.Objects.requireNonNull'] });
  assert.equal(isShownStatic('java.util.Objects.hash', list), true); assert.equal(isShownStatic('java.util.Objects.requireNonNull', list), false); assert.equal(isShownStatic('java.util.Objects.requireNonNullElse', list), true); assert.equal(isShownStatic('java.util.Collections.emptyList', list), false);
  const engine = engineStatics(staticMembers(['java.util.Objects', 'java.lang.Long.MAX_VALUE', 'java.util.Objects.requireNonNull', 'abc', 'Foo']));
  for (const one of ['java.util.Collections.*', 'java.util.Objects.*', 'java.lang.Long.MAX_VALUE', 'java.util.Objects.requireNonNull']) assert.ok(engine.includes(one), one); assert.ok(!engine.some(one => /^(?:abc|Foo)/u.test(one)));
  // The engine refuses the whole list for one entry that is no member.
  for (const one of engine) assert.match(one, /^(?:[\p{L}_$][\p{L}\p{N}_$]*\.){2,}(?:[\p{L}_$][\p{L}\p{N}_$]*|\*)$/u);
});

test('an unknown name is a class, a static method or a static field by what the engine says and what stands beside it', () => {
  assert.equal(kindOf('16777218', 'List cannot be resolved to a type', 'List', '', ''), 'class'); assert.equal(kindOf('570425394', 'Arrays cannot be resolved', 'Arrays', '    return ', '.asList()'), 'class');
  assert.equal(kindOf('33554515', 'LIMIT cannot be resolved to a variable', 'LIMIT', ' = ', ';'), 'constant'); assert.equal(kindOf('570425394', 'LIMIT cannot be resolved', 'LIMIT', ' = ', ''), 'constant');
  assert.equal(kindOf('67108964', 'The method emptyList() is undefined for the type Three', 'emptyList', ' = ', '()'), 'method'); assert.equal(kindOf('67108964', 'The method foo(int, String) is undefined for the type Three', 'foo', 'a.', '(1, "")'), undefined);
  assert.equal(kindOf('67108964', 'The method foo() is undefined for the type Three', 'bar', '', '()'), undefined); assert.equal(kindOf('1', 'x', 'x', '', ''), undefined);
});

const SOURCE = 'package a;\n\nimport static java.util.Collections.emptyList;\nimport java.util.List;\nimport java.util.Map;\n\nclass From {\n    List<String> all = emptyList();\n    Map<String, Near> near;\n    From self;\n}\n';
const FACTS = [['class', 'java.util.List'], ['class', 'java.util.Map'], ['member', 'java.util.Collections.emptyList'], ['near', 'a.Near'], ['near', 'java.lang.String']];
const part = (text, from, to) => ({ start: text.indexOf(from), end: text.indexOf(to, text.indexOf(from)) + to.length });

test('copied code keeps what its names mean, and the other file says which of them it lacks', () => {
  const all = part(SOURCE, 'List<String>', 'near;'), names = copiedNames(SOURCE, [all], FACTS);
  assert.deepEqual(names, [{ name: 'List', full: 'java.util.List', isStatic: false }, { name: 'Map', full: 'java.util.Map', isStatic: false }, { name: 'Near', full: 'a.Near', isStatic: false }, { name: 'emptyList', full: 'java.util.Collections.emptyList', isStatic: true }]);
  assert.deepEqual(copiedNames(SOURCE, [part(SOURCE, 'Map<String', 'near;')], FACTS).map(item => item.name), ['Map', 'Near']); assert.deepEqual(copiedNames(SOURCE, [part(SOURCE, 'import java.util.List', 'Map;')], FACTS), [], 'import lines need none');
  assert.deepEqual(copiedNames(SOURCE, [all]).map(item => item.name), ['emptyList', 'List', 'Map'], 'without the inspector the import lines tell'); assert.deepEqual(copiedNames('class A { int a = b.List; }', [{ start: 0, end: 29 }], [['class', 'java.util.List']]), []);
  const target = 'package b;\n\nimport java.awt.List;\n\nclass To {\n    List own;\n    List<String> all = emptyList();\n    Map<String, Near> near;\n}\n', pasted = part(target, 'List<String>', 'near;');
  const lacked = lackedNames(target, [pasted], [['class', 'java.awt.List'], ['lost', 't', 'Map'], ['lost', 't', 'Near'], ['lost', 'm', 'emptyList']], names);
  assert.deepEqual(lacked, { imports: [{ name: 'java.util.Map', isStatic: false }, { name: 'a.Near', isStatic: false }, { name: 'java.util.Collections.emptyList', isStatic: true }], full: [{ start: pasted.start, end: pasted.start + 4, text: 'java.util.List' }] }, 'List is another class there');
  assert.deepEqual(lackedNames(target, [pasted], [['class', 'java.util.List'], ['class', 'java.util.Map'], ['near', 'a.Near'], ['member', 'java.util.Collections.emptyList']], names), { imports: [], full: [] });
  // A class that the file declares itself is none of the lost ones and stays.
  assert.deepEqual(lackedNames(target, [pasted], [], names), { imports: [], full: [] });
});

test('the pasted parts are found again after changes', () => {
  assert.deepEqual(pastedRanges([{ rangeOffset: 20, rangeLength: 3, text: 'abcdef' }, { rangeOffset: 5, rangeLength: 0, text: 'xy' }]), [{ start: 5, end: 7 }, { start: 22, end: 28 }]);
  assert.deepEqual(movedRanges([{ start: 10, end: 20 }], [{ rangeOffset: 2, rangeLength: 0, text: '1234' }]), [{ start: 14, end: 24 }]); assert.deepEqual(movedRanges([{ start: 10, end: 20 }], [{ rangeOffset: 12, rangeLength: 1, text: '    ' }]), [{ start: 10, end: 23 }]);
  assert.deepEqual(movedRanges([{ start: 10, end: 20 }], [{ rangeOffset: 30, rangeLength: 0, text: 'abc' }]), [{ start: 10, end: 20 }]);
});

test('only an import that nothing needs lets the imports be laid out while one types', () => {
  const text = 'package a;\n\nimport java.util.List;\nimport java.util.ArrayList;\n\nclass A { List<String> a = new ArrayList<>(); }\n', both = [['class', 'java.util.List'], ['class', 'java.util.ArrayList']];
  assert.equal(hasSpareImports(text, both, {}), false, 'a wrong order alone stays'); assert.equal(hasSpareImports(text, both.slice(0, 1), {}), true); assert.equal(hasSpareImports(text.replace('import java.util.List;', 'import java.util.List;\nimport java.util.List;'), both, {}), true); assert.equal(hasSpareImports('class A { }', [], {}), false);
});

/** A window with one Java file. knows: what the inspector says about a text. */
function fake(text, { settings = {}, knows = () => [], candidates = [], problems = [], caret = [0, 0] } = {}) {
  const heard = {}, on = kind => run => { (heard[kind] ??= []).push(run); return { dispose() { heard[kind] = heard[kind].filter(item => item !== run); } }; }, asked = [];
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } } class Range { constructor(a, b) { this.start = a; this.end = b; } } class WorkspaceEdit { constructor() { this.list = []; } replace(uri, range, made) { this.list.push({ range, text: made }); } }
  const make = (address, content) => ({ uri: { scheme: 'file', fsPath: address, path: address, toString: () => `file://${address}` }, languageId: 'java', version: 1, isClosed: false, isUndone: false, text: content, getText() { return this.text; },
    offsetAt({ line, character }) { return this.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character; }, positionAt(at) { const lines = this.text.slice(0, at).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); } });
  const document = make('/p/To.java', text), editor = { document, selection: { active: new Position(...caret) } };
  /** Changes as VS Code tells them: places of the text before. */
  function write(changes, reason) { let now = document.text; for (const { at, end = at, text: made } of [...changes].sort((a, b) => b.at - a.at)) now = now.slice(0, at) + made + now.slice(end); document.text = now; document.version++; for (const run of heard.change ?? []) run({ document, reason, contentChanges: changes.map(({ at, end = at, text: made }) => ({ rangeOffset: at, rangeLength: end - at, text: made })) }); }
  const tell = () => { for (const run of heard.problems ?? []) run({ uris: [document.uri] }); };
  const vscode = { Position, Range, WorkspaceEdit, DiagnosticSeverity: { Error: 0 }, DataTransferItem: class { constructor(value) { this.value = value; } async asString() { return String(this.value); } }, DocumentDropOrPasteEditKind: { Empty: { append: (...parts) => ({ value: parts.join('.') }) } },
    window: { activeTextEditor: editor, visibleTextEditors: [editor], onDidChangeTextEditorSelection: on('caret'), onDidChangeActiveTextEditor: on('editor') },
    workspace: { isTrusted: true, textDocuments: [document], openTextDocument: async uri => { asked.push(['open', String(uri)]); return undefined; }, getConfiguration: () => ({ get: (name, usual) => settings[name] ?? usual, inspect: name => ({ defaultValue: [], globalValue: settings[name], workspaceValue: settings.project }) }), onDidChangeTextDocument: on('change'), onDidCloseTextDocument: on('close'), onDidChangeConfiguration: on('settings'), applyEdit: async edit => { write(edit.list.map(({ range, text: made }) => ({ at: document.offsetAt(range.start), end: document.offsetAt(range.end), text: made }))); return true; } },
    languages: { getDiagnostics: () => problems, onDidChangeDiagnostics: on('problems'), registerDocumentPasteEditProvider: () => ({ dispose() {} }) },
    commands: { executeCommand: async (id, ...args) => {
      asked.push([id, ...args]); if (id === 'rocketbrain.java.importFacts') return knows(args[1]); if (id === 'rocketbrain.desktop.refactoring.window') return settings.answer;
      if (id === EDIT) { const [{ edits, version }] = args; if (version !== document.version) return false; const place = ([line, character]) => document.offsetAt({ line, character }); write(edits.map(({ from, to, text: made }) => ({ at: place(from), end: place(to), text: made }))); return true; } return undefined;
    } } };
  const own = registerAutoImport(vscode, { hint: { candidates: async request => { asked.push(['candidates', request]); return { version: document.version, items: candidates.filter(item => !document.text.includes(`import ${item.candidates[0]};`)) }; } }, delay: 5, wait: async () => undefined });
  const settle = async () => { await new Promise(resolve => { setTimeout(resolve, 60); }); await own.settled(); };
  return { vscode, own, document, editor, write, tell, settle, asked, make, joins: () => asked.filter(([id]) => id === EDIT).map(([, request]) => request.joins) };
}
/** What a made-up inspector knows: the classes by their short names, and which of them the import lines bring. */
const classes = { List: 'java.util.List', Map: 'java.util.Map', Near: 'a.Near', Ledger: 'other.Ledger', Set: 'java.util.Set' };
const knows = text => { const body = text.replace(/^(?:package|import).*$/gmu, ''), lines = []; for (const [name, full] of Object.entries(classes)) if (new RegExp(`\\b${name}\\b`, 'u').test(body)) lines.push(text.includes(`import ${full};`) ? ['class', full] : ['lost', 't', name]); return lines; };
/** Copies a part of one file and pastes it into the window's. */
async function paste(window, source, range, at) {
  const from = window.make('/p/From.java', source), kept = new Map(), transfer = { get: type => kept.get(type), set: (type, item) => kept.set(type, item) }; window.vscode.workspace.textDocuments.push(from);
  window.own.provider.prepareDocumentPaste(from, [{ start: from.positionAt(range.start), end: from.positionAt(range.end) }], transfer); assert.equal(await window.own.provider.provideDocumentPasteEdits(window.document, [], transfer), undefined, 'the editor writes the text itself'); window.write([{ at, text: source.slice(range.start, range.end) }]); await new Promise(resolve => { setTimeout(resolve, 40); });
}

test('pasted code brings its imports along, in one step with the paste', async () => {
  const source = 'package a;\n\nimport java.util.List;\nimport java.util.Map;\n\nclass From {\n    List<String> names;\n    Map<String, String> more;\n}\n', target = 'package b;\n\nclass To {\n\n}\n';
  const window = fake(target, { knows }); await paste(window, source, part(source, 'List<String>', 'more;'), target.indexOf('{') + 2); await window.settle();
  assert.equal(window.document.text, 'package b;\n\nimport java.util.List;\nimport java.util.Map;\n\nclass To {\nList<String> names;\n    Map<String, String> more;\n}\n'); assert.deepEqual(window.joins(), [true]); window.own.dispose();
  // Never: nothing is kept with the copy.
  const never = fake(target, { knows, settings: { insertOnPaste: 'never' } }), kept = new Map(), from = never.make('/p/From.java', source); never.own.provider.prepareDocumentPaste(from, [{ start: from.positionAt(60), end: from.positionAt(90) }], { set: (type, item) => kept.set(type, item) }); assert.equal(kept.has(COPIED), false); never.own.dispose();
});

test('Ask lists the names first, and only those that stay chosen are imported', async () => {
  const source = 'package a;\n\nimport java.util.List;\nimport java.util.Map;\n\nclass From {\n    List<String> names;\n    Map<String, String> more;\n}\n', target = 'package b;\n\nclass To {\n\n}\n';
  for (const [answer, wanted] of [[{ action: 'refactor', values: { names: ['java.util.Map'] } }, ['java.util.Map']], [undefined, []]]) {
    const window = fake(target, { knows, settings: { insertOnPaste: 'ask', answer } }); await paste(window, source, part(source, 'List<String>', 'more;'), target.indexOf('{') + 2); await window.settle();
    const [, request] = window.asked.find(([id]) => id === 'rocketbrain.desktop.refactoring.window'); assert.equal(request.title, 'Select Classes to Import'); assert.deepEqual(request.items[1].rows.map(row => [row.label, row.on]), [['java.util.List', true], ['java.util.Map', true]]);
    assert.deepEqual([...window.document.text.matchAll(/^import (.*);$/gmu)].map(item => item[1]), wanted); window.own.dispose();
  }
});

test('text that was copied elsewhere, and other text, brings nothing', async () => {
  const target = 'package b;\n\nclass To {\n\n}\n', window = fake(target, { knows }); assert.equal(await window.own.provider.provideDocumentPasteEdits(window.document, [], { get: () => undefined }), undefined); window.write([{ at: 23, text: 'List<String> names;' }]); await window.settle(); assert.ok(!window.document.text.includes('import')); window.own.dispose();
});

const item = (line, character, name, ...candidates) => ({ line, character, end: character + name.length, name, candidates });
test('a name with one class is imported while one edits, but not under the caret, in a file that was only opened, or after Undo', async () => {
  const text = 'package demo;\n\nclass Two {\n    Ledger ledger;\n    List names;\n    Date when;\n}\n', settings = { unambiguous: true }, candidates = [item(3, 4, 'Ledger', 'other.Ledger'), item(4, 4, 'List', 'java.util.List'), item(5, 4, 'Date', 'java.util.Date', 'java.sql.Date')];
  const window = fake(text, { settings, knows, candidates, caret: [3, 10] }); window.tell(); await window.settle(); assert.equal(window.document.text, text, 'only opened');
  window.write([{ at: text.indexOf(' ledger;'), text: ' ' }]); await window.settle(); assert.ok(!window.document.text.includes('import'), 'the engine has not told about the new text yet'); window.tell(); await window.settle();
  assert.match(window.document.text, /import java\.util\.List;/u); assert.ok(!window.document.text.includes('import other.Ledger;'), 'one still writes this name'); assert.ok(!window.document.text.includes('Date;')); assert.deepEqual(window.joins(), [true]);
  // The caret goes elsewhere: no other change is needed.
  window.editor.selection.active = new window.vscode.Position(0, 0); window.tell(); await window.settle(); assert.match(window.document.text, /import java\.util\.List;\nimport other\.Ledger;|import other\.Ledger;\n\nimport java\.util\.List;/u);
  const undone = fake(text, { settings, knows, candidates }); undone.write([{ at: 12, text: ' ' }]); undone.write([{ at: 12, end: 13, text: '' }], 1); undone.tell(); await undone.settle(); assert.equal(undone.document.text, text); undone.write([{ at: 12, text: ' ' }]); undone.tell(); await undone.settle(); assert.ok(undone.document.text.includes('import')); undone.own.dispose(); window.own.dispose();
  const off = fake(text, { knows, candidates }); off.write([{ at: 12, text: ' ' }]); off.tell(); await off.settle(); assert.ok(!off.document.text.includes('import')); off.own.dispose();
});

test('imports that nothing needs go while one edits, but not while the file has errors', async () => {
  const text = 'package demo;\n\nimport java.util.Set;\nimport java.util.List;\n\nclass Four {\n    List names;\n}\n', settings = { optimize: true }, error = (code, line) => ({ severity: 0, code, range: { start: { line, character: 0 } } });
  const window = fake(text, { settings, knows }); window.tell(); await window.settle(); assert.equal(window.document.text, text); window.write([{ at: text.indexOf(' names'), text: ' ' }]); window.tell(); await window.settle(); assert.ok(!window.document.text.includes('Set')); assert.deepEqual(window.joins(), [true]); window.own.dispose();
  for (const [problems, goes] of [[[error('1610612976', 6)], false], [[error('268435846', 2)], true]]) { const other = fake(text, { settings, knows, problems }); other.write([{ at: text.indexOf(' names'), text: ' ' }]); other.tell(); await other.settle(); assert.equal(!other.document.text.includes('Set'), goes); other.own.dispose(); }
  // A name that nobody knows is an error as well, whatever the engine has told until now.
  const lost = fake(text.replace('List names;', 'List names;\n    Map more;'), { settings, knows }); lost.write([{ at: 13, text: ' ' }]); lost.tell(); await lost.settle(); assert.ok(lost.document.text.includes('Set')); lost.own.dispose();
});

test('the names of the IDE and those of the project are left out together', () => { const { vscode, own } = fake('class A { }', { settings: { exclude: ['java.awt'], project: ['org.x', 'java.awt'] } }); assert.deepEqual(excludedNames(vscode), ['java.awt', 'org.x']); own.dispose(); });

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
test('the inspector tells what the names of real files mean', withEngine, async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-paste-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } }), modules = [{ level: 21, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }];
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const source = SOURCE.replace('Near> near;', 'Near> near;\n    Entry entry;').replace('import java.util.Map;', 'import java.util.Map;\nimport java.util.Map.Entry;'), target = 'package b;\n\nclass To {\n    @\n}\n';
  for (const [name, text] of [['a/From.java', source], ['a/Near.java', 'package a;\n\npublic class Near { }\n'], ['b/To.java', target]]) { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); }
  const facts = (name, text) => live.imports({ path: path.join(root, name), text, modules }), all = part(source, 'List<String>', 'self;'), names = copiedNames(source, [all], await facts('a/From.java', source));
  assert.deepEqual(names.map(one => one.full).sort(), ['a.Near', 'java.util.Collections.emptyList', 'java.util.List', 'java.util.Map', 'java.util.Map.Entry'], 'its own class is left out');
  const code = source.slice(all.start, all.end), now = target.replace('@', () => code), lacked = lackedNames(now, [{ start: target.indexOf('@'), end: target.indexOf('@') + code.length }], await facts('b/To.java', now), names);
  assert.deepEqual(lacked.imports.map(one => `${one.isStatic ? 'static ' : ''}${one.name}`).sort(), ['a.Near', 'java.util.List', 'java.util.Map', 'java.util.Map.Entry', 'static java.util.Collections.emptyList']); assert.deepEqual(lacked.full, []);
});
