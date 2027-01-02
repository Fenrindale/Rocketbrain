'use strict';

// What Alt+Enter offers for the SQL statement at the caret. Only the parts that change are edited; the rest of the text stays as written.
// An edit may hold NAME, the place of a new name that the user can type over, and CARET, where the caret goes.
const { parseSql, childrenOf, walk, mysqlLike } = require('./sql-tree');
const { plainName, quoteName, writeName, sameName } = require('./sql-names');
const { realPairs } = require('./virtual-objects');

const NAME = '\u0001', CARET = '\u0002', LINE = 120;
const MIRROR = { '>': '<', '<': '>', '>=': '<=', '<=': '>=' };
const AGGREGATES = new Set('COUNT SUM AVG MIN MAX GROUP_CONCAT STRING_AGG ARRAY_AGG LISTAGG JSON_AGG JSON_ARRAYAGG JSON_OBJECTAGG STD STDDEV STDDEV_POP STDDEV_SAMP VARIANCE VAR_POP VAR_SAMP BIT_AND BIT_OR BIT_XOR MEDIAN'.split(' '));
const SAME_EITHER_WAY = new Set(['=', '<>', '!=', '<=>', '<', '>', '<=', '>=', '+', '*', 'AND', 'OR']);
const FLIPPED = new Set([...SAME_EITHER_WAY, '-', '/', '%', 'DIV', 'MOD', '||', 'XOR', 'LIKE', 'ILIKE', 'RLIKE', 'REGEXP', '&', '|', '^']);

const touches = (token, caret) => !!token && token.start <= caret && caret <= token.end;
const inside = (node, caret) => node.start <= caret && caret <= node.end;
const lastOf = list => list[list.length - 1];

// The nodes from the statement down to the smallest one at the caret.
function pathAt(tree, caret) {
  const path = [tree];
  for (;;) { const next = childrenOf(lastOf(path)).find(child => inside(child, caret)); if (!next) return path; path.push(next); }
}

function aggregates(node) {
  let found = false;
  walk(node, item => { if (item.kind === 'subquery') return false; if (item.kind === 'call' && item.parts.length === 1 && AGGREGATES.has(item.parts[0].upper) && !item.over) found = true; return !found; });
  return found;
}
function windows(node) { let found = false; walk(node, item => { if (item.kind === 'subquery') return false; if (item.kind === 'call' && item.over) found = true; return !found; }); return found; }

// Tables with their columns: those the script itself creates first, then those of the data source.
function knownTables(statements, catalog) {
  const tables = [];
  for (const statement of statements) {
    if (statement.tokens[0].upper !== 'CREATE' || statement.tree?.kind !== 'create-table' || !statement.tree.columns?.length) continue;
    const { parts } = statement.tree.target;
    tables.push({ name: lastOf(parts).value, schema: parts.length > 1 ? parts[parts.length - 2].value : undefined, columns: statement.tree.columns.map(token => token.value), script: true });
  }
  for (const item of [...catalog?.tables ?? [], ...catalog?.views ?? []]) if (item?.name && item.columns?.length) tables.push({ name: item.name, schema: item.schema ?? catalog.database, columns: item.columns.map(column => column.name) });
  return parts => {
    const name = lastOf(parts).value, schema = parts.length > 1 ? parts[parts.length - 2].value : undefined;
    let found = tables.filter(table => sameName(table.name, name) && (!schema || !table.schema || sameName(table.schema, schema)));
    if (found.some(table => table.script)) found = found.filter(table => table.script);
    if (found.length > 1 && catalog?.database) { const own = found.filter(table => table.schema && sameName(table.schema, catalog.database)); if (own.length) found = own; }
    return found.length === 1 || found.length && found[0].script ? found[0] : undefined;
  };
}

class Names {
  constructor(lookup) { this.lookup = lookup; }

  relations(...froms) {
    const found = [], add = node => {
      if (node.kind === 'join') { add(node.left); add(node.right); } else if (node.kind === 'nested') add(node.inner);
      else found.push({ node, label: node.alias?.value ?? (node.parts && lastOf(node.parts).value), token: node.alias ?? (node.parts && lastOf(node.parts)) });
    };
    for (const from of froms) for (const item of from?.items ?? []) add(item);
    return found;
  }

  // The tables a place can name, the nearest query first.
  scopes(node) {
    const found = [];
    for (let before = node, at = node.parent; at; before = at, at = at.parent) {
      if (at.kind === 'select') found.push(this.relations(at.from));
      else if (at.kind === 'query' && before !== at.body && before !== at.with && at.body.kind === 'select') found.push(this.relations(at.body.from));
      else if (at.kind === 'update') found.push(this.relations(at.target, at.from));
      else if (at.kind === 'delete') found.push(this.relations(at.target));
      else if (at.kind === 'insert' && at.columns?.includes(before)) found.push([{ node: at.target, label: lastOf(at.target.parts).value, token: lastOf(at.target.parts) }]);
    }
    return found;
  }

  cte(node) {
    if (node.kind !== 'table' || node.parts.length !== 1) return undefined;
    const name = node.parts[0].value;
    for (let before = node, at = node.parent; at; before = at, at = at.parent) {
      if (at.kind === 'with') { const place = at.items.indexOf(before), own = at.items.slice(0, at.recursive ? place + 1 : place).findLast(item => sameName(item.name.value, name)); if (own) return own; }
      else if (at.with && at.with !== before) { const own = at.with.items.find(item => sameName(item.name.value, name)); if (own) return own; }
    }
    return undefined;
  }

