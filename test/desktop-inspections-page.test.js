'use strict';

// Settings › Editor › Inspections (desktop/workbench/rocketbrainInspectionsPage.ts) in a browser, over the real profiles of
// src/inspections. Recordings: docs/desktop-02970-inspections.md.

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { IDEA, inspectionsHost } = require('./helpers/inspections-host');
const { openInspectionsPage } = require('./helpers/inspections-page');

const runtime = browserRuntime();
async function open(t, options = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 595, height: 680 } }), host = await inspectionsHost(t, options);
  return { page, host, ...await openInspectionsPage(page, host) };
}
const selected = page => page.locator('.rb-insp-row[aria-selected=true] .rb-insp-name-text').allTextContents();

test('the page opens with every group closed and has the recorded places', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  const rows = await view.rows();
  assert.deepEqual(rows.slice(0, 4), ['User defined', 'AI Agent Specifications', 'Air workflows', 'Code Coverage']);
  assert.ok(rows.length < 40, 'only what is in view is drawn');
  assert.equal(await view.side.innerText(), '');
  assert.deepEqual(await page.locator('.rb-insp-row').evaluateAll(list => [...new Set(list.map(item => item.getBoundingClientRect().height))]), [21]);
  assert.equal(await page.getByLabel('Profile:').inputValue(), 'project:Project Default');
  assert.deepEqual(await page.locator('.rb-insp-bar > button').evaluateAll(list => list.map(item => item.title)),
    ['Filter Inspections', 'Expand All', 'Collapse All', 'Reset to Empty', 'Add Inspection', 'Remove Custom Inspection']);
  const [tree, side] = [await page.locator('.rb-insp-tree').boundingBox(), await view.side.boundingBox()];
  assert.ok(Math.abs(tree.width - 273) < 6 && side.x > tree.x + tree.width, JSON.stringify([tree, side]));
  assert.equal(await page.getByLabel('Disable new inspections by default').isDisabled(), true);
  assert.equal(await view.changed(), false);
  assert.deepEqual(view.failures, []);
});

test('the search leaves what it finds open; a row shows its description, its place and its options', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, side } = view;
  await view.search('deprecated api usage');
  assert.ok((await view.rows()).includes('Deprecated API usage'));
  await view.search('missing deprecated');
  assert.ok((await page.locator('.rb-insp-found').allTextContents()).length > 0);
  await view.search('unused import');
  assert.deepEqual((await view.rows()).slice(0, 3), ['Java', 'Imports', 'Unused import']);
  await view.row('Unused import').click();
  assert.match(await side.innerText(), /Inspection ID: UNUSED_IMPORT/);
  assert.deepEqual(await side.locator('.rb-insp-combo-text').allTextContents(), ['In All Scopes', 'Warning', 'Unused code']);
  const width = (await page.locator('.rb-insp-tree').boundingBox()).width;
  assert.ok(Math.abs(width - 199) < 6, String(width));
  // One that Rocketbrain does not run keeps its mark and cannot be changed.
  const kotlin = view.row('Unused import directive');
  await kotlin.click();
  assert.equal(await kotlin.locator('input').isDisabled(), true);
  assert.match(await side.innerText(), /does not run this inspection yet/);
  assert.equal(await side.locator('.rb-insp-combo').first().isDisabled(), true);
  // Every word is marked in the names; Escape and the button empty the field and close the tree again.
  assert.deepEqual(await view.row('Unused import directive').locator('.rb-insp-found').allTextContents(), ['Unused', 'import']);
  await page.getByLabel('Search inspections').press('Escape');
  assert.equal((await view.rows())[1], 'AI Agent Specifications');
  assert.equal(await page.getByTitle('Clear search').isVisible(), false);
  await view.search('unused import'); await page.getByTitle('Clear search').click();
  assert.equal((await view.rows())[1], 'AI Agent Specifications');
  assert.deepEqual(view.failures, []);
});

