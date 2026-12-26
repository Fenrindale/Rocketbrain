'use strict';

const { engineSentenceOf } = require('./jdbc-safe-error');

/**
 * Whether a server answered and did not take the user name or the password, so that asking for another password makes sense. PostgreSQL uses
 * class 28 of the standard also for a user or a computer that may not connect at all: there another password does not help. The name of the file
 * with these rules stands in the sentence of each language; the other two sentences are known in English only.
 */
function loginRefused(error) {
  for (const cause of [error, error?.connectionDiagnostic, error?.cause]) {
    if (!cause) continue;
    const said = String(engineSentenceOf(cause) ?? (cause === error ? cause.message : '') ?? ''), state = cause.sqlState ?? /^\[([A-Z0-9]{5})\]/u.exec(said)?.[1];
    if (/pg_hba\.conf|role ".*" does not exist|not permitted to log in/iu.test(said)) return false;
    // Firebird uses the class also for a database it does not open for others and for an encryption the two do not share.
    const firebird = /ISC error code:(\d+)/u.exec(said)?.[1];
    if (firebird) return firebird === '335544472';
    if (/^28/u.test(state ?? '')) return true;
    // The engines that say it with a number of their own: SQL Server, Oracle and ClickHouse.
    if (cause.vendorCode === 18456 || /\[18456\]/u.test(said) || cause.vendorCode === 1017 || /ORA-01017|\[1017\]/u.test(said) ||
        /\bCode: (?:192|193|194|516)\b/u.test(said)) return true;
    // Derby has one state for all that goes wrong while it connects.
    if (state === '08004' && /authentication/iu.test(said)) return true;
  }
  return false;
}

module.exports = { loginRefused };
