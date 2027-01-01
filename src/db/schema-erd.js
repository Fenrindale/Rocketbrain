'use strict';

const { createHash } = require('node:crypto');

const maxNodes = 64;
const maxEdges = 256;
const maxColumns = 1400;
const maxPosition = 20000;
const maxLayoutBytes = 64 * 1024;
const maxLogical = 32;
// Sizes on the 1:1 scale. A node is a header with the name, then its columns in rows (see nodeSize).
const card = Object.freeze({ gap: 48, margin: 28, top: 28, header: 30, row: 22, split: 5, minWidth: 110, maxWidth: 420 });
const layoutFormat = 'RocketbrainSchemaDiagramLayout';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function label(value, limit = 128) {
  return typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
}

function tableInventory(catalog) {
  if (!label(catalog?.database) || !Array.isArray(catalog.tables) || !Array.isArray(catalog.views)) {
    throw new Error('Connect to MySQL or MariaDB and refresh its database catalog.');
  }
  return [...catalog.tables, ...catalog.views].filter(table => ['table', 'view'].includes(table.kind) &&
    label(table.name) && !/^__rb_/i.test(table.name)).sort((a, b) => compare(a.name, b.name));
}

function catalogIndex(catalog, inventory = tableInventory(catalog)) {
  const key = catalog.tableNameCaseSensitive === false ? value => value.toLowerCase() : value => value;
  const names = new Map();
  for (const table of inventory) {
    const identity = key(table.name);
    if (names.has(identity)) throw new Error('The catalog has ambiguous names. Refresh before opening the diagram.');
    names.set(identity, table);
  }
  return { names, key, resolve(name) { return label(name) ? names.get(key(name)) : undefined; } };
}

function observedEdges(catalog, inventory, index) {
  if (catalog.coverage?.foreignKeys !== 'loaded') return [];
  const edges = [];
  for (const child of inventory) {
    if (child.kind !== 'table') continue;
    for (const relation of child.foreignKeys || []) {
      const { name, referencedSchema, referencedTable, onDelete, onUpdate } = relation;
      if (![name, referencedSchema, referencedTable].every(value => label(value)) || !Array.isArray(relation.columns)) continue;
      const parent = index.key(referencedSchema) === index.key(catalog.database) ? index.resolve(referencedTable) : undefined;
      const ordered = [...relation.columns].sort((a, b) => a.ordinal - b.ordinal);
      if (!ordered.length || !ordered.every((pair, i) => pair.ordinal === i + 1 &&
        label(pair.name) && label(pair.referencedColumn))) continue;
      const pairs = ordered.map(pair => ({ child: pair.name, parent: pair.referencedColumn }));
      edges.push({ kind: 'physical', id: digest([child.name, name]), name, child: child.name,
        parent: parent?.name || referencedTable, parentSchema: parent ? catalog.database : referencedSchema,
        parentVisible: parent?.kind === 'table', pairs,
        onDelete: label(onDelete, 32) ? onDelete : null, onUpdate: label(onUpdate, 32) ? onUpdate : null });
    }
  }
  return edges;
}

function scopeKey(catalog, profile) {
  if (!profile || !label(profile.id) || !label(profile.host, 1024) || !Number.isInteger(profile.port) ||
      profile.port < 1 || profile.port > 65535 || profile.database !== catalog.database) return null;
  return digest(['profile-v1', profile.id, profile.host, profile.port, catalog.database]);
}

