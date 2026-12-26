'use strict';

// The language pages under Editor > Code Style (desktop/workbench/rocketbrainCodeStyleLanguagePages.ts), drawn from the tabs recorded in
// IntelliJ IDEA and DataGrip 2026.3 (orig-idea and orig-dg/code-style-0291).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = (names, options) => buildSync({ stdin: { contents: `export { ${names} } from './rocketbrainCodeStyleLanguagePages';`, resolveDir: workbenchDir, loader: 'ts' },
  bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle('languageStylePages, languageStyleId, languageStyleCatalog, languageStyleKeys, styleOptions', { format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { languageStylePages, languageStyleId, languageStyleCatalog, languageStyleKeys, styleOptions } = module_.exports;
const flush = () => new Promise(resolve => setImmediate(resolve));

const formats = section => ({
  [`${section}.format.insertSpaceBeforeFunctionParenthesis`]: false, [`${section}.format.insertSpaceAfterFunctionKeywordForAnonymousFunctions`]: true,
  [`${section}.format.insertSpaceAfterKeywordsInControlFlowStatements`]: true, [`${section}.format.insertSpaceBeforeAndAfterBinaryOperators`]: true,
  [`${section}.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces`]: false, [`${section}.format.placeOpenBraceOnNewLineForFunctions`]: false,
  [`${section}.format.placeOpenBraceOnNewLineForControlBlocks`]: false, [`${section}.format.semicolons`]: 'ignore', [`${section}.preferences.quoteStyle`]: 'double',
});

async function open(mode, page, stored = {}) {
  const writes = [], values = new Map(Object.entries(stored)), known = new Map(Object.entries({
    'editor.insertSpaces': true, 'editor.tabSize': 4, 'editor.indentSize': 'tabSize', 'editor.detectIndentation': true, 'rocketbrain.sql.codeStyle': {},
    ...formats('javascript'), ...formats('typescript'), 'html.format.wrapLineLength': 120, 'html.format.preserveNewLines': true, 'html.format.maxPreserveNewLines': 2,
    'html.format.wrapAttributes': 'aligned-multiple', 'html.format.contentUnformatted': 'pre,code,textarea', 'css.format.braceStyle': 'collapse' }));
  const languageDefaults = { json: { 'editor.indentSize': 2 }, jsonc: { 'editor.indentSize': 2 }, yaml: { 'editor.tabSize': 2 } };
  const keyOf = (key, language) => language ? `[${language}]${key}` : key;
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: (key, overrides) => {
      const language = overrides?.overrideIdentifier;
      return { defaultValue: known.get(key), userValue: values.get(key), value: values.get(key) ?? known.get(key),
        default: { value: known.get(key), override: languageDefaults[language]?.[key] }, user: { value: values.get(key), override: language ? values.get(keyOf(key, language)) : undefined } };
    },
    getValue: key => values.get(key) ?? known.get(key),
    async updateValue(key, value, overrides) {
      const name = keyOf(key, overrides?.overrideIdentifier); writes.push([name, value]);
      if (value === undefined) values.delete(name); else values.set(name, value);
    },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: page.includes(':') ? page : languageStyleId(page) });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const has = name => element => element.className.split(/\s+/).includes(name) || element.classList.contains(name);
  const byClass = name => all().filter(has(name));
  const heading = () => byClass('rb-settings-heading')[0].textContent;
  const tabs = () => byClass('rb-sql-tab').map(item => item.textContent);
  const tab = name => byClass('rb-sql-tab').find(item => item.textContent === name).click();
  const button = name => all().find(element => element.tag === 'button' && (element.textContent === name || element.attributes.get('aria-label') === name));
  const control = name => all().find(element => ['select', 'input'].includes(element.tag) && element.attributes.get('aria-label') === name);
  const boxed = name => byClass('rb-dbmisc-box').find(element => element.children[1].textContent === name).children[0];
  const set = (item, value) => { assert.ok(item, 'the control is there'); assert.notEqual(item.disabled, true); if (item.type === 'checkbox') item.checked = value; else item.value = value;
    (item.listeners.get('change') ?? item.listeners.get('input'))({ target: item }); };
  const rows = () => byClass('rb-style-option').map(row => {
    const name = row.children[0], find = kind => [...name.children, ...row.children].find(item => item.tag === kind);
    const box = find('input'), select = find('select'), value = row.children.find(item => item.className.includes('rb-sql-option-value'));
    return { row, name: name.children.at(-1).textContent, level: Number(row.attributes.get('aria-level')), box, select, text: value?.textContent,
      chosen: row.attributes.get('aria-selected') === 'true', expanded: row.attributes.get('aria-expanded') };
  });
  const option = (group, name) => { const list = rows(), at = list.findIndex(item => item.name === group && item.level === 1); return list.slice(at + 1).find(item => item.name === name); };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  const preview = () => byClass('rb-style-preview')[0].children.map(line => line.children.length ? line.children.map(part => part.textContent).join('') : line.textContent);
  const list = () => byClass('rb-style-options')[0];
  const key = name => list().listeners.get('keydown')({ key: name, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} });
  const tree = name => all().find(element => element.attributes.get('role') === 'treeitem' && element.attributes.get('aria-label') === name);
  return { workbench, all, byClass, has, heading, tabs, tab, button, control, boxed, set, rows, option, apply, preview, key, tree, writes, values };
}

