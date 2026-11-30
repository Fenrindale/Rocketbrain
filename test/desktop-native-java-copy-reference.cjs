'use strict';

const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {promisify}=require('node:util');
const {placeCursor}=require('./desktop-native-declaration-usage.cjs');

const file='CopyReferenceShortcut.java';
const fixture=project=>path.join(project,'src','main','java','dev','rocketbrain',file);
const source=[
  'package dev.rocketbrain;',
  'final class CopyReferenceShortcut {',
  '    String choose(String label) { return label; }',
  '    String choose(int value) { return Integer.toString(value); }',
  '    String use() { return choose("native-check"); }',
  '    // exact current line fallback',
  '}', ''
].join('\n');
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const picker=page=>page.locator('.quick-input-widget:visible').first();
const powershell=promisify(execFile);

function seedJavaCopyReference(project) {
  fs.writeFileSync(fixture(project),source,{flag:'wx'});
}

async function clipboardEquals(expected) {
  const runner=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script='if ((Get-Clipboard -Raw -ErrorAction Stop) -ceq $env:RB_COPY_REFERENCE_EXPECTED) {exit 0}; exit 1';
  try {
    await powershell(runner,['-NoLogo','-NoProfile','-NonInteractive','-Sta','-Command',script],{
      windowsHide:true,timeout:5000,env:{...process.env,RB_COPY_REFERENCE_EXPECTED:expected}
    });
    return true;
  } catch (error) {
    if (error.code===1&&!error.stderr) return false;
    throw new Error('Windows clipboard comparison could not run.',{cause:error});
  }
}

async function pressCopyReference(page,expected) {
  assert.equal(await clipboardEquals(expected),false,'The expected value was already on the clipboard.');
  await page.keyboard.press('Control+Alt+Shift+c');
  const deadline=Date.now()+28000;
  do {
    if (await clipboardEquals(expected)) return;
    await delay(100);
  } while (Date.now()<deadline);
  assert.fail(`Copy Reference did not place ${expected} on the clipboard.`);
}

const usesSystemClipboard = process.env.RB_DESKTOP_SYSTEM_CLIPBOARD_AVAILABLE !== '0';

async function proveCopyThroughHistory(page,expected) {
  const label=expected.trim().replace(/\s+/gu,' ').slice(0,100).toLowerCase();
  const expires=Date.now()+28000;
  const row=picker(page).locator('.quick-input-list .monaco-list-row').filter({
    has:page.getByText(new RegExp('^'+[...label].map(ch=>'\\^$.*+?()[]{}|'.includes(ch)?'\\'+ch:ch).join('')+'$','iu'))
  }).first();
  while (Date.now()<expires) {
    await page.keyboard.press('Control+Shift+v');
    if (await row.waitFor({timeout:1200}).then(()=>true,()=>false)) {
      await row.click({timeout:5000});
      await page.waitForFunction(text=>Array.from(document.querySelectorAll('.monaco-editor .view-line')).some(line=>
        line.textContent.replaceAll('\u00a0',' ').toLowerCase().includes(text)),expected.toLowerCase(),{timeout:10000});
      await page.keyboard.press('Control+z');
      return;
    }
    await page.keyboard.press('Escape');
    await delay(400);
  }
  throw Error('The exact Java reference was not recorded in clipboard history.');
}

async function copy(page,token,columnOffset,expected) {
  await placeCursor(page,token,columnOffset);
  if (usesSystemClipboard) await pressCopyReference(page,expected);
  else {
    await page.keyboard.press('Control+Alt+Shift+c');
    await proveCopyThroughHistory(page,expected);
  }
}

async function exerciseJavaCopyReference(page,step,project) {
  await editor(page).locator('.monaco-editor .view-lines .view-line:visible').first().click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:12000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:/^CopyReferenceShortcut\.java\b/,selected:true}).first().waitFor({timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  await copy(page,'choose("native-check")',2,'dev.rocketbrain.CopyReferenceShortcut#choose(java.lang.String)');
  await copy(page,'choose(int value)',2,'dev.rocketbrain.CopyReferenceShortcut#choose(int)');
  step('Java reference → Ctrl+Alt+Shift+C',(usesSystemClipboard?'Windows clipboard':'In-app clipboard history')+
    ' contained the String overload at the call and the int overload at its declaration.');
  await copy(page,'exact current line fallback',3,fixture(project)+':6');
  assert.equal(fs.readFileSync(fixture(project),'utf8'),source);
  step('Java file location → Ctrl+Alt+Shift+C',(usesSystemClipboard?'Windows clipboard':'In-app clipboard history')+
    ' contained the exact one-based file and line from the source comment.');

  await page.keyboard.press('Alt+F1');
  await picker(page).getByText('Project',{exact:true}).first().click({timeout:10000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  const projectFile=page.locator('[id="workbench.parts.sidebar"]').getByRole('treeitem',{name:new RegExp(file)}).first();
  await projectFile.and(page.locator('[aria-selected="true"]')).waitFor({timeout:12000});
  await page.waitForFunction(()=>document.getElementById('workbench.parts.sidebar')?.contains(document.activeElement),
    undefined,{timeout:10000});
  const selectedPath='src/main/java/dev/rocketbrain/'+file+':6';
  if (usesSystemClipboard) await pressCopyReference(page,selectedPath);
  else {
    await page.keyboard.press('Control+Alt+Shift+c');
    await placeCursor(page,'exact current line fallback',3);
    await proveCopyThroughHistory(page,selectedPath);
  }
  step('Project file reference → Ctrl+Alt+Shift+C',(usesSystemClipboard?'Windows clipboard':'In-app clipboard history')+
    ' contained the selected Project tree file path and its current editor line.');
}

module.exports={seedJavaCopyReference,exerciseJavaCopyReference};
