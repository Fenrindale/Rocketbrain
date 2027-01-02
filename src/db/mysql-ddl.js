'use strict';

// The definition of a MySQL or MariaDB object as the DDL editor shows it. SHOW CREATE says what the object is; this writes it in the
// layout recorded in _local/qa-0313/ddl (DataGrip 2026.3 with MariaDB 11.4). A statement with a part this does not know is an error,
// so that the caller can show the statement of the server instead.

const { HEADER, constraint, addColumn, addConstraint, createTable, createIndex, keyColumns } = require('./table-ddl');
const { isGeneratedName } = require('./generated-names');

const SHARED = ('ACCESSIBLE ADD ALL ALTER ANALYZE AND AS ASC ASENSITIVE BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE ' +
  'CONVERT CREATE CROSS CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DAY_HOUR DAY_MICROSECOND DAY_MINUTE DAY_SECOND DEC DECIMAL DECLARE DEFAULT DELAYED DELETE DESC DESCRIBE ' +
  'DETERMINISTIC DISTINCT DISTINCTROW DIV DOUBLE DROP DUAL EACH ELSE ELSEIF ENCLOSED ESCAPED EXCEPT EXISTS EXIT EXPLAIN FALSE FETCH FLOAT FLOAT4 FLOAT8 FOR FORCE FOREIGN FROM FULLTEXT GRANT GROUP HAVING ' +
  'HIGH_PRIORITY HOUR_MICROSECOND HOUR_MINUTE HOUR_SECOND IF IGNORE IN INDEX INFILE INNER INOUT INSENSITIVE INSERT INT INT1 INT2 INT3 INT4 INT8 INTEGER INTERSECT INTERVAL INTO IS ITERATE JOIN KEY KEYS KILL ' +
  'LEADING LEAVE LEFT LIKE LIMIT LINEAR LINES LOAD LOCALTIME LOCALTIMESTAMP LOCK LONG LONGBLOB LONGTEXT LOOP LOW_PRIORITY MASTER_SSL_VERIFY_SERVER_CERT MATCH MAXVALUE MEDIUMBLOB MEDIUMINT MEDIUMTEXT MIDDLEINT ' +
  'MINUTE_MICROSECOND MINUTE_SECOND MOD MODIFIES NATURAL NOT NO_WRITE_TO_BINLOG NULL NUMERIC ON OPTIMIZE OPTION OPTIONALLY OR ORDER OUT OUTER OUTFILE OVER PARTITION PRECISION PRIMARY PROCEDURE PURGE RANGE READ ' +
  'READS READ_WRITE REAL RECURSIVE REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESIGNAL RESTRICT RETURN REVOKE RIGHT RLIKE ROWS SCHEMA SCHEMAS SECOND_MICROSECOND SELECT SENSITIVE SEPARATOR SET SHOW ' +
  'SIGNAL SMALLINT SPATIAL SPECIFIC SQL SQLEXCEPTION SQLSTATE SQLWARNING SQL_BIG_RESULT SQL_CALC_FOUND_ROWS SQL_SMALL_RESULT SSL STARTING STRAIGHT_JOIN TABLE TERMINATED THEN TINYBLOB TINYINT TINYTEXT TO TRAILING ' +
  'TRIGGER TRUE UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USING UTC_DATE UTC_TIME UTC_TIMESTAMP VALUES VARBINARY VARCHAR VARCHARACTER VARYING WHEN WHERE WHILE WINDOW WITH WRITE XOR YEAR_MONTH ZEROFILL').split(' ');
