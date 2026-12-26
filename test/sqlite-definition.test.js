'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { sqliteDefinition, sqliteScript } = require('../src/db/live/sqlite-definition');
const { readDefinition } = require('../src/db/sqlite-profile-tree');

function written(setup, name) {
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(setup);
    return sqliteDefinition((sql, ...values) => database.prepare(sql).all(...values), name);
  } finally { database.close(); }
}
const heading = '-- auto-generated definition\n';

test('names stand in one width, types only before defaults, and not null in one column', () => {
  const { text, at, kind } = written(`create table Parcel(id integer not null, title varchar(255) not null, open bool default 1 not null, made timestamp default current_timestamp not null,
    note text default 'it''s', code text not null collate nocase unique, weight decimal(10,2) default (1+2) check (weight>0), shift int constraint given not null, "odd name" text, "select" int default -1.5,
    unique(title, open), constraint whole check (shift in (1,2) and not (id<0)))`, 'parcel');
  assert.equal(text, `${heading}create table Parcel
(
    id         integer                                  not null,
    title      varchar(255)                             not null,
    open       bool           default 1                 not null,
    made       timestamp      default current_timestamp not null,
    note       text           default 'it''s',
    code       text collate NOCASE                      not null
        unique,
    weight     decimal(10, 2) default (1 + 2),
    shift      int                                      not null,
    "odd name" text,
    "select"   int            default -1.5,
    unique (title, open),
    check (weight > 0),
    constraint whole
        check (shift in (1, 2) and not (id < 0))
);

`);
  assert.equal(text.slice(at, at + 6), 'Parcel');
  assert.equal(kind, 'table');
});

test('keys of one column stand below it, keys of several in the list of the table', () => {
  const setup = `create table shelf(id integer primary key, code text unique);
    create table box(id integer not null, part integer not null, shelf_id integer references shelf(id) on delete cascade,
      shelf_code text constraint by_code references shelf(code) on delete set null on update cascade deferrable initially deferred, constraint box_pk primary key (id, part desc));
    create table log(n integer primary key autoincrement, box_id int, box_part int, twice int generated always as (n*2) stored, half int as (n/2),
      constraint log_box foreign key (box_id, box_part) references box (id, part) on update cascade);`;
  assert.equal(written(setup, 'box').text, `${heading}create table box
(
    id         integer not null,
    part       integer not null,
    shelf_id   integer
        references shelf
            on delete cascade,
    shelf_code text
        constraint by_code
            references shelf (code)
            on update cascade on delete set null
            deferrable initially deferred,
    constraint box_pk
        primary key (id, part desc)
);

`);
  assert.equal(written(setup, 'log').text, `${heading}create table log
(
    n        integer
        primary key autoincrement,
    box_id   int,
    box_part int,
    twice    int generated always as (n * 2) stored,
    half     int generated always as (n / 2) virtual,
    constraint log_box
        foreign key (box_id, box_part) references box
            on update cascade
);

`);
});

test('indexes follow by name, and the options of a table have a line of their own', () => {
  const setup = `create table pair(a text, b text collate nocase, c any, primary key (a, b)) without rowid, strict`;
  const { text } = written(`${setup};
    create index pair_z on pair(b);
    create unique index "pair a" on pair(lower(a) , b collate rtrim desc) where c is not null and a <> 'x -- y';`, 'pair');
  assert.equal(text, `${heading}create table pair
(
    a text                not null,
    b text collate NOCASE not null,
    c any,
    primary key (a, b)
)
    without rowid, strict;

create unique index "pair a"
    on pair (lower(a) asc, b collate RTRIM desc)
    where c is not null and a <> 'x -- y';

create index pair_z
    on pair (b);

`);
});

test('virtual tables list their arguments, views keep their own text, and sqlite_master is a table', () => {
  const setup = `create virtual table note using fts5(title, body, tokenize = 'porter ascii');
    create view latest(one) as
  -- the newest first
  select title from note;`;
  assert.equal(written(setup, 'note').text, `${heading}create virtual table note using fts5\n(\n    title,\n    body,\n    tokenize = 'porter ascii'\n);\n\n`);
  const view = written(setup, 'latest');
  assert.equal(view.text, 'CREATE VIEW latest(one) as\n  -- the newest first\n  select title from note;\n\n');
  assert.deepEqual([view.kind, view.text.slice(view.at, view.at + 6)], ['view', 'latest']);
  assert.match(written(setup, 'sqlite_master').text, /^-- auto-generated definition\ncreate table sqlite_master\n\(\n {4}type {5}TEXT,\n/u);
  assert.throws(() => written(setup, 'nothing'), /no table or view nothing/u);
});

test('what is written makes the same table again', () => {
  const setup = `create table "t 1"(a integer primary key desc, [b c] double precision default 1e-3, d text default "x", e blob default x'ab01', f int check(f between 1 and 2 or f is null), g text default (lower('A' || 'b')));
    create index "i 1" on "t 1"("b c", d desc)`;
  const { text } = written(setup, 't 1');
  const again = written(text, 't 1');
  assert.equal(again.text, text);
  assert.match(text, /"b c" double precision default 1e-3/u);
  assert.match(text, /e {5}blob {13}default x'ab01'/u);
  assert.match(text, /check \(f between 1 and 2 or f is null\)/u);
});

test('a folder of names that begin alike stands for what is in it, tables and views, and not for its whole schema', () => {
  const database = new DatabaseSync(':memory:'); try {
    database.exec('create table log_a(n int); create table log_b(n int); create table orders(n int); create view log_view as select * from log_a; create view totals as select * from orders');
    const all = (sql, ...values) => database.prepare(sql).all(...values), made = (names, more) => [...sqliteScript(all, { kind: 'schema', names }, more).matchAll(/^create (?:table|view) (?:main\.)?(\w+)/gimu)].map(([, name]) => name).sort();
    for (const more of [{}, { original: true }, { generator: {} }]) { assert.deepEqual(made(['log_a', 'log_view'], more), ['log_a', 'log_view'], JSON.stringify(more)); assert.equal(made(undefined, more).length, 5); }
  } finally { database.close(); }
});

test('the definition is read from the file in a process of its own', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-definition-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'own.sqlite'), database = new DatabaseSync(file);
  database.exec('create table crate(id integer primary key, label text)'); database.close();
  assert.equal((await readDefinition(file, 'crate')).text, `${heading}create table crate\n(\n    id    integer\n        primary key,\n    label text\n);\n\n`);
  await assert.rejects(readDefinition(file, 'absent'), /no table or view absent/u);
});
