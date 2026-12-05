'use strict';

const path = require('node:path');
const { isRocketbrainDesktop } = require('../workspace-mode');
const { discoverDesktopJdk, inspectDesktopRuntime } = require('../java/desktop-runtime');
const { resolveJavaStorage } = require('../java/local-storage');

function createDatabaseJavaHome(context, vscode, { discoverJdk = discoverDesktopJdk } = {}) {
  const configured = () => vscode.workspace.getConfiguration('rocketbrain.java');
  if (!isRocketbrainDesktop(vscode) || vscode.env?.remoteName) {
    return () => configured().get('javaHome');
  }
  const managedEngine = path.join(resolveJavaStorage(context, vscode).globalPath, 'java-engine');
  return () => inspectDesktopRuntime(configured(), managedEngine,
    () => discoverJdk(managedEngine)).jdk?.path;
}

module.exports = { createDatabaseJavaHome };
