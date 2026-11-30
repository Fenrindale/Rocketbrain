'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {openSqlFixture}=require('./desktop-native-declaration-usage.cjs');

const target='JavaNumericInspectionScope.java';
const outside='JavaNumericOutside.java';
const picker=page=>page.locator('.quick-input-widget:visible').first();
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const status=page=>page.locator('[id="workbench.parts.statusbar"]');

function seedNamedInspectionMasks(project) {
  const root=path.join(project,'src','main','java','dev','rocketbrain');
  for (const file of [target,outside]) {
    const source=[
      'package dev.rocketbrain;',
      'class '+path.basename(file,'.java')+' implements Runnable {',
      '    public void run() {}',
      '    int count(double amount) {',
      '        int total = 7;',
      '        total += amount;',
      '        return total;',
      '    }',
      '}', ''
    ].join('\n');
    fs.writeFileSync(path.join(root,file),source,{flag:'wx'});
  }
}

async function choose(page,title,value) {
  await picker(page).getByText(title,{exact:true}).first().waitFor({timeout:25000});
  await picker(page).getByText(value,{exact:true}).first().click({timeout:10000});
}

async function inspect(page,rule,line,spelling) {
  await page.keyboard.press('Control+Alt+Shift+i');
  await choose(page,'Run Inspection by Name',rule);
  await choose(page,'Java Inspection Scope','File Masks…');
  await picker(page).getByText('Java Inspection File Masks',{exact:true}).first().waitFor({timeout:12000});
  await picker(page).locator('input').first().fill(target,{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText(rule+' · 1 findings in 1 saved Java files',{exact:true}).first().waitFor({timeout:65000});
  assert.equal(await picker(page).getByText(outside+':'+line,{exact:true}).count(),0);
  await picker(page).getByText(target+':'+line,{exact:true}).first().click({timeout:10000});
  await editor(page).getByRole('tab',{name:target,selected:true}).waitFor({timeout:10000});
  const current=editor(page).locator('.view-line:visible').filter({hasText:spelling}).first();
  await current.waitFor({timeout:10000});
  await status(page).getByText(new RegExp('^Ln '+line+', Col \\d+(?: \\(\\d+ selected\\))?$','u')).first().waitFor({timeout:10000});
  await current.click({timeout:10000});
}

async function exerciseNamedInspectionMasks(page,step) {
  await openSqlFixture(page,'App.java');
  await editor(page).locator('.view-line:visible').filter({hasText:'class App'}).first().click({timeout:10000});
  await status(page).getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  assert.equal(await editor(page).getByRole('tab',{name:target}).count(),0);
  await inspect(page,'Possible loss of precision in compound assignment',6,'total += amount;');
  step('Java narrow numeric inspection → Ctrl+Alt+Shift+I',
    'Ran the compiler precision warning by name for one file mask and opened the exact assignment.');
  await inspect(page,'Missing @Override annotation',3,'public void run()');
  step('Java missing override inspection → Ctrl+Alt+Shift+I',
    'Ran the attributed missing annotation inspection and opened the exact inherited method declaration in the masked file.');
}

module.exports={seedNamedInspectionMasks,exerciseNamedInspectionMasks};
