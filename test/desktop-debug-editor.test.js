'use strict';

// The calls that Step Into can go into, marked in the text, and the bar of changed code (desktop/workbench/rocketbrainDebugEditor.ts,
// docs/desktop-05960-debugger-settings.md), in the real editor of Code OSS. Needs its checkout in ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { editorScript, editorStyles } = require('./helpers/code-oss-editor');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), shots = process.env.RB_PD_SHOTS, module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export { debugCallName } from './rocketbrainDebugEditor';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);

test('the name of the last call of an expression', () => {
  const name = text => { const found = module_.exports.debugCallName(text); return found && text.slice(found.from, found.to); };
  assert.deepEqual(['total(base)', 'shelf.getName()', 'a.first(1).second( 2 )', 'new Shelf<>(3)', 'List.<String>of("(", \')\')', 'new int[3]', 'this.<A, B<C>>pair(f(1), g())', 'x + 1', 'call(")\\"(")'].map(name), ['total', 'getName', 'second', 'Shelf', 'of', undefined, 'pair', undefined, 'call']);
});

const MAIN = `class Main {
    public static void main(String[] args) {
        int base = 3;
        String text = join(shelf.getName(), String.valueOf(total(base)));
        String more = join(shelf
                .getName(), text);
    }
}
`;
const target = (id, line, label) => { const column = MAIN.split('\n')[line - 1].indexOf(label) + 1; return { id, label, line, column, endLine: line, endColumn: column + label.length }; };
const CALLS = [target(1, 4, 'join(shelf.getName(), String.valueOf(total(base)))'), target(2, 4, 'shelf.getName()'), target(3, 4, 'String.valueOf(total(base))'), target(4, 4, 'total(base)')];

let browser, scripts;
test.before(async () => { if (skip) return; browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); scripts = [await editorScript(), await workbenchBundle("export { chooseDebugStep, connectHotSwap } from './rocketbrainDebugEditor';")]; });
test.after(() => browser?.close());
async function open(t) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 420 } }), errors = []; page.on('pageerror', error => errors.push(error.stack)); t.after(() => page.close());
  await page.setContent(`<!DOCTYPE html><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0;background:#191a1c;font:13px 'Segoe UI';--vscode-editor-selectionBackground:#214283;--vscode-focusBorder:#3574f0;--vscode-editorWidget-background:#2b2d30;--vscode-editorWidget-foreground:#dfe1e5"><div id="box" style="position:absolute;left:20px;top:20px;width:900px;height:360px"></div></div>`);
  await page.addStyleTag({ content: `${editorStyles}\n${fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8')}` }); for (const content of scripts) await page.addScriptTag({ content });
  await page.evaluate(text => { code.languageOf('java'); const editor = window.editor = code.editorIn(document.getElementById('box')); editor.layout({ width: 900, height: 360 }); window.modelOf = (name, content = text) => code.textModel(content, name.endsWith('.java') ? 'java' : 'plaintext', 'file:///shop/' + name); editor.setModel(window.main = modelOf('Main.java')); editor.focus(); }, MAIN);
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))), shot = async name => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
  return { page, errors, settle, shot };
}

