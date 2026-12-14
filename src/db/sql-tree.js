'use strict';

// Reads SQL statements into a small tree for the editor's intentions. Nothing is sent anywhere and nothing is guessed:
// a statement with a part this file does not know has no tree.
const LIMITS = { bytes: 256 * 1024, tokens: 30000, depth: 60 };
const words = text => new Set(text.split(' '));
const CLAUSE = words('SELECT FROM WHERE GROUP HAVING ORDER LIMIT OFFSET FETCH UNION INTERSECT EXCEPT MINUS WINDOW QUALIFY INTO FOR LOCK ON USING SET VALUES RETURNING WITH AND OR XOR NOT AS JOIN INNER LEFT RIGHT FULL CROSS NATURAL STRAIGHT_JOIN OUTER BETWEEN LIKE ILIKE RLIKE REGEXP IN IS THEN WHEN ELSE END ASC DESC BY DISTINCT ESCAPE COLLATE DIV MOD CASE EXISTS UPDATE DELETE INSERT USE FORCE IGNORE PARTITION SEPARATOR NULLS');
const NO_CALL = words('SELECT FROM WHERE AND OR XOR NOT IN IS ON USING THEN WHEN ELSE END BETWEEN LIKE ILIKE AS BY ORDER GROUP HAVING LIMIT UNION INTERSECT EXCEPT CASE EXISTS');
const JOIN_WORDS = words('NATURAL INNER CROSS LEFT RIGHT FULL OUTER JOIN STRAIGHT_JOIN');
const SET_WORDS = words('UNION INTERSECT EXCEPT MINUS');
const SELECT_OPTIONS = words('ALL DISTINCTROW HIGH_PRIORITY STRAIGHT_JOIN SQL_SMALL_RESULT SQL_BIG_RESULT SQL_BUFFER_RESULT SQL_NO_CACHE SQL_CALC_FOUND_ROWS');
const UNITS = words('MICROSECOND SECOND MINUTE HOUR DAY WEEK MONTH QUARTER YEAR DAY_HOUR DAY_MINUTE DAY_SECOND DAY_MICROSECOND HOUR_MINUTE HOUR_SECOND HOUR_MICROSECOND MINUTE_SECOND MINUTE_MICROSECOND SECOND_MICROSECOND YEAR_MONTH');
const SYMBOLS = ['<=>', '->>', '#>>', '!=', '<>', '>=', '<=', '||', '&&', ':=', '::', '->', '<<', '>>', '@>', '<@', '#>', '!~', '~*'];
const BINDING = { OR: 1, XOR: 2, AND: 3, '&&': 3, '|': 6, '&': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '||': 9, '*': 10, '/': 10, '%': 10, DIV: 10, MOD: 10, '^': 11 };
const COMPARE = 5;
const COMPARING = new Set(['=', '<>', '!=', '<', '>', '<=', '>=', '<=>', '~', '!~', '~*', '@>', '<@', '->', '->>', '#>', '#>>']);

const mysqlLike = dialect => dialect === 'mysql' || dialect === 'mariadb';

