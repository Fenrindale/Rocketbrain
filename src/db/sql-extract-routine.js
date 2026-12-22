'use strict';

// Extract Routine (Ctrl+Alt+M) as DataGrip 2026.3 does it in MySQL and MariaDB files: an expression of a statement becomes a function
// that is written before the statement, and the expression becomes a call of it (docs/desktop-04670-extract-routine.md).

const { sourceTokens } = require('./sql-analysis');
const { mysqlName } = require('./mysql-ddl');

const NOT_EXPRESSION = 'Selected fragment must be a valid expression';
const NOT_PRIMITIVE = 'Only expressions of primitive types are supported';
const DEFAULT_NAME = 'my_function';
/** A refusal that DataGrip showed in a red balloon at the selection. */
class ExtractHint extends Error {}

// Types are written as DataGrip wrote them in the signature. NONE: the expression has a type that is not one of those (a CASE, a
// subquery, AND); `undefined`: nothing is known of it (a column that is not found, a function that is not in the list).
const NONE = Symbol('not a primitive type');
// Types of numbers. DataGrip was seen with int and decimal; the others of a catalog's columns count the same (own decision).
const NUMBERS = /^(?:tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real)(?:\(|\s|$)/u;

// What DataGrip 2026.3 gave as the return type of each function, seen with an int column n and a varchar column s. FIRST: the type
// of the first argument. MERGED: decimal when the first argument is a number, else its type (coalesce(n, 1) and coalesce(s, 'x')).
// NONE: DataGrip refused it as not primitive. A function that is not here is refused the same way.
const FIRST = Symbol('type of the first argument'), MERGED = Symbol('decimal for a number');
const kinds = (type, names) => names.split(' ').map(name => [name, type]);
const FUNCTIONS = new Map([
  ...kinds('int', 'ascii bit_and bit_length char_length connection_id count crc32 datediff day dayofmonth dayofweek dayofyear field ' +
    'find_in_set found_rows hour inet_aton instr json_length json_valid last_insert_id length locate minute mod month octet_length ord ' +
    'position quarter round row_count second sign timestampdiff to_days unix_timestamp uuid_short week weekday year'),
  ...kinds('decimal', 'abs avg ceil ceiling exp floor ln log log10 pi pow power rand sqrt std stddev truncate variance'),
  ...kinds('varchar', 'bin char concat concat_ws conv database date_format dayname elt format from_unixtime group_concat hex inet_ntoa ' +
    'lcase left lower lpad ltrim md5 monthname now oct repeat replace reverse right rpad rtrim sha1 sha2 space substring trim ucase ' +
    'unhex upper user utc_timestamp uuid version'),
  ...kinds('date', 'adddate curdate current_date date date_add date_sub last_day str_to_date'),
  ...kinds('time', 'current_time curtime localtime time'),
  ...kinds('json', 'json_array json_object json_unquote'),
  ['current_timestamp', 'timestamp'], ['timestamp', 'datetime'],
  ...kinds(FIRST, 'max min sum'), ...kinds(MERGED, 'coalesce greatest if ifnull least nullif'), ...kinds(NONE, 'json_extract sysdate')
]);

// Words that do not begin an expression, so a column of that name is not read there.
const CLAUSES = new Set(('ALL AND AS ASC BETWEEN BY CROSS DESC DISTINCT DIV ELSE END ESCAPE EXCEPT FOR FROM FULL GROUP HAVING IN INNER ' +
  'INTERSECT INTO IS JOIN LEFT LIKE LIMIT MOD NATURAL OFFSET ON OR ORDER OUTER REGEXP RIGHT RLIKE SELECT SEPARATOR SET SOUNDS ' +
  'STRAIGHT_JOIN THEN UNION USING VALUES WHEN WHERE WINDOW WITH XOR').split(' '));
const NAMED_TYPES = new Set(['DATE', 'TIME', 'TIMESTAMP']);
const SELECT_WORDS = new Set(['ALL', 'DISTINCT', 'DISTINCTROW', 'HIGH_PRIORITY', 'STRAIGHT_JOIN', 'SQL_SMALL_RESULT', 'SQL_BIG_RESULT',
  'SQL_BUFFER_RESULT', 'SQL_NO_CACHE', 'SQL_CALC_FOUND_ROWS']);
const COMPOUNDS = new Set(['FUNCTION', 'PROCEDURE', 'TRIGGER', 'EVENT']);

const word = token => token?.kind === 'word' ? token.value.toUpperCase() : '';
const is = (token, value) => token?.kind === 'symbol' && token.value === value;
const named = token => token?.kind === 'identifier' || token?.kind === 'word' && !CLAUSES.has(word(token));
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const numeric = type => typeof type === 'string' && NUMBERS.test(type);

/** The token after the parenthesis that `open` opens, or the end. */
function closing(tokens, open, limit) {
  let depth = 0;
  for (let index = open; index < limit; index++) {
    if (is(tokens[index], '(')) depth++;
    else if (is(tokens[index], ')') && --depth === 0) return index;
  }
  return limit;
}

/** The statement around a place: its tokens from `from` to `to` (without the semicolon), and whether it is a stored program. */
function statementAround(tokens, start, end) {
  let from = 0, depth = 0, body = 0, cases = 0, stored = false;
  for (let index = 0; index <= tokens.length; index++) {
    const token = tokens[index], value = word(token);
    if (index === from) { stored = false; body = 0; cases = 0; }
    if (token && index > from && index < from + 6 && word(tokens[from]) === 'CREATE' && COMPOUNDS.has(value)) stored = true;
    if (is(token, '(')) depth++;
    else if (is(token, ')')) depth = Math.max(0, depth - 1);
    else if (stored && value === 'BEGIN') body++;
    else if (stored && body && value === 'CASE' && word(tokens[index - 1]) !== 'END') cases++;
    else if (stored && body && value === 'END' && !['IF', 'LOOP', 'WHILE', 'REPEAT'].includes(word(tokens[index + 1]))) {
      if (word(tokens[index + 1]) === 'CASE' || cases) cases = Math.max(0, cases - 1); else body--;
    }
    if (!token || is(token, ';') && !depth && !body) {
      const first = tokens[from], last = tokens[index - 1];
      if (first && index > from && first.start <= start && end <= last.end) return { from, to: index, stored };
      if (first && first.start > end) return undefined;
      from = index + 1;
    }
  }
  return undefined;
}

/**
 * The expressions of one statement as a tree: each with its place, its parts and what its columns are. Query blocks keep the tables
 * and the derived tables of their FROM, so that a column is found in its own block or in a block around it.
 */
function readStatement(tokens, from, to) {
  const nodes = [];
  let scope = null;
  const node = (kind, first, last, more = {}) => {
    const made = { kind, from: first, to: last, start: tokens[first].start, end: tokens[last - 1].end, parts: [], scope, ...more };
    nodes.push(made);
    return made;
  };

  /** A query block between two tokens; answers its select items with their names. */
  function block(first, limit) {
    const outer = scope, own = { sources: [], items: [], outer };
    scope = own;
    let clause = '', index = first;
    const expression = at => { const made = parse(at, limit); return made ? made.to : at + 1; };
    const table = at => {
      if (!named(tokens[at]) || at >= limit) return at;
      let schema, name = tokens[at].value;
      at++;
      if (is(tokens[at], '.') && named(tokens[at + 1])) { schema = name; name = tokens[at + 1].value; at += 2; }
      if (word(tokens[at]) === 'AS') at++;
      const alias = named(tokens[at]) && !['SET', 'WHERE', 'ON', 'USING', 'VALUES', 'VALUE'].includes(word(tokens[at])) ? tokens[at].value : undefined;
      if (alias !== undefined) at++;
      own.sources.push({ alias: alias ?? name, schema, table: name });
      return at;
    };
    const list = at => {
      for (;;) {
        at = expression(at);
        while (word(tokens[at]) === 'ASC' || word(tokens[at]) === 'DESC') at++;
        if (!is(tokens[at], ',') || at >= limit) return at;
        at++;
      }
    };
    while (index < limit) {
      const token = tokens[index], value = word(token);
      if (is(token, '(')) {
        const close = closing(tokens, index, limit), query = ['SELECT', 'WITH'].includes(word(tokens[index + 1]));
        if (query) {
          const items = block(index + 1, close);
          index = close + 1;
          if (clause === 'from') {
            if (word(tokens[index]) === 'AS') index++;
            const alias = named(tokens[index]) ? tokens[index].value : undefined;
            if (alias !== undefined) index++;
            own.sources.push({ alias, items });
          }
        } else if (clause === 'values') {
          let at = index + 1;
          while (at < close) { at = expression(at); if (is(tokens[at], ',')) at++; else break; }
          index = close + 1;
        } else if (clause === 'from') { block(index + 1, close); scope = own; index = close + 1; } else index = close + 1;
        continue;
      }
      if (value === 'SELECT') {
        clause = 'select';
        index++;
        while (SELECT_WORDS.has(word(tokens[index]))) index++;
        for (;;) {
          if (is(tokens[index], '*')) index++;
          else if (named(tokens[index]) && is(tokens[index + 1], '.') && is(tokens[index + 2], '*')) index += 3;
          else {
            const made = parse(index, limit);
            if (!made) break;
            index = made.to;
            let name = made.kind === 'column' ? made.column.name : undefined;
            if (word(tokens[index]) === 'AS') index++;
            if (named(tokens[index]) || tokens[index]?.kind === 'string') { name = tokens[index].value; index++; }
            own.items.push({ name, node: made });
          }
          if (!is(tokens[index], ',')) break;
          index++;
        }
        continue;
      }
      // A table of FROM, JOIN, UPDATE or INTO, and each one after a comma of FROM.
      if (['FROM', 'JOIN', 'UPDATE', 'INTO'].includes(value) || is(token, ',') && clause === 'from') {
        clause = 'from';
        index = table(index + 1);
        continue;
      }
      if (['ON', 'WHERE', 'HAVING'].includes(value)) { clause = value.toLowerCase(); index = expression(index + 1); continue; }
      if (value === 'BY' && ['GROUP', 'ORDER', 'PARTITION'].includes(word(tokens[index - 1]))) { clause = 'list'; index = list(index + 1); continue; }
      if (value === 'SET') {
        clause = 'set';
        index++;
        for (;;) {
          while (index < limit && !is(tokens[index], '=') && !is(tokens[index], ',')) index++;
          if (!is(tokens[index], '=')) break;
          index = expression(index + 1);
          if (!is(tokens[index], ',')) break;
          index++;
        }
        continue;
      }
      if (value === 'VALUES' || value === 'VALUE') { clause = 'values'; index++; continue; }
      if (['LIMIT', 'UNION', 'EXCEPT', 'INTERSECT'].includes(value)) clause = '';
      index++;
    }
    scope = outer;
    return own.items;
  }

  // Binding powers of MySQL's operators, loosest first.
  const INFIX = new Map([['OR', 1], ['||', 1], ['XOR', 2], ['AND', 3], ['&&', 3], ['=', 6], ['<=>', 6], ['>=', 6], ['>', 6], ['<=', 6],
    ['<', 6], ['<>', 6], ['!=', 6], ['IS', 6], ['LIKE', 6], ['REGEXP', 6], ['RLIKE', 6], ['IN', 6], ['BETWEEN', 6], ['SOUNDS', 6],
    ['NOT', 6], ['|', 7], ['&', 8], ['<<', 9], ['>>', 9], ['+', 10], ['-', 10], ['*', 11], ['/', 11], ['%', 11], ['DIV', 11], ['MOD', 11],
    ['^', 12], ['COLLATE', 15]]);
  const operator = token => token?.kind === 'symbol' ? token.value : word(token);

  /** The expression that begins at a token, or nothing when none does. Operators that bind no more than `power` end it. */
  function parse(first, limit, power = 0) {
    let left = prefix(first, limit);
    if (!left) return undefined;
    for (;;) {
      const at = left.to, op = operator(tokens[at]), strength = at < limit ? INFIX.get(op) : undefined;
      if (strength === undefined || strength <= power) return left;
      let next = at + 1, kind, negated = false, right;
      if (op === 'NOT') {
        const after = word(tokens[at + 1]);
        if (!['LIKE', 'IN', 'BETWEEN', 'REGEXP', 'RLIKE'].includes(after)) return left;
        negated = true;
        next = at + 2;
        return infix(left, after, next, limit, negated);
      }
      if (op === 'COLLATE') {
        if (!named(tokens[next]) && tokens[next]?.kind !== 'string') return left;
        left = Object.assign(node('collate', left.from, next + 1), { parts: [left] });
        continue;
      }
      if (['IS', 'LIKE', 'REGEXP', 'RLIKE', 'IN', 'BETWEEN', 'SOUNDS'].includes(op)) {
        const made = infix(left, op, next, limit, negated);
        if (!made) return left;
        left = made;
        continue;
      }
      right = parse(next, limit, strength);
      if (!right) return left;
      kind = op === 'DIV' || op === 'MOD' ? 'div' : ['OR', '||', 'XOR', 'AND', '&&'].includes(op) ? 'logic' : strength === 6 ? 'compare'
        : ['+', '-', '*', '/', '%'].includes(op) ? 'arithmetic' : 'bits';
      left = Object.assign(node(kind, left.from, right.to), { parts: [left, right] });
    }
  }

  function infix(left, op, next, limit, negated) {
    let made;
    if (op === 'IS') {
      let at = next;
      if (word(tokens[at]) === 'NOT') at++;
      if (!['NULL', 'TRUE', 'FALSE', 'UNKNOWN'].includes(word(tokens[at]))) return undefined;
      made = node('compare', left.from, at + 1);
    } else if (op === 'BETWEEN') {
      const low = parse(next, limit, 6);
      if (!low || word(tokens[low.to]) !== 'AND') return undefined;
      const high = parse(low.to + 1, limit, 6);
      if (!high) return undefined;
      made = Object.assign(node('compare', left.from, high.to), { parts: [left, low, high] });
    } else if (op === 'IN') {
      if (!is(tokens[next], '(')) return undefined;
      const close = closing(tokens, next, limit), parts = [left];
      if (['SELECT', 'WITH'].includes(word(tokens[next + 1]))) block(next + 1, close);
      else for (let at = next + 1; at < close;) { const part = parse(at, close); if (!part) return undefined; parts.push(part); at = is(tokens[part.to], ',') ? part.to + 1 : close; }
      made = Object.assign(node('compare', left.from, close + 1), { parts });
    } else {
      let at = next;
      if (op === 'SOUNDS') { if (word(tokens[at]) !== 'LIKE') return undefined; at++; }
      const right = parse(at, limit, 6);
      if (!right) return undefined;
      let end = right.to;
      const parts = [left, right];
      if (op === 'LIKE' && word(tokens[end]) === 'ESCAPE') { const escape = parse(end + 1, limit, 6); if (escape) { parts.push(escape); end = escape.to; } }
      made = Object.assign(node(op === 'REGEXP' || op === 'RLIKE' ? 'regexp' : 'compare', left.from, end), { parts });
    }
    if (negated) made.negated = true;
    return made;
  }

  /** The arguments of a call between its parentheses; words such as DISTINCT, FROM or SEPARATOR stand between them. */
  function argumentsOf(open, close) {
    const parts = [];
    for (let at = open + 1; at < close;) {
      const value = word(tokens[at]);
      if (['DISTINCT', 'ALL', 'LEADING', 'TRAILING', 'BOTH', 'FROM', 'FOR', 'IN', 'USING', 'SEPARATOR', 'ORDER', 'BY', 'ASC', 'DESC'].includes(value) ||
          is(tokens[at], ',') || is(tokens[at], '*')) { at++; continue; }
      const part = parse(at, close);
      if (!part) { at++; continue; }
      parts.push(part);
      at = part.to;
    }
    return parts;
  }

  function prefix(first, limit) {
    const token = tokens[first], value = word(token);
    if (!token || first >= limit) return undefined;
    const next = tokens[first + 1];
    if (token.kind === 'number') {
      // 0x0F and 0b1 come as a number and a word that touch.
      if (token.value === '0' && next?.kind === 'word' && next.start === token.end && /^(?:x[0-9a-f]+|b[01]+)$/iu.test(next.value)) {
        return node('literal', first, first + 2, { type: 'int' });
      }
      return node('literal', first, first + 1, { type: /^\d+$/u.test(token.value) ? 'int' : 'decimal' });
    }
    if (token.kind === 'string') {
      let last = first + 1;
      while (tokens[last]?.kind === 'string' && last < limit) last++;
      return node('literal', first, last, { type: 'varchar' });
    }
    if (token.kind === 'parameter') return node('value', first, first + 1);
    if (token.kind === 'word' && next?.kind === 'string' && next.start === token.end && /^(?:x|b|n|_\w+)$/iu.test(token.value)) {
      return node('literal', first, first + 2, { type: 'varchar' });
    }
    if (NAMED_TYPES.has(value) && next?.kind === 'string') return node('typed', first, first + 2);
    if (value === 'TRUE' || value === 'FALSE') return node('literal', first, first + 1, { type: 'tinyint' });
    if (value === 'NULL') return node('literal', first, first + 1, { type: '' });
    if (is(token, '(')) {
      const close = closing(tokens, first, limit);
      if (close >= limit) return undefined;
      if (['SELECT', 'WITH'].includes(word(next))) { block(first + 1, close); return node('subquery', first, close + 1); }
      const inner = parse(first + 1, close);
      if (!inner) return undefined;
      if (inner.to === close) return Object.assign(node('paren', first, close + 1), { parts: [inner] });
      if (!is(tokens[inner.to], ',')) return undefined;
      const parts = [inner];
      for (let at = inner.to + 1; at < close;) { const part = parse(at, close); if (!part) return undefined; parts.push(part); at = is(tokens[part.to], ',') ? part.to + 1 : close; }
      return Object.assign(node('row', first, close + 1), { parts });
    }
    if (is(token, '-') || is(token, '+') || is(token, '~')) {
      const operand = parse(first + 1, limit, 13);
      return operand && Object.assign(node(is(token, '~') ? 'other' : 'sign', first, operand.to), { parts: [operand] });
    }
    if (is(token, '!') || value === 'NOT') {
      const operand = parse(first + 1, limit, is(token, '!') ? 14 : 4);
      return operand && Object.assign(node('compare', first, operand.to), { parts: [operand] });
    }
    if (value === 'BINARY' && !is(next, '(')) {
      const operand = parse(first + 1, limit, 15);
      return operand && Object.assign(node('other', first, operand.to), { parts: [operand] });
    }
    if (value === 'CASE') {
      const parts = [];
      let at = first + 1;
      while (at < limit && word(tokens[at]) !== 'END') {
        if (['WHEN', 'THEN', 'ELSE'].includes(word(tokens[at]))) { at++; continue; }
        const part = parse(at, limit);
        if (!part) return undefined;
        parts.push(part);
        at = part.to;
      }
      return at < limit ? Object.assign(node('other', first, at + 1), { parts }) : undefined;
    }
    if (value === 'EXISTS' && is(next, '(')) {
      const close = closing(tokens, first + 1, limit);
      if (close >= limit) return undefined;
      block(first + 2, close);
      return node('compare', first, close + 1);
    }
    if (value === 'INTERVAL') {
      const amount = parse(first + 1, limit, 15);
      return amount && named(tokens[amount.to]) ? Object.assign(node('value', first, amount.to + 1), { parts: [amount] }) : undefined;
    }
    if ((value === 'CAST' || value === 'CONVERT') && is(next, '(')) {
      const close = closing(tokens, first + 1, limit);
      if (close >= limit) return undefined;
      const inner = parse(first + 2, close);
      if (!inner) return undefined;
      const glue = tokens[inner.to], target = tokens.slice(inner.to + 1, close);
      let type;
      if (word(glue) === 'USING') type = 'varchar';
      else if (value === 'CAST' ? word(glue) === 'AS' : is(glue, ',')) {
        const text = target.map(item => item.value).join('').toLowerCase();
        type = /^(?:signed|unsigned)/u.test(text) ? NONE : value === 'CONVERT' && /^n?char/u.test(text) ? 'varchar' : text;
      } else return undefined;
      return Object.assign(node('cast', first, close + 1, { type }), { parts: [inner] });
    }
    // LEFT, RIGHT, MOD and IF are functions too when a parenthesis follows them.
    if ((named(token) || token.kind === 'word' && !['SELECT', 'WITH', 'VALUES', 'IN', 'AND', 'OR', 'XOR', 'NOT'].includes(value)) && is(next, '(')) {
      const close = closing(tokens, first + 1, limit);
      if (close >= limit) return undefined;
      const call = Object.assign(node('call', first, close + 1, { name: token.value.toLowerCase() }), { parts: argumentsOf(first + 1, close) });
      if (word(tokens[close + 1]) === 'OVER') {
        const end = is(tokens[close + 2], '(') ? closing(tokens, close + 2, limit) + 1 : close + 3;
        return Object.assign(node('other', first, Math.min(end, limit)), { parts: [call] });
      }
      return call;
    }
    if (value === 'CURRENT_TIMESTAMP' || value === 'CURRENT_DATE' || value === 'CURRENT_TIME' || value === 'LOCALTIME' || value === 'LOCALTIMESTAMP') {
      return node('call', first, first + 1, { name: value.toLowerCase() });
    }
    if (named(token)) {
      const names = [token];
      let last = first + 1;
      while (is(tokens[last], '.') && named(tokens[last + 1]) && last + 1 < limit) { names.push(tokens[last + 1]); last += 2; }
      if (is(tokens[last], '.')) return undefined;
      const column = { name: names.at(-1).value, qualifier: names.length > 1 ? names.at(-2).value : undefined };
      return node('column', first, last, { column });
    }
    return undefined;
  }

  block(from, to);
  return nodes;
}

/** The scope of a column and its type, from the derived tables and tables around it; `columnType` reads tables of the catalog. */
function resolver(columnType) {
  const types = new Map();
  function find(column, scope) {
    for (let own = scope; own; own = own.outer) {
      for (const source of own.sources) {
        if (column.qualifier !== undefined && (source.alias === undefined || !same(column.qualifier, source.alias))) continue;
        if (source.items) {
          const item = source.items.find(candidate => candidate.name !== undefined && same(candidate.name, column.name));
          if (item) return { scope: own, type: () => typeOf(item.node) };
        } else if (source.table !== undefined) {
          const type = columnType?.({ schema: source.schema, table: source.table, column: column.name });
          if (typeof type === 'string') return { scope: own, type: () => type };
        }
      }
    }
    return undefined;
  }
  function typeOf(node) {
    if (types.has(node)) return types.get(node);
    types.set(node, undefined);
    const type = compute(node);
    types.set(node, type);
    return type;
  }
  function compute(node) {
    const [first, second] = node.parts;
    switch (node.kind) {
      case 'literal': case 'cast': return node.type;
      case 'column': return find(node.column, node.scope)?.type();
      case 'paren': case 'sign': return typeOf(first);
      case 'compare': return 'tinyint';
      case 'bits': return 'int';
      case 'arithmetic': {
        const left = typeOf(first), right = typeOf(second);
        return numeric(left) ? left : numeric(right) ? right : 'int';
      }
      case 'call': {
        const known = FUNCTIONS.get(node.name);
        if (known === FIRST) return first ? typeOf(first) : undefined;
        if (known === MERGED) { const type = first && typeOf(first); return numeric(type) ? 'decimal' : type; }
        return known;
      }
      case 'div': case 'logic': case 'subquery': case 'row': case 'other': case 'collate': return NONE;
      default: return undefined;
    }
  }
  return { find, typeOf };
}

const within = (inner, outer) => inner.start >= outer.start && inner.end <= outer.end;
const insideOf = (scope, outer) => { for (let own = scope; own; own = own.outer) if (own === outer) return true; return false; };

/** The function made of one expression: its type and the columns that become parameters, in the order they first appear. */
function planOf(text, node, nodes, statementStart, columnType) {
  if (node.kind === 'regexp' || node.kind === 'typed') throw new ExtractHint(NOT_EXPRESSION);
  const { find, typeOf } = resolver(columnType), type = typeOf(node);
  if (typeof type !== 'string') throw new ExtractHint(NOT_PRIMITIVE);
  const parameters = [], byKey = new Map();
  for (const column of nodes.filter(item => item.kind === 'column' && within(item, node)).sort((a, b) => a.start - b.start)) {
    const found = find(column.column, column.scope);
    // A column of a table inside the expression stays there; one of the statement around it is passed in.
    if (!found || !insideOf(node.scope, found.scope)) continue;
    const written = text.slice(column.start, column.end), key = written.replace(/\s+/gu, '').toLowerCase();
    let parameter = byKey.get(key);
    if (!parameter) {
      const own = found.type();
      parameter = { name: column.column.name, type: typeof own === 'string' ? own : '', argument: written, places: [] };
      byKey.set(key, parameter);
      parameters.push(parameter);
    }
    parameter.places.push({ start: column.start - node.start, end: column.end - node.start });
  }
  return { start: node.start, end: node.end, insertAt: statementStart, expression: text.slice(node.start, node.end), type, parameters, name: DEFAULT_NAME };
}

/**
 * What Extract Routine works on at a selection: `plan` for the selected expression or the only one at the caret, `choices` for the
 * expressions around the caret (the smallest first), as the Expressions popup of DataGrip lists them.
 */
function prepareExtractRoutine(text, selection, { dialect = 'mysql', columnType } = {}) {
  let { start, end } = selection;
  while (start < end && /\s/u.test(text[start])) start++;
  while (end > start && /\s/u.test(text[end - 1])) end--;
  const tokens = sourceTokens(text, { dialect }), statement = statementAround(tokens, start, end);
  if (!statement || statement.stored) throw new ExtractHint(NOT_EXPRESSION);
  const nodes = readStatement(tokens, statement.from, statement.to), statementStart = tokens[statement.from].start;
  const usable = nodes.filter(item => item.kind !== 'regexp' && item.kind !== 'typed');
  if (start < end) {
    const node = nodes.find(item => item.start === start && item.end === end);
    if (!node) throw new ExtractHint(NOT_EXPRESSION);
    return { plan: planOf(text, node, nodes, statementStart, columnType) };
  }
  const around = [...new Map(usable.filter(item => item.start <= start && start <= item.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start) || b.start - a.start).map(item => [`${item.start}:${item.end}`, item])).values()];
  if (!around.length) throw new ExtractHint(NOT_EXPRESSION);
  const plans = around.map(item => () => planOf(text, item, nodes, statementStart, columnType));
  if (around.length === 1) return { plan: plans[0]() };
  return { choices: around.map((item, index) => ({ start: item.start, end: item.end, label: text.slice(item.start, item.end).replace(/\s+/gu, ' '), plan: plans[index] })) };
}

