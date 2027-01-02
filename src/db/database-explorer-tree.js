'use strict';

const { createTreeRows } = require('./source-tree');
const { defaults } = require('./explorer-view-options');
const { mysqlDetail } = require('./mysql-tree-detail');
const { isSourceRow } = require('./row-source');
const { treePlace, placeValue, guardMark, serverPlace, namePlace, nameValue, virtualValue, upwards } = require('./tree-place');
const { createRowColors } = require('./data-source-colors');
const { catalogBinding, createKeptRows } = require('./kept-rows');
const { addressOf } = require('./live-row');
const { createOpenRows } = require('./open-rows');

/** Whether the row at an address of db/live-row.js may stand below this one. */
function mayHold(row, { schema, kind, table, within }) {
  switch (row.kind) {
    case 'schema': case 'catalogSchema': return row.schemaName === schema;
    case 'activeKind': case 'catalogKind': case 'catalogMore':
      if (table !== undefined) return ['table', 'view'].includes(row.objectKind);
      return row.objectKind === kind || row.objectKind === 'routine' && ['procedure', 'function'].includes(kind) || kind === 'folder' && within === row.label;
    case 'table': return row.table.name === table;
    case 'serverFolder': return kind === 'server folder' && row.serverPlace === 'objects' || kind === row.serverKind || row.serverPlace === 'objects' && ['collation', 'user'].includes(kind);
    case 'source-folder': return Boolean(row.schemaFolder || row.prefixFolder) || (row.elementKind === undefined ? kind === 'query file' : row.elementKind === kind);
    default: return false;
  }
}
const KIND_FOLDERS = { table: 'tables', view: 'views', procedure: 'procedures', function: 'functions' };