const OWN = {
  mariadb: 'CURRENT_ROLE DELETE_DOMAIN_ID DO_DOMAIN_IDS IGNORE_DOMAIN_IDS OFFSET PAGE_CHECKSUM PARSE_VCOL_EXPR REF_SYSTEM_ID RETURNING STATS_AUTO_RECALC STATS_PERSISTENT STATS_SAMPLE_PAGES'.split(' '),
  mysql: ('CUBE CUME_DIST DENSE_RANK EMPTY FIRST_VALUE FUNCTION GENERATED GET GROUPING GROUPS IO_AFTER_GTIDS IO_BEFORE_GTIDS JSON_TABLE LAG LAST_VALUE LATERAL LEAD MASTER_BIND NTH_VALUE NTILE OF OPTIMIZER_COSTS ' +
    'PERCENT_RANK RANK ROW ROW_NUMBER STORED SYSTEM VIRTUAL').split(' ')
};
const RESERVED = Object.fromEntries(Object.entries(OWN).map(([dialect, words]) => [dialect, new Set([...SHARED, ...words])]));
// With IGNORE_SPACE the server reads these as functions wherever they stand.
const CALLS = new Set(('ADDDATE BIT_AND BIT_OR BIT_XOR CAST COUNT CURDATE CURTIME DATE_ADD DATE_SUB EXTRACT GROUP_CONCAT MAX MID MIN NOW POSITION SESSION_USER STD STDDEV STDDEV_POP STDDEV_SAMP SUBDATE SUBSTR ' +
  'SUBSTRING SUM SYSDATE SYSTEM_USER TRIM VARIANCE VAR_POP VAR_SAMP').split(' '));
/** A name in the statement, with backticks only where the server needs them. */
function mysqlName(name, dialect = 'mysql', mode = '') {
  if (CALLS.has(name.toUpperCase()) && /\bIGNORE_SPACE\b/iu.test(mode)) return `\`${name}\``;
  return /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) && !(RESERVED[dialect] ?? RESERVED.mysql).has(name.toUpperCase()) ? name : `\`${name.replaceAll('`', '``')}\``;
}

const PIECES = /(?<space>\s+|\/\*M?!\d*|\*\/)|(?<name>`(?:[^`]|``)*`)|(?<string>'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")|(?<number>\d+(?:\.\d+)?)(?![\p{L}_$])|(?<word>[\p{L}\p{N}_$]+)|(?<sign>.)/gsu;
/** Reads a statement from left to right. */
function reader(sql) {
  const list = [];
  for (const found of sql.matchAll(PIECES)) {
    const kind = Object.keys(found.groups).find(name => found.groups[name] !== undefined);
    if (kind !== 'space') list.push({ kind, text: found[0], word: kind === 'word' ? found[0].toUpperCase() : undefined, start: found.index, end: found.index + found[0].length });
  }
  let at = 0;
  const fail = () => { throw Error(`The definition has a part this editor does not know: ${sql.slice(list[at]?.start ?? sql.length).slice(0, 40)}`); };
  const closing = from => {
    for (let depth = 0, to = from; to < list.length; to++) {
      if (list[to].kind !== 'sign') continue;
      if (list[to].text === '(') depth++; else if (list[to].text === ')' && !--depth) return to;
    }
    return fail();
  };
  const read = {
    sql, fail,
    get next() { return list[at]; },
    get done() { return at >= list.length; },
    is: (...words) => words.every((word, more) => { const item = list[at + more]; return item && (item.word === word || item.kind === 'sign' && item.text === word); }),
    take(...words) { if (!read.is(...words)) return false; at += words.length; return true; },
    need(...words) { if (!read.take(...words)) fail(); },
    any() { if (at >= list.length) fail(); return list[at++]; },
    name() { const item = read.any(); return item.kind === 'name' ? item.text.slice(1, -1).replaceAll('``', '`') : item.kind === 'word' ? item.text : (at--, fail()); },
    /** The text between this bracket and the one that closes it, with both of them. */
    bracket() { if (!read.is('(')) fail(); const from = list[at].start, to = closing(at); at = to + 1; return sql.slice(from, list[to].end); },
    /** A value without spaces around it: a literal, a call or an expression in brackets. */
    value() {
      const from = at;
      do { if (read.is('(')) at = closing(at) + 1; else at++; } while (at < list.length && list[at].start === list[at - 1].end && ![',', ')'].includes(list[at].text));
      return sql.slice(list[from].start, list[at - 1].end);
    },
    string() { const item = read.any(); if (item.kind !== 'string') { at--; fail(); } return item.text; },
    /** Calls `one` for every item between brackets. */
    items(one) {
      read.need('(');
      const found = [];
      do found.push(one()); while (read.take(','));
      read.need(')');
      return found;
    },
    rest: () => sql.slice(list[at]?.start ?? sql.length)
  };
  return read;
}

