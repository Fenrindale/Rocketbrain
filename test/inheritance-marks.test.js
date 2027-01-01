'use strict';

// Which places of a Java text may carry a mark of inheritance or recursion, what the engine is asked about them, and the words of the
// tooltip and of the list of targets (src/java/inheritance-marks.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { source } = require('../src/java/class-members');
const { bodyAt, declaredAnew, difference, identities, keyOf, listTitle, marksOf, moveFound, namedMethod, outline, plan, questions, rowOf, scan, targetAt, targetNamed, tooltip } = require('../src/java/inheritance-marks');

const text = `package shop;

import java.util.Comparator;

interface Valve {
    int flow(int rate);

    default String label() {
        return "valve " + flow(1);
    }

    static Valve none() { return rate -> 0; }
}

abstract class Pipe implements Valve {
    abstract void bend();

    public int flow(int rate) {
        return rate;
    }

    final void seal() {}
}

class Tap extends Pipe implements Comparator<String> {
    private final Valve backup = new Valve() {
        @Override
        public int flow(int rate) {
            return rate + 1;
        }
    };
    static final Valve SHARED = new Valve() { public int flow(int rate) { return 0; } };

    @Override
    void bend() {
        Runnable again = () -> bend();
        Object inner = new Object() { void bend() { bend(); } };
    }

    @Override
    public int flow(int rate) {
        return rate <= 0 ? 0 : flow(rate - 1) + backup.flow(2);
    }

    @Override
    public int compare(String first, String second) {
        return first.compareTo(second);
    }

    Valve fresh() {
        return new Valve() { public int flow(int rate) { return rate; } };
    }

    private void hidden() { hidden(); }
}

enum Grade implements Valve {
    LOW,
    FINE {
        @Override
        public String label() {
            return "fine";
        }
    };

    @Override
    public int flow(int rate) {
        return rate;
    }

    public String label() { return "grade"; }
}

final class Count {
    int down(int n) { return n == 0 ? 0 : this.down(n - 1); }
    int twice(int n) { return twice(n, 1); }
    int twice(int n, int m) { return n; }
    int wide(int... all) { return wide(); }
    <T> T pick(T one) { return this.<T>pick(one); }
    public boolean equals(Count other) { return equals((Object) other); }
    class Step { int down(int n) { return Count.this.down(n); } int up(int n) { return Step.this.up(n); } }
}

record Pair(int left, int right) { public String toString() { return "pair"; } }
`;
const lines = text.split('\n'), lineOf = needle => { const at = lines.findIndex(line => line.includes(needle)); assert.ok(at >= 0, needle); return at; };
const found = scan(text);
const method = (name, owner, at = 0) => found.methods.filter(item => item.name === name && item.owner === owner)[at];
const type = name => found.types.find(item => item.name === name);

test('a type can carry a mark when something may extend it, a method when it may override or be overridden', () => {
  // A final class and a record have nothing below them; an enum has its constants with a body, which the text shows.
  assert.deepEqual(found.types.map(item => [item.name, item.line, item.isInterface, item.local?.map(point => point.line)]),
    [['Valve', lineOf('interface Valve'), true, undefined], ['Pipe', lineOf('abstract class Pipe'), false, undefined], ['Tap', lineOf('class Tap'), false, undefined],
      ['Grade', lineOf('enum Grade'), false, [lineOf('FINE {')]], ['Step', lineOf('class Step'), false, undefined]]);
  const facts = item => [item.up, item.down, item.isAbstract];
  assert.deepEqual(facts(method('flow', 'Valve')), [false, true, true], 'nothing stands above a method of an interface that extends nothing');
  assert.deepEqual(facts(method('label', 'Valve')), [false, true, false], 'a default method has a body');
  assert.equal(found.methods.some(item => item.name === 'none'), true); assert.deepEqual(facts(method('none', 'Valve')), [false, false, false], 'a static method inherits nothing');
  assert.deepEqual(facts(method('bend', 'Pipe')), [true, true, true]);
  assert.deepEqual(facts(method('seal', 'Pipe')), [true, false, false], 'a final method is not overridden');
  assert.deepEqual(facts(method('hidden', 'Tap')), [false, false, false], 'a private method is neither');
  assert.deepEqual(facts(method('flow', undefined)), [true, false, false], 'a class without a name has nothing below it');
  assert.deepEqual(facts(method('toString', 'Pair')), [true, false, false], 'toString may override without any "extends"');
  assert.deepEqual(facts(method('down', 'Count')), [false, false, false], 'a final class that extends nothing');
  // The mark stands on the line of the name, not on the line of @Override.
  assert.equal(method('bend', 'Tap').line, lineOf('    void bend() {')); assert.equal(method('bend', 'Tap').character, 9);
  assert.deepEqual(method('compare', 'Tap').parameters, ['String', 'String']);
  // What overrides a method of an enum are the methods of its constants.
  assert.deepEqual([method('label', 'Grade').isLocal, method('label', 'Grade').local.map(point => point.line)], [true, [lineOf('public String label() {')]]);
  assert.deepEqual(method('flow', 'Grade').local, []);
});

