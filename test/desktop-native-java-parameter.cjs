'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'IntroduceParameterShortcut.java';
const text = [
  'package dev.rocketbrain;',
  '',
  'final class IntroduceParameterShortcut {',
  '    int run() { return score(9); }',
  '    private static int score(int seed) {',
  '        return 73;',
  '    }',
  '}',
  ''
].join('\n');
const expressionFile='ParameterExpressionShortcut.java';
const callerFile='ParameterExpressionCaller.java';
const expression='BASE * 2 + 3';
const expressionSource=[
  'package dev.rocketbrain;',
  'final class ParameterExpressionShortcut {',
  '    private static final int BASE = 12;',
  '    static int score(int seed) {',
  '        return '+expression+';',
  '    }',
  '}', ''
].join('\n');
const callerSource=[
  'package dev.rocketbrain;',
  'final class ParameterExpressionCaller {',
  '    int run() { return ParameterExpressionShortcut.score(9); }',
  '}', ''
].join('\n');
const dependentFile='ParameterDependentShortcut.java';
const dependentCaller='ParameterDependentCaller.java';
const dependentExpression='doubled + 5';
const dependentSource=[
  'package dev.rocketbrain;',
  'final class ParameterDependentShortcut {',
  '    static int score(int scale, int unrelated) {',
  '        final int doubled = scale * 2;',
  '        return '+dependentExpression+';',
  '    }',
  '    static int score(long scale, int unrelated) { return -1; }',
  '}', ''
].join('\n');
const dependentCallerSource=[
  'package dev.rocketbrain;',
  'final class ParameterDependentCaller {',
  '    private int counter;',
  '    private int next() { return ++counter; }',
  '    int safe() { return ParameterDependentShortcut.score(7, next()); }',
  '    int effectful() { return ParameterDependentShortcut.score(next(), next()); }',
  '    int overload() { return ParameterDependentShortcut.score(7L, 1); }',
  '}', ''
].join('\n');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const modal = page => page.locator('.monaco-dialog-box:visible');

function seedIntroduceParameterShortcut(project) {
  const source=path.join(project,'src','main','java','dev','rocketbrain');
  fs.writeFileSync(path.join(source,file),text,{flag:'wx'});
  fs.writeFileSync(path.join(source,expressionFile),expressionSource,{flag:'wx'});
  fs.writeFileSync(path.join(source,callerFile),callerSource,{flag:'wx'});
}

function seedDependentParameterShortcut(project) {
  const source=path.join(project,'src','main','java','dev','rocketbrain');
  fs.writeFileSync(path.join(source,dependentFile),dependentSource,{flag:'wx'});
  fs.writeFileSync(path.join(source,dependentCaller),dependentCallerSource,{flag:'wx'});
}

