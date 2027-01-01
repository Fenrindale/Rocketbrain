'use strict';

const fs = require('node:fs/promises');
const net = require('node:net');
const { generateKeyPairSync, createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { Server, utils } = require('ssh2');

/** A key pair of OpenSSH, made for one test run: { private, public }. ssh2 1.17 makes one of about 235 ed25519 keys a byte too short, which nobody can read. */
function sshKey(type = 'ed25519', options = {}) {
  for (;;) {
    const pair = utils.generateKeyPairSync(type, options);
    if (![utils.parseKey(pair.private, options.passphrase), utils.parseKey(pair.public)].some(key => key instanceof Error)) return pair;
  }
}
/** An RSA key in the older PEM format, as many are still kept. */
const pemKey = () => { const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); return { private: privateKey.export({ type: 'pkcs1', format: 'pem' }) }; };
const fingerprint = key => 'SHA256:' + createHash('sha256').update(utils.parseKey(key).getPublicSSH()).digest('base64').replace(/=+$/u, '');
const same = (one, other) => { const [a, b] = [one, other].map(value => createHash('sha256').update(value).digest()); return timingSafeEqual(a, b); };

/**
 * An SSH server of this process on 127.0.0.1. `users`: { name: { password, key } }. `names` is what it knows of its network: { 'db.example.test': port },
 * so a name that no other computer knows leads to a server of the test.
 */
async function startSshServer({ users, names = {}, hostKeys = [sshKey().private], port = 0 }) {
  const clients = new Set(), sockets = new Set(), forwards = [], signedIn = [], failures = [];
  const server = new Server({ hostKeys }, client => {
    clients.add(client);
    client.on('error', () => {});
    client.once('close', () => clients.delete(client));
    client.on('authentication', context => {
      const user = Object.hasOwn(users, context.username) ? users[context.username] : undefined;
      if (user?.password !== undefined && context.method === 'password' && same(context.password, user.password)) { signedIn.push(context.username); return context.accept(); }
      if (user?.key && context.method === 'publickey') {
        const key = utils.parseKey(user.key);
        if (context.key.data.equals(key.getPublicSSH())) {
          if (!context.signature) return context.accept();
          if (key.verify(context.blob, context.signature, context.hashAlgo) === true) { signedIn.push(context.username); return context.accept(); }
        }
      }
      if (context.method !== 'none') failures.push([context.username, context.method]);
      return context.reject(['password', 'publickey']);
    });
    client.on('ready', () => client.on('tcpip', (accept, reject, { destIP, destPort }) => {
      const target = Object.hasOwn(names, destIP) ? names[destIP] : undefined;
      forwards.push(`${destIP}:${destPort}`);
      if (!target) return reject();
      const socket = net.connect({ host: '127.0.0.1', port: target === true ? destPort : target });
      let isOpen = false;
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      socket.on('error', () => { if (!isOpen) reject(); });
      socket.once('connect', () => {
        isOpen = true;
        const channel = accept();
        channel.on('error', () => socket.destroy());
        channel.once('close', () => socket.destroy());
        socket.pipe(channel).pipe(socket);
      });
    }));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const stop = () => { for (const socket of sockets) socket.destroy(); for (const client of clients) client.end(); };
  return {
    host: '127.0.0.1', port: server.address().port, fingerprint: fingerprint(hostKeys[0]), forwards, signedIn, failures, names,
    connections: () => clients.size, channels: () => sockets.size,
    /** Ends every connection as a server does that goes down, and goes on taking new ones. */
    interrupt: stop,
    async close() { stop(); await new Promise(resolve => server.close(resolve)); }
  };
}

/** A server that says its name and then everything it hears. */
async function startEcho(name = 'echo') {
  const sockets = new Set(), server = net.createServer(socket => { sockets.add(socket); socket.on('error', () => {}); socket.once('close', () => sockets.delete(socket)); socket.write(`${name}\n`); socket.pipe(socket); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { port: server.address().port, count: () => sockets.size, close: () => new Promise(resolve => { for (const socket of sockets) socket.destroy(); server.close(resolve); }) };
}
/** What a server at an address says first. */
const greeting = ({ host, port }) => new Promise((resolve, reject) => {
  const socket = net.connect({ host, port }), parts = [];
  socket.setTimeout(8000, () => { socket.destroy(); reject(Error('No answer.')); });
  socket.on('error', reject);
  socket.on('data', chunk => { parts.push(chunk); if (chunk.includes(10)) { resolve(Buffer.concat(parts).toString().trim()); socket.destroy(); } });
  socket.once('close', () => resolve(Buffer.concat(parts).toString().trim()));
});

/** A store as an extension has it: get and update. */
function memento(kept = {}) {
  const values = new Map(Object.entries(kept));
  return { get: (key, otherwise) => values.has(key) ? values.get(key) : otherwise, async update(key, value) { if (value === undefined) values.delete(key); else values.set(key, structuredClone(value)); }, dump: () => JSON.stringify([...values]) };
}
/** The secret storage of an extension. */
function secretStorage() {
  const values = new Map();
  return { get: async key => values.get(key), store: async (key, value) => { values.set(key, value); }, delete: async key => { values.delete(key); }, keys: () => [...values.keys()], dump: () => JSON.stringify([...values]) };
}
const secret = () => `rb ${randomBytes(15).toString('base64url')}`;
async function until(check, what, ms = 8000) {
  const deadline = Date.now() + ms;
  while (!await check()) { if (Date.now() > deadline) throw Error(`waiting for ${what}`); await new Promise(resolve => setTimeout(resolve, 20)); }
}
/** A file of a test, also below a folder with a name of any language. */
async function writeSecretFile(file, text) { await fs.writeFile(file, text, { mode: 0o600 }); return file; }

module.exports = { fingerprint, greeting, memento, pemKey, secret, secretStorage, sshKey, startEcho, startSshServer, until, writeSecretFile };