test('a call is a recursion when it goes to the method it stands in', () => {
  const at = needle => { const line = lineOf(needle); return found.calls.filter(call => call.line === line).map(call => [lines[line].slice(call.character).match(/^[\w.<>]+/u)[0], call.isSure]); };
  // Another method of the name may be meant in a class that extends something: the engine tells.
  assert.deepEqual(at('flow(rate - 1) + backup.flow(2)'), [['flow', false]], 'not the call on another object');
  assert.deepEqual(at('private void hidden()'), [['hidden', false]]);
  assert.deepEqual(at('int down(int n) { return n == 0'), [['down', true]], 'this.down(…) is the method itself');
  assert.deepEqual(at('int twice(int n) {'), [], 'the other method of the name takes two values');
  assert.deepEqual(at('int wide(int... all)'), [['wide', true]]);
  assert.deepEqual(at('<T> T pick(T one)'), [['pick', true]]);
  assert.deepEqual(at('public boolean equals(Count other)'), [['equals', false]], 'Object has a method of that name');
  // A lambda and a class inside the method are code of their own. The inner class calls itself.
  assert.deepEqual(at('Runnable again = () -> bend();'), []);
  assert.deepEqual(at('Object inner = new Object()'), [['bend', false]]);
  assert.equal(found.calls.find(call => call.line === lineOf('Object inner = new Object()')).method, text.indexOf('bend() { bend(); }'));
  // Count.this.down(…) inside Step goes to the method of Count; Step.this.up(…) to its own.
  assert.deepEqual(at('class Step {'), [['up', true]]);
  assert.deepEqual(at('"valve " + flow(1)'), []);
});

test('the engine is asked about the lines on screen first, about a method only when its class has something below it', () => {
  const all = questions(found), kinds = list => list.map(item => `${item.kind} ${item.item.name ?? 'call'}@${item.line + 1}`);
  assert.equal(all.some(item => item.item === type('Grade')), false, 'the text itself shows what is below an enum');
  assert.equal(all.some(item => item.item === method('label', 'Grade') && item.kind === 'implementation'), false);
  assert.equal(all.find(item => item.item === method('bend', 'Pipe') && item.kind === 'implementation').needs, keyOf('implementation', type('Pipe')));
  // Nothing is known: around Tap.bend the class is asked about in place of its methods, wherever its name stands. The lines on screen
  // come first, then those within reach.
  const tap = lineOf('    void bend() {'), first = plan(found, { visible: [[tap, tap + 3]], reach: 4, most: 20 });
  assert.deepEqual(kinds(first), ['implementation Tap@25', 'super bend@35', 'super bend@37', 'declaration call@37', 'super flow@32', 'super flow@41', 'declaration call@42']);
  // No class extends Tap: its methods are never asked about. Pipe has one, so are its methods when they come on screen.
  const asked = new Set(first.map(item => item.key)), count = key => ({ [keyOf('implementation', type('Tap'))]: 0, [keyOf('implementation', type('Pipe'))]: 1 })[key];
  assert.deepEqual(kinds(plan(found, { visible: [[tap, tap + 3]], reach: 4, asked, count })), []);
  assert.deepEqual(kinds(plan(found, { visible: [[lineOf('abstract void bend'), lineOf('final void seal')]], reach: 0, asked, count })),
    ['super bend@16', 'implementation bend@16', 'super flow@18', 'implementation flow@18', 'super seal@22']);
  assert.equal(plan(found, { visible: [[tap, tap]], most: 3 }).length, 3);
  assert.equal(plan(found).length, all.filter(item => !item.needs).length, 'without lines everything counts as on screen');
});

