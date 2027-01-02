'use strict';

const { defaults } = require('./explorer-view-options');
const { NAME_KEYS, nameGroups } = require('./jdbc-schema-names');
const { isDefined } = require('./engine-definitions');
const { dialectOf } = require('./tree-place');

// The rows Database Explorer shows below a data source, the same for every engine: schemas, folders of their objects, and the
// folders inside a table. A row knows its own children, so a provider only hands over what it read.

const KINDS = [['table', 'tables', 'table'], ['virtual table', 'virtual tables', 'table'], ['view', 'views', 'eye'], ['materialized view', 'materialized views', 'eye'], ['dictionary', 'dictionaries', 'book']];
const ELEMENTS = [['column', 'columns'], ['key', 'keys'], ['foreign key', 'foreign keys'], ['index', 'indexes'], ['check', 'checks'], ['trigger', 'triggers'], ['rule', 'rules'], ['projection', 'projections']];
const FIELDS = { column: 'columns', key: 'keys', 'foreign key': 'foreignKeys', index: 'indexes', check: 'checks', trigger: 'triggers', rule: 'rules', projection: 'projections' };
const SERVER = [['collation', 'collations'], ['module', 'modules'], ['routine', 'routines']];
const ICONS = { column: 'symbol-field', key: 'key', 'foreign key': 'references', index: 'list-ordered', check: 'checklist', trigger: 'zap', rule: 'law', projection: 'symbol-structure', collation: 'sort-precedence', module: 'package', routine: 'symbol-function' };
/** These are there only for the engines that have them, so an empty one has no folder of its own. */
const RARE = new Set(['virtual table', 'materialized view', 'dictionary', 'rule', 'projection']);

/** What a JDBC driver calls an object, as the kind of its folder. */
function kindOf(type) {
  const name = String(type ?? '').toUpperCase();
  if (name === 'DICTIONARY') return 'dictionary';
  return /MATERIALIZED/u.test(name) ? 'materialized view' : /VIEW/u.test(name) ? 'view' : /VIRTUAL/u.test(name) ? 'virtual table' : 'table';
}

/** What Oracle makes by itself: the logs and the tables of materialized views, and the tables of text and spatial indexes. */
function isGenerated(dialect, object, objects) {
  if (object.kind !== 'table') return false; if (dialect === 'sqlite') return object.name === 'sqlite_master';
  return dialect === 'oracle' && (/^(?:MLOG\$_|RUPD\$_|DR\$.+\$|MDRT_.+\$$|MDXT_.+\$)/u.test(object.name) || objects.some(other => other.kind === 'materialized view' && other.name === object.name));
}

/** The rows of what a driver only names. A routine has its own icon. */
const NAME_ICONS = { sequence: 'symbol-numeric', type: 'symbol-class', package: 'package', synonym: 'references', constant: 'symbol-constant' };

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
    case 'rule': return [item.when, item.event].join(' ');
    case 'projection': return item.type;
    case 'routine': return (item.arguments > 0 ? `${list(Array(item.arguments).fill(': any'))}` : '') + ': any';
    default: return undefined;
  }
}
const nameOf = (kind, item) => item.name ?? `${kind === 'foreign key' ? 'foreign-key' : kind} #${item.number}`;

/**
 * What a part of a table is called in an id: by its name, or by its number where it has none. A name of digits only stands in quotes, as up to 0.498.0 a
 * number there was the place of the part, and colours were saved with it.
 */
function partName(item) { const name = item.name ?? `~${item.number}`; return /^\d+$/u.test(name) ? JSON.stringify(name) : name; }

/**
 * partsByName: the ids of columns, keys and the like go by their names, so they stay when another one comes before them, and each has `part`, which tells it
 * from the others of its table. Without it they go by their places. renamed([[id by place, id by name]]) tells which rows got another id, each time some are made.
 */
