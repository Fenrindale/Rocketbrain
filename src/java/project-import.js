'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { buildFingerprint, fail, hash, local, verifiedModuleGraph } = require('./workbench-model');

const descriptors = Object.freeze([
  { file: 'pom.xml', model: 'maven', label: 'Maven' },
  { file: 'build.gradle', model: 'gradle', label: 'Gradle (Groovy)' },
  { file: 'build.gradle.kts', model: 'gradle', label: 'Gradle (Kotlin)' },
  { file: '.project', model: 'eclipse', label: 'Eclipse project' }
]);
const suggested = Object.freeze([
  ['src/main/java', 'main source'], ['src/test/java', 'test source'],
  ['src/main/resources', 'main resources'], ['src/test/resources', 'test resources'],
  ['src/main/kotlin', 'main Kotlin source'], ['src/test/kotlin', 'test Kotlin source'],
  ['src/main/groovy', 'main Groovy source'], ['src/test/groovy', 'test Groovy source']
]);
const excludedSourceFolders = new Set(['.git', '.gradle', '.idea', '.metadata', 'node_modules',
  'target', 'build', 'out', 'bin', 'dist']);
const nestedBuildFiles = new Set(['pom.xml', 'build.gradle', 'build.gradle.kts',
  'settings.gradle', 'settings.gradle.kts', 'build.xml', 'build.sbt', '.project']);
const nestedModelNames = new Set(['pom.xml', 'build.gradle', 'build.gradle.kts']);
const NESTED_BUILD_LIMITS = Object.freeze({ depth: 8, entries: 20000, candidates: 512 });

function regularDescriptor(root, name) {
  const file = path.join(root, name);
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) {
      throw fail('Project build files must be regular local files no larger than 1 MiB.');
    }
    return file;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function rootCandidates(root) {
  return descriptors.flatMap(item => {
    const file = regularDescriptor(root, item.file);
    return file ? [{ ...item, path: file, digest: hash(fs.readFileSync(file, 'utf8')),
      moduleGraph: verifiedModuleGraph(root, item.model, [root]) }] : [];
  });
}

function reviewNestedBuilds(selection) {
  const selected = path.resolve(local(selection));
  const stat = fs.lstatSync(selected);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw fail('Choose a physical project directory.');
  const root = fs.realpathSync.native(selected);
  const pending = [{ directory: root, depth: 0 }];
  const candidates = [];
  let entries = 0, truncated = false;
  for (let cursor = 0; cursor < pending.length && !truncated; cursor++) {
    const { directory, depth } = pending[cursor];
    const children = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const child of children) {
      if (++entries > NESTED_BUILD_LIMITS.entries) { truncated = true; break; }
      if (child.isSymbolicLink()) continue;
      const file = path.join(directory, child.name);
      if (child.isDirectory()) {
        if (excludedSourceFolders.has(child.name)) continue;
        if (depth < NESTED_BUILD_LIMITS.depth) pending.push({ directory: file, depth: depth + 1 });
        else truncated = true;
      } else if (depth > 0 && child.isFile() && nestedModelNames.has(child.name)) {
        const descriptor = descriptors.find(item => item.file === child.name);
        const fileStat = fs.lstatSync(file);
        if (!fileStat.isFile() || fileStat.isSymbolicLink() || fileStat.size > 1024 * 1024) continue;
        candidates.push(Object.freeze({ ...descriptor, path: file, file: path.relative(root, file),
          digest: hash(fs.readFileSync(file)) }));
        if (candidates.length >= NESTED_BUILD_LIMITS.candidates) { truncated = true; break; }
      }
    }
  }
  candidates.sort((left, right) => left.file.localeCompare(right.file));
  return Object.freeze({ root, candidates: Object.freeze(candidates), truncated,
    fingerprint: hash([root, candidates.map(item => [item.file, item.digest]), truncated]) });
}

