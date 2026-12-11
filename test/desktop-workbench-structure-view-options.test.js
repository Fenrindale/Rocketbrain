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
    '[Show]', '✓ DDL statements (off)', '✓ DML statements (off)', '✓ Other (off)', '✓ Select statements (off)', '-',
    '[Group]', 'Group by type (off)']);
});

test('the chosen sort is remembered across a restart', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.structureSort', 'kind']]);
  const { rows, open } = await structureHeader('java', { settings: { profileStorage } });
  open();
  assert.deepEqual(rows().slice(1, 3), ['Alphabetically', '✓ By Kind']);
});
