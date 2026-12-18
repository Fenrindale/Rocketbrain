'use strict';

// Set Color of a data source, as DataGrip 2026.3 offers it in the Database Explorer menu (_local/qa-0351/observed.md;
// docs/desktop-03510-data-source-colors.md). The colour of each data source is kept for this project only, as the original keeps
// it unless "Share through VCS" is chosen. A MySQL-type profile saved with a colour in an older Rocketbrain keeps it until a colour
// is set here.

const COLORS = Object.freeze(['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'purple', 'gray']);
const STORAGE_KEY = 'rocketbrain.db.dataSourceColors.v1';
const MAX_SOURCES = 2000;

// 'none', a named colour or 'hue:<0..360>' (Custom); anything else is not a colour.
function colorValue(value) {
  if (value === 'none' || COLORS.includes(value)) return value;
  const hue = typeof value === 'string' && /^hue:(\d{1,3})$/u.exec(value);
  return hue && Number(hue[1]) <= 360 ? `hue:${Number(hue[1])}` : undefined;
}

const sourceKey = id => typeof id === 'string' && id ? id.toLowerCase() : undefined;

function createDataSourceColors(state) {
  const listeners = new Set();
  const read = () => {
    const saved = state.get(STORAGE_KEY, {});
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  };
  return {
    // The colour shown for a data source: the one set here, else an older profile colour, else none.
    get(id, legacy) {
      const key = sourceKey(id), own = key && colorValue(read()[key]);
      return own ?? (COLORS.includes(legacy) ? legacy : 'none');
    },
    async set(id, color) {
      const key = sourceKey(id), value = colorValue(color);
      if (!key) throw Error('Choose a data source to color.');
      if (!value) throw Error('Choose one of the data source colors.');
      const next = { ...read(), [key]: value };
      if (Object.keys(next).length > MAX_SOURCES) throw Error('Too many data source colors are saved.');
      await state.update(STORAGE_KEY, next);
      for (const listener of listeners) listener(key);
    },
    // A renamed folder keeps its colour: the colour saved under one key goes to the other.
    async move(from, to) {
      const one = sourceKey(from), other = sourceKey(to), saved = read();
      if (!one || !other || one === other || saved[one] === undefined) return;
      const { [one]: color, ...rest } = saved;
      await state.update(STORAGE_KEY, { ...rest, [other]: color });
      for (const listener of listeners) listener(other);
    },
    // The colours of the given data sources that have one.
    shown(sources) {
      const out = {};
      for (const { id, legacy } of sources) { const key = sourceKey(id), color = key && this.get(key, legacy); if (key && color !== 'none') out[key] = color; }
      return out;
    },
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
  };
}

// The handles Code OSS gives the rows a tree returns (extHostTreeViews.ts of the pinned Code OSS): '1/<id>' for a row with an id,
// else the parent's handle, '/', a counter among rows of the same label, ':' and the label ('/' in it doubled once).
function rowHandles(rows, parentHandle = '0') {
  const handles = new Map(), used = new Set();
  for (const row of rows) {
    if (row?.id) { handles.set(row, `1/${row.id}`); continue; }
    const label = typeof row?.label === 'string' ? row.label : typeof row?.label?.label === 'string' ? row.label.label : '';
    const name = label.includes('/') ? label.replace('/', '//') : label;
    let counter = 0, handle;
    do handle = `${parentHandle}/${counter++}:${name}`; while (used.has(handle));
    used.add(handle); handles.set(row, handle);
  }
  return handles;
}

module.exports = { COLORS, STORAGE_KEY, colorValue, createDataSourceColors, rowHandles };
