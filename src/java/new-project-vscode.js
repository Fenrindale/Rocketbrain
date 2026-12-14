'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { reviewNewProject, createNewProject } = require('./new-project-core');
const { listProjectTemplates, saveProjectTemplate, reviewTemplateProject,
  createTemplateProject, deleteProjectTemplate } = require('./project-templates');
const { desktopJavaHome, discoverDesktopJdk, discoverProjectJdks, projectJdk } = require('./desktop-runtime');
const { bundledEngine } = require('./bundled-engine');
const { configuredProjectParent, existingProjectDirectoryUri } = require('./project-directory-default');

const COMMANDS = Object.freeze({
  review: 'rocketbrain.java.newProject.review',
  create: 'rocketbrain.java.newProject.create',
  status: 'rocketbrain.java.newProject.status',
  cancel: 'rocketbrain.java.newProject.cancel',
  pickParent: 'rocketbrain.java.newProject.pickParent',
  pickJdk: 'rocketbrain.java.newProject.pickJdk',
  defaults: 'rocketbrain.java.newProject.defaults',
  open: 'rocketbrain.java.newProject.open',
  templateSources: 'rocketbrain.java.projectTemplates.sources',
  templateList: 'rocketbrain.java.projectTemplates.list',
  templateSave: 'rocketbrain.java.projectTemplates.save',
  templateCancelSave: 'rocketbrain.java.projectTemplates.cancelSave',
  templateDelete: 'rocketbrain.java.projectTemplates.delete'
});

