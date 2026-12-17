'use strict';

// The commands behind the windows for JSON and XML (src/markup/vscode.js), with a stand-in for the editor and for the checker.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { decoded, encoded, readJson, registerMarkupTools } = require('../src/markup/vscode');
const { readXml } = require('../src/markup/xml-tree');

class Uri { constructor(fsPath) { this.fsPath = fsPath; this.scheme = 'file'; } toString() { return `file:///${this.fsPath.replaceAll('\\', '/')}`; } static file(name) { return new Uri(path.normalize(name)); } static parse(text) { return new Uri(path.normalize(text.replace('file:///', ''))); } }
function setup(t, options = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-markup-tools-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const commands = new Map(), documents = [], told = [], shown = [], scopes = {}, at = name => path.join(root, ...name.split('/')), put = (name, text) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); return at(name); };
  const walk = folder => fs.readdirSync(folder, { withFileTypes: true }).flatMap(one => one.isDirectory() ? walk(path.join(folder, one.name)) : [path.join(folder, one.name)]);
  const open = (file, text = fs.readFileSync(file, 'utf8')) => { const made = { uri: Uri.file(file), languageId: path.extname(file).slice(1), isClosed: false, saved: 0, getText: () => text, positionAt: offset => offset, save: async () => { made.saved++; fs.writeFileSync(file, text); return true; }, change: next => { text = next; } }; documents.push(made); return made; };
  const vscode = { Uri, ProgressLocation: { Window: 10 }, RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, WorkspaceEdit: class { insert(uri, offset, text) { this.made = [uri, offset, text]; } },
    commands: { registerCommand: (name, work) => { commands.set(name, work); return { dispose: () => commands.delete(name) }; }, executeCommand: async (name, ...values) => { if (name === 'rocketbrain.project.findScope') return scopes[values[0].id]?.(values[0]); told.push([name, ...values]); } },
    window: { withProgress: (_, work) => work({}, { isCancellationRequested: false }), showTextDocument: async document => { shown.push(path.basename(document.uri.fsPath)); } },
    workspace: { isTrusted: true, textDocuments: documents, workspaceFolders: [{ uri: Uri.file(root) }], getConfiguration: () => ({ get: () => undefined }), openTextDocument: async uri => documents.find(item => item.uri.fsPath === uri.fsPath) ?? open(uri.fsPath),
      findFiles: async ({ base, pattern }) => { const deep = pattern.startsWith('**/'), endings = /\{(.*)\}/u.exec(pattern)[1].split(','); return walk(base.fsPath).filter(file => endings.includes(path.extname(file).slice(1)) && (deep || path.dirname(file) === base.fsPath)).map(file => Uri.file(file)); },
      applyEdit: async ({ made: [uri, offset, text] }) => { const document = documents.find(item => item.uri.fsPath === uri.fsPath), before = document.getText(); document.change(before.slice(0, offset) + text + before.slice(offset)); return true; } } };
  const checks = [], tools = registerMarkupTools({ subscriptions: [] }, vscode, { home: () => 'jdk', check: async (kind, file, more) => { checks.push([kind, path.basename(file)]); return options.check ? options.check(kind, file, more) : []; } });
  return { root, at, put, open, vscode, told, shown, scopes, checks, tools, documents, run: (name, ...values) => commands.get(`rocketbrain.markup.${name}`)(...values), commands };
}