test('the marks: one that points up and one that points down for a line, inheritance before a call', () => {
  const answers = new Map([
    [keyOf('implementation', type('Valve')), 5], [keyOf('implementation', method('flow', 'Valve')), 4], [keyOf('implementation', method('label', 'Valve')), 1],
    [keyOf('implementation', type('Pipe')), 1], [keyOf('implementation', method('bend', 'Pipe')), 1], [keyOf('implementation', method('flow', 'Pipe')), 1], [keyOf('super', method('flow', 'Pipe')), { isAbstract: true }],
    [keyOf('super', method('bend', 'Pipe')), null], [keyOf('implementation', type('Tap')), 0],
    [keyOf('super', method('bend', 'Tap')), { isAbstract: true }], [keyOf('super', method('flow', 'Tap')), { isAbstract: false }], [keyOf('super', method('compare', 'Tap')), { isAbstract: true }],
    [keyOf('super', method('flow', undefined, 0)), { isAbstract: true }], [keyOf('super', method('flow', 'Grade')), { isAbstract: true }],
    [keyOf('declaration', found.calls.find(call => call.line === lineOf('flow(rate - 1)'))), true], [keyOf('declaration', found.calls.find(call => call.line === lineOf('private void hidden()'))), false],
  ]);
  const marks = marksOf(found, (kind, item) => answers.get(keyOf(kind, item)) ?? undefined), at = needle => marks.filter(mark => mark.line === lineOf(needle)).map(mark => mark.kind);
  assert.deepEqual(at('interface Valve'), ['implemented']);
  assert.deepEqual(at('    int flow(int rate);'), ['implemented']);
  assert.deepEqual(at('default String label()'), ['overridden'], 'a default method is overridden');
  assert.deepEqual(at('abstract class Pipe'), ['overridden'], 'a class is subclassed, with the mark of a method that is overridden');
  assert.deepEqual(at('abstract void bend();'), ['implemented']);
  assert.deepEqual(at('    public int flow(int rate) {'), ['implementing', 'overridden'], 'both on the line of Pipe.flow, the one that points up first');
  assert.deepEqual(at('class Tap extends Pipe'), []);
  assert.deepEqual(at('    void bend() {'), ['implementing']);
  assert.deepEqual(marks.filter(mark => mark.line === method('flow', 'Tap').line).map(mark => mark.kind), ['overriding'], 'a method with a body above it is overridden');
  assert.deepEqual(at('flow(rate - 1)'), ['recursive'], 'on the line of the call');
  assert.deepEqual(at('private void hidden()'), [], 'the engine named another method');
  assert.deepEqual(at('enum Grade'), ['overridden']);
  assert.deepEqual(at('public String label() { return "grade"; }'), ['overridden']);
  assert.deepEqual(at('int down(int n) { return n == 0'), ['recursive'], 'what the text alone tells needs no answer');
  assert.deepEqual(marks.map(mark => mark.line), [...marks.map(mark => mark.line)].sort((a, b) => a - b));
  // Nothing is known yet: only what the text shows.
  assert.deepEqual(marksOf(found, () => undefined).map(mark => [mark.kind, mark.of]), [['overridden', 'type'], ['overridden', 'method'], ['recursive', 'call'], ['recursive', 'call'], ['recursive', 'call'], ['recursive', 'call']]);
  // A method that is both abstract and declared above stays one that overrides.
  assert.equal(marksOf(found, (kind, item) => kind === 'super' && item === method('bend', 'Pipe') ? { isAbstract: true } : undefined).find(mark => mark.of === 'method' && mark.item === method('bend', 'Pipe')).kind, 'overriding');
});

test('an answer stays with its declaration when the text around it changes', () => {
  const before = identities(found), later = scan(text.replace('interface Valve {', '// a line more\n\ninterface Valve {\n    int extra();')), after = identities(later);
  const id = (ids, list, name, owner) => ids.get(list.methods.find(item => item.name === name && item.owner === owner));
  assert.equal(id(after, later, 'bend', 'Tap'), id(before, found, 'bend', 'Tap'));
  assert.notEqual(later.methods.find(item => item.name === 'bend' && item.owner === 'Tap').at, method('bend', 'Tap').at);
  // Three classes without a name have a method flow(int): they are told apart by their turn.
  const nameless = found.methods.filter(item => item.name === 'flow' && item.owner === undefined).map(item => before.get(item));
  assert.equal(new Set(nameless).size, 3);
  assert.equal(new Set(before.values()).size, before.size, 'no two declarations and calls share a name');
  // The call of flow in itself keeps its name, too.
  const call = (ids, list) => ids.get(list.calls.find(item => { const inside = list.methods.find(other => other.at === item.method); return inside.name === 'flow' && inside.owner === 'Tap'; }));
  assert.ok(call(before, found)); assert.equal(call(after, later), call(before, found));
});

