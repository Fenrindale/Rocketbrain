'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseWorkspaceSelect, workspaceStatementAt, executeWorkspaceSelect, filterSql } = require('../src/db/workspace-data-source');

const metadata = database => ({ database, tableNameCaseSensitive: false, tables: [
  { name: 'person', kind: 'table', columns: [{ name: 'id', type: 'int' }, { name: 'name', type: 'varchar(50)' }] }
], views: [] });
const profiles = [
  { id: 'mysql', revision: 1, profile: { name: 'MySQL', database: 'app' }, secret: 'private-test-credential' },
  { id: 'maria', revision: 1, profile: { name: 'MariaDB', database: 'app' } }
];

test('parses documented Workspace table, filter and query references without rewriting quoted text', () => {
  const table = parseWorkspaceSelect("SELECT * FROM #MySQL.app.person.#filter('name = ''O''''Brien''')");
  assert.equal(table.references[0].filter, "name = 'O''Brien'");
  assert.equal(table.sql, 'SELECT * FROM "__rb_workspace_0"');
  const query = parseWorkspaceSelect('SELECT * FROM #MariaDB.app.#query($$SELECT id FROM person WHERE id > 1$$)');
  assert.equal(query.references[0].query, 'SELECT id FROM person WHERE id > 1');
  const nested = parseWorkspaceSelect('SELECT * FROM #MySQL.app.app.person');
  assert.deepEqual(nested.references[0].path, ['app', 'app', 'person']);
  assert.equal(parseWorkspaceSelect("SELECT '#not_a_reference' AS label FROM #MySQL.person").references.length, 1);
  assert.throws(() => parseWorkspaceSelect('DELETE FROM #MySQL.person'), /SELECT only/);
  assert.throws(() => parseWorkspaceSelect('SELECT * FROM #MySQL.person; DROP TABLE x'), /one Workspace SELECT/);
});

test('filter statements use catalog column names and bound values', () => {
  assert.deepEqual(filterSql("id >= 2 AND name = 'O''Brien'", metadata('app').tables[0].columns), {
    sql: '`id` >= CAST(? AS DECIMAL(65,12)) AND `name` = ?', values: ['2', "O'Brien"]
  });
  assert.throws(() => filterSql('id = 1 OR 1 = 1', metadata('app').tables[0].columns), /simple predicates/);
  assert.throws(() => filterSql('missing = 1', metadata('app').tables[0].columns), /missing or ambiguous/);
});

test('Ctrl+Enter selects the current statement while ignoring semicolons inside #query arguments', () => {
  const sql = 'SELECT * FROM #MySQL.person;\nSELECT * FROM #MariaDB.#query($$SELECT id FROM person;$$);';
  const second = workspaceStatementAt(sql, sql.indexOf('#MariaDB'));
  assert.match(second, /^\nSELECT \* FROM #MariaDB/);
  assert.match(second, /person;\$\$\);$/);
  assert.equal(workspaceStatementAt(sql, sql.length), second);
});

test('executes a two-source Workspace JOIN through bounded read-only profile queries and memory SQL', async () => {
  const observed = [];
  const fixtures = {
    mysql: { rows: [[1, 'Ada'], [2, 'Lin']], columns: ['id', 'name'], fields: [{ type: 3 }, { type: 253 }] },
    maria: { rows: [[2, 'Maria'], [3, 'Cora']], columns: ['id', 'name'], fields: [{ type: 3 }, { type: 253 }] }
  };
  const result = await executeWorkspaceSelect(
    'SELECT a.id, a.name, b.name AS match FROM #MySQL.app.person.#filter(\'id >= 1\') a ' +
      'LEFT JOIN #MariaDB.app.#query($$SELECT id, name FROM person$$) b ON a.id = b.id ORDER BY a.id', {
      profiles,
      withProfile: async (binding, callback) => {
        assert.equal(binding.revision, 1);
        assert.equal(JSON.stringify(binding).includes('private-test-credential'), false);
        return callback({ guard: () => true, db: {
          metadata: async () => metadata('app'),
          query: async (sql, options) => {
            observed.push({ source: binding.id, sql, options });
            return fixtures[binding.id];
          }
        } });
      }
    });
  assert.deepEqual(result.rows, [[1, 'Ada', null], [2, 'Lin', 'Maria']]);
  assert.equal(result.crossServerSnapshot, false);
  assert.equal(JSON.stringify(result).includes('private-test-credential'), false);
  assert.deepEqual(observed.map(item => item.options.maxRows), [501, 501]);
  assert.deepEqual(observed[0].options.values, ['1']);
  assert.match(observed[0].sql, /^SELECT \* FROM `app`\.`person` WHERE `id` >= CAST\(\? AS DECIMAL\(65,12\)\) LIMIT 501$/);
  assert.match(observed[1].sql, /^SELECT \* FROM \(SELECT id, name FROM person\) AS `__rb_workspace_query` LIMIT 501$/);
});

test('rejects source overflow, unsafe integer conversion and changed profiles', async () => {
  const run = (sql, rows, options = {}) => executeWorkspaceSelect(sql, {
    profiles: options.profiles || profiles,
    withProfile: async (_binding, callback) => callback({ guard: () => true, db: {
      metadata: async () => metadata('app'),
      query: async () => ({ columns: ['id'], fields: [{ type: 8 }], rows })
    } })
  }, options.guard);
  await assert.rejects(run('SELECT * FROM #MySQL.person', Array.from({ length: 501 }, (_, i) => [i])), /exceeds 500 rows/);
  await assert.rejects(run('SELECT * FROM #MySQL.person', [['9007199254740995']]), /out-of-range integer/);
  await assert.rejects(executeWorkspaceSelect('SELECT * FROM #MySQL.#query($$SELECT amount FROM people$$)', {
    profiles, withProfile: async (_binding, callback) => callback({ guard: () => true, db: {
      metadata: async () => metadata('app'),
      query: async () => ({ columns: ['amount'], fields: [{ type: 246 }], rows: [['1234567890123456.12345678']] })
    } })
  }), /DECIMAL value/);
  await assert.rejects(run('SELECT * FROM #MySQL.person', [[1]], { profiles: [] }), /missing or ambiguous/);
  let calls = 0;
  await assert.rejects(run('SELECT * FROM #MySQL.person', [[1]], {
    guard: () => { if (++calls > 1) throw Error('source changed'); }
  }), /source changed/);
  await assert.rejects(run('SELECT * FROM #MySQL.other.person', [[1]]), /configured database only/);
  await assert.rejects(run('SELECT * FROM #MySQL.app.#query($$DROP TABLE person$$)', [[1]]), /read-only|SELECT/);
});
