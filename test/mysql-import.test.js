'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { namesOf } = require('../src/db/tree-objects');

async function imported(t, dialect, failAt, { existing = false, file } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-import-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const csv = path.join(dir, 'items.csv');
  const log = path.join(dir, 'rejects.txt');
  fs.writeFileSync(csv, 'id,title\n1,Blue\n2,Green\n');
  const events = [], messages = [], controller = new AbortController();
  let current = true, unknown = false, engine = 'InnoDB';
  const failure = () => { throw Error('fixture failure'); };
  const service = {
    openSession(id) { events.push(['open', id]); if (failAt === 'login') failure(); return { connectionId: 82 }; },
    closeSession(id) { events.push(['close', id]); },
    getSessionState() { return { connectionId: 82, connected: !unknown, inTransaction: !unknown, outcomeUnknown: unknown }; },
    observeSqlExecutionContext() {
      return { connectionId: 82, serverConnectionId: failAt === 'reconnected' ? '83' : '82', database: 'main', dialect,
        sqlMode: failAt === 'mode' ? ['NO_BACKSLASH_ESCAPES'] : ['STRICT_TRANS_TABLES'] };
    },
    setAutocommit(on, options) { events.push(['autocommit', on, options]); },
    async query(sql, options) {
      events.push(['query', sql, options]);
      if (/^create table/iu.test(sql)) {
        if (failAt === 'create') { unknown = true; failure(); }
        if (failAt === 'cancel') controller.abort();
        if (failAt === 'source') current = false;
        if (failAt === 'engine') engine = 'MyISAM';
      }
      if (/information_schema\.tables/iu.test(sql)) return { rows: [[engine, 'BASE TABLE']] };
      if (/^insert/iu.test(sql)) {
        if (['insert', 'rollback'].includes(failAt)) failure();
        if (failAt === 'log') throw Object.assign(Error('Duplicate entry'), { sqlState: '23000' });
        if (failAt === 'mode change') throw Object.assign(Error('Mode changed'), { code: 'ROCKETBRAIN_SCRIPT_CONTEXT' });
        if (failAt === 'denied') throw Object.assign(Error('Access denied'), { sqlState: '42000' });
        if (failAt === 'deadlock') throw Object.assign(Error('Deadlock'), { sqlState: '40001' });
        if (failAt === 'fatal') throw Object.assign(Error('Lost connection'), { sqlState: '23000', fatal: true });
        if (failAt === 'end') throw Object.assign(Error('Transaction ended'), { sqlState: '23000' });
      }
      return { rows: [] };
    },
    async commit(options) {
      if (failAt === 'guard') current = false;
      options.beforeCommit?.();
      events.push(['commit', options]);
      if (failAt === 'commit') { unknown = true; failure(); }
    },
    async rollback(options) { events.push(['rollback', options]); if (failAt === 'rollback' || unknown) failure(); }
  };
  const target = { id: 'server', family: 'mysql', names: namesOf({ family: 'mysql', dialect, current: 'main' }),
    assertCurrent() { if (!current) throw Error('Profile changed.'); }, lend: work => work(service) };
  const note = async text => { messages.push(text); };
  const transfer = createDataTransfer({ window: { showInformationMessage: note, showErrorMessage: note, showWarningMessage: note } },
    { sources: { ofId: () => target }, withProgress: (_title, work) => work(controller.signal, () => {}) });
  const from = { kind: 'file', path: csv, header: true, format: 'csv', charset: 'UTF-8' };
  if (failAt === 'end') service.getSessionState = () => ({ connected: true, inTransaction: false });
  const to = { source: 'server', schema: 'main', table: 'items', existing, errors: file && (failAt === 'log' ? csv : log),
    columns: [{ name: 'id', type: 'int', from: 'id' }, { name: 'title', type: 'varchar(32)', from: 'title' }] };
  const outcome = await transfer.carry([{ from, to }]);
  const queries = events.filter(([kind]) => kind === 'query');
  assert.ok(!queries.some(([, sql]) => /^\s*(?:drop|truncate|delete)\b/iu.test(sql)), 'Import must never clean up by table name');
  assert.equal(events.filter(([kind]) => kind === 'open').length, 1);
  assert.deepEqual(events.at(-1), ['close', events[0][1]]);
  if (file) assert.equal(fs.readFileSync(csv, 'utf8'), 'id,title\n1,Blue\n2,Green\n');
  assert.ok(!fs.existsSync(log), 'A connection or statement failure is not a rejected row');
  return { outcome, message: messages.at(-1), events, queries };
}

for (const dialect of ['mysql', 'mariadb']) {
  for (const reason of ['denied', 'mode change', 'deadlock', 'fatal', 'end']) {
    test(`${dialect} stops after one batch on ${reason} with an error file enabled`, async t => {
      const { outcome, events, queries } = await imported(t, dialect, reason, { file: true });
      assert.equal(outcome.state, 'failed');
      assert.equal(queries.filter(([, sql]) => /^insert/iu.test(sql)).length, 1);
      assert.ok(events.some(([kind]) => kind === 'rollback'));
      assert.ok(!events.some(([kind]) => kind === 'commit'));
    });
  }
  for (const at of ['insert', 'rollback', 'cancel', 'source', 'guard', 'commit', 'create', 'engine', 'log']) {
    test(`${dialect} never drops a separately committed table after ${at}`, async t => {
      const { outcome, message, events, queries } = await imported(t, dialect, at, { file: at === 'log' });
      assert.equal(outcome.state, 'failed');
      assert.match(message, /check .*items.*before retrying/i);
      if (['commit', 'create', 'rollback'].includes(at)) {
        assert.match(message, /could not confirm|unknown/i);
        assert.doesNotMatch(message, /were not copied/i);
      }
      assert.equal(events.some(([kind]) => kind === 'commit'), at === 'commit');
      if (['source', 'cancel', 'engine'].includes(at)) assert.ok(!queries.some(([, sql]) => /^insert/iu.test(sql)));
    });
  }
  test(`${dialect} reports a lost commit acknowledgement on an existing table`, async t => {
    const { outcome, message, queries } = await imported(t, dialect, 'commit', { existing: true });
    assert.equal(outcome.state, 'failed');
    assert.match(message, /could not confirm|unknown/i);
    assert.doesNotMatch(message, /were not copied|CREATE TABLE/i);
    assert.ok(!queries.some(([, sql]) => /^create/iu.test(sql)));
  });
  for (const reason of ['mode', 'reconnected', 'login']) {
    test(`${dialect} refuses ${reason} before the first change`, async t => {
      const { outcome, queries } = await imported(t, dialect, reason);
      assert.equal(outcome.state, 'failed');
      assert.ok(!queries.some(([, sql]) => /^(create|insert)/iu.test(sql)));
    });
  }
  test(`${dialect} pins every batch and commit to the import session`, async t => {
    const { outcome, queries, events } = await imported(t, dialect);
    assert.deepEqual(outcome, { state: 'applied', rows: 2, failed: 0 });
    for (const [, , opts] of queries) {
      assert.equal(opts.expectedConnectionId, 82);
      assert.deepEqual(opts.expectedSqlMode, ['STRICT_TRANS_TABLES']);
    }
    assert.equal(events.find(([kind]) => kind === 'commit')[1].expectedConnectionId, 82);
  });
}
