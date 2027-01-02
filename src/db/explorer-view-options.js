'use strict';

// The View Options of Database Explorer. They belong to the project, not to one data source.

const KEY = 'rocketbrain.databaseExplorer.viewOptions.v1';
const defaults = Object.freeze({
  databasesAndSchemas: false, serverObjects: true, groupSchemaObjects: true, objectElements: true, objectsByPrefix: false,
  separateRoutines: false, elementsUnderSchema: false, naturalOrder: true, sortSources: false,
  allNamespaces: false, showEmptyGroups: false, generatedObjects: true, virtualObjects: true, queryFiles: true,
  commentsInsteadOfDetails: false, schemaRefreshTime: false, levelIcons: false, boldSources: false, hiddenKinds: Object.freeze([])
});
/** The kinds of the Filter row in its order. */
const KINDS = Object.freeze([['check', 'Check'], ['collation', 'Collation'], ['column', 'Column'], ['constant', 'Constant'], ['foreign key', 'Foreign Key'], ['index', 'Index'], ['key', 'Key'], ['materialized view', 'Materialized View'],
  ['module', 'Module'], ['package', 'Package'], ['routine', 'Routine'], ['rule', 'Rule'], ['sequence', 'Sequence'], ['synonym', 'Synonym'], ['table', 'Table'], ['trigger', 'Trigger'], ['type', 'Type'], ['view', 'View'], ['virtual table', 'Virtual Table']]);
const known = new Set(KINDS.map(([kind]) => kind));

function createExplorerViewOptions({ state, changed = () => {} }) {
  const read = () => {
    const stored = state.get(KEY), found = { ...defaults };
    for (const [id, value] of Object.entries(defaults)) if (typeof value === 'boolean' && typeof stored?.[id] === 'boolean') found[id] = stored[id];
    found.hiddenKinds = Array.isArray(stored?.hiddenKinds) ? KINDS.map(([kind]) => kind).filter(kind => stored.hiddenKinds.includes(kind)) : [];
    return found;
  };
  let pending = Promise.resolve();
  function set(id, value) {
    const right = id === 'hiddenKinds' ? Array.isArray(value) && value.every(kind => known.has(kind)) : typeof defaults[id] === 'boolean' && typeof value === 'boolean';
    if (!right) return Promise.reject(Error('This is no option of Database Explorer.'));
    const work = pending.then(async () => { await state.update(KEY, { ...read(), [id]: value }); changed(id); });
    pending = work.catch(() => {});
    return work;
  }
  return { read, set, kinds: KINDS };
}

module.exports = { createExplorerViewOptions, defaults, KINDS, KEY };
