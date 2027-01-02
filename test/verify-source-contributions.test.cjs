const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { withFontFiles } = require('../desktop/bundled-font.cjs');

const repository = path.resolve(__dirname, '..');
const verifier = path.join(repository, 'scripts/verify-source-contributions.cjs');
const modules = [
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
];

test('source patch inventory covers every copied workbench module', () => {
  const patch = fs.readFileSync(path.join(repository, 'desktop/patch-workbench.cjs'), 'utf8');
  const manifest = fs.readFileSync(path.join(repository, 'scripts/source-patch-manifest.cjs'), 'utf8');
  const copied = [...patch.matchAll(/const \w+Module = 'browser\/(rocketbrain\w+\.ts)'|const debugModules = \[([^\]]*)\]/g)].flatMap(match => match[1] ?? [...match[2].matchAll(/'(\w+)'/g)].map(([, name]) => `rocketbrain${name}.ts`));
  const added = manifest.match(/const added = \[([\s\S]*?)\]\.map/);
  assert.ok(added, 'Source patch inventory is missing.');
  const attested = [...added[1].matchAll(/'([^']+\.ts)'/g)].map(match => match[1]);
  assert.deepEqual(copied, modules);
  assert.deepEqual(attested, modules);
});

test('source patch inventory tracks every Code OSS file the desktop patch modules edit', () => {
  const manifest = fs.readFileSync(path.join(repository, 'scripts/source-patch-manifest.cjs'), 'utf8');
  const tracked = [...manifest.match(/const tracked = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  const patch = fs.readFileSync(path.join(repository, 'desktop/patch-workbench.cjs'), 'utf8');
  const edited = [...patch.matchAll(/require\('\.\/([\w-]+\.cjs)'\)/g)].flatMap(match =>
    Object.values(require(path.join(repository, 'desktop', match[1])))
      .filter(value => typeof value === 'string' && /^src\/vs\/.+\.ts$/.test(value)));
  assert.ok(edited.includes('src/vs/base/common/keybindingLabels.ts'));
  assert.deepEqual(edited.filter(name => !tracked.includes(name)), []);
});

test('source contribution proof covers copied helpers and injected styles', t => {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-source-proof-'));
  t.after(() => {
    const resolved = fs.realpathSync(checkout);
    const temp = fs.realpathSync(os.tmpdir());
    assert.ok(resolved.startsWith(temp + path.sep));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  const copied = path.join(checkout, 'src/vs/workbench/browser');
  fs.mkdirSync(copied, { recursive: true });
  const css = fs.readFileSync(path.join(repository, 'desktop/workbench/rocketbrainWorkbench.css'), 'utf8').replaceAll('\r\n', '\n');
  for (const name of modules) {
    let body = fs.readFileSync(path.join(repository, 'desktop/workbench', name), 'utf8');
    if (name === 'rocketbrainTitlebar.ts') {
      body = body.replace("const shellStyles = ''; // ROCKETBRAIN WORKBENCH CSS", `const shellStyles = ${JSON.stringify(css)};`);
    }
    if (name === 'rocketbrainFonts.ts') body = withFontFiles(body);
    fs.writeFileSync(path.join(copied, name), body);
  }
  const verify = () => spawnSync(process.execPath, [verifier, repository, checkout], { encoding: 'utf8' });
  const good = verify();
  assert.equal(good.status, 0, good.stderr);
  const proof = JSON.parse(good.stdout);
  assert.deepEqual(Object.keys(proof.modules), modules);
  assert.notEqual(proof.modules['rocketbrainTitlebar.ts'].templateSha256,
    proof.modules['rocketbrainTitlebar.ts'].checkoutSha256);

  for (const name of ['rocketbrainHomeRecentIcons.ts', 'rocketbrainConnectionTestFeedback.ts', 'rocketbrainFonts.ts']) {
    const file = path.join(copied, name);
    const original = fs.readFileSync(file);
    fs.appendFileSync(file, '\n// changed after build\n');
    const changed = verify();
    assert.equal(changed.status, 1);
    assert.ok(changed.stderr.includes(name), changed.stderr);
    fs.writeFileSync(file, original);
  }
});
