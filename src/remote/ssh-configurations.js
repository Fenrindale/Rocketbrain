'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { dnsName } = require('../db/connection-security');
const { openTunnel } = require('../db/connection-tunnel');
const { openPinnedSsh, readHostKey } = require('../db/connection-ssh-credentials');

/**
 * The SSH configurations of Tools > SSH Configurations (docs/desktop-05780-ssh-tunnels.md). Data sources take their tunnels from here. The profiles of the
 * remote workspaces stay in their setting and are part of the same list: { id: 'workspace:<their id>', isWorkspace: true }.
 *
 * A configuration is { id, name, host, port, user, authentication, privateKeyPath, projectOnly, savePassword }. `authentication` is 'password', 'key' or
 * 'agent', which leaves the signing in to the ssh program of this computer and its agent. Its password or passphrase is in the secret storage only.
 */
const KEY = 'rocketbrain.ssh.configurations.v1', HOST_KEYS = 'rocketbrain.ssh.hostKeys.v1';
const MOST = 64, MOST_HOST_KEYS = 200, WORKSPACE = 'workspace:';
const AUTHENTICATIONS = Object.freeze(['password', 'key', 'agent']);
const fail = (message, reason) => Object.assign(Error(message), { code: 'ROCKETBRAIN_SSH' }, reason && { reason });
const plain = (value, most) => typeof value === 'string' && value.length <= most && !/[\x00-\x1f\x7f]/u.test(value);
const isLocalFile = value => plain(value, 4096) && path.isAbsolute(value) && !/^[\\/]{2}/u.test(value);
const addressOf = ({ host, port }) => `${net.isIPv6(host) ? `[${host}]` : host}:${port}`;
const labelOf = row => row.name || `${row.user}@${addressOf(row)}`;

/** A configuration as it is kept. Throws a sentence for what is missing or wrong. */
function normalConfiguration(value) {
  const { id, name = '', host, user, authentication = 'password', privateKeyPath = '', projectOnly = false, savePassword = true } = value ?? {}, port = Number(value?.port ?? 22);
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/iu.test(id)) throw fail('The SSH configuration is not valid. Add it again.');
  if (!plain(name, 120)) throw fail('Enter a name of at most 120 characters for the SSH configuration.');
  const address = typeof host === 'string' ? host.trim().replace(/^\[|\]$/gu, '') : '';
  if (!address) throw fail('Enter the host of the SSH server.');
  if (!net.isIP(address) && !dnsName(address)) throw fail(`${address.slice(0, 80)} is no host name and no IP address.`);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('Enter a port from 1 to 65535 for the SSH server.');
  if (!plain(user, 128) || !user.trim()) throw fail('Enter the user name for the SSH server.');
  if (!AUTHENTICATIONS.includes(authentication)) throw fail('Choose an authentication type for the SSH configuration.');
  if (authentication === 'key' && !privateKeyPath) throw fail('Choose the private key file of the SSH configuration.');
  if (authentication === 'key' && !isLocalFile(privateKeyPath)) throw fail('Enter the whole path of the private key file on this computer.');
  return { id, name: name.trim(), host: address.toLowerCase(), port, user: user.trim(), authentication, ...(authentication === 'key' && { privateKeyPath }),
    projectOnly: projectOnly === true, savePassword: savePassword !== false };
}

/** To whom a password or passphrase goes. One that was typed for this is never sent to another server, also when the record was changed elsewhere. */
const markOf = row => createHash('sha256').update(JSON.stringify([row.host, row.port, row.user, row.authentication, row.privateKeyPath || null])).digest('hex');

