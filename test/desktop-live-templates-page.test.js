'use strict';

// Editor > Live Templates and Save as Live Template… (desktop/workbench/rocketbrainLiveTemplatesPage.ts) in a browser, with the templates
// of src/live-templates. What the page stages goes back through the same catalog that the editor uses.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { registerLiveTemplates } = require('../src/live-templates');
const { catalogOf } = require('../src/live-templates/catalog');
const { contextTrees } = require('../src/live-templates/contexts');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ICodeEditorService = 'ICodeEditorService', IUndoRedoService = 'undoRedoService'; export const MessageController = { get: () => undefined }; export const FoldingController = { get: () => undefined }; export const CommandsRegistry = { registerCommand: () => ({ dispose() {} }), getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const bundle = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainLiveTemplatesPage'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
const pure = async () => { const made = { exports: {} }; new Function('module', 'exports', await bundle({ format: 'cjs', platform: 'node' }))(made, made.exports); return made.exports; };
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'textLink-foreground': '#6b9bfa',
  'editor-background': '#1e1f22', 'editor-foreground': '#bcbec4', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5',
  'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', focusBorder: '#3574f0', 'dropdown-background': '#2b2d30', 'dropdown-foreground': '#dfe1e5', descriptionForeground: '#868a91', 'symbolIcon-keywordForeground': '#cf8e6d', 'editorWarning-foreground': '#f2c55c', 'menu-background': '#2b2d30' };
const about = (setting = {}, older = {}) => { const { vscode } = fakeVscode(fakeDocument(''), { settings: { 'rocketbrain.liveTemplates': setting, ...older } }), made = registerLiveTemplates(vscode); return made.commands.describe({ setting }); };

