'use strict';

// The text that the real Java engine has of a document, when the file changes on the disk around a save, while it is only open, or together with its
// project. It needs the engine of an installed build: ROCKETBRAIN_ENGINE_EXTENSION names the folder of its extension. The rules that
// test/java-engine-text.test.js keeps its copies by are those that were seen here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { rootPom, startRealEngine, writeModule } = require('./helpers/engine-real');
const { SET, registerInheritanceMarks } = require('../src/java/inheritance-marks-vscode');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, options = { skip: !extension && 'needs an installed Java engine', timeout: 400_000 };
async function until(check, time = 120_000) { for (const end = Date.now() + time; !await check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(50); } }
/** A class whose text is told by its fields and methods, one on each line. */
const classOf = (name, folder, ...fields) => `package ${folder};\n\npublic class ${name} {\n${fields.map(field => `    int ${field};\n`).join('')}\n    int sum() {\n        return ${fields.join(' + ')};\n    }\n}\n`;
const membersOf = text => text.split('\n').flatMap((line, at) => { const found = /^\s+int (\w+)(;|\()/u.exec(line); return found ? [`${found[1]} ${at}:${line.indexOf(found[1])}`] : []; });

test('the engine has the text of the editor, whatever comes from the disk', options, async t => {
  const run = await startRealEngine(t, { extension, modules: ['core', 'web'] }), { editor, java, root, client } = run, { vscode, open, edit, save, seen, offsetAt } = editor; let count = 0;
  await java.start(); await until(() => java.getState().ready); await wait(2000);
  const uriOf = document => client().code2ProtocolConverter.asUri(document.uri), ask = (method, params) => client().sendRequest(method, params);
  const show = (module, ...fields) => { const name = `Till${++count}`, file = path.join(root, module, 'src', 'main', 'java', module, `${name}.java`), text = classOf(name, module, ...fields); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); seen('Create', file); return open(file, text); };
  const write = (document, text) => fs.writeFileSync(document.uri.fsPath, text);
  const engineHas = async document => { const found = [], walk = items => { for (const item of items ?? []) { if (/^\w+(?:\(\))?$/u.test(item.name) && [6, 8].includes(item.kind)) { const { start } = (item.selectionRange ?? item.location.range); found.push(`${item.name.replace('()', '')} ${start.line}:${start.character}`); } walk(item.children); } }; walk(await ask('textDocument/documentSymbol', { textDocument: { uri: uriOf(document) } })); return found; };
  const format = async document => {
    const edits = await ask('textDocument/formatting', { textDocument: { uri: uriOf(document) }, options: { tabSize: 4, insertSpaces: true } }); let { text } = document;
    for (const { range, newText } of [...edits ?? []].reverse()) text = text.slice(0, offsetAt(text, range.start)) + newText + text.slice(offsetAt(text, range.end)); return text;
  };
  /** Both texts are the same soon, and stay so; what the engine makes of the format is then right as well. */
  const isSame = async (document, message) => {
    const wanted = membersOf(document.text); await until(async () => String(await engineHas(document)) === String(wanted), 5000).catch(() => {}); await wait(300); assert.deepEqual(await engineHas(document), wanted, message);
    assert.equal(await format(document), document.text, `${message}, formatted`);
  };
  const outside = document => document.text.replace('    int a;\n', '    int out;\n    int a;\n'), read = document => { edit(document, '    int a;\n', '    int out;\n    int a;\n'); assert.equal(document.text, fs.readFileSync(document.uri.fsPath, 'utf8')); };

  for (const gap of [0, 0, 20, 60, 120, 250]) {
    const document = show('core', 'a', 'b'); await wait(300); edit(document, 'int b;', 'int b;\n    int c;'); write(document, document.text); const other = outside(document);
    if (gap) { save(document); await wait(gap); } write(document, other); if (!gap) save(document); await wait(gap ? 100 : 0); read(document); seen('Change', document.uri.fsPath); await isSame(document, `another program wrote ${gap} ms after the save`);
    edit(document, '    int out;\n', ''); await isSame(document, 'undone'); edit(document, '    int a;\n', '    int out;\n    int a;\n'); edit(document, 'int c;', 'int c;\n    int d;'); await isSame(document, 'typed on');
  }
  // Asked for in the moment of the save, while the editor still shows its own text.
  for (let round = 0; round < 8; round++) {
    const document = show('core', 'a', 'b'); await wait(200); edit(document, 'int b;', 'int b;\n    int c;'); edit(document, '        return', '  return'); write(document, outside(document)); save(document); await wait(round);
    assert.equal(await format(document), document.text.replace('  return', '        return'), `formatted ${round} ms after the save`);
  }
  const typed = show('core', 'a', 'b'); await wait(300); edit(typed, 'int b;', 'int b;\n    int c;'); write(typed, typed.text); edit(typed, '    int a;\n', '    int more;\n    int a;\n'); save(typed); await isSame(typed, 'typed on while it was saved');
  const opened = show('core', 'a', 'b'); await isSame(opened, 'opened'); write(opened, outside(opened)); seen('Change', opened.uri.fsPath); await wait(1500); await isSame(opened, 'the engine heard of the file, the editor has not read it'); read(opened); await isSame(opened, 'read');
  const saved = show('core', 'a', 'b'); await wait(300); edit(saved, 'int b;', 'int b;\n    int c;'); write(saved, saved.text); save(saved); await wait(300); write(saved, outside(saved)); seen('Change', saved.uri.fsPath); await wait(1500); await isSame(saved, 'the same after a save'); read(saved); await isSame(saved, 'read after a save');
  const moved = show('core', 'a', 'b'); await wait(300); edit(moved, 'int b;', 'int b;\n    int c;'); const target = moved.uri.fsPath.replace(/Till(\d+)\.java$/u, 'Moved$1.java'), before = fs.readFileSync(moved.uri.fsPath, 'utf8');
  fs.renameSync(moved.uri.fsPath, target); editor.close(moved); const renamed = open(target, before); edit(renamed, undefined, moved.text); seen('Delete', moved.uri.fsPath); seen('Create', target); await isSame(renamed, 'a file with unsaved text got another name'); await wait(1000); edit(renamed, '    int a;\n', '    int more;\n    int a;\n'); await isSame(renamed, 'typed after that');

  // A module goes from the build and comes back, and one is new: its file was open before the build named it.
  const change = (...lists) => ask('workspace/executeCommand', { command: 'java.project.changeImportedProjects', arguments: lists }), folder = vscode.Uri.file(root).toString(), pom = path.join(root, 'pom.xml');
  const kept = show('core', 'a', 'b'); await wait(300); edit(kept, 'int b;', 'int b;\n    int c;'); await isSame(kept, 'before');
  fs.writeFileSync(pom, rootPom(['web'])); seen('Change', pom); await change([], [], [`${folder}/core`]); edit(kept, '    int a;\n', '    int more;\n    int a;\n');
  writeModule(root, 'extra'); const early = show('extra', 'a', 'b'); await wait(500); edit(early, 'int b;', 'int b;\n    int c;');
  fs.writeFileSync(pom, rootPom(['core', 'web', 'extra'])); seen('Change', pom); seen('Create', path.join(root, 'extra', 'pom.xml')); await wait(500); await change([`${folder}/core/pom.xml`, `${folder}/extra/pom.xml`], [], []);
  await isSame(kept, 'the module is back'); await isSame(early, 'the module is new'); for (const document of [kept, early]) { edit(document, 'int c;', 'int c;\n    int d;'); await isSame(document, 'typed after that'); }
  const places = await ask('textDocument/references', { textDocument: { uri: uriOf(early) }, position: { line: 3, character: 8 }, context: { includeDeclaration: true } }); assert.equal(places.length, 2, 'found once');
});

