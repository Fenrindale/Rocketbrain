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

// The first values of the settings (rocketbrainReaderMode.ts).
const READER = { 'rocketbrain.editor.readerMode': true, 'rocketbrain.editor.readerModeDocumentation': true, 'rocketbrain.editor.readerModeHighlighting': false, 'rocketbrain.editor.readerModeLigatures': null, 'rocketbrain.editor.readerModeLineHeight': false, 'rocketbrain.editor.readerModeCodeVision': false };
test('Reader Mode has the originals\' first values, with Code vision hints only in IntelliJ IDEA, and keeps what is chosen', async () => {
  const boxesOf = page => page.of('rb-dbmisc-box').filter(label => label.children[0].type === 'checkbox').map(label => label.children[0]), read = page => page.of('rb-dbmisc-box').filter(label => label.children[0].type === 'checkbox').map(label => [label.children[1].textContent, label.children[0].checked]);
  const press = (page, at, checked) => { const box = boxesOf(page)[at]; box.checked = checked; box.listeners.get('change')(); };
  const idea = await openWith('reader-mode', 'intellij', READER);
  assert.equal(idea.of('rb-settings-heading')[0].textContent, 'Editor › Reader Mode');
  assert.deepEqual(read(idea), [['Enable Reader mode', true], ['Rendered documentation comments', true],
    ['Error and warning highlighting, inspection widget', false], ['Font ligatures', false], ['Increased line height', false],
    ['Code vision hints for usages, inheritors, and related problems', false], ['Format code according to preferred style', true]]);
  // Only the preferred style cannot be chosen.
  assert.deepEqual(boxesOf(idea).map(box => box.disabled), [false, false, false, false, false, false, true]);
  assert.ok(idea.of('rb-dbmisc-box').filter(label => label.children[0].type === 'radio').every(label => label.children[0].disabled));
  // Without the mode nothing of it can be chosen.
  press(idea, 0, false); assert.deepEqual(boxesOf(idea).map(box => box.disabled), [false, true, true, true, true, true, true]);
  press(idea, 0, true); press(idea, 3, true); press(idea, 5, true); await idea.apply();
  assert.deepEqual(idea.writes, [['rocketbrain.editor.readerModeLigatures', true], ['rocketbrain.editor.readerModeCodeVision', true]]);
  // The ligatures are those of the editor until they are chosen.
  const datagrip = await openWith('reader-mode', 'datagrip', { ...READER, 'editor.fontLigatures': true });
  assert.deepEqual(read(datagrip).map(([text, checked]) => [text, checked]).slice(2), [['Error and warning highlighting, inspection widget', false], ['Font ligatures', true], ['Increased line height', false], ['Format code according to preferred style', true]]);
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

// Editor > Emmet > CSS, HTML and JSX in IntelliJ IDEA (orig-idea/settings-emmet-{css,html,jsx}-0280). The Enable boxes are languages
// missing from emmet.excludeLanguages, the BEM separators emmet.preferences properties, and Comment tags and BEM the HTML profile's filters.
const emmetValues = () => ({ 'emmet.excludeLanguages': ['markdown'], 'emmet.preferences': {}, 'emmet.syntaxProfiles': {} });
const boxOf = (page, text) => page.of('rb-dbmisc-box').find(label => label.children[1].textContent === text).children[0];
const flip = (box, checked) => { box.checked = checked; box.listeners.get('change')(); };

test('Emmet > HTML writes its languages, BEM separators and default filters, and a box clicked twice leaves nothing to apply', async () => {
  const page = await openWith('emmet-html', 'intellij', emmetValues());
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Editor › Emmet › HTML');
  assert.deepEqual(page.of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]), [
    ['Enable XML/HTML Emmet', true, false], ['Enable abbreviation preview', false, true],
    ['Enable automatic URL recognition while wrapping text with <a> tag', true, true], ['Add edit point at the end of template', false, true],
    ['XSL tuning', false, true], ['Comment tags', false, false], ['Escape', false, true], ['Single line', false, true], ['BEM', false, false],
    ['Trim line markers', false, true]]);
  const field = name => page.all().find(element => element.tag === 'input' && element.attributes.get('aria-label') === name);
  assert.deepEqual(['Element separator in class names:', 'Modifier separator in class names:', 'Short element prefix:'].map(name =>
    [field(name).value, field(name).disabled]), [['__', false], ['_', false], ['-', true]]);
  flip(boxOf(page, 'Enable XML/HTML Emmet'), false); flip(boxOf(page, 'Enable XML/HTML Emmet'), true);
  field('Element separator in class names:').value = '--'; field('Element separator in class names:').listeners.get('input')();
  field('Element separator in class names:').value = '__'; field('Element separator in class names:').listeners.get('input')();
  await page.apply();
  assert.deepEqual(page.writes, []);
  flip(boxOf(page, 'Enable XML/HTML Emmet'), false); flip(boxOf(page, 'BEM'), true); flip(boxOf(page, 'Comment tags'), true);
  field('Element separator in class names:').value = '--'; field('Element separator in class names:').listeners.get('input')();
  field('Modifier separator in class names:').value = '__'; field('Modifier separator in class names:').listeners.get('input')();
  await page.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes)), [['emmet.excludeLanguages', ['markdown', 'html', 'xml', 'xsl']], ['emmet.syntaxProfiles', { html: { filters: 'bem,c' } }],
    ['emmet.preferences', { 'bem.elementSeparator': '--', 'bem.modifierSeparator': '__' }]]);
});

