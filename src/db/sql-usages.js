'use strict';

// Find Usages of SQL: what a name in a statement stands for, and every place that stands for the same
// (docs/desktop-04580-sql-find-usages.md). A table, a view and a column are looked up in what the data source holds; an alias, the name
// of a query in WITH and the name of a result column belong to their statement alone. Nothing is run.

const { parseSql, childrenOf, walk } = require('./sql-tree');
const { Names } = require('./sql-intentions');
const { sameName } = require('./sql-names');
const { KINDS, objectNames } = require('./sql-object-usages');

const lastOf = list => list[list.length - 1], words = text => new Set(text.split(' '));
const isName = token => token?.kind === 'word' || token?.kind === 'name';
const BEFORE_TABLE = words('FROM JOIN INTO UPDATE TABLE VIEW REFERENCES ON ONLY EXISTS DESCRIBE DESC SETOF');
const AFTER_TABLES = words('WHERE SET GROUP ORDER HAVING LIMIT UNION INTERSECT EXCEPT VALUES SELECT RETURNING WINDOW');
const NO_ALIAS = words('WHERE SET GROUP ORDER HAVING LIMIT UNION INTERSECT EXCEPT VALUES SELECT RETURNING WINDOW ON USING JOIN INNER LEFT RIGHT FULL CROSS NATURAL OUTER STRAIGHT_JOIN AS ADD DROP ALTER RENAME MODIFY CHANGE IF FOR BEGIN AFTER BEFORE INSTEAD CASCADE RESTRICT DEFAULT USE FORCE IGNORE FROM WHEN');

/** The tables and views of a data source by the way a statement names them: `name` or `schema.name`. `has` tells whether any schema has the name. */
function catalogLookup(catalog) {
  const all = [...(catalog?.tables ?? []).map(table => ({ table, kind: table.kind === 'view' ? 'view' : 'table' })), ...(catalog?.views ?? []).map(table => ({ table, kind: 'view' }))];
  const named = Map.groupBy(all, ({ table }) => String(table.name).toLowerCase());
  const schemaOf = table => table.schema || catalog.database || (catalog.dialect === 'sqlite' ? 'main' : ''), made = new Map();
  const answer = ({ table, kind }) => {
    if (!made.has(table)) made.set(table, { kind, schema: schemaOf(table), name: table.name, columns: (table.columns ?? []).map(column => typeof column === 'string' ? column : column.name) });
    return made.get(table);
  };
  const lookup = parts => {
    const name = lastOf(parts)?.value, schema = parts.length > 1 ? parts[parts.length - 2].value : undefined;
    if (name === undefined) return undefined;
    const found = (named.get(String(name).toLowerCase()) ?? []).filter(({ table }) => schema === undefined || sameName(schemaOf(table), schema));
    // Without a schema the one the source has open counts first.
    const own = found.length > 1 && schema === undefined ? found.filter(({ table }) => sameName(schemaOf(table), catalog.database ?? '')) : found;
    return own.length === 1 ? answer(own[0]) : found.length === 1 ? answer(found[0]) : undefined;
  };
  return Object.assign(lookup, { has: name => named.has(name.toLowerCase()) });
}

/** What a statement is called in the results: the object it makes, or its text. */
function statementTitle(text, statement) {
  const { tree } = statement, whole = text.slice(statement.start, statement.end).replace(/\s+/gu, ' ');
  if (tree?.kind === 'create-view' || tree?.kind === 'create-table') return { title: lastOf(tree.target.parts).value, icon: tree.kind === 'create-view' ? 'view' : 'table' };
  if (whole.length <= 45) return { title: whole };
  const start = whole.slice(0, 36), space = start.lastIndexOf(' ');
  return { title: `${space > 20 ? start.slice(0, space) : start}...${whole.slice(-5)}` };
}

/**
 * The text of a routine or of DO that PostgreSQL has as a string, where it is SQL or PL/pgSQL: [{ start, text }]. One between quotation marks is read where it has none itself, as every
 * character of it stands where it does in the statement.
 */
