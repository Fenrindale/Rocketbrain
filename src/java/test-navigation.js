'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { parseJavaFile } = require('../spring/java');
const { inside } = require('./workbench-model');
const { localUri } = require('./dependency-workspace');

const buildFiles = ['pom.xml', 'build.gradle', 'build.gradle.kts'];
const testAffixes = ['Test', 'Tests', 'TestCase', 'IT', 'ITCase', 'IntegrationTest'];
const maximumFileBytes = 1024 * 1024;
const javaIdentifier = /^[$_\p{L}][$_\p{L}\p{M}\p{N}]*$/u;

function counterpartNames(name, scope) {
  if (scope === 'main') return [...testAffixes.map(suffix => name + suffix), 'Test' + name];
  const subjects = testAffixes.filter(suffix => name.length > suffix.length && name.endsWith(suffix))
    .map(suffix => name.slice(0, -suffix.length));
  if (name.length > 4 && name.startsWith('Test')) subjects.push(name.slice(4));
  return [...new Set(subjects)].filter(name => javaIdentifier.test(name));
}

function declaredTypes(document) {
  const text = document.getText();
  if (Buffer.byteLength(text) > maximumFileBytes) throw Error('Test navigation supports Java source files up to 1 MiB.');
  const declaration = parseJavaFile({ text });
  if (declaration.issues.some(issue => /Unicode|Unterminated|Unbalanced/.test(issue))) {
    return { packageName: '', types: [] };
  }
  return declaration;
}

function typeAt(document, position, types) {
  const fileName = path.basename(document.uri.fsPath, '.java');
  const offset = document.offsetAt(position);
  return types.findLast(type => type.start <= offset) || types.find(type => type.name === fileName) || types[0];
}

async function conventionalRoots(workspace, file) {
  const parts = path.relative(workspace, file).split(path.sep);
  for (let index = parts.length - 4; index >= 0; index--) {
    const scope = parts[index + 1];
    if (parts[index] !== 'src' || parts[index + 2] !== 'java' || !['main', 'test'].includes(scope)) continue;
    const moduleRoot = path.join(workspace, ...parts.slice(0, index));
    const exists = await Promise.all(buildFiles.map(name => fs.lstat(path.join(moduleRoot, name))
      .then(stat => stat.isFile(), () => false)));
    if (!exists.some(Boolean)) continue;
    const counterpart = scope === 'main' ? 'test' : 'main';
    return { scope, moduleRoot, roots: [path.join(moduleRoot, 'src', counterpart, 'java')] };
  }
}

function observedRoots(projects, workspace, file) {
  let owner;
  for (const project of projects) {
    if (project.buildOnly || !inside(workspace, project.root) || !inside(project.root, file)) continue;
    for (const root of project.sourceRoots) {
      if (root.unavailable || root.generated || !['main', 'test'].includes(root.scope) ||
          !inside(project.root, root.path) || !inside(root.path, file)) continue;
      if (!owner || root.path.length > owner.root.path.length) owner = { project, root };
    }
  }
  if (!owner) return;
  const { project, root } = owner;
  return {
    scope: root.scope,
    moduleRoot: project.root,
    roots: project.sourceRoots.filter(target => !target.unavailable && !target.generated &&
      ['main', 'test'].includes(target.scope) && target.scope !== root.scope && inside(project.root, target.path))
      .map(target => target.path)
  };
}

async function counterpart(vscode, moduleRoot, file, name, packageName) {
  let physical;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > maximumFileBytes) return;
    physical = await fs.realpath(file);
    if (!inside(moduleRoot, physical) || path.relative(file, physical)) return;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return;
    throw error;
  }
  const uri = vscode.Uri.file(physical);
  if (!vscode.workspace.getWorkspaceFolder(uri)) return;
  const document = await vscode.workspace.openTextDocument(uri);
  if (document.languageId !== 'java') return;
  const declarations = declaredTypes(document);
  const type = declarations.types.find(type => type.name === name);
  if (!type || declarations.packageName !== packageName) return;
  return { document, version: document.version, type };
}

function createTestNavigation(vscode, java, { canCreateTest = false } = {}) {
  function requireTrustedWorkspace() {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using Java test navigation.');
  }
  return async function goToTest() {
    requireTrustedWorkspace();
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const folder = localUri(document?.uri) && vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder || !localUri(folder.uri) || document.languageId !== 'java') {
      throw Error('Open a Java source file in a trusted local workspace.');
    }
    const { version } = document;
    const { packageName, types } = declaredTypes(document);
    const type = typeAt(document, editor.selection.active, types);
    if (!type || !javaIdentifier.test(type.name)) throw Error('Place the caret in a declared Java type.');
    const packageParts = packageName ? packageName.split('.') : [];
    if (!packageParts.every(part => javaIdentifier.test(part))) throw Error('Use a valid Java package declaration.');

    const [workspace, file] = await Promise.all([fs.realpath(folder.uri.fsPath), fs.realpath(document.uri.fsPath)]);
    if (!inside(workspace, file)) throw Error('The Java source must remain inside this workspace.');
    const conventional = await conventionalRoots(workspace, file);
    const observed = observedRoots(java.workbench?.getSnapshot().projects ?? [], workspace, file);
    const origin = observed ?? conventional;
    if (!origin) throw Error('Open a Java main or test source in an imported project or a Maven or Gradle source tree.');
    const { scope, moduleRoot } = origin;
    const roots = new Set(origin.roots);
    if (conventional?.scope === scope && !path.relative(moduleRoot, conventional.moduleRoot)) {
      for (const root of conventional.roots) roots.add(root);
    }
    const names = counterpartNames(type.name, scope);
    const checks = [...roots].flatMap(root => names.map(name => counterpart(vscode, moduleRoot,
      path.join(root, ...packageParts, name + '.java'), name, packageName)));
    const targets = [...new Map((await Promise.all(checks)).filter(Boolean)
      .map(target => [target.document.uri.fsPath, target])).values()];
    const assertOrigin = () => {
      requireTrustedWorkspace();
      if (document.isClosed || document.version !== version || vscode.window.activeTextEditor?.document !== document) {
        throw Error('The Java source changed. Run test navigation again.');
      }
    };
    assertOrigin();
    if (!targets.length) {
      const create = scope === 'main' && canCreateTest ? 'Create New Test' : undefined;
      const choice = await vscode.window.showInformationMessage(
        `No matching Java ${scope === 'main' ? 'test' : 'test subject'} found for ${type.name}.`,
        ...(create ? [create] : []));
      assertOrigin();
      if (create && choice === create) await vscode.commands.executeCommand('rocketbrain.java.createTest');
      return;
    }
    const chosen = targets.length === 1 ? targets[0] : (await vscode.window.showQuickPick(targets.map(target => ({
      label: target.type.name,
      description: path.relative(moduleRoot, target.document.uri.fsPath),
      target
    })), { title: scope === 'main' ? 'Go to Test' : 'Go to Test Subject', matchOnDescription: true }))?.target;
    if (!chosen) return;
    assertOrigin();
    if (chosen.document.isClosed || chosen.document.version !== chosen.version ||
        !vscode.workspace.getWorkspaceFolder(chosen.document.uri)) {
      throw Error('The Java target changed. Run test navigation again.');
    }
    const start = chosen.document.positionAt(chosen.type.start);
    const end = chosen.document.positionAt(chosen.type.end);
    return vscode.window.showTextDocument(chosen.document, { selection: new vscode.Range(start, end), preview: false });
  };
}

module.exports = { createTestNavigation };
