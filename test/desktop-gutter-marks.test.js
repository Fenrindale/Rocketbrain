'use strict';

// The marks of inheritance and recursion in the glyph margin: their lanes beside the arrows of Run and the breakpoints, the tooltip, the
// click and the list of several targets (desktop/workbench/rocketbrainGutterMarks.ts).

const assert = require('node:assert/strict');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');

const commands = new Map(), registered = [], module_ = { exports: {} };
const code = buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainGutterMarks.ts')], bundle: true, write: false, format: 'cjs', platform: 'node',
  external: ['../../base/*', '../../editor/*', '../../platform/*', '../services/*'] }).outputFiles[0].text;
new Function('module', 'exports', 'require', code)(module_, module_.exports, name => /commands\.js$/.test(name) ? { CommandsRegistry: { registerCommand: (id, run) => commands.set(id, run) }, ICommandService: 'commands' }
  : /contextkey\.js$/.test(name) ? { IContextKeyService: 'context' } : /keybinding\.js$/.test(name) ? { IKeybindingService: 'keys' } : /editorService\.js$/.test(name) ? { IEditorService: 'editors' }
    : { Registry: { as: id => ({ registerConfiguration: node => registered.push([id, node]) }) } });
const { createGutterMarks, gutterMarkCells, gutterMarkSettings } = module_.exports, codeFoldCarriedClass = 'rocketbrain-fold-carried';

