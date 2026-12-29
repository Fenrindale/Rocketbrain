'use strict';

const { createHash } = require('node:crypto');
const { createSourcePasswordStore, passwordPolicies } = require('./source-password-store');
const { loginRefused } = require('./login-refused');
const { createConnectionAttempts } = require('./connection-attempts');

const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });
const targetFields = ['connectionType', 'host', 'port', 'instance', 'sid', 'service', 'file', 'path', 'jdbcUrl', 'driverId', 'user', 'authMode', 'tlsMode', 'ca', 'trustServerCertificate'];

/** To whom a password goes, and under which protection. One that was typed for this is never sent anywhere else. The database of a server does not matter. */
const targetOf = profile => JSON.stringify(targetFields.map(name =>
  // Where the URL is not the address itself it is only made of the other fields, and not each profile has it.
  name === 'jdbcUrl' && !profile?.driverId && profile?.connectionType !== 'url-only' ? null : profile?.[name] || null));
const markOf = profile => createHash('sha256').update(targetOf(profile)).digest('hex');
/**
 * A password is kept together with that place and is read for no other one. The record of the sources can change where this is not noticed:
 * in another window, by an older version, or by hand.
 */
const seal = (profile, password) => typeof password === 'string' ? JSON.stringify([markOf(profile), password]) : undefined;
function unseal(profile, kept) {
  let place, password;
  try { [place, password] = JSON.parse(kept); } catch { /* Nothing is kept, or something that is not ours. */ }
  return place === markOf(profile) && typeof password === 'string' ? password : undefined;
}
const needsNone = profile => profile?.authMode === 'no-auth';

/**
 * Gives the adapter of an engine the choices of the Save box: it keeps the password of a source as long as the box says, and takes it for the
 * next connection. `passwords` has the `state` for what is not secret (src/db/password-notes.js), the `secrets` of the editor and its `sessionId`.
 * Without it the adapter stays one that asks each time.
 */
