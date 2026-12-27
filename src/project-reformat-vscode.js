'use strict';

// Reformat Code (Ctrl+Alt+L) and Optimize Imports (Ctrl+Alt+O) on rows of the Project tree, as IntelliJ IDEA 2026.3 runs them there
// (_local/qa-0351/observed.md, "Reformat Code and Optimize Imports from the Project tree"; docs/desktop-03550-project-reformat.md).
// A directory asks first in "Reformat Code" or "Optimize Imports", chosen files ask in "Reformat Files", and Optimize Imports of files
// runs at once. Each file is formatted, and its imports are put in order, by the language support of its kind, as in the editor.
// The Files window of the Database mode runs Reformat Code on its file and directory rows the same way, as DataGrip 2026.3 does
// (docs/desktop-03560-files-reformat.md).

const path = require('node:path');
const { hearEngines, missingEngine } = require('./java/engine-client');

const MAX_FILES = 2000, MAX_BYTES = 2 * 1024 * 1024;
// Folders left out of a directory: the ones the Project tree marks as excluded, version control, and IDE settings.
const SKIPPED = new Set(['.git', '.idea', '.vscode', '.gradle', 'node_modules', 'target', 'dist']);
// The languages with an engine, and the files it is asked about. The editor formats the others by itself, or nobody does.
const ENGINES = [['Java', 'java', /$/u], ['Kotlin', 'kotlin', /\.kt$/iu], ['Scala', 'scala', /\.scala$/iu]];
const engineOf = ({ languageId, uri }) => ENGINES.find(([, language, files]) => language === languageId && files.test(uri.fsPath))?.[0];
/** Why nobody lays out a document or puts its imports in order: its language has an engine for that, and there is none to ask. The editor asks too (desktop-editor-shortcuts.js). */
async function missingFormatter(vscode, document) {
  const engine = engineOf(document); if (!engine) return undefined;
  return engine === 'Java' ? missingEngine(vscode, true, true) : `No ${engine} engine is running for this project.`;
}
/** Java is the language with imports in Rocketbrain. The other two have some as well, and nobody puts those in order. */
const missingImports = document => document.languageId !== 'java' && engineOf(document) && /^\s*import\s/mu.test(document.getText()) ? 'Imports are optimized in Java files only.' : undefined;
/** Files that hold code whatever their size; other large ones are pictures, archives and the like. */
const CODE = /\.(?:java|kt|scala|sql|dsql|ddl|fnc|pck|pk[bs]|pls|prc|tp[bs]|trg|vw)$/iu;
const ROWS = new Set(['rocketbrain.project.file', 'rocketbrain.project.directory']);
// A file row of the Files window says ".typed" when its file type is overridden (docs/desktop-04030-files-override-file-type.md).
const FILES_ROWS = new Set(['rocketbrain.dbFiles.file', 'rocketbrain.dbFiles.file.typed', 'rocketbrain.dbFiles.directory']);
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);

// A path as the originals write it in "Reformat Code": forward slashes and a capital drive letter (Code OSS gives a small one).
const shownPath = file => file.replace(/\\/gu, '/').replace(/^([a-z]):/u, (_, drive) => `${drive.toUpperCase()}:`);

/** A file mask of Reformat Code: names with * and ?, several split by commas or semicolons, as "*.java, *.xml". */
function maskPattern(text) {
  const parts = String(text ?? '').split(/[,;]/u).map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 32 || parts.some(part => part.length > 200 || /[\\/]/u.test(part))) throw Error('Enter file masks such as *.java.');
  const one = part => part.replace(/[.+^${}()|[\]\\]/gu, '\\$&').replace(/\*/gu, '.*').replace(/\?/gu, '.');
  return new RegExp(`^(?:${parts.map(one).join('|')})$`, 'iu');
}

function createProjectReformat(vscode, { project, projectView, isDisposed }) {
  // The rows a command is for: the chosen rows when the row of the menu is one of them, else that row.
  function rows(item) {
    const current = item?.resourceUri ? item : projectView.activeItem;
    const chosen = Array.isArray(projectView.selection) && projectView.selection.includes(current) ? projectView.selection : [current];
    if (isDisposed() || !projectView.visible || !chosen.length || chosen.some(row => row?.viewMode !== project.viewMode ||
        !localUri(row.resourceUri) || !project.containingFolder(row.resourceUri) || !ROWS.has(row.contextValue))) {
      throw Error('Select local files or directories in Project.');
    }
    return chosen.slice(0, MAX_FILES).map(row => ({ uri: row.resourceUri, directory: row.contextValue === 'rocketbrain.project.directory' }));
  }
  // IntelliJ IDEA offers *.java as the mask of a directory; its "Reformat Code" was 585 wide there.
  return createReformat(vscode, { rows, isDisposed, mask: '*.java', width: 585 });
}

