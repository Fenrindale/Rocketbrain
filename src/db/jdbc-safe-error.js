'use strict';

// What the engine said about a failed connection. It names hosts, files and users, so it is no property of the error: a window asks for
// it here, and whatever writes the error down does not find it.
const sentences = new WeakMap();
function withEngineSentence(error, sentence) { if (sentence) sentences.set(error, sentence); return error; }
const engineSentenceOf = error => error !== null && typeof error === 'object' ? sentences.get(error) : undefined;

/** The sentence of an engine with its SQLSTATE and its own number, as a console shows it: [28P01] FATAL: ... */
function engineSentence(state, number, sentence) {
  const said = String(sentence ?? '').replace(/\r\n?/gu, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]+/gu, ' ').trim();
  if (!said) return undefined;
  return state && !said.startsWith('[') ? '[' + state + ']' + (number ? '[' + number + ']' : '') + ' ' + said : said;
}

function safeJdbcError(cause) {
  const said = engineSentenceOf(cause) ?? engineSentenceOf(cause?.connectionDiagnostic);
  if (said) return said;
  const code = typeof cause?.code === 'string' ? cause.code : '';
  if (code === 'ROCKETBRAIN_JDBC_JAR') return 'The JDBC driver JAR is unavailable, invalid, or changed after approval.';
  if (code === 'ROCKETBRAIN_JDBC_CLASS') return 'Check the JDBC driver class in the selected JAR.';
  if (code === 'ROCKETBRAIN_JDBC_JAVA') return 'Configure an independent JDK 25 or newer for JDBC.';
  if (code === 'ROCKETBRAIN_JDBC_LOG_UNSUPPORTED') return 'This driver logging configuration is unavailable. Review the driver and logging fields.';
  if (code === 'ROCKETBRAIN_JDBC_DIAGNOSTICS_STALE') return 'The JDBC data source changed. Open its diagnostics again.';
  if (code === 'ROCKETBRAIN_JDBC_CONSOLE_STALE') return 'The JDBC data source changed. Open its default query console from Database Explorer again.';
  if (code === 'ROCKETBRAIN_JDBC_DIAGNOSTICS_STORE') return 'Could not save JDBC log settings. Try again.';
  if (code === 'ROCKETBRAIN_JDBC_READ_ONLY') return 'This JDBC operation requires a read-only connection.';
  if (code === 'ROCKETBRAIN_JDBC_LIMIT') return 'The JDBC result exceeds its configured limit.';
  if (code === 'ROCKETBRAIN_JDBC_DRIVER_DIALOG') return 'Review the custom driver fields and JAR approval.';
  if (code === 'ROCKETBRAIN_JDBC_SOURCE')
    return 'Review the custom JDBC data source, URL, and approved driver version.';
  if (code === 'ROCKETBRAIN_JDBC_PROFILE') return 'Review the saved JDBC driver and connection settings.';
  if (code === 'ROCKETBRAIN_JDBC_CONNECTION') return 'The JDBC connection failed. Check URL, user, password, and driver properties.';
  if (code === 'ROCKETBRAIN_JDBC_TIMEOUT') return 'The JDBC operation reached its time limit.';
  if (code === 'ROCKETBRAIN_JDBC_SERVER' && /^[A-Z0-9]{5}$/u.test(cause.sqlState ?? '')) return 'The JDBC operation failed (SQLSTATE ' + cause.sqlState + ').';
  return 'The JDBC operation did not complete. Review the driver and connection settings.';
}

module.exports = { safeJdbcError, engineSentence, engineSentenceOf, withEngineSentence };
