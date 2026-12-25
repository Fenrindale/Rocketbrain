'use strict';

const aliases = require('./select-aliases');
const coalesce = require('./select-coalesce');
const constants = require('./select-constant');
const { finished } = require('./select-edits');
const limits = require('./select-limits');
const { remove } = require('./report');
const rows = require('./select-rows');

// Inspections of queries: what stands in SELECT, WHERE, GROUP BY and ORDER BY and in the expressions there.

const SqlRedundantElseNullInspection = {
  check({ model, report, text }) {
    for (const node of model.all('case')) {
      // Inside another CASE the original says nothing, even where a query lies between them.
      if (node.otherwise?.kind !== 'null' || model.ancestor(node, 'case')) continue; const place = [node.elseToken.start, node.otherwise.end];
      report(place, 'ELSE NULL can be left out: the result is NULL without it, too.', { shown: 'unused', fixes: [{ name: 'Delete element', edits: [remove(text, place)] }] });
    }
  }
};

module.exports = Object.fromEntries(Object.entries({ ...aliases, ...coalesce, ...constants, ...limits, ...rows, SqlRedundantElseNullInspection }).map(([id, inspection]) => [id, finished(inspection)]));
