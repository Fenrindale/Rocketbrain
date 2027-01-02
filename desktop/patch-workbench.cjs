'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');
const { sourcePath: keyboardService, sourceSha256: keyboardServiceSha256, patchKeyboardDefaults } = require('./keyboard-defaults.cjs');
const { sourcePath: keybindingLabelsPath, patchKeybindingLabels } = require('./keybinding-labels.cjs');
const { sourcePath: suggestControllerPath, sourceSha256: suggestControllerSha256,
  patchJavaCompletionAcceptance } = require('./java-completion-acceptance.cjs');
const { patchCaretKeys, patchMouseController, patchMouseHandler, viewControllerPath, viewControllerSha256,
  mouseHandlerPath, mouseHandlerSha256 } = require('./editor-input.cjs');
const { debugEditorActionsPath, debugEditorActionsSha256, patchDebugEditorActions } = require('./java-debug-shortcuts.cjs');
const { sourcePath: breakpointGutterPath, sourceSha256: breakpointGutterSha256,
  patchBreakpointGutter, patchBreakpointHint, patchBreakpointLook } = require('./java-gutter-breakpoints.cjs');
const { sourcePath: breakpointModePath, patchSource: patchBreakpointModeSource, widgetPath: breakpointWidgetPath, patchWidget: patchBreakpointWidget, servicePath: debugServicePath, patchService: patchDebugService } = require('./debug-breakpoint-mode.cjs');
const { sourcePath: valueTooltipPath, patchSource: patchValueTooltip } = require('./debug-value-tooltip.cjs');
const { windowPath: exitWindowPath, patchWindow: patchExitWindow, commandPath: exitCommandPath, patchCommand: patchExitCommand, detachedPath: exitDetachedPath, patchDetached: patchExitDetached, terminalPath: exitTerminalPath, patchTerminal: patchExitTerminal, openingPath: exitOpeningPath, patchOpening: patchExitOpening, instancePath: exitInstancePath, patchInstance: patchExitInstance } = require('./exit-question.cjs');
const { sourcePath: editorTabClosePath, patchSource: patchEditorTabCloseSource,
  patchCompiled: patchEditorTabCloseCompiled } = require('./editor-tab-close-selection.cjs');
const { patchPreviewTab } = require('./preview-tab.cjs');
const { sourcePath: editorTabPlacementPath, patchSource: patchEditorTabPlacementSource,
  patchCompiled: patchEditorTabPlacementCompiled } = require('./editor-tab-placement.cjs');
const { tabsPath: sideTabsPath, titlePath: sideTitlePath,
  patchSourceGroup: patchEditorSideGroupSource, patchSourceTabs: patchEditorSideTabsSource,
  patchSourceTitle: patchEditorSideTitleSource, patchCompiled: patchEditorSideCompiled } = require('./editor-tab-side-placement.cjs');
const { sourcePath: editorTabLimitPath, patchSource: patchEditorTabLimitSource,
  patchCompiled: patchEditorTabLimitCompiled } = require('./editor-tab-limit-policy.cjs');
const { sourcePath: editorTabNamesPath, sourceSha256: editorTabNamesSha256,
  patchSource: patchEditorTabNamesSource } = require('./editor-tab-names.cjs');
const { sourcePath: ddlTabLabelPath, sourceSha256: ddlTabLabelSha256,
  patchSource: patchDdlTabLabelSource } = require('./db-ddl-tab-label.cjs');
const { sourcePath: ddlToolbarRowPath, sourceSha256: ddlToolbarRowSha256,
  patchSource: patchDdlToolbarRowSource } = require('./db-ddl-toolbar-row.cjs');
const { patchBody: patchEditorBreadcrumbs } = require('./editor-breadcrumbs.cjs');
const { sourcePath: schemaCountActionPath, sourceSha256: schemaCountActionSha256,
  patchSchemaCountAction } = require('./schema-count-action.cjs');
const { patchLevelRows } = require('./introspection-level-rows.cjs');
const { patchTreeRows, patchEditorTabs } = require('./file-color-rows.cjs');
const { patchTabText } = require('./editor-tab-text.cjs');
const { patchListMarks, patchTreeCollapse, patchTreeKeys, patchTreeMenuSelection, patchTreePlace, patchTreeRowMenus } = require('./tree-key-selection.cjs');
const { sourcePath: editorMinSizePath, sourceSha256: editorMinSizeSha256,
  patchSource: patchEditorMinSizeSource } = require('./editor-min-size.cjs');
const { sourcePath: lineNumberMenuPath, sourceSha256: lineNumberMenuSha256,
  patchSource: patchLineNumberMenuSource } = require('./editor-line-number-menu.cjs');
const { sourcePath: problemTooltipPath, sourceSha256: problemTooltipSha256, patchSource: patchProblemTooltipSource } = require('./problem-tooltip.cjs');
const { sourcePath: markerLookPath, sourceSha256: markerLookSha256, patchSource: patchMarkerLookSource } = require('./marker-look.cjs');
const { sourcePath: aiFeaturesPath, sourceSha256: aiFeaturesSha256, patchSource: patchAiFeaturesSource } = require('./ai-features-off.cjs');
const { sourcePath: contextMenuFocusPath, sourceSha256: contextMenuFocusSha256, patchSource: patchContextMenuFocusSource } = require('./context-menu-focus.cjs');
const { sourcePath: explorerUndoPath, sourceSha256: explorerUndoSha256, patchSource: patchExplorerUndoSource, questionPath: undoQuestionPath, questionSha256: undoQuestionSha256, patchQuestion: patchUndoQuestionSource } = require('./explorer-undo.cjs');
const { files: foldEdgeFiles, patchSource: patchFoldEdgeSource } = require('./fold-edges.cjs');
const { files: detectedIndentFiles, patchSource: patchDetectedIndentSource } = require('./detected-indent.cjs');
const { files: trailingSpacesFiles } = require('./trailing-spaces.cjs');
const { files: editorSettingsFiles } = require('./editor-settings.cjs');
const { files: compareTabFiles } = require('./compare-tab.cjs');
const { files: problemRowFiles } = require('./problem-rows.cjs');
const { files: toolWindowPlaceFiles } = require('./tool-window-places.cjs');
const { files: editorContextKeyFiles } = require('./editor-context-keys.cjs');
const { files: commandListFiles, patchSource: patchCommandListSource } = require('./command-completion-list.cjs');
const { files: javaParameterInfo } = require('./java-parameter-info.cjs');
const { files: diskNewsFiles, patchSource: patchDiskNewsSource } = require('./disk-news.cjs');
const { files: manyEditsFiles, patchSource: patchManyEditsSource } = require('./many-edits.cjs');
const { sourcePath: webviewFramePath, patchSource: patchWebviewFrameSource } = require('./webview-frame.cjs');
const { menubarPath: nativeMenubarPath, menuPath: nativeMenuPath, actionsPath: nativeMenuActionsPath,
  sourceSha256: nativeToggleSourceSha256, patchNativeToggleSources, patchNativeToggleCompiled } = require('./native-toggle-menus.cjs');
const { patchClickGestureSource, patchClickRoutesSource } = require('./editor-clicks.cjs');
const javaDefinitionPreviewPath = 'src/vs/editor/contrib/gotoSymbol/browser/link/goToDefinitionAtPosition.ts';
const javaDefinitionPreviewSha256 = 'cbaefd41550a066fe7b88908bbbf855645290bd5cd4941f7790dc4cd3d43099f';
const javaLinkGesturePath = 'src/vs/editor/contrib/gotoSymbol/browser/link/clickLinkGesture.ts';
const javaLinkGestureSha256 = '382393020ac114bd001cb47b356751074a9ea3e19661d43ab2e237e15b2ca55a';
const javaNavigationActionPath = 'src/vs/editor/contrib/gotoSymbol/browser/goToCommands.ts';
const javaNavigationActionSha256 = '32a083116edb1d9bc5f9e14659847df72b7f2d5a645b91e85901ac75aeaac8f0';

