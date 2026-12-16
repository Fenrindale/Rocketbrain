'use strict';

// Invert Boolean, Make Static and Convert To Instance Method: the change of the text (src/java/method-refactorings.js), and from the
// command to the changed files (src/java/method-windows.js). The Java engine is played by a search for whole words, so every name of the
// small projects stands for one thing only. What the windows look like is tested in desktop-refactoring-window.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../src/java/class-members');
const R = require('../src/java/method-refactorings');
const { declaredAt } = require('../src/java/usage-target');
const { classProject } = require('./helpers/class-project');

const options = { insertSpaces: true, tabSize: 4 };
/** A project in memory: files by name, and every place of a word that isn't its declaration. */
function project(files) {
  const list = Object.entries(files).map(([uri, text]) => ({ uri, file: M.source(text) }));
  const all = word => list.flatMap(({ uri, file }) => file.tokens.filter(token => token.value === word).map(token => ({ uri, file, offset: token.start })));
  const isDeclared = ({ file, offset }) => ['method', 'constructor', 'field', 'class', 'interface'].includes(declaredAt(file.text, offset)?.kind);
  return { all, uses: word => all(word).filter(place => !isDeclared(place)), made: word => all(word).filter(isDeclared),
    own: name => { for (const { uri, file } of list) { const own = M.classNamed(file.text, name, file); if (own) return Object.assign(own, { uri }); } throw Error(name); },
    after(made) {
      const texts = { ...files };
      for (const { uri, file, edits } of made.files) { edits.forEach((edit, index) => assert.ok(!index || edit.start >= edits[index - 1].end, `edits overlap in ${uri}`)); texts[uri] = M.changed(file.text, edits); }
      return texts;
    } };
}
const member = (own, name) => own.members.find(item => item.name === name);
const lines = text => text.split('\n').map(line => line.trim()).filter(line => line && !/^[}]$|^package /u.test(line));

test('a condition becomes its opposite', () => {
  for (const [text, opposite] of [['true', 'false'], ['false', 'true'], ['x', '!x'], ['!x', 'x'], ['!(a && b)', 'a && b'], ['a && b', '!(a && b)'], ['a == b', 'a != b'], ['a != null', 'a == null'], ['a == b == c', '!(a == b == c)'],
    // A comparison with NaN is false both ways, so "<" doesn't become ">=".
    ['a < 3', '!(a < 3)'], ['a instanceof B', '!(a instanceof B)'], ['c ? a : !b', 'c ? !a : b'], ['f(1).g()', '!f(1).g()'], ['(boolean) o', '!(boolean) o'], ['a = b', '!(a = b)'], ['!(a = b)', '(a = b)'], ['!(a ? b : c)', 'a ? b : c'],
    ['a != b && c', '!(a != b && c)'], ['!list.isEmpty()', 'list.isEmpty()'], [' a == /* why */ b', ' a != /* why */ b'], ['x -> x', '!(x -> x)']]) assert.equal(R.negated(text), opposite, text);
});

test('edits inside of other edits are made in their text', () => {
  const text = 'a(b(c))'; const wrap = (start, end) => ({ start, end, build: part => `<${part(start, end)}>` });
  assert.equal(M.changed(text, R.composed(text, [wrap(0, 7), wrap(2, 6), { start: 4, end: 5, text: 'd' }])), '<a(<b(d)>)>');
});

const refs = `package demo;

public class Refs {
    int count;
    String label = "a";
    static int made;

    /** Nothing in it. */
    public final boolean isEmpty() {
        if (count == 0) return true;
        Predicate<String> p = text -> { return text.isBlank(); };
        Runnable r = new Runnable() { int own; public void run() { own = count; shown(Refs.this.count + this.own); } };
        return size() < 1 && label != null || this.label.isBlank();
    }

    int size() { return count + made; }

    void shown(int a) { int count = a; label = "" + count; }

    void use(Refs other, List<Refs> all) {
        if (isEmpty()) count++;
        if (!other.isEmpty()) other.count = 2;
        boolean x = this.isEmpty() || all.get(0).isEmpty();
        all.removeIf(Refs::isEmpty);
        BooleanSupplier s = other::isEmpty;
        while (!isEmpty()) isEmpty();
        Runnable q = new Runnable() { public void run() { if (isEmpty()) return; } };
        boolean same = isEmpty() == x;
    }
}
`, far = `package far;

import demo.Refs;

class Far {
    boolean look(Refs refs) { return refs.isEmpty() && make().isEmpty(); }
}
`;

