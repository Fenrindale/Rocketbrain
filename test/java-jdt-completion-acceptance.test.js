'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { jdtCommand, isMarked, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand } = require('../src/java/jdt-completion-acceptance');

class Range {
  constructor(start, end) { this.start = start; this.end = end; }
}
const vscode = { Range, commands: { executeCommand() { throw Error('unset'); } } };
const position = { line: 0, character: 3 };
const document = { getWordRangeAtPosition: () => new Range({ line: 0, character: 0 }, { line: 0, character: 6 }) };

test('only JDT middleware candidates are marked and receive a separate right-hand replacement range', () => {
  const original = { command: 'java.completion.accept', title: 'Accept', arguments: ['one'] };
  const item = { label: 'foobar', range: new Range({ line: 0, character: 0 }, position), command: original };
  const list = { isIncomplete: true, items: [item] };
  assert.equal(markJdtCompletions(vscode, document, position, list), list);
  assert.equal(item.range.inserting.end.character, 3);
  assert.equal(item.range.replacing.end.character, 6);
  assert.equal(item.command.command, jdtCommand);
  assert.equal(item.command.arguments[0], original);
  assert.equal(markJdtCompletions(vscode, document, position, list), list,'re-marking is idempotent');
  assert.equal(item.command.arguments[0], original);
  const foreign = { label: 'other', command: { command: 'other.provider' } };
  assert.equal(isMarked(foreign),false);
  assert.equal(foreign.command.command,'other.provider');
});

test('JDT resolve sees its original command and preserves that command after acceptance', async () => {
  const original = { command: 'java.completion.accept', title: 'Accept', arguments: ['one'] };
  const item = { label: 'foo', range: new Range({ line: 0, character: 0 }, position), command: original };
  markJdtCompletions(vscode, document, position, [item]);
  let sent;
  const resolved = await resolveJdtCompletion(vscode, item, {}, async incoming => {
    sent = incoming.command;
    assert.equal(incoming.range.end.character,3,'JDT resolve receives its original edit range');
    return { ...incoming, detail: 'from JDT' };
  });
  assert.equal(sent, original);
  assert.equal(resolved.detail,'from JDT');
  assert.equal(resolved.command.command,jdtCommand);
  assert.equal(resolved.command.arguments[0],original);
  assert.equal(item.command.command,jdtCommand);
  assert.equal(item.range.replacing.end.character,6);
  let called;
  vscode.commands.executeCommand=(...args)=>{called=args;return 'ok';};
  assert.equal(await runOriginalCompletionCommand(vscode,resolved.command.arguments[0]),'ok');
  assert.deepEqual(called,['java.completion.accept','one']);
  assert.equal(await runOriginalCompletionCommand(vscode,null),undefined);
});

test('non-word and explicit insert/replace JDT edits are not broadened', () => {
  const explicit = { label:'foo',range:{inserting:new Range({line:0,character:0},position),replacing:new Range({line:0,character:0},{line:0,character:5})} };
  const special = { label:'foo',range:new Range({line:0,character:1},position) };
  const result = markJdtCompletions(vscode,document,position,[explicit,special]);
  assert.equal(result[0].range,explicit.range);
  assert.equal(result[0].range.replacing.end.character,5);
  assert.equal(result[1].range.end.character,3);
  assert.equal(isMarked(result[0]),true);
  assert.equal(isMarked(result[1]),true);
});

test('failed JDT resolve restores its marked command and editor range', async () => {
  const original={command:'java.completion.accept',title:'Accept'};
  const item={label:'foo',range:new Range({line:0,character:0},position),command:original};
  markJdtCompletions(vscode,document,position,[item]);
  await assert.rejects(resolveJdtCompletion(vscode,item,{},async()=>{throw Error('JDT failed');}),/JDT failed/);
  assert.equal(item.command.command,jdtCommand);
  assert.equal(item.command.arguments[0],original);
  assert.equal(item.range.inserting.end.character,3);
  assert.equal(item.range.replacing.end.character,6);
});

test('JDT resolve without a replacement command retains the original acceptance action', async () => {
  const original={command:'java.completion.accept',title:'Accept',arguments:['one']};
  const item={label:'foo',range:new Range({line:0,character:0},position),command:original};
  markJdtCompletions(vscode,document,position,[item]);
  const resolved=await resolveJdtCompletion(vscode,item,{},async incoming=>({label:incoming.label,detail:'docs'}));
  assert.equal(resolved.command.command,jdtCommand);
  assert.equal(resolved.command.arguments[0],original);
  assert.equal(item.command.command,jdtCommand);
});
