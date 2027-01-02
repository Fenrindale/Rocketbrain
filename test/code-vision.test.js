'use strict';

// What stands behind a declaration, and who wrote a line. The rules were observed in IntelliJ IDEA 2026.3 with a class of every
// kind (docs/desktop-02940-inlay-hints.md).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { KIND, declarations, inherits, authored, usagesText, inheritorsText, quietWithoutUsages, implementations, isFunctionAt, parseBlame, authorText } = require('../src/code-vision');
const { COMMANDS, registerCodeVision } = require('../src/code-vision-vscode');

const point = (line, character = 0) => ({ line, character });
// A symbol of a source by the text it starts with and the last line of its body.
function symbol(text, kind, name, from, to = from, children = [], occurrence = name) {
  const lines = text.split('\n'), line = lines.findIndex((row, index) => index >= from && row.includes(occurrence)), character = lines[line].indexOf(occurrence);
  return { name, kind, range: { start: point(from, lines[from].search(/\S/)), end: point(to, lines[to].length) }, selectionRange: { start: point(line, character), end: point(line, character + occurrence.length) }, children };
}

const SHAPES = `package demo;

/** Something with an area. */
public interface Shape {
    double area(double scale);
    default String label() {
        return "a shape";
    }
    static Shape none() { return null; }
}

class Circle implements Shape {
    final double radius = 1;
    @Override
    public double area(double scale) {
        return radius * scale;
    }
    static void main(String[] args) { }
    @Deprecated
    void old() { }
}
enum Day { MON, TUE }
record Point(int x, int y) { }
@interface Mark { String value(); }
final class Closed { private void own() { } }`;
const at = row => SHAPES.split('\n').indexOf(row);
const shapes = [
  symbol(SHAPES, KIND.interface, 'Shape', 2, at('}'), [symbol(SHAPES, KIND.method, 'area(double)', 4, 4, [], 'area'), symbol(SHAPES, KIND.method, 'label()', 5, 7, [], 'label'), symbol(SHAPES, KIND.method, 'none()', 8, 8, [], 'none')]),
  symbol(SHAPES, KIND.class, 'Circle', 11, 20, [symbol(SHAPES, KIND.field, 'radius', 12), symbol(SHAPES, KIND.method, 'area(double)', 13, 16, [], 'area'),
    symbol(SHAPES, KIND.method, 'main(String[])', 17, 17, [], 'main'), symbol(SHAPES, KIND.method, 'old()', 18, 19, [], 'old')]),
  symbol(SHAPES, KIND.enum, 'Day', 21, 21, [symbol(SHAPES, KIND.enumMember, 'MON', 21), symbol(SHAPES, KIND.enumMember, 'TUE', 21)]),
  symbol(SHAPES, KIND.class, 'Point', 22, 22, [symbol(SHAPES, KIND.field, 'x', 22, 22, [], 'x,'), symbol(SHAPES, KIND.field, 'y', 22, 22, [], 'y)')]),
  symbol(SHAPES, KIND.interface, 'Mark', 23, 23, [symbol(SHAPES, KIND.method, 'value()', 23, 23, [], 'value')]),
  symbol(SHAPES, KIND.class, 'Closed', 24, 24, [symbol(SHAPES, KIND.method, 'own()', 24, 24, [], 'own')]),
];

