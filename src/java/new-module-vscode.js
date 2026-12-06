'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { reviewNewModule, createNewModule } = require('./new-module-core');
const model = require('./workbench-model');

function newModuleDescriptor(review) {
  return review.model === 'maven' ? path.join(review.root, 'pom.xml') :
    path.join(review.root, review.childBuildFile);
}

function isObservedModuleRoot(observed, expected) {
  if (typeof observed !== 'string' || !path.isAbsolute(observed)) return false;
  const left = path.resolve(observed), right = path.resolve(expected);
  const same = (a, b) => process.platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase() : a === b;
  // JDT reports physical paths. Keep the reviewed child identity exact, while
  // accepting Windows' case-insensitive spelling of that same path.
  if (!same(left, right)) return false;
  try {
    const stat = fs.lstatSync(left);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    return same(fs.realpathSync.native(left), fs.realpathSync.native(right));
  } catch { return false; }
}

async function resyncNewModule(plan, review, workbench, cancellation) {
  if (!workbench || typeof workbench.resyncProject !== 'function') {
    throw Error('Java project import is unavailable. Run Import Project after the Java engine starts.');
  }
  const configurationFile = newModuleDescriptor(review);
  const result = await workbench.resyncProject({
    projectUri: pathToFileURL(plan.root).href,
    configurationFile,
    expectedDescriptorDigest: model.hash(fs.readFileSync(configurationFile, 'utf8')),
    expectedFingerprint: model.buildFingerprint(plan.root),
    expectedModuleFingerprint: plan.expectedBuildGraphFingerprint,
    expectedModel: plan.model,
    allowProjectExecution: true,
    cancellation
  });
  const observed = result?.projects?.some(project =>
    isObservedModuleRoot(project.root, plan.expectedModulePath) &&
    !project.buildOnly && project.tool === plan.model);
  if (!observed) throw Error('The Java engine did not report the new module. Run Import Project to retry.');
  return result;
}

async function runNewModuleFlow(vscode, { root, isCurrent, getJavaWorkbench, refreshProjectTree }) {
  if (!vscode.workspace.isTrusted || !isCurrent()) throw Error('Select a trusted, current Project root.');
  const name = await vscode.window.showInputBox({ title: 'New Module',
    prompt: 'Name the Java module to add to this Maven or Gradle project', placeHolder: 'module-name' });
  if (name === undefined) return { status: 'cancelled' };
  if (!vscode.workspace.isTrusted || !isCurrent()) throw Error('The Project selection changed. Start New Module again.');
  const review = await reviewNewModule({ root, name });
  if (review.status !== 'ready') throw Error(review.message || 'This parent build is not supported for New Module.');
  const workbench = getJavaWorkbench?.();
  if (!workbench?.resyncProject) throw Error('Java project import is unavailable. Start Java support first.');
  const choice = await vscode.window.showInformationMessage('Create Java module ' + name + '?', {
    modal: true,
    detail: [
      'Build model: ' + review.model,
      'Parent: ' + review.parentBuildFile,
      'Add: ' + review.changePreview,
      'Child: ' + review.files.map(file => file.path).join(', '),
      'Rocketbrain will update the build declaration, then resync Java projects.',
      'Java resync may execute the project\'s Maven or Gradle build configuration.'
    ].join('\n')
  }, 'Create Module');
  if (choice !== 'Create Module') return { status: 'cancelled' };
  if (!vscode.workspace.isTrusted || !isCurrent()) throw Error('The Project selection changed. Review New Module again.');
  const controller = new AbortController();
  const result = await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: 'Create Java module ' + name,
    cancellable: true
  }, async (_, cancellation) => {
    const subscription = cancellation.onCancellationRequested(() => controller.abort());
    try {
      return await createNewModule({ root, name }, {
        reviewId: review.reviewId,
        signal: controller.signal,
        refresh: plan => resyncNewModule(plan, review, workbench, cancellation)
      });
    } finally { subscription.dispose(); }
  });
  if (['created', 'created-refresh-required', 'recovery-required'].includes(result.status)) {
    refreshProjectTree?.();
  }
  if (result.status === 'created') {
    await vscode.window.showInformationMessage('Java module ' + name + ' was created and imported.');
  } else if (result.status === 'created-refresh-required') {
    const action = await vscode.window.showWarningMessage(
      'Module files were created, but Java import did not confirm the module.', 'Import Project');
    if (action === 'Import Project') {
      await vscode.commands.executeCommand('rocketbrain.java.importProject',
        { uri: vscode.Uri.file(newModuleDescriptor(review)), workspaceRoot: root });
    }
  } else if (result.status === 'failed' || result.status === 'recovery-required') {
    throw Error(result.message || 'New Module could not be completed.');
  }
  return result;
}

module.exports = { newModuleDescriptor, resyncNewModule, runNewModuleFlow };
