'use strict';

// Editor > Code Style > Java (desktop/workbench/rocketbrainJavaCodeStyle.ts behind rocketbrainCodeStyleLanguagePages.ts): its rows change the setting
// that lays out Java (src/java/code-style.js), and its previews are laid out by the formatter itself.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { SECTION, readTable, rows, tables, tableText, usual } = require('../src/java/code-style');
const { PREVIEW } = require('../src/java/java-layout-vscode');
const { applyEdits } = require('../src/java/java-layout');
const { layout, skip } = require('./helpers/java-layout-cases');

const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainJavaCodeStyle'; export { languageStyleId, languageStyleKeys, languageStyleCatalog, languageStylePages, styleOptions } from './rocketbrainCodeStyleLanguagePages';",
  resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const page = module_.exports, INDENTS = ['USE_TAB_CHARACTER', 'TAB_SIZE', 'INDENT_SIZE'], PREVIEWED = ['Tabs and Indents', 'Spaces', 'Wrapping and Braces', 'Blank Lines', 'JavaDoc'];
const plain = value => JSON.parse(JSON.stringify(value)), flush = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);

async function open({ saved = {}, more = {}, answer = async text => text, tab } = {}) {
  const values = new Map(Object.entries({ [SECTION]: saved, ...more }).filter(([, value]) => value !== undefined)), writes = [], asked = [];
  const defaults = new Map(Object.entries({ [SECTION]: {}, 'editor.insertSpaces': true, 'editor.tabSize': 4, 'editor.indentSize': 'tabSize', 'editor.detectIndentation': true, 'editor.wordWrapColumn': 120 }));
  const nameOf = (key, language) => language ? `[${language}]${key}` : key;
  const configurationService = { keys: () => ({ default: [...defaults.keys()] }), getValue: key => values.get(key) ?? defaults.get(key),
    inspect: (key, overrides) => ({ defaultValue: defaults.get(key), userValue: values.get(key), user: { value: values.get(key), override: overrides ? values.get(nameOf(key, overrides.overrideIdentifier)) : undefined } }),
    async updateValue(key, value, overrides) { const name = nameOf(key, overrides?.overrideIdentifier); writes.push(plain([name, value])); values.set(name, value); } };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService }), execute = workbench.commands.executeCommand.bind(workbench.commands);
  workbench.commands.executeCommand = async (id, ...args) => { if (id !== PREVIEW) return execute(id, ...args); asked.push(plain(args)); return answer(...args); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: page.languageStyleId('Java') }); await flush();
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]), byClass = name => all().filter(element => String(element.className).split(/\s+/).includes(name));
  const label = name => all().filter(element => ['input', 'select', 'button'].includes(element.tag) && element.attributes.get('aria-label') === name), button = name => all().find(element => element.tag === 'button' && (element.textContent === name || element.attributes.get('aria-label') === name));
  const row = (group, name) => { const list = byClass('rb-style-option').map(item => ({ level: item.attributes.get('aria-level'), name: item.children[0].children.at(-1).textContent, control: descendants(item).find(part => ['input', 'select'].includes(part.tag)) }));
    const at = group ? list.findIndex(item => item.level === '1' && item.name === group) : -1; return list.slice(at + 1).find(item => item.name === name)?.control; };
  const boxed = name => byClass('rb-dbmisc-box').find(element => element.children[1].textContent === name).children[0];
  const set = async (control, value) => { assert.ok(control && !control.disabled, 'the control can be changed'); if (control.type === 'checkbox') control.checked = value; else control.value = String(value); (control.listeners.get('change') ?? control.listeners.get('input'))({ target: control }); await flush(); };
  const show = async name => { byClass('rb-sql-tab').find(item => item.textContent === name).click(); await flush(); }, apply = async () => { button('Apply').click(); await flush(); };
  const preview = () => byClass('rb-style-preview')[0].children.map(line => line.children.length ? line.children.map(part => part.textContent).join('') : line.textContent.trim()).join('\n');
  const table = name => byClass('rb-dbmisc-table').find(item => item.attributes.get('aria-label') === name);
  const lines = name => table(name).children.map(line => line.children.map(cell => { const box = cell.children.find(part => part.type === 'checkbox'); return box ? box.checked ? '[x]' : '[ ]' : cell.children.map(part => part.tag === 'input' ? `<${part.value}>` : part.textContent).join(''); }).join('|'));
  if (tab) await show(tab);
  return { all, apply, asked, boxed, button, byClass, label, lines, preview, row, set, show, table, values, workbench, writes, style: () => plain(values.get(SECTION)), get last() { return asked.at(-1)[1]; } };
}

