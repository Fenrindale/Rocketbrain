'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const file='ExpectedProposalsShortcut.java';
const source=[
  'package dev.rocketbrain;',
  '',
  'final class ExpectedProposalsShortcut {',
  '    record Report(String description, Integer descriptionCount) {}',
  '    java.util.List<String> create() {',
  '        return new java.util.ArrayList<>(7);',
  '    }',
  '    String describe(Report report) {',
  '        return copy(report).description();',
  '    }',
  '    Report copy(Report report) { return report; }',
  '}', ''
];
const editor=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker=page=>page.locator('.quick-input-widget:visible').first();
const status=page=>page.locator('[id="workbench.parts.statusbar"]');

function seedExpectedProposals(project) {
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',file),source.join('\n'),{flag:'wx'});
}

async function open(page) {
  const line=lines(page).first();
  if (await line.isVisible()) await line.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:12000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:12000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:/^ExpectedProposalsShortcut\.java\b/,selected:true}).first().waitFor({timeout:10000});
  await status(page).getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
}

async function complete(page,{row,token,prefix,expected,choice,excluded}) {
  const original=source[row-1];
  const column=original.indexOf(token)+1;
  assert.ok(column>0);
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(String(row)+':'+String(column));
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await status(page).getByText('Ln '+row+', Col '+column,{exact:true}).first().waitFor({timeout:10000});
  for (let offset=0;offset<token.length;offset++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.insertText(prefix);
  await lines(page).filter({hasText:original.replace(token,prefix).trim()}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+Shift+Space');
  await picker(page).getByText('Complete '+expected,{exact:true}).first().waitFor({timeout:42000});
  assert.equal(await picker(page).getByText(excluded,{exact:true}).count(),0);
  await picker(page).getByText(choice,{exact:true}).first().click({timeout:10000});
  await picker(page).waitFor({state:'hidden',timeout:18000});
  await lines(page).filter({hasText:original.trim()}).first().waitFor({timeout:18000});
}

async function exerciseExpectedProposals(page,step) {
  await open(page);
  await complete(page,{row:6,token:'java.util.ArrayList<>',prefix:'ArrayL',
    expected:'java.util.List<java.lang.String>',choice:'ArrayList',excluded:'ARRAYLENGTH'});
  step('Java expected constructor → Ctrl+Shift+Space',
    'Completed a compatible generic ArrayList constructor after new and retained the existing argument.');
  await complete(page,{row:9,token:'description',prefix:'desc',expected:'java.lang.String',
    choice:'description()',excluded:'descriptionCount()'});
  step('Java expected chain member → Ctrl+Shift+Space',
    'Completed the String-valued member of a method-result chain and excluded its Integer-valued sibling.');
}

module.exports={seedExpectedProposals,exerciseExpectedProposals};
