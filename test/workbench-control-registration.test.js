'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const titlebar = fs.readFileSync(path.join(root, 'desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
// Commands that the other modules of the workbench register.
const modules = fs.readdirSync(path.join(root, 'desktop/workbench')).filter(name => name.endsWith('.ts')).map(name => fs.readFileSync(path.join(root, 'desktop/workbench', name), 'utf8')).join('\n');
const commandIds = new Set(manifest.contributes.commands.map(item => item.command));
// The desktop app adds the views that only its workbench draws.
const desktopManifest = applyDesktopExtensionProfile(manifest).contributes;
const viewIds = new Set(Object.values(desktopManifest.views).flatMap(items => items.map(item => item.id)));
const containerIds = new Set(Object.values(desktopManifest.viewsContainers).flatMap(items =>
  items.map(item => 'workbench.view.extension.' + item.id)));

function sourceFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(item => {
    const file = path.join(folder, item.name);
    return item.isDirectory() ? sourceFiles(file) : /\.js$/u.test(item.name) ? [file] : [];
  });
}

function controlCommands() {
  const ids = new Set();
  for (const pattern of [/command:\s*'([^']+)'/gu, /command:\s*\{\s*id:\s*'([^']+)'/gu]) {
    for (const match of titlebar.matchAll(pattern)) ids.add(match[1]);
  }
  // A deliberately disabled menu row is visible for layout parity, but it
  // cannot dispatch its placeholder command. Registration is required only
  // for actions that the user can invoke.
  const disabled = new Set([...titlebar.matchAll(
    /command:\s*\{\s*id:\s*'([^']+)'[^}]*precondition:\s*ContextKeyExpr\.false\(\)/gu
  )].map(match => match[1]));
  return new Set([...ids].filter(id => !disabled.has(id)));
}

