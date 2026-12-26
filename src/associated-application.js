'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

const SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$file = $env:ROCKETBRAIN_OPENED_FILE',
  'Remove-Item Env:ROCKETBRAIN_OPENED_FILE',
  'Invoke-Item -LiteralPath $file'
].join('\n');

/** How Windows is asked to open a file by its path. The path is no part of the command line, so no sign in it can mean anything there. */
function windowsLaunch(file, environment = process.env) {
  // What the editor tells its own processes would start another Electron application as one of them, and the modules of a newer PowerShell do
  // not load in this one.
  const env = Object.fromEntries(Object.entries(environment).filter(([name]) => !/^(?:ELECTRON_|VSCODE_|CHROME_|NODE_OPTIONS$|PSModulePath$)/iu.test(name)));
  // There is no time limit: Windows waits here for the user when it asks which application to take, or whether a downloaded file may be opened.
  return {
    program: path.win32.join(environment.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    options: { cwd: path.win32.dirname(file), env: { ...env, ROCKETBRAIN_OPENED_FILE: file }, stdio: 'ignore', windowsHide: true }
  };
}

function startInWindows(file) {
  const { program, args, options } = windowsLaunch(file);
  return new Promise((resolve, reject) => {
    spawn(program, args, options).once('error', reject).once('exit', code => code === 0 ? resolve() : reject(Error(`Exit code ${code}`)));
  });
}

/**
 * Opens a file in the application that the system has for its type.
 *
 * The editor hands a file over as an address, and Windows finds none whose path has a letter outside ASCII or a # in that form. Such a file is
 * opened by its path.
 */
async function openInAssociatedApplication(vscode, file, { windows = process.platform === 'win32', start = startInWindows } = {}) {
  if (!windows || /^[ -~]*$/u.test(file) && !file.includes('#')) return vscode.env.openExternal(vscode.Uri.file(file));
  try { await start(file); }
  catch { throw Error(`${path.win32.basename(file)} could not be opened. Windows may have no application for this type of file.`); }
  return true;
}

module.exports = { openInAssociatedApplication, windowsLaunch };
