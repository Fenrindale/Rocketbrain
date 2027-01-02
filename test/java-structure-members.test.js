'use strict';

// What a Java file holds for the Structure window and the File Structure popup (src/java/structure-members.js), and what the engine adds
// to it (structure-members-vscode.js). The fixture keeps the answer of the real engine for three small files.

const assert = require('node:assert/strict');
const test = require('node:test');
const { inheritedOf, isSameMethod, namesIn, structure, valueOf } = require('../src/java/structure-members');
const { hoverType, typeOfLambda } = require('../src/java/structure-members-vscode');
const { fixture, startStructure } = require('./helpers/java-structure');

const words = row => `${row.kind} ${row.visibility ?? '-'}${row.isStatic ? ' static' : ''}${row.isFinal ? ' final' : ''}${row.isAbstract ? ' abstract' : ''}${row.isOld ? ' old' : ''}: ${row.text}${['anonymous', 'lambda'].includes(row.kind) ? ` (${row.type ?? '?'})` : ''}`;
const lines = (rows, depth = 0) => (rows ?? []).flatMap(row => [`${'  '.repeat(depth)}${words(row)}`, ...lines(row.unnamed, depth + 2), ...lines(row.rows, depth + 1)]);
const find = (rows, text) => { for (const row of rows ?? []) { const found = row.text === text ? row : find(row.rows, text) ?? find(row.unnamed, text); if (found) return found; } return undefined; };

test('the members of a class, those of its inner types, the classes without a name and the lambdas', () => {
  assert.deepEqual(lines(structure(fixture.files['Lamp.java'])), ['class public: Lamp', '  field public static final: WATTS: int = 40', '  field private: color: String', '  field protected: lit: boolean', '  field package: sockets: int',
    '  constructor package: Lamp(String)', '  method public: getColor(): String', '  method public: setColor(String): void', '  method public: isLit(): boolean', '  method public: pack(): void',
    '      anonymous -: $1 (Runnable)', '        field package: runs: int', '        method public: run(): void', '      lambda -: lambda$pack$0 (Supplier<String>)', '      lambda -: lambda$pack$1 (?)',
    '  method public: price(): int', '  method private static: count(List<Lamp>): int', '  method package: sort(List<Lamp>): void', '      lambda -: lambda$sort$2 (?)',
    '  class package static: Bulb', '    field private: glow: int', '    method package: shine(): void', '  enum package static: Kind', '    constant public static final: DESK', '    constant public static final: FLOOR',
    '  interface package static: Switch', '    method public abstract: press(): void']);
});

test('records, enums with bodies, blocks, generic methods and annotations', () => {
  const text = `package shop;
/** @deprecated old */
public record Point<T extends Comparable<T>, U>(int x, @Deprecated List<String> names) {
  static { }
  { }
  private static final Map<String, List<Integer>> ALL = new HashMap<>(20), OTHER = Map.of("a(b", List.of(1, 2));
  static final int[] NUMBERS = { 1, 2, 3 };
  Runnable twice = () -> { Runnable inner = () -> { }; };
  Object any = (Runnable) () -> { };
  <K, V extends K> Map<K, V> map(Function<? super K, ? extends V> by, K... all) { return null; }
  Function<Integer, String> namer() { return number -> { return "" + number; }; }
  enum Kind { A { void run() { } }, B(1); Kind(int... n) { } }
  @interface Mark { String value() default "a"; }
}
class Second { }
`;
  assert.deepEqual(lines(structure(text)), ['record public old: Point', '  field private final: x: int', '  field private final: names: List<String>', '  initializer package static: static class initializer', '  initializer package: class initializer',
    '  field private static final: ALL: Map<String, List<Integer>> = new HashMap<>(...)', '  field private static final: OTHER: Map<String, List<Integer>> = Map.of(...)', '  field package static final: NUMBERS: int[] = {...}',
    '  field package: twice: Runnable = () -> {...}', '      lambda -: lambda$new$0 (Runnable)', '          lambda -: lambda$new$1 (Runnable)', '  field package: any: Object = (Runnable) () -> {}', '      lambda -: lambda$new$2 (Runnable)',
    '  method package: map(Function<? super K, ? extends V>, K...): Map<K, V>', '  method package: namer(): Function<Integer, String>', '      lambda -: lambda$namer$3 (Function<Integer, String>)',
    '  enum package static: Kind', '    constant public static final: A', '        anonymous -: $1 (Kind)', '          method package: run(): void', '    constant public static final: B', '    constructor package: Kind(int...)',
    '  annotation package static: Mark', '    method public abstract: value(): String', 'class package: Second']);
  assert.deepEqual(namesIn('<K extends Map<A, B>, V>'), ['K', 'V']); assert.equal(valueOf('"(" + f("a)", 1) + \'(\''), '"(" + f(...) + \'(\''); assert.equal(valueOf('x'.repeat(200)).length, 83);
  // A text that is still being typed.
  assert.deepEqual(lines(structure('class A { int a; void b( }')).slice(0, 2), ['class package: A', '  field package: a: int']); assert.deepEqual(structure(''), []);
});

