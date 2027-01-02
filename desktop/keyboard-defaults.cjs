'use strict';

// Ctrl pressed twice and held, where Smart Keys has carets on it.
const cloneCaretContext = '(' + require('./editor-input.cjs').cloneCaretContext + ' && !(config.rocketbrain.editor.smartKeys.doubleCtrlCarets == false))';

const sourcePath = 'src/vs/workbench/services/keybinding/browser/keybindingService.ts';
const sourceSha256 = 'e428222441df0984e96866d883049d3ebdce4f2ca8ef939810511eac86781b6e';
const sourceAnchor = 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
const compiledAnchor = 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)';
const extensionId = 'rocketbrain-local.rocketbrain';

// Retain input behavior shared by editors, dialogs, suggestion lists, and terminals.
// Workspace or product actions are defined explicitly below.
const sharedNativeCommands = [
  'acceptSelectedSuggestion', 'acceptAlternativeSelectedSuggestion', 'rocketbrain.java.acceptSuggestionByTab',
  'selectNextSuggestion', 'selectPrevSuggestion', 'selectFirstSuggestion', 'selectLastSuggestion',
  'selectNextPageSuggestion', 'selectPrevPageSuggestion', 'hideSuggestWidget', 'toggleSuggestionDetails',
  'leaveSnippet', 'jumpToNextSnippetPlaceholder', 'jumpToPrevSnippetPlaceholder',
  // Settings > Editor > Emmet: Tab expands an abbreviation while emmet.triggerExpansionOnTab is on, as in the originals.
  'editor.emmet.action.expandAbbreviation',
  'acceptRenameInput', 'acceptRenameInputWithPreview', 'cancelRenameInput',
  'breakpointWidget.action.acceptInput', 'closeBreakpointWidget',
  'acceptSelectedCodeAction', 'previewSelectedCodeAction', 'hideCodeActionWidget', 'selectNextCodeAction', 'selectPrevCodeAction',
  'closeReferenceSearch', 'revealReference', 'goToNextReference', 'goToPreviousReference',
  'editor.action.clipboardCopyAction', 'editor.action.clipboardCutAction',
  'editor.action.clipboardPasteAction', 'editor.action.selectAll', 'editor.action.triggerSuggest',
  'editor.action.showContextMenu',
  'deleteLeft', 'deleteRight', 'deleteAllLeft', 'deleteAllRight', 'deleteInsideWord',
  'deleteWordLeft', 'deleteWordRight', 'deleteWordStartLeft', 'deleteWordEndRight',
  'tab', 'outdent', 'undo', 'cancelSelection', 'removeSecondaryCursors',
  'closeFindWidget', 'editor.action.nextMatchFindAction', 'editor.action.previousMatchFindAction',
  'editor.action.nextSelectionMatchFindAction', 'editor.action.previousSelectionMatchFindAction',
  'editor.action.fontZoomIn', 'editor.action.fontZoomOut', 'editor.action.fontZoomReset',
  'workbench.action.closeQuickOpen', 'workbench.action.closeModalEditor', 'workbench.action.acceptSelectedQuickOpenItem',
  'workbench.action.quickPickManyToggle', 'workbench.action.quickInputBack',
  'quickInput.first', 'quickInput.last', 'quickInput.next', 'quickInput.previous',
  'quickInput.pageNext', 'quickInput.pagePrevious', 'quickInput.accept', 'quickInput.hide',
  'quickInput.toggleCheckbox', 'quickInput.toggleHover',
  'notifications.hideList', 'notifications.hideToasts',
  'workbench.action.terminal.copySelection', 'workbench.action.terminal.paste',
  'workbench.action.terminal.clearSelection', 'workbench.action.terminal.selectAll',
  'workbench.action.terminal.focusFind', 'workbench.action.terminal.hideFind',
  'workbench.action.terminal.findNext', 'workbench.action.terminal.findPrevious',
  'workbench.action.terminal.toggleFindCaseSensitive', 'workbench.action.terminal.toggleFindWholeWord',
  'workbench.action.terminal.toggleFindRegex', 'workbench.action.terminal.scrollUp',
  'workbench.action.terminal.scrollDown', 'workbench.action.terminal.scrollUpPage',
  'workbench.action.terminal.scrollDownPage', 'workbench.action.terminal.scrollToTop',
  'workbench.action.terminal.scrollToBottom', 'workbench.action.terminal.sendSequence',
  // Escape closes Parameter Info and the message at the caret, and Ctrl+C copies what is selected in the terminal; without a selection the shell has the key.
  'closeParameterHints', 'leaveEditorMessage', 'workbench.action.terminal.copyAndClearSelection',
  'workbench.action.quit'
];

const sharedInputCommandPatterns = [
  '^cursor(?:Left|Right|Up|Down|Home|End|Top|Bottom|ColumnSelect|Word|Page|Line|Move)',
  '^list[.](?:focus|select|toggleSelection|expand|collapse|close|clear|find|scroll|triggerTypeNavigation|toggleFindMode)',
  '^menu[.](?:focus|select|cancel)',
  '^dialog[.](?:accept|close)'
];

// Code OSS keeps these chords for its own input widgets. Neither IntelliJ IDEA nor DataGrip binds them.
const nativeKeyExclusions = [
  ['quickInput.first', 'ctrl+alt+home'], ['quickInput.last', 'ctrl+alt+end'],
  ['quickInput.pageNext', 'ctrl+alt+pagedown'], ['quickInput.pagePrevious', 'ctrl+alt+pageup'],
  ['quickInput.hide', 'ctrl+alt+escape'], ['quickInput.hide', 'alt+escape'],
  ['quickInput.accept', 'ctrl+shift+alt+enter'], ['list.focusAnyLast', 'alt+end'],
  // A tree of a tool window has the search box of the originals, and none of these: Collapse All is Ctrl+NumPad -, and Alt+Home the Navigation Bar.
  ['list.find', 'ctrl+alt+f'], ['list.find', 'f3'], ['list.collapseAll', 'ctrl+left'], ['list.collapseAll', 'ctrl+shift+up'], ['list.toggleSelection', 'ctrl+shift+enter'],
  ['list.focusAnyUp', 'alt+up'], ['list.focusAnyDown', 'alt+down'], ['list.focusAnyFirst', 'alt+home'],
  // Shift+F10 is Run, and Stretch, Next Change and Move Element have the arrows (docs/desktop-04850-editor-keys.md).
  ['editor.action.showContextMenu', 'shift+f10'],
  ...['Up', 'Down', 'Left', 'Right'].map(way => ['cursorColumnSelect' + way, 'ctrl+shift+alt+' + way.toLowerCase()]),
  ['cursorColumnSelectPageUp', 'ctrl+shift+alt+pageup'], ['cursorColumnSelectPageDown', 'ctrl+shift+alt+pagedown'],
  ['workbench.action.terminal.sendSequence', 'alt+space'], ['workbench.action.terminal.sendSequence', 'ctrl+alt+g'],
  ['workbench.action.terminal.toggleFindCaseSensitive', 'alt+c'],
  ['workbench.action.terminal.toggleFindRegex', 'alt+r'],
  ['workbench.action.terminal.toggleFindWholeWord', 'alt+w'],
  ['workbench.action.terminal.scrollUp', 'ctrl+alt+pageup'], ['workbench.action.terminal.scrollDown', 'ctrl+alt+pagedown'],
  // Copy Path and Paste from History have the chords with Shift (docs/desktop-06020-tool-windows-apart.md).
  ...['copySelection', 'copyAndClearSelection'].map(command => ['workbench.action.terminal.' + command, 'ctrl+shift+c']), ['workbench.action.terminal.paste', 'ctrl+shift+v'],
  ...[['next', 'down'], ['previous', 'up']].flatMap(([way, arrow]) => ['ctrl+', 'alt+', 'ctrl+alt+'].map(held => ['quickInput.' + way, held + arrow])),
  ['acceptRenameInputWithPreview', 'ctrl+enter'], ['previewSelectedCodeAction', 'ctrl+enter']
];

const sharedExtensionCommands = [
  'rocketbrain.jpa.console.run', 'rocketbrain.duckdb.run',
  'rocketbrain.sqlite.run', 'rocketbrain.jdbc.run',
  'editor.action.quickFix'
];

const workspace = '!inQuickOpen && !terminalFocus && (!inputFocus || editorTextFocus)';
const outsideResults = 'webviewId != rocketbrain.results';
const editorFocus = `editorTextFocus && !listFocus && ${outsideResults}`;
const editorInput = editorFocus + ' && !inQuickOpen && !inQuickInput && !renameInputVisible';
const editor = editorInput + ' && !suggestWidgetVisible';
const wordNavigationEditor = editorInput + ' && isWindows && !accessibilityModeEnabled';
const editable = editor + ' && !editorReadonly';
const windowsProductEditor = editor + ' && isWindows && (rocketbrain.workspaceMode == intellij || rocketbrain.workspaceMode == datagrip)';
const windowsProductEditable = windowsProductEditor + ' && !editorReadonly';
const javaWorkspace = workspace + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && workspaceFolderCount > 0';
const javaContextInput = 'editorTextFocus && !listFocus && editorLangId == java && resourceScheme == file && !renameInputVisible';
const javaContextLaunch = javaWorkspace + ' && ' + javaContextInput.replace('editorLangId == java', '(editorLangId == java || editorLangId == rocketbrain-http)');
// Shift+F10 and Shift+F9 start the configuration chosen in the title bar wherever the focus is, as its buttons do.
const javaLaunch = javaWorkspace + ' && !renameInputVisible && !inQuickInput';
const javaModeFile = ' && rocketbrain.workspaceMode == intellij && resourceScheme == file';
const editorJava = editor + javaModeFile + ' && (editorLangId == java || editorLangId == kotlin)';
/** A file whose layout comes from an engine of its language, which may be off or still starting. */
const engineLanguage = javaModeFile + ' && (editorLangId == java || editorLangId == kotlin || editorLangId == scala)';
const editableJava = editorJava + ' && editorLangId == java && !editorReadonly && isWorkspaceTrusted';
const editablePom = editor + javaModeFile + ' && resourceFilename == pom.xml && !editorReadonly && isWorkspaceTrusted';
const javaRefactoring = editableJava + ' && !editorHasMultipleSelections && workspaceFolderCount > 0';
const javaHierarchy = editor + ' && rocketbrain.workspaceMode == intellij && editorLangId == java && resourceScheme == file && isWorkspaceTrusted && workspaceFolderCount > 0';
const stopped = workspace + ' && debugState == stopped';
const databaseMode = 'rocketbrain.workspaceMode == datagrip';
const databaseWorkspace = workspace + ' && !inQuickInput && ' + databaseMode + ' && isWorkspaceTrusted';
const oracleDebug = databaseWorkspace + ' && debugType == rocketbrain-oracle-probe';
const oracleBreakpointEditor = databaseWorkspace + ' && rocketbrain.oracleSourceReady && (!inDebugMode || (debugType == rocketbrain-oracle-probe && debugState == stopped)) && ' + editorInput;
const databaseTree = databaseWorkspace + ' && listFocus && !editorTextFocus && ' + outsideResults;
// A row below a data source: its keys go by its place, as its context menu does (src/db/tree-place.js).
const treeRow = places => databaseTree + ` && focusedView == rocketbrain.databases && rocketbrain.databaseTreePlace =~ /^(?:${places})\\b/`;
const treeParts = 'column|key|foreignKey|index|check|trigger', treeKept = ' && !(rocketbrain.databaseTreePlace =~ /\\.fixed/)', treeFree = ' && !(rocketbrain.databaseTreePlace =~ /\\.(?:fixed|guarded)/)';
// A MySQL or MariaDB data source that is chosen itself.
const mysqlSource = databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.profileSelected';
const explorerRow = databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.databaseTreeRow';
const sourceTree = databaseTree + ' && (focusedView == rocketbrain.databases || focusedView == rocketbrain.connections)';
const savedSource = sourceTree + ' && rocketbrain.connections.sourceSelected';
const sqlEditor = editor + ' && !codeActionMenuVisible && isWorkspaceTrusted && editorLangId == sql';
const databaseSqlEditor = sqlEditor + ' && ' + databaseMode;
// The files whose structure has a window of its own.
const javaStructure = 'rocketbrain.workspaceMode == intellij && resourceScheme == file && isWorkspaceTrusted && (editorLangId == java || editorLangId == kotlin)';
const sqlStructure = databaseMode + ' && isWorkspaceTrusted && editorLangId == sql';
const diffEditor = editor + ' && isInDiffEditor';
// Parameter Info with several overloads in the Java mode. Ctrl+Up and Ctrl+Down go through them there: the keymap of
// IntelliJ IDEA has Method Overload Switch Up and Down on these keys, and DataGrip registers neither.
const overloadHint = 'rocketbrain.workspaceMode == intellij && parameterHintsVisible && parameterHintsMultipleSignatures';
const versionControl = workspace + ' && !inQuickInput && isWorkspaceTrusted && gitOpenRepositoryCount > 0';
// Code OSS draws the Database Output webview over the bottom part, so panelFocus is false while it has focus.
const bottomToolFocus = '(panelFocus || rocketbrain.panelWebviewFocus)';
const workbenchTool = '(sideBarFocus || auxiliaryBarFocus || panelFocus || rocketbrain.panelWebviewFocus) && !inQuickInput && !isAuxiliaryWindowFocused';
const javaStatement = javaRefactoring + ' && !editorHasSelection';
const javaTypeCompletion = editorInput + javaModeFile + ' && editorLangId == java && !editorReadonly && isWorkspaceTrusted' +
  ' && !editorHasMultipleSelections && !editorHasSelection && workspaceFolderCount > 0';
const sqlStatement = databaseSqlEditor + ' && !editorReadonly && !editorHasMultipleSelections';
const sqlCompletion = editorInput + ' && !codeActionMenuVisible && isWorkspaceTrusted && editorLangId == sql && ' +
  databaseMode + ' && !editorReadonly && !editorHasMultipleSelections && !editorHasSelection';
const workspaceSearch = '!inQuickOpen && !inQuickInput && !terminalFocus && ' + outsideResults +
  ' && searchViewletVisible && (!inputFocus || editorTextFocus || searchInputBoxFocus)';
const toolTree = 'listFocus && !inputFocus && !editorTextFocus && !inQuickInput && !inQuickOpen && !terminalFocus';
const javaProjectTree = 'rocketbrain.workspaceMode == intellij && focusedView == rocketbrain.project' +
  ' && listFocus && !editorTextFocus && !inputFocus && !inQuickInput && !inQuickOpen && !terminalFocus';

const projectRow = javaProjectTree + ' && isWorkspaceTrusted && (rocketbrain.project.fileSelected || rocketbrain.project.directorySelected)';

