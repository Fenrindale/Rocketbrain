'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { rowSearchFocusedTable } = require('../src/database-workbench');

test('row search keeps Explorer selection within the active database source', () => {
  const liveTable = { name: 'orders' };
  const state = { profile: { id: 'mysql-live' }, schema: [liveTable] };
  assert.equal(rowSearchFocusedTable(undefined, { kind: 'table', table: liveTable }, state), liveTable);
  assert.equal(rowSearchFocusedTable({ kind: 'profile', profileId: 'mysql-live' }, undefined, state), undefined);
  assert.throws(() => rowSearchFocusedTable({ kind: 'profile', profileId: 'mariadb-other' }, undefined, state),
    /not the active/);
  assert.throws(() => rowSearchFocusedTable(undefined, { kind: 'table', table: { name: 'orders' } }, state),
    /outdated database catalog/);
  assert.throws(() => rowSearchFocusedTable({ kind: 'jdbc-source', profileId: 'mysql-live' }, undefined, state),
    /MySQL\/MariaDB/);
});
