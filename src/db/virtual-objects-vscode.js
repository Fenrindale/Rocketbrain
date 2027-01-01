'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SaxesParser } = require('saxes');
const V = require('./virtual-objects');
const { replaceFile } = require('../replace-file');
const { targetOf } = require('./tree-objects');
const { treePlace, upwards } = require('./tree-place');
const { targetText } = require('./virtual-table-parts');

// The external objects file of each data source (src/db/virtual-objects.js), and what the tree, completion, the grids and the diagrams get out of it
// (docs/desktop-05920-virtual-objects.md). What is handed out here is only for looking things up. Whatever writes a statement asks the catalog of the server.

const FILES = 'rocketbrain.database.externalData.v1', RULES = 'rocketbrain.database.virtualForeignKeys';
const EMPTY = V.parseExternal(''), NOTHING = Object.freeze({ tables: new Map(), views: Object.freeze([]) });
const PURPLE = 'charts.purple', keyOf = id => String(id).toLowerCase();
/** In these engines a name in quotes tells large letters from small ones. */
const EXACT = new Set(['postgresql', 'cockroach', 'oracle', 'h2', 'hsqldb', 'derby', 'firebird']);
const FOLDERS = { column: ['virtual columns', 'symbol-field'], key: ['virtual foreign keys', 'references'], view: ['virtual views', 'eye'] };
const TITLES = { column: 'Virtual Column', key: 'Virtual Foreign Key', view: 'Virtual View' };

/** What a key says, in one line. A table of the same schema as `place` goes by its name alone. */
const wordsOf = ({ from, to, target }, place) => `(${from.join(', ')}) → ${place ? targetText(target, place) : V.joinPath(target)} (${to.join(', ')})`;

/** The file that `.idea/dataSources.xml` names for a source: DataGrip writes it there in full, and `$PROJECT_DIR$` can stand in it. */
function namedFile(text, name, folder) {
  let own = false, found; const parser = new SaxesParser({ xmlns: false });
  parser.on('error', () => { throw Error('not well formed'); }); parser.on('doctype', () => { throw Error('has a document type'); });
  parser.on('opentag', ({ name: tag, attributes }) => {
    if (tag === 'data-source') own = attributes.name === name;
    else if (own && tag === 'property' && attributes.name === 'EXTERNAL_DATA_PATH' && attributes.value) found ??= attributes.value;
  });
  try { parser.write(text.replace(/^\uFEFF/u, '')).close(); } catch { return undefined; }
  return found && path.resolve(folder, found.replaceAll('$PROJECT_DIR$', folder));
}

/**
 * sources: those of db/mysql-sources.js, live(): the consoles of the other engines. memento: workspaceState. folder(): the folder of the project, or undefined.
 * openQuery(id, { schema, name, query }): shows the rows of a virtual view.
 * onDidChange tells { sourceId } after the file of a source was read anew or written, and {} after the rules were changed.
 */
