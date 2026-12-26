'use strict';

// A chosen part of a definition, and definitions that somebody is still writing.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layoutOf } = require('./helpers/sql-layout-cases');
const { layout } = require('../src/db/sql-layout');

/** The part between the two signs is laid out. */
function chosen(text, dialect) { const from = text.indexOf('«'), to = text.indexOf('»') - 1, own = text.replace(/[«»]/g, ''); return layoutOf(own, { dialect, from, to }); }

test('The end of a table goes to the beginning of the line, wherever its parenthesis stands', () => {
  assert.equal(chosen('create table bed (\n  id int,\n  name varchar(20)«\n)»;', 'postgresql'), 'create table bed (\n  id int,\n  name varchar(20)\n);');
  assert.equal(chosen('create table bed (id int,\n«  width int not null,\n  name varchar(20)\n)»;', 'postgresql'), 'create table bed (id int,\n                  width int not null,\n                  name  varchar(20)\n);');
});

test('A tab outside of the chosen part is as wide as the editor shows it', () => {
  assert.equal(chosen('create table bed (\n\tid int,\n«      name varchar(20)»\n);', 'mysql'), 'create table bed (\n\tid int,\n    name varchar(20)\n);');
  assert.equal(chosen('create table bed (\n\tid int,\n« name varchar(20),\n   width int»\n);', 'mysql'), 'create table bed (\n\tid int,\n    name  varchar(20),\n    width int\n);');
});

test('The changes of a table stand below the first one where that is not chosen', () => {
  assert.equal(chosen('alter table bed\n  add column width int,\n« add column height int»;', 'postgresql'), 'alter table bed\n  add column width int,\n  add column height int;');
});

test('A definition that ends in the middle is laid out without an error, and nothing of it is lost', () => {
  const texts = { postgresql: 'create type size as range (subtype = float8, subtype_diff = float8mi)', sqlserver: 'alter table dbo.bed with check add constraint bed_fk foreign key (plot_id) references dbo.plot (id)', mysql: 'alter table sale reorganize partition late into (partition p1 values less than (5), partition late values less than maxvalue)', h2: "create table bed (id int not null, -- the number\nname varchar(20) default 'x', constraint bed_pk primary key (id))" };
  const settings = [{}, { TABLE_COLLAPSE: true }, { TABLE_ALTER_ITEM_WRAP: 1, TABLE_ALTER_INSTRUCTION_WRAP: 0, CONSTRAINT_WRAP_2: true }];
  for (const [dialect, text] of Object.entries(texts)) for (const word of text.matchAll(/\w+|[^\s\w]/g)) for (const options of settings) {
    const part = text.slice(0, word.index + word[0].length), done = layout(part, { dialect, options, debug: () => {} }); assert.equal(done.text.replace(/\s+/g, ''), part.replace(/\s+/g, ''));
  }
});
