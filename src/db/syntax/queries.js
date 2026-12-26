'use strict';

const { NEVER, NO_ALIAS, words } = require('./reader');
const { COMPARE, Expressions } = require('./expressions');

// Queries and the statements that change rows. The kinds of the nodes:
//   query { with, body, order, limits, locking, into }      union { operator: UNION, INTERSECT, EXCEPT, MINUS, all, left, right }      group { query }: a query in parentheses      values { rows: [row { items }] }      table-query { table }
//   with { items: [cte { name, columns, query }], recursive }
//   select { token, distinct, distinctOn, top, items: [item { expression, as, alias, target, operator }], into, from, where, connect: [expressions], group, having, windows, qualify, model }
//   into { targets, table, isFile }      from { items }      group-by, order-by { items: [sort { expression, direction, nulls }] }      limit { word: LIMIT, OFFSET, FETCH, TOP, count, offset, items, percent, ties }
//   the relations of a FROM: table { parts, as, alias, columns }      derived { query, lateral, as, alias, columns }      table-function { call, as, alias, columns, definitions }      nested { inner }
//     join { type: INNER, LEFT, RIGHT, FULL, CROSS, APPLY, …, natural, comma, tokens, left, right, on, using, usingAlias, partition }      pivot { source, call or items, for, as, alias, isUnpivot }
//   insert { token, into, target, columns, rows, source, sets, defaults, conflict, duplicate, returning, call }      insert-all { branches, source }
//   update { token, target, sets: [set-column { target, operator, value }], from, where, order, limits, returning }      delete { token, targets, target, using, where, order, limits, returning }
//   merge { target, source, on, branches: [merge-branch { matched, by, condition, sets, columns, rows, where, isDelete }], returning }      returning { token, items, into, isOutput }

const JOIN_WORDS = words('NATURAL INNER CROSS LEFT RIGHT FULL OUTER JOIN STRAIGHT_JOIN');
const MORE_JOIN_WORDS = words('SEMI ANTI ASOF POSITIONAL ANY GLOBAL APPLY');
const SELECT_OPTIONS = words('HIGH_PRIORITY STRAIGHT_JOIN SQL_SMALL_RESULT SQL_BIG_RESULT SQL_BUFFER_RESULT SQL_NO_CACHE SQL_CACHE SQL_CALC_FOUND_ROWS');
const HINTS = words('NOLOCK READUNCOMMITTED UPDLOCK HOLDLOCK ROWLOCK TABLOCK TABLOCKX PAGLOCK XLOCK READPAST READCOMMITTED REPEATABLEREAD SERIALIZABLE NOWAIT NOEXPAND FORCESEEK FORCESCAN');

class Queries extends Expressions {
  /** A query with the WITH before it. With `statement` it may also be an INSERT, UPDATE, DELETE or MERGE. */
  with(statement = false) {
    if (!this.is('WITH')) return statement && this.is('INSERT', 'UPDATE', 'DELETE', 'MERGE') ? this.change() : this.query();
    const first = this.take(), recursive = this.server ? undefined : this.accept('RECURSIVE'), items = [];
    do {
      // Oracle: functions that belong to the query alone.
      while (this.oracle && this.is('FUNCTION', 'PROCEDURE') && !this.next(1, 'AS')) items.push(this.localRoutine()); if (items.at(-1)?.kind === 'create-routine' && this.is('SELECT')) break;
      if (this.server && this.is('XMLNAMESPACES') && this.symbol('(', 1)) { const from = this.take().start; this.skipParens(); items.push(this.node('namespaces', from, {})); continue; }
      const name = this.ownName(), columns = this.symbol('(') ? this.names() : undefined;
      this.expect('AS'); if (this.accept('NOT')) this.expect('MATERIALIZED'); else this.accept('MATERIALIZED');
      const open = this.expectSymbol('('), query = this.deeper(() => this.with(true)); this.expectSymbol(')');
      const item = this.node('cte', name.start, { name, columns, open, query });
      // SEARCH … SET a and CYCLE … SET a TO 1 DEFAULT 0 USING b make columns, but not CYCLE a RESTRICT of MariaDB. They belong to the query: whoever takes it away takes them, too.
      while (this.is('SEARCH', 'CYCLE')) {
        while (!this.is('SET') && !(this.mysql && this.is('RESTRICT'))) this.pass(); if (this.accept('RESTRICT')) { item.end = this.last.end; continue; } this.take(); (item.made ??= []).push(this.name()); if (this.accept('TO')) { this.prefix(); this.expect('DEFAULT'); this.prefix(); } if (this.accept('USING')) item.made.push(this.name()); item.end = this.last.end;
      }
      item.comma = this.symbol(',') ? this.token : undefined; items.push(item);
    } while (this.acceptSymbol(','));
    const clause = this.node('with', first.start, { token: first, recursive, items });
    const inner = statement && this.is('INSERT', 'UPDATE', 'DELETE', 'MERGE', 'REPLACE') ? this.change() : this.query();
    inner.with = clause; inner.bodyStart = inner.start; inner.start = first.start; return inner;
  }
  change() { return this.is('INSERT', 'REPLACE') ? this.insert() : this.is('UPDATE') ? this.update() : this.is('DELETE') ? this.delete() : this.is('MERGE') ? this.merge() : this.fail(); }

