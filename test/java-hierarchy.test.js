'use strict';

// The rows of the Hierarchy window: what is read from the text (src/java/hierarchy.js), and the trees that are made of the answers of the
// Java engine (src/java/hierarchy-vscode.js). The engine is played by hand here.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const read = require('../src/java/hierarchy');
const { createHierarchy } = require('../src/java/hierarchy-vscode');
const { definitionPoint } = require('../src/java/navigation-symbols');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const CALLS = `package shop;

import java.util.function.IntSupplier;

public class Till implements Comparable<Till> {
    static int total = ring(1);
    static {
        ring(2);
    }
    IntSupplier later = () -> ring(3);
    Runnable inner = new Runnable() {
        int own = ring(4);
        public void run() { ring(5); ring(6); }
    };

    static int ring(int value) {
        return value > 9 ? value : ring(value * 2);
    }
    static <T extends Number> T kept(T one, int... more) {
        ring(8);
        new Till().compareTo(null);
        return one;
    }
    public int compareTo(Till other) {
        kept(1, 2, 3);
        return ring(9);
    }
    enum Level {
        LOW(ring(10)), HIGH(2);
        Level(int size) { ring(size); }
    }
}
`;
const TYPES = `package shop;

interface Sized {
    int size();
    default int twice() { return size() + size(); }
}
record Box(int size) implements Sized {
}
abstract class Half implements Sized {
}
class Whole extends Half {
    public int size() { return twice(); }
}
class Lost extends Half {
}
class Other {
}
`;
const text = row => `${row.name}${row.container ? ` (${row.container})` : ''}`;

test('the member a place belongs to, and the names around it', () => {
  const source = read.javaSource(CALLS), at = (mark, more = 0) => read.memberAround(source, CALLS.indexOf(mark) + more), shown = (...place) => { const found = at(...place); return `${found.kind} ${text(found.row)}`; };
  assert.equal(source.package, 'shop');
  assert.deepEqual(['ring(1)', 'ring(2)', 'ring(3)', 'ring(4)', 'ring(5)', 'ring(8)', 'ring(9)', 'ring(10)', 'ring(size)'].map(mark => shown(mark)), [
    'field total (shop.Till)', 'type Till (shop)', 'field later (shop.Till)', 'field own (shop.Till.inner)', 'method run() (shop.Till.inner)', 'method kept(T, int...) (shop.Till)',
    'method compareTo(Till) (shop.Till)', 'constant LOW (shop.Till.Level)', 'constructor Level(int) (shop.Till.Level)']);
  // A constant that makes itself belongs to the enum.
  assert.equal(shown('LOW('), 'type Level (shop.Till)');
  assert.deepEqual([at('ring(8)').inherits, at('ring(5)').inherits, at('ring(9)').inherits], [false, true, true]);
});

test('a name stands for its member; a class stands for its constructor', () => {
  const source = read.javaSource(CALLS), types = read.javaSource(TYPES), named = (own, mark, more, count) => { const found = read.memberNamed(own, own.text.indexOf(mark) + more, count); return found && `${found.kind} ${text(found.row)}`; };
  assert.equal(named(source, 'int ring', 4), 'method ring(int) (shop.Till)');
  assert.equal(named(source, 'class Till', 6), 'constructor Till() (shop.Till)');
  assert.equal(named(source, 'enum Level', 5), undefined); assert.equal(named(source, 'enum Level', 5, 1), 'constructor Level(int) (shop.Till.Level)');
  assert.equal(named(source, 'other)', 0), undefined);
  assert.equal(named(types, 'record Box', 7), 'constructor Box(int) (shop.Box)'); assert.equal(named(types, 'Box(int size', 8), 'field size (shop.Box)');
  assert.equal(named(types, 'interface Sized', 10), undefined);
});

test('what a body calls, in the order it is carried out', () => {
  const source = read.javaSource(CALLS), kept = read.memberNamed(source, CALLS.indexOf('T kept') + 2), names = read.callsIn(source, kept.node).map(call => [/^\w+/u.exec(CALLS.slice(call.at))[0], call.count]);
  assert.deepEqual(names, [['ring', 1], ['Till', 0], ['compareTo', 1]]);
  const own = read.javaSource('class A { void a(java.util.List<String> list) { list.forEach(this::one); list.stream().map(String::trim).toList(); new java.util.ArrayList<String>(list); } void one(String x) {} }');
  assert.deepEqual(read.callsIn(own, read.memberNamed(own, own.text.indexOf('a(java')).node).map(call => `${/^\w+/u.exec(own.text.slice(call.at))[0]}${call.ask ? '+' : ''}`), ['one+', 'forEach', 'stream', 'trim+', 'map', 'toList', 'ArrayList']);
  // The engine takes a place right after "::" for the interface.
  const line = 'list.forEach(this::one); a :: b', point = character => definitionPoint(line, { line: 3, character }).character; assert.deepEqual([13, 19, 20, 22, 30].map(point), [13, 20, 20, 22, 31]);
});

