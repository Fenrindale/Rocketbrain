'use strict';

const { createTreeRows } = require('./source-tree');

/** DynamoDB has tables with attributes and nothing above them. */
function createDynamoDbLocalProfileTree(vscode, { adapter, options }) {
  const rows = createTreeRows(vscode, options), { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const session = row => { const now = adapter.session(); return now?.profileId === row.id && now.revision === row.revision ? now : undefined; };
  function tables(node, now) {
    return rows.objectRows(node, { objects: now.tables.map(table => {
      const objectTarget = { profileId: now.profileId, revision: now.revision, connectionId: now.connectionId, table };
      return { name: table, kind: 'table', row: { kind: 'dynamodb-local-table', contextValue: 'rocketbrain.dynamoDbLocalTable', objectTarget,
        command: { command: 'rocketbrain.dynamodbLocal.openObject', title: 'Open Data', arguments: [objectTarget] } },
      details: async () => ({ columns: (await adapter.describeObject(objectTarget)).columns.map(column => ({ name: column.name, type: column.typeName, primaryKey: column.primaryKey === true })) }) };
    }) });
  }
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const node = new vscode.TreeItem(row.profile.name, session(row) ? Collapsed : None);
        Object.assign(node, { id: 'dynamodb-local-profile:' + row.id, kind: 'dynamodb-local-profile', profileId: row.id, profileRevision: row.revision, contextValue: `rocketbrain.dynamoDbLocalProfile${session(row) ? 'Active' : ''}`,
          iconPath: new vscode.ThemeIcon('database'), tooltip: `${row.profile.name}\nDynamoDB Local · ${row.profile.host}:${row.profile.port}` });
        if (session(row)) node.children = () => { const now = session(row); return now ? tables(node, now) : []; };
        else node.command = { command: 'rocketbrain.dynamodbLocal.openSaved', title: 'Connect', arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
    }
  };
}

module.exports = { createDynamoDbLocalProfileTree };