test('a method that answers the opposite, and all that ask it', () => {
  const p = project({ 'demo/Refs.java': refs, 'far/Far.java': far }), after = p.after(R.invertMethod({ declarations: p.made('isEmpty'), usages: p.uses('isEmpty'), name: 'isEmpty', next: 'isFull' }));
  const now = lines(after['demo/Refs.java']);
  for (const line of ['public final boolean isFull() {', 'if (count == 0) return false;', 'Predicate<String> p = text -> { return text.isBlank(); };', 'return !(size() < 1 && label != null || this.label.isBlank());', 'if (!isFull()) count++;', 'if (other.isFull()) other.count = 2;',
    'boolean x = !this.isFull() || !all.get(0).isFull();', 'all.removeIf(refs -> !refs.isFull());', 'BooleanSupplier s = () -> !other.isFull();', 'while (isFull()) isFull();', 'boolean same = !isFull() == x;']) assert.ok(now.includes(line), line);
  assert.ok(after['far/Far.java'].includes('return !refs.isFull() && !make().isFull();'));
  // With the old name only the conditions change.
  const same = p.after(R.invertMethod({ declarations: p.made('isEmpty'), usages: p.uses('isEmpty'), name: 'isEmpty', next: 'isEmpty' }))['demo/Refs.java'];
  assert.ok(same.includes('while (isEmpty()) isEmpty();')); assert.ok(same.includes('if (!isEmpty()) count++;'));
});

test('lambdas and method references that stand for an inverted method', () => {
  const text = `interface Check { boolean fits(String text); }
class Use {
    Check a = text -> text.isEmpty(), b = text -> { if (text == null) return false; return true; }, c = String::isBlank, d = Use::same, e = this::mine, f = make()::mine;
}
`, p = project({ 'Use.java': text }), file = p.own('Use').file, place = word => ({ uri: 'Use.java', file, offset: text.indexOf(word) }), colon = (word, more) => ({ uri: 'Use.java', file, offset: text.indexOf('::', text.indexOf(word)), ...more });
  const made = R.invertMethod({ declarations: p.made('fits'), usages: [], name: 'fits', next: 'fails', parameters: ['text'], lambdas: [place('text -> text.'), place('text -> {')], references: [colon('String::', { isByType: true }), colon('Use::', { isByType: true, isStatic: true }), colon('this::', {}), colon('make()::', {})] });
  assert.equal(lines(p.after(made)['Use.java'])[2], 'Check a = text -> !text.isEmpty(), b = text -> { if (text == null) return true; return false; }, c = text -> !text.isBlank(), d = text -> !Use.same(text), e = text -> !this.mine(text), f = make()::mine;');
  assert.deepEqual(made.conflicts, ['\'fits\' is given by a method reference in line 3 of Use.java.']);
});

