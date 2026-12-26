'use strict';

// The run rows of a Java file with a main class in the Project view (docs/desktop-04040-project-main-rows.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { PROJECT_MAINS, sourceMain, projectMainRows, registerProjectMains } = require('../src/java/project-mains-vscode');
const { RUN_ROW, DEBUG_ROW, COVERAGE_ROW, MODIFY_ROW, registerJavaContextLaunch } = require('../src/java/context-launch-vscode');
const { createTemporaryRunConfigurations } = require('../src/java/temporary-run-configurations');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const manifest = require('../package.json');

const root = path.resolve('project-main-rows-fixture');
const file = (...parts) => path.join(root, 'src', ...parts);
const uriOf = target => ({ scheme: 'file', fsPath: target, authority: '', query: '', fragment: '', toString: () => pathToFileURL(target).href });
const mainSource = 'package shop;\n\npublic class Till {\n  public static void main(String[] args) {\n    System.out.println(1);\n  }\n}\n';

test('a source with a main class gets a row named after its first configuration, else <class>.main(); a test class gets none', () => {
  assert.deepEqual(sourceMain(file('shop', 'Till.java'), mainSource), { file: file('shop', 'Till.java'), name: 'Till', mainClass: 'shop.Till' });
  assert.equal(sourceMain(file('shop', 'Plain.java'), 'package shop;\nclass Plain { void main() {} }\n'), null);
  assert.equal(sourceMain(file('shop', 'TillTest.java'), 'package shop;\nimport org.junit.jupiter.api.Test;\nclass TillTest {\n  public static void main(String[] args) {}\n  @Test void adds() {}\n}\n'), null);
  const mains = [sourceMain(file('shop', 'Till.java'), mainSource), sourceMain(file('Loose.java'), 'class Loose { public static void main(String[] a) {} }')];
  const toUri = target => pathToFileURL(target).href;
  assert.deepEqual(projectMainRows(mains, [], toUri), [[toUri(file('shop', 'Till.java')), 'Till.main()'], [toUri(file('Loose.java')), 'Loose.main()']]);
  // Of several, the first by name, as the original named Kilo of Kilo, Lima and Mike; one made by running the class comes after the saved ones.
  assert.deepEqual(projectMainRows(mains, [{ name: 'Till run', mainClass: 'shop.Till', temporary: true }, { name: 'Mike', mainClass: 'shop.Till' },
    { name: 'Kilo', mainClass: 'shop.Till' }, { name: 'Other', mainClass: 'shop.Other' }], toUri)[0], [toUri(file('shop', 'Till.java')), 'Kilo']);
  assert.deepEqual(projectMainRows(mains, [{ name: 'Till run', mainClass: 'shop.Till', temporary: true }], toUri)[0][1], 'Till run');
});

test('the table comes from the sources as the project opens, and follows the files and the configurations', async () => {
  const sources = new Map([[file('shop', 'Till.java'), mainSource], [file('shop', 'Note.java'), 'package shop;\nclass Note {}\n']]);
  const sent = [], watchers = {}, configurationListeners = new Set();
  let configurations = [];
  const vscode = {
    Uri: { file: target => uriOf(target), parse: text => uriOf(decodeURIComponent(new URL(text).pathname).replace(/^\/([A-Za-z]:)/u, '$1').split('/').join(path.sep)) },
    workspace: {
      isTrusted: true,
      getWorkspaceFolder: () => ({ uri: uriOf(root) }),
      findFiles: async () => [...sources.keys()].map(uriOf),
      fs: { readFile: async uri => { if (!sources.has(uri.fsPath)) throw Error('gone'); return Buffer.from(sources.get(uri.fsPath)); } },
      createFileSystemWatcher: () => ({ onDidCreate: fn => (watchers.create = fn, { dispose() {} }), onDidChange: fn => (watchers.change = fn, { dispose() {} }),
        onDidDelete: fn => (watchers.remove = fn, { dispose() {} }), dispose() {} }),
    },
    commands: { executeCommand: async (id, value) => { sent.push([id, value]); return true; } },
  };
  const mains = registerProjectMains(vscode, { configurations: () => configurations, onDidChangeConfigurations: listener => {
    configurationListeners.add(listener); return { dispose: () => configurationListeners.delete(listener) }; } });
  await mains.ready;
  const till = pathToFileURL(file('shop', 'Till.java')).href, note = pathToFileURL(file('shop', 'Note.java')).href;
  assert.deepEqual(sent.at(-1), [PROJECT_MAINS, { rows: [[till, 'Till.main()']] }]);
  configurations = [{ name: 'Kilo', mainClass: 'shop.Till' }];
  for (const listener of configurationListeners) listener();
  assert.deepEqual(sent.at(-1)[1].rows, [[till, 'Kilo']]);
  sources.set(file('shop', 'Note.java'), 'package shop;\nclass Note { public static void main(String... args) {} }\n');
  watchers.change(uriOf(file('shop', 'Note.java')));
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.deepEqual(new Map(sent.at(-1)[1].rows), new Map([[till, 'Kilo'], [note, 'Note.main()']]));
  sources.delete(file('shop', 'Till.java'));
  watchers.remove(uriOf(file('shop', 'Till.java')));
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.deepEqual(sent.at(-1)[1].rows, [[note, 'Note.main()']]);
  const count = sent.length;
  for (const listener of configurationListeners) listener();
  assert.equal(sent.length, count, 'an unchanged table is not sent again');
  mains.dispose();
  assert.equal(configurationListeners.size, 0);
});

