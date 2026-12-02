'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createRefactorPreviewView, COMMANDS, VIEW_ID} = require('../src/java/refactor-preview-view');

function fixture() {
  const registered = new Map(), calls = {commands: [], validated: [], diffs: [], removed: [], selections: [], errors: []};
  const view = {selection: [], async reveal() {}, dispose() {}};
  const vscode = {
    Uri: {parse(value) {return {fsPath: value.replace('file:///', '/')};}},
    TreeItem: class {constructor(label, collapsibleState) {Object.assign(this, {label, collapsibleState});}},
    TreeItemCollapsibleState: {None: 0, Collapsed: 1, Expanded: 2},
    TreeItemCheckboxState: {Unchecked: 0, Checked: 1},
    EventEmitter: class {event = () => ({dispose() {}}); fire() {} dispose() {}},
    window: {createTreeView(id, options) {assert.equal(id, VIEW_ID); view.provider = options.treeDataProvider; return view;},
      async showErrorMessage(message) {calls.errors.push(message);}},
    commands: {registerCommand(id, action) {registered.set(id, action); return {dispose() {registered.delete(id);}};},
      async executeCommand(...args) {calls.commands.push(args);}}
  };
  const file = (name, edits) => ({uri: `file:///project/${name}.java`, before: `class ${name} {}`,
    after: `class ${name}New {}`, edits});
  const edit = {range: {start: {line: 0, character: 6}, end: {line: 0, character: 11}}, newText: 'ThingNew'};
  const plan = {id: 'first', title: 'Rename Thing', expiresAt: Date.now() + 120000,
    warnings: ['External binaries need review.'], documents: [file('Thing', [edit]), file('Caller', [edit])],
    resourceOperations: [], optionalCommentGroups: [{id: '1', uri: 'file:///project/Notes.java', count: 2}]};
  const actions = {
    async validate(id) {calls.validated.push(id);},
    async apply(id) {assert.equal(id, 'second'); return {state: 'applied', undoAvailable: true};},
    async undo(id) {assert.equal(id, 'second'); return {state: 'undone'};},
    async selectOptionalComments(id, selected) {
      calls.selections.push({id, selected});
      return {...plan, id: 'second', optionalCommentGroups: undefined};
    },
    removePlan(id) {calls.removed.push(id);},
    async openDiff(value, index) {calls.diffs.push({id: value.id, index});}
  };
  const service = createRefactorPreviewView(vscode, actions);
  return {vscode, registered, calls, view, plan, service};
}

test('refactoring preview groups required edits, validates optional selection, applies and undoes', async () => {
  const f = fixture();
  const completion = f.service.present(f.plan);
  await new Promise(resolve => setImmediate(resolve));
  const [session] = f.view.provider.getChildren();
  assert.equal(session.plan.id, 'first');
  assert.equal(f.calls.commands.some(([id]) => id === 'workbench.view.extension.rocketbrain-find-panel'), true);
  const children = f.view.provider.getChildren(session);
  assert.equal(children.filter(node => node.kind === 'file').length, 2);
  const required = f.view.provider.getChildren(children[0])[0];
  assert.equal(f.view.provider.getTreeItem(required).description, 'required');
  assert.equal(await f.registered.get(COMMANDS.toggle)(required), null);
  assert.match(f.calls.errors.at(-1), /Required code edits/);
  const optional = f.view.provider.getChildren(children.at(-1))[0];
  assert.equal(f.view.provider.getTreeItem(optional).checkboxState, 0);
  assert.equal(await f.registered.get(COMMANDS.toggle)(optional), true);
  assert.equal(session.selectionDirty, true);
  assert.equal(await f.registered.get(COMMANDS.apply)(session), null);
  assert.match(f.calls.errors.at(-1), /Preview Selected/);
  await f.registered.get(COMMANDS.verifySelection)(session);
  assert.deepEqual(f.calls.selections, [{id: 'first', selected: ['1']}]);
  assert.equal(session.plan.id, 'second');
  assert.equal(session.selectionLocked, true);
  assert.deepEqual(f.calls.diffs, [{id: 'second', index: 0}]);
  await f.registered.get(COMMANDS.diff)(f.view.provider.getChildren(session)[1]);
  assert.deepEqual(f.calls.diffs.at(-1), {id: 'second', index: 1});
  await f.registered.get(COMMANDS.apply)(session);
  assert.equal((await completion).state, 'applied');
  assert.equal(session.stage, 'applied');
  await f.registered.get(COMMANDS.undo)(session);
  assert.equal(session.stage, 'undone');
  f.service.dispose();
  assert.equal(f.registered.size, 0);
});

test('cancel consumes a pending plan and settles its review promise', async () => {
  const f = fixture();
  const completion = f.service.present(f.plan);
  await new Promise(resolve => setImmediate(resolve));
  const [session] = f.view.provider.getChildren();
  assert.equal(await f.registered.get(COMMANDS.cancel)(session), true);
  assert.equal((await completion).state, 'cancelled');
  assert.deepEqual(f.calls.removed, ['first']);
  assert.deepEqual(f.view.provider.getChildren(), []);
  f.service.dispose();
});