test('a target is told by its class: one without a name by the member and the class it stands in', () => {
  const at = (needle, add = 0) => targetAt(text, text.indexOf(needle) + add), words = target => target.segments.map(part => part.look ? `[${part.text}${part.look === 'chip' ? '' : `:${part.look}`}]` : part.text).join(' ');
  const backup = at('new Valve() {\n        @Override', 4);
  assert.equal(words(backup), '[Anonymous] in [backup:field] in [Tap]'); assert.equal(backup.label, 'Anonymous in backup in Tap'); assert.equal(backup.package, 'shop'); assert.equal(backup.method, undefined);
  assert.equal(words(at('new Valve() { public int flow(int rate) { return 0; } }', 4)), '[Anonymous] in [SHARED:constant] in [Tap]', 'a static field');
  assert.equal(words(at('new Valve() { public int flow(int rate) { return rate; } }', 4)), '[Anonymous] in [fresh()] in [Tap]');
  assert.equal(at('new Object() { void bend()', 4).label, 'Anonymous in bend() in Tap');
  const fine = at('FINE {');
  assert.equal(words(fine), '[FINE] in [FINE:constant] in [Grade]'); assert.equal(fine.label, "Enum constant 'FINE' in 'Grade'"); assert.equal(fine.icon, 'symbol-class');
  // A method stands for the class it is in.
  const flow = at('flow(int rate) {\n            return rate + 1');
  assert.equal(flow.label, 'Anonymous in backup in Tap'); assert.deepEqual(flow.method, { name: 'flow', parameters: ['int'], isAbstract: false });
  assert.deepEqual(at('label() {\n            return "fine"').label, "Enum constant 'FINE' in 'Grade'");
  assert.deepEqual(at('flow(int rate);').method, { name: 'flow', parameters: ['int'], isAbstract: true });
  assert.equal(at('label() {\n        return "valve').method.isAbstract, false);
  assert.deepEqual([at('Step {').label, words(at('Step {')), at('Valve {').icon, at('Grade implements').icon], ['Step in Count', '[Step] in [Count]', 'symbol-interface', 'symbol-enum']);
  assert.equal(targetAt('// nothing here\n', 3), undefined);
  assert.equal(targetAt('class Bare { void go() {} }', 20).package, '');
});

test('the tooltip tells what a mark points at, word for word', () => {
  const at = needle => targetAt(text, text.indexOf(needle)), plain = model => model.lines.map(line => line.map(part => part.text).join(' '));
  assert.deepEqual(tooltip({ kind: 'recursive' }), { lines: [[{ text: 'Recursive call' }]] });
  // One target stands on the line of the words; several stand below them by name.
  const single = tooltip({ kind: 'overridden', of: 'type', targets: [at('Tap extends')] });
  assert.deepEqual(single.lines, [[{ text: 'Is subclassed by' }, { text: 'Tap', look: 'chip' }, { text: '(shop)', look: 'place' }]]);
  assert.deepEqual(single.foot, { text: 'Ctrl+Alt+B', command: 'rocketbrain.java.goToImplementation' });
  const several = tooltip({ kind: 'implemented', of: 'type', targets: [at('Tap extends'), at('Grade implements'), at('FINE {'), at('Pipe implements'), targetAt(text, text.indexOf('new Valve() {\n') + 4)] });
  assert.deepEqual(plain(several), ['Is implemented by', 'Anonymous in backup in Tap (shop)', 'FINE in FINE in Grade (shop)', 'Grade (shop)', 'Pipe (shop)', 'Tap (shop)']);
  assert.deepEqual(plain(tooltip({ kind: 'implemented', of: 'method', targets: [at('Tap extends')] })), ['Is implemented in Tap (shop)']);
  assert.deepEqual(plain(tooltip({ kind: 'overridden', of: 'method', targets: [at('Tap extends'), at('Pipe implements')] })), ['Is overridden in', 'Pipe (shop)', 'Tap (shop)']);
  // More than five are not listed.
  assert.deepEqual(plain(tooltip({ kind: 'implemented', of: 'type', count: 6 })), ['Has implementations']);
  assert.deepEqual(plain(tooltip({ kind: 'implemented', of: 'method', count: 9 })), ['Has implementations']);
  assert.deepEqual(plain(tooltip({ kind: 'overridden', of: 'type', count: 6 })), ['Has subclasses']);
  assert.deepEqual(plain(tooltip({ kind: 'overridden', of: 'method', count: 6 })), ['Is overridden in subclasses']);
  assert.equal(tooltip({ kind: 'overridden', of: 'method', count: 6 }).foot.text, 'Ctrl+Alt+B');
  // The method above: its name is told only where it declares other types.
  const above = at('flow(int rate);'), same = tooltip({ kind: 'implementing', of: 'method', own: { parameters: ['int'] }, targets: [above] });
  assert.deepEqual(same.lines, [[{ text: 'Implements method in' }, { text: 'Valve', look: 'chip' }, { text: '(shop)', look: 'place' }]]);
  assert.deepEqual(same.foot, { text: 'Ctrl+U', command: 'rocketbrain.java.goToSuperMethod' });
  const library = targetAt('package java.util;\npublic interface Comparator<T> {\n    int compare(T o1, T o2);\n}\n', 60);
  assert.deepEqual(plain(tooltip({ kind: 'implementing', of: 'method', own: { parameters: ['String', 'String'] }, targets: [library] })), ['Implements method compare in Comparator (java.util)']);
  assert.deepEqual(plain(tooltip({ kind: 'overriding', of: 'method', own: { parameters: [' int '] }, targets: [above] })), ['Overrides method in Valve (shop)']);
  assert.deepEqual(plain(tooltip({ kind: 'overriding', of: 'method', own: { parameters: [] }, targets: [] })), ['Overrides method']);
  assert.deepEqual(plain(tooltip({ kind: 'overridden', of: 'type', targets: [targetAt('class Bare {}', 7)] })), ['Is subclassed by Bare'], 'no package, no brackets');
});

