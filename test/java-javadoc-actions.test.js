'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { declarationAt, javadocStub } = require('../src/java/javadoc-stub');
const { registerJavadocActions, ADD_JAVADOC } = require('../src/java/javadoc-vscode');

test('Add Javadoc plans method parameter, return and throws tags without touching the source', () => {
  const source = 'class Demo {\n  public int sum(int left, int right) throws IOException { return left + right; }\n}\n';
  const declaration = declarationAt(source, source.indexOf('sum') + 1);
  assert.deepEqual(declaration.params, ['left', 'right']);
  assert.deepEqual(declaration.throwsTypes, ['IOException']);
  assert.equal(declaration.returnsValue, true);
  assert.equal(javadocStub(declaration),
    '  /**\n   * \n   * @param left\n   * @param right\n   * @return\n   * @throws IOException\n   */\n');
  assert.equal(source.includes('@param'), false);
});

test('constructor, void method, generic commas and annotation arguments keep distinct tags', () => {
  const source = 'class Demo {\n  public Demo(String value) {}\n' +
    '  @Override\n  public void run(@Input("a,b") Map<String, Integer> values, int... flags) {}\n}\n';
  const constructor = declarationAt(source, source.indexOf('Demo(String') + 1);
  assert.equal(constructor.kind, 'constructor');
  assert.match(javadocStub(constructor), /@param value/u);
  assert.doesNotMatch(javadocStub(constructor), /@return/u);
  const method = declarationAt(source, source.indexOf('run(') + 1);
  assert.deepEqual(method.params, ['values', 'flags']);
  assert.equal(method.returnsValue, false);
  assert.equal(method.insertion, source.indexOf('  @Override'));
  assert.match(javadocStub(method, { style: 'markdown' }), /^  \/\/\/ /u);
  assert.doesNotMatch(javadocStub(method, { style: 'markdown' }), /@return/u);
});

test('action is suppressed on calls, existing documentation and malformed declarations', () => {
  const call = 'class Demo { void run() { service.call(value); } }';
  assert.equal(declarationAt(call, call.indexOf('call(') + 1), null);
  const documented = '/** Existing. */\nclass Demo {}';
  assert.equal(declarationAt(documented, documented.indexOf('Demo') + 1), null);
  const separated = '/** Different declaration. */\n\nclass Demo {}';
  assert.equal(declarationAt(separated, separated.indexOf('Demo') + 1)?.kind, 'type');
  const incomplete = 'class Demo { void run(int, String name) {} }';
  assert.equal(declarationAt(incomplete, incomplete.indexOf('run(') + 1), null);
});

function harness(source, { compliance = '17', trusted = true } = {}) {
  const commands = new Map(), messages = [], inserts = [];
  let codeActionProvider;
  const file = 'C:\\workspace\\src\\Demo.java';
  const uri = { scheme: 'file', fsPath: file, toString: () => 'file:///C:/workspace/src/Demo.java' };
  const document = { uri, languageId: 'java', version: 1, isClosed: false,
    getText: () => source, offsetAt: position => position.offset,
    positionAt: offset => ({ offset }) };
  const editor = { document, edit(callback) {
    callback({ insert(position, text) { inserts.push({ position, text }); } });
    return Promise.resolve(true);
  } };
  const vscode = {
    workspace: { isTrusted: trusted, getWorkspaceFolder: () => ({ uri }) },
    window: { activeTextEditor: editor, showInformationMessage: value => { messages.push(value); return Promise.resolve(); } },
    commands: { registerCommand(id, callback) { commands.set(id, callback); return { dispose() { commands.delete(id); } }; } },
    languages: { registerCodeActionsProvider(_selector, provider) { codeActionProvider = provider; return { dispose() {} }; } },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    CodeActionKind: { QuickFix: 'quickfix', RefactorRewrite: 'refactor.rewrite' }
  };
  const java = { workbench: { getSnapshot: () => ({ projects: [{ compliance,
    sourceRoots: [{ path: 'C:\\workspace\\src' }] }] }) } };
  const service = registerJavadocActions(vscode, { java });
  const actions = at => codeActionProvider.provideCodeActions(document, { start: { offset: at } });
  return { document, editor, vscode, service, actions, commands, messages, inserts,
    change(value) { source = value; document.version++; } };
}

test('Alt+Enter code action inserts a traditional comment for Java 17 at the declaration', async () => {
  const source = 'class Demo {\n  public String name(int id) { return "x"; }\n}\n';
  const item = harness(source);
  try {
    const actions = item.actions(source.indexOf('name(') + 2);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].title, 'Add Javadoc');
    const request = actions[0].command.arguments[0];
    assert.equal(await item.commands.get(ADD_JAVADOC)(request), true);
    assert.equal(item.inserts.length, 1);
    assert.equal(item.inserts[0].position.offset, source.indexOf('  public'));
    assert.match(item.inserts[0].text, /@param id\n   \* @return/u);
  } finally { item.service.dispose(); }
});

test('Java 23 chooses Markdown and a stale or untrusted action never edits', async () => {
  const source = 'class Demo {\n  public void run(int value) {}\n}\n';
  const item = harness(source, { compliance: '23' });
  try {
    const action = item.actions(source.indexOf('run(') + 1)[0];
    assert.equal(action.command.arguments[0].style, 'markdown');
    assert.equal(await item.commands.get(ADD_JAVADOC)(action.command.arguments[0]), true);
    assert.match(item.inserts[0].text, /^  \/\/\/ \n  \/\/\/ @param value/u);
    item.change(source + '// changed\n');
    assert.equal(await item.commands.get(ADD_JAVADOC)(action.command.arguments[0]), false);
    assert.equal(item.inserts.length, 1);
    assert.match(item.messages[0], /changed/u);
    item.vscode.workspace.isTrusted = false;
    assert.equal(item.actions(source.indexOf('run(') + 1).length, 0);
  } finally { item.service.dispose(); }
});
