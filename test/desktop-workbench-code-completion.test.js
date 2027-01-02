'use strict';

// Editor > General > Code Completion with its Popup and Inline pages, as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-idea/settings-code-completion-0250.png, -popup-0250.json, -inline-0250.json; orig-dg/settings-code-completion-popup-0250.json
// with -popup-combos-0250.json, -inline-0250.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

// The settings of Rocketbrain behind the rows of Java and SQL (package.json, docs/desktop-04880-java-completion.md, docs/desktop-05010-sync-changes.md).
const own = Object.entries(require('../package.json').contributes.configuration.properties).filter(([key]) => /^rocketbrain\.(?:editor|sql)\.completion\./u.test(key) || ['rocketbrain.java.commandCompletion', 'rocketbrain.java.parameterInfoDelay', 'rocketbrain.sql.parameterInfoDelay'].includes(key)).map(([key, item]) => [key, item.default]);
// As the application sets it (desktop/extension-profile.cjs).
const quickSuggestions = applyDesktopExtensionProfile(require('../package.json')).contributes.configurationDefaults['editor.quickSuggestions'];
const defaults = new Map([...own, ['editor.quickSuggestions', quickSuggestions],
  ['editor.acceptSuggestionOnCommitCharacter', true], ['editor.parameterHints.enabled', true],
  ['javascript.suggest.includeAutomaticOptionalChainCompletions', true], ['javascript.suggest.classMemberSnippets.enabled', true]]);

const open = async (mode, page, values = new Map()) => {
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const classes = element => element.className?.split(' ') ?? [];
  const rows = () => all().filter(element => classes(element).includes('rb-settings-field'));
  const name = row => row.children.find(child => classes(child).includes('rb-settings-field-name'))?.textContent
    ?? row.children.find(child => child.className === 'rb-settings-link')?.textContent;
  const sections = () => all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  const change = (label, value) => {
    const target = control(label);
    if (typeof value === 'boolean') target.checked = value; else target.value = value;
    (target.listeners.get('change') ?? target.listeners.get('input'))();
  };
  const press = async text => {
    all().find(element => element.tag === 'button' && element.textContent === text).click();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { all, control, rows, name, sections, change, press, writes, values, workbench };
};

test('Code Completion is a group page in both originals, with Popup and Inline under it', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const popup = await open(mode, 'code-completion-popup');
    const tree = popup.all().filter(element => element.attributes?.get('role') === 'treeitem').map(element => element.textContent);
    const at = tree.indexOf('Code Completion');
    assert.ok(at > 0, mode);
    assert.deepEqual(tree.slice(at, at + 3), ['Code Completion', 'Popup', 'Inline'], mode);
    const { all, rows } = await open(mode, 'code-completion');
    assert.equal(rows().length, 0, mode);
    assert.equal(all().find(element => element.className === 'rb-settings-note').textContent,
      'Suggests code while you type, in a popup or inline in the editor');
  }
});

