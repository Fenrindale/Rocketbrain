'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { MADE, TOO_MUCH, guardRenames, namesAt, namesOf, withoutDamage } = require('../src/java/rename-guard');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const { startEngine } = require('./helpers/engine-wire');
const { temporary, write } = require('./helpers/lombok-fixture');
// What Eclipse JDT LS 1.63.0 with Lombok 1.18.48 as its agent answered to renames in a small project. After a change of either it has to be recorded again.
const { sources, cases } = require('./fixtures/lombok-renames.json');

const BASE = 'file:///c:/moor/', named = title => cases.find(item => item.title === title), short = uri => uri.slice(BASE.length);
const textFrom = (texts = sources) => async uri => texts[short(uri)];
const guarded = ({ file, position, answer }, texts = sources) => withoutDamage(answer, namesAt(texts[file], offsetAt(texts[file], position)), textFrom(texts));
/** The files with the changes of an answer, by the names that they had. */
function applied(edit, texts = sources) {
  const now = { ...texts }, moved = [];
  for (const item of edit.documentChanges ?? Object.entries(edit.changes).map(([uri, edits]) => ({ textDocument: { uri }, edits }))) {
    if (item.kind === 'rename') moved.push([short(item.newUri), short(item.oldUri)]); if (item.kind) continue;
    const file = moved.reduceRight((name, [to, from]) => name === to ? from : name, short(item.textDocument.uri));
    for (const { range, newText } of [...item.edits].sort((a, b) => offsetAt(now[file], b.range.start) - offsetAt(now[file], a.range.start))) now[file] = now[file].slice(0, offsetAt(now[file], range.start)) + newText + now[file].slice(offsetAt(now[file], range.end));
  }
  return now;
}
/** The lines that differ, as "file: line". */
const changed = (edit, texts = sources) => Object.entries(applied(edit, texts)).flatMap(([file, text]) => { const old = texts[file].split(/\r?\n/u); return text.split(/\r?\n/u).flatMap((line, at) => line === old[at] ? [] : [`${file.split('/').at(-1)}: ${line.trim()}`]); });

const GOOD = {
  'a field': ['Berth.java: private int draught;', 'Berth.java: return draught / 2 + getDraught();', 'Pilot.java: berth.setDraught(berth.getDraught() + 1);'],
  'a constant in a lazy value': ['Tide.java: static final int RISE = 3;', 'Tide.java: return start + RISE;'],
  'a method in a lazy value': ['Tide.java: private int add(int start) {'],
  'a field that a lazy value needs': ['Tide.java: @Getter private Berth vessel = new Berth();', 'Pilot.java: return berth.getOwner() + tide.getLevel() + tide.getSign() + tide.getVessel() + crew.getSize();'],
  'a class': ['Berth.java: public class Pier {', 'Tide.java: @Getter private Pier berth = new Pier();', 'Pilot.java: import moor.quay.Pier;', 'Pilot.java: String look(Pier berth, Tide tide, Crew crew) {']
};
for (const [title, lines] of Object.entries(GOOD)) test(`a rename leaves the annotations alone: ${title}`, async () => {
  const item = named(title), { answer } = item, given = await guarded(item);
  assert.ok(changed(answer).some(line => /(?:^\S+ |@)\w+\(lazy = true\)/u.test(line) && !line.includes('@Getter(lazy')), 'the engine writes over an annotation');
  assert.deepEqual(changed(given).sort(), lines.sort());
  assert.deepEqual(given.documentChanges.filter(part => part.kind), answer.documentChanges.filter(part => part.kind), 'files are moved as before');
  const isOnlyDamage = title === 'a field' ? BASE + 'moor/quay/Tide.java' : undefined;
  assert.deepEqual(given.documentChanges.map(part => part.textDocument?.uri), answer.documentChanges.map(part => part.textDocument?.uri).filter(uri => !uri || uri !== isOnlyDamage));
});

test('a rename that breaks nothing goes on as it came', async () => {
  for (const title of ['a boolean field', 'an annotation of the project', 'a package', 'a package of an annotation', 'a class without Lombok']) { const item = named(title); assert.equal(await guarded(item), item.answer, title); }
  const field = named('a boolean field').answer; assert.ok(changed(field).includes('Pilot.java: berth.setWide(!berth.isWide());'));
  assert.ok(changed(named('an annotation of the project').answer).includes('Berth.java: @Noted private String owner;'));
});

