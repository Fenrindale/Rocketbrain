'use strict';

// Change Class Signature: the edits of src/java/class-signature.js on many shapes of code, and the command from the caret or a row of the
// Project view to the changed files (src/java/class-signature-window.js). type-world.js plays the Java engine there.

const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../src/java/class-members');
const C = require('../src/java/class-signature');
const { changedLines, classProject } = require('./helpers/class-project');

const row = (from, name, more = {}) => ({ from, name, ...more }), fresh = (name, value, bound) => row(-1, name, { value, bound });
/** Changes the class Box of a text. Every other word "Box" counts as one the engine names. Default values and bounds are written as they were typed. */
function change(text, rows) {
  const file = Object.assign(M.source(text), { uri: 'file:///Box.java' }), own = M.classesOf(file).find(item => item.name === 'Box'), list = C.parametersOf(file, own.node), usages = file.tokens.filter(token => token.value === 'Box' && token.start !== own.node.name[0]).flatMap(token => C.usageAt(file, token.start, 'Box', list.length) ?? []);
  const valueOf = (item, argument) => C.writtenWith(C.readType(item.value), (name, isOpen) => { const index = list.findIndex(other => other.name === name); return argument && index >= 0 ? argument(index, isOpen) : undefined; });
  const heads = rows.map(item => ({ ...item })), after = M.changed(text, C.nested(file, [...C.usageItems(file, usages, rows, list.length, valueOf), ...C.classItems(file, own, heads)]));
  return { after, conflicts: C.conflictsOf(file, own, heads, usages).map(item => `${item.isUsed ? 'used ' : ''}${item.name} ${item.line}`) };
}
/** Only the code of another class that uses Box, before and after. */
function used(code, head, rows, eol = '\n') { const tail = `${eol}class Box${head} { }${eol}`, { after } = change(`class Use { ${code} }${tail}`, rows); return after.slice('class Use { '.length, after.lastIndexOf(` }${eol}class Box`)); }

test('the head of a class is read with its bounds, annotations and comments', () => {
  const read = text => { const file = M.source(text); return C.parametersOf(file, file.parts.find(node => node.type === 'type')).map(item => [item.name, item.bound && text.slice(...item.bound), text.slice(item.start, item.end)]); };
  assert.deepEqual(read('class Box<T extends Number & Runnable, K> {}'), [['T', 'Number & Runnable', 'T extends Number & Runnable'], ['K', undefined, 'K']]);
  assert.deepEqual(read('class Box<@Mark(",>") T /* a, b> */ extends Map<String, List<T>>, // c\n  K> {}'), [['T', 'Map<String, List<T>>', '@Mark(",>") T /* a, b> */ extends Map<String, List<T>>'], ['K', undefined, 'K']]);
  // What ends the line of a comma is said about the parameter before it; a comment before a name in its line, or in a line of its own, about that name.
  const noted = M.source('class Box<T, // one\n  K, /* two */\n  V, /* three */ W,\n  // four\n  X> {}'); assert.deepEqual(C.parametersOf(noted, noted.parts.find(node => node.type === 'type')).map(item => [noted.text.slice(item.start, item.end), item.after]), [['T', ' // one'], ['K', ' /* two */'], ['V', undefined], ['/* three */ W', undefined], ['// four\n  X', undefined]]);
  assert.deepEqual(read('record Box<A, B>(A left, B right) {}').map(([name]) => name), ['A', 'B']); assert.deepEqual(read('interface Box<A> extends Base<A> {}').map(([name]) => name), ['A']);
  assert.deepEqual(read('class Box extends Base<String> {}'), []);
});

test('a class without parameters gets some, and everything that names it as a type an argument', () => {
  const { after, conflicts } = change('class Box extends Base {\n    Box next;\n    Box[] all;\n    static Box of(Box... boxes) { return (Box) new Box(); }\n    <K extends Box> void run() throws Exception { this.<Box>go(); for (Box one : all) { } }\n}\nclass Sub extends Box implements Some<Box>, Other { }\ninterface Low extends High, shop.Box { }\n', [fresh('T', 'String'), fresh('K', 'Integer', 'Number & Runnable')]);
  assert.equal(after, 'class Box<T, K extends Number & Runnable> extends Base {\n    Box<String, Integer> next;\n    Box<String, Integer>[] all;\n    static Box<String, Integer> of(Box<String, Integer>... boxes) { return (Box<String, Integer>) new Box<String, Integer>(); }\n    <K extends Box<String, Integer>> void run() throws Exception { this.<Box<String, Integer>>go(); for (Box<String, Integer> one : all) { } }\n}\n' +
    'class Sub extends Box<String, Integer> implements Some<Box<String, Integer>>, Other { }\ninterface Low extends High, shop.Box<String, Integer> { }\n');
  assert.deepEqual(conflicts, []);
});

