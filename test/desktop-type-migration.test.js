'use strict';

// The preview of Type Migration in the Find tool window (desktop/workbench/rocketbrainTypeMigration.ts).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), options = { skip: runtime.skip };
const text = `package shop;

public class Crate {
    private int weight = 2;

    int weight() {
        return weight;
    }

    void load(int[] shelf) {
        int again = weight();
        shelf[weight] = 1;
        weight++;
    }
}
`;
const project = '/work/shop', files = { 'src/shop/Crate.java': text }, uri = `file://${project}/src/shop/Crate.java`, answers = { 'rocketbrain.project.findGroups': { [`${project}/src/shop/Crate.java`]: { module: 'shop', package: 'shop', test: false } } };
const range = (words, name, more = {}) => { const before = text.slice(0, text.indexOf(words) + words.indexOf(name)).split('\n'); return { uri, line: before.length, column: before.at(-1).length + 1, endLine: before.length, endColumn: before.at(-1).length + 1 + name.length, ...more }; };
const request = { id: 'type-migration', title: [{ text: 'Migrate Type of field ' }, { text: 'weight', isStrong: true }, { text: ' from \'int\' to \'String\'' }],
  rows: [{ key: 'a', name: 'weight', where: 'of shop.Crate', icon: 'symbol-field', at: range('private int weight', 'weight'), places: [], conflicts: [range('shelf[weight]', 'weight', { type: 'Unclassified', note: 'Goes from \'int\' to \'String\'.' }), range('weight++', 'weight', { type: 'Value write', note: 'Doesn\'t fit the new type.' })] },
    { key: 'b', parent: 'a', name: 'weight()', where: 'of shop.Crate', icon: 'symbol-method', at: range('int weight()', 'weight'), places: [range('return weight', 'weight', { type: 'Value read' })], conflicts: [] },
    { key: 'c', parent: 'b', name: 'again', where: 'of shop.Crate.load()', icon: 'symbol-variable', at: range('int again', 'again'), places: [range('again = weight()', 'weight()', { type: 'Unclassified' })], conflicts: [] }],
  actions: [{ label: 'Migrate', command: 'test.apply', args: ['1'] }, { label: 'Cancel' }, { label: 'Rerun Type Migration', command: 'test.apply', args: ['2'] }] };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), view = await openFind(page, { files, answers, project });
  await view.run('typeMigrationWindow', request); await page.waitForSelector('.rb-tm');
  const rows = part => page.locator(`${part} [role=treeitem]`).evaluateAll(list => list.map(row => `${'  '.repeat(Number(row.getAttribute('aria-level')) - 1)}${row.textContent.trim()}`));
  return { ...view, page, rows, tree: () => rows('.rb-tm-tree'), reasons: () => rows('.rb-tm-upper > .rb-tm-part'), conflicts: () => rows('.rb-tm-lower'), choose: async name => { await page.locator('.rb-tm-tree [role=treeitem]').filter({ has: page.locator('.rb-tm-name', { hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}$`) }) }).click(); await page.waitForTimeout(120); },
    button: name => page.locator('.rb-tm > .rb-fw-foot').getByRole('button', { name, exact: true }), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('what gets another type stands in a tree, with its reasons and its conflicts', options, async t => {
  const view = await open(t), { page } = view;
  assert.equal(await page.locator('.rb-terminal-tab-label').textContent(), 'Migrate Type of field weight from \'int\' to \'String\''); assert.equal(await page.locator('.rb-terminal-tab-label b').textContent(), 'weight');
  assert.deepEqual(await view.tree(), ['weight of shop.Crate', '  weight() of shop.Crate', '    again of shop.Crate.load()']);
  // Nothing is chosen at first, and the first button has the focus.
  assert.equal(await page.locator('.rb-tm-tree [aria-selected=true]').count(), 0); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Migrate');
  assert.deepEqual(await page.locator('.rb-tm > .rb-fw-foot button').evaluateAll(list => list.map(item => [item.textContent, item.disabled])), [['Migrate', false], ['Cancel', false], ['Rerun Type Migration', false], ['Help', true]]);
  // The tree has half of the width, both upper parts four fifths of the height.
  const [own, tree, upper, lower] = await Promise.all(['.rb-tm', '.rb-tm-tree', '.rb-tm-upper', '.rb-tm-lower'].map(part => page.locator(part).boundingBox()));
  assert.ok(Math.abs(tree.width / own.width - 0.5) < 0.02); assert.ok(Math.abs(upper.height / (upper.height + lower.height) - 0.79) < 0.03); assert.equal(lower.width, own.width);
  await view.choose('weight'); assert.deepEqual(await view.reasons(), []); await view.shot('type-migration-root');
  assert.deepEqual(await view.conflicts(), ['Found migration conflicts2 results', '  Unclassified1 result', '    shop1 result', '      shop1 result', '        Crate.java1 result', '          12 shelf[weight] = 1;', '  Value write1 result', '    shop1 result', '      shop1 result', '        Crate.java1 result', '          13 weight++;']);
  assert.equal(await page.locator('.rb-tm-lower .rb-fw-why').textContent(), 'Goes from \'int\' to \'String\'.');
  // The chosen place is in view although the part is low.
  const inView = () => page.locator('.rb-tm-lower .rb-gitw-tree').evaluate(tree => { const own = tree.getBoundingClientRect(), row = tree.querySelector('[aria-selected=true]').getBoundingClientRect(); return row.top >= own.top - 1 && row.bottom <= own.bottom + 1; }); assert.equal(await inView(), true);
  await page.locator('.rb-tm-lower [role=treeitem]').last().click(); assert.equal(await page.locator('.rb-tm-lower .rb-fw-why').textContent(), 'Doesn\'t fit the new type.');
  await view.choose('again'); assert.deepEqual(await view.conflicts(), []); assert.deepEqual((await view.reasons()).map(row => row.trim()), ['Found reasons to migrate1 result', 'Unclassified1 result', 'shop1 result', 'shop1 result', 'Crate.java1 result', '11 int again = weight();']);
  assert.equal(await page.locator('.rb-tm-upper .rb-fd-here').textContent(), 'weight()'); assert.equal(await page.locator('.rb-fw-why').count(), 0); await view.shot('type-migration');
});

test('rows can be left out and taken in again', options, async t => {
  const view = await open(t), { page } = view, out = () => page.locator('.rb-tm-tree .rb-tm-out .rb-tm-name').allTextContents();
  await view.choose('weight()'); await page.keyboard.press('Delete'); assert.deepEqual(await out(), ['weight()', 'again']);
  // A row needs those it follows from.
  await view.choose('again'); await page.keyboard.press('Insert'); assert.deepEqual(await out(), []); await page.keyboard.press('Delete'); assert.deepEqual(await out(), ['again']);
  await page.locator('.rb-tm-tree [role=treeitem]').nth(1).click({ button: 'right' }); const menu = page.locator('.rb-tool-window-context-menu');
  assert.deepEqual(await menu.locator('[role^=menuitem]').evaluateAll(list => list.map(item => [item.textContent.trim(), item.getAttribute('aria-disabled') === 'true' || item.disabled === true])), [['Exclude', false], ['Include', false], ['Jump to Source', false], ['Local History', true], ['Git', true]]);
  await menu.locator('[role^=menuitem]').nth(2).click(); await page.waitForTimeout(50); assert.deepEqual(view.calls.at(-1), ['open', `${project}/src/shop/Crate.java`, 6, 9, false, null]);
  await view.shot('type-migration-out'); await view.button('Migrate').click(); await page.waitForTimeout(50);
  assert.deepEqual(view.calls.at(-1), ['run', 'test.apply', '1', ['c']]); assert.equal(await page.locator('.rb-tm').count(), 0); assert.equal(await page.locator('.rb-terminal-tab').count(), 0);
});

test('Cancel closes the tab, another preview takes its place and a search gets a tab of its own', options, async t => {
  const view = await open(t), { page } = view, tabs = () => page.locator('.rb-terminal-tab-label').allTextContents();
  await view.run('typeMigrationWindow', { ...request, title: [{ text: 'Second' }] }); assert.deepEqual(await tabs(), ['Second']);
  await view.run('findUsagesWindow', { id: 'one', title: 'Usages of Crate', caption: 'Class', name: 'Crate', where: 'Project Files', places: [range('class Crate', 'Crate', { type: 'Value read' })] }, false); assert.deepEqual(await tabs(), ['Second', 'Usages of Crate']);
  await page.locator('.rb-terminal-tab').first().click(); const count = view.calls.filter(call => call[1] === 'test.apply').length; await view.button('Cancel').click(); assert.deepEqual(await tabs(), ['Usages of Crate']); assert.equal(view.calls.filter(call => call[1] === 'test.apply').length, count);
  // What isn't such a preview opens nothing.
  await view.run('typeMigrationWindow', { id: 'x', title: [], rows: [] }); assert.deepEqual(await tabs(), ['Usages of Crate']);
});
