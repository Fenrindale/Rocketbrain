'use strict';

// What a project remembers about its run configurations: the chosen one, the ones that ran last, the pinned ones and
// whether the list of all configurations is open. Null as the choice means the file in the editor.
const STORAGE_KEY = 'rocketbrain.java.runWidget.v1';
// The Database mode chooses among its own configurations.
const DATABASE_KEY = 'rocketbrain.db.runWidget.v1';
const MAX_REMEMBERED = 40;

const ids = value => Array.isArray(value)
  ? [...new Set(value.filter(id => typeof id === 'string' && id))].slice(0, MAX_REMEMBERED) : [];

function createRunSelection(workspaceState = null, { getMode = () => 'intellij' } = {}) {
  const listeners = new Set(), kept = {}, key = () => getMode() === 'intellij' ? STORAGE_KEY : DATABASE_KEY;
  const get = () => {
    const saved = workspaceState?.get?.(key()) ?? kept[key()] ?? {};
    return { selected: typeof saved.selected === 'string' ? saved.selected : null, recent: ids(saved.recent),
      pinned: ids(saved.pinned), expanded: saved.expanded === true };
  };
  const change = async edit => {
    const next = { ...get(), ...edit(get()) };
    if (JSON.stringify(next) === JSON.stringify(get())) return;
    kept[key()] = next;
    await workspaceState?.update?.(key(), next);
    for (const listener of [...listeners]) listener();
  };
  return {
    get,
    known: () => (workspaceState?.get?.(key()) ?? kept[key()]) !== undefined,
    select: id => change(() => ({ selected: typeof id === 'string' ? id : null })),
    // A configuration that runs is the chosen one afterwards and stands first among the recent ones.
    used: id => change(now => ({ selected: id, recent: ids([id, ...now.recent]) })),
    pin: (id, on) => change(now => ({ pinned: on ? ids([...now.pinned, id]) : now.pinned.filter(item => item !== id) })),
    expand: on => change(() => ({ expanded: on === true })),
    // A temporary configuration that is saved keeps its place.
    replace: (old, id) => change(now => ({ selected: now.selected === old ? id : now.selected,
      recent: now.recent.map(item => item === old ? id : item), pinned: now.pinned.map(item => item === old ? id : item) })),
    drop: id => change(now => ({ selected: now.selected === id ? null : now.selected,
      recent: now.recent.filter(item => item !== id), pinned: now.pinned.filter(item => item !== id) })),
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }
  };
}

module.exports = { DATABASE_KEY, STORAGE_KEY, createRunSelection };
