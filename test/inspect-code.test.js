'use strict';

// Inspect Code… and its sisters in the extension (src/inspections/inspect-code.js and what it uses). The tests that read Java sources use
// the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION=<…/resources/app/extensions/rocketbrain>. The others work with a stand-in.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { CHECKS } = require('../src/inspections/checks');
const { COMMANDS, maskTest, registerInspectCode } = require('../src/inspections/inspect-code');
const { exportHtml, exportSarif, exportXml, readOffline } = require('../src/inspections/inspection-export');
const { InspectedFile, fixEdits, inspectionOf, joinedEdits, stateIn, suppressEdit, suppressPlaces, wantedTools } = require('../src/inspections/inspection-run');
const { readInspection } = require('../src/inspections/java-inspector');
const { PROJECT_DEFAULT, inspections: catalog, newProfile } = require('../src/inspections/profile');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
const samples = path.join(__dirname, 'fixtures', 'java-inspections');

const uri = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href });
/** The parts of VS Code, of the Java engine and of the profiles that the inspection uses. Documents are texts in memory until they are saved. */
function world(t, files, { answer, read, profile, diagnostics = () => [], scopes = {}, exportTo, live } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-inspect-'))), at = name => path.join(root, ...name.split('/')); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); }
  const commands = new Map(), shown = [], asked = [], said = [], off = [], listeners = [], documents = new Map(), reads = [], providers = [], profiles = [], settings = {};
  const everything = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.join(item.parentPath ?? item.path, item.name)).filter(file => !file.includes('.git'));
  const open = file => {
    const id = file.toLowerCase(); if (documents.has(id)) return documents.get(id); let text = fs.readFileSync(file, 'utf8');
    const document = { uri: uri(file), languageId: 'java', version: 1, isClosed: false, getText: () => text, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character, lineAt: line => ({ text: text.split('\n')[line] }),
      positionAt: offset => ({ line: text.slice(0, offset).split('\n').length - 1, character: offset - text.lastIndexOf('\n', offset - 1) - 1 }), save: () => fs.writeFileSync(file, text),
      apply(changes) { const contentChanges = changes.map(({ range, text: words }) => ({ rangeOffset: document.offsetAt(range.start), rangeLength: document.offsetAt(range.end) - document.offsetAt(range.start), text: words })).sort((a, b) => b.rangeOffset - a.rangeOffset || b.rangeLength - a.rangeLength);
        for (const part of contentChanges) text = text.slice(0, part.rangeOffset) + part.text + text.slice(part.rangeOffset + part.rangeLength); for (const listener of listeners) listener({ document, contentChanges }); } };
    documents.set(id, document); return document;
  };
  class Edit { constructor() { this.parts = []; } replace(file, range, text) { this.parts.push({ file: file.fsPath, range, text }); } set(file, edits) { for (const { range, newText } of edits) this.replace(file, range, newText); } }
  class Kind { constructor(value) { this.value = value; } append(part) { return new Kind(this.value ? `${this.value}.${part}` : part); } }
  const answers = { 'rocketbrain.project.findModules': () => [{ name: 'shop', folder: root }], 'rocketbrain.project.findScopes': () => [{ id: 'all', label: 'All Places' }], 'rocketbrain.project.findScope': () => ({}),
    'rocketbrain.desktop.inspections.ask': value => { asked.push(value); return typeof answer === 'function' ? answer(value, at) : answer ?? { scope: { kind: 'project' } }; }, 'rocketbrain.desktop.inspections.find': () => 'CStyleArrayDeclaration', 'rocketbrain.desktop.inspections.show': value => { shown.push(value); },
    'rocketbrain.desktop.inspections.export': () => exportTo?.(at) };
  const vscode = { Uri: { file: uri, parse: text => uri(fileURLToPath(text)) }, Range: class { constructor(start, end) { this.start = start; this.end = end; } }, WorkspaceEdit: Edit, TextEdit: class { constructor(range, newText) { this.range = range; this.newText = newText; } }, CodeActionKind: { Empty: new Kind('') }, CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } }, DiagnosticSeverity: { Error: 0, Warning: 1 }, ProgressLocation: { Notification: 15 }, RelativePattern: class { constructor(base, pattern) { this.base = base.fsPath; this.pattern = pattern; } },
    workspace: { isTrusted: true, name: 'shop', getConfiguration: section => ({ get: name => settings[`${section}.${name}`] }), workspaceFolders: [{ name: 'shop', uri: uri(root) }], get textDocuments() { return [...documents.values()]; }, openTextDocument: async file => open(file.fsPath), saveAll: async () => { for (const item of documents.values()) item.save(); },
      findFiles: async ({ base, pattern }) => everything(base).filter(file => pattern === '**/*' || file.endsWith('.java')).map(file => uri(file.replace(/^[A-Z](?=:)/u, letter => letter.toLowerCase()))), onDidChangeTextDocument: run => { listeners.push(run); return { dispose() {} }; },
      applyEdit: async edit => { for (const file of new Set(edit.parts.map(item => item.file))) open(file).apply(edit.parts.filter(item => item.file === file)); return true; } },
    window: { activeTextEditor: undefined, withProgress: (_options, run) => run({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }), showErrorMessage: text => { said.push(`error: ${text}`); }, showInformationMessage: text => { said.push(text); }, showWarningMessage: text => { said.push(`warning: ${text}`); } },
    languages: { registerCodeActionsProvider: (_selector, provider, { providedCodeActionKinds }) => { providers.push({ provider, kinds: providedCodeActionKinds.map(kind => kind.value) }); return { dispose() {} }; }, getDiagnostics: file => diagnostics(path.relative(root, file.fsPath).replaceAll('\\', '/')) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, value) => answers[id]?.(value) } };
  const java = { start: async () => {}, projectSdks: { list: () => [] }, requestWorkspaceCommand: async () => ({ classpaths: [] }), workbench: { refresh: async () => ({ projects: [{ id: 'p', root, name: 'shop', uri: 'x', compliance: '21', jdk: engine?.javaHome, sourceRoots: [{ path: at('src'), scope: 'main' }, ...fs.existsSync(at('test')) ? [{ path: at('test'), scope: 'test' }] : []], libraries: [], outputRoots: [] }] }) } };
  const inspections = { profileList: async () => ({ current: 'project:Default', list: [{ key: 'project:Default', name: 'Default', project: true }] }), profileOf: key => { profiles.push(key); return profile ?? newProfile(PROJECT_DEFAULT); }, filesInScopes: async uris => Object.fromEntries(uris.map(item => [item, Object.keys(scopes).filter(name => scopes[name].test(item))])), turnOff: async id => { off.push(id); } };
  const part = registerInspectCode({ subscriptions: [], globalStorageUri: uri(path.join(os.tmpdir(), 'rb-inspector-of-tests')) }, vscode, { java, inspections, live, engine: () => engine, settle: 5, git: { inspectRepository: async () => undefined }, output: { appendLine: text => said.push(text) }, ...read ? { read: async (...args) => { reads.push(args[0]); return read(...args); } } : {} });
  const run = (kind, value) => commands.get(COMMANDS[kind])(value); return { root, at, vscode, shown, asked, said, off, reads, providers, profiles, settings, part, open, run, act: value => run('act', { id: shown.at(-1).id, ...value }), last: () => shown.at(-1), item: name => ({ resourceUri: uri(at(name)) }) };
}
const found = (report, name) => { const file = report.files.find(item => item.name === name); return file ? file.problems.map(item => `${item.line} ${item.id}`) : []; };

