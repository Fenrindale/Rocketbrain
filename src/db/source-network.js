'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const { EventEmitter } = require('node:events');
const net = require('node:net');
const { thisComputer } = require('./server-host');
const { ENGINES, serverOf, stageJava, tlsProblem, tlsUrl, withServer } = require('./source-tls');

/**
 * What the page SSH/SSL of Data Sources and Drivers says of a data source (docs/desktop-05780-ssh-tunnels.md). It is kept beside the source and not in
 * it, as its options are (source-options.js), so it is the same for every engine. The password of the client key is in the secret storage only.
 *
 * { tunnel: { on, configuration, localPort }, tls: { mode, ca, cert, key, keyMark, serverName }, accepted: { address, level } }
 * `serverName` is the name on the certificate of a MySQL server that is not reached by it.
 */
const KEY = 'rocketbrain.database.sourceNetwork.v1';
const DEFAULTS = Object.freeze({ tunnel: Object.freeze({ on: false, configuration: '', localPort: 0 }), tls: Object.freeze({ mode: '', ca: '', cert: '', key: '' }) });
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_SOURCE_NETWORK' });
const isText = value => typeof value === 'string' && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value);
const secretKey = id => `rocketbrain.database.clientKey.${id}`;

/** The settings of a record as far as they are valid. */
function readNetwork(record) {
  const { tunnel = {}, tls = {}, accepted } = record && typeof record === 'object' ? record : {}, port = tunnel?.localPort;
  return {
    tunnel: { on: tunnel?.on === true, configuration: isText(tunnel?.configuration) ? tunnel.configuration : '', localPort: Number.isInteger(port) && port > 0 && port <= 65535 ? port : 0 },
    tls: { ...DEFAULTS.tls, ...Object.fromEntries(['mode', 'ca', 'cert', 'key'].flatMap(name => isText(tls?.[name]) ? [[name, tls[name]]] : [])), ...Object.fromEntries(['keyMark', 'serverName'].flatMap(name => isText(tls?.[name]) && tls[name] ? [[name, tls[name]]] : [])) },
    ...(isText(accepted?.address) && isText(accepted?.level) && { accepted: { address: accepted.address, level: accepted.level } })
  };
}
/** The settings as the window has them. Throws a sentence for what is missing or wrong. */
function checkedNetwork(value, engine) {
  const next = readNetwork(value), port = value?.tunnel?.localPort;
  if (port !== undefined && port !== 0 && port !== next.tunnel.localPort) throw fail('Enter a local port from 1 to 65535, or leave it dynamic.');
  if (next.tunnel.on && !next.tunnel.configuration) throw fail('Choose or create an SSH configuration for the tunnel.');
  const problem = tlsProblem(engine, next.tls);
  if (problem) throw fail(problem);
  return next;
}
const isPlain = ({ tunnel, tls, accepted }) => !tunnel.on && !tunnel.configuration && !tunnel.localPort && !tls.mode && !tls.ca && !tls.cert && !tls.key && !accepted;
const sameWay = (one, other) => JSON.stringify([one.tunnel.on && one.tunnel, one.tls]) === JSON.stringify([other.tunnel.on && other.tunnel, other.tls]);

