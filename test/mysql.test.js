'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { MysqlService, validateReadQuery, validateQuery } = require('../src/db/mysql');
const config = { host: 'localhost', port: 3306, user: 'reader', password: 'never-log-this', database: "app's db" };

// These lifecycle tests use a deliberately small fake protocol. Actual SQL
// semantics/server state are independently tested in mysql.integration.test.js.
function fakeServer(behaviors = []) {
  const connections = [];
  function createConnection(options) {
    const behavior = behaviors.shift() || {};
    const c = new EventEmitter();
    c.options = options; c.calls = []; c.destroyed = false; c.status = 2; c.threadId = connections.length + 10;
    c.isolation = 'REPEATABLE-READ';
    c.connect = callback => queueMicrotask(() => callback(behavior.connectError));
    c.destroy = () => { c.destroyed = true; };
    const stream = (request, protocol) => {
      c.calls.push({ ...request, protocol });
      const q = new EventEmitter();
      queueMicrotask(() => {
        if (c.destroyed) return;
        const response = behavior.resolve?.(request.sql, request.values, c) || behavior;
        if (response.hang) return;
        if (response.error) { q.emit('error', response.error); return; }
        if (/^(INSERT|UPDATE|DELETE|REPLACE)/i.test(request.sql) && !(c.status & 2)) c.status |= 1;
        if (/^(ALTER|CREATE TABLE|DROP TABLE|TRUNCATE)/i.test(request.sql)) c.status &= ~1;
        const rawIsolation = /^SET SESSION TRANSACTION ISOLATION LEVEL (.+)$/i.exec(request.sql);
        if (rawIsolation) c.isolation = rawIsolation[1].replaceAll(' ', '-');
        if (response.header || /^(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE|SET)/i.test(request.sql)) {
          q.emit('fields', undefined);
          q.emit('result', { affectedRows: 1, warningStatus: 0, serverStatus: c.status, ...(response.header || {}) });
        } else {
          q.emit('fields', (response.columns || ['id', 'name']).map(name => ({ name })));
          for (const row of response.rows || [[1, '<img src=x onerror=alert(1)>'], [2, null]]) {
            if (c.destroyed) break;
            q.emit('result', row);
          }
        }
        if (!c.destroyed) q.emit('end');
      });
      return q;
    };
    c.query = (request, callback) => {
      if (typeof request !== 'string') return stream(request, 'query');
      c.calls.push({ sql: request, protocol: 'control' });
      queueMicrotask(() => {
        const error = behavior.controlError?.(request, c);
        if (error) { callback(error); return; }
        if (request.startsWith('START TRANSACTION')) c.status |= 1;
        if (['COMMIT', 'ROLLBACK'].includes(request)) c.status &= ~1;
        if (request === 'SET SESSION autocommit = 0') c.status &= ~2;
        if (request === 'SET SESSION autocommit = 1') c.status |= 2;
        const isolation = /^SET SESSION TRANSACTION ISOLATION LEVEL (.+)$/.exec(request);
        if (isolation) c.isolation = isolation[1].replaceAll(' ', '-');
        callback(null, { affectedRows: 0, serverStatus: c.status });
      });
    };
    c.execute = request => stream(request, 'execute');
    connections.push(c); return c;
  }
  return { createConnection, connections };
}
async function withService(server, action) {
  const service = new MysqlService(config, server);
  try { return await action(service); } finally { await service.dispose(); }
}
async function until(predicate) {
  for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setImmediate(resolve)); }
  assert.fail('Expected asynchronous operation did not start');
}

test('a pinned console changes only its reviewed schema and reconnect restores the configured database', async () => {
  const visibleSchemas = new Set([config.database, 'information_schema', 'analytics']);
  const behavior = {
    resolve(sql, values, connection) {
      if (sql.startsWith('SELECT @@SESSION.sql_mode, VERSION(), DATABASE(), CONNECTION_ID()')) {
        return { columns: ['sql_mode', 'version', 'database', 'connection_id'],
          rows: [['', '8.4.13', connection.database ?? config.database, connection.threadId]] };
      }
      if (sql.startsWith('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA')) {
        const ordered = [...visibleSchemas].sort((left, right) =>
          Buffer.compare(Buffer.from(left), Buffer.from(right)));
        return { columns: ['SCHEMA_NAME'], rows: ordered
          .filter(name => sql.includes(' ORDER BY ') ? !values?.length ||
            Buffer.compare(Buffer.from(name), Buffer.from(values[0])) > 0 : values?.[0] === name)
          .slice(0, sql.includes(' ORDER BY ') ? 251 : 2).map(name => [name]) };
      }
      if (sql === 'SELECT DATABASE()') {
        return { columns: ['DATABASE()'], rows: [[connection.database ?? config.database]] };
      }
      return {};
    },
    controlError(sql, connection) {
      if (sql.startsWith('USE ')) connection.database = sql.slice(5, -1).replaceAll('``', '`');
    }
  };
  const server = fakeServer(Array(5).fill(behavior));
  await withService(server, async service => {
    await service.openSession('schema-console');
    const initial = await service.inspectConsoleSchemas('schema-console');
    assert.equal(initial.database, config.database);
    assert.deepEqual(initial.available, ['analytics', config.database, 'information_schema']);
    await assert.rejects(service.setConsoleSchema('unknown', {
      sessionId: 'schema-console', expectedConnectionId: initial.connectionId,
      expectedDatabase: initial.database }), /no longer available/);
    await service.begin({ sessionId: 'schema-console' });
    await assert.rejects(service.setConsoleSchema('information_schema', {
      sessionId: 'schema-console', expectedConnectionId: initial.connectionId,
      expectedDatabase: initial.database }), /Commit or roll back/);
    await service.rollback({ sessionId: 'schema-console' });
    const changed = await service.setConsoleSchema('information_schema', {
      sessionId: 'schema-console', expectedConnectionId: initial.connectionId,
      expectedDatabase: initial.database });
    assert.equal(changed.database, 'information_schema');
    assert.deepEqual((await service.query('SELECT DATABASE()', { sessionId: 'schema-console' })).rows,
      [['information_schema']]);
    await assert.rejects(service.setConsoleSchema(config.database, {
      sessionId: 'schema-console', expectedConnectionId: initial.connectionId,
      expectedDatabase: initial.database }), /SQL console changed/);
    const information = await service.inspectConsoleSchemas('schema-console');
    const restored = await service.setConsoleSchema(config.database, {
      sessionId: 'schema-console', expectedConnectionId: information.connectionId,
      expectedDatabase: information.database });
    assert.equal(restored.database, config.database);
    assert.deepEqual((await service.query('SELECT DATABASE()', { sessionId: 'schema-console' })).rows,
      [[config.database]]);
    const auxiliary = await service.inspectConsoleSchemas('schema-console');
    const auxiliaryState = await service.setConsoleSchema('analytics', {
      sessionId: 'schema-console', expectedConnectionId: auxiliary.connectionId,
      expectedDatabase: auxiliary.database });
    assert.equal(auxiliaryState.database, 'analytics');
    assert.deepEqual((await service.query('SELECT DATABASE()', { sessionId: 'schema-console' })).rows,
      [['analytics']]);
    visibleSchemas.delete('information_schema');
    const staleVisibility = await service.inspectConsoleSchemas('schema-console');
    assert.ok(!staleVisibility.available.includes('information_schema'));
    await assert.rejects(service.setConsoleSchema('information_schema', {
      sessionId: 'schema-console', expectedConnectionId: staleVisibility.connectionId,
      expectedDatabase: staleVisibility.database }), /no longer available/);
    assert.equal(service.getSessionState('schema-console').database, 'analytics');
    const reopened = await service.reconnect('schema-console');
    assert.equal(reopened.database, config.database);
    assert.notEqual(reopened.connectionId, initial.connectionId);
    assert.deepEqual((await service.query('SELECT DATABASE()', { sessionId: 'schema-console' })).rows,
      [[config.database]]);
  });
});

