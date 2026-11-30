'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {openSqlFixture,placeCursor}=require('./desktop-native-declaration-usage.cjs');

const method='static int calculate(int count';
const condition='if (ready';
const draftMethod='MethodHeaderShortcut.java';
const draftLoop='LoopHeaderShortcut.java';
const draftCondition='ConditionHeaderShortcut.java';
const draftWrappedCall='WrappedCallShortcut.java';
const callPrefix='System.out.printl';
const proofLabels={
  method:'Java incomplete method header → Ctrl+Shift+Enter',
  loop:'Java for header → Ctrl+Shift+Enter',
  condition:'Java existing if and else bodies → Ctrl+Shift+Enter',
  wrappedCall:'Java existing call operand → Ctrl+Shift+Enter'
};

const source={
  [draftWrappedCall]:[
    'package dev.rocketbrain;',
    'final class WrappedCallShortcut {',
    '    void print(int quantity) {',
    '        '+callPrefix+' quantity + 2  // keep the operand',
    '    }',
    '}', ''
  ],
  [draftMethod]:[
    'package dev.rocketbrain;',
    'final class MethodHeaderShortcut {',
    '    '+method+' // keep method note',
    '}', ''
  ],
  [draftLoop]:[
    'package dev.rocketbrain;',
    'final class LoopHeaderShortcut {',
    '    void visit() {',
    '        for',
    '    }',
    '}', ''
  ],
  [draftCondition]:[
    'package dev.rocketbrain;',
    'final class ConditionHeaderShortcut {',
    '    int choose(boolean ready) {',
    '        '+condition,
    '            return 3;',
    '        else',
    '            return 4;',
    '    }',
    '}', ''
  ]
};
const lines=page=>page.locator('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line:visible');
const status=page=>page.locator('[id="workbench.parts.statusbar"]');
const ready=page=>status(page).getByText(/Rocketbrain Java[^\n]*Ready/iu).first().waitFor({timeout:70000});
const show=(page,label)=>lines(page).filter({hasText:label}).first().waitFor({timeout:25000});
const position=(page,row,column)=>status(page).getByText('Ln '+row+', Col '+column,{exact:true}).first().waitFor({timeout:10000});

function seedStatementHeaderShortcuts(project) {
  const root=path.join(project,'src','main','java','dev','rocketbrain');
  for (const [file,body] of Object.entries(source)) fs.writeFileSync(path.join(root,file),body.join('\n'),{flag:'wx'});
}

async function completeHeader(page,file,marker) {
  await openSqlFixture(page,file);
  await ready(page);
  await placeCursor(page,marker,marker.length-2);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+Shift+Enter');
}

async function exerciseStatementHeaderShortcuts(page,step) {
  await completeHeader(page,draftMethod,method);
  await show(page,/\)\s+\{\s*\/\/\s*keep\s+method\s+note/u);
  await position(page,4,9);
  await page.keyboard.insertText('return count + 1;');
  await show(page,'return count + 1;');
  step(proofLabels.method,'Closed the parameter list, preserved the comment, and typed a return directly in the generated method body.');

  await completeHeader(page,draftLoop,'for');
  await show(page,'for () {');
  await position(page,4,14);
  await page.keyboard.insertText('int index = 0; index < 2; index++');
  await show(page,'for (int index = 0; index < 2; index++) {');
  step(proofLabels.loop,'Added the loop delimiters and block, then typed the complete loop header at the resulting caret.');

  await completeHeader(page,draftCondition,condition);
  await show(page,'if (ready)');
  await show(page,'return 3;');
  await show(page,'else');
  await show(page,'return 4;');
  assert.equal(await lines(page).filter({hasText:/if \(ready\)\s*\{/u}).count(),0);
  await position(page,4,19);
  step(proofLabels.condition,'Closed the condition and kept both existing unbraced branches with their original if and else.');
}

async function exerciseWrappedCall(page,step) {
  await completeHeader(page,draftWrappedCall,callPrefix);
  await show(page,/System\.out\.println\(quantity\s+\+\s+2\);\s*\/\/\s*keep\s+the\s+operand/u);
  await position(page,4,42);
  step(proofLabels.wrappedCall,'Completed the attributed print method, enclosed the existing operand, and preserved the trailing comment.');
}

module.exports={seedStatementHeaderShortcuts,exerciseStatementHeaderShortcuts,exerciseWrappedCall,proofLabels,source};