function logicalRelation(catalog, relation) {
  if (!exact(relation, ['id', 'name', 'child', 'parent', 'pairs']) || !label(relation.id) ||
      !label(relation.name, 80) || relation.name.trim() !== relation.name ||
      !Array.isArray(relation.pairs) || relation.pairs.length < 1 || relation.pairs.length > 8) {
    throw new Error('Choose a logical relationship name and 1–8 foreign and referenced columns.');
  }
  const index = catalogIndex(catalog);
  const child = index.resolve(relation.child), parent = index.resolve(relation.parent);
  if (child?.kind !== 'table' || parent?.kind !== 'table') throw new Error('Choose two visible tables in this database.');
  const childColumns = new Set(child.columns.map(column => column.name));
  const parentColumns = new Set(parent.columns.map(column => column.name));
  const pairs = relation.pairs.map(pair => {
    if (!exact(pair, ['child', 'parent']) || !childColumns.delete(pair.child) || !parentColumns.delete(pair.parent)) {
      throw new Error('Choose distinct visible columns for each side of the logical relationship.');
    }
    return { child: pair.child, parent: pair.parent };
  });
  return { id: relation.id, name: relation.name, child: child.name, parent: parent.name, pairs };
}

function sameMapping(a, b) {
  return a.child === b.child && a.parent === b.parent && a.pairs.length === b.pairs.length &&
    a.pairs.every(pair => b.pairs.some(other => pair.child === other.child && pair.parent === other.parent));
}

function logicalEdges(catalog, records) {
  if (!Array.isArray(records) || records.length > maxLogical) throw new Error('The logical relationships list has an unsupported shape.');
  const physical = buildDiagramEdges(catalog);
  const logical = [];
  for (const record of records) {
    let value;
    try { value = logicalRelation(catalog, record); }
    catch { continue; } // A saved relationship may refer to a removed table/column.
    if (logical.some(item => item.id === value.id || sameMapping(item, value)) ||
        physical.some(edge => edge.parentVisible && sameMapping(edge, value))) continue;
    logical.push({ ...value, parentSchema: catalog.database, parentVisible: true, kind: 'logical' });
  }
  return logical;
}

function buildDiagramEdges(catalog) {
  const inventory = tableInventory(catalog);
  return observedEdges(catalog, inventory, catalogIndex(catalog, inventory));
}

function layoutFingerprint(catalog, nodes) {
  return digest([catalog.database, nodes.map(node => [node.name, node.kind])]);
}

function buildDiagram(catalog, { focus, logical = [] } = {}) {
  const inventory = tableInventory(catalog);
  const index = catalogIndex(catalog, inventory);
  const selected = focus === undefined ? undefined : index.resolve(focus);
  if (focus !== undefined && !selected) throw new Error('The diagram focus is no longer visible. Refresh and select it again.');
  const allEdges = [...observedEdges(catalog, inventory, index), ...logical];
  const names = new Set(selected ? [selected.name] : inventory.map(node => node.name));
  if (selected) for (const edge of allEdges) {
    if (edge.parentVisible && edge.child === selected.name) names.add(edge.parent);
    if (edge.parentVisible && edge.parent === selected.name) names.add(edge.child);
  }
  const visible = inventory.filter(node => names.has(node.name));
  const edges = allEdges.filter(edge => names.has(edge.child) || edge.parentVisible && names.has(edge.parent))
    .map(edge => ({ ...edge, childInDiagram: names.has(edge.child), parentInDiagram: edge.parentVisible && names.has(edge.parent) }));
  if (visible.length > maxNodes || edges.length > maxEdges || visible.reduce((sum, node) => sum + (node.columns?.length || 0), 0) > maxColumns) {
    throw Object.assign(new Error('The diagram exceeds 64 entities, 1,400 columns or 256 relationships. Choose a table and its related entities.'), { code: 'ROCKETBRAIN_DIAGRAM_SIZE' });
  }
  const nodes = visible.map(node => ({ name: node.name, kind: node.kind,
    columns: (node.columns || []).filter(col => label(col.name)).map(col => ({
      name: col.name, type: String(col.type || '').slice(0, 256), primaryKey: col.primaryKey === true, nullable: col.nullable === true
    })) }));
  const identity = layoutFingerprint(catalog, nodes);
  return { database: catalog.database, identity, focus: selected?.name || null, nodes, edges,
    visibleObjects: inventory.length, foreignKeysLoaded: catalog.coverage?.foreignKeys === 'loaded',
    accountLimited: true, capturedAt: catalog.loadedAt || null };
}

