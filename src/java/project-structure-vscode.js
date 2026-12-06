'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { inside, physicalWorkspacePath } = require('./workbench-model');
const { readArtifactStore, saveArtifact, buildArtifact } = require('./project-artifacts');
const { displayedRecordedModules } = require('./existing-iml-module');

const OPEN = 'rocketbrain.java.projectStructure.open';
const PICK = 'rocketbrain.java.projectStructure.pickSourceRoot';
const APPLY = 'rocketbrain.java.projectStructure.apply';
const ARTIFACT_SAVE = 'rocketbrain.java.projectStructure.saveArtifact';
const ARTIFACT_BUILD = 'rocketbrain.java.projectStructure.buildArtifact';
const MAIN_CLASSES = 'rocketbrain.java.projectStructure.mainClasses';
const PICK_MANIFEST = 'rocketbrain.java.projectStructure.pickManifestDirectory';
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const buildFiles = ['pom.xml', 'build.gradle', 'build.gradle.kts'];
const hasBuildNature = natures => Array.isArray(natures) && natures.some(name =>
  name === 'org.eclipse.m2e.core.maven2Nature' || name === 'org.eclipse.buildship.core.gradleprojectnature');
const editable = project => project.tool === 'java' && !project.buildOnly &&
  !hasBuildNature(project.natures) && !buildFiles.some(name => fs.existsSync(path.join(project.root, name)));
const revision = project => createHash('sha256').update(JSON.stringify([
  project.id, project.uri, project.root, project.tool, project.buildOnly, project.natures,
  project.buildFingerprint, project.sourceRoots.map(root => [root.path, root.scope, root.generated, root.unavailable])
])).digest('hex');

function createdSourceFacets(project, workspaceRoots) {
  if (!editable(project)) return [];
  let root;
  try { root = physicalWorkspacePath(project.root, workspaceRoots); }
  catch { return []; }
  const candidates = [path.join(root, '.rocketbrain', 'project.json')];
  try {
    candidates.push(...fs.readdirSync(root).filter(name => name.endsWith('.rbproject')).slice(0, 16)
      .map(name => path.join(root, name)));
  } catch { return []; }
  for (const candidate of candidates) {
    try {
      const stat = fs.lstatSync(candidate);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 128 * 1024 ||
          !same(candidate, fs.realpathSync.native(candidate))) continue;
      const data = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!Array.isArray(data.modules) || data.modules.length !== 1 ||
          data.modules[0]?.root !== '.' || data.modules[0]?.name !== project.name ||
          !Array.isArray(data.frameworks) || data.frameworks.length !== 1 ||
          data.frameworks[0] !== 'spring' || !Array.isArray(data.frameworkFiles) ||
          data.frameworkFiles.length > 16) continue;
      const files = data.frameworkFiles.filter(file => file && typeof file.relative === 'string' &&
        file.relative.length <= 4096 && !path.isAbsolute(file.relative) &&
        !file.relative.split(/[\\/]/).some(segment => !segment || segment === '.' || segment === '..') &&
        ['spring-configuration-java', 'spring-beans-xml'].includes(file.kind));
      if (files.length !== data.frameworkFiles.length) continue;
      return [{ id: 'spring', name: 'Spring',
        files: files.map(file => ({ relative: file.relative, kind: file.kind })),
        scanIncomplete: data.frameworkScanIncomplete === true }];
    } catch { /* Invalid or unavailable metadata is not a project facet. */ }
  }
  return [];
}

function publicProject(project, workspaceRoots = [], projects = []) {
  const artifactStore = readArtifactStore(project, workspaceRoots);
  let recordedModules = [], recordedModulesProblem = null;
  try {
    const root = physicalWorkspacePath(project.root, workspaceRoots);
    recordedModules = displayedRecordedModules(root, projects);
  } catch (error) { recordedModulesProblem = error.message; }
  return {
    id: project.id, uri: project.uri, root: project.root, name: project.name,
    tool: project.tool, buildOnly: Boolean(project.buildOnly), jdk: project.jdk || null,
    languageLevel: project.compliance || null,
    outputRoots: (project.outputRoots || []).map(root => root.path),
    sourceRoots: project.sourceRoots.map(root => ({ path: root.path,
      name: root.name || path.relative(project.root, root.path) || '.', scope: root.scope || 'source',
      generated: Boolean(root.generated), unavailable: Boolean(root.unavailable) })),
    libraries: (project.libraries || []).map(library => ({ name: library.name || library.path || 'Library',
      path: library.path || null, kind: library.kind || null })),
    facets: createdSourceFacets(project, workspaceRoots),
    recordedModules, recordedModulesProblem,
    editableSources: editable(project), revision: revision(project),
    artifacts: artifactStore.artifacts, artifactRevision: artifactStore.revision
  };
}

