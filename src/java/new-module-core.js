'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const { constants } = require('node:fs');
const { SaxesParser } = require('saxes');
const { gradleStaticReview, verifiedModuleGraph } = require('./workbench-model');

const MODULE_NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/u;
const GAV = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/u;
const RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/iu;
const MAX_BUILD_BYTES = 1024 * 1024;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fail = (code, message) => Object.assign(Error(message), { code });
const newlineOf = text => text.includes('\r\n') ? '\r\n' : '\n';
const xml = value => String(value).replace(/[&<>"']/gu, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
const within = (root, child) => {
  const relative = path.relative(root, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};
const samePath = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
const coded = error => error?.code === 'cancelled' ? 'cancelled' :
  ['destination-exists', 'review-required', 'parent-changed', 'model-changed', 'lock-held',
    'unsupported-parent', 'invalid-request'].includes(error?.code) ? error.code : 'apply-failed';

async function physicalDirectory(directory, io) {
  const stat = await io.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() ||
      !samePath(await io.realpath(directory), directory)) {
    throw fail('invalid-request', 'Select a physical project directory.');
  }
  return stat;
}

async function physicalFile(file, io) {
  const stat = await io.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BUILD_BYTES ||
      !samePath(await io.realpath(file), file)) {
    throw fail('unsupported-parent', 'Review a physical build file of at most 1 MiB.');
  }
  return stat;
}

function readUtf8(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw fail('unsupported-parent', 'Build files with a UTF-8 BOM need a separate review.');
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw fail('unsupported-parent', 'Review a UTF-8 build file.'); }
}

function mavenParent(text, name) {
  if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) {
    throw fail('unsupported-parent', 'Maven XML entities need a separate review.');
  }
  const parser = new SaxesParser({ xmlns: true });
  const stack = [], facts = Object.create(null), modules = [];
  let moduleClose = -1, projectClose = -1, moduleOpen = -1, selfClosing = false, profiles = false;
  parser.on('opentag', tag => {
    stack.push(tag.local);
    if (stack.length === 1 && tag.local !== 'project') throw fail('unsupported-parent', 'Choose a Maven project POM.');
    if (stack.length === 1 && tag.uri && tag.uri !== 'http://maven.apache.org/POM/4.0.0') {
      throw fail('unsupported-parent', 'Choose a Maven project POM.');
    }
    if (stack.length === 2 && tag.local === 'profiles') profiles = true;
    if (stack.length === 2 && tag.local === 'modules') {
      if (moduleOpen >= 0) throw fail('unsupported-parent', 'Choose a POM with one top-level modules list.');
      moduleOpen = parser.position;
      selfClosing = tag.isSelfClosing === true;
    }
  });
  parser.on('text', value => {
    if (stack.length === 2 && ['groupId', 'artifactId', 'version', 'packaging'].includes(stack[1])) {
      facts[stack[1]] = (facts[stack[1]] || '') + value;
    }
    if (stack.length === 3 && stack[1] === 'modules' && stack[2] === 'module') {
      modules[modules.length - 1] = (modules[modules.length - 1] || '') + value;
    }
  });
  parser.on('opentagstart', tag => {
    if (stack.length === 2 && stack[1] === 'modules' && tag.name.replace(/^.*:/u, '') === 'module') {
      modules.push('');
    }
  });
  parser.on('closetag', tag => {
    const local = stack.pop();
    if (local !== tag.local) throw fail('unsupported-parent', 'Choose a well-formed Maven POM.');
    if (stack.length === 1 && local === 'modules') moduleClose = text.lastIndexOf('<', parser.position - 1);
    if (stack.length === 0 && local === 'project') projectClose = text.lastIndexOf('<', parser.position - 1);
  });
  try { parser.write(text).close(); }
  catch (error) { throw error.code ? error : fail('unsupported-parent', 'Choose a well-formed Maven POM.'); }
  const groupId = (facts.groupId || '').trim(), artifactId = (facts.artifactId || '').trim();
  const version = (facts.version || '').trim(), packaging = (facts.packaging || 'jar').trim();
  if (packaging !== 'pom' || profiles || !GAV.test(groupId) || !GAV.test(artifactId) ||
      !GAV.test(version) || projectClose < 0 || selfClosing ||
      modules.some(module => module.trim().toLowerCase() === name.toLowerCase())) {
    throw fail('unsupported-parent', 'Choose a literal Maven aggregator POM without a duplicate module.');
  }
  const nl = newlineOf(text);
  const close = moduleClose < 0 ? projectClose : moduleClose;
  const lineStart = text.lastIndexOf('\n', close - 1) + 1;
  const ownLine = /^\s*$/u.test(text.slice(lineStart, close));
  const offset = ownLine ? lineStart : close;
  const addition = moduleClose < 0
    ? '  <modules>' + nl + '    <module>' + xml(name) + '</module>' + nl + '  </modules>' + nl
    : ownLine ? '    <module>' + xml(name) + '</module>' + nl
      : nl + '    <module>' + xml(name) + '</module>' + nl + '  ';
  const updated = text.slice(0, offset) + addition + text.slice(offset);
  const child = '<?xml version="1.0" encoding="UTF-8"?>' + nl +
    '<project xmlns="http://maven.apache.org/POM/4.0.0">' + nl +
    '  <modelVersion>4.0.0</modelVersion>' + nl +
    '  <parent>' + nl +
    '    <groupId>' + xml(groupId) + '</groupId>' + nl +
    '    <artifactId>' + xml(artifactId) + '</artifactId>' + nl +
    '    <version>' + xml(version) + '</version>' + nl +
    '    <relativePath>../pom.xml</relativePath>' + nl +
    '  </parent>' + nl +
    '  <artifactId>' + xml(name) + '</artifactId>' + nl +
    '</project>' + nl;
  return { updated, child, addition: addition.trim(), childFile: 'pom.xml',
    existingModules: modules.length };
}

