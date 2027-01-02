'use strict';

// The rows of Advanced Settings that keep a list short, and those of Git (docs/desktop-05950-advanced-settings-limits.md): what each value does in the
// part that reads it. The page itself is in desktop-advanced-settings.test.js.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { createActions } = require('../src/vcs/git-log-actions');
const { DEFAULTS, certificateFlags } = require('../src/vcs/git-settings');
const { addToLog, logEntries } = require('../src/http/records');
const { createTemporaryRunConfigurations } = require('../src/java/temporary-run-configurations');

const program = name => ({ projectUri: 'file:///shop', mainClass: `shop.${name}`, projectName: 'shop', name });

test('temporary run configurations stay as many as the setting says, now and at the next start', () => {
  let limit = 2, kept; const state = { get: () => kept, update: async (_, rows) => { kept = rows; } }, store = createTemporaryRunConfigurations(state, { limit: () => limit }), names = made => made.list().map(row => row.name);
  for (const name of ['One', 'Two', 'Three']) store.record(program(name)); assert.deepEqual(names(store), ['Three', 'Two']);
  limit = 4; for (const name of ['Four', 'Five', 'Six']) store.record(program(name)); assert.deepEqual(names(store), ['Six', 'Five', 'Four', 'Three']); limit = 1; assert.deepEqual(names(createTemporaryRunConfigurations(state, { limit: () => limit })), ['Six']);
  for (const wrong of [undefined, 0, -1, 2.5, 'many']) { const other = createTemporaryRunConfigurations(null, { limit: () => wrong }); for (let at = 0; at < 7; at++) other.record(program(`P${at}`)); assert.equal(other.list().length, 5, `${wrong}`); }
});

test('the log of the HTTP client keeps so many requests', () => {
  const entry = at => `GET http://localhost/${at}\n\n<> ${at}.json`; let text = ''; for (let at = 0; at < 6; at++) text = addToLog(text, entry(at), 3);
  assert.deepEqual(logEntries(text).map(item => /localhost\/(\d+)/u.exec(item)[1]), ['5', '4', '3']); let usual = ''; for (let at = 0; at < 60; at++) usual = addToLog(usual, entry(at)); assert.equal(logEntries(usual).length, 50);
});

test('Git trusts what Windows trusts only on Windows and only when it is told to', () => {
  assert.deepEqual(certificateFlags({ windowsCertificates: true }, 'win32'), ['-c', 'http.sslBackend=schannel']); assert.deepEqual(certificateFlags({ windowsCertificates: true }, 'linux'), []); assert.deepEqual(certificateFlags(DEFAULTS, 'win32'), []);
});

/** A repository with one commit and its remote, which is a folder beside it. */
async function repository(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-advanced-git-'))); t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/iu.test(name))), HOME: root, USERPROFILE: root, GIT_CONFIG_NOSYSTEM: '1' }, git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const remote = path.join(root, 'remote.git'), work = path.join(root, 'work'), other = path.join(root, 'other'); git(root, 'init', '--bare', '-b', 'main', remote); git(root, 'init', '-b', 'main', work);
  const own = folder => { for (const [key, value] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(folder, 'config', key, value); }; own(work);
  const commit = async (folder, text) => { await fs.writeFile(path.join(folder, 'a.txt'), text); git(folder, 'add', '.'); git(folder, 'commit', '-m', text); }; await commit(work, 'one'); git(work, 'remote', 'add', 'origin', remote); git(work, 'push', '-u', 'origin', 'main:topic');
  git(root, 'clone', '-b', 'topic', remote, other); own(other); return { git, work, other, commit, remote };
}

test('a safe Force Push leaves commits alone that were never fetched, and the other one takes their place', async t => {
  const { git, work, other, commit, remote } = await repository(t); await commit(other, 'of somebody else'); git(other, 'push', 'origin', 'topic'); const theirs = git(remote, 'rev-parse', 'topic'); await commit(work, 'two'); const source = git(work, 'rev-parse', 'HEAD');
  let settings = { ...DEFAULTS }; const actions = createActions({ settings: () => settings }), push = () => actions.push(work, { source, branch: 'main', remote: 'origin', target: 'topic', force: true, tags: null });
  await assert.rejects(push()); assert.equal(git(remote, 'rev-parse', 'topic'), theirs); settings = { ...settings, safeForcePush: false }; await push(); assert.equal(git(remote, 'rev-parse', 'topic'), source);
  // A protected branch is not overwritten in either way.
  await assert.rejects(actions.push(work, { source, branch: 'main', remote: 'origin', target: 'main', force: true, tags: null }), /protected branch/u);
});

test('commits run the hooks of the repository, or go without them', async t => {
  const { git, work } = await repository(t), hook = path.join(work, '.git', 'hooks', 'pre-commit'); await fs.mkdir(path.dirname(hook), { recursive: true }); await fs.writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  let settings = { ...DEFAULTS }; const actions = createActions({ settings: () => settings }), send = message => actions.commitFiles(work, { paths: ['a.txt'], message }); await fs.writeFile(path.join(work, 'a.txt'), 'changed');
  await assert.rejects(send('stopped')); assert.equal(git(work, 'log', '-1', '--format=%s'), 'one'); settings = { ...settings, skipHooks: true }; await send('made'); assert.equal(git(work, 'log', '-1', '--format=%s'), 'made');
});

test('the name of a branch is cleaned with the sign that is chosen', async () => {
  const { gitCleanBranchName: clean } = new Function(`${await workbenchBundle("export { gitCleanBranchName } from './rocketbrainGitDialogs';")}; return made;`)();
  assert.equal(clean('fix the login', '-'), 'fix-the-login'); assert.equal(clean('fix the login', '_'), 'fix_the_login'); assert.equal(clean('fix the login', ''), 'fixthelogin'); assert.equal(clean('a: b?*[c]^~\\d', '-'), 'a-b-c]-d');
  assert.equal(clean('feature/one..two@{3}', '-'), 'feature/one-two-3}'); assert.equal(clean('feature//one', '-'), 'feature/one'); assert.equal(clean('-first', '-'), 'first'); assert.equal(clean('기능 하나', '-'), '기능-하나');
  const typed = (text, symbol) => [...text].reduce((name, sign) => clean(name + sign, symbol), ''); assert.deepEqual([typed('fix: the  login', '_'), typed('fix: the login', '-'), typed('a b', '$'), typed('a  b', '('), typed('one--two', '-')], ['fix_the_login', 'fix-the-login', 'a$b', 'a(b', 'one--two']);
  assert.equal(clean('a b', ' '), 'a-b', 'a sign that Git refuses stands for nothing'); assert.equal(clean('release-1.2', '-'), 'release-1.2');
});
