'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');

const file = 'ContextRun.java';
const marker = 'JAVA_CONTEXT_EXACT_TARGET';
const labels = Object.freeze({
  I151:'Active Java main → Shift+F10',
  I153:'Active Java main → Shift+F9'
});
const area = page=>page.locator('[id="workbench.parts.editor"]');
const lines = page=>area(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page=>page.locator('.quick-input-widget:visible').first();

function seedJavaContextLaunch(project) {
  const source = [
    'package dev.rocketbrain;',
    '',
    'final class ContextRun {',
    '    public static void main(String[] args) {',
    '        String message = "' + marker + '";',
    '        System.out.println(message);',
    '    }',
    '}',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',file),source,{flag:'wx'});
}

async function waitFor(page,predicate,message) {
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    if (await predicate(page)) return;
    await delay(125);
  }
  throw Error(message);
}

async function exerciseJavaContextLaunch(page,step) {
  const current = lines(page).first();
  if (await current.isVisible()) await current.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:12000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await area(page).getByRole('tab',{name:/\bContextRun\.java\b/,selected:true}).first().waitFor({timeout:10000});
  const source = lines(page).filter({hasText:/println\(message\)/u});
  await source.first().click({timeout:10000});

  await page.keyboard.press('Shift+F10');
  await waitFor(page,async target=>{
    if (await picker(target).isVisible()) throw Error('Context run opened a chooser instead of starting the active Java class.');
    for (const frame of target.frames()) {
      const output = frame.locator('#session-output');
      if (await output.isVisible().catch(()=>false) &&
          (await output.textContent()).includes(marker) &&
          /Finished/.test(await frame.locator('#run-status').textContent())) return true;
    }
    return false;
  },'Context run did not execute the selected Java main and report its output.');
  step(labels.I151,'Launched the unsaved-profile main from the focused Java source, checked its unique JVM output, and saw it finish without opening the chooser for the unrelated saved App.');

  await source.first().click({timeout:10000});
  await page.keyboard.press('Control+F8');
  await page.keyboard.press('Shift+F9');
  await waitFor(page,async target=>{
    if (await picker(target).isVisible()) throw Error('Context debug opened a chooser instead of launching the active Java class.');
    return source.evaluateAll(nodes=>nodes.some(line=>{
      const bounds = line.getBoundingClientRect();
      const center = (bounds.top+bounds.bottom)/2;
      return [...line.closest('.monaco-editor').querySelectorAll('.debug-top-stack-frame-line')].some(mark=>{
        const frame = mark.getBoundingClientRect();
        return center >= frame.top && center < frame.bottom;
      });
    }));
  },'Context debug did not reach the breakpoint in the selected Java main.');
  step(labels.I153,'Debugged the main at the focused Java source and stopped at its breakpoint with the unrelated saved configuration still present.');
  await page.keyboard.press('Control+F2');
  await area(page).locator('.debug-top-stack-frame-line').first().waitFor({state:'hidden',timeout:12000});
}

module.exports = {labels,seedJavaContextLaunch,exerciseJavaContextLaunch};
