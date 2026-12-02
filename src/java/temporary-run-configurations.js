'use strict';

const crypto = require('node:crypto');

const MAX_TEMPORARY = 5;
const clone = value => structuredClone(value);

function createTemporaryRunConfigurations() {
  const rows = [];
  return {
    list() { return clone(rows); },
    get(id) { const row = rows.find(item => item.id === id); return row && clone(row); },
    record(value) {
      if (!value || typeof value.projectUri !== 'string' || typeof value.mainClass !== 'string' ||
        typeof value.projectName !== 'string' || typeof value.name !== 'string' ||
        !value.projectUri || !value.mainClass || !value.name) throw Error('A confirmed Java main target is required.');
      const previous = rows.findIndex(item => item.projectUri === value.projectUri &&
        item.mainClass === value.mainClass && item.projectName === value.projectName);
      const id = previous >= 0 ? rows.splice(previous, 1)[0].id : 'temporary:' + crypto.randomUUID();
      rows.unshift({ id, name: value.name, projectUri: value.projectUri,
        mainClass: value.mainClass, projectName: value.projectName });
      rows.splice(MAX_TEMPORARY);
      return clone(rows[0]);
    },
    remove(id) { const index = rows.findIndex(item => item.id === id); if (index < 0) return false; rows.splice(index, 1); return true; },
    clear() { rows.length = 0; }
  };
}

module.exports = { MAX_TEMPORARY, createTemporaryRunConfigurations };
