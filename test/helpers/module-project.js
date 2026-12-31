'use strict';

// A project of IntelliJ IDEA modules on the disk, and the commands of Project Structure over it (docs/desktop-05730-module-dependencies.md).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { applyImlLayout } = require('../../src/java/iml-layout');
const { applyModuleParts } = require('../../src/java/iml-modules');
const { registerProjectStructure } = require('../../src/java/project-structure-vscode');

const iml = (content, order) => ['<?xml version="1.0" encoding="UTF-8"?>', '<module type="JAVA_MODULE" version="4">', '  <component name="NewModuleRootManager" inherit-compiler-output="true">', '    <exclude-output />',
  ...content.map(line => `    ${line}`), ...order.map(line => `    ${line}`), '  </component>', '</module>'].join('\n');
const roots = (...lines) => ['<content url="file://$MODULE_DIR$">', ...lines.map(line => `  ${line}`), '</content>'];
const src = '<sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />', tests = '<sourceFolder url="file://$MODULE_DIR$/test" isTestSource="true" />';
const sdk = '<orderEntry type="inheritedJdk" />', own = '<orderEntry type="sourceFolder" forTests="false" />', alpha = '<orderEntry type="library" name="alpha" level="project" />';
const library = (name, jar) => `<component name="libraryTable">\n  <library name="${name}">\n    <CLASSES>\n      <root url="jar://$PROJECT_DIR$/lib/${jar}.jar!/" />\n    </CLASSES>\n    <JAVADOC />\n    <SOURCES />\n  </library>\n</component>`;
const tag = (text, name) => [...text.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gu'))].map(found => found[0]);

/** The project app with the libraries alpha, beta and gamma beside it; `modules` are the module files by their path. */
function project(t, modules = { 'app.iml': iml(roots(src, tests), [sdk, own, alpha]) }) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-module-deps-'))), at = (...parts) => path.join(root, ...parts);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const folder of ['.idea/libraries', 'lib', 'src/shop/old', 'test/shop', 'tmp']) fs.mkdirSync(at(folder), { recursive: true });
  for (const name of ['alpha', 'beta', 'gamma', 'beta-sources']) fs.writeFileSync(at('lib', `${name}.jar`), '');
  fs.writeFileSync(at('.idea/libraries/alpha.xml'), library('alpha', 'alpha'));
  fs.writeFileSync(at('.idea/modules.xml'), `<project version="4">\n  <component name="ProjectModuleManager">\n    <modules>\n${Object.keys(modules).map(file => `      <module fileurl="file://$PROJECT_DIR$/${file}" filepath="$PROJECT_DIR$/${file}" />\n`).join('')}    </modules>\n  </component>\n</project>`);
  for (const [file, text] of Object.entries(modules)) { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text); }
  return { root, at, read: file => fs.readFileSync(at(file), 'utf8') };
}

/** The commands of the window over real files; the engine is the one part that is not there. `folders` have a project of the engine each. */
function structure(t, f, { taken = true, isTrusted = true, folders = ['.'] } = {}) {
  const commands = new Map(), synced = [], uriOf = folder => pathToFileURL(f.at(folder)).href, jdk = 'C:\\jdks\\jdk-21';
  const engine = folder => ({ id: folder === '.' ? 'app' : folder, uri: uriOf(folder), root: f.at(folder), name: folder === '.' ? 'app' : folder, tool: 'java', buildOnly: false, natures: [], buildFingerprint: 'same', jdk, compliance: '21',
    sourceRoots: [{ path: f.at(folder, 'src'), name: 'src', scope: 'main', generated: false, unavailable: false }], outputRoots: [], libraries: [] });
  const snapshot = () => ({ projects: folders.map(folder => applyModuleParts(applyImlLayout(engine(folder), [f.root]), [f.root])) });
  const java = { async requestWorkspaceCommand() { return { classpaths: [], modulepaths: [] }; }, moduleClasspaths: { follows: () => true, async sync() { synced.push(f.read('app.iml')); return { fed: folders.map(folder => f.at(folder)), changed: [{ root: f.root, taken }] }; } },
    projectSdks: { list: () => [{ name: '21', detail: 'Temurin 21', path: jdk, major: 21 }], current: () => jdk } };
  const vscode = { workspace: { isTrusted }, Uri: { file: fsPath => ({ fsPath }) }, window: { async showErrorMessage(message) { throw Error(message); } }, commands: { registerCommand(name, handler) { commands.set(name.split('.').pop(), handler); return { dispose() {} }; } } };
  t.after(registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot, workspaceRoots: () => [f.root], java, state: { get() {}, async update() {} } }).dispose);
  const run = (name, ...args) => commands.get(name)(...args), open = () => run('open');
  return { uri: uriOf('.'), run, open, synced, snapshot, save: structure => run('save', { structure }) };
}

module.exports = { alpha, iml, library, own, project, roots, sdk, src, structure, tag, tests };