  // The column names of a table in a FROM, or null when they are not known.
  columns(relation, depth = 0) {
    const { node } = relation; if (depth > 12) return null;
    if (node.columns) return node.columns.map(token => token.value);
    if (node.kind === 'derived') return this.queryColumns(node.query, depth + 1);
    if (node.kind !== 'table') return null;
    const cte = this.cte(node); if (cte) return cte.columns?.map(token => token.value) ?? this.queryColumns(cte.query, depth + 1);
    return this.lookup(node.parts)?.columns ?? null;
  }
  queryColumns(query, depth) {
    let body = query.body; while (body.kind === 'set' || body.kind === 'group') body = body.kind === 'set' ? body.left : body.query.body;
    if (body.kind !== 'select') return null;
    const found = [];
    for (const item of body.items) {
      const { expression, alias } = item;
      if (expression.kind === 'star') { const stars = this.star(expression, body, depth); if (!stars) return null; found.push(...stars.map(column => column.name)); }
      else if (alias) found.push(alias.value); else if (expression.kind === 'column') found.push(lastOf(expression.parts).value); else return null;
    }
    return found;
  }
  // What a * stands for, in the order of the database: shared columns of USING and NATURAL JOIN come once and first.
  star(star, select, depth = 0) {
    const all = this.relations(select.from), own = star.parts.length ? all.filter(relation => relation.label && sameName(relation.label, lastOf(star.parts).value)) : all;
    if (!own.length) return null;
    const lists = new Map(own.map(relation => [relation.node, this.columns(relation, depth)])); if ([...lists.values()].some(list => !list)) return null;
    if (star.parts.length) return lists.get(own[0].node).map(name => ({ name, relation: own[0] }));
    const read = node => {
      if (node.kind === 'nested') return read(node.inner);
      if (node.kind !== 'join') { const relation = own.find(item => item.node === node); return lists.get(node).map(name => ({ name, relation })); }
      const left = read(node.left), right = read(node.right), shared = node.using ? node.using.map(token => token.value) : node.natural ? left.filter(a => right.some(b => sameName(a.name, b.name))).map(a => a.name) : [];
      const merged = list => list.filter(column => !shared.some(name => sameName(name, column.name))), first = (node.tokens.some(token => token.upper === 'RIGHT') ? right : left);
      return [...shared.map(name => ({ ...first.find(column => sameName(column.name, name)) ?? { name }, name, merged: true })), ...merged(left), ...merged(right)];
    };
    return select.from.items.flatMap(read);
  }

  // The table a qualifier names.
  qualifier(node) {
    const name = node.parts[node.kind === 'star' ? node.parts.length - 1 : node.parts.length - 2]?.value; if (name === undefined) return undefined;
    for (const scope of this.scopes(node)) { const own = scope.find(relation => relation.label && sameName(relation.label, name)); if (own) return own; }
    return undefined;
  }
  // The tables that have the column of a name without a qualifier; undefined when a table's columns are not known.
  owners(node) {
    const name = lastOf(node.parts).value;
    for (const scope of this.scopes(node)) {
      const lists = scope.map(relation => [relation, this.columns(relation)]), own = lists.filter(([, columns]) => columns?.some(column => sameName(column, name))).map(([relation]) => relation);
      if (own.length) return own; if (lists.some(([, columns]) => !columns)) return undefined;
    }
    return [];
  }
}

