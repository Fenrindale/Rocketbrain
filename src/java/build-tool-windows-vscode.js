'use strict';

const fs = require('node:fs');
const path = require('node:path');
const M = require('./workbench-model');
const {TOOLS, descriptor, buildWindowModel} = require('./build-tool-window-model');

const WINDOWS = Object.freeze({
  maven: Object.freeze({view:'rocketbrain.mavenProjects',container:'rocketbrain-maven-tools',title:'Maven'}),
  gradle: Object.freeze({view:'rocketbrain.gradleProjects',container:'rocketbrain-gradle-tools',title:'Gradle'})
});
const command = (tool,action) => `rocketbrain.java.${tool}.${action}`;
const ACTIONS = Object.freeze(['refresh','reload','reloadAll','discoverTasks','runTask','dependencies','openBuildFile']);

function registerBuildToolWindows(vscode, workbench, output) {
  let disposed = false;
  const models = {}, views = {}, changes = {}, recent = [];
  const subscriptions = [], busy = new Set();
  for (const tool of TOOLS) models[tool] = {tool,roots:[],nodes:new Map()};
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
        models[tool] = vscode.workspace.isTrusted ? buildWindowModel(tool,snapshot(),workbench,roots(),recent) :
          {tool,roots:[],nodes:new Map()};
      } catch (problem) {
        output?.appendLine?.(`${WINDOWS[tool].title} tool window: ${problem.message}`);
        models[tool] = {tool,roots:[],nodes:new Map()};
      }
      changes[tool]?.fire(undefined);
    }
  }
  function selectedNode(tool,arg) {
    const model = models[tool], value = arg || views[tool].selection?.[0];
    if (!value) return null;
    if (value.projectUri && !value.id) return null;
    const node = model.nodes.get(typeof value === 'string' ? value : value.id);
    if (!node || typeof value === 'object' && node !== value) throw M.fail('The build tool selection changed. Refresh the view.');
    return node;
  }
  async function chooseProject(tool,arg) {
    check();
    const node = selectedNode(tool,arg), model = models[tool];
    if (node) return model.nodes.get(tool+':'+node.projectId);
    if (arg?.projectUri) {
      const found = model.roots.find(item => item.projectUri === arg.projectUri);
      if (found) return found;
    }
    const projects = model.roots.filter(item => item.kind === 'project');
    if (projects.length === 1) return projects[0];
    const selected = await vscode.window.showQuickPick(projects.map(item => ({label:item.label,
      description:item.root,project:item})),{title:`${WINDOWS[tool].title} · Select project`});
    return selected?.project || null;
  }
  function currentProject(tool,node,{allowChangedBuildFiles=false}={}) {
    check();
    if (!node || node.tool !== tool || models[tool].nodes.get(node.id) !== node || node.kind !== 'project' ||
        node.children.some(child => child.kind === 'stale' &&
          (!allowChangedBuildFiles || child.detail !== 'Build files changed after Java project observation.'))) {
      throw M.fail('Refresh the observed build project before using this action.');
    }
    const project = snapshot().projects.find(item => item.id === node.projectId && item.tool === tool &&
      item.uri === node.projectUri && item.root === node.root && item.buildFingerprint === node.fingerprint);
    if (!project) throw M.fail('The imported build project changed. Refresh the tool window.');
    M.workspacePath(project.root,roots());
    if (!allowChangedBuildFiles &&
        (M.buildFingerprint(project.root) !== project.buildFingerprint || descriptor(project,roots()) !== node.descriptor)) {
      throw M.fail('Build files changed after observation. Refresh the Java project and review this action again.');
    }
    return project;
  }
  function withProgress(title,work) {
    return vscode.window.withProgress ? vscode.window.withProgress({
      location:vscode.ProgressLocation?.Notification || 15,title,cancellable:true
    },(_progress,cancellation)=>work(cancellation)) : work(undefined);
  }
  async function refreshProjects() {
    check();
    await withProgress('Refresh Java project model',cancellation=>workbench.refresh({cancellation}));
    refreshView();
    return snapshot();
  }
  async function reloadOne(tool,arg,confirmed=false,approved) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    if (confirmed && !approved) throw M.fail('Review the selected projects before reloading them.');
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
    return result;
  }
  async function reloadAll(tool) {
    check();
    const nodes = [...models[tool].roots];
    if (!nodes.length) return null;
    const reviewed = nodes.map(node => {
      const project = currentProject(tool,node,{allowChangedBuildFiles:true});
      const file = descriptor(project,roots());
      return {node,project,file,fingerprint:M.buildFingerprint(project.root),
        digest:M.hash(fs.readFileSync(file,'utf8')),
        moduleFingerprint:M.verifiedModuleGraph(project.root,tool,roots())?.fingerprint};
    });
    const choice = await vscode.window.showWarningMessage(
      `Reload all ${nodes.length} observed ${WINDOWS[tool].title} projects? Build configuration may run during import.`,
      {modal:true},'Reload All');
    if (choice !== 'Reload All') return null;
    for (const item of reviewed) {
      currentProject(tool,item.node,{allowChangedBuildFiles:true});
      if (descriptor(item.project,roots()) !== item.file ||
          M.buildFingerprint(item.project.root) !== item.fingerprint ||
          M.hash(fs.readFileSync(item.file,'utf8')) !== item.digest ||
          M.verifiedModuleGraph(item.project.root,tool,roots())?.fingerprint !== item.moduleFingerprint) {
        throw M.fail('The reviewed build descriptor or module graph changed. Refresh and review it again.');
      }
    }
    const results = [];
    for (const item of reviewed) {
      const current = models[tool].nodes.get(item.node.id);
      if (!current || current.fingerprint !== item.node.fingerprint ||
          current.projectUri !== item.node.projectUri) {
        throw M.fail('The project list changed during reload. Review the remaining projects.');
      }
      results.push(await reloadOne(tool,current,true,item));
    }
    return results;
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
    const {node} = selected, projectNode = models[tool].nodes.get(tool+':'+node.projectId);
    const project = currentProject(tool,projectNode);
    if (models[tool].nodes.get(node.id) !== node || !['task','recent'].includes(node.kind)) {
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
  async function openBuildFile(tool,arg) {
    const node = await chooseProject(tool,arg);
    if (!node) return null;
    currentProject(tool,node);
    const uri = vscode.Uri.file(node.descriptor);
    return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri),{preview:true});
  }
  const action = {refresh:refreshProjects,reload:reloadOne,reloadAll,discoverTasks:discover,
    runTask,dependencies,openBuildFile};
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
        const result = new vscode.TreeItem(item.label,item.children.length ?
          vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
        result.id = item.id;
        result.contextValue = `rocketbrainBuildTool.${tool}.${item.kind}`;
        result.tooltip = item.detail || item.descriptor || item.libraryPath || item.taskName || item.label;
        if (item.kind === 'project') result.description = tool;
        if (item.kind === 'task') result.description = item.detail;
        if (item.kind === 'loadTasks' && current === item) result.command = {
          command:command(tool,'discoverTasks'),title:'Load Gradle tasks',arguments:[models[tool].nodes.get(tool+':'+item.projectId)]};
        return result;
      }
    };
    const view = vscode.window.createTreeView(WINDOWS[tool].view,{treeDataProvider:provider,showCollapseAll:true});
    views[tool] = view;
    subscriptions.push(view);
    if (view.onDidChangeVisibility) subscriptions.push(view.onDidChangeVisibility(event => {
      if (event.visible) refreshView();
    }));
    for (const name of ACTIONS) subscriptions.push(vscode.commands.registerCommand(command(tool,name),arg => {
      if (busy.has(tool)) return Promise.resolve(null);
      busy.add(tool);
      return Promise.resolve().then(() => action[name](tool,arg)).catch(async problem => {
        output?.appendLine?.(`${WINDOWS[tool].title} tool window: ${problem.message}`);
        await vscode.window.showErrorMessage(`${WINDOWS[tool].title}: ${problem.message}`);
        return null;
      }).finally(() => busy.delete(tool));
    }));
  }
  if (vscode.workspace.onDidChangeWorkspaceFolders) subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(refreshView));
  if (vscode.workspace.onDidSaveTextDocument) subscriptions.push(vscode.workspace.onDidSaveTextDocument(document => {
    if (/^(?:pom\.xml|(?:build|settings)\.gradle(?:\.kts)?)$/.test(path.basename(document.uri.fsPath || ''))) refreshView();
  }));
  refreshView();
  return {WINDOWS,command,refreshView,refreshProjects,reloadOne,reloadAll,discover,runTask,dependencies,openBuildFile,
    getModel:tool=>models[tool],dispose(){if (disposed) return; disposed=true;for(const item of subscriptions)item.dispose();}};
}

module.exports = {WINDOWS,ACTIONS,command,registerBuildToolWindows};
