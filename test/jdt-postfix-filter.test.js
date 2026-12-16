'use strict';

// The Java engine's postfix items follow Editor | General | Postfix Completion (seen in the installed 0.258.0: after `ready.` the
// engine offered assert, cast, else, if, not, par, var and while whatever the page said).

const assert = require('node:assert/strict');
const test = require('node:test');
const { engineRow, engineRows, filterJdtPostfix, postfixSettings } = require('../src/java/jdt-postfix-filter.js');

const Snippet = 27, Method = 1;
const vscode = { CompletionItemKind: { Snippet, Method } };
const document = line => ({ lineAt: () => ({ text: line }) });
const at = character => ({ line: 3, character });
const items = (...labels) => labels.map(label => ({ label, kind: Snippet }));
const names = result => (Array.isArray(result) ? result : result.items).map(item => typeof item.label === 'string' ? item.label : item.label.label);

test('the engine\'s postfix items after an expression and a dot follow the page', () => {
  const line = '        ready.', position = at(line.length);
  const offered = [...items('assert', 'cast', 'else', 'if', 'not', 'par', 'var', 'while', 'sysout', 'nnull'),
    { label: 'equals', kind: Method }, { label: { label: 'syserr' }, kind: Snippet }];
  assert.deepEqual(names(filterJdtPostfix(vscode, document(line), position, offered, { enabled: true, disabled: [] })),
    ['assert', 'cast', 'else', 'par', 'while', 'sysout', 'equals', 'syserr'], 'the copies of Rocketbrain\'s own templates are left out');
  assert.deepEqual(names(filterJdtPostfix(vscode, document(line), position, offered, { enabled: true, disabled: ['sout', 'else', 'serr'] })),
    ['assert', 'cast', 'par', 'while', 'equals'], 'a row turned off on the page takes the engine template it names');
  const list = { isIncomplete: false, items: offered.slice() };
  assert.deepEqual(names(filterJdtPostfix(vscode, document(line), position, list, { enabled: false, disabled: [] })), ['equals'],
    'Enable postfix completion off leaves no postfix item');
  assert.equal(list.isIncomplete, false);
  const typing = '        ready.whi';
  assert.equal(engineRow(vscode, document(typing), at(typing.length), { label: 'while', kind: Snippet }), 'while');
});

test('snippets that are not after a dot, and other items, are left alone', () => {
  const line = '        whi';
  assert.equal(engineRow(vscode, document(line), at(line.length), { label: 'while', kind: Snippet }), undefined);
  assert.equal(engineRow(vscode, document('  a.'), at(4), { label: 'while', kind: Method }), undefined);
  assert.equal(engineRow(vscode, document('  a.'), at(4), { label: 'sout', kind: Snippet }), undefined, 'only the engine\'s own names');
  assert.equal(engineRow(vscode, document('  .'), at(3), { label: 'while', kind: Snippet }), undefined, 'a dot needs an expression');
  assert.equal(engineRow(vscode, document('  list.get(0).'), at(14), { label: 'par', kind: Snippet }), 'par');
});

test('the engine\'s templates for a statement or a member give way to the live templates', () => {
  const line = '        s', offered = [...items('sout', 'sysout', 'System.out.println()', 'if', 'ifelse', 'try_resources', 'psvm', 'class', 'record'), { label: 'sout', kind: Method }];
  assert.deepEqual(filterJdtPostfix(vscode, document(line), at(line.length), offered, { enabled: true, disabled: [] }).map(item => [item.label, item.kind]), [['class', Snippet], ['record', Snippet], ['sout', Method]]);
  assert.deepEqual(names(filterJdtPostfix(vscode, document(line), at(line.length), { items: offered.slice() }, { enabled: false, disabled: [] })), ['class', 'record', 'sout']);
});

test('every engine row is a page row that can be turned off, and the settings default to all on', () => {
  const configuration = require('../package.json').contributes.configuration;
  const schema = [configuration].flat().map(section => section.properties?.['rocketbrain.java.postfixDisabled']).find(Boolean);
  for (const key of ['if', 'nn', 'null', 'for', 'var', 'not', ...engineRows]) assert.ok(schema.items.enum.includes(key), key);
  assert.deepEqual(postfixSettings({ workspace: {} }), { enabled: true, disabled: [] });
  const stored = { postfixCompletion: false, postfixDisabled: ['par'] };
  assert.deepEqual(postfixSettings({ workspace: { getConfiguration: () => ({ get: (key, fallback) => stored[key] ?? fallback }) } }),
    { enabled: false, disabled: ['par'] });
});
