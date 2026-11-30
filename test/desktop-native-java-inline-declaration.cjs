'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {openSqlFixture,placeCursor}=require('./desktop-native-declaration-usage.cjs');

const owner='DeclaredInlineRule.java';
const caller='DeclaredInlineUse.java';
const method='int combine(int first, int second)';
const chosen='acquire(true).combine(mark(1), mark(2))';
const other='acquire(false).combine(mark(3), mark(4))';
const proofLabel='Java method declaration → Ctrl+Alt+N';
const source={
  [owner]:[
    'package dev.rocketbrain;',
    'final class DeclaredInlineRule {',
    '    int bias = 5;',
    '    '+method+' { return bias + first - second; }',
    '    int combine(long first, long second) { return -1; }',
    '}', ''
  ],
  [caller]:[
    'package dev.rocketbrain;',
    'final class DeclaredInlineUse {',
    '    private DeclaredInlineRule acquire(boolean present) { return present ? new DeclaredInlineRule() : null; }',
    '    private int mark(int value) { return value; }',
    '    int selected() { return '+chosen+'; }',
    '    int retained() { return '+other+'; }',
    '    int nested(DeclaredInlineRule rules) { return Math.abs(rules.combine(1, 4)); }',
    '    int overload(DeclaredInlineRule rules) { return rules.combine(1L, 4L); }',
    '}', ''
  ]
};
const location=(project,file)=>path.join(project,'src','main','java','dev','rocketbrain',file);
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>editor(page).locator('.monaco-editor .view-lines .view-line:visible');

function seedDeclarationInline(project) {
  for (const [file,body] of Object.entries(source)) fs.writeFileSync(location(project,file),body.join('\n'),{flag:'wx'});
}

async function exerciseDeclarationInline(page,step,project) {
  await openSqlFixture(page,owner);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first()
    .waitFor({timeout:70000});
  await placeCursor(page,method,method.indexOf('combine')+1);
  await page.keyboard.press('Control+Alt+n');
  const picker=page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Inline Java Method · combine',{exact:true}).first().waitFor({timeout:60000});
  await picker.getByText(other,{exact:true}).first().waitFor({timeout:12000});
  assert.equal(await picker.getByText('rules.combine(1, 4)',{exact:true}).count(),0);
  assert.equal(await picker.getByText('rules.combine(1L, 4L)',{exact:true}).count(),0);
  await picker.getByText(chosen,{exact:true}).first().click({timeout:12000});
  const dialog=page.locator('.monaco-dialog-box:visible');
  const apply=dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:65000});
  await editor(page).getByRole('tab',{name:/Inline Java Method Call.*combine.*DeclaredInlineUse\.java/}).first()
    .waitFor({timeout:12000});
  assert.equal(fs.readFileSync(location(project,owner),'utf8'),source[owner].join('\n'));
  assert.equal(fs.readFileSync(location(project,caller),'utf8'),source[caller].join('\n'));
  await apply.click({timeout:10000});
  await dialog.waitFor({state:'hidden',timeout:12000});
  await openSqlFixture(page,caller);
  for (const label of ['rbInlineReceiver1 = acquire(true);','rbInlineArgument1 = mark(1);',
    'rbInlineArgument2 = mark(2);','java.util.Objects.requireNonNull(rbInlineReceiver1);',other]) {
    await lines(page).filter({hasText:label}).first().waitFor({timeout:15000});
  }
  await lines(page).filter({hasText:'java.util.Objects.requireNonNull(rbInlineReceiver1);'}).first().click({timeout:10000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:chosen}).first().waitFor({timeout:15000});
  await openSqlFixture(page,owner);
  await lines(page).filter({hasText:method}).first().waitFor({timeout:15000});
  assert.equal(fs.readFileSync(location(project,owner),'utf8'),source[owner].join('\n'));
  step(proofLabel,'Opened the caller picker from a declaration, previewed and inlined a single direct cross-file call, and restored it with Undo.');
}

module.exports={seedDeclarationInline,exerciseDeclarationInline,proofLabel};