const sourceEntry = 'src/vs/workbench/workbench.desktop.main.ts';
const compiledEntry = 'out/vs/workbench/workbench.desktop.main.js';
const titlebarModule = 'browser/rocketbrainTitlebar.ts';
const moduleSource = path.join(__dirname, 'workbench', 'rocketbrainTitlebar.ts');
const fileConflictModule = 'browser/rocketbrainFileConflict.ts';
const fileConflictSource = path.join(__dirname, 'workbench', 'rocketbrainFileConflict.ts');
const fileTypesModule = 'browser/rocketbrainFileTypes.ts';
const fileTypesSource = path.join(__dirname, 'workbench', 'rocketbrainFileTypes.ts');
const dataSourceDialogStateModule = 'browser/rocketbrainDataSourceDialogState.ts';
const dataSourceDialogStateSource = path.join(__dirname, 'workbench', 'rocketbrainDataSourceDialogState.ts');
const connectionTestFeedbackModule = 'browser/rocketbrainConnectionTestFeedback.ts';
const connectionTestFeedbackSource = path.join(__dirname, 'workbench', 'rocketbrainConnectionTestFeedback.ts');
const firstRunFocusModule = 'browser/rocketbrainFirstRunFocus.ts';
const firstRunFocusSource = path.join(__dirname, 'workbench', 'rocketbrainFirstRunFocus.ts');
const titlebarMenuModule = 'browser/rocketbrainTitlebarMenu.ts';
const titlebarMenuSource = path.join(__dirname, 'workbench', 'rocketbrainTitlebarMenu.ts');
const filesHeaderModule = 'browser/rocketbrainFilesHeader.ts';
const filesHeaderSource = path.join(__dirname, 'workbench', 'rocketbrainFilesHeader.ts');
const settingsCatalogModule = 'browser/rocketbrainSettingsCatalog.ts';
const settingsCatalogSource = path.join(__dirname, 'workbench', 'rocketbrainSettingsCatalog.ts');
const projectStructureModule = 'browser/rocketbrainProjectStructure.ts';
const projectStructureSource = path.join(__dirname, 'workbench', 'rocketbrainProjectStructure.ts');
const sqlConsoleToolbarModule = 'browser/rocketbrainSqlConsoleToolbar.ts';
const sqlConsoleToolbarSource = path.join(__dirname, 'workbench', 'rocketbrainSqlConsoleToolbar.ts');
const toolWindowLayoutsModule = 'browser/rocketbrainToolWindowLayouts.ts';
const toolWindowLayoutsSource = path.join(__dirname, 'workbench', 'rocketbrainToolWindowLayouts.ts');
const homeRecentGroupsModule = 'browser/rocketbrainHomeRecentGroups.ts';
const homeRecentGroupsSource = path.join(__dirname, 'workbench', 'rocketbrainHomeRecentGroups.ts');
const homeRecentIconsModule = 'browser/rocketbrainHomeRecentIcons.ts';
const homeRecentIconsSource = path.join(__dirname, 'workbench', 'rocketbrainHomeRecentIcons.ts');
const cloneRepositoryModule = 'browser/rocketbrainCloneRepository.ts';
const cloneRepositorySource = path.join(__dirname, 'workbench', 'rocketbrainCloneRepository.ts');
const fileActionsModule = 'browser/rocketbrainFileActions.ts';
const fileActionsSource = path.join(__dirname, 'workbench', 'rocketbrainFileActions.ts');
const editorBannerModule = 'browser/rocketbrainEditorBanner.ts';
const editorBannerSource = path.join(__dirname, 'workbench', 'rocketbrainEditorBanner.ts');
const codeVisionModule = 'browser/rocketbrainCodeVision.ts';
const codeVisionSource = path.join(__dirname, 'workbench', 'rocketbrainCodeVision.ts');
const inlayHintsPageModule = 'browser/rocketbrainInlayHintsPage.ts';
const inlayHintsPageSource = path.join(__dirname, 'workbench', 'rocketbrainInlayHintsPage.ts');
const gitDialogsModule = 'browser/rocketbrainGitDialogs.ts';
const gitDialogsSource = path.join(__dirname, 'workbench', 'rocketbrainGitDialogs.ts');
const gitMenusModule = 'browser/rocketbrainGitMenus.ts';
const gitMenusSource = path.join(__dirname, 'workbench', 'rocketbrainGitMenus.ts');
const gitWindowModule = 'browser/rocketbrainGitWindow.ts';
const gitWindowSource = path.join(__dirname, 'workbench', 'rocketbrainGitWindow.ts');
const gitBranchesModule = 'browser/rocketbrainGitBranches.ts';
const gitBranchesSource = path.join(__dirname, 'workbench', 'rocketbrainGitBranches.ts');
// The Run and Debug tool windows, in the order their parts need each other, and the inspections.
const debugModules = ['AutoTests', 'SyncChanges', 'TabText', 'BreakpointLook', 'JavaCodeStyle', 'DebugText', 'ConsoleFolds', 'DebugConsole', 'DebugViews', 'DebugTree', 'TestRunner', 'DebugWindow', 'DebugDialogs', 'StackTrace', 'DebugEditor', 'DebugConnect', 'InspectionProblems', 'InspectionOptions', 'InspectionsPage', 'IntentionsPage', 'IntentionFilter', 'IntentionPopup', 'RunWidget', 'ProjectDialogs', 'DatabaseDialogs', 'DataSourceFields', 'SshConfigurations', 'DataSourceNetwork', 'TableEditor', 'DataTransfer', 'LocalHistory', 'PreviewServices', 'DiffRules', 'CompareTab', 'CompareTabConnect', 'LocalHistoryConnect', 'GitSelectionHistory', 'GitEditors', 'GitChanges', 'GitChangelists', 'GitShelf', 'GitConflicts', 'GitMerge', 'IdeWindows', 'PrintWindow', 'MigrationMaps', 'EmptyEditor', 'TypeMigration', 'FindWindow', 'FindConnect', 'DefinitionPopup', 'TargetList', 'BuildWindow', 'HierarchyWindow', 'StructureWindow', 'TodoPattern', 'NotificationFeed', 'CoverageWindow', 'CoverageConnect', 'EndpointsWindow', 'DatabaseChangesWindow', 'ServicesWindow', 'DatabaseServices', 'HttpResponses', 'HttpViewer', 'HttpToolbar', 'HttpConnect', 'MessagesWindow', 'MarkupWindows', 'MarkupConnect', 'DependencyWindow', 'DependencyConnect', 'InspectionRuns', 'InspectionResults', 'InspectionConnect', 'CodeTools', 'StructureControls', 'DownloadJdk', 'ProjectWizard', 'FullTextSearch', 'Refactoring', 'LiveTemplates', 'Macros', 'ExternalTools', 'CsvFormats', 'UserParameters', 'KeymapPage', 'JavaCompilerPage', 'ReaderMode', 'RenderedComments', 'ToolWindowHalves', 'ToolWindowSizes', 'ToolWindowModes', 'MenuSearch', 'StatusWidgets', 'RecentFiles', 'MenuCommands', 'JavaDocumentation', 'Documentation', 'DatabaseExplorer', 'DatabaseTreeMenu', 'FilesMenu', 'GitPage', 'InspectionWidget', 'ImportHint', 'UsagesPopup', 'SchemaScope', 'SearchEverywhere', 'SmartKeysJava', 'SmartKeysSql', 'SmartKeys', 'CompletionKeys', 'AskWindows', 'TreeKeys', 'TreeSearch', 'NavigationList', 'CodeFolds', 'EditKeys', 'GutterMarks', 'ExitQuestion', 'ConsoleMarks', 'AliasTable', 'SqlField', 'TreeUndo', 'FileStep', 'TrailingSpaces', 'CaretStops', 'EditorSettings', 'SearchSources', 'JavaBuildPages', 'ExternalDiff', 'ProblemsPreview', 'EditorExtras', 'AdvancedSettings'].map(name => ({ tag: name.replace(/(?!^)[A-Z]/g, ' $&').toUpperCase(),
  module: `browser/rocketbrain${name}.ts`, source: path.join(__dirname, 'workbench', `rocketbrain${name}.ts`) }));
const menusToolbarsModule = 'browser/rocketbrainMenusToolbars.ts';
const menusToolbarsSource = path.join(__dirname, 'workbench', 'rocketbrainMenusToolbars.ts');
const quickListsPageModule = 'browser/rocketbrainQuickListsPage.ts';
const quickListsPageSource = path.join(__dirname, 'workbench', 'rocketbrainQuickListsPage.ts');
const settingsTreeModule = 'browser/rocketbrainSettingsTree.ts';
const settingsTreeSource = path.join(__dirname, 'workbench', 'rocketbrainSettingsTree.ts');
const codeStylePageModule = 'browser/rocketbrainCodeStylePage.ts';
const actionsOnSavePageModule = 'browser/rocketbrainActionsOnSavePage.ts';
const fontPageModule = 'browser/rocketbrainFontPage.ts';
const fontPageSource = path.join(__dirname, 'workbench', 'rocketbrainFontPage.ts');
const fileEncodingsPageModule = 'browser/rocketbrainFileEncodingsPage.ts';
const fileEncodingsPageSource = path.join(__dirname, 'workbench', 'rocketbrainFileEncodingsPage.ts');
const actionsOnSavePageSource = path.join(__dirname, 'workbench', 'rocketbrainActionsOnSavePage.ts');
const codeStylePageSource = path.join(__dirname, 'workbench', 'rocketbrainCodeStylePage.ts');
const codeStyleLanguagePagesModule = 'browser/rocketbrainCodeStyleLanguagePages.ts';
const codeStyleLanguagePagesSource = path.join(__dirname, 'workbench', 'rocketbrainCodeStyleLanguagePages.ts');
const newElementModule = 'browser/rocketbrainNewElement.ts';
const newElementSource = path.join(__dirname, 'workbench', 'rocketbrainNewElement.ts');
const fileTemplatesPageModule = 'browser/rocketbrainFileTemplatesPage.ts';
const fileTemplatesPageSource = path.join(__dirname, 'workbench', 'rocketbrainFileTemplatesPage.ts');
const sqlCodeStylePageModule = 'browser/rocketbrainSqlCodeStylePage.ts';
const sqlCodeStylePageSource = path.join(__dirname, 'workbench', 'rocketbrainSqlCodeStylePage.ts');
const postfixPageModule = 'browser/rocketbrainPostfixPage.ts';
const templateFieldModule = 'browser/rocketbrainTemplateField.ts';
const runConfigurationsModule = 'browser/rocketbrainRunConfigurations.ts';
const runConfigurationsSource = path.join(__dirname, 'workbench', 'rocketbrainRunConfigurations.ts');
const liveTemplatesPageModule = 'browser/rocketbrainLiveTemplatesPage.ts';
const liveTemplatesPageSource = path.join(__dirname, 'workbench', 'rocketbrainLiveTemplatesPage.ts');
const httpProxyPageModule = 'browser/rocketbrainHttpProxyPage.ts';
const httpProxyPageSource = path.join(__dirname, 'workbench', 'rocketbrainHttpProxyPage.ts');
const fileStatusColorsPageModule = 'browser/rocketbrainFileStatusColorsPage.ts';
const fileStatusColorsPageSource = path.join(__dirname, 'workbench', 'rocketbrainFileStatusColorsPage.ts');
const commitPageModule = 'browser/rocketbrainCommitPage.ts';
const commitPageSource = path.join(__dirname, 'workbench', 'rocketbrainCommitPage.ts');
const issueNavigationPageModule = 'browser/rocketbrainIssueNavigationPage.ts';
const issueNavigationPageSource = path.join(__dirname, 'workbench', 'rocketbrainIssueNavigationPage.ts');
const databaseMiscPagesModule = 'browser/rocketbrainDatabaseMiscPages.ts';
const databaseMiscPagesSource = path.join(__dirname, 'workbench', 'rocketbrainDatabaseMiscPages.ts');
const appearancePagesModule = 'browser/rocketbrainAppearancePages.ts';
const appearancePagesSource = path.join(__dirname, 'workbench', 'rocketbrainAppearancePages.ts');
const fileColorsModule = 'browser/rocketbrainFileColors.ts';
const fileColorsSource = path.join(__dirname, 'workbench', 'rocketbrainFileColors.ts');
const recordedPagesModule = 'browser/rocketbrainRecordedPages.ts';
const recordedPagesSource = path.join(__dirname, 'workbench', 'rocketbrainRecordedPages.ts');
const colorSchemeDataModule = 'browser/rocketbrainColorSchemeData.ts';
const colorSchemeDataSource = path.join(__dirname, 'workbench', 'rocketbrainColorSchemeData.ts');
const colorSchemeSamplesModule = 'browser/rocketbrainColorSchemeSamples.ts';
const colorSchemeSamplesSource = path.join(__dirname, 'workbench', 'rocketbrainColorSchemeSamples.ts');
const colorSchemePagesModule = 'browser/rocketbrainColorSchemePages.ts';
const colorSchemePagesSource = path.join(__dirname, 'workbench', 'rocketbrainColorSchemePages.ts');
const systemSettingsPagesModule = 'browser/rocketbrainSystemSettingsPages.ts';
const formatSampleModule = 'browser/rocketbrainFormatSample.ts';
const formatSampleSource = path.join(__dirname, 'workbench', 'rocketbrainFormatSample.ts');
const fontsModule = 'browser/rocketbrainFonts.ts';
const fontsSource = path.join(__dirname, 'workbench', 'rocketbrainFonts.ts');
const { withFontFiles } = require('./bundled-font.cjs');
const systemSettingsPagesSource = path.join(__dirname, 'workbench', 'rocketbrainSystemSettingsPages.ts');
const terminalEnvironmentModule = 'browser/rocketbrainTerminalEnvironment.ts';
const terminalEnvironmentSource = path.join(__dirname, 'workbench', 'rocketbrainTerminalEnvironment.ts');
const { processPath: terminalManagerPath, patchTerminalEnvironment } = require('./terminal-environment.cjs');
const templateFieldSource = path.join(__dirname, 'workbench', 'rocketbrainTemplateField.ts');
const postfixPageSource = path.join(__dirname, 'workbench', 'rocketbrainPostfixPage.ts');
const shellCss = path.join(__dirname, 'workbench', 'rocketbrainWorkbench.css');
const browserTitlebar = 'src/vs/workbench/browser/parts/titlebar/titlebarPart.ts';
const nativeTitlebar = 'src/vs/workbench/electron-browser/parts/titlebar/titlebarPart.ts';
const gettingStarted = 'src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.contribution.ts';
const listWidget = 'src/vs/base/browser/ui/list/listWidget.ts';
const titlebarHeight = 42;
const titlebarAboveHeight = 84;
const navigationBarTopHeight = 26;
const windowControlsHeight = 42;

const base = Object.freeze({
  codeOssVersion: '1.143.1',
  codeOssCommit: 'e646868227c3e3a9e3f24277c8c7220be42c0be7',
  sourceSha256: 'a8c8a112607f5797ecbfa66645cf327ff46178748453c6c16f0a7e621b3301e0',
  browserTitlebarSha256: 'ae8253643eb6bf12c936fb0cc4693a03b86166ebd56147b22a1e71e25b7f8582',
  nativeTitlebarSha256: '0d2e81162161fd9405b0f83906c5ff60f07e603dc29f2680a9aa982444948c97',
  gettingStartedSha256: 'f0f9cddafe536fef935bcfbedafe0584152e7e149db07730095887c2e10f8bf6',
  listWidgetSha256: '2d7801465f466d7a271b98f8e34b1136875a655284a7f93e2f4a5d77d1c4a7d6',
  vscodiumVersion: '1.143.17232',
  vscodiumCommit: 'ca7f7b44b5e5c3faa663f6cdc043998f71936653',
  bundleSha256: '8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5',
});

const digest = (value, format = 'hex') => crypto.createHash('sha256').update(value).digest(format);

