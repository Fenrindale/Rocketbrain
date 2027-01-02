'use strict';

const fs = require('node:fs');
const path = require('node:path');
const M = require('./workbench-model');
const {TOOLS, GONE, descriptor, existingTasks, buildWindowModel} = require('./build-tool-window-model');
const {onDidChangeModel} = require('../project-model-changes');
const {reviewBuildImportSettings} = require('./build-import-settings');
const {reviewGradleLink, verifyGradleLink} = require('./gradle-link');
const {registerMavenView} = require('./maven-window');

const WINDOWS = Object.freeze({
  maven: Object.freeze({view:'rocketbrain.mavenProjects',container:'rocketbrain-maven-tools',title:'Maven'}),
  gradle: Object.freeze({view:'rocketbrain.gradleProjects',container:'rocketbrain-gradle-tools',title:'Gradle'})
});
const command = (tool,action) => `rocketbrain.java.${tool}.${action}`;
const ACTIONS = Object.freeze(['refresh','reload','reloadAll','discoverTasks','runTask','dependencies','openBuildFile']);
const GRADLE_ACTIONS = Object.freeze(['linkProject','unlinkProject','relinkProject']), MAVEN_ACTIONS = Object.freeze(['ignore','unignore']);
// The pictures of the rows, by what they are.
const ICONS = Object.freeze({project:'package',group:'folder',task:'gear',recent:'play',profile:'checklist',library:'library',loadTasks:'refresh',stale:'warning'});
const samePhysical = (left,right) => {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  try {
    const a = fs.realpathSync.native(left), b = fs.realpathSync.native(right);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch { return false; }
};

function registerBuildToolWindows(vscode, workbench, output, context) {
  let disposed = false;
  const models = {}, views = {}, changes = {}, recent = [];
  const subscriptions = [], busy = new Set(), opened = new Set();
  const recentlyUnlinkedKey = 'rocketbrain.java.gradle.recentlyUnlinked.v1';
  const savedUnlinked = context?.workspaceState?.get(recentlyUnlinkedKey,[]);
  const recentlyUnlinked = Array.isArray(savedUnlinked) ? savedUnlinked.filter(item =>
    item && typeof item.root === 'string' && path.isAbsolute(item.root) &&
    typeof item.file === 'string' && path.dirname(item.file) === item.root &&
    ['build.gradle','build.gradle.kts'].includes(path.basename(item.file))).slice(-20) : [];
  const saveUnlinked = async () => {
    try {
      await context?.workspaceState?.update?.(recentlyUnlinkedKey,
        recentlyUnlinked.map(item => ({...item})));
    } catch (problem) {
      output?.appendLine?.(`Gradle recent link history: ${problem.message}`);
    }
  };
  for (const tool of TOOLS) models[tool] = {tool,roots:[],nodes:new Map()};
  // The modules of a Maven project stand below it.
  const projectNodes = tool => [...models[tool].nodes.values()].filter(node => node.kind === 'project');
  const mavenView = registerMavenView(vscode,context,() => refreshView());
  subscriptions.push(mavenView);
  const roots = () => M.workspaceRoots(vscode.workspace.workspaceFolders || []);
  const check = () => {
    if (disposed) throw M.fail('The Maven and Gradle tool windows are closed.');
    if (!vscode.workspace.isTrusted) throw M.fail('Trust the local workspace before using build tool windows.');
  };
  const snapshot = () => workbench.getSnapshot();
  function refreshView() {
    if (disposed) return;
    for (const tool of TOOLS) {
      try {
        models[tool] = vscode.workspace.isTrusted ? buildWindowModel(tool,snapshot(),workbench,roots(),recent,mavenView.view) :
          {tool,roots:[],nodes:new Map()};
      } catch (problem) {
        output?.appendLine?.(`${WINDOWS[tool].title} tool window: ${problem.message}`);
        models[tool] = {tool,roots:[],nodes:new Map()};
      }
      changes[tool]?.fire(undefined);
    }
  }
  // The node as the tree has it now. Each reading of the projects makes new ones, also while a question is open or a build runs.
  const nodeNow = (tool,node) => {
    const now = node && models[tool].nodes.get(node.id);
    return now && now.projectUri === node.projectUri && now.root === node.root ? now : undefined;
  };
  function selectedNode(tool,arg) {
    const model = models[tool], value = arg || views[tool].selection?.[0];
    if (!value) return null;
    if (value.projectUri && !value.id) return null;
    const node = typeof value === 'string' ? model.nodes.get(value) : nodeNow(tool,value);
    if (!node) throw M.fail('The build tool selection changed. Refresh the view.');
    return node;
  }
  async function chooseProject(tool,arg) {
    check();
    const node = selectedNode(tool,arg), model = models[tool];
    if (node) return model.nodes.get(tool+':'+node.projectId);
    if (arg?.projectUri) {
      const found = projectNodes(tool).find(item => item.projectUri === arg.projectUri);
      if (found) return found;
    }
    const projects = projectNodes(tool);
    if (projects.length === 1) return projects[0];
    const selected = await vscode.window.showQuickPick(projects.map(item => ({label:item.label,
      description:item.root,project:item})),{title:`${WINDOWS[tool].title} · Select project`});
    return selected?.project || null;
  }
  function currentProject(tool,node,{allowChangedBuildFiles=false}={}) {
    check();
    const now = nodeNow(tool,node);
    const problem = now?.children.find(child => child.kind === 'stale' &&
      (!allowChangedBuildFiles || child.detail !== 'Build files changed after Java project observation.'));
    if (problem) throw M.fail(`${now.label}: ${problem.detail}`);
    // A reload takes the build files as they are now: that the projects were read again since the click changes nothing about it.
    const project = now?.kind === 'project' && now.tool === tool && snapshot().projects.find(item => item.id === node.projectId &&
      item.tool === tool && item.uri === node.projectUri && item.root === node.root &&
      (allowChangedBuildFiles || item.buildFingerprint === node.fingerprint));
    if (!project) throw M.fail('The imported build project changed. Refresh the tool window.');
    // Moved away a moment ago: the projects are about to be read again.
    if (!fs.existsSync(project.root)) throw M.fail(`${project.name}: ${GONE}`);
    M.workspacePath(project.root,roots());
    if (!allowChangedBuildFiles &&
        (M.buildFingerprint(project.root) !== project.buildFingerprint || descriptor(project,roots()) !== now.descriptor)) {
      throw M.fail('Build files changed after observation. Refresh the Java project and review this action again.');
    }
    return project;
  }
  function withProgress(title,work) {
    return vscode.window.withProgress ? vscode.window.withProgress({
      location:vscode.ProgressLocation?.Notification || 15,title,cancellable:true
    },async (_progress,cancellation) => {
      try { return await work(cancellation); }
      catch (problem) { if (cancellation?.isCancellationRequested) problem.isCancelled = true; throw problem; }
    }) : work(undefined);
  }
  function nextWorkspaceChange() {
    if (!vscode.workspace.onDidChangeWorkspaceFolders) {
      return {promise:Promise.resolve(true),cancel(){}};
    }
    let complete;
    const promise = new Promise(resolve => {
      let settled = false, subscription, timer;
      complete = observed => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        subscription?.dispose();
        resolve(observed);
      };
      subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => complete(true));
      timer = setTimeout(() => complete(false),5000);
    });
    return {promise,cancel:()=>complete(false)};
  }
  async function refreshProjects() {
    check();
    await withProgress('Refresh Java project model',cancellation=>workbench.refresh({cancellation}));
    refreshView();
    return snapshot();
  }
  // The build files are read from the disk. One that is on its way there, saved a moment ago, has to arrive before they are looked at.
  async function saveFiles() {
    await vscode.workspace.saveAll?.(false);
    check();
  }
  async function reloadOne(tool,arg,confirmed=false,approved) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    if (confirmed && !approved) throw M.fail('Review the selected projects before reloading them.');
    if (!approved) await saveFiles();
    const project = currentProject(tool,node,{allowChangedBuildFiles:true});
    const file = descriptor(project,roots());
    if (approved && (approved.node.id !== node.id || approved.project.uri !== project.uri ||
        approved.project.root !== project.root || approved.file !== file)) {
      throw M.fail('The reviewed project or build descriptor changed. Refresh and review it again.');
    }
    const fingerprint = approved ? approved.fingerprint : M.buildFingerprint(project.root);
    const digest = approved ? approved.digest : M.hash(fs.readFileSync(file,'utf8'));
    const moduleFingerprint = approved ? approved.moduleFingerprint :
      M.verifiedModuleGraph(project.root,tool,roots())?.fingerprint;
    if (!confirmed) {
      const choice = await vscode.window.showWarningMessage(
        `Reload ${project.name} from ${path.basename(file)}? ` +
        (fingerprint !== project.buildFingerprint ? 'Build files changed since the Java model was observed. ' : '') +
        'Build configuration may run during import.',
        {modal:true},'Reload Project');
      if (choice !== 'Reload Project') return null;
    }
    currentProject(tool,node,{allowChangedBuildFiles:true});
    if (M.buildFingerprint(project.root) !== fingerprint || descriptor(project,roots()) !== file ||
        M.hash(fs.readFileSync(file,'utf8')) !== digest ||
        M.verifiedModuleGraph(project.root,tool,roots())?.fingerprint !== moduleFingerprint) {
      throw M.fail('The reviewed build descriptor or module graph changed. Refresh and review it again.');
    }
    const result = await withProgress(`Reload ${project.name}`,cancellation=>workbench.resyncProject({projectUri:project.uri,allowProjectExecution:true,
      configurationFile:file,expectedDescriptorDigest:digest,expectedFingerprint:fingerprint,
      expectedModel:tool,...(moduleFingerprint && {expectedModuleFingerprint:moduleFingerprint}),cancellation}));
    refreshView();
    // The rest of the build is read without them, and nothing else would say why they are not listed.
    const missing = tool === 'maven' ? M.missingMavenModules(project.root) : [];
    if (missing.length) void vscode.window.showWarningMessage(`Maven: ${project.name} names ${missing.length > 1 ? 'modules' : 'a module'} without a pom.xml: ${missing.join(', ')}`);
    return result;
  }
  // The build files as they are now, for a reload that is refused when they change before it starts.
  function review(tool,nodes) {
    return nodes.map(node => {
      const project = currentProject(tool,node,{allowChangedBuildFiles:true});
      const file = descriptor(project,roots()), graph = M.verifiedModuleGraph(project.root,tool,roots());
      return {node,project,file,fingerprint:M.buildFingerprint(project.root),
        digest:M.hash(fs.readFileSync(file,'utf8')),moduleFingerprint:graph?.fingerprint,members:graph?.members || []};
    });
  }
  async function reloadAll(tool) {
    check();
    if (!models[tool].roots.length) return null;
    await saveFiles();
    const nodes = projectNodes(tool).filter(node => !node.isIgnored);
    if (!nodes.length) return null;
    const reviewed = review(tool,nodes);
    const choice = await vscode.window.showWarningMessage(
      (nodes.length === 1 ? `Reload the ${WINDOWS[tool].title} project ${nodes[0].label}? ` :
        `Reload all ${nodes.length} ${WINDOWS[tool].title} projects? `) + 'Build configuration may run during import.',
      {modal:true},'Reload All');
    if (choice !== 'Reload All') return null;
    return reloadReviewed(tool,reviewed);
  }
  async function reloadReviewed(tool,reviewed) {
    for (const item of reviewed) {
      // A module whose folder was away for a moment may leave the list while the question stands. The reload of its build brings it back.
      if (nodeNow(tool,item.node) || !reviewed.some(one => one.members.includes(item.project.root))) currentProject(tool,item.node,{allowChangedBuildFiles:true});
      if (descriptor(item.project,roots()) !== item.file ||
          M.buildFingerprint(item.project.root) !== item.fingerprint ||
          M.hash(fs.readFileSync(item.file,'utf8')) !== item.digest ||
          M.verifiedModuleGraph(item.project.root,tool,roots())?.fingerprint !== item.moduleFingerprint) {
        throw Object.assign(M.fail('The reviewed build descriptor or module graph changed. Refresh and review it again.'),{isChangedMeanwhile:true});
      }
    }
    // The reload of a build takes its modules with it, all but one that only holds modules of its own.
    const results = [], reloaded = new Map();
    for (const item of [...reviewed.filter(one => one.members.length),...reviewed.filter(one => !one.members.length)]) {
      const {root,packaging,buildOnly} = item.project, known = !(buildOnly && packaging === 'pom') && reloaded.get(root);
      if (known) { results.push(known); continue; }
      const current = nodeNow(tool,item.node);
      // A module that the reloaded build no longer names has left the list.
      if (!current && !snapshot().projects.some(project => project.uri === item.project.uri)) continue;
      const result = await reloadOne(tool,current,true,item);
      results.push(result);
      for (const member of item.members) reloaded.set(member,result);
    }
    return results;
  }
  // The projects of changed build files, for Sync Changes: { tool, root } each. The press of its button is the word for it, so nothing is asked.
  // Gradle loads the whole build that a project belongs to. True when all of them were loaded.
  async function loadChanged(files) {
    check();
    await saveFiles();
    refreshView();
    let isWhole = true;
    for (const tool of TOOLS) {
      const projects = snapshot().projects.filter(project => project.tool === tool);
      const wanted = new Set(files.filter(file => file.tool === tool && !(tool === 'maven' && mavenView.isIgnored(file.root))).map(({root}) => tool === 'maven' ? root :
        projects.map(project => project.root).filter(other => M.inside(other,root)).sort((a,b) => a.length-b.length)[0] ?? root));
      if (!wanted.size) continue;
      const nodes = [...models[tool].nodes.values()].filter(node => node.kind === 'project' && wanted.has(node.root));
      isWhole = nodes.length > 0 && await attempt(tool,true,async () => {
        try { return (await reloadReviewed(tool,review(tool,nodes))).length > 0; }
        // A file written again while it was loaded counts as changed still: the bar is back, or it is loaded once more. That is no failure to tell.
        catch (error) { if (error?.isChangedMeanwhile) return false; throw error; }
      }) === true && isWhole;
    }
    return isWhole;
  }
  async function discover(tool,arg) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    const project = currentProject(tool,node);
    if (tool === 'gradle') {
      const choice = await vscode.window.showWarningMessage(
        `Load tasks for ${project.name}? Gradle evaluates this project's build scripts.`,
        {modal:true},'Load Tasks');
      if (choice !== 'Load Tasks') return null;
    }
    currentProject(tool,node);
    const tasks = await withProgress(`Load ${WINDOWS[tool].title} tasks`,cancellation=>workbench.discoverTasks({
      projectUri:project.uri,allowProjectExecution:tool === 'gradle',cancellation}));
    refreshView();
    return tasks;
  }
  async function chooseTask(tool,arg) {
    const source = selectedNode(tool,arg), projectNode = await chooseProject(tool,source || arg);
    if (!projectNode) return null;
    const project = currentProject(tool,projectNode);
    if (source?.kind === 'task' || source?.kind === 'recent') return {project,node:source};
    let candidates = [...models[tool].nodes.values()].filter(item => item.projectId === project.id && item.kind === 'task');
    if (!candidates.length && tool === 'gradle') {
      if (!await discover(tool,projectNode)) return null;
      candidates = [...models[tool].nodes.values()].filter(item => item.projectId === project.id && item.kind === 'task');
    }
    const selected = await vscode.window.showQuickPick(candidates.map(item => ({label:item.taskName,
      description:item.detail,node:item})),{title:`${WINDOWS[tool].title} · Run task`});
    return selected && {project,node:selected.node};
  }
  async function runTask(tool,arg) {
    const selected = await chooseTask(tool,arg);
    if (!selected) return null;
    const {node} = selected, projectNode = models[tool].nodes.get(tool+':'+selected.project.id);
    const project = currentProject(tool,projectNode);
    if (!nodeNow(tool,node) || !['task','recent'].includes(node.kind)) {
      throw M.fail('The selected task changed. Review the build tool tree again.');
    }
    let taskId = node.taskId;
    if (!taskId) {
      const found = await withProgress('Read Maven goals',cancellation=>workbench.discoverTasks({
        projectUri:project.uri,allowProjectExecution:false,cancellation}));
      const task = found.find(item => item.name === node.taskName && item.tool === tool);
      if (!task) throw M.fail('The selected build phase or goal is no longer available.');
      taskId = task.id;
    }
    currentProject(tool,projectNode);
    const result = await withProgress(`Run ${node.taskName}`,cancellation=>workbench.runTask({
      projectUri:project.uri,taskId,allowProjectExecution:true,cancellation}));
    if (tool === 'gradle') {
      const index = recent.findIndex(item => item.projectId === project.id && item.name === node.taskName);
      if (index >= 0) recent.splice(index,1);
      recent.push({projectId:project.id,name:node.taskName});
      while (recent.length > 40) recent.shift();
    }
    refreshView();
    return result;
  }
  async function dependencies(tool,arg) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    const project = currentProject(tool,node);
    if (tool === 'maven' && workbench.mavenResolution?.inspect) {
      const choice = await vscode.window.showWarningMessage(
        `Analyze dependencies for ${project.name}? Maven resolves the project's dependency graph.`,
        {modal:true},'Analyze Dependencies');
      if (choice !== 'Analyze Dependencies') return null;
      currentProject(tool,node);
      const report = await withProgress(`Analyze ${project.name} dependencies`,cancellation=>
        workbench.mavenResolution.inspect({projectUri:project.uri,allowProjectExecution:true,cancellation}));
      await workbench.mavenResolution.showReport(report.id);
      return report;
    }
    const group = models[tool].nodes.get(node.id+':dependencies');
    if (group) await views[tool].reveal(group,{select:true,focus:true,expand:1});
    return group;
  }
  /** An ignored project keeps its row, with a grey name, and is left out of Sync All Projects and Sync Changes. */
  const ignoring = isOn => async (tool,arg) => {
    const node = await chooseProject(tool,arg);
    if (node) await mavenView.ignore(node.root,isOn);
    return node ? isOn : null;
  };
  async function openBuildFile(tool,arg) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    currentProject(tool,node);
    const uri = vscode.Uri.file(node.descriptor);
    return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri),{preview:true});
  }
  async function linkProject(_tool,arg) {
    check();
    const selected = (typeof arg === 'string' ? arg : arg?.uri?.fsPath || arg?.resourceUri?.fsPath || arg?.fsPath) ||
      (await vscode.window.showOpenDialog({title:'Link Gradle Project',openLabel:'Link',
        canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
        filters:{'Gradle build files':['gradle','kts']}}))?.[0]?.fsPath;
    if (!selected) return null;
    const link = reviewGradleLink(selected,vscode.workspace.workspaceFolders || [],snapshot());
    const config = vscode.workspace.getConfiguration?.('rocketbrain.java');
    const setting = key => config?.get(key,key === 'gradleDistribution' ? 'wrapper' : '') ||
      (key === 'gradleDistribution' ? 'wrapper' : '');
    const currentSettings = {
      gradleDistribution:setting('gradleDistribution'),
      gradleImportHome:setting('gradleDistribution') === 'local'
        ? setting('gradleImportHome') || setting('gradleHome') : '',
      gradleJavaHome:setting('gradleJavaHome'),gradleUserHome:setting('gradleUserHome')
    };
    if (typeof vscode.commands.executeCommand === 'function') {
      let choice;
      try {
        choice = await vscode.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog',{
          path:link.review.root,model:'gradle',distribution:currentSettings.gradleDistribution,
          gradleHome:currentSettings.gradleImportHome,javaHome:currentSettings.gradleJavaHome,
          userHome:currentSettings.gradleUserHome
        });
      } catch (problem) {
        if (!/command .* not found|not a registered command/i.test(String(problem?.message || problem))) throw problem;
      }
      if (choice?.status === 'cancelled' || choice?.status === 'back') return null;
      if (choice !== undefined) {
        const selectedSettings = await reviewBuildImportSettings('gradle',choice);
        const normalized = value => value && fs.existsSync(value) ? fs.realpathSync.native(value) : value;
        if (Object.keys(currentSettings).some(key =>
          normalized(currentSettings[key]) !== normalized(selectedSettings[key]))) {
          throw M.fail('This Gradle link uses the current workspace-wide import settings. ' +
            'Change Gradle settings for the workspace, then link this project again.');
        }
      }
    }
    verifyGradleLink(link,vscode.workspace.workspaceFolders || [],snapshot());
    const detail = [
      `Build file: ${link.model.path}`,
      `Project root: ${link.review.root}`,
      `Gradle distribution: ${currentSettings.gradleDistribution === 'local' ? 'local Gradle' : 'project wrapper'}`,
      `Gradle JVM: ${currentSettings.gradleJavaHome || 'workspace default'}`,
      `Gradle user home: ${currentSettings.gradleUserHome || 'default'}`,
      `Reviewed local modules: ${link.model.moduleReview?.members.length || 0}`,
      link.insideWorkspace ? 'The selected root is inside the open workspace.' :
        'The selected root will be added as another workspace folder.',
      'Linking asks the Java engine to import this build. Gradle configuration may execute and the Java engine may write project metadata.'
    ].join('\n');
    const approved = await vscode.window.showWarningMessage('Import Module from Gradle',
      {modal:true,detail},'Link Project');
    if (approved !== 'Link Project') return null;
    verifyGradleLink(link,vscode.workspace.workspaceFolders || [],snapshot());
    let folderAdded = false;
    let folderEvent;
    if (!link.insideWorkspace) {
      if (typeof vscode.workspace.updateWorkspaceFolders !== 'function') {
        throw M.fail('This host cannot add a second local workspace folder.');
      }
      folderEvent = nextWorkspaceChange();
      try {
        folderAdded = vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders.length,0,{
          uri:vscode.Uri.file(link.review.root),name:link.review.name
        });
      } catch (problem) {
        folderEvent.cancel();
        throw problem;
      }
      if (!folderAdded) {
        folderEvent.cancel();
        throw M.fail('The Gradle project folder could not be added to this workspace.');
      }
    }
    try {
      if (folderAdded) {
        if (!await folderEvent.promise || !roots().some(root => samePhysical(root,link.review.root))) {
          throw M.fail('The new workspace folder was not observed. Inspect the workspace before retrying.');
        }
        if (await workbench.awaitWorkspaceReset?.() === false) {
          throw M.fail('The Java workbench could not finish resetting after the folder change.');
        }
      }
      const result = await withProgress(`Link ${link.review.name}`,cancellation=>workbench.resyncProject({
        projectUri:link.review.root,configurationFile:link.model.path,
        expectedDescriptorDigest:link.model.digest,expectedFingerprint:link.review.fingerprint,
        expectedModuleFingerprint:link.model.moduleGraph?.fingerprint,
        expectedModuleReviewFingerprint:!link.model.moduleGraph ? link.model.moduleReview?.fingerprint : undefined,
        expectedModel:'gradle',allowProjectExecution:true,cancellation
      }));
      refreshView();
      const observed = result.projects?.some(item => samePhysical(item.root,link.review.root) && item.tool === 'gradle');
      if (!observed) throw M.fail('The Java engine did not report the linked Gradle root. Inspect Java output and refresh the project model.');
      const previous = recentlyUnlinked.findIndex(item => samePhysical(item.root,link.review.root));
      if (previous >= 0) { recentlyUnlinked.splice(previous,1); await saveUnlinked(); }
      return {status:'linked',root:link.review.root,project:result.projects.find(item =>
        samePhysical(item.root,link.review.root) && item.tool === 'gradle')};
    } catch (problem) {
      refreshView();
      if (!folderAdded) throw problem;
      void vscode.window.showWarningMessage('The Gradle folder was added, but its Java model is unconfirmed. ' +
        `${problem.message} The folder remains open so you can inspect Java output before retrying.`);
      return {status:'attached-unconfirmed',root:link.review.root,error:problem.message};
    }
  }
  async function unlinkProject(_tool,arg) {
    check();
    const node = await chooseProject('gradle',arg);
    if (!node) return null;
    const original = snapshot().projects.find(item => item.id === node.projectId && item.tool === 'gradle' &&
      item.uri === node.projectUri && item.root === node.root);
    if (!original || !nodeNow('gradle',node)) {
      throw M.fail('The selected Gradle project changed. Refresh the tool window.');
    }
    const before = roots(), index = before.findIndex(root => samePhysical(root,original.root));
    if (index < 1 || before.some((root,i) => i !== index && M.inside(original.root,root))) {
      throw M.fail('Unlink from this window currently supports a separate Gradle workspace folder. ' +
        'Keep the original workspace open and select a separately linked Gradle root.');
    }
    if (workbench.hasActiveRunsOrTasks?.()) throw M.fail('Finish the active Java build, task, or run before unlinking.');
    const affected = snapshot().projects.filter(item => M.inside(original.root,item.root));
    const file = ['build.gradle','build.gradle.kts'].map(name => path.join(original.root,name))
      .find(candidate => fs.existsSync(candidate));
    const detail = [
      `Gradle root: ${original.root}`,
      `${affected.length} observed Java project${affected.length === 1 ? '' : 's'} inside this root will leave the workspace.`,
      'The workspace folder and Gradle tree entry will be removed. Files on disk will remain.'
    ].join('\n');
    const choice = await vscode.window.showWarningMessage('Unlink Gradle Project',
      {modal:true,detail},'Unlink Project');
    if (choice !== 'Unlink Project') return null;
    if (!nodeNow('gradle',node) ||
        !snapshot().projects.some(item => item.id === original.id && item.uri === original.uri &&
          item.root === original.root && item.tool === 'gradle') ||
        JSON.stringify(roots()) !== JSON.stringify(before) ||
        workbench.hasActiveRunsOrTasks?.()) {
      throw M.fail('The Gradle project or workspace changed during review. Review unlink again.');
    }
    if (typeof vscode.workspace.updateWorkspaceFolders !== 'function') {
      throw M.fail('This host cannot remove a linked Gradle workspace folder.');
    }
    const folderEvent = nextWorkspaceChange();
    let removed;
    try { removed = vscode.workspace.updateWorkspaceFolders(index,1); }
    catch (problem) { folderEvent.cancel(); throw problem; }
    if (!removed) { folderEvent.cancel(); throw M.fail('The Gradle workspace folder could not be removed.'); }
    try {
      if (!await folderEvent.promise || roots().some(root => samePhysical(root,original.root))) {
        throw M.fail('The workspace folder removal was not observed.');
      }
      if (await workbench.awaitWorkspaceReset?.() === false) {
        throw M.fail('The Java workbench did not finish resetting after unlink.');
      }
      const observed = await refreshProjects();
      if (observed.projects.some(item => M.inside(original.root,item.root))) {
        throw M.fail('The Java engine still reports a project under the removed root.');
      }
      if (file && fs.existsSync(file)) {
        const prior = recentlyUnlinked.findIndex(item => item.root === original.root);
        if (prior >= 0) recentlyUnlinked.splice(prior,1);
        recentlyUnlinked.push({root:original.root,file});
        while (recentlyUnlinked.length > 20) recentlyUnlinked.shift();
        await saveUnlinked();
      }
      return {status:'unlinked',root:original.root,affectedProjects:affected.length};
    } catch (problem) {
      refreshView();
      void vscode.window.showWarningMessage('The Gradle folder was removed, but its Java model is unconfirmed. ' +
        `${problem.message} Review the workspace and Java output before relinking.`);
      return {status:'detached-unconfirmed',root:original.root,error:problem.message};
    }
  }
  async function relinkProject(_tool,arg) {
    check();
    if (arg?.fsPath || arg?.uri?.fsPath || arg?.resourceUri?.fsPath || typeof arg === 'string') {
      return linkProject('gradle',arg);
    }
    const candidates = recentlyUnlinked.filter(item => fs.existsSync(item.file));
    if (!candidates.length) return linkProject('gradle');
    const selected = await vscode.window.showQuickPick(candidates.map(item => ({
      label:path.basename(item.root),description:item.root,file:item.file
    })),{title:'Relink Gradle Project'});
    return selected ? linkProject('gradle',{fsPath:selected.file}) : null;
  }
  // One change of the projects at a time.
  function attempt(tool,isChange,run) {
    if (isChange && busy.has(tool)) {
      void vscode.window.showInformationMessage(`${WINDOWS[tool].title}: The projects are being read. Try again when that is done.`);
      return Promise.resolve(null);
    }
    if (isChange) busy.add(tool);
    return Promise.resolve().then(run).catch(problem => {
      output?.appendLine?.(`${WINDOWS[tool].title} tool window: ${problem.message}`);
      // Not waited for: the buttons work again while the message stands there. Who pressed Cancel knows that it ended.
      if (!problem.isCancelled) void vscode.window.showErrorMessage(`${WINDOWS[tool].title}: ${problem.message}`);
      return null;
    }).finally(() => { if (isChange) busy.delete(tool); });
  }
  const action = {refresh:refreshProjects,reload:reloadOne,reloadAll,discoverTasks:discover,
    runTask,dependencies,openBuildFile,linkProject,unlinkProject,relinkProject,ignore:ignoring(true),unignore:ignoring(false)};
  for (const tool of TOOLS) {
    const changed = new vscode.EventEmitter();
    changes[tool] = changed;
    subscriptions.push(changed);
    const provider = {
      onDidChangeTreeData:changed.event,
      getChildren(item) {
        const model = models[tool];
        return item ? model.nodes.get(item.id) === item ? item.children : [] : model.roots;
      },
      getParent(item) { return models[tool].nodes.get(item.parentId); },
      getTreeItem(item) {
        const current = models[tool].nodes.get(item.id);
        // The rows of a project go when its build file is saved, and come back as soon as it is read again.
        const result = new vscode.TreeItem(item.label,!item.children.length ? vscode.TreeItemCollapsibleState.None :
          opened.has(item.id) ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
        result.id = item.id;
        result.contextValue = `rocketbrainBuildTool.${tool}.${item.kind}${item.isIgnored ? '.ignored' : ''}`;
        if (vscode.ThemeIcon) result.iconPath = new vscode.ThemeIcon(item.isPlugin ? 'plug' : ICONS[item.kind] ?? 'circle-outline');
        if (item.isIgnored) result.resourceUri = mavenView.uri(item.root);
        result.tooltip = item.detail || item.descriptor || item.libraryPath || item.taskName || item.label;
        if (item.isPlugin || item.kind === 'task' && tool === 'gradle') result.description = item.detail;
        if (item.kind === 'loadTasks' && current === item) result.command = {
          command:command(tool,'discoverTasks'),title:'Load Gradle tasks',arguments:[models[tool].nodes.get(tool+':'+item.projectId)]};
        return result;
      }
    };
    const view = vscode.window.createTreeView(WINDOWS[tool].view,{treeDataProvider:provider,showCollapseAll:true});
    views[tool] = view;
    subscriptions.push(view);
    if (view.onDidExpandElement) subscriptions.push(view.onDidExpandElement(({element}) => opened.add(element.id)));
    if (view.onDidCollapseElement) subscriptions.push(view.onDidCollapseElement(({element}) => opened.delete(element.id)));
    if (view.onDidChangeVisibility) subscriptions.push(view.onDidChangeVisibility(event => {
      if (event.visible) refreshView();
    }));
    for (const name of [...ACTIONS,...tool === 'gradle' ? GRADLE_ACTIONS : MAVEN_ACTIONS]) subscriptions.push(vscode.commands.registerCommand(command(tool,name),
      // What only runs or opens something does not wait for a change of the projects.
      arg => attempt(tool,!['runTask','dependencies','openBuildFile',...MAVEN_ACTIONS].includes(name),() => action[name](tool,arg))));
  }
  if (vscode.workspace.onDidChangeWorkspaceFolders) subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(refreshView));
  if (vscode.workspace.onDidSaveTextDocument) subscriptions.push(vscode.workspace.onDidSaveTextDocument(document => {
    if (/^(?:pom\.xml|(?:build|settings)\.gradle(?:\.kts)?)$/.test(path.basename(document.uri.fsPath || ''))) refreshView();
  }));
  // The projects are read when the engine is ready and again after a change on the disk, and tasks are also loaded elsewhere.
  if (workbench.onDidChange) subscriptions.push(onDidChangeModel(workbench,projects => projects.filter(project => TOOLS.includes(project.tool))
    .map(({sourceRoots,...project}) => [project,existingTasks(workbench,project).map(task => task.name)]),refreshView));
  refreshView();
  return {WINDOWS,command,refreshView,refreshProjects,reloadOne,reloadAll,loadChanged,discover,runTask,dependencies,openBuildFile,
    linkProject,unlinkProject,relinkProject,
    getModel:tool=>models[tool],dispose(){if (disposed) return; disposed=true;for(const item of subscriptions)item.dispose();}};
}

module.exports = {WINDOWS,ACTIONS,GRADLE_ACTIONS,command,registerBuildToolWindows};
