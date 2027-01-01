'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { createRenameFollowers, excerpt, isMet, nameAfter, variablesIn } = require('../src/java/rename-followers');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const all = (text, word) => [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_$])${word}(?![\\p{L}\\p{N}_$])`, 'gu'))].map(item => item.index);

test('a name follows when all words of the class stand in it beside each other', () => {
  const crate = (name, more) => nameAfter(name, 'Crate', 'Trunk', more), box = (name, more) => nameAfter(name, 'CrateBox', 'TrunkBin', more);
  assert.deepEqual(['crate', 'topCrate', 'crate1', 'crateCopy', 'CRATE', 'BIG_CRATE_HERE', 'CRATE_2', 'TallCrate', 'CrateTest', 'TestCrate'].map(name => crate(name)), ['trunk', 'topTrunk', 'trunk1', 'trunkCopy', 'TRUNK', 'BIG_TRUNK_HERE', 'TRUNK_2', 'TallTrunk', 'TrunkTest', 'TestTrunk']);
  assert.deepEqual(['crater', 'c', 'anything', 'secrate', 'SECRATE', 'CRATES_OLD'].map(name => crate(name)), Array(6).fill(undefined));
  assert.deepEqual(['crateBox', 'myCrateBox', 'crateBoxA', 'crateBoxGrid', 'CRATE_BOX', 'OLD_CRATE_BOX'].map(name => box(name)), ['trunkBin', 'myTrunkBin', 'trunkBinA', 'trunkBinGrid', 'TRUNK_BIN', 'OLD_TRUNK_BIN']);
  assert.deepEqual(['box', 'crate', 'boxCrate', 'cratebox', 'crate_box', 'crateTallBox'].map(name => box(name)), Array(6).fill(undefined));
  // Several of them end with the plural.
  assert.deepEqual([['crates', true], ['crates', false], ['allCrates', true], ['crateList', true], ['CRATES', true], ['OLD_CRATES', true]].map(([name, isMany]) => crate(name, { isMany })), ['trunks', undefined, 'allTrunks', 'trunkList', 'TRUNKS', 'OLD_TRUNKS']);
  assert.deepEqual([box('crateBoxes', { isMany: true }), box('manyCrateBoxs', { isMany: true }), box('boxes', { isMany: true }), nameAfter('entries', 'Entry', 'Category', { isMany: true }), nameAfter('categories', 'Category', 'Box', { isMany: true })], ['trunkBins', 'manyTrunkBins', undefined, 'categories', 'boxes']);
  // A class whose name begins with several capital letters.
  assert.deepEqual([nameAfter('urlLoader', 'URLLoader', 'HTTPClient'), nameAfter('myURLLoader', 'URLLoader', 'HTTPClient'), nameAfter('loader', 'Loader', 'URLLoader'), nameAfter('DB', 'DB', 'Store'), nameAfter('db', 'DB', 'Store')], ['httpClient', 'myHTTPClient', 'urlLoader', 'Store', 'store']);
});

test('variables of the type, its arrays and its collections are found with their kind', () => {
  const text = `package demo;
import java.util.*;
class Room extends Crate implements Holds<Crate> {
  Crate crate; private final @Deprecated Crate topCrate = new Crate(), second = null;
  static final demo.Crate CRATE = null;
  List<Crate> crates; java.util.Set<demo.Crate> crateSet; Map<String, Crate> crateByName; Optional<Crate> maybeCrate; List<List<Crate>> deepCrates; List<? extends Crate> wildCrates;
  Crate[][] crateGrid; TallCrate tallCrate;
  Crate getCrate() { return crate; }
  <T extends Crate> void put(Crate newCrate, T crateT, final Crate... manyCrates) throws CrateProblem {
    Crate oldCrate = crate, otherCrate; var crateVar = new Crate();
    for (Crate crate1 : crates) System.out.println((Crate) crate1);
    java.util.function.Consumer<Crate> run = (Crate crateIn) -> { Crate crateInside = crateIn; };
    if (crateVar instanceof Crate crateSeen && crateSeen != null) return;
    for (Crate a = crate, b = null; a != b; ) { }
    new Room() { Crate crateHere; };
  }
  record Pair(Crate left, Crate rightCrate) { }
}
`, found = variablesIn(text, all(text, 'Crate'), 'Crate');
  assert.deepEqual(found.map(item => [item.name, item.kind, item.owner, item.isMany]), [
    ['crate', 'field', 'Room', false], ['topCrate', 'field', 'Room', false], ['second', 'field', 'Room', false], ['CRATE', 'field', 'Room', false], ['crates', 'field', 'Room', true], ['crateSet', 'field', 'Room', true], ['crateGrid', 'field', 'Room', true],
    ['newCrate', 'parameter', '', false], ['manyCrates', 'parameter', '', true], ['oldCrate', 'local variable', '', false], ['otherCrate', 'local variable', '', false], ['crate1', 'local variable', '', false], ['crateIn', 'parameter', '', false], ['crateInside', 'local variable', '', false],
    ['crateSeen', 'local variable', '', false], ['a', 'local variable', '', false], ['b', 'local variable', '', false], ['crateHere', 'field', 'Room', false], ['left', 'field', 'Pair', false], ['rightCrate', 'field', 'Pair', false]
  ]);
  for (const item of found) assert.equal(text.slice(item.start, item.end), item.name);
  // Places that name something else, or that are gone, are nothing.
  assert.deepEqual([variablesIn(text, [0, 3, 99999], 'Crate'), variablesIn('class A { Crate', [10], 'Crate')], [[], []]);
});

