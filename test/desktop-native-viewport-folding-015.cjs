'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const maps = {
  Java: { 'Ctrl+Page Up':'I052','Ctrl+Page Down':'I053','Page Up':'I054','Page Down':'I055',
    'Ctrl+Shift+Page Up':'I069','Ctrl+Shift+Page Down':'I070','Shift+Page Up':'I071','Shift+Page Down':'I072',
    'Ctrl+W':'I075','Ctrl+Shift+W':'I076','Ctrl+Alt+NumPad +':'I079','Ctrl+Alt+NumPad -':'I080',
    'Ctrl+Shift+NumPad +':'I081','Ctrl+Shift+NumPad -':'I082','Ctrl+.':'I083' },
  Database: { 'Ctrl+Page Up':'D049','Ctrl+Page Down':'D050','Page Up':'D051','Page Down':'D052',
    'Ctrl+Shift+Page Up':'D066','Ctrl+Shift+Page Down':'D067','Shift+Page Up':'D068','Shift+Page Down':'D069',
    'Ctrl+W':'D072','Ctrl+Shift+W':'D073','Ctrl+NumPad +':'D074','Ctrl+NumPad -':'D075',
    'Ctrl+Alt+NumPad +':'D076','Ctrl+Alt+NumPad -':'D077','Ctrl+Shift+NumPad +':'D078','Ctrl+Shift+NumPad -':'D079','Ctrl+.':'D080' }
};
const label = (mode, key) => mode + ' viewport and folding → ' + key;
const proofLabels = Object.fromEntries(Object.entries(maps).flatMap(([mode, entries]) =>
  Object.entries(entries).map(([key, id]) => [id,label(mode,key)])));
const viewport = 'viewport-anchor-015.txt';
const manual = 'manual-fold-015.txt';
const longLines = Array.from({length:160},(_,index) => 'row_' + String(index + 1).padStart(3,'0') + '_native_viewport_anchor');
const inner = 'rb_fold_inner_015';
const middle = 'rb_fold_middle_015';
const contents = {
  Java: { file:'NativeFolding015.java', parent:'void outer()', child:'if (true) {', source:[
    'final class NativeFolding015 {','    void outer() {','        if (true) {',
    '            String '+inner+' = "marker";','            System.out.println('+inner+');','        }',
    '        int '+middle+' = 1;','        System.out.println('+middle+');','    }','}',''
  ] },
  Database: { file:'native-folding-015.sql', parent:'BEGIN', child:'IF TRUE THEN', source:[
    'DELIMITER $$','CREATE PROCEDURE rb_native_fold_015()','BEGIN','  IF TRUE THEN',
    '    SELECT 414015 AS '+inner+';','    SELECT 7 AS rb_fold_child_extra;','  END IF;',
    '  SELECT 2 AS '+middle+';','  SELECT 3 AS rb_fold_parent_extra;','END$$','DELIMITER ;',''
  ] }
};
const area = page => page.locator('[id="workbench.parts.editor"]');
const status = page => page.locator('[id="workbench.parts.statusbar"] .statusbar-item').filter({ hasText: /Ln \d+, Col \d+/u }).first();
const quick = page => page.locator('.quick-input-widget:visible').first();
const row = (page, text) => area(page).locator('.monaco-editor .view-line:visible').filter({hasText:text}).first();

function seedViewportFolding(project) {
  for (const item of Object.values(contents)) fs.writeFileSync(path.join(project,item.file),item.source.join('\n'),{flag:'wx'});
  fs.writeFileSync(path.join(project,viewport),longLines.join('\n')+'\n',{flag:'wx'});
  fs.writeFileSync(path.join(project,manual),'manual first\nmanual header\nmanual fragile inner\nmanual end\nmanual outside\n', {flag:'wx'});
}

