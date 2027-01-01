'use strict';

// What Git knows about the files of a search (src/vcs/search-scopes.js), with a real repository in a folder of its own.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createGitScopes, inPieces, onLines } = require('../src/vcs/search-scopes');

async function repository(t, files, more = {}) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-scopes-'))); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const at = name => path.join(folder, ...name.split('/')), env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(folder, 'none'), GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Shelf Keeper', '-c', 'user.email=keeper@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const write = async (name, text) => { await fs.mkdir(path.dirname(at(name)), { recursive: true }); await fs.writeFile(at(name), text); };
  git('init', '-q'); for (const [name, text] of Object.entries(files)) await write(name, text);
  const opened = []; return { folder, at, git, write, opened, scopes: createGitScopes({ opened: () => opened, ...more }), short: list => list.map(file => path.relative(folder, file).split(path.sep).join('/')).sort() };
}
const ignoring = { '.gitignore': '*.secret\nkept/\n', 'src/A.java': 'one\ntwo\nthree\n', 'forced.secret': 'forced\n', 'kept/note.txt': 'kept\n', 'fresh.secret': 'fresh\n', '이름 [1].txt': 'brackets\n' };

test('tracked files are those of the index, and a tracked file is not ignored though .gitignore names it', async t => {
  const own = await repository(t, ignoring), all = Object.keys(ignoring).concat('loose.txt').map(own.at); own.git('add', '.'); own.git('add', '-f', 'forced.secret'); own.git('commit', '-qm', 'First'); await own.write('loose.txt', 'loose\n');
  assert.deepEqual(own.short(await own.scopes.tracked(all)), ['.gitignore', 'forced.secret', 'src/A.java', '이름 [1].txt']);
  assert.deepEqual(own.short(await own.scopes.notIgnored(all)), ['.gitignore', 'forced.secret', 'loose.txt', 'src/A.java', '이름 [1].txt']);
  assert.deepEqual(await own.scopes.notIgnored([own.at('src/A.java')]), [own.at('src/A.java')], 'Git ignores none of them');
  assert.equal(await own.scopes.isUsed([own.folder]), true); assert.equal(await own.scopes.isUsed([own.at('src')]), true, 'the repository is above'); assert.deepEqual(await own.scopes.tracked([]), []);
});

test('a repository in a folder of the project answers for its own files, and files of none are neither tracked nor ignored', async t => {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-scopes-'))); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const inner = path.join(folder, 'inner'), file = path.join(inner, 'a.txt'), beside = path.join(folder, 'b.txt'); await fs.mkdir(inner); await fs.writeFile(file, 'a'); await fs.writeFile(beside, 'b');
  const scopes = createGitScopes(); if (await scopes.isUsed([folder])) { t.skip('the temporary folder is in a repository'); return; }
  execFileSync('git', ['init', '-q'], { cwd: inner }); execFileSync('git', ['add', '.'], { cwd: inner, stdio: 'ignore' });
  assert.equal(await scopes.isUsed([folder]), true); assert.deepEqual(await scopes.tracked([file, beside]), [file]); assert.deepEqual(await scopes.notIgnored([file, beside]), [file, beside]);
});

test('the changes are the changed lines of tracked files, as they stand on the disk or in an editor', async t => {
  const own = await repository(t, { 'a.txt': 'one\ntwo\nthree\nfour\n', 'b.txt': 'b\n', 'c.txt': 'c\n', 'gone.txt': 'gone\n', 'd e.txt': 'x\ny\n' }); own.git('add', '.'); own.git('commit', '-qm', 'First');
  assert.deepEqual(await own.scopes.changes([own.folder]), { files: [], lines: {} });
  await own.write('a.txt', 'one\nTWO\nthree\nfour\nfive\nsix\n'); await own.write('new.txt', 'n1\nn2\n'); await own.write('loose.txt', 'loose\n'); await own.write('d e.txt', 'y\n'); await fs.rm(own.at('gone.txt')); own.git('add', 'new.txt');
  const all = await own.scopes.changes([own.folder]);
  // A line that is only gone leaves nothing to search, and a file that Git does not know is not one of its changes.
  assert.deepEqual(all, { files: [own.at('a.txt'), own.at('new.txt')], lines: { [own.at('a.txt')]: [[2, 2], [5, 6]], [own.at('new.txt')]: [[1, 2]] } });
  assert.deepEqual(own.short(await own.scopes.changedFiles([own.folder])), ['a.txt', 'd e.txt', 'new.txt']);
  assert.deepEqual((await own.scopes.changes([own.folder], own.at('a.txt'))).files, [own.at('a.txt')]); assert.deepEqual((await own.scopes.changes([own.folder], own.at('b.txt'))).files, []);
  // What is typed counts, saved or not; a file that Git does not know stays out.
  const typed = (name, text) => own.opened.push({ uri: { fsPath: own.at(name) }, getText: () => text }); typed('b.txt', 'a\nb\n'); typed('a.txt', 'one\ntwo\nthree\nFOUR\n'); typed('loose.txt', 'typed\n');
  assert.deepEqual((await own.scopes.changes([own.folder])).lines, { [own.at('a.txt')]: [[4, 4]], [own.at('new.txt')]: [[1, 2]], [own.at('b.txt')]: [[1, 1]] });
});

test('before the first commit every line of a file in the index is new', async t => {
  const own = await repository(t, { 'a.txt': 'one\ntwo\n' }); own.git('add', '.');
  assert.deepEqual((await own.scopes.changes([own.folder])).lines, { [own.at('a.txt')]: [[1, 2]] });
});

test('a project that was opened through a link keeps the names of the link', async t => {
  const own = await repository(t, { 'a.txt': 'one\n' }); own.git('add', '.'); own.git('commit', '-qm', 'First'); await own.write('a.txt', 'two\n');
  const link = `${own.folder}-link`; try { await fs.symlink(own.folder, link, 'junction'); } catch { t.skip('no links here'); return; } t.after(() => fs.unlink(link).catch(() => {}));
  assert.deepEqual(await own.scopes.changes([link]), { files: [path.join(link, 'a.txt')], lines: { [path.join(link, 'a.txt')]: [[1, 1]] } });
});

test('names go to Git in pieces that fit in a command line, and lines hold what touches them', () => {
  const names = Array.from({ length: 900 }, (_, index) => `${'folder/'.repeat(10)}${index}.java`), pieces = [...inPieces(names)];
  assert.ok(pieces.length > 2 && pieces.every(piece => piece.join(' ').length < 24_000)); assert.deepEqual(pieces.flat(), names); assert.deepEqual([...inPieces([])], []);
  assert.deepEqual([onLines(undefined, 1), onLines([[2, 3]], 1), onLines([[2, 3]], 1, 2), onLines([[2, 3]], 3), onLines([[2, 3]], 4), onLines([], 1)], [true, false, true, true, false, false]);
});
