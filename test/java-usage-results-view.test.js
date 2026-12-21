'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {buildGroups, COMMANDS, VIEW_ID, createUsageResultsView, desktopUsages} = require('../src/java/usage-results-view');

function fixture({desktop, target} = {}) {
  const commands = new Map(), calls = {opened: [], revealed: [], errors: [], queries: []};
  let selectionListener, pick, inspectError, inspectOverride;
  const view = {selection: [], dispose() {}, async reveal(node, options) {calls.revealed.push({node, options});},
    onDidChangeSelection(listener) {selectionListener = listener; return {dispose() {}};}};
  const vscode = {
    Uri: {parse(value) {return {fsPath: value.replace('file:///', '/')};}},
    TreeItemCollapsibleState: {None: 0, Collapsed: 1, Expanded: 2},
    TreeItem: class {constructor(label, collapsibleState) {Object.assign(this, {label, collapsibleState});}},
    EventEmitter: class {event = () => ({dispose() {}}); fire() {} dispose() {}},
    workspace: {isTrusted: true, getWorkspaceFolder() {return {name: 'project'};}},
    window: {createTreeView(id, options) {assert.equal(id, VIEW_ID); view.provider = options.treeDataProvider; return view;},
      async showQuickPick(options) {return options.find(item => item.mode === pick || item.scope === pick);},
      async showErrorMessage(message) {calls.errors.push(message);}},
    commands: {registerCommand(id, action) {assert.equal(commands.has(id), false); commands.set(id, action); return {dispose() {commands.delete(id);}};},
      async executeCommand(id, ...args) {if (id === 'rocketbrain.desktop.findTab.target') return target?.(); calls.opened.push(desktop ? [id, ...args] : id);}}
  };
  const report = (count = 2) => ({symbol: 'echo', scope: 'folder', notes: [], targets: [
    {id: 0, uri: 'file:///project/src/main/java/com/example/Service.java',
      displayPath: 'src/main/java/com/example/Service.java', provider: 'java', label: 'Java reference',
      range: {start: {line: 5, character: 2}, end: {line: 5, character: 6}}},
    {id: 1, uri: 'file:///project/src/test/java/com/example/ServiceTest.java',
      displayPath: 'src/test/java/com/example/ServiceTest.java', provider: 'spring-class', label: 'Spring XML bean class',
      range: {start: {line: 9, character: 4}, end: {line: 9, character: 8}}}
  ].slice(0, count)});
  const service = createUsageResultsView(vscode, {
    inspect: async query => {calls.queries.push(query); if (inspectError) throw inspectError;
      return inspectOverride ? inspectOverride(query) : report(1);},
    reveal: async (found, id, options) => {calls.opened.push({found, id, options}); return found.targets[id];},
    progress: async (_label, work) => work({isCancellationRequested: false}), desktop
  });
  return {vscode, commands, calls, view, service, report, setPick(value) {pick = value;},
    failInspect(error) {inspectError = error;}, setInspect(action) {inspectOverride = action;},
    select(node) {view.selection = [node]; selectionListener?.({selection: [node]});}};
}

test('the desktop build gets the usages for its own Find tool window, and searches again by the id of a tab', async () => {
  const f = fixture({desktop: true}), uri = {fsPath: '/project/src/main/java/com/example/Service.java'};
  const session = await f.service.present(f.report(), {uri, position: {line: 1, character: 2}, scope: 'folder'});
  assert.deepEqual(f.calls.opened, [['rocketbrain.desktop.findUsagesWindow', desktopUsages(session)]]);
  assert.deepEqual(f.calls.revealed, [], 'the tree of the extension stays out of it');
  await f.service.present(f.report(1), {uri, position: {line: 2, character: 1}, scope: 'file'});
  await f.commands.get(COMMANDS.pin)({id: String(session.id)});
  const second = await f.service.present(f.report(1), {uri, position: {line: 3, character: 1}, scope: 'file'});
  f.calls.opened.length = 0;
  await f.commands.get(COMMANDS.rerun)({id: String(second.id)});
  assert.deepEqual(f.calls.queries.at(-1).position, {line: 3, character: 1});
  assert.deepEqual(f.calls.opened.map(([id, usages]) => [id, usages.id, usages.places.length]), [['rocketbrain.desktop.findUsagesWindow', String(second.id), 1]]);
  f.service.dispose();
});

