'use strict';

// The classes the auto-import hint offers and the import of the chosen one (src/java/import-hint-vscode.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { importCandidates, packageOf, rankCandidates, registerImportHint } = require('../src/java/import-hint-vscode');

const source = 'package demo.hint;\n\nclass Imports {\n    void go() {\n        List<String> names = null;\n        Path path = null;\n        Shelf shelf = null;\n        Date when = null;\n    }\n}\n';
const lines = source.split('\n');
const fixes = {
  List: ['com.sun.tools.javac.util', 'java.awt', 'java.util'],
  Path: ['java.nio.file'],
  Shelf: [],
  Date: ['java.sql', 'java.util', 'sun.util.calendar.BaseCalendar'],
};

function fake() {
  const commands = new Map(), executed = [], applied = [];
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Range {
    constructor(a, b, c, d) { this.start = new Position(a, b); this.end = new Position(c, d); }
    isEqual(other) { return other.start.line === this.start.line && other.start.character === this.start.character && other.end.line === this.end.line && other.end.character === this.end.character; }
  }
  const uri = { scheme: 'file', fsPath: 'D:\\p\\Imports.java', path: '/D:/p/Imports.java', toString: () => 'file:///d%3A/p/Imports.java' };
  const document = { uri, languageId: 'java', version: 3, isClosed: false, getText: range => range ? lines[range.start.line].slice(range.start.character, range.end.character) : source };
  const problem = (line, name, extra = {}) => { const at = lines[line].indexOf(name); return { source: 'Java', severity: 0, code: '16777218', message: `${name} cannot be resolved to a type`, range: new Range(line, at, line, at + name.length), ...extra }; };
  const diagnostics = [problem(4, 'List'), problem(5, 'Path'), problem(6, 'Shelf'), problem(7, 'Date'), problem(2, 'Imports', { code: 'unused', source: 'Rocketbrain', message: 'never used' })];
  let listener;
  const vscode = {
    Range, DiagnosticSeverity: { Error: 0 }, CodeActionKind: { QuickFix: { value: 'quickfix' } },
    Uri: { parse: value => value === uri.toString() ? uri : { scheme: 'file', toString: () => value } },
    window: { visibleTextEditors: [{ document }] },
    workspace: { textDocuments: [document], openTextDocument: async target => target === uri ? document : { ...document, uri: target, languageId: 'plaintext' }, applyEdit: async edit => { applied.push(edit); return true; } },
    languages: { getDiagnostics: () => diagnostics, onDidChangeDiagnostics: run => { listener = run; return { dispose() { listener = undefined; } }; } },
    commands: {
      registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => {
        executed.push([id, ...args.map(arg => arg?.start ? `${arg.start.line}:${arg.start.character}` : arg)]);
        if (id === 'vscode.executeCodeActionProvider') {
          const name = lines[args[1].start.line].slice(args[1].start.character, args[1].end.character);
          return [...(fixes[name] ?? []).map(owner => ({ title: `Import '${name}' (${owner})`, kind: { value: 'quickfix' }, ...args[3] ? { edit: { owner } } : {} })),
            { title: `Create class '${name}'`, kind: { value: 'quickfix' } }];
        }
        if (id === 'vscode.executeWorkspaceSymbolProvider') {
          return (fixes[args[0]] ?? []).map(owner => ({ name: args[0], containerName: owner, location: { uri: { scheme: 'jdt', path: `/${owner === 'java.sql' ? 'java.sql' : 'java.base'}/${owner}/${args[0]}.java`, toString: () => `jdt://${owner}` } } }));
        }
        if (id === 'rocketbrain.project.findModules') return [];
        if (id === 'rocketbrain.desktop.importHint.refresh') return undefined;
        return undefined;
      },
    },
  };
  return { vscode, commands, executed, applied, diagnostics, document, fire: event => listener?.(event), problem };
}

