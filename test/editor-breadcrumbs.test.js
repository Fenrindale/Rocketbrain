'use strict';

// The breadcrumbs row of Editor > General > Breadcrumbs: shown only for checked languages, under the editor while Bottom is
// chosen, and kept above the editor for the SQL console and DDL toolbars. The patch is applied to a header control with the
// pinned anchors, compiled, and run against small stand-ins for the editor group.

const assert = require('node:assert/strict');
const test = require('node:test');
const esbuild = require('esbuild');
const { patchBody, patchSource } = require('../desktop/editor-breadcrumbs.cjs');
const { files } = require('../desktop/editor-settings.cjs');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');

const original = [
  "import { BreadcrumbsControl, BreadcrumbsControlFactory } from './breadcrumbsControl.js';",
  '',
  'export class EditorHeaderControl extends Disposable {',
  '\tprivate readonly breadcrumbsContainer: HTMLElement | undefined;',
  '\tprivate readonly breadcrumbsControlFactory: { control?: { isHidden(): boolean } } | undefined;',
  '\tprivate get breadcrumbsControl() { return this.breadcrumbsControlFactory?.control; }',
  '\tprivate breadcrumbsVisible = false;',
  '\tprivate visible = false;',
  '',
  '\tprivate isManagedDdl(): boolean {',
  '\t\treturn this.groupView.ddl === true;',
  '\t}',
  '',
  '\tget height(): number {',
  '\t\tif (this.breadcrumbsContainer && this.isManagedDdl()) return 35;',
  '\t\treturn this.breadcrumbsControl?.isHidden() === false ? BreadcrumbsControl.HEIGHT : 0;',
  '\t}',
  '',
  '\tconstructor(parent: HTMLElement, private readonly groupView: any, private readonly instantiationService: any) {',
  '\t\tsuper();',
  '\t\tlet breadcrumbsParent = parent;',
  '\t\tif (parent) {',
  '\t\t\tthis.breadcrumbsContainer = append(breadcrumbsParent);',
  '\t\t\tthis.breadcrumbsControlFactory = groupView.factory;',
  '\t\t\tthis.updateBreadcrumbsVisibility(false);',
  '\t\t}',
  '\t}',
  '',
  '\thandleEditorsChange(changed: boolean): void {',
  '\t\tthis.groupView.changes++;',
  '\t}',
  '',
  '\tprivate updateBreadcrumbsVisibility(relayout: boolean): void {',
  '\t\tthis.breadcrumbsVisible = this.breadcrumbsControl?.isHidden() === false;',
  "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible && !this.isManagedDdl());",
  '\t\tthis.updateVisibility(relayout);',
  '\t}',
  '',
  '\tprivate updateVisibility(relayout: boolean): void {',
  '\t\tif (relayout) {',
  '\t\t\tthis.groupView.relayout();',
  '\t\t}',
  '\t}',
  '}',
].join('\n');

const emitter = () => {
  const listeners = new Set();
  const event = listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; };
  return { event, fire: () => [...listeners].forEach(listener => listener()) };
};

// Elements with the class list and parent the patch uses; class changes reach observers at once.
const observers = [];
const element = name => {
  const classes = new Set();
  const node = {
    name, parentElement: undefined, children: [],
    classList: {
      contains: token => classes.has(token),
      add: token => { if (!classes.has(token)) { classes.add(token); notify(node); } },
      remove: token => { if (classes.delete(token)) notify(node); },
      toggle: (token, force) => { if (force ? !classes.has(token) : classes.has(token)) { force ? classes.add(token) : classes.delete(token); notify(node); } },
    },
    appendChild: child => {
      if (child.parentElement) child.parentElement.children.splice(child.parentElement.children.indexOf(child), 1);
      node.children.push(child); child.parentElement = node; return child;
    },
  };
  return node;
};
const notify = node => observers.filter(observer => observer.target === node).forEach(observer => observer.callback());
class MutationObserver {
  constructor(callback) { this.callback = callback; }
  observe(target, options) { assert.deepEqual(options, { attributes: true, attributeFilter: ['class'] }); this.target = target; observers.push(this); }
  disconnect() { observers.splice(observers.indexOf(this), 1); }
}

