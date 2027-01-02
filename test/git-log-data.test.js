'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');
const data = require('../src/vcs/git-log-data');
const { createGraph, connectFiltered } = require('../src/vcs/git-log-graph');
const { createActions } = require('../src/vcs/git-log-actions');

const { repository } = require('./helpers/git-repository');
const id = text => text.padEnd(40, '0');
const list = text => text.trim().split('\n').map(line => { const [name, ...parents] = line.trim().split(/\s+/); return { id: id(name), parents: parents.map(id) }; });

test('the graph packs every row from the left and puts the lines of a remote head first', () => {
  // The history of the recorded project: a search branch from main, a merge of a login branch, a cleanup branch on the remote.
  const commits = list(`5e2 5e1
    5e1 e0
    e0 f5 102
    c1 f5
    f5 f4
    f4 f3
    102 101
    101 f2
    f3 f2
    f2 f1
    f1`);
  const graph = createGraph(commits, { headRank: name => name === id('c1') ? 1 : 3 });
  const rows = graph.rows(0, commits.length - 1);
  assert.deepEqual(rows.map(row => row.place), [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0]);
  const lines = row => rows[row].lines.map(line => `${line.a}-${line.b}`).sort();
  assert.deepEqual([lines(2), lines(3), lines(4), lines(8)], [['0-1', '0-2'], ['0-0', '1-0', '2-1'], ['0-0', '1-1'], ['0-0', '1-0']]);
  assert.deepEqual([rows[2].width, rows[3].width, rows[4].width], [2, 3, 2.5]);
  assert.deepEqual([graph.parentRow(2), graph.childRow(4)], [4, 3]);
  // A part of the rows is laid out like the whole.
  assert.deepEqual(graph.rows(3, 5), rows.slice(3, 6));
});

test('a line over thirty rows long shows its two ends with arrows until Long Edges is on', () => {
  const names = Array.from({ length: 40 }, (_, index) => 'a' + (39 - index).toString(16).padStart(2, '0'));
  const commits = names.map((name, index) => ({ id: id(name), parents: index + 1 < names.length ? [id(names[index + 1])] : [] }));
  commits[0].parents.push(commits[39].id);
  const graph = createGraph(commits);
  const rows = graph.rows(0, 39);
  assert.deepEqual(rows[1].lines.filter(line => line.arrow).map(line => [line.a, line.arrow]), [[1, 'down']]);
  assert.deepEqual(rows[38].lines.filter(line => line.arrow).map(line => [line.a, line.arrow]), [[1, 'up']]);
  assert.deepEqual(rows[20].lines.map(line => [line.a, line.b]), [[0, 0]]);
  assert.equal(graph.usualWidth(), 1);
  const full = graph.rows(0, 39, { longEdges: true });
  assert.equal(full[20].lines.length, 2);
  assert.equal(full[1].lines.filter(line => line.arrow).length, 1);
});

test('a filtered list hangs each commit on the nearest listed one before it', () => {
  const commits = list(`e d
    d c b
    c a
    b a
    a`);
  const shown = connectFiltered(commits, new Set([id('e'), id('b'), id('a')]));
  assert.deepEqual(shown.map(item => [item.id[0], item.parents.map(name => name[0]), item.gaps]),
    [['e', ['a', 'b'], [true, true]], ['b', ['a'], [false]], ['a', [], []]]);
});