// The Explorer keeps object identity in each node. A command invoked from an old
// tree item must never silently target a same-named object after reconnecting.
class SchemaTree {
  constructor(state, vscode = require('vscode'), options = () => defaults) {
    this.state = state;
    this.vscode = vscode;
    this.viewOptions = options;
    this.rows = createTreeRows(vscode, options, { partsByName: true, renamed: pairs => this.takeOver(() => pairs) });
    // The row of each saved source as the view got it first. It draws a row again only when it is told the very object it has.
    this.sourceRows = new Map();
    this.quickStartVisible = false;
    // What the server said last to each question of this connection about its schemas, and which of these answers it did not give again.
    this.lastAnswers = new Map();
    this.oldAnswers = new WeakSet();
    this.events = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.events.event;
  }
  attachConnectionTree(tree) {
    this.connectionChanges?.dispose();
    this.connectionTree = tree;
    this.connectionChanges = tree.onDidChangeTreeData(() => this.refresh());
    this.refresh();
  }
  attachJdbcSource(source) { this.jdbcSource = source; this.refresh(); }
  attachSqliteSource(source) { this.sqliteSource = source; this.refresh(); }
  attachDdlSource(source) { this.ddlSource = source; this.refresh(); }
  attachDuckDbSource(source) { this.duckDbSource = source; this.refresh(); }
  attachWorkspaceSource(source) {
    this.workspaceChanges?.dispose();
    this.workspaceSource = source;
    this.workspaceChanges = source.onDidChangeTreeData(() => this.refresh());
    this.refresh();
  }
  attachSqlServerSource(source) { this.sqlServerSource = source; this.refresh(); }
  attachOracleSource(source) { this.oracleSource = source; this.refresh(); }
  attachH2Source(source) { this.h2Source = source; this.refresh(); }
  attachHSQLDBSource(source) { this.hsqldbSource = source; this.refresh(); }
  attachDerbySource(source) { this.derbySource = source; this.refresh(); }
  attachCockroachSource(source) { this.cockroachSource = source; this.refresh(); }
  attachFirebirdSource(source) { this.firebirdSource = source; this.refresh(); }
  attachClickHouseSource(source) { this.clickhouseSource = source; this.refresh(); }
  attachDynamoDbLocalSource(source) { this.dynamoDbLocalSource = source; this.refresh(); }
  attachSchemaCatalog(catalog) {
    this.catalogChanges?.dispose();
    this.schemaCatalog = catalog;
    this.catalogCountKey = undefined;
    this.catalogCount = undefined;
    this.catalogNames = undefined;
    this.catalogTruncated = false;
    this.catalogChanges = catalog?.onDidChange?.(change => {
      if (change?.sourceId !== undefined && this.sourceRows.has(change.sourceId.toLowerCase())) {
        // That a schema was read the sources tell themselves.
        if (change.schema === undefined) { this.kept.forgetNames(change.sourceId); this.refresh(change.sourceId); }
        return;
      }
      // One schema was read: the list of them is the same.
      if (change?.schema !== undefined) { this.activeRoutineCountKey = undefined; this.refresh(); return; }
      this.catalogCountKey = undefined;
      this.catalogNames = undefined;
      this.catalogTruncated = false;
      this.catalogKinds = undefined;
      this.activeRoutineCountKey = undefined;
      this.refresh();
    });
    this.refresh();
  }
  /**
   * Draws the saved MySQL and MariaDB sources from what was read of them last, connected or not (db/kept-rows.js). Without this call, or with undefined, only
   * the connection in front has rows, as up to 0.498.0. sources: db/mysql-sources.js. memento: workspaceState, for the colours of rows and for the open ones.
   */
  attachSources(sources, { memento } = {}) {
    this.sourceChanges?.dispose(); this.trustChanges?.dispose();
    this.sourceRows.clear();
    this.sources = sources;
    this.rowColors = memento && createRowColors(memento);
    this.openRows = sources && memento && createOpenRows(memento);
    this.kept = sources && createKeptRows(this.vscode, { sources, rows: this.rows, options: this.viewOptions, catalog: () => this.schemaCatalog,
      isSwitching: () => Boolean(this.state.switching), takeOver: pairs => this.takeOver(pairs), changed: sourceId => this.refresh(sourceId) });
    this.sourceChanges = sources?.onDidChange(change => { if (this.kept.heard(change)) this.refresh(change.sourceId); });
    // Nothing is read for a folder nobody trusts.
    this.trustChanges = sources && this.vscode.workspace?.onDidGrantWorkspaceTrust?.(() => this.refresh());
    this.refresh();
  }
  /** Keeps which rows the user opens and chooses in this view, and chooses the last one again after a restart. */
  attachView(view) {
    this.view = view;
    const isOpenAtFirst = row => row.collapsibleState === this.vscode.TreeItemCollapsibleState.Expanded;
    const opened = isOpen => ({ element }) => { if (element?.id && this.isKeptOpen(element)) this.openRows.setOpen(element.id, isOpen, isOpenAtFirst(element), [...upwards(element)].slice(1).map(({ id }) => id).reverse()); };
    // Until the row that was chosen last could be chosen again, or the user chose one.
    let isOver = false, isTrying = false;
    const choose = async () => {
      if (isOver || isTrying || view.visible !== true || !this.openRows || this.vscode.workspace?.isTrusted === false) return;
      const address = this.openRows.chosen(); if (!address) { isOver = true; return; }
      isTrying = true;
      try {
        // The saved sources come into the tree a little after it.
        if (!await this.rowOf({ sourceId: address.sourceId, kind: 'source' }) || isOver) return;
        isOver = true;
        const row = await this.rowOf(address), above = row ? [...upwards(row)].slice(1) : [];
        // Choosing a row opens those above it, and one the user closed stays closed.
        if (row && !view.selection?.length && above.every(parent => this.openRows.isOpen(parent.id, isOpenAtFirst(parent)))) await view.reveal(row, { select: true, focus: false, expand: false });
      } finally { isTrying = false; }
    };
    const start = () => { void choose().catch(() => { /* The row stays unchosen. */ }); };
    this.viewChanges = [view.onDidExpandElement?.(opened(true)), view.onDidCollapseElement?.(opened(false)),
      view.onDidChangeSelection?.(({ selection } = {}) => { const row = Array.isArray(selection) ? selection.at(-1) : undefined; if (row && this.openRows) { isOver = true; this.openRows.choose(addressOf(row)); } }),
      view.onDidChangeVisibility?.(start), this.onDidChangeTreeData(start)];
    start();
  }
  /** The rows the user means where a command comes without one: { item, items }, the chosen ones in the order of the view. */
  chosenRows() {
    const { view } = this; if (view?.visible !== true) return { item: undefined, items: [] };
    const items = view.selection?.length ? [...view.selection] : view.activeItem ? [view.activeItem] : [];
    return { item: view.activeItem ?? items[0], items };
  }
  /** Whether a row is that of a data source that is drawn from what was read of it. */
  isSaved(row) { return Boolean(this.kept) && row?.kind === 'profile' && this.sources.has(row.profileId); }
  /** Whether it is kept if a row is open: a folder of data sources, a saved source and what is below it. */
  isKeptOpen(row) { return Boolean(this.openRows) && (typeof row.folderPath === 'string' || [...upwards(row)].some(at => at.kind === 'profile' && this.sourceRows.get(String(at.profileId).toLowerCase()) === at)); }
  /** Rows that had other ids in an older version keep their colours. pairs() => [[old id, new id]] is only asked where the project has such colours. */
  takeOver(pairs) {
    const ids = this.rowColors?.ids(); if (!ids?.size) return;
    for (const [from, to] of pairs()) if (ids.has(from)) void this.rowColors.move(from, to).catch(() => { /* It is tried again when the row is drawn the next time. */ });
  }
  // DataGrip only selects a data source on a single click, and opening it never connects. The providers of the other engines give an unconnected
  // source a Connect click command; the Explorer keeps it for the double-click.
  getTreeItem(item) {
    if (this.isSaved(item)) this.kept.describe(item);
    if (item?.command?.title === 'Connect') {
      item.connectCommand = item.command;
      // Its arrow can show the last known names without connecting.
      item.collapsibleState = this.vscode.TreeItemCollapsibleState.Collapsed;
      item.command = undefined;
    }
    // The context menu of a row below a source goes by its place. The row itself keeps the value its own actions look for.
    let place = this.state.desktop && placeValue(treePlace(item));
    // The names of routines, sequences and types, and their folders, have menus of their own where these are known.
    const name = this.state.desktop && !place && ['source-name', 'source-folder', 'source-element'].includes(item?.kind) && [...upwards(item)].find(row => row.kind === 'source-schema')?.isCurrent ? namePlace(item) : undefined;
    if (name) place = nameValue(name);
    if (this.state.desktop && !place) place = virtualValue(item);
    // A routine or a saved column has no DDL or data actions of its own.
    if (this.state.desktop && !place && (item?.kind === 'source-name' || item?.kind === 'source-element')) {
      const path = [...upwards(item)], schema = path.find(row => row.kind === 'source-schema');
      if (!path.some(row => row.kind === 'duckdb-profile' || /^dictionary$/iu.test(row.diagramTarget?.object?.kind)) &&
          (schema?.outlineTicket || item.kind === 'source-name' && schema?.isCurrent)) place = 'rocketbrain.jdbcDocumentation';
    }
    const guard = this.state.desktop && (place || serverPlace(item)) ? guardMark(item, this.isReadOnlySource) : ''; if (guard) place = `${place || item.contextValue}${guard}`;
    // Tools > Edit External Objects File is there where the source has such a file.
    if (place && this.virtualMark(item)) place += '.external';
    // Introspection Level: the menu of the desktop marks the level of a row, and the row may show it.
    const level = this.state.desktop && this.kept?.levelMark?.(item); if (level && (place || item.contextValue)) place = `${place || item.contextValue}${level}`;
    // The tooltip of a data source is the number of its connections; one without a connection has none, not even its name.
    const connections = this.state.desktop && this.connectionsOf && isSourceRow(item) && typeof item.profileId === 'string' ? { tooltip: this.connectionsOf(item.sourceId ?? item.profileId) ?? '' } : undefined;
    // Which rows are open counts only for the ones the view does not have yet: after a restart, and when a source has its rows again.
    const { None, Collapsed, Expanded } = this.vscode.TreeItemCollapsibleState, isOpenAtFirst = item?.collapsibleState === Expanded;
    const open = item?.id && item.collapsibleState !== None && this.isKeptOpen(item) && this.openRows.isOpen(item.id, isOpenAtFirst) !== isOpenAtFirst ? { collapsibleState: isOpenAtFirst ? Collapsed : Expanded } : undefined;
    const resourceUri = this.state.desktop && place ? this.addressOf?.(item) : undefined;
    return place || connections || open ? Object.assign(Object.create(Object.getPrototypeOf(item)), item, place && { contextValue: place }, connections, open, resourceUri && { resourceUri }) : item;
  }
  /** The mark of a row whose source has a file of external objects, or ''. */
  virtualMark(item) { return this.virtualObjects?.hasFile(item) ? '.external' : ''; }
  /** What the user added without the server: { belowRow, hasFile, onDidChange } of db/virtual-objects-vscode.js. */
  attachVirtualObjects(objects) { this.virtualChanges?.dispose(); this.virtualObjects = objects; this.virtualChanges = objects.onDidChange(({ sourceId }) => { if (sourceId !== undefined) this.refresh(); }); this.refresh(); }
  /** A level that is left out is no row of the view: what stands in it has the next one above. */
  getParent(item) { return item.parent; }
  setQuickStartVisible(visible) {
    if (this.quickStartVisible === visible) return;
    this.quickStartVisible = visible;
    void Promise.resolve(this.vscode.commands?.executeCommand?.('setContext',
      'rocketbrain.databaseQuickStart', visible)).catch(() => { /* The tree remains usable without the desktop overlay. */ });
  }
  quickSourceItems() {
    const heading = name => {
      const item = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.None);
      item.id = `rocketbrain.quickSource.heading.${name}`;
      item.kind = 'quickSourceHeading';
      return item;
    };
    const source = ({ name, engine, menu, command, supported, reason }) => {
      const item = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.None);
      item.id = `rocketbrain.quickSource.${engine || (menu ? 'all' : name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}`;
      item.kind = 'quickSource';
      item.contextValue = supported ? 'rocketbrain.quickSource' : 'rocketbrain.quickSourceUnavailable';
      item.iconPath = new this.vscode.ThemeIcon(menu ? 'ellipsis' : 'database');
      if (supported) item.command = { command: command || (menu ? 'rocketbrain.desktop.allDataSourcesMenu' :
        'rocketbrain.desktop.dataSourcesDialog'), title: name,
      ...(engine && { arguments: [{ engine }] }) };
      else { item.description = 'Unavailable'; item.tooltip = reason || 'This provider has no central data source adapter.'; }
      return item;
    };
    return [
      heading('Create Data Source'),
      source({ name: 'PostgreSQL', engine: 'PostgreSQL', supported: true }),
      source({ name: 'MySQL', engine: 'MySQL', supported: true }),
      source({ name: 'Microsoft SQL Server', engine: 'Microsoft SQL Server', supported: true }),
      source({ name: 'All Data Sources', menu: true, supported: true }),
      heading('Connect to Cloud Provider'),
      ...['Google Cloud', 'AWS', 'Azure Cloud Explorer'].map(name => source({ name, supported: false,
        reason: 'Cloud provider discovery is not implemented.' })),
      heading('Explore Demo Databases'),
      ...['Demo PostgreSQL', 'Demo MySQL'].map(name => source({ name, supported: false,
        reason: 'This ready-to-use demo database is not bundled.' })),
      source({ name: 'Demo SQLite', command: 'rocketbrain.connections.demoSqlite', supported: true })
    ];
  }
  /** What a row carries of where it belongs. With a record of the sources that of a schema of this source, else that of the connection in front. */
  catalogBinding(record, schema) {
    if (record) return catalogBinding(record, schema);
    const { state } = this;
    if (!state.mysql) return {};
    return {
      catalogConnection: state.tableLayoutConnection,
      catalogEpoch: state.epoch,
      catalogDatabase: state.metadata?.database ?? state.profile?.database,
      catalogProfileId: state.profile?.id,
      catalogOffline: Boolean(state.offlineMetadata)
    };
  }
  currentCatalogNode(item) {
    const binding = this.catalogBinding();
    return this.state.mysql && item.catalogConnection === binding.catalogConnection &&
      item.catalogEpoch === binding.catalogEpoch && item.catalogDatabase === binding.catalogDatabase &&
      item.catalogProfileId === binding.catalogProfileId && item.catalogOffline === binding.catalogOffline;
  }
  readOnlyCatalog() {
    return Boolean(this.state.mysql && this.state.profile?.writeProtection?.connectionReadOnly);
  }
  visibleKind(kind) { return this.rows.visible(['procedure', 'function'].includes(kind) ? 'routine' : kind); }
  selectedSchemaNames() {
    const active = this.catalogBinding().catalogDatabase;
    const selected = this.schemaCatalog?.selection?.()?.schemas;
    return Array.isArray(selected) ? [...new Set(selected.filter(name => typeof name === 'string' && name))] :
      active ? [active] : [];
  }
  selectedCatalogNode(item) {
    return this.currentCatalogNode(item) && this.selectedSchemaNames().includes(item.schemaName);
  }
  /** Asks the server something about its schemas. Where it does not answer, what it said last over the same connection stays. */
  async answerTo(question, ask) {
    const { catalogConnection, catalogEpoch } = this.catalogBinding(), key = JSON.stringify([catalogConnection, catalogEpoch, ...question]);
    try { const answer = await ask(); this.lastAnswers.set(key, answer); return answer; }
    catch (error) {
      const last = this.lastAnswers.get(key);
      if (!last) throw error;
      this.oldAnswers.add(last);
      return last;
    }
  }
  visibleSchemas() { return this.answerTo(['schemas'], () => this.schemaCatalog.visibleSchemas()); }
  listed(schema, kind, after = '') { return this.answerTo(['objects', schema, kind, after], () => this.schemaCatalog.list(schema, kind, after)); }
  ensureCatalogCount() {
    // While one connection takes the place of another nobody is asked: the server would not be, and there is no second time. The tree is drawn
    // again once that has ended.
    if (this.state.switching) return;
    const binding = this.catalogBinding();
    const key = JSON.stringify([binding.catalogConnection, binding.catalogEpoch, binding.catalogDatabase,
      binding.catalogProfileId, binding.catalogOffline]);
    if (!this.schemaCatalog || !binding.catalogConnection || this.catalogCountKey === key) return;
    this.catalogCountKey = key;
    // The number of the same connection stands until there is a new one, also when the server does not give it.
    if (this.countedKey !== key) { this.countedKey = key; this.catalogCount = undefined; this.lastAnswers.clear(); }
    this.catalogNames = undefined;
    this.catalogTruncated = false;
    this.catalogKinds = undefined;
    this.activeRoutineCountKey = undefined;
    this.activeRoutineCount = undefined;
    void Promise.resolve().then(() => this.visibleSchemas()).then(visible => {
      if (this.catalogCountKey !== key) return;
      this.catalogCount = visible.truncated ? `${visible.names.length}+` : visible.names.length;
      this.catalogNames = visible.names;
      this.catalogTruncated = Boolean(visible.truncated);
      this.catalogKinds = visible.kinds || [];
      if (this.state.desktop) this.ensureActiveRoutineCount();
      this.refresh();
    }).catch(() => { /* A disconnected source has no schema inventory. */ });
  }
  ensureActiveRoutineCount() {
    const binding = this.catalogBinding();
    const key = JSON.stringify([binding.catalogConnection, binding.catalogEpoch, binding.catalogDatabase,
      binding.catalogProfileId, this.catalogKinds?.map(item => item.kind)]);
    if (!this.schemaCatalog || !binding.catalogConnection || !binding.catalogDatabase ||
        !this.catalogKinds || this.activeRoutineCountKey === key) return;
    this.activeRoutineCountKey = key;
    this.activeRoutineCount = undefined;
    const kinds = ['procedure', 'function'].filter(kind => this.visibleKind(kind) &&
      this.catalogKinds.some(item => item.kind === kind));
    if (!kinds.length) { this.activeRoutineCount = 0; return; }
    void Promise.all(kinds.map(kind => this.listed(binding.catalogDatabase, kind))).then(pages => {
      if (this.activeRoutineCountKey !== key) return;
      const count = pages.reduce((sum, page) => sum + page.items.length, 0);
      this.activeRoutineCount = pages.some(page => page.next) ? `${count}+` : count;
      this.refresh();
    }).catch(() => { /* Keep the category without a count if metadata is unavailable. */ });
  }
  schemaSelectorItem(parent) {
    if (!this.schemaCatalog || !this.state.mysql || this.state.offlineMetadata ||
        !this.catalogBinding().catalogConnection) return null;
    this.ensureCatalogCount();
    const selected = this.selectedSchemaNames().length;
    const item = new this.vscode.TreeItem('Manage Shown Schemas', this.vscode.TreeItemCollapsibleState.None);
    item.id = JSON.stringify([this.catalogBinding().catalogConnection, 'schema-selector']);
    item.kind = 'schemaSelector';
    item.contextValue = 'rocketbrain.schemaSelector';
    item.parent = parent;
    item.description = `${selected} of ${this.catalogCount ?? '?'} shown`;
    item.iconPath = new this.vscode.ThemeIcon('list-selection');
    item.command = { command: 'rocketbrain.schemaCatalog.select', title: 'Manage Shown Schemas' };
    return item;
  }
  schemaItem(parent, name = this.catalogBinding().catalogDatabase) {
    const { vscode, state } = this;
    const binding = this.catalogBinding();
    if (!name) return null;
    const active = name === binding.catalogDatabase;
    const node = new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.Collapsed);
    node.id = JSON.stringify([binding.catalogConnection ?? 'database', 'schema', name]);
    node.parent = parent;
    node.kind = active ? 'schema' : 'catalogSchema';
    node.contextValue = active ? (this.readOnlyCatalog() ? 'rocketbrain.schemaReadOnly' : 'rocketbrain.schema') :
      'rocketbrain.catalogSchema';
    node.schemaName = name;
    node.iconPath = new vscode.ThemeIcon('symbol-namespace');
    const refreshedAt = state.metadata?.loadedAt ? new Date(state.metadata.loadedAt) : null;
    const localRefreshTime = refreshedAt && Number.isFinite(refreshedAt.getTime())
      ? `Refreshed ${refreshedAt.toLocaleString()}` : undefined;
    node.description = binding.catalogOffline ? 'offline metadata active' :
      active && this.viewOptions().schemaRefreshTime && localRefreshTime
        ? localRefreshTime : active && !this.state.desktop ? 'SQL default' : undefined;
    Object.assign(node, binding);
    if (parent.kind === 'profile') node.catalogProfileRevision = parent.profileRevision;
    return node;
  }
  schemaItems(parent) {
    const names = this.selectedSchemaNames();
    const selector = this.state.desktop && parent.kind === 'profile' ? null : this.schemaSelectorItem(parent);
    this.ensureCatalogCount();
    const allNamespaces = !this.state.offlineMetadata && this.viewOptions().allNamespaces &&
      Boolean(this.schemaCatalog.currentOffer?.());
    const uninspected = allNamespaces ? (this.catalogNames || []).filter(name => !names.includes(name)) : [];
    const ghostItems = uninspected.map(name => {
      const item = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.None);
      item.id = JSON.stringify([this.catalogBinding().catalogConnection, 'uninspected-schema', name]);
      item.kind = 'uninspectedSchema';
      item.contextValue = 'rocketbrain.uninspectedSchema';
      item.schemaName = name;
      item.schemaCatalogOffer = this.schemaCatalog.currentOffer?.();
      item.parent = parent;
      item.description = 'Not introspected';
      item.tooltip = 'Select this schema and click Refresh to introspect it.';
      item.iconPath = new this.vscode.ThemeIcon('symbol-namespace', this.vscode.ThemeColor ?
        new this.vscode.ThemeColor('disabledForeground') : undefined);
      Object.assign(item, this.catalogBinding());
      if (parent.kind === 'profile') item.catalogProfileRevision = parent.profileRevision;
      return item;
    });
    const more = allNamespaces && this.catalogTruncated ? (() => {
      const item = new this.vscode.TreeItem('More namespaces…', this.vscode.TreeItemCollapsibleState.None);
      item.id = JSON.stringify([this.catalogBinding().catalogConnection, 'more-namespaces', this.catalogNames?.length]);
      item.kind = 'moreNamespaces';
      item.parent = parent;
      item.schemaCatalogOffer = this.schemaCatalog.currentOffer?.();
      item.command = { command: 'rocketbrain.schemaCatalog.loadMoreNamespaces',
        title: 'More Namespaces', arguments: [item] };
      return item;
    })() : null;
    const schemas = self => [...names.map(name => this.schemaItem(parent, name)), ...ghostItems, ...(more ? [more] : [])].map(item => Object.assign(item, { parent: self }));
    return [...(selector ? [selector] : []), ...(this.viewOptions().databasesAndSchemas && this.state.desktop
      ? [this.rows.folder(parent, 'schemas', names.length, { id: 'schemas:' + this.catalogBinding().catalogConnection, schemaFolder: true, children: schemas })] : schemas(parent))];
  }
  /** The schema rows of a data source, also when they stand in a folder. */
  schemaRowsOf(source) {
    const rows = this.isSaved(source) ? this.kept.schemaRowsNow(source) : this.childrenOf(source);
    return rows.flatMap(item => item.schemaFolder ? item.children() : [item]).filter(item => item.kind === 'schema');
  }
  activeKindItems(parent) {
    if (!this.currentCatalogNode(parent)) return [];
    this.ensureCatalogCount();
    const { vscode, state } = this;
    const group = (objectKind, label, count, routine) => {
      const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([parent.catalogConnection, parent.schemaName, 'active-kind', routine ?? objectKind]);
      item.kind = 'activeKind';
      item.objectKind = objectKind;
      item.parent = parent;
      item.schemaName = parent.schemaName;
      if (routine) item.routineKind = routine;
      if (count) item.description = String(count);
      item.iconPath = new vscode.ThemeIcon('folder');
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      return item;
    };
    const tables = state.schema.filter(item => item.kind === 'table').length;
    const views = state.schema.filter(item => item.kind === 'view').length;
    const options = this.viewOptions();
    const kinds = [
      ...(this.visibleKind('table') && (options.showEmptyGroups || tables) ? [group('table', 'tables', tables)] : []),
      ...(this.visibleKind('view') && (options.showEmptyGroups || views) ? [group('view', 'views', views)] : [])
    ];
    if ((this.visibleKind('procedure') || this.visibleKind('function')) &&
        this.catalogKinds?.some(item => (item.kind === 'procedure' || item.kind === 'function') && this.visibleKind(item.kind)) &&
        (options.showEmptyGroups || Boolean(this.activeRoutineCount))) {
      if (options.separateRoutines) kinds.push(...[['procedure', 'procedures'], ['function', 'functions']]
        .filter(([kind]) => this.catalogKinds.some(item => item.kind === kind)).map(([kind, label]) => group('routine', label, undefined, kind)));
      else kinds.push(group('routine', 'routines', this.activeRoutineCount));
    }
    return [...kinds, ...this.schemaElementRows(parent)];
  }
  /** Keys, indexes and the like of all tables, when they stand below the schema and not in their tables. */
  schemaElementRows(parent) {
    if (!this.viewOptions().elementsUnderSchema) return [];
    return this.rows.schemaElements(parent, this.state.schema.filter(table => this.visibleKind(table.kind)).map(table => ({ name: table.name, details: () => this.tableDetail(table) })));
  }
  tableDetail(table) { return mysqlDetail(table, this.state.metadata?.triggers); }
  findActiveTable(schema, object) {
    if (!schema || !this.currentCatalogNode(schema)) return;
    const below = item => item.kind === 'activeKind' && ['table', 'view'].includes(item.objectKind) ? this.getChildren(item).flatMap(below) : item.prefixFolder ? item.children().flatMap(below) : [item];
    const children = this.viewOptions().groupSchemaObjects || schema.children ? this.getChildren(schema) :
      [...this.tableItems(schema, 'table'), ...this.tableItems(schema, 'view')];
    return children.flatMap(below).find(item => item.table?.name === object.name &&
      (!object.kind || item.table.kind === object.kind));
  }
  /** The row of one column of a table row. */
  findColumn(item, name) {
    return this.getChildren(item).flatMap(child => child.elementKind === 'column' && child.children ? child.children() : [child]).find(child => child.kind === 'column' && child.column.name === name);
  }
  async catalogKindItems(parent) {
    if (!this.selectedCatalogNode(parent)) return [];
    let visible;
    try { visible = await this.visibleSchemas(); }
    catch { return this.selectedCatalogNode(parent) ? [this.catalogMessage(parent, 'Catalog unavailable · refresh to retry')] : []; }
    if (!this.selectedCatalogNode(parent)) return [];
    if (!visible.names.includes(parent.schemaName)) return [this.catalogMessage(parent, 'Schema unavailable to this account')];
    const options = this.viewOptions(), kinds = visible.kinds.filter(item => this.visibleKind(item.kind));
    let pages;
    try { pages = await Promise.all(kinds.map(item => this.listed(parent.schemaName, item.kind))); }
    catch { return this.selectedCatalogNode(parent) ? [this.catalogMessage(parent, 'Catalog unavailable · refresh to retry')] : []; }
    if (!this.selectedCatalogNode(parent)) return [];
    const routines = kinds.filter(item => ['procedure', 'function'].includes(item.kind)), joined = !options.separateRoutines && routines.length > 0;
    const folders = kinds.filter(item => !joined || !routines.includes(item)).map(item => ({ kind: item.kind, label: KIND_FOLDERS[item.kind] ?? item.label, members: [item] }));
    if (joined) folders.push({ kind: 'routine', label: 'routines', members: routines });
    return folders.flatMap(({ kind, label, members }) => {
      const found = members.map(item => pages[kinds.indexOf(item)]), count = found.reduce((sum, page) => sum + page.items.length, 0), more = found.some(page => page.next);
      if (!options.showEmptyGroups && !count && !more) return [];
      const item = new this.vscode.TreeItem(label, this.vscode.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([parent.catalogConnection, parent.schemaName, kind]);
      item.kind = 'catalogKind';
      item.objectKind = kind;
      item.parent = parent;
      item.schemaName = parent.schemaName;
      item.iconPath = new this.vscode.ThemeIcon('folder');
      if (count) item.description = `${count}${more ? '+' : ''}`;
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      return [item];
    });
  }
  catalogMessage(parent, label) {
    const item = new this.vscode.TreeItem(label, this.vscode.TreeItemCollapsibleState.None);
    item.parent = parent;
    return item;
  }
  async catalogObjects(parent, kind = parent.objectKind) {
    if (!this.selectedCatalogNode(parent) || !this.visibleKind(kind)) return [];
    const schema = parent.schemaName;
    let page;
    try { page = await this.listed(schema, kind, parent.after); }
    catch { return this.selectedCatalogNode(parent) ? [this.catalogMessage(parent, 'Catalog unavailable · refresh to retry')] : []; }
    const { items, next } = page;
    if (!this.selectedCatalogNode(parent)) return [];
    const result = items.map(object => {
      const item = new this.vscode.TreeItem(object.name, this.vscode.TreeItemCollapsibleState.None);
      item.id = JSON.stringify([parent.catalogConnection, schema, object.kind, object.name]);
      item.kind = 'catalogObject';
      item.contextValue = schema === this.catalogBinding().catalogDatabase && object.kind === 'function'
        ? 'rocketbrain.catalogFunction' :
        schema === this.catalogBinding().catalogDatabase && object.kind === 'procedure'
          ? 'rocketbrain.catalogProcedure' : 'rocketbrain.catalogObject';
      item.parent = parent;
      item.schemaName = schema;
      item.object = object;
      item.iconPath = new this.vscode.ThemeIcon(object.kind === 'view' ? 'eye' : 'database');
      if (page.lastKnown || this.oldAnswers.has(page)) { item.description = 'last known'; item.tooltip = 'The schema could not be read again. These are its last known objects.'; }
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      item.command = { command: 'rocketbrain.db.explorer.goToDdl', title: 'Go to DDL', arguments: [item] };
      return item;
    });
    if (next && next !== parent.after) {
      const more = new this.vscode.TreeItem('More…', this.vscode.TreeItemCollapsibleState.Collapsed);
      more.id = JSON.stringify([parent.catalogConnection, schema, kind, next]);
      more.kind = 'catalogMore';
      more.parent = parent;
      more.schemaName = schema;
      more.objectKind = kind;
      more.after = next;
      Object.assign(more, this.catalogBinding());
      more.catalogProfileRevision = parent.catalogProfileRevision;
      result.push(more);
    }
    return result;
  }
  async activeRoutineItems(parent) {
    if (!this.selectedCatalogNode(parent) || !this.schemaCatalog) return [];
    const kinds = ['procedure', 'function'].filter(kind => this.visibleKind(kind) && (!parent.routineKind || parent.routineKind === kind) &&
      this.catalogKinds?.some(item => item.kind === kind));
    const pages = await Promise.all(kinds.map(kind => this.catalogObjects(parent, kind)));
    return pages.flat().sort((a, b) => a.label.localeCompare(b.label));
  }
  async flatCatalogItems(parent) {
    const groups = await this.catalogKindItems(parent);
    if (!this.selectedCatalogNode(parent)) return [];
    if (groups.some(group => !group.objectKind)) return groups;
    const pages = await Promise.all(groups.map(group => group.objectKind === 'routine' ? this.activeRoutineItems(group) : this.catalogObjects(parent, group.objectKind)));
    if (!this.selectedCatalogNode(parent)) return [];
    return pages.flat().sort((a, b) => String(a.label).localeCompare(String(b.label)));
  }
  async flatActiveItems(parent) {
    const items = [...this.tableItems(parent, 'table'), ...this.tableItems(parent, 'view')];
    if (this.visibleKind('procedure') || this.visibleKind('function')) {
      items.push(...await this.activeRoutineItems(parent));
    }
    if (!this.currentCatalogNode(parent)) return [];
    return [...items.sort((a, b) => String(a.label).localeCompare(String(b.label))), ...this.schemaElementRows(parent)];
  }
  profileItems(group, atRoot = false) {
    const { state, vscode } = this;
    return (this.connectionTree?.getChildren(group) || []).map(item => {
      if (this.isSaved(item)) return this.sourceRow(atRoot ? Object.assign(item, { parent: undefined }) : item);
      if (atRoot) item.parent = undefined;
      // A source without a connection shows only its name, as the original does.
      if (state.desktop) item.description = undefined;
      if (state.mysql && item.profileId === state.profile?.id) {
        item.collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
        // The connected source row selects or expands the tree. The workbench
        // renders this count as its own schema-picker button, so neither Connect
        // nor the picker may be bound to a click anywhere on this row.
        item.command = undefined;
        if (state.desktop && this.schemaCatalog && !state.offlineMetadata) {
          this.ensureCatalogCount();
          item.description = `${this.selectedSchemaNames().length} of ${this.catalogCount ?? '?'}`;
          item.contextValue = 'rocketbrain.connectionProfileActive';
        }
      }
      return item;
    });
  }
  /** The one row of a saved source, with what the connection tree and the sources say of it now. */
  sourceRow(fresh) {
    const key = fresh.profileId.toLowerCase(), row = this.sourceRows.get(key) ?? fresh;
    if (row !== fresh) { for (const name of Object.keys(row)) if (!Object.hasOwn(fresh, name)) delete row[name]; Object.assign(row, fresh); }
    this.sourceRows.set(key, row);
    return this.kept.describe(row);
  }
  /**
   * The row at an address of db/live-row.js as the tree shows it now, or undefined when there is none: the object is gone or hidden. It reads what lies on
   * the disk and never connects. The rows above it are rows of the tree too, so the view can reveal it.
   */
  async rowOf(address) { return (await this.rowsOf([address]))[0]; }
  /** The same for many addresses, in their order. Each row of the tree is opened once for all of them. */
  async rowsOf(addresses) {
    const opened = new Map(), inside = row => { if (!opened.has(row)) opened.set(row, this.getChildren(row)); return opened.get(row); }, found = [];
    for (const address of addresses) found.push(await this.find(address, inside));
    return found;
  }
  async find(address, childrenOf) {
    const key = String(address.sourceId).toLowerCase(), wanted = JSON.stringify(address); if (this.kept && !this.sources.has(address.sourceId)) return undefined;
    const sourceIn = rows => {
      for (const row of rows) {
        if (row.kind === 'profile' && row.profileId.toLowerCase() === key) return row;
        const inside = (row.kind === 'group' || typeof row.folderPath === 'string') && sourceIn(childrenOf(row)); if (inside) return inside;
      }
      return undefined;
    };
    const search = async rows => {
      const own = rows.find(row => (row.label === address.name || address.kind === 'query file') && JSON.stringify(addressOf(row)) === wanted); if (own) return own;
      for (const row of rows) if (mayHold(row, address)) { const inside = await search(await childrenOf(row)); if (inside) return inside; }
      return undefined;
    };
    const source = this.sourceRows.get(key) ?? sourceIn(childrenOf());
    return !source || address.kind === 'source' ? source : search(await childrenOf(source));
  }
  /** Folders and the saved order of the data sources (Move), in the desktop only. */
  placed(rows, sorted) {
    if (!this.state.desktop || !this.places) return rows;
    const { vscode } = this;
    return this.places.arrange(rows, { keepOrder: sorted, idOf: row => isSourceRow(row) ? row.profileId : undefined, folderOf: row => row.legacyFolder,
      folderRow: (path, name, children) => Object.assign(new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.Expanded), {
        id: `source-folder:${path}`, kind: 'source-folder', folderPath: path, contextValue: 'rocketbrain.dataSourceFolder', iconPath: new vscode.ThemeIcon('folder'), children }) });
  }
  /** The SQL files that are attached to a data source, in a folder after its schemas. */
  queryFileRows(source) {
    const { queryFiles, showEmptyGroups } = this.viewOptions(), files = queryFiles && this.queryFilesOf?.(source.profileId) || [];
    if (!queryFiles || !files.length && !showEmptyGroups) return [];
    return [this.rows.folder(source, 'Query Files', files.length, { id: 'query-files', children: self => files.map(file => {
      const uri = this.vscode.Uri.parse(file);
      return this.rows.row(self, uri.path.slice(uri.path.lastIndexOf('/') + 1), { id: file, kind: 'source-query-file', icon: 'file-code', tooltip: uri.fsPath, resourceUri: uri,
        command: { command: 'vscode.open', title: 'Open', arguments: [uri] } });
    }) })];
  }
  getChildren(parent) {
    const below = this.childrenOf(parent), found = this.virtualObjects && parent && this.viewOptions().virtualObjects !== false ? this.virtualObjects.belowRow(this.rows, parent, below) : below;
    if (!/profile$/u.test(parent?.kind ?? '') || !parent.profileId || parent.command?.title === 'Connect' || parent.connectCommand) return found;
    const files = this.queryFileRows(parent);
    return !files.length ? found : typeof found?.then === 'function' ? found.then(rows => [...rows, ...files]) : [...found, ...files];
  }
  /**
   * What is below a table whose source read its list again while the table was read. The row tells nothing then (db/engine-tree.js), and the view would forget which of the
   * folders in it were open: a statement such as Rename reads the list twice. The row that has its place now is asked instead. Nothing where the table or the connection is gone.
   */
  async belowNow(row) {
    const [source, ...path] = [...upwards(row)].reverse().map(({ id }) => id);
    const sourceIn = rows => { for (const at of rows) { const own = at.id === source ? at : typeof at.folderPath === 'string' ? sourceIn(this.childrenOf(at)) : undefined; if (own) return own; } return undefined; };
    let now = sourceIn(this.childrenOf()); for (const id of path) now = now && (await this.childrenOf(now)).find(at => at.id === id);
    return now && now !== row && now.isCurrent?.() !== false ? this.childrenOf(now) : [];
  }
  childrenOf(parent) {
    const { state, vscode } = this;
    if (typeof parent?.children === 'function') {
      const found = parent.children();
      return typeof parent.isCurrent === 'function' && typeof found?.then === 'function' ? found.then(rows => rows.length || parent.isCurrent() ? rows : this.belowNow(parent)) : found;
    }
    if (parent?.kind?.startsWith('jdbc-')) return this.jdbcSource?.getChildren(parent) || [];
    if (parent?.kind?.startsWith('workspace-')) return this.workspaceSource?.getChildren(parent) || [];
    if (parent?.kind === 'catalogSchema') return this.viewOptions().groupSchemaObjects ?
      this.catalogKindItems(parent) : this.flatCatalogItems(parent);
    if (parent?.kind === 'catalogKind' && parent.objectKind === 'routine') return this.activeRoutineItems(parent);
    if (parent?.kind === 'catalogKind' || parent?.kind === 'catalogMore') return this.catalogObjects(parent);
    if (parent?.kind === 'activeKind') {
      if (!this.selectedCatalogNode(parent)) return [];
      return parent.objectKind === 'routine' ? this.activeRoutineItems(parent) :
        this.tableItems(parent, parent.objectKind);
    }
    if (parent?.kind === 'group') return this.profileItems(parent);
    if (this.isSaved(parent)) return this.kept.schemaRows(parent);
    if (parent?.kind === 'profile') {
      // The consoles of a source stand in Services, not below its schemas.
      const sessions = state.desktop ? [] : this.connectionTree?.getChildren(parent) || [];
      return state.mysql && state.profile?.id === parent.profileId
        ? [...this.schemaItems(parent), ...sessions] : sessions;
    }
    if (!parent) {
      const groups = this.connectionTree?.getChildren() || [];
      // With places, a group of older MySQL profiles is the folder its profiles start in.
      const sources = state.desktop && this.places ? groups.flatMap(group => group.kind === 'group' ? this.profileItems(group, true).map(item => Object.assign(item, { legacyFolder: group.group })) : [group])
        : state.desktop ? groups.flatMap(group => group.kind === 'group' && group.group === ''
          ? this.profileItems(group, true) : [group.kind === 'group' ? Object.assign(group, { description: undefined }) : group]) : groups;
      const savedActive = state.profile?.id && groups.some(group => group.kind === 'group' &&
        this.connectionTree.getChildren(group).some(profile => profile.profileId === state.profile.id));
      const jdbc = this.jdbcSource?.getChildren() || [];
      const sqlite = this.sqliteSource?.getChildren() || [];
      const duckDb = this.duckDbSource?.getChildren() || [];
      const ddl = this.ddlSource?.getChildren() || [];
      const workspace = this.workspaceSource?.getChildren() || [];
      const sourceIds = new Set(sources.map(item => item.id).filter(Boolean));
      const separateDuckDb = duckDb.filter(item => !item.id || !sourceIds.has(item.id));
      const sqlServer = this.sqlServerSource?.getChildren() || [];
      const oracle = this.oracleSource?.getChildren() || [];
      const h2 = this.h2Source?.getChildren() || [];
      const hsqldb = this.hsqldbSource?.getChildren() || [];
      const derby = this.derbySource?.getChildren() || [];
      const cockroach = this.cockroachSource?.getChildren() || [];
      const firebird = this.firebirdSource?.getChildren() || [];
      const clickhouse = this.clickhouseSource?.getChildren() || [];
      const dynamoDbLocal = this.dynamoDbLocalSource?.getChildren() || [];
      const sorted = this.viewOptions().sortSources;
      const ordered = rows => this.placed(sorted ? [...rows].sort((one, other) => String(one.label).localeCompare(String(other.label))) : rows, sorted);
      const quickStart = state.desktop && !state.mysql && !state.sampleData && !groups.length &&
        !jdbc.length && !sqlite.length && !ddl.length && !duckDb.length && !workspace.length && !sqlServer.length && !oracle.length && !h2.length && !hsqldb.length && !derby.length && !cockroach.length && !firebird.length && !clickhouse.length && !dynamoDbLocal.length;
      if (state.desktop) this.setQuickStartVisible(quickStart);
      if (quickStart) {
        return this.quickSourceItems();
      }
      if ((!state.mysql || savedActive) && !state.sampleData) return ordered([...sources, ...jdbc, ...sqlite, ...separateDuckDb, ...workspace, ...sqlServer, ...oracle, ...h2, ...hsqldb, ...derby, ...cockroach, ...firebird, ...clickhouse, ...dynamoDbLocal, ...ddl]);
      const root = new vscode.TreeItem(state.label, vscode.TreeItemCollapsibleState.Expanded);
      root.id = JSON.stringify([state.tableLayoutConnection ?? 'database']);
      root.kind = 'database';
      root.contextValue = 'rocketbrain.database';
      root.iconPath = new vscode.ThemeIcon('database');
      root.description = state.mysql ? 'MySQL / MariaDB · console sessions' : 'SQLite · sample data';
      Object.assign(root, this.catalogBinding());
      return [root, ...ordered([...sources, ...jdbc, ...sqlite, ...separateDuckDb, ...workspace, ...sqlServer, ...oracle, ...h2, ...hsqldb, ...derby, ...cockroach, ...firebird, ...clickhouse, ...dynamoDbLocal, ...ddl])];
    }
    if (parent.kind === 'database') {
      if (!state.mysql) return this.tableItems(parent);
      return this.schemaItems(parent);
    }
    if (parent.kind === 'schema') return this.currentCatalogNode(parent) ?
      state.desktop && state.mysql ? this.viewOptions().groupSchemaObjects ?
        this.activeKindItems(parent) : this.flatActiveItems(parent) : this.tableItems(parent) : [];
    if (parent.kind !== 'table') return [];
    if (state.mysql && (!this.currentCatalogNode(parent) || !this.visibleKind(parent.table?.kind))) return [];
    // Below the schema the keys and indexes have folders of their own.
    const detail = this.tableDetail(parent.table), only = this.viewOptions().elementsUnderSchema ? ['column'] : undefined;
    detail.columns.forEach((column, at) => { column.row = this.columnRow(parent, parent.table.columns[at]); });
    return this.rows.elements(parent, detail, only);
  }
  /** What the actions look for in the row of a column. */
  columnRow(parent, col) {
    return { kind: 'column', table: parent.table, column: col, contextValue: parent.table.kind === 'view'
      ? (this.readOnlyCatalog() ? 'rocketbrain.viewColumnReadOnly' : 'rocketbrain.viewColumn')
      : (this.readOnlyCatalog() ? 'rocketbrain.tableColumnReadOnly' : 'rocketbrain.tableColumn'),
    catalogTableFingerprint: parent.catalogTableFingerprint, catalogColumnFingerprint: JSON.stringify(col),
    ...this.catalogBinding(), catalogProfileRevision: parent.catalogProfileRevision };
  }
  tableItems(parent, kind) {
    const { state, vscode } = this;
    const stale = new Map((state.metadata?.refresh?.staleObjects ?? []).map(item => [item.name, item.reason]));
    const options = this.viewOptions();
    return this.rows.prefixed(parent, this.rows.sorted(state.schema.filter(table => (!kind || table.kind === kind) && this.visibleKind(table.kind))), (self, table) => {
      const item = new vscode.TreeItem(table.name, vscode.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([state.tableLayoutConnection ?? 'database', parent.schemaName ?? 'main', table.name]);
      item.parent = self;
      item.kind = 'table';
      item.contextValue = state.mysql && table.kind === 'view'
        ? (this.readOnlyCatalog() ? 'rocketbrain.viewReadOnly' : 'rocketbrain.view')
        : (this.readOnlyCatalog() ? 'rocketbrain.tableReadOnly' : 'rocketbrain.table');
      item.table = table;
      item.catalogTableFingerprint = JSON.stringify(table);
      item.iconPath = new vscode.ThemeIcon('table');
      item.description = options.commentsInsteadOfDetails ? table.comment || (stale.has(table.name) ? 'last known' : undefined) :
        state.desktop && state.mysql ? (stale.has(table.name) ? 'last known' : undefined) :
          `${table.columns.length} columns` + (stale.has(table.name) ? ' · last known' : '');
      if (stale.has(table.name)) item.tooltip = stale.get(table.name);
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      return item;
    });
  }
  /** Draws the tree again, or only a saved source with what is below it. */
  refresh(sourceId) { this.events.fire(sourceId === undefined ? undefined : this.sourceRows.get(String(sourceId).toLowerCase())); }
  dispose() {
    if (this.quickStartVisible) this.setQuickStartVisible(false);
    for (const changes of this.viewChanges ?? []) changes?.dispose?.();
    this.connectionChanges?.dispose(); this.workspaceChanges?.dispose(); this.catalogChanges?.dispose(); this.sourceChanges?.dispose(); this.trustChanges?.dispose(); this.virtualChanges?.dispose(); this.events.dispose();
  }
}

module.exports = { SchemaTree };
