'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The run widget of the title bar: the configurations of the project with the chosen, recent and pinned ones, and what
// the file in the editor has to run. The workbench gets the whole state whenever something in it changes.
const COMMANDS = Object.freeze({ state: 'rocketbrain.java.runWidget.state', select: 'rocketbrain.java.runWidget.select',
  run: 'rocketbrain.java.runWidget.run', save: 'rocketbrain.java.runWidget.save', remove: 'rocketbrain.java.runWidget.remove',
  pin: 'rocketbrain.java.runWidget.pin', expand: 'rocketbrain.java.runWidget.expand', source: 'rocketbrain.java.runWidget.source', group: 'rocketbrain.java.runWidget.group' });
const UPDATE = 'rocketbrain.desktop.runWidget.update';

function registerRunWidget(vscode, { store, runner, workbench, selection, launch = () => null,
  getMode = () => 'intellij', delay = 200 }) {
  const subscriptions = [];
  let disposed = false, timer, sent;
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using run configurations.'); };

  // As in the dialog, with the ones made by running a source last.
  const rows = (list = store.list()) => list.map(({ id, name, type, folder, temporary, values }) => ({ id, name, type, ...(folder && { folder }), ...(temporary && { temporary }),
    ...(values.mainClass && { mainClass: values.mainClass }) })).sort((a, b) => Number(a.temporary === true) - Number(b.temporary === true));

  // The file in front, also while the focus is in a tool window.
  const document = () => {
    const front = vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
    return front && vscode.workspace.textDocuments?.find(item => item.uri.toString() === front.toString()) ||
      vscode.window.activeTextEditor?.document;
  };

  function state() {
    const list = rows(store.listFor(getMode())), known = new Set(list.map(row => row.id)), kept = selection.get(), front = document();
    const tests = front && launch()?.tests?.(front), main = front && !tests && launch()?.main(front), own = main && list.find(row => row.mainClass === main.mainClass);
    return {
      configurations: list.map(({ mainClass, ...row }) => row),
      selected: known.has(kept.selected) ? kept.selected : null,
      recent: kept.recent.filter(id => known.has(id)), pinned: kept.pinned.filter(id => known.has(id)), expanded: kept.expanded,
      file: front?.uri.scheme === 'file'
        ? { name: path.basename(front.uri.fsPath), runnable: launch()?.runnable(front) === true } : null,
      context: tests ? { name: tests[0].name, tests } : main ? { ...(own && { id: own.id }), name: own?.name || main.name } : null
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
  async function run({ id = null, debug = false, context = false, coverage = false } = {}) {
    trusted();
    if (id === null) return context
      ? vscode.commands.executeCommand(coverage ? 'rocketbrain.java.coverContextConfiguration' : debug ? 'rocketbrain.java.debugContextConfiguration' : 'rocketbrain.java.runContextConfiguration')
      : launch()?.current(coverage ? 'coverage' : debug);
    find(id);
    await selection.used(id);
    // The steps before the launch and the program itself may take long; the widget does not wait for them.
    void runner.run(id, { debug, ...coverage && { coverage: true } }).catch(error => vscode.window.showErrorMessage(error.message));
  }
  async function save(id) {
    trusted();
    const made = await store.read(id);
    if (!made?.temporary) throw Error('This temporary configuration no longer exists.');
    const stored = await store.save({ ...made, temporary: false });
    await selection.replace(id, stored);
    return { id: stored };
  }
  async function remove(id) {
    trusted();
    find(id);
    await store.remove(id);
    await selection.drop(id);
  }

  // Jump to Source: the class, the script or the build file that a configuration starts.
  async function source(id) {
    find(id);
    const { type, values } = store.get(id), root = store.root(), at = (...parts) => parts.at(-1) && path.resolve(root ?? '', ...parts.filter(Boolean));
    const file = { jar: () => '', shell: () => values.scriptKind === 'file' && at(values.script), npm: () => at(values.packageJson), 'database-script': () => values.scriptMode === 'files' && at(values.files[0]), http: () => at(values.file),
      maven: () => at(values.workingDirectory, 'pom.xml'), gradle: () => [at(values.workingDirectory, 'build.gradle'), at(values.workingDirectory, 'build.gradle.kts')].find(item => fs.existsSync(item)) }[type]?.();
    if (type === 'http' && values.runType === 'one' && file && fs.existsSync(file)) return vscode.commands.executeCommand('rocketbrain.http.show', { file, request: values.request, index: values.index });
    if (file && fs.existsSync(file)) { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: true }); return true; }
    const name = values.mainClass || ['class', 'method'].includes(values.testKind) && values.className;
    return name ? await vscode.commands.executeCommand('rocketbrain.java.debugWindow.openType', name) === true : false;
  }
  // A folder of the configurations window for several of them. One that was made by a run is kept from now on.
  async function group({ ids = [], folder = '' } = {}) {
    trusted();
    for (const id of ids) find(id);
    for (const id of ids) {
      const row = await store.read(id), stored = await store.save({ ...row, folder, temporary: false });
      if (row.temporary) await selection.replace(id, stored);
    }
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
  command(COMMANDS.source, source);
  command(COMMANDS.group, group);

  for (const listener of [selection.onDidChange(() => later()), store.onDidChange(() => later()), workbench.onDidChange?.(() => later()),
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
