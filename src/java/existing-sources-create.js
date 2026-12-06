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
const IDEA_METADATA_ENTRY_LIMIT = 256;
const IDEA_METADATA_BYTE_LIMIT = 64 * 1024 * 1024;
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

function inspectExistingIdeaMetadata(root, moduleRoots = []) {
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() ||
      !same(root, fs.realpathSync.native(root))) {
    throw fail('metadata-unsafe', 'Choose a physical project folder before reviewing existing metadata.');
  }
  const entries = fs.readdirSync(root, { withFileTypes: true });
  if (entries.length > 4096) throw fail('metadata-limit', 'Review a project folder with at most 4096 direct entries.');
  if (!Array.isArray(moduleRoots) || moduleRoots.length > MODULE_LIMIT * 2 ||
      moduleRoots.some(value => typeof value !== 'string' || value.length > 256 ||
        value !== '.' && (path.isAbsolute(value) || /^[A-Za-z]:/.test(value) ||
          value.split(/[\\/]/).some(part => !part || part === '.' || part === '..')))) {
    throw fail('metadata-unsafe', 'Review physical module directories before inspecting IntelliJ metadata.');
  }
  const targets = entries.filter(entry => entry.name.toLowerCase() === '.idea' ||
    entry.name.toLowerCase().endsWith('.iml')).map(entry =>
    ({ name: entry.name, entry }));
  for (const moduleRoot of new Set(moduleRoots.filter(value => value !== '.'))) {
    const directory = path.resolve(root, moduleRoot);
    if (!nested(root, directory)) throw fail('metadata-unsafe', 'A module directory leaves the reviewed project.');
    let stat;
    try { stat = fs.lstatSync(directory); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        !same(directory, fs.realpathSync.native(directory))) {
      throw fail('metadata-unsafe', 'Choose physical module directories before inspecting metadata.');
    }
    const children = fs.readdirSync(directory, { withFileTypes: true });
    if (children.length > 4096) throw fail('metadata-limit', 'Review a module folder with at most 4096 direct entries.');
    for (const entry of children.filter(item => item.name.toLowerCase().endsWith('.iml'))) {
      targets.push({ name: path.join(moduleRoot, entry.name), entry });
    }
  }
  targets.sort((a, b) => a.name.localeCompare(b.name));
  if (targets.some(({ name, entry }) => name.toLowerCase() === '.idea' && !entry.isDirectory() ||
      name.toLowerCase().endsWith('.iml') && !entry.isFile())) {
    throw fail('metadata-unsafe', 'Existing .idea must be a directory and .iml entries must be files.');
  }
  const records = [];
  let bytes = 0;
  const visit = (relative, depth) => {
    if (depth > 8 || records.length >= IDEA_METADATA_ENTRY_LIMIT) {
      throw fail('metadata-limit', 'Existing IntelliJ metadata exceeds the bounded review.');
    }
    const absolute = path.join(root, relative);
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink() || !same(absolute, fs.realpathSync.native(absolute)) ||
        !stat.isDirectory() && !stat.isFile()) {
      throw fail('metadata-unsafe', 'Existing IntelliJ metadata contains a link or unsupported file.');
    }
    const name = relative.split(path.sep).join('/');
    if (stat.isFile()) {
      bytes += stat.size;
      if (bytes > IDEA_METADATA_BYTE_LIMIT) {
        throw fail('metadata-limit', 'Existing IntelliJ metadata exceeds 64 MiB.');
      }
      records.push({ name, kind: 'file', size: stat.size, sha256: digest(absolute) });
    } else {
      records.push({ name, kind: 'directory' });
      const children = fs.readdirSync(absolute).sort();
      for (const child of children) visit(path.join(relative, child), depth + 1);
    }
  };
  for (const target of targets) visit(target.name, 0);
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');
  return Object.freeze({ paths: Object.freeze(targets.map(entry => entry.name.split(path.sep).join('/'))), fingerprint,
    entries: records.length, bytes });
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
  const moduleRoots = [...new Set(current.sourceRoots.map(item => item.moduleRoot || '.'))];
  const existingMetadata = inspectExistingIdeaMetadata(current.root, moduleRoots);
  if (choices.replaceExistingMetadata === true &&
      choices.existingMetadataFingerprint !== existingMetadata.fingerprint) {
    throw fail('review-changed', 'Existing IntelliJ metadata changed. Review the replacement again.');
  }
  if (existingMetadata.paths.length && choices.replaceExistingMetadata !== true) {
    throw fail('metadata-confirmation-required',
      'Review the existing .idea and .iml files and choose Yes before replacing their active metadata.');
  }
  if (existingMetadata.paths.length && config.format !== 'directory') {
    throw fail('metadata-format', 'Choose directory-based format to replace existing .idea and .iml metadata.');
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
  const ideaModulePath = module => (module.root === '.' ? '' : module.root + '/') + module.name + '.iml';
  const ideaFiles = existingMetadata.paths.length ? [
    [path.join('.idea', 'misc.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>\n<project version="4"><component name="ProjectRootManager" version="2" project-jdk-name="${XML(sdk.name)}" project-jdk-type="JavaSDK"/></project>\n`],
    [path.join('.idea', 'modules.xml'),
      ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">',
        '  <component name="ProjectModuleManager"><modules>',
        ...modules.map(module => `    <module fileurl="file://$PROJECT_DIR$/${XML(ideaModulePath(module))}" filepath="$PROJECT_DIR$/${XML(ideaModulePath(module))}"/>`),
        '  </modules></component>', '</project>', ''].join('\n')],
    ...modules.map(module => {
      const directory = path.resolve(current.root, module.root);
      const fromModule = relative => path.relative(directory, path.resolve(current.root, relative))
        .split(path.sep).join('/');
      const sourceLines = module.sourceRoots.map(relative => {
        const within = fromModule(relative);
        const role = current.sourceRoots.find(item => item.relative === relative)?.role || '';
        return `    <sourceFolder url="file://$MODULE_DIR$${within ? '/' + XML(within) : ''}" isTestSource="${/test/i.test(role)}"/>`;
      });
      const libraryLines = selected.map(item =>
        `  <orderEntry type="module-library"><library><CLASSES><root url="jar://$MODULE_DIR$/${XML(fromModule(item.relative))}!/"/></CLASSES><JAVADOC/><SOURCES/></library></orderEntry>`);
      const data = ['<?xml version="1.0" encoding="UTF-8"?>',
        '<module type="JAVA_MODULE" version="4">',
        ' <component name="NewModuleRootManager" inherit-compiler-output="false">',
        `  <output url="file://$MODULE_DIR$/${XML(module.output)}"/>`,
        '  <content url="file://$MODULE_DIR$">', ...sourceLines, '  </content>',
        '  <orderEntry type="inheritedJdk"/>',
        '  <orderEntry type="sourceFolder" forTests="false"/>',
        ...module.dependsOn.map(root =>
          `  <orderEntry type="module" module-name="${XML(moduleByRoot.get(root).name)}"/>`),
        ...libraryLines, ' </component>', '</module>', ''].join('\n');
      return [ideaModulePath(module), data];
    })
  ] : [];
  const files = Object.freeze([...moduleFiles, ...ideaFiles,
    [projectFile, JSON.stringify(project, null, 2) + '\n']]);
  const reviewId = crypto.createHash('sha256').update(JSON.stringify([current.reviewId, config,
    existingMetadata.fingerprint,
    selected.map(item => [item.relative, item.sha256]), frameworkFiles,
    sdk.name, fs.realpathSync.native(sdk.path),
    files.map(([name, data]) => [name, crypto.createHash('sha256').update(data).digest('hex')])])).digest('hex');
  return Object.freeze({ status: 'ready', root: current.root, name: config.name, format: config.format,
    existingMetadata, moduleRoots,
    sourceRoots: Object.freeze([...config.sourceRoots]), libraries: Object.freeze(selected),
    modules,
    sdk: Object.freeze({ name: sdk.name, path: fs.realpathSync.native(sdk.path) }),
    frameworks: Object.freeze([...choices.frameworks]),
    projectFile, files, reviewId });
}

function metadataExists(root, files, replaceable = []) {
  const replaceableNames = new Set(replaceable.map(name => name.toLowerCase()));
  return files.some(([relative]) =>
    !replaceableNames.has(relative.toLowerCase().split(path.sep).join('/')) &&
      !replaceableNames.has(relative.split(/[\\/]/)[0].toLowerCase()) &&
      fs.existsSync(path.join(root, relative))) ||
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
  try {
    if (inspectExistingIdeaMetadata(root, plan.moduleRoots).fingerprint !== plan.existingMetadata.fingerprint) {
      return { status: 'failed', code: 'review-changed',
        message: 'Existing IntelliJ metadata changed. Review it again before creating.' };
    }
  } catch (error) {
    return { status: 'failed', code: error.code || 'metadata-unsafe', message: error.message };
  }
  if (metadataExists(root, plan.files, plan.existingMetadata.paths)) {
    return { status: 'failed', code: 'metadata-exists',
      message: 'Existing project metadata would be replaced. Review it before importing this folder.' };
  }
  const prefix = '.rocketbrain-import-';
  let stage;
  const linked = [];
  const moved = [];
  let installedDirectory;
  let installedIdeaDirectory;
  let preserveStage = false;
  try {
    stage = fs.mkdtempSync(path.join(root, prefix));
    for (const [relative, data] of plan.files) {
      const target = path.join(stage, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data, { flag: 'wx' });
    }
    if (metadataExists(root, plan.files, plan.existingMetadata.paths)) {
      throw fail('metadata-exists', 'Existing project metadata appeared during creation.');
    }
    if (inspectExistingIdeaMetadata(root, plan.moduleRoots).fingerprint !== plan.existingMetadata.fingerprint) {
      throw fail('review-changed', 'Existing IntelliJ metadata changed during creation.');
    }
    if (plan.existingMetadata.paths.length) {
      const previous = path.join(stage, 'previous');
      fs.mkdirSync(previous);
      for (const name of plan.existingMetadata.paths) {
        fs.mkdirSync(path.dirname(path.join(previous, name)), { recursive: true });
        fs.renameSync(path.join(root, name), path.join(previous, name));
        moved.push(name);
      }
      if (inspectExistingIdeaMetadata(previous, plan.moduleRoots).fingerprint !== plan.existingMetadata.fingerprint) {
        throw fail('review-changed', 'Existing IntelliJ metadata changed while being staged.');
      }
    }
    for (const [relative] of plan.files.filter(([name]) =>
      name !== plan.projectFile && name.split(/[\\/]/)[0] !== '.idea')) {
      const staged = path.join(stage, relative), target = path.join(root, relative);
      const parent = path.dirname(target), realParent = fs.realpathSync.native(parent);
      if (!same(parent, realParent) || !(same(root, realParent) || nested(root, realParent))) {
        throw fail('creation-failed', 'A module metadata directory changed during creation.');
      }
      fs.linkSync(staged, target);
      linked.push([staged, target]);
    }
    if (plan.existingMetadata.paths.length) {
      const source = path.join(stage, '.idea'), target = path.join(root, '.idea');
      if (fs.existsSync(target)) throw fail('metadata-exists', 'An IntelliJ metadata directory appeared during creation.');
      fs.renameSync(source, target);
      installedIdeaDirectory = target;
    }
    const stagedMetadata = path.join(stage, plan.projectFile);
    const targetMetadata = path.join(root, plan.projectFile);
    if (plan.format === 'directory') {
      const source = path.dirname(stagedMetadata), target = path.dirname(targetMetadata);
      if (!nested(root, source) || !nested(root, target)) throw fail('creation-failed', 'Invalid project metadata location.');
      fs.renameSync(source, target);
      installedDirectory = target;
    } else {
      fs.linkSync(stagedMetadata, targetMetadata);
      linked.push([stagedMetadata, targetMetadata]);
    }
    let previousMetadataPath;
    if (moved.length) {
      previousMetadataPath = path.join(root, '.rocketbrain-previous-' + path.basename(stage).slice(prefix.length));
      if (fs.existsSync(previousMetadataPath)) {
        throw fail('metadata-exists', 'A metadata recovery folder appeared during creation.');
      }
      fs.renameSync(path.join(stage, 'previous'), previousMetadataPath);
    }
    return { status: 'created', root, name: plan.name, format: plan.format,
      sourceRoots: plan.sourceRoots, libraries: plan.libraries.map(item => item.relative),
      modules: plan.modules, sdk: plan.sdk, frameworks: plan.frameworks,
      metadataPath: targetMetadata, ...(previousMetadataPath && { previousMetadataPath }) };
  } catch (error) {
    const rollbackErrors = [];
    if (installedDirectory) {
      try { fs.renameSync(installedDirectory, path.join(stage, '.rocketbrain')); }
      catch (rollbackError) { rollbackErrors.push(rollbackError.message); }
    }
    if (installedIdeaDirectory) {
      try { fs.renameSync(installedIdeaDirectory, path.join(stage, '.idea')); }
      catch (rollbackError) { rollbackErrors.push(rollbackError.message); }
    }
    for (const [staged, target] of linked.reverse()) {
      try {
        const left = fs.statSync(staged), right = fs.statSync(target);
        if (left.dev === right.dev && left.ino === right.ino) fs.unlinkSync(target);
        else rollbackErrors.push(target + ': generated file changed during rollback.');
      } catch (rollbackError) {
        if (fs.existsSync(target)) rollbackErrors.push(target + ': ' + rollbackError.message);
      }
    }
    for (const name of moved.reverse()) {
      try {
        if (fs.existsSync(path.join(root, name))) {
          throw fail('metadata-exists', 'A project metadata path reappeared during rollback.');
        }
        fs.renameSync(path.join(stage, 'previous', name), path.join(root, name));
      }
      catch (rollbackError) { rollbackErrors.push(name + ': ' + rollbackError.message); }
    }
    preserveStage = rollbackErrors.length > 0;
    if (preserveStage) {
      return { status: 'failed', code: 'rollback-incomplete',
        message: 'Creation failed and existing metadata could not be fully restored. Recover it from ' + stage,
        recoveryPath: stage };
    }
    return { status: 'failed', code: error.code === 'EEXIST' ? 'metadata-exists' :
      error.code || 'creation-failed', message: error.code === 'EEXIST' ?
      'Existing project metadata would be replaced.' : error.message };
  } finally {
    if (!preserveStage && stage && nested(root, stage) && path.basename(stage).startsWith(prefix)) {
      try {
        const stat = fs.lstatSync(stage);
        if (stat.isDirectory() && !stat.isSymbolicLink() && nested(root, fs.realpathSync.native(stage))) {
          fs.rmSync(stage, { recursive: true, force: true });
        }
      } catch { /* The staged path may already have been removed. */ }
    }
  }
}

module.exports = { existingSourceLibraries, inspectExistingIdeaMetadata,
  prepareExistingSourcesProject, createExistingSourcesProject };
