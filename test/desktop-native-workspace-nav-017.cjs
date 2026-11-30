'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const source = 'navigation-witness-017.txt';
const other = 'navigation-destination-017.txt';
const title = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');
const status = page => page.locator('[id="workbench.parts.statusbar"]');
const active = (page, name) => editor(page).getByRole('tab', { name, selected: true }).first();
const timeout = 10000;
const proofLabels = {
  I114: 'Java navigation → Ctrl+Alt+Left', I115: 'Java navigation → Ctrl+Alt+Right',
  D111: 'Database navigation → Ctrl+Alt+Left', D112: 'Database navigation → Ctrl+Alt+Right',
  I118: 'Java bookmarks → F11', I119: 'Java bookmarks → Ctrl+Shift+7',
  I120: 'Java bookmarks → Ctrl+F11', I121: 'Java bookmarks → Shift+F11',
  I122: 'Java bookmarks → Ctrl+7', I123: 'Java bookmarks → Ctrl+Shift+F11'
};

function seedWorkspaceNavigation(project) {
  fs.writeFileSync(path.join(project, source), 'source marker before\nsource marker selected\nsource marker after\n', { flag: 'wx' });
  fs.writeFileSync(path.join(project, other), 'destination marker line\n', { flag: 'wx' });
}

async function verifyHistory(page, mode, step) {
  const back = mode === 'Java' ? 'I114' : 'D111';
  const forward = mode === 'Java' ? 'I115' : 'D112';
  await openSqlFixture(page, source);
  await placeCursor(page, 'source marker selected', 1);
  await openSqlFixture(page, other);
  await placeCursor(page, 'destination marker line', 2);
  await page.keyboard.press('Control+Alt+ArrowLeft');
  await active(page, source).waitFor({ timeout });
  await status(page).getByText(/^Ln 2, Col \d+$/).first().waitFor({ timeout });
  step(proofLabels[back], 'Returned from another file to the exact earlier navigation line.');
  await page.keyboard.press('Control+Alt+ArrowRight');
  await active(page, other).waitFor({ timeout });
  step(proofLabels[forward], 'Returned to the later file from the navigation stack.');
}

async function verifyBookmarks(page, step) {
  await openSqlFixture(page, source);
  const line = num => status(page).getByText(new RegExp('^Ln ' + num + ', Col \\d+$')).first().waitFor({ timeout });
  await placeCursor(page, 'source marker selected', 1);
  await page.keyboard.press('F11');
  await placeCursor(page, 'source marker before', 1);
  await page.keyboard.press('Control+Shift+Digit7');
  await page.keyboard.press('Shift+F11');
  await title(page).getByText(/^7 · .*navigation-witness-017\.txt:1$/u).first().waitFor({ timeout });
  await title(page).getByText(/navigation-witness-017\.txt:2$/u).first().click({ timeout });
  await line(2);
  step(proofLabels.I118, 'Created an anonymous bookmark at the exact second line and retrieved it.');
  step(proofLabels.I119, 'Created a distinct digit bookmark at line one.');
  step(proofLabels.I121, 'Opened all bookmarks and navigated to the selected anonymous entry.');

  await page.keyboard.press('Control+Digit7');
  await line(1);
  step(proofLabels.I122, 'Navigated directly from line two to digit bookmark 7.');
  await page.keyboard.press('Control+F11');
  await title(page).getByText('Assign Bookmark Mnemonic', { exact: true }).waitFor({ timeout });
  await title(page).getByText('A', { exact: true }).first().click({ timeout });
  await title(page).waitFor({ state: 'hidden', timeout });
  await placeCursor(page, 'source marker before', 1);
  await page.keyboard.press('Control+Shift+F11');
  await title(page).getByText('Mnemonic Bookmarks', { exact: true }).waitFor({ timeout });
  await title(page).getByText(/^A · .*navigation-witness-017\.txt:1$/u).first().waitFor({ timeout });
  if (await title(page).getByText(/navigation-witness-017\.txt:2$/u).count()) throw Error('Mnemonic listing included an anonymous bookmark.');
  step(proofLabels.I120, 'Assigned the letter A to the exact first line.');
  step(proofLabels.I123, 'Opened the mnemonic list and confirmed that the anonymous bookmark was excluded.');
  await page.keyboard.press('Escape');
}

async function exerciseWorkspaceNavigation(page, mode, step) {
  const failures = [];
  try { await verifyHistory(page, mode, step); } catch (error) { failures.push(error.message); }
  if (mode === 'Java') {
    try { await verifyBookmarks(page, step); } catch (error) { failures.push(error.message); }
  }
  if (failures.length) throw Error(failures.join('\n'));
}

module.exports = { seedWorkspaceNavigation, exerciseWorkspaceNavigation, proofLabels };