/** Reformat Code on the rows of the Files window: files and directories of the project (src/db/datagrip-files-vscode.js). */
function createFilesReformat(vscode, { filesSelection, isDisposed }) {
  function rows(item) {
    const all = [filesSelection()].flat(), chosen = !item?.resourceUri || all.includes(item) ? all : [item];
    if (isDisposed() || !chosen.length || chosen.some(row => !FILES_ROWS.has(row?.contextValue) || !localUri(row.resourceUri) || !vscode.workspace.getWorkspaceFolder?.(row.resourceUri))) {
      throw Error('Select a local file or directory of the project in Files.');
    }
    return chosen.map(row => ({ uri: row.resourceUri, directory: row.contextValue === 'rocketbrain.dbFiles.directory' }));
  }
  // DataGrip offers *.sql as the mask of a directory; its "Reformat Code" was 574 wide there.
  return createReformat(vscode, { rows, isDisposed, mask: '*.sql', width: 574 });
}

/** What lays out a document and what puts its imports in order, for the commands below and for the checks before a commit (src/vcs/commit-checks-vscode.js). */
function createFileSteps(vscode, { isDisposed }) {
  // Nothing to change and nobody who could say are the same empty answer of the editor. Only the second is a failure: the engine of the
  // language could not do it, or there was none to ask.
  async function answered(document, answer, { failure, isAsked }) {
    if (answer) return answer;
    const reason = failure ?? (isAsked ? undefined : await missingFormatter(vscode, document));
    if (reason) throw Error(reason);
    return undefined;
  }
  async function apply(edit) {
    if (!await vscode.workspace.applyEdit(edit)) throw Error('The code could not be changed.');
    return true;
  }
  async function organize(document) {
    if (document.languageId !== 'java') { const reason = missingImports(document); if (reason) throw Error(reason); return false; }
    const kind = vscode.CodeActionKind?.SourceOrganizeImports?.value ?? 'source.organizeImports';
    // The Java support gives the edit of "Organize imports" only when the action is resolved (installed 0.355.0).
    const heard = await hearEngines(document.uri, ['textDocument/codeAction', 'codeAction/resolve'], () => vscode.commands.executeCommand('vscode.executeCodeActionProvider', document.uri,
      new vscode.Range(0, 0, document.lineCount, 0), kind, 1));
    const action = await answered(document, (heard.answer ?? []).find(item => item && !item.disabled && (item.edit || item.command)), heard);
    if (action?.edit) return action.edit.size === 0 ? false : apply(action.edit);
    if (action?.command?.command) { await vscode.commands.executeCommand(action.command.command, ...action.command.arguments ?? []); return true; }
    return false;
  }
  async function format(document) {
    // The width of a step is asked for as the size of a tab, as the editor itself does it.
    const editor = vscode.workspace.getConfiguration('editor', document), indent = editor.get('indentSize');
    const heard = await hearEngines(document.uri, ['textDocument/formatting', 'textDocument/rangeFormatting'], () => vscode.commands.executeCommand('vscode.executeFormatDocumentProvider', document.uri,
      { tabSize: typeof indent === 'number' ? indent : editor.get('tabSize', 4), insertSpaces: editor.get('insertSpaces', true) }));
    const edits = await answered(document, heard.answer?.length ? heard.answer : undefined, heard);
    if (!edits) return false;
    const change = new vscode.WorkspaceEdit();
    change.set(document.uri, edits);
    return apply(change);
  }
  // A file the command changes is saved, as IntelliJ IDEA keeps files saved; one with unsaved changes before stays unsaved.
  // A file that one of the steps could not do counts as failed, whatever the other step changed in it.
  async function each(files, title, steps) {
    let changed = 0, failed = 0, reason;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title }, async () => {
      for (const uri of files) {
        if (isDisposed()) return;
        try {
          if ((await vscode.workspace.fs.stat(uri)).size > MAX_BYTES) { if (CODE.test(uri.fsPath)) { failed++; reason ??= 'Files over 2 MB are left as they are.'; } continue; }
          const document = await vscode.workspace.openTextDocument(uri), dirty = document.isDirty;
          let isChanged = false, failure;
          for (const step of steps) try { if (await step(document)) isChanged = true; } catch (error) { failure ??= error; }
          if (failure) { failed++; reason ??= failure.message; } else if (isChanged) changed++;
          if (isChanged && !dirty) await document.save();
        } catch { /* A file that cannot be read as text is left as it is. */ }
      }
    });
    return { changed, failed, reason };
  }
  return { answered, apply, organize, format, each };
}

