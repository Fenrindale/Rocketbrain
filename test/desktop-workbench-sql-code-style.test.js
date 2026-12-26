'use strict';

// Editor > Code Style > SQL > General as recorded in DataGrip 2026.3: orig-dg/settings-sql-general-case-0242.png and the other
// tab shots, the option tables (sql-general-*-0242-table.json) with their choices (-choices.json), the Show Hidden Tabs popup
// (settings-sql-hidden-tabs-popup-0242.png), folding a group with Left and Right (settings-sql-case-collapsed-0242.png), and
// the Indents Detection Disable link, which turned detection off without Apply (settings-sql-indents-disable-0242.png,
// settings-code-style-after-disable-0242.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { previewOf } = require('../src/db/sql-code-style-preview');
const { DEFAULTS, PAGE, WITHOUT_EFFECT } = require('../src/db/sql-layout/options');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const styleKey = 'rocketbrain.sql.codeStyle';
// The window makes its objects in a realm of its own.
const plain = value => JSON.parse(JSON.stringify(value));
const open = async ({ values = new Map(), storage = new Map(), options = { page: 'sql-code-style' }, answers = true, commands = {} } = {}) => {
  const writes = [];
  const defaults = new Map([[styleKey, {}], ['editor.detectIndentation', true], ['editor.insertSpaces', true], ['editor.tabSize', 4], ['editor.indentSize', 'tabSize']]);
  const keyOf = (key, overrides) => overrides?.overrideIdentifier ? `[${overrides.overrideIdentifier}]${key}` : key;
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: (key, overrides) => ({ defaultValue: defaults.get(key), userValue: values.get(key), user: { value: values.get(key), override: overrides ? values.get(keyOf(key, overrides)) : undefined } }),
    getValue: key => values.has(key) ? values.get(key) : defaults.get(key),
    async updateValue(key, value, ...rest) { const target = rest.at(-1), name = keyOf(key, rest.length > 1 ? rest[0] : undefined); writes.push(plain([name, value, target])); values.set(name, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService, profileStorage: storage });
  // The extension answers for the preview. With answers: false it isn't there.
  const asked = [], execute = workbench.commands.executeCommand.bind(workbench.commands);
  workbench.commands.executeCommand = async (id, ...args) => { if (commands[id]) return commands[id](...args); if (id !== `${styleKey}.preview`) return execute(id, ...args); asked.push(plain(args[0])); return answers ? previewOf(args[0]) : undefined; };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  await new Promise(resolve => setImmediate(resolve));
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
      : `  ${name} = ${value.tag === 'input' ? value.checked ? '[x]' : '[ ]' : value.tag === 'select' ? `<${value.children.find(option => option.value === value.value)?.textContent}>` : value.textContent}`;
    return `${shown}${row.attributes.get('aria-selected') === 'true' ? ' <' : ''}`;
  });
  const key = name => { const event = { key: name, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {} }; table().listeners.get('keydown')(event); return event; };
  // The fake DOM keeps textContent per element, so a line is the text of its parts.
  const preview = () => one('rb-sql-preview').children.map(line => line.children.length
    ? line.children.map(part => part.textContent).join('') : line.textContent.trim()).join('\n');
  const active = () => workbench.root.ownerDocument.activeElement;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const change = async (control, value) => { if (control.type === 'checkbox') control.checked = value; else control.value = value; (control.listeners.get('change') ?? control.listeners.get('input'))({ target: control }); await flush(); };
  return { workbench, writes, values, storage, all, byClass, one, label, button, tab, rows, key, preview, active, flush, dialog, asked, change };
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
  // Scheme and Set from… have no Rocketbrain behavior.
  const scheme = view.label('Scheme:');
  assert.equal(scheme.disabled, true);
  assert.deepEqual(scheme.children.slice(0, 2).map(child => child.textContent), ['Default', 'IDE']);
  assert.equal(classes(scheme.children[0]).includes('rb-sql-scheme-modified'), false);
  assert.equal(view.label('Show Scheme Actions').disabled, false);
  assert.equal(view.button('Set from…').disabled, true);
  assert.equal(view.one('rb-sql-indents-warning').children[1].textContent, 'Indents found in the file can take the place of these');
  assert.notEqual(view.button('Disable').disabled, true);
  const disableFormatting = view.one('rb-sql-disable-formatting').children[0];
  assert.deepEqual([Boolean(disableFormatting.checked), Boolean(disableFormatting.disabled)], [false, false]);
  assert.deepEqual([view.label('Preview dialect:').disabled, view.label('Preview dialect:').value], [undefined, 'SQL2016']);
  assert.deepEqual(view.byClass('rb-sql-tab').map(element => element.textContent),
    ['Case', 'Queries', 'DDL', 'Code', 'Expressions', 'Tabs and Indents', 'Wrapping', 'Code Generation']);
  assert.equal(view.tab('Case').attributes.get('aria-selected'), 'true');
  assert.equal(view.label('Show Hidden Tabs').title, 'Show Hidden Tabs');
  assert.deepEqual(view.rows(), ['Word Case -', '  Keywords = <Do not change>', '  Identifiers = <Do not change>',
    '  Built-in types = <Do not change>', '  Custom types = <As identifiers>', '  Aliases = Do not change',
    '  Built-in functions = <As keywords>', '  Quoted identifiers = <Do not change>', '  Use original case = [ ]',
    'Quotation -', '  Identifier quotation = <Do not change>', '  Quotation character = <Auto>']);
  const keywords = view.label('Keywords');
  assert.deepEqual(keywords.children.map(option => [option.textContent, option.value]), [['Do not change', '0'], ['To lower', '1'], ['To upper', '2'], ['To title', '5']]);
  assert.equal(view.label('Use original case').disabled, true);
  assert.equal(view.byClass('rb-sql-option-value').every(value => value.attributes.get('aria-disabled') === 'true'), true);
  assert.deepEqual(view.byClass('rb-sql-option-value').map(value => value.title), ['Do not change, As identifiers, To lower, To upper, To title']);
  assert.match(view.label('Quotation character').children.at(-1).textContent, /`Grave Accents` only$/);
  assert.match(view.preview(), /^Create·Table·Customer_Order\n\(\n/);
  assert.match(view.preview(), /\nSelect·O\.Id/);
  assert.deepEqual(view.asked, [{ tab: 'Case', dialect: 'SQL2016', style: {}, indent: { size: 4, tabSize: 4, useTabs: false } }]);
});

