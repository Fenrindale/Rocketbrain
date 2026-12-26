'use strict';

const { LIMITS, NEVER, Node, Reader, words } = require('./reader');

// Expressions and types. The kinds of the nodes:
//   string, number, null, boolean, default { token }      literal { type, token }: DATE '2026-01-01'      interval { value, unit }
//   name { parts: tokens }: a column, a variable or anything else that has a name      star { parts }: *, t.*      variable { token }: @x      parameter { token }: ?, :x
//   system { token }: CURRENT_DATE and others that are called without parentheses      unit { token }: the day in DATEADD(day, …)
//   binary { operator, left, right }: operator in capitals, AND and OR among them      unary { operator, value }      not { value }      paren { value }      tuple { items }
//   is { left, not, test: 'NULL', 'TRUE', … or right }      in { left, not, items or query or right: x IN t of SQLite has a table there }      between { left, not, low, high }      like { operator, not, left, right, escape }
//   case { subject, branches: [when { when, then }], elseToken, otherwise, endToken }      cast { value, type, style: 'CAST', '::', 'CONVERT', … }
//   call { parts, items, star, distinct, order, filter, within, keep, over, opaque, definitions }: opaque where its arguments are not read, definitions: the columns of JSON_TABLE      argument { name, value }: a named one      over { name, partition, order, frame }
//   subquery { query }      exists { query }      quantified { word: 'ANY', 'ALL', 'SOME', value }      array { items or query }      index { value, items }      field { value, name }
//   collate { value, name }      zone { value, zone }      outer { value }: (+) of Oracle      attribute { value, name }: cursor%found      assign { target, operator, value }: @x := 1 in a query
//   type { name, parts, arguments, array, reference }      unknown { hidden: tokens }: a part that is not read

const COMPARE = 5;
const LEVELS = { OR: 1, XOR: 2, AND: 3, '=': 5, '==': 5, '<>': 5, '!=': 5, '^=': 5, '~=': 5, '<': 5, '>': 5, '<=': 5, '>=': 5, '!<': 5, '!>': 5, '<=>': 5, '|': 6, '&': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '||': 9, '*': 10, '/': 10, '%': 10, DIV: 10, MOD: 10, '^': 11, '**': 11, '->': 13, '->>': 13 };
const OTHER_OPERATOR = 8, UNARY = 12;
// Where a dialect binds an operator in another way than the most. In PostgreSQL LIKE, IN and BETWEEN come before the comparisons.
const LEVELS_OF = { sqlite: { '||': 10.5, '->': 10.5, '->>': 10.5, '<': 5.5, '>': 5.5, '<=': 5.5, '>=': 5.5 }, h2: { '||': 8.5 }, sqlserver: { '&': 9, '|': 9, '^': 9 } };
const PATTERNS = words('LIKE ILIKE RLIKE REGEXP GLOB SIMILAR MATCH LIKEC');
const SYSTEM = words('CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER LOCALTIME LOCALTIMESTAMP SESSION_USER');
const SYSTEM_OF = { oracle: words('SYSDATE SYSTIMESTAMP USER UID SESSIONTIMEZONE DBTIMEZONE'), h2: words('SYSDATE SYSTIMESTAMP SYSTIME USER CURRENT_CATALOG CURRENT_SCHEMA CURRENT_ROLE TODAY'), sqlserver: words('SYSTEM_USER USER'), mysql: words('UTC_DATE UTC_TIME UTC_TIMESTAMP'), postgresql: words('USER CURRENT_ROLE CURRENT_CATALOG CURRENT_SCHEMA') };
SYSTEM_OF.mariadb = new Set([...SYSTEM_OF.mysql, 'CURRENT_ROLE']); SYSTEM_OF.cockroach = SYSTEM_OF.postgresql;
const ATTRIBUTES = words('FOUND NOTFOUND ISOPEN ROWCOUNT BULK_ROWCOUNT BULK_EXCEPTIONS');
const CASTS = words('CAST TRY_CAST SAFE_CAST PARSE TRY_PARSE XMLCAST XMLSERIALIZE');
const UNIT_FIRST = words('DATEADD DATEDIFF DATEDIFF_BIG DATEPART DATENAME DATETRUNC DATE_BUCKET TIMESTAMPADD TIMESTAMPDIFF GET_FORMAT IDENTITY'), FORMS = words('NFC NFD NFKC NFKD');
const FIELDS = words('MICROSECOND SECOND MINUTE HOUR DAY WEEK MONTH QUARTER YEAR DAY_HOUR DAY_MINUTE DAY_SECOND DAY_MICROSECOND HOUR_MINUTE HOUR_SECOND HOUR_MICROSECOND MINUTE_SECOND MINUTE_MICROSECOND SECOND_MICROSECOND YEAR_MONTH ' +
  'MICROSECONDS MILLISECOND MILLISECONDS SECONDS MINUTES HOURS DAYS WEEKS MONTHS QUARTERS YEARS DECADE CENTURY MILLENNIUM');
// What may join the arguments of a call beside a comma: SUBSTRING(x FROM 1 FOR 2), TRIM(BOTH ' ' FROM x), POSITION(a IN b), JSON_OBJECT('a' VALUE 1), XMLFOREST(x AS y).
const JOINERS = words('FROM FOR PLACING VALUE USING');
const TIME_TYPES = words('DATE TIME TIMESTAMP DATETIME TIMESTAMPTZ TIMETZ');
// _utf8mb4 'x' of MySQL: the letters a text is written in. With another name it is a column and its alias.
const CHARSETS = /^_(?:ARMSCII8|ASCII|BIG5|BINARY|CP(?:1250|1251|1256|1257|850|852|866|932)|DEC8|EUCJPMS|EUCKR|GB18030|GB2312|GBK|GEOSTD8|GREEK|HEBREW|HP8|KEYBCS2|KOI8[RU]|LATIN[1257]|MACCE|MACROMAN|SJIS|SWE7|TIS620|UCS2|UJIS|UTF(?:8|8MB3|8MB4|16|16LE|32))$/u;

