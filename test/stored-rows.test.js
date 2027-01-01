'use strict';

// Go to DDL, Generate DDL, Drop and Rename for the routines, sequences, types and triggers of PostgreSQL in Database Explorer (docs/desktop-05690-stored-definitions.md, docs/desktop-05830-engine-definitions.md).
// The stand-in is the server, which answers what its catalog holds; test/postgresql-definitions.integration.test.js and test/engine-rows.integration.test.js ask real ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { namesOf } = require('../src/db/tree-objects');
const { namePlace, nameValue } = require('../src/db/tree-place');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { registerNameRows } = require('../src/db/name-rows-vscode');
const { isStored } = require('../src/db/stored-rows-vscode');
const { definitionOf, scriptObjects } = require('../src/db/postgresql-definitions');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');

const routine = (oid, name, more) => ({ oid, schema: 'public', name, kind: 'f', given: 'n integer', own: 'n integer', result: 'integer', types: [['i', 'integer']], language: 'sql', source: 'select n', library: null, body: null, change: 'v', strict: false, definer: false,
  leakproof: false, parallel: 'u', cost: 100, rows: 0, many: false, support: '-', settings: null, transforms: null, owner: 'clerk', comment: null, extension: null, made: false, aggregate: null, ...more });
const sequence = (oid, name, more) => ({ oid, schema: 'public', name, type: 'bigint', start: '1', min: '1', max: '9223372036854775807', step: '1', cache: '1', cycled: false, persistence: 'p', owner: 'clerk', comment: null, extension: null, column: null, ...more });
const type = (oid, name, labels, more) => ({ oid, schema: 'public', name, kind: 'e', owner: 'clerk', extension: null, comment: null, labels, fields: null, base: null, required: false, initial: null, collation: null, checks: null, range: null, ...more });
const trigger = { oid: '90', schema: 'public', table: 'crate', name: 'stamp', when: 7, isConstraint: false, deferrable: false, deferred: false, enabled: 'O', old: null, new: null, text: 'CREATE TRIGGER stamp BEFORE INSERT ON crate FOR EACH ROW EXECUTE FUNCTION twice()', columns: null, from: null, call: ['public', 'twice'], comment: null };
const CATALOG = {
  pg_proc: [routine('20', 'twice'), routine('21', 'twice', { given: 'n text', own: 'n text', types: [['i', 'text']] }), routine('22', 'span', { made: true }), routine('23', 'similarity', { extension: 'pg_trgm' })],
  pg_sequence: [sequence('12', 'odd', { step: '2', column: ['public', 'crate', 'step_no', 'a'] }), sequence('13', 'crate_id_seq', { column: ['public', 'crate', 'id', 'a'] }), sequence('14', 'crate_no_seq', { column: ['public', 'crate', 'no', 'i'] })],
  pg_type: [type('11', 'size_kind', ['small', 'large']), type('10', 'colour', ['red'])], pg_trigger: [trigger],
};

