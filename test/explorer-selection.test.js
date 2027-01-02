'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerExplorerSelection } = require('../src/db/explorer-selection-vscode');

/** A view of Database Explorer whose rows are away between a refresh and the moment when they are read again, as in Code OSS. */
function explorer(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = new EventEmitter(), on = name => listener => { events.on(name, listener); return { dispose: () => events.off(name, listener) }; }, context = { subscriptions: [] }, keys = new Map(); let told = 0;
  const view = { visible: true, activeItem: undefined, onDidChangeActiveItem: on('active'), onDidChangeSelection: on('selection'), onDidChangeVisibility: on('visible'), dispose() {} };
  const { rowBack, isAway } = registerExplorerSelection(context, { workspace: { isTrusted: true }, commands: { executeCommand: async (command, key, value) => { if (command === 'setContext') keys.set(key, value); } } },
    { state: {}, sources: new Map(), view, schemaTree: { onDidChangeTreeData: on('data') }, databaseTreeSelectionEvents: { fire: () => { told++; } }, command() {} });
  t.after(() => context.subscriptions.forEach(item => item.dispose()));
  const row = { kind: 'profile' };
  return { view, row, choose: item => { view.activeItem = item; events.emit('active'); }, refresh: () => { view.activeItem = undefined; events.emit('data'); }, pass: ms => { for (let at = 0; at < ms; at += 100) t.mock.timers.tick(100); }, isOn: () => keys.get('rocketbrain.databaseRowSelected'), told: () => told, rowBack, isAway };
}

test('the toolbar knows the chosen row again however late the view has its rows back', t => {
  for (const late of [300, 2500, 5000]) { const e = explorer(t); e.choose(e.row); assert.equal(e.isOn(), true);
    e.refresh(); assert.equal(e.isOn(), true, 'a key that is pressed now waits for the row'); e.pass(late); assert.equal(e.isOn(), late < 3000, `away for ${late} ms`); e.view.activeItem = e.row; e.pass(600); assert.equal(e.isOn(), true, `after ${late} ms`); t.mock.timers.reset(); }
});

test('two refreshes one after the other do not forget that a row was chosen', t => {
  const e = explorer(t); e.choose(e.row); e.refresh(); e.pass(200); e.refresh(); e.pass(2000); e.view.activeItem = e.row; e.pass(600); assert.equal(e.isOn(), true);
});

test('a row that is gone for good is not looked for without end, and a view without a chosen row is not looked at again', t => {
  const e = explorer(t); e.choose(e.row); e.refresh(); e.pass(4000); assert.equal(e.isOn(), false); const told = e.told(); e.pass(20000); assert.equal(e.told(), told, 'nothing is told while nothing changes'); e.pass(20000); e.view.activeItem = e.row; e.pass(5000); assert.equal(e.isOn(), false);
  t.mock.timers.reset(); const other = explorer(t); other.refresh(); other.pass(1200); other.view.activeItem = other.row; other.pass(5000); assert.equal(other.isOn(), false);
});

test('a row that is clicked while the view reads its rows again is known when it is there', t => {
  const e = explorer(t), other = { kind: 'source-element' }; e.choose(e.row); e.refresh(); e.pass(300); e.view.activeItem = e.row; e.pass(100);
  // The rows above are back, those deeper down are not: the view tells of the click, and of no row.
  e.choose(undefined); assert.equal(e.isOn(), true, 'the workbench has told what this row allows'); e.pass(400); e.view.activeItem = other; e.pass(200); assert.equal(e.isOn(), true); const told = e.told(); e.pass(5000); assert.equal(e.told(), told);
  // Nobody may know of a refresh. The row that was clicked is there a moment later, or none is chosen.
  e.choose(undefined); assert.equal(e.isOn(), true); e.pass(300); e.view.activeItem = e.row; e.pass(100); assert.equal(e.told(), told + 1); e.pass(3000);
  e.choose(undefined); e.pass(1200); assert.equal(e.isOn(), false); assert.equal(e.told(), told + 2); e.pass(40000); const gone = e.told(); e.refresh(); e.pass(40000); assert.equal(e.isOn(), false); assert.ok(e.told() <= gone + 2);
});

test('who tells more of the chosen row waits while it is away, and hears of the same row when it is back', t => {
  const e = explorer(t); assert.equal(e.isAway(), false); e.choose(e.row); assert.equal(e.isAway(), false); e.refresh(); e.pass(200); const told = e.told(); e.view.activeItem = e.row; e.pass(400); assert.equal(e.told(), told, 'nobody asked meanwhile');
  e.refresh(); e.pass(100); assert.equal(e.isAway(), true); e.view.activeItem = e.row; e.pass(100); assert.deepEqual([e.isAway(), e.told()], [false, told + 1]); e.pass(3000); assert.equal(e.told(), told + 1);
  // One that is gone for good is told as well, and then nobody waits any more.
  e.refresh(); e.pass(400); assert.equal(e.isAway(), true); e.pass(40000); assert.deepEqual([e.isAway(), e.isOn()], [false, false]);
});

test('a key waits for the chosen row, and for no longer than it takes', async t => {
  const e = explorer(t); assert.equal(e.rowBack(), undefined); e.choose(e.row); assert.equal(e.rowBack(), undefined);
  const settle = async () => { for (let n = 0; n < 5; n++) await Promise.resolve(); }; let isBack = false; e.refresh(); void e.rowBack().then(() => { isBack = true; }); e.pass(400); await settle(); assert.equal(isBack, false);
  e.view.activeItem = e.row; e.pass(100); await settle(); assert.equal(isBack, true); assert.equal(e.rowBack(), undefined);
});
