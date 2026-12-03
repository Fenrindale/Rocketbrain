'use strict';

const { validateOracleSelect } = require('./oracle-read-query');

function createOracleProfileTree(vscode, { adapter }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const active = adapter.active();
        const connected = active?.id === row.id && active.revision === row.revision;
        const node = new vscode.TreeItem(row.profile.name, connected ? Collapsed : None);
        node.id = 'oracle-profile:' + row.id;
        node.kind = 'oracle-profile';
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = connected ? 'rocketbrain.oracleProfileActive' : 'rocketbrain.oracleProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'Oracle · ' + row.profile.connectionType.toUpperCase() +
          ' · ' + row.profile.host + ':' + row.profile.port + (connected ? ' · connected' : '');
        node.tooltip = row.profile.name + '\n' + row.profile.host + ':' + row.profile.port + '\n' +
          (row.profile.connectionType === 'sid' ? 'SID ' + row.profile.sid : 'Service ' + row.profile.service);
        if (!connected) node.command = { command: 'rocketbrain.oracle.openSaved', title: 'Connect Oracle Data Source',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      if (parent.kind !== 'oracle-profile') return [];
      const active = adapter.active();
      if (!active || active.id !== parent.profileId || active.revision !== parent.profileRevision) return [];
      return (active.catalog?.objects || []).map((object, index) => ({ object, index }))
        .filter(({ object }) => typeof object?.name === 'string' && object.name)
        .map(({ object, index }) => {
          const node = new vscode.TreeItem(object.name, None);
          node.id = 'oracle-object:' + active.id + ':' + index;
          node.kind = 'oracle-object';
          node.parent = parent;
          node.profileId = active.id;
          node.objectTarget = { profileId: active.id, revision: active.revision,
            connectionId: active.connectionId, objectIndex: index, object: { ...object } };
          node.iconPath = new vscode.ThemeIcon(String(object.kind || '').toLowerCase() === 'view' ? 'eye' : 'table');
          node.description = [object.schema, object.kind].filter(Boolean).join(' · ');
          node.tooltip = [object.catalog, object.schema, object.name, object.kind].filter(Boolean).join(' / ');
          try {
            validateOracleSelect(`SELECT * FROM ${object.schema}.${object.name}`, active.catalog.objects);
            node.contextValue = 'rocketbrain.oracleTable';
            node.command = { command: 'rocketbrain.oracle.openObject', title: 'Open Data',
              arguments: [node.objectTarget] };
          } catch { node.contextValue = 'rocketbrain.oracleObjectReadOnly'; }
          return node;
        });
    }
  };
}

module.exports = { createOracleProfileTree };
