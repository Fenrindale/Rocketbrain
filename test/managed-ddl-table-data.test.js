'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { openManagedDdlTableData } = require('../src/db/managed-ddl-table-data');

test('DDL opens one profile editor and rechecks the definition before opening its session', async () => {
  let current = true, checkCurrent;
  const request = { origin: {}, object: { kind: 'table', schema: 'main', name: 'departments' },
    sourceKey: 'profile:owned:17', sourceLabel: 'Owned MySQL', assertCurrent: () => current };
  const result = await openManagedDdlTableData(request, {
    openProfileTable({ key, sql, check }) {
      assert.ok(key.includes(request.sourceKey));
      assert.equal(sql, 'SELECT * FROM `main`.`departments`;');
      check(); checkCurrent = check;
      return Promise.resolve(12);
    }
  });
  assert.equal(result, 12);
  current = false;
  assert.throws(checkCurrent, /changed/);
});

test('DDL table icon reads only its retained profile and opens a bounded read-only grid', async () => {
  const origin = { id: 'owned-console' };
  const request = { origin, object: { kind: 'table', schema: 'fixture', name: 'departments' },
    sourceKey: 'profile:owned:17', sourceLabel: 'Owned Maria', assertCurrent: () => true };
  let input, reads = 0;
  const dependencies = {
    async withManagedSqlObjectSource(document, action, check, options) {
      assert.equal(document, origin);
      assert.deepEqual(options, { allowInactive: true });
      check(); reads++;
      const result = await action({ query: async sql => {
        assert.equal(sql, 'SELECT * FROM `fixture`.`departments` LIMIT 201;');
        return { columns: [{ name: 'id' }, 'name'],
          rows: Array.from({ length: 201 }, (_, index) => [index, `row-${index}`]), durationMs: 7 };
      } });
      return { result, sourceKey: request.sourceKey, sourceLabel: request.sourceLabel };
    },
    openReadOnlyTableData(value) { input = value; return value.load(); },
  };
  const grid = await openManagedDdlTableData(request, dependencies);
  assert.equal(input.table, 'departments');
  assert.equal(input.source, 'Owned Maria');
  assert.match(input.key, /profile:owned:17/);
  assert.deepEqual(grid.columns, ['id', 'name']);
  assert.equal(grid.rows.length, 200);
  assert.equal(grid.truncated, true);
  assert.equal(grid.rowCount, 200);
  assert.equal(reads, 1);
  await assert.rejects(openManagedDdlTableData(request, {
    ...dependencies, async withManagedSqlObjectSource() {
      return { result: { columns: [], rows: [] }, sourceKey: 'profile:another:17',
        sourceLabel: 'Another Maria' };
    }
  }), /different database profile/);
  assert.throws(() => openManagedDdlTableData({ ...request, assertCurrent: () => false }, dependencies),
    /profile changed/);
  assert.equal(reads, 1, 'a stale definition cannot query a saved profile');
});
