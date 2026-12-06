'use strict';

const crypto = require('node:crypto');
const yauzl = require('yauzl');
const { SaxesParser } = require('saxes');
const { parseMysqlJdbcEndpoint } = require('./db/mysql-jdbc-endpoint');

const MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
const MAX_XML_BYTES = 1024 * 1024;
const MAX_ENTRIES = 2048;
const MAX_SOURCES = 32;
const MAX_DRIVERS = 32;
const sourcePath = /^(?:options\/)?(?:dataSources|globalDataSources)\.xml$/iu;
const driverPath = /^(?:(?:options\/)?databaseDrivers\.xml|(?:jdbc-drivers|drivers)\/[^/]+\.xml)$/iu;
const driverAssetPath = /^(?:jdbc-drivers|drivers)\//iu;
const unsafeValue = /(?:[?;&](?:password|passwd|pwd|token|secret|api[_-]?key|user)=|:\/\/[^/\s@:]+:[^/\s@]+@|(?:password|passwd|pwd|token|secret|api[_-]?key)\s*[:=]\s*\S+|-----BEGIN [A-Z ]*PRIVATE KEY-----)/iu;
const externalUrl = /\b(?:https?|file|ftp):\/\//iu;
const privateField = /(?:password|passwd|pwd|token|credential|private.?key|api.?key|ssh|ssl|auth)/iu;
const decoder = new TextDecoder('utf-8', { fatal: true });
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const crcTable = Uint32Array.from({ length: 256 }, (_, initial) => {
  let crc = initial;
  for (let index = 0; index < 8; index++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  return crc >>> 0;
});
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function safeName(name) {
  return typeof name === 'string' && name.length <= 1024 && !name.includes('\\') &&
    !name.startsWith('/') && !/^[A-Za-z]:/u.test(name) && !/[\x00-\x1f\x7f]/u.test(name) &&
    name.split('/').every((segment, index, parts) => segment ||
      index === parts.length - 1 && name.endsWith('/')) &&
    name.split('/').every(segment => segment !== '.' && segment !== '..');
}

function readSelectedEntries(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_ARCHIVE_BYTES) {
    throw Error('Choose a settings ZIP up to 16 MiB.');
  }
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, strictFileNames: true,
      validateEntrySizes: true }, (openError, zip) => {
      if (openError) return reject(Error('Choose a valid settings ZIP.'));
      let finished = false, count = 0, expanded = 0;
      const names = new Set(), selected = new Map();
      const fail = error => {
        if (finished) return;
        finished = true;
        zip.close();
        reject(error);
      };
      zip.on('error', () => fail(Error('The settings ZIP is damaged.')));
      zip.on('entry', entry => {
        try {
          const name = entry.fileName, key = name.toLowerCase();
          const mode = (entry.externalFileAttributes >>> 16) & 0xF000;
          if (++count > MAX_ENTRIES || !safeName(name) || names.has(key) ||
              entry.generalPurposeBitFlag & 1 || ![0, 8].includes(entry.compressionMethod) ||
              ![0, 0x8000, 0x4000].includes(mode) ||
              mode === 0x8000 && name.endsWith('/') ||
              mode === 0x4000 && !name.endsWith('/')) {
            throw Error('The settings ZIP has unsafe or duplicate entries.');
          }
          names.add(key);
          expanded += entry.uncompressedSize;
          if (expanded > MAX_EXPANDED_BYTES) throw Error('The settings ZIP expands beyond 32 MiB.');
          const kind = sourcePath.test(name) ? 'global-data-sources'
            : driverPath.test(name) ? 'drivers'
              : driverAssetPath.test(name) ? 'unsupported-driver-file' : null;
          if (!kind || name.endsWith('/')) { zip.readEntry(); return; }
          if (kind === 'unsupported-driver-file') {
            selected.set(name, { kind, bytes: null });
            zip.readEntry();
            return;
          }
          if (entry.uncompressedSize > MAX_XML_BYTES) {
            throw Error('A database settings XML file exceeds 1 MiB.');
          }
          zip.openReadStream(entry, (streamError, stream) => {
            if (streamError) return fail(Error('A database settings XML file is damaged.'));
            const chunks = [];
            let size = 0;
            stream.on('error', () => fail(Error('A database settings XML file is damaged.')));
            stream.on('data', chunk => {
              size += chunk.length;
              if (size > MAX_XML_BYTES) return fail(Error('A database settings XML file exceeds 1 MiB.'));
              chunks.push(chunk);
            });
            stream.on('end', () => {
              if (finished) return;
              const payload = Buffer.concat(chunks);
              if (payload.length !== entry.uncompressedSize || crc32(payload) !== entry.crc32) {
                return fail(Error('A database settings XML file failed ZIP validation.'));
              }
              selected.set(name, { kind, bytes: payload });
              zip.readEntry();
            });
          });
        } catch (error) { fail(error); }
      });
      zip.on('end', () => {
        if (finished) return;
        finished = true;
        resolve(selected);
      });
      zip.readEntry();
    });
  });
}

