'use strict';

// Settings › Editor › Color Scheme and its pages as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/color-scheme-0288.json,
// orig-dg/color-scheme-0288.json, orig-idea/cs-*-0288.png, sweep-0287/editor-color-scheme-*.png).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const flush = () => new Promise(resolve => setImmediate(resolve));
const part = (file, mark) => new RegExp(`^// BEGIN ROCKETBRAIN ${mark}\\r?\\n([\\s\\S]+?)^// END ROCKETBRAIN ${mark}`, 'm')
  .exec(fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', file), 'utf8'))[1];
const code = [['rocketbrainFontPage.ts', 'FONT PAGE'], ['rocketbrainFileStatusColorsPage.ts', 'FILE STATUS COLORS PAGE'], ['rocketbrainColorSchemeData.ts', 'COLOR SCHEME DATA'],
  ['rocketbrainColorSchemeSamples.ts', 'COLOR SCHEME SAMPLES'], ['rocketbrainColorSchemePages.ts', 'COLOR SCHEME PAGES']]
  .map(([file, mark]) => transformSync(part(file, mark).replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code).join('\n');
const page = new Function(`${code}
return { colorSchemePageOrder, buildColorScheme, mixColor, parseSchemeRows, resolveSchemeStyle, customTokenRules, contrastRatio, schemeSamplePieces,
  colorSchemeSamples, colorSchemeGutterSamples, colorSchemeDiffSample, schemeColorBindings, schemeDefaultTokens, schemeLanguages };`)();

const theme = { settingsId: 'Rocketbrain Dark', colorMap: {
  'editor.foreground': '#d7dce5', 'editor.background': '#1b1d22', 'editor.lineHeightless': '#000000', 'editor.lineHighlightBackground': '#2a2d34',
  'editor.wordHighlightBackground': '#33446680', 'editorLineNumber.foreground': '#4b5059', 'editorError.foreground': '#f08a92', 'terminal.ansiBlue': '#3993d4',
  'diffEditor.insertedTextBackground': '#2f5a3a', 'gitDecoration.addedResourceForeground': '#73bd79' },
getDefault: () => undefined, themeTokenColors: [
  { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#6A7282', fontStyle: 'italic' } },
  { scope: ['string', 'punctuation.definition.string'], settings: { foreground: '#A8C58D' } },
  { scope: ['keyword', 'storage.type', 'storage.modifier'], settings: { foreground: '#B6A5E8' } },
  { scope: 'entity.name.type', settings: { foreground: '#D8C38E' } }] };
const keys = ['workbench.colorCustomizations', 'editor.tokenColorCustomizations', 'editor.semanticTokenColorCustomizations'];

async function open(mode, pageId, stored = {}) {
  const writes = [], values = new Map(Object.entries(stored)), known = new Map([...keys.map(key => [key, {}]), ['editor.fontFamily', "'JetBrains Mono', monospace"], ['editor.fontSize', 13]]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.get(key) ?? known.get(key) }),
    getValue: key => values.get(key) ?? known.get(key),
    async updateValue(key, value) { writes.push([key, value === undefined ? undefined : JSON.parse(JSON.stringify(value))]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, colorTheme: theme });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: pageId });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const has = name => element => element.className?.split(' ').includes(name);
  const text = element => element.textContent || element.children.map(text).join('');
  const find = name => all().find(has(name));
  const rows = () => all().filter(has('rb-cs-row'));
  const names = () => rows().map(row => row.children[1].textContent);
  const event = { preventDefault() {}, stopPropagation() {} };
  const select = (...names) => { for (const [index, name] of names.entries()) {
    const row = rows().find(item => item.children[1].textContent === name);
    assert.ok(row, name);
    if (index < names.length - 1) { if (row.attributes.get('aria-expanded') === 'false') row.children[0].listeners.get('mousedown')(event); } else row.listeners.get('mousedown')(event);
  } };
  const checks = () => Object.fromEntries(all().filter(has('rb-cs-check')).map(label => [label.children[1].textContent, label.children[0]]));
  const state = () => Object.fromEntries(Object.entries(checks()).map(([name, box]) => [name, `${box.checked ? 'on' : 'off'}${box.disabled ? ' disabled' : ''}`]));
  const swatch = label => all().find(element => has('rb-cs-swatch')(element) && element.attributes.get('aria-label') === label);
  const tick = (label, on) => { const box = checks()[label]; assert.equal(box.disabled, false, label); box.checked = on; box.listeners.get('change')(); };
  const pick = (label, color) => { const picker = all().find(element => element.attributes.get('aria-label') === `Pick: ${label}`); assert.ok(picker, label); picker.value = color; picker.listeners.get('change')(); };
  const button = name => all().find(element => element.tag === 'button' && (element.textContent === name || element.attributes.get('aria-label') === name));
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  const tree = label => all().find(element => element.attributes.get('role') === 'treeitem' && element.attributes.get('aria-label') === label);
  const heading = () => find('rb-settings-heading').textContent;
  return { workbench, all, find, has, text, rows, names, select, checks, state, swatch, tick, pick, button, apply, tree, heading, writes, values, event };
}
const marks = (view, ...names) => names.map(name => view.state()[name]);

