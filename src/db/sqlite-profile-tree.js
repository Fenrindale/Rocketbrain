'use strict';

const fs = require('node:fs/promises');
const { createTreeRows } = require('./source-tree');
const { createSqliteSource } = require('./live/sqlite-source');
const { sourceDocumentation } = require('./source-documentation');
const { nameMatcher } = require('./name-match');
const { sqliteName } = require('./live/sqlite-definition');
const { sqliteTarget } = require('./kept-outline');

// Show table preview in Quick Documentation reads this many rows unless the settings say otherwise, as DataGrip 2026.3 did (docs/desktop-04390-table-documentation.md).
const PREVIEW_ROWS = 10;
const { previewRows } = require('./grid-reads');
const { objectScript } = require('./sql-object-scope');
const { queryColumnAt } = require('./sql-query-names');

/** Reads the structure of a SQLite file in a process of its own. */
async function readOutline(file) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.outline(); } finally { await connection.close(); }
}

/** Reads the definition of one table, view or trigger the same way. */
async function readDefinition(file, name, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.definition(name, options); } finally { await connection.close(); }
}

/** Reads statements that make the objects of the file, see sqliteScript. */
async function readScript(file, what, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.script(what, options); } finally { await connection.close(); }
}

/** Reads the SQLite version and the Node.js version of node:sqlite the same way. */
async function readAbout(file) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.about(); } finally { await connection.close(); }
}

/** The statement that adds one column of a table, read the same way, see sqliteColumn. */
async function readColumn(file, table, column) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.column(table, column); } finally { await connection.close(); }
}

/** The first rows of a table for Quick Documentation, or how many rows it has, read the same way. */
async function readPreview(file, name, { count = false } = {}) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true }), target = `main.${sqliteName(name)}`;
  try {
    const [result] = (await connection.run(count ? `select count(*) from ${target}` : `select * from ${target} limit ${previewRows() || PREVIEW_ROWS}`, { maxRows: previewRows() || PREVIEW_ROWS })).results;
    return count ? { count: Number(result.rows[0]?.[0] ?? 0) } : { columns: result.columns.map(column => column.name), rows: result.rows };
  } finally { await connection.close(); }
}

/** Reads a table for the Create and Modify window, see sqliteTable. */
async function readTable(file, name, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.table(name, options); } finally { await connection.close(); }
}

/**
 * Another text after every commit, nothing when the file cannot be looked at. Windows writes the time of a file that a program holds open
 * late, so the counters that SQLite itself raises are read too: the one in the first bytes of the file, and with a log the one of its index.
 */
async function signOf(file) {
  const look = async (place, bytes) => {
    const handle = await fs.open(place, 'r');
    try {
      const { ino, size, mtimeNs } = await handle.stat({ bigint: true }), { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, 0);
      const read = buffer.toString('hex', 0, bytesRead);
      return { size, read, sign: `${ino} ${size} ${mtimeNs} ${read}` };
    } finally { await handle.close(); }
  };
  const beside = (end, bytes) => look(file + end, bytes).catch(error => { if (error.code !== 'ENOENT') throw error; });
  try {
    const { sign } = await look(file, 100), log = await beside('-wal', 32);
    // To read a file that nobody else has open leaves an empty log beside it, which says as little as none. Readers write into the index too,
    // so only its counters count.
    return log?.size ? `${sign} ${log.sign} ${(await beside('-shm', 48))?.read}` : sign;
  } catch { return undefined; }
}

