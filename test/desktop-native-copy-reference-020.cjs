'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const copyFile = 'Owned clipboard source 020.txt';
const pasteFile = 'Owned clipboard target 020.txt';
const javaFile = 'OwnedCopyReference020.java';
const activePathFile = 'Owned Path 020 A.txt';
const treePathFile = 'Owned Path 020 B.txt';
const pathMarker = 'rb020 active editor path';
const javaPath = path.join('src','main','java','dev','rocketbrain',javaFile);
const copyLine = 'rb020PlainCopy <keep markup>';
const cutLine = 'rb020ExactCut';
const targetLine = 'rb020PasteTarget:';
const javaMarker = 'return choose("rb020-owned");';
const sqlTable = 'rb_owned_reference_020';
const sqlColumn = 'rb_dedicated_reference_value';
const sqlMarker = 'SELECT o.' + sqlColumn + ' FROM ' + sqlTable + ' AS o;';
const javaSource = [
  'package dev.rocketbrain;',
  'final class OwnedCopyReference020 {',
  '    String choose(String text) { return text; }',
  '    String choose(int number) { return Integer.toString(number); }',
  '    String caller() { ' + javaMarker + ' }',
  '    // rb020 line fallback',
  '}', ''
].join('\n');
const timeout = 10000;
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();
const line = (page,text) => editor(page).locator('.monaco-editor .view-line:visible').filter({hasText:text}).first();
const regex = text => text.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');

const proofLabels = {
  I020:'Java owned editor → Ctrl+X (application)',
  I021:'Java owned editor → Ctrl+C (application)',
  I022:'Java owned editor → Ctrl+V (isolated clipboard)',
  I023:'Java owned editor → Ctrl+Alt+Shift+V (isolated clipboard)',
  I025:'Java Project selection → Ctrl+Shift+C (in-app history)',
  I026:'Java editor and Project selection → Ctrl+Alt+Shift+C (in-app history)',
  D017:'Database owned editor → Ctrl+X (application)',
  D018:'Database owned editor → Ctrl+C (application)',
  D019:'Database owned editor → Ctrl+V (isolated clipboard)',
  D020:'Database owned editor → Ctrl+Alt+Shift+V (isolated clipboard)',
  D022:'Database Files selection → Ctrl+Shift+C (in-app history)',
  D023:'Database dedicated console → Ctrl+Alt+Shift+C (in-app history)'
};

function seedOwnedClipboardProofs(project) {
  fs.mkdirSync(path.dirname(path.join(project,javaPath)),{recursive:true});
  for (const [file,text] of [[copyFile,copyLine+'\n'+cutLine+'\n'],[pasteFile,targetLine+'\n'],
    [javaPath,javaSource],[activePathFile,pathMarker+'\n'],[treePathFile,'rb020 tree path\n']]) {
    fs.writeFileSync(path.join(project,file),text,{flag:'wx'});
  }
}

async function seedOwnedClipboardReferenceDatabase(connection) {
  await connection.query('CREATE TABLE ' + sqlTable + ' (' + sqlColumn + ' INT)');
}

async function selectLine(page,text) {
  await placeCursor(page,text,0);
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.locator('[id="workbench.parts.statusbar"]').getByText(new RegExp('\\(' + text.length + ' selected\\)'))
    .first().waitFor({timeout});
}

async function exactLine(page,text,ignoreCase=false) {
  await page.waitForFunction(({text,ignoreCase}) =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor.focused .view-line')]
      .some(item => {
        const value=item.textContent.replaceAll('\u00a0',' ');
        return ignoreCase ? value.toLowerCase()===text.toLowerCase() : value===text;
      }),{text,ignoreCase},{timeout});
}

async function historyEntry(page,expected,ignoreCase=false) {
  const label=expected.trim().replace(/\s+/gu,' ').slice(0,100);
  const item=picker(page).getByText(new RegExp('^'+regex(label)+'$',ignoreCase?'iu':'u')).first();
  for (let attempt=0;attempt<8;attempt++) {
    await page.keyboard.press('Control+Shift+v');
    try { await item.waitFor({timeout:1600}); return item; }
    catch (error) {
      if (error.name!=='TimeoutError' || attempt===7) throw error;
      await page.keyboard.press('Escape');
      await picker(page).waitFor({state:'hidden',timeout});
    }
  }
}

