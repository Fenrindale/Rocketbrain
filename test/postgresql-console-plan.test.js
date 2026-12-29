'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { consolePlan, selectForPlan, capturePostgreSqlPlan } = require('../src/db/postgresql-console-plan');
const { flameSegments } = require('../src/db/explain-plan-graphics');
const { registerExplainPlans } = require('../src/db/explain-plan-vscode');

const query = 'select title from sales.item where id = 7 order by title;';
const where = { catalog: 'books', database: 'sales' };
function planJson(measured) {
  const actual = measured ? { 'Actual Rows': 0, 'Actual Loops': 1, 'Actual Startup Time': 0.1, 'Actual Total Time': 0.23 } : {};
  const scanned = { 'Node Type': 'Index Scan', 'Relation Name': 'item', 'Index Name': 'item_pkey', 'Index Cond': '(id = 7)',
    'Plan Rows': 1, 'Startup Cost': 0.15, 'Total Cost': 8.17, 'Parallel Aware': false, ...actual };
  return JSON.stringify([{ Plan: { 'Node Type': 'Sort', 'Sort Key': ['title'], 'Plan Rows': 1,
    'Startup Cost': 8.18, 'Total Cost': 8.18, Plans: [scanned], ...actual },
  ...(measured && { Planning: {}, 'Planning Time': 0.12, Triggers: [], 'Execution Time': 0.35 }) }]).replace('8.17', '8.170');
}

test('the PostgreSQL console explains one SELECT, with its quoted strings, names and CTEs intact', () => {
  for (const sql of [query, 'with q as (select 1) select * from q', 'select "order", $$;$$ from sales.item;', "select 'a; b'",
    '--report;\n/* A /* B */ C */ select $tag$;delete from x$tag$;']) assert.equal(selectForPlan(sql), sql);
  for (const sql of ['show all', 'explain analyze select 1', 'select 1; select 2', 'select 1 into t',
    '/* select */ show all', '-- select 1\nexplain select 2', 'select $$;$$; delete from t',
    'with x as (delete from t returning id) select * from x', 'select nextval(\'s\')', 'select * from item for update', 'select pg_advisory_lock(1)'])
    assert.throws(() => selectForPlan(sql));
});

test('the operations tree keeps exact costs, zero actual rows, names, properties and the original output', () => {
  for (const measured of [false, true]) {
    const raw = planJson(measured);
    const report = consolePlan(raw, { measured, lines: measured ? undefined : ['Sort', '  -> Index Scan'] });
    const [root, sort, scan] = report.nodes;
    assert.deepEqual(report.nodes.map(n => n.name), ['Select', 'Sort', 'Index Scan']);
    assert.deepEqual([sort.parentId, scan.parentId], [root.id, sort.id]);
    assert.deepEqual(scan.params, 'table: item; index: item_pkey;');
    assert.equal(scan.costs[0].value, '8.170');
    assert.equal(scan.desc, 'Index Cond: (id = 7)');
    assert.equal(scan.properties.find(item => item.label === 'Parallel Aware').value, 'false');
    assert.ok(flameSegments(report.nodes, 'total').segments.length);
    assert.equal(root.properties.some(item => item.label === 'Execution Time'), measured);
    assert.equal(scan.actual[0]?.value, measured ? '0' : undefined);
    assert.deepEqual(report.rawTable.columns, ['QUERY PLAN']);
    assert.deepEqual(report.rawTable.rows, measured ? [[raw]] : [['Sort'], ['  -> Index Scan']]);
    assert.throws(() => consolePlan(raw, { measured: !measured }), /invalid/);
  }
  for (const bad of ['{}', '{', '[{"Plan": {}}]', ' '.repeat(524289)]) assert.throws(() => consolePlan(bad), /invalid/);
});

function setup(measured = false) {
  const state = { schema: 'sales', catalog: 'books', readOnly: true, open: true, autocommit: false };
  const events = [], result = value => ({ columns: [{ name: 'QUERY PLAN' }], rows: [[value]] });
  const source = { engine: 'postgresql', dialect: 'postgresql', async connect(options) {
    events.push('open');
    assert.equal(options.readOnly, true);
    assert.equal(options.autocommit, false);
    return { state: () => state, closed: () => false, run: async (sql, { signal }) => {
      events.push(sql);
      assert.equal(signal, options.signal);
      if (sql.startsWith('SHOW')) return { results: [result(state.confirmed ?? 'on')] };
      if (sql.startsWith('EXPLAIN')) return { results: [{ ...result(sql.includes('FORMAT JSON') ? planJson(measured) : 'Sort'), ...state.flags }] };
      return { results: [] };
    }, rollback: async () => events.push('rollback'), close: async () => events.push('close') };
  } };
  return { source, state, events };
}

