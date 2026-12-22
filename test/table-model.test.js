'use strict';

// The statements of the Create and Modify window. The cases named "recorded" are those of DataGrip 2026.3 in _local/qa-0314.

const assert = require('node:assert/strict');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { mysqlModel, mysqlChanges } = require('../src/db/mysql-table-model');
const { sqliteModel, sqliteChanges } = require('../src/db/sqlite-table-model');
const { mysqlName } = require('../src/db/mysql-ddl');

const facts = { engine: 'InnoDB', collation: 'utf8mb4_uca1400_ai_ci', collations: { utf8mb4: 'utf8mb4_uca1400_ai_ci' } };
const options = { facts, label: name => mysqlName(name, 'mariadb'), prefix: '' };
const ITEM = `CREATE TABLE \`qa_item\` (
  \`id\` int(11) NOT NULL,
  \`box_id\` int(11) DEFAULT NULL,
  \`other_id\` int(11) DEFAULT NULL,
  \`note\` varchar(20) DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`box_id\` (\`box_id\`),
  KEY \`other_id\` (\`other_id\`),
  CONSTRAINT \`qa_item_ibfk_1\` FOREIGN KEY (\`box_id\`) REFERENCES \`qa_box\` (\`id\`),
  CONSTRAINT \`qa_item_ibfk_2\` FOREIGN KEY (\`other_id\`) REFERENCES \`qa_box\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci`;
const column = (id, name, type, more = {}) => ({ id, name, comment: '', type, notNull: false, counted: false, kind: 'NORMAL', expression: '', hidden: false, onUpdate: '', collation: '', ...more });
/** What changes when `change` is done to the model of a table. */
function changed(sql, change, triggers = []) {
  const before = mysqlModel(sql, triggers, { facts, dialect: 'mariadb' }), after = structuredClone(before);
  const part = (kind, name) => after[kind].find(item => item.name === name);
  change(after, part);
  return mysqlChanges(before, after, options);
}
const one = change => changed(ITEM, change).join('\n\n');

test('a column of MySQL changes with the recorded statement', () => {
  assert.equal(one(() => {}), '');
  assert.equal(one((_all, part) => { part('columns', 'note').name = 'note2'; }), 'alter table qa_item\n    change note note2 varchar(20) null;');
  assert.equal(one((_all, part) => { part('columns', 'note').type = 'varchar(40)'; }), 'alter table qa_item\n    modify note varchar(40) null;');
  assert.equal(one((_all, part) => { part('columns', 'note').expression = "'x'"; }), "alter table qa_item\n    alter column note set default 'x';");
  assert.equal(one((_all, part) => { Object.assign(part('columns', 'note'), { expression: "'q'", type: 'varchar(33)' }); }), "alter table qa_item\n    modify note varchar(33) default 'q' null;");
  assert.equal(one((_all, part) => { part('columns', 'note').comment = "it's"; }), "alter table qa_item\n    modify note varchar(20) null comment 'it''s';");
  assert.equal(one((_all, part) => { part('columns', 'id').name = 'ident'; }), 'alter table qa_item\n    change id ident int not null;', 'the key goes with its column');
  assert.equal(one(all => { all.columns.push(column('n1', 'extra', 'int', { expression: '5', notNull: true })); }), 'alter table qa_item\n    add extra int default 5 not null;');
  assert.equal(one(all => { all.columns.splice(3, 1); }), 'alter table qa_item\n    drop column note;');
  // A default that is worked out is not a literal, which is all that "set default" takes everywhere.
  assert.equal(one((_all, part) => { part('columns', 'note').expression = "concat('a', 'b')"; }), "alter table qa_item\n    modify note varchar(20) default concat('a', 'b') null;");
});

