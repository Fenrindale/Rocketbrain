'use strict';

const { createHash } = require('node:crypto');
const { readMetadata, attachCheckMetadata, schemaDefaults } = require('./metadata');
const { identifier, stableCreate } = require('./schema-rename');

const limits = { objects: 120, selected: 12, definitionBytes: 1024 * 1024, mergedBytes: 32 * 1024 * 1024, timeMs: 30000 };
const objectAreas = ['tables', 'columns', 'indexes', 'foreignKeys', 'checks'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const quote = name => '`' + name.replaceAll('`', '``') + '`';
const exact = column => 'CAST(' + column + ' AS BINARY)=CAST(? AS BINARY)';
const sortNames = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/**
 * Runs a read of the catalog of one source, alone among those of that source. `state` is the state of the workbench as the source shows it, a view of
 * mysql-sources.js: its `work` has the keys of what goes alone over its connection. Reads of other sources go on beside it.
 */
async function runCatalogOperation(state, action, { needsMysql, trusted, busy, assertReady, updateStatus }) {
  const key = 'metadata-refresh', { work } = state;
  if (work.has(key)) throw Error('Another metadata refresh or capture is running.');
  if (needsMysql) assertReady();
  else if (state.disposed || state.switching || busy() || state.mysql && !trusted()) {
    throw Error('Finish the current database operation in a trusted workspace before refreshing metadata.');
  }
  const { db, epoch, mysql, tableLayoutConnection: id, metadata: before } = state;
  const current = () => state.db === db && state.epoch === epoch && !state.disposed && !state.switching &&
    (!mysql || trusted());
  const assertCurrent = () => {
    if (!current() || state.metadata !== before) throw Error('The live catalog changed during refresh. Try again.');
  };
  work.add(key);
  updateStatus();
  try { return await action({ db, epoch, mysql, id, before, current, assertCurrent }); }
  finally { work.delete(key); updateStatus(); }
}

function objectFilter(column, names) {
  return names ? ' AND (' + names.map(() => exact(column)).join(' OR ') + ')' : '';
}

function selectedNames(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length || value.length > limits.selected || new Set(value).size !== value.length) {
    throw Error('Choose one to twelve different visible tables or views.');
  }
  return value.map(name => identifier(name, { table: true }));
}

async function identity(query) {
  const { rows } = await query('SELECT VERSION(), DATABASE(), @@SESSION.sql_mode, @@lower_case_table_names, CURRENT_USER()', []);
  const [[version, schema, mode, fold, account] = []] = rows;
  if (rows.length !== 1 || typeof version !== 'string' || typeof schema !== 'string' ||
      typeof mode !== 'string' || typeof account !== 'string' || ![0, 1, 2].includes(Number(fold))) {
    throw Error('The live metadata identity could not be checked.');
  }
  return { version, schema, mode, tableNameCaseSensitive: Number(fold) === 0, account,
    dialect: /MariaDB/i.test(version) ? 'mariadb' : 'mysql' };
}

/** The tables and views that are there now, or undefined where there are more than are looked at one by one. */
async function inventory(query, schema, names) {
  const { rows } = await query('SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE ' + exact('TABLE_SCHEMA') +
    objectFilter('TABLE_NAME', names) + ' ORDER BY CAST(TABLE_NAME AS BINARY) LIMIT ' + (limits.objects + 1), [schema, ...(names ?? [])]);
  if (rows.length > limits.objects) return undefined;
  const observed = rows.map(([name, type]) => ({ name: identifier(name, { table: true }),
    kind: type === 'VIEW' ? 'view' : ['BASE TABLE', 'SYSTEM VERSIONED'].includes(type) ? 'table' : 'unknown' }));
  if (new Set(observed.map(row => row.name)).size !== observed.length) throw Error('The database returned ambiguous object identities.');
  return observed;
}