/** The rows of the saved SQLite files. Each file is read when its row is opened for the first time, and again after `forget`. */
function createSqliteProfileTree(vscode, { adapter, options, contents, changed, read = readOutline, about = readAbout, definition = readDefinition, preview = readPreview, column: columnOf = readColumn, script = readScript }) {
  const rows = createTreeRows(vscode, options), { Collapsed } = vscode.TreeItemCollapsibleState, kept = new Map();
  const saved = (id, revision) => adapter.list().find(item => item.id === id && item.revision === revision);
  const sameFile = (row, entry) => entry && entry.revision === row.revision && entry.file === row.profile.file;
  const targetOf = row => sqliteTarget(row.id, row.revision, row.profile.file);
  const forgotten = row => sameFile(row, kept.get(row.id)) && kept.get(row.id).forgotten;
  function hideSchemas(row) {
    kept.set(row.id, { revision: row.revision, file: row.profile.file, forgotten: true });
    texts.delete(row.id);
  }
  // Replace only the entry for this read. An older read that finishes late cannot
  // overwrite a newer one or make its failure apply to a different file.
  function begin(row) {
    const before = kept.get(row.id), file = row.profile.file, started = contents?.begin();
    const reading = { revision: row.revision, file, value: sameFile(row, before) ? before.value : undefined };
    const source = contents && sqliteTarget(row.id, reading.revision, file);
    const current = () => kept.get(row.id) === reading && vscode.workspace.isTrusted && saved(row.id, reading.revision)?.profile.file === file;
    kept.set(row.id, reading);
    reading.outline = Promise.resolve().then(() => read(file)).then(found => {
      reading.value = { ...found, loadedAt: new Date().toISOString() };
      if (contents && current()) void contents.putOutline(source, reading.value, started);
      return reading.value;
    }, async error => {
      reading.failed = true;
      if (contents && !reading.value && current()) {
        const last = await contents.outline(source);
        if (last?.schemas) reading.value = last;
      }
      throw error;
    });
    return reading.outline;
  }
  async function outline(row) {
    for (;;) {
      const entry = kept.get(row.id);
      if (!sameFile(row, entry) && contents?.sqliteForgotten) {
        const empty = await contents.sqliteForgotten(targetOf(row));
        if (!vscode.workspace.isTrusted || saved(row.id, row.revision)?.profile.file !== row.profile.file)
          throw Error('The SQLite data source changed. Reopen Database Explorer.');
        if (kept.get(row.id) !== entry) continue;
        if (empty) { hideSchemas(row); changed?.(); }
      }
      if (forgotten(row)) return { forgotten: true, schemas: [] };
      const pending = (sameFile(row, entry) && entry.outline) || begin(row);
      let found;
      try { found = await pending; }
      catch (error) {
        const last = kept.get(row.id);
        if (last?.outline === pending) {
          if (!last.value) throw error;
          found = { ...last.value, lastKnown: true };
        }
      }
      if (!vscode.workspace.isTrusted || saved(row.id, row.revision)?.profile.file !== row.profile.file)
        throw Error('The SQLite data source changed. Reopen Database Explorer.');
      if (kept.get(row.id)?.outline === pending) return found;
    }
  }
  // Every text of Quick Documentation is read by a process of its own. What was read of a file is kept while the file stays the same.
  const texts = new Map();
  async function once(row, what, readText) {
    // Capture the cache before the first await. Clear Stored Sources can
    // detach it while the file or WAL header is being read.
    let own = texts.get(row.id);
    if (!sameFile(row, own)) texts.set(row.id, own = { revision: row.revision, file: row.profile.file, found: new Map() });
    const sign = await signOf(row.profile.file), key = JSON.stringify(what);
    if (sign === undefined || texts.get(row.id) !== own) return readText();
    if (own.sign !== sign) { own.sign = sign; own.found.clear(); }
    if (!own.found.has(key)) {
      const reading = Promise.resolve().then(readText);
      own.found.set(key, reading);
      reading.catch(() => { if (own.found.get(key) === reading) own.found.delete(key); });
    }
    return own.found.get(key);
  }
  const definitionOf = (row, name, options = {}) => once(row, ['definition', name, options], () => definition(row.profile.file, name, options));
  const columnTextOf = (row, table, column) => once(row, ['column', table, column], () => columnOf(row.profile.file, table, column));
  const forget = id => {
    const entry = kept.get(id);
    if (entry?.forgotten) return;
    if (entry?.value) kept.set(id, { revision: entry.revision, file: entry.file, value: entry.value, failed: entry.failed });
    else kept.delete(id);
    texts.delete(id);
  };
  function objectRow(row, object, lastKnown = false) {
    const objectTarget = { profileId: row.id, revision: row.revision, object: { name: object.name, kind: object.kind } };
    return { kind: 'sqlite-object', contextValue: 'rocketbrain.sqliteObject', objectTarget,
      ...(lastKnown && { description: 'last known', tooltip: 'The SQLite file could not be read again. These are its last known objects.' }),
      command: { command: 'rocketbrain.sqlite.openSavedObject', title: 'Open Data', arguments: [objectTarget] } };
  }
  async function children(node) {
    const row = saved(node.profileId, node.profileRevision);
    if (!row) return [];
    try {
      const found = await outline(row);
      if (found.forgotten) return [rows.row(node, 'No schemas selected', { id: 'none', kind: 'source-empty', description: '…' })];
      return rows.outlineRows(node, { ...found, schemas: found.schemas.map(schema => ({ ...schema,
        // A column of a table can show its Quick Documentation (docs/desktop-04400-column-documentation.md).
        objects: schema.objects.map(object => ({ name: object.name, kind: object.kind, row: objectRow(row, object, found.lastKnown), details: () => object.kind !== 'table' ? object
          : { ...object, columns: object.columns?.map(column => ({ ...column, row: { contextValue: 'rocketbrain.sqliteColumn' } })) } })) })) });
    } catch (error) { return [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })]; }
  }
  const labelOf = item => typeof item.label === 'string' ? item.label : item.label?.label;
  // What the code box of a view column or a routine says: SQLite keeps no statement for either
  // (docs/desktop-04420-trigger-and-routine-documentation.md).
  const NO_TEXT = '-- SQLite stores no definition for it';
  // The name under the caret of a SQL console and the statement around it; strings and comments are skipped and a quoted name keeps
  // its text (docs/desktop-04430-editor-documentation.md).
  const WORDS = new Set(['as', 'on', 'where', 'join', 'inner', 'left', 'right', 'full', 'cross', 'outer', 'natural', 'using', 'group', 'order',
    'limit', 'union', 'except', 'intersect', 'having', 'set', 'values', 'select', 'from', 'window', 'returning', 'and', 'or', 'not', 'into', 'update']);
  function nameAt(text, offset) {
    const tokens = [], pattern = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:[^']|'')*'?|"((?:[^"]|"")*)"?|`((?:[^`]|``)*)`?|\[([^\]]*)\]?|([\p{L}_][\p{L}\p{N}_$]*)|([;.,()])|\s+|./gu;
    for (const match of text.matchAll(pattern)) {
      const [whole, double, back, square, word, mark] = match, start = match.index, end = start + whole.length;
      if (word !== undefined) tokens.push({ name: word, word: true, start, end });
      else if (double !== undefined) tokens.push({ name: double.replace(/""/gu, '"'), start, end });
      else if (back !== undefined) tokens.push({ name: back.replace(/``/gu, '`'), start, end });
      else if (square !== undefined) tokens.push({ name: square, start, end });
      else if (mark !== undefined) tokens.push({ mark, start, end });
    }
    const at = tokens.findIndex(token => token.name !== undefined && token.start <= offset && offset <= token.end);
    if (at < 0) return undefined;
    let first = at, last = at;
    while (first > 0 && tokens[first - 1].mark !== ';') first -= 1;
    while (last < tokens.length - 1 && tokens[last + 1].mark !== ';') last += 1;
    const statement = tokens.slice(first, last + 1), index = at - first;
    const qualifier = index >= 2 && statement[index - 1].mark === '.' && statement[index - 2].name !== undefined ? statement[index - 2].name : undefined;
    return { name: tokens[at].name, qualifier, statement };
  }
  const tree = {
    /** The schemas, tables, views and columns of the saved files whose names hold the term, for Search Everywhere
     *  (docs/desktop-04610-search-everywhere-sqlite.md, docs/desktop-04620-search-everywhere-definition.md). The kinds are those asked;
     *  a file that cannot be read contributes only its last known names. A schema stands in the data source, a column in its schema and table. */
    async search(term, kinds = ['table', 'view'], isWanted = () => true) {
      const match = nameMatcher(term), wanted = new Set(kinds), found = [];
      if (!vscode.workspace.isTrusted || !String(term ?? '').trim() || !['schema', 'table', 'view', 'column', 'index', 'constraint', 'trigger'].some(kind => wanted.has(kind))) return found;
      for (const row of adapter.list()) {
        if (!vscode.workspace.isTrusted) return [];
        if (!isWanted(row.id)) continue;
        const add = (name, places, item) => { const hit = match(String(name), places); if (hit) found.push({ name, source: row.profile.name, ...hit, ...item }); };
        let read;
        try { read = await outline(row); } catch { continue; }
        for (const schema of read.schemas ?? []) {
          if (wanted.has('schema')) add(schema.name, [], { kind: 'schema', schema: row.profile.name, target: { profileId: row.id, revision: row.revision, schema: schema.name } });
          for (const object of schema.objects ?? []) {
            if (object.system) continue;
            const kind = object.kind === 'view' ? 'view' : 'table', target = objectRow(row, object).objectTarget;
            if (wanted.has(kind)) add(object.name, [schema.name], { kind, schema: schema.name, target });
            const within = `${schema.name}.${object.name}`, places = [schema.name, object.name];
            if (wanted.has('column')) for (const column of object.columns ?? []) add(column.name, places, { kind: 'column', schema: within, target: { ...target, column: column.name } });
            // The indexes SQLite makes for keys are found too, as DataGrip finds them.
            if (wanted.has('index')) for (const index of object.indexes ?? []) add(index.name, places, { kind: 'index', schema: within,
                target: { ...target, index: { name: index.name, unique: index.unique === true, columns: index.columns ?? [] } } });
            // Keys, and the foreign keys and checks that have a name; SQLite keeps no text of their own.
            if (wanted.has('constraint')) for (const part of [...object.keys ?? [], ...object.foreignKeys ?? [], ...object.checks ?? []]) if (part?.name)
              add(part.name, places, { kind: 'constraint', schema: within, target: { ...target, constraint: part.name } });
            if (wanted.has('trigger')) for (const trigger of object.triggers ?? [])
              add(trigger.name, places, { kind: 'trigger', schema: within, target: { ...target, trigger: trigger.name } });
          }
        }
      }
      return found;
    },
    /** The definition of a table or view found by search, for the Preview of Search Everywhere (docs/desktop-04620-search-everywhere-definition.md). */
    async definitionText(target) {
      const row = saved(target?.profileId, target?.revision);
      if (!row || forgotten(row)) return '-- The SQLite data source changed. Search again.';
      if (typeof target.object?.name !== 'string' || typeof target.constraint === 'string') return NO_TEXT;
      if (typeof target.column === 'string') return (await columnTextOf(row, target.object.name, target.column)).text;
      if (typeof target.trigger === 'string') return (await definitionOf(row, target.trigger, { kind: 'trigger' })).text;
      if (typeof target.index?.name === 'string') {
        const index = { kind: 'index', name: target.index.name, table: target.object.name, unique: target.index.unique, columns: target.index.columns };
        return once(row, index, () => script(row.profile.file, index, { bare: true }));
      }
      return (await definitionOf(row, target.object.name)).text;
    },
    /** Quick Documentation of a saved file (docs/desktop-04380-data-source-documentation.md). DataGrip 2026.3 named the case
     *  sensitivity of a SQLite file so; the driver is node:sqlite, which Rocketbrain uses in place of a JDBC driver. */
    async documentation(id) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const [found, told] = await Promise.all([outline(row), once(row, 'about', () => about(row.profile.file))]);
      return sourceDocumentation({ title: row.profile.name, dialect: 'SQLite', product: 'SQLite', version: told?.version,
        caseSensitivity: 'plain=mixed, delimited=mixed', driver: told?.node ? `node:sqlite (Node.js ${told.node})` : 'node:sqlite', outline: found });
    },
    /** Quick Documentation of a table or a view: where it is and its definition, as the DDL editor writes it; a view keeps its own text
     *  (docs/desktop-04390-table-documentation.md). The outline of a SQLite file has the objects of main only. */
    async tableDocumentation(id, name) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const found = await definitionOf(row, name);
      return { title: found.name ?? name, rows: [['Data Source', row.profile.name], ['Schema', 'main'], [found.kind === 'view' ? 'View' : 'Table', found.name ?? name]],
        contents: [], code: found.text.trimEnd(),
        ...(previewRows() && { preview: { profileId: id, name: found.name ?? name } }) };
    },
    /** Quick Documentation of a column of a table: where it is and the statement that adds it (docs/desktop-04400-column-documentation.md). */
    async columnDocumentation(id, table, column) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const found = await columnTextOf(row, table, column);
      return { title: found.column, rows: [['Data Source', row.profile.name], ['Schema', 'main'], ['Table', found.table], ['Column', found.column]], contents: [], code: found.text };
    },
    /** Quick Documentation of the name under the caret of a SQL console of a saved file: a table or a view of main, or a column of the
     *  one table or view of the statement that has it (docs/desktop-04430-editor-documentation.md, docs/desktop-04450-view-names-in-console.md). */
    async nameDocumentation(id, text, offset) {
      const row = adapter.list().find(item => item.id === id);
      const found = row && typeof text === 'string' && Number.isInteger(offset) ? nameAt(text, offset) : undefined;
      if (!found) return undefined;
      const tables = (await outline(row)).schemas.find(schema => schema.name === 'main')?.objects.filter(object => ['table', 'view'].includes(object.kind)) ?? [];
      const same = (one, other) => one.toLowerCase() === other.toLowerCase(), table = name => tables.find(object => same(object.name, name));
      if (!found.qualifier && table(found.name)) return tree.tableDocumentation(id, table(found.name).name);
      // The tables and views the statement names, and the names it gives them.
      const named = new Map();
      found.statement.forEach((token, index) => {
        const object = token.name !== undefined && found.statement[index - 1]?.mark !== '.' ? table(token.name) : undefined;
        if (!object) return;
        named.set(token.name.toLowerCase(), object);
        const next = found.statement[index + 1], alias = next?.word && same(next.name, 'as') ? found.statement[index + 2] : next;
        if (alias?.name !== undefined && !(alias.word && WORDS.has(alias.name.toLowerCase()))) named.set(alias.name.toLowerCase(), object);
      });
      const candidates = found.qualifier ? [named.get(found.qualifier.toLowerCase()) ?? table(found.qualifier)].filter(Boolean) : [...new Set(named.values())];
      const owners = candidates.filter(object => object.columns?.some(column => same(column.name, found.name)));
      // A column of several tables is that of the first one in FROM, and one of a subquery that of the table below it.
      const through = owners.length === 1 ? undefined : queryColumnAt(objectScript(text, { dialect: 'sqlite' }), offset, { dialect: 'sqlite', database: 'main', tables: tables.filter(object => object.kind === 'table'), views: tables.filter(object => object.kind === 'view') });
      const owner = through ? table(through.table) : owners[0]; if (!owner || owners.length !== 1 && !through) return undefined;
      const column = through?.column ?? owner.columns.find(item => same(item.name, found.name)).name;
      return owner.kind === 'view' ? tree.viewColumnDocumentation(id, owner.name, column) : tree.columnDocumentation(id, owner.name, column);
    },
    /** Quick Documentation of a schema: its name and when the tree read the file, which DataGrip 2026.3 calls the time it introspected
     *  the schema (docs/desktop-04410-schema-and-key-documentation.md). */
    async schemaDocumentation(id, schema) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const found = await outline(row);
      if (!found.schemas.some(item => item.name === schema)) return undefined;
      return { title: schema, heading: ['Schema', schema], rows: [], contents: [], lines: [`Introspected at ${new Date(found.loadedAt).toLocaleString()}`] };
    },
    /** Quick Documentation of a key, a foreign key, a check or an index of a table: where it is, and the name of an index. */
    async elementDocumentation(id, table, kind, name) {
      const row = adapter.list().find(item => item.id === id);
      if (!row || !['key', 'foreign key', 'check', 'index'].includes(kind)) return undefined;
      return { title: name, rows: [['Data Source', row.profile.name], ['Schema', 'main'], ['Table', table], ...kind === 'index' ? [['Index', name]] : []], contents: [] };
    },
    /** Quick Documentation of a column of a view: where it is, and no statement (docs/desktop-04420-trigger-and-routine-documentation.md). */
    async viewColumnDocumentation(id, view, column) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      return { title: column, rows: [['Data Source', row.profile.name], ['Schema', 'main'], ['View', view], ['Column', column]], contents: [], code: NO_TEXT };
    },
    /** Quick Documentation of a trigger of a table: where it is and the statement the file keeps for it. */
    async triggerDocumentation(id, table, name) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const found = await definitionOf(row, name, { kind: 'trigger' });
      return { title: found.name ?? name, rows: [['Data Source', row.profile.name], ['Schema', 'main'], ['Table', table], ['Trigger', found.name ?? name]], contents: [], code: found.text.trimEnd() };
    },
    /** Quick Documentation of a collation, a module or a routine below Server Objects. A module shows nothing but the More button,
     *  as in DataGrip 2026.3; a routine has no statement in SQLite. */
    async serverDocumentation(id, kind, name) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      if (kind === 'module') return { title: name, rows: [], contents: [] };
      if (kind === 'collation') return { title: name, rows: [['Data Source', row.profile.name], ['Collation', name]], contents: [] };
      return kind === 'routine' ? { title: name, rows: [['Data Source', row.profile.name], ['Routine', name]], contents: [], code: NO_TEXT } : undefined;
    },
    /** Quick Documentation of a row of this tree; nothing for a folder, a trigger of a view or a row of another tree. */
    async rowDocumentation(item) {
      if (item?.kind === 'sqlite-profile') return tree.documentation(item.profileId);
      const up = kind => { let found = item.parent; while (found && found.kind !== kind) found = found.parent; return found; };
      if (item?.kind === 'sqlite-object') {
        const { profileId, object } = item.objectTarget ?? {};
        return ['table', 'view'].includes(object?.kind) ? tree.tableDocumentation(profileId, object.name) : undefined;
      }
      if (item?.kind === 'source-schema') { const source = up('sqlite-profile'); return source ? tree.schemaDocumentation(source.profileId, labelOf(item)) : undefined; }
      if (item?.kind !== 'source-element') return undefined;
      // Collations, modules and routines are below Server Objects of the data source.
      if (['collation', 'module', 'routine'].includes(item.elementKind)) {
        const source = up('sqlite-profile');
        return source ? tree.serverDocumentation(source.profileId, item.elementKind, labelOf(item)) : undefined;
      }
      // A column, a key and the like are below a folder below their table or view.
      const target = up('sqlite-object')?.objectTarget;
      if (!target) return undefined;
      const { profileId, object } = target;
      if (item.elementKind === 'column') return item.contextValue === 'rocketbrain.sqliteColumn' ? tree.columnDocumentation(profileId, object.name, labelOf(item))
        : object.kind === 'view' ? tree.viewColumnDocumentation(profileId, object.name, labelOf(item)) : undefined;
      if (object.kind !== 'table') return undefined;
      return item.elementKind === 'trigger' ? tree.triggerDocumentation(profileId, object.name, labelOf(item)) : tree.elementDocumentation(profileId, object.name, item.elementKind, labelOf(item));
    },
    /** Show table preview and its count line ask for this. */
    async tablePreview(id, name, { count = false } = {}) {
      const row = adapter.list().find(item => item.id === id);
      return row ? preview(row.profile.file, name, { count }) : undefined;
    },
    /** Reads a file anew: at once for `refresh`, else when its row is opened. */
    forget,
    async clearCached(nodes, schemas) {
      if (!vscode.workspace.isTrusted || !nodes.length || !schemas && nodes.length !== 1)
        throw Error('Choose a saved SQLite data source.');
      // Validate the whole selection before clearing anything.
      const selected = nodes.map(node => {
        const row = node?.kind === 'sqlite-profile' && saved(node.profileId, node.profileRevision);
        if (!row) throw Error('Select the SQLite data sources again in Database Explorer.');
        return row;
      });
      if (!schemas) return void texts.delete(selected[0].id);
      await Promise.all(selected.map(row => {
        hideSchemas(row);
        return contents?.forgetSqlite(targetOf(row));
      }));
    },
    unavailable(id, revision) {
      const entry = kept.get(id);
      return !!entry?.failed && entry.revision === revision;
    },
    useSaved(id, target) {
      const entry = kept.get(id);
      const row = entry?.failed && vscode.workspace.isTrusted && saved(id, entry.revision);
      if (!row || row.profile.file !== entry.file) return false;
      const source = sqliteTarget(id, entry.revision, entry.file);
      if (source.target !== target) return false;
      const value = contents.peekOutline(source);
      if (value?.forgotten) { hideSchemas(row); return true; }
      if (!value?.schemas || entry.value === value) return false;
      entry.value = value;
      return true;
    },
    async diagramOutline(id, revision) {
      const row = saved(id, revision);
      if (!row || !vscode.workspace.isTrusted) return;
      // A diagram opens the file independently of Explorer. If that open
      // failed after Explorer's last success, verify the file again first.
      const entry = kept.get(id);
      if (sameFile(row, entry) && !entry.failed && entry.value && entry.outline) {
        await entry.outline.catch(() => {});
        if (!vscode.workspace.isTrusted || saved(id, revision)?.profile.file !== row.profile.file) return;
        if (kept.get(id) === entry && !entry.failed) forget(id);
      }
      return outline(row);
    },
    discard(id) {
      kept.delete(id);
      texts.delete(id);
      void contents?.forget(`sqlite:${id}`);
    },
    // Bring the tree up to date when a file that was unavailable returns.
    async beforeUse(id, revision) {
      const previous = kept.get(id);
      if (!previous?.failed || previous.revision !== revision) return false;
      await tree.refresh(id, revision);
      return true;
    },
    async refresh(id, revision) {
      const row = saved(id, revision);
      if (!vscode.workspace.isTrusted || !row) throw Error('The SQLite data source changed. Reopen Database Explorer.');
      texts.delete(id);
      await begin(row);
    },
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const node = new vscode.TreeItem(row.profile.name, Collapsed);
        return Object.assign(node, { id: 'sqlite-profile:' + row.id, kind: 'sqlite-profile', profileId: row.id, profileRevision: row.revision, contextValue: 'rocketbrain.sqliteProfileActive',
          iconPath: new vscode.ThemeIcon('database'), tooltip: row.profile.name + '\n' + row.profile.file, description: forgotten(row) ? '…' : '1', children: () => children(node) });
      });
    }
  };
  return tree;
}

module.exports = { createSqliteProfileTree, readOutline, readDefinition, readScript, readTable, readPreview, readColumn, PREVIEW_ROWS };
