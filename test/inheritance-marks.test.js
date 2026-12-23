'use strict';

// Which places of a Java text may carry a mark of inheritance or recursion, what the engine is asked about them, and the words of the
// tooltip and of the list of targets (src/java/inheritance-marks.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { identities, keyOf, listTitle, marksOf, plan, questions, rowOf, scan, targetAt, tooltip } = require('../src/java/inheritance-marks');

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