test('every line has at most one hint, behind the documentation and before the annotations of its declaration', () => {
  const found = declarations(shapes, SHAPES, 'java');
  assert.deepEqual(found.map(item => [item.line, item.name]), [[3, 'Shape'], [4, 'area'], [5, 'label'], [8, 'none'], [11, 'Circle'], [12, 'radius'],
    [13, 'area'], [17, 'main'], [18, 'old'], [21, 'Day'], [22, 'Point'], [23, 'Mark'], [24, 'Closed']]);
  const by = name => found.find(item => item.name === name), inherited = found.filter(item => inherits(item, 'java')).map(item => `${item.name}:${item.line}`);
  assert.deepEqual(inherited, ['Shape:3', 'area:4', 'label:5', 'Circle:11', 'area:13', 'old:18']);
  assert.deepEqual([inheritorsText(1, by('Shape')), inheritorsText(2, by('Shape')), inheritorsText(2, by('area')), inheritorsText(1, by('label')), inheritorsText(3, by('label')),
    inheritorsText(1, by('Circle')), inheritorsText(0, by('Shape'))], ['1 implementation', '2 implementations', '2 implementations', '1 override', '3 overrides', '1 inheritor', '']);
  // Fields have no author; an enum has one.
  assert.deepEqual(found.filter(item => !authored(item)).map(item => item.name), ['radius']);
  // Nothing has to use a main method, its class or what is marked as deprecated.
  assert.deepEqual(found.filter(item => quietWithoutUsages(item, SHAPES)).map(item => item.name), ['Circle', 'main', 'old']);
  assert.deepEqual([usagesText(0), usagesText(1), usagesText(17), usagesText(5, true), usagesText(0, true)], ['no usages', '1 usage', '17 usages', 'Show usages', 'no usages']);
});

test('TypeScript shows functions, classes, enums and exported values, but not local ones', () => {
  const text = 'export interface Item { name: string }\nexport const books = [1];\nconst limit = 22;\nconst twice = (n: number): number => n * 2;\nfunction total(items: number[]) {\n  const sum = 0;\n}\nclass Book {\n  pages = 10;\n  price() { }\n}';
  const found = declarations([symbol(text, KIND.interface, 'Item', 0, 0, [symbol(text, KIND.method, 'name', 0)]), symbol(text, KIND.constant, 'books', 1), symbol(text, KIND.constant, 'limit', 2), symbol(text, KIND.constant, 'twice', 3),
    symbol(text, KIND.function, 'total', 4, 6, [symbol(text, KIND.constant, 'sum', 5)]), symbol(text, KIND.class, 'Book', 7, 10, [symbol(text, KIND.field, 'pages', 8), symbol(text, KIND.method, 'price', 9)])], text, 'script');
  assert.deepEqual(found.map(item => item.name), ['Item', 'books', 'twice', 'total', 'Book', 'price']);
  assert.ok(found.every(item => !inherits(item, 'script')));
});

test('a lambda, a method reference and the declaration itself are no implementations', () => {
  const lines = ['Task a = () -> { };', 'Task b = name -> { };', 'Task c = this::run;', 'class Own implements Task { }'];
  const place = (line, character) => ({ uri: 'file:///a', range: { start: point(line, character), end: point(line, character + 1) } });
  const found = implementations([place(0, 9), place(1, 9), place(2, 9), place(3, 6), place(3, 0)], { uri: 'file:///a', position: point(3, 0) }, () => lines);
  assert.deepEqual(found.map(item => item.range.start), [point(3, 6)]);
});

test('a lambda and a method reference are told however long their head is and whatever stands in it', () => {
  for (const code of ['(a, b) -> a', 'x\n  -> x', '(int a,\n int b,\n int c)\n -> a', '(@Min(1) int a) -> a', '(@In({1, 2}) int a) -> a', '(a /* (b) */) -> a', '(a, // the first )\n b) -> a', '(@Own(") {") int a) -> a', '() -> { }', 'find()::name', 'int[]::new', 'new Box()::name',
    'Map<String, List<X>>::get', 'this::go', '"a"::concat', 'java.util.List::of']) assert.equal(isFunctionAt(code), true, code);
  for (const code of ['Tap() { public int flow(int a) { return a; } }', 'Tap(x -> 1) {', 'Order<String>() {', 'Tap implements Valve { Valve a = x -> 1; }', 'Pair(int a, int b) { }', 'go(int n) { run(x -> 1); }', 'go(int n);', 'ONE(x -> 1), TWO', 'ONE;', 'Box<T extends List<X> & Lid> extends Top<T> { }']) assert.equal(isFunctionAt(code), false, code);
  assert.deepEqual([isFunctionAt('(int a,\n int b'), isFunctionAt('a /* no end'), isFunctionAt('')], [undefined, undefined, undefined], 'the text ends before that is clear');
  assert.equal(isFunctionAt('a = (b) -> c', 4), true);
  // A head of many lines is read to its end.
  const lines = ['Mix a = (', ...Array.from({ length: 30 }, (_, index) => `    int a${index},`), '    int last) -> 0;', 'class Own implements Mix { }'], range = { start: point(0, 8), end: point(0, 9) };
  assert.deepEqual(implementations([{ uri: 'file:///a', range }, { uri: 'file:///a', range: { start: point(32, 6), end: point(32, 9) } }], { uri: 'file:///b', position: point(0, 0) }, () => lines).map(item => item.range.start.line), [32]);
});