test('what a class has from above: the nearest class of a method, type variables, and nothing twice', () => {
  const above = (text, more = {}) => { const [row] = structure(text); return { name: row.name, kind: row.kind, isNear: true, generics: row.generics, rows: row.rows, uri: `${row.name}.java`, ...more }; };
  const [own] = structure('class Box extends Base implements Comparable<Box> { int size; public int compareTo(Box other) { return 0; } static void make() { } public void pack(java.util.List<String> all) { } }');
  const base = above('abstract class Base extends Root { protected int size, weight; private int own; void near() { } public void pack(List<Integer> all) { } static void make() { } Base() { } }');
  const root = above('public class Root { public void pack(List all) { } protected void seal() { } void far() { } }', { isNear: false }), compares = above('public interface Comparable<T> { int compareTo(T other); int MOST = 3; static void not() { } default void yes() { } }', { isNear: false });
  const { over, inherited } = inheritedOf(own.rows, [base, compares, root]);
  assert.deepEqual([...over].map(([row, { name, isInterface }]) => `${row.name} ${name} ${isInterface}`), ['pack Base false', 'compareTo Comparable true']);
  assert.deepEqual(inherited.map(row => `${row.text} ${row.of} ${row.isInherited}`), ['weight: int Base true', 'near(): void Base true', 'seal(): void Root true', 'MOST: int = 3 Comparable true', 'yes(): void Comparable true']);
  assert.equal(isSameMethod({ name: 'a', parameters: ['String[]'] }, { name: 'a', parameters: ['T...'] }, ['T']), true); assert.equal(isSameMethod({ name: 'a', parameters: ['int'] }, { name: 'a', parameters: ['long'] }), false);
});

test('the type of a lambda from what the engine says of it', () => {
  const hover = value => hoverType({ contents: [{ language: 'java', value }, 'Source: *[Java](jdt://contents/java.base/java.util.function/Function.class?=a%28b#12)*'] });
  const known = hover('Map<String, Integer> java.util.function.Function.apply(List<A, B> arg0)'); assert.deepEqual(known, { type: 'Map<String, Integer>', path: 'java.util.function.Function', name: 'Function', method: 'apply', parameters: ['List<A, B>'], uri: 'jdt://contents/java.base/java.util.function/Function.class?=a%28b' });
  const [row] = structure(fixture.library['jdt://contents/java.base/java.util.function/Function.class']); assert.equal(typeOfLambda(known, row), 'Function<List<A, B>, Map<String, Integer>>'); assert.equal(typeOfLambda(known, undefined), 'Function');
  assert.equal(hover('Lamp lamp - shop.Lamp.sort(...).() -> {...} Function.apply(Lamp)'), undefined); assert.equal(hoverType(null), undefined);
});

