'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { layout } = require('../src/db/sql-layout');
const { DEFAULTS, ROWS } = require('../src/db/sql-layout/options');
const { parseScript } = require('../src/db/syntax');
const { createSqlFormatter, skippedMessage } = require('../src/db/sql-code-style');

// What a layout must never do: part or join what the server or its client reads as one, run without an end, or write a name anew.
const of = (dialect, text, options, more) => layout(text, { dialect, options, ...more }).text;
const isKept = (dialect, text) => assert.equal(of(dialect, text), text);

test('a name of MySQL may begin with a digit', () => {
  for (const dialect of ['mysql', 'mariadb', 'generic']) { isKept(dialect, 'select 1a, 2b.3c, db.4d\nfrom 1t;'); isKept(dialect, 'select 1e3, 0x1f, 1.5, 7\nfrom t;'); }
  assert.equal(of('mysql', 'delimiter $$\nselect  1$$\ndelimiter ;'), 'delimiter $$\nselect 1$$\ndelimiter ;');
  assert.equal(of('postgresql', 'select 1a from t'), 'select 1 a\nfrom t');
});
test('the commands of psql, of mysql and of sqlcmd stay as they are written and behind which statement they stand', () => {
  assert.equal(of('postgresql', 'select 1 \\gset  p_\nselect 2 \\g  out.txt'), 'select 1\n\\gset  p_\nselect 2\n\\g  out.txt'); isKept('postgresql', '\\copy t from  \'a.csv\'  csv\nselect 1;');
  isKept('mysql', 'select 1 \\G\nselect 2;'); isKept('mysql', 'system ls  -l  *.sql\nselect 1;');
  for (const keeps of [1, 0]) assert.equal(of('sqlserver', ':r  one.sql\nprint 1\n:setvar  a  "b  c"\nprint 2', { KEEP_LINE_BREAKS: keeps }), ':r  one.sql\nprint 1\n:setvar  a  "b  c"\nprint 2');
});
test('comments of H2 and Derby are read as those servers read them', () => {
  isKept('h2', 'select 1 // one  comma  , here\nfrom t;'); isKept('h2', 'select /* a /* b */  c */ 1;'); isKept('derby', 'select /* a /* b */  c */ 1\nfrom t;'); isKept('h2', 'select `a  b`\nfrom t;');
  assert.equal(of('hsqldb', 'select a//b from t'), 'select a // b\nfrom t');
});
test('signs that may be one operator are neither parted nor joined', () => {
  assert.equal(of('postgresql', 'select a*<>b,a*=b,a?-b,a?-|b,a?#b from t'), 'select a *<> b, a *= b, a ?- b, a ?-| b, a ?# b\nfrom t');
  assert.equal(of('postgresql', 'select a from t where b=? and c like ?||\'%\''), 'select a\nfrom t\nwhere b=?\n  and c like ?||\'%\''); assert.equal(of('postgresql', 'select a from t where b = ?-1'), 'select a\nfrom t\nwhere b = ?-1');
  for (const sign of ['*=', '=*', '//']) assert.ok(of('sqlserver', `select a from t, u where t.a${sign}u.b`).includes(sign), sign);
  isKept('sqlserver', 'select %%lockres%%\nfrom t;'); isKept('sqlserver', 'select %%physloc%%, a\nfrom t;');
});
test('the text between dollar signs and the source of Java stay as they are', () => {
  isKept('sqlite', 'select $$a  b$$;'); isKept('generic', 'select $x$ a  \'  b $x$, `a  b`, #t;');
  isKept('oracle', 'create or replace and compile java source named "A" as\npublic class A {\n  static  int  b()  { return 1; } // it\'s  one\n}\n/');
});
test('no statement makes the reader run without an end', () => {
  for (const text of ['move a', 'move', 'move next from a into b']) assert.doesNotThrow(() => parseScript(text, { dialect: 'sqlserver' }), text);
  for (const text of ['delete from t fetch 1', 'delete from t fetch first 1 rows only', 'delete from t where a = 1 limit 1']) assert.doesNotThrow(() => parseScript(text, { dialect: 'h2' }), text);
});
test('a chosen part gets its words in one piece, and no word behind it is written anew', () => {
  const wordsOf = text => parseScript(text, { dialect: 'mysql' }).tokens.map(token => text.slice(token.start, token.end)), plain = text => wordsOf(text).filter(word => word !== 'as').join(' ');
  for (const [text, choice] of [['select  a  b,  c d from t', 1], ['select  a as b,  c as d from t', 2]]) for (let from = 0; from < text.length; from++) for (let to = from + 1; to <= text.length; to++) assert.equal(plain(of('mysql', text, { SELECT_USE_AS_WORD: choice }, { from, to })), plain(text), `${from} to ${to}`);
  const text = 'select abc,  def, ghi from t'; for (let from = 0; from < text.length; from++) for (let to = from + 1; to < text.length; to++) {
    const before = wordsOf(text), after = wordsOf(of('mysql', text, { IDENTIFIER_CASE: 2 }, { from, to })), tokens = parseScript(text, { dialect: 'mysql' }).tokens; tokens.forEach((token, at) => { if (token.end <= from || token.start >= to) assert.equal(after[at], before[at], `${from} to ${to}`); });
  }
});
test('a slash that stands beside a semicolon does not become the line that runs the statement once more', () => {
  assert.equal(of('oracle', 'begin null; end;/'), 'begin\n    null;\nend;/'); assert.equal(of('oracle', 'create procedure p is begin null; end;/'), 'create procedure p is\nbegin\n    null;\nend;/'); assert.equal(of('oracle', 'select  1 from dual; /'), 'select 1\nfrom dual; /'); isKept('oracle', 'begin\n    null;\nend;\n/');
  assert.equal(of('mysql', 'select 1; delimiter //'), 'select 1; delimiter //');
});
test('no name gets more letters by its capitals', () => {
  assert.equal(of('mysql', 'select größe, straße from `weiß`', { IDENTIFIER_CASE: 2, QUOTED_IDENTIFIER_CASE: 2 }), 'select GRÖßE, STRAßE\nfrom `WEIß`'); assert.equal(of('mysql', 'select Größe from t', { IDENTIFIER_CASE: 5 }), 'select Größe\nfrom T');
});
test('names that are also keywords keep their letters in the statements that are only passed over', () => {
  const upper = { KEYWORD_CASE: 2 }, cases = {
    mysql: ['lock tables Status read, Data as User write', 'LOCK TABLES Status READ, Data AS User WRITE', 'show create table Status', 'SHOW CREATE TABLE Status', 'show columns from Type in Data', 'SHOW COLUMNS FROM Type IN Data', 'show table status from Data like \'a\'', 'SHOW TABLE STATUS FROM Data LIKE \'a\'',
      'analyze local table Status, Level', 'ANALYZE LOCAL TABLE Status, Level', 'grant select (Value), insert on Status to User', 'GRANT SELECT (Value), INSERT ON Status TO User', 'grant Admin to User', 'GRANT Admin TO User', 'create database if not exists Data character set utf8', 'CREATE DATABASE IF NOT EXISTS Data CHARACTER SET utf8',
      'rename user User to Owner', 'RENAME USER User TO Owner', 'prepare Work from \'select 1\'', 'PREPARE Work FROM \'select 1\'', 'execute Work using @a', 'EXECUTE Work USING @a', 'release savepoint Level', 'RELEASE SAVEPOINT Level', 'set role Admin', 'SET ROLE Admin', 'set role none', 'SET ROLE NONE', 'describe Comment', 'DESCRIBE Comment',
      'handler Status read Position = (1)', 'HANDLER Status READ Position = (1)', 'handler Status read first', 'HANDLER Status READ FIRST', 'load data infile \'a\' into table Status (Type, a) set Level = 1', 'LOAD DATA INFILE \'a\' INTO TABLE Status (Type, a) SET Level = 1'],
    postgresql: ['comment on table Status is \'a\'', 'COMMENT ON TABLE Status IS \'a\'', 'grant select on all tables in schema Data to public', 'GRANT SELECT ON ALL TABLES IN SCHEMA Data TO PUBLIC', 'create schema Data authorization Owner', 'CREATE SCHEMA Data AUTHORIZATION Owner', 'vacuum full Status', 'VACUUM FULL Status', 'copy Status from \'a\'', 'COPY Status FROM \'a\''],
    oracle: ['create sequence Level', 'CREATE SEQUENCE Level', 'create public synonym Status for Data.b', 'CREATE PUBLIC SYNONYM Status FOR Data.b', 'grant create session to User', 'GRANT CREATE SESSION TO User'], sqlserver: ['update statistics Status', 'UPDATE STATISTICS Status', 'create role Admin', 'CREATE ROLE Admin', 'enable trigger Work on Status', 'ENABLE TRIGGER Work ON Status']
  };
  for (const [dialect, texts] of Object.entries(cases)) for (let at = 0; at < texts.length; at += 2) assert.equal(of(dialect, texts[at], upper), texts[at + 1], dialect);
});
const vscode = { window: { visibleTextEditors: [] }, workspace: { getConfiguration: () => ({ get: (_key, usual) => usual }) } };
const lay = (text, dialect) => createSqlFormatter(vscode, { dialectOf: () => dialect }).lay({ languageId: 'sql', getText: () => text }, text, { tabSize: 4, insertSpaces: true });
test('without a dialect one unreadable statement does not make generic SQL of the others', () => {
  const broken = '\nselct  b;';
  for (const [text, laid] of [
    ['# rows  of t where a is  null\nselect  `a b`,`from` from t;', '# rows  of t where a is  null\nselect `a b`, `from`\nfrom t;'],
    ['delimiter //\ncreate procedure p() begin select 1; end//\ndelimiter ;', 'delimiter //\ncreate procedure p()\nbegin\n    select 1;\nend//\ndelimiter ;'],
    ['create function f() returns int as $$\nbegin return 1; end $$ language plpgsql;', 'create function f() returns int as\n$$\nbegin\n    return 1;\nend\n$$ language plpgsql;'],
    ['select [a  b],[from] from [order];\ngo', 'select [a  b], [from]\nfrom [order];\ngo'],
    ['begin\nupdate t set a = 1 where b = 2; end;\n/', 'begin\n    update t set a = 1 where b = 2;\nend;\n/']
  ]) for (const tail of ['', broken]) { const done = lay(text + tail); assert.ok(done.text.startsWith(laid), done.text); assert.ok(done.text.replace(/\s/g, '') === (text + tail).replace(/\s/g, '')); }
});
test('without a dialect, or with one that is read as generic SQL, nothing is parted that another server reads as one', () => {
  for (const dialect of [undefined, 'generic', 'hive', 'bigquery', 'snowflake']) for (const kept of ['select a, # the  name , from u\n b from t', 'insert into t values (\'it\\\'s  a,b\')', 'select a from t where b = `x  y,z`', 'select a // the  name , from u\n from t', 'select $$ it\'s  a,b $$'])
    for (const tail of [';', ';\nselct  b;']) { const { text } = lay(kept + tail, dialect), part = /#.*|\/\/.*|'.*'|`.*`|\$\$.*\$\$/u.exec(kept)[0]; assert.ok(text.includes(part), `${dialect}: ${text}`); }
  const { skipped } = layout('select a # b  ,c\nfrom  t;\nselect  1;', { dialect: 'generic', doubts: ['mysql'] }); assert.deepEqual(skipped.map(({ reason }) => reason), ['doubt']);
  assert.equal(skippedMessage('select a # b', skipped), 'The statement in line 1 means something else in another dialect, so it stays as it is. Choose the dialect of the file in SQL Dialects.');
  // A body between two $$ is laid out where PostgreSQL reads it, and a dialect that does not read the text has no say.
  assert.equal(layout('do $$ begin perform f(1); end $$;', { dialect: 'postgresql', doubts: ['generic', 'mysql', 'h2'] }).text, 'do\n$$\n    begin\n        perform f(1);\n    end\n$$;');
});
test('what the style asks for is no doubt where nobody has said the dialect', () => {
  const others = ['generic', 'mysql', 'postgresql', 'oracle', 'sqlserver', 'sqlite', 'h2'], texts = ['select a, b as c, count(*) from big t left join crate on crate.id = t.id where a = 1 and b in (1, 2) order by a desc;', 'create table orders (id int not null primary key, name varchar(10) default \'a\');\ninsert into t (a, b) values (1, \'x\');\nupdate t set a = 1, b = 2 where c = 3;', 'select a, -- first\n b, /* second */\n c from t;'];
  for (const [, field, , list] of ROWS) for (const value of list?.map(([, own]) => own) ?? (typeof DEFAULTS[field] === 'boolean' ? [true, false] : [0, 2, 40])) for (const text of texts) {
    // A name in double quotes is a text to MySQL: that alone waits for the dialect.
    const { skipped } = layout(text, { dialect: 'generic', doubts: others, options: { [field]: value } }); assert.equal(skipped.length > 0, field === 'QUOTE_IDENTIFIER' && value === 2, `${field} ${value}: ${text}`);
  }
  assert.equal(layout('select a # b  ,c\nfrom  t;\nselect  1;', { dialect: 'generic', doubts: ['mysql'], options: { KEYWORD_CASE: 2, IDENTIFIER_CASE: 2 } }).text, 'select a # b  ,c\nfrom  t;\nSELECT 1;', 'a remark of MySQL keeps its letters');
  assert.equal(layout('select "Of  a", b from t;', { dialect: 'generic', doubts: ['mysql'], options: { KEYWORD_CASE: 2, IDENTIFIER_CASE: 2 } }).text, 'SELECT "Of  a", B\nFROM T;');
});
test('a dump of the greatest size that is laid out needs no more memory than there is', () => {
  const program = `const { layout } = require(${JSON.stringify(path.join(__dirname, '../src/db/sql-layout'))}); let rows = ''; for (let at = 0; at < 1000; at++) rows += \`(\${at},'some text \${at}',\${at}.5,null),\`; const text = \`insert into t values \${rows}(1,'a',2,null);\\n\`.repeat(128); process.stdout.write(\`\${text.length > 3.9 * 1024 * 1024} \${layout(text, { dialect: 'mysql' }).skipped.length}\`);`;
  assert.equal(execFileSync(process.execPath, ['--max-old-space-size=800', '-e', program], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }), 'true 0');
  const long = 'select  1;\n'.repeat(400_000), done = lay(long, 'mysql'); assert.equal(done.text, long); assert.deepEqual(done.skipped.map(({ reason }) => reason), ['long']);
});
test('long texts take time that grows with their length only', () => {
  const took = work => { const from = performance.now(); work(); return performance.now() - from; };
  for (const [dialect, text] of [['mysql', 'insert into t (a) values (1); '], ['oracle', 'select 1 from dual; '], ['mysql', 'selct a from t;\n']]) { const time = count => Math.min(...[1, 2].map(() => took(() => layout(text.repeat(count), { dialect })))); time(500); assert.ok(time(40_000) < 18 * Math.max(time(5000), 20), text); }
});