test('a check box, a severity and an option are kept in the file of the profile only after Apply', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, side, host } = view, file = `${IDEA}Project_Default.xml`;
  await view.search('unused import');
  await view.box('Unused import').click();
  assert.equal(await view.changed(), true);
  assert.equal(await view.row('Imports').evaluate(row => row.classList.contains('rb-insp-changed')), true);
  await view.box('Unused import').click();
  assert.equal(await view.changed(), false, 'back to what it was');
  await view.row('Unused import').click();
  await side.locator('.rb-insp-combo-severity .rb-insp-combo').click();
  assert.deepEqual(await view.menuRows(), ['Agent Suggestion', 'Error', 'Warning', 'Debugger Suggestion', 'Weak Warning', 'Server Problem', 'Grammar Error', 'Typo', 'Style Suggestion', 'Consideration', 'Edit Severities…']);
  await view.choose('Error');
  assert.deepEqual(await side.locator('.rb-insp-combo-text').allTextContents(), ['In All Scopes', 'Error', 'Error'], 'the highlighting goes with the severity');
  await side.locator('.rb-insp-combo-look .rb-insp-combo').click();
  await view.choose('Deprecated symbol');
  assert.equal(host.disk.has(file), false);
  assert.equal(await view.apply(), '');
  assert.match(host.disk.get(file), /class="UNUSED_IMPORT" enabled="true" level="ERROR" enabled_by_default="true" editorAttributes="DEPRECATED_ATTRIBUTES" \/>/);
  assert.equal(await view.changed(), false);
  assert.equal(host.table().rows.UNUSED_IMPORT.shown, 'error');
  await view.search('empty body');
  const empty = view.byId('EmptyStatementBody');
  await empty.click();
  const option = side.getByLabel('Comments count as content');
  assert.equal(await option.isChecked(), false);
  await option.click();
  assert.equal(await view.changed(), true);
  assert.equal(await view.apply(), '');
  assert.match(host.disk.get(file), /class="EmptyStatementBody"[^\n]*>\n      <option name="commentsAreContent" value="true" \/>/);
  // Revert takes back what was not applied.
  await empty.locator('input').click();
  await page.evaluate(() => { inspections.revert(); inspections.render(); });
  assert.equal(await view.changed(), false);
  assert.deepEqual(view.failures, []);
});

test('a scope makes a table with a row for everything else, and the order of the scopes can be changed', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, side, host } = view;
  await view.search('unused import'); await view.row('Unused import').click();
  await side.locator('.rb-insp-combo-scope .rb-insp-combo').click();
  assert.deepEqual(await view.menuRows(), ['Project Files', 'Scratches and Consoles', 'Production', 'Tests', 'Markdown', 'Open Files', 'All Changed Files', 'Edit Scopes Order…']);
  await view.choose('Tests');
  const names = () => side.locator('.rb-insp-scope-name').allTextContents();
  assert.deepEqual(await names(), ['Tests', 'Everywhere else']);
  assert.equal(await side.getByTitle('Remove Scope').isDisabled(), false);
  await side.getByTitle('Add Scope').click(); await view.choose('Production');
  assert.deepEqual(await names(), ['Tests', 'Production', 'Everywhere else']);
  await side.getByLabel('Everywhere else').click();
  assert.equal(await view.box('Unused import').evaluate(box => box.indeterminate), true);
  await side.getByTitle('Edit Scopes Order…').click();
  const dialog = page.getByRole('dialog', { name: 'Scopes Order' }), order = () => dialog.locator('[role=option] span:nth-child(2)').allTextContents();
  assert.deepEqual(await order(), ['All Changed Files', 'Open Files', 'Production', 'Project Files', 'Scratches and Consoles', 'Tests', 'Markdown']);
  assert.deepEqual([await dialog.getByTitle('Up').isDisabled(), await dialog.getByTitle('Down').isDisabled(), await dialog.locator('[aria-selected=true]').count()], [true, true, 0]);
  await dialog.locator('[role=option]', { hasText: 'Tests' }).first().click();
  for (let count = (await order()).indexOf('Tests'); count > 0; count--) await dialog.getByTitle('Up').click();
  assert.equal(await dialog.getByTitle('Up').isDisabled(), true);
  await dialog.getByRole('button', { name: 'OK' }).click();
  assert.equal(await view.apply(), '');
  const text = host.disk.get(`${IDEA}Project_Default.xml`);
  assert.match(text, /scopesOrder">\n      <list>\n        <option value="Tests" \/>/);
  assert.match(text, /class="UNUSED_IMPORT" enabled="true" level="WARNING" enabled_by_default="false">\n      <scope name="Tests" level="WARNING" enabled="true" \/>\n      <scope name="Production"/);
  // The last scope gone, the three choices come back.
  await side.locator('.rb-insp-scope-name', { hasText: 'Production' }).click(); await side.getByTitle('Remove Scope').click();
  await side.getByTitle('Remove Scope').click();
  assert.equal(await side.locator('.rb-insp-combos').count(), 1);
  assert.deepEqual(view.failures, []);
});