async function assertHistoryPaste(page,expected,ignoreCase=false) {
  await openSqlFixture(page,pasteFile);
  await placeCursor(page,targetLine,0);
  await page.keyboard.press('End');
  await (await historyEntry(page,expected,ignoreCase)).click({timeout});
  await picker(page).waitFor({state:'hidden',timeout});
  await exactLine(page,targetLine+expected,ignoreCase);
  await page.keyboard.press('Control+z');
  await exactLine(page,targetLine);
}

async function chooseTreePosition(page,label,part,file) {
  await page.keyboard.press('Alt+F1');
  await picker(page).getByText(label,{exact:true}).first().click({timeout});
  await picker(page).waitFor({state:'hidden',timeout});
  await page.locator('[id="workbench.parts.'+part+'"] .monaco-list-row.focused:visible')
    .getByText(file,{exact:true}).first().waitFor({timeout});
}

async function ownCopy(page) {
  await openSqlFixture(page,copyFile);
  await selectLine(page,copyLine);
  await page.keyboard.press('Control+c');
}

async function ownCut(page) {
  await openSqlFixture(page,copyFile);
  await selectLine(page,cutLine);
  await page.keyboard.press('Control+x');
  await line(page,cutLine).waitFor({state:'hidden',timeout});
  await assertHistoryPaste(page,cutLine);
  await openSqlFixture(page,copyFile);
  await placeCursor(page,copyLine,0);
  await page.keyboard.press('Control+z');
  await line(page,cutLine).waitFor({timeout});
}

async function pasteOwnedText(page,key) {
  await ownCopy(page);
  await openSqlFixture(page,pasteFile);
  await placeCursor(page,targetLine,0);
  await page.keyboard.press('End');
  await historyEntry(page,copyLine);
  await page.keyboard.press('Escape');
  await picker(page).waitFor({state:'hidden',timeout});
  await page.keyboard.press(key);
  await exactLine(page,targetLine+copyLine);
  await page.keyboard.press('Control+z');
  await exactLine(page,targetLine);
}

async function javaReference(page,project,verifySystemValue) {
  await openSqlFixture(page,javaFile);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first()
    .waitFor({timeout:70000});
  await placeCursor(page,javaMarker,javaMarker.indexOf('choose') + 2);
  await page.keyboard.press('Control+Alt+Shift+c');
  await verifySystemValue?.('dev.rocketbrain.OwnedCopyReference020#choose(java.lang.String)');
  await assertHistoryPaste(page,'dev.rocketbrain.OwnedCopyReference020#choose(java.lang.String)');
  await openSqlFixture(page,javaFile);
  await placeCursor(page,'rb020 line fallback',2);
  await page.keyboard.press('Control+Alt+Shift+c');
  await assertHistoryPaste(page,path.join(project,javaPath)+':6',true);
  await openSqlFixture(page,javaFile);
  await placeCursor(page,'rb020 line fallback',2);
  await chooseTreePosition(page,'Project','sidebar',javaFile);
  await page.keyboard.press('Control+Alt+Shift+c');
  await assertHistoryPaste(page,javaPath.split(path.sep).join('/')+':6');
}

async function pathFromTree(page,project,mode) {
  const java=mode==='Java';
  const part=java?'sidebar':'auxiliarybar';
  await openSqlFixture(page,activePathFile);
  await placeCursor(page,pathMarker,0);
  await page.keyboard.press('Control+Shift+c');
  await assertHistoryPaste(page,path.join(project,activePathFile),true);
  await openSqlFixture(page,activePathFile);
  await placeCursor(page,pathMarker,0);
  await chooseTreePosition(page,java?'Project':'Files View',part,activePathFile);
  await page.keyboard.press('ArrowDown');
  await page.locator('[id="workbench.parts.'+part+'"] .monaco-list-row.focused:visible')
    .getByText(treePathFile,{exact:true}).first().waitFor({timeout});
  await editor(page).getByRole('tab',{name:activePathFile,selected:true}).waitFor({timeout});
  await page.keyboard.press('Control+Shift+c');
  await assertHistoryPaste(page,path.join(project,treePathFile),true);
}