test('Popup has the rows of each original in their order, with the recorded values', async () => {
  const java = await open('intellij', 'code-completion-popup');
  assert.deepEqual(java.sections(), ['Command Completion', 'HTML', 'JavaScript', 'Parameter Info']);
  assert.deepEqual(java.rows().map(java.name), ['Match case:', 'Match case letters', 'Automatically insert single suggestions for:',
    'Basic Completion', 'Type-Matching Completion', 'Sort suggestions alphabetically', 'Show suggestions as you type',
    'Insert selected suggestion by pressing space, dot, or other context-dependent keys', 'Show the documentation popup in',
    'Documentation popup delay', 'Insert parentheses automatically when applicable', 'Configure classes excluded from completion',
    'Enable command completion', 'Show command completion as a separate group', 'Enable command completion for read-only files',
    'Enable auto-popup of tag name code completion when typing in HTML text', 'Only type-based completion',
    'Suggest items with optional chaining for nullable types', 'Expand method bodies in completion for overrides',
    'Completion of names', 'Suggest variable and parameter names', 'Suggest names for class fields',
    'Add type annotations for suggested parameter names', 'Show parameter name hints on completion',
    'Show the parameter info popup in', 'Parameter info popup delay', 'Show full method signatures']);
  const suffix = row => row.children.find(child => child.className === 'rb-settings-suffix')?.textContent;
  assert.deepEqual(['Basic Completion', 'Type-Matching Completion'].map(label => suffix(java.rows().find(row => java.name(row) === label))),
    ['Ctrl+Space', 'Ctrl+Shift+Space']);
  // Rows without Rocketbrain behavior keep the recorded value and are disabled.
  assert.deepEqual(['Match case:', 'Basic Completion', 'Sort suggestions alphabetically', 'Show the documentation popup in',
    'Enable command completion', 'Suggest names for class fields'].map(label => [java.control(label).checked, java.control(label).disabled]),
  [[true, false], [true, false], [false, false], [false, true], [true, false], [false, true]]);
  assert.deepEqual(['Show command completion as a separate group', 'Enable command completion for read-only files'].map(label => [java.control(label).checked, java.control(label).disabled]),
    [[true, true], [true, true]]);
  assert.deepEqual([java.control('Insert parentheses automatically when applicable').disabled, java.control('Type-Matching Completion').disabled], [false, true]);
  assert.deepEqual([java.control('Documentation popup delay').value, java.control('Parameter info popup delay').value], ['500', '1000']);
  assert.deepEqual(['Show suggestions as you type', 'Insert selected suggestion by pressing space, dot, or other context-dependent keys',
    'Show the parameter info popup in', 'Suggest items with optional chaining for nullable types',
    'Expand method bodies in completion for overrides'].map(label => [java.control(label).checked, java.control(label).disabled]),
  [[true, false], [true, false], [true, false], [true, false], [true, false]]);

  const database = await open('datagrip', 'code-completion-popup');
  assert.deepEqual(database.sections(), ['Sort Suggestions with ML', 'HTML', 'Parameter Info', 'SQL']);
  assert.deepEqual(database.rows().map(database.name), ['Match case:', 'Match case letters', 'Sort suggestions alphabetically',
    'Show suggestions as you type', 'Insert selected suggestion by pressing space, dot, or other context-dependent keys',
    'Show the documentation popup in', 'Documentation popup delay', 'Insert parentheses automatically when applicable',
    'Sort completion suggestions based on machine learning', 'SQL', 'Mark position changes in the completion popup',
    'Mark the most relevant item in the completion popup',
    'Enable auto-popup of tag name code completion when typing in HTML text',
    'Show the parameter info popup in', 'Parameter info popup delay', 'Show full method signatures', 'Suggest objects from:',
    'Qualify object with:', 'Database:', 'Schema:', 'Table/View:', 'Table/view alias:', 'Qualify object in:', 'Basic completion',
    'JOIN completion', 'Refactoring', 'Live templates', 'Drag-n-Drop', 'JOIN clauses:', 'Use aliases in completion for JOIN',
    'Invert order of operands in auto-generated ON clause', 'Suggest non-strict foreign keys based on the name matching',
    'Table aliases:', 'Automatically add aliases when completing table names',
    'Suggest alias names in completion after table names', undefined, 'Additional characters to accept completion:']);
  // orig-dg/settings-code-completion-popup-combos-0250.json: every list offers Always, On collisions and Never.
  assert.deepEqual(['Database:', 'Schema:', 'Table/View:', 'Table/view alias:', 'Basic completion', 'JOIN completion', 'Refactoring',
    'Live templates', 'Drag-n-Drop'].map(label => database.control(label).value),
  ['always', 'always', 'always', 'always', 'collisions', 'always', 'collisions', 'collisions', 'collisions']);
  assert.deepEqual([...database.control('Database:').children].map(option => option.textContent), ['Always', 'On collisions', 'Never']);
  assert.equal(database.control('Suggest objects from:').value, 'scope');
  // The table of aliases is drawn in test/desktop-alias-table.test.js.
  assert.deepEqual(database.all().filter(element => element.className?.includes('rb-csv-tool'))
    .map(button => [button.attributes.get('aria-label'), button.disabled]), [['Add alias', false], ['Remove alias', true]]);
  // The page has no Java rows and IntelliJ IDEA's page has no SQL rows.
  assert.equal(database.control('Basic Completion'), undefined); assert.deepEqual(['Match case:', 'Sort suggestions alphabetically', 'Insert parentheses automatically when applicable'].map(label => database.control(label).disabled), [true, false, false], 'Match case works in Java only');
  assert.equal(java.control('Database:'), undefined);
});

test('Java Parameter Info delay can be set to zero and follows the popup checkbox', async () => {
  const label = 'Parameter info popup delay', setting = 'rocketbrain.java.parameterInfoDelay';
  const { change, press, writes, values, control } = await open('intellij', 'code-completion-popup');
  assert.equal(control(label).disabled, false);
  change(label, '0');
  await press('Apply');
  assert.deepEqual(writes, [[setting, 0, 2]]);
  const saved = await open('intellij', 'code-completion-popup', values);
  assert.equal(saved.control(label).value, '0');
  saved.change('Show the parameter info popup in', false);
  assert.equal(saved.control(label).disabled, true);
  const sql = await open('datagrip', 'code-completion-popup'); assert.deepEqual([sql.control(label).value, sql.control(label).disabled], ['1000', false]); sql.change(label, '250'); await sql.press('Apply'); assert.deepEqual(sql.writes, [['rocketbrain.sql.parameterInfoDelay', 250, 2]]);
});