test('the pages and their rows are those of each original', () => {
  assert.equal(page.colorSchemePageOrder.java.length, 41);
  assert.equal(page.colorSchemePageOrder.database.length, 27);
  const java = page.buildColorScheme('java'), database = page.buildColorScheme('database');
  assert.ok(java.byId.has('Java: Errors and Warnings > Error') && !java.byId.has('General: Errors and Warnings > Error'));
  assert.ok(database.byId.has('General: Errors and Warnings > Error') && database.byId.has('SQL: Keyword') && !database.byId.has('Java: Keyword'));
  assert.equal(database.byId.get('Data Editor and Viewer: Data Grid > Error data').target.split(':')[0], 'General');
  assert.equal(java.byId.get('Data Editor and Viewer: Data Grid > Error data').target.split(':')[0], 'Java');
  // Every row that inherits names an attribute of its mode, and the names with separators of their own are read whole.
  for (const scheme of [java, database]) for (const [id, row] of scheme.byId) if (row.target) assert.ok(scheme.byId.has(row.target), `${id} -> ${row.target}`);
  assert.ok(java.byId.has("YAML: '|' block"));
  const keyword = java.byId.get('Java: Keyword');
  assert.equal(keyword.target, 'Language Defaults: Keyword');
  assert.deepEqual(keyword.marks.map(mark => [mark.checked, mark.enabled]), [[false, false], [false, false], [true, false], [false, false], [false, false], [false, false]]);
  assert.deepEqual(java.byId.get('General: Editor > Caret row').marks.map(mark => Number(mark.checked)), [0, 0, 0, 1, 0, 0]);
});

test('every live attribute and every piece of a preview names a recorded row', () => {
  const rows = new Set(['java', 'database'].flatMap(mode => [...page.buildColorScheme(mode).byId.keys()]));
  for (const [name, bindings] of Object.entries(page.schemeColorBindings)) for (const path of Object.keys(bindings)) assert.ok(rows.has(`${name}: ${path}`), `${name}: ${path}`);
  for (const path of Object.keys(page.schemeDefaultTokens)) assert.ok(rows.has(`Language Defaults: ${path}`), path);
  for (const [name, { rows: bindings }] of Object.entries(page.schemeLanguages)) for (const path of Object.keys(bindings)) assert.ok(rows.has(`${name}: ${path}`), `${name}: ${path}`);
  const java = page.buildColorScheme('java'), database = page.buildColorScheme('database');
  // = needs scopes in Language Defaults.
  for (const [name, { rows: bindings }] of Object.entries(page.schemeLanguages)) for (const path of Object.keys(bindings)) {
    const row = java.byId.get(`${name}: ${path}`) ?? database.byId.get(`${name}: ${path}`);
    assert.ok(row.scopes && (row.scopes.length || row.semantic.length), `${name}: ${path}`);
  }
  for (const [name, text] of Object.entries(page.colorSchemeSamples)) for (const line of text.split('\n')) for (const piece of page.schemeSamplePieces(line)) {
    if (piece.path) assert.ok(rows.has(`${name}: ${piece.path}`), `${name}: ${piece.path}`);
    else assert.doesNotMatch(piece.text, /::/, `${name}: ${line}`);
  }
  for (const [name, lines] of Object.entries(page.colorSchemeGutterSamples)) for (const [path] of lines) if (path) assert.ok(rows.has(`${name}: ${path}`), path);
  for (const pane of page.colorSchemeDiffSample) for (const [line, change, word] of pane) {
    if (change) assert.ok(rows.has(`Diff & Merge: Changed lines > ${change}`), change);
    if (word) assert.ok(line.includes(word), line);
  }
});

