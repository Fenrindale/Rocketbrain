'use strict';

const { Column, Rows, definedColumn, isPartial, renameColumns } = require('./schema');
const { Composites } = require('./composites');
const { FAMILIES, SqlType } = require('./types');

// What a name in a statement stands for. A name is sought from the inside out, as the servers do it: the tables of its own query, those of the
// queries around it, then the variables of the routine. Where the original DataGrip and a server differ, this follows the original.

/**
 * What stands in a FROM clause, or what a statement changes. name and key: the alias, or the last name of the table. source: table, cte, derived, function, pivot, row.
 * table: what the schema knows of it. isUnknown: there is no such table. isVariable: none either, but a variable or a parameter has this name, and the original tells of no table then. onlyQualified: its columns are found only with its name before them.
 */
class Relation extends Rows {}
/** Whether a column that a relation does not have stands in another CREATE TABLE of the text with the same name. Then nobody knows which one of them counts. */
const mayHave = (relation, key) => Boolean((relation.table ?? relation.of?.table)?.mayHave?.(key));
/** A relation that only its name opens: rows.x is found, x is not. */
const qualified = relation => new Relation({ ...relation, onlyQualified: true }, () => relation);

const ALIAS_IN = { where: new Set(['sqlite']), group: new Set(['oracle', 'sqlserver']), having: new Set(['sqlite', 'mysql', 'mariadb', 'h2', 'duckdb', 'generic']) };
const aliasSeen = (dialect, clause) => clause === 'order' || (clause === 'group' ? !ALIAS_IN.group.has(dialect) : ALIAS_IN[clause]?.has(dialect) ?? false);
const PSEUDO = { sqlite: ['ROWID', 'OID', '_ROWID_'], oracle: ['ROWID', 'ROWNUM', 'LEVEL', 'ORA_ROWSCN', 'CONNECT_BY_ISLEAF', 'CONNECT_BY_ISCYCLE', 'OBJECT_VALUE', 'COLUMN_VALUE', ...['STARTTIME', 'STARTSCN', 'ENDTIME', 'ENDSCN', 'XID', 'OPERATION'].map(word => `VERSIONS_${word}`)], h2: ['ROWNUM', '_ROWID_'], mariadb: ['ROW_START', 'ROW_END'], postgresql: ['CTID', 'OID', 'XMIN', 'XMAX', 'CMIN', 'CMAX', 'TABLEOID'], sqlserver: ['$ACTION', '$IDENTITY', '$ROWGUID', 'IDENTITYCOL', 'ROWGUIDCOL', '$NODE_ID', '$EDGE_ID', '$FROM_ID', '$TO_ID'], duckdb: ['ROWID'], cockroach: ['ROWID'] };
const OF_ROUTINE = { postgresql: /^(?:FOUND|TG_(?:NAME|WHEN|LEVEL|OP|RELID|RELNAME|TABLE_NAME|TABLE_SCHEMA|NARGS|ARGV|EVENT|TAG)|SQLSTATE|SQLERRM)$/u, oracle: /^(?:SQLCODE|SQLERRM|INSERTING|UPDATING|DELETING|SQL)$/u };
// Words that stand where a name could, but are none.
const words = text => new Set(text.split(' ')), OF_MYSQL = 'INT INTEGER DEC DECIMAL NUMERIC BIGINT SMALLINT TINYINT MEDIUMINT FLOAT DOUBLE REAL VARCHAR BINARY VARBINARY BLOB TINYBLOB MEDIUMBLOB LONGBLOB TINYTEXT MEDIUMTEXT LONGTEXT ' +
  'CHARACTER UNSIGNED ZEROFILL KEY INTERVAL USAGE DUAL DIV XOR RLIKE REGEXP EXPLAIN DESCRIBE ANALYZE IGNORE';
const WORDS = {
  mysql: words(`${OF_MYSQL} GROUPS SYSTEM GENERATED STORED VIRTUAL`), mariadb: words(`${OF_MYSQL} OFFSET MATCH`), sqlite: words('BINARY PI ESCAPE REGEXP'), postgresql: words('BINARY OFFSET ANALYZE INITIALLY'), h2: words('INTERVAL ARRAY DATABASE'),
  sqlserver: words('TRUE FALSE DOUBLE KEY CURRENT DATABASE FILE PERCENT ROWCOUNT ESCAPE PLAN'),
  oracle: words('LONG CHAR DATE DECIMAL FLOAT INTEGER NUMBER RAW SMALLINT UUID VARCHAR VARCHAR2 COMMENT COUNT SIZE CURRENT FILE FIRST LAST MODE ONLINE SESSION SHARE START PRIOR IMMEDIATE EXCLUSIVE')
};
// Dialects whose names go on into a value: table.column.field, record.field.field.
const HAS_FIELDS = new Set(['postgresql', 'cockroach', 'oracle']);
// The columns of functions of the server.
const EACH = 'key value', TREE = 'key value type atom id parent fullkey path json root';
const FUNCTION_COLUMNS = { postgresql: { JSON_EACH: EACH, JSONB_EACH: EACH, JSON_EACH_TEXT: EACH, JSONB_EACH_TEXT: EACH }, sqlite: { JSON_EACH: TREE, JSON_TREE: TREE, JSONB_EACH: TREE, JSONB_TREE: TREE }, sqlserver: { STRING_SPLIT: 'value ordinal', OPENJSON: 'key value type' } };
// The exceptions that every block of Oracle knows.
const EXCEPTIONS = /^(?:ACCESS_INTO_NULL|CASE_NOT_FOUND|COLLECTION_IS_NULL|CURSOR_ALREADY_OPEN|DUP_VAL_ON_INDEX|INVALID_CURSOR|INVALID_NUMBER|LOGIN_DENIED|NO_DATA_FOUND|NO_DATA_NEEDED|NOT_LOGGED_ON|OTHERS|PROGRAM_ERROR|ROWTYPE_MISMATCH|SELF_IS_NULL|STORAGE_ERROR|SUBSCRIPT_BEYOND_COUNT|SUBSCRIPT_OUTSIDE_LIMIT|SYS_INVALID_ROWID|TIMEOUT_ON_RESOURCE|TOO_MANY_ROWS|VALUE_ERROR|ZERO_DIVIDE)$/u;
// Names that begin like this belong to the packages of Oracle.
const PACKAGE = /^(?:(?:DBMS|UTL|CTX|APEX|OWA|SDO|XDB|ORDS)_\w+|DBMS\w+|HTP|HTF|OWA|SYS|STANDARD|MDSYS|CTXSYS|XDB)$/u;
// Types that FAMILIES does not have, for they are no plain values. What is in none of the lists is unknown only where no database was read.
const TYPES = {
  postgresql: ('"char" MONEY INET CIDR MACADDR MACADDR8 POINT LINE LSEG BOX PATH POLYGON CIRCLE TSVECTOR TSQUERY JSONPATH INT4RANGE INT8RANGE NUMRANGE TSRANGE TSTZRANGE DATERANGE INT4MULTIRANGE INT8MULTIRANGE NUMMULTIRANGE TSMULTIRANGE TSTZMULTIRANGE DATEMULTIRANGE REGCLASS REGPROC REGTYPE REGPROCEDURE REGNAMESPACE REGROLE ' +
    'REGCONFIG REGOPER REGCOLLATION REGDICTIONARY REGOPERATOR PG_LSN XID XID8 CID TID TXID_SNAPSHOT PG_SNAPSHOT INT2VECTOR OIDVECTOR PG_NODE_TREE ACLITEM REFCURSOR GEOMETRY GEOGRAPHY ANYELEMENT ANYARRAY ANYNONARRAY ANYENUM ANYRANGE ANYMULTIRANGE ANYCOMPATIBLE ANYCOMPATIBLEARRAY ANYCOMPATIBLENONARRAY ANYCOMPATIBLERANGE ' +
    'ANYCOMPATIBLEMULTIRANGE ANY INTERNAL CSTRING RECORD TRIGGER EVENT_TRIGGER VOID LANGUAGE_HANDLER FDW_HANDLER INDEX_AM_HANDLER TABLE_AM_HANDLER TSM_HANDLER PG_DDL_COMMAND UNKNOWN').split(' '),
  sqlserver: 'SQL_VARIANT HIERARCHYID GEOGRAPHY GEOMETRY VECTOR CURSOR TABLE'.split(' '),
  // The last ones are types for parameters, of its package STANDARD.
  oracle: ('ROWID UROWID VECTOR SELF REF.CURSOR MLSLABEL SIGNTYPE SIMPLE_FLOAT SIMPLE_DOUBLE TIME_UNCONSTRAINED TIME_TZ_UNCONSTRAINED TIMESTAMP_UNCONSTRAINED TIMESTAMP_TZ_UNCONSTRAINED TIMESTAMP_LTZ_UNCONSTRAINED ' +
    'YMINTERVAL_UNCONSTRAINED DSINTERVAL_UNCONSTRAINED').split(' ').map(name => name.replace('.', ' '))
};
const NOT_THERE = { postgresql: /^(?:DATETIME|DATETIME2|NUMBER|STRING|TINYINT|MEDIUMINT|VARCHAR2|NVARCHAR2?|NCLOB|CLOB|BLOB|SYSNAME|CITEXT|YEAR|IMAGE|VARBINARY|FIXED|UNSIGNED|SIGNED)$/u, sqlserver: /^(?:BOOL(?:EAN)?|N?VARCHAR2|NUMBER|STRING|(?:BIG|SMALL)?SERIAL\d?|CLOB|NCLOB|BLOB|BYTEA|JSONB|UUID|INTERVAL|MEDIUMINT|YEAR|OID|RAW|LONG|ENUM|NAME|CITEXT)$/u };
// Functions whose first arguments are no values: a table with its columns, or a sequence.
const NAMES_A_THING = { sqlserver: /^(?:CONTAINSTABLE|FREETEXTTABLE|SEMANTIC\w+TABLE)$/u, mariadb: /^(?:NEXTVAL|LASTVAL|SETVAL)$/u };
/** The call that a node is an argument of, alone or in a list in parentheses. */
function callAround(node) { let up = node.parent; while (up?.kind === 'tuple' || up?.kind === 'paren') up = up.parent; return up?.kind === 'call' ? up : undefined; }
const CHANGES = new Set(['insert', 'update', 'delete', 'merge']);
const NOTHING = { columns: [], isOpen: true };

