'use strict';

const sourcePath = 'src/vs/workbench/services/keybinding/browser/keybindingService.ts';
const sourceSha256 = 'e428222441df0984e96866d883049d3ebdce4f2ca8ef939810511eac86781b6e';
const sourceAnchor = 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
const compiledAnchor = 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)';
const extensionId = 'rocketbrain-local.rocketbrain';

// Retain input behavior shared by editors, dialogs, suggestion lists, and terminals.
// Workspace or product actions are defined explicitly below.
const sharedNativeCommands = [
  'acceptSelectedSuggestion', 'acceptAlternativeSelectedSuggestion',
  'selectNextSuggestion', 'selectPrevSuggestion', 'selectFirstSuggestion', 'selectLastSuggestion',
  'selectNextPageSuggestion', 'selectPrevPageSuggestion', 'hideSuggestWidget', 'toggleSuggestionDetails',
  'leaveSnippet', 'jumpToNextSnippetPlaceholder', 'jumpToPrevSnippetPlaceholder',
  'acceptRenameInput', 'acceptRenameInputWithPreview', 'cancelRenameInput',
  'acceptSelectedCodeAction', 'hideCodeActionWidget', 'selectNextCodeAction', 'selectPrevCodeAction',
  'closeReferenceSearch', 'revealReference', 'goToNextReference', 'goToPreviousReference',
  'editor.action.clipboardCopyAction', 'editor.action.clipboardCutAction',
  'editor.action.clipboardPasteAction', 'editor.action.selectAll', 'editor.action.triggerSuggest',
  'editor.action.showContextMenu',
  'editor.action.accessibilityHelp', 'editor.action.toggleTabFocusMode', 'editor.action.indentLines',
  'editor.action.outdentLines',
  'deleteLeft', 'deleteRight', 'deleteAllLeft', 'deleteAllRight', 'deleteInsideWord',
  'deleteWordLeft', 'deleteWordRight', 'deleteWordStartLeft', 'deleteWordEndRight',
  'tab', 'outdent', 'undo', 'expandLineSelection', 'cancelSelection', 'removeSecondaryCursors',
  'closeFindWidget', 'editor.action.nextMatchFindAction', 'editor.action.previousMatchFindAction',
  'editor.action.nextSelectionMatchFindAction', 'editor.action.previousSelectionMatchFindAction',
  'editor.action.fontZoomIn', 'editor.action.fontZoomOut', 'editor.action.fontZoomReset',
  'workbench.action.closeQuickOpen', 'workbench.action.acceptSelectedQuickOpenItem',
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
  'workbench.action.zoomIn', 'workbench.action.zoomOut', 'workbench.action.zoomReset',
  'workbench.action.quickOpenPreviousRecentlyUsedEditorInGroup',
  'workbench.action.quickOpenLeastRecentlyUsedEditorInGroup',
  'workbench.action.quickOpenNavigateNextInEditorPicker',
  'workbench.action.quickOpenNavigatePreviousInEditorPicker',
  'workbench.action.quit'
];

const sharedInputCommandPatterns = [
  '^cursor(?:Left|Right|Up|Down|Home|End|Top|Bottom|ColumnSelect|Word|Page|Line|Move)',
  '^list[.](?:focus|select|toggleSelection|expand|collapse|close|clear|find|scroll|triggerTypeNavigation|toggleFindMode)',
  '^menu[.](?:focus|select|cancel)',
  '^dialog[.](?:accept|close)'
];

const sharedExtensionCommands = [
  'rocketbrain.runQuery', 'rocketbrain.jpa.console.run', 'rocketbrain.duckdb.run',
  'rocketbrain.sqlite.run', 'rocketbrain.jdbc.run',
  'rocketbrain.searchEverywhere', 'rocketbrain.recentFiles',
  'editor.action.rename', 'editor.action.quickFix'
];

const workspace = '!inQuickOpen && !terminalFocus && (!inputFocus || editorTextFocus)';
const editor = 'editorTextFocus && !inQuickOpen && !suggestWidgetVisible && !renameInputVisible';
const editable = editor + ' && !editorReadonly';
const javaWorkspace = workspace + ' && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && workspaceFolderCount > 0';
const editorJava = editor + ' && rocketbrain.workspaceMode == intellij && resourceScheme == file && (editorLangId == java || editorLangId == kotlin)';
const stopped = workspace + ' && debugState == stopped';

