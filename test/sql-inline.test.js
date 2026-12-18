'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prepareInline } = require('../src/db/sql-inline');

const at = (sql, text, add = 0) => { const found = sql.indexOf(text); assert.ok(found >= 0, text); return found + add; };
const inline = (sql, text, add) => {
  const plan = prepareInline(sql, at(sql, text, add));
  if (!plan) return null;
  let out = sql;
  for (const change of [...plan.changes].sort((a, b) => b.start - a.start)) out = out.slice(0, change.start) + change.text + out.slice(change.end);
  return { kind: plan.kind, name: plan.name, text: out };
};

test('a table alias goes and its qualifiers name the table, from the alias or from a qualifier', () => {
  const sql = 'select t.weight, s.code\nfrom tray t\njoin shelf s on s.id = t.shelf_id\nwhere s.code <> :skip;\n';
  const want = 'select t.weight, shelf.code\nfrom tray t\njoin shelf on shelf.id = t.shelf_id\nwhere shelf.code <> :skip;\n';
  assert.deepEqual(inline(sql, 'shelf s', 6), { kind: 'alias', name: 's', text: want });
  assert.deepEqual(inline(sql, 's.code <>'), { kind: 'alias', name: 's', text: want });
  assert.equal(inline('select b.id from bin as b;', 'as b', 3).text, 'select bin.id from bin;');
  assert.equal(inline('select x.id from main.bin x;', 'bin x', 4).text, 'select main.bin.id from main.bin;');
});

test('an alias used again inside a subquery for something else keeps that meaning there', () => {
  const sql = 'select b.id from bin b where exists (select 1 from tray b where b.weight > 2) and b.id < 9;';
  assert.equal(inline(sql, 'bin b', 4).text, 'select bin.id from bin where exists (select 1 from tray b where b.weight > 2) and bin.id < 9;');
});

test('a CTE used once gives way to its subquery under the alias it had, from its name, its use or a qualifier', () => {
  const sql = 'with heavy as (select id, weight from tray where weight > 5)\nselect h.id, heavy.weight\nfrom heavy h\njoin shelf s on s.id = h.id;\n';
  const want = 'select h.id, h.weight\nfrom (select id, weight from tray where weight > 5) h\njoin shelf s on s.id = h.id;\n';
  for (const [text, add] of [['heavy as', 1], ['from heavy', 6], ['heavy.weight', 2]]) {
    assert.deepEqual(inline(sql, text, add), { kind: 'cte', name: 'heavy', text: want });
  }
  assert.equal(inline('with late as (select id from bin where id > 3)\nselect id from late;', 'late as', 1).text,
    'select id from (select id from bin where id > 3) late;');
});

test('a CTE that only picks columns of one table is merged into a query that reads nothing else', () => {
  assert.equal(inline('with names as (select code from shelf)\nselect names.code from names;', 'names as', 1).text, 'select code from shelf;');
  assert.equal(inline('WITH names AS (SELECT code FROM shelf)\nSELECT code FROM names;', 'names AS', 1).text, 'SELECT code FROM shelf;');
  const list = 'with base as (select id from bin), wide as (select id from base where id > 1)\nselect id from wide;';
  assert.equal(inline(list, 'base as', 1).text, 'with wide as (select id from bin where id > 1)\nselect id from wide;');
  assert.equal(inline(list, 'wide as', 1).text, 'with base as (select id from bin)\nselect id from (select id from base where id > 1) wide;');
});

test('nothing is inlined where DataGrip does not offer it', () => {
  const sql = 'with heavy as (select id from tray)\nselect h.id, 4 as four from heavy h join bin b on b.id = h.id where b.id = :wanted;\n';
  for (const [text, add] of [['heavy h', 6], ['h.id,', 0], ['four', 1], ['tray', 1], ['join bin', 6], [':wanted', 2], ['select h', 2]]) {
    assert.equal(prepareInline(sql, at(sql, text, add)), null, text);
  }
  assert.equal(inline('with pair as (select id from bin)\nselect x.id from pair x, pair y;', 'pair as', 1), null, 'a CTE used twice');
  assert.equal(inline('select a.id from bin a join bin c on a.id = c.id;', 'bin a', 4), null, 'the same table twice');
  assert.equal(inline('with cols(n) as (select id from bin)\nselect n from cols;', 'cols(', 1), null, 'a CTE with a column list');
  assert.equal(inline('update bin set id = 1 where id in (select id from tray t);', 'tray t', 5), null, 'not a query');
  assert.equal(prepareInline('select x.id from bin x;', 'select x.id from bin x;'.length + 5), null);
});

test('Inline… is on the Refactor menu of the editor and on Ctrl+Alt+N only where something can be inlined', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const command = pkg.contributes.commands.find(item => item.command === 'rocketbrain.sql.inline');
  assert.equal(command.title, 'Inline…');
  assert.match(command.enablement, /&& rocketbrain\.sql\.inlineAtCaret$/u);
  const menu = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  assert.ok(menu.includes('{"t":"Subquery as CTE","c":"rocketbrain.sql.extractSubqueryAsCte"},{"t":"Inline…","k":"Ctrl+Alt+N","c":"rocketbrain.sql.inline"}'));
  const keys = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'keyboard-defaults.cjs'), 'utf8');
  assert.ok(keys.includes("['ctrl+alt+n', 'rocketbrain.sql.inline', sqlStatement + ' && rocketbrain.sql.inlineAtCaret']"));
  assert.ok(keys.includes("['ctrl+alt+n', 'rocketbrain.desktop.git', versionControl + ' && ' + sqlStatement + ' && !rocketbrain.sql.inlineAtCaret', 'newBranch']"),
    'where nothing can be inlined the key opens New Branch, as in DataGrip');
});