function tokenize(text, { dialect = 'mysql', ansiQuotes = false } = {}) {
  const tokens = [], comments = [], mysql = mysqlLike(dialect), brackets = dialect === 'mssql' || dialect === 'sqlserver' || dialect === 'sqlite';
  const add = (kind, start, end, value, extra) => tokens.push({ kind, start, end, value, upper: value.toUpperCase(), ...extra });
  for (let at = 0; at < text.length;) {
    const char = text[at], start = at;
    if (/[\s﻿]/u.test(char)) { at++; continue; }
    if (text.startsWith('--', at) && (!mysql || /\s/u.test(text[at + 2] ?? ' ')) || char === '#' && mysql && text[at + 1] !== '{') {
      const end = text.indexOf('\n', at); at = end < 0 ? text.length : end; comments.push({ start, end: at }); continue;
    }
    if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2); if (end < 0) return { tokens, comments, open: true };
      at = end + 2; comments.push({ start, end: at }); continue;
    }
    const closing = char === '[' && brackets ? ']' : "'\"`".includes(char) ? char : '';
    if (closing) {
      const name = char === '`' || char === '[' || char === '"' && (!mysql || ansiQuotes); let value = ''; at++;
      for (;;) {
        if (at >= text.length) return { tokens, comments, open: true };
        if (text[at] === closing) { if (text[at + 1] !== closing) { at++; break; } value += closing; at += 2; continue; }
        if (text[at] === '\\' && !name && mysql && at + 1 < text.length) { value += text.slice(at, at + 2); at += 2; continue; }
        value += text[at++];
      }
      add(name ? 'name' : 'string', start, at, value, name ? { quoted: true } : { quote: char }); continue;
    }
    const dollar = char === '$' && /^\$(?:[A-Za-z_]\w*)?\$/u.exec(text.slice(at, at + 64));
    if (dollar) {
      const end = text.indexOf(dollar[0], at + dollar[0].length); if (end < 0) return { tokens, comments, open: true };
      at = end + dollar[0].length; add('string', start, at, text.slice(start, at), { quote: '$' }); continue;
    }
    let match = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(text.slice(at, at + 300));
    if (match) { at += match[0].length; add('word', start, at, match[0]); continue; }
    match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/u.exec(text.slice(at, at + 300));
    if (match) { at += match[0].length; add('number', start, at, match[0]); continue; }
    match = /^(?:\?|[#$]\{[^}]*\}|:[\p{L}_][\p{L}\p{N}_.]*|@@?[\p{L}_][\p{L}\p{N}_$.]*|\$\d+)/u.exec(text.slice(at, at + 300));
    if (match && !(match[0][0] === ':' && text[at - 1] === ':')) { at += match[0].length; add('parameter', start, at, match[0]); continue; }
    const symbol = SYMBOLS.find(item => text.startsWith(item, at)) ?? char; at += symbol.length; add('symbol', start, at, symbol);
    if (tokens.length > LIMITS.tokens) return { tokens, comments, open: true };
  }
  return { tokens, comments, open: false };
}

class Unknown extends Error {}

class Parser {
  constructor(text, tokens) {
    this.text = text; this.tokens = tokens; this.at = 0; this.depth = 0;
    const open = [];
    for (const token of tokens) {
      if (token.kind !== 'symbol') continue;
      if (token.value === '(') open.push(token);
      else if (token.value === ')') { const other = open.pop(); if (!other) throw new Unknown(); other.close = token; }
    }
    if (open.length) throw new Unknown();
  }
  get token() { return this.tokens[this.at]; }
  get last() { return this.tokens[this.at - 1]; }
  fail() { throw new Unknown(); }
  is(...names) { const token = this.token; return !!token && token.kind === 'word' && names.includes(token.upper); }
  next(offset, ...names) { const token = this.tokens[this.at + offset]; return !!token && token.kind === 'word' && names.includes(token.upper); }
  symbol(value, offset = 0) { const token = this.tokens[this.at + offset]; return !!token && token.kind === 'symbol' && token.value === value; }
  take() { const token = this.token; if (!token) this.fail(); this.at++; return token; }
  accept(...names) { return this.is(...names) ? this.take() : undefined; }
  acceptSymbol(value) { return this.symbol(value) ? this.take() : undefined; }
  expect(...names) { return this.accept(...names) ?? this.fail(); }
  expectSymbol(value) { return this.acceptSymbol(value) ?? this.fail(); }
  isName(offset = 0) { const token = this.tokens[this.at + offset]; return !!token && (token.kind === 'name' || token.kind === 'word' && !CLAUSE.has(token.upper)); }
  name() { return this.isName() ? this.take() : this.fail(); }
  skipParens() { const open = this.expectSymbol('('); while (this.token !== open.close) this.at++; this.at++; return open; }
  node(kind, start, props) { return { node: true, kind, start, end: this.last.end, ...props }; }
  deeper(read) { if (++this.depth > LIMITS.depth) this.fail(); try { return read(); } finally { this.depth--; } }
  list(read) { const items = [read()], commas = []; while (this.symbol(',')) { commas.push(this.take()); items.push(read()); } return { items, commas }; }