test('the list of several targets is headed like the one of Implementation(s)', () => {
  assert.equal(listTitle(type('Valve'), 5), 'Choose Implementation of Valve (5 found)');
  assert.equal(listTitle(method('flow', 'Valve'), 4), 'Choose Implementation of Valve.flow(int) (4 found)');
  assert.equal(listTitle(method('compare', 'Tap'), 2), 'Choose Implementation of Tap.compare(String, String) (2 found)');
  assert.deepEqual(rowOf(targetAt(text, text.indexOf('FINE {'))), { label: "Enum constant 'FINE' in 'Grade'", detail: '(shop)', icon: 'symbol-class' });
  assert.deepEqual(rowOf(targetAt('enum Bare {}', 6)), { label: 'Bare', detail: '', icon: 'symbol-enum' });
});

const outlineOf = value => outline(source(value));
/** What an edit of the text changes: "all", or the names. */
const changedBy = (from, to, before = text) => { assert.ok(before.includes(from), from); const { isAll, names } = difference(outlineOf(before), outlineOf(before.replace(from, () => to))); return isAll ? 'all' : names.sort(); };

test('the outline knows every class and method the reader finds', () => {
  const file = source(text), { classes, names, isWhole } = outline(file);
  assert.deepEqual([...classes.keys()].sort((a, b) => a - b), file.parts.filter(part => part.type === 'class-body').map(part => part.start).sort((a, b) => a - b));
  for (const item of found.methods) { assert.ok(names.has(item.name), item.name); assert.ok(classes.has(item.body), item.name); }
  assert.equal(isWhole, true);
  // Classes below names with types, with an annotation, inside another one, and what only looks like the head of a class.
  const more = outlineOf('class A { Object o = new java.util.HashMap<String, List<A>>() { }, p = outer.new Inner<>(1) { }, q = new @Quiet Thing() { }; void m() { if (a(1)) { } class B { } Class<?> c = A.class; record P(int x) { P { } } int[] all = new int[] { 1 }; } }');
  assert.equal(more.classes.size, 6); assert.equal(more.isWhole, true);
});

test('what is written within a method, comments and blanks leave the outline alone, letter by letter', () => {
  const PAIRS = { '(': ')', '{': '}', '[': ']', '"': '"' }, before = outlineOf(text);
  for (const [place, code] of [['Runnable again = () -> bend();', 'int all = 0; for (int i = 0; i < 3; i++) { all += Math.max(i, list.get("a").size()); } '], ['return rate <= 0 ? 0', 'if (rate > 3 && name.equals("x")) { run(() -> { bend(); }); } '], ['return n == 0 ? 0', 'int half = switch (n) { case 1 -> 2; default -> 3; }; ']]) {
    let left = '', right = '';
    for (const letter of code) {
      // The editor closes brackets and quotes on its own.
      if (right[0] === letter && ')}]"'.includes(letter)) right = right.slice(1); else if (PAIRS[letter]) right = PAIRS[letter] + right;
      left += letter; const { isAll, names } = difference(before, outlineOf(text.replace(place, () => left + right + place))); assert.deepEqual([isAll, names], [false, []], left + right);
    }
  }
  assert.deepEqual(changedBy('    abstract void bend();', '    /** Turns it. */\n    abstract   void bend( ) ; // so'), []);
  // The statement in front of a class without a name cannot be read, but the class is still there.
  const open = outlineOf(text.replace('Object inner = new Object()', 'int half = 1 Object inner = new Object()')); assert.deepEqual([difference(before, open).isAll, difference(before, open).names, open.isWhole], [false, [], false]);
  assert.equal(outlineOf(text.replace('return n == 0', 'run(1; return n == 0')).isWhole, false, 'a bracket is open');
});

