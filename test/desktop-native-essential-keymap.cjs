'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const sqlFile = 'essential-keys.sql';
const javaFile = 'EssentialKeys.java';
const diffFile = 'KeymapDiff.txt';
const code = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => code(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const status = page => page.locator('[id="workbench.parts.statusbar"]');
const selectedTab = (page, name) => code(page).getByRole('tab', { selected: true, name });

function seedEssentialKeys(project) {
  fs.writeFileSync(path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', javaFile), [
    'package dev.rocketbrain;', '', 'final class EssentialKeys {',
    '    private static int renameCandidate(int value) { return value + 1; }',
    '    static int example() { return renameCandidate(3); }',
    '    // keymapcase', '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(project, sqlFile), [
    'select     id from transaction_probe;', 'select     19 as untouched;',
    'select missing_left from transaction_probe;', 'select missing_right from transaction_probe;', ''
  ].join('\n'), { flag: 'wx' });
  const git = args => execFileSync('git', args, { cwd: project, windowsHide: true, stdio: 'ignore' });
  git(['init', '-q', '--initial-branch=main']);
  const settingsFile = path.join(project, '.vscode', 'settings.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({ ...settings, 'git.untrackedChanges': 'hidden' }));
  const before = Array.from({ length: 17 }, (_, index) => 'fixture line ' + (index + 1));
  fs.writeFileSync(path.join(project, diffFile), before.join('\n') + '\n');
  git(['add', '--', diffFile]);
  git(['-c', 'user.name=Rocketbrain Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '-q', '-m', 'Prepare the owned keyboard comparison fixture']);
  before[2] = 'first change';
  before[12] = 'second change';
  fs.writeFileSync(path.join(project, diffFile), before.join('\n') + '\n');
}

async function searchLocal(page, text, prefix, step) {
  await lines(page).filter({ hasText: text }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+f');
  const widget = code(page).locator('.find-widget:visible').first();
  const input = widget.locator('.monaco-findInput').locator('input, textarea').first();
  await input.fill(text, { timeout: 10000 });
  await widget.getByText(/\b\d+ of \d+\b/i).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  step(prefix + ' editor → Ctrl+F', 'Opened Find in the active text editor and found the exact fixture text.');
}

async function searchWorkspace(page, text, filename, prefix, step) {
  await placeCursor(page, text, 0);
  await page.keyboard.press('Control+Shift+f');
  const search = page.locator('.search-view:visible').first();
  const input = search.locator('.search-widget textarea:visible, .search-widget input[type="text"]:visible').first();
  await input.fill(text, { timeout: 10000 });
  await page.keyboard.press('Enter');
  await search.getByText(filename, { exact: true }).first().waitFor({ timeout: 15000 });
  step(prefix + ' workspace → Ctrl+Shift+F', 'Opened workspace Find and found the exact fixture file by its contents.');
}

async function openFile(page, name) {
  const current = lines(page).first();
  if (await current.isVisible()) await current.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(name, { timeout: 10000 });
  await picker(page).getByText(name, { exact: true }).first().click({ timeout: 15000 });
  await selectedTab(page, new RegExp(name.replace('.', '\\.'))).first().waitFor({ timeout: 10000 });
}

async function selectCommentWord(page, word) {
  await lines(page).filter({ hasText: word }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText('6:8');
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await status(page).getByText('Ln 6, Col 8', { exact: true }).first().waitFor({ timeout: 10000 });
  for (let index = 0; index < word.length; index++) await page.keyboard.press('Shift+ArrowRight');
}

async function exerciseGitKeys(page, step) {
  await lines(page).filter({ hasText: 'class EssentialKeys' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+Digit0');
  const scm = page.locator('.scm-view:visible, .scm-viewlet:visible').first();
  await scm.getByText(diffFile, { exact: true }).first().click({ timeout: 15000 });
  const diff = code(page).locator('.monaco-diff-editor:visible').first();
  const modified = diff.locator('.editor.modified');
  const clickLine = text => modified.locator('.view-line:visible').getByText(text, { exact: true }).first().click({ timeout: 10000 });
  await clickLine('fixture line 1');
  step('Java workspace → Alt+0', 'Opened the source-control tool window and selected the changed file in an isolated Git repository.');
  await page.keyboard.press('F7');
  await status(page).getByText(/^Ln 3, Col /).first().waitFor({ timeout: 10000 });
  await clickLine('fixture line 17');
  await page.keyboard.press('Shift+F7');
  await status(page).getByText(/^Ln 13, Col /).first().waitFor({ timeout: 10000 });
  step('Java diff editor → F7 and Shift+F7', 'Moved from an unchanged line to the next and previous changes in the Git comparison editor.');
}

async function exerciseJavaEssentialKeys(page, step) {
  await openFile(page, javaFile);
  await searchLocal(page, 'keymapcase', 'Java', step);
  await placeCursor(page, 'example() { return renameCandidate', 'example() { return '.length);
  await page.keyboard.press('Shift+F6');
  const rename = code(page).locator('input.rename-input:visible, .rename-box input:visible').first();
  await rename.fill('renamedByShortcut', { timeout: 15000 });
  await page.keyboard.press('Enter');
  await lines(page).filter({ hasText: 'renamedByShortcut' }).nth(1).waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: 'renamedByShortcut' }).first().click();
  await page.keyboard.press('Control+z');
  await lines(page).filter({ hasText: 'renameCandidate' }).nth(1).waitFor({ timeout: 10000 });
  step('Java editor → Shift+F6', 'Renamed the private Java method and its call via JDT, then undid the edit.');

  await selectCommentWord(page, 'keymapcase');
  await page.keyboard.press('Control+Shift+u');
  await lines(page).filter({ hasText: /KEYMAPCASE/ }).first().waitFor({ timeout: 10000 });
  await selectCommentWord(page, 'KEYMAPCASE');
  await page.keyboard.press('Control+Shift+u');
  await lines(page).filter({ hasText: /keymapcase/ }).first().waitFor({ timeout: 10000 });
  await selectCommentWord(page, 'keymapcase');
  await page.keyboard.press('Control+d');
  await lines(page).filter({ hasText: /keymapcasekeymapcase/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await lines(page).filter({ hasText: /^\s*\/\/\s+keymapcase$/ }).first().waitFor({ timeout: 10000 });
  step('Java editor → Ctrl+Shift+U', 'Toggled the selected comment word to uppercase and back to lowercase.');
  step('Java editor → Ctrl+D', 'Duplicated only the selected word without adding a new line.');

  await lines(page).filter({ hasText: 'class EssentialKeys' }).first().click();
  await page.keyboard.press('Control+NumpadSubtract');
  await lines(page).filter({ hasText: 'private static int renameCandidate' }).first().waitFor({ state: 'hidden', timeout: 10000 });
  await page.keyboard.press('Control+NumpadAdd');
  await lines(page).filter({ hasText: 'private static int renameCandidate' }).first().waitFor({ timeout: 10000 });
  step('Java editor → Ctrl+NumPad -/+', 'Collapsed and expanded the same Java class using physical numpad keys.');
  await searchWorkspace(page, 'keymapcase', javaFile, 'Java', step);
  await exerciseGitKeys(page, step);
  await page.keyboard.press('Control+F4');
  await page.keyboard.press('Alt+1');
  await code(page).getByRole('tab', { name: /\bApp\.java\b/ }).first().click({ timeout: 10000 });
}

async function exerciseSqlEssentialKeys(page, step) {
  await openFile(page, sqlFile);
  await searchLocal(page, 'untouched', 'SQL', step);
  await lines(page).filter({ hasText: 'select id from transaction_probe' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Control+Alt+l');
  await page.waitForFunction(() => {
    const text = [...document.querySelectorAll('.monaco-editor .view-lines .view-line')]
      .map(line => line.textContent.replaceAll('\u00a0', ' ')).join('\n');
    return text.includes('select     19 as untouched;') && !text.includes('select     id from transaction_probe;');
  }, null, { timeout: 10000 });
  const rawSql = (await lines(page).allTextContents()).join('\n').replaceAll('\u00a0', ' ');
  assert.ok(!rawSql.includes('select     id from transaction_probe;'));
  assert.ok(rawSql.includes('select     19 as untouched;'));
  step('SQL editor → Ctrl+Alt+L', 'Formatted the selected SQL statement and left the neighboring statement byte-for-byte unchanged.');
  await lines(page).filter({ hasText: 'transaction_probe' }).first().click();
  await page.keyboard.press('Control+z');

  await lines(page).filter({ hasText: 'untouched' }).first().click({ timeout: 10000 });
  await page.keyboard.press('F2');
  await status(page).getByText(/^Ln 3, Col /).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('F2');
  await status(page).getByText(/^Ln 4, Col /).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Shift+F2');
  await status(page).getByText(/^Ln 3, Col /).first().waitFor({ timeout: 10000 });
  step('SQL editor → F2 and Shift+F2', 'Moved across the two SQL diagnostics in the current file and back to the first.');
  await page.keyboard.press('Escape');
  await searchWorkspace(page, 'missing_left', sqlFile, 'Database', step);
}

module.exports = { seedEssentialKeys, exerciseJavaEssentialKeys, exerciseSqlEssentialKeys };
