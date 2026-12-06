'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createDeclarationOrUsages } = require('../src/declaration-or-usages');

const point = (line, character) => ({ line, character });
const range = (line, start, end) => ({
  start: point(line, start), end: point(line, end),
  contains: ({ line: candidate, character }) => line === candidate && start <= character && character <= end
});
const source = 'file:///fixture/App.java';
const target = 'file:///fixture/Greeter.java';
const at = point(4, 8);
class Location {
  constructor(uri, range) {
    this.uri = uri;
    this.range = range;
  }
}

function host(definitions, references, languageId = 'java', uri = source) {
  const document = { uri, languageId, version: 1 };
  const selection = { active: at };
  const commands = [];
  const vscode = {
    Location,
    window: { activeTextEditor: { document, selection } },
    workspace: { isTrusted: true },
    commands: { executeCommand(command, ...args) {
      commands.push([command, ...args]);
      if (command === 'vscode.executeDefinitionProvider') return definitions;
      if (command === 'vscode.executeReferenceProvider') return references;
    } }
  };
  return { navigate: createDeclarationOrUsages(vscode), commands, document, selection };
}

test('Ctrl+B follows a usage to the exact definition selection and preserves the origin', async () => {
  const anchor = range(8, 19, 24);
  const { navigate, commands } = host([{ targetUri: target, targetRange: range(8, 0, 48), targetSelectionRange: anchor }]);
  await navigate();
  assert.deepEqual(commands, [
    ['vscode.executeDefinitionProvider', source, at],
    ['editor.action.goToLocations', source, at, [new Location(target, anchor)], 'peek']
  ]);
});

test('Ctrl+B retains every distinct provider target for the native candidate view', async () => {
  const first = new Location(target, range(8, 19, 24));
  const second = new Location('file:///fixture/Alternate.java', range(13, 7, 12));
  const { navigate, commands } = host([first, second]);
  await navigate();
  assert.deepEqual(commands, [
    ['vscode.executeDefinitionProvider', source, at],
    ['editor.action.goToLocations', source, at, [first, second], 'peek']
  ]);
});

test('Ctrl+B at a declaration opens matching references and filters the declaration out', async () => {
  const declaration = new Location(source, range(4, 5, 12));
  const usage = new Location(target, range(9, 30, 36));
  const alternative = new Location(target, range(4, 5, 12));
  const { navigate, commands } = host([declaration, alternative], [declaration, usage]);
  await navigate();
  assert.deepEqual(commands, [
    ['vscode.executeDefinitionProvider', source, at],
    ['vscode.executeReferenceProvider', source, at],
    ['editor.action.peekLocations', source, at, [usage], 'peek']
  ]);
});

test('Ctrl+B in retained SQL DDL accepts provider-backed usages without a self-definition', async () => {
  const ddl = { scheme: 'rocketbrain-object-source', toString: () => 'rocketbrain-object-source:/report.table.sql' };
  const usage = new Location('file:///fixture/report.sql', range(3, 15, 32));
  const { navigate, commands } = host(undefined, [usage], 'sql', ddl);
  await navigate();
  assert.deepEqual(commands.at(-1), ['editor.action.peekLocations', ddl, at, [usage], 'peek']);
});

test('Ctrl+B in ordinary SQL with an unavailable definition does not guess that the occurrence is a declaration', async () => {
  const usage = new Location('file:///fixture/report.sql', range(3, 15, 32));
  const { navigate, commands } = host([], [usage], 'sql');
  await navigate();
  assert.deepEqual(commands, [
    ['vscode.executeDefinitionProvider', source, at],
    ['editor.action.goToLocations', source, at, [], 'peek', 'No SQL declaration is available at the cursor.']
  ]);
});

test('Ctrl+B at a proven local SQL declaration still opens its references', async () => {
  const declaration = new Location(source, range(4, 5, 12));
  const usage = new Location(source, range(6, 15, 32));
  const { navigate, commands } = host([declaration], [declaration, usage], 'sql');
  await navigate();
  assert.deepEqual(commands.at(-1), ['editor.action.peekLocations', source, at, [usage], 'peek']);
});

test('a result for an outdated editor position or version cannot open a declaration or a peek', async () => {
  const definition = new Location(target, range(8, 5, 12));
  const { navigate, commands, selection, document } = host(Promise.resolve([definition]));
  const first = navigate();
  selection.active = point(5, 8);
  await first;
  assert.equal(commands.length, 1);
  const second = navigate();
  document.version++;
  await second;
  assert.equal(commands.length, 2);
});
