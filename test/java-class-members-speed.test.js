'use strict';

// A class of thousands of lines is described in one walk (src/java/class-members.js): the words and signs of the file, the members of
// a body and the parts of the file are each looked at a few times, however many members the class has. The looks are counted and not
// the milliseconds, so a slow machine says the same as a fast one.

const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../src/java/class-members');

/** A class with rows of members of every kind. told: the label of each member and the text that belongs to it, in their order. */
function depot(rows) {
  const lines = ['package depot.wide;', '', 'import java.util.List;', '', '/** Everything a depot keeps. */', 'public abstract class Depot<T> extends Store implements Runnable {'], told = [];
  const member = (labels, ...source) => { lines.push(...source.map(line => `    ${line}`), ''); for (const label of [labels].flat()) told.push([label, source.join('\n    ')]); };
  for (let row = 0; row < rows; row++) {
    member(`crates${row}: int`, `/** How many crates stand in row ${row}. */`, `private final int crates${row} = ${row};`);
    member([`names${row}: List<String>`, `spare${row}: List<String>[]`], `protected static List<String> names${row}, spare${row}[] = null;`);
    member(`label${row}(shelf: int, words: List<String>): String`, '@Override', `public String label${row}(int shelf, List<String> words) {`, `    String text = "row " + shelf + crates${row};`, '    for (String word : words) text += word;', '    return text;', '}');
    member(`pass${row}(turn: java.util.function.Function<T, R>, crate: T): R`, '// Hands a crate over.', `<R> R pass${row}(java.util.function.Function<T, R> turn, T crate) { return turn.apply(crate); } // and back`);
    member('', `static { System.out.println(${row}); }`);
    member(`Shelf${row}`, `public static class Shelf${row} {`, `    int boards${row};`, `    int boards() { return boards${row}; }`, '}');
    member(`Mode${row}`, `enum Mode${row} { OFF, ON; int rank() { return ordinal(); } }`);
    member(`open${row}(keys: String...): void`, `abstract void open${row}(String... keys);`);
    member(`build${row}(): void`, `void build${row}() { int before = ${row}; class Crane${row} { int reach; } }`);
  }
  lines.push('}', '');
  return { text: lines.join('\n'), told };
}

/** A file as the module reads it, with every look at a token, at a member of a body and at a part of the file counted. */
function counted(text) {
  const file = M.source(text), looks = { tokens: 0, members: 0, parts: 0 }, bodies = file.parts.filter(part => part.type === 'class-body');
  const size = { tokens: file.tokens.length, members: bodies.reduce((sum, body) => sum + body.members.length, 0), parts: file.parts.length };
  const counting = (list, name) => new Proxy(list, { get(target, key, receiver) { if (typeof key === 'string' && /^\d+$/u.test(key)) looks[name]++; return Reflect.get(target, key, receiver); } });
  for (const body of bodies) body.members = counting(body.members, 'members');
  file.tokens = counting(file.tokens, 'tokens'); file.parts = counting(file.parts, 'parts');
  return { file, looks, size };
}
// One walk looks at a token about seven times and at a member or a part twice. Walks that begin anew for every member look at them
// 2,400, 460 and 180 times in the class of 600 members below, so the bounds have room on both sides.
const LOOKS = { tokens: 24, members: 8, parts: 6 };
function within(name, text, ask) {
  const { file, looks, size } = counted(text), answer = ask(file);
  for (const list of Object.keys(LOOKS)) assert.ok(looks[list] <= LOOKS[list] * size[list], `${name}: ${looks[list]} looks at ${size[list]} ${list}`);
  return { answer, looks };
}

test('every member of a long class is told with its own text', () => {
  const { text, told } = depot(40), place = (word, row) => text.indexOf(word, text.indexOf(`stand in row ${row}.`)), own = M.classAt(text, text.indexOf('\n\n    @Override') + 1);
  assert.equal(own.fullName, 'depot.wide.Depot');
  assert.deepEqual(own.members.map(item => [item.label, text.slice(item.at, item.end)]), told);
  assert.deepEqual(own.members.filter(item => ['crates25', 'names25'].includes(item.name)).map(item => [item.kind, item.type, item.value, text.slice(item.start, item.stop)]), [['field', 'int', '25', 'private final int crates25 = 25;'], ['field', 'List<String>', undefined, 'protected static List<String> names25, spare25[] = null;']]);
  // The types inside: behind the ; of the constants, and behind the statement before a class within a method.
  const shelf = M.classAt(text, place('int boards()', 30)), mode = M.classAt(text, place('rank()', 30)), crane = M.classAt(text, place('reach', 30));
  assert.deepEqual([shelf.path, shelf.visibility, shelf.members.map(item => item.label)], ['Depot.Shelf30', 'public', ['boards30: int', 'boards(): int']]);
  assert.deepEqual([mode.path, mode.members.map(item => [item.label, text.slice(item.at, item.end)])], ['Depot.Mode30', [['rank(): int', 'int rank() { return ordinal(); }']]]);
  assert.deepEqual([crane.path, text.slice(crane.at, crane.end), crane.members.map(item => item.label)], ['Depot.Crane30', 'class Crane30 { int reach; }', ['reach: int']]);
  assert.equal(M.classNamed(text, 'Depot.Shelf39').members[1].label, 'boards(): int');
});