/**
 * The size of a node on the 1:1 scale, as the diagram editor draws it. DataGrip 2026.3 draws a header with the table name, then
 * the columns that are not in the primary key, a line, and the key columns (observed 2026-12-20). `shown` says which of the two
 * groups the toolbar shows. The widths come from the number of characters, so the layout and the page agree; a longer text is cut.
 * The page gets this function as text, so it uses only `card` and its arguments.
 */
function nodeSize(node, shown = { keys: true, columns: true }) {
  const plain = shown.columns ? node.columns.filter(column => !column.primaryKey) : [];
  const keyed = shown.keys ? node.columns.filter(column => column.primaryKey) : [];
  const chars = (value, size) => Math.ceil([...String(value)].length * size);
  const widest = Math.max(44 + chars(node.name, 8), ...[...plain, ...keyed].map(column => 50 + chars(column.name, 7.2) + chars(column.type, 6.6)));
  const rows = plain.length + keyed.length;
  return { width: Math.max(card.minWidth, Math.min(card.maxWidth, widest)),
    height: card.header + (rows ? 6 + rows * card.row + (plain.length && keyed.length ? card.split : 0) : 0) };
}

/**
 * The points of a foreign key line from the child's box to the parent's on the 1:1 scale, and where its label goes. Between boxes one
 * above the other the line goes down or up, else across; several lines at one side spread out. A line that would cross another box
 * goes round the boxes in its way, below them (or to their right, for boxes one above the other), and failing that above them: in the
 * installed 0.431.0 a line ran under the box between its two tables and its neighbour's label was cut (docs/desktop-04320-cyclic-expand-word-datagrip.md).
 * The page gets this function as text, so it uses only its arguments.
 */
function edgeRoute(from, to, spread, others = [], self = false) {
  if (self) {
    const right = from.x + from.width, top = from.y + 10 + spread.at * 10;
    return { points: [[right, top], [right + 26, top], [right + 26, top + 26], [right, top + 26]], label: [right + 30, top + 13], align: 'left' };
  }
  const shift = (count, at, length) => Math.max(-length / 2 + 10, Math.min(length / 2 - 10, (at - (count - 1) / 2) * 14));
  const hits = ([ax, ay], [bx, by], box) => Math.max(ax, bx) > box.x && Math.min(ax, bx) < box.x + box.width &&
    Math.max(ay, by) > box.y && Math.min(ay, by) < box.y + box.height;
  const inWay = points => others.filter(box => points.slice(1).some((point, at) => hits(points[at], point, box)));
  const stacked = from.y + from.height < to.y || to.y + to.height < from.y;
  const sx = from.x + from.width / 2 + shift(spread.count, spread.at, from.width), ex = to.x + to.width / 2 + shift(spread.inCount, spread.inAt, to.width);
  const sy = from.y + from.height / 2 + shift(spread.count, spread.at, from.height), ey = to.y + to.height / 2 + shift(spread.inCount, spread.inAt, to.height);
  let straight;
  if (stacked) {
    const down = from.y < to.y, top = down ? from.y + from.height : from.y, bottom = down ? to.y : to.y + to.height, middle = Math.round((top + bottom) / 2);
    straight = { points: [[sx, top], [sx, middle], [ex, middle], [ex, bottom]], label: [(sx + ex) / 2, middle - 7], align: 'center' };
  } else {
    const right = from.x < to.x, left = right ? from.x + from.width : from.x, end = right ? to.x : to.x + to.width, middle = Math.round((left + end) / 2);
    straight = { points: [[left, sy], [middle, sy], [middle, ey], [end, ey]], align: Math.abs(sy - ey) < 20 ? 'center' : 'left',
      label: Math.abs(sy - ey) < 20 ? [middle, Math.min(sy, ey) - 7] : [middle + 5, (sy + ey) / 2] };
  }
  const blocking = inWay(straight.points);
  if (!blocking.length) return straight;
  const boxes = [from, to, ...blocking];
  // 12 from the boxes, so that the line stays apart from a line that goes down or up halfway between two rows of boxes.
  const tries = stacked ? [Math.max(...boxes.map(box => box.x + box.width)) + 12, Math.min(...boxes.map(box => box.x)) - 12]
    : [Math.max(...boxes.map(box => box.y + box.height)) + 12, Math.min(...boxes.map(box => box.y)) - 12];
  const round = (channel, first) => stacked
    ? { points: [[first ? from.x + from.width : from.x, sy], [channel, sy], [channel, ey], [first ? to.x + to.width : to.x, ey]],
      label: first ? [channel + 5, (sy + ey) / 2] : [channel - 5, (sy + ey) / 2], align: first ? 'left' : 'right' }
    : { points: [[sx, first ? from.y + from.height : from.y], [sx, channel], [ex, channel], [ex, first ? to.y + to.height : to.y]],
      label: [(sx + ex) / 2, channel - 7], align: 'center' };
  const below = round(tries[0], true);
  if (!inWay(below.points).length) return below;
  const above = round(tries[1], false);
  return inWay(above.points).length ? below : above;
}