test('how a type stands to a method', () => {
  const source = read.javaSource(TYPES), type = name => source.parts.find(node => node.type === 'type' && TYPES.slice(...node.name) === name), size = read.memberNamed(source, TYPES.indexOf('size()'));
  assert.deepEqual(['Sized', 'Box', 'Half', 'Whole', 'Lost'].map(name => read.declares(source, type(name), size)), ['abstract', 'body', undefined, 'body', undefined]);
  assert.deepEqual(['Sized', 'Box', 'Half', 'Whole', 'Lost'].map(name => read.mustDeclare(source, type(name))), [false, true, false, true, true]);
  assert.deepEqual(['Sized', 'Box', 'Half', 'Whole'].map(name => read.typeRow(source, type(name)).kind), ['interface', 'record', 'abstract', 'class']);
  // A number is not an object: take(int) is another method than take(String).
  const other = read.javaSource('class A { void take(int a) {} } class B { void take(String a) {} } class C<T> { void take(T a) {} }'), take = read.memberNamed(other, other.text.indexOf('take(String')), of = name => other.parts.find(node => node.type === 'type' && other.text.slice(...node.name) === name);
  assert.deepEqual(['A', 'B', 'C'].map(name => read.declares(other, of(name), take)), [undefined, 'body', 'body']);
});

test('rows for the classes of a library come from the words of the engine', () => {
  assert.deepEqual(read.libraryType({ name: 'Map$Entry<K,V>', detail: 'java.util' }), { kind: 'class', name: 'Entry', container: 'java.util.Map' });
  assert.deepEqual(read.libraryType({ name: 'new Runnable() {...}', detail: 'java.awt' }), { kind: 'anonymous', name: 'Anonymous class', container: 'java.awt' });
  assert.deepEqual(read.libraryMember({ name: 'sort(T[], Comparator<? super T>) : void', detail: 'java.util.Arrays' }), { kind: 'method', name: 'sort(T[], Comparator<? super T>)', container: 'java.util.Arrays' });
  assert.deepEqual(read.libraryMember({ name: 'first : int', detail: 'java.util.Map$Entry' }), { kind: 'field', name: 'first', container: 'java.util.Map.Entry' });
});

