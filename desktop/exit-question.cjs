'use strict';

const crypto = require('node:crypto');

// The question before the IDE ends is the one of the originals (desktop/workbench/rocketbrainExitQuestion.ts). Code OSS asked with a box of
// its own, and only while a key was held down: when a window was closed, for its Exit command and for a detached window. The Exit row of the
// File menu asks first; the command of Code OSS itself ends the IDE at once, as the restart for an update needs it.
const windowPath = 'src/vs/workbench/electron-browser/window.ts';
const windowSha256 = 'bbf0507bba4a3badd207d73212af328ac4341db3dbf4873e77dd487eb7969545';
const windowEdits = [
  ['addDisposableListener, ModifierKeyEmitter, getActiveElement', 'addDisposableListener, getActiveElement'],
  ["import { LifecyclePhase, ILifecycleService,", "import { askBeforeShutdown } from '../browser/rocketbrainExitQuestion.js';\nimport { LifecyclePhase, ILifecycleService,"],
  [`\t\tif (reason === ShutdownReason.CLOSE) {
\t\t\tconst confirmBeforeCloseSetting = this.configurationService.getValue<'always' | 'never' | 'keyboardOnly'>('window.confirmBeforeClose');

\t\t\tconst confirmBeforeClose = confirmBeforeCloseSetting === 'always' || (confirmBeforeCloseSetting === 'keyboardOnly' && ModifierKeyEmitter.getInstance().isModifierPressed);
\t\t\tif (confirmBeforeClose) {

\t\t\t\t// When we need to confirm on close or quit, veto the shutdown
\t\t\t\t// with a long running promise to figure out whether shutdown
\t\t\t\t// can proceed or not.

\t\t\t\treturn veto((async () => {
\t\t\t\t\tlet actualReason: ShutdownReason = reason;
\t\t\t\t\tif (reason === ShutdownReason.CLOSE && !isMacintosh) {
\t\t\t\t\t\tconst windowCount = await this.nativeHostService.getWindowCount();
\t\t\t\t\t\tif (windowCount === 1) {
\t\t\t\t\t\t\tactualReason = ShutdownReason.QUIT; // Windows/Linux: closing last window means to QUIT
\t\t\t\t\t\t}
\t\t\t\t\t}

\t\t\t\t\tlet confirmed = true;
\t\t\t\t\tif (confirmBeforeClose) {
\t\t\t\t\t\tconfirmed = await this.instantiationService.invokeFunction(accessor => NativeWindow.confirmOnShutdown(accessor, actualReason));
\t\t\t\t\t}

\t\t\t\t\t// Progress for long running shutdown
\t\t\t\t\tif (confirmed) {
\t\t\t\t\t\tthis.progressOnBeforeShutdown(reason);
\t\t\t\t\t}

\t\t\t\t\treturn !confirmed;
\t\t\t\t})(), 'veto.confirmBeforeClose');
\t\t\t}
\t\t}
`, `\t\t// The progress starts after the answer: it would count as a task that still runs.
\t\tconst asked = askBeforeShutdown(reason);
\t\tif (asked) {
\t\t\treturn veto(asked.then(stays => {
\t\t\t\tif (!stays) {
\t\t\t\t\tthis.progressOnBeforeShutdown(reason);
\t\t\t\t}

\t\t\t\treturn stays;
\t\t\t}), 'veto.confirmBeforeClose');
\t\t}
`]
];

const commandPath = 'src/vs/workbench/electron-browser/desktop.contribution.ts';
const commandSha256 = '35f26aa6eb7c8e9820d788f83ca7d8597c042b12f03a21d02456c04f55b69c62';
const commandEdits = [
  ["import { IConfigurationService } from '../../platform/configuration/common/configuration.js';\nimport { ShutdownReason } from '../services/lifecycle/common/lifecycle.js';\nimport { NativeWindow } from './window.js';\nimport { ModifierKeyEmitter } from '../../base/browser/dom.js';\n", ''],
  [`\t\t\tconst configurationService = accessor.get(IConfigurationService);

\t\t\tconst confirmBeforeClose = configurationService.getValue<'always' | 'never' | 'keyboardOnly'>('window.confirmBeforeClose');
\t\t\tif (confirmBeforeClose === 'always' || (confirmBeforeClose === 'keyboardOnly' && ModifierKeyEmitter.getInstance().isModifierPressed)) {
\t\t\t\tconst confirmed = await NativeWindow.confirmOnShutdown(accessor, ShutdownReason.QUIT);
\t\t\t\tif (!confirmed) {
\t\t\t\t\treturn; // quit prevented by user
\t\t\t\t}
\t\t\t}
`, ''],
  ["\t\t\tid: 'workbench.action.quit',\n\t\t\ttitle: localize({ key: 'miExit'", "\t\t\tid: 'rocketbrain.desktop.exit',\n\t\t\ttitle: localize({ key: 'miExit'"]
];