function routineTexts(tokens, text) {
  const [head] = tokens, isWord = (token, ...values) => token?.kind === 'word' && values.includes(token.upper), isDo = isWord(head, 'DO');
  if (!isDo && !(isWord(head, 'CREATE') && tokens.slice(1, 4).some(token => isWord(token, 'FUNCTION', 'PROCEDURE')))) return [];
  const language = tokens[tokens.findIndex(token => isWord(token, 'LANGUAGE')) + 1], named = language === head ? undefined : text.slice(language?.start, language?.end).replace(/['"]/gu, '').toLowerCase();
  if (named !== undefined && !['sql', 'plpgsql'].includes(named)) return [];
  return tokens.flatMap((token, at) => {
    if (token.kind !== 'string' || token === language || !(isDo || isWord(tokens[at - 1], 'AS'))) return [];
    const whole = text.slice(token.start, token.end), tag = /^(?:\$[^$]*\$|')/u.exec(whole)?.[0]; if (!tag || whole.length < 2 * tag.length || !whole.endsWith(tag)) return [];
    const own = whole.slice(tag.length, -tag.length); return tag === "'" && own.includes("'") ? [] : [{ start: token.start + tag.length, text: own }];
  });
}

/**
 * Every name of the statements with what it stands for: { start, end, name, access, declares, means: [key…], what, statement }. `options.objects` is an objectLookup
 * (sql-object-usages.js); without it only tables, views, columns and the names of the statement itself are read.
 */
function sqlReferences(text, options = {}) {
  const found = []; readNames(text, options, { parsed: options.parsed ?? parseSql(text, options), found, ids: new Map(), from: 0 });
  return found.sort((a, b) => a.start - b.start || a.end - b.end);
}
/** `from`: where the text of a routine stands, whose names belong to the statement `whole`. */
function readNames(text, options, { parsed, found, ids, from: offset, whole }) {
  const lookup = options.lookup ?? (() => undefined);
  const idOf = node => { if (!ids.has(node)) ids.set(node, ids.size + 1); return ids.get(node); };
  const tableOf = table => ({ key: `table:${table.schema}\0${table.name}`.toLowerCase(), kind: table.kind, schema: table.schema, name: table.name });
  const columnOf = (table, name) => {
    const own = table.columns.find(column => sameName(column, name)); if (own === undefined) return undefined;
    return { key: `column:${table.schema}\0${table.name}\0${own}`.toLowerCase(), kind: 'column', schema: table.schema, table: table.name, tableKind: table.kind, name: own };
  };
  const local = (kind, node, token) => ({ key: `${kind}:${idOf(node)}`, kind, name: token.value });

  for (const statement of parsed.statements) {
    const seen = new Set(), add = (token, whats, { access = 'read', declares = false } = {}) => {
      seen.add(token); const all = whats.filter(Boolean); if (!all.length) return;
      found.push({ start: offset + token.start, end: offset + token.end, name: token.value, access, declares, means: all.map(item => item.key), what: all[0], statement: whole ?? statement });
    };
    const { tree } = statement, taken = new Set();
    if (options.objects) objectNames(statement.tokens, { objects: options.objects, lookup }, (token, what, declares) => { taken.add(token); add(token, [what], { declares, access: null }); });
    if (!whole) for (const body of routineTexts(statement.tokens, text)) readNames(body.text, options, { parsed: parseSql(body.text, options), found, ids, from: offset + body.start, whole: statement });
    if (!tree) { scanTokens(statement.tokens, { lookup, add, tableOf, columnOf, taken }); continue; }
    const names = new Names(parts => lookup(parts));

    // The result column of a query: the name it was given there, or the column it hands on.
    const outputOf = (query, name, depth) => {
      let body = query.body; while (body && body.kind !== 'select') body = body.kind === 'set' ? body.left : body.kind === 'group' ? body.query.body : undefined;
      if (!body || depth > 12) return undefined;
      for (const item of body.items) {
        const { expression, alias } = item;
        if (alias) { if (sameName(alias.value, name)) return local('output', item, alias); }
        else if (expression.kind === 'column') { if (sameName(lastOf(expression.parts).value, name)) return meaning(expression, depth + 1); }
        else if (expression.kind === 'star') { const own = names.star(expression, body)?.find(column => sameName(column.name, name)); if (own?.relation) return ofRelation(own.relation, name, depth + 1); }
      }
      return undefined;
    };
    function ofRelation({ node }, name, depth = 0) {
      const given = node.columns?.find(token => sameName(token.value, name)); if (given) return local('output', given, given);
      if (node.kind === 'derived') return outputOf(node.query, name, depth);
      if (node.kind !== 'table') return undefined;
      const query = names.cte(node);
      if (query) { const own = query.columns?.find(token => sameName(token.value, name)); return own ? local('output', own, own) : query.columns ? undefined : outputOf(query.query, name, depth); }
      const table = lookup(node.parts); return table ? columnOf(table, name) : undefined;
    }
    // ORDER BY knows the names of the result first; GROUP BY and HAVING know them where no table has the column.
    const resultOf = node => {
      const name = lastOf(node.parts).value;
      for (let before = node, at = node.parent; at; before = at, at = at.parent) {
        const body = at.kind === 'query' && before === at.order ? at.body : at.kind === 'select' && [at.group, at.having].includes(before) ? at : undefined;
        if (!body) { if (at.kind === 'query' || at.kind === 'select') return undefined; continue; }
        const item = body.kind === 'select' ? body.items.find(({ alias }) => alias && sameName(alias.value, name)) : undefined;
        return item && { first: at.kind === 'query', what: local('output', item, item.alias) };
      }
      return undefined;
    };
    function meaning(node, depth = 0) {
      const name = lastOf(node.parts).value;
      if (node.parts.length > 1) { const relation = names.qualifier(node); return relation ? ofRelation(relation, name, depth) : undefined; }
      const result = resultOf(node); if (result?.first) return result.what;
      const owners = names.owners(node);
      return owners?.length === 1 ? ofRelation(owners[0], name, depth) : owners?.length ? undefined : result?.what;
    }
    // The word before a column or a star: an alias, the name of a query in WITH, or a table.
    const qualifier = (node, token) => {
      if (!token) return;
      const relation = names.qualifier(node), own = relation?.node; if (!own) return;
      if (own.alias) add(token, [local('alias', own, own.alias)]);
      else { const query = own.kind === 'table' && names.cte(own), table = !query && own.parts && lookup(own.parts); add(token, [query ? local('query', query, query.name) : table && tableOf(table)]); }
    };
    const writes = node => { for (let before = node, at = node.parent; at; before = at, at = at.parent) { if (at.kind === 'insert') return before === at.target; if (at.kind === 'update') return before === at.target; if (!['from', 'join', 'nested'].includes(at.kind)) return false; } return false; };

    walk(tree, node => {
      if (node.kind === 'cte') { add(node.name, [local('query', node, node.name)], { declares: true }); for (const token of node.columns ?? []) add(token, [local('output', token, token)], { declares: true }); }
      if (node.kind === 'table') {
        const made = ['create-view', 'create-table'].includes(node.parent?.kind) && node === node.parent.target, query = !made && names.cte(node), table = !query && lookup(node.parts);
        for (const part of node.parts) seen.add(part);
        if (query) add(node.parts[0], [local('query', query, query.name)]);
        else if (table) add(lastOf(node.parts), [tableOf(table)], { declares: made, access: writes(node) ? 'write' : 'read' });
        else if (made) add(lastOf(node.parts), [local('new', node, lastOf(node.parts))], { declares: true });
      }
      if (node.alias && node.kind !== 'item') { add(node.alias, [local('alias', node, node.alias)], { declares: true }); for (const token of node.columns ?? []) add(token, [local('output', token, token)], { declares: true }); }
      if (node.kind === 'item' && node.alias) add(node.alias, [local('output', node, node.alias)], { declares: true });
      if (node.kind === 'join') for (const token of node.using ?? []) add(token, names.relations({ items: [node] }).filter(relation => names.columns(relation)?.some(column => sameName(column, token.value))).map(relation => ofRelation(relation, token.value)));
      if (node.kind === 'star') {
        qualifier(node, lastOf(node.parts));
        const select = node.parent?.kind === 'item' ? node.parent.parent : undefined, columns = select?.kind === 'select' && select.from ? names.star(node, select) : undefined;
        if (columns) add(node.token, columns.map(({ name, relation }) => relation && ofRelation(relation, name)));
      }
      if (node.kind === 'column') {
        qualifier(node, node.parts[node.parts.length - 2]);
        const { parent } = node, set = parent?.kind === 'set-column' && parent.target === node, insert = parent?.kind === 'insert' ? parent : set && parent.parent?.kind === 'insert' ? parent.parent : undefined;
        const table = insert && lookup(insert.target.parts);
        const what = table ? columnOf(table, lastOf(node.parts).value) : meaning(node);
        add(lastOf(node.parts), [what], { access: insert || set ? 'write' : 'read' });
      }
    });

    // The tables that the foreign keys of a new table refer to, with their columns.
    if (tree.kind === 'create-table') for (const [at, word] of statement.tokens.entries()) {
      if (word.kind !== 'word' || word.upper !== 'REFERENCES' || !isName(statement.tokens[at + 1])) continue;
      const parts = [statement.tokens[at + 1]]; let next = at + 2;
      for (; statement.tokens[next]?.value === '.' && isName(statement.tokens[next + 1]); next += 2) parts.push(statement.tokens[next + 1]);
      const table = lookup(parts); if (!table) continue;
      add(lastOf(parts), [tableOf(table)]);
      if (statement.tokens[next]?.value === '(') for (next++; statement.tokens[next] && statement.tokens[next].value !== ')'; next++) if (isName(statement.tokens[next])) add(statement.tokens[next], [columnOf(table, statement.tokens[next].value)]);
    }

    // The parts the tree leaves unread: OVER (…), FILTER (…), what follows RETURNING and ON CONFLICT.
    const parts = []; walk(tree, node => { if (node.kind === 'call' && (node.over || node.opaque)) parts.push([node, node.start, node.end]); if (node.tail) parts.push([node, node.tail.start, node.end]); });
    for (const [node, from, to] of parts) for (const [index, token] of statement.tokens.entries()) {
      if (token.start < from || token.end > to || !isName(token) || seen.has(token)) continue;
      const before = statement.tokens[index - 1], after = statement.tokens[index + 1]; seen.add(token);
      if (after?.value === '(' || after?.value === '.' && after.kind === 'symbol' || token.kind === 'word' && NO_ALIAS.has(token.upper)) continue;
      const owner = before?.kind === 'symbol' && before.value === '.' ? statement.tokens[index - 2] : undefined, place = { kind: 'column', parts: owner ? [owner, token] : [token], parent: node.kind === 'call' ? node : undefined };
      if (node.kind === 'call') { if (owner) qualifier(place, owner); add(token, [meaning(place)]); continue; }
      const target = node.kind === 'insert' ? { node: node.target } : names.relations(node.target).find(relation => !owner || relation.label && sameName(relation.label, owner.value)) ?? names.relations(node.target)[0];
      add(token, [target && ofRelation(target, token.value)]);
    }
  }
}

// A statement the tree doesn't know (ALTER, DROP, CREATE INDEX, a routine): the tables behind the words that name one, and the columns
// that only one of them has.
function scanTokens(tokens, { lookup, add, tableOf, columnOf, taken }) {
  const named = new Map(), tables = new Set(), done = new Set(taken), dot = index => tokens[index]?.kind === 'symbol' && tokens[index].value === '.';
  let listing = false, writing = false;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind === 'word') { if (token.upper === 'FROM') listing = true; else if (AFTER_TABLES.has(token.upper)) listing = false; }
    if (!isName(token) || dot(index - 1)) continue;
    let end = index; while (dot(end + 1) && isName(tokens[end + 2])) end += 2;
    // The type of a variable of PL/pgSQL: a row of a table, or a column of it.
    const kind = tokens[end + 1]?.value === '%' && tokens[end + 2]?.kind === 'word' ? tokens[end + 2].upper : undefined;
    if (kind === 'ROWTYPE' || kind === 'TYPE' && end > index) {
      const all = []; for (let at = index; at <= end; at += 2) all.push(tokens[at]);
      const column = kind === 'TYPE' ? all.pop() : undefined, own = lookup(all); if (own) { add(lastOf(all), [tableOf(own)]); if (column) add(column, [columnOf(own, column.value)]); }
      for (let at = index; at <= end + 2; at++) done.add(tokens[at]); index = end + 2; continue;
    }
    const before = tokens[index - 1], starts = before?.kind === 'word' && BEFORE_TABLE.has(before.upper) || listing && before?.value === ',' && before.kind === 'symbol';
    if (!starts || token.kind === 'word' && BEFORE_TABLE.has(token.upper)) continue;
    const parts = []; for (let at = index; at <= end; at += 2) parts.push(tokens[at]);
    const table = lookup(parts); if (!table) continue;
    writing = before.upper === 'INTO' || before.upper === 'UPDATE';
    add(tokens[end], [tableOf(table)], { access: writing ? 'write' : 'read' }); for (let at = index; at <= end; at++) done.add(tokens[at]);
    tables.add(table); named.set(table.name.toLowerCase(), table);
    const next = tokens[end + 1], alias = next?.upper === 'AS' && next.kind === 'word' ? tokens[end + 2] : next;
    if (isName(alias) && !(alias.kind === 'word' && NO_ALIAS.has(alias.upper))) { named.set(alias.value.toLowerCase(), table); done.add(alias); }
    // The columns behind a table that a foreign key refers to are those of that table.
    if (before.upper === 'REFERENCES' && next?.kind === 'symbol' && next.value === '(') for (let at = end + 2; tokens[at] && tokens[at].value !== ')'; at++) if (isName(tokens[at])) { add(tokens[at], [columnOf(table, tokens[at].value)]); done.add(tokens[at]); }
    index = end;
  }
  for (const [index, token] of tokens.entries()) {
    if (!isName(token) || done.has(token) || dot(index + 1) || tokens[index + 1]?.value === '(' && tokens[index + 1].kind === 'symbol') continue;
    const owner = dot(index - 1) ? named.get(tokens[index - 2]?.value.toLowerCase()) : undefined;
    if (dot(index - 1) && !owner) continue;
    const own = (owner ? [owner] : [...tables]).map(table => columnOf(table, token.value)).filter(Boolean);
    if (own.length === 1) add(token, own);
    if (owner && !done.has(tokens[index - 2]) && sameName(tokens[index - 2].value, owner.name)) add(tokens[index - 2], [tableOf(owner)]);
  }
}

const touching = (item, caret) => item.start <= caret && caret <= item.end;
/** What the name at a place stands for, or undefined: { key, kind, name, schema?, table?, tableKind?, start, end }. A name before the caret counts too. */
function usageTarget(text, caret, options = {}) {
  const all = options.references ?? sqlReferences(text, options), own = all.find(item => item.start <= caret && caret < item.end) ?? all.find(item => touching(item, caret));
  if (!own || own.name === undefined || own.means.length > 1 && text[own.start] === '*') return undefined;
  return { ...own.what, start: own.start, end: own.end };
}

/** The places of a target in a text, without the ones that declare it: { start, end, access, statement: { start, title, icon } }. */
function usagesIn(text, target, options = {}) {
  const titles = new Map(), all = options.references ?? sqlReferences(text, options);
  return all.filter(item => !item.declares && item.means.includes(target.key)).map(({ start, end, access, statement }) => {
    if (!titles.has(statement)) titles.set(statement, { start: statement.start, ...statementTitle(text, statement) });
    return { start, end, access, statement: titles.get(statement) };
  });
}
const isLocal = target => !['table', 'view', 'column', 'source', ...KINDS].includes(target.kind);

/** Where the name at a place is declared: { start, end } in this text, { object } for a table, view or column of the data source, or undefined. */
function declarationAt(text, caret, options = {}) {
  const references = options.references ?? sqlReferences(text, options), target = usageTarget(text, caret, { references });
  if (!target || text[target.start] === '*') return undefined;
  const own = references.find(item => item.declares && item.means.includes(target.key));
  return own ? { start: own.start, end: own.end } : isLocal(target) ? undefined : { object: target };
}

module.exports = { catalogLookup, sqlReferences, usageTarget, usagesIn, declarationAt, statementTitle, isLocal, childrenOf };