/** The profile of a remote workspace as a row of the list, or undefined where the setting has none that could be used. */
function workspaceRow(profile) {
  if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' || typeof profile.host !== 'string' || !profile.host || typeof profile.user !== 'string') return undefined;
  return { id: WORKSPACE + profile.id, name: '', host: profile.host, port: profile.port ?? 22, user: profile.user, authentication: profile.privateKeyPath ? 'key' : 'agent',
    ...(profile.privateKeyPath && { privateKeyPath: profile.privateKeyPath }), knownHostsPath: profile.knownHostsPath || '', projectOnly: false, savePassword: false,
    isWorkspace: true, workspace: profile.id, root: profile.root || '' };
}

const REASONS = {
  ECONNREFUSED: 'refused the connection. Check the port and that the SSH server is running.', ENOTFOUND: 'was not found. Check the host name.', EAI_AGAIN: 'was not found. Check the host name and the network.',
  ETIMEDOUT: 'did not answer in time.', timeout: 'did not answer in time.', EHOSTUNREACH: 'cannot be reached from this network.', ENETUNREACH: 'cannot be reached from this network.',
  auth: 'did not accept the user name or the authentication.', closed: 'ended the connection before anybody was signed in.', ECONNRESET: 'ended the connection before anybody was signed in.'
};
/** An error of the SSH layer as a sentence with the name of the server. */
function told(error, row) {
  if (error?.code !== 'ROCKETBRAIN_SSH' || !REASONS[error.reason]) return error;
  const own = row.authentication === 'password' ? 'Check the user name and the password.' : row.authentication === 'key' ? 'Check the user name and that the server knows this key.' :
    'Check the user name and that the agent of this computer holds a key the server knows.';
  return fail(`The SSH server ${addressOf(row)} ${REASONS[error.reason]}${error.reason === 'auth' ? ` ${own}` : ''}`, error.reason);
}

/**
 * `state` keeps what is visible for this project only, `global` everything else, `secrets` is the secret storage of the editor.
 * profiles: { read(), write(list) } for the setting of the remote workspaces.
 * askHostKey({ host, port, type, fingerprint }) => whether the user trusts a server that was not seen before.
 * askSecret({ row, kind }) => the password or passphrase of a configuration that does not keep it, or undefined where the user gave up.
 */
