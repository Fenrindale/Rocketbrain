'use strict';

// Rename of a table, a view, a column or a routine of a server, for src/db/rename-preview-vscode.js (docs/desktop-05800-rename-usages.md). The server gets the statement of the rename alone. What PostgreSQL,
// MySQL and MariaDB keep under the old name in their routines, triggers and views is changed in the tabs of these definitions, where it waits for Submit. Those of the other engines are only shown.

const { renameHits, carried, UnreadSql } = require('./rename-texts');
const { sameName, writeName } = require('./sql-names');

const TITLES = { postgresql: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', h2: 'H2', hsqldb: 'HSQLDB', derby: 'Apache Derby', firebird: 'Firebird', duckdb: 'DuckDB', oracle: 'Oracle', sqlserver: 'SQL Server' };
const EDITED = new Set(['postgresql', 'mysql', 'mariadb']);
const FOLLOWS = 'The server writes the new name here itself.', FIXED = 'This definition cannot be changed here. Change it by hand after the rename.', SHOWN = 'Rocketbrain does not change definitions of this engine. Look at this one after the rename.';
const UNSENT = 'This definition has changes that were not submitted. Submit or roll them back, or change the name there by hand.', ITSELF = 'The renamed object keeps the old name in its own text. Change it in its tab after the rename.';

/**
 * `source`: the data source as src/db/tree-objects-vscode.js has it. `subject`: { source, target } as src/db/sql-usages-vscode.js names them, and `usages` what that file gives of its search.
 * `definitions`: { of(item), isChanged(given), keep(given, { base, text, draft }), show() }, the tabs of the definitions; of() gives nothing for one that cannot be changed.
 * `speaks(uri)`: whether an SQL file of the project that belongs to no data source is read with this one.
 */
function serverRename(database, { source, subject, usages, definitions, speaks }) {
  const { target } = subject, { dialect } = subject.source, isPostgresql = dialect === 'postgresql', isEdited = EDITED.has(dialect), label = isEdited ? name => writeName(name, dialect) : source.names.label;
  let name;
  const same = (one, other) => String(one ?? '').toLowerCase() === String(other ?? '').toLowerCase();
  const optionsOf = item => usages.optionsOf(subject.source, undefined, item.home ?? item.schema);
  const hitsOf = (item, text, { loaded, comments }) => renameHits(text, target, name, { options: optionsOf(item), label, table: item.table && { schema: item.schema, name: item.table }, code: loaded, comments });
  /** PostgreSQL keeps the objects that a view and a trigger name, not their names. */
  const follows = ({ kind }) => isPostgresql && ['view', 'trigger'].includes(kind);
  const noted = (hits, note, type) => hits.map(({ replacement: _, ...hit }) => hit.type === 'code' ? { ...hit, type, note } : hit);

  async function definitionOf(item, chosen) {
    const own = { kind: item.kind, name: item.name, path: `/${[item.schema, item.kind, item.name].map(part => String(part).replace(/[/\\\u0000-\u001f]/gu, '_')).join('/')}.sql` };
    if (follows(item)) return { ...own, text: item.text, hits: noted(hitsOf(item, item.text, chosen), FOLLOWS, 'follows') };
    // Most definitions that hold the letters of the name do not mean the object.
    if (!hitsOf(item, item.text, chosen).length) return undefined;
    const given = definitions.of(item), read = given && await given.read({ isRefresh: true }), text = read?.text ?? item.text, hits = hitsOf(item, text, chosen);
    const isItself = item.kind === target.kind && sameName(item.name, target.name) && same(item.schema, target.schema);
    const why = !isEdited ? SHOWN : isItself ? ITSELF : !read?.base ? FIXED : definitions.isChanged(given) ? UNSENT : undefined;
    // PostgreSQL writes the new name around the body itself, as behind OWNER TO and COMMENT ON, but not where the routine calls itself.
    const body = isPostgresql && isItself && (/(\$\w*\$)[^]*\1|\bbegin\b[^]*\bend\b/iu.exec(text) ?? { index: text.length, 0: '' }), isInside = hit => hit.start >= body.index && hit.start < body.index + body[0].length;
    if (body) return { ...own, text, given, hits: hits.flatMap(hit => isInside(hit) ? noted([hit], why, 'kept') : noted([hit], FOLLOWS, 'follows')) };
    return { ...own, text, given, hits: why ? noted(hits, why, 'kept') : hits };
  }

  const ownerOf = uri => {
    const own = database.describeEditorFile?.(uri); if (own) return own.profileId !== source.id ? 'other' : ['console', 'query'].includes(own.kind) ? own.kind : 'other';
    return /\.sql$/iu.test(uri.path) && speaks(uri) ? 'file' : undefined;
  };
  return {
    name: dialect, title: TITLES[dialect] ?? 'database', place: target.schema, script: true, readsProject: true, heldText: 'These references belong to the rename. Start Rename again and keep them included.', ownerOf,
    revisionOf(document) {
      if (!database.sqlActionContext) return '';
      const action = database.sqlActionContext(document); return action?.edit ? JSON.stringify([action.profile, action.profileRevision]) : undefined;
    },
    async read({ name: next, loaded, comments, signal }) {
      name = next;
      if (!loaded && !comments) return { definitions: [], skipped: [], notes: [] };
      // The rename connects the source anyway, and without a connection there are no definitions to search.
      await source.connect?.();
      const stored = await usages.storedOf(subject.source, target), found = [], skipped = [];
      for (const item of stored.found) {
        if (signal.aborted) return { definitions: [], skipped: [], notes: [] };
        // Of a table only its foreign keys name another one, and the server follows there.
        if (item.kind === 'table') continue;
        try { const definition = await definitionOf(item, { loaded, comments }); if (definition) found.push(definition); }
        catch (error) { if (!(error instanceof UnreadSql)) throw error; skipped.push(item.name); }
      }
      return { definitions: found, skipped, notes: stored.notes };
    },
    /** A console can work in another schema than its data source begins in. */
    usages(text, uri, comments) {
      const at = isPostgresql ? database.editorSource?.(uri)?.database : undefined;
      return renameHits(text, target, name, { options: usages.optionsOf(subject.source, uri, at), label, comments });
    },
    assertAfter: () => source.assertCurrent(),
    /** The definitions are read again: the server may have written some of the new names itself. */
    async follow(list) {
      const kept = [], left = [];
      for (const { definition: { given, name: own, text }, edits } of list) {
        try {
          if (definitions.isChanged(given)) { left.push(own); continue; }
          const now = await given.read({ isRefresh: true }), changed = now.base && carried(text, edits, now.text, { dialect, from: target.name, to: name });
          if (changed === undefined) { left.push(own); continue; }
          if (changed === now.text) continue;
          await definitions.keep(given, { ...now, draft: changed }); kept.push(own);
        } catch { left.push(own); }
      }
      if (kept.length) definitions.show?.();
      return { kept, left };
    }
  };
}

module.exports = { serverRename };