test('PostgreSQL measurement executes once, on a separate read-only connection, then rolls back', async () => {
  for (const measured of [false, true]) {
    const { source, events } = setup(measured);
    const report = await capturePostgreSqlPlan(source, query, { ...where, measured });
    assert.equal(report.measured, measured);
    assert.deepEqual(events.slice(0, 2), ['open', 'SET TRANSACTION READ ONLY']);
    assert.deepEqual(events.slice(-2), ['rollback', 'close']);
    assert.equal(events.filter(sql => sql.startsWith('EXPLAIN')).length, measured ? 1 : 2);
    assert.equal(events.filter(sql => sql.includes('ANALYZE TRUE')).length, Number(measured));
  }
});

test('a stale, writable or cancelled connection cannot dispatch a plan and partial results are discarded', async () => {
  for (const change of [{ schema: 'archive' }, { catalog: 'other' }, { readOnly: false }, { autocommit: true }, { confirmed: 'off' },
    { flags: { cut: [[0, 0]] } }, { flags: { truncated: true } }]) {
    const { source, state, events } = setup();
    Object.assign(state, change);
    await assert.rejects(capturePostgreSqlPlan(source, query, where), /read-only|invalid/);
    if (!change.flags) assert.ok(!events.some(sql => sql.startsWith('EXPLAIN')));
    assert.deepEqual(events.slice(-2), ['rollback', 'close']);
  }
  const { source, events } = setup();
  await assert.rejects(capturePostgreSqlPlan({ ...source, engine: 'custom-jdbc' }, query, where), /dedicated/);
  await assert.rejects(capturePostgreSqlPlan(source, query, { ...where, cancellation: { isCancellationRequested: true } }), /cancelled/);
  assert.deepEqual(events, []);
  await assert.rejects(capturePostgreSqlPlan(source, query, { ...where, assertCurrent() {
    if (events.includes('SHOW transaction_read_only')) throw Error('connection changed');
  } }), /changed/);
  assert.ok(!events.some(sql => sql.startsWith('EXPLAIN')));
  assert.deepEqual(events.slice(-2), ['rollback', 'close']);
});

test('Explain Analyse honours the selected statement and rechecks the reviewed PostgreSQL console before dispatch', async () => {
  const commands = new Map(), text = query + '\nselect 2;', published = [], executed = [];
  const document = { uri: { toString: () => 'file:///console.sql' }, languageId: 'sql', version: 1, getText: () => text, offsetAt: p => p };
  const editor = { document, selection: { active: 1, start: 1, end: 1, isEmpty: true } };
  const target = { kind: 'profile', dialect: 'postgresql', label: 'Books', connectionId: 1, sourceVersion: 1, sessionId: 's' };
  let choose, approve;
  const database = { isProfileSql: () => true, captureExplainTarget: () => ({ ...target }), connectConsole: async () => true,
    chooseStatementToExplain: async () => choose, publishQueryPlan: async report => published.push(report),
    measureQueryPlan: async (sql, options) => { assert.equal(options.confirmed, true); executed.push(sql); return consolePlan(planJson(true), { measured: true }); } };
  const vscode = { commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; } },
    window: { activeTextEditor: editor, withProgress: (_, work) => work({}, {}), showErrorMessage: async error => { throw Error(error); },
      showWarningMessage: async (_, options, button) => { assert.equal(options.modal, true); return approve?.(button); } },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 15 } };
  registerExplainPlans({ subscriptions: [], secrets: {} }, vscode, { database, outputOnly: true });
  const run = commands.get('rocketbrain.sql.measurePlan');
  const chooseStatement = database.chooseStatementToExplain;
  database.chooseStatementToExplain = async () => { target.connectionId++; return editor.selection; };
  await assert.rejects(run(), /changed/);
  await assert.rejects(commands.get('rocketbrain.sql.explainVisual')(), /changed/);
  database.chooseStatementToExplain = chooseStatement;
  choose = null;
  await run();
  choose = { start: 0, end: query.length, active: query.length, isEmpty: false };
  await run();
  approve = button => { target.connectionId++; return button; };
  await assert.rejects(run(), /changed/);
  approve = button => { document.version++; return button; };
  await assert.rejects(run(), /changed/);
  approve = button => { vscode.workspace.isTrusted = false; return button; };
  await assert.rejects(run(), /trusted/);
  vscode.workspace.isTrusted = true;
  target.sourceVersion = document.version;
  approve = button => { target.dialect = 'sqlite'; return button; };
  await assert.rejects(run(), /changed/);
  target.dialect = 'postgresql';
  assert.deepEqual(executed, []);
  approve = button => button;
  await run();
  assert.deepEqual(executed, [query]);
  assert.equal(published.length, 1);
});