function controlWindows() {
  const variables = new Map([...titlebar.matchAll(/(?:^const|,) (\w+) = '([^']+)'(?=[;,])/gmu)].map(match => [match[1], match[2]]));
  return [...titlebar.matchAll(/this\.toolWindow\('([^']+)',\s*'[^']+',\s*(?:'([^']+)'|(\w+)),\s*Parts\.\w+(?:,\s*'(container)')?/gu)]
    .map(match => ({ label: match[1], target: match[2] || variables.get(match[3]), container: match[4] === 'container' }));
}

test('Workbench Java and Database action targets resolve to a declared or registered command', () => {
  const sources = sourceFiles(path.join(root, 'src')).map(file => [file, fs.readFileSync(file, 'utf8')]);
  const native = new Set([...modules.matchAll(/CommandsRegistry\.registerCommand\('([^']+)'/gu)].map(match => match[1]));
  // Find in Files registers its commands from a table (rocketbrainFindConnect.ts).
  assert.ok(modules.includes('CommandsRegistry.registerCommand(`rocketbrain.desktop.${name}`, action'));
  for (const [, name] of modules.matchAll(/(\w+Dialog): asked\(/gu)) native.add(`rocketbrain.desktop.${name}`);
  // Code OSS registers "<view>.focus" for every view itself (registerFocusViewAction in viewsService.ts).
  for (const id of viewIds) native.add(`${id}.focus`);
  // The rows of the main menu register theirs with a helper (rocketbrainMenuCommands.ts).
  for (const [, id] of modules.matchAll(/\bon\('(rocketbrain\.[^']+)', '/gu)) native.add(id);
  // The keys and clicks of an editor register theirs with a helper of the same name (rocketbrainEditKeys.ts).
  assert.ok(modules.includes('const on = (id: string, run: (...args: any[]) => unknown) => host.keep(CommandsRegistry.registerCommand(id, '));
  for (const [, id] of modules.matchAll(/\bon\('(rocketbrain\.[^']+)', \(/gu)) native.add(id);
  // New Project and New Module register theirs through their host (rocketbrainProjectWizard.ts).
  for (const [, id] of modules.matchAll(/\bhost\.command\('(rocketbrain\.[^']+)'/gu)) native.add(id);
  // Code navigation registers its commands from a table.
  const navigation = fs.readFileSync(path.join(root, 'src/java/navigation-vscode.js'), 'utf8');
  for (const [, name, id] of navigation.matchAll(/^ {2}(\w+): '(rocketbrain\.java\.\w+)',$/gmu)) if (navigation.includes(`register(COMMANDS.${name},`)) native.add(id);
  // Local History registers its commands from a table (src/local-history-vscode.js).
  const localHistory = fs.readFileSync(path.join(root, 'src/local-history-vscode.js'), 'utf8');
  assert.ok(localHistory.includes('commands.registerCommand(`rocketbrain.localHistory.${id}`, work)'));
  const table = localHistory.slice(localHistory.indexOf('for (const [id, work] of Object.entries({'), localHistory.indexOf('commands.registerCommand(`rocketbrain.localHistory.'));
  for (const [, id] of table.matchAll(/(?:\{|,)\s*(\w+)(?=:|,|\s*\})/gu)) native.add(`rocketbrain.localHistory.${id}`);
  // The rows below a data source register theirs from the actions of src/db/tree-objects-vscode.js.
  const nothing = new Proxy(() => {}, { get: (_, name) => name === Symbol.toPrimitive ? () => '' : nothing, apply: () => nothing, construct: () => nothing });
  for (const name of Object.keys(require('../src/db/tree-objects-vscode').createTreeObjects(nothing, { database: nothing, dbConnections: nothing, objectSources: nothing, renames: nothing, memory: nothing, generator: nothing }))) native.add(`rocketbrain.db.tree.${name}`);
  const commands = [...controlCommands()].filter(id => id.startsWith('rocketbrain.'));
  const unresolved = commands.filter(id => !commandIds.has(id) && !native.has(id) &&
    !(id.startsWith('rocketbrain.desktop.navigationBar.') &&
      titlebar.includes('CommandsRegistry.registerCommand(`rocketbrain.desktop.navigationBar.${placement}`')) &&
    !sources.some(([, source]) => source.includes(`command('${id}'`) || source.includes(`registerCommand('${id}'`)));
  assert.deepEqual(unresolved.sort(), [], 'a visible action must not point to an unregistered Rocketbrain command');
  const bookmarks = fs.readFileSync(path.join(root, 'src/bookmarks-vscode.js'), 'utf8');
  const javaWorkbench = fs.readFileSync(path.join(root, 'src/java/workbench.js'), 'utf8');
  const analysis = fs.readFileSync(path.join(root, 'src/java/source-analysis-vscode.js'), 'utf8');
  const hasRegistrationSignal = id => {
    if (native.has(id)) return true;
    if (id.startsWith('rocketbrain.desktop.navigationBar.'))
      return titlebar.includes('CommandsRegistry.registerCommand(`rocketbrain.desktop.navigationBar.${placement}`');
    if (id.startsWith('rocketbrain.bookmarks.'))
      return bookmarks.includes("register('" + id.slice('rocketbrain.bookmarks.'.length) + "'");
    if (id.startsWith('rocketbrain.java.workbench.')) {
      const name = id.slice('rocketbrain.java.workbench.'.length);
      return javaWorkbench.includes("registerCommand('rocketbrain.java.workbench.'+name") &&
        (javaWorkbench.includes(name + ':') || new RegExp('handlers\\.' + name + '\\s*=', 'u').test(javaWorkbench));
    }
    if (id === 'rocketbrain.java.encapsulateFields')
      return analysis.includes('encapsulateFields:encapsulateFieldsCommand') &&
        analysis.includes('registerCommand(COMMANDS[kind]');
    return sources.some(([, source]) => source.includes(id) && /registerCommand|\bcommand\(/u.test(source));
  };
  assert.deepEqual(commands.filter(id => !hasRegistrationSignal(id)).sort(), [],
    'a visible action needs a native or extension registration signal, beyond a manifest declaration');
  assert.ok(commands.length >= 100, 'the test must inspect the actual menu and toolbar catalog');
  assert.ok(titlebar.includes("{ label: 'Push…', command: 'rocketbrain.desktop.git', args: ['push']"), 'VCS Push opens Push Commits');
  assert.ok(!titlebar.includes('rocketbrain.editor.pushChanges'), 'remove the dead Push command target');
});

test('Workbench tool-window buttons resolve to view/container registrations', () => {
  const core = new Set(['outline', 'terminal', 'workbench.panel.markers.view', 'workbench.panel.output',
    'workbench.view.scm', 'workbench.view.debug', 'workbench.view.explorer']);
  const windows = controlWindows();
  const unresolved = windows.filter(item => !item.target || !(item.container
    ? containerIds.has(item.target) || core.has(item.target)
    : viewIds.has(item.target) || core.has(item.target)));
  assert.deepEqual(unresolved, [], 'a tool-window button must point to a contributed view or container');
  assert.ok(windows.some(item => item.label === 'Services' && item.target === 'rocketbrain.java.servicesTool'));
  assert.ok(windows.some(item => item.label === 'Services' && item.target === 'rocketbrain.dbServices'));
  assert.ok(windows.length >= 25, 'the test must inspect all Java and Database tool-window buttons');
});

test('Workbench view providers have manifest entries', () => {
  const providers = [];
  for (const file of sourceFiles(path.join(root, 'src'))) {
    const source = fs.readFileSync(file, 'utf8');
    if (!/registerWebviewViewProvider|createTreeView|registerTreeDataProvider/u.test(source)) continue;
    // Constants may share one declaration (const REQUEST = '…', VIEW = '…';).
    const variables = new Map([...source.matchAll(/(?:const |, *)([A-Za-z_]\w*) *= *'([^']+)'(?=[;,])/gu)]
      .map(match => [match[1], match[2]]));
    for (const match of source.matchAll(/(?:registerWebviewViewProvider|createTreeView|registerTreeDataProvider)\(\s*(?:'([^']+)'|(\w+))/gu)) {
      const id = match[1] || variables.get(match[2]);
      if (id?.startsWith('rocketbrain.')) providers.push({ id, file: path.relative(root, file) });
    }
  }
  // The Debug, Run and Services windows and the test results are drawn by the workbench, so they have no provider here.
  // Agent Sessions, the 24th, went away on 2026-12-07.
  assert.ok(providers.length >= 23, `the test must enumerate actual view providers, not ${providers.length}`);
  assert.deepEqual(providers.filter(item => !viewIds.has(item.id)), []);
});
