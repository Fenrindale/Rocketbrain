'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { countRowsSql } = require('../src/db/count-rows-sql');

test('Count Rows builds the COUNT statement DataGrip runs for each query shape', () => {
  assert.equal(countRowsSql('SELECT n, label FROM big WHERE n > 0 ORDER BY n'), 'SELECT COUNT(*) FROM big WHERE n > 0');
  assert.equal(countRowsSql('WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x, x*2 AS y FROM c'),
    'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT COUNT(*) FROM c');
  assert.equal(countRowsSql('SELECT n % 600 AS k, MAX(label) AS m FROM big GROUP BY k ORDER BY k'),
    'SELECT COUNT(*) FROM (SELECT n % 600 AS k, MAX(label) AS m FROM big GROUP BY k) t');
  assert.equal(countRowsSql('SELECT DISTINCT n % 700 AS k FROM big'), 'SELECT COUNT(*) FROM (SELECT DISTINCT n % 700 AS k FROM big) t');
  assert.equal(countRowsSql('SELECT n FROM big WHERE n <= 300 UNION ALL SELECT n FROM big WHERE n > 600 ORDER BY n'),
    'SELECT COUNT(*) FROM (SELECT n FROM big WHERE n <= 300 UNION ALL SELECT n FROM big WHERE n > 600 ORDER BY n) t');
});

test('Count Rows counts the limited rows and keeps the statement text', () => {
  assert.equal(countRowsSql('SELECT n, label FROM big ORDER BY n LIMIT 900;'), 'SELECT COUNT(*) FROM (SELECT 1 FROM big LIMIT 900) t');
  assert.equal(countRowsSql('-- recent\nSELECT a.id, b.id FROM a JOIN b ON b.a_id = a.id ORDER BY a.id DESC LIMIT 10, 900'),
    'SELECT COUNT(*) FROM (SELECT 1 FROM a JOIN b ON b.a_id = a.id LIMIT 10, 900) t');
  assert.equal(countRowsSql("SELECT EXTRACT(YEAR FROM d) AS y, 'ORDER BY' AS s FROM t WHERE x IN (SELECT x FROM u ORDER BY x) ORDER BY y"),
    "SELECT COUNT(*) FROM t WHERE x IN (SELECT x FROM u ORDER BY x)");
  assert.equal(countRowsSql('SELECT 1 AS v'), 'SELECT COUNT(*) FROM (SELECT 1 AS v) t');
});

test('Count Rows has no COUNT statement for statements that are not row queries', () => {
  for (const sql of ['SHOW TABLES', 'DESCRIBE big', 'UPDATE big SET n = 1 WHERE n = 2', 'SELECT n FROM big FOR UPDATE',
    'SELECT n INTO @x FROM big LIMIT 1', 'SELECT (1', '']) {
    assert.equal(countRowsSql(sql), null, sql);
  }
});