test('a field, a local and a parameter that hold the opposite', () => {
  const text = `class Flag {
    boolean on, quiet = false;
    Flag(boolean first) { this.on = first; }
    boolean isOn() { return on; }
    void set(boolean a, boolean b) {
        on = a && b;
        on |= a;
        on &= !b;
        on ^= a;
        if (!on) on = !a;
        this.on = a == b;
        for (on = true; on; on = false) { }
        boolean y = on = a;
        if ((on = !a) && y) return;
    }
}
`, p = project({ 'Flag.java': text }), [declaration] = p.made('on'), made = R.invertVariable({ declaration, kind: 'field', usages: p.uses('on'), name: 'on', next: 'off' });
  assert.deepEqual(made.conflicts, []);
  assert.deepEqual(lines(p.after(made)['Flag.java']), ['class Flag {', 'boolean off = true, quiet = false;', 'Flag(boolean first) { this.off = !first; }', 'boolean isOn() { return !off; }', 'void set(boolean a, boolean b) {', 'off = !(a && b);', 'off &= !a;', 'off |= b;', 'off ^= a;', 'if (off) off = a;', 'this.off = a != b;',
    'for (off = false; !off; off = true) { }', 'boolean y = !(off = !a);', 'if ((!(off = a)) && y) return;']);

  const call = project({ 'Par.java': 'class Par {\n    int go(int a, boolean fast) { return fast ? a : go(a, !fast); }\n    void use(boolean x) { go(1, true); go(2, x); go(3, !x); go(4, x && !x); go(5, go(1, x) == 2); }\n}\n' }), [own, ...rest] = call.all('fast');
  assert.deepEqual(lines(call.after(R.invertVariable({ declaration: own, kind: 'parameter', usages: rest, name: 'fast', next: 'slow', calls: call.uses('go'), index: 1 }))['Par.java']).slice(1), ['int go(int a, boolean slow) { return !slow ? a : go(a, !slow); }', 'void use(boolean x) { go(1, false); go(2, !x); go(3, x); go(4, !(x && !x)); go(5, go(1, !x) != 2); }']);

  const local = project({ 'Loc.java': 'class Loc {\n    void use(boolean x) { boolean known = x, b = !x && known, c; c = known; if (c) return; Boolean d = known; d = known.booleanValue(); }\n}\n' }), [first, ...others] = local.all('known'), done = R.invertVariable({ declaration: first, kind: 'local', usages: others, name: 'known', next: 'known' });
  assert.equal(lines(local.after(done)['Loc.java'])[1], 'void use(boolean x) { boolean known = !x, b = !x && !known, c; c = !known; if (c) return; Boolean d = !known; d = known.booleanValue(); }');
  assert.deepEqual(done.conflicts, ['\'known\' is used as an object in line 2 of Loc.java.']);
});

test('a method without its object', () => {
  const p = project({ 'demo/Refs.java': refs, 'far/Far.java': far }), own = p.own('Refs'), after = p.after(R.makeStatic(own, member(own, 'isEmpty'), { object: 'refs', calls: p.uses('isEmpty'), options })), now = lines(after['demo/Refs.java']);
  for (const line of ['public static boolean isEmpty(Refs refs) {', 'if (refs.count == 0) return true;', 'Predicate<String> p = text -> { return text.isBlank(); };', 'Runnable r = new Runnable() { int own; public void run() { own = refs.count; refs.shown(refs.count + this.own); } };', 'return refs.size() < 1 && refs.label != null || refs.label.isBlank();',
    'if (isEmpty(this)) count++;', 'if (!isEmpty(other)) other.count = 2;', 'boolean x = isEmpty(this) || isEmpty(all.get(0));', 'all.removeIf(Refs::isEmpty);', 'BooleanSupplier s = () -> isEmpty(other);', 'while (!isEmpty(this)) isEmpty(this);', 'Runnable q = new Runnable() { public void run() { if (isEmpty(Refs.this)) return; } };']) assert.ok(now.includes(line), line);
  assert.ok(after['far/Far.java'].includes('return Refs.isEmpty(refs) && Refs.isEmpty(make());'));

  // The fields that it reads instead of the whole object.
  assert.ok(lines(p.after(R.makeStatic(own, member(own, 'size'), { fields: [{ ...member(own, 'count'), as: 'many' }], calls: p.uses('size'), options }))['demo/Refs.java']).includes('static int size(int many) { return many + made; }'));
  assert.ok(R.makeStatic(own, member(own, 'size'), { calls: p.uses('size'), options }).conflicts.includes('\'size\' uses \'count\' of its object in line 16 of Refs.java.'));
  // A variable of the method hides the field only where it stands.
  assert.ok(p.after(R.makeStatic(own, member(own, 'shown'), { object: 'refs', calls: [], options }))['demo/Refs.java'].includes('static void shown(Refs refs, int a) { int count = a; refs.label = "" + count; }'));

  // The old method stays and calls the new one.
  const left = p.after(R.makeStatic(own, member(own, 'isEmpty'), { object: 'refs', isDelegated: true, calls: p.uses('isEmpty'), options }));
  assert.ok(left['demo/Refs.java'].includes('    public final boolean isEmpty() {\n        return isEmpty(this);\n    }\n\n    /** Nothing in it. */\n    public static boolean isEmpty(Refs refs) {')); assert.ok(left['demo/Refs.java'].includes('all.removeIf(refs -> refs.isEmpty());')); assert.equal(left['far/Far.java'], far);
});