test('the page has the names, usual values and choices of the formatter for every row that does something, and none for the others', () => {
  const list = page.languageStylePages.find(item => item.path === 'Java').tabs.map(({ name, rows, options, boxes }) => ({ name, rows: [
    ...(rows?.(600) ?? []).flatMap(row => row.kind === 'box' ? [{ group: '', label: row.text, box: row.checked }] : ['field', 'combo'].includes(row.kind) ? [{ group: '', label: row.text, value: row.value }] : []),
    ...page.styleOptions(options ?? boxes ?? '').filter(option => option.box !== undefined || option.value !== undefined).map(option => ({ ...option, group: option.parent }))] }));
  const settings = page.javaStyleSettings(list), live = rows.filter(row => row.field && !row.isIdle && !row.isTyping && !INDENTS.includes(row.field));
  assert.deepEqual(Object.keys(settings).sort(), live.map(row => row.key).sort()); assert.ok(live.length > 230);
  for (const row of live) {
    const setting = settings[row.key]; assert.equal(setting.key, `${SECTION}#${row.field}`, row.key);
    assert.deepEqual(setting.usual, row.field === 'RIGHT_MARGIN' ? undefined : row.usual, row.key);
    if (row.choices) assert.deepEqual(setting.names, Object.fromEntries(Object.entries(row.choices).map(([value, name]) => [name, Number(value)])), row.key);
  }
  assert.equal(page.javaStyleKey, SECTION); assert.ok(page.languageStyleKeys.includes(SECTION));
  assert.deepEqual(page.languageStyleCatalog().find(item => item.id === page.languageStyleId('Java')).settings.map(item => item.key), [SECTION]);
});

test('the import tables read and write the text that the formatter reads', () => {
  for (const text of [...Object.values(tables).map(table => table.usual), '', '|', 'static java.util.Map.*|java.**||static **', 'module *', 'module java.base.*', '**', 'java', '*|a.b.*|ä.$x.**']) {
    const own = page.javaImportRows(text), theirs = readTable(text); assert.equal(Boolean(own), Boolean(theirs), text);
    if (own) { assert.equal(page.javaImportText(own), tableText(theirs), text); assert.deepEqual(own.map(row => row.blank ? 'blank' : [row.name, row.isStatic, row.isModule, row.isDeep]), theirs.map(row => row.isBlank ? 'blank' : [row.name, Boolean(row.isStatic), Boolean(row.isModule), Boolean(row.isDeep)]), text); }
  }
});

test('boxes, choices, numbers and texts of every tab go into the one setting with Apply', async () => {
  const view = await open({ saved: { ELSE_ON_NEW_LINE: true, FIELD_OF_LATER: 7 } });
  await view.set(view.label('Continuation indent:')[0], '6');
  await view.show('Spaces'); assert.equal(view.row('Before parentheses', '\'if\' parentheses').checked, true); await view.set(view.row('Before parentheses', '\'if\' parentheses'), false);
  await view.show('Wrapping and Braces'); assert.equal(view.row('\'if()\' statement', '\'else\' on new line').checked, true, 'what is saved is shown');
  assert.equal(view.row('', 'Method call arguments').value, 'Do not wrap'); await view.set(view.row('', 'Method call arguments'), 'Chop down if long');
  await view.set(view.row('Braces placement', 'In method declaration'), 'Next line'); await view.set(view.row('Chained method calls', 'Builder methods'), ' builder, newBuilder ');
  await view.show('Blank Lines'); await view.set(view.label('Around method:')[0], '2');
  await view.show('JavaDoc'); await view.set(view.row('Alignment', 'Align parameter descriptions'), false);
  await view.show('Imports'); await view.set(view.boxed('Layout static imports separately'), false); await view.set(view.label('Class count to use import with \'*\':')[0], '99');
  await view.show('Code Generation'); await view.set(view.boxed('Enforce on reformat'), true);
  assert.deepEqual(view.writes, [], 'nothing is written before Apply'); await view.apply();
  assert.deepEqual(view.style(), { ELSE_ON_NEW_LINE: true, FIELD_OF_LATER: 7, CONTINUATION_INDENT_SIZE: 6, SPACE_BEFORE_IF_PARENTHESES: false, CALL_PARAMETERS_WRAP: 5, METHOD_BRACE_STYLE: 2, BUILDER_METHODS: 'builder, newBuilder',
    BLANK_LINES_AROUND_METHOD: 2, JD_ALIGN_PARAM_COMMENTS: false, LAYOUT_STATIC_IMPORTS_SEPARATELY: false, CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 99, LINE_COMMENT_ADD_SPACE_ON_REFORMAT: true });
  assert.equal(view.writes.length, 1);
});

