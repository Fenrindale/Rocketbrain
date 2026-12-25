'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerJavaDebugWindow } = require('../src/java/debug-window');
const { registerJavaWorkbench } = require('../src/java/workbench');
const F = require('./java-workbench-fixture');

const SOURCE = ['package demo;', '', 'public class Steps {', '    private int total;', '    private final String name;', '',
  '    int add(int item) {', '        return total += item;', '    }', '}', ''].join('\n');

function fixture({ trusted = true, files = {}, resolved, state = 'running', policy = {} } = {}) {
  const commands = new Map(), shown = [], calls = [], started = [], providers = new Map(), updates = [], acts = [];
  const uri = value => ({ fsPath: value.replace(/^file:\/\//u, ''), path: value.replace(/^[a-z-]+:(?:\/\/)?/u, ''), toString: () => value });
  const vscode = {
    Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    Uri: { parse: uri, file: value => uri('file://' + value), from: ({ scheme, path }) => uri(`${scheme}:${path}`) },
    commands: {
      registerCommand(name, run) { commands.set(name, run); return { dispose: () => commands.delete(name) }; },
      async executeCommand(...args) { calls.push(args); return true; }
    },
    debug: { onDidStartDebugSession(listener) { started.push(listener); return { dispose() {} }; } },
    env: { clipboard: { readText: async () => 'old' } },
    window: { registerTreeDataProvider: view => { providers.set(view, true); return { dispose() {} }; },
      showTextDocument: async (document, options) => shown.push([String(document.uri), options.selection.start.line, options.selection.start.character]) },
    workspace: {
      isTrusted: trusted,
      registerTextDocumentContentProvider: (scheme, provider) => { providers.set(scheme, provider); return { dispose() {} }; },
      findFiles: async pattern => Object.keys(files).filter(name => name.endsWith(pattern.replace('**/', '/'))).map(name => uri('file://' + name)),
      async openTextDocument(target) {
        const text = files[target.fsPath] ?? '', lines = text.split('\n');
        return { uri: target, lineCount: lines.length, getText: () => text,
          positionAt: index => { const before = text.slice(0, index).split('\n'); return new vscode.Position(before.length - 1, before.at(-1).length); } };
      }
    }
  };
  const exceptions = { value: policy, get() { return this.value; }, async update(next) { this.value = next; updates.push(next); }, async act(actions) { acts.push(actions); } };
  const window = registerJavaDebugWindow(vscode, {
    java: { getState: () => ({ state }), executeWorkspaceCommand: async (...args) => { calls.push(args); return resolved; } },
    workbench: { runConfigurationForSession: session => session.owner, listRunConfigurations: () => [{ id: 'steps', name: 'Steps', secret: 'x' }] },
    debugTools: { exceptions }, output: { appendLine() {} }
  });
  return { vscode, window, commands, shown, calls, providers, updates, acts, run: (name, value) => commands.get('rocketbrain.java.debugWindow.' + name)(value),
    start: session => { for (const listener of started) listener(session); } };
}

test('the Run and Debug views exist, and a run that has ended still knows its configuration', async () => {
  const host = fixture();
  assert.ok(host.providers.has('rocketbrain.java.runTool') && host.providers.has('rocketbrain.java.debugTool'));
  host.start({ id: 'one', owner: 'steps' });
  host.start({ id: 'other' });
  assert.deepEqual(await host.run('configuration', 'one'), { id: 'steps', name: 'Steps' });
  assert.equal(await host.run('configuration', 'other'), undefined);
  assert.equal(await host.run('rerun', { session: 'one', debug: true }), true);
  assert.equal(await host.run('rerun', { session: 'one' }), true);
  assert.equal(await host.run('rerun', { session: 'other' }), false); assert.ok(host.providers.has('rocketbrain.java.coverTool'));
  assert.deepEqual(host.calls, [['rocketbrain.java.workbench.debug', { id: 'steps' }], ['rocketbrain.java.workbench.run', { id: 'steps' }]]);
  host.window.dispose();
  assert.equal(host.commands.size, 0);
  await assert.rejects(fixture({ trusted: false }).run('configuration', 'one'), /Trust this workspace/);
});

test('a line of a stack trace opens the source the engine names, or the file of the package', async () => {
  const files = { '/work/src/demo/Steps.java': SOURCE };
  const asked = fixture({ files, resolved: 'jdt://contents/java.base/System.class' });
  assert.equal(await asked.run('openFrame', { type: 'java.lang.System', file: 'System.java', line: 5 }), true);
  assert.deepEqual(asked.calls[0], ['vscode.java.resolveSourceUri', 'java.lang.System.call(System.java:5)']);
  assert.equal(asked.shown[0][0], 'jdt://contents/java.base/System.class');
  const own = fixture({ files, state: 'stopped' });
  assert.equal(await own.run('openFrame', { type: 'demo.Steps$Inner', line: 8 }), true);
  assert.deepEqual(own.shown[0], ['file:///work/src/demo/Steps.java', 7, 0]);
  assert.equal(await own.run('openFrame', { type: 'demo.Gone', line: 8 }), false);
  for (const type of ['../demo.Steps', 'demo/Steps', '', undefined]) assert.equal(await own.run('openFrame', { type, line: 1 }), false);
  assert.equal(await own.run('openType', 'demo.Steps[]'), true);
  assert.deepEqual(own.shown[1], ['file:///work/src/demo/Steps.java', 2, 13]);
  assert.deepEqual(await own.run('locate', { class: 'demo.Steps', member: 'total' }), { uri: 'file:///work/src/demo/Steps.java', line: 4 });
  assert.equal((await own.run('locate', { class: 'demo.Steps', member: 'add' })).line, 7);
  assert.equal((await own.run('locate', { class: 'demo.Steps' })).line, 3);
});

test('exception classes and the class filter are written only when they change', async () => {
  const host = fixture({ policy: { exceptionTypes: ['java.lang.IllegalStateException'] } });
  assert.deepEqual(await host.run('exceptions'), ['java.lang.IllegalStateException']);
  assert.deepEqual(await host.run('exceptions', { only: ['java.lang.IllegalStateException'] }), ['java.lang.IllegalStateException']);
  assert.equal(host.updates.length, 0);
  await host.run('exceptions', { only: [], filter: 'demo.*, -demo.Quiet' });
  assert.deepEqual(host.updates, [{ exceptionTypes: [], allowClasses: ['demo.*'], skipClasses: ['demo.Quiet'] }]);
  // What a hit does changes without the classes, and the classes without it.
  const actions = { '': { mode: 'rocketbrain:{"suspend":"thread"}' } }; assert.deepEqual(host.acts, []);
  await host.run('exceptions', { only: [], filter: 'demo.*, -demo.Quiet', actions }); assert.deepEqual([host.acts, host.updates.length], [[actions], 1]);
  await assert.rejects(host.run('exceptions', { only: ['no class'] }), /exact Java exception class names/);
});

test('Compare with Clipboard shows two read-only texts', async () => {
  const host = fixture();
  await host.run('compare', 'new');
  const [command, left, right, title] = host.calls.at(-1), texts = host.providers.get('rocketbrain-debug-text');
  assert.equal(command, 'vscode.diff');
  assert.equal(title, 'Clipboard vs Selection');
  assert.deepEqual([left, right].map(side => texts.provideTextDocumentContent(side)), ['old', 'new']);
});

test('a configuration that runs in the other window is stopped only after a yes', async t => {
  const fixtureProject = F.fixture(t), transport = F.fakeVscode(fixtureProject), asked = [];
  let answer = false;
  const execute = transport.vscode.commands.executeCommand;
  transport.vscode.commands.executeCommand = (id, ...args) => id === 'rocketbrain.desktop.debug.parallel' ? (asked.push(args), answer) : execute?.(id, ...args);
  const api = registerJavaWorkbench(transport.context, transport.vscode, transport.java, transport.output, { runner: transport.runner, desktopRunTools: true });
  t.after(() => api.dispose());
  await api.refresh();
  const saved = await api.saveRunConfiguration({ projectUri: fixtureProject.uri, name: 'Main', mainClass: 'demo.Main' });
  const first = await api.start({ configurationId: saved.id, debug: true });
  assert.equal(await api.start({ configurationId: saved.id }), undefined);
  assert.deepEqual(asked, [['Main']]);
  assert.deepEqual(api.getSnapshot().runs.map(run => run.runId), [first.runId]);
  answer = true;
  const second = await api.start({ configurationId: saved.id });
  assert.deepEqual(api.getSnapshot().runs.map(run => run.runId), [second.runId]);
  await api.start({ configurationId: saved.id });
  assert.equal(asked.length, 2, 'the same window starts it again without a question');
  await api.stop();
});