test('the statements of one MySQL window come in the recorded order', () => {
  const text = one((all, part) => {
    all.table.name = 'qa_item9'; all.table.comment = 'table word';
    Object.assign(part('columns', 'note'), { name: 'note3', notNull: true, comment: 'a word' }); part('columns', 'box_id').expression = '3';
    all.foreignKeys.splice(1, 1); all.indexes.splice(1, 1); all.columns.splice(2, 1);
    all.columns.push(column('n1', 'first_one', 'int'), column('n2', 'second_one', 'int'));
    all.keys.push({ id: 'n3', name: 'qa_item9_pk', primary: false, columns: [{ column: 'n2', order: '' }] });
  });
  assert.equal(text, `alter table qa_item
    drop foreign key qa_item_ibfk_2;

alter table qa_item
    alter column box_id set default 3;

alter table qa_item
    drop column other_id;

alter table qa_item
    change note note3 varchar(20) not null comment 'a word';

rename table qa_item to qa_item9;

alter table qa_item9
    comment 'table word';

alter table qa_item9
    add first_one int null;

alter table qa_item9
    add second_one int null;

alter table qa_item9
    add constraint qa_item9_pk
        unique (second_one);`);
});

test('keys, indexes and checks of MySQL are dropped and added again', () => {
  assert.equal(one(all => { all.keys[0].columns.push({ column: 'c3', order: '' }); }), 'alter table qa_item\n    drop primary key;\n\nalter table qa_item\n    add primary key (id, note);');
  assert.equal(one((_all, part) => { Object.assign(part('indexes', 'box_id'), { name: 'box_index', unique: true, comment: 'hello' }); }),
    "drop index box_id on qa_item;\n\ncreate unique index box_index\n    on qa_item (box_id)\n    comment 'hello';");
  assert.equal(one((_all, part) => { part('foreignKeys', 'qa_item_ibfk_1').onDelete = 'cascade'; }),
    'alter table qa_item\n    drop foreign key qa_item_ibfk_1;\n\nalter table qa_item\n    add constraint qa_item_ibfk_1\n        foreign key (box_id) references qa_box (id)\n            on delete cascade;');
  assert.equal(one(all => { all.checks.push({ id: 'n1', name: 'positive', predicate: 'box_id > 0' }); }), 'alter table qa_item\n    add constraint positive\n        check (box_id > 0);');
  // A counter needs its key first.
  assert.equal(one(all => { all.columns.push(column('n1', 'number', 'int', { counted: true })); all.keys.push({ id: 'n2', name: 'again', primary: false, columns: [{ column: 'n1', order: '' }] }); }),
    'alter table qa_item\n    add number int not null;\n\nalter table qa_item\n    add constraint again\n        unique (number);\n\nalter table qa_item\n    modify number int auto_increment;');
  assert.equal(one((_all, part) => { part('columns', 'other_id').counted = true; }), 'alter table qa_item\n    modify other_id int auto_increment;');
});

test('a new MySQL table has its keys, indexes and triggers', () => {
  const model = { family: 'mysql', dialect: 'mariadb', table: { name: 'shop', comment: 'all', engine: '', collation: '', options: '', partition: [] },
    columns: [column('n1', 'id', 'int', { counted: true }), column('n2', 'name', 'varchar(20)'), column('n3', 'box_id', 'int')],
    keys: [{ id: 'n4', name: 'shop_pk', primary: true, columns: [{ column: 'n1', order: '' }] }], foreignKeys: [{ id: 'n5', name: 'shop_qa_box_id_fk', table: 'qa_box', columns: [{ column: 'n3', target: 'id' }], onDelete: 'no action', onUpdate: 'no action' }],
    indexes: [{ id: 'n6', name: 'shop_name_index', comment: '', unique: false, type: 'btree', columns: [{ column: 'n2', order: '' }] }], checks: [],
    triggers: [{ id: 'n7', name: 'seen', definer: '', events: 'INSERT', turn: 'AFTER', source: 'begin\nend' }] };
  assert.equal(mysqlChanges(undefined, model, options).join('\n\n'), `create table shop
(
    id     int auto_increment
        primary key,
    name   varchar(20) null,
    box_id int         null,
    constraint shop_qa_box_id_fk
        foreign key (box_id) references qa_box (id)
)
    comment 'all';

create index shop_name_index
    on shop (name);

create trigger seen
    after INSERT
    on shop
    for each row
begin
end;`.replace('INSERT', 'insert'));
});

