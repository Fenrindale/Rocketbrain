'use strict';

const path = require('node:path');

// The run widget of the title bar: the configurations of the project with the chosen, recent and pinned ones, and what
// the file in the editor has to run. The workbench gets the whole state whenever something in it changes.
const COMMANDS = Object.freeze({ state: 'rocketbrain.java.runWidget.state', select: 'rocketbrain.java.runWidget.select',
  run: 'rocketbrain.java.runWidget.run', save: 'rocketbrain.java.runWidget.save', remove: 'rocketbrain.java.runWidget.remove',
  pin: 'rocketbrain.java.runWidget.pin', expand: 'rocketbrain.java.runWidget.expand' });
const UPDATE = 'rocketbrain.desktop.runWidget.update';
const TYPE_ORDER = ['application', 'gradle', 'junit', 'maven', 'spring-boot', 'testng'];

function registerRunWidget(vscode, { workbench, selection, temporary = null, additional = null, launch = () => null,
  getMode = () => 'intellij', delay = 200 }) {
  const subscriptions = [];
  let disposed = false, timer, sent;
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using run configurations.'); };

  // By type and name; the ones made by running a source stand last.
  const rows = () => [
    ...workbench.listRunConfigurations().map(row => ({ id: row.id, name: row.name, type: row.springBoot ? 'spring-boot' : 'application',
      mainClass: row.mainClass })),
    ...(additional?.list() || []).map(row => ({ id: row.id, name: row.name, type: row.type })),
    ...(temporary?.list() || []).map(row => ({ id: row.id, name: row.name, type: 'application', temporary: true, mainClass: row.mainClass }))
  ].sort((a, b) => Number(a.temporary === true) - Number(b.temporary === true) ||
    TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.name.localeCompare(b.name));

  // The file in front, also while the focus is in a tool window.
  const document = () => {
    const front = vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
    return front && vscode.workspace.textDocuments?.find(item => item.uri.toString() === front.toString()) ||
      vscode.window.activeTextEditor?.document;
  };

  function state() {
    const list = rows(), known = new Set(list.map(row => row.id)), kept = selection.get(), front = document();
    const main = front && launch()?.main(front), own = main && list.find(row => row.mainClass === main.mainClass);
    return {
      configurations: list.map(({ mainClass, ...row }) => row),
      selected: known.has(kept.selected) ? kept.selected : null,
      recent: kept.recent.filter(id => known.has(id)), pinned: kept.pinned.filter(id => known.has(id)), expanded: kept.expanded,
      file: front?.uri.scheme === 'file'
        ? { name: path.basename(front.uri.fsPath), runnable: launch()?.runnable(front) === true } : null,
      context: main ? { ...(own && { id: own.id }), name: own?.name || main.name } : null
    };
  }

  async function send() {
    clearTimeout(timer); timer = undefined;
    if (disposed || getMode() !== 'intellij') return;
    const next = state(), text = JSON.stringify(next);
    if (text === sent) return;
    sent = text;
    try { await vscode.commands.executeCommand(UPDATE, next); } catch { sent = undefined; }
  }
  const later = (wait = 0) => {
    if (disposed) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void send(); }, wait);
    timer.unref?.();
  };

  const find = id => {
    const row = rows().find(item => item.id === id);
    if (!row) throw Error('This run configuration no longer exists.');
    return row;
  };
  async function run({ id = null, debug = false, context = false } = {}) {
    trusted();
    if (id === null) return context
      ? vscode.commands.executeCommand(debug ? 'rocketbrain.java.debugContextConfiguration' : 'rocketbrain.java.runContextConfiguration')
      : launch()?.current(debug);
    const row = find(id);
    await selection.used(id);
    if (row.temporary) return launch()?.start(temporary.get(id), debug);
    if (['application', 'spring-boot'].includes(row.type)) {
      return vscode.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run', { id });
    }
    return additional.run(id, { debug });
  }
  async function save(id) {
    trusted();
    const made = temporary?.get(id);
    if (!made) throw Error('This temporary configuration no longer exists.');
    const stored = await workbench.saveRunConfiguration({ projectUri: made.projectUri, name: made.name, mainClass: made.mainClass,
      projectName: made.projectName, args: [], vmArgs: [] });
    await selection.replace(id, stored.id);
    temporary.remove(id);
    return { id: stored.id };
  }
  async function remove(id) {
    trusted();
    const row = find(id);
    if (row.temporary) temporary.remove(id);
    else if (additional?.get(id)) await additional.remove(id);
    else await workbench.deleteRunConfiguration(id);
    await selection.drop(id);
  }

  const command = (name, handler) => subscriptions.push(vscode.commands.registerCommand(name, async argument => {
    const result = await handler(argument);
    if (name !== COMMANDS.state) await send();
    return result;
  }));
  command(COMMANDS.state, () => { const next = state(); sent = JSON.stringify(next); return next; });
  command(COMMANDS.select, async id => { if (id !== null) find(id); await selection.select(id); });
  command(COMMANDS.run, run);
  command(COMMANDS.save, save);
  command(COMMANDS.remove, remove);
  command(COMMANDS.pin, async ({ id, pinned }) => { find(id); await selection.pin(id, pinned === true); });
  command(COMMANDS.expand, on => selection.expand(on === true));

  for (const listener of [selection.onDidChange(() => later()), temporary?.onDidChange(() => later()), workbench.onDidChange?.(() => later()),
    vscode.window.onDidChangeActiveTextEditor?.(() => later()), vscode.window.tabGroups?.onDidChangeTabs?.(() => later()),
    vscode.workspace.onDidChangeTextDocument?.(event => { if (event.document === document()) later(delay); }),
    vscode.workspace.onDidGrantWorkspaceTrust?.(() => later())]) if (listener) subscriptions.push(listener);

  // The choice made before this widget existed stays.
  if (!selection.known()) void Promise.resolve(vscode.commands.executeCommand('rocketbrain.java.workbench.getSelectedRunConfiguration'))
    .then(chosen => { if (!disposed && chosen?.id && !selection.known()) return selection.select(chosen.id); }).catch(() => {});
  later();
  return { state, refresh: () => later(), dispose() {
    disposed = true;
    clearTimeout(timer);
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { COMMANDS, UPDATE, registerRunWidget };
