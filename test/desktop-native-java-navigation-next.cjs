'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = 'KeymapNavigationFixture.java';
const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');

function seedJavaNavigationFixture(project) {
  const folder = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', 'navigationkeys');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder,file), [
    'package dev.rocketbrain.navigationkeys;',
    '',
    'final class KeymapNavigationFixture {',
    '    void apply(boolean present) {',
    '        if (present);',
    '        try { apply(false); } catch (RuntimeException unexpected) {}',
    '    }',
    '}',
    ''
  ].join('\n'), { flag:'wx' });
}

async function exerciseJavaNavigationNext(page, step, project) {
  const appLine = lines(page).filter({ hasText: /\bclass\s+App\b/ }).first();
  const current = await appLine.isVisible() ? appLine : lines(page).first();
  if (await current.isVisible()) await current.click({ timeout:10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file, { timeout:10000 });
  await picker(page).getByText(file, { exact:true }).first().click({ timeout:12000 });
  await picker(page).waitFor({ state:'hidden',timeout:10000 });
  await lines(page).filter({ hasText:/final\s+class\s+KeymapNavigationFixture/ }).first().click({ timeout:10000 });
  await page.keyboard.press('Alt+F1');
  await picker(page).getByText('Select In', { exact:true }).first().waitFor({ timeout:10000 });
  await picker(page).getByText('Project', { exact:true }).first().click({ timeout:10000 });
  await picker(page).waitFor({ state:'hidden',timeout:10000 });
  const sidebar = page.locator('[id="workbench.parts.sidebar"]');
  const revealed = sidebar.locator('.monaco-list-row.focused.selected')
    .filter({ hasText:file }).first();
  await revealed.waitFor({ timeout:12000 });
  await sidebar.getByText('navigationkeys', { exact:true }).first().waitFor({ timeout:10000 });
  step('Java editor → Alt+F1', 'Selected the active nested source file in the Project tree, expanded its package, and focused its real row.');

  if (project) {
    await page.keyboard.press('Control+Alt+Insert');
    await picker(page).getByText('New in This Directory', { exact: true }).first().waitFor({ timeout: 10000 });
    await picker(page).getByText('Directory', { exact: true }).first().click({ timeout: 10000 });
    await picker(page).locator('input').first().fill('KeymapDirectoryWitness', { timeout: 10000 });
    await page.keyboard.press('Enter');
    const created = path.join(project,'src','main','java','dev','rocketbrain','navigationkeys','KeymapDirectoryWitness');
    await sidebar.getByText('KeymapDirectoryWitness', { exact: true }).first().waitFor({ timeout: 10000 });
    assert(fs.statSync(created).isDirectory());
    step('Java Project → Ctrl+Alt+Insert', 'Created a directory next to the focused source file in its exact package and found it in the Project tree.');
  }

  await lines(page).filter({ hasText:/catch.*RuntimeException/ }).first().click({ timeout:10000 });
  await page.keyboard.press('Control+Alt+Shift+i');
  await picker(page).getByText('Run Inspection by Name', { exact:true }).first().waitFor({ timeout:10000 });
  await picker(page).locator('input').first().fill('Empty catch block');
  await picker(page).getByText('Empty catch block', { exact:true }).first().click({ timeout:10000 });
  await picker(page).getByText('Java Inspection Scope', { exact:true }).first().waitFor({ timeout:10000 });
  await picker(page).getByText('Current File', { exact:true }).first().click({ timeout:10000 });
  await picker(page).getByText(/Empty catch block · 1 findings in 1 saved Java files/).first().waitFor({ timeout:15000 });
  assert.equal(await picker(page).getByText('Empty if statement', { exact:true }).count(),0);
  await picker(page).getByText('Empty catch block', { exact:true }).first().click({ timeout:10000 });
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/^Ln 6, Col /).first().waitFor({ timeout:10000 });
  step('Java editor → Ctrl+Alt+Shift+I', 'Selected Empty catch block by name, inspected only the active saved Java file, and navigated to the sole finding.');
}

module.exports = { seedJavaNavigationFixture, exerciseJavaNavigationNext };
