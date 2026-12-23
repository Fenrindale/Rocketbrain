'use strict';

// The keys that IntelliJ IDEA answers on a row of its Project view, without opening the file first
// (docs/desktop-04910-project-row-keys.md). The keys themselves are in desktop/keyboard-defaults.cjs. A row a key has nothing for stays as it is.

const { pointAt } = require('./usage-target');
const { subjectOf } = require('./row-subject');

const ROW = 'rocketbrain.project.row.', CHOOSE = 'rocketbrain.desktop.refactoring.choose', PROJECT = 'rocketbrain.project.';

/** Refactor This: [label, key, what runs, group]. What runs is a command that gets the row, or 'at:' with a refactoring of the class. */
function refactorRows(kind) {
  const rename = ['Rename…', 'Shift+F6', PROJECT + 'rename', 0], move = label => [label, 'F6', PROJECT + 'moveSelected', 3], copy = label => [label, 'F5', PROJECT + 'copySelected', 3], remove = ['Safe Delete…', 'Alt+Delete', PROJECT + 'safeDeleteSelected', 3];
  const inline = ['Inline…', 'Ctrl+Alt+N', 'at:inline', 2], own = (label, name, group) => [label, '', `${PROJECT}refactor.${name}`, group];
  if (kind === 'class') return [rename, ['Change Signature…', 'Ctrl+F6', 'at:signature', 0], own('Extract Delegate…', 'extractDelegate', 1), own('Extract Interface…', 'extractInterface', 1), own('Extract Superclass…', 'extractSuperclass', 1), inline,
    move('Move Class…'), copy('Copy Class…'), remove, own('Pull Members Up…', 'pullUpMembers', 4), own('Push Members Down…', 'pushDownMembers', 4), own('Use Interface Where Possible…', 'useInterface', 5), own('Replace Inheritance with Delegation…', 'replaceInheritanceWithDelegation', 5), own('Encapsulate Fields…', 'encapsulateFields', 6)];
  if (kind === 'java') return [rename, inline, move('Move Classes…'), copy('Copy Class…'), remove];
  if (kind === 'file') return [rename, move('Move File…'), copy('Copy File…'), remove];
  return [rename, move(kind === 'package' ? 'Move Package or Directory…' : 'Move Directory…'), copy('Copy Classes…')];
}
/** Select In: [label, icon, what runs]. Rows without something to run are there, as in the original, but can't be chosen. */
function selectRows({ isDirectory, isChanged }) {
  return [['Project View', 'folder', 'project'], ['Bookmarks', 'bookmark'], ['File Structure', 'symbol-structure', isDirectory ? undefined : 'structure'], ['Coverage', 'shield'], ['Navigation Bar', undefined, 'navigation'], ['Commit', 'git-commit', isChanged ? 'commit' : undefined],
    ['Web Browser'], ['Show in Explorer', undefined, 'explorer'], ['Terminal', 'terminal', 'terminal'], ['Project Structure', undefined, 'module'], ['Maven']];
}