test('Keywords stages its choice, changes the preview and the scheme mark, and is written by Apply or reverted', async () => {
  const view = await open(), choose = value => view.change(view.label('Keywords'), value);
  await choose('2');
  assert.match(view.preview(), /\nSELECT·O\.Id,·Upper\(O\.Name\)·AS·Label/);
  assert.match(view.preview(), /\nGROUP·BY·O\.Id/);
  assert.equal(classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified'), true);
  assert.ok(view.one('rb-settings-heading').children.some(child => classes(child).includes('rb-settings-revert-link')));
  assert.equal(view.byClass('rb-settings-page').find(row => row.textContent === 'General' &&
    row.attributes.get('aria-level') === '4').classList.contains('rb-settings-page-modified'), true, 'the tree marks the page');
  assert.deepEqual(view.writes, [], 'nothing is written before Apply');
  view.one('rb-settings-revert-link').click(); await view.flush();
  assert.equal(view.label('Keywords').value, '0');
  assert.match(view.preview(), /\nSelect·O\.Id/);
  await choose('1');
  assert.match(view.preview(), /^create·table·Customer_Order/);
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [[styleKey, { KEYWORD_CASE: 1 }, 2]]);
});

test('Show Scheme Actions restores the defaults and imports the SQL part of a code style file, both written by Apply', async () => {
  const cancelled = [], found = { token: 'one', entries: [
    { key: 'files.eol', value: '\n' }, { key: styleKey, value: { KEYWORD_CASE: 2, QUERY_EL_COMMA: 1 } },
    ...['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc', 'java'].map(name => ({ key: `[${name}]`, value: { 'editor.indentSize': 2, 'editor.wordWrap': 'on' } }))] };
  let answer = async () => found;
  const command = 'rocketbrain.desktop.jetbrainsCodeStyle';
  const view = await open({ values: new Map([[styleKey, { KEYWORD_CASE: 1 }], ['[sql]editor.tabSize', 8]]),
    commands: { [`${command}.chooseAndPreview`]: () => answer(), [`${command}.cancel`]: async token => { cancelled.push(token); } } });
  const items = () => view.all().filter(element => element.attributes?.get('role') === 'menuitem'), gear = () => view.label('Show Scheme Actions');
  const run = async name => { gear().click(); items().find(item => item.textContent === name).click(); await view.flush(); await view.flush(); };
  gear().click();
  assert.deepEqual(items().map(item => [item.textContent, item.disabled]), [['Duplicate…', true], ['Restore Defaults', false], ['Export', true], ['Import Scheme', false]]);
  assert.equal(view.active(), items()[1]);
  view.one('rb-cs-menu').listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual([items().length, view.active()], [0, gear()]);
  await run('Import Scheme');
  assert.deepEqual([view.label('Keywords').value, cancelled, view.writes], ['2', ['one'], []]);
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes.find(([key]) => key === styleKey), [styleKey, { KEYWORD_CASE: 2, QUERY_EL_COMMA: 1 }, 2]);
  assert.deepEqual(view.writes.filter(([key]) => key !== styleKey).map(([key, value]) => [key, value]).sort(),
    ['duckdb-sql', 'rocketbrain-jdbc', 'rocketbrain-sqlite', 'sql'].map(name => [`[${name}]editor.indentSize`, 2]));
  view.writes.length = 0;
  await run('Restore Defaults');
  assert.equal(view.label('Keywords').value, '0');
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes.find(([key]) => key === styleKey).slice(0, 2), [styleKey, {}]);
  assert.deepEqual(view.writes.filter(([key]) => key.startsWith('[sql]')).map(([key, value]) => [key, value]).sort(), [['[sql]editor.indentSize', 'tabSize'], ['[sql]editor.tabSize', 4]]);
  assert.deepEqual(['rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'].map(name => view.values.get(`[${name}]editor.indentSize`)), ['tabSize', 'tabSize', 'tabSize']);
  assert.equal(classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified'), false, 'the scheme is the usual one again');
  // A file without SQL changes nothing and says so; the words of a failure are shown.
  view.writes.length = 0; answer = async () => ({ token: 'two', entries: [{ key: 'files.eol', value: '\n' }] });
  await run('Import Scheme');
  const note = () => view.byClass('rb-sql-indents-warning').find(element => element.attributes.get('role') === 'status').children[1].textContent;
  assert.match(note(), /^The file has no code style of SQL/);
  answer = async () => { throw Error('The code style must be a regular file up to 1 MiB.'); };
  await run('Import Scheme');
  assert.match(note(), /regular file up to 1 MiB/);
  assert.equal(view.button('Apply').disabled, true);
  view.tab('Queries').click(); assert.equal(view.byClass('rb-sql-indents-warning').some(element => element.attributes.get('role') === 'status'), false, 'the note belongs to where it was asked');
});