function parseXml(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_XML_BYTES) {
    throw Error('Database settings XML must be UTF-8 and no larger than 1 MiB.');
  }
  let xml;
  try { xml = decoder.decode(bytes); }
  catch { throw Error('Database settings XML must be UTF-8.'); }
  if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(xml)) {
    throw Error('Database settings XML cannot contain external entities.');
  }
  const parser = new SaxesParser({ xmlns: false });
  const stack = [];
  let root, count = 0;
  parser.on('doctype', () => { throw Error('Database settings XML cannot contain a document type.'); });
  parser.on('error', () => { throw Error('Database settings XML is not well formed.'); });
  parser.on('opentag', tag => {
    if (++count > 5000 || stack.length > 16) throw Error('Database settings XML is too complex.');
    if (tag.name.includes(':') || Object.keys(tag.attributes).some(name =>
      name.includes(':') || /^xmlns$/iu.test(name))) {
      throw Error('Namespaced database settings XML needs separate review.');
    }
    const node = { name: tag.name, attrs: tag.attributes, text: '', children: [] };
    if (stack.length) stack.at(-1).children.push(node);
    else if (root) throw Error('Database settings XML has multiple roots.');
    else root = node;
    stack.push(node);
  });
  parser.on('text', value => { if (stack.length) stack.at(-1).text += value; });
  parser.on('cdata', value => { if (stack.length) stack.at(-1).text += value; });
  parser.on('closetag', () => { stack.pop(); });
  try { parser.write(xml).close(); }
  catch (error) {
    if (/Database settings XML/.test(error.message)) throw error;
    throw Error('Database settings XML is not well formed.');
  }
  if (!root) throw Error('Database settings XML is empty.');
  return root;
}

function children(node, name) { return node?.children.filter(item => item.name === name) || []; }
function single(node, name) {
  const found = children(node, name);
  if (found.length !== 1) throw Error('Database settings XML has ambiguous required fields.');
  return found[0];
}
function plainText(node, name, maximum, optional = false) {
  const found = children(node, name);
  if (found.length > 1 || !optional && !found.length) {
    throw Error('Database settings XML has ambiguous required fields.');
  }
  if (!found.length) return '';
  const value = found[0].text.trim();
  if (found[0].children.length || Object.keys(found[0].attrs).length || value.length > maximum ||
      /[\x00-\x1f\x7f]/u.test(value) || unsafeValue.test(value)) {
    throw Error('Database settings XML contains unsupported or private fields.');
  }
  return value;
}
function inspectPrivate(node) {
  if (privateField.test(node.name) && node.name !== 'secret-storage') {
    throw Error('Database settings XML contains credential or tunnel fields.');
  }
  if (node.name === 'secret-storage' && !['master_key', 'memory', ''].includes(node.text.trim())) {
    throw Error('Database settings XML contains an unknown secret reference.');
  }
  if (unsafeValue.test(node.text)) throw Error('Database settings XML contains credentials.');
  if (externalUrl.test(node.text)) throw Error('Database settings XML contains external URLs.');
  for (const [name, value] of Object.entries(node.attrs)) {
    if (privateField.test(name) || unsafeValue.test(value)) {
      throw Error('Database settings XML contains credential or tunnel fields.');
    }
    if (externalUrl.test(value)) throw Error('Database settings XML contains external URLs.');
  }
  for (const child of node.children) inspectPrivate(child);
}
function validName(value, maximum) {
  return typeof value === 'string' && value.trim() === value && value.length > 0 &&
    value.length <= maximum && !/[\x00-\x1f\x7f]/u.test(value);
}
function providerForRef(ref) {
  if (/^mysql(?:\.8)?$/iu.test(ref)) return 'mysql';
  if (/^mariadb(?:\.\d+)?$/iu.test(ref)) return 'mariadb';
  return null;
}
function classFor(provider) {
  return provider === 'mysql' ? 'com.mysql.cj.jdbc.Driver' : 'org.mariadb.jdbc.Driver';
}