test('what is behind an open bracket is taken over with its place, letter by letter, and what the edit holds is read anew', () => {
  const place = 'return rate <= 0 ? 0', code = 'if (rate > 3) { run(() -> { all[0] = 1; bend('; assert.equal(text.split(place).length, 2);
  let before = text, known = found, start; const rest = ({ types, methods, calls }) => [types, methods, calls].map(list => list.length);
  for (let end = 1; end <= code.length; end++) {
    const after = text.replace(place, () => `${code.slice(0, end)}\n${place}`), now = moveFound(known, before, source(after), scan(after), outlineOf(after).isWhole);
    assert.deepEqual(rest(now.found), rest(found), code.slice(0, end));
    for (const item of [...now.found.types, ...now.found.methods]) {
      assert.equal(after.slice(item.at, item.at + item.name.length), item.name); const lines = after.slice(0, item.at).split('\n'); assert.deepEqual([item.line, item.character], [lines.length - 1, lines.at(-1).length]);
      assert.equal(after[item.body], '{'); if (item.ownerAt !== undefined) assert.equal(after.slice(item.ownerAt).startsWith(item.owner), true);
    }
    before = after; known = now.found; start = outlineOf(after);
  }
  assert.deepEqual([start.isOpen, start.isWhole], [true, false]);
  // A method that is deleted is gone, one that is written beside the open bracket is there.
  const less = before.replace(/ *abstract void bend\(\);\n/u, ''), gone = moveFound(known, before, source(less), scan(less)); assert.equal(gone.found.methods.length, known.methods.length - 1);
  const more = before.replace('abstract void bend();', 'abstract void bend(); abstract void turn();'), come = moveFound(known, before, source(more), scan(more)); assert.equal(come.found.methods.filter(item => item.name === 'turn').length, 1);
  // In a text that can be read a call is gone when it is commented out or goes to another object, and one that is no longer there is not kept.
  for (const [from, to, count] of [['flow(rate - 1) +', '// flow(rate - 1) +', 7], ['flow(rate - 1) +', 'backup.flow(rate - 1) +', 7], ['flow(rate - 1) +', '1 +', 7], ['flow(rate - 1) +', 'flow(rate - 2) +', 8], ['return rate <= 0', 'int half return rate <= 0', 8]]) {
    const after = text.replace(from, () => to); assert.equal(moveFound(found, text, source(after), scan(after), outlineOf(after).isWhole).found.calls.length, count, to);
  }
});

test('an edit of a declaration changes the outline for all that rest on it', () => {
  for (const [from, to] of [['import java.util.Comparator;', 'import java.util.*;'], ['package shop;', 'package shops;'], ['class Tap extends Pipe', 'class Tap extends Valve'], ['class Tap extends', 'final class Tap extends'], ['    class Step', '    static class Step'], ['record Pair(int left', 'record Pair(long left'],
    // A class without a name that comes, goes or is one of another type; a constant with a body.
    ['Runnable again = () -> bend();', 'Runnable again = new Runnable() { };'], ['return new Valve() {', 'return new Pipe() {'], ['LOW,', 'LOW {},']]) assert.equal(changedBy(from, to), 'all', to);
  assert.deepEqual(changedBy('abstract void bend();', 'abstract void bend(int angle);'), ['bend']);
  assert.deepEqual(changedBy('abstract void bend();', 'void bend() {}'), ['bend'], 'a body');
  assert.deepEqual(changedBy('abstract void bend();', 'abstract void bent();'), ['bend', 'bent']);
  assert.deepEqual(changedBy('final void seal() {}', 'private void seal() {}'), ['seal']);
  assert.deepEqual(changedBy('return new Valve() { public int flow(int rate)', 'return new Valve() { public int flow(long rate)'), ['flow'], 'a method of a class without a name');
  assert.deepEqual(changedBy('    LOW,', '    LOW, MID,'), ['FINE', 'LOW', 'MID'], 'the constants of a list together');
  assert.deepEqual(changedBy('static final Valve SHARED', 'static final Pipe SHARED'), ['SHARED']);
  assert.deepEqual(changedBy('return rate + 1;', 'return rate + 2;'), []);
  // Fields with braces in their values.
  const braces = 'class Sizes {\n    int[] low = { 1 }, high = { 2 };\n    int half = switch (low.length) { default -> 1; };\n    void show() { }\n}\n';
  const both = changedBy('int[] low', 'long[] low', braces); assert.equal(both.includes('low') && both.includes('high'), true, 'the type is that of both'); assert.deepEqual(changedBy('int half', 'long half', braces), ['half']);
  assert.deepEqual(changedBy('{ 2 }', '{ 2, 3 }', braces), []); assert.deepEqual(changedBy('void show()', 'int show()', braces), ['show']);
  // "new Name<>() {" gets its types from the statement around it, and a class within a method may use what the head of the method declares.
  const inner = 'class Sorts {\n    <T extends Valve> void all() {\n        Order<T, Pipe> order = new Order<>() { public int rank(Pipe one) { return 1; } };\n    }\n}\n';
  assert.deepEqual(changedBy('Order<T, Pipe>', 'Order<T, Tap>', inner), ['rank']);
  assert.deepEqual(changedBy('<T extends Valve>', '<T extends Pipe>', inner), ['all', 'rank']);
  // Which classes a module knows is told by its own file.
  const module = '@Deprecated\nopen module shop.app {\n    requires java.sql;\n}\n'; assert.equal(changedBy('java.sql', 'java.xml', module), 'all'); assert.deepEqual(changedBy('requires java.sql;', '// a note\n    requires  java.sql;', module), []);
  // Lombok makes methods of the fields.
  const fields = 'import lombok.Getter;\n\n@Getter\nclass Sizes implements Sized {\n    private int size;\n}\n';
  assert.equal(changedBy('int size', 'int width', fields), 'all'); assert.deepEqual(changedBy('int size', 'int width', fields.replaceAll('lombok', 'own')), ['size', 'width']);
});