  statement() {
    let result;
    if (this.is('SELECT', 'WITH', 'VALUES') || this.symbol('(')) result = this.with(true);
    else if (this.is('INSERT', 'REPLACE')) result = this.insert();
    else if (this.is('UPDATE')) result = this.update();
    else if (this.is('DELETE')) result = this.delete();
    else if (this.is('CREATE')) result = this.create();
    else this.fail();
    if (this.token) this.fail();
    return result;
  }

  with(statement) {
    if (!this.is('WITH')) return this.query();
    const first = this.take(), recursive = !!this.accept('RECURSIVE');
    const { items } = this.list(() => {
      const name = this.name(), start = name.start; let columns;
      if (this.symbol('(')) { this.take(); columns = this.list(() => this.name()).items; this.expectSymbol(')'); }
      this.expect('AS'); if (this.accept('NOT')) this.expect('MATERIALIZED'); else this.accept('MATERIALIZED');
      this.expectSymbol('('); const query = this.with(); this.expectSymbol(')');
      return this.node('cte', start, { name, columns, query });
    });
    const clause = this.node('with', first.start, { items, recursive, token: first });
    if (statement && this.is('INSERT', 'UPDATE', 'DELETE')) { const inner = this.is('INSERT') ? this.insert() : this.is('UPDATE') ? this.update() : this.delete(); return { ...inner, start: first.start, bodyStart: inner.start, with: clause }; }
    const query = this.query(); query.with = clause; query.start = first.start; return query;
  }

  query() {
    return this.deeper(() => {
      const start = this.token?.start ?? this.fail(); let body = this.branch();
      while (this.token?.kind === 'word' && SET_WORDS.has(this.token.upper)) {
        const operator = [this.take()]; if (this.is('ALL', 'DISTINCT')) operator.push(this.take());
        const right = this.branch(); body = this.node('set', body.start, { operator, left: body, right });
      }
      const props = { body, bodyStart: start };
      if (this.is('ORDER')) props.order = this.order();
      if (this.is('LIMIT')) { const token = this.take(), items = this.list(() => this.is('ALL') ? this.constant() : this.expression()).items; if (this.accept('OFFSET')) items.push(this.expression()); props.limit = this.node('limit', token.start, { items }); }
      if (this.is('OFFSET')) { const token = this.take(), items = [this.expression()]; this.accept('ROW', 'ROWS'); props.offset = this.node('limit', token.start, { items }); }
      if (this.is('FETCH')) { const token = this.take(); this.expect('FIRST', 'NEXT'); if (!this.is('ROW', 'ROWS')) this.expression(); this.expect('ROW', 'ROWS'); this.expect('ONLY'); props.fetch = this.node('limit', token.start, { items: [] }); }
      if (this.is('FOR') && this.next(1, 'UPDATE', 'SHARE')) { this.take(); this.take(); if (this.accept('NOWAIT') === undefined && this.accept('SKIP')) this.expect('LOCKED'); props.locking = true; }
      return this.node('query', start, props);
    });
  }