class Scopes {
  #model; #composites; #relations = new Map(); #outputs = new Map(); #inside = new Map(); #declared = new WeakMap(); #batches = new Map(); #alone; #broken; #half = new Map();
  constructor(model) { this.#model = model; this.#composites = new Composites(model, { variable: (...given) => this.variable(...given), resolve: node => this.resolve(node), relation: (props, read) => new Relation(props, read), defined: definitions => this.#defined(definitions) }); }
  /** What a value with parts is made of, and the definitions of its types: see model/composites.js. */
  get composites() { return this.#composites; }

  // ---- Relations

  /** The relations a FROM clause, a join or one table gives, in the order of the text. */
  relationsIn(node) {
    if (!node) return []; const known = this.#inside.get(node); if (known) return known; let found;
    if (node.kind === 'from') found = node.items.flatMap(item => this.relationsIn(item)); else if (node.kind === 'join') found = [...this.relationsIn(node.left), ...this.relationsIn(node.right)]; else if (node.kind === 'nested' && !node.alias) found = this.relationsIn(node.inner); else found = [this.relationOf(node)]; this.#inside.set(node, found); return found;
  }
  /** Of the columns with one name those that stay apart: USING and NATURAL make one of two. */
  #apart(node, key, found) {
    switch (node?.kind) {
      case undefined: return found; case 'from': return node.items.flatMap(item => this.#apart(item, key, found)); case 'nested': return node.alias ? found.filter(({ relation }) => relation === this.relationOf(node)) : this.#apart(node.inner, key, found);
      case 'join': { const left = this.#apart(node.left, key, found), right = this.#apart(node.right, key, found); return left.length && right.length && (node.natural || this.#isJoinedBy(node, key)) ? left : [...left, ...right]; }
      default: return found.filter(({ relation }) => relation === this.relationOf(node));
    }
  }
  #isJoinedBy(join, key) { return Boolean(join.using?.some(({ parts }) => this.#model.key(parts.at(-1)) === key)); }
  /** Whether a USING outside of parentheses has the name. The original then takes it for one column, whatever else has it, but not in H2. */
  #isUsed(node, key) { return this.#model.dialect !== 'h2' && (node?.kind === 'from' ? node.items.some(item => this.#isUsed(item, key)) : node?.kind === 'join' && (this.#isJoinedBy(node, key) || this.#isUsed(node.left, key) || this.#isUsed(node.right, key))); }
  /** Columns that USING and NATURAL make one of two. */
  #merged(node, found = new Set()) {
    if (node?.kind === 'from') for (const item of node.items) this.#merged(item, found); else if (node?.kind === 'nested') this.#merged(node.inner, found);
    else if (node?.kind === 'join') { this.#merged(node.left, found); this.#merged(node.right, found); for (const { parts } of node.using ?? []) found.add(this.#model.key(parts.at(-1))); if (node.natural) { const right = new Set(this.relationsIn(node.right).flatMap(relation => relation.columns.map(column => column.key))); for (const relation of this.relationsIn(node.left)) for (const { key } of relation.columns) if (right.has(key)) found.add(key); } } return found;
  }

  relationOf(node) { let found = this.#relations.get(node); if (!found) { this.#relations.set(node, new Relation({ node })); this.#relations.set(node, found = this.#read(node)); } return found; }
  #named(node, props, read) { const model = this.#model, name = node.alias ?? props.token, { token, ...rest } = props; return new Relation({ node, name: name?.value, key: name && model.key(name), alias: node.alias, ...rest }, () => { const { columns, isOpen } = read(); return { columns: renameColumns(model, columns, node.columns?.[0]?.kind === 'column' ? undefined : node.columns), isOpen: isOpen && !(node.columns && columns.length === 0) }; }); }
  #read(node) {
    const model = this.#model;
    switch (node.kind) {
      case 'table': return this.#table(node); case 'derived': return this.#named(node, { source: 'derived' }, () => node.definitions ? this.#defined(node.definitions) : this.columnsOf(node.query));
      case 'nested': return this.#named(node, { source: 'derived' }, () => this.#joined(this.relationsIn(node.inner))); case 'pivot': return this.#named(node, { source: 'pivot' }, () => this.#pivot(node));
      case 'table-function': {
        const name = node.call.parts?.at(-1); return this.#named(node, { source: 'function', token: model.isPostgres ? name : undefined }, () => {
          if (node.definitions ?? node.call.definitions) return this.#defined(node.definitions ?? node.call.definitions); const routine = model.routineOf(node.call)?.node; if (Array.isArray(routine?.returnsTable)) return this.#defined(routine.returnsTable); if (routine?.returnsTable?.columns) return this.#defined(routine.returnsTable.columns);
          if (HAS_FIELDS.has(model.dialect)) { const isTable = model.dialect === 'oracle' && name?.upper === 'TABLE' && node.call.items?.length === 1, rows = isTable ? this.#composites.rowsOf(node.call.items[0]) : this.#composites.of(node.call)?.row; if (rows?.type) return { columns: [new Column('COLUMN_VALUE', 'COLUMN_VALUE', {}, rows.type)], isOpen: false }; if (rows) return rows; }
          // A function that gives one value: its column has the name of the alias.
          const word = name?.quoted ? '' : name?.upper ?? '', own = node.alias ?? name; if (model.isPostgres && own && /^JSONB?_ARRAY_ELEMENTS(?:_TEXT)?$/u.test(word)) return { columns: [new Column('value', 'value', { nullable: undefined }), ...node.call.isCounted ? [new Column('ordinality', 'ordinality', { nullable: undefined })] : []], isOpen: false };
          if (model.isPostgres && own && (word === 'GENERATE_SERIES' || word === 'UNNEST' && node.call.items?.length === 1 || /^(?:REGEXP_SPLIT_TO_TABLE|STRING_TO_TABLE|JSONB?_OBJECT_KEYS)$/u.test(word))) return { columns: [new Column(own.value, model.key(own), { nullable: undefined }), ...node.call.isCounted ? [new Column('ordinality', 'ordinality', { nullable: undefined })] : []], isOpen: false };
          const known = FUNCTION_COLUMNS[model.dialect]?.[word]; return known && !name?.quoted ? { columns: known.split(' ').map(text => new Column(text, model.keyOf(text), {})), isOpen: false } : NOTHING;
        });
      }
      default: return new Relation({ node });
    }
  }
  #defined(definitions) { return { columns: definitions.filter(item => item.name).map(item => definedColumn(item.constraints ? item : { ...item, constraints: [] }, this.#model)), isOpen: false }; }
  #joined(relations) { const columns = []; for (const relation of relations) for (const column of relation.columns) if (!columns.some(same => same.key === column.key)) columns.push(column); return { columns, isOpen: relations.some(relation => relation.isOpen) }; }
  #pivot(node) {
    const model = this.#model, source = this.#joined(this.relationsIn(node.source)); if (!node.values) return NOTHING; const used = new Set(), use = part => model.walk(part, item => { if (item.kind === 'name') used.add(model.key(item.parts.at(-1))); }), isMade = !node.isUnpivot; if (isMade) for (const value of node.values) use(value); if (isMade) use(node.over); else for (const item of node.names) use(item);
    const columns = source.columns.filter(column => !used.has(column.key)), add = token => token && columns.push(new Column(token.value, model.key(token), {})); let isOpen = source.isOpen;
    // The names it makes: those behind IN, or for UNPIVOT the value and the name.
    if (isMade) for (const { alias, expression } of node.names ?? []) {
      // Oracle: a_total for IN ('x' AS a) with SUM (…) AS total. A constant without an alias is a name with its marks: 'x'_total.
      const word = alias?.value ?? (expression.kind === 'name' ? undefined : model.textOf(expression)); if (model.dialect === 'oracle' && word !== undefined) { if (alias && node.values.every(value => value.alias)) add(alias); for (const { alias: own } of node.values) { const text = (alias ? model.key(alias) : word) + (own ? '_' + model.key(own) : ''); columns.push(new Column(text, text, {})); } }
      else if (alias) add(alias); else if (expression.kind === 'name' && node.values.length === 1 && !node.values[0].alias) add(expression.parts.at(-1)); else isOpen = true;
    } else for (const part of [...node.values.map(item => item.expression), node.over]) { if (part.kind === 'name') add(part.parts[0]); else isOpen = true; }
    return { columns, isOpen };
  }

  #table(node) {
    const model = this.#model, { parts } = node, name = parts.at(-1), key = model.key(name), own = { token: name, schemaKey: !node.alias && parts.length > 1 ? model.key(parts.at(-2)) : undefined };
    if (name.kind === 'variable') { const definition = this.variable(node, key); return this.#named(node, { ...own, source: 'table', definition, isUnknown: !definition && model.dialect === 'sqlserver' && !this.#isHalfRead(node) || undefined }, () => definition?.table ? this.#defined(definition.table.columns) : this.#composites.ofType(definition?.type)?.row ?? NOTHING); }
    if (parts.length === 1) {
      // The first name in UPDATE t … FROM a t and DELETE t FROM a t is an alias of the clause behind it.
      const statement = this.#changeOf(node); if (statement) { const other = this.relationsIn(statement.kind === 'delete' && statement.targets ? statement.target : statement.from).find(relation => relation.key === key); if (other) return other; if (model.isMysql && statement.targets) return this.#named(node, { ...own, source: 'table', isUnknown: true }, () => NOTHING); }
      const cte = this.cte(node, key); if (cte) return this.#named(node, { ...own, source: 'cte', cte }, () => this.#cteColumns(cte));
      const row = this.#transition(node, key); if (row) return this.#named(node, { ...own, source: 'row' }, () => row);
    }
    if (node.isRemote) return this.#named(node, { ...own, source: 'table' }, () => NOTHING);
    const table = model.schema.find(parts, node); if (!table && parts.length === 1 && /^dual$/iu.test(name.value) && !['sqlite', 'postgresql', 'sqlserver'].includes(model.dialect)) return this.#named(node, { ...own, source: 'table' }, () => ({ columns: model.dialect === 'oracle' ? [new Column('DUMMY', 'DUMMY', {}, new SqlType('VARCHAR2', 'text', { length: 1 }))] : [], isOpen: false }));
    return this.#named(node, { ...own, source: 'table', table: table ?? undefined, isUnknown: table === null || undefined, isVariable: table === null && parts.length === 1 && Boolean(this.variable(node, key)) || undefined }, () => table ? { columns: table.columns.filter(column => column.until === undefined || node.start < column.until), isOpen: table.isOpen } : NOTHING);
  }
  /** The UPDATE or DELETE whose first name a table node is, where another clause holds the tables. */
  #changeOf(node) { let now = node.parent, child = node; while (now && (now.kind === 'join' || now.kind === 'nested')) { child = now; now = now.parent; } if (now?.kind !== 'from') return undefined; child = now; now = now.parent; return now?.kind === 'delete' && now.targets === child || now?.kind === 'update' && now.target === child && now.from && this.#model.dialect === 'sqlserver' ? now : undefined; }
  /** inserted and deleted in a trigger of SQL Server, and what REFERENCING calls a table elsewhere. */
  #transition(node, key) {
    const trigger = this.#model.ancestor(node, 'create-trigger'); if (!trigger?.table) return undefined; const { names } = trigger;
    // SELECT id FROM old is wrong in MySQL and SQLite, but the original takes it.
    if ((this.#model.isMysql || this.#model.dialect === 'sqlite') && (key === 'new' || key === 'old')) return NOTHING;
    return this.#model.dialect === 'sqlserver' ? key === 'inserted' || key === 'deleted' ? this.relationOf(trigger.table) : undefined : names && Object.values(names).some(name => this.#model.keyOf(name) === key) ? this.relationOf(trigger.table) : undefined;
  }

  /** The query a WITH gives a name to, as a table node sees it. */
  cte(node, key) {
    const { dialect } = this.#model, isFree = !['postgresql', 'cockroach', 'mysql', 'mariadb', 'h2'].includes(dialect);
    for (let child = node, up = node.parent, item; up; child = up, up = up.parent) {
      if (child.kind === 'cte') item = child; const clause = up.with; if (!clause || up.kind === 'with') continue; const list = clause.items.filter(other => other.kind === 'cte');
      // Inside the clause those before it count, and with RECURSIVE or in SQLite all.
      const seen = child !== clause || clause.recursive || dialect === 'sqlite' ? list : list.slice(0, list.indexOf(item) + (isFree ? 1 : 0)), found = seen.find(other => this.#model.key(other.name) === key); if (found) return found;
    } return undefined;
  }
  // Only PostgreSQL lets the names stop before the columns do. SEARCH and CYCLE add columns.
  #cteColumns(cte) {
    const model = this.#model, { columns, isOpen } = this.columnsOf(cte.query), named = renameColumns(model, columns, cte.columns), made = (cte.made ?? []).map(name => new Column(name.value, model.key(name), { node: name }));
    return { columns: [...cte.columns && !model.isPostgres ? named.slice(0, cte.columns.length) : named, ...made], isOpen: isOpen && !(cte.columns && !columns.length) };
  }

  // ---- The columns of a query

  /** { columns, isOpen } of a query, or of a statement with RETURNING. A column without a name has no key. */
  columnsOf(node) { let found = this.#outputs.get(node); if (!found) { this.#outputs.set(node, NOTHING); this.#outputs.set(node, found = this.#outputOf(node)); } return found; }
  #outputOf(node) {
    const model = this.#model;
    switch (node?.kind) {
      case 'query': return this.columnsOf(node.body); case 'group': return this.columnsOf(node.query); case 'union': return this.columnsOf(node.left); case 'table-query': return this.#joined(this.relationsIn(node.table));
      case 'values': { const names = { postgresql: 'column', cockroach: 'column', sqlite: 'column', mysql: 'column_', mariadb: 'column_', h2: 'C' }[model.dialect]; return { columns: node.rows[0].items.map((expression, at) => { const name = names && names + (names === 'column_' ? at : at + 1); return new Column(name, name && model.keyOf(name), { expression }, () => model.typeOf(expression)); }), isOpen: false }; }
      case 'select': return this.#items(node.items, () => this.relationsIn(node.from), this.#merged(node.from)); case 'insert': case 'update': case 'delete': case 'merge': return node.returning ? this.#items(node.returning.items, () => this.#changed(node), new Set()) : NOTHING; default: return NOTHING;
    }
  }
  #items(items, relations, merged) {
    const model = this.#model, columns = []; let isOpen = false;
    for (const item of items) {
      const { expression } = item; if (item.target) continue;
      if (expression.kind === 'star') {
        if (expression.of) { isOpen = true; continue; } let from = relations(); if (expression.parts.length) { const found = this.resolve(expression); from = found.relation ? [found.relation] : []; if (!from.length) isOpen = true; }
        const once = new Set(); for (const relation of from) { if (relation.isOpen) isOpen = true; for (const column of relation.columns) { if (column.isHidden || merged.has(column.key) && once.has(column.key) || column.since > item.start) continue; once.add(column.key); columns.push(column.as({ item, relation })); } } continue;
      }
      const token = item.alias ?? this.#nameOf(expression), text = token ? undefined : this.#textName(expression); columns.push(new Column(token?.value ?? text, token ? model.key(token) : text && (model.dialect === 'oracle' ? text : model.keyOf(text)), { item, expression, isNamed: Boolean(item.alias) }, () => model.typeOf(expression)));
    }
    return { columns, isOpen };
  }
  /** Without a name a column has that of its expression, as it is written, in these dialects. */
  #textName(node) { const text = this.#model.textOf(node); switch (this.#model.dialect) { case 'mysql': case 'mariadb': return node.kind === 'string' && !node.prefix ? node.token.value : text; case 'sqlite': return text; case 'oracle': return text.replace(/\s+/gu, '').toUpperCase(); case 'h2': return text.toUpperCase(); default: return undefined; } }
  /** The name a column has without an alias. Only PostgreSQL names a call and a cast. */
  #nameOf(node) {
    switch (node.kind) { case 'name': return node.parts.at(-1); case 'paren': return this.#nameOf(node.value); case 'field': return node.name; case 'cast': return this.#model.isPostgres ? this.#nameOf(node.value) ?? node.type?.parts?.at(-1) : undefined; case 'call': return this.#model.isPostgres ? node.parts.at(-1) : undefined; default: return undefined; }
  }

  // ---- Levels

  /** The tables a statement changes, with those it reads. */
  #changed(node) {
    switch (node.kind) { case 'insert': return this.relationsIn(node.target); case 'update': return this.#model.dialect === 'sqlserver' && node.from ? [...new Set([...this.relationsIn(node.target), ...this.relationsIn(node.from)])] : [...this.relationsIn(node.target), ...this.relationsIn(node.from)]; case 'delete': return [...this.relationsIn(node.target), ...this.relationsIn(node.using)]; default: return [...this.relationsIn(node.target), ...this.#sourceOf(node)]; }
  }
  // H2 finds the columns of the source of a MERGE only by its name.
  #sourceOf(merge) { const found = this.relationsIn(merge.source?.kind === 'query' ? undefined : merge.source); return this.#model.dialect === 'h2' ? found.map(relation => relation.source === 'derived' || relation.source === 'table' || relation.source === 'cte' ? qualified(relation) : relation) : found; }
  #alike(relation, name) { const key = this.#model.keyOf(name); return new Relation({ node: relation.node, name, key, source: 'row', of: relation, onlyQualified: true }, () => relation); }

  /** What a place sees, the nearest first: { relations, select, clause, node }. Of a relation that is onlyQualified the columns count only with its name before them. */
  levels(node) {
    const found = [], add = (relations, at, props) => { if (relations.length || props) found.push({ relations, node: at, ...props }); }, { dialect } = this.#model;
    // What a derived table sees of the tables before it: all with LATERAL. Without it the original still finds their columns by the whole name.
    let sees; const before = relations => sees === 'all' ? relations : relations.map(qualified);
    for (let child = node, up = node.parent; up; child = up, up = up.parent) switch (up.kind) {
      case 'derived': sees = up.lateral ? 'all' : 'names'; break; case 'table-function': sees = 'all'; break;
      case 'join': if (child === up.on) add([...this.relationsIn(up.left), ...this.relationsIn(up.right)], up); else if (child === up.right && (sees || up.type === 'APPLY')) { if (up.type === 'APPLY') sees = 'all'; add(before(this.relationsIn(up.left)), up); } break;
      case 'from': if (sees) add(before(up.items.slice(0, Math.max(0, up.items.indexOf(child))).flatMap(item => this.relationsIn(item))), up); sees = undefined; break;
      case 'pivot': if (child !== up.source) add(this.relationsIn(up.source), up); break;
      case 'select': if (child !== up.from) add(this.relationsIn(up.from), up, { select: up, clause: child === up.where ? 'where' : child === up.group ? 'group' : child === up.having || child === up.qualify ? 'having' : up.items.includes(child) ? 'items' : 'other' }); break;
      case 'query': {
        if (up.locking?.includes(child)) { let { body } = up; while (body?.kind === 'group') ({ body } = body.query); if (body?.kind === 'select') add(this.relationsIn(body.from), up); break; } if (child !== up.order && !up.limits?.includes(child)) break; let { body } = up; while (body?.kind === 'group') ({ body } = body.query); if (body?.kind === 'select') { add(this.relationsIn(body.from), up, { select: body, clause: 'order' }); break; }
        // Behind UNION only the names of the first branch count.
        add([], up, { outputs: this.columnsOf(up), clause: 'order' }); break;
      }
      case 'insert': {
        const target = this.relationsIn(up.target); if (up.rows?.includes(child) || up.sets?.includes(child)) add(target, up); else if (child === up.duplicate) { const { newRow } = up, source = up.source?.body?.kind === 'select' ? this.relationsIn(up.source.body.from) : []; add([...target, ...source, ...newRow ? [new Relation({ node: up, name: newRow.value, key: this.#model.key(newRow), source: 'row' }, () => this.#newRow(up, target[0]))] : []], up); }
        else if (up.conflict?.includes(child)) add([...target, this.#alike(target[0], 'excluded'), ...dialect === 'sqlite' && up.target.alias ? [this.#alike(target[0], up.target.parts.at(-1).value)] : []], up); else if (child === up.returning) add(this.#ofOutput(up, target), up); break;
      }
      case 'update': case 'delete': case 'merge':
        // No server lets the source of a MERGE see its target, but the original does.
        if (up.kind === 'merge' && child === up.source) { add(this.relationsIn(up.target), up); break; }
        if (child === up.source || child === up.with || child.kind === 'from') break; add(child === up.returning ? this.#ofOutput(up, this.#changed(up)) : this.#changed(up), up); break;
      case 'create-table': case 'table-definition': if (child === up.query) break; add([up.kind === 'create-table' ? this.relationOf(up.target) : new Relation({ node: up, source: 'table' }, () => this.#defined(up.columns))], up); break;
      case 'alter-table': add([this.relationOf(up.target)], up); break; case 'create-index': if (up.table) add([this.relationOf(up.table)], up); break;
      case 'insert-all': if (child !== up.source) add([new Relation({ node: up, source: 'derived' }, () => this.columnsOf(up.source))], up); break; default:
    }
    return found;
  }
  #newRow(insert, target) { const names = insert.columns?.map(column => column.parts.at(-1)); if (!names) return insert.newColumns ? { columns: insert.newColumns.map(name => new Column(name.value, this.#model.key(name), {})), isOpen: true } : target; return { columns: names.map((name, at) => { const own = insert.newColumns?.[at] ?? name, before = target.column(this.#model.key(name)); return before ? before.as({ name: own.value, key: this.#model.key(own) }) : new Column(own.value, this.#model.key(own), {}); }), isOpen: Boolean(insert.newColumns) }; }
  /** With the rows that only OUTPUT and RETURNING have. PostgreSQL calls them old and new, and as in the original nothing is told of their columns. */
  #ofOutput(statement, relations) {
    const [target] = relations; if (statement.returning.isOutput) return [this.#alike(target, 'inserted'), this.#alike(target, 'deleted'), ...relations]; if (!this.#model.isPostgres || !target) return relations;
    return [...relations, ...['old', 'new'].map(name => new Relation({ node: target.node, name, key: name, source: 'row', of: target, onlyQualified: true }, () => ({ columns: target.columns, isOpen: true })))];
  }

  // ---- Names

  /** What a node stands for. See SqlModel.resolve. */
  resolve(node) {
    switch (node.kind) {
      case 'name': { let found = this.#name(node); if (found.is === 'unknown' && node.parts.length > 1 && this.#model.dialect === 'oracle') found = this.#called(node) ?? found; return found.is === 'unknown' && (this.#isHalfDeclared(node, this.#model.key(node.parts[0])) || this.#isOfJoin(node)) ? { is: 'unsure' } : found; } case 'column': return this.#column(node); case 'table': case 'derived': case 'table-function': { const relation = this.relationOf(node); if (relation.node && relation.node !== node && (relation.alias || !relation.isUnknown)) return { is: 'relation', relation };
        // x IN t of SQLite: the original takes the alias of a FROM for a table, too.
        if (relation.isUnknown && node.parent?.kind === 'in') { const other = this.#qualified(node, node.parts); if (other) return { is: 'relation', relation: other }; } return relation.isVariable ? { is: 'unsure' } : relation.isUnknown ? { ...this.#missing(node.parts, 'table'), relation } : relation.source === 'table' && !relation.table && !relation.definition && relation.isOpen ? { is: 'unsure', relation } : { is: 'relation', relation }; }
      case 'star': { if (!node.parts.length) return { is: 'unsure' }; const relation = this.#qualified(node, node.parts) ?? this.#withSchema(node, node.parts); return relation ? { is: 'relation', relation } : this.#isRow(node) || this.#isOfJoin(node) ? { is: 'unsure' } : { is: 'unknown', what: 'table', part: node.parts.length - 1 }; }
      case 'variable': {
        const { value, upper } = node.token; if (value.startsWith('@@')) return { is: 'system' }; const definition = this.variable(node, this.#model.key(node.token)); if (definition) return { is: 'variable', definition }; return this.#model.dialect === 'sqlserver' ? this.#isHalfRead(node) || this.#isHalfDeclared(node, this.#model.key(node.token)) ? { is: 'unsure' } : { is: 'unknown', what: 'variable', part: 0 } : { is: 'variable', isOfSession: true, name: upper };
      }
      case 'parameter': return this.#numbered(node, node.token);
      case 'alter-action': return this.#altered(node); case 'field': return this.#part(this.#composites.of(node.value), node.value, node.name, 0); case 'type': return this.#type(node); default: return { is: 'unsure' };
    }
  }
  /** Whether a declaration of a block around a place, one that is not understood and so perhaps still being typed, has this name. */
  #isHalfDeclared(node, key) {
    for (let up = node.parent; up; up = up.parent) if (up.kind === 'block') {
      let names = this.#half.get(up); if (!names) { this.#half.set(up, names = new Set()); for (const list of [up.declarations, up.body]) for (const { kind, hidden } of list) if (kind === 'unknown' && hidden && (list === up.declarations || hidden[0]?.upper === 'DECLARE')) for (const token of hidden) if (token.kind === 'word' || token.kind === 'name' || token.kind === 'variable') names.add(this.#model.key(token)); }
      if (names.has(key)) return true;
    } return false;
  }
  /** Whether a batch has a statement that is not understood, one that is being typed: it may declare what is missing. */
  #isHalfRead(node) {
    const model = this.#model; if (!this.#broken) { this.#broken = new Set(); for (const { tree, batch } of model.statements) if (!tree) this.#broken.add(batch); } return this.#broken.has(model.statementOf(node).batch);
  }
  /** a JOIN b USING (id) AS j of PostgreSQL: j.id. The original does not know this name and tells so, though the server takes it. */
  #isOfJoin({ parts }) { const model = this.#model; return model.isPostgres && parts.length < 3 && model.all('join').some(({ usingAlias }) => usingAlias && model.same(usingAlias, parts[0])); }
  /** old.* in a trigger, record.* and $1.* of PostgreSQL: a row, but no table. */
  #isRow({ parts, parent }) {
    if (parts.length > 1) return false; if (parts[0].kind === 'parameter') return true; const model = this.#model, node = { kind: 'name', parts, parent, start: parts[0].start, end: parts[0].end };
    return Boolean(this.variable(node, model.key(parts[0]))) || (model.isPostgres ? Boolean(model.routineAround(node)) : model.isMysql && Boolean(model.ancestor(node, 'create-trigger'))) && /^(?:new|old)$/iu.test(parts[0].value);
  }
  /** What is told of a path of names that leads nowhere: its last name is missing, or the schema before it. */
  #missing(parts, what) { return { is: 'unknown', ...this.#model.schema.knowsSchema(parts) ? { what, part: parts.length - 1 } : { what: 'symbol', part: parts.length - 2 } }; }
  /** A part of a value: (row).name, record.name, rows.COUNT. from: the expression or what resolve said of it. */
  #part(shape, from, name, at) {
    if (shape?.row) return this.#in(shape.row, name, at); const model = this.#model; if (shape) return model.dialect === 'oracle' && this.#composites.isMethod(name) ? { is: 'system' } : { is: 'unknown', what: 'column', part: at };
    while (from.kind === 'paren') from = from.value; const found = from.is ? from : from.kind === 'name' ? this.resolve(from) : undefined; if (found?.is === 'unknown' && !from.is) return { is: 'unknown', what: 'column', part: at };
    // A plain value has no parts. In Oracle a text may be JSON, and then it has.
    const type = found?.is === 'column' ? found.column.type : found?.is === 'variable' && found.definition ? model.typeOfVariable(found.definition) : undefined; if (!type || ['other', 'row'].includes(type.family) || ['json', 'xml'].includes(type.family) && !model.isPostgres || found.is === 'column' && model.dialect === 'oracle' && (type.isText || type.family === 'binary')) return { is: 'unsure' }; return { is: 'unknown', what: 'column', part: at };
  }
  /** A longer name whose first parts are not a table: a field of a column or of a record, in the dialects that have them. */
  #deep(node) {
    const model = this.#model, { parts } = node, last = parts.length - 1, knows = () => model.schema.knowsSchema(parts.slice(0, 2)); if (!HAS_FIELDS.has(model.dialect)) return parts.length > 3 || this.#qualified(node, parts.slice(0, -2)) && !['mysql', 'mariadb', 'sqlserver', 'sqlite'].includes(model.dialect) ? { is: 'unsure' } : { is: 'unknown', what: 'symbol', part: knows() ? 1 : 0 };
    const before = this.resolve({ kind: 'name', parts: parts.slice(0, -1), parent: node, start: node.start, end: parts[last - 1].end }); if (before.is === 'unknown') return { is: 'unknown', what: 'symbol', part: parts.length === 3 && before.part === 0 && knows() ? 1 : before.part }; return before.is === 'unsure' ? { is: 'unsure' } : this.#part(this.#composites.ofFound(before), before, parts[last], last);
  }
  /** The type a declaration, a column or a cast names. */
  #type(node) {
    const model = this.#model, { parts, reference } = node, last = parts.length - 1, { schema, dialect } = model;
    if (reference) {
      const isOracle = dialect === 'oracle'; if (reference === 'ROWTYPE') { const found = this.#composites.ofType(node).row; if (!found.isOpen) return { is: 'relation', relation: found }; return !(isOracle && /^dual$/iu.test(parts[last].value)) && schema.find(parts, node) === null && !(isOracle && model.catalog) ? this.#missing(parts, isOracle ? 'symbol' : 'table') : { is: 'unsure' }; }
      const found = this.#composites.referred(node); if (found?.variable) return { is: 'variable', definition: found.variable }; if (found?.column) return { is: 'column', ...found }; if (found) return found.relation.isOpen ? { is: 'unsure', relation: found.relation } : { is: 'unknown', what: isOracle ? 'symbol' : 'column', part: last, relation: found.relation };
      if (last === 0) return { is: 'unknown', what: isOracle ? 'symbol' : 'column', part: 0 }; return schema.find(parts.slice(0, -1), node) === null && !(isOracle && model.catalog) ? this.#missing(parts.slice(0, -1), 'symbol') : { is: 'unsure' };
    }
    const definition = this.#composites.definitionOf(node); if (definition) return { is: 'type', definition }; if (model.isPostgres) { const relation = schema.find(parts, node); if (relation) return { is: 'relation', relation }; if (relation === undefined) return { is: 'unsure' }; }
    const name = node.name || parts.at(-1)?.upper, own = TYPES[model.isPostgres ? 'postgresql' : dialect]; if (last < 1 && (parts[0]?.quoted ? /^(?:char|any|LONG)$/u.test(parts[0].value) || model.isPostgres && name.toUpperCase() !== 'DOUBLE' && FAMILIES.has(name.toUpperCase()) && !NOT_THERE.postgresql.test(name.toUpperCase()) : own?.includes(name) || (FAMILIES.has(name) || FAMILIES.has(parts[0]?.upper)) && !NOT_THERE[dialect]?.test(name))) return { is: 'system' };
    if (dialect === 'sqlserver' && (last < 1 || /^(?:sys|dbo)$/iu.test(parts[0].value)) && (FAMILIES.has(name.toUpperCase()) || own.includes(name.toUpperCase())) && !NOT_THERE.sqlserver.test(name.toUpperCase())) return { is: 'system' };
    // Oracle has hundreds of types in its packages.
    const isInPackage = last === 1 && model.all('package').some(item => !item.isBody && model.same(item.target.parts.at(-1), parts[0])); if (!own || model.catalog && !isInPackage || dialect === 'oracle' && (/^(?:SYS|DBMS|UTL|ANY|JSON|XML|URI|DBURI|HTTP|SDO|ODCI|AQ|ORA)/u.test(name) || last && PACKAGE.test(parts[0].upper)) || last >= 0 && schema.isHalfMade(parts[last])) return { is: 'unsure' }; return isInPackage ? { is: 'unknown', what: 'type', part: last } : this.#missing(parts, 'type');
  }
  #in(relation, name, part) {
    const key = this.#model.key(name), column = relation.column(key); if (column) { const same = relation.source === 'table' ? [column] : relation.columns.filter(item => item.key === key); return same.length > 1 ? { is: 'ambiguous', found: same.map(item => ({ column: item, relation })) } : { is: 'column', column, relation }; } if (this.#isPseudo(name)) return { is: 'system', relation }; return relation.isOpen || mayHave(relation, key) ? { is: 'unsure', relation, part } : { is: 'unknown', what: 'column', part, relation };
  }
  #isPseudo(name, node) { if (name.quoted) return false; if (this.#model.dialect === 'oracle' && /^(?:LEVEL|CONNECT_BY_IS\w+)$/u.test(name.upper)) { for (let up = node?.parent; up; up = up.parent) if (up.kind === 'select' && up.connect) return true; return false; } return PSEUDO[this.#model.dialect]?.includes(name.upper) ?? false; }
  /** The relation that a name before a point means: the nearest, or where several have this name the nearest with the column. */
  #qualified(node, parts, name) {
    const { schema } = this.#model, key = this.#model.key(parts.at(-1)), schemaKey = parts.length > 1 ? this.#model.key(parts.at(-2)) : undefined, columnKey = name && this.#model.key(name); let first;
    // shop.crate.id FROM crate: while nobody has read the database yet, shop may well be the current schema.
    const isIn = relation => { const own = relation.schemaKey ?? relation.table?.schemaKey; return own === undefined && !schema.isCurrentTold || (own ?? schema.defaultSchema) === schemaKey; };
    for (const { relations } of this.levels(node)) for (const relation of relations) if (relation.key === key && (schemaKey === undefined || relation.source === 'table' && !relation.alias && isIn(relation))) { if (!name || relation.column(columnKey)) return relation; first ??= relation; } return first;
  }
  /** The table that app.t before a column or a star names. The original finds it whatever alias it has, and even where no FROM has it. */
  #withSchema(node, parts) {
    const table = parts.length > 1 && this.#model.schema.find(parts, node); return table ? new Relation({ node, name: parts.at(-1).value, key: table.key, source: 'table', table, onlyQualified: true }, () => table) : undefined;
  }
  /** What ORDER BY finds among the columns that its query gives, and GROUP BY and HAVING of MySQL, too. */
  #output(select, clause, key) {
    if (!select?.from || !(clause === 'order' || this.#model.isMysql && (clause === 'group' || clause === 'having'))) return undefined; const same = this.columnsOf(select).columns.filter(column => column.key === key); if (same.length > 1) return { is: 'ambiguous', found: same.map(column => ({ column, relation: column.relation })) }; if (!same.length || clause !== 'order') return undefined;
    const [column] = same, { item } = column; return item.alias ? { is: 'alias', item, column } : item.expression.kind === 'star' ? { is: 'column', column, relation: column.relation } : item.expression.kind === 'name' ? this.resolve(item.expression) : { is: 'alias', item, column };
  }
  /** Whether a name of Oracle can only be a procedure or a function without arguments, which no catalog tells: do_it; and SELECT get_it FROM dual. */
  #isRoutine(node, levels) { return node.parent?.kind === 'call-statement' || levels.length > 0 && levels.every(({ relations }) => relations.every(({ key }) => key === 'DUAL')); }
  /** $1: the first parameter of the function around it. */
  #numbered(node, token) {
    const number = /^\$(\d+)$/u.exec(token.value)?.[1], routine = number && this.#model.ancestor(node, 'create-routine'); if (!routine) return { is: 'unsure' }; const definition = routine.parameters.filter(item => item.mode !== 'OUT')[number - 1]; return definition ? { is: 'variable', definition } : { is: 'unknown', what: 'variable', part: 0 };
  }
  #name(node) {
    const { parts } = node, model = this.#model, name = parts.at(-1); if (parts[0].kind === 'parameter') return model.isPostgres ? this.#numbered(node, parts[0]) : this.#ofTrigger(node, model.keyOf(parts[0].value.slice(1)), name); const { parent } = node;
    if ((parent?.kind === 'open' || parent?.kind === 'fetch' || parent?.kind === 'close' || parent?.kind === 'deallocate') && parent.cursor === node) { const definition = this.variable(node, model.key(name), parts); return definition ? { is: 'variable', definition } : { is: model.isPostgres ? 'unsure' : 'unknown', what: 'cursor', part: parts.length - 1 }; }
    if (parent?.kind === 'handler') { const definition = this.variable(node, model.key(name), parts); return definition?.kind === 'exception-definition' || definition?.kind === 'condition-definition' ? { is: 'variable', definition } : this.#isException(node) ? { is: 'system', what: 'condition' } : { is: 'unknown', what: 'symbol', part: 0 }; }
    // INSERT INTO t VALUES r of Oracle: a whole record. The original says nothing where there is none.
    if (model.dialect === 'oracle' && parent?.kind === 'row' && parent.items[0] === node && parent.start === node.start && !this.variable(node, model.key(name))) return { is: 'unsure' };
    if (parent?.kind === 'raise' && parent.name === node && parts.length === 1) { const definition = this.variable(node, model.key(name)); return definition ? { is: 'variable', definition } : this.#isException(node) ? { is: 'system', what: 'condition' } : { is: 'unknown', what: 'symbol', part: 0 }; }
    if (parent?.kind === 'call-statement' && parent.token?.upper === 'CALL') {
      // CALL x of MySQL without parentheses. The original lets a table pass, too, and says nothing of a name in Oracle.
      if (model.isMysql) return model.catalog || model.schema.routinesNamed(name).length || model.schema.find(parts, node) !== null ? { is: 'unsure' } : this.#missing(parts, 'symbol'); if (model.dialect === 'oracle') return { is: 'unsure' };
    }
    // EXEC do_it of Oracle: the original says nothing where the text has no such procedure.
    if (model.dialect === 'oracle' && parent?.kind === 'call-statement' && !parent.parent && !model.routineOf(parent)) return { is: 'unsure' };
    // PARTITION BY of an outer join: the original sees other tables there from case to case.
    if (parent?.kind === 'join' && parent.partition?.includes(node)) return { is: 'unsure' };
    // FOR UPDATE OF t: a table, but in Oracle a column.
    if (parent?.kind === 'locking' && model.dialect !== 'oracle') { const relation = this.#qualified(node, parts); return relation ? { is: 'relation', relation } : this.cte(node, model.key(name)) ? { is: 'unsure' } : { is: 'unknown', what: 'table', part: parts.length - 1 }; }
    if (parent?.kind === 'pivot' && parent.isUnpivot && parent.over === node || parent?.kind === 'item' && parent.parent?.kind === 'pivot' && parent.parent.isUnpivot && parent.parent.values?.includes(parent)) return { is: 'system', what: 'unpivot' };
    // UPDATE (a) in a trigger of SQL Server asks whether a column was written.
    if (model.dialect === 'sqlserver' && parent?.kind === 'call' && parent.parts?.length === 1 && parent.parts[0].upper === 'UPDATE') { const trigger = model.ancestor(node, 'create-trigger'); return trigger?.table ? this.#in(this.relationOf(trigger.table), name, 0) : { is: 'unsure' }; }
    if (model.dialect === 'sqlite' && parent?.kind === 'call' && parent.parts?.[0].upper === 'RAISE' && parent.items[0] === node) return { is: 'system' }; const things = NAMES_A_THING[model.dialect]; if (things && things.test(callAround(node)?.parts?.at(-1).upper)) return { is: 'unsure' };
    if (isTarget(node)) { const found = this.#ofRoutine(node); if (found) return found; if (parts.length > 2 && HAS_FIELDS.has(model.dialect)) return this.#deep(node); const isSet = parent.kind === 'assign' && model.isMysql; return isSet && parts.length === 1 || model.dialect === 'sqlite' ? { is: 'unsure', what: 'variable' } : { is: 'unknown', what: parts.length > 1 ? 'symbol' : 'variable', part: 0 }; }
    if (parts.length > 1) {
      const relation = this.#qualified(node, parts.slice(0, -1), name) ?? this.#withSchema(node, parts.slice(0, -1)); if (relation) return model.dialect === 'oracle' && name.upper === 'COUNT' && !relation.column('COUNT') ? { is: 'unsure', relation } : this.#in(relation, name, parts.length - 1); const found = this.#ofRoutine(node); if (found) return found; if (['NEXTVAL', 'CURRVAL'].includes(name.upper)) return { is: 'system', what: 'sequence' };
      // The original takes the name of a WITH query for known even where no FROM names it.
      if (parts.length === 2 && this.cte(node, model.key(parts[0]))) return { is: 'unsure' };
      if (parts.length > 2) return this.#deep(node); const isPlain = model.dialect === 'oracle' && model.routineAround(node) && !this.levels(node).length && Boolean(model.catalog || PACKAGE.test(parts[0].upper));
      // A field of a column without the name of its table.
      if (HAS_FIELDS.has(model.dialect) && !isPlain) { const found = this.resolve({ kind: 'name', parts: [parts[0]], parent: node, start: node.start, end: parts[0].end }); if (found.is === 'column') return this.#part(this.#composites.ofFound(found), found, name, 1); }
      // Nobody tells which packages a database has.
      return isPlain || model.dialect === 'oracle' && !parts[0].quoted && (model.catalog || PACKAGE.test(parts[0].upper)) ? { is: 'unsure', what: 'package' } : { is: 'unknown', what: 'symbol', part: 0 };
    }
    const key = model.key(name), levels = this.levels(node), variable = () => this.variable(node, key);
    // SELECT DATE '2026-01-01' where the server has no such value: the column DATE with a text as its alias. The original takes it for a date.
    if ((model.dialect === 'sqlite' || model.dialect === 'sqlserver') && parent?.kind === 'item' && parent.alias?.kind === 'string' && !parent.as && /^(?:DATE|TIME|TIMESTAMP)$/u.test(name.upper)) return { is: 'unsure' };
    let isOuter = false;
    for (const [index, { relations, select, clause, outputs, node: at }] of levels.entries()) {
      isOuter ||= index > 0 && Boolean(levels[index - 1].select); if (outputs) { const column = outputs.columns.find(item => item.key === key); if (column) return column.item ? { is: 'alias', item: column.item, column } : { is: 'column', column }; if (outputs.isOpen) return { is: 'unsure' }; continue; }
      // HAVING without GROUP BY: the original reads no further in SQLite.
      if (clause === 'having' && model.dialect === 'sqlite' && !select.group) return { is: 'unsure' };
      const output = this.#output(select, clause, key); if (output) return output.is === 'ambiguous' ? { ...output, clause, isOuter } : { ...output, isOfResult: true };
      const item = select && aliasSeen(model.dialect, clause) ? select.items.find(other => other.alias && !other.target && model.key(other.alias) === key) : undefined; if (item && clause === 'order') return { is: 'alias', item };
      const found = []; for (const relation of relations) { if (relation.onlyQualified) continue; for (const column of relation.columns) if (column.key === key) found.push({ column, relation }); }
      const from = at.kind === 'join' ? at : select?.from ?? at.from ?? at.target, apart = () => this.#apart(from, key, found);
      if (found.length === 1 || found.length > 1 && (at.kind !== 'select' && at.kind !== 'query' && this.#inChange(at) || this.#isUsed(from, key) || apart().length < 2)) return { is: 'column', ...found[0], alias: item, variable: variable() }; if (found.length) return { is: 'ambiguous', found: apart(), alias: item, from, clause, isOuter }; if (item) return { is: 'alias', item };
      const open = relations.find(relation => !relation.onlyQualified && (relation.isOpen || mayHave(relation, key))); if (open) return this.#isPseudo(name, node) ? { is: 'system' } : { is: 'unsure', relation: open, variable: variable() };
    }
    const found = this.#ofRoutine(node); if (found) return found; if (this.#isPseudo(name, node)) return { is: 'system' };
    // SET character_set_client = utf8mb4: a word that the setting knows.
    if (model.isMysql && parent?.kind === 'assign' && parent.value === node && parent.parent?.kind === 'set' && parent.target.kind === 'name' && parent.target.parts.length === 1 && this.resolve(parent.target).is === 'unsure') return { is: 'unsure' };
    // A whole row: SELECT t FROM t.
    if (model.isPostgres) { const relation = this.#qualified(node, parts); if (relation) return { is: 'relation', relation }; if (this.cte(node, key)) return { is: 'unsure' }; }
    // VALUE (t) and REF (t) of an object table, and the names of a MODEL clause.
    if (model.dialect === 'oracle') { if (node.parent?.kind === 'call' && /^(?:VALUE|REF)$/u.test(node.parent.parts?.[0].upper)) { const relation = this.#qualified(node, parts); if (relation) return { is: 'relation', relation }; } if (levels.some(({ select }) => select?.model)) return { is: 'unsure' }; }
    if (name.upper === 'VALUE' && model.ancestor(node, 'create-type')?.what === 'DOMAIN') return { is: 'system', what: 'value' };
    // The names PIVOT makes, and those of a window.
    if (model.ancestor(node, 'pivot')?.names?.some(item => item.expression === node)) return { is: 'system' };
    if (model.isMysql) { const trigger = model.ancestor(node, 'create-trigger'), column = trigger?.table && this.relationOf(trigger.table).column(key); if (column) return { is: 'column', column, relation: this.relationOf(trigger.table) }; }
    if (model.dialect === 'oracle') { const routine = this.#called(node); if (routine) return routine; if (model.catalog && this.#isRoutine(node, levels)) return { is: 'unsure' }; } if (this.#isHalf(node) || !name.quoted && WORDS[model.dialect]?.has(name.upper) || model.isMysql && this.#isRow(node)) return { is: 'unsure' }; return { is: 'unknown', what: 'column', part: 0 };
  }
  /** What a name of Oracle without parentheses calls: get_it, pack.do_it, shop.get_it, shop.pack.do_it. Undefined where it has nothing to do with a routine or a package that is known. */
  #called(node) {
    const model = this.#model, { schema, catalog } = model, { parts } = node, last = parts.length - 1; if (last > 2) return undefined;
    const made = schema.routinesNamed(parts[last]).filter(({ origin }) => origin === 'file' || !last), routine = made.find(({ origin, node: own }) => origin !== 'file' || schema.means(node, own)); if (routine) return { is: 'routine', routine };
    if (!last) return made.length && catalog ? { is: 'unsure' } : undefined; const own = schema.packagesNamed(model.key(parts[last - 1])); if (!own.length) return undefined;
    // The head of a package may stand only in the database, and then it may have any name.
    if (own.some(isPartial) || catalog && own.every(({ isBody }) => isBody)) return { is: 'unsure' };
    if (!own.some(item => schema.seesPackage(node, item))) return catalog ? { is: 'unsure' } : { is: 'unknown', what: 'symbol', part: last > 1 && schema.knowsSchema(parts.slice(0, last)) ? 1 : 0 };
    const definition = last > 1 ? this.variable(node, model.key(parts[last]), parts.slice(1)) : undefined; return definition ? { is: 'variable', definition } : { is: 'unknown', what: 'column', part: last };
  }
  /** Whether an exception of Oracle is one that nobody declares, or one that may stand in what was not read. Other servers have conditions that nobody lists here. */
  #isException(node) { return this.#model.dialect !== 'oracle' || node.parts.length > 1 || EXCEPTIONS.test(node.parts[0].upper) || this.#isHalf(node); }
  /** Whether a place stands in the body of a package or of a type whose head is only in the database. */
  #isHalf(node) { const model = this.#model; if (model.dialect !== 'oracle' || !model.catalog) return false; const owner = model.ancestor(node, 'package', 'create-type'); return Boolean(owner?.isBody) && !(owner.kind === 'package' ? model.all('package').some(item => !item.isBody && model.same(item.target.parts.at(-1), owner.target.parts.at(-1))) : model.schema.typeNamed(owner.target.parts)); }

  /** Whether a level belongs to a statement that changes a table. The original takes the first column there where several have the name. */
  #inChange(at) { for (let up = at; up; up = up.parent) { if (up.kind === 'select') return false; if (CHANGES.has(up.kind)) return true; } return false; }

  /** The column that an ALTER TABLE changes, drops or renames, one that an earlier ALTER has dropped too. */
  #altered(node) {
    const name = node.name ?? node.column?.name, { target } = node.parent; if (node.what !== 'COLUMN' || node.word === 'ADD' || !name || target?.kind !== 'table') return { is: 'unsure' };
    const relation = this.relationOf(target), key = this.#model.key(name), column = relation.table?.columns.find(item => item.key === key); return column ? { is: 'column', column, relation } : relation.isOpen || mayHave(relation, key) ? { is: 'unsure', relation } : { is: 'unknown', what: 'column', part: 0, relation };
  }
  /** Columns that are written, or that a definition names: they belong to one table. */
  #column(node) {
    const model = this.#model, { parts } = node, name = parts.at(-1); let up = node.parent, child = node; while (up && (up.kind === 'tuple' || up.kind === 'set-column')) { child = up; up = up.parent; } let relations, isUsing = false, isMerge = false;
    switch (up?.kind) {
      case 'insert': case 'insert-branch': relations = this.relationsIn(up.target); break; case 'update': relations = this.relationsIn(up.target); break; case 'merge': relations = this.relationsIn(up.target); break; case 'merge-branch': relations = this.relationsIn(up.parent.target); isMerge = true; break; case 'join': relations = [...this.relationsIn(up.left), ...this.relationsIn(up.right)]; isUsing = true; break; case 'conflict': case 'duplicate': relations = this.relationsIn(up.parent.target); break; case 'returning': relations = up.table ? this.relationsIn(up.table) : []; break;
      case 'constraint': { if (up.references?.includes(child)) { relations = [this.relationOf(up.table)]; break; } let owner = up.parent; while (owner && !['create-table', 'alter-table', 'table-definition', 'variable-definition'].includes(owner.kind)) owner = owner.parent; relations = owner?.kind === 'table-definition' ? [new Relation({ node: owner, source: 'table' }, () => this.#defined(owner.columns))] : owner?.target ? [this.relationOf(owner.target)] : []; break; }
      case 'create-index': case 'create-trigger': relations = up.table ? [this.relationOf(up.table)] : []; break; case 'alter-action': relations = [this.relationOf(up.parent.target)]; break; default: return { is: 'unsure' };
    }
    if (model.dialect === 'oracle' && up.kind === 'update' && parts.length === 1 && name.upper === 'ROW') return { is: 'system' };
    if (parts.length > 1 && model.isPostgres && up.kind === 'insert') return { is: 'unsure' };
    // UPDATE t SET home.street = 'x' of PostgreSQL: a column and a part of it, never a table and its column. Within MERGE the original takes the table, too.
    if (parts.length > 1 && model.isPostgres && child.kind === 'set-column' && !(isMerge && relations.some(relation => relation.key === model.key(parts[0])))) {
      const [relation] = relations, key = model.key(parts[0]), column = relation?.column(key); if (!column) return !relation || relation.isOpen || mayHave(relation, key) ? { is: 'unsure' } : { is: 'unknown', what: 'column', part: 0 };
      const found = { is: 'column', column, relation }; return parts.length > 2 ? { is: 'unsure' } : this.#part(this.#composites.ofFound(found), found, name, 1);
    }
    if (parts.length > 1) { const relation = relations.find(item => item.key === model.key(parts.at(-2)));
      // UPDATE t SET doc.write ('x', 0, 1), place.Lat = 3: a method or a part of the column.
      if (!relation && model.dialect === 'sqlserver' && up.kind === 'update' && relations.some(item => item.isOpen || item.column(model.key(parts.at(-2))))) return { is: 'unsure' }; return relation ? this.#in(relation, name, parts.length - 1) : { is: 'unknown', what: 'symbol', part: parts.length - 2 }; }
    const key = model.key(name), found = relations.flatMap(relation => relation.columns.filter(column => column.key === key).map(column => ({ column, relation }))); if (found.length === 1 || found.length && (isUsing || up.kind === 'update')) return { is: 'column', ...found[0] }; if (found.length) return { is: 'ambiguous', found };
    // The original finds the columns of the source there too.
    if (isMerge && this.#sourceOf(up.parent).some(relation => relation.column(key) || relation.isOpen && !relation.isUnknown)) return { is: 'unsure' }; const open = relations.find(relation => relation.isOpen || mayHave(relation, key));
    // ALTER TABLE t ADD a int, RENAME COLUMN b TO c, ADD INDEX (a, c)
    if (model.ancestor(node, 'alter-table')?.actions.some(({ what, column, to }) => { const made = what === 'COLUMN' && (to ?? column?.name); return made && model.key(made) === key; })) return { is: 'unsure' };
    return open || !relations.length || isUsing && model.dialect === 'h2' ? { is: 'unsure', relation: open } : this.#isPseudo(name) ? { is: 'system' } : { is: 'unknown', what: 'column', part: 0, relation: relations[0] };
  }

  // ---- Routines

  /** :new.x of Oracle, new.x elsewhere. */
  #ofTrigger(node, key, name) {
    const model = this.#model, trigger = model.ancestor(node, 'create-trigger'); if (!trigger?.table || trigger.isNested) return { is: 'unsure' }; const names = ['new', 'old'].map(word => trigger.names?.[word.toUpperCase()] ?? word).map(word => model.keyOf(model.dialect === 'oracle' ? word.toUpperCase() : word)); return names.includes(model.dialect === 'oracle' ? key.toUpperCase() : key) ? this.#in(this.relationOf(trigger.table), name, 1) : { is: 'unsure' };
  }
  /** A variable, a field of a record, a parameter with the name of its routine, or a word that only a routine knows. */
  #ofRoutine(node) {
    const model = this.#model, { parts } = node, name = parts.at(-1), first = model.key(parts[0]);
    if (parts.length === 1) { const definition = this.variable(node, first); if (definition) return { is: 'variable', definition }; if (model.isPostgres && ['new', 'old'].includes(first) && model.routineAround(node)) return { is: 'system' }; return !name.quoted && (model.routineAround(node) || model.ancestor(node, 'block')) && OF_ROUTINE[model.dialect]?.test(name.upper) && (model.dialect !== 'postgresql' || !name.upper.startsWith('SQL') || model.ancestor(node, 'handler')) ? { is: 'system' } : undefined; }
    if (parts.length === 2) {
      const trigger = model.ancestor(node, 'create-trigger'); if (trigger && model.dialect !== 'oracle') { const found = this.#ofTrigger(node, first, name); if (found.is !== 'unsure' || ['new', 'old'].includes(first)) return found; }
      // The WHEN of a trigger of Oracle writes new.a without the colon.
      if (trigger?.condition && model.dialect === 'oracle' && node.start >= trigger.condition.start && node.end <= trigger.condition.end) return this.#ofTrigger(node, first, name);
      // A parameter may have the name of its routine: h.b is the parameter b there.
      const record = this.variable(node, first); if (record?.kind === 'parameter-definition' && model.isPostgres) { const own = this.variable(node, model.key(name), parts); if (own) return { is: 'variable', definition: own }; } if (record && record.kind !== 'type-definition') { const shape = this.#composites.ofVariable(record); if (node.parent?.kind === 'call-statement' && !shape?.isCollection) return { is: 'unsure' }; return this.#part(shape, { is: 'variable', definition: record }, name, 1); }
      const inner = model.isMysql ? undefined : this.variable(node, model.key(name), parts); if (inner) return { is: 'variable', definition: inner }; if (model.isPostgres && model.ancestor(node, 'create-routine')?.target.parts.at(-1) && model.key(model.ancestor(node, 'create-routine').target.parts.at(-1)) === first) return { is: 'unknown', what: 'column', part: 1 }; if (model.isPostgres && model.routineAround(node) && (first === 'new' || first === 'old')) return { is: 'unsure' };
      if (HAS_FIELDS.has(model.dialect)) for (let up = node.parent; up; up = up.parent) { const label = up.kind === 'block' && labelBefore(up); if (label && model.key(label) === first) return { is: 'unknown', what: 'column', part: 1 }; }
      if (model.isMysql && /^(?:global|session|local|persist)$/iu.test(parts[0].value)) return { is: 'system' }; if (model.all('package').some(item => model.key(item.target.parts.at(-1)) === first)) return { is: 'unknown', what: 'column', part: 1 };
    } return undefined;
  }
  /**
   * The node that defines a variable, a parameter, a cursor or a loop's variable with this name, as a place sees it. path: the whole name where it has more parts:
   * routine.parameter, label.variable, package.constant.
   */
  variable(node, key, path) {
    const model = this.#model, { dialect } = model, server = dialect === 'sqlserver', owner = path?.length > 1 ? model.key(path.at(-2)) : undefined, named = item => item.name !== undefined && model.key(item.name) === key, fits = name => owner === undefined || name !== undefined && model.key(name) === owner;
    for (let child = node, up = node.parent; up; child = up, up = up.parent) {
      let found; switch (up.kind) {
        case 'block': {
          const isLabeled = owner === undefined || fits(labelBefore(up)) || up.parent?.kind === 'create-routine' && dialect === 'oracle' && fits(up.parent.target?.parts.at(-1)); if (!isLabeled) break;
          // PL/pgSQL declares in the order of the text; Oracle and MySQL are read as the original reads them.
          found = this.#under(up.declarations, key)?.find(item => item !== child && (!model.isPostgres || item.start < node.start)); if (!found) found = this.#declaredIn(up.body, key, node); break;
        }
        case 'branch': if (server) found = this.#declaredIn(up.body, key, node); break; case 'if': if (server && up.otherwise?.includes(child)) found = this.#declaredIn(up.otherwise, key, node) ?? up.branches.map(branch => this.#declaredIn(branch.body, key, node)).find(Boolean); break;
        case 'loop': if (up.variable && child !== up.query && child !== up.source && !up.items?.includes(child) && fits(labelBefore(up)) && model.key(up.variable) === key) return up; break;
        case 'cursor-definition': if (owner === undefined || fits(up.name)) found = up.parameters?.find(named); break;
        case 'create-routine': {
          if (!fits(up.target?.parts?.at(-1))) break; found = up.parameters?.find(named) ?? (Array.isArray(up.returnsTable) ? up.returnsTable.find(named) : undefined); if (!found && up.returnVariable && model.key(up.returnVariable) === key) found = { kind: 'variable-definition', name: up.returnVariable, table: up.returnsTable, start: up.returnVariable.start, end: up.returnVariable.end }; break;
        }
        case 'create-type': { if (!up.isBody || owner !== undefined) break; const head = model.schema.typeNamed(up.target.parts); if (key === 'SELF') return head ?? up; found = head && this.#composites.ofDefinition(head)?.row?.column(key)?.definition; break; }
        case 'package': { if (!fits(up.target.parts.at(-1))) break; found = this.#under(up.declarations, key)?.[0]; if (!found && up.isBody) { const own = model.key(up.target.parts.at(-1)); found = model.all('package').find(item => !item.isBody && model.key(item.target.parts.at(-1)) === own)?.declarations; found = found && this.#under(found, key)?.[0]; } break; }
        default:
      }
      if (found) return found;
    }
    if (owner !== undefined && dialect === 'oracle') { const spec = model.all('package').find(item => !item.isBody && model.key(item.target.parts.at(-1)) === owner)?.declarations.find(named); if (spec) return spec; }
    // A script of SQL Server declares without a routine, for the rest of its batch.
    return server && owner === undefined ? this.#declaredIn(this.#batch(model.statementOf(node).batch), key, node) ?? this.#declaredAlone(key) : undefined;
  }
  /** What a list of declarations has under a key. Long routines ask for hundreds of variables. */
  #under(list, key) {
    let known = this.#declared.get(list); if (!known) { this.#declared.set(list, known = new Map()); for (const item of list) if (item.name !== undefined) { const own = this.#model.key(item.name), found = known.get(own); if (found) found.push(item); else known.set(own, [item]); } } return known.get(key);
  }
  /** What a batch declares that holds nothing else: the original knows it everywhere in the text. */
  #declaredAlone(key) {
    if (!this.#alone) { const model = this.#model, counts = new Map(); this.#alone = new Map(); for (const { batch } of model.statements) counts.set(batch, (counts.get(batch) ?? 0) + 1); for (const { tree, batch } of model.statements) if (counts.get(batch) === 1 && (tree?.kind === 'declare' || tree?.kind === 'cursor-definition')) for (const [name, [first]] of this.#declarations([tree])) if (!this.#alone.has(name)) this.#alone.set(name, first); }
    return this.#alone.get(key);
  }
  /** What the statements of a list declare under a key: with DECLARE of MySQL anywhere in the block, with that of SQL Server before the place that asks. */
  #declaredIn(body, key, node) {
    let known = this.#declared.get(body); if (!known) this.#declared.set(body, known = this.#declarations(body)); const found = known.get(key); return this.#model.dialect === 'sqlserver' ? found?.find(item => item.start <= node.start) : found?.[0];
  }
  #declarations(body, known = new Map()) {
    const add = item => { if (!item.name) return; const key = this.#model.key(item.name), list = known.get(key); if (list) list.push(item); else known.set(key, [item]); }, isServer = this.#model.dialect === 'sqlserver';
    for (const item of body) { if (item.kind === 'declare') item.variables.forEach(add); else if (item.kind === 'cursor-definition') add(item); if (isServer) for (const inner of bodiesOf(item)) this.#declarations(inner, known); } return known;
  }
  /** The declarations of a batch that stand in no routine, wherever they are. */
  #batch(batch) {
    if (!this.#batches.size) for (const item of this.#model.all('declare', 'cursor-definition')) if (!this.#model.routineAround(item)) { const own = this.#model.statementOf(item).batch, list = this.#batches.get(own); if (list) list.push(item); else this.#batches.set(own, [item]); }
    let found = this.#batches.get(batch); if (!found) this.#batches.set(batch, found = []); return found;
  }
  /** The label that GOTO, LEAVE, ITERATE and the like go to; GOTO finds it anywhere in its batch or routine, the others only around them. */
  labelOf(node) {
    const model = this.#model; if (!node.label) return undefined; const key = model.key(node.label); if (node.kind !== 'goto') { for (let up = node.parent; up; up = up.parent) { if (up.label && (up.kind === 'loop' || up.kind === 'block') && model.key(up.label) === key) return up; if (up.kind === 'loop' || up.kind === 'block') { const list = up.parent && siblings(up), before = list?.[list.indexOf(up) - 1]; if (before?.kind === 'label' && model.key(before.name) === key) return before; } } return undefined; }
    const owner = model.ancestor(node, 'create-routine', 'create-trigger', 'package') ?? model.statementOf(node).tree, { batch } = model.statementOf(node); return model.all('label').find(label => model.key(label.name) === key && (label.parent ? model.ancestor(label, 'create-routine', 'create-trigger', 'package') === (owner.kind.startsWith('create-') || owner.kind === 'package' ? owner : undefined) : owner === model.statementOf(node).tree) && model.statementOf(label).batch === batch);
  }
}

/** A place that takes a value: SELECT … INTO x, x := 1, FETCH c INTO x. */
function isTarget(node) { const { parent } = node; return Boolean(parent) && (parent.kind === 'into' && Boolean(parent.targets?.includes(node)) || (parent.kind === 'fetch' || parent.kind === 'execute-string' || parent.kind === 'returning') && Array.isArray(parent.into) && parent.into.includes(node) || parent.kind === 'assign' && parent.target === node || parent.kind === 'diagnostics' && parent.targets.includes(node)); }
/** The lists of statements in a statement of SQL Server whose variables count behind it, too. Only those of an IF stay in it. */
function bodiesOf(node) { switch (node.kind) { case 'block': case 'loop': return [node.body]; case 'try': return [node.body, node.handler.body]; default: return []; } }
/** The label of a block, which may stand before it as a statement of its own. */
function labelBefore(node) { if (node.label || !node.parent) return node.label; const list = siblings(node), before = list?.[list.indexOf(node) - 1]; return before?.kind === 'label' ? before.name : undefined; }
/** The list a statement of a routine stands in. */
function siblings(node) { for (const value of Object.values(node.parent)) if (Array.isArray(value) && value.includes(node)) return value; return undefined; }

module.exports = { CHANGES, Relation, Scopes, siblings };