test('the SQL console selector pages visible schemas on its pinned connection', async () => {
  const names = [config.database, ...Array.from({ length: 260 }, (_, index) =>
    'rb_schema_' + String(index).padStart(3, '0'))].sort((left, right) =>
    Buffer.compare(Buffer.from(left), Buffer.from(right)));
  const server = fakeServer([{ resolve(sql, values, connection) {
    if (sql.startsWith('SELECT @@SESSION.sql_mode, VERSION(), DATABASE(), CONNECTION_ID()')) {
      return { columns: ['sql_mode', 'version', 'database', 'connection_id'],
        rows: [['', '8.4.13', connection.database ?? config.database, connection.threadId]] };
    }
    if (sql.startsWith('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA')) {
      const matching = sql.includes(' ORDER BY ')
        ? names.filter(name => !values?.length ||
          Buffer.compare(Buffer.from(name), Buffer.from(values[0])) > 0).slice(0, 251)
        : names.filter(name => name === values?.[0]).slice(0, 2);
      return { columns: ['SCHEMA_NAME'], rows: matching.map(name => [name]) };
    }
    return {};
  }, controlError(sql, connection) {
    if (sql.startsWith('USE ')) connection.database = sql.slice(5, -1).replaceAll('``', '`');
  } }]);
  await withService(server, async service => {
    await service.openSession('schema-console');
    const observed = await service.inspectConsoleSchemas('schema-console');
    assert.deepEqual(observed.available, names);
    assert.equal(server.connections.length, 1, 'schema names must be read on the pinned console connection');
    assert.equal(server.connections[0].calls.filter(call =>
      call.sql.startsWith('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA') &&
      call.sql.includes(' ORDER BY ')).length, 2);
    await assert.rejects(service.setConsoleSchema(names.at(-1), {
      sessionId: 'schema-console', expectedConnectionId: observed.connectionId,
      expectedDatabase: observed.database, beforeChange() { throw Error('stale menu'); }
    }), /stale menu/);
    assert.ok(!server.connections[0].calls.some(call => call.sql.startsWith('USE ')));
    const changed = await service.setConsoleSchema(names.at(-1), {
      sessionId: 'schema-console', expectedConnectionId: observed.connectionId,
      expectedDatabase: observed.database
    });
    assert.equal(changed.database, names.at(-1));
  });
});

test('an untracked server schema change closes the console and invalidates its schema revision', async () => {
  const server = fakeServer(Array(2).fill({ resolve(sql, _values, connection) {
    if (sql.startsWith('SELECT @@SESSION.sql_mode, VERSION(), DATABASE(), CONNECTION_ID()')) {
      return { columns: ['sql_mode', 'version', 'database', 'connection_id'],
        rows: [['', '8.4.13', connection.database ?? config.database, connection.threadId]] };
    }
    return {};
  } }));
  await withService(server, async service => {
    await service.openSession('schema-console');
    const before = service.getSessionState('schema-console');
    await service.query('SELECT 1', { sessionId: 'schema-console' });
    // Model a user statement that changed DATABASE() outside the reviewed selector.
    server.connections[0].database = 'other_schema';
    await assert.rejects(service.observeSqlReferenceContext('schema-console'),
      /schema outside the schema selector.*Reconnect/);
    const after = service.getSessionState('schema-console');
    assert.equal(after.connected, false);
    assert.equal(after.needsReconnect, true);
    assert.equal(after.connectionId, null);
    assert.ok(after.schemaRevision > before.schemaRevision);
    assert.equal(server.connections[0].destroyed, true);
    await assert.rejects(service.query('SELECT 2', { sessionId: 'schema-console' }), /Reconnect/);
    const restored = await service.reconnect('schema-console');
    assert.equal(restored.connected, true);
    assert.equal(restored.database, config.database);
    assert.ok(restored.schemaRevision > after.schemaRevision);
  });
});

