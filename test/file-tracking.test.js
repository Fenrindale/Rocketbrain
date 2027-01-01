'use strict';

// Add File to Git, and files that stay the same file for Git when they move (docs/desktop-04990-git-and-execute.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { repository } = require('./helpers/git-repository');
const { fakeVscode } = require('./helpers/git-window-page');
const { git } = require('../src/vcs/git-log-data');
const { tellCreated } = require('../src/made-files');
const { registerFileTracking } = require('../src/vcs/file-tracking-vscode');

const setUp = async (t, files, answer) => {
  const repo = await repository(t); await repo.commit('Start', files); const settings = {}, vscode = fakeVscode(repo.root, [], settings), asked = [], heard = {}; let next = answer;
  for (const name of ['onDidCreateFiles', 'onDidRenameFiles', 'onDidDeleteFiles', 'onDidChangeConfiguration']) vscode.workspace[name] = run => { heard[name] = run; return { dispose() {} }; };
  vscode.workspace.getWorkspaceFolder = uri => uri.fsPath.toLowerCase().startsWith(repo.root.toLowerCase()) ? {} : undefined; vscode.commands.registerCommand('rocketbrain.desktop.question', request => { asked.push(request); return next; });
  const watchers = []; vscode.workspace.createFileSystemWatcher = (...given) => { const own = { given, onDidCreate: run => { own.tell = run; }, dispose: () => { own.isOver = true; } }; watchers.push(own); return own; };
  const tracking = registerFileTracking(vscode, { delay: 10, note: error => { throw error; } }); t.after(() => tracking.dispose()); const uri = name => vscode.Uri.file(path.join(repo.root, name));
  const write = (name, text = 'x\n') => { fs.mkdirSync(path.dirname(path.join(repo.root, name)), { recursive: true }); fs.writeFileSync(path.join(repo.root, name), text); };
  const status = async () => (await git(repo.root, ['status', '--porcelain', '-uall'])).split('\n').filter(Boolean);
  return { repo, vscode, settings, asked, status, write, uri, tracking, watchers,
    async remove(...names) { for (const name of names) fs.rmSync(path.join(repo.root, name), { recursive: true }); heard.onDidDeleteFiles({ files: names.map(uri) }); await tracking.settled(); },
    answer: value => { next = value; },
    async make(...names) { for (const name of names) write(name); heard.onDidCreateFiles({ files: names.map(uri) }); await tracking.settled(); },
    async move(from, to) { fs.mkdirSync(path.dirname(path.join(repo.root, to)), { recursive: true }); fs.renameSync(path.join(repo.root, from), path.join(repo.root, to)); heard.onDidRenameFiles({ files: [{ oldUri: uri(from), newUri: uri(to) }] }); await tracking.settled(); }, heard };
};

test('a new file is asked about, and the answer can be remembered', async t => {
  const view = await setUp(t, { 'a.txt': 'a\n', '.gitignore': '*.log\n' }, { isAccepted: true, again: true });
  await view.make('src/New.java'); assert.deepEqual([view.asked.length, view.asked[0].title, view.asked[0].ok, view.asked[0].cancel, view.asked[0].again], [1, 'Add File to Git', 'Add', 'Cancel', true]); assert.ok(view.asked[0].message.includes(path.join(view.repo.root, 'src', 'New.java'))); assert.deepEqual(await view.status(), ['A  src/New.java']);
  view.answer({ isAccepted: false, again: true }); await view.make('b.txt'); assert.deepEqual([view.asked.length, (await view.status()).at(-1), view.settings], [2, '?? b.txt', {}]);
  // Ignored files, files Git knows and files elsewhere are no question. Several files are one.
  await view.make('trace.log', 'a.txt'); view.heard.onDidCreateFiles({ files: [view.vscode.Uri.file(path.join(path.dirname(view.repo.root), 'beside.txt'))] }); await view.tracking.settled(); assert.equal(view.asked.length, 2);
  await view.make('c.txt', '한글 d.txt'); assert.deepEqual([view.asked.length, view.asked[2].title], [3, 'Add Files to Git']);
  // What is written without the editor, here a whole folder.
  view.write('kit/one.txt'); view.write('kit/two.txt'); view.answer({ isAccepted: true, again: false }); tellCreated(view.vscode, [view.uri('kit')]); await view.tracking.settled();
  assert.deepEqual([view.asked.length, view.settings.created, (await view.status()).filter(line => line.includes('kit'))], [4, 'silent', ['A  kit/one.txt', 'A  kit/two.txt']]);
  await view.make('e.txt'); assert.deepEqual([view.asked.length, (await view.status()).includes('A  e.txt')], [4, true]);
  view.settings.created = 'none'; await view.make('f.txt'); assert.deepEqual([view.asked.length, (await view.status()).includes('?? f.txt')], [4, true]);
  view.settings.created = 'ask'; view.answer({ isAccepted: false, again: false }); await view.make('g.txt'); assert.equal(view.settings.created, 'none'); view.settings.created = 'ask'; view.answer(false); await view.make('h.txt'); assert.equal(view.settings.created, 'ask', 'Escape remembers nothing');
});