async function observePrograms(query, schema, names, assertCurrent) {
  const result = {};
  try {
    const { rows } = await query('SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION, ' +
      'SHA2(JSON_ARRAY(ACTION_STATEMENT, SQL_MODE, DEFINER, ACTION_ORDER),256) FROM information_schema.TRIGGERS ' +
      'WHERE ' + exact('TRIGGER_SCHEMA') + objectFilter('EVENT_OBJECT_TABLE', names) + ' ORDER BY CAST(TRIGGER_NAME AS BINARY)',
    [schema, ...(names ?? [])]);
    result.triggerRows = rows;
  } catch { assertCurrent(); result.triggerError = true; }
  if (!names) try {
    const { rows } = await query('SELECT ROUTINE_NAME, ROUTINE_TYPE, DATA_TYPE, IS_DETERMINISTIC, SQL_DATA_ACCESS, SECURITY_TYPE, ' +
      'ROUTINE_COMMENT FROM information_schema.ROUTINES WHERE ' + exact('ROUTINE_SCHEMA') + ' ORDER BY CAST(ROUTINE_NAME AS BINARY), ROUTINE_TYPE', [schema]);
    result.routines = rows.map(([name, type, returnType, deterministic, dataAccess, security, comment]) => ({
      name, type, returnType, deterministic: deterministic === 'YES', dataAccess, security, comment
    }));
  } catch { assertCurrent(); result.routineError = true; }
  return result;
}

async function signature(query, schema, object, triggerRows, assertCurrent) {
  try {
    const result = await query('SHOW CREATE ' + (object.kind === 'view' ? 'VIEW ' : 'TABLE ') +
      quote(schema) + '.' + quote(object.name), []);
    const [[observedName, source] = []] = result.rows;
    if (result.rows.length !== 1 || observedName !== object.name || typeof source !== 'string' || !/^\s*CREATE\s/i.test(source) ||
        Buffer.byteLength(source) > limits.definitionBytes) return undefined;
    return digest([object.kind, object.kind === 'view' ? source : stableCreate(source, { omitCounter: true }),
      (triggerRows ?? []).filter(row => row[1] === object.name)]);
  } catch { assertCurrent(); return undefined; }
}

async function readObject(query, schema, expected, context, revision, areas) {
  const scoped = await readMetadata(query, schema, revision, expected.name, { exactScope: true, definitions: true });
  scoped.dialect = context.dialect;
  await attachCheckMetadata(query, scoped, expected.name);
  const objects = [...scoped.tables, ...scoped.views];
  if (objects.length !== 1 || objects[0].name !== expected.name || objects[0].kind !== expected.kind ||
      !objects[0].columns.length || !areas.every(area => scoped.coverage[area] === 'loaded')) {
    throw Error('The exact object, columns and constraints could not be read.');
  }
  return objects[0];
}

function applyProgramResult(before, coverage, observed, names) {
  let triggers = before.triggers;
  if (observed.triggerError) coverage.triggers = 'unavailable';
  else {
    const live = observed.triggerRows.map(([name, table, timing, event]) => ({ name, table, timing, event }));
    triggers = names ? [...before.triggers.filter(item => !names.includes(item.table)), ...live].sort(sortNames) : live;
    if (!names) coverage.triggers = 'loaded';
  }
  if (!names) coverage.routines = observed.routineError ? 'unavailable' : 'loaded';
  return { triggers, routines: observed.routines ?? before.routines };
}

/**
 * Compares the tables and views of a schema with `before` and reads those that changed, or the named ones: { catalog, report, fingerprints, processed }.
 * { full: true } where the schema is too large for that. The caller then reads it whole.
 */
