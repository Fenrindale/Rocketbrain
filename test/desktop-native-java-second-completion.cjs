'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = 'SecondCompletionShortcut.java';
const publicType = 'LayerSecondVisible';
const privateType = 'LayerSecondHidden';
const privateNested = 'LayerSecondNested';
const publicMethod = 'layerSecondAccessible';
const privateMethod = 'layerSecondSecret';
const prefix = 'LayerSec';
const packageName = 'dev.rocketbrain.secondtypes';
const body = [
  'package dev.rocketbrain;',
  'import ' + packageName + '.' + publicType + ';',
  'final class SecondCompletionShortcut {',
  '    Object create() {',
  '        return new ' + publicType + '();',
  '    }',
  '    int read(' + publicType + ' receiver) {',
  '        return receiver.' + publicMethod + '(7);',
  '    }',
  '}',
  ''
].join('\n');
const workbench = page => page.locator('[id="workbench.parts.editor"]');
const viewLines = page => workbench(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSecondCompletionShortcut(project) {
  const root = path.join(project,'src','main','java','dev','rocketbrain');
  const types = path.join(root,'secondtypes');
  fs.mkdirSync(types,{recursive:true});
  fs.writeFileSync(path.join(root,file),body,{flag:'wx'});
  fs.writeFileSync(path.join(types,publicType + '.java'),
    'package ' + packageName + ';\npublic class ' + publicType + ' {\n' +
    '    private static class ' + privateNested + ' {}\n' +
    '    public int ' + publicMethod + '(int value) { return value; }\n' +
    '    private int ' + privateMethod + '(int value) { return value * 2; }\n}\n',{flag:'wx'});
  fs.writeFileSync(path.join(types,privateType + '.java'),
    'package ' + packageName + ';\nclass ' + privateType + ' {}\n',{flag:'wx'});
}

async function openShortcutFixture(page) {
  const current = viewLines(page).first();
  if (await current.isVisible()) await current.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:15000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
}

async function replaceWithPrefix(page,row,original,query) {
  const line = body.split('\n')[row-1];
  const column = line.indexOf(original) + 1;
  assert.ok(column > 0);
  await viewLines(page).filter({hasText:line.trim()}).first().click({timeout:12000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText(row + ':' + column);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText(`Ln ${row}, Col ${column}`,{exact:true}).first().waitFor({timeout:10000});
  for (let i=0;i<original.length;i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.insertText(query);
  await viewLines(page).filter({hasText:line.trim().replace(original,query)}).first().waitFor({timeout:10000});
}

async function pickExpandedCompletion(page,ordinaryOption,expandedOption,label) {
  const ordinary = workbench(page).locator('.monaco-editor .suggest-widget.visible:visible').first();
  await ordinary.locator('.monaco-list-row').filter({hasText:ordinaryOption}).first().waitFor({timeout:15000});
  assert.equal(await ordinary.locator('.monaco-list-row').filter({hasText:expandedOption}).count(),0);
  await page.keyboard.press('Control+Alt+Space');
  await ordinary.waitFor({state:'hidden',timeout:10000});
  await picker(page).getByText(label,{exact:true}).first().waitFor({timeout:25000});
  await picker(page).getByText(/access must be changed separately/).first().waitFor({timeout:10000});
  await picker(page).getByText(expandedOption,{exact:true}).first().click({timeout:10000});
}

async function restoreShortcutFixture(page) {
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(body);
  await page.keyboard.press('Control+s');
}

async function exerciseSecondCompletionShortcut(page,step) {
  await openShortcutFixture(page);
  await replaceWithPrefix(page,5,publicType,prefix);
  await pickExpandedCompletion(page,publicType,privateType,'Expanded Java Types');
  await viewLines(page).filter({hasText:packageName + '.' + privateType}).first().waitFor({timeout:15000});
  step('Java editor → Ctrl+Alt+Space','Found and inserted a package-private type missing from ordinary Java suggestions, with its exact package and an explicit access requirement.');
  await restoreShortcutFixture(page);
}

async function exercisePrivateSecondCompletionShortcut(page,step) {
  await openShortcutFixture(page);
  await replaceWithPrefix(page,5,publicType,prefix);
  await pickExpandedCompletion(page,publicType,privateNested,'Expanded Java Types');
  await viewLines(page).filter({hasText:packageName + '.' + publicType + '.' + privateNested}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  await replaceWithPrefix(page,8,publicMethod,'layerSecond');
  await pickExpandedCompletion(page,publicMethod,privateMethod,'Expanded Java Members');
  await viewLines(page).filter({hasText:'receiver.' + privateMethod + '(7)'}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  step('Java editor → Ctrl+Alt+Space','Found a private static nested type and a private instance method that ordinary Java suggestions excluded. The existing call argument was preserved.');
}

module.exports = { seedSecondCompletionShortcut,exerciseSecondCompletionShortcut,exercisePrivateSecondCompletionShortcut };