// ---- A page and an editor as far as the marks touch them -------------------------------------------------------------------
class Node_ {
  constructor(document, tag) { this.ownerDocument = document; this.tagName = tag; this.children = []; this.parent = undefined; this.className = ''; this.attributes = {}; this.listeners = []; this.textContent = ''; this.box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const values = {}; this.style = new Proxy(values, { get: (target, key) => key === 'setProperty' ? (name, value) => { target[name] = value; } : target[key] }); }
  get classList() { const names = () => this.className.split(/\s+/u).filter(Boolean); return { contains: name => names().includes(name), add: name => { if (!names().includes(name)) this.className = [...names(), name].join(' '); } }; }
  get isConnected() { for (let node = this; node; node = node.parent) if (node === this.ownerDocument.body || node === this.ownerDocument.head) return true; return false; }
  get offsetWidth() { return this.box.width; } get offsetHeight() { return this.box.height; }
  append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this); this.parent = undefined; }
  contains(node) { for (let other = node; other; other = other.parent) if (other === this) return true; return false; }
  closest(selector) { for (let node = this; node; node = node.parent) if (node.classList.contains(selector.slice(1))) return node; return null; }
  all() { return this.children.flatMap(node => [node, ...node.all()]); }
  querySelector(selector) { return this.all().find(node => node.classList.contains(selector.slice(1))) ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); } getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, run, capture = false) { this.listeners.push({ type, run, capture }); }
  removeEventListener(type, run, capture = false) { this.listeners = this.listeners.filter(item => item.type !== type || item.run !== run || item.capture !== capture); }
  getBoundingClientRect() { return this.box; }
  focus() { this.ownerDocument.activeElement = this; } scrollIntoView() {}
}
function page() {
  const document = { activeElement: null, listeners: [], createElement: tag => new Node_(document, tag), getElementById: id => [...document.head.all(), ...document.body.all()].find(node => node.id === id) ?? null,
    addEventListener(type, run, capture = false) { document.listeners.push({ type, run, capture }); }, removeEventListener(type, run) { document.listeners = document.listeners.filter(item => item.type !== type || item.run !== run); } };
  document.head = new Node_(document, 'head'); document.body = new Node_(document, 'body');
  document.defaultView = { innerWidth: 1200, innerHeight: 800, getComputedStyle: () => ({ fontFamily: 'Test Mono' }), addEventListener() {}, removeEventListener() {} };
  const workbench = document.createElement('div'); workbench.className = 'monaco-workbench'; document.body.append(workbench);
  return { document, workbench };
}
/** A press or a move as the page hands it from the outermost node inwards. Answers whether the editor would still hear of it. */
function send(target, type, more = {}) {
  const event = { type, target, button: 0, clientX: 30, clientY: 0, isPrevented: false, isStopped: false, preventDefault() { this.isPrevented = true; }, stopPropagation() { this.isStopped = true; }, ...more };
  const chain = []; for (let node = target; node; node = node.parent) chain.unshift(node);
  for (const node of chain) { for (const item of [...node.listeners]) if (item.type === type && item.capture) item.run(event); if (event.isStopped) return event; }
  for (const node of chain.reverse()) for (const item of [...node.listeners]) if (item.type === type && !item.capture) item.run(event);
  return event;
}
const LINE = 20;
/** An editor of 20 px lines. glyphs(): the marks it would draw, by line and lane; others: what else stands in its glyph margin. */
function editorOf(view, uri, version = 3, lineCount = 40) {
  const container = view.document.createElement('div'), lines = view.document.createElement('div'), margin = view.document.createElement('div'); lines.className = 'view-lines'; margin.className = 'glyph-margin-widgets'; container.append(lines, margin); view.workbench.append(container);
  const listeners = { model: [], scroll: [], decorations: [] }, on = name => run => { listeners[name].push(run); return { dispose() { listeners[name] = listeners[name].filter(other => other !== run); } }; };
  let model = { uri: { toString: () => uri }, version, getVersionId() { return this.version; }, getLineCount: () => lineCount }, own = [], sets = 0; const others = [];
  const editor = { getModel: () => model, getContainerDomNode: () => container, onDidChangeModel: on('model'), onDidScrollChange: on('scroll'),
    getLineDecorations: line => [...own, ...others].filter(item => item.range.startLineNumber === line),
    getTargetAtClientPoint: (_x, y) => ({ position: { lineNumber: Math.floor(y / LINE) + 1 } }),
    createDecorationsCollection: () => ({ get length() { return own.length; }, set(list) { own = list.map(item => ({ ...item })); sets++; }, clear() { if (own.length) { own = []; sets++; } }, onDidChange: on('decorations') }) };
  return { editor, container, model: () => model, get sets() { return sets; },
    glyphs: () => own.map(item => `${item.range.startLineNumber}:${item.options.glyphMargin.position}:${/codicon-rocketbrain-mark-(\w+)/u.exec(item.options.glyphMarginClassName)[1]}`).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b)),
    options: () => own.map(item => item.options),
    /** What is drawn in one cell. */
    cell: (line, lane) => own.find(item => item.range.startLineNumber === line && item.options.glyphMargin.position === lane)?.options,
    /** The node the editor draws for a mark of a line. */
    glyph(line, kind, left = 4) { const node = view.document.createElement('div'); node.className = `cgmr codicon codicon-rocketbrain-mark-${kind}`; node.box = { left, top: (line - 1) * LINE, right: left + LINE, bottom: line * LINE, width: LINE, height: LINE }; margin.append(node); return node; },
    add(line, lane, className, zIndex) { const item = { range: { startLineNumber: line }, options: { description: 'other', glyphMarginClassName: className, glyphMargin: { position: lane }, zIndex } }; others.push(item); for (const run of listeners.decorations) run({ affectsGlyphMargin: true }); return () => { others.splice(others.indexOf(item), 1); for (const run of listeners.decorations) run({ affectsGlyphMargin: true }); }; },
    setModel(next) { model = next && { uri: { toString: () => next.uri }, version: next.version, getVersionId() { return this.version; }, getLineCount: () => lineCount }; own = []; for (const run of listeners.model) run(); },
    scroll() { for (const run of listeners.scroll) run(); } };
}
function setup({ rest = 0, ...more } = {}) {
  const view = page(), first = editorOf(view, 'file:///p/Tap.java'), state = { editors: [first.editor], shown: true, described: [], navigated: [], answer: undefined, tip: undefined, key: undefined };
  const marks = createGutterMarks({ editors: () => state.editors, shown: () => state.shown, key: command => state.key?.[command], rest, ...more,
    describe: async request => { state.described.push(request); await state.wait; return state.tip; }, navigate: async request => { state.navigated.push(request); return typeof state.answer === 'function' ? state.answer(request) : state.answer; } });
  marks.sync();
  return { view, first, state, marks, tips: () => view.workbench.children.filter(node => node.classList.contains('rb-gutter-tip')), lists: () => view.workbench.children.filter(node => node.classList.contains('rb-vision-choose')) };
}
const turn = () => sleep(5);