test('what can\'t have arguments, or doesn\'t need them, stays', () => {
  for (const code of ['Class<?> c = Box.class;', 'Class<?> c = Box[].class;', 'boolean b = o instanceof Box;', 'boolean b = o instanceof final Box one;', 'boolean b = o instanceof Pair(Box l, Box r);', 'int n = switch (o) { case Box one -> 1; case Pair(int a, Box r) -> 2; default -> 3; };', 'Object[] all = new Box[3];', 'Object[] all = new Box[] { };',
    'int n = Box.of(1) + Box.LIMIT;', 'Object s = Box::new;', 'Object s = Box[]::new;', '@Box int marked;', 'void run() { try { } catch (Box e) { } }', 'void run() throws Other, Box;', 'Box.Lid lid;', 'void run() { Box.super.run(); }', '/* Box one */ String s = "Box two";']) assert.equal(used(code, '', [fresh('T', 'String')]), code);
  assert.equal(change('import shop.Box;\nimport static shop.Box.of;\nsealed class Up permits Low, Box { }\nfinal class Box extends Up { Box() { } }\n', [fresh('T', 'String')]).after, 'import shop.Box;\nimport static shop.Box.of;\nsealed class Up permits Low, Box { }\nfinal class Box<T> extends Up { Box() { } }\n');
  // A raw type and the diamond of a class that has parameters.
  for (const code of ['Box raw = new Box<>();', 'List<Box> all;', 'boolean b = o instanceof Box;', 'Box<String> broken;']) assert.equal(used(code, '<T, K>', [row(1, 'K'), row(0, 'T'), fresh('N', 'String')]), code);
  // A cast and a lambda behind a pattern are none themselves.
  assert.equal(used('Object x = run(o instanceof Other, (Box) o, (Other a, Box b) -> a);', '', [fresh('T', 'String')]), 'Object x = run(o instanceof Other, (Box<String>) o, (Other a, Box<String> b) -> a);');
  // A pattern can stand behind a whole pattern of the same record, and behind annotations.
  for (const code of ['boolean b = o instanceof Pair(Pair(Box l, Box m), Box r);', 'int n = switch (o) { case Pair(Pair(Box l, Other m), @Mark(2) Box r) -> 1; default -> 2; };', 'boolean b = o instanceof Pair(@Mark Other l, Box r) || o instanceof @Mark Box one || o instanceof final @shop.Mark("(") Box two;']) assert.equal(used(code, '', [fresh('T', 'String')]), code);
  // The condition behind "when" holds no pattern; a variable can be called so.
  assert.equal(used('int n = switch (o) { case Pair(Other l, Box r) when run(l, (Box one) -> one) -> 1; case Other l when run(l, (Box one) -> one) -> 2; case Pair(Other when, Box r) -> 3; default -> 4; };', '', [fresh('T', 'String')]),
    'int n = switch (o) { case Pair(Other l, Box r) when run(l, (Box<String> one) -> one) -> 1; case Other l when run(l, (Box<String> one) -> one) -> 2; case Pair(Other when, Box r) -> 3; default -> 4; };');
  assert.equal(used('int n = switch (o) { case Other l when run(l instanceof Other, (Box one) -> one) -> 1; default -> 2; };', '', [fresh('T', 'String')]), 'int n = switch (o) { case Other l when run(l instanceof Other, (Box<String> one) -> one) -> 1; default -> 2; };', 'a lambda behind a test in the condition');
  // The parameters of a method have annotations as well, and a call can hold a pattern before a cast.
  assert.equal(used('@Mark(1) Other more(@Mark Other a, Box b) { return a; } Use(@Mark Other a, Box b) { run(o instanceof Pair(var l, var r), (Box) o); }', '', [fresh('T', 'String')]), '@Mark(1) Other more(@Mark Other a, Box<String> b) { return a; } Use(@Mark Other a, Box<String> b) { run(o instanceof Pair(var l, var r), (Box<String>) o); }');
});

test('a type that is tested takes "?" for a new parameter', () => {
  const more = code => used(code, '<T>', [row(0, 'T'), fresh('K', 'String')]);
  // Nothing tells a test what the new parameter of the tested value is: its default value wouldn't compile there.
  assert.equal(more('boolean b = o instanceof Box<?> one && one != null;'), 'boolean b = o instanceof Box<?, ?> one && one != null;');
  assert.equal(more('int n = switch (o) { case final @Mark(1) Box<?> one -> 1; case Pair(Pair(var l, var m), Box<?> r) -> 2; default -> 3; };'), 'int n = switch (o) { case final @Mark(1) Box<?, ?> one -> 1; case Pair(Pair(var l, var m), Box<?, ?> r) -> 2; default -> 3; };');
  assert.equal(more('boolean b = base instanceof Box<A> || o instanceof Box<?>[] all || o instanceof Box<A>(var held);'), 'boolean b = base instanceof Box<A, ?> || o instanceof Box<?, ?>[] all || o instanceof Box<A, ?>(var held);');
  // What stands inside of the tested type, behind a pattern in a call, or before "::" is not tested itself.
  assert.equal(more('Object x = run(o instanceof Other, Box<A>::new, Box<A>.Lid::new, (Box<A>) o, (Other a, Box<A> b) -> a); boolean b = o instanceof Other<Box<A>> one;'), 'Object x = run(o instanceof Other, Box<A, String>::new, Box<A, String>.Lid::new, (Box<A, String>) o, (Other a, Box<A, String> b) -> a); boolean b = o instanceof Other<Box<A, String>> one;');
  assert.equal(more('int n = switch (o) { case Pair(Box<?> l, Other r) when run(l, (Box<A>) r) -> 1; default -> 2; };'), 'int n = switch (o) { case Pair(Box<?, ?> l, Other r) when run(l, (Box<A, String>) r) -> 1; default -> 2; };', 'a condition behind "when"');
  // There a cast and the parameters of a lambda can follow a test in the same call: their bracket follows no name, as that of a record does.
  assert.equal(more('int n = switch (o) { case Other l when run(l instanceof Pair(var a, Box<?> b), (Box<A>) l, (Other x, Box<A> y) -> x) -> 1; default -> 2; };'), 'int n = switch (o) { case Other l when run(l instanceof Pair(var a, Box<?, ?> b), (Box<A, String>) l, (Other x, Box<A, String> y) -> x) -> 1; default -> 2; };');
  // A reference that makes an array is like "new" with brackets.
  assert.equal(more('Object make = Box<?>[]::new, copy = Box<?>[]::clone;'), 'Object make = Box[]::new, copy = Box<?, String>[]::clone;');
  // A parameter that goes away, and one that moves, are no matter of the test.
  assert.equal(used('boolean b = o instanceof Box<?, ?> one;', '<T, K>', [row(1, 'K')]), 'boolean b = o instanceof Box<?> one;'); assert.equal(used('boolean b = base instanceof Box<A, ?> one;', '<T, K>', [row(1, 'K'), row(0, 'T')]), 'boolean b = base instanceof Box<?, A> one;');
});

