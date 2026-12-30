'use strict';

// Editor > General > Auto Import as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-auto-import-0252.json,
// orig-idea/settings-auto-import-t-0254.json, orig-dg/settings-auto-import-0252.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const favorites = ['java.lang.Math.*', 'org.junit.jupiter.api.Assertions.*'];
const open = async (mode, options = { page: 'editor-auto-import' }) => {
  const writes = [], values = new Map();
  const defaults = new Map([['javascript.suggest.autoImports', true], ['typescript.suggest.autoImports', true],
    ['rocketbrain.java.staticImport.favorites', favorites], ['rocketbrain.java.autoImport.tooltipClasses', true], ['rocketbrain.java.autoImport.tooltipStatics', true],
    ['rocketbrain.java.autoImport.insertOnPaste', 'always'], ['rocketbrain.java.autoImport.unambiguous', false], ['rocketbrain.java.autoImport.optimize', false], ['rocketbrain.java.autoImport.exclude', []]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  const show = () => workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  await show();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const headings = () => all().filter(element => classes(element).includes('rb-settings-section-heading')).map(element => element.textContent);
  const list = label => control(label);
  const entries = label => list(label).children.filter(child => child.attributes.get('role') === 'option')
    .map(child => [child.textContent, child.attributes.get('aria-selected')]);
  const tool = (label, name) => list(label).parentElement.children[0].children.find(button => button.attributes.get('aria-label') === name);
  const change = (label, value) => { const target = control(label); target.checked = value; target.listeners.get('change')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  return { workbench, show, all, control, headings, entries, list, tool, change, button, press, writes };
};

const statics = 'Static members in completion';

test('Auto Import has the groups of each original, with the recorded marks', async () => {
  const java = await open('intellij');
  assert.deepEqual(java.headings(), ['XML', 'TypeScript / JavaScript', 'Java', 'Kotlin', 'Ktor']);
  for (const [label, checked, disabled] of [['Show auto-import tooltip', true, true], ['Add JavaScript imports automatically', true, false],
    ['Add TypeScript imports automatically', true, false], ['On code completion', true, true], ['Unambiguous imports on the fly', false, true],
    ['Classes', true, false], ['Static methods and fields', true, false], ['Add unambiguous imports on the fly', false, false],
    ['Optimize imports on the fly', false, false], ['Add imports for Ktor modules automatically', false, true]]) {
    assert.equal(java.control(label).checked, checked, label);
    assert.equal(java.control(label).disabled, disabled, label);
  }
  assert.equal(java.control('Insert imports on paste:').value, 'always');
  // Classes turns the auto-import hint on and off (docs/desktop-03420-import-hint.md).
  java.change('Classes', false);
  await java.press('Apply');
  assert.deepEqual(java.writes, [['rocketbrain.java.autoImport.tooltipClasses', false, 2]]);
  assert.deepEqual(java.entries(statics), favorites.map(entry => [entry, 'false']));
  assert.equal(java.tool(statics, 'Add').disabled, false);
  assert.equal(java.tool(statics, 'Remove').disabled, true, 'nothing is selected yet');
  // The exclusion list is empty at first, as in the original.
  assert.deepEqual(java.entries('Excluded from auto-import and completion'), []);
  assert.equal(java.tool('Excluded from auto-import and completion', 'Add').disabled, false); assert.equal(java.tool('Excluded from auto-import and completion', 'Remove').disabled, true);

  // DataGrip shows only the XML group (orig-dg/settings-auto-import-0252.png).
  const database = await open('datagrip');
  assert.deepEqual(database.headings(), ['XML']);
  assert.equal(database.control('Show auto-import tooltip').checked, true);
  assert.equal(database.control('Add JavaScript imports automatically'), undefined);
  assert.equal(database.control(statics), undefined);
});

test('the rows of Java stage their settings, and a name that is to be left out comes in with the page', async () => {
  const java = await open('intellij'); java.change('Static methods and fields', false); java.change('Add unambiguous imports on the fly', true); java.change('Optimize imports on the fly', true);
  const paste = java.control('Insert imports on paste:'); assert.equal(paste.value, 'always'); paste.value = 'ask'; paste.listeners.get('change')(); await java.press('Apply');
  assert.deepEqual(java.writes, [['rocketbrain.java.autoImport.tooltipStatics', false, 2], ['rocketbrain.java.autoImport.unambiguous', true, 2], ['rocketbrain.java.autoImport.optimize', true, 2], ['rocketbrain.java.autoImport.insertOnPaste', 'ask', 2]]);
  const other = await open('intellij', { page: 'editor-auto-import', settingKey: 'rocketbrain.java.autoImport.exclude', added: 'java.awt' }), list = 'Excluded from auto-import and completion', names = () => other.list(list).children.map(row => [row.children[0].textContent, row.attributes.get('aria-selected')]);
  assert.deepEqual(names(), [['java.awt', 'true']]); assert.deepEqual(other.writes, [], 'Apply keeps it, not the window'); await other.press('Apply'); assert.equal(JSON.stringify(other.writes), JSON.stringify([['rocketbrain.java.autoImport.exclude', ['java.awt'], 2]]));
});

test('the JavaScript and TypeScript boxes turn completion imports off, and their rows follow them', async () => {
  const page = await open('intellij');
  page.change('Add TypeScript imports automatically', false);
  assert.equal(page.all().filter(element => element.attributes.get('aria-label') === 'On code completion')[1].disabled, true);
  assert.equal(page.control('Unambiguous imports on the fly').disabled, true);
  // Checked again, nothing is left to apply.
  page.change('Add TypeScript imports automatically', true);
  assert.equal(page.button('Apply').disabled, true);
  page.change('Add JavaScript imports automatically', false);
  await page.press('Apply');
  assert.deepEqual(page.writes, [['javascript.suggest.autoImports', false, 2]]);
});

test('the static members list adds, removes and applies entries, and Escape drops a new line', async () => {
  const page = await open('intellij');
  // Escape drops the line without a change.
  page.tool(statics, 'Add').click();
  let edit = page.control(`New entry in ${statics}`);
  edit.value = 'java.util.Objects';
  edit.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(page.control(`New entry in ${statics}`), undefined);
  assert.equal(page.button('Apply').disabled, true);
  // Enter keeps the new name and selects it; a name already listed or an empty line adds nothing.
  page.tool(statics, 'Add').click();
  edit = page.control(`New entry in ${statics}`);
  edit.value = '  java.util.Objects.requireNonNull ';
  edit.listeners.get('keydown')({ key: 'Enter', preventDefault() {} });
  assert.deepEqual(page.entries(statics), [[favorites[0], 'false'], [favorites[1], 'false'], ['java.util.Objects.requireNonNull', 'true']]);
  page.tool(statics, 'Add').click();
  edit = page.control(`New entry in ${statics}`);
  edit.value = favorites[0];
  edit.listeners.get('blur')();
  assert.equal(page.entries(statics).length, 3);
  // Removing the new entry again leaves nothing to apply.
  assert.equal(page.tool(statics, 'Remove').disabled, false);
  page.tool(statics, 'Remove').click();
  assert.deepEqual(page.entries(statics).map(([name]) => name), favorites);
  assert.equal(page.button('Apply').disabled, true);
  // Select the first entry, remove it, and apply.
  page.list(statics).children[0].click();
  assert.deepEqual(page.entries(statics)[0], [favorites[0], 'true']);
  page.tool(statics, 'Remove').click();
  assert.deepEqual(page.entries(statics), [[favorites[1], 'true']]);
  await page.press('Apply');
  // The workbench runs in its own context, so the written list is compared by value.
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes)), [['rocketbrain.java.staticImport.favorites', [favorites[1]], 2]]);
  // Cancel drops a change made after that.
  page.tool(statics, 'Remove').click();
  await page.press('Cancel');
  assert.equal(page.writes.length, 1);
  await page.show();
  assert.deepEqual(page.entries(statics).map(([name]) => name), [favorites[1]]);
});