async function goto(page, line, col) {
  await page.keyboard.press('Control+g');
  await quick(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(line+':'+col);
  await page.keyboard.press('Enter');
  await quick(page).waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln '+line+', Col '+col,{exact:true}).first().waitFor({timeout:10000});
  await area(page).locator('.monaco-editor.focused:visible').first().waitFor({timeout:10000});
}

function position(text) {
  const match=/Ln (\d+), Col (\d+)(?: \(([\d,]+) selected\))?/u.exec(text);
  if (match) return { line:Number(match[1]), col:Number(match[2]), selected:Number((match[3]||'0').replaceAll(',','')) };
}

async function afterMove(page, baseline, upward) {
  const observed = await page.waitForFunction(({baseline,upward}) => {
    for (const item of document.querySelectorAll('[id="workbench.parts.statusbar"] .statusbar-item')) {
      const text = item.textContent;
      const match=/Ln (\d+), Col \d+/u.exec(text);
      if (match && (upward ? Number(match[1])<baseline : Number(match[1])>baseline)) return text;
    }
    return false;
  },{baseline,upward},{timeout:10000});
  return position(await observed.jsonValue());
}

async function focusViewportCenter(page) {
  await goto(page,80,5);
  const visible = await area(page).locator('.monaco-editor.focused').first().evaluate(editor=>{
    const viewport=editor.querySelector('.editor-scrollable').getBoundingClientRect();
    return Array.from(editor.querySelectorAll('.margin-view-overlays .line-numbers')).flatMap(node=>{
      const bounds=node.getBoundingClientRect();
      const value=Number(node.textContent.trim());
      return value>0 && bounds.top>=viewport.top-1 && bounds.bottom<=viewport.bottom+1 ? [value] : [];
    });
  });
  assert.ok(visible.length>5,'Expected enough displayed source rows for viewport motion.');
  const center=visible[Math.floor(visible.length/2)];
  if (center!==80) await goto(page,center,5);
  return center;
}

async function exerciseViewport(page, record) {
  await openSqlFixture(page,viewport);
  await placeCursor(page,longLines[0],0);
  for (const [key,physical,upward,select] of [
    ['Page Up','PageUp',true,false],['Page Down','PageDown',false,false],
    ['Ctrl+Page Up','Control+PageUp',true,false],['Ctrl+Page Down','Control+PageDown',false,false],
    ['Shift+Page Up','Shift+PageUp',true,true],['Shift+Page Down','Shift+PageDown',false,true],
    ['Ctrl+Shift+Page Up','Control+Shift+PageUp',true,true],['Ctrl+Shift+Page Down','Control+Shift+PageDown',false,true]
  ]) {
    const start=await focusViewportCenter(page);
    await page.keyboard.press(physical);
    const at=await afterMove(page,start,upward);
    const length=longLines[0].length+1;
    const selected=Math.abs((at.line-start)*length+at.col-5);
    assert.equal(at.selected,select?selected:0);
    record(key,select ? 'Moved the selection through the expected viewport direction and verified the exact selected character count.'
      : 'Moved the caret in the requested viewport direction without a selection.');
  }
}

async function exerciseFolds(page,mode,record) {
  const fixture=contents[mode];
  await openSqlFixture(page,fixture.file);
  await row(page,inner).waitFor({timeout:12000});
  await placeCursor(page,inner,2);
  await page.keyboard.press('Control+w');
  await status(page).filter({hasText:/\(\d+ selected\)/u}).waitFor({timeout:12000});
  record('Ctrl+W','Expanded a caret inside the fixture token into a selection.');
  await page.keyboard.press('Control+Shift+w');
  await status(page).filter({hasText:/\(\d+ selected\)/u}).waitFor({state:'hidden',timeout:12000});
  record('Ctrl+Shift+W','Reduced the expanded selection back to the original caret.');

  const hidden = text => row(page,text).waitFor({state:'hidden',timeout:10000});
  const shown = text => row(page,text).waitFor({timeout:10000});
  await placeCursor(page,fixture.child,0);
  await page.keyboard.press('Control+NumpadSubtract');
  await hidden(inner); await shown(middle);
  record('Ctrl+NumPad -','Collapsed the inner region while the parent body stayed visible.');
  await page.keyboard.press('Control+NumpadAdd');
  await shown(inner);
  record('Ctrl+NumPad +','Expanded the exact inner region again.');

  await placeCursor(page,fixture.parent,0);
  await page.keyboard.press('Control+Alt+NumpadSubtract');
  await hidden(inner); await hidden(middle);
  await page.keyboard.press('Control+NumpadAdd');
  await shown(middle); await hidden(inner);
  record('Ctrl+Alt+NumPad -','Collapsed a parent and its nested region. Reopening the parent alone left the nested region collapsed.');
  await page.keyboard.press('Control+Alt+NumpadAdd');
  await shown(inner); await shown(middle);
  record('Ctrl+Alt+NumPad +','Expanded both the parent and its collapsed nested region.');

  await page.keyboard.press('Control+Shift+NumpadSubtract');
  await hidden(inner); await hidden(middle);
  record('Ctrl+Shift+NumPad -','Collapsed all foldable body regions in the file.');
  await page.keyboard.press('Control+Shift+NumpadAdd');
  await shown(inner); await shown(middle);
  record('Ctrl+Shift+NumPad +','Expanded all previously collapsed body regions.');

  await openSqlFixture(page,manual);
  await placeCursor(page,'manual header',0);
  await goto(page,2,1);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Control+Period');
  await hidden('manual fragile inner'); await shown('manual outside');
  record('Ctrl+.','Created a fold from the exact selected lines in a plain-text fixture.');
}

async function exerciseViewportFolding(page,mode,step) {
  assert.ok(maps[mode]);
  const record=(key,detail)=>{ if (maps[mode][key]) step(label(mode,key),detail); };
  const faults=[];
  for (const check of [() => exerciseViewport(page,record), () => exerciseFolds(page,mode,record)]) {
    try { await check(); }
    catch (error) {
      faults.push(error.message);
      await page.keyboard.press('Escape');
    }
  }
  if (faults.length) throw Error(faults.join('\n'));
}

module.exports={seedViewportFolding,exerciseViewportFolding,proofLabels};
