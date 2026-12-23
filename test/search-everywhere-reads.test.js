'use strict';

// What Search Everywhere asks of the disk (src/navigation.js): its first key searches and reads, the next ones use that until a file is another one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { registerNavigation } = require('../src/navigation');
const { registerSpringFeatures } = require('../src/java/spring');
const { countedEditor } = require('./helpers/counted-editor');

const NOTHING = { searches: [], stats: [], reads: [] };
const project = () => ({ 'src/Red.java': 'class Red { /* paint */ }\n', 'src/Blue.java': 'class Blue {\n  // paint\n}\n', 'doc/colours.md': 'no words\n', 'lib/picture.txt': 'pa\0int', 'node_modules/a/paint.js': 'paint', 'old/Grey.java': '// paint' });

function started(t, files = project(), options) {
  const editor = countedEditor(t, files, options), state = new Map(), context = { workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, value); } } };
  const navigation = registerNavigation(editor.vscode, context, { desktop: true }); t.after(() => navigation.dispose()); editor.asked();
  let revision = 0; const run = (id, ...args) => editor.vscode.commands.executeCommand(id, ...args);
  const collect = (tab, query, sessionId = 'window:1') => run('rocketbrain.searchEverywhere.collect', { sessionId, revision: revision++, query, tab, scope: 'project' });
  const rows = async (...asks) => (await collect(...asks)).items.filter(item => ['file', 'text'].includes(item.type)).map(item => item.description).sort();
  return Object.assign(editor, { navigation, run, collect, rows, close: (sessionId = 'window:1') => run('rocketbrain.searchEverywhere.closeSession', sessionId) });
}

test('a word typed into Text searches the project once and reads each file once', async t => {
  const editor = started(t); assert.deepEqual(await editor.rows('text', 'pa'), ['old/Grey.java:1', 'src/Blue.java:2', 'src/Red.java:1']);
  const first = editor.asked(), read = ['doc/colours.md', 'lib/picture.txt', 'old/Grey.java', 'src/Blue.java', 'src/Red.java']; assert.deepEqual(first, { searches: ['**/*'], stats: read, reads: read });
  for (const typed of ['pai', 'pain', 'paint']) assert.equal((await editor.rows('text', typed)).length, 3); assert.deepEqual(await editor.rows('text', 'paints'), []); assert.deepEqual(editor.asked(), NOTHING);
});

test('All and Files know the names of one search, and All takes the texts of Text', async t => {
  const editor = started(t); await editor.rows('text', 'pa'); editor.asked();
  assert.deepEqual(await editor.rows('files', 'Red'), ['src/Red.java']); assert.deepEqual(editor.asked(), { ...NOTHING, searches: ['**/*'] });
  const { workspace } = editor.vscode, { asRelativePath } = workspace; let named = 0; workspace.asRelativePath = (...args) => { named++; return asRelativePath(...args); }; await editor.rows('files', 'Red'); assert.equal(named, 1, 'only the shown row is worked out again');
  for (const typed of ['Re', 'Red']) assert.ok((await editor.rows('all', typed)).includes('src/Red.java')); assert.ok((await editor.rows('all', 'paint')).includes('src/Blue.java:2')); assert.deepEqual(editor.asked(), NOTHING);
});

test('a key also typed while the first search runs starts no second one', async t => {
  const editor = started(t); let release; editor.gate = new Promise(resolve => { release = resolve; });
  const answers = ['pa', 'pai', 'pain'].map(typed => editor.collect('text', typed)); await new Promise(resolve => setImmediate(resolve)); release();
  assert.deepEqual((await Promise.all(answers)).map(answer => [answer.stale === true, answer.items.length]), [[true, 0], [true, 0], [false, 3]]);
  const { searches, reads } = editor.asked(); assert.deepEqual([searches.length, reads.length], [1, 5]);
});

test('what happens to the files while the window is open is in the next answer', async t => {
  for (const by of ['disk', 'app']) await t.test(by, async t => {
    const editor = started(t), does = editor[by], find = () => editor.rows('text', 'paint'), names = () => editor.rows('files', 'java'); await find(); await names(); editor.asked();
    does.write('src/Green.java', '// paint'); assert.equal((await find()).length, 4); assert.equal((await names()).length, 4); assert.deepEqual(editor.asked().reads, ['src/Green.java']);
    editor.disk.write('src/Green.java', '// no word'); assert.equal((await find()).length, 3); assert.deepEqual(editor.asked(), { searches: [], stats: ['src/Green.java'], reads: ['src/Green.java'] });
    does.move('src', 'code'); assert.deepEqual(await find(), ['code/Blue.java:2', 'code/Red.java:1', 'old/Grey.java:1']); assert.deepEqual(await names(), ['code/Blue.java', 'code/Green.java', 'code/Red.java', 'old/Grey.java']);
    does.remove('code'); assert.deepEqual(await find(), ['old/Grey.java:1']); assert.deepEqual(await names(), ['old/Grey.java']);
  });
});

