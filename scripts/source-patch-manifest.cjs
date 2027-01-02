// Record and recheck every source file changed by the pinned Code OSS patch.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const [mode, checkoutArg] = process.argv.slice(2);
if (!['--apply', '--verify'].includes(mode) || !checkoutArg) {
  console.error('Usage: node scripts/source-patch-manifest.cjs <--apply|--verify> <Code OSS checkout>');
  process.exit(2);
}

const repository = path.resolve(__dirname, '..');
const checkout = path.resolve(checkoutArg);
const manifestPath = path.join(checkout, '.rocketbrain-source-patch.json');
const patchPath = path.join(repository, 'desktop/patch-workbench.cjs');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const tracked = [
  'build/gulpfile.extensions.ts',
  'build/gulpfile.vscode.ts',
  'src/vs/base/browser/ui/list/listWidget.ts',
  'src/vs/base/browser/ui/menu/menu.ts',
  'src/vs/base/browser/ui/menu/menubar.ts',
  'src/vs/base/browser/ui/tree/asyncDataTree.ts',
  'src/vs/base/common/keybindingLabels.ts',
  'src/vs/editor/browser/controller/mouseHandler.ts',
  'src/vs/editor/browser/view/viewController.ts',
  'src/vs/editor/browser/viewParts/overviewRuler/decorationsOverviewRuler.ts',
  'src/vs/editor/browser/viewParts/viewLines/viewLines.ts',
  'src/vs/editor/browser/widget/codeEditor/codeEditorWidget.ts',
  'src/vs/editor/common/model/indentationGuesser.ts',
  'src/vs/editor/common/model/pieceTreeTextBuffer/pieceTreeTextBuffer.ts',
  'src/vs/editor/common/model/textModel.ts',
  'src/vs/editor/common/model/textModelStringEdit.ts',
  'src/vs/editor/common/services/modelService.ts',
  'src/vs/editor/common/viewModel/monospaceLineBreaksComputer.ts',
  'src/vs/editor/common/viewModel/viewModelImpl.ts',
  'src/vs/editor/common/viewModel/viewModelLines.ts',
  'src/vs/editor/contrib/folding/browser/folding.ts',
  'src/vs/editor/contrib/folding/browser/foldingDecorations.ts',
  'src/vs/editor/contrib/folding/browser/foldingModel.ts',
  'src/vs/editor/contrib/gotoSymbol/browser/goToCommands.ts',
  'src/vs/editor/contrib/gotoSymbol/browser/link/clickLinkGesture.ts',
  'src/vs/editor/contrib/gotoSymbol/browser/link/goToDefinitionAtPosition.ts',
  'src/vs/editor/contrib/parameterHints/browser/parameterHintsModel.ts',
  'src/vs/editor/contrib/parameterHints/browser/parameterHintsWidget.ts',
  'src/vs/editor/contrib/suggest/browser/completionModel.ts',
  'src/vs/editor/contrib/suggest/browser/suggest.ts',
  'src/vs/editor/contrib/suggest/browser/suggestCommitCharacters.ts',
  'src/vs/editor/contrib/suggest/browser/suggestController.ts',
  'src/vs/editor/contrib/suggest/browser/suggestModel.ts',
  'src/vs/editor/contrib/suggest/browser/suggestWidget.ts',
  'src/vs/editor/contrib/suggest/browser/suggestWidgetDetails.ts',
  'src/vs/editor/contrib/suggest/browser/suggestWidgetRenderer.ts',
  'src/vs/editor/contrib/wordOperations/browser/wordOperations.ts',
  'src/vs/editor/contrib/smartSelect/browser/wordSelections.ts',
  'src/vs/workbench/browser/parts/editor/breadcrumbsControl.ts',
  'src/vs/platform/actions/common/actions.ts',
  'src/vs/platform/contextview/browser/contextMenuHandler.ts',
  'src/vs/platform/undoRedo/common/undoRedoService.ts',
  'src/vs/workbench/api/browser/mainThreadBulkEdits.ts',
  'src/vs/workbench/api/common/extHostDecorations.ts',
  'src/vs/workbench/browser/actions/listCommands.ts',
  'src/vs/editor/browser/viewParts/whitespace/whitespace.ts',
  'src/vs/editor/common/viewLayout/viewLineRenderer.ts',
  'src/vs/editor/common/viewModel/inlineDecorations.ts',
  'src/vs/editor/common/cursor/cursorTypeEditOperations.ts',
  'src/vs/workbench/browser/actions/workspaceCommands.ts',
  'src/vs/workbench/browser/parts/editor/editor.ts',
  'src/vs/workbench/services/views/browser/viewDescriptorService.ts',
  'src/vs/workbench/services/views/browser/viewsService.ts',
  'src/vs/workbench/browser/parts/views/viewPaneContainer.ts',
  'src/vs/editor/contrib/hover/browser/markerHoverParticipant.ts',
  'src/vs/editor/common/services/markerDecorationsService.ts',
  'src/vs/workbench/browser/parts/editor/editorGroupView.ts',
  'src/vs/workbench/browser/parts/editor/editorHeaderControl.ts',
  'src/vs/workbench/browser/parts/editor/editorStatus.ts',
  'src/vs/workbench/browser/parts/editor/editorTitleControl.ts',
  'src/vs/workbench/browser/parts/editor/editorsObserver.ts',
  'src/vs/workbench/browser/parts/editor/multiEditorTabsControl.ts',
  'src/vs/workbench/browser/parts/editor/textDiffEditor.ts',
  'src/vs/workbench/browser/parts/titlebar/titlebarPart.ts',
  'src/vs/workbench/browser/parts/views/treeView.ts',
  'src/vs/workbench/common/editor/editorGroupModel.ts',
  'src/vs/workbench/common/editor/textResourceEditorInput.ts',
  'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
  'src/vs/workbench/contrib/codeEditor/browser/editorLineNumberMenu.ts',
  'src/vs/workbench/contrib/codeEditor/browser/saveParticipants.ts',
  'src/vs/workbench/contrib/codeEditor/browser/toggleWordWrap.ts',
  'src/vs/workbench/contrib/debug/browser/breakpointEditorContribution.ts',
  'src/vs/workbench/contrib/debug/browser/breakpointWidget.ts',
  'src/vs/workbench/contrib/debug/browser/debugService.ts',
  'src/vs/workbench/contrib/debug/browser/debugEditorContribution.ts',
  'src/vs/workbench/contrib/debug/common/debugModel.ts',
  'src/vs/workbench/contrib/debug/browser/debugEditorActions.ts',
  'src/vs/workbench/contrib/markers/browser/markersModel.ts',
  'src/vs/workbench/contrib/markers/browser/markersTreeViewer.ts',
  'src/vs/workbench/contrib/markers/browser/markersView.ts',
  'src/vs/workbench/contrib/terminal/browser/terminalInstance.ts',
  'src/vs/workbench/contrib/terminal/browser/terminalProcessManager.ts',
  'src/vs/workbench/contrib/terminal/browser/terminalService.ts',
  'src/vs/workbench/contrib/webview/browser/pre/index.html',
  'src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.contribution.ts',
  'src/vs/workbench/electron-browser/desktop.contribution.ts',
  'src/vs/workbench/electron-browser/parts/titlebar/titlebarPart.ts',
  'src/vs/workbench/electron-browser/window.ts',
  'src/vs/workbench/services/auxiliaryWindow/browser/auxiliaryWindowService.ts',
  'src/vs/workbench/services/editor/common/customEditorLabelService.ts',
  'src/vs/workbench/services/keybinding/browser/keybindingService.ts',
  'src/vs/workbench/services/textfile/common/textFileEditorModel.ts',
  'src/vs/workbench/services/textMate/browser/backgroundTokenization/textMateWorkerTokenizerController.ts',
  'src/vs/workbench/workbench.desktop.main.ts',
];
const added = [
  'rocketbrainTitlebar.ts', 'rocketbrainFileConflict.ts', 'rocketbrainFileTypes.ts',
  'rocketbrainDataSourceDialogState.ts',
  'rocketbrainConnectionTestFeedback.ts',
  'rocketbrainFirstRunFocus.ts',
  'rocketbrainTitlebarMenu.ts',
  'rocketbrainFilesHeader.ts',
  'rocketbrainSettingsCatalog.ts', 'rocketbrainProjectStructure.ts', 'rocketbrainSqlConsoleToolbar.ts',
  'rocketbrainToolWindowLayouts.ts', 'rocketbrainHomeRecentGroups.ts', 'rocketbrainHomeRecentIcons.ts',
  'rocketbrainCloneRepository.ts', 'rocketbrainFileActions.ts', 'rocketbrainEditorBanner.ts', 'rocketbrainCodeVision.ts', 'rocketbrainInlayHintsPage.ts', 'rocketbrainGitDialogs.ts', 'rocketbrainGitMenus.ts', 'rocketbrainGitWindow.ts', 'rocketbrainGitBranches.ts', 'rocketbrainAutoTests.ts', 'rocketbrainSyncChanges.ts', 'rocketbrainTabText.ts', 'rocketbrainBreakpointLook.ts', 'rocketbrainJavaCodeStyle.ts', 'rocketbrainDebugText.ts', 'rocketbrainConsoleFolds.ts', 'rocketbrainDebugConsole.ts', 'rocketbrainDebugViews.ts', 'rocketbrainDebugTree.ts', 'rocketbrainTestRunner.ts', 'rocketbrainDebugWindow.ts', 'rocketbrainDebugDialogs.ts', 'rocketbrainStackTrace.ts', 'rocketbrainDebugEditor.ts', 'rocketbrainDebugConnect.ts', 'rocketbrainInspectionProblems.ts', 'rocketbrainInspectionOptions.ts', 'rocketbrainInspectionsPage.ts', 'rocketbrainIntentionsPage.ts', 'rocketbrainIntentionFilter.ts', 'rocketbrainIntentionPopup.ts', 'rocketbrainRunWidget.ts', 'rocketbrainProjectDialogs.ts', 'rocketbrainDatabaseDialogs.ts', 'rocketbrainDataSourceFields.ts', 'rocketbrainSshConfigurations.ts', 'rocketbrainDataSourceNetwork.ts', 'rocketbrainTableEditor.ts', 'rocketbrainDataTransfer.ts', 'rocketbrainLocalHistory.ts', 'rocketbrainPreviewServices.ts', 'rocketbrainDiffRules.ts', 'rocketbrainCompareTab.ts', 'rocketbrainCompareTabConnect.ts', 'rocketbrainLocalHistoryConnect.ts', 'rocketbrainGitSelectionHistory.ts', 'rocketbrainGitEditors.ts', 'rocketbrainGitChanges.ts', 'rocketbrainGitChangelists.ts', 'rocketbrainGitShelf.ts', 'rocketbrainGitConflicts.ts', 'rocketbrainGitMerge.ts', 'rocketbrainIdeWindows.ts', 'rocketbrainPrintWindow.ts', 'rocketbrainMigrationMaps.ts', 'rocketbrainEmptyEditor.ts', 'rocketbrainTypeMigration.ts', 'rocketbrainFindWindow.ts', 'rocketbrainFindConnect.ts', 'rocketbrainDefinitionPopup.ts', 'rocketbrainTargetList.ts', 'rocketbrainBuildWindow.ts', 'rocketbrainHierarchyWindow.ts', 'rocketbrainStructureWindow.ts', 'rocketbrainTodoPattern.ts', 'rocketbrainNotificationFeed.ts', 'rocketbrainCoverageWindow.ts', 'rocketbrainCoverageConnect.ts', 'rocketbrainEndpointsWindow.ts', 'rocketbrainDatabaseChangesWindow.ts', 'rocketbrainServicesWindow.ts', 'rocketbrainDatabaseServices.ts', 'rocketbrainHttpResponses.ts', 'rocketbrainHttpViewer.ts', 'rocketbrainHttpToolbar.ts', 'rocketbrainHttpConnect.ts', 'rocketbrainMessagesWindow.ts', 'rocketbrainMarkupWindows.ts', 'rocketbrainMarkupConnect.ts', 'rocketbrainDependencyWindow.ts', 'rocketbrainDependencyConnect.ts', 'rocketbrainInspectionRuns.ts', 'rocketbrainInspectionResults.ts', 'rocketbrainInspectionConnect.ts', 'rocketbrainCodeTools.ts', 'rocketbrainStructureControls.ts', 'rocketbrainDownloadJdk.ts', 'rocketbrainProjectWizard.ts', 'rocketbrainFullTextSearch.ts', 'rocketbrainRefactoring.ts', 'rocketbrainLiveTemplates.ts', 'rocketbrainMacros.ts', 'rocketbrainExternalTools.ts', 'rocketbrainCsvFormats.ts', 'rocketbrainUserParameters.ts', 'rocketbrainKeymapPage.ts', 'rocketbrainJavaCompilerPage.ts', 'rocketbrainReaderMode.ts', 'rocketbrainRenderedComments.ts', 'rocketbrainToolWindowHalves.ts', 'rocketbrainToolWindowSizes.ts', 'rocketbrainToolWindowModes.ts', 'rocketbrainMenuSearch.ts', 'rocketbrainStatusWidgets.ts', 'rocketbrainRecentFiles.ts', 'rocketbrainMenuCommands.ts', 'rocketbrainJavaDocumentation.ts', 'rocketbrainDocumentation.ts', 'rocketbrainDatabaseExplorer.ts', 'rocketbrainDatabaseTreeMenu.ts', 'rocketbrainFilesMenu.ts', 'rocketbrainGitPage.ts', 'rocketbrainInspectionWidget.ts', 'rocketbrainImportHint.ts', 'rocketbrainUsagesPopup.ts', 'rocketbrainSchemaScope.ts', 'rocketbrainSearchEverywhere.ts', 'rocketbrainSmartKeysJava.ts', 'rocketbrainSmartKeysSql.ts', 'rocketbrainSmartKeys.ts', 'rocketbrainCompletionKeys.ts', 'rocketbrainAskWindows.ts', 'rocketbrainTreeKeys.ts', 'rocketbrainTreeSearch.ts', 'rocketbrainNavigationList.ts', 'rocketbrainCodeFolds.ts', 'rocketbrainEditKeys.ts', 'rocketbrainGutterMarks.ts', 'rocketbrainExitQuestion.ts', 'rocketbrainConsoleMarks.ts', 'rocketbrainAliasTable.ts', 'rocketbrainSqlField.ts', 'rocketbrainTreeUndo.ts', 'rocketbrainFileStep.ts', 'rocketbrainTrailingSpaces.ts', 'rocketbrainCaretStops.ts', 'rocketbrainEditorSettings.ts', 'rocketbrainSearchSources.ts', 'rocketbrainJavaBuildPages.ts', 'rocketbrainExternalDiff.ts', 'rocketbrainProblemsPreview.ts', 'rocketbrainEditorExtras.ts', 'rocketbrainAdvancedSettings.ts', 'rocketbrainMenusToolbars.ts',
  'rocketbrainQuickListsPage.ts', 'rocketbrainSettingsTree.ts', 'rocketbrainCodeStylePage.ts', 'rocketbrainActionsOnSavePage.ts', 'rocketbrainFontPage.ts', 'rocketbrainFileEncodingsPage.ts', 'rocketbrainCodeStyleLanguagePages.ts', 'rocketbrainNewElement.ts', 'rocketbrainFileTemplatesPage.ts', 'rocketbrainSqlCodeStylePage.ts', 'rocketbrainPostfixPage.ts', 'rocketbrainTemplateField.ts', 'rocketbrainRunConfigurations.ts', 'rocketbrainLiveTemplatesPage.ts', 'rocketbrainHttpProxyPage.ts', 'rocketbrainFileStatusColorsPage.ts', 'rocketbrainCommitPage.ts', 'rocketbrainIssueNavigationPage.ts', 'rocketbrainDatabaseMiscPages.ts', 'rocketbrainAppearancePages.ts', 'rocketbrainFileColors.ts', 'rocketbrainRecordedPages.ts', 'rocketbrainColorSchemeData.ts', 'rocketbrainColorSchemeSamples.ts', 'rocketbrainColorSchemePages.ts', 'rocketbrainSystemSettingsPages.ts', 'rocketbrainFormatSample.ts', 'rocketbrainFonts.ts',
  'rocketbrainTerminalEnvironment.ts',
].map(name => `src/vs/workbench/browser/${name}`);
const expected = new Map([
  ...tracked.map(name => [name, ' M']),
  ...added.map(name => [name, '??']),
  ['.rocketbrain-source-patch.json', '??'],
]);