function withSourcePasswords(adapter, { engine, label, passwords, limit = 32, isTrusted = () => true }) {
  if (!passwords?.state) return adapter;
  const { state, secrets, sessionId } = passwords, stateKey = `rocketbrain.${engine}.passwords.v1`;
  const store = createSourcePasswordStore({ label, secrets, sessionId, limit, scope: state.scope,
    load: () => { const kept = state.get(stateKey); return kept?.version === 1 ? kept : undefined; },
    persist: kept => state.update(stateKey, { version: 1, ...kept }),
    secretName: (scope, id) => `rocketbrain.${engine}.password.${scope}.${id}` });
  let disposed = false, last;
  const waiting = createConnectionAttempts(label);
  // Adapters that keep concurrent connections announce the exact source they
  // close, including when its driver changes outside the source dialog.
  const closed = adapter.onDidClose?.(id => store.expireSession(id));
  const ready = () => !disposed && isTrusted();
  const rows = () => adapter.list();
  const openId = () => { if (!ready()) return undefined; const opened = adapter.session ? adapter.session() : adapter.active?.(); return opened?.profileId ?? opened?.id; };
  const sameTarget = profile => { const row = rows().find(item => item.id === profile?.id); return row && targetOf(row.profile) === targetOf(profile) ? row : undefined; };
  /** Opens a source with the password given, or with the one that is kept, and keeps what the server took. */
  const connect = (id, given, work) => waiting.run(id, signal => open(id, given, work, signal));
  async function open(id, given, work, signal) {
    const row = ready() ? rows().find(item => item.id === id) : undefined;
    // The adapter says itself what is wrong with the request.
    if (!row || needsNone(row.profile)) return work(needsNone(row?.profile) ? '' : given);
    const before = closed ? undefined : openId();
    // Something else may have ended the connection: the sources of own drivers share theirs with PostgreSQL.
    if (last && last !== before) store.expireSession(last);
    const password = typeof given === 'string' ? given : unseal(row.profile, await store.read(id));
    signal.throwIfAborted();
    const current = () => !signal.aborted && ready() && rows().some(item => item.id === id && item.revision === row.revision);
    if (!current()) throw fail(`The ${label} data source changed. Reopen it.`);
    if (typeof password !== 'string') throw Object.assign(fail(`Enter the password of ${row.profile.name} to connect.`), { passwordNeeded: true });
    let opened;
    try { opened = await work(password); }
    catch (error) {
      if (loginRefused(error) && await store.stored(id) === seal(row.profile, password)) store.refuse(id);
      throw error;
    }
    if (before && before !== id) store.expireSession(before);
    if (!closed) last = id;
    const login = adapter.loginId?.(id);
    const same = () => current() && adapter.loginId?.(id) === login;
    try { await store.rememberForConnection(id, seal(row.profile, password), markOf(row.profile), same); }
    catch (error) { if (same()) await (adapter.closeSaved ?? adapter.close)?.(id); throw error; }
    return opened;
  }
  const closing = close => (...args) => {
    waiting.stop(args[0] ?? openId());
    if (closed) return close(...args);
    const opened = openId(), result = close(...args);
    for (const id of [opened, last]) if (id) store.expireSession(id);
    last = undefined;
    return result;
  };
  return {
    ...adapter,
    stopConnecting(id) { waiting.stop(id); adapter.stopConnecting?.(id); },
    /** The window offers the choices of the Save box only where something keeps them. */
    storesPasswords: store.available,
    /** Whether what was typed as the password of one of these two may also go to the other. */
    sameTarget: (left, right) => targetOf(left) === targetOf(right),
    list: () => rows().map(row => { const isFor = store.target(row.id) === markOf(row.profile);
      return { ...row, hasSavedPassword: isFor && store.has(row.id), hasAvailablePassword: isFor && store.availablePassword(row.id), passwordPolicy: store.policy(row.id) }; }),
    async test({ password, ...request }) {
      const kept = typeof password !== 'string' && ready() && !needsNone(request.profile) && sameTarget(request.profile);
      const result = await adapter.test({ ...request, password: kept ? unseal(kept.profile, await store.stored(kept.id)) : password });
      if (kept) store.accept(kept.id);
      return result;
    },
    async save({ password, passwordPolicy, rememberPassword = false, verify: _verify, ...request }) {
      if (!ready() || !request.profile?.id) return adapter.save(request);
      const profile = adapter.normalize?.(request.profile) ?? request.profile;
      const policy = needsNone(request.profile) ? 'never' : passwordPolicy ?? (rememberPassword ? 'forever' : 'never');
      if (!passwordPolicies.includes(policy)) throw fail(`Choose a supported ${label} password storage period.`);
      const kept = typeof password === 'string' ? password : sameTarget(request.profile) ? unseal(request.profile, await store.stored(request.profile.id)) : undefined;
      await store.withPolicyChange(request.profile.id, policy, seal(profile, kept), () => adapter.save(request), markOf(profile));
      // Saving ended the connection. What was typed for this source is for the next one.
      if (last === request.profile.id) last = undefined;
      return this.list().find(row => row.id === request.profile.id);
    },
    async duplicate({ id, revision, profile }) {
      const row = ready() && rows().find(item => item.id === id && item.revision === revision);
      if (!row) throw fail(`The ${label} data source changed. Reopen the dialog.`);
      const password = targetOf(row.profile) === targetOf(profile) ? unseal(row.profile, await store.stored(id)) : undefined;
      return this.save({ profile, password, passwordPolicy: store.policy(id) });
    },
    remove: request => ready() ? store.remove(request?.id, () => adapter.remove(request)) : adapter.remove(request),
    openSaved: ({ password, ...request }) => connect(request.id, password, value => adapter.openSaved({ ...request, password: value })),
    ...(adapter.open && { open: ({ password, ...request }) => connect(request.id, password, value => adapter.open({ ...request, password: value })) }),
    ...(adapter.closeSaved && { closeSaved: closing(adapter.closeSaved) }),
    ...(adapter.close && { close: closing(adapter.close) }),
    dispose() { disposed = true; waiting.stop(); closed?.dispose(); store.close(); return adapter.dispose?.(); }
  };
}

module.exports = { withSourcePasswords };
