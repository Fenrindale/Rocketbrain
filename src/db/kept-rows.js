'use strict';

// The rows below a saved MySQL or MariaDB data source in Database Explorer. They are drawn from what was read of the source last
// (db/mysql-sources.js), so they are the same with and without a connection. Drawing them never connects and asks no server for tables. A row
// names its source, its connection and its schema: an action that takes one has to go there and nowhere else (db/live-row.js).

const { noSchemas } = require('./engine-tree');
const { mysqlDetail } = require('./mysql-tree-detail');
const { isRetainedTable } = require('./catalog-origin');

const MOVED = 'The settings of this data source were changed after it was connected. These are the objects of the server before. Refresh reads the new one.';
const NOT_READ = 'Not introspected';
// What a read of a schema does not tell. A connected server is asked for them when a schema is opened that is not the default one.
const ASKED = { event: 'events', package: 'packages', 'package-body': 'package bodies' }, MAX_PAGES = 10;
const keyOf = record => (record.db ? record.tableLayoutConnection : undefined) ?? record.key;
const defaultOf = record => (record.db ? record.metadata?.database ?? record.database : undefined) ?? record.profile?.database;
const isReadOnly = record => [record.profile, record.connectedProfile].some(profile => profile?.writeProtection?.connectionReadOnly);
const isMoved = record => Boolean(record.db) && record.savedKey !== undefined && record.savedKey !== record.key;
const NO_SERVER = { collations: [], users: [], isCurrent: true };
// The first words of the ids of other rows. A schema can have such a name, and then its tables say what they are.
const TAKEN = ['schema', 'uninspected-schema', 'more-namespaces'];

/**
 * What a row below a source carries of where it belongs. `catalogConnection` is the same with and without a connection as long as the source leads
 * to the same place; `catalogEpoch` is that of the tree connection and undefined without one. `catalogDatabase` is the default schema of the source,
 * so a row whose `schemaName` is another one stands outside the schema its connection works in.
 */
function catalogBinding(record, schema) {
  return { sourceId: record.id, catalogConnection: keyOf(record), catalogEpoch: record.db ? record.epoch : undefined, catalogDatabase: defaultOf(record), catalogProfileId: record.id,
    catalogProfileRevision: record.revision, catalogOffline: Boolean(record.offlineMetadata), ...schema !== undefined && { schemaName: schema } };
}

/**
 * sources: those of db/mysql-sources.js. rows: the makers of db/source-tree.js. options(): the View Options. catalog(): the schema catalog, or undefined
 * before there is one. isSwitching(): one connection takes the place of another just now. takeOver(() => [[old id, new id]]): rows that had other ids in an
 * older version. changed(sourceId): what is below this source, or its own row, has to be drawn again.
 */
