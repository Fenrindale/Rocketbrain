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
