'use strict';

// Structure's header in IntelliJ IDEA and DataGrip 2026.3 has View Options, Options and Hide. View Options drops a list in
// sections (Sort, Show, Group) that depends on the file: a Java file in IntelliJ IDEA, an SQL file in DataGrip. Rows that a
// Code OSS outline option matches run it; the others keep their recorded mark and are disabled.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const settle = async () => { for (let index = 0; index < 4; index++) await flush(); };

async function structureHeader(language, extra = {}) {
  const updates = [];
  const configurationService = {
    getValue: key => key === 'outline.showFields' ? extra.fields : undefined,
    keys: () => ({ default: [] }), inspect: () => ({}),
    async updateValue(key, value) { updates.push([key, value]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Outline'],
    activeTextEditorLanguageId: language, configurationService, ...extra.settings });
  await settle();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  const header = workbench.part('workbench.parts.sidebar').querySelectorAll('.monaco-pane-view .pane-header')
    .find(item => item.children[0].textContent === 'Structure');
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-'
    : row.attributes.get('role') === 'presentation' ? `[${row.textContent}]`
      : `${row.attributes.get('aria-checked') === 'true' ? '✓ ' : ''}${row.textContent}${row.disabled ? ' (off)' : ''}`);
  const open = () => {
    const button = header.children.find(child => child.className.includes('rb-left-bottom-view-options'));
    header.listeners.get('click')({ target: button, preventDefault() {}, stopImmediatePropagation() {} });
  };
  const row = text => menu().children.find(item => item.textContent === text);
  return { workbench, header, rows, open, row, updates };
}

test('Structure header shows View Options, Options and Hide in that order', async () => {
  const { header } = await structureHeader('java');
  assert.ok(header.classList.contains('rb-structure-header'), 'the Code OSS outline buttons give way');
  assert.deepEqual(header.children.slice(-3).map(child => child.getAttribute('aria-label')),
    ['View Options', 'Options for Structure', 'Hide']);
});

test('a Java file lists the IntelliJ IDEA View Options, and the sort rows run the Code OSS outline sort', async () => {
  const { workbench, rows, open, row, updates } = await structureHeader('java');
  open();
  assert.deepEqual(rows(), ['[Sort]', 'Alphabetically', 'By Kind', 'By Visibility (off)', '-',
    '[Show]', 'Anonymous Classes (off)', '✓ Fields', 'Inherited (off)', 'Lambdas (off)', '✓ Non-public (off)', '-',
    '[Group]', 'Members by Defining Type (off)', 'Properties (off)']);
  row('Alphabetically').click();
  await settle();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', 'outline.sortByName']);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.structureSort'), 'name');
  open();
  assert.equal(rows()[1], '✓ Alphabetically', 'the mark follows the chosen sort');
  row('By Kind').click();
  await settle();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', 'outline.sortByKind']);
  open();
  assert.deepEqual(rows().slice(1, 3), ['Alphabetically', '✓ By Kind']);
  row('By Kind').click();
  await settle();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', 'outline.sortByPosition']);
  open();
  row('Fields').click();
  await settle();
  assert.deepEqual(updates, [['outline.showFields', false]]);
});

test('an SQL file lists the DataGrip View Options', async () => {
  const { rows, open } = await structureHeader('sql', { fields: false });
  open();
  assert.deepEqual(rows(), ['[Sort]', 'Alphabetically', '-',
    '[Show]', '✓ DDL statements', '✓ DML statements', '✓ Other', '✓ Select statements', '-',
    '[Group]', 'Group by type (off)']);
  const asked = [], more = await structureHeader('rocketbrain-sqlite', { settings: { externalCommands: { 'rocketbrain.sql.structure.show': shown => { asked.push(shown); return shown; } } } });
  more.open(); more.row('Other').click(); await settle();
  assert.deepEqual(asked.map(shown => ({ ...shown })), [{ ddl: true, dml: true, other: false, select: true }]);
  more.open(); assert.deepEqual(more.rows().slice(3, 8), ['[Show]', '✓ DDL statements', '✓ DML statements', 'Other', '✓ Select statements'], 'the other languages of SQL have the same, and the mark follows');
});

