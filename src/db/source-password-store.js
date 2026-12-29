'use strict';

const { randomUUID } = require('node:crypto');
const { createSourceQueue } = require('./source-queue');

const policies = Object.freeze(['never', 'forSession', 'untilRestart', 'forever']);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });

/**
 * The passwords of the data sources of one engine, for as long as the Save box of each source says. A password itself is only in the secret
 * storage of the editor (Forever, Until restart) or in memory (For session). `load` and `persist` keep what is not secret: the `scope` that
 * tells the secrets of this project from others, the sources with a password (`saved`), what the Save boxes say (`policies`), and for
 * callers that give one a mark of the place each password was typed for (`targets`). `secretName(scope, id)` is the name of a secret.
 */
function createSourcePasswordStore({ label, secrets, sessionId, limit, load, persist: write, secretName, scope: given }) {
  // Read anew each time: another window of the same project writes there as well.
  function notes() {
    const { saved, policies: kept, targets } = load() ?? {}, last = lines => Object.fromEntries(lines.filter(([id]) => uuid(id)).slice(-limit));
    return { saved: Array.isArray(saved) ? saved.filter(uuid).slice(-limit) : [],
      policies: last(Object.entries(kept ?? {}).filter(([, value]) => policies.includes(value) && value !== 'never')),
      targets: last(Object.entries(targets ?? {}).filter(([, value]) => typeof value === 'string')) };
  }
  const before = load()?.scope, scope = given ?? (uuid(before) ? before : randomUUID());
  const isSaved = id => notes().saved.includes(id);
  const sessionPasswords = new Map(), runPasswords = new Map(), refused = new Set(), restoring = new Map();
  const available = Boolean(secrets && ['get', 'store', 'delete'].every(name => typeof secrets[name] === 'function'));
  const appSession = typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
  const key = id => {
    if (!uuid(id)) throw fail(`Select a current ${label} data source.`);
    return secretName(scope, id);
  };
  const runKey = id => `${key(id)}.run`;
  const lineOf = id => { const { saved, policies: kept, targets } = notes(); return { saved: saved.includes(id), policy: kept[id], target: targets[id] }; };
  let writing = Promise.resolve();
  /**
   * Writes the line of one source, one after the other, and leaves those of the others as they stand. A source that left the project file outside
   * of the window leaves its line here: the newest ones are those that are still in use.
   */
  function note(id, { saved, policy, target }) {
    return writing = writing.catch(() => {}).then(() => {
      const now = notes(), put = (lines, value) => { const { [id]: _old, ...others } = lines; return Object.fromEntries(Object.entries({ ...others, ...value !== undefined && { [id]: value } }).slice(-limit)); };
      return write({ scope, saved: [...now.saved.filter(item => item !== id), ...saved ? [id] : []].slice(-limit), policies: put(now.policies, policy === 'never' ? undefined : policy),
        targets: put(now.targets, target) });
    });
  }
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
  const runReady = Promise.allSettled(Object.entries(notes().policies).filter(([, policy]) => policy === 'untilRestart').map(([id]) => readRun(id)));
  async function restore(id, value, line, oldRun) {
    if (available) {
      if (value === undefined) await secrets.delete(key(id)); else await secrets.store(key(id), value);
      if (oldRun === undefined) await secrets.delete(runKey(id)); else await secrets.store(runKey(id), oldRun);
    }
    await note(id, line);
  }
  /** The password that is kept, also one that a server refused. */
  async function stored(id) {
    await runReady;
    if (sessionPasswords.has(id)) return sessionPasswords.get(id);
    if (policyOf(id) === 'untilRestart') return readRun(id);
    if (!isSaved(id) || !available) return undefined;
    const value = await raw(id);
    if (typeof value === 'string') return value;
    await note(id, { ...lineOf(id), saved: false });
    return undefined;
  }
  const policyOf = id => { const { saved, policy } = lineOf(id); return policy ?? (saved ? 'forever' : 'never'); };
  const api = {
    available,
    has: isSaved,
    policy: policyOf,
    target: id => lineOf(id).target,
    availablePassword: id => !refused.has(id) && (isSaved(id) || sessionPasswords.has(id) || runPasswords.has(id)),
    expireSession(id) {
      restoring.delete(id);
      return sessionPasswords.delete(id);
    },
    /** Keeps the password that just opened a connection, for as long as the Save box of the source says. */
    async rememberForConnection(id, value, target, current = () => true) {
      if (typeof value !== 'string' || !current()) return;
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
        await note(id, { saved: true, policy, target });
      } else if (policy !== 'never' && lineOf(id).target !== target) await note(id, { ...lineOf(id), target });
      refused.delete(id);
    },
    /** A server did not take the password that is kept. It is not offered again until one opens a connection, and not deleted: the server may be the one that is wrong. */
    refuse(id) { refused.add(id); },
    /** The server took the password that is kept, where nothing was opened: in a test. */
    accept(id) { refused.delete(id); },
    close() { sessionPasswords.clear(); runPasswords.clear(); refused.clear(); restoring.clear(); },
    stored,
    read: async id => refused.has(id) ? undefined : stored(id),
    async withChange(id, value, action) {
      return this.withPolicyChange(id, value === undefined ? 'never' : 'forever', value, action);
    },
    /**
     * Does `action`, the change of the source itself, with a new password and a new Save box. Where it fails, both are as before. Without
     * a `value` nothing is kept yet: the first connection asks.
     */
    async withPolicyChange(id, policy, value, action, target) {
      await runReady;
      key(id);
      if (!policies.includes(policy)) throw fail(`Choose a supported ${label} password storage period.`);
      if (!available && policy === 'forever') throw fail(`${label} password storage is unavailable. Choose Never.`);
      if (policy === 'untilRestart' && (!appSession || !available)) throw fail('Until restart password storage is unavailable in this editor session.');
      const keeps = typeof value === 'string', before = await stored(id);
      const previous = await raw(id), previousRun = await rawRun(id), line = lineOf(id), wasRefused = refused.has(id);
      const oldRun = runPasswords.get(id);
      if (sessionPasswords.has(id)) restoring.set(id, sessionPasswords.get(id));
      try {
        if (policy === 'forever' && keeps) await secrets.store(key(id), value);
        else if (available) await secrets.delete(key(id));
        sessionPasswords.delete(id); runPasswords.delete(id);
        if (value !== before) refused.delete(id);
        if (policy === 'untilRestart' && keeps) {
          await secrets.store(runKey(id), JSON.stringify({ sessionId: appSession, password: value }));
          runPasswords.set(id, value);
        } else if (available) await secrets.delete(runKey(id));
        await note(id, { saved: policy === 'forever' && keeps, policy, target: policy === 'never' ? undefined : target });
        // Saving the profile can close its previous session. The password
        // entered with this change belongs to the next connection.
        const result = await action();
        if (policy === 'forSession' && keeps) sessionPasswords.set(id, value);
        return result;
      } catch (error) {
        sessionPasswords.delete(id); runPasswords.delete(id);
        // Disconnect may have expired the old login while a save was waiting.
        if (restoring.has(id)) sessionPasswords.set(id, restoring.get(id));
        if (oldRun !== undefined) runPasswords.set(id, oldRun);
        if (wasRefused) refused.add(id);
        try { await restore(id, previous, line, previousRun); }
        catch { throw fail(`The ${label} password change failed and its previous secret could not be restored.`); }
        throw error;
      } finally { restoring.delete(id); }
    },
    async remove(id, action) {
      // Sources of older versions can have an id that is no UUID. They have no password here.
      if (!uuid(id)) return action();
      return this.withPolicyChange(id, 'never', undefined, action);
    }
  };
  // The secret and its storage policy change together. An older save must
  // finish rolling back before a later one writes, even for the same policy.
  const queue = createSourceQueue();
  for (const name of ['withPolicyChange', 'rememberForConnection', 'stored', 'read']) {
    const action = api[name];
    api[name] = (id, ...args) => queue.run(id, () => action(id, ...args));
  }
  return api;
}

module.exports = { createSourcePasswordStore, passwordPolicies: policies };