test('the text of an open document counts as it is, saved or not', async t => {
  const editor = started(t), red = editor.open('src/Red.java'), find = word => editor.rows('text', word); await find('paint'); editor.asked();
  red.edit('class Red {\n\n  // varnish\n}\n'); assert.deepEqual(await find('paint'), ['old/Grey.java:1', 'src/Blue.java:2']);
  const answer = await editor.collect('text', 'varnish'); assert.equal(answer.items[0].place.line, 3); assert.deepEqual(editor.asked(), NOTHING);
  await editor.run('rocketbrain.searchEverywhere.openResult', { sessionId: 'window:1', id: answer.items[0].id }); assert.deepEqual([editor.shown.name, editor.shown.options.selection.start.line], ['src/Red.java', 2]);
  red.close(); assert.equal((await find('paint')).length, 3, 'closed without saving'); const again = editor.open('src/Red.java'); again.edit('// gone'); again.save(); again.close(); assert.equal((await find('paint')).length, 2);
});

test('names that Ignored Files and Folders hides are left out from the next key on', async t => {
  const editor = started(t); assert.equal((await editor.rows('text', 'paint')).length, 3); assert.equal((await editor.rows('files', 'java')).length, 3);
  editor.settings['files.exclude'] = { '**/old': true }; editor.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' });
  assert.equal((await editor.rows('text', 'paint')).length, 2); assert.equal((await editor.rows('files', 'java')).length, 2);
});

test('a new window starts anew, a closed one hears nothing more', async t => {
  const editor = started(t); await editor.rows('text', 'paint'); await editor.rows('files', 'java'); assert.ok(editor.watching > 0); editor.close(); assert.equal(editor.watching, 0); editor.asked();
  fs.writeFileSync(editor.at('src/Green.java'), '// paint, and nobody told of it'); assert.equal((await editor.rows('text', 'paint', 'window:2')).length, 4); assert.equal((await editor.rows('files', 'java', 'window:2')).length, 4);
  editor.navigation.dispose(); assert.equal(editor.watching, 0);
  const one = started(t); assert.equal((await one.navigation.search('Red', { isCancellationRequested: false }))[0].label, 'Red.java'); assert.equal(one.watching, 0, 'a single search leaves nothing behind');
});

test('where nobody tells of changes the names stay for the window and a text is read again when it is another one', async t => {
  const editor = started(t, project(), { isWatched: false }); await editor.rows('text', 'paint'); await editor.rows('files', 'java'); editor.asked();
  assert.equal((await editor.rows('files', 'java')).length, 3); assert.deepEqual(editor.asked(), NOTHING);
  fs.writeFileSync(editor.at('src/Green.java'), '// paint'); fs.writeFileSync(editor.at('src/Red.java'), '// another word'); assert.deepEqual(await editor.rows('text', 'paint'), ['old/Grey.java:1', 'src/Blue.java:2', 'src/Green.java:1']);
  assert.deepEqual(editor.asked().reads, ['src/Green.java', 'src/Red.java']);
});

test('the endpoints of a word typed after /url are searched for once', async t => {
  const till = '@RestController\nclass Till {\n  @GetMapping("/till") String all() { return ""; }\n}\n', editor = started(t, { 'src/Till.java': till, 'src/Plain.java': 'class Plain {}\n' });
  const spring = registerSpringFeatures(editor.vscode, { subscriptions: [] }, { appendLine() {} }); t.after(() => spring.dispose()); await spring.analyze(); await editor.collect('endpoints', 't'); editor.asked();
  const plain = editor.open('src/Plain.java'); for (const typed of ['ti', 'til', 'till']) { plain.edit(`class Plain { /* ${typed} */ }\n`); assert.deepEqual((await editor.collect('endpoints', typed)).items.map(item => item.label), ['GET /till']); }
  assert.deepEqual((await editor.collect('symbols', '/till')).items.map(item => item.label), ['GET /till']); assert.deepEqual(editor.asked(), NOTHING);
});
