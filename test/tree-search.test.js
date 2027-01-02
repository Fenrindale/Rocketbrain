'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');

// The module as the workbench runs it: its imports are names of the scope it is joined into.
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTreeSearch.ts'), 'utf8');
// The matcher of the search boxes stands in the module that every tree of a tool window shares.
const layouts = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainToolWindowLayouts.ts'), 'utf8');
const matcher = layouts.slice(layouts.indexOf('export function speedSearchRanges('), layouts.indexOf('// END ROCKETBRAIN TOOL WINDOW LAYOUTS'));
const code = transformSync((matcher + source.slice(source.indexOf('// BEGIN ROCKETBRAIN TREE SEARCH'))).replace(/^export /gmu, ''), { loader: 'ts', target: 'es2022' }).code;
const load = scope => Function(...Object.keys(scope), `${code}\nreturn { speedSearchRanges, treeSearchRowText, showFileStructure, connectTreeSearch };`)(...Object.values(scope));

// A page small enough to read: elements with classes, attributes, listeners and a place on the screen.
const matches = (element, selector) => selector.split(',').some(part => {
  const [, tag = '', classes = '', attribute] = /^([a-z]*)((?:\.[\w-]+)*)(?:\[(.+)\])?$/u.exec(part.trim().split(/\s+(?![^[]*\])/u).at(-1)) ?? [];
  const [, name, starts, value] = /^([\w-]+)(\^?)="(.*)"$/u.exec(attribute ?? '') ?? [];
  return (!tag || element.tagName === tag.toUpperCase()) && classes.split('.').filter(Boolean).every(item => element.classList.contains(item)) &&
    (!attribute || (starts ? (element.attributes[name] ?? '').startsWith(value) : element.attributes[name] === value));
});
class Element {
  constructor(document, tag) { Object.assign(this, { ownerDocument: document, tagName: tag.toUpperCase(), children: [], attributes: {}, listeners: {}, style: {}, className: '', words: '', box: { left: 0, top: 0, width: 0, height: 0 } }); }
  get classList() { const names = () => this.className.split(' ').filter(Boolean), set = list => { this.className = list.join(' '); };
    return { contains: name => names().includes(name), toggle: (name, on) => set(on ? [...new Set([...names(), name])] : names().filter(item => item !== name)) }; }
  get textContent() { return this.words + this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
  set textContent(value) { for (const child of this.children) if (child.parentElement === this) child.parentElement = null; this.children = []; this.words = value; }
  get isConnected() { return this.ownerDocument.body.contains(this); }
  append(...items) { for (const item of items) { this.children.push(item); if (typeof item !== 'string') item.parentElement = this; } }
  remove() { const held = this.parentElement?.children; if (held) held.splice(held.indexOf(this), 1); this.parentElement = null; }
  contains(other) { for (let at = other; at; at = at.parentElement) if (at === this) return true; return false; }
  closest(selector) { for (let at = this; at; at = at.parentElement) if (matches(at, selector)) return at; return null; }
  querySelectorAll(selector) { return this.children.filter(child => typeof child !== 'string').flatMap(child => [...matches(child, selector) ? [child] : [], ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getBoundingClientRect() { return this.box; }
  addEventListener(type, listener, capture = false) { (this.listeners[type] ??= []).push({ listener, capture }); }
  removeEventListener(type, listener, capture = false) { this.listeners[type] = (this.listeners[type] ?? []).filter(item => item.listener !== listener || item.capture !== capture); }
  fire(type, event = {}) { for (const { listener } of [...this.listeners[type] ?? []]) listener({ target: this, ...event }); }
  focus() { this.ownerDocument.activeElement = this; }
  click() { this.fire('click', { stopPropagation() {} }); }
}
function page() {
  const window = new Element(null, 'window'), document = { defaultView: window, activeElement: null, under: undefined, elementsFromPoint: () => [document.under].filter(Boolean),
    createElement: tag => new Element(document, tag), createRange: () => ({}), addEventListener() {}, removeEventListener() {} };
  const make = (tag, className = '', parent) => { const element = new Element(document, tag); element.className = className; parent?.append(element); return element; };
  document.body = make('body');
  Object.assign(window, { innerWidth: 1280, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} });
  // A key goes down through the capturing listeners of the window and of the elements and comes back up to the others, unless one stops it.
  const press = (target, key, more = {}) => {
    const event = { key, code: more.code ?? (key.length === 1 ? `Key${key.toUpperCase()}` : key), ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, isComposing: false, target, defaultPrevented: false, stopped: false, ...more,
      preventDefault() { event.defaultPrevented = true; }, stopPropagation() { event.stopped = true; }, stopImmediatePropagation() { event.stopped = true; } };
    const path = [window]; for (let at = target; at; at = at.parentElement) path.splice(1, 0, at);
    for (const capture of [true, false]) for (const element of capture ? path : path.reverse()) for (const item of element.listeners.keydown ?? []) if (item.capture === capture && !event.stopped) item.listener(event);
    return event;
  };
  return { window, document, make, press };
}
// A tree of Code OSS as the list service hands it out: rows by name, closed rows hide what they hold.
function nativeTree(list, rows) {
  const state = { focus: [], selection: [], revealed: [], expanded: [] };
  const node = row => ({ element: row, collapsible: !!row.rows, collapsed: !row.open, children: (row.rows ?? []).map(node) });
  return Object.assign(state, { getHTMLElement: () => list, getNode: row => row === undefined ? { element: null, collapsible: false, collapsed: false, children: rows.map(node) } : node(row),
    getFocus: () => state.focus, setFocus: found => { state.focus = found; }, setSelection: found => { state.selection = found; }, reveal: row => state.revealed.push(row),
    expand: row => { state.expanded.push(row.label); row.open = true; return true; } });
}
function workbench() {
  const dom = page(), root = dom.make('div', 'monaco-workbench', dom.document.body), side = dom.make('div', 'part sidebar', root), editor = dom.make('div', 'part editor', root);
  const list = dom.make('div', 'monaco-list', side), ran = [], registered = new Map(), state = { editor: 0, dispatched: [], selection: undefined, focused: 0, tree: undefined };
  list.box = { left: 40, top: 96, width: 260, height: 500 };
  const code = { getActiveCodeEditor: () => ({ setSelection: range => { state.selection = range; }, revealRangeInCenterIfOutsideViewport() {}, focus: () => { state.focused++; }, getDomNode: () => editor }) };
  // The keys of Code OSS: a first stroke waits for the second one, and a second one that fits no key ends the wait.
  let first; class StandardKeyboardEvent { constructor(browserEvent) { this.browserEvent = browserEvent; } }
  const keys = { dispatchByUserSettingsLabel: (label, target) => state.dispatched.push([label, target]), get inChordMode() { return !!first; }, dispatchEvent({ browserEvent: event }, target) {
    if (event.isComposing || ['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return false;
    const stroke = `${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.key.toLowerCase()}`, before = first; first = undefined;
    if (!before && stroke === 'ctrl+alt+x') { first = stroke; return true; }
    if (before && stroke === 'f') state.dispatched.push([`${before} ${stroke}`, target]);
    return !!before;
  } };
  dom.window.addEventListener('keydown', event => { if (keys.dispatchEvent(new StandardKeyboardEvent(event), event.target)) event.preventDefault(); });
  const sqlStructureShown = { shown: { ddl: true, dml: true, other: true, select: true } };
  const module = load({ StandardKeyboardEvent, CommandsRegistry: { registerCommand: (id, run) => { registered.set(id, (...args) => run({ get: service => service }, ...args)); return { dispose: () => registered.delete(id) }; } }, ICodeEditorService: code, IKeybindingService: keys, sqlStructureShown, drawnStructure: {} });
  const connected = module.connectTreeSearch({ root, run: async (id, ...args) => registered.has(id) ? registered.get(id)(...args) : void ran.push([id, ...args]), say: error => { throw error; }, list: () => state.tree, parts: () => [side, undefined], editor: () => { state.editor++; },
    command: (id, run) => { registered.set(id, run); return { dispose: () => registered.delete(id) }; } });
  return { ...dom, root, side, editor, list, ran, registered, state, module, connected, sqlStructureShown, box: () => root.querySelector('.rb-tree-speed-search') };
}

test('the search of a tree finds a row by its letters, by camel humps and by the first letters of its words', () => {
  const { speedSearchRanges, treeSearchRowText } = load({});
  assert.deepEqual(speedSearchRanges('planting-notes.txt', 'not'), [[9, 12]]);
  assert.deepEqual(speedSearchRanges('GardenBedPlanner', 'GBP'), [[0, 1], [6, 7], [9, 10]]);
  assert.deepEqual(speedSearchRanges('GardenBedPlanner', 'gabepl'), [[0, 2], [6, 8], [9, 11]]);
  assert.deepEqual(speedSearchRanges('seed_stock_count', 'ssc'), [[0, 1], [5, 6], [11, 12]]);
  assert.deepEqual(speedSearchRanges('HTMLPageReader', 'hpr'), [[0, 1], [4, 5], [8, 9]]);
  assert.deepEqual(speedSearchRanges('bed2 rows', 'b2r'), [[0, 1], [3, 4], [5, 6]]);
  assert.equal(speedSearchRanges('GardenBedPlanner', 'gdp'), undefined, 'a letter in the middle of a word starts nothing');
  assert.equal(speedSearchRanges('GardenBedPlanner', 'pbg'), undefined, 'the order of the words holds');
  assert.deepEqual(speedSearchRanges('anything', ''), []);
  assert.equal(treeSearchRowText({ label: { label: 'beds' } }), 'beds');
  assert.equal(treeSearchRowText({ symbol: { name: 'water()' } }), 'water()');
  assert.equal(treeSearchRowText({ resourceUri: { path: '/plot/soil/' } }), 'soil');
});

test('typing or Ctrl+F in a tree of a tool window opens its search box and Escape closes it there', () => {
  const w = workbench(), inner = { label: 'HiddenRow' };
  const rows = [{ label: 'src', open: true, rows: [{ label: 'GardenBedPlanner.java' }, { label: 'notes.txt' }, { label: 'NoteTaker.java' }] }, { label: 'closed', rows: [inner] }];
  const tree = w.state.tree = nativeTree(w.list, rows);
  tree.focus = [rows[0]];
  // Ctrl+F: the box with nothing in it stands right above the tree at its left edge.
  let event = w.press(w.list, 'f', { ctrlKey: true });
  assert.equal(event.stopped && event.defaultPrevented, true, 'no key row sees Ctrl+F');
  assert.equal(w.box().textContent, 'Search');
  assert.deepEqual([w.box().style.left, w.box().style.top], ['40px', '66px']);
  assert.deepEqual(tree.selection, [], 'nothing typed, nothing chosen');
  for (const key of 'not') w.press(w.list, key);
  assert.equal(w.box().textContent, 'not');
  assert.deepEqual([tree.focus, tree.selection, tree.revealed.at(-1)], [[rows[0].rows[1]], [rows[0].rows[1]], rows[0].rows[1]]);
  // The arrows go to the next and the previous row that fits, around the end.
  assert.equal(w.press(w.list, 'ArrowDown').stopped, true);
  assert.deepEqual(tree.focus, [rows[0].rows[2]]);
  w.press(w.list, 'ArrowDown'); assert.deepEqual(tree.focus, [rows[0].rows[1]]);
  w.press(w.list, 'ArrowUp'); assert.deepEqual(tree.focus, [rows[0].rows[2]]);
  // A row that fits nowhere marks the box, and the chosen row stays.
  w.press(w.list, 'q');
  assert.equal(w.box().classList.contains('rb-no-match'), true);
  assert.deepEqual(tree.focus, [rows[0].rows[2]]);
  for (let count = 0; count < 4; count++) w.press(w.list, 'Backspace');
  assert.equal(w.box().textContent, 'Search');
  // Escape closes the box and nothing else: the focus stays in the tree.
  event = w.press(w.list, 'Escape');
  assert.equal(event.stopped, true);
  assert.equal(w.box(), null);
  assert.equal(w.state.editor, 0);
  // A letter alone opens the box with it; camel humps find the class, and a closed row hides its rows.
  for (const key of 'GBP') w.press(w.list, key, { shiftKey: true });
  assert.deepEqual(tree.focus, [rows[0].rows[0]]);
  w.press(w.list, 'Escape');
  for (const key of 'hidden') w.press(w.list, key);
  assert.equal(w.box().classList.contains('rb-no-match'), true);
  // Any other key closes the box and goes on to the tree.
  event = w.press(w.list, 'Enter');
  assert.equal(w.box(), null);
  assert.equal(event.stopped, false);
  // The menu row Speed Search opens the same box.
  w.registered.get('rocketbrain.desktop.tree.speedSearch')();
  assert.equal(w.box().textContent, 'Search');
  w.list.fire('focusout', { relatedTarget: w.editor });
  assert.equal(w.box(), null, 'the box goes when the tree loses the focus');
});

test('the search box leaves fields, Problems and lists outside the tool windows alone', () => {
  const w = workbench();
  w.state.tree = nativeTree(w.list, [{ label: 'row' }]);
  const field = w.make('input', '', w.list);
  assert.equal(w.press(field, 'r').stopped, false);
  assert.equal(w.press(w.list, ' ').stopped, false, 'a space alone starts no search');
  assert.equal(w.press(w.list, '+', { code: 'NumpadAdd' }).stopped, false, 'the number pad opens rows');
  assert.equal(w.press(w.list, 'r', { altKey: true }).stopped, false);
  const problems = w.make('div', 'monaco-list', w.make('div', 'markers-panel', w.side));
  w.state.tree = nativeTree(problems, [{ label: 'row' }]);
  assert.equal(w.press(problems, 'r').stopped, false, 'Problems has a box of its own');
  const elsewhere = w.make('div', 'monaco-list', w.editor);
  w.state.tree = nativeTree(elsewhere, [{ label: 'row' }]);
  assert.equal(w.press(elsewhere, 'r').stopped, false);
  // A list that is no tree has no rows to look through.
  w.state.tree = { getHTMLElement: () => w.list };
  assert.equal(w.press(w.list, 'r').stopped, false);
  assert.equal(w.box(), null);
});

test('Escape in a tool window goes to the editor unless the window used the key', () => {
  const w = workbench(), drawn = w.make('div', 'rb-gitw-tree', w.side), field = w.make('textarea', '', w.side);
  w.press(drawn, 'Escape');
  assert.equal(w.state.editor, 1);
  w.press(drawn, 'Escape', { defaultPrevented: true });
  w.press(drawn, 'Escape', { shiftKey: true });
  w.press(field, 'Escape');
  w.press(w.list, 'Escape');
  w.press(w.make('div', 'xterm', w.side), 'Escape');
  w.press(w.make('div', '', w.editor), 'Escape');
  assert.equal(w.state.editor, 1, 'a used key, a field, a tree with its own key row, the terminal and the editor stay as they are');
  // The page of a tool window sends the key on from its frame, which floats above the place of the window.
  const frame = w.make('iframe', '', w.root), shown = w.make('div', 'composite', w.side), output = w.make('div', 'composite', w.side);
  shown.id = 'workbench.view.extension.rocketbrain-db-todo'; output.id = 'workbench.view.extension.rocketbrain-query-panel';
  w.document.under = shown; w.press(frame, 'Escape');
  assert.equal(w.state.editor, 2);
  w.document.under = output; w.press(frame, 'Escape');
  w.document.under = w.editor; w.press(frame, 'Escape');
  assert.equal(w.state.editor, 2, 'Database Output closes its own popups, and a page of the editor is no tool window');
  w.registered.get('rocketbrain.desktop.tool.focusEditor')();
  assert.equal(w.state.editor, 3);
  w.connected.dispose();
  w.press(drawn, 'Escape');
  assert.equal(w.state.editor, 3);
  assert.equal(w.registered.size, 0);
});

test('Expand All and Collapse All reach the trees of Code OSS and the windows the workbench draws', async () => {
  const w = workbench(), pane = w.make('div', 'pane', w.side), drawn = w.make('div', 'rb-gitw-tree', pane), clicked = [];
  for (const label of ['Expand All', 'Collapse All']) { const button = w.make('button', '', pane); button.setAttribute('aria-label', label); button.addEventListener('click', () => clicked.push(label)); }
  assert.equal(w.press(drawn, '+', { ctrlKey: true, code: 'NumpadAdd' }).defaultPrevented, true);
  w.press(drawn, '-', { ctrlKey: true, code: 'Minus' });
  w.press(w.list, '=', { ctrlKey: true, code: 'Equal' });
  w.press(drawn, '+', { code: 'NumpadAdd' });
  assert.deepEqual(clicked, ['Expand All', 'Collapse All'], 'a tree of Code OSS has key rows for it');
  // A row that was read opens with what it holds; a row that is read now stays one level deep.
  const rows = [{ label: 'read', rows: [{ label: 'inner', rows: [{ label: 'leaf' }] }, { label: 'file' }] }, { label: 'unread', rows: [] }, { label: 'plain' }];
  w.state.tree = nativeTree(w.list, rows);
  await w.registered.get('rocketbrain.desktop.tree.expandAll')();
  assert.deepEqual(w.state.tree.expanded, ['read', 'inner', 'unread']);
});

test('F4 and Alt+F7 on a row, and the keys of a member of Structure', async () => {
  const w = workbench(), tree = w.state.tree = nativeTree(w.list, []);
  // F4 runs what a double click on the row runs and gives the editor the focus; a directory opens nothing.
  tree.focus = [{ label: 'notes.sql', resourceUri: { path: '/plot/notes.sql' }, collapsibleState: 0, command: { id: 'plot.open', arguments: ['a', 2] } }];
  await w.registered.get('rocketbrain.desktop.tree.open')();
  tree.focus = [{ resourceUri: { path: '/plot/beds.csv' }, collapsibleState: 0 }];
  await w.registered.get('rocketbrain.desktop.tree.open')();
  assert.deepEqual([w.ran, w.state.editor], [[['plot.open', 'a', 2], ['_workbench.open', { path: '/plot/beds.csv' }]], 2]);
  tree.focus = [{ label: 'soil', resourceUri: { path: '/plot/soil' }, collapsibleState: 1 }];
  await w.registered.get('rocketbrain.desktop.tree.open')();
  await w.registered.get('rocketbrain.desktop.tree.fileUsages')();
  assert.deepEqual([w.ran.length, w.state.editor], [2, 2]);
  // Alt+F7 on a file: the hint that nothing was found, with the name of the file.
  tree.focus = [{ label: 'notes.sql', resourceUri: { path: '/plot/notes.sql' }, collapsibleState: 0 }];
  await w.registered.get('rocketbrain.desktop.tree.fileUsages')();
  assert.deepEqual(w.ran.at(-1), ['rocketbrain.desktop.findNothing', { heading: 'Usages of notes.sql', where: 'Project Files', options: { command: 'rocketbrain.desktop.tree.fileUsages', key: true } }]);
  // A member of Structure: the caret goes to its name, and the usage and documentation keys are pressed in the editor.
  tree.focus = [{ symbol: { name: 'water', range: { startLineNumber: 4, startColumn: 1, endLineNumber: 9, endColumn: 2 }, selectionRange: { startLineNumber: 5, startColumn: 8, endLineNumber: 5, endColumn: 13 } } }];
  w.registered.get('rocketbrain.desktop.structure.goTo')();
  assert.deepEqual([w.state.selection, w.state.focused], [{ startLineNumber: 5, startColumn: 8, endLineNumber: 5, endColumn: 8 }, 1]);
  w.registered.get('rocketbrain.desktop.structure.usages')();
  w.registered.get('rocketbrain.desktop.structure.documentation')();
  assert.deepEqual(w.state.dispatched, [['alt+f7', w.editor], ['ctrl+q', w.editor]]);
  // Any other key of the editor is told by its binding.
  w.registered.get('rocketbrain.desktop.structure.key')('shift+f6'); w.registered.get('rocketbrain.desktop.structure.key')();
  assert.deepEqual(w.state.dispatched.splice(2).map(([key, target]) => [key, target === w.editor]), [['shift+f6', true]]);
  tree.focus = [{ label: 'no member' }];
  w.registered.get('rocketbrain.desktop.structure.usages')();
  assert.equal(w.state.dispatched.length, 2);
});

test('the second stroke of a key of two goes to its command and into no search box', () => {
  const w = workbench(), rows = [{ label: 'fern' }, { label: 'xylem' }], tree = w.state.tree = nativeTree(w.list, rows), given = 'ctrl+alt+x f';
  // Problems and the Git trees have boxes of their own, which listen on their part of the window.
  const problems = w.make('div', 'markers-panel', w.side), other = w.make('div', 'monaco-list', problems), taken = [];
  problems.addEventListener('keydown', event => { if (event.key.length === 1 && !event.ctrlKey && !event.altKey) { taken.push(event.key); event.preventDefault(); event.stopPropagation(); } }, true);
  for (const place of [w.list, other]) {
    w.state.dispatched = [];
    w.press(place, 'x', { ctrlKey: true, altKey: true }); w.press(place, 'Shift', { shiftKey: true });
    const event = w.press(place, 'f');
    assert.deepEqual(w.state.dispatched, [[given, place]], 'once');
    assert.deepEqual([w.box(), taken, event.defaultPrevented], [null, [], true]);
  }
  // A search that is open ends with the first stroke, and a second stroke that belongs to no key does nothing.
  tree.focus = [rows[0]]; w.state.dispatched = [];
  w.press(w.list, 'x'); assert.deepEqual(tree.focus, [rows[1]]);
  w.press(w.list, 'x', { ctrlKey: true, altKey: true }); assert.equal(w.box(), null);
  w.press(w.list, 'e'); assert.deepEqual([w.box(), w.state.dispatched], [null, []]);
  // The letters after that are text again, and so is a letter in a field or in the editor.
  w.press(w.list, 'f'); assert.equal(w.box().textContent, 'f'); w.press(w.list, 'Escape');
  w.press(other, 'f'); assert.deepEqual(taken, ['f']);
  for (const place of [w.make('input', '', w.side), w.editor]) { w.press(place, 'x', { ctrlKey: true, altKey: true }); w.press(place, 'f'); }
  assert.equal(w.state.dispatched.length, 2, 'the key service itself hears those');
});

test('the File Structure popup shows the rows as a tree and answers with the chosen one', async () => {
  const w = workbench(), popup = () => w.root.querySelector('.rb-file-structure'), lines = () => popup().querySelectorAll('[role="treeitem"]');
  const labels = () => lines().map(line => `${line.attributes['aria-selected'] === 'true' ? '>' : ' '}${line.textContent}`);
  const rows = [{ depth: 0, label: 'garden', icon: 'object' }, { depth: 1, label: 'beds', icon: 'array' }, { depth: 2, label: 'object', icon: 'object' }, { depth: 1, label: 'wet', icon: 'value', detail: 'false' }, { depth: 0, chip: 'GET', label: '/ping', detail: 'shop.test' }];
  let answer = w.registered.get('rocketbrain.desktop.fileStructure')({ title: 'plot.json', rows, selected: 3 });
  assert.deepEqual([popup().style.cssText.includes('width:540px;height:539px'), popup().style.left, popup().style.top], [true, '370px', '130.5px']);
  assert.equal(popup().children[0].textContent, 'plot.json');
  assert.equal(popup().querySelector('input'), null, 'only an HTML file has the check box');
  // The first level stands open, deeper rows are closed; the row at the caret is the chosen one.
  assert.deepEqual(labels(), [' garden', ' beds', '>pwetfalse', ' GET/pingshop.test']);
  const key = (name, more = {}) => popup().fire('keydown', { key: name, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {}, stopPropagation() {}, ...more });
  key('ArrowUp'); key('ArrowRight');
  assert.deepEqual(labels(), [' garden', '>beds', ' object', ' pwetfalse', ' GET/pingshop.test']);
  key('ArrowRight'); key('ArrowLeft'); key('ArrowLeft');
  assert.deepEqual(labels(), [' garden', '>beds', ' pwetfalse', ' GET/pingshop.test']);
  key('End'); key('Enter');
  assert.deepEqual(await answer, { row: 4 });
  assert.equal(popup(), null);
  // Escape answers nothing and gives the editor the focus back; the check box and Ctrl+F12 switch the outline.
  answer = w.registered.get('rocketbrain.desktop.fileStructure')({ title: 'page.html', box: { label: 'HTML5 Outline (Ctrl+F12)', checked: false }, rows: [] });
  assert.equal(popup().querySelector('label').textContent, 'HTML5 Outline (Ctrl+F12)');
  key('Enter'); key('F12', { ctrlKey: true });
  assert.deepEqual([await answer, w.state.editor], [{ box: true }, 0]);
  answer = w.registered.get('rocketbrain.desktop.fileStructure')({ title: 'words.txt', rows: [] });
  assert.deepEqual(labels(), []);
  key('Escape');
  assert.deepEqual([await answer, w.state.editor, popup()], [undefined, 1, null]);
});

test('the rows Show in View Options of an SQL file ask the extension, and the marks follow what it answers', async () => {
  const w = workbench(), all = { ddl: true, dml: true, other: true, select: true }, asked = [];
  w.registered.set('rocketbrain.sql.structure.show', shown => { asked.push(shown); return { ...all, dml: false }; });
  w.sqlStructureShown.ask({ ...all, other: false }); await new Promise(setImmediate);
  assert.deepEqual([asked, w.sqlStructureShown.shown], [[{ ...all, other: false }], { ...all, dml: false }]);
  w.registered.get('rocketbrain.desktop.sqlStructureShown')({ ...all, select: false }); assert.deepEqual(w.sqlStructureShown.shown, { ...all, select: false });
  for (const wrong of [undefined, {}, { ...all, ddl: 1 }]) w.registered.get('rocketbrain.desktop.sqlStructureShown')(wrong);
  assert.deepEqual(w.sqlStructureShown.shown, { ...all, select: false }, 'nothing else is taken');
  w.connected.dispose(); assert.equal(w.sqlStructureShown.ask, undefined);
});

// The row of the tool window puts the focus into the changes and ticks nothing; Commit… is the one that ticks them and goes to the message.
test('the menu row Commit opens our Commit window in both modes', () => {
  const menus = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  for (const name of ['intellijMainMenuSpec', 'datagripMainMenuSpec']) {
    const spec = menus.split('\n').find(line => line.startsWith(`export const ${name}`));
    assert.deepEqual(spec.match(/\{"t":"Commit","k":"Alt\+0","c":"[^"]*"\}/gu), ['{"t":"Commit","k":"Alt+0","c":"rocketbrain.gitCommit.focus"}'], name);
    assert.equal(spec.includes('"c":"workbench.view.scm"'), false, name);
  }
});
