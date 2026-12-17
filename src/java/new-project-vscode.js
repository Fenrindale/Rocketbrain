'use strict';

// The extension side of the New Project window (docs/desktop-03370-new-project.md) and of the saved project templates.
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { createNewProject, folderName, gitInit } = require('./new-project-core');
const { GRADLE_VERSIONS, GROOVY_VERSIONS } = require('./project-layouts');
const { listProjectTemplates, saveProjectTemplate, reviewTemplateProject, createTemplateProject, deleteProjectTemplate } = require('./project-templates');
const { desktopJdkLabel, discoverProjectJdks, projectJdk } = require('./desktop-runtime');
const { createSdkTable, keepProjectJdk } = require('./project-sdks');
const { bundledEngine } = require('./bundled-engine');
const { configuredProjectParent } = require('./project-directory-default');
const { SpringProjectTools } = require('../spring/project-tools');

const COMMANDS = Object.freeze({
  start: 'rocketbrain.java.newProject.start',
  create: 'rocketbrain.java.newProject.create',
  cancel: 'rocketbrain.java.newProject.cancel',
  look: 'rocketbrain.java.newProject.look',
  pickJdk: 'rocketbrain.java.newProject.pickJdk',
  spring: 'rocketbrain.java.newProject.spring',
  templateSources: 'rocketbrain.java.projectTemplates.sources',
  templateList: 'rocketbrain.java.projectTemplates.list',
  templateSave: 'rocketbrain.java.projectTemplates.save',
  templateCancelSave: 'rocketbrain.java.projectTemplates.cancelSave',
  templateDelete: 'rocketbrain.java.projectTemplates.delete'
});
const LAST = 'rocketbrain.java.newProject.last.v1';
const key = folder => process.platform === 'win32' ? path.resolve(folder).toLowerCase() : path.resolve(folder);

/** The JDKs as the windows list them: '20' with 'Oracle OpenJDK 20.0.2' beside it. */
function jdkRow(jdk) {
  const label = desktopJdkLabel(jdk), name = /^\d+/u.exec(label)?.[0] || label;
  return { name, detail: label.slice(name.length).trim(), path: jdk.path, release: Number(name) || jdk.major };
}
const jdkTable = (context, discover) => {
  const storage = context?.globalStorageUri?.fsPath || context?.globalStoragePath;
  return createSdkTable(context?.globalState, { discover: discover ?? (() => discoverProjectJdks(storage ? path.join(storage, 'java-engine') : '')), inspect: projectJdk });
};
/** What both windows need to know before they open. */
function wizardFacts(vscode, context, options = {}) {
  const settings = vscode.workspace?.getConfiguration?.('rocketbrain.java.newProject'), read = (name, choices, usual) => { const value = settings?.get?.(name); return choices.includes(value) ? value : usual; };
  let jdks = []; try { jdks = jdkTable(context, options.discoverJdks).list().map(jdkRow); } catch { /* The window then asks for one. */ }
  const groupId = settings?.get?.('defaultGroupId'), last = context?.globalState?.get?.(LAST) ?? {};
  return { jdks, groovy: GROOVY_VERSIONS, gradle: GRADLE_VERSIONS, buildSystem: read('defaultBuildSystem', ['intellij', 'maven', 'gradle'], 'intellij'), gradleDsl: read('defaultGradleDsl', ['kotlin', 'groovy'], 'kotlin'),
    groupId: typeof groupId === 'string' && groupId.trim() ? groupId.trim() : 'org.example', addSampleCode: settings?.get?.('defaultAddSampleCode') !== false, createGitRepository: settings?.get?.('defaultCreateGitRepository') === true,
    ...typeof last.kind === 'string' ? { kind: last.kind } : {}, ...typeof last.gradleVersion === 'string' ? { gradleVersion: last.gradleVersion } : {}, endpoint: vscode.workspace?.getConfiguration?.('rocketbrain.spring.initializr')?.get?.('endpoint') || 'https://start.spring.io/' };
}
const rememberChoice = (context, input) => context?.globalState?.update?.(LAST, { kind: input.kind, ...input.keepGradle === false ? { ...typeof context.globalState.get?.(LAST)?.gradleVersion === 'string' ? { gradleVersion: context.globalState.get(LAST).gradleVersion } : {} } : input.gradleVersion ? { gradleVersion: input.gradleVersion } : {} });

