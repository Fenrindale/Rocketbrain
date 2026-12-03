'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { inspectJdk } = require('./new-project-core');
const { verifyProjectReview, reviewExistingSourcesConfiguration } = require('./project-import');

const LIBRARY_LIMIT = 32;
const LIBRARY_BYTES = 128 * 1024 * 1024;
const XML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const fail = (code, message) => Object.assign(Error(message), { code });
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
const nested = (root, child) => {
  const relative = path.relative(root, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};

function digest(file) {
  const hash = crypto.createHash('sha256');
  const input = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(64 * 1024);
  try {
    for (;;) {
      const length = fs.readSync(input, buffer, 0, buffer.length, null);
      if (!length) break;
      hash.update(buffer.subarray(0, length));
    }
  } finally { fs.closeSync(input); }
  return hash.digest('hex');
}

function existingSourceLibraries(review) {
  const current = verifyProjectReview(review);
  const candidates = [];
  let total = 0, scanned = 0;
  const pending = ['lib', 'libs'].map(name => ({ relative: name, depth: 0 }));
  while (pending.length) {
    const { relative, depth } = pending.shift();
    const directory = path.join(current.root, relative);
    let stat;
    try { stat = fs.lstatSync(directory); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name))) {
      if (++scanned > 2000) throw fail('library-limit', 'Review at most 2000 library directory entries.');
      if (entry.isSymbolicLink()) continue;
      const child = path.join(relative, entry.name), file = path.join(current.root, child);
      if (entry.isDirectory()) {
        if (depth < 2) pending.push({ relative: child, depth: depth + 1 });
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.jar')) {
        const jar = fs.lstatSync(file);
        if (!jar.isFile() || jar.isSymbolicLink() || jar.size > 64 * 1024 * 1024) continue;
        if (candidates.length + 1 > LIBRARY_LIMIT || (total += jar.size) > LIBRARY_BYTES) {
          throw fail('library-limit', 'Review at most 32 local JARs totaling 128 MiB.');
        }
        candidates.push(Object.freeze({ relative: child.split(path.sep).join('/'),
          size: jar.size, sha256: digest(file) }));
      }
    }
  }
  return Object.freeze(candidates);
}

function normalizedConfiguration(review, configuration) {
  const checked = reviewExistingSourcesConfiguration(review, configuration);
  if (configuration.reviewId !== checked.reviewId || configuration.root !== checked.root ||
      configuration.nextStep !== 'libraries' || !same(configuration.location, checked.location) ||
      configuration.name !== checked.name || configuration.format !== checked.format ||
      JSON.stringify(configuration.sourceRoots) !== JSON.stringify(checked.sourceRoots)) {
    throw fail('review-changed', 'Review the project configuration again before creating.');
  }
  return checked;
}

async function prepareExistingSourcesProject(review, configuration, choices) {
  const current = verifyProjectReview(review), config = normalizedConfiguration(review, configuration);
  if (current.available.length || current.existingSources?.nestedBuildFile) {
    throw fail('external-model', 'Choose a folder without a Maven, Gradle or Eclipse build model for this creation path.');
  }
  if (!current.existingSources?.triggerFile || !same(current.root, config.location)) {
    throw fail('location', 'Create this Java project in its reviewed source directory. Separate metadata locations need their own module review.');
  }
  if (!config.sourceRoots.length) throw fail('source-roots', 'Select at least one source root.');
  if (!choices || typeof choices !== 'object' ||
      typeof choices.moduleName !== 'string' || !choices.moduleName.trim() ||
      choices.moduleName.length > 120 || /[<>:"/\\|?*\x00-\x1f]/.test(choices.moduleName) ||
      /[. ]$/.test(choices.moduleName) ||
      /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(choices.moduleName) ||
      !Array.isArray(choices.libraries) || new Set(choices.libraries).size !== choices.libraries.length ||
      choices.libraries.length > LIBRARY_LIMIT || !Array.isArray(choices.frameworks) ||
      choices.frameworks.length) {
    throw fail('options', 'Review one module, local libraries and available framework support before creating.');
  }
  const available = existingSourceLibraries(review);
  const selected = choices.libraries.map(relative => available.find(item => item.relative === relative));
  if (selected.some(item => !item)) throw fail('libraries', 'A selected library changed. Review local JARs again.');
  const sdk = choices.sdk;
  if (!sdk || typeof sdk.path !== 'string' || !path.isAbsolute(sdk.path) ||
      typeof sdk.name !== 'string' || !/^JavaSE-(?:1\.8|\d{1,2})$/.test(sdk.name)) {
    throw fail('sdk', 'Choose a configured local Java SDK.');
  }
  const sdkStat = fs.lstatSync(sdk.path);
  if (!sdkStat.isDirectory() || sdkStat.isSymbolicLink()) throw fail('sdk', 'Choose a physical local Java SDK.');
  const version = await inspectJdk(sdk.path);
  if (sdk.name !== (version === 8 ? 'JavaSE-1.8' : 'JavaSE-' + version)) {
    throw fail('sdk', 'The selected SDK version changed. Choose it again.');
  }
  const projectFile = config.format === 'file' ? config.name + '.rbproject' :
    path.join('.rocketbrain', 'project.json');
  const project = { version: 1, name: config.name, format: config.format,
    sourceRoots: [...config.sourceRoots], libraries: selected.map(item => item.relative),
    moduleName: choices.moduleName, sdk: sdk.name, frameworks: [] };
  const classpath = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>',
    ...project.sourceRoots.map(relative => `  <classpathentry kind="src" path="${XML(relative === '.' ? '' : relative)}"/>`),
    ...project.libraries.map(relative => `  <classpathentry kind="lib" path="${XML(relative)}"/>`),
    `  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER/org.eclipse.jdt.internal.debug.ui.launcher.StandardVMType/${sdk.name}"/>`,
    '  <classpathentry kind="output" path=".rocketbrain-out"/>', '</classpath>', ''].join('\n');
  const eclipse = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>',
    `  <name>${XML(choices.moduleName)}</name>`, '  <comment></comment>',
    '  <projects></projects>', '  <buildSpec>',
    '    <buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand>',
    '  </buildSpec>', '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>',
    '</projectDescription>', ''].join('\n');
  const files = Object.freeze([
    ['.project', eclipse], ['.classpath', classpath], [projectFile, JSON.stringify(project, null, 2) + '\n']
  ]);
  const reviewId = crypto.createHash('sha256').update(JSON.stringify([current.reviewId, config,
    selected.map(item => [item.relative, item.sha256]), sdk.name, fs.realpathSync.native(sdk.path),
    files.map(([name, data]) => [name, crypto.createHash('sha256').update(data).digest('hex')])])).digest('hex');
  return Object.freeze({ status: 'ready', root: current.root, name: config.name, format: config.format,
    sourceRoots: Object.freeze([...config.sourceRoots]), libraries: Object.freeze(selected),
    sdk: Object.freeze({ name: sdk.name, path: fs.realpathSync.native(sdk.path) }),
    projectFile, files, reviewId });
}