async function boundSqlReference(page,schema,openBoundConsole,verifySystemValue) {
  assert.equal(typeof openBoundConsole,'function','Provide the installed harness action for the owned dedicated DB console.');
  assert.match(schema,/^[a-z0-9_]+$/i);
  await openBoundConsole(page);
  const active=editor(page).locator('.monaco-editor.focused:visible').first();
  await active.waitFor({timeout});
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(sqlMarker);
  await line(page,sqlMarker).waitFor({timeout});
  await active.waitFor({timeout});
  await page.keyboard.press('Control+Home');
  const column = sqlMarker.indexOf(sqlColumn) + 3;
  for (let offset=1;offset<column;offset++) await page.keyboard.press('ArrowRight');
  await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln 1, Col '+column,{exact:true})
    .first().waitFor({timeout});
  await page.keyboard.press('Control+Alt+Shift+c');
  const quote=String.fromCharCode(96);
  const expected=[schema,sqlTable,sqlColumn].map(part=>quote+part+quote).join('.');
  await verifySystemValue?.(expected);
  await assertHistoryPaste(page,expected);
}

async function exerciseOwnedClipboardProofs(page, mode, step, project, options = {}) {
  assert.ok(mode==='Java' || mode==='Database');
  // The caller must establish a Windows clipboard context isolated from the
  // interactive user's clipboard. A separate Rocketbrain profile alone is insufficient.
  assert.equal(typeof options.verifyClipboardIsolation,'function','An owned clipboard isolation check is required.');
  const isolation=await options.verifyClipboardIsolation();
  assert.equal(isolation?.isolated,true,'The clipboard context is not isolated from the user session.');
  const ids=mode==='Java'?['I020','I021','I022','I023','I025','I026']:['D017','D018','D019','D020','D022','D023'];
  const selectors=options.selection ?? ids.filter((_,i)=>isolation.systemPaste===true || (i!==2 && i!==3));
  assert.ok(selectors.length && new Set(selectors).size===selectors.length && selectors.every(id=>ids.includes(id)));
  const pending=[];
  for (const id of selectors) {
    const type=ids.indexOf(id);
    try {
      if (type===0) await ownCut(page);
      if (type===1) { await ownCopy(page); await assertHistoryPaste(page,copyLine); }
      if (type===2 || type===3) {
        assert.equal(isolation.systemPaste,true,'System paste requires an available clipboard in the owned context.');
        await pasteOwnedText(page,type===2?'Control+v':'Control+Alt+Shift+v');
      }
      if (type===4) await pathFromTree(page,project,mode);
      if (type===5) {
        if (mode==='Java') await javaReference(page,project,options.verifySystemValue);
        else await boundSqlReference(page,options.schema,options.openBoundConsole,options.verifySystemValue);
      }
      assert.equal(fs.readFileSync(path.join(project,copyFile),'utf8'),copyLine+'\n'+cutLine+'\n');
      assert.equal(fs.readFileSync(path.join(project,pasteFile),'utf8'),targetLine+'\n');
      step(proofLabels[id],type===2||type===3 ?
        'The keyboard paste inserted the exact owned text in the isolated clipboard context and Undo restored the target.' :
        'The installed action recorded the exact owned text and Paste from History inserted it in the test editor.');
    } catch (error) {
      pending.push(new Error(id+': '+error.message.split('\n')[0],{cause:error}));
    } finally {
      if (await picker(page).isVisible()) await page.keyboard.press('Escape');
    }
  }
  if (pending.length) throw new AggregateError(pending,pending.map(error=>error.message).join(' | '));
}

module.exports = { seedOwnedClipboardProofs, seedOwnedClipboardReferenceDatabase, exerciseOwnedClipboardProofs, proofLabels };