test('sample pieces keep braces and colons', () => {
  assert.deepEqual(page.schemeSamplePieces('a {{Braces::{}} {{Braces::}}}{{Colon:::}} b'), [{ text: 'a ' }, { path: 'Braces', text: '{' }, { text: ' ' },
    { path: 'Braces', text: '}' }, { path: 'Colon', text: ':' }, { text: ' b' }]);
  assert.deepEqual(page.schemeSamplePieces('{{Variable Braces::{{}}{{Environment Variable::shop}}{{Variable Braces::}}}}:'),
    [{ path: 'Variable Braces', text: '{{' }, { path: 'Environment Variable', text: 'shop' }, { path: 'Variable Braces', text: '}}' }, { text: ':' }]);
});

test('token rules resolve as the editor resolves them', () => {
  const rules = [{ scope: 'comment', settings: { foreground: '#111111', fontStyle: 'italic' } }, { scope: 'punctuation.definition.comment', settings: { foreground: '#222222' } },
    { scope: 'keyword', settings: { foreground: '#333333' } }, { scope: 'keyword, other', settings: { foreground: '#444444' } }, { scope: 'source.java keyword', settings: { foreground: '#555555' } }];
  assert.deepEqual(page.resolveSchemeStyle(rules, ['source.java', 'comment.line', 'punctuation.definition.comment']), { foreground: '#222222', fontStyle: 'italic' });
  assert.deepEqual(page.resolveSchemeStyle(rules, ['source.css', 'keyword.control']), { foreground: '#444444' });
  assert.deepEqual(page.resolveSchemeStyle(rules, ['source.java', 'keyword.control']), { foreground: '#555555' });
  assert.deepEqual(page.resolveSchemeStyle(rules, ['keywords']), {});
  assert.deepEqual(page.customTokenRules({ strings: '#aaaaaa', textMateRules: [{ scope: 'x', settings: {} }], '[Other]': { comments: '#bbbbbb' } }, 'Rocketbrain Dark').map(rule => rule.scope),
    [['string', 'meta.embedded.assembly'], 'x']);
  assert.equal(Math.round(page.contrastRatio('FFFFFF', '000000')), 21);
  assert.equal(page.mixColor('FF000080', '000000'), '800000'); assert.equal(page.mixColor('123456', '000000'), '123456');
});

test('Color Scheme links to its pages, which the tree lists in the original order', async () => {
  const view = await open('intellij', 'color-scheme:');
  assert.equal(view.heading(), 'Editor › Color Scheme');
  assert.deepEqual(view.all().filter(view.has('rb-settings-group-link')).map(link => link.textContent), page.colorSchemePageOrder.java);
  assert.equal(view.text(view.find('rb-cs-scheme')), 'Rocketbrain DarkTheme default');
  view.all().find(element => view.has('rb-settings-group-link')(element) && element.textContent === 'General').click();
  assert.equal(view.heading(), 'Editor › Color Scheme › General');
  view.button('Change IDE Theme…').click();
  assert.equal(view.heading(), 'Appearance & Behavior › Appearance');
  const database = await open('datagrip', 'color-scheme:');
  assert.deepEqual(database.all().filter(database.has('rb-settings-group-link')).map(link => link.textContent), page.colorSchemePageOrder.database);
});

