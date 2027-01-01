'use strict';

const net = require('node:net');
const { DEFAULTS, readNetwork } = require('./source-network');
const { ENGINES, LOCAL, MODES, serverOf } = require('./source-tls');
const { thisComputer } = require('./server-host');

/**
 * The page SSH/SSL of the data source window (docs/desktop-05780-ssh-tunnels.md): one form for every engine, whatever keeps its settings. PostgreSQL and
 * CockroachDB have their mode and CA file in the profile, SQL Server whether it trusts the certificate, and MySQL may have both from its older form.
 */
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });
const keyOf = engine => ['mysql', 'mariadb', 'mysql-family'].includes(engine) ? 'mysql' : engine;
const NETWORKED = new Set([...Object.keys(ENGINES), 'firebird', 'custom-jdbc']);
const OWN_MODE = { postgresql: 'postgresqlTls', cockroach: 'tlsMode' };
/** The value of the list of SSH configurations that stands for the tunnel in the profile of a MySQL source, which the page of a browser makes. */
const OLDER = 'profile';
const NOTES = { firebird: 'The driver of Firebird has no SSL. It encrypts the connection in a way of its own if the server wants it.', 'custom-jdbc': 'The driver of this data source is your own: SSL is set in its JDBC URL.' };
const FIXED = 'This data source has older SSL settings that this page cannot show: a Java truststore, a PKCS#12 identity, or a sign-in of a cloud. They stay in use. Clear Use SSL to drop them and to choose others here.';
const clone = value => structuredClone(value);
/** The mode a source gets when SSL is switched on: the one that checks the most. */
const safest = engine => ENGINES[engine].modes.at(-1);

