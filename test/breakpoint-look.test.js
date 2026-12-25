'use strict';

// What a breakpoint does at a hit in the form the debugger is told it, the classes and words of its mark, and the line of a method or a
// field that a breakpoint names (desktop/workbench/rocketbrainBreakpointLook.ts).

const assert = require('node:assert/strict');
const test = require('node:test');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const made = workbenchBundle("export * from './rocketbrainBreakpointLook';").then(text => Function(`${text}; return made;`)());
const usual = { suspend: 'all', hit: false, stack: false, log: '', once: false };

test('every combination of the choices comes back from what the debugger is told', async () => {
  const { breakpointAction, breakpointTold } = await made; let many = 0;
  for (const suspend of ['all', 'thread', 'none']) for (const hit of [false, true]) for (const stack of [false, true]) for (const log of ['', 'a.b("}") + 1']) for (const once of [false, true]) {
    const action = { suspend, hit, stack, log, once }, told = breakpointTold('Steps.java:12', action); assert.deepEqual(breakpointAction(told), action); many++;
    // A log message without our mode means going on, so one that stops must not have it.
    if (suspend !== 'none') assert.equal(told.logMessage, undefined);
  }
  assert.equal(many, 48); assert.deepEqual(breakpointTold('Steps.java:12', usual), { mode: undefined, logMessage: undefined });
  assert.deepEqual(breakpointTold('Steps.java:12', { ...usual, suspend: 'none', hit: true, log: 'sum' }), { mode: 'rocketbrain:{"suspend":"none","hit":true,"log":"sum"}', logMessage: 'Breakpoint reached at Steps.java:12 {sum}' });
  // Breakpoints of earlier versions have a log message alone, those of other tools a mode of their own.
  assert.deepEqual(breakpointAction({ logMessage: 'Breakpoint reached at Steps.java:12 {sum}' }), { ...usual, suspend: 'none', hit: true, log: 'sum' });
  assert.deepEqual([breakpointAction({ mode: 'hardware' }), breakpointAction({ mode: 'rocketbrain:{"suspend":' }), breakpointAction({ mode: 'rocketbrain:{"suspend":7,"log":[]}' })], [usual, usual, usual]);
});

test('the engine reads the same modes', async () => {
  // The name before the choices and the names of the choices stand in both.
  const { breakpointTold } = await made, java = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'runtime', 'java-debug', 'BreakpointActions.java'), 'utf8');
  const { mode } = breakpointTold('', { suspend: 'thread', hit: true, stack: true, log: 'x', once: true }); assert.ok(java.includes(`"${mode.slice(0, mode.indexOf('{'))}"`));
  for (const name of Object.keys(JSON.parse(mode.slice(mode.indexOf('{'))))) assert.ok(java.includes(`"${name}"`), name);
});

test('the class of a mark follows what the running programs answer', async () => {
  const { breakpointClass, breakpointSight, breakpointGrounds, breakpointDrawn } = await made, point = { enabled: true, getId: () => 'a' }, program = answer => ({ getDebugProtocolBreakpoint: () => answer });
  const look = (more, programs = [], active = true, kind = 'line') => breakpointClass(breakpointSight(kind, { ...point, ...more }, programs, active));
  assert.deepEqual([look(), look({ enabled: false, condition: 'x' }), look({}, [program(undefined)]), look({}, [program({ verified: false, message: 'Not loaded.' })])], ['rb-bp rb-bp-line', 'rb-bp rb-bp-line rb-bp-off rb-bp-when', 'rb-bp rb-bp-line', 'rb-bp rb-bp-line']);
  const bad = program({ verified: false, message: 'No executable code found at this line' }), sure = program({ verified: true });
  assert.deepEqual([look({}, [bad]), look({}, [bad, sure]), look({}, [sure], false), look({ enabled: false }, [sure]), look({ mode: 'rocketbrain:{"suspend":"none"}' }, [sure], true, 'field'), look({ mode: 'rocketbrain:{"suspend":"thread"}' })],
    ['rb-bp rb-bp-line rb-bp-bad', 'rb-bp rb-bp-line rb-bp-sure', 'rb-bp rb-bp-line rb-bp-muted', 'rb-bp rb-bp-line rb-bp-off', 'rb-bp rb-bp-field rb-bp-free rb-bp-sure', 'rb-bp rb-bp-line']);
  const marks = [{}, { enabled: false }, { mode: 'rocketbrain:{"suspend":"none"}' }, { condition: 'x' }].map((more, at) => ({ range: { startLineNumber: at + 1 }, options: breakpointDrawn(look(more), at % 2 === 0) })); assert.deepEqual(breakpointGrounds(marks).map(({ range }) => range.startLineNumber), [1, 4]);
});

const SAMPLE = `package demo.shop;
import java.util.*;
@Deprecated(since = "1")
public class Shelf<T extends Comparable<T>> implements Runnable {
    static final Map<String, List<Integer>> all = new HashMap<>(), other = null;
    int first, second = 2, third[] = {1, 2};
    private Runnable run = new Runnable() {
        int inside;
        public void run() { }
    };
    static { System.out.println("int hidden(int a) {"); }
    { first = 1; }
    Shelf(int a) { this(); }
    @Override @SuppressWarnings({"a", "b"})
    public void run() {
        class Local { void inner() { } }
        for (int i = 0; i < 3; i++) if (i < 2) call(i);
    }
    <U, V> Map<U, V> generic(Map<U, V> in) throws java.io.IOException, RuntimeException { return in; }
    int record = 1; // int gone;
    record Point(int x, int y) { Point { if (x < 0) throw new Error(); } int sum() { return x + y; } }
    enum Color { RED(1) { int v() { return 2; } }, BLUE(2); final int n; Color(int n) { this.n = n; } }
    interface Shape { double area(); default String name() { return "shape"; } }
}
`;
const model = (text, language = 'java') => { let version = 1, reads = 0; const lines = text.split('\n'); return { getVersionId: () => version, getLanguageId: () => language, getValue: () => (reads++, lines.join('\n')), getLineContent: line => lines[line - 1], reads: () => reads, put(line, value) { lines[line - 1] = value; version++; } }; };

