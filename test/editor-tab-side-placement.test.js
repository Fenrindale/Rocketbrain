'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync, transformSync } = require('esbuild');
const { patchCompiled, patchSourceGroup, patchSourceTabs, patchSourceTitle,
  placementKey, tabFolder, tabsPath, widthKey } = require('../desktop/editor-tab-side-placement.cjs');

const classAnchor = 'mI=I([m(6,W),m(7,ne),m(8,He),m(9,Te),m(10,Fe),m(11,vi),m(12,nt),m(13,yn),m(14,le),m(15,gs),m(16,Et),m(17,ce),m(18,sc),m(19,mi),m(20,yt),m(21,Ce),m(22,ye)],mI);';
const compiledFixture = [
  classAnchor,
  't.setScrollPosition({scrollLeft:e.scrollLeft}),this.updateConnectedTabClipping(e.scrollLeft)',
  'n.setScrollPosition({scrollLeft:n.getScrollPosition().scrollLeft-p.translationX})',
  'else if([15,17,16,18,14,13].some(f=>h.equals(f)))',
  'n.setScrollPosition({scrollLeft:i.scrollLeft})}));for(let p of[or.Tap,ae.DBLCLICK])',
].join('\n');

function runtime() {
  const patched = patchCompiled(compiledFixture);
  const start = patched.indexOf('(()=>{', patched.indexOf(classAnchor) + classAnchor.length);
  const end = patched.indexOf('})();', start) + 5;
  assert.ok(start >= 0 && end > start);
  class MultiTabs {
    create() { return {}; }
    doLayoutTabs() { this.horizontalLayouts = (this.horizontalLayouts ?? 0) + 1; }
    getTabDragOverLocation(event, tab) {
      const rect = tab.getBoundingClientRect();
      return event.clientX - rect.left <= rect.width / 2 ? 'left' : 'right';
    }
    getTabsScrollbarVisibility() { return 1; }
    getTabsScrollbarSizing() { return 8; }
    _register(value) { return value; }
    clearConnectedTabClipping() { this.clippingCleared = true; }
    getTabAndIndex() { return [this.activeTab, 0]; }
  }
  class TitleControl { createEditorTabsControl() { return 'native'; } }
  class Group {
    get titleHeight() { return { total: 35, offset: 35 }; }
    layout() { this.horizontalLayouts = (this.horizontalLayouts ?? 0) + 1; }
    relayout() { const { width, height, top, left } = this.lastLayout; this.layout(width, height, top, left); }
    registerListeners() {}
  }
  class Dimension { constructor(width, height) { this.width = width; this.height = height; } }
  class Scrollbar {
    constructor(element, options) { this.element = element; this.options = options; this.position = { scrollTop: 0, scrollLeft: 0 }; this.dimensions = {}; }
    onScroll(callback) { this.onScrollCallback = callback; return { dispose() {} }; }
    updateOptions(options) { Object.assign(this.options, options); }
    getScrollDimensions() { return this.dimensions; }
    setScrollDimensions(value) { this.dimensions = value; }
    getScrollPosition() { return this.position; }
    setScrollPosition(value) { Object.assign(this.position, value); }
  }
  new Function('oC', 'C4e', 'mI', 'Gce', 'Pi', patched.slice(start, end))(
    MultiTabs, TitleControl, Group, Scrollbar, Dimension);
  return { MultiTabs, TitleControl, Group };
}

function classes() {
  const values = new Set();
  return { add: (...names) => names.forEach(name => values.add(name)),
    remove: (...names) => names.forEach(name => values.delete(name)),
    toggle: (name, on) => { if (on) values.add(name); else values.delete(name); },
    contains: name => values.has(name) };
}