function createVirtualObjects(vscode, { sources, live = () => undefined, memento, folder = () => undefined, openQuery }) {
  const events = new vscode.EventEmitter(), entries = new Map(), made = new WeakMap(), catalogs = new Map(), queues = new Map(), subscriptions = [events];
  let rules, isDisposed = false;
  const trusted = () => vscode.workspace.isTrusted === true;

  /** The source as this module needs it: { id, name, dialect, exact, catalog }. */
  function sourceOf(id) {
    if (id === undefined || id === null) return undefined;
    if (sources?.has(id)) {
      const record = sources.record(id), head = sources.peek(id) ?? sources.peekHead?.(id);
      return { id: record.id, name: record.profile?.name ?? '', dialect: head?.dialect ?? 'mysql', exact: head?.tableNameCaseSensitive === true };
    }
    const item = live()?.find(id); if (!item) return undefined;
    const catalog = item.active?.() ? item.told?.()?.catalog : undefined;
    return { id: item.id, name: item.name, dialect: item.dialect, exact: EXACT.has(item.dialect), ...(catalog && { catalog }) };
  }

  // ----- The rules by name
  function rulesNow() {
    if (rules) return rules;
    const value = vscode.workspace.getConfiguration?.().get?.(RULES);
    const list = Array.isArray(value) ? value.filter(rule => typeof rule?.column === 'string' && typeof rule.target === 'string').slice(0, 50).map(({ column, target }) => ({ column, target })) : undefined;
    return rules = list ?? V.DEFAULT_RULES;
  }

  // ----- The files
  const remembered = () => { const value = memento?.get(FILES); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; };
  async function remember(id, file) {
    const root = folder(), inside = root && path.relative(root, file), own = inside && !inside.startsWith('..') && !path.isAbsolute(inside) ? inside.replaceAll('\\', '/') : file;
    await memento?.update(FILES, { ...remembered(), [keyOf(id)]: own });
  }
  const exists = file => fs.promises.stat(file).then(stat => stat.isFile(), () => false);
  /** The file of a source, or undefined while it has none: the one that was chosen here, the one DataGrip knows, or one with the usual name in the folder of the project. */
  async function fileOf(source) {
    const root = folder(), kept = remembered()[keyOf(source.id)];
    if (typeof kept === 'string' && kept) return path.isAbsolute(kept) ? kept : root && path.resolve(root, kept);
    if (!root) return undefined;
    const known = await fs.promises.readFile(path.join(root, '.idea', 'dataSources.xml'), 'utf8').then(text => text.length < 4 * 1024 * 1024 ? namedFile(text, source.name, root) : undefined, () => undefined);
    if (known && await exists(known)) return known;
    const usual = path.join(root, V.externalFileName(source.name));
    return await exists(usual) ? usual : undefined;
  }
  const entryOf = id => { const key = keyOf(id); if (!entries.has(key)) entries.set(key, { root: EMPTY, text: undefined }); return entries.get(key); };
  function watch(entry, id, file) {
    if (entry.watched === file) return;
    entry.watcher?.dispose(); entry.watched = file; entry.watcher = undefined;
    if (!file || !vscode.workspace.createFileSystemWatcher) return;
    const watcher = entry.watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file)));
    for (const heard of ['onDidChange', 'onDidCreate', 'onDidDelete']) watcher[heard](() => { void read(id).catch(() => {}); });
  }
  /** Reads the file of a source when it is another one than before. A file that cannot be read counts as empty, and is not written over. */
  async function read(id) {
    const source = sourceOf(id), entry = entryOf(id); if (!source || !trusted()) return entry;
    const file = await fileOf(source); let text = '', error;
    if (file) try {
      if ((await fs.promises.stat(file)).size > V.LIMITS.bytes) throw Error('The external objects file is larger than 2 MiB.');
      text = await fs.promises.readFile(file, 'utf8');
    } catch (problem) { if (problem.code !== 'ENOENT') error = problem.message; }
    if (isDisposed) return entry;
    watch(entry, id, file); entry.file = file; entry.isRead = true;
    if (text === entry.text && error === entry.error && !error) return entry;
    let root = EMPTY; if (!error) try { root = V.parseExternal(text); } catch (problem) { error = problem.message; }
    const isTold = entry.error === error, isSame = entry.root === EMPTY && root === EMPTY || JSON.stringify(entry.root) === JSON.stringify(root);
    entry.text = text; entry.error = error; if (!isSame) entry.root = root;
    if (error && !isTold) void vscode.window.showWarningMessage(`${source.name}: ${error} (${path.basename(file)})`);
    if (!isSame || !isTold) events.fire({ sourceId: source.id });
    return entry;
  }
  /** The file is read, at the first time it is asked for. */
  function ready(id) {
    const entry = entryOf(id); if (entry.isRead || !trusted()) return Promise.resolve(entry);
    return entry.reading ??= read(id).finally(() => { entry.reading = undefined; });
  }
  /** As ready(), and where there was no file it looks again: nothing watches for one that comes later, as with Git. */
  async function looked(id) { const entry = await ready(id); return entry.file ? entry : read(id); }
  /** What is known now. The first question makes the file be read, and onDidChange tells when it holds something. */
  function rootOf(id) { if (!trusted() || !sourceOf(id)) return EMPTY; const entry = entryOf(id); if (!entry.isRead) void ready(id).catch(() => {}); return entry.root; }

  // ----- Changes of the file, one after the other for each source
  function queue(id, work) { const key = keyOf(id), next = (queues.get(key) ?? Promise.resolve()).then(work, work); queues.set(key, next.catch(() => {})); return next; }
  /** The file to write into. The first time the user says where it goes, as in the original; undefined when that was cancelled. */
  async function placeFor(id) {
    const source = sourceOf(id); if (!trusted()) throw Error('Trust this workspace before changing virtual objects.'); if (!source) throw Error('This data source was removed. Refresh Database Explorer.');
    const { file } = await looked(id); if (file) return file;
    const root = folder(), usual = V.externalFileName(source.name);
    const uri = await vscode.window.showSaveDialog({ title: `Save external data for ${source.name}`, filters: { 'XML files (*.xml)': ['xml'] }, ...(root && { defaultUri: vscode.Uri.file(path.join(root, usual)) }) });
    if (!uri) return undefined;
    await remember(source.id, uri.fsPath); await read(id); return uri.fsPath;
  }
  /**
   * Makes changes in one step: each is that of changeExternal, or { rename } as renameExternal takes it. Answers false when the user chose no file. With `quiet` nothing is
   * asked, and a source without a file has nothing to change.
   */
  function change(id, changes, { quiet = false } = {}) {
    return queue(id, async () => {
      const file = quiet ? (await ready(id)).file : await placeFor(id); if (!file) return false;
      if (vscode.workspace.textDocuments?.some(document => document.isDirty && document.uri.scheme === 'file' && path.resolve(document.uri.fsPath).toLowerCase() === path.resolve(file).toLowerCase())) throw Error(`Save or close ${path.basename(file)} first: it has changes that are not saved.`);
      const entry = await read(id); if (entry.error) throw Error(`${entry.error} (${path.basename(file)})`);
      const { exact } = sourceOf(id); let { root } = entry;
      for (const one of changes) root = one.rename ? V.renameExternal(root, one.rename, exact) : V.changeExternal(root, one, exact);
      if (root === entry.root) return true;
      const text = V.serializeExternal(root); if (Buffer.byteLength(text) > V.LIMITS.bytes) throw Error('The external objects file would be larger than 2 MiB.');
      await replaceFile(file, text); Object.assign(entry, { root, text });
      events.fire({ sourceId: sourceOf(id)?.id ?? id }); return true;
    });
  }
  /** After an object got another name on the server: { kind, schema, name, table } as it was. What goes wrong here does not take the rename back, so it is told. */
  async function renamed(id, { kind, schema, name: old, table }, name) {
    if (!['table', 'view', 'column'].includes(kind) || !trusted() || !sourceOf(id)) return;
    const { catalog } = sourceOf(id), address = addressOf({ catalog: catalog !== schema ? catalog : undefined, schema, name: table ?? old });
    try { const entry = await ready(id); if (!entry.file || entry.root === EMPTY) return; await change(id, [{ rename: { kind: kind === 'column' ? 'column' : 'table', address: kind === 'column' ? { ...address, column: old } : address, name } }], { quiet: true }); }
    catch (error) { void vscode.window.showWarningMessage(`The virtual objects still have the old name: ${error.message}`); }
  }

  /** Store table relation of an editor: { schema, table, from, targetSchema, target, to }. Unlike the original it gives the key a name, by which its row can be told. */
  async function storeRelation(id, { schema, table, from, targetSchema, target, to }) {
    const source = sourceOf(id); if (!source) throw Error('Connect this text to a data source first.');
    const place = name => { const catalog = source.catalog !== name ? source.catalog : undefined; return addressOf({ catalog, schema: name }); }, address = { ...place(schema), name: table }, aim = { ...place(targetSchema ?? schema), name: target };
    if (!await placeFor(source.id)) return false;
    const taken = (partsAt({ id: source.id, kind: 'table', ...address }).keys ?? []).map(key => key.name?.toLowerCase()), base = `${table}_${target}_fk`; let name = base; for (let at = 2; taken.includes(name.toLowerCase()); at++) name = `${base}${at}`;
    if (!await change(source.id, [{ kind: 'key', address, after: { name, target: V.splitPath(V.pathOf(aim)), from, to } }])) return false;
    void vscode.window.showInformationMessage(`The relation of ${table} and ${target} is stored as the virtual foreign key ${name} in ${path.basename((await ready(source.id)).file)}.`);
    return true;
  }

  // ----- What the file and the rules say of a catalog
  const schemaOf = (source, catalog) => ({ catalog: catalog.catalog ?? source.catalog, schema: catalog.database, exact: source.exact, tables: [...catalog.tables ?? [], ...catalog.views ?? []] });
  /** { tables: Map, views } of virtualOf for a catalog, kept as long as catalog, file and rules are the same. */
  function viewOf(id, catalog) {
    const source = catalog && sourceOf(id); if (!source || !trusted()) return NOTHING;
    const root = rootOf(id), own = rulesNow(); let kept = made.get(catalog); if (kept?.id !== keyOf(id)) made.set(catalog, kept = { id: keyOf(id) });
    if (kept.root !== root || kept.rules !== own || kept.catalog !== source.catalog) Object.assign(kept, { root, rules: own, catalog: source.catalog, view: V.virtualOf(root, schemaOf(source, catalog), own), copy: undefined });
    return kept.view;
  }
  /** The keys of a table that lead to a table of the same schema: those of the file, then those by the rules. */
  const keysOf = ({ keys, byName }) => [...keys.filter(key => key.table !== undefined), ...byName.map(key => ({ ...key, isByName: true }))];
  /** The same catalog with these keys among its foreign keys, for completion. It is a copy: the catalog itself stays as the server gave it. */
  function withKeys(catalog, id) {
    if (!catalog?.tables || id === undefined) return catalog;
    const { tables } = viewOf(id, catalog); if (![...tables.values()].some(entry => keysOf(entry).length)) return catalog;
    const kept = made.get(catalog); if (kept.copy) return kept.copy;
    const add = table => { const own = tables.get(table.name), keys = own ? keysOf(own) : []; return !keys.length ? table : { ...table, foreignKeys: [...table.foreignKeys ?? [], ...keys.map(({ name, from, table: referencedTable, to }) => ({ ...(name && { name }), columns: from, referencedSchema: catalog.database, referencedTable, referencedColumns: to, isVirtual: true }))] }; };
    return kept.copy = { ...catalog, tables: catalog.tables.map(add), ...(catalog.views && { views: catalog.views.map(add) }) };
  }
  /** The keys as edges of a diagram (src/db/schema-erd.js): { edge, part }. `part` says which key of the file it is, and is not there for one by the rules. */
  function drawn(id, catalog) {
    const found = [];
    for (const [child, entry] of viewOf(id, catalog).tables) for (const [kind, keys] of [['virtual', entry.keys], ['rule', entry.byName]]) for (const [at, { name, table: parent, from, to }] of keys.entries()) if (parent !== undefined)
      found.push({ ...(kind === 'virtual' && { part: { child, at } }), edge: { kind, id: JSON.stringify([kind, child, at, parent, from, to]), name: name ?? `${child}_${parent}`, ...(name && { key: name }), child, parent, parentSchema: catalog.database, parentVisible: true, pairs: from.map((column, index) => ({ child: column, parent: to[index] })) } });
    return found;
  }
  const edgesOf = (id, catalog) => drawn(id, catalog).map(({ edge }) => edge);
  /** Takes the key of an edge out of the file: { name, restore }, or undefined for an edge that is none of the file or not there any more. */
  async function removeEdge(id, catalog, edgeId) {
    const part = drawn(id, catalog).find(({ edge }) => edge.id === edgeId)?.part; if (!part) return undefined;
    const own = catalog.catalog ?? sourceOf(id).catalog, address = addressOf({ catalog: own !== catalog.database ? own : undefined, schema: catalog.database, name: part.child }), before = partsAt({ id, kind: 'table', ...address }).keys[part.at];
    if (!before) return undefined;
    await change(id, [{ kind: 'key', address, before }], { quiet: true });
    return { name: before.name, restore: () => change(id, [{ kind: 'key', address, after: before }], { quiet: true }) };
  }

  /** The catalog of one schema, as it was read last. A connected source without one is read once for each of its states. */
  async function catalogOf(id, schema) {
    if (sources?.has(id)) { const own = schema || sources.record(id).metadata?.database; return own && (sources.peek(id, own) ?? await sources.load(id, own)); }
    const item = live()?.find(id), key = item && live().catalogKey(id); if (key === undefined) return undefined;
    const place = `${keyOf(id)} ${schema ?? ''}`, before = catalogs.get(place); if (before?.key === key) return before.found;
    const isOwn = !schema || schema === (live().workingSchema?.(item) ?? item.database), found = isOwn ? live().catalog(id) : live().schemaOf(id, schema);
    const kept = { key, found }; catalogs.set(place, kept); found.catch(() => { if (catalogs.get(place) === kept) catalogs.delete(place); });
    return found;
  }
  /** The virtual columns of a table for its data tab: [{ name, expression }]. */
  async function columnsOf(id, { schema, table }) {
    const source = id === undefined || !trusted() ? undefined : sourceOf(id); if (!source) return [];
    await ready(id); const own = source.catalog;
    return partsAt({ id, kind: 'table', ...addressOf({ catalog: own !== schema ? own : undefined, schema, name: table }) }).columns.map(({ name, expression }) => ({ name, expression }));
  }
  /** The links of a table for Related Rows, like gridLinks of a console: its own keys and those of other tables that point at it. */
  async function linksOf(id, { schema, table }) {
    if (id === undefined || !sourceOf(id) || !trusted()) return [];
    await ready(id); const catalog = await catalogOf(id, schema); if (!catalog) return [];
    const { exact } = sourceOf(id), isIt = name => name === table || !exact && name.toLowerCase() === String(table).toLowerCase(), found = [];
    const link = (key, incoming) => ({ name: key.name ?? null, catalog: null, schema: schema ?? null, isVirtual: true, ...(key.isByName && { isByName: true }), incoming, ...(incoming ? { table: key.child, columns: key.to, referenced: key.from } : { table: key.table, columns: key.from, referenced: key.to }) });
    const all = [...viewOf(id, catalog).tables].flatMap(([child, entry]) => keysOf(entry).map(key => ({ ...key, child })));
    for (const key of all) if (isIt(key.child)) found.push(link(key, false));
    for (const key of all) if (isIt(key.table)) found.push(link(key, true));
    return found;
  }

  // ----- Database Explorer
  /** The id of the source a row belongs to. */
  function idOf(row) {
    const rows = [...upwards(row)], own = rows.map(at => at.sourceId ?? at.profileId ?? at.catalogProfileId).find(id => id !== undefined && sources?.has(id));
    return own ?? live()?.ofNode(row)?.id;
  }
  /** Whether the source of a row has a file, out of what was read. It is asked for every row that is drawn, so it looks no source up. */
  function hasFile(row) {
    for (const at of upwards(row)) for (const id of [at.sourceId, at.profileId, at.catalogProfileId, at.objectTarget?.sourceId]) if (typeof id === 'string' && entries.get(id.toLowerCase())?.file) return true;
    return false;
  }
  /** The table, the view or the schema a row stands for or is in: { id, kind, schema, name, catalog, node }. */
  function placeOf(row) {
    for (const node of upwards(row)) {
      const place = treePlace(node)?.place; if (!['table', 'view', 'schema'].includes(place)) continue;
      const target = targetOf(node), source = sourceOf(idOf(node)); if (!source) return undefined;
      const catalog = [...upwards(node)].find(at => at.objectTarget)?.objectTarget.object?.catalog || source.catalog, own = { ...(catalog && catalog !== target.schema && { catalog }), ...(target.schema && { schema: target.schema }) };
      return { id: source.id, kind: place, ...own, name: place === 'schema' ? undefined : target.name, node };
    }
    return undefined;
  }
  const addressOf = ({ catalog, schema, name }) => ({ ...(catalog && { catalog }), ...(schema && { schema }), ...(name !== undefined && { name }) });
  /** What the file says of the table, the view or the schema of a row: { columns, keys, views }. */
  function partsAt(place) {
    const contents = V.contentsOf(rootOf(place.id)), { exact } = sourceOf(place.id), means = entry => V.pathMeans(entry.path, addressOf(place), exact);
    const strip = ({ node, ...part }) => part;
    if (place.kind === 'schema') return { views: contents.schemas.filter(means).flatMap(entry => entry.views).map(strip) };
    const own = contents.tables.filter(means); return { columns: own.flatMap(entry => entry.columns).map(strip), keys: own.flatMap(entry => entry.keys).map(strip) };
  }
  const icon = name => new vscode.ThemeIcon(name, vscode.ThemeColor && new vscode.ThemeColor(PURPLE));
  function partRow(rows, parent, kind, part, at, place, missing) {
    const words = kind === 'key' ? part.target && part.from.length ? wordsOf(part, place) : 'names no columns' : kind === 'column' ? part.expression : part.query;
    // The original shows a key without a name as an empty row.
    const label = part.name || words, item = rows.row(parent, label, { id: `virtual-${kind}:${at}:${part.name ?? words}`, kind: 'virtual-object', virtualKind: kind, virtual: part, tooltip: missing ? `${label}\n${missing}` : part.name ? words : undefined });
    item.iconPath = missing ? new vscode.ThemeIcon('warning') : icon(FOLDERS[kind][1]); if (missing) item.description = missing;
    return item;
  }
  function folderRow(rows, parent, kind, parts, place) {
    const [label] = FOLDERS[kind];
    const item = rows.folder(parent, label, parts.length, { id: label.replaceAll(' ', '-'), virtualKind: kind, children: async self => {
      // Only an opened folder of keys asks which of them still lead somewhere.
      const catalog = kind === 'key' ? await catalogOf(place.id, place.schema).catch(() => undefined) : undefined, table = catalog && [...viewOf(place.id, catalog).tables].find(([own]) => own.toLowerCase() === place.name.toLowerCase())?.[1];
      return parts.map((part, at) => partRow(rows, self, kind, part, at, place, table?.keys[at]?.missing));
    } });
    item.iconPath = icon('folder'); return item;
  }
  /**
   * What the Modify window of a table gets of its virtual parts and what it does with them (src/db/virtual-table-parts.js). `isOnly`: the table itself can only be looked at there.
   * `add`: { kind, columns } of a new part, `chosen`: { kind, at } of the one that is chosen first. Undefined where nothing virtual can be kept.
   */
  async function windowOf(id, { catalog, schema, name }, { isOnly = false, add, chosen } = {}) {
    const source = trusted() ? sourceOf(id) : undefined; if (!source) return undefined;
    await looked(source.id);
    // The window of the table itself does not wait long for the names of the other tables, which it only offers.
    let timer; const reading = catalogOf(source.id, schema).catch(() => undefined), held = isOnly || add || chosen ? await reading : await Promise.race([reading, new Promise(resolve => { timer = setTimeout(resolve, 1000); })]); clearTimeout(timer);
    const objects = [...held?.tables ?? [], ...held?.views ?? []], own = catalog ?? held?.catalog ?? source.catalog, address = addressOf({ catalog: own !== schema ? own : undefined, schema, name });
    const { columns = [], keys = [] } = partsAt({ id: source.id, kind: 'table', ...address }), found = { address, columns, keys, tables: objects.filter(table => table.columns?.length).map(table => ({ name: table.name, columns: table.columns.map(column => column.name) })),
      place: () => placeFor(source.id), store: changes => change(source.id, changes), ...(add && { add }), ...(chosen && { chosen: { kind: chosen.kind, id: `${chosen.kind === 'virtualKeys' ? 'vk' : 'vc'}${chosen.at + 1}` } }) };
    if (!isOnly) return found;
    const table = objects.find(item => item.name === name) ?? objects.find(item => item.name.toLowerCase() === name.toLowerCase()); if (!table?.columns?.length) throw Error(`The columns of ${name} were not read. Refresh the data source in Database Explorer first.`);
    return { ...found, model: { dialect: source.dialect, table: { name }, columns: table.columns.map((column, at) => ({ id: `c${at + 1}`, name: column.name, type: column.type ?? '' })), keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] } };
  }
  /** Shows the rows of a virtual view. */
  function openView(id, { schema, view }) { if (!openQuery) throw Error('The rows of a virtual view cannot be shown here.'); return openQuery(sourceOf(id).id, { schema, name: view.name, query: view.query }); }
  /** The rows of Database Explorer below a table, a view or a schema, with the folders of its virtual parts behind them. A folder is there only when it holds something. */
  function belowRow(rows, parent, found) {
    const place = trusted() && ['table', 'view', 'schema'].includes(treePlace(parent)?.place) && placeOf(parent); if (!place) return found;
    const add = list => {
      const { columns = [], keys = [], views = [] } = partsAt(place), folders = [['column', columns], ['key', keys], ['view', views]].filter(([, parts]) => parts.length).map(([kind, parts]) => folderRow(rows, parent, kind, parts, place));
      if (!folders.length) return list;
      // Virtual views stand behind the views, and the virtual parts of a table behind all others.
      const after = place.kind === 'schema' ? list.findLastIndex(row => ['views', 'tables'].includes(treePlace(row)?.place)) + 1 || list.length : list.length;
      return [...list.slice(0, after), ...folders, ...list.slice(after)];
    };
    // Rows that are there at once stay so for those who ask in one go. onDidChange tells the tree when the file holds something.
    return typeof found?.then === 'function' ? found.then(async list => { await ready(place.id); return add(list); }) : add(found);
  }
  /** Quick Documentation of a virtual row, as sourceHtml() of documentation-html.js takes it. */
  function documentationOf(row) {
    if (row?.kind !== 'virtual-object') return undefined;
    const place = placeOf(row); if (!place) return undefined;
    const { virtual, virtualKind: kind } = row, missing = row.iconPath?.id === 'warning' ? row.description : undefined;
    const rows = [['Data Source', sourceOf(place.id).name], ...place.catalog ? [['Database', place.catalog]] : [], ...place.schema ? [['Schema', place.schema]] : [], ...place.name === undefined ? [] : [[place.kind === 'view' ? 'View' : 'Table', place.name]], [TITLES[kind], String(row.label)]];
    return { title: String(row.label), rows, contents: [], ...(kind === 'key' ? { lines: [virtual.target && virtual.from.length ? wordsOf(virtual, place) : 'The key names no columns.', ...missing ? [missing] : []] } : { code: kind === 'column' ? virtual.expression : virtual.query }) };
  }

  if (vscode.workspace.onDidChangeConfiguration) subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration(RULES)) { rules = undefined; events.fire({}); } }));
  if (vscode.workspace.onDidGrantWorkspaceTrust) subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => events.fire({})));
  /** Refresh of a source reads its file as well, also where no watcher saw a change. */
  const refresh = id => read(id).catch(() => entryOf(id));
  return { onDidChange: events.event, ready, refresh, change, renamed, storeRelation, placeFor, fileOf: async id => (await ready(id)).file, viewOf, withKeys, edgesOf, removeEdge, linksOf, columnsOf, catalogOf, placeOf, addressOf, partsAt, belowRow, idOf, hasFile, windowOf, openView, documentationOf, sourceOf, rules: rulesNow,
    dispose() { isDisposed = true; for (const { watcher } of entries.values()) watcher?.dispose(); for (const item of subscriptions) item.dispose?.(); } };
}

module.exports = { FILES, RULES, FOLDERS, TITLES, createVirtualObjects, namedFile, wordsOf };