test('Create Database, Schema, and View use one guarded DDL and verify the server object', async () => {
  for (const kind of ['database', 'schema', 'view']) {
    const name = `created_${kind}`;
    const schema = config.database;
    const sql = kind === 'view'
      ? `CREATE VIEW \`${schema}\`.\`${name}\` AS SELECT 1 AS value`
      : `CREATE ${kind.toUpperCase()} \`${name}\`;`;
    let created = false;
    const server = fakeServer([{ resolve(statement) {
      if (statement.startsWith('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA')) {
        return { columns: ['SCHEMA_NAME'], rows: created ? [[name]] : [] };
      }
      if (statement.startsWith('SELECT TABLE_TYPE FROM information_schema.TABLES')) {
        return { columns: ['TABLE_TYPE'], rows: created ? [['VIEW']] : [] };
      }
      if (statement.startsWith('CREATE ')) { created = true; return {}; }
      return {};
    } }]);
    await withService(server, async service => {
      const report = await service.createCatalogObject({ sql, schema, name, kind, guard: () => true });
      assert.equal(report.verified, true);
    });
    const statements = server.connections[0].calls.map(call => call.sql);
    assert.equal(statements.filter(statement => statement.startsWith('CREATE ')).length, 1);
    assert.equal(statements.filter(statement => statement.startsWith('SELECT ') &&
      statement.includes('information_schema')).length, 2);
  }
  await withService(fakeServer(), async service => {
    await assert.rejects(() => service.createCatalogObject({
      kind: 'database', schema: config.database, name: 'chosen', sql: 'CREATE DATABASE `other`;', guard: () => true
    }), /selected name/);
  });
});

test('Confirm Drop checks the server object and source guard before its only write', async () => {
  const target = { schema: config.database, name: 'orders', kind: 'table',
    sql: 'DROP TABLE `' + config.database.replaceAll('`', '``') + '`.`orders`;' };
  const server = fakeServer([{ resolve(sql) {
    if (sql.startsWith('SELECT TABLE_TYPE FROM information_schema.TABLES')) {
      return { columns: ['TABLE_TYPE'], rows: [['BASE TABLE']] };
    }
    return {};
  } }]);
  await withService(server, async service => {
    const result = await service.dropCatalogObject({ ...target, guard: () => true });
    assert.equal(result.affectedRows, 1);
  });
  const sql = server.connections[0].calls.map(call => call.sql);
  assert.equal(sql.filter(value => value.startsWith('DROP TABLE')).length, 1);
  assert.ok(sql.some(value => value.startsWith('SELECT TABLE_TYPE FROM information_schema.TABLES')));

  const stale = fakeServer([{ resolve(sql) {
    return sql.startsWith('SELECT TABLE_TYPE FROM information_schema.TABLES')
      ? { columns: ['TABLE_TYPE'], rows: [['BASE TABLE']] } : {};
  } }]);
  await withService(stale, async service => {
    let checks = 0;
    await assert.rejects(() => service.dropCatalogObject({ ...target, guard: () => ++checks < 3 }),
      /selected object changed/i);
  });
  assert.equal(stale.connections[0].calls.some(call => call.sql.startsWith('DROP TABLE')), false);

  const replaced = fakeServer([{ resolve(sql) {
    return sql.startsWith('SELECT TABLE_TYPE FROM information_schema.TABLES')
      ? { columns: ['TABLE_TYPE'], rows: [['VIEW']] } : {};
  } }]);
  await withService(replaced, async service => {
    await assert.rejects(() => service.dropCatalogObject({ ...target, guard: () => true }),
      /object type or identity changed/);
  });
  assert.equal(replaced.connections[0].calls.some(call => call.sql.startsWith('DROP TABLE')), false);
});

test('writable queries require approval when UPDATE or DELETE has no outer WHERE', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    await service.setReadOnly(false);
    const update = 'UPDATE t SET x=(SELECT 1 FROM q WHERE q.id=1)';
    await assert.rejects(service.query(update), { code:'ROCKETBRAIN_UNBOUNDED_DML' });
    assert.ok(!server.connections.flatMap(connection => connection.calls).some(call => call.sql === update));
    await service.query(update, { allowUnboundedDml:true });
    await service.query('DELETE FROM t WHERE id=?', { values:[1] });
    assert.ok(server.connections.flatMap(connection => connection.calls).some(call => call.sql === update));
  });
});