test('the preview gets the lines around a name', () => {
  const text = Array.from({ length: 200 }, (_, index) => `line ${index + 1}`).join('\n'), start = text.indexOf('line 100'), part = excerpt(text, { start, end: start + 4 });
  assert.deepEqual([part.first, part.text.split('\n')[0], part.text.split('\n').at(-1), part.text.slice(part.start, part.end), part.text.split('\n').length], [60, 'line 60', 'line 140', 'line', 81]);
  assert.deepEqual(excerpt('one\ntwo', { start: 4, end: 7 }), { first: 1, text: 'one\ntwo', start: 4, end: 7 }); assert.deepEqual(excerpt('one\r\ntwo\r\n', { start: 0, end: 3 }).first, 1);
});

/** Files, an engine that renames every word of a name in them, and the answers for the windows by their titles. */
function project(files, answers = {}, { below = {}, tests = [], refuses = () => undefined, there = [], along = {} } = {}) {
  const root = path.resolve(__dirname, 'no-such-project'), uriOf = name => pathToFileURL(path.join(root, name)).toString(), asked = [], told = [], renamed = [], names = Object.keys(files), textOf = uri => files[names.find(name => uriOf(name) === uri)];
  const rangeOf = (text, start, end) => ({ start: pointAt(text, start), end: pointAt(text, end) });
  const itemOf = name => { const file = names.find(one => new RegExp(`\\b(?:class|interface)\\s+${name}\\b`, 'u').test(files[one])), text = files[file], at = /\b(?:class|interface)\s+/u.exec(text.slice(text.search(new RegExp(`\\b(?:class|interface)\\s+${name}\\b`, 'u'))))[0].length + text.search(new RegExp(`\\b(?:class|interface)\\s+${name}\\b`, 'u')); return { name, uri: uriOf(file), selectionRange: rangeOf(text, at, at + name.length) }; };
  async function request(method, params) {
    if (method === 'textDocument/prepareTypeHierarchy') return [itemOf('Crate')];
    if (method === 'typeHierarchy/subtypes') return (below[params.item.name] ?? []).map(name => name.startsWith('library:') ? { name: name.slice(8), uri: 'jdt://contents/x.class', selectionRange: rangeOf('x', 0, 0) } : itemOf(name));
    const text = textOf(params.textDocument.uri), at = offsetAt(text, params.position), old = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(text.slice(at))[0], reason = refuses(old, params.newName); renamed.push([old, params.newName]); if (reason) throw Error(reason);
    const changes = names.map(name => ({ textDocument: { uri: uriOf(name) }, edits: all(files[name], old).filter(() => old[0] !== old[0].toLowerCase() || uriOf(name) === params.textDocument.uri).map(start => ({ range: rangeOf(files[name], start, start + old.length), newText: params.newName })).concat(along[old] ? all(files[name], along[old][0]).map(start => ({ range: rangeOf(files[name], start, start + along[old][0].length), newText: along[old][1] })) : []) })).filter(item => item.edits.length);
    const own = names.find(name => path.basename(name, '.java') === old); return { documentChanges: [...changes, ...own ? [{ kind: 'rename', oldUri: uriOf(own), newUri: uriOf(path.join(path.dirname(own), `${params.newName}.java`)) }] : []] };
  }
  const followers = createRenameFollowers({ request, read: async uri => { const text = textOf(uri); if (text === undefined) throw Error(`no ${uri}`); return text; }, ask: async (shown, check) => { asked.push(shown); const answer = answers[shown.title], names = answer === 'all' ? shown.items[1].rows.map(({ id, next }) => ({ id, next })) : answer?.(shown.items[1].rows); return names && { action: 'refactor', values: { names }, state: check({ names }) }; },
    finder: { testsOf: async () => tests.map(name => { const { uri, selectionRange } = itemOf(name); return { uri, name, package: 'demo', kind: 'class', at: selectionRange.start, end: selectionRange.end }; }) }, isOwn: uri => uri.startsWith('file:'), exists: async uri => there.includes(uri.split('/').at(-1)),
    patiently: (title, work) => work(), accept: async unsure => { told.push(['unsure', unsure.length]); return true; }, tell: async (title, text) => { told.push([title, text]); return answers.goOn !== false; } });
  const text = files['demo/Crate.java'], target = { uri: uriOf('demo/Crate.java'), position: pointAt(text, text.indexOf('Crate')), old: 'Crate', next: 'Trunk', packageName: 'demo', places: names.map(name => [uriOf(name), all(files[name], 'Crate')]) };
  return { followers, target, asked, told, renamed, uriOf, root };
}
const FILES = {
  'demo/Crate.java': 'package demo;\nclass Crate {\n}\n', 'demo/TallCrate.java': 'package demo;\nclass TallCrate extends Crate {\n}\n', 'demo/Rack.java': 'package demo;\nclass Rack extends TallCrate {\n}\n', 'demo/OldCrate.java': 'package demo;\nclass OldCrate extends Rack {\n}\n',
  'demo/Room.java': 'package demo;\nclass Room {\n  Crate crate;\n  Crate other;\n  void put(Crate newCrate) { crate = newCrate; }\n}\n', 'test/CrateTest.java': 'package demo;\nclass CrateTest extends Crate {\n  Crate crate;\n}\n'
}, KINDS = ['tests', 'inheritors', 'variables'];