function verify(pathname, received, expected) {
  if (received !== expected) throw new Error(`Unexpected original ${pathname} (SHA-256 ${received}).`);
}

function insertBefore(text, anchor, inserted) {
  const offset = text.indexOf(anchor);
  if (offset < 0 || text.lastIndexOf(anchor) !== offset) throw new Error('The expected workbench insertion point was not unique.');
  return text.slice(0, offset) + inserted + text.slice(offset);
}
function insertAfter(text, anchor, inserted) {
  const offset = text.indexOf(anchor);
  if (offset < 0 || text.lastIndexOf(anchor) !== offset) throw new Error('The expected workbench insertion point was not unique.');
  const end = offset + anchor.length;
  return text.slice(0, end) + inserted + text.slice(end);
}

function replaceOriginal(text, original, replacement) {
  const offset = text.indexOf(original);
  if (offset < 0 || text.lastIndexOf(original) !== offset) {
    throw new Error('The expected workbench insertion point was not unique.');
  }
  return text.slice(0, offset) + replacement + text.slice(offset + original.length);
}

function withStyles(source) {
  return replaceOriginal(source, "const shellStyles = ''; // ROCKETBRAIN WORKBENCH CSS",
    `const shellStyles = ${JSON.stringify(fs.readFileSync(shellCss, 'utf8').replaceAll('\r\n', '\n'))};`);
}

function patchListContextMenu(source, compiled = false) {
  // The Menu key opens the menu of a list. F10 with Shift runs the program, also while a tree has the focus, and with more
  // modifiers it belongs to other commands: the keybinding resolver gets all of them.
  for (const [before, after] of compiled
    ? [['.filter(r=>o=r.keyCode===58||r.shiftKey&&r.keyCode===68)', '.filter(r=>o=r.keyCode===58)'],
      ['.filter(r=>r.keyCode===58||r.shiftKey&&r.keyCode===68)', '.filter(r=>r.keyCode===58)']]
    : [['.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))',
      '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu)'],
      ['.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))', '.filter(e => e.keyCode === KeyCode.ContextMenu)']]) {
    source = replaceOriginal(source, before, after);
  }
  return source;
}

function removeWelcomeRegistration(source, compiled = false) {
  // Keep ordinary editor restoration and omit the stock Welcome editor.
  const registrations = compiled ? [
    'he.as(An.EditorFactory).registerEditorSerializer(qS.ID,BWi);',
    'st(w0e.ID,w0e,rt.BlockRestore);',
    'st(C0e.ID,C0e,rt.AfterRestored);',
  ] : [
    "import { StartupPageEditorResolverContribution, StartupPageRunnerContribution } from './startupPage.js';\n",
    'Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(GettingStartedInput.ID, GettingStartedInputSerializer);',
    'registerWorkbenchContribution2(StartupPageEditorResolverContribution.ID, StartupPageEditorResolverContribution, WorkbenchPhase.BlockRestore);',
    'registerWorkbenchContribution2(StartupPageRunnerContribution.ID, StartupPageRunnerContribution, WorkbenchPhase.AfterRestored);',
    'GettingStartedInputSerializer, ',
    ', IEditorFactoryRegistry',
  ];
  for (const registration of registrations) source = replaceOriginal(source, registration, '');
  return source;
}

function patchJavaDefinitionPreview(source, compiled = false) {
  // The Java hover provider already includes the declaration signature. The
  // generic Code OSS link contribution adds a second, often one-word preview.
  // Retain its link decoration and all non-Java previews.
  if (compiled) return replaceOriginal(source,
    'this.addDecoration(n,u?new ve().appendCodeblock(p||"",u):void 0)',
    'this.addDecoration(n,p==="java"&&this.languageFeaturesService.hoverProvider.has(this.editor.getModel())?void 0:u?new ve().appendCodeblock(p||"",u):void 0)');
  return replaceOriginal(source,
    "previewValue ? new MarkdownString().appendCodeblock(languageId ? languageId : '', previewValue) : undefined",
    "languageId === 'java' && this.editor.hasModel() && this.languageFeaturesService.hoverProvider.has(this.editor.getModel()) ? undefined :\n\t\t\t\t\tpreviewValue ? new MarkdownString().appendCodeblock(languageId ? languageId : '', previewValue) : undefined");
}

function patchJavaDefinitionFailureMessage(source, compiled = false) {
  // A Ctrl+click executes a fresh definition request even when its hover link
  // has not appeared yet. Show the built-in no-result message for Java so an
  // unresolved or still-importing symbol does not look like a dead click.
  if (compiled) return replaceOriginal(source,
    'return this.editor.setPosition(o),this.editor.invokeWithinContext(t=>{let i=!e&&this.editor.getOption(102)&&!this.isInPeekEditor(t);return new W2({openToSide:e,openInPeek:i,muteMessage:!0}',
    'return this.editor.setPosition(o),this.editor.invokeWithinContext(t=>{let i=!e&&this.editor.getOption(102)&&!this.isInPeekEditor(t);return new W2({openToSide:e,openInPeek:i,muteMessage:this.editor.getModel()?.getLanguageId()!=="java"}');
  return replaceOriginal(source,
    'new DefinitionAction({ openToSide, openInPeek: canPeek, muteMessage: true }',
    "new DefinitionAction({ openToSide, openInPeek: canPeek, muteMessage: this.editor.getModel()?.getLanguageId() !== 'java' }");
}

function patchJavaDefinitionGesture(source, compiled = false) {
  // The Code OSS link gesture swaps Ctrl+click and Alt+click when the user sets
  // editor.multiCursorModifier to ctrlCmd. Java navigation keeps the IDEA
  // gesture on Windows; SQL and every other editor retain their own setting.
  if (compiled) {
    const modifier = 'this._editor.getModel()?.getLanguageId()==="java"&&!vt?"altKey":this._editor.getOption(86)';
    source = replaceOriginal(source,
      'this._opts=CJo(this._editor.getOption(86),this._editor.getOption(87))',
      `this._opts=CJo(${modifier},this._editor.getOption(87))`);
    source = replaceOriginal(source,
      'let n=CJo(this._editor.getOption(86),this._editor.getOption(87))',
      `let n=CJo(${modifier},this._editor.getOption(87))`);
    return replaceOriginal(source,
      'this._register(this._editor.onDidChangeModel(i=>this._resetHandler()))',
      `this._register(this._editor.onDidChangeModel(i=>{this._opts=CJo(${modifier},this._editor.getOption(87)),this._resetHandler()})),` +
      `this._register(this._editor.onDidChangeModelLanguage(i=>{this._opts=CJo(${modifier},this._editor.getOption(87)),this._resetHandler()}))`);
  }
  const modifier = "!platform.isMacintosh && this._editor.getModel()?.getLanguageId() === 'java' ? 'altKey' : this._editor.getOption(EditorOption.multiCursorModifier)";
  source = replaceOriginal(source,
    'this._opts = createOptions(this._editor.getOption(EditorOption.multiCursorModifier), this._editor.getOption(EditorOption.mouseMiddleClickAction));',
    `this._opts = createOptions(${modifier}, this._editor.getOption(EditorOption.mouseMiddleClickAction));`);
  source = replaceOriginal(source,
    'const newOpts = createOptions(this._editor.getOption(EditorOption.multiCursorModifier), this._editor.getOption(EditorOption.mouseMiddleClickAction));',
    `const newOpts = createOptions(${modifier}, this._editor.getOption(EditorOption.mouseMiddleClickAction));`);
  return replaceOriginal(source,
    'this._register(this._editor.onDidChangeModel((e) => this._resetHandler()));',
    `this._register(this._editor.onDidChangeModel((e) => {\n\t\t\tthis._opts = createOptions(${modifier}, this._editor.getOption(EditorOption.mouseMiddleClickAction));\n\t\t\tthis._resetHandler();\n\t\t}));\n\t\tthis._register(this._editor.onDidChangeModelLanguage((e) => {\n\t\t\tthis._opts = createOptions(${modifier}, this._editor.getOption(EditorOption.mouseMiddleClickAction));\n\t\t\tthis._resetHandler();\n\t\t}));`);
}

function patchJavaNavigationGestureTrace(source, compiled = false) {
  // Fixed phase strings only. The renderer owns a bounded in-memory recorder;
  // no document, position, identifier or event object leaves this code.
  if (compiled) {
    const isJava = 'this._editor.getModel()?.getLanguageId()==="java"';
    source = replaceOriginal(source,
      'this._register(this._editor.onMouseMove(i=>this._onEditorMouseMove(new Jbt(i,this._opts))))',
      `this._register(this._editor.onMouseMove(i=>{!vt&&${isJava}&&i.event.ctrlKey&&globalThis.__rocketbrainRecordJavaNavigation?.("ctrl-hover");this._onEditorMouseMove(new Jbt(i,this._opts))}))`);
    source = replaceOriginal(source,
      'this._register(this._editor.onMouseDown(i=>this._onEditorMouseDown(new Jbt(i,this._opts))))',
      `this._register(this._editor.onMouseDown(i=>{!vt&&${isJava}&&i.event.ctrlKey&&i.event.leftButton&&globalThis.__rocketbrainRecordJavaNavigation?.("ctrl-down");this._onEditorMouseDown(new Jbt(i,this._opts))}))`);
    source = replaceOriginal(source,
      'this._register(this._editor.onMouseUp(i=>this._onEditorMouseUp(new Jbt(i,this._opts))))',
      `this._register(this._editor.onMouseUp(i=>{!vt&&${isJava}&&i.event.ctrlKey&&globalThis.__rocketbrainRecordJavaNavigation?.("ctrl-up");this._onEditorMouseUp(new Jbt(i,this._opts))}))`);
    // The upstream minifier emits `guard&&this._onExecute.fire(e)`. Keep the
    // recorder and fire call in one parenthesized operand: a bare comma would
    // make the fire call run on every mouse-up, even when the guard is false.
    // Spell `fire` as a property key because replaceOriginal removes the
    // first occurrence of its literal anchor from the expanded text.
    return replaceOriginal(source, 'this._onExecute.fire(e)',
      `(!vt&&${isJava}&&e.isLeftClick&&e.hasTriggerModifier&&globalThis.__rocketbrainRecordJavaNavigation?.("gesture-execute"),this._onExecute["fire"](e))`);
  }
  const record = phase => `(globalThis as typeof globalThis & { __rocketbrainRecordJavaNavigation?: (phase: string) => void }).__rocketbrainRecordJavaNavigation?.('${phase}')`;
  const isJava = "!platform.isMacintosh && this._editor.getModel()?.getLanguageId() === 'java'";
  source = replaceOriginal(source,
    'this._register(this._editor.onMouseMove((e: IEditorMouseEvent) => this._onEditorMouseMove(new ClickLinkMouseEvent(e, this._opts))));',
    `this._register(this._editor.onMouseMove((e: IEditorMouseEvent) => {\n\t\t\tif (${isJava} && e.event.ctrlKey) { ${record('ctrl-hover')}; }\n\t\t\tthis._onEditorMouseMove(new ClickLinkMouseEvent(e, this._opts));\n\t\t}));`);
  source = replaceOriginal(source,
    'this._register(this._editor.onMouseDown((e: IEditorMouseEvent) => this._onEditorMouseDown(new ClickLinkMouseEvent(e, this._opts))));',
    `this._register(this._editor.onMouseDown((e: IEditorMouseEvent) => {\n\t\t\tif (${isJava} && e.event.ctrlKey && e.event.leftButton) { ${record('ctrl-down')}; }\n\t\t\tthis._onEditorMouseDown(new ClickLinkMouseEvent(e, this._opts));\n\t\t}));`);
  source = replaceOriginal(source,
    'this._register(this._editor.onMouseUp((e: IEditorMouseEvent) => this._onEditorMouseUp(new ClickLinkMouseEvent(e, this._opts))));',
    `this._register(this._editor.onMouseUp((e: IEditorMouseEvent) => {\n\t\t\tif (${isJava} && e.event.ctrlKey) { ${record('ctrl-up')}; }\n\t\t\tthis._onEditorMouseUp(new ClickLinkMouseEvent(e, this._opts));\n\t\t}));`);
  return replaceOriginal(source, 'this._onExecute.fire(mouseEvent);',
    `if (${isJava} && mouseEvent.isLeftClick && mouseEvent.hasTriggerModifier) { ${record('gesture-execute')}; }\n\t\tthis._onExecute.fire(mouseEvent);`);
}