test('the calls are marked by their names, and the keys choose one', { skip }, async t => {
  const { page, errors, settle, shot } = await open(t);
  const begin = async targets => { await page.evaluate(targets => { window.answer = 'open'; window.choice = made.chooseDebugStep(editor, targets); void window.choice?.done.then(id => { window.answer = id ?? 'none'; }); }, targets); await settle(); };
  const marks = () => page.$$eval('.rb-step-target', items => items.map(item => `${item.classList.contains('rb-step-target-now') ? '>' : ''}${item.textContent}`)), hint = () => page.$$eval('.rb-step-hint', items => items.length), state = async () => [await marks(), await hint(), await page.evaluate(() => window.answer)];
  await begin(CALLS); assert.deepEqual(await state(), [['>join', 'getName', 'valueOf', 'total'], 1, 'open']); await shot('step-targets');
  const press = async key => { await page.keyboard.press(key); await settle(); return (await marks()).find(name => name.startsWith('>')); };
  // The hint goes with the first key, and the last call is followed by the first.
  assert.equal(await press('ArrowRight'), '>getName'); assert.equal(await hint(), 0); assert.deepEqual([await press('Tab'), await press('ArrowRight'), await press('ArrowRight'), await press('ArrowLeft'), await press('Shift+Tab')], ['>valueOf', '>total', '>join', '>total', '>valueOf']);
  const caret = await page.evaluate(() => JSON.stringify(editor.getPosition())); await press('F7'); assert.deepEqual([await state(), await page.evaluate(() => JSON.stringify(editor.getPosition())) === caret], [[[], 0, 3], true]);
  await begin(CALLS); await press('Enter'); assert.deepEqual([(await state())[2], await page.evaluate(() => editor.getValue()) === MAIN], [1, true]);
  await begin(CALLS); await press('Escape'); assert.deepEqual(await state(), [[], 0, 'none']);
  // A click takes the call below it, and one beside them only moves the caret.
  await begin(CALLS); await page.mouse.click(5, 5); await settle(); assert.equal((await state())[2], 'open'); await page.click('.rb-step-target >> text=total'); await settle(); assert.deepEqual(await state(), [[], 0, 4]);
  // Keys for another place are none for the choice; what the program does next ends it, and so does a change of the text.
  await begin(CALLS); await page.evaluate(() => { const field = document.createElement('input'); document.body.append(field); field.focus(); }); await page.keyboard.press('Escape'); assert.equal((await state())[2], 'open'); await page.evaluate(() => choice.cancel()); await settle(); assert.equal((await state())[2], 'none');
  await begin(CALLS); await page.evaluate(() => editor.executeEdits('test', [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: '// ' }])); await settle(); assert.deepEqual(await state(), [[], 0, 'none']);
  await begin(CALLS.slice(0, 2)); await page.evaluate(() => editor.setModel(modelOf('Other.java'))); await settle(); assert.deepEqual((await state())[2], 'none');
  // A call without a place cannot be marked.
  await begin([{ id: 1, label: 'run()' }, CALLS[1]]); assert.equal(await page.evaluate(() => choice === undefined), true); assert.deepEqual(errors, []);
});

