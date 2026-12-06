'use strict';

function safeJdbcError(cause) {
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
  return 'The JDBC operation did not complete. Review the driver and connection settings.';
}

module.exports = { safeJdbcError };