  branch() {
    if (this.symbol('(')) { const open = this.take(), query = this.with(); this.expectSymbol(')'); return this.node('group', open.start, { query }); }
    if (this.is('VALUES')) { const token = this.take(); const rows = this.list(() => { const row = this.accept('ROW'); return this.row(row?.start); }).items; return this.node('values', token.start, { rows }); }
    const token = this.expect('SELECT'), props = { token }; let distinct;
    for (;;) {
      if (this.is('DISTINCT')) { distinct = this.take(); if (this.is('ON')) this.fail(); continue; }
      if (this.token?.kind === 'word' && SELECT_OPTIONS.has(this.token.upper)) { if (this.take().upper === 'DISTINCTROW') this.fail(); continue; }
      break;
    }
    if (this.is('TOP')) { props.top = this.take(); if (this.symbol('(')) this.skipParens(); else if (this.take().kind !== 'number') this.fail(); }
    props.distinct = distinct; Object.assign(props, this.list(() => this.item()));
    if (this.is('FROM')) { const from = this.take(); props.from = this.node('from', from.start, { token: from, ...this.tables() }); props.from.end = this.last.end; }
    if (this.is('WHERE')) { props.whereToken = this.take(); props.where = this.expression(); }
    if (this.is('GROUP')) {
      const tokens = [this.take(), this.expect('BY')], list = this.list(() => this.sorted()); if (this.is('WITH') && this.next(1, 'ROLLUP')) { this.take(); this.take(); list.rollup = true; }
      props.group = this.node('group-by', tokens[0].start, { tokens, ...list });
    }
    if (this.is('HAVING')) { props.havingToken = this.take(); props.having = this.expression(); }
    if (this.is('WINDOW')) { this.take(); this.list(() => { this.name(); this.expect('AS'); this.skipParens(); }); props.window = true; }
    return this.node('select', token.start, props);
  }

  order() { const tokens = [this.take(), this.expect('BY')]; const list = this.list(() => this.sorted()); return this.node('order-by', tokens[0].start, { tokens, ...list }); }
  sorted() {
    const start = this.token?.start, expression = this.expression(); this.accept('ASC', 'DESC'); if (this.accept('NULLS')) this.expect('FIRST', 'LAST');
    return this.node('sort', start, { expression });
  }

  item() {
    const start = this.token?.start ?? this.fail(), star = this.star(); if (star) return this.node('item', start, { expression: star });
    const expression = this.expression(), as = this.accept('AS'); let alias;
    if (this.isName() || this.token?.kind === 'string' && (as || this.token.quote !== '$')) alias = this.take(); else if (as) this.fail();
    return this.node('item', start, { expression, alias });
  }
  star() {
    let offset = 0; while (this.isName(offset) && this.symbol('.', offset + 1)) offset += 2;
    if (!this.symbol('*', offset)) return undefined;
    const start = this.token.start, parts = []; while (!this.symbol('*')) { parts.push(this.take()); this.take(); }
    const token = this.take(); return this.node('star', start, { parts, token });
  }

  tables() { return this.list(() => this.table()); }
  table() {
    let left = this.relation();
    while (this.token?.kind === 'word' && JOIN_WORDS.has(this.token.upper)) {
      const tokens = [this.take()]; while (tokens.at(-1).upper !== 'JOIN' && tokens.at(-1).upper !== 'STRAIGHT_JOIN') { if (!this.token || !JOIN_WORDS.has(this.token.upper)) this.fail(); tokens.push(this.take()); }
      const right = this.relation(), props = { tokens, left, right, natural: tokens[0].upper === 'NATURAL' };
      if (this.is('ON')) { props.onToken = this.take(); props.on = this.expression(); }
      else if (this.is('USING')) { props.usingToken = this.take(); this.expectSymbol('('); props.using = this.list(() => this.name()).items; props.usingEnd = this.expectSymbol(')').end; }
      left = this.node('join', left.start, props);
    }
    return left;
  }
  relation() {
    const start = this.token?.start ?? this.fail(); this.accept('LATERAL');
    if (this.symbol('(')) {
      const open = this.take();
      if (this.is('SELECT', 'WITH', 'VALUES') || this.symbol('(')) {
        const query = this.with(); this.expectSymbol(')');
        return this.node('derived', start, { open, query, ...this.alias(), lateral: start !== open.start });
      }
      const inner = this.table(); this.expectSymbol(')'); return this.node('nested', start, { inner });
    }
    const parts = [this.name()]; while (this.symbol('.')) { this.take(); parts.push(this.name()); }
    if (this.symbol('(')) { this.skipParens(); return this.node('table-function', start, this.alias()); }
    const named = this.last.end, alias = this.alias();
    while (this.is('USE', 'FORCE', 'IGNORE') && this.next(1, 'INDEX', 'KEY')) { this.take(); this.take(); if (this.accept('FOR')) while (!this.symbol('(')) this.take(); this.skipParens(); }
    if (this.is('WITH') && this.symbol('(', 1)) { this.take(); this.skipParens(); }
    return this.node('table', start, { parts, named, ...alias });
  }
  alias() {
    const as = this.accept('AS'); if (!this.isName()) return as ? this.fail() : {};
    const alias = this.take(); let columns; if (this.symbol('(')) { this.take(); columns = this.list(() => this.name()).items; this.expectSymbol(')'); }
    return { as, alias, columns };
  }

