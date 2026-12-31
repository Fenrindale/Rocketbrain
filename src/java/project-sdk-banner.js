'use strict';

// "Project JDK is not defined" above a Java file, as IntelliJ IDEA shows it, with the rows of its Setup SDK list
// (desktop/workbench/rocketbrainEditorBanner.ts). The language engine is inside the app and needs nothing from the user.
function registerProjectSdkBanner(vscode, { hasProjectJdk, discoverJdks, describeJdk = jdk => jdk.version, install, save, output }) {
  let working = false, published, timer;

  // Nothing shows during a download or where Java cannot run yet.
  function state() {
    if (working || !vscode.workspace.isTrusted || !vscode.workspace.workspaceFolders?.length ||
        !vscode.workspace.getConfiguration('rocketbrain.java').get('enabled', true)) return '';
    return hasProjectJdk() ? '' : 'jdk';
  }
  function publishBanner() {
    clearTimeout(timer);
    timer = undefined;
    const next = state();
    if (next === published) return next;
    published = next;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'rocketbrain.java.sdkBanner', next)).catch(() => undefined);
    return next;
  }
  // Looking for JDKs reads the disk, so a burst of opened documents checks once.
  function refresh() {
    if (timer) return;
    timer = setTimeout(() => {
      try { publishBanner(); } catch (error) { output.appendLine(`Project JDK: ${error.message}`); }
    }, 250);
    timer.unref?.();
  }
  async function work(task) {
    if (working || !vscode.workspace.isTrusted) return;
    working = true;
    publishBanner();
    try { await task(); }
    finally { working = false; publishBanner(); }
  }

  return {
    refresh, publishBanner,
    // What Setup SDK lists: the JDKs found.
    sdkChoices: () => ({ jdks: discoverJdks().map(jdk => ({ label: describeJdk(jdk), path: jdk.path })) }),
    useJdk: home => work(async () => {
      if (typeof home !== 'string' || !home) throw Error('Choose a JDK.');
      await save(home);
    }),
    addJdkFromDisk: () => work(async () => {
      const selection = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
        title: 'Select Home Directory for JDK' });
      if (selection?.[0]?.scheme === 'file') await save(selection[0].fsPath);
    }),
    // What Download JDK… answered. The new JDK is the one of the project, and Cancel changes nothing.
    install: choice => work(async () => { const home = await install(choice); if (home) await save(home); }),
    dispose: () => clearTimeout(timer)
  };
}

module.exports = { registerProjectSdkBanner };
