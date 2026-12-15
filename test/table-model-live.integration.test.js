'use strict';

// The statements of the Create and Modify window, run by throwaway servers: a table changed through its model is the table the model says.

const assert = require('node:assert/strict');
const test = require('node:test');
const { contextOf, loadSource } = require('../src/db/object-source');
const { mysqlName } = require('../src/db/mysql-ddl');
const { readMysqlTable, mysqlChanges } = require('../src/db/mysql-table-model');
const { mysqlView, viewChanges } = require('../src/db/view-model');

for (const engine of ['mariadb', 'mysql']) {
  test(`${engine} tables and views become what the window says`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const connection = await require('mysql2/promise').createConnection({ ...fixture.config, rowsAsArray: true });
    try {
      const query = async (sql, values) => { const [rows, fields] = await connection.query(sql, values); return { rows, columns: fields?.map(field => field.name) }; };
      const context = await contextOf(query), schema = context.database, { dialect } = context, label = name => mysqlName(name, dialect);
      const load = object => loadSource(query, context, object), read = name => readMysqlTable(query, load, { schema, name, dialect });
      const write = async (before, after, facts, options) => { const list = mysqlChanges(before, { ...after, dialect }, { label, facts, ...options }); for (const sql of list) await connection.query(sql); return list; };
      // Ids and what stands beside them are the window's own.
      const meaning = model => JSON.parse(JSON.stringify({ ...model, columns: model.columns.map(({ id, ...column }) => column), ...Object.fromEntries(['keys', 'indexes', 'foreignKeys', 'checks', 'triggers'].map(kind =>
        [kind, model[kind].map(({ id, index, ...part }) => ({ ...part, ...(part.columns && { columns: part.columns.map(item => ({ ...item, column: model.columns.find(column => column.id === item.column)?.name })) }) })).sort((one, other) => one.name < other.name ? -1 : 1)])) }));

      const { facts } = await read(), text = dialect === 'mariadb' ? 'longtext' : 'text';
      const column = (id, name, type, more = {}) => ({ id, name, comment: '', type, notNull: false, counted: false, kind: 'NORMAL', expression: '', hidden: false, onUpdate: '', collation: '', before: [], after: [], ...more });
      const table = { name: 'te_item', comment: "it's", engine: 'InnoDB', collation: '', options: 'row_format=DYNAMIC', versioned: false, partition: [] };
      const made = { family: 'mysql', dialect, table, columns: [column('a', 'id', 'int', { notNull: true, counted: true }), column('b', 'box_id', 'int', { comment: 'the box' }), column('c', 'note', 'varchar(20)', { expression: "'x'" })],
        keys: [{ id: 'k', name: 'te_item_pk', primary: true, columns: [{ column: 'a', order: '' }], using: '', more: [] }], foreignKeys: [], indexes: [{ id: 'i', name: 'te_item_note_index', unique: false, comment: '', type: '', columns: [{ column: 'c', order: '' }], more: [] }],
        checks: [{ id: 'h', name: 'te_positive', predicate: 'box_id > 0' }], triggers: [{ id: 't', name: 'te_seen', definer: '', events: 'INSERT', turn: 'BEFORE', place: '', source: 'set new.note = upper(new.note)' }] };
      assert.match((await write(undefined, made, facts))[0], /id +int +auto_increment\n +primary key,/u);
      let { model } = await read('te_item');
      assert.deepEqual(model.columns.map(({ name, type, notNull, counted, comment }) => [name, type.replace(/\(11\)/u, ''), notNull, counted, comment]), [['id', 'int', true, true, ''], ['box_id', 'int', false, false, 'the box'], ['note', 'varchar(20)', false, false, '']]);
      assert.equal(model.table.comment, "it's"); assert.deepEqual([model.keys.length, model.indexes.length, model.checks.length, model.triggers.length], [1, 1, 1, 1]);

      // Everything at once: a new name, changed and new columns, a key that moves, a link to another table and a generated column.
      const after = structuredClone(model), by = name => after.columns.find(item => item.name === name);
      after.table.name = 'te_thing'; after.table.comment = 'words';
      Object.assign(by('note'), { type: 'varchar(40)', notNull: true }); by('box_id').name = 'shelf_id';
      after.columns.push(column('n1', 'more', text), column('n2', 'twice', 'int', { kind: 'VIRTUAL', expression: `${label('shelf_id')} * 2` }));
      after.checks = []; after.indexes = [{ id: 'n3', name: 'te_thing_note_shelf_id_uindex', unique: true, comment: 'both', type: '', columns: [{ column: by('note').id, order: '' }, { column: by('shelf_id').id, order: 'desc' }], more: [] }];
      after.foreignKeys.push({ id: 'n4', name: 'te_thing_te_item_id_fk', schema: '', table: 'te_thing', columns: [{ column: by('shelf_id').id, target: 'id' }], onDelete: 'cascade', onUpdate: 'no action' });
      after.triggers[0].turn = 'AFTER'; after.triggers[0].source = 'set @seen = new.id';
      const list = await write(model, after, facts);
      assert.equal(list[0], 'drop trigger te_seen;'); ({ model } = await read('te_thing'));
      assert.deepEqual(model.columns.map(({ name, type, notNull, kind }) => [name, type.replace(/\(11\)/u, ''), notNull, kind]), [['id', 'int', true, 'NORMAL'], ['shelf_id', 'int', false, 'NORMAL'], ['note', 'varchar(40)', true, 'NORMAL'], ['more', text, false, 'NORMAL'], ['twice', 'int', false, 'VIRTUAL']]);
      assert.deepEqual(model.foreignKeys.map(({ name, table: target, onDelete }) => [name, target, onDelete]), [['te_thing_te_item_id_fk', 'te_thing', 'cascade']]);
      assert.deepEqual([model.table.comment, model.checks.length, model.triggers[0].turn, model.columns[1].comment], ['words', 0, 'AFTER', 'the box']);
      assert.equal(model.keys.some(key => key.name === 'te_thing_note_shelf_id_uindex' && !key.primary), true);

      // A table made from its own model is the same table.
      const copy = structuredClone(model); copy.table.name = 'te_copy'; copy.foreignKeys = []; copy.triggers = [];
      await write(undefined, copy, facts);
      const { model: copied } = await read('te_copy'); assert.deepEqual(meaning(copied).columns, meaning(model).columns); assert.deepEqual(meaning(copied).keys, meaning(model).keys);
      assert.deepEqual(mysqlChanges(copied, structuredClone(copied), { label, facts }), []);

      const view = async name => mysqlView((await load({ schema, name, kind: 'view' })).source, { dialect }), change = async (before, next) => { for (const sql of viewChanges(before, next, { family: 'mysql', label })) await connection.query(sql); };
      await change(undefined, { name: 'te_view', definer: '', source: 'select id from te_thing where id > 1 with check option' });
      const seen = await view('te_view'); assert.match(seen.source, /with cascaded check option$/u);
      await change(seen, { ...seen, name: 'te_seen_view', source: 'select id, note from te_thing' }); assert.match((await view('te_seen_view')).source, /note/u);
    } finally { await connection.end(); await fixture.stop(); }
  });
}
