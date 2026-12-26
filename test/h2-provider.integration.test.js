'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');
const { consoleQuery } = require('./support/live-console');

const jar = process.env.ROCKETBRAIN_H2_TEST_JAR;
const file = process.env.ROCKETBRAIN_H2_TEST_FILE;
const javaHome = process.env.ROCKETBRAIN_H2_TEST_JAVA_HOME;
const fixtureReady = Boolean(jar && file && javaHome);
const digest = async filename => crypto.createHash('sha256').update(await fs.readFile(filename)).digest('hex');

test('approved H2 JAR opens a disposable existing file, catalogs tables and reads without changing bytes',
  { skip: fixtureReady ? false : 'Provide a disposable H2 JAR, .mv.db file, and JDK 25.' }, async () => {
    const values = new Map(), state = { get: key => values.get(key),
      async update(key, value) { values.set(key, structuredClone(value)); } };
    let approvals = 0;
    const adapter = createH2DialogAdapter({ state, getJavaHome: () => javaHome,
      approve: async () => { approvals++; return true; }, approveSource: async () => true });
    const profile = { id: crypto.randomUUID(), name: 'Disposable H2', user: 'sa',
      jar: path.resolve(jar), connectionType: 'embedded', file: path.resolve(file) };
    const before = await digest(file);
    const tested = await adapter.test({ profile, password: '' });
    assert.match(tested.serverVersion, /^2\.\d+\./u);
    const saved = await adapter.save({ profile });
    assert.equal(approvals, 1);
    const session = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    const table = session.objects.find(object => object.name === 'EVENTS');
    assert.ok(table, 'the disposable EVENTS table should appear in the catalog');
    const target = { profileId: session.profileId, revision: session.revision,
      connectionId: session.connectionId, objectIndex: session.objects.indexOf(table), object: table };
    const opened = await adapter.objectRequest(target).load();
    assert.equal(opened.rows[0][1], 'ready');
    assert.equal(await digest(file), before, 'Test Connection and Database Explorer must not modify the H2 file');
    // A console may write, so H2 opens the file for writing there.
    const query = await consoleQuery(adapter, 'h2', session, 'SELECT ID, NOTE FROM EVENTS ORDER BY ID;', { javaHome });
    assert.equal(query.rows[0][0], '1');
    assert.equal(query.rows[0][1], 'ready');
    adapter.closeSaved();
    adapter.dispose();
  });

test('approved H2 JAR reads a disposable loopback TCP H2 server',
  { skip: fixtureReady && process.env.ROCKETBRAIN_H2_TEST_PORT &&
    process.env.ROCKETBRAIN_H2_TEST_REMOTE_NAME ? false : 'Provide a disposable H2 loopback server.' }, async () => {
    const values = new Map(), state = { get: key => values.get(key),
      async update(key, value) { values.set(key, structuredClone(value)); } };
    const adapter = createH2DialogAdapter({ state, getJavaHome: () => javaHome,
      approve: async () => true, approveSource: async () => true });
    const profile = { id: crypto.randomUUID(), name: 'Disposable H2 TCP', user: 'sa',
      jar: path.resolve(jar), connectionType: 'remote', host: '127.0.0.1',
      port: Number(process.env.ROCKETBRAIN_H2_TEST_PORT),
      database: process.env.ROCKETBRAIN_H2_TEST_REMOTE_NAME };
    const tested = await adapter.test({ profile, password: '' });
    assert.match(tested.serverVersion, /^2\.\d+\./u);
    const saved = await adapter.save({ profile });
    const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    const result = await consoleQuery(adapter, 'h2', opened, 'SELECT NOTE FROM EVENTS WHERE ID = 1;', { javaHome });
    assert.equal(result.rows[0][0], 'remote-ready');
    adapter.closeSaved(); adapter.dispose();
  });

test('URL only opens a disposable H2 file with enforced existing-file and read-only options',
  { skip: fixtureReady ? false : 'Provide a disposable H2 JAR, .mv.db file, and JDK 25.' }, async () => {
    const values = new Map(), state = { get: key => values.get(key),
      async update(key, value) { values.set(key, structuredClone(value)); } };
    const adapter = createH2DialogAdapter({ state, getJavaHome: () => javaHome,
      approve: async () => true, approveSource: async () => true });
    const before = await digest(file);
    const profile = { id: crypto.randomUUID(), name: 'Disposable H2 URL', user: 'sa',
      jar: path.resolve(jar), connectionType: 'url-only',
      jdbcUrl: `jdbc:h2:file:${path.resolve(file).slice(0, -'.mv.db'.length)};IFEXISTS=TRUE;ACCESS_MODE_DATA=r` };
    const tested = await adapter.test({ profile, password: '' });
    assert.match(tested.serverVersion, /^2\.\d+\./u);
    const saved = await adapter.save({ profile });
    const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    assert.equal(await digest(file), before);
    const result = await consoleQuery(adapter, 'h2', opened, 'SELECT NOTE FROM EVENTS WHERE ID = 1;', { javaHome });
    assert.equal(result.rows[0][0], 'ready');
    adapter.closeSaved(); adapter.dispose();
  });
