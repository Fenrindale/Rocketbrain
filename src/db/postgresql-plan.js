'use strict';

const { comparePlans, parseExact } = require('./explain-plan');
const { isName, quoted, shown, oneLine, folded, dependsOnEncoding, isWord, START, PART } = require('./postgresql-names');

// A blank, a name in quotation marks, a word, a whole number that nothing follows, or a sign.
const piece = new RegExp(`[ \\t\\r\\n\\f]+|"((?:[^"]|"")*)"|([${START}][${PART}]*)|(-?[0-9]{1,19})(?![.${PART}])|([*,.;=])`, 'yu');
const most = 32;
const unsupported = 'Estimate a single PostgreSQL SELECT with a table, projected columns, and an optional integer equality.';
const refuse = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_PLAN_QUERY' });
const timing = ['Actual Startup Time', 'Actual Total Time', 'Actual Rows', 'Actual Loops'];
const buffers = ['Shared', 'Local', 'Temp'].flatMap(pool => ['Hit', 'Read', 'Dirtied', 'Written'].map(kind => pool + ' ' + kind + ' Blocks'));
const ioTiming = ['I/O Read Time', 'I/O Write Time', 'Shared I/O Read Time', 'Shared I/O Write Time',
  'Local I/O Read Time', 'Local I/O Write Time', 'Temp I/O Read Time', 'Temp I/O Write Time'];
