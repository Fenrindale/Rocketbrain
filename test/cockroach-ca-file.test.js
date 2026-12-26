'use strict';

// The CA file that was approved with a CockroachDB source is the one that its connection is compared with, whatever file a draft in the window names.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createCockroachDialogAdapter } = require('../src/db/cockroach-dialog-adapter');
const { inspected, jar, memory, secretsOf } = require('./support/source-kit');

/** An open source that is checked with the file `one`. */
async function connected(t) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-cockroach-ca-')));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const one = path.join(folder, 'one.pem'), two = path.join(folder, 'two.pem'), sessions = [];
  await fs.writeFile(one, 'first'); await fs.writeFile(two, 'second');
  const adapter = createCockroachDialogAdapter({ state: memory().state, isTrusted: () => true, getJavaHome: () => 'java', passwords: { state: memory().state, secrets: secretsOf(new Map()), sessionId: 'run' },
    inspect: inspected('org.postgresql.Driver'), approve: async () => true, approveSource: async () => true,
    async open() {
      const session = { isEnded: false }; sessions.push(session);
      return { catalog: { connection: { product: 'PostgreSQL', catalog: 'shop', schema: 'public' }, objects: [{ catalog: 'shop', schema: 'public', name: 'books', kind: 'TABLE' }] }, ended: () => session.isEnded,
        async run({ sql }) { return { rows: [[/version/u.test(sql ?? '') ? 'CockroachDB CCL v25' : 1]] }; }, async close() { session.isEnded = true; } };
    } });
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', user: 'root', jar, connectionType: 'default', host: 'db.example.org', port: 26257, database: 'shop', schema: 'public', tlsMode: 'verify-full', ca: one, authMode: 'user-password' },
    password: 'typed', passwordPolicy: 'forever' });
  const refresh = () => adapter.openSaved({ id: row.id, revision: row.revision }).then(() => 'connected', error => error.message);
  assert.equal(await refresh(), 'connected');
  return { adapter, row, one, two, refresh, session: sessions[0] };
}

test('testing a draft with another CA file or with none leaves the open source as it is', async t => {
  for (const draft of [c => ({ ca: c.two }), () => ({ tlsMode: 'require' })]) {
    const c = await connected(t), opened = c.adapter.session();
    await c.adapter.test({ profile: { ...c.row.profile, ...draft(c) }, password: 'typed' });
    // The server ended the connection: reading a table makes it again.
    c.session.isEnded = true;
    await c.adapter.objectRequest({ ...opened, objectIndex: 0, object: opened.objects[0] }).load();
    assert.deepEqual([await c.refresh(), Boolean(c.adapter.session())], ['connected', true]);
    await c.adapter.dispose();
  }
});

test('a CA file with another content is not taken until the source is reviewed again', async t => {
  const c = await connected(t);
  await fs.writeFile(c.one, 'changed');
  assert.match(await c.refresh(), /root CA file changed/u);
  assert.equal(await c.refresh(), 'connected', 'the next connect asks for the new file');
  await c.adapter.dispose();
});
