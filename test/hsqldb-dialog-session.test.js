'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { hsqldbProfile, hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');

test('HSQLDB central dialog keeps Test transient and Apply, Cancel and reopen on the selected source', async () => {
  const rows = new Map(), calls = [];
  const mysql = { list: () => [], test() { assert.fail('MySQL backend must not run'); },
    save() { assert.fail('MySQL backend must not run'); }, remove() { assert.fail('MySQL backend must not run'); } };
  const hsqldbAdapter = { list: () => [...rows.values()].map(row => structuredClone(row)),
    normalize: hsqldbProfile,
    async test({ profile, password }) {
      calls.push({ kind: 'test', url: hsqldbJdbcUrl(profile), password });
      return { database: 'PUBLIC', serverVersion: '2.7.4' };
    },
    async save({ profile, rememberPassword, expectedRevision }) {
      assert.equal(rememberPassword, false);
      assert.equal(expectedRevision, undefined);
      const saved = { id: profile.id, profile: hsqldbProfile(profile), revision: 'saved-revision',
        engine: 'hsqldb', hasSavedPassword: false };
      rows.set(saved.id, saved); calls.push({ kind: 'save', id: saved.id });
      return structuredClone(saved);
    },
    async remove() { assert.fail('No removal requested'); }
  };
  const dialog = createDataSourceDialogSession(mysql, { engine: 'HSQLDB', hsqldbAdapter });
  let view = dialog.snapshot();
  assert.equal(view.selected.engine, 'hsqldb');
  assert.equal(view.selected.profile.port, 9001);
  assert.equal(view.drivers.find(row => row.name === 'HSQLDB').dialogAdapter, 'hsqldb');
  view = await dialog.dispatch({ action: 'edit', values: { jar: path.resolve('approved-hsqldb.jar'),
    database: 'sample', connectionType: 'embedded', path: path.resolve('fixture') } });
  assert.match(view.selected.profile.jdbcUrl, /;ifexists=true;readonly=true$/u);
  view = await dialog.dispatch({ action: 'test', password: 'only-this-attempt' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(rows.size, 0);
  assert.equal(calls[0].password, 'only-this-attempt');
  assert.equal(JSON.stringify(view).includes('only-this-attempt'), false);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.problem, null);
  assert.equal(rows.size, 1);
  const id = [...rows.keys()][0];
  await dialog.dispatch({ action: 'edit', values: { name: 'Discarded' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  assert.notEqual(rows.get(id).profile.name, 'Discarded');
  const reopened = createDataSourceDialogSession(mysql, { selectedId: id, hsqldbAdapter });
  assert.equal(reopened.snapshot().selected.profile.path, path.resolve('fixture'));
  assert.equal(reopened.snapshot().selected.profile.jar, path.resolve('approved-hsqldb.jar'));
  reopened.dispose();
});

test('HSQLDB central dialog rejects unsupported modes before backend Test or Apply', async () => {
  const mysql = { list: () => [], test() {}, save() {}, remove() {} };
  const hsqldbAdapter = { list: () => [], normalize: hsqldbProfile,
    test() { assert.fail('Unsupported mode reached backend'); },
    save() { assert.fail('Unsupported mode reached backend'); } };
  const dialog = createDataSourceDialogSession(mysql, { engine: 'HSQLDB', hsqldbAdapter });
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { connectionType: 'in-memory' } }),
    /persistent JDBC worker/);
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { connectionType: 'url-only' } }),
    /URL only/);
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { jdbcUrl: 'jdbc:hsqldb:mem:fake' } }),
    /unsupported/);
  assert.equal(dialog.snapshot().selected.profile.connectionType, 'embedded');
  dialog.dispose();
});