function metadataExists(root, files) {
  return files.some(([relative]) => fs.existsSync(path.join(root, relative))) ||
    fs.existsSync(path.join(root, '.rocketbrain'));
}

async function createExistingSourcesProject(review, configuration, choices, expectedReviewId) {
  let plan;
  try { plan = await prepareExistingSourcesProject(review, configuration, choices); }
  catch (error) { return { status: 'failed', code: error.code || 'invalid-request', message: error.message }; }
  if (expectedReviewId !== plan.reviewId) {
    return { status: 'failed', code: 'review-changed', message: 'Review the current project options before creating.' };
  }
  const root = plan.root;
  if (metadataExists(root, plan.files)) {
    return { status: 'failed', code: 'metadata-exists',
      message: 'Existing project metadata would be replaced. Review it before importing this folder.' };
  }
  const prefix = '.rocketbrain-import-';
  let stage;
  const linked = [];
  try {
    stage = fs.mkdtempSync(path.join(root, prefix));
    for (const [relative, data] of plan.files) {
      const target = path.join(stage, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data, { flag: 'wx' });
    }
    if (metadataExists(root, plan.files)) throw fail('metadata-exists', 'Existing project metadata appeared during creation.');
    for (const [relative] of plan.files.filter(([name]) => name !== plan.projectFile)) {
      const staged = path.join(stage, relative), target = path.join(root, relative);
      fs.linkSync(staged, target);
      linked.push([staged, target]);
    }
    const stagedMetadata = path.join(stage, plan.projectFile);
    const targetMetadata = path.join(root, plan.projectFile);
    if (plan.format === 'directory') {
      const source = path.dirname(stagedMetadata), target = path.dirname(targetMetadata);
      if (!nested(root, source) || !nested(root, target)) throw fail('creation-failed', 'Invalid project metadata location.');
      fs.renameSync(source, target);
    } else fs.linkSync(stagedMetadata, targetMetadata);
    return { status: 'created', root, name: plan.name, format: plan.format,
      sourceRoots: plan.sourceRoots, libraries: plan.libraries.map(item => item.relative),
      sdk: plan.sdk, metadataPath: targetMetadata };
  } catch (error) {
    for (const [staged, target] of linked.reverse()) {
      try {
        const left = fs.statSync(staged), right = fs.statSync(target);
        if (left.dev === right.dev && left.ino === right.ino) fs.unlinkSync(target);
      } catch { /* Leave an externally changed file in place. */ }
    }
    return { status: 'failed', code: error.code === 'EEXIST' ? 'metadata-exists' :
      error.code || 'creation-failed', message: error.code === 'EEXIST' ?
      'Existing project metadata would be replaced.' : error.message };
  } finally {
    if (stage && nested(root, stage) && path.basename(stage).startsWith(prefix)) {
      try {
        const stat = fs.lstatSync(stage);
        if (stat.isDirectory() && !stat.isSymbolicLink() && nested(root, fs.realpathSync.native(stage))) {
          fs.rmSync(stage, { recursive: true, force: true });
        }
      } catch { /* The staged path may already have been removed. */ }
    }
  }
}

module.exports = { existingSourceLibraries, prepareExistingSourcesProject, createExistingSourcesProject };
