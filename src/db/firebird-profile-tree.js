'use strict';

function createFirebirdProfileTree(vscode, { adapter }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state) => Object.assign(new vscode.TreeItem(label, state), { id, kind });
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const opened = adapter.session();
        const active = opened?.profileId === row.id && opened.revision === row.revision;
        const node = item(row.profile.name, 'firebird-profile:' + row.id, 'firebird-profile', active ? Collapsed : None);
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.firebirdProfileActive' : 'rocketbrain.firebirdProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'Firebird · Basic' + (active ? ' · catalog open' : '');
        node.tooltip = row.profile.name + '\nFirebird Basic · ' + row.profile.host + ':' + row.profile.port +
          '\nDouble-click to connect; edit the source in Data Sources and Drivers.';
        if (!active) node.command = { command: 'rocketbrain.firebird.openSaved', title: 'Connect',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      const opened = adapter.session();
      if (!opened || parent.profileId !== opened.profileId ||
          parent.profileRevision && parent.profileRevision !== opened.revision) return [];
      if (parent.kind === 'firebird-profile') {
        const console = item('New Query Console', 'firebird-console:' + opened.profileId, 'firebird-console', None);
        console.parent = parent;
        console.iconPath = new vscode.ThemeIcon('terminal');
        console.command = { command: 'rocketbrain.firebird.newQuery', title: 'New Query Console' };
        const disconnect = item('Disconnect', 'firebird-disconnect:' + opened.profileId, 'firebird-disconnect', None);
        disconnect.parent = parent;
        disconnect.iconPath = new vscode.ThemeIcon('debug-disconnect');
        disconnect.command = { command: 'rocketbrain.firebird.disconnect', title: 'Disconnect' };
        return [console, disconnect, ...opened.objects.map((object, index) => {
          const node = item(object.name, 'firebird-object:' + opened.profileId + ':' + index,
            'firebird-object', Collapsed);
          node.parent = parent;
          node.profileId = opened.profileId;
          node.objectTarget = { profileId: opened.profileId, revision: opened.revision,
            connectionId: opened.connectionId, objectIndex: index, object: { ...object } };
          node.contextValue = 'rocketbrain.firebirdObject';
          node.iconPath = new vscode.ThemeIcon(object.kind === 'VIEW' ? 'eye' : 'table');
          node.description = [object.schema, object.kind].filter(Boolean).join(' · ');
          node.command = { command: 'rocketbrain.firebird.openObject', title: 'Open Data',
            arguments: [node.objectTarget] };
          return node;
        })];
      }
      if (parent.kind !== 'firebird-object') return [];
      return adapter.describeObject(parent.objectTarget).then(detail => detail.columns.map((column, index) => {
        const node = item(column.name, parent.id + ':column:' + index, 'firebird-column', None);
        node.parent = parent;
        node.iconPath = new vscode.ThemeIcon('symbol-field');
        node.description = column.typeName + (column.nullable === false ? ' · NOT NULL' : '');
        return node;
      }));
    }
  };
}

module.exports = { createFirebirdProfileTree };
