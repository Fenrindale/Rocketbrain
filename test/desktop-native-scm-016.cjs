'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const timeout = 12000;
const fixtures = {
  incoming: 'ScmIncoming016.txt',
  commit: 'ScmCommit016.txt',
  rollback: 'ScmRollback016.txt',
  quickDiff: 'ScmNavigation016.txt',
  left: 'ScmCompareLeft016.txt',
  right: 'ScmCompareRight016.txt'
};
const firstHunk = 4;
const secondHunk = 14;
const commitMessage = 'Rocketbrain native keymap test commit';
const incomingContent = 'owned incoming revision\n';
const commitContent = 'owned key-triggered revision\n';
const pendingRollback = 'owned change to discard\n';
const ownerFile = 'rocketbrain-scm-test-owner.json';

const commonRows = {
  Java: {
    tool: 'I189', popup: 'I015', pull: 'I184', commit: 'I183', push: 'I186', rollback: 'I185',
    next: 'I187', previous: 'I188', compare: 'I192', focusOther: 'I197', applyRight: 'I196'
  },
  Database: {
    tool: 'D176', commitTool: 'D177', popup: 'D014', pull: 'D171', commit: 'D170', push: 'D173',
    rollback: 'D172', next: 'D174', previous: 'D175', compare: 'D179',
    nextDiff: 'D180', previousDiff: 'D181', focusOther: 'D184'
  }
};
const actions = {
  tool: 'SCM tool window → Alt+9',
  commitTool: 'Commit tool window → Alt+0',
  popup: 'SCM actions → Alt+Backquote',
  pull: 'SCM pull → Ctrl+T',
  commit: 'SCM commit → Ctrl+K',
  push: 'SCM push → Ctrl+Shift+K',
  rollback: 'SCM rollback → Ctrl+Alt+Z',
  next: 'working tree editor → Ctrl+Alt+Shift+Down',
  previous: 'working tree editor → Ctrl+Alt+Shift+Up',
  compare: 'Files comparison → Ctrl+D',
  nextDiff: 'diff editor → F7',
  previousDiff: 'diff editor → Shift+F7',
  focusOther: 'diff editor → Ctrl+Shift+Tab',
  applyRight: 'diff editor → Ctrl+Alt+A'
};
const label = (mode, action) => mode + ' ' + actions[action];
const proofLabels = Object.fromEntries(Object.entries(commonRows).flatMap(([mode, rows]) =>
  Object.entries(rows).map(([action, id]) => [id, label(mode, action)])));

function nativeScmEnv(env = process.env) {
  return {
    ...Object.fromEntries(Object.entries(env).filter(([key]) => !/^GIT_/i.test(key))),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'file'
  };
}

function runGit(cwd, args) {
  return spawnSync('git', args, { cwd, encoding: 'utf8', env: nativeScmEnv(), windowsHide: true, timeout });
}

function git(cwd, ...args) {
  const result = runGit(cwd, args);
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Fixture Git command failed: ' + args[0] + '\n' + result.stderr);
  return result.stdout.trim();
}

function fixturePaths(project) {
  const working = fs.realpathSync(project);
  const cwd = working + '-native-scm';
  return { working, cwd, hooks: path.join(cwd, 'empty-hooks'), bare: path.join(cwd, 'remote.git'), peer: path.join(cwd, 'peer') };
}

function configureLocalGit(cwd, hooks) {
  for (const [key, value] of Object.entries({
    'core.hooksPath': hooks,
    'user.name': 'Rocketbrain Fixture',
    'user.email': 'rocketbrain-fixture@example.invalid',
    'commit.gpgSign': 'false',
    'core.autocrlf': 'false',
    'pull.ff': 'only',
    'protocol.allow': 'never',
    'protocol.file.allow': 'always'
  })) git(cwd, 'config', '--local', key, value);
}

