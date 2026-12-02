'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { COMMAND, registerQuickDefinition } = require('../src/java/quick-definition-vscode');

function harness(definitions = [{ uri: 'file:///project/Target.java' }]) {
  const calls = [], messages = [];
  const position = { line: 4, character: 12, isEqual(other) {
    return this.line === other?.line && this.character === other?.character;
  } };
  const document = { languageId: 'java', version: 1, isClosed: false,
    uri: { scheme: 'file', authority: '', query: '', fragment: '' } };
  const editor = { document, selection: { active: position } };
  let command, disposed = false;
  const vscode = {
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: document.uri }) },
    window: { activeTextEditor: editor,
      showInformationMessage: message => { messages.push(['information', message]); },
      showErrorMessage: message => { messages.push(['error', message]); } },
    commands: {
      registerCommand: (id, run) => {
        assert.equal(id, COMMAND);
        command = run;
        return { dispose() { disposed = true; } };
      },
      executeCommand: async (...args) => {
        calls.push(args);
        if (args[0] === 'vscode.executeDefinitionProvider') {
          return typeof definitions === 'function' ? definitions() : definitions;
        }
      }
    }
  };
  const registration = registerQuickDefinition(vscode);
  return { vscode, document, editor, position, calls, messages, run: () => command(),
    registration, isDisposed: () => disposed };
}

test('Quick Definition checks the active Java declaration and opens an editor peek', async () => {
  const fixture = harness();
  assert.deepEqual(await fixture.run(), { status: 'requested', definitionCount: 1 });
  assert.deepEqual(fixture.calls.map(call => call[0]), [
    'vscode.executeDefinitionProvider', 'editor.action.peekDefinition'
  ]);
  assert.equal(fixture.calls[0][1], fixture.document.uri);
  assert.equal(fixture.calls[0][2], fixture.position);
  assert.deepEqual(fixture.messages, []);
  fixture.registration.dispose();
  assert.equal(fixture.isDisposed(), true);
});

test('Quick Definition does not preview an unresolved or untrusted position', async () => {
  const fixture = harness([]);
  assert.deepEqual(await fixture.run(), { status: 'no-definition' });
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
  assert.match(fixture.messages[0][1], /No definition/);
  fixture.vscode.workspace.isTrusted = false;
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  fixture.vscode.workspace.isTrusted = true;
  fixture.document.languageId = 'sql';
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  assert.equal(fixture.calls.length, 1);
});

test('Quick Definition refuses a response after caret or document changes', async () => {
  let resume;
  const fixture = harness(() => new Promise(resolve => { resume = resolve; }));
  const pending = fixture.run();
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  fixture.editor.selection.active = { ...fixture.position, character: 13 };
  resume([{ uri: 'file:///project/Target.java' }]);
  assert.deepEqual(await pending, { status: 'stale' });
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
});

test('Quick Definition reports provider errors without opening a preview', async () => {
  const fixture = harness(() => { throw Error('language server unavailable'); });
  assert.deepEqual(await fixture.run(), { status: 'error' });
  assert.match(fixture.messages[0][1], /language server unavailable/);
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
});