test('Windows line ends and the plain form of an answer make no difference', async () => {
  const windows = Object.fromEntries(Object.entries(sources).map(([file, text]) => [file, text.replaceAll('\n', '\r\n')])), item = named('a field'), constant = await guarded(named('a constant in a lazy value'), windows);
  assert.deepEqual(changed(constant, windows).sort(), GOOD['a constant in a lazy value'].sort()); assert.doesNotMatch(applied(constant, windows)['moor/quay/Tide.java'], /[^\r]\n/u);
  assert.deepEqual(changed(await guarded(item, windows), windows).sort(), GOOD['a field']);
  const plain = { changes: Object.fromEntries(item.answer.documentChanges.map(part => [part.textDocument.uri, part.edits])) }, other = await guarded({ ...item, answer: plain });
  assert.deepEqual(changed(other).sort(), GOOD['a field']); assert.equal(other.documentChanges, undefined);
});

test('two parts for one file count one after the other, also after the file was moved', async () => {
  const text = 'import lombok.Getter;\n\nclass A {\n    @Getter(lazy = true) private final int b = c;\n    int c;\n}\n', range = (line, from, to) => ({ start: { line, character: from }, end: { line, character: to } });
  const document = uri => ({ uri, version: 4 }), answer = { documentChanges: [
    { textDocument: document(BASE + 'A.java'), edits: [{ range: range(4, 8, 9), newText: 'depth', annotationId: 'note' }] }, { kind: 'rename', oldUri: BASE + 'A.java', newUri: BASE + 'B.java' },
    { textDocument: document(BASE + 'B.java'), edits: [{ range: range(2, 6, 7), newText: 'B' }, { range: range(3, 5, 11), newText: 'depth' }] } ] };
  const given = await withoutDamage(answer, new Set(['c']), async uri => uri === BASE + 'A.java' ? text : assert.fail(uri));
  assert.deepEqual(given.documentChanges.map(part => part.kind ?? [part.textDocument.uri, part.textDocument.version, part.edits.map(edit => [edit.newText, edit.annotationId])]), [[BASE + 'A.java', 4, [['B', 'note'], ['depth', 'note']]], 'rename']);
});

test('an annotation with its package before it is left alone as well, and one that gets another name changes', async () => {
  const text = 'class A {\n    int c;\n    @lombok.Getter(lazy = true) private final int b = c;\n    @moor.mark.Seen int d;\n}\n', edit = (line, from, to, newText) => ({ range: { start: { line, character: from }, end: { line, character: to } }, newText });
  const answer = { documentChanges: [{ textDocument: { uri: BASE + 'A.java' }, edits: [edit(1, 8, 9, 'depth'), edit(2, 12, 18, 'depth')] }] };
  assert.deepEqual((await withoutDamage(answer, new Set(['c']), async () => text)).documentChanges[0].edits.map(one => [one.range.start.line, one.newText]), [[1, 'depth']]);
  for (const [from, to, name] of [[10, 14, 'mark'], [15, 19, 'Seen']]) { const own = { documentChanges: [{ textDocument: { uri: BASE + 'A.java' }, edits: [edit(3, from, to, 'other')] }] }; assert.equal(await withoutDamage(own, new Set(['moor', name]), async () => text), own, name); }
});

test('what is left of a file with nothing but damage, and a change too large to look through', async () => {
  const text = 'import lombok.Getter;\nclass A { @Getter(lazy = true) private final int b = 1; }\n', edit = (line, from, to, newText) => ({ range: { start: { line, character: from }, end: { line, character: to } }, newText });
  const answer = { documentChanges: [{ textDocument: { uri: BASE + 'A.java' }, edits: [edit(1, 11, 17, 'one')] }] };
  assert.deepEqual(await withoutDamage(answer, new Set(['c']), async () => text), { documentChanges: [] });
  const long = `import lombok.Getter;\nclass A {\n${'  int a = 1;\n'.repeat(900)}}\n`, all = { documentChanges: [{ textDocument: { uri: BASE + 'A.java' }, edits: [{ range: { start: { line: 1, character: 0 }, end: { line: 903, character: 0 } }, newText: 'x y z '.repeat(1200) }] }] };
  await assert.rejects(withoutDamage(all, new Set(['c']), async () => long), new Error(TOO_MUCH));
  assert.equal(await withoutDamage(all, new Set(['c']), async () => undefined), all, 'a file that cannot be read stays with the engine');
});