test('a line with marks fills two columns; an arrow of Run and a breakpoint keep their lanes', () => {
  const cells = (up, down, left, right) => gutterMarkCells(up, down, { left, right }).map(cell => `${cell.lane}:${cell.kind}`);
  // Alone: up at the left, down at the right, and an empty place where one is missing.
  assert.deepEqual(cells('overriding', 'overridden', false, false), ['1:overriding', '3:overridden']);
  assert.deepEqual(cells('implementing', undefined, false, false), ['1:implementing', '3:blank']);
  assert.deepEqual(cells(undefined, 'recursive', false, false), ['1:blank', '3:recursive']);
  // A breakpoint has the right lane: the mark that points down moves beside it, into the empty place when it is alone. A third lane would
  // move the whole text to the right.
  assert.deepEqual(cells('overriding', 'overridden', false, true), ['1:overriding', '2:overridden']);
  assert.deepEqual(cells(undefined, 'implemented', false, true), ['1:implemented']);
  assert.deepEqual(cells(undefined, 'recursive', false, true), ['1:recursive']);
  assert.deepEqual(cells('overriding', undefined, false, true), ['1:overriding']);
  // An arrow of Run has the left lane.
  assert.deepEqual(cells('overriding', 'overridden', true, false), ['2:overriding', '3:overridden']);
  assert.deepEqual(cells('overriding', undefined, true, false), ['3:overriding']);
  assert.deepEqual(cells(undefined, 'overridden', true, false), ['3:overridden']);
  // Both: one lane is left.
  assert.deepEqual(cells('overriding', 'overridden', true, true), ['2:overriding']);
  assert.deepEqual(cells(undefined, 'overridden', true, true), ['2:overridden']);
});

test('the marks of a text are drawn for the version they belong to, and stay with it while it is typed in', () => {
  const { first, state, marks, view } = setup(), uri = 'file:///p/Tap.java';
  marks.set(uri, 3, [{ line: 4, kind: 'overridden' }, { line: 7, kind: 'implementing' }, { line: 17, kind: 'overriding' }, { line: 17, kind: 'overridden' }, { line: 18, kind: 'recursive' }, { line: 90, kind: 'recursive' }]);
  assert.deepEqual(first.glyphs(), ['5:1:blank', '5:3:overridden', '8:1:implementing', '8:3:blank', '18:1:overriding', '18:3:overridden', '19:1:blank', '19:3:recursive'], 'lines count from 1 in the editor; line 91 is not in the text');
  // Above the dot that offers a breakpoint, below a breakpoint; each mark moves with its line and never grows.
  assert.deepEqual([...new Set(first.options().map(item => `${item.zIndex} ${item.stickiness} ${item.description}`))], ['1 1 Rocketbrain gutter mark']);
  assert.equal(first.options().every(item => item.glyphMarginClassName.includes('codicon-')), true, 'the breakpoints of Code OSS take a line as free only when its glyphs are codicons');
  // The marks of a later text wait for it; those of an earlier text stay as the editor has moved them.
  const drawn = first.sets; marks.set(uri, 4, [{ line: 5, kind: 'overridden' }]);
  assert.equal(first.sets, drawn); assert.equal(first.glyphs().length, 8);
  first.model().version = 4; marks.set(uri, 4, [{ line: 5, kind: 'overridden' }]);
  assert.deepEqual(first.glyphs(), ['6:1:blank', '6:3:overridden']);
  marks.set(uri, 4, [{ line: 5, kind: 'overridden' }]); assert.equal(first.sets, drawn + 1, 'the same marks are not drawn twice');
  // Another text in the editor, and back: the editor has taken the marks off with the text.
  first.setModel({ uri: 'file:///p/Other.java', version: 1 }); assert.deepEqual(first.glyphs(), []);
  first.setModel({ uri, version: 4 }); assert.deepEqual(first.glyphs(), ['6:1:blank', '6:3:overridden']);
  // The same by way of a text whose own marks have not arrived for its version yet.
  marks.set('file:///p/Late.java', 9, [{ line: 1, kind: 'recursive' }]); first.setModel({ uri: 'file:///p/Late.java', version: 8 }); assert.deepEqual(first.glyphs(), []);
  first.setModel({ uri, version: 4 }); assert.deepEqual(first.glyphs(), ['6:1:blank', '6:3:overridden']);
  // The window of the database shows none; back in that of Java they return.
  state.shown = false; marks.sync(); assert.deepEqual(first.glyphs(), []);
  state.shown = true; marks.sync(); assert.deepEqual(first.glyphs(), ['6:1:blank', '6:3:overridden']);
  // A second editor of the text gets them, an editor that left the screen loses them, and no marks clear the line.
  const second = editorOf(view, uri, 4); state.editors = [second.editor]; marks.sync();
  assert.deepEqual([first.glyphs(), second.glyphs()], [[], ['6:1:blank', '6:3:overridden']]);
  marks.set(uri, 4, []); assert.deepEqual(second.glyphs(), []);
  marks.dispose();
});