test('the author is who wrote the most lines of a declaration', () => {
  const blame = parseBlame([`${'a'.repeat(40)} 1 1 2`, 'author Alpha Kim', 'author-mail <alpha@example.invalid>', 'author-time 100', 'committer-time 120', 'summary First files', 'filename src/A.java', '\tone',
    `${'a'.repeat(40)} 2 2`, '\ttwo', `${'b'.repeat(40)} 5 3 1`, 'author Beta Lee', 'author-time 200', 'summary Second', `previous ${'a'.repeat(40)} src/Old name.java`, 'filename src/A.java', '\tthree',
    `${'0'.repeat(40)} 4 4 1`, 'author Not Committed Yet', 'summary x', '\tfour'].join('\n'));
  assert.deepEqual([...blame.commits.keys()].map(id => id[0]), ['a', 'b']);
  assert.deepEqual(blame.lines.map(id => id.slice(0, 1)), ['a', 'a', 'b', '']);
  assert.deepEqual(blame.places, [1, 2, 5, 4]);
  assert.deepEqual(blame.commits.get('b'.repeat(40)), { id: 'b'.repeat(40), author: 'Beta Lee', time: 200, summary: 'Second', previous: { id: 'a'.repeat(40), path: 'src/Old name.java' }, filename: 'src/A.java' });
  assert.equal(blame.commits.get('a'.repeat(40)).committed, 120);
  const authors = ['Kim', 'Lee', 'Lee', '', undefined];
  assert.deepEqual([authorText(authors, 0, 2), authorText(authors, 1, 3), authorText(authors, 3, 4), authorText(authors, 9, 12)], ['Lee +1', 'Lee', 'new *', '']);
});

// ---- The answers, with a small stand-in for the extension API and a real Git repository --------------------------------------
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range {
  constructor(start, end) { this.start = start; this.end = end; }
  contains(at) { const after = (a, b) => a.line > b.line || a.line === b.line && a.character >= b.character; return after(at, this.start) && after(this.end, at); }
}
function uri(text) {
  const url = new URL(text);
  return { scheme: url.protocol.slice(0, -1), authority: url.host, query: decodeURIComponent(url.search.slice(1)), get fsPath() { return fileURLToPath(`file://${url.pathname}`); }, toString: () => url.href };
}
async function setup(t, { symbols = () => [], navigation = () => [], ready = () => true, least = () => undefined } = {}) {
  const parent = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(parent, 'rb-vision-'));
  t.after(async () => { const own = await fs.realpath(root); assert.equal(path.dirname(own), parent); assert.match(path.basename(own), /^rb-vision-/); await fs.rm(own, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); });
  const git = (args, date = '2026-01-02T03:04:05Z', name = 'Alpha Kim') => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: `${name.split(' ')[0].toLowerCase()}@example.invalid`, GIT_COMMITTER_NAME: 'Sam', GIT_COMMITTER_EMAIL: 'sam@example.invalid', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  git(['init', '-q', '-b', 'main']);
  const commands = new Map(), executed = [], documents = [], none = () => ({ dispose() {} });
  const document = (name, text, { languageId = 'java', version = 1, isDirty = false, address } = {}) => {
    const own = address ?? pathToFileURL(path.join(root, name)).href, item = { uri: uri(own), languageId, version, isDirty, isClosed: false, getText: () => item.text, text };
    documents.push(item);
    return item;
  };
  const vscode = { Uri: { parse: uri, file: file => uri(pathToFileURL(file).href), from: ({ scheme, path: name }) => ({ toString: () => `${scheme}:${name}` }) }, Position, Range,
    CancellationTokenSource: class { constructor() { this.token = { isCancellationRequested: false }; } cancel() { this.token.isCancellationRequested = true; } dispose() {} },
    workspace: { isTrusted: true, getConfiguration: section => ({ get: name => `${section}.${name}` === 'rocketbrain.java.codeVision.minimumUsages' ? least() : undefined }), textDocuments: documents, getWorkspaceFolder: () => ({ name: 'demo-project' }), onDidChangeTextDocument: none, registerTextDocumentContentProvider: none, onDidSaveTextDocument: none, onDidCloseTextDocument: none },
    extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: [], onDidOpenRepository: none, toGitUri: (file, ref) => uri(`git://${new URL(file.toString()).pathname}?${encodeURIComponent(JSON.stringify({ path: file.fsPath, ref }))}`) }) } }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { executed.push([id, ...args]); return id === 'vscode.executeDocumentSymbolProvider' ? symbols(args[0]) : undefined; } } };
  const java = { getState: () => ({ ready: ready() }), navigationLocations: async (kind, params) => navigation(kind, params) };
  const service = registerCodeVision(vscode, { java });
  t.after(() => service.dispose());
  return { root, git, document, executed, service, run: (id, request) => commands.get(id)(request) };
}