test('side placement computes editor bounds and preserves the native top path', () => {
  const { Group } = runtime();
  let placement = 'left', sideWidth = 220, pane;
  const group = new Group();
  group.groupsView = { partOptions: { showTabs: 'multiple' }, configurationService: { getValue: key =>
    key === placementKey ? placement : key === widthKey ? sideWidth : undefined } };
  group.element = { classList: classes(), insertBefore() {} };
  group.titleContainer = { nextElementSibling: null, ownerDocument: { activeElement: null }, contains: () => false,
    style: { removeProperty() {} } };
  group.editorContainer = { style: { removeProperty() {} } };
  group.editorPane = { minimumWidth: 100, layout: value => { pane = value; } };
  group.titleControl = { layout: value => { group.titleDimensions = value; } };
  group.progressBar = { getContainer: () => ({ style: {} }) };
  group._contentRightInset = 0;
  group.layout(800, 500, 10, 20);
  assert.deepEqual(pane, { width: 580, height: 500, top: 10, left: 240 });
  assert.equal(group.titleContainer.style.width, '220px');
  assert.equal(group.editorContainer.style.marginLeft, '220px');
  assert.equal(group.titleHeight.total, 0);
  assert.equal(group.element.classList.contains('tabs-left'), true);
  placement = 'right'; sideWidth = 300;
  group.layout(800, 500, 10, 20);
  assert.deepEqual(pane, { width: 500, height: 500, top: 10, left: 20 });
  assert.equal(group.element.classList.contains('tabs-right'), true);
  sideWidth = 900;
  group.layout(250, 500, 10, 20);
  assert.deepEqual(pane, { width: 100, height: 500, top: 10, left: 20 });
  assert.equal(group.titleContainer.style.width, '150px');
  placement = 'top';
  group.layout(800, 500, 10, 20);
  assert.equal(group.horizontalLayouts, 1);
  assert.equal(group.element.classList.contains('tabs-right'), false);
  let recreated = 0, reopened = 0;
  group.model = { getEditors: () => ['A'] };
  group.titleControl.updateOptions = () => { recreated++; };
  group.titleControl.openEditors = editors => { assert.deepEqual(editors, ['A']); reopened++; };
  group.titleContainer.contains = () => false;
  placement = 'left';
  group.relayout();
  assert.equal(recreated, 1);
  assert.equal(reopened, 1);
  assert.equal(group.element.classList.contains('tabs-left'), true);
});

test('Top and Side transitions retain tab, Breadcrumbs, header, and editor toolbar focus', () => {
  const { Group } = runtime();
  for (const [oldPlacement, placement] of [['top', 'left'], ['right', 'top']]) {
    for (const kind of ['tab', 'breadcrumbs', 'header', 'toolbar']) {
      const doc = { activeElement: null };
      const selector = kind === 'tab' ? '[role="tab"]' : kind === 'breadcrumbs'
        ? '.breadcrumbs-below-tabs' : kind === 'toolbar' ? '.editor-toolbars' : '.editor-group-header-actions';
      let phase = 'old';
      const attributes = label => ({ getAttribute: key => key === 'aria-label' ? label : null });
      const makeRegion = (phaseLabel, focusedName) => {
        const region = { matches: candidate => candidate === selector, ...attributes(null) };
        const first = { ...attributes('Other action'), closest: () => region };
        const focused = { ...attributes(focusedName), closest: () => region,
          focus() { doc.activeElement = this; } };
        const items = kind === 'tab' ? [] : phaseLabel === 'old' ? [first, focused] : [focused, first];
        region.querySelectorAll = query => query === '[tabindex], button, [role="button"], a[href]' ? items : [];
        region.closest = () => region;
        region.focus = () => { doc.activeElement = region; };
        return { region, focused };
      };
      const old = makeRegion('old', `${kind} target`);
      const next = makeRegion('new', `${kind} target`);
      doc.activeElement = kind === 'tab' ? old.region : old.focused;
      const title = {
        ownerDocument: doc,
        contains: element => element === old.region || element === old.focused,
        querySelectorAll: query => query === selector ? [phase === 'old' ? old.region : next.region] : [],
        querySelector: () => next.region,
      };
      const group = new Group();
      group.lastLayout = { width: 800, height: 500, top: 0, left: 0 };
      group.layout = () => {};
      group.titleContainer = title;
      group.element = { classList: classes() };
      if (oldPlacement === 'right') group.element.classList.add('tabs-right');
      group.groupsView = { partOptions: { showTabs: 'multiple' }, configurationService: {
        getValue: key => key === placementKey ? placement : undefined,
      } };
      group.model = { getEditors: () => [] };
      group.titleControl = { updateOptions: () => { phase = 'new'; doc.activeElement = null; }, openEditors() {} };
      group.relayout();
      assert.equal(doc.activeElement, kind === 'tab' ? next.region : next.focused,
        `${oldPlacement} to ${placement} must restore ${kind} focus`);
    }
  }
});