test('a breakpoint or an arrow of Run that comes to a line moves the marks beside it', async () => {
  const { first, marks } = setup(), uri = 'file:///p/Tap.java';
  marks.set(uri, 3, [{ line: 4, kind: 'overridden' }, { line: 9, kind: 'implementing' }, { line: 9, kind: 'overridden' }]);
  assert.deepEqual(first.glyphs(), ['5:1:blank', '5:3:overridden', '10:1:implementing', '10:3:overridden']);
  // The dot that offers a breakpoint is below the marks: nothing moves, so the text does not jump under the pointer.
  const drawn = first.sets, hint = first.add(5, 3, 'codicon-debug-hint', 0); await turn(); assert.equal(first.sets, drawn); hint();
  const point = first.add(5, 3, 'codicon-debug-breakpoint', 9999); await turn();
  assert.deepEqual(first.glyphs(), ['5:1:overridden', '10:1:implementing', '10:3:overridden']);
  const run = first.add(10, 1, 'codicon-rocketbrain-java-main', 1); await turn();
  assert.deepEqual(first.glyphs(), ['5:1:overridden', '10:2:implementing', '10:3:overridden']);
  point(); run(); await turn();
  assert.deepEqual(first.glyphs(), ['5:1:blank', '5:3:overridden', '10:1:implementing', '10:3:overridden']);
  marks.dispose();
});

test('the empty place beside a mark offers the breakpoint, and a mark does not', async () => {
  const { view, first, marks } = setup(), uri = 'file:///p/Tap.java', offer = { value: 'Click to add a breakpoint' };
  // Line 5 has its mark at the right, line 8 at the left; the text for the right lane comes from Code OSS (java-gutter-breakpoints.test.js).
  marks.set(uri, 3, [{ line: 4, kind: 'overridden' }, { line: 7, kind: 'implementing' }]);
  const said = (line, lane) => { const { glyphMarginClassName, glyphMarginHoverMessage } = first.cell(line, lane); return [glyphMarginClassName.split(' ').includes('codicon-debug-hint'), glyphMarginHoverMessage]; };
  assert.deepEqual([said(5, 1), said(5, 3)], [[true, offer], [false, undefined]]); assert.deepEqual([said(8, 1), said(8, 3)], [[false, undefined], [true, undefined]]);
  // The dot of Code OSS is what the class brings along. Nothing of ours covers it while the pointer is there, and only then it is seen.
  const [rule] = view.document.head.children.flatMap(node => node.textContent.split('\n')).filter(text => text.includes("content: ''")), blank = rule.split(',').map(selector => selector.trim()).filter(selector => selector.includes('mark-blank'));
  assert.deepEqual(blank, ['.monaco-editor .glyph-margin-widgets .cgmr.codicon-rocketbrain-mark-blank:not(:hover)::before']);
  marks.dispose();
});