const WIDTHS = { tinyint: [4, 3], smallint: [6, 5], mediumint: [9, 8], int: [11, 10], bigint: [20, 20] };
const PLAIN = { decimal: '10,0', char: '1', bit: '1', year: '4', binary: '1' };
function typeOf(read) {
  const base = read.any().text.toLowerCase();
  let args = read.is('(') ? read.bracket().slice(1, -1) : undefined;
  const words = [];
  while (read.is('UNSIGNED') || read.is('SIGNED') || read.is('ZEROFILL')) words.push(read.any().text.toLowerCase());
  // MySQL up to 8.0.18 and MariaDB name the width of every number.
  if (WIDTHS[base]?.[words.includes('unsigned') ? 1 : 0] === Number(args) || PLAIN[base] === args) args = undefined;
  if (/^(?:enum|set)$/u.test(base)) return `${base} (${reader(args).rest().replace(/('(?:[^'\\]|\\.|'')*'),/gsu, '$1, ')})`;
  return [base + (args === undefined ? '' : `(${args.split(',').map(item => item.trim()).join(', ')})`), ...words].join(' ');
}

const same = (one, other) => String(one).toLowerCase() === String(other).toLowerCase();

/**
 * What a SHOW CREATE TABLE statement says: { name, rows, primary, keys, options, comment, partition }. `label` writes a name.
 * A row is { name, type, set, collation, notNull, initial, counted, hidden, comment, generated, stored, checks } with the words around "on update" in `before` and `after`.
 */
