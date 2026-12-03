'use strict';

function createSqlServerProfileTree(vscode, { adapter }) {
  return {
    getChildren(parent) {
      if (parent || !vscode.workspace.isTrusted) return [];
      return adapter.list().map(row => {
        const node = new vscode.TreeItem(row.profile.name, vscode.TreeItemCollapsibleState.None);
        node.id = 'sqlserver-profile:' + row.id;
        node.kind = 'sqlserver-profile';
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = 'rocketbrain.sqlServerProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'Microsoft SQL Server · ' + row.profile.host + ':' + row.profile.port;
        node.tooltip = row.profile.name + '\n' + row.profile.host + ':' + row.profile.port +
          (row.profile.database ? '\n' + row.profile.database : '') +
          '\nOpen Data Sources and Drivers to test or edit this connection.';
        node.command = { command: 'rocketbrain.desktop.dataSourcesDialog', title: 'Edit Data Source',
          arguments: [{ selectedId: row.id }] };
        return node;
      });
    }
  };
}

module.exports = { createSqlServerProfileTree };
