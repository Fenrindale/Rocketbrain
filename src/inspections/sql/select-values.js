'use strict';

// What can be told about the value of an expression without running it: whether it is ever NULL, and whether it is always the same.

// Only in these dialects the original works out what an operator gives.
const COUNTS = new Set(['mysql', 'mariadb', 'postgresql', 'cockroach', 'sqlserver']);
const COMPARES = { '=': (a, b) => a === b, '<>': (a, b) => a !== b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '!<': (a, b) => a >= b, '!>': (a, b) => a <= b };
// Those that are true for a value and itself.
const HOLDS_FOR_SAME = new Set(['=', '<=', '>=', '!<', '!>']), NUMBERS = new Set(['+', '-', '*', '/', '%', 'DIV', 'MOD']), BITS = { '|': COUNTS, '&': COUNTS, '^': new Set(['mysql', 'mariadb', 'sqlserver']), '#': new Set(['postgresql', 'cockroach']), '<<': new Set(['postgresql', 'cockroach']), '>>': new Set(['postgresql', 'cockroach']) };
const NULL = { kind: 'null' }, truth = value => value === null ? NULL : { kind: 'boolean', value }, number = value => ({ kind: 'number', value }), TOO_MANY = 8;
/** The different ones of some values, undefined where one is not known or where they are too many to tell. */
const different = values => { const found = []; for (const value of values) { if (value === undefined) return undefined; if (!found.some(other => other.kind === value.kind && other.value === value.value)) found.push(value); } return found.length && found.length <= TOO_MANY ? found : undefined; };
const MOST = 1n << 63n, MOST_OF_INT = 1n << 31n;

/** Whether a relation stands on the side of an outer join that is filled with NULL where nothing fits. In the condition of that very join it is not yet. */
function isFilled(relation, node) {
  for (let child = relation, up = relation?.parent; up && up.kind !== 'from'; child = up, up = up.parent) {
    if (up.kind !== 'join') { if (up.kind === 'nested') continue; return false; } const { type, left, right } = up; if (!(type === 'FULL' || (type === 'LEFT' || up.isOuter) && child === right || type === 'RIGHT' && child === left)) continue;
    let at = node; while (at && at !== up && at !== up.on) at = at.parent; if (!at || at !== up.on) return true;
  } return false;
}
/** The same for a table with (+) of Oracle at its columns. */
const marked = new WeakMap();
function isMarked(model, relation) {
  const where = model.dialect === 'oracle' && model.ancestor(relation, 'select')?.where; if (!where) return false; let found = marked.get(where);
  if (!found) { marked.set(where, found = new Set()); model.walk(where, node => { if (node.kind === 'name' && model.ancestor(node, 'outer')) found.add(model.resolve(node).relation?.node); }); } return found.has(relation);
}

/** Whether the rows of a query are also summed up over its groups: then the columns it groups by get NULL. */
const isRolledUp = group => Boolean(group) && (group.rollup || group.items.some(({ expression }) => expression.isGrouping || expression.kind === 'call' && /^(?:ROLLUP|CUBE)$/u.test(expression.parts?.at(-1).upper)));