test('the Popup rows with Rocketbrain behavior write the editor settings, and checking Show suggestions again restores its default', async () => {
  const { change, press, writes, values } = await open('intellij', 'code-completion-popup');
  change('Show suggestions as you type', false);
  change('Insert selected suggestion by pressing space, dot, or other context-dependent keys', false);
  change('Show the parameter info popup in', false);
  change('Suggest items with optional chaining for nullable types', false);
  change('Expand method bodies in completion for overrides', false);
  change('Match case:', false); change('Basic Completion', false); change('Sort suggestions alphabetically', true);
  change('Enable command completion', false);
  await press('Apply');
  assert.deepEqual(writes.slice().sort(), [['editor.acceptSuggestionOnCommitCharacter', false, 2],
    ['editor.parameterHints.enabled', false, 2], ['editor.quickSuggestions', false, 2],
    ['javascript.suggest.classMemberSnippets.enabled', false, 2],
    ['javascript.suggest.includeAutomaticOptionalChainCompletions', false, 2],
    ['rocketbrain.editor.completion.insertSingle', false, 2], ['rocketbrain.editor.completion.matchCase', false, 2], ['rocketbrain.editor.completion.sortAlphabetically', true, 2], ['rocketbrain.java.commandCompletion', false, 2]]);
  writes.length = 0;
  change('Show suggestions as you type', true);
  await press('OK');
  // Code OSS suggests in code and not in comments or strings unless set otherwise; checking the row brings that back.
  assert.deepEqual(writes, [['editor.quickSuggestions', undefined, 2]]);
  assert.equal(values.has('editor.quickSuggestions'), false);
});

test('the rows of SQL write their settings, and those without behavior stay disabled', async () => {
  const { change, control, press, writes } = await open('datagrip', 'code-completion-popup');
  assert.deepEqual(['Match case:', 'Database:', 'Refactoring', 'Live templates', 'Drag-n-Drop'].map(label => control(label).disabled), [true, true, true, true, false]);
  change('Drag-n-Drop', 'always'); change('Additional characters to accept completion:', '%;');
  change('Suggest objects from:', 'all'); change('Basic completion', 'always'); change('Invert order of operands in auto-generated ON clause', true); change('Suggest alias names in completion after table names', false); await press('Apply');
  assert.deepEqual(writes.toSorted(), [['rocketbrain.sql.completion.acceptCharacters', '%;', 2], ['rocketbrain.sql.completion.basic', 'always', 2], ['rocketbrain.sql.completion.dragDrop', 'always', 2], ['rocketbrain.sql.completion.invertJoin', true, 2], ['rocketbrain.sql.completion.objectsFrom', 'all', 2], ['rocketbrain.sql.completion.suggestAliases', false, 2]]);
});

test('Inline has the rows of each original, all disabled because Rocketbrain has no language model for inline completion', async () => {
  const java = await open('intellij', 'code-completion-inline');
  assert.deepEqual(java.sections(), ['Next Edit Suggestions', 'Display Suggestions For', 'Behavior']);
  assert.deepEqual(java.rows().map(java.name), ['Enable inline completion using language models:', 'Language models',
    'Configure a custom model in', 'Enable next edit suggestions', 'Preview instantly', 'Chain suggestions', 'Kotlin', 'Java',
    'CSS-like', 'HTML', 'JavaScript / TypeScript', 'Enable multi-line suggestions', 'Synchronize inline and popup completion',
    'Download models:']);
  assert.deepEqual(java.all().filter(element => element.className === 'rb-settings-link').map(link => link.textContent),
    ['AI Assistant | Providers & API Keys']);
  assert.deepEqual(['Enable inline completion using language models:', 'Kotlin', 'Java', 'Enable multi-line suggestions',
    'Synchronize inline and popup completion'].map(label => [java.control(label).checked, java.control(label).disabled]),
  [[true, true], [true, true], [false, true], [true, true], [false, true]]);
  assert.deepEqual([java.control('Language models').value, java.control('Download models:').value], ['local', 'ask']);
  assert.deepEqual([...java.control('Download models:').children].map(option => option.textContent),
    ['Ask before downloading', 'Automatically', 'Manually']);

  const database = await open('datagrip', 'code-completion-inline');
  assert.deepEqual(database.rows().map(database.name), ['Enable inline completion using language models:', 'Language models',
    'Configure a custom model in', 'Enable next edit suggestions', 'Preview instantly', 'Chain suggestions',
    'Local inline completion covers only Python, JavaScript and TypeScript, and each of them needs a plugin that this edition does not include.', 'Enable multi-line suggestions',
    'Synchronize inline and popup completion', 'Download models:']);
});
