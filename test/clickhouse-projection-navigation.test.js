'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { projectionAt, projectionTarget } = require('../src/db/clickhouse-projection-navigation');

const at = (sql, name = 'by_day') => projectionAt(sql, sql.lastIndexOf(name) + 2);

test('projection navigation recognizes a name under one explicit observed table', () => {
  assert.deepEqual(at('ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day'),
    { projectionName: 'by_day', database: 'fixture', table: 'events' });
  assert.deepEqual(at('CREATE TABLE IF NOT EXISTS "fixture"."events" (PROJECTION "by_day" (SELECT id))',
    'by_day'), { projectionName: 'by_day', database: 'fixture', table: 'events' });
  assert.deepEqual(at('ALTER TABLE events ADD PROJECTION `by_day` (SELECT id)'),
    { projectionName: 'by_day', database: null, table: 'events' });
});

test('projection navigation ignores literals, comments and names without an explicit table header', () => {
  for (const sql of [
    "SELECT 'ALTER TABLE events ADD PROJECTION by_day'",
    '-- ALTER TABLE events ADD PROJECTION by_day',
    '/* ALTER TABLE events ADD PROJECTION by_day */ SELECT 1',
    'SELECT by_day FROM events',
    'MATERIALIZE PROJECTION by_day',
    'ALTER TABLE events MATERIALIZE PROJECTION other; PROJECTION by_day'
  ]) assert.equal(at(sql), null, sql);
  assert.equal(projectionAt('ALTER TABLE events PROJECTION by_day', -1), null);
  assert.equal(projectionAt('ALTER TABLE events PROJECTION by_day' + ' '.repeat(256 * 1024), 36), null);
});

test('projection target requires one exact observed table in the current source revision', () => {
  const object = { catalog: 'fixture', schema: '', name: 'events', kind: 'TABLE' };
  const opened = { profileId: 'profile', revision: 'revision', connectionId: 'session', objects: [object] };
  assert.deepEqual(projectionTarget(at('ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day'), opened),
    { profileId: 'profile', revision: 'revision', connectionId: 'session',
      objectIndex: 0, object, projectionName: 'by_day' });
  assert.equal(projectionTarget(at('ALTER TABLE elsewhere.events MATERIALIZE PROJECTION by_day'), opened), null);
  assert.equal(projectionTarget(at('ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day'),
    { ...opened, objects: [object, { ...object }] }), null);
  assert.equal(projectionTarget(at('ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day'),
    { ...opened, revision: undefined }), null);
});