function numberedLines(first, second) {
  return Array.from({ length: 19 }, (_unused, index) => {
    const number = index + 1;
    if (number === firstHunk && first) return first;
    if (number === secondHunk && second) return second;
    return 'fixture context ' + number;
  }).join('\n') + '\n';
}

const originalContents = {
  incoming: 'owned original incoming file\n',
  commit: 'owned original commit file\n',
  rollback: 'owned original rollback file\n',
  quickDiff: numberedLines(),
  left: numberedLines('first left value', 'second left value'),
  right: numberedLines('first right value', 'second right value')
};
const changedNavigation = numberedLines('first working tree edit', 'second working tree edit');
const scmSettings = {
  'git.autofetch': false,
  'git.autoRepositoryDetection': false,
  'git.openRepositoryInParentFolders': 'never',
  'git.useEditorAsCommitInput': false,
  'git.postCommitCommand': 'none',
  'files.autoSave': 'off',
  'window.customMenuBarAltFocus': false,
  'window.dialogStyle': 'custom'
};

function seedNativeScmFixture(project) {
  const owned = fixturePaths(project);
  const repository = runGit(owned.working, ['rev-parse', '--show-toplevel']);
  if (repository.error) throw repository.error;
  assert.equal(repository.status, 128, 'Use a fresh workspace outside any existing Git repository.');
  assert.match(repository.stderr, /not a git repository/i);
  assert.ok(!fs.existsSync(path.join(owned.working, '.git')), 'The fixture workspace already has Git metadata.');
  assert.ok(!fs.existsSync(owned.cwd), 'The temporary Git peer directory already exists.');
  for (const name of Object.values(fixtures)) {
    assert.ok(!fs.existsSync(path.join(owned.working, name)), 'Fixture file already exists: ' + name);
  }

  fs.mkdirSync(owned.cwd);
  fs.mkdirSync(owned.hooks);
  git(owned.working, 'init', '--initial-branch=main');
  git(owned.cwd, 'init', '--bare', '--initial-branch=main', owned.bare);
  configureLocalGit(owned.working, owned.hooks);
  configureLocalGit(owned.bare, owned.hooks);
  for (const [key, name] of Object.entries(fixtures)) {
    fs.writeFileSync(path.join(owned.working, name), originalContents[key], { flag: 'wx' });
  }
  fs.appendFileSync(path.join(owned.working, '.git', 'info', 'exclude'),
    '\n*\n' + Object.values(fixtures).map(name => '!/' + name).join('\n') + '\n');
  git(owned.working, 'add', '--', ...Object.values(fixtures));
  git(owned.working, 'commit', '-m', 'Owned fixture baseline');
  git(owned.working, 'remote', 'add', 'origin', owned.bare);
  git(owned.working, 'push', '-u', 'origin', 'main');
  git(owned.cwd, 'clone', '--', owned.bare, owned.peer);
  configureLocalGit(owned.peer, owned.hooks);
  fs.writeFileSync(path.join(owned.peer, fixtures.incoming), incomingContent);
  git(owned.peer, 'add', '--', fixtures.incoming);
  git(owned.peer, 'commit', '-m', 'Owned fixture incoming change');
  git(owned.peer, 'push', 'origin', 'main');
  fs.writeFileSync(path.join(owned.cwd, ownerFile), JSON.stringify(owned), { flag: 'wx' });
  return { ...scmSettings };
}