function sourceCandidates(root, includeNested = false) {
  const parents = [{ relative: '.', depth: 0 }], found = [];
  let entries = 0;
  for (let cursor = 0; cursor < parents.length; cursor++) {
    const parent = parents[cursor];
    const parentDirectory = path.join(root, parent.relative);
    if (fs.realpathSync.native(parentDirectory) !== parentDirectory) {
      throw fail('A reviewed source folder changed. Review the project again.');
    }
    for (const [relative, role] of suggested) {
      const file = path.join(root, parent.relative, ...relative.split('/'));
      try {
        const stat = fs.lstatSync(file);
        if (!stat.isDirectory() || stat.isSymbolicLink() ||
            fs.realpathSync.native(file) !== file) continue;
        found.push({ relative: parent.relative === '.' ? relative :
          path.posix.join(parent.relative.split(path.sep).join('/'), relative),
        role, moduleRoot: parent.relative.split(path.sep).join('/') });
        if (found.length > 16) throw fail('Review at most 16 source roots in this wizard.');
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
    }
    if (!includeNested || parent.depth >= 2) continue;
    for (const child of fs.readdirSync(parentDirectory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      if (++entries > 20000) throw fail('Review at most 20000 source folder entries.');
      if (!child.isDirectory() || child.isSymbolicLink() || excludedSourceFolders.has(child.name) ||
          child.name === 'src' || child.name === 'lib' || child.name === 'libs') continue;
      parents.push({ relative: path.join(parent.relative, child.name), depth: parent.depth + 1 });
    }
  }
  return found;
}

function existingSourceEvidence(root) {
  const pending = [{ directory: root, depth: 0 }];
  let entries = 0, javaFiles = 0, triggerFile = null, nestedBuildFile = null;
  while (pending.length) {
    const { directory, depth } = pending.pop();
    if (depth > 32) throw fail('Review existing sources in a folder no deeper than 32 levels.');
    const handle = fs.opendirSync(directory), children = [];
    try {
      let child;
      while ((child = handle.readSync()) !== null) {
        if (++entries > 20000) throw fail('Review existing sources in a folder with at most 20000 entries.');
        children.push(child);
      }
    } finally {
      handle.closeSync();
    }
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const file = path.join(directory, child.name);
      if (child.isDirectory()) {
        if (!excludedSourceFolders.has(child.name)) pending.push({ directory: file, depth: depth + 1 });
        continue;
      }
      if (!child.isFile()) continue;
      if (nestedBuildFiles.has(child.name)) nestedBuildFile ||= path.relative(root, file);
      if (!child.name.endsWith('.java')) continue;
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) continue;
      javaFiles++;
      triggerFile ||= file;
    }
  }
  return Object.freeze({ javaFiles, triggerFile,
    triggerDigest: triggerFile ? hash(fs.readFileSync(triggerFile, 'utf8')) : null,
    nestedBuildFile });
}

function netBeansAntProject(root, evidence) {
  if (!evidence?.triggerFile || evidence.nestedBuildFile !== 'build.xml') return false;
  try {
    const metadata = path.join(root, '.nbproject');
    const build = path.join(root, 'build.xml');
    const folder = fs.lstatSync(metadata), script = fs.lstatSync(build);
    return folder.isDirectory() && !folder.isSymbolicLink() &&
      fs.realpathSync.native(metadata) === metadata &&
      script.isFile() && !script.isSymbolicLink() && script.size <= 1024 * 1024;
  } catch { return false; }
}