test('every row with a setting is a row of its recorded tab', () => {
  const catalog = languageStyleCatalog(), known = new Set(languageStyleKeys);
  for (const page of catalog) for (const setting of page.settings) assert.ok(known.has(setting.key), `${page.path.join(' > ')}: ${setting.key}`);
  const ids = catalog.map(page => page.id);
  assert.equal(new Set(ids).size, ids.length);
  // 18 pages of IntelliJ IDEA and DataGrip, and DataGrip's 11 dialects.
  assert.deepEqual([languageStylePages.length, catalog.length], [18, 29]);
  const source = fs.readFileSync(path.join(workbenchDir, 'rocketbrainCodeStyleLanguagePages.ts'), 'utf8');
  assert.match(source, /The preview code is Rocketbrain's own\./);
  for (const page of languageStylePages) for (const tab of page.tabs) {
    const text = tab.options ?? tab.boxes; if (text === undefined) continue;
    const options = styleOptions(text);
    assert.equal(new Set(options.map(option => option.id)).size, options.length, `${page.path} | ${tab.name}: two rows of one name in a group`);
    for (const option of options) if (option.choices) assert.ok(option.choices.length > 1 && option.choices.includes(option.value.replace(/^Default: /, '')), `${page.path} | ${tab.name} | ${option.label}: ${option.value}`);
    // A tree of boxes has a box on every row under a group.
    if (tab.boxes !== undefined) assert.deepEqual(options.filter(option => !option.children && option.box === undefined && option.level > 0).map(option => option.label), [], `${page.path} | ${tab.name}`);
  }
});

test('each setting of JavaScript, TypeScript, HTML and CSS stands on a live row', async () => {
  for (const name of ['JavaScript', 'TypeScript', 'HTML', 'Style Sheets > CSS']) {
    const view = await open('intellij', name), wanted = languageStyleCatalog().find(page => page.id === languageStyleId(name)).settings.map(setting => setting.label);
    const live = new Set();
    for (const tab of view.tabs()) {
      view.tab(tab);
      for (const row of view.rows()) if (row.box && !row.box.disabled || row.select) live.add(row.name);
      for (const item of view.byClass('rb-dbmisc-live')) live.add(item.textContent);
      for (const box of view.byClass('rb-dbmisc-box')) if (!box.children[0].disabled) live.add(box.children[1].textContent);
      for (const item of view.all()) if (['input', 'select'].includes(item.tag) && !item.disabled && item.attributes.get('aria-label')) live.add(item.attributes.get('aria-label'));
    }
    // Settings this harness does not know stay recorded rows.
    const known = languageStyleCatalog().find(page => page.id === languageStyleId(name)).settings.filter(setting => view.workbench && !/Commas?|Brackets|Parenthesis|TemplateString|TypeAssertion|indentSwitchCase|CommaDelimiter/i.test(setting.key));
    for (const setting of known) assert.ok(live.has(setting.label) || live.has(setting.label.replace(/^use /, '')), `${name}: ${setting.label} of ${wanted.length} (${[...live].join(', ')})`);
  }
});

test('Tabs and Indents belongs to the language of the page', async () => {
  const view = await open('intellij', 'Java');
  assert.equal(view.heading(), 'Editor › Code Style › Java');
  assert.deepEqual(view.tabs(), ['Tabs and Indents', 'Spaces', 'Wrapping and Braces', 'Blank Lines', 'JavaDoc', 'Imports', 'Arrangement', 'Code Generation']);
  assert.deepEqual([view.control('Tab size:').value, view.control('Indent:').value, view.boxed('Use tab character').checked], ['4', '4', false]);
  // A new Tab size leaves Indent as it was, also when Indent followed it.
  view.set(view.control('Tab size:'), '8');
  assert.equal(view.control('Indent:').value, '4');
  view.set(view.boxed('Use tab character'), true);
  assert.match(view.preview().find(line => line.includes('limit')), /^·{4}private/, 'four columns are less than a tab of eight');
  await view.apply();
  assert.deepEqual(view.writes, [['[java]editor.tabSize', 8], ['[java]editor.indentSize', 4], ['[java]editor.insertSpaces', false]].sort((a, b) => view.writes.findIndex(w => w[0] === a[0]) - view.writes.findIndex(w => w[0] === b[0])));
  assert.equal(view.values.has('editor.tabSize'), false, 'the value for every file stays');
});

test('a language shows its own default and its page alone is changed', async () => {
  const view = await open('datagrip', 'JSON');
  assert.deepEqual([view.control('Tab size:').value, view.control('Indent:').value], ['4', '2']);
  view.set(view.control('Indent:'), '3');
  const marks = () => view.byClass('rb-settings-page-modified').map(element => element.attributes.get('aria-label')).filter(name => name?.startsWith('Editor > Code Style >'));
  assert.deepEqual(marks(), ['Editor > Code Style > JSON']);
  view.button('Revert changes').click();
  assert.deepEqual([view.control('Indent:').value, marks()], ['2', []]);
  view.set(view.control('Indent:'), '3');
  await view.apply();
  // JSON with comments is JSON too.
  assert.deepEqual(view.writes, [['[json]editor.indentSize', 3], ['[jsonc]editor.indentSize', 3]]);
  const yaml = await open('datagrip', 'YAML');
  assert.equal(yaml.control('Indent:').value, '2');
  assert.equal(yaml.control('Tab size:'), undefined, 'YAML has no tab size row');
});

test('the JavaScript rows with a formatter setting change it and the preview', async () => {
  const view = await open('intellij', 'JavaScript');
  view.tab('Spaces');
  const row = view.option('Before parentheses', '\'if\' parentheses');
  assert.deepEqual([row.box.checked, row.box.disabled], [true, false]);
  assert.equal(view.option('Before parentheses', 'In async arrow function').box.disabled, true, 'a row without a setting keeps the recorded value');
  assert.ok(view.preview().some(line => /if·\(/.test(line)));
  view.set(row.box, false);
  // One setting stands behind all the words.
  assert.equal(view.option('Before parentheses', '\'for\' parentheses').box.checked, false);
  assert.ok(view.preview().some(line => /if\(/.test(line)));
  view.tab('Wrapping and Braces');
  const brace = view.option('Braces placement', 'In function declaration');
  assert.deepEqual([brace.select.value, brace.select.children.map(item => `${item.textContent}${item.disabled ? ' (off)' : ''}`).join(', ')],
    ['End of line', 'End of line, Next line if wrapped (off), Next line, Next line shifted (off), Next line, each shifted (off)']);
  view.set(brace.select, 'Next line');
  view.tab('Punctuation');
  view.set(view.control('use semicolon') ?? view.all().find(item => item.tag === 'select' && !item.disabled), 'Don\'t use');
  await view.apply();
  assert.deepEqual(Object.fromEntries(view.writes), { 'javascript.format.insertSpaceAfterKeywordsInControlFlowStatements': false,
    'javascript.format.placeOpenBraceOnNewLineForFunctions': true, 'javascript.format.semicolons': 'remove' });
});

test('HTML wraps attributes as chosen and keeps them aligned', async () => {
  const view = await open('intellij', 'HTML');
  view.tab('Other');
  assert.deepEqual([view.control('Wrap attributes:').value, view.boxed('Align attributes').checked, view.control('Hard wrap at:').value, view.control('Keep blank lines:').value], ['Wrap if long', true, '', '2']);
  view.set(view.control('Wrap attributes:'), 'Wrap always');
  assert.equal(view.boxed('Align attributes').checked, true);
  view.set(view.boxed('Align attributes'), false);
  view.set(view.control('Hard wrap at:'), '100');
  await view.apply();
  assert.deepEqual(Object.fromEntries(view.writes), { 'html.format.wrapAttributes': 'force', 'html.format.wrapLineLength': 100 });
});

test('the options are a tree for the keyboard and a table opens with its first row chosen', async () => {
  const view = await open('intellij', 'Java');
  view.tab('Wrapping and Braces');
  assert.deepEqual(view.rows().slice(0, 5).map(row => `${row.chosen ? '> ' : ''}${'  '.repeat(row.level - 1)}${row.name} ${row.text ?? (row.box ? row.box.checked ? '[x]' : '[ ]' : row.expanded ? '' : '')}`.trimEnd()),
    ['> Hard wrap at: Default: 120', 'Wrap on typing Default: No', 'Visual guides Default: None', 'Keep when reformatting', '  Line breaks [x]']);
  view.key('ArrowDown'); view.key('ArrowDown'); view.key('ArrowDown');
  assert.equal(view.rows().find(row => row.chosen).name, 'Keep when reformatting');
  view.key('ArrowLeft');
  assert.equal(view.rows()[4].name, 'Ensure right margin is not exceeded');
  view.key('ArrowRight');
  assert.equal(view.rows()[4].name, 'Line breaks');
  view.tab('Spaces');
  assert.equal(view.rows().some(row => row.chosen), false, 'a tree of boxes opens with nothing chosen');
  view.tab('Wrapping and Braces');
  assert.equal(view.rows().find(row => row.chosen).name, 'Keep when reformatting', 'the tab keeps its row');
});

test('Arrangement lists the recorded rules and DataGrip\'s dialects follow the General page', async () => {
  const view = await open('intellij', 'Java');
  view.tab('Arrangement');
  const rules = view.byClass('rb-style-rule').map(row => row.children.flatMap(item => [item.textContent, ...item.children.map(child => child.textContent)]).filter(Boolean).join(' '));
  assert.deepEqual([rules[0], rules[3], rules[5], rules.length], ['1 Keep getters and setters together', '1 field public static final', '3 field package private static final', 29]);
  const oracle = await open('datagrip', 'SQL > Oracle', { 'rocketbrain.sql.codeStyle': { KEYWORD_CASE: 2, IDENTIFIER_CASE: 5 } });
  assert.equal(oracle.heading(), 'Editor › Code Style › SQL › Oracle');
  assert.deepEqual(oracle.byClass('rb-sql-option-value').slice(0, 3).map(item => item.textContent), ['To upper', 'To title', 'Do not change'], 'the values of the General page, grey');
  assert.match(oracle.byClass('rb-sql-preview')[0].children.map(line => line.children.map(part => part.textContent).join('')).join('\n'), /\n\);?\n?\/?\nSELECT·/);
  assert.equal(oracle.byClass('rb-sql-tab').every(item => item.disabled), true);
  oracle.button('General SQL Style').click();
  assert.equal(oracle.heading(), 'Editor › Code Style › SQL › General');
});

test('on the page nothing is cut or drawn over something else', { timeout: 180000 }, async t => {
  const runtime = browserRuntime();
  if (runtime.skip) return t.skip(runtime.skip);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif"><div class="rb-settings-dialog" style="position:static;width:700px;height:800px;transform:none">
    <div class="rb-settings-content" style="position: relative; width: 603px; height: 640px"></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8') });
  await page.addScriptTag({ content: bundle('languageStylePages, languageStyleId, createLanguageStylePages', { format: 'iife', globalName: 'rb' }) });
  const problems = await page.evaluate(() => {
    const host = { element(tag, className) { const item = document.createElement(tag); if (className) item.className = className; return item; } };
    const content = document.querySelector('.rb-settings-content'), found = [];
    for (const java of [true, false]) {
      const pages = window.rb.createLanguageStylePages(host, { content, java, value: () => undefined, stage() {}, available: () => true, languageValue: () => undefined, stageLanguage() {},
        openPage() {}, detectIndentation: () => true, disableDetection() {}, schemeModified: () => false, sqlStyle: () => ({}), run: async () => undefined });
      for (const item of window.rb.languageStylePages) {
        if (item.mode && item.mode !== (java ? 'java' : 'database')) continue;
        pages.open(window.rb.languageStyleId(item.path));
        const names = [...content.querySelectorAll('.rb-sql-tab')].map(button => button.textContent);
        for (const name of names.length ? names : ['']) {
          if (name) [...content.querySelectorAll('.rb-sql-tab')].find(button => button.textContent === name).click();
          const where = `${java ? 'java' : 'database'} ${item.path} | ${name}`, body = content.querySelector('.rb-sql-tab-body').getBoundingClientRect();
          if (body.height < 200) found.push(`${where}: the body is ${body.height} high`);
          for (const label of content.querySelectorAll('.rb-dbmisc-name, .rb-style-label')) if (label.scrollWidth > label.clientWidth + 1 && label.clientWidth > 0) found.push(`${where}: "${label.textContent}" is cut`);
          for (const root of content.querySelectorAll('.rb-dbmisc-page')) {
            const boxes = [...root.querySelectorAll(':scope > .rb-dbmisc-box, :scope > .rb-dbmisc-button, :scope > .rb-dbmisc-combo, :scope > .rb-dbmisc-field, :scope > .rb-dbmisc-text, :scope > .rb-dbmisc-name')]
              .map(box => ({ text: box.getAttribute('aria-label') ?? box.textContent.slice(0, 40), rect: box.getBoundingClientRect() }));
            for (const [at, one] of boxes.entries()) for (const two of boxes.slice(at + 1)) {
              const across = Math.min(one.rect.right, two.rect.right) - Math.max(one.rect.left, two.rect.left), down = Math.min(one.rect.bottom, two.rect.bottom) - Math.max(one.rect.top, two.rect.top);
              if (across > 3 && down > 6) found.push(`${where}: "${one.text}" and "${two.text}" overlap by ${Math.round(across)}×${Math.round(down)}`);
            }
          }
        }
      }
    }
    return found;
  });
  assert.deepEqual(problems, []);
});
