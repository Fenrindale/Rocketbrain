'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const yauzl = require('yauzl');
const { SaxesParser } = require('saxes');
const { readDataGripZipComponents } = require('./jetbrains-datagrip-zip');
const { SECTION: JAVA_STYLE } = require('./java/code-style');
const JAVA = '[java]';
const { schemeReader } = require('./java/code-style-files');

const MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
const MAX_XML_BYTES = 1024 * 1024;
const MAX_ENTRIES = 2048;
const SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000;
const decoder = new TextDecoder('utf-8', { fatal: true });
const configName = /^(IntelliJIdea|DataGrip)(20\d{2}\.\d+(?:\.\d+)?)(-backup)?$/u;
const schemePath = /(?:^|\/)codestyles\/([^/]+\.xml)$/iu;
const keymapPath = /(?:^|\/)keymaps\/([^/]+\.xml)$/iu;
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
const inside = (root, target) => {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) &&
    relative !== '..' && !relative.startsWith('..' + path.sep));
};
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** The settings of Java in a scheme: its style, and its indents, which the editor needs as well. */
function javaEntries({ style, indents: { INDENT_SIZE, TAB_SIZE, USE_TAB_CHARACTER: tabs } }) {
  // A scheme names only what differs from the usual width of 4.
  const [size, tabSize] = [INDENT_SIZE, TAB_SIZE].map(value => value >= 1 && value <= 32 ? value : undefined);
  const indents = { ...size || tabSize ? { 'editor.tabSize': tabSize ?? 4, 'editor.indentSize': size ?? 4 } : {}, ...tabs === undefined ? {} : { 'editor.insertSpaces': !tabs } };
  return [...Object.keys(style).length ? [{ key: JAVA_STYLE, value: style, label: 'Code style of Java' }] : [], ...Object.keys(indents).length ? [{ key: JAVA, value: indents, isPart: true, label: 'Indents of Java' }] : []];
}

/** The indents of one language of the editor that a scheme doesn't have. */
function withUsualIndents(all, valueOf, key, label) {
  const given = all.find(item => item.key === key), before = valueOf(key) ?? {}, others = Object.fromEntries(all.map(item => [item.key, item.value])), usual = {};
  for (const [name, value] of Object.entries({ 'editor.tabSize': 4, 'editor.indentSize': 4, 'editor.insertSpaces': true })) if (given?.value[name] === undefined && ![undefined, value].includes(before[name] ?? others[name] ?? valueOf(name))) usual[name] = value;
  if (!Object.keys(usual).length) return all; if (!given) return [...all, { key, value: usual, isPart: true, label }];
  return all.map(item => item === given ? { ...item, value: { ...usual, ...item.value } } : item);
}

const sqlIndentsLabel = language => `Indents of ${{ sql: 'SQL', 'rocketbrain-sqlite': 'SQL for SQLite', 'duckdb-sql': 'SQL for DuckDB' }[language] ?? 'SQL for JDBC sources'}`;

/** What is there for Java and SQL that a scheme doesn't have goes back to the usual, as in the IDE that has this scheme. entries: those of the scheme; valueOf: the value of a setting that is there. */
function withUsual(entries, valueOf) {
  const { LANGUAGES, STYLE } = require('./db/sql-code-style');
  let all = [...entries];
  for (const [key, label] of [[JAVA_STYLE, 'Code style of Java'], [STYLE, 'Code style of SQL']]) if (!all.some(item => item.key === key) && Object.keys(valueOf(key) ?? {}).length) all.push({ key, value: {}, label });
  for (const [key, label] of [[JAVA, 'Indents of Java'], ...LANGUAGES.map(language => [`[${language}]`, sqlIndentsLabel(language)])]) all = withUsualIndents(all, valueOf, key, label);
  return all;
}

// The options of SQL in a scheme, by the names that src/db/sql-layout/options.js has for them.
const sqlOption = names => {
  const [part, inner] = names;
  if (part.name === 'SqlCodeStyleSettings') return names.length === 1 ? '' : undefined;
  if (part.name !== 'codeStyleSettings' || part.language !== 'SQL') return undefined;
  return names.length === 1 ? 'common.' : names.length === 2 && inner.name === 'indentOptions' ? 'indent.' : undefined;
};

