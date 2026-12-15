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

async function sqliteObjectTableRequest({ adapter, sqlite, target, editCell }) {
  const row = adapter?.list().find(item => item.id === target?.profileId && item.revision === target?.revision);
  let snapshot = sqlite?.source();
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
  let lastResult;
  const editableColumns = async columns => {
    if (object.kind !== 'table' || typeof editCell !== 'function' || !sqlite.describe) return [];
    try {
      const metadata = await sqlite.describe(object.name);
      assertCurrent();
      const keys = metadata.columns.filter(item => item.primaryKeyOrder);
      if (metadata.kind !== 'table' || metadata.withoutRowid || metadata.columns.length > 32 ||
          metadata.columns.some(item => item.hidden || item.generated) || keys.length !== 1 ||
          keys[0].type.toUpperCase() !== 'INTEGER' || !columns.includes(keys[0].name)) return [];
      const outgoing = new Set(metadata.foreignKeys.map(item => item.from));
      return columns.flatMap((name, index) => {
        const column = metadata.columns.find(item => item.name === name);
        const type = column?.type?.toUpperCase();
        return column && !column.primaryKeyOrder && !outgoing.has(name) &&
          (['INTEGER', 'REAL', 'TEXT', 'BLOB'].includes(type) || type === 'ANY' && metadata.strict)
          ? [index] : [];
      });
    } catch { return []; }
  };
  const assertCurrent = () => {
    const current = adapter.list().find(item => item.id === row.id && item.revision === row.revision);
    const active = sqlite.source();
    if (!current || !active || active.snapshotSha256 !== snapshot.snapshotSha256 ||
        !sameFile(current.profile.file, row.profile.file) || !sameFile(sqlite.file(), row.profile.file)) {
      throw Error('The SQLite snapshot changed. Reopen the table.');
    }
  };
  return {
    key, table: object.name, schema: 'main', kind: object.kind, sql, source: row.profile.name,
    async load() {
      assertCurrent();
      const latest = (await sqlite.catalog()).objects?.[target.objectIndex];
      assertCurrent();
      if (!latest || latest.name !== object.name || latest.kind !== object.kind) {
        throw Error('The SQLite object changed. Refresh Database Explorer.');
      }
      const result = await sqlite.readTable(sql, { maxRows: 500 });
      assertCurrent();
      lastResult = { ...result, affectedRows: 0,
        ...(typeof editCell === 'function' && object.kind === 'table' &&
          { externalEditableColumns: await editableColumns(result.columns) }) };
      return lastResult;
    },
    ...(object.kind === 'table' && typeof editCell === 'function' && { async editCell({ rowNumber, column, expectedValue,
      isActive = () => true }) {
      const assertEditCurrent = () => {
        assertCurrent();
        if (!isActive()) throw Error('The SQLite table tab changed. Reopen the table and select the cell again.');
      };
      assertEditCurrent();
      if (!lastResult || !Number.isSafeInteger(rowNumber) || rowNumber < 1 ||
          !Number.isSafeInteger(column) || column < 0 || column >= lastResult.columns.length ||
          !lastResult.externalEditableColumns?.includes(column) ||
          !lastResult.rows[rowNumber - 1] || lastResult.rows[rowNumber - 1][column] !== expectedValue) {
        throw Error('The selected SQLite cell changed. Reload the table and select it again.');
      }
      const metadata = await sqlite.describe(object.name);
      assertEditCurrent();
      const keys = metadata.columns.filter(item => item.primaryKeyOrder);
      if (metadata.kind !== 'table' || metadata.withoutRowid || keys.length !== 1 ||
          keys[0].type.toUpperCase() !== 'INTEGER' || metadata.columns.length > 32) {
        throw Error('Cell editing requires a table with one INTEGER primary key and at most 32 columns.');
      }
      const keyIndex = lastResult.columns.indexOf(keys[0].name);
      const columnName = lastResult.columns[column];
      const cellKey = lastResult.rows[rowNumber - 1][keyIndex];
      if (keyIndex < 0 || !metadata.columns.some(item => item.name === columnName && !item.primaryKeyOrder) ||
          typeof cellKey !== 'string' || !/^-?(?:0|[1-9]\d*)$/u.test(cellKey)) {
        throw Error('The selected SQLite row or column has no supported edit identity.');
      }
      const result = await editCell({ table: object.name, key: cellKey, column: columnName,
        isCurrent: assertEditCurrent });
      if (result?.state !== 'applied') return result;
      try {
        snapshot = await sqlite.refresh();
        assertCurrent();
        lastResult = undefined;
      } catch (error) {
        throw Error('The SQLite cell was committed, but the table could not refresh. Reopen the data source and inspect the row: ' +
          (error.message || String(error)));
      }
      return result;
    } })
  };
}

module.exports = { sqliteObjectTableRequest, quoteIdentifier };
