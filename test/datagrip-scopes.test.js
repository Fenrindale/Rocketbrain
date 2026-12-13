'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseScopePattern, normalizeScopes, matchesScope } = require('../src/db/scopes-model');
const { STORAGE_KEY, COMMANDS, registerDataGripFileScopes } = require('../src/db/scopes-vscode');

const row = (name, pattern, id = 'scope:mine') => ({ id, name, pattern });

test('DataGrip file scopes match only supported project-relative patterns', () => {
  const sql = row('SQL', 'file:*.sql');
  assert.equal(matchesScope(sql, 'root/deep/create.sql'), true);
  assert.equal(matchesScope(sql, 'root/deep/create.java'), false);
  const direct = row('Direct', 'file:src/*');
  assert.equal(matchesScope(direct, 'src/one.sql'), true);
  assert.equal(matchesScope(direct, 'src/nested/two.sql'), false);
  const nested = row('Nested', 'file:src//*&&!file:src/private//*');
  assert.equal(matchesScope(nested, 'src/main/one.sql'), true);
  assert.equal(matchesScope(nested, 'src/private/one.sql'), false);
  assert.equal(matchesScope(nested, 'src/private/nested/one.sql'), false);
  assert.equal(matchesScope(nested, '../src/main/one.sql'), false);
  assert.equal(matchesScope(nested, 'D:\\src\\main\\one.sql'), false);
  const either = row('Either', 'file:src/main//*||file:test/*');
  assert.equal(matchesScope(either, 'src/main/pkg/one.sql'), true);
  assert.equal(matchesScope(either, 'test/two.sql'), true);
  assert.equal(matchesScope(either, 'test/deep/three.sql'), false);
  assert.equal(matchesScope(row('All', 'file://*'), 'any/deep/one.sql'), true);
  assert.equal(parseScopePattern('file:*.sql').length, 1);
});

test('scope normalization rejects unsupported expression, escape and duplicates', () => {
  assert.deepEqual(normalizeScopes([row('SQL', 'file:*.sql')]), [row('SQL', 'file:*.sql')]);
  for (const pattern of ['file:../secret//*', 'file:/outside//*', 'file[other]:x.sql',
    '$Other', 'file:src/(one||two)', '!file:src//*', 'file:src/**', 'file:src/../x.sql',
    'file:src\\one.sql', 'file:src?one.sql', 'file:src/*&&!']) {
    assert.throws(() => normalizeScopes([row('Bad', pattern)]), undefined, pattern);
  }
  assert.throws(() => normalizeScopes([row('SQL', 'file:*.sql'), row('sql', 'file:*.sql', 'scope:other')]));
  assert.throws(() => normalizeScopes([row('SQL', 'file:*.sql'), row('Other', 'file:*.sql')]));
  assert.throws(() => normalizeScopes(Array.from({ length: 33 }, (_, i) => row('Scope ' + i, 'file:*.sql', 'scope:' + i))));
});

