'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture,placeCursor } = require('./desktop-native-declaration-usage.cjs');
const binaryFixture = require('./helpers/binary-ancestor-completion-fixture');

const file = 'SecondCompletionShortcut.java';
const publicType = 'LayerSecondVisible';
const privateType = 'LayerSecondHidden';
const privateNested = 'LayerSecondNested';
const publicMethod = 'layerSecondAccessible';
const privateMethod = 'layerSecondSecret';
const staticVisible = 'layerSecondStaticAccessible';
const staticHidden = 'layerSecondStaticSecret';
const packageMethod = 'layerSecondPackageOnly';
const prefix = 'LayerSec';
const memberPrefix = 'layerSecond';
const packageName = 'dev.rocketbrain.secondtypes';
const body = [
  'package dev.rocketbrain;',
  'import ' + packageName + '.' + publicType + ';',
  'import ' + packageName + '.LayerSecondFacade;',
  'final class SecondCompletionShortcut {',
  '    Object create() {',
  '        return new ' + prefix + '();',
  '    }',
  '    int read(' + publicType + ' receiver) {',
  '        return receiver.' + memberPrefix + '(7);',
  '    }',
  '    int readStatic() {',
  '        return ' + publicType + '.layerSecondStat(3);',
  '    }',
  '    int readDelegate(LayerSecondFacade facade) {',
  '        return facade.delegate.' + memberPrefix + '(9);',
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
    '    public static int ' + staticVisible + '(int value) { return value; }\n' +
    '    private static int ' + staticHidden + '(int value) { return value * 3; }\n' +
    '    int ' + packageMethod + '(int value) { return value * 4; }\n' +
    '    private int ' + privateMethod + '(int value) { return value * 2; }\n}\n',{flag:'wx'});
  fs.writeFileSync(path.join(types,privateType + '.java'),
    'package ' + packageName + ';\nclass ' + privateType + ' {}\n',{flag:'wx'});
  fs.writeFileSync(path.join(types,'LayerSecondFacade.java'),
    'package ' + packageName + ';\npublic class LayerSecondFacade {\n' +
    '    public final ' + publicType + ' delegate = new ' + publicType + '();\n}\n',{flag:'wx'});
}

async function openShortcutFixture(page) {
  const current = viewLines(page).first();
  if (await current.isVisible()) await current.click({timeout:10000});
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file,{timeout:10000});
  await picker(page).getByText(file,{exact:true}).first().click({timeout:15000});
  await picker(page).waitFor({state:'hidden',timeout:10000});
}

async function pickExpandedCompletion(page,ordinaryOption,expandedOption,label,repeatBasic=false,
  { detail=/access must be changed separately/, requireOrdinary=false, exactOwner, absent=[] }={}) {
  const ordinary = workbench(page).locator('.monaco-editor .suggest-widget.visible:visible').first();
  if (repeatBasic && await ordinary.isVisible()) {
    await page.keyboard.press('Escape');
    await ordinary.waitFor({state:'hidden',timeout:10000});
  }
  if (repeatBasic || !await ordinary.isVisible()) await page.keyboard.press('Control+Space');
  const ordinaryCandidate = ordinary.locator('.monaco-list-row').filter({hasText:ordinaryOption}).first();
  if (repeatBasic || requireOrdinary) {
    await ordinaryCandidate.waitFor({timeout:12000});
    assert.equal(await ordinary.locator('.monaco-list-row').filter({hasText:expandedOption}).count(),0);
  } else if (await ordinaryCandidate.waitFor({timeout:2500}).then(() => true, () => false)) {
    assert.equal(await ordinary.locator('.monaco-list-row').filter({hasText:expandedOption}).count(),0);
  }
  await page.keyboard.press(repeatBasic ? 'Control+Space' : 'Control+Alt+Space');
  await ordinary.waitFor({state:'hidden',timeout:10000});
  await picker(page).getByText(label,{exact:true}).first().waitFor({timeout:25000});
  await picker(page).getByText(detail).first().waitFor({timeout:10000});
  if (exactOwner) await picker(page).getByText(exactOwner,{exact:true}).first().waitFor({timeout:10000});
  for (const name of absent) assert.equal(await picker(page).getByText(name,{exact:true}).count(),0);
  await picker(page).getByText(expandedOption,{exact:true}).first().click({timeout:10000});
}

async function restoreShortcutFixture(page) {
  await page.keyboard.press('Control+z');
}