  row(start) {
    const open = this.expectSymbol('('); if (this.symbol(')')) { this.take(); return this.node('row', start ?? open.start, { items: [], commas: [] }); }
    const list = this.list(() => this.is('DEFAULT') ? this.constant() : this.expression()); this.expectSymbol(')'); return this.node('row', start ?? open.start, list);
  }
  insert() {
    const token = this.take(); while (this.accept('LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY', 'IGNORE')); if (this.accept('OR')) this.take();
    const into = this.accept('INTO'), start = this.token?.start, parts = [this.name()]; while (this.symbol('.')) { this.take(); parts.push(this.name()); }
    const target = this.node('table', start, { parts, named: this.last.end }), props = { token, into, target };
    if (this.symbol('(') && !this.next(1, 'SELECT', 'WITH')) { const open = this.take(); if (!this.symbol(')')) Object.assign(props, this.list(() => this.columnName())); this.expectSymbol(')'); props.columns = props.items ?? []; props.columnCommas = props.commas ?? []; delete props.items; delete props.commas; props.listStart = open.start; props.listEnd = this.last.end; }
    props.headEnd = this.last.end;
    if (this.is('VALUES', 'VALUE')) { props.values = this.take(); const rows = this.list(() => this.row()); props.rows = rows.items; props.rowCommas = rows.commas; }
    else if (this.is('SELECT', 'WITH') || this.symbol('(')) props.query = this.with();
    else if (this.accept('DEFAULT')) this.expect('VALUES');
    else if (this.accept('SET')) props.sets = this.list(() => this.assignment()).items;
    else this.fail();
    if (this.is('ON', 'RETURNING', 'AS')) { props.tail = this.token; this.at = this.tokens.length; }
    return this.node('insert', token.start, props);
  }
  columnName() { const start = this.token?.start, parts = [this.name()]; while (this.symbol('.')) { this.take(); parts.push(this.name()); } return this.node('column', start, { parts }); }
  assignment() { const start = this.token?.start, target = this.columnName(), equals = this.expectSymbol('='), value = this.is('DEFAULT') ? this.constant() : this.expression(); return this.node('set-column', start, { target, equals, value }); }
  update() {
    const token = this.take(); while (this.accept('LOW_PRIORITY', 'IGNORE', 'ONLY')); if (this.accept('OR')) this.take();
    const start = this.token?.start, props = { token, target: this.node('from', start, this.tables()) }; props.target.end = this.last.end;
    props.setToken = this.expect('SET'); props.sets = this.list(() => this.assignment()).items;
    if (this.is('FROM')) { const from = this.take(); props.from = this.node('from', from.start, { token: from, ...this.tables() }); props.from.end = this.last.end; }
    return this.node('update', token.start, this.filtered(props));
  }
  delete() {
    const token = this.take(); while (this.accept('LOW_PRIORITY', 'QUICK', 'IGNORE')); this.expect('FROM'); this.accept('ONLY');
    const start = this.token?.start, props = { token, target: this.node('from', start, this.tables()) }; props.target.end = this.last.end;
    return this.node('delete', token.start, this.filtered(props));
  }
  filtered(props) {
    if (this.is('WHERE')) { props.whereToken = this.take(); props.where = this.expression(); }
    if (this.is('ORDER')) props.order = this.order();
    if (this.is('LIMIT')) { const limit = this.take(); props.limit = this.node('limit', limit.start, { items: [this.expression()] }); }
    if (this.is('RETURNING')) { props.tail = this.token; this.at = this.tokens.length; }
    return props;
  }
  create() {
    const token = this.take(); if (this.accept('OR')) this.expect('REPLACE'); while (this.accept('TEMPORARY', 'TEMP', 'GLOBAL', 'LOCAL', 'UNLOGGED'));
    const kind = this.expect('TABLE', 'VIEW').upper; if (this.accept('IF')) { this.expect('NOT'); this.expect('EXISTS'); }
    const start = this.token?.start, parts = [this.name()]; while (this.symbol('.')) { this.take(); parts.push(this.name()); }
    const target = this.node('table', start, { parts, named: this.last.end }), props = { token, target, columns: [] };
    if (kind === 'VIEW') { if (this.symbol('(')) this.skipParens(); this.expect('AS'); props.query = this.with(); return this.node('create-view', token.start, props); }
    if (this.symbol('(')) {
      const open = this.take(), constraints = words('PRIMARY UNIQUE KEY INDEX CONSTRAINT FOREIGN CHECK FULLTEXT SPATIAL LIKE EXCLUDE');
      for (let first = true; this.token !== open.close;) {
        if (first && (this.token.kind === 'name' || this.token.kind === 'word' && !constraints.has(this.token.upper))) props.columns.push(this.token);
        first = false; if (this.symbol('(')) this.skipParens(); else if (this.take().value === ',') first = true;
      }
      this.take();
    }
    if (this.is('AS', 'SELECT')) props.columns = undefined;
    this.at = this.tokens.length; return this.node('create-table', token.start, props);
  }

