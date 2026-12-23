'use strict';

// What follows when a declaration gets another type (src/java/type-flow.js and type-migration.js). type-world.js knows what each name means.

const assert = require('node:assert/strict');
const test = require('node:test');
const G = require('../src/java/type-migration');
const { typeWorld } = require('./helpers/type-world');

/** Gives the declaration at a place another type. Answers the lines that change, and the lines with a conflict. */
async function migrated(sources, name, words, from, type, options) {
  const { world, flow, at } = typeWorld(sources, options), { file, offset } = at(name, words, from), found = G.typeAround(file, offset), to = await flow.typeFrom(type, file, offset); assert.ok(to, type);
  const { items } = await G.migrate(flow, world, { file, range: found.range }, to, {}), files = await G.editsOf(items, async () => new Set()), lineOf = (text, offset) => text.slice(0, offset).split('\n').length;
  const lines = files.flatMap(one => { const before = new Set(one.file.text.split('\n')); return one.after.split('\n').filter(line => !before.has(line)).map(line => line.trim()); });
  return { lines, conflicts: items.flatMap(item => item.conflicts.map(one => `${lineOf(one.file.text, one.start)} ${one.file.text.slice(one.start, one.end)}`)), keys: items.map(item => item.key) };
}
const inClass = body => ({ 'own/Box.java': `package own;\n\nimport java.util.ArrayList;\nimport java.util.List;\nimport java.util.Map;\nimport java.util.function.Function;\n\nclass Box {\n${body}\n}\n` });
/** The same with an engine that gives no place for some methods of the library. */
async function both(sources, words, from, type, lines, conflicts = []) {
  for (const isVague of [false, true]) { const made = await migrated(sources, 'own/Box.java', words, from, type, { isVague }); assert.deepEqual(made.lines, lines, `${words} to ${type}, ${isVague}`); assert.deepEqual(made.conflicts, conflicts); }
}

test('numbers follow through values, calls and returns', async () => {
  const one = inClass('int size = 1;\nint size() { return size; }\nint twice() { return size() * 2; }\nvoid put(int next) { size = next; }\nvoid run(byte small) { int copy = size(); int more = copy + small; long wide = copy; double half = size / 2; put(copy); }');
  await both(one, 'size = 1', 0, 'long', ['long size = 1;', 'long size() { return size; }', 'long twice() { return size() * 2; }', 'void put(long next) { size = next; }', 'void run(byte small) { long copy = size(); long more = copy + small; long wide = copy; double half = size / 2; put(copy); }']);
  // What only reads a wider type stays as it is.
  await both(inClass('int size = 1;\nvoid run(byte small) {\nint copy = size;\nlong wide = copy;\nint more = copy + small;\n}'), 'copy = size', 0, 'long', ['long copy = size;', 'long more = copy + small;']);
});

test('places that need a whole number are conflicts', async () => {
  await both(inClass('int at = 1;\nint[] many = new int[9];\nvoid run() {\nmany[at] = 1;\nint[] other = new int[at];\nswitch (at) { case 1 -> run(); default -> { } }\nat++;\n}'), 'at = 1', 0, 'long', ['long at = 1;'], ['12 at', '13 at', '14 at']);
  await both(inClass('boolean isOn = true;\nvoid run() {\nif (isOn) run();\nboolean off = !isOn;\n}'), 'isOn = true', 0, 'String', ['String isOn = true;'], ['9 true', '11 isOn', '12 isOn']);
});

test('lists carry the type of what is put into them', async () => {
  await both(inClass('int count = 1;\nList<Integer> all = new ArrayList<>();\nvoid run() {\nall.add(count);\nfor (int each : all) { int same = each; }\nInteger first = all.get(0);\n}'), 'count = 1', 0, 'String', ['String count = 1;', 'List<String> all = new ArrayList<>();', 'for (String each : all) { String same = each; }', 'String first = all.get(0);'], ['9 1']);
  await both(inClass('Map<String, Integer> known;\nvoid run(String name) {\nInteger found = known.get(name);\nknown.put(name, 2);\n}'), 'known;', 0, 'java.util.Map<java.lang.String, java.lang.Long>', ['Map<String, Long> known;', 'Long found = known.get(name);'], ['12 2']);
});

test('a wider class type goes on only where it is handed over, and misses its own methods', async () => {
  await both(inClass('ArrayList<String> names = new ArrayList<>();\nArrayList<String> names() { return names; }\nvoid run() {\nnames.add("a");\nnames.ensureCapacity(2);\nObject any = names;\n}'), 'names = new', 0, 'java.util.List<java.lang.String>', ['List<String> names = new ArrayList<>();', 'List<String> names() { return names; }'], ['13 names']);
});

test('lambdas and method references follow the functional type', async () => {
  const one = inClass('Function<String, Integer> rule = text -> text.length();\nInteger run(String text) { return rule.apply(text); }');
  await both(one, 'rule = text', 0, 'java.util.function.Function<java.lang.String, java.lang.Object>', ['Function<String, Object> rule = text -> text.length();', 'Object run(String text) { return rule.apply(text); }']);
});