function patchJavaNavigationActionTrace(source, compiled = false, kind = 'definition') {
  if (compiled) {
    const record = phase => `globalThis.__rocketbrainRecordJavaNavigation?.("${phase}")`;
    source = replaceOriginal(source,
      'this.toUnhook.add(n.onExecute(r=>{this.isEnabled(r)&&this.gotoDefinition',
      `this.toUnhook.add(n.onExecute(r=>{let rbEnabled=this.isEnabled(r),rbModel=this.editor.getModel();rbModel?.getLanguageId()==="java"&&!rbEnabled&&globalThis.__rocketbrainRecordJavaNavigation?.(this.languageFeaturesService.definitionProvider.has(rbModel)?"gesture-rejected":"provider-unregistered");rbEnabled&&this.gotoDefinition`);
    source = replaceOriginal(source,
      'Or(this._getLocationModel(l,g.model,g.position,f.token),f.token)',
      `Or((p.getLanguageId()==="java"&&${record('definition-command')},this._getLocationModel(l,g.model,g.position,f.token)),f.token)`);
    source = replaceOriginal(source, 'if(!b||f.token.isCancellationRequested)return;Nn(b.ariaMessage)',
      `if(!b||f.token.isCancellationRequested){p.getLanguageId()==="java"&&${record('definition-cancelled')};return}Nn(b.ariaMessage)`);
    source = replaceOriginal(source, 'let y=b.references.length;if(y===0)',
      `let y=b.references.length;p.getLanguageId()==="java"&&globalThis.__rocketbrainRecordJavaNavigation?.(y===0?"definition-empty":"definition-results");if(y===0)`);
    source = replaceOriginal(source, '},b=>{n.error(b)}).finally(',
      `},b=>{p.getLanguageId()==="java"&&${record('definition-error')};n.error(b)}).finally(`);
    return replaceOriginal(source,
      'let a=await e.openCodeEditor({resource:t.uri,options:{selection:J.collapseToStart(r),selectionRevealType:3,selectionSource:"code.jump"}},o,i);if(a){',
      `let rbJava=o.getModel()?.getLanguageId()==="java";rbJava&&${record('editor-open-attempt')};let a=await e.openCodeEditor({resource:t.uri,options:{selection:J.collapseToStart(r),selectionRevealType:3,selectionSource:"code.jump"}},o,i);rbJava&&globalThis.__rocketbrainRecordJavaNavigation?.(a?"editor-opened":"editor-open-missing");if(a){`);
  }
  const record = phase => `(globalThis as typeof globalThis & { __rocketbrainRecordJavaNavigation?: (phase: string) => void }).__rocketbrainRecordJavaNavigation?.('${phase}')`;
  if (kind === 'definition') return replaceOriginal(source, 'if (this.isEnabled(mouseEvent)) {',
    `const rbEnabled = this.isEnabled(mouseEvent);\n\t\t\tconst rbModel = this.editor.getModel();\n\t\t\tif (rbModel?.getLanguageId() === 'java' && !rbEnabled) {\n\t\t\t\t(globalThis as typeof globalThis & { __rocketbrainRecordJavaNavigation?: (phase: string) => void }).__rocketbrainRecordJavaNavigation?.(this.languageFeaturesService.definitionProvider.has(rbModel) ? 'gesture-rejected' : 'provider-unregistered');\n\t\t\t}\n\t\t\tif (rbEnabled) {`);
  if (kind !== 'command') throw Error('Unknown Java navigation source patch kind.');
  source = replaceOriginal(source,
    'const promise = raceCancellation(this._getLocationModel(languageFeaturesService, anchor.model, anchor.position, cts.token), cts.token)',
    `if (model.getLanguageId() === 'java') { ${record('definition-command')}; }\n\t\tconst promise = raceCancellation(this._getLocationModel(languageFeaturesService, anchor.model, anchor.position, cts.token), cts.token)`);
  source = replaceOriginal(source, 'if (!references || cts.token.isCancellationRequested) {\n\t\t\t\treturn;',
    `if (!references || cts.token.isCancellationRequested) {\n\t\t\t\tif (model.getLanguageId() === 'java') { ${record('definition-cancelled')}; }\n\t\t\t\treturn;`);
  source = insertAfter(source, 'const referenceCount = references.references.length;',
    `\n\t\t\tif (model.getLanguageId() === 'java') { (globalThis as typeof globalThis & { __rocketbrainRecordJavaNavigation?: (phase: string) => void }).__rocketbrainRecordJavaNavigation?.(referenceCount === 0 ? 'definition-empty' : 'definition-results'); }`);
  source = replaceOriginal(source, 'notificationService.error(err);',
    `if (model.getLanguageId() === 'java') { ${record('definition-error')}; }\n\t\tnotificationService.error(err);`);
  source = replaceOriginal(source, 'const targetEditor = await editorService.openCodeEditor({',
    `const rbJava = editor.getModel()?.getLanguageId() === 'java';\n\t\tif (rbJava) { ${record('editor-open-attempt')}; }\n\t\tconst targetEditor = await editorService.openCodeEditor({`);
  return replaceOriginal(source, 'if (!targetEditor) {',
    `if (rbJava) { (globalThis as typeof globalThis & { __rocketbrainRecordJavaNavigation?: (phase: string) => void }).__rocketbrainRecordJavaNavigation?.(targetEditor ? 'editor-opened' : 'editor-open-missing'); }\n\t\tif (!targetEditor) {`);
}