function createKeptRows(vscode, { sources, rows, options, catalog = () => undefined, isSwitching = () => false, takeOver = () => {}, changed = () => {} }) {
  // absent: files that were looked for and are not there. looked: those the row of a source made the tree look for, which it does once. loading: those the tree is
  // reading itself, whose event says nothing new. listed, others: what the server answered over one connection. served: the connection over which a source was asked for its Server Objects. drawn: what the row of a source showed last.
  const absent = new Set(), looked = new Set(), loading = new Set(), listed = new Map(), others = new Map(), drawn = new Map(), served = new Map();
  const mark = (record, schema) => JSON.stringify([record.id, keyOf(record), record.target ?? null, schema ?? null]);
  const isSame = (one, other, isSensitive) => one === other || isSensitive === false && one.toLowerCase() === other.toLowerCase();

  /** Looks once on the disk for the head of a source, or for one schema of it. The row of the source was drawn before that. */
  async function look(record, schema) {
    const own = mark(record, schema); loading.add(own);
    try { if (!await (schema === undefined ? sources.head(record.id) : sources.load(record.id, schema)) && vscode.workspace?.isTrusted !== false) absent.add(own); }
    finally { loading.delete(own); if (isOther(record)) changed(record.id); }
  }
  const isUnseen = (record, schema) => !(schema === undefined ? sources.peekHead(record.id) : sources.peek(record.id, schema)) && !absent.has(mark(record, schema));

  /** The names of all schemas as the server gave them last: { names, truncated, isSensitive }. Undefined while nobody knows them. */
  function namesOf(record) {
    const head = sources.peekHead(record.id), kept = head?.names && { names: head.names, truncated: Boolean(head.truncated), isSensitive: head.tableNameCaseSensitive };
    if (kept && (!kept.truncated || !record.db)) return kept;
    if (record.db) ask(record);
    const own = listed.get(record.id); return own?.connection === keyOf(record) && own.value || kept;
  }
  /** Only Refresh keeps the names. A source that was connected without one is asked for them, once for each connection and never beside a read, which may bring them. */
  function ask(record) {
    const { id, epoch } = record, before = listed.get(id); if (isSwitching() || before?.epoch === epoch) return;
    const own = { epoch, connection: keyOf(record), value: before?.connection === keyOf(record) ? before.value : undefined }; listed.set(id, own);
    void (async () => {
      while (record.jobs?.length) await Promise.allSettled(record.jobs.map(({ over }) => over));
      const head = await sources.head(id); if (record.epoch !== epoch || head?.names && !head.truncated) return;
      const found = await catalog()?.visibleSchemas?.(id); if (!found || listed.get(id) !== own) return;
      own.value = { names: found.names, truncated: Boolean(found.truncated), isSensitive: undefined }; changed(id);
    })().catch(() => { /* The number of schemas stays unknown until the next connection. */ });
  }
  /** The shown schemas that have a row: those that were read, and those the server has or may have. One that is gone from the server has none. */
  function schemasOf(record) {
    const known = namesOf(record);
    return sources.shown(record.id).filter(schema => sources.peek(record.id, schema) || !known || known.truncated || known.names.some(name => isSame(name, schema, known.isSensitive)));
  }
  /** Whether anything was ever read of a source. The disk answers a moment later, and then its row is drawn again. */
  function isRead(record) {
    const { id } = record;
    if (record.db || sources.peekHead(id) || sources.shown(id).some(schema => sources.peek(id, schema)) || sources.phaseOf(id) === 'kept' || record.kept?.value) return true;
    // A console may be connected while the tree is not. Nobody else looks for the files then.
    if (vscode.workspace?.isTrusted !== false && isUnseen(record) && !looked.has(mark(record))) { looked.add(mark(record)); void look(record).catch(() => {}); }
    return false;
  }
  function countOf(record) {
    const schemas = schemasOf(record), known = namesOf(record); if (!known) return `${schemas.length} of ?`;
    const more = schemas.filter(schema => !known.names.some(name => isSame(name, schema, known.isSensitive))).length;
    return `${schemas.length} of ${known.names.length + more}${known.truncated ? '+' : ''}`;
  }

  const newRow = (label, hasArrow, values) => Object.assign(new vscode.TreeItem(label, vscode.TreeItemCollapsibleState[hasArrow ? 'Collapsed' : 'None']), values);
  const idOf = (record, ...rest) => JSON.stringify([keyOf(record), ...rest]), tableIdOf = (record, schema, name) => idOf(record, schema, ...TAKEN.includes(schema) ? ['table'] : [], name);
  const recordOf = row => sources.record(row.catalogProfileId ?? row.profileId);
  /** The record a row was drawn from, or undefined when the source is gone or leads elsewhere by now. */
  function recordAt(row) { if (!sources.has(row.catalogProfileId)) return undefined; const record = recordOf(row); return keyOf(record) === row.catalogConnection ? record : undefined; }
  function excludedOf(record) {
    const hidden = new Set((catalog()?.selection?.(record.id)?.excluded ?? []).map(({ schema, kind, name }) => JSON.stringify([schema, kind, name])));
    return (schema, kind, name) => hidden.size > 0 && hidden.has(JSON.stringify([schema, kind, name]));
  }
  /** Why the objects of a schema are the last known ones: a function of the name of an object, which gives the reason, '' for one without words, or undefined. */
  function staleIn(record, schema, { refresh }) {
    const all = isMoved(record) ? MOVED : sources.staleReason(record.id, schema), some = new Map((refresh?.staleObjects ?? []).map(({ name, reason }) => [name, reason ?? '']));
    return name => all ?? some.get(name);
  }
  const visible = kind => rows.visible(['procedure', 'function'].includes(kind) ? 'routine' : kind);
  /** The tables and views of a schema that are shown. Those of the default schema are the very objects of `state.schema` while the source is in front. */
  function tablesIn(record, schema, found) {
    const isHidden = excludedOf(record);
    return [...found.tables, ...found.views].filter(({ kind, name }) => ['table', 'view'].includes(kind) && visible(kind) && !isHidden(schema, kind, name));
  }
  function routinesIn(record, schema, { routines = [], coverage = {} }, wanted) {
    const isHidden = excludedOf(record);
    return coverage.routines !== 'loaded' ? [] : routines.map(({ name, type }) => ({ schema, kind: String(type).toLowerCase(), name }))
      .filter(({ kind, name }) => ['procedure', 'function'].includes(kind) && visible(kind) && (!wanted || wanted === kind) && !isHidden(schema, kind, name));
  }

  // --- the rows ---

  /** Puts on the row of a source what this module knows of it: its arrow, its count, and whether it was ever read. The row itself stays the same object. */
  function describe(row) {
    const record = sources.record(row.profileId), was = isRead(record);
    Object.assign(row, { command: undefined, collapsibleState: vscode.TreeItemCollapsibleState.Collapsed, description: was ? countOf(record) : undefined, contextValue: was ? 'rocketbrain.connectionProfileActive' : 'rocketbrain.connectionProfile' });
    drawn.set(record.id, signatureOf(record));
    return row;
  }
  /**
   * What the menu and the icon of a row go by, behind its context value (desktop/introspection-level-rows.cjs): the level that was set there, the one it gets without that, and
   * the one the row shows, which is that of the last read where the number of objects decides, with 0 for none, for the number of objects and for not read. '' for rows of other engines.
   */
  function levelMark(row) {
    const id = row?.kind === 'profile' ? row.profileId : row?.catalogProfileId; if (!sources.levelOf || typeof id !== 'string' || !sources.has(id)) return '';
    if (row.kind === 'profile') { const { own, used } = sources.levelOf(id); return `#${own ?? 0}.0.${used && (own ?? used) || 0}${options().levelIcons && used ? '!' : ''}`; }
    if (row.schemaName === undefined) return `#0.${sources.levelOf(id).own ?? 0}.0`;
    const { own, inherited, used } = sources.levelOf(id, row.schemaName);
    return row.kind === 'schema' ? `#${own ?? 0}.${inherited ?? 0}.${used && (own ?? inherited ?? used) || 0}${options().levelIcons && used ? '!' : ''}` : `#0.${own ?? inherited ?? 0}.0`;
  }
  // The names of the schemas are in it too: one may take the place of another and the count stays.
  const isOther = record => sources.has(record.id) && drawn.has(record.id) && signatureOf(record) !== drawn.get(record.id);
  const signatureOf = record => { const was = isRead(record); return JSON.stringify([was, keyOf(record), record.epoch, record.profile?.name, isMoved(record), was && countOf(record), was && schemasOf(record), sources.levelOf?.(record.id), was && schemasOf(record).map(schema => sources.levelOf?.(record.id, schema))]); };

  /** The rows of the schemas of a source, out of memory: what lies on the disk only is left out until it was read from there. `parent`: the row of the source. */
  function schemaRowsNow(parent) {
    const record = sources.record(parent.profileId); if (!isRead(record)) return [];
    const { allNamespaces, databasesAndSchemas } = options(), schemas = schemasOf(record), known = namesOf(record), offer = allNamespaces && known ? catalog()?.currentOffer?.(record.id) : undefined;
    const gray = offer ? known.names.filter(name => !schemas.some(schema => isSame(name, schema, known.isSensitive))) : [];
    const make = self => [...schemas.map(name => schemaRow(record, self, name)), ...gray.map(name => grayRow(record, self, name, offer)),
      ...offer && known.truncated && record.db ? [moreRow(record, self, known.names.length, offer)] : []];
    if (!schemas.length && !gray.length && !sources.shown(record.id).length) return [noSchemas(rows, parent), ...serverRows(record, parent)];
    return [...databasesAndSchemas ? [rows.folder(parent, 'schemas', schemas.length, { id: `schemas:${keyOf(record)}`, schemaFolder: true, children: make })] : make(parent), ...serverRows(record, parent)];
  }
  /** The same once everything these rows need was read from the disk. A promise only where something has to be. */
  function schemaRows(parent) {
    const record = sources.record(parent.profileId), waits = [];
    if (vscode.workspace?.isTrusted === false) return [];
    if (isUnseen(record)) waits.push(look(record));
    for (const schema of sources.shown(record.id)) if (isUnseen(record, schema)) waits.push(look(record, schema));
    if (!waits.length) return schemaRowsNow(parent);
    return Promise.allSettled(waits).then(() => sources.has(record.id) ? schemaRowsNow(parent) : []);
  }
  function schemaRow(record, parent, name) {
    const found = sources.peek(record.id, name), readAt = found?.loadedAt ? new Date(found.loadedAt) : undefined;
    return newRow(name, Boolean(found), { id: idOf(record, 'schema', name), kind: 'schema', parent, contextValue: isReadOnly(record) ? 'rocketbrain.schemaReadOnly' : 'rocketbrain.schema',
      iconPath: found || !vscode.ThemeColor ? new vscode.ThemeIcon('symbol-namespace') : new vscode.ThemeIcon('symbol-namespace', new vscode.ThemeColor('disabledForeground')),
      description: !found ? NOT_READ : record.offlineMetadata && name === defaultOf(record) ? 'offline metadata active' : options().schemaRefreshTime && Number.isFinite(readAt?.getTime()) ? `Refreshed ${readAt.toLocaleString()}` : isMoved(record) ? 'last known' : undefined,
      tooltip: !found ? 'Nothing is kept of this schema. Refresh reads it.' : isMoved(record) ? MOVED : undefined, ...catalogBinding(record, name), children() { return below(this, objectRows); } });
  }
  function grayRow(record, parent, name, offer) {
    return newRow(name, false, { id: idOf(record, 'uninspected-schema', name), kind: 'uninspectedSchema', parent, contextValue: 'rocketbrain.uninspectedSchema', schemaCatalogOffer: offer, description: NOT_READ,
      tooltip: 'Select this schema and click Refresh to introspect it.', iconPath: new vscode.ThemeIcon('symbol-namespace', vscode.ThemeColor ? new vscode.ThemeColor('disabledForeground') : undefined), ...catalogBinding(record, name) });
  }
  function moreRow(record, parent, count, offer) {
    const row = newRow('More namespaces…', false, { id: idOf(record, 'more-namespaces', count), kind: 'moreNamespaces', parent, schemaCatalogOffer: offer });
    row.command = { command: 'rocketbrain.schemaCatalog.loadMoreNamespaces', title: 'More Namespaces', arguments: [row] };
    return row;
  }

  /**
   * The collations and the users of the server as they are known now. Refresh reads them. A source that was connected without one is asked for them, once for each connection and
   * never beside a read, which may bring them. Nobody waits for it: the rows are drawn again when there is something new.
   */
  function serverOf(record) {
    const { id, epoch } = record, now = () => sources.peekServer?.(id) ?? NO_SERVER, known = now(); if (!record.db || known.isCurrent || isSwitching() || served.get(id) === epoch) return known;
    served.set(id, epoch);
    void (async () => {
      while (record.jobs?.length) await Promise.allSettled(record.jobs.map(({ over }) => over));
      if (record.epoch !== epoch || now().isCurrent || !await sources.askServer(id)) return;
      const lists = ({ collations, users, isOwnOnly }) => JSON.stringify([collations, users, isOwnOnly]); if (lists(now()) !== lists(known)) changed(id);
    })().catch(() => { /* They are asked for again over the next connection. */ });
    return known;
  }
  /** Server Objects with the folders of what the server has, after the schemas. Without the row above them, by View Options, the folders stand there themselves. */
  function serverRows(record, parent) {
    const end = isReadOnly(record) ? '.fixed' : '', idIn = (...rest) => idOf(record, null, ...rest);
    const make = (self, label, hasArrow, kind, place, values) => newRow(label, hasArrow, { kind, parent: self, serverPlace: place, contextValue: `rocketbrain.server.${place}${end}`, ...catalogBinding(record), ...values });
    // Taken anew each time a row is opened: a schema that was read since then draws nothing here.
    const listOf = own => { const { collations, users, isOwnOnly } = serverOf(own); return [['collation', 'collations', 'sort-precedence', collations.map(name => ({ name }))],
      ['user', 'users', 'person', users, isOwnOnly && 'This account may not read the other users of the server.']].filter(([kind, , , items]) => items.length && rows.visible(kind)); };
    const again = (row, label) => { const own = recordAt(row), found = own && listOf(own); return label === undefined ? found ?? [] : found?.find(([, name]) => name === label)?.[3] ?? []; };
    const folders = (self, found) => found.map(([kind, label, icon, items, tooltip]) => make(self, label, true, 'serverFolder', label, { id: idIn(label), serverKind: kind, iconPath: new vscode.ThemeIcon('folder'), description: String(items.length), ...tooltip && { tooltip },
      children() { return rows.sorted(again(this, label)).map(item => make(this, item.name || "''", false, 'serverObject', kind, { id: idIn(label, item.name, ...item.host === undefined ? [] : [item.host]), serverKind: kind, serverObject: item, iconPath: new vscode.ThemeIcon(icon),
        ...item.host !== undefined && { description: `@${item.host}` } })); } }));
    const found = listOf(record); if (!found.length) return [];
    return options().serverObjects ? [make(parent, 'Server Objects', true, 'serverFolder', 'objects', { id: idIn('objects'), iconPath: new vscode.ThemeIcon('server'), children() { return folders(this, again(this)); } })] : folders(parent, found);
  }

  /** What is below a row by what is known now, and nothing when its source leads elsewhere since. */
  function below(row, make) {
    const record = recordAt(row), found = record && sources.peek(record.id, row.schemaName);
    return found ? make(record, row, row.schemaName, found) : [];
  }
  function objectRows(record, parent, schema, found) {
    const { groupSchemaObjects, elementsUnderSchema, separateRoutines, showEmptyGroups } = options(), tables = tablesIn(record, schema, found);
    const elements = elementsUnderSchema ? rows.schemaElements(parent, tables.map(table => ({ name: table.name, details: () => detailOf(table, found) }))) : [];
    const isHidden = excludedOf(record), asked = othersOf(record, schema).map(({ kind, items }) => ({ kind, items: items.filter(({ name }) => !isHidden(schema, kind, name)) }));
    if (!groupSchemaObjects) return [...[...tableRows(record, parent, schema, found), ...routineRows(record, parent, routinesIn(record, schema, found)),
      ...asked.flatMap(({ items }) => routineRows(record, parent, items))].sort(rows.byLabel), ...elements];
    const routines = kind => routinesIn(record, schema, found, kind).length, folders = [], names = new Set(tables.map(({ name }) => name));
    const add = (objectKind, label, count, more) => { if (count || showEmptyGroups && visible(objectKind)) folders.push(folder(record, parent, schema, objectKind, label, count, more)); };
    add('table', 'tables', tables.filter(({ kind }) => kind === 'table').length); add('view', 'views', tables.filter(({ kind }) => kind === 'view').length);
    if (separateRoutines) for (const [kind, label] of [['procedure', 'procedures'], ['function', 'functions']]) add('routine', label, routines(kind), { routineKind: kind });
    else add('routine', 'routines', routines());
    for (const { kind, items } of asked) if (items.length) folders.push(folder(record, parent, schema, kind, ASKED[kind], items.length, { objects: items }));
    // Up to 0.498.0 the folders of a schema that is not the default one had other ids. A table may have the name such an id ends with.
    if (schema !== defaultOf(record)) takeOver(() => folders.filter(({ routineKind, objectKind }) => !names.has(routineKind ?? objectKind)).map(({ id, routineKind, objectKind }) => [idOf(record, schema, routineKind ?? objectKind), id]));
    return [...folders, ...elements];
  }
  function folder(record, parent, schema, objectKind, label, count, more = {}) {
    return newRow(label, true, { id: idOf(record, schema, 'active-kind', more.routineKind ?? objectKind), kind: 'activeKind', objectKind, parent, iconPath: new vscode.ThemeIcon('folder'),
      ...count && { description: String(count) }, ...catalogBinding(record, schema), ...more,
      children() { return below(this, (own, self, _, found) => self.objects ? routineRows(own, self, self.objects) : objectKind === 'routine' ? routineRows(own, self, routinesIn(own, schema, found, self.routineKind)) : tableRows(own, self, schema, found, objectKind)); } });
  }
  /** The tables, the views, or without a kind both together. */
  function tableRows(record, parent, schema, found, wanted) {
    const { commentsInsteadOfDetails } = options(), binding = catalogBinding(record, schema), isDefault = schema === binding.catalogDatabase, end = isReadOnly(record) ? 'ReadOnly' : '';
    const stale = staleIn(record, schema, found), tables = rows.sorted(tablesIn(record, schema, found).filter(({ kind }) => !wanted || kind === wanted));
    if (!isDefault) takeOver(() => tables.map(({ kind, name }) => [idOf(record, schema, kind, name), tableIdOf(record, schema, name)]));
    return rows.prefixed(parent, tables, (self, table) => {
      const reason = stale(table.name) ?? (record.db && isRetainedTable(found, table.name) ?
        'This object was read on a previous connection. Refresh it to check its current structure.' : undefined);
      return Object.assign(newTable(table.name), { id: tableIdOf(record, schema, table.name), kind: 'table', table, parent: self, iconPath: new vscode.ThemeIcon('table'),
        contextValue: `rocketbrain.${table.kind}${end}`, description: commentsInsteadOfDetails && table.comment || (reason === undefined ? undefined : 'last known'), ...reason && { tooltip: reason }, ...binding,
        children() { return below(this, partRows); } });
    });
  }
  /**
   * The text of a table is made for the few rows an action asks for it, and never for all of them. That of a table outside the default schema has the schema in it, so
   * an action that knows the default schema only takes the row for a changed one, also where both schemas have the same table.
   */
  let TableRow;
  function newTable(name) {
    TableRow ??= class extends vscode.TreeItem { get catalogTableFingerprint() { return JSON.stringify(this.schemaName === this.catalogDatabase ? this.table : [this.schemaName, this.table]); } };
    return new TableRow(name, vscode.TreeItemCollapsibleState.Collapsed);
  }
  const detailOf = (table, found) => mysqlDetail(table, found.triggers);
  function partRows(record, parent, schema, found) {
    const { table, catalogTableFingerprint } = parent, detail = detailOf(table, found), end = isReadOnly(record) ? 'ReadOnly' : ''; if (!rows.visible(table.kind)) return [];
    detail.columns.forEach((column, at) => {
      const own = table.columns[at];
      column.row = { kind: 'column', table, column: own, contextValue: `rocketbrain.${table.kind === 'view' ? 'view' : 'table'}Column${end}`, catalogTableFingerprint,
        catalogColumnFingerprint: JSON.stringify(own), ...catalogBinding(record, schema) };
    });
    // Below the schema the keys and indexes have folders of their own.
    return rows.elements(parent, detail, options().elementsUnderSchema ? ['column'] : undefined);
  }
  /** Routines, and the objects the server is asked for: rows without anything below them. */
  function routineRows(record, parent, objects) {
    if (!objects.length) return [];
    // All of them are in one schema, and what is the same for each of them is asked for once.
    const [{ schema }] = objects, binding = catalogBinding(record, schema), isDefault = schema === binding.catalogDatabase, found = sources.peek(record.id, schema), stale = found && staleIn(record, schema, found);
    return objects.map(object => {
      const { kind, name } = object, isStale = stale?.(name) !== undefined;
      const row = newRow(name, false, { id: idOf(record, schema, kind, name), kind: 'catalogObject', object, parent, iconPath: new vscode.ThemeIcon('database'),
        contextValue: isDefault && kind === 'function' ? 'rocketbrain.catalogFunction' : isDefault && kind === 'procedure' ? 'rocketbrain.catalogProcedure' : 'rocketbrain.catalogObject', ...binding,
        ...isStale && { description: 'last known', tooltip: 'The schema could not be read again. These are its last known objects.' } });
      // A click on a row never connects.
      if (record.db) row.command = { command: 'rocketbrain.db.explorer.goToDdl', title: 'Go to DDL', arguments: [row] };
      return row;
    }).sort(rows.byLabel);
  }

  /**
   * The events and packages of a schema as they are known now: [{ kind, items }]. They are not kept on the disk, so they are there from the first connection on, until the
   * window closes. A connected server is asked once, and nobody waits for it: the rows are drawn again when it has something to add.
   */
  function othersOf(record, schema) {
    const own = mark(record, schema), before = others.get(own), lists = before?.lists ?? [];
    if (!record.db || schema === defaultOf(record) || before?.epoch === record.epoch || isSwitching() || !catalog()?.list) return lists;
    const { id, epoch } = record, kinds = Object.keys(ASKED).filter(kind => visible(kind) && (kind === 'event' || sources.peek(id, schema)?.dialect === 'mariadb')), entry = { epoch, lists };
    others.set(own, entry);
    void (async () => {
      const answers = await Promise.all(kinds.map(async kind => {
        const items = []; let after = '';
        for (let page = 0; page < MAX_PAGES && after !== null; page++) { const { items: found, next } = await catalog().list(schema, kind, after, id); items.push(...found); after = next || null; }
        return { kind, items };
      }).map(list => list.catch(() => undefined)));
      // A server without packages refuses that question. One that answers nothing at all is asked again over the next connection.
      const answered = answers.filter(Boolean); if (others.get(own) !== entry || !answered.length) return;
      entry.lists = answered; if (JSON.stringify(answered.filter(({ items }) => items.length)) !== JSON.stringify(lists.filter(({ items }) => items.length))) changed(id);
    })().catch(() => { /* The source is gone. */ });
    return lists;
  }

  /** What an event of the sources changes here. Tells whether the rows of that source have to be drawn again. */
  function heard({ sourceId, kind, schema, from }) {
    if (!sources.has(sourceId)) { drawn.delete(sourceId); listed.delete(sourceId); served.delete(sourceId); return false; }
    const record = sources.record(sourceId);
    if (kind === 'contents') {
      absent.delete(mark(record, schema)); looked.delete(mark(record, schema)); if (from === 'read') others.delete(mark(record, schema));
      return !loading.has(mark(record, schema));
    }
    return kind !== 'state' || isOther(record);
  }
  /** The names of the schemas have to be asked again: the user wants to see more of them. Until the server answers, and without a connection, those of before are shown. */
  const forgetNames = sourceId => { for (const [id, own] of listed) if (sourceId === undefined || id === sourceId) listed.set(id, { ...own, epoch: undefined }); };

  return { describe, schemaRows, schemaRowsNow, levelMark, heard, forgetNames };
}

module.exports = { catalogBinding, createKeptRows, defaultOf, isReadOnly };