test('the mark of a statement in a folded method stands beside its first line, and a tooltip and a click ask for its own line', async () => {
  const folded = new Map([[12, 11], [16, 15], [20, 19]]); let tell, isHeard = true;
  const { first, state, marks } = setup({ lineOf: (_, line) => folded.get(line) ?? line, onLines: run => { tell = run; return { dispose() { isHeard = false; } }; } }), uri = 'file:///p/Tap.java';
  // The heads: one without a mark, one with a mark at the left, and one whose own mark has the place at the right.
  marks.set(uri, 3, [{ line: 11, kind: 'recursive' }, { line: 14, kind: 'overriding' }, { line: 15, kind: 'recursive' }, { line: 18, kind: 'overridden' }, { line: 19, kind: 'recursive' }]);
  assert.deepEqual(first.glyphs(), ['11:1:blank', '11:3:recursive', '15:1:overriding', '15:3:recursive', '19:1:blank', '19:3:overridden']);
  state.answer = { status: 'opened' }; state.tip = { lines: [[{ text: 'Recursive call' }]] };
  for (const [line, kind, own] of [[15, 'overriding', 14], [19, 'overridden', 18]]) {
    const glyph = first.glyph(line, kind), at = { clientY: (line - 1) * LINE + 3 }; send(glyph, 'mousemove', at); await turn(); send(glyph, 'mousedown', at); await turn();
    assert.deepEqual([state.described.at(-1), state.navigated.at(-1)], Array(2).fill({ uri, version: 3, line: own, kind }), `${kind} beside line ${line}`);
  }
  // A round arrow leads nowhere: one of a hidden statement has the class by which the folds know a mark to open (code-folds.test.js), and the editor gets the click.
  const asked = state.navigated.length;
  for (const line of [11, 15]) {
    const glyph = first.glyph(line, 'recursive'), at = { clientY: (line - 1) * LINE + 3 }; send(glyph, 'mousemove', at); await turn(); assert.deepEqual(state.described.at(-1), { uri, version: 3, line, kind: 'recursive' });
    const click = send(glyph, 'mousedown', at); await turn(); assert.deepEqual([click.isPrevented, click.isStopped, state.navigated.length], [false, false, asked]);
    assert.equal(first.cell(line, 3).glyphMarginClassName, `codicon-rocketbrain-mark-recursive ${codeFoldCarriedClass}`);
  }
  assert.ok(![[11, 1], [15, 1], [19, 1], [19, 3]].some(([line, lane]) => first.cell(line, lane).glyphMarginClassName.includes(codeFoldCarriedClass)), 'the others keep their click');
  // The method is opened: only the editor that is named draws its marks anew.
  const drawn = first.sets; folded.delete(12); tell({}); assert.equal(first.sets, drawn); tell(first.editor); assert.deepEqual(first.glyphs().slice(0, 2), ['12:1:blank', '12:3:recursive']);
  send(first.glyph(12, 'recursive'), 'mousedown', { clientY: 11 * LINE + 3 }); await turn(); assert.equal(state.navigated.at(-1).line, 11); assert.equal(first.cell(12, 3).glyphMarginClassName, 'codicon-rocketbrain-mark-recursive');
  marks.dispose(); assert.equal(isHeard, false);
});

test('a click on a mark belongs to the mark; a click beside it is left to the editor and its breakpoints', async () => {
  const { first, state, marks, lists } = setup(), uri = 'file:///p/Tap.java';
  marks.set(uri, 3, [{ line: 4, kind: 'overridden' }, { line: 7, kind: 'implementing' }]);
  state.answer = { status: 'opened' };
  const up = send(first.glyph(8, 'implementing'), 'mousedown', { clientY: 7 * LINE + 3 }); await turn();
  assert.deepEqual([up.isPrevented, up.isStopped], [true, true], 'the editor neither moves the caret nor sets a breakpoint');
  assert.deepEqual(state.navigated, [{ uri, version: 3, line: 7, kind: 'implementing' }]); assert.equal(lists().length, 0);
  // The empty place beside a mark, the right button, and a glyph of something else.
  for (const [node, more] of [[first.glyph(8, 'blank'), {}], [first.glyph(8, 'implementing'), { button: 2 }], [Object.assign(first.glyph(8, 'x'), { className: 'cgmr codicon codicon-debug-breakpoint' }), {}]]) {
    const other = send(node, 'mousedown', { clientY: 7 * LINE + 3, ...more }); assert.deepEqual([other.isPrevented, other.isStopped], [false, false]);
  }
  assert.equal(state.navigated.length, 1);
  // While the text is ahead of its marks a click does nothing yet.
  first.model().version = 4; send(first.glyph(8, 'implementing'), 'mousedown', { clientY: 7 * LINE + 3 }); await turn(); assert.equal(state.navigated.length, 1); first.model().version = 3;
  // Several targets: the list opens at the mark; the chosen row is opened.
  const rows = [{ label: 'Drip', detail: '(shop)', where: 'shop-app', icon: 'symbol-class' }, { label: 'Tap', detail: '(shop)', where: 'shop-app', icon: 'symbol-class' }];
  state.answer = request => request.row === undefined && !request.find ? { status: 'several', title: 'Choose Implementation of Pipe (2 found)', rows } : { status: 'opened' };
  const glyph = first.glyph(5, 'overridden', 24); send(glyph, 'mousedown', { clientY: 4 * LINE + 3 }); await turn();
  const [list] = lists(); assert.ok(list, 'the list of Implementation(s)');
  assert.equal(list.getAttribute('aria-label'), 'Choose Implementation of Pipe (2 found)');
  assert.deepEqual([list.style.left, list.style.top], ['24px', `${5 * LINE}px`], 'below the mark, at its left edge');
  const names = list.all().filter(node => node.classList.contains('rb-vision-choose-row')); assert.equal(names.length, 2);
  send(names[1], 'click'); await turn();
  assert.deepEqual(state.navigated.at(-1), { uri, version: 3, line: 4, kind: 'overridden', row: 1 }); assert.equal(lists().length, 0);
  // Its button sends the targets to the Find tool window.
  send(first.glyph(5, 'overridden', 24), 'mousedown', { clientY: 4 * LINE + 3 }); await turn();
  send(lists()[0].all().find(node => node.classList.contains('rb-vision-choose-all')), 'click'); await turn();
  assert.deepEqual(state.navigated.at(-1), { uri, version: 3, line: 4, kind: 'overridden', find: true });
  marks.dispose();
});