test('a value put back leaves nothing to apply, and Revert changes brings the saved ones', async () => {
  const saved = { SPACE_BEFORE_COMMA: true, SPACE_WITHIN_BRACKETS: true }, view = await open({ saved, tab: 'Spaces' }), comma = () => view.row('Other', 'Before comma'), isOff = () => view.button('Apply').disabled === true;
  await view.set(comma(), false); assert.equal(isOff(), false); await view.set(comma(), true); assert.equal(isOff(), true, 'the order of the names is that of the saved ones');
  await view.set(comma(), false); await view.set(view.row('Within', 'Brackets'), false); view.button('Revert changes').click(); await flush();
  assert.deepEqual([comma().checked, view.row('Within', 'Brackets').checked, isOff()], [true, true, true]);
  await view.set(comma(), false); await view.set(view.row('Within', 'Brackets'), false); await view.apply(); assert.deepEqual(view.style(), {});
});

test('the hard wrap of Java is that of all files until it has its own', async () => {
  const view = await open({ more: { 'editor.wordWrapColumn': 100 }, tab: 'Wrapping and Braces' }), margin = () => view.row('', 'Hard wrap at:');
  assert.deepEqual([margin().value, margin().placeholder], ['', 'Default: 100']); await view.show('Blank Lines'); assert.equal(view.last.RIGHT_MARGIN, 100); await view.show('Wrapping and Braces');
  await view.set(margin(), '120'); await view.apply(); assert.deepEqual(view.style(), { RIGHT_MARGIN: 120 }, 'also when it is what other files usually have');
  await view.set(margin(), 'wide'); assert.equal(margin().attributes.get('aria-invalid'), 'true'); await view.apply(); assert.deepEqual(view.style(), { RIGHT_MARGIN: 120 });
  await view.set(margin(), ''); await view.apply(); assert.deepEqual(view.style(), {});
});

test('rows that do nothing here stay gray', async () => {
  const view = await open({ tab: 'Wrapping and Braces' });
  for (const [group, name] of [['', 'Wrap on typing'], ['', 'Visual guides'], ['', 'Ensure right margin is not exceeded'], ['Keep when reformatting', 'Multiple expressions in one line'], ['Method parentheses', 'New line when body is presented']]) { const control = view.row(group, name); assert.ok(!control || control.disabled, name); }
  await view.show('Imports'); for (const name of ['Use fully qualified class names', 'Insert imports for inner classes']) assert.equal(view.boxed(name).disabled, true, name); assert.equal(view.label('Use fully qualified class names in JavaDoc:')[0].disabled, true);
});

