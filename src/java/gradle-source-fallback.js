'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { reviewProjectSelection, verifyProjectReview } = require('./project-import');

const STORAGE_NAME = 'gradle-source-index';
const MAX_SOURCES = 100;
const MAX_SOURCE_SET_ENTRIES = 256;
const conventionalSourceSets = new Set(['main', 'test']);
const excludedSourceSets = new Set(['.git', '.gradle', '.idea', '.metadata',
  'node_modules', 'target', 'build', 'out', 'bin', 'dist']);
const XML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const same = (left, right) => process.platform === 'win32'
  ? path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase()
  : path.normalize(left) === path.normalize(right);
const inside = (root, child) => {
  const relative = path.relative(root, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};
const sameReviewedDescriptor = (left, right) => {
  if (same(left, right)) return true;
  try {
    const a = fs.lstatSync(left), b = fs.lstatSync(right);
    if (!a.isFile() || !b.isFile() || a.isSymbolicLink() || b.isSymbolicLink()) return false;
    if (same(fs.realpathSync.native(left), fs.realpathSync.native(right))) return true;
    const first = fs.statSync(left, { bigint: true });
    const second = fs.statSync(right, { bigint: true });
    return first.ino !== 0n && first.dev === second.dev && first.ino === second.ino;
  } catch { return false; }
};
const physicalWorkspaceRoot = value => {
  if (!path.isAbsolute(value)) return null;
  try {
    const absolute = path.resolve(value), root = path.parse(absolute).root;
    let cursor = root;
    for (const segment of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
      cursor = path.join(cursor, segment);
      const stat = fs.lstatSync(cursor);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return null;
    }
    return fs.realpathSync.native(absolute);
  } catch { return null; }
};

function physicalDirectory(directory, root) {
  if (!inside(root, directory)) return false;
  try {
    const stat = fs.lstatSync(directory);
    return stat.isDirectory() && !stat.isSymbolicLink() &&
      same(fs.realpathSync.native(directory), directory);
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function customJavaSourceCandidates(root, members) {
  const candidates = [], seenModules = new Set();
  for (const member of [{ root, relative: '.' }, ...members]) {
    const moduleRoot = path.resolve(member.root);
    const key = process.platform === 'win32' ? moduleRoot.toLowerCase() : moduleRoot;
    if (seenModules.has(key)) continue;
    seenModules.add(key);
    const src = path.join(moduleRoot, 'src');
    if (!physicalDirectory(src, root)) continue;
    const entries = fs.readdirSync(src, { withFileTypes: true });
    if (entries.length > MAX_SOURCE_SET_ENTRIES) {
      throw Error('Review at most 256 source-set folder entries per Gradle module.');
    }
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink() ||
          conventionalSourceSets.has(entry.name) || excludedSourceSets.has(entry.name) ||
          !/^[A-Za-z_$][A-Za-z0-9_$-]{0,79}$/.test(entry.name)) continue;
      const sourceSet = path.join(src, entry.name);
      const java = path.join(sourceSet, 'java');
      if (!physicalDirectory(sourceSet, root) || !physicalDirectory(java, root)) continue;
      candidates.push({ relative: path.relative(root, java).split(path.sep).join('/'),
        role: 'physical Java source candidate (Gradle source-set membership unverified)',
        moduleRoot: member.relative });
    }
  }
  return candidates;
}

function reviewGradleSourceFallback(descriptor) {
  const review = reviewProjectSelection(descriptor);
  const selected = review.available.find(item => item.model === 'gradle' &&
    sameReviewedDescriptor(item.path, path.resolve(descriptor)));
  if (!selected) throw Error('Select the reviewed Gradle build file for source indexing.');
  const members = selected.moduleReview?.members || [];
  const candidates = [...review.sourceRoots, ...members.flatMap(member => member.sourceRoots),
    ...customJavaSourceCandidates(review.root, members)];
  const sourceRoots = [], seen = new Set();
  for (const candidate of candidates) {
    if (!/(?:^|\/)java$/.test(candidate.relative)) continue;
    const absolute = path.resolve(review.root, ...candidate.relative.split('/'));
    if (!inside(review.root, absolute)) throw Error('A reviewed Java source root left the project.');
    const stat = fs.lstatSync(absolute);
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        !same(fs.realpathSync.native(absolute), absolute)) {
      throw Error('Review physical Java source directories before source indexing.');
    }
    const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute;
    if (seen.has(key)) continue;
    seen.add(key);
    sourceRoots.push({ path: absolute, relative: candidate.relative,
      role: candidate.role, moduleRoot: candidate.moduleRoot });
  }
  if (!sourceRoots.length) throw Error('No statically reviewed Java source root is available for this Gradle project.');
  if (sourceRoots.length > MAX_SOURCES) throw Error('Review at most 100 Java source roots for source indexing.');
  return Object.freeze({ root: review.root, descriptor: selected.path,
    descriptorDigest: selected.digest, review, sourceRoots: Object.freeze(sourceRoots),
    customSourceCandidates: sourceRoots.filter(source => source.role.startsWith('physical Java source candidate')).length,
    declaredModules: selected.moduleReview?.declaredCount || 0,
    reviewedModules: selected.moduleReview?.members.length || 0,
    missingModules: selected.moduleReview?.missing.length || 0,
    unverifiedEntries: selected.moduleReview?.unsupportedCount || 0,
    complete: Boolean(selected.moduleReview?.complete) });
}

