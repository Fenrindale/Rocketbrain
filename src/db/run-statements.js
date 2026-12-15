'use strict';

const { randomUUID } = require('node:crypto');

/**
 * Runs statements about database objects one after another, in a session of their own. `service` is what the consoles of a source run on.
 * Gives the number of statements that ran and what stopped the others. `guard` throws when the place they are meant for is gone.
 */
async function runStatements(service, statements, { guard = () => {}, signal } = {}) {
  const id = 'objects-' + randomUUID();
  let completed = 0, opened = false, failure;
  const stop = () => { void Promise.resolve(service.cancel(id)).catch(() => {}); };
  try {
    guard();
    const { autocommit } = await service.openSession(id, { readOnly: false });
    opened = true;
    if (autocommit === false) await service.setAutocommit(true, { sessionId: id });
    signal?.addEventListener('abort', stop, { once: true });
    for (const sql of statements) {
      guard();
      if (signal?.aborted) throw Object.assign(Error('The statements were cancelled.'), { code: 'ROCKETBRAIN_CANCELLED' });
      await service.query(sql, { ...service.consoleQueryLimits, sessionId: id, maxRows: 1, allowUnboundedDml: true, direct: true });
      completed++;
    }
  } catch (error) { failure = error; } finally {
    signal?.removeEventListener('abort', stop);
    if (opened) await Promise.resolve(service.closeSession(id)).catch(error => { failure ??= error; });
  }
  return { completed, attempted: completed > 0 || opened, failure };
}

module.exports = { runStatements };
