'use strict';

const modeKey = 'rocketbrain.workspaceMode';
const desktopDefaultModeKey = 'rocketbrain.desktop.lastMode';
const captureDesktopLayoutCommand = 'rocketbrain.desktop.captureCurrentLayout';
const modes = {
  all: { label: 'All Tools' },
  intellij: { label: 'IntelliJ IDEA', icon: 'code', description: 'Java and Spring', view: 'rocketbrain.project' },
  datagrip: { label: 'DataGrip', icon: 'database', description: 'Databases and SQL', view: 'rocketbrain.databases' }
};

const isRocketbrainDesktop = vscode => ['Rocketbrain', 'Rocketbrain Desktop'].includes(vscode.env?.appName);

async function registerWorkspaceMode(context, vscode, onModeChanged = () => {}, { showAllTools = true } = {}) {
  const desktop = isRocketbrainDesktop(vscode);
  const saved = context.workspaceState.get(modeKey);
  const lastDesktopMode = desktop && context.globalState?.get(desktopDefaultModeKey);
  const defaultMode = desktop && ['intellij', 'datagrip'].includes(lastDesktopMode)
    ? lastDesktopMode : desktop || !showAllTools ? 'intellij' : 'all';
  const restoreSaved = typeof saved === 'string' && Object.hasOwn(modes, saved) && (showAllTools || saved !== 'all');
  let current = restoreSaved ? saved : defaultMode;
  let pending = Promise.resolve();
  const items = new Map();

  function updateStatus() {
    for (const [mode, item] of items) {
      const { label, icon, description } = modes[mode];
      const selected = current === mode;
      item.text = `$(${selected ? 'check' : icon}) ${label}`;
      item.tooltip = selected ? `${label} mode active (${description})` : `Switch to ${label} mode (${description})`;
      item.accessibilityInformation = { label: item.tooltip, role: 'button' };
    }
  }

  for (const [mode, { label, view }] of Object.entries(modes)) {
    if (mode === 'all' && !showAllTools) continue;
    const command = `rocketbrain.mode.${mode}`;
    context.subscriptions.push(vscode.commands.registerCommand(command, () => {
      // Keep rapid clicks ordered across the asynchronous workspace write and view reveal.
      const change = pending.then(async () => {
        if (current !== mode) {
          if (desktop) {
            try {
              await vscode.commands.executeCommand(captureDesktopLayoutCommand);
            } catch (error) {
              // The extension can activate before the Desktop workbench contributes this command.
              if (!/\bcommand\b.*\bnot found\b/i.test(String(error?.message ?? error))) throw error;
            }
          }
          await context.workspaceState.update(modeKey, mode);
          await vscode.commands.executeCommand('setContext', modeKey, mode);
          current = mode;
          updateStatus();
          onModeChanged(current);
          if (desktop) await context.globalState?.update(desktopDefaultModeKey, mode).catch(() => {});
        }
        if (!desktop && view) await vscode.commands.executeCommand(`${view}.focus`);
      });
      pending = change.catch(() => {});
      return change;
    }));

    if (view && !desktop) {
      const item = vscode.window.createStatusBarItem(command, vscode.StatusBarAlignment.Left, 55 - items.size);
      item.name = `Rocketbrain: ${label} Mode`;
      item.command = command;
      items.set(mode, item);
      context.subscriptions.push(item);
    }
  }

  await vscode.commands.executeCommand('setContext', modeKey, current);
  onModeChanged(current);
  if (desktop && restoreSaved && current !== 'all') {
    await context.globalState?.update(desktopDefaultModeKey, current).catch(() => {});
  }
  updateStatus();
  for (const item of items.values()) item.show();
}

module.exports = { registerWorkspaceMode, isRocketbrainDesktop };
