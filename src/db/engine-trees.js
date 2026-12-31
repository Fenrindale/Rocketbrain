'use strict';

const { createEngineTree } = require('./engine-tree');
const { catalogNames } = require('./jdbc-schema-names');
const { validateOracleSelect, oracleTableSelect } = require('./oracle-read-query');

const place = profile => profile.host ? `${profile.host}:${profile.port}` : '';
const lines = (...items) => items.filter(Boolean).join('\n');
const simple = (name, label, context) => (vscode, { adapter, options, kept }) => createEngineTree(vscode, { name, context, adapter, options, kept,
  tooltip: profile => lines([label, profile.connectionType].filter(Boolean).join(' '), place(profile), profile.database) });

const createH2ProfileTree = simple('h2', 'H2');
const createHSQLDBProfileTree = simple('hsqldb', 'HSQLDB');
const createDerbyProfileTree = simple('derby', 'Apache Derby');
const createCockroachProfileTree = simple('cockroach', 'CockroachDB');
const createFirebirdProfileTree = simple('firebird', 'Firebird');
const createSqlServerProfileTree = simple('sqlserver', 'Microsoft SQL Server', 'sqlServer');

/** ClickHouse tables also have projections; a server that does not tell them has no such folder. */
const createClickHouseProfileTree = (vscode, { adapter, options, kept }) => createEngineTree(vscode, { name: 'clickhouse', adapter, options, kept, tooltip: profile => lines('ClickHouse', place(profile), profile.database),
  more: async target => ({ projections: (await adapter.listProjections(target).catch(() => [])).map(projection => {
    const projectionTarget = { ...target, projectionName: projection.name };
    return { name: projection.name, type: projection.type, row: { kind: 'clickhouse-projection', contextValue: 'rocketbrain.clickhouseProjection', projectionTarget,
      command: { command: 'rocketbrain.clickhouse.openProjection', title: 'Open Projection Definition', arguments: [projectionTarget] } } };
  }) }) });

const createOracleProfileTree = (vscode, { adapter, options, kept }) => createEngineTree(vscode, { name: 'oracle', adapter, options, kept,
  tooltip: profile => lines(place(profile), profile.connectionType === 'sid' ? 'SID ' + profile.sid : 'Service ' + profile.service),
  opened: row => { const now = adapter.active(row.id); return now?.id === row.id && now.revision === row.revision ? { ...now, connection: now.catalog?.connection, objects: now.catalog?.objects ?? [], ...catalogNames(now.catalog) } : undefined; },
  openable: (object, now) => { try { validateOracleSelect(oracleTableSelect(object), now.objects); return true; } catch { return false; } } });

module.exports = { createH2ProfileTree, createHSQLDBProfileTree, createDerbyProfileTree, createCockroachProfileTree, createFirebirdProfileTree, createSqlServerProfileTree, createClickHouseProfileTree, createOracleProfileTree };