test('the class around a place is found with a few looks at each token', () => {
  const { text } = depot(60), blank = text.indexOf('\n\n    @Override') + 1, name = text.indexOf('Depot<T>') + 'Depot'.length;
  assert.equal(text.slice(blank - 1, blank + 1), '\n\n');
  assert.equal(within('on a blank line of the body', text, file => M.classAt(text, blank, file)).answer.members.length, 600);
  assert.equal(within('behind the name of the class', text, file => M.classAt(text, name, file)).answer.name, 'Depot');
  assert.equal(within('in a type inside', text, file => M.classIn(file, text.indexOf('int boards59'))).answer.path, 'Depot.Shelf59');
  assert.equal(within('by its name', text, file => M.classNamed(text, 'Depot.Mode59', file)).answer.members.length, 1);
});

test('a class twice as long takes about twice the looks', () => {
  const looksFor = rows => { const { text } = depot(rows), { looks } = within(`${rows} rows`, text, file => M.classAt(text, text.length >> 1, file)); return looks.tokens + looks.members + looks.parts; };
  const once = looksFor(30), twice = looksFor(60);
  assert.ok(twice > once && twice < 3 * once, `${once} looks for 30 rows, ${twice} for 60`);
});

test('a file of many types beside each other is told with a few looks as well', () => {
  const bin = row => `/** Bin ${row}. */\nfinal class Bin${row} {\n    int depth${row};\n    int room(int taken) { return taken < depth${row} ? depth${row} - taken : 0; }\n}`;
  const text = Array.from({ length: 300 }, (_, row) => `${bin(row)} // of row ${row}\n`).join('\n');
  const own = within('the last type of the file', text, file => M.classAt(text, text.indexOf('depth299'), file)).answer;
  assert.deepEqual([own.name, text.slice(own.at, own.end), own.modifiers, own.members.map(item => item.label)], ['Bin299', bin(299), ['final'], ['depth299: int', 'room(taken: int): int']]);
  const named = within('a type by its name', text, file => M.classNamed(text, 'Bin150', file)).answer;
  assert.deepEqual([text.slice(...named.doc), text.slice(named.start, named.node.name[1])], ['/** Bin 150. */', 'final class Bin150']);
});

test('what the members name is read from their own tokens', () => {
  const { text } = depot(60), own = M.classAt(text, 0), label = own.members.find(item => item.name === 'label31'), build = own.members.find(item => item.name === 'build31');
  assert.deepEqual(M.namesIn(own.file, label.start, label.stop).map(item => item.name), ['Override', 'String', 'label31', 'shelf', 'List', 'String', 'words', 'String', 'text', 'shelf', 'crates31', 'String', 'word', 'words', 'text', 'word', 'text']);
  assert.deepEqual([...M.localsIn(own.file, label.start, label.stop)], ['shelf', 'words', 'text', 'word']);
  assert.deepEqual(M.localPlaces(own.file, build.start, build.stop).map(item => [item.name, text.slice(item.start, item.end)]), [['before', 'before'], ['reach', 'reach']]);
  assert.deepEqual(M.membersUsed(own, label).map(item => item.name), ['crates31']);
  // Asked for every member of the class, the questions together stay within what one walk may look at.
  within('the names of every member', text, file => { for (const item of own.members) M.namesIn(file, item.start, item.stop); });
  within('the variables of every member', text, file => { for (const item of own.members) { M.localPlaces(file, item.start, item.stop); M.localsIn(file, item.at, item.end); } });
  const loose = within('every member without its class', text, file => [...file.parts].filter(part => ['method', 'field', 'initializer'].includes(part.type)).flatMap(part => M.memberOf(file, part))).answer, last = text.indexOf('/** How many crates stand in row 59.');
  assert.deepEqual(loose.filter(item => item.at >= last && ['crates59', 'spare59', 'pass59', 'boards59', 'reach'].includes(item.name)).map(item => [item.label, text.slice(item.at, item.end)]), [['crates59: int', '/** How many crates stand in row 59. */\n    private final int crates59 = 59;'], ['spare59: List<String>[]', 'protected static List<String> names59, spare59[] = null;'],
    ['pass59(turn: java.util.function.Function<T, R>, crate: T): R', '// Hands a crate over.\n    <R> R pass59(java.util.function.Function<T, R> turn, T crate) { return turn.apply(crate); } // and back'], ['boards59: int', 'int boards59;'], ['reach: int', 'int reach;']]);
});

// Not about the looks: while a class is being typed, a line of its body may declare nothing. The reader calls it a field without a
// name, and the class is told all the same, with that line as a member that has no name.
test('a line of the body that declares nothing does not keep the class from being told', () => {
  for (const line of ['= 1;', ');', 'return 1;', 'count++;', 'slots[0] = 1;']) {
    const text = `class Shed {\n    int before;\n    ${line}\n    /** Stays. */\n    void after() { }\n}\n`, own = M.classAt(text, text.indexOf(line));
    assert.deepEqual(own.members.map(item => [item.kind, item.label, text.slice(item.at, item.end)]), [['field', 'before: int', 'int before;'], ['initializer', '', line], ['method', 'after(): void', '/** Stays. */\n    void after() { }']], line);
    assert.deepEqual(M.memberOf(own.file, own.members[1].node).map(item => [item.kind, item.name, text.slice(item.start, item.stop)]), [['initializer', '', line]], line);
    assert.deepEqual([M.classNamed(text, 'Shed').members.length, M.classIn(own.file, 0).members.length, M.membersUsed(own, own.members[1])], [3, 3, []], line);
  }
});
