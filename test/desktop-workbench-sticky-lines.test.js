'use strict';

// Editor > General > Sticky Lines as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-sticky-lines-0251.json,
// orig-dg/settings-sticky-lines-0251.json, orig-idea/settings-sticky-lines-off-0251.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (mode, overrides = {}) => {
  // overrides holds the user's language values ({ java: false }).
  const writes = [], values = new Map();
  const defaults = new Map([['editor.stickyScroll.enabled', true], ['editor.stickyScroll.maxLineCount', 5]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: (key, options) => {
      const language = options?.overrideIdentifier, override = language ? overrides[language] : undefined;
      return { defaultValue: defaults.get(key), userValue: override ?? values.get(key),
        default: { value: defaults.get(key) }, user: { value: values.get(key), override } };
    },
    async updateValue(key, value, ...rest) {
      writes.push([key, value, ...rest]);
      if (rest.length === 1) values.set(key, value); else overrides[rest[0].overrideIdentifier] = value;
    },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-sticky-lines' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const rows = () => all().filter(element => classes(element).includes('rb-settings-field'));
  const name = row => row.children.find(child => classes(child).includes('rb-settings-field-name'))?.textContent
    ?? row.children.find(child => child.className === 'rb-settings-link')?.textContent;
  const row = label => rows().find(item => name(item) === label);
  const change = (label, value) => {
    const target = control(label);
    if (typeof value === 'boolean') target.checked = value; else target.value = value;
    target.listeners.get(typeof value === 'boolean' ? 'change' : 'input')();
  };
  const press = async text => {
    all().find(element => element.tag === 'button' && element.textContent === text).click();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { all, control, rows, name, row, change, press, writes, classes };
};

test('Sticky Lines has the rows of each original, with the language boxes in its columns', async () => {
  const java = await open('intellij');
  const javaLanguages = ['CSS', 'Groovy', 'HTML', 'Java', 'JavaScript', 'JSON', 'Kotlin', 'Markdown', 'TypeScript', 'XHTML', 'XML', 'YAML'];
  assert.deepEqual(java.rows().map(java.name), ['Show sticky lines while scrolling', 'Maximum number of lines:', 'Languages:',
    ...javaLanguages, 'Manage colors']);
  const grid = java.all().find(element => element.className === 'rb-settings-cells');
  assert.equal(grid.style.gridTemplateRows, 'repeat(4, auto)', 'IntelliJ IDEA lists four languages a column');
  assert.deepEqual(grid.children.map(java.name), javaLanguages);
  // Every language starts on; there is no XHTML language, so that box keeps the recorded mark disabled.
  assert.deepEqual(javaLanguages.map(label => [java.control(label).checked, java.control(label).disabled]),
    javaLanguages.map(label => [true, label === 'XHTML']));
  assert.deepEqual([java.control('Show sticky lines while scrolling').checked, java.control('Maximum number of lines:').value],
    [true, '5']);

  const database = await open('datagrip');
  const databaseLanguages = ['HTML', 'JSON', 'Markdown', 'SQL', 'XHTML', 'XML', 'YAML'];
  assert.deepEqual(database.rows().map(database.name), ['Show sticky lines while scrolling', 'Maximum number of lines:',
    'Languages:', ...databaseLanguages, 'Manage colors']);
  assert.equal(database.all().find(element => element.className === 'rb-settings-cells').style.gridTemplateRows, 'repeat(3, auto)');
});

test('Manage colors opens the color scheme at the attributes of the lines, and from Breadcrumbs at those', async () => {
  const { createWorkbench: make } = require('./support/desktop-workbench-harness.js'), within = element => element.children.flatMap(child => [child, ...within(child)]);
  for (const [page, place] of [['editor-sticky-lines', ['Editor', 'Sticky Lines', 'Background']], ['editor-breadcrumbs', ['Editor', 'Breadcrumbs', 'Default']]]) {
    const workbench = make('intellij', false, 1, [], { configurationService: { keys: () => ({ default: ['editor.stickyScroll.enabled', 'breadcrumbs.enabled'] }), getValue: () => undefined, inspect: () => ({ defaultValue: true }), async updateValue() {} } });
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page }); const all = () => within(workbench.root.querySelector('.rb-settings-backdrop').children[0]), named = name => all().filter(element => typeof element.className === 'string' && element.className.split(' ').includes(name));
    const link = named('rb-settings-link').find(element => element.textContent === 'Manage colors'); assert.equal(link.tag, 'button'); link.click(); assert.equal(named('rb-settings-heading')[0].textContent, 'Editor › Color Scheme › General');
    const rows = named('rb-cs-row'), chosen = rows.findIndex(row => row.attributes.get('aria-selected') === 'true'), name = row => within(row).find(element => element.className === 'rb-cs-name').textContent, level = row => Number(row.attributes.get('aria-level'));
    const path = []; for (let at = chosen; at >= 0; at--) if (!path.length || level(rows[at]) < level(path[0])) path.unshift(rows[at]); assert.deepEqual(path.map(name), place);
  }
});

test('clearing Show sticky lines disables the rows under it, as in the original', async () => {
  const { control, row, change } = await open('datagrip');
  change('Show sticky lines while scrolling', false);
  assert.deepEqual(['Maximum number of lines:', 'SQL', 'JSON'].map(label => control(label).disabled), [true, true, true]);
  assert.ok(row('Languages:').classList.contains('rb-settings-field-off'));
  assert.ok(row('SQL').classList.contains('rb-settings-field-off'));
  change('Show sticky lines while scrolling', true);
  assert.deepEqual(['Maximum number of lines:', 'SQL', 'XHTML'].map(label => control(label).disabled), [false, false, true]);
  assert.equal(row('Languages:').classList.contains('rb-settings-field-off'), false);
});

test('a language box writes the setting for that language only, and checking it again removes the language value', async () => {
  const { control, change, press, writes } = await open('intellij', { java: false });
  assert.equal(control('Java').checked, false, 'the user turned sticky lines off for Java');
  assert.equal(control('CSS').checked, true);
  change('CSS', false); change('Java', true); change('Maximum number of lines:', '7');
  await press('Apply');
  // The language object comes from the workbench, so the writes are compared as JSON.
  assert.deepEqual(JSON.parse(JSON.stringify(writes.map(write => write.map(part => part === undefined ? null : part))))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), [
    ['editor.stickyScroll.enabled', false, { overrideIdentifier: 'css' }, 2],
    ['editor.stickyScroll.enabled', null, { overrideIdentifier: 'java' }, 2],
    ['editor.stickyScroll.maxLineCount', 7, 2]]);
});

test('a row changed back to what it showed leaves nothing to apply, as in the original', async () => {
  const { all, change, press, writes } = await open('intellij');
  const apply = () => all().find(element => element.tag === 'button' && element.textContent === 'Apply');
  assert.equal(apply().disabled, true);
  change('Java', false);
  assert.equal(apply().disabled, false);
  change('Java', true); change('Show sticky lines while scrolling', false); change('Show sticky lines while scrolling', true);
  change('Maximum number of lines:', '7'); change('Maximum number of lines:', '5');
  assert.equal(apply().disabled, true, 'every row is back to what it showed');
  change('CSS', false);
  await press('Apply');
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [['editor.stickyScroll.enabled', false, { overrideIdentifier: 'css' }, 2]]);
  // After Apply the stored value is what the row is measured against.
  change('CSS', true); change('CSS', false);
  assert.equal(apply().disabled, true);
});
