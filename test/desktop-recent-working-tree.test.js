'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { registerRecentWorkingTreeChanges, listCommand, compareCommand } = require('../src/desktop-recent-working-tree');
const { inside } = require('../src/vcs/changelist-git');

const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: ''
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: gitEnv, windowsHide: true, encoding: 'utf8', stdio: 'pipe' }).trim();
const uriFile = file => {
  const href = pathToFileURL(file);
  return { scheme: 'file', fsPath: file, path: href.pathname, toString: () => href.href };
};
const writeExternally = (file, content) => execFileSync(process.execPath, [
  '-e', 'require("node:fs").writeFileSync(process.argv[1], process.argv[2])', file, content
], { windowsHide: true, stdio: 'pipe' });

function repoAt(directory, name, original) {
  const file = path.join(directory, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, original, { flag: 'wx' });
  git(directory, 'init', '--initial-branch=main');
  git(directory, 'config', '--local', 'user.name', 'Rocketbrain Fixture');
  git(directory, 'config', '--local', 'user.email', 'fixture@example.invalid');
  git(directory, 'config', '--local', 'commit.gpgsign', 'false');
  git(directory, 'config', '--local', 'core.autocrlf', 'false');
  git(directory, 'add', '--', name);
  git(directory, 'commit', '-m', 'Fixture baseline');
  return file;
}

function createHost(paths, gitRoots) {
  const folders = paths.map(file => ({ uri: uriFile(file) }));
  const commands = new Map(), events = [];
  let provider, changed, diff;
  const vscode = {
    Uri: { file: uriFile, from: value => value },
    workspace: {
      isTrusted: true, workspaceFolders: folders,
      getWorkspaceFolder: uri => folders.find(folder => inside(folder.uri.fsPath, uri.fsPath)),
      onDidChangeWorkspaceFolders(listener) {
        changed = listener;
        return { dispose() {} };
      },
      registerTextDocumentContentProvider(scheme, selected) {
        assert.equal(scheme, 'rocketbrain-recent-change');
        provider = selected;
        return { dispose() {} };
      }
    },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, ...args) {
        assert.equal(id, 'vscode.diff');
        diff = args;
        events.push(diff);
      }
    },
    extensions: { getExtension: () => ({
      isActive: true, exports: { getAPI: () => ({ repositories: gitRoots.map(root => ({ rootUri: uriFile(root) })) }) }
    }) }
  };
  const registration = registerRecentWorkingTreeChanges(vscode);
  return { vscode, registration, events, provider: () => provider, diff: () => diff,
    changed: () => changed(), list: () => commands.get(listCommand)(), compare: id => commands.get(compareCommand)(id) };
}

test('recent changes compares unopened, externally edited Spring and SQL files with read-only snapshots', async t => {
  const owner = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-recent-worktree-'));
  const folder = path.join(owner, 'primary'), otherRepo = path.join(owner, 'outside');
  const otherScope = path.join(otherRepo, 'open-subfolder');
  const javaName = 'src/main/java/fixture/boot/RiskPolicy.java', sqlName = 'sql/Recent Changed Query.sql';
  const javaOriginal = fs.readFileSync(path.join(__dirname, 'fixtures', 'spring-boot-app', javaName), 'utf8');
  const javaChanged = javaOriginal.replace('amount >= 100', 'amount >= 250');
  assert.notEqual(javaChanged, javaOriginal);
  const sqlOriginal = "SELECT 'committed SQL proof' AS value;\n";
  const sqlChanged = "SELECT 'external SQL proof' AS value;\n";
  let host;
  t.after(() => {
    host?.registration.dispose();
    const resolved = fs.realpathSync(owner);
    assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(resolved), /^rocketbrain-recent-worktree-[a-z0-9]+$/i);
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 5 });
  });

  const java = repoAt(folder, javaName, javaOriginal);
  fs.mkdirSync(path.join(folder, 'sql'));
  const sql = path.join(folder, sqlName);
  fs.writeFileSync(sql, sqlOriginal, { flag: 'wx' });
  const trackedLink = path.join(folder, 'linked', 'Escaped.sql');
  fs.mkdirSync(path.dirname(trackedLink));
  fs.writeFileSync(trackedLink, sqlOriginal, { flag: 'wx' });
  git(folder, 'add', '--', sqlName, 'linked/Escaped.sql');
  git(folder, 'commit', '-m', 'Track SQL fixtures');
  const external = repoAt(otherRepo, 'ShouldNotAppear.sql', sqlOriginal);
  fs.mkdirSync(otherScope);
  writeExternally(java, javaChanged);
  writeExternally(sql, sqlChanged);
  writeExternally(external, sqlChanged);
  writeExternally(path.join(otherRepo, 'Escaped.sql'), sqlChanged);
  writeExternally(path.join(folder, 'Untracked.sql'), sqlChanged);
  fs.unlinkSync(trackedLink);
  fs.rmdirSync(path.dirname(trackedLink));
  fs.symlinkSync(otherRepo, path.dirname(trackedLink), process.platform === 'win32' ? 'junction' : 'dir');

  host = createHost([folder, otherScope], [otherRepo, folder]);
  const changes = await host.list();
  assert.deepEqual(changes.map(item => item.detail).sort(), [sqlName, javaName].sort());
  const javaChange = changes.find(change => change.detail === javaName);
  const sqlChange = changes.find(change => change.detail === sqlName);
  const head = git(folder, 'rev-parse', 'HEAD');
  const index = fs.readFileSync(path.join(folder, '.git', 'index'));
  await host.compare(javaChange.id);
  const [left, right, title, options] = host.diff();
  assert.equal(left.scheme, 'rocketbrain-recent-change');
  assert.equal(right.scheme, 'rocketbrain-recent-change');
  assert.notEqual(left.path, right.path);
  assert.match(title, /^RiskPolicy\.java \(Committed ↔ Working Tree\)$/);
  assert.deepEqual(options, { preview: true });
  const provider = host.provider();
  assert.equal(provider.provideTextDocumentContent(left), javaOriginal);
  assert.equal(provider.provideTextDocumentContent(right), javaChanged);
  assert.equal(fs.readFileSync(java, 'utf8'), javaChanged);
  assert.equal(git(folder, 'rev-parse', 'HEAD'), head);
  assert.deepEqual(fs.readFileSync(path.join(folder, '.git', 'index')), index);

  writeExternally(java, javaChanged + '// another external version\n');
  assert.equal(provider.provideTextDocumentContent(right), javaChanged);
  await assert.rejects(host.compare(javaChange.id), /working tree changed/);

  await host.compare(sqlChange.id);
  const [sqlLeft, sqlRight] = host.diff();
  assert.equal(provider.provideTextDocumentContent(sqlLeft), sqlOriginal);
  assert.equal(provider.provideTextDocumentContent(sqlRight), sqlChanged);
  git(folder, 'add', '--', sqlName);
  git(folder, 'commit', '-m', 'External process also committed its SQL');
  await assert.rejects(host.compare(sqlChange.id), /working tree changed/);
  await assert.rejects(host.compare('not-issued-by-the-picker'), /working tree changed/);
  assert.equal(host.events.length, 2);
  host.changed();
  assert.match(provider.provideTextDocumentContent(sqlRight), /no longer available/);
  host.vscode.workspace.isTrusted = false;
  assert.deepEqual(await host.list(), []);
});
