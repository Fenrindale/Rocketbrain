'use strict';

// Trailing spaces go when a file is saved: those of the changed lines, but for the line where the caret stands in or behind them
// (desktop/workbench/rocketbrainTrailingSpaces.ts, desktop/trailing-spaces.cjs), as IntelliJ IDEA 2026.3 does. With a checkout of the pinned
// Code OSS in ROCKETBRAIN_CODEOSS_SOURCE its own part of the save, as we patch it, runs over the real text model and its undo steps.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { files: [file] } = require('../desktop/trailing-spaces.cjs');
const { patchSource, patchText } = require('../desktop/detected-indent.cjs');
const { loadTyping, openTyping } = require('./helpers/typing-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), own = path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTrailingSpaces.ts');
const registered = [];
/** The names the module takes from the workbench: a service is its own name. */
const given = { Registry: { as: id => ({ registerConfiguration: node => registered.push([id, node]) }) }, ICommandService: 'commands', IConfigurationService: 'configuration', ITextFileService: 'textFiles' };
const run = text => { const module = { exports: {} }; Function('module', 'exports', 'require', text)(module, module.exports, () => given); return module.exports; };
const { trailingSpacesAfter, trailingSpacesOf } = run(esbuild.buildSync({ entryPoints: [own], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['../../*', '../services/*'] }).outputFiles[0].text);