test('the engine adds the classes above, the members that come from them and the types of the lambdas', async t => {
  const { service, asked, documents, java } = startStructure(t), uri = 'file:///shop/Lamp.java', quick = await service.model(uri, { quick: true });
  assert.equal(quick.isWhole, false); assert.deepEqual(asked, [], 'the text alone is enough for the first rows'); assert.equal(find(quick.rows, 'pack(): void').over, undefined);
  const { rows, isWhole, version } = await service.model(uri, { inherited: true, lambdas: true }), [lamp] = rows; assert.equal(isWhole, true); assert.equal(version, 1);
  assert.deepEqual(['pack(): void', 'price(): int', 'isLit(): boolean', 'run(): void'].map(text => find(rows, text).over?.name), ['Base', 'Priced', undefined, 'Runnable']);
  const from = name => lamp.inherited.filter(row => row.of === name).map(row => row.text);
  assert.deepEqual(from('Base'), ['weight: int', 'seal(): void', 'label(): void']); assert.deepEqual(from('Priced'), ['LIMIT: int = 100', 'twice(): int']); assert.deepEqual([...new Set(lamp.inherited.map(row => row.of))], ['Base', 'Object', 'Priced']);
  assert.equal(from('Object').length, 11); assert.deepEqual(find(rows, '$1').inherited.map(row => row.of).filter(name => name !== 'Object'), []); assert.deepEqual(find(rows, 'Kind').inherited.filter(row => row.of === 'Enum').map(row => row.text), ['name(): String', 'ordinal(): int', 'toString(): String']);
  assert.equal(find(rows, 'Kind').inherited.filter(row => row.name === 'toString').length, 1, 'Object.toString is hidden by that of Enum'); assert.deepEqual(find(rows, 'Switch').inherited, []);
  assert.deepEqual([find(rows, 'lambda$pack$0').type, find(rows, 'lambda$pack$1').type, find(rows, 'lambda$sort$2').type], ['Supplier<String>', 'Consumer<Integer>', 'Function<Lamp, String>']);
  const weight = lamp.inherited[0]; assert.deepEqual([weight.uri, weight.at], ['file:///shop/Base.java', [4, 18]]); assert.deepEqual(find(rows, 'WATTS: int = 40').at, [8, 28]);
  // Only what the window uses goes over.
  assert.equal(JSON.stringify(rows).includes('arrow'), false); assert.equal('inherited' in (await service.model(uri, {})).rows[0], false);
  documents[0].version = 2; java.state = 'starting'; assert.equal((await service.model(uri, { inherited: true })).isWhole, false);
  assert.equal(await service.model('file:///shop/Gone.java'), undefined);
});

test('an engine that fails or an edit in between', async t => {
  const failing = startStructure(t, { extended: async () => { throw Error('busy'); } }); assert.equal((await failing.service.model('file:///shop/Lamp.java')).isWhole, false);
  let typed; const slow = startStructure(t, { extended: async () => { typed(); return structuredClone(fixture.symbols); } }); typed = () => { slow.documents[0].version++; };
  assert.equal(await slow.service.model('file:///shop/Lamp.java'), undefined, 'an answer for an older text is no answer');
});

test('a member of a class above is opened in its file, one of Object in its class file', async t => {
  const { service, shown, commands } = startStructure(t); await service.open('file:///shop/Base.java', [4, 18]); await service.open('java.lang.Object', undefined, { name: 'equals(Object): boolean', focus: false });
  assert.deepEqual(shown, [['file:///shop/Base.java', 4, 18, false], ['jdt://contents/java.base/java.lang/Object.class', 2, 19, true]]);
  assert.equal(await service.popup(), false, 'nobody draws the popup outside of the desktop application'); commands.set('rocketbrain.desktop.javaFileStructure', async uri => uri === 'file:///shop/Lamp.java'); assert.equal(await service.popup(), true);
});