test('with the numbers of the classes a declaration keeps its name while a class before it cannot be read', () => {
  const value = 'class Tap {\n    void open() {\n        run(new Valve() { public int flow(int rate) { return 1; } });\n        run(new Valve() { public int flow(int rate) { return 2; } });\n    }\n}\n', broken = value.replace('run(new Valve() { public int flow(int rate) { return 1;', 'int a = 1 run(new Valve() { public int flow(int rate) { return 1;');
  const idOf = (code, words, isNumbered) => { const all = scan(code); return identities(all, isNumbered ? outlineOf(code).classes : undefined).get(all.methods.find(item => code.slice(item.at).startsWith(`flow(int rate) { return ${words}`))); };
  assert.equal(scan(broken).methods.length, scan(value).methods.length - 1);
  assert.equal(idOf(broken, 2, true), idOf(value, 2, true)); assert.notEqual(idOf(value, 1, true), idOf(value, 2, true));
  assert.equal(idOf(broken, 2), idOf(value, 1), 'the turn alone would take it for the other one');
});

test('a method of an interface may stand below one of an interface it extends, and below nothing else', () => {
  const { methods } = scan('interface Top { void go(); boolean equals(Object other); }\ninterface Low extends Top { void go(); }\nclass Leaf { public boolean equals(Object other) { return true; } }\n');
  assert.deepEqual(methods.map(item => [item.name, item.up, item.isInterface]), [['go', false, true], ['equals', false, true], ['go', true, true], ['equals', true, false]]);
});

test('a constant overrides the method of its enum however it writes the types', () => {
  const locals = (own, constant) => scan(`enum Grade {\n    ONE {\n        ${constant}\n    };\n    ${own}\n}\n`).methods.filter(item => item.owner === 'Grade').map(item => item.local.map(place => place.line));
  assert.deepEqual(locals('int all(List<String> a) { return 0; }', 'int all(java.util.List<String> a) { return 1; }'), [[2]]);
  assert.deepEqual(locals('<T> T pick(T a) { return a; }', '<X> X pick(X a) { return a; }'), [[2]]);
  assert.deepEqual(locals('<T> T pick(T a) { return a; }', 'String pick(String a) { return a; }'), [[]], 'another method of the name');
  assert.deepEqual(locals('int all(int... a) { return 0; } int all(int a) { return 0; }', 'int all(int[] a) { return 1; }'), [[2], []]);
  assert.deepEqual(locals('int all(int a) { return 0; }', 'int all(long a) { return 1; }'), [[]]);
  assert.deepEqual(locals('static int all(int a) { return 0; }', 'static int all(int a) { return 1; }'), [[]]);
});

