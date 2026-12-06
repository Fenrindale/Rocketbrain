'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { SaxesParser } = require('saxes');

const hash = value => createHash('sha256').update(value).digest('hex');
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
const fileName = 'attached-iml-modules.json';
const namePattern = /^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,119}$/u;
const digestPattern = /^[a-f0-9]{64}$/u;

function regularDirectory(directory) {
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Use a physical module directory.');
  return fs.realpathSync.native(directory);
}

function moduleUrl(directory, url) {
  const prefix = 'file://$MODULE_DIR$';
  if (typeof url !== 'string' || !url.startsWith(prefix))
    throw Error('This .iml uses a content path outside the supported $MODULE_DIR$ form.');
  const relative = url.slice(prefix.length);
  if (relative && (!relative.startsWith('/') || relative.includes('\\') || relative.includes('%') ||
      relative.split('/').slice(1).some(part => !part || part === '.' || part === '..' || part.includes('\0')))) {
    throw Error('This .iml contains an unsupported content path.');
  }
  const candidate = path.resolve(directory, ...relative.split('/').filter(Boolean));
  const physical = regularDirectory(candidate);
  if (!same(physical, candidate) || !(same(directory, physical) ||
      physical.toLowerCase().startsWith(directory.toLowerCase() + path.sep))) {
    throw Error('The .iml content directory must remain inside its physical module directory.');
  }
  return physical;
}

function reviewImlModule(selected) {
  if (typeof selected !== 'string' || !path.isAbsolute(selected) || selected.length > 4096 ||
      path.extname(selected).toLowerCase() !== '.iml') throw Error('Choose one local .iml module file.');
  const file = path.resolve(selected), stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 128 * 1024)
    throw Error('Choose a regular .iml file of at most 128 KiB.');
  const directory = regularDirectory(path.dirname(file));
  if (!same(file, fs.realpathSync.native(file))) throw Error('Choose a physical .iml file.');
  const name = path.basename(file, path.extname(file));
  if (!namePattern.test(name) || name === '.' || name === '..')
    throw Error('The .iml filename must provide a local module name of at most 120 characters.');
  const bytes = fs.readFileSync(file);
  const xml = bytes.toString('utf8');
  if (xml.includes('\ufffd') || /<!\s*(?:DOCTYPE|ENTITY)/iu.test(xml))
    throw Error('The .iml file has unsupported encoding or XML entities.');
  const parser = new SaxesParser({ xmlns: false });
  const stack = [], contents = [], sources = [];
  let nodes = 0, component = false, module = false;
  parser.on('opentag', tag => {
    if (++nodes > 512 || stack.length > 24) throw Error('The .iml XML exceeds the review limit.');
    if (!stack.length) {
      if (tag.name !== 'module' || tag.attributes.type !== 'JAVA_MODULE')
        throw Error('Choose a Java .iml module descriptor.');
      module = true;
    }
    const parent = stack.at(-1);
    if (tag.name === 'component' && parent === 'module' &&
        tag.attributes.name === 'NewModuleRootManager') component = true;
    if (component && tag.name === 'content' && parent === 'component') {
      if (contents.length >= 16) throw Error('Review at most 16 module content roots.');
      contents.push(moduleUrl(directory, tag.attributes.url));
    }
    if (component && tag.name === 'sourceFolder' && parent === 'content') {
      if (sources.length >= 64) throw Error('Review at most 64 module source roots.');
      const source = moduleUrl(directory, tag.attributes.url);
      if (!contents.some(content => same(content, source) ||
          source.toLowerCase().startsWith(content.toLowerCase() + path.sep)))
        throw Error('A source root is outside the declared .iml content root.');
      sources.push({ path: source, scope: tag.attributes.isTestSource === 'true' ? 'test' : 'main' });
    }
    stack.push(tag.name);
  });
  parser.on('closetag', tag => {
    stack.pop();
    if (tag.name === 'component') component = false;
  });
  parser.write(xml).close();
  if (!module || !contents.length) throw Error('This .iml has no supported physical Java content root.');
  if (new Set(sources.map(source => source.path.toLowerCase())).size !== sources.length)
    throw Error('The .iml repeats a source root.');
  return { file, name, directory, contentRoots: contents, sourceRoots: sources,
    descriptorHash: hash(bytes) };
}

function projectRevision(project) {
  return hash(JSON.stringify([project.id, project.uri, project.root, project.tool,
    project.buildFingerprint, project.natures, project.jdk, project.buildOnly,
    (project.libraries || []).map(library => [library.name, library.path, library.kind]),
    (project.sourceRoots || []).map(root => [root.path, root.scope, root.unavailable])]));
}

function storePath(root) { return path.join(root, '.rocketbrain', fileName); }

