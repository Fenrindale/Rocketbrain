'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const source = 'shared-interaction-016.json';
const target = 'shared-interaction-target-016.json';
const key = 'rbSharedSample';
const text = ['{', '  "alpha": "' + key + '",', '  "beta": "' + key + '",', '  "gamma": "' + key + '"', '}', ''];
const timeout = 8500;
const maps = {
  Java: {
    'Alt+1': 'I003', 'Ctrl+Alt+S': 'I009', 'Ctrl+Alt+Shift+Insert': 'I039',
    'Alt+Shift+.': 'I041', 'Alt+Shift+Comma': 'I042', 'Alt+Shift+Insert': 'I085', 'Alt+Shift+G': 'I088',
    'Alt+J': 'I089', 'Ctrl+Alt+Shift+J': 'I090', 'Alt+Shift+J': 'I091',
    'Ctrl+Shift+Backspace': 'I113', 'Ctrl+Shift+R': 'I134', 'Ctrl+F3': 'I135'
  },
  Database: {
    'Alt+4': 'D003', 'Ctrl+Alt+S': 'D008', 'Ctrl+Alt+Shift+Insert': 'D036',
    'Alt+Shift+.': 'D038', 'Alt+Shift+Comma': 'D039', 'Alt+Shift+Insert': 'D082', 'Alt+Shift+G': 'D085',
    'Alt+J': 'D086', 'Ctrl+Alt+Shift+J': 'D087', 'Alt+Shift+J': 'D088',
    'Ctrl+Shift+Backspace': 'D110', 'Ctrl+Shift+R': 'D130', 'Ctrl+F3': 'D131', 'Ctrl+Shift+N': 'D132'
  }
};
const name = (mode, shortcut) => `${mode} installed editor and tools → ${shortcut}`;
const proofLabels = Object.fromEntries(Object.entries(maps).flatMap(([mode, shortcuts]) =>
  Object.entries(shortcuts).map(([shortcut, id]) => [id, name(mode, shortcut)])));
const part = (page, id) => page.locator(`[id="workbench.parts.${id}"]`);
const selectedTab = page => part(page, 'editor').getByRole('tab', { selected: true }).first();
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSharedInteraction(project) {
  fs.writeFileSync(path.join(project, source), text.join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(project, target), '{"separate": true}\n', { flag: 'wx' });
}

async function focus(page, row = 'alpha', offset) {
  const line = text.find(item => item.includes('"' + row + '"'));
  await openSqlFixture(page, source);
  await placeCursor(page, line.trim(), offset ?? line.trim().indexOf(key) + 2);
  await part(page, 'editor').locator('.monaco-editor.focused:visible').first().waitFor({ timeout });
}

async function countSelections(page, expected) {
  await part(page, 'statusbar').getByText(`${expected} selections`, { exact: false }).first().waitFor({ timeout });
}

async function occurrenceKeys(page, record) {
  await focus(page);
  await page.keyboard.press('Alt+j');
  await part(page, 'statusbar').getByText(new RegExp('\\(' + key.length + ' selected\\)')).first().waitFor({ timeout });
  await page.keyboard.press('Alt+j');
  await countSelections(page, 2);
  await page.keyboard.press('Alt+j');
  await countSelections(page, 3);
  record('Alt+J', 'Selected the word at the caret and then increased the selection count across the next two matches.');
  await page.keyboard.press('Alt+Shift+j');
  await countSelections(page, 2);
  record('Alt+Shift+J', 'Removed only the last of three simultaneous occurrence selections.');
  await focus(page);
  await page.keyboard.press('Control+Alt+Shift+j');
  await countSelections(page, 3);
  record('Ctrl+Alt+Shift+J', 'Selected all three occurrences in the fixture from the caret inside its first occurrence.');
}

async function multicursorKeys(page, record) {
  await focus(page, 'alpha', 0);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Alt+Shift+g');
  await countSelections(page, 2);
  await page.keyboard.insertText(' ');
  const exact = [text[1] + ' ', text[2] + ' ', text[3]];
  const rows = part(page, 'editor').locator('.monaco-editor.focused .view-line');
  await page.waitForFunction(lines => {
    const actual = Array.from(document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor.focused .view-line'),
      node => node.textContent.replaceAll('\u00a0', ' '));
    return lines.every(line => actual.includes(line));
  }, exact, { timeout });
  await page.keyboard.press('Control+z');
  await rows.filter({ hasText: '"alpha"' }).first().waitFor({ timeout });
  record('Alt+Shift+G', 'Inserted text at the exact end of each of the two selected rows and left the third row unchanged.');
}

async function columnMode(page, record) {
  await focus(page);
  const indicator = part(page, 'statusbar').getByText('Column Selection', { exact: false }).first();
  await page.keyboard.press('Alt+Shift+Insert');
  await indicator.waitFor({ timeout });
  await page.keyboard.press('Alt+Shift+Insert');
  await indicator.waitFor({ state: 'hidden', timeout });
  record('Alt+Shift+Insert', 'Enabled and disabled column selection, confirmed by the working status indicator.');
}