test('three windows ask one after the other, and nothing is chosen at first', async () => {
  const view = project(FILES, {}, { below: { Crate: ['TallCrate', 'CrateTest', 'library:CrateLike'], TallCrate: ['Rack'], Rack: ['OldCrate'] }, tests: ['CrateTest'] }), plan = await view.followers.follow(view.target, KINDS);
  assert.deepEqual([plan.rows, plan.moves, plan.edits.size, view.renamed], [[], [], 0, []]);
  assert.deepEqual(view.asked.map(({ title, ok, items: [label, table] }) => [title, ok, label.text, table.head, table.rows.map(row => [row.word, row.name, row.next])]), [
    ['Rename Tests', 'OK', 'Rename tests with the following names to:', 'Test name', [['class', 'demo.CrateTest', 'TrunkTest']]],
    ['Rename Inheritors', 'OK', 'Rename inheritors with the following names to:', 'Inheritor name', [['class', 'demo.OldCrate', 'OldTrunk'], ['class', 'demo.TallCrate', 'TallTrunk']]],
    ['Rename Variables', 'OK', 'Rename variables with the following names to:', 'Variable name', [['field', 'Room.crate', 'trunk'], ['field', 'CrateTest.crate', 'trunk'], ['parameter', 'newCrate', 'newTrunk']]]
  ]);
  const [row] = view.asked[1].items[1].rows; assert.deepEqual([row.file, row.first, row.text.slice(row.start, row.end), row.on], ['OldCrate.java', 1, 'OldCrate', undefined]);
  // A kind that is not wanted is not looked for, and one without rows has no window.
  view.asked.length = 0; await view.followers.follow(view.target, ['tests']); assert.deepEqual(view.asked.map(item => item.title), ['Rename Tests']); view.asked.length = 0; assert.equal((await view.followers.follow(view.target, [])).edits.size, 0); assert.equal(view.asked.length, 0);
});

