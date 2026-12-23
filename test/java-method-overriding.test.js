'use strict';

// Which method of a type above a method stands for, told by the texts (src/java/method-overriding.js), and the methods above one of an
// interface, of which the Java engine tells only the types (src/java/interface-supers.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { classesOf, source } = require('../src/java/class-members');
const { superOfInterface } = require('../src/java/interface-supers');
const { filledBy, methodsOf, overriddenIn, signatureOf } = require('../src/java/method-overriding');

const typeIn = (file, name) => classesOf(file).find(type => type.name === name);
/** The method of Above, by its number, that the first method of Below stands for. */
function numberOf(above, below, head = 'class Above', header = '') {
  const upper = source(`${header}${head} { ${above} }`), lower = source(`class Below { ${below} }`), methods = methodsOf(typeIn(upper, 'Above').node.body), found = overriddenIn(upper, methods, signatureOf(lower, methodsOf(typeIn(lower, 'Below').node.body)[0]));
  return found && `${methods.indexOf(found.node)}${found.isSure ? '' : '?'}`;
}

test('a method overrides the one that takes the same, however the types are written', () => {
  for (const [above, below] of [['int all(List<String> a) { }', 'int all(java.util.List<String> a) { }'], ['int all(java.util.List<String> a) { }', 'int all(List a) { }'], ['void go(Map.Entry<K, List<V>> a, int b)  { }', 'void go(Entry<K,List<V>> a, final int b) { }'],
    ['void go(String... a) { }', 'void go(String[] a) { }'], ['void go(int a[], long b) { }', 'void go(int[] a, long b) { }'], ['void go(@Own("a(b") String a) { }', 'void go(String a) { }'], ['void go() { }', 'public void go() throws Exception { }']]) assert.equal(numberOf(above, below), '0', `${above} | ${below}`);
  for (const [above, below] of [['void go(int a) { }', 'void go(long a) { }'], ['void go(int a) { }', 'void go() { }'], ['void go(String a) { }', 'void goes(String a) { }'], ['static void go() { }', 'void go() { }'], ['private void go() { }', 'void go() { }'], ['Above() { }', 'void Above() { }'],
    ['void go(String a) { }', 'void go(String[] a) { }'], ['void go(java.util.Date a) { }', 'void go(java.sql.Date a) { }']]) assert.equal(numberOf(above, below), undefined, `${above} | ${below}`);
});

test('a name that a class declares for a type may be any type, but no number', () => {
  assert.equal(numberOf('int compare(T a, T b) { }', '@Override int compare(String a, String b) { }', 'interface Above<T>'), '0');
  assert.equal(numberOf('void put(K a) { }', 'void put(String a) { }', 'class Above<@Own({1, 2}) K extends Comparable<K>>'), '0');
  assert.equal(numberOf('void put(T[] a) { }', 'void put(String a) { }', 'class Above<T>'), undefined);
  assert.equal(numberOf('void put(T a) { }', 'void put(int a) { }', 'class Above<T>'), undefined);
  assert.equal(numberOf('void put(T a) { }', 'void put(String a) { }'), undefined, 'here T is a class');
  // The same types come before a name that fits all.
  assert.equal(numberOf('void put(T a) { } void put(String a) { }', 'void put(String a) { }', 'class Above<T>'), '1');
});

test('a name that a method declares itself is one of the lower method, or the type it has to be', () => {
  for (const [above, below, head] of [['<T> void put(T a) { }', '<X> void put(X a) { }'], ['<T> void put(T a) { }', 'void put(Object a) { }'], ['<T extends List<T> & Lid, Y> void put(T a, Y[] b) { }', 'void put(List a, Object[] b) { }'], ['@Own(1) public <T extends K, K extends Number> void put(T a, K... b) { }', 'void put(Number a, Number[] b) { }'],
    // "User save(User a)" below the method of a repository for any T: which type that is nobody has said here.
    ['<S extends T> S save(S a) { }', 'User save(User a) { }', 'interface Above<T>']]) assert.equal(numberOf(above, below, head), '0', `${above} | ${below}`);
  for (const [above, below] of [['<T> void put(T a) { }', 'void put(String a) { }'], ['<X extends List<X>, Y> void put(X a, Y[] b) { }', 'void put(List a, String[] b) { }'], ['<T> void put(T a) { }', '<X> void put(X[] a) { }'], ['<T extends T> void put(T a) { }', 'void put(String a) { }']]) assert.equal(numberOf(above, below), undefined, `${above} | ${below}`);
  // The engine says of a method of a library that it is overridden, but not what the lower one declares.
  const upper = source('class Above { <T> void put(T a) { } }'); assert.ok(overriddenIn(upper, methodsOf(typeIn(upper, 'Above').node.body), { name: 'put', parameters: ['String'] }));
});

test('what a class puts in for the names the one above it declares', () => {
  const put = (above, below, filled) => { const types = filledBy(typeIn(source(above), 'Above'), typeIn(source(below), 'Below'), filled); return [...types].map(([name, type]) => `${name}=${type.words.join('.')}${'[]'.repeat(type.depth)}`).join(' '); };
  assert.equal(put('interface Above<T, K extends Comparable<K>> { }', 'interface Below<X> extends Other<Long>, /* so */ shop.Above<java.util.Map<String, X[]>, X[]> { }'), 'T=java.util.Map K=X[]');
  assert.equal(put('package shop; interface Above<T> { }', 'class Below implements shop.@Own({1, 2}) Above<@Own({3, 4}) String> { }'), 'T=String');
  // Without types in the head, for a class of another package and for a head that is still being typed nothing is known.
  for (const head of ['class Below implements Above', 'class Below implements other.Above<String>', 'class Below implements Above<String, Long>']) assert.equal(put('package shop; interface Above<T> { }', `${head} { }`), '', head);
  // Two steps up: X and Y of Below are what the class below that one puts in, as long as that is known.
  const below = 'class Below<X, Y> extends Above<Y[], X, Long> { }', filled = filledBy(typeIn(source(below), 'Below'), typeIn(source('class Low extends Below<Leaf, int[]> { }'), 'Low'));
  assert.equal(put('class Above<T, K, V> { }', below, filled), 'T=int[][] K=Leaf V=Long'); assert.equal(put('class Above<T, K, V> { }', below, new Map()), 'V=Long');
});

