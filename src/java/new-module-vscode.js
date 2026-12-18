'use strict';

// The extension side of the New Module window (docs/desktop-03370-new-project.md): what it offers, the files, and the reading of the new
// module by the Java engine.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createNewModule, inside, same } = require('./new-module-core');
const { describeNewModule, describeProjectFolder } = require('./iml-engine-files');
const { createSpringProject, rememberChoice, wizardFacts } = require('./new-project-vscode');
const { bundledEngine } = require('./bundled-engine');
const { gradleNames } = require('./project-layouts');
const model = require('./workbench-model');

const COMMANDS = Object.freeze({ start: 'rocketbrain.java.newModule.start', create: 'rocketbrain.java.newModule.create', cancel: 'rocketbrain.java.newModule.cancel' });
const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };
// VS Code names the drive of a folder in small letters; the window shows it as Windows does.
const local = folder => path.resolve(folder).replace(/^[a-z]:/u, drive => drive.toUpperCase());

/** The folder with the settings file of the Gradle build that a project belongs to. */
function gradleRoot(folder, root) {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    if (['kotlin', 'groovy'].some(dsl => isFile(path.join(at, gradleNames(dsl).settings)))) return at;
    if (same(at, root) || at === path.dirname(at)) return undefined;
  }
}

/** The modules a new one can be put under: Maven projects and the projects of a Gradle build. */
function parentsOf(projects, root) {
  const found = projects.filter(item => item.tool === 'maven' && isFile(path.join(item.root, 'pom.xml')) || item.tool === 'gradle' && gradleRoot(item.root, root)).map(item => ({ id: item.root, tool: item.tool, name: item.name }));
  // Before the engine has answered the build file of the project is enough.
  if (!found.some(item => same(item.id, root))) { const tool = isFile(path.join(root, 'pom.xml')) ? 'maven' : gradleRoot(root, root) ? 'gradle' : undefined; if (tool) found.unshift({ id: root, tool, name: path.basename(root) }); }
  return found.sort((a, b) => a.id.length - b.id.length || a.name.localeCompare(b.name));
}

/** Has the engine read the project again whose build file was changed, or the module that stands for itself. */
async function readNewModule(workbench, made, cancellation) {
  const tool = made.model, folder = made.under ? made.buildRoot ?? made.under : made.location, names = tool === 'maven' ? ['pom.xml'] : tool === 'intellij' ? ['.project'] : ['build.gradle.kts', 'build.gradle'];
  const read = async at => {
    const file = names.map(name => path.join(at, name)).find(isFile); if (!file) return undefined;
    let graph; try { graph = tool === 'intellij' ? undefined : model.verifiedModuleGraph(at, tool, [at])?.fingerprint; } catch { /* Then the engine looks at this folder alone. */ }
    return workbench.resyncProject({ projectUri: pathToFileURL(at).href, configurationFile: file, allowProjectExecution: true, expectedDescriptorDigest: model.hash(fs.readFileSync(file, 'utf8')),
      expectedFingerprint: model.buildFingerprint(at), expectedModel: tool === 'intellij' ? 'eclipse' : tool, ...graph ? { expectedModuleFingerprint: graph } : {}, cancellation });
  };
  const has = result => result?.projects?.some(item => same(item.root, made.location));
  let problem;
  try { if (has(await read(folder))) return true; } catch (error) { problem = error; }
  // A parent that the engine doesn't know as a build of its own leaves the module to be read by itself.
  if (!same(folder, made.location)) { try { if (has(await read(made.location))) return true; } catch (error) { problem ??= error; } }
  if (problem) throw problem;
  return false;
}