/** A Spring Boot project comes as an archive from the service that the window names. */
async function createSpringProject(input, { signal, tools = new SpringProjectTools({}) } = {}) {
  try {
    const name = folderName(input.name, 'The name'), parent = path.resolve(String(input.parent ?? '')); await fs.mkdir(parent, { recursive: true });
    const review = await tools.previewCreate({ endpoint: input.endpoint, parentUri: pathToFileURL(parent).href, targetName: name, selection: input.selection, signal });
    const done = await tools.apply({ reviewId: review.reviewId, allowWrite: true, allowProjectExecution: true, signal });
    const location = path.join(parent, name), build = ['pom.xml', 'build.gradle.kts', 'build.gradle'].find(file => review.files.some(item => item.path === file));
    return { status: 'created', location, model: build === 'pom.xml' ? 'maven' : 'gradle', kept: [], written: done.filesWritten, ...build ? { build: path.join(location, build) } : {} };
  } catch (error) {
    if (signal?.aborted || error.code === 'ROCKETBRAIN_SPRING_PROJECT_CANCELLED') return { status: 'cancelled' };
    return { status: 'failed', code: 'spring-failed', message: String(error.code ?? '').startsWith('ROCKETBRAIN_') || error.code === 'invalid-request' ? error.message : `${new URL(input.endpoint || 'https://start.spring.io/').host} did not answer.` };
  }
}

function registerNewProject(vscode, options = {}) {
  const subscriptions = [], context = options.context, state = context?.globalState;
  let active, activeTemplateSave;
  const register = (id, handler) => subscriptions.push(vscode.commands.registerCommand(id, handler));
  const templateStorage = () => {
    const folder = context?.globalStorageUri?.fsPath || context?.globalStoragePath;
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
    const selected = localSources().find(folder => key(folder.path) === key(String(input?.sourceRoot || '.')));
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

  register(COMMANDS.start, async () => {
    const projects = path.join(os.homedir(), 'IdeaProjects'), parent = configuredProjectParent(vscode) ?? (await fs.stat(projects).then(stat => stat.isDirectory(), () => false) ? projects : os.homedir());
    const templates = await Promise.resolve().then(() => listProjectTemplates(templateStorage())).catch(() => []);
    return { ...wizardFacts(vscode, context, options), parent, templates: templates.map(({ id, name, description }) => ({ id, name, ...description ? { description } : {} })) };
  });
  // What is at the place where the project would be made: nothing, an empty folder, a folder with files or a file.
  register(COMMANDS.look, async place => {
    if (typeof place !== 'string' || !path.isAbsolute(place)) return 'missing';
    try { return (await fs.readdir(place)).length ? 'full' : 'empty'; } catch (error) { return error.code === 'ENOTDIR' ? 'file' : 'missing'; }
  });
  register(COMMANDS.pickJdk, async () => {
    const home = (await vscode.window.showOpenDialog({ title: 'Select Home Directory for JDK', openLabel: 'OK', canSelectFolders: true, canSelectFiles: false, canSelectMany: false }))?.[0]?.fsPath;
    if (!home) return undefined;
    const jdk = projectJdk(home); await jdkTable(context, options.discoverJdks).update({ added: [jdk.path] });
    return jdkRow(jdk);
  });
  register(COMMANDS.spring, async input => {
    if (typeof input?.saveEndpoint === 'string') { await vscode.workspace.getConfiguration('rocketbrain.spring.initializr').update('endpoint', input.saveEndpoint, vscode.ConfigurationTarget.Global); return undefined; }
    try { return { metadata: await (options.spring ?? new SpringProjectTools({})).metadata({ endpoint: input?.endpoint, ...input?.bootVersion ? { bootVersion: input.bootVersion } : {} }) }; }
    // The client's messages speak of the project files, which aren't asked for yet.
    catch (error) { return { message: String(error.code ?? '').startsWith('ROCKETBRAIN_') ? error.message.replace(/\s*No project files were written\.?/u, '') : 'The service did not answer.' }; }
  });
  register(COMMANDS.create, async input => {
    if (active) return { status: 'failed', code: 'creation-in-progress', message: 'A project is already being created.' };
    const controller = active = new AbortController(), signal = controller.signal;
    try {
      let made;
      if (input?.kind === 'template') {
        const request = { kind: 'template', templateId: input.templateId, name: input.name, location: path.join(String(input.parent ?? ''), folderName(input.name, 'The name')) }, review = await reviewTemplateProject(templateStorage(), request);
        made = review.status === 'ready' ? await createTemplateProject(templateStorage(), request, { reviewId: review.reviewId, signal }) : review;
      } else if (input?.kind === 'spring') {
        made = await createSpringProject(input, { signal, ...options.spring ? { tools: options.spring } : {} });
        if (made.status === 'created' && input.createGitRepository) await gitInit(made.location, { signal }).catch(error => { made.problem = error.message; });
      } else made = await (options.create || createNewProject)(input, { signal, wrapper: options.wrapper ?? bundledEngine()?.gradleWrapper });
      if (made.status === 'created') {
        await rememberChoice(context, input);
        if (typeof input.jdkHome === 'string' && input.jdkHome) await keepProjectJdk(state, made.location, input.jdkHome);
      }
      return made;
    } catch (error) { return { status: 'failed', code: error.code ?? 'creation-failed', message: error.message }; }
    finally { active = undefined; }
  });
  register(COMMANDS.cancel, () => { if (!active) return { status: 'idle' }; active.abort(); return { status: 'cancel-requested' }; });

  return { dispose() { active?.abort(); activeTemplateSave?.abort(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMANDS, createSpringProject, jdkRow, registerNewProject, rememberChoice, wizardFacts };