/** Rows of Database Explorer below a PostgreSQL source, and the commands of the tree and of the named rows on them. */
function setup({ version = '160004', catalog = CATALOG } = {}) {
  const root = { kind: 'jdbc-profile', profileId: 'p', dialect: 'postgresql', contextValue: 'rocketbrain.jdbcProfileActive' }, schema = { kind: 'source-schema', label: 'public', isCurrent: () => true, parent: root }, folder = (label, objectKind) => ({ kind: 'source-folder', label, objectKind, parent: schema });
  const folders = { routines: folder('routines'), sequences: folder('sequences'), types: folder('types'), tables: folder('tables', 'table') };
  const named = (kind, element) => ({ kind: 'source-name', elementKind: kind, element, parent: folders[`${kind}s`] });
  const rows = { twice: named('routine', { name: 'twice', type: 'FUNCTION', specific: 'twice_20' }), other: named('routine', { name: 'twice', type: 'FUNCTION', specific: 'twice_21' }), odd: named('sequence', { name: 'odd' }), size: named('type', { name: 'size_kind' }), gone: named('type', { name: 'gone' }) };
  const table = { kind: 'jdbc-object', objectTarget: { object: { name: 'crate', kind: 'TABLE', schema: 'public' } }, parent: folders.tables, details: async () => ({ columns: [{ name: 'id', type: 'serial', nullable: false, autoIncrement: true, defaultValue: "nextval('crate_id_seq'::regclass)" }, { name: 'step_no', type: 'bigserial', nullable: false, autoIncrement: true, defaultValue: "nextval('odd'::regclass)" }] }) };
  const kids = new Map([[schema, Object.values(folders)], [folders.tables, [table]], [folders.routines, [rows.twice, rows.other]], [folders.sequences, [rows.odd]], [folders.types, [rows.size]]]);
  const said = [], asked = [], opened = [], consoles = [], copied = [], ran = [], commands = new Map(); let chosen = [], open = 0, answer;
  const service = { consoleQueryLimits: {}, openSession: async (_id, options) => { assert.deepEqual(options, { readOnly: true }); open++; }, closeSession: async () => { open--; }, query: async sql => {
    asked.push(sql); if (/server_version_num/u.test(sql)) return { rows: [[version]] }; if (/aclexplode\(p\.proacl\)/u.test(sql)) return { rows: [['{"rights" : null}']] };
    const from = /\nfrom pg_catalog\.(pg_\w+) \w+ [^]*$/u.exec(sql), kind = /relkind = 'v'/u.test(from[0]) ? 'pg_view' : from[1] === 'pg_class' ? 'pg_sequence' : from[1], [, name] = /(?:proname|relname|typname|tgname)::text = '(\w+)'/u.exec(from[0]) ?? [], [, oid] = /\boid(?:::text)? = '?(\d+)/u.exec(from[0]) ?? [];
    return { rows: (catalog[kind] ?? []).filter(item => (!name || item.name === name) && (!oid || item.oid === oid)).map(item => [JSON.stringify(item)]) };
  } };
  const item = { id: 'p', name: 'books', engine: 'jdbc', dialect: 'postgresql', database: 'public', revision: 1 }, live = { ofNode: () => item, find: () => item, lend: (_item, work) => work(service), workingSchema: () => 'public', run: async (_item, statements) => { ran.push(statements); return { state: 'applied', completed: statements.length }; } };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, usual) => usual }) }, ProgressLocation: { Notification: 15 }, env: { clipboard: { writeText: async text => { copied.push(text); } } },
    window: { showErrorMessage: async text => { said.push(text); }, showWarningMessage: async text => { said.push(text); }, showInformationMessage: async text => { said.push(text); }, setStatusBarMessage: () => ({ dispose() {} }), withProgress: async (_options, task) => task({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (...request) => { consoles.push(request); return answer?.(...request); } } };
  const database = { databaseExplorerChildren: async row => kids.get(row) ?? [], selectedDatabaseExplorerItem: () => chosen[0], selectedDatabaseExplorerItems: () => chosen };
  const treeObjects = createTreeObjects(vscode, { database, dbConnections: { liveConsoles: live }, objectSources: { openSourceDefinition: async request => { opened.push(request); return request.read(); } }, subscriptions: [] });
  registerNameRows(vscode, { database, treeObjects, namesOf: () => namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' }) });
  const run = (name, ...args) => commands.get(`rocketbrain.db.names.${name}`)(...args);
  return { ...rows, folders, schema, table, treeObjects, run, said, asked, opened, consoles, copied, ran, item, answerWith: given => { answer = given; }, choose: rows => { chosen = rows; }, left: () => open };
}

test('the definitions of the named rows are written here for every engine whose catalog is read', () => {
  const place = (label, dialect) => ({ kind: 'source-folder', label, parent: { kind: 'source-schema', label: 'S', isCurrent: () => true, parent: { kind: 'jdbc-profile', profileId: 'p', dialect } } });
  for (const label of ['routines', 'sequences', 'types']) for (const [dialect, isKnown] of [['postgresql', true], ['h2', true], ['duckdb', true], ['cockroach', false], ['clickhouse', false], [undefined, false]]) assert.equal(isStored(place(label, dialect)), isKnown, `${dialect} ${label}`);
  assert.deepEqual(['h2', 'oracle', 'postgresql'].map(dialect => ['synonyms', 'constants', 'packages'].map(label => isStored(place(label, dialect)))), [[true, true, false], [true, false, true], [false, false, false]]);
  const { table, schema, folders } = setup(); for (const row of [table, schema, folders.tables]) assert.equal(isStored(row), false);
});

test('Go to DDL opens one tab for each of two routines with one name, with the caret on the name', async () => {
  const at = setup(); await at.run('goToDdl', at.twice); await at.run('goToDdl', at.other); assert.deepEqual(at.said, []);
  const [one, two] = at.opened, [first, second] = [await one.read(), await two.read()]; assert.notEqual(one.key, two.key);
  assert.deepEqual([one.object, one.source, first.dialect], [{ schema: 'public', name: 'twice', kind: 'function' }, 'books', 'postgresql']);
  assert.match(first.text, /^create function twice\(n integer\) returns integer\n/u); assert.match(second.text, /^create function twice\(n text\) returns integer\n/u); assert.equal(first.text.slice(first.at, first.at + 5), 'twice');
  await at.run('goToDdl', at.odd); const kept = await at.opened.at(-1).read(); assert.match(kept.text, /^-- auto-generated definition\ncreate sequence odd\n/u); assert.match(kept.text, /\nalter sequence odd owned by crate\.step_no;\n/u); assert.equal(at.opened.at(-1).object.kind, 'sequence');
  assert.equal(at.opened.at(-1).alive(), true); assert.throws(() => at.opened.at(-1).openData(), /The sequence odd has no rows\./u); assert.equal(at.left(), 0, 'no session stays open');
  await at.run('goToDdl', at.gone); assert.deepEqual(at.said, ['gone is no longer there. Refresh Database Explorer.']);
});

test('Generate DDL writes the chosen rows with their schema, and a folder without what something else makes', async () => {
  const at = setup(); await at.run('copyDdl', at.twice);
  assert.match(at.copied[0], /^create function public\.twice\(n integer\) returns integer\n/u); assert.doesNotMatch(at.copied[0], /auto-generated/u);
  await at.run('copyDdl', at.size, [at.size, at.odd, at.table]); const several = at.copied[1]; for (const text of ['create table public.crate', "create type public.size_kind as enum ('small', 'large');", 'create sequence public.odd']) assert.ok(several.includes(text), text);
  assert.deepEqual(at.said, []); await at.run('copyDdl', at.folders.routines);
  assert.deepEqual([...at.copied[2].matchAll(/create function (\S+)\(/gu)].map(([, name]) => name), ['public.twice', 'public.twice']); assert.deepEqual(at.said, ['What the extension pg_trgm made is not in the script.']);
  await at.run('copyDdl', at.folders.sequences); assert.deepEqual([...at.copied[3].matchAll(/create sequence (\S+)/gu)].map(([, name]) => name), ['public.odd']);
});

test('Generate DDL of a schema has its sequences and types before the tables and its routines behind them', async () => {
  const at = setup(), text = await at.treeObjects.definitionText(at.schema);
  assert.deepEqual([...text.matchAll(/^(?:create (?:sequence|type|table|function) \w+|alter sequence \w+ owned by [\w.]+)/gmu)].map(([line]) => line), ['create sequence odd', 'create type colour', 'create type size_kind', 'create table crate', 'alter sequence odd owned by crate.step_no', 'create function twice', 'create function twice']);
  assert.match(text, /\n    id +serial +not null/u); assert.match(text, /\n    step_no +bigint +default nextval\('odd'::regclass\) not null/u, 'a sequence that somebody made is no serial column');
});

test('a server before PostgreSQL 10 has no such definitions, and the script of its schema keeps the tables', async () => {
  const at = setup({ version: '90624' }); await at.run('goToDdl', at.twice); assert.equal(at.opened.length, 1); assert.deepEqual(at.said, ['These definitions need PostgreSQL 10 or later.']);
  assert.match(await at.treeObjects.definitionText(at.schema), /^create table crate\n/u);
});

test('an aggregate is written after the functions that it calls, and everything else in the order in which it was made', () => {
  const held = new Set(), order = scriptObjects('routines', [routine('9', 'sum_up', { kind: 'a' }), routine('100', 'late'), routine('20', 'early'), routine('30', 'other', { extension: 'cube' })], held);
  assert.deepEqual([order.map(({ name }) => name), [...held]], [['early', 'late', 'sum_up'], ['cube']]);
});

test('a trigger is written with the function that it calls, and what turns it off', () => {
  const { text, at } = definitionOf('triggers', { ...trigger, enabled: 'D' }, { heading: true });
  assert.match(text, /^-- auto-generated definition\ncreate trigger stamp\n    before insert\n    on crate\n    for each row\nexecute (?:function|procedure) twice\(\);\n/u); assert.match(text, /alter table crate\n? *disable trigger stamp;/u); assert.equal(text.slice(at, at + 5), 'stamp');
});

test('Drop asks with the statements of all chosen rows: routines before the tables, sequences and types behind them', async () => {
  const at = setup(), texts = []; let key = 'auto.0.0'; at.answerWith((command, request) => { if (command !== 'rocketbrain.desktop.statements') return undefined; texts.push(request); return key && { key, text: request.texts[key], console: false }; });
  await at.run('drop', at.odd, [at.odd, at.size, at.table, at.twice]); assert.deepEqual(at.said, []); assert.deepEqual([texts[0].title, texts[0].boxes], ['Confirm Drop', ['Use IF EXISTS syntax', 'Use DROP CASCADE syntax']]);
  assert.deepEqual(at.ran, [['drop function twice(integer);', 'drop table crate;', 'drop type size_kind;', 'drop sequence odd;']]);
  assert.equal(texts[0].texts['always.1.1'], 'drop function if exists public.twice(integer) cascade;\n\ndrop table if exists public.crate cascade;\n\ndrop type if exists public.size_kind cascade;\n\ndrop sequence if exists public.odd cascade;');
  // The same from the row of the table. A folder stands for what is in it, the last one first, and nothing of an extension or of a column is dropped.
  await at.treeObjects.drop(at.table, [at.table, at.odd]); await at.run('drop', at.folders.types); await at.run('drop', at.folders.sequences, [at.folders.sequences, at.odd]);
  assert.deepEqual(at.ran.slice(1), [['drop table crate;', 'drop sequence odd;'], ['drop type size_kind;', 'drop type colour;'], ['drop sequence odd;']]);
  key = undefined; assert.deepEqual(await at.run('drop', at.odd), { state: 'cancelled' }); await at.run('drop', at.gone); at.item.readOnly = true; await at.run('drop', at.odd);
  assert.equal(at.ran.length, 4); assert.deepEqual(at.said, ['gone is no longer there. Refresh Database Explorer.', 'The selected data source is read only.']); assert.equal(at.left(), 0);
});

test('Rename asks for the name and gives the server its statement', async () => {
  const at = setup(), asked = []; at.answerWith(async (command, request) => { if (command !== 'rocketbrain.desktop.renameObject') return undefined; asked.push(request); return { name: 'Odd Two' }; });
  await at.run('rename', at.odd); await at.run('rename', at.size); await at.run('rename', at.other); assert.deepEqual(at.said, []);
  assert.deepEqual(asked.map(({ kind, name, preview }) => [kind, name, preview]), [['sequence', 'odd'], ['type', 'size_kind'], ['function', 'twice']].map(own => [...own, 'rocketbrain.db.tree.renamePreview']));
  assert.deepEqual(at.ran, [['alter sequence odd rename to "Odd Two";'], ['alter type size_kind rename to "Odd Two";'], ['alter function twice(text) rename to "Odd Two";']]);
  await at.run('rename', at.gone); at.item.readOnly = true; await at.run('rename', at.odd); assert.deepEqual(at.said, ['gone is no longer there. Refresh Database Explorer.', 'The selected data source is read only.']); assert.equal(at.ran.length, 3);
});

test('the keys of DDL stand at the named rows of every engine', () => {
  const at = setup(), value = row => nameValue(namePlace(row)).replace('rocketbrain.names.', 'names-');
  assert.match(value(at.twice), /^names-routine\.postgresql/u); assert.match(value(at.folders.types), /^names-types\.postgresql/u);
  const bindings = newBindings.filter(([, command]) => /^rocketbrain\.db\.names\.(?:goToDdl|copyDdl|ddlToConsole|drop|rename)$/u.test(command));
  assert.deepEqual(bindings.map(([key, command]) => [key, command.split('.').at(-1)]), [['ctrl+b', 'goToDdl'], ['delete', 'drop'], ['shift+f6', 'rename'], ['ctrl+shift+c', 'copyDdl'], ['ctrl+alt+shift+g', 'copyDdl'], ['ctrl+alt+shift+b', 'ddlToConsole']]);
  const holds = (when, text) => [...when.matchAll(/(!\()?rocketbrain\.databaseTreePlace =~ \/(.*?)\/(?=\)| |$)/gu)].every(([, not, pattern]) => new RegExp(pattern, 'u').test(text) === !not);
  for (const [key, command, when] of bindings) { assert.equal(holds(when, value(at.twice)), true, `${key} ${command}`); assert.equal(holds(when, value(at.folders.types)), !/goToDdl|rename/u.test(command)); assert.equal(holds(when, 'names-synonym.oracle'), true); assert.equal(holds(when, 'names-rule.postgresql'), !command.endsWith('ddlToConsole')); }
  const at2 = command => bindings.find(([, own]) => own.endsWith(command))[2]; assert.deepEqual(['drop', 'rename'].map(command => ['names-sequence.h2.noRename', 'names-type.h2.guarded', 'names-type.h2.fixed'].map(text => holds(at2(command), text))), [[true, false, false], [false, true, false]]);
});

test('Go to DDL opens the source of a routine and of a view as a text that can be changed, unless the data source is read only', async () => {
  const view = { oid: '40', schema: 'public', name: 'cheap', source: ' SELECT id\n   FROM crate;', options: null, owner: 'clerk', comment: null, columns: [['id', null, null]], rights: null, columnRights: null, rules: null };
  const at = setup({ catalog: { ...CATALOG, pg_view: [view] } }), row = { kind: 'jdbc-object', objectTarget: { object: { name: 'cheap', kind: 'VIEW', schema: 'public' } }, parent: { kind: 'source-folder', label: 'views', objectKind: 'view', parent: at.schema } };
  await at.treeObjects.goToDdl(row); await at.run('goToDdl', at.twice); await at.run('goToDdl', at.odd); assert.deepEqual(at.said, []); const [cheap, twice, odd] = at.opened, [text, routine, sequence] = [await cheap.read(), await twice.read(), await odd.read()];
  assert.deepEqual([cheap.key, cheap.object], ['jdbc:p', { schema: 'public', name: 'cheap', kind: 'view' }]); assert.equal(text.text, 'create view cheap(id) as\nSELECT id\nFROM crate;\n\nalter table cheap\n    owner to clerk;\n\n'); assert.equal(text.text.slice(text.at, text.at + 5), 'cheap');
  assert.deepEqual([text.base.kind, text.base.text === text.text, routine.base.kind, sequence.base], ['view', true, 'function', undefined]); assert.deepEqual([cheap, twice, odd].map(one => one.migration?.id), ['p', 'p', undefined]);
  await twice.migration.open({ name: 'other', oid: '77' }).catch(() => {}); assert.deepEqual([at.opened.at(-1).key, at.opened.at(-1).object.name], ['jdbc:p:other_77', 'other']);
  at.item.readOnly = true; await at.treeObjects.goToDdl(row); await at.run('goToDdl', at.twice); for (const one of at.opened.slice(-2)) { assert.equal(one.migration, undefined); assert.equal((await one.read()).base, undefined); }
});

test('Search Everywhere opens the same tab for a name that has no row', async () => {
  const at = setup(), { stored } = at.treeObjects, named = { id: 'p', kind: 'routines', schema: 'public', name: 'twice', specific: 'twice_21', own: 'function' };
  await stored.openNamed(named); await at.run('goToDdl', at.other); const [one, two] = at.opened; assert.equal(one.key, two.key); assert.deepEqual(one.object, { schema: 'public', name: 'twice', kind: 'function' });
  assert.match(await stored.textNamed(named), /create function twice\(n text\) returns integer\n/u); await stored.openNamed({ id: 'p', kind: 'types', schema: 'public', name: 'colour', own: 'type' }); assert.match((await at.opened[2].read()).text, /\ncreate type colour as enum/u);
  await assert.rejects(stored.openNamed({ ...named, kind: 'tables' }), /removed or changed/); assert.equal(at.left(), 0);
});