function createTreeRows(vscode, options = () => defaults, { partsByName = false, renamed = () => {} } = {}) {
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

  function element(parent, kind, item, id, owner, more) {
    const detail = options().commentsInsteadOfDetails ? item.comment || undefined : [owner ? `on ${owner}` : '', detailOf(kind, item)].filter(Boolean).join(' ');
    const icon = kind === 'column' ? item.primaryKey ? 'key' : item.foreignKey ? 'references' : ICONS.column : ICONS[kind];
    return row(parent, nameOf(kind, item), { id, kind: 'source-element', icon, description: detail, elementKind: kind, element: item, owner, ...more, ...item.row });
  }
  /** The rows of all parts of one kind below a row. `owners`: the table of each one, where they are of several. */
  function parts(parent, kind, items, owners = []) {
    const places = items.map((_, at) => `${kind}:${at}`); if (!partsByName) return items.map((item, at) => element(parent, kind, item, places[at], owners[at]));
    const seen = new Set(), made = items.map((item, at) => {
      const owner = owners[at], own = partName(item), idOf = name => `${kind}:${owner === undefined ? name : JSON.stringify([owner, name])}`; let name = own;
      // MariaDB gives the check of a column the name of the column, which a check of the table may have too.
      for (let more = 2; seen.has(idOf(name)); more++) name = `${own} ${more}`;
      seen.add(idOf(name)); return element(parent, kind, item, idOf(name), owner, { part: `${kind}:${name}` });
    });
    renamed(made.map(({ id }, at) => [`${parent.id}/${places[at]}`, id]));
    return made;
  }
  const incomplete = (parent, label) => row(parent, `The list of ${label} may be incomplete.`, { id: `partial:${label}`, kind: 'source-problem', icon: 'warning' });
  /** The folders in a table, or its elements themselves when they are not grouped. */
  function elements(parent, detail, only) {
    const { objectElements, showEmptyGroups } = options(), found = [];
    for (const [kind, label] of ELEMENTS) {
      if (!visible(kind) || only && !only.includes(kind)) continue;
      const items = detail[FIELDS[kind]] ?? [];
      if (!objectElements) found.push(...parts(parent, kind, items));
      else if (items.length || showEmptyGroups && !RARE.has(kind)) found.push(folder(parent, label, items.length, { elementKind: kind, children: self => parts(self, kind, items) }));
      if (detail[`${FIELDS[kind]}Truncated`]) found.push(incomplete(parent, label));
    }
    return found;
  }
  const settled = (value, next) => typeof value?.then === 'function' ? value.then(next) : next(value);
  /** One table or view. `object.row` is what the actions of its engine look for, `details()` reads what is inside it. */
  function objectRow(parent, object, at) {
    if (object.entry) {
      const { kind, entry } = object;
      return row(parent, entry.name, { id: `${kind}:${at}:${entry.name}`, kind: 'source-name', elementKind: kind, element: entry,
        icon: NAME_ICONS[kind] ?? 'symbol-function', tooltip: entry.specific, description: !options().commentsInsteadOfDetails && entry.detail || entry.type?.toLowerCase(), ...entry.row });
    }
    const icon = KINDS.find(([kind]) => kind === object.kind)?.[2] ?? 'table';
    return row(parent, object.name, { id: `${object.kind}:${at}:${object.name}`, kind: 'source-object', icon, tooltip: object.tooltip, description: options().commentsInsteadOfDetails ? object.comment : object.note, ...object.row, details: object.details,
      children: object.details && (self => settled(object.details(), detail => elements(self, detail, options().elementsUnderSchema ? ['column', 'projection'] : undefined))) });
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
  const sorted = objects => [...objects].sort((one, other) => order(options())(one.name, other.name)), byLabel = (one, other) => order(options())(String(one.label), String(other.label));

  function objectRows(parent, schema) {
    const view = options(), { groupSchemaObjects, showEmptyGroups, elementsUnderSchema } = view, found = [], dialect = dialectOf(parent), shown = schema.objects.filter(object => visible(object.kind));
    // The number of a folder counts what the engine made by itself as well, as in the original.
    const seen = objects => view.generatedObjects !== false ? objects : objects.filter(object => !isGenerated(dialect, object, schema.objects));
    const groups = nameGroups(schema, view);
    if (!groupSchemaObjects) found.push(...prefixed(parent, sorted([...seen(shown), ...groups.flatMap(group => group.entries)]), objectRow));
    else for (const [kind, label] of KINDS) {
      const objects = sorted(shown.filter(object => object.kind === kind));
      if (objects.length || showEmptyGroups && visible(kind) && !RARE.has(kind)) found.push(folder(parent, label, objects.length, { objectKind: kind, children: self => prefixed(self, seen(objects), objectRow) }));
    }
    for (const { id, label, entries, partial } of groups) {
      if (groupSchemaObjects) found.push(folder(parent, label, entries.length, { id, children: self => prefixed(self, sorted(entries), objectRow),
        ...(partial && { description: `${entries.length}+`, tooltip: `The list of ${label} may be incomplete.` }) }));
      else if (partial) found.push(incomplete(parent, label));
    }
    return elementsUnderSchema && (!schema.lastKnown || shown.some(object => object.details)) ? [...found, ...schemaElements(parent, seen(shown))] : found;
  }
  /** The elements of all objects of a schema in folders beside them. */
  function schemaElements(parent, objects) {
    const hasRules = isDefined(dialectOf(parent), 'rules');
    return ELEMENTS.filter(([kind]) => !['column', 'projection'].includes(kind) && (kind !== 'rule' || hasRules) && visible(kind)).map(([kind, label]) => folder(parent, label, 0, { elementKind: kind, children: async self => {
      const all = [];
      let partial = false;
      for (const object of sorted(objects)) {
        if (!object.details) { partial = true; continue; }
        const detail = await object.details();
        if (detail[`${FIELDS[kind]}Truncated`]) partial = true;
        for (const item of detail[FIELDS[kind]] ?? []) all.push({ owner: object.name, item });
      }
      all.sort((one, other) => Number(other.item.primary ?? 0) - Number(one.item.primary ?? 0) || order(options())(nameOf(kind, one.item), nameOf(kind, other.item)));
      const found = parts(self, kind, all.map(({ item }) => item), all.map(({ owner }) => owner));
      if (partial) found.push(incomplete(self, label));
      return found;
    } }));
  }
  /** The time a schema was read, as the original writes it behind the name. */
  const readAt = loadedAt => options().schemaRefreshTime && loadedAt ? `refreshed ${new Date(loadedAt).toLocaleString()}` : undefined;
  function schemaRow(parent, schema, loadedAt) {
    const namesOnly = NAME_KEYS.filter(key => schema[key]?.length || schema[`${key}Truncated`]);
    return row(parent, schema.name, { id: `schema:${schema.name}`, kind: 'source-schema', icon: 'symbol-namespace',
      ...(namesOnly.length && { namesOnly }), description: readAt(loadedAt), ...(schema.lastKnown && { lastKnown: true, description: 'last known' }),
      children: self => objectRows(self, schema) });
  }
  function serverRows(parent, server) {
    return SERVER.filter(([kind, label]) => visible(kind) && server[label]?.length).map(([kind, label]) =>
      folder(parent, label, server[label].length, { children: self => server[label].map((item, at) => element(self, kind, item, `${kind}:${at}`)) }));
  }
  /** The rows below a data source. `outline` is { schemas: [{ name, objects }], server, loadedAt }. */
  function outlineRows(parent, outline) {
    const { databasesAndSchemas, serverObjects } = options(), schemas = self => outline.schemas.map(schema => schemaRow(self, schema, outline.loadedAt));
    const found = databasesAndSchemas ? [folder(parent, 'schemas', outline.schemas.length, { schemaFolder: true, children: schemas })] : schemas(parent);
    if (!outline.server || !serverRows(parent, outline.server).length) return found;
    if (serverObjects) found.push(row(parent, 'Server Objects', { id: 'server', kind: 'source-folder', icon: 'server', children: self => serverRows(self, outline.server) }));
    else found.push(...serverRows(parent, outline.server));
    return found;
  }
  return { row, folder, elements, outlineRows, objectRows, schemaElements, prefixed, visible, sorted, byLabel };
}

module.exports = { createTreeRows, detailOf, kindOf, KINDS, ELEMENTS };
