'use strict';

const { createBody } = require('../sql-lexis');
const { Token, tokenize } = require('./tokens');
const { LINE_STARTS, unknown, words } = require('./reader');
const { COMPARE } = require('./expressions');
const { Definitions } = require('./definitions');

// Procedures, functions, triggers and blocks of all dialects, and every statement that is not a query or a definition. The kinds of the nodes:
//   create-routine { token, what: PROCEDURE, FUNCTION, EVENT, target, parameters: [parameter-definition { name, mode, type, value }], returns, returnsTable, returnVariable, language, body, isLocal, isAlter }
//   create-trigger { token, target, timing, events, columns, table, level, names: { NEW, OLD }, renamed: { NEW: { word, name }, OLD }: the tokens of REFERENCING, condition, body, call, isNested: of rows in a column of its view }      package { target, isBody, declarations, body, endName }
//   block { label, declareToken, declarations, beginToken, body: [statements], handlers: [handler { conditions, body }], endToken, endName, isBare, token }: isBare has no BEGIN of its own, endName is what stands behind END
//   declare { token, variables: [variable-definition { name, type, value, isConstant, notNull, table }], type, value }: of MySQL, whose names share one type      cursor-definition { name, parameters, query }      handler { action, conditions, body }      exception-definition, condition-definition, alias-definition { name, value }
//   type-definition { name, what: RECORD, TABLE, VARRAY, REF CURSOR, SUBTYPE, fields: [field-definition { name, type, value }], of, index, base }: of is what a collection holds, base the type of SUBTYPE and of the rows of REF CURSOR
//   if { branches: [branch { condition, body }], elseToken, otherwise }      case-statement { subject, branches, elseToken, otherwise }
//   loop { type: LOOP, WHILE, REPEAT, FOR, FOREACH, FORALL, label, variable, condition, items, query, body, endName }      try { body, handler }
//   goto { label }      label { name }      leave, iterate { word, label, when }      return { value, query, word }      assign { target, operator, value }      set { items: [assign] }      set-option { words }
//   call-statement { call }      execute { result, target, arguments: [argument { name, value, isOutput }], value }      execute-string { value, into, using }      perform { query }
//   open { cursor, arguments, query, value, using }      fetch { cursor, into }      close, deallocate { cursor }      raise { word, items }      print { value }      null-statement {}      diagnostics { targets }
//   transaction { word, name }      use { name }      explain { statement }      load-data { file, isLocal, target }      other { word }: known, but nothing of it is read      unknown { hidden }

const SERVER_STARTS = words('SELECT INSERT UPDATE DELETE MERGE WITH DECLARE SET IF WHILE BEGIN RETURN EXEC EXECUTE PRINT CREATE ALTER DROP TRUNCATE GOTO BREAK CONTINUE OPEN CLOSE DEALLOCATE FETCH COMMIT ROLLBACK SAVE RAISERROR WAITFOR USE GRANT REVOKE DENY THROW KILL DBCC BACKUP RESTORE');
// Others that may follow a statement which is not understood. Those that no inspection looks at are not among them.
const MORE_STARTS = words('WITH SET USE CALL EXPLAIN REPLACE');
// WITH GRANT OPTION, ON COMMIT DELETE ROWS, TO BEFORE DROP, GRANT CREATE TABLE, SHOW CREATE TABLE
const GOES_ON = words('WITH COMMIT BEFORE AFTER GRANT REVOKE AUDIT NOAUDIT PRIVILEGES ACTIONS SHOW');
const LEADS = words('AS UNION ALL DISTINCT EXCEPT INTERSECT MINUS'), GIVERS = words('GRANT REVOKE DENY ,');
const OTHER = words('SHOW GRANT REVOKE COMMENT ANALYZE ANALYSE VACUUM PRAGMA LOCK UNLOCK OPTIMIZE REPAIR CHECK CHECKSUM FLUSH KILL INSTALL UNINSTALL RESET DISCARD CHECKPOINT CLUSTER REINDEX LISTEN NOTIFY UNLISTEN COPY PREPARE ATTACH DETACH ' +
  'PURGE FLASHBACK AUDIT NOAUDIT ASSOCIATE HANDLER CACHE CHANGE STOP RESTART SHUTDOWN IMPORT BACKUP RESTORE DBCC WAITFOR RECONFIGURE DENY SECURITY REFRESH REASSIGN MOVE SIGNAL RESIGNAL GET REVERT ENABLE DISABLE SYSTEM EXCHANGE');
const LINES = words('PROMPT SHOW SPOOL REM REMARK DEFINE UNDEFINE VARIABLE VAR WHENEVER COLUMN COL ACCEPT CONNECT CONN DISCONNECT PAUSE TTITLE BTITLE BREAK COMPUTE HOST START TIMING CLEAR EXIT QUIT');
const MODIFIERS = words('TEMPORARY TEMP GLOBAL LOCAL PRIVATE UNLOGGED MATERIALIZED FORCE NO EDITIONABLE NONEDITIONABLE EDITIONING UNIQUE FULLTEXT SPATIAL BITMAP CLUSTERED NONCLUSTERED COLUMNSTORE RECURSIVE EXTERNAL FOREIGN VIRTUAL CONSTRAINT AGGREGATE PRIMARY XML CACHED MEMORY SHARDED IMMUTABLE BLOCKCHAIN STABLE');
const ROUTINE_ENDS = words('PROCEDURE PROC FUNCTION TRIGGER EVENT VIEW PACKAGE');

class Routines extends Definitions {
  // ---- Definitions

  create(token = this.take(), isAlter = false) {
    const props = {}, has = new Set(); if (isAlter) props.isAlter = true; if (this.is('OR') && this.next(1, 'REPLACE', 'ALTER')) { this.at += 2; props.orReplace = true; }
    for (;;) {
      if (this.is('DEFINER', 'ALGORITHM', 'SQL') && !this.symbol('.', 1)) { while (!this.isOver && !(this.kindAt() === 'word' && ROUTINE_ENDS.has(this.token.upper))) this.take(); } else if (this.is('AND') || this.kindAt() !== 'word' || !MODIFIERS.has(this.token.upper)) break; else has.add(this.take().upper);
    }
    if (has.has('TEMPORARY') || has.has('TEMP') || has.has('PRIVATE')) { if (this.server || this.oracle && !has.has('GLOBAL') && !has.has('PRIVATE')) this.fail(); props.temporary = true; } if (has.has('MATERIALIZED')) props.materialized = true; if (has.has('UNIQUE')) props.unique = true; if (this.server && has.has('FULLTEXT')) props.isFullText = true; const kind = this.token?.kind === 'word' ? this.token.upper : '';
    switch (kind) {
      case 'TABLE': this.take(); return has.has('VIRTUAL') ? this.virtualTable(token, props) : this.createTable(token, props); case 'VIEW': if (this.oracle && props.materialized && this.next(1, 'LOG') && this.next(2, 'ON')) break; this.take(); return this.createView(token, props); case 'INDEX': this.take(); return this.createIndex(token, props);
      case 'PROCEDURE': case 'PROC': case 'FUNCTION': this.take(); return this.createRoutine(token, kind === 'FUNCTION' ? 'FUNCTION' : 'PROCEDURE', props); case 'TRIGGER': this.take(); return this.createTrigger(token, props);
      case 'EVENT': if (this.mysql) { this.take(); props.target = this.definitionTarget(props); this.passTo('DO'); this.take(); return this.node('create-routine', token.start, { token, what: 'EVENT', parameters: [], ...props, body: this.bareBody() }); } break;
      case 'PACKAGE': if (this.oracle || this.mysql) { this.take(); return this.package(token, props); } break; case 'RULE': if (this.postgres) this.passRule(); break; case 'TYPE': case 'DOMAIN': this.take(); return this.createType(token, props, kind === 'DOMAIN'); default:
    }
    // CREATE SCHEMA a CREATE TABLE b … of PostgreSQL and Oracle is one statement.
    if (!kind) this.fail(); return kind === 'SCHEMA' && (this.postgres || this.oracle || this.server || this.dialect === 'hsqldb') ? this.createSchema(token) : this.other(token);
  }
  /** The statements in it are read on their own, each up to the next one; where one of them is not understood nothing of any is. */
  createSchema(token) {
    const { at, tokens } = this, elements = [], isPrivilege = () => { const { upper, value } = tokens[this.at - 1]; return GIVERS.has(upper || value); };
    // SQL Server knows only tables, views and privileges in it: another CREATE is a statement of its own.
    const isApart = () => this.server && this.is('CREATE') && !this.next(1, 'TABLE', 'VIEW') && !isPrivilege(), isNew = () => this.is('CREATE', 'GRANT', 'REVOKE') && !this.next(1, 'OPTION') && !(this.server && (isApart() || isPrivilege()));
    // A query behind AS, UNION or the queries of a WITH goes on, though its SELECT begins a line.
    const pass = () => { let isLed = false; while (!this.isOver && !isNew()) { const before = tokens[this.at - 1]?.upper, isOn = LEADS.has(before) || isLed && this.is('SELECT'); if (this.is('WITH') && before === 'AS') isLed = true; else if (this.is('SELECT')) isLed = false; if (isApart()) return; if (!isOn && !this.is('CREATE', 'GRANT', 'REVOKE') && (this.server ? this.startsLine() && this.startsStatement() : this.isNext())) return; if (this.symbol('(') && this.token.close) this.skipParens(); else this.take(); } };
    pass(); const props = { token, word: 'CREATE', elements }; if (!isNew()) return this.node('other', token.start, { token, word: 'CREATE' });
    try { while (!this.isOver && isNew()) { const from = this.at; this.take(); pass(); const to = this.at; this.at = from; if (to < tokens.length) this.tokens = tokens.slice(0, to); elements.push(this.statement()); if (this.at !== to) this.fail(); this.tokens = tokens; } return this.node('create-schema', token.start, props); } catch (error) { if (error !== unknown) throw error; this.tokens = tokens; this.at = at; return this.other(token, 'CREATE', 'GRANT', 'REVOKE'); }
  }
  /** CREATE RULE … DO ALSO (INSERT …; UPDATE …): goes over the parenthesis, whose semicolons end nothing. Nobody reads what new and old mean in it. */
  passRule() {
    const { at } = this; while (!this.isOver && !this.is('DO') && !this.isNext()) this.pass(); this.accept('DO'); this.accept('ALSO', 'INSTEAD');
    if (this.symbol('(')) { let depth = 0; for (let end = this.at; this.tokens[end] && this.tokens[end].kind !== 'end'; end++) { const { kind, value } = this.tokens[end]; if (kind !== 'symbol') continue; if (value === '(') depth++; else if (value === ')' && --depth === 0) { this.at = end + 1; return; } } } this.at = at;
  }
  alter() {
    const token = this.take(); this.isAlter = !this.is('SESSION', 'SYSTEM', 'SEQUENCE'); if (this.mysql) { const { at } = this; if (this.dialect === 'mariadb') this.accept('ONLINE'); this.accept('IGNORE'); if (!this.is('TABLE')) this.at = at; } if (this.accept('TABLE')) return this.alterTable(token); if ((this.server || this.mysql) && (this.is('PROCEDURE', 'PROC', 'FUNCTION', 'TRIGGER', 'VIEW', 'DEFINER', 'ALGORITHM', 'SQL') || this.mysql && this.is('EVENT'))) { const { at } = this, made = this.attempt(() => this.create(token, true)); if (made) return made; this.at = at; }
    // ALTER EXTENSION x DROP TABLE t, ALTER VIEW v ALTER COLUMN a: such a line goes on with the same change.
    if (this.is('DEFAULT')) return this.other(token, 'GRANT', 'REVOKE'); return this.is('EXTENSION', 'PUBLICATION', 'SUBSCRIPTION', 'OPERATOR') ? this.other(token, 'DROP') : this.other(token);
  }
  package(token, props) { props.isBody = Boolean(this.accept('BODY')); props.target = this.definitionTarget(props); if (this.mysql) this.passMariaHead(); else { this.passTo('IS', 'AS'); this.take(); } props.declarations = this.declarations('END', 'BEGIN', ...this.mysql ? ['SET', 'SELECT', 'INSERT', 'CALL'] : []); if (this.is('BEGIN')) props.body = this.block(); else { if (!this.is('END')) { const { start } = this.token; props.body = this.node('block', start, { isBare: true, declarations: [], body: this.statements('END'), handlers: [] }); } this.expect('END'); if (this.isName()) props.endName = this.take(); } this.acceptSymbol(';'); return this.node('package', token.start, { token, ...props }); }

