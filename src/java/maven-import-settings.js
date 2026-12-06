'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { SaxesParser } = require('saxes');

const MAX_SETTINGS_BYTES = 1024 * 1024;

function physicalFile(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.length > 4096) {
    throw Error('Maven user settings need an absolute local file.');
  }
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SETTINGS_BYTES) {
    throw Error('Maven user settings need a bounded physical XML file.');
  }
  return fs.realpathSync.native(file);
}

function physicalDirectory(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || directory.length > 4096) {
    throw Error('Maven local repository needs an absolute local directory.');
  }
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw Error('Maven local repository needs a physical directory.');
  }
  return fs.realpathSync.native(directory);
}

function xmlText(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function overlayLocalRepository(settings, repository) {
  if (!settings) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<settings xmlns="http://maven.apache.org/SETTINGS/1.2.0">' +
      `<localRepository>${xmlText(repository)}</localRepository></settings>\n`;
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(settings) ||
      /<\?xml\s[^?]*encoding\s*=\s*['"](?!utf-8['"])[^'"]+['"]/i.test(settings)) {
    throw Error('Maven user settings use unsupported XML declarations.');
  }
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0, root, localRepository;
  parser.on('opentag', tag => {
    depth++;
    const start = settings.lastIndexOf('<', parser.position - 1);
    if (depth === 1) {
      if (tag.local !== 'settings' ||
          tag.uri && !/^http:\/\/maven\.apache\.org\/SETTINGS\/1\.[012]\.0$/.test(tag.uri)) {
        throw Error('Maven user settings need a Maven settings root.');
      }
      root = { name: tag.name, uri: tag.uri, start, end: parser.position,
        selfClosing: tag.isSelfClosing };
    } else if (depth === 2 && tag.local === 'localRepository' && tag.uri === root?.uri) {
      if (localRepository) throw Error('Maven user settings contain multiple local repositories.');
      localRepository = { start, end: null, name: tag.name };
    }
  });
  parser.on('closetag', tag => {
    if (depth === 2 && localRepository?.name === tag.name && localRepository.end === null) {
      localRepository.end = parser.position;
    }
    depth--;
  });
  try { parser.write(settings).close(); }
  catch { throw Error('Maven user settings XML could not be reviewed.'); }
  if (!root || depth !== 0) throw Error('Maven user settings need a Maven settings root.');
  const prefix = root.name.slice(0, root.name.length - 'settings'.length);
  const element = `<${prefix}localRepository>${xmlText(repository)}</${prefix}localRepository>`;
  if (localRepository) {
    return settings.slice(0, localRepository.start) + element + settings.slice(localRepository.end);
  }
  if (root.selfClosing) {
    return settings.slice(0, root.end - 2) + '>' + element + `</${root.name}>` +
      settings.slice(root.end);
  }
  return settings.slice(0, root.end) + element + settings.slice(root.end);
}

function resolveMavenImportSettings({ userSettings = '', localRepository = '', storagePath,
  homeDirectory = os.homedir() } = {}) {
  const selectedUserSettings = userSettings ? physicalFile(userSettings) : '';
  if (!localRepository) return selectedUserSettings;
  const repository = physicalDirectory(localRepository);
  const defaultFile = path.join(homeDirectory, '.m2', 'settings.xml');
  const source = selectedUserSettings ||
    (fs.existsSync(defaultFile) ? physicalFile(defaultFile) : '');
  let input = '';
  if (source) {
    const bytes = fs.readFileSync(source);
    if (bytes.length > MAX_SETTINGS_BYTES) throw Error('Maven user settings exceed the supported size.');
    try { input = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); }
    catch { throw Error('Maven user settings need UTF-8 XML for local repository selection.'); }
  }
  const merged = overlayLocalRepository(input, repository);
  if (typeof storagePath !== 'string' || !path.isAbsolute(storagePath)) {
    throw Error('Maven import settings need a private Java storage directory.');
  }
  const directory = path.join(storagePath, 'maven-import-settings');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(directory).isDirectory() || fs.lstatSync(directory).isSymbolicLink()) {
    throw Error('Maven import settings need a physical private directory.');
  }
  const digest = createHash('sha256').update(merged).digest('hex');
  const output = path.join(directory, `${digest}.xml`);
  const existing = fs.lstatSync(output, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isFile() || existing.isSymbolicLink() ||
        !fs.readFileSync(output).equals(Buffer.from(merged))) {
      throw Error('A saved Maven import settings file has changed.');
    }
    return output;
  }
  const temporary = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, merged, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, output);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return output;
}

module.exports = { resolveMavenImportSettings, overlayLocalRepository };