test('workspace file scopes save atomically and keep a revision across reopen', async () => {
  const values = new Map(), registered = new Map();
  let mode = 'datagrip', trusted = true, fail = false;
  class Emitter {
    constructor() { this.listeners = new Set(); this.event = fn => { this.listeners.add(fn); return { dispose() {} }; }; }
    fire(value) { for (const fn of this.listeners) fn(value); }
    dispose() { this.listeners.clear(); }
  }
  const vscode = { EventEmitter: Emitter,
    workspace: { get isTrusted() { return trusted; } },
    commands: { registerCommand(id, run) { registered.set(id, run); return { dispose() { registered.delete(id); } }; } } };
  const context = { subscriptions: [], workspaceState: {
    get: key => values.get(key), async update(key, value) { if (fail) throw Error('disk failed'); values.set(key, value); }
  } };
  const first = registerDataGripFileScopes(context, vscode, { getMode: () => mode });
  const events = [];
  first.onDidChange(value => events.push(value));
  assert.deepEqual(registered.get(COMMANDS.state)(), { revision: 0, scopes: [], problem: '' });
  await first.save([row('SQL', 'file:*.sql')], 0);
  assert.equal(values.get(STORAGE_KEY).revision, 1);
  assert.equal(events.length, 1);
  assert.equal(registered.get(COMMANDS.matches)({ scopeId: 'scope:mine', relativePath: 'src/query.sql', expectedRevision: 1 }), true);
  assert.equal(registered.get(COMMANDS.matches)({ scopeId: 'scope:mine', relativePath: '../query.sql', expectedRevision: 1 }), false);
  assert.equal(registered.get(COMMANDS.matches)({ scopeId: 'scope:mine', relativePath: 'src/query.sql', expectedRevision: 0 }), undefined);
  fail = true;
  await assert.rejects(first.save([], 1), /disk failed/);
  assert.equal(first.snapshot().scopes.length, 1, 'failed storage write cannot change visible scopes');
  fail = false;
  await assert.rejects(first.save([], 0), /changed/);
  mode = 'code'; await assert.rejects(first.save([], 1), /trusted project/);
  mode = 'datagrip'; trusted = false; await assert.rejects(first.save([], 1), /trusted/);
  trusted = true;
  first.dispose();
  const second = registerDataGripFileScopes(context, vscode, { getMode: () => mode });
  assert.equal(second.snapshot().revision, 1);
  assert.deepEqual(second.snapshot().scopes, [row('SQL', 'file:*.sql')]);
  // IntelliJ IDEA mode saves too: it has the same Scopes page.
  mode = 'intellij'; await second.save([], 1); mode = 'datagrip';
  assert.equal(second.snapshot().scopes.length, 0);
  second.dispose();
  const unavailable = registerDataGripFileScopes({ subscriptions: [] }, vscode, { getMode: () => mode });
  await assert.rejects(unavailable.save([row('Review', 'file:*.sql')], 0), /storage is unavailable/);
  unavailable.dispose();
});

test('concurrent file scope saves cannot both accept the same revision', async () => {
  const stored = new Map(), registered = new Map(), writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  class Emitter {
    constructor() { this.event = () => ({ dispose() {} }); }
    fire() {}
    dispose() {}
  }
  const vscode = { EventEmitter: Emitter, workspace: { isTrusted: true },
    commands: { registerCommand(id, run) { registered.set(id, run); return { dispose() {} }; } } };
  const context = { subscriptions: [], workspaceState: {
    get: key => stored.get(key),
    async update(key, value) { writes.push(value); await gate; stored.set(key, value); }
  } };
  const scopes = registerDataGripFileScopes(context, vscode);
  const first = scopes.save([row('First', 'file:*.sql', 'scope:first')], 0);
  const second = scopes.save([row('Second', 'file:*.java', 'scope:second')], 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1, 'the second write must wait for the first revision');
  release();
  assert.equal((await first).revision, 1);
  await assert.rejects(second, /changed/);
  assert.equal(writes.length, 1);
  assert.deepEqual(scopes.snapshot().scopes.map(item => item.name), ['First']);
  scopes.dispose();
});

// A tree keeps the folders on the way to a scope's files and leaves out folders the scope cannot reach or excludes whole.
test('a named scope tells which folders can hold its files', () => {
  const { scopeMayContain } = require('../src/db/scopes-model');
  const scope = pattern => ({ id: 'scope:x', name: 'X', pattern });
  const sources = scope('file:src//*&&!file:src/private//*');
  assert.deepEqual(['', 'src', 'SRC/a', 'src/private', 'src/private/deep', 'test'].map(folder => scopeMayContain(sources, folder)),
    [true, true, true, false, false, false]);
  assert.equal(scopeMayContain(scope('file:*.sql'), 'any/deep'), true, 'an extension can match under any folder');
  assert.deepEqual(['src', 'src/main', 'src/other'].map(folder => scopeMayContain(scope('file:src/main/App.java'), folder)),
    [true, true, false]);
  assert.deepEqual(['docs', 'docs/sub'].map(folder => scopeMayContain(scope('file:docs/*'), folder)), [true, false]);
  assert.equal(scopeMayContain(scope('file:a//*||file:b//*'), 'b/c'), true, 'any branch is enough');
  assert.equal(scopeMayContain(sources, '../outside'), false);
  assert.equal(scopeMayContain(scope('not a pattern'), 'src'), false);
});
