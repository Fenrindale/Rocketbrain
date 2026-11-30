'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {typeImportFixture}=require('./helpers/type-import-fixture');
const {placeCursor,openSqlFixture}=require('./desktop-native-declaration-usage.cjs');

const name='IntentionShortcutFixture';
const file=name+'.java';
const content=typeImportFixture('dev.rocketbrain',name);
const location=project=>path.join(project,'src','main','java','dev','rocketbrain',file);
const importLine='import java.sql.Date;';

function seedJavaIntention(project) {
  fs.writeFileSync(location(project),content,{flag:'wx'});
}

async function expectSavedImport(project) {
  const deadline=Date.now()+10000;
  do {
    const text=fs.readFileSync(location(project),'utf8').replace(/\r\n/g,'\n');
    if (text.includes(importLine)) {
      const start='public class '+name;
      assert.equal(text.slice(text.indexOf(start)),content.slice(content.indexOf(start)));
      for (const existing of content.split('\n').filter(line=>line.startsWith('import '))) assert.ok(text.includes(existing));
      return;
    }
    await delay(100);
  } while (Date.now()<deadline);
  assert.fail('The selected Java import was not saved.');
}

async function exerciseJavaIntention(page,step,project) {
  await openSqlFixture(page,file);
  const editor=page.locator('[id="workbench.parts.editor"]');
  const lines=editor.locator('.monaco-editor .view-lines .view-line:visible');
  await editor.getByRole('tab',{name:/^IntentionShortcutFixture\.java\b/,selected:true}).first().waitFor({timeout:10000});
  const action=page.locator('.action-widget:visible');
  const alternative=action.getByText("Import 'Date' (java.util)",{exact:true}).first();
  const deadline=Date.now()+60000;
  for (;;) {
    await placeCursor(page,'Date value()',1);
    await page.keyboard.press('Alt+Enter');
    try { await alternative.waitFor({timeout:4500}); break; }
    catch (error) {
      if (error.name!=='TimeoutError'||Date.now()>=deadline) throw error;
      await page.keyboard.press('Escape');
    }
  }
  await action.getByText("Import 'Date' (java.sql)",{exact:true}).first().click({timeout:12000});
  await action.waitFor({state:'hidden',timeout:10000});
  await lines.filter({hasText:importLine}).first().waitFor({timeout:10000});
  await lines.filter({hasText:'Date value()'}).locator('.squiggly-error').first().waitFor({state:'hidden',timeout:30000});
  await page.keyboard.press('Control+s');
  await expectSavedImport(project);
  step('Java quick fix → Alt+Enter','Opened the two JDT imports from the unresolved Java type, applied java.sql.Date, and checked the saved edit and cleared error.');
}

module.exports={seedJavaIntention,exerciseJavaIntention};