function gradleParent(text, name, dsl, root) {
  const review = gradleStaticReview(root, [root]);
  if (!review || review.unsupportedCount || review.missing.length ||
      review.declaredCount > 128 || review.members.length !== review.declaredCount) {
    throw fail('unsupported-parent', 'Review a static Gradle settings file with complete existing modules.');
  }
  const nl = newlineOf(text);
  const addition = dsl === 'kotlin' ? 'include(":' + name + '")' : "include ':" + name + "'";
  const updated = text + (text && !text.endsWith('\n') ? nl : '') + addition + nl;
  const child = dsl === 'kotlin' ? 'plugins { java }' + nl : "plugins { id 'java' }" + nl;
  return { updated, child, addition, childFile: dsl === 'kotlin' ? 'build.gradle.kts' : 'build.gradle' };
}

async function prepare(input, io) {
  if (!input || typeof input !== 'object' || typeof input.root !== 'string' ||
      typeof input.name !== 'string' || !MODULE_NAME.test(input.name) ||
      RESERVED.test(input.name) || /[. ]$/u.test(input.name)) {
    throw fail('invalid-request', 'Choose a safe single-folder module name.');
  }
  if (!path.isAbsolute(input.root) || /[\0\r\n]/u.test(input.root)) {
    throw fail('invalid-request', 'Choose an absolute project directory.');
  }
  const root = path.resolve(input.root), name = input.name;
  await physicalDirectory(root, io);
  const target = path.join(root, name);
  if (!within(root, target)) throw fail('invalid-request', 'The module must stay inside the project.');
  const entries = await io.readdir(root);
  if (entries.length > 4096 || entries.some(entry => entry.toLowerCase() === name.toLowerCase())) {
    throw fail('destination-exists', 'The module folder already exists or conflicts with a project entry.');
  }
  const descriptorNames = ['pom.xml', 'settings.gradle', 'settings.gradle.kts', 'build.gradle', 'build.gradle.kts'];
  const present = descriptorNames.filter(file => entries.includes(file));
  let model, parentFile, dsl;
  if (present.includes('pom.xml') && !present.some(file => file !== 'pom.xml')) {
    model = 'maven'; parentFile = path.join(root, 'pom.xml');
  } else if (!present.includes('pom.xml') &&
             present.filter(file => file.startsWith('settings.gradle')).length === 1 &&
             present.filter(file => file.startsWith('build.gradle')).length === 1) {
    model = 'gradle'; dsl = present.includes('settings.gradle.kts') ? 'kotlin' : 'groovy';
    if ((dsl === 'kotlin') !== present.includes('build.gradle.kts')) {
      throw fail('unsupported-parent', 'Use one Gradle DSL for the reviewed root build.');
    }
    parentFile = path.join(root, dsl === 'kotlin' ? 'settings.gradle.kts' : 'settings.gradle');
    await physicalFile(path.join(root, dsl === 'kotlin' ? 'build.gradle.kts' : 'build.gradle'), io);
  } else {
    throw fail('unsupported-parent', 'Choose one Maven aggregator or one Gradle root build.');
  }
  const parentStat = await physicalFile(parentFile, io);
  const original = readUtf8(await io.readFile(parentFile));
  const change = model === 'maven' ? mavenParent(original, name) : gradleParent(original, name, dsl, root);
  let modelFingerprint, rootBuildHash;
  if (model === 'maven' && change.existingModules) {
    const graph = verifiedModuleGraph(root, 'maven', [root]);
    if (!graph) {
      throw fail('unsupported-parent', 'Review a complete literal Maven reactor before adding a module.');
    }
    modelFingerprint = graph.fingerprint;
  } else if (model === 'gradle') {
    modelFingerprint = gradleStaticReview(root, [root]).fingerprint;
    rootBuildHash = hash(readUtf8(await io.readFile(path.join(root,
      dsl === 'kotlin' ? 'build.gradle.kts' : 'build.gradle'))));
  }
  const files = [[change.childFile, change.child]];
  const directories = ['src/main/java', 'src/test/java'];
  const reviewId = hash(JSON.stringify({ root, name, model, dsl, parentFile,
    parentIdentity: [parentStat.dev, parentStat.ino], originalHash: hash(original),
    modelFingerprint, rootBuildHash,
    updatedHash: hash(change.updated), files: files.map(([file, content]) => [file, hash(content)]) }));
  return { root, name, model, dsl, target, parentFile, parentStat, original, change,
    files, directories, modelFingerprint, rootBuildHash, reviewId };
}