function launcher({ saved = [], temporaryConfigurations = null, focus = null, mains = [{ mainClass: 'shop.Till', projectName: 'shop' }] } = {}) {
  const commands = new Map(), launches = [], savedRuns = [], errors = [], dialogs = [], saves = [], asked = [];
  const folder = { uri: uriOf(root) };
  const vscode = {
    SymbolKind: {}, ProgressLocation: { Notification: 1 },
    Uri: { parse: text => uriOf(decodeURIComponent(new URL(text).pathname).replace(/^\/([A-Za-z]:)/u, '$1').split('/').join(path.sep)) },
    CodeLens: class {}, Range: class {}, CancellationTokenSource: class { token = { isCancellationRequested: false }; cancel() {} dispose() {} },
    languages: { registerCodeLensProvider: () => ({ dispose() {} }) },
    workspace: { isTrusted: true, getWorkspaceFolder: uri => uri.fsPath.startsWith(root) ? folder : undefined, saveAll: async () => { saves.push(true); return true; },
      openTextDocument: async uri => ({ getText: () => uri.fsPath.endsWith('Till.java') ? mainSource : 'class Other {}' }) },
    window: { activeTextEditor: undefined, withProgress: async (_options, work) => work(null, { isCancellationRequested: false }), showErrorMessage: message => errors.push(message) },
    commands: { registerCommand: (id, fn) => { commands.set(id, fn); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, value) => { if (id === 'rocketbrain.desktop.projectFocus') return focus; if (id === 'rocketbrain.desktop.runConfigurationsDialog') dialogs.push(value); } },
    debug: { startDebugging: async (...args) => { launches.push(args); return true; } },
  };
  const java = {
    start: async () => {},
    requestWorkspaceCommand: async (id, args) => { asked.push([id, args]); return mains; },
    workbench: { onDidChange: () => ({ dispose() {} }), listRunConfigurations: () => saved, start: async options => savedRuns.push(options),
      getSnapshot: () => ({ projects: [{ uri: folder.uri.toString() }] }) },
  };
  const coverage = { begin: () => ({ settings: {}, argument: '-javaagent:cover' }), usual: name => name };
  const handler = registerJavaContextLaunch(vscode, { java, testing: { snapshot: () => ({ tests: [] }) }, temporaryConfigurations, coverage: () => coverage });
  return { commands, launches, savedRuns, errors, dialogs, saves, asked, folder, handler };
}

test('the rows run the main class of the row, without opening it, with the configuration the row names', async t => {
  const till = file('shop', 'Till.java'), row = { resourceUri: uriOf(till) };
  const saved = [{ id: 'mike', name: 'Mike', mainClass: 'shop.Till', projectName: 'shop', projectUri: pathToFileURL(root).href },
    { id: 'kilo', name: 'Kilo', mainClass: 'shop.Till', projectName: 'shop', projectUri: pathToFileURL(root).href }];
  const f = launcher({ saved });
  t.after(() => f.handler.dispose());
  await f.commands.get(RUN_ROW)(row);
  assert.deepEqual(f.asked, [['vscode.java.resolveMainMethod', [pathToFileURL(till).href]]]);
  assert.deepEqual(f.savedRuns, [{ configurationId: 'kilo', debug: false }]);
  await f.commands.get(DEBUG_ROW)(row);
  assert.deepEqual(f.savedRuns.at(-1), { configurationId: 'kilo', debug: true });
  await f.commands.get(MODIFY_ROW)(row);
  assert.deepEqual(f.dialogs, [{ selectedId: 'kilo', modify: true }]);
  assert.equal(f.saves.length, 2, 'Modify saves nothing');
  assert.deepEqual(f.errors, []);
});

test('without a configuration the row makes the one that running the class makes, and Ctrl+Shift+F10 takes the focused row', async t => {
  const temporaryConfigurations = createTemporaryRunConfigurations();
  const till = file('shop', 'Till.java');
  const f = launcher({ temporaryConfigurations, focus: pathToFileURL(till).href,
    mains: [{ mainClass: 'shop.Inner', projectName: 'shop' }, { mainClass: 'shop.Till', projectName: 'shop' }] });
  t.after(() => f.handler.dispose());
  await f.commands.get(RUN_ROW)();
  assert.equal(f.launches.length, 1);
  assert.equal(f.launches[0][1].mainClass, 'shop.Till', 'the class that carries the file name, before another main in the file');
  assert.equal(f.launches[0][1].noDebug, true);
  assert.deepEqual(temporaryConfigurations.list().map(row => [row.name, row.mainClass]), [['Till', 'shop.Till']]);
  await f.commands.get(COVERAGE_ROW)({ resourceUri: uriOf(till) });
  assert.equal(f.launches.length, 2);
  assert.deepEqual(f.launches[1][1].vmArgs, ['-javaagent:cover']);
  await f.commands.get(RUN_ROW)({ resourceUri: uriOf(file('shop', 'notes.txt')) });
  assert.deepEqual(f.errors, ['Rocketbrain Java: Select a Java file with a main method in the Project view.']);
  const g = launcher({ mains: [] });
  t.after(() => g.handler.dispose());
  await g.commands.get(RUN_ROW)({ resourceUri: uriOf(till) });
  assert.deepEqual(g.errors, ['Rocketbrain Java: The Java engine found no main method in this file.']);
  assert.equal(g.launches.length + g.savedRuns.length, 0);
});

