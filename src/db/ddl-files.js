'use strict';

const { parseSql } = require('./sql-tree');
const { Names } = require('./sql-intentions');

// The tables, views, routines, sequences and types that SQL files make, for a DDL data source (docs/desktop-04820-ddl-data-source.md). The files are read as a
// person would: a statement that says nothing about one of these, or one that cannot be read, is passed over.

const DEFAULT_SCHEMA = { sqlite: 'main', postgresql: 'public', cockroachdb: 'public', mssql: 'dbo', sqlserver: 'dbo' };
const TYPE_ENDS = new Set(('CONSTRAINT NOT NULL DEFAULT PRIMARY UNIQUE REFERENCES CHECK COLLATE GENERATED AS AUTO_INCREMENT AUTOINCREMENT IDENTITY COMMENT ON KEY CHARACTER ' +
  'CHARSET INVISIBLE VISIBLE HIDDEN STORED VIRTUAL PERSISTENT ENCODE SPARSE ROWGUIDCOL DEFERRABLE INITIALLY ENABLE DISABLE').split(' '));
const KINDS = new Set(['TABLE', 'VIEW', 'INDEX', 'TRIGGER', 'FUNCTION', 'PROCEDURE', 'SEQUENCE', 'SCHEMA', 'DATABASE', 'TYPE', 'PACKAGE', 'EVENT', 'DOMAIN', 'SYNONYM', 'EXTENSION', 'ROLE', 'USER']);
// What has no rows of its own below it: the list of a schema it stands in.
const LISTED = { FUNCTION: 'routines', PROCEDURE: 'routines', PACKAGE: 'packages', SEQUENCE: 'sequences', TYPE: 'types', DOMAIN: 'types', SYNONYM: 'synonyms' };
const RETURN_ENDS = new Set('LANGUAGE AS IS BEGIN DETERMINISTIC NOT CONTAINS NO READS MODIFIES SQL COMMENT RETURN IMMUTABLE STABLE VOLATILE STRICT CALLED SECURITY PARALLEL COST ROWS WINDOW SET PIPELINED RESULT_CACHE AUTHID WITH'.split(' '));
const WITH_BODY = new Set(['TRIGGER', 'FUNCTION', 'PROCEDURE', 'PACKAGE', 'EVENT']);
const fold = name => String(name).toLowerCase();