test('Show Scheme Actions closes with a press elsewhere, which still does what it does there', async () => {
  const view = await open(), items = () => view.all().filter(element => element.attributes?.get('role') === 'menuitem'), gear = () => view.label('Show Scheme Actions'), press = target => view.workbench.documentListeners.get('pointerdown')?.({ target });
  gear().click(); press(items()[1]); assert.equal(items().length, 4, 'not in the menu itself'); assert.equal(gear().attributes.get('aria-expanded'), 'true');
  const row = view.byClass('rb-sql-option-row')[1]; press(row); assert.deepEqual([items().length, gear().attributes.get('aria-expanded'), view.workbench.documentListeners.has('pointerdown')], [0, 'false', false]);
  assert.ok(view.byClass('rb-sql-option-row').includes(row), 'the row is still there for the click'); gear().click(); gear().click(); assert.deepEqual([items().length, view.active()], [0, gear()]);
});

test('Restore Defaults also takes back the indents that only one of the languages of SQL has', async () => {
  const view = await open({ values: new Map([['[rocketbrain-sqlite]editor.tabSize', 2], ['[rocketbrain-sqlite]editor.insertSpaces', false]]) }), isMarked = () => classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified');
  assert.equal(isMarked(), true); view.label('Show Scheme Actions').click(); view.all().find(element => element.attributes?.get('role') === 'menuitem' && element.textContent === 'Restore Defaults').click(); await view.flush(); assert.equal(isMarked(), false);
  view.button('Apply').click(); await view.flush(); await view.flush(); assert.deepEqual(view.writes, [['[rocketbrain-sqlite]editor.tabSize', 4, 2], ['[rocketbrain-sqlite]editor.insertSpaces', true, 2]]);
});