function parseTable(sql, label = name => mysqlName(name)) {
  const read = reader(sql);
  read.need('CREATE'); read.need('TABLE');
  let name = read.name();
  if (read.take('.')) name = read.name();
  const rows = [], keys = { unique: [], plain: [], foreign: [], checks: [] };
  let primary;
  const listed = () => read.items(() => {
    let text;
    if (read.is('(')) text = read.bracket();
    else { text = label(read.name()); if (read.is('(')) text += read.bracket(); }
    return { name: text, text, order: read.take('DESC') ? 'desc' : read.take('ASC') ? 'asc' : '' };
  });
  const keyOptions = (key = {}) => {
    const more = [];
    for (;;) {
      if (read.take('USING')) key.using = read.any().text.toLowerCase();
      else if (read.take('COMMENT')) more.push(`comment ${read.string()}`);
      else if (read.take('KEY_BLOCK_SIZE')) { read.take('='); more.push(`key_block_size = ${read.any().text}`); }
      else if (read.take('WITH', 'PARSER')) more.push(`with parser ${label(read.name())}`);
      else if (read.is('INVISIBLE') || read.is('IGNORED')) more.push(read.any().text.toLowerCase());
      else if (!read.take('VISIBLE')) return more;
    }
  };
  const check = () => { const text = read.bracket(); return `check ${text}${read.take('NOT', 'ENFORCED') ? ' not enforced' : (read.take('ENFORCED'), '')}`; };
  function column() {
    const row = { name: read.name(), type: typeOf(read), before: [], after: [], checks: [] };
    const beside = text => (row.onUpdate === undefined ? row.before : row.after).push(text);
    for (;;) {
      if (read.take('CHARACTER', 'SET') || read.take('CHARSET')) row.set = read.name();
      else if (read.take('COLLATE')) row.collation = read.name();
      else if (read.take('NOT', 'NULL')) row.notNull = true;
      else if (read.take('NULL')) row.notNull = false;
      else if (read.take('DEFAULT')) { const value = read.value(); if (!/^null$/iu.test(value)) row.initial = value; }
      else if (read.take('ON', 'UPDATE')) row.onUpdate = read.value();
      else if (read.take('AUTO_INCREMENT')) row.counted = true;
      else if (read.take('COMMENT')) row.comment = read.string();
      else if (read.take('GENERATED', 'ALWAYS', 'AS') || read.take('AS')) {
        row.generated = read.bracket();
        if (read.take('STORED') || read.take('PERSISTENT')) row.stored = true; else read.take('VIRTUAL');
      } else if (read.take('CHECK')) row.checks.push(read.bracket());
      else if (read.take('INVISIBLE')) row.hidden = true;
      else if (read.take('SRID')) beside(`srid ${read.any().text}`);
      else if (read.is('COMPRESSED')) beside(read.any().text.toLowerCase());
      else if (read.is('COLUMN_FORMAT') || read.is('STORAGE')) beside(`${read.any().text.toLowerCase()} ${read.any().text.toLowerCase()}`);
      else if (read.take('VISIBLE')) continue;
      else break;
    }
    rows.push(row);
  }
  read.items(() => {
    if (read.next?.kind === 'name') return column();
    if (read.take('PRIMARY', 'KEY')) { primary = { columns: listed() }; primary.more = keyOptions(primary); return undefined; }
    const kind = ['UNIQUE', 'FULLTEXT', 'SPATIAL'].find(word => read.take(word));
    if (kind || read.is('KEY')) {
      read.need('KEY');
      const key = { name: read.name(), kind: kind?.toLowerCase(), columns: undefined, more: undefined };
      if (read.take('USING')) key.using = read.any().text.toLowerCase();
      key.columns = listed(); key.more = keyOptions(key);
      return (kind === 'UNIQUE' ? keys.unique : keys.plain).push(key);
    }
    const own = read.take('CONSTRAINT') ? read.name() : undefined;
    if (read.take('CHECK')) return keys.checks.push({ name: own, text: check() });
    read.need('FOREIGN', 'KEY');
    const link = { name: own, columns: read.items(() => read.name()) };
    read.need('REFERENCES');
    link.table = read.name();
    if (read.take('.')) { link.schema = link.table; link.table = read.name(); }
    link.referenced = read.items(() => read.name()); link.actions = {};
    while (read.take('ON')) {
      const when = read.any().text.toLowerCase();
      let what = read.any().text.toLowerCase();
      if (what === 'set' || what === 'no') what += ` ${read.any().text.toLowerCase()}`;
      // Both leave the row as it is, which is what a key does without saying so.
      if (what !== 'restrict' && what !== 'no action') link.actions[when] = what;
    }
    return keys.foreign.push(link);
  });

  const options = {};
  let comment, partition;
  while (!read.done && !read.is(';')) {
    if (read.take(',') || read.take('DEFAULT')) continue;
    if (read.is('PARTITION', 'BY')) { partition = partitions(read); break; }
    if (read.take('WITH', 'SYSTEM', 'VERSIONING')) { options['with system versioning'] = ''; continue; }
    const key = read.any();
    if (key.kind !== 'word') read.fail();
    read.take('=');
    if (key.word === 'COMMENT') comment = read.string(); else options[key.text.toLowerCase()] = read.value();
  }
  return { name, rows, primary, keys, options, comment, partition };
}

/** What to write for a character set and a collation next to those of what is around them. */
function charset({ collations = {} }, set, collation, outer) {
  const own = collation ?? collations[set], from = set ?? own?.split('_')[0];
  if (!own || same(own, outer)) return undefined;
  return collations[from] === undefined || same(collations[from], own) ? `charset ${from}` : `collate ${own}`;
}

/** The words of a column as `createTable` takes them. `outer` is the collation of its table; the counter of a column stands apart in `counter`. */
function columnWords(row, label, facts = {}, outer) {
  const { set, collation, generated, notNull } = row, own = charset(facts, set, collation, outer), hidden = row.hidden && 'invisible', comment = row.comment !== undefined && `comment ${row.comment}`;
  const words = { label: label(row.name), type: row.type + (own ? ` ${own}` : ''), initial: row.initial, more: '', below: row.checks.map(text => `        check ${text}`) }, join = (...list) => list.filter(Boolean).join(' ');
  if (generated) words.more = join(`as ${generated}${row.stored ? ' stored' : ''}`, notNull && 'not null', hidden, comment);
  else if (row.counted) words.more = join(hidden, comment);
  else { words.mark = notNull ? 'not null' : 'null'; words.tail = join(...row.before, row.onUpdate !== undefined && `on update ${row.onUpdate}`, ...row.after, hidden, comment); }
  return words;
}

