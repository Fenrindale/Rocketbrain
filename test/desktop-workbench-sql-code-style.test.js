'use strict';

// Editor > Code Style > SQL > General as recorded in DataGrip 2026.3: orig-dg/settings-sql-general-case-0242.png and the other
// tab shots, the option tables (sql-general-*-0242-table.json) with their choices (-choices.json), the Show Hidden Tabs popup
// (settings-sql-hidden-tabs-popup-0242.png), folding a group with Left and Right (settings-sql-case-collapsed-0242.png), and
// the Indents Detection Disable link, which turned detection off without Apply (settings-sql-indents-disable-0242.png,
// settings-code-style-after-disable-0242.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const keywordKey = 'rocketbrain.sql.formatting.keywordCase';
const open = async ({ values = new Map(), storage = new Map(), options = { page: 'sql-code-style' } } = {}) => {
  const writes = [];
  const defaults = new Map([[keywordKey, 'preserve'], ['editor.detectIndentation', true], ['editor.tabSize', 4]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : defaults.get(key),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService, profileStorage: storage });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const byClass = name => all().filter(element => classes(element).includes(name));
  const one = name => byClass(name)[0];
  const label = text => all().find(element => element.attributes?.get('aria-label') === text);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const tab = name => byClass('rb-sql-tab').find(element => element.textContent === name);
  const table = () => one('rb-sql-options');
  const rows = () => byClass('rb-sql-option-row').map(row => {
    const name = row.children.find(child => classes(child).includes('rb-sql-option-name')).textContent;
    const value = row.children[row.children.length - 1];
    const shown = classes(row).includes('rb-sql-option-group')
      ? `${name} ${row.attributes.get('aria-expanded') === 'true' ? '-' : '+'}`
      : `  ${name} = ${value.tag === 'input' ? value.checked ? '[x]' : '[ ]' : value.tag === 'select' ? `<${value.value}>` : value.textContent}`;
    return `${shown}${row.attributes.get('aria-selected') === 'true' ? ' <' : ''}`;
  });
  const key = name => { const event = { key: name, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {} }; table().listeners.get('keydown')(event); return event; };
  // The fake DOM keeps textContent per element, so a line is the text of its parts.
  const preview = () => one('rb-sql-preview').children.map(line => line.children.length
    ? line.children.map(part => part.textContent).join('') : line.textContent.trim()).join('\n');
  const active = () => workbench.root.ownerDocument.activeElement;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, values, storage, all, byClass, one, label, button, tab, rows, key, preview, active, flush, dialog };
};

