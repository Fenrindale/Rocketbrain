'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const filename = 'ShortcutLocalInline.java';
const tabName = /^ShortcutLocalInline\.java\b/;
const input = 'return score + score;';
const output = 'return ((int)(value + 4)) + ((int)(value + 4));';
const fixtureFile = project => path.join(project,'src','main','java','dev','rocketbrain',filename);
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');

function seedLocalInlineFixture(project) {
  fs.writeFileSync(fixtureFile(project),[
    'package dev.rocketbrain;', '', 'final class ShortcutLocalInline {', '    int sample(int value) {',
    '        int score = value + 4;', '        ' + input, '    }', '}', ''
  ].join('\n'),{flag:'wx'});
}

async function exerciseLocalInlineShortcut(page, step, project) {
  const source = fixtureFile(project);
  const before = fs.readFileSync(source,'utf8');
  const currentLine = lines(page).first();
  if (await currentLine.isVisible()) await currentLine.click({timeout:10000});
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').fill(filename,{timeout:10000});
  await picker.getByText(filename,{exact:true}).first().click({timeout:12000});
  await picker.waitFor({state:'hidden',timeout:10000});
  const tab = editor(page).getByRole('tab',{name:tabName}).first();
  const selectedTab = editor(page).getByRole('tab',{name:tabName,selected:true}).first();
  await selectedTab.waitFor({timeout:10000});
  const line = lines(page).filter({hasText:input}).first();
  await line.click({timeout:12000});
  const sourceLines = before.split(/\r?\n/);
  const returnLine = sourceLines.findIndex(text => text.trim() === input);
  assert.ok(returnLine >= 0);
  const row = returnLine + 1;
  const column = sourceLines[returnLine].indexOf('score') + 2;
  await page.keyboard.press('Control+g');
  await picker.locator('input').waitFor({timeout:10000});
  await page.keyboard.insertText(`${row}:${column}`);
  await page.keyboard.press('Enter');
  await picker.waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]')
    .getByText(`Ln ${row}, Col ${column}`,{exact:true}).waitFor({timeout:10000});

  await page.keyboard.press('Control+Alt+n');
  const dialog = page.locator('.monaco-dialog-box:visible');
  const apply = dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Inline Java Local Variable.*score.*ShortcutLocalInline\.java/})
    .first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(source,'utf8'),before);
  await apply.click();
  await dialog.waitFor({state:'hidden',timeout:10000});
  await tab.click({timeout:10000});
  await selectedTab.waitFor({timeout:10000});
  await lines(page).filter({hasText:output}).first().click({timeout:12000});
  assert.equal(await lines(page).filter({hasText:'int score = value + 4;'}).count(),0);
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:'int score = value + 4;'}).first().waitFor({timeout:10000});
  await line.waitFor({timeout:10000});
  assert.equal(fs.readFileSync(source,'utf8'),before);
  step('Java local read → Ctrl+Alt+N','Reviewed and applied the typed replacement of both bound local reads, then restored the declaration and reads with one Undo');
}

module.exports = {seedLocalInlineFixture,exerciseLocalInlineShortcut};
