'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { createHash, timingSafeEqual } = require('node:crypto');

const maxKeyBytes = 64 * 1024;
const maxChannels = 24;
const timeoutMs = 10000;
const userAuthModes = new Set(['password', 'encrypted-key']);
// Those of the SSH configurations (src/remote/ssh-configurations.js) have a key file as it is, with a passphrase or without one.
const tunnelAuthModes = new Set([...userAuthModes, 'key']);
const hostAlgorithms = ['ssh-ed25519', 'ecdsa-sha2-nistp256', 'ecdsa-sha2-nistp384', 'ecdsa-sha2-nistp521', 'rsa-sha2-512', 'rsa-sha2-256'];
// `reason` says to the SSH configurations what failed: a code of the network, or 'auth', 'host-key', 'timeout', 'passphrase' and 'key'.
const fail = (message, reason) => Object.assign(new Error(message), { code: 'ROCKETBRAIN_SSH' }, reason && { reason });
const cancelled = signal => signal?.aborted || signal?.isCancellationRequested;
const keyProblem = () => fail('Select one passphrase-protected OpenSSH private key with a supported cipher and bcrypt work factor.');

function hostFingerprint(value) {
  if (typeof value !== 'string' || !/^SHA256:[A-Za-z0-9+/]{43}$/u.test(value)) {
    throw fail('Enter the verified OpenSSH SHA-256 host-key fingerprint.');
  }
  const digest = Buffer.from(value.slice(7), 'base64');
  if (digest.length !== 32 || digest.toString('base64').slice(0, -1) !== value.slice(7)) {
    throw fail('Enter the verified OpenSSH SHA-256 host-key fingerprint.');
  }
  return value;
}

function credentialFor(mode, value) {
  if (!userAuthModes.has(mode)) {
    if (value !== undefined) throw fail('Select password or encrypted-key SSH authentication before supplying an SSH credential.');
    return undefined;
  }
  if (typeof value !== 'string' || !value || value.includes('\0') || Buffer.byteLength(value) > 4096) {
    throw fail(mode === 'password' ? 'Enter the SSH password for this attempt.' : 'Enter the SSH key passphrase for this attempt.');
  }
  return value;
}

/** The passphrase of a key file, which may have none. */
function passphraseFor(value) {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value) > 4096) throw fail('Enter the SSH key passphrase.', 'passphrase');
  return value;
}

/** Whether a key file is an OpenSSH one with a passphrase, whose work factor is looked at before it is opened. */
function isEncryptedOpenSsh(bytes) {
  const text = bytes.toString('ascii');
  if (!text.includes('BEGIN OPENSSH PRIVATE KEY')) return false;
  const binary = Buffer.from(text.replace(/-----[^-]+-----/gu, '').replace(/\s/gu, ''), 'base64');
  try { return binary.length > 23 && binary.toString('ascii', 19, 23) !== 'none'; }
  finally { binary.fill(0); }
}

function validateEncryptedKey(bytes) {
  const keyType = 'OPENSSH PRIVATE KEY';
  const lines = bytes.toString('ascii').trimEnd().split(/\r?\n/);
  if (lines.shift() !== '-----BEGIN ' + keyType + '-----' || lines.pop() !== '-----END ' + keyType + '-----') throw keyProblem();
  const armor = lines.join('');
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(armor)) throw keyProblem();
  const binary = Buffer.from(armor, 'base64');
  try {
    const header = Buffer.from('openssh-key-v1\0');
    if (!binary.subarray(0, header.length).equals(header)) throw keyProblem();
    let offset = header.length;
    function nextField() {
      if (offset + 4 > binary.length) throw keyProblem();
      const size = binary.readUInt32BE(offset);
      offset += 4;
      const end = offset + size;
      if (end > binary.length) throw keyProblem();
      const value = binary.subarray(offset, end);
      offset = end;
      return value;
    }
    const cipher = nextField().toString('ascii'), kdf = nextField().toString('ascii'), options = nextField();
    if (!['aes128-ctr', 'aes192-ctr', 'aes256-ctr', 'aes128-cbc', 'aes192-cbc', 'aes256-cbc'].includes(cipher) ||
        kdf !== 'bcrypt' || options.length < 8 || options.readUInt32BE(0) !== options.length - 8 ||
        options.length > 72 || offset + 4 > binary.length || binary.readUInt32BE(offset) !== 1) throw keyProblem();
    const rounds = options.readUInt32BE(options.length - 4);
    if (!rounds || rounds > 64) throw keyProblem();
  } finally { binary.fill(0); }
}

