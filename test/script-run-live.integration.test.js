'use strict';

// A script shaped like a dump on a throwaway server: triggers behind another delimiter, code in comments, a statement of over a megabyte.

const assert = require('node:assert/strict');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { runScripts } = require('../src/db/script-run');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
test('a dump runs on the server from the first statement to the last', { skip: !configPath, timeout: 60000 }, async t => {
  const config = JSON.parse(require('node:fs').readFileSync(configPath, 'utf8')); assert.equal(config.host, '127.0.0.1'); assert.equal(config.database, 'rocketbrain_fixture');
  const service = new MysqlService(config), lines = [], write = (text, category = 'stdout') => { lines.push((category === 'stdout' ? '' : 'error: ') + text.slice(26).trimEnd()); };
  const run = (text, more) => { lines.length = 0; return runScripts(service, [{ name: 'dump.sql', text: () => text }], { dialect: 'mariadb', schema: 'rocketbrain_fixture', write, ...more }); };
  const rows = async sql => { const id = 'script-check'; await service.openSession(id, { readOnly: true }); try { return (await service.query(sql, { ...service.consoleQueryLimits, sessionId: id })).rows.map(row => row.map(String)); } finally { await service.closeSession(id); } };
  t.after(async () => { await run('drop table if exists qs_box; drop procedure if exists qs_add;'); await service.dispose(); });
  const wide = Array.from({ length: 12000 }, (_none, at) => `(${at + 10}, '${'x'.repeat(90)}')`).join(',');
  assert.equal(await run(`/*!40101 SET @old = @@sql_mode */;
/*!40101 SET sql_mode = 'NO_AUTO_VALUE_ON_ZERO' */;
DROP TABLE IF EXISTS \`qs_box\`;
CREATE TABLE \`qs_box\` (id int primary key, label varchar(200), n int default 0);
LOCK TABLES \`qs_box\` WRITE;
/*!40000 ALTER TABLE \`qs_box\` DISABLE KEYS */;
INSERT INTO \`qs_box\` (id, label) VALUES (1, 'it\\'s; one'), (2, 'a -- b');
INSERT INTO \`qs_box\` (id, label) VALUES ${wide};
/*!40000 ALTER TABLE \`qs_box\` ENABLE KEYS */;
UNLOCK TABLES;
DELIMITER ;;
/*!50003 CREATE TRIGGER qs_seen BEFORE INSERT ON \`qs_box\` FOR EACH ROW BEGIN SET NEW.n = 1; SET NEW.label = concat(NEW.label, '!'); END */;;
DROP PROCEDURE IF EXISTS qs_add;;
CREATE PROCEDURE qs_add(in wanted int) BEGIN INSERT INTO qs_box (id, label) VALUES (wanted, 'made'); SELECT count(*) FROM qs_box; END ;;
DELIMITER ;
CALL qs_add(3);
/*!40101 SET sql_mode = @old */;
`), 0, lines.slice(-3).join('\n'));
  assert.deepEqual(await rows('select id, label, n from qs_box where id < 10 order by id'), [['1', "it's; one", '0'], ['2', 'a -- b', '0'], ['3', 'made!', '1']]); assert.deepEqual(await rows('select count(*) from qs_box'), [['12003']]);
  assert.ok(lines.includes('CREATE PROCEDURE qs_add(in wanted int) BEGIN INSERT INTO qs_box (id, label) VALUES (wanted, \'made\'); SELECT count(*) FROM qs_box; END')); assert.match(lines.at(-1), /^15 statements ran in \d+ ms$/u);
  assert.equal(await run('update qs_box set n = 5 where id = 1; insert into qs_box (id) values (1); update qs_box set n = 6 where id = 1;'), 1);
  assert.match(lines.at(-2), /^error: .*Duplicate entry '1'/u); assert.deepEqual(await rows('select n from qs_box where id = 1'), [['5']]);
  const stop = new AbortController(), began = Date.now(); setTimeout(() => stop.abort(), 700);
  assert.equal(await run('select sleep(20); update qs_box set n = 7 where id = 1;', { signal: stop.signal }), 1); assert.ok(Date.now() - began < 10000); assert.equal(lines.at(-2), 'error: The script was stopped.'); assert.deepEqual(await rows('select n from qs_box where id = 1'), [['5']]);
});
