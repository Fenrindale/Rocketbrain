'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseScript } = require('../src/db/syntax');

const read = (text, dialect) => parseScript(text, { dialect }).statements;

test('ALTER EVENT with a new body is one statement', () => {
  const text = 'alter event rain on schedule every 2 hour do begin delete from log where id = 1; set @a = 2; end; select 1', statements = read(text, 'mysql');
  assert.deepEqual(statements.map(({ start, end }) => text.slice(start, end)), [text.slice(0, text.indexOf('; select 1')), 'select 1']); assert.equal(statements[0].tree.kind, 'create-routine'); assert.equal(statements[0].tree.body.body.length, 2);
  // Without one it is still no routine.
  assert.equal(read('alter event rain disable', 'mysql').length, 1);
});

test('a trigger of H2 may have a queue, and its class as a text', () => {
  for (const [text, call] of [["create trigger dry before insert on plant for each row queue 10 nowait call 'org.garden.Dry'", true], ["create trigger dry before insert on plant nowait call 'org.garden.Dry'", true], ['create trigger dry before insert on plant for each row as $$ x $$', false]]) {
    const [{ tree }, ...more] = read(`${text}; select 1`, 'h2'); assert.equal(tree?.kind, 'create-trigger', text); assert.equal(more.length, 1); assert.equal(tree.call !== undefined, call); assert.equal(tree.source !== undefined, !call);
  }
});

test('a long chain of ELSE IF is read, and a longer one than anybody writes gives no fault', () => {
  const chain = count => `if @a = 0 print 'x' ${"else if @a = 1 print 'y' ".repeat(count)}`; const [{ tree }] = read(chain(900), 'sqlserver'); let depth = 0; for (let item = tree; item?.kind === 'if'; [item] = item.otherwise ?? []) depth++; assert.equal(depth, 901);
  for (const text of [chain(20000), `${'if @a = 1 '.repeat(20000)}print 1`, `create procedure p as ${'while @a = 1 '.repeat(20000)}print 1`]) assert.doesNotThrow(() => read(text, 'sqlserver'));
});

test('a package of MariaDB may have routines in the syntax of MariaDB, and no AS', () => {
  const kinds = text => { const [{ tree }, ...more] = read(`${text}; select 1`, 'mariadb'); assert.equal(tree?.kind, 'package', text); assert.equal(more.length, 1); return [...tree.declarations.map(node => node.kind), ...tree.body?.body.map(node => node.kind) ?? []]; };
  assert.deepEqual(kinds("create package garden comment 'x' sql security invoker procedure water(p_id int); function height_of(p_id int) returns int; end"), ['create-routine', 'create-routine']);
  assert.deepEqual(kinds('create package body garden as declare n int default 1; procedure water(p_id int) begin set n = p_id; end; set n = 2; end'), ['variable-definition', 'create-routine', 'set']);
  assert.deepEqual(kinds('create package body garden as n int := 1; procedure water is begin n := 2; end; begin set n = 3; end'), ['variable-definition', 'create-routine', 'set']);
});

test('a text of PostgreSQL without a language is read as PL/pgSQL where it begins like a block', () => {
  const bodyOf = text => { const [{ tree }, ...more] = read(`create function crop() returns int as $$ ${text} $$; select 1`, 'postgresql'); assert.equal(tree?.kind, 'create-routine', text); assert.equal(more.length, 1); return tree.body; };
  for (const text of ['begin return 1; end', 'declare a int; begin return a; end;', '<<one>> begin return 1; end']) { const body = bodyOf(text); assert.equal(body?.kind, 'block', text); assert.ok(!body.isBare, text); }
  assert.equal(bodyOf('select 1').isBare, true);
});

test('is(a, 1) is a call in PostgreSQL, and a is null no call', () => {
  const [{ tree }] = read("select is(a, 1), b is null from t where is(b, 'x')", 'postgresql'); const [first, second] = tree.body.items; assert.equal(first.expression.kind, 'call'); assert.equal(first.expression.items.length, 2); assert.notEqual(second.expression.kind, 'call'); assert.equal(second.alias, undefined);
});