function createNetworkPage({ network, configurations, rows = () => [] }) {
  // { settings, keyPassword, keyPasswordFrom } by data source. The password of the client key never goes back to the window.
  const drafts = new Map();
  const settingsOf = row => drafts.get(row.profile.id)?.settings ?? (row.created ? clone(DEFAULTS) : network.get(row.profile.id));
  function draftOf(row) {
    const { id } = row.profile;
    if (!drafts.has(id)) drafts.set(id, { settings: clone(settingsOf(row)) });
    return drafts.get(id);
  }
  const takes = row => Boolean(network && row && NETWORKED.has(keyOf(row.engine)));
  const isLocal = (row, url) => Boolean(row.profile.transport) || ['embedded', 'unix-socket'].includes(row.profile.connectionType) || typeof url === 'string' && LOCAL.test(url);
  const placeOf = (row, url) => keyOf(row.engine) === 'mysql' ? row.profile.host && row.profile.port ? { host: row.profile.host, port: Number(row.profile.port) } : undefined : serverOf(url);
  const olderTls = row => keyOf(row.engine) === 'mysql' && row.profile.tls?.mode === 'verify' ? row.profile.tls : undefined;
  const olderIsMore = ({ profile }) => ['serverTrust', 'clientIdentity'].some(key => profile.tls?.[key]) ||
    ['aws-rds-iam', 'azure-mysql-entra'].includes(profile.auth?.kind);

  /** The SSL of a source as the page shows it: { on, mode, ca, cert, key }. */
  function tlsOf(row) {
    const { tls } = settingsOf(row), engine = keyOf(row.engine), { profile } = row, own = OWN_MODE[engine];
    if (own) {
      const mode = profile[own] || 'loopback', on = mode !== 'loopback' && mode !== 'disable';
      return { on, mode: on ? mode : safest(engine), ca: profile.ca || '', cert: tls.cert, key: tls.key };
    }
    if (engine === 'sqlserver') return { on: tls.mode !== 'off', mode: profile.trustServerCertificate === true ? 'require' : 'verify-full', ca: tls.ca, cert: '', key: '' };
    const older = !tls.mode && olderTls(row);
    if (older) return { on: true, mode: 'verify-full', ca: older.caPath || '', cert: older.certPath || '', key: older.keyPath || '', serverName: (older.serverName ?? '').toLowerCase() === String(profile.host ?? '').toLowerCase() ? '' : older.serverName ?? '' };
    return { on: Boolean(tls.mode), mode: tls.mode || safest(engine), ca: tls.ca, cert: tls.cert, key: tls.key, serverName: tls.serverName ?? '' };
  }

  /** A server that is entered by its address has no name to check. The page then asks for the one on the certificate. */
  const asksName = (row, { on, mode, serverName }) => keyOf(row.engine) === 'mysql' && on && mode === 'verify-full' && (Boolean(serverName) || net.isIP(row.profile.host ?? '') !== 0);

  /** What the page gets. `url` is the JDBC URL of the source, and `urlFields` what the options of that URL decide. */
  function view(row, url, urlFields = []) {
    if (!takes(row)) return undefined;
    if (isLocal(row, url)) return { applies: false };
    const engine = keyOf(row.engine), { tunnel } = settingsOf(row), { profile } = row, known = ENGINES[engine], list = configurations?.rows() ?? [], own = OWN_MODE[engine];
    const older = !tunnel.on && profile.ssh ? `${profile.ssh.user}@${profile.ssh.host}:${profile.ssh.port ?? 22} (older settings)` : undefined;
    const isKept = drafts.get(profile.id)?.keyPassword ?? drafts.get(profile.id)?.keyPasswordFrom, hasKept = network.hasKeyPassword(profile.id) && network.get(profile.id).tls.key === settingsOf(row).tls.key;
    const others = other => other.profile.id !== profile.id && takes(other);
    return {
      applies: true,
      tunnel: { on: tunnel.on || Boolean(older), configuration: older ? OLDER : tunnel.configuration, localPort: tunnel.localPort,
        ...(!placeOf(row, url) && { problem: engine === 'sqlserver' && profile.instance ? 'A tunnel leads to one port. Enter the port of the instance instead of its name.' : 'The URL has no host and port for a tunnel.' }) },
      configurations: [...older ? [{ id: OLDER, label: older }] : [], ...list.map(({ id, label }) => ({ id, label })),
        ...tunnel.configuration && !list.some(({ id }) => id === tunnel.configuration) ? [{ id: tunnel.configuration, label: 'Removed SSH configuration' }] : []],
      ...known ? { tls: { ...tlsOf(row), serverName: asksName(row, tlsOf(row)) ? tlsOf(row).serverName : undefined, hasKeyPassword: isKept === undefined ? hasKept : Boolean(isKept),
        modes: [...known.modes.filter(mode => mode !== 'off'), ...own && tlsOf(row).on && !known.modes.includes(profile[own]) ? [profile[own]] : []].map(value => ({ value, label: MODES[value] ?? value })),
        takesCertificate: known.certificate === true,
        fixed: olderTls(row) && !settingsOf(row).tls.mode && olderIsMore(row) ? ['mode', 'ca', 'cert', 'key'] : own ? [...urlFields.includes(own) ? ['on', 'mode'] : [], ...urlFields.includes('ca') ? ['ca'] : []] : [],
        note: olderTls(row) && !settingsOf(row).tls.mode && olderIsMore(row) ? FIXED : urlFields.length && own ? 'The JDBC URL on General sets what cannot be changed here.' : known.note } } : { note: NOTES[engine] },
      copies: rows().filter(others).flatMap(other => {
        const from = settingsOf(other), tls = ENGINES[keyOf(other.engine)] && tlsOf(other);
        const hasTunnel = Boolean(from.tunnel.configuration), hasTls = Boolean(tls && (tls.ca || tls.cert || tls.on && keyOf(other.engine) !== 'sqlserver'));
        return hasTunnel || hasTls ? [{ id: other.profile.id, name: other.profile.name, tunnel: hasTunnel, tls: hasTls }] : [];
      })
    };
  }

  /** Takes a change of the page into the draft, and gives back what of it belongs to the profile. */
  function edit(row, { tunnel, tls, copy } = {}) {
    if (!takes(row)) throw fail('This data source has no SSH and SSL settings.');
    if (copy) {
      const other = rows().find(item => item.profile.id === copy.id);
      if (!other || !takes(other)) throw fail('Choose a data source to copy from.');
      if (copy.part === 'tunnel') tunnel = clone(settingsOf(other).tunnel);
      else {
        const from = tlsOf(other), { modes, certificate } = ENGINES[keyOf(row.engine)] ?? { modes: [] };
        tls = { on: true, ca: from.ca, ...modes.includes(from.mode) && { mode: from.mode }, ...certificate && { cert: from.cert, key: from.key } };
        if (certificate && from.key) { const draft = drafts.get(other.profile.id); Object.assign(draftOf(row), draft?.keyPassword !== undefined ? { keyPassword: draft.keyPassword, keyPasswordFrom: undefined } : { keyPassword: undefined, keyPasswordFrom: draft?.keyPasswordFrom ?? other.profile.id }); }
      }
    }
    const engine = keyOf(row.engine), { profile } = row, patch = {};
    if (tunnel) {
      const { localPort } = tunnel, next = { ...settingsOf(row).tunnel };
      if (localPort !== undefined && (!Number.isInteger(localPort) || localPort < 0 || localPort > 65535)) throw fail('Enter a local port from 1 to 65535, or leave it dynamic.');
      // The tunnel of the older form goes when another one is chosen or it is switched off.
      if (profile.ssh && tunnel.configuration !== OLDER && (tunnel.on === false || tunnel.configuration)) patch.ssh = null;
      const { settings } = draftOf(row);
      settings.tunnel = readNetwork({ tunnel: { ...next, ...tunnel, ...tunnel.configuration === OLDER && { on: false, configuration: '' }, ...patch.ssh === null && tunnel.configuration && { on: true } } }).tunnel;
    }
    if (tls) {
      const known = ENGINES[engine];
      if (!known) throw fail('This engine has no SSL settings here.');
      if (tls.on !== false && olderTls(row) && !settingsOf(row).tls.mode && olderIsMore(row)) throw fail(FIXED);
      const was = tlsOf(row), next = { serverName: '', ...was, ...Object.fromEntries(['on', 'mode', 'ca', 'cert', 'key', 'serverName'].filter(key => tls[key] !== undefined).map(key => [key, tls[key]])) };
      if (typeof next.on !== 'boolean' || next.mode !== was.mode && !known.modes.includes(next.mode) || ['ca', 'cert', 'key', 'serverName'].some(key => typeof next[key] !== 'string')) throw fail('Choose the SSL settings again.');
      const draft = draftOf(row), kept = draft.settings.tls, own = OWN_MODE[engine], files = { cert: next.cert.trim(), key: next.key.trim() };
      if (tls.keyPassword !== undefined) Object.assign(draft, { keyPassword: String(tls.keyPassword), keyPasswordFrom: undefined });
      if (own) {
        // Without SSL nothing is chosen for this computer, so that another host asks again.
        if (tls.on !== undefined || tls.mode !== undefined) patch[own] = next.on ? next.mode : thisComputer(profile.host) ? 'loopback' : 'disable';
        if (tls.ca !== undefined) patch.ca = next.ca.trim();
        Object.assign(kept, files);
      } else if (engine === 'sqlserver') {
        if (tls.mode !== undefined || tls.on !== undefined) patch.trustServerCertificate = next.mode === 'require';
        Object.assign(kept, { mode: next.on ? '' : 'off', ca: next.ca.trim() });
      } else {
        Object.assign(kept, { mode: next.on ? next.mode : '', ca: next.ca.trim(), ...files });
        if (engine === 'mysql' && next.serverName.trim()) kept.serverName = next.serverName.trim(); else delete kept.serverName;
        if (olderTls(row)) patch.tls = { mode: 'disabled' };
      }
    }
    return patch;
  }
  /** The password of the client key that goes with the draft. Undefined is the kept one. */
  async function keyPasswordOf(row) {
    const draft = drafts.get(row.profile.id);
    return draft?.keyPassword ?? (draft?.keyPasswordFrom ? await network.keyPassword(draft.keyPasswordFrom) : undefined);
  }
  return {
    takes, view, edit, settingsOf,
    clear: () => drafts.clear(),
    drop: id => drafts.delete(id),
    has: id => drafts.has(id),
    /** A copy of a source goes the same way. */
    duplicate(source, id) {
      if (!takes(source)) return;
      const { accepted: _answer, ...settings } = clone(settingsOf(source)), draft = drafts.get(source.profile.id);
      if (JSON.stringify(settings) === JSON.stringify(DEFAULTS)) return;
      drafts.set(id, { settings, ...draft?.keyPassword !== undefined ? { keyPassword: draft.keyPassword } : settings.tls.key && { keyPasswordFrom: draft?.keyPasswordFrom ?? source.profile.id } });
    },
    /** The tunnel protects the connection, so nobody has to choose what stands behind it for another computer. */
    settle(row) {
      const own = OWN_MODE[keyOf(row.engine)];
      if (takes(row) && own && settingsOf(row).tunnel.on && (row.profile[own] || 'loopback') === 'loopback' && !thisComputer(row.profile.host)) row.profile[own] = 'disable';
    },
    /** Throws a sentence for what is missing, before anything is kept. */
    check(row) {
      if (!takes(row) || !drafts.has(row.profile.id)) return;
      network.check(settingsOf(row), keyOf(row.engine));
      const tls = ENGINES[keyOf(row.engine)] && !isLocal(row) ? tlsOf(row) : {};
      if (asksName(row, tls) && !tls.serverName) throw fail('Full Verification needs a name to check. Enter the Certificate DNS name on the SSH/SSL page, or choose the mode Verify CA.');
    },
    /** Runs what connects with the settings of the page. */
    async trying(row, work) {
      if (!takes(row)) return work();
      return network.trying(row.profile.id, { settings: settingsOf(row), keyPassword: await keyPasswordOf(row), isSaved: !row.created,
        onAccepted: accepted => { if (row.created || drafts.has(row.profile.id)) draftOf(row).settings.accepted = accepted; } }, work);
    },
    /** Keeps the settings of a source that was just saved as `id`. Tells whether its connections would be other ones now. */
    async keep(row, id) {
      const draft = drafts.get(row.profile.id);
      if (!draft || !takes(row)) return false;
      const isChanged = await network.set(id, draft.settings, { engine: keyOf(row.engine), keyPassword: await keyPasswordOf(row) });
      drafts.delete(row.profile.id);
      return isChanged;
    }
  };
}

module.exports = { OLDER, createNetworkPage, safest };
