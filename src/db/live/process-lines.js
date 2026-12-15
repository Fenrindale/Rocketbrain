'use strict';

// A child process that answers numbered requests in lines. Answers of different connections may mix; a request that is
// cancelled gets a short time to end on its own, so its connection survives, and a process that does not answer is stopped.
const CANCEL_GRACE_MS = 5000;
const failure = (code, message) => Object.assign(Error(message), { code });

/**
 * `read(line)` returns [id, apply], where apply(answer) fills the answer and returns true at its end.
 * `write(child, id, message)` sends one request; `cancel(child, id)` asks to stop it; `bye(child)` ends the process.
 */
function createLineProcess(child, { read, write, cancel, bye, onExit, cancelGraceMs = CANCEL_GRACE_MS }) {
  let rest = '', closed = false, reason, number = 0;
  const pending = new Map();
  const done = new Promise(resolve => {
    const ended = error => {
      if (closed) return;
      closed = true; reason ??= error;
      for (const item of [...pending.values()]) item.reject(reason);
      onExit?.(reason); resolve();
    };
    child.once('error', () => ended(failure('ROCKETBRAIN_DATABASE_PROCESS', 'The database process could not start.')));
    child.once('close', () => ended(failure('ROCKETBRAIN_DATABASE_PROCESS', 'The connection was closed. Run the statement again to reconnect.')));
  });
  const stop = error => { reason ??= error; if (!closed) child.kill('SIGKILL'); };
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    rest += chunk;
    let from = 0;
    for (let at; (at = rest.indexOf('\n', from)) >= 0; from = at + 1) {
      const line = rest.slice(from, rest[at - 1] === '\r' ? at - 1 : at);
      try {
        const [id, apply] = read(line), item = pending.get(id);
        if (item && apply(item.answer)) item.finish();
      } catch (error) { stop(error); return; }
    }
    rest = rest.slice(from);
  });
  function request(message, { signal, timeoutMs } = {}) {
    if (closed || reason) return Promise.reject(reason);
    if (signal?.aborted) return Promise.reject(failure('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.'));
    const id = message === undefined ? 0 : ++number;
    return new Promise((resolve, reject) => {
      let grace, timer;
      const answer = {};
      const cancelled = () => {
        cancel(child, id);
        grace = setTimeout(() => stop(failure('ROCKETBRAIN_CANCELLED', 'The statement was cancelled. The connection was closed.')), cancelGraceMs);
      };
      const release = () => { clearTimeout(grace); clearTimeout(timer); signal?.removeEventListener('abort', cancelled); pending.delete(id); };
      pending.set(id, { answer, finish() { release(); answer.error ? reject(answer.error) : resolve(answer); }, reject(error) { release(); reject(error); } });
      signal?.addEventListener('abort', cancelled, { once: true });
      if (timeoutMs) timer = setTimeout(() => stop(failure('ROCKETBRAIN_TIMEOUT', 'The database did not answer in time.')), timeoutMs);
      if (message !== undefined) write(child, id, message);
    });
  }
  async function close(graceMs = 4000) {
    if (!closed) { bye(child); try { child.stdin.end(); } catch { /* It is gone already. */ } }
    const timer = setTimeout(() => child.kill('SIGKILL'), graceMs);
    await done; clearTimeout(timer);
  }
  return { request, close, stop, closed: () => closed };
}

module.exports = { createLineProcess, failure };