test('overriding methods change together and those of the library stay', async () => {
  const sources = { 'own/Base.java': 'package own;\n\ninterface Base {\n    int size();\n}\n', 'own/Box.java': 'package own;\n\nclass Box implements Base {\n    public int size() { return 1; }\n\n    public String toString() { return ""; }\n\n    int use(Base base) { return base.size(); }\n}\n' };
  await both(sources, 'size()', 0, 'long', ['public long size() { return 1; }', 'long use(Base base) { return base.size(); }', 'long size();']);
  const { conflicts } = await migrated(sources, 'own/Box.java', 'toString()', 0, 'java.lang.Object'); assert.equal(conflicts.length, 1);
});

test('new types are imported, unless their short name already means another class', async () => {
  const made = await migrated(inClass('List<String> all = new ArrayList<>();'), 'own/Box.java', 'all = new', 0, 'java.util.Collection<java.lang.String>'); assert.deepEqual(made.lines, ['import java.util.Collection;', 'Collection<String> all = new ArrayList<>();']);
  const other = await migrated({ ...inClass('List<String> all = new ArrayList<>();'), 'own/Collection.java': 'package own;\n\nclass Collection {\n}\n' }, 'own/Box.java', 'all = new', 0, 'java.util.Collection<java.lang.String>');
  assert.ok(other.lines.some(line => line.startsWith('java.util.Collection<String> all') || line === 'import java.util.Collection;'), other.lines.join());
});

test('an import takes no name over that the code of a file has from elsewhere', async () => {
  const wanted = 'java.util.Map<java.util.Set<java.lang.String>, java.util.Optional<java.lang.String>>', parts = { 'parts/Set.java': 'package parts;\n\npublic class Set {\n}\n' }, util = name => `import java.util.${name};`;
  const till = (lines, imports = '') => ({ 'till/Till.java': `package till;\n\n${imports}class Till {\n${lines}    Object held;\n}\n` }), moved = async (sources, words = 'held', type = wanted) => (await migrated(sources, 'till/Till.java', words, 0, type)).lines;
  assert.deepEqual(await moved(till('')), [util('Map'), util('Optional'), util('Set'), 'Map<Set<String>, Optional<String>> held;']);
  // The Set of parts.* stays what the lines around mean by it, whether they make one or only declare it.
  for (const lines of ['    Set spare = new Set();\n', '    Set spare;\n']) assert.deepEqual(await moved({ ...parts, ...till(lines, 'import parts.*;\n\n') }), [util('Map'), util('Optional'), 'Map<java.util.Set<String>, Optional<String>> held;'], lines);
  // So does the Optional of the package that lies in another folder of sources, where the files beside this one don't show it.
  assert.deepEqual(await moved({ 'made/till/Optional.java': 'package till;\n\npublic class Optional {\n}\n', ...till('    Optional seal = new Optional();\n') }), [util('Map'), util('Set'), 'Map<Set<String>, java.util.Optional<String>> held;']);
  // The same name from java.util.* is the wanted class already, and a name behind a dot is no name of the file.
  assert.deepEqual(await moved(till('    Set<String> seen;\n', 'import java.util.*;\n\n')), ['Map<Set<String>, Optional<String>> held;']);
  assert.deepEqual(await moved(till('    java.util.Set<String> seen;\n    int count = this.Optional;\n')), [util('Map'), util('Optional'), util('Set'), 'Map<Set<String>, Optional<String>> held;']);
  // The type that goes says the name as well: what is written in its place may still mean the other class by it.
  const both = { ...parts, 'till/Till.java': 'package till;\n\nimport java.util.Map;\nimport parts.*;\n\nclass Till {\n    Map<Set, Set> held;\n}\n' }; assert.deepEqual(await moved(both, 'held', 'java.util.Map<java.util.Set<java.lang.String>, parts.Set>'), ['Map<java.util.Set<String>, Set> held;']);
  assert.deepEqual(await moved({ ...parts, 'till/Till.java': 'package till;\n\nimport parts.*;\n\nclass Till {\n    Set held;\n}\n' }, 'held', 'java.util.Set<java.lang.String>'), ['java.util.Set<String> held;']);
});

test('what can\'t be read as a type answers nothing', async () => {
  const { flow, at } = typeWorld(inClass('int count;')), { file, offset } = at('own/Box.java', 'count', 0);
  for (const text of ['', 'Strin', 'List<', 'java.util.List<Strin>', 'int x', '1']) assert.equal(await flow.typeFrom(text, file, offset), undefined, text);
  for (const text of ['int', 'int[]', 'String', 'List<String>', 'java.util.Map<java.lang.String, int[]>', 'List<? extends Number>']) assert.ok(await flow.typeFrom(text, file, offset), text);
});