  /** MariaDB has a package without AS, too. */
  passMariaHead() { for (;;) { if (this.accept('COMMENT')) this.take(); else if (this.is('SQL') && this.next(1, 'SECURITY')) this.at += 3; else break; } this.accept('IS', 'AS'); }
  createRoutine(token, what, props) {
    Object.assign(props, { token, what, target: this.definitionTarget(props) }); if (this.server && this.symbol(';') && this.kindAt(1) === 'number') this.at += 2; this.routineHead(props);
    if (this.oracle || this.mysql && this.is('AS', 'IS')) { if (this.is('IS', 'AS')) { this.take(); this.oracleBody(props); } else if (this.isOver) return this.node('create-routine', token.start, props); else this.fail(); return this.node('create-routine', token.start, props); }
    if (this.server) {
      if (!this.accept('AS') && !this.is('BEGIN', 'RETURN', 'SELECT')) this.fail(); if (this.is('EXTERNAL')) { this.skipRest(); props.isExternal = true; return this.node('create-routine', token.start, props); }
      if (props.returnsTable === true && this.is('RETURN')) { const { start: from } = this.token, own = this.take(), query = this.with(true), only = this.node('return', from, { token: own, query }); props.body = this.node('block', from, { isBare: true, declarations: [], body: [only], handlers: [] }); return this.node('create-routine', token.start, props); }
      // The rest of the batch belongs to a procedure, whatever stands there; a function has one statement, its block.
      const { start: from } = this.token ?? this.fail(), body = what === 'FUNCTION' ? [this.only()] : this.statements(); props.body = this.node('block', from, { isBare: true, declarations: [], body, handlers: [] }); return this.node('create-routine', token.start, props);
    }
    if (this.postgres) return this.postgresRoutine(token, props); if (this.dialect === 'h2' || this.dialect === 'hsqldb' || this.dialect === 'derby') { if (!this.is('BEGIN', 'RETURN')) { this.skipRest(); props.isExternal = true; return this.node('create-routine', token.start, props); } }
    if (this.dialect === 'firebird' && this.accept('AS')) { this.accept('DECLARE'); } if (this.is('SONAME')) { this.skipRest(); props.isExternal = true; return this.node('create-routine', token.start, props); }
    props.body = this.bareBody(); return this.node('create-routine', token.start, props);
  }
  /** Parameters, RETURNS and the properties before the body. */
  routineHead(props) {
    props.parameters = this.symbol('(') ? (this.take(), this.parameters(')')) : this.server && this.kindAt() === 'variable' ? this.parameters() : [];
    for (;;) {
      if (this.is('RETURNS', 'RETURN') && !(this.server && this.is('RETURN')) && !props.returns && !props.returnsTable) {
        this.take(); if (this.server && this.kindAt() === 'variable') { props.returnVariable = this.take(); this.expect('TABLE'); props.returnsTable = this.tableDefinition(); }
        else if (this.oracle && this.is('SELF') && this.next(1, 'AS')) { this.at += 2; if (this.isName()) this.take(); } else if (this.is('TABLE') && (this.server || this.symbol('(', 1))) { this.take(); props.returnsTable = this.symbol('(') ? this.columnDefinitions() : true; } else props.returns = this.type();
      } else if (this.oracle && this.is('RETURN')) { this.take(); props.returns = this.type(); }
      else if (this.server) { if (this.is('WITH') && !this.next(1, 'CHECK')) { this.take(); do { while (this.is('RECOMPILE', 'ENCRYPTION', 'SCHEMABINDING', 'EXECUTE', 'EXEC', 'AS', 'CALLER', 'SELF', 'OWNER', 'RETURNS', 'NULL', 'ON', 'INPUT', 'CALLED', 'INLINE', 'NATIVE_COMPILATION', 'OFF') && !(this.is('AS') && !this.next(1, 'CALLER', 'SELF', 'OWNER') && this.kindAt(1) !== 'string') || this.symbol('=') || this.kindAt() === 'string') this.take(); } while (this.acceptSymbol(',')); } else if (this.is('FOR') && this.next(1, 'REPLICATION')) this.at += 2; else return; }
      else if (this.mysql) { if (this.accept('LANGUAGE', 'COMMENT', 'CHARSET', 'COLLATE')) this.pass(); else if (this.accept('DETERMINISTIC', 'SQL', 'SECURITY', 'DEFINER', 'INVOKER', 'CONTAINS', 'READS', 'MODIFIES', 'DATA', 'NOT', 'NO', 'AGGREGATE')); else return; }
      else if (this.oracle) { if (this.is('DETERMINISTIC', 'PIPELINED', 'RESULT_CACHE', 'PARALLEL_ENABLE', 'AUTHID', 'CURRENT_USER', 'DEFINER', 'ACCESSIBLE', 'BY', 'SQL_MACRO', 'AGGREGATE', 'USING', 'RELIES_ON', 'SHARING', 'NONE', 'METADATA')) { if (this.take().upper === 'USING') this.path(); if (this.symbol('(')) this.skipParens(); } else if (this.is('COLLATE') || this.is('DEFAULT') && this.next(1, 'COLLATION')) { this.at += this.is('COLLATE') ? 1 : 2; this.path(); } else return; }
      else return;
    }
  }
  postgresRoutine(token, props) {
    let body; for (;;) {
      if (this.isOver || this.isNext()) break; if (this.accept('LANGUAGE')) props.language = this.take().value.toLowerCase();
      else if (this.is('AS') && this.kindAt(1) === 'string') { if (body) this.fail(); this.take(); body = this.take(); if (this.acceptSymbol(',')) { this.take(); body = undefined; } }
      else if (this.is('BEGIN')) { this.take(); this.expect('ATOMIC'); const from = this.last.start, list = this.statements('END'); this.expect('END'); props.body = this.node('block', from, { isBare: true, declarations: [], body: list, handlers: [] }); }
      else if (this.is('RETURN')) { const { start } = this.token, own = this.take(), value = this.expression(); props.body = this.node('block', start, { isBare: true, declarations: [], body: [this.node('return', start, { token: own, value })], handlers: [] }); }
      else if (this.is('SET')) { this.take(); this.path(); if (this.accept('FROM')) { this.take(); continue; } if (!this.accept('TO')) this.expectSymbol('='); this.list(() => this.take()); } else if (this.symbol('(')) this.skipParens(); else this.take();
    }
    // Only these two languages are SQL; the text of the others is a program or the name of one. Without the word LANGUAGE the text itself says which one it is.
    const language = props.language ?? (body?.inside && /^\s*(?:begin|declare|<<)/iu.test(this.text.slice(...body.inside)) ? 'plpgsql' : 'sql');
    if (body && language !== 'sql' && language !== 'plpgsql') props.isExternal = true; else if (body) props.body = this.quotedBody(body, language); return this.node('create-routine', token.start, props);
  }
  /** The body of a routine of PostgreSQL, which it takes as a text. In simple quotes it stays one, as in the original, which looks only into $$ … $$. */
  quotedBody(token, language) {
    const [from, to] = token.inside, hidden = () => { const node = this.node('unknown', from, { hidden: tokenize(this.text, this.dialect, { from, to }).tokens }); node.end = to; return node; }; if (language !== 'plpgsql' && language !== 'sql' || token.quote === "'") return hidden();
    const { tokens, comments, open } = tokenize(this.text, this.dialect, { from, to }); if (open) return hidden(); this.options.comments.push(...comments); if (!tokens.length && language === 'sql') { const block = this.node('block', from, { isBare: true, declarations: [], body: [], handlers: [], token }); block.end = to; return block; }
    const inner = new this.constructor(this.text, tokens, { ...this.options, isRoutine: true, language });
    const made = inner.attempt(() => {
      if (language === 'sql') { const body = inner.statements(); if (inner.token) inner.fail(); return inner.node('block', from, { isBare: true, declarations: [], body, handlers: [] }); }
      // #variable_conflict use_column and other options stand before the block.
      while (inner.symbol('#')) inner.at += 3; let label; if (inner.symbol('<<')) label = inner.labelMark(); const block = inner.block(label); inner.acceptSymbol(';'); if (inner.token) inner.fail(); return block;
    });
    if (!made) return hidden(); made.token = token; return made;
  }
  oracleBody(props) {
    if (this.is('LANGUAGE', 'EXTERNAL', 'MLE')) { this.skipRest(); props.isExternal = true; return; } const { start } = this.token ?? this.fail(), declarations = this.declarations('BEGIN'); const block = this.block(); block.declarations = declarations; block.start = start; props.body = block; this.acceptSymbol(';');
  }
  /** A single statement as the body of a routine: a block, or what stands for one. */
  bareBody() { const { start } = this.token ?? this.fail(), only = this.only(); return only.kind === 'block' ? only : this.node('block', start, { isBare: true, declarations: [], body: [only], handlers: [] }); }
  only() { const before = this.options; this.options = { ...before, isRoutine: true }; try { return this.routineStatement(); } finally { this.options = before; } }
  /** PROCEDURE or FUNCTION inside a block, a package or the WITH of a query. */
  localRoutine(isListed = false) {
    const token = this.take(), { start } = this.token ?? this.fail(), props = { token, what: token.upper, isLocal: true, target: this.node('table', start, { parts: [this.name()] }) }; this.routineHead(props); if (this.accept('IS', 'AS')) this.oracleBody(props); else { if (this.mysql && !this.symbol(';')) props.body = this.bareBody(); if (!isListed) this.expectSymbol(';'); } return this.node('create-routine', token.start, props);
  }

