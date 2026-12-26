'use strict';

const { connectionValidationError } = require('./connection-test-diagnostics');

/**
 * What an adapter does at a server just now: the connects and the readings of the open connection. Disconnect ends it with stop().
 * `work` gets a signal that ends its Java process, and looks at it once more before it puts a connection in its place. It also gets its turn,
 * which the open connection keeps for overtaken().
 */
function createConnectionAttempts(label) {
  const running = new Set();
  let turns = 0;
  // The commands say nothing about an error with this code: the user stopped it.
  const cancelled = () => connectionValidationError('ROCKETBRAIN_JDBC_CANCELLED', `The connection to ${label} was cancelled.`);
  return {
    async run(id, work) {
      const attempt = { id, controller: new AbortController() }, { signal } = attempt.controller, turn = ++turns;
      running.add(attempt);
      try {
        const done = await work(signal, turn);
        signal.throwIfAborted();
        return done;
      } catch (error) { throw signal.aborted ? cancelled() : error; }
      finally { running.delete(attempt); }
    },
    /**
     * An adapter keeps one connection: that of the source that was opened last. Whether a connect that was asked for later was faster than this one
     * and connected the same source. When it connected another one, the error says so.
     */
    overtaken(open, { id, revision }, turn) {
      if (!(open?.turn > turn)) return false;
      if (open.id === id && open.revision === revision) return true;
      throw connectionValidationError('ROCKETBRAIN_DIALOG', `A newer ${label} connection was made in the meantime. Connect again to use this data source.`);
    },
    /** Ends the work for one data source, or for all of them. */
    stop(id) { for (const attempt of running) if (id === undefined || attempt.id === id) attempt.controller.abort(); },
    /** Ends the work for the other data sources, whose connection would be closed again at once. */
    stopOthers(id) { for (const attempt of running) if (attempt.id !== id) attempt.controller.abort(); }
  };
}

module.exports = { createConnectionAttempts };
