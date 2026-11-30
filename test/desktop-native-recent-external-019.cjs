'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const javaFile = 'RecentExternalChangeProof.java';
const sqlFile = 'recent-external-change-proof.sql';
const anchor = 'recent-external-anchor.sql';
const proofLabels = {
  I112: 'Java external tracked change → Alt+Shift+C',
  D109: 'Database external tracked change → Alt+Shift+C'
};
const rootJava = path.join('src', 'main', 'java', 'dev', 'rocketbrain');
const fixtures = {
  Java: {
    file: javaFile, relative: path.join(rootJava, javaFile), anchor: 'App.java',
    old: 'committedJavaMarker', changed: 'outsideProcessJavaMarker',
    source: value => ['package dev.rocketbrain;', 'final class RecentExternalChangeProof {',
      '    String comparison() { return "' + value + '"; }', '}'].join('\n') + '\n'
  },
  Database: {
    file: sqlFile, relative: sqlFile, anchor,
    old: 'committedSqlMarker', changed: 'outsideProcessSqlMarker',
    source: value => "SELECT '" + value + "' AS recent_change_value;\n"
  }
};
const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))),
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: ''
};

function runGit(project, ...args) {
  return execFileSync('git', args, { cwd: project, env: gitEnv, windowsHide: true, encoding: 'utf8', stdio: 'pipe', timeout: 15000 }).trim();
}

function seedNativeExternalRecentChanges(project) {
  const existing = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: project, env: gitEnv, windowsHide: true, encoding: 'utf8', timeout: 15000
  });
  if (existing.error) throw existing.error;
  assert.equal(existing.status, 128, 'Use the fresh isolated desktop project, outside existing repositories.');
  assert.match(existing.stderr, /not a git repository/i);
  const root = fs.realpathSync(project);
  assert.ok(!fs.existsSync(path.join(root, '.git')));
  for (const fixture of Object.values(fixtures)) {
    fs.writeFileSync(path.join(root, fixture.relative), fixture.source(fixture.old), { flag: 'wx' });
  }
  fs.writeFileSync(path.join(root, anchor), 'SELECT 1 AS workspace_anchor;\n', { flag: 'wx' });
  runGit(root, 'init', '--initial-branch=main');
  runGit(root, 'config', '--local', 'user.name', 'Rocketbrain Fixture');
  runGit(root, 'config', '--local', 'user.email', 'rocketbrain-fixture@example.invalid');
  runGit(root, 'config', '--local', 'core.autocrlf', 'false');
  runGit(root, 'config', '--local', 'commit.gpgsign', 'false');
  runGit(root, 'add', '--', anchor, ...Object.values(fixtures).map(fixture => fixture.relative.split(path.sep).join('/')));
  runGit(root, 'commit', '-m', 'Owned external recent changes baseline');
  return { 'diffEditor.renderSideBySide': true, 'diffEditor.useInlineViewWhenSpaceIsLimited': false };
}

async function exerciseNativeExternalRecentChanges(page, mode, step, project) {
  const fixture = fixtures[mode];
  assert.ok(fixture, 'Choose Java or Database mode.');
  const root = fs.realpathSync(project);
  assert.equal(fs.realpathSync(runGit(root, 'rev-parse', '--show-toplevel')), root);
  assert.equal(runGit(root, 'remote'), '', 'The test repository must be completely local.');
  const currentFile = path.join(root, fixture.relative);
  assert.equal(fs.realpathSync(currentFile), currentFile);
  assert.equal(fs.readFileSync(currentFile, 'utf8'), fixture.source(fixture.old));
  const trackedBefore = runGit(root, 'rev-parse', 'HEAD');
  await openSqlFixture(page, fixture.anchor);
  const editor = page.locator('[id="workbench.parts.editor"]');
  await editor.locator('.monaco-editor .view-line:visible').first().click({ timeout: 12000 });
  assert.equal(await editor.getByRole('tab', { name: fixture.file, exact: true }).count(), 0);
  execFileSync(process.execPath, [
    '-e', 'require("node:fs").writeFileSync(process.argv[1], process.argv[2])', currentFile, fixture.source(fixture.changed)
  ], { windowsHide: true, timeout: 10000, stdio: 'pipe' });
  assert.equal(fs.readFileSync(currentFile, 'utf8'), fixture.source(fixture.changed));
  assert.match(runGit(root, 'status', '--porcelain', '--untracked-files=no'), new RegExp(fixture.file.replace('.', '\\.')));

  await page.keyboard.press('Alt+Shift+c');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Recent Changes', { exact: true }).waitFor({ timeout: 12000 });
  const choice = picker.locator('.quick-input-list .monaco-list-row').filter({ hasText: fixture.file })
    .filter({ hasText: 'Git Working Tree' }).first();
  await choice.click({ timeout: 30000 });
  const diff = editor.locator('.monaco-diff-editor:visible').first();
  const left = diff.locator('.editor.original .view-line:visible');
  const right = diff.locator('.editor.modified .view-line:visible');
  await left.filter({ hasText: fixture.old }).first().waitFor({ timeout: 12000 });
  const changed = right.filter({ hasText: fixture.changed }).first();
  await changed.click({ timeout: 12000 });
  const attemptedEdit = 'unwantedVirtualEditMarker';
  await page.keyboard.press('End');
  await page.keyboard.type(attemptedEdit);
  await changed.waitFor({ timeout: 8000 });
  assert.ok(!(await right.allTextContents()).join('\n').includes(attemptedEdit), 'The read-only snapshot accepted an editor edit.');
  assert.equal(fs.readFileSync(currentFile, 'utf8'), fixture.source(fixture.changed));
  assert.equal(runGit(root, 'rev-parse', 'HEAD'), trackedBefore);
  step(proofLabels[mode === 'Java' ? 'I112' : 'D109'],
    'Opened the committed and externally modified versions of an unopened tracked file and verified the comparison did not permit edits.');
}

module.exports = { seedNativeExternalRecentChanges, exerciseNativeExternalRecentChanges, proofLabels };