test('Code Style > SQL > General has the controls, tabs and Case rows of the original page', async () => {
  const view = await open();
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › Code Style › SQL › General');
  const tree = view.byClass('rb-settings-page');
  const general = tree.findIndex(row => row.textContent === 'General' && row.attributes.get('aria-level') === '4');
  assert.equal(tree[general].attributes.get('aria-selected'), 'true');
  const path = [];
  for (let at = general, level = 4; at >= 0; at--) {
    if (Number(tree[at].attributes.get('aria-level')) === level) { path.unshift(tree[at].textContent); level--; }
  }
  assert.deepEqual(path, ['Editor', 'Code Style', 'SQL', 'General']);
  assert.equal(tree[general].attributes.get('aria-label'), 'Editor > Code Style > SQL > General');
  assert.equal(tree.some(row => row.textContent === 'SQL Formatting'), false, 'the Rocketbrain-only Database page is gone');
  // Scheme, its actions and Set from… have no Rocketbrain behavior.
  const scheme = view.label('Scheme:');
  assert.equal(scheme.disabled, true);
  assert.deepEqual(scheme.children.slice(0, 2).map(child => child.textContent), ['Default', 'IDE']);
  assert.equal(classes(scheme.children[0]).includes('rb-sql-scheme-modified'), false);
  assert.equal(view.label('Show Scheme Actions').disabled, true);
  assert.equal(view.button('Set from…').disabled, true);
  assert.equal(view.one('rb-sql-indents-warning').children[1].textContent, 'Indents found in the file can take the place of these');
  assert.notEqual(view.button('Disable').disabled, true);
  const disableFormatting = view.one('rb-sql-disable-formatting').children[0];
  assert.deepEqual([Boolean(disableFormatting.checked), disableFormatting.disabled], [false, true]);
  assert.deepEqual([view.label('Preview dialect:').disabled, view.label('Preview dialect:').children[0].textContent], [true, 'SQL2016']);
  assert.deepEqual(view.byClass('rb-sql-tab').map(element => element.textContent),
    ['Case', 'Queries', 'DDL', 'Code', 'Expressions', 'Tabs and Indents', 'Wrapping', 'Code Generation']);
  assert.equal(view.tab('Case').attributes.get('aria-selected'), 'true');
  assert.equal(view.label('Show Hidden Tabs').title, 'Show Hidden Tabs');
  assert.deepEqual(view.rows(), ['Word Case -', '  Keywords = <preserve>', '  Identifiers = Do not change',
    '  Built-in types = Do not change', '  Custom types = As identifiers', '  Aliases = Do not change',
    '  Built-in functions = As keywords', '  Quoted identifiers = Do not change', '  Use original case = [ ]',
    'Quotation -', '  Identifier quotation = Do not change', '  Quotation character = Auto']);
  const keywords = view.label('Keywords');
  assert.deepEqual(keywords.children.map(option => [option.textContent, option.value, option.disabled]),
    [['Do not change', 'preserve', false], ['To lower', 'lower', false], ['To upper', 'upper', false], ['To title', '', true]]);
  assert.equal(view.label('Use original case').disabled, true);
  assert.equal(view.byClass('rb-sql-option-value').every(value => value.attributes.get('aria-disabled') === 'true'), true);
  assert.match(view.byClass('rb-sql-option-value').find(value => value.textContent === 'Auto').title, /`Grave Accents` only$/);
  assert.match(view.preview(), /^CREATE·TABLE·customer_order\n\(\n/);
  assert.match(view.preview(), /\nselect·o\.customer/);
});

test('Keywords stages its choice, changes the preview and the scheme mark, and is written by Apply or reverted', async () => {
  const view = await open();
  const keywords = view.label('Keywords');
  keywords.value = 'upper'; keywords.listeners.get('change')();
  assert.match(view.preview(), /\nSELECT·o\.customer,·count\(\*\)·AS·orders/);
  assert.match(view.preview(), /\nGROUP·BY·o\.customer/);
  assert.equal(classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified'), true);
  assert.ok(view.one('rb-settings-heading').children.some(child => classes(child).includes('rb-settings-revert-link')));
  assert.equal(view.byClass('rb-settings-page').find(row => row.textContent === 'General' &&
    row.attributes.get('aria-level') === '4').classList.contains('rb-settings-page-modified'), true, 'the tree marks the page');
  assert.deepEqual(view.writes, [], 'nothing is written before Apply');
  view.one('rb-settings-revert-link').click();
  assert.equal(view.label('Keywords').value, 'preserve');
  assert.match(view.preview(), /\nselect·o\.customer/);
  view.label('Keywords').value = 'lower'; view.label('Keywords').listeners.get('change')();
  assert.match(view.preview(), /^create·table·customer_order/);
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [[keywordKey, 'lower', 2]]);
});

test('Disable under the Indents Detection warning turns detection off at once, as in the original', async () => {
  const view = await open();
  view.button('Disable').click();
  await view.flush(); await view.flush();
  assert.deepEqual(view.writes, [['editor.detectIndentation', false, 2]]);
  assert.equal(view.one('rb-sql-indents-warning'), undefined);
  assert.equal(classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified'), true);
  assert.equal(view.button('Apply').disabled, true, 'nothing is left to apply');
});

test('the tabs show their own tables and forms, and Settings reopens on the last tab', async () => {
  const storage = new Map();
  let view = await open({ storage });
  view.tab('DDL').click();
  assert.equal(view.tab('DDL').attributes.get('aria-selected'), 'true');
  assert.equal(view.active(), view.tab('DDL'));
  assert.deepEqual(view.rows().filter(row => !row.startsWith('  ')),
    ['CREATE TABLE -', 'ALTER TABLE -', 'CREATE or ALTER TABLE -', 'CONSTRAINT -', 'CREATE SCHEMA -', 'Views -', 'Postfix options -']);
  assert.equal(view.rows().length, 34);
  for (const [name, groups, total] of [['Queries', 9, 70], ['Code', 7, 38], ['Expressions', 4, 23], ['Wrapping', 1, 3]]) {
    view.tab(name).click();
    assert.equal(view.rows().filter(row => !row.startsWith('  ')).length, groups, name);
    assert.equal(view.rows().length, total, name);
    assert.ok(view.one('rb-sql-preview'), `${name} has a preview`);
  }
  view.tab('Tabs and Indents').click();
  assert.equal(view.one('rb-sql-options'), undefined);
  assert.deepEqual(view.byClass('rb-sql-form-input').map(input => [input.attributes.get('aria-label'), input.value, input.disabled]),
    [['Tab size', '4', true], ['Indent', '4', true], ['Continuation indent', '8', true]]);
  assert.deepEqual(view.byClass('rb-sql-form-check').map(row => row.children[1].textContent),
    ['Use tab character', 'Smart tabs', 'Keep indents on empty lines']);
  assert.ok(view.one('rb-sql-preview'));
  view.tab('Code Generation').click();
  assert.deepEqual(view.byClass('rb-sql-form-input').map(input => [input.attributes.get('aria-label'), input.value]),
    [['Primary key', '{table}_pk'], ['Foreign key', '{table}_{ref_table}_{ref_columns}_fk'],
      ['Index', '{table}_{columns}_{unique?u:}index']]);
  assert.equal(view.one('rb-sql-preview'), undefined, 'Code Generation has no preview');
  view.tab('Expressions').click();
  view.button('Cancel').click();
  view = await open({ storage });
  assert.equal(view.tab('Expressions').attributes.get('aria-selected'), 'true');
});

test('the option table moves with the arrows, and Left and Right fold and unfold a group', async () => {
  const view = await open();
  view.byClass('rb-sql-option-row')[0].click();
  assert.equal(view.rows()[0], 'Word Case - <');
  assert.equal(view.key('ArrowDown').defaultPrevented, true);
  assert.equal(view.rows()[1], '  Keywords = <preserve> <');
  view.key('ArrowLeft');
  assert.equal(view.rows()[0], 'Word Case - <', 'Left on a row goes to its group');
  view.key('ArrowLeft');
  assert.deepEqual(view.rows(), ['Word Case + <', 'Quotation -', '  Identifier quotation = Do not change',
    '  Quotation character = Auto']);
  view.key('ArrowRight');
  assert.equal(view.rows().length, 12);
  view.key('ArrowRight');
  assert.equal(view.rows()[1], '  Keywords = <preserve> <', 'Right on an open group goes to its first row');
  view.key('End');
  assert.equal(view.rows()[11], '  Quotation character = Auto <');
  assert.equal(view.active(), view.byClass('rb-sql-option-row')[11]);
  assert.equal(view.key('a').defaultPrevented, false);
});

test('a click on the Keywords list keeps the list open and marks its row', async () => {
  // Installed 0.242.0: the click selected the row and drew the table again, which closed the list it had opened.
  const view = await open();
  const keywords = view.label('Keywords');
  const row = keywords.parentElement;
  row.listeners.get('click')({ target: keywords });
  assert.ok(view.label('Keywords') === keywords, 'the table is not drawn again');
  assert.equal(row.attributes.get('aria-selected'), 'true');
  assert.equal(row.classList.contains('rb-sql-option-selected'), true);
  assert.equal(row.tabIndex, 0);
  const group = view.byClass('rb-sql-option-row')[0];
  assert.equal(group.attributes.get('aria-selected'), 'false');
  assert.equal(group.tabIndex, -1);
  const identifiers = view.byClass('rb-sql-option-row')[2];
  identifiers.listeners.get('click')({ target: identifiers.children[0] });
  assert.equal(view.rows()[2], '  Identifiers = Do not change <', 'a click on another part of a row still selects it');
  assert.ok(view.active() === view.byClass('rb-sql-option-row')[2]);
});

test('opening Settings at the keyword case setting shows the Case tab and focuses Keywords', async () => {
  const storage = new Map([['rocketbrain.workbench.settings.sqlCodeStyleTab.v1', 'DDL']]);
  const view = await open({ storage, options: { settingKey: keywordKey } });
  assert.equal(view.tab('Case').attributes.get('aria-selected'), 'true');
  assert.equal(view.active(), view.label('Keywords'));
  assert.equal(view.rows()[1], '  Keywords = <preserve> <');
});