async function openSource(page,name) {
  const active = lines(page).first();
  if (await active.isVisible()) await active.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(name,{timeout:10000});
  await picker(page).getByText(name,{exact:true}).first().click({timeout:15000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
}

async function exerciseIntroduceParameterShortcut(page,step) {
  await openSource(page,file);
  await lines(page).filter({hasText:/return\s+73;/}).first().click({timeout:10000});
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({timeout:10000});
  await page.keyboard.insertText('6:17');
  await page.keyboard.press('Enter');
  await picker(page).waitFor({state:'hidden',timeout:10000});
  await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln 6, Col 17',{exact:true}).first().waitFor({timeout:10000});
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('answer',{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText('Keep Original Calls',{exact:true}).first().click({timeout:45000});
  const apply = modal(page).getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await editor(page).getByRole('tab',{name:/Introduce Java Parameter.*answer.*IntroduceParameterShortcut\.java/})
    .first().waitFor({timeout:12000});
  await apply.click({timeout:10000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await editor(page).getByRole('tab',{name:/^IntroduceParameterShortcut\.java\b/}).first().click({timeout:10000});
  await lines(page).filter({hasText:/private\s+static\s+int\s+score\(int\s+seed,\s+int\s+answer\)/}).first().waitFor({timeout:12000});
  await lines(page).filter({hasText:/return\s+score\(.*73/}).first().waitFor({timeout:10000});
  await lines(page).filter({hasText:/return\s+answer;/}).first().click({timeout:10000});
  await page.keyboard.press('Control+z');
  await lines(page).filter({hasText:/return\s+73;/}).first().waitFor({timeout:10000});
  step('Java editor → Ctrl+Alt+P','Introduced a trailing parameter from a scalar return, verified the retained forwarding signature in the review, and restored the original method with one Undo.');

  await page.keyboard.press('Control+s');
  await openSource(page,expressionFile);
  await placeCursor(page,expression,4);
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('weight',{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText('Update Workspace Calls',{exact:true}).first().click({timeout:45000});
  await apply.waitFor({timeout:60000});
  await apply.click({timeout:10000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await openSource(page,expressionFile);
  await lines(page).filter({hasText:/static\s+int\s+score\(int\s+seed,\s*int\s+weight\)/u}).first().waitFor({timeout:12000});
  await lines(page).filter({hasText:/return\s+weight;/u}).first().waitFor({timeout:12000});
  await openSource(page,callerFile);
  await lines(page).filter({hasText:/ParameterExpressionShortcut\.score\(9,\s*\(?\(12\)\s*\*\s*2\s*\+\s*3\)?\);/u}).first().waitFor({timeout:12000});
  step('Java expression and callers → Ctrl+Alt+P','Moved a selected compile-time expression into a new parameter, applied the review, and verified the direct call in another Java file.');
}

async function exerciseDependentParameterShortcut(page,step) {
  await openSource(page,dependentFile);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  await placeCursor(page,dependentExpression,5);
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('prepared',{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText(/1 verified direct call.*1 keep the original signature/u).first().waitFor({timeout:55000});
  await picker(page).getByText('Update Workspace Calls',{exact:true}).first().click({timeout:10000});
  const apply=modal(page).getByRole('button',{name:'Apply Refactoring',exact:true});
  await apply.waitFor({timeout:60000});
  await apply.click({timeout:10000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await openSource(page,dependentFile);
  await lines(page).filter({hasText:'score(int scale, int unrelated, int prepared)'}).first().waitFor({timeout:12000});
  await lines(page).filter({hasText:'return prepared;'}).first().waitFor({timeout:10000});
  await openSource(page,dependentCaller);
  await lines(page).filter({hasText:/ParameterDependentShortcut\.score\(7,\s+next\(\),\s+.*\(\(int\)\(7\)\)/u}).first().waitFor({timeout:12000});
  await lines(page).filter({hasText:/ParameterDependentShortcut\.score\(next\(\),\s+next\(\)\);/u}).first().waitFor({timeout:10000});
  await lines(page).filter({hasText:/ParameterDependentShortcut\.score\(7L,\s+1\);/u}).first().waitFor({timeout:10000});
  step('Java parameter dependencies and safe callers → Ctrl+Alt+P',
    'Introduced a primitive parameter from a final alias of a formal input, updated the compatible call, and retained the effectful call and sibling overload.');
}

const instanceFile = 'ParameterInstanceShortcut.java';
const instanceExpression = 'left * 2 + 5';
const instanceProof = 'Java private instance parameter → Ctrl+Alt+P';

function seedInstanceParameterShortcut(project) {
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',instanceFile), [
    'package dev.rocketbrain;', '', 'final class ParameterInstanceShortcut {',
    '    private static ParameterInstanceShortcut acquire() { return new ParameterInstanceShortcut(); }',
    '    private static int next() { return 2; }',
    '    private int score(int left, int salt) {',
    '        if (salt < 0) throw new IllegalArgumentException();',
    '        return ' + instanceExpression + ';',
    '    }',
    '    static int stable() { return acquire().score(7, next()); }',
    '    static int effectful() { return acquire().score(next(), next()); }',
    '}', ''
  ].join('\n'), {flag:'wx'});
}

async function exerciseInstanceParameterShortcut(page,step) {
  await openSource(page,instanceFile);
  await placeCursor(page,instanceExpression,2);
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('computed',{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText('Update Workspace Calls',{exact:true}).first().click({timeout:60000});
  await modal(page).getByRole('button',{name:'Apply Refactoring',exact:true}).click({timeout:60000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await openSource(page,instanceFile);
  for(const expected of [
    /private\s+int\s+score\(int\s+left,\s+int\s+salt,\s+int\s+computed\)/u,
    /return\s+computed;/u,
    /acquire\(\)\.score\(7,\s+next\(\),\s+.*\(\(int\)\(7\)\)/u,
    /acquire\(\)\.score\(next\(\),\s+next\(\)\);/u
  ]) await lines(page).filter({hasText:expected}).first().waitFor({timeout:15000});
  step(instanceProof,'Introduced a parameter in a private instance method, preserving its receiver and the original overload for the effectful caller.');
}

const finalClassFile = 'FinalParameterShortcut.java';
const finalCallerFile = 'FinalParameterConsumer.java';
const finalExpression = 'value * 2 + 5';
const finalClassProof = 'Java final class public method → Ctrl+Alt+P';

function seedFinalClassParameterShortcut(project) {
  const source = path.join(project,'src','main','java','dev','rocketbrain');
  const files = {
    [finalClassFile]:[
      'package dev.rocketbrain;', 'public final class FinalParameterShortcut implements ParameterShortcutContract {',
      '    @Override',
      '    public int score(int value, int salt) {',
      '        if (salt < 0) throw new IllegalArgumentException();',
      '        return '+finalExpression+';',
      '    }',
      '    public int score(long value, int salt) { return -1; }',
      '}', ''
    ],
    [finalCallerFile]:[
      'package dev.rocketbrain;', 'final class FinalParameterConsumer {',
      '    private int counter;',
      '    private int next() { return ++counter; }',
      '    int direct(FinalParameterShortcut rules) { return rules.score(7, next()); }',
      '    int effectful(FinalParameterShortcut rules) { return rules.score(next(), next()); }',
      '    int dispatch(ParameterShortcutContract rules) { return rules.score(7, next()); }',
      '    int overload(FinalParameterShortcut rules) { return rules.score(7L, next()); }',
      '}', ''
    ],
    'ParameterShortcutContract.java':[
      'package dev.rocketbrain;', 'public interface ParameterShortcutContract { int score(int value, int salt); }', ''
    ]
  };
  for (const [file,lines] of Object.entries(files)) fs.writeFileSync(path.join(source,file),lines.join('\n'),{flag:'wx'});
}

async function exerciseFinalClassParameterShortcut(page,step) {
  await openSource(page,finalClassFile);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  await placeCursor(page,finalExpression,6);
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('prepared',{timeout:10000});
  await page.keyboard.press('Enter');
  await picker(page).getByText(/1 verified direct call.*1 keep the original signature/u).first().waitFor({timeout:65000});
  await picker(page).getByText('Update Workspace Calls',{exact:true}).first().click({timeout:10000});
  await modal(page).getByRole('button',{name:'Apply Refactoring',exact:true}).click({timeout:65000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await openSource(page,finalClassFile);
  for (const expected of [/@Override/u,/public int score\(int value, int salt\)/u,
    /public int score\(int value, int salt, int prepared\)/u,/return prepared;/u]) {
    await lines(page).filter({hasText:new RegExp(expected.source.replaceAll(' ', '\\s'), expected.flags)}).first().waitFor({timeout:15000});
  }
  await openSource(page,finalCallerFile);
  for (const expected of [/rules\.score\(7, next\(\), .*?\(\(int\)\(7\)\)/u,
    /rules\.score\(next\(\), next\(\)\);/u,/return rules\.score\(7, next\(\)\);/u,/rules\.score\(7L, next\(\)\);/u]) {
    await lines(page).filter({hasText:new RegExp(expected.source.replaceAll(' ', '\\s'), expected.flags)}).first().waitFor({timeout:15000});
  }
  step(finalClassProof,'Applied the reviewed overload of an existing public final-class method, migrated its exact direct caller, and preserved the interface, sibling overload, and effectful call.');
}

const openClassFile='OpenParameterShortcut.java';
const openClassProof='Java open class private delegate → Ctrl+Alt+P';
function seedOpenClassParameterShortcut(project) {
  const file=path.join(project,'src','main','java','dev','rocketbrain',openClassFile);
  fs.writeFileSync(file,[
    'package dev.rocketbrain;',
    'public class OpenParameterShortcut {',
    '    public int score(int value) { return '+finalExpression+'; }',
    '}',
    'final class OpenParameterChild extends OpenParameterShortcut {',
    '    @Override public int score(int value) { return super.score(value) + 1; }',
    '}', ''
  ].join('\n'),{flag:'wx'});
}
async function exerciseOpenClassParameterShortcut(page,step) {
  await openSource(page,openClassFile);
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  await placeCursor(page,finalExpression,6);
  await page.keyboard.press('Control+Alt+p');
  await picker(page).getByText('Introduce Java Parameter',{exact:true}).first().waitFor({timeout:10000});
  await picker(page).locator('input').first().fill('prepared',{timeout:10000});
  await page.keyboard.press('Enter');
  await modal(page).getByRole('button',{name:'Apply Refactoring',exact:true}).click({timeout:65000});
  await modal(page).waitFor({state:'hidden',timeout:10000});
  await openSource(page,openClassFile);
  for (const expected of ['private int score(int value, int prepared)','return prepared;',
    '@Override public int score(int value) { return super.score(value) + 1; }']) {
    await lines(page).filter({hasText:expected}).first().waitFor({timeout:15000});
  }
  step(openClassProof,'Introduced a private delegate without rewriting the original virtual declaration or the overriding subclass.');
}

module.exports = {seedIntroduceParameterShortcut,exerciseIntroduceParameterShortcut,seedDependentParameterShortcut,exerciseDependentParameterShortcut,
  seedOpenClassParameterShortcut,exerciseOpenClassParameterShortcut,openClassProof,
  seedInstanceParameterShortcut,exerciseInstanceParameterShortcut,instanceProof,
  seedFinalClassParameterShortcut,exerciseFinalClassParameterShortcut,finalClassProof};
