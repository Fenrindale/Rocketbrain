'use strict';

const { tokenize } = require('./sql-policy');

// DataGrip's Count Rows runs a COUNT statement on the server. Observed on DataGrip 2026.3:
//   SELECT n, label FROM big WHERE n > 0 ORDER BY n   -> SELECT COUNT(*) FROM big WHERE n > 0
//   WITH … SELECT x, x*2 AS y FROM c                  -> WITH … SELECT COUNT(*) FROM c
//   SELECT k, MAX(m) FROM big GROUP BY k ORDER BY k   -> SELECT COUNT(*) FROM (SELECT k, MAX(m) FROM big GROUP BY k) t
//   SELECT DISTINCT …                                 -> SELECT COUNT(*) FROM (SELECT DISTINCT …) t
//   … UNION ALL … ORDER BY n                          -> SELECT COUNT(*) FROM (… UNION ALL … ORDER BY n) t
// DataGrip keeps a top-level LIMIT on the COUNT statement, which counts every row; Rocketbrain counts the limited rows.
// Returns null for a statement that is not a row query.
function countRowsSql(sql, { sqlMode } = {}) {
  let tokens;
  try { tokens = tokenize(sql, true, { sqlMode }); } catch { return null; }
  if (!tokens.length) return null;
  let depth = 0;
  const top = [];
  for (const token of tokens) {
    if (token.kind === 'symbol' && token.value === ')') depth--;
    if (depth < 0) return null;
    if (depth === 0) top.push(token);
    if (token.kind === 'symbol' && token.value === '(') depth++;
  }
  if (depth !== 0) return null;
  const word = (token, ...names) => token?.kind === 'word' && names.includes(token.upper);
  if (!word(top[0], 'SELECT', 'WITH')) return null;
  const main = top.findIndex(token => word(token, 'SELECT'));
  if (main < 0) return null;
  const rest = top.slice(main + 1);
  if (rest.some(token => word(token, 'INTO', 'FOR', 'LOCK', 'PROCEDURE'))) return null;
  const base = tokens[0].start, body = sql.slice(base, tokens.at(-1).end);
  const at = token => token.start - base;
  const wrap = inner => `SELECT COUNT(*) FROM (${inner}) t`;
  if (rest.some(token => word(token, 'UNION', 'INTERSECT', 'EXCEPT'))) return wrap(body);
  const pair = (first, second) => rest.findIndex((token, index) => word(token, first) && word(rest[index + 1], second));
  const order = pair('ORDER', 'BY'), limit = rest.findIndex(token => word(token, 'LIMIT'));
  const withoutOrder = order < 0 ? body
    : (body.slice(0, at(rest[order])).trimEnd() + (limit > order ? ' ' + body.slice(at(rest[limit])) : ''));
  const grouped = word(rest[0], 'DISTINCT', 'DISTINCTROW') || pair('GROUP', 'BY') >= 0 ||
    rest.some(token => word(token, 'HAVING', 'WINDOW'));
  const from = rest.findIndex(token => word(token, 'FROM'));
  if (grouped || from < 0) return wrap(withoutOrder);
  const prefix = withoutOrder.slice(0, at(top[main])), tail = withoutOrder.slice(at(rest[from]));
  return limit < 0 ? `${prefix}SELECT COUNT(*) ${tail}` : wrap(`${prefix}SELECT 1 ${tail}`);
}

module.exports = { countRowsSql };
