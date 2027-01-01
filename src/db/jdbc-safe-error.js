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

/** Takes a password out of a text. A short one is hidden where it stands alone, not inside other words. */
function withoutPassword(password) {
  if (!password) return text => text;
  const edge = password.length > 3 ? ['', ''] : ['(?<![\\p{L}\\p{N}])', '(?![\\p{L}\\p{N}])'];
  const secret = new RegExp(edge.join(password.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&')), 'gu');
  return text => text?.replace(secret, '***');
}

/** What the engine said: kept aside by a worker of jdbc.js, or the message of the process of the consoles, which consists of it. */
const saidBy = error => engineSentenceOf(error) ?? (error?.code === 'ROCKETBRAIN_DATABASE' && typeof error.vendorCode === 'number' ?
  engineSentence(error.sqlState, error.vendorCode, error.message) : undefined);

const WAYS = new Set(['ROCKETBRAIN_SSH', 'ROCKETBRAIN_SOURCE_NETWORK']);
/** The error of the SSH tunnel or of the SSL settings of a data source. Its sentence is ours and tells what to do (ssh-configurations.js, source-network.js). */
const wayErrorOf = cause => [cause, cause?.connectionDiagnostic, cause?.cause].find(error => WAYS.has(error?.code));

function safeJdbcError(cause) {
  const said = saidBy(cause) ?? engineSentenceOf(cause?.connectionDiagnostic);
  if (said) return said;
  const code = typeof cause?.code === 'string' ? cause.code : '';
  if (wayErrorOf(cause)) return wayErrorOf(cause).message;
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
  // An own driver that failed without a word of its own, such as one that waited too long: the reason has its own sentence.
  const reason = cause?.connectionDiagnostic?.code;
  if (code === 'ROCKETBRAIN_JDBC_SOURCE' && /^ROCKETBRAIN_JDBC_(?:TIMEOUT|JAR|CLASS|JAVA|LIMIT|SERVER|DRIVER)$/u.test(reason ?? '')) return safeJdbcError({ code: reason, sqlState: cause.connectionDiagnostic.sqlState });
  if (code === 'ROCKETBRAIN_JDBC_SOURCE')
    return 'Review the name, the driver and the URL of the JDBC data source. A user name or a password cannot stand in the URL: enter them in User and Password.';
  // Every sentence with this code is one of ours (jdbc-profiles.js), and says what to do.
  if (code === 'ROCKETBRAIN_JDBC_PROFILE') return cause.message;
  if (code === 'ROCKETBRAIN_JDBC_CONNECTION') return 'The JDBC connection failed. Check URL, user, password, and driver properties.';
  if (code === 'ROCKETBRAIN_JDBC_TIMEOUT') return 'The JDBC operation reached its time limit.';
  if (code === 'ROCKETBRAIN_JDBC_SERVER' && /^[A-Z0-9]{5}$/u.test(cause.sqlState ?? '')) return 'The JDBC operation failed (SQLSTATE ' + cause.sqlState + ').';
  return 'The JDBC operation did not complete. Review the driver and connection settings.';
}

/** An error for a place that shows its message as it is, such as a row of Database Explorer: with what the engine said, where it said something. */
const tellingError = error => saidBy(error) ? Object.assign(Error(safeJdbcError(error)), { code: error.code, sqlState: error.sqlState }) : error;

module.exports = { safeJdbcError, tellingError, engineSentence, engineSentenceOf, saidBy, wayErrorOf, withEngineSentence, withoutPassword };