test('every marked place of the samples is found, and every fix leaves code that compiles', withEngine, async t => {
  const files = Object.fromEntries(fs.readdirSync(path.join(samples, 'shop')).map(name => [`src/shop/${name}`, fs.readFileSync(path.join(samples, 'shop', name), 'utf8').replaceAll('\r\n', '\n')])), profile = newProfile(PROJECT_DEFAULT);
  for (const id of ['IfCanBeSwitch', 'AssignmentToMethodParameter']) { const row = catalog('java').find(item => item.id === id); profile.tools[id] = { on: true, level: 'WARNING', highlight: '', rest: true, scopes: [], kept: [] }; assert.ok(row); }
  const view = world(t, files, { profile }); await view.run('inspect'); assert.deepEqual(view.said, []);
  const report = view.last(), hidden = new Set(catalog('java').filter(row => (profile.tools[row.id]?.level ?? row.level) === 'INFORMATION').map(row => row.id));
  for (const [name, text] of Object.entries(files)) {
    const base = path.basename(name), wanted = text.split('\n').flatMap((line, index) => { const mark = /\/\/ !(\^*) ([\w ]+)/u.exec(line); return mark ? mark[2].trim().split(' ').map(id => `${index + 1 - mark[1].length} ${id}`) : []; }).filter(item => !hidden.has(item.split(' ')[1]));
    assert.deepEqual(found(report, base).filter(item => base === 'Members.java' || !item.endsWith(' unused')).sort(), wanted.sort(), base);
  }
  const fixable = report.files.flatMap(file => file.problems.filter(item => item.fixes).map(item => ({ number: item.number, line: `${file.name}:${item.line}`, id: item.id }))); assert.ok(fixable.length > 100, `${fixable.length} fixes`);
  // Two fixes of the same code can not both be made: only the second one is left.
  const made = new Set((await view.act({ do: 'fix', problems: fixable.map(item => item.number) })).done), changed = new Set(fixable.filter(item => made.has(item.number)).map(item => item.line)); assert.ok(made.size > 100, `${made.size} fixes made`);
  assert.deepEqual(fixable.filter(item => !made.has(item.number) && !changed.has(item.line)), []); await view.run('inspect');
  assert.deepEqual(view.last().files.flatMap(file => file.problems.filter(item => item.id === 'Annotator').map(item => `${file.name}:${item.line} ${item.message}`)), [], 'errors in the fixed code');
});

test('what files outside the scope use counts as used', withEngine, async t => {
  const view = world(t, { 'src/shop/Shelf.java': 'package shop;\n\npublic class Shelf {\n    public static int one() { return 1; }\n    public static int two() { return 2; }\n}\n', 'src/shop/Desk.java': 'package shop;\n\npublic class Desk {\n    int both() { return Shelf.one(); }\n}\n' }, { answer: () => ({ scope: { kind: 'file', path: view.at('src/shop/Shelf.java') }, profile: 'project:Default' }) });
  await view.run('inspect'); assert.deepEqual(view.said, []); assert.deepEqual(view.last().files.map(file => [file.name, file.problems.filter(item => item.id === 'unused').map(item => item.line)]), [['Shelf.java', [5]]]);
});

