'use strict';

const { PHASES } = require('./workbench-tasks');

const visibleContext = 'rocketbrain.java.runAnythingVisible';

function createRunAnything(vscode, { configurations, projects, listTasks, discoverTasks, runTask, start, configure }) {
  let active, disposed = false;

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
    const choices = items();
    const picker = vscode.window.createQuickPick();
    picker.title = 'Run Anything';
    picker.placeholder = 'Search Java configurations, Maven goals, or Gradle tasks';
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.items = choices;

    let selection, finish, dismissed = false;
    const closed = new Promise(resolve => { finish = resolve; });
    const accept = debug => {
      if (dismissed || selection) return;
      const item = (debug ? picker.activeItems : picker.selectedItems)[0] || picker.activeItems[0];
      if (!choices.includes(item) || (debug && !item.configurationId)) return;
      selection = { item, debug };
      picker.hide();
    };
    const subscriptions = [picker.onDidAccept(() => accept(false)), picker.onDidHide(finish)];
    active = { accept, close() { dismissed = true; finish(); } };
    try {
      await vscode.commands.executeCommand('setContext', visibleContext, true);
      if (!dismissed) picker.show();
      await closed;
    } finally {
      for (const subscription of subscriptions) subscription.dispose();
      picker.dispose();
      try { await vscode.commands.executeCommand('setContext', visibleContext, false); }
      finally { active = undefined; }
    }

    if (!selection || dismissed) return;
    const { item, debug } = selection;
    if (item.configurationId) return start({ configurationId: item.configurationId, debug });
    if (item.configure) return configure();
    const context = { projectUri: item.projectUri, allowProjectExecution: true };
    if (item.taskId) return runTask({ ...context, taskId: item.taskId });
    const loaded = await discoverTasks(context);
    if (!item.taskName) return projects().some(project => project.uri === item.projectUri) ? show() : undefined;
    const taskId = loaded.find(task => task.name === item.taskName)?.id;
    if (!taskId) throw Error('That build task is no longer available.');
    return runTask({ ...context, taskId });
  }

  return { show, debug: () => active?.accept(true), close: () => active?.close(),
    dispose() { disposed = true; active?.close(); } };
}

module.exports = { createRunAnything };
