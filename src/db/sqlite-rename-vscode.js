'use strict';

// Rename of a table or a column of a SQLite file, for src/db/rename-preview-vscode.js: SQLite writes the new name into its views and triggers itself.

const { renameUsages, definitionUsages, projected, UnreadSql } = require('./sqlite-rename-usages');
const { createSqliteSource, sqliteFileId } = require('./live/sqlite-source');

const MAX_FILES = 500, MAX_BYTES = 8 * 1024 * 1024;
const FOLLOWS = 'SQLite updates this definition during Rename. It cannot be excluded separately.';

// Search the current schema read-only, even when the explorer is showing its last known copy.
async function schemaOf(source, loaded = false, signal) {
  const file = source.item.route().file;
  const id = await sqliteFileId(file), connection = await createSqliteSource({ file }).connect({ readOnly: true, signal });
  try {
    // Keep the definition text, schema cookie and catalog in the same snapshot.
    const query = async sql => (await connection.run(sql, { signal, maxRows: MAX_FILES, maxBytes: MAX_BYTES, timeoutMs: 30000 })).results[0];
    await query('BEGIN');
    const version = (await query('PRAGMA main.schema_version')).rows[0][0];
    const outline = await connection.outline();
    const objects = outline.schemas.find(schema => schema.name === 'main')?.objects;
    const definitions = loaded ? await query("SELECT type, name, sql FROM main.sqlite_schema WHERE type IN ('view', 'trigger') AND sql IS NOT NULL ORDER BY type, name") : undefined;
    if (definitions?.truncated || definitions?.cut?.length) throw Error('Too many or oversized SQLite definitions. Narrow the search.');
    if (!objects || id !== await sqliteFileId(file)) throw Error('The SQLite file changed. Refresh Database Explorer.');
    const catalog = { database: 'main', dialect: 'sqlite', tables: objects.filter(row => row.kind !== 'view'), views: objects.filter(row => row.kind === 'view') };
    const shape = JSON.stringify([version, objects.map(row => [row.name, row.kind, row.columns.map(item => item.name)])]);
    return { catalog, id, shape, version, definitions: definitions?.rows ?? [] };
  } finally { await connection.close(); }
}

function sqliteRename(database, { source, target }) {
  let catalog, name;
  /** The definitions that SQLite keeps, with what of them names the target. */
  function definitionsOf(rows, comments) {
    const definitions = [], skipped = [];
    for (const [index, [kind, own, text]] of rows.entries()) {
      if (!text.toLowerCase().includes(target.name.toLowerCase()) && !/["`\]]/u.test(target.name)) continue;
      let hits;
      try { hits = definitionUsages(text, catalog, target, kind, comments); }
      catch (error) { if (!(error instanceof UnreadSql)) throw error; skipped.push(own); continue; }
      definitions.push({ kind, name: own, text, path: `/main/${kind}/${index}/${own.replace(/[/\\\u0000-\u001f]/gu, '_')}.sql`, hits: hits.map(hit => hit.type === kind ? { ...hit, type: 'held', note: FOLLOWS } : hit) });
    }
    return { definitions, skipped };
  }
  return {
    name: 'sqlite', title: 'SQLite', place: 'main', heldText: 'SQLite maintains these dependencies. Start Rename again and keep the view and trigger references included.',
    ownerOf(uri) {
      const own = database.describeEditorFile?.(uri);
      if (!own) return undefined;
      if (own.profileId !== source.id || own.database && own.database !== 'main') return 'other';
      return own.kind === 'console' || own.kind === 'query' ? own.kind : 'other';
    },
    revisionOf(document) {
      if (!database.sqlActionContext) return '';
      const action = database.sqlActionContext(document);
      if (!action?.edit || !action.run) return undefined;
      return JSON.stringify([action.profile, action.profileRevision]);
    },
    async read({ name: next, loaded, comments, signal }) {
      const { definitions: rows, ...schema } = await schemaOf(source, loaded, signal);
      ({ catalog } = schema); name = next;
      projected(catalog, target, name);
      return { schema, ...definitionsOf(rows, comments) };
    },
    usages: (text, _uri, comments) => renameUsages(text, catalog, target, name, comments),
    async assertSame({ schema }) {
      const latest = await schemaOf(source);
      if (latest.id !== schema.id || latest.shape !== schema.shape) throw Error('The SQLite schema changed. Start Rename again.');
    },
    options: ({ schema }) => ({
      async checkSqlite(connection, signal) {
        const version = (await connection.run('PRAGMA main.schema_version', { signal })).results[0].rows[0][0];
        if (version !== schema.version || await sqliteFileId(source.item.route().file) !== schema.id)
          throw Error('The SQLite schema changed. Start Rename again.');
      }
    }),
    assertAfter: () => source.assertCurrent()
  };
}

module.exports = { sqliteRename };
