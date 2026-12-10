'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_LOCALDB_UNAVAILABLE', message);
const validInstance = value => typeof value === 'string' && value.length > 0 && value.length <= 128 &&
  /^[a-z0-9][a-z0-9 ._-]*$/iu.test(value) && value.trim() === value;
const validName = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 120 &&
  !/[\x00-\x1f\x7f]/u.test(value);
const validDatabase = value => typeof value === 'string' && value.length <= 128 &&
  (value === '' || /^[a-z_][a-z0-9_$-]*$/iu.test(value));
const validUser = value => typeof value === 'string' && value.length <= 128 && !/[\x00-\x1f\x7f]/u.test(value);

function normalizeLocalDbDraft(profile) {
  if (!profile || typeof profile.id !== 'string' || !/^[a-f0-9-]{36}$/iu.test(profile.id) ||
      !validName(profile.name) || !['default', 'url-only'].includes(profile.connectionType) ||
      !['user-password', 'windows', 'kerberos', 'no-auth', 'domain'].includes(profile.authMode) ||
      !validUser(profile.user || '') || !validUser(profile.domain || '')) {
    throw fail('Review the LocalDB name, connection type and authentication fields.');
  }
  if (profile.connectionType === 'default' && (!validInstance(profile.instance) || !validDatabase(profile.database)))
    throw fail('Choose a local instance and database. Host and port do not apply to LocalDB.');
  if (profile.connectionType === 'url-only' &&
      (typeof profile.jdbcUrl !== 'string' || profile.jdbcUrl.length > 4096 ||
       !/^jdbc:jtds:sqlserver:\/\/\.\//iu.test(profile.jdbcUrl) ||
       /(?:^|[?;&])(?:password|pwd|user|username)=/iu.test(profile.jdbcUrl) ||
       /[\x00-\x1f\x7f]/u.test(profile.jdbcUrl))) {
    throw fail('Enter a local jTDS URL without credentials. Keep credentials in the separate fields.');
  }
  if (['user-password', 'domain'].includes(profile.authMode) && !profile.user?.trim())
    throw fail('Enter a user for this LocalDB authentication mode.');
  if (profile.authMode === 'domain' && !profile.domain?.trim())
    throw fail('Enter the Windows domain separately from the user.');
  return { id: profile.id, name: profile.name.trim(), connectionType: profile.connectionType,
    instance: profile.connectionType === 'default' ? profile.instance : '',
    database: profile.connectionType === 'default' ? profile.database : '',
    jdbcUrl: profile.connectionType === 'url-only' ? profile.jdbcUrl : '',
    authMode: profile.authMode, user: profile.user || '', domain: profile.domain || '' };
}

function localDbUrlTemplate(profile) {
  if (profile?.connectionType === 'url-only') return profile.jdbcUrl || '';
  // A default URL needs the instance's changing named-pipe token. Showing a
  // generic jTDS URL here would look executable while pointing elsewhere.
  return '';
}

function parseLocalDbInstances(output) {
  if (typeof output !== 'string' || Buffer.byteLength(output) > 32768) throw fail('LocalDB instance listing exceeded its limit.');
  return [...new Set(output.split(/\r?\n/u).map(value => value.trim()).filter(validInstance))].slice(0, 64);
}

async function findLocalDbUtility({ programFiles = process.env.ProgramFiles, readDir = fs.readdir, stat = fs.stat } = {}) {
  if (!programFiles || !path.isAbsolute(programFiles)) return null;
  const root = path.join(programFiles, 'Microsoft SQL Server');
  let versions;
  try { versions = await readDir(root); } catch { return null; }
  for (const version of versions.filter(value => /^\d{2,4}$/u.test(value)).sort((a, b) => Number(b) - Number(a))) {
    const executable = path.join(root, version, 'Tools', 'Binn', 'SqlLocalDB.exe');
    try { if ((await stat(executable)).isFile()) return executable; } catch { /* Try another installed version. */ }
  }
  return null;
}

function executeUtility(executable, args, { launch = spawn, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      ['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP'].includes(name.toUpperCase())));
    const child = launch(executable, args, { shell: false, windowsHide: true, env: environment,
      stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let bytes = 0, stopped = false;
    const timeout = setTimeout(() => { stopped = true; child.kill('SIGKILL'); reject(fail('LocalDB instance discovery timed out.')); }, timeoutMs);
    child.stdout.on('data', chunk => {
      if (stopped) return;
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += data.length;
      if (bytes > 32768) {
        stopped = true; clearTimeout(timeout); child.kill('SIGKILL');
        reject(fail('LocalDB instance listing exceeded its limit.'));
      } else chunks.push(data);
    });
    child.once('error', () => { clearTimeout(timeout); if (!stopped) { stopped = true; reject(fail('LocalDB utility could not start.')); } });
    child.once('close', code => {
      clearTimeout(timeout);
      if (stopped) return;
      stopped = true;
      try { resolve({ exitCode: code, stdout: new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) }); }
      catch { reject(fail('LocalDB instance names use an unsupported output encoding.')); }
    });
  });
}

async function discoverLocalDbInstances({ platform = process.platform, findExecutable = findLocalDbUtility,
  execute = executeUtility } = {}) {
  if (platform !== 'win32') return { available: false, instances: [], reason: 'LocalDB instance discovery requires Windows.' };
  const executable = await findExecutable();
  if (!executable) return { available: false, instances: [], reason: 'SQL Server LocalDB is not installed for this Windows account.' };
  try {
    const result = await execute(executable, ['info']);
    if (result.exitCode !== 0) return { available: false, instances: [], reason: 'SqlLocalDB could not list instances.' };
    return { available: true, instances: parseLocalDbInstances(result.stdout) };
  } catch {
    return { available: false, instances: [], reason: 'SqlLocalDB instance discovery failed.' };
  }
}

function createLocalDbSetupAdapter({ isTrusted = () => true, discover = discoverLocalDbInstances } = {}) {
  const unavailable = () => { throw fail('LocalDB connection is pending a reviewed jTDS named-pipe driver and Windows authentication bridge. No source was saved.'); };
  return { list: () => [], normalize: normalizeLocalDbDraft, test: unavailable, save: unavailable,
    remove: unavailable, async discover() {
      if (!isTrusted()) throw fail('Trust this project before discovering local database instances.');
      return discover();
    } };
}

module.exports = { normalizeLocalDbDraft, localDbUrlTemplate, parseLocalDbInstances,
  findLocalDbUtility, executeUtility, discoverLocalDbInstances, createLocalDbSetupAdapter };