test('Emmet > HTML keeps a named XHTML profile\'s meaning when it adds a filter, and reads filters already set', async () => {
  const named = await openWith('emmet-html', 'intellij', { ...emmetValues(), 'emmet.syntaxProfiles': { html: 'xhtml', css: { filters: 'c' } } });
  flip(boxOf(named, 'BEM'), true);
  await named.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(named.writes)), [['emmet.syntaxProfiles', { html: { self_closing_tag: 'xhtml', filters: 'bem' }, css: { filters: 'c' } }]]);
  const set = await openWith('emmet-html', 'intellij', { ...emmetValues(), 'emmet.syntaxProfiles': { html: { filters: 'c, bem', tag_case: 'upper' } } });
  assert.deepEqual([boxOf(set, 'Comment tags').checked, boxOf(set, 'BEM').checked], [true, true]);
  flip(boxOf(set, 'BEM'), false); flip(boxOf(set, 'Comment tags'), false);
  await set.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(set.writes)), [['emmet.syntaxProfiles', { html: { tag_case: 'upper' } }]]);
});

test('Emmet > CSS and JSX boxes take their languages in and out of emmet.excludeLanguages; the prefix table has no rows', async () => {
  const css = await openWith('emmet-css', 'intellij', emmetValues());
  assert.equal(css.of('rb-settings-heading')[0].textContent, 'Editor › Emmet › CSS');
  assert.deepEqual(css.of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]), [
    ['Enable CSS Emmet', true, false], ['Enable fuzzy search among CSS abbreviations', false, true],
    ["Enable expansion of unknown properties ('unknown' to 'unknown: ;')", false, true], ['Auto insert css vendor prefixes', true, true]]);
  assert.deepEqual(css.of('rb-dbmisc-column').map(column => column.textContent), ['Property', '-webkit', '-moz', '-ms', '-o', '-khtml']);
  assert.deepEqual(css.of('rb-dbmisc-row'), []);
  assert.deepEqual(css.of('rb-dbmisc-empty').map(empty => empty.textContent), ['No per-property prefix list']);
  assert.deepEqual(css.of('rb-dbmisc-tool').map(tool => [tool.title, tool.disabled]), [['Add', true], ['Remove', true]]);
  flip(boxOf(css, 'Enable CSS Emmet'), false);
  await css.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(css.writes)), [['emmet.excludeLanguages', ['markdown', 'css', 'scss', 'sass', 'less', 'stylus']]]);
  const jsx = await openWith('emmet-jsx', 'intellij', { ...emmetValues(), 'emmet.excludeLanguages': ['markdown', 'typescriptreact'] });
  assert.equal(jsx.of('rb-settings-heading')[0].textContent, 'Editor › Emmet › JSX');
  assert.deepEqual([boxOf(jsx, 'Enable JSX Emmet').checked, boxOf(jsx, 'Enable JSX Emmet').disabled], [false, false]);
  flip(boxOf(jsx, 'Enable JSX Emmet'), true);
  await jsx.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(jsx.writes)), [['emmet.excludeLanguages', ['markdown']]]);
});

