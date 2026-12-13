'use strict';

// Editor > Reader Mode, TextMate Bundles, Natural Languages and Spelling as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-{idea,dg}/settings-*-0278.png and .json). The rows keep the originals' first values and are disabled; the TextMate list shows the
// built-in extensions that bring TextMate grammars.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const extension = (id, folder, grammars, isBuiltin = true) => ({ identifier: { value: id }, isBuiltin,
  extensionLocation: { path: `/c:/Rocketbrain/resources/app/extensions/${folder}` }, contributes: grammars ? { grammars: [{}] } : {} });
const open = async (page, { mode = 'datagrip', extensions = [] } = {}) => {
  const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, extensions });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  return { all, of, heading: () => of('rb-settings-heading')[0].textContent,
    boxes: (type = 'checkbox') => of('rb-dbmisc-box').filter(label => label.children[0].type === type)
      .map(label => [label.children[1]?.textContent, label.children[0].checked, label.children[0].disabled]) };
};

test('Reader Mode keeps the originals\' first values, disabled, with Code vision hints only in IntelliJ IDEA', async () => {
  const idea = await open('reader-mode', { mode: 'intellij' });
  assert.equal(idea.heading(), 'Editor › Reader Mode');
  assert.deepEqual(idea.boxes().map(([text, checked]) => [text, checked]), [['Enable Reader mode', true], ['Rendered documentation comments', true],
    ['Error and warning highlighting, inspection widget', false], ['Font ligatures', false], ['Increased line height', false],
    ['Code vision hints for usages, inheritors, and related problems', false], ['Format code according to preferred style', true]]);
  assert.deepEqual(idea.boxes('radio'), [['Use active scheme: Default', true, true], ['Choose scheme:', false, true]]);
  assert.ok(idea.boxes().every(([, , disabled]) => disabled));
  const datagrip = await open('reader-mode');
  assert.ok(!datagrip.boxes().some(([text]) => text.startsWith('Code vision')));
  assert.ok(datagrip.all().filter(element => ['input', 'select'].includes(element.tag)).every(control =>
    control.disabled || control.attributes.get('aria-label') === 'Search settings'));
});

test('TextMate Bundles lists the built-in grammar extensions by folder, without Rocketbrain\'s own extension', async () => {
  const page = await open('textmate-bundles', { extensions: [extension('vscode.python', 'python', true), extension('vscode.bat', 'bat', true),
    extension('vscode.git', 'git', false), extension('rocketbrain-local.rocketbrain', 'rocketbrain', true),
    extension('someone.toml', 'someone.toml-1.0.0', true, false)] });
  assert.equal(page.heading(), 'Editor › TextMate Bundles');
  assert.deepEqual(page.of('rb-dbmisc-row').map(row => [row.children[0].children[1].textContent, row.children[1].textContent]),
    [['bat', 'Built-in'], ['python', 'Built-in']]);
  const checks = page.of('rb-dbmisc-row').map(row => row.children[0].children[0]);
  assert.deepEqual(checks.map(box => [box.checked, box.disabled, box.attributes.get('aria-label')]), [[true, true, 'bat'], [true, true, 'python']]);
  assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => [tool.title, tool.disabled]), [['Add', true], ['Remove', true]]);
});

test('Natural Languages and Spelling draw their lists and links as the originals do, all disabled', async () => {
  const languages = await open('natural-languages', { mode: 'intellij' });
  assert.equal(languages.heading(), 'Editor › Natural Languages');
  assert.deepEqual(languages.of('rb-dbmisc-row').map(row => row.children.map(cell => cell.textContent)), [['English (USA)']]);
  assert.ok(languages.of('rb-dbmisc-tools')[0].className.includes('rb-dbmisc-tools-below'));
  assert.deepEqual(languages.boxes().map(([text]) => text), ['Download language updates automatically',
    'Automatically fix simple issues as you type (e.g., convert hyphens to dashes)', 'Use Oxford Spelling for British English',
    'Enable AI agent specification analysis']);
  const spelling = await open('spelling');
  assert.equal(spelling.heading(), 'Editor › Natural Languages › Spelling');
  assert.deepEqual(spelling.of('rb-dbmisc-tool').map(tool => [tool.title, tool.className.split(' ').at(-1)]), [
    ['Add Custom Dictionaries', 'codicon-add'], ['Remove custom dictionaries', 'codicon-remove'], ['Edit Custom Dictionary', 'codicon-edit'],
    ['Add', 'codicon-add'], ['Remove', 'codicon-remove']]);
  assert.ok(spelling.of('rb-dbmisc-link').every(link => link.attributes.get('aria-disabled') === 'true'));
});