test('the Project view file menu shows the rows only on a file with a main class, and the commands and the key are declared', () => {
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8');
  const start = source.indexOf('export const intellijContextMenuSpec'), line = source.slice(start, source.indexOf('\n', start));
  const place = JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, '')).find(item => item.place === 'project-file');
  const titles = place.items.filter(row => row !== '-').map(row => row.t);
  const at = titles.indexOf("Run 'Main'");
  assert.deepEqual(titles.slice(at - 2, at + 3), ["Run 'Tests'", "Debug 'Tests'", "Run 'Main'", "Debug 'Main'", 'More Run/Debug']);
  const rows = place.items.filter(row => row !== '-');
  const main = 'rocketbrain.project.main && !rocketbrain.project.tests';
  assert.deepEqual(rows[at], { t: "Run 'Main'", k: 'Ctrl+Shift+F10', c: RUN_ROW, w: main });
  assert.deepEqual(rows[at + 1], { t: "Debug 'Main'", c: DEBUG_ROW, w: main });
  const more = rows[at + 2];
  assert.equal(more.w, 'rocketbrain.project.tests || rocketbrain.project.main');
  assert.deepEqual(more.s.filter(row => row.w === main).map(row => [row.t, row.c]), [["Run 'Main' with Coverage", COVERAGE_ROW], ['Modify Run Configuration…', MODIFY_ROW]]);
  for (const id of [RUN_ROW, DEBUG_ROW, COVERAGE_ROW, MODIFY_ROW]) {
    assert.ok(manifest.contributes.commands.some(command => command.command === id), id);
    assert.ok(manifest.activationEvents.includes(`onCommand:${id}`), id);
  }
  const key = newBindings.find(([keys, id]) => keys === 'ctrl+shift+f10' && id === RUN_ROW);
  assert.match(key[2], /focusedView == rocketbrain\.project && rocketbrain\.project\.main && !rocketbrain\.project\.tests/u);
  const titlebar = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
  assert.match(titlebar, /registerCommand\('rocketbrain\.desktop\.projectMains'/u);
  assert.match(titlebar, /createKey\('rocketbrain\.project\.main', false\)/u);
});

test('the workbench names the rows after the table, on the row the menu is opened on', async () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { [RUN_ROW]: () => undefined, [DEBUG_ROW]: () => undefined,
    [COVERAGE_ROW]: () => undefined, [MODIFY_ROW]: () => undefined, 'rocketbrain.java.runProjectTests': () => undefined } });
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem))).map(title);
  const at = name => ({ scheme: 'file', toString: () => `file:///d%3A/work/shop/src/shop/${name}` });
  const focus = name => { for (const listener of workbench.projectTree.focusListeners) listener({ focus: { resourceUri: at(name) }, selection: [] }); };
  await workbench.commands.executeCommand('rocketbrain.desktop.projectMains', { rows: [['file:///d%3A/work/shop/src/shop/Till.java', 'Kilo'], ['file:///d%3A/work/shop/src/shop/Loose.java', 'Loose.main()']] });
  focus('Till.java');
  assert.equal(workbench.contextValue('rocketbrain.project.main'), true);
  const shown = rows('view-item-context', 'rocketbrain.project.file.java.source');
  assert.ok(shown.includes("Run 'Kilo'") && shown.includes("Debug 'Kilo'") && shown.includes('More Run/Debug'), shown.join(' | '));
  const more = registry.getMenuItems('view-item-context').find(item => title(item) === 'More Run/Debug' && (!item.when || item.when.evaluate(context('rocketbrain.project.file.java.source'))));
  assert.deepEqual(registry.getMenuItems(more.submenu).filter(item => !item.when || item.when.evaluate(context('rocketbrain.project.file.java.source'))).map(title),
    ["Run 'Kilo' with Coverage", 'Modify Run Configuration…']);
  focus('Loose.java');
  assert.ok(rows('view-item-context', 'rocketbrain.project.file.java.source').includes("Run 'Loose.main()'"));
  focus('Note.java');
  assert.equal(workbench.contextValue('rocketbrain.project.main'), false);
  assert.ok(!rows('view-item-context', 'rocketbrain.project.file.java.source').some(name => /^(?:Run|Debug) '/u.test(name) || name === 'More Run/Debug'));
});
