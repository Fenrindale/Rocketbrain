'use strict';

const crypto = require('node:crypto');

// Configurations made by running a program from its source. The last ones stay with the project, as many as Advanced Settings say.
const STORAGE_KEY = 'rocketbrain.java.temporaryRunConfigurations.v1';
const MAX_TEMPORARY = 5;
const clone = value => structuredClone(value);
// One of HTTP requests keeps its file and request in its values, one of a SQL file (Database Script) its file; the others are programs.
const KEPT = { http: values => Boolean(values?.file), 'database-script': values => Array.isArray(values?.files) && typeof values.files[0] === 'string' && Boolean(values.files[0]) };
const requests = value => Object.hasOwn(KEPT, value?.type ?? '') && typeof value.name === 'string' && Boolean(value.name) && KEPT[value.type](value.values);
// The same request of the same file, or the same SQL file, is one configuration.
const sameRun = (item, value) => item.type === value.type && (value.type === 'http' ? ['file', 'runType', 'request'].every(key => item.values[key] === value.values[key])
  : item.values.files?.[0] === value.values.files[0]);
const usable = value => requests(value) || Boolean(value) && ['projectUri', 'mainClass', 'projectName', 'name']
  .every(key => typeof value[key] === 'string') && Boolean(value.projectUri && value.mainClass && value.name);

function createTemporaryRunConfigurations(workspaceState = null, { limit = () => MAX_TEMPORARY } = {}) {
  const most = () => { const value = limit(); return Number.isInteger(value) && value > 0 ? value : MAX_TEMPORARY; };
  const saved = workspaceState?.get?.(STORAGE_KEY);
  const rows = (Array.isArray(saved) ? saved : []).filter(row => usable(row) && typeof row.id === 'string').slice(0, most())
    .map(row => requests(row) ? { id: row.id, type: row.type, name: row.name, values: row.values } : (({ id, name, projectUri, mainClass, projectName, values }) => ({ id, name, projectUri, mainClass, projectName, ...(values && typeof values === 'object' && { values }) }))(row));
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
        const at = rows.findIndex(item => sameRun(item, value)), [old] = at >= 0 ? rows.splice(at, 1) : [];
        // Run again from its file, a request takes the environment that is chosen there now; a SQL file keeps what was changed in the dialog.
        const values = value.type === 'http' ? { ...old?.values, ...value.values } : old?.values ?? value.values;
        rows.unshift(clone({ id: old?.id ?? 'temporary:' + crypto.randomUUID(), type: value.type, name: old?.name ?? value.name, values }));
        rows.splice(most()); changed(); return clone(rows[0]);
      }
      const previous = rows.findIndex(item => !Object.hasOwn(KEPT, item.type ?? '') && item.projectUri === value.projectUri &&
        item.mainClass === value.mainClass && item.projectName === value.projectName);
      // Started again from its source, it keeps what was changed in the dialog.
      const [old] = previous >= 0 ? rows.splice(previous, 1) : [], id = old?.id ?? 'temporary:' + crypto.randomUUID();
      rows.unshift({ id, name: old?.values ? old.name : value.name, projectUri: value.projectUri,
        mainClass: value.mainClass, projectName: value.projectName, ...(old?.values && { values: old.values }) });
      rows.splice(most());
      const recorded = clone(rows[0]);
      changed();
      return recorded;
    },
    change(id, { name, projectUri, mainClass, projectName, values }) {
      const row = rows.find(item => item.id === id);
      if (!row) return false;
      if (Object.hasOwn(KEPT, row.type ?? '')) Object.assign(row, { name, values: clone(values) }); else Object.assign(row, { name, projectUri, mainClass, projectName: projectName || '', values: clone(values) });
      changed();
      return true;
    },
    remove(id) { const index = rows.findIndex(item => item.id === id); if (index < 0) return false; rows.splice(index, 1); changed(); return true; },
    clear() { if (rows.length) { rows.length = 0; changed(); } },
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }
  };
}

module.exports = { MAX_TEMPORARY, STORAGE_KEY, createTemporaryRunConfigurations };