async function editorZoom(page, record) {
  await focus(page);
  const line = part(page, 'editor').locator('.monaco-editor.focused .view-line:visible').first();
  const size = () => line.evaluate(node => Number.parseFloat(getComputedStyle(node).fontSize));
  const old = await size();
  const waitFont = (reference, larger) => page.waitForFunction(({ reference, larger }) => {
    const node = document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-line');
    const actual = node && Number.parseFloat(getComputedStyle(node).fontSize);
    return larger ? actual > reference : actual === reference;
  }, { reference, larger }, { timeout });
  await page.keyboard.press('Alt+Shift+Period');
  await waitFont(old, true);
  record('Alt+Shift+.', 'Increased the measured font size of text in the active editor.');
  await page.keyboard.press('Alt+Shift+Comma');
  await waitFont(old, false);
  record('Alt+Shift+Comma', 'Returned the active editor text to its original measured font size.');
}

async function nextSelectionMatch(page, record) {
  await focus(page);
  await page.keyboard.press('Control+F3');
  await part(page, 'statusbar').getByText(new RegExp('^Ln 3, Col \\d+ \\(' + key.length + ' selected\\)$')).first().waitFor({ timeout });
  record('Ctrl+F3', 'Moved from the word under the caret to its next occurrence and selected its exact length.');
}

async function lastEdit(page, record) {
  await focus(page);
  await page.keyboard.insertText('rbLocation');
  await openSqlFixture(page, target);
  await selectedTab(page).filter({ hasText: target }).waitFor({ timeout });
  await page.keyboard.press('Control+Shift+Backspace');
  await selectedTab(page).filter({ hasText: source }).waitFor({ timeout });
  await part(page, 'statusbar').getByText(/^Ln 2, Col \d+$/).first().waitFor({ timeout });
  await page.keyboard.press('Control+z');
  record('Ctrl+Shift+Backspace', 'Returned from another file to the exact line of the most recent unsaved edit and restored the fixture.');
}

async function toolWindows(page, mode, record) {
  const label = mode === 'Java' ? 'Project' : 'Files';
  const shortcut = mode === 'Java' ? 'Alt+1' : 'Alt+4';
  await focus(page);
  await page.keyboard.press(shortcut);
  await page.waitForFunction(mode => {
    const node = document.activeElement;
    const region = node?.closest('[id="workbench.parts.sidebar"], [id="workbench.parts.auxiliarybar"]');
    if (mode === 'Java') return region?.id === 'workbench.parts.sidebar' && /\bProject\b/i.test(region.innerText);
    return region?.id === 'workbench.parts.auxiliarybar' && /\bExplorer\b/i.test(region.innerText);
  }, mode, { timeout });
  record(shortcut, `Focused the ${label} tool from the editor and verified focus inside its dock.`);
}

async function settings(page, record) {
  await focus(page);
  await page.keyboard.press('Control+Alt+s');
  const modal = page.locator('.monaco-modal-editor-block:visible');
  try {
    await page.locator('.settings-editor:visible input').first().waitFor({ timeout });
    record('Ctrl+Alt+S', 'Opened the settings editor and verified that its search control was visible.');
  } finally {
    if (await modal.isVisible()) {
      const close = modal.getByRole('button', { name: /close/i }).first();
      if (await close.isVisible()) await close.click({ timeout });
      else await page.keyboard.press('Control+F4');
      await modal.waitFor({ state: 'hidden', timeout });
    }
  }
}

async function replaceInFiles(page, record) {
  await focus(page);
  await page.keyboard.press('Control+Shift+r');
  const search = part(page, 'sidebar').locator('.search-view:visible');
  await search.getByRole('textbox', { name: /replace/i }).first().waitFor({ timeout });
  record('Ctrl+Shift+R', 'Opened the workspace search tool with the replace input expanded.');
}

async function scratchFile(page, record) {
  await focus(page);
  await page.keyboard.press('Control+Alt+Shift+Insert');
  const options = picker(page);
  await options.getByText('Plain Text', { exact: true }).first().click({ timeout });
  await selectedTab(page).filter({ hasText: /scratch/i }).waitFor({ timeout });
  record('Ctrl+Alt+Shift+Insert', 'Created a new scratch editor through the shortcut and selected Plain Text.');
}

async function findFile(page, record) {
  await focus(page);
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().waitFor({ timeout });
  await page.keyboard.insertText(target);
  await picker(page).getByText(target, { exact: true }).first().click({ timeout });
  await selectedTab(page).filter({ hasText: target }).waitFor({ timeout });
  record('Ctrl+Shift+N', 'Searched by the target file name and opened the matched workspace file.');
}

async function exerciseSharedInteraction(page, mode, step) {
  assert.ok(maps[mode]);
  const record = (shortcut, detail) => step(name(mode, shortcut), detail);
  const failures = [];
  const checks = [occurrenceKeys, multicursorKeys, columnMode, editorZoom, nextSelectionMatch, lastEdit,
    (page, record) => toolWindows(page, mode, record), settings, replaceInFiles, scratchFile];
  if (mode === 'Database') checks.push(findFile);
  for (const check of checks) {
    try { await check(page, record); }
    catch (error) { failures.push(check.name + ': ' + error.message); }
    finally { await page.keyboard.press('Escape'); }
  }
  if (failures.length) throw Error(failures.join('\n'));
}

module.exports = { seedSharedInteraction, exerciseSharedInteraction, proofLabels };