// Where the label of a line goes: where edgeRoute put it, unless another line or a box crosses it there. Then it goes to the
// first place along its own line that nothing crosses, above or below a level part, or beside an upright part. width is the
// width of the label's text, lines the points of the other lines, boxes the nodes.
function labelPlace(path, width, lines = [], boxes = []) {
  const area = ([x, y], align) => ({ x: align === 'center' ? x - width / 2 : align === 'right' ? x - width : x, y: y - 7, width, height: 14 });
  const hits = ([ax, ay], [bx, by], box) => Math.max(ax, bx) > box.x && Math.min(ax, bx) < box.x + box.width &&
    Math.max(ay, by) > box.y && Math.min(ay, by) < box.y + box.height;
  const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const clear = place => {
    const box = area(place.label, place.align);
    return !lines.some(points => points.slice(1).some((point, at) => hits(points[at], point, box))) && !boxes.some(other => overlaps(box, other));
  };
  const first = { label: path.label, align: path.align };
  if (clear(first)) return first;
  const tries = [];
  path.points.slice(1).forEach(([bx, by], at) => {
    const [ax, ay] = path.points[at];
    for (const share of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const x = ax + (bx - ax) * share, y = ay + (by - ay) * share;
      if (ay === by && Math.abs(bx - ax) >= width + 8) tries.push({ label: [x, y - 7], align: 'center' }, { label: [x, y + 8], align: 'center' });
      if (ax === bx && Math.abs(by - ay) >= 20) tries.push({ label: [x + 5, y], align: 'left' }, { label: [x - 5, y], align: 'right' });
    }
  });
  return tries.find(clear) ?? first;
}

function makeLayout(diagram, positions) {
  return { format: layoutFormat, version: 1, diagram: diagram.identity, positions };
}