test('policy accepts read CTEs, EXPLAIN, system variables, quoted names and literal semicolons', () => {
  for (const sql of [
    "SELECT t.id FROM tasks t WHERE t.name='O''Brien; DELETE';",
    'WITH active AS (SELECT id FROM tasks) SELECT * FROM active',
    'EXPLAIN SELECT * FROM tasks', 'SELECT @@autocommit',
    'SELECT ' + String.fromCharCode(96) + 'update' + String.fromCharCode(96) + ', "delete" FROM tasks; -- note',
    '/* normal */ SELECT 1 # trailing comment',
  ]) assert.equal(validateReadQuery(sql), sql);
});
test('policy refuses mutation, admin, executable comments, file/lock functions and second statements', () => {
  for (const sql of [
    'DELETE FROM tasks', 'WITH rows AS (SELECT 1) DELETE FROM tasks',
    'SELECT 1; DROP TABLE tasks', 'SELECT 1;;', 'SET @x=1', 'CALL mutate()',
    "SELECT 1 INTO OUTFILE '/tmp/output'", "SELECT LOAD_FILE('/etc/passwd')",
    'SELECT ' + String.fromCharCode(96) + 'GET_LOCK' + String.fromCharCode(96) + "('x',1)",
    'SELECT @x:=1', 'SELECT * FROM tasks FOR UPDATE', 'SELECT * FROM tasks FOR SHARE',
    'SELECT * FROM tasks LOCK IN SHARE MODE', '/*!50000 SET @x=1 */ SELECT 1',
    '/*M! SET @x=1 */ SELECT 1', "SELECT 'unterminated", "SELECT 'back\\slash'", 'SELECT 1\0',
  ]) assert.throws(() => validateReadQuery(sql), { code: 'ROCKETBRAIN_READ_ONLY' }, sql);
});
test('write mode permits explicit data/table changes and user variables but guards settings and administration', () => {
  for (const sql of ['UPDATE t SET name=? WHERE id=?', 'CREATE TEMPORARY TABLE t(id int)', 'SET @x=1,@y=2', 'SELECT @x', 'ALTER TABLE t ADD x int']) {
    assert.ok(validateQuery(sql, { readOnly: false }));
  }
  for (const sql of ['COMMIT', 'START TRANSACTION', 'SET autocommit=0', 'SET @x=1,autocommit=0',
    'SET @x=1,' + String.fromCharCode(96) + 'autocommit' + String.fromCharCode(96) + '=0',
    'SET @@transaction_read_only=0', 'CREATE USER x', 'DROP DATABASE x', 'CALL x()', 'LOAD DATA LOCAL INFILE ?', 'SELECT 1; UPDATE t SET x=1']) {
    assert.throws(() => validateQuery(sql, { readOnly: false }), /controls|supported|unavailable|user variable|statement/i, sql);
  }
});
test('constructor and invalid requests remain offline; TLS verification and parameter types are enforced', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    assert.equal(server.connections.length, 0);
    await assert.rejects(service.query('SELECT 1', { maxRows: 0 }), /maxRows/);
    await assert.rejects(service.query('SELECT 1', { timeoutMs: Infinity }), /timeoutMs/);
    await assert.rejects(service.query('SELECT ?', { values: [{ toSqlString: () => 'DROP TABLE t' }] }), /parameters/);
    await assert.rejects(service.query('DELETE FROM tasks'), { code: 'ROCKETBRAIN_READ_ONLY' });
    assert.equal(server.connections.length, 0);
  });
  assert.throws(() => new MysqlService({ ...config, ssl: { rejectUnauthorized: false } }), /verification/);
});
test('reviewed parameter query reobserves SQL mode and connection before allowing quoted backslashes', async () => {
  const sql = "SELECT 'a\\'b', ?;";
  const server = fakeServer([{ resolve(statement, _values, connection) {
    if (statement === 'SELECT @@SESSION.sql_mode, VERSION(), DATABASE(), CONNECTION_ID()') {
      return { columns: ['sql_mode', 'version', 'database', 'connection_id'],
        rows: [[connection.sqlMode ?? '', '8.4.13', config.database,
          connection.serverConnectionId ?? connection.threadId]] };
    }
    return { columns: ['result'], rows: [['accepted']] };
  } }]);
  await withService(server, async service => {
    const { connectionId } = await service.openSession('default');
    const userCalls = () => server.connections[0].calls.filter(call => call.sql === sql).length;
    await assert.rejects(service.query(sql, { values: ['probe'] }), /ambiguous backslash escapes/);
    assert.equal(userCalls(), 0);

    const result = await service.query(sql, { values: ['probe'], expectedSqlMode: [], expectedConnectionId: connectionId });
    assert.deepEqual(result.rows, [['accepted']]);
    assert.equal(userCalls(), 1);
    await assert.rejects(service.query('SELECT 1; DELETE FROM t',
      { expectedSqlMode: [], expectedConnectionId: connectionId }), { code: 'ROCKETBRAIN_READ_ONLY' });
    assert.equal(server.connections[0].calls.some(call => call.sql === 'SELECT 1; DELETE FROM t'), false);

    server.connections[0].sqlMode = 'ANSI_QUOTES';
    await assert.rejects(service.query(sql, { values: ['probe'], expectedSqlMode: [], expectedConnectionId: connectionId }),
      { code: 'ROCKETBRAIN_SCRIPT_CONTEXT' });
    assert.equal(userCalls(), 1);

    server.connections[0].sqlMode = '';
    await assert.rejects(service.query(sql, { values: ['probe'], expectedSqlMode: [], expectedConnectionId: connectionId + 1 }),
      { code: 'ROCKETBRAIN_SCRIPT_CONTEXT' });
    server.connections[0].serverConnectionId = connectionId + 1;
    await assert.rejects(service.query(sql, { values: ['probe'], expectedSqlMode: [], expectedConnectionId: connectionId }),
      { code: 'ROCKETBRAIN_SCRIPT_CONTEXT' });
    assert.equal(userCalls(), 1);

    await assert.rejects(service.query(sql, { values: ['probe'], expectedSqlMode: [] }),
      { code: 'ROCKETBRAIN_SCRIPT_CONTEXT' });
  });
});
test('one console reuses its pinned connection and reads actual status after each SELECT', async () => {
  const server = fakeServer([{ columns: ['same', 'same'], rows: [[1, null]] }]);
  await withService(server, async service => {
    const first = await service.query('SELECT 1, NULL');
    const second = await service.query('SELECT 2, NULL');
    assert.deepEqual(first.columns, ['same', 'same']); assert.deepEqual(first.rows, [[1, null]]);
    assert.equal(first.state.connectionId, second.state.connectionId);
    assert.equal(server.connections.length, 1); assert.equal(server.connections[0].destroyed, false);
    assert.equal(first.state.autocommit, true); assert.equal(first.state.inTransaction, false);
    assert.deepEqual(server.connections[0].calls.map(call => call.sql), [
      'SET SESSION TRANSACTION READ ONLY', 'DO 0', 'SELECT 1, NULL', 'DO 0', 'SELECT 2, NULL', 'DO 0',
    ]);
    assert.equal(server.connections[0].options.multipleStatements, false);
    assert.equal(server.connections[0].options.flags, '-LOCAL_FILES');
  });
});
test('named consoles isolate connection and mode and serialize work within one console', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    await service.openSession('a'); await service.openSession('b');
    await service.setReadOnly(false, { sessionId: 'a' });
    await Promise.all([service.query('SELECT 1', { sessionId: 'a' }), service.query('SELECT 2', { sessionId: 'a' }), service.query('SELECT 3', { sessionId: 'b' })]);
    assert.notEqual(service.getSessionState('a').connectionId, service.getSessionState('b').connectionId);
    assert.equal(service.getSessionState('b').readOnly, true);
    assert.equal(server.connections.length, 2);
    await assert.rejects(service.query('DELETE FROM t', { sessionId: 'b' }), { code: 'ROCKETBRAIN_READ_ONLY' });
  });
});
test('metadata has its own connection and a stale selected transaction cannot commit after reconnect', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    assert.equal(service.getMetadataSessionState().connected, false);
    await service._metadataQuery('SELECT 1');
    const metadata = service.getMetadataSessionState();
    assert.equal(metadata.connected, true);
    assert.equal(metadata.id, '__rocketbrain_metadata__');
    await service.openSession('chosen');
    const before = service.getSessionState('chosen');
    assert.notEqual(metadata.connectionId, before.connectionId);
    await service.reconnect('chosen');
    await service.begin({ sessionId: 'chosen' });
    const after = service.getSessionState('chosen');
    assert.notEqual(before.connectionId, after.connectionId);
    const commitCount = server.connections.flatMap(connection => connection.calls)
      .filter(call => call.sql === 'COMMIT').length;
    await assert.rejects(service.commit({ sessionId: 'chosen', expectedConnectionId: before.connectionId }), /reconnected/);
    assert.equal(service.getSessionState('chosen').inTransaction, true);
    assert.equal(server.connections.flatMap(connection => connection.calls)
      .filter(call => call.sql === 'COMMIT').length, commitCount);
    await service.rollback({ sessionId: 'chosen', expectedConnectionId: after.connectionId });
  });
});

