'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chosenBoxes, declaredAt, offsetAt, parameterAt, pointAt, savedBoxes, typeWordAt, usageBoxes, usageHeading } = require('../src/java/usage-target');
const { OTHER, nameIn, usageKinds } = require('../src/java/usage-kind');

const source = `package shop.cart;

interface Priced {
  double price(int count, boolean rounded);
  default String label() { return ""; }
}
class Box implements Priced {
  private final double size;
  static int made, kept[];
  Box(double size) { this.size = size; }
  public double price(int count, boolean rounded) { int all = count; return all * size; }
  double getSize() { return size; }
  boolean isSize() { return true; }
  void price(java.util.Map<String, int[]> list, long... more) { }
  private static void hidden() { }
  static class Lid { enum Colour { RED { }, BLUE } }
  record Pair(int a, int b) { Pair { } }
  @interface Mark { int value() default 1; }
}
`;
const declared = (marker, shift = 0) => declaredAt(source, source.indexOf(marker) + shift);
const boxes = target => usageBoxes(target).map(box => box.label + (box.on ? ' *' : ''));

test('A name is described by what it declares', () => {
  const said = [['shop.cart', 2], ['Priced {', 1], ['price(int count, boolean rounded);', 1], ['label', 1], ['Box implements', 1], ['size;', 1], ['kept', 1], ['Box(double', 1], ['price(java', 1], ['Lid', 1], ['Colour', 1], ['RED', 1], ['Pair {', 1], ['Mark', 1], ['rounded) {'], ['all =']]
    .map(([marker, shift]) => { const { heading, title, name, detail } = declared(marker, shift) ?? {}; return [heading, title, detail ? `${name} ${detail}` : name].join(' | '); });
  assert.deepEqual(said, ['Package | shop.cart | shop.cart', 'Interface | shop.cart.Priced | Priced of shop.cart', 'Abstract method | price(int, boolean) of interface shop.cart.Priced | price(int, boolean) of shop.cart.Priced',
    'Method | label() of interface shop.cart.Priced | label() of shop.cart.Priced', 'Class | shop.cart.Box | Box of shop.cart', 'Field | size of class shop.cart.Box | size of shop.cart.Box', 'Field | kept of class shop.cart.Box | kept of shop.cart.Box',
    'Constructor | Box(double) of class shop.cart.Box | Box(double) of shop.cart.Box', 'Method | price(java.util.Map<String, int[]>, long...) of class shop.cart.Box | price(java.util.Map<String, int[]>, long...) of shop.cart.Box',
    'Class | shop.cart.Box.Lid | Lid in Box of shop.cart', 'Enum | shop.cart.Box.Lid.Colour | Colour in Lid of shop.cart', 'Enum constant | RED of enum shop.cart.Box.Lid.Colour | RED of shop.cart.Box.Lid.Colour',
    'Constructor | Pair() of record shop.cart.Box.Pair | Pair() of shop.cart.Box.Pair', 'Annotation | shop.cart.Box.Mark | Mark in Box of shop.cart', 'Parameter | rounded | rounded', 'Local variable | all | all']);
  assert.equal(declaredAt(source, source.indexOf('* size')), undefined);
  assert.equal(declaredAt('class {', 3)?.kind, 'local', 'an unfinished file still names the word');
});

test('The window offers what the kind of the declaration can have', () => {
  assert.deepEqual(boxes(declared('price(int count, boolean rounded);')), ['Usages *', 'Search for base method usages *', 'Implementing methods', 'Text occurrences', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('label')), ['Usages *', 'Search for base method usages *', 'Overriding methods', 'Text occurrences', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('hidden')), ['Usages *', 'Text occurrences', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('Box(double')), boxes(declared('hidden')));
  assert.deepEqual(boxes(declared('Box implements')), ['Usages *', 'Usages of constructors *', 'Usages of methods', 'Usages of fields', 'Derived classes', 'Text occurrences *', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('Priced {')), ['Usages *', 'Usages of methods', 'Usages of fields', 'Implementing classes', 'Derived interfaces', 'Text occurrences *', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('size;')), ['Search for accessors', 'Text occurrences', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('rounded) {')), ['Search in overriding methods', 'Skip results tab with one usage']);
  assert.deepEqual(boxes(declared('all =')), ['Skip results tab with one usage']);
  assert.deepEqual(boxes({ ...declared('Box(double'), isLibrary: true, overloads: [1] }), ['Usages *', 'Overloaded methods', 'Text occurrences', 'Skip results tab with one usage']);
  const { accessors, overloads } = { ...declared('size;'), ...declared('price(int count, boolean rounded) {') };
  assert.deepEqual(accessors.map(at => source.slice(at, at + 7)), ['getSize', 'isSize(']); assert.deepEqual(overloads, [source.indexOf('price(java')]);
});