/** `state` keeps the settings of the sources of this project, `global` those of the sources that every project has (locate). */
function createSourceNetwork({ state, global, secrets, tunnels, configurations }) {
  let isGlobal = () => false;
  const events = new EventEmitter(), questions = new Map(); events.setMaxListeners(0);
  // What the window tries before it is kept: the settings of one source for everything that is called from there, and for nobody else.
  const drafts = new AsyncLocalStorage();
  const recordsOf = store => { const kept = store?.get(KEY); return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {}; };
  const recordOf = id => typeof id === 'string' ? recordsOf(state)[id] ?? recordsOf(global)[id] : undefined;
  let writing = Promise.resolve();
  const inTurn = work => { const job = writing.then(work, work); writing = job.catch(() => {}); return job; };
  async function write(id, record) {
    const own = global && isGlobal(id) ? global : state;
    for (const store of new Set([own, state, global].filter(Boolean))) {
      const kept = recordsOf(store), { [id]: before, ...others } = kept;
      if (store === own && record) await store.update(KEY, { ...others, [id]: record });
      else if (before !== undefined) await store.update(KEY, others);
    }
  }
  const draftOf = id => { const draft = drafts.getStore(); return draft?.id === id ? draft : undefined; };
  const get = id => draftOf(id)?.settings ?? readNetwork(recordOf(id));
  async function keyPasswordOf(id, tls, draft) {
    if (draft && draft.keyPassword !== undefined) return draft.keyPassword;
    if (!tls.keyMark) return undefined;
    let mark, kept;
    try { [mark, kept] = JSON.parse(await secrets.get(secretKey(id))); } catch { /* The driver says that it could not read the key. */ }
    // One that was typed for another file, or in another window since, is not used.
    return mark === tls.keyMark && typeof kept === 'string' ? kept : undefined;
  }

  /**
   * How the driver of a source gets to its server, or undefined where that needs nothing of ours. `credential.via` has it, and jdbc.js and
   * live/jdbc-process.js ask it for each connection: only they know the folder of the process and the end of the connection.
   */
  function way(id, url) {
    const draft = draftOf(id), { tunnel, tls } = get(id), hasTls = Boolean(tls.mode || tls.cert || tls.key || tls.ca);
    if (!tunnel.on && !hasTls) return undefined;
    const server = serverOf(url);
    if (!server) {
      if (!tunnel.on) return undefined;
      throw fail('An SSH tunnel needs one host and one port in the URL of the data source.');
    }
    const isAddress = net.isIP(server.host) !== 0, passage = tunnel.on && { configuration: tunnel.configuration, localPort: tunnel.localPort, host: server.host, port: server.port };
    if (tunnel.on && isAddress && (tls.mode === 'verify-full' && server.engine !== 'sqlserver' || /[?&]sslmode=verify-full(?:&|$)/u.test(url))) {
      throw fail(`Through an SSH tunnel the driver cannot check a certificate against the address ${server.host}. Enter the name of the server as Host${ENGINES[server.engine]?.modes.includes('verify-ca') ? ', or choose the mode Verify CA' : ''}.`);
    }
    return {
      key: JSON.stringify([passage && [passage, configurations?.markOf(tunnel.configuration)], tls]),
      isTunnel: tunnel.on,
      /** Prepares the folder of a driver process and gives back the options of its Java. */
      stage: folder => stageJava(folder, { alias: tunnel.on && !isAddress ? server.host : undefined, ca: tls.ca }),
      /** { url, secrets, explain, release }: `url` is what the driver gets, `secrets` is what must not be repeated in a message. */
      async open(target, { signal, onLost } = {}) {
        const password = tls.key ? await keyPasswordOf(id, tls, draft) : undefined, place = serverOf(target);
        if (!place) throw fail('An SSH tunnel needs one host and one port in the URL of the data source.');
        const lease = passage && await tunnels.lease(passage, { signal, onLost });
        try {
          let next = lease ? withServer(place, isAddress ? lease.endpoint.host : place.host, lease.endpoint.port) : target;
          // Behind the tunnel "localhost" is the computer of the SSH server. The first connection to a database of H2 decides for all others whether they may write.
          if (lease && place.engine === 'h2') next = next.replace(/;ACCESS_MODE_DATA=r(?=;|$)/iu, '');
          if (lease && isAddress && place.engine === 'sqlserver' && !/;trustServerCertificate=true/iu.test(next)) next += `;hostNameInCertificate=${place.host}`;
          return { url: tlsUrl(next, tls, password), secrets: password ? [password] : [], explain: error => lease ? lease.explain(error) : error, release: () => lease ? lease.release() : Promise.resolve() };
        } catch (error) { await lease?.release(); throw error; }
      },
      /** Keeps the tunnel open for as long as a source is connected. */
      hold: options => passage ? tunnels.hold(passage, options) : Promise.resolve(() => Promise.resolve())
    };
  }
  return {
    get, way,
    /** Throws a sentence for what is missing or wrong in settings of the window. */
    check(settings, engine) { checkedNetwork(settings, engine); },
    /** Tells which sources every project has: `isOfAll(id)`. */
    locate(isOfAll) { isGlobal = isOfAll; },
    /**
     * The same for a source of MySQL or MariaDB, whose client is no Java: undefined, or { isTunnel, tls, keyPassword(), hold(), endpoint(), open() }. `open`
     * makes the socket of one connection. It opens the tunnel again when it broke, so the next connection works without a word.
     */
    mysql(id, { host, port }) {
      const draft = draftOf(id), { tunnel, tls } = get(id);
      if (!tunnel.on && !tls.mode) return undefined;
      const passage = tunnel.on && { configuration: tunnel.configuration, localPort: tunnel.localPort, host, port };
      let endpoint;
      return {
        isTunnel: tunnel.on, tls, keyPassword: async () => tls.key ? keyPasswordOf(id, tls, draft) : undefined, endpoint: () => endpoint,
        async hold(options) {
          const leave = await tunnels.hold(passage, options), lease = await tunnels.lease(passage, options);
          ({ endpoint } = lease); await lease.release();
          return leave;
        },
        open() {
          const socket = new net.Socket(), end = error => socket.destroy(error);
          tunnels.lease(passage, { onLost: end, onRefused: error => { if (!socket.bytesRead) end(error); } }).then(lease => {
            if (socket.destroyed) { void lease.release(); return; }
            ({ endpoint } = lease);
            socket.once('close', () => void lease.release());
            socket.connect(lease.endpoint);
          }, end);
          return socket;
        }
      };
    },
    /** The credential of a driver with the way of its source. */
    routed(id, credential) { const via = way(id, credential.url); return via ? { ...credential, via } : credential; },
    /** Whether everything that goes to the server of a source goes through a tunnel. */
    isTunnel: id => get(id).tunnel.on,
    hasKeyPassword: id => Boolean(readNetwork(recordOf(id)).tls.keyMark),
    /** The password that is kept for the client key of a source: a copy of the source gets it as well. */
    keyPassword: id => keyPasswordOf(id, readNetwork(recordOf(id)).tls),
    /**
     * Runs `work` with settings that are not kept yet. A `keyPassword` of undefined is the kept one, and '' none. `onAccepted` hears what the user allowed
     * meanwhile. It is kept at once for a source that is there already (`isSaved`), and otherwise with the settings.
     */
    trying(id, { settings, keyPassword, isSaved = false, onAccepted }, work) {
      const next = readNetwork(settings), kept = readNetwork(recordOf(id)).tls;
      delete next.tls.keyMark;
      if (kept.keyMark && kept.key === next.tls.key) next.tls.keyMark = kept.keyMark;
      return drafts.run({ id, settings: next, keyPassword, isSaved, onAccepted }, work);
    },
    /** Keeps the settings. `keyPassword` as in trying(). Tells whether the connections of the source would be other ones now. */
    set: (id, settings, { engine, keyPassword } = {}) => inTurn(async () => {
      const before = readNetwork(recordOf(id)), next = checkedNetwork(settings, engine);
      delete next.tls.keyMark;
      if (!next.accepted && before.accepted) next.accepted = before.accepted;
      const password = keyPassword ?? (before.tls.keyMark && next.tls.key === before.tls.key ? undefined : '');
      if (!next.tls.key || password === '') { if (before.tls.keyMark) await secrets.delete(secretKey(id)); }
      else if (password !== undefined) { next.tls.keyMark = randomUUID(); await secrets.store(secretKey(id), JSON.stringify([next.tls.keyMark, password])); }
      else next.tls.keyMark = before.tls.keyMark;
      await write(id, isPlain(next) ? undefined : next);
      const isChanged = !sameWay(before, next);
      if (isChanged) events.emit('change', id);
      return isChanged;
    }),
    forget: id => inTurn(async () => {
      const before = readNetwork(recordOf(id));
      if (before.tls.keyMark) await secrets.delete(secretKey(id));
      if (recordOf(id) !== undefined) { await write(id); events.emit('change', id); }
    }),
    onDidChange(listener) { events.on('change', listener); return { dispose: () => events.off('change', listener) }; },

    /**
     * Whether the user wants a connection that others can read ('open') or that does not check who answers ('unchecked'). It is asked once for a source and
     * the address of its server, and the answer is kept here. Through a tunnel nobody has to be asked: SSH encrypts it and knows its server.
     */
    async accepts(id, { host, port, level, isAlways = false }, ask) {
      // `isAlways`: the question is also about what the database may do, so it is asked for every server, but not again.
      if (!host || !isAlways && (level === 'checked' || get(id).tunnel.on || thisComputer(host))) return true;
      const address = `${host.toLowerCase()}:${port}`, draft = draftOf(id);
      // Who allowed an open connection to this address has allowed one that is encrypted.
      const covers = given => given?.address === address && (given.level === level || given.level === 'open');
      if (covers(readNetwork(recordOf(id)).accepted) || covers(draft?.settings.accepted)) return true;
      // Several connections that begin together ask once.
      const question = JSON.stringify([id, address, level]);
      if (!questions.has(question)) questions.set(question, Promise.resolve().then(ask).finally(() => questions.delete(question)));
      if (await questions.get(question) !== true) return false;
      const accepted = { address, level };
      if (draft) { draft.settings.accepted = accepted; draft.onAccepted?.(accepted); }
      if (!draft || draft.isSaved) await inTurn(() => write(id, { ...readNetwork(recordOf(id)), accepted }));
      return true;
    }
  };
}

module.exports = { DEFAULTS, KEY, checkedNetwork, createSourceNetwork, readNetwork, sameWay };