function createReformat(vscode, { rows, isDisposed, mask: defaultMask, width }) {
  const { organize, format, each } = createFileSteps(vscode, { isDisposed });
  const ask = request => vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog', request);
  const trusted = () => { if (vscode.workspace.isTrusted !== true) throw Error('Trust the project before changing its files.'); };
  // Include subdirectories is on for a directory with directories inside, and off and unavailable for one without, as in both originals.
  async function nested(directory) {
    const entries = await vscode.workspace.fs.readDirectory(directory);
    return entries.some(([, type]) => type & vscode.FileType.Directory && !(type & vscode.FileType.SymbolicLink));
  }
  async function filesOf(chosen, { subdirectories = true, mask } = {}) {
    const out = [], seen = new Set();
    const add = uri => {
      const key = uri.fsPath.toLowerCase();
      if (seen.has(key)) return;
      if (out.length >= MAX_FILES) throw Error(`More than ${MAX_FILES} files are chosen. Choose fewer.`);
      seen.add(key); out.push(uri);
    };
    const visit = async (directory, depth) => {
      const entries = await vscode.workspace.fs.readDirectory(directory);
      for (const [name, type] of entries.sort((a, b) => a[0].localeCompare(b[0]))) {
        const uri = vscode.Uri.joinPath(directory, name);
        if (type & vscode.FileType.SymbolicLink) continue;
        if (type & vscode.FileType.Directory) { if (subdirectories && depth < 32 && !SKIPPED.has(name)) await visit(uri, depth + 1); }
        else if (type & vscode.FileType.File && (!mask || mask.test(name))) add(uri);
      }
    };
    for (const row of chosen) if (row.directory) await visit(row.uri, 0); else add(row.uri);
    return out;
  }
  // What became of the files: how many changed and how many could not be done, or why nothing was done.
  const say = ({ changed, failed, reason }, done, nothing) => {
    const text = changed ? `${done} ${changed} ${changed === 1 ? 'file' : 'files'}${failed ? `, ${failed} could not be done` : ''}` : failed ? reason : nothing;
    if (text) vscode.window.setStatusBarMessage?.(text, 5000);
  };
  const run = async (files, optimizeImports) => {
    say(await each(files, 'Reformatting code…', optimizeImports ? [organize, format] : [format]), 'Reformatted', 'All files are well formatted');
  };

  async function reformatCode(item) {
    const chosen = rows(item);
    trusted();
    if (chosen.length === 1 && chosen[0].directory) {
      const inner = await nested(chosen[0].uri);
      const answer = await ask({ kind: 'reformat', title: 'Reformat Code', width, ok: 'Run',
        label: `Directory '${shownPath(chosen[0].uri.fsPath)}'`, mask: { value: defaultMask },
        checks: [{ id: 'subdirectories', label: 'Include subdirectories', ...inner ? { checked: true } : { off: true } }, { id: 'imports', label: 'Optimize imports' },
          { id: 'rearrange', label: 'Rearrange entries', off: true }, { id: 'vcs', label: 'Only changes uncommitted to VCS', off: true },
          { id: 'cleanup', label: 'Cleanup code', off: true }] });
      if (answer?.action !== 'ok') return;
      const checks = new Set(answer.checks ?? []);
      const files = await filesOf(chosen, { subdirectories: checks.has('subdirectories'), mask: answer.mask === undefined ? undefined : maskPattern(answer.mask) });
      return run(files, checks.has('imports'));
    }
    // Optimize imports is there for files with imports: IntelliJ IDEA offered it for a Java file, DataGrip not for an SQL file.
    const imports = chosen.some(row => row.directory || /\.java$/iu.test(row.uri.fsPath));
    const answer = await ask({ kind: 'form', title: 'Reformat Files', width: 264, ok: 'OK', help: false, label: 'Reformat selected files?',
      checks: [{ id: 'imports', label: 'Optimize imports', ...imports ? {} : { off: true } }, { id: 'rearrange', label: 'Rearrange entries', off: true },
        { id: 'vcs', label: 'Only changes uncommitted to VCS', off: true }, { id: 'cleanup', label: 'Cleanup code', off: true }] });
    if (answer?.action !== 'ok') return;
    return run(await filesOf(chosen), (answer.checks ?? []).includes('imports'));
  }

  async function optimizeImports(item) {
    const chosen = rows(item);
    trusted();
    if (chosen.some(row => row.directory)) {
      const answer = await ask({ kind: 'form', title: 'Optimize Imports', width: 356, ok: 'Run',
        label: chosen.length === 1 ? `Directory '${path.basename(chosen[0].uri.fsPath)}'` : `${chosen.length} selected items`,
        checks: [{ id: 'vcs', label: 'Only process files with changes uncommitted to VCS', off: true, wide: true }] });
      if (answer?.action !== 'ok') return;
    }
    const result = await each(await filesOf(chosen), 'Optimizing imports…', [organize]);
    // Chosen files say nothing unless something went wrong, as in the original.
    if (result.failed || chosen.some(row => row.directory)) say(result, 'Optimized imports in', 'Imports are already optimized');
  }

  return { reformatCode, optimizeImports, filesOf, rows };
}

module.exports = { MAX_FILES, maskPattern, missingFormatter, missingImports, shownPath, createFileSteps, createProjectReformat, createFilesReformat };