test('a second press calls the first one off: one list, whatever the engine takes for the answer', async () => {
  const { first, state, marks, lists } = setup(), uri = 'file:///p/Tap.java', several = { status: 'several', title: 'Two found', rows: [{ label: 'Drip' }, { label: 'Leak' }] }, answers = [];
  marks.set(uri, 3, [{ line: 1, kind: 'overridden' }]); state.answer = () => new Promise(resolve => answers.push(resolve));
  const glyph = first.glyph(2, 'overridden', 44), press = (target = glyph) => send(target, 'mousedown', { clientX: 48, clientY: 25 });
  press(); press(); assert.equal(answers.length, 2); for (const answer of answers.splice(0)) { answer(several); await turn(); }
  assert.equal(lists().length, 1); marks.sync(); press(); await turn(); assert.equal(lists().length, 0, 'the next press closes it');
  // A press beside the marks calls the answer off, too.
  press(first.container); answers.shift()(several); await turn(); assert.equal(lists().length, 0);
  // The editor shows another version of the text, another text or nothing any more when the answer comes.
  press(); first.model().version = 4; answers.shift()(several); await turn(); assert.equal(lists().length, 0); first.model().version = 3;
  press(); first.setModel({ uri: 'file:///p/Leak.java', version: 3 }); answers.shift()(several); await turn(); assert.equal(lists().length, 0); first.setModel({ uri, version: 3 });
  press(); state.editors = []; marks.sync(); answers.shift()(several); await turn(); assert.equal(lists().length, 0); state.editors = [first.editor]; marks.sync();
  press(); answers.shift()(several); await turn(); assert.equal(lists().length, 1); marks.dispose(); assert.equal(lists().length, 0);
});

test('no tooltip lies over the list of targets', async () => {
  const { first, state, marks, lists, tips } = setup(), answers = []; state.tip = { lines: [[{ text: 'Is subclassed by' }]] };
  marks.set('file:///p/Tap.java', 3, [{ line: 1, kind: 'overridden' }]); state.answer = () => new Promise(resolve => answers.push(resolve));
  const glyph = first.glyph(2, 'overridden', 44), move = clientX => send(glyph, 'mousemove', { clientX, clientY: 25 }), several = { status: 'several', title: 'Two found', rows: [{ label: 'Drip' }, { label: 'Leak' }] };
  // The pointer moves while the engine looks: the tooltip goes when the list comes, and none comes while that is open.
  send(glyph, 'mousedown', { clientX: 48, clientY: 25 }); move(49); await turn(); assert.equal(tips().length, 1);
  answers.shift()(several); await turn(); assert.deepEqual([lists().length, tips().length], [1, 0]);
  move(50); await turn(); assert.deepEqual([lists().length, tips().length], [1, 0]);
  // A tooltip the extension is still asked for when the list opens does not come behind it either.
  send(glyph, 'mousedown', { clientX: 48, clientY: 25 }); let told; state.wait = new Promise(resolve => { told = resolve; }); move(51); await turn();
  answers.shift()(several); await turn(); told(); state.wait = undefined; await turn(); assert.deepEqual([lists().length, tips().length], [1, 0]);
  send(first.container, 'mousedown', { clientX: 300, clientY: 25 }); marks.dispose();
});