class Values {
  #model; #counts; #known = new Map(); #depth = 0; #isWritten = false;
  // What is never NULL, by its node and by the column of a query, for either state of #isWritten. A result is kept only when nothing it needs was left out: #cut is the lowest of the queries in #busy that was asked for once more.
  #full = [new Map(), new Map()]; #columns = [new Map(), new Map()]; #busy = new Map(); #cut = Infinity;
  constructor(model) { this.#model = model; this.#counts = COUNTS.has(model.dialect); }
  get counts() { return this.#counts; }

  // ---- Never NULL

  /** Whether an expression surely gives a value, as far as the original can tell. */
  neverNull(node) {
    const known = this.#full[Number(this.#isWritten)], found = known.get(node); if (found !== undefined) return found; if (this.#depth > 100) { this.#cut = -1; return false; }
    this.#depth++; try { return this.#kept(known, node, Infinity, () => this.#holds(node)); } finally { this.#depth--; }
  }
  #kept(known, key, level, find) { const before = this.#cut; this.#cut = Infinity; const found = find(); if (this.#cut >= level) { known.set(key, found); this.#cut = before; } else this.#cut = Math.min(before, this.#cut); return found; }
  /** Whether something is just being looked at, as a recursive query is that reads itself. */
  #isBusy(item) { const level = this.#busy.get(item); if (level === undefined) return false; this.#cut = Math.min(this.#cut, level); return true; }
  #within(item, find) { this.#busy.set(item, this.#busy.size); try { return find(); } finally { this.#busy.delete(item); } }
  #holds(node) {
    const model = this.#model, { dialect, isMysql, isPostgres } = model, never = item => this.neverNull(item), inside = item => item.kind === 'paren' ? inside(item.value) : never(item);
    switch (node.kind) {
      case 'number': case 'boolean': case 'array': return true; case 'string': return !node.isJoined || isMysql; case 'interval': return dialect !== 'sqlite'; case 'literal': return !isPostgres; case 'tuple': return isPostgres && /^row\b/iu.test(model.text.slice(node.start, node.start + 4));
      case 'not': return inner(node.value).kind !== 'name' && inside(node.value);
      case 'in': return inside(node.left) && (node.items ? node.items.every(inside) : node.query ? this.#neverNullColumn(node.query.query, 0) : false);
      case 'between': return inside(node.left) && inside(node.low) && inside(node.high); case 'like': return node.operator === 'LIKE' && inside(node.left) && inside(node.right) && (!node.escape || inside(node.escape));
      case 'is': switch (node.test) { case 'NULL': return !node.short && dialect !== 'oracle'; case 'TRUE': case 'FALSE': case 'UNKNOWN': return isMysql || dialect === 'sqlserver'; case 'DISTINCT': return isPostgres || dialect === 'sqlserver'; default: return false; }
      case 'unary': return this.#counts && (node.operator === '-' && (node.value.kind === 'paren' && inside(node.value) || node.value.kind === 'number' && (isMysql || /^\d+$/u.test(node.value.token.value)) || node.value.kind === 'unary' && never(node.value)) || node.operator === '!' && isMysql && inside(node.value));
      case 'binary': return this.#counts && this.#neverNullOf(node, inside);
      case 'quantified': return !isPostgres && node.value.kind === 'subquery' && this.#neverNullColumn(node.value.query, 0);
      case 'name': { const found = model.resolve(node); return found.is === 'column' ? this.#isFull(found.column, found.relation, node) : found.is === 'alias' && !this.#isBusy(found.item) && this.#within(found.item, () => inside(found.item.expression)); } default: return false;
    }
  }
  #neverNullOf(node, inside) {
    const { isMysql, isPostgres, dialect } = this.#model, { operator, left, right } = node;
    // One side alone may decide: a OR 1.
    if (operator === 'AND' || operator === 'OR') return typeof this.truthOf(node) === 'boolean' || isMysql && [left, right].some(side => this.truthOf(side) === (operator === 'OR')); if (operator === '<=>') return true; if (!inside(left) || !inside(right)) return false;
    if (operator === 'XOR') return true; if (operator === '||') return isPostgres; const types = [this.#model.typeOf(left), this.#model.typeOf(right)]; if (types.some(type => type && this.#isTooLong(type))) return false; if (BITS[operator]) return BITS[operator].has(dialect); if (right.kind === 'quantified') return Boolean(COMPARES[operator]);
    if (types.includes(undefined)) return false; const isNumber = type => this.#isNumber(type), isText = type => type.isText && type.name !== 'ENUM';
    if (COMPARES[operator]) return types.every(type => isNumber(type) || isText(type)) || types.every(type => type.family === 'boolean'); if (!NUMBERS.has(operator)) return false;
    // A division by 0 gives NULL in MySQL, and an error elsewhere.
    if (/^(?:\/|%|DIV|MOD)$/u.test(operator)) { const by = this.valueOf(right); if (by?.value === 0n || isMysql && !by && !this.#isConstant(right) || types.some(type => type.family === 'float')) return false; }
    return types.every(isNumber) || operator === '+' && (types.every(isText) && (isMysql || dialect === 'sqlserver') || isMysql && types.every(type => type.isText || type.family === 'integer'));
  }
  /** Whether the original counts and compares with values of a type. In SQL Server it does so with NUMERIC, but not with DECIMAL. */
  #isNumber(type) { const { dialect, isPostgres } = this.#model; return type.isNumeric && type.name !== 'YEAR' && !this.#isTooLong(type) && !(dialect === 'sqlserver' && /^DEC(?:IMAL)?$/u.test(type.name) && !type.isLiteral) || type.family === 'bit' && !isPostgres; }
  /** The whole numbers of MySQL that the original does not count with, for they may be longer than its own. */
  #isTooLong({ name, isUnsigned }) { return this.#model.isMysql && (name === 'BIGINT' && Boolean(isUnsigned) || name === 'SERIAL'); }
  #isConstant(node) { const { kind, token } = inner(node); return kind === 'number' && Number(token.value) !== 0; }
  /** Whether a column of a relation holds a value in every row that a place sees. */
  #isFull(column, relation, node) {
    if (!relation || !['table', 'derived', 'cte'].includes(relation.source) || isFilled(relation.node, node) || isMarked(this.#model, relation.node)) return false; const select = this.#model.ancestor(relation.node, 'select'); if (isRolledUp(select?.group) && this.#model.ancestor(node, 'select') === select && !this.#model.ancestor(node, 'from')) return false;
    if (relation.source === 'table') return column.query ? this.#isKeptBy(column.query, relation.table.columns.filter(other => other.query).indexOf(column)) : relation.table?.kind !== 'view' && this.#isKept(column); const query = relation.source === 'cte' ? relation.cte?.query : relation.node.query;
    return Boolean(query) && !(relation.source === 'cte' && relation.cte.columns) && this.#isFullOf(query, relation.columns.indexOf(column));
  }
  /** The same for a column of a subquery, a WITH query or a view, found once. */
  #isFullOf(query, at) {
    const all = this.#columns[Number(this.#isWritten)]; let known = all.get(query); if (!known) all.set(query, known = new Map()); if (known.has(at)) return known.get(at);
    return !this.#isBusy(query) && this.#kept(known, at, this.#busy.size, () => this.#within(query, () => this.#neverNullColumn(query, at)));
  }
  /** What a table of the text tells must be written there: SERIAL and IDENTITY alone the original does not take for NOT NULL, and a primary key alone not for every rule: see #saysNotNull. */
  #isKept({ nullable, primaryKey, definition }) { return definition ? definition.constraints.some(({ word }) => word === 'NOT NULL') || !this.#isWritten && Boolean(primaryKey) : nullable === false || Boolean(primaryKey); }
  /** Whether a view, or a table made by a query, takes a column as it is from one that says NOT NULL. */
  #isKeptBy(query, at) { const { expression, item } = this.#model.columnsOf(query).columns[at] ?? {}; return [expression?.kind, item?.expression.kind].some(kind => kind === 'name' || kind === 'star') && this.#strictly(() => this.#isFullOf(query, at)); }
  /** The same for a column of a query, by its number. With UNION every branch must give a value. */
  #neverNullColumn(query, at) {
    if (at < 0 || !query) return false;
    switch (query.kind) {
      case 'query': return this.#neverNullColumn(query.body, at); case 'group': return this.#neverNullColumn(query.query, at); case 'union': return this.#neverNullColumn(query.left, at) && this.#neverNullColumn(query.right, at);
      case 'select': {
        const column = this.#model.columnsOf(query).columns[at]; if (!column) return false; if (column.item?.expression.kind !== 'star') return Boolean(column.expression) && this.neverNull(column.expression);
        const { relation, item } = column, own = relation && relation.column(column.key); return Boolean(own) && this.#isFull(own, relation, item);
      } default: return false;
    }
  }

  // ---- Always the same

  /** Whether two sides that are the same are worked out by the original: whole numbers with + and -, and columns of numbers, texts and truth values. */
  #isCompared(node) { const type = this.#model.typeOf(node), { kind, left, right } = inner(node); return Boolean(type) && (kind === 'binary' ? type.family === 'integer' && this.#isCompared(left) && this.#isCompared(right) : this.#isNumber(type) || type.family === 'boolean' || type.isText && type.name !== 'ENUM'); }
  /** The values an expression may have, where they are few and known: [{ kind: 'null', 'number', 'text' or 'boolean', value }]. Mostly it is one. */
  valuesOf(node) {
    if (!node) return undefined; if (this.#known.has(node)) return this.#known.get(node);
    // The first parts of a long chain come first, or the calls would lie too deep.
    const chain = [node]; for (let now = node; now.kind === 'binary' && now.left.kind === 'binary' && !this.#known.has(now.left); now = now.left) chain.push(now.left);
    for (const item of chain.reverse()) { this.#known.set(item, undefined); this.#known.set(item, this.#find(item)); } return this.#known.get(node);
  }
  /** Its value where it has only one. */
  valueOf(node) { const found = this.valuesOf(node); return found?.length === 1 ? found[0] : undefined; }
  /** true, false or null for a condition that always ends in the same way, undefined for another. */
  truthOf(node) { const found = this.valueOf(node); return found === undefined ? undefined : this.#truth(found); }
  #truth(found) { return found.kind === 'null' ? null : found.kind === 'boolean' ? found.value : found.kind === 'number' && this.#model.isMysql ? found.value !== 0n : undefined; }

  #find(node) {
    const model = this.#model, { isMysql, dialect } = model;
    switch (node.kind) {
      case 'null': return [NULL]; case 'boolean': return [truth(node.value)]; case 'string': return node.isJoined || node.token.prefix || node.token.quote !== "'" ? undefined : [{ kind: 'text', value: node.token.value }]; case 'paren': return this.valuesOf(node.value);
      case 'number': { const text = node.token.value; if (!/^\d+$/u.test(text)) return undefined; const value = BigInt(text); return value < (dialect === 'sqlserver' ? MOST_OF_INT : MOST) ? [number(value)] : undefined; }
      case 'unary': { const value = this.valueOf(node.value); if (node.operator === '-') return value?.kind === 'number' ? [number(-value.value)] : value?.kind === 'null' && isMysql ? [NULL] : undefined; if (node.operator !== '!' || !isMysql) return undefined; return this.#not(node.value); }
      case 'not': return this.#not(node.value); case 'binary': return this.#binary(node); case 'is': return this.#is(node); case 'case': return this.#case(node);
      case 'in': { if (!node.items?.length) { if (!node.query || node.not) return undefined; const found = this.#ofQuery(node.query.query); return this.valueOf(node.left)?.kind === 'null' ? [NULL] : found?.every(value => value.kind === 'null') ? [NULL, truth(false)] : undefined; } if (this.valueOf(node.left)?.kind === 'null' || node.items.every(item => this.valueOf(item)?.kind === 'null')) return [NULL]; return undefined; }
      // With one bound NOT BETWEEN may still be true: what is above the other bound is not between them.
      case 'between': { const [left, ...bounds] = [node.left, node.low, node.high].map(item => this.valueOf(item)?.kind === 'null'); return left || bounds.every(Boolean) || !node.not && bounds.some(Boolean) ? [NULL] : undefined; }
      case 'like': return [node.left, node.right].some(item => this.valueOf(item)?.kind === 'null') ? [NULL] : undefined;
      // With no row a subquery gives NULL, too. What else it gives is not told, since that may be missing.
      case 'subquery': { const found = this.#ofQuery(node.query); return found?.length === 1 && found[0].kind === 'null' ? found : undefined; }
      case 'name': return this.#ofColumn(node); default: return undefined;
    }
  }
  #ofQuery(query) { return this.#isBusy(query) ? undefined : this.#within(query, () => different(this.#written(query, 0))); }
  #not(value) { const found = this.truthOf(value); return found === undefined ? undefined : [found === null ? NULL : truth(!found)]; }
  #binary(node) {
    const { operator, left, right } = node, { isMysql, isPostgres } = this.#model; if (right.kind === 'quantified') return this.valueOf(right.value)?.kind === 'null' ? [NULL] : undefined;
    if (operator === 'AND' || operator === 'OR' || operator === 'XOR') return this.#joined(operator, this.truthOf(left), this.truthOf(right)); const mine = this.valuesOf(left), others = this.valuesOf(right), isNull = list => list?.length === 1 && list[0].kind === 'null';
    if (operator === '<=>') return this.#same(left, right, mine, others); if (COMPARES[operator]) return isNull(mine) || isNull(others) ? [NULL] : this.#compared(node, mine, others);
    // Beside something of an unknown sort the original does not say that NULL makes it NULL.
    const isKnown = side => !['null', 'name', 'subquery'].includes(side.kind) || side.kind === 'name' && this.#model.resolve(side).is === 'column';
    if (operator === '||') return isPostgres && isNull(mine) !== isNull(others) && this.#model.typeOf(isNull(mine) ? right : left)?.isText ? [NULL] : undefined; if (!NUMBERS.has(operator) && !BITS[operator]?.has(this.#model.dialect)) return undefined;
    if (isNull(mine)) return !isNull(others) && isKnown(right) ? [NULL] : undefined; if (isNull(others)) return (isMysql || !['null', 'subquery'].includes(inner(right).kind)) && isKnown(left) ? [NULL] : undefined;
    // Nothing of a number times 0 is left, whichever it is, and nothing of one less itself.
    const isZero = list => list?.length === 1 && list[0].value === 0n, isWhole = side => { const type = this.#model.typeOf(side); return type?.family === 'integer' && !this.#isTooLong(type) && this.neverNull(inner(side)); };
    if ((operator === '*' || operator === '&') && (isZero(mine) && isWhole(right) || isZero(others) && isWhole(left)) || operator === '-' && !mine && this.#isSame(left, right) && isWhole(left)) return [number(0n)];
    return mine && others ? different(mine.flatMap(one => others.map(other => { const value = one.kind === 'number' && other.kind === 'number' ? this.#counted(operator, one.value, other.value) : undefined; return value === undefined || value >= MOST || value < -MOST ? undefined : number(value); }))) : undefined;
  }
  #counted(operator, a, b) {
    switch (operator) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return this.#model.isMysql || b === 0n ? undefined : a / b; case '%': case 'MOD': return b === 0n ? undefined : a % b; case '|': return a | b; case '&': return a & b; case '^': case '#': return a ^ b; default: return undefined; }
  }
  #joined(operator, a, b) {
    if (a === undefined || b === undefined) return undefined; if (operator === 'XOR') return [a === null || b === null ? NULL : truth(a !== b)]; const ends = operator === 'OR'; if (a === ends || b === ends) return [truth(ends)]; return [a === null || b === null ? NULL : truth(!ends)];
  }
  /** A comparison: of two constants, of everything that two CASE may give, or of an expression with itself. */
  #compared(node, mine, others) {
    const { operator, left, right } = node;
    if (mine && others) return mine.length * others.length > 1 && [...mine, ...others].some(one => one.kind === 'text') ? undefined : different(mine.flatMap(a => others.map(b => { const found = this.#compare(operator, a, b); return found === undefined ? undefined : truth(found); })));
    return this.#isSame(left, right) && this.#isCompared(left) && this.neverNull(inner(left)) ? [truth(HOLDS_FOR_SAME.has(operator))] : undefined;
  }
  #compare(operator, a, b) {
    if (a.kind === 'null' || b.kind === 'null') return null; const compare = COMPARES[operator]; if (a.kind === 'text' && b.kind === 'text') return /^(?:=|<>|!=)$/u.test(operator) ? this.#differ(a.value, b.value, operator) : undefined;
    if (a.kind === b.kind) return a.kind === 'number' || /^(?:=|<>|!=)$/u.test(operator) ? compare(a.value, b.value) : undefined; const { isMysql } = this.#model;
    if (isMysql && a.kind !== 'text' && b.kind !== 'text') return compare(BigInt(a.value), BigInt(b.value)); const isEquality = /^(?:=|<>|!=)$/u.test(operator); if (!isMysql && (a.kind === 'boolean' || b.kind === 'boolean')) return isEquality && /^(?:true|false)$/u.test(`${a.value}`) && /^(?:true|false)$/u.test(`${b.value}`) ? compare(`${a.value}`, `${b.value}`) : undefined;
    const [text, value] = a.kind === 'text' ? [a.value, BigInt(b.value)] : [b.value, BigInt(a.value)]; if (isMysql) { if (!isEquality || value !== 0n && value !== 1n) return undefined; const start = /^\s*[-+]?\d+(?![\d.eE])/u.exec(text) ?? (/^\s*[-+]?[\d.]/u.test(text) ? undefined : ['0']); return start && BigInt(start[0]) !== value ? operator !== '=' : undefined; }
    return /^-?\d{1,18}$/u.test(text) ? a.kind === 'text' ? compare(BigInt(text), value) : compare(value, BigInt(text)) : undefined;
  }
  /** Two texts that are not the same may still be equal to MySQL and SQL Server, which mostly leave out of account the case, accents and blanks at the end. Of two that are the same the original speaks only where they stand in WHERE, HAVING or ON. */
  #differ(a, b, operator) { const isStrict = this.#model.isPostgres, plain = text => text.trimEnd().toLowerCase(); return a !== b && (isStrict || !/[^\0-\x7f]/u.test(a + b) && plain(a) !== plain(b)) ? operator !== '=' : undefined; }
  #same(left, right, mine, others) {
    if (mine?.length === 1 && others?.length === 1) { const [a] = mine, [b] = others; if (a.kind === 'null' || b.kind === 'null') return [truth(a.kind === b.kind)]; const found = this.#compare('=', a, b); return found === undefined ? undefined : [truth(found)]; }
    const isNull = list => list?.length === 1 && list[0].kind === 'null'; if (isNull(mine) && this.neverNull(inner(right)) || isNull(others) && this.neverNull(inner(left))) return [truth(false)]; return this.#isSame(left, right) && this.#isCompared(left) ? [truth(true)] : undefined;
  }
  #is(node) {
    const { left, not, test, right } = node, all = this.valuesOf(left), value = this.valueOf(left);
    if (test === 'DISTINCT') { if (this.#model.isMysql) return undefined; const found = this.#same(left, right, this.valuesOf(left), this.valuesOf(right)); return found && [truth(found[0].value === not)]; }
    if (test === 'NULL' && !node.short) return all ? different(all.map(one => truth((one.kind === 'null') !== not))) : (left.kind === 'tuple' && this.#model.isPostgres ? left.items.every(item => this.neverNull(item)) : this.neverNull(inner(left))) ? [truth(not)] : undefined;
    if ((test === 'TRUE' || test === 'FALSE' || test === 'UNKNOWN') && this.#model.dialect !== 'sqlserver') { const found = value && this.#truth(value); return found === undefined ? undefined : [truth((found === { TRUE: true, FALSE: false, UNKNOWN: null }[test]) !== not)]; } return undefined;
  }
  #case(node) {
    if (node.subject) return undefined; const found = [];
    for (const { when, then } of node.branches) { const reached = this.truthOf(when); if (reached === false || reached === null) continue; found.push(...this.valuesOf(then) ?? [undefined]); if (reached) return different(found); } return node.otherwise && different([...found, ...this.valuesOf(node.otherwise) ?? [undefined]]);
  }
  /** A column of a subquery or of a WITH query that writes constants there, or a name of the select list. */
  #ofColumn(node) {
    const { is, column, relation, item } = this.#model.resolve(node); if (is === 'alias') return this.#isBusy(item) || !this.#model.ancestor(node, 'order-by') ? undefined : this.#within(item, () => this.valuesOf(item.expression)); if (is !== 'column' || !column.expression || !relation || isFilled(relation.node, node) || isMarked(this.#model, relation.node)) return undefined; const { source } = relation, holder = source === 'derived' ? relation.node : source === 'cte' ? relation.cte : undefined;
    return holder?.query && !holder.columns && !this.#isBusy(holder) ? this.#within(holder, () => different(this.#written(holder.query, relation.columns.indexOf(column)))) : undefined;
  }
  /** What the branches of a query write into a column, by its number. */
  #written(query, at) {
    switch (query?.kind) { case 'query': return this.#written(query.body, at); case 'group': return this.#written(query.query, at); case 'union': return [...this.#written(query.left, at), ...this.#written(query.right, at)]; case 'select': return !isRolledUp(query.group) && this.valuesOf(this.#model.columnsOf(query).columns[at]?.expression) || [undefined]; default: return [undefined]; }
  }

  /** Whether two expressions are the same: the same columns, joined in the same way. NEW.a and OLD.a are not, though both are columns of one table. */
  #isSame(a, b) { const key = this.#keyOf(a); return key !== undefined && key === this.#keyOf(b); }
  #keyOf(node) {
    switch (node.kind) {
      case 'paren': return this.#keyOf(node.value); case 'number': return node.token.value; case 'string': return JSON.stringify([node.token.prefix, node.token.quote, node.token.value]);
      case 'name': { const { is, column, relation, item } = this.#model.resolve(node); return is === 'column' && relation?.node ? JSON.stringify([relation.node.start, node.parts.length > 1 ? this.#model.key(node.parts.at(-2)) : relation.key, column.key]) : is === 'alias' ? `${item.start}` : undefined; }
      case 'unary': { const value = node.operator === '-' && this.#keyOf(node.value); return value ? `(- ${value})` : undefined; }
      case 'binary': { const { operator } = node; if (!NUMBERS.has(operator) && !BITS[operator] || !this.#model.typeOf(node)?.isNumeric) return undefined; const sides = [this.#keyOf(node.left), this.#keyOf(node.right)]; if (sides.includes(undefined)) return undefined; if (operator === '+') { if (sides.includes('0')) return sides.find(side => side !== '0') ?? '0'; sides.sort(); } if (operator === '-' && sides[1] === '0' || operator === '*' && sides[1] === '1') return sides[0]; if (operator === '*') return undefined; return `(${sides.join(` ${operator} `)})`; } default: return undefined;
    }
  }
  /** Whether a name stands without its table where a query around has a column of that name, too. */
  #isShared(name) { const model = this.#model, key = model.key(name.parts[0]); return name.parts.length === 1 && model.levels(name).filter(({ relations }) => relations.some(relation => relation.column(key))).length > 1; }
  /** Whether a column says NOT NULL itself: that of a primary key without these words the original takes for less. */
  #saysNotNull(name) { return this.#strictly(() => this.neverNull(name)); }
  #strictly(find) { const before = this.#isWritten; this.#isWritten = true; try { return find(); } finally { this.#isWritten = before; } }
  /** A comparison of the same constant or the same full column on both sides, as every dialect gets it told in a condition: true, false or undefined. */
  sameSides(node) {
    const { operator, left, right } = node, model = this.#model; if (!COMPARES[operator] || operator === '!<' || operator === '!>') return undefined; let isSame;
    if (left.kind === 'name' && right.kind === 'name') { const { relation } = model.resolve(left); isSame = relation?.source !== 'cte' && this.#isSame(left, right) && this.#saysNotNull(left) && ![left, right].some(side => this.#isShared(side)); }
    else isSame = left.kind === right.kind && (['number', 'string', 'boolean'].includes(left.kind) || left.kind === 'literal' && !model.isPostgres) && !left.isJoined && !right.isJoined && model.textOf(left) === model.textOf(right); return isSame ? HOLDS_FOR_SAME.has(operator) : undefined;
  }
}
const inner = node => node.kind === 'paren' ? inner(node.value) : node;

const known = new WeakMap();
/** The values of a text, found once for all inspections that ask. */
function valuesOf(model) { let found = known.get(model); if (!found) known.set(model, found = new Values(model)); return found; }

module.exports = { inner, valuesOf };