test('with @Override the only method of the name is meant, which is not sure', () => {
  assert.equal(numberOf('void go(Name a) { }', '@Override void go(Alias a) { }'), '0?');
  assert.equal(numberOf('void go(Name a) { }', 'void go(Alias a) { }'), undefined);
  assert.equal(numberOf('void go(Name a) { } void go(Other a) { }', '@Override void go(Alias a) { }'), undefined);
});

/** Interfaces in files of their own and an engine that knows the types right above each. */
function interfaces(texts, above) {
  const files = new Map(Object.entries(texts).map(([name, text]) => [`file:///p/${name}.java`, { text, file: source(text) }])), asked = [], item = name => ({ name, uri: `file:///p/${name.replace(/[$<].*$/u, '')}.java` });
  const request = async (method, params) => {
    asked.push(method.endsWith('prepareTypeHierarchy') ? 'prepare' : params.item.name);
    return method.endsWith('prepareTypeHierarchy') ? [item('Low')] : (above[params.item.name] ?? []).map(item);
  };
  const low = files.get('file:///p/Low.java'), known = new Map();
  /** Where the method above one of Low stands: "Name method" or nothing. */
  const find = async (number = 0) => {
    const found = await superOfInterface({ uri: 'file:///p/Low.java', file: low.file, node: methodsOf(typeIn(low.file, 'Low').node.body)[number], position: { line: 0, character: 10 } }, { request, read: async uri => files.get(uri) }, known);
    if (!found.uri) return found.isUnread ? 'unread' : undefined;
    const { start, end } = found.range, line = files.get(found.uri).text.split('\n')[start.line]; return `${found.uri.slice(10, -5)} ${start.line}:${line.slice(start.character, end.character)}${found.isAbstract ? '' : ' {}'}`;
  };
  return { asked, find, known };
}

test('the method above one of an interface is found in the types the engine names, the nearest first', async () => {
  const { asked, find } = interfaces({ Low: 'interface Low extends Mid<String>, Other { void go(String a); int size(); void own(); void last(); }', Mid: 'interface Mid<T> extends Top {\n    default int size() { return 0; }\n    void go(T a);\n}\n',
    Top: 'interface Top {\n    int size();\n    void last();\n}\n', Other: 'interface Other {\n    default void last() { }\n}\n' }, { Low: ['Mid<T>', 'Other'], 'Mid<T>': ['Top'] });
  // Mid and all above it come before Other, as for a method of a class. The engine is asked once for all methods, and not about what extends nothing.
  assert.deepEqual([await find(0), await find(1), await find(2), await find(3)], ['Mid 2:go', 'Mid 1:size {}', undefined, 'Top 2:last']);
  assert.deepEqual(asked, ['prepare', 'Low', 'Mid<T>']);
});

test('a method that takes another type than the one put in for a name of the type above is another method', async () => {
  const { find } = interfaces({ Low: 'interface Low extends Mid<Leaf, Long> { void drop(Long id); void drop(Leaf one); Object keep(Long id); Leaf keep(Leaf one); void all(Leaf[] some); void far(Long id); }', Mid: 'interface Mid<E, K> extends Top<E, K> {\n    void all(E... some);\n}\n',
    Top: 'interface Top<T, ID> extends Far {\n    void drop(T one);\n    <S extends T> S keep(S one);\n}\n', Far: 'interface Far<A> {\n    void far(A one);\n}\n' }, { Low: ['Mid<E,K>'], 'Mid<E,K>': ['Top<T,ID>'], 'Top<T,ID>': ['Far<A>'] });
  assert.deepEqual([await find(0), await find(1), await find(2), await find(3), await find(4)], [undefined, 'Top 1:drop', undefined, 'Top 2:keep', 'Mid 1:all']);
  assert.equal(await find(5), 'Far 1:far', 'Top says nothing about the type of Far: it may be any');
});

test('a type within another one is found by its name, and a circle of types ends', async () => {
  const { find, asked } = interfaces({ Low: 'interface Low extends Box.Part { void go(); void other(); }', Box: 'class Box {\n    interface Part extends Box.Part { void go(); }\n    interface Lid { void other(); }\n}\n' }, { Low: ['Box$Part'], Box$Part: ['Box$Part'] });
  assert.deepEqual([await find(0), await find(1)], ['Box 1:go', undefined]); assert.deepEqual(asked, ['prepare', 'Low', 'Box$Part']);
});

test('a text that cannot be read is told, and what the engine could not answer is asked again', async () => {
  const { find } = interfaces({ Low: 'interface Low extends Gone { void go(); }' }, { Low: ['Gone'] }); assert.equal(await find(), 'unread');
  const above = { Low: ['Mid'] }, second = interfaces({ Low: 'interface Low extends Mid { void go(); }', Mid: 'interface Mid { void go(); }' }, above); let left = 1;
  Object.defineProperty(above, 'Low', { get() { if (left--) throw Error('no answer'); return ['Mid']; } });
  await assert.rejects(second.find(), /no answer/u); assert.equal(await second.find(), 'Mid 0:go');
});