async function exerciseSecondCompletionShortcut(page,step) {
  await openShortcutFixture(page);
  await placeCursor(page,prefix + '();',prefix.length - 1);
  await pickExpandedCompletion(page,publicType,privateType,'Expanded Java Types');
  await viewLines(page).filter({hasText:packageName + '.' + privateType}).first().waitFor({timeout:15000});
  step('Java editor → Ctrl+Alt+Space','Found and inserted a package-private type missing from ordinary Java suggestions, with its exact package and an explicit access requirement.');
  await restoreShortcutFixture(page);
  await viewLines(page).filter({hasText:prefix + '();'}).first().waitFor({timeout:10000});
}

async function exercisePrivateSecondCompletionShortcut(page,step) {
  await openShortcutFixture(page);
  await placeCursor(page,prefix + '();',prefix.length - 1);
  await pickExpandedCompletion(page,publicType,privateNested,'Expanded Java Types');
  await viewLines(page).filter({hasText:packageName + '.' + publicType + '.' + privateNested}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  await placeCursor(page,'receiver.' + memberPrefix + '(7)','receiver.'.length + memberPrefix.length - 1);
  await pickExpandedCompletion(page,publicMethod,privateMethod,'Expanded Java Members');
  await viewLines(page).filter({hasText:'receiver.' + privateMethod + '(7)'}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  step('Java editor → Ctrl+Alt+Space','Found a private static nested type and a private instance method that ordinary Java suggestions excluded. The existing call argument was preserved.');

  const staticPrefix = publicType + '.layerSecondStat';
  await placeCursor(page,staticPrefix + '(3)',staticPrefix.length - 1);
  await pickExpandedCompletion(page,staticVisible,staticHidden,'Expanded Java Members',true);
  await viewLines(page).filter({hasText:publicType + '.' + staticHidden + '(3)'}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  step('Java editor → Ctrl+Space twice','Opened ordinary completion on the first press and inserted a private static method from the second press. The argument was preserved.');

  const qualifiedPrefix = 'facade.delegate.' + memberPrefix;
  await placeCursor(page,qualifiedPrefix + '(9)',qualifiedPrefix.length - 1);
  await pickExpandedCompletion(page,publicMethod,packageMethod,'Expanded Java Members');
  await viewLines(page).filter({hasText:'facade.delegate.' + packageMethod + '(9)'}).first().waitFor({timeout:15000});
  await restoreShortcutFixture(page);
  step('Java qualified member → Ctrl+Alt+Space','Followed the field declaration to its instance type and inserted a package-private method. The argument was preserved.');
}

const inheritedFixture = 'ExpandedInheritedShortcut.java';
const expandedPackage = 'dev.rocketbrain.expandedkeys';
const inheritedType = 'ExpandedChild';
const inherited = 'keymapInheritedProtected';
const unimported = 'keymapUnimportedTool';
const inheritedCall = 'receiver.keymapInh(7)';
const unimportedCall = 'keymapUnim(4)';
const completedStatic = expandedPackage + '.ExpandedUtilities.' + unimported + '(4)';
const expandedProofLabels = {
  inherited: 'Java inherited member → Ctrl+Alt+Space',
  static: 'Java unimported static method → Ctrl+Space twice'
};

function seedInheritedSecondCompletionShortcut(project) {
  const root = path.join(project,'src','main','java','dev','rocketbrain');
  const types = path.join(root,'expandedkeys');
  fs.mkdirSync(types,{recursive:true});
  fs.writeFileSync(path.join(root,inheritedFixture),[
    'package dev.rocketbrain;',
    'import ' + expandedPackage + '.' + inheritedType + ';',
    'final class ExpandedInheritedShortcut {',
    '    int inherited(' + inheritedType + ' receiver) { return ' + inheritedCall + '; }',
    '    int qualified() { return ' + unimportedCall + '; }',
    '    int keymapUnimportedLocal(int value) { return value; }',
    '}', ''
  ].join('\n'),{flag:'wx'});
  fs.writeFileSync(path.join(types,'ExpandedParent.java'),[
    'package ' + expandedPackage + ';','public class ExpandedParent {',
    '    public int keymapInheritedVisible(int value) { return value; }',
    '    protected int ' + inherited + '(int value) { return value * 2; }',
    '    private int keymapInheritedPrivate(int value) { return value * 4; }',
    '}', ''
  ].join('\n'),{flag:'wx'});
  fs.writeFileSync(path.join(types,inheritedType + '.java'),
    'package ' + expandedPackage + ';\npublic final class ' + inheritedType + ' extends ExpandedParent {}\n',{flag:'wx'});
  fs.writeFileSync(path.join(types,'ExpandedUtilities.java'),[
    'package ' + expandedPackage + ';','public final class ExpandedUtilities {',
    '    public static int ' + unimported + '(int value) { return value * 3; }',
    '    public int keymapUnimportedInstance(int value) { return value * 4; }',
    '    private static int keymapUnimportedPrivate(int value) { return value * 5; }',
    '}', ''
  ].join('\n'),{flag:'wx'});
}

async function exerciseInheritedSecondCompletionShortcut(page,step,selection=Object.keys(expandedProofLabels)) {
  const failures = [];
  for (const id of selection) {
    assert.ok(Object.hasOwn(expandedProofLabels,id));
    try {
      await openSqlFixture(page,inheritedFixture);
      if (id === 'inherited') {
        await placeCursor(page,inheritedCall,inheritedCall.indexOf('(')-1);
        await pickExpandedCompletion(page,'keymapInheritedVisible',inherited,'Expanded Java Members',false,
          { detail:/Protected inherited instance method.*access must be changed separately/u,
            requireOrdinary:true,exactOwner:expandedPackage + '.ExpandedParent#' + inherited,
            absent:['keymapInheritedPrivate'] });
        await viewLines(page).filter({hasText:'receiver.' + inherited + '(7)'}).first().waitFor({timeout:15000});
        await restoreShortcutFixture(page);
        await viewLines(page).filter({hasText:inheritedCall}).first().waitFor({timeout:10000});
        step(expandedProofLabels[id],'Matched the actual protected parent method absent from ordinary completion, kept the receiver and argument, and undid the edit.');
      } else {
        await placeCursor(page,unimportedCall,unimportedCall.indexOf('(')-1);
        await pickExpandedCompletion(page,'keymapUnimportedLocal',unimported,'Unimported Java Static Methods',true,
          { detail:/Unimported static method.*insert qualified name/u,
            exactOwner:expandedPackage + '.ExpandedUtilities.' + unimported,
            absent:['keymapUnimportedPrivate','keymapUnimportedInstance'] });
        await viewLines(page).filter({hasText:completedStatic}).first().waitFor({timeout:15000});
        await restoreShortcutFixture(page);
        await viewLines(page).filter({hasText:unimportedCall}).first().waitFor({timeout:10000});
        step(expandedProofLabels[id],'Expanded an ordinary Java suggestion list with the unimported static source method and inserted its qualified call while preserving the argument.');
      }
    } catch (error) {
      failures.push(new Error(id + ': ' + error.message.split('\n')[0],{cause:error}));
      if (await picker(page).isVisible()) await page.keyboard.press('Escape');
    }
  }
  if (failures.length) throw new AggregateError(failures,failures.map(error=>error.message).join(' | '));
}

const binaryProofLabels = {
  inherited: 'Java binary inherited method → Ctrl+Alt+Space',
  field: 'Java binary inherited field → Ctrl+Space twice'
};

async function exerciseBinarySecondCompletionShortcut(page,step) {
  for (const [kind,initial,visible,member,repeatBasic] of [
    ['inherited',binaryFixture.methodCall,'binaryExactVisible',binaryFixture.method,false],
    ['field',binaryFixture.fieldAccess,'binaryFieldVisible',binaryFixture.field,true]
  ]) {
    await openSqlFixture(page,binaryFixture.consumer);
    const request=initial.split('(')[0];
    await placeCursor(page,initial,request.length-1);
    await pickExpandedCompletion(page,visible,member,'Expanded Java Members',repeatBasic,{
      detail:/Protected inherited binary instance (method|field).*access must be changed separately/u,
      requireOrdinary:true,exactOwner:binaryFixture.packageName+'.'+binaryFixture.grandparent+'#'+member,
      absent:['binaryExactShadowed','binaryExactStatic','binaryExactPrivate']
    });
    const completed='receiver.'+member+initial.slice(request.length)+(repeatBasic?';':'');
    await viewLines(page).filter({hasText:completed}).first().waitFor({timeout:15000});
    await restoreShortcutFixture(page);
    await viewLines(page).filter({hasText:initial}).first().waitFor({timeout:10000});
    step(binaryProofLabels[kind],'Matched the exact protected JAR member absent from ordinary completion, edited the identifier only, and undid the edit.');
  }
}

module.exports = { seedSecondCompletionShortcut,exerciseSecondCompletionShortcut,exercisePrivateSecondCompletionShortcut,
  seedInheritedSecondCompletionShortcut,exerciseInheritedSecondCompletionShortcut,expandedProofLabels,
  seedBinarySecondCompletionShortcut:binaryFixture.seedBinaryAncestor,exerciseBinarySecondCompletionShortcut,binaryProofLabels };