test('the chosen names become one plan with the moves of their files', async () => {
  const view = project(FILES, { 'Rename Tests': 'all', 'Rename Inheritors': rows => rows.filter(row => row.name.endsWith('TallCrate')).map(({ id }) => ({ id, next: 'HighTrunk' })), 'Rename Variables': 'all' }, { below: { Crate: ['TallCrate', 'CrateTest'], TallCrate: ['Rack'] }, tests: ['CrateTest'] });
  const plan = await view.followers.follow(view.target, KINDS), at = name => (plan.edits.get(view.uriOf(name)) ?? []).map(({ range, newText }) => [FILES[name].split('\n')[range.start.line].slice(range.start.character, range.end.character), newText]);
  assert.deepEqual(view.renamed, [['CrateTest', 'TrunkTest'], ['TallCrate', 'HighTrunk'], ['crate', 'trunk'], ['crate', 'trunk'], ['newCrate', 'newTrunk']]);
  assert.deepEqual([at('demo/TallCrate.java'), at('demo/Rack.java'), at('test/CrateTest.java')], [[['TallCrate', 'HighTrunk']], [['TallCrate', 'HighTrunk']], [['CrateTest', 'TrunkTest'], ['crate', 'trunk']]]); assert.deepEqual(at('demo/Room.java').map(([old, next]) => `${old} ${next}`).sort(), ['crate trunk', 'crate trunk', 'newCrate newTrunk', 'newCrate newTrunk']);
  assert.deepEqual(plan.moves.map(({ oldUri, newUri }) => [oldUri, newUri].map(uri => uri.split('/').slice(-2).join('/'))), [['test/CrateTest.java', 'test/TrunkTest.java'], ['demo/TallCrate.java', 'demo/HighTrunk.java']]);
  assert.deepEqual([[...plan.declared].length, plan.rows.length, view.told], [3, 5, [['unsure', 0]]]);
});

test('a name that cannot be given stays, after a question', async () => {
  const answers = { 'Rename Inheritors': 'all', 'Rename Variables': 'all' }, more = { below: { Crate: ['TallCrate'] }, refuses: (old, next) => next === 'newTrunk' ? 'There is one already.' : undefined, there: ['TallTrunk.java'] };
  const view = project(FILES, answers, more), plan = await view.followers.follow(view.target, KINDS);
  assert.deepEqual(plan.rows.map(row => row.name), ['crate', 'crate']); assert.equal(view.told[0][0], 'Names That Stay'); assert.match(view.told[0][1], /class demo\.TallCrate: 'TallTrunk\.java' is already there\nparameter newCrate: There is one already\n/u); assert.deepEqual([plan.moves, [...plan.edits.keys()].includes(view.uriOf('demo/TallCrate.java'))], [[], false]);
  assert.equal(await project(FILES, { ...answers, goOn: false }, more).followers.follow(view.target, KINDS), undefined);
});

test('a new name that would meet the same one in a method stays out', async () => {
  const text = 'package demo;\nclass Room {\n  Crate crate, trunk;\n  Room(Crate newCrate) { this.crate = newCrate; int trunk = 1; }\n  void one(Crate oldCrate) { Crate trunk = oldCrate; }\n  int two(Crate oldCrate) { return trunk.size + oldCrate.size; }\n  void three(Crate oldCrate) { oldCrate.trunk(); other.trunk = oldCrate; trunk(Crate::trunk); }\n  void four() { use(crate); }\n}\n';
  const spot = (word, from) => text.indexOf(word, text.indexOf(from)), places = from => { const start = text.indexOf(from), end = text.indexOf('\n', start); return all(text, 'oldCrate').filter(at => at > start && at < end); };
  assert.deepEqual(['void one', 'int two', 'void three'].map(from => isMet(text, places(from), 'trunk')), [true, true, false]);
  // "this.crate" stays what it is beside a variable, a bare use does not; and what gets another name in the same go counts with the new one.
  assert.equal(isMet(text, [spot('crate', 'this.')], 'trunk'), false); assert.equal(isMet(text, [spot('crate', 'use(')], 'trunk'), false); assert.equal(isMet(text, [spot('crate', 'use(')], 'trunk', new Map([[spot('use', 'use('), 'trunk'], [spot('newCrate', 'Room('), 'trunk']])), false);
  assert.equal(isMet(text, places('void three'), 'trunk', new Map([[spot('other', 'other.'), 'trunk']])), true); assert.equal(isMet(text, places('void three'), 'trunk', new Map([[spot('oldCrate', 'void three'), 'trunk']])), false);
  const files = { ...FILES, 'demo/Room.java': 'package demo;\nclass Room {\n  Crate crate;\n  Crate topCrate, topTrunk;\n  void put(Crate newCrate) { Crate newTrunk = newCrate; }\n  void take(Crate oldCrate) { int trunk = 1; use(crate); }\n}\n' }, view = project(files, { 'Rename Variables': 'all' }), plan = await view.followers.follow(view.target, ['variables']);
  assert.deepEqual(plan.rows.map(row => row.shown), ['CrateTest.crate', 'oldCrate']); const [, message] = view.told[0];
  assert.match(message, /field Room\.crate: a method that uses it has another 'trunk'/u); assert.match(message, /parameter newCrate: a method that uses it has another 'newTrunk'/u); assert.match(message, /field Room\.topCrate: there is already a field 'topTrunk'/u);
  // Two names that become the same.
  const twin = project({ ...FILES, 'demo/Room.java': 'package demo;\nclass Room {\n  void put(Crate aCrate, Crate bCrate) { }\n  Crate cCrate, dCrate;\n}\n', 'demo/TallCrate.java': 'package demo;\nclass TallCrate extends Crate {\n}\nclass TallTrunk {\n}\n' }, { 'Rename Variables': rows => rows.map(({ id }) => ({ id, next: 'same' })), 'Rename Inheritors': 'all' }, { below: { Crate: ['TallCrate'] } }), second = await twin.followers.follow(twin.target, ['inheritors', 'variables']);
  assert.deepEqual(second.rows.map(row => row.shown), ['aCrate', 'Room.cCrate', 'CrateTest.crate']); assert.match(twin.told[0][1], /class demo\.TallCrate: there is already a class 'TallTrunk'/u);
});

