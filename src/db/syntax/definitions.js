'use strict';

const { Node, words } = require('./reader');
const { COMPARE } = require('./expressions');
const { Queries } = require('./queries');

// CREATE, ALTER and DROP of tables, views and indexes. The kinds of the nodes:
//   create-table { token, temporary, ifNotExists, target, columns: [column-definition], constraints, like: [table], inherits: [table], query, columnNames, isPartial, partitioning }: isPartial where not all its columns stand here; partitioning: the columns and the bounds of
//     its partitions, which an index and an action of ALTER TABLE may have, too
//   column-definition { name, type, constraints: [constraint] }
//   constraint { word, name, … }: word is NOT NULL, NULL, DEFAULT, PRIMARY KEY, UNIQUE, CHECK, REFERENCES, FOREIGN KEY, GENERATED, IDENTITY, AUTO_INCREMENT, ON UPDATE, COLLATE, COMMENT, INDEX or OTHER.
//     value: of DEFAULT, CHECK, ON UPDATE and GENERATED; onNull: DEFAULT ON NULL of Oracle; columns: the column nodes it names; table, references: where a foreign key leads
//   create-view { token, target, columns: tokens, query, materialized }      create-index { token, name, unique, table, items: [sort], include, where, isFullText, keyIndex }: the last two for the full-text index of SQL Server, which has no name
//   alter-table { token, target, actions: [alter-action { word: ADD, DROP, ALTER, MODIFY, CHANGE, RENAME, OTHER, what: COLUMN, CONSTRAINT, INDEX, KEY, PRIMARY KEY, TABLE, column, constraint, name, to, change, value, type, position, ifExists }] }
//   drop { token, what, ifExists, targets: [table], on }      truncate { targets }      rename { targets, to }
//   create-type { token, target, what: OBJECT, TABLE, VARRAY, ENUM, DOMAIN, …, isBody, fields: [field-definition { name, type, value }], members: [create-routine], labels, of, base, table, rest }: the types of all dialects.
//     fields: of an object or a composite type; members: of an object type of Oracle; labels: the texts of ENUM; of: what a collection holds; base: the type that a new name is given to; table: the table-definition of SQL Server

const NOT_TYPE = words('NOT NULL DEFAULT PRIMARY UNIQUE KEY CONSTRAINT CHECK REFERENCES COLLATE GENERATED AS COMMENT AUTO_INCREMENT AUTOINCREMENT IDENTITY ON FIRST AFTER SPARSE HIDDEN VISIBLE INVISIBLE VIRTUAL STORED PERSISTED');
const OPTION_VALUES = words('COLUMN_FORMAT STORAGE COMPRESSION ENCODE STATISTICS ENGINE_ATTRIBUTE SRID ENCODING DISTKEY SORTKEY CODEC TTL');
const OPTION_WORDS = words('SPARSE FILESTREAM ROWGUIDCOL HIDDEN VISIBLE INVISIBLE ENABLE DISABLE VALIDATE NOVALIDATE RELY NORELY DEFERRABLE VIRTUAL STORED PERSISTENT PERSISTED CLUSTERED NONCLUSTERED ENFORCED PERSISTABLE NULLABLE BYTE AUTO_RANDOM');
const DROPPED = words('TABLE VIEW INDEX PROCEDURE PROC FUNCTION TRIGGER SEQUENCE SCHEMA DATABASE TYPE EVENT PACKAGE DOMAIN SYNONYM EXTENSION ROLE USER AGGREGATE RULE POLICY');