function git(...args) {
  return execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8' }).trim();
}

function status() {
  return execFileSync('git', ['-C', checkout, 'status', '--porcelain=v1', '-z', '--untracked-files=all'], { encoding: 'utf8' })
    .split('\0').filter(Boolean).map(line => ({ code: line.slice(0, 2), name: line.slice(3) }));
}

function checkStatus(withManifest) {
  const entries = status();
  const expectedCount = tracked.length + added.length + (withManifest ? 1 : 0);
  if (entries.length !== expectedCount) throw new Error(`Unexpected Code OSS source status count: ${entries.length}, expected ${expectedCount}.`);
  for (const { code, name } of entries) {
    const wanted = expected.get(name);
    if (!wanted || (!withManifest && name === '.rocketbrain-source-patch.json') || wanted !== code) {
      throw new Error(`Unexpected Code OSS source status: ${code} ${name}`);
    }
  }
}

function pinnedBuildEdit(name, originalSha256, before, after) {
  const file = path.join(checkout, name);
  const original = fs.readFileSync(file);
  if (hash(original) !== originalSha256) throw new Error(`Unexpected pinned Code OSS build source: ${name}`);
  const text = original.toString('utf8');
  if (text.split(before).length !== 2) throw new Error(`Code OSS build patch anchor changed: ${name}`);
  return { file, content: text.replace(before, after) };
}

