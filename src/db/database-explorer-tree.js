'use strict';

// The Explorer keeps object identity in each node. A command invoked from an old
// tree item must never silently target a same-named object after reconnecting.
class SchemaTree {
  constructor(state, vscode = require('vscode')) {
    this.state = state;
    this.vscode = vscode;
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
  attachSchemaCatalog(catalog) {
    this.catalogChanges?.dispose();
    this.schemaCatalog = catalog;
    this.catalogCountKey = undefined;
    this.catalogCount = undefined;
    this.catalogChanges = catalog?.onDidChange?.(() => {
      this.catalogCountKey = undefined;
      this.refresh();
    });
    this.refresh();
  }
  getTreeItem(item) { return item; }
  getParent(item) { return item.parent; }
  quickSourceItems() {
    const items = [
      { name: 'PostgreSQL', engine: 'PostgreSQL', supported: true },
      { name: 'MySQL', engine: 'MySQL', supported: true },
      { name: 'Microsoft SQL Server', supported: false },
      { name: 'All Data Sources', menu: true, supported: true }
    ];
    return items.map(({ name, engine, menu, supported }) => {
      const item = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.None);
      item.id = `rocketbrain.quickSource.${engine || (menu ? 'all' : 'sqlserver')}`;
      item.kind = 'quickSource';
      item.contextValue = supported ? 'rocketbrain.quickSource' : 'rocketbrain.quickSourceUnavailable';
      item.iconPath = new this.vscode.ThemeIcon(menu ? 'ellipsis' : 'database');
      if (supported) item.command = { command: menu ? 'rocketbrain.desktop.allDataSourcesMenu' :
        'rocketbrain.desktop.dataSourcesDialog', title: name,
      ...(engine && { arguments: [{ engine }] }) };
      else { item.description = 'Unavailable'; item.tooltip = 'This provider has no central data source adapter.'; }
      return item;
    });
  }
  catalogBinding() {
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
  selectedSchemaNames() {
    const active = this.catalogBinding().catalogDatabase;
    const selected = this.schemaCatalog?.selection?.()?.schemas;
    return Array.isArray(selected) ? [...new Set(selected.filter(name => typeof name === 'string' && name))] :
      active ? [active] : [];
  }
  selectedCatalogNode(item) {
    return this.currentCatalogNode(item) && this.selectedSchemaNames().includes(item.schemaName);
  }
  ensureCatalogCount() {
    const binding = this.catalogBinding();
    const key = JSON.stringify([binding.catalogConnection, binding.catalogEpoch, binding.catalogDatabase]);
    if (!this.schemaCatalog || !binding.catalogConnection || this.catalogCountKey === key) return;
    this.catalogCountKey = key;
    this.catalogCount = undefined;
    void Promise.resolve().then(() => this.schemaCatalog.visibleSchemas()).then(visible => {
      if (this.catalogCountKey !== key) return;
      this.catalogCount = visible.truncated ? `${visible.names.length}+` : visible.names.length;
      this.refresh();
    }).catch(() => { /* A disconnected source has no schema inventory. */ });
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
    const { vscode } = this;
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
    node.description = binding.catalogOffline ? 'offline metadata active' : active ? 'SQL default' : undefined;
    Object.assign(node, binding);
    if (parent.kind === 'profile') node.catalogProfileRevision = parent.profileRevision;
    return node;
  }
  schemaItems(parent) {
    const names = this.selectedSchemaNames();
    const selector = this.schemaSelectorItem(parent);
    return [...(selector ? [selector] : []), ...names.map(name => this.schemaItem(parent, name))];
  }
  async catalogKindItems(parent) {
    if (!this.selectedCatalogNode(parent)) return [];
    let visible;
    try { visible = await this.schemaCatalog.visibleSchemas(); }
    catch { return this.selectedCatalogNode(parent) ? [this.catalogMessage(parent, 'Catalog unavailable · refresh to retry')] : []; }
    if (!this.selectedCatalogNode(parent)) return [];
    if (!visible.names.includes(parent.schemaName)) return [this.catalogMessage(parent, 'Schema unavailable to this account')];
    return visible.kinds.map(({ kind, label }) => {
      const item = new this.vscode.TreeItem(label, this.vscode.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([parent.catalogConnection, parent.schemaName, kind]);
      item.kind = 'catalogKind';
      item.objectKind = kind;
      item.parent = parent;
      item.schemaName = parent.schemaName;
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      return item;
    });
  }
  catalogMessage(parent, label) {
    const item = new this.vscode.TreeItem(label, this.vscode.TreeItemCollapsibleState.None);
    item.parent = parent;
    return item;
  }
  async catalogObjects(parent) {
    if (!this.selectedCatalogNode(parent)) return [];
    const schema = parent.schemaName;
    let page;
    try { page = await this.schemaCatalog.list(schema, parent.objectKind, parent.after ?? ''); }
    catch { return this.selectedCatalogNode(parent) ? [this.catalogMessage(parent, 'Catalog unavailable · refresh to retry')] : []; }
    const { items, next } = page;
    if (!this.selectedCatalogNode(parent)) return [];
    const result = items.map(object => {
      const item = new this.vscode.TreeItem(object.name, this.vscode.TreeItemCollapsibleState.None);
      item.id = JSON.stringify([parent.catalogConnection, schema, object.kind, object.name]);
      item.kind = 'catalogObject';
      item.contextValue = 'rocketbrain.catalogObject';
      item.parent = parent;
      item.schemaName = schema;
      item.object = object;
      item.iconPath = new this.vscode.ThemeIcon(object.kind === 'view' ? 'eye' : 'database');
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      item.command = { command: 'rocketbrain.db.explorer.goToDdl', title: 'Go to DDL', arguments: [item] };
      return item;
    });
    if (next && next !== parent.after) {
      const more = new this.vscode.TreeItem('More…', this.vscode.TreeItemCollapsibleState.Collapsed);
      more.id = JSON.stringify([parent.catalogConnection, schema, parent.objectKind, next]);
      more.kind = 'catalogMore';
      more.parent = parent;
      more.schemaName = schema;
      more.objectKind = parent.objectKind;
      more.after = next;
      Object.assign(more, this.catalogBinding());
      more.catalogProfileRevision = parent.catalogProfileRevision;
      result.push(more);
    }
    return result;
  }
  getChildren(parent) {
    const { state, vscode } = this;
    if (parent?.kind?.startsWith('jdbc-')) return this.jdbcSource?.getChildren(parent) || [];
    if (parent?.kind === 'catalogSchema') return this.catalogKindItems(parent);
    if (parent?.kind === 'catalogKind' || parent?.kind === 'catalogMore') return this.catalogObjects(parent);
    if (parent?.kind === 'group') return (this.connectionTree?.getChildren(parent) || []).map(item => {
      if (state.mysql && item.profileId === state.profile?.id) {
        item.collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
      }
      return item;
    });
    if (parent?.kind === 'profile') {
      const sessions = this.connectionTree?.getChildren(parent) || [];
      return state.mysql && state.profile?.id === parent.profileId
        ? [...this.schemaItems(parent), ...sessions] : sessions;
    }
    if (!parent) {
      const groups = this.connectionTree?.getChildren() || [];
      const savedActive = state.profile?.id && groups.some(group =>
        this.connectionTree.getChildren(group).some(profile => profile.profileId === state.profile.id));
      const jdbc = this.jdbcSource?.getChildren() || [];
      if (state.desktop && !state.mysql && !state.sampleData && !groups.length && !jdbc.length) {
        return this.quickSourceItems();
      }
      if ((!state.mysql || savedActive) && !state.sampleData) return [...groups, ...jdbc];
      const root = new vscode.TreeItem(state.label, vscode.TreeItemCollapsibleState.Expanded);
      root.id = JSON.stringify([state.tableLayoutConnection ?? 'database']);
      root.kind = 'database';
      root.contextValue = 'rocketbrain.database';
      root.iconPath = new vscode.ThemeIcon('database');
      root.description = state.mysql ? 'MySQL / MariaDB · console sessions' : 'SQLite · sample data';
      Object.assign(root, this.catalogBinding());
      return [root, ...groups, ...jdbc];
    }
    if (parent.kind === 'database') {
      if (!state.mysql) return this.tableItems(parent);
      return this.schemaItems(parent);
    }
    if (parent.kind === 'schema') return this.currentCatalogNode(parent) ? this.tableItems(parent) : [];
    if (parent.kind !== 'table') return [];
    if (state.mysql && !this.currentCatalogNode(parent)) return [];
    return (parent.table?.columns || []).map(col => {
      const item = new vscode.TreeItem(col.name);
      item.id = JSON.stringify([state.tableLayoutConnection ?? 'database', parent.catalogDatabase ?? 'main', parent.table.name, col.name]);
      item.parent = parent;
      item.kind = 'column';
      item.description = col.type + (col.primaryKey ? ' · PK' : '');
      item.iconPath = new vscode.ThemeIcon(col.primaryKey ? 'key' : 'symbol-field');
      item.contextValue = parent.table.kind === 'view'
        ? (this.readOnlyCatalog() ? 'rocketbrain.viewColumnReadOnly' : 'rocketbrain.viewColumn')
        : (this.readOnlyCatalog() ? 'rocketbrain.tableColumnReadOnly' : 'rocketbrain.tableColumn');
      item.table = parent.table;
      item.column = col;
      item.catalogTableFingerprint = parent.catalogTableFingerprint;
      item.catalogColumnFingerprint = JSON.stringify(col);
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      return item;
    });
  }
  tableItems(parent) {
    const { state, vscode } = this;
    const stale = new Map((state.metadata?.refresh?.staleObjects ?? []).map(item => [item.name, item.reason]));
    return state.schema.map(table => {
      const item = new vscode.TreeItem(table.name, vscode.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([state.tableLayoutConnection ?? 'database', parent.schemaName ?? 'main', table.name]);
      item.parent = parent;
      item.kind = 'table';
      item.contextValue = state.mysql && table.kind === 'view'
        ? (this.readOnlyCatalog() ? 'rocketbrain.viewReadOnly' : 'rocketbrain.view')
        : (this.readOnlyCatalog() ? 'rocketbrain.tableReadOnly' : 'rocketbrain.table');
      item.table = table;
      item.catalogTableFingerprint = JSON.stringify(table);
      item.iconPath = new vscode.ThemeIcon('table');
      item.description = `${table.columns.length} columns` + (stale.has(table.name) ? ' · last known' : '');
      if (stale.has(table.name)) item.tooltip = stale.get(table.name);
      Object.assign(item, this.catalogBinding());
      item.catalogProfileRevision = parent.catalogProfileRevision;
      item.command = { command: 'rocketbrain.openTable', title: 'Preview Table', arguments: [item] };
      return item;
    });
  }
  refresh() { this.events.fire(); }
  dispose() { this.connectionChanges?.dispose(); this.catalogChanges?.dispose(); this.events.dispose(); }
}

module.exports = { SchemaTree };