/** A project of two files, and an engine that knows who extends, calls and overrides whom. */
async function rig(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-hierarchy-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'src', 'main', 'java', 'shop'); await fs.mkdir(folder, { recursive: true }); await fs.writeFile(path.join(root, 'pom.xml'), '<project/>');
  const files = { Till: CALLS, Sized: TYPES }, Uri = { parse(value) { const url = new URL(value); return { scheme: url.protocol.slice(0, -1), authority: url.host, path: url.pathname, query: '', fragment: '', fsPath: url.protocol === 'file:' ? fileURLToPath(url) : url.pathname, toString: () => value }; }, file: file => Uri.parse(pathToFileURL(file).href) };
  const uris = {}; for (const [name, content] of Object.entries(files)) { const file = path.join(folder, `${name}.java`); await fs.writeFile(file, content); uris[name] = Uri.file(file); }
  const fileOf = uri => Object.keys(uris).find(name => uris[name].toString() === uri.toString()), place = (file, mark, more = 0, length = 1) => { const start = files[file].indexOf(mark) + more; assert.ok(start >= more, mark); return { start: pointAt(files[file], start), end: pointAt(files[file], start + length) }; };
  const shown = [], opened = [], asked = [], answers = [], commands = new Map();
  const vscode = {
    Uri, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, ViewColumn: { Beside: -2 }, CancellationTokenSource: class { constructor() { const stops = []; this.token = { isCancellationRequested: false, onCancellationRequested: run => { stops.push(run); return { dispose() {} }; } }; this.cancel = () => { this.token.isCancellationRequested = true; for (const stop of stops) stop(); }; } dispose() {} },
    workspace: { textDocuments: [], workspaceFolders: [{ uri: Uri.file(root) }], getWorkspaceFolder: uri => uri.scheme === 'file' && uri.fsPath.toLowerCase().startsWith(root.toLowerCase()) ? { uri: Uri.file(root) } : undefined,
      openTextDocument: async uri => ({ uri, languageId: 'java', getText: () => files[fileOf(uri)] ?? 'package java.lang;\npublic class Object {}\n', validatePosition: point => point }) },
    window: { registerTreeDataProvider: () => ({ dispose() {} }), showWarningMessage: async (...args) => { asked.push(args); return answers.shift(); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, value) => { shown.push(value); return value; } }, env: {}
  };
  const LIB = 'jdt://contents/java.base/java.lang/Object.class', type = (file, mark, more, name, kind = 5) => ({ name, kind, detail: 'shop', uri: uris[file].toString(), range: place(file, mark), selectionRange: place(file, mark, more) });
  const types = { Object: { name: 'Object', kind: 5, detail: 'java.lang', uri: LIB, range: { start: { line: 1, character: 0 }, end: { line: 1, character: 9 } }, selectionRange: { start: { line: 1, character: 13 }, end: { line: 1, character: 19 } } },
    Sized: type('Sized', 'interface Sized', 10, 'Sized', 11), Box: type('Sized', 'record Box', 7, 'Box'), Half: type('Sized', 'abstract class Half', 15, 'Half'), Whole: type('Sized', 'class Whole', 6, 'Whole'), Lost: type('Sized', 'class Lost', 6, 'Lost'), Other: type('Sized', 'class Other', 6, 'Other') };
  const supers = { Box: ['Sized', 'Object'], Half: ['Sized', 'Object'], Whole: ['Half'], Lost: ['Half'], Other: ['Object'] };
  const same = (a, b) => a.line === b.line && a.character === b.character;
  const call = (file, mark, name, ranges) => ({ from: { name, kind: 6, detail: 'shop', uri: uris[file].toString(), range: place(file, mark), selectionRange: place(file, mark) }, fromRanges: ranges.map(value => place(file, value, 0, value.length)) });
  const incoming = { 'int ring': () => [call('Till', 'int total', 'total', ['ring(1)']), call('Till', 'static {', '{...}', ['ring(2)']), call('Till', 'public void run', 'run()', ['ring(5)', 'ring(6)']), call('Till', 'static int ring', 'ring(int)', ['ring(value * 2)']), call('Till', 'T kept', 'kept(T, int...)', ['ring(8)']),
    { from: { name: 'binarySort(Object[], int) : void', kind: 6, detail: 'java.util.Arrays', uri: LIB, range: types.Object.range, selectionRange: types.Object.range }, fromRanges: [types.Object.range] }],
  'T kept': () => [call('Till', 'public int compareTo', 'compareTo(Till)', ['kept(1, 2, 3)'])], 'int size()': () => [call('Sized', 'default int twice', 'twice()', ['size() + '])], 'public int size': () => [] };
  const java = {
    async hierarchy(method, params) {
      if (method === 'textDocument/prepareTypeHierarchy') return Object.values(types).filter(item => item.uri === params.textDocument.uri && same(item.selectionRange.start, params.position));
      const name = Object.keys(types).find(key => types[key].uri === params.item?.uri && same(types[key].selectionRange.start, params.item.selectionRange.start));
      if (method === 'typeHierarchy/supertypes') return (supers[name] ?? []).map(key => types[key]);
      if (method === 'typeHierarchy/subtypes') return Object.keys(supers).filter(key => supers[key].includes(name)).map(key => types[key]);
      if (method === 'textDocument/prepareCallHierarchy') return [{ at: { file: fileOf(params.textDocument.uri), position: params.position } }];
      const { file, position } = params.item.at ?? {}; if (!file) return [];
      const offset = offsetAt(files[file], position), mark = Object.keys(incoming).find(key => { const start = files[file].indexOf(key); return start >= 0 && start + key.search(/\w+(?:\(\))?$/u) === offset; });
      return mark ? incoming[mark]() : [];
    },
    async navigationLocations(kind, params) {
      const file = fileOf(params.textDocument.uri), word = /^\w+/u.exec(files[file].slice(offsetAt(files[file], params.position)))?.[0], at = (own, mark, more) => [{ uri: uris[own].toString(), range: place(own, mark, more, word.length) }];
      if (kind === 'implementation') return file === 'Sized' && word === 'size' ? at('Sized', 'public int size', 11) : [];
      if (kind === 'super') return file === 'Sized' && word === 'size' && offsetAt(TYPES, params.position) > TYPES.indexOf('class Whole') ? at('Sized', 'int size()', 4) : [];
      return { ring: () => at('Till', 'int ring', 4), Till: () => at('Till', 'class Till', 6), compareTo: () => at('Till', 'int compareTo', 4), kept: () => at('Till', 'T kept', 2), twice: () => at('Sized', 'int twice', 4) }[word]?.() ?? [];
    }
  };
  // What the caret stands on, as src/java/usage-vscode.js says it.
  const describe = async (document, point) => { const content = document.getText(), offset = offsetAt(content, point), start = offset - /\w*$/u.exec(content.slice(0, offset))[0].length, word = /^\w*/u.exec(content.slice(start))[0], found = Object.keys(types).find(name => name === word);
    if (found && found !== 'Object') return { uri: Uri.parse(types[found].uri), point: types[found].selectionRange.start, target: { kind: found === 'Sized' ? 'interface' : 'class' } };
    const member = read.memberNamed(read.javaSource(content), start); return member ? { uri: document.uri, point: pointAt(content, member.at), target: { kind: member.kind } } : undefined; };
  const hierarchy = createHierarchy(vscode, java, { describe, openSource: async (...args) => { opened.push(args); } }); t.after(() => hierarchy.dispose());
  const start = async (kind, file, mark, more = 0) => { const count = shown.length; await hierarchy.start(kind, uris[file], place(file, mark, more).start); return shown.length > count ? shown.at(-1) : undefined; };
  const line = (row, level = 0) => [`${'  '.repeat(level)}${row.isBase ? '*' : ''}${row.mark ? `[${row.mark}]` : ''}${row.note ?? text(row)}${row.usages > 1 ? ` x${row.usages}` : ''}${row.more ? ' >' : ''}`, ...(row.rows ?? []).flatMap(item => line(item, level + 1))];
  return { root, hierarchy, start, line, shown, opened, asked, answers, commands, uris, tree: async (begun, view = begun.view, scope = 'all') => line(await hierarchy.tree({ id: begun.id, view, scope })) };
}