test('Cancel Running Statements stops a PostgreSQL measurement and leaves the console available', async t => {
  const { LiveConsoleService } = require('../src/db/live/console-service');
  const { source, events } = setup(true), original = source.connect;
  const wait = Promise.withResolvers();
  let interrupted = false;
  source.connect = async options => {
    if (!options.readOnly) return { server: {}, onLost() {}, state: () => ({ open: true, schema: 'sales', catalog: 'books' }),
      closed: () => false, close: async () => { interrupted = true; } };
    const separate = await original(options), run = separate.run;
    separate.run = (sql, args) => {
      if (!sql.startsWith('EXPLAIN')) return run(sql, args);
      wait.resolve();
      return new Promise((_, reject) => args.signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true }));
    };
    return separate;
  };
  source.close = async () => {};
  const service = new LiveConsoleService(source);
  t.after(() => service.dispose());
  const sessionId = 'one', state = await service.openSession(sessionId, { readOnly: false });
  const options = { sessionId, expectedConnectionId: state.connectionId, confirmed: true };
  await assert.rejects(service.measureQueryPlan(query, { ...options, confirmed: false }), /Approve/);
  await assert.rejects(service.explainQueryPlan(query, { ...options, expectedConnectionId: -1 }), /reconnected/);
  assert.deepEqual(events, []);
  const pending = service.measureQueryPlan(query, options);
  await Promise.race([wait.promise, pending]);
  assert.equal(service.getSessionState(sessionId).busy, true);
  await assert.rejects(service.explainQueryPlan(query, options), /running query/);
  await service.cancel(sessionId);
  await assert.rejects(pending, /cancelled/);
  assert.deepEqual(events.slice(-2), ['rollback', 'close']);
  assert.equal(interrupted, false);
  assert.deepEqual(service.getSessionState(sessionId), state);
});

test('the plan actions use the dialect of the console when finding a statement at the caret', async () => {
  const executions = [], target = { kind: 'profile', label: 'Books', dialect: 'postgresql' };
  const run = async sql => { executions.push(sql); return {}; };
  const database = { isProfileSql: () => true, captureExplainTarget: () => ({ ...target }), publishQueryPlan: async () => {},
    explainQueryPlan: run, measureQueryPlan: run };
  const vscode = { commands: { registerCommand() { return { dispose() {} }; } }, workspace: { isTrusted: true } };
  const actions = registerExplainPlans({ subscriptions: [], secrets: {} }, vscode, { database, outputOnly: true });
  const capture = sql => {
    const text = `select 1;\n${sql}\nselect 3;`, at = text.indexOf('here');
    return { document: { languageId: 'sql', version: 1, uri: 'console.sql', getText: () => text, offsetAt: p => p },
      selection: { active: at, start: at, end: at, isEmpty: true } };
  };
  const middle = '--test;\n/* a /* ; */ b */ SELECT $data$1; here$data$ AS v;';
  await actions.open(capture(middle));
  const review = actions.prepareMeasurement(capture(middle));
  await actions.measure(review.id, { confirmed: true });
  await assert.rejects(actions.measure(review.id, { confirmed: true }), /expired/);
  target.dialect = 'sqlite';
  const sqlite = 'SELECT [value;here] FROM sample;';
  await actions.open(capture(sqlite));
  assert.deepEqual(executions, [middle, middle, sqlite]);
  actions.dispose();
});
