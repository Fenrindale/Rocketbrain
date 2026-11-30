'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const name='ShortcutVariableInline.java';
const constantLine='return Bounds.CAPACITY + Bounds.CAPACITY;';
const patternLine='if (value instanceof String text) return text.length() + text.indexOf(';
const source=[
  'package dev.rocketbrain;', '',
  'final class ShortcutVariableInline {',
  '    private static final class Bounds { private static final int CAPACITY = 7 * 6; }',
  '    int constant() {',
  '        '+constantLine,
  '    }',
  '    int pattern(Object value) {',
  "        "+patternLine+"'x');",
  '        return -1;',
  '    }',
  '}', ''
];
const file=project=>path.join(project,'src','main','java','dev','rocketbrain',name);
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker=page=>page.locator('.quick-input-widget:visible').first();
const status=page=>page.locator('[id="workbench.parts.statusbar"]');
const tabName=/^ShortcutVariableInline\.java\b/;

function seedVariableInline(project) {
  fs.writeFileSync(file(project),source.join('\n'),{flag:'wx'});
}

async function moveTo(page, marker, token) {
  const row=source.findIndex(line=>line.includes(marker))+1;
  const column=source[row-1].indexOf(token)+2;
  assert.ok(row>0 && column>1);
  await lines(page).filter({hasText:marker}).first().click({timeout:12000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').waitFor({timeout:10000});
  await page.keyboard.insertText(row+':'+column);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await status(page).getByText('Ln '+row+', Col '+column,{exact:true}).first().waitFor({timeout:10000});
}

async function review(page, project, title, expected, original) {
  const disk=()=>fs.readFileSync(file(project),'utf8');
  const dialog=page.locator('.monaco-dialog-box:visible');
  const apply=dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:title}).first().waitFor({timeout:12000});
  assert.equal(disk(),source.join('\n'));
  await apply.click();
  await dialog.waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:tabName}).first().click({timeout:10000});
  await lines(page).filter({hasText:expected}).first().click({timeout:12000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:original}).first().waitFor({timeout:10000});
  assert.equal(disk(),source.join('\n'));
}

async function exerciseVariableInline(page,step,project) {
  const line=lines(page).first();
  if (await line.isVisible()) await line.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').fill(name,{timeout:10000});
  await picker(page).getByText(name,{exact:true}).first().click({timeout:12000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:tabName,selected:true}).first().waitFor({timeout:10000});
  await status(page).getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});

  const constantTitle=/Inline Java Constant.*CAPACITY.*ShortcutVariableInline\.java/;
  await moveTo(page,constantLine,'CAPACITY');
  await page.keyboard.press('Control+Alt+n');
  await picker(page).getByText('Inline this read only',{exact:true}).first().click({timeout:60000});
  await review(page,project,constantTitle,'return ((int)(42)) + Bounds.CAPACITY;',constantLine);
  await moveTo(page,constantLine,'CAPACITY');
  await page.keyboard.press('Control+Alt+n');
  await picker(page).getByText('Inline all 2 compatible reads in this file',{exact:true}).first().click({timeout:60000});
  await review(page,project,constantTitle,'return ((int)(42)) + ((int)(42));',constantLine);
  step('Java constant reads → Ctrl+Alt+N',
    'Applied and undid both reviewed scopes: one selected constant read and all compatible constant reads in the file.');

  await moveTo(page,patternLine,'text');
  await page.keyboard.press('Control+Alt+n');
  await review(page,project,/Inline Java Pattern Variable.*text.*ShortcutVariableInline\.java/,
    'if (value instanceof String) return ((java.lang.String)(value)).length() + ((java.lang.String)(value)).indexOf(',patternLine);
  step('Java pattern variable → Ctrl+Alt+N',
    'Removed one instanceof binding, replaced both attributed reads with typed casts in the preview, and restored the original in one Undo.');
}

module.exports={seedVariableInline,exerciseVariableInline};
