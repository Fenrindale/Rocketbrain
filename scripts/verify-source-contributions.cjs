// Check that the Code OSS checkout contains the exact Rocketbrain sources used by the build.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const [repository, checkout] = process.argv.slice(2);
if (!repository || !checkout) {
  console.error('Usage: node scripts/verify-source-contributions.cjs <Rocketbrain repo> <Code OSS checkout>');
  process.exit(2);
}

const { withFontFiles } = require('../desktop/bundled-font.cjs');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const names = [
  'rocketbrainTitlebar.ts',
  'rocketbrainFileConflict.ts',
  'rocketbrainFileTypes.ts',
  'rocketbrainDataSourceDialogState.ts',
  'rocketbrainConnectionTestFeedback.ts',
  'rocketbrainFirstRunFocus.ts',
  'rocketbrainTitlebarMenu.ts',
  'rocketbrainFilesHeader.ts',
  'rocketbrainSettingsCatalog.ts',
  'rocketbrainProjectStructure.ts',
  'rocketbrainSqlConsoleToolbar.ts',
  'rocketbrainToolWindowLayouts.ts',
  'rocketbrainHomeRecentGroups.ts',
  'rocketbrainHomeRecentIcons.ts',
  'rocketbrainCloneRepository.ts', 'rocketbrainFileActions.ts', 'rocketbrainEditorBanner.ts', 'rocketbrainCodeVision.ts', 'rocketbrainInlayHintsPage.ts', 'rocketbrainGitDialogs.ts', 'rocketbrainGitMenus.ts', 'rocketbrainGitWindow.ts', 'rocketbrainGitBranches.ts', 'rocketbrainAutoTests.ts', 'rocketbrainSyncChanges.ts', 'rocketbrainTabText.ts', 'rocketbrainBreakpointLook.ts', 'rocketbrainJavaCodeStyle.ts', 'rocketbrainDebugText.ts', 'rocketbrainConsoleFolds.ts', 'rocketbrainDebugConsole.ts', 'rocketbrainDebugViews.ts', 'rocketbrainDebugTree.ts', 'rocketbrainTestRunner.ts', 'rocketbrainDebugWindow.ts', 'rocketbrainDebugDialogs.ts', 'rocketbrainStackTrace.ts', 'rocketbrainDebugEditor.ts', 'rocketbrainDebugConnect.ts', 'rocketbrainInspectionProblems.ts', 'rocketbrainInspectionOptions.ts', 'rocketbrainInspectionsPage.ts', 'rocketbrainIntentionsPage.ts', 'rocketbrainIntentionFilter.ts', 'rocketbrainIntentionPopup.ts', 'rocketbrainRunWidget.ts', 'rocketbrainProjectDialogs.ts', 'rocketbrainDatabaseDialogs.ts', 'rocketbrainDataSourceFields.ts', 'rocketbrainSshConfigurations.ts', 'rocketbrainDataSourceNetwork.ts', 'rocketbrainTableEditor.ts', 'rocketbrainDataTransfer.ts', 'rocketbrainLocalHistory.ts', 'rocketbrainPreviewServices.ts', 'rocketbrainDiffRules.ts', 'rocketbrainCompareTab.ts', 'rocketbrainCompareTabConnect.ts', 'rocketbrainLocalHistoryConnect.ts', 'rocketbrainGitSelectionHistory.ts', 'rocketbrainGitEditors.ts', 'rocketbrainGitChanges.ts', 'rocketbrainGitChangelists.ts', 'rocketbrainGitShelf.ts', 'rocketbrainGitConflicts.ts', 'rocketbrainGitMerge.ts', 'rocketbrainIdeWindows.ts', 'rocketbrainPrintWindow.ts', 'rocketbrainMigrationMaps.ts', 'rocketbrainEmptyEditor.ts', 'rocketbrainTypeMigration.ts', 'rocketbrainFindWindow.ts', 'rocketbrainFindConnect.ts', 'rocketbrainDefinitionPopup.ts', 'rocketbrainTargetList.ts', 'rocketbrainBuildWindow.ts', 'rocketbrainHierarchyWindow.ts', 'rocketbrainStructureWindow.ts', 'rocketbrainTodoPattern.ts', 'rocketbrainNotificationFeed.ts', 'rocketbrainCoverageWindow.ts', 'rocketbrainCoverageConnect.ts', 'rocketbrainEndpointsWindow.ts', 'rocketbrainDatabaseChangesWindow.ts', 'rocketbrainServicesWindow.ts', 'rocketbrainDatabaseServices.ts', 'rocketbrainHttpResponses.ts', 'rocketbrainHttpViewer.ts', 'rocketbrainHttpToolbar.ts', 'rocketbrainHttpConnect.ts', 'rocketbrainMessagesWindow.ts', 'rocketbrainMarkupWindows.ts', 'rocketbrainMarkupConnect.ts', 'rocketbrainDependencyWindow.ts', 'rocketbrainDependencyConnect.ts', 'rocketbrainInspectionRuns.ts', 'rocketbrainInspectionResults.ts', 'rocketbrainInspectionConnect.ts', 'rocketbrainCodeTools.ts', 'rocketbrainStructureControls.ts', 'rocketbrainDownloadJdk.ts', 'rocketbrainProjectWizard.ts', 'rocketbrainFullTextSearch.ts', 'rocketbrainRefactoring.ts', 'rocketbrainLiveTemplates.ts', 'rocketbrainMacros.ts', 'rocketbrainExternalTools.ts', 'rocketbrainCsvFormats.ts', 'rocketbrainUserParameters.ts', 'rocketbrainKeymapPage.ts', 'rocketbrainJavaCompilerPage.ts', 'rocketbrainReaderMode.ts', 'rocketbrainRenderedComments.ts', 'rocketbrainToolWindowHalves.ts', 'rocketbrainToolWindowSizes.ts', 'rocketbrainToolWindowModes.ts', 'rocketbrainMenuSearch.ts', 'rocketbrainStatusWidgets.ts', 'rocketbrainRecentFiles.ts', 'rocketbrainMenuCommands.ts', 'rocketbrainJavaDocumentation.ts', 'rocketbrainDocumentation.ts', 'rocketbrainDatabaseExplorer.ts', 'rocketbrainDatabaseTreeMenu.ts', 'rocketbrainFilesMenu.ts', 'rocketbrainGitPage.ts', 'rocketbrainInspectionWidget.ts', 'rocketbrainImportHint.ts', 'rocketbrainUsagesPopup.ts', 'rocketbrainSchemaScope.ts', 'rocketbrainSearchEverywhere.ts', 'rocketbrainSmartKeysJava.ts', 'rocketbrainSmartKeysSql.ts', 'rocketbrainSmartKeys.ts', 'rocketbrainCompletionKeys.ts', 'rocketbrainAskWindows.ts', 'rocketbrainTreeKeys.ts', 'rocketbrainTreeSearch.ts', 'rocketbrainNavigationList.ts', 'rocketbrainCodeFolds.ts', 'rocketbrainEditKeys.ts', 'rocketbrainGutterMarks.ts', 'rocketbrainExitQuestion.ts', 'rocketbrainConsoleMarks.ts', 'rocketbrainAliasTable.ts', 'rocketbrainSqlField.ts', 'rocketbrainTreeUndo.ts', 'rocketbrainFileStep.ts', 'rocketbrainTrailingSpaces.ts', 'rocketbrainCaretStops.ts', 'rocketbrainEditorSettings.ts', 'rocketbrainSearchSources.ts', 'rocketbrainJavaBuildPages.ts', 'rocketbrainExternalDiff.ts', 'rocketbrainProblemsPreview.ts', 'rocketbrainEditorExtras.ts', 'rocketbrainAdvancedSettings.ts', 'rocketbrainMenusToolbars.ts',
  'rocketbrainQuickListsPage.ts', 'rocketbrainSettingsTree.ts', 'rocketbrainCodeStylePage.ts', 'rocketbrainActionsOnSavePage.ts', 'rocketbrainFontPage.ts', 'rocketbrainFileEncodingsPage.ts', 'rocketbrainCodeStyleLanguagePages.ts', 'rocketbrainNewElement.ts', 'rocketbrainFileTemplatesPage.ts', 'rocketbrainSqlCodeStylePage.ts', 'rocketbrainPostfixPage.ts', 'rocketbrainTemplateField.ts', 'rocketbrainRunConfigurations.ts', 'rocketbrainLiveTemplatesPage.ts', 'rocketbrainHttpProxyPage.ts', 'rocketbrainFileStatusColorsPage.ts', 'rocketbrainCommitPage.ts', 'rocketbrainIssueNavigationPage.ts', 'rocketbrainDatabaseMiscPages.ts', 'rocketbrainAppearancePages.ts', 'rocketbrainFileColors.ts', 'rocketbrainRecordedPages.ts', 'rocketbrainColorSchemeData.ts', 'rocketbrainColorSchemeSamples.ts', 'rocketbrainColorSchemePages.ts', 'rocketbrainSystemSettingsPages.ts', 'rocketbrainFormatSample.ts', 'rocketbrainFonts.ts',
  'rocketbrainTerminalEnvironment.ts',
];

