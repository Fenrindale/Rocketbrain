'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createExpressionEvaluation } = require('../src/java/debug-evaluate');

function fixture(request) {
  const state = { state: 'stopped', threadId: 7, stopVersion: 4 };
  const calls = [];
  const session = { type: 'rocketbrain-java', id: 'java-test', customRequest(command, args) {
    calls.push({ command, args });
    return request(command, args);
  } };
  const vscode = { debug: { activeDebugSession: session }, window: {} };
  let trusted = true;
  const evaluation = createExpressionEvaluation(vscode, {
    getState: id => id === session.id ? state : undefined,
    ensureTrusted() { if (!trusted) throw Error('Untrusted workspace'); }
  });
  return { vscode, session, state, calls, evaluation, revokeTrust: () => { trusted = false; } };
}

test('evaluates the focused Java frame without changing the expression and bounds member inspection', async () => {
  const { vscode, session, calls, evaluation, revokeTrust } = fixture(async command => {
    if (command === 'evaluate') return { result: 'Box@1', type: 'Box', variablesReference: 27 };
    if (command === 'variables') return { variables: Array.from({ length: 90 }, (_, index) => ({
      name: 'field' + index, value: '9', type: 'int'
    })) };
    assert.fail(command);
  });
  vscode.debug.activeStackItem = { session, threadId: 7, frameId: 19 };
  const review = await evaluation.inspect();
  assert.equal(review.label, 'Selected stack frame');
  await assert.rejects(evaluation.evaluate(review, '  '), /Enter a Java expression/);
  await assert.rejects(evaluation.evaluate(review, 'a\0b'), /Enter a Java expression/);
  const result = await evaluation.evaluate(review, '  int local = 9;\nlocal ');
  assert.deepEqual(result, { value: 'Box@1', type: 'Box', hasMembers: true });
  const members = await evaluation.members(result);
  assert.equal(members.length, 64);
  assert.deepEqual(members[0], { name: 'field0', value: '9', type: 'int' });
  assert.deepEqual(calls, [
    { command: 'evaluate', args: { expression: '  int local = 9;\nlocal ', frameId: 19, context: 'repl' } },
    { command: 'variables', args: { variablesReference: 27 } }
  ]);
  vscode.debug.activeStackItem = { session, threadId: 7, frameId: 20 };
  await assert.rejects(evaluation.members(result), /stack frame changed/);
  await assert.rejects(evaluation.evaluate(review, 'local'), /stack frame changed/);
  revokeTrust();
  await assert.rejects(evaluation.inspect(), /Untrusted/);
  assert.equal(calls.length, 2);
});

test('array member requests stop at the available array length', async () => {
  const { vscode, session, calls, evaluation } = fixture(async command => command === 'evaluate'
    ? { result: 'int[2]@1', type: 'int[]', variablesReference: 8, indexedVariables: 2 }
    : { variables: [] });
  vscode.debug.activeStackItem = { session, threadId: 7, frameId: 19 };
  const review = await evaluation.inspect();
  await evaluation.members(await evaluation.evaluate(review, 'localArray'));
  assert.deepEqual(calls.at(-1), { command: 'variables', args: { variablesReference: 8, start: 0, count: 2 } });
});

test('validates the stop after evaluation and refuses another request while evaluation is in flight', async () => {
  let finish;
  const { vscode, session, state, calls, evaluation } = fixture(command => {
    if (command === 'stackTrace') return { stackFrames: [{ id: 9, name: 'Example.calculate' }] };
    return new Promise(resolve => { finish = resolve; });
  });
  const review = await evaluation.inspect();
  assert.equal(review.label, 'Example.calculate');
  vscode.debug.activeStackItem = { session, threadId: 7, frameId: 9 };
  const evaluating = evaluation.evaluate(review, 'x + 1');
  await assert.rejects(evaluation.evaluate(review, 'x++'), /already being evaluated/);
  state.stopVersion++;
  finish({ result: '20', variablesReference: 0 });
  await assert.rejects(evaluating, /stack frame changed/);
  assert.deepEqual(calls, [
    { command: 'stackTrace', args: { threadId: 7, startFrame: 0, levels: 1 } },
    { command: 'evaluate', args: { expression: 'x + 1', frameId: 9, context: 'repl' } }
  ]);
  vscode.debug.activeStackItem = { session, threadId: 19 };
  await assert.rejects(evaluation.inspect(), /thread that reported/);
  state.resuming = 20;
  await assert.rejects(evaluation.inspect(), /Pause the Java debugger/);
});