  parameters(end) {
    const found = []; if (end && this.acceptSymbol(end)) return found; do found.push(this.parameter()); while (this.acceptSymbol(',')); if (end) this.expectSymbol(end); return found;
  }
  parameter() {
    const { start } = this.token ?? this.fail(), props = {}, mode = () => { const word = this.accept('IN', 'OUT', 'INOUT', 'VARIADIC'); if (word) { props.mode = word.upper; if (word.upper === 'IN' && this.accept('OUT')) props.mode = 'INOUT'; } };
    if (this.server) { props.name = this.kindAt() === 'variable' ? this.take() : this.fail(); this.accept('AS'); props.type = this.type(); this.accept('VARYING'); if (this.accept('NOT')) this.expect('NULL'); else this.accept('NULL'); if (this.acceptSymbol('=')) props.value = this.expression(); if (this.accept('OUT', 'OUTPUT')) props.mode = 'OUT'; if (this.accept('READONLY')) props.isReadOnly = true; return this.node('parameter-definition', start, props); }
    if (!this.oracle) mode(); const unnamed = !this.oracle && !this.mysql && (this.symbol(',', 1) || this.symbol(')', 1) || this.symbol('(', 1) || this.symbol('[', 1) || this.symbol('.', 1) || this.symbol('=', 1) || this.next(1, 'DEFAULT', 'VARYING', 'PRECISION', 'WITH', 'WITHOUT'));
    if (!unnamed) props.name = this.ownName(); mode(); if (this.oracle) this.accept('NOCOPY'); props.type = this.type(); if (this.accept('DEFAULT') || this.acceptSymbol(':=') || this.acceptSymbol('=')) props.value = this.expression(); return this.node('parameter-definition', start, props);
  }

  createTrigger(token, props) {
    props.token = token; props.target = this.definitionTarget(props); props.events = []; const list = more => { do { const event = this.take(); if (event.kind !== 'word') this.fail(); props.events.push(event.upper); if (event.upper === 'UPDATE' && this.accept('OF')) props.columns = this.list(() => this.columnName()).items; } while (more()); }, on = () => {
      this.expect('ON'); const { start } = this.token ?? this.fail();
      // Of Oracle: ON DATABASE, ON SCHEMA, ON app.SCHEMA.
      if (this.oracle) { this.accept('PLUGGABLE'); if (!this.symbol('.', 1) && this.accept('DATABASE', 'SCHEMA')) return; if (this.symbol('.', 1) && this.next(2, 'SCHEMA')) { this.at += 3; return; } }
      if (this.accept('NESTED')) { this.expect('TABLE'); this.name(); this.expect('OF'); props.isNested = true; } props.table = this.node('table', start, { parts: this.path() });
    };
    const timing = () => { const word = this.accept('BEFORE', 'AFTER', 'INSTEAD', 'FOR'); if (word?.upper === 'INSTEAD') this.expect('OF'); props.timing = { INSTEAD: 'INSTEAD OF', FOR: this.server ? 'AFTER' : 'COMPOUND' }[word?.upper] ?? word?.upper; };
    if (this.server) {
      this.expect('ON'); if (this.is('ALL') && this.next(1, 'SERVER')) this.at += 2; else if (this.is('DATABASE') && this.next(1, 'FOR', 'AFTER', 'WITH')) this.take(); else { const { start } = this.token ?? this.fail(); props.table = this.node('table', start, { parts: this.path() }); } if (this.accept('WITH')) while (!this.is('FOR', 'AFTER', 'INSTEAD')) this.pass(); timing(); list(() => this.acceptSymbol(',')); if (this.accept('WITH')) this.expect('APPEND'); if (this.accept('NOT')) { this.expect('FOR'); this.expect('REPLICATION'); }
      this.expect('AS'); if (this.is('EXTERNAL')) { this.skipRest(); return this.node('create-trigger', token.start, props); } const { start } = this.token ?? this.fail(); props.level = 'STATEMENT'; props.body = this.node('block', start, { isBare: true, declarations: [], body: this.statements(), handlers: [] }); return this.node('create-trigger', token.start, props);
    }
    timing(); list(() => this.accept('OR') || this.dialect === 'h2' && this.acceptSymbol(',')); on(); props.names = {}; props.renamed = {}; if (this.accept('FROM')) this.path();
    for (;;) {
      if (this.is('REFERENCING')) { this.take(); while (this.is('NEW', 'OLD', 'PARENT')) { const word = this.take(); this.accept('ROW', 'TABLE'); this.accept('AS'); const name = this.name(); props.names[word.upper] = name.value; props.renamed[word.upper] = { word, name }; } }
      else if (this.is('FOR')) { this.take(); this.accept('EACH'); props.level = this.expect('ROW', 'STATEMENT').upper; } else if (this.is('WHEN')) { this.take(); props.condition = this.expression(); }
      else if (this.is('FOLLOWS', 'PRECEDES')) { this.take(); this.list(() => this.path()); } else if (this.is('NOT', 'DEFERRABLE', 'INITIALLY', 'DEFERRED', 'IMMEDIATE', 'ENABLE', 'DISABLE', 'FORWARD', 'REVERSE', 'CROSSEDITION')) this.take(); else if (this.dialect === 'h2' && this.is('QUEUE', 'NOWAIT')) { if (this.take().upper === 'QUEUE') this.take(); } else break;
    }
    // The class of a trigger of H2 may stand there as a text.
    if (this.dialect === 'h2' && this.accept('AS')) { props.source = this.prefix(); return this.node('create-trigger', token.start, props); }
    if (this.is('EXECUTE') || this.is('CALL')) { this.take(); this.accept('FUNCTION', 'PROCEDURE'); props.call = this.kindAt() === 'string' ? this.prefix() : this.dialect === 'h2' && this.isName() && !this.symbol('(', 1) ? this.node('string', this.token.start, { token: this.take() }) : this.named(); return this.node('create-trigger', token.start, props); }
    if (this.oracle && this.is('COMPOUND')) { props.body = this.compound(); this.acceptSymbol(';'); return this.node('create-trigger', token.start, props); }
    if (this.oracle) { props.body = this.block(); this.acceptSymbol(';'); } else props.body = this.bareBody(); return this.node('create-trigger', token.start, props);
  }

  /** COMPOUND TRIGGER of Oracle: a bare block whose statements are the blocks of its sections, each with its timing. */
  compound() {
    const { start } = this.take(); this.expect('TRIGGER'); const declarations = this.declarations('BEFORE', 'AFTER', 'INSTEAD', 'END'), body = [], words = () => { let found = ''; while (this.is('BEFORE', 'AFTER', 'INSTEAD', 'OF', 'EACH', 'ROW', 'STATEMENT')) found += (found && ' ') + this.take().upper; return found; };
    while (this.is('BEFORE', 'AFTER', 'INSTEAD')) { const from = this.token.start, timing = words(); this.expect('IS', 'AS'); const own = this.declarations('BEGIN'), block = this.block(undefined, words); block.start = from; block.timing = timing; block.declarations = own; body.push(block); this.expectSymbol(';'); }
    this.expect('END'); const endName = this.isName() ? this.take() : undefined; return this.node('block', start, { isBare: true, declarations, body, handlers: [], endName });
  }

  // ---- Blocks

