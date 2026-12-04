'use strict';

const { randomUUID } = require('node:crypto');

const scopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
const savedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });

function createPostgreSqlPasswordStore(state, secrets) {
  const scope = uuid(state.get(scopeKey)) ? state.get(scopeKey) : randomUUID();
  const stored = state.get(savedKey);
  const saved = new Set(Array.isArray(stored) ? stored.filter(uuid).slice(0, 20) : []);
  const available = Boolean(secrets && ['get', 'store', 'delete'].every(name => typeof secrets[name] === 'function'));
  const key = id => {
    if (!uuid(id)) throw fail('Select a current PostgreSQL data source.');
    return `rocketbrain.jdbc.postgresql.${scope}.${id}`;
  };
  const persist = async () => {
    await state.update(scopeKey, scope);
    await state.update(savedKey, [...saved]);
  };
  async function raw(id) {
    if (!available) return undefined;
    return secrets.get(key(id));
  }
  async function restore(id, value, marked) {
    if (!available) return;
    if (value === undefined) await secrets.delete(key(id));
    else await secrets.store(key(id), value);
    if (marked) saved.add(id); else saved.delete(id);
    await persist();
  }
  return {
    available,
    has(id) { return saved.has(id); },
    async read(id) {
      if (!saved.has(id) || !available) return undefined;
      const value = await raw(id);
      if (typeof value === 'string') return value;
      saved.delete(id);
      await persist();
      return undefined;
    },
    async withChange(id, value, action) {
      if (!available) {
        if (value !== undefined) throw fail('PostgreSQL password storage is unavailable. Choose Never.');
        return action();
      }
      const previous = await raw(id), marked = saved.has(id);
      try {
        if (value === undefined) {
          await secrets.delete(key(id)); saved.delete(id);
        } else {
          if (typeof value !== 'string') throw fail('Enter a PostgreSQL password to save.');
          await secrets.store(key(id), value); saved.add(id);
        }
        await persist();
        return await action();
      } catch (error) {
        try { await restore(id, previous, marked); }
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
