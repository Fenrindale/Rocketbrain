'use strict';

const crypto = require('node:crypto');

// Configurations made by running a program from its source. The last five stay with the project.
const STORAGE_KEY = 'rocketbrain.java.temporaryRunConfigurations.v1';
const MAX_TEMPORARY = 5;
const clone = value => structuredClone(value);
// One of HTTP requests keeps its file and request in its values; the others are programs.
const requests = value => value?.type === 'http' && typeof value.name === 'string' && Boolean(value.name && value.values?.file);
const usable = value => requests(value) || Boolean(value) && ['projectUri', 'mainClass', 'projectName', 'name']
  .every(key => typeof value[key] === 'string') && Boolean(value.projectUri && value.mainClass && value.name);

function createTemporaryRunConfigurations(workspaceState = null) {
  const saved = workspaceState?.get?.(STORAGE_KEY);
  const rows = (Array.isArray(saved) ? saved : []).filter(row => usable(row) && typeof row.id === 'string').slice(0, MAX_TEMPORARY)
    .map(row => requests(row) ? { id: row.id, type: 'http', name: row.name, values: row.values } : (({ id, name, projectUri, mainClass, projectName, values }) => ({ id, name, projectUri, mainClass, projectName, ...(values && typeof values === 'object' && { values }) }))(row));
  const listeners = new Set();
  const changed = () => {
    void Promise.resolve(workspaceState?.update?.(STORAGE_KEY, clone(rows))).catch(() => {});
    for (const listener of [...listeners]) listener();
  };
  return {
    list() { return clone(rows); },
    get(id) { const row = rows.find(item => item.id === id); return row && clone(row); },
    record(value) {
      if (!usable(value)) throw Error('A confirmed Java main target is required.');
      if (requests(value)) {
        const same = item => item.type === 'http' && ['file', 'runType', 'request'].every(key => item.values[key] === value.values[key]), at = rows.findIndex(same), [old] = at >= 0 ? rows.splice(at, 1) : [];
        // Run again from its file, it takes the environment that is chosen there now.
        rows.unshift(clone({ id: old?.id ?? 'temporary:' + crypto.randomUUID(), type: 'http', name: old?.name ?? value.name, values: { ...old?.values, ...value.values } }));
        rows.splice(MAX_TEMPORARY); changed(); return clone(rows[0]);
      }
      const previous = rows.findIndex(item => item.type !== 'http' && item.projectUri === value.projectUri &&
        item.mainClass === value.mainClass && item.projectName === value.projectName);
      // Started again from its source, it keeps what was changed in the dialog.
      const [old] = previous >= 0 ? rows.splice(previous, 1) : [], id = old?.id ?? 'temporary:' + crypto.randomUUID();
      rows.unshift({ id, name: old?.values ? old.name : value.name, projectUri: value.projectUri,
        mainClass: value.mainClass, projectName: value.projectName, ...(old?.values && { values: old.values }) });
      rows.splice(MAX_TEMPORARY);
      const recorded = clone(rows[0]);
      changed();
      return recorded;
    },
    change(id, { name, projectUri, mainClass, projectName, values }) {
      const row = rows.find(item => item.id === id);
      if (!row) return false;
      if (row.type === 'http') Object.assign(row, { name, values: clone(values) }); else Object.assign(row, { name, projectUri, mainClass, projectName: projectName || '', values: clone(values) });
      changed();
      return true;
    },
    remove(id) { const index = rows.findIndex(item => item.id === id); if (index < 0) return false; rows.splice(index, 1); changed(); return true; },
    clear() { if (rows.length) { rows.length = 0; changed(); } },
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }
  };
}

module.exports = { MAX_TEMPORARY, STORAGE_KEY, createTemporaryRunConfigurations };
