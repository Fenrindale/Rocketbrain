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
  getTreeItem(item) { return item; }
  getParent(item) { return item.parent; }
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
  schemaItem(parent) {
    const { vscode } = this;
    const binding = this.catalogBinding();
    if (!binding.catalogDatabase) return null;
    const node = new vscode.TreeItem(binding.catalogDatabase, vscode.TreeItemCollapsibleState.Collapsed);
    node.id = JSON.stringify([binding.catalogConnection ?? 'database', 'schema', binding.catalogDatabase]);
    node.parent = parent;
    node.kind = 'schema';
    node.contextValue = this.readOnlyCatalog() ? 'rocketbrain.schemaReadOnly' : 'rocketbrain.schema';
    node.schemaName = binding.catalogDatabase;
    node.iconPath = new vscode.ThemeIcon('symbol-namespace');
    node.description = binding.catalogOffline ? 'offline metadata active' : undefined;
    Object.assign(node, binding);
    if (parent.kind === 'profile') node.catalogProfileRevision = parent.profileRevision;
    return node;
  }
  getChildren(parent) {
    const { state, vscode } = this;
    if (parent?.kind?.startsWith('jdbc-')) return this.jdbcSource?.getChildren(parent) || [];
    if (parent?.kind === 'group') return (this.connectionTree?.getChildren(parent) || []).map(item => {
      if (state.mysql && item.profileId === state.profile?.id) {
        item.collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
      }
      return item;
    });
    if (parent?.kind === 'profile') {
      const sessions = this.connectionTree?.getChildren(parent) || [];
      const schema = state.mysql && state.profile?.id === parent.profileId && this.schemaItem(parent);
      return schema ? [...sessions, schema] : sessions;
    }
    if (!parent) {
      const groups = this.connectionTree?.getChildren() || [];
      const savedActive = state.profile?.id && groups.some(group =>
        this.connectionTree.getChildren(group).some(profile => profile.profileId === state.profile.id));
      const jdbc = this.jdbcSource?.getChildren() || [];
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
      const schema = this.schemaItem(parent);
      return schema ? [schema] : [];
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
  dispose() { this.connectionChanges?.dispose(); this.events.dispose(); }
}

module.exports = { SchemaTree };