test('What was chosen stays for the next search of such a declaration and is in the heading', () => {
  const method = declared('price(int count, boolean rounded);'), type = declared('Box implements'), made = declared('Box(double');
  const saved = savedBoxes(method, new Set(['usages', 'overriding']));
  assert.deepEqual([...chosenBoxes(method, saved)], ['usages', 'overriding']); assert.deepEqual([...chosenBoxes(type, saved)], ['usages', 'constructors', 'text']);
  const next = savedBoxes(made, new Set(['text']), saved);
  assert.deepEqual([...chosenBoxes(method, next)], ['overriding', 'text'], 'a constructor shares its boxes with the methods');
  assert.deepEqual([...chosenBoxes(declared('Priced {'), savedBoxes(type, new Set(['methods', 'derived']), next))], ['methods']);
  const said = (target, ...ids) => usageHeading(target, new Set(ids));
  assert.equal(said(method, 'usages'), 'Usages'); assert.equal(said(method, 'usages', 'base'), 'Usages or usages of base method'); assert.equal(said(method, 'usages', 'overriding'), 'Usages or implementing methods');
  assert.equal(said(method, 'overriding', 'base'), 'Implementing methods'); assert.equal(said(method, 'usages', 'base', 'overriding', 'text'), 'Usages, implementing methods, or usages of base method');
  assert.equal(said(declared('Priced {'), 'usages', 'implementing', 'derivedInterfaces'), 'Usages, implementing classes, or derived interfaces'); assert.equal(said(type, 'derived'), 'Derived classes');
  assert.equal(said(declared('size;')), 'Usages'); assert.equal(said(type), 'Usages');
});

test('Places and offsets lead to each other, and a parameter is found in another method', () => {
  const text = 'one\r\ntwo\nthree';
  for (const offset of [0, 3, 5, 8, 9, 14]) assert.equal(offsetAt(text, pointAt(text, offset)), offset);
  assert.deepEqual(pointAt(text, 11), { line: 2, character: 2 });
  assert.equal(parameterAt(source, source.indexOf('price(int count, boolean rounded) {'), 1), source.indexOf('rounded) {'));
  assert.equal(typeWordAt(source, source.indexOf('Mark')), '@interface'); assert.equal(typeWordAt(source, source.indexOf('size;')), undefined);
});

const used = `import shop.Item;
import static shop.Item.of;

/** See {@link Item}. */
@Item.Mark(Item.class)
class Uses extends Item {
  Item held = new Item();
  List<Item> many;
  Item[] row = new Item[2];
  Item back(Item one, List<? extends Item> more) throws Item {
    Item local = (Item) held;
    if (held instanceof Item) Item.count++;
    Supplier<Item> made = Item::new, given = Item::of;
    try { held.grow(); } catch (final Item wrong) { Item.count = 2; int now = Item.count + held.size; held.size += 1; --held.size; held.size >>= 1; }
    for (Item each : many) each.grow();
    Item.Inner inner = null;
    new Item() { };
    new shop.Item(1);
    for (int at = 0; at < 3; at++) local = held;
    return held;
  }
  <T extends Item> void bound(T value, Item... rest) { }
}
`;
test('Every use of a class has the kind the original gives it', () => {
  const kind = usageKinds(used), kinds = [...used.matchAll(/\bItem\b/g)].map(({ index }) => kind(index, 'type'));
  assert.deepEqual(kinds, ['Usage in import', 'Usage in import', 'Usage in comments', 'Nested class access', 'Usage in .class', 'Usage in extends/implements clause', 'Field declaration', 'New instance creation', 'Type parameter',
    'Field declaration', 'New array creation', 'Method return type', 'Method parameter declaration', 'Type parameter', 'Method throws list', 'Local variable declaration', 'Usage in cast target type', 'Usage in instanceof', 'Class static member access',
    'Type parameter', 'New instance creation', 'Class static member access', 'Catch clause parameter declaration', 'Class static member access', 'Class static member access', 'Local variable declaration', 'Nested class access',
    'New anonymous inheritor creation', 'New instance creation', 'Usage in extends/implements clause', 'Method parameter declaration']);
});

test('A variable is read or written, a constructor is named by the class it makes', () => {
  const kind = usageKinds(used), at = (marker, shift = 0) => used.indexOf(marker) + shift, variable = (marker, shift) => kind(at(marker, shift), 'field');
  assert.deepEqual([variable('count++'), variable('count = 2'), variable('count + held'), variable('size;'), variable('size += 1'), variable('--held.size', 7), variable('size >>= 1'), variable('at < 3'), variable('at++')],
    ['Value write', 'Value write', 'Value read', 'Value read', 'Value write', 'Value write', 'Value write', 'Value read', 'Value write']);
  const name = (marker, length) => { const start = at(marker), [from, to] = nameIn(used, start, start + length); return [used.slice(from, to), kind(from, 'constructor')]; };
  assert.deepEqual(name('new Item()', 10), ['Item', 'New instance creation']); assert.deepEqual(name('new shop.Item(1)', 16), ['Item', 'New instance creation']); assert.deepEqual(name('Item::new', 9), ['Item', OTHER]);
  assert.deepEqual(nameIn('super(1)', 0, 5), [0, 5]);
  assert.equal(kind(at('grow'), 'method'), OTHER); assert.equal(kind(at('grow'), 'read'), 'Value read'); assert.equal(kind(at('shop.Item;'), 'package'), 'Usage in import'); assert.equal(kind(at('of;'), 'read'), 'Usage in import'); assert.deepEqual([kind(at('Uses extends'), 'made'), kind(at('Uses extends'), 'constructor')], ['Value read', OTHER]);
});