class Definitions extends Queries {
  definitionTarget(props) {
    if (!this.server && this.accept('IF')) { this.expect('NOT'); this.expect('EXISTS'); props.ifNotExists = true; }
    const { start } = this.token ?? this.fail(); return this.node('table', start, { parts: this.path(true), named: this.last.end });
  }
  createTable(token, props) {
    props.token = token; props.target = this.definitionTarget(props); props.columns = []; props.constraints = [];
    if (this.is('OF') || this.is('PARTITION') && this.next(1, 'OF')) { const from = this.at; if (this.take().upper === 'PARTITION') { this.take(); props.like = [this.node('table', this.startHere, { parts: this.path() })]; } this.skipRest(); props.isPartial = true; if (!props.like) props.rest = this.unknownNode(from); return this.node('create-table', token.start, props); }
    if (this.is('LIKE')) { this.take(); props.like = [this.node('table', this.token?.start, { parts: this.path() })]; }
    if (this.symbol('(') && !this.startsQuery()) {
      props.open = this.take(); const only = [];
      for (;;) {
        // PostgreSQL has tables without a column, and SQL Server takes a comma behind the last one.
        if (this.symbol(')') && (this.postgres && !props.columns.length && !props.constraints.length || this.server && (props.columns.length || props.constraints.length))) break;
        if (this.is('LIKE')) { this.take(); (props.like ??= []).push(this.node('table', this.token?.start, { parts: this.path() })); while (this.is('INCLUDING', 'EXCLUDING')) { this.take(); this.take(); } }
        else if (this.isConstraint()) props.constraints.push(this.tableConstraint());
        // create table t(a, b) as select …
        else { const definition = this.columnDefinition(); props.columns.push(definition); if (!definition.type && !definition.constraints.length) only.push(definition.name); }
        // SQL Server lets the comma before a constraint out.
        if (this.symbol(',')) this.take(); else if (!(this.server && this.isConstraint())) break;
      }
      props.close = this.expectSymbol(')'); if (only.length === props.columns.length && !this.sqlite) props.columnNames = only;
    }
    this.tableOptions(props);
    if (props.query === undefined && !props.open && !props.like) this.fail(); return this.node('create-table', token.start, props);
  }
  /** What follows the columns: options that no inspection reads, and the query whose rows the table gets. */
  tableOptions(props) {
    while (!this.isOver) {
      // Only MySQL takes a query without AS.
      if (!this.is('AS') && !(this.mysql && this.startsQuery()) && this.isNext()) return;
      if (this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); continue; } if (this.is('WITH') && this.next(1, 'SYSTEM')) { this.at += 2; continue; }
      // Without AS a query of SQL Server is the next statement.
      if (this.is('AS') && (this.startsQuery(1) || this.next(1, 'TABLE', 'EXECUTE')) || this.mysql && this.startsQuery()) { this.accept('AS'); if (this.is('EXECUTE')) { this.skipRest(); return; } props.query = this.with(); if (this.is('WITH')) this.skipRest(); continue; }
      if (this.server) { if (this.accept('ON', 'TEXTIMAGE_ON', 'FILESTREAM_ON', 'AS')) { this.anyName(); if (this.symbol('(')) this.skipParens(); continue; } return; }
      if (this.postgres && this.is('INHERITS') && this.symbol('(', 1)) { this.at += 2; props.inherits = this.list(() => { const { start } = this.token ?? this.fail(); return this.node('table', start, { parts: this.path() }); }).items; this.expectSymbol(')'); continue; }
      if (this.symbol(')')) return; this.passOption(props);
    }
  }
  /**
   * Passes over one part of such options. What a partitioning says is read into `partitioning`: the columns behind PARTITION BY, and the bounds of the partitions, VALUES LESS THAN (…), VALUES IN (…),
   * VALUES (…) and AT (…).
   */
  passOption(props) {
    if (!this.symbol('(')) { if (this.isOver) this.fail(); this.take(); return; } const [older, before] = [this.tokens[this.at - 2]?.upper, this.last?.kind === 'word' ? this.last.upper : ''];
    if (['RANGE', 'LIST', 'HASH', 'KEY'].includes(before) && ['BY', 'LINEAR'].includes(older) || before === 'COLUMNS' && ['RANGE', 'LIST'].includes(older) || before === 'THAN' && older === 'LESS' || before === 'IN' && older === 'VALUES' || (before === 'VALUES' || before === 'AT') && this.oracle) {
      const found = this.attempt(() => { this.take(); const { items } = this.list(() => this.accept('MAXVALUE', 'DEFAULT') ?? this.expression()); this.expectSymbol(')'); return items; }); if (found) { (props.partitioning ??= []).push(...found.filter(item => item instanceof Node)); return; }
    }
    if (this.token.close && this.next(1, 'PARTITION', 'SUBPARTITION')) { this.deeper(() => { this.take(); while (!this.symbol(')')) this.passOption(props); this.take(); }); return; } this.skipParens();
  }
  isConstraint() {
    const { token } = this; if (token?.kind !== 'word') return false;
    switch (token.upper) {
      case 'PRIMARY': case 'UNIQUE': case 'CONSTRAINT': case 'FOREIGN': return true;
      case 'KEY': case 'INDEX': return !this.columnFollows();
      case 'CHECK': return this.symbol('(', 1) || this.next(1, 'NOT') || this.dialect === 'h2';
      case 'FULLTEXT': case 'SPATIAL': return this.next(1, 'KEY', 'INDEX') || this.symbol('(', 1);
      case 'EXCLUDE': return this.symbol('(', 1) || this.next(1, 'USING');
      case 'PERIOD': return this.next(1, 'FOR'); case 'SUPPLEMENTAL': return this.next(1, 'LOG'); default: return false;
    }
  }
  /** key varchar(20) is a column with the name key, key by_name (name) an index. */
  columnFollows() { return this.next(1, 'VARCHAR', 'CHAR', 'INT', 'INTEGER', 'BIGINT', 'SMALLINT', 'TEXT', 'DECIMAL', 'NUMERIC', 'DATE', 'DATETIME', 'TIMESTAMP', 'BLOB', 'NVARCHAR', 'VARCHAR2', 'NUMBER', 'BOOLEAN') || this.symbol(',', 1) || this.symbol(')', 1); }
  columnDefinition() {
    const name = this.ownName(); let type;
    if (!this.symbol(',') && !this.symbol(')') && !this.isOver && !(this.kindAt() === 'word' && NOT_TYPE.has(this.token.upper))) type = this.sqlite ? this.looseType() : this.type();
    const constraints = [], definition = { name, type, constraints }; for (;;) { const next = this.columnConstraint(definition); if (!next) break; constraints.push(next); }
    return this.node('column-definition', name.start, definition);
  }
  /** SQLite takes any words for a type. */
  looseType() {
    const start = this.startHere, parts = []; while (this.isName() && !NOT_TYPE.has(this.token.upper)) parts.push(this.take()); if (!parts.length) this.fail(); const given = this.symbol('(') ? this.typeArguments() : [];
    while (this.isName() && !NOT_TYPE.has(this.token.upper)) this.take(); return this.node('type', start, { name: parts.map(part => part.kind === 'name' ? part.value : part.upper).join(' '), parts, arguments: given });
  }
  references(props) {
    this.expect('REFERENCES'); const { start } = this.token ?? this.fail(); props.table = this.node('table', start, { parts: this.path(true) }); if (this.symbol('(')) props.references = this.columnList();
    for (;;) {
      if (this.is('ON') && this.next(1, 'DELETE', 'UPDATE')) { this.take(); const what = this.take().upper; const action = this.take().upper; if (action === 'SET' || action === 'NO') this.take(); if (action === 'SET' && this.symbol('(')) this.skipParens(); props[what === 'DELETE' ? 'onDelete' : 'onUpdate'] = action; }
      else if (this.is('MATCH')) { this.take(); this.take(); } else break;
    }
    return props;
  }
  /** One rule of a column, or nothing where there is none. */
  columnConstraint(definition) {
    const { token } = this; if (token?.kind !== 'word') return undefined; const { start } = token, props = {}; if (this.server && this.is('CONSTRAINT') && this.namesKeys(2)) return undefined; if (this.is('CONSTRAINT')) { this.take(); props.name = this.ownName(); if (this.token?.kind !== 'word') this.fail(); }
    const make = word => this.node('constraint', start, { word, ...props }), take = (...given) => this.accept(...given);
    switch (this.token.upper) {
      case 'NOT':
        if (this.next(1, 'NULL')) { this.at += 2; take('ENABLE', 'DISABLE'); take('VALIDATE', 'NOVALIDATE'); if (this.sqlite) this.onConflict(); return make('NOT NULL'); }
        if (this.next(1, 'DEFERRABLE', 'ENFORCED', 'VALID', 'VISIBLE', 'HIDDEN')) { this.at += 2; return make('OTHER'); } if (this.next(1, 'FOR') && this.next(2, 'REPLICATION')) { this.at += 3; return make('OTHER'); } return undefined;
      case 'NULL': this.take(); return make('NULL');
      case 'DEFAULT': this.take(); if (this.is('ON') && this.next(1, 'NULL')) { this.at += 2; props.onNull = true; if (this.accept('FOR')) { this.take(); if (this.accept('AND')) this.take(); if (this.accept('ONLY')); } } props.value = this.expression(COMPARE + 1);
        // SQLite takes only a literal or a parenthesis: COLLATE belongs to the column.
        if (this.sqlite && props.value.kind === 'collate') { this.at -= props.value.parts.length * 2; props.value = props.value.value; } if (this.is('WITH') && this.next(1, 'VALUES')) this.at += 2; return make('DEFAULT');
      case 'PRIMARY': if (this.server && this.namesKeys()) return undefined; this.take(); this.expect('KEY'); this.keyOptions(); if (take('AUTOINCREMENT')) props.autoIncrement = true; this.storage(); return make('PRIMARY KEY');
      case 'KEY': if (!this.mysql) return undefined; this.take(); return make('PRIMARY KEY');
      case 'UNIQUE': if (this.server && this.namesKeys()) return undefined; this.take(); take('KEY'); if (this.postgres && take('NULLS')) { take('NOT'); this.expect('DISTINCT'); } this.keyOptions(); this.storage(); return make('UNIQUE');
      // H2 needs no parenthesis: CHECK a > 1.
      case 'CHECK': this.take(); if (this.dialect === 'h2' && !this.symbol('(')) { props.value = this.expression(); return make('CHECK'); } { this.expectSymbol('('); props.value = this.expression(); this.expectSymbol(')'); if (take('NO')) this.expect('INHERIT'); return make('CHECK'); }
      case 'FOREIGN': if (!this.server || !this.next(1, 'KEY') || !this.next(2, 'REFERENCES')) { if (props.name) this.fail(); return undefined; } this.at += 2; // falls through
      case 'REFERENCES': this.references(props); return make('REFERENCES');
      case 'COLLATE': this.take(); if (this.kindAt() === 'string') this.take(); else this.path(); return make('COLLATE');
      case 'COMMENT': this.take(); this.acceptSymbol('='); if (this.kindAt() !== 'string') this.fail(); this.take(); return make('COMMENT');
      case 'AUTO_INCREMENT': case 'AUTOINCREMENT': this.take(); if (this.symbol('(')) this.skipParens(); return make('AUTO_INCREMENT');
      case 'IDENTITY': this.take(); if (this.symbol('(')) this.skipParens(); return make('IDENTITY');
      case 'GENERATED': {
        this.take(); let always = true; if (!take('ALWAYS')) { this.expect('BY'); this.expect('DEFAULT'); always = false; if (take('ON')) { this.expect('NULL'); if (this.accept('FOR')) { this.take(); if (this.accept('AND')) this.take(); } } } props.always = always; this.expect('AS');
        if (take('IDENTITY')) { if (this.symbol('(')) this.skipParens(); return make('IDENTITY'); } if (take('ROW')) { this.expect('START', 'END'); take('HIDDEN'); return make('GENERATED'); }
        this.expectSymbol('('); props.value = this.expression(); this.expectSymbol(')'); take('STORED', 'VIRTUAL', 'PERSISTENT', 'PERSISTED'); return make('GENERATED');
      }
      case 'AS': if (this.sqlite || this.mysql || this.server || this.oracle || this.dialect === 'h2') { this.take(); const value = this.server || this.dialect === 'h2' ? this.expression() : this.symbol('(') ? this.prefix() : this.fail(); props.value = value.kind === 'paren' ? value.value : value; take('STORED', 'VIRTUAL', 'PERSISTENT', 'PERSISTED'); return make('GENERATED'); } return undefined;
      case 'ON': if (this.next(1, 'UPDATE')) { this.at += 2; props.value = this.prefix(); return make('ON UPDATE'); } if (this.sqlite && this.next(1, 'CONFLICT')) { this.onConflict(); return make('OTHER'); } return undefined;
      case 'CHARACTER': case 'CHARSET': if (!this.is('CHARSET') && !this.next(1, 'SET')) return undefined; this.at += this.is('CHARSET') ? 1 : 2; this.acceptSymbol('='); this.take(); return make('OTHER');
      case 'INITIALLY': this.at += 2; return make('OTHER');
      case 'USING': if (this.next(1, 'INDEX')) { this.at += 2; while (!this.symbol(',') && !this.symbol(')') && !this.isOver && !this.is('ENABLE', 'DISABLE')) { if (this.symbol('(')) this.skipParens(); else this.take(); } return make('OTHER'); } return undefined;
      case 'INDEX': if (!this.server || !this.isName(1)) return undefined; this.at += 2; take('UNIQUE'); this.keyOptions(); return make('OTHER');
      case 'MASKED': case 'ENCRYPTED': this.take(); if (take('WITH')) this.skipParens(); return make('OTHER');
      // A column of a foreign table.
      case 'OPTIONS': if (!this.postgres || !this.symbol('(', 1)) return undefined; this.take(); this.skipParens(); return make('OTHER');
      default:
        if (OPTION_VALUES.has(this.token.upper)) { this.take(); this.acceptSymbol('='); if (this.symbol('(')) this.skipParens(); else { this.take(); if (this.symbol('(')) this.skipParens(); } return make('OTHER'); }
        if (OPTION_WORDS.has(this.token.upper)) { this.take(); return make('OTHER'); } if (props.name || !definition) this.fail(); return undefined;
    }
  }
  /** PostgreSQL: PRIMARY KEY WITH (fillfactor = 70) of a column. */
  storage() { if (this.postgres && this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); } }
  /** SQL Server: PRIMARY KEY (a) behind a column, without a comma before it, belongs to the table. */
  namesKeys(offset = 0) { if (!this.next(offset, 'PRIMARY', 'UNIQUE')) return false; do offset++; while (this.next(offset, 'KEY', 'CLUSTERED', 'NONCLUSTERED', 'HASH')); return this.symbol('(', offset); }
  onConflict() { if (this.is('ON') && this.next(1, 'CONFLICT')) { this.at += 2; this.take(); } }
  keyOptions() {
    this.accept('CLUSTERED', 'NONCLUSTERED'); this.accept('HASH'); this.accept('ASC', 'DESC'); this.onConflict(); if (this.server) { if (this.is('WITH')) { this.take(); if (this.symbol('(')) this.skipParens(); else { this.take(); if (this.acceptSymbol('=')) this.take(); } } if (this.is('ON') && !this.next(1, 'DELETE', 'UPDATE')) { this.take(); this.anyName(); if (this.symbol('(')) this.skipParens(); } }
  }
  /** An expression in an index: anything in SQLite and Oracle, one in parentheses in MySQL, that or a call in PostgreSQL. The others take columns alone. */
  keyExpression() {
    const isEnclosed = this.symbol('('), key = this.expression(), isCall = !['case', 'binary', 'unary', 'not', 'number', 'string', 'name'].includes(key.kind); if (this.server || this.dialect === 'mariadb' || this.dialect === 'h2' || (this.dialect === 'mysql' || this.postgres) && !(isEnclosed && key.kind === 'paren' || this.postgres && isCall)) this.fail(); return key;
  }
  /** The columns of a key or an index. MySQL has a length behind them, others an order. Where an index may take expressions, f(1) is a call. */
  keyColumns() {
    this.expectSymbol('('); const { items } = this.list(() => {
      const isAlone = this.kindAt(1) !== 'symbol' || this.symbol(',', 1) || this.symbol(')', 1), isColumn = (this.isName() || this.isEndName() || this.isLenient && this.kindAt() === 'word') && isAlone || (this.kindAt() === 'word' || this.kindAt() === 'name') && this.symbol('(', 1) && this.kindAt(2) === 'number' && !(this.postgres || this.oracle || this.sqlite), key = isColumn ? this.columnName() : this.keyExpression(); if (isColumn && this.symbol('(')) this.skipParens();
      // A collation, a class of operators, and the order.
      if (this.accept('COLLATE')) this.path(); if (this.isName() && !this.is('ASC', 'DESC', 'NULLS', 'WITH')) { this.path(); if (this.symbol('(')) this.skipParens(); } this.accept('ASC', 'DESC'); if (this.accept('NULLS')) this.take(); if (this.accept('WITH')) this.take(); return key;
    }); this.expectSymbol(')'); return items;
  }
  tableConstraint() {
    const { start } = this.token, props = {}; if (this.accept('CONSTRAINT')) { if (!this.is('PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK')) props.name = this.ownName(); }
    const make = word => { while (this.is('ON', 'WITH', 'USING', 'NOT', 'DEFERRABLE', 'INITIALLY', 'ENABLE', 'DISABLE', 'VALIDATE', 'NOVALIDATE', 'RELY', 'COMMENT', 'NO', 'KEY_BLOCK_SIZE', 'VISIBLE', 'INVISIBLE', 'WHERE', 'INCLUDE', 'NULLS', 'ENFORCED')) { if (this.sqlite && this.is('ON') && this.next(1, 'CONFLICT')) { this.onConflict(); continue; } this.take(); while (!this.isOver && !this.symbol(',') && !this.symbol(')') && !(this.server && this.is('CONSTRAINT')) && !this.startsNext()) { if (this.symbol('(')) this.skipParens(); else this.take(); } } return this.node('constraint', start, { word, ...props }); };
    const called = () => { if ((this.isName() || this.isLenient && this.kindAt() === 'word') && !this.is('USING', 'CLUSTERED', 'NONCLUSTERED', 'INCLUDE')) { const name = this.take(); props.name ??= name; } if (this.is('USING') && !this.next(1, 'INDEX')) this.at += 2; };
    if (this.accept('PRIMARY')) { this.expect('KEY'); this.accept('CLUSTERED', 'NONCLUSTERED'); this.accept('HASH'); if (!this.symbol('(')) called(); if (!this.is('USING')) props.columns = this.keyColumns(); return make('PRIMARY KEY'); }
    if (this.accept('UNIQUE')) { this.accept('KEY', 'INDEX'); this.accept('CLUSTERED', 'NONCLUSTERED'); if (this.accept('NULLS')) { this.accept('NOT'); this.expect('DISTINCT'); } if (!this.symbol('(')) called(); if (!this.is('USING')) props.columns = this.keyColumns(); return make('UNIQUE'); }
    if (this.accept('FOREIGN')) { this.expect('KEY'); if (!this.symbol('(')) called(); props.columns = this.columnList(); this.references(props); return make('FOREIGN KEY'); }
    if (this.accept('CHECK')) { if (this.accept('NOT')) { this.expect('FOR'); this.expect('REPLICATION'); } this.expectSymbol('('); props.value = this.expression(); this.expectSymbol(')'); return make('CHECK'); }
    if (this.is('KEY', 'INDEX', 'FULLTEXT', 'SPATIAL')) { this.take(); this.accept('KEY', 'INDEX'); if (this.is('IF') && this.next(1, 'NOT')) this.at += 3; if (!this.symbol('(')) called(); this.accept('UNIQUE'); this.accept('CLUSTERED', 'NONCLUSTERED'); const isOfColumns = this.server && this.accept('COLUMNSTORE'); if (!isOfColumns || this.symbol('(')) props.columns = this.keyColumns(); return make('INDEX'); }
    if (this.is('DEFAULT') && this.server) { this.take(); props.value = this.expression(COMPARE + 1); this.expect('FOR'); props.columns = [this.columnName()]; return make('DEFAULT'); }
    // EXCLUDE, PERIOD FOR SYSTEM_TIME and others.
    const from = this.at; while (!this.isOver && !this.symbol(',') && !this.symbol(')') && !this.startsNext()) { if (this.symbol('(')) this.skipParens(); else this.take(); } if (this.at === from) this.fail(); return this.node('constraint', start, { word: 'OTHER', ...props });
  }

  createView(token, props) {
    props.token = token; props.target = this.definitionTarget(props); if (this.symbol('(')) props.columns = this.viewColumns();
    this.passTo('AS'); this.take(); props.query = this.with();
    if (this.is('WITH')) { this.take(); while (this.is('LOCAL', 'CASCADED', 'CHECK', 'OPTION', 'READ', 'ONLY', 'NO', 'DATA', 'CONSTRAINT') || this.last.upper === 'CONSTRAINT') this.take(); } return this.node('create-view', token.start, props);
  }
  viewColumns() { this.expectSymbol('('); const { items } = this.list(() => { const name = this.ownName(); while (!this.symbol(',') && !this.symbol(')')) { if (this.symbol('(')) this.skipParens(); else this.take(); } return name; }); this.expectSymbol(')'); return items; }
  createIndex(token, props) {
    props.token = token; this.accept('CONCURRENTLY'); if (this.accept('IF')) { this.expect('NOT'); this.expect('EXISTS'); props.ifNotExists = true; } if (!this.is('ON')) { const { start } = this.token ?? this.fail(); props.name = this.node('table', start, { parts: this.path(true) }); } if (this.accept('USING')) this.name();
    this.expect('ON'); this.accept('ONLY'); const { start } = this.token ?? this.fail(); props.table = this.node('table', start, { parts: this.path(true) }); if (this.accept('USING')) this.name();
    if (this.server && props.isFullText) { this.fullText(props); return this.node('create-index', token.start, props); }
    if (this.symbol('(')) props.items = this.keyColumns(); if (this.accept('INCLUDE')) props.include = this.columnList(); if (this.postgres) { if (this.accept('NULLS')) { this.accept('NOT'); this.expect('DISTINCT'); } if (this.accept('WITH')) this.skipParens(); if (this.accept('TABLESPACE')) this.name(); } if (!this.mysql && !this.oracle && this.dialect !== 'h2' && this.accept('WHERE')) props.where = this.expression();
    // A second XML index stands on the first one.
    if (this.server && this.is('USING') && this.next(1, 'XML')) { this.at += 2; this.expect('INDEX'); this.name(); if (this.accept('FOR')) this.expect('VALUE', 'PATH', 'PROPERTY'); }
    // CREATE SPATIAL INDEX … USING GEOMETRY_GRID
    if (this.server && this.accept('USING')) this.name(); if (this.server) { for (;;) { if (this.is('WITH') || this.is('ON', 'FILESTREAM_ON')) { this.take(); if (this.symbol('(')) this.skipParens(); else { this.take(); if (this.symbol('(')) this.skipParens(); } } else break; } } else while (!this.isOver && !this.isNext() && !this.symbol(')')) this.passOption(props); return this.node('create-index', token.start, props);
  }
  /** CREATE FULLTEXT INDEX ON t (a LANGUAGE 1033) KEY INDEX pk ON catalog WITH … */
  fullText(props) {
    if (this.acceptSymbol('(')) { props.items = this.list(() => { const column = this.columnName(); while (!this.symbol(',') && !this.symbol(')')) this.take(); return column; }).items; this.expectSymbol(')'); } this.expect('KEY'); this.expect('INDEX'); props.keyIndex = this.name();
    if (this.accept('ON')) { if (this.symbol('(')) this.skipParens(); else this.name(); } if (this.accept('WITH')) { if (this.symbol('(')) this.skipParens(); else while (this.is('CHANGE_TRACKING', 'STOPLIST', 'SEARCH', 'PROPERTY', 'LIST', 'MANUAL', 'AUTO', 'OFF', 'SYSTEM', 'NO', 'POPULATION') || this.symbol('=') || this.symbol(',')) this.take(); }
  }
  createType(token, props, isDomain = false) {
    props.token = token; if (this.oracle) props.isBody = Boolean(this.accept('BODY')); if (this.accept('IF')) { this.expect('NOT'); this.expect('EXISTS'); props.ifNotExists = true; } const { start } = this.token ?? this.fail(); props.target = this.node('table', start, { parts: this.path(true) });
    const made = () => this.node('create-type', token.start, props), rest = () => { const from = this.at; this.skipRest(); if (this.at > from) props.rest = this.unknownNode(from); return made(); };
    if (this.server) {
      if (this.accept('FROM')) { props.base = this.type(); if (this.accept('NOT')) props.notNull = true; this.accept('NULL'); return made(); }
      this.expect('AS'); this.expect('TABLE'); props.what = 'TABLE'; props.table = this.tableDefinition(); if (this.is('WITH')) { this.take(); this.skipParens(); } return made();
    }
    if (isDomain) {
      this.accept('AS'); props.what = 'DOMAIN'; props.base = this.type(); if (this.accept('COLLATE')) this.path(); props.checks = [];
      for (;;) { if (this.accept('CONSTRAINT')) this.name(); if (this.accept('DEFAULT')) props.value = this.expression(COMPARE + 1); else if (this.accept('CHECK')) { this.expectSymbol('('); props.checks.push(this.expression()); this.expectSymbol(')'); } else if (this.accept('NOT')) { this.expect('NULL'); props.notNull = true; } else if (!this.accept('NULL')) break; } return rest();
    } if (this.oracle) return this.objectType(props, made);
    if (this.accept('AS')) { if (this.symbol('(')) { props.what = 'OBJECT'; props.fields = this.symbol(')', 1) ? (this.skipParens(), []) : this.fields(); } else if (this.is('ENUM')) { props.what = this.take().upper; this.expectSymbol('('); props.labels = this.symbol(')') ? [] : this.list(() => this.prefix()).items; this.expectSymbol(')'); } else if (this.is('RANGE')) props.what = this.take().upper; } return rest();
  }
  /** (a int, b varchar(10) := 'x') of records and objects. more: reads what else may stand between the commas, and gives undefined where that is a field. */
  fields(more = () => undefined) { this.expectSymbol('('); const { items } = this.list(() => { const other = more(); return other === undefined ? this.field() : other; }); this.expectSymbol(')'); return items; }
  field() { const name = this.ownName(), props = { name, type: this.type() }; if (this.accept('COLLATE')) this.path(); if (this.accept('NOT')) { this.expect('NULL'); props.notNull = true; } if (this.accept('DEFAULT') || this.acceptSymbol(':=')) props.value = this.expression(); return this.node('field-definition', name.start, props); }
  /** TABLE OF x INDEX BY y and VARRAY (10) OF x. */
  collection(props) {
    props.what = this.is('TABLE') ? 'TABLE' : 'VARRAY'; if (this.take().upper === 'VARYING') this.expect('ARRAY'); if (this.symbol('(')) this.skipParens(); this.expect('OF'); props.of = this.type(); if (this.accept('NOT')) this.expect('NULL');
    if (this.accept('INDEX')) { this.expect('BY'); props.index = this.type(); } return props;
  }

  alterTable(token) {
    const props = { token, actions: [] }; if (this.accept('IF')) { this.expect('EXISTS'); props.ifExists = true; } this.accept('ONLY'); const { start } = this.token ?? this.fail(); props.target = this.node('table', start, { parts: this.path(true), named: this.last.end }); if (this.postgres && this.symbol('*')) this.take();
    if (this.dialect === 'mariadb' && (this.is('NOWAIT') || this.is('WAIT') && this.kindAt(1) === 'number')) this.at += this.is('WAIT') ? 2 : 1;
    if (this.server && this.is('WITH') && this.next(1, 'CHECK', 'NOCHECK')) this.at += 2;
    let before; do { const action = this.alterAction(before); props.actions.push(...action); before = action.at(-1); if (this.dialect === 'h2') this.accept('CHECK', 'NOCHECK'); } while (this.acceptSymbol(','));
    // Oracle: ADD … MODIFY … without a comma between them.
    while (!this.isOver && this.is('ADD', 'DROP', 'MODIFY', 'RENAME') && !this.server) { const action = this.alterAction(); props.actions.push(...action); while (this.acceptSymbol(',')) props.actions.push(...this.alterAction(action.at(-1))); } return this.node('alter-table', token.start, props);
  }
  /** The next change of a table; more than one where a parenthesis holds several. before: the action whose list may go on here. */
  alterAction(before) {
    // ALTER TABLE t, still being typed, and the ALTER TABLE u … or DROP VIEW v below it; but a column may have the name view, too.
    if (this.startsNext() && this.isName(2) && !this.next(2, 'SET', 'DROP', 'TYPE', 'ADD', 'RESTART', 'CASCADE', 'RESTRICT')) this.fail(); const { start } = this.token ?? this.fail(), action = props => this.node('alter-action', start, props), position = props => { if (this.is('FIRST')) props.position = this.take(); else if (this.is('AFTER') || (this.dialect === 'h2' || this.dialect === 'hsqldb') && this.is('BEFORE')) { this.take(); props.position = this.columnName(); } return props; };
    const definitions = word => { if (this.symbol('(') && (this.isName(1) || this.isLenient)) { this.take(); const { items } = this.list(() => { const from = this.startHere; return this.node('alter-action', from, this.isConstraint() ? { word, what: 'CONSTRAINT', constraint: this.tableConstraint() } : { word, what: 'COLUMN', column: this.columnDefinition() }); }); this.expectSymbol(')'); return items; } return [action(position({ word, what: 'COLUMN', column: this.columnDefinition() }))]; };
    const other = () => { const from = this.at, own = {}; while (!this.isOver && !this.symbol(',') && !(this.server && this.at > from && !this.is('WITH') && this.startsStatement()) && !this.isNext()) this.passOption(own); if (this.at === from) this.fail(); return [action({ word: 'OTHER', what: '', rest: this.unknownNode(from), ...own })]; };
    const ifExists = () => { if (!(this.is('IF') && this.next(1, 'EXISTS'))) return undefined; this.at += 2; return { ifExists: true }; };
    // SQL Server names ADD, DROP and DROP COLUMN once for all that follow.
    if (this.server && before && !this.is('ADD', 'DROP', 'ALTER') && (before.word === 'ADD' || before.word === 'DROP')) {
      if (this.is('PERIOD')) return other(); if (before.word === 'ADD') return this.is('DEFAULT') || this.isConstraint() ? [action({ word: 'ADD', what: 'CONSTRAINT', constraint: this.tableConstraint() })] : [action({ word: 'ADD', what: 'COLUMN', column: this.columnDefinition() })];
      const what = this.accept('CONSTRAINT', 'COLUMN')?.upper ?? before.what, isThere = ifExists(); return [action({ word: 'DROP', what, name: this.ownName(), ...isThere })];
    }
    if (this.dialect === 'h2' && before?.word === 'DROP' && before.what === 'COLUMN' && this.isName() && !this.is('ADD', 'DROP', 'ALTER')) return [action({ word: 'DROP', what: 'COLUMN', name: this.name() })];
    if (this.oracle && before?.word === 'ADD' && !this.is('ADD', 'DROP', 'MODIFY', 'RENAME')) return definitions('ADD');
    if (this.accept('ADD')) {
      if (this.server && this.is('DEFAULT') || this.isConstraint() || this.is('PARTITION', 'PERIOD')) return this.is('PARTITION', 'PERIOD', 'SUPPLEMENTAL') ? other() : [action({ word: 'ADD', what: 'CONSTRAINT', constraint: this.tableConstraint() })];
      this.accept('COLUMN'); if (this.is('IF') && this.next(1, 'NOT')) { this.at += 2; this.expect('EXISTS'); } return definitions('ADD');
    }
    if (this.accept('DROP')) {
      const tail = () => { while (this.is('CASCADE', 'RESTRICT', 'CONSTRAINTS', 'INVALIDATE', 'ONLINE', 'KEEP', 'INDEX')) this.take(); };
      if (this.is('PARTITION') || this.oracle && this.is('UNUSED') && this.next(1, 'COLUMNS')) return other(); if (this.accept('PRIMARY')) { this.expect('KEY'); tail(); return [action({ word: 'DROP', what: 'PRIMARY KEY' })]; }
      if (this.is('CONSTRAINT', 'INDEX', 'KEY', 'FOREIGN', 'CHECK') && (this.isName(1) || this.isLenient && this.kindAt(1) === 'word')) { let what = this.take().upper; if (what === 'FOREIGN') { this.expect('KEY'); what = 'CONSTRAINT'; } const isThere = ifExists(), name = this.ownName(); tail(); return [action({ word: 'DROP', what, name, ...isThere })]; }
      if (this.symbol('(')) { this.take(); const { items } = this.list(() => { const from = this.startHere; return this.node('alter-action', from, { word: 'DROP', what: 'COLUMN', name: this.ownName() }); }); this.expectSymbol(')'); tail(); return items; }
      // DROP x of SQL Server is a constraint.
      const what = this.accept('COLUMN') || !this.server ? 'COLUMN' : 'CONSTRAINT', isThere = ifExists(), name = this.ownName(); tail(); return [action({ word: 'DROP', what, name, ...isThere })];
    }
    if (this.accept('MODIFY')) { if (this.is('PARTITION', 'CONSTRAINT', 'DEFAULT', 'LOB', 'NESTED')) return other(); this.accept('COLUMN'); if (this.is('IF') && this.next(1, 'EXISTS')) this.at += 2; return definitions('MODIFY'); }
    if (this.accept('CHANGE')) { this.accept('COLUMN'); if (this.is('IF')) this.at += 2; const name = this.ownName(); return [action(position({ word: 'CHANGE', what: 'COLUMN', name, column: this.columnDefinition() }))]; }
    if (this.accept('RENAME')) {
      if (this.accept('TO', 'AS') || this.mysql && this.isName() && !this.is('COLUMN', 'INDEX', 'KEY', 'CONSTRAINT') && !this.next(1, 'TO')) { const { start: from } = this.token ?? this.fail(); return [action({ word: 'RENAME', what: 'TABLE', to: this.node('table', from, { parts: this.path(true) }) })]; }
      const what = this.accept('COLUMN', 'INDEX', 'KEY', 'CONSTRAINT')?.upper ?? 'COLUMN'; if (this.is('PARTITION')) return other(); const name = this.ownName(); this.expect('TO'); return [action({ word: 'RENAME', what, name, to: this.ownName() })];
    }
    if (this.is('ALTER') && !this.next(1, 'CONSTRAINT', 'INDEX', 'CHECK')) {
      this.take(); this.accept('COLUMN'); const name = this.ownName(), props = { word: 'ALTER', what: 'COLUMN', name };
      if (this.server) { if (this.is('ADD', 'DROP')) return other(); this.at--; props.column = this.columnDefinition(); return [action(props)]; }
      if (this.is('TYPE') || this.is('SET') && this.next(1, 'DATA')) { this.at += this.is('SET') ? 3 : 1; props.change = 'TYPE'; props.type = this.type(); if (this.accept('COLLATE')) this.path(); if (this.accept('USING')) props.value = this.expression(); return [action(props)]; }
      if (this.is('SET') && this.next(1, 'DEFAULT')) { this.at += 2; props.change = 'SET DEFAULT'; props.value = this.expression(); return [action(props)]; } if (this.acceptAll('DROP', 'DEFAULT')) { props.change = 'DROP DEFAULT'; return [action(props)]; }
      if (this.acceptAll('SET', 'NOT', 'NULL')) { props.change = 'SET NOT NULL'; return [action(props)]; } if (this.acceptAll('DROP', 'NOT', 'NULL') || this.acceptAll('SET', 'NULL')) { props.change = 'DROP NOT NULL'; return [action(props)]; }
      if (this.acceptAll('RENAME', 'TO')) return [action({ word: 'RENAME', what: 'COLUMN', name, to: this.name() })]; if (this.dialect === 'h2' && this.isName() && !this.is('SET', 'RESTART', 'DROP', 'ADD', 'SELECTIVITY')) { this.at--; props.column = this.columnDefinition(); return [action(props)]; } return other();
    }
    return other();
  }

  drop(token = this.take()) {
    const temporary = Boolean(this.accept('TEMPORARY')), materialized = Boolean(this.accept('MATERIALIZED')); if (this.is('PUBLIC') && this.next(1, 'SYNONYM')) this.take(); if (!(this.token?.kind === 'word' && DROPPED.has(this.token.upper))) return this.isName() || this.is('ALL') ? this.other(token) : this.fail(); const kind = this.take().upper, props = { token, what: kind === 'PROC' ? 'PROCEDURE' : kind, temporary, materialized };
    if (kind === 'PACKAGE' || kind === 'TYPE') this.accept('BODY'); this.accept('CONCURRENTLY'); if (this.accept('IF')) { this.expect('EXISTS'); props.ifExists = true; }
    props.targets = this.list(() => { const { start } = this.token ?? this.fail(), target = this.node('table', start, { parts: this.path(true), named: this.last.end }); if (this.symbol('(')) this.skipParens(); return target; }).items;
    if (this.server && this.is('ON') && (this.next(1, 'ALL') && this.next(2, 'SERVER') || this.next(1, 'DATABASE') && !this.symbol('.', 2))) this.at += this.next(1, 'ALL') ? 3 : 2;
    if (this.accept('ON')) { const { start } = this.token ?? this.fail(); props.on = this.node('table', start, { parts: this.path() }); }
    // DROP INDEX a ON t, b ON u of SQL Server: `more` has the names and tables behind the first two.
    if (this.server) { const last = () => { if (kind === 'INDEX' && this.is('WITH')) { this.take(); this.skipParens(); } }; last(); while (kind === 'INDEX' && props.on && this.acceptSymbol(',')) { for (const isTable of [false, true]) { if (isTable) this.expect('ON'); const { start } = this.token ?? this.fail(); (props.more ??= []).push(this.node('table', start, { parts: this.path() })); } last(); } } else this.skipRest(); return this.node('drop', token.start, props);
  }
  /** RENAME TABLE a TO b of MySQL, RENAME a TO b of Oracle. */
  rename() { const token = this.take(); if (this.mysql) { if (this.is('USER')) return this.other(token); this.expect('TABLE'); if (this.accept('IF')) this.expect('EXISTS'); } const table = () => { const { start } = this.token ?? this.fail(); return this.node('table', start, { parts: this.path(true) }); }, targets = [], to = []; this.list(() => { targets.push(table()); this.expect('TO'); to.push(table()); }); return this.node('rename', token.start, { token, targets, to }); }
  /** CREATE VIRTUAL TABLE of SQLite: the module alone knows the columns. */
  virtualTable(token, props) { props.target = this.definitionTarget(props); this.expect('USING'); const from = this.at; this.skipRest(); return this.node('create-table', token.start, { token, ...props, columns: [], constraints: [], isPartial: true, rest: this.unknownNode(from) }); }
  truncate() { const token = this.take(); this.accept('TABLE'); this.accept('ONLY'); const targets = this.list(() => { const { start } = this.token ?? this.fail(); return this.node('table', start, { parts: this.path(true) }); }).items; if (this.server) { if (this.is('WITH')) { this.take(); this.skipParens(); } } else this.skipRest(); return this.node('truncate', token.start, { token, targets }); }
  /** Goes to a word of the same statement. */
  passTo(...names) { while (!this.is(...names)) { if (this.isNext()) this.fail(); this.pass(); } }
  /** Passes over what is left of a statement. */
  skipRest() { while (!this.isOver && !this.isNext()) { if (this.symbol('(')) this.skipParens(); else if (this.symbol(')')) return; else this.take(); } }
}

module.exports = { Definitions };