  expression(floor = 0) {
    return this.deeper(() => {
      let left = this.prefix();
      for (;;) {
        const token = this.token; if (!token) return left;
        const start = left.start, not = token.kind === 'word' && token.upper === 'NOT' ? token : undefined, at = not ? 1 : 0, head = this.tokens[this.at + at];
        if (head?.kind === 'word' && ['BETWEEN', 'IN', 'LIKE', 'ILIKE', 'RLIKE', 'REGEXP', 'SIMILAR', 'GLOB', 'MATCH'].includes(head.upper) && (head.upper !== 'MATCH' || !this.symbol('(', at + 1))) {
          if (floor > COMPARE) return left; this.at += at + 1; const tokens = not ? [not, head] : [head];
          if (head.upper === 'BETWEEN') { const low = this.expression(COMPARE + 1), and = this.expect('AND'), high = this.expression(COMPARE + 1); left = this.node('between', start, { left, low, and, high, not: !!not, tokens }); continue; }
          if (head.upper === 'IN') {
            if (!this.symbol('(')) { const right = this.expression(COMPARE + 1); left = this.node('in', start, { left, right, not: !!not, tokens, items: undefined }); continue; }
            if (this.next(1, 'SELECT', 'WITH')) { const open = this.take(), query = this.with(); this.expectSymbol(')'); const right = this.node('subquery', open.start, { query }); left = this.node('in', start, { left, right, not: !!not, tokens }); continue; }
            const right = this.row(); left = this.node('in', start, { left, right, items: right.items, not: !!not, tokens }); continue;
          }
          if (head.upper === 'SIMILAR') this.expect('TO');
          const right = this.expression(COMPARE + 1); if (this.accept('ESCAPE')) this.expression(COMPARE + 1);
          left = this.node('binary', start, { operator: not ? `not ${head.value}` : head.value, upper: head.upper, tokens, left, right, not: !!not }); continue;
        }
        if (not) return left;
        if (token.kind === 'word' && token.upper === 'IS') {
          if (floor > COMPARE) return left; const tokens = [this.take()]; if (this.is('NOT')) tokens.push(this.take());
          if (this.accept('DISTINCT')) { this.expect('FROM'); const right = this.expression(COMPARE + 1); left = this.node('is', start, { left, right, tokens }); continue; }
          const right = this.constant(); left = this.node('is', start, { left, right, tokens }); continue;
        }
        if (token.kind === 'word' && token.upper === 'COLLATE') { this.take(); this.take(); left = this.node('postfix', start, { value: left }); continue; }
        if (token.kind === 'word' && token.upper === 'AT' && this.next(1, 'TIME')) { this.take(); this.take(); this.expect('ZONE'); const zone = this.prefix(); left = this.node('postfix', start, { value: left, zone }); continue; }
        if (token.kind === 'symbol' && token.value === '::') { this.take(); this.type(); left = this.node('postfix', start, { value: left }); continue; }
        if (token.kind === 'symbol' && COMPARING.has(token.value)) {
          const tight = token.value.includes('->') || token.value.includes('#>'), level = tight ? 12 : COMPARE; if (floor > level) return left;
          this.take(); if (this.is('ANY', 'ALL', 'SOME') && this.symbol('(', 1)) this.take();
          const right = this.expression(level + 1); left = this.node('binary', start, { operator: token.value, upper: token.value, tokens: [token], left, right }); continue;
        }
        const name = token.kind === 'word' || token.kind === 'symbol' ? token.upper : '', level = BINDING[name];
        if (!level || level < floor || level === floor && floor === 0) return left;
        this.take(); const right = this.expression(level + 1);
        left = this.node('binary', start, { operator: token.value, upper: name === '&&' ? 'AND' : name, tokens: [token], left, right });
      }
    });
  }
  type() { this.name(); while (this.isName() && this.is('VARYING', 'PRECISION')) this.take(); if (this.symbol('(')) this.skipParens(); while (this.symbol('[')) { this.take(); if (this.token?.kind === 'number') this.take(); this.expectSymbol(']'); } }
  constant() { const token = this.take(); if (token.kind !== 'word') this.fail(); return this.node('constant', token.start, { token }); }

