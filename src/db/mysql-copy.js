'use strict';

// A new InnoDB table in Copy Table. Rebuild a single CREATE from the server's
// definition. No trigger bodies, table locations or follow-up ALTER statements.
const { mysqlName, parseTable } = require('./mysql-ddl');
const { constraint, createTable, keyColumns } = require('./table-ddl');
const { tokenize } = require('./syntax/tokens');
const { validateQuery } = require('./sql-policy');
const { quoteText } = require('./engine-values');

const fold = value => value.toLowerCase();
const unsupported = () => Error('This table definition cannot be copied safely. Use Data Only or simplify the definition.');
const changed = () => Error('The MySQL or MariaDB definition or mapping changed. Review DDL Preview again.');
const requirePart = ok => { if (!ok) throw unsupported(); };
function identifier(value) {
  requirePart(typeof value === 'string' && value.length > 0 && value.length <= 64 && !/[\0-\x1f\x7f\\\uD800-\uDFFF]| $/u.test(value));
  return value;
}
const quote = value => '`' + identifier(value).replaceAll('`', '``') + '`';
const simple = value => { requirePart(/^[a-z0-9_]+$/iu.test(value ?? '')); return value; };
const join = (...parts) => parts.filter(Boolean).join(' ');
const string = value => {
  requirePart(/^'(?:[^'\\]|\\.|'')*'$/su.test(value));
  return value;
};
const type = value => {
  requirePart(/^(?:tinyint|smallint|mediumint|int|bigint|decimal|float|double|bit|year|date|time|datetime|timestamp|char|varchar|binary|varbinary|(?:tiny|medium|long)?(?:blob|text)|json)(?:\(\d+(?:, \d+)?\))?(?: unsigned)?(?: zerofill)?$/iu.test(value) ||
    /^(?:enum|set) \('(?:[^'\\]|\\.|'')*'(?:, '(?:[^'\\]|\\.|'')*')*\)$/isu.test(value));
  return value;
};

// The server quotes column references in SHOW CREATE. Never replace a name in
// a string, prefix, function call or another column's name.
const calls = new Set('ABS CEIL CEILING COALESCE CONCAT CONCAT_WS FLOOR IF IFNULL JSON_VALID LENGTH CHAR_LENGTH LOWER LCASE MOD NULLIF ROUND TRIM UPPER UCASE'.split(' '));
const keywords = new Set('AND OR XOR NOT IS NULL TRUE FALSE BETWEEN IN LIKE DIV MOD CASE WHEN THEN ELSE END'.split(' '));
function expression(text, column) {
  const { tokens, comments, open } = tokenize(text, 'mysql');
  requirePart(!open && !comments.length && text.startsWith('(') && text.endsWith(')') && tokens.length <= 4096);
  let depth = 0, at = 0, out = '';
  for (const [i, token] of tokens.entries()) {
    const { start, end, kind, value, upper } = token;
    const raw = text.slice(start, end);
    requirePart(!text.slice(at, start).trim());
    out += text.slice(at, start); at = end;
    if (kind === 'name') {
      requirePart(raw.startsWith('`') && tokens[i + 1]?.value !== '(');
      out += quote(column(value));
      continue;
    }
    if (kind === 'word') requirePart(keywords.has(upper) || calls.has(upper) && tokens[i + 1]?.value === '(');
    else if (kind === 'string') requirePart(token.quote === "'" && /^(?:|B|X|_UTF8MB4|_UTF8MB3|_UTF8|_BINARY)$/u.test(token.prefix));
    else if (kind === 'symbol') {
      if (value === '(') depth++;
      else if (value === ')') requirePart(--depth > 0 || depth === 0 && i === tokens.length - 1);
      else requirePart(/^(?:[,+*/%=<>!-]|<>|!=|>=|<=|<=>)$/u.test(value));
    } else requirePart(kind === 'number');
    out += raw;
  }
  requirePart(depth === 0);
  return out;
}

// The dialog can rename a named key or change a comment. It never sends
// clauses. Resolve each change against the original part on every review.
function changes(edits = []) {
  const pending = new Map();
  const invalid = () => { throw Error('Review the names and comments in Edit Structure.'); };
  if (!Array.isArray(edits) || edits.length > 2048) invalid();
  for (const edit of edits) {
    if (!edit || typeof edit.original !== 'string' || !edit.original || Object.keys(edit).length !== 3) invalid();
    const { kind, original } = edit;
    const key = `${kind}:${original}`;
    if (pending.has(key)) invalid();
    if (kind === 'table' || kind === 'columns') {
      if (typeof edit.comment !== 'string' || /[\x00-\x1f\x7f\uD800-\uDFFF]/u.test(edit.comment) ||
          edit.comment.length > (kind === 'table' ? 2048 : 1024)) invalid();
    } else {
      if (!['checks', 'foreignKeys', 'indexes', 'keys'].includes(kind)) invalid();
      try { identifier(edit.name); } catch { invalid(); }
    }
    pending.set(key, edit);
  }
  return {
    take(kind, original) {
      const key = `${kind}:${original}`, edit = pending.get(key);
      pending.delete(key);
      return edit;
    },
    verify() { if (pending.size) throw changed(); }
  };
}