// A stand-in for the inspector: every "int x[]" is an array in the style of C, every unused word is told by its place.
const sample = 'package shop;\n\nimport java.util.List;\n\npublic class Shelf {\n    int kept[];\n\n    void put(int left[]) {\n        int right[] = left;\n    }\n}\n';
function stand({ modules }) {
  const files = new Map(), owners = new Map(); let next = 0;
  for (const { files: own } of modules) for (const { number, path: file, wanted } of own) {
    const text = fs.readFileSync(file, 'utf8'), type = /\bclass (\w+)/u.exec(text), field = /int (kept)\S*;/u.exec(text), method = /void (\w+)\(/u.exec(text); if (!wanted || !type) continue;
    const owner = (found, up, kind) => { if (!found) return undefined; const start = found.index + found[0].indexOf(found[1]); owners.set(++next, { up, kind, access: 'public', isStatic: false, label: found[1], from: text.lastIndexOf('\n', found.index) + 1 + /^\s*/u.exec(text.slice(text.lastIndexOf('\n', found.index) + 1))[0].length, start, end: start + found[1].length }); return next; };
    const top = owner(type, undefined, 'class'), holder = owner(field, top, 'field'), member = owner(method, top, 'method'), problems = [];
    for (const found of text.matchAll(/int (\w+)\[\]/gu)) problems.push({ id: 'CStyleArrayDeclaration', start: found.index + 4, end: found.index + found[0].length, message: `C-style array declaration of '${found[1]}'`, owner: found[1] === 'kept' ? holder : member, fix: 'Replace with Java-style declaration', edits: [[found.index + 3, found.index + 3, '[]'], [found.index + found[0].length - 2, found.index + found[0].length, '']] });
    const list = /import java\.util\.List;\n/u.exec(text); if (list) problems.push({ id: 'UNUSED_IMPORT', start: list.index, end: list.index + list[0].length - 1, message: 'Unused import statement', fix: 'Delete unused import', edits: [[list.index, list.index + list[0].length, '']] });
    if (field) problems.push({ id: 'unused', start: field.index + 4, end: field.index + 8, message: `Field 'kept' is never used`, owner: holder });
    for (const broken of text.matchAll(/\?\?/gu)) problems.push({ id: 'java:999', level: 'syntax', start: broken.index, end: broken.index + 2, message: 'Broken', owner: top }); files.set(number, problems);
  }
  return { files, owners };
}
const all = report => report.files.flatMap(file => file.problems), ids = report => all(report).map(item => item.id).sort();

test('the result names the problems, their places and their owners', async t => {
  const view = world(t, { 'src/shop/Shelf.java': sample, 'src/shop/Broken.java': 'package shop;\nclass Broken { ?? }\n', 'test/shop/ShelfTest.java': 'package shop;\nclass ShelfTest { int some[]; }\n', 'notes/data.json': '{"a": 1, "a": 2}' }, { read: stand, diagnostics: name => name === 'notes/data.json' ? [{ source: 'json', code: 520, severity: 1, message: 'Duplicate object key', range: { start: { line: 0, character: 9 }, end: { line: 0, character: 12 } } }] : [] });
  await view.run('inspect', view.item('src/shop/Shelf.java')); const report = view.last(), shelf = report.files.find(file => file.name === 'Shelf.java');
  assert.equal(view.asked[0].kind, 'inspect'); assert.equal(view.asked[0].profile, 'project:Default'); assert.equal(view.asked[0].place.kind, 'file');
  assert.equal(report.title, "Inspections on Project 'shop'"); assert.equal(report.profile, 'Project Default'); assert.equal(report.only, undefined);
  assert.deepEqual(report.files.map(file => [file.name, file.package, file.folder]).sort(), [['Broken.java', 'shop', 'src/shop'], ['Shelf.java', 'shop', 'src/shop'], ['ShelfTest.java', 'shop', 'test/shop'], ['data.json', undefined, 'notes']]);
  assert.deepEqual(shelf.owners.map(owner => [owner.label, owner.kind, owner.up, owner.line]), [['Shelf', 'class', undefined, 5], ['kept', 'field', 0, 6], ['put', 'method', 0, 8]]);
  assert.deepEqual(shelf.problems.map(item => [item.id, item.level, item.line, item.column, item.owner, item.isMember ?? false, item.quiet]), [['UNUSED_IMPORT', 'WARNING', 3, 1, undefined, false, undefined], ['unused', 'WARNING', 6, 9, 1, true, ['field', 'class']], ['CStyleArrayDeclaration', 'WARNING', 6, 9, 1, false, ['field', 'class']], ['CStyleArrayDeclaration', 'WARNING', 8, 18, 2, false, ['method', 'class']], ['CStyleArrayDeclaration', 'WARNING', 9, 13, 2, false, ['method', 'class']]]);
  assert.deepEqual(all({ files: report.files.filter(file => file.name === 'Broken.java') }).map(item => [item.id, item.level, item.quiet]), [['Annotator', 'ERROR', undefined]], 'an error belongs to no inspection');
  assert.deepEqual([report.inspections.Annotator.group, report.inspections.CStyleArrayDeclaration.name, report.inspections.CStyleArrayDeclaration.group], ['General', 'C-style array declaration', 'Java > Code style issues']); assert.ok(report.inspections.CStyleArrayDeclaration.help);
  assert.equal(new Set(all(report).map(item => item.number)).size, all(report).length);
});

test('only the files of the scope are reported, and a profile decides what counts', async t => {
  const profile = newProfile(PROJECT_DEFAULT); profile.tools.UNUSED_IMPORT = { on: false, level: 'WARNING', highlight: '', rest: true, scopes: [], kept: [] };
  profile.tools.CStyleArrayDeclaration = { on: true, level: 'ERROR', highlight: '', rest: true, scopes: [{ name: 'Tests', on: false, level: 'WARNING' }], kept: [] }; const answers = [{ kind: 'directory', path: 'src' }, { kind: 'project' }]; let tests = true;
  const view = world(t, { 'src/shop/Shelf.java': sample, 'test/shop/ShelfTest.java': 'package shop;\nclass ShelfTest { int some[]; }\n' }, { read: stand, profile, scopes: { Tests: /ShelfTest/u }, answer: (_asked, at) => { const scope = answers.shift(); return { scope: scope.path ? { ...scope, path: at(scope.path) } : scope, tests }; } });
  await view.run('inspect'); assert.deepEqual(view.last().files.map(file => file.name), ['Shelf.java']); assert.deepEqual([...new Set(all(view.last()).map(item => `${item.id} ${item.level}`))].sort(), ['CStyleArrayDeclaration ERROR', 'unused WARNING']);
  await view.run('inspect'); assert.deepEqual(view.last().files.map(file => file.name), ['Shelf.java'], 'the scope of the profile leaves the test out'); answers.push({ kind: 'project' }); profile.tools.CStyleArrayDeclaration.scopes = []; tests = false;
  await view.run('inspect'); assert.deepEqual(view.last().files.map(file => file.name), ['Shelf.java'], 'without the test sources');
});

test('a fix, also one by one, changes the text, and the other places follow', async t => {
  const view = world(t, { 'src/shop/Shelf.java': sample }, { read: stand }); await view.run('inspect'); const list = all(view.last()), of = id => list.filter(item => item.id === id).map(item => item.number), text = () => view.open(view.at('src/shop/Shelf.java')).getText();
  assert.deepEqual(await view.act({ do: 'fix', problems: of('UNUSED_IMPORT'), title: 'Delete unused import' }), { done: of('UNUSED_IMPORT') }); assert.equal(text(), sample.replace('import java.util.List;\n', ''));
  const [first, second, third] = of('CStyleArrayDeclaration'); assert.deepEqual(Object.values(await view.act({ do: 'places', problems: [second] }))[0], { line: 7, column: 18, endLine: 7, endColumn: 24 });
  await view.act({ do: 'fix', problems: [second] }); assert.match(text(), /void put\(int\[\] left\)/u); assert.match(text(), /int kept\[\]/u); assert.equal((await view.act({ do: 'places', problems: [third] }))[third].line, 8);
  // A place that somebody changed meanwhile isn't fixed.
  const document = view.open(view.at('src/shop/Shelf.java')), at = text().indexOf('kept'); document.apply([{ range: { start: document.positionAt(at), end: document.positionAt(at + 6) }, text: 'more' }]);
  assert.deepEqual(await view.act({ do: 'fix', problems: [first, third] }), { done: [third] }); assert.match(text(), /int\[\] right = left/u); assert.match(view.said.at(-1), /^warning: 1 place changed/u);
});

test('a text that is typed in is looked up in the results, which are not gone through at each key', async t => {
  const others = Object.fromEntries(Array.from({ length: 60 }, (_, at) => [`src/shop/More${at}.java`, `package shop;\nclass More${at} { void put(int left[]) { } }\n`])), view = world(t, { 'src/shop/Shelf.java': sample, ...others }, { read: stand }); await view.run('inspect'); const old = view.last(); await view.run('inspect'); const report = view.last(); assert.ok(report.files.length > 60); assert.notEqual(old.id, report.id);
  const shelf = view.open(view.at('src/shop/Shelf.java')), line = async result => { const number = result.files.find(file => file.name === 'Shelf.java').problems.at(-1).number; return Object.values(await view.act({ id: result.id, do: 'places', problems: [number] }))[0].line; }, top = { line: 0, character: 0 }, before = await line(report);
  const resolved = t.mock.method(path, 'resolve'); for (let key = 0; key < 10; key++) shelf.apply([{ range: { start: top, end: top }, text: '\n' }]); const calls = resolved.mock.callCount(); resolved.mock.restore(); assert.ok(calls <= 20, `${calls} paths for ten keys`);
  assert.deepEqual([await line(report), await line(old)], [before + 10, before + 10], 'the places in both results follow');
});

test('what @SuppressWarnings keeps quiet leaves the results with everything below it', async t => {
  const view = world(t, { 'src/shop/Shelf.java': sample }, { read: stand }); await view.run('inspect'); const own = () => all(view.last()), numbers = own().filter(item => item.id === 'CStyleArrayDeclaration').map(item => item.number), text = () => view.open(view.at('src/shop/Shelf.java')).getText();
  assert.deepEqual((await view.act({ do: 'suppress', problems: [numbers[2]], where: 'member' })).done, numbers.slice(1)); assert.match(text(), /\n    @SuppressWarnings\("CStyleArrayDeclaration"\)\n    void put\(/u);
  assert.deepEqual((await view.act({ do: 'suppress', problems: [numbers[0]], where: 'type' })).done, [numbers[0]]); assert.match(text(), /\n@SuppressWarnings\("CStyleArrayDeclaration"\)\npublic class Shelf/u);
  assert.deepEqual((await view.act({ do: 'suppress', problems: own().filter(item => item.id === 'unused').map(item => item.number), where: 'all' })).done, own().filter(item => item.id === 'unused').map(item => item.number)); assert.match(text(), /@SuppressWarnings\(\{"CStyleArrayDeclaration", "ALL"\}\)/u);
  assert.deepEqual((await view.act({ do: 'disable', inspection: 'UNUSED_IMPORT' })).done, own().filter(item => item.id === 'UNUSED_IMPORT').map(item => item.number)); assert.deepEqual(view.off, ['UNUSED_IMPORT']);
});

test('one inspection runs alone, with a mask, its options, and again from the results', async t => {
  let answer = { scope: { kind: 'project' }, mask: '*Test.java, !Far*' }; const view = world(t, { 'src/shop/Shelf.java': sample, 'test/shop/ShelfTest.java': 'package shop;\nclass ShelfTest { int some[]; }\n', 'test/shop/FarTest.java': 'package shop;\nclass FarTest { int some[]; }\n' }, { read: stand, answer: () => answer });
  await view.run('byName'); assert.deepEqual([view.asked[0].kind, view.asked[0].inspection], ['one', { id: 'CStyleArrayDeclaration', name: 'C-style array declaration' }]); assert.deepEqual([view.last().only, view.last().profile, view.last().files.map(file => file.name)], ['CStyleArrayDeclaration', 'C-style array declaration', ['ShelfTest.java']]);
  assert.deepEqual(view.reads[0].checks, ['CStyleArrayDeclaration']); answer = { scope: { kind: 'project' } };
  await view.act({ do: 'runOn', inspection: 'CStyleArrayDeclaration', problems: [1] }); assert.equal(view.asked[1].kind, 'again'); assert.match(view.asked[1].place.label ?? view.asked[1].place.path, /ShelfTest\.java/u); assert.equal(view.last().files.length, 3);
  const { id } = view.last(); fs.writeFileSync(view.at('src/shop/Shelf.java'), 'package shop;\nclass Shelf {}\n'); for (const document of view.vscode.workspace.textDocuments) document.apply([]); await view.act({ do: 'rerun' }); assert.equal(view.last().id, id); assert.equal(view.last().files.length, 2, 'the tab is the same');
  answer = { scope: { kind: 'project' }, options: { m_reportEmptyBlocks: true, commentsAreContent: false } }; await view.run('byName', { inspection: 'EmptyStatementBody' }); assert.ok(view.reads.at(-1).checks.includes('EmptyStatementBody.m_reportEmptyBlocks')); assert.ok(!view.reads.at(-1).checks.includes('EmptyStatementBody.commentsAreContent'));
  assert.match(view.said.at(-1), /^'Statement with empty body' found nothing\. 3 files inspected in Project 'shop'\.$/u); await view.act({ do: 'close' }); await assert.rejects(view.act({ do: 'rerun' }), /not there any more/u);
  await view.run('byName', { inspection: 'NoSuchThing' }); assert.match(view.said.at(-1), /^error: Rocketbrain has no check/u);
});

test('a problem with several fixes takes the one that is chosen, and the places of all follow', async t => {
  // Every array can lose its brackets as well.
  const read = async (...args) => { const answer = await stand(...args); for (const problem of [...answer.files.values()].flat()) if (problem.id === 'CStyleArrayDeclaration') problem.more = [{ fix: 'Delete the brackets', edits: [problem.edits[1]] }]; return answer; };
  const view = world(t, { 'src/shop/Shelf.java': sample }, { read }); await view.run('inspect'); const list = all(view.last()), text = () => view.open(view.at('src/shop/Shelf.java')).getText(), [first, second, third] = list.filter(item => item.id === 'CStyleArrayDeclaration');
  assert.deepEqual(first.fixes, ['Replace with Java-style declaration', 'Delete the brackets']); assert.deepEqual(list.find(item => item.id === 'UNUSED_IMPORT').fixes, ['Delete unused import']); assert.equal(list.find(item => item.id === 'unused').fixes, undefined);
  assert.deepEqual(await view.act({ do: 'fix', problems: [first.number], title: 'Delete the brackets' }), { done: [first.number] }); assert.match(text(), /int kept\b(?!\[)/u);
  assert.deepEqual(await view.act({ do: 'fix', problems: [second.number, third.number], title: 'Delete the brackets' }), { done: [second.number, third.number] }); assert.match(text(), /int left\)/u); assert.match(text(), /int right = left/u);
  assert.deepEqual(await view.act({ do: 'fix', problems: list.map(item => item.number), title: 'Delete unused import' }), { done: list.filter(item => item.id === 'UNUSED_IMPORT').map(item => item.number) }, 'only what has this fix');
});

test('"Configure…" asks again with what was chosen before', async t => {
  const answers = [{ scope: { kind: 'module', name: 'shop' }, tests: false, profile: 'ide:Gone', configure: true }, undefined], view = world(t, { 'src/shop/Shelf.java': sample }, { read: stand, answer: () => answers.shift() });
  await view.run('inspect'); assert.deepEqual(view.asked[1].before, { scope: { kind: 'module', name: 'shop' }, tests: false, profile: 'project:Default' }, 'a profile that is gone gives way to the current one'); assert.equal(view.asked[0].before, undefined); assert.equal(view.shown.length, 0);
});

test('Code Cleanup fixes what its inspections find, with a window or silently', async t => {
  const view = world(t, { 'src/shop/Shelf.java': sample, 'src/shop/Other.java': 'package shop;\nclass Other { int some[]; }\n' }, { read: stand, answer: (_asked, at) => ({ scope: { kind: 'file', path: at('src/shop/Other.java') } }) });
  await view.run('cleanup'); assert.equal(view.asked[0].kind, 'cleanup'); assert.equal(fs.readFileSync(view.at('src/shop/Other.java'), 'utf8'), 'package shop;\nclass Other { int[] some; }\n'); assert.equal(fs.readFileSync(view.at('src/shop/Shelf.java'), 'utf8'), sample); assert.equal(view.said.at(-1), 'Code cleanup fixed 1 problem in 1 file.');
  assert.ok(!view.reads[0].checks.includes('unused'), 'only the inspections of the cleanup run'); await view.run('silent', view.item('src/shop/Shelf.java')); assert.equal(view.asked.length, 1);
  const text = fs.readFileSync(view.at('src/shop/Shelf.java'), 'utf8'); assert.match(text, /int\[\] kept;/u); assert.match(text, /int\[\] right = left/u); await view.run('silent', view.item('src/shop/Shelf.java')); assert.match(view.said.at(-1), /^Nothing to clean up in File '/u);
});

test('results are saved as HTML, XML and SARIF, and read again', async t => {
  const odd = { 'src/shop/Shelf.java': sample.replace('package shop;', '// <b> & "Kanten" ü\npackage shop;') }, view = world(t, odd, { read: stand, exportTo: at => ({ folder: at('out') }) }); await view.run('inspect'); const report = view.last(), numbers = all(report).map(item => item.number);
  for (const format of ['html', 'xml', 'sarif']) await view.act({ do: 'export', format, problems: numbers }); const names = fs.readdirSync(view.at('out')).sort(), read = name => fs.readFileSync(view.at(`out/${name}`), 'utf8');
  assert.deepEqual(names, ['.descriptions.xml', 'CStyleArrayDeclaration.xml', 'UNUSED_IMPORT.xml', 'index.html', 'report.sarif.json', 'unused.xml']); assert.match(read('index.html'), /C-style array declaration of &#39;kept&#39;|C-style array declaration of 'kept'/u);
  const sarif = JSON.parse(read('report.sarif.json')), [run] = sarif.runs; assert.equal(sarif.version, '2.1.0'); assert.equal(run.results.length, numbers.length); assert.deepEqual(run.results[0].locations[0].physicalLocation.region.startLine, all(report).find(item => item.id === run.results[0].ruleId).line);
  await view.run('offline', uri(view.at('out'))); const offline = view.last(); assert.equal(offline.isOffline, true); assert.deepEqual(ids(offline), ids(report)); assert.ok(all(offline).every(item => !item.quiet && !item.fixes));
  assert.deepEqual(all(offline).map(item => [item.id, item.line, item.column, item.message]).sort(), all(report).map(item => [item.id, item.line, item.column, item.message]).sort()); assert.equal(offline.inspections.unused.group, report.inspections.unused.group); assert.equal(await view.act({ do: 'rerun' }), undefined);
  fs.mkdirSync(view.at('empty')); await view.run('offline', uri(view.at('empty'))); assert.match(view.said.at(-1), /^error: There are no inspection results in /u);
});

test('the parts without VS Code: masks, scopes of a profile, places that follow a text', () => {
  const only = mask => ['Shelf.java', 'ShelfTest.java', 'a.xml'].filter(maskTest(mask)); assert.deepEqual([only('*.java'), only('*.java,!*Test.java'), only('!*.java'), only('shelf.????'), only('')], [['Shelf.java', 'ShelfTest.java'], ['Shelf.java'], ['a.xml'], ['Shelf.java'], ['Shelf.java', 'ShelfTest.java', 'a.xml']]);
  const tool = { on: true, level: 'WARNING', rest: false, scopes: [{ name: 'A', on: true, level: 'ERROR' }, { name: 'B', on: false, level: 'WARNING' }] }; assert.deepEqual([['A'], ['A', 'B'], []].map(names => stateIn(tool, ['B', 'A'], names)), [{ on: true, level: 'ERROR' }, { on: false, level: 'WARNING' }, { on: false, level: 'WARNING' }]);
  const file = new InspectedFile('x', 'one two three'); file.problems.push({ start: 4, end: 7, edits: [[4, 7, '2']], fix: 'f' }, { start: 8, end: 13, edits: [[8, 13, '3']], fix: 'f' }); file.follow('one  two three'); assert.deepEqual(file.problems.map(item => [item.start, item.end]), [[5, 8], [9, 14]]); file.follow('one  tWo three'); assert.deepEqual(file.problems.map(item => [Boolean(item.isTouched), item.fix]), [[true, undefined], [false, 'f']]);
  const { edits, done } = fixEdits(new InspectedFile('x', 'a\n  b;\nc\n'), [{ edits: [[4, 6, '']] }, { edits: [[5, 6, 'x']] }]); assert.deepEqual([edits, done.length], [[[2, 7, '']], 1], 'an empty line goes, and a fix on the same place waits');
  assert.equal(inspectionOf({ source: undefined, code: 'link.no-such-file', line: '' }) !== undefined, true); assert.equal(inspectionOf({ source: 'other', code: 1 }), undefined);
  const { tools } = wantedTools(newProfile(PROJECT_DEFAULT), 'java', { cleanup: true }), rows = new Map(catalog('java').map(row => [row.id, row])); assert.ok(Object.keys(tools).length > 20); assert.ok(Object.keys(tools).every(id => rows.get(id).cleanup && CHECKS[id]));
  const owner = { kind: 'class', label: 'A', from: 0, start: 37, end: 38 }, quiet = new InspectedFile('x', '@SuppressWarnings({"a", "b"}) class A {}'); quiet.owners.push(owner); assert.deepEqual(suppressPlaces(quiet, { owner: 0 }), { member: undefined, type: owner }); assert.deepEqual(suppressEdit(quiet, owner, 'c'), [27, 27, ', "c"']); assert.equal(suppressEdit(quiet, owner, 'a'), undefined);
});

test('changes that come one after the other are told as changes of the first text', () => {
  const change = (text, edits) => [...edits].reverse().reduce((now, [start, end, words]) => now.slice(0, start) + words + now.slice(end), text);
  assert.deepEqual(joinedEdits(9, [[[0, 1, 'xx'], [4, 4, '-']], [[1, 2, '']]]), [[0, 1, 'x'], [4, 4, '-']]); assert.deepEqual(joinedEdits(5, []), []); assert.deepEqual(joinedEdits(0, [[[0, 0, 'new']]]), [[0, 0, 'new']]); assert.deepEqual(joinedEdits(3, [[[1, 1, 'a'], [1, 1, 'b']]]), [[1, 1, 'ab']]);
  let seed = 7; const next = most => { seed = seed * 1103515245 + 12345 & 0x7fffffff; return seed % (most + 1); };
  for (let round = 0; round < 300; round++) {
    const first = Array.from({ length: next(30) }, () => String.fromCharCode(97 + next(25))).join(''), turns = []; let text = first;
    for (let turn = next(4); turn > 0; turn--) { const edits = []; for (let at = 0; at <= text.length; at += 1 + next(6)) { const end = Math.min(text.length, at + next(4)), words = 'ABCDEF'.slice(0, next(4)); if (end > at || words) edits.push([at, end, words]); at = end; } turns.push(edits); text = change(text, edits); }
    const joined = joinedEdits(first.length, turns); assert.equal(change(first, joined), text); assert.ok(joined.every(([start, end], index) => start <= end && (!index || joined[index - 1][1] < start)), 'in order, and none touches the next');
  }
});

test('the open file is cleaned up when it is saved and by Reformat File, and nobody asks for it otherwise', async t => {
  const asked = [], live = { cleanup: async (document, wanted, { within }) => { asked.push([Object.keys(wanted.tools).includes('CStyleArrayDeclaration'), within]); if (live.error) throw live.error; live.during?.(document); return [[8, 12, 'store']]; } }, view = world(t, { 'src/shop/Other.java': 'package shop;\nclass Other { }\n' }, { live }), document = view.open(view.at('src/shop/Other.java'));
  const [{ provider, kinds }] = view.providers, actions = async only => (await provider.provideCodeActions(document, undefined, { only: only && { value: only } }, { isCancellationRequested: false })).map(action => [action.title, action.kind.value, action.edit.parts.map(part => [part.range.start, part.range.end, part.text])]);
  assert.deepEqual(kinds, ['source.codeCleanup']); assert.deepEqual([await actions(), await actions('quickfix'), await actions('source.organizeImports')], [[], [], []]); assert.equal(asked.length, 0);
  assert.deepEqual(await actions('source.codeCleanup'), [['Code Cleanup', 'source.codeCleanup', [[{ line: 0, character: 8 }, { line: 0, character: 12 }, 'store']]]]); assert.deepEqual(asked, [[true, undefined]]); assert.deepEqual(view.profiles, ['project:Default'], 'the profile of the project');
  view.settings['rocketbrain.java.cleanupOnSaveProfile'] = 'ide:Mine'; await actions('source.codeCleanup'); assert.equal(view.profiles.at(-1), 'ide:Mine');
  // Somebody types while it looks, or it cannot look: the file is saved as it is.
  live.during = () => { document.version++; }; assert.deepEqual(await actions('source.codeCleanup'), []); live.during = undefined; live.error = Error('It broke.'); assert.deepEqual(await actions('source.codeCleanup'), []); assert.match(view.said.join(), /It broke/u); live.error = undefined;
  view.vscode.workspace.isTrusted = false; const before = asked.length; assert.deepEqual(await actions('source.codeCleanup'), []); assert.equal(asked.length, before); view.vscode.workspace.isTrusted = true;
  // The command: what is selected, or the file.
  const place = (line, character) => ({ line, character }); view.vscode.window.activeTextEditor = { document, selection: { isEmpty: false, start: place(0, 8), end: place(0, 12) } }; assert.equal(await view.run('file'), true); assert.deepEqual(asked.at(-1)[1], [8, 12]); assert.equal(document.getText(), 'package store;\nclass Other { }\n');
  view.vscode.window.activeTextEditor.selection.isEmpty = true; await view.run('file'); assert.equal(asked.at(-1)[1], undefined); view.vscode.window.activeTextEditor = undefined; assert.equal(await view.run('file'), false);
});

test('the inspector is made of the files of the folder, and the options they read are kept beside it', () => {
  const { inspectorSources, readSources } = require('../src/inspections/inspector-sources'), texts = inspectorSources();
  assert.deepEqual(Object.keys(texts), fs.readdirSync(path.join(__dirname, '..', 'runtime', 'java-inspections')).filter(name => name.endsWith('.java')).sort()); assert.ok(Object.values(texts).every(text => text && !text.includes('\r\n')));
  assert.deepEqual(require('../src/inspections/java-inspector-options.json'), require('../src/inspections/options').optionsIn(texts), 'scripts/build.js writes the list');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-inspector-sources-')); try { fs.writeFileSync(path.join(work, 'B.java'), 'class B {\r\n}\r\n'); fs.writeFileSync(path.join(work, 'A.java'), 'class A {}\n'); fs.writeFileSync(path.join(work, 'notes.txt'), ''); assert.deepEqual(readSources(work), { 'A.java': 'class A {}\n', 'B.java': 'class B {\n}\n' }); } finally { fs.rmSync(work, { recursive: true, force: true }); }
});

test('the answer of the inspector is read line by line', () => {
  const answer = readInspection(['in\t3', 'owner\t1\t\tclass\tpublic\t\t0\t6\t7\tA', 'problem\tunused\t6\t7\t\t1\tNever used', 'fix\tDelete', 'edit\t0\t9\t', 'end', ''].join('\n')); assert.deepEqual(answer.files.get(3)[0].edits, [[0, 9, '']]); assert.equal(answer.files.get(3)[0].fix, 'Delete'); assert.equal(answer.owners.get(1).label, 'A');
  assert.throws(() => readInspection('in\t3\n'), /./u, 'an answer that breaks off');
});

test('the files of a commit: errors everywhere, warnings and TODOs on its lines, and the results only when somebody wants them', async t => {
  const text = `${sample.replace('int right[] = left;', 'int right[] = left; // TODO turn it round')}// TODO an old one\n`;
  const files = { 'src/shop/Shelf.java': text, 'src/shop/Broken.java': 'package shop;\nclass Broken { ?? }\n', 'src/shop/Fresh.java': 'package shop;\nclass Fresh { int some[]; } // FIXME name it\n', 'src/shop/Other.java': 'package shop;\nclass Other { int some[]; }\n' };
  const view = world(t, files, { read: stand }), at = ['Shelf', 'Broken', 'Fresh'].map(name => view.at(`src/shop/${name}.java`)); view.vscode.workspace.getConfiguration = () => ({ get: (_name, usual) => usual });
  // Fresh.java has no lines of its own: Git does not know it, so all of it is new.
  const ask = more => view.run('commit', { do: 'check', files: at, lines: { [at[0]]: [[9, 9]], [at[1]]: [] }, analyze: true, todo: { filter: '' }, title: 'the files to commit', ...more }), report = await ask();
  assert.deepEqual([report.counts, report.files.map(file => path.basename(file)).sort()], [{ WARNING: 2, ERROR: 1, TODO: 2 }, ['Broken.java', 'Fresh.java', 'Shelf.java']]); assert.equal(view.shown.length, 0, 'nothing opens by itself');
  await view.run('commit', { do: 'show', id: report.id }); const shown = view.last(); assert.equal(shown.id, report.id);
  assert.deepEqual(shown.files.map(file => [file.name, file.problems.map(item => `${item.line} ${item.id} ${item.level}`)]).sort(), [['Broken.java', ['2 Annotator ERROR']], ['Fresh.java', ['2 CStyleArrayDeclaration WARNING', '2 TODO TODO']], ['Shelf.java', ['9 CStyleArrayDeclaration WARNING', '9 TODO TODO']]]);
  assert.deepEqual([shown.inspections.TODO.name, all(shown).filter(item => item.id === 'TODO').map(item => item.message).sort()], ['TODO', ['FIXME name it', 'TODO turn it round']]);
  await assert.rejects(view.run('commit', { do: 'show', id: report.id }), /not there any more/u);
  // Once more over the same files says the same; a filter, no analysis, nothing found, and what a profile is called.
  await view.act({ do: 'rerun' }); assert.deepEqual(ids(view.last()), ids(shown));
  view.vscode.workspace.getConfiguration = () => ({ get: (name, usual) => /todoFilters$/u.test(name) ? [{ name: 'Fixes', patterns: ['fixme'] }] : usual });
  assert.deepEqual((await ask({ analyze: false })).counts, { TODO: 2 }); assert.deepEqual((await ask({ analyze: false, todo: { filter: 'Fixes' } })).counts, { TODO: 1 }); assert.deepEqual(await ask({ analyze: false, todo: undefined }), { counts: {} }); assert.deepEqual(await ask({ files: [at[0]], lines: { [at[0]]: [[1, 1]] } }), { counts: {} });
  assert.deepEqual((await view.run('commit', { do: 'profiles' })).list.map(item => item.name), ['Default']); await assert.rejects(view.run('commit', { do: 'toString' }), /not known/u);
});
