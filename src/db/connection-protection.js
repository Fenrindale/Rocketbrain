'use strict';

const { thisComputer } = require('./server-host');

const wrongServer = 'Nothing checks that the right server answers.';

/**
 * What a connection to another computer keeps from others, in the words of the data source window: `level` is 'open' where everybody on the
 * way can read it, 'unchecked' where another computer can answer in the place of the server, 'checked', and 'choose' where the user has
 * not said yet what it may be. Undefined where nothing leaves this computer.
 */
function connectionProtection(engine, profile, { tunnel, tls } = {}) {
  const host = profile?.host;
  if (!host || ['embedded', 'unix-socket'].includes(profile.connectionType) || profile.transport) return undefined;
  if (tunnel?.on || profile.ssh) {
    const behind = connectionProtection(engine, { ...profile, ssh: undefined, ...(thisComputer(host) && { host: 'the database' }) }, { tls });
    return { level: 'checked', text: `Up to the SSH server the connection is encrypted, and the server has to show the key that was accepted.${behind?.level === 'checked' ? ` ${behind.text}` :
      ` From there to ${thisComputer(host) ? 'the database' : host} it is ${behind?.level === 'unchecked' ? 'encrypted as well, but the certificate of the database is not checked' : 'not protected by SSL'}.`}` };
  }
  if (thisComputer(host)) return undefined;
  const mode = engine === 'mysql' || engine === 'mariadb' || engine === 'mysql-family' ? tls?.mode || (profile.tls?.mode === 'verify' ? 'verify-full' : 'off') : tls?.mode;
  if (!['postgresql', 'cockroach', 'sqlserver'].includes(engine) || engine === 'sqlserver' && mode === 'off') {
    const trust = tls?.ca || profile.tls?.caPath ? 'the CA file' : /^m/u.test(engine) ? 'this program' : 'the Java runtime';
    const name = tls?.mode ? tls.serverName : profile.tls?.serverName;
    if (mode === 'verify-full') return { level: 'checked', text: `The connection is encrypted, and ${host} has to show a certificate of ${name && name.toLowerCase() !== host.toLowerCase() ? `the name ${name}` : 'its own name'} that ${trust} vouches for.` };
    if (mode === 'verify-ca') return { level: 'checked', text: `The connection is encrypted, and the certificate of the server is checked with ${trust}, but not whether it belongs to ${host}.` };
    if (mode === 'require') return { level: 'unchecked', text: `The connection is encrypted, but the certificate of the server is not checked. Another computer can answer in the place of ${host}.` };
    if (mode === 'off') return { level: 'open', text: `The connection is not encrypted: others in the network can read what goes to ${host}. ${wrongServer}` };
  }
  if (engine === 'postgresql' || engine === 'cockroach') {
    const mode = engine === 'postgresql' ? profile.postgresqlTls : profile.tlsMode;
    if (mode === 'verify-full') return { level: 'checked', text: `The connection is encrypted, and ${host} has to show a certificate of its own name that ${profile.ca ? 'the CA file' : 'the Java runtime'} vouches for.` };
    if (mode === 'verify-ca') return { level: 'checked', text: `The connection is encrypted, and the certificate of the server is checked with ${profile.ca ? 'the CA file' : 'the certificates of the Java runtime'}, but not whether it belongs to ${host}.` };
    if (mode === 'require') return { level: 'unchecked', text: `The connection is encrypted, but the certificate of the server is not checked${profile.ca ? ', also not with the CA file' : ''}. Another computer can answer in the place of ${host}.` };
    if (mode === 'prefer' || mode === 'allow') return { level: 'open', text: `The connection to ${host} is only encrypted if the server wants it. ${wrongServer}` };
    if (mode === 'disable') return { level: 'open', text: `The connection is not encrypted: others in the network can read what goes to ${host}. ${wrongServer}` };
    return { level: 'choose', text: `${host} is another computer. Choose on the SSH/SSL page whether the connection to it uses SSL.` };
  }
  if (engine === 'sqlserver') return profile.trustServerCertificate === true ?
    { level: 'unchecked', text: `The connection is encrypted, but the certificate of the server is not checked. Another computer can answer in the place of ${host}.` } :
    { level: 'checked', text: `The connection is encrypted, and ${host} has to show a certificate of its own name that ${tls?.ca ? 'the CA file' : 'the Java runtime'} vouches for.` };
  // Firebird and Oracle have an encryption of their own, which the server and the driver agree on without a certificate. That of Firebird is on
  // as the server comes, that of Oracle is not.
  if (engine === 'firebird') return { level: 'open', text: `The connection to ${host} is encrypted unless the server is older than Firebird 3 or its encryption is switched off. ${wrongServer}` };
  if (engine === 'oracle') return { level: 'open', text: `The connection to ${host} is only encrypted if the server wants it. ${wrongServer}` };
  if (['h2', 'hsqldb', 'derby', 'clickhouse'].includes(engine)) {
    return { level: 'open', text: `The connection is not encrypted: others in the network can read what goes to ${host}. ${wrongServer}` };
  }
  return undefined;
}

module.exports = { connectionProtection };
