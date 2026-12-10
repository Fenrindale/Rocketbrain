'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SaxesParser } = require('saxes');
const { normalizeProfile } = require('./connection-profiles');
const { mysqlJdbcEndpointUrl, parseMysqlJdbcEndpoint } = require('./mysql-jdbc-endpoint');

const MAX_XML_BYTES = 1024 * 1024;
const MAX_SOURCES = 32;
const decoder = new TextDecoder('utf-8', { fatal: true });
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_XML' });
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

function xmlDocument(bytes, onTag, onText, onClose) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_XML_BYTES) {
    throw fail('The DataGrip project XML must be a UTF-8 file up to 1 MiB.');
  }
  let source;
  try { source = decoder.decode(bytes); }
  catch { throw fail('The DataGrip project XML is not UTF-8.'); }
  const parser = new SaxesParser({ xmlns: false });
  const stack = [];
  let nodes = 0;
  parser.on('doctype', () => { throw fail('DataGrip project XML cannot contain a document type.'); });
  parser.on('cdata', () => { throw fail('DataGrip project XML cannot contain CDATA.'); });
  parser.on('error', () => { throw fail('The DataGrip project XML is not well formed.'); });
  parser.on('opentag', tag => {
    if (++nodes > 20000 || stack.length >= 48 || Object.keys(tag.attributes).length > 48) {
      throw fail('The DataGrip project XML exceeds the supported limits.');
    }
    onTag?.(tag, stack);
    stack.push(tag.name);
  });
  parser.on('text', value => onText?.(value, stack));
  parser.on('closetag', tag => {
    onClose?.(tag, stack);
    stack.pop();
  });
  parser.write(source).close();
}

