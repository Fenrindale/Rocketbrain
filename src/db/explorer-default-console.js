'use strict';

const sourceKinds = new Set(['profile', 'jdbc-profile', 'sqlserver-profile',
  'oracle-profile', 'clickhouse-profile']);

function isConsoleSource(node) {
  return sourceKinds.has(node?.kind) && typeof node?.profileId === 'string' &&
    typeof node?.id === 'string';
}

async function openSelectedExplorerDefaultConsole({ selected, mode, trusted, manager, jdbc,
  sqlServer, oracle, clickhouse, execute }) {
  if (mode() !== 'datagrip' || !trusted()) return;
  const node = selected();
  if (!isConsoleSource(node)) return;
  const sourceId = node.sourceId;
  const revision = sourceId ? node.sourceRevision : node.profileRevision;
  const prefix = sourceId ? 'jdbc-source:' : node.kind === 'profile' ? 'profile:' : `${node.kind}:`;
  if (revision === undefined || revision === null || node.id !== prefix + (sourceId || node.profileId))
    throw Error('The selected data source changed. Refresh Database Explorer and select it again.');

  let adapter, row, active, openCommand, queryCommand, target;
  if (node.kind === 'profile') {
    adapter = manager;
    row = adapter.list().find(item => item.id === node.profileId && item.revision === revision);
    queryCommand = 'rocketbrain.db.files.openDefaultConsole';
    target = { profileId: node.profileId, profileRevision: revision };
  } else if (node.kind === 'jdbc-profile' && sourceId) {
    adapter = jdbc?.dialogSourceAdapter;
    row = adapter?.list().find(item => item.id === sourceId && item.revision === revision &&
      item.profile.driverId === node.profileId);
    active = () => adapter.active()?.id === sourceId && adapter.active()?.revision === revision;
    openCommand = 'rocketbrain.jdbc.openSource';
    queryCommand = 'rocketbrain.jdbc.openDefaultQuery';
    target = { sourceId, revision };
  } else if (node.kind === 'jdbc-profile') {
    adapter = jdbc?.dialogAdapter;
    row = adapter?.list().find(item => item.id === node.profileId && item.revision === revision &&
      item.engine === 'postgresql');
    active = () => jdbc.active()?.id === node.profileId && !jdbc.dialogSourceAdapter?.active();
    openCommand = 'rocketbrain.jdbc.openProfile';
    queryCommand = 'rocketbrain.jdbc.openDefaultQuery';
    target = { profileId: node.profileId, revision };
  } else {
    const provider = {
      'sqlserver-profile': { adapter: sqlServer, open: 'rocketbrain.sqlServer.openSaved',
        query: 'rocketbrain.sqlServer.openDefaultQuery', active: value => value.session()?.profileId === node.profileId &&
          value.session()?.revision === revision },
      'oracle-profile': { adapter: oracle, open: 'rocketbrain.oracle.openSaved',
        query: 'rocketbrain.oracle.openDefaultQuery', active: value => value.active()?.id === node.profileId &&
          value.active()?.revision === revision },
      'clickhouse-profile': { adapter: clickhouse, open: 'rocketbrain.clickhouse.openSaved',
        query: 'rocketbrain.clickhouse.openDefaultQuery', active: value => value.session()?.profileId === node.profileId &&
          value.session()?.revision === revision }
    }[node.kind];
    adapter = provider.adapter;
    row = adapter?.list().find(item => item.id === node.profileId && item.revision === revision);
    active = () => provider.active(adapter);
    openCommand = provider.open;
    queryCommand = provider.query;
    target = { profileId: node.profileId, revision };
  }
  function assertCurrent() {
    const current = selected();
    if (mode() !== 'datagrip' || !trusted() || !row || !adapter?.list().some(item =>
      item.id === row.id && item.revision === revision) ||
      current?.id !== node.id || current?.kind !== node.kind ||
      current?.profileId !== node.profileId || current?.profileRevision !== node.profileRevision ||
      current?.sourceId !== sourceId || current?.sourceRevision !== node.sourceRevision) {
      throw Error('The selected data source changed. Refresh Database Explorer and select it again.');
    }
  }
  assertCurrent();
  if (node.kind === 'profile') return execute(queryCommand, target);
  if (!active()) {
    const opened = await execute(openCommand, target);
    if (!opened) return;
  }
  assertCurrent();
  if (!active()) throw Error('The selected data source did not connect. Select it again.');
  return execute(queryCommand, target);
}

module.exports = { isConsoleSource, openSelectedExplorerDefaultConsole };