test('a method of a class with types, from classes below', () => {
  const box = `package demo;

public class Box<T> {
    private final List<T> items = new ArrayList<>();
    class Deep { }

    <R> Map<T, R> with(R value) {
        for (T item : items) kept(item, new Deep());
        return this.with(value);
    }
}
`, low = `package low;

class Low extends Box<String> {
    Object a = with(1), b = this.<Integer>with(2);
    class In { Object c = with(3); }
    Object go(Box<Long> box) { return (box == null ? this : box).with(4); }
}
`, p = project({ 'demo/Box.java': box, 'low/Low.java': low }), own = p.own('Box'), made = R.makeStatic(own, member(own, 'with'), { object: 'box', heirs: new Set(['Low']), calls: p.uses('with'), options }), after = p.after(made);
  assert.deepEqual(lines(after['demo/Box.java']).slice(3, 6), ['static <T, R> Map<T, R> with(Box<T> box, R value) {', 'for (T item : box.items) kept(item, box.new Deep());', 'return with(box, value);']);
  assert.deepEqual(lines(after['low/Low.java']), ['import demo.Box;', 'class Low extends Box<String> {', 'Object a = Box.with(this, 1), b = Box.with(this, 2);', 'class In { Object c = Box.with(Low.this, 3); }', 'Object go(Box<Long> box) { return Box.with((box == null ? this : box), 4); }']);
});

test('a static method of an object', () => {
  const pub = `package demo;

public class Pub {
    int n = add(1, 2);
    static int m = add(3, 4);
    public static int add(int a, int b) { return a == 0 ? b : add(a - 1, b + 1); }
    static void run() { add(1, 2); Pub.add(5, 6); }
    void go() { add(1, 2); Pub.add(7, 8); new Runnable() { public void run() { add(9, 9); } }.run(); }
}
`, use = 'package far;\n\nimport demo.Pub;\n\nclass Use { int a = Pub.add(1, 2); IntBinaryOperator o = Pub::add; }\n', p = project({ 'demo/Pub.java': pub, 'far/Use.java': use }), own = p.own('Pub'), after = p.after(R.makeInstance(own, member(own, 'add'), { calls: p.uses('add'), options }));
  assert.deepEqual(lines(after['demo/Pub.java']).slice(1), ['int n = add(1, 2);', 'static int m = new Pub().add(3, 4);', 'public int add(int a, int b) { return a == 0 ? b : add(a - 1, b + 1); }', 'static void run() { new Pub().add(1, 2); new Pub().add(5, 6); }', 'void go() { add(1, 2); add(7, 8); new Runnable() { public void run() { add(9, 9); } }.run(); }']);
  assert.ok(after['far/Use.java'].includes('class Use { int a = new Pub().add(1, 2); IntBinaryOperator o = new Pub()::add; }'));
});

