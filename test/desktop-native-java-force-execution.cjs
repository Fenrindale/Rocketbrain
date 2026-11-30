'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');
const {openSqlFixture} = require('./desktop-native-declaration-usage.cjs');

const labels = Object.freeze({
  I158:'Paused Java editor → Alt+Shift+F8',
  I164:'Paused Java editor → Ctrl+Alt+F9',
  I164Cold:'Unloaded Java class → Ctrl+Alt+F9'
});

const area = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => area(page).locator('.monaco-editor .view-lines .view-line:visible');
const app = project => path.join(project,'src','main','java','dev','rocketbrain','App.java');

function seedNativeForceExecution(project) {
  const file = app(project);
  const original = fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
  const bodyAnchor = '        Greeter greeter = new Greeter();';
  const classEnd = original.lastIndexOf('}');
  assert.equal(original.split(bodyAnchor).length,2);
  assert.ok(classEnd > original.indexOf(bodyAnchor));
  const method = [
    '    private static int forceCall(int value) {',
    '        return value + 3; // FORCE_METHOD_BREAKPOINT',
    '    }',
    ''
  ].join('\n');
  const commands = [
    '        int probe = forceCall(1); // FORCE_STEP_ORIGIN',
    '        probe += args.length; // FORCE_STEP_DESTINATION',
    '        probe += forceCall(2); // FORCE_SKIP_IN_RUN',
    '        probe *= 2; // FORCE_CURSOR_DESTINATION',
    '        probe += forceCall(3); // FORCE_RESUME_CONTROL',
    '        probe += args.length; // FORCE_COLD_ORIGIN',
    '        probe += new ColdCursorTarget().finish(probe);',
    '        if (probe < 0) throw new AssertionError();',
    bodyAnchor
  ].join('\n');
  fs.writeFileSync(file,(original.slice(0,classEnd)+method+original.slice(classEnd)).replace(bodyAnchor,commands));
  const cold = [
    'package dev.rocketbrain;',
    '',
    'final class ColdCursorTarget {',
    '    int finish(int value) {',
    '        int result = value + 5; // FORCE_COLD_TARGET',
    '        return result;',
    '    }',
    '}',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(path.dirname(file),'ColdCursorTarget.java'),cold,{flag:'wx'});
}

async function focusLine(page, text) {
  await lines(page).filter({hasText:text}).first().click({timeout:10000});
}

async function pausedAt(page, marker) {
  const candidate = lines(page).filter({hasText:marker});
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const found = await candidate.evaluateAll(nodes=>nodes.some(line=>{
      const parent = line.closest('.monaco-editor');
      if (!parent) return false;
      const bounds = line.getBoundingClientRect();
      const middle = (bounds.top + bounds.bottom) / 2;
      return [...parent.querySelectorAll('.debug-top-stack-frame-line')].some(mark=>{
        const row = mark.getBoundingClientRect();
        return middle >= row.top && middle < row.bottom;
      });
    }));
    if (found) return;
    await delay(100);
  }
  throw Error('The Java debugger did not pause at ' + marker + '.');
}

async function exerciseNativeForceExecution(page, step, recorded) {
  await area(page).getByRole('tab',{name:/\bApp\.java\b/,selected:true}).first().waitFor({timeout:10000});
  await page.keyboard.press('Alt+Shift+F9');
  const picker = page.locator('.quick-input-widget:visible').first();
  if (await picker.waitFor({timeout:1800}).then(()=>true,()=>false)) {
    await picker.getByText('Desktop smoke · Java App',{exact:true}).first().click({timeout:12000});
  }
  await pausedAt(page,'FORCE_STEP_ORIGIN');
  await focusLine(page,'FORCE_STEP_ORIGIN');
  await page.keyboard.press('Alt+Shift+F8');
  await pausedAt(page,'FORCE_STEP_DESTINATION');
  step(labels.I158,'Skipped the enabled breakpoint in the called Java method and paused on the next line in the caller.');

  await focusLine(page,'FORCE_CURSOR_DESTINATION');
  await page.keyboard.press('Control+Alt+F9');
  await pausedAt(page,'FORCE_CURSOR_DESTINATION');
  assert.equal((await recorded('force-cursor-loaded')).pending, false);
  await page.keyboard.press('F9');
  await pausedAt(page,'FORCE_METHOD_BREAKPOINT');
  step(labels.I164,'Skipped the existing method breakpoint on the way to the cursor, stopped at the selected line, and hit the same method breakpoint after ordinary Resume.');

  await page.keyboard.press('F9');
  await pausedAt(page,'FORCE_COLD_ORIGIN');
  await openSqlFixture(page,'ColdCursorTarget.java');
  await focusLine(page,'FORCE_COLD_TARGET');
  await page.keyboard.press('Control+Alt+F9');
  await pausedAt(page,'FORCE_COLD_TARGET');
  assert.equal((await recorded('force-cursor-pending')).pending, true);
  step(labels.I164Cold,'The adapter armed class preparation after the keypress and paused at the exact selected line in ColdCursorTarget.java.');
  await page.keyboard.press('Control+F2');
  await area(page).locator('.debug-top-stack-frame-line').first().waitFor({state:'hidden',timeout:12000});
}

module.exports = {labels,seedNativeForceExecution,exerciseNativeForceExecution};