test('the tooltip of a mark comes when the pointer rests on it', async () => {
  const { first, state, marks, tips, view } = setup(), uri = 'file:///p/Tap.java';
  marks.set(uri, 3, [{ line: 4, kind: 'implemented' }, { line: 7, kind: 'implementing' }]);
  state.tip = { lines: [[{ text: 'Is implemented by' }], [{ text: 'Anonymous', look: 'chip' }, { text: 'in' }, { text: 'backup', look: 'field' }, { text: 'in' }, { text: 'Tap', look: 'chip' }, { text: '(shop)', look: 'place' }], [{ text: 'FINE', look: 'chip' }, { text: 'in' }, { text: 'FINE', look: 'constant' }]],
    foot: { text: 'Ctrl+Alt+B', command: 'rocketbrain.java.goToImplementation' } };
  const glyph = first.glyph(5, 'implemented', 24), over = { clientY: 4 * LINE + 3 };
  send(glyph, 'mousemove', over); send(glyph, 'mousemove', over); await turn();
  assert.deepEqual(state.described, [{ uri, version: 3, line: 4, kind: 'implemented' }], 'asked once, however the pointer moves on the mark');
  const [tip] = tips(); assert.ok(tip); assert.equal(tip.getAttribute('role'), 'tooltip');
  assert.deepEqual(tip.children.map(row => [row.className, row.children.map(part => `${part.textContent}|${part.className}`)]), [
    ['rb-gutter-tip-head', ['Is implemented by|rb-gutter-tip-text']],
    ['rb-gutter-tip-row', ['Anonymous|rb-gutter-tip-chip', 'in|rb-gutter-tip-text', 'backup|rb-gutter-tip-chip rb-gutter-tip-field', 'in|rb-gutter-tip-text', 'Tap|rb-gutter-tip-chip', '(shop)|rb-gutter-tip-chip rb-gutter-tip-place']],
    ['rb-gutter-tip-row', ['FINE|rb-gutter-tip-chip', 'in|rb-gutter-tip-text', 'FINE|rb-gutter-tip-chip rb-gutter-tip-constant']],
    ['rb-gutter-tip-foot', []]]);
  assert.equal(tip.children.at(-1).textContent, 'Press Ctrl+Alt+B to navigate');
  assert.equal(tip.style['--rb-gutter-tip-code'], 'Test Mono', 'the names stand in the font of the editor');
  assert.deepEqual([tip.style.left, tip.style.top], ['50px', `${4 * LINE - 12}px`], 'beside the mark');
  // It goes when the pointer leaves the mark, when the text scrolls and with a press.
  send(first.container, 'mousemove', over); assert.equal(tips().length, 0);
  for (const leave of [() => first.scroll(), () => send(first.container, 'mouseleave'), () => send(first.glyph(5, 'blank'), 'mousedown', over)]) { send(glyph, 'mousemove', over); await turn(); assert.equal(tips().length, 1); leave(); assert.equal(tips().length, 0); }
  // The key is the one of the keymap, when the command has one.
  state.key = { 'rocketbrain.java.goToImplementation': 'Ctrl+Alt+Shift+I' }; send(glyph, 'mousemove', over); await turn();
  assert.equal(tips()[0].children.at(-1).textContent, 'Press Ctrl+Alt+Shift+I to navigate');
  // A call of the method itself has one line and no key; the pointer that has moved on gets no tooltip of the mark it left.
  send(first.container, 'mousemove', over); state.tip = { lines: [[{ text: 'Recursive call' }]] };
  const other = first.glyph(8, 'implementing'); send(other, 'mousemove', { clientY: 7 * LINE + 3 }); await turn();
  assert.deepEqual(tips()[0].children.map(row => row.className), ['rb-gutter-tip-head']);
  const asked = state.described.length; send(glyph, 'mousemove', over); send(first.container, 'mousemove', over); await turn();
  assert.equal(tips().length, 0); assert.equal(state.described.length, asked, 'nothing is asked for a mark the pointer only passed');
  // The answer for a mark comes after the pointer has left it: no tooltip.
  let answer; state.wait = new Promise(resolve => { answer = resolve; }); send(glyph, 'mousemove', over); await turn(); assert.equal(state.described.length, asked + 1);
  send(first.container, 'mousemove', over); answer(); await turn(); assert.equal(tips().length, 0); state.wait = undefined;
  // One style for the page: every mark has a picture for the light and for the dark themes.
  const styles = view.document.head.children.filter(node => node.id === 'rb-gutter-marks-style'); assert.equal(styles.length, 1);
  for (const kind of ['implementing', 'overriding', 'implemented', 'overridden', 'recursive']) {
    const pictures = [...styles[0].textContent.matchAll(new RegExp(`(\\S+) \\.glyph-margin-widgets \\.cgmr\\.codicon-rocketbrain-mark-${kind} \\{ background-image: (url\\("data:image/svg\\+xml,[^"]+"\\)); \\}`, 'gu'))].map(found => [found[1], found[2]]);
    assert.deepEqual(pictures.map(([theme]) => theme), ['.monaco-editor', '.hc-black'], kind); assert.notEqual(pictures[0][1], pictures[1][1], kind);
  }
  assert.match(styles[0].textContent, /\.vs-dark \.glyph-margin-widgets \.cgmr\.codicon-rocketbrain-mark-recursive, \.hc-black /u);
  marks.dispose(); assert.equal(first.container.listeners.length, 0);
});