class Expressions extends Reader {
  expression(floor = 0) {
    return this.deeper(() => {
      let left = this.prefix();
      for (let count = 0; ; count++) {
        const token = this.token; if (token === undefined || token.kind === 'end') return left;
        const next = token.kind === 'symbol' ? this.joinedBySign(left, token, floor) : token.kind === 'word' ? this.joinedByWord(left, token, floor) : token.kind === 'parameter' && token.value === '?' && this.postgres && this.kindAt(1) !== undefined && !this.symbol(')', 1) && !this.symbol(',', 1) ? this.binary(left, token, 'OTHER', floor) : undefined;
        if (next === undefined) return left; if (count > LIMITS.chain) this.fail(); left = next;
      }
    });
  }
  binary(left, token, operator, floor) {
    // In MySQL two bars are OR, unless the server is told otherwise.
    const level = operator === '||' && this.mysql ? 1 : LEVELS_OF[this.dialect]?.[operator] ?? (this.postgres && LEVELS[operator] !== undefined && LEVELS[operator] !== COMPARE && !/^(?:[-+*/%^]|\w+)$/u.test(operator) ? OTHER_OPERATOR : LEVELS[operator] ?? (operator === '&&' && this.mysql ? 3 : OTHER_OPERATOR));
    if (level < floor) return undefined; this.take();
    if (level === COMPARE && this.is('ANY', 'ALL', 'SOME') && this.symbol('(', 1)) return this.node('binary', left.start, { operator, token, left, right: this.quantified() });
    const right = this.expression(level + 0.5); return this.node('binary', left.start, { operator: operator === 'OTHER' ? token.value : operator, token, left, right });
  }
  /** The end of a slice, a[1:n], where the sign and the name behind it are one token, as if it were a parameter. What follows a call or a longer name there has no tree of its own. */
  bound(items) {
    if (this.symbol(']', 1)) { this.take(); return; } if (!this.symbol('(', 1) && !this.symbol('.', 1)) { items.push(this.expression()); return; } this.take(); while (!this.symbol(']')) this.pass();
  }
  quantified() {
    const start = this.token.start, word = this.take().upper, open = this.expectSymbol('('), isQuery = this.startsQuery(), items = isQuery ? [this.node('subquery', open.start, { query: this.with() })] : this.list(() => this.expression()).items, value = items.length === 1 ? items[0] : this.node('tuple', open.start, { items });
    this.expectSymbol(')'); if (isQuery || items.length > 1) value.end = this.last.end; return this.node('quantified', start, { word, value });
  }
  joinedBySign(left, token, floor) {
    const { value } = token;
    switch (value) {
      case ',': case ')': case ';': case ']': case '=>': return undefined;
      // In SQL Server a function of a type: geography::Point(…).
      case '::': if (this.server) { if (left.kind !== 'name') this.fail(); const type = this.node('unknown', left.start, { hidden: left.parts }); this.take(); const name = this.anyName(); if (!this.symbol('(')) this.fail(); return this.call([name], type); }
        if (this.mysql || this.sqlite || this.oracle) this.fail(); this.take(); return this.node('cast', left.start, { value: left, type: this.type(), style: '::' });
      case '[': {
        const open = this.take(), items = []; if (!this.symbol(']')) for (;;) { if (this.symbol(':')) { this.take(); if (this.symbol(']')) break; continue; } if (this.kindAt() === 'parameter' && this.token.value[0] === ':' && items.length) { this.bound(items); break; } items.push(this.expression()); if (this.symbol(':') || this.symbol(',')) { this.take(); if (this.symbol(']')) break; } else if (this.kindAt() !== 'parameter') break; }
        this.expectSymbol(']'); return this.node('index', left.start, { value: left, open, items });
      }
      case '.': {
        if (left.kind === 'number') return undefined; this.take(); if (this.symbol('*')) return this.node('star', left.start, { of: left, token: this.take(), parts: [] });
        const name = this.partName(); return this.symbol('(') ? this.call([name], left) : this.node('field', left.start, { value: left, name });
      }
      case '(': if (this.oracle && this.symbol('+', 1) && this.symbol(')', 2)) { this.at += 3; return this.node('outer', left.start, { value: left }); }
        // An element of an element: rows(1)(2). And one of an attribute: SQL%BULK_ROWCOUNT(i).
        if (this.oracle && (left.kind === 'call' || left.kind === 'index' || left.kind === 'attribute')) { const open = this.take(), { items } = this.list(() => this.expression()); this.expectSymbol(')'); return this.node('index', left.start, { value: left, open, items }); } return undefined;
      case '%': if (this.oracle && this.kindAt(1) === 'word' && ATTRIBUTES.has(this.tokens[this.at + 1].upper)) { this.take(); return this.node('attribute', left.start, { value: left, name: this.take() }); } break;
      case ':=': if (this.mysql && left.kind === 'variable') { this.take(); return this.node('assign', left.start, { target: left, operator: value, value: this.expression() }); } return undefined;
      case '^=': if (this.server) return undefined; break;
      case '?': case '#': break;
      default: if (LEVELS[value] === undefined && !(value === '&&' && !this.server) && !(this.postgres && /^[-~!@#%^&|`?+*/<>=]+$/u.test(value))) return undefined;
    }
    return this.binary(left, token, value, floor);
  }
  /** What stands behind IN without a parenthesis: a table in SQLite, a collection in Oracle, a parameter of the program. Elsewhere a name there is the head of something still to be typed. */
  setOfIn(high) {
    const { at } = this, { start } = this.token ?? this.fail(); if (this.sqlite && this.isName()) { const parts = this.path(true); if (!this.symbol('(')) return this.node('table', start, { parts, named: this.last.end }); this.at = at; }
    const right = this.expression(high); return right.kind === 'name' && right.parts[0].kind !== 'parameter' && (this.mysql || this.server || this.dialect === 'postgresql' || this.dialect === 'h2') ? this.unknownNode(at) : right;
  }
  joinedByWord(left, token, floor) {
    const not = token.upper === 'NOT' ? token : undefined, head = not ? this.tokens[this.at + 1] : token; if (head?.kind !== 'word') return undefined;
    const { upper } = head, { start } = left, high = COMPARE + 1;
    if (upper === 'BETWEEN' || upper === 'IN' || PATTERNS.has(upper) && (upper !== 'MATCH' || this.sqlite && !this.symbol('(', not ? 2 : 1))) {
      if (floor > (this.postgres ? COMPARE + 0.5 : COMPARE)) return undefined; this.at += not ? 2 : 1; const isNot = Boolean(not);
      if (upper === 'BETWEEN') { this.accept('SYMMETRIC', 'ASYMMETRIC'); const low = this.expression(high), and = this.expect('AND'); return this.node('between', start, { left, not: isNot, low, and, high: this.expression(high) }); }
      if (upper === 'IN') {
        if (!this.symbol('(')) return this.node('in', start, { left, not: isNot, right: this.setOfIn(high) });
        // ( ( SELECT … ), 2 ) is a list.
        const query = this.startsQuery(1) ? this.attempt(() => this.once('subquery', () => { const open = this.take(), query = this.with(); this.expectSymbol(')'); return this.node('subquery', open.start, { query }); })) : undefined; if (query) return this.node('in', start, { left, not: isNot, query });
        this.take(); const items = this.symbol(')') ? [] : this.list(() => this.expression()).items; this.expectSymbol(')'); return this.node('in', start, { left, not: isNot, items });
      }
      if (upper === 'SIMILAR' && !this.accept('TO')) { this.at -= not ? 2 : 1; return undefined; }
      if (this.is('ANY', 'ALL', 'SOME') && this.symbol('(', 1)) return this.node('like', start, { operator: upper, token: head, not: isNot, left, right: this.quantified() });
      const right = this.expression(high), escape = this.accept('ESCAPE') && this.expression(high); return this.node('like', start, { operator: upper, token: head, not: isNot, left, right, escape });
    }
    if (not) return this.sqlite && upper === 'NULL' && floor <= COMPARE ? (this.at += 2, this.node('is', start, { left, not: true, test: 'NULL', short: true })) : this.oracle && upper === 'MEMBER' ? (this.take(), this.joinedByWord(left, head, floor)) : undefined;
    switch (upper) {
      case 'OR': case 'AND': case 'XOR': case 'DIV': case 'MOD': if ((upper === 'DIV' || upper === 'XOR') && !this.mysql || upper === 'MOD' && !this.mysql && !this.oracle) return undefined; return this.binary(left, token, upper, floor);
      case 'IS': {
        if (floor > COMPARE) return undefined; this.take(); const isNot = Boolean(this.accept('NOT'));
        if (this.accept('DISTINCT')) { this.expect('FROM'); return this.node('is', start, { left, not: isNot, test: 'DISTINCT', right: this.expression(high) }); }
        if (this.is('NULL', 'TRUE', 'FALSE', 'UNKNOWN', 'NAN', 'INFINITE', 'EMPTY', 'DOCUMENT', 'NORMALIZED', 'DANGLING')) return this.node('is', start, { left, not: isNot, test: this.token.upper, testToken: this.take() });
        if (this.kindAt() === 'word' && FORMS.has(this.token.upper) && this.next(1, 'NORMALIZED')) { this.take(); return this.node('is', start, { left, not: isNot, test: 'NORMALIZED', testToken: this.take() }); }
        if (this.accept('JSON')) { this.accept('OBJECT', 'ARRAY', 'SCALAR', 'VALUE', 'STRICT', 'LAX'); if (this.accept('WITH', 'WITHOUT')) { this.accept('UNIQUE'); this.accept('KEYS'); } return this.node('is', start, { left, not: isNot, test: 'JSON' }); }
        if (this.accept('A')) { this.expect('SET'); return this.node('is', start, { left, not: isNot, test: 'SET' }); }
        if (this.accept('OF')) { this.accept('TYPE'); this.skipParens(); return this.node('is', start, { left, not: isNot, test: 'TYPE' }); }
        return this.sqlite || this.mysql ? this.node('is', start, { left, not: isNot, right: this.expression(high) }) : this.fail();
      }
      case 'ISNULL': case 'NOTNULL': if (!this.sqlite && !this.postgres || floor > COMPARE) return undefined; this.take(); return this.node('is', start, { left, not: upper === 'NOTNULL', test: 'NULL', short: true });
      case 'COLLATE': { this.take(); const parts = this.kindAt() === 'string' ? [this.take()] : this.path(); return this.node('collate', start, { value: left, parts }); }
      // info FORMAT JSON of H2: text that is read as JSON.
      case 'FORMAT': if (this.dialect !== 'h2' || !this.next(1, 'JSON')) return undefined; this.take(); return this.node('cast', start, { value: left, type: this.type(), style: 'FORMAT' });
      case 'AT':
        if (this.next(1, 'LOCAL')) { this.at += 2; return this.node('zone', start, { value: left }); }
        if (this.next(1, 'TIME') && this.next(2, 'ZONE')) { this.at += 3; return this.node('zone', start, { value: left, zone: this.expression(UNARY) }); }
        return undefined;
      // (a - b) DAY (3) TO SECOND, (a - b) YEAR TO MONTH of Oracle.
      case 'DAY': case 'YEAR': {
        if (!this.oracle || left.kind !== 'paren') return undefined; const unit = this.token, to = this.symbol('(', 1) ? 4 : 1; if (!this.next(to, 'TO') || !this.next(to + 1, upper === 'DAY' ? 'SECOND' : 'MONTH')) return undefined;
        this.at += to + 2; if (this.symbol('(')) this.skipParens(); return this.node('interval', start, { value: left, unit });
      }
      case 'MEMBER': if (floor > COMPARE || !this.mysql && !this.oracle) return undefined; this.take(); this.accept('OF'); if (this.symbol('(')) { this.take(); const right = this.expression(); this.expectSymbol(')'); return this.node('binary', start, { operator: 'MEMBER OF', token, left, right }); } return this.node('binary', start, { operator: 'MEMBER OF', token, left, right: this.expression(high) });
      case 'SOUNDS': if (floor > COMPARE || !this.next(1, 'LIKE')) return undefined; this.at += 2; return this.node('like', start, { operator: 'SOUNDS LIKE', token, not: false, left, right: this.expression(high) });
      case 'SUBMULTISET': if (floor > COMPARE || !this.oracle) return undefined; this.take(); this.accept('OF'); return this.node('binary', start, { operator: 'SUBMULTISET OF', token, left, right: this.expression(high) });
      case 'OVERLAPS': if (floor > COMPARE) return undefined; this.take(); return this.node('binary', start, { operator: 'OVERLAPS', token, left, right: this.expression(high) });
      case 'MULTISET': if (!this.oracle || !this.next(1, 'UNION', 'EXCEPT', 'INTERSECT')) return undefined; this.at += 2; this.accept('ALL', 'DISTINCT'); return this.node('binary', start, { operator: 'MULTISET', token, left, right: this.expression(high) });
      case 'OPERATOR': if (!this.postgres || !this.symbol('(', 1)) return undefined; this.take(); this.skipParens(); return this.node('binary', start, { operator: 'OPERATOR', token, left, right: this.expression(OTHER_OPERATOR + 1) });
      default: return undefined;
    }
  }

  /** Whether a query begins here, or behind some opening parentheses. */
  startsQuery(offset = 0) { while (this.symbol('(', offset)) offset++; return this.next(offset, 'SELECT', 'WITH') || this.next(offset, 'VALUES') && (this.symbol('(', offset + 1) || this.next(offset + 1, 'ROW')) || this.next(offset, 'TABLE') && this.isName(offset + 1) && (this.mysql || this.postgres); }

  prefix() {
    const { token } = this; if (token === undefined) this.fail(); const { start, kind } = token;
    if (kind === 'word') return this.word(token);
    if (kind === 'name') return this.named();
    if (kind === 'number') { this.take(); return this.node('number', start, { token }); }
    if (kind === 'string') {
      this.take(); let isJoined = false; while (this.kindAt() === 'string' && this.token.quote === "'" && !this.server) { this.take(); isJoined = true; }
      if (!isJoined && this.sqlite && this.symbol('.')) this.fail(); if (this.is('UESCAPE') && this.kindAt(1) === 'string') this.at += 2;
      return this.node('string', start, { token, isJoined });
    }
    if (kind === 'variable') { this.take(); return this.node('variable', start, { token }); }
    if (kind === 'parameter') {
      // :new.name in the triggers of Oracle.
      if (this.symbol('.', 1)) return this.named(); this.take(); return this.node('parameter', start, { token });
    }
    if (kind !== 'symbol') this.fail();
    switch (token.value) {
      case '(': {
        if (this.startsQuery(1)) {
          const found = this.attempt(() => this.once('subquery', () => { this.take(); const query = this.with(); this.expectSymbol(')'); return this.node('subquery', start, { query }); })); if (found) return found;
        }
        this.take(); const { items } = this.list(() => this.expression()); this.expectSymbol(')'); return items.length === 1 ? this.node('paren', start, { value: items[0] }) : this.node('tuple', start, { items });
      }
      case '-': case '+': case '~': case '!': { this.take(); const value = this.expression(UNARY); return this.node('unary', start, { operator: token.value, value }); }
      case '@': case '!!': case '|/': case '||/': case '@-': if (!this.postgres) this.fail(); { this.take(); const value = this.expression(OTHER_OPERATOR + 1); return this.node('unary', start, { operator: token.value, value }); }
      // {d '2026-01-01'}, {fn now()}
      case '{': { this.take(); const word = this.take(); if (word.kind !== 'word') this.fail(); const value = word.upper === 'FN' ? this.expression() : this.node('literal', start, { type: { D: 'DATE', T: 'TIME', TS: 'TIMESTAMP' }[word.upper] ?? this.fail(), token: this.kindAt() === 'string' ? this.take() : this.fail() }); this.expectSymbol('}'); value.start = start; value.end = this.last.end; value.isEscape = true; return value; }
      case '[': if (this.server || this.sqlite) this.fail(); { this.take(); const items = this.symbol(']') ? [] : this.list(() => this.expression()).items; this.expectSymbol(']'); return this.node('array', start, { items }); }
      case '*': this.take(); return this.node('star', start, { parts: [], token });
      default: return this.fail();
    }
  }

  word(token) {
    const { upper, start } = token, isCall = this.symbol('(', 1), isString = this.kindAt(1) === 'string';
    switch (upper) {
      case 'NOT': { this.take(); return this.node('not', start, { token, value: this.expression(4) }); }
      case 'NULL': this.take(); return this.node('null', start, { token });
      // IF @a = BEGIN …: the value is not written yet.
      case 'BEGIN': if (this.server) this.fail(); break;
      case 'TRUE': case 'FALSE': if (this.server || isCall) break; this.take(); return this.node('boolean', start, { token, value: upper === 'TRUE' });
      case 'DEFAULT': if (isCall) break; this.take(); return this.node('default', start, { token });
      case 'EXISTS': if (!isCall || !this.startsQuery(2)) break; { this.take(); const open = this.take(), query = this.with(); this.expectSymbol(')'); return this.node('exists', start, { query: this.node('subquery', open.start, { query }) }); }
      case 'CASE': return this.case();
      case 'INTERVAL': return this.interval(token) ?? this.named();
      case 'BINARY': if (!this.mysql || isCall || this.symbol(',', 1) || this.symbol(')', 1)) break; this.take(); return this.node('unary', start, { operator: 'BINARY', value: this.expression(UNARY) });
      case 'ARRAY':
        if (this.symbol('[', 1)) { this.at += 2; const items = this.symbol(']') ? [] : this.list(() => this.expression()).items; this.expectSymbol(']'); return this.node('array', start, { items }); }
        if (isCall && this.startsQuery(2)) { this.at += 2; const query = this.with(); this.expectSymbol(')'); return this.node('array', start, { query }); }
        break;
      case 'ROW': if (isCall) { this.at += 2; const items = this.symbol(')') ? [] : this.list(() => this.expression()).items; this.expectSymbol(')'); return this.node('tuple', start, { items }); } break;
      case 'PRIOR': case 'CONNECT_BY_ROOT': case 'NEW': if (!this.oracle || isCall && upper !== 'PRIOR' || !this.isName(1) && !isCall || this.symbol('.', 1)) break; this.take(); return this.node('unary', start, { operator: upper, value: this.expression(UNARY) });
      case 'NEXT': case 'PREVIOUS': case 'CURRENT': if (this.next(1, 'VALUE') && this.next(2, 'FOR')) { this.at += 3; const sequence = this.path(); if (this.is('OVER')) this.over(); return this.node('sequence-value', start, { sequence }); } break;
      case 'CURSOR': case 'MULTISET': if (this.oracle && isCall && this.startsQuery(2)) { this.at += 2; const query = this.with(); this.expectSymbol(')'); return this.node('subquery', start, { query, word: upper }); } break;
      default:
    }
    if (isString && this.dialect === 'h2' && ['UUID', 'JSON', 'GEOMETRY'].includes(upper)) { this.take(); return this.node('literal', start, { type: upper, token: this.take() }); }
    if (TIME_TYPES.has(upper) && !this.server && !this.sqlite) {
      if (isString) { this.take(); return this.node('literal', start, { type: upper, token: this.take() }); }
      if (this.next(1, 'WITH', 'WITHOUT') && this.next(2, 'TIME') && this.next(3, 'ZONE') && this.kindAt(4) === 'string') { this.at += 4; return this.node('literal', start, { type: upper, token: this.take() }); }
    }
    if (this.mysql && upper[0] === '_' && CHARSETS.test(upper) && (isString || this.kindAt(1) === 'number' && /^0[xXbB]/u.test(this.tokens[this.at + 1].value))) { this.take(); const value = this.prefix(); value.start = start; if (isString) value.isJoined = true; return value; }
    if (SYSTEM.has(upper) && !(this.mysql && upper === 'SESSION_USER' && !this.symbol('(', 1)) || SYSTEM_OF[this.dialect]?.has(upper)) if (!this.symbol('.', 1)) { this.take(); if (this.symbol('(')) { const { items } = this.call([token]); return this.node('system', start, { token, items }); } return this.node('system', start, { token }); }
    // A type before a text: float8 '1.5'. Behind other words a text is an alias or belongs to something else.
    if (isString && this.postgres && !NEVER.has(upper) && !['ESCAPE', 'IN'].includes(upper) && this.tokens[this.at + 1].quote === "'") { this.take(); return this.node('literal', start, { type: upper, token: this.take() }); }
    if (NEVER.has(upper) && !(isCall && (upper === 'LIKE' || upper === 'VALUES' || upper === 'IS' && this.dialect === 'postgresql')) && !this.isEndName()) this.fail();
    return this.named();
  }

  /** A name, a call, or all columns: a, a.b, a.b(…), a.*. */
  named() {
    // A sign or a number is none: CALL ; has no name yet.
    if (!['word', 'name', 'parameter', 'variable'].includes(this.kindAt()) || this.startsNext()) this.fail(); const { start } = this.token, parts = [this.take()];
    while (this.symbol('.') || this.server && this.symbol('..')) {
      this.take(); if (this.symbol('*')) return this.node('star', start, { parts, token: this.take() });
      parts.push(this.partName());
    }
    if (this.symbol('(') && !(this.symbol('+', 1) && this.symbol(')', 2))) return this.call(parts);
    if (this.oracle && this.symbol('@') && this.isName(1)) { this.take(); this.path(); }
    return this.node('name', start, { parts });
  }

  case() {
    const token = this.take(), branches = [], subject = this.is('WHEN') ? undefined : this.expression();
    while (this.is('WHEN')) { const own = this.take(), when = this.expression(), thenToken = this.expect('THEN'); branches.push(this.node('when', own.start, { token: own, when, thenToken, then: this.expression() })); branches.at(-1).end = this.last.end; }
    if (!branches.length) this.fail(); const elseToken = this.accept('ELSE'), otherwise = elseToken && this.expression();
    const endToken = this.expect('END'); return this.node('case', token.start, { token, subject, branches, elseToken, otherwise, endToken });
  }

  /** INTERVAL 1 DAY, INTERVAL '1' DAY TO SECOND, INTERVAL '1 day'. */
  interval(token) {
    if (this.symbol(',', 1) || this.symbol(')', 1) || this.symbol('.', 1) || this.kindAt(1) === undefined || this.kindAt(1) === 'word' && !this.mysql && !this.sqlite) return undefined;
    return this.attempt(() => {
      this.take(); const value = this.mysql ? this.expression(LEVELS['+']) : this.prefix(); let unit; const field = () => { unit = this.take(); if (this.symbol('(')) this.skipParens(); };
      if (this.kindAt() === 'word' && FIELDS.has(this.token.upper)) { field(); if (this.is('TO') && this.kindAt(1) === 'word' && FIELDS.has(this.tokens[this.at + 1].upper)) { this.take(); field(); } }
      else if (value.kind !== 'string' && value.kind !== 'parameter') this.fail();
      return this.node('interval', token.start, { value, unit });
    });
  }

  /** An argument of a call: name => value, name := value, or a value alone. */
  argument() {
    if (this.postgres && this.is('VARIADIC') && !this.symbol(',', 1) && !this.symbol(')', 1) && !this.symbol('.', 1)) this.take(); const sign = this.tokens[this.at + 1];
    if (sign?.kind === 'symbol' && (sign.value === '=>' || sign.value === ':=' && !this.mysql) && (this.isName() || this.kindAt() === 'variable')) { const name = this.take(); this.take(); return this.node('argument', name.start, { name, value: this.expression() }); }
    return this.expression();
  }
  call(parts, of) {
    const { start } = of ?? parts[0], open = this.expectSymbol('('), from = this.at, upper = parts.length === 1 && parts[0].kind === 'word' && !of ? parts[0].upper : '';
    if (!open.close) this.fail(); const props = { parts, of, open, items: [], commas: [] };
    if (CASTS.has(upper) || upper === 'TREAT' || (upper === 'CONVERT' || upper === 'TRY_CONVERT') && (this.server || this.mysql || this.dialect === 'h2')) { const found = this.attempt(() => this.once('cast', () => this.cast(upper, start))); if (found) return found; this.at = from; }
    if (!this.symbol(')')) {
      const read = this.attempt(() => {
        this.arguments(upper, props); if (this.token !== open.close) this.fail(); return true;
      });
      if (!read) {
        this.at = this.indexOf(open.close); const hidden = this.tokens.slice(from, this.at);
        for (const key of ['star', 'order', 'distinct']) delete props[key]; props.items = [this.node('unknown', hidden[0].start, { hidden })]; props.commas = []; props.opaque = true;
      }
    }
    props.close = this.take();
    if ((this.is('IGNORE') || this.is('RESPECT')) && this.next(1, 'NULLS')) { props.nulls = this.take().upper; this.take(); }
    if (this.is('WITHIN') && this.next(1, 'GROUP')) { this.at += 2; this.expectSymbol('('); props.within = this.order(); this.expectSymbol(')'); }
    if (this.is('FILTER') && this.symbol('(', 1)) { this.at += 2; this.expect('WHERE'); props.filter = this.expression(); this.expectSymbol(')'); }
    if (this.is('KEEP') && this.symbol('(', 1)) { this.at += 2; this.expect('DENSE_RANK'); this.expect('FIRST', 'LAST'); props.keep = this.order(); this.expectSymbol(')'); }
    if (this.is('FROM') && this.next(1, 'FIRST', 'LAST') && this.next(2, 'OVER', 'IGNORE', 'RESPECT')) this.at += 2;
    if ((this.is('IGNORE') || this.is('RESPECT')) && this.next(1, 'NULLS')) { props.nulls = this.take().upper; this.take(); }
    if (this.is('OVER') && (this.symbol('(', 1) || this.isName(1))) props.over = this.over();
    if (upper === 'MATCH' && this.is('AGAINST')) { this.take(); this.expectSymbol('('); props.against = this.expression(COMPARE + 1); while (!this.symbol(')')) this.take(); this.take(); }
    return this.node('call', start, props);
  }
  arguments(upper, props) {
    if ((UNIT_FIRST.has(upper) || upper === 'DATE_TRUNC' && this.dialect === 'h2') && this.kindAt() === 'word' && this.symbol(',', 1)) { const token = this.take(); props.items.push(this.node('unit', token.start, { token })); props.commas.push(this.take()); }
    else if (upper === 'EXTRACT' && this.kindAt() === 'word' && this.next(1, 'FROM')) { const token = this.take(); props.items.push(this.node('unit', token.start, { token })); this.take(); }
    else if (upper === 'TRIM') { this.accept('BOTH', 'LEADING', 'TRAILING'); if (this.accept('FROM')) { props.items.push(this.expression()); return; } }
    // Oracle lets the word NAME out: XMLELEMENT ("a", …).
    else if (upper === 'XMLELEMENT') { if (this.accept('NAME') || this.oracle && this.isName() && (this.symbol(',', 1) || this.symbol(')', 1))) { this.anyName(); if (!this.acceptSymbol(',')) return; } }
    if (this.is('DISTINCT', 'UNIQUE') && !this.symbol('(', 1) || this.is('DISTINCT')) props.distinct = this.take(); else if (this.is('ALL') && !this.symbol('(', 1)) this.take();
    const isJson = upper.startsWith('JSON');
    if (upper === 'POSITION') { props.items.push(this.expression(COMPARE + 1)); if (this.accept('IN')) { props.items.push(this.expression()); return; } if (this.symbol(',')) props.commas.push(this.take()); else return; }
    for (;;) {
      if (isJson && this.is('KEY') && !this.symbol(',', 1) && !this.symbol(')', 1)) this.take();
      const item = this.startsQuery() && !this.symbol('(') ? this.bareQuery() : this.argument(); props.items.push(item); if (item.kind === 'star') props.star = true;
      if (this.is('USING') && (upper === 'CHAR' || this.oracle && (upper === 'TRANSLATE' || upper === 'CHR'))) { this.take(); this.anyName(); } else if (upper === 'SUBSTRING' && this.is('SIMILAR', 'ESCAPE')) { this.take(); continue; } else if (this.kindAt() === 'word' && JOINERS.has(this.token.upper) || isJson && this.symbol(':')) { this.take(); continue; }
      if (this.is('FORMAT') && this.next(1, 'JSON')) this.at += 2;
      if (this.accept('AS')) { if (upper === 'XMLFOREST' || upper === 'XMLATTRIBUTES' || upper === 'STRUCT') this.anyName(); else this.fail(); }
      if (!this.symbol(',')) break; props.commas.push(this.take());
      // NORMALIZE (x, NFC) of PostgreSQL.
      if (upper === 'NORMALIZE' && this.kindAt() === 'word' && FORMS.has(this.token.upper)) { const token = this.take(); props.items.push(this.node('unit', token.start, { token })); break; }
    }
    if (this.is('IGNORE', 'RESPECT') && this.next(1, 'NULLS')) { props.nulls = this.take().upper; this.take(); }
    if (this.is('ORDER')) props.order = this.order();
    if (this.accept('SEPARATOR')) props.separator = this.take(); if (this.dialect === 'mariadb' && this.is('LIMIT')) props.limit = this.limit();
    if (this.is('ON') && this.next(1, 'OVERFLOW')) { this.at += 2; if (this.accept('TRUNCATE')) { if (this.kindAt() === 'string') this.take(); if (this.accept('WITH', 'WITHOUT')) this.expect('COUNT'); } else this.expect('ERROR'); }
    // JSON_VALUE(x, '$.a' RETURNING number DEFAULT 0 ON ERROR), JSON_OBJECT(… ABSENT ON NULL)
    if (isJson) for (;;) {
      if (this.accept('RETURNING')) this.type();
      else if (this.is('NULL', 'ERROR', 'ABSENT', 'EMPTY', 'TRUE', 'FALSE', 'UNKNOWN') && (this.next(1, 'ON') || this.next(2, 'ON'))) { this.take(); if (!this.is('ON')) this.take(); this.take(); this.take(); }
      else if (this.is('DEFAULT')) { this.take(); props.items.push(this.expression()); this.expect('ON'); this.take(); }
      else if (this.is('WITH', 'WITHOUT')) { this.take(); while (this.is('CONDITIONAL', 'UNCONDITIONAL', 'ARRAY', 'WRAPPER', 'UNIQUE', 'KEYS')) this.take(); }
      else if (this.accept('PRETTY', 'STRICT', 'ASCII')); else break;
    }
  }
  /** A query that is the argument of a call without parentheses of its own. */
  bareQuery() { const { start } = this.token, query = this.with(); return this.node('subquery', start, { query }); }
  cast(upper, start) {
    if (upper.endsWith('CONVERT') && this.server) { const type = this.type(); this.expectSymbol(','); const value = this.expression(); let style; if (this.acceptSymbol(',')) style = this.expression(); this.expectSymbol(')'); return this.node('cast', start, { value, type, format: style, style: upper }); }
    if (this.is('DOCUMENT', 'CONTENT')) this.take(); const value = this.expression();
    if (upper === 'CONVERT') { if (this.accept('USING')) { const charset = this.anyName(); this.expectSymbol(')'); return this.node('cast', start, { value, charset, style: 'CONVERT USING' }); } this.expectSymbol(','); }
    else this.expect('AS');
    const type = this.type(); let format; if (this.accept('ARRAY')) type.array = 1;
    if (this.oracle && this.accept('DEFAULT')) { format = this.expression(); this.expect('ON'); this.expect('CONVERSION'); this.expect('ERROR'); if (this.acceptSymbol(',')) this.list(() => this.expression()); }
    else if (this.accept('FORMAT', 'USING')) format = this.expression(); else if (this.oracle && this.acceptSymbol(',')) format = this.list(() => this.expression()).items[0];
    this.expectSymbol(')'); return this.node('cast', start, { value, type, format, style: upper });
  }

  /** OVER name, or OVER (name PARTITION BY … ORDER BY … ROWS …). */
  over() { const { start } = this.take(); if (!this.symbol('(')) return this.node('over', start, { name: this.name() }); const over = this.window(); over.start = start; return over; }
  window() {
    const { start } = this.expectSymbol('('), props = {}; if (this.isName() && !this.is('PARTITION', 'ORDER', 'ROWS', 'RANGE', 'GROUPS', 'DISTRIBUTE')) props.name = this.take();
    if (this.accept('PARTITION')) { this.expect('BY'); props.partition = this.list(() => this.expression()).items; }
    if (this.is('ORDER')) props.order = this.order();
    if (this.is('ROWS', 'RANGE', 'GROUPS')) {
      const token = this.take(), bounds = [], bound = () => {
        if (this.accept('UNBOUNDED')) { this.expect('PRECEDING', 'FOLLOWING'); return; }
        if (this.accept('CURRENT')) { this.expect('ROW'); return; }
        bounds.push(this.expression(COMPARE + 1)); this.expect('PRECEDING', 'FOLLOWING');
      };
      if (this.accept('BETWEEN')) { bound(); this.expect('AND'); bound(); } else bound();
      if (this.accept('EXCLUDE')) { if (this.accept('CURRENT')) this.expect('ROW'); else if (this.accept('NO')) this.expect('OTHERS'); else this.expect('GROUP', 'TIES'); }
      props.frame = this.node('frame', token.start, { word: token.upper, items: bounds });
    }
    this.expectSymbol(')'); return this.node('over', start, props);
  }

  /** A type as it is written: name in capitals with one space between its words, arguments as tokens or types. Its place is the whole of it. */
  type() {
    return this.deeper(() => {
      const { start } = this.token ?? this.fail();
      if (this.accept('SETOF')) { const type = this.type(); type.isSet = true; type.start = start; return type; }
      if (this.oracle && this.is('REF') && this.kindAt(1) === 'word') { this.take(); if (this.accept('CURSOR')) return this.node('type', start, { name: 'REF CURSOR', parts: [], arguments: [] }); }
      // TYPE OF t.a and ROW TYPE OF t of MariaDB are t.a%TYPE and t%ROWTYPE.
      if (this.dialect === 'mariadb') { const isRow = this.is('ROW') && this.next(1, 'TYPE') && this.next(2, 'OF'); if (isRow || this.is('TYPE') && this.next(1, 'OF')) { this.at += isRow ? 3 : 2; return this.node('type', start, { name: '', parts: this.path(), arguments: [], reference: isRow ? 'ROWTYPE' : 'TYPE' }); } }
      const parts = [this.isName() || this.is('SET') ? this.take() : this.fail()], [first] = parts, props = { parts, arguments: [] }; let name = first.kind === 'word' ? first.upper : first.value; const more = (...given) => { const token = this.accept(...given); if (token) name += ' ' + token.upper; return token; };
      while (this.symbol('.')) { this.take(); parts.push(this.anyName()); name = parts.at(-1).kind === 'word' ? parts.at(-1).upper : parts.at(-1).value; }
      if (this.symbol('%') && this.next(1, 'TYPE', 'ROWTYPE')) { this.take(); props.reference = this.take().upper; return this.node('type', start, { name: '', ...props }); }
      if (parts.length === 1 && first.kind === 'word') switch (first.upper) {
        case 'NATIONAL': more('CHAR', 'CHARACTER', 'VARCHAR'); more('VARYING'); if (this.is('LARGE')) { more('LARGE'); more('OBJECT'); } break;
        case 'CHARACTER': case 'CHAR': case 'NCHAR': case 'BINARY': case 'BIT': if (more('VARYING') === undefined && this.is('LARGE')) { more('LARGE'); more('OBJECT'); } break;
        case 'DOUBLE': more('PRECISION'); break;
        case 'LONG': more('RAW', 'VARCHAR', 'VARBINARY', 'TEXT', 'BLOB'); break;
        case 'SIGNED': case 'UNSIGNED': more('INTEGER', 'INT', 'BIG', 'BIGINT', 'SMALLINT', 'TINYINT'); if (name.endsWith('BIG')) more('INT'); break;
        case 'NATIVE': more('CHARACTER'); break;
        case 'INTERVAL': if (this.kindAt() === 'word' && FIELDS.has(this.token.upper)) { more(this.token.upper); if (this.symbol('(')) this.skipParens(); if (this.is('TO')) { more('TO'); more(this.token?.upper); } } break;
        default:
      }
      if (this.symbol('(')) props.arguments = this.typeArguments();
      if (parts.length === 1 && first.kind === 'word') {
        if ((name === 'TIMESTAMP' || name === 'TIME') && this.is('WITH', 'WITHOUT') && (this.next(1, 'TIME') || this.next(1, 'LOCAL'))) { more('WITH', 'WITHOUT'); more('LOCAL'); more('TIME'); if (!more('ZONE')) this.fail(); }
        else if (name.startsWith('INTERVAL') && this.symbol('(')) this.skipParens();
        else if (name === 'VARCHAR' && this.is('FOR') && this.next(1, 'BIT')) { this.at += 2; this.take(); }
        if (this.mysql || this.dialect === 'h2' || this.sqlite) while (this.is('UNSIGNED', 'SIGNED', 'ZEROFILL')) { const word = this.take().upper; props[word.toLowerCase()] = true; }
        if (this.mysql) {
          if (this.is('BINARY', 'ASCII', 'UNICODE', 'BYTE') && !this.next(1, 'AS')) this.take();
          if (this.is('CHARSET') || this.is('CHARACTER') && this.next(1, 'SET')) { this.at += this.is('CHARSET') ? 1 : 2; this.acceptSymbol('='); props.charset = this.take(); if (this.is('BINARY')) this.take(); }
        }
      }
      if (!this.server && !this.sqlite) for (;;) {
        if (this.symbol('[')) { this.take(); if (this.kindAt() === 'number') this.take(); this.expectSymbol(']'); props.array = (props.array ?? 0) + 1; }
        else if (this.is('ARRAY') && !this.mysql) { this.take(); if (this.symbol('[')) { this.take(); if (this.kindAt() === 'number') this.take(); this.expectSymbol(']'); } props.array = (props.array ?? 0) + 1; }
        else break;
      }
      const made = this.node('type', start, { name, ...props });
      // CHARACTER SET ANY_CS or a%CHARSET of Oracle says nothing of the type itself.
      if (this.oracle && this.is('CHARACTER') && this.next(1, 'SET')) { this.at += 2; this.path(); if (this.acceptSymbol('%')) this.expect('CHARSET'); } return made;
    });
  }
  /** The tokens between the parentheses of a type: varchar(10), varchar2(10 char), decimal(10, 2), enum('a', 'b'). The words of a type in it, as in Array(String), are types. */
  typeArguments() {
    const open = this.expectSymbol('('), found = []; if (!open.close) this.fail();
    while (this.token !== open.close) {
      if (this.symbol(',')) { this.take(); continue; }
      const token = this.token; if (token === undefined || token.kind === 'end') this.fail();
      if (token.kind === 'word' && !['MAX', 'BYTE', 'CHAR'].includes(token.upper) && this.dialect === 'clickhouse') { found.push(this.type()); continue; }
      if (token.kind === 'symbol' && token.value === '(') { this.skipParens(); continue; }
      found.push(this.take());
    }
    this.take(); return found;
  }
}

module.exports = { COMPARE, Expressions, FIELDS, Node };