/** The settings of SQL in a scheme: its style, and its indents for each language of the editor that holds SQL. */
function sqlEntries(found) {
  if (!found.size) return [];
  const { LANGUAGES, STYLE, cleanStyle } = require('./db/sql-code-style');
  const typed = text => text === 'true' ? true : text === 'false' ? false : /^-?\d{1,9}$/u.test(text) ? Number(text) : text;
  const values = new Map([...found].map(([name, text]) => [name, typed(text)]));
  const entries = [], style = cleanStyle(Object.fromEntries([...values].filter(([name]) => !name.startsWith('indent.'))));
  if (Object.keys(style).length) entries.push({ key: STYLE, value: style, label: 'Code style of SQL' });
  const width = name => { const value = values.get(name); return Number.isInteger(value) && value >= 1 && value <= 32 ? value : undefined; };
  const size = width('indent.INDENT_SIZE'), tabSize = width('indent.TAB_SIZE'), tabs = values.get('indent.USE_TAB_CHARACTER');
  // A scheme names only what differs from the usual width of 4.
  const indents = { ...size || tabSize ? { 'editor.tabSize': tabSize ?? 4, 'editor.indentSize': size ?? 4 } : {}, ...typeof tabs === 'boolean' ? { 'editor.insertSpaces': !tabs } : {} };
  if (Object.keys(indents).length) for (const language of LANGUAGES) {
    entries.push({ key: `[${language}]`, value: indents, isPart: true, label: sqlIndentsLabel(language) });
  }
  return entries;
}