function readRecordedModules(root) {
  const directory = path.join(root, '.rocketbrain'), file = storePath(root);
  if (!fs.existsSync(directory)) return { rows: [], revision: hash('absent') };
  const folder = fs.lstatSync(directory);
  if (!folder.isDirectory() || folder.isSymbolicLink() || !same(directory, fs.realpathSync.native(directory)))
    throw Error('The project metadata directory is not physical.');
  if (!fs.existsSync(file)) return { rows: [], revision: hash('absent') };
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 128 * 1024)
    throw Error('The recorded module list is not a bounded regular file.');
  const text = fs.readFileSync(file, 'utf8');
  let data;
  try { data = JSON.parse(text); } catch { throw Error('Review the recorded module list before importing another module.'); }
  if (data?.version !== 1 || !Array.isArray(data.rows) || data.rows.length > 32 ||
      data.rows.some(row => !row || typeof row.file !== 'string' || !path.isAbsolute(row.file) ||
        typeof row.name !== 'string' || !namePattern.test(row.name) ||
        !digestPattern.test(row.descriptorHash) || !Array.isArray(row.contentRoots) ||
        row.contentRoots.length > 16 || row.contentRoots.some(value => typeof value !== 'string' || !path.isAbsolute(value)) ||
        !Array.isArray(row.sourceRoots) || row.sourceRoots.length > 64 ||
        row.sourceRoots.some(value => typeof value?.path !== 'string' || !path.isAbsolute(value.path) ||
          !['main', 'test'].includes(value.scope)))) {
    throw Error('The recorded module list has unsupported entries.');
  }
  return { rows: data.rows, revision: hash(text) };
}

function duplicateModule(descriptor, project, projects, rows) {
  if (rows.some(row => same(row.file, descriptor.file) || row.name.toLowerCase() === descriptor.name.toLowerCase()))
    throw Error('This .iml file or module name is already recorded in the current project.');
  if (projects.some(row => row.name?.toLowerCase() === descriptor.name.toLowerCase() ||
      (typeof row.root === 'string' && same(row.root, descriptor.directory))))
    throw Error('The Java engine already reports this module name or directory.');
  if (same(project.root, descriptor.directory))
    throw Error('The selected .iml belongs to the current Java project directory.');
}

function recordImlModule(project, descriptor, expectedStoreRevision, projects) {
  const root = regularDirectory(project.root);
  const initial = readRecordedModules(root);
  if (initial.revision !== expectedStoreRevision)
    throw Error('The module list changed after review. Open the import again.');
  duplicateModule(descriptor, project, projects, initial.rows);
  const reviewed = reviewImlModule(descriptor.file);
  if (reviewed.descriptorHash !== descriptor.descriptorHash || reviewed.name !== descriptor.name ||
      JSON.stringify(reviewed.contentRoots) !== JSON.stringify(descriptor.contentRoots) ||
      JSON.stringify(reviewed.sourceRoots) !== JSON.stringify(descriptor.sourceRoots)) {
    throw Error('The .iml module changed after review. Open it again.');
  }
  const metadata = path.join(root, '.rocketbrain');
  if (!fs.existsSync(metadata)) fs.mkdirSync(metadata);
  regularDirectory(metadata);
  const lock = path.join(metadata, 'attached-iml-modules.lock');
  const lockFd = fs.openSync(lock, 'wx');
  let temporary;
  try {
    const current = readRecordedModules(root);
    if (current.revision !== expectedStoreRevision)
      throw Error('The module list changed after review. Open the import again.');
    duplicateModule(descriptor, project, projects, current.rows);
    const checked = reviewImlModule(descriptor.file);
    if (checked.descriptorHash !== descriptor.descriptorHash || checked.name !== descriptor.name ||
        JSON.stringify(checked.contentRoots) !== JSON.stringify(descriptor.contentRoots) ||
        JSON.stringify(checked.sourceRoots) !== JSON.stringify(descriptor.sourceRoots)) {
      throw Error('The .iml module changed after review. Open it again.');
    }
    const rows = [...current.rows, { file: checked.file, name: checked.name,
      contentRoots: checked.contentRoots, sourceRoots: checked.sourceRoots,
      descriptorHash: checked.descriptorHash }];
    if (rows.length > 32) throw Error('Review at most 32 recorded .iml modules per project.');
    temporary = path.join(metadata, '.' + fileName + '.' + randomUUID() + '.tmp');
    const fd = fs.openSync(temporary, 'wx', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify({ version: 1, rows }, null, 2) + '\n'); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, storePath(root));
    temporary = undefined;
    return checked;
  } finally {
    if (temporary) fs.rmSync(temporary, { force: true });
    fs.closeSync(lockFd);
    fs.unlinkSync(lock);
  }
}

function displayedRecordedModules(root) {
  const { rows } = readRecordedModules(root);
  return rows.map(row => {
    let state = 'descriptor-current';
    try {
      const current = reviewImlModule(row.file);
      if (current.descriptorHash !== row.descriptorHash) state = 'descriptor-changed';
    } catch { state = 'descriptor-unavailable'; }
    return { ...row, state };
  });
}

module.exports = { reviewImlModule, projectRevision, readRecordedModules,
  duplicateModule, recordImlModule, displayedRecordedModules };
