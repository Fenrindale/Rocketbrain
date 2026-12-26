'use strict';

// The checks around a commit (Show Commit Options in the Commit tool window and Settings > Version Control > Commit;
// docs/desktop-05010-git-and-execute.md): what puts the files in order before it, and what looks for problems in them. The inspections and
// Code Cleanup are those of Inspect Code (src/inspections/inspect-code.js), the layout, the imports and the order of the members those of
// the editor (src/project-reformat-vscode.js, src/java/rearrange.js).

const fs = require('node:fs/promises');
const path = require('node:path');
const { createFileSteps } = require('../project-reformat-vscode');
const { rearrangeEdits } = require('../java/rearrange');

const SECTION = 'rocketbrain.vcs.commit', WORK = 'rocketbrain.java.inspections.commit', MOST_FILE = 2 * 1024 * 1024;
// The boxes with what they are at first, and the choices behind the links.
const BOXES = Object.freeze({ reformat: false, rearrange: false, optimizeImports: false, cleanup: false, analyze: true, todo: true, afterCommit: true });
const CHOICES = Object.freeze({ cleanupProfile: '', analyzeProfile: '', todoFilter: '' });
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/** The lines each file has in the new state of a comparison without context: [first, last] for every change that leaves lines there. */
function changedLines(diff) {
  const files = new Map(); let own, left = 0;
  for (const line of String(diff).split('\n')) {
    // The lines of a change are counted: one of them may look like the head of a file.
    if (left > 0) { if (!line.startsWith('\\')) left--; continue; }
    if (line.startsWith('+++ ')) { const name = line.slice(4).replace(/[\t\r]+$/u, ''); own = name.startsWith('b/') ? [] : undefined; if (own) files.set(name.slice(2), own); continue; }
    const at = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u.exec(line); if (!at) { if (line.startsWith('diff --git ')) own = undefined; continue; }
    const many = Number(at[3] ?? 1); left = Number(at[1] ?? 1) + many; if (many) own?.push([Number(at[2]), Number(at[2]) + many - 1]);
  }
  return files;
}

