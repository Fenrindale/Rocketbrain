'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerDesktopBackgroundTasks, stopBackgroundProcessesCommand, withBackgroundProgress } = require('../src/desktop-background-tasks');

function fixture(initialMode = 'intellij') {
  let mode = initialMode;
  const commands = new Map();
  const folderListeners = new Set();
  const picks = [];
  const messages = [];
  const vscode = {
    EventEmitter: class {
      listeners = new Set();
      event = handler => { this.listeners.add(handler); return { dispose: () => this.listeners.delete(handler) }; };
      fire() { for (const handler of this.listeners) handler(); }
      dispose() { this.listeners.clear(); }
    },
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ uri: new URL('file:///projects/demo') }],
      onDidChangeWorkspaceFolders(listener) {
        folderListeners.add(listener);
        return { dispose: () => folderListeners.delete(listener) };
      }
    },
    commands: {
      registerCommand(id, command) {
        commands.set(id, command);
        return { dispose: () => commands.delete(id) };
      }
    },
    window: {
      showQuickPick(items, options) {
        return new Promise(choose => picks.push({ items, options, choose }));
      },
      async showInformationMessage(message) { messages.push({ message }); },
      async showErrorMessage(message) { messages.push({ error: message }); }
    }
  };
  const controller = registerDesktopBackgroundTasks(vscode, { getMode: () => mode });
  return {
    controller, picks, messages, vscode, commands, folderListeners,
    setMode: value => { mode = value; },
    changeFolders: () => { for (const listener of folderListeners) listener(); },
    invoke: (...args) => commands.get(stopBackgroundProcessesCommand)(...args)
  };
}

test('shows only current-mode operations and terminates only the chosen Java task execution', async () => {
  const host = fixture();
  const stopped = [];
  const task = { terminate: () => stopped.push('build') };
  host.controller.track('java', { label: 'demo · compile', isCurrent: () => true, cancel: () => task.terminate() });
  host.controller.track('java', { label: 'demo · test', isCurrent: () => true, cancel: () => stopped.push('test') });
  host.controller.track('database', { label: 'Running SQL statement', isCurrent: () => true, cancel: () => stopped.push('db') });
  host.controller.track('java', { label: 'Finished', isCurrent: () => false, cancel: () => stopped.push('stale') });

  const invoked = host.invoke('demo · test');
  const pick = host.picks[0];
  assert.equal(pick.options.title, 'Stop Background Processes');
  assert.deepEqual(pick.items.map(item => item.label), ['demo · compile', 'demo · test']);
  pick.choose(pick.items[0]);
  await invoked;
  assert.deepEqual(stopped, ['build']);

  const remaining = host.invoke();
  assert.deepEqual(host.picks[1].items.map(item => item.label), ['demo · test']);
  host.picks[1].choose(undefined);
  await remaining;
  assert.deepEqual(stopped, ['build']);
});

test('database cancellation uses the captured attempt and explains the console connection effect', async () => {
  const host = fixture('datagrip');
  const cancelled = [];
  const consoleId = 'console-1';
  const db = { cancel: id => { cancelled.push(id); return true; } };
  const binding = { id: consoleId, epoch: 1 };
  let currentBinding = binding;
  const first = host.controller.track('database', {
    label: 'Running SQL statement', description: 'Orders console',
    detail: 'Closes the console connection. Check the server outcome if the statement could have changed data.',
    isCurrent: () => currentBinding === binding,
    cancel: () => db.cancel(binding.id)
  });

  const invoked = host.invoke();
  const pick = host.picks[0];
  assert.equal(pick.items[0].description, 'Orders console');
  assert.match(pick.items[0].detail, /console connection.*server outcome/);
  first.dispose();
  host.controller.track('database', {
    label: 'Running SQL statement', description: 'Orders console',
    isCurrent: () => currentBinding === binding,
    cancel: () => db.cancel(binding.id)
  });
  pick.choose(pick.items[0]);
  await invoked;
  assert.deepEqual(cancelled, []);
  assert.match(host.messages[0].message, /no longer available/);

  const rebound = host.invoke();
  currentBinding = { id: consoleId, epoch: 2 };
  host.picks[1].choose(host.picks[1].items[0]);
  await rebound;
  assert.deepEqual(cancelled, []);

  host.controller.track('database', {
    label: 'Running SQL statement',
    isCurrent: () => currentBinding.epoch === 2,
    cancel: () => db.cancel(currentBinding.id)
  });
  const active = host.invoke();
  host.picks[2].choose(host.picks[2].items[0]);
  await active;
  assert.deepEqual(cancelled, [consoleId]);
});