test('the commands of the extension start the marks with their settings and hand them over', () => {
  const editor = editorOf(page(), 'file:///p/Tap.java'), listeners = [], changes = [], executed = []; let mode = 'intellij'; const services = { editors: { visibleTextEditorControls: [editor.editor, { getModifiedEditor() {}, createDecorationsCollection() {}, getContainerDomNode() {} }], onDidVisibleEditorsChange: run => listeners.push(run) },
    commands: { executeCommand: async id => { executed.push(id); } }, keys: { lookupKeybinding: () => undefined }, context: { getContextKeyValue: () => mode, onDidChangeContext: run => changes.push(run) } };
  const accessor = { get: id => services[id] };
  assert.equal(registered.length, 0, 'nothing is registered before the extension asks');
  assert.equal(commands.get('rocketbrain.desktop.gutterMarks.start')(accessor), true);
  // Settings > Editor > General > Gutter Icons writes these: one for each row of the page, on for everybody.
  assert.equal(registered.length, 1); assert.equal(registered[0][0], 'base.contributions.configuration');
  assert.deepEqual(Object.entries(registered[0][1].properties).map(([key, value]) => [key, value.type, value.default, value.scope]), gutterMarkSettings.map(([, key]) => [key, 'boolean', true, 1]));
  assert.deepEqual(gutterMarkSettings.map(([label]) => label), ['Implemented method', 'Implementing method', 'Overridden method', 'Overriding method', 'Recursive call']);
  const set = commands.get('rocketbrain.desktop.gutterMarks.set');
  assert.equal(set(accessor, { uri: 'file:///p/Tap.java', version: 3, marks: [{ line: 2, kind: 'overridden' }, { line: -1, kind: 'overridden' }, { line: 3, kind: 'unknown' }, null] }), true);
  assert.deepEqual(editor.glyphs(), ['3:1:blank', '3:3:overridden'], 'only what is a mark; the comparison of two texts beside it has none');
  for (const bad of [undefined, {}, { uri: 'file:///p/Tap.java', version: '3', marks: [] }, { uri: 1, version: 3, marks: [] }, { uri: 'file:///p/Tap.java', version: 3 }]) assert.equal(set(accessor, bad), false);
  commands.get('rocketbrain.desktop.gutterMarks.start')(accessor); assert.equal(registered.length, 1, 'once for a window');
  // The window becomes that of the database: the marks go; another key of the window means nothing. The extension is asked for nothing: it
  // hears of the mode later, and what it reads before that would be read for the old one.
  for (const run of changes) run({ affectsSome: keys => keys.has('editorFocus') }); assert.equal(editor.glyphs().length, 2);
  mode = 'datagrip'; for (const run of changes) run({ affectsSome: keys => keys.has('rocketbrain.workspaceMode') }); assert.deepEqual(editor.glyphs(), []);
  mode = 'intellij'; for (const run of changes) run({ affectsSome: keys => keys.has('rocketbrain.workspaceMode') }); assert.equal(editor.glyphs().length, 2);
  assert.deepEqual(executed, []);
});