test('arguments change their places, go and come in every kind of usage', () => {
  const rows = [row(1, 'K'), fresh('N', 'List<T>'), row(0, 'T')], turned = code => used(code, '<T, K>', rows);
  assert.equal(turned('Box<String, Integer> one = new Box<String, Integer>(2) { };'), 'Box<Integer, List<String>, String> one = new Box<Integer, List<String>, String>(2) { };');
  assert.equal(turned('Box<Box<String, Integer>, Map<A, Box<Long, B>>> deep;'), 'Box<Map<A, Box<B, List<Long>, Long>>, List<Box<Integer, List<String>, String>>, Box<Integer, List<String>, String>> deep;');
  assert.equal(turned('Map<String, List<Box<A, B>>>[] all; Object x = (Box<A[], ? super B>) y;'), 'Map<String, List<Box<B, List<A>, A>>>[] all; Object x = (Box<? super B, List<A[]>, A[]>) y;');
  assert.equal(turned('boolean b = o instanceof Box<?, ?> one && this.<Box<A, B>>is(o); Box<A, B>.Lid lid;'), 'boolean b = o instanceof Box<?, ?, ?> one && this.<Box<B, List<A>, A>>is(o); Box<B, List<A>, A>.Lid lid;');
  assert.equal(turned('class In<X extends Box<X, A>> extends shop.Box<X, B> implements Other<Box<A, B>> { }'), 'class In<X extends Box<A, List<X>, X>> extends shop.Box<B, List<X>, X> implements Other<Box<B, List<A>, A>> { }');
  assert.equal(turned('Box<A, B>= x'), 'Box<B, List<A>, A>= x', 'an equals sign right behind it');
  // Where no "?" can stand, its bound does.
  assert.equal(used('Box<? extends A> one; Box<?> two; Box<? super A> three; Box<A> four;', '<T>', [row(0, 'T'), fresh('N', 'Map<? extends T, T[]>')]), 'Box<? extends A, Map<? extends A, A[]>> one; Box<?, Map<? extends Object, Object[]>> two; Box<? super A, Map<? extends Object, Object[]>> three; Box<A, Map<? extends A, A[]>> four;');
  // The engine may answer the first word of a longer name.
  const longer = M.source('class Use { shop.Outer<A>.Box<B> one; Outer.other(Box.class); }'), first = longer.text.indexOf('Outer<'); assert.deepEqual([C.usageAt(longer, first, 'Box', 1)?.kind, longer.tokens[C.usageAt(longer, first, 'Box', 1).index].start, C.usageAt(longer, longer.text.indexOf('Outer.other'), 'Box', 1)], ['given', longer.text.indexOf('Box<'), undefined]);
  // An array can only be made of "?"; without arguments it fits any type.
  assert.equal(used('Object a = new Box<?, ?>[2];', '<T, K>', rows), 'Object a = new Box[2];'); assert.equal(used('Object a = new Box<?, ?>[2];', '<T, K>', [row(1, 'K')]), 'Object a = new Box<?>[2];');
  // The brackets go with the last parameter, also those of the diamond.
  assert.equal(used('Box<A, B> one = new Box<>(); List<Box <A, B>> all; Box</* only */ A, B> last;', '<T, K>', []), 'Box one = new Box(); List<Box> all; Box last;');
});

test('comments, strings, annotations and lines between the signs stay with their type', () => {
  const rows = [row(1, 'K'), row(0, 'T')];
  assert.equal(used('Box</* first, > */ @Mark("a > b, c") String, Integer> one;', '<T, K>', rows), 'Box<Integer, /* first, > */ @Mark("a > b, c") String> one;');
  assert.equal(used('Box<\n    A,\n    List<B>\n> one;', '<T, K>', rows), 'Box<\n    List<B>,\n    A\n> one;');
  // A comment to the end of the line goes with the type before it, and the comma stays before the comment.
  assert.equal(used('Box<\r\n    A, // the key\r\n    B // the value\r\n> one;', '<T, K>', rows, '\r\n'), 'Box<\r\n    B, // the value\r\n    A // the key\r\n> one;');
  assert.equal(used('Box<A, B // last\n> one;', '<T, K>', [row(1, 'K')]), 'Box<B // last\n> one;');
  const lines = 'Box<\n    A, // the key\n    B, /* the value */\n    C  // the rest\n> one;', kept = (...list) => used(lines, '<T, K, V>', list);
  assert.equal(kept(row(0, 'T'), row(2, 'V')), 'Box<\n    A, // the key\n    C  // the rest\n> one;'); assert.equal(kept(row(0, 'T'), row(1, 'K')), 'Box<\n    A, // the key\n    B /* the value */\n> one;'); assert.equal(kept(row(1, 'K'), row(2, 'V')), 'Box<\n    B, /* the value */\n    C  // the rest\n> one;');
  assert.equal(kept(row(2, 'V'), row(0, 'T'), row(1, 'K'), fresh('N', 'String')), 'Box<\n    C,  // the rest\n    A, // the key\n    B, /* the value */\n    String\n> one;');
  assert.equal(change('class Box<\n    T, // the element\n    K  // the key\n> { }\n', [row(0, 'T')]).after, 'class Box<\n    T // the element\n> { }\n');
  // A comment that ended a line still does. One before a type in its line, and a comma at the start of a line, stay where they are.
  assert.equal(used('Box<A, /* the key */\n    B, C> one;', '<T, K, V>', [row(1, 'K'), row(0, 'T'), row(2, 'V')]), 'Box<B,\n    A, /* the key */\n C> one;');
  assert.equal(used('Box<A, /* of B */ B> one; Box<A // first\n    , B // second\n> two;', '<T, K>', rows), 'Box</* of B */ B, A> one; Box<B // second\n    , A // first\n> two;');
  // A comment between the name and "extends" stays when the bound changes or goes.
  const bounded = 'class Box<T /* held */ extends Number, K // key\n        extends Runnable> { }\n';
  assert.equal(change(bounded, [row(0, 'T', { bound: 'Integer' }), row(1, 'K', { bound: 'Comparable<K>' })]).after, 'class Box<T /* held */ extends Integer, K // key\n        extends Comparable<K>> { }\n');
  assert.equal(change(bounded, [row(0, 'T', { bound: '' }), row(1, 'K', { bound: '' })]).after, 'class Box<T /* held */, K // key\n> { }\n'); assert.equal(change(bounded, [row(1, 'K', { bound: '' }), row(0, 'T')]).after, 'class Box<K, // key\n T /* held */ extends Number> { }\n');
  const { after } = change('class Box<@Mark T extends Number /* low */ & Runnable,\r\n          K /* key */> { }\r\n', [row(1, 'K', { bound: 'Comparable<K>' }), row(0, 'T')]); assert.equal(after, 'class Box<K extends Comparable<K> /* key */,\r\n          @Mark T extends Number /* low */ & Runnable> { }\r\n');
});