/** The settings that a scheme of an IDE, or the file .idea/codeStyles/Project.xml of a project, has for Rocketbrain. An entry with isPart adds to the value that is there. */
function parseGlobalCodeStyleXml(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_XML_BYTES) {
    throw Error('The code style must be a UTF-8 XML file up to 1 MiB.');
  }
  const text = decoder.decode(bytes);
  const parser = new SaxesParser({ xmlns: false });
  const stack = [], values = new Map(), sql = new Map(), java = schemeReader();
  let nodes = 0, rootSeen = false;
  parser.on('doctype', () => { throw Error('Code style XML cannot contain a document type.'); });
  parser.on('error', () => { throw Error('The code style XML is not well formed.'); });
  parser.on('opentag', tag => {
    if (++nodes > 20000) throw Error('The code style XML has too many nodes.');
    const { name, language, value } = tag.attributes;
    // A project keeps its scheme in a component.
    if (!stack.length && tag.name === 'component' && name === 'ProjectCodeStyleConfiguration') return;
    if (!stack.length) {
      if (rootSeen || tag.name !== 'code_scheme') throw Error('Choose an IDE code style scheme.');
      rootSeen = true;
    } else if (tag.name === 'option' && stack.length === 3 && stack[1].name === 'option' &&
      stack[1].optionName === 'OTHER_INDENT_OPTIONS' && stack[2].name === 'value') {
      if (typeof name === 'string' && typeof value === 'string') values.set(name, value);
    } else if (tag.name === 'option' && stack.length > 1 && typeof name === 'string' && typeof value === 'string') {
      const place = sqlOption(stack.slice(1)); if (place !== undefined) sql.set(place + name, value);
    }
    java.open(tag, stack); stack.push({ name: tag.name, optionName: name, language });
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.write(text).close();
  if (!rootSeen) throw Error('Choose an IDE code style scheme.');
  const entries = [];
  const tabs = values.get('USE_TAB_CHARACTER');
  if (tabs === 'true' || tabs === 'false') {
    entries.push({ key: 'editor.insertSpaces', value: tabs === 'false', label: 'Default indent style' });
  }
  const width = tabs === 'true'
    ? values.get('TAB_SIZE') || values.get('INDENT_SIZE')
    : values.get('INDENT_SIZE') || values.get('TAB_SIZE');
  if (/^\d{1,2}$/u.test(width || '') && Number(width) >= 1 && Number(width) <= 16) {
    entries.push({ key: 'editor.tabSize', value: Number(width), label: 'Default indent width' });
  }
  return [...entries, ...sqlEntries(sql), ...javaEntries(java.end())];
}

async function discoverJetBrainsProfiles({ fileSystem = fs, env = process.env,
  platform = process.platform, now = Date.now() } = {}) {
  if (platform !== 'win32' || !env.APPDATA) return [];
  const base = path.join(env.APPDATA, 'JetBrains');
  let realBase, directories;
  try {
    realBase = await fileSystem.realpath(base);
    directories = await fileSystem.readdir(realBase, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const profiles = [];
  for (const entry of directories) {
    const match = configName.exec(entry.name);
    if (!match || !entry.isDirectory() || entry.isSymbolicLink()) continue;
    const directory = path.join(realBase, entry.name);
    try {
      const real = await fileSystem.realpath(directory);
      const stat = await fileSystem.lstat(directory);
      if (!same(real, directory) || !inside(realBase, real) || !stat.isDirectory() ||
        stat.isSymbolicLink()) continue;
      const label = (match[1] === 'IntelliJIdea' ? 'IntelliJ IDEA ' : 'DataGrip ') +
        match[2] + (match[3] ? ' backup' : '');
      profiles.push({ id: 'jetbrains-' + sha(Buffer.from(real)).slice(0, 24),
        label, directory: real, older: Boolean(match[3]) || now - stat.mtimeMs > SIX_MONTHS_MS,
        modifiedAt: stat.mtimeMs });
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    }
  }
  return profiles.sort((left, right) => right.modifiedAt - left.modifiedAt ||
    left.label.localeCompare(right.label)).slice(0, 40);
}

async function readProfileCodeStyle(profile, fileSystem = fs) {
  const root = await fileSystem.realpath(profile.directory);
  if (!same(root, profile.directory)) throw Error('The selected IDE profile changed. Find profiles again.');
  const schemes = path.join(root, 'codestyles');
  let realSchemes, entries;
  try {
    realSchemes = await fileSystem.realpath(schemes);
    if (!same(realSchemes, schemes) || !inside(root, realSchemes)) {
      throw Error('The code style folder leaves the selected IDE profile.');
    }
    entries = await fileSystem.readdir(realSchemes, { withFileTypes: true });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
      return { fingerprint: sha(Buffer.alloc(0)), entries: [],
        source: profile.label + ' (no IDE-level code style)' };
    }
    throw error;
  }
  const names = entries.filter(entry => entry.isFile() && !entry.isSymbolicLink() &&
    /^[^\\/:\x00-\x1f]+\.xml$/iu.test(entry.name)).map(entry => entry.name);
  const selected = names.find(name => name.toLowerCase() === 'default.xml') ||
    (names.length === 1 ? names[0] : null);
  if (!selected) {
    return { fingerprint: sha(Buffer.alloc(0)), entries: [],
      source: profile.label + ' (no unambiguous IDE-level code style)' };
  }
  const file = path.join(realSchemes, selected);
  const stat = await fileSystem.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_XML_BYTES ||
    !same(await fileSystem.realpath(file), file)) {
    throw Error('The selected IDE code style changed or exceeds 1 MiB.');
  }
  const bytes = await fileSystem.readFile(file);
  return { fingerprint: sha(bytes), entries: parseGlobalCodeStyleXml(bytes), isScheme: true,
    source: profile.label + ' · ' + selected };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let index = 0; index < 8; index++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  return crc >>> 0;
});
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function safeZipName(name) {
  return typeof name === 'string' && name.length <= 1024 && !name.includes('\\') &&
    !name.startsWith('/') && !/^[A-Za-z]:/u.test(name) && !/[\x00-\x1f\x7f]/u.test(name) &&
    name.split('/').every((segment, index, parts) => segment ||
      index === parts.length - 1 && name.endsWith('/')) &&
    name.split('/').every(segment => segment !== '.' && segment !== '..');
}
function readXmlSchemesFromZip(bytes, entryPath, kind) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, strictFileNames: true,
      validateEntrySizes: true }, (openError, zip) => {
      if (openError) return reject(Error('Choose a valid exported settings ZIP.'));
      let finished = false, count = 0, expanded = 0;
      const names = new Set(), schemes = new Map();
      const fail = error => {
        if (finished) return;
        finished = true;
        zip.close();
        reject(error);
      };
      zip.on('error', () => fail(Error('The settings ZIP is damaged.')));
      zip.on('entry', entry => {
        try {
          const name = entry.fileName;
          const key = name.toLowerCase();
          const mode = (entry.externalFileAttributes >>> 16) & 0xF000;
          if (++count > MAX_ENTRIES || !safeZipName(name) || names.has(key) ||
            entry.generalPurposeBitFlag & 1 || ![0, 8].includes(entry.compressionMethod) ||
            ![0, 0x8000, 0x4000].includes(mode) ||
            mode === 0x8000 && name.endsWith('/') ||
            mode === 0x4000 && !name.endsWith('/')) {
            throw Error('The settings ZIP has unsafe or duplicate entries.');
          }
          names.add(key);
          expanded += entry.uncompressedSize;
          if (expanded > MAX_EXPANDED_BYTES) throw Error('The settings ZIP expands beyond 32 MiB.');
          const scheme = entryPath.exec(name);
          if (name.endsWith('/') || !scheme) {
            zip.readEntry();
            return;
          }
          if (schemes.has(scheme[1].toLowerCase())) {
            throw Error(`The settings ZIP contains ambiguous ${kind} schemes.`);
          }
          if (entry.uncompressedSize > MAX_XML_BYTES) {
            throw Error(`A ${kind} inside the settings ZIP exceeds 1 MiB.`);
          }
          zip.openReadStream(entry, (streamError, stream) => {
            if (streamError) return fail(Error(`The ${kind} in the settings ZIP is damaged.`));
            const chunks = [];
            let size = 0;
            stream.on('error', () => fail(Error(`The ${kind} in the settings ZIP is damaged.`)));
            stream.on('data', chunk => {
              size += chunk.length;
              if (size > MAX_XML_BYTES) return fail(Error(`A ${kind} inside the settings ZIP exceeds 1 MiB.`));
              chunks.push(chunk);
            });
            stream.on('end', () => {
              if (finished) return;
              const payload = Buffer.concat(chunks);
              if (payload.length !== entry.uncompressedSize || crc32(payload) !== entry.crc32) {
                return fail(Error(`The ${kind} in the settings ZIP failed validation.`));
              }
              schemes.set(scheme[1].toLowerCase(), { name: scheme[1], bytes: payload });
              zip.readEntry();
            });
          });
        } catch (error) { fail(error); }
      });
      zip.on('end', () => {
        if (finished) return;
        finished = true;
        resolve(schemes);
      });
      zip.readEntry();
    });
  });
}