test('the gear menu copies, renames, describes and deletes profiles', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, host } = view, gear = page.getByTitle('Show Scheme Actions'), name = page.getByLabel('Profile name'), shown = () => page.getByLabel('Profile:').evaluate(box => box.selectedOptions[0].textContent.trim());
  await gear.click();
  assert.deepEqual(await view.menuRows(), ['Copy to IDE…', 'Duplicate…', 'Rename…', 'Add Description…', 'Restore Defaults', 'Delete…', 'Export…', 'Import Profile…']);
  assert.equal(await page.locator('[role=menu] button', { hasText: 'Delete…' }).isDisabled(), true, 'Project Default stays');
  await view.choose('Duplicate…');
  assert.equal(await name.inputValue(), 'Project Default copy');
  await name.press('Escape');
  assert.match(await shown(), /^Project Default\s+Project$/);
  await gear.click(); await view.choose('Duplicate…'); await name.fill('Ours'); await name.press('Enter');
  assert.match(await shown(), /^Ours\s+Project$/);
  await gear.click(); await view.choose('Add Description…'); await page.getByLabel('Description').fill('For the team'); await page.getByLabel('Description').press('Enter');
  await gear.click();
  assert.ok((await view.menuRows()).includes('Edit Description…'));
  await view.choose('Copy to IDE…'); await name.press('Enter');
  assert.match(await shown(), /^Ours\s+IDE$/);
  assert.equal(await view.apply(), '');
  assert.match(host.disk.get(`${IDEA}Ours.xml`), /myDescription" value="For the team"/);
  assert.ok(host.disk.has('/ide/inspections/Ours.xml'));
  assert.match(host.disk.get(`${IDEA}profiles_settings.xml`), /USE_PROJECT_PROFILE" value="false"/);
  await gear.click(); await view.choose('Delete…');
  assert.match(await shown(), /^Default\s+IDE$/);
  assert.equal(await view.apply(), '');
  assert.equal(host.disk.has('/ide/inspections/Ours.xml'), false);
  assert.deepEqual(view.failures, []);
});

test('the filters and the keys of the tree', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, funnel = page.getByTitle('Filter Inspections'), tree = page.getByRole('tree');
  await funnel.click(); await view.choose('Show only modified inspections');
  assert.deepEqual((await view.rows()).filter(name => !/^(User defined|RegExp|Structural search)$/.test(name)), []);
  await funnel.click(); await view.choose('Reset Filter');
  await funnel.click(); await page.locator('[role=menu] button', { hasText: 'Filter by Language' }).hover(); await view.choose('Markdown');
  const markdown = (await view.rows()).filter(name => !/^(User defined|RegExp|Structural search)$/.test(name));
  assert.ok(markdown.includes('Markdown') && !markdown.includes('Java'), markdown.join());
  await funnel.click(); await view.choose('Reset Filter');
  await tree.focus();
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(key);
  assert.deepEqual(await selected(page), ['AI Agent Specifications']);
  await page.keyboard.press('ArrowRight');
  assert.notDeepEqual(await selected(page), ['AI Agent Specifications']);
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await selected(page), ['AI Agent Specifications']);
  await page.keyboard.press('End');
  const last = await selected(page);
  assert.equal(last.length, 1, 'the last row is in view');
  await page.keyboard.press('Home');
  assert.deepEqual(await selected(page), ['User defined']);
  // Everything off that can be, and a group turned on again.
  await page.getByTitle('Reset to Empty').click();
  await view.search('unused import');
  assert.equal(await view.box('Unused import').isChecked(), false);
  await view.row('Imports').click(); await page.keyboard.press('Tab'); await tree.focus(); await page.keyboard.press('Space');
  assert.equal(await view.box('Unused import').isChecked(), true);
  assert.deepEqual(view.failures, []);
});

test('Database mode shows the inspections of DataGrip', { skip: runtime.skip }, async t => {
  const view = await open(t, { mode: 'datagrip' });
  const rows = await view.rows();
  assert.ok(rows.includes('SQL') && !rows.includes('Java'), rows.join());
  await view.search('no data sources');
  await view.row('No data sources configured').click();
  assert.match(await view.side.innerText(), /Inspection ID: SqlNoDataSourceInspection/);
  assert.deepEqual(view.failures, []);
});

test('profiles that were changed elsewhere are not written over', { skip: runtime.skip }, async t => {
  const view = await open(t), { host } = view;
  await view.search('unused import'); await view.box('Unused import').click();
  host.disk.set(`${IDEA}Project_Default.xml`, '<component name="InspectionProjectProfileManager"><profile version="1.0"><option name="myName" value="Project Default" /></profile></component>');
  assert.match(await view.apply(), /changed outside this window/);
  assert.equal(await view.changed(), true);
});
