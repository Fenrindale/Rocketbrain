'use strict';

// Settings > Database > CSV Formats and the window of Configure CSV Formats… (desktop/workbench/rocketbrainCsvFormats.ts) on a page of their
// own: the list with its buttons and keys, the fields of a format, the preview, and what goes into the setting.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ConfigurationTarget = { USER: 2 }; export const MenuRegistry = { getCommand: () => undefined };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
let bundle; const script = async () => bundle ??= (await esbuild.build({ stdin: { contents: "export * from './rocketbrainCsvFormats'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'made' })).outputFiles[0].text;
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'settings-textInputBorder': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a', 'icon-foreground': '#ced0d6', 'editorLineNumber-foreground': '#4b5059', 'textLink-foreground': '#6b9bfa',
  'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'inputValidation-errorBorder': '#db5c5c', focusBorder: '#3574f0', descriptionForeground: '#868a91', 'menu-background': '#2b2d30', 'editor-font-family': 'Consolas', 'font-family': '"Segoe UI"' };
const sample = [['id', 'title', 'price'], ['1', 'Red, thin', '12.50'], ['2', 'Say "blue"', ''], ['3', ' Green ', '7']];

/** saved: the setting. usable: false where a policy holds it. window: the request of the window instead of the page. */
async function open(t, { saved, usable = true, window: request } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-width:16px;min-height:16px}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><button id="before">before</button><div class="rb-clone-backdrop rb-settings-backdrop"><div class="rb-settings-dialog" style="display:flex;width:800px;height:700px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.addScriptTag({ content: await script() });
  await page.evaluate(([saved, usable, request, sample]) => {
    const root = document.querySelector('.monaco-workbench'), dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    Object.assign(window, { saved, staged: 'nothing', written: [], answered: undefined });
    const csv = window.csv = made.connectCsvFormats({ dialogs: () => dialogs, configuration: { inspect: () => ({ userValue: window.saved, policyValue: usable ? undefined : [] }), updateValue: async (...args) => { if (window.refuse) throw Error('The settings file is read-only.'); written.push(args); window.saved = args[1]; } } }, sample);
    if (request) { document.querySelector('.rb-settings-backdrop').remove(); document.querySelector('#before').focus(); void rbCommands['rocketbrain.desktop.csvFormats']({}, request).then(value => { window.answered = value; }); return; }
    window.draw = () => { const row = document.createElement('div'); row.className = 'rb-settings-field'; row.dataset.kind = 'templates'; row.append(csv.page({ value: () => window.staged === 'nothing' ? window.saved : window.staged, stage: next => { window.staged = next; } })); document.querySelector('.rb-settings-content').replaceChildren(row); }; draw();
  }, [saved, usable, request, sample]);
  const list = page.getByRole('listbox', { name: 'Formats:' }), quotes = page.getByRole('listbox', { name: 'Quotation:' }).first(), rows = place => place.getByRole('option').allTextContents();
  return { page, list, quotes, names: () => rows(list), pairs: () => rows(quotes), chosen: () => list.locator('[aria-selected=true]').textContent(), staged: () => page.evaluate(() => window.staged === undefined ? null : window.staged), written: () => page.evaluate(() => written),
    tool: (name, at = 0) => page.getByRole('button', { name, exact: true }).nth(at), field: (name, at = 0) => page.getByRole(/^Quote values/.test(name) ? 'combobox' : 'combobox', { name, exact: true }).nth(at), text: name => page.getByRole('textbox', { name, exact: true }), box: name => page.getByRole('checkbox', { name, exact: true }),
    pick: async (name, choice, at = 0) => { await page.getByRole('button', { name: `${name} list`, exact: true }).nth(at).click(); await page.locator('.rb-tool-window-context-menu').getByText(choice, { exact: true }).click(); },
    lines: () => page.locator('.rb-csv-line-text').allTextContents(), grid: () => page.locator('.rb-csv-grid-row').evaluateAll(all => all.map(row => [...row.children].map(cell => cell.textContent).join('|'))),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('the page shows the four formats and writes a format of its own as it is made', options, async t => {
  const f = await open(t), { page } = f; await f.shot('csv-page');
  assert.deepEqual([await f.names(), await f.chosen(), await f.staged()], [['CSV', 'TSV', 'Pipe-separated', 'Semicolon-separated'], 'CSV', 'nothing']);
  assert.deepEqual(await f.lines(), ['id,title,price', '1,"Red, thin",12.50', '2,"Say ""blue""",""', '3, Green ,7', '']); assert.deepEqual(await f.grid(), ['|C1|C2|C3', '1|id|title|price', '2|1|Red, thin|12.50', '3|2|Say "blue"|', '4|3| Green |7']);
  assert.deepEqual([await f.tool('Up').isEnabled(), await f.tool('Down').isEnabled(), await f.tool('Remove Format').isEnabled()], [false, true, true]);
  // Add Format takes the tabs whatever is chosen, and its name is asked for in the list.
  await f.tool('Add Format').click(); const name = page.getByRole('textbox', { name: 'Name', exact: true }); assert.equal(await name.inputValue(), 'TSV_1'); await page.keyboard.type('Books'); await page.keyboard.press('Enter');
  assert.deepEqual([(await f.names()).at(-1), await f.chosen(), await f.field('Value separator:').inputValue()], ['Books*', 'Books*', 'Tab']);
  await f.pick('Value separator:', 'Pipe'); assert.equal((await f.lines())[1], '1|Red, thin|12.50'); await f.field('Null value text:').fill('-'); await f.field('Row separator:').fill('\\r\\n');
  await f.field('Quote values:').selectOption('Always'); assert.equal((await f.lines())[2], '"2"|"Say ""blue"""|""'); await f.shot('csv-own');
  const staged = await f.staged(), own = staged.at(-1); assert.match(own.id, /^format-[a-z0-9]{4,}$/u); assert.deepEqual([staged.length, staged[0].id, own.name, own.valueSeparator, own.rowSeparator, own.nullText, own.quoteValues, own.trim, 'header' in own], [5, 'csv', 'Books', '|', '\r\n', '-', 'always', false, false]);
  // The chosen format is shown again when the page is drawn anew, and the changes are gone with it.
  await page.evaluate(() => draw()); assert.equal(await f.chosen(), 'Books*'); await f.tool('Remove Format').click(); assert.equal(await f.chosen(), 'Semicolon-separated'); assert.equal(await f.staged(), null, 'the four of the start are not written');
});

test('a name, the order and a copy are made in the list, with the keys too', options, async t => {
  const f = await open(t), { page } = f, key = value => page.keyboard.press(value);
  await f.list.getByText('TSV', { exact: true }).click(); await key('F2'); await page.keyboard.type('  '); await key('Enter'); assert.equal(await f.chosen(), 'TSV', 'a name must say something');
  await key('F2'); await page.keyboard.type('Tabs'); await key('Escape'); assert.equal(await f.chosen(), 'TSV'); await f.list.getByText('TSV', { exact: true }).dblclick(); await page.keyboard.type('Tabs'); await f.field('Value separator:').click(); assert.equal(await f.chosen(), 'Tabs*');
  await f.tool('Copy Format').click(); assert.equal(await page.getByRole('textbox', { name: 'Name', exact: true }).inputValue(), 'Tabs_1'); await key('Enter'); assert.deepEqual(await f.names(), ['CSV', 'Tabs*', 'Pipe-separated', 'Semicolon-separated', 'Tabs_1*']);
  await key('Alt+ArrowUp'); await key('Alt+ArrowUp'); await key('Alt+ArrowUp'); await key('Alt+ArrowUp'); assert.deepEqual(await f.names(), ['Tabs_1*', 'CSV', 'Tabs*', 'Pipe-separated', 'Semicolon-separated']); assert.equal(await f.tool('Up').isEnabled(), false);
  await f.tool('Down').click(); await key('ArrowUp'); assert.equal(await f.chosen(), 'CSV'); await key('ArrowUp'); assert.equal(await f.chosen(), 'CSV');
  for (let left = 5; left > 1; left--) await key('Delete'); await key('Delete'); assert.equal((await f.names()).length, 1); assert.equal(await f.tool('Remove Format').isEnabled(), false, 'one format stays');
});

test('the prefix, the quotes and the header have their fields', options, async t => {
  const f = await open(t), { page } = f;
  await f.tool('Add row prefix/suffix').click(); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Row prefix:'); await f.text('Row prefix:').fill('('); await f.text('Row suffix:').fill(');'); assert.equal((await f.lines())[0], '(id,title,price);');
  await f.text('Row prefix:').fill(''); await f.text('Row suffix:').fill(''); assert.ok(await f.text('Row prefix:').isVisible(), 'the fields stay while the format is shown'); await f.list.getByText('TSV', { exact: true }).click(); assert.ok(await f.tool('Add row prefix/suffix').isVisible());
  await f.list.getByText('CSV', { exact: true }).click();
  // The chosen pair opens its three fields; the first pair is the one that is written.
  assert.deepEqual(await f.pairs(), ['""Escape: duplicate', "''Escape: duplicate"]); await f.quotes.getByRole('option').nth(1).click(); assert.deepEqual([await f.text('Left:').inputValue(), await f.field('Escape:').inputValue()], ["'", '<duplicate>']); await f.shot('csv-quotes');
  await f.field('Escape:').fill('\\'); await f.tool('Up', 1).click(); assert.equal((await f.lines())[1], "1,'Red, thin',12.50"); assert.deepEqual((await f.pairs())[1], '""Escape: duplicate');
  await f.tool('Add', 0).click(); assert.equal((await f.pairs()).length, 3); await f.text('Left:').fill('<'); await f.text('Right:').fill('>'); await f.quotes.getByRole('option').nth(0).click(); assert.deepEqual((await f.pairs())[2], '<>Escape with: \\');
  await f.quotes.getByRole('option').nth(2).click(); await f.tool('Remove', 0).click(); assert.equal((await f.pairs()).length, 2);
  // The header is written by rules of its own, which begin as those of the rows.
  await f.box('First row is header').check(); assert.deepEqual([(await f.lines())[0], (await f.grid())[0]], ['id,title,price', '|id|title|price']); assert.ok(await page.getByText('Header Format', { exact: true }).isVisible()); await f.field('Value separator:', 1).fill(' / '); assert.deepEqual((await f.lines()).slice(0, 2), ['id / title / price', "1,'Red, thin',12.50"]);
  await f.box('First column is header').check(); assert.deepEqual((await f.lines()).slice(0, 2), ['# / id / title / price', "1,1,'Red, thin',12.50"]); await f.box('Trim whitespaces').first().check(); assert.equal((await f.lines())[3], '3,3,Green,7'); await f.shot('csv-header');
  const [own] = await f.staged(); assert.deepEqual(own.quotes, [{ left: "'", right: "'", escape: '\\' }, { left: '"', right: '"' }]); assert.deepEqual([own.header.valueSeparator, own.header.trim, own.rowHeader, own.trim], [' / ', false, true, true]);
  await f.box('First row is header').uncheck(); assert.equal('header' in (await f.staged())[0], false);
});

test('a separator that is empty is marked and the one before stays', options, async t => {
  const f = await open(t), { page } = f, field = f.field('Value separator:');
  await field.fill(''); assert.equal(await page.locator('.rb-csv-combo.rb-csv-wrong').count(), 1); assert.equal(await f.staged(), 'nothing'); await page.keyboard.press('Tab'); assert.deepEqual([await field.inputValue(), await page.locator('.rb-csv-wrong').count()], ['Comma', 0]);
  await field.focus(); await page.keyboard.press('ArrowDown'); assert.deepEqual(await page.locator('.rb-tool-window-context-menu [role^=menuitem]').allTextContents(), ['Newline', 'Space', 'Tab', 'Comma', 'Semicolon', 'Pipe']); await page.keyboard.press('Escape');
  await f.pick('Null value text:', 'Undefined'); assert.equal((await f.staged())[0].nullText, null); assert.equal((await f.lines())[2], '2,"Say ""blue""",', 'an empty text has no quotes where nothing stands for null');
});

test('a policy leaves the formats to be seen only', options, async t => {
  const f = await open(t, { usable: false }), { page } = f; assert.equal((await f.names()).length, 4);
  assert.deepEqual(await page.locator('.rb-csv-page').evaluate(node => [...node.querySelectorAll('button, input, select')].filter(item => !item.disabled).map(item => item.getAttribute('aria-label') ?? item.textContent)), []);
  await f.list.getByText('TSV', { exact: true }).click(); assert.equal(await f.field('Value separator:').inputValue(), 'Tab'); await page.keyboard.press('Delete'); await page.keyboard.press('F2'); assert.equal((await f.names()).length, 4); assert.equal(await page.getByRole('textbox', { name: 'Name', exact: true }).count(), 0);
});

test('Configure CSV Formats… shows the rows of the grid in the format that is in use and saves with OK', options, async t => {
  const request = { format: 'tsv', columns: ['a', 'b'], rows: [['1', null], ['x\ty', '']] }, f = await open(t, { window: request }), { page } = f, dialog = page.getByRole('dialog', { name: 'CSV Formats' });
  await dialog.waitFor(); assert.deepEqual([await f.chosen(), await f.lines(), await page.locator('.rb-csv-preview-grid').count()], ['TSV', ['1\t', '"x\ty"\t""', ''], 0]); await f.shot('csv-window');
  const place = name => dialog.locator(name).evaluate(node => { const box = node.getBoundingClientRect(); return [box.left, box.top, box.right, box.bottom].map(Math.round); }), [settings, preview, footer] = [await place('.rb-csv-settings'), await place('.rb-csv-preview-text'), await place('.rb-dialog-actions')]; assert.ok(settings[2] <= preview[0] && settings[3] === preview[3] && preview[3] < footer[1], JSON.stringify([settings, preview, footer]));
  await f.pick('Null value text:', '\\N'); assert.equal((await f.lines())[0], '1\t\\N'); await page.evaluate(() => { window.refuse = true; }); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await dialog.getByRole('alert').getByText('The settings file is read-only.').waitFor();
  await page.evaluate(() => { window.refuse = false; }); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await dialog.waitFor({ state: 'detached' }); const [[key, value, target]] = await f.written(); assert.deepEqual([key, value[1].nullText, target, await page.evaluate(() => answered), await page.evaluate(() => document.activeElement.id)], ['rocketbrain.database.csvFormats', '\\N', 2, true, 'before']);
  // OK without a change writes nothing, and Cancel leaves the formats.
  await page.evaluate(() => { void csv.window({ format: 'gone' }).then(value => { window.answered = value; }); }); await dialog.waitFor(); assert.deepEqual([await f.chosen(), (await f.lines())[0]], ['CSV', '1,"Red, thin",12.50']); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await dialog.waitFor({ state: 'detached' }); assert.equal((await f.written()).length, 1);
  await page.evaluate(() => { void csv.window().then(value => { window.answered = value; }); }); await dialog.waitFor(); await f.tool('Remove Format').click(); await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' }); assert.deepEqual([(await f.written()).length, await page.evaluate(() => answered)], [1, false]);
});