test('another name goes to every type that means the parameter, and to nothing else', () => {
  const text = `/**
 * Holds a T.
 * @param <T> what is in it
 */
class Box<T extends Comparable<T>> extends Base<T> implements Some<List<T>> {
    /** @param <T> another one */
    static <T> T copy(T value) { return value; }
    @Mark private T value; // a T
    final T[] all; @Mark T[] more; int T[]; List<String> many;
    <K extends T> Box(T first, List<? super T> second) throws T { }
    T T() { T one = (T) other; for (T each : all) { } T(); return this.T + x.T; }
    boolean is(Object o) { return o instanceof T t || a < T && b > c; }
    void run() { this.<T>go((T x, T... y) -> x); Box<T> next = new Box<T>(null); String s = "T"; }
    class In { T own; } static class Other<T> { T own; } <T> void hide(T own) { class Deep { T own; } }
    @T class Marked { }
}
`;
  const expected = text.replace('@param <T> what', '@param <E> what').replace('Box<T extends Comparable<T>> extends Base<T> implements Some<List<T>>', 'Box<E extends Comparable<E>> extends Base<E> implements Some<List<E>>').replace('private T value', 'private E value').replace('final T[] all; @Mark T[] more', 'final E[] all; @Mark E[] more')
    .replace('<K extends T> Box(T first, List<? super T> second) throws T', '<K extends E> Box(E first, List<? super E> second) throws E').replace('T T() { T one = (T) other; for (T each', 'E T() { E one = (E) other; for (E each').replace('instanceof T t', 'instanceof E t')
    .replace('this.<T>go((T x, T... y) -> x); Box<T> next = new Box<T>', 'this.<E>go((E x, E... y) -> x); Box<E> next = new Box<E>').replace('class In { T own; }', 'class In { E own; }');
  const { after, conflicts } = change(text, [row(0, 'E')]); assert.deepEqual(after.split('\n'), expected.split('\n')); assert.deepEqual(conflicts, []);
  // A method of the parameter's type, when no variable is called so.
  assert.equal(change('class Box<T> { Object a = run(T::name); }', [row(0, 'E')]).after, 'class Box<E> { Object a = run(E::name); }'); assert.equal(change('class Box<T> { int T; Object a = run(T::name); }', [row(0, 'E')]).after, 'class Box<E> { int T; Object a = run(T::name); }');
  // The same before a dot and before the brackets of an array. A variable counts only where it is known: not one of another class of the file, or of another method.
  assert.equal(change('class Box<T extends Enum<T>> { T of(Class<T> type, String s) { return T.valueOf(type, s); } Object copy = T[]::clone, order = run(T::compareTo); double far() { double T = 1e12; return T; } }\nclass Units { static final double T = 1e12; }\n', [row(0, 'E')]).after,
    'class Box<E extends Enum<E>> { E of(Class<E> type, String s) { return E.valueOf(type, s); } Object copy = E[]::clone, order = run(E::compareTo); double far() { double T = 1e12; return T; } }\nclass Units { static final double T = 1e12; }\n');
  const known = 'class Box<T> { Object a = run(T::name); void run(String T) { run(T::length, T.trim()); } class In { String T; Object b = run(T::length); } enum Kind { T; Object c = T.name(); } }'; assert.equal(change(known, [row(0, 'E')]).after, known.replace('Box<T>', 'Box<E>').replace('run(T::name)', 'run(E::name)'));
  for (const text of ['class Out { String T; class Box<T> { Object a = run(T::length); } }', 'class Out { void run() { String T = ""; class Box<T> { Object a = run(T::length); } } }', 'record Box<T>(String T) { Object a() { return run(T::length); } }', 'class Box<T> { Object a = this.T.x + T[].class + run(Other::T); @T.In Object b; }']) assert.equal(change(text, [row(0, 'E')]).after, text.replace('Box<T>', 'Box<E>'), text);
  // The type of an array behind a modifier, and a type behind "? super", are no variable of that name.
  for (const code of ['public T[] sorted() { return run(T::compareTo); }', 'void sort() { final T[] all = null; run(all, T::compareTo, T.of(all)); }', 'void put(Map<? super T, String> seen) { run(T::compareTo); }']) assert.equal(change(`class Box<T> { ${code} }`, [row(0, 'E')]).after, `class Box<E> { ${code.replace(/\bT\b/gu, 'E')} }`, code);
  assert.equal(change('record Box<T>(@Mark T[] all) { Object a() { return run(T::name); } }', [row(0, 'E')]).after, 'record Box<E>(@Mark E[] all) { Object a() { return run(E::name); } }');
  // Annotations before the brackets and before the parameters of a method.
  assert.equal(change('class Box<T> { T @Mark [] a; void run(T @Mark ... b) { } @Mark <K> T[] c() { } @shop.Mark <K> T[] d() { } List<K> T[]; }', [row(0, 'E')]).after, 'class Box<E> { E @Mark [] a; void run(E @Mark ... b) { } @Mark <K> E[] c() { } @shop.Mark <K> E[] d() { } List<K> T[]; }');
  // A class in a block that is called so is meant from there to the end of the block.
  assert.equal(change('class Box<T> { void run() { T a; { T b; class T { } T c; } T d; } }', [row(0, 'E')]).after, 'class Box<E> { void run() { E a; { E b; class T { } T c; } E d; } }');
  // A class inside that is called so is meant instead.
  assert.equal(change('class Box<T> extends Base<T> { T one; class T { } }', [row(0, 'E')]).after, 'class Box<E> extends Base<E> { T one; class T { } }');
  // Two that take each other's name, together with their places.
  assert.equal(change('class Box<A, B> { A a; B b; Box<A, B> next; Box<String, B> other; }', [row(1, 'A'), row(0, 'B')]).after, 'class Box<A, B> { B a; A b; Box<A, B> next; Box<A, String> other; }');
  assert.equal(change('record Box<A>(A left, List<A> all) { Box { } static <A> A of(A a) { return a; } }', [row(0, 'L')]).after, 'record Box<L>(L left, List<L> all) { Box { } static <A> A of(A a) { return a; } }');
});