test('the fields and methods of a Java file with the lines of their names', async () => {
  const { javaMembers } = await made, rows = javaMembers(SAMPLE).map(({ line, kind, type, name }) => `${line} ${kind} ${type.replace('demo.shop.', '')}#${name}`);
  assert.deepEqual(rows, ['5 field Shelf#all', '5 field Shelf#other', '6 field Shelf#first', '6 field Shelf#second', '6 field Shelf#third', '7 field Shelf#run', '8 field Shelf$#inside', '9 method Shelf$#run', '13 method Shelf#<init>', '15 method Shelf#run', '16 method Shelf$Local#inner',
    '19 method Shelf#generic', '20 field Shelf#record', '21 method Shelf$Point#<init>', '21 method Shelf$Point#sum', '22 method Shelf$Color$#v', '22 field Shelf$Color#n', '22 method Shelf$Color#<init>', '23 method Shelf$Shape#area', '23 method Shelf$Shape#name']);
  // A text that is being typed ends somewhere; reading it must end too.
  for (let end = 0; end < SAMPLE.length; end += 7) javaMembers(SAMPLE.slice(0, end)); assert.deepEqual([javaMembers(''), javaMembers('}}}((('), javaMembers('class')], [[], [], []]);
});

test('a line is a method only where a method has its name, and the text is read once for each state of it', async () => {
  const { breakpointLineKind, breakpointMemberLine } = await made, text = model(SAMPLE);
  assert.deepEqual([12, 17, 5, 20].map(line => breakpointLineKind(text, line)), Array(4).fill('line')); assert.equal(text.reads(), 0, 'lines that cannot be one are not looked up');
  assert.deepEqual([13, 15, 16, 19, 23].map(line => breakpointLineKind(text, line)), Array(5).fill('method')); assert.deepEqual([breakpointLineKind(text, 11), text.reads()], ['line', 1]);
  assert.deepEqual([breakpointMemberLine(text, 'field', 'demo.shop.Shelf#second'), breakpointMemberLine(text, 'method', 'demo.shop.Shelf#run'), breakpointMemberLine(text, 'field', 'demo.shop.Shelf#run'), breakpointMemberLine(text, 'method', 'demo.shop.Shelf$Point#sum'), breakpointMemberLine(text, 'method', 'demo.Shelf#run')], [6, 15, 7, 21, undefined]); assert.equal(text.reads(), 1);
  text.put(2, 'import java.util.*;\n\n'); assert.deepEqual([breakpointMemberLine(text, 'method', 'demo.shop.Shelf#run'), text.reads()], [17, 2]);
  assert.equal(breakpointLineKind(model('fun add(value: Int) {', 'kotlin'), 1), 'line');
});

test('what a person wrote in a condition is shown as it is', async () => {
  const { breakpointMarks, breakpointSight } = await made, point = { enabled: true, condition: '**a** < b && [x](command:y) | `c` $(zap)', getId: () => 'a' }, { glyphMarginHoverMessage } = breakpointMarks('Steps.java:12', breakpointSight('line', point, [], true), point, false);
  assert.equal(glyphMarginHoverMessage.isTrusted, undefined); assert.equal(glyphMarginHoverMessage.value, 'Steps.java:12, Line breakpoint\n\nCondition: \\*\\*a\\*\\* \\< b \\&\\& \\[x\\]\\(command:y\\) \\| \\`c\\` \\$\\(zap\\)');
});

test('Breakpoints Over Line Numbers has its row in both menus beside the text, and is on at first', async () => {
  const { breakpointNumbersSetting, isBreakpointOverNumber } = await made, { contributes } = require('../package.json'), text = await workbenchBundle("export { intellijContextMenuSpec, datagripContextMenuSpec } from './rocketbrainTitlebarMenu';", 'menus');
  const menus = Function(`${text}; return menus;`)();
  for (const spec of [menus.intellijContextMenuSpec, menus.datagripContextMenuSpec]) {
    const row = spec.find(({ place }) => place === 'editor-gutter').items.find(({ t }) => t === 'Appearance').s.find(({ t }) => t === 'Breakpoints Over Line Numbers'); assert.deepEqual(row, { t: 'Breakpoints Over Line Numbers', c: 'rocketbrain.desktop.editor.breakpointsOverLineNumbers' });
  }
  const setting = [contributes.configuration].flat().map(({ properties }) => properties?.[breakpointNumbersSetting]).find(Boolean); assert.deepEqual([setting.type, setting.default, setting.scope], ['boolean', true, 'application']);
  const editor = lineNumbersWidth => ({ getLayoutInfo: () => ({ lineNumbersWidth }) }); assert.deepEqual([isBreakpointOverNumber(editor(40), true), isBreakpointOverNumber(editor(40), undefined), isBreakpointOverNumber(editor(0), true), isBreakpointOverNumber(editor(40), false)], [true, true, false, false]);
});