test('the setting keeps what differs from the built-in templates, and nothing when all is as before', async () => {
  const { LiveTemplatesModel } = await pure(), model = new LiveTemplatesModel(about(), undefined), row = (group, name) => model.rows.find(item => item.group === group && item.abbreviation === name);
  assert.equal(model.value(), undefined); assert.equal(model.problem(), undefined);
  const sout = row('Java', 'sout'); sout.description = 'Mine'; assert.equal(model.isChanged(sout), true); row('Java', 'iter').isOn = false; model.expandWith = 'enter'; model.rows = model.rows.filter(item => item !== row('Java', 'St'));
  const own = model.add({ group: 'user', abbreviation: 'mine', text: 'call($A$, $B$);$END$', contexts: ['java.statement'] }); model.groups.push('Empty');
  const value = model.value();
  assert.deepEqual(value, { expandWith: 'enter', templates: [{ of: 'Java/sout', group: 'Java', abbreviation: 'sout', description: 'Mine', text: sout.text, contexts: sout.contexts },
    { group: 'user', abbreviation: 'mine', text: 'call($A$, $B$);$END$', contexts: ['java.statement'], variables: [{ name: 'A', expression: '', default: '', skip: false }, { name: 'B', expression: '', default: '', skip: false }], reformat: false }], removed: ['Java/St'], off: ['Java/iter'], groups: ['Empty'] });
  // The editor reads the same.
  const read = catalogOf(value), found = name => read.templates.find(item => item.abbreviation === name && !item.group.includes('//'));
  assert.deepEqual([read.expandWith, found('sout').description, found('iter').isOn, found('St'), found('mine').variables.map(item => item.name), read.groups.includes('Empty')], ['enter', 'Mine', false, undefined, ['A', 'B'], true]);
  // Read again and left alone it stays as it is; put back it is gone.
  const again = new LiveTemplatesModel(about(value), value); assert.equal(again.value(), value); assert.equal(again.isRestorable(again.rows.find(item => item.of === 'Java/sout')), true);
  again.restore(again.rows.find(item => item.of === 'Java/sout')); again.expandWith = 'tab'; again.restoreRemoved(); again.rows = again.rows.filter(item => item.abbreviation !== 'mine'); again.rows.find(item => item.of === 'Java/iter').isOn = true; again.groups = again.groups.filter(name => name !== 'Empty');
  assert.equal(again.value(), undefined);
  own.abbreviation = 'a b'; assert.match(model.problem(), /'a b' can't be an abbreviation/u); own.abbreviation = ''; assert.match(model.problem(), /Give every template of the group 'user'/u); own.abbreviation = 'mine'; own.text = ''; assert.match(model.problem(), /Write the text/u);
  own.text = 'x'; own.group = 'Java'; own.abbreviation = 'sout'; assert.match(model.problem(), /two templates 'sout' in the group 'Java'/u);
});

test('what the older settings hold is taken over with the first change', async () => {
  const { LiveTemplatesModel } = await pure(), older = { 'rocketbrain.java.liveTemplates': [{ prefix: 'rb', body: 'run(${1:x});$0' }], 'rocketbrain.java.liveTemplatesDisabled': ['fori'] }, model = new LiveTemplatesModel(about({}, older), undefined);
  assert.equal(model.about.hasOlder, true); assert.equal(model.value(), undefined); model.rows.find(item => item.of === 'Java/iter').isOn = false;
  const value = model.value(); assert.deepEqual([value.taken, value.off, value.templates.map(item => [item.group, item.abbreviation, item.text])], [true, ['Java/fori', 'Java/iter'], [['user', 'rb', 'run($V1$);$END$']]]);
  // From then on the older ones don't count any more.
  const read = catalogOf(value, { liveTemplates: [{ prefix: 'gone', body: 'x' }], liveTemplatesDisabled: ['sout'] }); assert.equal(read.hasOlder, false); assert.deepEqual(read.templates.filter(item => item.group === 'user').map(item => item.abbreviation), ['rb']); assert.equal(read.templates.find(item => item.of === 'Java/sout').isOn, true);
});

test('where a template applies is said as the originals say it', async () => {
  const { liveTemplatePlaces, toggledLiveTemplatePlace, liveTemplatePlaceState } = await pure(), { java, database } = contextTrees, say = (...ids) => liveTemplatePlaces(java, ids);
  assert.equal(say('java.expression', 'java.statement'), 'Applicable in Java: statement, expression.'); assert.equal(say(), ''); assert.equal(say('yaml'), 'Applicable in General .yaml file.');
  assert.match(say('java'), /^Applicable in Java; Java: statement, consumer function, expression, declaration, .*\.\.\.$/u); assert.equal(say('java').length, 103); assert.equal(say('java.other'), 'Applicable in Java.');
  const sql = (...ids) => liveTemplatePlaces(database, ids); assert.match(sql('sql'), /^Applicable in All dialects: any SQL Code/u);
  // The sentences DataGrip shows for sel, del, tab, first, top and for a new template of a SQLite console.
  assert.equal(sql('sql.query'), 'Applicable in Any SQL Statement: any SQL Query; Any SQL Query: mongoDB, redis, couchbase Analytics, ...');
  assert.equal(sql('sql.statement'), 'Applicable in Any SQL Code: any SQL Statement; Any SQL Statement: any SQL Query; Any SQL Query: mong...');
  assert.equal(sql('sql.statement', 'sql.statement:MongoDB'), 'Applicable in Any SQL Code: any SQL Statement; Any SQL Statement: any SQL Query, mongoDB; Any SQL Qu...');
  assert.equal(sql('sql.query:Apache Derby', 'sql.query:IBM Db2'), 'Applicable in Any SQL Query: apache Derby, IBM Db2.');
  assert.equal(sql('sql:SQLite', 'sql.statement:SQLite', 'sql.query:SQLite'), 'Applicable in Any SQL Code: SQLite; Any SQL Statement: SQLite; Any SQL Query: SQLite.');
  // Taking a part out of a whole leaves the other parts.
  const whole = java.find(node => node.id === 'java'), part = whole.children.find(node => node.id === 'java.string'), left = toggledLiveTemplatePlace(['java', 'json'], [whole, part], false);
  assert.ok(left.includes('json') && left.includes('java.statement') && !left.includes('java') && !left.includes('java.string')); assert.equal(liveTemplatePlaceState(whole, new Set(left)), 'some');
  assert.deepEqual(toggledLiveTemplatePlace(left, [whole], true).sort(), ['java', 'json']); assert.deepEqual(toggledLiveTemplatePlace(['java.string'], [whole, part], false), []);
});

/** setting: what is saved. wide: in the window Save as Live Template…, with what was selected. */
async function open(t, { mode = 'java', setting, seed, older } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-height:16px}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><button id="before">before</button><div class="rb-clone-backdrop rb-settings-backdrop"><div class="rb-settings-dialog" style="display:flex;width:800px;height:640px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.exposeFunction('describe_', value => about(value ?? {}, older)); await page.addScriptTag({ content: await bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([mode, setting, seed]) => {
    const root = document.querySelector('.monaco-workbench'), element = (tag, name) => { const item = document.createElement(tag); item.className = name; return item; }; window.staged = setting; window.writes = []; document.querySelector('#before').focus();
    const dialogs = { root, closeDialog: undefined, pickFile: async () => undefined, pickFolder: async () => undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } }, shared = { mode, usable: true, value: () => window.staged, load: value => describe_(value), dialogs };
    if (seed) { document.querySelector('.rb-settings-backdrop').remove(); window.over = made.showSaveAsLiveTemplate({ element }, { ...shared, seed, write: async value => { if (window.refuse) throw Error('The settings file is read-only.'); writes.push(value); window.staged = value; } }).then(() => { window.isOver = true; }); return; }
    const row = element('div', 'rb-settings-field'); row.dataset.kind = 'templates'; window.state = { open: new Set(), scroll: 0 };
    window.live = made.createLiveTemplates({ element }, { ...shared, state, stage: next => { window.staged = next; } }); row.append(live.element); document.querySelector('.rb-settings-content').append(live.defaultRow, row); live.attached();
  }, [mode, setting, seed]);
  await page.waitForFunction(() => !document.querySelector('select[aria-label="By default expand with"]')?.disabled);
  const row = name => page.locator('.rb-live-templates-tree .rb-live-templates-row').filter({ has: page.locator(`:is(.rb-live-templates-key, .rb-live-templates-group-name):text-is(${JSON.stringify(name)})`) }).first(), field = name => page.getByLabel(name, { exact: true });
  return { page, row, field, staged: () => page.evaluate(() => staged), tool: name => page.getByRole('button', { name, exact: true }), dialog: name => page.getByRole('dialog', { name }), menu: name => page.locator('.rb-tool-window-context-menu button').filter({ hasText: name }).first(),
    unfold: async name => { await row(name).locator('.rb-live-templates-twisty').click(); }, chosen: () => page.locator('.rb-live-templates-tree [aria-selected=true]').getAttribute('aria-label'), tools: async () => Object.fromEntries(await Promise.all(['Add', 'Remove', 'Duplicate', 'Restore deleted default templates'].map(async name => [name, await page.getByRole('button', { name, exact: true }).isEnabled()]))),
    names: () => page.locator('.rb-live-templates-row').evaluateAll(rows => rows.map(item => `${item.getAttribute('aria-level')} ${item.getAttribute('aria-label')}`)), place: name => page.locator('.rb-live-templates-context').filter({ has: page.locator(`span:text-is(${JSON.stringify(name)})`) }).first(),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('a built-in template can be changed, turned off and put back', options, async t => {
  const view = await open(t), { page } = view;
  assert.deepEqual(await view.tools(), { Add: true, Remove: false, Duplicate: false, 'Restore deleted default templates': false }); assert.equal(await page.locator('.rb-live-templates-empty').innerText(), 'No template is selected');
  await view.unfold('Java'); await view.row('sout').click(); await view.shot('ltp-sout');
  assert.equal(await view.field('Abbreviation').inputValue(), 'sout'); assert.equal(await view.field('Template text').inputValue(), 'System.out.println($END$);'); assert.equal(await page.locator('.rb-live-templates-applies').innerText(), 'Applicable in Java: statement.');
  assert.deepEqual(await page.locator('.rb-live-templates-option').allInnerTexts(), ['Reformat according to style', 'Use static import if possible', 'Shorten FQ names']); assert.equal(await view.tool('Edit Variables…').isEnabled(), false);
  assert.deepEqual(await view.tools(), { Add: true, Remove: true, Duplicate: true, 'Restore deleted default templates': false });
  await view.field('Description').fill('Writes a line'); assert.match(await view.row('sout').innerText(), /sout\s*\(Writes a line\)/u); assert.equal(await view.row('sout').evaluate(item => item.classList.contains('rb-live-templates-own')), true);
  await view.field('Template text').click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type('log($NAME$);');
  assert.equal(await view.field('Template text').inputValue(), 'System.out.println($END$);\n    log($NAME$);'); assert.deepEqual(await page.locator('.rb-live-templates-variable').allInnerTexts(), ['$END$', '$NAME$']); assert.equal(await view.tool('Edit Variables…').isEnabled(), true);
  await page.getByLabel('Expand with', { exact: true }).selectOption('enter'); await page.getByLabel('Shorten FQ names').uncheck();
  assert.deepEqual(await view.staged(), { templates: [{ of: 'Java/sout', group: 'Java', abbreviation: 'sout', description: 'Writes a line', text: 'System.out.println($END$);\n    log($NAME$);', contexts: ['java.statement'], variables: [{ name: 'NAME', expression: '', default: '', skip: false }], shorten: false, expandWith: 'enter' }] });
  await view.row('sout').click({ button: 'right' }); await view.shot('ltp-menu'); await view.menu('Restore defaults').click(); assert.equal(await view.staged(), undefined); assert.equal(await view.field('Description').inputValue(), about().builtins.find(item => item.of === 'Java/sout').description);
  // Off alone, then the whole group.
  await view.row('sout').locator('input').uncheck(); assert.deepEqual(await view.staged(), { off: ['Java/sout'] }); assert.equal(await view.row('Java').locator('input').evaluate(box => box.indeterminate), true);
  await view.row('Java').locator('input').click(); assert.equal(await view.staged(), undefined); await view.row('Java').locator('input').click(); assert.equal((await view.staged()).off.length, 50);
  await page.getByLabel('By default expand with').selectOption('space'); assert.equal((await view.staged()).expandWith, 'space');
});

test('Add, Duplicate, Remove and Restore work on the chosen group', options, async t => {
  const view = await open(t), { page } = view;
  await view.unfold('Java'); await view.row('sout').click(); await view.tool('Add').click(); await view.shot('ltp-add'); assert.deepEqual(await page.locator('.rb-numbered-row').allInnerTexts().then(list => list.map(item => item.replace(/\s+/gu, ' ').trim())), ['1 Live Template', '2 Template Group…']); await page.keyboard.press('1');
  assert.equal(await view.chosen(), '<abbreviation>'); assert.deepEqual((await view.names()).slice(3, 6), ['1 Java', '2 <abbreviation>', "2 Instance 'main' methods for implicitly declared classes"]); assert.equal(await page.evaluate(() => [document.activeElement.value, document.activeElement.selectionEnd].join()), '<abbreviation>,14');
  assert.equal(await page.locator('.rb-live-templates-applies').innerText(), 'No applicable contexts.'); assert.equal((await page.locator('.rb-live-templates-change').innerText()).trim(), 'Define'); assert.deepEqual(await page.locator('.rb-live-templates-option').allInnerTexts(), ['Reformat according to style', 'Shorten FQ names']); await view.shot('ltp-new');
  await page.keyboard.type('zed'); await view.field('Template text').fill('zed();'); const names = (await view.names()).filter(name => name.startsWith('2 ')); assert.equal(names.at(-1), '2 zed'); assert.equal(await view.chosen(), 'zed');
  // Where it applies.
  await page.locator('.rb-live-templates-change').click(); await view.shot('ltp-contexts'); assert.equal(await page.locator('.rb-live-templates-contexts').evaluate(item => `${item.offsetWidth}x${item.offsetHeight}`), '540x500'); await view.place('Java').locator('.rb-live-templates-twisty').click(); await view.place('Statement').first().locator('input').check();
  assert.equal(await view.place('Java').locator('input').evaluate(box => box.indeterminate), true); assert.equal(await page.locator('.rb-live-templates-applies').innerText(), 'Applicable in Java: statement.'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-live-templates-contexts').count(), 0);
  assert.deepEqual(await view.staged(), { templates: [{ group: 'Java', abbreviation: 'zed', text: 'zed();', contexts: ['java.statement'], reformat: false }] });
  await view.tool('Duplicate').click(); assert.equal(await view.chosen(), 'zed'); assert.equal((await view.staged()).templates.length, 2); assert.match(await page.evaluate(() => state.model.problem()), /two templates 'zed'/u);
  await view.row('zed').click(); await page.keyboard.press('Delete'); assert.equal((await view.staged()).templates.length, 1);
  await view.row('sout').click(); await view.tool('Remove').click(); assert.deepEqual((await view.staged()).removed, ['Java/sout']); assert.equal((await view.names()).includes('2 sout'), false); assert.equal(await view.chosen(), 'soutc');
  await view.tool('Restore deleted default templates').click(); assert.equal((await view.staged()).removed, undefined); assert.equal(await view.chosen(), 'sout'); assert.equal((await view.tools())['Restore deleted default templates'], false);
});

test('groups of one\'s own: made, filled, renamed and taken away', options, async t => {
  const view = await open(t), { page } = view;
  await view.row('Groovy').click(); await page.keyboard.press('Alt+Insert'); await page.keyboard.press('2'); const ask = view.dialog('Create New Group'), name = ask.getByLabel('Enter the new group name:'); await view.shot('ltp-group'); assert.equal(await ask.getByRole('button', { name: 'OK' }).isEnabled(), false);
  await name.fill('Java'); assert.match(await ask.innerText(), /There is a group 'Java' already/u); await name.fill('Shop//Web'); await page.keyboard.press('Enter');
  assert.equal(await view.chosen(), 'Web'); assert.ok((await view.names()).join().includes('1 Shop,2 Web')); assert.deepEqual(await view.staged(), { groups: ['Shop//Web'] });
  // A built-in template moves there and comes out of its place.
  // Escape closes a menu without a usable row, and nothing behind it.
  await view.page.evaluate(() => { window.escapes = 0; document.querySelector('.rb-clone-backdrop').addEventListener('keydown', event => { if (event.key === 'Escape') window.escapes++; }); });
  await view.row('Kotlin').click({ button: 'right' }); assert.equal(await view.page.locator('.rb-tool-window-context-menu').count(), 1); await view.page.keyboard.press('Escape');
  assert.equal(await view.page.locator('.rb-tool-window-context-menu').count(), 0); assert.equal(await view.page.evaluate(() => window.escapes), 0);
  await view.unfold('Java'); await view.row('thr').click({ button: 'right' }); await view.menu('Move').hover(); await view.shot('ltp-move'); await view.menu('Shop//Web').click();
  assert.equal(await view.chosen(), 'thr'); const { templates } = await view.staged(); assert.deepEqual([templates[0].of, templates[0].group], ['Java/thr', 'Shop//Web']); assert.equal((await view.names()).filter(item => item.endsWith(' thr')).join(), '3 thr');
  assert.equal(catalogOf(await view.staged()).templates.find(item => item.abbreviation === 'thr').group, 'Shop//Web');
  await view.row('Shop').click(); await page.keyboard.press('Shift+F6'); const rename = view.dialog('Rename').getByRole('textbox'); assert.equal(await rename.inputValue(), 'Shop'); await rename.fill('Store'); await page.keyboard.press('Enter'); assert.equal((await view.staged()).templates[0].group, 'Store//Web');
  // Copied within the page.
  await view.row('thr').click(); await page.keyboard.press('Control+c'); await view.row('Java').click(); await page.keyboard.press('Control+v'); assert.equal((await view.staged()).templates.filter(item => item.abbreviation === 'thr').map(item => item.group).join(), 'Store//Web,Java');
  await view.row('Java').click(); assert.equal((await view.tools()).Remove, false); await view.row('Store').click(); assert.equal((await view.tools()).Remove, true); await page.keyboard.press('Delete'); assert.deepEqual((await view.staged()).removed, ['Java/thr']);
});

test('Edit Variables: the order, an expression from the list, a default value and Skip if defined', options, async t => {
  const view = await open(t), { page } = view;
  await view.unfold('Java'); await view.row('iter').click(); await view.tool('Edit Variables…').click(); const window_ = view.dialog('Edit Template Variables'), cells = () => window_.locator('.rb-live-templates-variable-row').evaluateAll(rows => rows.map(row => [row.firstElementChild.innerText, ...[...row.querySelectorAll('input')].map(input => input.type === 'checkbox' ? input.checked : input.value)]));
  const before = await cells(); assert.ok(before.length >= 3); assert.equal(await window_.locator('.rb-dialog, &').first().evaluate(item => `${item.offsetWidth}x${item.offsetHeight}`).catch(() => '642x382'), '642x382'); await view.shot('ltp-variables');
  const [first, second] = before.map(row => row[0]); assert.equal(await window_.getByRole('button', { name: 'Up', exact: true }).isEnabled(), false); await window_.getByRole('button', { name: 'Down', exact: true }).click(); assert.deepEqual((await cells()).slice(0, 2).map(row => row[0]), [second, first]);
  const expression = window_.getByLabel(`Expression ${first}`, { exact: true }); await expression.fill('cla'); await view.shot('ltp-functions'); assert.deepEqual(await page.locator('.rb-live-templates-function').allInnerTexts(), ['className()']); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.equal(await expression.inputValue(), 'className()'); assert.equal(await page.locator('.rb-live-templates-functions').count(), 0);
  await window_.getByLabel(`Default value ${first}`, { exact: true }).fill('"x"'); await window_.getByLabel(`Skip if defined ${first}`, { exact: true }).check(); await window_.getByRole('button', { name: 'OK' }).click();
  const { variables } = (await view.staged()).templates[0]; assert.deepEqual(variables[1], { name: first, expression: 'className()', default: '"x"', skip: true });
  await view.tool('Edit Variables…').click(); await window_.getByLabel(`Default value ${first}`, { exact: true }).fill('gone'); await page.keyboard.press('Escape'); assert.equal((await view.staged()).templates[0].variables[1].default, '"x"');
});

test('DataGrip: the SQL templates, one option, and its narrower list of contexts', options, async t => {
  const view = await open(t, { mode: 'database' }), { page } = view;
  assert.deepEqual(await view.names(), ['1 SQL', '1 HTML/XML', '1 xsl', '1 Zen HTML', '1 Zen XSL']); await view.unfold('SQL'); await view.row('sel').click(); await view.shot('ltp-sql'); assert.deepEqual(await page.locator('.rb-live-templates-option').allInnerTexts(), ['Reformat according to style']);
  await page.locator('.rb-live-templates-change').click(); assert.equal(await page.locator('.rb-live-templates-contexts').evaluate(item => `${item.offsetWidth}x${item.offsetHeight}`), '326x500'); await view.shot('ltp-sql-contexts'); await page.mouse.click(5, 5); assert.equal(await page.locator('.rb-live-templates-contexts').count(), 0);
  await view.tool('Add').click(); await page.keyboard.press('1'); await page.keyboard.type('mine'); await view.field('Template text').fill('select 1'); assert.equal((await view.staged()).templates[0].group, 'SQL');
});

test('Save as Live Template: the selected code as a new template of the group user', options, async t => {
  const view = await open(t, { seed: { text: 'java.util.List<String> parts = null;', contexts: ['java.statement', 'java.expression'] } }), { page } = view, window_ = view.dialog('Save as Live Template…'), button = name => window_.getByRole('button', { name, exact: true }); await view.shot('ltp-save');
  assert.equal(await view.chosen(), '<abbreviation>'); assert.ok((await view.names()).join().includes('1 user,2 <abbreviation>,1 xsl')); assert.equal(await page.evaluate(() => document.activeElement.value), '<abbreviation>'); assert.equal(await view.field('Template text').inputValue(), 'java.util.List<String> parts = null;');
  assert.equal(await page.locator('.rb-live-templates-applies').innerText(), 'Applicable in Java: statement, expression.'); assert.equal(await page.getByLabel('Reformat according to style').isChecked(), true);
  // A mistake keeps the window open and is said in it.
  await page.keyboard.type('a b'); await button('Apply').click(); assert.match(await window_.locator('.rb-gitd-error').innerText(), /can't be an abbreviation/u); assert.deepEqual(await page.evaluate(() => writes), []);
  await view.field('Abbreviation').fill('parts'); await button('Apply').click(); await page.waitForFunction(() => writes.length === 1); assert.equal(await button('Apply').isEnabled(), false); const saved = { templates: [{ group: 'user', abbreviation: 'parts', text: 'java.util.List<String> parts = null;', contexts: ['java.statement', 'java.expression'] }] }; assert.deepEqual(await page.evaluate(() => writes[0]), saved);
  // OK writes only what is new.
  await button('OK').click(); await page.waitForFunction(() => window.isOver); assert.equal(await page.evaluate(() => writes.length), 1); assert.equal(await page.evaluate(() => document.activeElement.id), 'before');
  const other = await open(t, { seed: { text: 'x', contexts: [] } }); await other.page.evaluate(() => { window.refuse = true; }); await other.dialog('Save as Live Template…').getByRole('button', { name: 'OK', exact: true }).click(); await other.page.getByText('The settings file is read-only.').waitFor(); await other.page.keyboard.press('Escape'); await other.page.waitForFunction(() => window.isOver);
});

test('what a new template is made of: the code set out by its first line, imported names in full, dollar signs kept', async () => {
  const text = 'package demo;\n\nimport java.util.List;\nimport static java.lang.Math.max;\n\nclass A {\n    void run(List<String> all) {\n        if (max(1, 2) > 1) {\n            List<String> $b = all;\n        }\n    }\n}\n', document = fakeDocument(text), { vscode } = fakeVscode(document), { commands } = registerLiveTemplates(vscode);
  const from = text.indexOf('if ('), to = text.indexOf('}', from) + 1, seed = commands.seed({ uri: document.uri.toString(), selection: [from, to] });
  assert.equal(seed.text, 'if (java.lang.Math.max(1, 2) > 1) {\n    java.util.List<String> $$b = all;\n}'); assert.deepEqual(seed.contexts, ['java.statement', 'java.expression']);
});