function reviewProjectSelection(selection) {
  const selected = path.resolve(local(selection));
  const stat = fs.lstatSync(selected);
  if (stat.isSymbolicLink()) throw fail('Select a physical project directory or build file.');
  if (!stat.isDirectory() && !stat.isFile()) throw fail('Select a project directory or build file.');
  const chosenFile = stat.isFile() ? path.basename(selected) : null;
  if (chosenFile && !descriptors.some(item => item.file === chosenFile)) {
    throw fail('Select a Maven, Gradle or Eclipse project file, or its directory.');
  }
  const root = fs.realpathSync.native(stat.isDirectory() ? selected : path.dirname(selected));
  const available = rootCandidates(root);
  if (chosenFile && !available.some(item => item.file === chosenFile)) {
    throw fail('The selected project file changed while it was being reviewed.');
  }
  const existingSources = !available.length && !chosenFile ? existingSourceEvidence(root) : null;
  const netBeansAnt = !available.length && netBeansAntProject(root, existingSources);
  const sourceRoots = sourceCandidates(root, !available.length);
  if (netBeansAnt && !sourceRoots.some(item => item.relative === 'src' || item.relative.startsWith('src/'))) {
    const source = path.join(root, 'src');
    try {
      const stat = fs.lstatSync(source);
      if (stat.isDirectory() && !stat.isSymbolicLink() && fs.realpathSync.native(source) === source) {
        sourceRoots.push({ relative: 'src', role: 'main source', moduleRoot: '.' });
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const fingerprint = buildFingerprint(root);
  const buildModels = available.filter(item => item.model !== 'eclipse');
  const selectedModels = chosenFile ? available.filter(item => item.file === chosenFile) : available;
  // JDT may create .project while importing an already-reviewed Maven or Gradle
  // project. Keep that generated descriptor out of the review identity, while
  // still offering pre-existing Eclipse metadata as an explicit model choice.
  const identityModels = chosenFile === '.project' || !buildModels.length ? selectedModels :
    selectedModels.filter(item => item.model !== 'eclipse');
  return Object.freeze({
    selected, root, name: path.basename(root),
    available: Object.freeze(selectedModels
      .map(item => Object.freeze(item))),
    ambiguous: selectedModels.length > 1 || Boolean(chosenFile === '.project' && buildModels.length),
    sourceRoots: Object.freeze(sourceRoots.map(item => Object.freeze(item))),
    existingSources,
    netBeansAnt,
    fingerprint,
    reviewId: hash([root, chosenFile, identityModels.map(item => [item.file, item.digest,
      item.moduleGraph?.fingerprint]),
      sourceRoots, existingSources, netBeansAnt, fingerprint])
  });
}

function verifyProjectReview(review) {
  const now = reviewProjectSelection(review.selected);
  if (now.reviewId !== review.reviewId || now.root !== review.root) {
    throw fail('The project files or source directories changed. Review the project again.');
  }
  return now;
}

function reviewExistingSourcesConfiguration(review, input) {
  const current = verifyProjectReview(review);
  if (!input || typeof input !== 'object') throw fail('Choose the project name, location and source roots again.');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 120 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /^\.+$/.test(name) ||
      /[. ]$/.test(name) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(name)) {
    throw fail('Use a project name of at most 120 characters without path separators or reserved characters.');
  }
  const location = input.location;
  if (typeof location !== 'string' || !location || location.length > 4096 ||
      location.includes('\0') || !path.isAbsolute(location)) {
    throw fail('Choose an absolute local project location.');
  }
  const resolvedLocation = path.resolve(location);
  const existing = fs.existsSync(resolvedLocation) ? fs.lstatSync(resolvedLocation) : null;
  if (existing && (existing.isSymbolicLink() || !existing.isDirectory())) {
    throw fail('Choose a physical project directory or a new location.');
  }
  const parent = existing ? resolvedLocation : path.dirname(resolvedLocation);
  const parentStat = fs.existsSync(parent) ? fs.lstatSync(parent) : null;
  if (!parentStat?.isDirectory() || parentStat.isSymbolicLink()) {
    throw fail('Choose a location with an existing physical parent directory.');
  }
  if (input.format !== 'directory' && input.format !== 'file') {
    throw fail('Choose a directory-based or file-based project format.');
  }
  const candidates = current.sourceRoots.length ? current.sourceRoots.map(item => item.relative) : ['.'];
  if (!Array.isArray(input.sourceRoots) || input.sourceRoots.length > candidates.length ||
      new Set(input.sourceRoots).size !== input.sourceRoots.length ||
      input.sourceRoots.some(item => typeof item !== 'string' || !candidates.includes(item))) {
    throw fail('Choose source roots from the reviewed project folders.');
  }
  for (const relative of input.sourceRoots) {
    const folder = path.resolve(current.root, relative);
    const stat = fs.lstatSync(folder);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw fail('A selected source directory changed. Review the project again.');
    }
  }
  return Object.freeze({ reviewId: current.reviewId, root: current.root, name,
    location: resolvedLocation, format: input.format,
    sourceRoots: Object.freeze([...input.sourceRoots]), nextStep: 'libraries' });
}

module.exports = { reviewProjectSelection, verifyProjectReview, reviewNestedBuilds,
  reviewExistingSourcesConfiguration };