/** The statements of a file as lists of tokens. `;` ends one, and so do a DELIMITER of the mysql client, GO and a line with only `/`. */
function statementsOf(text, dialect) {
  const mysql = ['mysql', 'mariadb'].includes(dialect), found = [];
  let tokens = [], delimiter = ';', depth = 0, body = 0;
  const end = () => { if (tokens.length) found.push(tokens); tokens = []; depth = 0; body = 0; };
  const alone = (from, to) => /(?:^|\n)[ \t]*$/u.test(text.slice(Math.max(0, from - 200), from)) && /^[ \t]*(?:\r?\n|$)/u.test(text.slice(to, to + 200));
  const add = (kind, start, stop, more) => tokens.push({ kind, start, end: stop, depth, ...more });
  for (let at = 0; at < text.length;) {
    const rest = text.slice(at, at + 160), c = text[at];
    const blank = /^\s+/u.exec(rest);
    if (blank) { at += blank[0].length; continue; }
    if (delimiter !== ';' && text.startsWith(delimiter, at)) { at += delimiter.length; end(); continue; }
    if (text.startsWith('--', at) || mysql && c === '#') { const line = text.indexOf('\n', at); at = line < 0 ? text.length : line; continue; }
    // mysqldump keeps statements for newer servers in comments that begin with an exclamation mark.
    if (text.startsWith('/*!', at)) { at += /^\/\*!\d*/u.exec(rest)[0].length; continue; }
    if (text.startsWith('*/', at)) { at += 2; continue; }
    if (text.startsWith('/*', at)) { const close = text.indexOf('*/', at + 2); at = close < 0 ? text.length : close + 2; continue; }
    if (c === "'") {
      let stop = at + 1;
      while (stop < text.length && (text[stop] !== "'" || text[stop + 1] === "'")) stop += text[stop] === "'" || mysql && text[stop] === '\\' ? 2 : 1;
      add('string', at, Math.min(stop + 1, text.length)); at = stop + 1; continue;
    }
    if (c === '"' || c === '`' || c === '[' && /^\[[^\]\n]+\]/u.test(rest)) {
      const close = c === '[' ? ']' : c;
      let stop = at + 1;
      while (stop < text.length && (text[stop] !== close || text[stop + 1] === close)) stop += text[stop] === close ? 2 : 1;
      add('name', at, Math.min(stop + 1, text.length), { name: text.slice(at + 1, stop).replaceAll(close + close, close) }); at = stop + 1; continue;
    }
    const dollar = !mysql && /^\$[A-Za-z_\d]*\$/u.exec(rest);
    if (dollar) { const close = text.indexOf(dollar[0], at + dollar[0].length), stop = close < 0 ? text.length : close + dollar[0].length; add('string', at, stop); at = stop; continue; }
    const word = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(rest);
    if (word) {
      const upper = word[0].toUpperCase(), stop = at + word[0].length;
      if (!tokens.length && upper === 'DELIMITER') {
        const line = /^[ \t]+(\S+)/u.exec(text.slice(stop, stop + 80));
        if (line) { delimiter = line[1]; const next = text.indexOf('\n', stop); at = next < 0 ? text.length : next; continue; }
      }
      if (upper === 'GO' && alone(at, stop)) { end(); at = stop; continue; }
      add('word', at, stop, { name: word[0], upper });
      const made = tokens[0].upper === 'CREATE' && tokens.find(token => token.kind === 'word' && KINDS.has(token.upper))?.upper;
      if (made && WITH_BODY.has(made)) {
        const after = /^\s+(IF|LOOP|WHILE|REPEAT|FOR)\b/iu.test(text.slice(stop, stop + 20));
        if (upper === 'BEGIN' || upper === 'CASE' && tokens.at(-2)?.upper !== 'END') body++;
        else if (upper === 'END' && !after) body = Math.max(0, body - 1);
      }
      at = stop; continue;
    }
    const number = /^\d[\w.]*/u.exec(rest);
    if (number) { add('number', at, at + number[0].length); at += number[0].length; continue; }
    if (c === '/' && alone(at, at + 1)) { end(); at++; continue; }
    if (c === ';' && delimiter === ';' && !body) { end(); at++; continue; }
    if (c === ')') depth = Math.max(0, depth - 1);
    add('mark', at, at + 1, { mark: c });
    if (c === '(') depth++;
    at++;
  }
  end();
  return found;
}

const is = (token, ...words) => token?.kind === 'word' && words.includes(token.upper);
const named = token => token?.kind === 'word' || token?.kind === 'name';
/** A name with what stands before it: { name, schema?, next }. */
function nameAt(tokens, at) {
  if (!named(tokens[at])) return undefined;
  const parts = [tokens[at].name];
  while (tokens[at + 1]?.mark === '.' && named(tokens[at + 2])) { at += 2; parts.push(tokens[at].name); }
  return { name: parts.at(-1), schema: parts.at(-2), qualifier: parts.at(-3), start: tokens[at].start, next: at + 1 };
}
/** The tokens in the parentheses that open at `at`, and the place after them. */
function group(tokens, at) {
  if (tokens[at]?.mark !== '(') return undefined;
  const { depth } = tokens[at];
  let end = at + 1;
  while (end < tokens.length && !(tokens[end].mark === ')' && tokens[end].depth === depth)) end++;
  return { inside: tokens.slice(at + 1, end), next: end + 1 };
}
function parts(tokens) {
  const found = [[]], depth = tokens[0]?.depth;
  for (const token of tokens) if (token.mark === ',' && token.depth === depth) found.push([]); else found.at(-1).push(token);
  return found.filter(part => part.length);
}
const columnsOf = inside => parts(inside).map(part => part[0]).filter(named).map(token => token.name);
// CHARACTER is a type of its own, as in `character varying(40)`, but not before SET.
const endsType = (token, next) => is(token, ...TYPE_ENDS) && !(token.upper === 'CHARACTER' && !is(next, 'SET'));
/** The place after the value of a DEFAULT that begins at `at`: a sign, a name, a call or something in parentheses, and what it is cast to. */
function valueEnd(tokens, at) {
  let end = at;
  if (['+', '-'].includes(tokens[end]?.mark)) end++;
  if (tokens[end]?.mark !== '(') end++;
  while (tokens[end]?.mark === '.' && named(tokens[end + 1])) end += 2;
  end = group(tokens, end)?.next ?? end;
  while (tokens[end]?.mark === ':' && tokens[end + 1]?.mark === ':') {
    end += 2;
    while (end < tokens.length && tokens[end].mark !== ':' && !endsType(tokens[end], tokens[end + 1])) end = group(tokens, end)?.next ?? end + 1;
  }
  return Math.min(end, tokens.length);
}
const skipIf = (tokens, at) => is(tokens[at], 'IF') ? at + (is(tokens[at + 1], 'NOT') ? 3 : 2) : at;

