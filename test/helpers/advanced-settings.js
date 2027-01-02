'use strict';

// The settings behind the rows of Advanced Settings and of System Settings that 0.594.0 and 0.595.0 gave a behavior, with their values in a new
// profile (docs/desktop-05940-advanced-settings.md, docs/desktop-05950-advanced-settings-limits.md).

/** Those the workbench registers itself (desktop/workbench/rocketbrainAdvancedSettings.ts). */
const own = {
  'rocketbrain.editor.pasteCopiedLine': 'above',
  'rocketbrain.editor.showZoomIndicator': true,
  'rocketbrain.editor.tabCharacter': 'line',
  'rocketbrain.editor.lineNumberFontDelta': -1,
  'rocketbrain.editor.softWrapLinesLongerThan': 100000,
  'rocketbrain.editor.showLongLinesBanner': true,
  'rocketbrain.editor.moveCaretAfterLineComment': true,
  'rocketbrain.editor.openDeclarationInSameTab': false,
  'rocketbrain.editor.openDeclarationInMainWindow': false,
  'rocketbrain.workbench.openReadmeOnFirstStart': true,
  'rocketbrain.workbench.alwaysShowHeaderIcons': false,
  'rocketbrain.workbench.cyclicLists': true,
  'rocketbrain.workbench.saveWhenIdle': false,
  'rocketbrain.workbench.saveWhenIdleSeconds': 15,
  'rocketbrain.project.enterFocusesEditor': true,
  'rocketbrain.project.collapseNestedRows': true,
  'rocketbrain.project.showScratchesAndConsoles': true,
  'rocketbrain.terminal.shiftEnterSendsEscape': true,
  'rocketbrain.datagrip.newProject.defaultParent': '',
  'rocketbrain.workbench.recentProjectsLimit': 50,
  'rocketbrain.workbench.recentFilesLimit': 50,
  'rocketbrain.workbench.recentLocationsLimit': 25,
  'rocketbrain.localHistory.days': 5,
  'rocketbrain.debugger.recentExpressions': 50,
  'rocketbrain.run.temporaryConfigurationsLimit': 5,
  'rocketbrain.run.confirmRerun': true,
  'rocketbrain.http.requestsLogLimit': 50,
  'rocketbrain.java.codeVision.minimumUsages': 0,
  'rocketbrain.git.safeForcePush': true,
  'rocketbrain.git.warnForcePush': true,
  'rocketbrain.git.skipHooks': false,
  'rocketbrain.git.windowsCertificates': false,
  'rocketbrain.git.openUpdateInfo': true,
  'rocketbrain.git.cloneSubmodules': true,
  'rocketbrain.git.branchNameSymbol': '-',
  'rocketbrain.find.keepScope': false,
};
/** Those of Code OSS. */
const shared = {
  'editor.emptySelectionClipboard': true,
  'editor.renderControlCharacters': true,
  'editor.smartSelect.selectLeadingAndTrailingWhitespace': true,
  'files.simpleDialog.enable': false,
  'terminal.integrated.localEchoEnabled': 'on',
  'terminal.integrated.localEchoLatencyThreshold': 100,
  'terminal.integrated.scrollback': 5000,
  'workbench.editor.doubleClickTabToToggleEditorGroupSizes': 'off',
  'workbench.editor.revealIfOpen': true,
  'workbench.editor.splitSizing': 'split',
};
const all = { ...own, ...shared };

/** A configuration service for the harness of the workbench; `user` holds what was applied. */
const configurationOf = (user = new Map(), more = {}) => {
  const usual = { ...all, ...more };
  return { keys: () => ({ default: Object.keys(usual) }), inspect: key => key in usual ? { defaultValue: usual[key], userValue: user.get(key) } : {},
    getValue: key => user.get(key) ?? usual[key], async updateValue(key, value) { user.set(key, value); } };
};

module.exports = { all, own, shared, configurationOf };