/** The name as it is written in the statement: with backquotes where MySQL needs them, as DataGrip wrote `select` and `my fn`. */
const routineName = (name, dialect) => mysqlName(name, dialect === 'mariadb' ? 'mariadb' : 'mysql');

/** The first line of the function, as the Signature Preview shows it. */
function routineSignature(plan, { name = plan.name, parameters = plan.parameters, dialect } = {}) {
  const list = parameters.map(item => `${routineName(item.name, dialect)} ${item.type}`.trimEnd()).join(', ');
  return `create function ${routineName(name, dialect)}(${list}) returns ${plan.type}`;
}

/**
 * The two changes of the text: the function before the statement and the call in place of the expression, with the place of the call
 * afterwards. Ticked or not, every parameter is passed, as in DataGrip 2026.3.
 */
function extractRoutineEdits(plan, { name = plan.name, parameters = plan.parameters, dialect, eol = '\n' } = {}) {
  const places = parameters.flatMap(item => item.places.map(place => ({ ...place, text: routineName(item.name, dialect) }))).sort((a, b) => b.start - a.start);
  let body = plan.expression;
  for (const place of places) body = body.slice(0, place.start) + place.text + body.slice(place.end);
  const routine = `${routineSignature(plan, { name, parameters, dialect })}${eol}begin${eol}    return ${body};${eol}end;${eol}${eol}`;
  const call = `${routineName(name, dialect)}(${parameters.map(item => item.argument).join(', ')})`;
  const callStart = plan.start + routine.length;
  return { edits: [{ start: plan.insertAt, end: plan.insertAt, text: routine }, { start: plan.start, end: plan.end, text: call }],
    call: { start: callStart, end: callStart + call.length } };
}

module.exports = { DEFAULT_NAME, ExtractHint, FIRST, FUNCTIONS, MERGED, NONE, NOT_EXPRESSION, NOT_PRIMITIVE, extractRoutineEdits, prepareExtractRoutine, routineSignature };