  /** The statements up to one of the words, or to the end. Each that is not known is passed over alone. */
  statements(...ends) {
    const before = this.options, found = []; if (!before.isRoutine) this.options = { ...before, isRoutine: true };
    try {
      for (;;) {
        while (this.symbol(';')) this.at++;
        const { token } = this; if (token === undefined || token.kind === 'end') return found;
        if (token.kind === 'word' && ends.includes(token.upper) && !(token.upper === 'EXCEPTION' && !this.next(1, 'WHEN'))) return found;
        if (this.is('END', 'ELSE')) this.fail();
        found.push(this.passing('list', () => { const made = this.routineStatement(); if (!this.isFinished() && made.kind !== 'label' && !(this.server && this.is('END', 'ELSE'))) this.fail(); return made; }));
      }
    } finally { this.options = before; }
  }
  /** Reads a statement of a block; what is not known goes up to the next semicolon. */
  passing(what, own) {
    const read = () => this.once(what, own), { at } = this, again = () => { this.isLenient = true; const made = this.attempt(read); this.isLenient = false; return made; }, made = this.attempt(read) ?? (this.isLenient ? undefined : again()); if (made) return made; this.at = at;
    if (this.server) this.passServer(); else while (!this.isOver) { if (this.symbol('(') && this.token.close) this.skipParens(); else this.at++; } return this.unknownNode(at);
  }
  passServer() {
    // The ELSE and END of a CASE are no end of a block, and the first SET behind UPDATE is no statement.
    let cases = 0, isOpen = this.is('UPDATE'); do { if (this.symbol('(') && this.token.close) this.skipParens(); else { if (this.is('CASE')) cases++; else if (cases && this.is('END')) cases--; else if (this.is('SET')) isOpen = false; this.at++; } } while (!this.isOver && !(this.startsLine() && (this.startsStatement() && !(isOpen && this.is('SET')) || !cases && this.is('END', 'ELSE'))));
  }
  /** SQL Server needs no semicolon between statements: this tells whether one begins here. */
  startsStatement() { const { token } = this; return token !== undefined && (token.kind === 'word' && SERVER_STARTS.has(token.upper) || this.isLabel()); }
  isFinished() {
    if (this.isOver) return true; if (this.server) return this.startsStatement();
    // Where a semicolon is missing, a line that begins like a statement is one.
    return !this.options.isRoutine && this.kindAt() === 'word' && (LINE_STARTS.has(this.token.upper) && this.startsLine() || this.startsNext());
  }
  /**
   * Whether another statement begins here although the one before it has no semicolon: what is only passed over, as the rest of a DROP or a GRANT, ends there. A line whose first words are not
   * certain counts only where all of its statement can be read. Of the one that follows that one the first words are enough. A list of privileges goes on behind a comma, TRUNCATE
   * and ANALYZE with DROP STORAGE and DROP HISTOGRAM.
   */
  isNext() {
    const before = this.tokens[this.at - 1]; if (before && (before.value === ',' || before.kind === 'word' && GOES_ON.has(before.upper))) return false; if (this.startsNext()) return true;
    if (this.isAlter && this.is('ALTER', 'DROP') || this.is('DROP') && this.next(1, 'STORAGE', 'HISTOGRAM')) return false; if (this.server || this.isAhead) return !this.server && this.is('SELECT') && this.startsLine() && !this.isLed(this.at); if (this.options.isRoutine || this.kindAt() !== 'word' || !LINE_STARTS.has(this.token.upper) && !this.is('WITH') || !this.startsLine() || this.isLed(this.at)) return false;
    return this.canRead();
  }
  /** Whether a whole statement can be read from here on. In all, no more is read ahead than some times the text, so that a long one with many such lines takes no longer than others. */
  canRead() {
    const { at, depth, isLoose, isLenient, isAlter } = this; if (this.is('TRUNCATE') && this.next(1, 'PARTITION', 'SUBPARTITION') || this.readAhead > 4 * this.tokens.length + 20_000) return false; this.isAhead = true; this.isLenient = false;
    try { this.statement(); return this.isFinished(); } catch (error) { if (error !== unknown) throw error; return false; } finally { this.readAhead = (this.readAhead ?? 0) + Math.max(0, this.at - at) + 1; this.at = at; this.depth = depth; this.isAhead = false; this.isLoose = isLoose; this.isLenient = isLenient; this.isAlter = isAlter; }
  }
  isLabel() {
    const { token } = this, sign = this.tokens[this.at + 1]; if (token?.kind !== 'word' && token?.kind !== 'name' || sign === undefined || sign.start !== token.end && !this.symbol(':', 1)) return false;
    // label:select … was read as a parameter with the name select.
    if (sign.kind === 'parameter' && sign.value[0] === ':' && (this.server || this.mysql) && (token.kind === 'name' || !SERVER_STARTS.has(token.upper))) { const word = this.text.slice(sign.start + 1, sign.end); this.tokens.splice(this.at + 1, 1, new Token('symbol', sign.start, sign.start + 1, ':', ':'), new Token('word', sign.start + 1, sign.end, word, word.toUpperCase())); return true; }
    return sign.kind === 'symbol' && sign.value === ':';
  }
  labelMark() { this.expectSymbol('<<'); const name = this.name(); this.expectSymbol('>>'); return name; }

  /** The statements of a block. Where the head of an IF or a loop is half typed, its END IF or END LOOP is left over: that is no end of the block. */
  ofBlock(...ends) {
    const found = this.statements(...ends); while (!this.server && this.is('END') && this.next(1, 'IF', 'LOOP', 'CASE', 'WHILE', 'REPEAT')) { const { at } = this; this.at += 2; found.push(this.unknownNode(at), ...this.statements(...ends)); } return found;
  }
  /** end: reads what stands behind END where that is no name. */
  block(label, end) {
    const { start } = this.token ?? this.fail(), props = { label, declarations: [] }; if (this.is('DECLARE')) { props.declareToken = this.take(); props.declarations = this.declarations('BEGIN'); }
    if (!this.hasEnd()) this.fail(); const read = () => this.bodyOf(start, props, end); return end ? read() : this.once('block', read);
  }
  /** Whether an END is left at all. A script for another server can be full of BEGIN; … COMMIT; and each of them would be read up to the end of the text. */
  hasEnd() {
    const { start } = this.token ?? this.fail(); let { ends } = this;
    if (!ends || start < ends.from || start >= ends.to) { ends = this.ends = { from: start, to: Infinity, last: -1 }; for (let { at } = this; at < this.tokens.length; at++) { const token = this.tokens[at]; if (token.kind === 'end') { ends.to = token.start; break; } if (token.kind === 'word' && token.upper === 'END') ends.last = token.start; } }
    return ends.last > start;
  }
  bodyOf(start, props, end) {
    props.beginToken = this.expect('BEGIN'); if (this.accept('NOT')) this.expect('ATOMIC'); props.body = this.ofBlock('END', 'EXCEPTION'); props.handlers = [];
    if (this.is('EXCEPTION')) {
      props.exceptionToken = this.take(); while (this.is('WHEN')) { const own = this.take(), conditions = []; do conditions.push(this.kindAt() === 'name' || this.kindAt() === 'word' ? (part => { if (this.kindAt() === 'string') this.take(); return part; })(this.named()) : this.prefix()); while (this.accept('OR')); this.expect('THEN'); props.handlers.push(this.node('handler', own.start, { token: own, conditions, body: this.ofBlock('WHEN', 'END') })); }
    }
    props.endToken = this.expect('END'); if (end) end(); else if (this.isName() && !this.isOver && !(this.server && this.startsStatement())) props.endName = this.take(); return this.node('block', start, props);
  }
  /** What stands before BEGIN in Oracle and PL/pgSQL. */
  declarations(...ends) {
    const found = []; for (;;) { while (this.symbol(';')) this.at++; if (this.token === undefined || this.token.kind === 'end') this.fail(); if (this.is(...ends)) return found; found.push(this.is('PROCEDURE', 'FUNCTION') && this.isName(1) ? this.localRoutine() : this.passing('declaration', () => { const made = this.declaration(); if (!this.symbol(';')) this.fail(); return made; })); }
  }
  declaration() {
    const { start } = this.token; this.accept('DECLARE'); if (this.is('PRAGMA')) return this.other(this.take());
    if (this.is('CURSOR') && (this.isName(1) || this.isLenient)) { this.take(); return this.cursor(start, this.ownName()); }
    if (this.is('TYPE', 'SUBTYPE') && (this.isName(1) || this.isLenient) && this.next(2, 'IS')) return this.typeDefinition(start);
    const name = this.ownName(); if (this.accept('EXCEPTION')) return this.node('exception-definition', start, { name }); if (this.accept('ALIAS')) { this.expect('FOR'); return this.node('alias-definition', start, { name, value: this.cursorName() }); }
    if (this.postgres && (this.is('CURSOR') || this.is('SCROLL', 'NO') && this.next(1, 'CURSOR', 'SCROLL'))) { this.accept('NO'); this.accept('SCROLL'); this.expect('CURSOR'); return this.cursor(start, name); }
    return this.variable(start, name);
  }
  typeDefinition(start) {
    const isSub = this.take().upper === 'SUBTYPE', props = { name: this.ownName() }; this.take();
    if (isSub) { props.what = 'SUBTYPE'; props.base = this.type(); if (this.accept('RANGE')) { this.expression(COMPARE + 1); this.expectSymbol('..'); this.expression(COMPARE + 1); } if (this.accept('NOT')) this.expect('NULL'); }
    else if (this.accept('RECORD')) { props.what = 'RECORD'; props.fields = this.fields(); } else if (this.accept('REF')) { this.expect('CURSOR'); props.what = 'REF CURSOR'; if (this.accept('RETURN')) props.base = this.type(); } else if (this.is('TABLE', 'VARRAY', 'VARYING')) this.collection(props); else this.fail();
    return this.node('type-definition', start, props);
  }
  /** What stands behind the name of an object type of Oracle: its fields and methods, or the bodies of these. */
  objectType(props, made) {
    if (this.isOver) return made(); while (this.is('AUTHID', 'FORCE', 'OID', 'SHARING', 'ACCESSIBLE')) { if (this.take().upper !== 'FORCE') { this.accept('BY'); if (this.symbol('(')) this.skipParens(); else this.take(); } }
    const traits = () => { while (this.is('MAP', 'ORDER', 'MEMBER', 'STATIC', 'CONSTRUCTOR', 'OVERRIDING', 'FINAL', 'INSTANTIABLE') || this.is('NOT') && this.next(1, 'FINAL', 'INSTANTIABLE', 'OVERRIDING')) this.take(); };
    if (props.isBody) { this.expect('IS', 'AS'); props.members = []; while (!this.is('END')) { traits(); props.members.push(this.is('FUNCTION', 'PROCEDURE') ? this.localRoutine() : this.fail()); while (this.symbol(';')) this.at++; } this.take(); this.acceptSymbol(';'); return made(); }
    if (this.accept('UNDER')) { props.what = 'OBJECT'; props.under = this.node('table', this.token?.start, { parts: this.path() }); } else { this.expect('IS', 'AS'); if (this.is('TABLE', 'VARRAY', 'VARYING')) { this.collection(props); this.acceptSymbol(';'); return made(); } this.expect('OBJECT'); props.what = 'OBJECT'; }
    const members = []; if (this.symbol('(')) props.fields = this.fields(() => { const { at } = this; if (this.is('PRAGMA')) { this.take(); this.take(); if (this.symbol('(')) this.skipParens(); return null; } traits(); if (!this.is('FUNCTION', 'PROCEDURE') || !this.isName(1)) { this.at = at; return undefined; } members.push(this.localRoutine(true)); return null; }).filter(Boolean);
    traits(); props.members = members; this.acceptSymbol(';'); return made();
  }
  variable(start, name) {
    const props = { name }; if (this.accept('CONSTANT')) props.isConstant = true; if (this.oracle && this.is('REF')) this.take(); props.type = this.type(); if (this.accept('COLLATE')) this.path(); if (this.accept('NOT')) { this.expect('NULL'); props.notNull = true; } else if (this.oracle) this.accept('NULL');
    if (this.accept('DEFAULT') || this.acceptSymbol(':=') || this.acceptSymbol('=')) props.value = this.expression(); return this.node('variable-definition', start, props);
  }
  cursor(start, name) {
    const props = { name, parameters: [] }; while (this.is('INSENSITIVE', 'SCROLL', 'NO', 'WITHOUT', 'WITH', 'HOLD', 'LOCAL', 'GLOBAL', 'FORWARD_ONLY', 'STATIC', 'KEYSET', 'DYNAMIC', 'FAST_FORWARD', 'READ_ONLY', 'SCROLL_LOCKS', 'OPTIMISTIC', 'TYPE_WARNING')) this.take();
    if (this.symbol('(')) { this.take(); props.parameters = this.parameters(')'); } if (this.accept('RETURN')) props.returns = this.type(); if (this.accept('FOR', 'IS')) { if (this.mysql && this.isName() && !this.startsQuery()) props.statement = this.name(); else { props.query = this.with(true); if (this.server && this.is('FOR')) { this.take(); if (this.accept('UPDATE')) { if (this.accept('OF')) this.list(() => this.columnName()); } else { this.expect('READ'); this.expect('ONLY'); } } } } return this.node('cursor-definition', start, props);
  }
  /** DECLARE of MySQL and SQL Server. */
  declare() {
    const token = this.take(), { start } = token;
    if (this.server) {
      if (this.kindAt() !== 'variable') { const name = this.name(); while (!this.is('CURSOR')) { if (this.isOver) this.fail(); this.take(); } this.take(); return this.cursor(start, name); }
      const variables = this.list(() => {
        const { start: from } = this.token ?? this.fail(), name = this.kindAt() === 'variable' ? this.take() : this.fail(); this.accept('AS'); if (this.is('TABLE') && this.symbol('(', 1)) { this.take(); return this.node('variable-definition', from, { name, table: this.tableDefinition() }); }
        if (this.accept('CURSOR')) return this.node('variable-definition', from, { name, isCursor: true }); const props = { name, type: this.type() }; if (this.accept('NOT')) this.expect('NULL'); else this.accept('NULL'); if (this.acceptSymbol('=')) props.value = this.expression(); return this.node('variable-definition', from, props);
      }).items; return this.node('declare', start, { token, variables });
    }
    if (this.is('EXIT', 'CONTINUE', 'UNDO') && this.next(1, 'HANDLER')) { const action = this.take().upper; this.take(); this.expect('FOR'); const conditions = this.list(() => { if (this.accept('SQLSTATE')) { this.accept('VALUE'); return this.prefix(); } if (this.acceptAll('NOT', 'FOUND')) return this.node('name', this.tokens[this.at - 2].start, { parts: [this.last] }); return this.prefix(); }).items; return this.node('handler', start, { token, action, conditions, body: [this.routineStatement()] }); }
    const names = this.list(() => this.ownName()).items, [name] = names; if (this.accept('CURSOR')) return this.cursor(start, name); if (this.accept('CONDITION')) { this.expect('FOR'); this.skipRest(); return this.node('condition-definition', start, { name }); }
    const type = this.type(); if (this.accept('COLLATE')) this.take(); if (this.accept('NOT')) this.expect('NULL'); const value = this.accept('DEFAULT') || this.acceptSymbol(':=') ? this.expression() : undefined;
    // The names share what follows them, so the statement keeps it.
    return this.node('declare', start, { token, variables: names.map(item => { const made = this.node('variable-definition', item.start, { name: item }); made.end = item.end; return made; }), type, value });
  }
  /** The columns of TABLE (…) of SQL Server, as those of CREATE TABLE. */
  tableDefinition() {
    const open = this.expectSymbol('('), columns = [], constraints = []; do { if (this.symbol(')')) break; if (this.isConstraint()) constraints.push(this.tableConstraint()); else columns.push(this.columnDefinition()); } while (this.acceptSymbol(',') || this.isConstraint()); this.expectSymbol(')'); return this.node('table-definition', open.start, { columns, constraints });
  }

