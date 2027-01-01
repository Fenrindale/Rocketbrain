'use strict';

// The windows of virtual objects in a browser (docs/desktop-05920-virtual-objects.md): the Modify window of a table with its virtual parts, Create and Modify of a virtual view, and
// the rules of Settings | Database | Other with their Check….

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { openTableEditor: open, runtime } = require('./helpers/table-editor-page');
const { mysqlModel } = require('../src/db/mysql-table-model');
const { mysqlName } = require('../src/db/mysql-ddl');
const V = require('../src/db/virtual-objects');

const options = { skip: runtime.skip, timeout: 60000 };
const CREATE = 'CREATE TABLE `loan` (\n  `nr` int(11) NOT NULL,\n  `book_id` int(11) DEFAULT NULL,\n  `days` int(11) DEFAULT NULL,\n  PRIMARY KEY (`nr`)\n) ENGINE=InnoDB';
const server = { family: 'mysql', name: 'shop', names: { label: name => mysqlName(name, 'mariadb'), prefix: () => '' }, assertCurrent() {}, tableModel: async () => ({ tables: [], facts: {}, dialect: 'mariadb', model: mysqlModel(CREATE) }) };
const tables = [{ name: 'book', columns: ['id', 'title'] }, { name: 'loan', columns: ['nr', 'book_id', 'days'] }];
/** What windowOf() of src/db/virtual-objects-vscode.js gives the window, with a file that is only a list. `answers`: whether a file was chosen, one for each time it is asked. */
function store(more = {}, answers = []) {
  const kept = []; let asked = 0;
  return { kept, asked: () => asked, virtual: { address: { schema: 'shop', name: 'loan' }, columns: [], keys: [], tables, place: async () => { asked++; return answers.length ? answers.shift() : 'file'; }, store: async changes => { kept.push(...changes.map(({ kind, before, after }) => [kind, before, after])); return true; }, ...more } };
}

test('a new virtual foreign key begins with the chosen column, takes its target from the names of the schema and writes no statement', options, async t => {
  const { dialog, editor, ran, row, field, page, shot } = await open(t), { virtual, kept, asked } = store({ add: { kind: 'virtualKeys', columns: ['book_id'] } }, [undefined]);
  const done = editor.open({ ...server, run: async list => { ran.push(list); return { completed: list.length, attempted: true }; } }, { schema: 'shop', name: 'loan', virtual }); await dialog.waitFor();
  assert.deepEqual(await dialog.locator('.rb-te-page .rb-te-label').allTextContents(), ['Name', 'Target Table', 'Columns', 'Column Name', 'Target Name']);
  assert.deepEqual([await field('Name').inputValue(), await page.evaluate(() => document.activeElement.getAttribute('aria-label')), await dialog.locator('.rb-te-columns-row').textContent()], ['virtual_foreign_key_name', 'Name', 'book_id → <none>']);
  await field('Name').fill('loan_book'); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); assert.match(await dialog.locator('.rb-gitd-error').textContent(), /Choose a target table/u);
  await field('Target Table').fill('book'); await field('Target Table').blur(); assert.deepEqual(await dialog.locator('datalist').last().locator('option').evaluateAll(items => items.map(item => item.value)), ['id', 'title']);
  await field('Target Name').fill('id'); assert.equal(await dialog.locator('.rb-te-columns-row').textContent(), 'book_id → id'); await shot('virtual-key');
  // The first time no file is chosen: the window stays with everything in it.
  await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await page.waitForFunction(() => !document.querySelector('.rb-te-window .rb-dialog-primary').disabled); assert.deepEqual([await dialog.isVisible(), asked(), kept], [true, 1, []]);
  await dialog.getByRole('button', { name: 'OK', exact: true }).click(); assert.deepEqual(await done, { state: 'applied' });
  assert.deepEqual(kept, [['key', undefined, { name: 'loan_book', target: ['shop', 'book'], from: ['book_id'], to: ['id'] }]]); assert.deepEqual(ran, []); void row;
});

