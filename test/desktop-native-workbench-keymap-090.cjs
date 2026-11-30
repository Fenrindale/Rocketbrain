'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const leftFile = 'KeymapCompareLeft.txt';
const rightFile = 'KeymapCompareRight.txt';
const historyFile = 'KeymapRecentRevision.txt';
const gitFile = 'KeymapDiff.txt';
const part = (page, role) => page.locator(`[id="workbench.parts.${role}"]`);
const editor = page => part(page, 'editor');
const lines = where => where.locator('.monaco-editor .view-lines .view-line:visible');
const diffLines = pane => pane.locator('.view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const activeTab = (page, filename) => editor(page).getByRole('tab', { selected: true, name: new RegExp(filename.replace('.', '\\.')) }).first();
const diffEditor = page => editor(page).locator('.monaco-diff-editor:visible').first();

function seedNativeWorkbench090(project) {
  const settingsFile = path.join(project, '.vscode', 'settings.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({
    ...settings, 'workbench.localHistory.enabled': true, 'workbench.localHistory.mergeWindow': 1
  }));
  for (const [name, value] of [
    [leftFile, 'same first line\nowned previous value\nsame last line\n'],
    [rightFile, 'same first line\nowned replacement value\nsame last line\n'],
    [historyFile, 'owned history start\n']
  ]) {
    fs.writeFileSync(path.join(project, name), value, { flag: 'wx' });
  }
}

async function dismissMenu(page) {
  const menu = page.locator('.menubar-menu-items-holder:visible').first();
  if (await menu.isVisible()) {
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden', timeout: 4000 });
  }
}

async function openFile(page, name) {
  await dismissMenu(page);
  const auxiliaryFile = part(page, 'auxiliarybar').getByText(name, { exact: true }).first();
  const projectFile = part(page, 'sidebar').getByText(name, { exact: true }).first();
  for (const candidate of [auxiliaryFile, projectFile]) {
    if (await candidate.isVisible()) {
      await candidate.dblclick({ timeout: 10000 });
      await activeTab(page, name).waitFor({ timeout: 10000 });
      await lines(editor(page)).first().click({ timeout: 10000 });
      return;
    }
  }
  const header = part(page, 'sidebar').locator('.pane-header[aria-expanded="true"]:visible').first();
  if (await header.isVisible()) await header.focus({ timeout: 10000 });
  else await lines(editor(page)).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(name);
  await picker(page).getByText(name, { exact: true }).first().click({ timeout: 10000 });
  await activeTab(page, name).waitFor({ timeout: 10000 });
  await lines(editor(page)).first().click({ timeout: 10000 });
}

async function focusInside(page, role) {
  await page.waitForFunction(role => (
    document.getElementById('workbench.parts.' + role)?.contains(document.activeElement)
  ), role, { timeout: 10000 });
}

async function dimension(page, role, field, expected, increased = false) {
  await page.waitForFunction(({ role, field, expected, increased }) => {
    const actual = document.getElementById('workbench.parts.' + role)?.getBoundingClientRect()[field];
    return typeof actual === 'number' && (increased ? actual > expected + 8 : Math.abs(actual - expected) <= 4);
  }, { role, field, expected, increased }, { timeout: 10000 });
}