test('a static method of one of its parameters', () => {
  const p = project({ 'Pt.java': `class Pt {
    int x, y;
    private static int far(int scale, Pt from, Pt to) { int y = 2; Pt self = from; return scale * (from.x - to.x) + from.y + y + far(scale - 1, from, to) + far(1, to, from); }
    static void run(Pt a, Pt b) { far(1, a, b); far(2, a == null ? b : a, b); far(3, new Pt(), a); far(4, null, b); }
    void go() { Pt.far(far(1, this, this), this, this); }
}
` }), own = p.own('Pt'), made = R.makeInstance(own, member(own, 'far'), { index: 1, visibility: 'public', calls: p.uses('far'), options });
  assert.deepEqual(lines(p.after(made)['Pt.java']).slice(2), ['public int far(int scale, Pt to) { int y = 2; Pt self = this; return scale * (x - to.x) + this.y + y + far(scale - 1, to) + to.far(1, this); }', 'static void run(Pt a, Pt b) { a.far(1, b); (a == null ? b : a).far(2, b); new Pt().far(3, a); null.far(4, b); }', 'void go() { far(far(1, this), this); }']);
  assert.deepEqual(made.conflicts, ['\'far\' gets null for its object in line 4 of Pt.java.']);

  // To the class of the parameter, with the names of the old one completed. A lambda says which type it is.
  const q = project({ 'demo/Util.java': `package demo;

import java.util.List;

class Util {
    static final int MORE = 3;
    /** How many. */
    static List<String> names(Own own, int more) { return List.of(own.name, own.name() + more + MORE + twice(1)); }
    static int twice(int a) { return 2 * a; }
    static void run(Own a) { names(a, 1).size(); Util.names(new Own(), twice(2)); }
}
`, 'demo/Own.java': 'package demo;\n\nclass Own {\n    String name;\n\n    String name() { return Util.names(this, 1).get(0); }\n}\n' }), util = q.own('Util'), home = q.own('Own'), after = q.after(R.makeInstance(util, member(util, 'names'), { index: 0, target: home, siblings: new Set(['Util', 'Own']), calls: q.uses('names'), options }));
  assert.deepEqual(lines(after['demo/Own.java']), ['import java.util.List;', 'class Own {', 'String name;', 'String name() { return names(1).get(0); }', '/** How many. */', 'List<String> names(int more) { return List.of(name, name() + more + Util.MORE + Util.twice(1)); }']);
  assert.ok(after['demo/Util.java'].includes('static void run(Own a) { a.names(1).size(); new Own().names(twice(2)); }')); assert.ok(!after['demo/Util.java'].includes('How many'));

  const f = project({ 'Face.java': 'interface Face {\n    static <T> T pick(Face face, T a) { return face.size() > 1 ? a : null; }\n    int size();\n}\n', 'Low.java': 'class Low {\n    int go(Face f) { return Face.pick(f, 3) + Face.<Integer>pick(f, 4) + Face.pick(() -> 2, 5); }\n}\n' }), face = f.own('Face'), low = f.after(R.makeInstance(face, member(face, 'pick'), { index: 0, calls: f.uses('pick'), options }));
  assert.ok(low['Face.java'].includes('default <T> T pick(T a) { return size() > 1 ? a : null; }')); assert.ok(low['Low.java'].includes('return f.pick(3) + f.<Integer>pick(4) + ((Face) () -> 2).pick(5);'));
});

// ----- The windows

test('Make Static asks what is handed over', async t => {
  const now = classProject(t, { caret: 'doubled(int', from: 2 }), after = await now.run('makeStatic', async (values, request, check) => {
    assert.equal(request.title, 'Make Method Static'); assert.equal(request.width, 314); assert.deepEqual(values, { object: true, name: 'crate', fields: false, slots: [{ from: 0, type: 'int', name: 'weight', on: true }], delegate: false });
    assert.deepEqual(await check(values), { error: undefined, block: false, off: ['slots'] }); assert.deepEqual((await check({ ...values, object: false })).off, ['name', 'slots', 'delegate']);
    for (const [change, error] of [[{ name: 'more' }, 'This name is used in the method already.'], [{ name: '2' }, 'This can\'t be a name in Java.'], [{ name: 'weight', fields: true }, 'This name is used in the method already.'], [{ name: ' ' }, 'A name is missing.']]) assert.equal((await check({ ...values, ...change })).error, error);
    return values;
  });
  assert.ok(after['shop/Crate.java'].includes('    public static int doubled(Crate crate, int more) throws IOException {\n        return both(crate.weight, crate.weight) + more;'));
  const fields = await now.run('makeStatic', values => ({ ...values, object: false, fields: true })); assert.ok(fields['shop/Crate.java'].includes('public static int doubled(int weight, int more) throws IOException {\n        return both(weight, weight) + more;'));

  const plain = classProject(t, { file: 'Plain.java', caret: 'twice(int', own: { 'Plain.java': 'class Plain {\n    int twice(int a) { return 2 * a; }\n    int more(Plain other) { return other.twice(2) + twice(3); }\n}\n' } });
  assert.ok((await plain.run('makeStatic', (values, request) => { assert.equal(request.width, 339); assert.deepEqual(values, { owners: true }); return values; }))['Plain.java'].includes('static int twice(int a) { return 2 * a; }\n    int more(Plain other) { return twice(2) + twice(3); }'));
  assert.ok((await plain.run('makeStatic', () => ({ owners: false })))['Plain.java'].includes('return other.twice(2) + twice(3);'));

  for (const [caret, hint] of [['both(int', 'This method is static already.'], ['label =', 'Put the caret on the name of a method.']]) { const other = classProject(t, { caret, from: 1 }); assert.equal(await other.run('makeStatic'), undefined); assert.deepEqual(other.seen.hints, [hint]); }
});

