'use strict';

// The Reader mode of library sources and files that cannot be written (desktop/workbench/rocketbrainReaderMode.ts), in the real editor of
// Code OSS: its button, what it tells, the options it gives the editor and takes back. Needs ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { editorScript, editorStyles } = require('./helpers/code-oss-editor');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), shots = process.env.RB_PD_SHOTS;
const LOOSE = 'EditorOption: code.EditorOption, Registry: { as: () => ({ registerConfiguration: node => { window.registered = node; } }) }';
async function open(t, settings = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }), errors = []; page.on('pageerror', error => errors.push(error.stack));
  await page.setContent('<!DOCTYPE html><div id="root" class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0;background:#191a1c;color:#dfe1e5;font:13px \'Segoe UI\'"><div id="box" style="position:absolute;left:20px;top:60px;width:900px;height:400px"></div><div id="bar" class="rb-inspections" style="position:absolute;right:80px;top:20px;display:flex"></div></div>');
  await page.addStyleTag({ content: `${editorStyles}\n${fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8')}` });
  await page.addScriptTag({ content: await editorScript() }); await page.addScriptTag({ content: await workbenchBundle("export { connectReaderMode } from './rocketbrainReaderMode';", 'made', { loose: LOOSE }) });
  await page.evaluate(values => {
    for (const language of ['java', 'sql']) code.languageOf(language); const editor = window.editor = code.editorIn(document.getElementById('box'), { lineHeight: 0, fontSize: 14, renderValidationDecorations: 'on' }), listeners = new Set(); editor.layout({ width: 900, height: 400 });
    window.values = values; window.seen = []; window.change = (key, value) => { window.values[key] = value; for (const listener of listeners) listener({ affectsConfiguration: other => other === key }); };
    window.modelOf = (address, language = 'java') => code.textModel('class A { }\n', language, address);
    window.reader = made.connectReaderMode({ root: document.getElementById('root'), editors: () => [editor], say: error => window.seen.push(['error', String(error)]), configure: () => window.seen.push(['configure']),
      configuration: { getValue: key => window.values[key], updateValue: async (key, value, target) => { window.seen.push([key, value, target]); window.change(key, value); }, onDidChangeConfiguration: listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } } });
    window.reader.onChange(changed => { if (changed !== editor) throw Error('another editor'); window.told = (window.told ?? 0) + 1; }); document.getElementById('bar').append(window.reader.button(editor));
    window.state = () => { const button = document.querySelector('.rb-reader'), option = name => editor.getOption(code.EditorOption[name]); return { button: button.hidden ? null : button.textContent || 'icon', on: window.reader.isOn(editor), marks: option('renderValidationDecorations'), height: option('lineHeight'), ligatures: option('fontLigatures'), draws: window.reader.drawsComments(editor), problems: window.reader.shows(editor, 'highlighting'), hints: window.reader.shows(editor, 'codeVision') }; };
  }, settings);
  const settle = () => page.waitForTimeout(40);
  return { page, errors, settle, state: () => page.evaluate(() => window.state()), show: async (address, isReadOnly, language) => { await page.evaluate(([uri, locked, id]) => { window.editor.setModel(window.modelOf(uri, id)); window.editor.updateOptions({ readOnly: locked }); }, [address, isReadOnly, language]); await settle(); } };
}
const PLAIN = { button: null, on: false, marks: 'on', height: 19, ligatures: '"liga" off, "calt" off', draws: false, problems: true, hints: true };
const READING = { button: 'Reader Mode', on: true, marks: 'off', height: 19, ligatures: '"liga" off, "calt" off', draws: true, problems: false, hints: false };

test('the source of a library and a file that cannot be written are read in the mode, others are not', { skip }, async t => {
  const { errors, state, show } = await open(t);
  await show('file:///a/A.java', false); assert.deepEqual(await state(), PLAIN);
  await show('jdt://contents/java.base/java.lang/String.class', true); assert.deepEqual(await state(), READING);
  // The same editor with the next file: everything comes back.
  await show('file:///a/A.java', false); assert.deepEqual(await state(), PLAIN); await show('file:///a/B.sql', true, 'sql'); assert.deepEqual(await state(), READING);
  // Output, a revision and other texts that Rocketbrain shows are no files.
  await show('output:rocketbrain', true); assert.deepEqual(await state(), PLAIN); assert.deepEqual(errors, []);
});

test('the button turns the mode off and on, and its popup leads to the settings', { skip }, async t => {
  const { page, errors, state, show, settle } = await open(t); await show('file:///a/A.java', true);
  const button = page.locator('.rb-reader'), popup = page.locator('.rb-reader-popup'); assert.equal(await page.locator('.rb-reader-close').evaluate(item => getComputedStyle(item).visibility), 'hidden');
  await button.hover(); await popup.waitFor(); assert.equal(await page.locator('.rb-reader-close').evaluate(item => getComputedStyle(item).visibility), 'visible'); assert.equal(await popup.locator('.rb-reader-popup-title').textContent(), 'Exit Reader Mode');
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'reader-popup.png') }); }
  await popup.getByText('Configure…').click(); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => window.seen.splice(0)), [['configure']]);
  await button.click(); await settle(); assert.deepEqual(await page.evaluate(() => window.seen.splice(0)), [['rocketbrain.editor.readerMode', false, 2]]); assert.deepEqual(await state(), { ...PLAIN, button: 'icon' });
  await page.mouse.move(10, 500); await page.waitForTimeout(400); await button.hover(); await popup.waitFor(); assert.equal(await popup.locator('.rb-reader-popup-title').textContent(), 'Enter Reader Mode'); await page.mouse.move(10, 500); await popup.waitFor({ state: 'detached' });
  await button.click(); await settle(); assert.deepEqual(await state(), READING); assert.deepEqual(errors, []);
});

test('the page of the settings chooses what the mode does, and the editor keeps its own values', { skip }, async t => {
  const { page, errors, state, show, settle } = await open(t); await show('file:///a/A.java', true); const change = async (key, value) => { await page.evaluate(([name, next]) => window.change(name, next), [key, value]); await settle(); };
  await change('rocketbrain.editor.readerModeLineHeight', true); assert.equal((await state()).height, 23); await change('rocketbrain.editor.readerModeLigatures', true); assert.equal((await state()).ligatures, '"liga" on, "calt" on');
  await change('rocketbrain.editor.readerModeHighlighting', true); await change('rocketbrain.editor.readerModeCodeVision', true); await change('rocketbrain.editor.readerModeDocumentation', false);
  assert.deepEqual(await state(), { ...READING, marks: 'on', height: 23, ligatures: '"liga" on, "calt" on', draws: false, problems: true, hints: true });
  // The height of the lines of the editor is the measure of the mode: a factor or pixels.
  await change('editor.lineHeight', 20); assert.equal((await state()).height, 24); await change('editor.lineHeight', 2); assert.equal((await state()).height, 34); await change('editor.fontLigatures', true);
  await change('rocketbrain.editor.readerModeLigatures', false); assert.equal((await state()).ligatures, '"liga" off, "calt" off');
  await show('file:///a/B.java', false); assert.deepEqual(await state(), { ...PLAIN, height: 28, ligatures: '"liga" on, "calt" on' });
  assert.deepEqual(await page.evaluate(() => [Object.keys(window.registered.properties).length, window.registered.properties['rocketbrain.editor.readerModeLigatures'].default]), [6, null]);
  const told = await page.evaluate(() => window.told); await page.evaluate(() => window.reader.dispose()); await change('rocketbrain.editor.readerMode', false); assert.equal(await page.evaluate(() => window.told), told); assert.deepEqual(errors, []);
});