async function exerciseSwitcher(page, mode, step) {
  await openFile(page, leftFile);
  await openFile(page, rightFile);
  await editor(page).getByRole('tab', { name: /^KeymapCompareLeft\.txt\b/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.down('Control');
  try {
    await page.keyboard.press('Tab');
    const visible = picker(page);
    await visible.getByText('Switch Editor or Tool Window', { exact: true }).first().waitFor({ timeout: 10000 });
    await visible.getByText('Open Editors', { exact: true }).first().waitFor({ timeout: 10000 });
    await visible.getByText(leftFile, { exact: true }).first().waitFor({ timeout: 10000 });
    await visible.getByText(mode === 'Java' ? 'Bookmarks' : 'Database Explorer', { exact: true }).first().waitFor({ timeout: 10000 });
  } finally {
    await page.keyboard.up('Control');
  }
  await activeTab(page, leftFile).waitFor({ timeout: 10000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  step(`${mode} workspace → Ctrl+Tab`, 'Listed both editors and workbench tools while Control was held, then restored the previous editor when Control was released.');
}

async function exerciseToolDocks(page, mode, step) {
  const sidebar = part(page, 'sidebar');
  const sidebarHeader = sidebar.locator('.pane-header[aria-expanded="true"]:visible').first();
  await sidebarHeader.focus({ timeout: 10000 });
  await focusInside(page, 'sidebar');
  await lines(editor(page)).first().click({ timeout: 10000 });
  await focusInside(page, 'editor');
  await page.keyboard.press('F12');
  await focusInside(page, 'sidebar');
  step(`${mode} workspace → F12`, 'Returned keyboard focus from the editor to the last focused tool in the primary dock.');

  const sideBounds = await sidebar.boundingBox();
  assert.ok(sideBounds);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await dimension(page, 'sidebar', 'width', sideBounds.width, true);
  step(`${mode} left tool window → Ctrl+Alt+Shift+Right`, 'Increased the width of the focused left dock by moving its edge right.');
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await dimension(page, 'sidebar', 'width', sideBounds.width);
  step(`${mode} left tool window → Ctrl+Alt+Shift+Left`, 'Returned the left dock edge to its initial width.');

  const rail = page.locator('.rb-workbench-tool-rail:visible');
  const panelName = mode === 'Java' ? 'Output' : 'Database Output';
  const toolButton = rail.getByRole('button', { name: panelName, exact: true });
  if (await toolButton.getAttribute('aria-pressed') !== 'true') await toolButton.click({ timeout: 10000 });
  const panel = part(page, 'panel');
  const panelTab = panel.getByRole('tab', { name: new RegExp('^' + panelName + '\\b', 'i') }).first();
  if (await panelTab.isVisible()) await panelTab.focus({ timeout: 10000 });
  else await panel.getByText(panelName, { exact: true }).first().click({ timeout: 10000 });
  await focusInside(page, 'panel');
  const panelBounds = await panel.boundingBox();
  assert.ok(panelBounds);
  await page.keyboard.press('Control+Alt+Shift+ArrowUp');
  await dimension(page, 'panel', 'height', panelBounds.height, true);
  step(`${mode} bottom tool window → Ctrl+Alt+Shift+Up`, 'Increased the height of the focused bottom dock by raising its edge.');
  await page.keyboard.press('Control+Alt+Shift+ArrowDown');
  await dimension(page, 'panel', 'height', panelBounds.height);
  step(`${mode} bottom tool window → Ctrl+Alt+Shift+Down`, 'Returned the bottom dock edge to its initial height.');
}

async function exerciseRecentChanges(page, mode, step, project) {
  const file = path.join(project, historyFile);
  const snapshots = ['owned first saved revision', 'owned second saved revision'];
  await openFile(page, historyFile);
  for (const content of snapshots) {
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(content + '\n');
    await page.keyboard.press('Control+s');
    for (let attempt = 0; fs.readFileSync(file, 'utf8').trim() !== content && attempt < 60; attempt++) await delay(100);
    assert.equal(fs.readFileSync(file, 'utf8').trim(), content);
    await delay(1200);
  }
  await page.keyboard.press('Alt+Shift+KeyC');
  const changes = picker(page);
  await changes.getByText('Recent Changes', { exact: true }).first().waitFor({ timeout: 10000 });
  const revisions = changes.getByText(historyFile, { exact: true });
  await revisions.nth(1).waitFor({ timeout: 10000 });
  await revisions.first().click({ timeout: 10000 });
  const comparison = diffEditor(page);
  for (const content of snapshots) await comparison.getByText(content, { exact: true }).first().waitFor({ timeout: 10000 });
  step(`${mode} workspace → Alt+Shift+C`, 'Listed the two owned saved local revisions and compared the selected revision to its previous contents.');
}

async function openFocusedGitDiff(page, mode, step) {
  await openFile(page, leftFile);
  await page.keyboard.press('Alt+Digit0');
  const scm = page.locator('.scm-view:visible, .scm-viewlet:visible').first();
  const file = scm.getByText(gitFile, { exact: true }).first();
  const row = file.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " monaco-list-row ")][1]');
  await row.waitFor({ timeout: 15000 });
  await scm.locator('.monaco-list[tabindex="0"]').first().focus({ timeout: 10000 });
  await page.keyboard.press('Home');
  for (let attempt = 0; attempt < 10 && !/\bfocused\b/.test(await row.getAttribute('class') ?? ''); attempt++) {
    await page.keyboard.press('ArrowDown');
  }
  assert.match(await row.getAttribute('class'), /\bfocused\b/);
  await page.keyboard.press('Control+d');
  await activeTab(page, gitFile).waitFor({ timeout: 10000 });
  await diffEditor(page).getByText('first change', { exact: true }).first().waitFor({ timeout: 10000 });
  step(`${mode} Git changes → Ctrl+D`, 'Opened a comparison with the focused Git working-tree row using only the keyboard.');
}

async function exerciseCompareOptionsAndLeft(page, mode, step) {
  const compare = diffEditor(page);
  const modified = compare.locator('.editor.modified');
  const changed = diffLines(modified).filter({ hasText: /^\s*first\s+change\s*$/ }).first();
  await changed.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+d');
  const options = picker(page);
  await options.getByText('Side by Side', { exact: true }).first().waitFor({ timeout: 10000 });
  await options.getByText('Side by Side', { exact: true }).first().click({ timeout: 10000 });
  await editor(page).locator('.monaco-diff-editor.side-by-side:visible').first().waitFor({ timeout: 10000 });
  await changed.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+d');
  await options.getByText('Inline', { exact: true }).first().click({ timeout: 10000 });
  await editor(page).locator('.monaco-diff-editor:not(.side-by-side):visible').first().waitFor({ timeout: 10000 });
  step(`${mode} diff editor → Ctrl+Shift+D`, 'Changed the active comparison to side by side and then inline through its Diff Settings picker.');
  await changed.click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+r');
  await changed.waitFor({ state: 'hidden', timeout: 10000 });
  await diffLines(modified).filter({ hasText: /^\s*fixture\s+line\s+3\s*$/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await changed.waitFor({ timeout: 10000 });
  step(`${mode} diff editor → Ctrl+Alt+R`, 'Applied the left hunk to the editable working-tree buffer and restored it with one Undo.');
}

async function exerciseCompareRight(page, step) {
  const files = part(page, 'auxiliarybar');
  const left = files.getByText(leftFile, { exact: true }).first();
  const right = files.getByText(rightFile, { exact: true }).first();
  await left.click({ timeout: 10000 });
  await right.click({ modifiers: ['Control'], timeout: 10000 });
  await focusInside(page, 'auxiliarybar');
  await page.keyboard.press('Control+d');
  const compare = diffEditor(page);
  const original = compare.locator('.editor.original');
  const modified = compare.locator('.editor.modified');
  await diffLines(modified).filter({ hasText: /^\s*same\s+first\s+line\s*$/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+d');
  await picker(page).getByText('Side by Side', { exact: true }).first().click({ timeout: 10000 });
  await editor(page).locator('.monaco-diff-editor.side-by-side:visible').first().waitFor({ timeout: 10000 });
  const previous = /^\s*owned\s+previous\s+value\s*$/;
  const replacement = /^\s*owned\s+replacement\s+value\s*$/;
  await diffLines(original).filter({ hasText: /^\s*owned\s+(?:previous|replacement)\s+value\s*$/ }).first().waitFor({ timeout: 10000 });
  const originalPrevious = diffLines(original).filter({ hasText: previous }).first();
  const normalOrder = await originalPrevious.isVisible();
  const originalPattern = normalOrder ? previous : replacement;
  const modifiedPattern = normalOrder ? replacement : previous;
  const oldValue = diffLines(original).filter({ hasText: originalPattern }).first();
  const appliedValue = diffLines(original).filter({ hasText: modifiedPattern }).first();
  await oldValue.waitFor({ timeout: 10000 });
  await diffLines(modified).filter({ hasText: modifiedPattern }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+a');
  await oldValue.waitFor({ state: 'hidden', timeout: 10000 });
  await appliedValue.click({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await oldValue.waitFor({ timeout: 10000 });
  step('Database diff editor → Ctrl+Alt+A', 'Applied the right hunk to the original in a comparison between two owned files and restored it with Undo.');
}

module.exports = {
  seedNativeWorkbench090, exerciseSwitcher, exerciseToolDocks, exerciseRecentChanges,
  openFocusedGitDiff, exerciseCompareOptionsAndLeft, exerciseCompareRight
};