  query() {
    return this.deeper(() => {
      const { start } = this.token ?? this.fail(); let count = 0;
      const joined = (left, read) => {
        const operator = this.take(), all = this.accept('ALL', 'DISTINCT'); if (this.accept('CORRESPONDING') && this.accept('BY')) this.skipParens(); if (++count > 1000) this.fail();
        return this.node('union', left.start, { operator: operator.upper, token: operator, all: all?.upper === 'ALL', left, right: read() });
      };
      // INTERSECT comes before the others, but in SQLite they are read from left to right.
      const operand = () => { let left = this.branch(); while (!this.sqlite && this.is('INTERSECT')) left = joined(left, () => this.branch()); return left; };
      let body = operand(); while (this.is('UNION', 'INTERSECT', 'EXCEPT', 'MINUS')) body = joined(body, operand);
      const props = { body }; this.queryTail(props); return this.node('query', start, props);
    });
  }
  /** What may stand behind the branches of a query: ORDER BY, LIMIT and the like, FOR UPDATE. */
  queryTail(props) {
    for (;;) {
      if (this.is('ORDER') && !props.order) props.order = this.order();
      else if (this.is('LIMIT', 'OFFSET', 'FETCH')) { const limit = this.limit(); if (!limit) break; (props.limits ??= []).push(limit); }
      else if (this.is('INTO') && !props.into) props.into = this.into();
      else if (this.is('FOR')) {
        if (this.server) { if (!this.next(1, 'XML', 'JSON', 'BROWSE')) break; const from = this.at; this.take(); this.take(); this.accept('AUTO', 'PATH', 'RAW', 'EXPLICIT'); if (this.symbol('(')) this.skipParens(); while (this.acceptSymbol(',')) { this.take(); while (this.is('NULL_VALUES', 'WITHOUT_ARRAY_WRAPPER', 'XSINIL', 'ABSENT', 'BASE64')) this.take(); if (this.symbol('(')) this.skipParens(); } props.output = this.node('for-output', this.tokens[from].start, { word: this.tokens[from + 1].upper }); continue; }
        if (!this.next(1, 'UPDATE', 'SHARE', 'NO', 'KEY', 'READ', 'FETCH')) break; const { start } = this.take(), targets = []; while (this.is('UPDATE', 'SHARE', 'NO', 'KEY', 'READ', 'FETCH', 'ONLY')) this.take();
        if (this.accept('OF')) targets.push(...this.list(() => { const from = this.startHere; return this.node('name', from, { parts: this.path() }); }).items);
        if (this.accept('SKIP')) this.expect('LOCKED'); else if (this.accept('WAIT')) this.take(); else this.accept('NOWAIT'); (props.locking ??= []).push(this.node('locking', start, { targets }));
      } else if (this.is('LOCK') && this.next(1, 'IN')) { const { start } = this.take(); this.take(); this.expect('SHARE'); this.expect('MODE'); (props.locking ??= []).push(this.node('locking', start, { targets: [] })); }
      else if (this.is('WITH') && this.next(1, 'UR', 'CS', 'RS', 'RR')) this.at += 2;
      else if (this.server && this.is('OPTION') && this.symbol('(', 1)) { this.take(); this.skipParens(); }
      else if (this.dialect === 'mariadb' && this.is('ROWS') && this.next(1, 'EXAMINED')) { this.at += 2; this.prefix(); }
      else if (this.dialect === 'clickhouse' && this.is('SETTINGS', 'FORMAT')) { while (!this.isOver) this.take(); }
      else break;
    }
  }
  limit() {
    const token = this.take(), props = { token, word: token.upper, items: [] };
    if (token.upper === 'LIMIT') {
      if (this.server || this.oracle) this.fail();
      if (!this.accept('ALL')) { props.count = this.expression(); if (this.symbol('%')) { this.take(); props.percent = true; } }
      if (!this.postgres && this.acceptSymbol(',')) { props.offset = props.count; props.count = this.expression(); }
      if (this.dialect === 'clickhouse' && this.accept('BY')) props.items = this.list(() => this.expression()).items;
    } else if (token.upper === 'OFFSET') { props.count = this.expression(); this.accept('ROW', 'ROWS'); }
    else {
      // FETCH NEXT FROM a_cursor is another statement.
      if (this.next(1, 'FROM') || !this.accept('FIRST', 'NEXT')) { this.at--; return undefined; }
      if (!this.is('ROW', 'ROWS')) { props.count = this.expression(); if (this.accept('PERCENT')) props.percent = true; }
      this.expect('ROW', 'ROWS'); if (this.accept('WITH')) { this.expect('TIES'); props.ties = true; } else this.expect('ONLY');
    }
    return this.node('limit', token.start, props);
  }

  branch() {
    const { start } = this.token ?? this.fail();
    if (this.symbol('(')) { if (this.sqlite && !this.isGuess) this.fail(); this.take(); const query = this.with(); this.expectSymbol(')'); return this.node('group', start, { query }); }
    if (this.is('VALUES')) { const token = this.take(); return this.node('values', start, { token, rows: this.list(() => { const from = this.token?.start; this.accept('ROW'); return this.symbol('(') ? this.row(from) : this.server || this.mysql ? this.fail() : this.node('row', from, { items: [this.expression()], commas: [] }); }).items }); }
    if (this.is('TABLE') && !this.symbol('(', 1)) { this.take(); return this.node('table-query', start, { table: this.table() }); }
    return this.select();
  }
  row(start) {
    const open = this.expectSymbol('('); if (this.symbol(')')) { this.take(); return this.node('row', start ?? open.start, { items: [], commas: [] }); }
    const list = this.list(() => this.expression()); this.expectSymbol(')'); return this.node('row', start ?? open.start, list);
  }

