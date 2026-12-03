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

function sourceCandidates(root) {
  return suggested.flatMap(([relative, role]) => {
    const file = path.join(root, ...relative.split('/'));
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return [];
      return [{ relative, role }];
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  });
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
  const sourceRoots = sourceCandidates(root);
  const fingerprint = buildFingerprint(root);
  const buildModels = available.filter(item => item.model !== 'eclipse');
  const selectedModels = chosenFile ? available.filter(item => item.file === chosenFile) : available;
  // JDT may create .project while importing an already-reviewed Maven or Gradle
  // project. Keep that generated descriptor out of the review identity, while
  // still offering pre-existing Eclipse metadata as an explicit model choice.
  const identityModels = chosenFile === '.project' || !buildModels.length ? selectedModels :
    selectedModels.filter(item => item.model !== 'eclipse');
  const existingSources = !available.length && !chosenFile ? existingSourceEvidence(root) : null;
  return Object.freeze({
    selected, root, name: path.basename(root),
    available: Object.freeze(selectedModels
      .map(item => Object.freeze(item))),
    ambiguous: selectedModels.length > 1 || Boolean(chosenFile === '.project' && buildModels.length),
    sourceRoots: Object.freeze(sourceRoots.map(item => Object.freeze(item))),
    existingSources,
    fingerprint,
    reviewId: hash([root, chosenFile, identityModels.map(item => [item.file, item.digest,
      item.moduleGraph?.fingerprint]),
      sourceRoots, existingSources, fingerprint])
  });
}

function verifyProjectReview(review) {
  const now = reviewProjectSelection(review.selected);
  if (now.reviewId !== review.reviewId || now.root !== review.root) {
    throw fail('The project files or source directories changed. Review the project again.');
  }
  return now;
}

module.exports = { reviewProjectSelection, verifyProjectReview };
