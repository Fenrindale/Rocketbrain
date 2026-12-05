'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { inspectJdk } = require('./new-project-core');
const { verifyProjectReview, reviewExistingSourcesConfiguration } = require('./project-import');
const { detectExistingSourcesFrameworks } = require('./existing-sources-frameworks');

const LIBRARY_LIMIT = 32;
const LIBRARY_BYTES = 128 * 1024 * 1024;
const MODULE_LIMIT = 16;
const XML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const fail = (code, message) => Object.assign(Error(message), { code });
const same = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
const nested = (root, child) => {
  const relative = path.relative(root, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};
const validModuleName = value => typeof value === 'string' && value.trim() &&
  value.length <= 120 && !/[<>:"/\\|?*\x00-\x1f]/.test(value) && !/[. ]$/.test(value) &&
  !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(value);

function reviewedModules(current, config, choices) {
  const requested = choices.modules === undefined
    ? [{ root: '.', name: choices.moduleName, sourceRoots: config.sourceRoots,
      output: choices.output || '.rocketbrain-out' }]
    : choices.modules;
  if (!Array.isArray(requested) || !requested.length || requested.length > MODULE_LIMIT) {
    throw fail('modules', 'Select one to sixteen reviewed Java modules.');
  }
  const assigned = new Set(), names = new Set(), roots = new Set();
  const modules = requested.map(item => {
    if (!item || !validModuleName(item.name) || typeof item.root !== 'string' ||
        !Array.isArray(item.sourceRoots) || !item.sourceRoots.length) {
      throw fail('modules', 'Review each module name, location and source roots.');
    }
    const root = item.root.replace(/\\/g, '/');
    const candidates = new Set(current.sourceRoots.map(source => source.moduleRoot || '.'));
    if (root !== '.' && (!candidates.has(root) || path.isAbsolute(root) ||
        root.split('/').some(segment => !segment || segment === '.' || segment === '..'))) {
      throw fail('modules', 'Choose module directories found in the reviewed source tree.');
    }
    const directory = path.resolve(current.root, root);
    if (root !== '.' && !nested(current.root, directory)) {
      throw fail('modules', 'A module directory leaves the reviewed project.');
    }
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        !same(fs.realpathSync.native(directory), directory)) {
      throw fail('modules', 'Choose physical module directories in the reviewed project.');
    }
    const key = process.platform === 'win32' ? directory.toLowerCase() : directory;
    const nameKey = item.name.toLowerCase();
    if (roots.has(key) || names.has(nameKey)) throw fail('modules', 'Module names and directories must be unique.');
    roots.add(key); names.add(nameKey);
    const output = item.output || '.rocketbrain-out';
    if (typeof output !== 'string' || !output || path.isAbsolute(output) ||
        /^[A-Za-z]:/.test(output) || output.split(/[\\/]/).some(segment =>
          !segment || segment === '.' || segment === '..' || /[. ]$/.test(segment) ||
          ['.git', '.rocketbrain', '.project', '.classpath'].includes(segment.toLowerCase()) ||
          segment.toLowerCase().startsWith('.rocketbrain-import-') ||
          /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(segment)) ||
        output.length > 256) {
      throw fail('output', 'Choose a relative output folder inside each module.');
    }
    const dependsOn = item.dependsOn === undefined ? [] : item.dependsOn;
    if (!Array.isArray(dependsOn) || dependsOn.length >= MODULE_LIMIT ||
        dependsOn.some(value => typeof value !== 'string') ||
        new Set(dependsOn).size !== dependsOn.length) {
      throw fail('modules', 'Review each module dependency only once.');
    }
    const sources = [];
    for (const relative of item.sourceRoots) {
      const source = path.resolve(current.root, relative);
      if (!config.sourceRoots.includes(relative) || assigned.has(relative) ||
          !(nested(directory, source) || relative === '.' && root === '.')) {
        throw fail('modules', 'Assign each selected source root to one owning module.');
      }
      assigned.add(relative);
      sources.push(relative);
    }
    if (sources.some(relative => {
      const source = path.resolve(current.root, relative);
      const target = path.resolve(directory, output);
      return relative !== '.' && (same(source, target) || nested(source, target) || nested(target, source));
    })) throw fail('output', 'The module output folder overlaps a source root.');
    return Object.freeze({ root, name: item.name, sourceRoots: Object.freeze(sources), output,
      dependsOn: Object.freeze([...dependsOn]) });
  });
  if (assigned.size !== config.sourceRoots.length ||
      config.sourceRoots.some(relative => !assigned.has(relative))) {
    throw fail('modules', 'Assign every selected source root to a module.');
  }
  for (const left of modules) for (const right of modules) {
    if (left !== right && nested(path.resolve(current.root, left.root),
      path.resolve(current.root, right.root))) {
      throw fail('modules', 'Choose separate module directories without nesting.');
    }
  }
  const byRoot = new Map(modules.map(module => [module.root, module]));
  for (const module of modules) for (const dependency of module.dependsOn) {
    if (dependency === module.root || !byRoot.has(dependency)) {
      throw fail('modules', 'Choose other modules from this reviewed project as dependencies.');
    }
  }
  const visiting = new Set(), visited = new Set();
  const visit = module => {
    if (visiting.has(module.root)) throw fail('modules', 'Module dependencies cannot form a cycle.');
    if (visited.has(module.root)) return;
    visiting.add(module.root);
    for (const dependency of module.dependsOn) visit(byRoot.get(dependency));
    visiting.delete(module.root);
    visited.add(module.root);
  };
  for (const module of modules) visit(module);
  return Object.freeze(modules);
}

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
  const moduleRoots = [...new Set(['.', ...current.sourceRoots.map(item => item.moduleRoot || '.')])];
  const pending = moduleRoots.flatMap(root => ['lib', 'libs'].map(name =>
    ({ relative: path.join(root, name), depth: 0 })));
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
  if (current.available.length || current.existingSources?.nestedBuildFile && !current.netBeansAnt) {
    throw fail('external-model', 'Choose a folder without a Maven, Gradle, Eclipse or unsupported Ant build model for this creation path.');
  }
  if (!current.existingSources?.triggerFile || !same(current.root, config.location)) {
    throw fail('location', 'Create this Java project in its reviewed source directory. Separate metadata locations need their own module review.');
  }
  if (!config.sourceRoots.length) throw fail('source-roots', 'Select at least one source root.');
  if (!choices || typeof choices !== 'object' ||
      !Array.isArray(choices.libraries) || new Set(choices.libraries).size !== choices.libraries.length ||
      choices.libraries.length > LIBRARY_LIMIT || !Array.isArray(choices.frameworks) ||
      choices.frameworks.length > 1 || new Set(choices.frameworks).size !== choices.frameworks.length ||
      choices.frameworks.some(value => value !== 'spring')) {
    throw fail('options', 'Review Java modules, local libraries and available framework support before creating.');
  }
  const modules = reviewedModules(current, config, choices);
  if (choices.frameworks.length && modules.length !== 1) {
    throw fail('frameworks', 'Select Spring support in a project with one reviewed Java module.');
  }
  const frameworkCandidate = choices.frameworks.length
    ? detectExistingSourcesFrameworks(review, config.sourceRoots).find(item => item.id === 'spring') : null;
  if (choices.frameworks.length && !frameworkCandidate) {
    throw fail('frameworks', 'Spring configuration is no longer detected in the selected sources. Review the Frameworks page again.');
  }
  const frameworkFiles = frameworkCandidate?.files.map(item => ({
    relative: item.relative, kind: item.kind, sha256: item.sha256 })) || [];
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
  const project = { version: modules.length === 1 ? 1 : 2, name: config.name, format: config.format,
    sourceRoots: [...config.sourceRoots], libraries: selected.map(item => item.relative),
    ...(modules.length === 1 && { moduleName: modules[0].name }),
    modules: modules.map(item => ({ ...item })), sdk: sdk.name, sdkPath: fs.realpathSync.native(sdk.path),
    frameworks: [...choices.frameworks],
    ...(frameworkCandidate && { frameworkFiles: frameworkFiles.map(item => ({
      relative: item.relative, kind: item.kind })),
    frameworkScanIncomplete: frameworkCandidate.incomplete }) };
  const moduleByRoot = new Map(modules.map(module => [module.root, module]));
  const moduleFiles = modules.flatMap(module => {
    const directory = path.resolve(current.root, module.root);
    const within = relative => path.relative(directory, path.resolve(current.root, relative))
      .split(path.sep).join('/');
    const classpath = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>',
      ...module.sourceRoots.map(relative => `  <classpathentry kind="src" path="${XML(relative === '.' ? '' : within(relative))}"/>`),
      ...module.dependsOn.map(root => `  <classpathentry kind="src" path="/${XML(moduleByRoot.get(root).name)}"/>`),
      ...selected.map(item => {
        const relative = within(item.relative);
        const entry = relative.startsWith('../') || relative === '..'
          ? path.resolve(current.root, item.relative) : relative;
        return `  <classpathentry kind="lib" path="${XML(entry)}"/>`;
      }),
      `  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER/org.eclipse.jdt.internal.debug.ui.launcher.StandardVMType/${sdk.name}"/>`,
      `  <classpathentry kind="output" path="${XML(module.output)}"/>`, '</classpath>', ''].join('\n');
    const eclipse = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>',
      `  <name>${XML(module.name)}</name>`, '  <comment></comment>',
      '  <projects>',
      ...module.dependsOn.map(root => `    <project>${XML(moduleByRoot.get(root).name)}</project>`),
      '  </projects>', '  <buildSpec>',
      '    <buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand>',
      '  </buildSpec>', '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>',
      '</projectDescription>', ''].join('\n');
    const prefix = module.root === '.' ? '' : module.root + '/';
    return [[prefix + '.project', eclipse], [prefix + '.classpath', classpath]];
  });
  const files = Object.freeze([...moduleFiles, [projectFile, JSON.stringify(project, null, 2) + '\n']]);
  const reviewId = crypto.createHash('sha256').update(JSON.stringify([current.reviewId, config,
    selected.map(item => [item.relative, item.sha256]), frameworkFiles,
    sdk.name, fs.realpathSync.native(sdk.path),
    files.map(([name, data]) => [name, crypto.createHash('sha256').update(data).digest('hex')])])).digest('hex');
  return Object.freeze({ status: 'ready', root: current.root, name: config.name, format: config.format,
    sourceRoots: Object.freeze([...config.sourceRoots]), libraries: Object.freeze(selected),
    modules,
    sdk: Object.freeze({ name: sdk.name, path: fs.realpathSync.native(sdk.path) }),
    frameworks: Object.freeze([...choices.frameworks]),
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
      const parent = path.dirname(target), realParent = fs.realpathSync.native(parent);
      if (!same(parent, realParent) || !(same(root, realParent) || nested(root, realParent))) {
        throw fail('creation-failed', 'A module metadata directory changed during creation.');
      }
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
      modules: plan.modules, sdk: plan.sdk, frameworks: plan.frameworks,
      metadataPath: targetMetadata };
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
