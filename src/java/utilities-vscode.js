'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {
  listFileTemplates, listCopyrightProfiles, matchesFileScope, templateVariableError,
  validIdentifier, checkPackage, copyrightHeader, writeTemplateFile, contained, physicalDirectory
} = require('./file-templates');
const { runJavaScratch } = require('./scratch-engine');
const { tellCreated } = require('../made-files');
const { SCRATCH_NAME, storagePaths, regularScratch, migratedScratchPath, migrateLegacyScratchFiles } =
  require('./scratch-storage');

const COMMANDS = Object.freeze({
  newFile: 'rocketbrain.java.newFileFromTemplate',
  openScratch: 'rocketbrain.java.openScratch',
  runScratch: 'rocketbrain.java.runScratch'
});
const SOURCE_SEARCH_EXCLUDE = '**/{.git,.gradle,.metadata,node_modules,target,build,dist,out}/**';
const BUILD_FILES = '**/{pom.xml,build.gradle,build.gradle.kts}';
const INITIAL_SCRATCH = '// Enter Java statements or expressions here. Run with Rocketbrain: Run Java Scratch.\n';

function localUri(uri) {
  return uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
}

function sourceKind(directory) {
  const found = /(?:^|[\\/])src[\\/](main|test)[\\/]java$/i.exec(directory);
  return found?.[1].toLowerCase() || 'any';
}

async function directoryExists(directory) {
  try { await physicalDirectory(directory); return true; }
  catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function sourceRoots(vscode, java) {
  const roots = (vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri));
  const candidates = [], imported=java.workbench?.getSnapshot().projects||[];
  async function add(workspace, directory, create = false, tool = 'java') {
    if (candidates.some(candidate => !path.relative(candidate.path, directory))) return;
    if (!contained(workspace.uri.fsPath, directory)) return;
    try {
      await physicalDirectory(workspace.uri.fsPath);
      if (!create && !await directoryExists(directory)) return;
    } catch {
      // Unavailable paths in a project tree cannot be selected for writing.
      return;
    }
    candidates.push({ workspace, path: directory, source: sourceKind(directory), create, tool });
  }
  function workspaceFor(directory) {
    return roots.filter(folder => contained(folder.uri.fsPath, directory))
      .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];
  }
  for (const project of imported) {
    for (const source of project.sourceRoots) {
      const workspace = source.path && path.isAbsolute(source.path) && workspaceFor(source.path);
      if (workspace && !source.unavailable) await add(workspace, source.path,false,project.tool);
    }
  }
  const descriptors = await vscode.workspace.findFiles(BUILD_FILES, SOURCE_SEARCH_EXCLUDE, 120);
  const builds=new Map();
  for (const uri of descriptors.filter(localUri)) {
    const directory=path.dirname(uri.fsPath),tool=path.basename(uri.fsPath)==='pom.xml'?'maven':'gradle';
    const tools=builds.get(directory)||new Set();
    tools.add(tool);
    builds.set(directory,tools);
  }
  const projects = new Set([
    ...roots.map(folder => folder.uri.fsPath),
    ...builds.keys()
  ]);
  for (const project of projects) {
    const workspace = workspaceFor(project);
    if (!workspace) continue;
    const known=imported.find(candidate=>!path.relative(candidate.root,project)),observed=builds.get(project);
    const tool=known?.tool??(observed?.size===1?[...observed][0]:observed?.size?'unknown':'java');
    const main = path.join(project, 'src', 'main', 'java');
    const test = path.join(project, 'src', 'test', 'java');
    try {
      const hasMain = await directoryExists(main), hasTest = await directoryExists(test);
      if (hasMain || hasTest) {
        await add(workspace, main, !hasMain,tool);
        await add(workspace, test, !hasTest,tool);
      }
    } catch {
      // The other modules in a multi-root workspace remain selectable.
    }
  }
  for (const workspace of roots) {
    if (!candidates.some(candidate => candidate.workspace === workspace)) {
      await add(workspace, workspace.uri.fsPath);
    }
  }
  return candidates.sort((a, b) => a.path.localeCompare(b.path));
}

function defaultPackage(vscode, source, contextUri) {
  const editor = vscode.window.activeTextEditor;
  const anchor = localUri(contextUri) ? contextUri.fsPath : localUri(editor?.document.uri) ?
    path.dirname(editor.document.uri.fsPath) : '';
  if (!anchor || !contained(source.path, anchor)) return '';
  const value = path.relative(source.path, anchor).split(path.sep).join('.');
  try { return checkPackage(value); } catch { return ''; }
}

