'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerExplorerSelection } = require('../src/db/explorer-selection-vscode');

/** A view of Database Explorer whose rows are away between a refresh and the moment when they are read again, as in Code OSS. */
function explorer(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = new EventEmitter(), on = name => listener => { events.on(name, listener); return { dispose: () => events.off(name, listener) }; }, context = { subscriptions: [] }, keys = new Map(); let told = 0;
  const view = { visible: true, activeItem: undefined, onDidChangeActiveItem: on('active'), onDidChangeSelection: on('selection'), onDidChangeVisibility: on('visible'), dispose() {} };
  registerExplorerSelection(context, { workspace: { isTrusted: true }, commands: { executeCommand: async (command, key, value) => { if (command === 'setContext') keys.set(key, value); } } },
    { state: {}, sources: new Map(), view, schemaTree: { onDidChangeTreeData: on('data') }, databaseTreeSelectionEvents: { fire: () => { told++; } }, command() {} });
  t.after(() => context.subscriptions.forEach(item => item.dispose()));
  const row = { kind: 'profile' };
  return { view, row, choose: item => { view.activeItem = item; events.emit('active'); }, refresh: () => { view.activeItem = undefined; events.emit('data'); }, pass: ms => { for (let at = 0; at < ms; at += 100) t.mock.timers.tick(100); }, isOn: () => keys.get('rocketbrain.databaseRowSelected'), told: () => told };
}

test('the toolbar knows the chosen row again however late the view has its rows back', t => {
  for (const late of [300, 700, 4000]) { const e = explorer(t); e.choose(e.row); assert.equal(e.isOn(), true);
    e.refresh(); assert.equal(e.isOn(), false, 'a row that is away cannot be acted on'); e.pass(late); e.view.activeItem = e.row; e.pass(600); assert.equal(e.isOn(), true, `after ${late} ms`); t.mock.timers.reset(); }
});

test('two refreshes one after the other do not forget that a row was chosen', t => {
  const e = explorer(t); e.choose(e.row); e.refresh(); e.pass(200); e.refresh(); e.pass(2000); e.view.activeItem = e.row; e.pass(600); assert.equal(e.isOn(), true);
});

test('a row that is gone for good is not looked for without end, and a view without a chosen row is not looked at again', t => {
  const e = explorer(t); e.choose(e.row); e.refresh(); e.pass(1000); const told = e.told(); e.pass(20000); assert.equal(e.told(), told, 'nothing is told while nothing changes'); e.pass(20000); e.view.activeItem = e.row; e.pass(5000); assert.equal(e.isOn(), false);
  t.mock.timers.reset(); const other = explorer(t); other.refresh(); other.pass(600); other.view.activeItem = other.row; other.pass(5000); assert.equal(other.isOn(), false);
});
