'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { patchJavaCompletionAcceptance, tabCommand, candidateCommand } =
  require('../desktop/java-completion-acceptance.cjs');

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

test('Tab mode reaches only Rocketbrain expanded candidates; ordinary JDT suggestions keep their command arguments', () => {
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
  const method = /acceptSelectedSuggestion\(o,e,n=!1\)\{[^}]+\}/.exec(patched)?.[0];
  assert.ok(method);
  const controller=vm.runInNewContext(`({${method}})`);
  let received;
  controller.widget={value:{getFocusedItem:()=>({item:'selected'})}};
  controller._insertSuggestion=(item,flags)=>{received={item,flags};};
  controller.acceptSelectedSuggestion(true,false);
  assert.equal(received.flags,4);
  controller.acceptSelectedSuggestion(true,false,true);
  assert.equal(received.flags,20);
});
