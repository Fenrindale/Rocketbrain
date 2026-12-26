'use strict';

// Which rows of Database Explorer are open, and which one is chosen, kept for the workspace: DataGrip opens them again after a restart, down to the
// folders of a table, and the editor forgets them. Opening a row only draws what was read before, so nothing connects by it.

const KEY = 'rocketbrain.db.openRows.v1';
// The ids of the rows that were opened last. A row that is gone keeps its id here until newer ones take the place.
const MAX_ROWS = 1000;

/**
 * state: workspaceState. A row is named by its id. `isOpenAtFirst`: the tree draws such a row open by itself, so what is kept of it is that the user closed it.
 * isOpen(id, isOpenAtFirst), setOpen(id, open, isOpenAtFirst, above): `above` are the ids of the rows it stands below, which are kept as long as it is; chosen(), choose(address): an address of db/live-row.js, or undefined.
 */
function createOpenRows(state) {
  const ids = value => Array.isArray(value) ? value.filter(id => typeof id === 'string' && id) : [];
  const saved = state.get(KEY) ?? {}, open = new Set(ids(saved.open)), closed = new Set(ids(saved.closed));
  let chosen = saved.chosen && typeof saved.chosen === 'object' ? saved.chosen : undefined;
  const last = list => [...list].slice(-MAX_ROWS);
  const save = () => { Promise.resolve(state.update(KEY, { open: last(open), closed: last(closed), ...chosen && { chosen } })).catch(() => { /* The rows are open in this window all the same. */ }); };
  return {
    isOpen: (id, isOpenAtFirst = false) => isOpenAtFirst ? !closed.has(id) : open.has(id),
    setOpen(id, isOpen, isOpenAtFirst = false, above = []) {
      const list = isOpenAtFirst ? closed : open, isIn = isOpenAtFirst ? !isOpen : isOpen; if (list.has(id) === isIn) return;
      if (isIn) list.add(id); else list.delete(id);
      // Those that were opened last are kept, and nothing is seen of a row whose own rows above are forgotten.
      if (isIn && list === open && open.size > MAX_ROWS) for (const other of [...above, id]) if (open.delete(other)) open.add(other);
      save();
    },
    chosen: () => chosen,
    choose(address) { if (JSON.stringify(address) === JSON.stringify(chosen)) return; chosen = address; save(); }
  };
}

module.exports = { createOpenRows, KEY, MAX_ROWS };