  select() {
    const token = this.expect('SELECT'), props = { token };
    for (;;) {
      if (this.is('DISTINCT', 'UNIQUE') && !(this.is('UNIQUE') && !this.oracle)) { props.distinct = this.take(); if ((this.postgres || this.dialect === 'h2') && this.is('ON') && this.symbol('(', 1)) { this.at += 2; props.distinctOn = this.list(() => this.expression()).items; this.expectSymbol(')'); } }
      else if (this.is('ALL') || this.mysql && this.kindAt() === 'word' && SELECT_OPTIONS.has(this.token.upper) || this.mysql && this.is('DISTINCTROW')) { if (this.take().upper === 'DISTINCTROW') props.distinct = this.last; }
      else if (!this.mysql && !this.postgres && !this.oracle && !this.sqlite && this.is('TOP') && (this.symbol('(', 1) || ['number', 'variable', 'parameter'].includes(this.kindAt(1)))) props.top = this.top();
      else if (this.dialect === 'firebird' && this.is('FIRST', 'SKIP') && (this.symbol('(', 1) || this.kindAt(1) === 'number')) { const word = this.take(); (props.limits ??= []).push(this.node('limit', word.start, { token: word, word: word.upper === 'FIRST' ? 'LIMIT' : 'OFFSET', items: [], count: this.prefix() })); }
      else break;
    }
    const into = () => { if (this.is('INTO') || this.oracle && this.is('BULK')) props.into = this.into(); }; if (this.options.isRoutine && this.postgres) into();
    if (this.postgres && this.is('FROM') || this.isOver && this.postgres) Object.assign(props, { items: [], commas: [] }); else Object.assign(props, this.list(() => this.item()));
    if (props.into === undefined) into();
    // PL/pgSQL takes INTO behind any part of the query.
    if (this.is('FROM')) props.from = this.from(); if (this.options.isRoutine && this.postgres && props.into === undefined) into();
    if (this.dialect === 'clickhouse' && this.accept('PREWHERE')) props.prewhere = this.expression();
    if (this.is('WHERE')) { props.whereToken = this.take(); props.where = this.expression(); }
    while (this.is('START') && this.next(1, 'WITH') || this.is('CONNECT') && this.next(1, 'BY')) { this.at += 2; this.accept('NOCYCLE'); (props.connect ??= []).push(this.expression()); }
    if (this.is('GROUP')) props.group = this.groupBy();
    if (this.is('HAVING')) { props.havingToken = this.take(); props.having = this.expression(); }
    if (props.group === undefined && this.is('GROUP')) props.group = this.groupBy();
    if (this.oracle && this.is('MODEL')) { const from = this.at; while (!this.isOver && !this.symbol(')') && !(this.is('ORDER') && !this.symbol('(', 2) && this.next(1, 'BY') && this.last.value === ')') && !this.is('UNION', 'MINUS', 'INTERSECT')) { if (this.symbol('(')) this.skipParens(); else this.take(); } props.model = this.unknownNode(from); }
    if (this.is('WINDOW')) { this.take(); props.windows = this.list(() => { const name = this.name(); this.expect('AS'); const over = this.window(); over.own = name; return over; }).items; }
    if (this.is('QUALIFY')) { this.take(); props.qualify = this.expression(); }
    if (props.into === undefined) into();
    return this.node('select', token.start, props);
  }
  top() { const token = this.take(), isBare = !this.symbol('('); let count; if (isBare) count = this.prefix(); else { this.take(); count = this.expression(); this.expectSymbol(')'); } const percent = Boolean(this.accept('PERCENT')); let ties = false; if (this.is('WITH') && this.next(1, 'TIES')) { this.at += 2; ties = true; } return this.node('limit', token.start, { token, word: 'TOP', count, items: [], percent, ties }); }
  from() { const token = this.take(); return this.node('from', token.start, { token, ...this.list(() => this.table()) }); }
  groupBy() {
    const token = this.take(); this.expect('BY'); if (this.is('ALL') && !this.symbol(',', 1)) { this.take(); if (this.isOver || this.is('HAVING', 'ORDER')) return this.node('group-by', token.start, { token, items: [], commas: [], all: true }); } else if (this.postgres) this.accept('DISTINCT');
    const list = this.list(() => {
      const { start } = this.token ?? this.fail(); if (this.acceptAll('GROUPING', 'SETS')) { this.expectSymbol('('); const { items } = this.list(() => this.groupItem()); this.expectSymbol(')'); return this.node('sort', start, { expression: this.node('tuple', start, { items, isGrouping: true }) }); }
      const expression = this.groupItem(), direction = this.mysql ? this.accept('ASC', 'DESC')?.upper : undefined; return this.node('sort', start, { expression, direction });
    });
    let rollup = false; if (this.is('WITH') && this.next(1, 'ROLLUP', 'CUBE', 'TOTALS')) { this.at += 2; rollup = true; }
    return this.node('group-by', token.start, { token, ...list, rollup });
  }
  groupItem() { if (this.symbol('(') && this.symbol(')', 1)) { const { start } = this.take(); this.take(); return this.node('tuple', start, { items: [] }); } return this.expression(); }
  order() { const token = this.take(); this.accept('SIBLINGS'); this.expect('BY'); return this.node('order-by', token.start, { token, ...this.list(() => this.sorted()) }); }
  sorted() {
    const { start } = this.token ?? this.fail(), expression = this.expression(), direction = this.accept('ASC', 'DESC'); if (this.postgres && this.accept('USING')) this.take(); let nulls;
    if (this.accept('NULLS')) nulls = this.expect('FIRST', 'LAST').upper; return this.node('sort', start, { expression, direction: direction?.upper, directionToken: direction, nulls });
  }

  /** INTO of a query: variables, a table that is made, or a file. */
  into() {
    const bulk = this.accept('BULK'), start = this.startHere; if (bulk) this.expect('COLLECT'); const token = this.expect('INTO'), props = { token, bulk };
    if (this.is('OUTFILE', 'DUMPFILE')) { props.isFile = true; while (!this.isOver && !this.is('FROM', 'FOR', 'LOCK') && !this.symbol(')')) this.take(); return this.node('into', start, props); }
    if (this.server || this.postgres && !this.options.isRoutine) { while (this.is('TEMPORARY', 'TEMP', 'UNLOGGED', 'TABLE') && (this.isName(1) || this.next(1, 'TABLE'))) this.take(); const from = this.token?.start; props.table = this.node('table', from, { parts: this.path() }); if (this.server && this.accept('ON')) this.anyName(); return this.node('into', start, props); }
    if (this.postgres) this.accept('STRICT'); props.targets = this.list(() => this.target()).items; return this.node('into', start, props);
  }
  /** What a value goes to: a variable, a field, an element of a list. */
  target() { const found = this.kindAt() === 'word' || this.kindAt() === 'name' ? this.named() : this.prefix(); let now = found; while (this.symbol('[') || this.symbol('.') || this.oracle && this.symbol('(')) { const next = this.joinedBySign(now, this.token, 0); if (!next) break; now = next; } return ['name', 'variable', 'parameter', 'call', 'index', 'field'].includes(now.kind) ? now : this.fail(); }

