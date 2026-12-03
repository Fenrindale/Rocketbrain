'use strict';

const path = require('node:path');

const sameFile = (left, right) => process.platform === 'win32'
  ? path.normalize(left || '').toLowerCase() === path.normalize(right || '').toLowerCase()
  : path.normalize(left || '') === path.normalize(right || '');

function quoteIdentifier(name) {
  if (typeof name !== 'string' || !name || Buffer.byteLength(name, 'utf8') > 1024 || name.includes('\0')) {
    throw Error('Choose a current SQLite table or view.');
  }
  return '"' + name.replaceAll('"', '""') + '"';
}

async function sqliteObjectTableRequest({ adapter, sqlite, target }) {
  const row = adapter?.list().find(item => item.id === target?.profileId && item.revision === target?.revision);
  const snapshot = sqlite?.source();
  if (!row || !snapshot || !sameFile(sqlite.file(), row.profile.file) ||
      !Number.isSafeInteger(target.objectIndex) || target.objectIndex < 0 ||
      target.snapshotSha256 !== snapshot.snapshotSha256) {
    throw Error('The SQLite data source changed. Reopen Database Explorer.');
  }
  const catalog = await sqlite.catalog();
  const object = catalog.objects?.[target.objectIndex];
  if (!object || !['table', 'view'].includes(object.kind) ||
      target.object?.name !== object.name || target.object.kind !== object.kind) {
    throw Error('The SQLite object changed. Refresh Database Explorer.');
  }
  const sql = `SELECT * FROM main.${quoteIdentifier(object.name)} LIMIT 501`;
  const key = JSON.stringify(['sqlite', row.id, row.revision, snapshot.snapshotSha256, object.kind, object.name]);
  const assertCurrent = () => {
    const current = adapter.list().find(item => item.id === row.id && item.revision === row.revision);
    const active = sqlite.source();
    if (!current || !active || active.snapshotSha256 !== snapshot.snapshotSha256 ||
        !sameFile(current.profile.file, row.profile.file) || !sameFile(sqlite.file(), row.profile.file)) {
      throw Error('The SQLite snapshot changed. Reopen the table.');
    }
  };
  return {
    key, table: object.name, sql, source: row.profile.name,
    async load() {
      assertCurrent();
      const latest = (await sqlite.catalog()).objects?.[target.objectIndex];
      assertCurrent();
      if (!latest || latest.name !== object.name || latest.kind !== object.kind) {
        throw Error('The SQLite object changed. Refresh Database Explorer.');
      }
      const result = await sqlite.readTable(sql, { maxRows: 500 });
      assertCurrent();
      return { ...result, affectedRows: 0 };
    }
  };
}

module.exports = { sqliteObjectTableRequest, quoteIdentifier };
