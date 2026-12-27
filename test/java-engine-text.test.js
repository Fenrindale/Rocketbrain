'use strict';

// Which text the Java engine has of a document: src/java/index.js and src/java/engine-client.js with the real client library, and in place of the engine
// a copy that is kept by the rules that the real one was seen to follow. test/java-engine-text.integration.test.js asks the real one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startEngine } = require('./helpers/engine-wire');

const OLD = 'class Till {\n    int coins;\n    int notes;\n}\n', pause = time => new Promise(resolve => setTimeout(resolve, time));

/**
 * A folder with Java files, the editor, and the copies of an engine that reads the disk: a save takes the text of the file, and so does each look at
 * the file as long as the copy had no change since it was opened or saved. A change without a copy is dropped, as after the file was deleted, and one
 * without a range is the whole text. `charset` is the one that the build names for the sources, in which the engine reads them.
 */
async function shop(t, { isLinked = false, charset = 'utf8' } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-text-'))), real = path.join(base, 'shop'), root = isLinked ? path.join(base, 'link') : real; fs.mkdirSync(real);
  if (isLinked) fs.symlinkSync(real, root, process.platform === 'win32' ? 'junction' : 'dir');
  const run = await startEngine({ initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2, save: { includeText: true } } } }), prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 }; vscode.workspace.workspaceFolders = [folder]; } });
  t.after(async () => { await run.stop(); fs.rmSync(base, { recursive: true, force: true }); });
  const { editor, wire, settle, engine, client } = run, { vscode, offsetAt, seen } = editor, copies = new Map(), without = new Set(), said = [];
  const diskOf = uri => { const file = vscode.Uri.parse(uri).fsPath; return fs.existsSync(file) ? fs.readFileSync(file, charset) : undefined; }, look = uri => { const copy = copies.get(uri); if (copy && !copy.isOwn) copy.text = diskOf(uri); };
  const put = (text, { range, text: added }) => range ? text.slice(0, offsetAt(text, range.start)) + added + text.slice(offsetAt(text, range.end)) : added;
  const take = ({ method, params }) => {
    const uri = params?.textDocument?.uri, copy = copies.get(uri); if (/^textDocument\/did/u.test(method)) said.push([method.slice(13), ...(params.contentChanges ?? []).map(item => item.range ? 'piece' : 'whole')].join(' '));
    if (method === 'textDocument/didOpen') { if (![...without].some(folder => uri.startsWith(folder))) copies.set(uri, { text: params.textDocument.text, isOwn: params.textDocument.text !== diskOf(uri) }); }
    else if (method === 'textDocument/didClose') copies.delete(uri);
    else if (method === 'textDocument/didChange' && copy) Object.assign(copy, { text: params.contentChanges.reduce(put, copy.text), isOwn: true });
    else if (method === 'textDocument/didSave' && copy) Object.assign(copy, { text: diskOf(uri), isOwn: false });
    else if (method === 'workspace/didChangeWatchedFiles') for (const change of params.changes) if (change.type !== 3) look(change.uri); else copies.delete(change.uri);
  };
  const push = wire.push.bind(wire); wire.push = item => { take(item); return push(item); };
  const write = (document, text) => fs.writeFileSync(document.uri.fsPath, text), address = document => client().code2ProtocolConverter.asUri(document.uri);
  return { ...run, ...editor, root, said, write, address, look: document => look(address(document)), textOf: document => copies.get(address(document))?.text,
    /** A file, and the document that the editor shows of it. */
    show(name, text = OLD) { const file = path.join(root, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return editor.open(file, text); },
    /** Ctrl+S: the text of now goes to the disk, `meanwhile` runs, and the editor tells that the document is saved. */
    save(document, meanwhile = () => {}) { write(document, document.text); meanwhile(); editor.save(document); },
    /** The engine doesn't know the project of these files, until it says that it has taken it in. */
    leave(folder) { without.add(vscode.Uri.file(path.join(real, folder)).toString()); }, async join(folder) { const uri = vscode.Uri.file(path.join(real, folder)).toString(); without.delete(uri); await engine.sendNotification('language/eventNotification', { eventType: 200, data: [`${uri}/`] }); await settle(); await settle(); },
    async quiet() { await settle(); await pause(60); await settle(); }, seen };
}
const isSame = (run, document, message) => assert.equal(run.textOf(document), document.text, message);

