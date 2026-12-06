'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const fixtureRoot = process.env.ROCKETBRAIN_OWNED_FIXTURE_ROOT || path.resolve(__dirname, '..');
const { startFixture } = require(path.join(fixtureRoot, 'scripts/integration-db'));
const { startMysqlFixture } = require(path.join(fixtureRoot, 'scripts/integration-mysql'));
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createScopedConnectionProfiles } = require('../src/db/scoped-connection-profiles');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { serializeDataSourceSnippet, parseDataSourceSnippet } = require('../src/db/datagrip-project-files');
const { MysqlService } = require('../src/db/mysql');

function manager() {
  const values = new Map(), secretValues = new Map();
  const state = { get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    async update(key, value) { values.set(key, structuredClone(value)); } };
  const secrets = { get: async key => secretValues.get(key),
    async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); } };
  const api = createConnectionProfiles({ state, secrets, isTrusted: () => true,
    getActiveProfile: () => null, connect: async () => {}, disconnect: async () => {},
    createService: config => new MysqlService(config) });
  return { api, secretValues };
}

async function inspect(engine, fixture) {
  const config = fixture.config;
  const main = manager(), destination = manager(), project = manager(), global = manager();
  try {
    const profile = { id: randomUUID(), name: `${engine} owned source`, group: '',
      color: 'none', provider: engine, host: config.host, port: config.port,
      user: config.user, database: config.database, tls: { mode: 'disabled' }, ssh: null,
      sessionControl: 'single-shared' };
    const original = await main.api.save({ profile, password: config.password,
      rememberPassword: true });
    assert.equal(original.hasSavedPassword, true);
    const dialog = createDataSourceDialogSession(main.api, { selectedId: original.id });
    const staged = await dialog.dispatch({ action: 'duplicate' });
    assert.equal(main.api.list().length, 1);
    const applied = await dialog.dispatch({ action: 'apply' });
    assert.equal(applied.problem, null);
    const copy = main.api.list().find(row => row.id === staged.selectedId);
    assert.ok(copy && copy.hasSavedPassword);
    assert.equal(main.secretValues.size, 2);
    assert.equal((await main.api.test({ profile: copy.profile })).database, config.database);
    const xml = serializeDataSourceSnippet({ id: original.id, profile: original.profile,
      scope: 'project' });
    assert.equal(xml.includes(config.password), false);
    const parsed = parseDataSourceSnippet(xml);
    const paste = createDataSourceDialogSession(destination.api, { clipboardProfile: parsed });
    assert.equal(paste.snapshot().selected.passwordPolicy, 'never');
    assert.equal(destination.api.list().length, 0);
    await paste.dispatch({ action: 'apply' });
    const pasted = destination.api.list()[0];
    assert.equal(pasted.hasSavedPassword, false);
    assert.equal(destination.secretValues.size, 0);
    assert.equal((await destination.api.test({ profile: pasted.profile,
      password: config.password })).database, config.database);
    const globalSource = await global.api.save({ profile: { ...profile, id: randomUUID(),
      name: `${engine} global` }, password: config.password, rememberPassword: true });
    const scoped = createScopedConnectionProfiles({ project: project.api, global: global.api });
    const globalDialog = createDataSourceDialogSession(scoped, { selectedId: globalSource.id });
    const globalDraft = await globalDialog.dispatch({ action: 'duplicate' });
    assert.equal(globalDraft.selected.scope, 'global');
    const globalApply = await globalDialog.dispatch({ action: 'apply',
      credentialsById: { [globalDraft.selectedId]: { password: config.password } } });
    assert.equal(globalApply.problem, null);
    assert.equal(project.api.list().length, 0);
    assert.equal(global.api.list().length, 2);
    assert.equal(global.secretValues.size, 2);
    const globalCopy = global.api.list().find(row => row.id === globalDraft.selectedId);
    assert.equal((await global.api.test({ profile: globalCopy.profile })).database, config.database);
    return { engine, version: String(fixture.server.version).split('-')[0],
      ownedPort: config.port, sameScopeCopyVerified: true, independentSecrets: 2,
      clipboardImportVerified: true, globalScopeRetainedAfterPasswordEntry: true,
      persistedClipboardSecrets: 0 };
  } finally {
    await Promise.allSettled([main.api.dispose(), destination.api.dispose(),
      project.api.dispose(), global.api.dispose()]);
  }
}

(async () => {
  for (const [engine, start] of [['mysql', startMysqlFixture], ['mariadb', startFixture]]) {
    let fixture;
    try {
      fixture = await start();
      console.log(JSON.stringify(await inspect(engine, fixture)));
    } finally {
      if (fixture) await fixture.stop();
    }
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
