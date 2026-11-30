'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = 'ExpectedContextsShortcut.java';
const proofLabel = 'Java editor arguments and arrays → Ctrl+Shift+Space';
const source = [
  'package dev.rocketbrain;',
  '',
  'final class ExpectedContextsShortcut {',
  '    static <T> T choose(Class<T> type, T value) { return value; }',
  '    String[] array(String[] valueArray, String valueWrong) {',
  '        return choose(String[].class, valueArray);',
  '    }',
  '    int number(int numericValue, String numericWrong) {',
  '        return Math.abs(numericValue);',
  '    }',
  '    String assigned(String assignedValue, int assignedWrong) {',
  '        String sample;',
  '        sample = assignedValue;',
  '        return sample;',
  '    }',
  '}',
  ''
];

const area = page=>page.locator('[id="workbench.parts.editor"]');
const lines = page=>area(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page=>page.locator('.quick-input-widget:visible').first();

function seedJavaExpectedContexts(project) {
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',file),source.join('\n'),{flag:'wx'});
}

async function complete(page,{row,name,prefix,rejected,expected}) {
  const original = source[row-1].trim();
  const column = source[row-1].indexOf(name)+1;
  await lines(page).filter({hasText:original}).first().click({timeout:10000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(`${row}:${column}`);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText(`Ln ${row}, Col ${column}`,{exact:true}).first().waitFor({timeout:10000});
  for (let index=0;index<name.length;index++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.insertText(prefix);
  await lines(page).filter({hasText:original.replace(name,prefix)}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+Shift+Space');
  await picker(page).getByText('Complete '+expected,{exact:true}).first().waitFor({timeout:35000});
  assert.equal(await picker(page).getByText(rejected,{exact:true}).count(),0);
  await picker(page).getByText(name,{exact:true}).first().click({timeout:10000});
  await picker(page).waitFor({state:'hidden',timeout:15000});
  await lines(page).filter({hasText:original}).first().waitFor({timeout:15000});
}

async function exerciseJavaExpectedContexts(page,step) {
  const previous = lines(page).first();
  if (await previous.isVisible()) await previous.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:12000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await area(page).getByRole('tab',{name:/\bExpectedContextsShortcut\.java\b/,selected:true}).first().waitFor({timeout:10000});
  await complete(page,{row:6,name:'valueArray',prefix:'value',rejected:'valueWrong',expected:'java.lang.String[]'});
  await complete(page,{row:9,name:'numericValue',prefix:'numeric',rejected:'numericWrong',expected:'int'});
  await complete(page,{row:13,name:'assignedValue',prefix:'assigned',rejected:'assignedWrong',expected:'java.lang.String'});
  step(proofLabel,'Completed a generic method argument expecting a String array, a primitive overload argument, and an assignment. Each picker excluded the similarly named value of the wrong type.');
}

module.exports = {proofLabel,seedJavaExpectedContexts,exerciseJavaExpectedContexts};
