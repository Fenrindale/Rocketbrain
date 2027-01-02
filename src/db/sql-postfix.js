'use strict';

// SQL postfix templates in DataGrip 2026.3. Parse the statement without the key: a column, a table
// reference and an alias can end in the same letters, but only the expression can be cast.
const { parseSql, walk, LIMITS } = require('./sql-tree');
const { STYLE, freeAlias, initials, joinConditions, levelOf } = require('./sql-suggest');
const { sameName, writeName } = require('./sql-names');

const examples = {
  cast: "CAST('foo' as JSON)", from: 'select | from authors', join: 'select * from authors join | on |',
  afrom: 'select [c1 as a1, ...] from authors', cfrom: 'select [all columns] from authors'
};
const literal = text => text.replace(/[\\}$]/gu, '\\$&');
const choice = text => text.replace(/[\\,|]/gu, '\\$&');
// SQLite accepts KEY as a plain column name. DataGrip leaves it bare in a generated SELECT.
const write = name => sameName(name, 'key') ? name : writeName(name, 'sqlite');
const valid = name => typeof name === 'string' && name.length > 0 && name.length <= 1024 && !/[\0\r\n]/u.test(name);
const complete = table => Array.isArray(table.columns) && table.columns.length > 0 && table.columns.length <= 2000 &&
  !table.columnsTruncated && !table.unread && table.columns.every(c => valid(c.name));

function projected(columns, aliases) {
  const used = new Set();
  return columns.map(({ name }) => {
    if (!aliases) return write(name);
    const base = name.split(' ').map(initials).join(' ');
    let alias = base;
    for (let n = 2; used.has(alias); n++) alias = base + n;
    used.add(alias);
    return `${write(name)} as ${write(alias)}`;
  }).join(', ');
}

// The live SQLite outline uses table/referenced. Saved completion catalogs use referencedTable/referencedColumns.
function relations(source, target) {
  return (source.foreignKeys ?? []).filter(key => sameName(key.referencedTable ?? key.table, target.name))
    .map(key => ({ ...key, referencedTable: target.name, referencedColumns: key.referencedColumns ?? key.referenced ?? [] }))
    .filter(key => key.columns?.length && key.columns.every((part, i) => {
      const from = typeof part === 'string' ? part : part?.name;
      const to = typeof part === 'string' ? key.referencedColumns[i] : part?.referencedColumn;
      return valid(from) && valid(to) && source.columns.some(c => sameName(c.name, from)) && target.columns.some(c => sameName(c.name, to));
    }));
}

function joinTemplate(source, objects, schema, style) {
  const item = { table: source.name, alias: source.name, columns: source.columns ?? [] };
  const keys = [], loose = [], taken = new Set([source.name.toLowerCase()]);
  const prefix = levelOf(style, 'schema', 'join') === 'always' ? write(schema) + '.' : '';
  let budget = 200000;
  for (const target of objects) {
    if (target === source || !valid(target.name) || !complete(target)) continue;
    budget -= (1 + item.columns.length) * target.columns.length;
    if (budget < 0) break;
    const incoming = relations(target, source), outgoing = relations(source, target);
    const alias = style.joinAliases ? write(freeAlias(target.name, taken, style.customAliases)) : undefined;
    const add = (list, links, back, rules) => {
      for (const condition of joinConditions(item, { ...target, foreignKeys: links }, alias, write, { foreignKeys: back }, rules)) {
        list.push(`${write(target.name)}${alias ? ` ${alias}` : ''} on ${condition}`);
      }
    };
    if (incoming.length) add(keys, incoming, [], style);
    if (outgoing.length) add(keys, [], outgoing, { ...style, invertJoin: !style.invertJoin });
    if (!incoming.length && !outgoing.length && style.looseKeys) add(loose, [], [], style);
    if (keys.length >= 32) break;
  }
  const found = [...new Set([...keys, ...loose])].slice(0, 32);
  if (!found.length) return 'join $1 on $0';
  const selected = found.length === 1 ? literal(found[0]) : '${1|' + found.map(choice).join(',') + '|}';
  return `join$0 ${literal(prefix)}${selected}`;
}

