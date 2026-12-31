'use strict';

const quietly = async (work, session) => { try { await work(session); } catch { /* What follows on the session tells it. */ } };
const defaults = { now: () => performance.now(), later(work, ms) { const timer = setTimeout(work, ms); timer.unref?.(); return timer; }, cancel: clearTimeout };

/**
 * Run keep-alive query each … and Auto-disconnect after … (Options of a data source) for the sessions of one service.
 *   read()          { keepAlive, keepAliveSeconds, autoDisconnect, autoDisconnectSeconds } as they are at that moment
 *   isOpen(session) whether it has a connection; without one it is not watched any more
 *   isFree(session) whether nothing runs on it
 *   isIdle(session) whether it can be ended as well: free, and with no transaction that waits for its Commit
 *   ping(session)   sends the keep-alive query
 *   rest(session)   ends the connection
 * What the keep-alive query does is no work: it does not put off the end of an idle connection, as in the original.
 */
function createIdleClock({ read, isOpen, isFree, isIdle, ping, rest, now = defaults.now, later = defaults.later, cancel = defaults.cancel }) {
  const watched = new Map();
  function forget(session) { const own = watched.get(session); if (own) { cancel(own.timer); watched.delete(session); } }
  function arm(session) {
    const own = watched.get(session); if (!own) return;
    cancel(own.timer); own.timer = undefined;
    if (!isOpen(session)) { watched.delete(session); return; }
    const { keepAlive, keepAliveSeconds, autoDisconnect, autoDisconnectSeconds } = read();
    const due = Math.min(keepAlive ? own.sent + keepAliveSeconds * 1000 : Infinity, autoDisconnect ? own.used + autoDisconnectSeconds * 1000 : Infinity);
    if (due !== Infinity) own.timer = later(() => tick(session, own), Math.max(1, due - now()));
  }
  async function tick(session, own) {
    if (watched.get(session) !== own) return;
    own.timer = undefined;
    const { keepAlive, keepAliveSeconds, autoDisconnect, autoDisconnectSeconds } = read(), time = now();
    if (autoDisconnect && time >= own.used + autoDisconnectSeconds * 1000) {
      if (isOpen(session) && isIdle(session)) { watched.delete(session); await quietly(rest, session); return; }
      // A statement runs or a transaction is open: its time begins again.
      own.used = time;
    } else if (keepAlive && time >= own.sent + keepAliveSeconds * 1000) {
      own.sent = time;
      // A connection that does not answer is lost, which its service sees by itself.
      if (isOpen(session) && isFree(session)) await quietly(ping, session);
    }
    if (watched.get(session) === own && own.timer === undefined) arm(session);
  }
  return {
    /** The session was made or used: from now on its time counts anew. */
    touch(session) {
      const time = now(), own = watched.get(session);
      if (own) Object.assign(own, { used: time, sent: time }); else watched.set(session, { used: time, sent: time, timer: undefined });
      arm(session);
    },
    forget,
    /** The options changed. */
    wake() { for (const session of [...watched.keys()]) arm(session); },
    dispose() { for (const session of [...watched.keys()]) forget(session); }
  };
}

module.exports = { createIdleClock };