function assertOwnedFixture(project) {
  const owned = fixturePaths(project);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(owned.cwd, ownerFile), 'utf8')), owned);
  for (const root of [owned.cwd, owned.hooks, owned.bare, owned.peer]) {
    assert.equal(fs.realpathSync(root), root, 'A fixture directory was redirected.');
  }
  assert.equal(fs.realpathSync(git(owned.working, 'rev-parse', '--show-toplevel')), owned.working);
  assert.equal(git(owned.working, 'remote'), 'origin');
  for (const args of [['remote', 'get-url', '--all', 'origin'], ['remote', 'get-url', '--push', '--all', 'origin']]) {
    assert.equal(fs.realpathSync(git(owned.working, ...args)), owned.bare);
  }
  assert.equal(git(owned.working, 'config', '--local', 'protocol.allow'), 'never');
  assert.equal(git(owned.working, 'config', '--local', 'protocol.file.allow'), 'always');
  assert.equal(fs.realpathSync(git(owned.working, 'config', '--local', 'core.hooksPath')), owned.hooks);
  assert.deepEqual(fs.readdirSync(owned.hooks), []);
  for (const name of Object.values(fixtures)) {
    assert.equal(fs.realpathSync(path.join(owned.working, name)), path.join(owned.working, name));
  }
  return owned;
}

const part = (page, name) => page.locator('[id="workbench.parts.' + name + '"]');
const editor = page => part(page, 'editor');
const scm = page => page.locator('.scm-view:visible, .scm-viewlet:visible').first();
const picker = page => page.locator('.quick-input-widget:visible').first();
const dialog = page => page.locator('.monaco-dialog-box:visible').first();
const diff = page => editor(page).locator('.monaco-diff-editor:visible').first();
const side = (page, name) => diff(page).locator('.editor.' + name);
const normal = page => editor(page).locator('.monaco-editor:visible').first();
const line = (editorPart, text) => editorPart.locator('.view-lines .view-line:visible').filter({
  hasText: new RegExp('^\\s*' + text.trim().split(/\s+/).join('\\s+') + '\\s*$')
}).first();
const row = (where, name) => where.locator('.monaco-list-row:visible').filter({
  has: where.page().getByText(name, { exact: true })
}).first();

async function waitFor(predicate, message) {
  const end = Date.now() + timeout;
  do {
    if (predicate()) return;
    await delay(100);
  } while (Date.now() < end);
  assert.fail(message);
}

async function focusDocument(page, file, text) {
  const menu = page.locator('.menubar-menu-items-holder:visible').first();
  if (await menu.isVisible()) await page.keyboard.press('Escape');
  await openSqlFixture(page, file);
  await line(normal(page), text).click({ timeout });
}

async function atLine(page, number) {
  await part(page, 'statusbar').getByText(new RegExp('^Ln ' + number + ', Col [0-9]+$')).first().waitFor({ timeout });
}

async function waitForScmFocus(page, name) {
  await row(scm(page), name).waitFor({ timeout });
  await page.waitForFunction(() => document.activeElement?.closest('.scm-view, .scm-viewlet'), undefined, { timeout });
}

async function openScm(page, key, name) {
  await page.keyboard.press(key);
  await waitForScmFocus(page, name);
}

async function exerciseTools(page, mode, step, project) {
  const { working } = assertOwnedFixture(project);
  assert.equal(git(working, 'status', '--porcelain'), '');
  fs.writeFileSync(path.join(working, fixtures.rollback), pendingRollback);
  try {
    await focusDocument(page, fixtures.left, 'fixture context 1');
    await openScm(page, 'Alt+Digit9', fixtures.rollback);
    step(label(mode, 'tool'), 'Opened the Git tool window and showed the owned working-tree change.');

    if (mode === 'Database') {
      await focusDocument(page, fixtures.left, 'fixture context 1');
      await openScm(page, 'Alt+Digit0', fixtures.rollback);
      await scm(page).locator('.scm-input:visible').first().waitFor({ timeout });
      step(label(mode, 'commitTool'), 'Opened the Git change list with its commit message editor.');
    }

    await focusDocument(page, fixtures.left, 'fixture context 1');
    await page.keyboard.press('Alt+Backquote');
    const actions = page.locator('.rb-vcs-operations-popup:visible').first();
    await actions.getByText('VCS Operations', { exact: true }).first().waitFor({ timeout });
    for (const name of ['Commit…', 'Update Project…', 'Push…', 'Open Source Control']) {
      await actions.getByText(name, { exact: true }).first().waitFor({ timeout });
    }
    await actions.getByText('Open Source Control', { exact: true }).first().click({ timeout });
    await actions.waitFor({ state: 'hidden', timeout });
    await waitForScmFocus(page, fixtures.rollback);
    step(label(mode, 'popup'), 'Opened the Git actions picker and successfully used its Source Control action.');
  } finally {
    fs.writeFileSync(path.join(working, fixtures.rollback), originalContents.rollback);
  }
}