test('what would mean something else afterwards is named with its line', () => {
  const text = 'class Box<T extends Low<K>, K> {\n    T one;\n    Box<K, T> two;\n    <E> void run(K key) { }\n    Item item;\n    Box<T, K> three;\n}\n';
  assert.deepEqual(change(text, [row(0, 'T'), row(1, 'K')]).conflicts, []);
  // An argument that goes away as well, as in line 6, holds nothing back.
  assert.deepEqual(change(text, [row(1, 'K')]).conflicts, ['used T 2', 'used T 3']); assert.deepEqual(change(text, [row(0, 'T')]).conflicts, ['used K 1', 'used K 3', 'used K 4']); assert.deepEqual(change(text, [row(0, 'T', { bound: 'Low<T>' })]).conflicts, ['used K 3', 'used K 4']);
  assert.deepEqual(change(text, [row(0, 'T'), row(1, 'E')]).conflicts, ['E 4']); assert.deepEqual(change(text, [row(0, 'T'), row(1, 'K'), fresh('Item', 'String')]).conflicts, ['Item 5']);
  // A default value that names a parameter which goes away writes its argument back, so line 2 still names T. The "?" of a test in line 4 doesn't.
  const again = 'class Box<T, K> {\n    Box<T, K> next;\n    boolean is(Base<K> other) {\n        return other instanceof Box<T, K> same;\n    }\n}\n';
  assert.deepEqual(change(again, [row(1, 'K'), fresh('N', 'List<T>')]).conflicts, ['used T 2']); assert.deepEqual(change(again, [row(1, 'K'), fresh('N', 'List<K>')]).conflicts, []); assert.deepEqual(change(again, [row(1, 'T'), fresh('N', 'List<T>')]).conflicts, [], 'the T of the default value is the row with that name');
  assert.equal(change(again, [row(1, 'K'), fresh('N', 'List<T>')]).after, 'class Box<K, N> {\n    Box<K, List<T>> next;\n    boolean is(Base<K> other) {\n        return other instanceof Box<K, ?> same;\n    }\n}\n');
  // A static method that is called through a parameter names it too.
  assert.deepEqual(change('class Box<T extends Enum<T>, K> {\n    K of(String s) { return T.valueOf(null, s); }\n}\n', [row(1, 'K')]).conflicts, ['used T 2']);
});

test('types that were typed are read, and what is wrong with a row is said', () => {
  const read = (text, isBound) => { const type = C.readType(text, isBound); return type && [C.joined(type.words), type.names.map(index => type.words[index]).join(' '), type.isSimple]; };
  assert.deepEqual(read('java.util.Map<String,?extends List<int[]>>[ ]'), ['java.util.Map<String, ? extends List<int[]>>[]', 'java.util.Map String List', true]); assert.deepEqual(read('Outer<A>.Inner<B>'), ['Outer<A>.Inner<B>', 'Outer A B', true]);
  assert.deepEqual(read('Number&Comparable<T>', true), ['Number & Comparable<T>', 'Number Comparable T', true]); assert.deepEqual([read('int'), read('int[]'), read('String[]', true)].map(item => item[2]), [false, true, false]);
  for (const text of ['', 'List<', 'List<>', 'List<String', 'List<String>>', 'List<int>', 'List<? extends int>', '?', 'a b', 'java.', 'A & B', 'new', 'A,B', '3']) assert.equal(read(text), undefined, text); assert.equal(read('A &', true), undefined);
  const say = (...rows) => { const { error, block } = C.rowsProblem(rows, item => item.bound === 'Old<'); return block ? error : 'fine'; };
  assert.equal(say(), 'fine'); assert.equal(say(row(0, 'T', { bound: 'Old<' }), fresh('K', 'String', '')), 'fine'); assert.equal(say(row(0, 'T', { bound: 'Number & Runnable' }), fresh('K', 'List<T>', 'T')), 'fine');
  assert.match(say(fresh('', '')), /has no name/u); assert.match(say(row(0, 'class', { bound: '' })), /'class' can't be the name/u); assert.match(say(row(0, 'var', { bound: '' })), /'var' can't be the name/u); assert.match(say(row(0, 'T', { bound: '' }), fresh('T', 'String')), /Two type parameters have the name 'T'/u);
  assert.match(say(row(0, 'T', { bound: 'Low<' })), /isn't complete/u); assert.match(say(row(0, 'T', { bound: 'int' })), /class or interfaces/u); assert.match(say(fresh('K', '')), /'K' has no default value/u); assert.match(say(fresh('K', 'Map<A')), /isn't complete/u); assert.match(say(fresh('K', 'long')), /has to be/u); assert.match(say(fresh('K', 'N'), fresh('N', 'String')), /new type parameter/u);
});

