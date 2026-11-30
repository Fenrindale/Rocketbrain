'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {openSqlFixture,placeCursor}=require('./desktop-native-declaration-usage.cjs');

const filename='ShortcutEvaluatedInline.java';
const invocation='return acquire(empty).adjust(step(1), step(2));';
const source=[
  'package dev.rocketbrain;',
  'final class ShortcutEvaluatedInline {',
  '    private int bias = 5;',
  '    private static ShortcutEvaluatedInline acquire(boolean empty) { return empty ? null : new ShortcutEvaluatedInline(); }',
  '    private static int step(int mark) { return mark; }',
  '    int adjust(int first, int second) { return bias + first - second; }',
  '    static int run(boolean empty) {',
  '        '+invocation,
  '    }',
  '}', ''
].join('\n');
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>editor(page).locator('.monaco-editor .view-line:visible');
const file=project=>path.join(project,'src','main','java','dev','rocketbrain',filename);

function seedEvaluatedInline(project) {
  fs.writeFileSync(file(project),source,{flag:'wx'});
}

async function exerciseEvaluatedInline(page,step,project) {
  await openSqlFixture(page,filename);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first()
    .waitFor({timeout:70000});
  await placeCursor(page,invocation,invocation.indexOf('adjust'));
  await page.keyboard.press('Control+Alt+n');
  const dialog=page.locator('.monaco-dialog-box:visible');
  const apply=dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Inline Java Method Call.*adjust.*ShortcutEvaluatedInline\.java/})
    .first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(file(project),'utf8'),source);
  await apply.click({timeout:10000});
  await dialog.waitFor({state:'hidden',timeout:12000});
  await editor(page).getByRole('tab',{name:/^ShortcutEvaluatedInline\.java\b/}).first().click({timeout:10000});
  await lines(page).filter({hasText:'java.util.Objects.requireNonNull(rbInlineReceiver1);'}).first().click({timeout:20000});
  await page.waitForFunction(()=>{
    const view=document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-lines');
    const text=[...(view?.querySelectorAll('.view-line')||[])].map(line=>line.textContent.replaceAll('\u00a0',' ')).join('\n');
    return /rbInlineReceiver1 = acquire\(empty\);[\s\S]*rbInlineArgument1 = step\(1\);[\s\S]*rbInlineArgument2 = step\(2\);[\s\S]*java\.util\.Objects\.requireNonNull\(rbInlineReceiver1\);[\s\S]*return \(int\)\(rbInlineReceiver1\.bias/u.test(text);
  },undefined,{timeout:20000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:invocation}).first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(file(project),'utf8'),source);
  step('Java evaluated instance call → Ctrl+Alt+N',
    'Reviewed the selected instance method, applied the receiver and two ordered arguments with the original null-check timing, and restored the source in one Undo.');
}

module.exports={seedEvaluatedInline,exerciseEvaluatedInline};