test('the candidates leave out the JDK inside and come in the order of the originals', () => {
  assert.deepEqual(rankCandidates(['java.sql.Date', 'java.util.Date', 'demo.hint.Date', 'org.x.Date', 'javax.y.Date', 'java.lang.Date']),
    ['java.lang.Date', 'java.util.Date', 'java.sql.Date', 'javax.y.Date', 'demo.hint.Date', 'org.x.Date']);
  assert.deepEqual(rankCandidates(['java.sql.Date', 'demo.hint.Date'], 'demo.hint'), ['demo.hint.Date', 'java.sql.Date']);
  const actions = [{ title: "Import 'List' (com.sun.tools.javac.util)" }, { title: "Import 'List' (java.awt)" }, { title: "Import 'List' (java.util)" }, { title: "Import 'List' (jdk.x)" },
    { title: "Import 'Map' (java.util)" }, { title: "Import 'List' (java.util)", disabled: 'no' }, { title: "Import 'List' (not a package!)" }, { title: 'Create class List' }];
  assert.deepEqual(importCandidates(actions, 'List'), ['java.util.List', 'java.awt.List']);
  assert.deepEqual(importCandidates(undefined, 'List'), []);
  assert.equal(packageOf('/* head */\n// line\npackage  demo.hint ;\nclass A {}'), 'demo.hint');
  assert.equal(packageOf('class A {}'), '');
});

test('the names on the lines asked about that something can be imported for', async () => {
  const { vscode, commands, executed } = fake(), hint = registerImportHint(vscode);
  const answer = await commands.get('rocketbrain.java.importHint.candidates')({ uri: 'file:///d%3A/p/Imports.java', lines: [0, 20], caret: 0 });
  assert.equal(answer.version, 3);
  assert.deepEqual(answer.items, [
    { line: 4, character: 8, end: 12, name: 'List', candidates: ['java.util.List', 'java.awt.List'] },
    { line: 5, character: 8, end: 12, name: 'Path', candidates: ['java.nio.file.Path'] },
    { line: 7, character: 8, end: 12, name: 'Date', candidates: ['java.util.Date', 'java.sql.Date'] },
  ]);
  // A second question takes the classes from what it found before.
  const asked = executed.length; await commands.get('rocketbrain.java.importHint.candidates')({ uri: 'file:///d%3A/p/Imports.java', lines: [5, 5], caret: 5 });
  assert.equal(executed.length, asked);
  assert.deepEqual((await hint.candidates({ uri: 'file:///d%3A/p/Imports.java', lines: [5, 6] })).items.map(item => item.name), ['Path']);
  assert.deepEqual(await hint.candidates({ uri: 'file:///d%3A/p/Other.txt' }), { version: -1, items: [] });
  assert.deepEqual(await hint.candidates(undefined), { version: -1, items: [] });
  hint.dispose(); assert.equal(commands.size, 0);
});

test('only the names nearest the caret are asked about, and a problem whose words moved is left out', async () => {
  const { vscode, diagnostics, problem } = fake(), hint = registerImportHint(vscode, { most: 1 });
  assert.deepEqual((await hint.candidates({ uri: 'file:///d%3A/p/Imports.java', caret: 7 })).items.map(item => item.name), ['Date']);
  hint.dispose();
  diagnostics.splice(0, diagnostics.length, { ...problem(4, 'List'), message: 'Path cannot be resolved to a type' }, problem(5, 'Path'));
  const again = registerImportHint(vscode);
  assert.deepEqual((await again.candidates({ uri: 'file:///d%3A/p/Imports.java' })).items.map(item => item.name), ['Path']);
  again.dispose();
});