  // ---- Statements

  /** A condition up to a word. What is not known of it is passed over, and the statements behind it are still read. */
  condition(...ends) {
    const { at } = this, found = this.attempt(() => { const made = this.expression(); if (!this.is(...ends)) this.fail(); return made; }); if (found) return found;
    while (!this.is(...ends)) { if (this.isOver) this.fail(); if (this.symbol('(')) this.skipParens(); else if (this.is('CASE')) { let depth = 0; do { if (this.is('CASE')) depth++; else if (this.is('END')) depth--; this.at++; } while (depth && !this.isOver); } else this.at++; } return this.unknownNode(at);
  }
  /** WHEN 1, 2 THEN: several values are a tuple with isList. */
  values() {
    const { at } = this, found = this.attempt(() => { const { items } = this.list(() => this.expression()); if (!this.is('THEN')) this.fail(); return items.length > 1 ? this.node('tuple', items[0].start, { items, isList: true }) : items[0]; }); if (found) return found; this.at = at; return this.condition('THEN');
  }
  /** A statement of a block, with the words that only stand there. */
  routineStatement() {
    const { token } = this; this.isLoose = false; if (token === undefined) this.fail(); const { start } = token;
    return this.deeper(() => {
      if (this.symbol('<<')) return this.node('label', start, { name: this.labelMark() });
      if (this.isLabel()) { if (this.server) { const name = this.take(); this.take(); return this.node('label', start, { name }); } if (this.next(2, 'BEGIN', 'LOOP', 'WHILE', 'REPEAT', 'FOR')) { const label = this.take(); this.take(); const made = this.is('BEGIN') ? this.block(label) : this.loop(label); made.start = start; return made; } }
      if (token.kind !== 'word') return this.server || this.mysql ? this.statement() : this.assignOrCall(); if (this.server) return this.serverStatement();
      if ((this.symbol(':=', 1) || this.symbol('.', 1) || this.symbol('[', 1) || this.postgres && this.symbol('=', 1)) && !this.mysql) return this.assignOrCall();
      switch (token.upper) {
        case 'BEGIN': if (this.symbol(';', 1) && !this.oracle) break; return this.block();
        case 'DECLARE': return this.mysql ? this.declare() : this.block(); case 'IF': return this.if(); case 'CASE': return this.caseStatement(); case 'LOOP': case 'WHILE': case 'FOR': case 'FOREACH': case 'FORALL': case 'REPEAT': return this.loop();
        case 'GOTO': this.take(); return this.node('goto', start, { token, label: this.name() }); case 'NULL': this.take(); return this.node('null-statement', start, { token });
        case 'LEAVE': case 'EXIT': case 'ITERATE': case 'CONTINUE': { this.take(); const label = this.isName() && !this.is('WHEN') ? this.name() : undefined, when = this.accept('WHEN') ? this.expression() : undefined; return this.node(token.upper === 'LEAVE' || token.upper === 'EXIT' ? 'leave' : 'iterate', start, { token, word: token.upper, label, when }); }
        case 'RETURN': return this.return(token);
        case 'OPEN': return this.open(); case 'FETCH': return this.fetch(); case 'CLOSE': this.take(); return this.node('close', start, { cursor: this.cursorName() });
        case 'RAISE': case 'SIGNAL': case 'RESIGNAL': case 'ASSERT': return this.raise();
        // PERFORM is SELECT whose rows nobody wants.
        case 'PERFORM': token.upper = 'SELECT'; try { return this.node('perform', start, { token, query: this.query() }); } finally { token.upper = 'PERFORM'; }
        case 'EXECUTE': if (this.oracle ? !this.next(1, 'IMMEDIATE') : !this.postgres) break; return this.executeString(); case 'GET': return this.diagnostics(); case 'PIPE': { this.take(); this.expect('ROW'); this.expectSymbol('('); const value = this.expression(); this.expectSymbol(')'); return this.node('return', start, { token, word: 'PIPE', value }); }
        default:
      }
      const found = this.at; if (this.isKnownStart()) return this.statement(); this.at = found; return this.assignOrCall();
    });
  }
  isKnownStart() { return this.is('SELECT', 'WITH') || this.is('INSERT', 'UPDATE', 'DELETE', 'MERGE', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'SET', 'CALL', 'VALUES', 'USE', 'START') && !this.symbol('(', 1) || this.is('REPLACE', 'EXPLAIN', 'BEGIN', 'RELEASE', 'EXECUTE', 'DEALLOCATE', 'DO') || this.mysql && this.is('LOAD') || this.kindAt() === 'word' && OTHER.has(this.token.upper) && !this.symbol('(', 1) && !this.symbol(';', 1); }
  /** x := 1, x.y(1) := 2, a_procedure(1), a_procedure */
  assignOrCall() {
    if (this.mysql || this.sqlite) this.fail(); const start = this.startHere, target = this.target();
    if (this.symbol(':=') || this.postgres && this.symbol('=')) { const operator = this.take().value, value = this.expression(); return this.node('assign', start, { target, operator, value }); } if (this.postgres) this.fail(); return this.node('call-statement', start, { call: target });
  }
  if() {
    const token = this.take(), branches = [this.node('branch', token.start, { condition: this.condition('THEN'), thenToken: this.take(), body: this.statements('ELSEIF', 'ELSIF', 'ELSE', 'END') })]; branches[0].end = this.last.end; let otherwise, elseToken;
    while (this.is('ELSEIF', 'ELSIF')) { const own = this.take(), condition = this.condition('THEN'), thenToken = this.take(); branches.push(this.node('branch', own.start, { condition, thenToken, body: this.statements('ELSEIF', 'ELSIF', 'ELSE', 'END') })); branches.at(-1).end = this.last.end; } if (this.is('ELSE')) { elseToken = this.take(); otherwise = this.statements('END'); }
    this.expect('END'); this.expect('IF'); return this.node('if', token.start, { token, branches, elseToken, otherwise });
  }
  caseStatement() {
    const token = this.take(), branches = [], subject = this.is('WHEN') ? undefined : this.expression(); let otherwise, elseToken; while (this.is('WHEN')) { const own = this.take(), condition = subject && (this.postgres || this.oracle) ? this.values() : this.condition('THEN'), thenToken = this.expect('THEN'); branches.push(this.node('branch', own.start, { condition, thenToken, body: this.statements('WHEN', 'ELSE', 'END') })); branches.at(-1).end = this.last.end; }
    if (this.is('ELSE')) { elseToken = this.take(); otherwise = this.statements('END'); } this.expect('END'); this.expect('CASE'); if (this.isName()) this.take(); return this.node('case-statement', token.start, { token, subject, branches, elseToken, otherwise });
  }
  loop(label) {
    const token = this.take(), props = { token, type: token.upper, label }, end = () => { this.expect('END'); if (this.mysql) this.expect(token.upper); else this.expect('LOOP'); if (this.isName()) props.endName = this.take(); return this.node('loop', token.start, props); };
    switch (token.upper) {
      case 'LOOP': break; case 'WHILE': props.condition = this.condition('LOOP', 'DO'); this.take(); break;
      case 'REPEAT': props.body = this.statements('UNTIL'); this.expect('UNTIL'); props.condition = this.condition('END'); return end();
      case 'FORALL': { props.variable = this.name(); this.expect('IN'); if (this.is('INDICES', 'VALUES')) { this.take(); this.expect('OF'); props.items = [this.target()]; if (this.accept('BETWEEN')) { props.items.push(this.expression(COMPARE + 1)); this.expect('AND'); props.items.push(this.expression(COMPARE + 1)); } } else { const from = this.expression(COMPARE + 1); this.expectSymbol('..'); props.items = [from, this.expression(COMPARE + 1)]; } if (this.accept('SAVE')) this.expect('EXCEPTIONS'); props.body = [this.is('EXECUTE') ? this.executeString() : this.change()]; return this.node('loop', token.start, props); }
      case 'FOREACH': props.target = this.target(); if (this.accept('SLICE')) this.take(); this.expect('IN'); this.expect('ARRAY'); props.items = [this.condition('LOOP')]; this.take(); break;
      default: {
        const targets = this.list(() => this.target()).items; if (targets.length === 1 && targets[0].kind === 'name' && targets[0].parts.length === 1) [props.variable] = targets[0].parts; else props.targets = targets; this.expect('IN'); if (this.accept('REVERSE')) props.isReverse = true;
        if (this.symbol('(') && this.startsQuery(1) && this.oracle) { this.take(); props.query = this.with(); this.expectSymbol(')'); } else if (this.startsQuery() || this.is('INSERT', 'UPDATE', 'DELETE')) props.query = this.with(true);
        else if (this.is('EXECUTE') && this.postgres) props.dynamic = this.executeString(); else { const first = this.expression(COMPARE + 1); if (this.acceptSymbol('..')) { props.items = [first, this.expression(COMPARE + 1)]; if (this.accept('BY')) props.items.push(this.expression(COMPARE + 1)); } else props.source = first; }
        this.expect('LOOP', 'DO');
      }
    }
    props.body = this.statements('END'); return end();
  }
  return(token) {
    this.take(); const { start } = token; if (this.isOver) return this.node('return', start, { token });
    if (this.postgres) { if (this.is('QUERY')) { this.take(); if (this.is('EXECUTE')) return this.node('return', start, { token, word: 'QUERY', dynamic: this.executeString() }); return this.node('return', start, { token, word: 'QUERY', query: this.with(true) }); } if (this.is('NEXT')) { this.take(); return this.node('return', start, { token, word: 'NEXT', value: this.isOver ? undefined : this.expression() }); } }
    return this.node('return', start, { token, value: this.expression() });
  }
  cursorName() { this.accept('GLOBAL'); const { start } = this.token ?? this.fail(); return this.kindAt() === 'variable' || this.kindAt() === 'parameter' ? this.prefix() : this.node('name', start, { parts: this.path() }); }
  open() { const token = this.take(), props = { cursor: this.cursorName() }; if (this.symbol('(')) { this.take(); props.arguments = this.symbol(')') ? [] : this.list(() => this.argument()).items; this.expectSymbol(')'); } if (this.accept('NO')) this.expect('SCROLL'); else this.accept('SCROLL'); if (this.accept('FOR')) { if (this.startsQuery()) props.query = this.with(true); else { this.accept('EXECUTE'); props.value = this.expression(); } if (this.accept('USING')) props.using = this.using(); } return this.node('open', token.start, props); }
  fetch() {
    const token = this.take(); if (this.is('NEXT', 'PRIOR', 'FIRST', 'LAST', 'ABSOLUTE', 'RELATIVE', 'FORWARD', 'BACKWARD', 'ALL') && !this.next(1, 'INTO')) { this.take(); if (!this.is('FROM', 'IN') && !this.isName() || this.kindAt() === 'number' || this.kindAt() === 'variable' && !this.next(1, 'INTO')) this.expression(COMPARE + 1); } this.accept('FROM', 'IN'); const props = { token, cursor: this.cursorName() };
    if (this.accept('BULK')) this.expect('COLLECT'); if (this.accept('INTO')) props.into = this.list(() => this.target()).items; if (this.accept('LIMIT')) props.limit = this.expression(); return this.node('fetch', token.start, props);
  }
  using() { return this.list(() => { this.accept('IN'); this.accept('OUT'); return this.expression(); }).items; }
  executeString() { const token = this.take(); this.accept('IMMEDIATE'); const props = { token, value: this.expression() }; for (;;) { if (this.accept('BULK')) { this.expect('COLLECT'); } else if (this.accept('INTO')) { this.accept('STRICT'); props.into = this.list(() => this.target()).items; } else if (this.accept('USING')) props.using = this.using(); else if (this.is('RETURNING', 'RETURN')) { this.take(); if (this.accept('BULK')) this.expect('COLLECT'); this.expect('INTO'); props.into = this.list(() => this.target()).items; } else break; } return this.node('execute-string', token.start, props); }
  raise() {
    const token = this.take(), props = { token, word: token.upper, items: [] }; if (token.upper === 'ASSERT') { props.items = this.list(() => this.expression()).items; return this.node('raise', token.start, props); }
    if (this.mysql) { if (this.accept('SQLSTATE')) { this.accept('VALUE'); props.items.push(this.prefix()); } else if (!this.is('SET') && !this.isOver) this.name(); if (this.accept('SET')) props.items.push(...this.sets().map(item => item.value)); return this.node('raise', token.start, props); }
    if (this.isOver) return this.node('raise', token.start, props); if (this.postgres) { const level = this.accept('DEBUG', 'LOG', 'INFO', 'NOTICE', 'WARNING', 'EXCEPTION'); props.level = level?.upper; if (this.accept('SQLSTATE')) this.take(); else if (this.kindAt() === 'string') { props.items.push(this.prefix()); while (this.acceptSymbol(',')) props.items.push(this.expression()); } else if (this.isName()) this.name(); if (this.accept('USING')) this.list(() => { this.anyName(); if (!this.acceptSymbol('=')) this.expectSymbol(':='); props.items.push(this.expression()); }); return this.node('raise', token.start, props); }
    props.name = this.node('name', this.token.start, { parts: this.path() }); return this.node('raise', token.start, props);
  }
  diagnostics() { const token = this.take(); this.accept('CURRENT', 'STACKED'); this.expect('DIAGNOSTICS'); const props = { targets: [] }; if (this.accept('CONDITION')) this.take(); const { items } = this.list(() => { const target = this.target(); if (!this.acceptSymbol('=')) this.expectSymbol(':='); this.anyName(); return target; }); props.targets = items; return this.node('diagnostics', token.start, props); }