// Use familiar Windows IDE chords only for actions the Desktop build already implements.
// Product editor overrides need weight above their pinned Code OSS competitors.
// in their product's editor while preserving native text-field shortcuts elsewhere.
const newBindings = [
  // The desktop resolver retains Code OSS list input commands but filters
  // extension-owned keybindings. Re-register Project's native row actions at
  // a higher weight so Enter opens a selected file instead of list.select.
  // The commands know the key: Advanced Settings say whether it moves the focus to the editor.
  ['enter', 'rocketbrain.project.openSelected', javaProjectTree + ' && rocketbrain.project.fileSelected', { key: 'enter' }],
  // Reformat Code and Optimize Imports of the chosen Project rows.
  ['ctrl+alt+l', 'rocketbrain.project.reformatCode', javaProjectTree + ' && isWorkspaceTrusted && (rocketbrain.project.fileSelected || rocketbrain.project.directorySelected)'],
  ['ctrl+alt+o', 'rocketbrain.project.optimizeImports', javaProjectTree + ' && isWorkspaceTrusted && (rocketbrain.project.fileSelected || rocketbrain.project.directorySelected)'],
  ['shift+enter', 'rocketbrain.project.openInRightSplit', javaProjectTree + ' && rocketbrain.project.fileSelected'],
  ['space', 'rocketbrain.project.preview', javaProjectTree + ' && rocketbrain.project.fileSelected'],
  ['enter', 'rocketbrain.project.openSpecial', javaProjectTree + ' && rocketbrain.project.specialFileSelected && isWorkspaceTrusted', { key: 'enter' }],
  ['shift+enter', 'rocketbrain.project.openSpecialRight', javaProjectTree + ' && rocketbrain.project.specialFileSelected && isWorkspaceTrusted'],
  ['space', 'rocketbrain.project.previewSpecial', javaProjectTree + ' && rocketbrain.project.specialFileSelected && isWorkspaceTrusted'],
  ['alt+down', 'rocketbrain.desktop.showProjectViewList', javaProjectTree],
  // The keys IntelliJ IDEA answers on a row of its Project view (docs/desktop-04910-project-row-keys.md). Where a row has nothing for one, the command does nothing.
  ...[['alt+f1', 'selectIn'], ['ctrl+q', 'documentation'], ['ctrl+shift+i', 'definition'], ['ctrl+alt+f7', 'showUsages'], ['ctrl+alt+shift+f7', 'usageSettings'], ['ctrl+alt+home', 'related'],
    ['ctrl+h', 'typeHierarchy'], ['ctrl+alt+h', 'callHierarchy'], ['ctrl+f6', 'changeSignature'], ['ctrl+alt+shift+t', 'refactorThis'], ['ctrl+enter', 'showSource'], ['shift+f4', 'newWindow'],
    ['f11', 'bookmark'], ['ctrl+f11', 'assignBookmark'], ['ctrl+alt+shift+h', 'fileAnalysis']]
    .map(([key, name]) => [key, 'rocketbrain.project.row.' + name, projectRow]),
  ...[...'0123456789'].map(digit => ['ctrl+shift+' + digit, 'rocketbrain.project.row.bookmarkWith', projectRow, digit]),
  ['ctrl+alt+a', 'rocketbrain.project.row.addToGit', projectRow + ' && rocketbrain.project.directorySelected && gitOpenRepositoryCount > 0'],
  ['ctrl+alt+enter', 'rocketbrain.desktop.tree.quickActions', javaProjectTree],
  // Expand All and Collapse All of every tree of a tool window. In the editor the same keys fold.
  ...['ctrl+numpad_subtract', 'ctrl+-'].map(key => [key, 'list.collapseAll', toolTree]),
  ...['ctrl+numpad_add', 'ctrl+='].map(key => [key, 'rocketbrain.desktop.tree.expandAll', toolTree]),
  ['ctrl+shift+f4', 'rocketbrain.desktop.hideActiveToolWindow', javaProjectTree],
  ['alt+insert', 'rocketbrain.project.newSpecial', javaProjectTree + ' && rocketbrain.project.specialFolderSelected && isWorkspaceTrusted'],
  ...['alt+insert', 'ctrl+alt+insert'].flatMap(key => [[key, 'rocketbrain.project.newItem', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && isWorkspaceTrusted && !inputFocus && !rocketbrain.dbFiles.consolePlaceSelected'],
    [key, 'rocketbrain.db.files.rowKey', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && isWorkspaceTrusted && !inputFocus && rocketbrain.dbFiles.consolePlaceSelected', 'new']]),
  ...['directorySelected', 'fileSelected'].map(selected => ['alt+insert', 'rocketbrain.project.newItem', `${javaProjectTree} && rocketbrain.project.${selected} && isWorkspaceTrusted`]),
  // The files and directories of the Project tree.
  ...['directorySelected', 'fileSelected'].flatMap(selected => [['shift+f6', 'rename'], ['delete', 'delete'], ['f6', 'moveSelected'], ['f5', 'copySelected'],
    ['ctrl+x', 'cutFiles'], ['ctrl+c', 'copyFiles'], ['ctrl+v', 'pasteFiles'], ['ctrl+alt+f12', 'openPathPopup']]
    .map(([key, command]) => [key, 'rocketbrain.project.' + command, `${javaProjectTree} && rocketbrain.project.${selected} && isWorkspaceTrusted`])),
  // The same files and directories in the Files window of the Database mode. F5 there is Copy File… of the Files window.
  // What changes no file works on the other rows too: a console, a folder of the project and those below Scratches and Consoles (docs/desktop-05790-files-menus.md).
  ...[['shift+f6', 'rename'], ['delete', 'delete'], ['f6', 'moveSelected'], ['ctrl+x', 'cutFiles'], ['ctrl+c', 'copyFiles', '(rocketbrain.dbFiles.fileSelected || rocketbrain.dbFiles.consoleSelected || rocketbrain.dbFiles.rootSelected)'],
    ['ctrl+v', 'pasteFiles', 'rocketbrain.dbFiles.takesFiles'], ['ctrl+alt+f12', 'openPathPopup', 'rocketbrain.dbFiles.placeSelected']]
    .map(([key, command, chosen = 'rocketbrain.dbFiles.fileSelected']) => [key, 'rocketbrain.project.' + command, databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && ' + chosen + ' && isWorkspaceTrusted']),
  ...[['f6', 'moveConsole', 'consoleSelected'], ['alt+delete', 'deleteConsole', 'consoleSelected'], ['delete', 'deleteConsoles', 'consoleFolderSelected']]
    .map(([key, command, chosen]) => [key, 'rocketbrain.db.files.' + command, databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.dbFiles.' + chosen + ' && isWorkspaceTrusted']),
  ...[['ctrl+shift+c', 'copyPath'], ['ctrl+alt+shift+c', 'copyReference']]
    .map(([key, command]) => [key, 'rocketbrain.db.files.' + command, databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.dbFiles.placeSelected']),
  ['space', 'rocketbrain.db.files.preview', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && (rocketbrain.dbFiles.fileSelected || rocketbrain.dbFiles.consoleSelected) && isWorkspaceTrusted'],
  ...[['alt+f1', 'selectIn'], ['ctrl+alt+shift+t', 'refactorThis']].map(([key, name]) => [key, 'rocketbrain.db.files.rowKey', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.dbFiles.placeSelected && isWorkspaceTrusted', name]),
  ['shift+f6', 'rocketbrain.project.renameSpecialConsole', javaProjectTree + ' && rocketbrain.project.specialConsoleSelected && isWorkspaceTrusted'],
  ['delete', 'rocketbrain.project.deleteSpecialConsole', javaProjectTree + ' && rocketbrain.project.specialConsoleSelected && isWorkspaceTrusted'],
  ['delete', 'rocketbrain.java.gradle.unlinkProject',
    'rocketbrain.workspaceMode == intellij && focusedView == rocketbrain.gradleProjects && listFocus && isWorkspaceTrusted && !inputFocus && !inQuickInput && !inQuickOpen && !terminalFocus'],
  ['ctrl+alt+]', 'rocketbrain.desktop.nextProjectWindow', '!inQuickOpen'],
  ['ctrl+alt+[', 'rocketbrain.desktop.previousProjectWindow', '!inQuickOpen'],
  // The bundled extension still declares these DataGrip keys, but Desktop
  // filters extension-owned defaults. Keep them scoped to their owning tree
  // or dialog; Code OSS clipboard, editor and source-selection routes remain
  // available outside those contexts.
  ['delete', 'rocketbrain.db.explorer.removeSource', databaseTree +
    ' && focusedView == rocketbrain.databases && (rocketbrain.db.explorer.profileSelected || rocketbrain.db.explorer.consoleSourceSelected) && !inQuickOpen'],
  ['f4', 'rocketbrain.db.explorer.openSelectedDefaultConsole', databaseTree +
    ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected'],
  // Every data source has a diagram, MySQL and MariaDB through the connected catalog, the others through a connection of their own.
  ...[['ctrl+alt+shift+u', 'diagram'], ['ctrl+alt+u', 'diagramPopup']].map(([key, name]) => [key, 'rocketbrain.db.explorer.' + name, databaseTree + ' && focusedView == rocketbrain.databases && !(rocketbrain.databaseTreePlace =~ /^server-/)']),
  // In the SQL editor: the table at the caret, else the data source of the console (DataGrip 2026.3).
  ['ctrl+alt+shift+u', 'rocketbrain.schema.editorDiagram', databaseSqlEditor],
  ['ctrl+alt+u', 'rocketbrain.schema.editorDiagramPopup', databaseSqlEditor],
  ['ctrl+shift+q', 'rocketbrain.db.files.newConsole', databaseWorkspace +
    ' && listFocus && (focusedView == rocketbrain.dbFiles || focusedView == rocketbrain.databases) && !inputFocus' +
    ' && !(focusedView == rocketbrain.databases && (rocketbrain.connections.sourceSelected || rocketbrain.databaseTreePlace =~ /^server-/))'],
  // The rows of File > New, Navigate and File in front of an editor.
  ['ctrl+shift+q', 'rocketbrain.db.files.newConsole', databaseWorkspace + ' && ' + editorInput, 'editor'],
  ['ctrl+alt+shift+q', 'rocketbrain.desktop.newQueryFile', databaseWorkspace + ' && ' + editorInput],
  ['ctrl+alt+shift+q', 'rocketbrain.desktop.newQueryFile', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.databaseTreeRow =~ /^(?:source|other)$/'],
  ['ctrl+shift+f10', 'rocketbrain.db.files.pickSourceConsole', databaseWorkspace + ' && !inDebugMode && rocketbrain.dbFiles.managedConsoleActive && ' + editorInput, 'editor'],
  ['ctrl+alt+shift+s', 'rocketbrain.desktop.dataSourcesDialog', databaseWorkspace + ' && ' + editorInput],
  ['shift+f6', 'rocketbrain.db.files.renameConsole', databaseWorkspace +
    ' && focusedView == rocketbrain.dbFiles && listFocus && rocketbrain.dbFiles.consoleSelected && !inputFocus'],
  ['shift+f6', 'rocketbrain.db.files.renameConsole', databaseWorkspace +
    ' && editorTextFocus && rocketbrain.dbFiles.managedConsoleActive'],
  ['delete', 'rocketbrain.db.files.deleteConsole', databaseWorkspace +
    ' && focusedView == rocketbrain.dbFiles && listFocus && rocketbrain.dbFiles.consoleSelected && !inputFocus'],
  ['ctrl+alt+shift+s', 'rocketbrain.desktop.dataSourcesDialog',
    'rocketbrain.workspaceMode == datagrip && !inputFocus && !inQuickOpen && !inQuickInput && !terminalFocus' +
    ' && !(listFocus && (focusedView == rocketbrain.databases || focusedView == rocketbrain.connections) && rocketbrain.connections.sourceSelected)'],
  ['ctrl+v', 'rocketbrain.desktop.importDataSourceFromClipboard', databaseTree +
    ' && focusedView == rocketbrain.databases && !inQuickOpen'],
  ['ctrl+c', 'rocketbrain.db.explorer.copyDataSource', databaseTree +
    ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.profileSelected && !inQuickOpen'],
  ['ctrl+alt+shift+enter', 'rocketbrain.commit', 'editorTextFocus && rocketbrain.sqlToolbarResolveMode && rocketbrain.sqlToolbarPendingTransaction'],
  ['ctrl+s', 'workbench.action.files.saveFiles', workspace],
  ['ctrl+shift+z', 'redo', editor],
  ['alt+f4', 'workbench.action.closeWindow', ''],
  ['ctrl+f4', 'workbench.action.closeActiveEditor', workspace + ' && !rocketbrain.tool.active'],
  // In a tool window Ctrl+F4 closes the tab of that window, and hides a window that has no tab to close; no editor tab
  // goes (IntelliJ IDEA 2026.3, Problems and Structure).
  ...[['tool.closeTab', '> 0'], ['hideActiveToolWindow', '== 0']].map(([command, tabs]) => ['ctrl+f4', 'rocketbrain.desktop.' + command,
    '!inQuickOpen && !inQuickInput && !inputFocus && !editorTextFocus && !terminalFocus && rocketbrain.tool.active && rocketbrain.tool.closable ' + tabs]),
  ['ctrl+alt+s', 'rocketbrain.desktop.settingsDialog', workspace],
  ['ctrl+alt+shift+s', 'rocketbrain.desktop.projectStructureDialog', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+alt+y', 'rocketbrain.desktop.homeReloadAllFromDisk', workspace],
  ['shift shift', 'rocketbrain.searchEverywhere', workspace + ' && !config.rocketbrain.workbench.disableDoubleModifiers'],
  ['ctrl ctrl', 'rocketbrain.java.workbench.runAnything', javaWorkspace + ' && !inQuickInput && !inDebugMode && !config.rocketbrain.workbench.disableDoubleModifiers'],
  ['ctrl ctrl', 'rocketbrain.sql.runAnything', databaseWorkspace + ' && !inDebugMode && !config.rocketbrain.workbench.disableDoubleModifiers'],
  ['shift+enter', 'rocketbrain.java.workbench.runAnythingDebug', 'inQuickInput && rocketbrain.java.runAnythingVisible && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['alt+enter', 'rocketbrain.java.workbench.runAnythingCurrentFile', 'inQuickInput && rocketbrain.java.runAnythingVisible && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['ctrl+shift+a', 'rocketbrain.findAction', workspace],
  ['ctrl+shift+f2', 'rocketbrain.desktop.stopBackgroundProcesses', workspace + ' && isWorkspaceTrusted'],
  ['ctrl+shift+n', 'rocketbrain.desktop.searchEverywhereDialog', workspace, { tab: 'files' }],
  ['ctrl+e', 'rocketbrain.desktop.homeRecentFiles', workspace +
    ' && rocketbrain.workspaceMode == intellij && rocketbrain.homeFileMenu && !inQuickInput'],
  ['ctrl+e', 'rocketbrain.desktop.homeRecentFiles', workspace +
    ' && rocketbrain.workspaceMode == intellij && !rocketbrain.homeFileMenu && workspaceFolderCount > 0 && !inQuickInput'],
  ['ctrl+e', 'rocketbrain.desktop.homeRecentFiles', workspace +
    ' && rocketbrain.workspaceMode == datagrip && !inQuickInput'],
  ['ctrl+shift+e', 'rocketbrain.desktop.homeRecentLocations', workspace +
    ' && rocketbrain.workspaceMode == intellij && rocketbrain.homeFileMenu && !inQuickInput'],
  ['ctrl+shift+e', 'rocketbrain.desktop.homeRecentLocations', workspace +
    ' && rocketbrain.workspaceMode == intellij && !rocketbrain.homeFileMenu && workspaceFolderCount > 0 && !inQuickInput'],
  ['ctrl+shift+e', 'rocketbrain.desktop.homeRecentLocations', workspace +
    ' && rocketbrain.workspaceMode == datagrip && workspaceFolderCount > 0 && !inQuickInput'],
  ['ctrl+tab', 'rocketbrain.desktop.switchEditorOrTool', workspace + ' && !inQuickInput'],
  // The original terminal opens the Switcher too; the terminal hands the key over through commandsToSkipShell.
  ['ctrl+tab', 'rocketbrain.desktop.switchEditorOrTool', 'terminalFocus && !inQuickOpen && !inQuickInput'],
  // Ctrl+Shift+Tab is the second key of the Switcher in both keymaps and opens the same window
  // (IntelliJ IDEA 2026.3, orig-idea/pages-0494/observed.md); in a comparison it stays Select Opposite Diff Pane.
  ['ctrl+shift+tab', 'rocketbrain.desktop.switchEditorOrTool', workspace + ' && !inQuickInput && !isInDiffEditor'],
  ['ctrl+shift+tab', 'rocketbrain.desktop.switchEditorOrTool', 'terminalFocus && !inQuickOpen && !inQuickInput'],
  // The terminal's own keys of both keymaps: Ctrl+Insert copies a selection as Ctrl+C does, and Ctrl+Shift+T opens a new tab.
  ['ctrl+insert', 'workbench.action.terminal.copyAndClearSelection', 'terminalFocus && terminalTextSelected'],
  ['ctrl+shift+t', 'workbench.action.terminal.new', 'terminalFocus && !inQuickOpen && !inQuickInput'],
  // Open as Editor Tab of a session.
  ['alt+shift+enter', 'workbench.action.terminal.moveToEditor', 'terminalFocus && !terminalEditorFocus && !inQuickOpen && !inQuickInput'],
  ['alt+home', 'rocketbrain.desktop.focusNavigationBar', workspace + ' && !inQuickInput'],
  ['alt+shift+c', 'rocketbrain.desktop.recentChanges', workspace + ' && !inQuickInput && workspaceFolderCount > 0'],
  ['f12', 'rocketbrain.desktop.focusLastTool', workspace + ' && !inQuickInput'],
  ['ctrl+n', 'rocketbrain.goToClass', javaWorkspace],
  ['ctrl+alt+shift+n', 'rocketbrain.desktop.searchEverywhereDialog', javaWorkspace, { tab: 'symbols' }],
  // DataGrip opens Search Everywhere on its Code tab from everywhere, also with the caret in a SQL file (orig-dg/pages-0497).
  ['ctrl+alt+shift+n', 'rocketbrain.desktop.searchEverywhereDialog', databaseWorkspace, { tab: 'symbols' }],
  ['ctrl+f', 'actions.find', editor],
  ['ctrl+r', 'editor.action.startFindReplaceAction', editable],
  // Search History of both keymaps: the earlier searches of the find bar, in a list below its field.
  ['alt+down', 'rocketbrain.desktop.findHistory', 'editorFocus && findInputFocussed && !inQuickOpen && !inQuickInput'],
  ['ctrl+shift+f', 'rocketbrain.project.findInFiles', javaProjectTree], ['ctrl+shift+r', 'rocketbrain.project.replaceInFiles', javaProjectTree],
  ['ctrl+shift+f', 'rocketbrain.project.findInFiles', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus'],
  // Reformat Code of the chosen file or directory of the Files window.
  ['ctrl+alt+l', 'rocketbrain.db.files.reformatCode', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.dbFiles.placeSelected && isWorkspaceTrusted'],
  // The keys of a row of Files that its menu shows or that the other trees answer (docs/desktop-05000-several-connections.md).
  ...[['shift+enter', 'split'], ['shift+f4', 'window'], ['f11', 'bookmark'], ['ctrl+f11', 'mnemonic'], ['ctrl+alt+a', 'git', ' && gitOpenRepositoryCount > 0'], ...[...'0123456789'].map(digit => ['ctrl+shift+' + digit, digit])]
    .map(([key, name, more = '']) => [key, 'rocketbrain.db.files.rowKey', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && isWorkspaceTrusted && ' + (['split', 'window'].includes(name) ? '(rocketbrain.dbFiles.fileSelected || rocketbrain.dbFiles.consoleSelected)' : 'rocketbrain.dbFiles.fileSelected') + more, name]),
  ['ctrl+d', 'rocketbrain.db.files.compareWith', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.dbFiles.placeSelected'],
  ['ctrl+shift+r', 'rocketbrain.project.replaceInFiles', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus'],
  ['ctrl+shift+f', 'rocketbrain.desktop.findInFilesDialog', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+shift+r', 'rocketbrain.desktop.replaceInFilesDialog', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+shift+f', 'rocketbrain.desktop.findInFilesDialog', workspace + ' && rocketbrain.workspaceMode == datagrip'],
  ['ctrl+shift+r', 'rocketbrain.desktop.replaceInFilesDialog', workspace + ' && rocketbrain.workspaceMode == datagrip'],
  ['ctrl+g', 'workbench.action.gotoLine', editor],
  ['ctrl+d', 'editor.action.duplicateSelection', editable],
  ['ctrl+y', 'editor.action.deleteLines', editable],
  ['shift+enter', 'editor.action.insertLineAfter', editable],
  // Smart Keys of Java and SQL (docs/desktop-04860-smart-keys.md). The editor keeps the keys while a word is composed, a template is filled in or a list is open.
  ...[['enter', 'enter'], ['backspace', 'backspace'], ['tab', 'tab'], ['end', 'end']].map(([key, command]) => [key, 'rocketbrain.desktop.smart.' + command,
    editable + ' && !isComposing && !inSnippetMode && !codeActionMenuVisible && !inlineSuggestionVisible && !accessibilityModeEnabled && (editorLangId == java || editorLangId == sql)']),
  // Home goes to the first word of a line and then to its start, or at once to its start with the row of Smart Keys off.
  ...[['home', 'cursorLineStart'], ['shift+home', 'cursorLineStartSelect']].map(([key, command]) => [key, command, editor + ' && !isComposing && config.rocketbrain.editor.smartKeys.homeFirstNonWhitespace == false']),
  // Split Line, where Ctrl+Enter runs nothing.
  ['ctrl+enter', 'rocketbrain.desktop.splitLine', editable + ' && !codeActionMenuVisible && !(editorLangId =~ /^(?:sql|duckdb-sql|rocketbrain-[a-z]+)$/)'],
  ...[['ctrl+up', 'scrollLineUp'], ['ctrl+down', 'scrollLineDown']].map(([key, command]) => [key, command, editor + ' && !(' + cloneCaretContext + ') && !(' + overloadHint + ')']),
  ...[['ctrl+up', 'showPrevParameterHint'], ['ctrl+down', 'showNextParameterHint']].map(([key, command]) => [key, command, editor + ' && !(' + cloneCaretContext + ') && ' + overloadHint]),
  ['ctrl+m', 'rocketbrain.desktop.scrollToCenter', editor],
  ['ctrl+alt+enter', 'editor.action.insertLineBefore', editable],
  ['ctrl+shift+j', 'editor.action.joinLines', editable],
  ['ctrl+alt+i', 'rocketbrain.editor.reindentLines', editable],
  ['alt+shift+up', 'editor.action.moveLinesUpAction', editable],
  ['alt+shift+down', 'editor.action.moveLinesDownAction', editable],
  ['ctrl+w', 'editor.action.smartSelect.expand', editor],
  ['ctrl+shift+w', 'editor.action.smartSelect.shrink', editor],
  ['ctrl+shift+m', 'editor.action.jumpToBracket', editor],
  ['ctrl+[', 'rocketbrain.editor.blockStart', editor + ' && !editorHasMultipleSelections'],
  ['ctrl+]', 'rocketbrain.editor.blockEnd', editor + ' && !editorHasMultipleSelections'],
  ['ctrl+shift+[', 'rocketbrain.editor.selectToBlockStart', editor + ' && !editorHasMultipleSelections'],
  ['ctrl+shift+]', 'rocketbrain.editor.selectToBlockEnd', editor + ' && !editorHasMultipleSelections'],
  ['ctrl+pageup', 'cursorMove', editor, { to: 'viewPortTop' }],
  ['ctrl+pagedown', 'cursorMove', editor, { to: 'viewPortBottom' }],
  ['ctrl+shift+pageup', 'cursorMove', editor, { to: 'viewPortTop', select: true }],
  ['ctrl+shift+pagedown', 'cursorMove', editor, { to: 'viewPortBottom', select: true }],
  ['ctrl+left', 'cursorWordStartLeft', wordNavigationEditor + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+shift+left', 'cursorWordStartLeftSelect', wordNavigationEditor + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+numpad_add', 'editor.unfold', editor],
  ['ctrl+numpad_subtract', 'editor.fold', editor],
  ['ctrl+alt+numpad_add', 'editor.unfoldRecursively', editor],
  ['ctrl+alt+numpad_subtract', 'editor.foldRecursively', editor],
  ['ctrl+shift+numpad_add', 'editor.unfoldAll', editor],
  ['ctrl+shift+numpad_subtract', 'editor.foldAll', editor],
  // Expand to Level N opens the fold at the caret N levels deep; Expand All to Level N does it for the whole file.
  ...[1, 2, 3, 4, 5].flatMap(level => [String(level), 'numpad' + level].flatMap(digit => [
    ['ctrl+numpad_multiply ' + digit, 'runCommands', editor,
      { commands: ['editor.foldRecursively', { command: 'editor.unfold', args: { levels: level, direction: 'down' } }] }],
    ['ctrl+shift+numpad_multiply ' + digit, 'runCommands', editor, { commands: ['editor.unfoldAll', 'editor.foldLevel' + (level + 1)] }]])),
  ['ctrl+.', 'editor.createFoldingRangeFromSelection', editor + ' && editorHasSelection'],
  ['alt+shift+insert', 'editor.action.toggleColumnSelection', editor],
  ['ctrl+up', 'editor.action.insertCursorAbove', editor + ' && ' + cloneCaretContext],
  ['ctrl+down', 'editor.action.insertCursorBelow', editor + ' && ' + cloneCaretContext],
  ['alt+shift+g', 'editor.action.insertCursorAtEndOfEachLineSelected', editor + ' && editorHasSelection'],
  // Without a selection the caret goes to the end of its line.
  ['alt+shift+g', 'cursorEnd', editor + ' && !editorHasSelection'],
  ['alt+shift+j', 'rocketbrain.editor.deselectLastOccurrence', editor + ' && editorHasMultipleSelections'],
  ['alt+shift+.', 'editor.action.fontZoomIn', editor],
  ['alt+shift+,', 'editor.action.fontZoomOut', editor],
  ['ctrl+alt+shift+v', 'editor.action.pasteAsText', editable],
  ['ctrl+shift+v', 'rocketbrain.editor.pasteFromHistory', editable],
  ['ctrl+c', 'rocketbrain.editor.copyWithHistory', windowsProductEditor],
  ['ctrl+x', 'rocketbrain.editor.cutWithHistory', windowsProductEditable],
  ['ctrl+shift+c', 'rocketbrain.desktop.copyActiveFilePath', editor + ' && resourceScheme == file'],
  ['ctrl+shift+c', 'rocketbrain.desktop.copySelectedFilePath', workspace + ' && filesExplorerFocus && foldersViewVisible && listFocus && !inputFocus'],
  ['ctrl+shift+c', 'rocketbrain.project.copyPath', workspace + ' && rocketbrain.workspaceMode == intellij && !inQuickInput && listFocus && !editorTextFocus && focusedView == rocketbrain.project'],
  ['ctrl+shift+u', 'rocketbrain.editor.toggleCase', editable],
  ['ctrl+alt+shift+insert', 'rocketbrain.editor.scratchFile', workspace + ' && !inQuickInput'],
  ['ctrl+alt+insert', 'rocketbrain.editor.newNearbyFile', editor + ' && resourceScheme == file && isWorkspaceTrusted && workspaceFolderCount > 0'],
  ['ctrl+alt+insert', 'rocketbrain.project.newInSelectedDirectory', javaWorkspace + ' && !inQuickInput && listFocus && !editorTextFocus && focusedView == rocketbrain.project'],
  ['f4', 'rocketbrain.project.openModuleSettings', javaWorkspace + ' && !inQuickInput && listFocus && !editorTextFocus && focusedView == rocketbrain.project && !rocketbrain.project.fileSelected && !rocketbrain.project.specialFileSelected'],
  // F4 on a file opens it with the focus in the editor, in the Project view (a scratch file or a console too) and in Files of
  // the Database mode. Alt+F7 on a file of Files looks for its usages (DataGrip 2026.3); the hint of a search that found
  // nothing names Ctrl+Alt+Shift+F7 for its link, which looks again.
  ['f4', 'rocketbrain.project.openSelected', javaProjectTree + ' && rocketbrain.project.fileSelected'],
  ['f4', 'rocketbrain.project.openSpecial', javaProjectTree + ' && rocketbrain.project.specialFileSelected && isWorkspaceTrusted'],
  ...['alt+f7', 'ctrl+alt+shift+f7'].map(key => [key, 'rocketbrain.desktop.tree.fileUsages', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && !editorTextFocus && rocketbrain.dbFiles.fileSelected']),
  ['ctrl+alt+t', 'rocketbrain.editor.surroundSelection', editable + ' && !editorHasMultipleSelections && (editorLangId == java || editorLangId == sql)'],
  ['ctrl+shift+delete', 'rocketbrain.editor.unwrap', editable + ' && !editorHasMultipleSelections && editorLangId == java'],
  ['shift+f4', 'workbench.action.copyEditorToNewWindow', editor],
  ['f11', 'rocketbrain.bookmarks.toggle', editor],
  ['ctrl+f11', 'rocketbrain.bookmarks.assign', editor],
  ['shift+f11', 'rocketbrain.bookmarks.show', workspace + ' && !inQuickInput'],
  ['ctrl+shift+f11', 'rocketbrain.bookmarks.showMnemonics', workspace + ' && !inQuickInput'],
  ...Array.from({ length: 10 }, (_, digit) => ['ctrl+shift+' + digit, 'rocketbrain.bookmarks.toggle' + digit, editor]),
  ...Array.from({ length: 10 }, (_, digit) => ['ctrl+' + digit, 'rocketbrain.bookmarks.go' + digit, workspace + ' && !inQuickInput']),
  ['alt+j', 'editor.action.addSelectionToNextFindMatch', editor],
  ['ctrl+alt+shift+j', 'editor.action.selectHighlights', editor],
  ['ctrl+/', 'editor.action.commentLine', editable],
  ['ctrl+shift+/', 'editor.action.blockComment', editable],
  // Without the engine of the language nobody can lay out the file, and the two commands say so.
  ['ctrl+alt+l', 'rocketbrain.desktop.reformat', editable + ' && (!editorHasSelection && editorHasDocumentFormattingProvider || editorHasSelection && editorHasDocumentSelectionFormattingProvider || !editorHasDocumentFormattingProvider' + engineLanguage + ')'],
  ['ctrl+alt+shift+l', 'rocketbrain.desktop.reformatFileDialog', editable + ' && editorHasDocumentFormattingProvider'],
  ['ctrl+alt+shift+l', 'rocketbrain.desktop.reformatFileDialog', editable + ' && !editorHasDocumentFormattingProvider' + engineLanguage],
  ['ctrl+alt+f12', 'rocketbrain.desktop.showFilePath', editor + ' && resourceScheme == file'],
  // DataGrip's Copy… (F5) and Save As… (Ctrl+Shift+S) open the Copy dialog for the file in the editor or the Files item.
  ['f5', 'rocketbrain.db.files.copyItem', editor + ' && resourceScheme == file && rocketbrain.workspaceMode == datagrip && isWorkspaceTrusted && !rocketbrain.dbFiles.managedConsoleActive'],
  ['ctrl+shift+s', 'rocketbrain.db.files.copyItem', editor + ' && resourceScheme == file && rocketbrain.workspaceMode == datagrip && isWorkspaceTrusted'],
  ['f5', 'rocketbrain.db.files.copyItem', '!inQuickOpen && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && rocketbrain.workspaceMode == datagrip && isWorkspaceTrusted', { source: 'files' }],
  // IntelliJ IDEA's Copy… (F5): Copy Class for a Java class, Copy for any other file, from the editor or the Project tool window.
  ['f5', 'rocketbrain.java.copy', editor + javaModeFile + ' && isWorkspaceTrusted && workspaceFolderCount > 0'],
  ['ctrl+shift+backspace', 'workbench.action.navigateToLastEditLocation', workspace],
  ['ctrl+b', 'editor.action.revealDefinition', editor + ' && !codeActionMenuVisible && editorHasDefinitionProvider && !(isWorkspaceTrusted && (editorLangId == java || editorLangId == sql))'],
  ['ctrl+b', 'rocketbrain.goToDeclarationOrUsages', editor + ' && !codeActionMenuVisible && isWorkspaceTrusted && (editorLangId == java || editorLangId == sql) && (editorHasDefinitionProvider || editorHasReferenceProvider)'],
  // Type Info; that of Kotlin is in its hover.
  ['ctrl+shift+p', 'editor.action.showHover', editorJava + ' && editorLangId == kotlin'],
  ['ctrl+shift+p', 'rocketbrain.java.typeInfo', editor + ' && rocketbrain.workspaceMode == intellij && editorLangId == java && isWorkspaceTrusted'],
  ['ctrl+q', 'editor.action.showHover', editor +
    ' && !codeActionMenuVisible && !(rocketbrain.workspaceMode == datagrip && editorLangId == sql && (editorHoverVisible || rocketbrain.hoverOnKey || isWorkspaceTrusted)) && (rocketbrain.workspaceMode != intellij || (editorLangId != java && editorLangId != kotlin) || resourceScheme != file || !isWorkspaceTrusted || workspaceFolderCount == 0)'],
  // A table or a column named in a SQL console of a SQLite file shows its Quick Documentation below the caret; other names keep the hover
  // (docs/desktop-04430-editor-documentation.md).
  ['ctrl+q', 'rocketbrain.desktop.editorSourceDocumentation', editor +
    ' && rocketbrain.workspaceMode == datagrip && editorLangId == sql && !editorHoverVisible && !rocketbrain.hoverOnKey && !codeActionMenuVisible && isWorkspaceTrusted'],
  // The hover closes as Ctrl+Q goes down; rocketbrain.hoverOnKey tells the key it was on show (docs/desktop-04510-java-documentation-tabs.md).
  ['ctrl+q', 'rocketbrain.sql.documentationToolWindow', editor +
    ' && rocketbrain.workspaceMode == datagrip && editorLangId == sql && (editorHoverVisible || rocketbrain.hoverOnKey) && !codeActionMenuVisible && isWorkspaceTrusted'],
  ['ctrl+q', 'rocketbrain.sql.documentationFromExplorer', treeRow('mysql\\.(?:table|view|column)')],
  // Quick Documentation of a SQLite data source, table or view in Database Explorer (docs/desktop-04380-data-source-documentation.md,
  // docs/desktop-04390-table-documentation.md). A key binding does not see the context value of a row, so the window asks the extension
  // what the focused row is. The later line has the key: also a row of MySQL or MariaDB has that popup.
  ['ctrl+q', 'rocketbrain.desktop.sourceDocumentation', databaseTree + ' && focusedView == rocketbrain.databases && isWorkspaceTrusted'],
  ['ctrl+q', 'rocketbrain.editor.quickDocumentation', editorJava +
    ' && !editorHoverVisible && !rocketbrain.hoverOnKey && !codeActionMenuVisible && isWorkspaceTrusted && workspaceFolderCount > 0'],
  ['ctrl+q', 'rocketbrain.editor.documentationToolWindow',
    'rocketbrain.workspaceMode == intellij && (editorLangId == java || editorLangId == kotlin) && resourceScheme == file && (editorHoverVisible || rocketbrain.hoverOnKey) && !suggestWidgetVisible && !codeActionMenuVisible && isWorkspaceTrusted && workspaceFolderCount > 0'],
  // Toggle Rendered View (docs/desktop-05620-rendered-comments.md).
  ['ctrl+alt+q', 'rocketbrain.desktop.toggleRenderedView', editor + ' && editorLangId == java'],
  ['ctrl+q', 'toggleSuggestionDetails', 'editorTextFocus && suggestWidgetVisible && rocketbrain.workspaceMode == intellij && (editorLangId == java || editorLangId == kotlin)'],
  ['ctrl+shift+i', 'rocketbrain.editor.quickDefinition', editorJava + ' && editorLangId == java && isWorkspaceTrusted && workspaceFolderCount > 0 && !codeActionMenuVisible'],
  // The same in the source of a library class.
  ['ctrl+shift+i', 'rocketbrain.editor.quickDefinition', editor + ' && rocketbrain.workspaceMode == intellij && editorLangId == java && resourceScheme == jdt && isWorkspaceTrusted && !codeActionMenuVisible'],
  ['ctrl+shift+i', 'rocketbrain.sql.quickDefinition', databaseSqlEditor],
  ['ctrl+shift+p', 'rocketbrain.sql.typeInfo', databaseSqlEditor],
  ['ctrl+shift+b', 'editor.action.goToTypeDefinition', editor + ' && editorHasTypeDefinitionProvider'],
  ['ctrl+alt+b', 'rocketbrain.java.goToImplementation', editorJava + ' && editorLangId == java && isWorkspaceTrusted && workspaceFolderCount > 0 && !codeActionMenuVisible'],
  ['ctrl+alt+b', 'editor.action.goToImplementation', editor + ' && editorHasImplementationProvider && editorLangId != java && !(' + databaseMode + ' && isWorkspaceTrusted && editorLangId == sql)'],
  ['ctrl+alt+b', 'rocketbrain.sql.relatedSymbol', databaseSqlEditor],
  ['ctrl+p', 'editor.action.triggerParameterHints', editor + ' && editorHasSignatureHelpProvider'],
  ['ctrl+f12', 'rocketbrain.java.fileStructure', editorJava + ' && isWorkspaceTrusted'],
  ['ctrl+f12', 'rocketbrain.sql.fileStructure', databaseSqlEditor],
  // Every other file has the popup too: what a JSON, XML, HTML or HTTP request file holds, and an empty tree for plain text.
  // So have the languages of the two rows above in the other mode, and a Java source that comes from a library.
  ['ctrl+f12', 'rocketbrain.files.fileStructure', editor + ` && !(${javaStructure}) && !(${sqlStructure})`],
  // Loads the projects again while a build file says something else than they were loaded from.
  ['ctrl+shift+o', 'rocketbrain.java.syncChanges', 'rocketbrain.java.syncChanges && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['alt+down', 'rocketbrain.java.nextMethod', editorJava + ' && editorLangId == java && isWorkspaceTrusted && workspaceFolderCount > 0'],
  ['alt+up', 'rocketbrain.java.previousMethod', editorJava + ' && editorLangId == java && isWorkspaceTrusted && workspaceFolderCount > 0'],
  ['alt+down', 'rocketbrain.sql.nextRoutine', databaseSqlEditor],
  ['alt+up', 'rocketbrain.sql.previousRoutine', databaseSqlEditor],
  ['ctrl+space', 'rocketbrain.java.invokeBasicCompletion', javaTypeCompletion + ' && isWindows && !suggestWidgetVisible'],
  ['ctrl+space', 'rocketbrain.java.invokeBasicCompletion', javaTypeCompletion + ' && isWindows && suggestWidgetVisible', {suggestionsVisible:true}],
  ['ctrl+shift+space', 'rocketbrain.java.completeExpectedValue', javaTypeCompletion],
  ['ctrl+shift+space', 'rocketbrain.java.expandExpectedValue', 'inQuickInput && rocketbrain.java.expectedCompletionPicker && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['ctrl+shift+space', 'rocketbrain.sql.completeMatchingType', sqlCompletion],
  ['ctrl+alt+space', 'rocketbrain.java.secondBasicCompletion', javaTypeCompletion],
  // The second press in the open list, as in DataGrip. In the editor below it opens the details of a row.
  ['ctrl+space', 'rocketbrain.sql.widerCompletion', sqlCompletion + ' && suggestWidgetVisible'],
  ['ctrl+alt+space', 'rocketbrain.sql.secondBasicCompletion', sqlCompletion],
  ['ctrl+shift+enter', 'rocketbrain.java.completeStatement', javaStatement],
  // The chosen suggestion is written first (docs/desktop-04890-sql-completion.md).
  ['ctrl+shift+enter', 'rocketbrain.desktop.completeWithSuggestion', editorInput + ' && suggestWidgetVisible && suggestWidgetHasFocusedSuggestion && !editorReadonly && editorLangId =~ /^(java|sql)$/'],
  ['ctrl+shift+enter', 'rocketbrain.sql.completeStatement', sqlStatement],
  // Choose Lookup Item and Insert Dot: the row, a dot, and the list of what the row has.
  ['ctrl+.', 'rocketbrain.desktop.chooseWithDot', editorInput + ' && suggestWidgetVisible && suggestWidgetHasFocusedSuggestion && !editorReadonly && editorLangId =~ /^(java|sql)$/'],
  // The only row of a list stays chosen. Code OSS gives these keys to the editor then: the caret left the line, and the list was gone.
  ...['up', 'down', 'pageup', 'pagedown'].map(key => [key, 'noop', editorInput + ' && suggestWidgetVisible && suggestWidgetHasFocusedSuggestion && !suggestWidgetMultipleSuggestions && editorLangId =~ /^(java|sql)$/']),
  ['ctrl+shift+up', 'rocketbrain.java.moveStatementUp', javaRefactoring],
  ['ctrl+shift+down', 'rocketbrain.java.moveStatementDown', javaRefactoring],
  ['ctrl+shift+up', 'rocketbrain.sql.moveStatementUp', sqlStatement],
  ['ctrl+shift+down', 'rocketbrain.sql.moveStatementDown', sqlStatement],
  ['ctrl+alt+shift+left', 'rocketbrain.java.moveElementLeft', javaRefactoring],
  ['ctrl+alt+shift+right', 'rocketbrain.java.moveElementRight', javaRefactoring],
  ['ctrl+alt+shift+left', 'rocketbrain.sql.moveElementLeft', sqlStatement],
  ['ctrl+alt+shift+right', 'rocketbrain.sql.moveElementRight', sqlStatement],
  ['ctrl+alt+shift+c', 'rocketbrain.sql.copyReference', databaseSqlEditor],
  ['ctrl+alt+shift+c', 'rocketbrain.java.copyReference', editor + javaModeFile],
  ['ctrl+alt+shift+c', 'rocketbrain.project.copyReference', javaWorkspace + ' && !inQuickInput && listFocus && !editorTextFocus && focusedView == rocketbrain.project'],
  ['ctrl+alt+shift+c', 'rocketbrain.desktop.copySelectedFileReference',
    databaseWorkspace + ' && filesExplorerFocus && foldersViewVisible && listFocus && !inputFocus'],
  ['ctrl+alt+shift+i', 'rocketbrain.java.runInspection', javaWorkspace + ' && !inQuickInput'],
  ['ctrl+alt+shift+i', 'rocketbrain.java.runInspection', databaseWorkspace + ' && !inQuickInput && isWorkspaceTrusted && workspaceFolderCount != 0'],
  ['ctrl+alt+shift+i', 'rocketbrain.sql.runInspectionByName', databaseWorkspace + ' && !inQuickInput && isWorkspaceTrusted && workspaceFolderCount == 0'],
  ['alt+f1', 'rocketbrain.editor.selectIn', editor + javaModeFile],
  ['alt+f1', 'rocketbrain.desktop.structure.selectIn', toolTree + ' && focusedView == outline && isWorkspaceTrusted'],
  // A member of Structure: F4 and Ctrl+B go to it in the editor, Alt+F7 and Ctrl+Q act on it there as the editor's keys do.
  ...[['f4', 'goTo'], ['ctrl+b', 'goTo'], ['alt+f7', 'usages'], ['ctrl+q', 'documentation']]
    .map(([key, name]) => [key, 'rocketbrain.desktop.structure.' + name, toolTree + ' && focusedView == outline']),
  // Its refactorings, usages, hierarchies and bookmarks: the editor's own keys, with the caret at the member.
  ...['shift+f6', 'f6', 'ctrl+f6', 'ctrl+shift+f6', 'ctrl+alt+n', 'alt+delete', 'ctrl+alt+shift+t', 'ctrl+alt+f7', 'ctrl+h', 'ctrl+alt+h', 'ctrl+shift+i', 'f11', 'ctrl+f11']
    .map(key => [key, 'rocketbrain.desktop.structure.key', javaWorkspace + ' && ' + toolTree + ' && focusedView == outline', key]),
  // The rows of Bookmarks have the keys their menus show (DataGrip 2026.3); F4 on a bookmark goes to its place.
  ...[['delete', 'deleteSelected'], ['f2', 'renameSelected'], ['f4', 'openSelected'], ['ctrl+f11', 'assignSelected']]
    .map(([key, name]) => [key, 'rocketbrain.bookmarks.' + name, toolTree + ' && focusedView == rocketbrain.bookmarks.view']),
  // F4 on a problem goes to its place in the editor, as Enter does.
  ['f4', 'list.select', toolTree + ' && focusedView == workbench.panel.markers.view'],
  ['alt+f1', 'rocketbrain.database.selectIn', editor + ' && ' + databaseMode + ' && isWorkspaceTrusted && (editorLangId == sql || resourceScheme == file)'],
  // In a Kotlin file it says that nobody orders its imports.
  ['ctrl+alt+o', 'rocketbrain.desktop.optimizeImports', editorJava + ' && !editorReadonly && isWorkspaceTrusted && (editorHasCodeActionsProvider || editorLangId == kotlin)'],
  ['ctrl+f6', 'rocketbrain.java.changeSignature', editableJava],
  ['ctrl+f6', 'rocketbrain.sql.changeRoutineSignature', sqlStatement, 'key'],
  // The same key once more, while the name is written, opens the window.
  ['shift+f6', 'rocketbrain.refactoring.rename', editorInput + ' && !editorReadonly && editorHasRenameProvider'],
  // A table, view or column of the data source is renamed in it (docs/desktop-04760-console-rename.md).
  ['shift+f6', 'rocketbrain.sql.renameAtCaret', editorInput + " && !editorReadonly && editorLangId == sql && rocketbrain.sql.modifyAtCaret =~ /^(?:table|view|column)$/"],
  ['ctrl+alt+m', 'rocketbrain.java.extractMethod', javaRefactoring],
  ['ctrl+alt+m', 'rocketbrain.sql.extractRoutine', sqlStatement],
  ['ctrl+alt+c', 'rocketbrain.java.extractConstant', javaRefactoring],
  ['ctrl+alt+v', 'rocketbrain.java.extractVariable', javaRefactoring],
  ['ctrl+alt+v', 'rocketbrain.sql.introduceRoutineVariable', sqlStatement + ' && editorHasSelection'],
  ['ctrl+alt+f', 'rocketbrain.java.extractField', javaRefactoring],
  ['ctrl+alt+n', 'rocketbrain.java.inlineMethod', javaRefactoring],
  ['ctrl+alt+p', 'rocketbrain.java.introduceParameter', javaRefactoring],
  ['ctrl+alt+shift+p', 'rocketbrain.java.introduceFunctionalParameter', javaRefactoring],
  ['ctrl+shift+f6', 'rocketbrain.java.typeMigration', javaRefactoring],
  ['ctrl+alt+f6', 'rocketbrain.desktop.coverage.manage', 'rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['f6', 'rocketbrain.java.moveSelected', javaRefactoring],
  ['f6', 'rocketbrain.sql.moveFile', editor + ' && ' + databaseMode + ' && isWorkspaceTrusted && resourceScheme == file'],
  ['f6', 'rocketbrain.desktop.moveSelectedFile', databaseWorkspace + ' && filesExplorerFocus && foldersViewVisible && listFocus && !inputFocus && !explorerResourceIsFolder && resourceScheme == file'],
  ['ctrl+u', 'rocketbrain.java.goToSuperMethod', editorJava + ' && editorLangId == java && isWorkspaceTrusted'],
  ['ctrl+h', 'rocketbrain.java.typeHierarchy', javaHierarchy],
  ['ctrl+alt+h', 'rocketbrain.java.callHierarchy', javaHierarchy],
  ['ctrl+shift+h', 'rocketbrain.java.methodHierarchy', javaHierarchy],
  ['ctrl+shift+t', 'rocketbrain.java.goToTest', editorJava + ' && editorLangId == java && isWorkspaceTrusted'],
  ['ctrl+alt+home', 'rocketbrain.java.relatedSymbol', editorJava + ' && editorLangId == java && isWorkspaceTrusted'],
  ['alt+insert', 'rocketbrain.java.generateMembers', editableJava],
  ['alt+insert', 'rocketbrain.java.generateInPom', editablePom],
  ['ctrl+i', 'rocketbrain.java.implementMethods', javaRefactoring],
  ['ctrl+o', 'rocketbrain.java.overrideMethods', javaRefactoring],
  ['alt+insert', 'rocketbrain.database.generate', databaseSqlEditor + ' && !editorReadonly', 'editor'],
  // The New popup of DataGrip 2026.3: the rows File > New has for the chosen row (docs/desktop-04730-explorer-new-popup.md).
  ['alt+insert', 'rocketbrain.desktop.databaseNew', databaseTree + ' && focusedView == rocketbrain.databases'],
  ['alt+insert', 'rocketbrain.database.generate', databaseTree + ' && focusedView == rocketbrain.schemaCatalog && rocketbrain.mysqlConnected', 'catalog'],
  ['alt+insert', 'rocketbrain.database.generate', databaseTree + ' && focusedView == rocketbrain.connections', 'connections'],
  ['ctrl+alt+shift+t', 'rocketbrain.java.refactor', editableJava],
  ['ctrl+alt+shift+t', 'rocketbrain.sql.refactorThis', sqlStatement],
  // Where nothing can be inlined DataGrip passes the key on to Git's New Branch (docs/desktop-03600-editor-modify-table.md).
  ['ctrl+alt+n', 'rocketbrain.sql.inline', sqlStatement + ' && rocketbrain.sql.inlineAtCaret'],
  ['ctrl+alt+n', 'rocketbrain.desktop.git', versionControl + ' && ' + sqlStatement + ' && !rocketbrain.sql.inlineAtCaret', 'newBranch'],
  ['ctrl+alt+p', 'rocketbrain.sql.introduceRoutineParameter', sqlStatement + ' && editorHasSelection'],
  ['alt+delete', 'rocketbrain.java.safeDelete', editableJava],
  // Safe Delete of the chosen files and directories of the Project view and of Files.
  ['alt+delete', 'rocketbrain.project.safeDeleteSelected', projectRow],
  ['alt+delete', 'rocketbrain.project.safeDeleteSelected', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && !editorTextFocus && rocketbrain.dbFiles.fileSelected'],
  ['alt+f7', 'rocketbrain.java.findUsages', editorJava + ' && isWorkspaceTrusted'],
  ['ctrl+alt+shift+f7', 'rocketbrain.java.findUsages.settings', editorJava + ' && isWorkspaceTrusted'],
  // The tree of the Find tool window takes its own keys; these work beside it.
  ['ctrl+f5', 'rocketbrain.desktop.findWindow.rerun', workspace + ' && !inQuickInput && focusedView == rocketbrain.java.findResults'],
  ['ctrl+alt+shift+f7', 'rocketbrain.desktop.findWindow.settings', workspace + ' && !inQuickInput && focusedView == rocketbrain.java.findResults'],
  ['ctrl+alt+down', 'rocketbrain.desktop.findWindow.next', workspace + ' && !inQuickInput && !terminalFocus && view.rocketbrain.java.findResults.visible'],
  ['ctrl+alt+down', 'rocketbrain.desktop.build.next', workspace + ' && !inQuickInput && !terminalFocus && view.rocketbrain.java.buildOutput.visible'],
  ['ctrl+alt+up', 'rocketbrain.desktop.build.previous', workspace + ' && !inQuickInput && !terminalFocus && view.rocketbrain.java.buildOutput.visible'],
  ['ctrl+alt+up', 'rocketbrain.desktop.findWindow.previous', workspace + ' && !inQuickInput && !terminalFocus && view.rocketbrain.java.findResults.visible'],
  ['alt+f7', 'editor.action.referenceSearch.trigger', editor + ' && editorHasReferenceProvider && !(editorLangId == java || editorLangId == kotlin)'],
  ['ctrl+alt+f7', 'rocketbrain.java.showUsagesPopup', editorJava + ' && isWorkspaceTrusted && workspaceFolderCount > 0 && !rocketbrain.java.usagePopupVisible'],
  ['ctrl+alt+f7', 'rocketbrain.java.showUsagesPopup', 'rocketbrain.java.usagePopupVisible && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && workspaceFolderCount > 0'],
  // Find Usages and Show Usages of SQL, after the general rows above (docs/desktop-04580-sql-find-usages.md).
  ['alt+f7', 'rocketbrain.sql.findUsages', sqlEditor],
  ['ctrl+alt+shift+f7', 'rocketbrain.sql.findUsages.settings', sqlEditor],
  ['ctrl+alt+f7', 'editor.action.referenceSearch.trigger', editor + ' && editorHasReferenceProvider && !(rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && workspaceFolderCount > 0 && resourceScheme == file && (editorLangId == java || editorLangId == kotlin))'],
  ['ctrl+alt+f7', 'rocketbrain.sql.showUsages', sqlEditor],
  // The Java engine names itself to the editor only when it has read the projects. Until then the command says that it is still starting.
  ...['ctrl+shift+f7', 'ctrl+f7'].map(key => [key, 'rocketbrain.editor.highlightUsages', editor + ' && (editorHasReferenceProvider || editorLangId == java' + javaModeFile + ' && isWorkspaceTrusted)']),
  ['f3', 'rocketbrain.editor.nextUsage', editor + ' && rocketbrain.usagesHighlighted && !findWidgetVisible'],
  ['shift+f3', 'rocketbrain.editor.previousUsage', editor + ' && rocketbrain.usagesHighlighted && !findWidgetVisible'],
  // Escape in a tree of a tool window goes to the editor (both originals); the search box of the tree takes the key first. A list
  // elsewhere keeps the row of Code OSS: one of ours would come before the rows that close the list of uses and a notification.
  ['escape', 'rocketbrain.desktop.tool.focusEditor', toolTree + ' && !treeFindOpen && (sideBarFocus || auxiliaryBarFocus || panelFocus)'],
  ['escape', 'rocketbrain.editor.clearUsages', editor + ' && rocketbrain.usagesHighlighted && !findWidgetVisible && !suggestWidgetVisible && !parameterHintsVisible && !editorHasSelection && !editorHasMultipleSelections && !renameInputVisible && !inSnippetMode && !editorHoverVisible && !messageVisible && !rocketbrain.hoverOnKey'],
  ['ctrl+f1', 'rocketbrain.editor.showDiagnostic', editor],
  ['ctrl+alt+left', 'workbench.action.navigateBack', workspace],
  ['ctrl+alt+right', 'workbench.action.navigateForward', workspace],
  // In a tool window with a single tab, or without tabs, these keys do nothing in the originals.
  ['alt+left', 'workbench.action.previousEditor', workspace + ' && !rocketbrain.tool.active'],
  ['alt+right', 'workbench.action.nextEditor', workspace + ' && !rocketbrain.tool.active'],
  // After the two above, because the last rule that fits is the one that runs.
  ['alt+left', 'rocketbrain.project.previousView', javaProjectTree],
  ['alt+right', 'rocketbrain.project.nextView', javaProjectTree],
  ['f2', 'rocketbrain.desktop.nextProblem', editor],
  ['shift+f2', 'rocketbrain.desktop.previousProblem', editor],
  // The first fix of the tooltip that F2 or the pointer opened.
  ['alt+shift+enter', 'rocketbrain.desktop.applyShownFix', editor + ' && editorHoverVisible'],
  ['ctrl+alt+shift+h', 'rocketbrain.desktop.fileAnalysis', editor],
  ['alt+1', 'rocketbrain.desktop.focusProjectToolWindow', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+4', 'rocketbrain.desktop.focusRunToolWindow', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == intellij'],
  ['alt+4', 'rocketbrain.desktop.focusFilesTool', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == datagrip'],
  ['alt+5', 'workbench.view.extension.rocketbrain-java-debug', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+5', 'workbench.view.extension.rocketbrain-java-debug', databaseWorkspace],
  ['alt+2', 'rocketbrain.desktop.focusBookmarksToolWindow', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == intellij'],
  ['alt+pageup', 'rocketbrain.desktop.focusMainToolbar', workspace + ' && !inQuickInput'],
  ['alt+pagedown', 'rocketbrain.desktop.focusStatusBar', workspace + ' && !inQuickInput'],
  ['ctrl+shift+\\', 'rocketbrain.desktop.goToEndpoint', javaWorkspace + ' && !inQuickInput'],
  // Jump to Source goes to the declaration of the name at the caret.
  ['f4', 'rocketbrain.editor.jumpToSource', editor + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && editorHasDefinitionProvider && !referenceSearchVisible && !isInDiffEditor'],
  ['alt+6', 'workbench.actions.view.problems', workspace],
  ['alt+7', 'rocketbrain.desktop.focusStructureToolWindow', workspace + ' && !inQuickInput'],
  ['ctrl+alt+x f', 'rocketbrain.desktop.markup.findByXPath', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == intellij && workspaceFolderCount != 0'],
  // DataGrip has Custom Folding… on the same key (docs/desktop-04340-custom-folding-datagrip.md).
  ['ctrl+alt+.', 'rocketbrain.desktop.markup.customFolding', editor + ' && (rocketbrain.workspaceMode == intellij || rocketbrain.workspaceMode == datagrip)'],
  ['alt+8', 'rocketbrain.java.servicesTool.focus', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == intellij'],
  ['alt+8', 'rocketbrain.showDatabaseOutput', workspace + ' && !inQuickInput && ' + databaseMode],
  ['alt+9', 'rocketbrain.vcs.log.show', workspace],
  ['alt+3', 'workbench.view.extension.rocketbrain-find-panel', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == intellij'],
  ['alt+3', 'workbench.view.extension.rocketbrain-find-panel', workspace + ' && !inQuickInput && rocketbrain.workspaceMode == datagrip'],
  ['ctrl+alt+down', 'search.action.focusNextSearchResult', workspaceSearch],
  ['ctrl+alt+up', 'search.action.focusPreviousSearchResult', workspaceSearch],
  ['ctrl+alt+down', 'goToNextReference', '!inQuickInput && !terminalFocus && referenceSearchVisible && ' + outsideResults],
  ['ctrl+alt+up', 'goToPreviousReference', '!inQuickInput && !terminalFocus && referenceSearchVisible && ' + outsideResults],
  ['alt+f12', 'workbench.action.terminal.toggleTerminal', '!inQuickOpen'],
  ['ctrl+`', 'rocketbrain.desktop.quickSwitchScheme',
    '!inQuickOpen && !inQuickInput && (!inputFocus || editorTextFocus || terminalFocus) && !isAuxiliaryWindowFocused'],
  ['ctrl+shift+f12', 'rocketbrain.desktop.toggleToolWindows', '!inQuickOpen'],
  ['shift+f12', 'rocketbrain.desktop.resetToolWindowLayout', '!inQuickOpen'],
  // On the left and the right two tool windows may share the side: only the one with the focus hides.
  ['shift+escape', 'rocketbrain.desktop.hideActiveToolWindow', '!inQuickOpen && (sideBarFocus || auxiliaryBarFocus)'],
  ['shift+escape', 'workbench.action.closePanel', '!inQuickOpen && ' + bottomToolFocus],
  ...['left', 'right', 'up', 'down'].map(direction =>
    ['ctrl+alt+shift+' + direction, 'rocketbrain.desktop.stretchTool', workbenchTool, direction]),
  ['ctrl+enter', 'rocketbrain.runQuery', sqlEditor + ' && rocketbrain.sqlToolbarRunnable && !rocketbrain.db.sqlFileToolbarActive'],
  // A project SQL file without a data source first asks for one (docs/desktop-04160-execute-asks-data-source.md).
  ['ctrl+enter', 'rocketbrain.db.sqlFileToolbar.execute', databaseSqlEditor + ' && rocketbrain.db.sqlFileToolbarActive'],
  ['ctrl+alt+e', 'rocketbrain.sql.showRecentQueries', databaseSqlEditor],
  // In a console or a grid the search is for the data source of that one, in Database Explorer for the chosen rows. The later rule wins there.
  ['ctrl+alt+shift+f', 'rocketbrain.db.searchRows', databaseWorkspace + ' && (rocketbrain.mysqlConnected || rocketbrain.hasDatabaseProfiles)', 'editor'],
  ['ctrl+alt+shift+f', 'rocketbrain.db.searchRows', databaseTree + ' && focusedView == rocketbrain.databases && (rocketbrain.mysqlConnected || rocketbrain.hasDatabaseProfiles)'],
  ['f4', 'rocketbrain.connections.openFocusedDatabaseObject', databaseTree + ' && focusedView == rocketbrain.databases'],
  ['f4', 'rocketbrain.connections.openSelectedConsole', databaseTree + ' && focusedView == rocketbrain.connections'],
  // Edit Data at a table, view or column the catalog of the editor's own data source knows (docs/desktop-04700-editor-object-rows.md).
  ['f4', 'rocketbrain.sql.editDataAtCaret', databaseSqlEditor + ' && rocketbrain.sql.modifyAtCaret && !isInDiffEditor'],
  ['f4', 'rocketbrain.sql.openTableData', databaseSqlEditor + ' && !rocketbrain.sql.modifyAtCaret && rocketbrain.sqlToolbarActiveCatalog && (resourceScheme == file || resourceScheme == untitled) && !isInDiffEditor'],
  ['f4', 'rocketbrain.sql.documentationSource', 'rocketbrain.workspaceMode == datagrip && focusedView == rocketbrain.db.documentation && !editorTextFocus && isWorkspaceTrusted'],
  ['alt+shift+b', 'rocketbrain.sql.revealObjectInDatabaseExplorer', databaseSqlEditor],
  ['ctrl+alt+shift+c', 'rocketbrain.schemaCatalog.copyReference', databaseTree + ' && focusedView == rocketbrain.schemaCatalog && rocketbrain.mysqlConnected'],
  ['ctrl+alt+shift+c', 'rocketbrain.connections.copyReference', savedSource],
  // Both keys copy the DDL, here and on the rows below a data source. The later one stands behind the command in lists.
  ...['ctrl+shift+c', 'ctrl+alt+shift+g'].map(key => [key, 'rocketbrain.db.explorer.copyDdl', mysqlSource + ' && rocketbrain.databaseSourceKnown']),
  ['ctrl+f5', 'rocketbrain.db.explorer.refresh', databaseTree + ' && focusedView == rocketbrain.databases && (rocketbrain.databaseSourceKnown || rocketbrain.db.explorer.consoleSourceSelected)'],
  // The rows of a DDL data source, which has no connection.
  ['ctrl+f5', 'rocketbrain.db.explorer.refresh', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.ddlRow'],
  ['ctrl+b', 'rocketbrain.db.ddl.open', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.ddlRow == object'],
  ['ctrl+alt+shift+s', 'rocketbrain.db.ddl.properties', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.ddlRow'],
  ['ctrl+d', 'rocketbrain.db.ddl.duplicate', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.ddlRow == source'],
  ['delete', 'rocketbrain.db.ddl.remove', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.ddlRow == source && !inQuickOpen'],
  ['ctrl+shift+f5', 'rocketbrain.db.explorer.forceRefresh', mysqlSource],
  ['ctrl+shift+f5', 'rocketbrain.db.explorer.forceRefresh', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.sqliteSourcesSelected'],
  ['ctrl+shift+f5', 'rocketbrain.db.explorer.forceRefresh', treeRow('mysql')],
  ['ctrl+f5', 'rocketbrain.schemaCatalog.refresh', databaseTree + ' && rocketbrain.mysqlConnected && focusedView == rocketbrain.schemaCatalog'],
  ['ctrl+b', 'rocketbrain.schemaCatalog.openFocused', databaseTree + ' && focusedView == rocketbrain.schemaCatalog && rocketbrain.mysqlConnected'],
  ['delete', 'rocketbrain.db.tree.drop', treeRow('mysql\\.|(?:sqlite|jdbc)\\.(?:tables?|views?|index(?:es)?|triggers?)|jdbc\\.(?:columns?|keys?|foreignKeys?|checks?)\\.(?:postgresql|oracle|sqlserver|h2)') + treeFree],
  ['shift+f6', 'rocketbrain.db.tree.rename', treeRow(`mysql\\.(?:table|view|routine|${treeParts})|sqlite\\.(?:table|column|view|index|trigger)|jdbc\\.(?:table|column)|jdbc\\.(?:key|foreignKey|index|check)\\.(?:postgresql|oracle|sqlserver|h2)|jdbc\\.view\\.(?:postgresql|sqlserver|h2)|jdbc\\.trigger\\.(?:postgresql|oracle|sqlserver)`) + treeKept],
  ['ctrl+f6', 'rocketbrain.db.tree.modify', treeRow(`mysql\\.(?:table|view|${treeParts})|sqlite\\.(?:table|view|column|index)|jdbc\\.(?:table|view|column|key|foreignKey|index|check)\\.postgresql`) + treeFree],
  ['f4', 'rocketbrain.db.tree.editData', treeRow(`\\w+\\.(?:table|view|${treeParts.replace('|trigger', '')})`)],
  ['f4', 'rocketbrain.desktop.tree.open', databaseWorkspace + ' && focusedView == rocketbrain.dbFiles && listFocus && !inputFocus && !editorTextFocus'],
  ['f5', 'rocketbrain.db.tree.copyTable', treeRow('\\w+\\.(?:table|view|columns|keys|foreignKeys|indexes|checks|triggers)')],
  ['ctrl+b', 'rocketbrain.db.tree.goToDdl', treeRow(`\\w+\\.(?:table|view|routine|${treeParts})`)],
  ['ctrl+c', 'rocketbrain.db.tree.copyNames', treeRow(`\\w+\\.(?:schema|tables?|views?|routines?|columns|keys|foreignKeys|indexes|checks|triggers|${treeParts})`) + ' && !inQuickOpen'],
  ['ctrl+alt+shift+c', 'rocketbrain.db.tree.copyReference', treeRow(`\\w+\\.(?:schema|table|view|routine|${treeParts})`)],
  ...['ctrl+shift+c', 'ctrl+alt+shift+g'].map(key => [key, 'rocketbrain.db.tree.copyDdl', treeRow('\\w+\\.(?!columns?)')]),
  ['ctrl+alt+shift+b', 'rocketbrain.db.tree.ddlToConsole', treeRow('mysql\\.(?!columns?)|(?:sqlite|jdbc)\\.(?!columns?|triggers?)')],
  ['ctrl+f5', 'rocketbrain.db.tree.refresh', treeRow('\\w+')],
  // The rows of Server Objects have a place without a schema: server-user, server-collation (docs/desktop-05490-server-objects.md).
  ['ctrl+shift+q', 'rocketbrain.db.server.newConsole', treeRow('server-\\w+')],
  ['ctrl+b', 'rocketbrain.db.server.goToDdl', treeRow('server-user')],
  ['ctrl+alt+shift+c', 'rocketbrain.db.server.copyReference', treeRow('server-(?:user|collation)')],
  ...['ctrl+shift+c', 'ctrl+alt+shift+g'].map(key => [key, 'rocketbrain.db.server.copyDdl', treeRow('server-user')]),
  // Virtual columns, foreign keys and views: virtual-key, virtual-columns and so on (docs/desktop-05920-virtual-objects.md).
  ['ctrl+shift+q', 'rocketbrain.db.virtual.newConsole', treeRow('virtual-\\w+')],
  ['delete', 'rocketbrain.db.virtual.drop', treeRow('virtual-(?:column|key|view)s?')],
  ['ctrl+f6', 'rocketbrain.db.virtual.modify', treeRow('virtual-(?:(?:column|key|view)\\b|\\w+\\.one)')],
  ['f4', 'rocketbrain.db.virtual.editData', treeRow('virtual-(?:column|key|view)')],
  ['ctrl+b', 'rocketbrain.db.virtual.goToDdl', treeRow('virtual-(?:column|key)')],
  ['ctrl+alt+shift+c', 'rocketbrain.db.virtual.copyReference', treeRow('virtual-(?:column|key|view)')],
  // What a driver only names: names-routine, names-sequences and the like (docs/desktop-05670-engine-row-menus.md).
  ['ctrl+shift+q', 'rocketbrain.db.names.newConsole', treeRow('names-\\w+')],
  ['ctrl+alt+shift+c', 'rocketbrain.db.names.copyReference', treeRow('names-(?:routine|sequence|type|synonym|constant|package|rule)')],
  // The catalog of their engine has their definitions (docs/desktop-05830-engine-definitions.md).
  ['ctrl+b', 'rocketbrain.db.names.goToDdl', treeRow('names-(?:routine|sequence|type|synonym|constant|package|rule)')],
  ['delete', 'rocketbrain.db.names.drop', treeRow('names-\\w+') + treeFree],
  ['shift+f6', 'rocketbrain.db.names.rename', treeRow('names-(?:routine|sequence|type|synonym|constant|package|rule)') + ' && !(rocketbrain.databaseTreePlace =~ /\\.(?:fixed|noRename)/)'],
  ...['ctrl+shift+c', 'ctrl+alt+shift+g'].map(key => [key, 'rocketbrain.db.names.copyDdl', treeRow('names-\\w+')]),
  ['ctrl+alt+shift+b', 'rocketbrain.db.names.ddlToConsole', treeRow('names-(?!rules?\\b)\\w+')],
  ['alt+f7', 'rocketbrain.db.names.findUsages', treeRow('names-routine')],
  ['ctrl+alt+f7', 'rocketbrain.db.names.showUsages', treeRow('names-routine')],
  ['ctrl+alt+shift+b', 'rocketbrain.db.server.ddlToConsole', treeRow('server-user')],
  // The keys DataGrip answers on a row of Database Explorer (docs/desktop-04920-explorer-row-keys.md). Where a row has nothing for one, the command does nothing.
  ...[['alt+f1', 'selectIn'], ['ctrl+shift+i', 'definition'], ['space', 'definition'], ['ctrl+alt+shift+f7', 'usageSettings'], ['ctrl+alt+shift+t', 'refactorThis'], ['ctrl+enter', 'showSource'],
    ['shift+enter', 'properties'], ['shift+f4', 'newWindow'], ['f11', 'bookmark'], ['ctrl+f11', 'assignBookmark']].map(([key, name]) => [key, 'rocketbrain.db.tree.key.' + name, explorerRow]),
  ...[...'0123456789'].map(digit => ['ctrl+shift+' + digit, 'rocketbrain.db.tree.key.bookmarkWith', explorerRow, digit]),
  ['ctrl+alt+enter', 'rocketbrain.desktop.tree.databaseQuickActions', explorerRow],
  ['ctrl+shift+f4', 'rocketbrain.desktop.hideActiveToolWindow', databaseTree + ' && focusedView == rocketbrain.databases'],
  // Find Usages and its popup, also of a data source, where the menu of the original has no row for them (docs/desktop-05480-object-usages.md).
  ...[['alt+f7', 'findUsages'], ['ctrl+alt+f7', 'showUsages']].flatMap(([key, name]) => [treeRow('\\w+\\.(?:schema|table|view|routine|column|foreignKey|index|trigger)'),
    databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected'].map(when => [key, 'rocketbrain.db.tree.' + name, when])),
  ['ctrl+alt+g', 'rocketbrain.db.tree.sqlGenerator', treeRow('(?:sqlite|mysql|jdbc)\\.(?:schema|tables|views|table|view)')],
  ['ctrl+alt+shift+s', 'rocketbrain.connections.editSelectedSource', savedSource],
  ['ctrl+shift+f10', 'rocketbrain.connections.selectSourceConsole', savedSource],
  ['ctrl+d', 'rocketbrain.connections.duplicateSelectedSource', savedSource],
  // The row of a data source itself; rows inside it keep their own Rename (rocketbrain.db.tree.rename).
  ['shift+f6', 'rocketbrain.connections.renameSelectedSource', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected'],
  ['shift+f6', 'rocketbrain.connections.renameFolder', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.folderSelected'],
  // Move of a data source row; Up and Down only where the row can go.
  ['alt+shift+up', 'rocketbrain.connections.moveUp', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected && rocketbrain.db.sourceMoveUp'],
  ['alt+shift+down', 'rocketbrain.connections.moveDown', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected && rocketbrain.db.sourceMoveDown'],
  ['f6', 'rocketbrain.connections.moveToFolder', databaseTree + ' && focusedView == rocketbrain.databases && rocketbrain.db.explorer.consoleSourceSelected'],
  ['ctrl+shift+q', 'rocketbrain.connections.createSourceConsole', savedSource],
  ['ctrl+f2', 'rocketbrain.connections.disconnectSelectedSource', sourceTree + ' && rocketbrain.databaseSourceConnected'],
  ['ctrl+f2', 'rocketbrain.cancelQuery', databaseWorkspace + ' && rocketbrain.sqlToolbarCanCancel && editorLangId == sql && ' + editorFocus],
  ['ctrl+f9', 'rocketbrain.java.workbench.build', javaWorkspace],
  ['ctrl+shift+f9', 'rocketbrain.java.workbench.recompile', javaWorkspace + ' && !inDebugMode'],
  // Ctrl+Shift+F9 on a folder of the Project view rebuilds what its menu's Rebuild row names (docs/desktop-03920-build-rows.md). It
  // stands after Recompile so that it wins there.
  ['ctrl+shift+f9', 'rocketbrain.project.rebuildSelection', javaWorkspace + ' && !inDebugMode && !inQuickInput && listFocus && !editorTextFocus && focusedView == rocketbrain.project'],
  ['ctrl+shift+f10', 'rocketbrain.java.runContextConfiguration', javaContextLaunch],
  // On a Project view row that holds tests, as its Run row shows.
  ['ctrl+shift+f10', 'rocketbrain.java.runProjectTests', javaWorkspace + ' && focusedView == rocketbrain.project && rocketbrain.project.tests'],
  // On a Project view row of a Java file with a main class (docs/desktop-04040-project-main-rows.md).
  ['ctrl+shift+f10', 'rocketbrain.java.runRowMain', javaWorkspace + ' && focusedView == rocketbrain.project && rocketbrain.project.main && !rocketbrain.project.tests'],
  // Find Usages of the focused Project view row, as its menu row does (docs/desktop-04210-project-alt-f7.md).
  ['alt+f7', 'rocketbrain.java.findRowUsages', javaWorkspace + ' && focusedView == rocketbrain.project && rocketbrain.project.usages'],
  // On any other file it says that there are none (docs/desktop-03990-find-usages-row.md).
  ['alt+f7', 'rocketbrain.project.row.findUsages', projectRow + ' && rocketbrain.project.fileSelected && !rocketbrain.project.usages'],
  ['shift+f10', 'rocketbrain.desktop.runSelected', javaLaunch],
  ['shift+f10', 'rocketbrain.sql.runContextConfiguration', databaseWorkspace + ' && !inDebugMode && !rocketbrain.profileConsole && editorLangId == sql && ' + editorInput],
  // Run Current File of a SQL file, from its editor or its Files row, as the menus of DataGrip 2026.3 show the key.
  ['ctrl+shift+f10', 'rocketbrain.sql.runContextConfiguration', databaseWorkspace + ' && !inDebugMode && !rocketbrain.profileConsole && editorLangId == sql && ' + editorInput],
  ['ctrl+shift+f10', 'rocketbrain.sql.runContextConfiguration', databaseWorkspace + ' && !inDebugMode && focusedView == rocketbrain.dbFiles && rocketbrain.dbFiles.fileSelected', { files: true }],
  ['shift+f9', 'rocketbrain.desktop.debugSelected', javaLaunch],
  ['alt+shift+f10', 'rocketbrain.desktop.pickRunConfiguration', javaWorkspace + ' && !inQuickInput'],
  ['alt+shift+f10', 'rocketbrain.sql.pickRunConfiguration', databaseWorkspace + ' && !inDebugMode && ' + outsideResults],
  ['alt+shift+f9', 'rocketbrain.desktop.pickDebugConfiguration', javaWorkspace + ' && !inQuickInput'],
  ['ctrl+alt+f5', 'rocketbrain.java.attachProcess', javaWorkspace + ' && !inDebugMode'],
  ['ctrl+alt+f5', 'rocketbrain.oracle.attachProcess', databaseWorkspace + ' && !inDebugMode && ' + outsideResults],
  ['ctrl+f2', 'rocketbrain.desktop.debug.stop', workspace + ' && rocketbrain.workspaceMode == intellij && inDebugMode'],
  ['ctrl+f2', 'rocketbrain.desktop.debug.stop', oracleDebug + ' && inDebugMode && !rocketbrain.sqlToolbarCanCancel && !listFocus'],
  ['shift+f9', 'rocketbrain.oracle.debugRoutine', databaseWorkspace + ' && !inDebugMode && rocketbrain.oracleSourceReady && ' + editorFocus],
  ['alt+shift+f9', 'rocketbrain.oracle.chooseDebugConfiguration', databaseWorkspace + ' && !inDebugMode && rocketbrain.oracleSourceReady && ' + editorFocus],
  ['ctrl+f8', 'editor.debug.action.toggleBreakpoint', editor + ' && debuggersAvailable'],
  ['ctrl+f8', 'rocketbrain.editor.toggleLineBreakpoint', editorJava + ' && isWorkspaceTrusted'],
  ['ctrl+f8', 'rocketbrain.editor.toggleLineBreakpoint', oracleBreakpointEditor + ' && resourceScheme == file'],
  ['ctrl+f5', 'rocketbrain.desktop.debug.rerun', javaWorkspace + ' && !inQuickInput && focusedView != rocketbrain.java.findResults'],
  ['ctrl+shift+f8', 'rocketbrain.desktop.debug.breakpoints', workspace + ' && !editorTextFocus && rocketbrain.workspaceMode == intellij'],
  ['ctrl+shift+f8', 'rocketbrain.desktop.debug.breakpoints', databaseWorkspace + ' && (rocketbrain.oracleSourceReady || debugType == rocketbrain-oracle-probe)'],
  // The breakpoint of the line, or all of them where the line has none.
  ['ctrl+shift+f8', 'rocketbrain.desktop.debug.breakpointHere', editor + ' && rocketbrain.workspaceMode == intellij'],
  ['ctrl+shift+f8', 'rocketbrain.oracle.editBreakpoint', oracleBreakpointEditor],
  ['ctrl+alt+shift+f8', 'rocketbrain.java.toggleTemporaryBreakpoint', editorJava + ' && editorLangId == java && !editorReadonly && isWorkspaceTrusted'],
  ['ctrl+alt+shift+f8', 'rocketbrain.oracle.toggleTemporaryBreakpoint', oracleBreakpointEditor],
  // Evaluate Expression… of a query console, while no program stops in the debugger (docs/desktop-04780-evaluate-expression.md).
  ['alt+f8', 'rocketbrain.sql.evaluateExpression', sqlEditor + ' && (rocketbrain.dbFiles.managedConsoleActive || rocketbrain.profileConsole && !rocketbrain.sqlToolbarDataSource) && debugState != stopped'],
  ['ctrl+alt+f8', 'rocketbrain.sql.quickEvaluateExpression', sqlEditor + ' && (rocketbrain.dbFiles.managedConsoleActive || rocketbrain.profileConsole && !rocketbrain.sqlToolbarDataSource) && debugState != stopped'],
  ['alt+f8', 'rocketbrain.java.evaluateExpression', stopped + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted'],
  ['alt+f10', 'workbench.action.debug.callStackTop', stopped + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java'],
  ['alt+f10', 'workbench.action.debug.callStackTop', stopped + ' && ' + oracleDebug],
  ['alt+f8', 'rocketbrain.oracle.evaluateScalar', stopped + ' && ' + oracleDebug],
  ['ctrl+alt+f8', 'rocketbrain.java.quickEvaluateExpression', editor + ' && debugState == stopped && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java && editorLangId == java'],
  ['ctrl+alt+f8', 'rocketbrain.oracle.quickEvaluateScalar', oracleDebug + ' && debugState == stopped && ' + editorFocus],
  ['shift+f7', 'rocketbrain.java.smartStepInto', stopped + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java'],
  ['shift+f7', 'rocketbrain.oracle.smartStepInto', stopped + ' && ' + oracleDebug],
  ['alt+shift+f7', 'rocketbrain.java.forceStepInto', stopped + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java'],
  ['alt+shift+f7', 'rocketbrain.oracle.forceStepInto', stopped + ' && ' + oracleDebug],
  ['alt+shift+f8', 'rocketbrain.java.forceStepOver', stopped + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java'],
  ['alt+shift+f8', 'rocketbrain.oracle.forceStepOver', stopped + ' && ' + oracleDebug],
  ['ctrl+alt+f9', 'rocketbrain.java.forceRunToCursor', editor + ' && debugState == stopped && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && debugType == rocketbrain-java && editorLangId == java'],
  ['ctrl+alt+f9', 'rocketbrain.oracle.forceRunToCursor', oracleDebug + ' && debugState == stopped && editorLangId =~ /^(sql|rocketbrain-jdbc)$/ && ' + editorFocus],
  ['alt+f9', 'editor.debug.action.runToCursor', editor + ' && debugState == stopped && debuggersAvailable && !panelFocus && debugType != rocketbrain-oracle-probe'],
  ['alt+f9', 'rocketbrain.oracle.runToCursor', oracleDebug + ' && debugState == stopped && rocketbrain.oracleSourceReady && !panelFocus && ' + editorInput],
  ['f7', 'workbench.action.debug.stepInto', stopped],
  ['f8', 'workbench.action.debug.stepOver', stopped],
  ['shift+f8', 'workbench.action.debug.stepOut', stopped],
  ['f9', 'workbench.action.debug.continue', stopped],
  ['alt+`', 'rocketbrain.desktop.vcsOperationsPopup', workspace +
    ' && !inQuickInput && (rocketbrain.workspaceMode == datagrip || (workspaceFolderCount > 0 && rocketbrain.workspaceMode == intellij))'],
  // Commit… of both originals opens the Commit tool window (DataGrip 2026.3 in place of Database Explorer; docs/desktop-03750-git-stash-tab.md).
  ['ctrl+k', 'rocketbrain.vcs.commit.show', versionControl + ' && resourceScheme != rocketbrain-object-edit'],
  ['ctrl+k', 'rocketbrain.db.submitObjectSource', databaseSqlEditor + ' && resourceScheme == rocketbrain-object-edit && rocketbrain.db.objectChanged && !isInDiffEditor'],
  ['ctrl+t', 'rocketbrain.desktop.git', versionControl, 'update'],
  ['ctrl+shift+k', 'rocketbrain.desktop.git', versionControl, 'push'],
  // Add of Git ▸ Current File for the file of the editor (docs/desktop-03720-git-add-ignore.md); in a diff editor the key accepts the right side.
  ['ctrl+alt+a', 'rocketbrain.desktop.git', editor + ' && !isInDiffEditor && isWorkspaceTrusted && gitOpenRepositoryCount > 0 && (rocketbrain.git.fileUntracked || rocketbrain.git.fileAdded)', 'addFile'],
  // In an editor the key is Inline; the Git window answers it itself for the selected commit.
  ['ctrl+alt+n', 'rocketbrain.desktop.git', versionControl + ' && sideBarFocus && !inputFocus', 'newBranch'],
  // Rollback… of Git: the file of the editor when it has changes, elsewhere every change (docs/desktop-03730-git-revision-rollback.md).
  ['ctrl+alt+z', 'rocketbrain.desktop.git', editor + ' && !isInDiffEditor && isWorkspaceTrusted && gitOpenRepositoryCount > 0 && (rocketbrain.git.fileChanged || rocketbrain.git.fileAdded) && !(quickDiffDecorationCount > 0)', 'rollbackFile'],
  // Rollback Lines has the same key in both keymaps. While the gutter marks changes in the file, the workbench looks at the lines
  // of the caret or the selection: changed ones go back, and on any other line it opens Rollback… as the row above does.
  ['ctrl+alt+z', 'rocketbrain.desktop.rollbackLines', editor + ' && !isInDiffEditor && isWorkspaceTrusted && gitOpenRepositoryCount > 0 && quickDiffDecorationCount > 0'],
  ['ctrl+alt+z', 'rocketbrain.desktop.git', versionControl + ' && sideBarFocus && !inputFocus && rocketbrain.git.hasChanges', 'rollback'],
  // The key of the tool window puts the focus into the tree of changes and ticks nothing (orig-dg/pages-0494); Ctrl+K is Commit….
  ['alt+0', 'rocketbrain.gitCommit.focus', versionControl],
  ['ctrl+d', 'rocketbrain.desktop.showSelectedChange', versionControl + ' && focusedView == workbench.scm && listFocus && !inputFocus'],
  ['ctrl+d', 'compareSelected', workspace + ' && explorerViewletFocus && listFocus && listMultiSelection && !inputFocus'],
  ['ctrl+d', 'rocketbrain.project.compareSelected', javaWorkspace + ' && focusedView == rocketbrain.project && listFocus && listMultiSelection && !inputFocus'],
  // With one file or directory the same key asks what to compare it with: the action is one, Compare With… or Compare Files.
  ['ctrl+d', 'rocketbrain.project.compareWith', javaWorkspace + ' && focusedView == rocketbrain.project && listFocus && !listMultiSelection && !inputFocus && (rocketbrain.project.directorySelected || rocketbrain.project.fileSelected)'],
  ['ctrl+alt+shift+down', 'workbench.action.editor.nextChange', editor + ' && !isInDiffEditor && quickDiffDecorationCount != 0'],
  ['ctrl+alt+shift+up', 'workbench.action.editor.previousChange', editor + ' && !isInDiffEditor && quickDiffDecorationCount != 0'],
  ['f7', 'rocketbrain.desktop.compareNext', diffEditor],
  ['shift+f7', 'rocketbrain.desktop.comparePrevious', diffEditor],
  ['f4', 'rocketbrain.desktop.compareSource', diffEditor],
  // Compare Next File and Compare Previous File of a comparison with a list of files behind it (Commit, Log, Shelf, Stash).
  ['alt+shift+right', 'rocketbrain.vcs.compareNextFile', diffEditor + ' && rocketbrain.vcs.compareNext'],
  ['alt+shift+left', 'rocketbrain.vcs.comparePreviousFile', diffEditor + ' && rocketbrain.vcs.comparePrevious'],
  ['ctrl+alt+r', 'diffEditor.revert', diffEditor + ' && diffEditorModifiedWritable && !editorReadonly'],
  ['ctrl+alt+a', 'rocketbrain.desktop.acceptRightDiff', diffEditor],
  ['ctrl+shift+d', 'rocketbrain.desktop.compareOptions', diffEditor],
  ['ctrl+shift+tab', 'workbench.action.compareEditor.focusOtherSide', diffEditor],
  // Close Diff Editor of both keymaps, for a comparison that a tool window opened: Escape closes its tab and the tool window
  // has the focus again. What Escape ends in the editor itself and a notification come first. The hover is gone before the key
  // is resolved, and rocketbrain.hoverOnKey tells that it was on show.
  ['escape', 'rocketbrain.desktop.closeToolDiff', diffEditor + ' && rocketbrain.diffFromTool && !findWidgetVisible && !parameterHintsVisible && !editorHasSelection && !editorHasMultipleSelections && !inSnippetMode && !referenceSearchVisible && !codeActionMenuVisible && !breakpointWidgetVisible && !notificationToastsVisible && !notificationCenterVisible && !editorPartModal && !rocketbrain.usagesHighlighted && !editorHoverVisible && !messageVisible && !rocketbrain.hoverOnKey'],
  // Keys recorded from IntelliJ IDEA and DataGrip 2026.3 on 2026-12-10 (docs/original-keymap-20261210.md).
  ['alt+1', 'rocketbrain.desktop.focusDatabaseTool', workspace + ' && rocketbrain.workspaceMode == datagrip'],
  ['ctrl+n', 'rocketbrain.desktop.searchEverywhereDialog', databaseWorkspace, { tab: 'database' }],
  ['ctrl+alt+shift+e', 'rocketbrain.desktop.searchEverywhereDialog', workspace, { tab: 'text' }],
  ['alt+\\', 'rocketbrain.desktop.showCollapsedMainMenu', '!inQuickOpen && !inQuickInput'],
  ['ctrl+=', 'editor.unfold', editor],
  ['ctrl+-', 'editor.fold', editor],
  ['ctrl+shift+=', 'editor.unfoldAll', editor],
  ['ctrl+shift+-', 'editor.foldAll', editor],
  ['ctrl+alt+=', 'editor.unfoldRecursively', editor],
  ['ctrl+alt+-', 'editor.foldRecursively', editor],
  ['ctrl+shift+.', 'editor.fold', editor],
  ['ctrl+numpad_divide', 'editor.action.commentLine', editable],
  ['ctrl+shift+numpad_divide', 'editor.action.blockComment', editable],
  ['numpad_add', 'list.expand', toolTree],
  ['numpad_subtract', 'list.collapse', toolTree],
  // Fully Expand Tree Node in both originals' keymaps; IntelliJ IDEA opened a folder and the package below it with one press.
  ['numpad_multiply', 'rocketbrain.desktop.tree.expandFully', toolTree],
  ['alt+backspace', 'undo', editable],
  ['alt+shift+backspace', 'redo', editable],
  ['insert', 'editor.action.toggleOvertypeInsertMode', editable],
  ['ctrl+shift+insert', 'rocketbrain.editor.pasteFromHistory', editable],
  ['ctrl+j', 'rocketbrain.liveTemplates.insert', databaseSqlEditor + ' && !editorReadonly'],
  ['ctrl+alt+j', 'rocketbrain.liveTemplates.surround', editable],
  ['alt+f3', 'actions.find', editorFocus],
  ['ctrl+l', 'editor.action.nextMatchFindAction', editorFocus],
  ['ctrl+shift+l', 'editor.action.previousMatchFindAction', editorFocus],
  ['contextmenu', 'editor.action.showContextMenu', editorFocus],
  ["ctrl+shift+'", 'rocketbrain.desktop.toggleMaximizedPanel', bottomToolFocus + ' && !inQuickInput'],
  ["ctrl+shift+'", 'rocketbrain.desktop.toggleMaximizedAuxiliaryBar', 'auxiliaryBarFocus && !inQuickInput'],
  ["ctrl+shift+'", 'rocketbrain.desktop.toggleMaximizedSideBar', 'sideBarFocus && !inQuickInput'],
  // The tabs of the active tool window (Window > Active Tool Window). The terminal has keys of its own.
  ...[['alt+right', 'nextTab', 'tabs > 1'], ['alt+left', 'previousTab', 'tabs > 1'], ['alt+down', 'tabList', 'tabs > 0'], ['ctrl+shift+f4', 'closeTab', 'closable > 0']]
    .map(([key, command, tabs]) => [key, 'rocketbrain.desktop.tool.' + command, '!inQuickOpen && !inQuickInput && !inputFocus && !editorTextFocus && !terminalFocus && rocketbrain.tool.' + tabs]),
  // From the editor, Close Active Tab and Hide Active Tool Window act on the tool window that was active last, while it is
  // shown (IntelliJ IDEA 2026.3, _local/qa-0343/observed.md). The editor's own popups keep Shift+Escape.
  ['ctrl+shift+f4', 'rocketbrain.desktop.tool.closeTab', editorInput + ' && rocketbrain.tool.last'],
  ['shift+escape', 'rocketbrain.desktop.hideActiveToolWindow', editor + ' && !findWidgetVisible && !parameterHintsVisible && !referenceSearchVisible && !inSnippetMode && rocketbrain.tool.last'],
  ['alt+q', 'rocketbrain.desktop.contextInfo', editor + ' && rocketbrain.workspaceMode == intellij'],
  // Cyclic Expand Word is in the DataGrip keymap too; Alt+/ expanded a word in a DataGrip console (docs/desktop-04320-cyclic-expand-word-datagrip.md).
  ['alt+/', 'rocketbrain.desktop.expandWord', editable + ' && (rocketbrain.workspaceMode == intellij || rocketbrain.workspaceMode == datagrip)'],
  ['alt+shift+/', 'rocketbrain.desktop.expandWordBackward', editable + ' && (rocketbrain.workspaceMode == intellij || rocketbrain.workspaceMode == datagrip)'],
  // Original keys that reach a Code OSS action.
  ['ctrl+shift+f4', 'workbench.action.terminal.kill', 'terminalFocus && !inQuickInput'],
  ['ctrl+j', 'rocketbrain.liveTemplates.insert', editable + ' && rocketbrain.workspaceMode == intellij'],
  ['shift+alt+\\', 'editor.action.inlineSuggest.trigger', editable],
  ['alt+]', 'editor.action.inlineSuggest.showNext', editable + ' && inlineSuggestionVisible'],
  ['alt+[', 'editor.action.inlineSuggest.showPrevious', editable + ' && inlineSuggestionVisible'],
  ['shift+alt+]', 'editor.emmet.action.nextEditPoint', editable],
  ['shift+alt+[', 'editor.emmet.action.prevEditPoint', editable],
  ['ctrl+shift+`', 'rocketbrain.desktop.git', '!inQuickOpen && !inQuickInput && isWorkspaceTrusted && gitOpenRepositoryCount > 0', 'branches'],
  ['ctrl+alt+e', 'toggleFindInSelection', 'editorFocus && (findInputFocussed || replaceInputFocussed)'],
  ['shift+alt+r', 'testing.reRunLastRun', javaWorkspace],
  ['ctrl+shift+;', 'rocketbrain.java.testRunner.recent', javaWorkspace + ' && !inQuickInput'],
  ['alt+shift+=', 'workbench.action.zoomIn', ''],
  ['alt+shift+-', 'workbench.action.zoomOut', ''],
  ['alt+shift+0', 'workbench.action.zoomReset', '']
];

// The keys the original terminals leave to the IDE, recorded in IntelliJ IDEA and DataGrip 2026.3 on 2026-12-12
// (docs/desktop-02220-problems-toolbar-and-terminal-keys.md). Escape, Ctrl+E, Ctrl+Shift+E and Alt+2 go to the shell in
// both; in DataGrip so do Alt+1 (Database Explorer), Alt+8 and Ctrl+N. Alt+F12, Ctrl+Tab and Ctrl+Shift+F12 already reach the
// IDE from the terminal. Shift Shift was not pressed there: both keymaps have Search Everywhere on a double press of the
// modifier, which is no shortcut a terminal takes, and a shell gets nothing from Shift alone.
const terminalIdeKeys = {
  intellij: ['alt+0', 'alt+1', 'alt+3', 'alt+4', 'alt+5', 'alt+6', 'alt+7', 'alt+8', 'alt+9',
    'ctrl+shift+a', 'ctrl+n', 'ctrl+shift+n', 'ctrl+shift+f', 'ctrl+alt+s', 'shift shift'],
  datagrip: ['alt+0', 'alt+3', 'alt+4', 'alt+5', 'alt+6', 'alt+7', 'alt+9', 'ctrl+shift+a', 'ctrl+shift+n', 'ctrl+shift+f', 'ctrl+alt+s', 'shift shift'],
};
// Each workspace binding of those keys gets a twin for a focused terminal, in the modes whose terminal hands the key over.
const terminalIdeBindings = [];
for (const binding of [...newBindings]) {
  const [key, command, when, ...rest] = binding;
  if (!when.includes(workspace)) continue;
  const modes = ['intellij', 'datagrip'].filter(mode => !/rocketbrain\.workspaceMode == (intellij|datagrip)/.test(when) ||
    when.includes('rocketbrain.workspaceMode == ' + mode)).filter(mode => terminalIdeKeys[mode].includes(key));
  if (!modes.length) continue;
  const terminal = when.replace(workspace, '!inQuickOpen && terminalFocus') +
    (modes.length === 1 && !when.includes('rocketbrain.workspaceMode == ') ? ' && rocketbrain.workspaceMode == ' + modes[0] : '');
  terminalIdeBindings.push([key, command, terminal, ...rest]);
}
// Send Esc+CR on Shift+Enter (Advanced Settings). PowerShell has the key itself, for a line below without running anything.
terminalIdeBindings.push(['shift+enter', 'workbench.action.terminal.sendSequence', '!inQuickOpen && terminalFocus && config.rocketbrain.terminal.shiftEnterSendsEscape && terminalShellType != pwsh', { text: '\u001b\r' }]);
// Shift+Escape hides the terminal as it hides other bottom tool windows.
terminalIdeBindings.push(['shift+escape', 'workbench.action.closePanel', '!inQuickOpen && terminalFocus']);
newBindings.push(...terminalIdeBindings);
// The key of a tool window hides the window that has the focus, also from one of its text fields.
const toolWindowViews = {
  'alt+0': 'rocketbrain.gitCommit', 'alt+2': 'rocketbrain.bookmarks.view',
  'alt+1': { intellij: 'rocketbrain.project', datagrip: 'rocketbrain.databases' }, 'alt+3': { intellij: 'rocketbrain.java.findResults', datagrip: 'rocketbrain.java.findResults' },
  'alt+4': { intellij: 'rocketbrain.java.runTool', datagrip: 'rocketbrain.dbFiles' }, 'alt+5': 'rocketbrain.java.debugTool', 'alt+6': 'workbench.panel.markers.view', 'alt+7': 'outline',
  'alt+8': { intellij: 'rocketbrain.java.servicesTool', datagrip: 'rocketbrain.results' }, 'alt+9': 'rocketbrain.gitLog'
};
// The page of Database Output is a webview laid over the bottom part. With the focus in it no view of Code OSS has the focus.
const toolWindowFocus = view => view !== 'rocketbrain.results' ? `focusedView == ${view}` : '(focusedView == rocketbrain.results || ' +
  'rocketbrain.panelWebviewFocus && (activePanel == workbench.view.extension.rocketbrain-query-panel || activePanel == workbench.view.extension.rocketbrain-db-services-panel))';
for (const binding of [...newBindings]) {
  const [key, , when] = binding, views = toolWindowViews[key];
  if (!views || !when.startsWith(workspace)) continue;
  const view = typeof views === 'string' ? views : views[when.includes(databaseMode) ? 'datagrip' : 'intellij'];
  binding[2] = when.replace(workspace, workspace + (view === 'rocketbrain.results' ? ` && !${toolWindowFocus(view)}` : ` && focusedView != ${view}`));
  newBindings.push([key, 'rocketbrain.desktop.hideActiveToolWindow', when.replace(workspace, `!inQuickOpen && !terminalFocus && !editorTextFocus && ${toolWindowFocus(view)}`)]);
}
// The terminal hands a key to the workbench only when its command is listed in terminal.integrated.commandsToSkipShell.
const terminalIdeCommands = [...new Set(terminalIdeBindings.map(([, command]) => command))];

function expression(registry, parser, conditions) {
  return `(() => {
    const nativeCommands = new Set(${JSON.stringify(sharedNativeCommands)});
    const nativeInputPatterns = ${JSON.stringify(sharedInputCommandPatterns)}.map(pattern => new RegExp(pattern));
    const extensionCommands = new Set(${JSON.stringify(sharedExtensionCommands)});
    const wordNavigationOverrides = new Set(['cursorWordStartLeft', 'cursorWordStartLeftSelect']);
    // These editor-only routes must outrank the native key at the same chord.
    // The Java completion cycle also outranks the native suggestion-widget route (190).
    // So does Ctrl+Insert for a selection in the terminal, a key the copy of the editor has everywhere.
    const clipboardHistoryOverrides = new Set(['rocketbrain.editor.copyWithHistory',
      'rocketbrain.editor.cutWithHistory', 'workbench.action.terminal.copyAndClearSelection']);
    // These take a key from the open list of suggestions, whose own keys count 190.
    const listOverrides = new Set(['rocketbrain.java.invokeBasicCompletion', 'rocketbrain.sql.widerCompletion', 'rocketbrain.desktop.chooseWithDot']);
    const projectTreeOverrides = new Set(['rocketbrain.project.openSelected',
      'rocketbrain.project.openInRightSplit', 'rocketbrain.project.preview',
      'rocketbrain.project.openSpecial', 'rocketbrain.project.openSpecialRight',
      'rocketbrain.project.previewSpecial', 'rocketbrain.project.previousView',
      'rocketbrain.project.nextView', 'rocketbrain.desktop.showProjectViewList',
      'rocketbrain.project.newSpecial', 'rocketbrain.project.newItem',
      'rocketbrain.project.renameSpecialConsole', 'rocketbrain.project.deleteSpecialConsole',
      'rocketbrain.project.rename', 'rocketbrain.project.delete', 'rocketbrain.project.moveSelected', 'rocketbrain.project.copySelected',
      'rocketbrain.project.cutFiles', 'rocketbrain.project.copyFiles', 'rocketbrain.project.pasteFiles', 'rocketbrain.project.openPathPopup',
      'rocketbrain.project.findInFiles', 'rocketbrain.project.replaceInFiles']);
    const databaseAndProjectOverrides = new Set(['rocketbrain.java.gradle.unlinkProject',
      'rocketbrain.db.explorer.removeSource',
      'rocketbrain.db.explorer.openSelectedDefaultConsole', 'rocketbrain.db.explorer.diagram',
      'rocketbrain.db.explorer.diagramPopup', 'rocketbrain.db.files.newConsole',
      'rocketbrain.db.files.renameConsole', 'rocketbrain.db.files.duplicateConsole',
      'rocketbrain.db.files.deleteConsole', 'rocketbrain.db.files.deleteConsoles', 'rocketbrain.db.files.moveConsole', 'rocketbrain.db.files.preview',
      'rocketbrain.db.files.copyPath', 'rocketbrain.db.files.copyReference', 'rocketbrain.desktop.nextProjectWindow',
      'rocketbrain.desktop.previousProjectWindow', 'rocketbrain.desktop.dataSourcesDialog',
      'rocketbrain.desktop.importDataSourceFromClipboard', 'rocketbrain.db.explorer.copyDataSource']);
    const completionAlias = ${parser}('ctrl+i');
    const nativeKeyExclusions = ${JSON.stringify(nativeKeyExclusions)}.map(([command, key]) => ({ excluded: command, key: ${parser}(key) }));
    const desktopBindings = ${registry}.filter(item => {
      const command = item.command;
      if (!command) return false;
      if (item.extensionId) {
        return item.extensionId === ${JSON.stringify(extensionId)} && extensionCommands.has(command) &&
          !item.when?.serialize().includes('rocketbrain.keyboardProfile.enabled');
      }
      if ((command === 'editor.action.triggerSuggest' || command === 'toggleSuggestionDetails') &&
          item.keybinding?.equals(completionAlias)) return false;
      if (nativeKeyExclusions.some(({ excluded, key }) => excluded === command && key && item.keybinding?.equals(key))) return false;
      return nativeCommands.has(command) || nativeInputPatterns.some(pattern => pattern.test(command));
    });
    // Rows with names, not lists: the names keep the arguments of a command apart from its texts for the type check of the source build.
    for (const { key, command, when, commandArgs } of ${JSON.stringify(newBindings.map(([key, command, when, commandArgs]) => ({ key, command, when, commandArgs })))}) {
      const keybinding = ${parser}(key);
      if (keybinding) desktopBindings.push({
        keybinding, command, when: ${conditions}(when), commandArgs,
        extensionId: null, isBuiltinExtension: false,
        weight1: wordNavigationOverrides.has(command) || clipboardHistoryOverrides.has(command) ||
          projectTreeOverrides.has(command) || databaseAndProjectOverrides.has(command) || /^rocketbrain\\.(?:db\\.(?:tree|server)|desktop\\.smart)\\./.test(command) ? 101 :
          listOverrides.has(command) ? 191 : 0, weight2: 0
      });
    }
    return desktopBindings;
  })()`;
}

function patchKeyboardDefaults(source, { compiled = false } = {}) {
  const anchor = compiled ? compiledAnchor : sourceAnchor;
  const index = source.indexOf(anchor);
  if (index < 0 || source.lastIndexOf(anchor) !== index) {
    throw new Error('The default keybinding resolver insertion point was not unique.');
  }
  const defaults = compiled
    ? expression('Ut.getDefaultKeybindings()', 'q0.parseKeybinding', 'D.deserialize')
    : expression('KeybindingsRegistry.getDefaultKeybindings()', 'KeybindingParser.parseKeybinding', 'ContextKeyExpr.deserialize');
  // Menu rows show the shortcut the original shows (rocketbrainTitlebarMenu.ts, mainMenuSpecKeys). The lookup is
  // replaced once per service, when it first builds its resolver; key presses still go through the resolver.
  const menuKeyLookup = `(Object.prototype.hasOwnProperty.call(this, 'lookupKeybinding') || (lookup => {
      this.lookupKeybinding = (commandId, context, enforceContextCheck) => {
        const key = enforceContextCheck ? undefined : Reflect.get(globalThis, 'rocketbrainMenuKeys')?.get(commandId);
        const own = key ? undefined : lookup.call(this, commandId, context, enforceContextCheck);
        // An empty key is a row the original shows without a shortcut; a double press such as Shift Shift still shows.
        return key ? this.resolveUserBinding(key)[0] ?? lookup.call(this, commandId, context, enforceContextCheck)
          : key === '' && !/^(\\w+) \\1$/.test(own?.getLabel?.() ?? '') ? undefined : own;
      };
    })(this.lookupKeybinding), ${defaults})`;
  const replacement = `this._resolveKeybindingItems(${menuKeyLookup}, ${compiled ? '!0' : 'true'})`;
  return source.slice(0, index) + replacement + source.slice(index + anchor.length);
}

module.exports = { sourcePath, sourceSha256, patchKeyboardDefaults, newBindings, sharedNativeCommands, sharedInputCommandPatterns, nativeKeyExclusions,
  terminalIdeCommands };