function createSshConfigurations({ state, global = state, secrets, profiles = { read: () => [] }, isTrusted = () => true, askHostKey = async () => false, askSecret = async () => undefined,
  open = openTunnel, signIn = openPinnedSsh, hostKeyOf = readHostKey }) {
  const events = new EventEmitter(); events.setMaxListeners(0);
  // What was typed for a configuration that does not keep it, for as long as this window is open.
  const typed = new Map(), questions = new Map();
  const secretKey = id => `rocketbrain.ssh.secret.${id}`;
  let writing = Promise.resolve();
  const inTurn = work => { const job = writing.then(work, work); writing = job.catch(() => {}); return job; };
  const trusted = () => { if (!isTrusted()) throw fail('Trust this workspace before using SSH configurations.'); };
  const recordsOf = store => { const kept = store?.get(KEY); return Array.isArray(kept) ? kept.slice(0, MOST).flatMap(item => { try { return [{ ...normalConfiguration(item), hasSecret: item.hasSecret === true }]; } catch { return []; } }) : []; };
  const own = () => { const seen = new Set(); return [...recordsOf(state).map(row => ({ ...row, projectOnly: true })), ...global === state ? [] : recordsOf(global).map(row => ({ ...row, projectOnly: false }))].filter(row => !seen.has(row.id) && seen.add(row.id)); };
  const workspaces = () => { const kept = profiles.read(); return (Array.isArray(kept) ? kept : []).slice(0, MOST).flatMap(profile => workspaceRow(profile) ?? []); };
  const list = () => [...own(), ...workspaces()];
  const get = id => list().find(row => row.id === id);

  async function secretOf(row) {
    if (typed.has(row.id)) { const [mark, secret] = typed.get(row.id); return mark === markOf(row) ? secret : undefined; }
    if (row.isWorkspace || !row.hasSecret) return undefined;
    let mark, secret;
    try { [mark, secret] = JSON.parse(await secrets.get(secretKey(row.id))); } catch { /* Nothing is kept, or something that is not ours. */ }
    return mark === markOf(row) && typeof secret === 'string' ? secret : undefined;
  }
  async function persist(rows) {
    const kept = projectOnly => rows.filter(row => row.projectOnly === projectOnly).map(({ projectOnly: _own, ...row }) => row);
    if (global === state) return state.update(KEY, rows);
    await state.update(KEY, kept(true).length ? kept(true) : undefined);
    await global.update(KEY, kept(false).length ? kept(false) : undefined);
  }
  /** What the page changed of the profile of a remote workspace. The rest of it, such as its folder, stays as it is. */
  function changedProfile(profile, row) {
    const next = { ...profile, host: row.host, port: row.port, user: row.user, knownHostsPath: row.knownHostsPath };
    if (row.port === 22 && profile.port === undefined) delete next.port;
    if (row.authentication === 'key') next.privateKeyPath = row.privateKeyPath; else delete next.privateKeyPath;
    return next;
  }
  const sameWorkspace = (one, other) => ['host', 'port', 'user', 'authentication', 'privateKeyPath', 'knownHostsPath'].every(key => (one[key] ?? '') === (other[key] ?? ''));
  function normalWorkspace(row) {
    if (row.authentication === 'password') throw fail('A remote workspace signs in with a key file or with the agent of this computer.');
    const checked = normalConfiguration({ ...row, id: randomUUID(), name: '' });
    if (!isLocalFile(row.knownHostsPath)) throw fail('Enter the whole path of the known_hosts file of the remote workspace.');
    return { ...row, host: checked.host, port: checked.port, user: checked.user, authentication: checked.authentication, privateKeyPath: checked.privateKeyPath };
  }

  /**
   * Keeps what the page has: `rows` is the whole list in its order, `typedSecrets` the passwords and passphrases that were typed, by id. Everything is
   * checked before the first change. A configuration that is not in the list any more is removed with its secret. `known` are the ids the page began with:
   * what came in another window since then is not in its list and stays.
   */
  const apply = ({ rows, secrets: typedSecrets = {}, known }) => inTurn(async () => {
    trusted();
    if (!Array.isArray(rows) || rows.length > MOST) throw fail(`At most ${MOST} SSH configurations can be kept.`);
    const before = own(), beforeWorkspaces = workspaces(), next = [], changedWorkspaces = new Map(), seen = new Set();
    for (const row of rows) {
      if (seen.has(row?.id)) throw fail('The SSH configurations are not valid. Open the page again.');
      seen.add(row?.id);
      try {
        // A profile that nobody changed here stays as it is, also where this page would not take it.
        if (row?.isWorkspace) { const old = beforeWorkspaces.find(item => item.id === row.id); if (old && !sameWorkspace(old, row)) changedWorkspaces.set(row.workspace, normalWorkspace(row)); }
        else next.push(normalConfiguration(row));
      } catch (error) { throw Object.assign(error, { configurationId: row?.id }); }
    }
    if (Array.isArray(known)) for (const { hasSecret: _kept, ...row } of before) if (!seen.has(row.id) && !known.includes(row.id)) { seen.add(row.id); next.push(row); }
    for (const row of next) {
      const old = before.find(item => item.id === row.id), given = Object.hasOwn(typedSecrets, row.id) ? String(typedSecrets[row.id] ?? '') : undefined;
      if (given !== undefined && (Buffer.byteLength(given) > 4096 || given.includes('\0'))) throw fail('Enter a password or passphrase under 4 KiB.');
      const kept = given ?? (old && markOf(old) === markOf(row) ? await secretOf(old) : undefined), isKept = Boolean(kept) && row.savePassword && row.authentication !== 'agent';
      typed.delete(row.id);
      if (kept && !isKept && row.authentication !== 'agent') typed.set(row.id, [markOf(row), kept]);
      if (isKept) { if (given !== undefined || !old?.hasSecret) await secrets.store(secretKey(row.id), JSON.stringify([markOf(row), kept])); }
      else if (old?.hasSecret) await secrets.delete(secretKey(row.id));
      if (isKept) row.hasSecret = true;
    }
    if (JSON.stringify(before.map(({ hasSecret, ...row }) => [row, hasSecret === true])) !== JSON.stringify(next.map(({ hasSecret, ...row }) => [row, hasSecret === true]))) await persist(next);
    for (const old of before) if (!seen.has(old.id)) { typed.delete(old.id); if (old.hasSecret) await secrets.delete(secretKey(old.id)); }
    const profilesBefore = profiles.read(), list_ = Array.isArray(profilesBefore) ? profilesBefore : [];
    const profilesAfter = list_.flatMap(profile => { const row = workspaceRow(profile); return !row ? [profile] : changedWorkspaces.has(profile.id) ? [changedProfile(profile, changedWorkspaces.get(profile.id))] : seen.has(row.id) || Array.isArray(known) && !known.includes(row.id) ? [profile] : []; });
    if (JSON.stringify(profilesAfter) !== JSON.stringify(list_)) await profiles.write(profilesAfter);
    events.emit('change');
    return list();
  });

  // --- the keys of the servers ---

  const hostKeys = () => { const kept = global.get(HOST_KEYS); return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {}; };
  function hostKey(target) {
    const kept = hostKeys()[addressOf(target)];
    return typeof kept?.type === 'string' && typeof kept.key === 'string' && /^SHA256:[A-Za-z0-9+/]{43}$/u.test(kept.fingerprint ?? '') ? kept : undefined;
  }
  /** Asks once for a server that was not seen before, also when several data sources come to it together. */
  function acceptedHostKey(target, signal) {
    const known = hostKey(target), address = addressOf(target);
    if (known) return Promise.resolve(known);
    if (!questions.has(address)) questions.set(address, (async () => {
      const found = await hostKeyOf(target, { cancellation: signal });
      if (await askHostKey({ host: target.host, port: target.port, type: found.type, fingerprint: found.fingerprint }) !== true) throw fail(`The key of the SSH server ${address} was not accepted. Nobody signed in there.`, 'host-key');
      await inTurn(async () => {
        const { [address]: _before, ...others } = hostKeys();
        await global.update(HOST_KEYS, Object.fromEntries([...Object.entries(others), [address, found]].slice(-MOST_HOST_KEYS)));
      });
      return found;
    })().finally(() => questions.delete(address)));
    return questions.get(address);
  }
  /** Why a server does not show the key that was accepted. Another key of the same type is a changed one; without that type the server says nothing of it. */
  async function changedKey(target, known, signal) {
    const now = await hostKeyOf(target, { cancellation: signal }).catch(() => undefined), address = addressOf(target);
    return fail(`The key of the SSH server ${address} is another one than the one that was accepted. Nobody signed in. ` +
      `Somebody may be answering in the place of the server, or its key was replaced. Accepted: ${known.fingerprint}.${now ? ` Shown now: ${now.fingerprint}.` : ''} ` +
      'If the change is known to you, choose Forget Host Key in SSH Configurations and connect again.', 'host-key-changed');
  }
  const forgetHostKey = target => inTurn(async () => {
    const { [addressOf(target)]: before, ...others } = hostKeys();
    if (before) { await global.update(HOST_KEYS, others); events.emit('change'); }
    return Boolean(before);
  });

  // --- connections ---

  async function secretFor(row, given) {
    if (row.authentication === 'agent') return undefined;
    const kept = given ?? await secretOf(row);
    if (kept !== undefined || row.authentication === 'key' && row.savePassword) return kept;
    const answer = await askSecret({ row, kind: row.authentication === 'password' ? 'password' : 'passphrase' });
    if (answer === undefined) throw fail('The SSH connection was not opened.', 'cancelled');
    typed.set(row.id, [markOf(row), answer]);
    return answer;
  }
  /** The ssh program reads the accepted key from a file of its own, which is gone when it has connected. */
  async function withKnownHosts(target, known, work) {
    const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-ssh-hosts-')), file = path.join(folder, 'known_hosts');
    try {
      await fs.writeFile(file, `${target.port === 22 ? target.host : `[${target.host}]:${target.port}`} ${known.type} ${known.key}\n`, { mode: 0o600 });
      return await work(file);
    } finally { await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
  }
  async function connected(row, given, signal, work) {
    trusted();
    const target = { host: row.host, port: row.port, user: row.user };
    try {
      // The profile of a remote workspace says itself where its known hosts are, and signs in with the ssh program as it does there.
      if (row.isWorkspace) return await work({ ...target, knownHostsPath: row.knownHostsPath, ...(row.privateKeyPath && { privateKeyPath: row.privateKeyPath }) }, undefined);
      const known = await acceptedHostKey(target, signal);
      signal?.throwIfAborted?.();
      const secret = await secretFor(row, given);
      const run = ssh => work(ssh, secret).catch(async error => { throw error?.reason === 'host-key' ? await changedKey(target, known, signal) : error; });
      if (row.authentication === 'agent') return await withKnownHosts(target, known, file => run({ ...target, knownHostsPath: file }));
      return await run({ ...target, authentication: row.authentication, ...(row.privateKeyPath && { privateKeyPath: row.privateKeyPath }), hostFingerprint: known.fingerprint, hostKeyType: known.type });
    } catch (error) {
      // What was typed and refused is asked for again the next time.
      if (error?.reason === 'auth' || error?.reason === 'passphrase') typed.delete(row.id);
      throw told(error, row);
    }
  }
  return {
    list, get, apply, forgetHostKey, labelOf,
    /** What a tunnel through a configuration depends on. With another host, user or key it is another tunnel. */
    markOf: id => { const row = get(id); return row && markOf(row); },
    /** The list for the page, with the fingerprint that was accepted for each server. */
    rows: () => list().map(row => ({ ...row, label: labelOf(row), hostKey: hostKey(row)?.fingerprint ?? '' })),
    /** Opens a tunnel to `destination` through a configuration: { endpoint, dispose }. `onExit()` is called when it breaks. */
    async tunnel(id, destination, { localPort = 0, signal, onExit, onRefused } = {}) {
      const row = get(id);
      if (!row) throw fail('The SSH configuration of this data source is missing. Choose one on its SSH/SSL page.', 'missing');
      return connected(row, undefined, signal, (ssh, credential) => open(ssh, destination, { credential, cancellation: signal, onExit, onRefused, localPort }))
        .catch(error => { throw error?.reason === 'local-port' ? fail(`Another program uses the local port ${localPort} of the SSH tunnel. Choose another one or leave it dynamic.`, 'local-port') : error; });
    },
    /** Signs in once and leaves again. `secret` is what the page has of the password or passphrase; without it the kept one is used. */
    async test(draft, { secret, signal } = {}) {
      const row = draft?.isWorkspace ? normalWorkspace(draft) : { ...normalConfiguration(draft), hasSecret: get(draft.id)?.hasSecret === true };
      return connected(row, secret, signal, async (ssh, credential) => {
        // The ssh program only says that it signed in by opening the port of a tunnel. Nothing is sent through this one.
        const session = ssh.authentication ? await signIn(ssh, { credential, cancellation: signal }) : await open(ssh, { host: '127.0.0.1', port: row.port }, { cancellation: signal });
        await session.dispose();
        return { ok: true, message: `Signed in to ${addressOf(row)} as ${row.user}.` };
      });
    },
    onDidChange(listener) { events.on('change', listener); return { dispose: () => events.off('change', listener) }; }
  };
}

module.exports = { AUTHENTICATIONS, HOST_KEYS, KEY, WORKSPACE, addressOf, createSshConfigurations, labelOf, normalConfiguration };