function sqlIntentions(text, caret, options = {}) {
  const { dialect = 'mysql', catalog } = options, mysql = mysqlLike(dialect), { statements, comments, open } = options.parsed ?? parseSql(text, options);
  if (open || comments.some(comment => comment.start < caret && caret <= comment.end)) return [];
  const statement = statements.find(item => inside(item, caret)), tree = statement?.tree; if (!statement) return [];
  const found = [], offer = (title, edits, extra) => found.push({ title, edits, ...extra }), cut = (start, end) => ({ start, end, text: '' });
  const eol = text.includes('\r\n') ? '\r\n' : '\n', upper = /^[A-Z]+$/u.test(text.slice(statement.tokens[0].start, statement.tokens[0].end)), word = value => upper ? value.toUpperCase() : value;
  const source = node => text.slice(node.start, node.end), plain = node => source(node).replace(/\s+/gu, ' ').toLowerCase(), write = name => writeName(name, dialect);
  const lineStart = at => text.lastIndexOf('\n', at - 1) + 1, indent = at => /^[^\S\r\n]*/u.exec(text.slice(lineStart(at), at))[0], blankBefore = at => { while (at > 0 && /\s/u.test(text[at - 1])) at--; return at; }, blankAfter = at => { while (at < text.length && /\s/u.test(text[at])) at++; return at; };
  if (!tree) { runRow(); return found; }
  const names = new Names(knownTables(statements, catalog)), path = pathAt(tree, caret), nearest = (...kinds) => path.findLast(node => kinds.includes(node.kind)), here = lastOf(path);
  const label = relation => text.slice(relation.token.start, relation.token.end), queryOf = select => select.parent?.kind === 'query' && select.parent.body === select ? select.parent : undefined;
  // A clause of a whole statement starts on a line of its own; inside parentheses it stays on the line.
  const breakAt = node => { const outer = queryOf(node) ?? node; return !outer.parent || outer.parent.kind === 'insert' ? eol + indent(outer.start) : ' '; };

  const initials = name => name.split('_').filter(Boolean).map(part => part[0] + part.slice(1).replace(/[^\p{Lu}]/gu, '')).join('');
  const shortName = name => /^\p{Lu}+$/u.test(name.replaceAll('_', '')) ? name.split('_').filter(Boolean).map(part => part[0]).join('') : initials(name);
  const free = (name, taken) => { let result = name; for (let number = 2; taken.some(other => other && sameName(other, result)); number++) result = name + number; return result; };
  // A query is named after its table and its only column, or after its columns.
  const queryName = query => {
    let body = query.body; while (body.kind === 'set' || body.kind === 'group') body = body.kind === 'set' ? body.left : body.query.body;
    if (body.kind !== 'select') return 'alias';
    const parts = body.items.map(({ expression, alias }) => alias ? alias.value : expression.kind === 'column' || expression.kind === 'call' ? lastOf(expression.parts).value : '').filter(Boolean), from = names.relations(body.from);
    const table = from.length === 1 && body.items.length === 1 && from[0].node.parts ? shortName(lastOf(from[0].node.parts).value) : from.length === 1 && !parts.length ? shortName(from[0].label ?? '') : '';
    return (table + parts.map(shortName).join('')).replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 30) || 'alias';
  };

  const previewRow = () => { if ((tree.kind === 'update' || tree.kind === 'delete') && !tree.with && !tree.from && tree.target.items.length === 1 && tree.target.items[0].kind === 'table') {
    const [target] = tree.target.items, relation = names.relations(tree.target)[0], columns = names.columns(relation), quoted = name => quoteName(name, dialect), end = tree.tail ? blankBefore(tree.tail.start) : tree.end;
    const rest = (tree.whereToken ?? tree.order ?? tree.limit) ? ` ${text.slice((tree.whereToken ?? tree.order ?? tree.limit).start, end)}` : '', from = ` ${word('from')} ${source(target)}${rest}`;
    const run = (title, list) => offer(title, [], { run: `${word('select')} ${list}${from}` });
    if (tree.kind === 'delete') run('Preview delete', columns ? columns.map(name => `${label(relation)}.${write(name)}`).join(', ') : '*');
    else if (tree.sets.every(set => source(set.value).toUpperCase() !== 'DEFAULT')) {
      const changed = tree.sets.map(set => ({ name: lastOf(set.target.parts).value, text: `${source(set.value)} ${word('as')} ${quoted(`new ${lastOf(set.target.parts).value}`)}` })), own = name => changed.filter(item => sameName(item.name, name)).map(item => item.text);
      run('Preview update', columns ? [...columns.flatMap(name => [write(name), ...own(name)]), ...changed.filter(item => !columns.some(name => sameName(name, item.name))).map(item => item.text)].join(', ') : ['*', ...changed.map(item => item.text)].join(', '));
    }
  } };
  /** The columns a star stands for, as they are written in its place, or undefined where they are not known. */
  const columnsOf = (star, select) => {
    const list = names.star(star, select), twice = name => list.filter(column => sameName(column.name, name)).length > 1;
    return list?.length ? list.map(({ name, relation, merged }) => `${relation?.label && !merged && (star.parts.length || twice(name)) ? `${label(relation)}.` : ''}${write(name)}`) : undefined;
  };
  if (here.kind === 'star' && here.parent.kind === 'item' && touches(here.token, caret)) {
    const items = columnsOf(here, here.parent.parent);
    if (items) {
      const column = here.start - lineStart(here.start), line = items.join(', ');
      offer('Expand column list', [{ start: here.start, end: here.end, text: items.length > 7 || column + line.length > LINE ? items.join(`,${eol}${' '.repeat(column)}`) : line }]);
    }
  }
  nameRows(); previewRow();
  runRow();
  const around = path.findLast(node => node.kind === 'select' || node.kind === 'query' && node.body.kind === 'select'); if (around) selectRows(around.kind === 'query' ? around.body : around);
  if (tree.kind === 'insert') insertRows();
  conditionRows(); joinRows(); if (options.relations) relationRow(); flipRows(); stringRow();
  return found;

  // The lines of a query that moves into parentheses go with it; what is inside a string or a comment stays as it is.
  function shifted(start, end, margin) {
    const closed = [...statement.tokens, ...comments].filter(item => text.slice(item.start, item.end).includes('\n'));
    return [...text.slice(start, end).matchAll(/\n(?!\r?\n)/gu)].map(match => start + match.index + 1).filter(place => place < end && !closed.some(item => item.start < place && place < item.end)).map(place => ({ start: place, end: place, text: margin }));
  }
  function runRow() { offer('Run query in console', [], { execute: true }); }

  function nameRows() {
    const column = here.kind === 'column' ? here : undefined, table = here.kind === 'table' ? here : undefined, part = (column ?? table)?.parts.find(token => touches(token, caret));
    const prefix = label => [{ start: here.start, end: here.start, text: `${label}.` }];
    if (part && here.parts.length === 1 && column && (mysql || !['set-column', 'insert'].includes(here.parent.kind))) {
      const alias = here.parent.kind === 'sort' && !names.owners(here)?.length, owners = alias ? [] : names.owners(here) ?? [];
      if (owners.length === 1) offer('Qualify identifier', prefix(label(owners[0])));
      else if (owners.length) offer('Qualify identifier', [], { choices: owners.map(owner => ({ label: label(owner), edits: prefix(label(owner)) })) });
    } else if (part && table && here.parts.length === 1 && !names.cte(here)) {
      const schema = !names.lookup(here.parts)?.script && names.lookup(here.parts)?.schema; if (schema) offer('Qualify identifier', prefix(write(schema)));
    }
    const holders = path.flatMap(node => [...(node.kind === 'call' ? [] : node.parts ?? []).filter(token => !token.node), node.alias, node.kind === 'cte' ? node.name : undefined, ...(node.kind === 'cte' || node.kind === 'derived' || node.kind === 'table' || node.kind === 'create-table' ? node.columns ?? [] : []), ...node.using ?? []]);
    const token = holders.find(item => item && (item.kind === 'word' || item.kind === 'name') && touches(item, caret));
    if (token?.kind === 'word') { const value = ['postgresql', 'postgres', 'redshift'].includes(dialect) ? token.value.toLowerCase() : ['oracle', 'db2'].includes(dialect) ? token.value.toUpperCase() : token.value; offer('Quote identifier', [{ start: token.start, end: token.end, text: quoteName(value, dialect) }]); }
    else if (token && plainName(token.value, dialect)) offer('Unquote identifier', [{ start: token.start, end: token.end, text: token.value }]);
    if (here.kind === 'star' ? here.parts.length : part && here.parts.length > 1) offer('Unqualify identifier', [cut(here.start, (here.kind === 'star' ? here.token : lastOf(here.parts)).start)]);
  }

  function selectRows(select) {
    const query = queryOf(select), sort = nearest('sort'), list = sort?.parent, core = list?.kind === 'group-by' ? list.parent : list?.kind === 'order-by' && list.parent.kind === 'query' && list.parent.body.kind === 'select' ? list.parent.body : undefined;
    const same = (item, node) => item.expression.kind === 'column' && sameName(lastOf(item.expression.parts).value, lastOf(node.parts).value) && (item.expression.parts.length === 1 || node.parts.length === 1 || plain(item.expression) === plain(node));
    if (sort && core && inside(sort.expression, caret)) {
      const { expression } = sort, { items } = core, star = items.findIndex(item => item.expression.kind === 'star'), reach = star < 0 ? items.length : star;
      if (expression.kind === 'column') {
        const name = lastOf(expression.parts).value, alias = expression.parts.length === 1 ? items.findIndex(item => item.alias && sameName(item.alias.value, name)) : -1, place = alias >= 0 && list.kind === 'order-by' ? alias : items.findIndex(item => same(item, expression)) >= 0 ? items.findIndex(item => same(item, expression)) : alias;
        if (list.kind === 'group-by' && !items.some(item => same(item, expression) && !item.alias) && star < 0 && names.owners(expression)?.length) {
          const first = items.find(item => aggregates(item)), value = source(expression);
          offer(`Add '${name}' column to SELECT list`, [first ? { start: first.start, end: first.start, text: `${value}, ` } : { start: lastOf(items).end, end: lastOf(items).end, text: `, ${value}` }]);
        }
        if (place >= 0 && place < reach) offer('Replace column name with an ordinal number', [{ start: expression.start, end: expression.end, text: String(place + 1) }]);
      } else if (expression.kind === 'number') {
        const item = /^\d+$/u.test(expression.token.value) && +expression.token.value <= reach ? items[+expression.token.value - 1] : undefined, value = item?.alias && item.alias.kind !== 'string' ? text.slice(item.alias.start, item.alias.end) : item && !item.alias && item.expression.kind === 'column' ? source(item.expression) : undefined;
        if (value) offer('Replace column number with a name', [{ start: expression.start, end: expression.end, text: value }]);
      }
    }
    if (!query?.locking && !select.window) {
      const start = query?.bodyStart ?? select.start, end = (query ?? select).end, name = queryName({ body: select });
      offer('Convert to subquery', [{ start, end: start, text: `${word('select')} *${breakAt(select)}${word('from')} (` }, ...shifted(start, end, ' '.repeat(word('from').length + 2)), { start: end, end, text: `) ${NAME}` }], { name: write(name) });
    }
    if (touches(select.distinct, caret) && select.from && !select.group && !select.having && !select.top && select.items.every(({ expression }) => expression.kind === 'star' ? columnsOf(expression, select) : ['column', 'call', 'binary', 'paren', 'case', 'unary'].includes(expression.kind) && !aggregates(expression) && !windows(expression))) {
      const at = (select.where ?? select.from).end, order = query?.order ?? query?.limit, gap = order && /^[^\S\r\n]+$/u.test(text.slice(at, order.start)) ? order : undefined, line = breakAt(select);
      offer('Replace DISTINCT with GROUP BY', [cut(select.distinct.start, blankAfter(select.distinct.end)), { start: at, end: gap ? gap.start : at, text: `${line}${word('group by')} ${select.items.flatMap(({ expression }) => expression.kind === 'star' ? columnsOf(expression, select) : [source(expression)]).join(', ')}${gap ? line : ''}` }]);
    }
    const { group } = select;
    if (group?.tokens.some(token => touches(token, caret)) && !group.rollup && !select.having && !select.distinct && select.items.every(item => item.expression.kind !== 'star' && !aggregates(item) && !windows(item))) {
      const a = select.items.map(item => plain(item.expression)).sort(), b = group.items.map(item => plain(item.expression)).sort();
      if (a.length === b.length && a.every((item, index) => item === b[index])) offer('Replace GROUP BY with DISTINCT', [{ start: select.token.end, end: select.token.end, text: ` ${word('distinct')}` }, cut(blankBefore(group.start), group.end)]);
    }
    cteRows(); aliasRows();
  }

  function cteRows() {
    const inner = nearest('derived', 'subquery');
    if (inner && inner.query && !inner.lateral && !inner.columns && caret > inner.start && caret < inner.query.end + 1) {
      let holder = inner.parent; while (holder && !['query', 'update', 'delete', 'insert'].includes(holder.kind)) holder = holder.parent;
      const outside = node => { for (let at = node; at; at = at.parent) if (at === inner) return false; return true; };
      let bound = true;
      walk(inner.query, node => {
        if (node.kind !== 'column' && !(node.kind === 'star' && node.parts.length)) return;
        if (node.parts.length > 1 || node.kind === 'star') { const own = names.qualifier(node); if (!own || outside(own.node)) bound = false; return; }
        const own = names.owners(node); if (own?.length && own.every(relation => outside(relation.node))) bound = false;
      });
      if (holder && holder.kind !== 'insert' && bound) {
        const taken = [...holder.with?.items ?? []].map(item => item.name.value), tables = []; walk(tree, node => { if (node.kind === 'table') tables.push(lastOf(node.parts).value); });
        const alias = inner.kind === 'derived' ? inner.alias : undefined, wanted = alias ? alias.value : queryName(inner.query), name = free(wanted, [...taken, ...tables]), kept = alias && !sameName(name, wanted) ? ` ${text.slice(alias.start, alias.end)}` : '';
        const body = `${NAME} ${word('as')} (${source(inner.query)})`, start = holder.kind === 'query' ? holder.bodyStart : holder.start, after = lastOf(holder.with?.items ?? []);
        offer('Extract subquery as CTE', [after ? { start: after.end, end: after.end, text: `, ${body}` } : { start, end: start, text: `${word('with')} ${body}${eol}${indent(start)}` },
          { start: inner.start, end: inner.end, text: inner.kind === 'derived' ? `${NAME}${kept}` : `(${word('select')} * ${word('from')} ${NAME})` }], { name: write(name) });
      }
    }
    const own = here.kind === 'cte' && touches(here.name, caret) ? here : here.kind === 'table' && touches(here.parts[0], caret) ? names.cte(here) : undefined; if (!own || own.columns || own.parent.recursive) return;
    const uses = []; walk(tree, node => { if (node.kind === 'table' && names.cte(node) === own) uses.push(node); }); if (uses.length !== 1) return;
    const [use] = uses, select = own.query.body, clause = own.parent, label = use.alias ?? use.parts[0], [table] = select.kind === 'select' && select.from?.items.length === 1 ? select.from.items : [];
    let outer = use.parent; while (outer && outer.kind !== 'select') outer = outer.parent; if (!outer) return;
    const bare = !names.relations(outer.from).some(item => item.node !== use) && !own.query.with && !own.query.order && !own.query.limit && !own.query.offset && !own.query.fetch && table?.kind === 'table' && !select.distinct && !select.where && !select.group && !select.having && !select.top && !select.window &&
      select.items.every(item => item.expression.kind === 'column' && (!item.alias || sameName(item.alias.value, lastOf(item.expression.parts).value)));
    let star = false, named = !!use.alias; walk(outer, node => { if (node.kind === 'star' && node.parent.parent === outer) star = true; });
    walk(tree, node => { if ((node.kind === 'column' && node.parts.length > 1 || node.kind === 'star' && node.parts.length) && names.qualifier(node)?.node === use) named = true; });
    const place = clause.items.indexOf(own), value = bare && !star ? `${table.parts.map(part => text.slice(part.start, part.end)).join('.')}${named ? ` ${text.slice(label.start, label.end)}` : ''}` : `(${source(own.query)}) ${text.slice(label.start, label.end)}`;
    offer('Inline CTE', [clause.items.length === 1 ? cut(clause.start, blankAfter(clause.end)) : place ? cut(clause.items[place - 1].end, own.end) : cut(own.start, clause.items[1].start), { start: use.start, end: use.end, text: value }]);
  }

  function aliasRows() {
    if (here.kind !== 'table' || names.cte(here)) return;
    let from = here.parent; while (from && ['join', 'nested'].includes(from.kind)) from = from.parent; if (from?.parent?.kind !== 'select') return;
    const relations = names.relations(from), uses = []; walk(tree, node => { if ((node.kind === 'column' && node.parts.length > 1 || node.kind === 'star' && node.parts.length) && names.qualifier(node)?.node === here) uses.push(node); });
    const holder = node => node.kind === 'star' ? lastOf(node.parts) : node.parts[node.parts.length - 2], rest = node => (node.kind === 'star' ? node.token : lastOf(node.parts)).start;
    if (!here.alias) {
      if (!names.lookup(here.parts)) return;
      const name = free(shortName(lastOf(here.parts).value), relations.map(item => item.label));
      offer('Introduce table alias', [{ start: here.named, end: here.named, text: ` ${NAME}` }, ...uses.map(node => ({ start: node.start, end: holder(node).end, text: NAME }))], { name: write(name) });
    } else if (touches(here.alias, caret)) {
      const table = lastOf(here.parts), title = text.slice(table.start, table.end); if (here.columns || relations.some(item => item.node !== here && item.label && sameName(item.label, table.value))) return;
      const alone = node => { for (let at = node.parent; at; at = at.parent) if (at.kind === 'select') return at === from.parent && relations.length === 1; return relations.length === 1; };
      offer('Inline table alias', [cut(here.named, here.alias.end), ...uses.map(node => node.kind === 'column' && alone(node) ? cut(node.start, rest(node)) : { start: node.start, end: holder(node).end, text: title })]);
    }
  }

  function insertRows() {
    const { columns, rows, tail } = tree, head = text.slice(tree.start, tree.headEnd), margin = eol + indent(tree.start), inColumns = columns?.findIndex(column => inside(column, caret)) ?? -1, row = nearest('row');
    if (columns?.length > 1 && rows?.every(item => item.items.length === columns.length)) {
      const index = inColumns >= 0 ? inColumns : row && rows.includes(row) ? row.items.findIndex((item, at) => item.start <= caret && caret <= (row.commas[at]?.end ?? item.end)) : -1;
      const drop = list => index ? cut(list[index - 1].end, list[index].end) : cut(list[0].start, list[1].start);
      if (index >= 0) offer('Remove column from INSERT statement', [drop(columns), ...rows.map(item => drop(item.items))]);
    }
    if (rows?.length > 1 && !tail && !tree.with) offer('Split INSERT statement', [{ start: tree.headEnd, end: tree.end, text: rows.map(item => `${margin}${word('values')} ${source(item)}`).join(`;${eol}${indent(tree.start)}${head}`) }]);
    if (rows?.length && !tail && !tree.with && caret < statement.end) {
      const shape = node => [plain({ start: node.start, end: node.target.start }), plain(node.target), node.columns ? node.columns.map(plain).join() : ''].join('|'), following = [];
      for (let index = statements.indexOf(statement) + 1; index < statements.length; index++) {
        const next = statements[index], before = statements[index - 1]; if (next.tokens[0].upper !== tree.token.upper || next.tree?.kind !== 'insert' || !next.tree.rows || next.tree.tail || shape(next.tree) !== shape(tree) || comments.some(comment => comment.start >= before.end && comment.end <= next.end)) break;
        following.push(next);
      }
      if (following.length) {
        const line = /^\s*$/u.test(text.slice(tree.headEnd, tree.values.start)), pad = margin + ' '.repeat(tree.values.value.length + 1), last = lastOf(following);
        offer('Merge successive INSERT statements', [...line ? [{ start: tree.headEnd, end: tree.values.start, text: margin }] : [], ...rows.slice(1).map((item, index) => ({ start: rows[index].end, end: item.start, text: `,${pad}` })),
          { start: tree.end, end: last.end, text: following.flatMap(item => item.tree.rows).map(item => `,${pad}${source(item)}`).join('') }]);
      }
    }
  }

  function conditionRows() {
    const joined = node => ['not'].includes(node.parent?.kind) || node.parent?.kind === 'binary' && ['AND', 'OR', 'XOR'].includes(node.parent.upper), wrap = (node, value) => joined(node) ? `(${value})` : value, column = node => source(node.left);
    const chain = path.findLast(node => node.kind === 'binary' && (node.upper === 'AND' || node.upper === 'OR')), compares = (node, ...operators) => node.kind === 'binary' && operators.includes(node.operator);
    if (chain?.upper === 'AND' && compares(chain.left, '>=', '<=') && compares(chain.right, '>=', '<=') && chain.left.operator !== chain.right.operator && plain(chain.left.left) === plain(chain.right.left) && !['number', 'string'].includes(chain.left.left.kind)) {
      const [low, high] = chain.left.operator === '>=' ? [chain.left, chain.right] : [chain.right, chain.left];
      offer('Replace comparison with BETWEEN expression', [{ start: chain.start, end: chain.end, text: `${column(low)} ${word('between')} ${source(low.right)} ${word('and')} ${source(high.right)}` }]);
    }
    const between = nearest('between');
    if (between) { const value = column(between), pair = `${value} >= ${source(between.low)} ${word('and')} ${value} <= ${source(between.high)}`; offer('Replace BETWEEN expression with comparisons', [{ start: between.start, end: between.end, text: between.not ? `${word('not')} (${pair})` : wrap(between, pair) }]); }
    const list = nearest('in');
    if (list?.items?.length) { const value = column(list), checks = list.items.map(item => `${value} ${list.not ? '<>' : '='} ${source(item)}`).join(` ${word(list.not ? 'and' : 'or')} `); offer('Replace IN expression with equality checks', [{ start: list.start, end: list.end, text: list.items.length > 1 ? wrap(list, checks) : checks }]); }
    if (chain) {
      const operators = chain.upper === 'OR' ? ['='] : ['<>', '!='], leaves = node => node.kind === 'binary' && node.upper === chain.upper ? [...leaves(node.left), ...leaves(node.right)] : [node];
      const fits = node => { const all = leaves(node); return all.every(item => compares(item, ...operators) && plain(item.left) === plain(all[0].left) && !['number', 'string', 'parameter'].includes(item.left.kind) && item.right.kind !== 'subquery'); };
      let top = chain; if (fits(top)) {
        while (top.parent?.kind === 'binary' && top.parent.upper === chain.upper && fits(top.parent)) top = top.parent;
        offer('Replace equality checks with IN expression', [{ start: top.start, end: top.end, text: `${column(leaves(top)[0])} ${word(chain.upper === 'OR' ? 'in' : 'not in')} (${leaves(top).map(item => source(item.right)).join(', ')})` }]);
      }
    }
  }

  function joinRows() {
    const join = path.findLast(node => node.kind === 'join'); if (!join) return;
    const wrapNode = node => ({ items: [node] }), left = names.relations(wrapNode(join.left)), right = names.relations(wrapNode(join.right)), all = [...left, ...right], lists = new Map(all.map(item => [item, names.columns(item)])), known = [...lists.values()].every(Boolean);
    const having = (side, name) => side.filter(item => lists.get(item)?.some(column => sameName(column, name))), shared = known ? [...new Set(left.flatMap(item => lists.get(item)))].filter(name => having(right, name).length) : undefined;
    const pair = name => { const a = having(left, name), b = having(right, name); return a.length === 1 && b.length === 1 && a[0].token && b[0].token ? `${label(a[0])}.${write(name)} = ${label(b[0])}.${write(name)}` : undefined; }, both = list => { const pairs = list.map(pair); return pairs.length && pairs.every(Boolean) ? pairs.join(` ${word('and')} `) : undefined; };
    const sameNames = (a, b) => a.length === b.length && a.every(name => b.some(other => sameName(other, name))), [first] = join.tokens;
    if (join.natural && join.tokens.some(token => touches(token, caret)) && shared?.length) {
      const on = both(shared), start = cut(first.start, join.tokens[1].start), put = value => ({ start: join.right.end, end: join.right.end, text: ` ${value}` });
      if (on) offer('Replace NATURAL JOIN with ON clause', [start, put(`${word('on')} ${on}`)]);
      offer('Replace NATURAL JOIN with USING clause', [start, put(`${word('using')} (${shared.map(write).join(', ')})`)]);
    }
    const natural = clause => [{ start: first.start, end: first.start, text: `${word('natural')} ` }, cut(blankBefore(clause.start), join.end)], crossed = join.tokens.some(token => token.upper === 'CROSS' || token.upper === 'STRAIGHT_JOIN');
    if (touches(join.onToken, caret)) {
      const leaves = node => node.kind === 'paren' ? leaves(node.value) : node.kind === 'binary' && node.upper === 'AND' ? [...leaves(node.left), ...leaves(node.right)] : [node], used = [];
      for (const item of leaves(join.on)) {
        if (item.kind !== 'binary' || item.operator !== '=' || item.left.kind !== 'column' || item.right.kind !== 'column' || item.left.parts.length < 2 || item.right.parts.length < 2) return;
        const a = names.qualifier(item.left)?.node, b = names.qualifier(item.right)?.node, side = (list, node) => list.some(other => other.node === node), name = lastOf(item.left.parts);
        if (!sameName(name.value, lastOf(item.right.parts).value) || !(side(left, a) && side(right, b) || side(left, b) && side(right, a)) || used.some(other => sameName(other.value, name.value))) return;
        used.push(name);
      }
      if (shared && !crossed && sameNames(shared, used.map(token => token.value))) offer('Replace ON with NATURAL JOIN', natural(join.onToken));
      offer('Replace ON with USING', [{ start: join.onToken.start, end: join.end, text: `${word('using')} (${used.map(token => text.slice(token.start, token.end)).join(', ')})` }]);
    }
    if (touches(join.usingToken, caret)) {
      const used = join.using.map(token => token.value), on = both(used);
      if (shared && !crossed && sameNames(shared, used)) offer('Replace USING with NATURAL JOIN', natural(join.usingToken));
      if (on) offer('Replace USING with ON', [{ start: join.usingToken.start, end: join.usingEnd, text: `${word('on')} ${on}` }]);
    }
  }

  // A condition of two tables that no foreign key says yet, neither one of the server nor one of the project (docs/desktop-05920-virtual-objects.md).
  function relationRow() {
    const equals = path.findLast(node => node.kind === 'binary' && node.operator === '='); if (!equals) return;
    const sideOf = column => {
      if (column.kind !== 'column') return undefined;
      const relation = column.parts.length > 1 ? names.qualifier(column) : names.owners(column)?.length === 1 ? names.owners(column)[0] : undefined, node = relation?.node;
      const table = node?.kind === 'table' && !names.cte(node) ? names.lookup(node.parts) : undefined, own = table && !table.script ? options.relations.find(item => item.name === table.name && (!item.schema || !table.schema || sameName(item.schema, table.schema))) : undefined;
      const found = own?.columns?.find(item => sameName(item.name, lastOf(column.parts).value)); return found && { node, schema: table.schema, table: own, column: found.name };
    };
    const one = sideOf(equals.left), other = sideOf(equals.right); if (!one || !other || one.node === other.node || one.table === other.table && one.column === other.column) return;
    const says = (from, to) => (from.table.foreignKeys ?? []).some(key => { const [columns, there] = realPairs(key), at = columns.findIndex(name => sameName(name, from.column)); return at >= 0 && sameName(key.referencedTable ?? key.table ?? '', to.table.name) && sameName(there[at] ?? '', to.column); });
    if (says(one, other) || says(other, one)) return;
    // The side with the key of its table is the one that is referred to.
    const isKey = ({ table, column }) => { const keys = table.columns.filter(item => item.primaryKey); return keys.length === 1 && keys[0].name === column; }, [from, to] = isKey(one) && !isKey(other) ? [other, one] : [one, other];
    offer('Store table relation', [], { relation: { schema: from.schema, table: from.table.name, from: [from.column], targetSchema: to.schema, target: to.table.name, to: [to.column] } });
  }

  function flipRows() {
    const note = ' (may change semantics)', swap = (a, b, middle = []) => [{ start: a.start, end: a.end, text: source(b) }, ...middle, { start: b.start, end: b.end, text: source(a) }];
    for (const node of path) {
      const commas = node.kind === 'insert' ? node.columnCommas : ['select', 'call', 'row', 'tuple', 'from', 'order-by', 'group-by'].includes(node.kind) ? node.commas : undefined, items = node.kind === 'insert' ? node.columns : node.items; if (!commas?.length) continue;
      let index = commas.findIndex(comma => touches(comma, caret)); if (index < 0 && node.kind === 'from') { index = items.findIndex(item => inside(item, caret)); if (index > 0) index--; }
      if (index >= 0) offer(`Flip ','${note}`, swap(items[index], items[index + 1]));
    }
    const node = path.findLast(item => ['binary', 'join', 'set', 'is', 'in'].includes(item.kind)); if (!node) return;
    const { left, right } = node;
    if (node.kind === 'join') { if (!['join', 'nested'].includes(left.kind) && right.kind !== 'nested' && !right.lateral) offer(`Flip '${node.tokens[0].value}'${note}`, swap(left, right)); return; }
    if (node.kind === 'set') { if (left.kind !== 'set') offer(`Flip '${node.operator[0].value}'${note}`, swap(left, right)); return; }
    if (node.kind !== 'binary' || !FLIPPED.has(node.upper)) return;
    let open = !SAME_EITHER_WAY.has(node.upper) || ['AND', 'OR'].includes(node.upper) && left.kind === 'binary' && left.upper === node.upper;
    for (const side of [left, right]) if (side.kind === 'parameter' || side.kind === 'subquery') open = true;
    // The left side keeps its own order when it moves behind the operator.
    const level = ['+', '-', '||'].includes(node.upper) ? ['+', '-', '||'] : ['*', '/', '%', 'DIV', 'MOD'].includes(node.upper) ? ['*', '/', '%', 'DIV', 'MOD'] : [], group = left.kind === 'binary' && level.includes(left.upper) && !(left.upper === node.upper && ['+', '*'].includes(node.upper));
    const edits = swap(left, right, MIRROR[node.operator] ? [{ start: node.tokens[0].start, end: node.tokens[0].end, text: MIRROR[node.operator] }] : []); if (group) lastOf(edits).text = `(${source(left)})`;
    offer(`Flip '${node.operator}'${open ? note : ''}`, edits);
  }

  function stringRow() {
    if (here.kind !== 'string' || here.joined || !["'", '"'].includes(here.token.quote) || path.some(node => node.kind === 'row' && node.parent.kind === 'insert') || caret <= here.start || caret >= here.end) return;
    const { quote } = here.token, before = text.slice(here.start + 1, caret), after = text.slice(caret, here.end - 1); if (mysql && /(?:^|[^\\])(?:\\\\)*\\$/u.test(before) || /'*$/u.exec(quote === "'" ? before : '')[0].length % 2 || (quote === '"' && /"*$/u.exec(before)[0].length % 2)) return;
    const parts = [quote + before + quote, CARET, quote + after + quote];
    offer('Split string literal', [{ start: here.start, end: here.end, text: mysql ? `CONCAT(${parts.join(', ')})` : parts.join(dialect === 'mssql' || dialect === 'sqlserver' ? ' + ' : ' || ') }]);
  }
}

// The order of the original: names and previews, running the query, then the others by what they do.
const ORDER = [/^Convert to/u, /^Add /u, /^Extract/u, /^In(?:line|troduce)/u, /^Flip/u, /^Replace/u, /^Merge/u, /^Remove/u, /^Split/u], rank = title => ORDER.findIndex(item => item.test(title));
function orderedIntentions(text, caret, options) {
  const list = sqlIntentions(text, caret, options), run = list.findIndex(item => item.execute);
  return [...list.slice(0, run + 1), ...list.slice(run + 1).sort((a, b) => rank(a.title) - rank(b.title) || (a.title.startsWith('Replace') ? a.title < b.title ? -1 : 1 : 0))];
}

// The text after an intention, with its name filled in.
function applyIntention(text, { edits, name = '' }) {
  return [...edits].sort((a, b) => b.start - a.start || b.end - a.end).reduce((result, edit) => result.slice(0, edit.start) + edit.text.replaceAll(NAME, name).replaceAll(CARET, '') + result.slice(edit.end), text);
}

module.exports = { NAME, CARET, Names, sqlIntentions: orderedIntentions, applyIntention };