test('rechecks the mode, workspace revision and trust after the choice opens', async () => {
  for (const change of [
    host => host.setMode('datagrip'),
    host => { host.vscode.workspace.isTrusted = false; },
    host => host.changeFolders(),
    host => host.controller.dispose()
  ]) {
    const host = fixture();
    host.controller.track('java', { label: 'Build', isCurrent: () => true, cancel: () => assert.fail('stale operation') });
    const invoked = host.invoke();
    change(host);
    host.picks[0].choose(host.picks[0].items[0]);
    await invoked;
    assert.match(host.messages[0].message, /no longer available/);
  }
});

test('deduplicates simultaneous picker requests and ignores a selection with a forged label', async () => {
  const host = fixture();
  host.controller.track('java', { label: 'Build', isCurrent: () => true, cancel: () => assert.fail('forged selection') });
  const invoked = host.invoke();
  assert.equal(host.invoke(), invoked);
  assert.equal(host.picks.length, 1);
  host.picks[0].choose({ ...host.picks[0].items[0] });
  await invoked;
});

test('reports failure without exposing the producer error and allows retry of the same live operation', async () => {
  const host = fixture();
  let attempts = 0;
  host.controller.track('java', { label: 'Build', isCurrent: () => true, async cancel() {
    attempts++;
    if (attempts === 1) throw Error('private producer details');
    if (attempts === 2) return false;
  } });
  for (let index = 0; index < 3; index++) {
    const invoked = host.invoke();
    host.picks[index].choose(host.picks[index].items[0]);
    await invoked;
  }
  assert.equal(attempts, 3);
  assert.deepEqual(host.messages, [
    { error: 'Could not stop the selected background process.' },
    { message: 'The selected background process is no longer available.' }
  ]);
});

test('handles an empty picker, skips invalid current state and disposes owned registrations', async () => {
  const host = fixture();
  host.controller.track('java', { label: 'Closed', isCurrent() { throw Error('closed'); }, cancel: () => assert.fail('closed') });
  await host.invoke();
  assert.equal(host.picks.length, 0);
  assert.match(host.messages[0].message, /no cancellable/);
  host.controller.dispose();
  host.controller.dispose();
  assert.equal(host.commands.size, 0);
  assert.equal(host.folderListeners.size, 0);
});

test('services can observe scoped task labels and changes without receiving cancellation handles', () => {
  const host = fixture();
  let changes = 0;
  const subscription = host.controller.onDidChange(() => { changes++; });
  const running = host.controller.track('java', { label: 'Build', description: 'Maven', isCurrent: () => true, cancel() {} });
  host.controller.track('database', { label: 'Query', isCurrent: () => true, cancel() {} });
  assert.deepEqual(host.controller.listActive('java'), [{ label: 'Build', description: 'Maven', state: 'Running' }]);
  assert.deepEqual(host.controller.listActive('database'), []);
  assert.equal(changes, 2);
  running.dispose();
  assert.deepEqual(host.controller.listActive('java'), []);
  assert.equal(changes, 3);
  subscription.dispose();
  host.controller.dispose();
});

test('progress cancellation keeps each operation token isolated and removes settled leases', async () => {
  const host = fixture('datagrip');
  const cancellations = [];
  host.vscode.ProgressLocation = { Notification: 15 };
  host.vscode.CancellationTokenSource = class {
    events = new host.vscode.EventEmitter();
    token = { isCancellationRequested: false, onCancellationRequested: this.events.event };
    cancel() { this.token.isCancellationRequested = true; this.events.fire(); }
    dispose() { this.events.dispose(); }
  };
  host.vscode.window.withProgress = (options, task) => {
    assert.equal(options.cancellable, true);
    const source = new host.vscode.CancellationTokenSource();
    cancellations.push(source);
    return task({}, source.token);
  };
  const jobs = ['Capture', 'Transfer'].map(label => withBackgroundProgress(host.vscode, host.controller, 'database',
    { label, detail: label === 'Transfer' ? 'Requests rollback of the destination copy.' : undefined },
    (_, token) => new Promise(resolve => token.onCancellationRequested(() => resolve(label)))));
  const invoked = host.invoke();
  const pick = host.picks[0];
  assert.deepEqual(pick.items.map(item => [item.label, item.detail]), [
    ['Capture', undefined], ['Transfer', 'Requests rollback of the destination copy.']
  ]);
  pick.choose(pick.items[1]);
  await invoked;
  assert.equal(await jobs[1], 'Transfer');
  assert.deepEqual(host.controller.listActive('database').map(task => task.label), ['Capture']);
  assert.deepEqual(cancellations.map(source => source.token.isCancellationRequested), [false, false]);
  cancellations[0].cancel();
  assert.equal(await jobs[0], 'Capture');
  assert.deepEqual(host.controller.listActive('database'), []);
});