test('the chosen class is imported with the edit of the engine', async () => {
  const { vscode, applied, executed } = fake(), hint = registerImportHint(vscode);
  assert.equal(await hint.apply({ uri: 'file:///d%3A/p/Imports.java', line: 7, character: 8, end: 12, fqn: 'java.sql.Date' }), true);
  assert.deepEqual(applied, [{ owner: 'java.sql' }]);
  // java.sql comes first among the engine's actions for Date, so only that one is worked out.
  assert.deepEqual(executed.at(-1), ['vscode.executeCodeActionProvider', vscode.Uri.parse('file:///d%3A/p/Imports.java'), '7:8', 'quickfix', 1]);
  // Not a class of the name, not at a problem, or inside the JDK.
  for (const wrong of [{ fqn: 'java.sql.Time' }, { fqn: 'java.sql.Date', line: 6 }, { fqn: 'sun.util.calendar.BaseCalendar.Date' }, { fqn: 'Date' }, { fqn: 'java.time.Date' }]) {
    assert.equal(await hint.apply({ uri: 'file:///d%3A/p/Imports.java', line: 7, character: 8, end: 12, ...wrong }), false, JSON.stringify(wrong));
  }
  assert.equal(applied.length, 1);
  hint.dispose();
});

test('the place of each class for the list, and a word to the workbench when the engine looked again', async () => {
  const { vscode, executed, fire } = fake(), hint = registerImportHint(vscode, { java: { projectSdks: { list: () => [{ path: 'C:/jdk', name: 'temurin-21' }], current: () => 'C:/jdk' } } });
  assert.deepEqual(await hint.places({ uri: 'file:///d%3A/p/Imports.java', names: ['java.util.Date', 'java.sql.Date', 'demo.Missing', 'not qualified'] }),
    [{ where: '< temurin-21 >', isLibrary: true }, { where: '< temurin-21 >', isLibrary: true }, { where: '', isLibrary: false }]);
  assert.deepEqual(await hint.places({ uri: 'file:///d%3A/p/Imports.java', names: [] }), []);
  fire({ uris: [{ toString: () => 'file:///d%3A/p/Imports.java' }, { toString: () => 'file:///d%3A/p/Hidden.java' }] });
  assert.deepEqual(executed.filter(([id]) => id === 'rocketbrain.desktop.importHint.refresh'), [['rocketbrain.desktop.importHint.refresh', 'file:///d%3A/p/Imports.java']]);
  hint.dispose();
});

