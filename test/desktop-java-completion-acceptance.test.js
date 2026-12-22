'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { patchJavaCompletionAcceptance, tabCommand, candidateCommand, jdtCommand } =
  require('../desktop/java-completion-acceptance.cjs');
const { markJdtCompletions } = require('../src/java/jdt-completion-acceptance');

const original = [
  'a.push(this._commandService.executeCommand(r.completion.command.id,...r.completion.command.arguments?[...r.completion.command.arguments]:[]).catch',
  'acceptSelectedSuggestion(o,e){let t=this.widget.value.getFocusedItem(),i=0;o&&(i|=4),e&&(i|=8),this._insertSuggestion(t,i)}',
  'id:"acceptSelectedSuggestion",precondition:D.and(jr.Visible,jr.HasFocusedSuggestion),handler(s){s.acceptSelectedSuggestion(!0,!1)},kbOpts:[{primary:2,kbExpr:D.and(jr.Visible,Ee.textInputFocus),weight:YP},{primary:3,kbExpr:D.and(jr.Visible,Ee.textInputFocus,jr.AcceptSuggestionsOnEnter,jr.MakesTextEdit),weight:YP}]'
].join('\n');

test('Code OSS accepts Tab through a separate focused-suggestion command while Enter retains its rules', () => {
  const patched = patchJavaCompletionAcceptance(original,true);
  assert.match(patched,new RegExp(`id:"${tabCommand.replaceAll('.','\\.')}".*primary:2`));
  assert.match(patched,/id:"acceptSelectedSuggestion".*primary:3/);
  assert.match(patched,/handler\(s\)\{s\.acceptSelectedSuggestion\(!0,!1,!0\)\}/);
  assert.match(patched,/jr\.AcceptSuggestionsOnEnter,jr\.MakesTextEdit/);
  assert.throws(() => patchJavaCompletionAcceptance(patched,true), /insertion point/);
});

test('JDT Enter and Tab select distinct insert and replace modes without changing other providers', () => {
  const patched = patchJavaCompletionAcceptance(original,true);
  const call = /this\._commandService\.executeCommand\(([^)]+)\)\.catch/.exec(patched)?.[1];
  assert.ok(call,'the patched Code OSS command call must remain present');
  const forward = new Function('r','e','capture',`return capture(${call});`);
  const capture = (...args) => args;
  const command = (id,args=['choice']) => ({completion:{command:{id,arguments:args}}});
  assert.deepEqual(forward(command(candidateCommand),0,capture),[candidateCommand,'choice']);
  assert.deepEqual(forward(command(candidateCommand),16,capture),[candidateCommand,'choice','tab']);
  assert.deepEqual(forward(command('org.eclipse.jdt.ls.complete'),16,capture),
    ['org.eclipse.jdt.ls.complete','choice']);
  assert.deepEqual(forward(command('org.eclipse.jdt.ls.complete',[]),0,capture),
    ['org.eclipse.jdt.ls.complete']);
  assert.deepEqual(forward({completion:{command:{id:'__vsc-delegated',$ident:`${jdtCommand} /42`,arguments:[`${jdtCommand} /42`]}}},16,capture),
    ['__vsc-delegated',`${jdtCommand} /42`]);
  const method = /acceptSelectedSuggestion\(o,e,n=!1\)\{[^}]+\}/.exec(patched)?.[0];
  assert.ok(method);
  const controller=vm.runInNewContext(`({${method}})`);
  let received;
  // Pinned CommandsConverter forwards an argument-bearing completion command
  // through its delegating ID and retains the original ID in $ident.
  const jdtIdent = `${jdtCommand} /42`;
  let focused={completion:{command:{id:'__vsc-delegated',$ident:jdtIdent,arguments:[jdtIdent]}}};
  let language='java',insertMode='insert';
  controller.widget={value:{getFocusedItem:()=>({item:focused,index:0,model:{}})}};
  controller.editor={hasModel:()=>true,getModel:()=>({getLanguageId:()=>language}),getOption:()=>({insertMode})};
  controller._insertSuggestion=(item,flags)=>{received={item,flags};};
  controller.acceptSelectedSuggestion(true,false);
  assert.equal(received.flags,4);
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,28,'JDT Tab selects the replacement end in insert-mode editors');
  insertMode='replace';
  controller.acceptSelectedSuggestion(true,false);
  assert.equal(received.flags,12,'JDT Enter selects the insertion end in replace-mode editors');
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,20);
  focused=command(candidateCommand);
  insertMode='insert';
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,20,'expanded candidates keep their guarded command edit');
  focused=command('rocketbrain.javafx.complete');
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,20,'unmarked Java providers retain Code OSS insertion');
  focused={completion:{command:{id:'__vsc-delegated',$ident:jdtIdent,arguments:[jdtIdent]}}};
  language='sql';
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,20,'other languages retain Code OSS insertion');
});

test('the source of Code OSS reads the item inside the focused suggestion', () => {
  // SuggestWidget.getFocusedItem answers { item, index, model }; reading the completion of that itself threw, and Enter and Tab did nothing from 2026-12-05 to 0.486.0.
  const text = require('node:fs').readFileSync(require.resolve('../desktop/java-completion-acceptance.cjs'), 'utf8');
  assert.equal((text.match(/\?\.item\.completion\.command\?\.\$ident/gu) ?? []).length, 2); assert.doesNotMatch(text, /[a-z]\?\.completion\.command\?/u);
});

test('marked JDT ranges preserve the right-hand identifier for Enter and a single undo restores either edit', () => {
  const patched = patchJavaCompletionAcceptance(original,true);
  const method = /acceptSelectedSuggestion\(o,e,n=!1\)\{[^}]+\}/.exec(patched)?.[0];
  const controller=vm.runInNewContext(`({${method}})`);
  class Range { constructor(start,end) { this.start=start;this.end=end; } }
  const position={line:0,character:3};
  const document={getWordRangeAtPosition:()=>new Range({line:0,character:0},{line:0,character:6})};
  const completion={range:new Range({line:0,character:0},position)};
  markJdtCompletions({Range},document,position,[completion]);
  const ident=`${jdtCommand} /1`;
  const focused={completion:{command:{id:'__vsc-delegated',$ident:ident,arguments:[ident]},
    range:completion.range}};
  controller.widget={value:{getFocusedItem:()=>({item:focused,index:0,model:{}})}};
  controller.editor={hasModel:()=>true,getModel:()=>({getLanguageId:()=> 'java'}),
    getOption:()=>({insertMode:'insert'})};
  let text='fooBAR';
  const undo=[];
  controller._insertSuggestion=(item,flags)=>{
    undo.push(text);
    const end=(flags&8 ? item.item.completion.range.replacing : item.item.completion.range.inserting).end.character;
    text='foobar'+text.slice(end);
  };
  controller.acceptSelectedSuggestion(true,false);
  assert.equal(text,'foobarBAR');
  text=undo.pop();
  assert.equal(text,'fooBAR');
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(text,'foobar');
  text=undo.pop();
  assert.equal(text,'fooBAR');
});
