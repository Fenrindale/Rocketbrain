'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { plainName, writeName } = require('../src/db/sql-names');
const { suggestSql } = require('../src/db/sql-suggest');

test('a name is quoted for SQLite only where SQLite needs it', () => {
  for (const name of ['load', 'read', 'write', 'user', 'rank', 'option', 'long', 'show', 'schema', 'interval']) {
    assert.equal(writeName(name, 'sqlite'), name);
    const db = new DatabaseSync(':memory:'); db.exec(`create table ${name}(id integer, ${name} text)`);
    db.prepare(`select ${name}.${name} from ${name} where ${name} is null order by ${name}`); db.close();
  }
  // The words of other engines stay as they were.
  assert.equal(writeName('load', 'mysql'), '`load`');
  assert.equal(writeName('load', 'postgresql'), '"load"');
  assert.equal(plainName('load'), false);
  // These engines change the letters of a name without quotes.
  assert.deepEqual(['cockroach', 'h2', 'hsqldb', 'derby', 'firebird'].map(dialect => writeName('Orders', dialect)), Array(5).fill('"Orders"'));
  assert.deepEqual([writeName('orders', 'cockroach'), writeName('ORDERS', 'h2'), writeName('orders', 'h2')], ['orders', 'ORDERS', '"orders"']);
});

test('what is written without quotes for SQLite is a name to SQLite', () => {
  const words = ('ABORT ACTION ADD AFTER ALL ALTER ALWAYS ANALYZE AND AS ASC ATTACH AUTOINCREMENT BEFORE BEGIN BETWEEN BY CASCADE CASE CAST CHECK COLLATE COLUMN COMMIT CONFLICT CONSTRAINT CREATE CROSS CURRENT CURRENT_DATE CURRENT_TIME ' +
    'CURRENT_TIMESTAMP DATABASE DEFAULT DEFERRABLE DEFERRED DELETE DESC DETACH DISTINCT DO DROP EACH ELSE END ESCAPE EXCEPT EXCLUDE EXCLUSIVE EXISTS EXPLAIN FAIL FALSE FILTER FIRST FOLLOWING FOR FOREIGN FROM FULL GENERATED GLOB GROUP ' +
    'GROUPS HAVING IF IGNORE IMMEDIATE IN INDEX INDEXED INITIALLY INNER INSERT INSTEAD INTERSECT INTO IS ISNULL JOIN KEY LAST LEFT LIKE LIMIT MATCH MATERIALIZED NATURAL NO NOT NOTHING NOTNULL NULL NULLS OF OFFSET ON OR ORDER OTHERS ' +
    'OUTER OVER PARTITION PLAN PRAGMA PRECEDING PRIMARY QUERY RAISE RANGE RECURSIVE REFERENCES REGEXP REINDEX RELEASE RENAME REPLACE RESTRICT RETURNING RIGHT ROLLBACK ROW ROWS SAVEPOINT SELECT SET TABLE TEMP TEMPORARY THEN TIES TO ' +
    'TRANSACTION TRIGGER TRUE UNBOUNDED UNION UNIQUE UPDATE USING VACUUM VALUES VIEW VIRTUAL WHEN WHERE WINDOW WITH WITHOUT').split(' ');
  for (const word of words) {
    const name = writeName(word.toLowerCase(), 'sqlite'), db = new DatabaseSync(':memory:');
    db.exec(`create table "${word}"(id integer, "${word}" integer); insert into "${word}" values (1, 77)`);
    for (const text of [`select ${name}.${name} as x from ${name}`, `select ${name} as x from ${name} where ${name} = 77 order by ${name}`, `select q.${name} as x from main.${name} q`]) assert.equal(db.prepare(text).get()?.x, 77, text);
    db.exec(`update ${name} set ${name} = 78 where id = 1; insert into ${name}(${name}) values (1); delete from ${name}`);
    db.close();
  }
});

test('the completion of a SQLite console writes a table with such a name as it is', () => {
  const catalog = { dialect: 'sqlite', database: 'main', tables: [{ name: 'load', columns: [{ name: 'id', type: 'integer' }] }], views: [] }, text = 'select * from lo';
  assert.equal(suggestSql(text, text.length, { catalog, dialect: 'sqlite' }).items.find(item => item.label === 'load').insert, 'load');
});
