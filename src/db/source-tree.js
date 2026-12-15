'use strict';

const { defaults } = require('./explorer-view-options');

// The rows Database Explorer shows below a data source, the same for every engine: schemas, folders of their objects, and the
// folders inside a table. A row knows its own children, so a provider only hands over what it read.

const KINDS = [['table', 'tables', 'table'], ['virtual table', 'virtual tables', 'table'], ['view', 'views', 'eye'], ['materialized view', 'materialized views', 'eye'], ['dictionary', 'dictionaries', 'book']];
const ELEMENTS = [['column', 'columns'], ['key', 'keys'], ['foreign key', 'foreign keys'], ['index', 'indexes'], ['check', 'checks'], ['trigger', 'triggers'], ['projection', 'projections']];
const FIELDS = { column: 'columns', key: 'keys', 'foreign key': 'foreignKeys', index: 'indexes', check: 'checks', trigger: 'triggers', projection: 'projections' };
const SERVER = [['collation', 'collations'], ['module', 'modules'], ['routine', 'routines']];
const ICONS = { column: 'symbol-field', key: 'key', 'foreign key': 'references', index: 'list-ordered', check: 'checklist', trigger: 'zap', projection: 'symbol-structure', collation: 'sort-precedence', module: 'package', routine: 'symbol-function' };
/** These are there only for the engines that have them, so an empty one has no folder of its own. */
const RARE = new Set(['virtual table', 'materialized view', 'dictionary', 'projection']);