test('Convert To Instance Method offers the objects there are', async t => {
  const own = { 'demo/Statics.java': `package demo;

public class Statics {
    static int far(int scale, Statics from, Other to, String name, List<Other> all) { return scale; }
    static int near() { return far(1, new Statics(), new Other(2), "", null); }
}
`, 'demo/Other.java': 'package demo;\n\nclass Other {\n    Other(int count) { }\n    static int two(int a) { return a * 2; }\n}\n' };
  const now = classProject(t, { file: 'demo/Statics.java', caret: 'far(int', from: 1, own }), after = await now.run('makeInstance', (values, request) => {
    assert.equal(request.title, 'Convert To Instance Method'); assert.equal(request.width, 314); const [, { items: [list, { items: [radio] }] }] = request.items;
    assert.deepEqual(list.options.map(item => item.label), ['Statics from', 'Other to', 'this / new Statics()']); assert.deepEqual(radio.options.map(item => item.label), ['Escalate', 'Private', 'Package local', 'Protected', 'Public']); assert.deepEqual(values, { target: '1', visibility: 'escalate' }); return values;
  });
  assert.ok(after['demo/Statics.java'].includes('int far(int scale, Other to, String name, List<Other> all) { return scale; }\n    static int near() { return new Statics().far(1, new Other(2), "", null); }'));
  const moved = await now.run('makeInstance', values => ({ ...values, target: '2', visibility: 'public' })); assert.ok(moved['demo/Other.java'].includes('public int far(int scale, Statics from, String name, List<Other> all) { return scale; }')); assert.ok(moved['demo/Statics.java'].includes('new Other(2).far(1, new Statics(), "", null)'));
  const none = classProject(t, { file: 'demo/Other.java', caret: 'two(int', own }); assert.equal(await none.run('makeInstance'), undefined); assert.deepEqual(none.seen.hints, ['No parameter is an object of this project, and \'Other\' can\'t be made without values.']);
});

test('Invert Boolean asks for the name, and the preview can leave places out', async t => {
  const own = { 'demo/Flag.java': 'package demo;\n\nclass Flag {\n    boolean open;\n    int count;\n    boolean ready() { return open; }\n    boolean go() { return ready() && !ready(); }\n}\n' }, now = classProject(t, { file: 'demo/Flag.java', caret: 'ready() { ', own });
  const after = await now.run('invertBoolean', async (values, request, check) => { assert.equal(request.title, 'Invert Boolean'); assert.equal(request.width, 355); assert.deepEqual(values, { name: 'ready' }); assert.equal((await check({ name: 'go' })).error, 'This name is used here already.'); assert.equal((await check({ name: 'a b' })).block, true); return { name: 'busy' }; });
  assert.ok(after['demo/Flag.java'].includes('boolean busy() { return !open; }\n    boolean go() { return !busy() && busy(); }'));
  assert.equal(await now.run('invertBoolean', () => ({ name: 'busy', preview: true })), undefined); const [tab] = now.seen.tabs; assert.equal(tab.heading, 'Places to be changed (2 references in 1 file)'); assert.ok((await now.go())['demo/Flag.java'].includes('return !busy() && busy();'));

  const field = classProject(t, { file: 'demo/Flag.java', caret: 'open;', own }); assert.ok((await field.run('invertBoolean', (values, request) => { assert.equal(request.width, 325); return { name: 'shut' }; }))['demo/Flag.java'].includes('boolean shut = true;\n    int count;\n    boolean ready() { return !shut; }'));
  const other = classProject(t, { file: 'demo/Flag.java', caret: 'count;', own }); assert.equal(await other.run('invertBoolean'), undefined); assert.deepEqual(other.seen.hints, ['Put the caret on a boolean method, field or variable.']);
});