try {
  const css = fs.readFileSync(path.join(repository, 'desktop/workbench/rocketbrainWorkbench.css'));
  const cssLiteral = JSON.stringify(css.toString('utf8').replaceAll('\r\n', '\n'));
  const anchor = "const shellStyles = ''; // ROCKETBRAIN WORKBENCH CSS";
  const modules = {};
  for (const name of names) {
    const template = fs.readFileSync(path.join(repository, 'desktop/workbench', name));
    let expected = template;
    if (name === 'rocketbrainTitlebar.ts') {
      const text = template.toString('utf8');
      if (text.split(anchor).length !== 2) throw new Error('Titlebar CSS insertion point changed.');
      expected = Buffer.from(text.replace(anchor, `const shellStyles = ${cssLiteral};`));
    }
    if (name === 'rocketbrainFonts.ts') expected = Buffer.from(withFontFiles(template.toString('utf8')));
    const copied = fs.readFileSync(path.join(checkout, 'src/vs/workbench/browser', name));
    if (!expected.equals(copied)) throw new Error(`Code OSS source does not match Rocketbrain ${name}.`);
    modules[name] = { templateSha256: hash(template), checkoutSha256: hash(copied) };
  }
  console.log(JSON.stringify({ stylesSha256: hash(css), modules }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