async function assertReviewedModelUnchanged(prepared, io) {
  const { root, model, dsl, modelFingerprint, rootBuildHash } = prepared;
  try {
    if (model === 'maven' && modelFingerprint !== undefined &&
        verifiedModuleGraph(root, 'maven', [root])?.fingerprint !== modelFingerprint) {
      throw fail('model-changed', 'An existing Maven reactor member changed after review.');
    }
    if (model === 'gradle') {
      const buildFile = path.join(root, dsl === 'kotlin' ? 'build.gradle.kts' : 'build.gradle');
      await physicalFile(buildFile, io);
      if (hash(readUtf8(await io.readFile(buildFile))) !== rootBuildHash ||
          gradleStaticReview(root, [root])?.fingerprint !== modelFingerprint) {
        throw fail('model-changed', 'The Gradle root or a declared project changed after review.');
      }
    }
  } catch (error) {
    if (error.code === 'model-changed') throw error;
    throw fail('model-changed', 'The reviewed build model became unavailable or changed.');
  }
}

function refreshPlan(prepared, graph) {
  return { kind: 'reviewed-build-model-resync', root: prepared.root,
    model: prepared.model, expectedModulePath: prepared.target,
    ...(graph && { expectedBuildGraphFingerprint: graph.fingerprint }),
    requiresProjectTrust: true, requiresBuildExecutionReview: true };
}