  /** Whether the next word can be an alias that has no AS before it. */
  isAlias(offset = 0) { const token = this.tokens[this.at + offset]; return token !== undefined && !(this.server && !offset && this.isLabel()) && (token.kind === 'name' || token.kind === 'word' && !NO_ALIAS.has(token.upper) && !this.noAlias.has(token.upper) && !this.startsNext(offset)); }
  item() {
    const { start } = this.token ?? this.fail();
    // SQL Server: alias = expression, and @variable = expression in a query without rows.
    if (this.server && this.kindAt(1) === 'symbol') {
      const sign = this.tokens[this.at + 1].value;
      if (this.kindAt() === 'variable' && /^[-+*/%&|^]?=$/u.test(sign)) { const target = this.prefix(); this.take(); return this.node('item', start, { target, operator: sign, expression: this.expression() }); }
      if (sign === '=' && (this.isName() || this.kindAt() === 'string')) { const alias = this.take(), equals = this.take(); return this.node('item', start, { alias, equals, expression: this.expression() }); }
    }
    const expression = this.expression(), as = this.accept('AS'); let alias;
    if (as) alias = this.kindAt() === 'string' ? this.take() : this.anyName(); else if (this.isAlias() || this.kindAt() === 'string' && this.token.prefix === '' && !this.postgres && !this.oracle) alias = this.take();
    if (as && this.symbol('(') && this.oracle) this.fail(); return this.node('item', start, { expression, as, alias });
  }

  table() { return this.joined(this.relation()); }
  joined(left) {
    for (;;) {
      const partition = this.oracle ? this.partitioned() : undefined, { token } = this; if (token?.kind !== 'word') return partition ? this.fail() : left; const { upper } = token;
      if (!JOIN_WORDS.has(upper) && !(MORE_JOIN_WORDS.has(upper) && this.next(1, 'JOIN', 'LEFT', 'INNER', 'RIGHT', 'SEMI', 'ANTI', 'ASOF', 'ANY'))) return left;
      if (upper === 'LEFT' || upper === 'RIGHT') if (this.symbol('(', 1)) return left;
      const tokens = [this.take()], end = upper === 'JOIN' || upper === 'STRAIGHT_JOIN'; if (!end) for (;;) { const next = this.take(); tokens.push(next); if (next.kind !== 'word') this.fail(); if (next.upper === 'JOIN' || next.upper === 'APPLY') break; if (!JOIN_WORDS.has(next.upper) && !MORE_JOIN_WORDS.has(next.upper) && !(this.server && ['HASH', 'LOOP', 'MERGE', 'REMOTE'].includes(next.upper))) this.fail(); }
      const has = name => tokens.some(item => item.upper === name), isApply = has('APPLY'), type = isApply ? 'APPLY' : has('CROSS') ? 'CROSS' : ['LEFT', 'RIGHT', 'FULL'].find(has) ?? 'INNER', props = { tokens, type, natural: has('NATURAL'), isOuter: isApply && has('OUTER') };
      let right = this.relation(); if (partition ?? (this.oracle && this.is('PARTITION') && this.next(1, 'BY'))) props.partition = partition ?? this.partitioned();
      // a JOIN b JOIN c ON … ON …: the inner join comes first.
      if (type !== 'CROSS' && !isApply && !props.natural && !this.isLoose && !this.mysql && !this.sqlite && this.kindAt() === 'word' && JOIN_WORDS.has(this.token.upper) && !this.is('NATURAL', 'CROSS')) {
        const { at } = this, inner = this.attempt(() => this.deeper(() => this.joined(right))); if (inner && this.is('ON', 'USING')) right = inner; else { this.at = at; this.isLoose = true; }
      }
      if (this.is('ON')) { props.onToken = this.take(); props.on = this.expression(); }
      else if (this.is('USING') && !this.server) { props.usingToken = this.take(); if (this.symbol('(')) { this.take(); props.using = this.list(() => { const name = this.ownName(); return this.node('column', name.start, { parts: [name] }); }).items; this.expectSymbol(')'); if (this.postgres && this.accept('AS')) props.usingAlias = this.name(); } else this.fail(); }
      left = this.node('join', left.start, { ...props, left, right });
    }
  }

