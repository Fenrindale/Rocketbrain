'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { consoleEncoding } = require('./console-encoding');
const { ProgramProcess } = require('./debug-process');
const { commandLine, readTools, splitLine, toolAction } = require('./external-tools');
const { Cancelled, describe, expand, macroContext } = require('./run-macros');
const { inside } = require('./run-configuration-model');

// Runs the external tools of the settings: from the menus, by a key and before a run configuration.

const COMMANDS = Object.freeze({ run: 'rocketbrain.externalTools.run', macros: 'rocketbrain.externalTools.macros' });
const RELOAD = 'rocketbrain.project.reloadFromDisk';

function registerExternalTools(vscode, { processes, root = () => undefined, projects = () => [], start = options => new ProgramProcess(options.launch, options) }) {
  const hidden = new Set();
  let disposed = false;
  // Only what the user has set counts.
  const tools = () => readTools(vscode.workspace.getConfiguration('rocketbrain').inspect('externalTools')?.globalValue);
  const uriOf = given => given instanceof vscode.Uri ? given : given?.resourceUri ?? (given?.uri instanceof vscode.Uri ? given.uri : undefined);

  // What the macros see: the file or folder of the menu, else the file in the editor in front.
  function contextOf(targets = []) {
    const uri = targets.map(uriOf).find(Boolean), given = uri?.scheme === 'file' ? uri.fsPath : undefined;
    const file = given ?? (vscode.window.activeTextEditor?.document.uri.scheme === 'file' ? vscode.window.activeTextEditor.document.uri.fsPath : undefined);
    const project = file && projects().filter(item => item.root && inside(item.root, file)).sort((a, b) => b.root.length - a.root.length)[0];
    return macroContext(vscode, { root: root(), project, file: given, isFolder: given !== undefined && fs.statSync(given, { throwIfNoEntry: false })?.isDirectory() === true, title: 'Input' });
  }
  async function lineOf(tool, context) {
    // The macros are put in first and the text is taken apart then, so a path with blanks needs quotes around its macro.
    const read = value => expand(value, context, { missing: '' }), bare = value => value.trim().replace(/^"(.*)"$/su, '$1');
    const program = bare(await read(tool.program)), args = splitLine(await read(tool.arguments)), folder = bare(await read(tool.workingDirectory));
    const cwd = folder ? path.resolve(context.root ?? '', folder) : context.root ?? os.homedir();
    if (!program) throw Error('It names no program.');
    if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw Error(`There is no folder ${cwd}.`);
    return { cwd, ...commandLine(program, args, { cwd }) };
  }
  // Without a console nothing is shown, and a program that asks for a text gets none.
  const runHidden = ({ args, cwd, options }, encoding) => new Promise((resolve, reject) => {
    const program = start({ launch: { args, cwd, encoding, whole: options?.whole === true }, output() {}, closed(code, error) { hidden.delete(program); if (error && code === null) reject(error); else resolve(code); } });
    hidden.add(program); program.endInput();
  });

  /** Starts a tool. `finished` tells its exit code. */
  async function launch(tool, context) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before running programs in it.');
    // The program reads what is on the screen.
    await vscode.workspace.saveAll?.(false);
    const line = await lineOf(tool, context), encoding = consoleEncoding(vscode);
    const after = code => { if (tool.synchronize && !disposed) void Promise.resolve(vscode.commands.executeCommand(RELOAD)).catch(() => {}); return code; };
    if (!tool.console) return { finished: runHidden(line, encoding).then(after) };
    // Rerun starts the same command line again.
    const again = async () => {
      const started = await processes.run({ name: tool.name, folder: vscode.workspace.workspaceFolders?.[0], encoding, ...line, again,
        window: { type: 'external', icon: 'tools', activate: true, stdout: tool.stdout, stderr: tool.stderr, filters: tool.filters } });
      return { finished: started.finished.then(after) };
    };
    return again();
  }
  const failed = (tool, error) => { if (!(error instanceof Cancelled) && !disposed) void vscode.window.showErrorMessage(`${tool.name} was not started: ${error.message}`); };

  const subscriptions = [
    vscode.commands.registerCommand(COMMANDS.run, async (id, ...targets) => {
      const tool = tools().find(item => item.id === id);
      if (!tool?.enabled) return false;
      try {
        const { finished } = await launch(tool, contextOf(targets));
        void finished.catch(error => failed(tool, error));
        return true;
      } catch (error) { failed(tool, error); return false; }
    }),
    vscode.commands.registerCommand(COMMANDS.macros, () => describe(contextOf()))
  ];
  return {
    tools,
    /** The tool of a Before launch task. True when it ended well. */
    async before(action, context) {
      const tool = tools().find(item => toolAction(item) === action), name = String(action ?? '').replace(/^Tool_/u, '');
      if (!tool) throw Error(`There is no external tool ${name}.`);
      if (!tool.enabled) throw Error(`The external tool ${tool.name} is turned off in the settings.`);
      const { finished } = await launch(tool, context);
      return await finished === 0;
    },
    dispose() { disposed = true; for (const item of subscriptions) item.dispose(); for (const program of hidden) program.kill(); hidden.clear(); }
  };
}

module.exports = { COMMANDS, registerExternalTools };