async function readKeyFile(file, passphrase, parseKey, isStrict) {
  const problem = isStrict ? keyProblem : () => fail('Choose a private key file of this computer that OpenSSH or PuTTY wrote.', 'key');
  let handle, bytes;
  try {
    if (typeof file !== 'string' || !path.isAbsolute(file) || /[\0\r\n]/u.test(file) ||
        process.platform === 'win32' && !/^[A-Za-z]:[\\/]/u.test(file)) throw problem();
    const target = await fs.realpath(file);
    if (!path.isAbsolute(target) || process.platform === 'win32' && !/^[A-Za-z]:[\\/]/u.test(target)) throw problem();
    if (!(await fs.stat(target)).isFile()) throw problem();
    handle = await fs.open(target, constants.O_RDONLY | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile() || !stat.size || stat.size > maxKeyBytes) throw problem();
    bytes = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(bytes);
    if (bytesRead !== stat.size) throw problem();
    const key = bytes.subarray(0, bytesRead);
    if (isStrict || isEncryptedOpenSsh(key)) validateEncryptedKey(key);
    const parsed = parseKey(key, passphrase?.length ? passphrase : undefined);
    const single = Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
    if (isStrict && !single?.isPrivateKey?.()) throw fail('The encrypted SSH key could not be unlocked with this passphrase.');
    if (!single?.isPrivateKey?.()) {
      if (!(single instanceof Error)) throw problem();
      if (/no passphrase given/iu.test(single.message)) throw fail('The private key file has a passphrase. Enter it.', 'passphrase');
      // A key without a passphrase that is broken and one with a wrong passphrase cannot be told apart for each format.
      if (passphrase?.length) throw fail('The private key file could not be opened with this passphrase.', 'passphrase');
      throw problem();
    }
    return single;
  } catch (error) {
    if (error?.code === 'ROCKETBRAIN_SSH') throw error;
    throw problem();
  } finally {
    bytes?.fill(0);
    await handle?.close();
  }
}

function waitForReady(client, options, signal, verify) {
  return new Promise((resolve, reject) => {
    let cancellation;
    function done(error) {
      clearTimeout(deadline);
      signal?.removeEventListener?.('abort', onAbort);
      cancellation?.dispose();
      client.removeListener('ready', onReady);
      client.removeListener('error', onError);
      client.removeListener('close', onError);
      client.removeListener('change password', onPasswordChange);
      error ? reject(error) : resolve();
    }
    const onAbort = () => done(fail('SSH connection cancelled.', 'cancelled'));
    const onReady = () => done(verify() ? null : fail('SSH host-key verification failed. Review the pinned host key.', 'host-key'));
    const onError = error => done(error?.level === 'client-authentication'
      ? fail('The SSH server rejected the selected authentication method or credential.', 'auth')
      : verify() === false ? fail('SSH host-key verification failed. Review the pinned host key.', 'host-key')
        : fail('The owned SSH connection could not be established.', error?.code || (/host key format/iu.test(error?.message) ? 'host-key' : 'closed')));
    const onPasswordChange = () => done(fail('The SSH server requires a password change. Change it separately before connecting.'));
    const deadline = setTimeout(() => done(fail('SSH authentication timed out.', 'timeout')), timeoutMs);
    client.once('ready', onReady);
    client.once('error', onError);
    client.once('close', onError);
    client.once('change password', onPasswordChange);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    cancellation = signal?.onCancellationRequested?.(onAbort);
    if (cancelled(signal)) { onAbort(); return; }
    try { client.connect(options); }
    catch { onError(); }
  });
}

const fingerprintOf = key => 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/u, '');
/** The type a host key says of itself, in front of its numbers. */
const typeOfHostKey = key => key.length > 4 && key.readUInt32BE(0) <= 64 ? key.toString('ascii', 4, 4 + key.readUInt32BE(0)) : '';
/** A server has a key of each type. The one that was accepted is asked for again, as another one says nothing about it. */
const algorithmsFor = type => type === 'ssh-rsa' ? ['rsa-sha2-512', 'rsa-sha2-256'] : hostAlgorithms.includes(type) ? [type] : hostAlgorithms;

/** The host key of an SSH server: { type, key, fingerprint }. The connection ends before anybody signs in. */
async function readHostKey({ host, port }, { cancellation } = {}) {
  if (cancelled(cancellation)) throw fail('SSH connection cancelled.', 'cancelled');
  const { Client } = require('ssh2'), client = new Client(), transport = new net.Socket();
  let found;
  transport.on('error', () => {}); client.on('error', () => {});
  try {
    transport.connect({ host, port });
    await waitForReady(client, { host, port, sock: transport, username: 'host-key', readyTimeout: timeoutMs, algorithms: { serverHostKey: hostAlgorithms },
      authHandler: (_methods, _partial, done) => done(false),
      hostVerifier(key) { found = { type: typeOfHostKey(key), key: key.toString('base64'), fingerprint: fingerprintOf(key) }; return false; } }, cancellation, () => found ? false : undefined);
  } catch (error) {
    if (!found) throw ['cancelled', 'timeout'].includes(error.reason) ? error : fail('The SSH server could not be reached.', error.reason);
  } finally { client.destroy(); transport.destroy(); }
  return found;
}

