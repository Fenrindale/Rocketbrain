'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs/promises');
const { rmSync } = require('node:fs');
const path = require('node:path');
const { asCheckedOut, isOwnFolder, makeFolder, readDiffTool, readDiffTools, sweepFolders, toolLine, versionName } = require('./external-diff');
const { consoleDecoder, consoleEncoding } = require('./java/console-encoding');
const { commandText, programEnvironment } = require('./java/debug-process');
const { isWindowed } = require('./java/program-window');

// Runs the programs of External Diff Tools. The workbench decides which comparison and which merge goes to one (rocketbrainExternalDiff.ts)
// and asks here with one command.

const REQUEST = 'rocketbrain.externalDiff.request', OUTPUT = 64 * 1024, SAMPLE = 64 * 1024;
// The file that a revision of the Git extension belongs to.
const fileOfRevision = uri => { if (uri.scheme !== 'git') return undefined; try { const { path: file } = JSON.parse(uri.query); return typeof file === 'string' && path.isAbsolute(file) ? file : undefined; } catch { return undefined; } };

function registerExternalDiff(vscode, { spawn = childProcess.spawn, sweep = sweepFolders } = {}) {
  // merges: what runs, for the questions of the workbench about it; those of the tests have a text to show as well.
  const folders = new Set(), running = new Set(), merges = new Map();
  let count = 0, disposed = false;
  void sweep().catch(() => {});
  // Only what the user has set counts.
  const tools = () => readDiffTools(vscode.workspace.getConfiguration('rocketbrain').inspect('externalDiff.tools')?.globalValue);
  const toolOf = (kind, name) => {
    const tool = tools().find(item => item.kind === kind && item.name === name);
    if (!tool) throw Error(`There is no external tool ${name}.`);
    return tool;
  };
  const folder = async () => { const made = await makeFolder(); folders.add(made); return made; };
  const drop = async made => { folders.delete(made); await fs.rm(made, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {}); };

  // A program with windows goes on when this window closes: it may hold text that is not saved. `code` is there as soon as it has ended.
  function start(tool, files, output) {
    const { args, cwd, options } = toolLine(tool, files), hasWindow = isWindowed(args[0]), encoding = consoleEncoding(vscode);
    const child = spawn(args[0], args.slice(1), { cwd, env: programEnvironment(undefined, process.env), windowsHide: !hasWindow, detached: hasWindow, stdio: output ? ['ignore', 'pipe', 'pipe'] : 'ignore', ...options?.whole && { windowsVerbatimArguments: true } });
    if (output) for (const [name, stream] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
      const read = consoleDecoder(encoding); stream.on('data', part => output(name, read.decode(part, { stream: true })));
    }
    running.add(child);
    const run = { line: commandText(options?.whole ? args.slice(-1) : args), code: undefined };
    run.ended = new Promise((resolve, reject) => { child.once('error', reject); child.once(output ? 'close' : 'exit', (code, signal) => resolve(run.code = code ?? (signal ? 1 : 0))); }).finally(() => running.delete(child));
    run.ended.catch(() => {});
    run.started = new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    if (hasWindow) child.unref?.();
    return run;
  }

  // A file of the disk is given as it is, so that it can be changed in the program. What is not saved is saved first. The rest is written to a file.
  async function fileOf(given, mark, place) {
    const uri = given instanceof vscode.Uri ? given : vscode.Uri.from(given);
    const open = vscode.workspace.textDocuments?.find(document => document.uri.toString() === uri.toString());
    if (uri.scheme === 'file' && await fs.stat(uri.fsPath).then(stat => stat.isFile(), () => false)) {
      if (open?.isDirty && !await open.save()) throw Error(`${path.basename(uri.fsPath)} could not be saved.`);
      return uri.fsPath;
    }
    const target = path.join(await place(), versionName(uri.path, mark));
    if (uri.scheme === 'file') { await fs.writeFile(target, ''); return target; }
    // A revision has bytes, a text of Rocketbrain has none.
    const kept = uri.scheme === 'untitled' ? undefined : await Promise.resolve().then(() => vscode.workspace.fs.readFile(uri)).catch(() => undefined), file = kept && fileOfRevision(uri);
    await fs.writeFile(target, kept ? file ? await asCheckedOut(file, Buffer.from(kept)) : kept : (open ?? await vscode.workspace.openTextDocument(uri)).getText());
    return target;
  }

  const handlers = {
    /** A comparison: false when it is left to the window of Rocketbrain. */
    async diff({ tool: name, left, right }) {
      // The programs of the user take the files of the project, which nobody has looked at before it is trusted.
      if (!vscode.workspace.isTrusted) return false;
      try {
        const tool = toolOf('diff', name); let made; const place = async () => made ??= await folder();
        const files = [await fileOf(left, 'before', place), await fileOf(right, 'after', place)];
        await start(tool, files).started;
      } catch (error) { if (!disposed) void vscode.window.showErrorMessage(`The files could not be compared in ${name}: ${error.message}`); }
      return true;
    },
    /** Starts the tool with the files of a conflict (mergeFiles of vcs/git-conflicts.js): left, right, common, and the file itself for the result. */
    async merge({ tool: name, files, folder: made }) {
      if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before running programs in it.');
      const tool = toolOf('merge', name), result = files?.[3];
      if (!Array.isArray(files) || files.length !== 4 || files.some(file => typeof file !== 'string' || !path.isAbsolute(file)) || !isOwnFolder(made)) throw Error('Choose a file with a conflict.');
      const open = vscode.workspace.textDocuments?.find(document => document.uri.scheme === 'file' && path.relative(document.uri.fsPath, result) === '');
      if (open?.isDirty) throw Error(`${path.basename(result)} has changes that are not saved. Save them or take them back first.`);
      folders.add(made);
      const before = await fs.readFile(result), run = start(tool, files), id = ++count;
      await run.started; merges.set(id, { result, before, made, run }); return { id, trust: tool.trustExitCode };
    },
    /** How the program ended, and whether the file for the result is still as it was. */
    async wait({ id }) {
      const merge = merges.get(id); if (!merge) throw Error('The merge has ended.');
      const code = await merge.run.ended, now = await fs.readFile(merge.result).catch(() => undefined); return { code, isLeft: !!now && now.equals(merge.before) };
    },
    /** revert: the file gets back what it held before the tool was started. */
    async end({ id, revert }) {
      const merge = merges.get(id); if (!merge) return false;
      merges.delete(id); if (revert) await fs.writeFile(merge.result, merge.before);
      void merge.run.ended.catch(() => {}).then(() => drop(merge.made)); return true;
    },
    /** The buttons of the window of a tool. shape: diff, three or merge. `id` names a merge, which `wait` and `end` go on with. */
    async test({ tool: given, shape }) {
      const tool = readDiffTool({ ...given, name: given?.name || 'The tool' }); if (!tool || !['diff', 'three', 'merge'].includes(shape)) throw Error('There is no such test.');
      if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before running programs in it.');
      const made = await folder(), put = async (mark, text) => { const file = path.join(made, versionName('sample.txt', mark)); await fs.writeFile(file, text); return file; };
      const left = await put('left', 'Left file content'), right = await put('right', 'Right file content'), base = shape === 'diff' ? undefined : await put('base', 'Base file content'), result = shape === 'merge' ? await put('result', 'Text of the result before the merge') : undefined;
      const lines = []; let size = 0;
      const say = (name, text) => { if (size < OUTPUT) { size += text.length; lines.push(...text.split(/\r?\n/u).filter(Boolean).map(line => `${name}: ${line}`)); } };
      try {
        const before = result && await fs.readFile(result), run = start(tool, [left, right, base, result], say); lines.push(`command: ${run.line}`); await run.started;
        const told = () => [...lines, ...run.code === undefined ? [] : [`The program ended with exit code ${run.code}.`]].join('\n');
        if (shape !== 'merge') { await run.ended; await drop(made); return { output: told() }; }
        const id = ++count; merges.set(id, { result, before, made, run, told }); return { id, trust: tool.trustExitCode, output: told() };
      } catch (error) { await drop(made); throw error; }
    },
    /** What the test of a merge has come to: the text of the result, and what the program has written so far. */
    async tested({ id }) { const test = merges.get(id); if (!test?.told) throw Error('The test has ended.'); return { text: (await fs.readFile(test.result, 'utf8')).slice(0, SAMPLE), output: test.told() }; }
  };
  const command = vscode.commands.registerCommand(REQUEST, async request => {
    const handler = Object.hasOwn(handlers, request?.op) ? handlers[request.op] : undefined; if (!handler) throw Error('Unknown request.');
    return handler(request);
  });
  return { dispose() {
    disposed = true; command.dispose();
    // The files of a program that still runs are swept later.
    if (!running.size) for (const made of folders) try { rmSync(made, { recursive: true, force: true }); } catch { /* Still open somewhere. */ }
  } };
}

module.exports = { REQUEST, registerExternalDiff };