test('vertical native tabs use Y scrolling, active reveal, DnD halves and orientation', () => {
  const { MultiTabs, TitleControl } = runtime();
  const configurationService = { getValue: key => key === placementKey ? 'left' : undefined };
  const tabs = new MultiTabs();
  tabs.groupsView = { partOptions: { showTabs: 'multiple' }, configurationService };
  tabs.tabsContainer = { classList: classes(), clientHeight: 100, clientWidth: 220, scrollHeight: 300,
    setAttribute(name, value) { this[name] = value; } };
  tabs.tabsAndActionsContainer = { classList: classes() };
  tabs.tabsAndActionsContainer.classList.add('wrapping', 'connected-tab-upper-bar');
  tabs.parent = { classList: classes() };
  tabs.parent.classList.add('connected-tabs-labels', 'connected-tabs-wrapping');
  tabs.stickyTabsBackground = { style: {} };
  tabs.tabsModel = { activeEditor: {}, count: 2 };
  tabs.activeTab = { offsetTop: 160, offsetHeight: 30 };
  const entries = ['A', 'B'].map(() => ({ classList: classes(), style: {
    removed: [], removeProperty(key) { this.removed.push(key); },
  } }));
  entries.forEach(tab => tab.classList.add('connected-tab-last', 'connected-tab-top-row', 'last-in-row'));
  tabs.forEachTab = callback => entries.forEach((tab, index) => callback(['A', 'B'][index], index, tab, {}, {}));
  tabs.addTabContainer = { classList: classes() };
  tabs.connectedTabLabels = true;
  let labelRedraws = 0;
  tabs.redrawTabLabel = () => { labelRedraws++; };
  tabs.create(tabs.tabsContainer);
  assert.equal(tabs.tabsContainer['aria-orientation'], 'vertical');
  const scrollbar = tabs.createTabsScrollbar(tabs.tabsContainer);
  tabs.tabsScrollbar = scrollbar;
  assert.equal(scrollbar.options.horizontal, 2);
  assert.equal(scrollbar.options.vertical, 1);
  assert.equal(scrollbar.options.scrollYToX, false);
  scrollbar.onScrollCallback({ scrollTopChanged: true, scrollTop: 40 });
  assert.equal(tabs.tabsContainer.scrollTop, 40);
  tabs.doLayoutTabs({}, { forceRevealActiveTab: true });
  assert.deepEqual(scrollbar.dimensions, { width: 220, scrollWidth: 220, height: 100, scrollHeight: 300 });
  assert.equal(scrollbar.position.scrollTop, 90);
  assert.equal(entries[0].classList.contains('last-tab'), false);
  assert.equal(entries[1].classList.contains('last-tab'), true);
  assert.equal(entries[1].classList.contains('connected-tab-last'), false);
  assert.equal(tabs.tabsAndActionsContainer.classList.contains('has-add-tab'), true);
  assert.equal(tabs.tabsAndActionsContainer.classList.contains('wrapping'), false);
  assert.equal(tabs.parent.classList.contains('connected-tabs-labels'), false);
  assert.equal(tabs.connectedTabLabels, false);
  assert.equal(labelRedraws, 2);
  assert.deepEqual(entries[0].style.removed, ['--tab-sizing-fit-width']);
  tabs.addTabContainer.classList.add('hidden');
  tabs.doLayoutTabs({}, {});
  assert.equal(tabs.tabsAndActionsContainer.classList.contains('has-add-tab'), false);
  assert.equal(labelRedraws, 2);
  const tab = { getBoundingClientRect: () => ({ top: 10, height: 30, left: 100, width: 220 }) };
  assert.equal(tabs.getTabDragOverLocation({ clientY: 20 }, tab), 'left');
  assert.equal(tabs.getTabDragOverLocation({ clientY: 35 }, tab), 'right');
  const title = new TitleControl();
  title.groupsView = tabs.groupsView;
  title.instantiationService = { createInstance: type => type === MultiTabs ? new MultiTabs() : undefined };
  title.editorTabsControlDisposable = { add: value => value };
  assert.ok(title.createEditorTabsControl() instanceof MultiTabs);
});