test('the log reads branches, tags, filters and details from a real repository', async t => {
  const item = await repository(t), { root, git, commit } = item;
  const first = await commit('First files', { 'src/App.java': 'class App {}\n', 'web/index.html': '<p></p>\n' });
  git('tag', 'v1.0');
  git('checkout', '-q', '-b', 'feature/login');
  const login = await commit('Login page\n\nSee the second line.', { 'web/login.html': '<form>\n' }, 'Alpha Kim <alpha@example.invalid>');
  git('checkout', '-q', 'main');
  const second = await commit('Change the app', { 'src/App.java': 'class App { int a; }\n' });
  item.tick(); git('merge', '-q', '--no-ff', '-m', "Merge branch 'feature/login'", 'feature/login');
  const refs = await data.readRefs(root);
  assert.deepEqual([refs.branch, refs.head, refs.local.map(branch => [branch.name, branch.current]), refs.tags.map(tag => tag.name), refs.remote],
    ['main', git('rev-parse', 'HEAD'), [['feature/login', false], ['main', true]], ['v1.0'], []]);
  const subjects = async (filters, options) => (await data.readLog(root, refs, filters, options)).commits.map(value => value.subject);
  assert.deepEqual(await subjects(), ["Merge branch 'feature/login'", 'Change the app', 'Login page', 'First files']);
  assert.deepEqual(await subjects({ text: 'SECOND LINE' }), ['Login page']);
  assert.deepEqual(await subjects({ text: 'SECOND LINE', matchCase: true }), []);
  assert.deepEqual(await subjects({ text: 'app|files', regex: true }), ['Change the app', 'First files']);
  assert.deepEqual(await subjects({ text: second.slice(0, 9) }), ['Change the app']);
  await assert.rejects(data.readLog(root, refs, { text: '(', regex: true }), /not complete/);
  assert.deepEqual(await subjects({ users: ['alpha'] }), ['Login page']);
  assert.deepEqual(await subjects({ branches: ['feature/login'] }), ['Login page', 'First files']);
  assert.deepEqual(await subjects({ branches: ['v1.0'] }), ['First files']);
  assert.deepEqual(await subjects({ branches: ['feature/login..main'] }), ["Merge branch 'feature/login'", 'Change the app']);
  assert.deepEqual(await subjects({ paths: ['web'] }), ['Login page', 'First files']);
  assert.deepEqual(await subjects({ after: '2026-01-02T00:03:00Z' }), ["Merge branch 'feature/login'", 'Change the app']);
  assert.deepEqual(await subjects({ branches: ['main'] }, { firstParent: true }), ["Merge branch 'feature/login'", 'Change the app', 'First files']);
  assert.deepEqual(await subjects({}, { noMerges: true }), ['Change the app', 'Login page', 'First files']);
  const [details] = await data.readDetails(root, [login]);
  assert.deepEqual([details.author, details.message, details.files], ['Alpha Kim', 'Login page\n\nSee the second line.', [{ status: 'A', path: 'web/login.html' }]]);
  assert.equal((await data.readDetails(root, [first]))[0].files.length, 2);
  const [merge] = await data.readDetails(root, [refs.head]), [parents] = await data.readDetails(root, [refs.head], { toParents: true });
  assert.deepEqual([merge.files, parents.parentFiles.map(side => side.files.map(file => file.path))], [[], [['web/login.html'], ['src/App.java']]]);
  assert.deepEqual(await data.branchesWith(root, login), { names: ['main', 'feature/login'], head: true });
  const both = await data.readDetails(root, [first, refs.head]);
  assert.deepEqual([both.map(commit => commit.id), await data.readDetails(root, [])], [[first, refs.head], []]);
  await assert.rejects(data.readDetails(root, ['--all']), /Select a commit/);
  const line = await data.readLine(root, first);
  assert.deepEqual([line[0].id, line.at(-1).id, line.length, line.find(commit => commit.id === login).message], [first, refs.head, 4, 'Login page\n\nSee the second line.']);
  assert.ok((await data.reachable(root, refs)).has(login));
  git('checkout', '-q', '--orphan', 'empty');
  git('branch', '-D', 'main', 'feature/login'); git('tag', '-d', 'v1.0');
  assert.deepEqual((await data.readLog(root, await data.readRefs(root))).commits, []);
});