test('a name counts with what qualifies it, and a moved file with its folders', () => {
  assert.deepEqual([...namesAt('package moor.quay;', 13)], ['moor', 'quay']); assert.deepEqual([...namesAt('@Seen int a;', 1)], ['Seen']);
  assert.deepEqual([...namesOf([{ oldUri: 'file:///c:/moor/%EB%B0%B0/Seen.java' }, { oldUri: 'file:///c:/moor/mark' }])], ['file:', 'c:', 'moor', '배', 'Seen', 'mark']);
});

test('only renames are looked at', async () => {
  const asked = [], next = (type, param) => { asked.push(type.method ?? type); return Promise.resolve(type === 'textDocument/hover' ? 'text' : named('a constant in a lazy value').answer); }, guard = guardRenames(next, textFrom());
  assert.equal(await guard('textDocument/hover', {}), 'text');
  const { file, position } = named('a constant in a lazy value'), given = await guard({ method: 'textDocument/rename' }, { textDocument: { uri: BASE + file }, position });
  assert.deepEqual(changed(given).sort(), GOOD['a constant in a lazy value'].sort()); assert.equal(await guardRenames(async () => null, textFrom())('textDocument/rename', { textDocument: { uri: BASE + file }, position }), null);
  const moved = await guard('workspace/willRenameFiles', { files: [{ oldUri: BASE + 'moor/quay/Tide.java', newUri: BASE + 'moor/Tide.java' }] }); assert.deepEqual(changed(moved).sort(), GOOD['a constant in a lazy value'].sort());
});

test('an engine with Lombok is asked through the guard, one without is not', async t => {
  const { file, answer, position } = named('a constant in a lazy value'), ask = async lombok => {
    const run = await startEngine({ answer: method => method === 'textDocument/rename' ? answer : null, stands: { runtime: { serverSettings: () => ({ java: { compile: {}, import: { maven: {}, gradle: {} } } }), writeBuildMark() {},
      resolveLaunch: () => ({ command: 'java', args: [], options: {}, bundles: [], serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'test', data: 'test', annotationProcessing: { gradle: false, lombok } }) } } });
    t.after(() => run.stop()); run.editor.open('c:\\moor\\moor\\quay\\Tide.java', sources[file]);
    return run.client().sendRequest('textDocument/rename', { textDocument: { uri: BASE + file }, position, newName: 'RISE' });
  };
  assert.ok(changed(await ask({ version: '1.18.48', sha256: 'f' })).includes('Tide.java: static final int RISE = 3;')); assert.deepEqual(changed(await ask({ version: '1.18.48', sha256: 'f' })).sort(), GOOD['a constant in a lazy value'].sort());
  assert.ok(changed(await ask(null)).some(line => line.includes('RISE(lazy = true)')));
});