test('what MySQL says of a table is kept when one thing changes', () => {
  const sql = `CREATE TABLE \`t\` (
  \`id\` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  \`name\` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT 'a''b' COMMENT 'c\\\\d',
  \`sum\` int(11) GENERATED ALWAYS AS (\`id\` + 1) STORED,
  \`at\` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT 'when',
  \`part\` int(11) DEFAULT NULL CHECK (\`part\` > 0),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`named\` (\`name\`(5),\`part\` DESC),
  FULLTEXT KEY \`words\` (\`name\`),
  CONSTRAINT \`small\` CHECK (\`part\` < 9)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci ROW_FORMAT=DYNAMIC COMMENT='it''s'`;
  const trigger = 'CREATE DEFINER=`qa`@`%` TRIGGER seen AFTER INSERT ON `t` FOR EACH ROW set @a = 1';
  const model = mysqlModel(sql, [trigger], { facts, dialect: 'mariadb' });
  assert.deepEqual(model.columns.map(item => [item.name, item.type, item.kind, item.expression, item.comment, item.collation]), [['id', 'bigint unsigned', 'NORMAL', '', '', ''],
    ['name', 'varchar(10)', 'NORMAL', "'a''b'", 'c\\d', 'latin1_swedish_ci'], ['sum', 'int', 'STORED', '`id` + 1', '', ''], ['at', 'timestamp(3)', 'NORMAL', 'current_timestamp(3)', 'when', ''], ['part', 'int', 'NORMAL', '', '', '']]);
  assert.equal(model.table.comment, "it's"); assert.equal(model.table.options, 'row_format=DYNAMIC');
  assert.deepEqual(model.checks.map(item => [item.name, item.predicate, item.column]), [['', '`part` > 0', 'c4'], ['small', '`part` < 9', undefined]]);
  assert.deepEqual(model.triggers.map(({ name, definer, events, turn, source }) => [name, definer, events, turn, source]), [['seen', '`qa`@`%`', 'INSERT', 'AFTER', 'set @a = 1']]);
  const say = change => changed(sql, change, [trigger]).join('\n\n');
  assert.equal(say(() => {}), '');
  assert.equal(say(all => { all.columns[1].notNull = true; }), "alter table t\n    modify name varchar(10) charset latin1 default 'a''b' not null comment 'c\\\\d';");
  assert.equal(say(all => { all.columns[3].name = 'moment'; }), "alter table t\n    change at moment timestamp(3) default current_timestamp(3) not null on update current_timestamp(3) comment 'when';");
  assert.equal(say(all => { all.checks[0].predicate = 'part > 1'; }), 'alter table t\n    modify part int null check (part > 1);');
  assert.equal(say(all => { all.keys[1].name = 'other'; }), 'alter table t\n    drop key named;\n\nalter table t\n    add constraint other\n        unique (name(5) asc, part desc);');
  assert.equal(say(all => { all.indexes[0].name = 'texts'; }), 'drop index words on t;\n\ncreate fulltext index texts\n    on t (name);');
  assert.equal(say(all => { all.triggers[0].source = 'set @a = 2'; }), 'drop trigger seen;\n\ncreate definer = qa@`%` trigger seen\n    after insert\n    on t\n    for each row\n    set @a = 2;');
  assert.equal(say(all => { all.table.options = 'row_format=COMPACT'; }), 'alter table t\n    row_format = COMPACT;');
});

const BOX = `create table shelf (id integer primary key, code text not null unique, room text default 'A', width real, check (width > 0));
create table box (id integer not null, part integer not null, shelf_id integer references shelf on delete cascade, label varchar(40) collate nocase, price decimal(10, 2) default 0 not null,
  constraint box_pk primary key (id, part), constraint box_label unique (label, shelf_id));
create index box_price on box (price desc) where price > 1;
create index box_shelf on box (shelf_id);
create view box_names as select label from box;
CREATE TRIGGER box_touch after insert on box begin update shelf set room = 'B' where id = new.shelf_id; end;
insert into shelf values (1, 'x', 'A', 2), (2, 'y', 'A', 3);
insert into box values (1, 1, 1, 'one', 5), (1, 2, 2, 'two', 6);`;
function file(t, sql = BOX) {
  const database = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  t.after(() => database.close());
  database.exec(sql);
  const all = (text, ...values) => database.prepare(text).all(...values), keysOf = name => all(`select name from pragma_table_xinfo(?) where pk > 0 order by pk`, name).map(row => row.name);
  const read = name => sqliteModel({ name, sql: all("select sql from sqlite_schema where type = 'table' and name = ?", name)[0].sql, info: all(`pragma table_xinfo("${name}")`),
    indexes: all("select name, sql from sqlite_schema where type = 'index' and tbl_name = ? and sql is not null order by name", name), triggers: all("select name, sql from sqlite_schema where type = 'trigger' and tbl_name = ?", name) }, keysOf);
  const statements = (name, change, run = false) => { const before = read(name), after = structuredClone(before); change(after); return sqliteChanges(before, after, { run, keysOf, taken: other => all('select 1 from sqlite_schema where name = ?', other).length > 0 }); };
  return { database, all, read, statements, run: (name, change) => { const list = statements(name, change); for (const sql of statements(name, change, true)) database.exec(sql); return list; } };
}