function installSourcePatch(checkout) {
  const terminalManager = path.join(checkout, terminalManagerPath);
  const terminalManagerText = patchTerminalEnvironment(fs.readFileSync(terminalManager, 'utf8'));
  const entry = path.join(checkout, sourceEntry);
  const original = fs.readFileSync(entry, 'utf8').replaceAll('\r\n', '\n');
  verify(sourceEntry, digest(original), base.sourceSha256);
  const patched = insertBefore(original, "import './electron-browser/parts/dialogs/dialog.contribution.js';", "import './browser/rocketbrainTitlebar.js';\n");
  const browserFile = path.join(checkout, browserTitlebar);
  const nativeFile = path.join(checkout, nativeTitlebar);
  const welcomeFile = path.join(checkout, gettingStarted);
  const keyboardFile = path.join(checkout, keyboardService);
  const keybindingLabelsFile = path.join(checkout, keybindingLabelsPath);
  const suggestControllerFile = path.join(checkout, suggestControllerPath);
  const listFile = path.join(checkout, listWidget);
  const viewControllerFile = path.join(checkout, viewControllerPath);
  const mouseHandlerFile = path.join(checkout, mouseHandlerPath);
  const debugEditorFile = path.join(checkout, debugEditorActionsPath);
  const breakpointGutterFile = path.join(checkout, breakpointGutterPath);
  const breakpointModeFile = path.join(checkout, breakpointModePath), breakpointModePatched = patchBreakpointModeSource(fs.readFileSync(breakpointModeFile, 'utf8'));
  const breakpointWidgetFile = path.join(checkout, breakpointWidgetPath), breakpointWidgetPatched = patchBreakpointWidget(fs.readFileSync(breakpointWidgetFile, 'utf8'));
  const debugServiceFile = path.join(checkout, debugServicePath), debugServicePatched = patchDebugService(fs.readFileSync(debugServiceFile, 'utf8'));
  const valueTooltipFile = path.join(checkout, valueTooltipPath), valueTooltipPatched = patchValueTooltip(fs.readFileSync(valueTooltipFile, 'utf8'));
  const exitPatched = [[exitWindowPath, patchExitWindow], [exitCommandPath, patchExitCommand], [exitDetachedPath, patchExitDetached], [exitTerminalPath, patchExitTerminal], [exitOpeningPath, patchExitOpening], [exitInstancePath, patchExitInstance]].map(([name, patch]) => [path.join(checkout, name), patch(fs.readFileSync(path.join(checkout, name), 'utf8'))]);
  const editorTabCloseFile = path.join(checkout, editorTabClosePath);
  const editorTabPlacementFile = path.join(checkout, editorTabPlacementPath);
  const sideTabsFile = path.join(checkout, sideTabsPath);
  const sideTitleFile = path.join(checkout, sideTitlePath);
  const editorTabLimitFile = path.join(checkout, editorTabLimitPath);
  const ddlTabLabelFile = path.join(checkout, ddlTabLabelPath);
  const editorTabNamesFile = path.join(checkout, editorTabNamesPath);
  const ddlToolbarRowFile = path.join(checkout, ddlToolbarRowPath);
  const schemaCountActionFile = path.join(checkout, schemaCountActionPath);
  const editorMinSizeFile = path.join(checkout, editorMinSizePath);
  const lineNumberMenuFile = path.join(checkout, lineNumberMenuPath);
  const problemTooltipFile = path.join(checkout, problemTooltipPath);
  const markerLookFile = path.join(checkout, markerLookPath);
  const aiFeaturesFile = path.join(checkout, aiFeaturesPath);
  const contextMenuFocusFile = path.join(checkout, contextMenuFocusPath);
  const explorerUndoFile = path.join(checkout, explorerUndoPath);
  const undoQuestionFile = path.join(checkout, undoQuestionPath);
  const javaDefinitionFile = path.join(checkout, javaDefinitionPreviewPath);
  const javaLinkGestureFile = path.join(checkout, javaLinkGesturePath);
  const javaNavigationActionFile = path.join(checkout, javaNavigationActionPath);
  const nativeMenubarFile = path.join(checkout, nativeMenubarPath);
  const nativeMenuFile = path.join(checkout, nativeMenuPath);
  const nativeMenuActionsFile = path.join(checkout, nativeMenuActionsPath);
  const browser = fs.readFileSync(browserFile, 'utf8').replaceAll('\r\n', '\n');
  const native = fs.readFileSync(nativeFile, 'utf8').replaceAll('\r\n', '\n');
  const welcome = fs.readFileSync(welcomeFile, 'utf8').replaceAll('\r\n', '\n');
  const keyboard = fs.readFileSync(keyboardFile, 'utf8').replaceAll('\r\n', '\n');
  const suggestController = fs.readFileSync(suggestControllerFile, 'utf8').replaceAll('\r\n', '\n');
  const list = fs.readFileSync(listFile, 'utf8').replaceAll('\r\n', '\n');
  const viewController = fs.readFileSync(viewControllerFile, 'utf8').replaceAll('\r\n', '\n');
  const mouseHandler = fs.readFileSync(mouseHandlerFile, 'utf8').replaceAll('\r\n', '\n');
  const debugEditor = fs.readFileSync(debugEditorFile, 'utf8').replaceAll('\r\n', '\n');
  const breakpointGutter = fs.readFileSync(breakpointGutterFile, 'utf8').replaceAll('\r\n', '\n');
  const editorTabClose = fs.readFileSync(editorTabCloseFile, 'utf8').replaceAll('\r\n', '\n');
  const editorTabPlacement = fs.readFileSync(editorTabPlacementFile, 'utf8').replaceAll('\r\n', '\n');
  const sideTabs = fs.readFileSync(sideTabsFile, 'utf8').replaceAll('\r\n', '\n');
  const sideTitle = fs.readFileSync(sideTitleFile, 'utf8').replaceAll('\r\n', '\n');
  const editorTabLimit = fs.readFileSync(editorTabLimitFile, 'utf8').replaceAll('\r\n', '\n');
  const ddlTabLabel = fs.readFileSync(ddlTabLabelFile, 'utf8').replaceAll('\r\n', '\n');
  const editorTabNames = fs.readFileSync(editorTabNamesFile, 'utf8').replaceAll('\r\n', '\n');
  const ddlToolbarRow = fs.readFileSync(ddlToolbarRowFile, 'utf8').replaceAll('\r\n', '\n');
  const schemaCountAction = fs.readFileSync(schemaCountActionFile, 'utf8').replaceAll('\r\n', '\n');
  const editorMinSize = fs.readFileSync(editorMinSizeFile, 'utf8').replaceAll('\r\n', '\n');
  const lineNumberMenu = fs.readFileSync(lineNumberMenuFile, 'utf8').replaceAll('\r\n', '\n');
  const problemTooltip = fs.readFileSync(problemTooltipFile, 'utf8').replaceAll('\r\n', '\n');
  const markerLook = fs.readFileSync(markerLookFile, 'utf8').replaceAll('\r\n', '\n');
  const aiFeatures = fs.readFileSync(aiFeaturesFile, 'utf8').replaceAll('\r\n', '\n');
  const contextMenuFocus = fs.readFileSync(contextMenuFocusFile, 'utf8').replaceAll('\r\n', '\n');
  const explorerUndo = fs.readFileSync(explorerUndoFile, 'utf8').replaceAll('\r\n', '\n');
  const undoQuestion = fs.readFileSync(undoQuestionFile, 'utf8').replaceAll('\r\n', '\n');
  const foldEdges = foldEdgeFiles.map(file => ({ name: path.join(checkout, file.sourcePath),
    text: patchFoldEdgeSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8')) }));
  const detectedIndents = [...detectedIndentFiles, ...trailingSpacesFiles, ...compareTabFiles, ...problemRowFiles, ...toolWindowPlaceFiles, ...editorSettingsFiles, ...editorContextKeyFiles].map(file => ({ name: path.join(checkout, file.sourcePath),
    text: patchDetectedIndentSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8')) }));
  const commandLists = [...commandListFiles, ...javaParameterInfo].map(file => ({ name: path.join(checkout, file.sourcePath),
    text: patchCommandListSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8')) }));
  const diskNews = diskNewsFiles.map(file => ({ name: path.join(checkout, file.sourcePath),
    text: patchDiskNewsSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8')) }));
  const manyEdits = manyEditsFiles.map(file => ({ name: path.join(checkout, file.sourcePath),
    text: patchManyEditsSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8')) }));
  const webviewFrameFile = path.join(checkout, webviewFramePath), webviewFramePatched = patchWebviewFrameSource(fs.readFileSync(webviewFrameFile, 'utf8'));
  const javaDefinition = fs.readFileSync(javaDefinitionFile, 'utf8').replaceAll('\r\n', '\n');
  const javaLinkGesture = fs.readFileSync(javaLinkGestureFile, 'utf8').replaceAll('\r\n', '\n');
  const javaNavigationAction = fs.readFileSync(javaNavigationActionFile, 'utf8').replaceAll('\r\n', '\n');
  const nativeToggleSources = {
    menubar: fs.readFileSync(nativeMenubarFile, 'utf8').replaceAll('\r\n', '\n'),
    menu: fs.readFileSync(nativeMenuFile, 'utf8').replaceAll('\r\n', '\n'),
    actions: fs.readFileSync(nativeMenuActionsFile, 'utf8').replaceAll('\r\n', '\n'),
  };
  verify(browserTitlebar, digest(browser), base.browserTitlebarSha256);
  verify(nativeTitlebar, digest(native), base.nativeTitlebarSha256);
  verify(gettingStarted, digest(welcome), base.gettingStartedSha256);
  verify(keyboardService, digest(keyboard), keyboardServiceSha256);
  verify(suggestControllerPath, digest(suggestController), suggestControllerSha256);
  verify(listWidget, digest(list), base.listWidgetSha256);
  verify(viewControllerPath, digest(viewController), viewControllerSha256);
  verify(mouseHandlerPath, digest(mouseHandler), mouseHandlerSha256);
  verify(debugEditorActionsPath, digest(debugEditor), debugEditorActionsSha256);
  verify(breakpointGutterPath, digest(breakpointGutter), breakpointGutterSha256);
  verify(schemaCountActionPath, digest(schemaCountAction), schemaCountActionSha256);
  verify(editorMinSizePath, digest(editorMinSize), editorMinSizeSha256);
  verify(lineNumberMenuPath, digest(lineNumberMenu), lineNumberMenuSha256);
  verify(problemTooltipPath, digest(problemTooltip), problemTooltipSha256);
  verify(markerLookPath, digest(markerLook), markerLookSha256);
  verify(aiFeaturesPath, digest(aiFeatures), aiFeaturesSha256);
  verify(contextMenuFocusPath, digest(contextMenuFocus), contextMenuFocusSha256);
  verify(explorerUndoPath, digest(explorerUndo), explorerUndoSha256);
  verify(undoQuestionPath, digest(undoQuestion), undoQuestionSha256);
  verify(ddlTabLabelPath, digest(ddlTabLabel), ddlTabLabelSha256);
  verify(editorTabNamesPath, digest(editorTabNames), editorTabNamesSha256);
  verify(ddlToolbarRowPath, digest(ddlToolbarRow), ddlToolbarRowSha256);
  verify(javaDefinitionPreviewPath, digest(javaDefinition), javaDefinitionPreviewSha256);
  verify(javaLinkGesturePath, digest(javaLinkGesture), javaLinkGestureSha256);
  verify(javaNavigationActionPath, digest(javaNavigationAction), javaNavigationActionSha256);
  verify(nativeMenubarPath, digest(nativeToggleSources.menubar), nativeToggleSourceSha256[nativeMenubarPath]);
  verify(nativeMenuPath, digest(nativeToggleSources.menu), nativeToggleSourceSha256[nativeMenuPath]);
  verify(nativeMenuActionsPath, digest(nativeToggleSources.actions), nativeToggleSourceSha256[nativeMenuActionsPath]);
  const nativeTogglePatched = patchNativeToggleSources(nativeToggleSources);
  const browserPatched = insertBefore(browser, '\t\treturn value / (this.preventZoom',
    `\t\tif (isNative && !isMacintosh && !this.isAuxiliary) { value = (this.element?.closest('.rb-main-menu-above') ? ${titlebarAboveHeight} : ${titlebarHeight}) + (this.element?.closest('.rb-navigation-top') ? ${navigationBarTopHeight} : 0); }\n`);
  const nativePatched = replaceOriginal(native, 'Math.round(height * getZoomFactor(getWindow(this.element)))',
    `Math.round((this.getId() === Parts.TITLEBAR_PART ? Math.min(height, ${windowControlsHeight}) : height) * getZoomFactor(getWindow(this.element)))`);
  const keyboardPatched = patchCaretKeys(patchKeyboardDefaults(keyboard));
  const keybindingLabelsPatched = patchKeybindingLabels(fs.readFileSync(keybindingLabelsFile, 'utf8'));
  const viewControllerPatched = patchMouseController(viewController);
  const mouseHandlerPatched = patchMouseHandler(mouseHandler);
  const debugEditorPatched = patchDebugEditorActions(debugEditor);
  const breakpointGutterPatched = patchBreakpointLook(patchBreakpointHint(patchBreakpointGutter(breakpointGutter)));
  const editorTabClosePatched = patchEditorTabCloseSource(editorTabClose);
  const editorTabPlacementPatched = patchPreviewTab(patchEditorSideGroupSource(patchEditorTabPlacementSource(editorTabPlacement)));
  const sideTabsPatched = patchTabText(patchEditorTabs(patchEditorSideTabsSource(sideTabs)));
  const sideTitlePatched = patchEditorSideTitleSource(sideTitle);
  const editorTabLimitPatched = patchEditorTabLimitSource(editorTabLimit);
  const welcomePatched = removeWelcomeRegistration(welcome);
  const listPatched = patchListContextMenu(list);
  fs.writeFileSync(path.join(path.dirname(entry), titlebarModule), withStyles(fs.readFileSync(moduleSource, 'utf8')), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileConflictModule), fs.readFileSync(fileConflictSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileTypesModule), fs.readFileSync(fileTypesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), dataSourceDialogStateModule), fs.readFileSync(dataSourceDialogStateSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), connectionTestFeedbackModule), fs.readFileSync(connectionTestFeedbackSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), firstRunFocusModule), fs.readFileSync(firstRunFocusSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), titlebarMenuModule), fs.readFileSync(titlebarMenuSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), filesHeaderModule), fs.readFileSync(filesHeaderSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), settingsCatalogModule), fs.readFileSync(settingsCatalogSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), projectStructureModule), fs.readFileSync(projectStructureSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), sqlConsoleToolbarModule), fs.readFileSync(sqlConsoleToolbarSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), toolWindowLayoutsModule), fs.readFileSync(toolWindowLayoutsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), homeRecentGroupsModule), fs.readFileSync(homeRecentGroupsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), homeRecentIconsModule), fs.readFileSync(homeRecentIconsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), cloneRepositoryModule), fs.readFileSync(cloneRepositorySource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileActionsModule), fs.readFileSync(fileActionsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), editorBannerModule), fs.readFileSync(editorBannerSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), codeVisionModule), fs.readFileSync(codeVisionSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), inlayHintsPageModule), fs.readFileSync(inlayHintsPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), gitDialogsModule), fs.readFileSync(gitDialogsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), gitMenusModule), fs.readFileSync(gitMenusSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), gitWindowModule), fs.readFileSync(gitWindowSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), gitBranchesModule), fs.readFileSync(gitBranchesSource, 'utf8'), { flag: 'wx' });
  for (const { module, source } of debugModules) fs.writeFileSync(path.join(path.dirname(entry), module), fs.readFileSync(source, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), menusToolbarsModule), fs.readFileSync(menusToolbarsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), quickListsPageModule), fs.readFileSync(quickListsPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), settingsTreeModule), fs.readFileSync(settingsTreeSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fontPageModule), fs.readFileSync(fontPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileEncodingsPageModule), fs.readFileSync(fileEncodingsPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), actionsOnSavePageModule), fs.readFileSync(actionsOnSavePageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), codeStylePageModule), fs.readFileSync(codeStylePageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), codeStyleLanguagePagesModule), fs.readFileSync(codeStyleLanguagePagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), newElementModule), fs.readFileSync(newElementSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileTemplatesPageModule), fs.readFileSync(fileTemplatesPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), sqlCodeStylePageModule), fs.readFileSync(sqlCodeStylePageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), postfixPageModule), fs.readFileSync(postfixPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), templateFieldModule), fs.readFileSync(templateFieldSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), runConfigurationsModule), fs.readFileSync(runConfigurationsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), liveTemplatesPageModule), fs.readFileSync(liveTemplatesPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), httpProxyPageModule), fs.readFileSync(httpProxyPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileStatusColorsPageModule), fs.readFileSync(fileStatusColorsPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), commitPageModule), fs.readFileSync(commitPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), issueNavigationPageModule), fs.readFileSync(issueNavigationPageSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), databaseMiscPagesModule), fs.readFileSync(databaseMiscPagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), appearancePagesModule), fs.readFileSync(appearancePagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fileColorsModule), fs.readFileSync(fileColorsSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), recordedPagesModule), fs.readFileSync(recordedPagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), colorSchemeDataModule), fs.readFileSync(colorSchemeDataSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), colorSchemeSamplesModule), fs.readFileSync(colorSchemeSamplesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), colorSchemePagesModule), fs.readFileSync(colorSchemePagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), systemSettingsPagesModule), fs.readFileSync(systemSettingsPagesSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), formatSampleModule), fs.readFileSync(formatSampleSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), fontsModule), withFontFiles(fs.readFileSync(fontsSource, 'utf8')), { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(entry), terminalEnvironmentModule), fs.readFileSync(terminalEnvironmentSource, 'utf8'), { flag: 'wx' });
  fs.writeFileSync(terminalManager, terminalManagerText);
  fs.writeFileSync(browserFile, browserPatched);
  fs.writeFileSync(nativeFile, nativePatched);
  fs.writeFileSync(keyboardFile, keyboardPatched);
  fs.writeFileSync(keybindingLabelsFile, keybindingLabelsPatched);
  fs.writeFileSync(suggestControllerFile, patchJavaCompletionAcceptance(suggestController));
  fs.writeFileSync(welcomeFile, welcomePatched);
  fs.writeFileSync(listFile, patchListMarks(listPatched));
  fs.writeFileSync(viewControllerFile, viewControllerPatched);
  fs.writeFileSync(mouseHandlerFile, mouseHandlerPatched);
  fs.writeFileSync(debugEditorFile, debugEditorPatched);
  fs.writeFileSync(breakpointGutterFile, breakpointGutterPatched);
  fs.writeFileSync(breakpointModeFile, breakpointModePatched);
  fs.writeFileSync(breakpointWidgetFile, breakpointWidgetPatched);
  fs.writeFileSync(debugServiceFile, debugServicePatched);
  fs.writeFileSync(valueTooltipFile, valueTooltipPatched);
  for (const [file, text] of exitPatched) fs.writeFileSync(file, text);
  fs.writeFileSync(editorTabCloseFile, editorTabClosePatched);
  fs.writeFileSync(editorTabPlacementFile, editorTabPlacementPatched);
  fs.writeFileSync(sideTabsFile, sideTabsPatched);
  fs.writeFileSync(sideTitleFile, sideTitlePatched);
  fs.writeFileSync(editorTabLimitFile, editorTabLimitPatched);
  fs.writeFileSync(ddlTabLabelFile, patchDdlTabLabelSource(ddlTabLabel));
  fs.writeFileSync(editorTabNamesFile, patchEditorTabNamesSource(editorTabNames));
  fs.writeFileSync(ddlToolbarRowFile, patchEditorBreadcrumbs(patchDdlToolbarRowSource(ddlToolbarRow)));
  fs.writeFileSync(schemaCountActionFile, patchTreeCollapse(patchTreeRowMenus(patchLevelRows(patchTreePlace(patchTreeMenuSelection(patchTreeKeys(patchTreeRows(patchSchemaCountAction(schemaCountAction)))))))));
  fs.writeFileSync(editorMinSizeFile, patchEditorMinSizeSource(editorMinSize));
  fs.writeFileSync(lineNumberMenuFile, patchLineNumberMenuSource(lineNumberMenu));
  fs.writeFileSync(problemTooltipFile, patchProblemTooltipSource(problemTooltip));
  fs.writeFileSync(markerLookFile, patchMarkerLookSource(markerLook));
  fs.writeFileSync(aiFeaturesFile, patchAiFeaturesSource(aiFeatures));
  fs.writeFileSync(contextMenuFocusFile, patchContextMenuFocusSource(contextMenuFocus));
  fs.writeFileSync(explorerUndoFile, patchExplorerUndoSource(explorerUndo));
  fs.writeFileSync(undoQuestionFile, patchUndoQuestionSource(undoQuestion));
  for (const { name, text } of detectedIndents) fs.writeFileSync(name, text);
  for (const { name, text } of foldEdges) fs.writeFileSync(name, text);
  for (const { name, text } of commandLists) fs.writeFileSync(name, text);
  for (const { name, text } of diskNews) fs.writeFileSync(name, text);
  for (const { name, text } of manyEdits) fs.writeFileSync(name, text);
  fs.writeFileSync(webviewFrameFile, webviewFramePatched);
  // The clicks of the keymaps (editor-clicks.cjs) go in first, on the pinned text; the Java patches keep their own anchors.
  fs.writeFileSync(javaDefinitionFile, patchJavaNavigationActionTrace(
    patchJavaDefinitionFailureMessage(patchJavaDefinitionPreview(patchClickRoutesSource(javaDefinition)))));
  fs.writeFileSync(javaLinkGestureFile, patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(patchClickGestureSource(javaLinkGesture))));
  fs.writeFileSync(javaNavigationActionFile, patchJavaNavigationActionTrace(javaNavigationAction, false, 'command'));
  fs.writeFileSync(nativeMenubarFile, nativeTogglePatched.menubar);
  fs.writeFileSync(nativeMenuFile, nativeTogglePatched.menu);
  fs.writeFileSync(nativeMenuActionsFile, nativeTogglePatched.actions);
  fs.writeFileSync(entry, patched);
  return { checkout, upstreamCommit: base.codeOssCommit, sourceSha256: digest(patched) };
}