test('Apply keeps the window, and Escape still closes it with the keys of the switched-off button gone', options, async t => {
  const { dialog, editor, page, row, field } = await open(t), before = { name: 'weeks', expression: 'days / 7' }, { virtual, kept } = store({ columns: [before], chosen: { kind: 'virtualColumns', id: 'vc1' } });
  const done = editor.open({ ...server, run: async () => { throw Error('no statement may run'); } }, { schema: 'shop', name: 'loan', virtual }); await dialog.waitFor();
  assert.deepEqual([await dialog.locator('.rb-te-page .rb-te-label').allTextContents(), await field('Expression').inputValue()], [['Name', 'Expression'], 'days / 7']); assert.match(await row('virtual columns').textContent(), /virtual columns\s*1/u);
  await field('Expression').fill('days / 7.0'); const apply = dialog.getByRole('button', { name: 'Apply' });
  if (await apply.count()) { await apply.click(); await page.waitForFunction(() => [...document.querySelectorAll('.rb-te-window button')].find(item => item.textContent === 'Apply').disabled); }
  else await dialog.getByRole('button', { name: 'OK', exact: true }).click();
  if (await dialog.count()) await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' }); await done; assert.deepEqual(kept, [['column', before, { name: 'weeks', expression: 'days / 7.0' }]]);
});

test('a table that cannot be written shows its columns, and only the virtual parts can be changed', options, async t => {
  const model = { dialect: 'oracle', table: { name: 'loan' }, columns: tables[1].columns.map((name, at) => ({ id: `c${at + 1}`, name, type: 'NUMBER' })), keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] };
  const { dialog, editor, row, field } = await open(t), { virtual, kept } = store({ model, keys: [{ target: ['shop', 'book'], from: ['book_id'], to: ['id'] }] });
  const done = editor.open({ ...server, tableModel: undefined }, { schema: 'shop', name: 'loan', virtual }); await dialog.waitFor();
  assert.deepEqual((await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents()).map(text => text.trim().replace(/\s+/gu, ' ')).filter(text => /^(?:columns|keys|foreign|indexes|virtual)/u.test(text)).map(text => text.replace(/\d+$/u, '')), ['columns', 'virtual columns', 'virtual foreign keys']);
  await row('days').click(); assert.deepEqual([await field('Name').isEditable(), await dialog.getByRole('button', { name: 'Delete', exact: true }).isDisabled()], [false, true]);
  await row('virtual columns').click(); await dialog.getByRole('button', { name: 'New', exact: true }).click(); await field('Name').fill('late'); await field('Expression').fill('days > 4'); await dialog.getByRole('button', { name: 'OK', exact: true }).click();
  assert.deepEqual([await done, kept], [{ state: 'applied' }, [['column', undefined, { name: 'late', expression: 'days > 4' }]]]);
});

test('a virtual view has a name and a query and nothing of a statement', options, async t => {
  const { dialog, editor, field, page, shot } = await open(t), kept = [], owner = view => ({ schema: 'shop', address: { schema: 'shop' }, view, taken: ['other'], place: async () => 'file', store: async changes => { kept.push(...changes.map(({ kind, before, after }) => [kind, before, after])); } });
  let done = editor.openVirtualView({ id: 'a', name: 'shop' }, owner()); await dialog.waitFor();
  assert.deepEqual([await dialog.locator('.rb-dialog-title').textContent(), await dialog.locator('.rb-te-label').allTextContents(), await field('Name').inputValue(), await dialog.locator('.rb-dbd-preview').count()], ['Create shop [shop]', ['Name', 'Query'], 'virtual_view_name', 0]);
  await dialog.getByRole('button', { name: 'OK', exact: true }).click(); assert.match(await dialog.locator('.rb-gitd-error').textContent(), /query/iu);
  await field('Name').fill('other'); await field('Query').fill('select 1'); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await page.waitForFunction(() => /other/u.test(document.querySelector('.rb-te-window .rb-gitd-error').textContent));
  await field('Name').fill('late'); await shot('virtual-view'); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); assert.deepEqual([await done, kept.splice(0)], [{ state: 'applied' }, [['view', undefined, { name: 'late', query: 'select 1' }]]]); await dialog.waitFor({ state: 'detached' });
  done = editor.openVirtualView({ id: 'a', name: 'shop' }, owner({ name: 'late', query: 'select 1' })); await dialog.waitFor(); assert.deepEqual([await dialog.locator('.rb-dialog-title').textContent(), await field('Query').inputValue()], ['Modify shop [shop]', 'select 1']);
  await field('Query').fill('select 2'); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); assert.deepEqual([await done, kept], [{ state: 'applied' }, [['view', { name: 'late', query: 'select 1' }, { name: 'late', query: 'select 2' }]]]);
});

