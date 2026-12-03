'use strict';

function createSqlServerProfileTree(vscode, { adapter }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state) => Object.assign(new vscode.TreeItem(label, state), { id, kind });
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const session = adapter.session?.();
        const active = session?.profileId === row.id && session.revision === row.revision;
        const node = item(row.profile.name, 'sqlserver-profile:' + row.id,
          'sqlserver-profile', active ? Collapsed : None);
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.sqlServerProfileActive' : 'rocketbrain.sqlServerProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'Microsoft SQL Server · ' + row.profile.host + ':' + row.profile.port +
          (active ? ' · catalog open' : '');
        node.tooltip = row.profile.name + '\n' + row.profile.host + ':' + row.profile.port +
          (row.profile.database ? '\n' + row.profile.database : '') +
          '\nDouble-click to open the catalog; edit the source in Data Sources and Drivers.';
        if (!active) node.command = { command: 'rocketbrain.sqlServer.openSaved', title: 'Connect',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      const opened = adapter.session?.();
      if (!opened || parent.profileId !== opened.profileId ||
          parent.profileRevision && parent.profileRevision !== opened.revision) return [];
      if (parent.kind === 'sqlserver-profile') {
        const console = item('New Query Console', 'sqlserver-console:' + opened.profileId,
          'sqlserver-console', None);
        console.parent = parent;
        console.iconPath = new vscode.ThemeIcon('terminal');
        console.command = { command: 'rocketbrain.sqlServer.newQuery', title: 'New Query Console' };
        const run = item('Run Current Query', 'sqlserver-run:' + opened.profileId,
          'sqlserver-run', None);
        run.parent = parent;
        run.iconPath = new vscode.ThemeIcon('play');
        run.command = { command: 'rocketbrain.sqlServer.run', title: 'Run Current Query' };
        const disconnect = item('Disconnect', 'sqlserver-disconnect:' + opened.profileId,
          'sqlserver-disconnect', None);
        disconnect.parent = parent;
        disconnect.iconPath = new vscode.ThemeIcon('debug-disconnect');
        disconnect.command = { command: 'rocketbrain.sqlServer.disconnect', title: 'Disconnect' };
        return [console, run, disconnect, ...opened.objects.map((object, index) => {
          const node = item(object.name, 'sqlserver-object:' + opened.profileId + ':' + index,
            'sqlserver-object', Collapsed);
          node.parent = parent;
          node.profileId = opened.profileId;
          node.objectTarget = { profileId: opened.profileId, revision: opened.revision,
            connectionId: opened.connectionId, objectIndex: index, object: { ...object } };
          node.contextValue = 'rocketbrain.sqlServerObject';
          node.iconPath = new vscode.ThemeIcon(object.kind === 'VIEW' ? 'eye' : 'table');
          node.description = [object.schema, object.kind].filter(Boolean).join(' · ');
          node.command = { command: 'rocketbrain.sqlServer.openObject', title: 'Open Data',
            arguments: [node.objectTarget] };
          return node;
        })];
      }
      if (parent.kind !== 'sqlserver-object') return [];
      return adapter.describeObject(parent.objectTarget).then(detail => detail.columns.map((column, index) => {
        const node = item(column.name, parent.id + ':column:' + index, 'sqlserver-column', None);
        node.parent = parent;
        node.iconPath = new vscode.ThemeIcon('symbol-field');
        node.description = column.typeName + (column.nullable === false ? ' · NOT NULL' : '');
        return node;
      }));
    }
  };
}

module.exports = { createSqlServerProfileTree };