function compiledRegistration(source = fs.readFileSync(moduleSource, 'utf8')) {
  const body = /^\/\/ BEGIN ROCKETBRAIN WORKBENCH\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN WORKBENCH\r?$/m.exec(source)?.[1];
  if (!body) throw new Error('The workbench titlebar module body was not found.');
  const conflictSource = fs.readFileSync(fileConflictSource, 'utf8');
  const conflictBody = /^\/\/ BEGIN ROCKETBRAIN FILE CONFLICT\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE CONFLICT\r?$/m.exec(conflictSource)?.[1];
  if (!conflictBody) throw new Error('The file cache conflict module body was not found.');
  const conflictRegistration = transformSync(conflictBody.replaceAll('\r\n', '\n').replace(/^export class /m, 'class '), {
    loader: 'ts', target: 'es2022', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  }).code;
  const fileTypesBody = /^\/\/ BEGIN ROCKETBRAIN FILE TYPES UI\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE TYPES UI\r?$/m.exec(
    fs.readFileSync(fileTypesSource, 'utf8'))?.[1];
  if (!fileTypesBody) throw new Error('The File Types Settings module body was not found.');
  const fileTypesRegistration = transformSync(fileTypesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const settingsCatalogBody = /^\/\/ BEGIN ROCKETBRAIN SETTINGS CATALOG\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SETTINGS CATALOG\r?$/m.exec(
    fs.readFileSync(settingsCatalogSource, 'utf8'))?.[1];
  if (!settingsCatalogBody) throw new Error('The Workbench settings catalog body was not found.');
  const settingsCatalogRegistration = transformSync(settingsCatalogBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const connectionTestFeedbackBody = /^\/\/ BEGIN ROCKETBRAIN CONNECTION TEST FEEDBACK\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CONNECTION TEST FEEDBACK\r?$/m.exec(
    fs.readFileSync(connectionTestFeedbackSource, 'utf8'))?.[1];
  if (!connectionTestFeedbackBody) throw new Error('The connection test feedback module body was not found.');
  const connectionTestFeedbackRegistration = transformSync(connectionTestFeedbackBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const firstRunFocusBody = /^\/\/ BEGIN ROCKETBRAIN FIRST RUN FOCUS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FIRST RUN FOCUS\r?$/m.exec(
    fs.readFileSync(firstRunFocusSource, 'utf8'))?.[1];
  if (!firstRunFocusBody) throw new Error('The first-run focus module body was not found.');
  const firstRunFocusRegistration = transformSync(firstRunFocusBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const titlebarMenuBody = /^\/\/ BEGIN ROCKETBRAIN TITLEBAR MENU\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN TITLEBAR MENU\r?$/m.exec(
    fs.readFileSync(titlebarMenuSource, 'utf8'))?.[1];
  if (!titlebarMenuBody) throw new Error('The titlebar menu module body was not found.');
  const titlebarMenuRegistration = transformSync(titlebarMenuBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const filesHeaderBody = /^\/\/ BEGIN ROCKETBRAIN FILES HEADER\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILES HEADER\r?$/m.exec(
    fs.readFileSync(filesHeaderSource, 'utf8'))?.[1];
  if (!filesHeaderBody) throw new Error('The Files header module body was not found.');
  const filesHeaderRegistration = transformSync(filesHeaderBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const projectStructureBody = /^\/\/ BEGIN ROCKETBRAIN PROJECT STRUCTURE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN PROJECT STRUCTURE\r?$/m.exec(
    fs.readFileSync(projectStructureSource, 'utf8'))?.[1];
  if (!projectStructureBody) throw new Error('The Project Structure module body was not found.');
  const projectStructureRegistration = transformSync(projectStructureBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const sqlConsoleToolbarBody = /^\/\/ BEGIN ROCKETBRAIN SQL CONSOLE TOOLBAR\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SQL CONSOLE TOOLBAR\r?$/m.exec(
    fs.readFileSync(sqlConsoleToolbarSource, 'utf8'))?.[1];
  if (!sqlConsoleToolbarBody) throw new Error('The SQL console toolbar module body was not found.');
  const sqlConsoleToolbarRegistration = transformSync(sqlConsoleToolbarBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const toolWindowLayoutsBody = /^\/\/ BEGIN ROCKETBRAIN TOOL WINDOW LAYOUTS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN TOOL WINDOW LAYOUTS\r?$/m.exec(
    fs.readFileSync(toolWindowLayoutsSource, 'utf8'))?.[1];
  if (!toolWindowLayoutsBody) throw new Error('The tool window layout module body was not found.');
  const toolWindowLayoutsRegistration = transformSync(toolWindowLayoutsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const homeRecentGroupsBody = /^\/\/ BEGIN ROCKETBRAIN HOME RECENT GROUPS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN HOME RECENT GROUPS\r?$/m.exec(
    fs.readFileSync(homeRecentGroupsSource, 'utf8'))?.[1];
  if (!homeRecentGroupsBody) throw new Error('The home recent groups module body was not found.');
  const homeRecentGroupsRegistration = transformSync(homeRecentGroupsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const homeRecentIconsBody = /^\/\/ BEGIN ROCKETBRAIN HOME RECENT ICONS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN HOME RECENT ICONS\r?$/m.exec(
    fs.readFileSync(homeRecentIconsSource, 'utf8'))?.[1];
  if (!homeRecentIconsBody) throw new Error('The home recent icons module body was not found.');
  const homeRecentIconsRegistration = transformSync(homeRecentIconsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const cloneRepositoryBody = /^\/\/ BEGIN ROCKETBRAIN CLONE REPOSITORY\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CLONE REPOSITORY\r?$/m.exec(
    fs.readFileSync(cloneRepositorySource, 'utf8'))?.[1];
  if (!cloneRepositoryBody) throw new Error('The clone repository module body was not found.');
  const cloneRepositoryRegistration = transformSync(cloneRepositoryBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fileActionsBody = /^\/\/ BEGIN ROCKETBRAIN FILE ACTIONS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE ACTIONS\r?$/m.exec(
    fs.readFileSync(fileActionsSource, 'utf8'))?.[1];
  if (!fileActionsBody) throw new Error('The file actions module body was not found.');
  const fileActionsRegistration = transformSync(fileActionsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const editorBannerBody = /^\/\/ BEGIN ROCKETBRAIN EDITOR BANNER\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN EDITOR BANNER\r?$/m.exec(
    fs.readFileSync(editorBannerSource, 'utf8'))?.[1];
  if (!editorBannerBody) throw new Error('The editor banner module body was not found.');
  const editorBannerRegistration = transformSync(editorBannerBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const codeVisionBody = /^\/\/ BEGIN ROCKETBRAIN CODE VISION\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CODE VISION\r?$/m.exec(
    fs.readFileSync(codeVisionSource, 'utf8'))?.[1];
  if (!codeVisionBody) throw new Error('The code vision module body was not found.');
  const codeVisionRegistration = transformSync(codeVisionBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const inlayHintsPageBody = /^\/\/ BEGIN ROCKETBRAIN INLAY HINTS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN INLAY HINTS PAGE\r?$/m.exec(
    fs.readFileSync(inlayHintsPageSource, 'utf8'))?.[1];
  if (!inlayHintsPageBody) throw new Error('The Inlay Hints Settings module body was not found.');
  const inlayHintsPageRegistration = transformSync(inlayHintsPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const gitDialogsBody = /^\/\/ BEGIN ROCKETBRAIN GIT DIALOGS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN GIT DIALOGS\r?$/m.exec(
    fs.readFileSync(gitDialogsSource, 'utf8'))?.[1];
  if (!gitDialogsBody) throw new Error('The Git dialogs module body was not found.');
  const gitDialogsRegistration = transformSync(gitDialogsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const gitMenusBody = /^\/\/ BEGIN ROCKETBRAIN GIT MENUS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN GIT MENUS\r?$/m.exec(
    fs.readFileSync(gitMenusSource, 'utf8'))?.[1];
  if (!gitMenusBody) throw new Error('The Git menus module body was not found.');
  const gitMenusRegistration = transformSync(gitMenusBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const gitWindowBody = /^\/\/ BEGIN ROCKETBRAIN GIT WINDOW\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN GIT WINDOW\r?$/m.exec(
    fs.readFileSync(gitWindowSource, 'utf8'))?.[1];
  if (!gitWindowBody) throw new Error('The Git tool window module body was not found.');
  const gitWindowRegistration = transformSync(gitWindowBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const gitBranchesBody = /^\/\/ BEGIN ROCKETBRAIN GIT BRANCHES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN GIT BRANCHES\r?$/m.exec(
    fs.readFileSync(gitBranchesSource, 'utf8'))?.[1];
  if (!gitBranchesBody) throw new Error('The Git branches popup module body was not found.');
  const gitBranchesRegistration = transformSync(gitBranchesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const debugRegistration = debugModules.map(({ tag, source }) => {
    const body = new RegExp(`^// BEGIN ROCKETBRAIN ${tag}\\r?\\n([\\s\\S]+?)^// END ROCKETBRAIN ${tag}\\r?$`, 'm').exec(fs.readFileSync(source, 'utf8'))?.[1];
    if (!body) throw new Error(`The body of the module ${tag} was not found.`);
    return transformSync(body.replaceAll('\r\n', '\n').replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  }).join('\n');
  const menusToolbarsBody = /^\/\/ BEGIN ROCKETBRAIN MENUS AND TOOLBARS UI\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN MENUS AND TOOLBARS UI\r?$/m.exec(
    fs.readFileSync(menusToolbarsSource, 'utf8'))?.[1];
  if (!menusToolbarsBody) throw new Error('The Menus and Toolbars Settings module body was not found.');
  const menusToolbarsRegistration = transformSync(menusToolbarsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const quickListsPageBody = /^\/\/ BEGIN ROCKETBRAIN QUICK LISTS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN QUICK LISTS PAGE\r?$/m.exec(
    fs.readFileSync(quickListsPageSource, 'utf8'))?.[1];
  if (!quickListsPageBody) throw new Error('The Quick Lists Settings module body was not found.');
  const quickListsPageRegistration = transformSync(quickListsPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const settingsTreeBody = /^\/\/ BEGIN ROCKETBRAIN SETTINGS TREE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SETTINGS TREE\r?$/m.exec(
    fs.readFileSync(settingsTreeSource, 'utf8'))?.[1];
  if (!settingsTreeBody) throw new Error('The Settings tree module body was not found.');
  const settingsTreeRegistration = transformSync(settingsTreeBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fontPageBody = /^\/\/ BEGIN ROCKETBRAIN FONT PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FONT PAGE\r?$/m.exec(
    fs.readFileSync(fontPageSource, 'utf8'))?.[1];
  if (!fontPageBody) throw new Error('The Font Settings module body was not found.');
  const fontPageRegistration = transformSync(fontPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fileEncodingsPageBody = /^\/\/ BEGIN ROCKETBRAIN FILE ENCODINGS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE ENCODINGS PAGE\r?$/m.exec(
    fs.readFileSync(fileEncodingsPageSource, 'utf8'))?.[1];
  if (!fileEncodingsPageBody) throw new Error('The File Encodings Settings module body was not found.');
  const fileEncodingsPageRegistration = transformSync(fileEncodingsPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const actionsOnSavePageBody = /^\/\/ BEGIN ROCKETBRAIN ACTIONS ON SAVE PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN ACTIONS ON SAVE PAGE\r?$/m.exec(
    fs.readFileSync(actionsOnSavePageSource, 'utf8'))?.[1];
  if (!actionsOnSavePageBody) throw new Error('The Actions on Save Settings module body was not found.');
  const actionsOnSavePageRegistration = transformSync(actionsOnSavePageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const codeStylePageBody = /^\/\/ BEGIN ROCKETBRAIN CODE STYLE PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CODE STYLE PAGE\r?$/m.exec(
    fs.readFileSync(codeStylePageSource, 'utf8'))?.[1];
  if (!codeStylePageBody) throw new Error('The Code Style Settings module body was not found.');
  const codeStylePageRegistration = transformSync(codeStylePageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const codeStyleLanguagePagesBody = /^\/\/ BEGIN ROCKETBRAIN CODE STYLE LANGUAGE PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CODE STYLE LANGUAGE PAGES\r?$/m.exec(
    fs.readFileSync(codeStyleLanguagePagesSource, 'utf8'))?.[1];
  if (!codeStyleLanguagePagesBody) throw new Error('The Code Style language pages module body was not found.');
  const codeStyleLanguagePagesRegistration = transformSync(codeStyleLanguagePagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const newElementBody = /^\/\/ BEGIN ROCKETBRAIN NEW ELEMENT\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN NEW ELEMENT\r?$/m.exec(
    fs.readFileSync(newElementSource, 'utf8'))?.[1];
  if (!newElementBody) throw new Error('The New popups module body was not found.');
  const newElementRegistration = transformSync(newElementBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fileTemplatesPageBody = /^\/\/ BEGIN ROCKETBRAIN FILE TEMPLATES PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE TEMPLATES PAGE\r?$/m.exec(
    fs.readFileSync(fileTemplatesPageSource, 'utf8'))?.[1];
  if (!fileTemplatesPageBody) throw new Error('The File and Code Templates page module body was not found.');
  const fileTemplatesPageRegistration = transformSync(fileTemplatesPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const sqlCodeStylePageBody = /^\/\/ BEGIN ROCKETBRAIN SQL CODE STYLE PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SQL CODE STYLE PAGE\r?$/m.exec(
    fs.readFileSync(sqlCodeStylePageSource, 'utf8'))?.[1];
  if (!sqlCodeStylePageBody) throw new Error('The SQL Code Style Settings module body was not found.');
  const sqlCodeStylePageRegistration = transformSync(sqlCodeStylePageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const postfixPageBody = /^\/\/ BEGIN ROCKETBRAIN POSTFIX COMPLETION PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN POSTFIX COMPLETION PAGE\r?$/m.exec(
    fs.readFileSync(postfixPageSource, 'utf8'))?.[1];
  if (!postfixPageBody) throw new Error('The Postfix Completion Settings module body was not found.');
  const postfixPageRegistration = transformSync(postfixPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const templateFieldBody = /^\/\/ BEGIN ROCKETBRAIN TEMPLATE FIELD\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN TEMPLATE FIELD\r?$/m.exec(
    fs.readFileSync(templateFieldSource, 'utf8'))?.[1];
  if (!templateFieldBody) throw new Error('The Settings template field module body was not found.');
  const templateFieldRegistration = transformSync(templateFieldBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const runConfigurationsBody = /^\/\/ BEGIN ROCKETBRAIN RUN CONFIGURATIONS DIALOG\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN RUN CONFIGURATIONS DIALOG\r?$/m.exec(
    fs.readFileSync(runConfigurationsSource, 'utf8'))?.[1];
  if (!runConfigurationsBody) throw new Error('The Run/Debug Configurations dialog module body was not found.');
  const runConfigurationsRegistration = transformSync(runConfigurationsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const liveTemplatesPageBody = /^\/\/ BEGIN ROCKETBRAIN LIVE TEMPLATES PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN LIVE TEMPLATES PAGE\r?$/m.exec(
    fs.readFileSync(liveTemplatesPageSource, 'utf8'))?.[1];
  if (!liveTemplatesPageBody) throw new Error('The Live Templates Settings module body was not found.');
  const liveTemplatesPageRegistration = transformSync(liveTemplatesPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const httpProxyPageBody = /^\/\/ BEGIN ROCKETBRAIN HTTP PROXY PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN HTTP PROXY PAGE\r?$/m.exec(
    fs.readFileSync(httpProxyPageSource, 'utf8'))?.[1];
  if (!httpProxyPageBody) throw new Error('The HTTP Proxy Settings module body was not found.');
  const httpProxyPageRegistration = transformSync(httpProxyPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fileStatusColorsPageBody = /^\/\/ BEGIN ROCKETBRAIN FILE STATUS COLORS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE STATUS COLORS PAGE\r?$/m.exec(
    fs.readFileSync(fileStatusColorsPageSource, 'utf8'))?.[1];
  if (!fileStatusColorsPageBody) throw new Error('The File Status Colors Settings module body was not found.');
  const fileStatusColorsPageRegistration = transformSync(fileStatusColorsPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const commitPageBody = /^\/\/ BEGIN ROCKETBRAIN COMMIT PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN COMMIT PAGE\r?$/m.exec(
    fs.readFileSync(commitPageSource, 'utf8'))?.[1];
  if (!commitPageBody) throw new Error('The Commit Settings module body was not found.');
  const commitPageRegistration = transformSync(commitPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const issueNavigationPageBody = /^\/\/ BEGIN ROCKETBRAIN ISSUE NAVIGATION PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN ISSUE NAVIGATION PAGE\r?$/m.exec(
    fs.readFileSync(issueNavigationPageSource, 'utf8'))?.[1];
  if (!issueNavigationPageBody) throw new Error('The Issue Navigation Settings module body was not found.');
  const issueNavigationPageRegistration = transformSync(issueNavigationPageBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const databaseMiscPagesBody = /^\/\/ BEGIN ROCKETBRAIN DATABASE MISC PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN DATABASE MISC PAGES\r?$/m.exec(
    fs.readFileSync(databaseMiscPagesSource, 'utf8'))?.[1];
  if (!databaseMiscPagesBody) throw new Error('The Database Explorer and Other Settings module body was not found.');
  const databaseMiscPagesRegistration = transformSync(databaseMiscPagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const appearancePagesBody = /^\/\/ BEGIN ROCKETBRAIN APPEARANCE PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN APPEARANCE PAGES\r?$/m.exec(
    fs.readFileSync(appearancePagesSource, 'utf8'))?.[1];
  if (!appearancePagesBody) throw new Error('The Appearance & Behavior Settings module body was not found.');
  const appearancePagesRegistration = transformSync(appearancePagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const fileColorsBody = /^\/\/ BEGIN ROCKETBRAIN FILE COLORS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE COLORS\r?$/m.exec(
    fs.readFileSync(fileColorsSource, 'utf8'))?.[1];
  if (!fileColorsBody) throw new Error('The File Colors module body was not found.');
  const fileColorsRegistration = transformSync(fileColorsBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const recordedPagesBody = /^\/\/ BEGIN ROCKETBRAIN RECORDED PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN RECORDED PAGES\r?$/m.exec(
    fs.readFileSync(recordedPagesSource, 'utf8'))?.[1];
  if (!recordedPagesBody) throw new Error('The recorded pages module body was not found.');
  const recordedPagesRegistration = transformSync(recordedPagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const colorSchemeDataBody = /^\/\/ BEGIN ROCKETBRAIN COLOR SCHEME DATA\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN COLOR SCHEME DATA\r?$/m.exec(
    fs.readFileSync(colorSchemeDataSource, 'utf8'))?.[1];
  if (!colorSchemeDataBody) throw new Error('The Color Scheme data module body was not found.');
  const colorSchemeDataRegistration = transformSync(colorSchemeDataBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const colorSchemeSamplesBody = /^\/\/ BEGIN ROCKETBRAIN COLOR SCHEME SAMPLES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN COLOR SCHEME SAMPLES\r?$/m.exec(
    fs.readFileSync(colorSchemeSamplesSource, 'utf8'))?.[1];
  if (!colorSchemeSamplesBody) throw new Error('The Color Scheme samples module body was not found.');
  const colorSchemeSamplesRegistration = transformSync(colorSchemeSamplesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const colorSchemePagesBody = /^\/\/ BEGIN ROCKETBRAIN COLOR SCHEME PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN COLOR SCHEME PAGES\r?$/m.exec(
    fs.readFileSync(colorSchemePagesSource, 'utf8'))?.[1];
  if (!colorSchemePagesBody) throw new Error('The Color Scheme pages module body was not found.');
  const colorSchemePagesRegistration = transformSync(colorSchemePagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const systemSettingsPagesBody = /^\/\/ BEGIN ROCKETBRAIN SYSTEM SETTINGS PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SYSTEM SETTINGS PAGES\r?$/m.exec(
    fs.readFileSync(systemSettingsPagesSource, 'utf8'))?.[1];
  if (!systemSettingsPagesBody) throw new Error('The System Settings pages module body was not found.');
  const systemSettingsPagesRegistration = transformSync(systemSettingsPagesBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const formatSampleBody = /^\/\/ BEGIN ROCKETBRAIN FORMAT SAMPLE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FORMAT SAMPLE\r?$/m.exec(
    fs.readFileSync(formatSampleSource, 'utf8'))?.[1];
  if (!formatSampleBody) throw new Error('The format sample module body was not found.');
  const formatSampleRegistration = transformSync(formatSampleBody.replaceAll('\r\n', '\n')
    .replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  const terminalVariables = /^\/\/ BEGIN ROCKETBRAIN TERMINAL ENVIRONMENT\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN TERMINAL ENVIRONMENT\r?$/m.exec(
    fs.readFileSync(terminalEnvironmentSource, 'utf8'))?.[1];
  if (!terminalVariables) throw new Error('The terminal environment module body was not found.');
  const registration = transformSync(`const ISecretStorageService = pe("secretStorageService");\n${terminalVariables.replace(/^export /gm, '')}\n` + withStyles(body.replaceAll('\r\n', '\n')), {
    loader: 'ts',
    target: 'es2022',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  }).code;
  // These names identify the contribution services in the exact digest verified below.
  // D is ContextKeyExpr in that pinned bundle; the injected module needs it during startup.
  // The classes of the Debug tool window (VSBuffer, CodeEditorWidget, Expression) come only with the source build.
  return `;((DisposableStore,URI,MenuId,MenuRegistry,IActionWidgetService,ICommandService,IContextKeyService,ContextKeyExpr,INotificationService,registerWorkbenchContribution2,WorkbenchPhase,IViewDescriptorService,IExtensionService,IWorkbenchLayoutService,IAuxiliaryWindowService,IViewsService,ViewContainerLocation,Parts,Position,IQuickInputService,Registry,QuickAccessExtensions,CommandsRegistry,IEditorService,IEditorGroupsService,IWorkspaceContextService,IListService,IWorkspacesService,IWorkspaceTrustManagementService,EditorsOrder,DiffEditorWidget,EditorOption,CancellationTokenSource,workingCopyHistory,IHistoryService,IExplorerService,IClipboardService,isWindows,ISCMService,IConfigurationService,IExtensionsWorkbenchService,IExtensionGalleryService,IWorkbenchExtensionEnablementService,IFileDialogService,IKeybindingService,IKeybindingEditingService,IWebviewService,ISearchService,IHostService,IStatusbarService,ITextFileService,IFileService,INativeHostService,IAccessibilitySignalService,IThemeService,ILifecycleService,ConfigurationTarget,EnablementState,ICustomEditorLabelService,IDebugService,IModelService,ITextModelService,IOpenerService,IInstantiationService,VSBuffer,CodeEditorWidget,Expression,IMarkerService,ILanguageFeaturesService,ILanguageService)=>{\n${conflictRegistration}\n${fileTypesRegistration}\n${colorSchemeDataRegistration}\n${recordedPagesRegistration}\n${codeStyleLanguagePagesRegistration}\n${newElementRegistration}\n${fileTemplatesPageRegistration}\n${settingsCatalogRegistration}\n${connectionTestFeedbackRegistration}\n${firstRunFocusRegistration}\n${titlebarMenuRegistration}\n${filesHeaderRegistration}\n${projectStructureRegistration}\n${sqlConsoleToolbarRegistration}\n${toolWindowLayoutsRegistration}\n${homeRecentGroupsRegistration}\n${homeRecentIconsRegistration}${cloneRepositoryRegistration}${fileActionsRegistration}${editorBannerRegistration}\n${codeVisionRegistration}\n${inlayHintsPageRegistration}\n${gitDialogsRegistration}\n${gitMenusRegistration}\n${gitWindowRegistration}\n${gitBranchesRegistration}\n${debugRegistration}\n${menusToolbarsRegistration}\n${quickListsPageRegistration}\n${settingsTreeRegistration}\n${codeStylePageRegistration}\n${actionsOnSavePageRegistration}\n${fontPageRegistration}\n${fileEncodingsPageRegistration}\n${sqlCodeStylePageRegistration}\n${postfixPageRegistration}\n${templateFieldRegistration}\n${runConfigurationsRegistration}\n${liveTemplatesPageRegistration}\n${httpProxyPageRegistration}\n${fileStatusColorsPageRegistration}\n${commitPageRegistration}\n${issueNavigationPageRegistration}\n${databaseMiscPagesRegistration}\n${appearancePagesRegistration}\n${systemSettingsPagesRegistration}\n${formatSampleRegistration}\n${fileColorsRegistration}\n${colorSchemeSamplesRegistration}\n${colorSchemePagesRegistration}\n${registration}})(P,L,F,De,Xd,ye,ne,D,Ae,st,rt,Co,Tt,Ed,YR,hi,{Sidebar:0,Panel:1,AuxiliaryBar:2},{TITLEBAR_PART:"workbench.parts.titlebar",EDITOR_PART:"workbench.parts.editor",STATUSBAR_PART:"workbench.parts.statusbar",ACTIVITYBAR_PART:"workbench.parts.activitybar",SIDEBAR_PART:"workbench.parts.sidebar",AUXILIARYBAR_PART:"workbench.parts.auxiliarybar",PANEL_PART:"workbench.parts.panel"},{LEFT:0,RIGHT:1,BOTTOM:2,TOP:3},tt,he,lm,Ke,le,Dt,We,$o,Dm,Tr,{MOST_RECENTLY_ACTIVE:0},ym,{readOnly:105,emptySelectionClipboard:45},Ne,accessor=>accessor.get(Zx),pe("historyService"),Tl,so,true,Hl,V,bo,Wc,Ba,yn,Fe,spo,gh,zf,mi,Es,_n,Ce,pe("nativeHostService"),pe("accessibilitySignalService"),pe("themeService"),pe("lifecycleService"),{USER:2,WORKSPACE:5},{EnabledGlobally:12,DisabledGlobally:10},pe("customEditorLabelService"),pe("debugService"),pe("modelService"),pe("textModelService"),pe("openerService"),pe("instantiationService"),undefined,undefined,undefined,pe("markerService"),pe("ILanguageFeaturesService"),pe("languageService"));\n`;
}

function patchCompiledWorkbench(appRoot) {
  const entry = path.join(appRoot, compiledEntry);
  const original = fs.readFileSync(entry, 'utf8');
  verify(compiledEntry, digest(original), base.bundleSha256);
  if (!original.includes('Xd=pe("actionWidgetService")')) {
    throw new Error('The pinned Code OSS action widget service binding changed.');
  }
  if (!original.includes('YR=pe("auxiliaryWindowService")')) {
    throw new Error('The pinned Code OSS auxiliary window service binding changed.');
  }
  if (!original.includes('gh=pe("webviewService")')) {
    throw new Error('The pinned Code OSS webview service binding changed.');
  }
  if (!original.includes('zf=pe("searchService")')) {
    throw new Error('The pinned Code OSS search service binding changed.');
  }
  if (!original.includes('mi=pe("hostService")')) {
    throw new Error('The pinned Code OSS host service binding changed.');
  }
  if (!original.includes('Es=pe("statusbarService")')) {
    throw new Error('The pinned Code OSS status bar service binding changed.');
  }
  if (!original.includes('_n=pe("textFileService")') || !original.includes('Ce=pe("fileService")')) {
    throw new Error('The pinned Code OSS text and file service bindings changed.');
  }
  if (!original.includes('var Po=pe("nativeHostService");')) {
    throw new Error('The pinned Code OSS native host service binding changed.');
  }
  if (original.indexOf('function pe(') < 0 ||
      original.indexOf('function pe(') > original.indexOf('var MDo="0_leading",jL=class extends j{')) {
    throw new Error('The pinned Code OSS service decorator is unavailable before workbench registration.');
  }
  const registration = insertBefore(original, 'var MDo="0_leading",jL=class extends j{', compiledRegistration());
  const browserPatched = replaceOriginal(registration, 'return e&&(t=Math.max(t,j$o(xe(this.element))?.height??0)),t/(this.preventZoom',
    `return e&&(t=Math.max(t,j$o(xe(this.element))?.height??0)),this.isAuxiliary||(t=(this.element?.closest(".rb-main-menu-above")?${titlebarAboveHeight}:${titlebarHeight})+(this.element?.closest(".rb-navigation-top")?${navigationBarTopHeight}:0)),t/(this.preventZoom`);
  const titlebarPatched = replaceOriginal(browserPatched, 'let i=Math.round(t*nf(xe(this.element)));i!==this.cachedWindowControlHeight',
    `let i=Math.round((this.getId()==="workbench.parts.titlebar"?Math.min(t,${windowControlsHeight}):t)*nf(xe(this.element)));i!==this.cachedWindowControlHeight`);
  const listPatched = patchListContextMenu(titlebarPatched, true);
  const gesturesPatched = patchMouseHandler(patchMouseController(patchCaretKeys(listPatched, true), true), true);
  const patched = patchDebugEditorActions(
    removeWelcomeRegistration(patchKeyboardDefaults(gesturesPatched, { compiled: true }), true), true);
  const javaHoverPatched = patchBreakpointGutter(patchJavaDefinitionFailureMessage(patchJavaDefinitionPreview(patched, true), true), true);
  const javaGesturePatched = patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(javaHoverPatched, true), true);
  const javaNavigationPatched = patchJavaNavigationActionTrace(javaGesturePatched, true);
  const schemaCountPatched = patchSchemaCountAction(javaNavigationPatched, true);
  const javaCompletionPatched = patchJavaCompletionAcceptance(schemaCountPatched, true);
  const nativeTogglePatched = patchNativeToggleCompiled(javaCompletionPatched);
  const editorTabClosePatched = patchEditorTabCloseCompiled(nativeTogglePatched);
  const editorTabPlacementPatched = patchEditorTabPlacementCompiled(editorTabClosePatched);
  const editorSidePatched = patchEditorSideCompiled(editorTabPlacementPatched);
  const editorTabLimitPatched = patchEditorTabLimitCompiled(editorSidePatched);
  fs.writeFileSync(entry, editorTabLimitPatched);
  return {
    entry: compiledEntry,
    upstreamCommit: base.codeOssCommit,
    originalSha256: base.bundleSha256,
    patchedSha256: digest(editorTabLimitPatched),
    productChecksum: digest(editorTabLimitPatched, 'base64').replace(/=+$/, ''),
  };
}

module.exports = { base, installSourcePatch, patchCompiledWorkbench, compiledRegistration, replaceOriginal, patchListContextMenu, patchJavaDefinitionPreview, patchJavaDefinitionFailureMessage, patchJavaDefinitionGesture, patchJavaNavigationGestureTrace, patchJavaNavigationActionTrace };

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.length === 2 && args[0] === '--source') {
      console.log(JSON.stringify(installSourcePatch(path.resolve(args[1]))));
    } else if (args.length === 1) {
      console.log(JSON.stringify(patchCompiledWorkbench(path.resolve(args[0]))));
    } else {
      throw new Error('Usage: node desktop/patch-workbench.cjs <resources/app> or --source <Code OSS checkout>');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
