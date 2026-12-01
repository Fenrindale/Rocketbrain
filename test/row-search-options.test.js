'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { availableObjects, searchDatabaseRows } = require('../src/db/row-search');

const catalog = {
  database: 'app',
  coverage: { indexes: 'loaded' },
  tables: [{ name: 'people', kind: 'table', columns: [
    { name: 'id', type: 'int', primaryKey: true },
    { name: 'name', type: 'varchar(80)' },
    { name: 'notes', type: 'text' },
    { name: 'payload', type: 'json' },
    { name: 'binary_value', type: 'blob' }
  ], indexes: [
    { name: 'name_ft', type: 'FULLTEXT', columns: [{ name: 'name', prefixLength: null }] },
    { name: 'notes_name_ft', type: 'FULLTEXT', columns: [{ name: 'notes' }, { name: 'name' }] }
  ] }],
  views: []
};

const run = (options, query) => searchDatabaseRows(query, catalog, { term: 'A_%`B', ...options }, () => {});

test('matching modes keep user text bound and select distinct SQL predicates', async () => {
  for (const [matchMode, predicate, parameterCount] of [
    ['startsWith', /LEFT\(.+, CHAR_LENGTH\(.+\)\) = /, 2],
    ['endsWith', /RIGHT\(.+, CHAR_LENGTH\(.+\)\) = /, 2],
    ['matches', /WHERE CAST\(`name` AS CHAR CHARACTER SET utf8mb4\) COLLATE utf8mb4_bin = /, 1],
    ['likePattern', /WHERE CAST\(`name` AS CHAR CHARACTER SET utf8mb4\) COLLATE utf8mb4_bin LIKE /, 1]
  ]) {
    const statements = [];
    const report = await run({ tables: ['people'], columnScope: 'text', matchMode, caseSensitive: true },
      async (sql, values) => {
        statements.push(sql);
        assert.doesNotMatch(sql, /A_%`B/);
        assert.deepEqual(values, Array(parameterCount).fill('A_%`B'));
        return { rows: [] };
      });
    assert.equal(statements.length, 2, matchMode);
    assert.match(statements[0], predicate, matchMode);
    assert.equal(report.options.matchMode, matchMode);
  }
});

test('match case changes the comparison and never depends on server default collation', async () => {
  const predicates = [];
  for (const caseSensitive of [false, true]) {
    await run({ tables: ['people'], columnScope: 'numeric', caseSensitive }, async sql => {
      predicates.push(sql);
      return { rows: [] };
    });
  }
  assert.match(predicates[0], /LOWER\(CAST\(\? AS CHAR CHARACTER SET utf8mb4\)\) COLLATE utf8mb4_bin/);
  assert.match(predicates[1], /CAST\(\? AS CHAR CHARACTER SET utf8mb4\) COLLATE utf8mb4_bin/);
  assert.doesNotMatch(predicates[1], /LOWER\(/);
});

test('column scopes select text, numeric, and attempted all columns without hiding server failures', async () => {
  const columns = async columnScope => {
    const queried = [];
    const report = await run({ columnScope }, async sql => {
      queried.push(sql.match(/SELECT (?:SUBSTRING|LEFT)\(CAST\(`([^`]+)`/)[1]);
      if (sql.includes('`binary_value`')) throw Error('cannot convert binary value');
      return { rows: [] };
    });
    return { queried, report };
  };
  assert.deepEqual((await columns('text')).queried, ['name', 'notes']);
  assert.deepEqual((await columns('numeric')).queried, ['id']);
  const all = await columns('all');
  assert.deepEqual(all.queried, ['id', 'name', 'notes', 'payload', 'binary_value']);
  assert.equal(all.report.coverage.unavailable, 1);
  assert.equal(all.report.warningCount, 1);
  assert.deepEqual(availableObjects(catalog, 'fullTextIndex').map(table => table.name), ['people']);
});

test('indexed search uses only verified single-column FULLTEXT indexes and reports unsupported composites', async () => {
  const statements = [];
  const report = await run({ columnScope: 'fullTextIndex', tables: ['people'] }, async (sql, values) => {
    statements.push(sql);
    assert.match(sql, /MATCH\(`name`\) AGAINST \(\? IN NATURAL LANGUAGE MODE\)/);
    assert.doesNotMatch(sql, /MATCH\(`notes`\)/);
    assert.deepEqual(values, ['A_%`B']);
    return { rows: [['matched value', '42']] };
  });
  assert.equal(statements.length, 1);
  assert.equal(report.coverage.unsupportedFullTextIndexes, 1);
  assert.equal(report.warningCount, 1);
  assert.deepEqual(report.rows[0], ['app', 'people', 'name', '{"id":"42"}', 'matched value']);
  await assert.rejects(run({ columnScope: 'fullTextIndex', caseSensitive: true }, () => {
    assert.fail('unsupported indexed options must not query');
  }), /natural-language matching/);
  await assert.rejects(searchDatabaseRows(() => assert.fail('unverified index must not query'),
    { ...catalog, coverage: { indexes: 'unavailable' } }, { term: 'name', columnScope: 'fullTextIndex' }, () => {}),
  /index metadata is unavailable/);
});

test('per-table match cap limits rows across columns without changing the default per-column cap', async () => {
  const statements = [];
  const report = await run({ columnScope: 'text', maxMatchesPerTable: 3 }, async (sql, _values, bound) => {
    statements.push(sql);
    assert.equal(bound.maxRows, 4);
    return { rows: [['one', '1'], ['two', '2'], ['three', '3'], ['four', '4']] };
  });
  assert.equal(statements.length, 1);
  assert.equal(report.rowCount, 3);
  assert.equal(report.coverage.tableCapsReached, 1);
  assert.equal(report.truncated, true);
});

test('invalid search options and unsupported selected indexed scopes fail before the first query', async () => {
  const query = () => assert.fail('invalid search must not query');
  for (const options of [
    { matchMode: 'regex' }, { columnScope: 'spatial' }, { maxMatchesPerTable: 0 },
    { maxMatchesPerTable: 151 }, { maxMatchesPerTable: 1.5 },
    { columnScope: 'fullTextIndex', matchMode: 'likePattern' }
  ]) await assert.rejects(run(options, query));
  const compositeOnly = structuredClone(catalog);
  compositeOnly.tables[0].indexes.shift();
  await assert.rejects(searchDatabaseRows(query, compositeOnly,
    { term: 'name', columnScope: 'fullTextIndex', tables: ['people'] }, () => {}),
  /supported single-column FULLTEXT index/);
  const report = await searchDatabaseRows(query, compositeOnly,
    { term: 'name', columnScope: 'fullTextIndex' }, () => {});
  assert.equal(report.rowCount, 0);
  assert.equal(report.coverage.unsupportedFullTextIndexes, 1);
  assert.equal(report.warningCount, 1);
});
