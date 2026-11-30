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
  '    private static final int emptyWrong = 0;',
  '    java.util.Optional<String> optional() { return java.util.Optional.empty(); }',
  '    java.util.List<String> names(String[] visibleNames, Integer[] visibleDecoys) {',
  '        return java.util.Arrays.asList(visibleNames);',
  '    }',
  '    String numbered(int quantity) { return java.lang.String.valueOf(quantity); }',
  '    String nested(boolean useName, String nestedName, Integer nestedDecoy) {',
  '        return useName ? nestedName : "fallback";',
  '    }',
  '    private final String priorityLabel = "value";',
  '    private final int priorityLabelCount = 3;',
  '    String unqualifiedField() { return priorityLabel; }',
  '    private String localLabel() { return priorityLabel; }',
  '    private int localLabelCount() { return priorityLabelCount; }',
  '    private String localLabelWithArguments(String value) { return value; }',
  '    String unqualifiedGetter() { return localLabel(); }',
  '    private String findKey(int value) { return "key" + value; }',
  '    private int findKey(String value) { return -1; }',
  '    private int findKnown(int value) { return value; }',
  '    String unqualifiedTypedCall() { return findKey(19 /* keep argument */); }',
  '    java.util.Set<? extends Number> bounded(java.util.List<Integer> boundValues, java.util.List<String> boundNames) {',
  '        return new java.util.LinkedHashSet<>(boundValues);',
  '    }',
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

async function complete(page,{row,token,prefix,expected,choice,excluded,repeatTitle}) {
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
  if (repeatTitle) {
    assert.equal(await picker(page).getByText(choice,{exact:true}).count(),0);
    await page.keyboard.press('Control+Shift+Space');
    await picker(page).getByText('Complete '+expected+' · '+repeatTitle,{exact:true}).first().waitFor({timeout:42000});
  }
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
  const row=source.findIndex(line=>line.includes('return java.util.Optional.empty()'))+1;
  await complete(page,{row,token:'java.util.Optional.empty()',prefix:'emp',expected:'java.util.Optional<java.lang.String>',
    choice:'Optional.empty()',excluded:'ExpectedProposalsShortcut.emptyWrong',repeatTitle:'Static members'});
  step('Java expected static member → Ctrl+Shift+Space twice',
    'Expanded the same expected-type picker and accepted a compiler-verified zero-argument static method.');
}

async function exerciseExpectedCollections(page,step) {
  await open(page);
  const row=source.findIndex(line=>line.includes('return java.util.Arrays.asList(visibleNames)'))+1;
  await complete(page,{row,token:'java.util.Arrays.asList(visibleNames)',prefix:'visible',expected:'java.util.List<java.lang.String>',
    choice:'Arrays.asList(visibleNames)',excluded:'Arrays.asList(visibleDecoys)',repeatTitle:'Collection conversions'});
  step('Java array conversion → Ctrl+Shift+Space twice',
    'Expanded the same picker, accepted the compiler-verified list view of the visible String array, and excluded the Integer array.');
}

async function exerciseExpectedNested(page,step) {
  await open(page);
  const row=source.findIndex(line=>line.includes('return useName ?'))+1;
  await complete(page,{row,token:'nestedName',prefix:'nested',expected:'java.lang.String',
    choice:'nestedName',excluded:'nestedDecoy'});
  step('Java conditional result → Ctrl+Shift+Space',
    'Completed the attributed String value inside a ternary branch without including the Integer decoy.');
}

async function exerciseExpectedStaticArguments(page,step) {
  await open(page);
  const token='java.lang.String.valueOf(quantity)';
  const row=source.findIndex(line=>line.includes(token))+1;
  await complete(page,{row,token,prefix:'valueO',expected:'java.lang.String',
    choice:'String.valueOf(quantity)',excluded:'String.valueOf(visibleDecoys)',repeatTitle:'Static members'});
  step('Java expected static argument → Ctrl+Shift+Space twice',
    'Accepted the exact static String.valueOf(int) overload with the visible int operand and retained the verified source binding.');
}

async function exerciseExpectedVisibleMembers(page,step) {
  await open(page);
  const field=source.findIndex(line=>line.includes('return priorityLabel;'))+1;
  await complete(page,{row:field,token:'priorityLabel',prefix:'priorityLa',expected:'java.lang.String',
    choice:'priorityLabel',excluded:'priorityLabelCount'});
  step('Java expected instance field → Ctrl+Shift+Space',
    'Completed the accessible instance field from a bare prefix and excluded its Integer-valued sibling.');
  const getter=source.findIndex(line=>line.includes('return localLabel();'))+1;
  await complete(page,{row:getter,token:'localLabel()',prefix:'localLa',expected:'java.lang.String',
    choice:'localLabel()',excluded:'localLabelCount()'});
  step('Java expected unqualified getter → Ctrl+Shift+Space',
    'Completed the compiler-verified zero-argument instance method directly from an unqualified prefix.');
}

async function exerciseExpectedWildcardBounds(page,step) {
  await open(page);
  const token='new java.util.LinkedHashSet<>(boundValues)';
  const row=source.findIndex(line=>line.includes(token))+1;
  await complete(page,{row,token,prefix:'bound',expected:'java.util.Set<? extends java.lang.Number>',
    choice:'new LinkedHashSet<>(boundValues)',excluded:'new LinkedHashSet<>(boundNames)',repeatTitle:'Collection conversions'});
  step('Java expected wildcard collection → Ctrl+Shift+Space twice',
    'Copied the visible List<Integer> into the requested upper-bounded Set and excluded a String list.');
}

async function exerciseExpectedTypedCall(page,step) {
  await open(page);
  const row=source.findIndex(line=>line.includes('return findKey(19'))+1;
  await complete(page,{row,token:'findKey',prefix:'findK',expected:'java.lang.String',
    choice:'findKey()',excluded:'findKnown()'});
  step('Java expected unqualified typed call → Ctrl+Shift+Space',
    'Completed the method from its prefix, retained the typed argument and its comment, and excluded the incompatible overload.');
}

module.exports={seedExpectedProposals,exerciseExpectedProposals,exerciseExpectedCollections,exerciseExpectedNested,exerciseExpectedStaticArguments,
  exerciseExpectedVisibleMembers,exerciseExpectedWildcardBounds,exerciseExpectedTypedCall};