// Editor > Emmet, Copyright and Copyright > Formatting in IntelliJ IDEA and Editor > Duplicates in DataGrip (orig-idea/settings-emmet-0278,
// settings-copyright-0278, settings-copyright-formatting-0278; orig-dg/settings-duplicates-0278).
const openWith = async (page, mode, values, extensions = []) => {
  const writes = [];
  const configurationService = { keys: () => ({ default: Object.keys(values) }), getValue: key => values[key],
    inspect: key => ({ value: values[key], userValue: values[key], defaultValue: values[key] }), async updateValue(...args) { writes.push(args.slice(0, 2)); } };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, extensions });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const apply = async () => { all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await flush(); await flush(); };
  return { all, of, apply, writes };
};

test('Emmet\'s choice is emmet.triggerExpansionOnTab: Tab expands with Tab, Enter leaves it to the completion list', async () => {
  const page = await openWith('emmet', 'intellij', { 'emmet.triggerExpansionOnTab': true });
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Editor › Emmet');
  const select = page.all().find(element => element.tag === 'select' && element.attributes.get('aria-label') === 'Expand abbreviation with');
  assert.deepEqual(select.children.map(option => [option.textContent, Boolean(option.disabled)]),
    [['Space', true], ['Tab', false], ['Enter', false], ['Custom…', true]]);
  assert.deepEqual([select.value, select.disabled], ['Tab', false]);
  select.value = 'Enter'; select.listeners.get('change')();
  await page.apply();
  assert.deepEqual(page.writes, [['emmet.triggerExpansionOnTab', false]]);
  const off = await openWith('emmet', 'intellij', { 'emmet.triggerExpansionOnTab': false });
  assert.equal(off.all().find(element => element.tag === 'select' && element.attributes.get('aria-label') === 'Expand abbreviation with').value, 'Enter');
});

test('Copyright, Copyright > Formatting and Duplicates draw the originals\' first values, disabled', async () => {
  const copyright = await openWith('copyright', 'intellij', {});
  assert.equal(copyright.of('rb-settings-heading')[0].textContent, 'Editor › Copyright');
  assert.deepEqual(copyright.of('rb-dbmisc-column').map(column => column.textContent), ['Scope', 'Copyright']);
  assert.deepEqual(copyright.of('rb-dbmisc-tool').map(tool => [tool.title, tool.className.split(' ').at(-1), tool.disabled]),
    [['Add', 'codicon-add', true], ['Remove', 'codicon-remove', true], ['Up', 'codicon-arrow-up', true], ['Down', 'codicon-arrow-down', true]]);
  assert.deepEqual(copyright.of('rb-dbmisc-empty').map(empty => empty.textContent), ['Nothing to show']);
  const formatting = await openWith('copyright-formatting', 'intellij', {});
  assert.equal(formatting.of('rb-settings-heading')[0].textContent, 'Editor › Copyright › Formatting');
  assert.deepEqual(formatting.of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked]).filter(([, on]) => on).map(([text]) => text),
    ['Use block comment', 'Prefix each line', 'Before other comments', 'Add blank line after']);
  assert.ok(formatting.all().filter(element => ['input', 'select'].includes(element.tag) && element.attributes.get('aria-label') !== 'Search settings')
    .every(control => control.disabled));
  assert.equal(formatting.of('rb-dbmisc-code-line')[0].textContent, '/*');
  const duplicates = await openWith('duplicates', 'datagrip', {});
  assert.equal(duplicates.of('rb-settings-heading')[0].textContent, 'Editor › Duplicates');
  assert.equal(duplicates.of('rb-dbmisc-tools').length, 0, 'the language list has no tool row');
  assert.deepEqual(duplicates.of('rb-dbmisc-row').map(row => [row.children[0].children[1].textContent, row.className.includes('rb-dbmisc-selected')]),
    [['XML', true], ['HTML', false], ['XHTML', false]]);
});