function verifyPlan(plan) {
  const current = verifyProjectReview(plan.review);
  const selected = current.available.find(item => item.model === 'gradle' &&
    sameReviewedDescriptor(item.path, plan.descriptor) && item.digest === plan.descriptorDigest);
  if (!selected) throw Error('The reviewed Gradle descriptor changed. Review source indexing again.');
  const fresh = reviewGradleSourceFallback(plan.descriptor);
  if (JSON.stringify(fresh.sourceRoots) !== JSON.stringify(plan.sourceRoots)) {
    throw Error('The reviewed Java source roots changed. Review source indexing again.');
  }
  return fresh;
}

function createGradleSourceShadow(plan, storageRoot) {
  const current = verifyPlan(plan);
  if (!path.isAbsolute(storageRoot) || same(storageRoot, current.root) ||
      inside(current.root, storageRoot) || inside(storageRoot, current.root)) {
    throw Error('Java source index storage must be separate from the original project.');
  }
  const storage = path.resolve(storageRoot);
  let existing = storage;
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) throw Error('Java source index storage has no existing parent.');
    existing = parent;
  }
  const plannedPhysicalStorage = path.resolve(fs.realpathSync.native(existing),
    path.relative(existing, storage));
  if (same(plannedPhysicalStorage, current.root) ||
      inside(current.root, plannedPhysicalStorage) ||
      inside(plannedPhysicalStorage, current.root)) {
    throw Error('Java source index storage resolves into the original project.');
  }
  fs.mkdirSync(storage, { recursive: true });
  const physicalStorage = fs.realpathSync.native(storage);
  if (same(physicalStorage, current.root) || inside(current.root, physicalStorage) ||
      inside(physicalStorage, current.root)) {
    throw Error('Java source index storage resolves into the original project.');
  }
  const base = path.join(physicalStorage, STORAGE_NAME);
  fs.mkdirSync(base, { recursive: true });
  const shadowRoot = fs.mkdtempSync(path.join(base, 'index-'));
  const projectRoot = path.join(shadowRoot, 'sources');
  fs.mkdirSync(projectRoot);
  const name = 'rb-sources-' + crypto.createHash('sha256').update(current.root + '\0' +
    current.descriptorDigest).digest('hex').slice(0, 16);
  const links = current.sourceRoots.map((source, index) => ({ name: 'src' + index,
    location: pathToFileURL(source.path).href }));
  const projectXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>',
    `  <name>${name}</name>`, '  <comment>Rocketbrain source-only Java index</comment>',
    '  <projects></projects>', '  <buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>',
    '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>',
    '  <linkedResources>', ...links.map(link =>
      `    <link><name>${link.name}</name><type>2</type><locationURI>${XML(link.location)}</locationURI></link>`),
    '  </linkedResources>', '</projectDescription>', ''].join('\n');
  const classpathXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>',
    ...links.map(link => `  <classpathentry kind="src" path="${link.name}"/>`),
    '  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>',
    '  <classpathentry kind="output" path="bin"/>', '</classpath>', ''].join('\n');
  fs.writeFileSync(path.join(projectRoot, '.project'), projectXml, { flag: 'wx' });
  fs.writeFileSync(path.join(projectRoot, '.classpath'), classpathXml, { flag: 'wx' });
  const record = { version: 1, root: current.root, descriptor: current.descriptor,
    descriptorDigest: current.descriptorDigest, reviewId: current.review.reviewId,
    shadowRoot, projectRoot, projectName: name, sourceRoots: current.sourceRoots.map(item => item.path),
    createdAt: Date.now(), completeness: current.complete ? 'static-complete' : 'partial' };
  fs.writeFileSync(path.join(shadowRoot, 'review.json'), JSON.stringify(record, null, 2) + '\n',
    { flag: 'wx' });
  return record;
}