test('the code before a call is told by a number that changes with it, also for thousands of calls in one method', () => {
  const callsOf = code => scan(`class A extends B {\n    int go(int n) {\n        ${code}\n    }\n}\n`).calls, [one] = callsOf('int size = 1; return go(size);');
  assert.deepEqual([one.uses('size'), one.uses('go'), one.uses('later')], [true, true, false]);
  assert.equal(callsOf('int size = 1; /* a note */\n return go( size ); // more')[0].basis, one.basis);
  assert.equal(callsOf('int size = 1; return go(size) + 1;')[0].basis, one.basis, 'what stands behind the call');
  for (const other of ['long size = 1; return go(size);', 'int size = 1; return go(size + 1);', 'int sized = 1; return go(size);']) assert.notEqual(callsOf(other)[0].basis, one.basis, other);
  // What stands behind a call is not in its code.
  const two = callsOf('go(1); int later = 2; return go(later);'); assert.deepEqual(two.map(call => call.uses('later')), [false, true]);
  // Each call has a number of its own, and none keeps the words before it: a file of generated code has thousands of calls in one method.
  const many = callsOf(Array.from({ length: 3000 }, (_, index) => `go(${index});`).join('\n        '));
  assert.deepEqual([many.length, new Set(many.map(call => call.basis)).size], [3000, 3000]);
  assert.equal(many.every(call => typeof call.basis === 'number' && Object.values(call).every(value => typeof value !== 'object')), true);
});

test('the place of an answer names a class or the class of a method, and nothing at a lambda', () => {
  const code = 'class Use {\n    Step first = new Step() { public void go() { } };\n    Step second = x -> { };\n    class Inner { void deep() { } }\n}\nenum Grade { ONE { void go() { } }, TWO }\n', file = source(code);
  const headAt = (words, add = 0) => { const body = bodyAt(file, code.indexOf(words) + add); return body && code.slice(body.parent.start, body.start).trim(); };
  assert.deepEqual([headAt('Use'), headAt('Step()'), headAt('go() { } };'), headAt('Inner'), headAt('deep()'), headAt('ONE')], ['class Use', 'new Step()', 'new Step()', 'class Inner', 'class Inner', 'ONE']);
  assert.deepEqual([headAt('x -> '), headAt('TWO'), headAt('first')], [undefined, undefined, undefined]);
});

test('a method that a class below declares anew without a body is found in its text', () => {
  const above = source('package shop;\nclass Tap<T> {\n    protected int size(T a) { return 0; }\n    void near() { }\n    void done() { }\n}\n');
  const find = (name, code) => { const below = source(code), found = declaredAnew(above, above.text.indexOf(name), below, bodyAt(below, code.indexOf('Low'))); return found && code.slice(...found); };
  const low = 'abstract class Low extends Tap<String> {\n    protected abstract int size(String a);\n    abstract void near();\n    void done() { }\n}\n';
  assert.deepEqual([find('size(', `package shop;\n${low}`), find('near(', `package shop;\n${low}`), find('done(', `package shop;\n${low}`)], ['size', 'near', undefined]);
  // One that takes something else than what Low puts in for T is another method.
  const many = 'package shop;\n' + low.replace('Tap<String>', 'Tap<Long>'); assert.deepEqual([find('size(', many), find('near(', many)], [undefined, 'near']);
  // A method without a word of access is not seen in another package.
  assert.deepEqual([find('size(', `package far;\n${low}`), find('near(', `package far;\n${low}`)], ['size', undefined]);
});

test('a method the engine names by words alone is found in the text of its library, and told by the words without one', () => {
  const code = 'package org.jobs;\n\npublic interface Job {\n    void run(int a);\n    void run(Plan a);\n    interface Part { void run(Plan a); }\n}\n', file = source(code), own = { name: 'run', parameters: ['Plan'] };
  const at = (words, method = own) => { const found = namedMethod(file, words, method); return found && code.slice(0, found[0]).split('\n').length; };
  assert.deepEqual([at('org.jobs.Job.run'), at('org.jobs.Job$Part.run'), at('Job.class'), at('Job$Part.class')], [5, 6, 5, 6]);
  assert.equal(at('org.jobs.Job.run', { name: 'run', parameters: ['Other'] }), 4, 'the first one that takes as many');
  assert.equal(at('org.jobs.Job.stop', { name: 'stop', parameters: [] }), undefined);
  const told = (path, words, isLibrary) => { const target = targetNamed(path, words, isLibrary); return `${target.label} (${target.package})`; };
  assert.equal(told('/jobs.jar/org.jobs/Job.class', 'org.jobs.Job.run'), 'Job (org.jobs)');
  assert.equal(told('/jobs.jar/org.jobs/Job$Part.class', 'org.jobs.Job$Part.run'), 'Part in Job (org.jobs)');
  assert.equal(told('/jobs.jar/org.jobs/Job$Part.class', 'Job$Part.class'), 'Part in Job (org.jobs)');
  assert.equal(told('/p/src/shop/Tap.java', 'Tap.java'), 'Tap ()');
  assert.equal(told('/java.base/java.util/Map.java', 'Map.java', true), 'Map (java.util)', 'a class with its source'); assert.equal(told('/p/src/shop/Tap.java', 'Tap.java', false), 'Tap ()');
});
