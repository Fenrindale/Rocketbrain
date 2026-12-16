'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerDatabaseNotifications, normalizeSnapshot } = require('../src/db/notifications-vscode');

test('notification feed rejects malformed entries and bounds message length', () => {
  const snapshot = normalizeSnapshot({ available: true, notifications: [
    { id: 1, severity: 3, message: 'x'.repeat(1200), source: 'Database' },
    { id: -1, severity: 1, message: 'bad', source: 'Database' },
    { id: 2, severity: 1, message: {}, source: 'Database' }
  ] });
  assert.equal(snapshot.notifications.length, 1);
  assert.equal(snapshot.notifications[0].message.length, 1000);
  const told = { id: 3, severity: 1, message: 'It is saved.', source: '' }, parts = value => normalizeSnapshot({ available: true, notifications: [{ ...told, parts: value }] }).notifications[0].parts;
  assert.deepEqual(parts(['It is ', { label: 'saved', href: 'command:x' }, '.']), ['It is ', { label: 'saved' }, '.']); assert.equal(parts(['It is ', { label: 4 }]), undefined); assert.equal(parts('saved'), undefined);
  assert.deepEqual(normalizeSnapshot({ notifications: [] }), { available: false, notifications: [] });
});

test('DataGrip Notifications view opens the native feed, clears selected entries, and opens settings', async () => {
  let provider, receive, visibility, disposeView;
  const calls = [], messages = [];
  const vscode = {
    window: { registerWebviewViewProvider(id, value) {
      assert.equal(id, 'rocketbrain.db.notifications'); provider = value; return { dispose() {} };
    } },
    commands: {
      registerCommand(id, run) { if (id === 'rocketbrain.db.notifications.open') this.open = run; return { dispose() {} }; },
      async executeCommand(id, ...args) {
        calls.push([id, ...args]);
        if (id === 'rocketbrain.desktop.notificationsSnapshot') return { available: true, notifications: [
          { id: 9, severity: 2, source: 'Database', message: '<untrusted> query warning' }
        ] };
      }
    }
  };
  const registration = registerDatabaseNotifications(vscode);
  const view = {
    visible: true,
    webview: {
      postMessage(message) { messages.push(message); return Promise.resolve(true); },
      onDidReceiveMessage(listener) { receive = listener; return { dispose() {} }; }
    },
    onDidChangeVisibility(listener) { visibility = listener; return { dispose() {} }; },
    onDidDispose(listener) { disposeView = listener; return { dispose() {} }; }
  };
  provider.resolveWebviewView(view);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(view.webview.html, /Timeline/);
  assert.doesNotMatch(view.webview.html, /<untrusted>/);
  assert.equal(messages[0].notifications[0].message, '<untrusted> query warning');
  await receive({ action: 'ready' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(messages.length, 2, 'a webview that loads after the first snapshot receives a fresh copy');
  await receive({ action: 'clear', id: 9 });
  await receive({ action: 'link', id: 9, index: 1 }); await receive({ action: 'link', id: 9 });
  assert.deepEqual(calls.filter(([id]) => id === 'rocketbrain.desktop.notificationLink'), [['rocketbrain.desktop.notificationLink', 9, 1]]);
  await receive({ action: 'clear-all' });
  await receive({ action: 'settings' });
  await vscode.commands.open();
  assert.ok(calls.some(([id, value]) => id === 'rocketbrain.desktop.notificationClearOne' && value === 9));
  assert.ok(calls.some(([id]) => id === 'rocketbrain.desktop.notificationsClearAll'));
  assert.ok(calls.some(([id, options]) => id === 'rocketbrain.desktop.settingsDialog' && options.page === 'notifications'));
  assert.ok(calls.some(([id]) => id === 'rocketbrain.db.notifications.focus'));
  view.visible = false; visibility(); disposeView(); registration.dispose();
});
