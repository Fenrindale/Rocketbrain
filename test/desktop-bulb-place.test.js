'use strict';

// Where the bulb of Alt+Enter stands (dimIntentionBulb in desktop/workbench/rocketbrainIntentionFilter.ts), with the real bulb of Code OSS
// in a browser: in the gutter, in the free place of a line, and never over a letter. Needs a checkout of the pinned Code OSS in
// ROCKETBRAIN_CODEOSS_SOURCE.
const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false);

// The registry of icons gives back the icon it is given.
const icons = { name: 'icons', setup(build) { build.onResolve({ filter: /iconRegistry\.js$/ }, () => ({ path: 'icons', namespace: 'icons' })); build.onLoad({ filter: /.*/, namespace: 'icons' }, () => ({ contents: 'export const registerIcon = (id, icon) => icon;', loader: 'js' })); } };

test('the bulb stands in the gutter or in a free place, and goes out where it would cover a letter', { skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addScriptTag({ content: await codeOssBundle("export { LightBulbWidget } from './editor/contrib/codeAction/browser/lightBulbWidget.js'; export { EditorOption } from './editor/common/config/editorOptions.js';",
    { own: /^editor\/(?:contrib\/codeAction\/browser\/lightBulbWidget|common\/config\/editorOptions|common\/core\/.+|common\/model\/utils)\.ts$/u, plugins: [icons] }) });
  await page.addScriptTag({ content: await workbenchBundle("export { dimIntentionBulb } from './rocketbrainIntentionFilter';") });
  await page.evaluate(() => {
    /** Where the bulb is for a text (| is the caret) with marks in the gutter of some lines: a place, gutter or none. */
    window.bulb = (text, marked = []) => {
      const lines = text.replace('|', '').split('\n'), before = text.slice(0, text.indexOf('|')).split('\n'), at = { lineNumber: before.length, column: before.at(-1).length + 1 }, none = () => ({ dispose() {} });
      const model = { getLanguageId: () => 'sql', getValue: () => lines.join('\n'), getOffsetAt: () => text.indexOf('|'), validatePosition: place => place, getOptions: () => ({ tabSize: 4 }), getLineContent: line => lines[line - 1], getLineCount: () => lines.length };
      const values = new Map([[code.EditorOption.lightbulb, { enabled: 'on' }], [code.EditorOption.fontInfo, { spaceWidth: 8 }], [code.EditorOption.lineHeight, 20]]); let gutter;
      const editor = { addContentWidget() {}, removeContentWidget() {}, layoutContentWidget() {}, onDidChangeModelContent: none, onMouseDown: none, hasTextFocus: () => true, getModel: () => model, getOption: id => values.get(id), getOptions: () => ({ get: id => values.get(id) }),
        getSelection: () => ({ isEmpty: () => true, getPosition: () => at, startLineNumber: at.lineNumber }), getTopForLineNumber: line => line * 20, getLineDecorations: line => marked.includes(line) ? [{ options: { glyphMarginClassName: 'rb-run-ok' } }] : [],
        changeDecorations: change => change({ addDecoration: range => { gutter = range.startLineNumber; return 'bulb'; }, changeDecoration() {}, changeDecorationOptions() {}, removeDecoration() { gutter = undefined; } }) };
      const widget = new code.LightBulbWidget(editor, { onDidUpdateKeybindings: none, lookupKeybinding: () => undefined });
      widget.update({ validActions: [{ action: { title: 'Introduce alias', kind: 'refactor' } }] }, { type: 1 }, at);
      const place = widget.getPosition()?.position; return place ? `${place.lineNumber}:${place.column}` : gutter ? 'gutter' : 'none';
    };
  });
  const cases = [['|select id from people;'], ['|select id from people;', [1]], ['select 1;\n|select 2;'], ['select 1;\n|select 2;', [2]], ['class A {\nint a;|\nint b;\n}'], ['class A {\nint a;|\nint b;\n}', [2]], ['|\nselect 1;'],
    ['class A {\n    int a;|\n}'], ['class A {\n    int a;|\n}', [2]], ['class A {\n\tint a;\n}|', [3]], ['select 1;\n\n|select 2;', [3]], ['a\n|select 2;', [2]], [' select 1;\n|select 2;', [2]]];
  const places = () => page.evaluate(list => list.map(([text, marked]) => window.bulb(text, marked)), cases), before = await places();
  await page.evaluate(() => made.dimIntentionBulb(code.LightBulbWidget));
  // A run mark, an error or a breakpoint in the gutter leaves no place there. The bulb of Code OSS then stands at the start of a line, on its first letter.
  assert.deepEqual(before, ['gutter', '1:1', 'gutter', '1:1', 'gutter', '2:1', '2:1', '2:1', '2:1', '2:1', '2:1', '1:2', '1:1']);
  assert.deepEqual(await places(), ['gutter', 'none', 'gutter', 'none', 'gutter', 'none', 'none', '2:1', '2:1', '2:1', '2:1', '1:2', 'none']);
  assert.deepEqual(errors, []);
});