function parseDataSources(bytes, { clipboard = false } = {}) {
  const rows = [];
  const identifiers = new Set();
  let skipped = 0, foundComponent = false, inSourcesComponent = false, root;
  let current, field = null, fieldText = '';
  const sourceLevel = clipboard ? 0 : 2;
  const fields = new Set(['driver-ref', 'jdbc-driver', 'jdbc-url', 'user-name']);
  const settingsRequiringEmptyValue = new Set(['schema-mapping', 'working-dir']);
  const supportedChildren = new Set(['database-info', 'case-sensitivity', 'driver-ref',
    'synchronize', 'jdbc-driver', 'jdbc-url', 'secret-storage', 'user-name',
    'schema-mapping', 'working-dir']);
  xmlDocument(bytes, (tag, stack) => {
    if (!stack.length) {
      root = tag.name;
      if (root !== (clipboard ? 'data-source' : 'project')) {
        throw fail(clipboard ? 'Copy a DataGrip data source XML snippet.' :
          'Choose a DataGrip project dataSources.xml file.');
      }
      if (clipboard) { foundComponent = true; inSourcesComponent = true; }
    }
    if (field && stack.length >= sourceLevel + 2) {
      throw fail('A DataGrip data source field has an unsupported nested element.');
    }
    if (current && stack.length > sourceLevel + 1 &&
        settingsRequiringEmptyValue.has(stack[sourceLevel + 1])) {
      current.unsupported = true;
    }
    if (stack.length === 1 && tag.name === 'component' &&
        tag.attributes.name === 'DataSourceManagerImpl') {
      foundComponent = true;
      inSourcesComponent = true;
    }
    if (inSourcesComponent && stack.length === sourceLevel && tag.name === 'data-source') {
      if (rows.length + skipped >= MAX_SOURCES) {
        throw fail('The DataGrip project has too many data sources to import.');
      }
      current = { attrs: tag.attributes, fields: {}, unsupported: false };
    } else if (current && stack.length === sourceLevel + 1 && tag.name && fields.has(tag.name)) {
      if (Object.hasOwn(current.fields, tag.name)) {
        throw fail('The DataGrip data source has duplicate connection fields.');
      }
      if (Object.keys(tag.attributes).length) current.unsupported = true;
      field = tag.name;
      fieldText = '';
    } else if (current && stack.length === sourceLevel + 1 &&
        settingsRequiringEmptyValue.has(tag.name) && Object.keys(tag.attributes).length) {
      current.unsupported = true;
    } else if (current && stack.length === sourceLevel + 1 && !supportedChildren.has(tag.name)) {
      current.unsupported = true;
    }
  }, (value, stack) => {
    // DataGrip writes $ProjectFileDir$ as the default working directory of a new data source.
    if (current && stack.length === sourceLevel + 2 &&
        settingsRequiringEmptyValue.has(stack[sourceLevel + 1]) && value.trim() &&
        !(stack[sourceLevel + 1] === 'working-dir' && value.trim() === '$ProjectFileDir$')) {
      current.unsupported = true;
    }
    if (field && stack.length === sourceLevel + 2) {
      fieldText += value;
      if (fieldText.length > 2048) throw fail('A DataGrip data source field exceeds the supported limit.');
    }
  }, (tag, stack) => {
    if (current && field && stack.length === sourceLevel + 2 && tag.name === field) {
      current.fields[field] = fieldText.trim();
      field = null; fieldText = '';
    }
    if (current && stack.length === sourceLevel + 1 && tag.name === 'data-source') {
      const { attrs, fields: values, unsupported } = current;
      current = null;
      const id = typeof attrs.uuid === 'string' ? attrs.uuid.toLowerCase() : '';
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(id) ||
          identifiers.has(id)) throw fail('The DataGrip project has invalid or duplicate data source identities.');
      identifiers.add(id);
      if (unsupported || Object.keys(attrs).some(key =>
        !['source', 'name', 'group', 'uuid'].includes(key)) ||
          attrs.source !== 'LOCAL' || typeof attrs.name !== 'string' || !attrs.name.trim() ||
          attrs.name.length > 120 || typeof values['jdbc-url'] !== 'string') {
        skipped++; return;
      }
      let endpoint;
      try { endpoint = parseMysqlJdbcEndpoint(values['jdbc-url']); }
      catch { skipped++; return; }
      const driver = String(values['driver-ref'] || '').toLowerCase();
      const expectedDriver = endpoint.provider === 'mysql' ? 'mysql.8' : 'mariadb';
      const expectedClass = endpoint.provider === 'mysql'
        ? 'com.mysql.cj.jdbc.Driver' : 'org.mariadb.jdbc.Driver';
      if (driver !== expectedDriver ||
          values['jdbc-driver'] !== undefined && values['jdbc-driver'] !== expectedClass) {
        skipped++; return;
      }
      try {
        rows.push(normalizeProfile({ id, name: attrs.name, group: attrs.group || '',
          // A data source saved before its user was entered has no user-name. Import it unconfigured.
          host: endpoint.host, port: endpoint.port, user: values['user-name'] || '',
          database: endpoint.database, provider: endpoint.provider,
          tls: { mode: 'disabled' } }, { allowUnconfigured: true }));
      } catch { skipped++; }
    }
    if (stack.length === 2 && tag.name === 'component') inSourcesComponent = false;
  });
  if (!foundComponent) throw fail('The DataGrip data source XML has an unsupported project structure.');
  return { profiles: rows, skipped, sourceHash: createHash('sha256').update(bytes).digest('hex') };
}

// Accepts the same credential-free LOCAL XML subset as project dataSources.xml, as one root element.
function parseDataSourceSnippet(value) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value, 'utf8') > 256 * 1024) {
    throw fail('Copy one DataGrip data source XML snippet (up to 256 KiB).');
  }
  const result = parseDataSources(Buffer.from(value, 'utf8'), { clipboard: true });
  if (result.profiles.length !== 1 || result.skipped) {
    throw fail('The copied data source must be a supported, local MySQL or MariaDB connection.');
  }
  return result.profiles[0];
}

function xmlText(value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.codePointAt(index);
    if (code > 0xffff) index++;
    if (!(code === 9 || code === 10 || code === 13 ||
      code >= 0x20 && code <= 0xd7ff || code >= 0xe000 && code <= 0xfffd ||
      code >= 0x10000 && code <= 0x10ffff)) {
      throw fail('A data source field contains a character that XML cannot represent.');
    }
  }
  return value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;').replace(/'/gu, '&apos;');
}

