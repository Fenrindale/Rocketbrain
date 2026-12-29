'use strict';

const { createSqliteSource, sqliteFileId } = require('./live/sqlite-source');
const { objectScript, objectNames } = require('./sql-object-scope');
const { quoteName, writeName } = require('./sql-names');

const changed = 'The SQLite file, schema or object changed. Refresh the definition and review your changes again.';
const { stored: fold } = objectNames('sqlite');
const literal = text => `'${text.replaceAll("'", "''")}'`;
const MAX_BYTES = 256 * 1024;
class Limit extends Error {}

async function rows(connection, sql, signal) {
  const result = (await connection.run(sql, { maxRows: 512, maxBytes: MAX_BYTES, timeoutMs: 30000, signal })).results[0];
  if (result.truncated || result.cut?.length) throw new Limit('The SQLite object or its dependent definitions exceed the migration limit.');
  return result.rows;
}

// The caller already holds a read or write transaction on this exact file.
async function snapshot(connection, id, { name, kind }, signal) {
  const [[version]] = await rows(connection, 'PRAGMA main.schema_version', signal);
  const found = await rows(connection, `SELECT tbl_name, sql FROM main.sqlite_schema WHERE type = ${literal(kind)} AND name = ${literal(name)}`, signal);
  if (found.length !== 1 || !found[0][1]) throw Error(changed);
  const [[owner, sql]] = found;
  // DROP VIEW implicitly deletes INSTEAD OF triggers. Recreate them in their
  // original order, including any whose names are shared by other object types.
  const triggers = kind === 'view' ? await rows(connection,
    `SELECT name, sql FROM main.sqlite_schema WHERE type = 'trigger' AND tbl_name = ${literal(name)} COLLATE NOCASE ORDER BY rowid`, signal) : [];
  const text = `${sql.trimEnd()};\n\n`;
  if (triggers.some(([, ddl]) => !ddl) || Buffer.byteLength(text + triggers.map(([, ddl]) => ddl).join('')) > MAX_BYTES)
    throw new Limit('The SQLite object or its dependent definitions exceed the migration limit.');
  return { id, version, name, kind, owner, text, triggers };
}

/** Open a definition with its original text and schema version from the same snapshot. */
async function readSqliteObject(file, name, options) {
  const id = await sqliteFileId(file);
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try {
    await connection.run('BEGIN');
    const value = await connection.definition(name, options);
    if (value.kind === 'view' || value.kind === 'trigger') {
      // Larger definitions can still be opened as read-only sources.
      try { value.base = await snapshot(connection, id, value); }
      catch (error) { if (!(error instanceof Limit)) throw error; }
      if (value.base && value.text !== value.base.text) throw Error(changed);
    }
    if (id !== await sqliteFileId(file)) throw Error(changed);
    return value;
  } finally { await connection.close(); }
}

// Parse a whole CREATE, never split at semicolons inside the trigger body.
// Keep the original target and owner; moving or renaming an object is a separate operation.
function creation(text, { kind, name, owner }) {
  const invalid = () => Error(`Enter one CREATE ${kind.toUpperCase()} for ${name} in main.`);
  if (typeof text !== 'string' || !['view', 'trigger'].includes(kind) || text.includes('\0') || !text.isWellFormed()) throw invalid();
  const sql = text.trim();
  const parsed = objectScript(sql, { dialect: 'sqlite' }), tree = parsed?.statements[0]?.tree;
  if (!tree || parsed.open || parsed.statements.length !== 1 || tree.kind !== `create-${kind}` ||
      parsed.tokens[0]?.upper !== 'CREATE' || parsed.tokens[1]?.upper !== kind.toUpperCase() ||
      tree.target?.parts.length !== 1 || tree.target.parts[0].value !== name || tree.target.parts[0].start !== parsed.tokens[2]?.start ||
      parsed.tokens.at(-1)?.end !== sql.length) throw invalid();
  if (kind === 'trigger' && (tree.table?.parts.length !== 1 || fold(tree.table.parts[0].value) !== fold(owner)))
    throw Error('Keep the trigger on its original table or view.');
  return parsed.tokens.at(-1).value === ';' ? sql : sql + ';';
}

function objectMigration(base, draft) {
  const { kind, name, triggers } = base;
  const create = creation(draft, base), drop = `drop ${kind} ${writeName(name, 'sqlite')};`;
  const restore = triggers.map(([trigger, sql]) => creation(sql, { kind: 'trigger', name: trigger, owner: name }));
  const tail = restore.length ? '\n\n' + restore.join('\n\n') : '';
  const preview = `${drop}\n\n${create}${tail}`;
  if (Buffer.byteLength(preview) > MAX_BYTES) throw Error('The Object Migration preview exceeds 256 KiB.');

  // Only the reviewed CREATE can be edited. Neither DROP nor a dependent
  // trigger is taken from arbitrary text supplied by the preview.
  function statements(edited) {
    const body = edited.replaceAll('\r\n', '\n').trim();
    const end = tail.replaceAll('\r\n', '\n');
    if (Buffer.byteLength(body) > MAX_BYTES || !body.startsWith(drop) || !body.endsWith(end))
      throw Error('Keep the generated DROP and dependent triggers unchanged.');
    return [drop, creation(body.slice(drop.length, body.length - end.length), base), ...restore];
  }
  return { preview, statements };
}

/** `run` is bound to the saved source. Both checks share its BEGIN IMMEDIATE transaction. */
async function submitSqliteObject(file, run, base, draft, edited, guard, signal) {
  const statements = objectMigration(base, draft).statements(edited);
  let saved;
  guard();
  const outcome = await run(statements, {
    guard, signal, single: true,
    async checkSqlite(connection) {
      const current = await snapshot(connection, await sqliteFileId(file), base, signal);
      if (JSON.stringify(current) !== JSON.stringify(base)) throw Error(changed);
    },
    async verifySqlite(connection) {
      saved = await snapshot(connection, await sqliteFileId(file), base, signal);
      if (saved.id !== base.id || saved.owner !== base.owner || JSON.stringify(saved.triggers) !== JSON.stringify(base.triggers))
        throw Error(changed);
      // SQLite permits a view with a missing relation or column at CREATE time.
      if (base.kind === 'view') {
        const columns = await rows(connection, `PRAGMA main.table_xinfo(${quoteName(base.name, 'sqlite')})`, signal);
        if (!columns.length) throw Error('The new view has no readable columns.');
      }
    }
  });
  if (outcome.failure) throw outcome.failure;
  return saved;
}

module.exports = { readSqliteObject, objectMigration, submitSqliteObject };
