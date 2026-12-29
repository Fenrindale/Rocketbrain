'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { bracketsLater, jdtCommand, isMarked, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand, showParametersLater } = require('../src/java/jdt-completion-acceptance');
const { bracketsAfter } = require('../src/java/completion-list');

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

test('the engine is not asked about a row that is not its own', async () => {
  const own = { label: 'sealed', isOwn: true }, asked = [], resolve = async item => { asked.push(item.label); return item; }; assert.equal(await resolveJdtCompletion(vscode, own, {}, resolve), own); assert.deepEqual(asked, []);
  await resolveJdtCompletion(vscode, { label: 'other' }, {}, resolve); assert.deepEqual(asked, ['other']);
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

test('a row that is asked about again while the first answer is still out keeps its mark, its text and the line below it', async () => {
  const edits = { ...vscode, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, TextEdit: { insert: (at, newText) => ({ at, newText }) } }, original = { command: 'java.completion.accept', title: 'Accept' }, about = { key: 'k', blankAt: 4 };
  const item = { label: 'foo', range: new Range({ line: 0, character: 0 }, position), command: original }; markJdtCompletions(vscode, document, position, [item]);
  // What completion-list.js makes of it.
  item.command.arguments[1] = about; item.insertText = 'shaped'; item.range = { inserting: new Range({ line: 0, character: 2 }, position), replacing: new Range({ line: 0, character: 2 }, { line: 0, character: 6 }) }; const before = { ...item }, ends = [], sent = [];
  const ask = () => resolveJdtCompletion(edits, item, {}, incoming => { sent.push([incoming.command, incoming.range.end.character]); return new Promise((done, fail) => ends.push([() => done({ ...incoming, insertText: 'of the engine;' }), fail])); }), asked = [ask(), ask(), ask()];
  assert.deepEqual({ ...item }, before, 'it stays as the window has it while the engine is asked'); assert.deepEqual(sent, Array(3).fill([original, 3]));
  // The answers come in another order, and one not at all.
  ends[2][0](); ends[1][1](Error('gone')); ends[0][0](); await assert.rejects(asked[1], /gone/u); assert.deepEqual({ ...item }, before);
  for (const answer of [asked[0], asked[2]]) { const resolved = await answer; assert.deepEqual([resolved.insertText, resolved.command.command, resolved.command.arguments, resolved.additionalTextEdits.length], ['shaped', jdtCommand, [original, about], 1]); }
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

test('the caret goes into the empty brackets of a new object where a constructor takes something', async () => {
  class Place { constructor(line, character) { Object.assign(this, { line, character }); } }
  /** answers: how many parameters the constructors have that the engine names, for each question. meanwhile: what happens while it answers. */
  const run = async ({ text = 'throw new Lamp()', answers = [[0, 1, 2]], meanwhile = () => {}, about = { isNew: true } } = {}) => {
    const heard = new Set(), write = (at, words) => { const now = lines.join('\n'); lines.splice(0, lines.length, ...`${now.slice(0, at)}${words}${now.slice(at)}`.split('\n')); for (const tell of heard) tell({ document, contentChanges: [{ rangeOffset: at, rangeLength: 0, text: words }] }); };
    const lines = [text], asked = [], select = (line, character) => ({ isEmpty: true, active: new Place(line, character) }), document = { languageId: 'java', version: 1, isClosed: false, uri: 'Lamp.java', lineAt: line => ({ text: lines[line] }), getText: () => lines.join('\n'), offsetAt: ({ line, character }) => lines.slice(0, line).join('\n').length + Number(line > 0) + character, positionAt: offset => { const before = lines.join('\n').slice(0, offset).split('\n'); return new Place(before.length - 1, before.at(-1).length); } }, editor = { document, selections: [select(0, text.length)], get selection() { return this.selections[0]; }, set selection(value) { this.selections = [value]; } };
    const host = { Position: Place, Selection: class { constructor(at) { Object.assign(this, select(at.line, at.character)); } }, window: { activeTextEditor: editor }, workspace: { onDidChangeTextDocument: tell => { heard.add(tell); return { dispose() { heard.delete(tell); } }; } }, commands: { async executeCommand(id, uri, { line, character }) { asked.push([id, uri, line, character]); const found = answers[asked.length - 1]; await meanwhile({ host, editor, write, select, count: asked.length }); return found && { signatures: found.map(count => ({ parameters: Array(count).fill({}) })) }; } } };
    await bracketsLater(host, about, bracketsAfter, { pause: 1 }); assert.equal(heard.size, 0, 'nothing is followed any longer'); return { caret: [editor.selection.active.line, editor.selection.active.character], asked };
  };
  const ask = ['vscode.executeSignatureHelpProvider', 'Lamp.java', 0, 15]; assert.deepEqual(await run(), { caret: [0, 15], asked: [ask] });
  assert.deepEqual((await run({ answers: [[0]] })).caret, [0, 16], 'no constructor takes anything'); assert.deepEqual(await run({ about: { key: 'Lamp' } }), { caret: [0, 16], asked: [] });
  // The class has no constructors for the engine until its import has come, which moves the line.
  assert.deepEqual(await run({ answers: [undefined, [], [0, 1]], meanwhile: ({ editor, write, select, count }) => { if (count === 2) { write(0, 'import far.Lamp;\n'); editor.selection = select(1, 16); } } }), { caret: [1, 15], asked: [ask, ask, [...ask.slice(0, 2), 1, 15]] }); assert.equal((await run({ answers: [] })).asked.length, 15);
  // Who has gone on by then keeps the caret.
  assert.deepEqual((await run({ meanwhile: ({ editor, write, select }) => { write(16, ';'); editor.selection = select(0, 17); } })).caret, [0, 17]); assert.deepEqual((await run({ meanwhile: ({ editor, select }) => { editor.selection = select(0, 3); } })).caret, [0, 3]); assert.deepEqual((await run({ meanwhile: ({ host }) => { host.window.activeTextEditor = undefined; } })).caret, [0, 16]);
});

test('Parameter Info waits a second in the empty brackets of a completed call', () => {
  const run = ({ text = 'name.substring()', at = 15, leave = false, enabled = true, languageId = 'java', delay = 1000, meanwhile }) => {
    const ran = [], waits = [], document = { languageId, isClosed: false, lineAt: () => ({ text }) }, editor = { document, selection: { isEmpty: true, active: { line: 0, character: at } } }; editor.selections = [editor.selection];
    const host = { window: { activeTextEditor: editor }, workspace: { getConfiguration: scope => ({ get: key => scope === 'rocketbrain.java' && key === 'parameterInfoDelay' ? delay : enabled }) }, commands: { executeCommand: async id => { ran.push(id); } } };
    showParametersLater(host, { later: (work, delay) => waits.push([work, delay]) }); if (leave) host.window.activeTextEditor = undefined;
    meanwhile?.(editor); for (const [work] of waits) work(); return [ran, waits.map(([, delay]) => delay)];
  };
  assert.deepEqual(run({}), [['editor.action.triggerParameterHints'], [1000]]);
  assert.deepEqual(run({ delay: 0 }), [['editor.action.triggerParameterHints'], [0]]);
  assert.deepEqual(run({ delay: -1 })[1], [1000]);
  assert.deepEqual(run({ delay: 370, meanwhile: e => { e.document.version = 2; } }), [[], [370]]);
  assert.deepEqual(run({ text: 'x() + y()', at: 2, meanwhile: e => { e.selection.active.character = 8; } })[0], []);
  assert.deepEqual(run({ text: 'name.length()', at: 13 })[0], [], 'behind the brackets'); assert.deepEqual(run({ text: 'run(1)', at: 5 })[0], [], 'an argument is there'); assert.deepEqual(run({ leave: true })[0], []);
  assert.deepEqual(run({ enabled: false }), [[], []]); assert.deepEqual(run({ languageId: 'sql' }), [[], []]);
});