test('a page opens folded with nothing selected, and the tree moves with the keyboard', async () => {
  const view = await open('intellij', 'color-scheme:General');
  assert.deepEqual(view.names(), ['Code', 'Editor', 'Hyperlinks', 'Line Coverage', 'Live Templates', 'Popups and Hints', 'Preview', 'Search Results', 'Text']);
  assert.equal(view.find('rb-cs-panel'), undefined);
  const key = name => view.find('rb-cs-tree').listeners.get('keydown')({ key: name, ...view.event });
  key('ArrowDown'); key('ArrowRight'); key('ArrowRight');
  const selected = () => view.rows().find(row => row.attributes.get('aria-selected') === 'true').children[1].textContent;
  assert.equal(selected(), 'Identifier under caret');
  key('ArrowLeft'); assert.equal(selected(), 'Code');
  key('ArrowLeft'); assert.equal(view.names().length, 9);
  key('End'); assert.equal(selected(), 'Text'); assert.equal(view.find('rb-cs-panel'), undefined);
});

test('a workbench color shows the theme\'s value and goes to the color customizations', async () => {
  const view = await open('intellij', 'color-scheme:General');
  view.select('Editor', 'Caret row');
  assert.deepEqual(marks(view, 'Bold', 'Italic', 'Foreground', 'Background', 'Error stripe mark', 'Effects'), ['off disabled', 'off disabled', 'off disabled', 'on', 'off disabled', 'off disabled']);
  assert.equal(view.swatch('Background').textContent, '2A2D34'); assert.equal(view.swatch('Foreground').disabled, true);
  view.pick('Background', '#102030');
  assert.equal(view.swatch('Background').textContent, '102030');
  await view.apply();
  assert.deepEqual(view.writes, [['workbench.colorCustomizations', { 'editor.lineHighlightBackground': '#102030' }]]);
  // Clearing the box takes the color away; checking it again gives the theme's back and leaves nothing to keep.
  view.tick('Background', false); assert.equal(view.state().Background, 'off'); assert.equal(view.swatch('Background').textContent, '');
  view.tick('Background', true); assert.equal(view.swatch('Background').textContent, '2A2D34');
  await view.apply();
  assert.deepEqual(view.writes.at(-1), ['workbench.colorCustomizations', undefined]);
});

test('a picked background keeps the transparency the theme draws it with', async () => {
  const view = await open('intellij', 'color-scheme:General', { 'workbench.colorCustomizations': { 'sideBar.background': '#111111' } });
  view.select('Code', 'Identifier under caret');
  assert.equal(view.swatch('Background').textContent, '33446680');
  view.pick('Background', '#ff0000');
  await view.apply();
  assert.deepEqual(view.writes, [['workbench.colorCustomizations', { 'sideBar.background': '#111111', 'editor.wordHighlightBackground': '#ff000080' }]]);
});

