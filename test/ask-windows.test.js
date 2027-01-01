'use strict';

// The lists and questions of the extension in the windows of the app (desktop/workbench/rocketbrainAskWindows.ts, src/ask-windows.js,
// docs/desktop-04900-lists-and-questions.md). What the originals do was observed in Switch… of IntelliJ IDEA 2026.3.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createAskWindows, readLabel } = require('../src/ask-windows');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const colors = { foreground: '#dfe1e5', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40', 'menu-background': '#2b2d30', 'widget-border': '#43454a', 'input-background': '#1e1f22', 'button-background': '#3574f0', 'button-foreground': '#fff', focusBorder: '#3574f0', 'checkbox-border': '#6f737a', errorForeground: '#f75464', 'list-highlightForeground': '#6aa5f7' };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench" style="height:700px"><button id="before">before</button></div>`);
  await page.addScriptTag({ content: (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainAskWindows.ts')], bundle: true, write: false, format: 'iife', globalName: 'made', logLevel: 'silent' })).outputFiles[0].text });
  await page.evaluate(() => { const commands = window.commands = {}; window.asked = []; made.connectAskWindows({ root: document.querySelector('.monaco-workbench'), on: (id, _, run) => { commands[id.split('.').at(-1)] = run; }, run: async (id, ...args) => { asked.push([id, ...args]); const [, value] = args; return value === 'taken' ? { message: 'taken is used already', isWrong: true } : value === 'odd' ? { message: 'odd name', isWrong: false } : undefined; } }); document.getElementById('before').focus(); });
  const start = (name, request) => page.evaluate(([name, request]) => { window.answer = 'waiting'; void Promise.resolve(commands[name](request)).then(value => { window.answer = value === undefined ? 'nothing' : value; }); }, [name, request]), answer = async () => { await page.waitForTimeout(20); return page.evaluate(() => window.answer); };
  return { page, start, answer, keys: async (...names) => { for (const name of names) await page.keyboard.press(name); }, rows: () => page.evaluate(() => [...document.querySelectorAll('.rb-ask-row, .rb-ask-caption, .rb-ask-line, .rb-ask-nothing')].map(row => row.classList.contains('rb-ask-line') ? '---' : (row.classList.contains('rb-ask-current') ? '>' : '') + row.textContent)), focused: () => page.evaluate(() => document.activeElement?.id) };
}
const rows = [{ label: 'Theme' }, { label: 'Editor Color Scheme', description: 'colors' }, { label: '', isSeparator: true }, { label: 'Keymap', icon: 'keyboard' }, { label: 'More', isSeparator: true }, { label: 'View Mode', detail: 'Presentation and Zen' }];

test('a list opens in the middle, goes round with the arrows and answers with the row', options, async t => {
  const list = await open(t); await list.start('askList', { id: 'a', title: 'Switch', hint: 'Choose one', rows }); assert.deepEqual(await list.rows(), ['>Theme', 'Editor Color Schemecolors', '---', 'Keymap', '---', 'More', 'View ModePresentation and Zen']);
  const box = await list.page.locator('.rb-ask').boundingBox(); assert.ok(Math.abs(box.x + box.width / 2 - 450) < 1.5 && Math.abs(box.y + box.height / 2 - 350) < 1.5); assert.equal((await list.page.locator('.rb-ask-row').first().boundingBox()).height, 24); assert.equal(await list.page.locator('.rb-ask-title').textContent(), 'Switch'); assert.equal(await list.page.locator('.rb-ask-hint').textContent(), 'Choose one');
  if (process.env.RB_PD_SHOTS) await list.page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'ask-list.png') }); await list.keys('ArrowUp', 'Enter'); assert.deepEqual(await list.answer(), [5]); assert.equal(await list.page.locator('.rb-ask').count(), 0); assert.equal(await list.focused(), 'before', 'the focus goes back');
  await list.start('askList', { id: 'b', title: 'Switch', rows }); await list.page.getByText('Keymap').click(); assert.deepEqual(await list.answer(), [3]); await list.start('askList', { id: 'c', title: 'Switch', rows: [{ label: 'a' }, { label: 'b', isPicked: true }] }); assert.deepEqual(await list.rows(), ['a', '>b']); await list.page.mouse.click(20, 600); assert.equal(await list.answer(), 'nothing', 'a click beside it closes it');
});