function receiver(text, dot, end) {
  const sql = text.slice(0, dot) + ' '.repeat(end - dot) + text.slice(end);
  const parsed = parseSql(sql, { dialect: 'sqlite' });
  if (parsed.open) return;
  const statement = parsed.statements.find(s => s.start < dot && s.end >= dot);
  if (!statement || statement.tokens.length > 4096) return;
  let tree;
  try { tree = statement.tree; } catch (error) {
    // A long chain of operators can exceed the stack while SQL nodes acquire their parents.
    if (error instanceof RangeError) return;
    throw error;
  }
  if (!tree) return;
  let value;
  walk(tree, node => {
    if (node.start >= dot || node.end < dot || value) return false;
    if (node.end !== dot) return;
    const p = node.parent;
    if (p?.expression === node && p.kind === 'item' && !p.alias || p?.where === node ||
      p?.kind === 'set-column' && p.value === node || p?.kind === 'call' && p.items.includes(node)) value = node;
  });
  if (!value || value.kind === 'star' || /[\r\n]/u.test(text.slice(value.start, dot))) return;
  return value;
}

function postfixTemplates(text, end, { dialect, catalog, style, disabled = [] }) {
  if (dialect !== 'sqlite' || text.length > LIMITS.bytes || /[\p{L}\p{N}_$]/u.test(text[end] ?? '')) return [];
  const match = /\.([a-z]{0,5})$/u.exec(text.slice(Math.max(0, end - 6), end));
  if (!match) return [];
  const prefix = match[1], dot = end - match[0].length;
  const enabled = key => key.startsWith(prefix) && !disabled.includes(key);
  if (!Object.keys(examples).some(enabled)) return [];
  const value = receiver(text, dot, end);
  if (!value) return [];
  const rows = [], raw = text.slice(value.start, dot);
  const add = (key, start, body, suggest = false) => {
    if (enabled(key) && body.length <= 65536) rows.push({ key, prefix, start, behind: dot + 1, end, body, example: examples[key], suggest });
  };
  add('cast', value.start, `cast(${literal(raw)} as $0)`);

  // Only a single SELECT item with no existing FROM. Do not erase a projection, DISTINCT, or an inline comment.
  const select = value.parent?.parent;
  if (!catalog || catalog.dialect && catalog.dialect !== dialect || value.kind !== 'column' || value.parts.length > 2 || value.parent.kind !== 'item' ||
    select.kind !== 'select' || select.items.length !== 1 || select.end !== dot ||
    !/^\s+$/u.test(text.slice(select.token.end, value.start)) || select.parent?.body !== select) return rows;
  for (let outer = select.parent; outer; outer = outer.parent) if (outer.with) return rows;
  const schema = catalog.database || 'main';
  if (!valid(schema) || value.parts.length === 2 && !sameName(value.parts[0].value, schema)) return rows;
  const objects = [...catalog.tables ?? [], ...catalog.views ?? []];
  const matches = objects.filter(o => sameName(o.name, value.parts.at(-1).value));
  if (matches.length !== 1 || !valid(matches[0].name)) return rows;
  const table = matches[0], columns = table.columns ?? [];
  const newline = select.parent.parent ? ' ' : '\n', from = `${newline}from ${literal(raw)}`;
  add('from', select.start, `select $0${from}`);
  if (!complete(table)) return rows;
  if (enabled('join') && objects.length <= 2000) {
    const join = joinTemplate(table, objects, schema, { ...STYLE, ...style });
    add('join', select.start, `select *${from}${newline === ' ' ? ' ' : '\n         '}${join}`, join === 'join $1 on $0');
  }
  for (const key of ['afrom', 'cfrom']) if (enabled(key)) add(key, select.start, `select ${literal(projected(columns, key === 'afrom'))}${from}`);
  return rows;
}

module.exports = { postfixTemplates };
