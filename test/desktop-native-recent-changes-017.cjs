'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const fixture = 'recent-changes-017.json';
const saved = '{"witness":"savedValue"}\n';
const proofLabels = {
  I112: 'Java unsaved workspace edit → Alt+Shift+C',
  D109: 'Database unsaved workspace edit → Alt+Shift+C'
};

function seedRecentChanges(project) {
  fs.writeFileSync(path.join(project, fixture), saved, { flag: 'wx' });
}

async function exerciseRecentChanges(page, mode, step, project) {
  const timeout = 12000;
  const input = page.locator('.quick-input-widget:visible').first();
  const editor = page.locator('[id="workbench.parts.editor"]');
  await openSqlFixture(page, fixture);
  await placeCursor(page, 'savedValue', 0);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.insertText('Dirty');
  await editor.locator('.monaco-editor .view-line').filter({ hasText: 'savedValueDirty' }).first().waitFor({ timeout });
  assert.equal(fs.readFileSync(path.join(project, fixture), 'utf8'), saved);
  await page.keyboard.press('Alt+Shift+c');
  await input.getByText('Recent Changes', { exact: true }).waitFor({ timeout });
  const row = input.locator('.quick-input-list .monaco-list-row').filter({ hasText: fixture }).filter({ hasText: 'Unsaved' }).first();
  await row.click({ timeout });
  const diff = editor.locator('.monaco-diff-editor:visible').first();
  await diff.locator('.editor.original .view-line').filter({ hasText: saved.trim() }).first().waitFor({ timeout });
  await diff.locator('.editor.modified .view-line').filter({ hasText: 'savedValueDirty' }).first().waitFor({ timeout });
  assert.equal(fs.readFileSync(path.join(project, fixture), 'utf8'), saved);
  step(proofLabels[mode === 'Java' ? 'I112' : 'D109'], 'Compared the unsaved workspace edit with the last saved text and verified that the disk contents were unchanged.');
}

module.exports = { seedRecentChanges, exerciseRecentChanges, proofLabels };
