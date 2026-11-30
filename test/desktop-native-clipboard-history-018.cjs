'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const source = 'clipboard-history-source-018.txt';
const target = 'clipboard-history-target-018.txt';
const entries = ['rbOwnedCopyAlpha', 'rbOwnedCopyBeta', 'rbOwnedCutGamma'];
const destination = 'destination marker';
const proofLabels = {
  I024: 'Java clipboard history → Ctrl+Shift+V',
  D021: 'Database clipboard history → Ctrl+Shift+V'
};
const timeout = 10000;
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();
const line = (page, text) => editor(page).locator('.monaco-editor .view-line:visible').filter({ hasText: text }).first();

function seedClipboardHistory(project) {
  fs.writeFileSync(path.join(project, source), entries.map(entry => 'before ' + entry + ' after').join('\n') + '\n', { flag: 'wx' });
  fs.writeFileSync(path.join(project, target), destination + '\n', { flag: 'wx' });
}

async function selectEntry(page, entry) {
  await placeCursor(page, entry, -1);
  for (let index = 0; index < entry.length; index++) await page.keyboard.press('Shift+ArrowRight');
  await page.locator('[id="workbench.parts.statusbar"]').getByText(new RegExp('\\(' + entry.length + ' selected\\)'))
    .first().waitFor({ timeout });
}

async function exerciseClipboardHistory(page, mode, step) {
  await openSqlFixture(page, source);
  for (const [index, entry] of entries.entries()) {
    await selectEntry(page, entry);
    const cut = index === entries.length - 1;
    await page.keyboard.press(cut ? 'Control+x' : 'Control+c');
    if (cut) await line(page, /^before\s{2}after$/u).waitFor({ timeout });
    for (let attempt = 0; attempt < 3; attempt++) {
      await editor(page).locator('.monaco-editor.focused:visible').first().waitFor({ timeout });
      await page.keyboard.press('Control+Shift+v');
      try {
        await picker(page).getByText(entry, { exact: true }).first().waitFor({ timeout: 2000 });
        break;
      } catch (error) {
        if (error.name !== 'TimeoutError' || attempt === 2) throw error;
        await page.keyboard.press('Escape');
        await picker(page).waitFor({ state: 'hidden', timeout });
      }
    }
    await page.keyboard.press('Escape');
    await picker(page).waitFor({ state: 'hidden', timeout });
  }
  await line(page, /^before\s{2}after$/u).waitFor({ timeout });
  await openSqlFixture(page, target);
  await placeCursor(page, destination, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+v');
  for (const entry of entries) await picker(page).getByText(entry, { exact: true }).first().waitFor({ timeout });
  await picker(page).getByText(entries[0], { exact: true }).first().click({ timeout });
  await line(page, destination + entries[0]).waitFor({ timeout });
  step(proofLabels[mode === 'Java' ? 'I024' : 'D021'], 'Recorded two real editor copies and one cut, then pasted the older selected item into another file.');
}

module.exports = { seedClipboardHistory, exerciseClipboardHistory, proofLabels };
