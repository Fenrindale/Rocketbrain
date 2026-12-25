'use strict';

const { remove, replace } = require('./report');
const { isFollowed } = require('./select-places');
const { valuesOf } = require('./select-values');

// COALESCE and what does the same: arguments that are never used, and CASE, IF, IIF and DECODE that one could write in the other way.

// These want at least two arguments of COALESCE.
const WANTS_TWO = new Set(['sqlite', 'oracle', 'sqlserver']);
const WHOLE = new Set(['name', 'number', 'string', 'null', 'boolean', 'literal', 'variable', 'parameter', 'system', 'call', 'paren', 'tuple', 'subquery', 'exists', 'case', 'field', 'index', 'array', 'default', 'attribute', 'star']);
const LEVELS = { OR: 1, XOR: 2, AND: 3, '|': 6, '&': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '||': 9, '*': 10, '/': 10, '%': 10, DIV: 10, MOD: 10, '^': 11 }, COMPARE = 5, HIGHEST = 20;
/** How tightly an expression holds together, from OR to a name. */
const levelOf = node => { switch (node.kind) { case 'binary': return LEVELS[node.operator] ?? COMPARE; case 'not': return 4; case 'is': case 'in': case 'between': case 'like': case 'assign': return COMPARE; case 'unary': return 12; case 'cast': return node.style === '::' ? 13 : HIGHEST; default: return WHOLE.has(node.kind) ? HIGHEST : 0; } };
const nameOf = node => node.kind === 'call' && !node.of && !node.opaque && node.parts ? node.parts.at(-1).value.toLowerCase() : '';
/** The name of a call with all its parts: main.coalesce. */
const wholeName = node => [node.parts[0].start, node.parts.at(-1).end];
/** Whether PostgreSQL wants parentheses around everything but a call there: as the key of an index and behind ON CONFLICT. */
const isKey = (model, call) => model.isPostgres && (call.parent.kind === 'create-index' && call.parent.where !== call || call.parent.kind === 'sort' && call.parent.parent.kind === 'conflict');
/** An argument as it is written in the place of its call: in parentheses where the operator around it would take it apart. */
function standingFor(model, call, item) {
  const text = model.textOf(item), { parent } = call; if (isKey(model, call)) return ['name', 'call', 'paren'].includes(item.kind) ? text : `(${text})`; if (item.kind === 'subquery') return text[0] === '(' ? text : `(${text})`; if (!['binary', 'not', 'is', 'in', 'between', 'like', 'unary', 'cast', 'collate', 'zone', 'index', 'field'].includes(parent.kind) || parent.kind === 'in' && parent.left !== call || parent.kind === 'cast' && parent.style !== '::' || parent.kind === 'index' && parent.value !== call) return text;
  const own = levelOf(item), around = parent.kind === 'binary' ? levelOf(parent) : parent.kind === 'not' ? 4 : ['is', 'in', 'between', 'like'].includes(parent.kind) ? COMPARE + (parent.left === call ? 0 : 0.5) : HIGHEST; return own < around || own === around && own < HIGHEST && (parent.kind === 'binary' && (parent.right === call || own === COMPARE) || own === COMPARE) ? `(${text})` : text;
}
/** An expression as one side of a comparison. */
const asSide = (model, item) => levelOf(item) <= COMPARE ? `(${model.textOf(item)})` : model.textOf(item);

const SqlRedundantCodeInCoalesceInspection = {
  check({ model, dialect, text, report }) {
    const values = valuesOf(model), told = (place, message, name, edits) => report(place, message, { shown: 'unused', fixes: [{ name, edits }] });
    for (const node of model.all('call')) {
      if (nameOf(node) !== 'coalesce' || !node.items.length) continue; const { items, commas } = node, sure = isFollowed(node) && !(dialect === 'oracle' && model.ancestor(node, 'is')) ? items.findIndex(item => values.neverNull(item)) : -1, isEnd = sure >= 0 && sure < items.length - 1, alone = item => [replace(node, standingFor(model, node, item))];
      if (items.length === 1 || sure === 0 && isEnd) told(wholeName(node), items.length === 1 ? 'COALESCE has only this argument to choose from.' : 'The first argument is never NULL, so COALESCE always gives it.', 'Replace with first argument', alone(items[0]));
      // With one argument left, the call says no more than the argument alone, and some databases refuse it.
      const left = isEnd ? sure + 1 : items.length, isTooFew = count => count === 1 && WANTS_TWO.has(dialect);
      items.forEach((item, at) => {
        if (item.kind !== 'null' || at >= left) return; const others = items.filter(other => other !== item);
        told(item, 'COALESCE skips a NULL, so this argument does nothing.', 'Delete argument', !others.length ? [replace(node, model.textOf(item))] : isTooFew(others.length) ? alone(others[0]) : [at < commas.length ? remove(text, [item.start, items[at + 1].start]) : remove(text, [commas[at - 1].start, item.end])]);
      });
      if (isEnd) told([items[sure].end, items.at(-1).end], 'These arguments are never used: the one before them is never NULL.', 'Delete element', isTooFew(sure + 1) ? alone(items[0]) : [remove(text, [items[sure].end, items.at(-1).end])]);
    }
  }
};