test('the types around a type', async t => {
  const r = await rig(t), half = await r.start('type', 'Sized', 'class Half', 7);
  assert.deepEqual([half.kind, half.name, half.view], ['type', 'Half', 'class']);
  assert.deepEqual(await r.tree(half), ['Object (java.lang)', '  *Half (shop)', '    Whole (shop) >', '    Lost (shop) >']);
  // The class stands before the interfaces, whatever the engine says first.
  assert.deepEqual(await r.tree(half, 'supertypes'), ['*Half (shop)', '  Object (java.lang) >', '  Sized (shop) >']);
  assert.deepEqual(await r.tree(half, 'subtypes'), ['*Half (shop)', '  Whole (shop) >', '  Lost (shop) >']);
  const sized = await r.start('type', 'Sized', 'interface Sized', 12); assert.equal(sized.view, 'subtypes');
  // At a place without a name it is the type around.
  assert.equal((await r.start('type', 'Sized', 'return twice', 0)).name, 'Whole');
  // Every class stands below Object: one line says so.
  const tree = await r.hierarchy.tree({ id: half.id, view: 'supertypes', scope: 'all' }), top = await r.hierarchy.rows({ id: half.id, view: 'class', scope: 'all', key: tree.rows[0].key });
  assert.deepEqual(top.map(row => row.note), ['Every class extends java.lang.Object']);
  // A scope leaves out what stands elsewhere.
  assert.deepEqual(await r.tree(half, 'subtypes', 'tests'), ['*Half (shop)']); assert.equal((await r.tree(half, 'subtypes', 'production')).length, 3); assert.equal((await r.tree(half, 'subtypes', 'module')).length, 3); assert.deepEqual(await r.tree(half, 'subtypes', 'class'), ['*Half (shop)']);
});

