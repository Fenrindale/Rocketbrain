'use strict';

// The rows of Advanced Settings and System Settings that belong to the window (desktop/workbench/rocketbrainAdvancedSettings.ts,
// docs/desktop-05940-advanced-settings.md): the settings behind them, what they store, declarations in the same tab or in the main window,
// README.md at the first start, saving while nobody works, closed rows of Project and the banner about long lines.
// What the editor itself does with them is in editor-extras.test.js.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { all, own, shared, configurationOf } = require('./helpers/advanced-settings');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { collapsing, patchTreeCollapse } = require('../desktop/tree-key-selection.cjs');
const { existingProjectDirectoryUri } = require('../src/java/project-directory-default');

const loose = `Registry: { as: () => ({ registerConfiguration() {} }) }, registerWorkbenchContribution2() {}, WorkbenchPhase: {}, Disposable: class {}, DisposableStore: class {}, StorageScope: {}, tabMarks: {}, linePastes: {}, signNames: {}, EditorOption: {},
  ${['IConfigurationService', 'IWorkbenchLayoutService', 'IEditorService', 'IEditorGroupsService', 'ICodeEditorService', 'IStorageService', 'IWorkspaceContextService', 'IFileService'].map(name => `${name}() {}`).join(', ')}`;
let made;
test.before(async () => { made = new Function(`${await workbenchBundle("export * from './rocketbrainAdvancedSettings'; export { createSettingsPages } from './rocketbrainSettingsCatalog';", 'made', { loose })}; return made;`)(); });

test('each setting is registered with the value the originals start with, and the profile gives Code OSS theirs', () => {
  const nodes = made.advancedSettingNodes; assert.deepEqual(Object.fromEntries(Object.entries(nodes).map(([key, node]) => [key, node.default])), own);
  for (const [key, node] of Object.entries(nodes)) { assert.equal(node.type, typeof node.default, key); assert.equal(node.scope, 1, `${key} belongs to the application`); assert.ok(node.description.length > 20, key); if (node.enum) assert.ok(node.enum.includes(node.default), key); }
  const profile = require('../desktop/extension-profile.cjs'), text = require('node:fs').readFileSync(require.resolve('../desktop/extension-profile.cjs'), 'utf8'); assert.ok(profile);
  // The four that are not here have these values in Code OSS already.
  const usual = ['editor.emptySelectionClipboard', 'editor.renderControlCharacters', 'editor.smartSelect.selectLeadingAndTrailingWhitespace', 'files.simpleDialog.enable'];
  for (const [key, value] of Object.entries(shared)) if (!usual.includes(key)) assert.ok(text.includes(`'${key}': ${JSON.stringify(value).replaceAll('"', "'")},`), key);
});

