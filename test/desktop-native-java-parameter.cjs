'use strict';

const fs = require('node:fs');
const path = require('node:path');

const file = 'IntroduceParameterShortcut.java';
const text = [
  'package dev.rocketbrain;',
  '',
  'final class IntroduceParameterShortcut {',
  '    int run() { return score(9); }',
  '    private static int score(int seed) {',
  '        return 73;',
  '    }',
  '}',
  ''
].join('\n');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const modal = page => page.locator('.monaco-dialog-box:visible');

function seedIntroduceParameterShortcut(project) {
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',file),text,{flag:'wx'});
}

async function exerciseIntroduceParameterShortcut(page,step) {
  const active = lines(page).first();
  if (await active.isVisible()) await active.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:15000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await lines(page).filter({hasText:/return\s+73;/}).first().click({timeout:10000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText('6:17');
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln 6, Col 17',{exact:true}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('answer',{timeout:10000});
  await page.keyboard.press('Enter');
  const apply = modal(page).getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Introduce Java Parameter.*answer.*IntroduceParameterShortcut\.java/})
    .first().waitFor({timeout:12000});
  await apply.click({timeout:10000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:/^IntroduceParameterShortcut\.java\b/}).first().click({timeout:10000});
  await lines(page).filter({hasText:/private\s+static\s+int\s+score\(int\s+seed,\s+int\s+answer\)/}).first().waitFor({timeout:12000});
  await lines(page).filter({hasText:/return\s+score\(.*73/}).first().waitFor({timeout:10000});
  await lines(page).filter({hasText:/return\s+answer;/}).first().click({timeout:10000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:/return\s+73;/}).first().waitFor({timeout:10000});
  step('Java editor → Ctrl+Alt+P','Introduced a trailing parameter from a scalar return, verified the retained forwarding signature in the review, and restored the original method with one Undo.');
}

module.exports = { seedIntroduceParameterShortcut,exerciseIntroduceParameterShortcut };
