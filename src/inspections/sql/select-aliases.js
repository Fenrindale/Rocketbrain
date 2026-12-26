'use strict';

const { CAPITALS, plainName, quoteName } = require('../../db/sql-names');
const { insert, remove } = require('./report');

// Inspections of aliases: those that say nothing new, and columns and subqueries that have none.

// ---- Names for what has none

// Short words that the original does not take for an alias, and reserved ones that plainName does not know.
const AVOIDED = { sqlite: /^(?:any|int|no|off)$/iu, mysql: /^(?:at|dec|int\d|lag|lead|no|off|old|ssl)$/iu, mariadb: /^(?:at|dec|int\d|no|off|old|ssl)$/iu, postgresql: /^(?:at|cast|new|no|off|old|only)$/iu, h2: /^(?:[gkptz]|cast|day|dec|hour|max|no|off|year)$/iu,
  oracle: /^(?:[ac]|at|date|dec|file|max|min|mode|new|off|old|raw|size|uid|view)$/iu, sqlserver: /^(?:r|at|avg|dbcc|dec|deny|disk|dump|exec|file|goto|max|min|no|off|open|plan|proc|rule|save|sum|top|tran|try|view)$/iu };
const canStand = (name, dialect) => plainName(CAPITALS.has(dialect) ? name.toUpperCase() : name.toLowerCase(), dialect) && !AVOIDED[dialect]?.test(name);
/** The first letters of the words in a name, with the numbers in it: order_total gives ot, orderTotal2 gives oT2. */
const initials = text => text.replace(/(\d+)|(\p{Lu})(?:\p{Lu}+(?!\p{Ll})|[\p{Ll}\p{Lo}]*)|([\p{Ll}\p{Lo}])[\p{Ll}\p{Lo}]*|_/gu, (all, digits, big, small) => digits ?? big ?? small ?? '');
/** The names a statement uses, in small letters. */
const statementNames = new WeakMap(), ofVariable = ({ value }) => value.replace(/^@+|[`'"]/gu, '');
function namesIn(model, node) {
  const { tree } = model.statementOf(node), known = statementNames.get(tree); if (known) return known;
  const found = new Set(), add = token => { if (typeof token?.value === 'string') found.add(token.value.toLowerCase()); };
  model.walk(tree, ({ kind, parts, alias, name, columns, hidden, token }) => { if (kind === 'type') return; if (kind === 'string' && isMaybeName(model, token)) add(token); if (kind === 'variable' && model.isMysql) found.add(ofVariable(token).toLowerCase()); for (const list of [parts, columns, hidden]) if (Array.isArray(list)) list.forEach(add); add(alias); add(name); }); statementNames.set(tree, found); return found;
}
/** An alias made of these letters that is still free: they themselves, then the first or the last of them, then one with a number. Letters with a number at their end come after the others. */
function freeName(model, node, letters) {
  const { dialect } = model, used = namesIn(model, node), isFree = name => !used.has(name.toLowerCase()) && canStand(name, dialect), text = letters || 'alias', [, base, count] = /^(.*?)(\d*)$/su.exec(text), numbered = isGood => { for (let at = count ? Number(count) + 1 : 2; ; at++) if (isGood(base + at)) return base + at; };
  if (!/^[\p{L}_][\p{L}\p{N}_$]*$/u.test(text)) return quoteName(used.has(text.toLowerCase()) ? numbered(name => !used.has(name.toLowerCase())) : text, dialect);
  const single = letters ? text.match(/\p{L}/gu) ?? [] : [], short = [single[0], single.at(-1)].filter(Boolean); return [...count ? [] : [text], ...short, ...count ? [text] : []].find(isFree) ?? numbered(isFree);
}
/** The letters an expression gives to its name. */
function lettersOf(model, node) {
  switch (node?.kind) {
    case 'name': return initials(node.parts.at(-1).value); case 'field': return initials(node.name.value); case 'call': return node.parts ? initials(node.parts.at(-1).value) : ''; case 'cast': return node.style === '::' ? '' : initials(model.text.slice(node.start).match(/^\w+(?=\s*\()/u)?.[0] ?? '') || lettersOf(model, node.value);
    case 'variable': return initials(ofVariable(node.token)); case 'assign': return lettersOf(model, node.target) + lettersOf(model, node.value); case 'index': case 'zone': return lettersOf(model, node.value); case 'collate': return model.dialect === 'sqlserver' ? '' : lettersOf(model, node.value) + initials(node.parts.at(-1).value); case 'tuple': return node.items.length ? lettersOf(model, node.items[0]) : ''; case 'array': return node.query ? 'a' : '';
    case 'system': return initials(node.token.value); case 'string': return isMaybeName(model, node.token) ? initials(node.token.value) : ''; case 'exists': return 'e'; case 'star': return initials(model.textOf(node)); case 'paren': return lettersOf(model, node.value); case 'binary': return lettersOf(model, node.left) + lettersOf(model, node.right);
    case 'is': case 'in': case 'like': return node.short ? '' : lettersOf(model, node.left) + (node.right ? lettersOf(model, node.right) : node.items ? node.items.map(item => lettersOf(model, item)).join('') : ''); case 'subquery': return lettersOfQuery(model, node.query); default: return '';
  }
}
/** Those of a query: of its tables and its column, or of its columns alone where there are more. Of a UNION the first two queries count. */
function lettersOfQuery(model, query) {
  switch (query?.kind) {
    case 'query': return query.with ? '' : lettersOfQuery(model, query.body); case 'group': return lettersOfQuery(model, query.query); case 'union': return query.left.kind === 'union' ? lettersOfQuery(model, query.left) : lettersOfQuery(model, query.left) + lettersOfQuery(model, query.right);
    case 'select': { const { items } = query, own = items.map(({ alias, expression }) => alias ? initials(alias.value) : lettersOf(model, expression)).join(''); return items.length === 1 ? lettersOfTables(model, query.from) + own : own; } default: return '';
  }
}
function lettersOfTables(model, from) {
  let found = ''; const add = node => { if (!node) return; if (node.kind === 'join') { add(node.left); add(node.right); } else if (node.alias) found += initials(node.alias.value); else if (node.kind === 'nested') add(node.inner); else if (node.kind === 'table') found += initials(node.parts.at(-1).value); else if (node.kind === 'derived') found += lettersOfQuery(model, node.query); };
  for (const item of from?.items ?? []) add(item); return found;
}
const withAlias = (model, node, at, letters) => [{ name: 'Introduce alias', edits: [insert(at, ` as ${freeName(model, node, letters)}`)] }];

/** Whether a text of MySQL stands in the quotes that names have elsewhere. */
const isMaybeName = (model, token) => model.isMysql && token.quote === '"';
/** Whether the result of a query has a name for an expression by itself. */
function hasOwnName(model, node) {
  const { kind, parts, token } = node; switch (kind) { case 'name': return !((model.dialect === 'oracle' || model.dialect === 'h2') && parts.length === 1 && parts[0].upper === 'ROWNUM'); case 'star': case 'field': return true; case 'string': return isMaybeName(model, token); case 'variable': return model.isMysql || !token.value.startsWith('@@'); case 'parameter': return model.isPostgres && token.value[0] === '$' || model.resolve(node).is === 'variable'; case 'system': return model.dialect === 'h2' && token.upper === 'USER'; default: return false; }
}
const SqlMissingColumnAliasesInspection = {
  check({ model, report }) {
    for (const { start, parent, expression, alias, target } of model.all('item')) if (parent.kind === 'select' && !alias && !target && !hasOwnName(model, expression)) report([start, expression.end], 'This column of the result has no name. An alias gives it one.', { fixes: withAlias(model, expression, expression.end, lettersOf(model, expression)) });
  }
};

const SqlDerivedTableAliasInspection = {
  dialects: ['mysql', 'mariadb', 'postgresql', 'sqlserver'],
  check({ model, dialect, report }) {
    for (const node of model.all('derived')) {
      if (node.alias || node.source || ['values', 'table-query'].includes(node.query.body?.kind) || node.lateral && dialect !== 'sqlserver' || model.text[node.start] !== '(' && !node.lateral) continue;
      report([node.start, node.queryEnd], 'A subquery in FROM needs an alias here.', { fixes: withAlias(model, node, node.queryEnd, lettersOfQuery(model, node.query)) });
    }
  }
};

// ---- Aliases that say nothing

const SqlRedundantAliasInspection = {
  check({ model, dialect, text, report }) {
    for (const node of model.all('table')) {
      const { alias, columns, parts } = node; if (!alias || parts.length > 1 || columns || alias.value !== parts[0].value || model.key(alias) !== model.key(parts[0])) continue;
      // An alias farther outside, or a WITH, keeps the original quiet.
      if (hasNameAround(node) || !isKnown(model, node) || !mayHaveAlias(node, dialect)) continue;
      report(alias, `The alias ${model.textOf(alias)} is the name of the table itself.`, { shown: 'warning', fixes: [{ name: 'Remove alias', edits: cutAlias(node, text) }] });
    }
  }
};
function hasNameAround(node) { for (let up = node.parent; up; up = up.parent) if (up.alias || up.kind === 'cte') return true; return false; }
/** Whether a table that a statement changes may have an alias at all, by the dialect. */
function mayHaveAlias({ parent, as }, dialect) {
  if (parent.kind === 'from' && (parent.parent.kind === 'delete' || parent.parent.target === parent)) parent = parent.parent;
  switch (parent.kind) {
    case 'insert': return dialect === 'postgresql' || dialect === 'cockroach'; case 'update': return dialect !== 'sqlserver' && (dialect !== 'sqlite' || Boolean(as)) && (dialect !== 'oracle' || !as);
    case 'delete': return (dialect !== 'sqlserver' || Boolean(parent.targets?.length)) && dialect !== 'h2' && (dialect !== 'sqlite' || Boolean(as)); default: return true;
  }
}
/** Whether the table is there. Of ONLY and PARTITION the original says nothing. */
function isKnown(model, node) { const relation = model.relationOf(node), before = model.text.slice(node.start, node.alias.start); return !relation.isUnknown && Boolean(relation.table || relation.cte) && node.start === node.parts[0].start && !/\bpartition\b/iu.test(before); }
/** AS and the alias go. What stands between the table and them, a comment or a hint, stays. */
function cutAlias({ alias, as }, text) { return !as ? [remove(text, alias)] : /^\s*$/u.test(text.slice(as.end, alias.start)) ? [remove(text, [as.start, alias.end])] : [[as.start, as.end, ''], remove(text, alias)]; }

module.exports = { SqlDerivedTableAliasInspection, SqlMissingColumnAliasesInspection, SqlRedundantAliasInspection };
