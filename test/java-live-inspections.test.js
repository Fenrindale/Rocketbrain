'use strict';

// The Java inspections of the open files (src/inspections/java-live.js). The tests that read Java use the engine of an installed app:
// ROCKETBRAIN_ENGINE_EXTENSION=<…/resources/app/extensions/rocketbrain>. The others work with a stand-in for the inspector.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { problemTable } = require('../src/inspections/checks');
const { InspectedFile, suppressStatement, suppressTag } = require('../src/inspections/inspection-run');
const { ACT, OFFERS, TAKE, checksOf, registerLiveInspections } = require('../src/inspections/java-live');
const { Superseded, readInspection } = require('../src/inspections/java-inspector');
const { PROJECT_DEFAULT, inspections: catalog, newProfile, toolState } = require('../src/inspections/profile');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
const uri = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href }), wait = time => new Promise(resolve => { setTimeout(resolve, time); });
async function until(check, time = 120_000) { const end = Date.now() + time; for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen.'); await wait(20); } }

class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class Kind { constructor(value) { this.value = value; } contains(other) { return other.value === this.value || other.value.startsWith(`${this.value}.`); } }
/** The parts of VS Code, of the Java engine and of the profile that the live inspections use. */
function world(t, files, { profile = newProfile(PROJECT_DEFAULT), create, delay = 10, settings = {}, compliance = '21' } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-'))), at = name => path.join(root, ...name.split('/'));
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); }
  const events = {}, on = name => run => { (events[name] ??= []).push(run); return { dispose() {} }; }, fire = (name, value) => { for (const run of events[name] ?? []) run(value); };
  const commands = new Map(), ran = [], said = [], found = new Map(), documents = new Map(), visible = [], changed = [], state = { mode: 'java' };
  const open = file => {
    const id = file.toLowerCase(); if (documents.has(id)) return documents.get(id); let text = fs.readFileSync(file, 'utf8');
    const document = { uri: uri(file), languageId: 'java', version: 1, isClosed: false, getText: () => text, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character,
      positionAt: offset => new Position(text.slice(0, offset).split('\n').length - 1, offset - text.lastIndexOf('\n', offset - 1) - 1), save: () => { fs.writeFileSync(file, text); fire('save', document); },
      set(value) { text = value; document.version++; fire('change', { document, contentChanges: [{}] }); } };
    documents.set(id, document); return document;
  };
  const vscode = { Uri: { file: uri, parse: text => uri(fileURLToPath(text)) }, Position, Range, Selection: Range, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, CodeActionKind: { QuickFix: new Kind('quickfix'), RefactorRewrite: new Kind('refactor.rewrite') }, env: { clipboard: { writeText: async text => { state.copied = text; } } }, CodeActionTriggerKind: { Invoke: 1, Automatic: 2 }, CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    WorkspaceEdit: class { constructor() { this.parts = []; } replace(file, range, text) { this.parts.push({ file: file.fsPath, range, text }); } }, RelativePattern: class { constructor(base, pattern) { this.base = base.fsPath; this.pattern = pattern; } },
    languages: { createDiagnosticCollection: () => ({ set: (file, list) => found.set(file.toString(), list), delete: file => found.delete(file.toString()), dispose() {} }), registerCodeActionsProvider: () => ({ dispose() {} }) },
    window: { get visibleTextEditors() { return visible; }, onDidChangeVisibleTextEditors: on('visible'), showTextDocument: async document => { const editor = { document }; state.editor = editor; return editor; }, showErrorMessage: text => { said.push(text); } },
    workspace: { isTrusted: true, name: 'shop', getConfiguration: section => ({ get: key => settings[`${section}.${key}`] }), workspaceFolders: [{ name: 'shop', uri: uri(root) }], get textDocuments() { return [...documents.values()]; }, openTextDocument: async file => open(file.fsPath), findFiles: async () => [],
      onDidChangeTextDocument: on('change'), onDidCloseTextDocument: on('close'), onDidSaveTextDocument: on('save'),
      applyEdit: async edit => { const document = open(edit.parts[0].file); let text = document.getText(); for (const part of edit.parts.map(item => ({ start: document.offsetAt(item.range.start), end: document.offsetAt(item.range.end), text: item.text })).sort((a, b) => b.start - a.start || b.end - a.end)) text = text.slice(0, part.start) + part.text + text.slice(part.end); document.set(text); return true; } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...args) => { ran.push([id, ...args]); return id === 'rocketbrain.project.findModules' ? [{ name: 'shop', folder: root }] : id === 'rocketbrain.desktop.refactoring.choose' ? state.chosen : undefined; } } };
  const java = { start: async () => {}, projectSdks: { list: () => [] }, requestWorkspaceCommand: async () => ({ classpaths: [] }), workbench: { onDidChange: on('build'), refresh: async () => ({ projects: [{ id: 'p', root, name: 'shop', uri: 'x', compliance, jdk: engine?.javaHome, outputRoots: [], libraries: [], sourceRoots: [{ path: at('src'), scope: 'main' }] }] }) } };
  const active = () => ({ order: [], tools: Object.fromEntries(catalog('java').filter(row => problemTable()[`own:${row.id}`]).map(row => [row.id, toolState(profile, row)])) });
  const inspections = { mode: () => state.mode, active, ready: Promise.resolve(), onDidChange: on('profile'), filesInScopes: async () => ({}), takeOver() {}, turnOff: async id => { changed.push([id, 'off']); }, setLevel: async (id, level) => { changed.push([id, level]); } };
  const part = registerLiveInspections({ subscriptions: [], globalStorageUri: uri(path.join(os.tmpdir(), 'rb-inspector-of-tests')) }, vscode, { java, inspections, delay, engine: () => engine, output: { appendLine: text => said.push(text) }, ...create ? { create } : {} });
  t.after(async () => { part.dispose(); await wait(200); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const show = name => { const document = open(at(name)); visible.splice(0, visible.length, { document }); fire('visible'); return document; };
  const problems = document => found.get(document.uri.toString())?.map(item => `${item.range.start.line + 1} ${item.code}`);
  const place = (document, text, by = 0) => document.positionAt(document.getText().indexOf(text) + by);
  const actions = async (document, text, by = 0, triggerKind = 1) => { const point = place(document, text, by); return part.provider.provideCodeActions(document, new Range(point, point), { triggerKind }); };
  return { root, at, part, vscode, commands, open, show, fire, ran, said, changed, state, problems, actions, place, act: request => commands.get(ACT)(request), taken: () => ran.filter(([id]) => id === TAKE).map(([, , value]) => value) };
}
const applied = async (view, document, action) => { await view.vscode.workspace.applyEdit(action.edit); return document.getText(); };

const SHOP = `package shop;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class Shop {
    private int kept = 2;
    private final List<String> names = new ArrayList<String>();

    public boolean isFull(String text, int by) {
        int unused = 3;
        String copy = new String(text);
        if (names.size() == 0) {
            return copy.equals("");
        }
        return kept > 1;
    }

    public void lost() {
        System.out.println(names);
    }
}
`;

test('an open file is inspected as it is typed, with what other files use', withEngine, async t => {
  const view = world(t, { 'src/shop/Shop.java': SHOP, 'src/shop/Desk.java': 'package shop;\n\npublic class Desk {\n    public static void main(String[] args) {\n        System.out.println(new Shop().isFull("a", 1));\n    }\n}\n' }), shop = view.show('src/shop/Shop.java');
  await until(() => view.problems(shop)?.includes('20 unused'));
  assert.deepEqual(view.problems(shop), ['5 UNUSED_IMPORT', '8 FieldMayBeFinal', '8 FieldCanBeLocal', '9 Convert2Diamond', '11 unused', '12 unused', '13 StringOperationCanBeSimplified', '14 SizeReplaceableByIsEmpty', '15 StringEqualsEmptyString', '20 unused']);
  assert.deepEqual(view.taken(), [true], 'the warnings of the engine leave the file'); assert.deepEqual(view.said, []);

  const titles = async (...place) => (await view.actions(shop, ...place)).map(item => item.title);
  assert.deepEqual(await titles('names.size', 8), ["Replace with 'isEmpty()'", "Remove braces from 'if' statement", 'Cleanup code']); assert.deepEqual(await titles('unused =', 1), ["Remove local variable 'unused'"]); assert.deepEqual(await titles('kept = 2', 1), ["Make 'kept' 'final'", "Convert field to local variable in method 'isFull'", 'Cleanup code']);
  assert.deepEqual(await titles('int by', 5), ['Create field for parameter', 'Rename to ignored', "Safe delete 'by'"]); assert.deepEqual(await titles('lost()', 1), ["Safe delete 'lost()'"]); assert.deepEqual(await titles('return kept', 2), []);
  // The text that isn't saved counts, and a file with a syntax error keeps what it had.
  const [fix] = await view.actions(shop, 'names.size', 8); assert.deepEqual(fix.diagnostics.map(item => [item.source, item.code]), [['Rocketbrain', 'SizeReplaceableByIsEmpty']]); assert.match(await applied(view, shop, fix), /if \(names\.isEmpty\(\)\) \{/u);
  await until(() => !view.problems(shop).includes('14 SizeReplaceableByIsEmpty')); const whole = shop.getText(), before = view.problems(shop);
  shop.set(whole.replace('return kept > 1;', 'return kept > ;')); await view.part.inspect(shop); await wait(100); assert.deepEqual(view.problems(shop), before);
  shop.set(whole.replace('return kept > 1;', 'lost(); return kept > 1;')); await until(() => !view.problems(shop).includes('20 unused'), 60_000);

  // Another file begins to use the method.
  shop.set(whole); await until(() => view.problems(shop).includes('20 unused')); const desk = view.open(view.at('src/shop/Desk.java')); desk.set(desk.getText().replace('System.out', 'new Shop().lost();\n        System.out'));
  await wait(5200); desk.save(); await until(async () => { if (!view.problems(shop).includes('20 unused')) return true; await wait(1500); desk.save(); return false; }, 60_000);
});

test('the bulb hears of what Alt+Enter lists beside the rows of the engine', withEngine, async t => {
  const view = world(t, { 'src/Sum.java': 'public class Sum {\n    int two(int a, int b) {\n        int c = a + b;\n        return 1;\n    }\n}\n' }), file = view.show('src/Sum.java');
  const titles = async (text, by, triggerKind) => { const point = view.place(file, text, by); return (await view.part.intentions.provideCodeActions(file, new Range(point, point), { triggerKind })).map(item => item.title); };
  for (const [text, by, title] of [['a + b', 2, "Flip '+'"], ['return 1', 7, 'Introduce local variable'], ['public', 2, "Make 'Sum' package-private"]]) { const own = await titles(text, by, 2); assert.ok(own.includes(title), `${text}: ${own}`); assert.deepEqual(own, await titles(text, by, 1)); }
  assert.deepEqual(await titles('}\n}', 1, 2), [], 'nothing can be done behind the method');
});

test('a problem is kept quiet where the submenu says, and all problems of an inspection are fixed', withEngine, async t => {
  const view = world(t, { 'src/shop/Shop.java': SHOP }), shop = view.show('src/shop/Shop.java'), address = shop.uri.toString(); await until(() => view.problems(shop)?.includes('20 unused'));
  const about = async (id, text, by) => { const { line, character: column } = view.place(shop, text, by); return view.act({ do: 'about', uri: address, id, line, column }); }, rows = value => value.places.map(([where]) => where);
  const local = await about('unused', 'unused =', 1); assert.equal(local.all, true); assert.deepEqual(rows(local), ['statement', 'comment', 'member', 'class', 'all']);
  assert.deepEqual((await about('unused', 'int by', 5)).places.map(([, title]) => title), ['Suppress for parameter', 'Suppress for method', 'Suppress for class', 'Suppress all inspections for class']);
  assert.deepEqual(rows(await about('SizeReplaceableByIsEmpty', 'names.size', 8)), ['statement', 'member', 'class', 'all']); assert.deepEqual((await about('FieldMayBeFinal', 'kept = 2', 1)).places[0], ['member', 'Suppress for field']);
  assert.deepEqual(await about('UNUSED_IMPORT', 'java.util.Map', 12).then(value => value.places), []);

  for (const [id, text, by, where, wanted] of [['unused', 'unused =', 1, 'statement', /^ {8}@SuppressWarnings\("unused"\)\n {8}int unused = 3;$/mu], ['unused', 'unused =', 1, 'comment', /^ {8}\/\/noinspection unused\n {8}int unused = 3;$/mu], ['unused', 'int by', 5, 'parameter', /text, @SuppressWarnings\("unused"\) int by\)/u],
    ['SizeReplaceableByIsEmpty', 'names.size', 8, 'statement', /^ {8}\/\/noinspection SizeReplaceableByIsEmpty\n {8}if \(names/mu], ['unused', 'lost()', 1, 'member', /^ {4}@SuppressWarnings\("unused"\)\n {4}public void lost/mu], ['FieldMayBeFinal', 'kept = 2', 1, 'class', /^@SuppressWarnings\("FieldMayBeFinal"\)\npublic class/mu], ['unused', 'lost()', 1, 'all', /^@SuppressWarnings\("ALL"\)\npublic class/mu]]) {
    const { start } = await about(id, text, by), count = () => view.problems(shop).filter(item => item.endsWith(` ${id}`)).length, before = count(); await view.act({ do: 'suppress', uri: address, id, start, where }); assert.match(shop.getText(), wanted, where);
    await view.part.inspect(shop); await until(() => count() < before); shop.set(SHOP); await view.part.inspect(shop); await until(() => count() === before);
  }
  await view.act({ do: 'fixAll', uri: address, id: 'SizeReplaceableByIsEmpty' }); assert.match(shop.getText(), /if \(names\.isEmpty\(\)\)/u); assert.deepEqual(view.said, []);
  const { start } = await about('unused', 'lost()', 1); await view.act({ do: 'delete', uri: address, start }); assert.deepEqual(view.ran.at(-1), ['rocketbrain.java.safeDelete']); assert.deepEqual(view.state.editor.selection.start, view.place(shop, 'lost()'));
});

test('a fix is offered without a mark when the profile says so', withEngine, async t => {
  const profile = newProfile(PROJECT_DEFAULT), tool = level => ({ on: true, level, highlight: '', rest: true, scopes: [], kept: [] }); Object.assign(profile.tools, { SizeReplaceableByIsEmpty: tool('INFORMATION'), UNUSED_IMPORT: tool('INFORMATION'), FieldMayBeFinal: tool('WEAK WARNING') });
  const view = world(t, { 'src/shop/Shop.java': SHOP }, { profile }), shop = view.show('src/shop/Shop.java'); await until(() => view.problems(shop)?.includes('20 unused'));
  assert.ok(!view.problems(shop).some(item => /SizeReplaceable|UNUSED_IMPORT/u.test(item))); assert.deepEqual((await view.actions(shop, 'names.size', 8)).map(item => item.title), ["Replace with 'isEmpty()'", "Remove braces from 'if' statement", 'Cleanup code']); assert.equal((await view.actions(shop, 'java.util.Map', 12)).length, 1);
});

/** An inspector that answers what a test tells it. */
function standIn(answers) {
  const asked = []; let options;
  return { asked, ready: () => options.onReady(), create: value => { options = value; return { dispose() {}, inspect: (request, onPart) => new Promise((resolve, reject) => { asked.push(request); const step = answers.shift(); if (!step) { asked.hold = { resolve, reject }; return; } if (step.error) { reject(step.error); return; } if (step.part) onPart(readInspection([...step.part, 'end'])); resolve({ isBroken: false, isLater: false, ...readInspection([...step.lines ?? [], 'end']), ...step.more }); }) }; } };
}
const CODE = 'class A {\n    int one;\n    int two;\n}\n', first = ['in\t0', 'problem\tFieldMayBeFinal\t18\t21\t\t0\tFirst'], second = ['in\t0', 'problem\tunused\t31\t34\t\t0\tSecond'];

test('the first part shows at once, and the second when the project is known', async t => {
  const inspector = standIn([{ part: first, more: { isLater: true } }, { part: first, lines: second }, { part: ['in\t0'], lines: second }]), view = world(t, { 'src/A.java': CODE }, { create: inspector.create }), file = view.show('src/A.java');
  await until(() => view.problems(file)); assert.deepEqual(view.problems(file), ['2 FieldMayBeFinal']);
  inspector.ready(); await until(() => view.problems(file).length === 2); assert.deepEqual(view.problems(file), ['2 FieldMayBeFinal', '3 unused']);
  // A line above moves what the project said until it is asked again.
  file.set(`// A\n${CODE}`); await until(() => inspector.asked.length === 3); assert.equal(inspector.asked[2].text, `// A\n${CODE}`); assert.ok(inspector.asked[2].modules[0].sources.length); await until(() => view.problems(file).length === 1);
});

test('the cleanup of an open file works on its text until nothing more is found, and leaves the document alone', async t => {
  const wanted = { order: [], tools: Object.fromEntries(['FieldMayBeFinal', 'unused'].map(id => [id, { on: true, level: 'WARNING', rest: true, scopes: [] }])) };
  const inspector = standIn([{ part: first }, { part: [...first, 'fix\tMake it final', 'edit\t14\t14\tfinal '] }, { part: ['in\t0'] }]), view = world(t, { 'src/A.java': CODE, 'other/B.java': CODE }, { create: inspector.create }), file = view.show('src/A.java');
  await until(() => view.problems(file)); const edits = await view.part.cleanup(file, wanted); assert.deepEqual(edits, [[CODE.indexOf('int'), CODE.indexOf('int'), 'final ']]); assert.equal(file.getText(), CODE); assert.equal(inspector.asked[1].isApart, true); assert.equal(inspector.asked[2].text, CODE.replace('int', 'final int')); assert.deepEqual(inspector.asked[1].checks.slice(0, 2), ['FieldMayBeFinal', 'unused']);
  const count = inspector.asked.length; assert.deepEqual(await view.part.cleanup(view.open(view.at('other/B.java')), wanted), [], 'not a source of the project'); assert.deepEqual(await view.part.cleanup(file, { order: [], tools: {} }), []); assert.equal(inspector.asked.length, count);
});

test('the cleanup of an open file with the engine: the whole text, a selection, and a text that cannot be read', withEngine, async t => {
  const text = `package shop;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class Desk {
    private final List<String> names = new ArrayList<String>();

    public boolean isFull() {
        return names.size() == 0 ? true : false;
    }

    int[] left(int right[]) {
        return right;
    }
}
`, view = world(t, { 'src/shop/Desk.java': text }), desk = view.show('src/shop/Desk.java'), { newProfile: fresh } = require('../src/inspections/profile'), { wantedTools } = require('../src/inspections/inspection-run'), wanted = wantedTools(fresh(PROJECT_DEFAULT), 'java', { cleanup: true });
  const clean = async within => (await view.part.cleanup(desk, wanted, { within })).reverse().reduce((now, [start, end, words]) => now.slice(0, start) + words + now.slice(end), desk.getText());
  await until(() => view.problems(desk)?.length); const all = await until(async () => { const now = await clean(); return now !== text && now; }); assert.match(all, /java\.util\.Map/u, 'imports are not its work'); assert.match(all, /return names\.size\(\) == 0;/u); assert.match(all, /left\(int\[\] right\)/u); assert.equal(desk.getText(), text);
  const from = text.indexOf('public boolean'), part = await clean([from, text.indexOf('int[] left')]); assert.match(part, /return names\.size\(\) == 0;/u); assert.match(part, /int right\[\]/u);
  desk.set(text.replace('return right;', 'return right')); assert.deepEqual(await view.part.cleanup(desk, wanted), []);
});

test('only what the profile switches on is asked for, and only for shown Java files of the project', async t => {
  const profile = newProfile(PROJECT_DEFAULT); profile.tools.unused = { on: false, level: 'WARNING', highlight: '', rest: false, scopes: [], kept: [] };
  const inspector = standIn([{ part: first }]), view = world(t, { 'src/A.java': CODE, 'other/B.java': CODE }, { profile, create: inspector.create }); view.show('src/A.java'); await until(() => inspector.asked.length);
  assert.ok(inspector.asked[0].checks.includes('FieldMayBeFinal')); assert.ok(!inspector.asked[0].checks.includes('unused')); assert.ok(inspector.asked[0].names.some(([code, id]) => /^\d+$/u.test(code) && id === 'UNUSED_IMPORT'), 'what the engine finds under its own numbers'); assert.equal(inspector.asked[0].options['org.eclipse.jdt.core.compiler.problem.unusedLocal'], 'ignore');
  view.show('other/B.java'); await wait(80); assert.equal(inspector.asked.length, 1);
  const at = { tools: { UNUSED_IMPORT: { on: true, level: 'INFORMATION', rest: true, scopes: [] } } }; assert.equal(checksOf(at).options['org.eclipse.jdt.core.compiler.problem.unusedImport'], 'warning', 'the fix is wanted without a mark');
});

test('the warnings of the engine come back when the inspector fails or Database mode begins', async t => {
  const inspector = standIn([{ part: first }, { error: Error('It broke.') }, { part: first }]), view = world(t, { 'src/A.java': CODE }, { create: inspector.create }), file = view.show('src/A.java'); await until(() => view.problems(file)); assert.deepEqual(view.taken(), [true]);
  file.set(`${CODE}\n`); await until(() => view.taken().length === 2); assert.deepEqual(view.taken(), [true, false]); assert.equal(view.problems(file), undefined); assert.match(view.said.join(), /It broke/u);
  file.set(`${CODE}\n\n`); await until(() => view.taken().length === 3); view.state.mode = 'database'; view.fire('profile'); await until(() => view.taken().length === 4); assert.equal(view.taken().at(-1), false); assert.equal(view.problems(file), undefined);
  assert.equal(await view.act({ do: 'disable', id: 'unused' }), undefined); await view.act({ do: 'quiet', id: 'unused' }); assert.deepEqual(view.changed, [['unused', 'off'], ['unused', 'INFORMATION']]);
});

test('what else can be done at the caret is told to the bulb as well as to Alt+Enter', async t => {
  const places = [], list = [{ title: "Split into declaration and assignment", edits: [[14, 21, 'int one, more']] }, { title: 'Copy string literal text to the clipboard', edits: [], copied: 'a\tb' }], inspector = standIn([{ part: first }]);
  const view = world(t, { 'src/A.java': CODE }, { create: value => ({ ...inspector.create(value), offers: async (request, at) => { places.push([path.basename(request.path), request.text, at, request.modules[0].sources.length]); return list; } }) }), file = view.show('src/A.java'), range = new Range(new Position(1, 8), new Position(1, 8)), ask = more => view.part.intentions.provideCodeActions(file, range, { triggerKind: 1, ...more });
  range.contains = () => true; assert.deepEqual(await ask({ only: new Kind('source') }), []); assert.deepEqual(places, []);
  // The bulb asks by itself when the caret rests. Without these rows it would be dark where Alt+Enter has some.
  const seen = actions => actions.map(({ title, kind, edit, command }) => ({ title, kind: kind.value, edit: edit?.parts, command })), byItself = await ask({ triggerKind: 2 }); assert.deepEqual(byItself.map(action => action.title), list.map(offer => offer.title)); assert.deepEqual(places.splice(0), [['A.java', CODE, 18, 1]]);
  const [split, copy] = await ask(); assert.deepEqual(seen([split, copy]), seen(byItself)); assert.deepEqual(places, [['A.java', CODE, 18, 1]]); assert.equal(split.kind.value, 'refactor.rewrite'); assert.equal(await applied(view, file, split), CODE.replace('int one', 'int one, more')); assert.equal(copy.edit, undefined); await view.act(copy.command.arguments[0]); assert.equal(view.state.copied, 'a\tb');
  // A value is taken out by the refactoring, and the ways to write something stand in a list that shows them in the text.
  list.splice(0, 2, { title: 'Introduce local variable', edits: [[4, 4, 'int b = ']], value: [4, 6] }, { title: 'Change access modifier', edits: [], ways: [{ name: 'public', isNow: false, edits: [[0, 0, 'public ']] }, { name: 'package-private', isNow: true, edits: [] }] });
  // The editor does not get the arguments of a command, so the lines it will change are asked for by the title.
  const [introduce, modifier] = await ask(), preview = title => view.act({ do: 'preview', uri: file.uri.toString(), title }); assert.equal(introduce.edit, undefined); assert.deepEqual(introduce.command.arguments, [{ do: 'introduce', uri: file.uri.toString(), version: file.version, start: 4, end: 6 }]);
  assert.deepEqual(await preview('Introduce local variable'), [{ range: { startLineNumber: 1, startColumn: 5, endLineNumber: 1, endColumn: 5 }, text: 'int b = ' }]); assert.equal(await preview('Change access modifier'), undefined); assert.equal(await view.act({ do: 'preview', uri: 'file:///other/B.java', title: 'Introduce local variable' }), undefined); view.ran.length = 0; await view.act(introduce.command.arguments[0]); assert.deepEqual(view.ran.map(([id]) => id), ['rocketbrain.java.extractVariable']);
  const now = file.getText(); view.state.chosen = 0; view.ran.length = 0; await view.act(modifier.command.arguments[0]); const [[, asked]] = view.ran; assert.deepEqual([asked.now, asked.plain, asked.rows.map(row => row.label)], [1, true, ['public', 'package-private']]); assert.equal(file.getText(), `public ${now}`); assert.equal(await preview('Introduce local variable'), undefined, 'the lines of another text'); const [, again] = await ask(); view.state.chosen = 1; await view.act(again.command.arguments[0]); assert.equal(file.getText(), `public ${now}`, 'what is there already');
  // An answer for an older text is of no use.
  const late = ask(); file.set(`${CODE}\n`); assert.deepEqual(await late, []); view.state.mode = 'database'; assert.deepEqual(await ask(), []);
});

test('the lines an offer will change stay known while the bulb asks about another file', async t => {
  const offers = { 'A.java': [4, 4, 'int a = '], 'B.java': [8, 8, 'int b = '] }, inspector = standIn([{ part: first }, { part: first }]);
  const view = world(t, { 'src/A.java': CODE, 'src/B.java': CODE }, { create: value => ({ ...inspector.create(value), offers: async request => [{ title: 'Introduce local variable', edits: [offers[path.basename(request.path)]], value: [4, 6] }] }) });
  const one = view.show('src/A.java'), other = view.open(view.at('src/B.java')), point = new Position(1, 8), ask = (file, triggerKind) => view.part.intentions.provideCodeActions(file, Object.assign(new Range(point, point), { contains: () => true }), { triggerKind });
  const preview = async file => (await view.act({ do: 'preview', uri: file.uri.toString(), title: 'Introduce local variable' }))?.[0].text;
  await ask(one, 1); await ask(other, 2); assert.deepEqual([await preview(one), await preview(other)], ['int a = ', 'int b = ']);
  view.fire('close', other); assert.deepEqual([await preview(one), await preview(other)], ['int a = ', undefined], 'nothing of a closed file is kept');
});

test('command completion asks for the text without its dots, and takes what it was offered', async t => {
  // Type.. behind the first field: the problems were found in this text, but their places are asked for without the dots.
  const typed = CODE.replace('one;', 'one..;'), places = [], list = [{ title: 'Split into declaration and assignment', edits: [[14, 22, 'int one;\n    one = 1;']] }], types = [{ start: 14, end: 21, type: 'void' }, { start: 10, end: 30, type: 'int' }];
  const found = ['in\t0', 'problem\tFieldMayBeFinal\t18\t21\t\t0\tFirst', "fix\tMake 'one' final", 'edit\t14\t14\tfinal ', 'problem\tunused\t33\t36\t\t0\tSecond', 'fix\tRemove it', 'edit\t29\t37\t'], inspector = standIn([{ part: found }]);
  const profile = newProfile(PROJECT_DEFAULT); profile.tools.unused = { on: true, level: 'INFORMATION', highlight: '', rest: true, scopes: [], kept: [] };
  const view = world(t, { 'src/A.java': typed }, { profile, create: value => ({ ...inspector.create(value), offers: async (request, at) => { places.push([request.text, at]); return list; }, types: async (request, at) => { places.push([request.text, at, 'types']); return types; } }) }), file = view.show('src/A.java'); await until(() => view.problems(file));
  const offers = (more, text = CODE) => view.commands.get(OFFERS)(file.uri, text, { at: 21, from: 14, to: 22, ...more }), first = await offers();
  assert.deepEqual(first, { isVoid: false, offers: [{ title: "Make 'one' final", isProblem: true, edits: [[14, 14, 'final ']] }, list[0]] }); assert.deepEqual(places.splice(0), [[CODE, 21]]);
  const second = await offers({ from: 27, to: 35, isCall: true }); assert.deepEqual([second.isVoid, second.offers[0]], [true, { title: 'Remove it', isProblem: false, edits: [[23, 36, '']] }], 'with its line'); assert.deepEqual(places.splice(0), [[CODE, 21], [CODE, 21, 'types']]);
  assert.deepEqual((await offers({ at: 30, isCall: true })).isVoid, false, 'another expression ends there'); assert.deepEqual(view.problems(file), ['2 FieldMayBeFinal'], 'what was found stays');
  // The dots are gone when it is taken.
  file.set(CODE); await view.act({ do: 'take', uri: file.uri.toString(), offer: first.offers[1] }); assert.equal(file.getText(), CODE.replace('int one;', 'int one;\n    one = 1;'));
  file.set(CODE); await view.act({ do: 'take', uri: file.uri.toString(), offer: { title: 'Copy it', edits: [], copied: 'text' } }); assert.equal(view.state.copied, 'text'); assert.equal(file.getText(), CODE);
  view.ran.length = 0; await view.act({ do: 'take', uri: file.uri.toString(), offer: { title: "Safe delete 'two'", removed: 31 } }); assert.deepEqual([view.ran.map(([id]) => id), file.offsetAt(view.state.editor.selection.start)], [['rocketbrain.java.safeDelete'], 31]);
  assert.equal(await view.commands.get(OFFERS)(uri(view.at('src/Other.java')), CODE, { at: 0, from: 0, to: 0 }), undefined); view.vscode.workspace.isTrusted = false; assert.equal(await offers(), undefined);
});

test('Type Info asks the inspector for the expressions at the caret of the text as it is', async t => {
  const places = [], inspector = standIn([{ part: first }]); let answer = [{ start: 4, end: 6, type: 'int' }];
  const view = world(t, { 'src/A.java': CODE }, { create: value => ({ ...inspector.create(value), types: async (request, at) => { places.push([path.basename(request.path), request.text, at, request.modules[0].sources.length]); return answer; } }) }), file = view.show('src/A.java');
  const at = new Position(0, 5), editor = { document: file, selection: { isEmpty: true, active: at, start: at, end: at } }; view.vscode.window.activeTextEditor = editor; view.ran.length = 0;
  await view.commands.get('rocketbrain.java.typeInfo')(); assert.deepEqual(places, [['A.java', CODE, 5, 1]]); assert.deepEqual(view.ran.filter(([id]) => /Hint$/u.test(id)), [['rocketbrain.desktop.typeHint', { text: 'int', line: 1, column: 6 }]]);
  assert.deepEqual([file.offsetAt(editor.selection.start), file.offsetAt(editor.selection.end)], [6, 4], 'the caret stands at the start');
  answer = []; view.ran.length = 0; editor.selection = { isEmpty: true, active: at, start: at, end: at }; await view.commands.get('rocketbrain.java.typeInfo')(); assert.deepEqual(view.ran.filter(([id]) => /Hint$/u.test(id)), [['rocketbrain.desktop.editorHint', { lines: ['No expression found'] }]]);
});

test('an answer for an older text is not shown', async t => {
  const inspector = standIn([]), view = world(t, { 'src/A.java': CODE }, { create: inspector.create }), file = view.show('src/A.java'); await until(() => inspector.asked.hold); const { reject } = inspector.asked.hold; inspector.asked.hold = undefined;
  file.set(`${CODE}\n`); await until(() => inspector.asked.hold); reject(new Superseded()); await wait(30); assert.equal(view.problems(file), undefined); assert.deepEqual(view.said, []);
  inspector.asked.hold.resolve({ ...readInspection([...second, 'end']) }); await until(() => view.problems(file)); assert.deepEqual(view.problems(file), ['3 unused']);
});

test('a comment for a statement joins the one that stands there', () => {
  const file = new InspectedFile('A.java', 'void a() {\r\n    //noinspection unused\r\n    int b = 1; c();\r\n}\r\n'), done = (start, declares, id, comment) => { const [from, to, text] = suppressStatement(file, { start, declares }, id, comment); return file.text.slice(0, from) + text + file.text.slice(to); };
  const b = file.text.indexOf('int b'), c = file.text.indexOf('c();');
  assert.equal(done(b, true, 'Other', true), file.text.replace('unused', 'unused,Other')); assert.equal(suppressStatement(file, { start: b, declares: true }, 'unused', true), undefined);
  assert.equal(done(b, true, 'Other'), file.text.replace('    int b', '    @SuppressWarnings("Other")\r\n    int b')); assert.equal(done(c, false, 'Other'), file.text.replace('c();', '\r\n    //noinspection Other\r\n    c();'));
});

test('without the annotation a comment keeps a problem quiet, and the engine reads it', withEngine, async t => {
  for (const [compliance, tag] of [['21', String.raw`/\*\* @noinspection NAME \*/`], ['25', '/// @noinspection NAME']]) {
    const view = world(t, { 'src/shop/Shop.java': SHOP }, { compliance, settings: { 'rocketbrain.java.suppressWithAnnotation': false } }), shop = view.show('src/shop/Shop.java'), address = shop.uri.toString(); await until(() => view.problems(shop)?.includes('20 unused'));
    const about = async (id, text, by) => { const { line, character: column } = view.place(shop, text, by); return view.act({ do: 'about', uri: address, id, line, column }); }, rows = value => value.places.map(([where]) => where);
    // The rows that only an annotation can do are gone.
    assert.deepEqual(rows(await about('unused', 'unused =', 1)), ['statement', 'member', 'class', 'all']); assert.deepEqual(rows(await about('unused', 'int by', 5)), ['member', 'class', 'all']);
    const lines = (indent, name, next) => new RegExp(`^ {${indent}}${tag.replace('NAME', name)}\\n {${indent}}${next}`, 'mu');
    for (const [id, text, by, where, wanted] of [['unused', 'unused =', 1, 'statement', /^ {8}\/\/noinspection unused\n {8}int unused = 3;$/mu], ['unused', 'lost()', 1, 'member', lines(4, 'unused', 'public void lost')], ['FieldMayBeFinal', 'kept = 2', 1, 'class', new RegExp(`^${tag.replace('NAME', 'FieldMayBeFinal')}\\npublic class`, 'mu')], ['unused', 'lost()', 1, 'all', new RegExp(`^${tag.replace('NAME', 'ALL')}\\npublic class`, 'mu')]]) {
      const { start } = await about(id, text, by), count = () => view.problems(shop).filter(item => item.endsWith(` ${id}`)).length, before = count(); await view.act({ do: 'suppress', uri: address, id, start, where }); assert.match(shop.getText(), wanted, where);
      await view.part.inspect(shop); await until(() => count() < before, 30_000).catch(() => assert.fail(`${compliance} ${where}: the engine does not read it`)); shop.set(SHOP); await view.part.inspect(shop); await until(() => count() === before);
    }
  }
});

test('the comment joins the documentation that is there', () => {
  const put = (text, level, id = 'New', end = '\n') => { const at = text.indexOf('void a'), file = new InspectedFile('A.java', text.replaceAll('\n', end)), from = file.text.indexOf('void a'), edit = suppressTag(file, { from, start: from + 5 }, id, level); assert.ok(at >= 0); return edit && file.text.slice(0, edit[0]) + edit[2] + file.text.slice(edit[1]); };
  assert.equal(put('class A {\n    void a() {}\n}', 25), 'class A {\n    /// @noinspection New\n    void a() {}\n}'); assert.equal(put('class A {\n    void a() {}\n}', 17, 'New', '\r\n'), 'class A {\r\n    /** @noinspection New */\r\n    void a() {}\r\n}');
  assert.equal(put('    /**\n     * Text.\n     */\n    void a() {}', 25), '    /**\n     * Text.\n     * @noinspection New\n     */\n    void a() {}'); assert.equal(put('    /** Text. */\n    void a() {}', 25), '    /** Text.\n     * @noinspection New */\n    void a() {}');
  assert.equal(put('    /** @noinspection Old */\n    void a() {}', 25), '    /** @noinspection Old,New */\n    void a() {}'); assert.equal(put('    /** @noinspection Old, New */\n    void a() {}', 25), undefined); assert.equal(put('    /// Text\n    /// more\n    void a() {}', 25), '    /// Text\n    /// more\n    /// @noinspection New\n    void a() {}');
  // A comment that documents nothing, and three slashes before Java 23, are left alone. A name that has another one for this keeps it.
  assert.equal(put('    /* no */\n    void a() {}', 25), '    /* no */\n    /// @noinspection New\n    void a() {}'); assert.equal(put('    /// Text\n    void a() {}', 21), '    /// Text\n    /** @noinspection New */\n    void a() {}'); assert.equal(put('int b; void a() {}', 25, 'UNCHECKED_WARNING'), 'int b; /** @noinspection unchecked */ void a() {}');
});

test('Autoreparse delay is how long the text rests, also after it was changed', async t => {
  const inspector = standIn([{ part: first }]), settings = { 'rocketbrain.editor.autoreparseDelay': 0 }, view = world(t, { 'src/A.java': CODE }, { create: inspector.create, delay: 60_000, settings }), file = view.show('src/A.java'); await until(() => view.problems(file));
  file.set(`${CODE} `); await until(() => inspector.asked.length === 2, 5000); inspector.asked.hold?.resolve({ isBroken: false, isLater: false, files: new Map(), owners: new Map() });
  settings['rocketbrain.editor.autoreparseDelay'] = 700; const start = Date.now(); file.set(`${CODE}  `); await until(() => inspector.asked.length === 3, 5000); assert.ok(Date.now() - start >= 650, String(Date.now() - start)); inspector.asked.hold?.reject(new Superseded());
});