test('branch and tag actions change the repository and tell how to take them back', async t => {
  const item = await repository(t), { root, git, commit } = item, seen = [];
  const actions = createActions({ report: entry => seen.push(entry) });
  await commit('One', { 'a.txt': '1\n' });
  await actions.newBranch(root, { name: 'feature/x', from: 'main', checkout: true });
  assert.equal(await actions.currentBranch(root), 'feature/x');
  const own = await commit('Two', { 'b.txt': '2\n' });
  await assert.rejects(actions.newBranch(root, { name: 'bad name', from: 'main' }), /Invalid branch name/);
  await assert.rejects(actions.newBranch(root, { name: '--force', from: 'main' }), /Invalid branch name/);
  await assert.rejects(actions.checkout(root, { kind: 'commit', name: '--help' }), /Select a commit/);
  await actions.checkout(root, { kind: 'local', name: 'main' });
  const gone = await actions.deleteBranch(root, { name: 'feature/x' });
  assert.deepEqual([gone.commit, gone.discarded], [own, true]);
  await actions.restoreBranch(root, gone);
  await actions.renameBranch(root, { name: 'feature/x', to: 'feature/y' });
  assert.equal(git('rev-parse', 'feature/y'), own);
  assert.deepEqual([(await actions.merge(root, { name: 'feature/y' })).ok, git('rev-parse', 'HEAD')], [true, own]);
  assert.equal((await actions.merge(root, { name: 'feature/y' })).nothing, true);
  assert.equal((await actions.deleteBranch(root, { name: 'feature/y' })).discarded, false);
  await actions.newTag(root, { name: 'v1', commit: own, message: 'First release' });
  const tag = await actions.deleteTag(root, { name: 'v1' });
  await actions.restoreTag(root, tag);
  assert.equal(git('cat-file', '-t', 'v1'), 'tag');
  await actions.checkout(root, { kind: 'tag', name: 'v1' });
  assert.equal(await actions.currentBranch(root), null);
  assert.ok(seen.some(entry => entry.args[0] === 'merge' && entry.root === root && entry.code === 0));
  assert.ok(!seen.some(entry => entry.args[0] === 'rev-parse'), 'questions stay out of the console');
});

test('history actions rewrite a plain line of commits and stop at a merge or at local changes', async t => {
  const item = await repository(t), { root, git, commit } = item, actions = createActions();
  const subjects = () => git('log', '--format=%s').split('\n');
  await commit('One', { 'a.txt': '1\n' });
  const two = await commit('Two', { 'b.txt': '2\n' }), three = await commit('Three', { 'c.txt': '3\n' }), four = await commit('Four', { 'd.txt': '4\n' });
  await actions.reword(root, { id: four, message: "It's four\n\n# not a comment" });
  assert.equal(git('log', '-1', '--format=%B'), "It's four\n\n# not a comment");
  await actions.reword(root, { id: three, message: 'The "third" one\n\nwith a body' });
  assert.deepEqual(subjects(), ["It's four", 'The "third" one', 'Two', 'One']);
  const third = git('rev-parse', 'HEAD~1'), tip = git('rev-parse', 'HEAD');
  const dropped = await actions.drop(root, { ids: [third] });
  assert.deepEqual([subjects(), dropped.before], [["It's four", 'Two', 'One'], tip]);
  await actions.moveBack(root, { from: dropped.after, to: dropped.before });
  assert.equal(subjects().length, 4);
  await actions.squash(root, { ids: [tip, two], message: 'Two and four' });
  assert.deepEqual(subjects(), ['The "third" one', 'Two and four', 'One']);
  assert.deepEqual(git('show', '--name-only', '--format=', 'HEAD~1').split('\n'), ['b.txt', 'd.txt']);
  const [a, b] = [git('rev-parse', 'HEAD~1'), git('rev-parse', 'HEAD')];
  await actions.rebaseFrom(root, { id: a, steps: [{ action: 'pick', id: b }, { action: 'pick', id: a, message: 'Last' }] });
  assert.deepEqual(subjects(), ['Last', 'The "third" one', 'One']);
  const undone = await actions.undoCommit(root, { id: git('rev-parse', 'HEAD') });
  assert.deepEqual([undone.message, git('diff', '--cached', '--name-only').split('\n')], ['Last', ['b.txt', 'd.txt']]);
  await assert.rejects(actions.drop(root, { ids: [git('rev-parse', 'HEAD')] }), /local changes/);
  git('commit', '-q', '-m', 'Again');
  const picked = git('rev-parse', 'HEAD');
  await actions.revert(root, { ids: [picked] });
  assert.equal(subjects()[0], 'Revert "Again"');
  await actions.cherryPick(root, { ids: [picked] });
  assert.equal(subjects()[0], 'Again');
  git('checkout', '-q', '-b', 'side', 'HEAD~2'); await commit('Side', { 'e.txt': '5\n' }); git('checkout', '-q', 'main'); item.tick(); git('merge', '-q', '--no-edit', 'side');
  await assert.rejects(actions.drop(root, { ids: [git('rev-parse', 'HEAD~2')] }), /contain a merge/);
  await actions.reset(root, { id: 'HEAD~1', mode: 'hard' });
  assert.equal(subjects()[0], 'Again');
});