function defaultLayout(diagram) {
  const adjacency = new Map(diagram.nodes.map(node => [node.name, new Set()]));
  for (const edge of diagram.edges) if (edge.childInDiagram && edge.parentInDiagram && edge.child !== edge.parent) {
    adjacency.get(edge.child).add(edge.parent);
    adjacency.get(edge.parent).add(edge.child);
  }
  const pending = [...adjacency.keys()].sort((a, b) => adjacency.get(b).size - adjacency.get(a).size || compare(a, b));
  if (diagram.focus) pending.unshift(diagram.focus);
  const seen = new Set(), order = [];
  for (const start of pending) {
    if (seen.has(start)) continue;
    const queue = [start]; seen.add(start);
    for (const name of queue) {
      order.push(name);
      for (const other of [...adjacency.get(name)].sort(compare)) if (!seen.has(other)) {
        queue.push(other); seen.add(other);
      }
    }
  }
  // A grid, each of its columns as wide as its widest node and each row as high as its highest one.
  const columns = Math.max(1, Math.ceil(Math.sqrt(order.length * 1.25)));
  const sizes = new Map(diagram.nodes.map(node => [node.name, nodeSize(node)])), widths = [], heights = [];
  order.forEach((name, index) => {
    const column = index % columns, row = Math.floor(index / columns), size = sizes.get(name);
    widths[column] = Math.max(widths[column] || 0, size.width);
    heights[row] = Math.max(heights[row] || 0, size.height);
  });
  const starts = (lengths, first) => lengths.reduce((all, length) => [...all, all[all.length - 1] + length + card.gap], [first]);
  const lefts = starts(widths, card.margin), tops = starts(heights, card.top);
  const placements = new Map(order.map((name, index) => [name, {
    name, x: lefts[index % columns], y: tops[Math.floor(index / columns)]
  }]));
  return makeLayout(diagram, diagram.nodes.map(node => placements.get(node.name)));
}

function exact(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function normalizeLayout(diagram, value) {
  if (!exact(value, ['format', 'version', 'diagram', 'positions']) || value.format !== layoutFormat ||
      value.version !== 1 || value.diagram !== diagram.identity || !Array.isArray(value.positions) ||
      value.positions.length !== diagram.nodes.length) {
    throw new Error('Choose a version 1 layout for the same visible diagram entities.');
  }
  const names = new Set(diagram.nodes.map(node => node.name)), map = new Map();
  for (const item of value.positions) {
    if (!exact(item, ['name', 'x', 'y']) || !names.has(item.name) || map.has(item.name) ||
        !Number.isInteger(item.x) || item.x < card.margin || item.x > maxPosition ||
        !Number.isInteger(item.y) || item.y < card.top || item.y > maxPosition) {
      throw new Error('The layout has an invalid entity position.');
    }
    map.set(item.name, { name: item.name, x: item.x, y: item.y });
  }
  return makeLayout(diagram, diagram.nodes.map(node => map.get(node.name)));
}

function parseLayout(diagram, body) {
  if (!body.length || body.length > maxLayoutBytes) throw new Error('Choose a diagram layout of at most 64 KiB.');
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
  catch { throw new Error('The diagram layout is not UTF-8 JSON.'); }
  return normalizeLayout(diagram, value);
}

/**
 * The catalog of a data source read through a connection of its own (SQLite, PostgreSQL, JDBC), with the foreign keys of its
 * tables. links: { table: [{ name, catalog, schema, table, columns, referenced }] } as those connections answer them. SQLite keys
 * have no names; such a key is called after its two tables.
 */
function linkedCatalog(metadata, links) {
  const tables = metadata.tables.map(table => {
    const keys = (links[table.name] || []).filter(link => !link.incoming && label(link.table) && Array.isArray(link.columns) && link.columns.length > 0 &&
      Array.isArray(link.referenced) && link.columns.length === link.referenced.length);
    return { ...table, foreignKeys: keys.map((link, index) => ({ name: label(link.name) ? link.name : `${table.name}_${link.table}_${index + 1}`,
      referencedSchema: [link.schema, link.catalog].find(value => label(value)) || metadata.database, referencedTable: link.table, onDelete: null, onUpdate: null,
      columns: link.columns.map((name, at) => ({ ordinal: at + 1, name, referencedColumn: link.referenced[at] })) })) };
  });
  return { ...metadata, tables, coverage: { ...metadata.coverage, foreignKeys: 'loaded' } };
}

const logicalKey = 'rocketbrain.schemaDiagram.logical.v1';

module.exports = { tableInventory, buildDiagram, linkedCatalog, defaultLayout, normalizeLayout, parseLayout, card, nodeSize, edgeRoute, labelPlace, logicalKey,
  maxPosition, maxLayoutBytes, maxLogical, digest, exact, label, scopeKey, logicalRelation, logicalEdges, sameMapping };
