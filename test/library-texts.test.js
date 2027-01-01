'use strict';

// The texts of the libraries for Find in Files (src/java/library-texts.js and its thread, src/java/library-search-worker.js).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { expressionOf, placesIn, search, textIn } = require('../src/java/library-search-worker');
const { addressOf, archivesOf, createLibraryTexts, placeOf } = require('../src/java/library-texts');

/** An archive of { name: text or bytes }. Names that end in "!" are kept as they are, the others packed. */
async function archive(file, entries) {
  const parts = [], rows = []; let at = 0;
  for (const [given, value] of Object.entries(entries)) {
    const isPlain = given.endsWith('!'), name = Buffer.from(isPlain ? given.slice(0, -1) : given), own = Buffer.from(value), packed = isPlain ? own : zlib.deflateRawSync(own), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(isPlain ? 0 : 8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(own.length, 22); head.writeUInt16LE(name.length, 26);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(isPlain ? 0 : 8, 10); row.writeUInt32LE(packed.length, 20); row.writeUInt32LE(own.length, 24); row.writeUInt16LE(name.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, name, packed); rows.push(row, name); at += 30 + name.length + packed.length;
  }
  const list = Buffer.concat(rows), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(rows.length / 2, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, Buffer.concat([...parts, list, end])); return file;
}
async function place(t) { const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-library-'))); t.after(() => fs.rm(folder, { recursive: true, force: true })); return (...names) => path.join(folder, ...names); }
const crate = 'package org.crates;\r\n\r\npublic class Crate {\r\n    int needleCrate; // needle\r\n}\r\n';

test('a text is found in archives by its case, as a word, as a pattern and over lines', async t => {
  const at = await place(t), file = await archive(at('crates.jar'), { 'org/crates/Crate.java': crate, 'crates.properties!': 'needle.crates=1\n', 'org/crates/Crate.class': 'needle', 'a/noise.txt': Buffer.from([0x6e, 0, 0x65]) });
  const find = (text, more = {}) => search({ archives: [at('gone.jar'), file], limit: 100, text, ...more }), names = found => found.places.map(({ entry, line, column }) => `${entry} ${line}:${column}`);
  assert.deepEqual(names(find('NEEDLE')), ['org/crates/Crate.java 4:9', 'org/crates/Crate.java 4:25', 'crates.properties 1:1'], 'classes and what is no text stay out');
  assert.deepEqual(names(find('NEEDLE', { matchCase: true })), []); assert.deepEqual(names(find('needle', { matchCase: true, words: true })), ['org/crates/Crate.java 4:25', 'crates.properties 1:1']);
  assert.deepEqual(names(find('needle\\w+', { regex: true })), ['org/crates/Crate.java 4:9']); assert.deepEqual(names(find('needle', { include: ['*.PROPERTIES'] })), ['crates.properties 1:1']); assert.deepEqual(names(find('needle', { exclude: ['Crate.*'] })), ['crates.properties 1:1']);
  const [own] = find('needleCrate; // needle\n}').places; assert.deepEqual([own.line, own.column, own.endLine, own.endColumn, own.text], [4, 9, 5, 2, '    int needleCrate; // needle']); assert.equal(own.text.slice(own.from, own.to), 'needleCrate; // needle');
  const few = find('needle', { limit: 2 }); assert.equal(few.places.length, 2); assert.equal(few.more, true); assert.equal(find('needle', { limit: 3 }).more, false);
  assert.equal(textIn(file, 'org/crates/Crate.java'), crate); assert.equal(textIn(file, 'a/noise.txt'), undefined); assert.equal(textIn(file, 'gone.txt'), undefined);
});

test('a long line is cut around the place, and an expression that matches nothing ends', () => {
  const text = `${'x'.repeat(5000)}needle${'y'.repeat(5000)}`, [own] = placesIn(text, expressionOf({ text: 'needle' }), 10);
  assert.equal(own.column, 5001); assert.equal(own.text.length, 2000); assert.equal(own.text.slice(own.from, own.to), 'needle');
  assert.deepEqual(placesIn('abc', expressionOf({ text: 'x*', regex: true }), 10), []); assert.throws(() => expressionOf({ text: '(', regex: true }));
});

test('the sources stand beside a JAR file, in another folder of its version, or where the project says', async t => {
  const at = await place(t), maven = await archive(at('m2', 'a-1.jar'), { a: '' }), hash = number => String(number).repeat(40), gradle = await archive(at('g', '2', hash(1), 'b-2.jar'), { b: '' }), own = await archive(at('lib', 'c.jar'), { c: '' }), bare = await archive(at('lib', 'd.jar'), { d: '' });
  const sources = { maven: await archive(at('m2', 'a-1-sources.jar'), { a: '' }), gradle: await archive(at('g', '2', hash(2), 'b-2-sources.jar'), { b: '' }), own: await archive(at('src', 'c-src.zip'), { c: '' }), jdk: await archive(at('jdk', 'lib', 'src.zip'), { s: '' }) };
  const found = await archivesOf({ libraries: [maven, gradle, own, bare, at('gone.jar'), at('lib')].map(file => ({ path: file })), attached: { [own]: sources.own }, home: at('jdk') });
  assert.deepEqual(found, [{ file: sources.maven, jar: maven }, { file: maven }, { file: sources.gradle, jar: gradle }, { file: gradle }, { file: sources.own, jar: own }, { file: own }, { file: bare }, { file: sources.jdk, isJdk: true }]);
});

const uriOf = value => { const [, scheme, own] = /^([a-z-]+):(?:\/\/[^/]*)?([^?]*)/u.exec(value); return { scheme, path: decodeURI(own), toString: () => value }; };
async function host(t, { symbols = [], texts = {}, isTrusted = true } = {}) {
  const at = await place(t), jar = await archive(at('lib', 'crates.jar'), { 'crates.properties': 'needle.crates=1\n' }), sources = await archive(at('lib', 'crates-sources.jar'), { 'org/crates/Crate.java': crate }), shown = [], asked = [];
  await archive(at('jdk', 'lib', 'src.zip'), { 'java.base/java/util/Needles.java': 'package java.util;\nclass Needles { }\n' }); let provider;
  const document = (uri, text) => ({ uri, lineCount: text.split('\n').length, lineAt: line => ({ text: text.split('\n')[line].replace(/\r$/u, '') }) });
  const vscode = { Uri: { from: ({ scheme, path: own }) => uriOf(`${scheme}:${encodeURI(own)}`), parse: uriOf }, Range: class { constructor(...at) { this.at = at; } }, ViewColumn: { Beside: -2 },
    commands: { executeCommand: async (_, name) => { asked.push(name); return symbols.map(({ name: own, uri }) => ({ name: own, location: { uri: uriOf(uri) } })); } }, window: { showTextDocument: async (own, options) => { shown.push([own.uri.toString(), options.selection.at, options.preserveFocus, options.viewColumn]); } },
    workspace: { isTrusted, registerTextDocumentContentProvider: (_, own) => { provider = own; return { dispose() { provider = undefined; } }; }, openTextDocument: async uri => document(uri, uri.scheme === 'jdt' ? texts[uri.toString()] : await provider.provideTextDocumentContent(uri)) } };
  const part = createLibraryTexts(vscode, { libraries: () => [{ path: jar }], home: () => at('jdk') }); t.after(() => part.dispose()); return { at, jar, sources, vscode, shown, asked, part, read: uri => provider.provideTextDocumentContent(uriOf(uri)) };
}

test('a search runs in a thread of its own, tells addresses that can be read, and ends when it is stopped', async t => {
  const own = await host(t), { places, more } = await own.part.search({ id: 'a', text: 'needle', limit: 100 }); assert.equal(more, false);
  assert.deepEqual(places.map(({ uri, line }) => [placeOf(uriOf(uri)), line]), [[{ file: own.sources, entry: 'org/crates/Crate.java' }, 4], [{ file: own.sources, entry: 'org/crates/Crate.java' }, 4], [{ file: own.jar, entry: 'crates.properties' }, 1], [{ file: own.at('jdk', 'lib', 'src.zip'), entry: 'java.base/java/util/Needles.java' }, 2]]);
  assert.equal(await own.read(places[0].uri), crate); await assert.rejects(own.read(addressOf(own.vscode, own.at('other.jar'), 'a.txt').toString()), /no library of this project/u); assert.throws(() => placeOf(uriOf('rocketbrain-library:/a/b.txt')), /no text of a library/u);
  // A pattern that takes for ever ends with the window that asked for it, and with the next search of the same window.
  const endless = own.part.search({ id: 'b', text: '(?:[^;]*[^;]*[^;]*[^;]*[^;]*[^;]*)*!', regex: true }); await new Promise(resolve => setTimeout(resolve, 300)); own.part.stop('b'); assert.deepEqual(await endless, { places: [], more: false });
  const first = own.part.search({ id: 'c', text: 'needle' }), second = own.part.search({ id: 'c', text: 'Crate' }); assert.deepEqual((await first).places, []); assert.equal((await second).places.length, 4, 'the package and the key have the word, too');
  await assert.rejects(own.part.search({ id: 'd', text: '(', regex: true })); assert.deepEqual((await own.part.search({ id: 'e', text: '' })).places, []);
  const closed = await host(t, { isTrusted: false }); assert.deepEqual((await closed.part.search({ id: 'a', text: 'needle' })).places, [], 'a project that is not trusted names no files to read');
});

test('a place opens as the class of the Java engine when its text is the same, and as a text otherwise', async t => {
  const jdt = 'jdt://contents/crates.jar/org.crates/Crate.class?x', source = 'jdt://contents/crates.jar/org.crates/Crate.java?x', find = own => own.part.search({ id: 'a', text: 'needleCrate', limit: 10 }).then(found => found.places[0]);
  const known = await host(t, { symbols: [{ name: 'Crate', uri: 'jdt://contents/other.jar/org.crates/Crate.class' }, { name: 'Crate', uri: jdt }], texts: { [jdt]: crate } });
  await known.part.open(await find(known)); assert.deepEqual(known.asked, ['Crate']);
  assert.deepEqual(known.shown, [[jdt, [3, 8, 3, 19], false, undefined]]);
  // With the sources of the library at hand the engine calls the class by its source file.
  const sourced = await host(t, { symbols: [{ name: 'Crate', uri: source }], texts: { [source]: crate } }); await sourced.part.open(await find(sourced)); assert.equal(String(sourced.shown[0][0]), source);
  const other = await host(t, { symbols: [{ name: 'Crate', uri: jdt }], texts: { [jdt]: 'package org.crates;\npublic class Crate {\n int a;\n int b;\n}\n' } }), place = await find(other); await other.part.open({ ...place, keep: true, beside: true });
  assert.deepEqual(other.shown, [[place.uri, [3, 8, 3, 19], true, -2]], 'a decompiled class has other lines');
});
