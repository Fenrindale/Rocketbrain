'use strict';

const { currentSavedSession, currentDuckDbObject } = require('./duckdb-object-data');
const { createTreeRows } = require('./source-tree');

function createDuckDbProfileTree(vscode, { adapter, duckdb, options }) {
  const rows = createTreeRows(vscode, options), { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const current = target => currentSavedSession(adapter, duckdb, target);
  let seen;
  const isCurrent = target => { try { current(target); return true; } catch { return false; } };
  async function details(objectTarget) {
    const { object } = await currentDuckDbObject({ adapter, duckdb, target: objectTarget }), detail = await duckdb.describe(object);
    current(objectTarget);
    return { columns: detail.columns.map(column => ({ name: column.name, type: column.type, nullable: column.nullable !== false, defaultValue: column.defaultValue, primaryKey: column.primaryKey === true })) };
  }
  async function children(node) {
    const target = node.catalogTarget;
    if (!isCurrent(target)) return [];
    try {
      const catalog = await duckdb.catalog(), schemas = new Map();
      current(target);
      if (seen?.token !== target.sessionToken) seen = { token: target.sessionToken, at: new Date().toISOString() };
      catalog.objects.forEach((object, index) => {
        const objectTarget = { ...target, schema: object.schema, kind: object.kind, objectIndex: index, object: { schema: object.schema, name: object.name, kind: object.kind } };
        if (!schemas.has(object.schema)) schemas.set(object.schema, []);
        schemas.get(object.schema).push({ name: object.name, kind: object.kind, details: () => details(objectTarget), row: { kind: 'duckdb-object', contextValue: 'rocketbrain.duckdbObject', objectTarget,
          command: { command: 'rocketbrain.duckdb.openSavedObject', title: 'Open Data', arguments: [objectTarget] } } });
      });
      if (!schemas.size) schemas.set('main', []);
      return rows.outlineRows(node, { loadedAt: seen.at, schemas: [...schemas].map(([name, objects]) => ({ name, objects })) });
    } catch (error) { return isCurrent(target) ? [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })] : []; }
  }
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const session = duckdb?.savedSession?.(), active = session?.profileId === row.id && session.revision === row.revision && session.profileClient === row.profile.client && session.profileFile === row.profile.file;
        const node = new vscode.TreeItem(row.profile.name, active ? Collapsed : None);
        Object.assign(node, { id: 'duckdb-profile:' + row.id, kind: 'duckdb-profile', profileId: row.id, profileRevision: row.revision, contextValue: `rocketbrain.duckdbProfile${active ? 'Active' : ''}`,
          iconPath: new vscode.ThemeIcon('database'), tooltip: row.profile.name + '\n' + row.profile.file });
        if (active) { node.catalogTarget = { profileId: row.id, revision: row.revision, sessionToken: session.sessionToken }; node.children = () => children(node); }
        else node.command = { command: 'rocketbrain.duckdb.openSavedQuery', title: 'Connect', arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
    }
  };
}

module.exports = { createDuckDbProfileTree };