/**
 * `facts`: { engine, collation, collations, options }: the default engine, the collation of the schema, the default collation of each
 * character set, and the options information_schema names. `prefix` is the schema in front of the names, with its dot.
 * `place` and `surrogate` are those of jdbcTable (jdbc-ddl.js); a key in the column is the primary key alone, and a table with the history of its rows keeps its constraints, as it takes none later.
 * `only`: { kind: 'column' | 'key' | 'foreignKey' | 'check' | 'index', name } asks for the statement that adds this part, under the name `renamed` if there is one.
 */
function tableDdl(sql, options = {}) {
  const label = name => mysqlName(name, options.dialect, options.facts?.mode);
  return writeTable(parseTable(sql, label), { ...options, label });
}
function writeTable(parsed, options) {
  return tableStatements(parsed, options).join('');
}
/** The table, its indexes and what can only follow them, as a list of statements. */
function tableStatements({ name, rows: read, primary, keys, options: given, comment, partition }, { prefix = '', facts = {}, heading = true, only: wanted, renamed, label, dialect, place: placed = 'column', surrogate = true }) {
  const options = { ...given }, place = wanted ? 'column' : placed === 'after' && Object.hasOwn(given, 'with system versioning') ? 'table' : placed;
  let only = wanted;
  if (only && renamed !== undefined) {
    const part = { index: [...keys.unique, ...keys.plain], key: keys.unique, foreignKey: keys.foreign, check: keys.checks }[only.kind]?.find(item => item.name === only.name);
    if (!part) throw Error(`${only.name ?? 'This part'} cannot be renamed.`);
    part.name = renamed; only = { ...only, name: renamed };
  }
  const lines = [], { engine, charset: set, collate } = options, outer = collate ?? facts.collations?.[set] ?? facts.collation, versioned = Object.hasOwn(options, 'with system versioning');
  if (engine && facts.engine && !same(engine, facts.engine)) lines.push(`engine = ${engine}`);
  if (facts.collation && charset(facts, set, collate, facts.collation)) lines.push(charset(facts, set, collate, facts.collation).replace(' ', ' = '));
  // The server counts on from this number, and checks its pages, without the table being another one for it.
  for (const key of ['engine', 'charset', 'collate', 'auto_increment', 'page_checksum', 'with system versioning']) delete options[key];
  if (/(?:^| )transactional=0(?: |$)/u.test(facts.options ?? '')) options.transactional = '0';
  for (const key of Object.keys(options).sort()) lines.push(`${key} = ${options[key]}`);
  if (comment !== undefined) {
    const head = `comment ${comment}`;
    lines.splice(0, 1, lines.length ? `${head} ${lines[0]}` : head);
    for (let at = 1; at < lines.length; at++) lines[at] = ' '.repeat(head.length - head.lastIndexOf('\n') - 1 + 1) + lines[at];
  }
  if (versioned) lines.push('with system versioning');
  if (partition) lines.push(...partition);

  const rows = read.map(row => ({ counted: row.counted, ...columnWords(row, label, facts, outer) }));
  // A counter needs a key. One that is made after the table gets its counter after the key.
  const first = key => key.columns[0]?.name, inTable = place === 'after' ? [] : [...primary ? [primary] : [], ...keys.unique], all = [...primary ? [primary] : [], ...keys.unique, ...keys.plain], late = rows.filter(row => row.counted && !inTable.some(key => first(key) === row.label) && all.some(key => first(key) === row.label));
  const counter = row => ['auto_increment', row.more].filter(Boolean).join(' ');
  for (const row of rows) if (row.counted && !late.includes(row)) row.more = counter(row);
  const order = (one, other) => one.name < other.name ? -1 : one.name > other.name ? 1 : 0, list = [], made = new Map();
  const add = (kind, name, lines, shown = true) => { if (shown) list.push(lines); made.set(`${kind} ${name}`, lines); };
  // The server forgets the name of a primary key, so only a statement that makes one has it, and beside a column it cannot have one.
  const single = place === 'column' && primary?.columns.length === 1 && rows.find(row => row.label === primary.columns[0].text), own = primary?.name && label(primary.name);
  if (single) single.below.unshift(...constraint(undefined, [['primary key', ...primary.more].join(' ')], 8));
  if (primary) add('key', 'PRIMARY', constraint(own, [[`primary key ${keyColumns(primary.columns)}`, ...primary.more].join(' ')], 4), !single);
  for (const key of keys.unique.sort(order)) add('key', key.name, constraint(key.name ? label(key.name) : undefined, [[`unique ${keyColumns(key.columns)}`, ...key.more].join(' ')], 4));
  const nameOf = (kind, item) => item.name && (surrogate || wanted || !isGeneratedName(dialect ?? 'mysql', name, kind, item.name)) ? label(item.name) : undefined;
  for (const link of keys.foreign.sort(order)) {
    const target = link.schema ? `${label(link.schema)}.` : prefix, actions = ['update', 'delete'].filter(when => link.actions[when]).map(when => `on ${when} ${link.actions[when]}`).join(' ');
    add('foreignKey', link.name, constraint(nameOf('foreignKey', link), [`foreign key (${link.columns.map(label).join(', ')}) references ${target}${label(link.table)} (${link.referenced.map(label).join(', ')})`, ...actions ? [`    ${actions}`] : []], 4));
  }
  const unnamed = item => item.name === undefined || /^CONSTRAINT_\d+$/u.test(item.name);
  for (const item of keys.checks.filter(unnamed)) add('check', item.name, constraint(undefined, [item.text], 4));
  for (const item of keys.checks.filter(item => !unnamed(item)).sort(order)) add('check', item.name, constraint(nameOf('check', item), [item.text], 4));
  const title = prefix + label(name);
  if (only?.kind === 'column') {
    const row = rows.find(item => item.label === label(only.name)); if (!row) throw Error(`${only.name} is no longer in the table. Refresh Database Explorer.`);
    // A counter that waits for its key belongs to the column all the same.
    return [addColumn(label(name), late.includes(row) ? { ...row, more: counter(row) } : row)];
  }
  if (only) {
    const index = only.kind === 'index' && (only.name === 'PRIMARY' ? primary && { name: 'PRIMARY', kind: 'unique', ...primary } : [...keys.unique, ...keys.plain].find(key => key.name === only.name));
    if (index) return [createIndex(index.name === 'PRIMARY' ? '`PRIMARY`' : label(index.name), title, { kind: index.kind, columns: index.columns, more: index.more })];
    // The check of one column is known by its text.
    const lines = made.get(`${only.kind} ${only.name}`) ?? (only.kind === 'check' && rows.flatMap(row => row.below).includes(`        check ${only.text}`) ? [`    check ${only.text}`] : undefined);
    if (!lines) throw Error(`${only.name ?? 'This part'} is no longer in the table. Refresh Database Explorer.`);
    return [addConstraint(title, lines)];
  }
  // The server makes the index of a foreign key itself.
  const indexes = keys.plain.filter(key => !keys.foreign.some(link => link.name === key.name)).sort(order);
  return [(heading ? HEADER : '') + createTable(title, { rows, list: place === 'after' ? [] : list, options: lines }),
    ...indexes.map(key => createIndex(label(key.name), title, { kind: key.kind, columns: key.columns, more: key.more })),
    ...place === 'after' ? list.map(constraintLines => addConstraint(title, constraintLines)) : [],
    ...late.map(row => `alter table ${title}\n    modify ${row.label} ${row.type} ${counter(row)};\n\n`)];
}