// ----- The command

const own = {
  'shop/Crate.java': `package shop;

import java.util.List;

/**
 * What is sold.
 * @param <T> what is in it
 */
public class Crate<T extends Number & Runnable, K extends List<Tag>> {
    T first;
    Crate<T, K> next;

    public Crate(T first) {
        this.first = first;
    }

    static class Lid {
    }
}
`,
  'shop/Tag.java': 'package shop;\n\npublic class Tag {\n    Tag other = new Tag();\n    static Tag last;\n}\n',
  'shop/Color.java': 'package shop;\n\nenum Color {\n    RED\n}\n', 'shop/Mark.java': 'package shop;\n\n@interface Mark {\n}\n', 'shop/Plain.java': 'package shop;\n\ninterface Plain {\n}\n',
  'till/Till.java': `package till;

import java.util.List;
import shop.Crate;
import shop.Tag;

public class Till {
    Crate<Integer, List<Tag>> open = new Crate<Integer, List<Tag>>(3);
    List<Crate<?, ?>> all;
    Crate raw = new Crate<>(4);

    Tag pay(Crate<Long, List<Tag>> crate) {
        Tag[] tags = new Tag[2];
        return Tag.last;
    }
}
`,
  'till/Big.java': 'package till;\n\nimport shop.Crate;\nimport shop.Tag;\n\nclass Big<A extends Number & Runnable, B extends java.util.List<Tag>> extends Crate<A, B> {\n    Big(A first) {\n        super(first);\n    }\n}\n'
};
const TABLE = 'typeParameters', tableOf = request => request.items.find(item => item.kind === TABLE);
/** Answers the window with other rows. */
const rows = (make, more = {}) => (values, request) => ({ ...values, parameters: make(tableOf(request).rows), ...more });
const at = (file, caret, from = 0) => ({ file, caret, from, own, withTypes: true });

test('the window shows the parameters with full names, and closes when nothing was changed', async t => {
  const project = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2)); let states;
  assert.equal(await project.run('signature', async (values, request, check) => {
    states = await Promise.all([[], [row(-1, '', { bound: '', value: '' })], [row(0, 'T', { bound: '' })]].map(parameters => check({ parameters }))); return rows(list => list)(values, request);
  }), undefined);
  const [window] = project.seen.windows, [label, table] = window.items;
  assert.deepEqual([window.title, window.width, window.preview, window.help, window.ok, window.focus], ['Change Class Signature', 466, true, false, undefined, 'parameters']);
  assert.deepEqual([label.text, label.code, label.tail, table.label, table.id], ['Change signature of ', 'shop.Crate', '.', 'Parameters:', 'parameters']);
  assert.deepEqual(table.rows, [{ from: 0, name: 'T', bound: 'java.lang.Number & java.lang.Runnable' }, { from: 1, name: 'K', bound: 'java.util.List<shop.Tag>' }]);
  assert.deepEqual(states.map(state => state.block ?? false), [false, true, false]); assert.match(states[1].error, /no name/u); assert.deepEqual([project.seen.asked, project.seen.hints, project.seen.tabs], [[], [], []]);
  // Cancel, and a class without parameters.
  const other = classProject(t, at('shop/Tag.java', 'class Tag', 7)); assert.equal(await other.run('signature', () => undefined), undefined); assert.deepEqual(tableOf(other.seen.windows[0]).rows, []);
});

test('the class and all code that uses it are changed in one step, with short names and imports', async t => {
  const project = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2));
  const after = await project.run('signature', rows(([first, second]) => [second, row(-1, 'S', { bound: 'java.util.Set<T>', value: 'java.util.Map<java.lang.String, T>' }), { ...first, name: 'E', bound: 'Comparable<E>' }]));
  assert.deepEqual(changedLines(own, after), [
    'shop/Crate.java', '+import java.util.Map;', '+import java.util.Set;', '- * @param <T> what is in it', '+ * @param <E> what is in it',
    '-public class Crate<T extends Number & Runnable, K extends List<Tag>> {', '-    T first;', '-    Crate<T, K> next;', '+public class Crate<K extends List<Tag>, S extends Set<E>, E extends Comparable<E>> {', '+    E first;', '+    Crate<K, Map<String, E>, E> next;', '-    public Crate(T first) {', '+    public Crate(E first) {',
    'till/Big.java', '-class Big<A extends Number & Runnable, B extends java.util.List<Tag>> extends Crate<A, B> {', '+import java.util.Map;', '+class Big<A extends Number & Runnable, B extends java.util.List<Tag>> extends Crate<B, Map<String, A>, A> {',
    'till/Till.java', '+import java.util.Map;', '-    Crate<Integer, List<Tag>> open = new Crate<Integer, List<Tag>>(3);', '-    List<Crate<?, ?>> all;', '+    Crate<List<Tag>, Map<String, Integer>, Integer> open = new Crate<List<Tag>, Map<String, Integer>, Integer>(3);', '+    List<Crate<?, Map<String, ?>, ?>> all;', '-    Tag pay(Crate<Long, List<Tag>> crate) {', '+    Tag pay(Crate<List<Tag>, Map<String, Long>, Long> crate) {'
  ]);
  assert.deepEqual(project.seen.asked, []);
});

