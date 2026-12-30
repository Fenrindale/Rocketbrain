'use strict';

// Editor > General > Editor Tabs: extension, folder, mark, tooltip and order of the tabs, as IntelliJ IDEA 2026.3 has them
// (docs/desktop-05510-editor-tabs.md, desktop/workbench/rocketbrainTabText.ts, desktop/editor-tab-text.cjs). With a checkout of the pinned
// Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the patch is laid over the real control of the tabs.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { patchTabText } = require('../desktop/editor-tab-text.cjs');
const { patchSourceTabs, tabsPath } = require('../desktop/editor-tab-side-placement.cjs');
const { patchEditorTabs } = require('../desktop/file-color-rows.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
const registered = [], commands = new Map();
class Store { constructor() { this.items = []; } add(item) { this.items.push(item); return item; } dispose() { for (const item of this.items.splice(0)) item.dispose(); } }
class Emitter { constructor() { this.heard = []; this.event = listener => { this.heard.push(listener); return { dispose: () => { this.heard = this.heard.filter(item => item !== listener); } }; }; } fire(value) { for (const listener of this.heard) listener(value); } }
/** What the module takes from the workbench. */
const given = { Disposable: class { constructor() { this.store = new Store(); } _register(item) { return this.store.add(item); } dispose() { this.store.dispose(); } }, DisposableStore: Store, Emitter,
  DisposableMap: class { constructor() { this.map = new Map(); } set(key, value) { this.map.get(key)?.dispose(); this.map.set(key, value); } deleteAndDispose(key) { this.map.get(key)?.dispose(); this.map.delete(key); } dispose() { for (const value of this.map.values()) value.dispose(); } },
  RunOnceScheduler: class { constructor(run) { this.run = run; } schedule() { clearTimeout(this.timer); this.timer = setTimeout(this.run, 0); } dispose() { clearTimeout(this.timer); } },
  EditorsOrder: { MOST_RECENTLY_ACTIVE: 0, SEQUENTIAL: 1 }, GroupModelChangeKind: { EDITOR_OPEN: 4, EDITOR_CLOSE: 5, EDITOR_LABEL: 8, EDITOR_STICKY: 11, EDITOR_ACTIVE: 7 }, WorkbenchPhase: { AfterRestored: 3 },
  CommandsRegistry: { registerCommand: (id, run) => commands.set(id, run) }, registerWorkbenchContribution2: (...args) => registered.push(args), IConfigurationService: () => {}, IEditorGroupsService: () => {} };
const own = path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTabText.ts'), module_ = { exports: {} };
Function('module', 'exports', 'require', esbuild.buildSync({ entryPoints: [own], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['../../*', '../common/*', '../services/*'],
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } } }).outputFiles[0].text)(module_, module_.exports, () => given);
const { EditorTabOrder, noTabTip, onTabTips, sortTabs, sortedTabs, tabTextKeys, tabTextOptions, tabTextsOf, tabTip, tabTips, withoutExtension } = module_.exports;

const all = { extension: true, folder: true, modified: false, path: true, sorted: false };
/** An editor of a file of the project, by its path in it. */
const file = name => ({ resource: { path: `/c:/shop/${name}` }, getName: () => name.split('/').at(-1), getDescription: () => name.split('/').slice(0, -1).join('\\') });
const texts = (names, options) => tabTextsOf(names.map(name => typeof name === 'string' ? file(name) : name), { ...all, ...options });

test('files of one name get as many folders as it takes, the others none', () => {
  assert.deepEqual(texts(['src/shop/Order.java', 'src/store/Order.java', 'notes.md']), ['shop\\Order.java', 'store\\Order.java', 'notes.md']);
  assert.deepEqual(texts(['one/data.txt', 'two/data.txt', 'deep/one/data.txt']), ['one\\data.txt', 'two\\data.txt', 'deep\\one\\data.txt']);
  // The case of a name counts. A file at the top of the project has no folder to show.
  assert.deepEqual(texts(['bravo.txt', 'one/Bravo.txt']), ['bravo.txt', 'Bravo.txt']); assert.deepEqual(texts(['data.txt', 'one/data.txt']), ['data.txt', 'one\\data.txt']);
  // One file in two tabs is not two files.
  assert.deepEqual(texts(['one/data.txt', 'one/data.txt']), ['data.txt', 'data.txt']); assert.deepEqual(texts(['one/data.txt', 'one/data.txt', 'two/data.txt']), ['one\\data.txt', 'one\\data.txt', 'two\\data.txt']);
  assert.deepEqual(texts(['src/shop/Order.java', 'src/store/Order.java'], { folder: false }), ['Order.java', 'Order.java']);
});