test('while another Git program holds the index the files are moved there a moment later, and one that fails does not keep the others', async t => {
  const view = await setUp(t, { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n' }, undefined), lock = path.join(view.repo.root, '.git', 'index.lock'), names = ['a', 'b', 'c'];
  for (const name of names) fs.renameSync(path.join(view.repo.root, `${name}.txt`), path.join(view.repo.root, `${name}-new.txt`)); fs.writeFileSync(lock, ''); setTimeout(() => fs.rmSync(lock), 250);
  view.heard.onDidRenameFiles({ files: names.map(name => ({ oldUri: view.uri(`${name}.txt`), newUri: view.uri(`${name}-new.txt`) })) }); await view.tracking.settled();
  assert.deepEqual(await view.status(), names.map(name => `R  ${name}.txt -> ${name}-new.txt`));
});

test('a file that is deleted leaves the index without a question, and comes back with it', async t => {
  const view = await setUp(t, { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n', 'e.txt': 'e\n', 'kit/one.txt': '1\n', 'kit/two.txt': '2\n', '.gitignore': '*.log\n' }, { isAccepted: true, again: true });
  await view.remove('a.txt'); assert.deepEqual([view.asked.length, await view.status()], [0, ['D  a.txt']]);
  // A folder is the files in it. What Git never had, and one that was only added, leave nothing behind.
  view.write('loose.txt'); view.write('trace.log'); view.write('new.txt'); await git(view.repo.root, ['add', 'new.txt']); await view.remove('kit', 'loose.txt', 'trace.log', 'new.txt'); assert.deepEqual(await view.status(), ['D  a.txt', 'D  kit/one.txt', 'D  kit/two.txt']);
  // Undo makes the file again: it is no new one.
  await view.make('a.txt'); assert.deepEqual([view.asked.length, (await view.status()).find(line => line.includes('a.txt'))], [0, 'M  a.txt']); await view.make('other.txt'); assert.equal(view.asked.length, 1);
  view.settings.deleted = 'none'; await view.remove('b.txt'); assert.ok((await view.status()).includes(' D b.txt')); view.settings.deleted = 'silent'; await view.remove('c.txt'); assert.ok((await view.status()).includes('D  c.txt'));
  // It stands there again, or it is elsewhere.
  view.heard.onDidDeleteFiles({ files: [view.uri('e.txt'), view.vscode.Uri.file(path.join(path.dirname(view.repo.root), 'beside.txt'))] }); await view.tracking.settled(); assert.ok(!(await view.status()).some(line => line.endsWith(' e.txt')));
  view.settings.created = 'none'; await view.make('c.txt'); assert.ok((await view.status()).includes('M  c.txt'), 'also where new files are left alone');
});

test('files of other programs are added only where new files are, and when it is wanted', async t => {
  const view = await setUp(t, { 'a.txt': 'a\n', '.gitignore': '*.log\n' }, undefined), change = settings => { Object.assign(view.settings, settings); view.heard.onDidChangeConfiguration({ affectsConfiguration: key => key === 'rocketbrain.vcs.confirm' }); }, rest = () => new Promise(resolve => setTimeout(resolve, 90));
  assert.equal(view.watchers.length, 0); change({ createdOutside: true }); assert.equal(view.watchers.length, 0, 'new files are still asked about'); change({ created: 'silent' }); const [watcher] = view.watchers; assert.deepEqual([view.watchers.length, watcher.given], [1, ['**/*', false, true, true]]);
  for (const name of ['one.txt', 'deep/two.txt', 'trace.log', '.git/x']) { view.write(name); watcher.tell(view.uri(name)); } watcher.tell(view.uri('gone.txt')); await rest(); await view.tracking.settled(); assert.deepEqual([await view.status(), view.asked.length], [['A  deep/two.txt', 'A  one.txt'], 0]);
  change({ created: 'ask' }); assert.equal(watcher.isOver, true); view.write('three.txt'); watcher.tell(view.uri('three.txt')); await rest(); await view.tracking.settled(); assert.ok((await view.status()).includes('?? three.txt'));
  change({ created: 'silent' }); assert.equal(view.watchers.length, 2); view.tracking.dispose(); assert.equal(view.watchers[1].isOver, true);
});

test('a file Git knows stays the same file when it moves', async t => {
  const long = Array.from({ length: 30 }, (_, index) => `line ${index}\n`).join(''), view = await setUp(t, { 'one.txt': long, 'pack/a.txt': `a${long}`, 'pack/deep/b.txt': `b${long}`, '.gitignore': 'out/\n' }, undefined);
  await view.move('one.txt', 'sub/two.txt'); assert.deepEqual(await view.status(), ['R  one.txt -> sub/two.txt']); await view.move('sub/two.txt', 'one.txt'); assert.deepEqual(await view.status(), []);
  await view.move('one.txt', 'One.txt'); assert.deepEqual(await view.status(), ['R  one.txt -> One.txt']); await view.move('One.txt', 'one.txt'); assert.deepEqual(await view.status(), []);
  view.write('pack/new.txt'); await view.move('pack', 'kit'); assert.deepEqual((await view.status()).sort(), ['?? kit/new.txt', 'R  pack/a.txt -> kit/a.txt', 'R  pack/deep/b.txt -> kit/deep/b.txt']);
  await view.move('one.txt', 'out/one.txt'); assert.ok((await view.status()).includes('R  one.txt -> out/one.txt'), 'an ignored folder loses no file'); await view.move('kit/new.txt', 'kit/newer.txt'); assert.ok((await view.status()).includes('?? kit/newer.txt')); assert.equal(view.asked.length, 0);
});