function registerNewModule(vscode, { context, getJavaWorkbench, refreshProjectTree, discoverJdks } = {}) {
  const subscriptions = []; let active;
  const register = (id, run) => subscriptions.push(vscode.commands.registerCommand(id, run));
  const projectFolder = () => { const uri = vscode.workspace.workspaceFolders?.[0]?.uri; if (uri?.scheme !== 'file') throw Error('Open a project on this computer first.'); return local(uri.fsPath); };
  const projects = () => { try { return getJavaWorkbench?.()?.getSnapshot?.()?.projects ?? []; } catch { return []; } };

  register(COMMANDS.start, folder => {
    const root = projectFolder(), facts = wizardFacts(vscode, context, { discoverJdks }), parents = parentsOf(projects(), root), chosen = typeof folder === 'string' && (same(folder, root) || inside(root, folder)) ? local(folder) : root;
    // The window names the project JDK by the path of its row; a project without one shows <No SDK>.
    const home = getJavaWorkbench?.()?.projectSdk?.() || '', sdk = home ? facts.jdks.find(item => same(item.path, home)) : undefined;
    const under = parents.filter(item => same(item.id, chosen) || inside(item.id, chosen)).at(-1);
    return { ...facts, root, parent: under && !same(under.id, root) ? under.id : root, parents, ...under ? { under: under.id, buildSystem: under.tool, ...under.tool === 'gradle' ? { gradleDsl: isFile(path.join(gradleRoot(under.id, root), 'settings.gradle')) ? 'groovy' : 'kotlin' } : {} } : {}, ...sdk ? { projectJdk: sdk.path } : {} };
  });

  // The file of the parent may be open: then it is changed in the editor, so that Undo works, and saved.
  async function write({ file, before, after }) {
    const uri = vscode.Uri.file(file), open = vscode.workspace.textDocuments?.find(item => item.uri.scheme === 'file' && same(item.uri.fsPath, file));
    if (!open) { if (before !== undefined && fs.readFileSync(file, 'utf8') !== before) throw Object.assign(Error(`${path.basename(file)} was changed in the meantime.`), { code: 'parent-changed' }); fs.writeFileSync(file, after); return; }
    if (open.isDirty || open.getText().replace(/\r\n/gu, '\n') !== String(before).replace(/\r\n/gu, '\n')) throw Object.assign(Error(`Save ${path.basename(file)} first.`), { code: 'parent-changed' });
    const edit = new vscode.WorkspaceEdit(), text = open.getText(); edit.replace(uri, new vscode.Range(open.positionAt(0), open.positionAt(text.length)), after);
    if (!await vscode.workspace.applyEdit(edit) || !await open.save()) throw Object.assign(Error(`${path.basename(file)} could not be saved.`), { code: 'parent-changed' });
  }

  register(COMMANDS.create, async input => {
    if (active) return { status: 'failed', code: 'creation-in-progress', message: 'A module is already being created.' };
    if (!vscode.workspace.isTrusted) return { status: 'failed', code: 'trust', message: 'Trust this project before adding a module.' };
    const controller = active = new AbortController();
    try {
      const root = projectFolder(), under = input.under && input.buildSystem === 'gradle' ? gradleRoot(input.under, root) ?? input.under : input.under;
      const made = input.kind === 'spring' ? await createSpringProject(input, { signal: controller.signal })
        : await createNewModule({ ...input, root, under }, { signal: controller.signal, wrapper: bundledEngine()?.gradleWrapper, write });
      if (made.status !== 'created') return made;
      if (made.iml) { describeProjectFolder(root); describeNewModule({ folder: made.location, name: path.basename(made.iml, '.iml'), ...input.ownSdk === true ? { release: made.release } : {} }); }
      await rememberChoice(context, input); refreshProjectTree?.();
      // The window closes now; the engine reads the module while the project is in use.
      void read(made).catch(error => vscode.window.showWarningMessage(`The module ${path.basename(made.location)} was created, but the Java engine could not read it. ${error.message}`));
      return made;
    } catch (error) { return { status: 'failed', code: error.code ?? 'creation-failed', message: error.message }; }
    finally { active = undefined; }
  });
  register(COMMANDS.cancel, () => { active?.abort(); });

  async function read(made) {
    const workbench = getJavaWorkbench?.(); if (!workbench?.resyncProject) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Reading the module ${path.basename(made.location)}` }, async (_, cancellation) => {
      if (!await readNewModule(workbench, made, cancellation)) throw Error('It is not among the projects the engine lists.');
    });
    refreshProjectTree?.();
  }
  return { dispose() { active?.abort(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMANDS, gradleRoot, parentsOf, readNewModule, registerNewModule };
