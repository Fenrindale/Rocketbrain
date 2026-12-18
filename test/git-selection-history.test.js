'use strict';

// History for Selection (src/vcs/git-selection-history.js; docs/desktop-03770-git-selection-history.md) on small repositories.

const assert = require('node:assert/strict');
const test = require('node:test');
const data = require('../src/vcs/git-log-data');
const selection = require('../src/vcs/git-selection-history');
const { repository } = require('./helpers/git-repository');

const git = (root, args) => data.git(root, args);
const lines = (...rows) => rows.map(row => `${row}\n`).join('');
const brief = rows => rows.map(row => [row.message, row.changed, row.block && row.block.text, row.before && row.before.text]);

test('the rows of some lines: the commits that changed them, the others, and the editor', async t => {
  const repo = await repository(t);
  const start = await repo.commit('Start', { 'Sums.java': lines('class Sums {', '  int one = 1;', '  int two = 2;', '  int three = 3;', '}') });
  const second = await repo.commit('Two is bigger', { 'Sums.java': lines('class Sums {', '  int one = 1;', '  int two = 22;', '  int three = 3;', '}') });
  await repo.commit('Three is bigger', { 'Sums.java': lines('class Sums {', '  int one = 1;', '  int two = 22;', '  int three = 33;', '}') });
  await repo.commit('A note on top', { 'Sums.java': lines('// sums', 'class Sums {', '  int one = 1;', '  int two = 22;', '  int three = 33;', '}') });
  const head = repo.git('rev-parse', 'HEAD');
  // The editor has one and two on lines 3 and 4 (from 1), with one changed.
  const text = lines('// sums', 'class Sums {', '  int one = 11;', '  int two = 22;', '  int three = 33;', '}');
  const rows = await selection.selectionHistory(git, { root: repo.root, path: 'Sums.java', text, start: 2, end: 4, time: 7 });
  assert.deepEqual(brief(rows), [
    ['[Current]', true, '  int one = 11;\n  int two = 22;', '  int one = 1;\n  int two = 22;'],
    ['A note on top', false, '  int one = 1;\n  int two = 22;', '  int one = 1;\n  int two = 22;'],
    ['Three is bigger', false, '  int one = 1;\n  int two = 22;', '  int one = 1;\n  int two = 22;'],
    ['Two is bigger', true, '  int one = 1;\n  int two = 22;', '  int one = 1;\n  int two = 2;'],
    ['Start', true, '  int one = 1;\n  int two = 2;', null]]);
  // The editor stands beside the newest commit of the file, a commit beside its parent.
  assert.deepEqual(rows.map(row => [row.id === 'local' ? 'local' : row.id.length, row.parent]).slice(0, 1), [['local', head]]);
  assert.deepEqual([rows[3].id, rows[3].parent, rows[4].id, rows[4].parent], [second, start, start, null]);
  assert.deepEqual([rows[0].time, rows[0].author, rows[3].author, rows[3].time], [7, '', 'Solo', Date.UTC(2026, 0, 2, 0, 2)]);
  // Where the lines stood: known for the commits that changed them, looked for in the others.
  assert.deepEqual([rows[0].block.from, rows[0].before.from, rows[3].block.from, rows[3].before.from, rows[4].block.from, rows[1].block.from], [2, 2, 1, 1, 1, undefined]);
  assert.equal(await selection.placeAt(git, { root: repo.root, id: rows[1].id, path: 'Sums.java', text: rows[1].block.text, near: 2 }), 2);
  assert.equal(await selection.placeAt(git, { root: repo.root, id: rows[2].id, path: 'Sums.java', text: rows[2].block.text, near: 2 }), 1);
  // The same lines unchanged in the editor: the editor's row is not a change.
  const same = await selection.selectionHistory(git, { root: repo.root, path: 'Sums.java', text: lines('// sums', 'class Sums {', '  int one = 1;', '  int two = 22;', '  int three = 33;', '}').replaceAll('\n', '\r\n'), start: 2, end: 4, time: 7 });
  assert.deepEqual(same.filter(row => row.changed).map(row => row.message), ['Two is bigger', 'Start']);
});

test('lines of a renamed file, of a new file and of new lines', async t => {
  const repo = await repository(t);
  await repo.commit('First words', { 'old.txt': lines('alpha', 'beta', 'gamma') });
  repo.git('mv', 'old.txt', 'new.txt'); repo.tick(); repo.git('commit', '-q', '-m', 'Moved');
  await repo.commit('Beta changed', { 'new.txt': lines('alpha', 'BETA', 'gamma') });
  const rows = await selection.selectionHistory(git, { root: repo.root, path: 'new.txt', text: lines('alpha', 'BETA', 'gamma'), start: 1, end: 2, time: 1 });
  assert.deepEqual(rows.map(row => [row.message, row.path, row.changed]), [['[Current]', 'new.txt', false], ['Beta changed', 'new.txt', true], ['Moved', 'new.txt', false], ['First words', 'old.txt', true]]);
  assert.deepEqual([rows[1].before.text, rows[1].block.text, rows[3].block.text, rows[3].before], ['beta', 'BETA', 'beta', null]);
  // A file Git does not have in HEAD: only the editor's row, with nothing before it.
  const fresh = await selection.selectionHistory(git, { root: repo.root, path: 'fresh.txt', text: lines('one', 'two'), start: 0, end: 2, time: 1 });
  assert.deepEqual(brief(fresh), [['[Current]', true, 'one\ntwo', null]]);
  // Lines that the editor added: no commit has them.
  const added = await selection.selectionHistory(git, { root: repo.root, path: 'new.txt', text: lines('alpha', 'BETA', 'new one', 'gamma'), start: 2, end: 3, time: 1 });
  assert.deepEqual(added.map(row => [row.message, row.changed]), [['[Current]', true], ['Beta changed', false], ['Moved', false], ['First words', false]]);
  assert.deepEqual([added[0].before, added[1].block], [null, null]);
  await assert.rejects(selection.selectionHistory(git, { root: repo.root, path: 'new.txt', text: 'x', start: 1, end: 1, time: 1 }), /Select the lines/u);
});

test('the parts of git log -L and the place of some lines', () => {
  const out = '\0aaa\x1fbbb ccc\x1fSolo\x1f60\x1fWords\n\nMore\n\x1e\ndiff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -2,2 +2,3 @@\n same\r\n-gone\n+came\n+also\n\\ No newline at end of file\n';
  assert.deepEqual(selection.parseLineLog(out), [{ id: 'aaa', parent: 'bbb', author: 'Solo', time: 60000, message: 'Words\n\nMore', block: { text: 'same\ncame\nalso', from: 1 }, before: { text: 'same\ngone', from: 1 } }]);
  const first = '\0ddd\x1f\x1fSolo\x1f1\x1fNew\x1e\ndiff --git a/x b/x\n--- /dev/null\n+++ b/x\n@@ -0,0 +1 @@\n+only\n';
  assert.deepEqual(selection.parseLineLog(first).map(row => [row.parent, row.block, row.before]), [[null, { text: 'only', from: 0 }, null]]);
  assert.deepEqual(selection.parseFileLog('\0a\x1f\x1fS\x1f1\x1fm\x1e\n\nb.txt\n\0c\x1f\x1fS\x1f1\x1fm\x1e\n\na.txt\n', 'b.txt').map(row => row.path), ['b.txt', 'a.txt']);
  assert.deepEqual([selection.placeOf('x\ny\nx\ny\n', 'x\ny', 3), selection.placeOf('x\ny\nx\ny\n', 'x\ny', 0), selection.placeOf('x\n', 'z', 4)], [2, 0, 4]);
});
