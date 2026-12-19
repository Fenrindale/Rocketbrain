'use strict';

// The Build Module, Rebuild Module and Rebuild rows of the Project view name the module or the package of the folder they are opened
// on (docs/desktop-03920-build-rows.md). The workbench gets the folder of each module with the module's name and the roots of the
// modules; it names the rows itself when the menu opens.
const path = require('node:path');

const ROWS = 'rocketbrain.desktop.projectBuildRows';

/** The module folders with their names, and the roots, as the addresses the Project view gives its rows. */
function projectBuildRows(projects, address) {
  const modules = new Map(), roots = new Set();
  for (const project of Array.isArray(projects) ? projects : []) {
    if (typeof project?.root !== 'string' || !project.root) continue;
    // A module described by an IntelliJ IDEA module file is named after that file, as IntelliJ IDEA names it.
    const name = project.moduleFile ? path.basename(project.moduleFile, path.extname(project.moduleFile)) : project.name;
    if (typeof name === 'string' && name && !modules.has(address(project.root))) modules.set(address(project.root), name.slice(0, 256));
    for (const root of [...project.sourceRoots || [], ...project.moduleRoots || []]) {
      if (typeof root?.path === 'string' && root.path && !root.unavailable) roots.add(address(root.path));
    }
  }
  return { modules: [...modules].slice(0, 2000), roots: [...roots].slice(0, 5000) };
}

function registerProjectBuildRows(vscode, { getProjects, onDidChange }) {
  let sent;
  const send = () => {
    let rows;
    try { rows = projectBuildRows(getProjects(), file => vscode.Uri.file(file).toString()); } catch { return; }
    const text = JSON.stringify(rows);
    if (text === sent) return;
    sent = text;
    Promise.resolve(vscode.commands.executeCommand(ROWS, rows)).catch(() => { sent = undefined; });
  };
  send();
  return onDidChange(send);
}

module.exports = { ROWS, projectBuildRows, registerProjectBuildRows };
