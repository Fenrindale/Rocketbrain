'use strict';

const path = require('node:path');
const { connectionValidationError } = require('./connection-test-diagnostics');

const fail = message => connectionValidationError('ROCKETBRAIN_POSTGRESQL', message);
const words = text => text.trim().split(/\s+/u);

/** What a connection may ask of TLS. `loopback` is the plain connection of a source on this computer, for which nobody has to choose. */
const tlsModes = Object.freeze(['loopback', 'disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full']);
const urlModes = new Set(tlsModes.slice(1));

// These go to the driver as they are written. They change how it talks to the server, or what its answers look like.
const plain = new Set(words(`ApplicationName adaptiveFetch adaptiveFetchMaximum adaptiveFetchMinimum allowEncodingChanges assumeMinServerVersion autosave
  binaryTransfer binaryTransferDisable binaryTransferEnable cancelSignalTimeout channelBinding cleanupSavepoints connectTimeout convertBooleanToNumeric
  databaseMetadataCacheFields databaseMetadataCacheFieldsMiB defaultRowFetchSize disableColumnSanitiser escapeSyntaxCallMode flushCacheOnDdl groupStartupParameters
  hideUnprivilegedObjects hostRecheckSeconds loadBalanceHosts localSocketAddress logServerErrorDetail logUnclosedConnections loginTimeout maxResultBuffer
  maxSendBufferSize options preferQueryMode prepareThreshold preparedStatementCacheQueries preparedStatementCacheSizeMiB protocolVersion queryTimeout
  quoteReturningIdentifiers reWriteBatchedInserts reWriteBatchedInsertsSize receiveBufferSize requireAuth scramMaxIterations sendBufferSize
  socketTimeout sslNegotiation sslResponseTimeout stringtype targetServerType tcpKeepAlive tcpNoDelay unknownLength`));
const seconds = new Set(['cancelSignalTimeout', 'connectTimeout', 'loginTimeout', 'queryTimeout', 'socketTimeout']);
// Read here, because the window shows what they say.
const own = new Set(['currentSchema', 'ssl', 'sslmode', 'sslrootcert']);

const because = (names, reason) => words(names).map(name => [name, reason]);
const refused = new Map([
  ...because('user password PGUSER PGPASSWORD sslpassword', 'would keep a user name or a password in the settings. Enter them in User and Password'),
  ...because(`authenticationPluginClassName connectExecutor connectExecutorArg socketFactory socketFactoryArg sslfactory sslfactoryarg sslhostnameverifier
    sslpasswordcallback xmlFactoryFactory`, 'names a Java class to run, which is not possible here'),
  ...because('classLoaderStrategy', 'decides from where Java classes are loaded, which the program does itself'),
  ...because('loggerFile loggerLevel', 'writes a log of its own. Use the log settings of the data source'),
  ...because('passfile pemKeyAlgorithm pgpassfile service servicefile sslcert sslkey', 'reads another file of this computer, which is not possible here'),
  ...because('gssEncMode gssResponseTimeout gssUseDefaultCreds gsslib jaasApplicationName jaasLogin kerberosServerName sspiServiceClass useSpnego',
    'belongs to Kerberos or Windows sign-in, and only User & Password is available'),
  ...because('readOnly readOnlyMode replication', 'is set by the program itself'),
  ...because('PGDBNAME PGHOST PGPORT', 'leads to another server than the address of the URL')
]);
const known = new Map([...plain, ...own, ...refused.keys()].map(name => [name.toLowerCase(), name]));

/** A certificate file by its whole path. */
const certificateFile = value => typeof value === 'string' && path.isAbsolute(value) && value.length <= 4096 &&
  !value.startsWith('\\\\') && !/[\x00-\x1f\x7f]/u.test(value);

/**
 * Reads the options behind the ? of a PostgreSQL URL: `driver`, the ones that go to the driver, and those the window has fields for, `tls`, `ca` and
 * `schema`, as far as the URL has them. An option that is not known, or that is not allowed, is an error that names it.
 */
function readPostgresOptions(query) {
  if (!query) return { driver: [] };
  if (/[\s#\x00-\x1f\x7f]/u.test(query)) throw fail('Write a blank in a PostgreSQL URL as %20 and leave out everything from #.');
  const found = new Map();
  for (const part of query.split('&')) {
    if (!part) continue;
    const at = part.indexOf('=');
    let name, value;
    try { [name, value] = [at < 0 ? part : part.slice(0, at), at < 0 ? '' : part.slice(at + 1)].map(text => decodeURIComponent(text.replaceAll('+', ' '))); }
    catch { throw fail('Complete the percent signs in the PostgreSQL URL: %25 stands for one of them.'); }
    const as = known.get(name.toLowerCase());
    if (refused.has(as)) throw fail(`Remove the option ${as} from the PostgreSQL URL: it ${refused.get(as)}.`);
    // The driver tells them apart by capital letters and passes over what it does not know.
    if (!as || as !== name) throw fail(as ? `Write the option ${name.slice(0, 64)} of the PostgreSQL URL as ${as}.` :
      `The option ${name.slice(0, 64) || '""'} of the PostgreSQL URL is not known. Correct or remove it.`);
    if (found.has(name)) throw fail(`The PostgreSQL URL has the option ${name} twice.`);
    if (/[\x00-\x1f\x7f]/u.test(value) || value.length > 1024) throw fail(`Shorten or correct the value of ${name} in the PostgreSQL URL.`);
    if (seconds.has(name) && !/^\d{1,5}$/u.test(value)) throw fail(`Enter ${name} in the PostgreSQL URL as a number of seconds.`);
    found.set(name, value);
  }
  const read = { driver: [...found].filter(([name]) => plain.has(name)) };
  if (found.has('sslmode')) {
    if (!urlModes.has(found.get('sslmode'))) throw fail(`Use ${[...urlModes].join(', ')} as sslmode in the PostgreSQL URL.`);
    read.tls = found.get('sslmode');
  } else if (found.has('ssl')) read.tls = ['', 'true'].includes(found.get('ssl').toLowerCase()) ? 'verify-full' : 'prefer';
  if (found.has('sslrootcert')) {
    read.ca = found.get('sslrootcert');
    if (!certificateFile(read.ca)) throw fail('Enter sslrootcert in the PostgreSQL URL as the whole path of a certificate file on this computer.');
  }
  if (found.has('currentSchema')) {
    const schema = found.get('currentSchema');
    if (/^(?:"(?:[^"]|"")*"|[^",])*,/u.test(schema)) throw fail('Enter one schema as currentSchema in the PostgreSQL URL.');
    read.schema = /^"(?:[^"]|"")+"$/u.test(schema) ? schema.slice(1, -1).replaceAll('""', '"') : schema;
  }
  return read;
}

/** Whether the certificate of the server is checked. Only then is the CA file read. */
const checksServer = tls => tls === 'verify-ca' || tls === 'verify-full';

/**
 * What a TLS mode means to the driver. A mode that checks the server without a certificate file of the user takes the certificates of the Java
 * runtime: on its own the driver would look for a file in the home folder. The other modes read no file, so none is named to them.
 */
function driverTls({ tls, ca }) {
  return { sslmode: tls === 'loopback' ? 'disable' : tls, ...(checksServer(tls) && (ca ? { sslrootcert: ca } : { sslfactory: 'org.postgresql.ssl.DefaultJavaSSLFactory' })) };
}

module.exports = { readPostgresOptions, driverTls, certificateFile, checksServer, tlsModes };