/** What a JDBC driver calls an object, as the kind of its folder. */
function kindOf(type) {
  const name = String(type ?? '').toUpperCase();
  if (name === 'DICTIONARY') return 'dictionary';
  return /MATERIALIZED/u.test(name) ? 'materialized view' : /VIEW/u.test(name) ? 'view' : /VIRTUAL/u.test(name) ? 'virtual table' : 'table';
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const plain = (one, other) => one < other ? -1 : one > other ? 1 : 0;
const order = options => options.naturalOrder ? natural.compare : plain;
const list = names => `(${names.join(', ')})`;

/** The text of an element behind its name. */
function detailOf(kind, item) {
  switch (kind) {
    case 'column': return [item.type, item.autoIncrement ? '(auto increment)' : '', item.defaultValue != null && item.defaultValue !== '' ? `= ${item.defaultValue}` : ''].filter(Boolean).join(' ');
    case 'key': return list(item.columns);
    case 'foreign key': return `${list(item.columns)} → ${item.table} ${list(item.referenced)}`;
    case 'index': return [list(item.columns), item.unique ? 'UNIQUE' : '', item.where ? `where ${item.where}` : ''].filter(Boolean).join(' ');
    case 'check': return item.text;
    case 'trigger': return [item.event, item.when].filter(Boolean).join('  ');
    case 'projection': return item.type;
    case 'routine': return (item.arguments > 0 ? `${list(Array(item.arguments).fill(': any'))}` : '') + ': any';
    default: return undefined;
  }
}
const nameOf = (kind, item) => item.name ?? `${kind === 'foreign key' ? 'foreign-key' : kind} #${item.number}`;

function createTreeRows(vscode, options = () => defaults) {
  const visible = kind => !options().hiddenKinds.includes(kind);
  /** A row with the rows below it. `children` is asked when the row is opened. */
  function row(parent, label, { id, kind, icon, description, tooltip, children, ...more }) {
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState[children ? 'Collapsed' : 'None']);
    Object.assign(item, { id: [parent?.id ?? '', id].join('/'), kind, parent, ...more });
    if (parent?.profileId !== undefined) item.profileId = parent.profileId;
    if (parent?.sourceId !== undefined) item.sourceId = parent.sourceId;
    if (icon) item.iconPath = new vscode.ThemeIcon(icon);
    if (description) item.description = description;
    if (tooltip) item.tooltip = tooltip;
    if (children) item.children = () => children(item);
    return item;
  }
  const folder = (parent, label, count, more) => row(parent, label, { id: label, kind: 'source-folder', icon: 'folder', description: count ? String(count) : undefined, ...more });

  function element(parent, kind, item, at, owner) {
    const detail = options().commentsInsteadOfDetails ? item.comment || undefined : [owner ? `on ${owner}` : '', detailOf(kind, item)].filter(Boolean).join(' ');
    const icon = kind === 'column' ? item.primaryKey ? 'key' : item.foreignKey ? 'references' : ICONS.column : ICONS[kind];
    return row(parent, nameOf(kind, item), { id: `${kind}:${at}`, kind: 'source-element', icon, description: detail, elementKind: kind, element: item, owner, ...item.row });
  }
  /** The folders in a table, or its elements themselves when they are not grouped. */
  function elements(parent, detail, only) {
    const { objectElements, showEmptyGroups } = options(), found = [];
    for (const [kind, label] of ELEMENTS) {
      if (!visible(kind) || only && !only.includes(kind)) continue;
      const items = detail[FIELDS[kind]] ?? [];
      if (!objectElements) found.push(...items.map((item, at) => element(parent, kind, item, at)));
      else if (items.length || showEmptyGroups && !RARE.has(kind)) found.push(folder(parent, label, items.length, { elementKind: kind, children: self => items.map((item, at) => element(self, kind, item, at)) }));
    }
    return found;
  }
  const settled = (value, next) => typeof value?.then === 'function' ? value.then(next) : next(value);
  /** One table or view. `object.row` is what the actions of its engine look for, `details()` reads what is inside it. */
  function objectRow(parent, object, at) {
    const icon = KINDS.find(([kind]) => kind === object.kind)?.[2] ?? 'table';
    return row(parent, object.name, { id: `${object.kind}:${at}:${object.name}`, kind: 'source-object', icon, tooltip: object.tooltip, description: options().commentsInsteadOfDetails ? object.comment : object.note, ...object.row, details: object.details,
      children: self => settled(object.details(), detail => elements(self, detail, options().elementsUnderSchema ? ['column', 'projection'] : undefined)) });
  }
  /** Names that share their start up to the first "_" stand in a folder of that start. */
  function prefixed(parent, objects, make) {
    if (!options().objectsByPrefix) return objects.map((object, at) => make(parent, object, at));
    const start = object => /^[^_]+_/u.exec(object.name)?.[0], counts = new Map(), rows = [], done = new Set();
    for (const object of objects) counts.set(start(object), (counts.get(start(object)) ?? 0) + 1);
    objects.forEach((object, at) => {
      const prefix = start(object);
      if (!prefix || counts.get(prefix) < 2) rows.push(make(parent, object, at));
      else if (!done.has(prefix)) {
        done.add(prefix);
        const members = objects.filter(other => start(other) === prefix);
        rows.push(folder(parent, prefix, members.length, { id: `prefix:${prefix}`, prefixFolder: true, children: self => members.map((member, place) => make(self, member, place)) }));
      }
    });
    return rows;
  }
  const sorted = objects => [...objects].sort((one, other) => order(options())(one.name, other.name));

  function objectRows(parent, schema) {
    const { groupSchemaObjects, showEmptyGroups, elementsUnderSchema } = options(), found = [], shown = schema.objects.filter(object => visible(object.kind));
    if (!groupSchemaObjects) found.push(...prefixed(parent, sorted(shown), objectRow));
    else for (const [kind, label] of KINDS) {
      const objects = sorted(shown.filter(object => object.kind === kind));
      if (objects.length || showEmptyGroups && visible(kind) && !RARE.has(kind)) found.push(folder(parent, label, objects.length, { objectKind: kind, children: self => prefixed(self, objects, objectRow) }));
    }
    return elementsUnderSchema ? [...found, ...schemaElements(parent, shown)] : found;
  }
  /** The elements of all objects of a schema in folders beside them. */
  function schemaElements(parent, objects) {
    return ELEMENTS.filter(([kind]) => !['column', 'projection'].includes(kind) && visible(kind)).map(([kind, label]) => folder(parent, label, 0, { elementKind: kind, children: async self => {
      const all = [];
      for (const object of sorted(objects)) for (const item of (await object.details())[FIELDS[kind]] ?? []) all.push({ owner: object.name, item });
      all.sort((one, other) => Number(other.item.primary ?? 0) - Number(one.item.primary ?? 0) || order(options())(nameOf(kind, one.item), nameOf(kind, other.item)));
      return all.map(({ owner, item }, at) => element(self, kind, item, at, owner));
    } }));
  }
  /** The time a schema was read, as the original writes it behind the name. */
  const readAt = loadedAt => options().schemaRefreshTime && loadedAt ? `refreshed ${new Date(loadedAt).toLocaleString()}` : undefined;
  function schemaRow(parent, schema, loadedAt) {
    return row(parent, schema.name, { id: `schema:${schema.name}`, kind: 'source-schema', icon: 'symbol-namespace', description: readAt(loadedAt), children: self => objectRows(self, schema) });
  }
  function serverRows(parent, server) {
    return SERVER.filter(([kind, label]) => visible(kind) && server[label]?.length).map(([kind, label]) =>
      folder(parent, label, server[label].length, { children: self => server[label].map((item, at) => element(self, kind, item, at)) }));
  }
  /** The rows below a data source. `outline` is { schemas: [{ name, objects }], server, loadedAt }. */
  function outlineRows(parent, outline) {
    const { databasesAndSchemas, serverObjects } = options(), schemas = self => outline.schemas.map(schema => schemaRow(self, schema, outline.loadedAt));
    const found = databasesAndSchemas ? [folder(parent, 'schemas', outline.schemas.length, { children: schemas })] : schemas(parent);
    if (!outline.server || !serverRows(parent, outline.server).length) return found;
    if (serverObjects) found.push(row(parent, 'Server Objects', { id: 'server', kind: 'source-folder', icon: 'server', children: self => serverRows(self, outline.server) }));
    else found.push(...serverRows(parent, outline.server));
    return found;
  }
  return { row, folder, elements, outlineRows, objectRows, schemaElements, prefixed, visible, sorted };
}

module.exports = { createTreeRows, detailOf, kindOf, KINDS, ELEMENTS };
