'use strict';

const { randomUUID } = require('node:crypto');

const scopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
const savedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
const policyKey = 'rocketbrain.jdbc.postgresqlPasswordPolicies.v1';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });

function createPostgreSqlPasswordStore(state, secrets, { sessionId } = {}) {
  const scope = uuid(state.get(scopeKey)) ? state.get(scopeKey) : randomUUID();
  const stored = state.get(savedKey);
  const saved = new Set(Array.isArray(stored) ? stored.filter(uuid).slice(0, 20) : []);
  const policies = new Map(Object.entries(state.get(policyKey, {}) || {}).filter(([id, value]) =>
    uuid(id) && ['forSession', 'untilRestart', 'forever'].includes(value)).slice(0, 20));
  const sessionPasswords = new Map(), runPasswords = new Map();
  const available = Boolean(secrets && ['get', 'store', 'delete'].every(name => typeof secrets[name] === 'function'));
  const appSession = typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
  const key = id => {
    if (!uuid(id)) throw fail('Select a current PostgreSQL data source.');
    return `rocketbrain.jdbc.postgresql.${scope}.${id}`;
  };
  const persist = async () => {
    await state.update(scopeKey, scope);
    await state.update(savedKey, [...saved]);
    await state.update(policyKey, Object.fromEntries(policies));
  };
  async function raw(id) {
    if (!available) return undefined;
    return secrets.get(key(id));
  }
  const runKey = id => `${key(id)}.run`;
  async function rawRun(id) { return available ? secrets.get(runKey(id)) : undefined; }
  async function readRun(id) {
    if (runPasswords.has(id)) return runPasswords.get(id);
    if (!appSession || !available) return undefined;
    const rawValue = await rawRun(id);
    if (rawValue === undefined) return undefined;
    let envelope; try { envelope = JSON.parse(rawValue); } catch {}
    if (envelope?.sessionId === appSession && typeof envelope.password === 'string') {
      runPasswords.set(id, envelope.password); return envelope.password;
    }
    await secrets.delete(runKey(id));
    return undefined;
  }
  const runReady = Promise.allSettled([...policies].filter(([, policy]) => policy === 'untilRestart')
    .map(([id]) => readRun(id)));
  async function restore(id, value, marked, oldRun) {
    if (available) {
      if (value === undefined) await secrets.delete(key(id));
      else await secrets.store(key(id), value);
      if (oldRun === undefined) await secrets.delete(runKey(id));
      else await secrets.store(runKey(id), oldRun);
    }
    if (marked) saved.add(id); else saved.delete(id);
    await persist();
  }
  return {
    available,
    has(id) { return saved.has(id); },
    policy(id) { return policies.get(id) || (saved.has(id) ? 'forever' : 'never'); },
    availablePassword(id) { return saved.has(id) || sessionPasswords.has(id) || runPasswords.has(id); },
    expireSession(id) { return sessionPasswords.delete(id); },
    async rememberForConnection(id, value) {
      if (typeof value !== 'string') return;
      if (this.policy(id) === 'forSession') sessionPasswords.set(id, value);
      if (this.policy(id) === 'untilRestart') {
        if (!appSession || !available) throw fail('Until restart password storage is unavailable in this editor session.');
        await secrets.store(runKey(id), JSON.stringify({ sessionId: appSession, password: value }));
        runPasswords.set(id, value);
      }
    },
    close() { sessionPasswords.clear(); runPasswords.clear(); },
    async read(id) {
      await runReady;
      if (sessionPasswords.has(id)) return sessionPasswords.get(id);
      if (this.policy(id) === 'untilRestart') return readRun(id);
      if (!saved.has(id) || !available) return undefined;
      const value = await raw(id);
      if (typeof value === 'string') return value;
      saved.delete(id);
      await persist();
      return undefined;
    },
    async withChange(id, value, action) {
      return this.withPolicyChange(id, value === undefined ? 'never' : 'forever', value, action);
    },
    async withPolicyChange(id, policy, value, action) {
      await runReady;
      key(id);
      if (!['never', 'forSession', 'untilRestart', 'forever'].includes(policy))
        throw fail('Choose a supported PostgreSQL password storage period.');
      if (policy !== 'never' && typeof value !== 'string')
        throw fail('Enter a PostgreSQL password for the selected storage period.');
      if (!available) {
        if (policy === 'forever') throw fail('PostgreSQL password storage is unavailable. Choose Never.');
      }
      if (policy === 'untilRestart' && (!appSession || !available))
        throw fail('Until restart password storage is unavailable in this editor session.');
      const previous = await raw(id), previousRun = await rawRun(id), marked = saved.has(id);
      const oldPolicy = policies.get(id), oldSession = sessionPasswords.get(id), oldRun = runPasswords.get(id);
      try {
        if (policy !== 'forever') {
          if (available) await secrets.delete(key(id));
          saved.delete(id);
        } else {
          await secrets.store(key(id), value); saved.add(id);
        }
        sessionPasswords.delete(id); runPasswords.delete(id);
        if (policy === 'forSession') sessionPasswords.set(id, value);
        if (available) {
          if (policy === 'untilRestart') await secrets.store(runKey(id),
            JSON.stringify({ sessionId: appSession, password: value }));
          else await secrets.delete(runKey(id));
        }
        if (policy === 'untilRestart') runPasswords.set(id, value);
        if (policy === 'never') policies.delete(id); else policies.set(id, policy);
        await persist();
        return await action();
      } catch (error) {
        sessionPasswords.delete(id); runPasswords.delete(id);
        if (oldSession !== undefined) sessionPasswords.set(id, oldSession);
        if (oldRun !== undefined) runPasswords.set(id, oldRun);
        if (oldPolicy === undefined) policies.delete(id); else policies.set(id, oldPolicy);
        try { await restore(id, previous, marked, previousRun); }
        catch { throw fail('The PostgreSQL password change failed and its previous secret could not be restored.'); }
        throw error;
      }
    },
    async remove(id, action) {
      // Older generic JDBC profiles can have IDs accepted by jdbc-profiles
      // that predate this SecretStorage key format. They have no saved secret.
      if (!uuid(id)) return action();
      return this.withChange(id, undefined, action);
    }
  };
}

module.exports = { createPostgreSqlPasswordStore };