// Two files: the engine names the places of a class, and of what Lombok makes in it the annotation.
const TAG = 'package shop;\nimport lombok.*;\n@AllArgsConstructor @Data\nclass Tag {\n    private int depth;\n    private boolean isOpen;\n    static final int STEP = 2;\n}\n';
const LAZY = 'package shop;\nimport lombok.*;\nclass Lazy {\n    Tag tag = new Tag(1, true);\n    @Getter(lazy = true) private final int sum = tag.getDepth() + Tag.STEP + at(depth -> depth + 1) /* STEP */ + "STEP";\n    @Getter(lazy = true) private final boolean own = tag.isOpen() && all(isOpen -> !isOpen);\n    @Getter(lazy = true) private final Tag other = new Tag(2, false);\n    void set() { tag.setOpen(true); }\n}\n';
/** An engine that answers with these edits, [file, found, how far behind it, new text], and knows these declarations. */
function engineOf(texts, edits, declarations = {}) {
  const place = (file, found, shift = 0) => { const offset = texts[file].indexOf(found) + shift; if (offset < shift) throw Error(found); return offset; }, asked = [];
  const answer = { documentChanges: [...new Set(edits.map(([file]) => file))].map(file => ({ textDocument: { uri: BASE + file, version: null }, edits: edits.filter(item => item[0] === file).map(([, found, shift, newText]) => {
    const start = place(file, found, shift), word = /^[\w$]+/u.exec(texts[file].slice(start))[0]; return { range: { start: pointAt(texts[file], start), end: pointAt(texts[file], start + word.length) }, newText };
  }) })) };
  const next = async (type, { textDocument, position }) => {
    if (type === 'textDocument/rename') return answer; assert.equal(type, 'textDocument/definition'); const file = short(textDocument.uri), offset = offsetAt(texts[file], position), around = texts[file].slice(offset - 1, offset + 12); asked.push(around);
    const [, to] = Object.entries(declarations).find(([found]) => around.startsWith(found)) ?? []; if (!to) return []; const start = pointAt(texts[to[0]], place(...to)); return [{ uri: BASE + to[0], range: { start, end: start } }];
  };
  const rename = (file, found, shift, newName) => guardRenames(next, textFrom(texts))('textDocument/rename', { textDocument: { uri: BASE + file }, position: pointAt(texts[file], place(file, found, shift)), newName });
  return { asked, rename, lines: async (...ask) => changed(await rename(...ask), texts) };
}
const texts = { 'Tag.java': TAG, 'Lazy.java': LAZY }, depth = ['Tag.java', 'depth;'], open = ['Tag.java', 'isOpen;'], tag = ['Tag.java', 'Tag {'];

test('names in the value of a lazy getter are changed where they stand', async () => {
  const constant = engineOf(texts, [['Tag.java', 'STEP', 0, 'PACE'], ['Lazy.java', 'Getter(lazy', 0, 'PACE']], { ' STEP ': ['Tag.java', 'STEP'], '.STEP ': ['Tag.java', 'STEP'] });
  const [own, value, ...more] = await constant.lines('Tag.java', 'STEP', 0, 'PACE'); assert.deepEqual([own, more], ['Tag.java: static final int PACE = 2;', []]);
  assert.match(value, /^Lazy\.java: @Getter\(lazy = true\) .* Tag\.PACE \+ .* \/\* STEP \*\/ \+ "STEP";$/u); assert.equal(constant.asked.length, 2, 'the caret and the one place in the code');
  // A parameter of a lambda has the name of the field, and its own declaration.
  const field = engineOf(texts, [['Tag.java', 'depth', 0, 'height'], ['Lazy.java', 'Getter(lazy', 0, 'getHeight']], { ' depth;': depth, '.getDepth(': depth, '(depth ->': ['Lazy.java', 'depth ->'], ' depth +': ['Lazy.java', 'depth ->'] });
  assert.deepEqual(await field.lines('Tag.java', 'depth', 0, 'height'), ['Tag.java: private int height;', 'Lazy.java: @Getter(lazy = true) private final int sum = tag.getHeight() + Tag.STEP + at(depth -> depth + 1) /* STEP */ + "STEP";']);
});

test('a boolean field and its getter may have one name, and nothing is written over a lambda', async () => {
  for (const [name, accessor] of [['isWide', 'Wide'], ['wide', 'Wide']]) {
    const flag = engineOf(texts, [['Tag.java', 'isOpen', 0, name], ['Lazy.java', 'Getter(lazy = true) private final boolean', 0, 'is' + accessor], ['Lazy.java', 'depth + 1', 0, 'set' + accessor], ['Lazy.java', 'isOpen);', 0, 'set' + accessor], ['Lazy.java', 'setOpen', 0, 'set' + accessor]],
      { ' isOpen;': open, '.isOpen(': open, '(isOpen ->': ['Lazy.java', 'isOpen ->'], '!isOpen)': ['Lazy.java', 'isOpen ->'] });
    assert.deepEqual(await flag.lines('Tag.java', 'isOpen', 0, name), [`Tag.java: private boolean ${name};`, 'Lazy.java: @Getter(lazy = true) private final boolean own = tag.isWide() && all(isOpen -> !isOpen);', 'Lazy.java: void set() { tag.setWide(true); }']);
  }
});

