'use strict';

// Move of a data source in Database Explorer, as DataGrip 2026.3 does it (_local/qa-0351/observed.md, "Move of a data source";
// docs/desktop-03530-move-data-source.md). It keeps, for this project, the order of the data sources at each level and the folder
// each one stands in. Folders come before data sources. A data source moved to a level goes to its end. Up and Down count only the
// data sources of the same level. A folder that a move empties, or that New > Folder makes, stays, also after the window was reopened.

const STORAGE_KEY = 'rocketbrain.db.dataSourcePlaces.v1';
const MAX_SOURCES = 2000;
const MAX_DEPTH = 16;

const sourceKey = id => typeof id === 'string' && id ? id.toLowerCase() : undefined;

// The folder a typed name means: '/' nests, spaces around a part and empty parts go. '' is the top level.
function folderPath(value) {
  if (typeof value !== 'string') return undefined;
  const parts = value.split('/').map(part => part.trim()).filter(Boolean);
  if (parts.length > MAX_DEPTH || parts.some(part => part.length > 200)) return undefined;
  return parts.join('/');
}

function createDataSourcePlaces(state) {
  const listeners = new Set();
  // As last shown: the data sources of each level, and the level of each data source.
  let levels = new Map(), placeOf = new Map(), sorted = false;
  const read = () => {
    const saved = state.get(STORAGE_KEY, {}) || {};
    const order = Array.isArray(saved.order) ? saved.order.filter(item => typeof item === 'string') : [];
    const folders = saved.folders && typeof saved.folders === 'object' && !Array.isArray(saved.folders) ? saved.folders : {};
    const empty = Array.isArray(saved.empty) ? [...new Set(saved.empty.map(folderPath).filter(Boolean))] : [];
    return { order, folders, empty };
  };
  const save = next => {
    if (next.order.length > MAX_SOURCES || Object.keys(next.folders).length > MAX_SOURCES || next.empty.length > MAX_SOURCES) throw Error('Too many data source places are saved.');
    return state.update(STORAGE_KEY, next);
  };
  const write = async next => {
    await save(next);
    for (const listener of listeners) listener();
  };
  // Every saved data source in the order shown, those of other levels kept where they were.
  const flatOrder = saved => {
    const shown = [...levels.values()].flat(), known = new Set(shown);
    return [...shown, ...saved.order.filter(id => !known.has(id))];
  };
  const level = id => { const key = sourceKey(id); return key && placeOf.has(key) ? placeOf.get(key) : undefined; };
  const moveTo = async (id, path) => {
    const key = sourceKey(id), from = level(id);
    if (!key) throw Error('Choose a data source to move.');
    const saved = read();
    const empty = from && from !== path ? [...new Set([...saved.empty, from])] : saved.empty;
    const order = flatOrder(saved).filter(item => item !== key);
    await write({ order: [...order, key], folders: { ...saved.folders, [key]: path }, empty });
  };
  return {
    /**
     * The rows of the top level: folders, then data sources. `idOf(row)` names a data source row; rows without one stay last.
     * `folderOf(row)` is a folder the row brought with it (a group of an older MySQL profile). `folderRow(path, name, children)` makes a folder row.
     */
    arrange(rows, { idOf, folderOf = () => undefined, folderRow, keepOrder = false }) {
      const saved = read(), rank = new Map(saved.order.map((id, at) => [id, at]));
      const root = { path: '', folders: new Map(), sources: [] }, nodes = new Map([['', root]]);
      const node = path => {
        if (nodes.has(path)) return nodes.get(path);
        const at = path.lastIndexOf('/'), parent = node(at < 0 ? '' : path.slice(0, at)), made = { path, name: path.slice(at + 1), folders: new Map(), sources: [] };
        parent.folders.set(made.name, made); nodes.set(path, made);
        return made;
      };
      const others = [];
      rows.forEach((row, at) => {
        const key = sourceKey(idOf(row));
        if (!key) { others.push(row); return; }
        const own = typeof saved.folders[key] === 'string' ? folderPath(saved.folders[key]) : undefined;
        const path = own ?? folderPath(folderOf(row)) ?? '';
        node(path).sources.push({ row, key, at });
      });
      for (const path of saved.empty) node(path);
      levels = new Map(); placeOf = new Map(); sorted = keepOrder;
      const rowsOf = (folder, parent) => {
        const sources = keepOrder ? folder.sources : [...folder.sources].sort((a, b) => (rank.get(a.key) ?? MAX_SOURCES + a.at) - (rank.get(b.key) ?? MAX_SOURCES + b.at));
        levels.set(folder.path, sources.map(source => source.key));
        for (const source of sources) { placeOf.set(source.key, folder.path); source.row.parent = parent; }
        const folders = [...folder.folders.values()].sort((a, b) => a.name.localeCompare(b.name)).map(inner => {
          let inside = [];
          const row = folderRow(inner.path, inner.name, () => inside);
          row.parent = parent; inside = rowsOf(inner, row);
          return row;
        });
        return [...folders, ...sources.map(source => source.row)];
      };
      return [...rowsOf(root, undefined), ...others];
    },
    /** The data sources as last shown, for a list without folders: first those of the top level, then folder by folder. */
    listed: () => [...levels].flatMap(([folder, ids]) => ids.map(id => ({ id, folder }))),
    /** What Move offers for a data source as last shown. */
    moves(id) {
      const path = level(id);
      if (path === undefined) return { up: false, down: false, inFolder: false };
      const ids = levels.get(path) ?? [], at = ids.indexOf(sourceKey(id));
      return { up: !sorted && at > 0, down: !sorted && at >= 0 && at < ids.length - 1, inFolder: path !== '' };
    },
    /** The folders shown, with their paths. */
    folders() {
      const paths = new Set([...placeOf.values(), ...read().empty].filter(Boolean));
      for (const path of [...paths]) for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) paths.add(path.slice(0, at));
      return [...paths].sort((a, b) => a.localeCompare(b));
    },
    folderOf: level,
    async move(id, step) {
      const key = sourceKey(id), path = level(id);
      if (path === undefined || sorted) throw Error('Choose a data source to move.');
      const ids = [...levels.get(path)], at = ids.indexOf(key), to = at + step;
      if (at < 0 || to < 0 || to >= ids.length) return;
      [ids[at], ids[to]] = [ids[to], ids[at]];
      levels.set(path, ids);
      await write({ ...read(), order: flatOrder(read()) });
    },
    async toFolder(id, name) {
      const path = folderPath(name);
      if (!path) throw Error('Enter a folder name.');
      if (level(id) === path) return;
      await moveTo(id, path);
    },
    /** New > Folder of a folder row: an empty folder inside it. */
    newFolder(parent, name) {
      const path = folderPath(parent ? `${parent}/${name}` : name);
      if (!path || !folderPath(name)) throw Error('Enter a folder name.');
      const saved = read();
      Promise.resolve(save({ ...saved, empty: [...new Set([...saved.empty, path])] })).catch(() => { /* The folder stands in this window. */ });
      for (const listener of listeners) listener();
      return path;
    },
    /** Rename… of a folder row: the folder and every folder and data source inside it take the new name. Gives the new path. */
    async renameFolder(from, name) {
      const at = from.lastIndexOf('/'), named = folderPath(name);
      if (!named) throw Error('Enter a folder name.');
      const to = at < 0 ? named : `${from.slice(0, at)}/${named}`, moved = path => path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
      if (to === from) return to;
      const saved = read(), folders = { ...saved.folders };
      for (const [key, path] of placeOf) if (moved(path) !== path) { folders[key] = moved(path); placeOf.set(key, moved(path)); }
      await write({ order: saved.order, folders, empty: [...new Set(saved.empty.map(moved))] });
      return to;
    },
    async toTopLevel(id) {
      if (!level(id)) return;
      await moveTo(id, '');
    },
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
  };
}

module.exports = { STORAGE_KEY, folderPath, createDataSourcePlaces };