test('typed letters narrow the list, and Escape takes them back before it closes', options, async t => {
  const list = await open(t); await list.start('askList', { id: 'a', title: 'Switch', rows }); await list.keys('m', 'o'); assert.deepEqual(await list.rows(), ['More', '>View ModePresentation and Zen']); assert.equal(await list.page.locator('.rb-ask-search').textContent(), 'mo'); assert.equal(await list.page.locator('.rb-ask-name mark').textContent(), 'Mo'); await list.keys('q'); assert.deepEqual(await list.rows(), ['Nothing to show']); await list.keys('Enter'); assert.equal(await list.answer(), 'waiting');
  await list.keys('Escape'); assert.equal((await list.rows()).length, 7); await list.keys('Escape'); assert.equal(await list.answer(), 'nothing'); await list.start('askList', { id: 'b', title: 'Switch', rows, inDescription: true }); await list.keys('l', 'o', 'r', 's', 'Enter'); assert.deepEqual(await list.answer(), [1]);
  await list.start('askList', { id: 'c', rows: [], title: 'Data Grids' }); assert.deepEqual(await list.rows(), ['Nothing to show']); await list.page.evaluate(() => commands.askClose('c')); assert.equal(await list.answer(), 'nothing', 'what is no longer wanted closes');
});

test('a key that takes the focus out of a list ends it, and the focus stays where it went', options, async t => {
  const list = await open(t), start = () => list.start('askList', { id: 'a', title: 'File Structure', rows }), there = () => list.page.locator('.rb-ask').count(); await list.page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), tool = document.createElement('input'), frame = document.createElement('iframe'); tool.id = 'tool'; frame.id = 'frame'; frame.srcdoc = '<input>'; root.append(tool, frame);
    // What the workbench does with the keys that the list leaves to it.
    window.addEventListener('keydown', event => { if (event.ctrlKey && event.key === 'z' || event.altKey && event.key === '1') tool.focus(); if (event.altKey && event.key === '6') frame.contentWindow.focus(); });
  }); await list.page.waitForTimeout(60);
  for (const [key, place] of [['Control+z', 'tool'], ['Alt+1', 'tool'], ['Alt+6', 'frame']]) { await start(); await list.keys(key); await list.page.waitForTimeout(20); assert.equal(await list.answer(), 'nothing', key); assert.equal(await there(), 0, key); assert.equal(await list.focused(), place, key); await list.page.locator('#before').focus(); }
  // The list itself, and what only looks like a way out: another key, and a focus that somebody takes without a key.
  await start(); await list.keys('ArrowDown', 'Control+b'); assert.equal(await list.answer(), 'waiting'); await list.keys('Escape'); assert.equal(await list.answer(), 'nothing'); assert.equal(await list.focused(), 'before');
  await start(); await list.page.locator('#tool').focus(); assert.equal(await list.answer(), 'waiting'); assert.equal(await there(), 1); await list.page.getByText('Keymap').click(); assert.deepEqual(await list.answer(), [3]);
});

test('a window that a key opens over a list gives the focus back to where the list would have given it', options, async t => {
  const list = await open(t); await list.page.evaluate(() => { window.others = []; window.addEventListener('keydown', event => { if (event.ctrlKey && event.key === 'e') { event.preventDefault(); void commands.askList({ id: `other${others.length}`, title: 'Recent Files', rows: [{ label: 'Lamp.java' }] }).then(value => { others.push(value); }); } }); });
  // The list that had the focus is gone when the window over it closes, also with a third one in between.
  for (const count of [1, 2]) { await list.start('askList', { id: 'a', title: 'File Structure', rows }); await list.keys('ArrowDown', ...Array(count).fill('Control+e')); assert.equal(await list.answer(), 'nothing'); assert.equal(await list.page.locator('.rb-ask').count(), 1); await list.keys('Escape'); assert.equal(await list.focused(), 'before', `${count}`); assert.equal(await list.page.locator('.rb-ask').count(), 0); }
});

