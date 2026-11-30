'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const javaFixture = 'InspectionScopeUnopened.java';
const sqlFixture = 'inspection-scope-unopened.sql';
const proofLabels = {
  I149: 'Java workspace compiler inspection → Ctrl+Alt+Shift+I',
  D141: 'Database workspace SQL inspection → Ctrl+Alt+Shift+I'
};

function seedJavaWorkspaceInspection(project) {
  const file = path.join(project, 'src/main/java/dev/rocketbrain', javaFixture);
  fs.writeFileSync(file, [
    'package dev.rocketbrain;',
    'class InspectionScopeUnopened {',
    '    String retainedWarning(String value) {',
    '        return (String) value;',
    '    }',
    '    void unrelatedWarning(boolean present) { if (present); }',
    '}'
  ].join('\n') + '\n', { flag: 'wx' });
}

function seedSqlWorkspaceInspection(project) {
  const directory = path.join(project, 'inspection-queries');
  fs.mkdirSync(directory);
  fs.writeFileSync(path.join(directory, sqlFixture), [
    'SELECT keymap_unknown_alias.id, probe.keymap_missing_column',
    'FROM transaction_probe AS probe;',
    ''
  ].join('\n'), { flag: 'wx' });
}

const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');

async function choose(page, title, value) {
  await picker(page).getByText(title, { exact: true }).first().waitFor({ timeout: 25000 });
  await picker(page).getByText(value, { exact: true }).first().click({ timeout: 10000 });
}

async function exerciseJavaWorkspaceInspection(page, step, project) {
  await openSqlFixture(page, 'App.java');
  await editor(page).locator('.view-line:visible').filter({ hasText: 'class App' }).first().click({ timeout: 10000 });
  assert.equal(await editor(page).getByRole('tab', { name: javaFixture }).count(), 0);
  await page.keyboard.press('Control+Alt+Shift+i');
  await choose(page, 'Run Inspection by Name', 'Redundant cast');
  await choose(page, 'Java Inspection Scope', path.basename(project));
  const result = picker(page);
  await result.getByText(/^Redundant cast\s+·\s+1 findings in \d+ saved Java files/).first().waitFor({ timeout: 60000 });
  await result.getByText(javaFixture + ':4', { exact: true }).first().click({ timeout: 10000 });
  await editor(page).getByRole('tab', { name: javaFixture, selected: true }).waitFor({ timeout: 10000 });
  await editor(page).locator('.view-line:visible').filter({ hasText: /return\s+\(String\)\s+value/ }).first().waitFor({ timeout: 10000 });
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/^Ln 4, Col \d+(?: \(\d+ selected\))?$/).first().waitFor({ timeout: 10000 });
  step(proofLabels.I149, 'Ran Redundant cast on the imported Java project and opened the exact cast in an unopened source file.');
}

async function exerciseSqlWorkspaceInspection(page, step, project) {
  await openSqlFixture(page, 'essential-keys.sql');
  await editor(page).locator('.monaco-editor .view-line:visible').first().click({ timeout: 10000 });
  await page.mouse.move(1, 1);
  assert.equal(await editor(page).getByRole('tab', { name: sqlFixture }).count(), 0);
  await page.keyboard.press('Control+Alt+Shift+i');
  await choose(page, 'Run SQL Inspection by Name', 'Unknown relation alias');
  await choose(page, 'SQL Inspection Scope', 'Workspace Folder · ' + path.basename(project));
  const result = picker(page);
  await result.getByText(/^Unknown relation alias\s+·\s+1 findings in \d+ SQL files/).first().waitFor({ timeout: 25000 });
  const finding = result.getByText('Unknown relation alias keymap_unknown_alias.', { exact: true }).first();
  await finding.click({ timeout: 10000 });
  await editor(page).getByRole('tab', { name: sqlFixture, selected: true }).waitFor({ timeout: 10000 });
  await editor(page).locator('.view-line:visible').filter({ hasText: /keymap_unknown_alias\.id/ }).first().waitFor({ timeout: 10000 });
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/^Ln 1, Col \d+(?: \(\d+ selected\))?$/).first().waitFor({ timeout: 10000 });
  step(proofLabels.D141, 'Ran the named alias inspection against the live catalog and opened the exact alias in an unopened workspace SQL file.');
}

module.exports = { seedJavaWorkspaceInspection, seedSqlWorkspaceInspection, exerciseJavaWorkspaceInspection, exerciseSqlWorkspaceInspection, proofLabels };