test('the column gets every commit of a file, oldest first by number, and where a line stood in its commit', async t => {
  const { root, git, document, run, executed } = await setup(t), file = path.join(root, 'A.java');
  await fs.writeFile(file, 'class A {\n  int one;\n}\n'); git(['add', '.']); git(['commit', '-qm', 'First\n\nWith a text of its own.'], '2026-01-02T03:04:05Z');
  await fs.writeFile(file, 'class A {\n  // note\n  int one = 1;\n}\n'); git(['commit', '-qam', 'Second'], '2026-03-02T03:04:05Z', 'Beta Lee');
  const open = document('A.java', 'class A {\n  // note\n  int one = 1;\n}\n'), at = open.uri.toString();
  const answer = await run(COMMANDS.annotate, { uri: at });
  assert.deepEqual(answer.commits.map(({ author, order, message, email, previous }) => [author, order, message, email, previous?.path]), [['Alpha Kim', 0, 'First\n\nWith a text of its own.', 'alpha@example.invalid', undefined], ['Beta Lee', 1, 'Second', 'beta@example.invalid', 'A.java']]);
  assert.deepEqual([answer.lines, answer.places], [[0, 1, 1, 0], [1, 2, 3, 3]]);
  // An editor that is not saved yet is compared as it stands.
  open.text = 'class A {\n  // note\n  int one = 1;\n  int two;\n}\n'; open.isDirty = true; open.version = 2;
  assert.deepEqual((await run(COMMANDS.annotate, { uri: at })).lines, [0, 1, 1, -1, 0]);
  const [first, second] = answer.commits;
  // Show Diff and the two Annotate rows of the menu.
  assert.equal(await run(COMMANDS.showDiff, { uri: at, id: second.id }), true);
  assert.equal(executed.at(-1)[3], `A.java (${first.id.slice(0, 8)} vs ${second.id.slice(0, 8)})`);
  await run(COMMANDS.showDiff, { uri: at, id: first.id });
  assert.deepEqual([String(executed.at(-1)[1]), executed.at(-1)[3]], ['rocketbrain-no-revision:/A.java', `A.java (${first.id.slice(0, 8)})`]);
  const revision = await run(COMMANDS.open, { uri: at, id: second.id });
  assert.equal(revision.title, `A.java (${second.id.slice(0, 8)})`);
  assert.equal((await run(COMMANDS.open, { uri: at, id: second.id, previous: true })).title, `A.java (${first.id.slice(0, 8)})`);
  assert.equal(await run(COMMANDS.open, { uri: at, id: first.id, previous: true }), null);
  // A revision that is open has annotations of its own.
  document('', 'class A {\n  // note\n  int one = 1;\n}\n', { address: revision.uri });
  assert.deepEqual((await run(COMMANDS.annotate, { uri: revision.uri })).lines, [0, 1, 1, 0]);
  // A file Git does not know has none.
  await fs.writeFile(path.join(root, 'New.java'), 'class New { }\n');
  assert.equal(await run(COMMANDS.annotate, { uri: document('New.java', 'class New { }\n').uri.toString() }), null);
});