test('SQLite adds columns and changes indexes in place', t => {
  const { statements, run, all } = file(t);
  assert.deepEqual(statements('box', () => {}), []);
  assert.deepEqual(run('shelf', model => { model.columns.push(column('n1', 'extra', 'integer', { expression: '5', notNull: true })); }), ['alter table shelf\n    add extra integer default 5 not null;']);
  assert.deepEqual(run('box', model => { model.indexes[1].name = 'shelf_index'; }), ['drop index box_shelf;', 'create index shelf_index\n    on box (shelf_id);']);
  assert.deepEqual(run('box', model => { model.columns[3].name = 'tag'; }), ['alter table box\n    rename column label to tag;']);
  assert.deepEqual(all('select tag from box_names').map(row => row.tag), ['one', 'two'], 'the view follows');
  assert.deepEqual(run('box', model => { model.table.name = 'crate'; }), ['alter table box\n    rename to crate;']);
  assert.equal(all("select tbl_name from sqlite_schema where name = 'box_touch'")[0].tbl_name, 'crate');
});

test('SQLite makes a table again for every other change and keeps its rows', t => {
  const { run, all, read } = file(t);
  const list = run('box', model => { model.columns[3].type = 'varchar(50)'; });
  assert.equal(list.join('\n\n'), `create table box_tmp
(
    id       integer                  not null,
    part     integer                  not null,
    shelf_id integer
        references shelf
            on delete cascade,
    label    varchar(50) collate NOCASE,
    price    decimal(10, 2) default 0 not null,
    constraint box_pk
        primary key (id, part),
    constraint box_label
        unique (label, shelf_id)
);

insert into box_tmp(id, part, shelf_id, label, price)
select id, part, shelf_id, label, price
from box;

drop table box;

alter table box_tmp
    rename to box;

create index box_price
    on box (price desc)
    where price > 1;

create index box_shelf
    on box (shelf_id);

CREATE TRIGGER box_touch after insert on box begin update shelf set room = 'B' where id = new.shelf_id; end;`);
  assert.equal(all('select count(*) as n from box')[0].n, 2);
  run('box', model => {
    model.columns.splice(4, 1); model.indexes.splice(0, 1); model.columns[3].name = 'tag'; model.table.strict = false; model.table.name = 'crate';
    model.columns.push(column('n1', 'made', 'text', { expression: "'now'", notNull: true })); model.checks.push({ id: 'n2', name: 'positive', predicate: 'id > 0' });
  });
  const model = read('crate');
  assert.deepEqual(model.columns.map(item => item.name), ['id', 'part', 'shelf_id', 'tag', 'made']);
  assert.deepEqual(model.checks.map(item => [item.name, item.predicate]), [['positive', 'id > 0']]);
  assert.deepEqual(all('select id, tag, made from crate order by part').map(row => ({ ...row })), [{ id: 1, tag: 'one', made: 'now' }, { id: 1, tag: 'two', made: 'now' }]);
  assert.deepEqual(all('select * from box_names').map(row => Object.values(row)[0]), ['one', 'two'], 'the view knows the new names');
  all("insert into crate (id, part, shelf_id, tag) values (3, 3, 2, 'z')");
  assert.equal(all('select room from shelf where id = 2')[0].room, 'B', 'the trigger still runs');
});

