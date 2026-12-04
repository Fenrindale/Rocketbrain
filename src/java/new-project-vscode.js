'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { reviewNewProject, createNewProject } = require('./new-project-core');
const { desktopJavaHome, discoverDesktopJdk } = require('./desktop-runtime');

const COMMANDS = Object.freeze({
  review: 'rocketbrain.java.newProject.review',
  create: 'rocketbrain.java.newProject.create',
  status: 'rocketbrain.java.newProject.status',
  cancel: 'rocketbrain.java.newProject.cancel',
  pickParent: 'rocketbrain.java.newProject.pickParent',
  pickJdk: 'rocketbrain.java.newProject.pickJdk',
  defaults: 'rocketbrain.java.newProject.defaults',
  open: 'rocketbrain.java.newProject.open'
});

function registerNewProject(vscode, options = {}) {
  const subscriptions = [];
  let active;
  let state = { phase: 'idle' };
  const register = (id, handler) => subscriptions.push(vscode.commands.registerCommand(id, handler));
  const review = options.review || reviewNewProject;
  const create = options.create || createNewProject;

  register(COMMANDS.review, input => review(input));
  register(COMMANDS.create, async payload => {
    if (active) return { status: 'failed', code: 'creation-in-progress', message: 'A project is already being created.' };
    if (!payload?.request || !payload?.reviewId) {
      return { status: 'failed', code: 'review-required', message: 'Review the project before creating it.' };
    }
    const controller = new AbortController();
    active = controller;
    state = { phase: 'starting' };
    try {
      const result = await create(payload.request, { reviewId: payload.reviewId, signal: controller.signal,
        onProgress: progress => { if (!controller.signal.aborted) state = { ...progress }; } });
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
  register(COMMANDS.pickParent, async () => {
    const selection = await vscode.window.showOpenDialog({ title: 'New Project Location', openLabel: 'Select Parent Folder',
      canSelectFolders: true, canSelectFiles: false, canSelectMany: false });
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
    const configuredParent = newProjectSettings?.get?.('defaultParent', '');
    if (typeof configuredParent === 'string' && path.isAbsolute(configuredParent.trim())) {
      parent = path.resolve(configuredParent.trim());
    }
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
      if (configured) jdk = desktopJavaHome(configured);
    } catch { /* A missing or stale configured JDK can be replaced in the wizard. */ }
    if (!jdk) {
      const storage = options.context?.globalStorageUri?.fsPath || options.context?.globalStoragePath;
      try { jdk = (options.detectJdk || discoverDesktopJdk)(storage ? path.join(storage, 'java-engine') : ''); }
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

  return { dispose() { active?.abort(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMANDS, registerNewProject };
