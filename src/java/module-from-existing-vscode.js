'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { physicalWorkspacePath, buildFingerprint } = require('./workbench-model');
const { reviewImlModule, projectRevision, readRecordedModules,
  duplicateModule, recordImlModule } = require('./existing-iml-module');
const { planImlJdtBridge, createImlJdtBridge, generatedMetadataState, rollbackImlJdtBridge,
  observedImlJdtBridge } = require('./iml-jdt-bridge');

const COMMAND = 'rocketbrain.java.moduleFromExistingSources';
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();

function registerModuleFromExisting(vscode, { workspaceRoots, chooseProject, refresh, resyncProject,
  awaitWorkspaceReset, configuredJdks, java, output }) {
  let busy = false;
  async function waitJavaEngine() {
    const deadline = Date.now() + 30000;
    while (java.getState().state !== 'running' && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 200));
    if (java.getState().state !== 'running')
      throw Error('The Java engine did not restart after the module folder was added.');
  }
  function workspaceChange(root) {
    if (!vscode.workspace.onDidChangeWorkspaceFolders) throw Error('This host cannot confirm a new module workspace folder.');
    let subscription, timer, settled = false;
    const promise = new Promise((resolve, reject) => {
      subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        if (!settled && workspaceRoots().some(item => same(item, root))) {
          settled = true; clearTimeout(timer); subscription.dispose(); resolve();
        }
      });
      timer = setTimeout(() => {
        if (!settled) { settled = true; subscription.dispose(); reject(Error('The new module workspace folder was not observed.')); }
      }, 15000);
    });
    return { promise, cancel() { if (!settled) { settled = true; clearTimeout(timer); subscription.dispose(); } } };
  }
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
      const planned = planImlJdtBridge(descriptor, before.projects, configuredJdks());
      const rootsBefore = workspaceRoots();
      const folderRequired = !rootsBefore.some(root =>
        same(root, descriptor.directory) || descriptor.directory.toLowerCase().startsWith(root.toLowerCase() + path.sep));
      if (folderRequired && (!vscode.workspace.updateWorkspaceFolders || !vscode.workspace.onDidChangeWorkspaceFolders))
        throw Error('This host cannot add and verify the existing module in the current window.');
      if (folderRequired) {
        const saved = vscode.workspace.workspaceFile;
        if (saved?.scheme !== 'file' || !saved.fsPath ||
            path.extname(saved.fsPath).toLowerCase() !== '.code-workspace' ||
            !fs.existsSync(saved.fsPath) || !fs.lstatSync(saved.fsPath).isFile() ||
            fs.lstatSync(saved.fsPath).isSymbolicLink())
          throw Error('Save the current workspace as a .code-workspace file before attaching a module outside it.');
      }
      if (java.getState().state !== 'running')
        throw Error('The Java engine is not running yet. Import the module again once the project has loaded.');
      const accepted = await vscode.window.showWarningMessage(
        `Import ${descriptor.name}.iml into ${project.name}?`,
        { modal: true, detail: `The .iml and source files stay unchanged. The following new files will be written beside the module:\n\n` +
          `${path.join(descriptor.directory, '.project')}\n${planned.projectXml}\n` +
          `${path.join(descriptor.directory, '.classpath')}\n${planned.classpathXml}\n` +
          (folderRequired ? 'The module folder will be added to this window.\n' : '') +
          'Success requires the Java engine to report the source roots and local JARs.' },
        'Import Module');
      if (accepted !== 'Import Module') return { status: 'cancelled', step: 'review' };
      if (!vscode.workspace.isTrusted) throw Error('Workspace trust changed. Reopen the module import.');
      const after = await refresh();
      const current = after.projects.find(item => item.uri === project.uri);
      if (!current || projectRevision(current) !== modelRevision ||
          JSON.stringify(workspaceRoots()) !== JSON.stringify(rootsBefore))
        throw Error('The Java project or workspace changed during review. Reopen the module import.');
      const latest = planImlJdtBridge(descriptor, after.projects, configuredJdks());
      if (latest.projectHash !== planned.projectHash || latest.classpathHash !== planned.classpathHash)
        throw Error('The module or classpath plan changed during review. Reopen the module import.');
      duplicateModule(descriptor, current, after.projects, readRecordedModules(current.root).rows);
      if (readRecordedModules(current.root).revision !== stored.revision)
        throw Error('The module list changed during review. Reopen the module import.');
      let created = false, folderAdded = false;
      try {
        createImlJdtBridge(latest);
        created = true;
        if (folderRequired) {
          const event = workspaceChange(descriptor.directory);
          try {
            folderAdded = vscode.workspace.updateWorkspaceFolders(
              vscode.workspace.workspaceFolders?.length || 0, 0,
              { uri: vscode.Uri.file(descriptor.directory), name: descriptor.name });
          } catch (error) { event.cancel(); throw error; }
          if (!folderAdded) { event.cancel(); throw Error('The module folder could not be added to this window.'); }
          await event.promise;
          if (await awaitWorkspaceReset() === false)
            throw Error('The Java workbench could not finish resetting after the module was added.');
          await waitJavaEngine();
        }
        const metadata = generatedMetadataState(latest);
        const imported = await resyncProject({ projectUri: descriptor.directory,
          configurationFile: path.join(descriptor.directory, '.project'),
          expectedDescriptorDigest: metadata.projectHash,
          expectedFingerprint: buildFingerprint(descriptor.directory),
          expectedModel: 'eclipse', allowProjectExecution: true });
        generatedMetadataState(latest);
        if (!observedImlJdtBridge(latest, imported.projects))
          throw Error('JDT did not report this module and all reviewed source roots, libraries and module dependencies.');
        const currentAfter = imported.projects.find(item => item.uri === current.uri);
        if (!currentAfter || projectRevision(currentAfter) !== modelRevision)
          throw Error('The current Java project model changed during module import. Inspect Java output.');
        const recorded = recordImlModule(currentAfter, descriptor, stored.revision,
          imported.projects.filter(item => !same(item.root, descriptor.directory)));
        await vscode.window.showInformationMessage(
          `${recorded.name}.iml is imported and indexed by the Java engine. Review it under Project Structure > Modules.`);
        return { status: 'imported', projectUri: current.uri, moduleUri: pathToFileURL(descriptor.directory).href,
          file: recorded.file, name: recorded.name, indexedByJavaEngine: true };
      } catch (error) {
        let rollback;
        if (created) {
          try { rollback = rollbackImlJdtBridge(latest); }
          catch (problem) { rollback = { changed: [problem.message] }; }
          try { await java.requestWorkspaceCommand('java.project.changeImportedProjects',
            [[], [], [pathToFileURL(descriptor.directory).href]]); }
          catch { /* The JDT model may already be unavailable. */ }
        }
        if (folderAdded) {
          const folders = vscode.workspace.workspaceFolders || [];
          const index = folders.findIndex(folder => folder.uri?.scheme === 'file' &&
            same(folder.uri.fsPath, descriptor.directory));
          if (index >= 0) {
            try { vscode.workspace.updateWorkspaceFolders(index, 1); }
            catch (problem) { output?.appendLine('Module workspace rollback: ' + problem.message); }
          }
        }
        if (rollback?.changed?.length)
          throw Error(error.message + ' Generated Eclipse metadata changed during import and was left for review: ' +
            rollback.changed.join(', '));
        throw error;
      }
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
