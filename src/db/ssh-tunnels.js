'use strict';

const { withEngineSentence, engineSentenceOf } = require('./jdbc-safe-error');

const fail = (message, reason) => Object.assign(Error(message), { code: 'ROCKETBRAIN_SSH' }, reason && { reason });
const BROKEN = 'The SSH tunnel of the data source was interrupted, and its connections with it. The next connection opens it again.';

const unreached = ({ host, port }) => `The SSH server could not connect to ${host}:${port}. This address is looked up by the SSH server and not by this computer.`;

/**
 * The SSH tunnels of the data sources. One is opened for the first connection that needs it and is shared by all that go the same way: through the
 * same configuration to the same server. It ends after the last of them. `configurations` is src/remote/ssh-configurations.js.
 *
 * A way is { configuration, localPort, host, port }.
 */
function createSshTunnels({ configurations }) {
  // `held` counts who wants a way to stay open while nobody uses it. It outlives a tunnel that broke: the next connection opens that one again to stay.
  const tunnels = new Map(), held = new Map(), ending = new Set();
  let isDisposed = false;
  const keyOf = ({ configuration, localPort = 0, host, port }) => JSON.stringify([configuration, configurations.markOf(configuration) ?? null, localPort, host.toLowerCase(), port]);

  function begin(key, { configuration, localPort = 0, host, port }) {
    const stop = new AbortController(), entry = { key, leases: new Set(), stop, refused: false };
    // One that is just being closed may still have the local port.
    const before = localPort ? Promise.all(ending) : undefined;
    const lost = () => {
      if (entry.closing) return;
      if (tunnels.get(key) === entry) tunnels.delete(key);
      const leases = [...entry.leases]; entry.leases.clear();
      close(entry);
      for (const { onLost } of leases) try { onLost?.(fail(BROKEN, 'broken')); } catch { /* The others have to hear it as well. */ }
    };
    entry.opened = (async () => {
      await before;
      if (stop.signal.aborted) throw fail('The SSH connection was cancelled.', 'cancelled');
      return configurations.tunnel(configuration, { host, port }, { localPort, signal: stop.signal, onExit: lost, onRefused() {
        entry.refused = true;
        for (const { onRefused } of [...entry.leases]) try { onRefused?.(fail(unreached({ host, port }), 'destination')); } catch { /* As above. */ }
      } });
    })();
    entry.opened.catch(() => { if (tunnels.get(key) === entry) tunnels.delete(key); });
    tunnels.set(key, entry);
    return entry;
  }
  function close(entry) {
    if (entry.closing) return entry.closing;
    entry.stop.abort();
    const closing = entry.closing = entry.opened.then(tunnel => tunnel.dispose(), () => {}).catch(() => {}).finally(() => ending.delete(closing));
    ending.add(closing);
    return closing;
  }
  /** Closes a tunnel nobody uses and nobody holds any more. */
  function settle(entry) {
    if (entry.closing || entry.leases.size || held.has(entry.key)) return entry.closing ?? Promise.resolve();
    if (tunnels.get(entry.key) === entry) tunnels.delete(entry.key);
    return close(entry);
  }

  /**
   * Takes part in a tunnel: { endpoint, explain(error), release() }. `onLost(error)` is called when it breaks, `onRefused(error)` when the SSH server
   * could not go on to the database for one of its connections.
   */
  async function lease(way, { signal, onLost, onRefused } = {}) {
    if (isDisposed || signal?.aborted) throw fail('The SSH connection was cancelled.', 'cancelled');
    const key = keyOf(way), entry = tunnels.get(key) ?? begin(key, way), own = { onLost, onRefused };
    entry.leases.add(own);
    const release = () => entry.leases.delete(own) ? settle(entry) : entry.closing ?? Promise.resolve();
    let onAbort;
    try {
      const opened = await Promise.race([entry.opened, ...signal ? [new Promise((_resolve, reject) => {
        onAbort = () => reject(fail('The SSH connection was cancelled.', 'cancelled'));
        signal.addEventListener('abort', onAbort, { once: true });
      })] : []]);
      if (!entry.leases.has(own)) throw fail(BROKEN, 'broken');
      return {
        endpoint: opened.endpoint, release,
        /** A driver only knows that its connection ended. When the SSH server could not go on to the database, the error says so. */
        explain(error) {
          if (!entry.refused || error === null || typeof error !== 'object' || error.code === 'ROCKETBRAIN_SSH') return error;
          return withEngineSentence(error, `${engineSentenceOf(error) ?? error.message}\n${unreached(way)}`);
        }
      };
    } catch (error) {
      void release();
      throw error;
    } finally { if (onAbort) signal.removeEventListener('abort', onAbort); }
  }
  /** Opens a tunnel and keeps it open, also between two connections. Gives back what ends that. */
  async function hold(way, { signal } = {}) {
    const key = keyOf(way);
    held.set(key, (held.get(key) ?? 0) + 1);
    let isLeft = false;
    const release = () => {
      if (isLeft) return Promise.resolve();
      isLeft = true;
      const left = held.get(key) - 1;
      if (left > 0) held.set(key, left); else held.delete(key);
      const entry = tunnels.get(key);
      return entry ? settle(entry) : Promise.resolve();
    };
    try { await (await lease(way, { signal })).release(); return release; }
    catch (error) { void release(); throw error; }
  }
  return {
    lease, hold,
    /** How many tunnels are open or being opened. */
    count: () => tunnels.size,
    async dispose() {
      isDisposed = true;
      const open = [...tunnels.values()]; tunnels.clear(); held.clear();
      for (const entry of open) entry.leases.clear();
      await Promise.all([...open.map(close), ...ending]);
    }
  };
}

module.exports = { createSshTunnels };