const load = () => {
  const patched = patchBody(original).split('\n').filter(line => !line.startsWith('import ')).join('\n');
  const { code } = esbuild.transformSync(patched, { loader: 'ts', format: 'cjs' });
  class Disposable { _register(value) { return value; } }
  class MutableDisposable { set value(next) { this.current?.dispose(); this.current = next; } clear() { this.value = undefined; } }
  class DisposableStore { constructor() { this.items = []; } add(item) { this.items.push(item); return item; } dispose() { this.items.forEach(item => item.dispose()); } }
  const module = { exports: {} };
  Function('module', 'exports', 'Disposable', 'MutableDisposable', 'DisposableStore', 'toDisposable', 'isCodeEditor', 'IConfigurationService',
    'BreadcrumbsControl', 'MutationObserver', 'append', code)(module, module.exports, Disposable, MutableDisposable, DisposableStore,
    dispose => ({ dispose }), control => Boolean(control?.isCodeEditor), 'configuration', { HEIGHT: 22 }, MutationObserver,
    parent => parent.appendChild(element('row')));
  return module.exports.EditorHeaderControl;
};

const setup = ({ language = 'json', values = {}, ddl = false, control = { isHidden: () => false } } = {}) => {
  const configChange = emitter(), activeChange = emitter(), modelChange = emitter(), languageChange = emitter();
  const model = { language, getLanguageId: () => model.language, uri: 'file:///a' };
  const editor = { isCodeEditor: true, getModel: () => model, onDidChangeModel: modelChange.event, onDidChangeModelLanguage: languageChange.event };
  const configuration = {
    values,
    getValue: (key, overrides) => overrides?.overrideIdentifier !== undefined ? values[`[${overrides.overrideIdentifier}]${key}`] : values[key],
    onDidChangeConfiguration: configChange.event,
  };
  const group = element('group'), title = element('title');
  group.appendChild(title);
  const groupView = { element: group, ddl, factory: { control }, changes: 0, relayouts: 0, relayout() { this.relayouts++; },
    activeEditorPane: { getControl: () => editor }, onDidActiveEditorChange: activeChange.event };
  const instantiationService = { invokeFunction: get => get({ get: id => { assert.equal(id, 'configuration'); return configuration; } }) };
  const EditorHeaderControl = load();
  const header = new EditorHeaderControl(title, groupView, instantiationService);
  const row = [...title.children, ...group.children].find(child => child.name === 'row');
  return { header, row, group, title, groupView, configuration, model, configChange, activeChange, modelChange, languageChange };
};

test('the breadcrumbs row shows only for a checked language, under the editor while Bottom is chosen', () => {
  const view = setup();
  assert.equal(view.header.height, 0, 'no language is checked by default');
  assert.ok(view.row.classList.contains('hidden'));

  view.configuration.values['[java]rocketbrain.editor.breadcrumbs'] = true;
  view.configChange.fire();
  assert.equal(view.header.height, 0, 'the JSON editor stays without breadcrumbs');
  view.model.language = 'java';
  view.languageChange.fire();
  assert.equal(view.header.height, 22);
  assert.equal(view.row.classList.contains('hidden'), false);
  assert.equal(view.row.parentElement, view.group, 'Bottom is the default placement');
  assert.equal(view.group.children.at(-1), view.row);
  assert.ok(view.row.classList.contains('rb-breadcrumbs-bottom'));
  assert.ok(view.groupView.relayouts > 0);

  view.configuration.values['rocketbrain.editor.breadcrumbsPlacement'] = 'top';
  view.configChange.fire();
  assert.equal(view.row.parentElement, view.title);
  assert.equal(view.row.classList.contains('rb-breadcrumbs-bottom'), false);
  assert.equal(view.header.height, 22);

  const relayouts = view.groupView.relayouts;
  view.configChange.fire();
  assert.equal(view.groupView.relayouts, relayouts, 'an unrelated change does not lay the group out again');

  view.model.language = 'json';
  view.modelChange.fire();
  assert.equal(view.header.height, 0);
  assert.ok(view.row.classList.contains('hidden'));
});

test('the SQL console toolbar keeps its row above the editor whatever the breadcrumbs settings are', () => {
  const view = setup({ language: 'sql', control: undefined });
  assert.equal(view.header.height, 0, 'Show breadcrumbs is off');
  view.row.classList.add('rb-sql-console-host');
  assert.equal(view.header.height, 22);
  assert.equal(view.row.classList.contains('hidden'), false);
  assert.equal(view.row.parentElement, view.title, 'the toolbar row stays above the editor while Bottom is chosen');
  const relayouts = view.groupView.relayouts;
  view.row.classList.add('rb-http-host');
  assert.equal(view.header.height, 34, 'the toolbar of HTTP requests is higher');
  assert.equal(view.groupView.relayouts, relayouts + 1);
  view.row.classList.remove('rb-http-host');
  view.row.classList.remove('rb-sql-console-host');
  assert.equal(view.header.height, 0);
  assert.ok(view.row.classList.contains('hidden'));
});