const detachedPath = 'src/vs/workbench/services/auxiliaryWindow/browser/auxiliaryWindowService.ts';
const detachedSha256 = 'fce15cf3528fbb1618170a42682e7fc4da3161148eb3d2495d36e4218a45688a';
// What is in a detached window goes back into the main one, so closing it ends nothing. Its document makes elements in the main window, where they
// have to come from, and does not refuse: the empty editor and the comparison tab could not be shown in a window of their own.
const detachedEdits = [
  [`document.createElement = function () {
\t\t\t// Disallow \`createElement\` because it would create
\t\t\t// HTML Elements in the "wrong" context and break
\t\t\t// code that does "instanceof HTMLElement" etc.
\t\t\tthrow new Error('Not allowed to create elements in child window JavaScript context. Always use the main window so that "xyz instanceof HTMLElement" continues to work.');
\t\t};
`, 'document.createElement = mainWindow.document.createElement.bind(mainWindow.document);\n'],
  ['EventType, ModifierKeyEmitter, addDisposableListener', 'EventType, addDisposableListener'],
  ["confirmBeforeCloseSetting === 'always' || (confirmBeforeCloseSetting === 'keyboardOnly' && ModifierKeyEmitter.getInstance().isModifierPressed);", "confirmBeforeCloseSetting === 'always';"]
];

const terminalPath = 'src/vs/workbench/contrib/terminal/browser/terminalService.ts';
const terminalSha256 = '9905ecc1bab807ec1746629cecffec1a61c181944b60783460a568ad77643457';
// The terminals are ready for the end before the answer is there. After Cancel they went on as if the window were closing: their tabs were not
// kept any more, and the tool window stayed open without the last of them.
const terminalListener = "\t\tthis._register(_lifecycleService.onBeforeShutdown(async e => e.veto(this._onBeforeShutdown(e.reason), 'veto.terminal')));\n";
const terminalEdits = [[terminalListener, `${terminalListener}\t\tthis._register(_lifecycleService.onShutdownVeto(() => { this._isShuttingDown = false; }));\n`]];

// Tools > Terminal > Close session when it ends. The finished tab stays read-only until explicitly closed.
// Consult the setting at exit; preserve the launch configuration (including an explicit false) across relaunches.
const instancePath = 'src/vs/workbench/contrib/terminal/browser/terminalInstance.ts';
const instanceSha256 = '770034af39e15411a71f87c68b973320b53b669bf28848a1247bd99a7339cdda';
const instanceEdits = [
  ['private _isExiting: boolean;', 'private _isExiting: boolean;\n\tprivate _keepFinishedSession = false;'],
  ['const waitOnExit = this.waitOnExit;', `const config = this.shellLaunchConfig;
\t\tthis._keepFinishedSession = this.waitOnExit === undefined && this.target === TerminalLocation.Panel &&
\t\t\tthis._processManager.processState !== ProcessState.KilledByUser && this._processManager.processState !== ProcessState.KilledDuringLaunch &&
\t\t\tconfig.type !== 'Task' && !config.isFeatureTerminal && !config.isExtensionOwnedTerminal &&
\t\t\t!config.extHostTerminalId && !config.customPtyImplementation && !config.hideFromUser && !config.attachPersistentProcess &&
\t\t\tthis._configurationService.getValue<boolean>('rocketbrain.terminal.closeSessionWhenItEnds') === false;
\t\tconst waitOnExit = this._keepFinishedSession ? 'Session finished.' : this.waitOnExit;`],
  // When the view attaches after the process exited it calls this same method again.
  ['if (xterm.textarea && !this._pressAnyKeyToCloseListener) {', 'if (!this._keepFinishedSession && xterm.textarea && !this._pressAnyKeyToCloseListener) {'],
  ['if (this._isExiting && this._shellLaunchConfig.waitOnExit) {', `if (this._isExiting && (this._shellLaunchConfig.waitOnExit || this._keepFinishedSession)) {
\t\t\t\tthis._keepFinishedSession = false;`],
];

const openingPath = 'src/vs/workbench/browser/actions/workspaceCommands.ts';
const openingSha256 = 'ebc4b2a3f48e9263dae2c2a9b87e21d4dcf98bc5a83a7de69a0b92e8d4de9aac';
// vscode.openFolder answered the same whether the window took the folder or stayed because of a running program. Now it asks about the programs first
// and answers false after Cancel, as those who open a folder expect it.
const openingCall = "\t\treturn commandService.executeCommand('_files.windowOpen', [workspaceToOpen, ...filesToOpen], options);\n";
const openingEdits = [
  ["import { ILocalizedString } from '../../../platform/action/common/action.js';\n", "import { ILocalizedString } from '../../../platform/action/common/action.js';\nimport { askBeforeOpening } from '../rocketbrainExitQuestion.js';\n"],
  [openingCall, `\t\tconst open = () => commandService.executeCommand('_files.windowOpen', [workspaceToOpen, ...filesToOpen], options);
\t\tconst asked = askBeforeOpening(uri, options);
\t\treturn asked ? asked.then(stays => stays ? false : open()) : open();
`]
];

function patchText(source, changes) {
  return changes.reduce((text, [from, to]) => {
    if (text.split(from).length !== 2) throw new Error('A pinned place of the question before the exit is missing or repeated.');
    return text.replace(from, () => to);
  }, source);
}
const patcher = (name, sha256, changes) => source => {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sha256) throw new Error(`Unexpected original ${name} (SHA-256 ${received}).`);
  return patchText(normalized, changes);
};

module.exports = { windowPath, windowEdits, patchWindow: patcher(windowPath, windowSha256, windowEdits),
  commandPath, commandEdits, patchCommand: patcher(commandPath, commandSha256, commandEdits),
  detachedPath, detachedEdits, patchDetached: patcher(detachedPath, detachedSha256, detachedEdits),
  terminalPath, terminalEdits, patchTerminal: patcher(terminalPath, terminalSha256, terminalEdits),
  instancePath, patchInstance: patcher(instancePath, instanceSha256, instanceEdits),
  openingPath, openingEdits, patchOpening: patcher(openingPath, openingSha256, openingEdits), patchText };