test('a whole lambda that the engine replaces by a name comes back, with the names in it', async () => {
  const lambda = '() -> { Tag made = new Tag(3, true); made.setDepth(1); return made; }', own = { 'Tag.java': TAG, 'Keen.java': `package shop;\nimport lombok.*;\nclass Keen {\n    @Getter(lazy = true) private final Supplier<Tag> one = ${lambda};\n    void set(Tag tag) { tag.setDepth(1); }\n}\n` };
  const line = own['Keen.java'].split('\n')[3], from = line.indexOf('() ->'), engine = async type => type !== 'textDocument/rename' ? [{ uri: BASE + 'Tag.java', range: { start: { line: 4, character: 16 } } }] : { documentChanges: [
    { textDocument: { uri: BASE + 'Tag.java' }, edits: [{ range: { start: { line: 4, character: 16 }, end: { line: 4, character: 21 } }, newText: 'height' }] },
    { textDocument: { uri: BASE + 'Keen.java' }, edits: [{ range: { start: { line: 3, character: from }, end: { line: 3, character: from + lambda.length } }, newText: 'getHeight' }, { range: { start: { line: 4, character: 28 }, end: { line: 4, character: 36 } }, newText: 'setHeight' }] } ] };
  const given = await guardRenames(engine, textFrom(own))('textDocument/rename', { textDocument: { uri: BASE + 'Tag.java' }, position: { line: 4, character: 16 }, newName: 'height' });
  assert.deepEqual(changed(given, own), ['Tag.java: private int height;', 'Keen.java: ' + line.trim().replace('setDepth', 'setHeight'), 'Keen.java: void set(Tag tag) { tag.setHeight(1); }']);
});

/** One change from the first place of a word to the last, as the engine answers for a file whose documentation names the class. */
const inOne = (text, old, next, own = value => value) => { const start = text.indexOf(old), end = text.lastIndexOf(old) + old.length; return { range: { start: pointAt(text, start), end: pointAt(text, end) }, newText: own(text.slice(start, end)).replaceAll(old, next) }; };
test('one large change of the engine comes through, without the damage in it', async () => {
  const keeper = `package shop;\n/** Keeps a {@link Tag}. */\nclass Keeper {\n    Tag tag = new Tag();\n${'    // so\n'.repeat(60)}    Tag tag() { return new Tag(); }\n}\n`, given = await withoutDamage({ documentChanges: [{ textDocument: { uri: BASE + 'Keeper.java' }, edits: [inOne(keeper, 'Tag', 'Mark')] }] }, new Set(['Tag']), textFrom({ 'Keeper.java': keeper }));
  assert.equal(applied(given, { 'Keeper.java': keeper })['Keeper.java'], keeper.replaceAll('Tag', 'Mark'));
  // With Lombok each word counts by itself.
  const lazy = 'package shop;\nimport lombok.*;\n/** Has a {@link Tag}. */\nclass Lazy {\n    @Getter(lazy = true) private final int one = 1;\n    Tag own;\n}\n', own = { 'Tag.java': TAG, 'Lazy.java': lazy }, answer = { documentChanges: [{ textDocument: { uri: BASE + 'Tag.java' }, edits: [{ range: { start: pointAt(TAG, TAG.indexOf('Tag {')), end: pointAt(TAG, TAG.indexOf(' {\n')) }, newText: 'Mark' }] }, { textDocument: { uri: BASE + 'Lazy.java' }, edits: [inOne(lazy, 'Tag', 'Mark', text => text.replace('Getter', 'Mark'))] }] };
  const next = async (type, { textDocument }) => type === 'textDocument/rename' ? answer : [{ uri: textDocument.uri, range: { start: { line: 0, character: 0 } } }];
  const edit = await guardRenames(next, textFrom(own))('textDocument/rename', { textDocument: { uri: BASE + 'Tag.java' }, position: pointAt(TAG, TAG.indexOf('Tag {')), newName: 'Mark' });
  assert.deepEqual(changed(edit, own), ['Tag.java: class Mark {', 'Lazy.java: /** Has a {@link Mark}. */', 'Lazy.java: Mark own;']);
});