function javaClassName(value, basePackage) {
  if (typeof value !== 'string' || !value || value.length > 421) return null;
  const parts = value.split('.');
  if (!parts.every(validIdentifier)) return null;
  const packageName = parts.length > 1 ? parts.slice(0, -1).join('.') : basePackage;
  try { checkPackage(packageName); } catch { return null; }
  return { name: parts.at(-1), packageName };
}

function registerJavaUtilities(context, vscode, { java }) {
  const output = vscode.window.createOutputChannel('Rocketbrain Java Scratch');
  const scratchChanges = new vscode.EventEmitter();
  const { scratchDirectory, legacyDirectory, runDirectory } = storagePaths(context);
  const scratchProjects = new Map();
  let activeRun, disposed = false, disposal;
  let migrationQueue = Promise.resolve();

  function trusted() {
    if (!vscode.workspace.isTrusted || disposed) throw Error('Trust the workspace before creating Java files or running scratch code.');
  }

  const sameFile = (left, right) => path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
  const isOpen = file => (vscode.workspace.textDocuments || []).some(document =>
    localUri(document.uri) && sameFile(document.uri.fsPath, file) && !document.isClosed);
  function migrateScratches() {
    const work = migrationQueue.then(() => migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory,
      isOpen, assertTrusted: trusted }));
    migrationQueue = work.catch(() => {});
    return work;
  }

  function choicesFor(source) {
    const settings = vscode.workspace.getConfiguration('rocketbrain.java', vscode.Uri.file(source.path));
    const available=item=>matchesFileScope(item,source.source,source.tool);
    const profiles=listCopyrightProfiles(settings.get('copyrightProfiles',[])).filter(available);
    return {templates:listFileTemplates(settings.get('fileTemplates',[])).filter(available),profiles,
      defaultProfile:profiles.find(profile=>profile.name===settings.get('defaultCopyrightProfile',''))};
  }

  // The header the default copyright profile puts in front of a new Java file, or ''.
  async function defaultCopyrightHeader({ directory, name, packageName }) {
    const source = (await sourceRoots(vscode, java)).filter(candidate => contained(candidate.path, directory)).sort((a, b) => b.path.length - a.path.length)[0];
    const profile = source && choicesFor(source).defaultProfile;
    return profile ? copyrightHeader(profile, name, packageName, new Date().getUTCFullYear()) : '';
  }

  async function createFile({ sourceRoot, templateName, name, packageName = '', variables, copyrightProfile }, expected) {
    trusted();
    if (typeof sourceRoot !== 'string' || !path.isAbsolute(sourceRoot)) throw Error('Choose a local Java source root.');
    const source = (await sourceRoots(vscode, java)).find(candidate => !path.relative(candidate.path, sourceRoot));
    if (!source) throw Error('Choose a current Java source root in the open workspace.');
    const {templates,profiles,defaultProfile}=choicesFor(source);
    const template = templates.find(template => template.name === templateName);
    if (!template) throw Error('Choose an available template for the selected source root.');
    const profile=copyrightProfile===undefined?defaultProfile:profiles.find(item=>item.name===copyrightProfile);
    if(copyrightProfile!==undefined&&copyrightProfile!==null&&!profile)throw Error('Choose a copyright profile available for this project and source root.');
    if(expected&&(JSON.stringify(expected.template)!==JSON.stringify(template)||JSON.stringify(expected.profile)!==JSON.stringify(profile)||
        expected.tool!==source.tool||expected.kind!==source.source))throw Error('The Java template, profile or source root changed. Select them again.');
    const result = await writeTemplateFile({
      workspaceRoot: source.workspace.uri.fsPath, sourceRoot: source.path, template, name, packageName,
      variables,copyrightProfile:profile,createSourceRoot: source.create,
      assertTrusted: () => {
        trusted();
        if (!vscode.workspace.workspaceFolders?.some(folder => localUri(folder.uri) &&
            !path.relative(folder.uri.fsPath, source.workspace.uri.fsPath))) {
          throw Error('The selected Java workspace folder is no longer open.');
        }
      },
      assertTarget: file => {
        if (vscode.workspace.textDocuments.some(document => document.isDirty && localUri(document.uri) &&
            !path.relative(file, document.uri.fsPath))) {
          throw Error('Save or close the pending editor for this Java source file.');
        }
      }
    });
    const uri = vscode.Uri.file(result.path); tellCreated(vscode, [uri]);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
    return { ...result, uri, projectTool:source.tool,copyrightProfile:profile?.name??null };
  }

  async function createInteractive(contextUri, { directJavaClass = false } = {}) {
    const sources = await sourceRoots(vscode, java);
    if (!sources.length) throw Error('Open a workspace with a local Java source folder.');
    const active = localUri(contextUri) ? contextUri : vscode.window.activeTextEditor?.document.uri;
    const choices = sources.map(source => ({
      label: path.relative(source.workspace.uri.fsPath, source.path) || source.workspace.name,
      description: [source.tool==='java'?'Java':source.tool==='maven'?'Maven':source.tool==='gradle'?'Gradle':'Build tool unconfirmed',
        source.create?'Create '+source.source+' source directory':source.workspace.name].join(' · '),
      picked: localUri(active) && contained(source.path, active.fsPath), source
    }));
    choices.sort((a, b) => Number(b.picked) - Number(a.picked));
    const target = directJavaClass ? choices.filter(item => localUri(contextUri) &&
      !item.source.create && contained(item.source.path, contextUri.fsPath))
      .sort((a, b) => b.source.path.length - a.source.path.length)[0] :
      await vscode.window.showQuickPick(choices, { title: 'Java File Template · Source Root' });
    if (directJavaClass && !target) throw Error('Select a Java source or test directory to create a class.');
    if (!target) return;
    const {templates,profiles,defaultProfile}=choicesFor(target.source);
    const choice = directJavaClass ? {template:templates.find(template => template.name === 'Java class')} :
      await vscode.window.showQuickPick(templates.map(template => ({
      label: template.name, template
    })), { title: 'Java File Template · Type' });
    if (directJavaClass && !choice.template) throw Error('Java class template is not available in this source root.');
    if (!choice) return;
    const basePackage = defaultPackage(vscode, target.source, contextUri);
    const enteredName = await vscode.window.showInputBox({
      title: directJavaClass ? 'New Java Class' : 'Java File Template · Type Name',
      prompt: directJavaClass ? 'Enter a class name or fully qualified class name' : 'Enter a Java type name',
      validateInput: value => directJavaClass ?
        (javaClassName(value, basePackage) ? undefined : 'Enter a valid Java class or fully qualified name.') :
        (validIdentifier(value) ? undefined : 'Enter a valid type name without the .java extension.')
    });
    if (enteredName === undefined) return;
    const parsed = directJavaClass ? javaClassName(enteredName, basePackage) : null;
    if (directJavaClass && !parsed) throw Error('Enter a valid Java class or fully qualified name.');
    const name = parsed?.name ?? enteredName;
    const packageName = directJavaClass ? parsed.packageName : await vscode.window.showInputBox({
      title: 'Java File Template · Package', value: basePackage,
      validateInput: value => { try { checkPackage(value); } catch (error) { return error.message; } }
    });
    if (packageName === undefined) return;
    let profile = directJavaClass ? defaultProfile : undefined;
    if(!directJavaClass && profiles.length) {
      const items=[{label:'No copyright header'},...profiles.map(profile=>({label:profile.name,profile}))];
      if(defaultProfile)items.sort((a,b)=>Number(b.profile===defaultProfile)-Number(a.profile===defaultProfile));
      const selection=await vscode.window.showQuickPick(items,{title:'Java File Template · Copyright Profile'});
      if(!selection)return;
      profile=selection.profile;
    }
    const values=[];
    for(const item of choice.template.variables??[]) {
      const value=await vscode.window.showInputBox({title:'Java File Template · '+item.name,prompt:item.prompt,
        value:item.default,validateInput:value=>templateVariableError(item.kind,value)});
      if(value===undefined)return;
      values.push([item.name,value]);
    }
    return createFile({sourceRoot:target.source.path,templateName:choice.template.name,name,packageName,
      variables:Object.fromEntries(values),copyrightProfile:profile?.name??null},
    {template:choice.template,profile,tool:target.source.tool,kind:target.source.source});
  }

  async function openScratch({ name } = {}) {
    trusted();
    if (typeof name !== 'string' || !SCRATCH_NAME.test(name)) throw Error('Use a scratch name with letters, digits, underscores or hyphens.');
    await migrateScratches();
    await fs.mkdir(path.dirname(scratchDirectory), { recursive: true });
    await physicalDirectory(path.dirname(scratchDirectory));
    await fs.mkdir(scratchDirectory, { recursive: true });
    await physicalDirectory(scratchDirectory);
    let file = path.join(scratchDirectory, name + '.jsh');
    const oldFile = legacyDirectory && path.join(legacyDirectory, name + '.jsh');
    const migrated = await migratedScratchPath(oldFile, scratchDirectory);
    if (migrated) file = migrated;
    if (oldFile && isOpen(oldFile)) {
      try { if (await regularScratch(oldFile)) file = oldFile; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const origin = vscode.window.activeTextEditor?.document.uri;
    const workspace = localUri(origin) && vscode.workspace.getWorkspaceFolder(origin);
    trusted();
    try { await fs.writeFile(file, INITIAL_SCRATCH, { encoding: 'utf8', flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!(await fs.lstat(file)).isFile() || path.relative(await fs.realpath(file), file)) {
      throw Error('A Java scratch must be a physical file in scratch storage.');
    }
    const uri = vscode.Uri.file(file);
    if (workspace) scratchProjects.set(file, workspace.uri.fsPath);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
    scratchChanges.fire();
    return { name, uri };
  }

  async function listScratchFiles() {
    try {
      await physicalDirectory(scratchDirectory);
      const rows = await fs.readdir(scratchDirectory, { withFileTypes: true });
      return rows.filter(row => row.isFile() && row.name.endsWith('.jsh') &&
        SCRATCH_NAME.test(path.basename(row.name, '.jsh')))
        .map(row => vscode.Uri.file(path.join(scratchDirectory, row.name)));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async function openInteractiveScratch() {
    const name = await vscode.window.showInputBox({
      title: 'Open Java Scratch', value: 'Scratch',
      prompt: 'Enter a name to open an existing Java scratch or create one',
      validateInput: value => SCRATCH_NAME.test(value) ? undefined : 'Use letters, digits, underscores or hyphens.'
    });
    return name === undefined ? undefined : openScratch({ name });
  }

  async function scratchDocument(uri) {
    const directory = localUri(uri) && [scratchDirectory, legacyDirectory].find(candidate =>
      candidate && sameFile(candidate, path.dirname(uri.fsPath)));
    if (!directory ||
        !uri.fsPath.endsWith('.jsh') || !SCRATCH_NAME.test(path.basename(uri.fsPath, '.jsh'))) {
      throw Error('Open a Rocketbrain Java scratch file first.');
    }
    await physicalDirectory(directory);
    if (!(await fs.lstat(uri.fsPath)).isFile() || path.relative(await fs.realpath(uri.fsPath), uri.fsPath)) {
      throw Error('A Java scratch must be a physical file in scratch storage.');
    }
    return vscode.workspace.openTextDocument(uri);
  }

  function projects() {
    return java.workbench?.getSnapshot().projects || [];
  }

  async function projectClasspaths(projectUri, signal) {
    const workspace = (vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri));
    let project = projects().find(project => project.uri === projectUri);
    if (!project && java.workbench) {
      await java.workbench.refresh({ cancellation: signal });
      project = projects().find(project => project.uri === projectUri);
    }
    trusted();
    if (!project || !workspace.some(folder => contained(folder.uri.fsPath, project.root))) {
      throw Error('Select a Java project observed in an open workspace.');
    }
    const result = await java.requestWorkspaceCommand('java.project.getClasspaths',
      [project.uri, { scope: 'runtime' }], signal);
    if (!Array.isArray(result?.classpaths) || !Array.isArray(result?.modulepaths) || result.modulepaths.length) {
      throw Error('Java Scratch supports a compiled Java project classpath. Choose the isolated JDK for named modules.');
    }
    const cp = result.classpaths.map(entry => typeof entry === 'string' && entry.startsWith('file:') ?
      vscode.Uri.parse(entry) : entry);
    if (cp.some(entry => typeof entry !== 'string' && !localUri(entry))) {
      throw Error('Java Scratch requires local project classpath paths.');
    }
    return { javaHome: project.jdk, classpaths: cp.map(entry => typeof entry === 'string' ? entry : entry.fsPath) };
  }

  async function runScratch({ uri = vscode.window.activeTextEditor?.document.uri, projectUri, signal, selection } = {}) {
    trusted();
    if (activeRun) throw Error('A Java scratch is already running.');
    const controller = new AbortController();
    const cancellation = new vscode.CancellationTokenSource();
    const cancel = () => { controller.abort(); cancellation.cancel(); };
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const task = (async () => {
      const document = await scratchDocument(uri);
      const target = projectUri ? await projectClasspaths(projectUri, cancellation.token) : {};
      const settings = vscode.workspace.getConfiguration('rocketbrain.java');
      const javaHome = target.javaHome || java.getState().javaHome || settings.get('javaHome');
      const source = document.getText(selection);
      const result = await runJavaScratch({
        source, javaHome, classpaths: target.classpaths, storagePath: runDirectory, signal: controller.signal,
        assertTrusted: trusted
      });
      const contextLabel = result.classpathEntries ? 'project classpath' : 'isolated JDK';
      output.appendLine('Java Scratch · ' + path.basename(uri.fsPath) + ' · JDK ' + (result.jdkVersion || '?') + ' · ' + contextLabel);
      if (result.output) output.appendLine(result.output);
      output.appendLine('Run ' + result.state + '.');
      output.show(true);
      return result;
    })();
    activeRun = { task, cancel };
    try { return await task; }
    finally {
      signal?.removeEventListener('abort', cancel);
      cancellation.dispose();
      activeRun = undefined;
    }
  }

  async function runInteractiveScratch() {
    const editor = vscode.window.activeTextEditor;
    const uri = editor?.document.uri;
    await scratchDocument(uri);
    const isolate = { label: 'Independent JDK', description: 'No project classpath', useProject: false };
    const available = [isolate];
    if (vscode.workspace.workspaceFolders?.length && java.workbench) {
      available.push({ label: 'Project classpath', description: 'Use a compiled Java project and its libraries', useProject: true });
    }
    const mode = await vscode.window.showQuickPick(available, { title: 'Run Java Scratch · Classpath' });
    if (!mode) return;
    return vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification, title: 'Java Scratch', cancellable: true
    }, async (_progress, token) => {
      const controller = new AbortController();
      const subscription = token.onCancellationRequested(() => controller.abort());
      if (token.isCancellationRequested) controller.abort();
      try {
        let projectUri;
        if (mode.useProject) {
          if (!projects().length) await java.workbench.refresh({ cancellation: token });
          const origin = scratchProjects.get(uri.fsPath);
          const choices = projects().map(project => ({
            label: project.name, description: project.root, project,
            picked: !!origin && contained(origin, project.root)
          })).sort((a, b) => Number(b.picked) - Number(a.picked));
          if (!choices.length) throw Error('Import a Java project before selecting a classpath.');
          const selected = await vscode.window.showQuickPick(choices, { title: 'Run Java Scratch · Project' }, token);
          if (!selected) return;
          projectUri = selected.project.uri;
        }
        return await runScratch({ uri, projectUri, signal: controller.signal,
          selection: editor.selection && !editor.selection.isEmpty ? editor.selection : undefined });
      } finally { subscription.dispose(); }
    });
  }

  function command(name, work) {
    return vscode.commands.registerCommand(name, async value => {
      try { trusted(); return await work(value); }
      catch (error) { await vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); return null; }
    });
  }
  const subscriptions = [
    command(COMMANDS.newFile, async value => {
      if (value?.sourceRoot) return createFile(value);
      if (value?.contextValue !== 'rocketbrain.project.directory') return createInteractive(value);
      const folder = value.resourceUri;
      if (!localUri(folder) || !vscode.workspace.getWorkspaceFolder(folder)) {
        throw Error('Choose a local directory in the Project view.');
      }
      await physicalDirectory(folder.fsPath);
      return createInteractive(folder, { directJavaClass: value.directJavaClass === true });
    }),
    command(COMMANDS.openScratch, value => value?.name ? openScratch(value) : openInteractiveScratch()),
    command(COMMANDS.runScratch, value => value?.uri ? runScratch(value) : runInteractiveScratch())
  ];
  if (vscode.workspace.onDidChangeWorkspaceFolders) {
    subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => activeRun?.cancel()));
  }
  return {
    createFile, defaultCopyrightHeader, openScratch, runScratch, migrateScratches, listScratchFiles,
    onDidChangeScratch: scratchChanges.event,
    dispose() {
      if (disposal) return disposal;
      disposed = true;
      activeRun?.cancel();
      disposal = Promise.allSettled(activeRun ? [activeRun.task] : []).then(() => {
        for (const subscription of subscriptions) subscription.dispose();
        scratchChanges.dispose();
        output.dispose();
      });
      return disposal;
    }
  };
}

module.exports = { registerJavaUtilities, COMMANDS, sourceRoots };