const PLAIN = new Set(['name', 'variable', 'number', 'string', 'null', 'boolean', 'literal', 'star']);
const isPlain = (model, node) => PLAIN.has(node.kind) && !(node.kind === 'literal' && model.isPostgres) && !((model.dialect === 'oracle' || model.dialect === 'h2') && node.kind === 'name' && node.parts.at(-1).upper === 'ROWNUM');
/** Whether two of these mean the same: the same column, or the same constant. */
function isSame(model, a, b) {
  if (a.kind !== b.kind || !PLAIN.has(a.kind)) return false; if (a.kind !== 'name') return model.textOf(a) === model.textOf(b); if (a.parts.length === b.parts.length && a.parts.every((part, at) => model.same(part, b.parts[at]))) return true;
  // NEW.a and OLD.a are columns of one table, but not the same.
  const mine = model.resolve(a), other = model.resolve(b), tableOf = ({ parts }, { relation }) => parts.length > 1 ? model.key(parts.at(-2)) : relation?.key; return mine.is === 'column' && other.is === 'column' && mine.column.key === other.column.key && mine.relation?.node === other.relation?.node && tableOf(a, mine) === tableOf(b, other);
}
const SqlCaseVsCoalesceInspection = {
  options: { preferCase: false },
  check({ model, dialect, option, report }) {
    const ofCase = option('preferCase') ? 'offered' : 'weak', ofCall = option('preferCase') ? 'weak' : 'offered', isLower = dialect === 'sqlite' || model.isPostgres, word = isLower ? 'coalesce' : 'COALESCE';
    for (const node of model.all('case')) {
      if (node.subject || !node.branches.every(({ when, then }) => when.kind === 'is' && when.test === 'NULL' && when.not && !when.short && isSame(model, when.left, then))) continue;
      const items = [...node.branches.map(({ then }) => then), ...node.otherwise ? [node.otherwise] : []].map(item => model.textOf(item)); if (items.length === 1 && WANTS_TWO.has(dialect)) items.push('NULL');
      report(node.token, 'This CASE gives the first value that is not NULL, as COALESCE does.', { shown: ofCase, fixes: [{ name: `Replace with '${word}' call`, edits: [replace(node, `${word}(${items.join(', ')})`)] }] });
    }
    for (const node of model.all('call')) {
      const { items } = node; if (nameOf(node) !== 'coalesce' || items.length < 2 || !items.slice(0, -1).every(item => isPlain(model, item))) continue; const words = items.map(item => model.textOf(item)), last = words.pop(), made = `CASE ${words.map(item => `WHEN ${item} IS NOT NULL THEN ${item}`).join(' ')} ELSE ${last} END`;
      report(wholeName(node), 'A CASE expression can do the work of this COALESCE.', { shown: ofCall, fixes: [{ name: 'Replace with CASE expression', edits: [replace(node, isKey(model, node) ? `(${made})` : made)] }] });
    }
  }
};

const CALLS = { mysql: 'IF', mariadb: 'IF', sqlserver: 'IIF', oracle: 'DECODE' };
const SqlCaseVsIfInspection = {
  options: { preferCase: false }, dialects: Object.keys(CALLS),
  check({ model, dialect, option, report }) {
    const word = CALLS[dialect], isDecode = dialect === 'oracle', ofCase = option('preferCase') ? 'offered' : 'weak', ofCall = option('preferCase') ? 'weak' : 'offered', textOf = item => model.textOf(item);
    for (const node of model.all('case')) {
      const { subject, branches: [{ when, then }], otherwise } = node; // DECODE takes two NULL for the same, CASE never does.
      if (node.branches.length > 1 || !otherwise || isDecode && (!subject || when.kind === 'null' || !isInQuery(node))) continue;
      const head = isDecode ? `${textOf(subject)}, ${textOf(when)}` : subject ? `${asSide(model, subject)} = ${asSide(model, when)}` : textOf(when);
      report(node.token, `A CASE with a single WHEN can be written as ${word}.`, { shown: ofCase, fixes: [{ name: `Replace with '${word}' call`, edits: [replace(node, `${word}(${head}, ${textOf(then)}, ${textOf(otherwise)})`)] }] });
    }
    for (const node of model.all('call')) {
      const { items } = node; if (nameOf(node) !== word.toLowerCase() || (isDecode ? items.length < 4 || items.length % 2 : items.length !== 3)) continue; const last = textOf(items.at(-1)); let words;
      if (!isDecode) words = `CASE WHEN ${textOf(items[0])} THEN ${textOf(items[1])}`;
      else {
        const pairs = []; for (let at = 1; at < items.length - 1; at += 2) pairs.push([items[at], textOf(items[at + 1])]); const hasNull = pairs.some(([when]) => when.kind === 'null'), side = asSide(model, items[0]);
        words = `CASE${hasNull ? '' : ` ${textOf(items[0])}`} ${pairs.map(([when, then]) => `WHEN ${!hasNull ? textOf(when) : when.kind === 'null' ? `${side} IS NULL` : `${side} = ${asSide(model, when)}`} THEN ${then}`).join(' ')}`;
      }
      report(wholeName(node), `A CASE expression can do the work of this ${word}.`, { shown: ofCall, fixes: [{ name: 'Replace with CASE expression', edits: [replace(node, `${words} ELSE ${last} END`)] }] });
    }
  }
};
/** Whether an expression belongs to a statement of SQL. PL/SQL alone does not know DECODE. */
function isInQuery(node) { for (let up = node.parent; up; up = up.parent) { if (['query', 'insert', 'update', 'delete', 'merge'].includes(up.kind)) return true; if (['block', 'create-routine', 'package'].includes(up.kind)) return false; } return false; }

module.exports = { SqlCaseVsCoalesceInspection, SqlCaseVsIfInspection, SqlRedundantCodeInCoalesceInspection };
