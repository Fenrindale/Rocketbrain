'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createUsagePopup, VISIBLE_CONTEXT, PAGE_SIZE} = require('../src/java/usage-popup-vscode');

function fixture({count = 205, inspect} = {}) {
  const calls = {inspections: [], reveals: [], find: [], errors: [], contexts: []};
  const pickers = [];
  class Picker {
    constructor() { this.visible = false; this.items = []; this.buttons = []; this.selectedItems = []; this.activeItems = [];
      this.listeners = {hide: [], accept: [], button: []}; }
    onDidHide(fn) {this.listeners.hide.push(fn); return {dispose() {}};}
    onDidAccept(fn) {this.listeners.accept.push(fn); return {dispose() {}};}
    onDidTriggerButton(fn) {this.listeners.button.push(fn); return {dispose() {}};}
    show() {this.visible = true;}
    hide() {if (!this.visible) return; this.visible = false; for (const fn of this.listeners.hide) fn();}
    dispose() {this.disposed = true;}
    accept(item) {this.selectedItems = [item]; for (const fn of this.listeners.accept) fn();}
    trigger(id) {const button = this.buttons.find(value => value.id === id);
      assert.ok(button, 'Missing popup button ' + id);
      for (const fn of this.listeners.button) fn(button);}
  }
  class CancellationTokenSource {
    constructor() {this.token = {isCancellationRequested: false};}
    cancel() {this.token.isCancellationRequested = true;}
    dispose() {}
  }
  const vscode = {
    ThemeIcon: class {constructor(id) {this.id = id;}}, CancellationTokenSource,
    commands: {executeCommand(id, key, value) {calls.contexts.push({id, key, value});}},
    window: {createQuickPick() {const picker = new Picker(); pickers.push(picker); return picker;},
      showErrorMessage(message) {calls.errors.push(message);}}
  };
  const report = (tag, amount = count) => ({tag, scope: 'folder', symbol: 'run', notes: [],
    targets: Array.from({length: amount}, (_, id) => ({id, uri: `file:///src/Caller${id}.java`,
      displayPath: `src/Caller${id}.java`, provider: id % 2 ? 'spring-class' : 'java',
      label: 'Reference', range: {start: {line: id, character: 4}, end: {line: id, character: 7}}}))});
  const service = createUsagePopup(vscode, {
    async inspect(query) {calls.inspections.push(query); return inspect ? inspect(query) : report(query.scope);},
    async reveal(found, id) {calls.reveals.push({found, id}); return found.targets[id];},
    resultsView: {async present(found, query) {calls.find.push({found, query});}},
    async describeTarget(found, id) {return `${found.tag} call ${id}`;}
  });
  return {vscode, service, calls, pickers, report};
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('quick usages popup shows scope/count, pages by 100 and jumps to the exact selected target', async () => {
  const f = fixture();
  const query = {uri: {fsPath: '/src/Service.java'}, position: {line: 2, character: 5}, scope: 'folder'};
  const found = await f.service.show(query);
  const picker = f.pickers[0];
  assert.equal(picker.visible, true);
  assert.match(picker.title, /Project Files · Found 205 usages/);
  assert.equal(picker.items.filter(item => item.kind === 'usage').length, PAGE_SIZE);
  picker.accept(picker.items.find(item => item.kind === 'more'));
  assert.equal(picker.items.filter(item => item.kind === 'usage').length, 200);
  picker.accept(picker.items.find(item => item.kind === 'more'));
  assert.equal(picker.items.filter(item => item.kind === 'usage').length, 205);
  const selected = picker.items.find(item => item.target?.id === 174);
  picker.accept(selected);
  await flush();
  assert.deepEqual(f.calls.reveals, [{found, id: 174}]);
  assert.equal(f.calls.find.length, 0);
  assert.equal(f.service.isOpen(), false);
  assert.deepEqual(f.calls.contexts, [
    {id:'setContext', key:VISIBLE_CONTEXT, value:true},
    {id:'setContext', key:VISIBLE_CONTEXT, value:false}
  ]);
  f.service.dispose();
});

test('repeating Ctrl+Alt+F7 returns to the default project scope and rejects an old popup result', async () => {
  const f = fixture({count: 2});
  await f.service.show({uri: {fsPath: '/src/Service.java'}, position: {line: 1, character: 1}, scope: 'folder'});
  const picker = f.pickers[0];
  picker.trigger('scope');
  await flush();
  assert.equal(f.calls.inspections.at(-1).scope, 'workspace');
  const old = picker.items.find(item => item.kind === 'usage');
  const next = await f.service.show();
  assert.equal(f.pickers.length, 1);
  assert.equal(f.calls.inspections.at(-1).scope, 'folder');
  assert.equal(next.tag, 'folder');
  picker.accept(old);
  await flush();
  assert.equal(f.calls.reveals.length, 0);
  assert.match(f.calls.errors.at(-1), /results changed/);
  f.service.dispose();
});

test('popup filters providers and can transfer its verified report to the persistent Find panel', async () => {
  const f = fixture({count: 4});
  const found = await f.service.show({uri: {fsPath: '/src/Service.java'}, position: {line: 1, character: 1}, scope: 'folder'});
  const picker = f.pickers[0];
  picker.trigger('filter:java');
  assert.deepEqual(picker.items.filter(item => item.kind === 'usage').map(item => item.target.id), [1, 3]);
  assert.match(picker.title, /Found 2 of 4 usages/);
  picker.trigger('find');
  await flush();
  assert.equal(picker.visible, false);
  assert.equal(f.calls.find[0].found, found);
  assert.equal(f.calls.find[0].query.scope, 'folder');
  f.service.dispose();
});

test('scope control cancels the older search and keeps only the newest scope result', async () => {
  let resolveOld;
  const f = fixture({count: 2, inspect(query) {
    if (query.scope === 'folder') return new Promise(done => {resolveOld = done;});
    return f.report(query.scope, 1);
  }});
  const pending = f.service.show({uri: {fsPath: '/src/Service.java'}, position: {line: 1, character: 1}, scope: 'folder'});
  const picker = f.pickers[0], oldToken = f.calls.inspections[0].cancellation;
  picker.trigger('scope');
  await flush();
  assert.equal(oldToken.isCancellationRequested, true);
  assert.equal(f.calls.inspections.at(-1).scope, 'workspace');
  assert.match(picker.title, /Open Workspace · Found 1 usage/);
  resolveOld(f.report('late', 2));
  assert.equal(await pending, null);
  assert.equal(picker.items.filter(item => item.kind === 'usage').length, 1);
  f.service.dispose();
});

test('Escape cancels pending search and a late result cannot reopen the popup or Find panel', async () => {
  let resolve;
  const f = fixture({inspect: () => new Promise(done => {resolve = done;})});
  const pending = f.service.show({uri: {fsPath: '/src/Service.java'}, position: {line: 1, character: 1}});
  const picker = f.pickers[0], cancellation = f.calls.inspections[0].cancellation;
  picker.hide();
  assert.equal(cancellation.isCancellationRequested, true);
  resolve(f.report('late', 2));
  assert.equal(await pending, null);
  assert.equal(f.calls.find.length, 0);
  assert.equal(f.calls.reveals.length, 0);
  assert.equal(f.service.isOpen(), false);
  f.service.dispose();
});

test('source failure dismisses the popup without showing stale usage rows', async () => {
  const f = fixture({inspect: async () => {throw Error('The source changed during search.');}});
  assert.equal(await f.service.show({uri: {fsPath: '/src/Service.java'}, position: {line: 1, character: 1}}), null);
  assert.equal(f.pickers[0].visible, false);
  assert.match(f.calls.errors.at(-1), /source changed/);
  assert.equal(f.calls.find.length, 0);
  f.service.dispose();
});