function parseGlobalDataSourcesXml(bytes) {
  const root = parseXml(bytes);
  inspectPrivate(root);
  if (root.name !== 'application' || Object.keys(root.attrs).length ||
      root.children.length !== 1) {
    throw Error('Only application-level global data source XML is supported.');
  }
  const component = single(root, 'component');
  if (component.attrs.name !== 'DataSourceManagerImpl' ||
      Object.keys(component.attrs).some(name => !['name', 'format', 'multifile-model'].includes(name))) {
    throw Error('The global data source component is not recognized.');
  }
  const sources = [], unsupported = [];
  if (component.children.length > MAX_SOURCES) throw Error('Review at most 32 global data sources.');
  const usedNames = new Set();
  for (const source of component.children) {
    if (source.name !== 'data-source') {
      unsupported.push({ component: 'global-data-sources', code: 'source-entry',
        reason: 'Unrecognized global source entry' });
      continue;
    }
    if (Object.keys(source.attrs).some(name => !['source', 'name', 'group', 'uuid'].includes(name)) ||
        source.attrs.source !== 'GLOBAL' || !validName(source.attrs.name, 120) ||
        source.attrs.group !== undefined && source.attrs.group !== '' && !validName(source.attrs.group, 80)) {
      unsupported.push({ component: 'global-data-sources', code: 'source-scope', reason: 'Unsupported source identity or scope' });
      continue;
    }
    const key = JSON.stringify([source.attrs.group || '', source.attrs.name].map(item => item.normalize('NFC').toLowerCase()));
    if (usedNames.has(key)) throw Error('The settings ZIP contains duplicate global data source names.');
    usedNames.add(key);
    const allowed = new Set(['driver-ref', 'jdbc-driver', 'jdbc-url', 'user-name',
      'database-info', 'case-sensitivity', 'synchronize', 'schema-mapping', 'working-dir', 'secret-storage']);
    if (source.children.some(child => !allowed.has(child.name))) {
      unsupported.push({ component: 'global-data-sources', code: 'source-options', reason: 'Unsupported connection options' });
      continue;
    }
    let ref, url, user, driverClass, endpoint;
    try {
      ref = plainText(source, 'driver-ref', 80);
      url = plainText(source, 'jdbc-url', 512);
      user = plainText(source, 'user-name', 128, true);
      driverClass = plainText(source, 'jdbc-driver', 160, true);
      const provider = providerForRef(ref);
      if (!provider || driverClass && driverClass !== classFor(provider)) throw Error('provider');
      endpoint = parseMysqlJdbcEndpoint(url, provider);
      if (user && !validName(user, 128)) throw Error('user');
    } catch {
      unsupported.push({ component: 'global-data-sources', code: 'source-provider',
        reason: 'Only credential-free MySQL/MariaDB TCP profiles are supported' });
      continue;
    }
    sources.push({ name: source.attrs.name, group: source.attrs.group || '',
      provider: endpoint.provider, host: endpoint.host, port: endpoint.port,
      database: endpoint.database, user, driverRef: ref,
      driverClass: driverClass || classFor(endpoint.provider),
      ignoredSettings: source.children.map(child => child.name).filter(name =>
        ['database-info', 'case-sensitivity', 'synchronize', 'schema-mapping',
          'working-dir', 'secret-storage'].includes(name)) });
  }
  return { sources, unsupported };
}