test('JSON may hold comments and a last comma', () => {
  assert.deepEqual(readJson('﻿{ // west\n "a": "x // y, ]", /* b */ "b": [1, 2,], }'), { a: 'x // y, ]', b: [1, 2] });
  assert.throws(() => readJson('{"a" 1}'), /not JSON/u); assert.throws(() => readJson(''), /not JSON/u);
});
test('files are read and written in their encoding', () => {
  assert.equal(decoded(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>\xe9</a>', 'latin1')).at(-5), 'é'); assert.equal(decoded(Buffer.from('﻿<a>é</a>', 'utf16le')), '<a>é</a>'); assert.equal(decoded(Buffer.from('<a>é</a>')), '<a>é</a>');
  assert.equal(decoded(Buffer.from('<?xml version="1.0" encoding="nothing"?><a/>')).endsWith('<a/>'), true);
  assert.deepEqual([...encoded('é', 'ISO-8859-1')], [0xe9]); assert.deepEqual([...encoded('a', 'UTF-16')], [0xff, 0xfe, 0x61, 0]); assert.throws(() => encoded('é', 'US-ASCII'), /Choose UTF-8/u); assert.throws(() => encoded('a', 'constructor'), /not known/u);
});

test('a JSONPath answers with a text or with what is wrong', async t => {
  const { run } = setup(t); assert.deepEqual(await run('jsonPath', { text: '{"a":[1,2]}', path: ' $.a[*] ' }), { text: '[\n  1,\n  2\n]' }); assert.deepEqual(await run('jsonPath', { text: '{"a":[1,2]}', path: '$.a[0]', places: true }), { text: '[\n  "$[\'a\'][0]"\n]' });
  assert.match((await run('jsonPath', { text: '{', path: '$' })).problem, /not JSON/u); assert.match((await run('jsonPath', { text: '{}', path: '$.a' })).problem, /\$\['a'\]/u); assert.deepEqual(await run('jsonPath', { text: '{}', path: '$.a', quiet: true }), { text: 'null' });
});

test('XPath looks through the XML files of a scope', async t => {
  const { run, put, at, open, told, scopes, root } = setup(t); put('a.xml', '<r>\n  <box id="1">x</box>\n</r>'); put('sub/b.xsd', '<r><box/><box/></r>'); put('broken.xml', '<r>'); put('c.json', '{}'); const file = put('d.xml', '<r/>'); open(file, '<r><box/></r>');
  assert.equal(await run('xpath', { expression: '//box', kind: 'project' }), true); const [name, usages, newTab] = told.at(-1); assert.equal(name, 'rocketbrain.desktop.findUsagesWindow'); assert.equal(newTab, false);
  assert.deepEqual([usages.title, usages.name, usages.where, usages.heading, usages.notes], ["XPath '//box'", '//box', 'Project', 'Found Matches in Project', ['broken.xml is not well-formed and was left out.']]);
  assert.deepEqual(usages.places.map(place => [place.uri.split('/').at(-1), place.line, place.column, place.endLine, place.endColumn]), [['a.xml', 2, 3, 2, 22], ['d.xml', 1, 4, 1, 10], ['b.xsd', 1, 4, 1, 10], ['b.xsd', 1, 10, 1, 16]]);
  assert.deepEqual(usages.actions, [{ label: 'Edit Expression', command: 'rocketbrain.desktop.markup.findByXPath', args: [{ expression: '//box', kind: 'project' }], keep: true }]);
  await run('xpath', { expression: '//box', kind: 'directory', directory: root, recursive: false, newTab: true }); assert.equal(told.at(-1)[1].places.length, 2); assert.equal(told.at(-1)[2], true);
  scopes['module:west'] = () => ({ folders: [at('sub')] }); await run('xpath', { expression: '//box', kind: 'module', module: 'west' }); assert.deepEqual([told.at(-1)[1].where, told.at(-1)[1].places.length], ["Module 'west'", 2]);
  scopes['named:1'] = ({ files }) => files ? files.filter(item => item.endsWith('a.xml')) : { filter: true }; await run('xpath', { expression: '//box', kind: 'scope', scope: { id: 'named:1', label: 'Mine' } }); assert.deepEqual([told.at(-1)[1].where, told.at(-1)[1].places.length], ['Mine', 1]);
  scopes.open = () => ({ files: [at('a.xml'), at('c.json')] }); await run('xpath', { expression: '//box', kind: 'scope', scope: { id: 'open', label: 'Open Files' } }); assert.equal(told.at(-1)[1].places.length, 1);
  assert.equal(await run('xpath', { expression: '//lid', kind: 'project' }), false); assert.equal(told.at(-1)[0], 'rocketbrain.desktop.findNothing'); assert.deepEqual(told.at(-1)[1].options, { command: 'rocketbrain.desktop.markup.findByXPath', args: [{ expression: '//lid', kind: 'project' }] });
  await assert.rejects(run('xpath', { expression: '//box[' }), { name: 'XPathProblem' }); await assert.rejects(run('xpath', { expression: 'count(//box)' }), /names no place/u); await assert.rejects(run('xpath', { expression: '//box', kind: 'directory', directory: at('none') }), /folder that exists/u);
  assert.equal(await run('xpath', { expression: 'box', each: true }), true);
});

test('a DTD is written into the document before its root', async t => {
  const { run, put, open } = setup(t), file = put('a.xml', '<?xml version="1.0"?>\r\n<!-- own -->\r\n<shelf name="w"><box id="1" wood="x">a</box><box id="2"/></shelf>'), document = open(file); await run('generateDtd', file);
  const pad = ' '.repeat(8); assert.equal(document.getText(), ['<?xml version="1.0"?>', '<!-- own -->', '<!DOCTYPE shelf [', `${pad}<!ELEMENT shelf (box)*>`, `${pad}<!ATTLIST shelf`, `${pad}${pad}name CDATA #REQUIRED>`, `${pad}<!ELEMENT box (#PCDATA)>`, `${pad}<!ATTLIST box`, `${pad}${pad}id CDATA #REQUIRED`, `${pad}${pad}wood CDATA #IMPLIED>`, `${pad}]>`, '<shelf name="w"><box id="1" wood="x">a</box><box id="2"/></shelf>'].join('\r\n'));
  await assert.rejects(run('generateDtd', file), /DOCTYPE already/u); await assert.rejects(run('generateDtd', 'a.xml'), /whole path/u); await assert.rejects(run('generateDtd', put('b.xml', '<a>\n<b></a>')), /^Error: b\.xml:2:\d+ /u);
});

test('a schema and a document are made beside their source', async t => {
  let found = []; const { run, put, at, shown, checks, vscode } = setup(t, { check: () => found }), file = put('west/data.xml', '<r><n>1</n><n>2</n></r>');
  const about = await run('about', String(vscode.Uri.file(file))); assert.deepEqual([about.name, about.base, about.schema], ['data.xml', 'data', false]);
  assert.match((await run('generateXsd', { path: file, name: 'data', design: 'types', smart: true, limit: '10' })).file, /data\.xsd$/u); const schema = at('west/data.xsd'); assert.match(fs.readFileSync(schema, 'utf8'), /type="xs:int"/u);
  assert.deepEqual(await run('generateXsd', { path: file, name: 'data.xsd', design: 'nested' }), { exists: 'data.xsd' }); await run('generateXsd', { path: file, name: 'data.xsd', design: 'nested', replace: true }); assert.doesNotMatch(fs.readFileSync(schema, 'utf8'), /xs:int/u);
  await assert.rejects(run('generateXsd', { path: file, name: 'data.xml', replace: true }), /another name/u); await assert.rejects(run('generateXsd', { path: file, name: ' ' }), /Enter a name/u); await assert.rejects(run('generateXsd', { path: schema, name: 'x' }), /schema already/u);
  assert.deepEqual((await run('about', schema)).elements, ['r']); await run('generateXml', { path: schema, name: 'data.xsd.xml', element: 'r' }); assert.equal(readXml(fs.readFileSync(at('west/data.xsd.xml'), 'utf8')).root.name, 'r'); assert.deepEqual(checks.at(-1), ['schema', 'data.xsd']);
  await assert.rejects(run('generateXml', { path: schema, name: 'z.xml', element: 'q' }), /no element q/u); await assert.rejects(run('generateXml', { path: file, name: 'z.xml', element: 'r' }), /not an XML Schema/u);
  // Two kinds of mistakes are passed over when their box is off.
  found = [{ weight: 'error', line: 3, column: 4, message: 'cos-nonambig: two ways' }]; await assert.rejects(run('generateXml', { path: schema, name: 'z.xml', element: 'r' }), /data\.xsd:3:4 cos-nonambig/u); await run('generateXml', { path: schema, name: 'z.xml', element: 'r', unique: false });
  found = [{ weight: 'error', line: 3, column: 4, message: 'rcase-Recurse.2: no' }]; await assert.rejects(run('generateXml', { path: schema, name: 'y.xml', element: 'r', unique: false }), /rcase/u); await run('generateXml', { path: schema, name: 'y.xml', element: 'r', restriction: false });
  assert.deepEqual(shown, ['data.xsd', 'data.xsd', 'data.xsd.xml', 'z.xml', 'y.xml']);
  vscode.workspace.isTrusted = false; await assert.rejects(run('generateXsd', { path: file, name: 'other' }), /Trust this project/u);
});

test('a document is converted into each kind of schema', async t => {
  const { run, put, at } = setup(t), file = put('data.xml', '<r a="é"><n>1</n></r>'), folder = at('out');
  for (const kind of ['rng', 'rnc', 'xsd', 'dtd']) { assert.match((await run('convert', { path: file, kind, folder })).file, new RegExp(`data\\.${kind}$`, 'u')); assert.ok(fs.readFileSync(at(`out/data.${kind}`), 'utf8').length > 20); }
  assert.deepEqual(await run('convert', { path: file, kind: 'rng', folder }), { exists: 'data.rng' }); await run('convert', { path: file, kind: 'rng', folder, encoding: 'UTF-16', indent: 2, replace: true }); assert.deepEqual([...fs.readFileSync(at('out/data.rng')).subarray(0, 2)], [0xff, 0xfe]);
  await assert.rejects(run('convert', { path: file, kind: 'other', folder }), /kind of schema/u); await assert.rejects(run('convert', { path: file, kind: 'rng', folder: 'out' }), /whole path/u);
});

test('the Messages window hears of a check', async t => {
  let answer, wait = Promise.resolve(); const { run, put, open, told, checks, commands, tools } = setup(t, { check: async (kind, file, { signal }) => { await wait; if (signal.aborted) throw Error('stopped'); return typeof answer === 'function' ? answer() : answer; } });
  const file = put('a.xml', '<a/>'), document = open(file, '<a>\n</a>'); answer = [{ weight: 'error', line: 2, column: 1, file, message: 'No' }, { weight: 'warning', line: 1, column: 1, file: undefined, message: 'Hm' }]; await run('validate', file);
  assert.equal(document.saved, 1); assert.deepEqual(told.map(([name, event]) => [name, event.state, event.title, event.messages.length, event.quiet]), [['rocketbrain.desktop.messages.told', 'running', 'Validate a.xml', 0, undefined], ['rocketbrain.desktop.messages.told', 'done', 'Validate a.xml', 2, undefined]]);
  assert.deepEqual(told.at(-1)[1].messages.map(item => [path.basename(item.path), item.uri.endsWith('a.xml'), item.line]), [['a.xml', true, 2], ['a.xml', true, 1]]); assert.deepEqual(told.at(-1)[1].again, { command: 'rocketbrain.markup.validate', args: [file] });
  answer = []; await run('validate', put('s.xsd', '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>')); assert.deepEqual(checks.at(-1), ['schema', 's.xsd']); assert.match(told.at(-1)[1].quiet, /schema has no mistakes/u);
  answer = () => { throw Error('No JDK'); }; await run('validate', file); assert.deepEqual([told.at(-1)[1].state, told.at(-1)[1].quiet], ['stopped', 'No JDK']);
  let go; wait = new Promise(resolve => { go = resolve; }); const running = run('validate', file); await new Promise(resolve => setTimeout(resolve, 20)); run('stopValidating', told.at(-1)[1].halt.args[0]); go(); await running; assert.equal(told.at(-1)[1].quiet, 'The check was stopped');
  tools.dispose(); assert.equal(commands.size, 0);
});