const escapes = { n: '\n', r: '\r', t: '\t', b: '\b', 0: '\0', Z: '\x1a' };
const commentText = sql => sql ? string(sql).slice(1, -1).replace(/''|\\(.)/gsu, (_, c) => c === undefined ? "'" : escapes[c] ?? c) : '';
const conflict = () => Error('That name is already in use. Choose another name in Edit Structure.');
function available(taken, table) {
  const used = new Set(taken.map(fold));
  return (name, requested) => {
    if (!name) return undefined;
    identifier(name);
    if (requested !== undefined) {
      if (used.has(fold(requested))) throw conflict();
      used.add(fold(requested));
      return requested;
    }
    let next = name;
    for (let i = 1; used.has(fold(next)); i++) {
      const suffix = i === 1 ? '' : `_${i}`;
      next = `${table}_${name}`.slice(0, 64 - suffix.length) + suffix;
    }
    used.add(fold(next));
    return next;
  };
}

/** `definition` and `columns` come from the same locked table. The mapping
 * may rename or reorder columns, but cannot supply fragments of SQL. */
function mysqlCopy({ sql, collation, columns, dialect }, from, to, taken = []) {
  const label = value => mysqlName(identifier(value), dialect, 'IGNORE_SPACE');
  const title = `${label(to.schema)}.${label(to.table)}`;
  requirePart(['mysql', 'mariadb'].includes(dialect) && typeof sql === 'string' && Buffer.byteLength(sql) <= 128 * 1024 && !sql.includes('\0'));
  const { tokens, comments, open } = tokenize(sql, dialect);
  requirePart(!open && !comments.length && !tokens.some(t => t.kind === 'end' || t.kind === 'symbol' && t.value === ';'));
  let model;
  try { model = parseTable(sql, quote); } catch { throw unsupported(); }
  const { name, rows, primary, keys, options, comment, partition } = model;
  requirePart(name === from.name && !partition && /^innodb$/iu.test(options.engine) &&
    Object.keys(options).every(k => ['engine', 'charset', 'collate', 'auto_increment'].includes(k)));
  requirePart(simple(collation).startsWith(simple(options.charset) + '_') && (!options.collate || options.collate === collation));
  const mapped = new Map(to.columns.map(c => [c.from, c]));
  if (rows.length !== columns.length || !rows.length || rows.length > 1017 || rows.some((row, i) => row.name !== columns[i].name ||
      !!row.generated !== columns[i].generated || !!row.notNull !== columns[i].notNull)) throw changed();
  if (mapped.size !== rows.length || to.columns.length !== rows.length || columns.some(c => mapped.get(c.name)?.type !== c.type)) {
    throw Error('Map each column once with its original type, or use Data Only.');
  }
  const renamed = new Map(to.columns.map(c => [fold(c.from), identifier(c.name)]));
  if (renamed.size !== rows.length || new Set(to.columns.map(c => fold(c.name))).size !== rows.length) throw Error('Choose distinct column names.');
  const column = name => { const found = renamed.get(fold(name)); requirePart(found); return found; };
  const expr = text => expression(text, column);
  const byName = new Map(rows.map(row => [row.name, row]));
  const edits = changes(to.edits);
  const tableEdit = edits.take('table', name);
  const structure = {
    table: { name: to.table, original: name, engine: 'InnoDB', collation, comment: tableEdit?.comment ?? commentText(comment) },
    columns: [], keys: [], indexes: [], foreignKeys: [], checks: []
  };
  const generated = new Set();
  let counter;
  const parts = to.columns.map(c => {
    const row = byName.get(c.from);
    requirePart(!row.hidden && !row.before.length && !row.after.length);
    // MySQL can expand COLLATE into CHARACTER SET ... COLLATE in SHOW CREATE
    // after the copy. A matching column collation already follows the table.
    const set = row.set ?? row.collation?.split('_')[0];
    if (row.collation) requirePart(simple(row.collation).startsWith(simple(set) + '_'));
    const charset = row.collation === collation ? '' : join(set && `character set ${simple(set)}`, row.collation && `collate ${row.collation}`);
    const part = { label: label(c.name), type: join(type(row.type), charset),
      below: row.checks.map(check => `        check ${expr(check)}`) };
    const edit = edits.take('columns', c.from);
    const description = edit?.comment ?? commentText(row.comment);
    const note = edit ? description && `comment ${quoteText(description, dialect)}` : row.comment && `comment ${string(row.comment)}`;
    if (row.generated) {
      requirePart(!row.counted && !row.initial && !row.onUpdate);
      generated.add(c.name);
      part.more = join(`generated always as ${expr(row.generated)}`, row.stored ? 'stored' : 'virtual', row.notNull && 'not null', note);
    } else if (row.counted) {
      requirePart(!counter && !row.initial && !row.onUpdate);
      counter = c.name;
      part.more = join('auto_increment', note);
    } else {
      const now = /^current_timestamp(?:\(\d?\))?$/iu;
      if (row.onUpdate) requirePart(now.test(row.onUpdate));
      if (row.initial !== undefined) {
        const value = row.initial;
        if (value.startsWith('(')) part.initial = expr(value);
        else if (now.test(value) || /^(?:-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|b'[01]+'|0x[\da-f]+)$/iu.test(value)) part.initial = value;
        else part.initial = string(value);
      }
      part.mark = row.notNull ? 'not null' : 'null';
      part.tail = join(row.onUpdate && `on update ${row.onUpdate}`, note);
    }
    structure.columns.push({ original: c.from, name: c.name, comment: description, type: row.type,
      counted: !!row.counted, expression: row.generated ? expr(row.generated).slice(1, -1) : part.initial ?? '' });
    return part;
  });
  const list = [];
  const indexes = new Set(['primary']);
  const index = (key, kind) => {
    const original = key === primary ? 'PRIMARY' : key.name;
    const name = key === primary ? original : edits.take(kind, original)?.name ?? original;
    if (key !== primary && indexes.has(fold(name))) throw conflict();
    indexes.add(fold(name));
    const prefix = key === primary ? 'primary key' : `${kind === 'keys' ? 'unique key' : 'index'} ${label(name)}`;
    requirePart(!key.using || key.using === 'btree');
    const more = key.more.map(option => {
      requirePart(option.startsWith('comment '));
      return `comment ${string(option.slice(8))}`;
    });
    const fields = key.columns.map(({ text, order }) => {
      if (text.startsWith('(')) return { text: expr(text), order };
      const match = /^`((?:[^`]|``)+)`(\(\d+\))?$/u.exec(text);
      requirePart(match);
      return { text: label(column(match[1].replaceAll('``', '`'))) + (match[2] ?? ''), order };
    });
    const single = key === primary && fields.length === 1 && !fields[0].order && !more.length &&
      parts.find(part => part.label === fields[0].text);
    structure[kind].push({ original, name, primary: key === primary, detail: keyColumns(fields) });
    if (single) single.below.unshift('        primary key');
    else list.push([`    ${join(prefix, keyColumns(fields), ...more)}`]);
  };
  if (primary) index(primary, 'keys');
  for (const key of keys.unique) index(key, 'keys');
  for (const key of keys.plain) {
    requirePart(!key.kind);
    index(key, 'indexes');
  }
  const free = available(taken, to.table);
  const add = (kind, original, lines, detail) => {
    const name = original && free(original, edits.take(kind, original)?.name);
    structure[kind].push({ original, name: name ?? '', ...detail });
    list.push(constraint(name ? label(name) : undefined, lines, 4));
  };
  for (const link of keys.foreign) {
    requirePart(!link.schema || link.schema === from.schema);
    const self = link.table === from.name;
    if (!self) requirePart(fold(link.table) !== fold(to.table) && fold(link.table) !== fold(from.name));
    const target = self ? title : `${label(to.schema)}.${label(link.table)}`;
    const names = (names, map) => `(${names.map(n => label(map ? column(n) : n)).join(', ')})`;
    const actions = Object.entries(link.actions).map(([when, what]) => {
      requirePart(['update', 'delete'].includes(when) && ['cascade', 'set null'].includes(what));
      return `    on ${when} ${what}`;
    });
    const detail = `${names(link.columns, true)} references ${target} ${names(link.referenced, self)}`;
    add('foreignKeys', link.name, [`foreign key ${detail}`, ...actions], { detail });
  }
  for (const check of keys.checks) {
    requirePart(check.text.startsWith('check '));
    const predicate = expr(check.text.slice(6));
    add('checks', check.name, [`check ${predicate}`], { predicate: predicate.slice(1, -1) });
  }
  edits.verify();
  const tail = [`engine = InnoDB default charset = ${options.charset} collate = ${collation}`];
  const note = tableEdit ? tableEdit.comment && quoteText(tableEdit.comment, dialect) : comment;
  if (note) tail.push(`comment = ${string(note)}`);
  const text = createTable(title, { rows: parts, list, options: tail }).trimEnd();
  validateQuery(text, { readOnly: false, sqlMode: [] });
  return { text, generated, counter, structure };
}

module.exports = { mysqlCopy, changed };