// A project whose Java engine answers for itself, as it runs in the app: a text that is typed into, and a disk that somebody watches.
const TYPED = 'package demo.hint;\n\nimport java.io.File;\n\nclass Typed {\n    void go() {\n        List<String> names = null;\n        Date when = null;\n        Shelf shelf = null;\n    }\n\n    void other() {\n    }\n}\n';
const event = () => { const all = new Set(); return { on: run => { all.add(run); return { dispose: () => all.delete(run) }; }, fire: value => { for (const run of all) run(value); }, get count() { return all.size; } }; };
function typing({ watched = true, engine = true } = {}) {
  const base = fake(), { vscode } = base, asked = [], events = { edit: event(), close: event(), created: event(), deleted: event(), renamed: event(), folders: event(), settings: event(), came: event(), went: event(), written: event(), projects: event() };
  const state = { state: 'running', ready: true, runtimeIdentity: 'one', indexGeneration: 1, projectAnalysis: { active: false } }, now = { time: 1e6 }; let offers = { ...fixes }, fails = false, held;
  const fileUri = name => ({ scheme: 'file', authority: '', fsPath: `D:\\p\\${name.replaceAll('/', '\\')}`, path: `/D:/p/${name}`, toString: () => `file:///d%3A/p/${name}` });
  const open = (name, text) => { const uri = fileUri(name), rows = () => own.text.split('\n'); const own = { uri, languageId: name.endsWith('.java') ? 'java' : 'plaintext', version: 1, isClosed: false, text,
    getText: range => range ? rows()[range.start.line].slice(range.start.character, range.end.character) : own.text, offsetAt: at => rows().slice(0, at.line).join('\n').length + (at.line ? 1 : 0) + at.character }; vscode.workspace.textDocuments.push(own); return own; };
  vscode.workspace.textDocuments = []; const document = open('Typed.java', TYPED);
  vscode.Uri = { parse: value => vscode.workspace.textDocuments.find(item => item.uri.toString() === value)?.uri ?? { scheme: 'file', toString: () => value } };
  // The engine finds each of the names anew after an edit.
  vscode.languages.getDiagnostics = uri => { const own = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString()); return own.text.split('\n').flatMap((row, line) => [...row.matchAll(/\b(?:List|Date|Shelf)\b/gu)].filter(() => !row.startsWith('import'))
    .map(({ 0: name, index }) => ({ source: 'Java', severity: 0, code: '16777218', message: `${name} cannot be resolved to a type`, range: new vscode.Range(line, index, line, index + name.length) }))); };
  Object.assign(vscode.workspace, { onDidChangeTextDocument: events.edit.on, onDidCloseTextDocument: events.close.on, onDidCreateFiles: events.created.on, onDidDeleteFiles: events.deleted.on, onDidRenameFiles: events.renamed.on, onDidChangeWorkspaceFolders: events.folders.on, onDidChangeConfiguration: events.settings.on,
    ...watched && { createFileSystemWatcher: () => ({ onDidCreate: events.came.on, onDidDelete: events.went.on, onDidChange: events.written.on, dispose() {} }) } });
  // All providers together have more to say than the engine, and in another order.
  const run = vscode.commands.executeCommand; vscode.commands.executeCommand = async (id, uri, range, ...rest) => { const answer = await run(id, uri, range, ...rest); if (id !== 'vscode.executeCodeActionProvider') return answer;
    const name = vscode.workspace.textDocuments.find(item => item.uri === uri).getText(range); return [{ title: 'Autowire', kind: { value: 'quickfix' } }, ...(offers[name] ?? []).toReversed().map(owner => ({ title: `Import '${name}' (${owner})`, kind: { value: 'quickfix' } }))]; };
  const java = { getState: () => state, workbench: { onDidChange: events.projects.on },
    typeImportActions: async (target, range, diagnostic) => { const there = () => vscode.workspace.textDocuments.find(item => item.uri.toString() === target.uri).getText(range); let name = there(); asked.push(name); if (fails) throw Error('The Java engine stopped.');
      assert.deepEqual([diagnostic.source, diagnostic.code, diagnostic.severity, diagnostic.message], ['Java', '16777218', 1, `${name} cannot be resolved to a type`]);
      // An answer that takes its time is one for the text of then.
      if (held) { await held; name = there(); }
      return [...(offers[name] ?? []).map(owner => ({ title: `Import '${name}' (${owner})`, kind: 'quickfix', data: {} })), { title: `Create class '${name}'`, kind: 'quickfix' }]; } };
  const hint = registerImportHint(vscode, { ...engine && { java }, clock: () => now.time });
  const edit = (from, to, own = document) => { assert.ok(own.text.includes(from), from); own.text = own.text.replace(from, () => to); own.version++; events.edit.fire({ document: own, contentChanges: [{ text: to }] }); };
  const names = async (own = document) => { asked.length = 0; const answer = await hint.candidates({ uri: own.uri.toString(), caret: 6 }); assert.equal(answer.version, own.version); return [asked.splice(0).sort().join(' '), Object.fromEntries(answer.items.map(item => [item.name, item.candidates]))]; };
  return { ...base, asked, events, state, now, document, edit, names, open, hint, fileUri, offer: next => { offers = { ...offers, ...next }; }, fail: value => { fails = value; },
    /** The engine answers nothing until the function that this gives is called. */
    hold() { let go; held = new Promise(done => { go = done; }); return () => { held = undefined; go(); }; } };
}
const ALL = 'Date List Shelf', FOUND = { List: ['java.util.List', 'java.awt.List'], Date: ['java.util.Date', 'java.sql.Date'] };