test('every caption of the page is found by the search of Settings', async () => {
  const view = await open({ options: {} }), box = view.label('Search settings');
  for (const word of ['Preview dialect', 'Continuation indent', 'Smart tabs', 'Keep indents on empty lines', 'Tab size', 'Disable formatting', 'Align ASC/DESC']) {
    box.value = word; box.listeners.get('input')({ target: box }); await view.flush(); assert.ok(view.byClass('rb-settings-page').some(row => row.attributes.get('aria-label') === 'Editor > Code Style > SQL > General'), word);
  }
});

test('a Tab size that is set back leaves nothing to apply', async () => {
  const view = await open(); view.tab('Tabs and Indents').click(); await view.flush(); await view.change(view.label('Tab size'), '8'); assert.deepEqual([view.label('Indent').value, view.button('Apply').disabled], ['4', false]);
  await view.change(view.label('Tab size'), '4'); assert.deepEqual([view.label('Indent').value, view.button('Apply').disabled], ['4', true]);
});

test('the rows are those of the formatter, and each row that does something can be changed', async () => {
  const view = await open(), staged = {};
  assert.deepEqual(view.byClass('rb-sql-tab').map(element => element.textContent).filter(name => PAGE[name]), Object.keys(PAGE));
  for (const [name, groups] of Object.entries(PAGE)) {
    view.tab(name).click(); await view.flush();
    assert.deepEqual(view.rows().map(row => row.replace(/^( *.*?) (?:= .*|-)$/, '$1')), groups.flatMap(([group, rows]) => [group, ...rows.map(([label]) => `  ${label}`)]), name);
    const rows = view.byClass('rb-sql-option-row').filter(row => !classes(row).includes('rb-sql-option-group')).map(row => row.children.at(-1));
    for (const [at, [label, field, usual, choices]] of groups.flatMap(([, rows]) => rows).entries()) {
      const control = rows[at];
      if (WITHOUT_EFFECT.has(field)) { assert.equal(control.disabled ?? control.attributes.get('aria-disabled') === 'true', true, `${label} is grey`); continue; }
      assert.notEqual(control.disabled, true, label);
      if (!choices) { assert.equal(control.checked, usual, label); staged[field] = !usual; await view.change(control, !usual); continue; }
      assert.deepEqual([control.value, control.children.map(option => [option.textContent, Number(option.value)])], [String(usual), choices], label);
      const other = choices.find(([, value]) => value !== usual)[1]; staged[field] = other; await view.change(control, String(other));
    }
  }
  assert.deepEqual(view.asked.at(-1).style, staged);
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes, [[styleKey, staged, 2]]);
  for (const field of Object.keys(staged)) assert.equal(typeof DEFAULTS[field], typeof staged[field], field);
});

test('a row that is set back leaves nothing to apply, and a saved style shows in its rows', async () => {
  const values = new Map([[styleKey, { QUERY_ALIGN_ELEMENTS: false, KEYWORD_CASE: 2, QUERY_EL_COMMA: 77 }]]), view = await open({ values });
  assert.equal(view.rows()[1], '  Keywords = <To upper>');
  await view.change(view.label('Keywords'), '1'); assert.equal(view.button('Apply').disabled, false);
  await view.change(view.label('Keywords'), '2'); assert.equal(view.button('Apply').disabled, true);
  view.tab('Queries').click(); await view.flush();
  assert.equal(view.label('Align section elements').checked, false);
  const elements = value => view.change(view.label('Align section elements'), value);
  await elements(true); await elements(false); assert.equal(view.button('Apply').disabled, true); await elements(true); view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes, [[styleKey, { KEYWORD_CASE: 2, QUERY_EL_COMMA: 77 }, 2]], 'only what differs is written, and what is not known stays');
  assert.match(view.rows().join('\n'), /Place comma = <Auto>/, 'a value that is no choice shows the usual one');
});