test('the preview is laid out with what the page shows, and only the last answer counts', async () => {
  const waiting = [], view = await open({ saved: { ELSE_ON_NEW_LINE: true }, more: { '[java]editor.indentSize': 2, '[java]editor.insertSpaces': false }, answer: (text, style) => new Promise(resolve => waiting.push(() => resolve(`${style.SPACE_BEFORE_COMMA ? 'new' : 'old'} {\n\t  int a;\n}\n`))) });
  assert.match(view.preview(), /^public·class·Shelf·\{\n·{2}private/u, 'the sample stands there until the formatter answers');
  assert.deepEqual(view.last, { RIGHT_MARGIN: 120, ELSE_ON_NEW_LINE: true, TAB_SIZE: 4, INDENT_SIZE: 2, USE_TAB_CHARACTER: true });
  await view.show('Spaces'); await view.set(view.row('Other', 'Before comma'), true); assert.equal(waiting.length, 3);
  waiting[2](); await flush(); assert.equal(view.preview(), 'new·{\n→   ··int·a;\n}'); waiting[1](); waiting[0](); await flush(); assert.equal(view.preview(), 'new·{\n→   ··int·a;\n}');
});

test('without the formatter the samples stand as they are written', async () => {
  for (const answer of [async () => undefined, async () => { throw new Error('no such command'); }]) { const view = await open({ answer, tab: 'Blank Lines' }); assert.match(view.preview(), /^\/\*\n·\*·The/u); await view.set(view.label('Around method:')[0], '3'); assert.match(view.preview(), /^\/\*\n·\*·The/u); }
});

test('the two tables of Imports can be edited', async () => {
  const view = await open({ tab: 'Imports' }), LAYOUT = 'Import layout', PACKAGES = 'Packages to Use Import with \'*\'', tools = () => view.table(LAYOUT).parentElement.children[0].children;
  const tool = name => tools().find(item => item.title === name), press = (name, key, more = {}) => view.table(name).listeners.get('keydown')({ key, preventDefault() {}, stopPropagation() {}, ...more });
  assert.deepEqual(view.lines(LAYOUT), ['|import module all module imports|', '|import all imports not matched by other rules|', '|<blank line>|', '[ ]|import javax.*|[x]', '[ ]|import java.*|[x]', '|<blank line>|', '|import static all static imports not matched by other rules|']);
  assert.deepEqual(tools().map(item => [item.title, item.disabled === true]), [['Add', false], ['Add Blank Line', false], ['Remove', true], ['Up', true], ['Down', true]]);
  view.table(LAYOUT).children[1].listeners.get('click')({}); assert.equal(tool('Remove').disabled, true, 'the row of all others cannot go');
  view.table(LAYOUT).children[3].listeners.get('click')({}); tool('Up').click(); await flush(); assert.equal(view.lines(LAYOUT)[2], '[ ]|import javax.*|[x]');
  press(LAYOUT, 'ArrowDown', { altKey: true }); await flush(); assert.equal(view.lines(LAYOUT)[3], '[ ]|import javax.*|[x]');
  // A package below the chosen row; a name that is none is not taken.
  tool('Add').click(); const field = () => view.byClass('rb-java-import-name')[0], key = name => field().listeners.get('keydown')({ key: name, preventDefault() {}, stopPropagation() {} });
  assert.equal(view.lines(LAYOUT)[4], '|import<>|'); field().value = '1a'; key('Enter'); assert.equal(field().attributes.get('aria-invalid'), 'true'); field().value = 'import shelves.books.*;'; key('Enter'); await flush();
  assert.equal(view.lines(LAYOUT)[4], '[ ]|import shelves.books.*|[x]');
  await view.set(view.label('Static: shelves.books')[0], true); tool('Add Blank Line').click(); await flush(); assert.equal(view.lines(LAYOUT)[4], '[x]|import static shelves.books.*|[x]'); assert.equal(view.lines(LAYOUT)[5], '|<blank line>|');
  tool('Add').click(); key('Escape'); await flush(); assert.equal(view.lines(LAYOUT).length, 9, 'a row without a name goes again');
  view.table(PACKAGES).children[0].listeners.get('dblclick')({}); field().value = 'java.sql'; key('Enter'); await flush(); view.table(PACKAGES).children[1].listeners.get('click')({}); press(PACKAGES, 'Delete'); await flush();
  assert.deepEqual(view.lines(PACKAGES), ['[ ]|import java.sql.*|[ ]']); await view.apply();
  assert.deepEqual(view.style(), { IMPORT_LAYOUT_TABLE: 'module *|*||javax.**|static shelves.books.**||java.**||static *', PACKAGES_TO_USE_IMPORT_ON_DEMAND: 'java.sql.*' });
  assert.ok(readTable(view.style().IMPORT_LAYOUT_TABLE)); assert.notEqual(usual.IMPORT_LAYOUT_TABLE, view.style().IMPORT_LAYOUT_TABLE);
});

// The rows that need another one of their group, or something that the samples don't show.
const UNSEEN = new Set(['RIGHT_MARGIN', 'ALIGN_MULTILINE_METHOD_BRACKETS', 'ALIGN_SUBSEQUENT_SIMPLE_METHODS', 'ALIGN_MULTILINE_DECONSTRUCTION_LIST_COMPONENTS', 'BLANK_LINES_BEFORE_IMPORTS', 'BLANK_LINES_BEFORE_PACKAGE']);
test('every row shows in the preview of its tab', { skip, timeout: 120_000 }, async () => {
  const lay = async (text, style) => applyEdits(text, await layout().layout(text, { style })), missing = [];
  for (const tab of PREVIEWED) {
    const { text, style: own = {} } = page.javaPreviewSample(tab), show = style => lay(`${text}\n`, { ...own, ...style }), plainText = await show({}); assert.equal(await lay(plainText, own), plainText, tab);
    for (const row of rows.filter(row => row.tab === tab && row.field && !row.isIdle && !row.isTyping && !UNSEEN.has(row.field) && !INDENTS.includes(row.field))) {
      const values = typeof row.usual === 'boolean' ? [!row.usual] : row.choices ? Object.keys(row.choices).map(Number) : typeof row.usual === 'number' ? [row.usual + 1, Math.max(0, row.usual - 1)] : ['add,at'];
      const head = rows.find(other => other.tab === tab && !other.group && other.label === row.group);
      const with_ = [{}, ...head?.choices ? [{ [head.field]: 5 }, { [head.field]: 1 }, { [head.field]: 2 }] : [], { USE_TAB_CHARACTER: true, CONTINUATION_INDENT_SIZE: 6 }, { METHOD_CALL_CHAIN_WRAP: 2, BUILDER_METHODS: 'add,at' }, { WRAP_COMMENTS: true }, { JD_ALIGN_PARAM_COMMENTS: false }, { THROWS_KEYWORD_WRAP: 2 }];
      let isSeen = false; for (const more of with_) if (!isSeen) { const before = await show(more); for (const value of values) isSeen ||= await show({ ...more, [row.field]: value }) !== before; }
      if (!isSeen) missing.push(row.key);
    }
  }
  assert.deepEqual(missing, []);
});
