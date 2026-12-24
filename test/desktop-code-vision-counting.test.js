'use strict';

// Which declarations the engine is asked to count for code vision (desktop/workbench/rocketbrainCodeVision.ts), and that the text stays in its
// place when their numbers come. The editor is a stand-in with rows of 20 px, of which ten fit on the screen; nothing here needs a browser.

const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: turn } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { DEFAULTS } = require('../src/inlay-hint-settings');

const made = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export { createCodeVision } from './rocketbrainCodeVision';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(made, made.exports);
const { createCodeVision } = made.exports, ROW = 20;

/** Line 1 is a class; its methods m0, m1, … start at the lines 3, 8, 13, … and have a body. */
const textOf = methods => ['class Shelf {', '', ...Array.from({ length: methods }, (_, index) => [`    int m${index}() {`, '        int a = 1;', '        return a;', '    }', '']).flat(), '}'];
const nameAt = line => line === 1 ? 'Shelf' : `m${(line - 3) / 5}`, methods = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => `m${from + index}`);

function open(t, { lines = textOf(40), language = 'java', options = {}, height = 200, scrollTop = 0, quiet = [] } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const listeners = {}, on = name => listener => { (listeners[name] ??= new Set()).add(listener); return { dispose: () => listeners[name].delete(listener) }; }, fire = (name, event) => { for (const listener of [...listeners[name] ?? []]) listener(event); };
  const element = () => ({ className: '', style: {}, children: [], append(...nodes) { this.children.push(...nodes); }, addEventListener() { }, removeEventListener() { }, classList: { add() { }, remove() { }, toggle() { }, contains: () => false }, get text() { return this.children.map(child => child.text ?? '').join('') || (this.textContent ?? ''); } });
  const document = { defaultView: { setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: id => clearTimeout(id) }, createElement: element }, zones = new Map(), hidden = []; let decorated = [], top = scrollTop, tall = height, next = 0;
  const modelOf = (name, own) => ({ lines: own, version: 1, uri: { scheme: 'file', toString: () => `file:///p/${name}` }, getVersionId() { return this.version; }, getLanguageId: () => language, getLineCount() { return this.lines.length; },
    getLineContent(line) { return this.lines[line - 1]; }, getLineMaxColumn(line) { return this.lines[line - 1].length + 1; }, getLineFirstNonWhitespaceColumn(line) { return this.lines[line - 1].search(/\S|$/u) + 1; } }); let model = modelOf('Shelf.java', lines);
  const isHidden = line => hidden.some(area => line >= area.startLineNumber && line <= area.endLineNumber);
  const topOf = line => { let rows = 0; for (let index = 1; index < line; index++) if (!isHidden(index)) rows++; return (rows + [...zones.values()].filter(zone => zone.afterLineNumber < line).length) * ROW; };
  const onScreen = () => model.lines.map((_, index) => index + 1).filter(line => !isHidden(line) && topOf(line) + ROW > top && topOf(line) < top + tall);
  const editor = { getModel: () => model, getContainerDomNode: element, _getViewModel: () => ({ getHiddenAreas: () => hidden }), getTopForLineNumber: topOf, getScrollTop: () => top, setScrollTop(value) { if (value === top) return; top = value; fire('scroll'); }, /* like the editor: a line that is not drawn has none */ getOffsetForColumn: (line, column) => onScreen().includes(line) ? (column - 1) * 8 : -1, getLayoutInfo: () => ({ width: 700, height: tall }),
    getVisibleRanges() { const ranges = []; for (const line of onScreen()) if (ranges.at(-1)?.endLineNumber === line - 1) ranges.at(-1).endLineNumber = line; else ranges.push({ startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }); return ranges; },
    createDecorationsCollection: () => ({ set(list) { decorated = list; }, clear() { decorated = []; } }), changeViewZones: change => change({ addZone(zone) { zones.set(`z${++next}`, zone); return `z${next}`; }, removeZone: id => zones.delete(id) }),
    onDidChangeModel: on('model'), onDidChangeModelContent: on('content'), onDidChangeHiddenAreas: on('hidden'), onDidScrollChange: on('scroll'), onDidLayoutChange: on('layout'), onDidFocusEditorText: on('focus'), onDidDispose: on('dispose') };
  const asked = [], reads = [], place = { answer: value => value, wait: undefined }, values = { ...DEFAULTS, ...options };
  const answers = {
    'rocketbrain.codeVision.declarations': ({ version }) => { reads.push(version); return version !== model.version ? null : { version, items: model.lines.flatMap((text, line) => { const name = /^\s*(?:class|int) (\w+)(?:\(\))? \{$/u.exec(text)?.[1]; return name ? [{ line, name, kind: line ? 5 : 4, position: { line, character: text.indexOf(name) }, usages: true, inheritors: !line, author: '' }] : []; }) }; },
    'rocketbrain.codeVision.count': async ({ version, line }) => { const name = /(\w+)(?:\(\))? \{$/u.exec(model.lines[line])[1]; asked.push(name); if (place.wait) await place.wait; assert.equal(version, model.version, 'the lines of this version'); return place.answer({ usages: quiet.includes(name) ? '' : `${name.length} usages`, inheritors: '' }); }
  };
  const root = { ownerDocument: document }, vision = createCodeVision({ root, editors: () => [editor], enabled: () => true, options: () => values, setOptions() { }, openSettings() { }, run: async (command, argument) => answers[command]?.(argument), open() { }, copy() { }, active: () => editor, annotated() { }, opened: () => false, menu() { }, readState: () => null, writeState() { } });
  t.after(() => vision.dispose());
  const settle = async (ms = 0) => { for (let step = 0; step < 80; step++) await turn(); t.mock.timers.tick(ms); for (let step = 0; step < 80; step++) await turn(); };
  const view = { editor, vision, zones, hidden, asked, reads, place, values, onScreen, settle, fire,
    /** What was asked since the last look. */
    taken: () => asked.splice(0),
    /** Opened, read and counted. */
    async start() { vision.update(); await settle(150); await settle(20); return view; },
    async rest(ms = 150) { await settle(ms); await settle(20); return view.taken(); },
    beside: () => Object.fromEntries(decorated.filter(one => /rb-vision-usages/u.test(one.options.after.inlineClassName)).map(one => [nameAt(one.range.startLineNumber), one.options.after.content.replace(/\u00a0/gu, ' ')])),
    above: () => Object.fromEntries([...zones.values()].map(zone => [nameAt(zone.afterLineNumber + 1), zone.domNode.children[0].text])),
    /** How far in each row begins, in px. */
    indents: () => Object.fromEntries([...zones.values()].map(zone => [nameAt(zone.afterLineNumber + 1), zone.domNode.children[0].style.paddingLeft])),
    showLine(line) { editor.setScrollTop(topOf(line)); }, screenTop: line => topOf(line) - top,
    fold(startLineNumber, endLineNumber) { hidden.push({ startLineNumber, endLineNumber }); fire('hidden'); }, unfold() { hidden.length = 0; fire('hidden'); }, resize(value) { tall = value; fire('layout'); },
    type(line, text) { const before = model.lines[line - 1]; model.lines[line - 1] = before + text; model.version++; fire('content', { changes: [{ range: { startLineNumber: line, startColumn: before.length + 1, endLineNumber: line, endColumn: before.length + 1 }, text }] }); },
    show(name, own) { model = modelOf(name, own); top = 0; fire('model'); } };
  return view;
}

test('the declarations on screen are counted first, then those close by, and the others when they come on screen', async t => {
  const view = await open(t).start(); assert.deepEqual(view.taken(), ['Shelf', ...methods(0, 5)], 'ten lines and twenty more'); assert.deepEqual(Object.keys(view.beside()), ['Shelf', ...methods(0, 5)]); assert.deepEqual(await view.rest(5000), []);
  // A long way down, in steps: nothing is asked until the view rests.
  for (const line of [40, 70, 103]) { view.showLine(line); await view.settle(100); } assert.deepEqual(view.taken(), []); const first = view.onScreen(); assert.deepEqual([first[0], first.at(-1)], [103, 112]);
  assert.deepEqual(await view.rest(), ['m20', 'm21', 'm19', ...methods(16, 18), ...methods(22, 25)]); assert.equal(view.beside().m20, '3 usages'); assert.equal(view.beside().m30, undefined);
  // Every line that comes on screen has its number, and none was asked for twice.
  const all = ['Shelf', ...methods(0, 5), ...methods(16, 25)]; for (let line = 1; line < 200; line += 9) { view.showLine(line); all.push(...await view.rest()); for (const shown of view.onScreen()) if (shown % 5 === 3 && shown < 200) assert.ok(view.beside()[nameAt(shown)], nameAt(shown)); }
  assert.deepEqual([all.length, new Set(all).size], [41, 41]); assert.deepEqual(view.beside(), Object.fromEntries(all.toSorted((a, b) => a.length - b.length || a.localeCompare(b)).map(name => [name, `${name.length} usages`]))); assert.equal(view.reads.length, 1);
});

for (const language of ['java', 'typescript']) test(`an edit asks for the numbers on screen again and keeps the others until they are seen (${language})`, async t => {
  const view = await open(t, { language }).start(); view.showLine(103); await view.rest(); view.showLine(1); await view.rest(); view.taken(); const before = view.beside(); assert.ok(before.m20);
  view.place.answer = value => ({ ...value, usages: 'other' }); view.type(4, ' // x'); assert.deepEqual(view.beside(), before);
  // The lines may have moved: nothing is counted before the file is read again.
  view.showLine(13); view.resize(210); assert.deepEqual(await view.rest(300), []); assert.deepEqual(await view.rest(200), ['m2', 'm3', 'm4', 'm1', 'Shelf', 'm0', ...methods(5, 8)]); assert.deepEqual([view.beside().m2, view.beside().m20], ['other', '3 usages']);
  view.showLine(103); assert.deepEqual((await view.rest()).slice(0, 2), ['m20', 'm21']); assert.equal(view.beside().m20, 'other'); assert.deepEqual(view.reads, [1, 2]);
});

test('one question at a time, and the next one is about what is on screen by then', async t => {
  const view = open(t); let answer; view.place.wait = new Promise(resolve => { answer = resolve; }); await view.start(); assert.deepEqual(view.taken(), ['Shelf']);
  view.showLine(103); assert.deepEqual(await view.rest(2000), []); view.place.wait = undefined; answer(); assert.deepEqual((await view.rest(0)).slice(0, 3), ['m20', 'm21', 'm19']);
});

test('an engine that is not there is given up after three questions, however much is scrolled', async t => {
  const view = open(t, { options: { 'vision.position': 'top' } }); view.place.answer = () => null; await view.start(); assert.deepEqual(view.taken(), ['Shelf', 'm0', 'm1']); assert.equal(view.zones.size, 0, 'no empty lines');
  view.showLine(103); assert.deepEqual(await view.rest(5000), []); view.place.answer = value => value; view.vision.refresh(); assert.deepEqual((await view.rest()).slice(0, 2), ['m20', 'm21']); assert.equal(view.above().m20, '3 usages');
});

test('a folded method is counted once it is unfolded, and a taller editor shows more lines', async t => {
  const view = open(t); view.fold(4, 6); view.fold(14, 180); await view.start(); const shown = view.taken(); assert.deepEqual(shown, ['Shelf', 'm1', 'm36', 'm37', 'm38', 'm39'].slice(0, shown.length)); assert.ok(!shown.includes('m0') && !shown.includes('m2') && !shown.includes('m20'));
  view.unfold(); assert.deepEqual((await view.rest()).slice(0, 2), ['m0', 'm2']); view.resize(1200); assert.ok((await view.rest()).includes('m11')); assert.ok(view.beside().m11);
});

test('a class whose body is on screen is counted too, as its line stays at the top', async t => {
  const view = await open(t, { scrollTop: 102 * ROW }).start(); assert.deepEqual(view.taken(), ['m20', 'm21', 'm19', 'Shelf', ...methods(16, 18), ...methods(22, 25)]); assert.equal(view.beside().Shelf, '5 usages');
});

test('the lines above the declarations are there before their numbers, and the text on screen stays where it is', async t => {
  const view = await open(t, { scrollTop: 101 * ROW + 7, options: { 'vision.position': 'top' }, quiet: ['m18', 'm30'] }).start(), { editor } = view; assert.equal(view.onScreen()[0], 102); assert.equal(view.screenTop(102), -7, 'nothing moved while the numbers came');
  assert.equal(view.above().m20, '3 usages'); assert.equal(view.above().m18, undefined); assert.equal(view.above().m0, '', 'an empty line until it is counted'); assert.equal(view.zones.size, 40);
  // Down, up, and to one that has nothing to say: each line that was on screen when the view came to rest is where it was then.
  for (const line of [140, 170, 60, 20]) {
    view.showLine(line); const [first] = view.onScreen(), names = view.onScreen().filter(shown => shown % 5 === 3 && shown < 200).map(nameAt), at = view.onScreen().filter(shown => shown <= 153 || line > 153).map(shown => [shown, view.screenTop(shown)]); assert.ok(names.every(name => name in view.above()), String(names));
    const asked = await view.rest(); assert.ok(names.every(name => asked.includes(name) || view.above()[name]), String(asked)); assert.deepEqual(at.map(([shown]) => [shown, view.screenTop(shown)]), at, `from line ${first}`); for (const name of names) if (name !== 'm30') assert.equal(view.above()[name], `${name.length} usages`);
  }
  assert.equal(view.above().m30, undefined); editor.setScrollTop(0); await view.rest(); assert.equal(editor.getScrollTop(), 0); assert.equal(view.above().Shelf, '5 usages');
  // After an edit the numbers of before hold their lines, and another file starts anew.
  view.showLine(103); let answer; view.place.wait = new Promise(resolve => { answer = resolve; }); view.type(4, ' // x'); const top = view.screenTop(103); assert.deepEqual(await view.rest(500), ['m20']);
  assert.deepEqual([view.above().m18, view.above().m30, view.above().m20], [undefined, undefined, '3 usages'], 'no empty line for one that had nothing to say'); view.place.wait = undefined; answer(); await view.rest(0); assert.equal(view.screenTop(103), top); view.show('Other.java', textOf(3)); assert.equal(view.zones.size, 0); await view.rest(200); assert.deepEqual(Object.values(view.above()), ['5 usages', '2 usages', '2 usages', '2 usages']);
});

test('the next file has its lines with its declarations, before anything of it is counted', async t => {
  const view = await open(t, { options: { 'vision.position': 'top' } }).start(); let answer; view.place.wait = new Promise(resolve => { answer = resolve; });
  view.show('Other.java', textOf(3)); assert.equal(view.zones.size, 0); await view.rest(50); assert.deepEqual(view.above(), { Shelf: '', m0: '', m1: '', m2: '' }); const at = view.screenTop(13);
  view.place.wait = undefined; answer(); await view.rest(); assert.deepEqual(Object.values(view.above()), ['5 usages', '2 usages', '2 usages', '2 usages']); assert.equal(view.screenTop(13), at, 'the numbers move nothing');
  // An engine that has gone keeps no empty lines, neither here nor in the file after it.
  view.place.answer = () => null; view.show('Third.java', textOf(3)); await view.rest(50); await view.rest(); assert.equal(view.zones.size, 0);
  view.show('Fourth.java', textOf(3)); view.place.wait = new Promise(() => { }); await view.rest(50); assert.equal(view.zones.size, 0);
});

test('a file that is shown again has its rows and its last numbers at once, and its text does not move', async t => {
  const view = await open(t, { options: { 'vision.position': 'top' } }).start(), numbers = view.above(), text = [3, 8].map(line => [line, view.screenTop(line)]); assert.equal(numbers.m0, '2 usages'); view.taken();
  view.show('Other.java', textOf(3)); await view.rest(200); view.taken(); view.reads.length = 0;
  // Nothing has been read or counted yet when the file comes back.
  view.show('Shelf.java', textOf(40)); assert.deepEqual(view.reads, []); assert.deepEqual(view.above(), numbers); assert.deepEqual(text.map(([line]) => [line, view.screenTop(line)]), text);
  // The old numbers stay until the engine has said the new ones, also while it says nothing.
  let answer; view.place.wait = new Promise(resolve => { answer = resolve; }); view.place.answer = value => ({ ...value, usages: 'new' }); await view.rest(0); assert.equal(view.reads.length, 1, 'it is read at once'); assert.deepEqual(view.above(), numbers);
  view.place.wait = undefined; answer(); assert.deepEqual((await view.rest()).slice(0, 2), ['m0', 'm1']); assert.equal(view.above().m0, 'new'); assert.deepEqual(text.map(([line]) => [line, view.screenTop(line)]), text);
});

test('a count that answers just after another file came up is not about the rows of that file', async t => {
  const view = await open(t).start(); view.show('Other.java', textOf(3)); await view.rest(200); const shown = view.beside(); assert.equal(shown.m0, '2 usages');
  let answer; view.place.wait = new Promise(resolve => { answer = resolve; }); view.show('Shelf.java', textOf(40)); await view.settle(); await view.settle(); view.taken();
  view.place.answer = value => ({ ...value, usages: 'of Shelf' }); view.show('Other.java', textOf(3)); view.place.wait = undefined; answer(); for (let step = 0; step < 80; step++) await turn();
  assert.deepEqual([view.taken(), view.beside()], [[], shown]);
});

test('of a file that has changed meanwhile only the lines that are the same show what they had', async t => {
  const view = await open(t, { options: { 'vision.position': 'top' } }).start(); view.show('Other.java', textOf(3)); await view.rest(200);
  const own = textOf(40); own[2] = '    int moved() {'; view.show('Shelf.java', own); assert.deepEqual([view.above().Shelf, view.above().m0, view.above().m1], ['5 usages', undefined, '2 usages']);
  await view.rest(); assert.equal(view.above().m0, '5 usages', 'the number of the method that is there now');
  // It is shorter by now: nothing stands behind its end, and a closed editor hands on what it showed as well.
  view.show('Other.java', textOf(3)); await view.rest(200); view.show('Shelf.java', textOf(1)); assert.deepEqual(Object.keys(view.above()), ['Shelf']);
});

test('a folded method that comes back gets no row before its fold is there again', async t => {
  const view = open(t, { options: { 'vision.position': 'top' } }); view.fold(4, 6); await view.start(); assert.equal(view.above().m0, undefined); const rows = Object.keys(view.above());
  view.unfold(); view.fold(4, 6); await view.rest(); view.show('Other.java', textOf(3)); view.hidden.length = 0; await view.rest(200);
  // The folds of a tab come a moment behind its text.
  view.show('Shelf.java', textOf(40)); assert.deepEqual(Object.keys(view.above()), rows); view.fold(4, 6); await view.rest(); assert.equal(view.above().m0, undefined);
  view.unfold(); await view.rest(); assert.equal(view.above().m0, '2 usages');
});

test('the row of a line that is not on the screen begins where its text does', async t => {
  const view = await open(t, { options: { 'vision.position': 'top' } }).start(), { indents } = view; assert.ok(!view.onScreen().includes(103));
  assert.deepEqual([indents().Shelf, indents().m0, indents().m20], ['0px', '32px', '32px']);
});

test('the row of a line that is alone with its blanks gets its place when it is seen', async t => {
  const lines = textOf(40); lines[2] = `    ${lines[2]}`; const view = await open(t, { lines, scrollTop: 102 * ROW, options: { 'vision.position': 'top' } }).start(), { indents } = view; assert.deepEqual([indents().m20, indents().m39], ['32px', '32px']);
  view.editor.setScrollTop(0); await view.settle(20); assert.deepEqual([indents().Shelf, indents().m0, indents().m1], ['0px', '64px', '32px']);
});

test('without the numbers of usages nothing is reserved, and a closed editor asks nothing more', async t => {
  const view = await open(t, { options: { 'vision.position': 'top', 'vision.usages': false } }).start(); assert.deepEqual(view.taken(), ['Shelf']); assert.equal(view.zones.size, 0); view.showLine(103); assert.deepEqual(await view.rest(), []);
  view.values['vision.usages'] = true; view.vision.refresh(); await view.rest(); view.showLine(3); view.vision.dispose(); assert.deepEqual(await view.rest(5000), []); view.fire('scroll'); assert.deepEqual(await view.rest(5000), []);
});
