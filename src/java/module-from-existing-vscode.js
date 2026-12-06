'use strict';

const { physicalWorkspacePath } = require('./workbench-model');
const { reviewImlModule, projectRevision, readRecordedModules,
  duplicateModule, recordImlModule } = require('./existing-iml-module');

const COMMAND = 'rocketbrain.java.moduleFromExistingSources';

function registerModuleFromExisting(vscode, { workspaceRoots, chooseProject, refresh, output }) {
  let busy = false;
  async function attach(argument) {
    if (busy) throw Error('Finish the current module import review first.');
    busy = true;
    try {
      if (!vscode.workspace.isTrusted) throw Error('Trust the current Java project before recording a module.');
      const selected = argument?.resourceUri || argument?.uri || argument;
      const picked = selected || (await vscode.window.showOpenDialog({ title: 'Module from Existing Sources',
        openLabel: 'Open', canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
        filters: { 'IntelliJ module': ['iml'] } }))?.[0];
      if (!picked) return { status: 'cancelled', step: 'selection' };
      if (typeof picked !== 'string' && (picked.scheme !== 'file' || !picked.fsPath))
        throw Error('Choose a local .iml module file.');
      const descriptor = reviewImlModule(typeof picked === 'string' ? picked : picked.fsPath);
      const before = await refresh();
      const chosen = await chooseProject(argument?.projectUri ? { projectUri: argument.projectUri } : undefined);
      if (!chosen) return { status: 'cancelled', step: 'project' };
      const project = before.projects.find(item => item.uri === chosen.uri);
      if (!project) throw Error('The selected Java project changed. Reopen the module import.');
      physicalWorkspacePath(project.root, workspaceRoots());
      const modelRevision = projectRevision(project);
      const stored = readRecordedModules(project.root);
      duplicateModule(descriptor, project, before.projects, stored.rows);
      const accepted = await vscode.window.showWarningMessage(
        `Record ${descriptor.name}.iml in ${project.name}?`,
        { modal: true, detail: `${descriptor.contentRoots.length} content root(s), ` +
          `${descriptor.sourceRoots.length} source root(s). Files stay in place. ` +
          'This records the .iml descriptor in the current project; the Java engine does not import its classpath or build configuration.' },
        'Record Module Descriptor');
      if (accepted !== 'Record Module Descriptor') return { status: 'cancelled', step: 'review' };
      if (!vscode.workspace.isTrusted) throw Error('Workspace trust changed. Reopen the module import.');
      const after = await refresh();
      const current = after.projects.find(item => item.uri === project.uri);
      if (!current || projectRevision(current) !== modelRevision ||
          !workspaceRoots().some(root => {
            try { physicalWorkspacePath(current.root, [root]); return true; } catch { return false; }
          })) throw Error('The Java project model changed during review. Reopen the module import.');
      const recorded = recordImlModule(current, descriptor, stored.revision, after.projects);
      await vscode.window.showInformationMessage(
        `${recorded.name}.iml was recorded in this project. Review it under Project Structure > Modules; Java engine indexing remains separate.`);
      return { status: 'recorded', projectUri: current.uri, file: recorded.file,
        name: recorded.name, indexedByJavaEngine: false };
    } finally { busy = false; }
  }
  const subscription = vscode.commands.registerCommand(COMMAND, async argument => {
    try { return await attach(argument); }
    catch (error) {
      output?.appendLine('Module from existing sources: ' + error.message);
      await vscode.window.showErrorMessage('Module from existing sources: ' + error.message);
      return { status: 'error', message: error.message };
    }
  });
  return { attach, dispose() { subscription.dispose(); } };
}

module.exports = { COMMAND, registerModuleFromExisting };