test('a class gets its first parameter, begun at a name in other code', async t => {
  const project = classProject(t, at('till/Till.java', 'Tag pay', 1)), after = await project.run('signature', rows(() => [row(-1, 'V', { bound: '', value: 'Crate<Integer, ?>' })]));
  assert.equal(project.seen.windows[0].items[0].code, 'shop.Tag'); assert.equal(after['shop/Tag.java'], 'package shop;\n\npublic class Tag<V> {\n    Tag<Crate<Integer, ?>> other = new Tag<Crate<Integer, ?>>();\n    static Tag<Crate<Integer, ?>> last;\n}\n');
  assert.ok(after['shop/Crate.java'].includes('K extends List<Tag<Crate<Integer, ?>>>>')); assert.ok(after['till/Till.java'].includes('Tag<Crate<Integer, ?>>[] tags = new Tag[2];\n        return Tag.last;')); assert.ok(after['till/Till.java'].includes('Tag<Crate<Integer, ?>> pay(Crate<Long, List<Tag<Crate<Integer, ?>>>> crate)')); assert.equal(after['till/Till.java'].split('import').length, 4, 'Crate is imported already');
  assert.ok(after['till/Big.java'].includes('import shop.Crate;\nimport shop.Tag;\n') && after['till/Big.java'].includes('java.util.List<Tag<Crate<Integer, ?>>>> extends Crate<A, B>'));
});

test('all parameters go with their brackets, after a question about what still names them', async t => {
  const project = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2)), after = await project.run('signature', rows(() => []));
  assert.deepEqual(project.seen.asked, ['\'T\' is still used in line 10 of Crate.java.\n\'T\' is still used in line 13 of Crate.java.']);
  assert.ok(after['shop/Crate.java'].includes('public class Crate {\n    T first;\n    Crate next;\n')); assert.ok(after['till/Till.java'].includes('Crate open = new Crate(3);\n    List<Crate> all;\n    Crate raw = new Crate(4);')); assert.ok(after['till/Big.java'].includes('extends Crate {'));
  project.seen.refuses = true; assert.equal(await project.run('signature', rows(() => [])), undefined);
  // The default value of a new one can name one that goes away: the code that uses the class still has it. The head of the class hasn't.
  const third = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2)), turned = await third.run('signature', rows(([, second]) => [row(-1, 'N', { bound: 'Comparable<T>', value: 'java.util.Set<T>' }), second]));
  assert.deepEqual(third.seen.asked[0].split('\n').filter(line => !/still used/u.test(line)), ['There is no class \'T\' here. The name would be written as it is.']); assert.ok(turned['till/Till.java'].includes('Crate<Set<Integer>, List<Tag>> open = new Crate<Set<Integer>, List<Tag>>(3);')); assert.ok(turned['till/Big.java'].includes('extends Crate<Set<A>, B>'));
  // In the class itself the default value writes the T of line 11 back.
  assert.deepEqual(third.seen.asked[0].split('\n').filter(line => /still used/u.test(line)).map(line => /line (\d+)/u.exec(line)[1]), ['10', '11', '13']); assert.ok(turned['shop/Crate.java'].includes('    Crate<Set<T>, K> next;\n'));
  // A name that nothing is known of is written as it is, when that is wanted.
  const other = classProject(t, at('shop/Tag.java', 'class Tag', 7)), made = await other.run('signature', rows(() => [row(-1, 'V', { bound: 'Nobody', value: 'String' })]));
  assert.deepEqual(other.seen.asked, ['There is no class \'Nobody\' here. The name would be written as it is.']); assert.ok(made['shop/Tag.java'].includes('class Tag<V extends Nobody>'));
});

test('a default value that brings back a parameter which goes away is asked about', async t => {
  const files = { 'shop/Pallet.java': 'package shop;\n\npublic class Pallet<T, K> {\n    Pallet<T, K> below;\n    K label;\n}\n', 'till/Dock.java': 'package till;\n\nimport shop.Pallet;\n\nclass Dock {\n    Pallet<String, Integer> first;\n}\n' };
  const made = value => ([, second]) => [second, row(-1, 'N', { bound: '', value })], start = () => classProject(t, { file: 'shop/Pallet.java', caret: 'Pallet<T, K> {', from: 2, own: files, withTypes: true });
  // Nothing but the use of the class in itself names T, and there it comes back.
  const project = start(), after = await project.run('signature', rows(made('java.util.List<T>'))); assert.deepEqual(project.seen.asked, ['\'T\' is still used in line 4 of Pallet.java.']);
  assert.ok(after['shop/Pallet.java'].includes('public class Pallet<K, N> {\n    Pallet<K, List<T>> below;\n')); assert.ok(after['till/Dock.java'].includes('    Pallet<Integer, List<String>> first;\n'));
  const other = start(), fine = await other.run('signature', rows(made('java.util.List<K>'))); assert.deepEqual(other.seen.asked, []); assert.ok(fine['shop/Pallet.java'].includes('public class Pallet<K, N> {\n    Pallet<K, List<K>> below;\n'));
});