try {
  const lock = JSON.parse(fs.readFileSync(path.join(repository, 'desktop/windows-x64.json'), 'utf8'));
  const head = git('rev-parse', 'HEAD');
  if (head !== lock.source.codeOssCommit) throw new Error('The Code OSS source is not the pinned commit.');
  if (mode === '--apply') {
    if (status().length !== 0 || fs.existsSync(manifestPath)) throw new Error('Patch a clean Code OSS checkout.');
    const buildEdits = [
      pinnedBuildEdit('build/gulpfile.extensions.ts',
        'd67a619d38e3975b5c9a4ea8edb42839f691a01438991f000278baee87992b0e',
        "export const compileCopilotExtensionBuildTask = task.define('compile-copilot-extension-build', () => ext.packageCopilotExtensionStream().pipe(gulp.dest('.build')));",
        "export const compileCopilotExtensionBuildTask = task.define('compile-copilot-extension-build', () => es.readArray([]));"),
      pinnedBuildEdit('build/gulpfile.vscode.ts',
        'c08cc213b04176cbcf6645c248545a225dd874db1e9e5f39363d2fc5df26cf07',
        "\t\tconst builtInCopilotExtensionDir = path.join(appBase, 'extensions', 'copilot');\n\t\tprepareBuiltInCopilotRipgrepShim(platform, arch, builtInCopilotExtensionDir, appNodeModulesDir);",
        "\t\tconst builtInCopilotExtensionDir = path.join(appBase, 'extensions', 'copilot');\n\t\tif (fs.existsSync(path.join(builtInCopilotExtensionDir, 'package.json'))) {\n\t\t\tprepareBuiltInCopilotRipgrepShim(platform, arch, builtInCopilotExtensionDir, appNodeModulesDir);\n\t\t}"),
    ];
    require(patchPath).installSourcePatch(checkout);
    for (const edit of buildEdits) fs.writeFileSync(edit.file, edit.content);
    checkStatus(false);
    const files = Object.fromEntries([...tracked, ...added].map(name => [name, hash(fs.readFileSync(path.join(checkout, name)))]));
    const manifest = {
      schemaVersion: 1,
      codeOssCommit: head,
      patchSha256: hash(fs.readFileSync(patchPath)),
      verifierSha256: hash(fs.readFileSync(__filename)),
      files,
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest) + '\n', { flag: 'wx' });
  }
  checkStatus(true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.codeOssCommit !== head ||
    manifest.patchSha256 !== hash(fs.readFileSync(patchPath)) ||
    manifest.verifierSha256 !== hash(fs.readFileSync(__filename)) ||
    Object.keys(manifest.files || {}).length !== tracked.length + added.length) {
    throw new Error('The Code OSS source patch manifest is invalid.');
  }
  for (const name of [...tracked, ...added]) {
    if (manifest.files[name] !== hash(fs.readFileSync(path.join(checkout, name)))) {
      throw new Error(`Code OSS source changed after the Rocketbrain patch: ${name}`);
    }
  }
  console.log(JSON.stringify({ sourcePatchManifestSha256: hash(fs.readFileSync(manifestPath)), fileCount: tracked.length + added.length }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
