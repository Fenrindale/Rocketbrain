'use strict';

const path = require('node:path');
const { PHASES } = require('./workbench-tasks');

const visibleContext = 'rocketbrain.java.runAnythingVisible';

function createRunAnything(vscode, { configurations, projects, listTasks, discoverTasks, runTask, start, configure }) {
  let active, disposed = false;

  function directories() {
    const result = [], seen = new Set();
    const keyFor = root => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);
    for (const project of projects()) {
      if (!project.root || !path.isAbsolute(project.root)) continue;
      const key = keyFor(project.root);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ label: project.name, description: 'Project', detail: project.root, contextRoot: project.root });
    }
    for (const folder of vscode.workspace.workspaceFolders || []) {
      const root = folder.uri?.fsPath;
      if (!root || !path.isAbsolute(root)) continue;
      const key = keyFor(root);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ label: folder.name || path.basename(root), description: 'Workspace', detail: root, contextRoot: root });
    }
    return result;
  }

  function defaultDirectory() {
    const file = vscode.window.activeTextEditor?.document?.uri;
    const root = (file && vscode.workspace.getWorkspaceFolder?.(file) ||
      vscode.workspace.workspaceFolders?.[0])?.uri?.fsPath;
    if (!root) return undefined;
    const nested = directories().filter(item => {
      if (item.contextRoot.length <= root.length) return false;
      const relative = path.relative(item.contextRoot, file?.fsPath || root);
      return relative === '' || relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
    }).sort((a, b) => b.contextRoot.length - a.contextRoot.length);
    return nested[0]?.contextRoot || root;
  }

  function fileDirectory() {
    const file = vscode.window.activeTextEditor?.document?.uri;
    const root = file && vscode.workspace.getWorkspaceFolder?.(file)?.uri?.fsPath;
    if (!root || !file.fsPath || !path.isAbsolute(file.fsPath)) return undefined;
    const relative = path.relative(root, file.fsPath);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return undefined;
    return path.dirname(file.fsPath);
  }

  function items() {
    const result = configurations().map(configuration => ({
      label: configuration.name,
      description: configuration.mainClass,
      configurationId: configuration.id
    }));
    const buildItems = projects().flatMap(project => {
      if (project.tool !== 'maven' && project.tool !== 'gradle') return [];
      const maven = project.tool === 'maven';
      const tasks = listTasks(project);
      const known = new Map(maven ? PHASES.map(name => [name, undefined]) : []);
      for (const task of tasks) known.set(task.name, task.id);
      const choices = Array.from(known, ([name, taskId]) => ({
        label: `${maven ? 'mvn' : 'gradle'} ${name}`,
        description: project.name,
        detail: project.root,
        projectUri: project.uri,
        taskName: name,
        taskId
      }));
      if (!tasks.length) choices.push({
        label: maven ? 'Discover Maven Goals' : 'Discover Gradle Tasks',
        description: project.name,
        detail: project.root,
        projectUri: project.uri
      });
      return choices;
    });
    if (buildItems.length && result.length) result.push({ label: 'Build Tasks', kind: vscode.QuickPickItemKind.Separator });
    result.push(...buildItems);
    if (!result.some(item => item.configurationId)) result.push({ label: 'Add Java Run Configuration', configure: true });
    return result;
  }

  async function show() {
    if (active || disposed) return;
    const baseChoices = items();
    let choices = baseChoices;
    let presented = choices;
    const picker = vscode.window.createQuickPick();
    picker.title = 'Run Anything';
    picker.placeholder = 'Search configurations and tasks, type ? for commands, or open for recent projects';
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.items = choices;
    let selectedDirectory = defaultDirectory(), contextChosen = false, contextMode = false, contextInput = '';
    const contextButton = vscode.ThemeIcon && { icon: new vscode.ThemeIcon('folder'),
      tooltip: 'Choose working directory' };
    if (contextButton) picker.buttons = [contextButton];
    const updateContextButton = () => {
      if (contextButton) {
        contextButton.tooltip = 'Working directory: ' + (selectedDirectory || 'current project') + '. Choose another directory';
        picker.buttons = [contextButton];
      }
    };
    updateContextButton();

    const updateSuggestions = value => {
      if (contextMode) return;
      const input = String(value || '').trim();
      if (!input) { presented = choices; picker.items = presented; return; }
      const extra = input === '?' ? [{ label: '? List Commands', description: 'Open available IDE commands', route: 'commands' }]
        : input.toLowerCase() === 'open' ? [{ label: 'open Recent Projects', description: 'Open a recent project', route: 'recent' }]
          : [{ label: input, description: 'Run this exact command in Terminal', route: 'terminal', commandLine: input }];
      presented = [...choices, ...extra];
      picker.items = presented;
    };

    const chooseContext = () => {
      if (contextMode) {
        contextMode = false;
        picker.placeholder = 'Search configurations and tasks, type ? for commands, or open for recent projects';
        picker.selectedItems = [];
        picker.value = contextInput;
        updateSuggestions(contextInput);
        return;
      }
      contextInput = picker.value || '';
      contextMode = true;
      presented = directories();
      picker.placeholder = 'Choose the project or workspace working directory';
      picker.selectedItems = [];
      picker.value = '';
      picker.items = presented;
    };
    let selection, finish, dismissed = false, closedPicker = false;
    const closed = new Promise(resolve => { finish = resolve; });
    const accept = (debug, currentFileDirectory = false) => {
      if (dismissed || selection) return;
      const item = (debug ? picker.activeItems : picker.selectedItems)[0] || picker.activeItems[0];
      if (contextMode) {
        if (item?.contextRoot && presented.includes(item)) {
          selectedDirectory = item.contextRoot;
          contextChosen = true;
          updateContextButton();
          chooseContext();
        }
        return;
      }
      if (!presented.includes(item) || (debug && !item.configurationId && !item.httpRequest)) return;
      selection = { item, debug, currentFileDirectory, selectedDirectory: contextChosen ? selectedDirectory : undefined };
      picker.hide();
    };
    const subscriptions = [picker.onDidAccept(() => accept(false)), picker.onDidHide(() => {
      closedPicker = true;
      finish();
    })];
    if (typeof picker.onDidChangeValue === 'function') {
      subscriptions.push(picker.onDidChangeValue(updateSuggestions));
    }
    if (contextButton && typeof picker.onDidTriggerButton === 'function') {
      subscriptions.push(picker.onDidTriggerButton(button => { if (button === contextButton) chooseContext(); }));
    }
    active = { accept, alt: () => accept(false, true), close() { dismissed = true; finish(); } };
    try {
      await vscode.commands.executeCommand('setContext', visibleContext, true);
      if (!dismissed) {
        picker.show();
        picker.busy = true;
        void Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.http.listNamedRequests'))
          .then(rows => {
            if (closedPicker || dismissed || selection || !Array.isArray(rows) || !rows.length) return;
            const named = rows.slice(0, 500).filter(row => row && typeof row.label === 'string' &&
              typeof row.name === 'string' && typeof row.uri === 'string' &&
              typeof row.method === 'string' && /^[0-9a-f]{64}$/.test(row.digest || '') &&
              Number.isSafeInteger(row.offset) && row.offset >= 0).map(row => ({
              label: row.label, description: 'HTTP ' + row.method, detail: row.uri, httpRequest: row
            }));
            if (!named.length) return;
            choices = [...baseChoices,
              { label: 'HTTP Requests', kind: vscode.QuickPickItemKind.Separator }, ...named];
            updateSuggestions(picker.value);
          }, () => {})
          .finally(() => { if (!closedPicker && !dismissed) picker.busy = false; })
          .catch(() => {});
      }
      await closed;
    } finally {
      for (const subscription of subscriptions) subscription.dispose();
      picker.dispose();
      try { await vscode.commands.executeCommand('setContext', visibleContext, false); }
      finally { active = undefined; }
    }

    if (!selection || dismissed) return;
    const { item, debug, currentFileDirectory } = selection;
    if (item.configurationId) return start({ configurationId: item.configurationId, debug });
    if (item.configure) return configure();
    if (item.httpRequest) return vscode.commands.executeCommand('rocketbrain.http.runNamedRequest',
      { ...item.httpRequest, approved: true, chooseEnvironment: debug });
    if (item.route === 'commands') return vscode.commands.executeCommand('workbench.action.showCommands');
    if (item.route === 'recent') return vscode.commands.executeCommand('workbench.action.openRecent');
    if (item.route === 'terminal') {
      if (!vscode.workspace?.isTrusted) throw Error('Trust the workspace before running a command.');
      const cwd = currentFileDirectory && fileDirectory() || selection.selectedDirectory || defaultDirectory();
      const terminal = vscode.window.createTerminal({ name: 'Run Anything', ...(cwd && { cwd }) });
      terminal.show();
      terminal.sendText(item.commandLine);
      return;
    }
    const context = { projectUri: item.projectUri, allowProjectExecution: true };
    if (item.taskId) return runTask({ ...context, taskId: item.taskId });
    const loaded = await discoverTasks(context);
    if (!item.taskName) return projects().some(project => project.uri === item.projectUri) ? show() : undefined;
    const taskId = loaded.find(task => task.name === item.taskName)?.id;
    if (!taskId) throw Error('That build task is no longer available.');
    return runTask({ ...context, taskId });
  }

  return { show, debug: () => active?.accept(true), alt: () => active?.alt(), close: () => active?.close(),
    dispose() { disposed = true; active?.close(); } };
}

module.exports = { createRunAnything };