test('SQLite keeps what stands only in the text of a table, or refuses to write it again', t => {
  const { run, read, statements } = file(t, `create table a (id integer primary key autoincrement, b int not null on conflict ignore, c text as (b || 'x') stored, d int references a deferrable initially deferred, unique (b, d) on conflict replace) strict;
    create table short(id integer primary key, a_id int, code text not null default 'x', other int, unique(code), foreign key(a_id) references a(id), unique(other));
    create table odd (id integer primary key, b int constraint never not null, c int);`.replace('b int not null on conflict ignore', 'b int not null on conflict ignore').replace(/ strict;/u, ';'));
  assert.equal(read('a').lost, undefined);
  assert.deepEqual(read('short').lost ?? [], [], 'a key of one column is written beside it and does not name it again');
  const list = run('a', model => { model.columns[1].type = 'bigint'; });
  assert.equal(list[0], `create table a_tmp
(
    id integer
        primary key autoincrement,
    b  bigint not null on conflict ignore,
    c  text generated always as (b || 'x') stored,
    d  int
        references a
        deferrable initially deferred,
    unique (b, d)
        on conflict replace
);`);
  assert.equal(list[1], 'insert into a_tmp(id, b, d)\nselect id, b, d\nfrom a;');
  assert.deepEqual(read('odd').lost, ['constraint', 'never']);
  assert.throws(() => statements('odd', model => { model.columns[2].type = 'text'; }), /does not know: constraint never/u);
  assert.deepEqual(statements('odd', model => { model.columns.push(column('n1', 'd', 'int')); }), ['alter table odd\n    add d int;']);
});

test('a new SQLite table without columns is one line, as in the Create window of DataGrip', () => {
  const model = { family: 'sqlite', dialect: 'sqlite', table: { name: 'table_name', temporary: false, strict: false, withoutRowId: false }, columns: [], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] };
  assert.equal(sqliteChanges(undefined, model, { keysOf: () => [] }).join('\n\n'), 'create table table_name;');
  model.table.temporary = true;
  assert.equal(sqliteChanges(undefined, model, { keysOf: () => [] }).join('\n\n'), 'create temporary table table_name;');
});

test('a new SQLite table is written with its indexes', () => {
  const model = { family: 'sqlite', dialect: 'sqlite', table: { name: 'table_name', temporary: false, strict: false, withoutRowId: false },
    columns: [column('n1', 'id', 'integer', { notNull: true }), column('n2', 'name', 'varchar(20)'), column('n3', 'box_id', 'integer')], keys: [],
    foreignKeys: [{ id: 'n4', name: 'table_name_shelf_id_fk', table: 'shelf', columns: [{ column: 'n3', target: 'id' }], onDelete: 'no action', onUpdate: 'no action', deferrable: false, deferred: false }],
    indexes: [{ id: 'n5', name: 'table_name_name_index', unique: false, columns: [{ column: 'n2', order: '' }], where: '' }], checks: [], triggers: [] };
  assert.equal(sqliteChanges(undefined, model, { keysOf: () => ['id'] }).join('\n\n'), `create table table_name
(
    id     integer not null,
    name   varchar(20),
    box_id integer
        constraint table_name_shelf_id_fk
            references shelf
);

create index table_name_name_index
    on table_name (name);`);
});

test('a recorded MariaDB table goes through the window unchanged', () => {
  const recorded = require('./fixtures/mariadb-definitions.json'), facts = { engine: recorded.engine, collation: recorded.collation, collations: recorded.collations };
  const options = { label: name => mysqlName(name, 'mariadb'), facts }, different = [];
  for (const { name, source, text } of recorded.objects.filter(object => object.kind === 'table')) {
    const model = mysqlModel(source, [], { facts, dialect: 'mariadb' });
    assert.deepEqual(mysqlChanges(model, structuredClone(model), options), [], name);
    if (mysqlChanges(undefined, model, options).join('\n\n') !== text) different.push(name);
  }
  // These keep what DataGrip leaves out: the kind of an index, the partitions, and quotes in a comment. The server does not tell the last option of qd_plain.
  assert.deepEqual(different, ['qd_opts', 'qd_plain', 'qe_cols', 'qe_part']);
});
