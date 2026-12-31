'use strict';

// The tables, views and routines a statement can name: those of the catalog and those the text itself makes. As in the original, the order of
// the statements does not matter: a table counts before its CREATE TABLE and after its DROP TABLE. The first of two definitions wins (what only another one
// has cannot be told, see mayHave), and ALTER TABLE ADD counts everywhere; only DROP COLUMN takes its column away for what stands behind it. Other changes of a column by ALTER TABLE do not count.

const { typeFromText } = require('./types');
const { Current, isName, pathOf } = require('./current');

/** A column of a table or of any other relation. nullable and the like are undefined where nobody told them. */
class Column {
  #type; #findType;
  /** type may be a function that finds it when it is asked for. */
  constructor(name, key, props, type) { this.name = name; this.key = key; Object.assign(this, props); if (typeof type === 'function') this.#findType = type; else this.#type = type; }
  get type() { if (this.#findType) { const find = this.#findType; this.#findType = undefined; this.#type = find(); } return this.#type; }
  /** The same column with other properties. */
  as(props) { return Object.assign(new Column(this.name, this.key, this, () => this.type), props); }
}
/** Anything that has columns. They are read when somebody asks for them. isOpen: there may be columns that are not in the list. */
class Rows {
  #read; #found;
  constructor(props, read = () => ({ columns: [], isOpen: true })) { Object.assign(this, props); this.#read = read; }
  // One that is made of itself, as a recursive query is, does not know its columns while it looks for them.
  #all() { if (this.#found) return this.#found; this.#found = { columns: [], isOpen: true }; return this.#found = this.#read(this); }
  get columns() { return this.#all().columns; }
  get isOpen() { return this.#all().isOpen; }
  column(key) { return this.columns.find(column => column.key === key); }
}
/**
 * { name, key, schemaKey, databaseKey: of SQL Server, kind: table, view, sequence or synonym, origin: file or catalog, indexes: as the catalog tells them, node, target, isTemporary,
 * within: the routine that makes it for itself, others: tables of the text with the very same name, made before or after a DROP TABLE }
 */
class Table extends Rows {
  /** Whether another table with this name has a column. */
  mayHave(key) { return Boolean(this.others?.some(other => other.isOpen || other.column(key))); }
}

const DEFAULT_SCHEMAS = { postgresql: 'public', cockroach: 'public', sqlite: 'main', sqlserver: 'dbo', h2: 'PUBLIC', duckdb: 'main', hsqldb: 'PUBLIC' };
const SCHEMA_OBJECTS = new Set('AGGREGATE COLLATION CONVERSION DOMAIN EVENT OPERATOR SEQUENCE STATISTICS SYNONYM TYPE'.split(' '));
const SYSTEM_SCHEMAS = new Set(['information_schema', 'pg_catalog', 'sys', 'mysql', 'performance_schema', 'pg_toast', 'system']);
const SYSTEM_TABLES = /^(?:pg_\w+|sqlite_(?:master|schema|sequence|temp_master|temp_schema|stat\d)|pragma_\w+|(?:all|user|dba)_\w+|g?v\$\w+|duckdb_\w+|sys(?:objects|columns|indexes|types|databases|comments|users))$/iu;
// Views of the dictionary of Oracle whose names have no such beginning.
const OF_DICTIONARY = /^(?:audit_actions|cat|clu|cols?|column_privileges|dict|dict_columns|dictionary|global_name|ind|nls_(?:session|database|instance)_parameters|obj|plan_table|product_component_version|recyclebin|resource_cost|role_(?:sys|tab|role)_privs|seq|session_(?:context|privs|roles)|syn|tab|table_privileges|tabs)$/iu;
// What the consoles are not told of a server: synonyms, more that can be read like a table, and that PostgreSQL goes on in public when the schema of the user does not have a name.
const HAS_SYNONYMS = new Set(['oracle', 'sqlserver']), HAS_PATH = new Set(['postgresql', 'cockroach']), LEFT_OUT = { postgresql: /_seq$/iu, cockroach: /_seq$/iu, mariadb: /^seq_\d+_to_\d+(?:_step_\d+)?$/iu, sqlite: /^(?:dbstat|sqlite_\w+)$/iu };
// The lines for the shell of SQLite that read other files.
const BRINGS = new Set(['read', 'load', 'open', 'restore', 'import']);
// A sequence can be read like a table there.
const OF_SEQUENCE = { postgresql: 'last_value log_cnt is_called', mariadb: 'next_not_cached_value minimum_value maximum_value start_value increment cache_size cycle_option cycle_count' }; OF_SEQUENCE.cockroach = OF_SEQUENCE.postgresql;
const push = (map, key, item) => { if (map.has(key)) map.get(key).push(item); else map.set(key, [item]); };

/** What a catalog says, by name. It stays as long as the catalog does, for each edit asks again. */
const known = new WeakMap();
function readCatalog(catalog, model) {
  const { dialect } = model; let byDialect = known.get(catalog); if (!byDialect) known.set(catalog, byDialect = new Map()); if (byDialect.has(dialect)) return byDialect.get(dialect);
  const tables = new Map(), routines = new Map(), schemas = new Set();
  for (const [list, usual] of [[catalog.tables, 'table'], [catalog.views, 'view']]) for (const given of list ?? []) {
    const from = typeof given === 'string' ? { name: given } : given; if (typeof from?.name !== 'string') continue; const key = model.keyOf(from.name), schemaKey = from.schema ? model.keyOf(from.schema) : undefined; if (schemaKey) schemas.add(schemaKey);
    push(tables, key, new Table({ name: from.name, key, schemaKey, kind: from.kind === 'view' ? 'view' : usual, origin: 'catalog', indexes: from.indexes }, table => ({ columns: (from.columns ?? []).filter(column => typeof (column?.name ?? column) === 'string').map(column => catalogColumn(column, model, table, from.unread)), isOpen: !from.columns?.length || Boolean(from.virtual || from.unread) })));
  }
  for (const from of catalog.routines ?? []) if (typeof from?.name === 'string') push(routines, model.keyOf(from.name), { name: from.name, key: model.keyOf(from.name), schemaKey: from.schema ? model.keyOf(from.schema) : undefined, origin: 'catalog', what: String(from.type ?? 'FUNCTION').toUpperCase(), returns: typeFromText(from.returnType, dialect) });
  // Nothing was read yet, or only a part: a name that is not in it may still exist.
  const isWhole = !(catalog.complete === false || catalog.coverage && catalog.coverage.tables !== 'loaded' || HAS_SYNONYMS.has(dialect)), found = { tables, routines, schemas, isWhole }; byDialect.set(dialect, found); return found;
}
/** isUnread: only the names of the columns were read of that table, so each of them may be its key. */
function catalogColumn(from, model, table, isUnread = false) {
  // extra is a word of MySQL and MariaDB. The consoles of the other engines have it empty.
  if (typeof from === 'string') return new Column(from, model.keyOf(from), { table }); const extra = String(from.extra ?? '').toLowerCase(), isExtraTold = model.isMysql && from.extra !== undefined, isGenerated = Boolean(from.generated) || /generated|computed|virtual|stored/u.test(extra) && !/default_generated/u.test(extra);
  // isKeyUntold: a catalog kept by an older version says of the keys of the other engines that there are none, although nobody asked for them. It is known by autoIncrement, of which it tells nothing.
  return new Column(from.name, model.keyOf(from.name), {
    table, nullable: from.nullable === undefined || from.nullable === null ? undefined : Boolean(from.nullable), primaryKey: Boolean(from.primaryKey), isKeyUntold: !from.primaryKey && (from.primaryKey === undefined || from.autoIncrement === undefined && !model.isMysql && model.dialect !== 'sqlite') && (from.nullable === false || isUnread) && table.kind === 'table' || undefined, hasDefault: from.defaultValue !== undefined && from.defaultValue !== null, defaultText: from.defaultValue ?? undefined,
    isHidden: /\binvisible\b/u.test(extra) || undefined, isAutoIncrement: Boolean(from.autoIncrement) || /auto_?increment|identity/u.test(extra) || model.dialect === 'sqlserver' && / identity\b/iu.test(from.type) || model.dialect === 'sqlite' && Boolean(from.primaryKey) && /^integer$/iu.test(from.type), isGenerated,
    // A console leaves out what its driver does not say of a column: a default, counting by itself, being calculated. A catalog that an older version kept says none of them. In SQLite only a primary key counts.
    isUntold: from.defaultValue === undefined || !isExtraTold && from.autoIncrement === undefined && !(model.dialect === 'sqlite' && !from.primaryKey)
  }, () => typeFromText(from.type, model.dialect));
}

/** A column as its definition writes it. */
function definedColumn(definition, model, table) {
  const props = { table, definition, node: definition.name, nullable: true, hasDefault: false, primaryKey: false, isAutoIncrement: false, isGenerated: false }, { type } = definition;
  for (const rule of definition.constraints) switch (rule.word) {
    case 'NOT NULL': props.nullable = false; break; case 'PRIMARY KEY': isKey(props, model); if (rule.autoIncrement) props.isAutoIncrement = true; break; case 'DEFAULT': props.hasDefault = true; props.value = rule.value; break;
    case 'IDENTITY': props.isAutoIncrement = true; props.nullable = false; props.isAlways = rule.always ?? model.dialect === 'sqlserver'; break; case 'AUTO_INCREMENT': props.isAutoIncrement = true; break; case 'GENERATED': props.isGenerated = true; props.value = rule.value; break; default:
  }
  if (/^(?:BIG|SMALL)?SERIAL\d?$|^IDENTITY$/u.test(type?.name ?? '')) { props.isAutoIncrement = true; props.nullable = false; }
  // A whole number as the primary key of SQLite counts by itself.
  if (props.primaryKey && model.dialect === 'sqlite' && type?.name === 'INTEGER') props.isAutoIncrement = true; return new Column(definition.name.value, model.key(definition.name), props, () => model.typeFrom(type));
}
function isKey(column, model) { column.primaryKey = true; if (model.dialect !== 'sqlite') column.nullable = false; }

class Schema {
  #model; #tables; #routines; #types; #files; #current; #made; #usual; #used; #halves; #aggregates; #loaded; #packages; #joined = new Map();
  constructor(model) { this.#model = model; this.catalog = model.catalog && readCatalog(model.catalog, model); }
  get #place() { return this.#current ??= new Current(this.#model); }

  /** The tables the text makes, by name. */
  get tables() {
    if (this.#tables) return this.#tables; const model = this.#model, found = this.#tables = new Map();
    const add = table => { const first = found.get(table.key)?.find(other => other.schemaKey === table.schemaKey && other.databaseKey === table.databaseKey && other.within === table.within); if (first) (first.others ??= []).push(table); else push(found, table.key, table); };
    for (const node of model.all('create-table', 'create-view', 'into')) {
      const target = node.kind === 'into' ? node.table : node.target, name = target?.parts.at(-1); if (!name || name.kind === 'parameter' || name.kind === 'variable') continue; const key = model.key(name), isTemporary = Boolean(node.temporary) || key.startsWith('#') || undefined;
      const within = model.dialect !== 'sqlserver' || key.startsWith('#') ? model.routineAround(node) : undefined;
      add(new Table({ name: name.value, key, ...this.#placeOf(target.parts, node, isTemporary), kind: node.kind === 'create-view' ? 'view' : 'table', origin: 'file', node, target, isTemporary, within }, table => readColumns(model, table, node)));
    }
    this.#others(add);
    // A CREATE or ALTER TABLE with a part that is not known: the table is there, but nobody can tell its columns.
    for (const statement of model.statements) if (!statement.tree) {
      const { from, to } = statement, words = model.tokens.slice(from, Math.min(to, from + 12)), at = words.findIndex(token => token.kind === 'word' && (token.upper === 'TABLE' || token.upper === 'VIEW')); if (at < 1 || !['CREATE', 'ALTER'].includes(words[0].upper)) continue;
      let next = at + 1; while (words[next]?.kind === 'word' && ['IF', 'NOT', 'EXISTS', 'ONLY'].includes(words[next].upper)) next++; const { parts, at: behind } = pathOf(words, next); if (!parts.length || words[0].upper === 'ALTER' && behind >= to - from) continue;
      const key = model.key(parts.at(-1)), place = this.#placeOf(parts, statement); found.set(key, [new Table({ name: parts.at(-1).value, key, ...place, kind: 'table', origin: 'file' }), ...(found.get(key) ?? []).filter(table => table.schemaKey !== place.schemaKey)]);
    }
    // One that gets another name is a copy with the columns that it has in the end. The old name stays known.
    const rename = (table, { parts }) => { const name = parts.at(-1); add(copyOf(table, { name: name.value, key: model.key(name), ...parts.length > 1 ? { schemaKey: model.key(parts.at(-2)) } : {}, others: undefined, isCopy: table.isCopy || table.origin === 'catalog' || undefined, origin: 'file' })); };
    for (const node of model.all('alter-table', 'rename')) if (node.kind === 'alter-table') this.#alter(node, rename); else node.targets.forEach((target, at) => { const table = this.#lookUp(target, node); if (table) rename(table, node.to[at]); }); return found;
  }
  #lookUp({ parts }, from) { return this.#own(parts, from) ?? (this.#given(parts, from) || undefined); }
  /** Sequences and synonyms, which can be read like tables, and the names of schemas. */
  #others(add) {
    const model = this.#model, { dialect } = model; this.#made = new Map();
    for (const { tree: node, from, to } of model.statements) if (node?.kind === 'other' && node.word === 'CREATE') {
      const words = model.tokens.slice(from, Math.min(to, from + 24)), is = (at, ...names) => words[at]?.kind === 'word' && names.includes(words[at].upper); let at = 1, isPublic = false; while (is(at, 'OR', 'REPLACE', 'PUBLIC', 'EDITIONABLE', 'NONEDITIONABLE', 'TEMP', 'TEMPORARY')) { isPublic ||= is(at, 'PUBLIC'); at++; }
      if (!is(at, 'SYNONYM', 'SEQUENCE', 'SCHEMA', 'DATABASE')) continue; const { upper: what } = words[at++]; while (is(at, 'IF', 'NOT', 'EXISTS')) at++; if (what === 'SCHEMA' && is(at, 'AUTHORIZATION')) at++; const { parts, at: next } = pathOf(words, at); if (!parts.length) continue; const name = parts.at(-1), key = model.key(name);
      // CREATE SCHEMA a CREATE TABLE …: nobody reads what it makes.
      if (what === 'SCHEMA' || what === 'DATABASE') { if (dialect !== 'sqlite') this.#made.set(key, words.slice(next).some(token => token.upper === 'CREATE')); continue; } const props = { name: name.value, key, ...isPublic ? {} : this.#placeOf(parts, node), kind: what.toLowerCase(), origin: 'file', node };
      if (what === 'SEQUENCE') { if (OF_SEQUENCE[dialect]) add(new Table(props, table => ({ columns: OF_SEQUENCE[dialect].split(' ').map(text => new Column(text, model.keyOf(text), { table })), isOpen: false }))); continue; }
      const target = is(next, 'FOR') ? pathOf(words, next + 1) : undefined; add(new Table(props, () => { const table = target?.parts.length && words[target.at]?.value !== '@' ? this.find(target.parts, node) : undefined; return { columns: table?.columns ?? [], isOpen: table?.isOpen ?? true }; }));
    }
  }
  /** What a name says of its schema and its database. */
  #said(parts) {
    const model = this.#model, isShort = parts.length === 2 && model.dialect === 'sqlserver' && model.text.slice(parts[0].end, parts[1].start).includes('..');
    return { schemaKey: isShort ? this.defaultSchema : parts.length > 1 ? model.key(parts.at(-2)) : undefined, databaseKey: isShort || parts.length > 2 ? model.key(parts[0]) : undefined };
  }
  /** Where a table is made: where its name says, or where the statement stands. */
  #placeOf(parts, node, isTemporary) {
    const { schemaKey, databaseKey } = this.#said(parts); if (isTemporary) return { schemaKey: schemaKey ?? (this.#model.dialect === 'sqlite' ? 'temp' : undefined) }; return { schemaKey: schemaKey ?? this.#place.schemasAt(node)?.[0], databaseKey: databaseKey ?? this.#place.databaseAt(node) };
  }
  #alter(node, rename) {
    const model = this.#model, table = this.#lookUp(node.target, node); if (!table) return; let changed;
    // What the catalog has is not touched: the text goes on from a copy of it.
    const now = () => { if (!changed) { changed = table; if (table.origin === 'catalog') { changed = copyOf(table, { origin: 'file', isCopy: true, node, target: node.target }); push(this.#tables, changed.key, changed); } } return changed; }, add = column => { if (!now().column(column.key)) now().columns.push(column); };
    for (const action of node.actions) {
      if (action.what === 'TABLE') { if (model.dialect !== 'sqlserver') rename(now(), action.to); continue; } if (action.what !== 'COLUMN') continue;
      // since: SELECT * and an INSERT without names count it only behind the statement that adds it.
      if (action.word === 'ADD' || action.word === 'CHANGE') add(Object.assign(definedColumn(action.column, model, now()), { since: node.end }));
      // Only there the original knows a column by its new name; the old one stays known.
      else if (action.word === 'RENAME' && ['sqlite', 'postgresql', 'cockroach', 'duckdb'].includes(model.dialect)) { const before = now().column(model.key(action.name)); if (before) add(before.as({ name: action.to.value, key: model.key(action.to), node: action.to })); }
      else if (action.word === 'DROP') { const { columns } = now(), at = columns.findIndex(column => column.key === model.key(action.name) && column.until === undefined); if (at >= 0) columns[at] = columns[at].as({ until: node.end }); }
    }
  }
  /** all: whether a table may be meant at all. best: of several tables the one a name without a schema means; the schemas that are looked in have an order. path: those schemas, where the text names them. */
  #fits(parts, from) {
    const { schemaKey, databaseKey } = this.#said(parts), usual = this.defaultSchema, here = this.#place.databaseAt(from), path = schemaKey === undefined ? this.#place.schemasAt(from) : undefined, isIn = table => databaseKey === undefined ? here === undefined || table.databaseKey === undefined || table.databaseKey === here : table.databaseKey === databaseKey || table.origin === 'catalog';
    return { path, all: table => isIn(table) && (schemaKey === undefined || (table.schemaKey ?? usual) === schemaKey), best: list => { if (schemaKey !== undefined) return list[0]; for (const key of path ?? []) { const found = list.find(table => table.schemaKey === key); if (found) return found; } return list.find(table => table.schemaKey === undefined || !path && table.schemaKey === usual); } };
  }
  #own(parts, from) {
    const known = this.tables.get(this.#model.key(parts.at(-1))); if (!known) return undefined; const { all, best } = this.#fits(parts, from), list = known.filter(table => all(table) && (table.within === undefined || table.within === this.#model.routineAround(from)));
    // SQLite looks in every file that is attached.
    return list.find(table => table.within) ?? best(list) ?? (this.#model.dialect === 'sqlite' ? list.find(({ schemaKey }) => schemaKey === 'temp' || this.#attached.has(schemaKey)) : undefined);
  }
  /** Whether a USE before a place goes to another database than the one of the catalog. */
  #isAway(from) { const here = this.#place.databaseAt(from); return here !== undefined && here !== this.#model.keyOf(this.#model.catalog?.database ?? ''); }
  /** The table of the catalog, false where there are several to choose from, or where a schema that was not read is looked in first and may have one with the same name. */
  #given(parts, from) {
    const known = this.catalog?.tables.get(this.#model.key(parts.at(-1))); if (!known || parts.length < 3 && this.#isAway(from)) return undefined; const { path, all, best } = this.#fits(parts, from), list = known.filter(all), usual = this.defaultSchema;
    for (const key of path ?? []) { if (list.some(table => (table.schemaKey ?? usual) === key)) break; if (key !== usual && !this.catalog.schemas.has(key)) return false; }
    return list.length ? best(list) ?? (path ? undefined : list.length === 1 && list[0]) : undefined;
  }
  /** Whether what a place looks in was not read, or not as a whole: the schemas that the text names, or another database. */
  #isElsewhere(schemaKey, from) {
    const { catalog } = this, isRead = key => key === this.defaultSchema || catalog.schemas.has(key), keys = schemaKey === undefined ? this.#place.schemasAt(from) ?? (HAS_PATH.has(this.#model.dialect) ? ['public'] : []) : [schemaKey]; if (keys.some(key => this.#made?.get(key))) return true; if (!catalog) return false;
    return keys.some(key => !isRead(key)) || this.#isAway(from);
  }

  /** The table a path of names means, null where there is none, undefined where that cannot be told. from: the node that names it. */
  find(parts, from) {
    const name = parts.at(-1); if (name.kind === 'parameter' || parts.length > 3) return undefined;
    // A name with the database before it: nobody knows what another database holds.
    const { schemaKey, databaseKey } = this.#said(parts), isOther = databaseKey !== undefined && databaseKey !== this.#model.keyOf(this.catalog && this.#model.catalog.database || ''), own = this.#own(parts, from); if (isOther) return own; if (own?.within || own?.isCopy) return own; const given = this.#given(parts, from);
    if (own) { if (!given) return own; if (!this.#joined.has(own)) this.#joined.set(own, new Table({ ...own }, () => ({ columns: [...own.columns, ...given.columns.filter(column => !own.column(column.key))], isOpen: own.isOpen || given.isOpen }))); return this.#joined.get(own); }
    if (given) return given; if (given === false) return undefined;
    if (schemaKey !== undefined ? SYSTEM_SCHEMAS.has(schemaKey.toLowerCase()) || this.#attached.has(schemaKey) : SYSTEM_TABLES.test(name.value) || this.#model.dialect === 'oracle' && OF_DICTIONARY.test(name.value)) return undefined;
    // Another database, or another schema than those that were read.
    const { catalog } = this; return catalog && (databaseKey !== undefined || !catalog.isWhole || LEFT_OUT[this.#model.dialect]?.test(name.value)) || this.isLoaded || this.#isElsewhere(schemaKey, from) ? undefined : null;
  }
  /** Whether the text has a line for the shell of SQLite, such as .read, that may bring tables and functions from another file. */
  get isLoaded() { return this.#loaded ??= this.#model.dialect === 'sqlite' && this.#model.tokens.some(({ command }) => BRINGS.has(command)); }
  /** The names that ATTACH of SQLite gives to other files. */
  get #attached() { const model = this.#model; return this.#files ??= new Set(model.dialect === 'sqlite' ? model.all('other').filter(node => node.word === 'ATTACH').map(node => model.key(model.tokens[model.tokenAt(node.end - 1)])) : []); }
  /** Whether the schema that a path of names begins with is known, or none is given. Without a database the original knows even dbo only where something is made in it. */
  knowsSchema(parts) { if (parts.length < 2) return true; const model = this.#model, key = model.key(parts.at(-2)); return key === this.defaultSchema && Boolean(this.catalog || this.#namesUsual) || this.catalog?.schemas.has(key) || this.#attached.has(key) || this.#place.names(key) || Boolean(this.tables) && this.#made.has(key) || this.#touched.has(key) || [...this.tables.values()].some(list => list.some(table => table.schemaKey === key)); }
  /** The schemas in which the text makes a routine, a type, a sequence and the like, or a column, an index, a trigger or a named constraint of a table. The original knows them by that. */
  get #touched() {
    if (this.#used) return this.#used; const model = this.#model, found = this.#used = new Set(), makes = ({ word, what, column, constraint }) => word === 'ADD' && Boolean(column ?? constraint?.name) && (what === 'COLUMN' || what === 'CONSTRAINT');
    for (const { tree, from } of model.statements) {
      const own = tree?.kind === 'other' && tree.word === 'CREATE' ? pathOf(model.tokens, model.tokens.findIndex((token, at) => at > from && at < from + 4 && token.kind === 'word' && SCHEMA_OBJECTS.has(token.upper) && !(token.upper === 'SEQUENCE' && model.dialect === 'mysql')) + 1 || model.tokens.length).parts : tree?.kind === 'package' || tree?.kind.startsWith('create-') && !(tree.kind === 'create-trigger' && tree.table) && model.dialect !== 'h2' ? tree.target?.parts : undefined;
      if (own?.length === 2) found.add(model.key(own[0])); const table = tree?.kind === 'create-index' && tree.name || tree?.kind === 'create-trigger' ? tree.table : tree?.kind === 'alter-table' && tree.actions.some(makes) ? tree.target : undefined; if (table?.parts?.length === 2) found.add(model.key(table.parts.at(-2)));
      // ALTER TABLE t RENAME TO app.t2, which only MySQL and H2 have.
      if (tree?.kind === 'alter-table' && (model.isMysql || model.dialect === 'h2')) for (const { what, to } of tree.actions) if (what === 'TABLE' && to?.parts.length === 2) found.add(model.key(to.parts[0]));
    } return found;
  }
  /** Whether the text makes something in the default schema, or changes a table of it. */
  get #namesUsual() {
    if (this.#usual !== undefined) return this.#usual; const model = this.#model, isIn = parts => parts?.length > 1 && model.key(parts.at(-2)) === this.defaultSchema;
    return this.#usual = model.all('create-type', 'create-routine').some(({ target }) => isIn(target?.parts)) || model.all('table').some(({ parts, parent }) => /^(?:create-index|create-trigger|drop|alter-table|truncate)$/u.test(parent?.kind) && isIn(parts) && !(parent.kind === 'create-trigger' && parent.table?.parts !== parts))
      || model.statements.some(({ tree, from }) => tree?.kind === 'other' && tree.word === 'CREATE' && model.tokens[from + 1]?.upper === 'SEQUENCE' && isIn(pathOf(model.tokens, from + 2).parts));
  }
  /** Whether it is known which schema is the current one. A catalog that nobody has read yet does not name it. */
  get isCurrentTold() { const { catalog } = this.#model; return !catalog || Boolean(catalog.schema || catalog.database); }
  get defaultSchema() { const { catalog, dialect } = this.#model; return catalog?.schema ? this.#model.keyOf(catalog.schema) : catalog?.database && (dialect === 'mysql' || dialect === 'mariadb') ? this.#model.keyOf(catalog.database) : DEFAULT_SCHEMAS[dialect]; }

  /** The routines the text makes, by name: { name, key, what, node, parameters, returns }. */
  get routines() {
    if (this.#routines) return this.#routines; const model = this.#model, found = this.#routines = new Map();
    for (const node of model.all('create-routine')) { const target = node.target?.parts.at(-1); if (target && node.what !== 'EVENT') push(found, model.key(target), { name: target.value, key: model.key(target), what: node.what, origin: 'file', node, parameters: node.parameters, get returns() { return node.returns && model.typeFrom(node.returns); } }); } return found;
  }
  /** Whether a CREATE TYPE or CREATE DOMAIN that is not understood makes a type with this name. */
  isHalfMade(token) {
    if (!this.#halves) {
      const model = this.#model; this.#halves = new Set(); for (const { tree, from, to } of model.statements) if (!tree && model.tokens[from]?.upper === 'CREATE') { const at = [1, 2, 3].find(step => ['TYPE', 'DOMAIN'].includes(model.tokens[from + step]?.upper)); const { parts } = pathOf(model.tokens, at ? from + at + 1 : to); if (at && parts.length) this.#halves.add(model.key(parts.at(-1))); }
    } return this.#halves.has(this.#model.key(token));
  }
  /** The CREATE TYPE that a path of names means; that of a body only tells how its methods work. */
  typeNamed(parts) {
    const model = this.#model; if (!this.#types) { this.#types = new Map(); for (const node of model.all('create-type')) if (!node.isBody && node.target) push(this.#types, model.key(node.target.parts.at(-1)), node); }
    const list = this.#types.get(model.key(parts.at(-1))); if (!list) return undefined; const schemaKey = this.#said(parts).schemaKey ?? this.defaultSchema; return list.find(node => (this.#placeOf(node.target.parts, node).schemaKey ?? this.defaultSchema) === schemaKey) ?? (parts.length > 1 && schemaKey !== this.defaultSchema ? undefined : list.find(({ target }) => target.parts.length < 2) ?? list[0]);
  }
  /** Whether a call means what CREATE AGGREGATE of the text makes. The original knows only those of PostgreSQL. */
  makesAggregate({ parts, start }) {
    const model = this.#model; if (!this.#aggregates) {
      this.#aggregates = []; if (model.isPostgres) for (const { from, to } of model.statements) if (model.tokens[from]?.upper === 'CREATE') { const at = model.tokens[from + 1]?.upper === 'OR' ? from + 3 : from + 1, { parts: made } = model.tokens[at]?.upper === 'AGGREGATE' ? pathOf(model.tokens.slice(0, to), at + 1) : { parts: [] }; if (made.length) this.#aggregates.push({ key: model.key(made.at(-1)), schemaKey: made.length > 1 ? model.key(made.at(-2)) : undefined }); }
    }
    if (!this.#aggregates.length) return false; const key = model.key(parts.at(-1)), schemaKey = parts.length > 1 ? model.key(parts.at(-2)) : undefined, usual = this.defaultSchema, path = schemaKey === undefined ? this.#place.schemasAt({ start }) ?? [usual] : [schemaKey];
    return this.#aggregates.some(own => own.key === key && path.includes(own.schemaKey ?? usual));
  }
  /** All routines with a name: those of the text first. */
  routinesNamed(token) { const key = this.#model.key(token); return [...this.routines.get(key) ?? [], ...this.catalog?.routines.get(key) ?? []]; }
  /** The packages of the text with a key: the head and the body of one. */
  packagesNamed(key) { if (!this.#packages) { this.#packages = new Map(); for (const node of this.#model.all('package')) push(this.#packages, this.#model.key(node.target.parts.at(-1)), node); } return this.#packages.get(key) ?? []; }
  /** The keys of the schemas in which a call at a place looks for its routine, undefined where nobody told any. */
  pathAt(node) { return this.#place.pathAt(node); }
  /** The key of the schema that a routine or a package of the text is made in, undefined where nobody told one. */
  schemaOf(made) { const { parts } = made.target; return parts.length > 1 ? this.#model.key(parts.at(-2)) : this.pathAt(made)?.[0]; }
  /** Whether pack.x or shop.pack.x can mean a package of the text with this name. */
  seesPackage(node, made) {
    const { parts } = node, told = this.schemaOf(made); if (parts.length > 2) return (told ?? this.defaultSchema) === this.#model.key(parts.at(-3)); if (told === undefined) return true;
    return this.#model.ancestor(node, 'package') === made || (this.pathAt(node) ?? [this.defaultSchema]).includes(told);
  }
  /** Whether a call, or a name of Oracle without parentheses, can mean a routine of the text with the same name. */
  means(node, made) {
    const model = this.#model, { parts } = node, before = parts.length > 1 ? model.key(parts.at(-2)) : undefined, { parent } = made, owner = parent?.kind === 'package' || parent?.kind === 'create-type' ? model.key(parent.target.parts.at(-1)) : undefined;
    if (owner !== undefined) {
      const around = model.ancestor(node, parent.kind), isInside = Boolean(around) && model.key(around.target.parts.at(-1)) === owner; if (before === undefined) return isInside;
      // What only the body of a package has is not seen from outside.
      return parent.kind === 'package' && before === owner && (!parent.isBody || isInside) && this.seesPackage(node, parent);
    }
    // Those of a block that stands alone the original finds in the whole text.
    if (made.isLocal) { const around = parent?.kind === 'with' ? parent.parent : model.ancestor(made, 'create-routine', 'create-trigger'); return before === undefined && (!around || around.start <= node.start && node.end <= around.end); }
    // One that is made before any USE and without a schema is found from every schema.
    const usual = this.defaultSchema, told = this.schemaOf(made), own = told ?? usual; return before === undefined ? told === undefined || (this.pathAt(node) ?? [usual]).includes(told) : own === undefined || own === before;
  }
}
const copyOf = (table, props) => new Table({ ...table, ...props }, () => ({ columns: [...table.columns], isOpen: table.isOpen }));

/** The columns of CREATE TABLE, CREATE VIEW and SELECT INTO. */
function readColumns(model, table, node) {
  if (node.kind === 'into') { let query = node.parent; while (query && query.kind !== 'query') query = query.parent; return ofQuery(model, table, query, []); } if (node.kind === 'create-view') return ofQuery(model, table, node.query, [], node.columns);
  const own = node.columnNames ? [] : (node.columns ?? []).map(definition => definedColumn(definition, model, table)), isOpen = Boolean(node.isPartial);
  for (const rule of node.constraints ?? []) if (rule.word === 'PRIMARY KEY') for (const { parts } of rule.columns ?? []) { const column = parts && own.find(item => item.key === model.key(parts.at(-1))); if (column) isKey(column, model); }
  if (node.query) return ofQuery(model, table, node.query, own, node.columnNames); if (!node.like && !node.inherits) return { columns: own, isOpen };
  // INHERITS (a) of PostgreSQL: its columns come first.
  const find = ({ parts }) => model.schema.find(parts, node), parents = (node.inherits ?? []).map(find), columns = []; for (const parent of parents) for (const column of parent?.columns ?? []) if (!columns.some(same => same.key === column.key)) columns.push(own.find(same => same.key === column.key) ?? column.as({ table })); for (const column of own) if (!columns.includes(column)) columns.push(column);
  // CREATE TABLE b LIKE a
  const others = (node.like ?? []).map(find); for (const other of others) for (const column of other?.columns ?? []) if (!columns.some(same => same.key === column.key)) columns.push(column.as({ table })); return { columns, isOpen: [...parents, ...others].some(other => !other || other.isOpen) };
}
/** The columns that a query gives to a table made of it. */
function ofQuery(model, table, query, own, names) {
  const given = query ? model.columnsOf(query) : { columns: [], isOpen: true }, columns = [...own]; for (const column of renameColumns(model, given.columns, names)) if (column.key !== undefined && !own.some(same => same.key === column.key)) columns.push(column.as({ table, query, item: undefined, isAutoIncrement: false, isGenerated: false, primaryKey: false, since: undefined, until: undefined }));
  return { columns, isOpen: given.isOpen && !names };
}
/** The columns of a relation under the names behind its alias. names: tokens. */
function renameColumns(model, columns, names) { return names?.length ? [...names.map((name, at) => columns[at] ? columns[at].as({ name: name.value, key: model.key(name), node: name, isRenamed: true }) : new Column(name.value, model.key(name), { node: name, isExtra: true })), ...columns.slice(names.length)] : columns; }

/** Whether a part of a package is not understood. */
const isPartial = node => (node.declarations ?? []).some(({ kind }) => kind === 'unknown');

module.exports = { Column, Rows, Schema, Table, definedColumn, isPartial, renameColumns };