test('the chosen sort is remembered across a restart', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.structureSort', 'kind']]);
  const { rows, open } = await structureHeader('java', { settings: { profileStorage } });
  open();
  assert.deepEqual(rows().slice(1, 3), ['Alphabetically', '✓ By Kind']);
});

test('Structure open alone has View Options before Options in its part header', async () => {
  const { workbench, rows } = await structureHeader('sql');
  const viewOptions = () => workbench.toolHeader('sidebar').children.find(child => child.className.includes('rb-tool-header-view-options'));
  assert.equal(viewOptions(), undefined, 'Project heads the side while Structure is split below it');
  workbench.button('Project').listeners.get('click')();
  await settle();
  assert.equal(workbench.visible.get(0), 'outline');
  const title = workbench.toolHeader('sidebar');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  assert.equal(title.children.indexOf(viewOptions()), title.children.indexOf(options) - 1);
  assert.equal(viewOptions().hidden, false);
  assert.ok(workbench.part('workbench.parts.sidebar').classList.contains('rb-structure-alone'), 'the Code OSS outline buttons give way');
  viewOptions().click();
  assert.deepEqual(rows().slice(0, 2), ['[Sort]', 'Alphabetically']);
  workbench.button('Project').listeners.get('click')();
  await settle();
  assert.equal(viewOptions().hidden, true, 'Project heads the side again');
  assert.ok(!workbench.part('workbench.parts.sidebar').classList.contains('rb-structure-alone'));
});

test('Structure Options turns Always Select Opened Element on and off through the outline Follow Cursor', async () => {
  const state = { followCursor: false };
  const { workbench, header } = await structureHeader('java',
    { settings: { activeView: id => id === 'outline' ? { outlineViewState: state } : null } });
  const options = () => header.children.find(child => child.className.includes('rb-left-bottom-options'));
  const openOptions = () => header.listeners.get('click')({ target: options(), preventDefault() {}, stopImmediatePropagation() {} });
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = () => menu().children.map(item => item.children[0] ?? item)
    .find(item => item.textContent === 'Always Select Opened Element');
  openOptions();
  // The original's marks: Navigate with Single Click on, Always Select Opened Element off.
  assert.equal(row().attributes.get('role'), 'menuitemcheckbox');
  assert.equal(row().attributes.get('aria-checked'), 'false');
  assert.notEqual(row().disabled, true);
  const before = workbench.events.length;
  row().listeners.get('click')();
  await settle();
  assert.ok(workbench.events.slice(before).some(([kind, id]) => kind === 'command' && id === 'outline.followCursor'));
  state.followCursor = true;
  openOptions();
  assert.equal(row().attributes.get('aria-checked'), 'true');
});

test('Structure goes to an element on a single click until Navigate with Single Click is turned off', async () => {
  const navigator = { openOnSingleClick: false };
  const row = {};
  const outline = { element: { contains: node => node === row }, _tree: { internals: { navigator } }, outlineViewState: {} };
  const { workbench, header } = await structureHeader('java', { settings: { activeView: id => id === 'outline' ? outline : null } });
  const options = () => header.children.find(child => child.className.includes('rb-left-bottom-options'));
  const openOptions = () => header.listeners.get('click')({ target: options(), preventDefault() {}, stopImmediatePropagation() {} });
  const menuRow = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu').children
    .map(item => item.children[0] ?? item).find(item => item.textContent === 'Navigate with Single Click');
  // The workbench opens other trees on a double click; Structure takes a single click, as the original's default.
  workbench.root.listeners.get('mousedown')({ target: row });
  assert.equal(navigator.openOnSingleClick, true);
  openOptions();
  assert.equal(menuRow().attributes.get('aria-checked'), 'true');
  menuRow().listeners.get('click')();
  await settle();
  workbench.root.listeners.get('mousedown')({ target: row });
  assert.equal(navigator.openOnSingleClick, false, 'off: a double click goes there');
  openOptions();
  assert.equal(menuRow().attributes.get('aria-checked'), 'false');
  // A click outside Structure leaves the tree alone.
  navigator.openOnSingleClick = 'untouched';
  workbench.root.listeners.get('mousedown')({ target: {} });
  assert.equal(navigator.openOnSingleClick, 'untouched');
});