// Export only fields that this parser can restore without changing connection behavior.
function serializeDataSourceSnippet(row) {
  const profile = row?.profile;
  if (!profile || row.scope !== undefined && !['project', 'global'].includes(row.scope) ||
      row.id !== undefined && row.id !== profile.id ||
      !['mysql', 'mariadb'].includes(profile.provider) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(profile.id || '') ||
      profile.connectionType !== undefined && profile.connectionType !== 'default' ||
      profile.jdbcUrl !== undefined || profile.transport !== undefined || profile.auth !== undefined ||
      profile.ssh != null || profile.tls?.mode !== 'disabled' ||
      Object.keys(profile.tls).length !== 1 ||
      profile.color !== undefined && profile.color !== 'none' ||
      profile.comment || profile.writeProtection !== undefined ||
      profile.sessionLifecycle !== undefined ||
      profile.sessionControl !== undefined && profile.sessionControl !== 'single-shared') {
    throw fail('This data source has settings that cannot be preserved by the supported clipboard XML format.');
  }
  let normalized;
  try { normalized = normalizeProfile(profile); }
  catch { throw fail('This data source is not a complete, canonical MySQL or MariaDB connection.'); }
  for (const key of ['id', 'name', 'group', 'host', 'port', 'user', 'database', 'provider']) {
    if (profile[key] !== normalized[key] && !(key === 'group' && profile[key] === undefined && normalized[key] === '')) {
      throw fail('This data source has fields that would change during clipboard export.');
    }
  }
  const url = mysqlJdbcEndpointUrl(normalized);
  const xml = `<data-source source="LOCAL" name="${xmlText(normalized.name)}"` +
    `${normalized.group ? ` group="${xmlText(normalized.group)}"` : ''} uuid="${normalized.id}">` +
    `<driver-ref>${normalized.provider === 'mysql' ? 'mysql.8' : 'mariadb'}</driver-ref>` +
    `<jdbc-url>${xmlText(url)}</jdbc-url><user-name>${xmlText(normalized.user)}</user-name>` +
    '</data-source>';
  const restored = parseDataSourceSnippet(xml);
  for (const key of ['id', 'name', 'group', 'host', 'port', 'user', 'database', 'provider']) {
    if (restored[key] !== normalized[key]) throw fail('The data source XML cannot restore the same connection.');
  }
  return xml;
}

function inspectForest(bytes) {
  let root;
  xmlDocument(bytes, (tag, stack) => {
    if (!stack.length) {
      root = tag.name;
      if (root !== 'project') throw fail('Choose a DataGrip project db-forest-config.xml file.');
    }
  });
  return { present: true, supported: false };
}

async function regularXml(projectRoot, name, fileSystem) {
  const idea = path.join(projectRoot, '.idea');
  let directory;
  try { directory = await fileSystem.lstat(idea); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!directory.isDirectory() || directory.isSymbolicLink() ||
      !same(await fileSystem.realpath(idea), idea)) {
    throw fail('The DataGrip .idea directory must be a physical folder.');
  }
  const file = path.join(idea, name);
  let stat;
  try { stat = await fileSystem.lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_XML_BYTES ||
      !same(await fileSystem.realpath(file), file)) {
    throw fail('DataGrip project XML must be a physical file up to 1 MiB.');
  }
  const bytes = await fileSystem.readFile(file);
  if (bytes.length > MAX_XML_BYTES) throw fail('The DataGrip project XML changed while opening.');
  return bytes;
}

async function readDataGripProjectFiles(projectRoot, fileSystem = fs) {
  if (typeof projectRoot !== 'string' || !path.isAbsolute(projectRoot)) {
    throw fail('Choose a local DataGrip project directory.');
  }
  const [sourceXml, forestXml] = await Promise.all([
    regularXml(projectRoot, 'dataSources.xml', fileSystem),
    regularXml(projectRoot, 'db-forest-config.xml', fileSystem)
  ]);
  const sources = sourceXml ? parseDataSources(sourceXml) : { profiles: [], skipped: 0, sourceHash: null };
  const forest = forestXml ? inspectForest(forestXml) : { present: false, supported: false };
  return { ...sources, forest };
}

module.exports = { readDataGripProjectFiles, parseDataSources, parseDataSourceSnippet,
  serializeDataSourceSnippet, inspectForest };