test('a Language Defaults color becomes a named token rule and a semantic rule, beside the user\'s own', async () => {
  const mine = { name: 'mine', scope: 'markup', settings: { foreground: '#010101' } };
  const view = await open('intellij', 'color-scheme:Language Defaults', { 'editor.tokenColorCustomizations': { comments: '#7C8594', textMateRules: [mine] } });
  view.select('Number');
  // Number has no color of its own in this theme, so its boxes are clear.
  assert.deepEqual(marks(view, 'Foreground', 'Effects', 'Background'), ['off', 'off', 'off disabled']);
  view.tick('Foreground', true); assert.equal(view.swatch('Foreground').disabled, false);
  view.pick('Foreground', '#ffaa00');
  view.tick('Bold', true);
  await view.apply();
  const stored = key => JSON.parse(JSON.stringify(view.values.get(key)));
  assert.deepEqual(stored('editor.tokenColorCustomizations'), { comments: '#7C8594', textMateRules: [mine,
    { name: 'Rocketbrain: Language Defaults > Number', scope: ['constant.numeric'], settings: { foreground: '#ffaa00', fontStyle: 'bold' } }] });
  assert.deepEqual(stored('editor.semanticTokenColorCustomizations'), { rules: { number: { foreground: '#ffaa00', bold: true, italic: false, underline: false, strikethrough: false } } });
  view.tick('Effects', true);
  const effect = view.find('rb-cs-effect');
  assert.equal(effect.value, '1'); assert.equal(effect.disabled, false);
  assert.deepEqual(effect.children.filter(option => !option.disabled).map(option => option.textContent), ['Underscored', 'Strikeout']);
  effect.value = '4'; effect.listeners.get('change')();
  await view.apply();
  assert.equal(stored('editor.tokenColorCustomizations').textMateRules[1].settings.fontStyle, 'bold strikethrough');
  // Back at the theme's values nothing of it stays.
  view.tick('Effects', false); view.tick('Bold', false); view.tick('Foreground', false);
  await view.apply();
  assert.deepEqual(stored('editor.tokenColorCustomizations'), { comments: '#7C8594', textMateRules: [mine] });
  assert.equal(view.values.has('editor.semanticTokenColorCustomizations'), false);
});

test('a language inherits from Language Defaults until its box is cleared, and the link goes there', async () => {
  const view = await open('intellij', 'color-scheme:Java');
  view.select('Keyword');
  assert.deepEqual(marks(view, 'Foreground', 'Inherit values from:'), ['on disabled', 'on']);
  assert.equal(view.swatch('Foreground').textContent, 'B6A5E8'); assert.equal(view.swatch('Foreground').disabled, true);
  view.tick('Inherit values from:', false);
  assert.equal(view.state().Foreground, 'on'); assert.equal(view.swatch('Foreground').disabled, false);
  view.pick('Foreground', '#cc7832');
  await view.apply();
  const rule = view.values.get('editor.tokenColorCustomizations').textMateRules[0];
  assert.equal(rule.name, 'Rocketbrain: Java > Keyword'); assert.ok(rule.scope.includes('source.java keyword.control')); assert.ok(rule.scope.every(scope => scope.startsWith('source.java ')));
  assert.deepEqual(Object.keys(view.values.get('editor.semanticTokenColorCustomizations').rules), ['keyword:java', 'modifier:java']);
  view.tick('Inherit values from:', true);
  assert.equal(view.swatch('Foreground').textContent, 'B6A5E8');
  await view.apply();
  assert.equal(view.values.has('editor.tokenColorCustomizations'), false);
  view.button('Keyword').click();
  assert.equal(view.heading(), 'Editor › Color Scheme › Language Defaults');
  assert.equal(view.rows().find(row => row.attributes.get('aria-selected') === 'true').children[1].textContent, 'Keyword');
});

test('an attribute made to inherit follows its source', async () => {
  const view = await open('intellij', 'color-scheme:Language Defaults');
  view.select('Classes', 'Class name');
  assert.equal(view.state()['Inherit values from:'], 'off'); assert.equal(view.swatch('Foreground').textContent, 'D8C38E');
  view.tick('Inherit values from:', true);
  assert.equal(view.state()['Inherit values from:'], 'on'); assert.equal(view.state().Foreground, 'off disabled');
  view.select('Identifiers', 'Default');
  view.tick('Foreground', true); view.pick('Foreground', '#eeeeee');
  view.select('Class name');
  assert.equal(view.swatch('Foreground').textContent, 'EEEEEE');
  await view.apply();
  const names = view.values.get('editor.tokenColorCustomizations').textMateRules.filter(rule => !rule.name.endsWith(' (kept)')).map(rule => [rule.name, rule.settings.foreground]);
  assert.deepEqual(JSON.parse(JSON.stringify(names)).sort(), [['Rocketbrain: Language Defaults > Classes > Class name (inherited)', '#eeeeee'], ['Rocketbrain: Language Defaults > Identifiers > Default', '#eeeeee']]);
});