test('without the extension the last one goes, and the folder stays', () => {
  assert.deepEqual(['Order.java', 'archive.tar.gz.txt', '.env', '.gitignore', 'Makefile', 'a.'].map(withoutExtension), ['Order', 'archive.tar.gz', '.env', '.gitignore', 'Makefile', 'a']);
  assert.deepEqual(texts(['src/shop/Order.java', 'src/store/Order.java', 'notes.md'], { extension: false }), ['shop\\Order', 'store\\Order', 'notes']);
  // The names decide with their extensions: these two are not of one name.
  assert.deepEqual(texts(['one/data.txt', 'two/data.csv'], { extension: false }), ['data', 'data']);
  // A console and a comparison have a name of their own.
  const console_ = { ...file('query.sql'), getName: () => 'query.v2 [Books]' }; assert.deepEqual(texts([console_], { extension: false }), ['query.v2 [Books]']);
});

test('the folder of a query console, the id of its data source, is not shown', () => {
  const id = '/c:/data/query-consoles/21a79717-53b0-4d7b-8671-13530594ab25/', at = (folder, name = 'console.sql') => ({ resource: { path: id + folder + name }, getName: () => name, getDescription: () => 'C:\\data\\query-consoles\\21a79717-53b0-4d7b-8671-13530594ab25' });
  assert.deepEqual(texts([at(''), at('')]), ['console.sql', 'console.sql']); assert.deepEqual(texts([at('old/'), at('new/')]), ['old\\console.sql', 'new\\console.sql']);
});

test('the settings start as in the original', () => {
  assert.deepEqual(tabTextOptions(() => undefined), all); const properties = require('../package.json').contributes.configuration.properties;
  assert.deepEqual(Object.values(tabTextKeys).map(key => [properties[key].default, properties[key].scope]), [[true, 'application'], [true, 'application'], [false, 'application'], [true, 'application'], [false, 'application']]);
  assert.deepEqual(tabTextOptions(key => properties[key].default), all);
});

/** A group of tabs, with the rule of Code OSS that a preview tab that is moved stays for good. */
function groupOf(names, { sticky = 0, preview } = {}) {
  const list = names.map(file), changed = new Emitter(), group = { id: 1, stickyCount: sticky, preview: preview === undefined ? undefined : list[preview], moves: 0, onDidModelChange: changed.event, getEditors: () => [...list], isPinned: editor => editor !== group.preview,
    moveEditor(editor, target, { index }) { assert.equal(target, group); group.moves++; if (editor === group.preview) group.preview = undefined; list.splice(list.indexOf(editor), 1); list.splice(index, 0, editor); },
    open(name, at = list.length) { list.splice(at, 0, file(name)); changed.fire({ kind: given.GroupModelChangeKind.EDITOR_OPEN }); }, fire: changed, shown: () => tabTextsOf(list, all) };
  return group;
}

test('sorted tabs stand by their texts without the case, those that are pinned in front', () => {
  const names = ['notes.md', 'src/shop/Order.java', 'Makefile', '.gitignore', 'one/data.txt', 'deep/one/data.txt', 'alpha.txt', 'Apple.java', '.env', 'src/store/Order.java'], group = groupOf(names);
  sortTabs(group, all);
  assert.deepEqual(group.shown(), ['.env', '.gitignore', 'alpha.txt', 'Apple.java', 'deep\\one\\data.txt', 'Makefile', 'notes.md', 'one\\data.txt', 'shop\\Order.java', 'store\\Order.java']);
  assert.equal(sortTabs(group, all), 0); assert.deepEqual(sortedTabs(['c', 'b', 'a', 'B'], 2), [1, 0, 2, 3]);
  const pinned = groupOf(['z.txt', 'y.txt', 'b.txt', 'a.txt'], { sticky: 2 }); sortTabs(pinned, all); assert.deepEqual(pinned.shown(), ['y.txt', 'z.txt', 'a.txt', 'b.txt']);
});

test('a preview tab comes to its place without being kept', () => {
  for (const [names, preview] of [[['b.txt', 'c.txt', 'a.txt'], 2], [['c.txt', 'a.txt', 'b.txt'], 0], [['d.txt', 'b.txt', 'c.txt', 'a.txt'], 1], [['a.txt', 'b.txt'], 1]]) {
    const group = groupOf(names, { preview }); sortTabs(group, all); assert.deepEqual(group.shown(), [...names].sort()); assert.ok(group.preview, `${names} keeps its preview`);
  }
});