test('typing elsewhere in a file asks nobody again, and the actions of others are never asked for', async () => {
  const { edit, names, executed, hint } = typing();
  assert.deepEqual(await names(), [ALL, FOUND]);
  // Each key is an edit, and after each the hint asks for the names again.
  for (const key of '..surround with') { edit('void other() {\n', `void other() {\n${key}`); assert.deepEqual(await names(), ['', FOUND]); }
  edit('        List<String>', '\n        // a line more, class None { }\n        List<String>'); assert.deepEqual(await names(), ['', FOUND], 'the names moved a line down');
  edit('names = null', 'names = "class None { }"'); assert.deepEqual(await names(), ['List', FOUND], 'the statement of a name');
  assert.deepEqual(executed.filter(([id]) => id === 'vscode.executeCodeActionProvider'), []);
  hint.dispose();
  // The answers are those that all providers together give.
  const { document, hint: before } = typing({ engine: false }), { items } = await before.candidates({ uri: document.uri.toString(), caret: 6 }); assert.deepEqual(Object.fromEntries(items.map(item => [item.name, item.candidates])), FOUND); before.dispose();
});

test('what decides about the classes of a name asks for them again', async () => {
  for (const [title, from, to, asked = ALL] of [['an import', 'import java.io.File;', 'import java.io.File;\nimport java.awt.Color;'], ['the package', 'package demo.hint;', 'package demo.other;'], ['a type within the type', '    void other() {', '    static class Inner { }\n    void other() {'],
    ['a type that another can see now', 'class Typed', 'public class Typed'], ['what the type extends', 'class Typed', 'class Typed extends Base'], ['a type the names stand in', '    void go() {', '    class Within { void go() {'],
    ['another use of one name', 'Date when = null', 'Object when = new Date()', 'Date'], ['a word before one name', 'Shelf shelf', 'final Shelf shelf', 'Shelf'], ['one name more', 'void other() {', 'void other() { List all;', 'List']]) {
    const { edit, names, hint } = typing(); await names(); edit(from, to); assert.equal((await names())[0], asked, title); assert.equal((await names())[0], '', `${title}: once`); hint.dispose();
  }
});

test('a class that came, went or changed elsewhere is seen at the next question', async () => {
  const project = typing(), { events, fileUri, names, now, offer, open, edit, hint } = project, twice = async () => [(await names())[0], (await names())[0]]; await names();
  const later = async (title, change, expected = ALL) => {
    change(); assert.equal((await names())[0], expected, title); if (!expected) return;
    // The engine hears of the disk a moment after the editor, so what it says right then is not kept. Then it is.
    now.time += 5000; await names(); assert.deepEqual(await twice(), ['', ''], `${title}: kept again`);
  };
  offer({ Shelf: ['demo.stock'] }); assert.equal((await names())[0], '');
  events.created.fire({ files: [fileUri('stock/Shelf.java')] }); assert.deepEqual(await names(), [ALL, { ...FOUND, Shelf: ['demo.stock.Shelf'] }]); assert.deepEqual(await twice(), [ALL, ALL], 'the engine may not have read it yet'); now.time += 5000; await names();
  await later('a new file on the disk', () => events.came.fire(fileUri('stock/Box.java'))); await later('a folder that went', () => events.went.fire(fileUri('stock'))); await later('a renamed file', () => events.renamed.fire({ files: [{ oldUri: fileUri('A.java'), newUri: fileUri('B.java') }] }));
  await later('a deleted file', () => events.deleted.fire({ files: [fileUri('B.java')] })); await later('a file another program wrote', () => events.written.fire(fileUri('stock/Lid.java'))); await later('a library', () => events.written.fire(fileUri('lib/stock.jar'))); await later('a build file', () => events.written.fire(fileUri('pom.xml')));
  await later('the folders of the workspace', () => events.folders.fire({})); await later('the settings', () => events.settings.fire({})); await later('the projects', () => events.projects.fire());
  // What another file holds counts as it is typed, not only when it is saved.
  const other = open('Other.java', 'package demo.stock;\nclass Other { }\n'), notes = open('notes.txt', 'text'); await names();
  edit('class Other', 'class Date { }\nclass Other', other); assert.equal((await names())[0], ALL); assert.equal((await names())[0], ''); other.isClosed = true; events.close.fire(other); assert.equal((await names())[0], ALL, 'closed without saving');
  // None of these says anything about a class: a text that is no Java, this file itself when it is saved, what a build and Git write.
  edit('text', 'more text', notes); for (const file of ['Typed.java', 'target/classes/demo/Other.class', 'app.log', '.git/index']) events.written.fire(fileUri(file)); for (const file of ['.git/index.lock']) { events.came.fire(fileUri(file)); events.went.fire(fileUri(file)); }
  assert.equal((await names())[0], '');
  // The project itself may stand in a folder of Git.
  project.vscode.workspace.workspaceFolders = [{ uri: fileUri('.git/shop') }]; await later('a class of such a project', () => events.came.fire(fileUri('.git/shop/stock/Box.java'))); events.came.fire(fileUri('.git/shop/.git/index.lock')); assert.equal((await names())[0], '');
  hint.dispose(); for (const [name, { count }] of Object.entries(events)) assert.equal(count, 0, `nobody listens to ${name} any more`);
});