const exactNumber = value => typeof value === 'string' && /^[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/u.test(value);
const numericMetrics = (record, keys) => keys.filter(key => exactNumber(record?.[key])).map(key => ({ label: key, value: record[key] }));

/** The statement as its pieces: { quoted }, { word }, { number } or { sign }. Undefined where it has something else. */
function pieces(text) {
  const found = [];
  for (piece.lastIndex = 0; piece.lastIndex < text.length;) {
    const match = piece.exec(text);
    if (!match) return undefined;
    const [, quoted, word, number, sign] = match;
    if (quoted !== undefined) found.push({ quoted });
    else if (word || number || sign) found.push(word ? { word } : number ? { number } : { sign });
  }
  return found;
}

/** SELECT * or names FROM [name.]name [WHERE name = number] [;], with its names as they are written. */
function readStatement(text) {
  const found = pieces(text);
  let at = 0;
  const no = () => { throw refuse(unsupported); };
  const sign = value => found[at]?.sign === value && Boolean(++at);
  const keyword = value => found[at]?.word !== undefined && folded(found[at].word) === value && Boolean(++at);
  const name = () => found[at]?.word === undefined && found[at]?.quoted === undefined ? no() : found[at++];
  if (!found || !keyword('select')) no();
  const all = sign('*'), names = [];
  if (!all) do names.push(name()); while (sign(','));
  if (names.length > most || !keyword('from')) no();
  let schema, table = name(), column, literal;
  if (sign('.')) { schema = table; table = name(); }
  if (keyword('where')) {
    column = name();
    literal = sign('=') ? found[at++]?.number : undefined;
    if (literal === undefined) no();
  }
  sign(';');
  if (at !== found.length) no();
  return { all, names, schema, table, column, literal };
}

function parsePostgreSqlPlanQuery(sql, schema) {
  if (typeof sql !== 'string' || sql.length > 4096 || !isName(schema) || /^pg_|^information_schema$/.test(schema)) throw refuse(unsupported);
  const written = readStatement(sql), unsure = [];
  /** The name that the server takes for one of the statement. Behind a dot it takes every word for one. */
  function read(item, isBehindDot = false) {
    const name = item.word === undefined ? item.quoted.replaceAll('""', '"') : folded(item.word);
    if (item.word !== undefined && !isBehindDot && isWord(name)) throw refuse(`Put ${item.word} in quotation marks. Without them it is a word of PostgreSQL and no name.`);
    if (!isName(name)) throw refuse('Use names of 1 to 63 characters in the PostgreSQL statement.');
    if (item.word !== undefined && dependsOnEncoding(item.word)) unsure.push(name);
    return name;
  }
  if (written.schema && read(written.schema) !== schema) throw refuse('Use a table in the approved PostgreSQL schema.');
  const columns = written.all ? ['*'] : written.names.map(item => read(item)), table = read(written.table, Boolean(written.schema)), column = written.column && read(written.column);
  if (new Set(columns).size !== columns.length) throw refuse('Select each PostgreSQL plan column once.');
  const filter = column ? BigInt(written.literal) : undefined;
  if (filter !== undefined && (filter < -9223372036854775808n || filter > 9223372036854775807n)) {
    throw refuse('Use an integer equality value within PostgreSQL bigint range.');
  }
  const canonicalSql = 'SELECT ' + (written.all ? '*' : columns.map(quoted).join(', ')) + ' FROM ONLY ' + quoted(schema) + '.' + quoted(table) +
    (column ? ' WHERE ' + quoted(column) + ' = ' + filter : '');
  return { schema, table, columns, ...(written.all && { all: true }), predicate: column ? shown(column) + '=' + filter : '',
    ...(column && { filter: { column, value: String(filter) } }), ...(unsure.length && { unsure }), canonicalSql };
}

/**
 * What the worker is asked: the columns, none of them for *, and behind the approval of a measurement the comparison and the names of which only
 * the server knows how it reads them. No name holds the character between them.
 */
function wirePostgreSqlPlan(request, { scopeFingerprint = '', relation = '' } = {}) {
  return { columns: request.all ? '' : request.columns.join('\0'),
    payload: [scopeFingerprint, relation, request.filter?.column ?? '', request.filter?.value ?? '', ...(request.unsure ?? [])].join('\0') };
}

function normalizePostgreSqlPlan({ raw, relation, version, database, request, measured = false, scopeFingerprint, executionSql }) {
  const document = typeof raw === 'string' && Buffer.byteLength(raw) <= 65536 && parseExact(raw);
  if (!Array.isArray(document) || document.length !== 1 || !document[0]?.Plan) throw Error('PostgreSQL returned an invalid plan.');
  const nodes = [];
  function add(plan, parentId, depth) {
    if (!plan || typeof plan['Node Type'] !== 'string' || nodes.length >= 160 || depth > 20 ||
        (!measured && Object.keys(plan).some(key => key.startsWith('Actual '))) ||
        (measured && !timing.every(key => exactNumber(plan[key])))) {
      throw Error('PostgreSQL returned an unsupported or oversized plan for the selected capture mode.');
    }
    const id = 'node-' + (nodes.length + 1), kind = plan['Node Type'];
    const metrics = keys => keys.flatMap(key => typeof plan[key] === 'string' ? [{ label: key, value: plan[key] }] : []);
    const tags = metrics(['Schema', 'Relation Name', 'Index Name', 'Scan Direction', 'Parent Relationship']);
    const access = plan['Relation Name'] ? ' · ' + shown(plan['Relation Name']) : '';
    nodes.push({ id, parentId, depth, kind, name: kind + access, tags,
      costs: metrics(['Startup Cost', 'Total Cost']), rows: metrics(['Plan Rows', 'Plan Width']),
      expressions: metrics(['Filter', 'Index Cond', 'Recheck Cond', 'Sort Key']),
      ...(measured && { actual: numericMetrics(plan, [...timing, ...buffers, ...ioTiming]) }) });
    if (plan.Plans !== undefined && !Array.isArray(plan.Plans)) throw Error('PostgreSQL returned invalid plan children.');
    for (const child of plan.Plans || []) add(child, id, depth + 1);
    return id;
  }
  const [top] = document;
  if (!measured && Object.keys(top).some(key => key === 'Execution Time' || key === 'Triggers')) {
    throw Error('PostgreSQL returned runtime measurements for an estimated plan.');
  }
  if (measured && (!/^[a-f0-9]{64}$/u.test(scopeFingerprint || '') || typeof executionSql !== 'string' ||
      !exactNumber(top['Execution Time']) || !exactNumber(top['Planning Time']) ||
      !buffers.some(key => exactNumber(top.Plan[key])) || top.Triggers !== undefined &&
      (!Array.isArray(top.Triggers) || top.Triggers.length))) {
    throw Error('PostgreSQL returned incomplete measured timings, buffer statistics or unsupported trigger activity.');
  }
  const rootIds = [add(top.Plan, null, 0)];
  return { engine: 'postgresql', version, database, schema: request.schema, table: request.table, relation,
    format: 'json', measured, canonicalSql: request.canonicalSql, raw, nodes, rootIds, warnings: [],
    ...(scopeFingerprint && { scopeFingerprint, executionSql, boundPredicate: request.predicate }),
    ...(measured && { summary: numericMetrics(top, ['Planning Time', 'Execution Time']),
      planningBuffers: numericMetrics(top.Planning, [...buffers, ...ioTiming]) }) };
}

function comparePostgreSqlPlans(left, right) {
  if (left.relation !== right.relation || left.schema !== right.schema || left.canonicalSql !== right.canonicalSql) {
    throw Error('Choose two captures for the same PostgreSQL statement and relation.');
  }
  if (left.measured !== right.measured) {
    if (!left.scopeFingerprint || left.scopeFingerprint !== right.scopeFingerprint) {
      throw Error('Choose the reviewed estimate from the same PostgreSQL statement and verified relation shape.');
    }
    const comparison = comparePlans({ ...left, measured: false }, { ...right, measured: false });
    const metric = (node, label) => node?.values.find(item => item.label === label)?.value;
    const rowEstimates = comparison.rows.flatMap(row => {
      const estimate = left.measured ? row.after : row.before, runtime = left.measured ? row.before : row.after;
      const estimatedRows = metric(estimate, 'Plan Rows'), actualRowsPerLoop = metric(runtime, 'Actual Rows'), loops = metric(runtime, 'Actual Loops');
      return estimatedRows !== undefined && actualRowsPerLoop !== undefined ? [{ operator: runtime.name, estimatedRows, actualRowsPerLoop, loops }] : [];
    });
    return { ...comparison, baselineMeasured: left.measured, candidateMeasured: right.measured,
      sameReviewedScope: true, optimizerCostUnitsAreNotMilliseconds: true, rowEstimates };
  }
  return comparePlans(left, right);
}

function renderPostgreSqlPlan(plan) {
  return [plan.measured ? 'PostgreSQL Measured Plan' : 'PostgreSQL Estimated Plan', shown(plan.database) + '.' + shown(plan.schema) + ' · ' + plan.version,
    'Captured ' + plan.capturedAt, '', plan.canonicalSql, '',
    ...(plan.measured ? [...plan.summary.map(item => item.label + ' ' + item.value + ' ms'),
      ...plan.planningBuffers.map(item => 'Planning ' + item.label + ' ' + item.value), ''] : []),
    ...plan.nodes.map(node => {
      const indent = '  '.repeat(node.depth);
      return [indent + node.name, ...[...node.tags, ...node.costs, ...node.rows, ...node.expressions, ...(node.actual || [])]
        .map(item => indent + '  ' + item.label + '  ' + oneLine(item.value))].join('\n');
    }), '', plan.measured ? 'PostgreSQL executed the reviewed SELECT in a read-only transaction and rolled it back. Actual rows and node timing are per-loop averages. Optimizer costs use separate units.' :
      'Optimizer estimates only. PostgreSQL did not execute the SELECT.'].join('\n');
}

function renderPostgreSqlPlanReview(review) {
  const { estimate } = review;
  return ['PostgreSQL Read-Only Measurement Review', [estimate.database, estimate.schema, estimate.table].map(shown).join('.'),
    'Relation OID ' + estimate.relation, 'Reviewed scope SHA-256 ' + estimate.scopeFingerprint, '',
    'EXPLAIN (ANALYZE TRUE, BUFFERS TRUE, TIMING TRUE, SUMMARY TRUE, VERBOSE TRUE, COSTS TRUE, FORMAT JSON)',
    estimate.executionSql, ...(estimate.boundPredicate ? ['Bound integer ' + estimate.boundPredicate] : []), '',
    'Measurement executes this SELECT. The server holds a bounded SHARE UPDATE EXCLUSIVE lock on this one table during capture.',
    '', renderPostgreSqlPlan(estimate)].join('\n');
}

module.exports = { parsePostgreSqlPlanQuery, wirePostgreSqlPlan, normalizePostgreSqlPlan, comparePostgreSqlPlans, renderPostgreSqlPlan, renderPostgreSqlPlanReview };
