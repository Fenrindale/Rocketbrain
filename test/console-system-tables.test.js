'use strict';

// Firebird keeps its own tables in the one schema it has, and its driver names them before those of the user. The completion list of a console
// has the tables in the order of the catalog.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { suggestSql } = require('../src/db/sql-suggest');
const { driverEngine } = require('./helpers/driver-engine');

test('the tables of the user stand before those of the system', async t => {
  const system = ['RDB$FIELDS', 'RDB$RELATIONS', 'MON$STATEMENTS'], own = ['ORDERS', 'BOXES'];
  const { source } = driverEngine(t, 'firebird', { tables: [...system.map(name => ({ name, kind: 'SYSTEM TABLE' })), ...own.map(name => ({ name, kind: 'TABLE' })), { name: 'OPEN_ORDERS', kind: 'VIEW' }] });
  const service = new LiveConsoleService(source);
  t.after(() => service.dispose());
  const catalog = await service.metadata();
  assert.deepEqual(catalog.tables.map(table => table.name), [...own, ...system]);
  assert.deepEqual(catalog.views.map(view => view.name), ['OPEN_ORDERS']);
  const sql = 'SELECT * FROM ', offered = suggestSql(sql, sql.length, { dialect: 'firebird', catalog }).items.filter(item => item.kind === 'table').map(item => item.label);
  assert.deepEqual(offered.slice(0, 2).map(name => name.toUpperCase()), own);
});