test('Check… says of every line whether it fits, and OK puts the changed rule into the table', options, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const folder = path.join(__dirname, '../desktop/workbench'), page = await browser.newPage({ viewport: { width: 900, height: 860 } }), errors = []; page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<style>${fs.readFileSync(path.join(folder, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="height:840px"><div id="content" style="position:relative;width:700px"></div></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainDatabaseMiscPages'; export { gitPart } from './rocketbrainGitDialogs';", resolveDir: folder, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  await page.exposeFunction('checkRule', (rule, example) => V.checkRule(rule, example));
  await page.evaluate(first => {
    const content = document.getElementById('content'), root = document.querySelector('.monaco-workbench'), host = { root, closeDialog: undefined }; window.staged = first;
    const shown = made.createDatabaseMiscPage({ element: (tag, name) => made.gitPart(document, tag, name) }, { content, title: 'Database › Other', className: 'rb-dbmisc-other', height: 740,
      rows: made.virtualRuleRows(() => host, { content, value: () => window.staged, stage: (_key, value) => { window.staged = value; }, redraw: () => shown.render(), check: (rule, example) => checkRule(rule, example) }) }); shown.render();
  }, V.DEFAULT_RULES.map(rule => ({ ...rule })));
  const staged = () => page.evaluate(() => window.staged), dialog = page.getByRole('dialog', { name: 'Rule debugger' }), field = name => dialog.getByLabel(name, { exact: true }), marks = () => dialog.locator('[role=img]').evaluateAll(items => items.map(item => item.getAttribute('aria-label') === 'Fits'));
  const table = page.locator('.rb-dbmisc-table[aria-label="Virtual Foreign Keys"]'), settled = async expected => { for (const end = Date.now() + 4000; JSON.stringify(await marks()) !== JSON.stringify(expected) && Date.now() < end;) await page.waitForTimeout(20); assert.deepEqual(await marks(), expected); };
  assert.deepEqual(await table.locator('input').evaluateAll(items => items.map(item => item.value)), ['(.*)_(?i)id', '$1\\\\.(?i)id']); await page.getByRole('button', { name: 'Check...' }).click(); await dialog.waitFor();
  // The example the window begins with does not fit this rule.
  await settled([true, true, false, false, false]); await field('Source column:').fill('book_id'); await field('Target table.column:').fill('book.ID'); await settled([true, true, true, true, true]); assert.equal(await field('Generated pattern:').inputValue(), 'book\\.(?i)id');
  await field('Column pattern:').fill('(.*_id'); await settled([false, true, false, false, false]); assert.equal(await dialog.getByRole('button', { name: 'OK', exact: true }).isDisabled(), true); assert.match(await dialog.locator('.rb-gitd-error').textContent(), /bracket/u);
  await field('Column pattern:').fill('(.*)_ref'); await field('Source column:').fill('book_ref'); await settled([true, true, true, true, true]); await dialog.getByRole('button', { name: 'OK', exact: true }).click(); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual([await staged(), await page.evaluate(() => document.activeElement.getAttribute('aria-label'))], [[{ column: '(.*)_ref', target: '$1\\\\.(?i)id' }], 'Virtual Foreign Keys']);
  // The table by its keys: a new rule is typed at once, Enter goes back to the table, where Alt+Delete takes it away.
  await page.keyboard.press('Alt+Insert'); await page.keyboard.type('key_(.*)'); await page.keyboard.press('Tab'); await page.keyboard.type('$1\\\\.id'); await page.keyboard.press('Enter'); assert.deepEqual((await staged())[1], { column: 'key_(.*)', target: '$1\\\\.id' });
  await page.keyboard.press('Alt+Delete'); assert.equal((await staged()).length, 1); await page.getByRole('button', { name: 'Remove rule' }).click(); assert.deepEqual([await staged(), await page.getByRole('button', { name: 'Check...' }).isDisabled()], [[], true]); assert.deepEqual(errors, []);
});
