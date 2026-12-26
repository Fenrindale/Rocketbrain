'use strict';

// A child process that answers numbered requests in lines. Answers of different connections may mix; a request that is
// cancelled gets a short time to end on its own, so its connection survives. Then its connection is ended alone, where the process can do
// that, and only when this does not help either the whole process is stopped.
const CANCEL_GRACE_MS = 5000, ABORT_GRACE_MS = 3000;
const failure = (code, message) => Object.assign(Error(message), { code });

/**
 * `read(line)` returns [id, apply], where apply(answer) fills the answer and returns true at its end.
 * `write(child, id, message)` sends one request; `cancel(child, id)` asks to stop it; `bye(child)` ends the process.
 *
 * For a process with several connections: `abort(child, id, message)` ends the connection of a request that goes on all the same. `giveUp(id, message)`
 * is asked when it still goes on: a sentence for its user, or true, leaves the request to itself, with nobody waiting for it. `innocent()` makes the error of all the others when
 * the process is stopped because of one request, and `onStop(error)` hears it before that.
 */
function createLineProcess(child, { read, write, cancel, abort, giveUp, innocent, bye, onStop, onExit, cancelGraceMs = CANCEL_GRACE_MS, abortGraceMs = ABORT_GRACE_MS }) {
  let closed = false, reason, number = 0;
  const parts = [];
  const pending = new Map(), left = new Map();
  const done = new Promise(resolve => {
    const ended = error => {
      if (closed) return;
      closed = true; reason ??= error;
      for (const item of [...pending.values()]) item.reject(item.blame ?? reason);
      left.clear();
      onExit?.(reason); resolve();
    };
    child.once('error', () => ended(failure('ROCKETBRAIN_DATABASE_PROCESS', 'The database process could not start.')));
    child.once('close', () => ended(failure('ROCKETBRAIN_DATABASE_PROCESS', 'The connection was closed. Run the statement again to reconnect.')));
  });
  const stop = (error, item) => {
    if (closed || reason) return;
    reason = item && innocent?.() || error;
    if (item) item.blame = error;
    onStop?.(reason);
    child.kill('SIGKILL');
  };
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    let from = 0;
    for (let at; (at = chunk.indexOf('\n', from)) >= 0; from = at + 1) {
      // A line with a large result comes in thousands of parts, so they are put together only once.
      const whole = parts.splice(0).join('') + chunk.slice(from, at), line = whole.endsWith('\r') ? whole.slice(0, -1) : whole;
      try {
        const [id, apply] = read(line), item = pending.get(id) ?? left.get(id);
        if (item && apply(item.answer)) item.finish();
      } catch (error) { stop(error); return; }
    }
    if (from < chunk.length) parts.push(chunk.slice(from));
  });
  /** `graceMs` 0: neither a cancel nor the end of its connection would help. `late(answer)` gets what comes after the request was left to itself. */
  function request(message, { signal, timeoutMs, graceMs = cancelGraceMs, late } = {}) {
    if (closed || reason) return Promise.reject(reason);
    if (signal?.aborted) return Promise.reject(failure('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.'));
    const id = message === undefined ? 0 : ++number;
    return new Promise((resolve, reject) => {
      let grace, timer, ending, isAborted = false;
      const answer = {};
      const release = () => { clearTimeout(grace); clearTimeout(timer); signal?.removeEventListener('abort', cancelled); pending.delete(id); };
      const item = { answer, reject(error) { release(); reject(error); }, finish() {
        const { error } = answer;
        release();
        if (!error) { resolve(answer); return; }
        // What the database says of a statement whose time was over, or whose connection was ended for it, is not the reason.
        const isOwn = ending && (ending.code === 'ROCKETBRAIN_TIMEOUT' || isAborted && error.sessionState?.open === false);
        reject(isOwn ? Object.assign(ending, { sessionState: error.sessionState }) : error);
      } };
      const last = () => {
        const more = giveUp?.(id, message);
        if (!more) { stop(ending, item); return; }
        if (typeof more === 'string') ending.message += ' ' + more;
        item.reject(ending);
        left.set(id, { answer, finish() { left.delete(id); late?.(answer); } });
      };
      const end = error => {
        if (ending) return;
        ending = error;
        // The first answer is that of the process itself.
        if (message === undefined) { stop(error, item); return; }
        cancel(child, id, message);
        grace = setTimeout(() => {
          if (!abort || !graceMs) { last(); return; }
          isAborted = true;
          abort(child, id, message);
          grace = setTimeout(last, abortGraceMs);
        }, graceMs);
      };
      const cancelled = () => end(failure('ROCKETBRAIN_CANCELLED', 'The statement was cancelled. The connection was closed.'));
      pending.set(id, item);
      signal?.addEventListener('abort', cancelled, { once: true });
      if (timeoutMs) timer = setTimeout(() => end(failure('ROCKETBRAIN_TIMEOUT', 'The database did not answer in time.')), timeoutMs);
      if (message !== undefined) write(child, id, message);
    });
  }
  async function close(graceMs = 6000) {
    if (!closed) { bye(child); try { child.stdin.end(); } catch { /* It is gone already. */ } }
    const timer = setTimeout(() => child.kill('SIGKILL'), graceMs);
    await done; clearTimeout(timer);
  }
  return { request, close, stop, closed: () => closed || Boolean(reason), done };
}

module.exports = { createLineProcess, failure };