async function exercisePull(page, mode, step, project) {
  const { working, bare } = assertOwnedFixture(project);
  const incoming = git(bare, 'rev-parse', 'refs/heads/main');
  const previous = git(working, 'rev-parse', 'HEAD');
  assert.notEqual(previous, incoming, 'The local fixture must not already contain the incoming commit.');
  assert.equal(git(working, 'status', '--porcelain'), '');
  assert.equal(fs.readFileSync(path.join(working, fixtures.incoming), 'utf8'), originalContents.incoming);
  await focusDocument(page, fixtures.incoming, originalContents.incoming);
  await page.keyboard.press('Control+t');
  await waitFor(() => git(working, 'rev-parse', 'HEAD') === incoming, 'The pull key did not advance HEAD to the local peer commit.');
  assert.equal(fs.readFileSync(path.join(working, fixtures.incoming), 'utf8'), incomingContent);
  step(label(mode, 'pull'), 'Fast-forwarded to the exact commit from the isolated local Git peer and updated its tracked file.');
}

async function exerciseCommitPush(page, mode, step, project) {
  const { working, bare } = assertOwnedFixture(project);
  assert.equal(git(working, 'status', '--porcelain'), '');
  const previous = git(bare, 'rev-parse', 'refs/heads/main');
  if (git(working, 'rev-parse', 'HEAD') !== previous) {
    git(working, 'fetch', 'origin', 'main');
    git(working, 'merge', '--ff-only', 'FETCH_HEAD');
  }
  assert.equal(git(working, 'rev-parse', 'HEAD'), previous);
  fs.writeFileSync(path.join(working, fixtures.commit), commitContent);
  git(working, 'add', '--', fixtures.commit);

  await focusDocument(page, fixtures.commit, commitContent);
  await openScm(page, 'Alt+Digit9', fixtures.commit);
  await focusDocument(page, fixtures.commit, commitContent);
  await page.keyboard.press('Control+k');
  const message = picker(page).getByPlaceholder('Message (commit on "main")', { exact: true });
  await message.waitFor({ timeout });
  await page.keyboard.insertText(commitMessage);
  await page.keyboard.press('Enter');
  await waitFor(() => git(working, 'rev-parse', 'HEAD') !== previous, 'The commit key did not create a local commit.');
  const revision = git(working, 'rev-parse', 'HEAD');
  assert.equal(git(working, 'rev-parse', 'HEAD^'), previous);
  assert.equal(git(working, 'log', '-1', '--format=%s'), commitMessage);
  assert.equal(git(working, 'diff-tree', '--no-commit-id', '--name-only', '-r', revision), fixtures.commit);
  assert.equal(git(working, 'show', 'HEAD:' + fixtures.commit), commitContent.trim());
  assert.equal(git(bare, 'rev-parse', 'refs/heads/main'), previous);
  step(label(mode, 'commit'), 'Created a local commit with the entered message and exactly one staged fixture file.');

  await focusDocument(page, fixtures.commit, commitContent);
  assertOwnedFixture(project);
  await page.keyboard.press('Control+Shift+k');
  const confirmation = dialog(page);
  await confirmation.getByText('Push commits to the configured remote?', { exact: true }).first().waitFor({ timeout });
  assert.equal(git(bare, 'rev-parse', 'refs/heads/main'), previous);
  await confirmation.getByRole('button', { name: 'Push', exact: true }).click({ timeout });
  await waitFor(() => git(bare, 'rev-parse', 'refs/heads/main') === revision, 'The push key did not publish the expected commit to the local bare Git fixture.');
  assert.equal(git(bare, 'show', 'refs/heads/main:' + fixtures.commit), commitContent.trim());
  step(label(mode, 'push'), 'Requested confirmation and pushed the exact commit to the owned local bare repository.');
}

