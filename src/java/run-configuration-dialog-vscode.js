'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const Model = require('./run-configuration-model');
const { describe, macroContext } = require('./run-macros');

const COMMANDS = Object.freeze({ open: 'rocketbrain.java.runConfigDialog.open', action: 'rocketbrain.java.runConfigDialog.action' });
const FILE_LIMIT = 1024 * 1024;

// What the Run/Debug Configurations dialog works with. The dialog keeps its drafts itself; here they are checked and stored, and
// here is what can be chosen in its fields.
function registerRunConfigurationDialog(vscode, { store, runner = () => null, workbench, sdks = () => [], selection = null, testing = () => null, changed = () => {}, failed = () => {}, databaseScripts = () => null, coverage = () => null, requests = () => null, getMode = () => 'intellij' }) {
  let session, asked;
  // The rows of the mode, and the one that was asked for by name. The others are only told by kind and name, for a compound that starts one of them.
  async function shown() {
    const own = new Set(store.listFor(getMode()).map(row => row.id)), all = await store.all(), isShown = row => own.has(row.id) || row.id === asked;
    return { configurations: all.filter(isShown), others: all.filter(row => !isShown(row)).map(({ id, type, name }) => ({ id, type, name })) };
  }
  const folder = uri => { try { return fileURLToPath(uri); } catch { return ''; } };
  const projects = () => store.projects().map(({ uri, name, tool, jdk, root, buildOnly }) => ({ uri, name, tool, jdk: jdk || null, root: root || folder(uri), buildOnly: buildOnly === true }));
  // A JDK that has gone, or the table itself, must not keep the dialog from opening.
  const jdks = () => { try { return sdks().map(({ path: home, version, name }) => ({ path: home, version: version || '', name: name || path.basename(home) })); } catch { return []; } };
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before changing its run configurations.'); };

  const ACTIONS = {
    // The message of every draft that cannot run, by its key.
    check({ rows = [] }) {
      const mine = new Set(store.listFor(getMode()).map(row => row.id)), all = [...rows.map(({ key, type, name }) => ({ id: key, type, name })), ...store.list().filter(row => !mine.has(row.id))], known = store.projects(), found = {};
      for (const { key, type, name, values } of rows) {
        const message = Model.problem(type, name, Model.shape(type, values), { projects: known, configurations: all, exists: fs.existsSync });
        if (message) found[key] = message;
      }
      return found;
    },
    async mainClasses({ projectUri }) {
      const wanted = store.projects().filter(item => !item.buildOnly && (!projectUri || item.uri === projectUri)), rows = [];
      for (const project of wanted) {
        for (const found of await workbench.mainClasses({ projectUri: project.uri })) rows.push({ name: found.mainClass, projectName: found.projectName, module: project.name, projectUri: project.uri });
      }
      return rows.sort((a, b) => a.name.localeCompare(b.name));
    },
    async testClasses({ type, projectUri }) {
      const engine = testing();
      if (!engine?.snapshot) return { classes: [], methods: {}, packages: [] };
      if (engine.snapshot().state !== 'ready') await engine.discover();
      const { projects: all = [], tests = [] } = engine.snapshot(), root = projectUri && folder(projectUri), methods = {};
      const ids = new Set(all.filter(item => item.framework === type && (!root || path.relative(root, item.workspace) === '')).map(item => item.id));
      for (const { projectId, className, methodName } of tests) {
        if (!ids.has(projectId) || !className) continue;
        methods[className] ??= [];
        if (methodName && !methods[className].includes(methodName)) methods[className].push(methodName);
      }
      const classes = Object.keys(methods).sort((a, b) => a.localeCompare(b));
      return { classes, methods, packages: [...new Set(classes.map(name => name.split('.').slice(0, -1).join('.')).filter(Boolean))] };
    },
    coverageNames: () => coverage()?.names() ?? { classes: [], packages: [] },
    scripts({ packageJson }) {
      if (typeof packageJson !== 'string' || path.basename(packageJson) !== 'package.json' || !(fs.statSync(packageJson, { throwIfNoEntry: false })?.size < FILE_LIMIT)) return [];
      try { return Object.keys(JSON.parse(fs.readFileSync(packageJson, 'utf8')).scripts ?? {}); } catch { return []; }
    },
    // The data sources a Database Script may run on, each with its schema.
    dataSources: () => databaseScripts()?.dataSources() ?? [],
    // The requests of a .http file and the environments it can be run with.
    async requests({ file }) { return typeof file === 'string' && file && await requests()?.describe(file) || { requests: [], environments: [] }; },
    async packages() { return (await vscode.workspace.findFiles('**/package.json', '**/node_modules/**', 100)).map(uri => uri.fsPath).sort(); },
    macros: ({ projectUri, jdk }) => describe(macroContext(vscode, { root: store.root(), project: store.projects().find(item => item.uri === projectUri), jdk })),
    environment: () => Object.entries(process.env).filter(([name]) => name && !name.startsWith('=')).map(([name, value]) => ({ name, value })).sort((a, b) => a.name.localeCompare(b.name)),
    async apply({ rows, removed, order, templates, selected }) {
      trusted();
      const ids = await store.apply({ rows, removed, order, templates });
      for (const id of removed ?? []) await selection?.drop(id);
      for (const { key, id } of rows ?? []) if (id && ids[key] !== id) await selection?.replace(id, ids[key]);
      // The configuration in front is the chosen one afterwards.
      const front = ids[selected] ?? selected;
      if (front && store.get(front)) await selection?.select(front);
      changed();
      if (ids[asked]) asked = ids[asked];
      return { ids, ...await shown() };
    },
    // File > New Projects Setup > Run Configuration Templates…: kept for all projects, not for this one.
    async newProjectTemplates({ templates }) { await store.applyNewProjects(templates); return true; },
    async run({ id, debug, coverage }) {
      trusted();
      await selection?.used(id);
      // The dialog closes; the steps before the launch may take long.
      void Promise.resolve(runner()?.run(id, { debug: debug === true, ...coverage === true && { coverage: true }, asked: true })).catch(failed);
      return true;
    },
    close() { session = undefined; return true; }
  };

  const subscriptions = [
    vscode.commands.registerCommand(COMMANDS.open, async (options = {}) => {
      await store.sync();
      session = crypto.randomUUID();
      asked = typeof options?.selectedId === 'string' ? options.selectedId : undefined;
      const { configurations, others } = await shown(), wanted = options?.selectedId ?? selection?.get().selected;
      return { others, sessionId: session, restricted: !vscode.workspace.isTrusted, selectedId: configurations.some(row => row.id === wanted) ? wanted : null, configurations,
        templates: options?.newProjects ? store.newProjectTemplates() : store.templates(), projects: projects(), jdks: jdks(), root: store.root() ?? '', covers: Boolean(coverage()),
        modes: Object.fromEntries(configurations.map(row => [row.id, runner()?.lastMode?.(row.id)]).filter(([, mode]) => mode)) };
    }),
    vscode.commands.registerCommand(COMMANDS.action, async ({ sessionId, action, ...request } = {}) => {
      if (!session || sessionId !== session || !Object.hasOwn(ACTIONS, action)) throw Error('Open Run/Debug Configurations again.');
      return ACTIONS[action](request);
    })
  ];
  return { dispose() { session = undefined; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMANDS, registerRunConfigurationDialog };