test('Preview dialect, Disable formatting and the tab decide what the preview shows, and only the last answer counts', async () => {
  const view = await open();
  view.tab('Code').click(); await view.flush();
  assert.match(view.preview(), /^create·procedure·tidy\(in·most·int/);
  await view.change(view.label('Preview dialect:'), 'Oracle');
  assert.match(view.preview(), /^create·or·replace·procedure·tidy\(most·in·number/);
  assert.deepEqual(view.writes, []); assert.equal(view.button('Apply').disabled, true, 'the dialect of the preview is no setting');
  await view.change(view.one('rb-sql-disable-formatting').children[0], true);
  assert.match(view.preview(), /as·found·number·:=·0;\nlong_name/, 'the sample as it is written');
  // Two changes in a row: the first answer comes last.
  const waiting = [], page = view.workbench.commands, answer = page.executeCommand;
  page.executeCommand = (id, request) => id === `${styleKey}.preview` ? new Promise(resolve => { waiting.push([resolve, request]); }) : answer(id, request);
  view.tab('Wrapping').click(); await view.change(view.label('Preview dialect:'), 'MySQL');
  assert.equal(waiting.length, 2);
  for (const [resolve, request] of waiting.reverse()) { resolve({ text: `${request.tab} ${request.dialect}`, words: [] }); await view.flush(); }
  assert.equal(view.preview(), 'Wrapping·MySQL');
});

test('without the extension the preview shows a sample of its own', async () => {
  const view = await open({ answers: false });
  assert.match(view.preview(), /^create·table·customer_order\n\(\n/);
  await view.change(view.label('Keywords'), '2');
  assert.match(view.preview(), /\nSELECT·o\.customer,·count\(\*\)·AS·orders/);
});

test('Tabs and Indents writes the indents of the languages of SQL', async () => {
  const view = await open({ values: new Map([['[sql]editor.tabSize', 2]]) });
  view.tab('Tabs and Indents').click(); await view.flush();
  assert.deepEqual([view.label('Tab size').value, view.label('Indent').value], ['2', '2'], 'Indent follows Tab size until it has a value');
  assert.match(view.preview(), /\n··id····int,/);
  await view.change(view.label('Indent'), '3');
  assert.match(view.preview(), /\n···id····int,/);
  await view.change(view.label('Indent'), 'x'); assert.equal(view.label('Indent').attributes.get('aria-invalid'), 'true');
  await view.change(view.label('Tab size'), '3');
  await view.change(view.byClass('rb-sql-form-check')[0].children[0], true);
  assert.match(view.preview(), /\n→  id····int,/);
  assert.equal(classes(view.label('Scheme:').children[0]).includes('rb-sql-scheme-modified'), true);
  view.button('Apply').click(); await view.flush(); await view.flush();
  const languages = ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'];
  assert.deepEqual(view.writes.map(([key, value]) => `${key} ${value}`).sort(), languages.flatMap(language => [`[${language}]editor.insertSpaces false`, `[${language}]editor.tabSize 3`]).sort());
  assert.match(view.preview(), /\n→  id····int,/, 'it stays as it was applied');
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
    [['Tab size', '4', false], ['Indent', '4', false], ['Continuation indent', '8', true]]);
  assert.deepEqual(view.byClass('rb-sql-form-check').map(row => row.children[1].textContent),
    ['Use tab character', 'Smart tabs', 'Keep indents on empty lines']);
  assert.deepEqual(view.byClass('rb-sql-form-check').map(row => Boolean(row.children[0].disabled)), [false, true, true]);
  assert.ok(view.one('rb-sql-preview'));
  view.tab('Code Generation').click();
  assert.deepEqual(view.byClass('rb-sql-form-input').map(input => [input.attributes.get('aria-label'), input.value]),
    [['Primary key', '{table}_pk'], ['Foreign key', '{table}_{ref_table}_{ref_columns}_fk'],
      ['Index', '{table}_{columns}_{unique?u:}index']]);
  assert.equal(view.one('rb-sql-preview'), undefined, 'Code Generation has no preview');
  await view.change(view.label('Index'), 'ix_{table}_{columns}'); await view.change(view.label('Primary key'), '');
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes, [[styleKey, { INDEX_NAME_TEMPLATE: 'ix_{table}_{columns}' }, 2]]);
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
  assert.equal(view.rows()[1], '  Keywords = <Do not change> <');
  view.key('ArrowLeft');
  assert.equal(view.rows()[0], 'Word Case - <', 'Left on a row goes to its group');
  view.key('ArrowLeft');
  assert.deepEqual(view.rows(), ['Word Case + <', 'Quotation -', '  Identifier quotation = <Do not change>',
    '  Quotation character = <Auto>']);
  view.key('ArrowRight');
  assert.equal(view.rows().length, 12);
  view.key('ArrowRight');
  assert.equal(view.rows()[1], '  Keywords = <Do not change> <', 'Right on an open group goes to its first row');
  view.key('End');
  assert.equal(view.rows()[11], '  Quotation character = <Auto> <');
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
  assert.equal(view.rows()[2], '  Identifiers = <Do not change> <', 'a click on another part of a row still selects it');
  assert.ok(view.active() === view.byClass('rb-sql-option-row')[2]);
});

test('opening Settings at the setting of the style shows the Case tab and focuses Keywords', async () => {
  const storage = new Map([['rocketbrain.workbench.settings.sqlCodeStyleTab.v1', 'DDL']]);
  const view = await open({ storage, options: { settingKey: styleKey } });
  assert.equal(view.tab('Case').attributes.get('aria-selected'), 'true');
  assert.equal(view.active(), view.label('Keywords'));
  assert.equal(view.rows()[1], '  Keywords = <Do not change> <');
});

test('each row of the page changes something in the preview, some only beside another row', () => {
  // The row that has to be set too. A space before the parenthesis of a tuple shows only in MERGE … KEY of H2, for which there is no sample.
  const beside = { QUOTE_TYPE: { QUOTE_IDENTIFIER: 2 }, SELECT_ASTERISK_REGULAR: { SELECT_EL_LINE: 101 }, TABLE_ALTER_ITEM_INDENT: { TABLE_ALTER_ITEM_WRAP: 1 }, IMP_DECLARE_ALIGN_DEFAULT: { IMP_DECLARE_ALIGN_EQ: false }, EXPR_CASE_ELSE_ALIGN_THEN: { EXPR_CASE_THEN_ALIGN: true },
    INSERT_MATRIX_INCLUDING_HEADER: { INSERT_MATRIX_ALIGN: true }, INSERT_MATRIX_MODE: { INSERT_MATRIX_ALIGN: true }, INSERT_MATRIX_MIN_WIDENING_THRESHOLD: { INSERT_MATRIX_ALIGN: true }, INSERT_MATRIX_BREAK_THRESHOLD: { INSERT_MATRIX_ALIGN: true } };
  const silent = [];
  for (const [tab, groups] of Object.entries(PAGE)) {
    const texts = new Map(), text = (dialect, style) => { const key = dialect + JSON.stringify(style); if (!texts.has(key)) texts.set(key, previewOf({ tab, dialect, style }).text); return texts.get(key); };
    for (const [label, field, usual, choices] of groups.flatMap(([, rows]) => rows)) {
      const others = typeof usual === 'boolean' ? [!usual] : choices.map(([, value]) => value).filter(value => value !== usual);
      if (!WITHOUT_EFFECT.has(field) && !['SQL2016', 'MySQL', 'PostgreSQL', 'Oracle', 'Microsoft SQL Server'].some(dialect => others.some(value => text(dialect, { ...beside[field] }) !== text(dialect, { ...beside[field], [field]: value })))) silent.push(`${tab}: ${label}`);
    }
  }
  assert.deepEqual(silent, ['Expressions: Add space before `(`']);
});