test('side title, tab height, scroll axes and drop marker outrank pinned horizontal rules', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const classesIn = selector => (selector.match(/\.[a-zA-Z][\w-]*/g) ?? []).length;
  const selectorsFor = (markerIndex) => css.slice(css.lastIndexOf('}', markerIndex) + 1, css.indexOf('{', markerIndex))
    .trim().split(/,(?![^()]*\))/).map(value => value.trim());
  const titleMarker = '.editor-group-container.tabs-left > .title,';
  const titleIndex = css.indexOf(titleMarker);
  assert.ok(titleIndex >= 0);
  const titleSelectors = selectorsFor(titleIndex);
  const titleRule = css.slice(css.indexOf('{', titleIndex) + 1, css.indexOf('}', titleIndex));
  const baseTitle = '.monaco-workbench .part.editor > .content .editor-group-container > .title';
  assert.equal(titleSelectors.length, 2);
  assert.ok(titleSelectors.every(selector => classesIn(selector) > classesIn(baseTitle)));
  assert.match(titleRule, /position:\s*absolute\s*;/);
  const baseHeight = '.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container';
  const heightMarker = '.editor-group-container.tabs-left > .title .tabs-container,';
  const heightIndex = css.indexOf(heightMarker);
  assert.ok(heightIndex >= 0);
  const heightSelectors = selectorsFor(heightIndex);
  const heightRule = css.slice(css.indexOf('{', heightIndex) + 1, css.indexOf('}', heightIndex));
  assert.equal(heightSelectors.length, 2);
  assert.ok(heightSelectors.some(selector => selector.includes('.tabs-left')));
  assert.ok(heightSelectors.some(selector => selector.includes('.tabs-right')));
  assert.ok(heightSelectors.every(selector => classesIn(selector) > classesIn(baseHeight)));
  assert.match(heightRule, /height:\s*100%\s*;/);
  const marker = '.editor-group-container.tabs-left > .title .tabs-container.scroll';
  const markerIndex = css.indexOf(marker);
  assert.ok(markerIndex >= 0);
  const selectors = selectorsFor(markerIndex);
  const rule = css.slice(css.indexOf('{', markerIndex) + 1, css.indexOf('}', markerIndex));
  const base = '.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container.scroll';
  assert.equal(selectors.length, 2);
  assert.ok(selectors.some(selector => selector.includes('.tabs-left')));
  assert.ok(selectors.some(selector => selector.includes('.tabs-right')));
  assert.ok(selectors.every(selector => classesIn(selector) > classesIn(base)));
  assert.match(rule, /overflow-x:\s*hidden\s*!important/);
  assert.match(rule, /overflow-y:\s*auto\s*!important/);
  const dropMarker = '.tab.drop-target-left::after,';
  const dropIndex = css.lastIndexOf(dropMarker);
  assert.ok(dropIndex >= 0);
  const dropSelectors = selectorsFor(dropIndex);
  const dropRule = css.slice(css.indexOf('{', dropIndex) + 1, css.indexOf('}', dropIndex));
  const baseDrop = '.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.drop-target-left::after';
  assert.equal(dropSelectors.length, 2);
  assert.ok(dropSelectors.every(selector => classesIn(selector) > classesIn(baseDrop)));
  assert.match(dropRule, /height:\s*2px\s*;/);
  assert.match(dropRule, /width:\s*100%\s*;/);
  const leftDropIndex = css.lastIndexOf('.tab.drop-target-left::after {');
  assert.ok(leftDropIndex > dropIndex);
  assert.ok(classesIn(selectorsFor(leftDropIndex)[0]) > classesIn(baseDrop));
  assert.match(css.slice(css.indexOf('{', leftDropIndex) + 1, css.indexOf('}', leftDropIndex)), /top:\s*auto\s*;/);
});

const consoles = 'c:/data/globalStorage/rocketbrain/query-consoles', first = '2b7cb11b-02b9-404f-ad17-5059502eb346', second = 'e6739bf4-5f0b-42b2-929e-a3b30d7dee99';
/** An open file as the tabs see it: its name and, for a verbosity, the folder it is in. */
const opened = (name, file) => ({ resource: { path: `/${file}` }, getName: () => name, getDescription: () => path.win32.dirname(file).replaceAll('/', '\\'), getTitle: () => file, hasCapability: () => false });

