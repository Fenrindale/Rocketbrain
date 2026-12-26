'use strict';

const { randomUUID } = require('node:crypto');

const policies = Object.freeze(['never', 'forSession', 'untilRestart', 'forever']);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });

/**
 * The passwords of the data sources of one engine, for as long as the Save box of each source says. A password itself is only in the secret
 * storage of the editor (Forever, Until restart) or in memory (For session). `load` and `persist` keep what is not secret: the `scope` that
 * tells the secrets of this project from others, the sources with a password (`saved`), and what the Save boxes say (`policies`).
 * `secretName(scope, id)` is the name of a secret.
 */
function createSourcePasswordStore({ label, secrets, sessionId, limit, load, persist: write, secretName }) {
  const before = load() ?? {};
  const scope = uuid(before.scope) ? before.scope : randomUUID();
  const saved = new Set(Array.isArray(before.saved) ? before.saved.filter(uuid).slice(-limit) : []);
  const kept = new Map(Object.entries(before.policies || {}).filter(([id, value]) => uuid(id) && policies.includes(value) && value !== 'never').slice(-limit));
  const sessionPasswords = new Map(), runPasswords = new Map(), refused = new Set();
  const available = Boolean(secrets && ['get', 'store', 'delete'].every(name => typeof secrets[name] === 'function'));
  const appSession = typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
  const key = id => {
    if (!uuid(id)) throw fail(`Select a current ${label} data source.`);
    return secretName(scope, id);
  };
  const runKey = id => `${key(id)}.run`;
  // A source that left the project file outside of the window leaves its lines here: the newest ones are those that are still in use.
  const persist = () => write({ scope, saved: [...saved].slice(-limit), policies: Object.fromEntries([...kept].slice(-limit)) });
  const raw = async id => available ? secrets.get(key(id)) : undefined;
  const rawRun = async id => available ? secrets.get(runKey(id)) : undefined;
  async function readRun(id) {
    if (runPasswords.has(id)) return runPasswords.get(id);
    if (!appSession || !available) return undefined;
    const rawValue = await rawRun(id);
    if (rawValue === undefined) return undefined;
    let envelope;
    try { envelope = JSON.parse(rawValue); } catch { /* Not one of ours: it goes. */ }
    if (envelope?.sessionId === appSession && typeof envelope.password === 'string') {
      runPasswords.set(id, envelope.password);
      return envelope.password;
    }
    await secrets.delete(runKey(id));
    return undefined;
  }
  const runReady = Promise.allSettled([...kept].filter(([, policy]) => policy === 'untilRestart').map(([id]) => readRun(id)));
  async function restore(id, value, marked, oldRun) {
    if (available) {
      if (value === undefined) await secrets.delete(key(id)); else await secrets.store(key(id), value);
      if (oldRun === undefined) await secrets.delete(runKey(id)); else await secrets.store(runKey(id), oldRun);
    }
    if (marked) saved.add(id); else saved.delete(id);
    await persist();
  }
  /** The password that is kept, also one that a server refused. */
  async function stored(id) {
    await runReady;
    if (sessionPasswords.has(id)) return sessionPasswords.get(id);
    if (policyOf(id) === 'untilRestart') return readRun(id);
    if (!saved.has(id) || !available) return undefined;
    const value = await raw(id);
    if (typeof value === 'string') return value;
    saved.delete(id);
    await persist();
    return undefined;
  }
  const policyOf = id => kept.get(id) || (saved.has(id) ? 'forever' : 'never');
  return {
    available,
    has: id => saved.has(id),
    policy: policyOf,
    availablePassword: id => !refused.has(id) && (saved.has(id) || sessionPasswords.has(id) || runPasswords.has(id)),
    expireSession: id => sessionPasswords.delete(id),
    /** Keeps the password that just opened a connection, for as long as the Save box of the source says. */
    async rememberForConnection(id, value) {
      if (typeof value !== 'string') return;
      const policy = policyOf(id);
      if (policy === 'forSession') sessionPasswords.set(id, value);
      if (policy === 'untilRestart') {
        if (!appSession || !available) throw fail('Until restart password storage is unavailable in this editor session.');
        await secrets.store(runKey(id), JSON.stringify({ sessionId: appSession, password: value }));
        runPasswords.set(id, value);
      }
      // Forever has nothing yet where Apply came before a password, and something old where the server took another one.
      if (policy === 'forever' && available && await stored(id) !== value) {
        await secrets.store(key(id), value);
        saved.add(id);
        await persist();
      }
      refused.delete(id);
    },
    /** A server did not take the password that is kept. It is not offered again until one opens a connection, and not deleted: the server may be the one that is wrong. */
    refuse(id) { refused.add(id); },
    /** The server took the password that is kept, where nothing was opened: in a test. */
    accept(id) { refused.delete(id); },
    close() { sessionPasswords.clear(); runPasswords.clear(); refused.clear(); },
    stored,
    read: async id => refused.has(id) ? undefined : stored(id),
    async withChange(id, value, action) {
      return this.withPolicyChange(id, value === undefined ? 'never' : 'forever', value, action);
    },
    /**
     * Does `action`, the change of the source itself, with a new password and a new Save box. Where it fails, both are as before. Without
     * a `value` nothing is kept yet: the first connection asks.
     */
    async withPolicyChange(id, policy, value, action) {
      await runReady;
      key(id);
      if (!policies.includes(policy)) throw fail(`Choose a supported ${label} password storage period.`);
      if (!available && policy === 'forever') throw fail(`${label} password storage is unavailable. Choose Never.`);
      if (policy === 'untilRestart' && (!appSession || !available)) throw fail('Until restart password storage is unavailable in this editor session.');
      const keeps = typeof value === 'string', before = await stored(id);
      const previous = await raw(id), previousRun = await rawRun(id), marked = saved.has(id), wasRefused = refused.has(id);
      const oldPolicy = kept.get(id), oldSession = sessionPasswords.get(id), oldRun = runPasswords.get(id);
      try {
        if (policy === 'forever' && keeps) { await secrets.store(key(id), value); saved.add(id); }
        else {
          if (available) await secrets.delete(key(id));
          saved.delete(id);
        }
        sessionPasswords.delete(id); runPasswords.delete(id);
        if (value !== before) refused.delete(id);
        if (policy === 'forSession' && keeps) sessionPasswords.set(id, value);
        if (policy === 'untilRestart' && keeps) {
          await secrets.store(runKey(id), JSON.stringify({ sessionId: appSession, password: value }));
          runPasswords.set(id, value);
        } else if (available) await secrets.delete(runKey(id));
        if (policy === 'never') kept.delete(id); else kept.set(id, policy);
        await persist();
        return await action();
      } catch (error) {
        sessionPasswords.delete(id); runPasswords.delete(id);
        if (oldSession !== undefined) sessionPasswords.set(id, oldSession);
        if (oldRun !== undefined) runPasswords.set(id, oldRun);
        if (oldPolicy === undefined) kept.delete(id); else kept.set(id, oldPolicy);
        if (wasRefused) refused.add(id);
        try { await restore(id, previous, marked, previousRun); }
        catch { throw fail(`The ${label} password change failed and its previous secret could not be restored.`); }
        throw error;
      }
    },
    async remove(id, action) {
      // Sources of older versions can have an id that is no UUID. They have no password here.
      if (!uuid(id)) return action();
      return this.withPolicyChange(id, 'never', undefined, action);
    }
  };
}

module.exports = { createSourcePasswordStore, passwordPolicies: policies };
