'use strict';

function createDynamoDbLocalProfileTree(vscode, { adapter }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state) => Object.assign(new vscode.TreeItem(label, state), { id, kind });
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const opened = adapter.session(), active = opened?.profileId === row.id && opened.revision === row.revision;
        const node = item(row.profile.name, 'dynamodb-local-profile:' + row.id, 'dynamodb-local-profile', active ? Collapsed : None);
        node.profileId = row.id; node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.dynamoDbLocalProfileActive' : 'rocketbrain.dynamoDbLocalProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'DynamoDB Local' + (active ? ' · connected' : '');
        node.tooltip = row.profile.name + '\nDynamoDB Local · ' + row.profile.host + ':' + row.profile.port +
          '\nDouble-click to connect; edit in Data Sources and Drivers.';
        if (!active) node.command = { command: 'rocketbrain.dynamodbLocal.openSaved', title: 'Connect',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      const opened = adapter.session();
      if (!opened || parent.profileId !== opened.profileId ||
          parent.profileRevision && parent.profileRevision !== opened.revision) return [];
      if (parent.kind === 'dynamodb-local-profile') {
        const console = item('New Query Console', 'dynamodb-local-console:' + opened.profileId, 'dynamodb-local-console', None);
        console.parent = parent; console.iconPath = new vscode.ThemeIcon('terminal');
        console.command = { command: 'rocketbrain.dynamodbLocal.newQuery', title: 'New Query Console' };
        const disconnect = item('Disconnect', 'dynamodb-local-disconnect:' + opened.profileId, 'dynamodb-local-disconnect', None);
        disconnect.parent = parent; disconnect.iconPath = new vscode.ThemeIcon('debug-disconnect');
        disconnect.command = { command: 'rocketbrain.dynamodbLocal.disconnect', title: 'Disconnect' };
        return [console, disconnect, ...opened.tables.map(table => {
          const node = item(table, 'dynamodb-local-table:' + opened.profileId + ':' + table,
            'dynamodb-local-table', Collapsed);
          node.parent = parent; node.profileId = opened.profileId;
          node.objectTarget = { profileId: opened.profileId, revision: opened.revision,
            connectionId: opened.connectionId, table };
          node.contextValue = 'rocketbrain.dynamoDbLocalTable';
          node.iconPath = new vscode.ThemeIcon('table');
          node.command = { command: 'rocketbrain.dynamodbLocal.openObject', title: 'Open Data',
            arguments: [node.objectTarget] };
          return node;
        })];
      }
      if (parent.kind !== 'dynamodb-local-table') return [];
      return adapter.describeObject(parent.objectTarget).then(detail => detail.columns.map((column, index) => {
        const node = item(column.name, parent.id + ':column:' + index, 'dynamodb-local-column', None);
        node.parent = parent; node.iconPath = new vscode.ThemeIcon('symbol-field');
        node.description = column.typeName;
        return node;
      }));
    }
  };
}

module.exports = { createDynamoDbLocalProfileTree };
