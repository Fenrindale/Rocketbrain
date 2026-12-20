'use strict';

// Tools > Create Command Line Launcher… of IntelliJ IDEA mode. On Windows IntelliJ IDEA 2026.3 makes no file there: a message names
// the folder of the installed command-line script to put in the Path variable. Rocketbrain does the same with its own script
// (docs/desktop-04200-command-line-launcher.md).
const fs = require('node:fs/promises');
const path = require('node:path');

const COMMAND = 'rocketbrain.tools.createCommandLineLauncher';
const TITLE = 'Configuring Command-Line Launcher';

// The install folder's bin holds the script that runs Rocketbrain from a command line, named as the application:
// <install>\resources\app is the app root, <install>\bin\<applicationName>.cmd the script.
async function launcherOf(appRoot, platform = process.platform) {
  if (typeof appRoot !== 'string' || !appRoot) return undefined;
  const root = await fs.realpath(appRoot).catch(() => undefined);
  if (!root || path.basename(root).toLowerCase() !== 'app' || path.basename(path.dirname(root)).toLowerCase() !== 'resources') return undefined;
  let product;
  try { product = JSON.parse(await fs.readFile(path.join(root, 'product.json'), 'utf8')); } catch { return undefined; }
  const name = typeof product?.applicationName === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/u.test(product.applicationName)
    ? product.applicationName : undefined;
  if (!name) return undefined;
  const bin = path.join(path.dirname(path.dirname(root)), 'bin');
  const script = path.join(bin, platform === 'win32' ? `${name}.cmd` : name);
  const stat = await fs.stat(script).catch(() => undefined);
  return stat?.isFile() ? { bin, name, script } : undefined;
}

function launcherText({ bin, name }) {
  return `Rocketbrain runs from a command line once '${bin}' is in the Path variable. Then '${name}' opens the folders and files named after it.`;
}

function registerCommandLineLauncher(vscode, { platform = process.platform } = {}) {
  return vscode.commands.registerCommand(COMMAND, async () => {
    try {
      const launcher = await launcherOf(vscode.env.appRoot, platform);
      if (!launcher) throw Error('This copy of Rocketbrain has no command-line script. An installed Rocketbrain has one in its bin folder.');
      await vscode.commands.executeCommand('rocketbrain.desktop.messageAlert', { title: TITLE, text: launcherText(launcher) });
      return launcher;
    } catch (error) {
      void vscode.window.showErrorMessage(`${TITLE}: ${error?.message ?? error}`);
      return undefined;
    }
  });
}

module.exports = { COMMAND, TITLE, launcherOf, launcherText, registerCommandLineLauncher };
