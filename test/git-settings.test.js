'use strict';

// Settings > Version Control > Git and > Confirmation on the extension side: which Git runs, what is asked before a commit, a push that is refused,
// where local changes wait, and signing (docs/desktop-05810-git-settings.md). The repositories are real ones in a temporary folder with a home of its own.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chosenGit, detectedGit, followGitProgram, gitProgram, projectKey } = require('../src/vcs/git-program');
const { DEFAULTS, OPTIONS, changeGitSettings, gitSettings, isProtectedBranch, protectedRemotes } = require('../src/vcs/git-settings');
const { createActions } = require('../src/vcs/git-log-actions');
const { createGitChecks, isOddName } = require('../src/vcs/commit-git-checks');
const { createSigning, secretKeys } = require('../src/vcs/git-signing');
const data = require('../src/vcs/git-log-data');
const shelf = require('../src/vcs/git-shelf');

const home = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rocketbrain-git-settings-')), before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
process.env.HOME = process.env.USERPROFILE = home;
fs.writeFileSync(path.join(home, '.gitconfig'), '[user]\n\tname = Ada\n\temail = ada@example.com\n[init]\n\tdefaultBranch = main\n[commit]\n\tgpgSign = false\n');
test.after(() => { for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value; fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, name, text) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = (root, name) => fs.readFileSync(path.join(root, name), 'utf8');
let made = 0;
function repository() {
  const root = path.join(home, `project-${++made}`); fs.mkdirSync(root);
  git(root, 'init', '-q'); git(root, 'config', 'core.autocrlf', 'false'); write(root, 'a.txt', 'one\ntwo\nthree\n'); git(root, 'add', '.'); git(root, 'commit', '-q', '-m', 'Start'); return root;
}
const commit = (root, name, text, message) => { write(root, name, text); git(root, 'add', '.'); git(root, 'commit', '-q', '-m', message); return git(root, 'rev-parse', 'HEAD'); };
/** A project with a remote, and somebody else who has a clone of it. */
function shared() {
  const mine = repository(), remote = path.join(home, `remote-${made}.git`), other = path.join(home, `other-${made}`);
  git(home, 'init', '-q', '--bare', remote); git(mine, 'remote', 'add', 'origin', remote); git(mine, 'push', '-q', '-u', 'origin', 'main'); git(home, 'clone', '-q', '-c', 'core.autocrlf=false', remote, other); return { mine, remote, other };
}
const using = (changes = {}) => { const settings = { ...DEFAULTS, ...changes }; return { settings, actions: createActions({ settings: () => settings }) }; };

test('the Git of a project comes before the one of all projects, and before the one that is found', () => {
  const own = process.execPath, folder = path.join(home, 'Some Project'), key = projectKey(folder);
  assert.equal(chosenGit({ own: {}, all: '', folder }), 'git');
  assert.equal(chosenGit({ own: {}, all: own, folder }), own);
  assert.equal(chosenGit({ own: { [key]: own }, all: path.join(home, 'elsewhere.exe'), folder }), own);
  // An empty choice of the project is the Git that is found; another project has none.
  assert.equal(chosenGit({ own: { [key]: '' }, all: own, folder }), 'git');
  assert.equal(chosenGit({ own: { [key]: own }, all: '', folder: path.join(home, 'Another') }), 'git');
  // No program at all: a command with arguments, a relative path.
  for (const value of ['git --version', 'bin/git', 7, null]) assert.equal(chosenGit({ own: { [key]: value }, all: value, folder }), 'git');
  if (process.platform === 'win32') assert.equal(projectKey('C:\\Work\\App\\'), 'c:/work/app');
  assert.equal(path.basename(detectedGit() ?? '').replace(/\.exe$/i, ''), 'git');
  assert.equal(detectedGit({ PATH: home }), null);
});

test('the Git that runs follows the settings', () => {
  const values = {}, heard = new Set(); let told = 0;
  const vscode = { workspace: { workspaceFolders: [{ uri: { scheme: 'file', fsPath: home } }], getConfiguration: () => ({ get: name => values[name] }), onDidChangeConfiguration: listener => { heard.add(listener); return { dispose: () => heard.delete(listener) }; } } };
  const change = (name, value) => { values[name] = value; for (const listener of heard) listener({ affectsConfiguration: key => key === `rocketbrain.git.${name}` }); };
  const following = followGitProgram(vscode, () => { told++; });
  assert.equal(gitProgram(), 'git');
  change('executablePath', process.execPath); assert.equal(gitProgram(), process.execPath); assert.equal(told, 1);
  change('executablePath', process.execPath); assert.equal(told, 1);
  change('projectExecutablePaths', { [projectKey(home)]: '' }); assert.equal(gitProgram(), 'git'); assert.equal(told, 2);
  following.dispose(); assert.equal(gitProgram(), 'git'); assert.equal(heard.size, 0);
});

test('a file that is no program is told of by its name', async () => {
  const root = repository(), file = path.join(home, 'no-git.exe'); fs.writeFileSync(file, 'nothing');
  const vscode = { workspace: { workspaceFolders: [], getConfiguration: () => ({ get: name => name === 'executablePath' ? file : undefined }) } }, following = followGitProgram(vscode);
  try { for (const work of [() => using().actions.git(root, ['status']), () => data.readRefs(root)]) await assert.rejects(work, /^(?:GitFailure|Error): Git could not be started as .*no-git\.exe\. Choose it in Settings/); } finally { following.dispose(); }
});

test('the settings have the defaults of package.json, and what does not fit counts as not set', async () => {
  const contributed = Object.assign({}, ...[require('../package.json').contributes.configuration].flat().map(part => part.properties));
  // The workbench registers those of Advanced Settings itself (desktop-advanced-settings.test.js).
  const { own } = require('./helpers/advanced-settings');
  for (const [name, [key]] of Object.entries(OPTIONS)) assert.deepEqual(contributed[key] ? contributed[key].default : own[key], DEFAULTS[name], key);
  assert.equal(contributed['rocketbrain.git.projectExecutablePaths'].scope, 'application');
  const values = { 'rocketbrain.git.updateMethod': 'octopus', 'rocketbrain.git.largeFileSize': 0, 'rocketbrain.git.protectedBranches': ['release/.*'], 'rocketbrain.vcs.confirm.update': false }, writes = [];
  const vscode = { workspace: { getConfiguration: () => ({ get: key => values[key], inspect: key => key.endsWith('dropCommits') ? { workspaceValue: true } : {}, update: async (...args) => { writes.push(args); values[args[0]] = args[1]; } }) } };
  const now = gitSettings(vscode); assert.equal(now.updateMethod, 'merge'); assert.equal(now.largeFileSize, 50); assert.deepEqual(now.protectedBranches, ['release/.*']); assert.equal(now.confirmUpdate, false);
  assert.equal((await changeGitSettings(vscode, { updateMethod: 'rebase', confirmDrop: false })).updateMethod, 'rebase');
  assert.deepEqual(writes, [['rocketbrain.git.updateMethod', 'rebase', 1], ['rocketbrain.vcs.confirm.dropCommits', false, 2]]);
  for (const changes of [{ updateMethod: 'octopus' }, { executablePath: process.execPath }, { constructor: 1 }]) await assert.rejects(changeGitSettings(vscode, changes), /no option of the Git windows/);
});

test('protected branches are names or expressions for the whole name', () => {
  const patterns = ['main', ' release/.* ', '(', 'v[0-9]+'];
  for (const name of ['main', 'release/1.0', 'v2', '(']) assert.ok(isProtectedBranch(name, patterns), name);
  for (const name of ['maintenance', 'my/main', 'old-release/1', 'v2-fix', '']) assert.ok(!isProtectedBranch(name, patterns), name);
  const refs = { remote: [{ name: 'origin/main', remote: 'origin' }, { name: 'team/fork/main', remote: 'team/fork' }, { name: 'origin/topic', remote: 'origin' }] };
  assert.deepEqual(protectedRemotes(refs, patterns).map(item => item.name), ['origin/main', 'team/fork/main']);
});

test('CRLF is asked about before anything else, unless Git changes it or an attribute says that it is meant', async () => {
  const root = repository(), { settings, actions } = using(), checks = createGitChecks({ actions, settings: () => settings });
  write(root, 'windows.txt', 'one\r\ntwo\r\n'); write(root, 'linux.txt', 'one\n'); write(root, 'data.bin', Buffer.from([0, 13, 10, 1])); write(root, 'kept.bat', 'echo\r\n'); write(root, '.gitattributes', '*.bat eol=crlf\n');
  const paths = ['windows.txt', 'linux.txt', 'data.bin', 'kept.bat', 'gone.txt'];
  assert.deepEqual(await checks.before(root, { paths }), { question: 'crlf', files: ['windows.txt'], count: 1 });
  assert.deepEqual(await checks.before(root, { paths, crlf: 'kept' }), {});
  settings.warnCrlf = false; assert.deepEqual(await checks.before(root, { paths }), {}); settings.warnCrlf = true;
  for (const value of ['true', 'input']) { git(root, 'config', 'core.autocrlf', value); assert.deepEqual(await checks.before(root, { paths }), {}, value); }
  // The answer goes to the config of the user, not to the one of the repository.
  git(root, 'config', 'core.autocrlf', 'false'); await checks.convertLineSeparators(root);
  assert.equal(git(root, 'config', '--global', '--get', 'core.autocrlf'), 'true'); assert.equal(git(root, 'config', '--local', '--get', 'core.autocrlf'), 'false'); git(root, 'config', '--global', '--unset', 'core.autocrlf');
});

test('a commit without a branch, during a rebase, of large files and of odd names is told of', async () => {
  const root = repository(), { settings, actions } = using({ largeFileSize: 1, warnCrlf: false }), checks = createGitChecks({ actions, settings: () => settings });
  write(root, 'big.bin', Buffer.alloc(3 * 1024 * 1024)); write(root, 'edge.bin', Buffer.alloc(1024 * 1024)); write(root, 'kept.psd', Buffer.alloc(2 * 1024 * 1024)); write(root, '.gitattributes', '*.psd filter=lfs diff=lfs merge=lfs -text\n');
  const { text } = await checks.before(root, { paths: ['big.bin', 'edge.bin', 'kept.psd', 'a.txt'] }); assert.match(text, /^1 large file \(3 MB\): big\.bin\./); assert.doesNotMatch(text, /edge|kept/);
  settings.warnLargeFiles = false; assert.deepEqual(await checks.before(root, { paths: ['big.bin'] }), {}); settings.warnLargeFiles = true;
  git(root, 'checkout', '-q', '--detach'); assert.match((await checks.before(root, { paths: ['a.txt'] })).text, /^HEAD is detached in /);
  settings.warnDetachedHead = false; assert.deepEqual(await checks.before(root, { paths: ['a.txt'] }), {}); settings.warnDetachedHead = true;
  git(root, 'checkout', '-q', 'main'); git(root, 'checkout', '-q', '-b', 'topic'); commit(root, 'a.txt', 'topic\n', 'Topic'); git(root, 'checkout', '-q', 'main'); commit(root, 'a.txt', 'main\n', 'Main'); git(root, 'checkout', '-q', 'topic');
  assert.throws(() => git(root, 'rebase', 'main')); assert.match((await checks.before(root, { paths: ['a.txt'] })).text, /^A rebase is running in /); git(root, 'rebase', '--abort');
  for (const name of ['aux', 'src/CON.txt', 'a:b.txt', 'dir./file', 'end ', 'what?.md', 'com1.log']) assert.ok(isOddName(name), name);
  for (const name of ['auxiliary.txt', 'src/console.txt', 'a-b.txt', '.gitignore', 'com10.log', '한글.txt']) assert.ok(!isOddName(name), name);
  assert.match((await checks.before(root, { paths: ['src/aux.txt'] })).text, /^This name does not work on every system: src\/aux\.txt\.$/);
});

test('a refused push tells so, and goes through after the commits came in by a merge or a rebase', async () => {
  for (const how of ['merge', 'rebase']) {
    const { mine, remote, other } = shared(), { actions } = using();
    const theirs = commit(other, 'theirs.txt', 'theirs\n', 'Theirs'); git(other, 'push', '-q'); commit(mine, 'mine.txt', 'mine\n', 'Mine'); write(mine, 'a.txt', 'one\ntwo\nthree\nfour\n');
    const push = async () => { const info = await actions.pushInfo(mine, { name: 'main' }); assert.equal(info.isProtected, true); return actions.push(mine, { source: info.source, branch: 'main', remote: 'origin', target: 'main', force: false, tags: null, setUpstream: false }); };
    const refused = await push(); assert.equal(refused.isRejected, true); assert.equal(refused.isCurrent, true); assert.equal(git(remote, 'rev-parse', 'main'), theirs);
    const updated = await actions.updateProject(mine, { how, from: { remote: 'origin', branch: 'main' } });
    // One commit came in: neither the merge commit nor the own commit that was written anew counts.
    assert.deepEqual([updated.ok, updated.commits, updated.files, updated.after], [true, 1, 1, theirs]); assert.equal(updated.kept, undefined);
    assert.equal(read(mine, 'a.txt'), 'one\ntwo\nthree\nfour\n'); assert.equal(git(mine, 'rev-list', '--count', '--merges', 'HEAD'), how === 'merge' ? '1' : '0');
    const log = await data.readLog(mine, await data.readRefs(mine), { branches: [`${updated.before}..${updated.after}`] }); assert.deepEqual(log.commits.map(item => item.subject), ['Theirs']);
    assert.equal((await push()).isRejected, undefined); assert.equal(git(remote, 'rev-parse', 'main'), git(mine, 'rev-parse', 'HEAD'));
  }
});

test('nothing is forced on a protected branch, and what a hook refuses is a failure', async () => {
  const { mine, remote } = shared(), { settings, actions } = using(), push = (target, force) => actions.push(mine, { source: git(mine, 'rev-parse', 'HEAD'), branch: 'main', remote: 'origin', target, force, tags: null, setUpstream: false });
  await assert.rejects(push('main', true), /main is a protected branch/); await push('topic', true);
  settings.protectedBranches = []; await push('main', true);
  write(remote, 'hooks/pre-receive', '#!/bin/sh\necho "no pushes today" >&2\nexit 1\n'); fs.chmodSync(path.join(remote, 'hooks/pre-receive'), 0o755); commit(mine, 'a.txt', 'later\n', 'Later');
  await assert.rejects(push('main', false), /no pushes today/);
});

test('a picked commit is named in the message when a protected branch of a remote has it', async () => {
  const { mine } = shared(), pushed = commit(mine, 'one.txt', '1\n', 'One'); git(mine, 'push', '-q'); const local = commit(mine, 'two.txt', '2\n', 'Two'), start = git(mine, 'rev-parse', 'HEAD~2');
  const pick = async (changes, ids) => { git(mine, 'checkout', '-q', '-B', 'topic', start); const result = await using(changes).actions.cherryPick(mine, { ids }); return { result, messages: git(mine, 'log', '--format=%B%x00', `${start}..HEAD`).split('\0').map(text => text.trim()).filter(Boolean).reverse() }; };
  const both = await pick({}, [pushed, local]); assert.equal(both.result.ok, true); assert.deepEqual(both.messages, [`One\n\n(cherry picked from commit ${pushed})`, 'Two']);
  assert.deepEqual((await pick({ cherryPickSuffix: false }, [pushed, local])).messages, ['One', 'Two']); assert.deepEqual((await pick({ protectedBranches: ['release'] }, [pushed])).messages, ['One']);
  // It stops at a conflict before the commits of the next call of Git.
  git(mine, 'checkout', '-q', '-B', 'topic', start); commit(mine, 'one.txt', 'other\n', 'Other'); const stopped = await using().actions.cherryPick(mine, { ids: [pushed, local] });
  assert.equal(stopped.ok, false); assert.deepEqual(stopped.left, [local]); assert.deepEqual(stopped.conflicts, ['one.txt']); git(mine, 'cherry-pick', '--abort');
});

test('local changes wait on the shelf or in a stash while Git needs a clean working tree', async () => {
  for (const cleanWorkingTree of ['shelve', 'stash']) {
    const root = repository(), { actions } = using({ cleanWorkingTree }), run = (args, options) => actions.git(root, args, options);
    git(root, 'checkout', '-q', '-b', 'topic'); commit(root, 'b.txt', 'topic\n', 'Topic'); git(root, 'checkout', '-q', 'main'); commit(root, 'c.txt', 'main\n', 'Main'); git(root, 'checkout', '-q', 'topic');
    write(root, 'a.txt', 'one\nTWO\nthree\n'); write(root, 'b.txt', 'topic, changed\n');
    const result = await actions.rebase(root, { onto: 'main' }); assert.equal(result.ok, true, cleanWorkingTree); assert.equal(result.kept, undefined);
    assert.equal(git(root, 'log', '-1', '--format=%s', 'HEAD~1'), 'Main'); assert.equal(read(root, 'a.txt'), 'one\nTWO\nthree\n'); assert.equal(read(root, 'b.txt'), 'topic, changed\n');
    assert.equal(git(root, 'stash', 'list'), ''); assert.deepEqual(await shelf.waiting(run, root), []); assert.deepEqual((await shelf.list(run, root)).filter(item => !item.deleted && !item.recycled), []);
  }
});

test('changes on the shelf come back when a stopped rebase ends, and stay there when they do not fit', async () => {
  const root = repository(), { actions } = using(), run = (args, options) => actions.git(root, args, options), waiting = () => shelf.waiting(run, root);
  git(root, 'checkout', '-q', '-b', 'topic'); commit(root, 'a.txt', 'topic\n', 'Topic'); git(root, 'checkout', '-q', 'main'); commit(root, 'a.txt', 'main\n', 'Main'); commit(root, 'd.txt', 'd\n', 'D'); git(root, 'checkout', '-q', 'topic'); commit(root, 'e.txt', 'e\n', 'E'); write(root, 'e.txt', 'e, changed\n');
  const stopped = await actions.rebase(root, { onto: 'main' }); assert.equal(stopped.ok, false); assert.equal(stopped.waits, true); assert.deepEqual(stopped.conflicts, ['a.txt']); assert.equal((await waiting()).length, 1);
  const aborted = await actions.abort(root); assert.equal(aborted.during, 'rebase'); assert.equal(aborted.kept, undefined); assert.equal(read(root, 'e.txt'), 'e, changed\n'); assert.deepEqual(await waiting(), []);
  await actions.rebase(root, { onto: 'main' }); write(root, 'a.txt', 'both\n'); git(root, 'add', 'a.txt'); const done = await actions.proceed(root); assert.equal(done.ok, true); assert.equal(read(root, 'e.txt'), 'e, changed\n');
  // The rebased branch has other lines where the change was made.
  git(root, 'checkout', '-q', '-f', 'main'); git(root, 'checkout', '-q', '-b', 'later'); commit(root, 'f.txt', 'f\n', 'F'); git(root, 'checkout', '-q', 'main'); commit(root, 'd.txt', 'theirs\n', 'D of main'); git(root, 'checkout', '-q', 'later'); write(root, 'd.txt', 'mine\n');
  const late = await actions.rebase(root, { onto: 'main' }); assert.equal(late.ok, true); assert.equal(late.kept?.shelf, true); assert.deepEqual(late.kept.conflicts, ['d.txt']); assert.deepEqual(await waiting(), []);
  assert.deepEqual((await shelf.list(run, root)).filter(item => !item.deleted && !item.recycled).map(item => item.files.map(file => file.path)), [['d.txt']]);
});

test('git fetch brings the tags the setting says', async () => {
  const { mine, other } = shared(); git(other, 'tag', 'v1'); git(other, 'push', '-q', 'origin', 'v1'); const tags = () => git(mine, 'tag', '--list').split(/\r?\n/).filter(Boolean);
  await using({ fetchTags: 'never' }).actions.fetch(mine); assert.deepEqual(tags(), []);
  await using({ fetchTags: 'always' }).actions.fetch(mine); assert.deepEqual(tags(), ['v1']);
  git(other, 'push', '-q', 'origin', ':refs/tags/v1'); await using({ fetchTags: 'auto' }).actions.fetch(mine); assert.deepEqual(tags(), ['v1']);
  await using({ fetchTags: 'sync' }).actions.fetch(mine); assert.deepEqual(tags(), []);
});

test('Git signs with a key that gpg has, and the config of the project keeps it', async () => {
  const output = ['sec:u:255:22:AAAABBBBCCCCDDDD:1700000000:::u:::scSC:::+:::ed25519:::0:', 'fpr:::::::::0123:', 'uid:u::::1700000000::HASH::Ada \\x3cada@example.com\\x3e::::::::::0:', 'uid:u::::1700000000::HASH::Ada at work::::::::::0:',
    'sec:e:255:22:1111222233334444:1500000000:1600000000::u:::sc:::+:::ed25519:::0:', 'uid:e::::1500000000::HASH::Expired::::::::::0:', 'sec:u:255:18:5555666677778888:1700000000:::u:::e:::+:::cv25519:::0:', ''].join('\n');
  assert.deepEqual(secretKeys(output), [{ id: 'AAAABBBBCCCCDDDD', name: 'Ada <ada@example.com>' }]);
  const root = repository(), { actions } = using(), signing = createSigning({ actions }), program = path.join(home, "gpg of Ada's.sh"); assert.deepEqual(await signing.state(root), { on: false, key: '' });
  fs.writeFileSync(program, `#!/bin/sh\ncat <<'EOF'\n${output}EOF\n`); fs.chmodSync(program, 0o755); git(root, 'config', 'gpg.program', program); assert.deepEqual((await signing.keys(root)).map(item => item.id), ['AAAABBBBCCCCDDDD']);
  await signing.set([root], { on: true, key: 'AAAABBBBCCCCDDDD' }); assert.deepEqual(await signing.state(root), { on: true, key: 'AAAABBBBCCCCDDDD' }); assert.equal(git(root, 'config', '--local', '--get', 'user.signingKey'), 'AAAABBBBCCCCDDDD');
  await assert.rejects(signing.set([root], { on: true, key: '--upload' }), /Select a key/); await signing.set([root], { on: false }); assert.equal((await signing.state(root)).on, false);
  git(root, 'config', 'gpg.format', 'ssh'); assert.equal((await signing.state(root)).format, 'ssh');
});