function createReader(text, file, outline, state) {
  const slice = tokens => tokens.length ? text.slice(tokens[0].start, tokens.at(-1).end).replace(/\s+/gu, ' ') : '';
  // A type as it is written, without the quotes of SQL Server around its name.
  const typeOf = tokens => tokens.map((token, at) => (at && token.start > tokens[at - 1].end ? ' ' : '') + (token.kind === 'name' ? token.name : text.slice(token.start, token.end))).join('')
    .replace(/ ?([(,)]) ?/gu, '$1').replace(/\)(?=\w)/gu, ') ');
  // An index can be on an expression; the length of a MySQL prefix is left out.
  const indexed = inside => parts(inside).flatMap(part => part[1]?.mark === '(' && part[2]?.kind !== 'number' ? [slice(part)] : named(part[0]) ? [part[0].name] : [slice(part)]);
  const schemaOf = name => {
    const wanted = name ?? state.schema;
    let found = outline.find(schema => fold(schema.name) === fold(wanted));
    if (!found) outline.push(found = { name: wanted, objects: [] });
    return found;
  };
  const find = (target, kinds = ['table']) => {
    const inside = object => kinds.includes(object.kind) && fold(object.name) === fold(target.name);
    return (target.schema === undefined ? [schemaOf()] : [schemaOf(target.schema)]).flatMap(schema => schema.objects).find(inside);
  };
  const put = (target, object) => {
    const schema = schemaOf(target.schema);
    schema.objects = [...schema.objects.filter(other => fold(other.name) !== fold(target.name)), Object.assign(object, { name: target.name, at: { file, offset: target.start } })];
  };
  /** A routine, a sequence, a type and the like. Two routines of one name stay when they take something else, where the engine has that, and a function beside a procedure stays in MySQL, MariaDB and the like. */
  const list = (target, key, entry) => {
    const schema = schemaOf(target.schema), sign = item => key !== 'routines' ? fold(item.name) : `${/postgres|cockroach|oracle/u.test(state.dialect) ? '' : `${item.type} `}${fold(item.name)}${/postgres|cockroach|hsqldb/u.test(state.dialect) ? `(${item.takes ?? ''})` : ''}`, made = { name: target.name, ...entry, at: { file, offset: target.start } };
    schema[key] = [...(schema[key] ?? []).filter(other => sign(other) !== sign(made)), made];
  };
  /** What a routine takes and answers, as it is written: `(a int, b text): int`. */
  function routine(kind, tokens, target) {
    const taken = group(tokens, target.next), takes = taken ? parts(taken.inside).map(typeOf).join(', ') : '', at = tokens.findIndex((token, place) => place >= (taken?.next ?? target.next) && token.depth === 0 && is(token, 'RETURNS', 'RETURN'));
    let end = at + 1; while (at >= 0 && end < tokens.length && !(tokens[end].depth === 0 && tokens[end].kind === 'word' && RETURN_ENDS.has(tokens[end].upper)) && tokens[end].kind !== 'string') end++;
    const answer = kind === 'FUNCTION' && at >= 0 ? typeOf(tokens.slice(at + 1, end)) : '', words = `(${takes})${answer && `: ${answer}`}`;
    return { type: kind, takes, detail: words.length > 160 ? `${words.slice(0, 157)}...` : words };
  }
  function references(tokens, at) {
    const target = nameAt(tokens, at), columns = target && group(tokens, target.next);
    return target && { table: target.name, referenced: columns ? columnsOf(columns.inside) : [], next: columns?.next ?? target.next };
  }
  const mark = (table, names, flag) => { for (const column of table.columns) if (names.some(name => fold(name) === fold(column.name))) column[flag] = true; };
  /** A key, foreign key, check or index of a table. False when the tokens are a column. */
  function constraint(table, tokens, quotedFirst) {
    let at = 0, name;
    if (is(tokens[0], 'CONSTRAINT')) { at = 1; if (named(tokens[1]) && !is(tokens[1], 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK')) { name = tokens[1].name; at = 2; } }
    else if (quotedFirst) return false;
    const [first, second] = [tokens[at], tokens[at + 1]];
    const listed = from => { for (let place = from; place < tokens.length; place++) if (tokens[place].mark === '(') return group(tokens, place); return undefined; };
    const called = from => named(tokens[from]) && !is(tokens[from], 'KEY', 'INDEX', 'USING', 'NONCLUSTERED', 'CLUSTERED') ? tokens[from].name : undefined;
    if (is(first, 'PRIMARY') && is(second, 'KEY')) {
      const columns = columnsOf(listed(at + 2)?.inside ?? []);
      table.keys.push({ name, columns, primary: true }); mark(table, columns, 'primaryKey');
    } else if (is(first, 'FOREIGN') && is(second, 'KEY')) {
      const columns = listed(at + 2), to = tokens.findIndex(token => is(token, 'REFERENCES')), target = to > 0 && references(tokens, to + 1);
      if (!columns || !target) return true;
      const own = columnsOf(columns.inside);
      table.foreignKeys.push({ name: name ?? called(at + 2), columns: own, table: target.table, referenced: target.referenced }); mark(table, own, 'foreignKey');
    } else if (is(first, 'UNIQUE')) {
      const word = is(second, 'KEY', 'INDEX') ? at + 2 : at + 1, columns = listed(at + 1);
      if (!columns) return at > 0;
      table.keys.push({ name: name ?? called(word), columns: columnsOf(columns.inside) });
    } else if (is(first, 'CHECK')) {
      const inside = group(tokens, at + 1);
      if (!inside) return at > 0;
      table.checks.push({ name, text: slice(inside.inside) });
    } else if (is(first, 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL') && (tokens[at + 1]?.mark === '(' || tokens.some(token => token.mark === '(' && token.depth === first.depth) && !isType(tokens, at + 1))) {
      const word = is(second, 'KEY', 'INDEX') ? at + 2 : at + 1;
      table.indexes.push({ name: called(word), columns: indexed(listed(at + 1)?.inside ?? []), unique: false });
    } else if (is(first, 'EXCLUDE', 'LIKE', 'PERIOD')) return true;
    else return at > 0;
    return true;
  }
  // `key varchar(20)` is a column called key; `key by_name (name)` an index.
  const isType = (tokens, at) => is(tokens[at], 'VARCHAR', 'CHAR', 'INT', 'INTEGER', 'BIGINT', 'TEXT', 'DECIMAL', 'NUMERIC', 'DATE', 'DATETIME', 'TIMESTAMP', 'BLOB', 'NVARCHAR', 'VARCHAR2', 'NUMBER', 'BOOLEAN');
  function column(table, tokens) {
    if (!named(tokens[0])) return;
    let end = 1;
    while (end < tokens.length && !(tokens[end].depth === tokens[0].depth && endsType(tokens[end], tokens[end + 1]))) end++;
    const made = { name: tokens[0].name, type: typeOf(tokens.slice(1, end)), at: { file, offset: tokens[0].start } }, own = [made.name];
    let name;
    for (let at = end; at < tokens.length; at++) {
      const token = tokens[at], next = tokens[at + 1];
      if (token.depth !== tokens[0].depth) continue;
      if (is(token, 'CONSTRAINT') && named(next)) { name = next.name; at++; continue; }
      if (is(token, 'NOT') && is(next, 'NULL')) { made.nullable = false; at++; }
      else if (is(token, 'PRIMARY')) { made.primaryKey = true; table.keys.push({ name, columns: own, primary: true }); at += is(next, 'KEY') ? 1 : 0; }
      else if (is(token, 'UNIQUE')) { table.keys.push({ name, columns: own }); at += is(next, 'KEY') ? 1 : 0; }
      else if (is(token, 'AUTO_INCREMENT', 'AUTOINCREMENT', 'IDENTITY')) made.autoIncrement = true;
      else if (is(token, 'CHECK')) { const inside = group(tokens, at + 1); if (inside) { table.checks.push({ name, text: slice(inside.inside) }); at = inside.next - 1; } }
      else if (is(token, 'REFERENCES')) { const target = references(tokens, at + 1); if (target) { made.foreignKey = true; table.foreignKeys.push({ name, columns: own, table: target.table, referenced: target.referenced }); at = target.next - 1; } }
      else if (is(token, 'DEFAULT') && !is(tokens[at - 1], 'BY')) {
        const stop = valueEnd(tokens, at + 1);
        made.defaultValue = slice(tokens.slice(at + 1, stop)); at = stop - 1;
      } else continue;
      name = undefined;
    }
    table.columns = [...table.columns.filter(other => fold(other.name) !== fold(made.name)), made];
  }
  const item = (table, tokens) => { if (tokens[0].kind === 'name' || isType(tokens, 1) || !constraint(table, tokens)) column(table, tokens); };
  /** The numbers of parts without a name. */
  const number = table => { for (const list of [table.keys, table.foreignKeys, table.checks, table.indexes]) list.forEach((part, at) => { if (part.name === undefined) part.number = at + 1; }); };

  const nameOfColumn = entry => { const alias = entry.alias?.value ?? entry.alias?.name, last = entry.expression?.kind === 'column' ? entry.expression.parts?.at(-1)?.value : undefined, found = alias ?? last; return found ? String(found).replace(/^(["`[])(.*)["`\]]$/u, '$2') : undefined; };
  /** The columns of the query of a view. What its * stands for is told when all files were read, as a table can be made or changed behind it. */
  function viewColumns(tokens, view) {
    const as = tokens.findIndex(token => is(token, 'AS'));
    if (as < 0) return [];
    try {
      const sql = text.slice(tokens[as + 1].start, tokens.at(-1).end), tree = parseSql(sql, { dialect: state.dialect === 'mariadb' ? 'mysql' : state.dialect }).statements[0]?.tree;
      let query = tree;
      while (query && query.kind !== 'select') query = query.body ?? query.left ?? query.selects?.[0] ?? (query.kind === 'query' || query.kind === 'set' ? Object.values(query).find(value => ['select', 'set', 'query'].includes(value?.kind)) ?? Object.values(query).find(value => Array.isArray(value) && value[0]?.kind === 'select')?.[0] : undefined);
      if ((query?.items ?? []).some(({ expression }) => expression?.kind === 'star')) {
        const { schema } = state; view.unread = true;
        state.stars.push(lookup => {
          const names = new Names(lookup(schema)), known = query.items.map(entry => entry.expression.kind === 'star' ? names.star(entry.expression, query)?.map(column => ({ name: column.name })) : [nameOfColumn(entry)].filter(Boolean).map(name => ({ name })));
          if (known.some(part => !part)) return false; view.columns = known.flat(); delete view.unread; return true;
        });
      }
      return (query?.items ?? []).map(nameOfColumn).filter(Boolean).map(name => ({ name }));
    } catch { return []; }
  }

  /** Reads one statement. The answer is false when the table it is about was not made yet. */
  return function statement(tokens) {
    if (is(tokens[0], 'COMMENT') && is(tokens[1], 'ON') && (is(tokens[2], 'TABLE', 'COLUMN', 'VIEW') || is(tokens[2], 'MATERIALIZED') && is(tokens[3], 'VIEW'))) {
      const target = nameAt(tokens, is(tokens[2], 'MATERIALIZED') ? 4 : 3), column = is(tokens[2], 'COLUMN');
      if (!target || !is(tokens[target.next], 'IS') || column && !target.schema) return;
      const owner = column ? { name: target.schema, schema: target.qualifier } : target;
      const table = find(owner, ['table', 'view', 'materialized view']);
      if (!table) return false;
      const entry = column ? table.columns.find(item => fold(item.name) === fold(target.name)) : table;
      if (!entry) return;
      const escaped = is(tokens[target.next + 1], 'E'), value = tokens[target.next + (escaped ? 2 : 1)];
      if (is(value, 'NULL')) delete entry.comment;
      else if (value?.kind === 'string' && text[value.start] === "'" && text[value.end - 1] === "'") {
        const literal = text.slice(value.start + 1, value.end - 1).replaceAll("''", "'");
        entry.comment = escaped ? literal.replaceAll('\\\\', '\\') : literal;
      }
      return;
    }
    if (is(tokens[0], 'USE') && named(tokens[1])) { state.schema = tokens[1].name; return; }
    if (is(tokens[0], 'SET') && is(tokens[1], 'SEARCH_PATH')) { const first = tokens.slice(2).find(token => named(token) && !is(token, 'TO')); if (first) state.schema = first.name; return; }
    if (is(tokens[0], 'DROP') && Object.hasOwn(LISTED, tokens[1]?.upper ?? '')) {
      const target = nameAt(tokens, skipIf(tokens, 2)), key = LISTED[tokens[1].upper], schema = target && schemaOf(target.schema), taken = target && group(tokens, target.next);
      // Of several functions of one name the one with these arguments goes. Their names may be left out, so without a fit none does.
      if (schema?.[key]) { const same = schema[key].filter(item => fold(item.name) === fold(target.name) && (key !== 'routines' || item.type === tokens[1].upper)), takes = taken && parts(taken.inside).map(typeOf).join(', '), gone = same.length > 1 && taken ? same.filter(item => item.takes === takes) : same; schema[key] = schema[key].filter(item => !gone.includes(item)); }
      return;
    }
    if (is(tokens[0], 'DROP') && is(tokens[1], 'TABLE', 'VIEW', 'MATERIALIZED')) {
      const target = nameAt(tokens, skipIf(tokens, is(tokens[1], 'MATERIALIZED') ? 3 : 2));
      if (target) { const schema = schemaOf(target.schema); schema.objects = schema.objects.filter(object => fold(object.name) !== fold(target.name)); }
      return;
    }
    if (is(tokens[0], 'ALTER') && is(tokens[1], 'TABLE')) {
      let at = skipIf(tokens, 2);
      if (is(tokens[at], 'ONLY')) at++;
      const target = nameAt(tokens, at), table = target && find(target);
      if (!table) return !target;
      for (const action of parts(tokens.slice(target.next))) {
        if (is(action[0], 'ADD')) {
          const rest = action.slice(skipIf(action, is(action[1], 'COLUMN') ? 2 : 1)), many = group(rest, 0);
          for (const part of many ? parts(many.inside) : [rest]) if (part.length) item(table, part);
        } else if (is(action[0], 'DROP') && is(action[1], 'COLUMN')) { const gone = action[skipIf(action, 2)]; table.columns = table.columns.filter(entry => fold(entry.name) !== fold(gone?.name)); }
        else if (is(action[0], 'RENAME') && is(action[1], 'TO')) { const next = nameAt(action, 2); if (next) table.name = next.name; }
      }
      number(table);
      return;
    }
    if (!is(tokens[0], 'CREATE')) return;
    const at = tokens.findIndex(token => token.depth === 0 && token.kind === 'word' && KINDS.has(token.upper));
    if (at < 0) return;
    const kind = tokens[at].upper, target = nameAt(tokens, skipIf(tokens, at + 1));
    // The body of a package or of a type belongs to what is there already.
    if (!target || is(tokens[at + 1], 'BODY') && ['PACKAGE', 'TYPE'].includes(kind) && named(tokens[at + 2])) return;
    if (Object.hasOwn(LISTED, kind)) { list(target, LISTED[kind], LISTED[kind] === 'routines' ? routine(kind, tokens, target) : kind === 'DOMAIN' ? { type: 'domain' } : kind === 'TYPE' && tokens.slice(target.next, target.next + 2).some(token => is(token, 'ENUM')) ? { type: 'enum' } : {}); return; }
    if (kind === 'SCHEMA' || kind === 'DATABASE') { schemaOf(target.name); return; }
    if (kind === 'TABLE') {
      const table = { kind: tokens.slice(0, at).some(token => is(token, 'VIRTUAL')) ? 'virtual table' : 'table', columns: [], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] }, inside = group(tokens, target.next);
      if (inside) for (const part of parts(inside.inside)) item(table, part);
      // The names of a key can come before its columns.
      for (const key of table.keys) if (key.primary) mark(table, key.columns, 'primaryKey');
      for (const key of table.foreignKeys) mark(table, key.columns, 'foreignKey');
      number(table); put(target, table);
    } else if (kind === 'VIEW') {
      const listed = group(tokens, target.next), view = { kind: tokens.slice(0, at).some(token => is(token, 'MATERIALIZED')) ? 'materialized view' : 'view', columns: [] };
      view.columns = listed ? columnsOf(listed.inside).map(name => ({ name })) : viewColumns(tokens.slice(target.next), view);
      put(target, view);
    } else if (kind === 'INDEX') {
      const on = tokens.findIndex(token => is(token, 'ON')), owner = on > 0 && nameAt(tokens, is(tokens[on + 1], 'ONLY') ? on + 2 : on + 1), table = owner && find(owner, ['table', 'materialized view']);
      if (!table) return !owner;
      let place = owner.next;
      while (place < tokens.length && tokens[place].mark !== '(') place++;
      (table.indexes ??= []).push({ name: target.name === tokens[on]?.name ? undefined : target.name, columns: indexed(group(tokens, place)?.inside ?? []), unique: tokens.slice(0, at).some(token => is(token, 'UNIQUE')) });
      if (table.kind === 'table') number(table);
    } else if (kind === 'TRIGGER') {
      const on = tokens.findIndex(token => is(token, 'ON')), owner = on > 0 && nameAt(tokens, on + 1), table = owner && find(owner, ['table', 'view']);
      if (!table) return !owner;
      const words = tokens.slice(target.next, on), when = words.filter(token => is(token, 'BEFORE', 'AFTER', 'INSTEAD')).map(token => token.upper === 'INSTEAD' ? 'INSTEAD OF' : token.upper)[0];
      (table.triggers ??= []).push({ name: target.name, event: words.filter(token => is(token, 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')).map(token => token.upper).join(' OR '), when, at: { file, offset: target.start } });
    }
  };
}

/**
 * What the files make, in the order they are given: { schemas: [{ name, objects, routines?, packages?, sequences?, types?, synonyms? }] } as Database Explorer shows a data source. Every
 * object and every column of a table has `at`: { file, offset } of its name. A view of which some columns cannot be told is `unread`. A name without a schema goes to the schema of a USE or SET search_path before it, or to
 * the one the dialect starts in.
 */
function readDdl(files, { dialect } = {}) {
  const outline = [], start = DEFAULT_SCHEMA[String(dialect ?? '').toLowerCase()] ?? 'default';
  const state = { dialect: String(dialect ?? '').toLowerCase(), schema: start, stars: [] };
  // An index, a trigger or a change can stand in a file before the one with its table: it is read again after all files.
  const waiting = [], attempt = (read, tokens) => { try { return read(tokens) !== false; } catch { return true; /* What cannot be read is passed over. */ } };
  for (const { file, text } of files) {
    state.schema = start;
    const read = createReader(text, file, outline, state);
    for (const tokens of statementsOf(text, state.dialect)) if (!attempt(read, tokens)) waiting.push([read, tokens, state.schema]);
  }
  for (const [read, tokens, schema] of waiting) { state.schema = schema; attempt(read, tokens); }
  const lookup = own => parts => {
    const name = parts.at(-1).value, schema = parts.at(-2)?.value, found = (schema === undefined ? [outline.find(item => fold(item.name) === fold(own))] : outline.filter(item => fold(item.name) === fold(schema))).flatMap(item => item?.objects ?? []).find(object => fold(object.name) === fold(name));
    return found && !found.unread && found.columns.length ? { columns: found.columns.map(column => column.name) } : undefined;
  };
  // A view can read another one whose columns are known only after it.
  for (let left = state.stars, before; left.length && left.length !== before;) { before = left.length; left = left.filter(tell => { try { return !tell(lookup); } catch { return false; } }); }
  return { schemas: outline.filter(schema => schema.objects.length || schema.name !== start || Object.values(LISTED).some(key => schema[key]?.length)) };
}

/** The statement around a place of a file, as it is written there. */
function statementText(text, offset, dialect) {
  const own = statementsOf(text, dialect).find(tokens => tokens[0].start <= offset && offset < tokens.at(-1).end);
  return own && `${text.slice(own[0].start, own.at(-1).end)};`;
}

module.exports = { readDdl, statementText };
