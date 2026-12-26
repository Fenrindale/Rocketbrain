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

// Set Color of a row below a data source: a schema, a table and the rows inside them (DataGrip 2026.3; docs/desktop-04230-row-colors.md).
// A row without a colour of its own (Auto) shows the one of the nearest row above it that has one, up to its data source. Each colour
// is kept with the rows above its row, so that Apply to Children of one of them can take the colours below it away.
const ROW_STORAGE_KEY = 'rocketbrain.db.rowColors.v1';
const MAX_ROWS = 2000, MAX_ABOVE = 64;
// Several of these over the same workspace say the same, so a change through one of them is told by all.
const listenersOf = new WeakMap();

function createRowColors(state) {
  const listeners = listenersOf.get(state) ?? new Set(); listenersOf.set(state, listeners);
  const read = () => {
    const saved = state.get(ROW_STORAGE_KEY, {});
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  };
  const entry = value => value && typeof value === 'object' && colorValue(value.color) ? value : undefined;
  const aboveOf = value => Array.isArray(value?.above) ? value.above : [];
  const changed = async next => { await state.update(ROW_STORAGE_KEY, next); for (const listener of listeners) listener(); };
  return {
    // The colour a row has of its own, or undefined for Auto.
    get(id) { return typeof id === 'string' && id ? entry(read()[id])?.color : undefined; },
    // 'auto' takes the row's own colour away. `above` are the ids of the rows above it, its data source among them.
    async set(id, color, above) {
      if (typeof id !== 'string' || !id) throw Error('Choose a row to color.');
      const saved = read();
      if (color === 'auto') { if (saved[id] === undefined) return; const { [id]: _, ...rest } = saved; return changed(rest); }
      const value = colorValue(color);
      if (!value) throw Error('Choose one of the data source colors.');
      const rows = Array.isArray(above) ? above.filter(item => typeof item === 'string' && item).slice(0, MAX_ABOVE) : [];
      const next = { ...saved, [id]: { color: value, above: rows } };
      if (Object.keys(next).length > MAX_ROWS) throw Error('Too many row colors are saved.');
      return changed(next);
    },
    // Apply to Children: the rows below this one go back to Auto.
    async clearBelow(id) {
      const saved = read(), kept = Object.fromEntries(Object.entries(saved).filter(([, value]) => !entry(value) || !aboveOf(value).includes(id)));
      if (Object.keys(kept).length !== Object.keys(saved).length) await changed(kept);
    },
    // The ids of the rows with a colour of their own and of the rows above them. A tree whose rows got other ids looks here which of them to move.
    ids() { return new Set(Object.entries(read()).flatMap(([id, value]) => entry(value) ? [id, ...aboveOf(value)] : [])); },
    // A row got another id: its colour goes with it, and so does what is kept of the rows below it. A colour the new id has already stays.
    async move(from, to) {
      if (![from, to].every(id => typeof id === 'string' && id) || from === to) return;
      const saved = read(), next = {}; let isChanged = false;
      for (const [id, value] of Object.entries(saved)) {
        const own = id === from, isBelow = aboveOf(value).includes(from);
        if (!own && !isBelow) { next[id] = value; continue; }
        isChanged = true;
        const moved = isBelow ? { ...value, above: value.above.map(above => above === from ? to : above) } : value;
        if (!own) next[id] = moved; else if (!entry(saved[to])) next[to] = moved;
      }
      if (isChanged) await changed(next);
    },
    // The rows with a colour of their own, by the handle Code OSS gives a row with an id.
    shown() {
      const out = {};
      for (const [id, value] of Object.entries(read())) { const color = entry(value)?.color; if (color) out[`1/${id}`] = color; }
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

module.exports = { COLORS, STORAGE_KEY, ROW_STORAGE_KEY, colorValue, createDataSourceColors, createRowColors, rowHandles };