async function reviewNewModule(input, options = {}) {
  try {
    const prepared = await prepare(input, options.fs || fs);
    return { status: 'ready', root: prepared.root, name: prepared.name, model: prepared.model,
      modulePath: prepared.target, parentBuildFile: prepared.parentFile,
      changePreview: prepared.change.addition, childBuildFile: prepared.change.childFile,
      files: prepared.files.map(([file, content]) => ({ path: prepared.name + '/' + file,
        bytes: Buffer.byteLength(content), sha256: hash(content) })),
      reviewId: prepared.reviewId, refresh: refreshPlan(prepared) };
  } catch (error) {
    return { status: 'failed', code: coded(error), message: error.message };
  }
}

function safeChild(root, child, prefix) {
  return within(root, child) && path.basename(child).startsWith(prefix) &&
    path.dirname(child) === root;
}

async function generatedTreeUnchanged(target, files, io, allowMissing = false) {
  const expectedFiles = new Map(files.map(([file, content]) => [file.replaceAll('\\', '/'), hash(content)]));
  const expectedDirectories = new Set(['src', 'src/main', 'src/main/java', 'src/test', 'src/test/java']);
  const seenFiles = new Set();
  const visit = async (directory, relative = '') => {
    const stat = await io.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    for (const entry of await io.readdir(directory)) {
      const next = relative ? relative + '/' + entry : entry;
      const absolute = path.join(directory, entry);
      const child = await io.lstat(absolute);
      if (child.isSymbolicLink()) return false;
      if (child.isDirectory()) {
        if (!expectedDirectories.has(next) || !await visit(absolute, next)) return false;
      } else if (child.isFile()) {
        if (expectedFiles.get(next) !== hash(await io.readFile(absolute))) return false;
        seenFiles.add(next);
      } else return false;
    }
    return true;
  };
  return await visit(target) && (allowMissing || seenFiles.size === expectedFiles.size);
}