test('a getter that somebody wrote keeps its name, one that Lombok makes follows its field', async () => {
  const written = 'package demo;\nclass Room {\n  Crate topCrate;\n  Crate getTopCrate() { return topCrate; }\n}\n', made = 'package demo;\n@lombok.Getter\nclass Room {\n  Crate topCrate;\n}\n', use = 'package demo;\nclass Use {\n  Object one(Room room) { return room.getTopCrate(); }\n}\n';
  for (const [room, kept] of [[written, []], [made, ['getTopCrate getTopTrunk']]]) {
    const files = { 'demo/Crate.java': FILES['demo/Crate.java'], 'demo/Room.java': room, 'demo/Use.java': use }, view = project(files, { 'Rename Variables': 'all' }, { along: { topCrate: ['getTopCrate', 'getTopTrunk'] } }), plan = await view.followers.follow(view.target, ['variables']);
    const words = [...plan.edits].flatMap(([uri, list]) => { const text = files[Object.keys(files).find(name => view.uriOf(name) === uri)]; return list.map(({ range, newText }) => `${text.slice(offsetAt(text, range.start), offsetAt(text, range.end))} ${newText}`); });
    assert.deepEqual([...new Set(words)].sort(), [...kept, 'topCrate topTrunk'].sort());
  }
});

test('the windows say what is no name in Java, and a search that fails is no reason to stop', async () => {
  let states = []; const view = project(FILES, {}, { below: { Crate: ['TallCrate'] } }), followers = createRenameFollowers({ request: async () => { throw Error('gone'); }, read: async uri => { const name = Object.keys(FILES).find(one => view.uriOf(one) === uri); return FILES[name]; }, ask: async (shown, check) => { states = [check({ names: [{ id: '0', next: '1x' }] }), check({ names: [{ id: '0', next: '' }] }), check({ names: [{ id: '0', next: 'fine' }] }), check({ names: [] })]; return undefined; }, finder: { testsOf: async () => { throw Error('gone'); } }, isOwn: () => true, exists: async () => false, patiently: (title, work) => work(), accept: async () => true, tell: async () => true });
  assert.deepEqual((await followers.follow(view.target, KINDS)).rows, []); assert.deepEqual(states.map(item => [item.block, item.error]), [[true, "'1x' can't be a name in Java."], [true, 'A name is missing.'], [undefined, undefined], [undefined, undefined]]);
  // Stopped while it looks: the class keeps its name too.
  const stopped = createRenameFollowers({ request: async () => [], read: async () => '', ask: async () => undefined, finder: { testsOf: async () => [] }, isOwn: () => true, exists: async () => false, patiently: async () => undefined, accept: async () => true, tell: async () => true }); assert.equal(await stopped.follow(view.target, KINDS), undefined);
});