test('the order is kept while the setting is on, and left as it is when it is turned off', async t => {
  const settings = { [tabTextKeys.sorted]: false }, changed = new Emitter(), added = new Emitter(), removed = new Emitter(), one = groupOf(['b.txt', 'a.txt']), two = Object.assign(groupOf(['d.txt', 'c.txt']), { id: 2 }), settle = () => new Promise(resolve => setTimeout(resolve, 10));
  const groups = { groups: [one], onDidAddGroup: added.event, onDidRemoveGroup: removed.event }, order = new EditorTabOrder(groups, { getValue: key => settings[key], onDidChangeConfiguration: changed.event }); t.after(() => order.dispose());
  const set = async value => { settings[tabTextKeys.sorted] = value; changed.fire({ affectsConfiguration: key => key === tabTextKeys.sorted }); await settle(); };
  await settle(); assert.deepEqual(one.shown(), ['b.txt', 'a.txt']);
  await set(true); assert.deepEqual(one.shown(), ['a.txt', 'b.txt']); one.open('Aa.txt'); await settle(); assert.deepEqual(one.shown(), ['a.txt', 'Aa.txt', 'b.txt']);
  // A tab the user drags stays there until the next file is opened.
  one.moveEditor(one.getEditors()[2], one, { index: 0 }); one.fire.fire({ kind: 10 }); await settle(); assert.deepEqual(one.shown(), ['b.txt', 'a.txt', 'Aa.txt']); one.open('0.txt'); await settle(); assert.deepEqual(one.shown(), ['0.txt', 'a.txt', 'Aa.txt', 'b.txt']);
  groups.groups.push(two); added.fire(two); await settle(); assert.deepEqual(two.shown(), ['c.txt', 'd.txt']);
  await set(false); one.open('00.txt'); await settle(); assert.deepEqual(one.shown(), ['0.txt', 'a.txt', 'Aa.txt', 'b.txt', '00.txt']); removed.fire(two);
  assert.deepEqual([registered.length, registered[0][1], registered[0][2]], [1, EditorTabOrder, given.WorkbenchPhase.AfterRestored]);
});

test('the pointer over a table with a shortened name tells the whole one', () => {
  let told = 0; onTabTips(() => { told++; }); const tab = name => ({ getName: () => name });
  assert.equal(tabTip(tab('x21_abcde…hijklmnopq')), undefined); commands.get('rocketbrain.desktop.tableTabTips')(undefined, [['x21_abcde…hijklmnopq', 'x21_abcdefghijklmnopq'], ['bad'], 5]);
  assert.deepEqual([told, tabTip(tab('x21_abcde…hijklmnopq')), tabTip(tab('stock'))], [1, 'x21_abcdefghijklmnopq', undefined]); assert.equal(tabTips('x').size, 0);
});

test('the control of the tabs asks these rules, and the build lays the patch over the two others of that file', real, () => {
  const before = patchEditorTabs(patchSourceTabs(fs.readFileSync(path.join(checkout, tabsPath), 'utf8').replaceAll('\r\n', '\n'))), after = patchTabText(before);
  assert.match(after, /writeTabTexts\(labels, labels\.map\(label => tabFileName\(label\.editor\)\), this\.rocketbrainTabOptions\);\n\t\t\tthis\.shortenTabLabels\(labels\.filter\(label => label\.forceDescription\)\);/u);
  assert.match(after, /title: this\.rocketbrainTabOptions\.path \? tabTip\(editor\) \?\? this\.getHoverTitle\(editor\) : noTabTip,/u);
  // The label of Code OSS puts the path into an empty title, and the hover shows nothing for this one.
  const read = name => fs.readFileSync(path.join(checkout, 'src/vs', name), 'utf8').replaceAll('\r\n', '\n'), labels = read('workbench/browser/labels.ts'), hover = read('platform/hover/browser/updatableHoverWidget.ts');
  assert.match(labels, /\(!this\.options\?\.title\)\n\s+\|\| \(\(typeof this\.options\.title !== 'string'\) && !this\.options\.title\.markdownNotSupportedFallback\)/u); assert.match(labels, /typeof iconLabelOptions\.title\?\.markdown === 'string'/u);
  assert.match(hover, /managedContent = content\.markdown \?\? content\.markdownNotSupportedFallback;/u); assert.match(hover, /if \(isMarkdownString\(content\)\) \{\n\s+return !!content\.value;/u);
  assert.deepEqual([Boolean(noTabTip.markdownNotSupportedFallback), typeof noTabTip.markdown, Boolean(noTabTip.markdown.value)], [true, 'object', false]);
  assert.match(after, /classList\.add\('dirty'\);\n\t\t\ttabContainer\.classList\.toggle\('rb-mark-modified', this\.rocketbrainTabOptions\.modified\);/u);
  assert.match(after, /if \(affectsTabText\(event\)\) \{\n\t\t\t\tthis\.computeTabLabels\(\);\n\t\t\t\tthis\.redraw\(\);/u); assert.throws(() => patchTabText(after), /missing or repeated/u);
  esbuild.transformSync(after, { loader: 'ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } });
});

test('the build knows the module and the patch', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), build = read('desktop/patch-workbench.cjs');
  assert.match(build, /const debugModules = \[.*'TabText'/u); assert.match(build, /patchTabText\(patchEditorTabs\(patchEditorSideTabsSource\(sideTabs\)\)\)/u); assert.ok(read('scripts/source-patch-manifest.cjs').includes("'rocketbrainTabText.ts'"));
  // The dot shows only with the setting: every rule that hides it leaves the marked tabs alone.
  const css = read('desktop/workbench/rocketbrainWorkbench.css').split('\n').filter(line => /\.tabs-container > \.tab[^{]*\.dirty/u.test(line)); assert.ok(css.length >= 7); for (const line of css) assert.ok(line.includes('rb-mark-modified'), line);
});
