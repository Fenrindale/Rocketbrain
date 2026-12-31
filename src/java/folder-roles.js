'use strict';

// What a folder is to the Java modules of the project, for Mark Directory As of the Project view
// (docs/desktop-03880-mark-directory.md) and the Sources tab of Project Structure.

const fs = require('node:fs');
const path = require('node:path');

const buildFiles = ['pom.xml', 'build.gradle', 'build.gradle.kts'];
const hasBuildNature = natures => Array.isArray(natures) && natures.some(name =>
  name === 'org.eclipse.m2e.core.maven2Nature' || name === 'org.eclipse.buildship.core.gradleprojectnature');
// Only the source roots of a general Java module can change here; Maven and Gradle take theirs from the build.
const isPlain = project => project.tool === 'java' || project.tool === 'eclipse' && project.described === true;
const editableProject = project => isPlain(project) && !project.buildOnly &&
  !hasBuildNature(project.natures) && !buildFiles.some(name => fs.existsSync(path.join(project.root, name)));

const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const within = (parent, child) => {
  const relative = path.relative(parent, child);
  return !relative.startsWith('..') && !path.isAbsolute(relative);
};

function folderKind(project, root) {
  const test = root.scope === 'test', resource = !isPlain(project) && /(?:^|[\\/])resources$/i.test(root.path);
  return resource ? test || /[\\/]test[\\/]resources$/i.test(root.path) ? 'testResource' : 'resource' : test ? 'test' : 'source';
}

// The folders a module keeps out: its output folders inside it; Maven and Gradle keep everything they make in one folder. A module
// with an IntelliJ IDEA module file adds the folders that file excludes and, unless `outputs` is false, the output it keeps out
// (src/java/iml-layout.js): Project Structure listed only the first (docs/desktop-03930-structure-module-file.md).
function excludedFolders(project, { outputs = true } = {}) {
  return [...new Set([...(project.outputRoots || []).filter(root => within(project.root, root.path) && !same(project.root, root.path))
    .map(root => isPlain(project) ? root.path : path.join(project.root, path.relative(project.root, root.path).split(path.sep)[0])),
  ...[...project.moduleExcluded || [], ...outputs ? project.moduleOutputs || [] : []].filter(folder => within(project.root, folder) && !same(project.root, folder))])];
}

// The module that a folder is in: the project itself, or the one of its modules (applyModuleParts) whose folder holds it.
function moduleAt(project, directory) {
  const part = project?.moduleParts?.filter(item => within(item.dir, directory)).sort((a, b) => b.dir.length - a.dir.length)[0];
  if (!part) return project;
  const roots = (project.sourceRoots || []).filter(root => root?.path && !root.unavailable);
  return { ...project, root: part.dir, moduleFile: part.file, moduleParts: undefined, sourceRoots: roots.filter(root => within(part.dir, root.path)),
    moduleRoots: part.roots.filter(item => !roots.some(root => same(root.path, item.path))), moduleExcluded: part.excluded, moduleOutputs: part.outputs };
}

// The role of a folder: source, test, resource or testResource for a root (a generated root counts as source), excluded for an
// excluded folder or one inside it, inside for a folder inside a root, plain for any other folder of a module. A folder of no
// module has no role. marks says whether Sources Root and Unmark as Sources Root can change it; content that the folder is the
// module's own folder (docs/desktop-03900-module-settings.md).
function folderRole(projects, directory) {
  const owner = moduleAt((Array.isArray(projects) ? projects : []).filter(project => project?.root && within(project.root, directory))
    .sort((a, b) => b.root.length - a.root.length)[0], directory);
  if (!owner) return null;
  const roots = (owner.sourceRoots || []).filter(root => root?.path && !root.unavailable);
  const marks = editableProject(owner), root = roots.find(item => same(item.path, directory)), content = same(owner.root, directory) ? { content: true } : {};
  // kinds: a module file can take every Mark Directory As row for the folder (docs/desktop-03970-mark-directory-kinds.md).
  const kinds = Boolean(owner.moduleFile) && marks;
  if (root) return { role: folderKind(owner, root), marks, kinds, generated: Boolean(root.generated), ...content };
  // A root only the module file names: the Java engine doesn't have it, so Unmark can't take it away.
  const named = (owner.moduleRoots || []).find(item => item?.path && same(item.path, directory));
  if (named) return { role: named.kind, marks: false, kinds, generated: false, ...content };
  // Only a folder the module file excludes by name can be Not Excluded; the compiler output and the folders inside stay as they are.
  if (excludedFolders(owner).some(folder => within(folder, directory))) {
    return { role: 'excluded', marks, kinds: kinds && (owner.moduleExcluded || []).some(folder => same(folder, directory)), ...content };
  }
  if ([...roots, ...owner.moduleRoots || []].some(item => item?.path && within(item.path, directory))) return { role: 'inside', marks, kinds, ...content };
  return { role: 'plain', marks, kinds, ...content };
}

// What a file is to the modules, for Mark File As (docs/desktop-04010-mark-file-excluded.md): kinds says whether the module file can
// exclude it, excluded whether it excludes it by name. A file in an excluded folder or of a module without a module file has neither.
function fileRole(projects, file) {
  const owner = moduleAt((Array.isArray(projects) ? projects : []).filter(project => project?.root && within(project.root, file) && !same(project.root, file))
    .sort((a, b) => b.root.length - a.root.length)[0], file);
  if (!owner) return null;
  const excluded = (owner.moduleExcluded || []).some(folder => same(folder, file));
  const kinds = Boolean(owner.moduleFile) && editableProject(owner) && !excludedFolders(owner).some(folder => !same(folder, file) && within(folder, file));
  return { kinds, excluded: kinds && excluded };
}

module.exports = { buildFiles, hasBuildNature, editableProject, folderKind, excludedFolders, folderRole, fileRole, moduleAt };