// Editor > Natural Languages > Grammar and Style and Editor > Language Injections in both originals (orig-{idea,dg}/settings-grammar-style-0278,
// settings-grammar-style-{rules,exceptions}-0279, settings-grammar-style-scrolled-0280, settings-language-injections-0278).
test('Grammar and Style opens on Scope and its tabs show Rules and Exceptions, by click and by Left and Right', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const page = await openWith('grammar-style', mode, {});
    assert.equal(page.of('rb-settings-heading')[0].textContent, 'Editor › Natural Languages › Grammar and Style');
    const tabs = () => page.all().filter(element => element.attributes.get('role') === 'tab');
    assert.deepEqual(tabs().map(tab => [tab.textContent, tab.attributes.get('aria-selected')]), [['Scope', 'true'], ['Rules', 'false'], ['Exceptions', 'false']]);
    const names = () => page.of('rb-dbmisc-row').map(row => row.children[0].children.at(-1).textContent);
    assert.deepEqual(names(), mode === 'intellij'
      ? ['.ignore (IgnoreLang)', 'HTML', 'JSON', 'Java', 'JavaScript', 'Kotlin', 'Markdown', 'Plain text', 'Properties', 'TOML', 'XML', 'YAML']
      : ['.ignore (IgnoreLang)', 'HTML', 'JSON', 'Markdown', 'Plain text', 'SQL', 'XML', 'YAML']);
    assert.deepEqual(page.of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked]),
      [['String literals', false], ['Comments', true], ['Documentation', true], ['Commit messages', true]]);
    const controls = () => page.all().filter(element => ['input', 'select'].includes(element.tag) && element.attributes.get('aria-label') !== 'Search settings');
    assert.ok(controls().every(control => control.disabled));
    tabs()[1].click(); await flush();
    assert.equal(tabs()[1].attributes.get('aria-selected'), 'true');
    assert.equal(names().length, 15);
    assert.deepEqual(page.of('rb-dbmisc-check').filter(box => box.indeterminate).length, 10);
    assert.deepEqual(page.all().filter(element => element.tag === 'select').map(select => [select.attributes.get('aria-label'), select.children[0].textContent, select.disabled]),
      [['Domain:', 'Other', true], ['Language:', 'English (USA)', true]]);
    assert.ok(controls().every(control => control.disabled));
    page.of('rb-dbmisc-tabs')[0].listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {} }); await flush();
    assert.equal(tabs()[2].attributes.get('aria-selected'), 'true');
    assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => [tool.title, tool.disabled]), [['Remove', true]]);
    assert.equal(page.of('rb-dbmisc-empty')[0].textContent, 'No exceptions yet.\nAn exception comes from the quick fixes of a grammar warning.');
    page.of('rb-dbmisc-tabs')[0].listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {} }); await flush();
    assert.equal(tabs()[0].attributes.get('aria-selected'), 'true', 'Right from the last tab goes back to the first');
  }
});

test('Language Injections lists the built-in grammars that put one language inside another, read-only', async () => {
  const extensions = [
    { identifier: { value: 'vscode.markdown-basics' }, isBuiltin: true, contributes: { grammars: [{ scopeName: 'text.html.markdown', language: 'markdown' }] } },
    { identifier: { value: 'vscode.markdown-math' }, isBuiltin: true, contributes: { grammars: [
      { scopeName: 'markdown.math.block', injectTo: ['text.html.markdown'], embeddedLanguages: { 'meta.embedded.math.markdown': 'latex' } }] } },
    { identifier: { value: 'vscode.typescript-basics' }, isBuiltin: true, contributes: { grammars: [{ scopeName: 'source.ts', language: 'typescript' },
      { scopeName: 'documentation.injection.ts', injectTo: ['source.ts', 'source.tsx'] }] } },
    { identifier: { value: 'rocketbrain-local.rocketbrain' }, isBuiltin: true, contributes: { grammars: [{ scopeName: 'x.injected', injectTo: ['source.sql'] }] } },
    { identifier: { value: 'someone.extra' }, isBuiltin: false, contributes: { grammars: [{ scopeName: 'y.injected', injectTo: ['source.sql'] }] } },
  ];
  for (const mode of ['intellij', 'datagrip']) {
    const page = await openWith('language-injections', mode, {}, extensions);
    assert.equal(page.of('rb-settings-heading')[0].textContent, 'Editor › Language Injections');
    assert.deepEqual(page.of('rb-dbmisc-column').map(column => column.textContent ?? ''), ['', 'Name', 'Language', 'Scope']);
    assert.deepEqual(page.of('rb-dbmisc-row').map(row => row.children.map(cell => cell.textContent ?? '')),
      [['', 'markdown: markdown.math.block', 'latex', 'Built-in'], ['', 'typescript, source.tsx: documentation.injection.ts', '—', 'Built-in']]);
    assert.ok(page.of('rb-dbmisc-check').every(box => box.checked && box.disabled));
    assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => tool.title), ['Add', 'Remove', 'Edit', 'Duplicate', 'Enable Selected Injections',
      'Disable Selected Injections', 'Move to Project Scope', 'Import', 'Export']);
    assert.ok(page.of('rb-dbmisc-tool').every(tool => tool.disabled));
    assert.equal(page.of('rb-dbmisc-note-text')[0].textContent, '2 injections, all built in');
  }
});