test('a file with thousands of places keeps all of its changes', async () => {
  for (const head of ['', 'import lombok.*;\n']) {
    const text = `${head}class Many {\n${Array.from({ length: 2500 }, (_, index) => `    int a${index}(Tag tag) { return tag.getDepth() + ${index}; }\n`).join('')}}\n`, edits = [...text.matchAll(/getDepth/gu)].map(({ index }) => ({ range: { start: pointAt(text, index), end: pointAt(text, index + 8) }, newText: 'getHeight' }));
    const given = await withoutDamage({ documentChanges: [{ textDocument: { uri: BASE + 'Many.java' }, edits }] }, new Set(['depth']), textFrom({ 'Many.java': text })); assert.equal(given.documentChanges[0].edits.length, 2500);
  }
});

test('a constructor that Lombok makes goes with its class', async () => {
  const made = { ' Tag {': tag, ' Tag(1': ['Tag.java', '@AllArgs'], ' Tag(2': ['Tag.java', '@AllArgs'], ' Tag tag': tag, ' Tag other': tag };
  for (const [file, found, shift] of [['Tag.java', 'class Tag', 6], ['Lazy.java', 'new Tag(1', 4]]) {
    const lines = await engineOf(texts, [['Tag.java', 'Tag {', 0, 'Mark'], ['Lazy.java', 'Tag tag', 0, 'Mark'], ['Lazy.java', 'Tag(1', 0, 'Mark'], ['Lazy.java', 'Getter(lazy = true) private final Tag', 0, 'Mark'], ['Lazy.java', 'Tag other', 0, 'Mark'], ['Lazy.java', 'Tag.STEP', 0, 'Mark']], made).lines(file, found, shift, 'Mark');
    assert.ok(lines.includes('Lazy.java: @Getter(lazy = true) private final Mark other = new Mark(2, false);'), lines.join('\n'));
  }
});

test('a name that Lombok makes itself is not renamed at a use', async () => {
  const own = { 'Main.java': 'import lombok.extern.java.Log;\n@Log\nclass Main {\n    void a() { log.info("log"); }\n    int log() { return 1; }\n}\n' };
  const engine = engineOf(own, [['Main.java', 'Log\nclass', 0, 'logger'], ['Main.java', 'log.info', 0, 'logger']], { ' log.info': ['Main.java', '@Log\nclass'] });
  await assert.rejects(engine.rename('Main.java', 'log.info', 0, 'logger'), new Error(MADE)); assert.match(MADE, /Nothing was renamed\.$/u);
  // The engine cannot say where the name is declared: what breaks nothing goes on.
  assert.deepEqual(await engineOf(own, [['Main.java', 'Log\nclass', 0, 'logger'], ['Main.java', 'log.info', 0, 'logger']]).lines('Main.java', 'log.info', 0, 'logger'), ['Main.java: void a() { logger.info("log"); }']);
});

test('a closed file that begins with a mark of its encoding is read as the engine reads it', async t => {
  const text = 'import lombok.*; class A { @Getter(lazy = true) private final int b = c; int c; }\n', file = path.join(write(temporary(t, 'rb-rename-'), { 'A.java': '\uFEFF' + text }), 'A.java'), uri = pathToFileURL(file).href;
  const range = (found, length) => { const at = text.indexOf(found); return { start: { line: 0, character: at }, end: { line: 0, character: at + length } }; }, place = range('c; }', 1);
  const run = await startEngine({ answer: method => method === 'textDocument/rename' ? { documentChanges: [{ textDocument: { uri, version: null }, edits: [{ range: range('@Getter', 7), newText: 'depth' }, { range: place, newText: 'depth' }] }] } : method === 'textDocument/definition' ? [{ uri, range: place }] : null,
    stands: { runtime: { serverSettings: () => ({ java: { compile: {}, import: { maven: {}, gradle: {} } } }), writeBuildMark() {}, resolveLaunch: () => ({ command: 'java', args: [], options: {}, bundles: [], serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'test', data: 'test', annotationProcessing: { gradle: false, lombok: { version: '1', sha256: 'f' } } }) } } });
  t.after(() => run.stop()); const given = await run.client().sendRequest('textDocument/rename', { textDocument: { uri }, position: place.start, newName: 'depth' });
  assert.deepEqual(given.documentChanges[0].edits, [{ range: range('c; int', 1), newText: 'depth' }, { range: place, newText: 'depth' }]);
});