test('usages of a method count for the whole family, and a service that is not ready is asked again', async t => {
  let ready = false, known = [], asked = 0, least;
  const locations = { references: { 4: [[40, 1], [41, 1]], 14: [[41, 1], [42, 1]], 3: [] }, implementation: { 4: [[14, 18]], 3: [[11, 6]] }, super: { 14: [[4, 11]] } };
  const { document, run, service, git, root } = await setup(t, { symbols: () => known, ready: () => ready, least: () => least,
    navigation: (kind, { textDocument, position }) => { asked++; return (locations[kind][position.line] ?? []).map(([line, character]) => ({ uri: textDocument.uri, range: { start: point(line, character), end: point(line, character + 1) } })); } });
  await fs.writeFile(path.join(root, 'Shape.java'), SHAPES); git(['add', '.']); git(['commit', '-qm', 'Shapes']);
  const open = document('Shape.java', SHAPES), request = { uri: open.uri.toString(), version: 1 };
  // The language service is still starting.
  assert.deepEqual((await run(COMMANDS.declarations, request)).items, []);
  const convert = list => list.map(item => ({ ...item, range: new Range(new Position(item.range.start.line, item.range.start.character), new Position(item.range.end.line, item.range.end.character)), children: convert(item.children) }));
  known = convert(shapes);
  const answer = await run(COMMANDS.declarations, request), by = name => answer.items.find(item => item.name === name);
  assert.deepEqual([by('Shape').author, by('radius').author, by('area').position], ['Alpha Kim', '', point(4, 11)]);
  assert.equal(await run(COMMANDS.count, { ...request, line: 4 }), null, 'the Java engine is not there yet');
  ready = true;
  // Both methods show the calls of both.
  assert.deepEqual(await run(COMMANDS.count, { ...request, line: 4 }), { usages: '3 usages', inheritors: '1 implementation' });
  assert.deepEqual(await run(COMMANDS.count, { ...request, line: 13 }), { usages: '3 usages', inheritors: '' });
  assert.deepEqual(await run(COMMANDS.count, { ...request, line: 3 }), { usages: 'no usages', inheritors: '1 implementation' });
  assert.deepEqual(await run(COMMANDS.count, { ...request, line: 17 }), { usages: '', inheritors: '' });
  assert.equal(await run(COMMANDS.count, { ...request, version: 2, line: 4 }), null);
  // Advanced Settings: the usages show from a number on.
  const texts = async () => [(await run(COMMANDS.count, { ...request, line: 4 })).usages, (await run(COMMANDS.count, { ...request, line: 3 })).usages];
  least = 1; assert.deepEqual(await texts(), ['3 usages', '']); least = 3; assert.deepEqual(await texts(), ['3 usages', '']); least = 4; assert.deepEqual(await texts(), ['', '']); least = 0; assert.deepEqual(await texts(), ['3 usages', 'no usages']);
  const inheritors = await run(COMMANDS.inheritors, { ...request, line: 3 });
  assert.equal(inheritors.title, 'Shape');
  assert.deepEqual(inheritors.items.map(({ name, package: pack, module, anonymous }) => [name, pack, module, anonymous]), [['Circle', 'demo', 'demo-project', false]]);
  assert.equal((await run(COMMANDS.inheritors, { ...request, line: 4 })).title, 'Shape.area()');
  assert.ok(asked > 0);
  service.dispose();
});
