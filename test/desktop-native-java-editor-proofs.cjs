'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');

const clipboardCheck = promisify(execFile);
const fixtureName = 'EditorKeyProofFixture.java';
const source = [
  'package dev.rocketbrain;',
  '',
  'final class EditorKeyProofFixture {',
  '    int probe() {',
  '        int counter = 2;',
  '        counter++;',
  '        counter *= 3;',
  '        return combine(',
  '            counter,',
  '            20);',
  '    }',
  '    int combine(int value, int offset) {',
  '        return value + offset;',
  '    }',
  '}',
  ''
];

const proofLabels = Object.freeze({
  I025:'Java editor file → Ctrl+Shift+C',
  I033:'Java editor current line → Shift+Enter',
  I034:'Java editor current line → Ctrl+Alt+Enter',
  I035:'Java editor current line → Ctrl+Y',
  I036:'Java editor current line → Ctrl+Shift+J',
  I047:'Java editor brackets → Ctrl+Shift+M',
  I064:'Java editor caret → Shift+End',
  I105:'Java editor current line → Alt+Shift+Up',
  I106:'Java editor current line → Alt+Shift+Down',
  I110:'Java editor line and column → Ctrl+G'
});

const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();
const status = page => page.locator('[id="workbench.parts.statusbar"]');
const fixturePath = project => path.resolve(project,'src','main','java','dev','rocketbrain',fixtureName);

function seedJavaEditorKeyProofs(project) {
  fs.writeFileSync(fixturePath(project),source.join('\n'),{flag:'wx'});
}

async function openFixture(page) {
  const current = editor(page).locator('.monaco-editor .view-lines .view-line:visible').first();
  if (await current.isVisible()) await current.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(fixtureName,{timeout:10000});
  await picker(page).getByText(fixtureName,{exact:true}).first().click({timeout:10000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:/^EditorKeyProofFixture\.java\b/,selected:true}).first().waitFor({timeout:10000});
}

async function expectCaret(page, row, column) {
  await status(page).getByText(`Ln ${row}, Col ${column}`,{exact:true}).first().waitFor({timeout:10000});
}

async function goTo(page, row, column) {
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(`${row}:${column}`);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await expectCaret(page,row,column);
}

async function expectRows(page, ...rows) {
  const wanted = rows.map(row => row.replace(/\s+/gu,''));
  await page.waitForFunction(expected => {
    const view = document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-lines');
    const lines = [...view].flatMap(editor => [...editor.querySelectorAll('.view-line')])
      .map(line => ({ bounds: line.getBoundingClientRect(), text: line.textContent.replace(/\s+/gu,'') }))
      .filter(line => line.bounds.height > 0)
      .sort((first, second) => first.bounds.top - second.bounds.top)
      .map(line => line.text);
    return lines.some((_line,start) => expected.every((line,index) => lines[start + index] === line));
  },wanted,{timeout:10000});
}

async function clipboardContainsFile(expected) {
  const powershell = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script = [
    '$currentPath = Get-Clipboard -Raw -ErrorAction Stop',
    'if ($currentPath -ieq $env:RB_PROOF_EXPECTED_PATH) { exit 0 }',
    'exit 1'
  ].join('\n');
  try {
    await clipboardCheck(powershell,['-NoLogo','-NoProfile','-NonInteractive','-Sta','-Command',script],{
      windowsHide:true,timeout:5000,env:{...process.env,RB_PROOF_EXPECTED_PATH:expected}
    });
    return true;
  } catch (error) {
    if (error.code === 1) return false;
    throw Error('Windows clipboard comparison could not run.',{cause:error});
  }
}

async function exerciseJavaEditorKeyProofs(page, step, project) {
  const [counter, increment, multiply, call, argument, closeCall] = source.slice(4,10);
  const result = source[12];
  const callOpen = call.indexOf('(') + 1, callClose = closeCall.indexOf(')') + 1;
  await openFixture(page);

  await goTo(page,8,callOpen);
  step(proofLabels.I110,'The key opened Go to Line and Column. Entering 8 with the opening parenthesis column focused that exact source location.');
  await page.keyboard.press('Control+Shift+m');
  await expectCaret(page,10,callClose);
  await page.keyboard.press('Control+Shift+m');
  await expectCaret(page,8,callOpen);
  step(proofLabels.I047,'Jumped between the opening and closing parentheses of a multi-line Java call, with both cursor positions checked.');

  await goTo(page,6,12);
  await page.keyboard.press('Shift+Enter');
  await expectRows(page,counter,increment,'',multiply);
  await page.keyboard.press('Control+z');
  await expectRows(page,counter,increment,multiply);
  step(proofLabels.I033,'Inserted a blank line below the current statement. Undo restored the original adjacent lines.');

  await goTo(page,6,12);
  await page.keyboard.press('Control+Alt+Enter');
  await expectRows(page,counter,'',increment,multiply);
  await page.keyboard.press('Control+z');
  await expectRows(page,counter,increment,multiply);
  step(proofLabels.I034,'Inserted a blank line above the current statement. Undo restored the original adjacent lines.');

  await goTo(page,6,12);
  await page.keyboard.press('Control+y');
  await expectRows(page,counter,multiply,call);
  await page.keyboard.press('Control+z');
  await expectRows(page,counter,increment,multiply,call);
  step(proofLabels.I035,'Deleted the complete statement line with an unselected caret and kept the neighboring lines. Undo recovered the statement.');

  await goTo(page,8,callOpen);
  await page.keyboard.press('Control+Shift+j');
  await expectRows(page,multiply,call + argument,closeCall);
  await page.keyboard.press('Control+z');
  await expectRows(page,multiply,call,argument,closeCall);
  step(proofLabels.I036,'Joined the Java call line and its first argument into one line while leaving the next argument on its original line.');

  await goTo(page,7,12);
  await page.keyboard.press('Alt+Shift+ArrowUp');
  await expectRows(page,counter,multiply,increment,call);
  step(proofLabels.I105,'Moved the multiplication line one position above the neighboring increment statement.');
  await goTo(page,6,12);
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expectRows(page,counter,increment,multiply,call);
  step(proofLabels.I106,'Moved the multiplication line down one position and restored the original statement order.');

  const suffix = result.indexOf('offset;');
  await goTo(page,13,suffix + 1);
  await page.keyboard.press('Shift+End');
  await status(page).getByText(`Ln 13, Col ${result.length + 1} (${result.length - suffix} selected)`,{exact:true}).first().waitFor({timeout:10000});
  step(proofLabels.I064,'Selected only the line suffix, confirmed by the exact caret location and number of selected characters.');

  const expected = fixturePath(project);
  await goTo(page,6,12);
  assert.equal(await clipboardContainsFile(expected),false,'The fixture path was already on the clipboard before the keypress.');
  await page.keyboard.press('Control+Shift+c');
  let found = false;
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !found) {
    found = await clipboardContainsFile(expected);
    if (!found) await delay(100);
  }
  assert.equal(found,true,'The active Java file absolute path did not reach the Windows clipboard.');
  step(proofLabels.I025,'Copied the active Java file absolute path. The Windows clipboard matched the owned fixture path after the keypress.');
  assert.equal(fs.readFileSync(expected,'utf8'),source.join('\n'));
}

module.exports = { proofLabels,seedJavaEditorKeyProofs,exerciseJavaEditorKeyProofs,clipboardContainsFile };