  /** PARTITION BY (a) of an outer join in Oracle. */
  partitioned() { if (!this.is('PARTITION') || !this.next(1, 'BY')) return undefined; this.at += 2; this.expectSymbol('('); const { items } = this.list(() => this.expression()); this.expectSymbol(')'); return items; }
  relation() {
    const { start } = this.token ?? this.fail(), found = this.relationBody(start);
    // PIVOT and UNPIVOT make another relation of the one before them.
    let made = found; while (this.is('PIVOT', 'UNPIVOT') && (this.symbol('(', 1) || this.next(1, 'XML', 'INCLUDE', 'EXCLUDE'))) made = this.pivot(made);
    if (this.is('MATCH_RECOGNIZE') && this.symbol('(', 1)) { const from = this.at; this.take(); this.skipParens(); made = this.node('derived', start, { source: made, query: this.unknownNode(from), ...this.alias() }); } return made;
  }
  relationBody(start) {
    const lateral = this.is('LATERAL') && (this.symbol('(', 1) || this.isName(1)) ? this.take() : undefined;
    if (this.symbol('(')) {
      if (this.startsQuery(1)) {
        const found = this.attempt(() => this.once('derived', () => { const open = this.take(), query = this.with(true); this.expectSymbol(')'); const end = this.last.end; if (this.symbol('(')) this.fail(); return this.node('derived', start, { lateral: Boolean(lateral), open, query, queryEnd: end, ...this.alias() }); }));
        if (found) return this.withHints(found);
      }
      // FROM (DELETE … OUTPUT …) AS d of SQL Server: the rows that a change gives back.
      if (this.server && this.next(1, 'INSERT', 'UPDATE', 'DELETE', 'MERGE')) { const from = this.at; this.skipParens(); return this.node('derived', start, { query: this.unknownNode(from), ...this.alias() }); }
      const open = this.expectSymbol('('); let inner = this.table(); while (this.symbol(',') && (this.mysql || this.sqlite)) { const comma = this.take(), right = this.table(); inner = this.node('join', inner.start, { type: 'CROSS', comma, tokens: [comma], left: inner, right }); }
      this.expectSymbol(')'); return this.node('nested', start, { open, inner, ...this.alias() });
    }
    let isOnly = false; if (this.postgres) { isOnly = this.is('ONLY') && (this.isName(1) || this.symbol('(', 1)) && Boolean(this.take()) && this.acceptSymbol('('); if (this.is('ROWS') && this.next(1, 'FROM') && this.symbol('(', 2)) { this.at += 2; const from = this.at; this.skipParens(); const call = this.unknownNode(from); this.ordinality(call); return this.node('table-function', start, { call, ...this.alias(true) }); } }
    if (this.is('TABLE', 'THE', 'UNNEST') && this.symbol('(', 1)) { const call = this.call([this.take()]); this.ordinality(call); return this.node('table-function', start, { call, ...this.alias(true) }); }
    if (this.is('VALUES') && this.symbol('(', 1)) { const query = this.query(); return this.node('derived', start, { query, queryEnd: this.last.end, ...this.alias() }); }
    const parts = this.path(true); if (isOnly) this.expectSymbol(')'); if (this.oracle && this.symbol('@')) { this.take(); this.path(); return this.withHints(this.node('table', start, { parts, isRemote: true, ...this.tableAlias() })); }
    if (this.symbol('(') && !isOnly) {
      if (this.server && this.kindAt(1) === 'word' && HINTS.has(this.tokens[this.at + 1].upper) && (this.symbol(')', 2) || this.symbol(',', 2))) { const named = this.last.end; this.skipParens(); return this.node('table', start, { parts, named }); }
      const call = this.call(parts), props = { call, lateral: Boolean(lateral) }; this.ordinality(call); if (call.opaque && ['JSON_TABLE', 'XMLTABLE'].includes(parts.at(-1).upper)) this.attempt(() => this.documentColumns(call));
      if (this.server && this.is('WITH') && this.symbol('(', 1) && ['OPENJSON', 'OPENXML'].includes(parts.at(-1).upper)) { this.at += 2; props.definitions = this.list(() => { const name = this.name(), type = this.type(); while (!this.symbol(',') && !this.symbol(')')) this.take(); return this.node('column-definition', name.start, { name, type, constraints: [] }); }).items; this.expectSymbol(')'); }
      return this.withHints(this.node('table-function', start, { ...this.alias(true), ...props }));
    }
    const named = this.last.end; if (this.postgres && this.symbol('*')) this.take();
    return this.withHints(this.node('table', start, { parts, named, ...this.tableAlias() }));
  }
  /** WITH ORDINALITY of a call in FROM gives one more column, a count of the rows. */
  ordinality(call) { if (this.is('WITH') && this.next(1, 'ORDINALITY')) { this.at += 2; call.isCounted = true; } }
  /** The columns that JSON_TABLE and XMLTABLE give, those of NESTED PATH among them: they are the definitions of the call. */
  documentColumns(call) {
    const { at } = this, end = this.indexOf(call.close, 0), found = []; this.at = this.indexOf(call.open, 0) + 1; while (!this.is('COLUMNS')) { if (this.at >= end) this.fail(); if (this.symbol('(')) this.skipParens(); else this.at++; } const [{ hidden }] = call.items, shown = hidden.filter(token => token.start < this.startHere), before = this.attempt(() => { const { at: columns } = this; this.at = this.indexOf(call.open, 0) + 1; const found = []; for (;;) { found.push(this.expression()); if (this.accept('AS')) this.anyName(); if (this.accept('PASSING')) { if (this.accept('BY')) this.expect('REF', 'VALUE'); } else if (!this.acceptSymbol(',')) break; } if (this.at !== columns) this.fail(); return found; }) ?? [this.unread(shown, call.open.end)];
    const read = () => {
      this.expect('COLUMNS'); const open = this.acceptSymbol('('); for (;;) {
        if (this.accept('NESTED')) { while (!this.is('COLUMNS')) this.take(); read(); } else { const name = this.name(), type = this.is('FOR') || this.is('PATH') || this.symbol(',') || this.at >= end ? undefined : this.type(); found.push(this.node('column-definition', name.start, { name, type, constraints: [] })); while (this.at < end && !this.symbol(',') && !this.symbol(')')) { if (this.symbol('(')) this.skipParens(); else this.at++; } }
        if (!this.acceptSymbol(',')) break;
      }
      if (open) this.expectSymbol(')');
    };
    read(); this.at = at; call.items = before; if (before[0]?.kind !== 'unknown') delete call.opaque; call.definitions = found; return found;
  }
  unread(tokens, start) { const node = this.node('unknown', start, { hidden: tokens }); if (tokens.length) { node.start = tokens[0].start; node.end = tokens.at(-1).end; } return node; }
  /** The alias of a table with what may stand before it: PARTITION (p), AS OF … */
  tableAlias() {
    for (;;) {
      if (this.is('PARTITION', 'SUBPARTITION') && (this.symbol('(', 1) || this.is('PARTITION') && this.next(1, 'FOR'))) { this.take(); this.accept('FOR'); this.skipParens(); }
      else if (this.is('AS') && this.next(1, 'OF') && this.next(2, 'SCN', 'TIMESTAMP')) { this.at += 3; this.expression(COMPARE + 1); }
      else if (this.is('VERSIONS') && this.next(1, 'BETWEEN') || this.is('SAMPLE') && (this.symbol('(', 1) || this.next(1, 'BLOCK'))) { if (this.take().upper === 'SAMPLE') { this.accept('BLOCK'); this.skipParens(); if (this.accept('SEED')) this.skipParens(); } else { this.at++; this.accept('SCN', 'TIMESTAMP'); this.expression(COMPARE + 1); this.expect('AND'); this.expression(COMPARE + 1); } }
      else if (this.is('FOR') && this.next(1, 'SYSTEM_TIME', 'SYSTEM')) { this.at += 2; if (this.accept('ALL')); else if (this.accept('AS')) { this.expect('OF'); if (this.accept('SYSTEM')) this.expect('TIME'); this.expression(COMPARE + 1); } else if (this.accept('BETWEEN')) { this.expression(COMPARE + 1); this.expect('AND'); this.expression(COMPARE + 1); } else if (this.accept('FROM')) { this.expression(); this.expect('TO'); this.expression(); } else this.fail(); }
      else if (this.dialect === 'clickhouse' && this.is('FINAL')) this.take();
      else break;
    }
    return this.alias();
  }
  withHints(relation) {
    for (;;) {
      if (this.is('USE', 'FORCE', 'IGNORE') && this.next(1, 'INDEX', 'KEY')) { this.at += 2; if (this.accept('FOR')) while (!this.symbol('(')) this.pass(); this.skipParens(); if (this.symbol(',') && this.next(1, 'USE', 'FORCE', 'IGNORE') && this.next(2, 'INDEX', 'KEY')) this.at++; }
      else if (this.server && this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); if (!relation.alias && (this.is('AS') || this.isAlias())) Object.assign(relation, this.alias()); }
      else if (this.sqlite && this.is('INDEXED')) { this.take(); this.expect('BY'); this.name(); } else if (this.sqlite && this.is('NOT') && this.next(1, 'INDEXED')) this.at += 2;
      else if (this.is('TABLESAMPLE')) { this.take(); if (this.isName() && !this.symbol('(')) this.take(); this.skipParens(); if (this.accept('REPEATABLE', 'SEED')) this.skipParens(); if (!relation.alias) Object.assign(relation, this.alias()); }
      else if (this.dialect === 'clickhouse' && this.is('FINAL', 'SAMPLE')) { if (this.take().upper === 'SAMPLE') this.expression(COMPARE + 1); }
      else break;
    }
    relation.end = Math.max(relation.end, this.last.end); return relation;
  }
  alias(isFunction = false) {
    // Oracle has no AS before the alias of a table.
    const as = this.oracle ? undefined : this.accept('AS'); if (as ? !(this.isName() || this.kindAt() === 'string' || this.symbol('(')) : !this.isAlias()) return as ? this.fail() : {};
    if (as && this.symbol('(')) return { as, definitions: this.columnDefinitions() };
    const alias = as && this.kindAt() === 'word' ? this.anyName() : this.take(); let columns, definitions;
    if (this.symbol('(')) { if (!isFunction && (this.sqlite || this.oracle)) this.fail(); columns = isFunction ? this.attempt(() => this.names()) : this.names(); if (!columns) definitions = this.columnDefinitions(this.postgres); }
    return { as, alias, columns, definitions };
  }
  /** (a int, b text). mayLack: one that has no type yet is read, too. */
  columnDefinitions(mayLack) { this.expectSymbol('('); const { items } = this.list(() => { const name = this.ownName(); return this.node('column-definition', name.start, { name, type: mayLack && (this.symbol(',') || this.symbol(')')) ? undefined : this.type(), constraints: [] }); }); this.expectSymbol(')'); return items; }
  pivot(source) {
    const token = this.take(), isUnpivot = token.upper === 'UNPIVOT'; this.accept('XML'); if (this.accept('INCLUDE', 'EXCLUDE')) this.expect('NULLS'); const open = this.expectSymbol('('), props = { source, token, isUnpivot };
    const read = this.attempt(() => {
      const values = this.list(() => { const expression = isUnpivot ? this.symbol('(') ? this.prefix() : this.named() : this.expression(); let alias; if (this.accept('AS')) alias = this.anyName(); else if (this.isAlias()) alias = this.take(); return this.node('item', expression.start, { expression, alias }); }).items;
      this.expect('FOR'); const over = this.symbol('(') ? this.prefix() : this.named(); this.expect('IN'); this.expectSymbol('('); const { items } = this.list(() => { const expression = this.expression(); let alias; if (this.accept('AS')) alias = this.kindAt() === 'string' ? this.take() : this.symbol('(') ? (this.skipParens(), undefined) : this.anyName(); else if (this.isAlias()) alias = this.take(); return this.node('item', expression.start, { expression, alias }); }); this.expectSymbol(')'); this.expectSymbol(')');
      return { values, over, names: items };
    });
    if (read) Object.assign(props, read); else { this.at = this.indexOf(open); this.skipParens(); props.values = undefined; } return this.node('pivot', source.start, { ...props, ...this.alias() });
  }

  /** RETURNING at the end of a statement. MySQL has none, and MariaDB has none for UPDATE: as in the original nothing is said about what stands there. */
  returned(props) {
    if (!this.is('RETURNING') && !(this.oracle && this.is('RETURN'))) return;
    if (this.dialect === 'mysql' || this.dialect === 'mariadb' && props.setToken) { while (this.token && !this.symbol(';')) this.take(); return; }
    props.returning = this.returning();
  }
  returning() {
    const token = this.take(), props = { token, isOutput: token.upper === 'OUTPUT' }; Object.assign(props, this.list(() => this.item()));
    if (this.accept('BULK')) this.expect('COLLECT'); if (this.accept('INTO')) { if (props.isOutput) { const start = this.startHere; props.table = this.node('table', start, { parts: this.path() }); if (this.symbol('(')) props.columns = this.columnList(); } else { this.accept('STRICT'); props.into = this.list(() => this.target()).items; } }
    return this.node('returning', token.start, props);
  }
  columnName() { const { start } = this.token ?? this.fail(), parts = this.path(true);
    // tags[1], tags[1:2] and lines[1].amount of PostgreSQL.
    while (this.symbol('[')) { this.take(); while (!this.symbol(']')) { if (this.isOver) this.fail(); if (!this.acceptSymbol(':')) this.expression(); } this.take(); while (this.acceptSymbol('.')) this.name(); } return this.node('column', start, { parts });
  }
  columnList() { this.expectSymbol('('); const list = this.symbol(')') ? { items: [], commas: [] } : this.list(() => this.columnName()); this.expectSymbol(')'); return list.items; }
  /** SET a = 1, (b, c) = (…), @v = d = 2, e += 1 */
  assignment() {
    const { start } = this.token ?? this.fail(); let target, variable;
    if (this.symbol('(')) { this.take(); const { items } = this.list(() => this.columnName()); this.expectSymbol(')'); target = this.node('tuple', start, { items }); }
    else if (this.kindAt() === 'variable') { variable = this.prefix(); if (this.symbol('=') && this.isName(1) && this.symbol('=', 2)) { this.take(); target = this.columnName(); } else { target = variable; variable = undefined; } }
    else { target = this.columnName(); if (this.server && this.symbol('(')) { this.skipParens(); return this.node('set-column', start, { target, operator: '.' }); } }
    const sign = this.take(); if (sign.kind !== 'symbol' || !/^(?:[-+*/%&|^:]?=)$/u.test(sign.value)) this.fail();
    return this.node('set-column', start, { target, variable, operator: sign.value, equals: sign, value: this.expression() });
  }
  sets() { return this.list(() => this.assignment()).items; }

  insert() {
    const token = this.take(), props = { token }; while (this.accept('LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY', 'IGNORE', 'OVERWRITE')); if (this.accept('OR')) props.or = this.take().upper; if (this.server && this.is('TOP')) props.top = this.top();
    if (this.oracle && (this.is('ALL') || this.is('FIRST') && this.next(1, 'WHEN'))) return this.insertAll(token);
    props.into = this.accept('INTO'); this.is('TABLE') && this.isName(1) && this.take(); props.target = this.insertTarget(); Object.assign(props, this.insertValues()); return this.node('insert', token.start, props);
  }
  insertTarget() {
    // Oracle writes into a query, too: INSERT INTO (SELECT …) VALUES (…).
    if (this.oracle && this.symbol('(') && this.startsQuery(1)) return this.relation(); const { start } = this.token ?? this.fail(), parts = this.path(true), props = { parts, named: this.last.end }; if (this.oracle && this.symbol('@')) { this.take(); this.path(); props.isRemote = true; } if (this.is('PARTITION') && this.symbol('(', 1)) { this.take(); this.skipParens(); } if (this.server && this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); }
    const as = this.accept('AS'); if (as || this.isAlias() && !this.is('OVERRIDING', 'DEFAULT', 'VALUE', 'TABLE', 'EXEC', 'SELECT', 'OUTPUT')) { props.as = as; props.alias = this.name(); } return this.node('table', start, props);
  }
  insertValues() {
    const props = {}; if (this.symbol('(') && !this.startsQuery()) { props.open = this.token; props.columns = this.columnList(); props.close = this.last; }
    props.headEnd = this.last.end; if (this.accept('OVERRIDING')) { this.expect('SYSTEM', 'USER'); this.expect('VALUE'); } if (this.is('OUTPUT')) props.returning = this.returning();
    if (this.is('VALUES', 'VALUE')) { props.values = this.take(); const rows = this.list(() => { const from = this.token?.start; this.accept('ROW'); return this.symbol('(') || !this.oracle ? this.row(from) : this.node('row', from, { items: [this.expression()], commas: [] }); }); props.rows = rows.items; props.rowCommas = rows.commas; }
    else if (this.is('DEFAULT') && this.next(1, 'VALUES')) { this.at += 2; props.defaults = true; }
    else if (this.is('SET')) { this.take(); props.sets = this.sets(); }
    else if (this.server && this.is('EXEC', 'EXECUTE')) props.call = this.execute();
    else if (this.is('SELECT', 'WITH', 'TABLE') || this.symbol('(')) props.source = this.with(); else this.fail();
    if (this.mysql && this.accept('AS')) { props.newRow = this.name(); if (this.symbol('(')) props.newColumns = this.names(); }
    if (this.is('ON') && this.next(1, 'DUPLICATE')) { const { start } = this.take(); this.take(); this.expect('KEY'); this.expect('UPDATE'); props.duplicate = this.node('duplicate', start, { sets: this.sets() }); }
    while (this.is('ON') && this.next(1, 'CONFLICT')) (props.conflict ??= []).push(this.conflict());
    if (this.is('LOG')) this.logErrors(); this.returned(props); return props;
  }
  /** LOG ERRORS INTO err ('x') REJECT LIMIT 5 of Oracle. */
  logErrors() { this.take(); this.expect('ERRORS'); if (this.accept('INTO')) this.path(); if (this.symbol('(')) this.skipParens(); if (this.accept('REJECT')) { this.expect('LIMIT'); this.take(); } }
  conflict() {
    const { start } = this.take(), props = {}; this.take();
    if (this.symbol('(')) { this.take(); props.target = this.list(() => { const sort = this.sorted(); if (this.isName() && !this.symbol(')')) this.path(); return sort; }).items; this.expectSymbol(')'); if (this.accept('WHERE')) props.targetWhere = this.expression(); } else if (this.is('ON')) { this.take(); this.expect('CONSTRAINT'); props.constraint = this.name(); }
    this.expect('DO'); if (this.accept('NOTHING')) props.isNothing = true; else { this.expect('UPDATE'); this.expect('SET'); props.sets = this.sets(); if (this.accept('WHERE')) props.where = this.expression(); } return this.node('conflict', start, props);
  }
  insertAll(token) {
    const branches = []; this.take(); let condition, from;
    const into = () => { const { start } = this.expect('INTO'), target = this.insertTarget(), props = { condition, target }; if (this.symbol('(')) props.columns = this.columnList(); if (this.is('VALUES')) { props.values = this.take(); props.rows = [this.row()]; } branches.push(this.node('insert-branch', from ?? start, props)); condition = from = undefined; };
    while (!this.is('SELECT', 'WITH') && !this.symbol('(')) { if (this.accept('WHEN')) { from = this.last.start; condition = this.expression(); this.expect('THEN'); } else if (this.accept('ELSE')); else into(); }
    return this.node('insert-all', token.start, { token, branches, source: this.with() });
  }

  /** WHERE, ORDER BY, LIMIT and RETURNING of an UPDATE or DELETE. */
  filtered(props) {
    if (this.is('WHERE')) { props.whereToken = this.take(); if (this.is('CURRENT') && this.next(1, 'OF')) { this.at += 2; props.current = this.name(); } else props.where = this.expression(); }
    if (this.is('ORDER')) props.order = this.order(); while (this.is('LIMIT', 'OFFSET') || this.dialect === 'h2' && this.is('FETCH')) (props.limits ??= []).push(this.limit() ?? this.fail());
    if (this.server && this.is('OPTION') && this.symbol('(', 1)) { this.take(); this.skipParens(); }
    this.returned(props); if (this.is('LOG')) this.logErrors(); return props;
  }
  update() {
    const token = this.take(), props = { token }; while (this.accept('LOW_PRIORITY', 'IGNORE')); if (this.accept('OR')) this.take(); if (this.server && this.is('TOP')) props.top = this.top(); const { start } = this.token ?? this.fail();
    props.target = this.node('from', start, this.list(() => this.table())); props.setToken = this.expect('SET'); props.sets = this.sets(); if (this.is('OUTPUT')) props.returning = this.returning();
    if (this.is('FROM')) props.from = this.from(); return this.node('update', token.start, this.filtered(props));
  }
  delete() {
    const token = this.take(), props = { token }; while (this.accept('LOW_PRIORITY', 'QUICK', 'IGNORE')); if (this.server && this.is('TOP')) props.top = this.top(); let from = this.accept('FROM'); const { start } = this.token ?? this.fail();
    // MySQL allows DELETE a.* FROM a.
    const first = this.node('from', start, this.list(() => { const table = this.table(); if (this.mysql && this.symbol('.') && this.symbol('*', 1)) { this.at += 2; table.end = this.last.end; } return table; })); if (!from && this.mysql || from && this.mysql && this.is('USING')) props.targets = first; else props.target = first;
    if (this.is('OUTPUT')) props.returning = this.returning();
    if (this.is('FROM')) { from = this.token; const source = this.from(); if (this.mysql) props.target = source; else { props.targets = props.target; props.target = source; } }
    else if (this.is('USING')) { const using = this.from(); if (props.targets) props.target = using; else props.using = using; }
    if (props.target === undefined) { props.target = props.targets; props.targets = undefined; } props.fromToken = from; return this.node('delete', token.start, this.filtered(props));
  }
  merge() {
    const token = this.take(), props = { token, branches: [] }; if (this.server && this.is('TOP')) props.top = this.top(); props.into = this.accept('INTO');
    const { start } = this.token ?? this.fail(); props.target = this.withHints(this.node('table', start, { parts: this.path(true), named: this.last.end, ...this.dialect === 'h2' && this.is('KEY') && this.symbol('(', 1) ? {} : this.tableAlias() }));
    // H2: MERGE INTO t(a, b) KEY(a) VALUES (1, 2)
    if (!this.is('USING')) { if (this.symbol('(')) props.columns = this.columnList(); if (this.accept('KEY')) props.keys = this.columnList(); if (this.accept('VALUES')) props.rows = this.list(() => this.row()).items; else props.source = this.with(); return this.node('merge', token.start, props); }
    this.take(); props.source = this.table(); this.expect('ON'); props.on = this.expression();
    while (this.is('WHEN')) {
      const own = this.take(), branch = { token: own }; branch.matched = !this.accept('NOT'); this.expect('MATCHED'); if (this.accept('BY')) branch.by = this.expect('TARGET', 'SOURCE').upper; if (this.accept('AND')) branch.condition = this.expression(); this.expect('THEN');
      if (this.accept('UPDATE')) { this.expect('SET'); branch.sets = this.sets(); if (this.accept('WHERE')) branch.where = this.expression(); if (this.is('DELETE') && this.next(1, 'WHERE')) { this.at += 2; branch.deleteWhere = this.expression(); } }
      else if (this.accept('DELETE')) branch.isDelete = true; else if (this.accept('DO')) { this.expect('NOTHING'); branch.isNothing = true; }
      else { this.expect('INSERT'); if (this.symbol('(')) branch.columns = this.columnList(); if (this.accept('OVERRIDING')) this.at += 2; if (this.accept('DEFAULT')) { this.expect('VALUES'); branch.defaults = true; } else { branch.values = this.expect('VALUES'); branch.rows = [this.row()]; } if (this.accept('WHERE')) branch.where = this.expression(); }
      props.branches.push(this.node('merge-branch', own.start, branch));
    }
    if (!props.branches.length) this.fail(); if (this.is('OUTPUT', 'RETURNING')) props.returning = this.returning(); if (this.server && this.is('OPTION') && this.symbol('(', 1)) { this.take(); this.skipParens(); } if (this.is('LOG')) this.logErrors(); return this.node('merge', token.start, props);
  }
}

module.exports = { Queries, NEVER };