// Found in the installed 0.288.0: @Checked, @param and package names took the color, the bold and the underline of Keyword.
test('a changed attribute leaves the ones under its scopes that do not inherit from it as they were', async () => {
  const view = await open('intellij', 'color-scheme:Language Defaults');
  view.select('Keyword');
  view.pick('Foreground', '#ffb020'); view.tick('Bold', true);
  const piece = text => view.all().find(element => view.has('rb-cs-piece')(element) && view.text(element) === text) ?? view.all().find(element => view.has('rb-cs-part')(element) && view.text(element) === text);
  assert.equal(page.resolveSchemeStyle([{ scope: 'storage.type', settings: { foreground: '#111111' } }], ['storage.type.annotation']).foreground, '#111111');
  await view.apply();
  const saved = () => JSON.parse(JSON.stringify(view.values.get('editor.tokenColorCustomizations').textMateRules));
  const style = (...scopes) => { const { foreground, fontStyle } = page.resolveSchemeStyle([...theme.themeTokenColors, ...saved()], scopes); return [foreground?.toLowerCase(), fontStyle ?? '']; };
  assert.deepEqual(style('source.java', 'storage.modifier.java'), ['#ffb020', 'bold']);
  assert.deepEqual(style('source.java', 'storage.type.primitive.java'), ['#ffb020', 'bold'], 'void and int are keywords');
  assert.deepEqual(style('source.java', 'storage.type.annotation.java'), ['#b6a5e8', ''], 'the color the theme gives it through storage.type');
  assert.deepEqual(style('source.java', 'comment.block.javadoc.java', 'keyword.other.documentation.javadoc.java'), ['#b6a5e8', '']);
  assert.deepEqual(style('source.java', 'storage.modifier.package.java'), ['#b6a5e8', '']);
  assert.deepEqual(style('source.java', 'storage.type.java'), ['#b6a5e8', ''], 'a class name');
  assert.ok(piece('class'));
  // The kept rules do not mark other pages, and go with the rule that needed them.
  assert.equal(view.button('Revert changes'), undefined);
  view.pick('Foreground', '#b6a5e8'); view.tick('Bold', false);
  await view.apply();
  assert.equal(view.values.has('editor.tokenColorCustomizations'), false);
});

test('an attribute Rocketbrain cannot draw keeps the recorded options, off', async () => {
  const view = await open('intellij', 'color-scheme:Kotlin');
  view.select('Keywords', 'Keyword');
  assert.ok(Object.values(view.state()).every(state => state.endsWith('disabled')));
  assert.deepEqual(marks(view, 'Foreground', 'Inherit values from:'), ['on disabled', 'on disabled']);
  assert.equal(view.swatch('Foreground').textContent, 'B6A5E8');
  view.select('Semantic highlighting');
  assert.deepEqual(view.all().filter(view.has('rb-cs-semantic-color')).map(row => row.children[0].textContent), [1, 2, 3, 4, 5].map(index => `Color #${index}`));
  const scopes = await open('intellij', 'color-scheme:By Scope');
  assert.deepEqual(scopes.names(), ['All', 'Markdown', 'Non-Project Files', 'Open Files', 'Production', 'Project Files', 'Scratches and Consoles', 'Tests']);
  scopes.button('Manage Scopes…').click();
  assert.equal(scopes.heading(), 'Appearance & Behavior › Scopes');
});

test('Diff & Merge opens at Changed with Important, Ignored and Error stripe mark', async () => {
  const view = await open('intellij', 'color-scheme:Diff & Merge');
  assert.deepEqual(view.names(), ['Changed lines', 'Changed', 'Conflict', 'Deleted', 'Inserted', 'Folded unchanged fragments']);
  view.select('Inserted');
  assert.deepEqual(['Important', 'Ignored', 'Error stripe mark'].map(label => [view.swatch(label).textContent, view.swatch(label).disabled]), [['2F5A3A', false], ['', false], ['', false]]);
  assert.equal(view.all().filter(view.has('rb-cs-diff-pane')).length, 3);
  view.pick('Important', '#114422');
  await view.apply();
  assert.deepEqual(view.writes, [['workbench.colorCustomizations', { 'diffEditor.insertedTextBackground': '#114422' }]]);
});