test('the evaluation panel fills the selection without running it and displays adapter errors', async () => {
  const { vscode, session, state, calls, evaluation } = fixture(async (command, args) => {
    assert.equal(command, 'evaluate');
    if (args.expression === 'missing') throw Error('Cannot resolve missing');
    return { result: '7', type: 'int' };
  });
  vscode.debug.activeStackItem = { session, threadId: 7, frameId: 8 };
  const selection = { isEmpty: false };
  vscode.window.activeTextEditor = { selection, document: { languageId: 'java', getText(range) {
    assert.equal(range, selection);
    return 'left + right';
  } } };
  const sent = [];
  let receive, disposePanel;
  const panel = { webview: {
    onDidReceiveMessage(listener) { receive = listener; return { dispose() { receive = undefined; } }; },
    async postMessage(message) { sent.push(message); }
  }, onDidDispose(listener) { disposePanel = listener; }, dispose() { disposePanel(); } };
  vscode.window.createWebviewPanel = (id, title, _column, options) => {
    assert.equal(id, 'rocketbrain.java.evaluateExpression');
    assert.equal(title, 'Evaluate Expression');
    assert.deepEqual(options.localResourceRoots, []);
    return panel;
  };
  vscode.ViewColumn = { Active: -1 };
  await evaluation.show();
  await receive({ type: 'ready' });
  assert.equal(sent.at(-1).expression, 'left + right');
  assert.equal(calls.length, 0);
  await receive({ type: 'evaluate', expression: 'missing' });
  assert.deepEqual(sent.at(-1), { type: 'error', message: 'Cannot resolve missing' });
  await receive({ type: 'evaluate', expression: 'left + right' });
  assert.deepEqual(sent.at(-1), { type: 'result', result: { value: '7', type: 'int', hasMembers: false } });
  state.state = 'running';
  evaluation.refresh();
  assert.equal(sent.at(-1).type, 'stale');
  await receive({ type: 'evaluate', expression: 'left++' });
  assert.equal(calls.length, 2);
  evaluation.dispose();
  assert.equal(receive, undefined);
});

test('Quick Evaluate evaluates a selected expression once and displays its value in a native popup', async () => {
  const { vscode, session, calls, evaluation } = fixture(async command => {
    assert.equal(command, 'evaluate');
    return { result: '17', type: 'int' };
  });
  vscode.debug.activeStackItem = { session, frameId: 8, threadId: 7 };
  const selection = { isEmpty: false, isEqual(other) { return other === this; } };
  vscode.window.activeTextEditor = { selection, document: { languageId: 'java', version: 1, getText: () => 'local + 7' } };
  vscode.window.showQuickPick = async (items, options) => {
    assert.deepEqual(items, [{ label: '17', description: 'int' }]);
    assert.equal(options.title, 'Quick Evaluate Expression');
  };
  assert.deepEqual(await evaluation.quick(), { value: '17', type: 'int', hasMembers: false });
  assert.deepEqual(calls, [{ command: 'evaluate', args: { expression: 'local + 7', frameId: 8, context: 'repl' } }]);
});

test('Quick Evaluate delegates caret-only evaluation to the focused native debug hover', async () => {
  const { vscode, state, calls, evaluation } = fixture(assert.fail);
  const commands = [];
  vscode.window.activeTextEditor = { selection: { isEmpty: true }, document: { languageId: 'java' } };
  vscode.commands = { async executeCommand(id) { commands.push(id); } };
  await evaluation.quick();
  state.resuming = 13;
  await assert.rejects(evaluation.quick(), /Pause the Java debugger/);
  assert.deepEqual(commands, ['editor.debug.action.showDebugHover']);
  assert.deepEqual(calls, []);
});

test('Quick Evaluate refuses a stale selection while resolving the selected stack frame', async () => {
  let complete;
  const { vscode, calls, evaluation } = fixture(() => new Promise(resolve => { complete = resolve; }));
  const selection = { isEmpty: false, isEqual(other) { return other === this; } };
  const document = { languageId: 'java', version: 1, getText: () => 'local + 7' };
  vscode.window.activeTextEditor = { selection, document };
  const evaluate = evaluation.quick();
  document.version++;
  complete({ stackFrames: [{ id: 8, name: 'App.main' }] });
  await assert.rejects(evaluate, /Java selection changed/);
  assert.deepEqual(calls.map(call => call.command), ['stackTrace']);
});