test('what another program writes at the moment of a save is not put on top of itself', async t => {
  const run = await shop(t), document = run.show('Till.java'); run.edit(document, 'coins', 'coin'); await run.quiet(); isSame(run, document);
  const outside = document.text.replace('int coin;', 'int change;\n    int coin;');
  run.save(document, () => run.write(document, outside)); run.edit(document, 'int coin;', 'int change;\n    int coin;'); await run.quiet();
  assert.equal(document.text, outside); isSame(run, document, 'read by the editor');
  // Undo, and redo, and typing after it.
  run.edit(document, 'int change;\n    ', ''); run.edit(document, 'int coin;', 'int change;\n    int coin;'); run.edit(document, 'notes', 'note'); await run.quiet(); isSame(run, document, 'typed on');
});

test('the same when the change comes a while after the save or the opening, with the news of the file before or after it', async t => {
  for (const isSaved of [true, false]) for (const isFirst of [true, false]) {
    const run = await shop(t), document = run.show('Till.java', OLD.replace('coins', 'coin')); if (isSaved) run.save(document); await run.quiet(); isSame(run, document);
    const outside = document.text.replace('notes', 'bills'); run.write(document, outside); if (isFirst) { run.look(document); assert.equal(run.textOf(document), outside); }
    run.seen('Change', document.uri.fsPath); if (isFirst) { await run.gathered(); await run.quiet(); isSame(run, document, 'the engine has the text that the editor still shows'); }
    run.edit(document, 'notes', 'bills'); await run.gathered(); await run.quiet(); assert.equal(document.text, outside); isSame(run, document, isFirst ? 'the engine heard first' : 'the editor read first');
  }
});

test('a file that was only opened follows the disk no longer than the editor does', async t => {
  const run = await shop(t), document = run.show('Till.java'), other = run.show('Other.java', 'class Other {}\n'); await run.quiet();
  // Git writes the file, and something else makes the engine look at the disk before the editor has.
  run.write(document, OLD.replace('int coins;', 'int all;\n    int coins;')); run.look(document); run.edit(document, 'int coins;', 'int all;\n    int coins;'); run.edit(document, 'notes', 'note'); await run.quiet();
  isSame(run, document); isSame(run, other); assert.deepEqual(run.said, ['didOpen', 'didOpen', 'didChange whole', 'didChange piece']);
});

test('a new layout of a long file goes to the engine as the whole text, a small one in its pieces', async t => {
  const run = await shop(t), document = run.show('Till.java', `class Till {\n${'  int coin;\n'.repeat(1200)}  /* a */ /* a */\n}\n`); run.edit(document, 'class Till', 'class Box'); await run.quiet(); run.said.length = 0;
  run.editAll(document, '/* a */', '/* b */'); run.editAll(document, '  int', '    int'); run.edit(document, 'coin', 'coins'); await run.quiet();
  isSame(run, document); assert.deepEqual(run.said.map(item => item.split(' ').length > 3 ? 'many pieces' : item).filter(item => item !== 'didChange piece piece'), ['didChange whole', 'didChange piece']);
});