test('a click in the preview selects its attribute and the preview follows the pending colors', async () => {
  const view = await open('intellij', 'color-scheme:Java');
  const piece = text => view.all().find(element => element.className === 'rb-cs-piece' && element.textContent === text);
  piece('@Stored').click();
  assert.equal(view.rows().find(row => row.attributes.get('aria-selected') === 'true').children[1].textContent, 'Annotation name');
  view.tick('Inherit values from:', false); view.tick('Foreground', true); view.pick('Foreground', '#bbb529');
  assert.equal(piece('@Stored').style.color, '#BBB529');
});

test('only the changed page is marked, Revert changes is its own, and Restore Defaults takes every color out', async () => {
  const view = await open('intellij', 'color-scheme:Console Colors', { 'workbench.colorCustomizations': { 'editorError.foreground': '#ff0000' } });
  view.select('ANSI colors', 'Blue');
  assert.equal(view.state()['Inherit values from:'], 'off');
  view.pick('Foreground', '#0000ff');
  const revert = () => view.button('Revert changes');
  assert.ok(revert());
  view.tree('Editor > Color Scheme > Java').click();
  assert.equal(Boolean(revert()), false);
  view.tree('Editor > Color Scheme > Console Colors').click();
  revert().click();
  assert.equal(view.swatch('Foreground').textContent, '3993D4');
  assert.equal(view.button('Apply').disabled, true);
  view.button('Show Scheme Actions').click();
  const items = view.all().filter(element => element.attributes.get('role') === 'menuitem');
  assert.deepEqual(items.map(item => [item.textContent, item.disabled]), [['Duplicate…', true], ['Restore Defaults', false], ['Export', true], ['Import Scheme', true]]);
  items[1].click();
  await view.apply();
  assert.deepEqual(view.writes, [['workbench.colorCustomizations', undefined]]);
});

test('File Status Colors counts only its own colors as changes', async () => {
  const view = await open('intellij', 'color-scheme:General');
  view.select('Editor', 'Caret row'); view.pick('Background', '#102030');
  view.tree('Version Control > File Status Colors') ?? view.tree('Version Control').children[0].listeners.get('click')({ stopPropagation() {}, preventDefault() {} });
  view.tree('Version Control > File Status Colors').click();
  assert.equal(Boolean(view.button('Revert changes')), false);
});

test('a low contrast has a note, except on VCS and Code Review', async () => {
  const java = await open('intellij', 'color-scheme:Language Defaults');
  java.select('Comments', 'Line comment');
  assert.match(java.text(java.find('rb-cs-contrast')), /^The contrast is 3\.\d:1\. /u);
  java.select('Keyword'); assert.equal(java.find('rb-cs-contrast'), undefined);
  const vcs = await open('intellij', 'color-scheme:VCS', { 'workbench.colorCustomizations': { 'editorGutter.addedBackground': '#d7dce5' } });
  vcs.select('Editor Gutter', 'Added lines');
  assert.equal(vcs.swatch('Background').textContent, 'D7DCE5'); assert.equal(vcs.find('rb-cs-contrast'), undefined);
});

test('the font pages are off and lead to Font and Reader Mode', async () => {
  const view = await open('intellij', 'color-scheme:Console Font');
  assert.ok(Object.values(view.state()).every(state => state.endsWith('disabled')));
  assert.equal(view.text(view.find('rb-cs-font-use')), 'Use console font instead of thedefault(JetBrains Mono,13)');
  view.button('Reader mode').click(); assert.equal(view.heading(), 'Editor › Reader Mode');
  const other = await open('datagrip', 'color-scheme:Color Scheme Font');
  other.button('default').click(); assert.equal(other.heading(), 'Editor › Font');
});

