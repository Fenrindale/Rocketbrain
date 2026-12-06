'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { classCandidates, inspectBytecode, runJavap } = require('../src/java/bytecode-viewer-core');
const { registerJavaBytecodeViewer, VIEW_ID, SHOW, REFRESH } = require('../src/java/bytecode-viewer-vscode');

function fixture(t) {
  const temp = fs.realpathSync.native(os.tmpdir());
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rocketbrain-bytecode-')));
  t.after(() => {
    assert.equal(path.dirname(root), temp);
    assert.ok(path.basename(root).startsWith('rocketbrain-bytecode-'));
    assert.equal(fs.realpathSync.native(root), root);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const source = path.join(root, 'src', 'main', 'java', 'sample', 'Calculator.java');
  const output = path.join(root, 'target', 'classes', 'sample', 'Calculator.class');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const text = 'package sample; public class Calculator { public int sum(int a, int b) { return a+b; } }\n';
  fs.writeFileSync(source, text);
  return { root, source, output, text };
}

function compiled(t, javaHome) {
  const item = fixture(t);
  const javac = path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
  const run = spawnSync(javac, ['-d', path.join(item.root, 'target', 'classes'), item.source],
    { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(run.status, 0, run.stderr || 'javac did not compile the fixture');
  return item;
}

test('compiled Java class maps to its physical source and javap exposes actual instructions',
  { skip: !process.env.RB_BYTECODE_JDK_HOME && 'Configure an independent JDK for the real javap fixture.' },
  async t => {
    const javaHome = process.env.RB_BYTECODE_JDK_HOME;
    const item = compiled(t, javaHome);
    const candidates = classCandidates(item.source, item.text, item.root);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].internalName, 'sample/Calculator');
    const result = await inspectBytecode({ sourcePath: item.source, sourceText: item.text,
      workspaceRoot: item.root, chosenFile: candidates[0].file, javaHome });
    assert.equal(result.internalName, 'sample/Calculator');
    assert.equal(result.hasInstructions, true);
    assert.equal(result.sourceFileAttribute, true);
    assert.match(result.text, /\biadd\b/);
    assert.match(result.text, /\bireturn\b/);
    assert.equal(result.staleSource, false);
    const secondOutput = path.join(item.root, 'build', 'classes', 'java', 'main', 'sample', 'Calculator.class');
    fs.mkdirSync(path.dirname(secondOutput), { recursive: true });
    fs.copyFileSync(item.output, secondOutput);
    assert.equal(classCandidates(item.source, item.text, item.root).length, 2);
  });

test('wrong class identity, forged class header and missing package output are rejected',
  { skip: !process.env.RB_BYTECODE_JDK_HOME && 'Configure an independent JDK for the real javap fixture.' },
  async t => {
    const javaHome = process.env.RB_BYTECODE_JDK_HOME;
    const item = compiled(t, javaHome);
    const other = path.join(item.root, 'Other.java');
    fs.writeFileSync(other, 'package sample; public class Other {}\n');
    const javac = path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
    assert.equal(spawnSync(javac, ['-d', path.join(item.root, 'target', 'classes'), other],
      { windowsHide: true, timeout: 30000 }).status, 0);
    fs.copyFileSync(path.join(item.root, 'target', 'classes', 'sample', 'Other.class'), item.output);
    await assert.rejects(inspectBytecode({ sourcePath: item.source, sourceText: item.text,
      workspaceRoot: item.root, chosenFile: item.output, javaHome }), /identity does not match/);
    fs.writeFileSync(item.output, Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0]));
    assert.equal(classCandidates(item.source, item.text, item.root).length, 1);
    fs.writeFileSync(item.output, Buffer.alloc(8));
    assert.throws(() => classCandidates(item.source, item.text, item.root), /class-file signature/);
    assert.throws(() => classCandidates(item.source, 'package wrong; class Calculator {}', item.root),
      /package does not match/);
  });