test('who types on while a save is written has the text of the editor in the engine, not that of the file', async t => {
  const run = await shop(t), document = run.show('Till.java'); run.edit(document, 'coins', 'coin'); await run.quiet();
  // Nothing follows the save here: the engine has to get the text all the same.
  run.save(document, () => run.edit(document, 'int coin;', 'int more;\n    int coin;')); await run.quiet(); isSame(run, document, 'at once');
  run.edit(document, 'notes', 'note'); await run.quiet(); isSame(run, document, 'typed on');
  run.save(document, () => run.edit(document, 'int more;', 'int even;')); run.edit(document, 'int even;', 'int evening;'); await run.quiet(); isSame(run, document, 'typed before the engine has read the file');
});

test('a file that the engine reads in another charset than the editor has the text of the editor there', async t => {
  const run = await shop(t, { charset: 'latin1' }), document = run.show('Till.java', OLD.replace('int coins;', '/* \uB3D9\uC804 */ int coins;')), plain = run.show('Plain.java', 'class Plain { int coins; }\n');
  for (const word of ['coin', 'cent']) { run.edit(document, word === 'coin' ? 'coins' : 'coin', word); run.save(document); await run.quiet(); isSame(run, document, 'saved'); run.edit(document, 'notes', 'notes '); await run.quiet(); isSame(run, document, 'typed on'); }
  // The letters that are the same in all of them need no second message.
  run.edit(plain, 'coins', 'coin'); await run.quiet(); run.said.length = 0; run.save(plain); await run.quiet(); isSame(run, plain); assert.deepEqual(run.said, ['didSave']);
});

test('nobody who asks right after a save or after news of a file is answered from the other text', async t => {
  const outside = document => document.text.replace('notes', 'bills'), run = await shop(t), asked = []; run.engine.onRequest('test/text', ({ uri }) => { asked.push(run.textOf({ uri: run.vscode.Uri.parse(uri) })); return null; });
  const ask = async document => { asked.length = 0; await run.client().sendRequest('test/text', { uri: document.uri.toString() }); assert.deepEqual(asked, [document.text]); };
  const typed = run.show('Typed.java'); run.edit(typed, 'coins', 'coin'); await run.quiet(); run.save(typed, () => run.edit(typed, 'notes', 'note')); await ask(typed);
  const written = run.show('Written.java'); run.edit(written, 'coins', 'coin'); await run.quiet(); run.save(written, () => run.write(written, outside(written))); await ask(written);
  const opened = run.show('Opened.java'); await run.quiet(); run.write(opened, outside(opened)); await run.client().sendNotification('workspace/didChangeWatchedFiles', { changes: [{ uri: opened.uri.toString(), type: 2 }] }); await ask(opened);
});

test('two changes at once and a save between them keep their order', async t => {
  const run = await shop(t), document = run.show('Till.java'), lines = OLD.split('\n').join('\r\n');
  // The end of the lines first, then the text, as the editor reads a file that has both.
  run.save(document, () => run.write(document, lines)); run.edit(document, undefined, lines); run.edit(document, 'coins', 'coin'); await run.quiet(); isSame(run, document);
  for (let round = 0; round < 6; round++) { run.edit(document, 'coin', 'coin' + round); if (round % 2) run.save(document); run.edit(document, 'notes', 'notes' + round); if (round % 3) await Promise.resolve(); run.edit(document, 'int', 'long'); run.edit(document, 'long', 'int'); }
  await run.quiet(); isSame(run, document);
  const { text } = document; run.close(document); const again = run.open(document.uri.fsPath, text); run.edit(again, 'notes', 'last'); run.close(again); const third = run.open(document.uri.fsPath, text); run.edit(third, 'notes', 'third'); run.edit(third, 'third', 'fourth'); await run.quiet(); isSame(run, third);
});