// Editor > TODO in both modes (orig-idea/settings-todo-0281, settings-todo-selected-0281 and orig-dg/settings-todo-0281): the box over the
// Patterns and Filters tables, no row selected at first, so only Add is enabled until a row is selected.
test('Editor > TODO draws the staged patterns and filters in the originals\' tables in both modes and edits them in place', async () => {
  const todoValues = () => ({ 'rocketbrain.database.todoMultiline': true, 'rocketbrain.database.todoFilters': [{ name: 'Fixes', patterns: ['fixme'] }],
    'rocketbrain.database.todoPatterns': [{ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
      { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false }] });
  for (const mode of ['intellij', 'datagrip']) {
    const page = await openWith('todo', mode, todoValues());
    assert.equal(page.of('rb-settings-heading')[0].textContent, 'Editor › TODO');
    assert.deepEqual(page.of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]),
      [['Treat indented text on the following lines as part of the same TODO', true, false]]);
    assert.deepEqual(page.of('rb-dbmisc-column').map(column => column.textContent), ['Icon', 'Case Sensitive', 'Pattern', 'Name', 'Patterns']);
    const tables = () => page.of('rb-dbmisc-table');
    const rows = at => tables()[at].children;
    const tools = at => page.of('rb-dbmisc-frame')[at].children[0].children.map(tool => [tool.title, tool.disabled]);
    assert.deepEqual(tables().map(table => [table.attributes.get('aria-label'), table.attributes.get('aria-disabled')]), [['Patterns', 'false'], ['Filters', 'false']]);
    assert.deepEqual(rows(0).map(row => [row.children[0].children[0].className, row.children[1].children[0].checked, row.children[1].children[0].disabled,
      row.children[2].textContent, row.attributes.get('aria-selected')]),
      [['codicon codicon-tasklist', false, false, '\\bTODO\\b.*', 'false'], ['codicon codicon-warning', false, false, '\\bFIXME\\b.*', 'false']]);
    assert.deepEqual(rows(1).map(row => row.children.map(cell => cell.textContent)), [['Fixes', '\\bFIXME\\b.*']]);
    assert.deepEqual([tools(0), tools(1)], [[['Add', false], ['Remove', true], ['Edit', true]], [['Add', false], ['Remove', true], ['Edit', true]]]);
    rows(0)[1].listeners.get('click')();
    assert.deepEqual(rows(0).map(row => row.attributes.get('aria-selected')), ['false', 'true']);
    assert.deepEqual(tools(0), [['Add', false], ['Remove', false], ['Edit', false]]);
    tables()[0].listeners.get('keydown')({ key: 'ArrowUp', altKey: false, preventDefault() {} });
    assert.deepEqual(rows(0).map(row => row.attributes.get('aria-selected')), ['true', 'false']);
    const box = rows(0)[0].children[1].children[0];
    assert.equal(box.attributes.get('aria-label'), 'Case Sensitive: \\bTODO\\b.*');
    box.checked = true; box.listeners.get('change')();
    assert.equal(rows(0)[0].children[1].children[0].checked, true);
    await page.apply();
    // Patterns and filters are written together, as Apply always writes the pair.
    const written = JSON.parse(JSON.stringify(page.writes));
    assert.deepEqual(written.map(([key]) => key), ['rocketbrain.database.todoPatterns', 'rocketbrain.database.todoFilters']);
    assert.deepEqual(written[0][1].map(row => row.caseSensitive), [true, false]);
  }
  const empty = await openWith('todo', 'datagrip', { ...todoValues(), 'rocketbrain.database.todoFilters': [] });
  assert.deepEqual(empty.of('rb-dbmisc-empty').map(item => item.textContent), ['No filters yet']);
});