test('View command focuses a separate Bytecode tool window and rejects stale editor changes', async t => {
  const item = fixture(t);
  fs.writeFileSync(item.output, Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0]));
  const uri = { scheme: 'file', authority: '', query: '', fragment: '', fsPath: item.source,
    toString: () => 'file://' + item.source };
  const workspaceUri = { fsPath: item.root, toString: () => 'file://' + item.root };
  const document = { uri, languageId: 'java', version: 1, isDirty: false, isClosed: false,
    getText: () => item.text };
  const handlers = new Map(), calls = [], warnings = [];
  let resolveView, delayed = null;
  const vscode = {
    ProgressLocation: { Notification: 1 },
    workspace: { isTrusted: true, textDocuments: [document],
      getWorkspaceFolder: () => ({ uri: workspaceUri }), openTextDocument: async () => document },
    window: { activeTextEditor: { document },
      registerWebviewViewProvider(id, provider) { assert.equal(id, VIEW_ID); resolveView = provider.resolveWebviewView;
        return { dispose() {} }; },
      withProgress: async (_options, task) => task(null),
      showWarningMessage: async message => { warnings.push(message); },
      showQuickPick: async () => { throw Error('One compiled class should not need a picker.'); } },
    commands: { registerCommand(id, handler) { handlers.set(id, handler); return { dispose() {} }; },
      executeCommand: async id => { calls.push(id); } }
  };
  const inspection = async () => ({ file: item.output, name: 'Calculator', label: 'Maven target/classes',
    internalName: 'sample/Calculator', text: 'this_class: #1 // sample/Calculator\n0: iadd <unsafe>',
    compiledAt: Date.now(), staleSource: false, sourceFileAttribute: true });
  const api = registerJavaBytecodeViewer({ subscriptions: [] }, vscode,
    { java: { getState: () => ({ javaHome: 'unused in injected inspection' }) }, getMode: () => 'intellij',
      inspect: async input => delayed ? delayed(input) : inspection() });
  const view = { webview: { html: '' } };
  resolveView(view);
  assert.match(view.webview.html, /View &gt; Show Bytecode/);
  await handlers.get(SHOW)();
  assert.deepEqual(calls, [VIEW_ID + '.focus']);
  assert.match(view.webview.html, /0: iadd &lt;unsafe&gt;/);
  assert.doesNotMatch(view.webview.html, /0: iadd <unsafe>/);
  await handlers.get(REFRESH)();
  assert.equal(calls.length, 2);
  const unbuilt = path.join(item.root, 'src', 'main', 'java', 'sample', 'Unbuilt.java');
  const unbuiltText = 'package sample; public class Unbuilt {}\n';
  fs.writeFileSync(unbuilt, unbuiltText);
  vscode.window.activeTextEditor.document = { uri: { ...uri, fsPath: unbuilt,
    toString: () => 'file://' + unbuilt }, languageId: 'java', version: 1,
    isDirty: false, isClosed: false, getText: () => unbuiltText };
  assert.equal(await handlers.get(SHOW)(), null);
  assert.match(view.webview.html, /Could not load bytecode for Unbuilt\.java/);
  assert.match(view.webview.html, /Showing the previous result for sample\.Calculator/);
  assert.equal(calls.length, 2, 'the failed selection must not focus an old result as current');
  vscode.window.activeTextEditor.document = document;
  await handlers.get(SHOW)();
  assert.doesNotMatch(view.webview.html, /Could not load bytecode/);
  delayed = async () => { throw Error('Bytecode inspection cancelled.'); };
  assert.equal(await handlers.get(REFRESH)(), null);
  assert.doesNotMatch(view.webview.html, /Could not load bytecode/,
    'cancellation keeps the previous successful result without marking it failed');
  delayed = async () => { document.version++; return inspection(); };
  assert.equal(await handlers.get(REFRESH)(), null);
  assert.match(warnings.at(-1), /source or workspace changed/);
  assert.match(view.webview.html, /Could not load bytecode for Calculator\.java/);
  assert.equal(calls.length, 3);
  api.dispose();
});

test('javap receives literal arguments without a shell and cancels an owned process', async () => {
  let captured, listener;
  const token = { isCancellationRequested: false,
    onCancellationRequested(handler) { listener = handler; return { dispose() { listener = null; } }; } };
  const spawnProcess = (executable, args, options) => {
    captured = { executable, args, options };
    const child = new EventEmitter();
    child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    child.kill = () => { queueMicrotask(() => child.emit('close', null)); return true; };
    return child;
  };
  const literal = 'D:\\build output\\A;$(touch X).class';
  const pending = runJavap('D:\\JDK\\bin\\javap.exe', literal, token, spawnProcess);
  assert.equal(captured.executable, 'D:\\JDK\\bin\\javap.exe');
  assert.equal(captured.args.at(-1), literal);
  assert.equal(captured.options.shell, undefined);
  assert.equal(captured.options.windowsHide, true);
  listener();
  await assert.rejects(pending, /cancelled/);
  await assert.rejects(runJavap('unused', literal, { isCancellationRequested: true },
    () => { throw Error('Cancelled before process creation.'); }), /cancelled/);
});