function registerRowKeys(vscode, { java, usages, hierarchy, refactorings, output }) {
  const execute = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args)), point = row => pointAt(row.text, row.offset);
  const inEditor = async uri => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false });
  const isChanged = async uri => {
    const git = vscode.extensions?.getExtension?.('vscode.git'), repository = git?.isActive ? git.exports?.getAPI?.(1)?.getRepository?.(uri) : undefined, state = repository?.state; if (!state) return false;
    return [state.workingTreeChanges, state.untrackedChanges, state.indexChanges, state.mergeChanges].flat().some(change => change?.uri?.toString() === uri.toString());
  };
  const places = {
    project: uri => execute('rocketbrain.project.revealUri', uri),
    structure: async uri => { await inEditor(uri); await execute('rocketbrain.desktop.focusStructureToolWindow'); },
    navigation: () => execute('rocketbrain.desktop.focusNavigationBar'), commit: () => execute('rocketbrain.vcs.commit.show'),
    explorer: uri => execute('revealFileInOS', uri),
    terminal: async (uri, isDirectory) => execute('workbench.action.terminal.newWithCwd', { cwd: isDirectory ? uri.fsPath : vscode.Uri.joinPath(uri, '..').fsPath }),
    module: uri => execute('rocketbrain.java.openModuleSettings', { resourceUri: uri }),
  };
  /** Without a row it is the file of the editor, at the caret. */
  async function selectIn(given, isRow = true) {
    const uri = isRow ? (await subjectOf(vscode, java, given))?.uri : vscode.window.activeTextEditor?.document.uri; if (uri?.scheme !== 'file') return;
    const isDirectory = ((await vscode.workspace.fs.stat(uri)).type & vscode.FileType.Directory) !== 0, rows = selectRows({ isDirectory, isChanged: !isDirectory && await isChanged(uri) });
    const chosen = await execute(CHOOSE, { title: 'Select In', row: isRow, rows: rows.map(([label, icon, run], index) => ({ label, icon: icon ?? 'blank', off: !run, ...index === 10 ? { sign: 'A', mnemonic: 'a' } : {} })) });
    const run = rows[chosen]?.[2]; if (run) await places[run](uri, isDirectory);
  }
  async function refactorThis(row) {
    const rows = refactorRows(row.kind), chosen = rows[await execute(CHOOSE, { title: 'Refactor This', row: true, rows: rows.map(([label, key, , group], index) => ({ label, key, ...index && rows[index - 1][3] !== group ? { line: true, ...group === 1 && { title: 'Extract/Introduce' } } : {} })) })];
    if (!chosen) return; const [, , run] = chosen;
    if (!run.startsWith('at:')) { await execute(run, { resourceUri: row.uri, contextValue: ['package', 'folder'].includes(row.kind) ? 'rocketbrain.project.directory' : 'rocketbrain.project.file' }); return; }
    await refactorings.runAt(run.slice(3), row.uri);
  }
  const forClass = action => row => row.kind === 'class' ? action(row) : undefined, forFile = action => row => ['class', 'java', 'file'].includes(row.kind) ? action(row) : undefined, forFolder = action => row => ['package', 'folder'].includes(row.kind) ? action(row) : undefined;
  const actions = {
    refactorThis,
    changeSignature: forClass(row => refactorings.runAt('signature', row.uri)),
    related: forClass(row => refactorings.related(row)),
    typeHierarchy: forClass(row => hierarchy.start('type', row.uri, point(row))), callHierarchy: forClass(row => hierarchy.start('call', row.uri, point(row))),
    showUsages: row => row.kind === 'file' ? undefined : usages.showRowPopup(row), usageSettings: row => row.kind === 'file' ? undefined : usages.showRowSettings(row),
    definition: forFile(row => java.quickDefinition?.showRow(row.uri, row.kind === 'class' ? row.offset : undefined)),
    documentation: row => java.codeInformation?.showRow(row),
    showSource: forFile(async row => { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(row.uri), { preview: false, preserveFocus: true }); }),
    // A file that is open here already stays open here too.
    newWindow: forFile(async row => {
      const isOpen = vscode.window.tabGroups.all.some(group => group.tabs.some(tab => tab.input?.uri?.toString() === row.uri.toString()));
      await inEditor(row.uri); await execute(`workbench.action.${isOpen ? 'copy' : 'move'}EditorToNewWindow`);
    }),
    addToGit: forFolder(row => execute('rocketbrain.desktop.git', 'addFolder', row.uri)),
    fileAnalysis: forFile(row => execute('rocketbrain.desktop.tree.fileAnalysis', row.uri.toString())),
    bookmark: row => execute('rocketbrain.bookmarks.toggleResource', row.uri), assignBookmark: row => execute('rocketbrain.bookmarks.assignResource', row.uri),
  };
  const guard = (name, run) => async (...args) => {
    try { return await run(...args); } catch (error) { output?.appendLine?.(`${name}: ${error.message}`); void vscode.window.showErrorMessage('Rocketbrain: ' + error.message); return undefined; }
  };
  const commands = Object.entries(actions).map(([name, run]) => vscode.commands.registerCommand(ROW + name, guard(name, async given => { const row = await subjectOf(vscode, java, given); return row && run(row); })));
  commands.push(vscode.commands.registerCommand(ROW + 'selectIn', guard('selectIn', given => selectIn(given))), vscode.commands.registerCommand('rocketbrain.editor.selectIn', guard('selectIn', () => selectIn(undefined, false))),
    vscode.commands.registerCommand(ROW + 'bookmarkWith', guard('bookmarkWith', async digit => { const row = /^[0-9]$/u.test(String(digit)) && await subjectOf(vscode, java); if (row) await execute('rocketbrain.bookmarks.setResource', row.uri, String(digit)); })));
  return { dispose() { for (const command of commands) command.dispose(); } };
}

module.exports = { ROW, refactorRows, registerRowKeys, selectRows };