  prefix() {
    const token = this.token ?? this.fail(), start = token.start;
    if (token.kind === 'string') { this.take(); while (this.token?.kind === 'string') this.take(); return this.node('string', start, { token, joined: this.last !== token }); }
    if (token.kind === 'number') { this.take(); return this.node('number', start, { token }); }
    if (token.kind === 'parameter') { this.take(); if (this.symbol(':=')) this.fail(); return this.node('parameter', start, { token }); }
    if (token.kind === 'symbol') {
      if (token.value === '(') {
        if (this.next(1, 'SELECT', 'WITH')) { this.take(); const query = this.with(); this.expectSymbol(')'); return this.node('subquery', start, { query }); }
        this.take(); const list = this.list(() => this.expression()); this.expectSymbol(')');
        return list.items.length === 1 ? this.node('paren', start, { value: list.items[0] }) : this.node('tuple', start, list);
      }
      if (['-', '+', '~', '!'].includes(token.value)) { this.take(); const value = this.expression(12); return this.node('unary', start, { operator: token.value, value }); }
      this.fail();
    }
    if (token.kind === 'word') {
      if (token.upper === 'NOT') { this.take(); const value = this.expression(4); return this.node('not', start, { value }); }
      if (token.upper === 'EXISTS') { this.take(); const open = this.expectSymbol('('), query = this.with(); this.expectSymbol(')'); return this.node('exists', start, { query: this.node('subquery', open.start, { query }) }); }
      if (token.upper === 'CASE') {
        this.take(); const parts = []; if (!this.is('WHEN')) parts.push(this.expression());
        if (!this.is('WHEN')) this.fail(); while (this.accept('WHEN')) { parts.push(this.expression()); this.expect('THEN'); parts.push(this.expression()); }
        if (this.accept('ELSE')) parts.push(this.expression()); this.expect('END'); return this.node('case', start, { parts });
      }
      if (token.upper === 'INTERVAL' && !this.symbol('(', 1) && !this.symbol(',', 1)) { this.take(); const value = this.expression(9); if (this.token?.kind === 'word' && UNITS.has(this.token.upper)) this.take(); return this.node('interval', start, { value }); }
      if (token.upper === 'BINARY' && !this.symbol(',', 1)) { this.take(); return this.node('unary', start, { operator: 'binary', value: this.expression(12) }); }
      if (['DATE', 'TIME', 'TIMESTAMP'].includes(token.upper) && this.tokens[this.at + 1]?.kind === 'string') { this.take(); const value = this.take(); return this.node('string', start, { token: value, joined: true }); }
      if (['NULL', 'TRUE', 'FALSE', 'UNKNOWN', 'CURRENT_DATE', 'CURRENT_TIME', 'CURRENT_TIMESTAMP', 'CURRENT_USER', 'SYSDATE'].includes(token.upper) && !this.symbol('(', 1)) return this.constant();
      if (this.symbol('(', 1) && !NO_CALL.has(token.upper)) return this.call([this.take()]);
      if (CLAUSE.has(token.upper)) this.fail();
    }
    const parts = [this.take()];
    while (this.symbol('.')) { this.take(); const part = this.token; if (part?.kind !== 'word' && part?.kind !== 'name') this.fail(); parts.push(this.take()); }
    if (this.symbol('(')) return this.call(parts);
    return this.node('column', start, { parts });
  }
  call(parts) {
    const start = parts[0].start, open = this.expectSymbol('('), from = this.at, props = { parts, items: [], commas: [] };
    if (!this.symbol(')')) {
      try {
        this.accept('DISTINCT', 'ALL'); const star = this.star();
        if (star) props.star = star; else Object.assign(props, this.list(() => this.expression()));
        if (this.is('ORDER')) props.order = this.order(); if (this.accept('SEPARATOR')) this.take();
        if (this.token !== open.close) this.fail();
      } catch (error) {
        if (!(error instanceof Unknown)) throw error;
        props.items = []; props.commas = []; delete props.star; delete props.order; props.opaque = true; this.at = from; while (this.token !== open.close) this.at++;
      }
    }
    this.take();
    if (this.is('FILTER') && this.symbol('(', 1)) { this.take(); this.skipParens(); props.opaque = true; }
    if (this.is('WITHIN')) { this.take(); this.expect('GROUP'); this.skipParens(); props.opaque = true; }
    if (this.is('OVER')) { this.take(); if (this.symbol('(')) this.skipParens(); else this.name(); props.over = true; }
    return this.node('call', start, props);
  }
}