/** The way a table is divided, and its parts with one on each line. The original leaves the parts out, which the server refuses for a range or a list. */
function partitions(read) {
  read.need('PARTITION', 'BY');
  const words = ['partition by'];
  while (!read.done && !read.is(';') && !read.is('(', 'PARTITION')) {
    if (read.is('(')) words.push(read.bracket());
    else if (read.is('SUBPARTITION') || read.is('PARTITIONS') || read.next.kind !== 'name') words.push(read.any().text.toLowerCase());
    else read.fail();
  }
  if (!read.is('(')) return [words.join(' ')];
  const parts = read.bracket().slice(1, -1).split('\n').map(line => line.trim()).filter(Boolean);
  return [words.join(' '), ...parts.map((part, at) => `    ${at ? ' ' : '('}${part}${at === parts.length - 1 ? ')' : ''}`)];
}

/** user@host, with the marks the server needs. */
function definer(read, label) {
  if (!read.take('DEFINER')) return undefined;
  read.need('=');
  const user = label(read.name());
  return read.take('@') ? `${user}@\`${read.name()}\`` : user;
}

/** `format` lays out the query of the view. Everything the server needs to make the same view again is kept. */
function viewDdl(sql, { dialect = 'mysql', prefix = '', query, format = text => text, renamed } = {}) {
  const view = viewParts(sql, { dialect }), head = ['create', view.algorithm && `algorithm = ${view.algorithm}`, view.definer && `definer = ${view.definer}`, view.security && `sql security ${view.security}`].filter(Boolean);
  const body = format(query ?? view.body).trim().replace(/;$/u, '');
  return `${head.join(' ')} view ${prefix}${mysqlName(renamed ?? view.name, dialect)}${view.columns} as\n${body}${view.check ? `\nwith ${view.check} check option` : ''};\n\n`;
}
/** The parts of a CREATE VIEW statement. What the server does by itself is left out. */
function viewParts(sql, { dialect = 'mysql' } = {}) {
  const read = reader(sql), found = {};
  read.need('CREATE');
  if (read.take('ALGORITHM')) { read.need('='); const how = read.any().text.toLowerCase(); if (how !== 'undefined') found.algorithm = how; }
  found.definer = definer(read, name => mysqlName(name, dialect));
  if (read.take('SQL', 'SECURITY')) { const who = read.any().text.toLowerCase(); if (who !== 'definer') found.security = who; }
  read.need('VIEW');
  found.name = read.name();
  if (read.take('.')) found.name = read.name();
  found.columns = read.is('(') ? ` ${read.bracket()}` : '';
  read.need('AS');
  const own = read.rest().replace(/;\s*$/u, ''), check = /\s+WITH\s+(CASCADED|LOCAL)\s+CHECK\s+OPTION\s*$/iu.exec(own);
  return { ...found, body: check ? own.slice(0, check.index) : own, check: check?.[1].toLowerCase() };
}

