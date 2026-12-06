'use strict';

const fs = require('node:fs');
const path = require('node:path');
const M = require('./workbench-model');
const {reviewProjectSelection, verifyProjectReview} = require('./project-import');

const BUILD_FILES = Object.freeze(['build.gradle', 'build.gradle.kts']);

function physicalSelection(value) {
  const selected = path.resolve(M.local(value));
  const root = path.parse(selected).root;
  let component = root;
  for (const name of selected.slice(root.length).split(path.sep).filter(Boolean)) {
    component = path.join(component,name);
    if (fs.lstatSync(component).isSymbolicLink()) {
      throw M.fail('Choose a physical Gradle build file without a symbolic link or junction.');
    }
  }
  const physical = fs.realpathSync.native(selected);
  return physical;
}

function reviewGradleLink(selection, folders, snapshot) {
  const selected = physicalSelection(selection);
  if (!BUILD_FILES.includes(path.basename(selected))) {
    throw M.fail('Choose build.gradle or build.gradle.kts to link a Gradle project.');
  }
  const review = reviewProjectSelection(selected);
  const model = review.available.find(item => item.model === 'gradle' && item.path === selected);
  if (!model) throw M.fail('The selected Gradle build file is no longer available.');
  if (BUILD_FILES.filter(name => fs.existsSync(path.join(review.root, name))).length !== 1) {
    throw M.fail('Choose a Gradle root with one active build.gradle or build.gradle.kts file.');
  }
  const roots = M.workspaceRoots(folders).map(root => fs.realpathSync.native(root));
  if (!roots.length) throw M.fail('Open a local project before linking another Gradle project.');
  const insideWorkspace = roots.some(root => M.inside(root, review.root));
  if (!insideWorkspace && roots.some(root => M.inside(review.root, root))) {
    throw M.fail('Choose a separate Gradle root, not an ancestor of an open workspace folder.');
  }
  if (!insideWorkspace && roots.length >= M.LIMITS.projects) {
    throw M.fail(`Open at most ${M.LIMITS.projects} local workspace folders.`);
  }
  const existing = snapshot?.projects?.find(item => {
    try {
      const root = fs.realpathSync.native(item.root);
      return process.platform === 'win32'
        ? root.toLowerCase() === review.root.toLowerCase() : root === review.root;
    }
    catch { return item.root === review.root; }
  });
  if (existing) throw M.fail(existing.tool === 'gradle'
    ? 'This Gradle project is already linked.'
    : 'This root is already imported with another Java project model.');
  return Object.freeze({review, model, insideWorkspace, workspaceRoots:Object.freeze([...roots])});
}

function verifyGradleLink(link, folders, snapshot) {
  verifyProjectReview(link.review);
  const current = reviewGradleLink(link.review.selected, folders, snapshot);
  if (current.review.reviewId !== link.review.reviewId ||
      current.model.digest !== link.model.digest ||
      current.insideWorkspace !== link.insideWorkspace ||
      JSON.stringify(current.workspaceRoots) !== JSON.stringify(link.workspaceRoots)) {
    throw M.fail('The Gradle root or workspace folders changed. Review the link again.');
  }
  return current;
}

module.exports = {BUILD_FILES, reviewGradleLink, verifyGradleLink};