test('the static members list keeps its scroll position when a click, Add or Apply draws the page again', async () => {
  // The installed 0.255.0 (s106) drew the page again after each of these and its list went back to the top, hiding a new entry.
  const page = await open('intellij');
  const scrolled = () => page.list(statics).scrollTop ?? 0;
  page.list(statics).scrollTop = 60; page.list(statics).listeners.get('scroll')();
  page.list(statics).children.find(child => child.textContent === favorites[1]).listeners.get('click')();
  assert.equal(scrolled(), 60, 'selecting a row keeps the scroll');
  page.tool(statics, 'Add').click();
  const input = page.control(`New entry in ${statics}`);
  input.value = 'java.util.Objects.*';
  input.listeners.get('keydown')({ key: 'Enter', preventDefault() {} });
  assert.equal(scrolled(), 60, 'adding keeps the scroll');
  await page.press('Apply');
  assert.equal(scrolled(), 60, 'Apply keeps the scroll');
});

test('a click in a list keeps where the page is scrolled', async () => {
  // The installed 0.257.0 (s108): with the page scrolled to 401 a click on a row drew the page again at 101, because the list measured
  // its rows while the page was half drawn. Here the redraw empties the page as the browser does, and the page must come back.
  const page = await open('intellij');
  const content = page.all().find(element => typeof element.className === 'string' && element.className.split(' ').includes('rb-settings-content'));
  const empty = content.replaceChildren.bind(content);
  content.replaceChildren = (...children) => { content.scrollTop = 0; return empty(...children); };
  content.scrollTop = 401;
  page.list(statics).children.find(child => child.textContent === favorites[1]).listeners.get('click')();
  assert.equal(page.entries(statics)[1][1], 'true');
  assert.equal(content.scrollTop, 401);
});
