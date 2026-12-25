'use strict';

const { remove } = require('./report');

// Inspections of what a query ends with, ORDER BY and LIMIT, and of the number of its joins.

/** The only SELECT of a query, undefined where it is a UNION or has parentheses around it. */
const selectOf = query => query?.kind === 'query' && query.body.kind === 'select' ? query.body : undefined;
const fixOf = (text, place) => [{ name: 'Delete element', edits: [remove(text, place)] }];

const HAS_FETCH = new Set(['postgresql', 'cockroach', 'oracle', 'h2']);
const SqlRedundantLimitInspection = {
  check({ model, dialect, text, report }) {
    for (const { query: { query } } of model.all('exists')) {
      const select = selectOf(query); if (!select || query.with) continue; const limits = [...select.top ? [select.top] : [], ...select.limits ?? [], ...query.limits ?? []];
      // Which rows an OFFSET leaves does matter, and with LIMIT 0 there are none.
      if (limits.some(limit => limit.offset || limit.word === 'OFFSET' || limit.count && /^\(?0\)?$/u.test(model.textOf(limit.count)))) continue;
      for (const limit of limits) if (limit.word !== 'FETCH' || HAS_FETCH.has(dialect)) report(limit, `EXISTS only asks for a row, so ${limit.word} changes nothing.`, { fixes: fixOf(text, limit) });
    }
  }
};

const SqlMultipleLimitClausesInspection = {
  check({ model, text, report }) {
    for (const query of model.all('query')) {
      const top = selectOf(query)?.top, others = query.limits?.filter(limit => limit.word !== 'OFFSET'); if (!top || !others?.length) continue;
      for (const limit of [top, ...others]) report(limit, 'This query limits the number of its rows more than once.', { fixes: fixOf(text, limit) });
    }
  }
};

// Where the original looks into WITHIN GROUP, and where into an ORDER BY among the arguments of a call.
const IN_WITHIN = new Set(['mysql', 'mariadb', 'oracle', 'sqlserver']), IN_CALL = new Set(['postgresql', 'cockroach']);
const SqlRedundantOrderingDirectionInspection = {
  check({ model, dialect, text, report }) {
    for (const order of model.all('order-by')) {
      // An ORDER BY inside another one the original leaves alone.
      const { parent } = order; if (model.ancestor(order, 'order-by') || parent.kind === 'call' && (parent.within === order ? !IN_WITHIN.has(dialect) : parent.order === order && !IN_CALL.has(dialect))) continue;
      for (const { direction, directionToken } of order.items) if (direction === 'ASC') report(directionToken, 'ASC can be left out: rows are sorted that way anyway.', { fixes: fixOf(text, directionToken) });
    }
  }
};

const SqlJoinCountInspection = {
  options: { maxJoinCount: 3 },
  check({ model, option, report }) {
    const most = Number(option('maxJoinCount'));
    for (const select of model.all('select')) {
      const items = select.from?.items; if (!items) continue; const left = [...items];
      // As in the original all the commas together count as one. Parentheses with an alias are a table of their own.
      let count = items.length > 1 ? 1 : 0;
      while (left.length) { const node = left.pop(); if (node.kind === 'nested') { if (!node.alias) left.push(node.inner); } else if (node.kind === 'join') { if (!node.comma) count++; left.push(node.left, node.right); } }
      if (count > most && !(items.length === 1 && items[0].kind === 'nested')) report([items[0].start, items.at(-1).end], `This query joins its tables ${count} times, and ${most} is the most.`);
    }
  }
};

const MsOrderByInspection = {
  dialects: ['sqlserver'],
  check({ model, text, report }) {
    for (const query of model.all('query')) {
      const { order, limits, output } = query; if (!order || limits?.length || output && output.word !== 'BROWSE') continue; const isInside = model.ancestor(query, 'select', 'cte', 'order-by'), view = !isInside && query.parent?.kind === 'create-view' && !query.parent.isAlter && selectOf(query); if (!isInside && !view) continue;
      let last = query.body; while (last.kind === 'union' || last.kind === 'group') last = last.kind === 'union' ? last.right : last.query.body; if (last.top) continue;
      report(order, 'SQL Server sorts here only together with TOP, OFFSET, FETCH, FOR XML or FOR JSON.', { fixes: fixOf(text, order) });
    }
  }
};

module.exports = { MsOrderByInspection, SqlJoinCountInspection, SqlMultipleLimitClausesInspection, SqlRedundantLimitInspection, SqlRedundantOrderingDirectionInspection };
