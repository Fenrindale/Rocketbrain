'use strict';

// A folder without a build file: the Java engine works out its source folders from one Java file that it is given when it starts,
// and looks only beside the folder it finds. Without such a file it takes the folder of the first class for a source folder.

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SKIPPED = '**/{node_modules,.git,build,target,bin,out,.gradle}/**';
const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', '.classpath'];
const inside = (root, file) => { const relative = path.relative(root, file); return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative); };

async function triggerFiles(vscode) {
  const found = [];
  if (!vscode.workspace.findFiles || !vscode.RelativePattern) return found;
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    if (folder.uri.scheme !== 'file') continue;
    const open = vscode.workspace.textDocuments?.find(document => document.languageId === 'java' && document.uri.scheme === 'file' && inside(folder.uri.fsPath, document.uri.fsPath));
    let file = open?.uri;
    for (const pattern of ['src/main/java/**/*.java', 'src/**/*.java', '**/*.java']) {
      if (file) break;
      [file] = await Promise.resolve(vscode.workspace.findFiles(new vscode.RelativePattern(folder, pattern), SKIPPED, 1)).catch(() => []) ?? [];
    }
    if (file) found.push(file.toString());
  }
  return found;
}

function hasJava(directory, depth = 12) {
  let entries;
  try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch { return false; }
  return entries.some(entry => entry.isFile() && entry.name.endsWith('.java')) ||
    depth > 0 && entries.some(entry => entry.isDirectory() && hasJava(path.join(directory, entry.name), depth - 1));
}
// The tests of a folder laid out like a Maven module are no sibling of its sources.
function testFolders(folders) {
  return folders.filter(root => !BUILD_FILES.some(name => fs.existsSync(path.join(root, name))))
    .map(root => ({ root, directory: path.join(root, 'src', 'test', 'java') })).filter(item => hasJava(item.directory));
}
const ADDED = 'rocketbrain.java.addedTestSources.v1', SOURCES = 'org.eclipse.jdt.ls.core.sourcePaths';
const same = (a, b) => path.relative(a, b) === '';
async function addTestFolders(folders, state, request) {
  for (const { root, directory } of testFolders(folders)) {
    const done = state?.get?.(ADDED) ?? [], uri = pathToFileURL(directory).href;
    // Once only: a folder that the user unmarks later stays unmarked.
    if (done.includes(uri)) continue;
    const sources = (await request('java.project.getSettings', [pathToFileURL(root).href, [SOURCES]]))?.[SOURCES];
    if (!Array.isArray(sources) || !sources.some(source => same(source, path.join(root, 'src', 'main', 'java')))) continue;
    if (!sources.some(source => same(source, directory))) {
      const answer = await request('java.project.addToSourcePath', [uri]);
      if (answer?.status !== true) continue;
    }
    await state?.update?.(ADDED, [...done, uri].slice(-200));
  }
}

module.exports = { triggerFiles, testFolders, addTestFolders };