function parseDriverMetadataXml(bytes) {
  const root = parseXml(bytes);
  inspectPrivate(root);
  if (root.name !== 'application' || Object.keys(root.attrs).length || root.children.length !== 1) {
    throw Error('Only application-level driver metadata XML is supported.');
  }
  const component = single(root, 'component');
  if (!['DatabaseDriverManager', 'DatabaseDriverManagerImpl'].includes(component.attrs.name) ||
      Object.keys(component.attrs).some(name => name !== 'name')) {
    throw Error('The database driver component is not recognized.');
  }
  if (component.children.length > MAX_DRIVERS) throw Error('Review at most 32 driver metadata entries.');
  const drivers = [], unsupported = [];
  const ids = new Set();
  for (const row of component.children) {
    if (row.name !== 'driver' ||
        Object.keys(row.attrs).some(name => !['id', 'name', 'class'].includes(name)) ||
        row.children.some(child => child.name !== 'jdbc-driver')) {
      unsupported.push({ component: 'drivers', code: 'driver-options', reason: 'Custom driver files or options are not imported' });
      continue;
    }
    const ref = row.attrs.id, provider = providerForRef(ref || '');
    if (!provider || !validName(row.attrs.name, 120)) {
      unsupported.push({ component: 'drivers', code: 'driver-provider',
        reason: 'Only built-in MySQL/MariaDB driver metadata is supported' });
      continue;
    }
    const childClass = children(row, 'jdbc-driver').length === 1
      ? plainText(row, 'jdbc-driver', 160) : '';
    const className = row.attrs.class || childClass;
    if (ids.has(ref.toLowerCase())) throw Error('The driver XML contains duplicate driver identities.');
    if (className !== classFor(provider) || childClass && childClass !== className) {
      unsupported.push({ component: 'drivers', code: 'driver-class',
        reason: 'The driver class or identity needs separate review' });
      continue;
    }
    ids.add(ref.toLowerCase());
    drivers.push({ id: ref, provider, name: row.attrs.name, className });
  }
  return { drivers, unsupported };
}

async function readDataGripZipComponents(bytes) {
  const entries = await readSelectedEntries(bytes);
  const sources = [], drivers = [], unsupported = [];
  const sourceEntries = [...entries].filter(([, item]) => item.kind === 'global-data-sources');
  if (sourceEntries.length > 1) throw Error('The settings ZIP has ambiguous global data source components.');
  if (sourceEntries.length) {
    try {
      const parsed = parseGlobalDataSourcesXml(sourceEntries[0][1].bytes);
      sources.push(...parsed.sources);
      unsupported.push(...parsed.unsupported);
    } catch (error) {
      if (/credential|private|secret|external entit|external URL|duplicate/i.test(error.message)) throw error;
      unsupported.push({ component: 'global-data-sources', code: 'source-xml',
        reason: 'Global source XML format needs separate review' });
    }
  }
  for (const [, item] of entries) {
    if (item.kind !== 'drivers') continue;
    try {
      const parsed = parseDriverMetadataXml(item.bytes);
      drivers.push(...parsed.drivers);
      unsupported.push(...parsed.unsupported);
    } catch (error) {
      if (/credential|private|secret|external entit|external URL|duplicate/i.test(error.message)) throw error;
      unsupported.push({ component: 'drivers', code: 'driver-xml',
        reason: 'Driver XML format needs separate review' });
    }
  }
  for (const [, item] of entries) {
    if (item.kind === 'unsupported-driver-file') {
      unsupported.push({ component: 'drivers', code: 'driver-artifact',
        reason: 'Driver files inside the ZIP are not extracted or executed' });
    }
  }
  if (drivers.length > MAX_DRIVERS || new Set(drivers.map(item => item.id.toLowerCase())).size !== drivers.length) {
    throw Error('The settings ZIP contains duplicate driver metadata.');
  }
  return { fingerprint: sha(bytes), sources, drivers, unsupported,
    present: { globalDataSources: sourceEntries.length > 0,
      drivers: [...entries.values()].some(item => item.kind === 'drivers' || item.kind === 'unsupported-driver-file') } };
}

module.exports = { parseGlobalDataSourcesXml, parseDriverMetadataXml,
  readDataGripZipComponents };