function registerNewProject(vscode, options = {}) {
  const subscriptions = [];
  let active;
  let activeTemplateSave;
  let state = { phase: 'idle' };
  const register = (id, handler) => subscriptions.push(vscode.commands.registerCommand(id, handler));
  const review = options.review || reviewNewProject;
  const create = options.create || createNewProject;
  const storage = () => options.context?.globalStorageUri?.fsPath || options.context?.globalStoragePath || '';
  const templateStorage = () => {
    const folder = storage();
    if (!folder) throw Error('Project template storage is unavailable.');
    return folder;
  };
  const localSources = () => (vscode.workspace?.workspaceFolders || [])
    .filter(folder => folder.uri?.scheme === 'file' && typeof folder.uri.fsPath === 'string')
    .map(folder => ({name: folder.name || path.basename(folder.uri.fsPath), path: path.resolve(folder.uri.fsPath)}));

  register(COMMANDS.templateSources, () => localSources());
  register(COMMANDS.templateList, async () => listProjectTemplates(templateStorage()));
  register(COMMANDS.templateSave, async input => {
    if (activeTemplateSave) return {status: 'failed', message: 'A project template is already being saved.'};
    if (!vscode.workspace?.isTrusted) return {status: 'failed', message: 'Trust this project before saving it as a template.'};
    const selected = localSources().find(folder => process.platform === 'win32'
      ? folder.path.toLowerCase() === String(input?.sourceRoot || '').toLowerCase()
      : folder.path === input?.sourceRoot);
    if (!selected) return {status: 'failed', message: 'Select an open local project folder.'};
    const controller = new AbortController();
    activeTemplateSave = controller;
    try { return await saveProjectTemplate(templateStorage(), {...input, sourceRoot: selected.path}, {signal: controller.signal}); }
    finally { activeTemplateSave = undefined; }
  });
  register(COMMANDS.templateCancelSave, () => {
    if (!activeTemplateSave) return {status: 'idle'};
    activeTemplateSave.abort();
    return {status: 'cancel-requested'};
  });
  register(COMMANDS.templateDelete, id => deleteProjectTemplate(templateStorage(), id));
  register(COMMANDS.review, input => input?.kind === 'template'
    ? reviewTemplateProject(templateStorage(), input) : review(input));
  register(COMMANDS.create, async payload => {
    if (active) return { status: 'failed', code: 'creation-in-progress', message: 'A project is already being created.' };
    if (!payload?.request || !payload?.reviewId) {
      return { status: 'failed', code: 'review-required', message: 'Review the project before creating it.' };
    }
    const controller = new AbortController();
    active = controller;
    state = { phase: 'starting' };
    try {
      const creator = payload.request.kind === 'template'
        ? input => createTemplateProject(templateStorage(), input, {reviewId: payload.reviewId,
          signal: controller.signal,
          onProgress: progress => {if (!controller.signal.aborted) state = {...progress};}})
        : input => create(input, { reviewId: payload.reviewId, signal: controller.signal,
          onProgress: progress => { if (!controller.signal.aborted) state = { ...progress }; } });
      const result = await creator(payload.request);
      state = { phase: result.status, ...(result.code ? { code: result.code } : {}) };
      return result;
    } catch {
      state = { phase: 'failed', code: 'creation-failed' };
      return { status: 'failed', code: 'creation-failed', message: 'The project could not be created.' };
    } finally { active = undefined; }
  });
  register(COMMANDS.status, () => ({ ...state }));
  register(COMMANDS.cancel, () => {
    if (!active) return { status: 'idle' };
    active.abort();
    state = { phase: 'cancel-requested' };
    return { status: 'cancel-requested' };
  });
  register(COMMANDS.pickParent, async currentParent => {
    const defaultUri = existingProjectDirectoryUri(vscode, currentParent) ||
      existingProjectDirectoryUri(vscode);
    const selection = await vscode.window.showOpenDialog({ title: 'New Project Location', openLabel: 'Select Parent Folder',
      canSelectFolders: true, canSelectFiles: false, canSelectMany: false,
      ...(defaultUri && { defaultUri }) });
    return selection?.[0]?.fsPath;
  });
  register(COMMANDS.pickJdk, async () => {
    const selection = await vscode.window.showOpenDialog({ title: 'Choose JDK Home', openLabel: 'Select JDK',
      canSelectFolders: true, canSelectFiles: false, canSelectMany: false });
    const chosen = selection?.[0]?.fsPath;
    return chosen ? path.resolve(chosen) : undefined;
  });
  register(COMMANDS.defaults, async () => {
    const home = os.homedir();
    const projects = path.join(home, 'IdeaProjects');
    let parent = home;
    try { if ((await fs.stat(projects)).isDirectory()) parent = projects; } catch { /* Use the home folder. */ }
    const newProjectSettings = vscode.workspace?.getConfiguration?.('rocketbrain.java.newProject');
    const configuredParent = configuredProjectParent(vscode);
    if (configuredParent) parent = configuredParent;
    const configuredBuildSystem = newProjectSettings?.get?.('defaultBuildSystem', 'intellij');
    const configuredGradleDsl = newProjectSettings?.get?.('defaultGradleDsl', 'kotlin');
    const configuredGroupId = newProjectSettings?.get?.('defaultGroupId', 'org.example');
    const buildSystem = ['intellij', 'maven', 'gradle'].includes(configuredBuildSystem)
      ? configuredBuildSystem : 'intellij';
    const gradleDsl = ['kotlin', 'groovy'].includes(configuredGradleDsl) ? configuredGradleDsl : 'kotlin';
    const groupId = typeof configuredGroupId === 'string' && configuredGroupId.trim()
      ? configuredGroupId.trim() : 'org.example';
    const createGitRepository = newProjectSettings?.get?.('defaultCreateGitRepository', false) === true;
    const addSampleCode = newProjectSettings?.get?.('defaultAddSampleCode', true) !== false;
    let jdk;
    try {
      const configured = vscode.workspace?.getConfiguration?.('rocketbrain.java')?.get?.('javaHome');
      if (configured) jdk = (bundledEngine() ? projectJdk : desktopJavaHome)(configured);
    } catch { /* A missing or stale configured JDK can be replaced in the wizard. */ }
    if (!jdk) {
      const storage = options.context?.globalStorageUri?.fsPath || options.context?.globalStoragePath;
      const detect = options.detectJdk || (bundledEngine() ? target => discoverProjectJdks(target)[0] : discoverDesktopJdk);
      try { jdk = detect(storage ? path.join(storage, 'java-engine') : ''); }
      catch { /* The wizard will require the user to choose a JDK. */ }
    }
    return { parent, jdkHome: jdk?.path, javaVersion: jdk?.version,
      buildSystem, gradleDsl, groupId, createGitRepository, addSampleCode };
  });
  register(COMMANDS.open, async input => {
    const folder = String(input?.path || '');
    if (!path.isAbsolute(folder) || folder === path.parse(folder).root) {
      return { status: 'failed', code: 'invalid-project', message: 'Choose a created project folder.' };
    }
    try { if (!(await fs.stat(folder)).isDirectory()) throw Error('not a directory'); }
    catch { return { status: 'failed', code: 'invalid-project', message: 'The created project folder is missing.' }; }
    const newWindow = input?.openInNewWindow === true;
    const openFolder = async () => {
      await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(folder),
        { forceNewWindow: newWindow });
      return { status: 'opening', path: folder };
    };
    if (input?.safeMode === true) return openFolder();
    const imported = await vscode.commands.executeCommand('rocketbrain.java.importProject',
      { uri: vscode.Uri.file(folder), openInNewWindow: newWindow });
    if (imported?.status === 'opened' || imported?.status === 'imported') {
      return { status: imported.status === 'opened' ? 'opening' : 'imported', path: folder };
    }
    if (imported?.status === 'unsupported') return openFolder();
    if (imported?.status === 'cancelled') return { status: 'cancelled', step: imported.step || 'import' };
    if (['trust-needed', 'setup-needed', 'engine-not-ready', 'model-ambiguous',
      'descriptor-ambiguous', 'observed-sources', 'observed-in-parent',
      'not-discovered'].includes(imported?.status)) {
      return { status: imported.status, path: folder };
    }
    return { status: 'failed', code: 'import-failed',
      message: imported?.message || 'The new project could not be opened.' };
  });

  return { dispose() { active?.abort(); activeTemplateSave?.abort(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMANDS, registerNewProject };
