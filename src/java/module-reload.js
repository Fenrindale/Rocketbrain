'use strict';

// A module is read again after its build file or its folders were changed by us: Create Test, and the quick fixes that add a dependency.

const fs = require('node:fs');
const model = require('./workbench-model');
const { descriptor } = require('./build-tool-window-model');

/** The pom.xml or build script of a project, undefined for a project without one and where two could be meant. */
function buildFileOf(project, roots) { try { return ['maven', 'gradle'].includes(project?.tool) ? descriptor(project, roots) : undefined; } catch { return undefined; } }

/** Lets the Java engine load a Maven or Gradle module again. Answers whether it was asked to. */
async function reloadModule(vscode, java, project, title) {
  const roots = model.workspaceRoots(vscode.workspace.workspaceFolders ?? []), file = buildFileOf(project, roots); if (!file || !java.workbench?.resyncProject) return false;
  let graph; try { graph = model.verifiedModuleGraph(project.root, project.tool, roots)?.fingerprint; } catch { /* Without it the engine looks at this module alone. */ }
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, (_, cancellation) => java.workbench.resyncProject({ projectUri: project.uri, allowProjectExecution: true, configurationFile: file,
    expectedDescriptorDigest: model.hash(fs.readFileSync(file, 'utf8')), expectedFingerprint: model.buildFingerprint(project.root), expectedModel: project.tool, ...graph ? { expectedModuleFingerprint: graph } : {}, cancellation }));
  return true;
}

module.exports = { buildFileOf, reloadModule };