test('the folder with the id of a data source tells no tabs apart; a folder in it and the one of a project file do', () => {
  const folder = new Function(`${transformSync(tabFolder, { loader: 'ts' }).code}; return rocketbrainTabFolder;`)();
  assert.deepEqual([`${consoles}/${first}/console.sql`, `${consoles}/${second.toUpperCase()}/console_1.sql`, `${consoles}/${first}/reports/may/console.sql`].map(file => folder(opened('console', file))), [undefined, undefined, 'reports/may']);
  assert.deepEqual(['d:/shop/sql/run.sql', 'd:/shop/query-consoles/may/run.sql'].map(file => folder(opened('run.sql', file))), ['d:\\shop\\sql', 'd:\\shop\\query-consoles\\may']);
  assert.equal(folder({ resource: undefined, getDescription: () => 'Settings' }), 'Settings');
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('two consoles of removed data sources are both called console, with nothing behind it', { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' }, () => {
  // The labels are made by the methods of the pinned source, as the patch leaves them.
  const source = patchSourceTabs(fs.readFileSync(path.join(checkout, tabsPath), 'utf8')), method = name => { const at = source.indexOf(`\tprivate ${name}(`); assert.ok(at > 0, name); return source.slice(at, source.indexOf('\n\t}\n', at) + 4); };
  const code = buildSync({ bundle: true, write: false, format: 'cjs', platform: 'node', tsconfigRaw: '{}', stdin: { loader: 'ts', resolveDir: checkout, contents: `
    import { shorten } from './src/vs/base/common/labels.js'; import { getOrSet } from './src/vs/base/common/map.js';
    const Verbosity = { SHORT: 0, MEDIUM: 1, LONG: 2 }, EditorsOrder = { SEQUENTIAL: 1 }, EditorInputCapabilities = { ForceDescription: 64 }, computeEditorAriaLabel = () => '';
    ${tabFolder} export class Tabs { path = { sep: '\\\\' }; groupView = {}; editorPartsView = {}; constructor(tabsModel, labelFormat) { this.tabsModel = tabsModel; this.groupsView = { partOptions: { labelFormat } }; }
    ${['computeTabLabels', 'shortenTabLabels', 'getLabelConfigFlags'].map(method).join('\n')} }` } }).outputFiles[0].text, held = { exports: {} };
  new Function('module', 'exports', 'require', code)(held, held.exports, require);
  const labels = (editors, format = 'default') => { const tabs = new held.exports.Tabs({ getEditors: () => editors, activeEditor: editors[0] }, format); tabs.computeTabLabels(); return tabs.tabLabels.map(label => [label.name, label.description || '']); };
  const lost = [opened('console', `${consoles}/${first}/console.sql`), opened('console', `${consoles}/${second}/console.sql`)];
  assert.deepEqual(labels(lost), [['console', ''], ['console', '']]);
  for (const format of ['short', 'medium', 'long']) assert.deepEqual(labels(lost, format), [['console', ''], ['console', '']], format);
  assert.deepEqual(labels([opened('console', `${consoles}/${first}/may/console.sql`), opened('console', `${consoles}/${second}/may/console.sql`), ...lost]).map(label => label[1]), ['', '', '', '']);
  // Files of a project are told apart as before.
  assert.deepEqual(labels([opened('run.sql', 'd:/shop/sql/run.sql'), opened('run.sql', 'd:/shop/old/run.sql'), lost[0]]), [['run.sql', 'd:\\…\\sql'], ['run.sql', 'd:\\…\\old'], ['console', '']]);
});

test('side patch fails closed on compiled and source drift', () => {
  assert.throws(() => patchCompiled(compiledFixture + compiledFixture), /missing or repeated/);
  assert.throws(() => patchCompiled('unrelated workbench'), /missing or repeated/);
  assert.throws(() => patchSourceGroup('unrelated source'), /Unexpected original/);
  assert.throws(() => patchSourceTabs('unrelated source'), /Unexpected original/);
  assert.throws(() => patchSourceTitle('unrelated source'), /Unexpected original/);
});