/** A procedure or function. Its body stays as it was written. */
function routineDdl(sql, { dialect = 'mysql', prefix = '', facts = {}, renamed } = {}) {
  const read = reader(sql), label = name => mysqlName(name, dialect), collations = facts.collations ?? {};
  read.need('CREATE');
  const aggregate = read.take('AGGREGATE'), by = definer(read, label), kind = read.any().text.toLowerCase();
  if (kind !== 'procedure' && kind !== 'function') read.fail();
  let name = read.name();
  if (read.take('.')) name = read.name();
  const type = () => {
    const text = typeOf(read);
    let set, collation;
    while (read.is('CHARSET') || read.is('CHARACTER', 'SET') || read.is('COLLATE')) {
      if (read.take('COLLATE')) collation = read.name(); else { if (!read.take('CHARSET')) read.take('CHARACTER', 'SET'); set = read.name(); }
    }
    const own = collation ?? collations[set];
    return !set || own === undefined || own === facts.collation ? text : `${text} ${own === collations[set] ? `charset ${set}` : `charset ${set} collate ${own}`}`;
  };
  read.need('(');
  const inputs = [];
  if (!read.take(')')) {
    do {
      const mode = read.is('IN') || read.is('OUT') || read.is('INOUT') ? read.any().word : kind === 'procedure' ? 'IN' : '';
      inputs.push([mode, label(read.name()), type()].filter(Boolean).join(' '));
    } while (read.take(','));
    read.need(')');
  }
  const returns = read.take('RETURNS') ? ` returns ${type()}` : '', about = {};
  for (;;) {
    if (read.take('COMMENT')) about.comment = `comment ${read.string()}`;
    else if (read.take('SQL', 'SECURITY')) { const who = read.any().text.toLowerCase(); if (who !== 'definer') about.security = `sql security ${who}`; }
    else if (read.take('LANGUAGE', 'SQL') || read.take('NOT', 'DETERMINISTIC') || read.take('CONTAINS', 'SQL')) continue;
    else if (read.take('DETERMINISTIC')) about.same = 'deterministic';
    else if (read.take('NO', 'SQL')) about.access = 'no sql';
    else if (read.take('READS', 'SQL', 'DATA')) about.access = 'reads sql data';
    else if (read.take('MODIFIES', 'SQL', 'DATA')) about.access = 'modifies sql data';
    else break;
  }
  const more = [about.comment, about.security, about.same, about.access].filter(Boolean).map(text => ` ${text}`).join('');
  const body = read.rest().replace(/;?\s*$/u, ''), pad = /^return\b/iu.test(body) ? '    ' : '';
  return `create\n    ${by ? `definer = ${by} ` : ''}${aggregate ? 'aggregate ' : ''}${kind} ${prefix}${label(renamed ?? name)}(${inputs.join(', ')})${returns}${more}\n${pad}${body};\n\n`;
}