  // ---- SQL Server

  serverStatement() { return this.once('statement', () => this.serverStatementHere()); }
  serverStatementHere() {
    const { token } = this, { start, upper } = token;
    switch (upper) {
      case 'BEGIN': {
        if (this.next(1, 'TRAN', 'TRANSACTION', 'DISTRIBUTED')) return this.transaction(); if (this.next(1, 'DIALOG', 'CONVERSATION')) return this.other(this.take());
        if (this.next(1, 'TRY')) { this.at += 2; const body = this.statements('END'); this.expect('END'); this.expect('TRY'); this.acceptSymbol(';'); const own = this.expect('BEGIN'); this.expect('CATCH'); const caught = this.statements('END'); this.expect('END'); this.expect('CATCH'); const handler = this.node('handler', own.start, { token: own, conditions: [], body: caught }); return this.node('try', start, { token, body, handler }); } return this.block();
      }
      case 'IF': { this.take(); const condition = this.expression(), body = this.serverPart(), branches = [this.node('branch', start, { condition, body })]; if (this.symbol(';') && this.next(1, 'ELSE')) this.take(); const elseToken = this.accept('ELSE'); return this.node('if', start, { token, branches, elseToken, otherwise: elseToken && this.serverPart() }); }
      case 'WHILE': { this.take(); const condition = this.expression(); return this.node('loop', start, { token, type: 'WHILE', condition, body: this.serverPart() }); }
      case 'DECLARE': return this.declare(); case 'GOTO': this.take(); return this.node('goto', start, { token, label: this.name() }); case 'BREAK': this.take(); return this.node('leave', start, { token, word: 'BREAK' }); case 'CONTINUE': this.take(); return this.node('iterate', start, { token, word: 'CONTINUE' });
      case 'RETURN': this.take(); return this.node('return', start, { token, value: this.isOver || this.startsStatement() || this.is('END', 'ELSE') ? undefined : this.expression() });
      case 'OPEN': return this.open(); case 'FETCH': return this.fetch(); case 'CLOSE': case 'DEALLOCATE': if (this.next(1, 'SYMMETRIC', 'ASYMMETRIC', 'ALL', 'MASTER')) return this.other(this.take()); this.take(); return this.node(upper.toLowerCase(), start, { cursor: this.cursorName() });
      case 'PRINT': this.take(); return this.node('print', start, { token, value: this.expression() });
      case 'RAISERROR': { this.take(); const props = { token, word: upper }; if (this.symbol('(')) { this.take(); props.items = this.list(() => this.expression()).items; this.expectSymbol(')'); } else props.items = this.list(() => this.expression()).items; if (this.accept('WITH')) this.list(() => this.expect('LOG', 'NOWAIT', 'SETERROR')); return this.node('raise', start, props); }
      case 'THROW': { this.take(); return this.node('raise', start, { token, word: upper, items: this.isOver || this.startsStatement() || this.is('END', 'ELSE') ? [] : this.list(() => this.expression()).items }); } case 'EXEC': case 'EXECUTE': return this.execute(); case 'SAVE': return this.transaction(); default:
    }
    if (SERVER_STARTS.has(upper) || OTHER.has(upper) && !this.symbol('.', 1)) return this.statement(); return this.fail();
  }
  /** What an IF or a WHILE of SQL Server governs: one statement, or a block. A long chain of ELSE IF is a nest of them, so more of them are let through than of anything else. */
  serverPart() { while (this.isLabel()) { this.take(); this.take(); } if (!this.token) this.fail(); this.parts ??= 0; if (++this.parts > 1000) { this.parts--; throw unknown; } try { return [this.serverStatement()]; } finally { this.parts--; } }
  execute() {
    const token = this.take(), props = { token, arguments: [] }; if (this.server && this.is('AS')) return this.other(token); if (this.symbol('(')) { this.take(); props.value = this.expression(); while (this.acceptSymbol(',')) props.arguments.push(this.argument()); this.expectSymbol(')'); if (this.accept('AS')) { this.take(); this.acceptSymbol('='); this.take(); } if (this.accept('AT')) this.path(); return this.node('execute', token.start, props); }
    if (this.kindAt() === 'variable' && this.symbol('=', 1)) { props.result = this.prefix(); this.take(); } if (this.kindAt() === 'variable') props.value = this.prefix(); else { const { start } = this.token ?? this.fail(); props.target = this.node('table', start, { parts: this.path(), named: this.last.end }); if (this.symbol(';') && this.kindAt(1) === 'number') this.at += 2; } this.executeArguments(props); return this.node('execute', token.start, props);
  }
  executeArguments(props) {
    if (this.isOver || this.startsStatement() && !this.is('WITH') || this.is('END', 'ELSE')) return; if (!this.is('WITH')) props.arguments = this.list(() => { const { start } = this.token ?? this.fail(); let name; if (this.kindAt() === 'variable' && this.symbol('=', 1)) { name = this.take(); this.take(); } const value = this.kindAt() === 'word' && !this.is('NULL', 'DEFAULT', 'N') && !this.symbol('(', 1) ? this.node('string', this.token.start, { token: this.take(), isBare: true }) : this.expression(), isOutput = Boolean(this.accept('OUT', 'OUTPUT')); return this.node('argument', start, { name, value, isOutput }); }).items; if (this.is('WITH') && this.next(1, 'RECOMPILE', 'RESULT')) { this.at += 2; if (this.accept('SETS')) { if (this.symbol('(')) this.skipParens(); else this.take(); } }
  }