test('the Find tool window tells where the next usages go', async () => {
  let target; const f = fixture({desktop: true, target: () => target}), uri = {fsPath: '/project/src/main/java/com/example/Service.java'};
  const find = line => f.service.present(f.report(1), {uri, position: {line, character: 1}, scope: 'file'}), last = () => f.calls.opened.at(-1).slice(1);
  target = {own: false}; const first = await find(1);
  // The chosen tab holds these usages: the next ones take their place.
  target = {own: false, id: String(first.id)}; assert.equal(await find(2), first);
  // It is pinned, or Open Results in New Tab is on.
  target = {own: true, id: String(first.id)}; const second = await find(3); assert.notEqual(second, first); assert.equal(last()[0].id, String(second.id)); assert.equal(last()[1], true);
  // The tab of the first usages is chosen again, or a tab with found words.
  target = {own: false, id: String(first.id)}; assert.equal(await find(4), first);
  target = {own: false}; const third = await find(5); assert.ok(third !== first && third !== second); assert.notEqual(last()[1], true);
  f.service.dispose();
});

test('a usage report names the symbol, its owner, the scope and each place with lines from 1', () => {
  const report = {...fixture().report(1), symbol: 'demo.Calc.add'};
  assert.deepEqual(desktopUsages({id: 3, report, query: {scope: 'file'}}), {id: '3', title: 'demo.Calc.add in Current File', caption: 'Symbol', name: 'add', detail: 'of demo.Calc', where: 'Current File',
    places: [{uri: 'file:///project/src/main/java/com/example/Service.java', line: 6, column: 3, endLine: 6, endColumn: 7, type: 'Java reference'}]});
  assert.equal('detail' in desktopUsages({id: 1, report: {...report, symbol: 'echo'}, query: {scope: 'folder'}}), false);
});

test('Find tree keeps result sessions, groups targets and opens verified source', async () => {
  const f = fixture(), uri = {fsPath: '/project/src/main/java/com/example/Service.java'};
  const first = f.report();
  const session = await f.service.present(first, {uri, position: {line: 1, character: 2}, scope: 'folder'});
  assert.equal(f.calls.opened[0], 'workbench.view.extension.rocketbrain-find-panel');
  assert.deepEqual(f.view.provider.getChildren().map(item => item.id), [session.id]);
  assert.equal(f.view.provider.getTreeItem(session).description, '2 results · folder');
  const [file] = f.view.provider.getChildren(session);
  assert.equal(file.count, 1);
  const [target] = f.view.provider.getChildren(file);
  assert.equal(f.view.provider.getTreeItem(target).command.command, COMMANDS.jump);
  await f.commands.get(COMMANDS.jump)(target);
  assert.deepEqual(f.calls.opened.at(-1), {found: first, id: 0, options: {preserveFocus: false}});
  f.setPick('testProduction');
  await f.commands.get(COMMANDS.group)(session);
  assert.deepEqual(f.view.provider.getChildren(session).map(item => item.label), ['Production / Other', 'Tests']);
  f.setPick('package');
  await f.commands.get(COMMANDS.group)(session);
  assert.deepEqual(f.view.provider.getChildren(session).map(item => item.label), ['com.example']);
  f.setPick('directory');
  await f.commands.get(COMMANDS.group)(session);
  let directory = f.view.provider.getChildren(session)[0];
  assert.equal(directory.label, 'src');
  for (const name of ['main', 'java', 'com', 'example']) {
    directory = f.view.provider.getChildren(directory)[0];
    assert.equal(directory.label, name);
  }
  f.select(target);
  await f.commands.get(COMMANDS.preview)(session);
  assert.deepEqual(f.calls.opened.at(-1), {found: first, id: 0, options: {preserveFocus: true}});
  assert.equal(session.preview, true);
  const previewItem = f.view.provider.getTreeItem(target);
  assert.equal(previewItem.command.arguments[1], true);
  await f.commands.get(COMMANDS.jump)(...previewItem.command.arguments);
  assert.equal(f.calls.opened.at(-1).options.preserveFocus, true);
  await f.commands.get(COMMANDS.pin)(session);
  assert.equal(session.pinned, true);
  const second = await f.service.present(f.report(1), {uri, position: {line: 2, character: 1}, scope: 'file'});
  assert.notEqual(second, session);
  assert.deepEqual(f.view.provider.getChildren().map(item => item.id), [second.id, session.id]);
  await f.commands.get(COMMANDS.rerun)(session);
  assert.equal(f.calls.queries.at(-1).scope, 'folder');
  assert.equal(session.report.targets.length, 1);
  f.setPick('workspace');
  await f.commands.get(COMMANDS.options)(session);
  assert.equal(f.calls.queries.at(-1).scope, 'workspace');
  assert.equal(session.query.scope, 'workspace');
  await f.commands.get(COMMANDS.close)(second);
  assert.deepEqual(f.view.provider.getChildren().map(item => item.id), [session.id]);
  f.service.dispose();
  assert.equal(f.commands.size, 0);
});