async function exerciseRollback(page, mode, step, project) {
  const { working } = assertOwnedFixture(project);
  const target = path.join(working, fixtures.rollback);
  const unaffected = path.join(working, fixtures.quickDiff);
  assert.equal(git(working, 'status', '--porcelain'), '');
  fs.writeFileSync(target, pendingRollback);
  fs.writeFileSync(unaffected, changedNavigation);
  try {
    await focusDocument(page, fixtures.rollback, pendingRollback);
    await openScm(page, 'Alt+Digit9', fixtures.rollback);
    await row(scm(page), fixtures.quickDiff).waitFor({ timeout });
    await line(normal(page), pendingRollback).click({ timeout });
    await page.keyboard.press('Control+Alt+z');
    const confirmation = dialog(page);
    await confirmation.getByText("Are you sure you want to discard changes in '" + fixtures.rollback + "'?", { exact: true })
      .first().waitFor({ timeout });
    assert.equal(fs.readFileSync(target, 'utf8'), pendingRollback);
    await confirmation.getByRole('button', { name: 'Discard File', exact: true }).click({ timeout });
    await waitFor(() => fs.readFileSync(target, 'utf8') === originalContents.rollback, 'The rollback key did not restore the tracked file.');
    assert.equal(fs.readFileSync(unaffected, 'utf8'), changedNavigation);
    assert.equal(git(working, 'diff', '--name-only'), fixtures.quickDiff);
    await line(normal(page), originalContents.rollback).waitFor({ timeout });
    step(label(mode, 'rollback'), 'Confirmed the named tracked file, restored its original content and preserved another pending change.');
  } finally {
    fs.writeFileSync(target, originalContents.rollback);
    fs.writeFileSync(unaffected, originalContents.quickDiff);
  }
}

async function exerciseQuickDiff(page, mode, step, project) {
  const { working } = assertOwnedFixture(project);
  const target = path.join(working, fixtures.quickDiff);
  assert.equal(fs.readFileSync(target, 'utf8'), originalContents.quickDiff);
  fs.writeFileSync(target, changedNavigation);
  try {
    await focusDocument(page, fixtures.quickDiff, 'fixture context 1');
    await openScm(page, 'Alt+Digit9', fixtures.quickDiff);
    await line(normal(page), 'fixture context 1').click({ timeout });
    await atLine(page, 1);
    await page.keyboard.press('Control+Alt+Shift+ArrowDown');
    await atLine(page, firstHunk);
    await page.keyboard.press('Control+Alt+Shift+ArrowDown');
    await atLine(page, secondHunk);
    step(label(mode, 'next'), 'Moved the caret forward to both expected Git changes in the working-tree editor.');

    await page.keyboard.press('Control+Alt+Shift+ArrowUp');
    await atLine(page, firstHunk);
    step(label(mode, 'previous'), 'Moved the working-tree caret from the second Git change back to the first.');
  } finally {
    fs.writeFileSync(target, originalContents.quickDiff);
  }
}

async function waitForSideFocus(page, name) {
  await page.waitForFunction(name => [...document.querySelectorAll('.monaco-diff-editor .editor.' + name)]
    .some(pane => pane.contains(document.activeElement)), name, { timeout });
}

