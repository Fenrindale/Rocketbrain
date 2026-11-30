'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { placeCursor, openSqlFixture } = require('./desktop-native-declaration-usage.cjs');
const { pick, capturedRun } = require('./desktop-native-db-run-configurations.cjs');

const file = 'move-file-probe-013.sql';
const binary = 'move-binary-probe-014.dat';
const bytes = Buffer.from([0, 255, 42, 13, 10]);
const fromEditor = 'move-from-editor-013';
const fromFiles = 'move-from-files-013';
const source = 'SELECT 871230 AS f6_source_probe_013;';
const namedRun = 'Moved SQL Fixture 013';
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSqlFileMove(project) {
  fs.mkdirSync(path.join(project, fromEditor));
  fs.mkdirSync(path.join(project, fromFiles));
  fs.writeFileSync(path.join(project, file), source + '\r\n', { flag: 'wx' });
  fs.writeFileSync(path.join(project, binary), bytes, { flag: 'wx' });
}

async function chooseMove(page, project, folder, previous) {
  await page.keyboard.press('F6');
  const dialog = picker(page);
  await dialog.getByText('Move SQL File', { exact: true }).waitFor({ timeout: 12000 });
  await dialog.locator('input[placeholder="Folder path"]').fill(path.join(project, folder) + path.sep);
  await dialog.getByRole('button', { name: /^(OK|Choose Destination)$/ }).first().click({ timeout: 10000 });
  const review = page.locator('.monaco-dialog-box:visible');
  await review.getByText(/Database script configurations to update: Moved SQL Fixture 013/).waitFor({ timeout: 10000 });
  await review.getByRole('button', { name: 'Move SQL File', exact: true }).click({ timeout: 10000 });
  const final = path.join(project, folder, file);
  const deadline = Date.now() + 10000;
  while (!fs.existsSync(final) && Date.now() < deadline) await delay(50);
  assert.equal(fs.existsSync(previous), false);
  assert.equal(fs.readFileSync(final, 'utf8'), source + '\r\n');
  await placeCursor(page, source, 0);
  return final;
}

async function exerciseSqlFileMove(page, step, project) {
  await openSqlFixture(page, file);
  await placeCursor(page, source, 0);
  await page.keyboard.press('Alt+Shift+F10');
  await pick(page, 'Run', '0. Edit Configurations…');
  await pick(page, 'Edit Database Script Configurations', 'New Database Script Configuration');
  await picker(page).locator('.quick-input-title').getByText('New Database Script Configuration', { exact: true }).waitFor({ timeout: 10000 });
  await picker(page).locator('input').first().fill(namedRun);
  await page.keyboard.press('Enter');
  await pick(page, 'Target Data Source / Schema');
  await pick(page, 'Script Files', 'Use Current SQL File');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });

  await placeCursor(page, source, 0);
  const first = await chooseMove(page, project, fromEditor, path.join(project, file));
  step('Database SQL editor → F6', 'Moved the saved SQL file to a different folder and preserved its bytes and reviewed run-configuration reference.');

  await page.keyboard.press('Alt+F1');
  await pick(page, 'Select In', 'Files View');
  const row = page.locator('.explorer-folders-view:visible').getByText(file, { exact: true }).first();
  await row.click({ timeout: 10000 });
  const final = await chooseMove(page, project, fromFiles, first);
  const replacement = 'SELECT 871231 AS f6_relinked_probe_013;';
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(replacement);
  await page.keyboard.press('Control+s');
  const deadline = Date.now() + 8000;
  while (!fs.readFileSync(final, 'utf8').includes(replacement) && Date.now() < deadline) await delay(75);
  assert.ok(fs.readFileSync(final, 'utf8').includes(replacement));
  await placeCursor(page, replacement, 0);
  await page.keyboard.press('Alt+Shift+F10');
  await pick(page, 'Run', namedRun);
  await capturedRun(page, 'f6_relinked_probe_013', '871231');
  step('Database Files → F6', 'Moved the selected Files row again and ran the same saved configuration against the current database. The result contained the marker written only at the new path.');

  await placeCursor(page, replacement, 0);
  await page.keyboard.press('Alt+F1');
  await pick(page, 'Select In', 'Files View');
  await page.locator('.explorer-folders-view:visible').getByText(binary, { exact: true }).first().click({ timeout: 10000 });
  await page.keyboard.press('F6');
  const dialog = picker(page);
  await dialog.getByText('Move File', { exact: true }).waitFor({ timeout: 12000 });
  await dialog.locator('input[placeholder="Folder path"]').fill(path.join(project, fromFiles) + path.sep);
  await dialog.getByRole('button', { name: /^(OK|Choose Destination)$/ }).first().click({ timeout: 10000 });
  const review = page.locator('.monaco-dialog-box:visible');
  await review.getByRole('button', { name: 'Move File', exact: true }).click({ timeout: 10000 });
  const binaryDestination = path.join(project, fromFiles, binary);
  const movedUntil = Date.now() + 10000;
  while (!fs.existsSync(binaryDestination) && Date.now() < movedUntil) await delay(50);
  assert.equal(fs.existsSync(path.join(project, binary)), false);
  assert.deepEqual(fs.readFileSync(binaryDestination), bytes);
  assert.ok(fs.existsSync(final));
  step('Database Files binary selection → F6', 'Moved the separately selected binary file and preserved its original bytes and the other active SQL file.');
}

module.exports = { seedSqlFileMove, exerciseSqlFileMove };
