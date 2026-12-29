'use strict';

// The Operations Tree in Database Output is a console action. It does not use
// the saved, single-table plan reviews from the PostgreSQL profile editor.
const { validatePostgreSqlQuery } = require('./postgresql-jdbc');
const { parseExact } = require('./explain-plan');
const MAX_BYTES = 512 * 1024;

function selectForPlan(sql) {
  // The same scanner that checks for a single statement skips nested comments
  // and dollar strings. Pass the original text, including comments, to PostgreSQL.
  return validatePostgreSqlQuery(sql, { forPlan: true });
}

const invalid = () => Error('PostgreSQL returned an incomplete, invalid or oversized plan.');
const property = (label, value) => ({ label, value: (typeof value === 'object' ? JSON.stringify(value) : String(value)).slice(0, 2000) });
const metric = (key, label, value) => {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/u.test(value)) throw invalid();
  return { key, label, value };
};

/** JSON preserves the properties and nesting, including per-loop actuals.
 * Only estimates have a second, plain-text EXPLAIN. Never run ANALYZE twice. */
function consolePlan(raw, { measured = false, lines } = {}) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > MAX_BYTES) throw invalid();
  let data;
  try { data = parseExact(raw); } catch { throw invalid(); }
  if (!Array.isArray(data) || data.length !== 1 || !data[0]?.Plan) throw invalid();
  const [root] = data;
  if (measured !== Object.hasOwn(root, 'Execution Time')) throw invalid();
  const nodes = [{ id: 'select', depth: 0, name: 'Select', params: '', desc: '', properties: [property('Operation', 'select')] }];
  for (const [label, value] of Object.entries(root)) if (label !== 'Plan') nodes[0].properties.push(property(label, value));
  const visit = (plan, parentId, depth) => {
    const name = plan?.['Node Type'];
    if (!name || typeof name !== 'string' || depth > 24 || nodes.length >= 400 ||
        measured !== Object.hasOwn(plan, 'Actual Rows') || plan.Plans !== undefined && !Array.isArray(plan.Plans)) throw invalid();
    const id = 'operation-' + nodes.length;
    const rows = [metric('estimated_rows', 'Rows', plan['Plan Rows'])];
    const costs = [metric('estimated_total_cost', 'Total Cost', plan['Total Cost']),
      metric('estimated_first_row_cost', 'Startup Cost', plan['Startup Cost'])];
    const actual = measured ? [metric('actual_rows', 'Actual Rows', plan['Actual Rows']),
      metric('actual_total_time', 'Actual Total Time', plan['Actual Total Time']),
      metric('actual_startup_time', 'Actual Startup Time', plan['Actual Startup Time'])] : [];
    const names = [];
    if (plan['Relation Name']) names.push(property('Table', plan['Relation Name']));
    if (plan['Index Name']) names.push(property('Index', plan['Index Name']));
    const params = names.map(item => `${item.label.toLowerCase()}: ${item.value};`).join(' ');
    const properties = [property('Operation', name.toLowerCase()), ...names, rows[0], actual[0], costs[0], actual[1], costs[1], actual[2]].filter(Boolean);
    const omit = new Set(['Plans', 'Node Type', 'Relation Name', 'Index Name', 'Plan Rows', ...costs.map(m => m.label), ...actual.map(m => m.label)]);
    for (const [label, value] of Object.entries(plan)) if (!omit.has(label)) properties.push(property(label, value));
    const desc = ['Filter', 'Index Cond', 'Recheck Cond', 'Join Filter', 'Hash Cond', 'Merge Cond', 'Sort Key', 'Group Key']
      .filter(label => Object.hasOwn(plan, label)).map(label => `${label}: ${plan[label]}`).join(' · ');
    nodes.push({ id, parentId, depth, name, params, desc, properties, rows, costs, actual });
    for (const child of plan.Plans ?? []) visit(child, id, depth + 1);
  };
  visit(root.Plan, 'select', 1);
  const text = lines ? lines.join('\n') : raw;
  if (!text || Buffer.byteLength(text) > MAX_BYTES) throw invalid();
  // A JSON result is one value, even with more than 5,000 lines of indentation.
  return { engine: 'postgresql', measured, nodes, raw: text, rawTable: { columns: ['QUERY PLAN'], rows: lines ? lines.map(line => [line]) : [[raw]] } };
}

async function capturePostgreSqlPlan(source, sql, { measured = false, assertCurrent, cancellation, database, catalog, controller = new AbortController() } = {}) {
  if (source.engine !== 'postgresql' || source.dialect !== 'postgresql') throw Error('Use a dedicated PostgreSQL console.');
  const text = selectForPlan(sql);
  const { signal } = controller;
  const listener = cancellation?.onCancellationRequested?.(() => controller.abort());
  const check = () => {
    if (signal.aborted || cancellation?.isCancellationRequested) throw Error('Explain Plan was cancelled.');
    assertCurrent?.();
  };
  let connection;
  try {
    check();
    connection = await source.connect({ readOnly: true, autocommit: false, signal });
    const state = connection.state();
    if (!state.open || !state.readOnly || state.autocommit || !database || state.schema !== database || !catalog || state.catalog !== catalog)
      throw Error('The read-only plan connection must use the same PostgreSQL database and schema as the console.');
    const run = async (sql, maxRows = 1) => {
      check();
      const result = await connection.run(sql, { signal, timeoutMs: 15000, maxRows, maxBytes: MAX_BYTES });
      check();
      return result.results;
    };
    const values = async (sql, maxRows) => {
      const results = await run(sql, maxRows), first = results?.[0];
      if (results?.length !== 1 || first.columns?.length !== 1 || first.truncated || first.cut?.length || !first.rows?.length ||
          first.rows.some(row => row.length !== 1 || typeof row[0] !== 'string')) throw invalid();
      return first.rows.map(row => row[0]);
    };
    await run('SET TRANSACTION READ ONLY');
    await run("SET LOCAL statement_timeout = '10s'");
    await run('SET LOCAL standard_conforming_strings = on');
    if ((await values('SHOW transaction_read_only', 1))[0] !== 'on') throw Error('PostgreSQL did not confirm a read-only transaction.');
    const [raw] = await values(`EXPLAIN (FORMAT JSON, ANALYZE ${measured ? 'TRUE' : 'FALSE'})\n${text}`, 1);
    const lines = measured ? undefined : await values(`EXPLAIN (FORMAT TEXT)\n${text}`, 5000);
    return consolePlan(raw, { measured, lines });
  } finally {
    listener?.dispose();
    if (connection) {
      try { if (!connection.closed()) await connection.rollback(); }
      finally { await connection.close(); }
    }
  }
}

module.exports = { selectForPlan, consolePlan, capturePostgreSqlPlan };