async function readCatalogRefresh(query, database, request, revision) {
  // DATABASE() is the metadata connection's default, including when inspecting
  // a different, fully qualified schema on that connection.
  const { before, schema = database, fingerprints = new Map(), assertCurrent = () => {} } = request;
  const names = selectedNames(request.names);
  if (before?.database !== schema || before.scope !== 'database') throw Error('Refresh the full live catalog first.');
  // Its objects would all be read in full, one by one: the names are read again at once.
  if (before.level === 1 && !names) return { full: true };
  const deadline = Date.now() + limits.timeMs;
  const check = () => {
    assertCurrent();
    if (Date.now() >= deadline) throw Error('The metadata refresh exceeded its time budget. Select fewer objects and try again.');
  };
  const checkQuery = async (sql, values) => {
    check();
    const result = await query(sql, values);
    check();
    return result;
  };
  const start = await identity(checkQuery);
  if (start.schema !== database || start.dialect !== before.dialect || start.version !== before.serverVersion ||
      start.tableNameCaseSensitive !== before.tableNameCaseSensitive || !equal(start.mode.split(',').filter(Boolean), before.sqlMode)) {
    throw Error('The server SQL mode or identifier rules changed. Refresh the full live catalog.');
  }
  const observed = await inventory(checkQuery, schema, names);
  if (!observed) return { full: true };
  const defaults = await schemaDefaults(checkQuery, schema);
  const programs = await observePrograms(checkQuery, schema, names, check);
  const present = new Map(observed.map(item => [item.name, item]));
  const objects = new Map([...before.tables, ...before.views].map(item => [item.name, item]));
  const stale = new Map((before.refresh?.staleObjects ?? []).map(item => [item.name, item]));
  const nextFingerprints = new Map(fingerprints);
  const processed = [];
  // A server without check constraints, such as MySQL 5.7, did not give them for the whole schema either: that is no reason to give up its tables.
  const areas = objectAreas.filter(area => area !== 'checks' || (before.refresh?.stableCoverage ?? before.coverage).checks === 'loaded');
  const report = { mode: names ? 'object' : 'incremental', database: schema, revision,
    checked: observed.length, refreshed: [], unchanged: [], removedFromView: [], notVisible: [], failed: [], definitionsUnavailable: [],
    triggerMetadataAvailable: !programs.triggerError, routineMetadataAvailable: names ? undefined : !programs.routineError };

  for (const name of names ?? [...objects.keys()]) {
    if (!present.has(name)) {
      if (objects.has(name)) {
        report.removedFromView.push(name);
        processed.push({ name, object: null });
      } else report.notVisible.push(name);
      objects.delete(name);
      stale.delete(name);
      nextFingerprints.delete(name);
    }
  }
  for (const expected of observed) {
    const name = expected.name;
    if (expected.kind === 'unknown') {
      report.failed.push({ name, reason: 'Object type is outside the table and view refresh scope.' });
      nextFingerprints.delete(name);
      continue;
    }
    const beforeShape = await signature(checkQuery, schema, expected, programs.triggerRows, check);
    if (!beforeShape) report.definitionsUnavailable.push(name);
    if (!names && beforeShape && !programs.triggerError && !stale.has(name) && objects.has(name) && fingerprints.get(name) === beforeShape) {
      report.unchanged.push(name);
      continue;
    }
    try {
      const object = await readObject(checkQuery, schema, expected, start, revision, areas);
      const afterShape = await signature(checkQuery, schema, expected, programs.triggerRows, check);
      if (beforeShape !== afterShape || !beforeShape && !equal(object, await readObject(checkQuery, schema, expected, start, revision, areas))) {
        throw Error('The object changed during inspection.');
      }
      const previous = objects.get(name);
      objects.set(name, previous && equal(previous, object) ? previous : object);
      if (afterShape && !programs.triggerError) nextFingerprints.set(name, afterShape);
      else nextFingerprints.delete(name);
      stale.delete(name);
      processed.push({ name, object });
      report.refreshed.push(name);
    } catch {
      check();
      const issue = { name, reason: 'Object metadata was unavailable or changed during inspection. Last known values were retained.' };
      stale.set(name, issue);
      nextFingerprints.delete(name);
      report.failed.push(issue);
    }
  }
  if (!equal(observed, await inventory(checkQuery, schema, names)) ||
      !equal(defaults, await schemaDefaults(checkQuery, schema)) ||
      !equal(programs, await observePrograms(checkQuery, schema, names, check)) ||
      !equal(start, await identity(checkQuery))) {
    throw Error('The visible object set or metadata connection changed during refresh. Try again.');
  }
  check();

  const stableCoverage = { ...(before.refresh?.stableCoverage ?? before.coverage) };
  if (!names && !report.failed.length) for (const area of areas) stableCoverage[area] = 'loaded';
  const programsAfter = applyProgramResult(before, stableCoverage, programs, names);
  const coverage = { ...stableCoverage };
  if (stale.size) for (const area of objectAreas) coverage[area] = 'unavailable';
  const sorted = [...objects.values()].sort(sortNames);
  const catalog = { ...before, ...programsAfter, revision, tables: sorted.filter(item => item.kind !== 'view'),
    views: sorted.filter(item => item.kind === 'view'), coverage, complete: Object.values(coverage).every(status => status === 'loaded'),
    warnings: before.warnings.filter(warning => coverage[warning.area] !== 'loaded'),
    refresh: { mode: report.mode, checkedAt: new Date().toISOString(), staleObjects: [...stale.values()], stableCoverage } };
  if (defaults.collation) Object.assign(catalog, defaults);
  else { delete catalog.collation; delete catalog.engine; }
  if (Buffer.byteLength(JSON.stringify(catalog)) > limits.mergedBytes) return { full: true };
  return { catalog, report, fingerprints: nextFingerprints, processed };
}

module.exports = { runCatalogOperation, readCatalogRefresh, selectedNames, limits };
