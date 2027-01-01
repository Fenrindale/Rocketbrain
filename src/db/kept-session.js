'use strict';

const { loginRefused } = require('./login-refused');

/** The server or the network ended the connection, its SSH tunnel broke, or its process went while this waited for its turn. */
const linkLost = (error, session) => /^08/u.test(error?.sqlState ?? '') || error?.code === 'ROCKETBRAIN_SSH' && error.reason === 'broken' ||
  error?.code === 'ROCKETBRAIN_JDBC_DRIVER' && Boolean(session.ended?.());

/**
 * A connection that Database Explorer keeps. `connect` makes one with all its checks: { catalog, run, close }, and `ended()` where it can tell that
 * nothing answers any more. One that the server, the network, a time limit or a cancelled reading ended is made again by the next reading. It only
 * reads, so a reading that met the end itself is done once more. `connect` gets a signal: the one given for the first connection, later one that
 * says that the connection was closed. A reading that goes on then is ended as well.
 */
async function keepSession(connect, signal) {
  const left = new AbortController();
  let session = await connect(signal), joining, refused;
  async function replace(ended) {
    // Another reading may have done it already.
    if (session !== ended) return;
    // A password that the server refused is not sent again for each row. Connecting by hand asks for it.
    if (refused) throw refused;
    joining ??= (async () => {
      await ended.close().catch(() => {});
      const made = await connect(left.signal).catch(error => { if (loginRefused(error)) refused = error; throw error; });
      if (left.signal.aborted) { await made.close(); throw Error('The connection of this data source was closed.'); }
      session = made;
    })().finally(() => { joining = undefined; });
    await joining;
  }
  return {
    catalog: session.catalog,
    async run(request) {
      if (!left.signal.aborted && session.ended?.()) await replace(session);
      const used = session, asked = { ...request, signal: request?.signal ? AbortSignal.any([request.signal, left.signal]) : left.signal };
      try { return await used.run(asked); }
      catch (error) {
        if (asked.signal.aborted || !linkLost(error, used)) throw error;
        await replace(used);
        return session.run(asked);
      }
    },
    async close() { left.abort(); await joining?.catch(() => {}); await session.close(); }
  };
}

module.exports = { keepSession };
