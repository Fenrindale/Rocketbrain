'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { COMMAND, registerSqlQuickDefinition } = require('../src/db/sql-quick-definition-vscode');

const at = (line, character) => ({ line, character }), schemaFile = { path: '/project/schema.sql', toString: () => 'file:///project/schema.sql' };
function harness(definitions = [{ uri: schemaFile, range: { start: at(4, 7), end: at(6, 1) } }], services) {
  const calls = [], messages = [];
  const position = { line: 3, character: 7, isEqual(other) {
    return this.line === other?.line && this.character === other?.character;
  } };
  const document = { languageId: 'sql', version: 1, isClosed: false,
    uri: { scheme: 'file', path: '/project/query.sql' }, getText: () => 'lot', getWordRangeAtPosition: () => ({}) };
  const editor = { document, selection: { active: position } };
  let command, disposed = false;
  const vscode = {
    workspace: { isTrusted: true },
    window: { activeTextEditor: editor,
      showInformationMessage: message => { messages.push(['information', message]); },
      showErrorMessage: message => { messages.push(['error', message]); } },
    commands: {
      registerCommand(id, run) {
        assert.equal(id, COMMAND); command = run;
        return { dispose() { disposed = true; } };
      },
      async executeCommand(...args) {
        calls.push(args);
        if (args[0] === 'vscode.executeDefinitionProvider') {
          return typeof definitions === 'function' ? definitions() : definitions;
        }
      }
    }
  };
  const registration = registerSqlQuickDefinition(vscode, services);
  return { vscode, document, editor, position, calls, messages, run: () => command(),
    registration, isDisposed: () => disposed };
}

test('SQL Quick Definition of a name of the statement shows its place in the popup', async () => {
  const fixture = harness();
  assert.deepEqual(await fixture.run(), { status: 'shown', definitionCount: 1 });
  assert.deepEqual(fixture.calls.map(call => call[0]), [
    'vscode.executeDefinitionProvider', 'rocketbrain.desktop.definitions.show'
  ]);
  assert.deepEqual(fixture.calls[1][1], [{ uri: 'file:///project/schema.sql', line: 5, endLine: 7, at: { line: 5, column: 8 }, name: 'lot', kind: 'column', icon: 'symbol-field', where: 'schema.sql' }]);
  assert.equal(fixture.calls[0][1], fixture.document.uri);
  assert.equal(fixture.calls[0][2], fixture.position);
  fixture.registration.dispose();
  assert.equal(fixture.isDisposed(), true);
});

test('SQL Quick Definition of a table or a column shows the statement that makes it', async () => {
  const shown = [], asked = [], target = { kind: 'column', schema: 'main', table: 'lamp', name: 'watts' };
  const fixture = harness([], { lookUp: async () => ({ source: { id: 'lamps', name: 'lamps.sqlite' }, target }), treeObjects: { definitionOf: async (...args) => { asked.push(args); return 'alter table lamp\n    add watts int;\n'; } }, definitions: { show: async (...args) => { shown.push(args); } } });
  assert.deepEqual(await fixture.run(), { status: 'shown' }); assert.deepEqual(asked, [['lamps', target]]); assert.deepEqual(fixture.calls, []);
  const [[{ open, ...entry }, isRow]] = shown; assert.deepEqual(entry, { source: 'lamps.sqlite', name: 'watts', kind: 'column', text: 'alter table lamp\n    add watts int;\n' }); assert.equal(isRow, undefined);
  open(); assert.deepEqual(fixture.calls, [['editor.action.revealDefinition']]);
});

test('SQL Quick Definition does not show unresolved or untrusted positions', async () => {
  const fixture = harness([]);
  assert.deepEqual(await fixture.run(), { status: 'no-definition' });
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
  assert.match(fixture.messages[0][1], /No SQL definition/);
  fixture.vscode.workspace.isTrusted = false;
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  fixture.vscode.workspace.isTrusted = true;
  fixture.document.languageId = 'java';
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  assert.equal(fixture.calls.length, 1);
});

test('SQL Quick Definition ignores a stale provider result', async () => {
  let resume;
  const fixture = harness(() => new Promise(resolve => { resume = resolve; }));
  const pending = fixture.run();
  assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  fixture.document.version++;
  resume([{ uri: 'file:///project/schema.sql' }]);
  assert.deepEqual(await pending, { status: 'stale' });
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
});

test('SQL Quick Definition reports provider failure without opening a peek', async () => {
  const fixture = harness(() => { throw Error('catalog unavailable'); });
  assert.deepEqual(await fixture.run(), { status: 'error' });
  assert.match(fixture.messages[0][1], /catalog unavailable/);
  assert.deepEqual(fixture.calls.map(call => call[0]), ['vscode.executeDefinitionProvider']);
});