async function createNewModule(input, options = {}) {
  const io = options.fs || fs;
  let prepared;
  try { prepared = await prepare(input, io); }
  catch (error) { return { status: 'failed', code: coded(error), message: error.message }; }
  if (options.reviewId !== prepared.reviewId) {
    return { status: 'failed', code: 'review-required',
      message: 'Review the current parent build and module files before creating.' };
  }
  if (options.signal?.aborted) return { status: 'cancelled' };
  const { root, name, target, parentFile, original, change, files, directories } = prepared;
  const suffix = crypto.randomBytes(8).toString('hex');
  const stagePrefix = '.' + name + '.rocketbrain-module-';
  const stagePath = path.join(root, stagePrefix + suffix);
  const tempParent = path.join(root, '.' + path.basename(parentFile) + '.rocketbrain-module-' + suffix);
  const backup = path.join(root, '.' + path.basename(parentFile) + '.rocketbrain-backup-' + suffix);
  const lockPath = path.join(root, '.rocketbrain-new-module.lock');
  let lock, staged = false, targetCreated = false, parentReplaced = false, backupMade = false;
  let result;
  try {
    try { lock = await io.open(lockPath, 'wx', 0o600); }
    catch (error) { throw fail(error.code === 'EEXIST' ? 'lock-held' : 'apply-failed',
      'Another module creation is active or its lock needs review.'); }
    if (options.signal?.aborted) throw fail('cancelled', 'Module creation cancelled.');
    await io.mkdir(stagePath);
    staged = true;
    for (const directory of directories) {
      await io.mkdir(path.join(stagePath, ...directory.split('/')), { recursive: true });
    }
    for (const [file, content] of files) {
      await io.writeFile(path.join(stagePath, file), content, { flag: 'wx' });
    }
    await io.writeFile(tempParent, change.updated, { flag: 'wx' });
    await io.chmod(tempParent, prepared.parentStat.mode);
    await io.copyFile(parentFile, backup, constants.COPYFILE_EXCL);
    backupMade = true;
    if (options.signal?.aborted) throw fail('cancelled', 'Module creation cancelled.');
    const currentStat = await physicalFile(parentFile, io);
    if (currentStat.dev !== prepared.parentStat.dev || currentStat.ino !== prepared.parentStat.ino ||
        hash(await io.readFile(parentFile)) !== hash(original) ||
        hash(await io.readFile(backup)) !== hash(original)) {
      throw fail('parent-changed', 'The parent build changed after review.');
    }
    await assertReviewedModelUnchanged(prepared, io);
    if (options.signal?.aborted) throw fail('cancelled', 'Module creation cancelled.');
    try { await io.lstat(target); throw fail('destination-exists', 'The module folder now exists.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await io.rename(stagePath, target);
    staged = false; targetCreated = true;
    if (options.signal?.aborted) throw fail('cancelled', 'Module creation cancelled.');
    await io.rename(tempParent, parentFile);
    parentReplaced = true;
    if (hash(await io.readFile(parentFile)) !== hash(change.updated)) {
      throw fail('apply-failed', 'The parent build replacement could not be verified.');
    }
    const graph = verifiedModuleGraph(root, prepared.model, [root]);
    if (!graph?.members.includes(target)) {
      throw fail('apply-failed', 'The new module is not part of the reviewed build graph.');
    }
    result = { status: 'created', root, modulePath: target, model: prepared.model,
      refresh: refreshPlan(prepared, graph) };
  } catch (error) {
    let rollbackFailed = false;
    if (parentReplaced && backupMade) {
      try {
        if (hash(await io.readFile(parentFile)) !== hash(change.updated)) throw Error('parent-modified');
        await io.rename(backup, parentFile);
        backupMade = false;
      } catch { rollbackFailed = true; }
    }
    if (targetCreated) {
      try {
        if (!safeChild(root, target, name) || !await generatedTreeUnchanged(target, files, io)) {
          throw Error('module-modified');
        }
        await io.rm(target, { recursive: true, force: true });
        targetCreated = false;
      } catch { rollbackFailed = true; }
    }
    result = rollbackFailed
      ? { status: 'recovery-required', code: 'rollback-failed',
        message: 'A partial module change needs manual review before continuing.',
        parentBuildFile: parentFile, modulePath: target, backupPath: backupMade ? backup : null }
      : error.code === 'cancelled' ? { status: 'cancelled' }
        : { status: 'failed', code: coded(error), message: error.message };
  } finally {
    if (staged && safeChild(root, stagePath, stagePrefix)) {
      try {
        if (!await generatedTreeUnchanged(stagePath, files, io, true)) throw Error('stage-modified');
        await io.rm(stagePath, { recursive: true, force: true });
      }
      catch { result = { status: 'recovery-required', code: 'cleanup-failed',
        message: 'A temporary module folder needs manual review.', stagePath }; }
    }
    for (const file of [tempParent,
      backupMade && (!parentReplaced || result?.status !== 'recovery-required') ? backup : null]) {
      if (!file) continue;
      try { await io.unlink(file); }
      catch (error) { if (error.code !== 'ENOENT') result = { status: 'recovery-required',
        code: 'cleanup-failed', message: 'A temporary build file needs manual review.', file }; }
    }
    if (lock) {
      try { await lock.close(); await io.unlink(lockPath); }
      catch { result = { status: 'recovery-required', code: 'lock-cleanup-failed',
        message: 'The module creation lock needs manual review.', lockPath }; }
    }
  }
  if (result.status !== 'created' || typeof options.refresh !== 'function') return result;
  try {
    await options.refresh(result.refresh);
    return { ...result, refreshStatus: 'completed' };
  } catch {
    return { ...result, status: 'created-refresh-required', refreshStatus: 'failed',
      message: 'The module files were created, but Java project refresh needs retry.' };
  }
}

module.exports = { reviewNewModule, createNewModule, mavenParent, gradleParent,
  generatedTreeUnchanged, safeChild };