test('conflicts are an answer with the files, and the action goes on or is taken back', async t => {
  const { root, git, commit, read } = await repository(t), actions = createActions();
  await commit('One', { 'a.txt': 'one\n' });
  git('checkout', '-q', '-b', 'other'); const theirs = await commit('Theirs', { 'a.txt': 'theirs\n' });
  git('checkout', '-q', 'main'); await commit('Ours', { 'a.txt': 'ours\n' });
  const merge = await actions.merge(root, { name: 'other' });
  assert.deepEqual([merge.ok, merge.conflicts, merge.during], [false, ['a.txt'], 'merge']);
  await actions.abort(root);
  assert.equal(await actions.state(root), null);
  const picked = await actions.cherryPick(root, { ids: [theirs] });
  assert.deepEqual([picked.ok, picked.during], [false, 'cherry-pick']);
  await fs.writeFile(path.join(root, 'a.txt'), 'both\n'); git('add', 'a.txt');
  assert.equal((await actions.proceed(root)).ok, true);
  assert.deepEqual([await actions.state(root), await read('a.txt'), git('log', '-1', '--format=%s')], [null, 'both\n', 'Theirs']);
});

test('remotes, push, fetch and update work with a second repository', async t => {
  const item = await repository(t), { folder, root, git, commit } = item, actions = createActions();
  const bare = path.join(folder, 'remote.git');
  git('init', '-q', '--bare', '-b', 'main', bare);
  const one = await commit('One', { 'a.txt': '1\n' });
  await actions.addRemote(root, { name: 'origin', url: bare, fetch: false });
  assert.deepEqual(await actions.remotes(root), [{ name: 'origin', url: bare }]);
  let info = await actions.pushInfo(root, {});
  assert.deepEqual([info.branch, info.remote, info.target, info.isNew], ['main', 'origin', 'main', true]);
  await actions.push(root, { source: one, branch: 'main', remote: 'origin', target: 'main', setUpstream: true });
  info = await actions.pushInfo(root, {});
  assert.deepEqual([info.isNew, info.tracked], [false, 'origin']);
  const two = await commit('Two', { 'a.txt': '2\n' });
  assert.deepEqual((await data.readRefs(root)).local.map(branch => [branch.upstream, branch.ahead, branch.behind]), [['origin/main', 1, 0]]);
  await actions.push(root, { source: two, branch: 'main', remote: 'origin', target: 'main' });
  await actions.reset(root, { id: one, mode: 'hard' });
  assert.deepEqual(await actions.update(root, { names: ['main'] }), { ok: true, count: 1, changed: 1 });
  assert.equal(git('rev-parse', 'HEAD'), two);
  await actions.newBranch(root, { name: 'side', from: 'main', checkout: false });
  await assert.rejects(actions.update(root, { names: ['side'] }), /Tracked branch is not configured for 'side'/);
  await actions.push(root, { source: two, branch: 'side', remote: 'origin', target: 'side', setUpstream: true });
  await actions.deleteBranch(root, { name: 'side' });
  assert.deepEqual(await actions.checkout(root, { kind: 'remote', name: 'origin/side' }), { name: 'side' });
  await actions.checkout(root, { kind: 'local', name: 'main' });
  await actions.deleteRemoteBranch(root, { name: 'origin/side' });
  assert.deepEqual((await data.readRefs(root)).remote.map(branch => branch.name), ['origin/main']);
  assert.deepEqual(await actions.fetch(root), { count: 1 });
  await actions.editRemote(root, { name: 'origin', to: 'upstream', url: bare, fetch: false });
  assert.deepEqual((await data.readRefs(root)).remotes, ['upstream']);
  await actions.removeRemote(root, { name: 'upstream' });
  assert.deepEqual(await actions.remotes(root), []);
  await actions.addWorktree(root, { folder: path.join(folder, 'second'), from: 'main', branch: 'tree' });
  assert.equal(await actions.currentBranch(path.join(folder, 'second')), 'tree');
  assert.match(await actions.patch(root, { ids: [two] }), /^Subject: \[PATCH\] Two/m);
});