test('queued autocommit change checks the connection and binding immediately before SET', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    await service.openSession('managed');
    const original = service.getSessionState('managed');
    const reconnecting = service.reconnect('managed');
    const stale = service.setAutocommit(false, {
      sessionId: 'managed', expectedConnectionId: original.connectionId
    });
    await reconnecting;
    await assert.rejects(stale, /reconnected/);
    const replacement = service.getSessionState('managed');
    assert.notEqual(replacement.connectionId, original.connectionId);
    assert.equal(replacement.autocommit, true);
    assert.equal(server.connections.flatMap(connection => connection.calls)
      .filter(call => call.sql === 'SET SESSION autocommit = 0').length, 0);

    let bindingCurrent = true;
    const invalidated = service.setAutocommit(false, {
      sessionId: 'managed', expectedConnectionId: replacement.connectionId,
      beforeChange() { if (!bindingCurrent) throw Error('The editor binding changed.'); }
    });
    bindingCurrent = false;
    await assert.rejects(invalidated, /binding changed/);
    assert.equal(service.getSessionState('managed').autocommit, true);
    assert.equal(server.connections.flatMap(connection => connection.calls)
      .filter(call => call.sql === 'SET SESSION autocommit = 0').length, 0);

    assert.equal((await service.setAutocommit(false, { sessionId: 'managed' })).autocommit, false,
      'existing callers without optimistic guards still work');
  });
});