async function readCodeStylesFromZip(bytes) {
  const schemes = await readXmlSchemesFromZip(bytes, schemePath, 'code style');
  const selected = schemes.get('default.xml') ||
    (schemes.size === 1 ? schemes.values().next().value : null);
  if (!selected) return { entries: [], scheme: null };
  try {
    return { entries: parseGlobalCodeStyleXml(selected.bytes), scheme: selected.name };
  } catch (error) {
    // A valid ZIP can still contain one unusable component. Keep archive
    // validation errors separate so unrelated components remain selectable.
    error.code = 'ROCKETBRAIN_CODE_STYLE_XML';
    throw error;
  }
}

async function readKeymapsFromZip(bytes) {
  const schemes = await readXmlSchemesFromZip(bytes, keymapPath, 'keymap');
  if (schemes.size !== 1) throw Error('The settings ZIP must contain exactly one custom keymap XML file.');
  return schemes.values().next().value;
}

async function readZipCodeStyle(file, fileSystem = fs) {
  const stat = await fileSystem.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_ARCHIVE_BYTES) {
    throw Error('Choose a physical exported settings ZIP up to 16 MiB.');
  }
  const bytes = await fileSystem.readFile(file);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw Error('The settings ZIP exceeds 16 MiB.');
  const result = await readCodeStylesFromZip(bytes);
  return { fingerprint: sha(bytes), entries: result.entries, isScheme: Boolean(result.scheme),
    source: path.basename(file) + (result.scheme ? ' · ' + result.scheme : ' (no unambiguous code style)') };
}