async function exerciseCompare(page, mode, step, project) {
  const { working } = assertOwnedFixture(project);
  assert.equal(fs.readFileSync(path.join(working, fixtures.left), 'utf8'), originalContents.left);
  assert.equal(fs.readFileSync(path.join(working, fixtures.right), 'utf8'), originalContents.right);
  await focusDocument(page, fixtures.left, 'fixture context 1');
  await page.keyboard.press('Alt+F1');
  await picker(page).getByText(mode === 'Java' ? 'Files' : 'Files View', { exact: true }).first().click({ timeout });
  const files = page.locator('.explorer-folders-view:visible').first();
  const leftRow = row(files, fixtures.left);
  const rightRow = row(files, fixtures.right);
  await leftRow.click({ timeout });
  await rightRow.click({ modifiers: ['Control'], timeout });
  assert.match(await leftRow.getAttribute('class'), /\bselected\b/);
  assert.match(await rightRow.getAttribute('class'), /\bselected\b/);

  await page.keyboard.press('Control+d');
  const original = side(page, 'original');
  const modified = side(page, 'modified');
  await line(modified, 'fixture context 1').click({ timeout });
  await page.keyboard.press('Control+Shift+d');
  await picker(page).getByText('Side by Side', { exact: true }).first().click({ timeout });
  await editor(page).locator('.monaco-diff-editor.side-by-side:visible').first().waitFor({ timeout });
  const isLeftOriginal = await line(original, 'first left value').isVisible();
  const originalValue = isLeftOriginal ? 'left value' : 'right value';
  const modifiedValue = isLeftOriginal ? 'right value' : 'left value';
  await line(original, 'first ' + originalValue).waitFor({ timeout });
  await line(modified, 'first ' + modifiedValue).waitFor({ timeout });
  step(label(mode, 'compare'), 'Compared the two selected local files and showed their distinct contents in the original and modified panes.');

  if (mode === 'Database') {
    await line(modified, 'fixture context 1').click({ timeout });
    await atLine(page, 1);
    await page.keyboard.press('F7');
    await atLine(page, firstHunk);
    await page.keyboard.press('F7');
    await atLine(page, secondHunk);
    step(label(mode, 'nextDiff'), 'Moved to each of the two nonadjacent changes in the active comparison.');
    await page.keyboard.press('Shift+F7');
    await atLine(page, firstHunk);
    step(label(mode, 'previousDiff'), 'Moved back to the first change in the active comparison.');
  }

  await line(modified, 'first ' + modifiedValue).click({ timeout });
  await waitForSideFocus(page, 'modified');
  await page.keyboard.press('Control+Shift+Tab');
  await waitForSideFocus(page, 'original');
  await page.keyboard.press('Control+Shift+Tab');
  await waitForSideFocus(page, 'modified');
  step(label(mode, 'focusOther'), 'Moved keyboard focus to the other side of the same comparison and back.');

  if (mode === 'Java') {
    const before = line(original, 'first ' + originalValue);
    const applied = line(original, 'first ' + modifiedValue);
    await page.keyboard.press('Control+Alt+a');
    await before.waitFor({ state: 'hidden', timeout });
    await line(original, 'second ' + originalValue).waitFor({ timeout });
    await applied.click({ timeout });
    await page.keyboard.press('Control+z');
    await before.waitFor({ timeout });
    assert.equal(fs.readFileSync(path.join(working, fixtures.left), 'utf8'), originalContents.left);
    assert.equal(fs.readFileSync(path.join(working, fixtures.right), 'utf8'), originalContents.right);
    step(label(mode, 'applyRight'), 'Applied only the chosen right hunk to the editable original and restored the two-file comparison with Undo.');
  }
}

const stages = { tools: exerciseTools, pull: exercisePull, 'commit-push': exerciseCommitPush,
  rollback: exerciseRollback, 'quick-diff': exerciseQuickDiff, compare: exerciseCompare };

async function exerciseNativeScm(page, mode, step, project, selection = Object.keys(stages)) {
  assert.ok(Object.hasOwn(commonRows, mode), 'Choose Java or Database mode.');
  for (const name of selection) {
    assert.ok(Object.hasOwn(stages, name), 'Unknown Git test stage: ' + name);
    await stages[name](page, mode, step, project);
  }
}

module.exports = { seedNativeScmFixture, nativeScmEnv, exerciseNativeScm, proofLabels };