test('a file with a byte order mark or in another encoding stays the same', async t => {
  const run = await shop(t), document = run.show('Till.java', OLD); await run.quiet(); run.said.length = 0;
  fs.writeFileSync(document.uri.fsPath, `\uFEFF${document.text}`); run.seen('Change', document.uri.fsPath); await run.gathered(); run.editor.save(document); await run.quiet(); assert.deepEqual(run.said, ['didSave'], 'the mark is no other text');
  for (const isSaved of [true, false]) {
    const other = run.show(`Price${isSaved}.java`, 'class Price {\n    String sign = "€";\n}\n'); await run.quiet(); fs.writeFileSync(other.uri.fsPath, Buffer.from(other.text.replace('€', '\u0080'), 'latin1'));
    if (isSaved) run.editor.save(other); else { run.seen('Change', other.uri.fsPath); await run.gathered(); } await run.quiet(); isSame(run, other);
  }
});

test('typing goes to the engine as pieces and at once', async t => {
  const long = `class Long {\n${Array.from({ length: 20_000 }, (_, at) => `    int field${at};\n`).join('')}}\n`, run = await shop(t), document = run.show('Long.java', long); await run.quiet();
  run.edit(document, 'field19999', 'last'); await run.quiet(); run.said.length = 0; const { length } = run.wire;
  for (let at = 0; at < 40; at++) run.edit(document, 'last', 'last_'); const sent = JSON.stringify(document.text).length; await run.quiet();
  const typed = run.wire.slice(length).filter(item => item.method === 'textDocument/didChange'); assert.equal(typed.length, 40); assert.deepEqual([...new Set(run.said)], ['didChange piece']); isSame(run, document);
  assert.ok(typed.reduce((sum, item) => sum + JSON.stringify(item).length, 0) < sent / 20);
  // A save alone changes nothing in that, and only the first key after it takes the text along.
  run.said.length = 0; run.save(document); await run.quiet(); assert.deepEqual(run.said, ['didSave']); for (let at = 0; at < 3; at++) run.edit(document, 'last', 'last_'); await run.quiet();
  assert.deepEqual(run.said, ['didSave', 'didChange whole', 'didChange piece', 'didChange piece']); isSame(run, document);
});

test('a document that was opened before the engine knew its project is given to it when the project is there', async t => {
  const run = await shop(t); run.leave('extra'); const document = run.show('extra/Till.java'), other = run.show('core/Other.java'); await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'OK' });
  run.edit(document, 'coins', 'coin'); await run.quiet(); assert.equal(run.textOf(document), undefined); run.said.length = 0;
  // A key that is pressed while the engine tells of it.
  const joined = run.join('extra'); run.edit(document, 'notes', 'note'); await joined; run.edit(document, 'note', 'notes'); await run.quiet(); isSame(run, document); isSame(run, other);
  assert.deepEqual(run.said.filter(item => /Open|Close/u.test(item)), ['didClose', 'didOpen'], 'the other project is left alone');
  // A tab whose file is gone is not opened again before the file is back: the engine would tell problems of a file that is no more.
  const gone = run.show('extra/Gone.java'); await run.quiet(); fs.rmSync(gone.uri.fsPath); run.seen('Delete', gone.uri.fsPath); await run.gathered(); await run.join('extra'); await run.quiet(); assert.equal(run.textOf(gone), undefined);
  run.edit(gone, 'coins', 'coin'); fs.writeFileSync(gone.uri.fsPath, OLD); run.seen('Create', gone.uri.fsPath); await run.gathered(); await run.quiet(); isSame(run, gone);
  run.close(document); await run.quiet(); assert.equal(run.textOf(document), undefined); await run.join('extra'); assert.equal(run.textOf(document), undefined, 'a closed tab stays closed');
});

test('a project that is opened through a link keeps its texts too', async t => {
  const run = await shop(t, { isLinked: true }), document = run.show('Till.java'); await run.quiet(); assert.match(run.address(document), /shop\/Till\.java$/u); isSame(run, document);
  run.save(document, () => run.write(document, OLD.replace('coins', 'coin'))); run.edit(document, 'coins', 'coin'); await run.quiet(); isSame(run, document);
  run.edit(document, 'notes', 'note'); run.save(document, () => run.edit(document, 'note', 'bill')); await run.quiet(); isSame(run, document);
});