function listZipComponentKinds(bytes) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, strictFileNames: true,
      validateEntrySizes: true }, (openError, zip) => {
      if (openError) return reject(Error('Choose a valid exported settings ZIP.'));
      const names = new Set(), kinds = new Set();
      let count = 0, expanded = 0, finished = false;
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
          if (++count > MAX_ENTRIES || !safeZipName(name) || names.has(key) ||
              entry.generalPurposeBitFlag & 1 || ![0, 8].includes(entry.compressionMethod) ||
              ![0, 0x8000, 0x4000].includes(mode) ||
              mode === 0x8000 && name.endsWith('/') ||
              mode === 0x4000 && !name.endsWith('/')) {
            throw Error('The settings ZIP has unsafe or duplicate entries.');
          }
          names.add(key);
          expanded += entry.uncompressedSize;
          if (expanded > MAX_EXPANDED_BYTES) throw Error('The settings ZIP expands beyond 32 MiB.');
          if (!name.endsWith('/')) {
            if (schemePath.test(name)) kinds.add('code-style');
            else if (keymapPath.test(name)) kinds.add('keymap');
            else if (/(?:^|\/)(?:colors|colorschemes)\//iu.test(name)) kinds.add('colors');
            else if (/(?:^|\/)(?:templates|livetemplates)\//iu.test(name)) kinds.add('templates');
            else if (/(?:^|\/)(?:dataSources|globalDataSources)\.xml$/iu.test(name)) kinds.add('global-data-sources');
            else if (/(?:^|\/)(?:jdbc-drivers|drivers)\/|(?:^|\/)databaseDrivers\.xml$/iu.test(name)) kinds.add('drivers');
            else if (/(?:^|\/)(?:installed|plugins)\.(?:txt|xml)$/iu.test(name)) kinds.add('plugins');
            else kinds.add('other');
          }
          zip.readEntry();
        } catch (error) { fail(error); }
      });
      zip.on('end', () => {
        if (finished) return;
        finished = true;
        resolve(kinds);
      });
      zip.readEntry();
    });
  });
}

/** own: reads an archive that Rocketbrain wrote itself, see own-settings.js. */
async function readZipComponentPreview(file, fileSystem = fs, own) {
  const stat = await fileSystem.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_ARCHIVE_BYTES) {
    throw Error('Choose a physical exported settings ZIP up to 16 MiB.');
  }
  const bytes = await fileSystem.readFile(file);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw Error('The settings ZIP exceeds 16 MiB.');
  const kinds = await listZipComponentKinds(bytes);
  if (own) {
    const found = own.preview(await readXmlSchemesFromZip(bytes, own.pattern, 'settings file'), bytes, path.basename(file));
    if (found) return found;
  }
  let style = { entries: [] };
  let codeStyleUnavailable = false;
  if (kinds.has('code-style')) {
    try { style = await readCodeStylesFromZip(bytes); }
    catch (error) {
      if (error.code !== 'ROCKETBRAIN_CODE_STYLE_XML') throw error;
      codeStyleUnavailable = true;
    }
  }
  const database = kinds.has('global-data-sources') || kinds.has('drivers')
    ? await readDataGripZipComponents(bytes) : { sources: [], drivers: [], unsupported: [] };
  const labels = new Map([
    ['code-style', 'Code Style'], ['keymap', 'Keymaps'], ['colors', 'Color Schemes'],
    ['templates', 'Live Templates'], ['global-data-sources', 'Database: global data sources'],
    ['drivers', 'Database: drivers'], ['plugins', 'Plugins'], ['other', 'Other settings'],
  ]);
  const skipped = id => {
    const entries = database.unsupported.filter(item => item.component === id);
    if (!entries.length) return '';
    const reasons = [...new Set(entries.map(item => item.reason))];
    return ` ${entries.length} skipped: ${reasons.join('; ')}.`;
  };
  return { fingerprint: sha(bytes), source: path.basename(file), entries: style.entries, isScheme: Boolean(style.scheme), database,
    components: [...labels].filter(([id]) => kinds.has(id)).map(([id, label]) => ({
      id, label, supported: id === 'code-style' && style.entries.length > 0 ||
        id === 'global-data-sources' && database.sources.length > 0 ||
        id === 'drivers' && database.drivers.length > 0,
      note: id === 'code-style' && style.entries.length > 0
        ? 'The default indents and the code style of Java and SQL can be imported.'
        : id === 'code-style' ? codeStyleUnavailable
          ? 'The Code Style XML is invalid or unsupported. Other components can be imported separately.'
          : 'No single default code style could be selected.'
          : id === 'global-data-sources' ? database.sources.length
            ? `${database.sources.length} credential-free MySQL/MariaDB sources; credentials and unsupported connection options are not imported.${skipped(id)}`
            : `No supported credential-free MySQL/MariaDB global source was found.${skipped(id)}`
            : id === 'drivers' ? database.drivers.length
              ? `${database.drivers.length} built-in driver descriptions; no JAR is extracted or approved.${skipped(id)}`
              : `No supported built-in driver description was found.${skipped(id)}`
              : 'This component is present but cannot be imported in this flow.',
    })) };
}

module.exports = { parseGlobalCodeStyleXml, withUsual, discoverJetBrainsProfiles,
  readProfileCodeStyle, readZipCodeStyle, readCodeStylesFromZip, readKeymapsFromZip,
  readZipComponentPreview };
