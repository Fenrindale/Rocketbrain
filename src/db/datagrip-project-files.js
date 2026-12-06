'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SaxesParser } = require('saxes');
const { normalizeProfile } = require('./connection-profiles');
const { parseMysqlJdbcEndpoint } = require('./mysql-jdbc-endpoint');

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
  const fields = new Set(['driver-ref', 'jdbc-url', 'user-name']);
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
      field = tag.name;
      fieldText = '';
    } else if (current && stack.length === sourceLevel + 1 && !supportedChildren.has(tag.name)) {
      current.unsupported = true;
    }
  }, (value, stack) => {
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
          attrs.name.length > 120 || typeof values['jdbc-url'] !== 'string' ||
          typeof values['user-name'] !== 'string' || !values['user-name'].trim()) {
        skipped++; return;
      }
      let endpoint;
      try { endpoint = parseMysqlJdbcEndpoint(values['jdbc-url']); }
      catch { skipped++; return; }
      const driver = String(values['driver-ref'] || '').toLowerCase();
      if (!driver.startsWith(endpoint.provider)) { skipped++; return; }
      try {
        rows.push(normalizeProfile({ id, name: attrs.name, group: attrs.group || '',
          host: endpoint.host, port: endpoint.port, user: values['user-name'],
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

module.exports = { readDataGripProjectFiles, parseDataSources, parseDataSourceSnippet, inspectForest };
