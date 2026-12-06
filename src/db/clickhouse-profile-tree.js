'use strict';

function createClickHouseProfileTree(vscode, { adapter }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state) => Object.assign(new vscode.TreeItem(label, state), { id, kind });
  const objectIcon = kind => kind === 'VIEW' || kind === 'MATERIALIZED VIEW' ? 'eye' :
    kind === 'REMOTE TABLE' ? 'cloud' : kind === 'DICTIONARY' ? 'book' :
      kind === 'SYSTEM TABLE' ? 'gear' : 'table';
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const opened = adapter.session();
        const active = opened?.profileId === row.id && opened.revision === row.revision;
        const node = item(row.profile.name, 'clickhouse-profile:' + row.id, 'clickhouse-profile', active ? Collapsed : None);
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.clickhouseProfileActive' : 'rocketbrain.clickhouseProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'ClickHouse' + (active ? ' · catalog open' : '');
        node.tooltip = row.profile.name + '\nClickHouse · ' + row.profile.host + ':' + row.profile.port +
          '\nDouble-click to connect; edit the source in Data Sources and Drivers.';
        if (!active) node.command = { command: 'rocketbrain.clickhouse.openSaved', title: 'Connect',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      const opened = adapter.session();
      if (!opened || parent.profileId !== opened.profileId ||
          parent.profileRevision && parent.profileRevision !== opened.revision) return [];
      if (parent.kind === 'clickhouse-profile') {
        const console = item('New Query Console', 'clickhouse-console:' + opened.profileId, 'clickhouse-console', None);
        console.parent = parent;
        console.iconPath = new vscode.ThemeIcon('terminal');
        console.command = { command: 'rocketbrain.clickhouse.newQuery', title: 'New Query Console' };
        const disconnect = item('Disconnect', 'clickhouse-disconnect:' + opened.profileId, 'clickhouse-disconnect', None);
        disconnect.parent = parent;
        disconnect.iconPath = new vscode.ThemeIcon('debug-disconnect');
        disconnect.command = { command: 'rocketbrain.clickhouse.disconnect', title: 'Disconnect' };
        return [console, disconnect, ...opened.objects.map((object, index) => {
          const node = item(object.name, 'clickhouse-object:' + opened.profileId + ':' + index,
            'clickhouse-object', Collapsed);
          node.parent = parent;
          node.profileId = opened.profileId;
          node.objectTarget = { profileId: opened.profileId, revision: opened.revision,
            connectionId: opened.connectionId, objectIndex: index, object: { ...object } };
          node.contextValue = 'rocketbrain.clickhouseObject';
          node.iconPath = new vscode.ThemeIcon(objectIcon(object.kind));
          node.description = [object.schema, object.kind].filter(Boolean).join(' · ');
          node.command = { command: 'rocketbrain.clickhouse.openObject', title: 'Open Data',
            arguments: [node.objectTarget] };
          return node;
        })];
      }
      if (parent.kind === 'clickhouse-projections') {
        if (parent.connectionId !== opened.connectionId) return [];
        return parent.projections.map((projection, index) => {
          const node = item(projection.name, parent.id + ':' + index, 'clickhouse-projection', None);
          node.parent = parent;
          node.profileId = opened.profileId;
          node.contextValue = 'rocketbrain.clickhouseProjection';
          node.iconPath = new vscode.ThemeIcon('symbol-structure');
          node.description = projection.type;
          node.projectionTarget = { ...parent.objectTarget, projectionName: projection.name };
          node.command = { command: 'rocketbrain.clickhouse.openProjection',
            title: 'Open Projection Definition', arguments: [node.projectionTarget] };
          return node;
        });
      }
      if (parent.kind !== 'clickhouse-object') return [];
      return Promise.all([
        adapter.describeObject(parent.objectTarget),
        adapter.listProjections(parent.objectTarget).then(projections => ({ projections }),
          () => ({ unavailable: true }))
      ]).then(([detail, result]) => {
        const columns = detail.columns.map((column, index) => {
          const node = item(column.name, parent.id + ':column:' + index, 'clickhouse-column', None);
          node.parent = parent;
          node.iconPath = new vscode.ThemeIcon('symbol-field');
          node.description = column.typeName + (column.nullable === false ? ' · NOT NULL' : '');
          return node;
        });
        if (result.unavailable) {
          const unavailable = item('Projections unavailable', parent.id + ':projections-unavailable',
            'clickhouse-projections-unavailable', None);
          unavailable.parent = parent;
          unavailable.tooltip = 'Projection metadata could not be read. Check access to system.projections and the table name.';
          return [...columns, unavailable];
        }
        if (!result.projections.length) return columns;
        const group = item('projections', parent.id + ':projections', 'clickhouse-projections', Collapsed);
        group.parent = parent;
        group.profileId = opened.profileId;
        group.connectionId = opened.connectionId;
        group.objectTarget = parent.objectTarget;
        group.projections = result.projections;
        group.contextValue = 'rocketbrain.clickhouseProjections';
        group.iconPath = new vscode.ThemeIcon('symbol-structure');
        return [...columns, group];
      });
    }
  };
}

module.exports = { createClickHouseProfileTree };
