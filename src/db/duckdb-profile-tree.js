'use strict';

const path = require('node:path');
const { currentSavedSession, currentDuckDbObject } = require('./duckdb-object-data');

function createDuckDbProfileTree(vscode, { adapter, duckdb }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state, parent) => Object.assign(new vscode.TreeItem(label, state),
    { id, kind, parent });
  const targetFor = (row, session) => ({ profileId: row.id, revision: row.revision,
    sessionToken: session.sessionToken });
  const current = target => currentSavedSession(adapter, duckdb, target);
  const message = (parent, label) => item(label, parent.id + ':message:' + label,
    'duckdb-message', None, parent);
  const unavailable = parent => {
    try { current(parent.catalogTarget || parent.objectTarget); }
    catch { return []; }
    return [message(parent, 'Catalog unavailable · refresh to retry')];
  };

  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const session = duckdb?.savedSession?.();
        const active = session?.profileId === row.id && session.revision === row.revision &&
          session.profileClient === row.profile.client && session.profileFile === row.profile.file;
        const node = item(row.profile.name, 'duckdb-profile:' + row.id, 'duckdb-profile',
          active ? Collapsed : None);
        node.profileId = row.id; node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.duckdbProfileActive' : 'rocketbrain.duckdbProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'DuckDB · ' + path.basename(row.profile.file) +
          (active ? ' · catalog open' : ' · read-only');
        node.tooltip = row.profile.name + '\n' + row.profile.file +
          '\nOpen a bounded read-only query and catalog from this saved source.';
        if (active) node.catalogTarget = targetFor(row, session);
        else node.command = { command: 'rocketbrain.duckdb.openSavedQuery', title: 'Open Read-Only Query',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      if (!parent.kind?.startsWith('duckdb-')) return [];
      return (async () => {
      const target = parent.objectTarget || parent.catalogTarget;
      try { current(target); } catch { return []; }
      if (parent.kind === 'duckdb-profile') {
        try {
          const catalog = await duckdb.catalog();
          current(target);
          const query = item('New Query Console', parent.id + ':query', 'duckdb-console', None, parent);
          query.iconPath = new vscode.ThemeIcon('terminal');
          query.command = { command: 'rocketbrain.duckdb.openSavedQuery', title: 'New Query Console',
            arguments: [{ profileId: target.profileId, revision: target.revision }] };
          const schemas = [...new Set(catalog.objects.map(object => object.schema))].map(name => {
            const node = item(name, parent.id + ':schema:' + name, 'duckdb-schema', Collapsed, parent);
            node.catalogTarget = { ...target, schema: name };
            node.iconPath = new vscode.ThemeIcon('symbol-namespace');
            return node;
          });
          const extra = catalog.truncated ? [message(parent, 'First 500 objects shown')] : [];
          return [query, ...schemas, ...extra];
        } catch { return unavailable(parent); }
      }
      if (parent.kind === 'duckdb-schema') {
        try {
          const catalog = await duckdb.catalog();
          current(target);
          const objects = catalog.objects.filter(object => object.schema === target.schema);
          return [['table', 'Tables'], ['view', 'Views']].filter(([kind]) =>
            objects.some(object => object.kind === kind)).map(([kind, label]) => {
            const node = item(label, parent.id + ':kind:' + kind, 'duckdb-kind', Collapsed, parent);
            node.catalogTarget = { ...target, kind };
            node.description = String(objects.filter(object => object.kind === kind).length);
            node.iconPath = new vscode.ThemeIcon('folder');
            return node;
          });
        } catch { return unavailable(parent); }
      }
      if (parent.kind === 'duckdb-kind') {
        try {
          const catalog = await duckdb.catalog();
          current(target);
          return catalog.objects.flatMap((object, index) => {
            if (object.schema !== target.schema || object.kind !== target.kind) return [];
            const node = item(object.name, parent.id + ':object:' + index, 'duckdb-object',
              Collapsed, parent);
            node.objectTarget = { ...target, objectIndex: index,
              object: { schema: object.schema, name: object.name, kind: object.kind } };
            node.contextValue = 'rocketbrain.duckdbObject';
            node.iconPath = new vscode.ThemeIcon(object.kind === 'view' ? 'eye' : 'table');
            node.description = object.kind;
            node.command = { command: 'rocketbrain.duckdb.openSavedObject', title: 'Open Data',
              arguments: [node.objectTarget] };
            return [node];
          });
        } catch { return unavailable(parent); }
      }
      if (parent.kind === 'duckdb-object') {
        try {
          const { object } = await currentDuckDbObject({ adapter, duckdb, target: parent.objectTarget });
          const detail = await duckdb.describe(object);
          current(parent.objectTarget);
          return [...detail.columns.map((column, index) => {
            const node = item(column.name, parent.id + ':column:' + index,
              'duckdb-column', None, parent);
            node.iconPath = new vscode.ThemeIcon('symbol-field');
            node.description = column.type + (column.nullable === false ? ' · NOT NULL' : '');
            return node;
          }), ...(detail.truncated ? [message(parent, 'First 200 columns shown')] : [])];
        } catch { return unavailable(parent); }
      }
      return [];
      })();
    }
  };
}

module.exports = { createDuckDbProfileTree };