async function openPinnedSsh(ssh, { credential, cancellation, onExit } = {}) {
  const expected = Buffer.from(hostFingerprint(ssh.hostFingerprint).slice(7), 'base64');
  credential = ssh.authentication === 'key' ? passphraseFor(credential) : credentialFor(ssh.authentication, credential);
  if (cancelled(cancellation)) throw fail('SSH connection cancelled.');
  const { Client, utils } = require('ssh2');
  let authentication = Buffer.from(credential, 'utf8');
  credential = undefined;
  let privateKey;
  if (ssh.authentication !== 'password') {
    try { privateKey = await readKeyFile(ssh.privateKeyPath, authentication, utils.parseKey, ssh.authentication === 'encrypted-key'); }
    finally { authentication.fill(0); }
  }
  let acceptedPin, attempted = false, established = false, closed;
  const client = new Client(), transport = new net.Socket();
  const transportClosed = new Promise(resolve => transport.once('close', resolve));
  function dispose() {
    if (!closed) {
      closed = transportClosed;
      transport.destroy();
    }
    return closed;
  }
  function lost() {
    if (closed) return;
    void dispose();
    if (established) onExit?.();
  }
  transport.on('error', () => {});
  client.on('error', () => { if (established) lost(); });
  client.on('close', () => { if (established) lost(); });

  try {
    transport.connect({ host: ssh.host, port: ssh.port });
    await waitForReady(client, {
      host: ssh.host, port: ssh.port, sock: transport, username: ssh.user, readyTimeout: timeoutMs,
      keepaliveInterval: 15000, keepaliveCountMax: 2, algorithms: { serverHostKey: algorithmsFor(ssh.hostKeyType) },
      hostVerifier(key) {
        acceptedPin = timingSafeEqual(createHash('sha256').update(key).digest(), expected);
        return acceptedPin;
      },
      authHandler(_methods, _partial, done) {
        if (acceptedPin !== true || attempted) { done(false); return; }
        attempted = true;
        if (privateKey) {
          const key = privateKey;
          privateKey = undefined;
          done({ type: 'publickey', username: ssh.user, key });
        } else {
          // ssh2 consumes the Buffer synchronously and retains the same zeroed copy.
          try { done({ type: 'password', username: ssh.user, password: authentication }); }
          finally { authentication.fill(0); }
        }
      }
    }, cancellation, () => acceptedPin);
    if (!attempted || cancelled(cancellation) || transport.destroyed) throw fail('The selected SSH authentication did not complete.');
    established = true;
    return { client, open: () => !closed && !transport.destroyed, dispose };
  } catch (error) {
    await dispose();
    if (error?.code === 'ROCKETBRAIN_SSH') throw error;
    throw fail('The owned SSH connection could not be established.');
  } finally { authentication.fill(0); privateKey = undefined; }
}

/** `onRefused()` is called when the SSH server could not reach the destination. The program on this side only sees that its connection ends. */
async function openPinnedTunnel(ssh, destination, { credential, cancellation, onExit, onRefused, localPort = 0 } = {}) {
  const sockets = new Set();
  let established = false, closed;
  const connection = await openPinnedSsh(ssh, { credential, cancellation, onExit: lost });
  const server = net.createServer({ pauseOnConnect: true }, local => {
    local.on('error', () => {});
    if (closed || sockets.size >= maxChannels) { local.destroy(); return; }
    sockets.add(local);
    let channel;
    const timer = setTimeout(() => local.destroy(), timeoutMs);
    local.once('close', () => { clearTimeout(timer); sockets.delete(local); channel?.destroy(); });
    try {
      connection.client.forwardOut('127.0.0.1', local.remotePort, destination.host, destination.port, (error, stream) => {
        clearTimeout(timer);
        if (error && !closed && !local.destroyed) onRefused?.();
        if (error || closed || local.destroyed) { stream?.destroy(); local.destroy(); return; }
        channel = stream;
        channel.on('error', () => local.destroy());
        channel.once('close', () => local.destroy());
        local.pipe(channel).pipe(local);
      });
    } catch { local.destroy(); }
  });
  server.maxConnections = maxChannels;
  function dispose() {
    if (!closed) {
      const listenerClosed = new Promise(resolve => {
        if (server.listening) server.close(resolve);
        else resolve();
      });
      closed = Promise.all([connection.dispose(), listenerClosed]).then(() => undefined);
      for (const socket of sockets) socket.destroy();
    }
    return closed;
  }
  function lost() {
    if (!established || closed) return;
    void dispose();
    onExit?.();
  }
  server.on('error', lost);
  try {
    await new Promise((resolve, reject) => {
      function onError() { reject(fail('The owned SSH loopback listener could not start.', localPort ? 'local-port' : 'closed')); }
      server.once('error', onError);
      server.listen({ host: '127.0.0.1', port: localPort, exclusive: true }, () => { server.removeListener('error', onError); resolve(); });
    });
    if (cancelled(cancellation) || !connection.open()) throw fail('The owned SSH connection closed before forwarding was ready.');
    established = true;
    return { endpoint: { host: '127.0.0.1', port: server.address().port }, dispose };
  } catch (error) {
    await dispose();
    if (error?.code === 'ROCKETBRAIN_SSH') throw error;
    throw fail('The owned SSH connection could not be established.');
  }
}

module.exports = { openPinnedSsh, openPinnedTunnel, readHostKey, userAuthModes, tunnelAuthModes, hostFingerprint, credentialFor };