  // ---- What stands alone or in a block

  /** One statement of any kind. The first word tells which. */
  statement() {
    const { token } = this; this.isLoose = false; this.isAlter = false; if (token === undefined || token.kind === 'end') this.fail(); const { start, upper } = token; if (this.symbol('(')) return this.with(true);
    if (this.symbol('<<') && !this.server && !this.mysql) { const label = this.labelMark(), made = this.block(label); made.start = start; this.acceptSymbol(';'); return made; }
    if (token.kind === 'symbol' && token.value === '{' && this.next(1, 'CALL')) { this.at += 2; const call = this.named(); this.expectSymbol('}'); return this.node('call-statement', start, { token, call }); } if (this.isLabel() && (this.server || this.mysql)) return this.routineStatement(); if (token.kind !== 'word') this.fail();
    switch (upper) {
      case 'SELECT': case 'WITH': case 'VALUES': case 'TABLE': return this.with(true); case 'FROM': if (this.dialect !== 'duckdb') this.fail(); return this.other(token); case 'UPDATE': if (this.server && this.next(1, 'STATISTICS')) return this.other(this.take()); return this.change(); case 'REPLACE': case 'INSERT': case 'DELETE': case 'MERGE': return this.change();
      case 'CREATE': case 'RECREATE': return this.create(); case 'ALTER': return this.alter(); case 'DROP': return this.isAccount() ? this.other(this.take()) : this.drop(); case 'TRUNCATE': return this.truncate(); case 'RENAME': return this.mysql || this.oracle ? this.rename() : this.dialect === 'derby' ? this.other(this.take()) : this.fail();
      case 'USE': this.take(); return this.node('use', start, { token, name: this.name() }); case 'SET': return this.set(); case 'CALL': this.take(); return this.node('call-statement', start, { token, call: this.dialect === 'h2' ? this.expression() : this.named(), ...(this.oracle && this.accept('INTO') ? { into: this.expression() } : undefined) }); case 'COMMIT': case 'ROLLBACK': case 'SAVEPOINT': case 'RELEASE': case 'ABORT': case 'START': case 'SAVE': return this.oracle && upper === 'START' ? this.line() : this.transaction();
      case 'END': if (!this.postgres && !this.sqlite) this.fail(); return this.transaction(); case 'EXPLAIN': case 'DESCRIBE': case 'DESC': { this.take(); const { at } = this; if (this.oracle && this.accept('PLAN')) { if (this.accept('SET')) { this.expect('STATEMENT_ID'); this.expectSymbol('='); this.take(); } if (this.accept('INTO')) this.path(); this.expect('FOR'); } while (this.is('ANALYZE', 'VERBOSE', 'EXTENDED', 'QUERY', 'PLAN', 'FOR', 'PARTITIONS') || this.symbol('(') && !this.startsQuery() || this.is('FORMAT') && this.symbol('=', 1)) { if (this.symbol('(')) this.skipParens(); else if (this.is('FORMAT')) this.at += 3; else this.take(); } if (this.isKnownStart() && this.kindAt(1) !== undefined && this.kindAt(1) !== 'end' && !this.symbol(';', 1) || this.startsQuery()) return this.node('explain', start, { token, statement: this.deeper(() => this.statement()) }); this.at = at; return this.other(token); }
      case 'BEGIN': if (this.oracle || this.next(1, 'NOT')) { const made = this.block(); if (this.oracle) this.acceptSymbol(';'); return made; } if (this.server) return this.serverStatement(); return this.transaction();
      case 'DECLARE': if (this.oracle || this.postgres && this.dialect === 'duckdb') { const made = this.block(); this.acceptSymbol(';'); return made; } if (this.server) return this.declare(); if (this.postgres) { this.take(); const name = this.name(); this.passTo('CURSOR'); this.take(); return this.cursor(start, name); } return this.fail();
      case 'DO': if (this.mysql) { this.take(); return this.node('do', start, { items: this.list(() => this.expression()).items }); } if (this.postgres) { this.take(); let language = 'plpgsql'; if (this.accept('LANGUAGE')) language = this.take().value.toLowerCase(); const body = this.kindAt() === 'string' ? this.take() : this.fail(); if (this.accept('LANGUAGE')) language = this.take().value.toLowerCase(); return this.node('do', start, { token, body: this.quotedBody(body, language) }); } return this.fail();
      case 'EXEC': case 'EXECUTE': if (this.oracle) { if (this.next(1, 'IMMEDIATE')) return this.executeString(); this.take(); return this.node('call-statement', start, { call: this.target() }); } if (this.server) return this.execute(); return this.other(this.take());
      case 'LOAD': return this.loadData(); case 'FETCH': case 'CLOSE': case 'DEALLOCATE': return this.server ? this.serverStatement() : this.other(this.take()); case 'IF': case 'WHILE': case 'LOOP': case 'REPEAT': case 'FOR': case 'CASE': if (this.server || this.dialect === 'mariadb') return this.routineStatement(); return this.fail(); default:
    }
    if (this.server && upper === 'BULK' && this.next(1, 'INSERT')) return this.other(this.take());
    if (this.server && !SERVER_STARTS.has(upper) && !OTHER.has(upper)) { // A batch may begin with the name of a procedure.
      if (this.at && this.tokens[this.at - 1].kind !== 'end') this.fail(); const props = { arguments: [], target: this.node('table', start, { parts: this.path(), named: this.last.end }) }; this.executeArguments(props); return this.node('execute', start, props); }
    if (this.server && SERVER_STARTS.has(upper) && !OTHER.has(upper)) return this.serverStatement(); if (this.oracle && LINES.has(upper) && this.startsLine(token)) return this.line(); if (OTHER.has(upper) || this.dialect === 'h2' && (upper === 'SCRIPT' || upper === 'RUNSCRIPT' || upper === 'HELP')) return this.other(this.take()); return this.fail();
  }
  /** A command of SQL*Plus: a line without a semicolon. */
  line() { const token = this.take(), end = this.text.indexOf('\n', token.start); while (this.token && !(this.token.kind === 'end') && (end < 0 || this.token.start < end)) this.at++; return this.node('other', token.start, { word: token.upper, isLine: true }); }
  /** ours: words that go on with the statement even at the start of a line. */
  /** DROP USER 'gardener'@'%' of MySQL: the name of an account is a string and has a second part. */
  isAccount() { if (!this.mysql || !this.next(1, 'USER', 'ROLE')) return false; const at = this.next(2, 'IF') && this.next(3, 'EXISTS') ? 4 : 2; return this.kindAt(at) === 'string' || this.tokens[this.at + at + 1]?.value[0] === '@'; }
  other(token, ...ours) {
    // A line of SQL Server may go on with WITH (password = …), with the SET of ALTER DATABASE, and with the SELECT that is granted.
    const isRight = ['GRANT', 'DENY', 'REVOKE'].includes(token.upper), isDatabase = token.upper === 'ALTER' && this.is('DATABASE'), goesOn = () => this.is('WITH') ? !this.startsNext() : this.is('SET') ? isDatabase : isRight && (this.last === token || this.last.value === ',');
    if (this.server) { while (!this.isOver && !(this.startsLine() && this.startsStatement() && !goesOn() || this.is('END', 'ELSE'))) { if (this.symbol('(')) this.skipParens(); else this.take(); } } else while (!this.isOver && (this.is(...ours) || !this.isNext())) { if (this.symbol('(') && this.token.close) this.skipParens(); else this.take(); } return this.node('other', token.start, { token, word: token.upper });
  }
  transaction() {
    const token = this.take(), props = { token, word: token.upper }; if (this.server) { this.accept('DISTRIBUTED'); if (this.accept('TRAN', 'TRANSACTION', 'WORK')) { if (this.kindAt() === 'variable' || this.isName() && !this.startsStatement() && !this.is('WITH')) props.name = this.take(); if (this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); } else if (this.is('WITH') && this.next(1, 'MARK')) { this.at += 2; if (this.kindAt() === 'string') this.take(); } } return this.node('transaction', token.start, props); }
    if (token.upper === 'SAVEPOINT') props.name = this.name(); else if (token.upper === 'ROLLBACK') { this.accept('WORK', 'TRANSACTION', 'TRAN'); if (this.accept('TO')) { this.accept('SAVEPOINT'); props.name = this.name(); } this.skipRest(); } else this.skipRest(); return this.node('transaction', token.start, props);
  }
  set() {
    const token = this.take(), { start } = token;
    if (this.server) {
      if (this.kindAt() === 'variable') { const target = this.prefix(); if (this.symbol('.')) { while (!this.isOver && !this.startsStatement()) { if (this.symbol('(')) this.skipParens(); else this.take(); } return this.node('set', start, { token, items: [this.node('assign', target.start, { target, operator: '.' })] }); } const sign = this.take(); if (sign.kind !== 'symbol' || !/^[-+*/%&|^]?=$/u.test(sign.value)) this.fail(); if (this.is('CURSOR')) { const from = this.take().start, cursor = this.cursor(from); return this.node('set', start, { token, items: [this.node('assign', target.start, { target, operator: '=', value: cursor })] }); } return this.node('set', start, { token, items: [this.node('assign', target.start, { target, operator: sign.value, value: this.expression() })] }); }
      const from = this.at; while (!this.isOver && !this.startsStatement() && !this.is('END', 'ELSE')) this.take(); return this.node('set-option', start, { token, words: this.tokens.slice(from, this.at) });
    }
    if (this.oracle && !this.is('TRANSACTION', 'ROLE', 'CONSTRAINT', 'CONSTRAINTS')) return (this.at--, this.line());
    if (this.mysql && !this.is('NAMES', 'PASSWORD', 'TRANSACTION', 'CHARACTER', 'CHARSET', 'ROLE', 'DEFAULT', 'RESOURCE', 'STATEMENT') && !this.next(1, 'TRANSACTION')) {
      const { items } = this.list(() => { const { start: from } = this.token ?? this.fail(), scope = this.is('GLOBAL', 'SESSION', 'LOCAL', 'PERSIST', 'PERSIST_ONLY') && !this.symbol('=', 1) && !this.symbol(':=', 1) ? this.take().upper : undefined, target = this.kindAt() === 'variable' || this.kindAt() === 'parameter' ? this.prefix() : this.named(); if (target.kind === 'call' || target.kind === 'star') this.fail(); const sign = this.take(); if (sign.value !== '=' && sign.value !== ':=') this.fail(); const isWord = scope !== undefined && this.is('ON', 'DEFAULT', 'BINARY') || this.is('ON'), value = isWord ? this.node('string', this.token.start, { token: this.take(), isBare: true }) : this.expression(); return this.node('assign', from, { scope, target, operator: sign.value, value }); });
      return this.node('set', start, { token, items });
    }
    const from = this.at; this.skipRest(); return this.node('set-option', start, { token, words: this.tokens.slice(from, this.at) });
  }
  loadData() {
    const token = this.take(), props = { token }; if (!this.is('DATA', 'XML') || !this.mysql) return this.other(token); this.take(); this.accept('LOW_PRIORITY', 'CONCURRENT'); props.isLocal = Boolean(this.accept('LOCAL')); this.expect('INFILE'); props.file = this.prefix(); this.accept('REPLACE', 'IGNORE'); this.expect('INTO'); this.expect('TABLE'); const { start } = this.token ?? this.fail(); props.target = this.node('table', start, { parts: this.path(true) }); this.skipRest(); return this.node('load-data', token.start, props);
  }

  // ---- The whole text

  /** Every statement of the text: { start, end, tree, from, to }: the numbers of its tokens. tree is null where a part is not known. */
  script() { return [...this.statementsOf()]; }
  /** The same one after the other, for who reads a long text with pauses. */
  * statementsOf() {
    while (this.at < this.tokens.length) {
      if (this.isOver) { this.at++; continue; } const from = this.at, { start } = this.token, read = () => { const made = this.statement(); if (this.at > this.tokens.length || !this.isFinished() && !made.isLine && this.last?.value !== ';') this.fail(); return made; }; let tree = this.attempt(read) ?? null;
      // Again, with reserved words for names: create table order (id int)
      const again = () => { if (tree === null) { this.at = from; this.isLenient = true; tree = this.attempt(read) ?? null; this.isLenient = false; } }; again();
      // One that is still being typed often lacks its semicolon, too. It ends before the next one.
      if (tree === null && !this.server) { const next = this.nextOf(from); if (next) { this.tokens.splice(next, 0, new Token('end', this.tokens[next].start, this.tokens[next].start, '')); this.failed.clear(); this.ends = undefined; this.at = from; tree = this.attempt(read) ?? null; again(); } }
      if (tree === null) { this.at = from; if (this.server) this.passServer(); else this.passProgram(); } if (this.at === from) this.at++;
      // The semicolon behind END belongs to a routine of Oracle; elsewhere it only stands between statements.
      let to = this.at; const last = this.tokens[to - 1]; if (last.kind === 'symbol' && last.value === ';' && !(tree?.end >= last.end)) to--; yield { start, end: this.tokens[to - 1].end, from, to, tree };
    }
  }
  /**
   * The number of the token that begins another statement behind the unknown one that starts at `from`, before its semicolon: at the start of a line, not in the body of a routine, and all of it can be
   * read or its first words are certain. What the unknown one may still need is no other statement: the query behind its WITH, and in ALTER TABLE its next change. As in the original nothing ends
   * within an open parenthesis, but for CREATE and ALTER TABLE: without the columns that they make much would be called unknown.
   */
  nextOf(from) {
    const { tokens } = this, body = createBody(this.dialect), first = tokens[from]?.upper; let isInside = false, isOfWith = false, isProgram = false;
    for (let at = from; at < tokens.length; at++) {
      const token = tokens[at]; if (token.kind === 'end') return undefined;
      if (at > from && token.kind === 'word' && (LINE_STARTS.has(token.upper) || MORE_STARTS.has(token.upper)) && !body.open()) {
        const isSure = (this.at = at, this.startsNext()), isTable = isSure && (token.upper === 'CREATE' || token.upper === 'ALTER') && this.next(1, 'TABLE', 'VIEW'), isOwn = isOfWith && tokens[at - 1].value === ')' && this.is('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'REPLACE'); if (isOwn) isOfWith = false;
        else if (this.startsLine(token) && (isInside || isProgram ? isTable && !(isProgram && isInside) : isSure || !this.isRest(first, at) && this.canRead())) return at;
      }
      if (token.kind === 'word') { if (token.upper === 'WITH' && !isInside) isOfWith = true; body.word(token.value, this.text, token.start); isProgram ||= body.isProgram(); }
      else if (token.kind === 'symbol') {
        if (token.value === '(') { if (token.close) { at = this.indexOf(token.close, at); continue; } isInside = true; }
        body.sign(token.value[0]); if (token.value === ';' && !token.isInner && !body.open()) return undefined;
      }
    } return undefined;
  }
  /** Whether a word at the start of a line may belong to a statement that begins with `first`: AS SELECT, DO INSTEAD INSERT, UPDATE t SET, ALTER TABLE t DROP a. */
  isRest(first, at) { const { upper } = this.tokens[at], before = this.tokens[at - 1].upper; return this.isLed(at) && before !== 'ON' && (this.is('SELECT', 'WITH') || before !== 'AS' && before !== 'IS') || upper === 'SET' && ['UPDATE', 'MERGE', 'INSERT', 'REPLACE', 'ALTER', 'CREATE'].includes(first) || first === 'ALTER' && (upper === 'DROP' || upper === 'ALTER'); }
  /** Goes to the end of a statement that is not known: over the semicolons in its body. */
  passProgram() {
    const body = createBody(this.dialect); for (; this.at < this.tokens.length; this.at++) {
      const token = this.token; if (token.kind === 'end') return; if (token.kind === 'word') body.word(token.value, this.text, token.start); else if (token.kind === 'symbol') { body.sign(token.value[0]); if (token.value === ';' && !token.isInner && !body.open()) return; }
    }
  }
}

module.exports = { Routines };