test('several answers have check boxes and OK', options, async t => {
  const list = await open(t); await list.start('askList', { id: 'a', title: 'Tables', many: true, rows: [{ label: 'crate', isPicked: true }, { label: 'shelf' }, { label: 'part' }] }); if (process.env.RB_PD_SHOTS) await list.page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'ask-many.png') });
  await list.keys('ArrowDown', ' '); await list.page.getByRole('option', { name: 'crate' }).click(); assert.deepEqual(await list.page.evaluate(() => [...document.querySelectorAll('.rb-ask-row')].map(row => row.getAttribute('aria-selected'))), ['false', 'true', 'false']); await list.page.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await list.answer(), [1]);
  await list.start('askList', { id: 'b', title: 'Tables', many: true, rows: [{ label: 'crate' }, { label: 'shelf' }] }); await list.keys('Control+a', 'Enter'); assert.deepEqual(await list.answer(), [0, 1]); await list.start('askList', { id: 'c', title: 'Tables', many: true, rows: [{ label: 'crate' }] }); await list.keys('Escape'); assert.equal(await list.answer(), 'nothing');
});

test('a question is checked while it is written', options, async t => {
  const ask = await open(t); await ask.start('askText', { id: 'a', title: 'New Schema', prompt: 'Name:', value: 'first.sql', selection: [0, 5], isChecked: true }); await ask.page.waitForTimeout(60); await ask.page.keyboard.type('taken'); await ask.page.waitForTimeout(220); assert.equal(await ask.page.locator('.rb-ask-field').inputValue(), 'taken.sql'); await ask.page.locator('.rb-ask-field').fill('taken'); await ask.page.waitForTimeout(220);
  if (process.env.RB_PD_SHOTS) await ask.page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'ask-text.png') }); assert.equal(await ask.page.locator('.rb-gitd-error').textContent(), 'taken is used already'); assert.equal(await ask.page.getByRole('button', { name: 'OK' }).isDisabled(), true); await ask.keys('Enter'); assert.equal(await ask.answer(), 'waiting');
  await ask.page.locator('.rb-ask-field').fill('odd'); await ask.page.waitForTimeout(220); assert.equal(await ask.page.getByRole('button', { name: 'OK' }).isDisabled(), false, 'a warning lets it pass'); await ask.keys('Enter'); assert.equal(await ask.answer(), 'odd'); await ask.start('askText', { id: 'b', prompt: 'Password', isSecret: true }); assert.equal(await ask.page.locator('.rb-ask-field').getAttribute('type'), 'password'); await ask.page.getByRole('button', { name: 'Cancel' }).click(); assert.equal(await ask.answer(), 'nothing');
});

