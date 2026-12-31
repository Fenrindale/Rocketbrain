'use strict';

// The definitions of PostgreSQL, MySQL and MariaDB that can be changed in their tab (docs/desktop-05700-edit-definitions.md): what is read of an object beside its text, and how the statements of the
// Object Migration window are run. PostgreSQL takes all of them back when one fails. MySQL and MariaDB do not, and so an object that was dropped is made again there as it was.

const { definitionOf, readObjects } = require('./postgresql-definitions');
const { CHANGED, objectMigration, editedStatements, nameBehind, restoring } = require('./object-migration');

/** `base`, unless its own text cannot be read here: such an object is only shown. */
function readable(base) {
  try { return objectMigration(base, base.text).statements.length ? undefined : base; } catch { return undefined; }
}
/** The server did what it was told, but the new definition was not read. */
const committed = error => Object.assign(error, { committed: true });

// PostgreSQL.

const RIGHTS = oid => `select pg_catalog.json_build_object('rights', case when p.proacl is not null then coalesce((select pg_catalog.json_agg(pg_catalog.json_build_array(x.privilege_type,
  case when x.grantee = 0 then null else pg_catalog.pg_get_userbyid(x.grantee) end, x.is_grantable) order by x.grantee) from pg_catalog.aclexplode(p.proacl) x where x.grantee <> p.proowner), '[]'::json) end)::text from pg_catalog.pg_proc p where p.oid = ${oid}`;
/**
 * A view or a routine of PostgreSQL for its tab: { item, text, at, base }, or undefined when it is gone. `what`: { name, specific } as readObjects takes it. `prefix` is the schema where a statement has to
 * name it. Without `editing` there is no base.
 */
async function readPostgresql(query, kind, schema, what, { naming, label, prefix = '', editing = true }) {
  const [item] = await readObjects(query, kind, schema, what); if (!item) return undefined;
  const { text, at } = definitionOf(kind, item, { naming, heading: true });
  if (!editing || kind === 'routines' && (item.kind === 'a' || item.language === 'internal')) return { item, text, at };
  const own = { dialect: 'postgresql', kind: kind === 'views' ? 'view' : item.kind === 'p' ? 'procedure' : 'function', schema, name: item.name, oid: item.oid, text, names: { label }, naming, prefix };
  if (kind === 'views') Object.assign(own, { columns: (item.columns ?? []).map(([name]) => name), rights: item.rights, columnRights: item.columnRights, rules: item.rules, triggers: await readObjects(query, 'triggers', schema, { table: item.name }) });
  else own.rights = JSON.parse((await query(RIGHTS(item.oid))).rows[0]?.[0] ?? '{}').rights ?? undefined;
  return { item, text, at, base: readable(own) };
}

/**
 * How a definition of PostgreSQL is submitted. `source`: { id, ask, run, names, assertCurrent } of src/db/tree-objects-vscode.js; `kind` one of readObjects; `moved(name, oid)` is told what the tab stands for from now on.
 */
function postgresqlEditing({ source, kind, schema, options, toConsole, moved }) {
  const whatOf = ({ name, oid }) => ({ name, ...kind === 'routines' && { specific: `${name}_${oid}` } });
  async function submit(base, _draft, edited, guard, signal) {
    const statements = editedStatements(base, edited), name = nameBehind(base, statements);
    const before = await source.ask(async query => {
      const now = await readPostgresql(query, kind, schema, whatOf(base), options); if (now?.text !== base.text) throw Error(CHANGED);
      return new Set((await readObjects(query, kind, schema, { name })).map(({ oid }) => oid));
    });
    guard(); source.assertCurrent();
    const outcome = await source.run(['begin;', ...statements, 'commit;'], { signal }); if (outcome.failure) throw outcome.failure;
    try {
      const { base: saved } = await source.ask(async query => {
        // One that was dropped and made again has another number, and others may have its name.
        const all = await readObjects(query, kind, schema, { name }), item = all.find(({ oid }) => oid === base.oid) ?? all.find(({ oid }) => !before.has(oid)) ?? all[0];
        if (!item) throw Error(`${name} is no longer there. Refresh Database Explorer.`);
        return readPostgresql(query, kind, schema, whatOf(item), options);
      });
      if (!saved) throw Error('The new definition cannot be changed here.');
      moved(saved); return saved;
    } catch (error) { throw committed(error); }
  }
  return { id: source.id, plan: objectMigration, submit, toConsole };
}

// MySQL and MariaDB.

