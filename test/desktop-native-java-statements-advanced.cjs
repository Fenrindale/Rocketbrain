'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {placeCursor}=require('./desktop-native-declaration-usage.cjs');

const filename='AdvancedStatementShortcut.java';
const lambda='Runnable hook = () ->';
const source=[
  'package dev.rocketbrain;',
  '',
  'final class AdvancedStatementShortcut {',
  '    private int firstField;',
  '    // Second field note.',
  '    private int secondField = 2;',
  '    int score(int key) {',
  '        return switch (key) {',
  '            case 0 -> firstField;',
  '            // Case one note.',
  '            case 1 -> secondField;',
  '            default -> -1;',
  '        };',
  '    }',
  '    void template() {',
  '        '+lambda+' {}; // Hook note.',
  '        hook.run();',
  '    }',
  '}', ''
];
const area=page=>page.locator('[id="workbench.parts.editor"]');
const lines=page=>area(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker=page=>page.locator('.quick-input-widget:visible').first();
const status=page=>page.locator('[id="workbench.parts.statusbar"]');

function seedAdvancedStatements(project) {
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',filename),source.join('\n'),{flag:'wx'});
}

async function ordered(page, ...needles) {
  await page.waitForFunction(markers => {
    const view=document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-lines');
    const text=[...(view?.querySelectorAll('.view-line')||[])].map(line=>line.textContent).join('\n');
    let from=0;
    for (const marker of markers) {
      const offset=text.indexOf(marker,from);
      if (offset<0) return false;
      from=offset+marker.length;
    }
    return true;
  },needles,{timeout:25000});
}

async function exerciseAdvancedStatements(page,step) {
  const current=lines(page).first();
  if (await current.isVisible()) await current.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(filename,{timeout:10000});
  await picker(page).getByText(filename,{exact:true}).first().click({timeout:15000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await area(page).getByRole('tab',{name:/^AdvancedStatementShortcut\.java\b/,selected:true}).first().waitFor({timeout:10000});
  await status(page).getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});

  await placeCursor(page,'private int secondField = 2;',12);
  await page.keyboard.press('Control+Shift+ArrowUp');
  await ordered(page,'Second field note.','secondField = 2;','firstField;');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await ordered(page,'firstField;','Second field note.','secondField = 2;');
  step('Java field declaration → Ctrl+Shift+Up and Ctrl+Shift+Down',
    'Moved one field and its comment across an uninitialized sibling, then restored the original order from the new caret.');

  await placeCursor(page,'case 1 -> secondField;',4);
  await page.keyboard.press('Control+Shift+ArrowUp');
  await ordered(page,'Case one note.','case 1 -> secondField;','case 0 -> firstField;');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await ordered(page,'case 0 -> firstField;','Case one note.','case 1 -> secondField;');
  step('Java switch rule → Ctrl+Shift+Up and Ctrl+Shift+Down',
    'Moved and restored a complete arrow switch rule with its preceding comment.');

  const row=source.findIndex(line=>line.includes(lambda))+1;
  const column=source[row-1].indexOf(' {};')+1;
  assert.ok(row>0 && column>0);
  await lines(page).filter({hasText:lambda}).first().click({timeout:10000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(row+':'+column);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await status(page).getByText('Ln '+row+', Col '+column,{exact:true}).first().waitFor({timeout:10000});
  for (let index=0;index<' {};'.length;index++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Backspace');
  await lines(page).filter({hasText:/\(\) ->\s*\/\/ Hook note\./u}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+Shift+Enter');
  await lines(page).filter({hasText:/\(\) -> \{\s*\/\/ Hook note\./u}).first().waitFor({timeout:25000});
  await status(page).getByText('Ln '+(row+1)+', Col 13',{exact:true}).first().waitFor({timeout:10000});
  await page.keyboard.insertText('int value = secondField;');
  await ordered(page,'Hook note.','int value = secondField;','};','hook.run();');
  step('Java lambda body → Ctrl+Shift+Enter',
    'Completed the lambda body and statement terminator, kept the comment, and typed directly at the indented caret.');
}

module.exports={seedAdvancedStatements,exerciseAdvancedStatements};