test('the marks of an enum are right after another program has brought back a constant in the moment of a save', options, async t => {
  const { editor, java, root } = await startRealEngine(t, { extension, modules: ['core'] }), { vscode, seen, open, edit, save, offsetAt } = editor, file = path.join(root, 'core', 'src', 'main', 'java', 'core', 'Tone.java');
  const constant = '    HIGH {\n        @Override\n        int pitch() { return 2; }\n    };\n', text = `package core;\n\npublic enum Tone {\n    LOW,\n${constant}\n    int pitch() { return 1; }\n}\n`;
  await java.start(); await until(() => java.getState().ready); fs.writeFileSync(file, text); seen('Create', file); const tone = open(file, text); await wait(2000);
  tone.positionAt = offset => { const before = tone.text.slice(0, offset).split('\n'); return new vscode.Position(before.length - 1, before.at(-1).length); }; tone.offsetAt = point => offsetAt(tone.text, point);
  let marks = ''; vscode.window.visibleTextEditors = [{ document: tone, visibleRanges: [new vscode.Range(0, 0, 20, 0)] }]; vscode.commands.executeCommand = async (id, value) => { if (id === SET) marks = value.marks.map(({ kind, line }) => `${kind} ${line}`).join(', '); };
  const beside = registerInheritanceMarks(vscode, { java, output: { appendLine() {} } }), all = 'overridden 2, overriding 6, overridden 9'; t.after(() => beside.dispose()); await until(() => marks === all, 20_000);
  for (const gap of [0, 20, 60, 120]) {
    edit(tone, constant, '    \n'); await wait(60); fs.writeFileSync(file, tone.text); fs.writeFileSync(file, text); save(tone); await wait(gap); edit(tone, '    \n', constant); assert.equal(tone.text, text); seen('Change', file);
    await until(() => marks === all, 10_000); await wait(700); assert.equal(marks, all, `read ${gap} ms after the save`);
    edit(tone, 'public enum', 'public class'); await until(() => marks !== all, 10_000); edit(tone, 'public class', 'public enum'); await until(() => marks === all, 10_000);
  }
});

test('a key reaches the engine as soon as before in a file of 20,000 lines', options, async t => {
  const { editor, java, root, client } = await startRealEngine(t, { extension, modules: ['core'] }), file = path.join(root, 'core', 'src', 'main', 'java', 'core', 'Long.java'), text = classOf('Long', 'core', ...Array.from({ length: 20_000 }, (_, at) => `f${at}`)).replace(/return .*;/u, 'return f0;');
  fs.writeFileSync(file, text); await java.start(); await until(() => java.getState().ready); const document = editor.open(file, text); await wait(8000);
  // The engine takes its messages in one after the other: what is answered after a key has that key in it.
  const connection = client().activeConnection(), send = connection.sendNotification.bind(connection), sizes = [], keys = []; connection.sendNotification = (type, params) => { if ((type.method ?? type) === 'textDocument/didChange') sizes.push(JSON.stringify(params).length); return send(type, params); };
  for (let at = 0; at < 60; at++) { const start = performance.now(); editor.edit(document, 'return f0', 'return f0'); await client().sendRequest('workspace/executeCommand', { command: 'java.project.getAll', arguments: [] }); keys.push(performance.now() - start); }
  const [first, ...others] = keys, middle = others.sort((a, b) => a - b)[others.length >> 1]; t.diagnostic(`the first key ${first.toFixed(1)} ms with ${sizes[0]} characters, the others ${middle.toFixed(1)} ms with ${sizes[1]}`);
  assert.ok(sizes.slice(1).every(size => size < 400)); assert.ok(middle < 200); assert.ok(first < 1000);
});