function registerProjectStructure(vscode, { getSnapshot, refresh, workspaceRoots, java, output, mainClasses }) {
  const subscriptions = [];
  let applying = false;
  let artifactOperation = false;
  const trusted = () => {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before changing Java project structure.');
  };
  const current = async () => {
    if (!vscode.workspace.isTrusted) return getSnapshot();
    return refresh();
  };
  const observed = (snapshot, uri) => snapshot.projects.find(project => project.uri === uri);

  async function open() {
    let snapshot, problem = null;
    try { snapshot = await current(); }
    catch (error) {
      snapshot = getSnapshot();
      problem = error instanceof Error ? error.message : String(error);
    }
    return { projects: snapshot.projects.map(project => publicProject(project, workspaceRoots(), snapshot.projects)), restricted: !vscode.workspace.isTrusted,
      problem, supported: { projectSdk: 'observed', languageLevel: 'observed',
        sourceRoots: 'general-java-only', libraries: 'observed',
        facets: 'created-source-metadata-only', artifacts: false } };
  }

  async function pickSourceRoot(request) {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project || !editable(project) || request?.revision !== revision(project)) {
      throw Error('The selected Java module changed or is managed by a build tool. Reopen Project Structure.');
    }
    const picked = (await vscode.window.showOpenDialog({ title: 'Select Sources Root',
      openLabel: 'Select Directory', canSelectFiles: false, canSelectFolders: true,
      canSelectMany: false, defaultUri: vscode.Uri.file(project.root) }))?.[0];
    if (!picked) return null;
    const directory = physicalWorkspacePath(picked.fsPath, workspaceRoots());
    if (!inside(project.root, directory)) throw Error('Choose a physical directory inside this Java module.');
    if (snapshot.projects.some(other => !same(other.root, project.root) &&
      inside(project.root, other.root) && inside(other.root, directory))) {
      throw Error('The selected directory belongs to another imported Java module.');
    }
    if (project.sourceRoots.some(root => !root.unavailable && same(root.path, directory))) {
      throw Error('The selected directory is already a source root.');
    }
    return { directory };
  }

  async function apply(request) {
    if (applying) throw Error('Finish the current Project Structure change before applying another.');
    applying = true;
    try {
    trusted();
    if (!request || !['add', 'remove'].includes(request.action) || typeof request.projectUri !== 'string' ||
      typeof request.revision !== 'string' || typeof request.directory !== 'string') {
      throw Error('Choose one reviewed source root change to apply.');
    }
    const snapshot = await current(), project = observed(snapshot, request.projectUri);
    if (!project || !editable(project) || request.revision !== revision(project)) {
      throw Error('The Java project model changed. Reopen Project Structure before applying.');
    }
    physicalWorkspacePath(project.root, workspaceRoots());
    const directory = physicalWorkspacePath(request.directory, workspaceRoots());
    if (!inside(project.root, directory)) throw Error('The source root must remain inside its Java module.');
    if (snapshot.projects.some(other => !same(other.root, project.root) &&
      inside(project.root, other.root) && inside(other.root, directory))) {
      throw Error('The source root belongs to another imported Java module.');
    }
    const known = project.sourceRoots.find(root => !root.unavailable && same(root.path, directory));
    if (request.action === 'add' && known) throw Error('This directory is already a source root.');
    if (request.action === 'remove' && (!known || known.generated || known.scope === 'test')) {
      throw Error('Only a currently observed, ordinary Sources Root can be removed here.');
    }
    const sourceKey = 'org.eclipse.jdt.ls.core.sourcePaths', natureKey = 'org.eclipse.jdt.ls.core.natureIds';
    const live = await java.requestWorkspaceCommand('java.project.getSettings',
      [project.uri, [sourceKey, natureKey]]);
    if (!Array.isArray(live?.[sourceKey]) || hasBuildNature(live?.[natureKey])) {
      throw Error('The Java engine no longer reports an editable general Java source model.');
    }
    const present = live[sourceKey].some(root => same(root, directory));
    if (present !== (request.action === 'remove')) {
      throw Error('The source root changed in the Java engine. Reopen Project Structure.');
    }
    if (!editable(project)) throw Error('A build model appeared during review. Reopen Project Structure.');
    const command = request.action === 'add' ? 'java.project.addToSourcePath' : 'java.project.removeFromSourcePath';
    const response = await java.requestWorkspaceCommand(command, [pathToFileURL(directory).href]);
    if (response?.status !== true) throw Error(response?.message || 'The Java engine rejected the source root change.');
    let refreshed;
    try { refreshed = await refresh(); }
    catch (error) {
      output?.appendLine('Project Structure: JDT accepted a source root change, but refresh failed: ' + error.message);
      return { status: 'not-confirmed', message: 'The Java engine accepted the change, but the refreshed model could not confirm it.' };
    }
    const after = observed(refreshed, project.uri);
    const confirmed = after?.sourceRoots.some(root => !root.unavailable && same(root.path, directory));
    if (!after || confirmed !== (request.action === 'add')) {
      return { status: 'not-confirmed', message: 'The Java engine accepted the change, but the refreshed model did not confirm it.' };
    }
    return { status: 'applied', model: { projects: refreshed.projects.map(project => publicProject(project, workspaceRoots(), refreshed.projects)), restricted: false,
      problem: null }, projectUri: project.uri };
    } finally { applying = false; }
  }

  async function saveArtifactCommand(request) {
    if (artifactOperation) throw Error('Finish the current artifact operation before changing another.');
    artifactOperation = true;
    try {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project) throw Error('The selected Java module is no longer imported.');
    const saved = saveArtifact(project, workspaceRoots(), request, revision(project));
    return { status: 'applied', artifact: saved.artifact,
      model: { projects: snapshot.projects.map(item => publicProject(item, workspaceRoots(), snapshot.projects)), restricted: false, problem: null } };
    } finally { artifactOperation = false; }
  }

  async function buildArtifactCommand(request) {
    if (artifactOperation) throw Error('Finish the current artifact operation before building.');
    artifactOperation = true;
    try {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project) throw Error('The selected Java module is no longer imported.');
    const artifact = readArtifactStore(project, workspaceRoots()).artifacts.find(item => item.id === request?.artifactId);
    if (!artifact) throw Error('The JAR artifact is no longer defined. Reopen Project Structure.');
    const built = await buildArtifact(project, workspaceRoots(), artifact);
    output?.appendLine('Built JAR artifact: ' + built.file);
    return built;
    } finally { artifactOperation = false; }
  }

  async function mainClassesCommand(request) {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project) throw Error('The selected Java module is no longer imported.');
    return mainClasses ? (await mainClasses({ projectUri: project.uri })).map(row => row.mainClass) : [];
  }

  async function pickManifestDirectory(request) {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project) throw Error('The selected Java module is no longer imported.');
    const picked = (await vscode.window.showOpenDialog({ title: 'Directory for META-INF/MANIFEST.MF',
      openLabel: 'Select Directory', canSelectFiles: false, canSelectFolders: true,
      canSelectMany: false, defaultUri: vscode.Uri.file(project.root) }))?.[0];
    if (!picked) return null;
    const directory = physicalWorkspacePath(picked.fsPath, workspaceRoots());
    if (!inside(project.root, directory)) throw Error('Choose a manifest directory inside this module.');
    return { directory };
  }

  for (const [name, handler] of [[OPEN, open], [PICK, pickSourceRoot], [APPLY, apply],
    [ARTIFACT_SAVE, saveArtifactCommand], [ARTIFACT_BUILD, buildArtifactCommand], [MAIN_CLASSES, mainClassesCommand],
    [PICK_MANIFEST, pickManifestDirectory]]) {
    subscriptions.push(vscode.commands.registerCommand(name, handler));
  }
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerProjectStructure, publicProject, revision };