test('the save asks for the lines where the pinned source has the place once, and the build writes it', () => {
  const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n'));
  assert.throws(() => patchText(file, source + source), /missing or repeated/u); assert.throws(() => patchSource(file, source), /Unexpected original/u);
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${file.sourcePath}'`)); assert.match(read('desktop/patch-workbench.cjs'), /\.\.\.trailingSpacesFiles, .*\]\.map/u);
  assert.match(read('desktop/patch-workbench.cjs'), /const debugModules = \[.*'TrailingSpaces'/u);
});

test('changed lines move with the text around them', () => {
  const change = (startLineNumber, endLineNumber, text) => ({ range: { startLineNumber, endLineNumber }, text }), after = (lines, ...changes) => trailingSpacesAfter(lines, changes);
  assert.deepEqual(after([], change(3, 3, 'x')), [[3, 3]]);
  assert.deepEqual(after([[5, 5]], change(2, 2, '\n\n')), [[2, 4], [7, 7]]);
  assert.deepEqual(after([[5, 5], [9, 9]], change(2, 7, '')), [[2, 2], [4, 4]]);
  assert.deepEqual(after([[4, 8]], change(6, 6, 'a\r\nb')), [[4, 9]]);
  assert.deepEqual(after([[1, 1]], change(2, 2, 'x')), [[1, 2]]);
  // Several edits of one step, told from the last one to the first, also two of them on one line.
  assert.deepEqual(after([[4, 4], [10, 10]], change(8, 8, '\n'), change(3, 3, 'b'), change(3, 3, 'a'), change(1, 2, '')), [[1, 3], [7, 8], [10, 10]]);
  // Against lines that know it themselves.
  let seed = 7; const random = count => (seed = seed * 16807 % 2147483647) % count;
  for (let round = 0; round < 300; round++) {
    let lines = Array.from({ length: 12 }, () => random(3) === 0), changes = [], from = 1;
    const ranges = marks => marks.reduce((made, marked, index) => { if (marked) { const last = made.at(-1); if (last && last[1] === index) last[1]++; else made.push([index + 1, index + 1]); } return made; }, []), before = ranges(lines);
    while (from <= 12 && changes.length < 4) { const start = from + random(4), end = Math.min(12, start + random(3)); if (start > 12) break; changes.push(change(start, end, '\n'.repeat(random(3)))); from = end + 1; }
    changes.reverse(); for (const { range, text } of changes) lines.splice(range.startLineNumber - 1, range.endLineNumber - range.startLineNumber + 1, ...text.split('\n').map(() => true));
    assert.deepEqual(trailingSpacesAfter(before, changes), ranges(lines));
  }
});

let typing; const typed = () => typing ??= loadTyping(checkout);
/** A file with the caret where the text has a "|", saved as Code OSS saves it. */
async function open(marked, settings = {}) {
  const { editor, model, undo, shown } = openTyping(await typed(), marked), source = patchSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8'));
  const body = source.slice(source.indexOf('export class TrimWhitespaceParticipant'), source.indexOf('export class FinalNewLineParticipant')); assert.ok(body.includes('findEditor('));
  const contents = `import { trimTrailingWhitespace } from './editor/common/commands/trimTrailingWhitespaceCommand.js'; import { Position } from './editor/common/core/position.js';
    const { trailingSpacesOf } = globalThis.rbTrailing, SaveReason = { EXPLICIT: 1, AUTO: 2 }, SnippetController2 = { get: () => null }, IConfigurationService = () => {}, ICodeEditorService = () => {}, IInstantiationService = () => {};\n${body}`;
  globalThis.rbTrailing = { trailingSpacesOf: loadAgain() };
  const { TrimWhitespaceParticipant } = run(esbuild.buildSync({ stdin: { contents, resolveDir: path.join(checkout, 'src', 'vs'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } }).outputFiles[0].text);
  const listeners = {}, on = name => listener => { (listeners[name] ??= []).push(listener); return { dispose() {} }; }, fire = (name, value) => { for (const listener of listeners[name] ?? []) listener(value); };
  let saved = model.getAlternativeVersionId(); const writes = [];
  const file_ = { resource: 'file:///A.java', textEditorModel: model, isDirty: () => model.getAlternativeVersionId() !== saved, isReadonly: () => false };
  const values = { 'files.trimTrailingWhitespace': true, 'files.trimTrailingWhitespaceInRegexAndStrings': true, ...settings }, configuration = { getValue: key => values[key] };
  const services = { configuration, commands: { onWillExecuteCommand: on('command') }, textFiles: { files: { models: [file_], onDidResolve: on('resolve'), onDidSave: on('save'), onDidRevert: on('revert') } } };
  const shownEditor = Object.assign(editor, { hasModel: () => true, hasTextFocus: () => true }); model.isAttachedToEditor = () => true;
  // Made and given its rules by the lines that register it in Code OSS.
  const register = /^\t\tconst trimWhitespace = [\s\S]+?addSaveParticipant\(trimWhitespace\)\);$/mu.exec(source)[0]; let participant;
  Function('TrimWhitespaceParticipant', 'trailingSpacesOf', 'SaveReason', esbuild.transformSync(`(function () {\n${register}\n})`, { loader: 'ts' }).code.replace(/;\s*$/u, '').replace(/^/u, 'return '))(TrimWhitespaceParticipant, globalThis.rbTrailing.trailingSpacesOf, { EXPLICIT: 1 }).call({
    _register: value => value, textFileService: { files: { addSaveParticipant: made => { participant = made; } } },
    instantiationService: { createInstance: Type => new Type(configuration, { listCodeEditors: () => [shownEditor] }), invokeFunction: (work, ...args) => work({ get: name => services[name] }, ...args) } });
  const write = async (reason, during) => { if (!file_.isDirty()) return; model.pushStackElement(); await participant.participate(file_, { reason }); const version = model.getAlternativeVersionId(); writes.push(model.getValue()); during?.(); saved = version; fire('save', { model: file_ }); };
  const put = (line, column, text, end = column) => { editor.pushUndoStop(); editor.executeEdits('test', [{ range: { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: end }, text }]); };
  const caret = (line, column) => editor._getViewModel().setSelections('test', [new typing_.Selection(line, column, line, column)]), typing_ = await typed();
  return { model, writes, values, put, caret, undo, shown, fire, file: file_, /** Ctrl+S. */ async save(during) { fire('command', { commandId: 'workbench.action.files.saveFiles' }); await write(1, during); return model.getValue(); }, async autoSave() { await write(2); return model.getValue(); } };
}
/** The module once more: each window has its own tracker. */
function loadAgain() { return run(esbuild.buildSync({ entryPoints: [own], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['../../*', '../services/*'] }).outputFiles[0].text).trailingSpacesOf; }

test('the class is still made as Code OSS makes it, and then clears every line but that of the caret', real, () => {
  const pinned = fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8').replaceAll('\r\n', '\n'), source = patchSource(file, pinned);
  const made = text => /class TrimWhitespaceParticipant[\s\S]+?(\tconstructor\([\s\S]+?\n\t\})/u.exec(text)[1]; assert.equal(made(source), made(pinned));
  assert.match(source, /const ops = this\.trailingSpaces \? [^\n]+\n\t\t\t: trimTrailingWhitespace\(model, cursors, trimInRegexesAndStrings\);/u);
});

test('a save clears the changed lines and leaves the others', real, async () => {
  const { put, save, writes } = await open('one  \ntwo  \nthree\t \n|');
  assert.equal(await save(), 'one  \ntwo  \nthree\t \n'); assert.equal(writes.length, 0);
  put(2, 1, 'x'); assert.equal(await save(), 'one  \nxtwo\nthree\t \n');
  // They are the lines changed since the last save.
  put(1, 1, 'y'); assert.equal(await save(), 'yone\nxtwo\nthree\t \n'); put(3, 1, 'a\nb'); assert.equal(await save(), 'yone\nxtwo\na\nbthree\n');
});

test('the line of the caret keeps its spaces while the caret is in or behind them, and loses them with the next save', real, async () => {
  const { put, caret, save, writes, model } = await open('one\ntwo|\n'); put(2, 4, '   ');
  caret(2, 7); assert.equal(await save(), 'one\ntwo   \n'); caret(2, 5); put(1, 1, 'x'); assert.equal(await save(), 'xone\ntwo   \n'); assert.equal(writes.length, 2);
  // Nothing was typed since, and yet the file is written.
  caret(1, 1); assert.equal(await save(), 'xone\ntwo\n'); assert.equal(writes.length, 3); await save(); assert.equal(writes.length, 3); assert.equal(model.getLineCount(), 3);
});

test('a caret before the spaces does not hold them', real, async () => {
  for (const column of [1, 4]) { const { put, caret, save } = await open('one\ntwo|\n'); put(2, 4, '   '); caret(2, column); assert.equal(await save(), 'one\ntwo\n'); }
});

test('one undo brings the spaces back with what was typed, and the line counts as changed again', real, async () => {
  const { put, caret, save, undo, model } = await open('one  \n|'); put(1, 1, 'x'); caret(2, 1); assert.equal(await save(), 'xone\n');
  undo(); assert.equal(model.getValue(), 'one  \n'); caret(2, 1); assert.equal(await save(), 'one\n');
});

test('what is typed while the file is written waits for the next save', real, async () => {
  const { put, caret, save, model } = await open('one\ntwo\n|'); put(1, 4, ' '); caret(3, 1); await save(() => put(2, 4, '  ')); assert.equal(model.getValue(), 'one\ntwo  \n'); caret(3, 1); assert.equal(await save(), 'one\ntwo\n');
});

test('a text that comes from the disk again has no changed lines', real, async () => {
  for (const [name, value] of [['resolve', file => ({ model: file })], ['revert', file => file]]) {
    const { put, caret, save, fire, file } = await open('one\ntwo\n|'); put(1, 4, '  '); fire(name, value(file)); put(2, 4, ' '); caret(3, 1); assert.equal(await save(), 'one  \ntwo\n');
  }
});

test('the settings: every line, no regard for the caret, and nothing at all', real, async () => {
  const all = await open('one  \ntwo\n|', { 'rocketbrain.editor.trailingSpacesLines': 'all' }); all.put(2, 1, 'x'); assert.equal(await all.save(), 'one\nxtwo\n');
  const caret = { 'rocketbrain.editor.keepTrailingSpacesOnCaretLine': false };
  const moved = await open('one|\n', caret); moved.put(1, 4, '  '); moved.caret(1, 6); assert.equal(await moved.save(), 'one\n');
  // A save by itself does not move the caret of somebody who types.
  const itself = await open('one|\n', caret); itself.put(1, 4, '  '); itself.caret(1, 6); assert.equal(await itself.autoSave(), 'one  \n');
  const off = await open('one\n|', { 'files.trimTrailingWhitespace': false }); off.put(1, 4, '  '); off.caret(2, 1); assert.equal(await off.save(), 'one  \n');
  // Turned on later, it begins with what is changed from then on.
  off.values['files.trimTrailingWhitespace'] = true; assert.equal(await off.save(), 'one  \n');
});

test('the settings are those of the application, with the defaults of the originals', () => {
  registered.length = 0; const none = () => ({ dispose() {} });
  trailingSpacesOf({ get: name => ({ configuration: { getValue() {} }, commands: { onWillExecuteCommand: none }, textFiles: { files: { models: [], onDidResolve: none, onDidSave: none, onDidRevert: none } } })[name] }, () => {});
  const [[id, { properties }]] = registered; assert.equal(id, 'base.contributions.configuration');
  assert.deepEqual(Object.entries(properties).map(([key, value]) => [key, value.default, value.scope]), [['rocketbrain.editor.trailingSpacesLines', 'changed', 1], ['rocketbrain.editor.keepTrailingSpacesOnCaretLine', true, 1]]);
});
