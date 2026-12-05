'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeScopes, scopeVisible } = require('../src/project-scopes');

const scope = (include, exclude = []) => ({ id: 'scope:java', name: 'Java files', include, exclude });

test('Project scopes accept a bounded project-relative file pattern subset', () => {
  assert.deepEqual(normalizeScopes([scope(['file:src/main/java//*', 'file:README.md'])])[0].include,
    ['file:src/main/java//*', 'file:README.md']);
  for (const pattern of ['file:../outside//*', 'file:/absolute//*', 'file:C:/outside//*',
    'file:src/{main,test}//*', 'file:src/**', 'file:src/../outside', 'package:demo..*']) {
    assert.throws(() => normalizeScopes([scope([pattern])]), /path|pattern/i, pattern);
  }
  assert.throws(() => normalizeScopes([scope([])]), /at least one included/);
  assert.throws(() => normalizeScopes([scope(['file://*']), { ...scope(['file:src//*']), id: 'scope:two',
    name: 'JAVA FILES' }]), /unique/);
});

test('Project scopes distinguish exact, direct, recursive, excluded and ancestor nodes', () => {
  const selected = normalizeScopes([scope(['file:src/*', 'file:README.md', 'file:lib//*'],
    ['file:lib/generated//*'])])[0];
  assert.equal(scopeVisible(selected, 'README.md', false), true);
  assert.equal(scopeVisible(selected, 'src/Main.java', false), true);
  assert.equal(scopeVisible(selected, 'src/nested/Main.java', false), false);
  assert.equal(scopeVisible(selected, 'src', true), true);
  assert.equal(scopeVisible(selected, 'src/nested', true), false);
  assert.equal(scopeVisible(selected, 'lib/nested/Main.java', false), true);
  assert.equal(scopeVisible(selected, 'lib/generated/Main.java', false), false);
  assert.equal(scopeVisible(selected, 'lib/generated', true), false);
  assert.equal(scopeVisible(selected, 'other', true), false);
});