test('who calls a method, and what it calls', async t => {
  const r = await rig(t), ring = await r.start('call', 'Till', 'int ring', 5);
  assert.deepEqual([ring.kind, ring.name, ring.view], ['call', 'ring', 'callers']);
  // The project first, in the order of the file; a recursion ends; the JDK keeps its arrow until it is opened.
  assert.deepEqual(await r.tree(ring), ['*ring(int) (shop.Till)', '  Till (shop) >', '  total (shop.Till) >', '  run() (shop.Till.inner) x2 >', '  ring(int) (shop.Till)', '  kept(T, int...) (shop.Till) >', '  binarySort(Object[], int) (java.util.Arrays) >']);
  const tree = await r.hierarchy.tree({ id: ring.id, view: 'callers', scope: 'production' }); assert.equal(tree.rows.length, 5);
  const [kept] = tree.rows.filter(row => row.name.startsWith('kept')); assert.deepEqual((await r.hierarchy.rows({ id: ring.id, view: 'callers', scope: 'all', key: kept.key })).map(text), ['compareTo(Till) (shop.Till)']);
  // A row opens at the call, and the row of the method itself at its name.
  await r.hierarchy.open({ id: ring.id, key: kept.key, callers: true }); await r.hierarchy.open({ id: ring.id, key: kept.key, focus: false, beside: true });
  assert.deepEqual(r.opened.map(([place, how]) => [place.range.start, how]), [[pointAt(CALLS, CALLS.indexOf('ring(8)')), { allowClassFile: true, preserveFocus: false }], [pointAt(CALLS, CALLS.indexOf('kept(T')), { allowClassFile: true, preserveFocus: true, viewColumn: -2 }]]);
  const callees = await r.start('call', 'Till', 'T kept', 3); assert.deepEqual(await r.tree(callees, 'callees'), ['*kept(T, int...) (shop.Till)', '  ring(int) (shop.Till) >', '  Till() (shop.Till) >', '  compareTo(Till) (shop.Till) >']);
  // The calls of an overriding method count as well, and it stands among what is called.
  const size = await r.start('call', 'Sized', 'int size();', 4); assert.deepEqual(await r.tree(size), ['*size() (shop.Sized)', '  twice() (shop.Sized) >']); assert.deepEqual(await r.tree(size, 'callees'), ['*size() (shop.Sized)', '  size() (shop.Whole) >']);
  // Another base.
  await r.commands.get('rocketbrain.java.hierarchy.base')({ id: size.id, key: (await r.hierarchy.tree({ id: size.id, view: 'callers', scope: 'all' })).rows[0].key }); assert.deepEqual([r.shown.at(-1).name, r.shown.at(-1).view], ['twice', 'callers']);
});

test('the types that share a method', async t => {
  const r = await rig(t), whole = await r.start('method', 'Sized', 'public int size', 12);
  assert.deepEqual([whole.kind, whole.name, whole.view], ['method', 'size', 'method']);
  assert.deepEqual(await r.tree(whole), ['Sized (shop)', '  [-]Half (shop)', '    *[+]Whole (shop)']);
  const sized = await r.start('method', 'Sized', 'int size();', 5), tree = await r.hierarchy.tree({ id: sized.id, view: 'method', scope: 'all' }); assert.deepEqual(r.line(tree), ['*Sized (shop)', '  [+]Box (shop) >', '  [-]Half (shop) >']);
  // Lost is no abstract class and has nobody above it that holds the method.
  assert.deepEqual((await r.hierarchy.rows({ id: sized.id, view: 'method', scope: 'all', key: tree.rows[1].key })).map(row => `${row.mark}${row.name}`), ['+Whole', '!Lost']);
  // A type and a static method have none.
  assert.equal(await r.start('method', 'Sized', 'class Other', 7), undefined); assert.equal(await r.start('method', 'Till', 'int ring', 5), undefined);
});

test('a closed hierarchy says so, and the text is written without losing a file', async t => {
  const r = await rig(t), half = await r.start('type', 'Sized', 'class Half', 7); r.commands.get('rocketbrain.java.hierarchy.close')(half.id);
  await assert.rejects(r.hierarchy.tree({ id: half.id, view: 'class', scope: 'all' }), /closed/u);
  const save = r.commands.get('rocketbrain.java.hierarchy.save'), file = path.join(r.root, 'out', 'types.txt'), content = () => fs.readFile(file, 'utf8');
  await save({ path: path.join('out', 'types.txt'), text: 'one' }); assert.equal(await content(), 'one'); assert.equal(r.asked.length, 0);
  await save({ path: file, text: 'two' }); assert.equal(await content(), 'one'); assert.deepEqual(r.asked[0].slice(2), ['Overwrite', 'Append']);
  r.answers.push('Append', 'Overwrite'); await save({ path: file, text: 'two' }); assert.equal(await content(), 'one\ntwo'); await save({ path: file, text: 'three' }); assert.equal(await content(), 'three');
});
