'use strict';

// Run SQL Script… and the Database Script of Run/Debug Configurations: which data sources they run on, and their run in the Run tool window.

const fs = require('node:fs');
const path = require('node:path');
const { NAMES } = require('../inspections/sql-files');
const { runScripts, teller, textOf } = require('./script-run');

const LARGEST = 256 * 1024 * 1024;

/**
 * `places` are the data sources of Database Explorer: ofId(id) → { name, names, lend(work, { writes }) }, runnable() → [{ id, name, schema }].
 * `isReadOnly(id)`: whether the options of a source protect it from changes; no script runs on it then. `connect(id)` connects a saved MySQL or MariaDB source. `runTask` shows a work in the Run tool window like a program.
 */
function createScriptRuns(vscode, { places, connect = async () => {}, isReadOnly = () => false, runTask }) {
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before running SQL.'); };
  const decode = uri => bytes => typeof vscode.workspace.decode === 'function' ? vscode.workspace.decode(bytes, { uri }) : new TextDecoder().decode(bytes);
  const scriptOf = file => ({ name: file, async text() {
    const stat = await fs.promises.stat(file).catch(() => undefined);
    if (!stat?.isFile()) throw Error('There is no such file.');
    if (stat.size > LARGEST) throw Error('The file is larger than 256 MB.');
    return textOf(await fs.promises.readFile(file), decode(vscode.Uri.file(file)));
  } });
  const dataSources = () => places.runnable().map(({ id, name, schema }) => ({ id, name, namespace: schema }));

  /** One data source after the other; the first failure ends the run. Gives the exit code. */
  async function run({ targets = [], scriptMode = 'text', scriptText = '', files = [], write = () => {}, signal } = {}) {
    trusted();
    const known = places.runnable(), wanted = targets.map(target => {
      const found = known.find(({ id }) => id === target.id);
      if (!found) throw Error('A target data source of this configuration no longer exists. Choose it again.');
      return { ...found, schema: target.namespace || found.schema };
    });
    if (!wanted.length) throw Error('Choose a data source to run the SQL on.');
    const locked = wanted.find(({ id }) => isReadOnly(id));
    if (locked) throw Error(`${locked.name} is read-only. Clear Read-only on the Options tab of the data source to run a script on it.`);
    const scripts = scriptMode === 'files' ? files.map(scriptOf) : [{ name: 'the SQL of this configuration', text: () => scriptText }];
    if (!scripts.length) throw Error('Choose a SQL file to run.');
    await vscode.workspace.saveAll?.(false);
    for (const { id, name, schema } of wanted) {
      teller(write)(`Connecting to ${name}${schema ? ` (${schema})` : ''}`);
      await connect(id, signal);
      trusted();
      const source = places.ofId(id);
      const code = await source.lend(service => runScripts(service, scripts, { dialect: source.names.dialect, schema, write, signal, guard: trusted }), { writes: true });
      if (code) return code;
    }
    return 0;
  }
  /** Runs something on one data source, in a tab of the Run tool window. */
  async function show(name, request) {
    if (!runTask) throw Error('The Run tool window has not started.');
    return runTask({ name, folder: vscode.workspace.workspaceFolders?.[0], window: { activate: true, icon: 'database' }, task: ({ write, signal }) => run({ ...request, write, signal }) });
  }
  const runFiles = (target, files, name = path.basename(files[0]) + (files.length > 1 ? ` and ${files.length - 1} more` : '')) => show(name, { targets: [target], scriptMode: 'files', files });
  /** The data source a file or a text runs on. It is asked when there is a choice. */
  async function chooseTarget() {
    const known = places.runnable();
    if (!known.length) throw Error('Add a data source first.');
    const chosen = known.length === 1 ? known[0] : (await vscode.window.showQuickPick(known.map(source => ({ label: source.name, description: source.schema, source })), { title: 'Target Data Source / Schema', matchOnDescription: true }))?.source;
    return chosen && { id: chosen.id, namespace: chosen.schema };
  }
  async function pickFiles() {
    const uris = await vscode.window.showOpenDialog({ title: 'Run SQL Script', canSelectMany: true, canSelectFiles: true, canSelectFolders: false, filters: { 'SQL scripts': [...NAMES], 'All files': ['*'] }, openLabel: 'Run' });
    return uris?.filter(({ scheme }) => scheme === 'file').map(({ fsPath }) => fsPath) ?? [];
  }
  /** Run SQL Script… of a row in Database Explorer: the files are asked, the data source is the one of the row. */
  async function runOn(target) {
    trusted();
    const files = await pickFiles();
    return files.length ? runFiles(target, files) : undefined;
  }
  /** The same from a file or from the menu: the data source is asked when there is a choice. */
  async function runPicked(uri) {
    trusted();
    const files = uri?.scheme === 'file' ? [uri.fsPath] : await pickFiles();
    if (!files.length) return undefined;
    const target = await chooseTarget();
    return target && runFiles(target, files);
  }
  /** SQL of an editor that is no file. */
  async function runText(scriptText, name) {
    trusted();
    const target = await chooseTarget();
    return target && show(name, { targets: [target], scriptText });
  }
  return { dataSources, run, runFiles, runOn, runPicked, runText };
}

module.exports = { createScriptRuns };