test('the DDL toolbar row keeps its place and height', () => {
  const view = setup({ language: 'sql', ddl: true, values: { '[sql]rocketbrain.editor.breadcrumbs': true } });
  assert.equal(view.header.height, 35);
  assert.equal(view.row.classList.contains('hidden'), false);
  assert.equal(view.row.parentElement, view.title);
});

test('the breadcrumbs patch needs every pinned anchor and the pinned original', () => {
  assert.throws(() => patchBody(original.replace('\thandleEditorsChange(changed: boolean): void {', '\thandleEditors(changed: boolean): void {')), /anchor/);
  assert.throws(() => patchSource(original), /Unexpected original/);
});

test('with the tabs on the left the breadcrumbs row stays in the tab column', () => {
  const view = setup({ language: 'java', values: { '[java]rocketbrain.editor.breadcrumbs': true } });
  assert.equal(view.row.parentElement, view.group);
  view.group.classList.add('tabs-left');
  view.configChange.fire();
  assert.equal(view.row.parentElement, view.title);
  assert.equal(view.header.height, 22);
});

test('a click on a name goes to it, and the keys still bring its list', { skip: browserRuntime().skip || missingCheckout }, async t => {
  const name = 'src/vs/workbench/browser/parts/editor/breadcrumbsControl.ts', item = files.find(one => one.sourcePath === name), runtime = browserRuntime();
  const patch = text => item.edits.reduce((now, [from, to]) => { assert.equal(now.split(from).length, 2, from); return now.replace(from, () => to); }, text);
  const script = await codeOssBundle("export { BreadcrumbsControl } from './workbench/browser/parts/editor/breadcrumbsControl.js'; export { FileElement, OutlineElement2 } from './workbench/browser/parts/editor/breadcrumbsModel.js'; export { StandardMouseEvent } from './base/browser/mouseEvent.js';",
    { own: /^workbench\/browser\/parts\/editor\/breadcrumbs(?:Control|Model)\.ts$/u, patches: { [name]: patch } });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close()); const page = await browser.newPage(); await page.setContent('<!DOCTYPE html><body></body>'); await page.addScriptTag({ content: script });
  const seen = await page.evaluate(() => {
    const { BreadcrumbsControl, FileElement, OutlineElement2, StandardMouseEvent } = code, mouse = new StandardMouseEvent(window, new MouseEvent('click')), told = [];
    const own = Object.assign(Object.create(BreadcrumbsControl.prototype), { _editorGroup: { groupsView: { activateGroup() {} }, focus: () => told.push('focus') }, _widget: { setFocused() {}, setSelection() {} }, _cfUseQuickPick: { getValue: () => true }, _quickInputService: { quickAccess: { show: () => told.push('list') } } });
    const name = {}, symbol = new OutlineElement2(name, { reveal: element => told.push(element === name ? 'reveal' : 'other') }), file = new FileElement('file:///a/b.java', 1);
    return [[symbol, mouse], [symbol, BreadcrumbsControl.Payload_Pick], [symbol, BreadcrumbsControl.Payload_Reveal], [file, mouse]].map(([element, payload]) => { told.length = 0; own._onSelectEvent({ item: { element }, payload }); return told.join(' '); });
  });
  assert.deepEqual(seen, ['focus reveal', 'list', 'focus reveal', 'list']);
});

test('a hidden row takes no room, and the console row holds only its toolbar', () => {
  // The installed 0.253.0 build left a 22 px row over the editor of an unchecked language, and a breadcrumbs line under the
  // console toolbar, because Code OSS only hides the control inside the row and these rows keep the control live.
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const rule = selector => {
    const start = css.indexOf(selector + ' {');
    assert.notEqual(start, -1, selector);
    return css.slice(start, css.indexOf('}', start));
  };
  assert.match(rule('.monaco-workbench .part.editor > .content .editor-group-container .breadcrumbs-below-tabs.hidden:not(.rb-ddl-source-host):not(.rb-sql-console-host)'), /display: none;/);
  assert.match(rule('.monaco-workbench.rb-workbench .breadcrumbs-below-tabs.rb-sql-console-host .breadcrumbs-control'), /display: none !important;/);
});