const runtime = browserRuntime();
test('the scheme row, the tree, the options and the preview are where the originals have them', { skip: runtime.skip }, async t => {
  const stylesheet = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 900, height: 700 } });
  // The content of the originals' 900 x 700 dialog is 571 px wide.
  const draw = async (id, ...names) => {
    await tab.setContent('<main class="monaco-workbench rb-workbench vs-dark" style="font: 13px sans-serif"><div class="rb-settings-dialog" style="width: 615px; height: 600px; display: flex"><div class="rb-settings-content-pane"><div class="rb-settings-content"></div></div></div></main>');
    await tab.addStyleTag({ content: stylesheet });
    return tab.evaluate(([source, id, names, theme]) => {
      const content = document.querySelector('.rb-settings-content');
      const host = { element: (tag, className) => Object.assign(document.createElement(tag), { className }) };
      const pages = new Function(source + '; return createColorSchemePages;')()(host, { content, mode: () => 'java', value: () => undefined, stage() {}, saved: () => undefined,
        themeName: () => theme.settingsId, themeColor: key => theme.colorMap[key], themeRules: () => theme.themeTokenColors, openPage() {} });
      pages.render('color-scheme:' + id);
      const press = element => element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      names.forEach((name, index) => { const row = [...content.querySelectorAll('.rb-cs-row')].find(item => item.children[1].textContent === name); press(index < names.length - 1 ? row.children[0] : row); });
      const box = element => { const b = element.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
      const one = selector => { const element = content.querySelector(selector); return element ? box(element) : undefined; };
      return { header: one('.rb-cs-header'), scheme: one('.rb-cs-scheme'), tree: one('.rb-cs-tree'), panel: one('.rb-cs-panel'), effect: one('.rb-cs-effect'), inherit: one('.rb-cs-inherit'), preview: one('.rb-cs-preview'), content: box(content),
        rows: [...content.querySelectorAll('.rb-cs-row')].map(box), swatches: [...content.querySelectorAll('.rb-cs-swatch')].map(box), boxes: [...content.querySelectorAll('.rb-cs-panel input[type=checkbox]')].map(box) };
    }, [code, id, names, { ...theme, getDefault: undefined }]);
  };
  // orig-idea/cs-general-0288.png: the line 4 px under the scheme, the tree 10 px under the line and 222 px high, the preview 8 px under it.
  const folded = await draw('General');
  assert.equal(folded.scheme.height, 28); assert.equal(folded.tree.top - folded.scheme.bottom, 13);
  assert.equal(folded.tree.height, 222); assert.equal(folded.preview.top - folded.tree.bottom, 8); assert.equal(folded.panel, undefined);
  assert.equal(folded.rows[1].top - folded.rows[0].top, 24);
  // orig-idea/cs-java-class-0288.png: the tree is 311 px wide and the options 15 px from it; the four swatches are 40 px apart.
  const java = await draw('Java', 'Classes and Interfaces', 'Class');
  assert.equal(java.tree.width, 311); assert.equal(java.panel.left - java.tree.right, 15);
  assert.deepEqual(java.swatches.map(item => [item.width, item.height, item.top - java.swatches[0].top]), [[63, 28, 0], [63, 28, 40], [63, 28, 80], [63, 28, 120]]);
  const middle = item => (item.top + item.bottom) / 2 - java.tree.top;
  assert.deepEqual(java.boxes.map(item => Math.round(middle(item))), [24, 24, 57, 97, 137, 177, 273]);
  assert.equal(Math.round(middle(java.effect)), 218); assert.equal(java.effect.width, 141);
  assert.equal(java.tree.height >= 358, true); assert.equal(java.preview.bottom <= java.content.bottom, true);
  // orig-idea/cs-debugger-0288.png: without a preview the tree reaches the bottom. orig-idea/cs-diff-changed-0288.png: a wider tree.
  const debug = await draw('Debugger', 'Breakpoint line');
  assert.equal(debug.preview, undefined); assert.equal(debug.content.bottom - debug.tree.bottom, 16);
  const diff = await draw('Diff & Merge');
  assert.equal(diff.tree.width, 373); assert.equal(diff.tree.height, 222); assert.equal(diff.swatches[1].top - diff.swatches[0].top, 39);
});