/** What was found, in words: "1 error, 2 warnings and 1 TODO in 2 files". */
function foundInWords({ counts, files }) {
  const parts = [[counts.ERROR, 'error'], [counts.WARNING, 'warning'], [counts.TODO, 'TODO']].filter(([number]) => number).map(([number, one]) => count(number, one));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${list} in ${files.length === 1 ? path.basename(files[0]) : count(files.length, 'file')}`;
}

/** git: what runs Git for the changes, (root, args) => text; isJava: whether the files are those of an IntelliJ IDEA project. */
function createCommitChecks(vscode, { git, isJava, isDisposed }) {
  const steps = createFileSteps(vscode, { isDisposed }), section = () => vscode.workspace.getConfiguration(SECTION);
  const work = request => vscode.commands.executeCommand(WORK, request);
  /** The boxes and the choices as they are set. */
  function settings() {
    const own = section(), read = (name, usual) => { const value = own?.get?.(name); return typeof value === typeof usual ? value : usual; };
    return Object.fromEntries(Object.entries({ ...BOXES, ...CHOICES }).map(([name, usual]) => [name, read(name, usual)]));
  }
  async function set({ name, value }) {
    const usual = { ...BOXES, ...CHOICES }[name]; if (usual === undefined || typeof value !== typeof usual) throw Error('This is no option of a commit.');
    // A value of the project stands before the one of the user, so it is changed where it is kept.
    const own = section(), kept = own.inspect?.(name), { Global, Workspace } = vscode.ConfigurationTarget ?? { Global: 1, Workspace: 2 };
    await own.update(name, value, kept?.workspaceValue === undefined ? Global : Workspace); return settings();
  }
  /** What the links of the boxes choose from. */
  async function choices() {
    const { normalizedSettings } = require('../db/todo-vscode'), found = await Promise.resolve(work({ do: 'profiles' })).catch(() => undefined);
    return { profiles: (found?.list ?? []).map(({ key, name }) => ({ key, name, current: key === found.current })), filters: normalizedSettings(vscode).filters.map(item => item.name) };
  }

  const rearrange = async document => {
    if (document.languageId !== 'java') return false; const edits = rearrangeEdits(document.getText()); if (!edits.length) return false;
    const edit = new vscode.WorkspaceEdit(); edit.set(document.uri, edits.map(({ start, end, text }) => new vscode.TextEdit(new vscode.Range(document.positionAt(start), document.positionAt(end)), text))); return steps.apply(edit);
  };
  const organize = async document => document.languageId === 'java' ? steps.organize(document) : false;
  // A file that nobody lays out, such as a picture or a text, is no failure. One of a language with an engine is, while the engine is missing.
  /** Changes the files before the commit. Answers why something could not be done, if so. */
  async function prepare(files) {
    const own = settings(), java = isJava(), failed = [];
    if (own.cleanup) { try { if (await work({ do: 'clean', files, profile: own.cleanupProfile || undefined }) === undefined) return { isStopped: true }; } catch (error) { failed.push(error.message); } }
    const wanted = [...java && own.optimizeImports ? [organize] : [], ...java && own.rearrange ? [rearrange] : [], ...own.reformat ? [steps.format] : []];
    if (wanted.length) { const { failed: number, reason } = await steps.each(files.map(file => vscode.Uri.file(file)), 'Preparing the files of the commit…', wanted); if (number) failed.push(reason); }
    return failed.length ? { reason: [...new Set(failed)].join(' ') } : {};
  }
  /** Looks for problems in the files. base and commit: the states of Git that are compared; without a commit, the files on the disk. */
  async function check(root, { names, files, base, commit, title, isBehind }) {
    const own = settings(); if (!own.analyze && !own.todo || !files.length) return undefined;
    const lines = base ? changedLines(await git(root, ['diff', '-U0', '--no-color', '--no-ext-diff', '--find-renames', '--src-prefix=a/', '--dst-prefix=b/', base, ...commit ? [commit] : [], '--', ...names])) : new Map();
    // A new file is not among the changes of Git: all of its lines are new.
    const byFile = Object.fromEntries([...lines].map(([name, list]) => [path.join(root, name), list]));
    return work({ do: 'check', files, lines: byFile, analyze: own.analyze, profile: own.analyzeProfile || undefined, todo: own.todo ? { filter: own.todoFilter } : undefined, title, isBehind });
  }
  const onDisk = async files => (await Promise.all(files.map(async file => { const about = await fs.stat(file).catch(() => undefined); return about?.isFile() && about.size <= MOST_FILE ? file : undefined; }))).filter(Boolean);
  const isLater = ({ push }) => settings().afterCommit && !push;

  /** Before the commit: the files are put in order, and checked now if nobody waits for the checks afterwards. Answers what stops it. */
  async function before(root, { paths, push = false }) {
    const files = await onDisk(paths.map(name => path.join(root, name))); if (!files.length) return {};
    const { isStopped, reason } = await prepare(files); if (isStopped) return { isStopped: true }; if (reason) return { text: reason }; if (isLater({ push })) return {};
    const head = await git(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128] }).then(text => text.trim()), own = settings(); if (!own.analyze && !own.todo) return {};
    let found; try { found = await check(root, { names: paths, files, base: head || undefined, title: 'the files to commit' }); } catch (error) { return { text: error.message }; }
    return found?.isStopped ? { isStopped: true } : found?.id ? { id: found.id, text: foundInWords(found) } : {};
  }
  /** After the commit: the same for what is in it. Answers what was found. */
  async function after(root, { paths, id, push = false }) {
    if (!isLater({ push })) return {}; const files = await onDisk(paths.map(name => path.join(root, name)));
    const parent = await git(root, ['rev-parse', '-q', '--verify', `${id}^`], { allow: [1, 128] }).then(text => text.trim());
    const found = await check(root, { names: paths, files, base: parent || undefined, commit: id, title: `commit ${id.slice(0, 8)}`, isBehind: true });
    return found?.id ? { id: found.id, text: foundInWords(found) } : {};
  }
  return { settings, set, choices, before, after, show: id => work({ do: 'show', id }), drop: id => work({ do: 'drop', id }) };
}

module.exports = { BOXES, CHOICES, changedLines, foundInWords, createCommitChecks };