test('single shared nested introspection stays in owner order and an expired context cannot bypass its queue', async () => {
  const server = fakeServer();
  const service = new MysqlService({ ...config, sessionControl: 'single-shared' }, server);
  try {
    await service.openSession('default');
    const owner = service._session('default');
    const nested = service._enqueue(owner, async () => {
      await service._metadataQuery('SELECT 101');
    });
    const user = service.query('SELECT 202', { sessionId: 'default' });
    await Promise.all([nested, user]);
    const initial = server.connections[0].calls.map(call => call.sql);
    assert.ok(initial.indexOf('SELECT 101') < initial.indexOf('SELECT 202'));

    let release, signal;
    const gate = new Promise(resolve => { release = resolve; });
    const late = new Promise(resolve => { signal = resolve; });
    await service._enqueue(owner, async () => {
      setTimeout(() => signal(service._metadataQuery('SELECT 303')), 0);
    });
    let blocking = false;
    const hold = service._enqueue(owner, async () => { blocking = true; await gate; });
    await until(() => blocking);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(server.connections[0].calls.some(call => call.sql === 'SELECT 303'), false);
    release();
    await Promise.all([hold, late]);
    assert.equal(server.connections[0].calls.some(call => call.sql === 'SELECT 303'), true);
  } finally { await service.dispose(); }
});
test('server rejection of READ ONLY never runs user SQL', async () => {
  const server = fakeServer([{ controlError: sql => sql.startsWith('SET SESSION TRANSACTION') ? { code: 'ER_NOT_SUPPORTED_YET' } : null }]);
  await withService(server, async service => {
    await assert.rejects(service.query('SELECT 1'), /ER_NOT_SUPPORTED_YET/);
    assert.deepEqual(server.connections[0].calls.map(call => call.sql), ['SET SESSION TRANSACTION READ ONLY']);
    assert.equal(service.getSessionState().needsReconnect, true);
  });
});
test('explicit begin/commit/rollback and autocommit use server status, mode changes require an idle transaction', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    assert.equal((await service.begin()).inTransaction, true);
    await assert.rejects(service.setReadOnly(false), /Commit or roll back/);
    await assert.rejects(service.begin(), /Commit or roll back/);
    assert.equal((await service.rollback()).inTransaction, false);
    await service.setReadOnly(false);
    assert.equal((await service.setAutocommit(false)).autocommit, false);
    assert.equal((await service.query('UPDATE t SET x=1', { allowUnboundedDml:true })).state.inTransaction, true);
    await assert.rejects(service.setAutocommit(true), /implicitly commit/);
    assert.equal((await service.commit()).inTransaction, false);
    assert.equal(service.getSessionState().autocommit, false);
    assert.equal((await service.setAutocommit(true)).autocommit, true);
  });
});
test('transaction isolation is verified for a single console and rejects active or stale sessions', async () => {
  const isolation = (sql, values, connection) => sql.startsWith('SHOW SESSION VARIABLES WHERE Variable_name')
    ? { columns: ['Variable_name', 'Value'], rows: [['transaction_isolation', connection.isolation]] } : undefined;
  const server = fakeServer([{ resolve: isolation }, { resolve: isolation }, { resolve: isolation }]);
  await withService(server, async service => {
    await assert.rejects(service.setTransactionIsolation('SNAPSHOT'), /supported transaction isolation level/);
    assert.equal(server.connections.length, 0);
    await service.openSession('a');
    await service.openSession('b');
    const observed = await service.getTransactionIsolation({ sessionId: 'a' });
    assert.equal(observed.transactionIsolation, 'REPEATABLE READ');
    assert.equal(observed.transactionIsolationSelection, 'database-default');
    await service.begin({ sessionId: 'a' });
    await assert.rejects(service.setTransactionIsolation('SERIALIZABLE', { sessionId: 'a' }), /active or uncertain/);
    assert.equal(service.getSessionState('a').inTransaction, true);
    assert.equal(server.connections[0].calls.filter(call => call.sql.includes('ISOLATION LEVEL ')).length, 0);
    await service.rollback({ sessionId: 'a' });
    const updated = await service.setTransactionIsolation('SERIALIZABLE', {
      sessionId: 'a', expectedConnectionId: observed.connectionId, expectedIsolation: observed.transactionIsolation
    });
    assert.equal(updated.transactionIsolation, 'SERIALIZABLE');
    assert.equal(updated.transactionIsolationSelection, 'explicit');
    assert.equal(updated.connectionId, observed.connectionId);
    assert.equal((await service.getTransactionIsolation({ sessionId: 'b' })).transactionIsolation, 'REPEATABLE READ');
    await assert.rejects(service.setTransactionIsolation('READ COMMITTED', { sessionId: 'a', expectedIsolation: observed.transactionIsolation }), /changed after the picker/);
    await service.reconnect('a');
    assert.equal(service.getSessionState('a').transactionIsolation, null);
    assert.equal(service.getSessionState('a').transactionIsolationSelection, 'database-default');
    await assert.rejects(service.setTransactionIsolation('READ COMMITTED', { sessionId: 'a', expectedConnectionId: observed.connectionId }), /reconnected/);
    assert.equal((await service.getTransactionIsolation({ sessionId: 'a' })).transactionIsolation, 'REPEATABLE READ');
    const sameEffective = await service.setTransactionIsolation('REPEATABLE READ', { sessionId: 'a' });
    assert.equal(sameEffective.transactionIsolationSelection, 'explicit',
      'an explicit selection remains explicit even when it matches the server default');
    const restoredDefault = await service.setTransactionIsolation('REPEATABLE READ',
      { sessionId: 'a', selection: 'database-default' });
    assert.equal(restoredDefault.transactionIsolationSelection, 'database-default');
    server.connections.at(-1).isolation = 'READ-COMMITTED';
    const externalChange = await service.getTransactionIsolation({ sessionId: 'a' });
    assert.equal(externalChange.transactionIsolation, 'READ COMMITTED');
    assert.equal(externalChange.transactionIsolationSelection, 'unknown',
      'an outside server change must not remain labelled as a default choice');
  });
});
test('raw session isolation SET before the first observation cannot masquerade as Database Default', async () => {
  const isolation = (sql, values, connection) => sql.startsWith('SHOW SESSION VARIABLES WHERE Variable_name')
    ? { columns: ['Variable_name', 'Value'], rows: [['transaction_isolation', connection.isolation]] } : undefined;
  const server = fakeServer([{ resolve: isolation }, { resolve: isolation }, { resolve: isolation }]);
  await withService(server, async service => {
    for (const id of ['untouched', 'control', 'stream']) await service.openSession(id);
    const untouched = service._session('untouched');
    await service._executeStream(untouched, 'SET @example = 1', [], { maxRows: 1, timeoutMs: 5000 }, false);
    assert.equal((await service.getTransactionIsolation({ sessionId: 'untouched' }))
      .transactionIsolationSelection, 'database-default');

    const controlled = service._session('control');
    await service._control(controlled, 'SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');
    const afterControl = await service.getTransactionIsolation({ sessionId: 'control' });
    assert.equal(afterControl.transactionIsolation, 'READ COMMITTED');
    assert.equal(afterControl.transactionIsolationSelection, 'unknown');

    const streamed = service._session('stream');
    await service._executeStream(streamed, 'SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED', [],
      { maxRows: 1, timeoutMs: 5000 }, false, { category: 'script', operation: 'SET' });
    const afterStream = await service.getTransactionIsolation({ sessionId: 'stream' });
    assert.equal(afterStream.transactionIsolation, 'READ COMMITTED');
    assert.equal(afterStream.transactionIsolationSelection, 'unknown');
    assert.equal((await service.setTransactionIsolation('SERIALIZABLE', { sessionId: 'stream' }))
      .transactionIsolationSelection, 'explicit');
    assert.equal((await service.reconnect('stream')).transactionIsolationSelection, 'database-default');
  });
});
test('bound values use binary execute, duplicate columns and precision-safe cells survive, DML reports affected rows', async () => {
  const secret = "'; DROP TABLE t; --";
  const server = fakeServer([{ resolve: sql => sql.startsWith('SELECT') ? { columns: ['v', 'v', 'v'], rows: [[null, '9007199254740993', Buffer.from([0, 255])]] } : { header: { affectedRows: 3, warningStatus: 2 } } }]);
  await withService(server, async service => {
    const read = await service.query('SELECT ?, ?, ?', { values: [secret, 9007199254740993n, null] });
    assert.deepEqual(read.rows, [[null, '9007199254740993', '0x00ff']]);
    const request = server.connections[0].calls.find(call => call.protocol === 'execute');
    assert.deepEqual(request.values, [secret, '9007199254740993', null]); assert.ok(!request.sql.includes(secret));
    await service.setReadOnly(false);
    const write = await service.query('UPDATE t SET x=?', { values: [1], allowUnboundedDml:true });
    assert.equal(write.affectedRows, 3); assert.equal(write.warningCount, 2); assert.equal(write.rowCount, 0);
  });
});
test('DDL implicit commit and errors are followed by an authoritative status probe', async () => {
  const server = fakeServer([{ resolve: (sql, values, c) => {
    if (sql.startsWith('ALTER')) { c.status &= ~1; return { error: { code: 'ER_PARSE_ERROR', message: 'private never-log-this' } }; }
    return {};
  } }]);
  await withService(server, async service => {
    await service.setReadOnly(false); await service.begin();
    await assert.rejects(service.query('ALTER TABLE broken'), error => !error.message.includes('never-log-this'));
    assert.equal(service.getSessionState().inTransaction, false);
    assert.equal(server.connections[0].calls.at(-1).sql, 'DO 0');
    assert.equal(service.getSessionState().needsReconnect, false);
  });
});
test('fatal DML disconnect is never retried and requires explicit reconnect with outcome warning', async () => {
  const server = fakeServer([{ resolve: sql => sql.startsWith('UPDATE') ? { error: { code: 'PROTOCOL_CONNECTION_LOST', fatal: true } } : {} }, { rows: [[7]] }]);
  await withService(server, async service => {
    await service.setReadOnly(false);
    await assert.rejects(service.query('UPDATE t SET x=1', { allowUnboundedDml:true }), { code: 'PROTOCOL_CONNECTION_LOST' });
    assert.equal(service.getSessionState().outcomeUnknown, true);
    await assert.rejects(service.query('SELECT 7'), { code: 'ROCKETBRAIN_RECONNECT_REQUIRED' });
    assert.equal(server.connections.length, 1);
    await service.reconnect();
    assert.deepEqual((await service.query('SELECT 7')).rows, [[7]]);
    assert.equal(server.connections.flatMap(c => c.calls).filter(c => c.sql === 'UPDATE t SET x=1').length, 1);
    assert.equal(service.getSessionState().outcomeUnknown, true);
  });
});
test('timeout of autocommit DML closes the session and marks its unknown outcome', async () => {
  const server = fakeServer([{ resolve: sql => sql.startsWith('UPDATE') ? { hang: true } : {} }]);
  await withService(server, async service => {
    await service.setReadOnly(false);
    await assert.rejects(service.query('UPDATE t SET x=1', { timeoutMs: 15, allowUnboundedDml:true }), { code: 'ROCKETBRAIN_TIMEOUT' });
    assert.equal(service.getSessionState().outcomeUnknown, true);
    assert.equal(service.getSessionState().transactionState, 'unknown');
  });
});
test('cancel interrupts active query, and closing a console destroys only its pinned connection', async () => {
  const server = fakeServer([{ hang: true }, {}]);
  await withService(server, async service => {
    await service.openSession('a'); await service.openSession('b');
    const pending = service.query('SELECT SLEEP(100)', { sessionId: 'a' });
    const rejection = assert.rejects(pending, { code: 'ROCKETBRAIN_CANCELLED' });
    await until(() => server.connections[0].calls.some(call => call.sql === 'SELECT SLEEP(100)'));
    const state = await service.cancel('a'); await rejection;
    assert.equal(state.needsReconnect, true); assert.equal(state.outcomeUnknown, false);
    assert.equal(service.getSessionState('b').connected, true);
    await service.closeSession('b'); assert.equal(server.connections[1].destroyed, true);
  });
});
test('cancel before a queued statement starts prevents network access rather than starting it later', async () => {
  const server = fakeServer();
  await withService(server, async service => {
    const pending = service.query('SELECT 1');
    const rejected = assert.rejects(pending, { code: 'ROCKETBRAIN_CANCELLED' });
    await service.cancel(); await rejected;
    assert.equal(server.connections.length, 0);
    assert.equal(service.getSessionState().needsReconnect, false);
    await service.query('SELECT 2');
    assert.equal(server.connections.length, 1);
  });
});
test('rows past the page are dropped while the console connection and its transaction stay open', async () => {
  const server = fakeServer([{ resolve: sql => sql === 'SELECT 4' ? { rows: [[4]] } : { rows: [[1], [2], [3]] } }]);
  await withService(server, async service => {
    await service.setReadOnly(false); await service.begin();
    const result = await service.query('SELECT x FROM t', { maxRows: 2 });
    assert.deepEqual(result.rows, [[1], [2]]); assert.equal(result.truncated, true); assert.equal(result.rowCount, 2);
    assert.equal(result.totalRowCount, 3, 'the dropped rows still count');
    assert.ok(Number.isInteger(result.executionMs) && Number.isInteger(result.fetchingMs), 'a row result splits execution and fetching time');
    assert.equal(result.state.needsReconnect, false); assert.equal(result.state.outcomeUnknown, false);
    assert.equal(result.state.inTransaction, true);
    assert.equal(server.connections[0].destroyed, false);
    assert.deepEqual((await service.query('SELECT 4')).rows, [[4]]);
    assert.equal(server.connections.length, 1, 'the next statement reuses the same connection');
  });
});
test('console statements read a 500-row page, skip to a later page and run without a practical timeout', async () => {
  const server = fakeServer([{ rows: Array.from({ length: 1200 }, (_, index) => [index + 1]) }]);
  await withService(server, async service => {
    assert.deepEqual(service.consoleQueryLimits, { maxRows: 500, timeoutMs: 24 * 60 * 60 * 1000 });
    const first = await service.query('SELECT x FROM t', service.consoleQueryLimits);
    assert.equal(first.rows.length, 500); assert.equal(first.truncated, true); assert.equal(first.startRow, undefined);
    assert.equal(first.totalRowCount, 1200);
    const second = await service.query('SELECT x FROM t', { ...service.consoleQueryLimits, skipRows: 500 });
    assert.deepEqual([second.rows[0], second.rows.at(-1), second.rows.length], [[501], [1000], 500]);
    assert.equal(second.startRow, 501); assert.equal(second.truncated, true); assert.equal(second.totalRowCount, 1200);
    const last = await service.query('SELECT x FROM t', { ...service.consoleQueryLimits, skipRows: 1000 });
    assert.deepEqual([last.rows[0], last.rows.length, last.truncated, last.totalRowCount], [[1001], 200, false, 1200]);
    // The last page is read from the end of the statement.
    const end = await service.query('SELECT x FROM t', { ...service.consoleQueryLimits, skipRows: -500 });
    assert.deepEqual([end.rows[0], end.rows.at(-1), end.rows.length, end.startRow, end.truncated, end.totalRowCount], [[701], [1200], 500, 701, false, 1200]);
    const whole = await service.query('SELECT x FROM t', { ...service.consoleQueryLimits, maxRows: 5000, skipRows: -5000 });
    assert.deepEqual([whole.rows.length, whole.startRow, whole.totalRowCount], [1200, undefined, 1200]);
    await assert.rejects(service.query('SELECT 1', { skipRows: -1 }), /skipRows must be a non-negative integer/);
    await assert.rejects(service.query('SELECT 1', { timeoutMs: 24 * 60 * 60 * 1000 + 1 }), /timeoutMs must be an integer from 10 to 86400000/);
  });
});
test('a WITH query reads rows like SELECT while WITH ... UPDATE and DELETE still write', () => {
  assert.equal(validateQuery('WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 1200) SELECT x FROM c').mayWrite, false);
  assert.equal(validateQuery('WITH c AS (SELECT id FROM t) UPDATE t JOIN c USING (id) SET x = 1 WHERE id > 0', { readOnly: false }).mayWrite, true);
  assert.equal(validateQuery('WITH c AS (SELECT id FROM t) DELETE t FROM t JOIN c USING (id) WHERE id > 0', { readOnly: false }).mayWrite, true);
});
test('another page is read only for a statement that reads rows', async () => {
  const server = fakeServer([{ rows: [[1]] }]);
  await withService(server, async service => {
    await service.setReadOnly(false);
    await assert.rejects(service.query('UPDATE t SET x = 1 WHERE id = 1', { skipRows: 500 }),
      error => error.code === 'ROCKETBRAIN_PAGE_WRITE' && /Only a statement that reads rows/.test(error.message));
  });
});
test('a result far past the page still closes the console connection and requires reconnect', async () => {
  const server = fakeServer([{ rows: Array.from({ length: 100003 }, (_, index) => [index]) }]);
  await withService(server, async service => {
    await service.setReadOnly(false); await service.begin();
    const result = await service.query('SELECT x FROM t', { maxRows: 2 });
    assert.deepEqual(result.rows, [[0], [1]]); assert.equal(result.truncated, true);
    assert.equal(result.totalRowCount, undefined, 'a closed result has no count');
    assert.equal(result.state.needsReconnect, true); assert.equal(result.state.outcomeUnknown, true);
    await assert.rejects(service.commit(), { code: 'ROCKETBRAIN_RECONNECT_REQUIRED' });
    assert.equal(server.connections[0].destroyed, true);
  });
});
test('oversized cell fails bounded output and disposal rejects queued work and clears password', async () => {
  const server = fakeServer([{ rows: [['x'.repeat(5 * 1024 * 1024)]] }]);
  const service = new MysqlService(config, server);
  await assert.rejects(service.query('SELECT large FROM t'), /4 MiB/);
  await service.dispose(); await service.dispose();
  await assert.rejects(service.query('SELECT 1'), /closed/);
  assert.equal(service._options.password, '');
});
test('schema binds the database name on a distinct read-only metadata connection', async () => {
  const server = fakeServer([{ rows: [[1]] }, { columns: ['TABLE_NAME', 'COLUMN_NAME', 'COLUMN_TYPE', 'COLUMN_KEY'], rows: [['people', 'id', 'bigint', 'PRI'], ['people', 'name', 'varchar(100)', '']] }]);
  await withService(server, async service => {
    await service.setReadOnly(false); await service.begin();
    const schema = await service.schema();
    assert.deepEqual(schema, [{ name: 'people', columns: [{ name: 'id', type: 'bigint', primaryKey: true }, { name: 'name', type: 'varchar(100)', primaryKey: false }] }]);
    const request = server.connections[1].calls.find(call => call.protocol === 'execute');
    assert.deepEqual(request.values, ["app's db"]); assert.ok(!request.sql.includes("app's db"));
    assert.equal(server.connections[1].calls[0].sql, 'SET SESSION TRANSACTION READ ONLY');
    assert.equal(service.getSessionState().inTransaction, true);
  });
});
test('a failed server-state probe disables the console after a completed statement', async () => {
  let probes = 0;
  const server = fakeServer([{ controlError: sql => sql === 'DO 0' && ++probes > 1 ? { code: 'ER_UNKNOWN_ERROR' } : null }]);
  await withService(server, async service => {
    await assert.rejects(service.query('SELECT 1'), { code: 'ROCKETBRAIN_STATE_UNAVAILABLE', queryCompleted: true });
    assert.equal(service.getSessionState().needsReconnect, true); assert.equal(service.getSessionState().connected, false);
  });
});