// Use familiar Windows IDE chords only for actions the Desktop build already implements.
const newBindings = [
  ['ctrl+s', 'workbench.action.files.saveAll', workspace],
  ['ctrl+shift+z', 'redo', editor],
  ['alt+f4', 'workbench.action.closeWindow', ''],
  ['ctrl+f4', 'workbench.action.closeActiveEditor', workspace],
  ['ctrl+alt+s', 'workbench.action.openSettings', workspace],
  ['ctrl+shift+n', 'workbench.action.quickOpen', workspace],
  ['ctrl+n', 'workbench.action.showAllSymbols', javaWorkspace],
  ['ctrl+f', 'actions.find', editor],
  ['ctrl+r', 'editor.action.startFindReplaceAction', editable],
  ['ctrl+shift+f', 'workbench.action.findInFiles', workspace],
  ['ctrl+shift+r', 'workbench.action.replaceInFiles', workspace],
  ['ctrl+g', 'workbench.action.gotoLine', editor],
  ['ctrl+d', 'editor.action.copyLinesDownAction', editable],
  ['ctrl+y', 'editor.action.deleteLines', editable],
  ['ctrl+w', 'editor.action.smartSelect.expand', editor],
  ['ctrl+shift+w', 'editor.action.smartSelect.shrink', editor],
  ['ctrl+/', 'editor.action.commentLine', editable],
  ['ctrl+shift+/', 'editor.action.blockComment', editable],
  ['ctrl+alt+l', 'editor.action.formatDocument', editable + ' && editorHasDocumentFormattingProvider'],
  ['ctrl+b', 'editor.action.revealDefinition', editor + ' && editorHasDefinitionProvider'],
  ['ctrl+p', 'editor.action.triggerParameterHints', editor + ' && editorHasSignatureHelpProvider'],
  ['alt+f7', 'rocketbrain.java.findUsages', editorJava + ' && isWorkspaceTrusted'],
  ['alt+f7', 'editor.action.referenceSearch.trigger', editor + ' && editorHasReferenceProvider && !(editorLangId == java || editorLangId == kotlin)'],
  ['ctrl+alt+left', 'workbench.action.navigateBack', workspace],
  ['ctrl+alt+right', 'workbench.action.navigateForward', workspace],
  ['alt+left', 'workbench.action.previousEditor', workspace],
  ['alt+right', 'workbench.action.nextEditor', workspace],
  ['f2', 'editor.action.marker.nextInFiles', editor],
  ['shift+f2', 'editor.action.marker.prevInFiles', editor],
  ['alt+1', 'rocketbrain.project.focus', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+1', 'rocketbrain.databases.focus', workspace + ' && rocketbrain.workspaceMode == datagrip'],
  ['alt+4', 'workbench.debug.action.focusRepl', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+5', 'workbench.view.debug', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+6', 'workbench.actions.view.problems', workspace],
  ['alt+7', 'outline.focus', workspace + ' && rocketbrain.workspaceMode == intellij'],
  ['alt+8', 'rocketbrain.focusQueryResults', workspace + ' && rocketbrain.workspaceMode == datagrip'],
  ['alt+9', 'workbench.view.scm', workspace],
  ['alt+f12', 'workbench.action.terminal.toggleTerminal', '!inQuickOpen'],
  ['ctrl+f9', 'rocketbrain.java.workbench.build', javaWorkspace],
  ['shift+f10', 'rocketbrain.java.workbench.run', javaWorkspace + ' && !inDebugMode'],
  ['shift+f9', 'rocketbrain.java.workbench.debug', javaWorkspace + ' && !inDebugMode'],
  ['ctrl+f2', 'workbench.action.debug.stop', workspace + ' && inDebugMode'],
  ['ctrl+f8', 'editor.debug.action.toggleBreakpoint', editor + ' && debuggersAvailable'],
  ['f7', 'workbench.action.debug.stepInto', stopped],
  ['f8', 'workbench.action.debug.stepOver', stopped],
  ['shift+f8', 'workbench.action.debug.stepOut', stopped],
  ['f9', 'workbench.action.debug.continue', stopped]
];

function expression(registry, parser, conditions) {
  return `(() => {
    const nativeCommands = new Set(${JSON.stringify(sharedNativeCommands)});
    const nativeInputPatterns = ${JSON.stringify(sharedInputCommandPatterns)}.map(pattern => new RegExp(pattern));
    const extensionCommands = new Set(${JSON.stringify(sharedExtensionCommands)});
    const desktopBindings = ${registry}.filter(item => {
      const command = item.command;
      if (!command) return false;
      if (item.extensionId) {
        return item.extensionId === ${JSON.stringify(extensionId)} && extensionCommands.has(command) &&
          !item.when?.serialize().includes('rocketbrain.keyboardProfile.enabled');
      }
      return nativeCommands.has(command) || nativeInputPatterns.some(pattern => pattern.test(command));
    });
    for (const [key, command, when] of ${JSON.stringify(newBindings)}) {
      const keybinding = ${parser}(key);
      if (keybinding) desktopBindings.push({
        keybinding, command, when: ${conditions}(when), commandArgs: undefined,
        extensionId: null, isBuiltinExtension: false, weight1: 0, weight2: 0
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
  const replacement = `this._resolveKeybindingItems(${defaults}, ${compiled ? '!0' : 'true'})`;
  return source.slice(0, index) + replacement + source.slice(index + anchor.length);
}

module.exports = { sourcePath, sourceSha256, patchKeyboardDefaults };
