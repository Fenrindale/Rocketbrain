'use strict';

// Download JDK… of Setup SDK, Project Structure and New Project: what its dialog (desktop/workbench/rocketbrainDownloadJdk.ts) asks, and the download
// behind it (docs/desktop-05660-download-jdk.md).

const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createJdkCatalog, jdkFolder } = require('./jdk-catalog');
const { installJdk, whyNot } = require('./jdk-install');

const PREFIX = 'rocketbrain.java.jdkDownload.';

/** publish(home) puts the new JDK into the list of SDKs and answers with what the dialogs show of it. */
function createJdkDownload(vscode, { publish, output, home = os.homedir(), catalog = createJdkCatalog(), install = installJdk }) {
  let busy = false;
  const nearest = folder => { let at = folder; while (at && !fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at); return at; };
  return {
    list: async () => (await catalog.list()).map(({ major, isLts, jdks }) => ({ major, isLts, jdks: jdks.map(({ id, vendor, version, size, folder }) => ({ id, vendor, version, size, location: jdkFolder(home, folder, fs.existsSync) })) })),
    check: request => whyNot(request?.folder) ?? '',
    async browse(request) {
      const typed = typeof request?.folder === 'string' && path.isAbsolute(request.folder) ? nearest(request.folder) : home;
      const picked = (await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, defaultUri: vscode.Uri.file(typed), title: 'Select Folder for JDK' }))?.[0];
      return picked?.scheme === 'file' ? picked.fsPath : undefined;
    },
    /** Answers with the new JDK, or with nothing after Cancel. */
    async install(request) {
      if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before downloading a JDK.');
      if (busy) throw Error('A JDK is being downloaded already.');
      const why = whyNot(request?.folder); if (why) throw Error(why);
      busy = true;
      try {
        const made = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Download JDK', cancellable: true }, async (progress, token) => {
          const controller = new AbortController(), { signal } = controller, stop = token.onCancellationRequested(() => controller.abort()); let told = 0;
          if (token.isCancellationRequested) controller.abort();
          try {
            const jdk = await catalog.resolve(request.id, signal); output.appendLine(`Download JDK: ${jdk.url}`);
            return await install(jdk, request.folder, { signal, onProgress(message, share) { progress.report({ message, increment: Math.max(0, share - told) }); told = Math.max(told, share); } });
          } catch (error) { if (signal.aborted) return undefined; output.appendLine(`Download JDK: ${error.stack ?? error}`); throw error; } finally { stop.dispose(); }
        });
        return made && await publish(made);
      } finally { busy = false; }
    }
  };
}

/** The commands of the dialog, and `install(choice)` for the notice of the editor. The options are those of createJdkDownload. */
function registerJdkDownload(vscode, options) {
  const download = createJdkDownload(vscode, options), commands = ['list', 'check', 'browse', 'install'].map(name => vscode.commands.registerCommand(PREFIX + name, request => download[name](request)));
  return { install: download.install, dispose() { for (const command of commands) command.dispose(); } };
}

module.exports = { registerJdkDownload };