const open = async (product, user = new Map(), page = 'advanced-settings') => {
  const workbench = createWorkbench(product, false, 1, [], { configurationService: configurationOf(user) });
  const below = element => element.children.flatMap(child => [child, ...below(child)]), items = () => below(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const field = label => items().find(element => element.attributes.get('aria-label') === label), button = label => items().find(element => element.tag === 'button' && element.textContent === label);
  const set = (label, value) => { const control = field(label); if (typeof value === 'boolean') { control.checked = value; control.listeners.get('change')(); } else { control.value = value; control.listeners.get(control.tag === 'select' ? 'change' : 'input')(); } };
  return { workbench, items, field, button, set, apply: async () => { button('Apply').click(); await flush(); await flush(); } };
};

test('the rows show the values of the originals and can be changed, in both modes', async () => {
  for (const product of ['datagrip', 'intellij']) {
    const { field } = await open(product), shown = label => { const control = field(label); assert.ok(control, label); assert.equal(control.disabled, false, label); return control.type === 'checkbox' ? control.checked : control.value; };
    assert.deepEqual(["Don't copy/cut the current line when invoking the Copy or Cut action with no selection", 'Show zoom indicator', 'Move caret down after Comment with Line Comment action', 'Open declaration source in the same tab',
      "Perform 'Maximize Editor' / 'Normalize Splits' with double-click on editor tab", 'Equalize proportions in nested splits', 'Typeahead', 'Use native file chooser dialog on Windows/macOS', 'Cyclic scrolling in lists and trees', 'Always show tool window header icons',
      'Move focus to editor when Enter is pressed', 'Enable Scratches and Consoles in the Project view'].map(shown), [false, true, true, false, false, false, true, true, true, false, true, true]);
    assert.deepEqual(['When pasting a line copied with no selection', 'Tab character rendering', "Line number's font delta", 'Force soft wrap in documents with lines longer than', 'Terminal scrollback buffer size', 'Typeahead latency threshold'].map(label => String(shown(label))),
      ['above', 'line', '-1', '100000', '5000', '100']);
  }
});

test('a row stores what its setting means, also where the setting says the opposite', async () => {
  const user = new Map(), { set, apply, field, button } = await open('intellij', user);
  set("Don't copy/cut the current line when invoking the Copy or Cut action with no selection", true); set('Use native file chooser dialog on Windows/macOS', false); set('Equalize proportions in nested splits', true); set('Typeahead', false);
  set("Perform 'Maximize Editor' / 'Normalize Splits' with double-click on editor tab", true); set('Tab character rendering', 'arrow'); set("Line number's font delta", '-3'); set('Terminal scrollback buffer size', '0'); await apply();
  assert.deepEqual(Object.fromEntries(user), { 'editor.emptySelectionClipboard': false, 'files.simpleDialog.enable': true, 'workbench.editor.splitSizing': 'distribute', 'terminal.integrated.localEchoEnabled': 'off',
    'workbench.editor.doubleClickTabToToggleEditorGroupSizes': 'maximize', 'rocketbrain.editor.tabCharacter': 'arrow', 'rocketbrain.editor.lineNumberFontDelta': -3, 'terminal.integrated.scrollback': 0 });
  // What does not fit stays on the page.
  set("Line number's font delta", '-50'); await apply(); assert.equal(user.get('rocketbrain.editor.lineNumberFontDelta'), -3); button('Cancel').click();
  const again = await open('intellij', user); assert.deepEqual(["Don't copy/cut the current line when invoking the Copy or Cut action with no selection", 'Use native file chooser dialog on Windows/macOS', 'Typeahead'].map(label => again.field(label).checked), [true, false, false]); assert.ok(field);
});

test('every setting has a row in the mode it is for', () => {
  const pages = made.createSettingsPages(new Proxy({}, { get: (_, name) => String(name) })).filter(page => /^(?:advanced|system)-settings/u.test(page.id)), keysOf = mode => new Set(pages.filter(page => !page.mode || page.mode === mode).flatMap(page => page.fields.filter(field => !field.mode || field.mode === mode).map(field => field.key)));
  const java = keysOf('java'), database = keysOf('database'), missing = keys => Object.keys(all).filter(key => !keys.has(key));
  // The banner is turned off by its own link, and each mode has its own project directory.
  assert.deepEqual(missing(java), ['rocketbrain.editor.showLongLinesBanner', 'rocketbrain.datagrip.newProject.defaultParent']); assert.deepEqual(missing(database), ['rocketbrain.editor.showLongLinesBanner', 'rocketbrain.http.requestsLogLimit', 'rocketbrain.java.codeVision.minimumUsages']);
});

test('a double-click on a tab hides the tool windows and, when it is on, maximizes the pane among several', async () => {
  const user = new Map(), started = [], label = 'workbench.action.toggleMaximizeEditorGroup';
  for (const [value, count, wanted] of [['off', 2, []], ['maximize', 1, []], ['maximize', 2, [label]]]) {
    user.set('workbench.editor.doubleClickTabToToggleEditorGroupSizes', value); started.length = 0;
    const workbench = createWorkbench('intellij', false, 1, [[0, 'workbench.view.extension.rocketbrain']], { configurationService: configurationOf(user), externalCommands: { [label]: () => { started.push(label); } } }); await flush(); workbench.instance.editorGroups.count = count;
    const make = (tag, name, parent) => { const element = workbench.root.ownerDocument.createElement(tag); element.className = name; parent.append(element); return element; };
    const tab = make('span', 'tab-label', make('div', 'tab active', make('div', 'tabs-container', make('div', 'title', make('div', 'editor-group-container', make('div', 'part editor', workbench.root))))));
    workbench.root.listeners.get('dblclick')({ button: 0, target: tab, preventDefault() {}, stopImmediatePropagation() {} }); await flush(); assert.deepEqual(started, wanted, `${value} ${count}`); workbench.dispose();
  }
});

test('the banner about a very long line hides for the file, or for good', async () => {
  const user = new Map([['rocketbrain.editor.softWrapLinesLongerThan', 50]]), controls = [], listen = () => ({ dispose() {} }), workbench = createWorkbench('intellij', false, 1, [], { configurationService: configurationOf(user), visibleTextEditorControls: controls }); await flush();
  const editorOf = (name, lines) => {
    const container = workbench.root.ownerDocument.createElement('div'), view = workbench.root.ownerDocument.createElement('div'); view.className = 'monaco-editor'; container.append(view); let size = { width: 800, height: 600 };
    const model = { uri: { scheme: 'file', path: name, toString: () => `file://${name}` }, getLanguageId: () => 'plaintext', getValueLength: () => lines.join('\n').length, getLineCount: () => lines.length, getLineLength: line => lines[line - 1].length };
    const editor = { getModel: () => model, onDidChangeModelLanguage: listen, onDidChangeModelContent: listen, onMouseDown: listen, getContainerDomNode: () => container, getLayoutInfo: () => size, layout(next) { if (next) size = next; }, focus() {}, onDidChangeModel: listen, onDidDispose: listen };
    controls.push(editor); return { container, height: () => size.height, banner: () => container.children.find(child => child.className.split(' ').includes('rb-editor-banner')) };
  };
  const long = editorOf('/a.log', ['x'.repeat(51)]), other = editorOf('/b.log', ['short', 'y'.repeat(80)]), short = editorOf('/c.log', ['z'.repeat(50), 'w'.repeat(50)]), look = () => workbench.instance.updateEditorBanners();
  look(); assert.ok(long.banner()); assert.ok(other.banner()); assert.equal(short.banner(), undefined); assert.equal(long.banner().attributes.get('data-state'), 'long'); assert.equal(long.height(), 568);
  assert.deepEqual(long.banner().children.map(child => child.textContent).filter(Boolean), ['This file has a very long line. Its lines are wrapped so that the editor stays fast.', 'Hide notification', "Don't show again"]);
  long.banner().children.find(child => child.textContent === 'Hide notification').click(); await flush(); await flush(); assert.equal(long.banner(), undefined); assert.ok(other.banner()); assert.equal(user.has('rocketbrain.editor.showLongLinesBanner'), false);
  other.banner().children.find(child => child.textContent === "Don't show again").click(); await flush(); await flush(); assert.equal(other.banner(), undefined); assert.equal(user.get('rocketbrain.editor.showLongLinesBanner'), false); workbench.dispose();
});

const spot = name => ({ name, toString: () => name });
const tabs = (settings = {}) => {
  const log = [], groupOf = (id, ...names) => { const group = { id, editors: names.map(name => ({ resource: spot(name), dirty: false, isDirty() { return this.dirty; } })), sticky: new Set(), isSticky: tab => group.sticky.has(tab), contains: tab => group.editors.includes(tab), findEditors: resource => group.editors.filter(tab => tab.resource.name === resource.name),
    async closeEditor(tab, options) { group.editors.splice(group.editors.indexOf(tab), 1); log.push(`close ${tab.resource.name} ${options.preserveFocus}`); } }; group.activeEditor = group.editors[0] ?? null; return group; };
  const main = groupOf(1, 'A.java', 'B.java'), window = groupOf(2, 'C.java'), sources = new Map([['main', main], ['window', window]]);
  const host = { groups: [main, window], holds: (group, editor) => sources.get(editor.at) === group, mainGroup: group => group === window ? main : undefined, read: key => settings[key], isSame: (a, b) => a?.name === b?.name,
    async open(input, group) { log.push(`open ${input.resource.name} in ${group.id}`); const tab = group.findEditors(input.resource)[0] ?? { resource: input.resource, dirty: false, isDirty() { return this.dirty; } }; if (!group.contains(tab)) group.editors.push(tab); group.activeEditor = tab; return { opened: input.resource.name }; } };
  return { main, window, host, log, go: (name, at = 'main', source = 'code.jump', beside) => made.openDeclaration(host, { resource: spot(name), options: { selectionSource: source } }, at ? { at } : null, beside) };
};

test('a declaration opens in the place of the tab in front, unless that tab holds something', async () => {
  const same = { 'rocketbrain.editor.openDeclarationInSameTab': true }, usual = tabs(); assert.equal(await usual.go('D.java'), null, 'off by default'); assert.deepEqual(usual.log, []);
  const on = tabs(same); assert.deepEqual(await on.go('D.java'), { opened: 'D.java' }); assert.deepEqual([on.log, on.main.editors.map(tab => tab.resource.name)], [['open D.java in 1', 'close A.java true'], ['B.java', 'D.java']]);
  for (const [why, prepare, go] of [['unsaved', made => { made.main.activeEditor.dirty = true; }], ['pinned', made => made.main.sticky.add(made.main.activeEditor)], ['the file itself', () => {}, made => made.go('A.java')], ['open already', () => {}, made => made.go('B.java')], ['open in another pane', () => {}, made => made.go('C.java')],
    ['not a declaration', () => {}, made => made.go('D.java', 'main', 'code.navigation')], ['beside', () => {}, made => made.go('D.java', 'main', 'code.jump', true)], ['no editor', () => {}, made => made.go('D.java', null)], ['an editor outside the panes', () => {}, made => made.go('D.java', 'dialog')]]) {
    const case_ = tabs(same); prepare(case_); assert.equal(await (go ?? (made => made.go('D.java')))(case_), null, why); assert.deepEqual(case_.log, [], why);
  }
});

test('a declaration asked for in a detached window opens in the main window', async () => {
  const settings = { 'rocketbrain.editor.openDeclarationInMainWindow': true }, made = tabs(settings); assert.deepEqual(await made.go('D.java', 'window'), { opened: 'D.java' }); assert.deepEqual([made.log, made.window.editors.length], [['open D.java in 1'], 1]);
  assert.equal(await made.go('E.java', 'main'), null, 'the main window itself is left to Code OSS'); assert.equal(await tabs().go('D.java', 'window'), null, 'off by default');
  // With both rows on, the tab of the detached window stays.
  const both = tabs({ ...settings, 'rocketbrain.editor.openDeclarationInSameTab': true }); await both.go('D.java', 'window'); assert.deepEqual(both.log, ['open D.java in 1']);
});

test('files are saved once after so many quiet seconds, and again after the next key', () => {
  let now = 0, seconds = 15, saved = 0; const watch = made.createIdleWatch({ now: () => now, seconds: () => seconds, idle: () => { saved++; } }), after = time => { now += time; watch.look(); return saved; };
  assert.deepEqual([after(14000), after(1000), after(60000)], [0, 1, 1]); watch.touched(); assert.deepEqual([after(10000), after(5000)], [1, 2]);
  watch.touched(); after(10000); watch.touched(); assert.equal(after(10000), 2, 'a key starts it anew'); seconds = 0; assert.equal(after(1), 3, 'the time is asked for each time');
});

test('README.md of the root is found whatever its letters, and a folder of that name is none', () => {
  const file = (name, isDirectory = false) => ({ name, isDirectory, resource: name }); assert.equal(made.readmeOf(undefined), undefined); assert.equal(made.readmeOf([file('src', true), file('README.md', true), file('README.txt'), file('MY-README.md')]), undefined);
  assert.equal(made.readmeOf([file('pom.xml'), file('Readme.md')]).name, 'Readme.md'); assert.equal(made.readmeOf([file('readme.md'), file('README.md')]).name, 'README.md');
});

test('closing a row of Project closes the rows inside it, once, and other trees keep theirs', () => {
  const source = `(e, element) => {\n${collapsing}\t\t\t} else { }\n}`, patched = patchTreeCollapse(source); assert.throws(() => patchTreeCollapse(patched + patched), /not unique/u); assert.throws(() => patchTreeCollapse('x'), /not unique/u);
  const run = (id, deep, setting) => { const log = []; new Function('e', 'element', `(${patched}).call(this, e, element)`).call({ id, _onDidCollapseItem: { fire: () => log.push('told') }, tree: { collapse: (element, recursive) => log.push([element, recursive]) }, configurationService: { getValue: key => key === 'rocketbrain.project.collapseNestedRows' ? setting : undefined } }, { deep, node: { collapsed: true } }, 'src'); return log; };
  assert.deepEqual(run('rocketbrain.project', false, true), ['told', ['src', true]]); assert.deepEqual(run('rocketbrain.project', false, undefined), ['told', ['src', true]]); assert.deepEqual(run('rocketbrain.project', true, true), ['told'], 'what closes with it does not start anew');
  assert.deepEqual(run('rocketbrain.project', false, false), ['told']); assert.deepEqual(run('rocketbrain.database', false, true), ['told']);
});

test('the default project directory is used while it is there', async () => {
  const uri = value => ({ fsPath: value }), vscode = { Uri: { file: uri } }; assert.equal(await existingProjectDirectoryUri(vscode, ''), undefined); assert.equal(await existingProjectDirectoryUri(vscode, 'relative/folder'), undefined);
  assert.equal((await existingProjectDirectoryUri(vscode, __dirname)).fsPath, __dirname); assert.equal(await existingProjectDirectoryUri(vscode, `${__dirname}-gone`), undefined);
});
