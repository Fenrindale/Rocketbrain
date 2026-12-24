'use strict';

// The editors that stand in windows of ours, such as the preview of Search Everywhere: what they are made with
// (desktop/workbench/rocketbrainPreviewServices.ts). Code OSS is a stand-in that has only the services of its window.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench');
const contents = `export const IInstantiationService = 'make', ITextModelService = 'texts', IEditorProgressService = 'progress', emptyProgressRunner = { done() {} };
export class CodeEditorWidget {} export class ServiceCollection { constructor(...entries) { this.own = new Map(entries); } } export const URI = { parse: value => value };
export const CommandsRegistry = { registerCommand(id, run) { this[id] = run; return { dispose() {} }; } };`;

test('the preview of Search Everywhere has the service an editor needs for its intentions, and lets it go with the editor', async () => {
  const code = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } }, made = { exports: {} };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents: "export { connectSearchPreview, searchPreviewCommand } from './rocketbrainSearchEverywhere'; export { CommandsRegistry } from '../../code';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', plugins: [code], logLevel: 'silent' });
  Function('module', 'exports', text)(made, made.exports); const { connectSearchPreview, searchPreviewCommand, CommandsRegistry } = made.exports, seen = []; let progress;
  const editor = { setModel: model => seen.push(model ? `shows ${model.name}` : 'empty'), getModel: () => ({ getLineCount: () => 9, getLineMaxColumn: () => 20 }), createDecorationsCollection: () => ({ clear() {} }), setPosition() {}, revealRangeInCenter() {}, setScrollTop() {}, dispose: () => seen.push('editor gone') };
  const make = { createInstance() { throw Error('The window has no service editorProgressService.'); }, createChild: ({ own }) => { progress = own.get('progress'); return { createInstance: () => { seen.push('made'); return editor; }, dispose: () => seen.push('services gone') }; } };
  const texts = { createModelReference: async name => ({ object: { textEditorModel: { name } }, dispose: () => seen.push(`${name} gone`) }) }, place = uri => ({ uri, line: 2, column: 1, endLine: 2, endColumn: 4, mark: true }), turn = () => new Promise(done => setImmediate(done));
  connectSearchPreview(); const preview = CommandsRegistry[searchPreviewCommand]({ get: id => ({ make, texts })[id] }, { ownerDocument: {} });
  preview.show(place('One.java')); await turn(); preview.show(place('Two.java')); await turn(); preview.dispose();
  assert.deepEqual(seen, ['made', 'shows One.java', 'shows Two.java', 'One.java gone', 'empty', 'editor gone', 'services gone', 'Two.java gone']);
  // It shows nothing, and waits for the work as the one of the editor area.
  let isDone = false; const work = progress.showWhile(new Promise(done => setImmediate(() => { isDone = true; done(); }))); progress.show(true).done(); assert.equal(isDone, false); await work; assert.equal(isDone, true);
});

test('each editor outside of the editor area has these services, or names the few parts it needs', () => {
  let count = 0;
  for (const name of fs.readdirSync(workbench).filter(file => file.endsWith('.ts'))) {
    const source = fs.readFileSync(path.join(workbench, name), 'utf8');
    for (const { index } of source.matchAll(/\bcreateInstance\((?:CodeEditorWidget|DiffEditorWidget)\b/gu)) {
      count++; const before = source.slice(0, index), whole = source.slice(index, index + 2500);
      assert.ok(/\bpreviewServices\((?:make|instantiation)\)/u.test(before.slice(-2500)) || /\bcontributions: /u.test(whole), name);
    }
  }
  assert.ok(count >= 7, `${count} editors`);
});