const EDITED = new Set(['view', 'function', 'procedure', 'trigger']);
const quoted = text => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "''")}'`;
/** The base of an object of MySQL or MariaDB: `loaded` is what SHOW CREATE gave and `text` what the tab shows of it. */
async function mysqlBase(query, loaded, text, label) {
  const { object: { kind, schema, name }, dialect, source, settings } = loaded; if (!EDITED.has(kind)) return undefined;
  const base = { dialect, kind, schema, name, text, original: source, settings, names: { label } };
  if (kind === 'trigger') {
    const { rows } = await query(`SELECT o.TRIGGER_NAME FROM information_schema.TRIGGERS t JOIN information_schema.TRIGGERS o ON o.EVENT_OBJECT_SCHEMA=t.EVENT_OBJECT_SCHEMA AND o.EVENT_OBJECT_TABLE=t.EVENT_OBJECT_TABLE
      AND o.ACTION_TIMING=t.ACTION_TIMING AND o.EVENT_MANIPULATION=t.EVENT_MANIPULATION AND o.ACTION_ORDER>t.ACTION_ORDER WHERE BINARY t.TRIGGER_SCHEMA=BINARY ? AND BINARY t.TRIGGER_NAME=BINARY ? ORDER BY o.ACTION_ORDER LIMIT 1`, [schema, name]);
    if (rows.length) [[base.next]] = rows;
  } else if (kind !== 'view') base.rights = await mysqlRightsOf(query, base).catch(() => undefined);
  return readable(base);
}
/** What accounts may do with one routine: [what, who, grantable]. Only an administrator can read it, and only one can give it again. */
async function mysqlRightsOf(query, { kind, schema, name, names: { label } }) {
  const { rows } = await query('SELECT User,Host,Proc_priv FROM mysql.procs_priv WHERE BINARY Db=BINARY ? AND Routine_name=? AND Routine_type=? ORDER BY User,Host', [schema, name, kind.toUpperCase()]);
  // MariaDB keeps the rights of a role without a host.
  return rows.map(([user, host, kept]) => { const rights = String(kept).toLowerCase().split(','); return [rights.filter(right => right && right !== 'grant').join(', '), host ? `${label(user)}@${label(host)}` : label(user), rights.includes('grant')]; }).filter(([what]) => what);
}
/** A routine and a trigger run with the mode of the session that made them, and a comparison with the collation of that session. */
function settingsOf({ settings = {} }) {
  const { sql_mode: mode, collation_connection: collation } = settings;
  return [...typeof mode === 'string' ? [`set session sql_mode = ${quoted(mode)};`] : [], ...typeof collation === 'string' && /^\w+$/u.test(collation) ? [`set session collation_connection = ${collation};`] : []];
}

/** How a definition of MySQL or MariaDB is submitted. `source()` gives the source of the tab, whose statements run in the schema of the object, and `read(name)` its definition as the tab reads it. */
function mysqlEditing({ id, source, read, toConsole }) {
  async function submit(base, _draft, edited, guard, signal) {
    const statements = editedStatements(base, edited), before = settingsOf(base);
    if ((await read(base.name)).base?.text !== base.text) throw Error(CHANGED);
    guard();
    const own = source(), outcome = await own.run([...before, ...statements], { signal }), done = Math.max(0, outcome.completed - before.length), name = nameBehind(base, statements.slice(0, done));
    const readNew = async () => { const { base: saved } = await read(name); if (!saved) throw Error('The new definition cannot be changed here.'); return saved; };
    if (!outcome.failure) try { return await readNew(); } catch (error) { throw committed(error); }
    const { failure } = outcome; if (!done) throw failure;
    let saved;
    try { saved = await readNew(); } catch (error) {
      if (error.code !== 'ROCKETBRAIN_OBJECT_SOURCE_UNAVAILABLE') throw committed(Error(`${failure.message} ${done} of ${statements.length} statements ran.`));
      const back = restoring(base), again = await own.run([...before, ...back]);
      if (!again.failure) throw Error(`${failure.message} The definition from before was put back.`);
      throw Object.assign(Error(`${failure.message} ${base.name} was dropped and could not be made again: ${again.failure.message} Its statements are in a new query console.`), { rescue: back.join('\n\n') });
    }
    return { saved, warning: `${failure.message} ${done} of ${statements.length} statements ran.` };
  }
  return { id, plan: objectMigration, submit, toConsole };
}

module.exports = { mysqlBase, mysqlEditing, postgresqlEditing, readPostgresql };