test('Enter right after the last letter answers once the check of that text has answered', options, async t => {
  const ask = await open(t), text = value => ask.start('askText', { id: 'a', title: 'New File', prompt: 'Name:', value, isChecked: true }), checks = () => ask.page.evaluate(() => asked.filter(row => row[0].endsWith('askText.check')).map(row => row[2]));
  await text(''); await ask.page.waitForTimeout(60);
  // Typed faster than the pause before the check, whatever else the computer does: in one turn of the page.
  await ask.page.evaluate(() => {
    asked.length = 0; const field = document.querySelector('.rb-ask-field');
    for (const letter of 'notes.txt') { field.value += letter; field.dispatchEvent(new Event('input')); }
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
  await ask.page.waitForFunction(() => answer !== 'waiting'); assert.equal(await ask.answer(), 'notes.txt'); assert.deepEqual(await checks(), ['notes.txt'], 'asked once, for the whole text');
  // A text that is wrong stays, and OK is not pressed when it is put right.
  await text(''); await ask.page.waitForTimeout(60); await ask.page.keyboard.type('taken'); await ask.keys('Enter'); await ask.page.waitForTimeout(60); assert.equal(await ask.answer(), 'waiting'); assert.equal(await ask.page.locator('.rb-gitd-error').textContent(), 'taken is used already');
  await ask.page.keyboard.type('2'); await ask.page.waitForTimeout(220); assert.equal(await ask.answer(), 'waiting'); await ask.keys('Enter'); assert.equal(await ask.answer(), 'taken2');
  // Further typing takes the Enter back.
  await text(''); await ask.page.waitForTimeout(60); await ask.page.evaluate(() => { const field = document.querySelector('.rb-ask-field'), enter = () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), type = value => { field.value = value; field.dispatchEvent(new Event('input')); }; type('a'); enter(); type('ab'); }); await ask.page.waitForTimeout(220); assert.equal(await ask.answer(), 'waiting');
  await ask.keys('Enter'); assert.equal(await ask.answer(), 'ab');
  // At once after the question opened, with the text it came with.
  await ask.page.evaluate(() => { window.answer = 'waiting'; void commands.askText({ id: 'b', title: 'New File', value: 'given.txt', isChecked: true }).then(value => { window.answer = value; }); document.querySelector('.rb-ask-field').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
  await ask.page.waitForFunction(() => answer !== 'waiting'); assert.equal(await ask.answer(), 'given.txt');
});

test('the calls of the extension keep their meaning', async () => {
  const commands = new Map(), sent = [], given = []; let reply; const vscode = { QuickPickItemKind: { Separator: -1 }, InputBoxValidationSeverity: { Info: 1, Warning: 2, Error: 3 }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { sent.push([id, request]); if (reply instanceof Error) throw reply; return typeof reply === 'function' ? reply(request) : reply; } } };
  const own = createAskWindows(vscode, { showQuickPick: async items => { given.push(items); return items[0]; }, showInputBox: async () => 'by the editor' }), items = [{ label: '$(database) crate', description: 'main', value: 1 }, { label: 'old', kind: -1 }, { label: 'shelf', detail: '3 rows', picked: true, value: 2 }];
  reply = [2]; assert.equal((await own.showQuickPick(Promise.resolve(items), { title: 'Tables', placeHolder: 'Choose', matchOnDetail: true })).value, 2); assert.deepEqual(sent[0][1], { id: 'list1', title: 'Tables', hint: 'Choose', many: false, inDescription: false, inDetail: true, rows: [{ label: 'crate', description: 'main', icon: 'database' }, { label: 'old', isSeparator: true }, { label: 'shelf', detail: '3 rows', isPicked: true }] });
  reply = [0, 2]; assert.deepEqual((await own.showQuickPick(items, { canPickMany: true })).map(item => item.value), [1, 2]); reply = undefined; assert.equal(await own.showQuickPick(items), undefined); reply = [1]; assert.equal(await own.showQuickPick(['a', 'b']), 'b'); assert.equal(await own.showQuickPick(items, {}, { isCancellationRequested: true }), undefined);
  reply = request => commands.get('rocketbrain.desktop.askText.check')(request.id, 'x').then(found => `${found.message} ${found.isWrong}`); assert.equal(await own.showInputBox({ prompt: 'Name', value: 'x', validateInput: value => `${value} is bad` }), 'x is bad true'); assert.equal(await own.showInputBox({ prompt: 'Name', validateInput: () => ({ message: 'hm', severity: 2 }) }), 'hm false'); assert.equal(await commands.get('rocketbrain.desktop.askText.check')('text1', 'x'), undefined, 'a closed question is not checked');
  reply = Error("command 'rocketbrain.desktop.askList' not found"); assert.equal((await own.showQuickPick(items)).value, 1, 'without the window the box of the editor opens'); assert.equal(await own.showInputBox({}), 'by the editor'); assert.equal(given.length, 1); reply = Error('broken'); await assert.rejects(own.showQuickPick(items), /broken/u); assert.deepEqual(readLabel('$(sync~spin) Reading $(x) now'), { text: 'Reading now', icon: 'sync' });
});
