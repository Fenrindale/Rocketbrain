'use strict';

const { createHash, X509Certificate } = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { dnsName } = require('./connection-security');
const { certificateFile } = require('./postgresql-url-options');

/**
 * What the page SSH/SSL of a data source means to its driver (docs/desktop-05780-ssh-tunnels.md): where the server stands in a JDBC URL, which kinds of
 * TLS each engine has, and what they are called there.
 */
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_SOURCE_NETWORK' });

const PORTS = { postgresql: 5432, mysql: 3306, mariadb: 3306, sqlserver: 1433, oracle: 1521, h2: 9092, hsqldb: 9001, derby: 1527, firebird: 3050, firebirdsql: 3050, clickhouse: 8123, ch: 8123 };
const LOCAL = /^jdbc:(?:sqlite|duckdb):|^jdbc:(?:h2|hsqldb|derby):(?:file|mem|res|nio|zip|split|directory|classpath|jar|memory):/iu;
const SERVER = /^(jdbc:(?:[a-z][a-z0-9_+.-]*:)+(?:thin:@)?\/\/)(\[[0-9a-f:.]+\]|[^:/\\;?#,()[\]@\s]+)(\\[^:;/]+)?(?::(\d{1,5}))?(?=[/;?#]|$)(.*)$/isu;
const ORACLE_SID = /^(jdbc:oracle:thin:@)([^:/()@,\s]+)():(\d{1,5})(?=[:/])(.*)$/isu;

/** The one server a JDBC URL leads to: { engine, host, port, before, after }. Undefined for a file, for several servers and where the URL has no port nobody knows. */
function serverOf(url) {
  if (typeof url !== 'string' || LOCAL.test(url)) return undefined;
  const match = ORACLE_SID.exec(url) ?? SERVER.exec(url);
  if (!match) return undefined;
  const [, before, name, instance, written, after] = match, engine = /^jdbc:([a-z0-9_+.-]+):/iu.exec(url)[1].toLowerCase(), host = name.replace(/^\[|\]$/gu, '');
  // The port of a named instance of SQL Server is asked of the server over UDP, which a tunnel has not.
  const port = written ? Number(written) : instance ? undefined : PORTS[engine];
  if (!port || port > 65535) return undefined;
  return { engine, host, port, before, after };
}
const urlHost = host => net.isIPv6(host) ? `[${host}]` : host;
/** The URL for the same database at another address. */
const withServer = ({ before, after }, host, port) => `${before}${urlHost(host)}:${port}${after}`;

/**
 * `modes` are those of the list Mode, the last being the one that checks the most. `own`: the profile of the source has the mode and the CA file, as before 0.578.
 * `certificate`: the driver takes a certificate of the client as files. `trust`: it only reads the trust store of Java, which is then made of the CA file.
 * `named`: it checks the name of the server.
 */
const ENGINES = Object.freeze({
  postgresql: { own: true, modes: ['require', 'verify-ca', 'verify-full'], ca: true, certificate: true },
  cockroach: { own: true, modes: ['require', 'verify-ca', 'verify-full'], ca: true, certificate: true },
  mysql: { modes: ['require', 'verify-ca', 'verify-full'], ca: true, certificate: true },
  sqlserver: { own: true, always: true, modes: ['off', 'require', 'verify-full'], ca: true, trust: true },
  oracle: { modes: ['verify-ca', 'verify-full'], ca: true, trust: true },
  h2: { modes: ['verify-ca'], ca: true, trust: true, note: 'The driver of H2 checks the certificate of the server and not its name.' },
  hsqldb: { modes: ['verify-full'], ca: true, trust: true, note: 'The driver of HSQLDB always checks the certificate of the server and its name.' },
  derby: { modes: ['require', 'verify-ca'], ca: true, trust: true, note: 'The driver of Derby does not check the name of the server.' },
  clickhouse: { modes: ['require', 'verify-full'], ca: true, note: 'An encrypted connection needs the HTTPS port of the server, which is 8443 as it comes.' }
});
const MODES = Object.freeze({ off: 'Disabled', require: 'Require', 'verify-ca': 'Verify CA', 'verify-full': 'Full Verification' });

const replaced = (url, from, to) => { if (!from.test(url)) throw fail('SSL is not available for this JDBC URL. Use the default connection type.'); return url.replace(from, to); };
const inQuery = (url, options) => url + (url.includes('?') ? /[?&]$/u.test(url) ? '' : '&' : '?') + new URLSearchParams(options);
const connectData = (host, port, place, mode) => `(DESCRIPTION=(ADDRESS=(PROTOCOL=tcps)(HOST=${host})(PORT=${port}))(CONNECT_DATA=${place})(SECURITY=(SSL_SERVER_DN_MATCH=${mode === 'verify-full' ? 'ON' : 'OFF'})))`;
const oraclePlace = after => {
  const service = /^\/([\p{L}\p{N}_$#.-]+)$/u.exec(after)?.[1], sid = /^:([\p{L}\p{N}_$#.-]+)$/u.exec(after)?.[1];
  if (!service && !sid) throw fail('SSL is not available for this Oracle URL. Use a service name or a SID.');
  return service ? `(SERVICE_NAME=${service})` : `(SID=${sid})`;
};

/** The URL of a driver with these TLS settings: `tls` = { mode, ca, cert, key }, `password` that of the client key. */
function tlsUrl(url, { mode, ca = '', cert = '', key = '' }, password) {
  const server = serverOf(url), engine = server?.engine;
  if (engine === 'postgresql') {
    if (!cert && !key || !/[?&]sslmode=(?:prefer|require|verify-ca|verify-full)(?:&|$)/u.test(url)) return url;
    if (!cert || !key) throw fail('Choose the client certificate file and the client key file together.');
    // The certificates of the Java runtime come with a factory of the driver that knows no certificate of the client.
    if (/[?&]sslfactory=/u.test(url)) throw fail('With a client certificate the driver of PostgreSQL needs the CA file of the server. Choose it, or choose the mode Require.');
    return inQuery(url, { sslcert: cert, sslkey: key, ...(password && { sslpassword: password }) });
  }
  if (!mode) return url;
  if (engine === 'sqlserver') return mode === 'off' ? replaced(url, /;encrypt=true;trustServerCertificate=(?:true|false)/iu, ';encrypt=false;trustServerCertificate=false') : url;
  if (mode === 'off') return url;
  if (engine === 'h2') return replaced(url, /^jdbc:h2:tcp:/iu, 'jdbc:h2:ssl:');
  if (engine === 'hsqldb') return replaced(url, /^jdbc:hsqldb:hsql:/iu, 'jdbc:hsqldb:hsqls:');
  if (engine === 'derby') return `${url};ssl=${mode === 'require' ? 'basic' : 'peerAuthentication'}`;
  if (engine === 'oracle') return `jdbc:oracle:thin:@${connectData(server.host, server.port, oraclePlace(server.after), mode)}`;
  if (engine === 'clickhouse' || engine === 'ch') return inQuery(url, { ssl: 'true', ...(mode === 'require' ? { sslmode: 'none' } : ca && { sslrootcert: ca }) });
  throw fail('SSL is set in the URL of this data source.');
}

/** What is wrong with TLS settings, as a sentence, or undefined. */
function tlsProblem(engine, { mode = '', ca = '', cert = '', key = '', serverName = '' }) {
  const known = ENGINES[engine];
  for (const [file, name] of [[ca, 'CA file'], [cert, 'client certificate file'], [key, 'client key file']]) if (file && !certificateFile(file)) return `Enter the whole path of the ${name} on this computer.`;
  if (!known) return mode || ca || cert || key ? 'This engine has no SSL settings here.' : undefined;
  if (!known.own && mode && !known.modes.includes(mode)) return 'Choose a mode of the list for SSL.';
  if (serverName && (engine !== 'mysql' || !dnsName(serverName))) return 'Enter the DNS name that is on the certificate of the server.';
  if ((cert || key) && !known.certificate) return 'The driver of this engine takes no client certificate as a file.';
  if (Boolean(cert) !== Boolean(key)) return 'Choose the client certificate file and the client key file together.';
  return undefined;
}

// --- the folder of a driver process ---

const text = value => { const bytes = Buffer.from(value, 'utf8'), size = Buffer.alloc(2); size.writeUInt16BE(bytes.length); return Buffer.concat([size, bytes]); };
const integer = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value >>> 0); return bytes; };

/** The certificates of a CA file, PEM or DER. */
async function certificatesOf(file) {
  let bytes;
  try {
    const { size } = await fs.stat(file);
    if (size > 2 * 1024 * 1024) throw Error('too large');
    bytes = await fs.readFile(file);
  } catch { throw fail(`The CA file ${path.basename(file)} of the data source could not be read.`); }
  const blocks = bytes.toString('latin1').match(/-----BEGIN (?:TRUSTED )?CERTIFICATE-----[^-]+-----END (?:TRUSTED )?CERTIFICATE-----/gu);
  try { return (blocks ?? [bytes]).slice(0, 500).map(block => new X509Certificate(block).raw); }
  catch { throw fail(`The CA file ${path.basename(file)} of the data source holds no certificate that can be read.`); }
}
/** A trust store of Java (JKS, version 2) of certificates. They are no secret, and Java reads such a file without its password. */
function trustStore(certificates) {
  const body = Buffer.concat([integer(0xfeedfeed), integer(2), integer(certificates.length),
    ...certificates.flatMap((certificate, index) => [integer(2), text(`ca-${index}`), Buffer.alloc(8), text('X.509'), integer(certificate.length), certificate])]);
  return Buffer.concat([body, createHash('sha1').update(Buffer.from('changeit', 'utf16le').swap16()).update('Mighty Aphrodite', 'utf8').update(body).digest()]);
}

/**
 * Writes what the Java of a driver reads into the folder of its process, and gives back the options for it. `alias` is the name of a server that is
 * reached through a tunnel: Java looks it up in a file of ours, where it is this computer, so the driver connects to the tunnel under the name of the
 * server and checks its certificate against that name. Java then looks up nothing else, therefore the names of this computer are in it too.
 */
async function stageJava(folder, { alias, ca }) {
  const options = [];
  if (alias) {
    const names = new Set(['localhost', os.hostname().toLowerCase(), alias.toLowerCase()].filter(name => /^[a-z0-9][a-z0-9._-]*$/u.test(name)));
    await fs.writeFile(path.join(folder, 'hosts'), `127.0.0.1 ${[...names].join(' ')}\n`, { mode: 0o600 });
    options.push('-Djdk.net.hosts.file=hosts');
  }
  if (ca) {
    await fs.writeFile(path.join(folder, 'trust.jks'), trustStore(await certificatesOf(ca)), { mode: 0o600 });
    options.push('-Djavax.net.ssl.trustStore=trust.jks', '-Djavax.net.ssl.trustStoreType=JKS');
  }
  return options;
}

module.exports = { ENGINES, LOCAL, MODES, certificatesOf, serverOf, stageJava, tlsProblem, tlsUrl, trustStore, withServer };