// The nodes directly under a node, in the order of the text.
function childrenOf(node) {
  const found = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (value?.node) found.push(value); else if (Array.isArray(value)) for (const item of value) if (item?.node) found.push(item);
  }
  return found.sort((a, b) => a.start - b.start);
}

function walk(node, visit) { if (visit(node) === false) return; for (const child of childrenOf(node)) walk(child, visit); }

// Each statement with its place (without the semicolon), its tokens and, when all of it is known, its tree.
function parseSql(text, options = {}) {
  if (Buffer.byteLength(text, 'utf8') > LIMITS.bytes) return { statements: [], tokens: [], comments: [], open: true };
  const { tokens, comments, open } = tokenize(text, options), statements = []; let group = [];
  const close = semicolon => {
    if (!group.length) return; const own = group; group = [];
    const statement = { start: own[0].start, end: own.at(-1).end, semicolon, tokens: own, tree: null };
    Object.defineProperty(statement, 'tree', { enumerable: true, configurable: true, get() {
      let tree = null;
      try { tree = new Parser(text, own).statement(); walk(tree, node => { for (const child of childrenOf(node)) Object.defineProperty(child, 'parent', { value: node, configurable: true }); }); }
      catch (error) { if (!(error instanceof Unknown)) throw error; }
      Object.defineProperty(statement, 'tree', { enumerable: true, value: tree }); return tree;
    } });
    statements.push(statement);
  };
  for (const token of tokens) { if (token.kind === 'symbol' && token.value === ';') close(token); else group.push(token); }
  close(undefined);
  return { statements, tokens, comments, open };
}

module.exports = { LIMITS, parseSql, childrenOf, walk, mysqlLike };
