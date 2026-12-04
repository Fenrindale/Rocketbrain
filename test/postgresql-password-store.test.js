'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPostgreSqlPasswordStore } = require('../src/db/postgresql-password-store');

const id = '00000000-0000-4000-a000-000000000073';

function fixture() {
  const values = new Map(), secretValues = new Map();
  const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
  const secrets = { get: key => secretValues.get(key), async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); } };
  return { values, secretValues, state, secrets };
}

test('PostgreSQL Forever stores only an opaque marker in workspace state and resolves after restart', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets);
  assert.equal(store.has(id), false);
  const result = await store.withChange(id, 'private-secret', async () => 'saved');
  assert.equal(result, 'saved');
  assert.equal(store.has(id), true);
  assert.equal(JSON.stringify([...f.values]).includes('private-secret'), false);
  assert.equal(f.secretValues.size, 1);
  const reopened = createPostgreSqlPasswordStore(f.state, f.secrets);
  assert.equal(await reopened.read(id), 'private-secret');
  await reopened.withChange(id, undefined, async () => 'removed');
  assert.equal(reopened.has(id), false);
  assert.equal(f.secretValues.size, 0);
});

test('PostgreSQL password changes roll back when profile mutation fails', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets);
  await store.withChange(id, 'old-secret', async () => 'saved');
  await assert.rejects(store.withChange(id, 'new-secret', async () => { throw Error('stale profile'); }),
    /stale profile/);
  assert.equal(await store.read(id), 'old-secret');
  await assert.rejects(store.remove(id, async () => { throw Error('remove refused'); }), /remove refused/);
  assert.equal(await store.read(id), 'old-secret');
});

test('PostgreSQL missing OS secret clears stale marker and unavailable storage refuses Forever', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets);
  await store.withChange(id, 'secret', async () => 'saved');
  f.secretValues.clear();
  assert.equal(await store.read(id), undefined);
  assert.equal(store.has(id), false);
  const unavailable = createPostgreSqlPasswordStore(f.state);
  await assert.rejects(unavailable.withChange(id, 'secret', async () => {}), /unavailable/);
  assert.equal(JSON.stringify([...f.values]).includes('secret'), false);
});

test('legacy generic JDBC profile removal is not blocked by PostgreSQL secret keys', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets);
  const legacyId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  let removed = false;
  await store.remove(legacyId, async () => { removed = true; });
  assert.equal(removed, true);
  assert.equal(f.secretValues.size, 0);
});
