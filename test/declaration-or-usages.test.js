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

function host(definitions, references, languageId = 'java') {
  const document = { uri: source, languageId, version: 1 };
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

test('Ctrl+B at a SQL declaration with no self-definition accepts provider-backed usages', async () => {
  const usage = new Location('file:///fixture/report.sql', range(3, 15, 32));
  const { navigate, commands } = host(undefined, [usage], 'sql');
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
