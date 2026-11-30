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
const outsideCaller='CrossFileInlineCaller.java';
const outsideOwner='CrossFileInlineOwner.java';
const outsideInvocation='return receiver.calculate(mark());';
const outsideSources={
  [outsideCaller]:[
    'package dev.rocketbrain;',
    'final class CrossFileInlineCaller {',
    '    static int mark() { return 8; }',
    '    int read(CrossFileInlineOwner receiver) {',
    '        '+outsideInvocation,
    '    }',
    '}', ''
  ].join('\n'),
  [outsideOwner]:[
    'package dev.rocketbrain;',
    'final class CrossFileInlineOwner {',
    '    int offset = 7;',
    '    int calculate(int number) { return offset + number * 3; }',
    '}', ''
  ].join('\n')
};
const constructorFile='ShortcutConstructorInline.java';
const construction='return new Packet(next());';
const constructorSource=[
  'package dev.rocketbrain;',
  'final class ShortcutConstructorInline {',
  '    static final class Packet {',
  '        final int number;',
  '        Packet(int number) { this(number, "tag"); }',
  '        Packet(int number, String label) { this.number = number + label.length(); }',
  '    }',
  '    private static int next() { return 7; }',
  '    static Packet run() {',
  '        '+construction,
  '    }',
  '}', ''
].join('\n');
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>editor(page).locator('.monaco-editor .view-line:visible');
const file=project=>path.join(project,'src','main','java','dev','rocketbrain',filename);

function seedEvaluatedInline(project) {
  fs.writeFileSync(file(project),source,{flag:'wx'});
}

function seedConstructorInline(project) {
  const target=path.join(path.dirname(file(project)),constructorFile);
  fs.writeFileSync(target,constructorSource,{flag:'wx'});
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
    const text=[...(view?.querySelectorAll('.view-line')||[])].map(line=>line.textContent).join('\n').replaceAll('\u00a0',' ');
    return /rbInlineReceiver1 = acquire\(empty\);[\s\S]*rbInlineArgument1 = step\(1\);[\s\S]*rbInlineArgument2 = step\(2\);[\s\S]*java\.util\.Objects\.requireNonNull\(rbInlineReceiver1\);[\s\S]*return \(int\)\(rbInlineReceiver1\.bias/u.test(text);
  },undefined,{timeout:20000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:invocation}).first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(file(project),'utf8'),source);
  step('Java evaluated instance call → Ctrl+Alt+N',
    'Reviewed the selected instance method, applied the receiver and two ordered arguments with the original null-check timing, and restored the source in one Undo.');
}

async function exerciseConstructorInline(page,step,project) {
  await openSqlFixture(page,constructorFile);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first()
    .waitFor({timeout:70000});
  await placeCursor(page,construction,construction.indexOf('Packet'));
  await page.keyboard.press('Control+Alt+n');
  const dialog=page.locator('.monaco-dialog-box:visible');
  const apply=dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  const target=path.join(path.dirname(file(project)),constructorFile);
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Inline Java Constructor.*Packet.*ShortcutConstructorInline\.java/})
    .first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(target,'utf8'),constructorSource);
  await apply.click({timeout:10000});
  await dialog.waitFor({state:'hidden',timeout:12000});
  await editor(page).getByRole('tab',{name:/^ShortcutConstructorInline\.java\b/}).first().click({timeout:10000});
  await lines(page).filter({hasText:'return new Packet(((int)(next())), "tag");'}).first().click({timeout:15000});
  assert.equal(await lines(page).filter({hasText:'Packet(int number) { this(number, "tag"); }'}).count(),1);
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:construction}).first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(target,'utf8'),constructorSource);
  step('Java delegated constructor → Ctrl+Alt+N',
    'Reviewed the direct construction with its forwarded argument and exact default, kept the original overload, and restored the call with Undo.');
}

function seedCrossFileInline(project) {
  for (const [name,text] of Object.entries(outsideSources)) {
    fs.writeFileSync(path.join(path.dirname(file(project)),name),text,{flag:'wx'});
  }
}

async function exerciseCrossFileInline(page,step,project) {
  await openSqlFixture(page,outsideCaller);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i)
    .first().waitFor({timeout:70000});
  await placeCursor(page,outsideInvocation,outsideInvocation.indexOf('calculate'));
  await page.keyboard.press('Control+Alt+n');
  const dialog=page.locator('.monaco-dialog-box:visible');
  const apply=dialog.getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Inline Java Method Call.*calculate.*CrossFileInlineCaller\.java/})
    .first().waitFor({timeout:12000});
  const owner=path.join(path.dirname(file(project)),outsideOwner);
  assert.equal(fs.readFileSync(owner,'utf8'),outsideSources[outsideOwner]);
  await apply.click({timeout:10000});
  await dialog.waitFor({state:'hidden',timeout:12000});
  await editor(page).getByRole('tab',{name:/^CrossFileInlineCaller\.java\b/}).first().click({timeout:10000});
  await lines(page).filter({hasText:'return (int)(rbInlineReceiver1.offset + rbInlineArgument1 * 3);'})
    .first().click({timeout:18000});
  await lines(page).filter({hasText:'java.util.Objects.requireNonNull(rbInlineReceiver1);'}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:outsideInvocation}).first().waitFor({timeout:12000});
  assert.equal(fs.readFileSync(owner,'utf8'),outsideSources[outsideOwner]);
  step('Java cross-file instance method → Ctrl+Alt+N',
    'Inlined the method from another source file with the exact field and receiver, reviewed the edit to the caller, and restored the call with Undo.');
}

module.exports={seedEvaluatedInline,exerciseEvaluatedInline,seedConstructorInline,exerciseConstructorInline,
  seedCrossFileInline,exerciseCrossFileInline};