test('an answer is not kept while the engine still reads the project, without a disk that is watched, or for long', async () => {
  let project = typing(); project.state.ready = false; await project.names(); project.edit('void other() {', 'void other() { ;'); assert.equal((await project.names())[0], ALL);
  project.state.ready = true; project.state.projectAnalysis.active = true; await project.names(); project.edit('void other() {', 'void other() { ;'); assert.equal((await project.names())[0], ALL); assert.equal((await project.names())[0], '', 'the same text');
  project.offer({ Shelf: ['demo.stock'] }); project.state.projectAnalysis.active = false; assert.deepEqual(await project.names(), [ALL, { ...FOUND, Shelf: ['demo.stock.Shelf'] }], 'the end of the import, without an edit');
  project.edit('void other() {', 'void other() { ;'); assert.equal((await project.names())[0], ''); project.state.runtimeIdentity = 'two'; assert.equal((await project.names())[0], ALL, 'another engine');
  project.now.time += 60_000; assert.equal((await project.names())[0], ALL, 'a while ago'); assert.equal((await project.names())[0], ''); project.hint.dispose();
  project = typing({ watched: false }); await project.names(); assert.equal((await project.names())[0], ''); project.edit('void other() {', 'void other() { ;'); assert.equal((await project.names())[0], ALL); project.hint.dispose();
});

test('a question that fails offers nothing and is asked again, and one that is on its way is not asked twice', async () => {
  const { fail, names, state, asked, document, hint } = typing(); fail(true); assert.deepEqual(await names(), [ALL, {}]); fail(false); assert.deepEqual(await names(), [ALL, FOUND]);
  // An engine that stopped is not started for the hint.
  state.state = 'stopped'; state.ready = false; assert.deepEqual(await names(), ['', {}]); state.state = 'running'; state.ready = true; asked.length = 0;
  const ask = () => hint.candidates({ uri: document.uri.toString(), caret: 6 }), [one, two] = await Promise.all([ask(), ask()]); assert.deepEqual(one, two); assert.deepEqual(asked.sort().join(' '), ALL); hint.dispose();
});

test('a line typed above the names while the engine works does not lose their hint', async () => {
  const ask = async ({ hint, document }) => { const answer = hint.candidates({ uri: document.uri.toString(), caret: 6 }); await new Promise(setImmediate); return { answer }; }, above = '    // a line more\n    void go() {', nothing = { version: -1, items: [] };
  // The engine finds another word at the place it was asked about, and answers that there is nothing to import.
  let project = typing(), go = project.hold(), { answer: early } = await ask(project); assert.deepEqual(project.asked, ['List']); project.edit('    void go() {', above); go(); assert.deepEqual(await early, nothing);
  assert.deepEqual(await project.names(), [ALL, FOUND]); assert.deepEqual(await project.names(), ['', FOUND], 'that answer is kept'); project.hint.dispose();
  // Nor does the question behind that line wait for the answer to the one before it.
  project = typing(); go = project.hold(); ({ answer: early } = await ask(project)); project.edit('    void go() {', above); const { answer: next } = await ask(project); go(); assert.deepEqual(await early, nothing); assert.deepEqual((await next).items.map(item => item.name), ['List', 'Date']); project.hint.dispose();
});
