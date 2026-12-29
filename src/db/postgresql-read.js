'use strict';

// A plan and a documentation preview must see the selected database, without
// committing, cancelling, or changing the transaction in a user's SQL console.
async function postgreSqlRead(source, { database, catalog, signal, check, maxBytes }, work) {
  if (source.engine !== 'postgresql' || source.dialect !== 'postgresql') throw Error('Use a dedicated PostgreSQL source.');
  check();
  const connection = await source.connect({ readOnly: true, autocommit: false, signal });
  try {
    const state = connection.state();
    if (!state.open || !state.readOnly || state.autocommit || !database || state.schema !== database || !catalog || state.catalog !== catalog)
      throw Error('The read-only connection must use the same PostgreSQL database and schema.');
    const run = async (sql, maxRows = 1) => {
      check();
      const result = await connection.run(sql, { signal, timeoutMs: 15000, maxRows, maxBytes });
      check();
      return result.results;
    };
    await run('SET TRANSACTION READ ONLY');
    await run("SET LOCAL statement_timeout = '10s'");
    await run('SET LOCAL standard_conforming_strings = on');
    const answer = await run('SHOW transaction_read_only'), first = answer?.[0];
    if (answer?.length !== 1 || first.columns?.length !== 1 || first.truncated || first.cut?.length ||
        first.rows?.length !== 1 || first.rows[0].length !== 1 || first.rows[0][0] !== 'on')
      throw Error('PostgreSQL did not confirm a read-only transaction.');
    return await work(run);
  } finally {
    try { if (!connection.closed()) await connection.rollback(); }
    finally { await connection.close(); }
  }
}

module.exports = { postgreSqlRead };