test('calls over several lines are reached with Up and Down', { skip }, async t => {
  const { page, settle } = await open(t), calls = [{ id: 1, label: 'join(…)', line: 5, column: 23, endLine: 6, endColumn: 34 }, { id: 2, label: 'getName()', line: 5, column: 28, endLine: 6, endColumn: 27 }];
  await page.evaluate(targets => { window.choice = made.chooseDebugStep(editor, targets); void window.choice.done.then(id => { window.answer = id; }); }, calls); await settle();
  const now = () => page.$$eval('.rb-step-target-now', items => items.map(item => item.textContent).join()); assert.equal(await now(), 'join');
  await page.keyboard.press('ArrowDown'); await settle(); assert.equal(await now(), 'getName'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await settle(); assert.equal(await now(), 'join');
  await page.evaluate(() => choice.accept()); await settle(); assert.equal(await page.evaluate(() => answer), 1);
});

test('the bar of changed code stands in the Java editors while a program is debugged, until it has the classes', { skip }, async t => {
  const { page, errors, settle, shot } = await open(t);
  await page.evaluate(() => {
    const second = document.createElement('div'); second.style.cssText = 'position:absolute;left:20px;top:220px;width:900px;height:160px'; document.querySelector('.monaco-workbench').append(second); editor.layout({ width: 900, height: 180 }); window.other = code.editorIn(second); other.layout({ width: 900, height: 160 }); window.shelf = modelOf('Shelf.java', 'class Shelf { }\n'); other.setModel(shelf);
    window.state = { debugged: false, wanted: true, reloads: 0 }; window.models = [main, shelf];
    window.swap = made.connectHotSwap({ root: document.querySelector('.monaco-workbench'), editors: () => [editor, other], models: () => models, debugged: () => state.debugged, wanted: () => state.wanted, reload: async () => { state.reloads++; } });
    window.type = (model, text) => { model.applyEdits([{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text }]); swap.edited(model); };
  });
  const bars = () => page.$$eval('.rb-hot-swap', items => items.map(item => [item.querySelector('.rb-auto-tests-text').textContent, ...[...item.querySelectorAll('button')].map(button => button.title), item.classList.contains('rb-busy')])), act = async run => { await page.evaluate(run); await settle(); return (await bars()).length; }, bar = ['Code changed:', 'Reload Changed Classes', 'Hide', false];
  assert.equal(await act(() => { type(main, '// '); swap.update(); }), 0, 'no program is debugged'); assert.equal(await act(() => { state.debugged = true; swap.update(); }), 0, 'the program has what was there before');
  // It stands in the editors of other Java files too, and goes when the text is as it was.
  await act(() => { type(main, 'x'); }); assert.deepEqual(await bars(), [bar, bar]); await shot('hot-swap-bar');
  const { right, top } = await page.$eval('.rb-hot-swap', node => { const a = node.getBoundingClientRect(), b = node.closest('.monaco-editor').getBoundingClientRect(); return { right: b.right - a.right, top: a.top - b.top }; }); assert.ok(right > 10 && right < 60 && top > 20 && top < 60, `${right} ${top}`);
  await page.click('.rb-hot-swap [title="Reload Changed Classes"]'); assert.equal(await page.evaluate(() => state.reloads), 1); assert.equal(await page.evaluate(() => editor.hasTextFocus()), true, 'the caret stays in the text');
  // While a build runs it turns and takes no click.
  await act(() => swap.tell(true)); assert.deepEqual((await bars()).map(row => row.at(-1)), [true, true]); assert.equal(await page.$$eval('.rb-hot-swap .codicon-loading', items => items.length), 2); await page.click('.rb-hot-swap [title="Reload Changed Classes"]', { force: true }); assert.equal(await page.evaluate(() => state.reloads), 1);
  await act(() => { swap.tell(true); swap.tell(false); }); assert.equal((await bars())[0].at(-1), true); await act(() => swap.tell(false)); assert.deepEqual(await bars(), [bar, bar], 'a build alone leaves it'); assert.equal(await act(() => { swap.tell(true); swap.tell(false, true); }), 0, 'the program has the classes');
  // Closed it comes back with the next change.
  assert.equal(await act(() => { type(shelf, 'y'); }), 2); await page.click('.rb-hot-swap [title="Hide"]'); await settle(); assert.equal((await bars()).length, 0); assert.equal(await act(() => { type(shelf, 'z'); }), 2);
  assert.equal(await act(() => { state.wanted = false; swap.update(); }), 0); assert.equal(await act(() => { state.wanted = true; other.setModel(modelOf('notes.txt', 'text')); swap.update(); }), 1, 'only Java files have it');
  assert.equal(await act(() => { const late = window.late = modelOf('Late.java', 'class Late { }'); swap.opened(late); other.setModel(late); swap.update(); }), 2); assert.equal(await act(() => { other.dispose(); window.swap.update = swap.update; }), 1); assert.equal(await act(() => { state.debugged = false; swap.update(); }), 0);
  assert.equal(await act(() => { swap.dispose(); }), 0); assert.deepEqual(errors, []);
});

test('undoing a change is no change for the program', { skip }, async t => {
  const { page, settle } = await open(t);
  await page.evaluate(() => { window.swap = made.connectHotSwap({ root: document.querySelector('.monaco-workbench'), editors: () => [editor], models: () => [main], debugged: () => true, wanted: () => true, reload: async () => undefined }); swap.update(); main.onDidChangeContent(() => swap.edited(main)); });
  await page.evaluate(() => { editor.pushUndoStop(); editor.executeEdits('test', [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'a' }]); editor.pushUndoStop(); }); await settle(); assert.deepEqual(await page.evaluate(() => swap.changed), ['file:///shop/Main.java']); await page.evaluate(() => main.undo()); await settle(); assert.deepEqual([await page.evaluate(() => swap.changed), await page.$$eval('.rb-hot-swap', items => items.length)], [[], 0]);
});