function triggerDdl(sql, { dialect = 'mysql', prefix = '', renamed } = {}) {
  const read = reader(sql), label = name => mysqlName(name, dialect);
  read.need('CREATE');
  const by = definer(read, label);
  read.need('TRIGGER');
  let name = read.name();
  if (read.take('.')) name = read.name();
  const when = read.any().text.toLowerCase(), events = [read.any().text.toLowerCase()];
  while (read.take('OR')) events.push(read.any().text.toLowerCase());
  read.need('ON');
  let table = read.name();
  if (read.take('.')) table = read.name();
  read.need('FOR', 'EACH', 'ROW');
  const other = read.is('FOLLOWS') || read.is('PRECEDES') ? `\n    ${read.any().text.toLowerCase()} ${label(read.name())}` : '';
  const body = read.rest().replace(/;?\s*$/u, ''), pad = /^begin\b/iu.test(body) ? '' : '    ';
  return `create ${by ? `definer = ${by} ` : ''}trigger ${prefix}${label(renamed ?? name)}\n    ${when} ${events.join(' or ')}\n    on ${prefix}${label(table)}\n    for each row${other}\n${pad}${body};\n\n`;
}

/** What a definition of this schema is compared with. `query(sql, values)` gives { rows }. */
async function ddlFacts(query, schema, table) {
  const [defaults, sets, options] = [
    await query('SELECT @@session.default_storage_engine,DEFAULT_COLLATION_NAME,@@session.sql_mode FROM information_schema.SCHEMATA WHERE BINARY SCHEMA_NAME=BINARY ?', [schema]),
    await query('SELECT CHARACTER_SET_NAME,DEFAULT_COLLATE_NAME FROM information_schema.CHARACTER_SETS', []),
    table === undefined ? undefined : await query('SELECT CREATE_OPTIONS FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA=BINARY ? AND BINARY TABLE_NAME=BINARY ?', [schema, table])
  ];
  const [engine, collation, mode] = defaults.rows[0] ?? [];
  return { engine, collation, mode, collations: Object.fromEntries(sets.rows), options: options?.rows[0]?.[0] ?? '' };
}

module.exports = { mysqlName, reader, definer, parseTable, writeTable, tableStatements, columnWords, charset, tableDdl, viewDdl, viewParts, routineDdl, triggerDdl, ddlFacts };
