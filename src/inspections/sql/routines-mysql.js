'use strict';

const os = require('node:os');
const { isAggregateName } = require('./model/aggregates');
const { replace } = require('./report');

// What only MySQL and MariaDB are strict about: the blank before the parenthesis of a function, the file of LOAD, and unions in parentheses.

const SPACE = 'Remove whitespace', TILDE = 'Expand tilde';

const MysqlSpaceAfterFunctionNameInspection = {
  dialects: ['mysql'],
  check({ model, dialect, text, report }) {
    // Without a blank they are functions; with one MySQL looks for a routine with this name.
    for (const call of model.all('call')) {
      const name = call.parts?.at(-1); if (!name || !isAggregateName(name.value, dialect)) continue; let { end } = name; while (/\s/u.test(text[end] ?? '')) end++;
      if (end > name.end) report([name.end, end], `MySQL takes ${model.textOf(name)} for its own function only when the parenthesis follows at once.`, { fixes: [{ name: SPACE, edits: [replace([name.end, end], '')] }] });
    }
  }
};

const MysqlLoadDataPathInspection = {
  dialects: ['mysql', 'mariadb'],
  check({ model, text, report }) {
    for (const { file } of model.all('load-data')) {
      if (file?.kind !== 'string' || file.isJoined) continue; const [, quote, rest] = /^(?:_\w+\s*|n)?(['"])~([/\\][^]*)\1$/iu.exec(text.slice(file.start, file.end)) ?? []; if (!quote) continue;
      // The new text always has single quotes, as in the original; what stood in double ones is written anew for them.
      const inside = quote === "'" ? rest : rest.replaceAll('""', '"').replaceAll("'", "''"), home = os.homedir().replaceAll('\\', '\\\\').replaceAll("'", "''");
      report(file, 'MySQL does not know ~ in a path: write the whole path of the folder.', { shown: 'weak', fixes: [{ name: TILDE, edits: [replace(file, `'${home}${inside}'`)] }] });
    }
  }
};

// Where a subquery is a part of these, its own parentheses are no more than those the grammar asks for.
const OPERANDS = new Set(['binary', 'like', 'in', 'is', 'exists', 'quantified', 'collate', 'raise']), SETS = new Set(['UNION', 'INTERSECT', 'EXCEPT']);
const isOperand = node => node.parent.kind === 'item' ? node.parent.alias !== undefined : OPERANDS.has(node.parent.kind) && !(node.parent.kind === 'in' && node.parent.items?.includes(node));
/** Whether the server of the data source can read them: MySQL from 8.0 and MariaDB from 10.4 on. Without a data source nobody knows. */
function readsNested(version) {
  const [, major, minor, maria] = /^(?:5\.5\.5-)?(\d+)\.(\d+)(?:.*(mariadb))?/iu.exec(version ?? '') ?? []; if (!major) return false; return maria ? Number(major) > 10 || Number(major) === 10 && Number(minor) >= 4 : Number(major) >= 8;
}

const MysqlParsingInspection = {
  dialects: ['mysql', 'mariadb'],
  check({ model, report }) {
    if (readsNested(model.catalog?.serverVersion)) return;
    for (const query of model.all('query')) {
      const { parent } = query; if (parent?.kind === 'group') continue; let found;
      switch (parent?.kind) {
        case 'subquery': found = nested(query, !isOperand(parent)); break;
        // In FROM and WITH the parentheses may stand around the first query as often as one likes. In FROM they need an alias.
        case 'derived': found = nested(query, !parent.alias && !parent.lateral && parent.parent.kind === 'from' && parent.parent.items.length === 1, parent.alias !== undefined && !parent.lateral); break; case 'cte': found = nested(query, false, true); break; default: found = nested(query, false);
      }
      if (!found) continue; const { left, operator } = found, word = SETS.has(operator) && operatorOf(model, left, operator); if (word) report(word, `Before version 8.0 MySQL cannot read ${operator} in parentheses.`, { shown: 'weak' });
    }
  }
};
/**
 * The first union that is a part of another one or stands in parentheses, the innermost of those in one another. INTERSECT beside UNION is a part of it. isNested: the query itself stands in
 * parentheses. isFree: those around its beginning do not count.
 */
function nested(query, isNested, isFree = false) {
  const visit = (body, isFirst, isPart) => {
    if (body?.kind === 'group') return nested(body.query, !(isFree && isFirst), isFree && isFirst); if (body?.kind !== 'union') return undefined; const isInner = side => side.kind === 'union' && side.operator !== body.operator && (side.operator === 'INTERSECT' || body.operator === 'INTERSECT');
    const { left, right } = body; return visit(left, isFirst, isInner(left) && !(isFree && isFirst)) ?? visit(right, false, isInner(right)) ?? (isPart ? firstOf(body) : undefined);
  }; return visit(query.body, true, isNested);
}
/** The first of the unions in a row. */
const firstOf = body => { while (body.left.kind === 'union') body = body.left; return body; };
/** UNION, INTERSECT or EXCEPT behind the left query, whose closing parentheses are no part of it. */
function operatorOf(model, left, operator) { for (let at = model.tokenAt(left.end - 1); at < model.tokens.length; at++) if (model.tokens[at].start >= left.end && model.tokens[at].upper === operator) return model.tokens[at]; return undefined; }

module.exports = { MysqlLoadDataPathInspection, MysqlParsingInspection, MysqlSpaceAfterFunctionNameInspection };