test('a failed rerun preserves the reviewed result and rejects untrusted jumps', async () => {
  const f = fixture(), uri = {fsPath: '/project/Service.java'};
  const initial = f.report();
  const session = await f.service.present(initial, {uri, position: {line: 0, character: 0}, scope: 'folder'});
  f.failInspect(Error('Source changed during rerun.'));
  assert.equal(await f.commands.get(COMMANDS.rerun)(session), null);
  assert.equal(session.report, initial);
  assert.match(f.calls.errors.at(-1), /Source changed/);
  f.vscode.workspace.isTrusted = false;
  const target = f.view.provider.getChildren(f.view.provider.getChildren(session)[0])[0];
  assert.equal(await f.commands.get(COMMANDS.jump)(target), null);
  assert.match(f.calls.errors.at(-1), /Trust the workspace/);
  assert.equal(session.report, initial);
  f.service.dispose();
});

test('a stale result node cannot navigate to the same id in a replacement search', async () => {
  const f = fixture(), uri = {fsPath: '/project/Service.java'};
  const session = await f.service.present(f.report(), {uri, position: {line: 0, character: 0}, scope: 'folder'});
  const oldTarget = f.view.provider.getChildren(f.view.provider.getChildren(session)[0])[0];
  await f.service.present(f.report(1), {uri, position: {line: 1, character: 0}, scope: 'folder'});
  const before = f.calls.opened.length;
  assert.equal(await f.commands.get(COMMANDS.jump)(oldTarget), null);
  assert.equal(f.calls.opened.length, before);
  assert.match(f.calls.errors.at(-1), /Find results changed/);
  const currentTarget = f.view.provider.getChildren(f.view.provider.getChildren(session)[0])[0];
  await f.commands.get(COMMANDS.jump)(currentTarget);
  assert.equal(f.calls.opened.at(-1).found, session.report);
  f.service.dispose();
});

test('a delayed rerun cannot replace a newer search in the same result session', async () => {
  const f = fixture(), uri = {fsPath: '/project/A.java'};
  const session = await f.service.present(f.report(), {uri, position: {line: 0, character: 0}, scope: 'folder'});
  let finish;
  f.setInspect(() => new Promise(resolve => { finish = resolve; }));
  const rerun = f.commands.get(COMMANDS.rerun)(session);
  await Promise.resolve();
  const newer = f.report(1), newUri = {fsPath: '/project/B.java'};
  await f.service.present(newer, {uri: newUri, position: {line: 1, character: 0}, scope: 'file'});
  finish(f.report(1));
  assert.equal(await rerun, null);
  assert.equal(session.report, newer);
  assert.equal(session.query.uri, newUri);
  assert.match(f.calls.errors.at(-1), /results changed during rerun/);
  f.service.dispose();
});

test('a delayed scope change cannot replace a newer search in the same result session', async () => {
  const f = fixture(), uri = {fsPath: '/project/A.java'};
  const session = await f.service.present(f.report(), {uri, position: {line: 0, character: 0}, scope: 'folder'});
  f.setPick('workspace');
  let finish;
  f.setInspect(() => new Promise(resolve => { finish = resolve; }));
  const options = f.commands.get(COMMANDS.options)(session);
  await Promise.resolve();
  const newer = f.report(1), newUri = {fsPath: '/project/C.java'};
  await f.service.present(newer, {uri: newUri, position: {line: 2, character: 0}, scope: 'file'});
  finish(f.report(1));
  assert.equal(await options, null);
  assert.equal(session.report, newer);
  assert.equal(session.query.uri, newUri);
  assert.equal(session.query.scope, 'file');
  assert.match(f.calls.errors.at(-1), /results changed during scope selection/);
  f.service.dispose();
});

test('group model keeps file, provider and module identities separate', () => {
  const f = fixture(), session = {report: f.report(), grouping: 'provider'};
  assert.deepEqual(buildGroups(session, f.vscode).map(item => item.label), ['Java reference', 'Spring XML bean class']);
  session.grouping = 'module';
  assert.deepEqual(buildGroups(session, f.vscode).map(item => item.label), ['project']);
  f.service.dispose();
});