function validGradleSourceShadow(record, storageRoot, workspaceRoots) {
  if (!record || record.version !== 1 || !Array.isArray(record.sourceRoots) ||
      !record.sourceRoots.length || !record.root || !record.shadowRoot || !record.projectRoot ||
      !path.isAbsolute(storageRoot) || !path.isAbsolute(record.root) ||
      !path.isAbsolute(record.shadowRoot) || !path.isAbsolute(record.projectRoot)) return false;
  if (!workspaceRoots.some(root => {
    const physical = physicalWorkspaceRoot(root);
    return physical && (same(physical, record.root) || inside(physical, record.root));
  })) return false;
  try {
    const physicalStorage = fs.realpathSync.native(storageRoot);
    const base = path.join(physicalStorage, STORAGE_NAME);
    const shadow = fs.realpathSync.native(record.shadowRoot);
    const project = fs.realpathSync.native(record.projectRoot);
    if (!inside(base, shadow) || !same(shadow, record.shadowRoot) ||
        !same(path.dirname(project), shadow) || !same(project, record.projectRoot) ||
        !fs.lstatSync(record.shadowRoot).isDirectory() ||
        fs.lstatSync(record.shadowRoot).isSymbolicLink() ||
        !fs.lstatSync(record.projectRoot).isDirectory() ||
        fs.lstatSync(record.projectRoot).isSymbolicLink() ||
        !fs.lstatSync(path.join(record.projectRoot, '.project')).isFile() ||
        !fs.lstatSync(path.join(record.projectRoot, '.classpath')).isFile()) return false;
    const saved = JSON.parse(fs.readFileSync(path.join(record.shadowRoot, 'review.json'), 'utf8'));
    return saved.root === record.root && saved.projectRoot === record.projectRoot &&
      saved.reviewId === record.reviewId &&
      JSON.stringify(saved.sourceRoots) === JSON.stringify(record.sourceRoots);
  } catch { return false; }
}

function removeOwnedCacheTree(base, candidate) {
  if (!fs.existsSync(candidate)) return;
  // Verify resolved targets and descendants before a recursive Windows removal.
  // A junction or other reparse point must never redirect deletion.
  const physicalBase = fs.realpathSync.native(base);
  const target = fs.realpathSync.native(candidate);
  if (!same(physicalBase, base) || !inside(physicalBase, target) || !same(target, candidate) ||
      fs.lstatSync(candidate).isSymbolicLink()) {
    throw Error('The Java source cache leaves app storage. Cache files were retained.');
  }
  const pending = [target];
  let scanned = 0;
  while (pending.length) {
    const directory = pending.pop();
    if (++scanned > 100000) throw Error('The Java source cache is too large to remove safely.');
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        !same(fs.realpathSync.native(directory), directory) ||
        !(same(directory, target) || inside(target, directory))) {
      throw Error('The Java source cache contains a redirected directory. Cache files were retained.');
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const child = path.join(directory, entry.name);
      const childStat = fs.lstatSync(child);
      if (entry.isSymbolicLink() || childStat.isSymbolicLink()) {
        throw Error('The Java source cache contains a redirected entry. Cache files were retained.');
      }
      if (childStat.isDirectory()) pending.push(child);
      else if (!childStat.isFile()) throw Error('The Java source cache contains a special entry. Cache files were retained.');
    }
  }
  fs.rmSync(candidate, { recursive: true, force: false });
}

function removeGradleSourceShadow(record, storageRoot, workspaceRoots) {
  if (!validGradleSourceShadow(record, storageRoot, workspaceRoots)) {
    throw Error('The Java source index changed. Its cache files were retained for review.');
  }
  const physicalStorage = fs.realpathSync.native(storageRoot);
  removeOwnedCacheTree(path.join(physicalStorage, STORAGE_NAME), record.shadowRoot);
  const engine = path.join(physicalStorage, 'jdt', path.basename(record.shadowRoot));
  if (fs.existsSync(engine)) removeOwnedCacheTree(path.join(physicalStorage, 'jdt'), engine);
}

module.exports = { reviewGradleSourceFallback, createGradleSourceShadow,
  validGradleSourceShadow, removeGradleSourceShadow };