test('the Pull…, Merge… and Stash Changes… actions take only known options that go together', async t => {
  const item = await repository(t), { root, git, commit } = item, actions = createActions();
  await commit('One', { 'a.txt': '1\n' });
  git('checkout', '-q', '-b', 'side'); await commit('Side', { 'b.txt': 'b\n' }); git('checkout', '-q', 'main');
  await assert.rejects(actions.mergeWith(root, { name: 'side', options: ['--no-ff', '--squash'] }), /--no-ff does not go with --squash/);
  await assert.rejects(actions.mergeWith(root, { name: 'side', options: ['--strategy=ours'] }), /Unknown option/);
  await assert.rejects(actions.mergeWith(root, { name: 'side', options: ['-m'], message: ' ' }), /Enter the message/);
  await assert.rejects(actions.pullWith(root, { remote: 'origin', branch: 'main', options: ['--rebase', '--squash'] }), /--rebase does not go with --squash/);
  await assert.rejects(actions.pullWith(root, { remote: 'nowhere', branch: 'main', options: [] }), /There is no remote nowhere/);
  const result = await actions.mergeWith(root, { name: 'side', options: ['--squash'] });
  assert.deepEqual([result.ok, result.nothing, git('diff', '--cached', '--name-only')], [true, true, 'b.txt']);
  assert.deepEqual(await actions.stash(root, { message: 'Squashed side', keepIndex: false, untracked: false }), { stashed: true });
  assert.deepEqual(await actions.stash(root, {}), { stashed: false });
  assert.equal(git('stash', 'list'), 'stash@{0}: On main: Squashed side');
});

test('the Rebase… action takes known options, a base or --root, and --onto', async t => {
  const item = await repository(t), { root, git, commit } = item, actions = createActions();
  const first = await commit('One', { 'a.txt': '1\n' });
  const second = await commit('Two', { 'a.txt': '2\n' });
  git('checkout', '-q', '-b', 'side', first); await commit('Side', { 'b.txt': 'b\n' }); git('checkout', '-q', 'main');
  await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options: ['--exec=x'] }), /Unknown option/);
  // --interactive needs the steps of Rebasing Commits (test/git-commit-changes.test.js).
  await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options: ['--interactive'] }), /There is no commit to rebase/);
  await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options: ['--autosquash', '--no-autosquash'] }), /--autosquash does not go with --no-autosquash/);
  await assert.rejects(actions.rebaseWith(root, { upstream: 'nowhere', options: [] }), /Can't find nowhere/);
  const result = await actions.rebaseWith(root, { upstream: 'main', branch: 'side', options: ['--keep-empty'] });
  assert.deepEqual([result.ok, result.branch, git('rev-parse', 'side^'), git('rev-parse', 'main')], [true, 'side', second, second]);
  // --onto moves the commits after the old base: Side alone goes onto One.
  await actions.rebaseWith(root, { upstream: 'main', onto: first, branch: 'side', options: [] });
  assert.equal(git('rev-parse', 'side^'), first);
});