test('the import for a default value takes no name that a file has from elsewhere', async t => {
  const using = (name, lines, imports = '') => `package till;\n\n${imports}import shop.Pallet;\n\nclass ${name} {\n${lines}    Pallet<String> held;\n}\n`;
  const files = {
    'shop/Pallet.java': 'package shop;\n\nimport parts.*;\n\npublic class Pallet<T> {\n    T load;\n    Set spare;\n}\n', 'parts/Set.java': 'package parts;\n\npublic class Set {\n}\n',
    // The package of the till in a second folder of sources: the files beside Near.java don't show its Optional.
    'made/till/Optional.java': 'package till;\n\npublic class Optional {\n}\n', 'till/Near.java': using('Near', '    Optional seal = new Optional();\n'),
    'till/Star.java': using('Star', '    Set spare = new Set();\n', 'import parts.*;\n'), 'till/Wide.java': using('Wide', '    Set<String> seen;\n', 'import java.util.*;\n'),
    'till/Full.java': using('Full', '    java.util.Set<String> seen;\n    int count = this.Optional;\n'), 'till/Plain.java': using('Plain', '')
  };
  const project = classProject(t, { file: 'shop/Pallet.java', caret: 'Pallet<T> {', from: 2, own: files, withTypes: true });
  const after = await project.run('signature', rows(([first]) => [first, row(-1, 'N', { bound: 'java.util.Set<T>', value: 'java.util.Map<java.util.Set<T>, java.util.Optional<T>>' })])), held = name => /^.*held;$/mu.exec(after[`till/${name}.java`])[0].trim(), imports = name => after[`till/${name}.java`].split('\n').filter(line => line.startsWith('import java')).map(line => line.slice(17, -1));
  assert.deepEqual(project.seen.asked, []); assert.deepEqual([held('Plain'), imports('Plain')], ['Pallet<String, Map<Set<String>, Optional<String>>> held;', ['Map', 'Optional', 'Set']]);
  // The Set of parts.* and the Optional of the package stay what the lines around mean by them.
  assert.deepEqual([held('Star'), imports('Star')], ['Pallet<String, Map<java.util.Set<String>, Optional<String>>> held;', ['Map', 'Optional']]); assert.deepEqual([held('Near'), imports('Near')], ['Pallet<String, Map<Set<String>, java.util.Optional<String>>> held;', ['Map', 'Set']]);
  assert.ok(after['shop/Pallet.java'].includes('public class Pallet<T, N extends java.util.Set<T>> {\n') && !after['shop/Pallet.java'].includes('import java'));
  // The same name from java.util.* is the wanted class already, and a name behind a dot is no name of the file.
  assert.deepEqual([held('Wide'), imports('Wide')], ['Pallet<String, Map<Set<String>, Optional<String>>> held;', ['*']]); assert.deepEqual([held('Full'), imports('Full')], ['Pallet<String, Map<Set<String>, Optional<String>>> held;', ['Map', 'Optional', 'Set']]);
});

test('the preview lists the places that change and leaves out what was excluded', async t => {
  const project = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2)); assert.equal(await project.run('signature', rows(([first, second]) => [second, first], { preview: true })), undefined);
  // Another name alone changes no code outside of the class.
  const renamed = classProject(t, at('shop/Crate.java', 'Crate<T extends', 2)); await renamed.run('signature', rows(([first, second]) => [{ ...first, name: 'E' }, second], { preview: true })); assert.deepEqual([renamed.seen.tabs[0].heading, renamed.seen.tabs[0].places], ['References to be changed (0 references in 0 files)', []]);
  assert.deepEqual(changedLines(own, await renamed.go()).filter(line => /\.java$/u.test(line)), ['shop/Crate.java']);
  const [tab] = project.seen.tabs, inTill = tab.places.filter(place => place.uri.endsWith('Till.java')); assert.deepEqual([tab.title, tab.caption, tab.name, tab.detail, tab.icon, tab.heading], ['Refactoring Preview', 'Class to change signature', 'Crate', 'of shop', 'symbol-class', 'References to be changed (6 references in 3 files)']);
  assert.deepEqual(inTill.map(place => place.type), ['Field declaration', 'Type parameter', 'Method parameter declaration', 'New instance creation']);
  const after = await project.go(inTill.filter(place => place.type !== 'Type parameter')); assert.deepEqual(changedLines(own, after), ['shop/Crate.java', '-public class Crate<T extends Number & Runnable, K extends List<Tag>> {', '+public class Crate<K extends List<Tag>, T extends Number & Runnable> {', '-    Crate<T, K> next;', '+    Crate<K, T> next;', 'till/Big.java', '-class Big<A extends Number & Runnable, B extends java.util.List<Tag>> extends Crate<A, B> {', '+class Big<A extends Number & Runnable, B extends java.util.List<Tag>> extends Crate<B, A> {']);
});

test('enums and annotations have none, an interface has', async t => {
  for (const [file, caret, from, hint] of [['shop/Color.java', 'Color', 1, /enum can't have/u], ['shop/Mark.java', 'Mark', 1, /annotation can't have/u], ['shop/Crate.java', 'first;', 1, /name of a method or a class/u]]) { const project = classProject(t, at(file, caret, from)); assert.equal(await project.run('signature'), undefined); assert.match(project.seen.hints[0], hint); assert.deepEqual(project.seen.windows, []); }
  const project = classProject(t, at('shop/Plain.java', 'Plain', 1)); assert.equal((await project.run('signature', rows(() => [row(-1, 'V', { bound: 'Plain', value: 'Tag' })])))['shop/Plain.java'], 'package shop;\n\ninterface Plain<V extends Plain> {\n}\n');
});
