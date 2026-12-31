'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { inside, physicalWorkspacePath } = require('./workbench-model');
const { readArtifactStore, saveArtifact, removeArtifact, buildArtifact, cleanArtifact } = require('./project-artifacts');
const { bundledEngine } = require('./bundled-engine');
const { sdkContents } = require('./project-sdks');
const { displayedRecordedModules } = require('./existing-iml-module');
const { hasBuildNature, editableProject: editable, folderKind, excludedFolders, folderRole, fileRole, moduleAt } = require('./folder-roles');
const { setFolderInModuleFile } = require('./iml-layout');
const { addLibrary, libraryPlace } = require('./iml-libraries');
const { ownFileLevel, projectFileLevel } = require('./iml-language-level');
const { filesIn, moduleRows, planStructure, rootKinds, sourceFoldersIn, structureModel, writeAll } = require('./project-structure-modules');

const OPEN = 'rocketbrain.java.projectStructure.open';
const ARTIFACT_BUILD = 'rocketbrain.java.projectStructure.buildArtifact';
const MAIN_CLASSES = 'rocketbrain.java.projectStructure.mainClasses';
const PICK_DIRECTORY = 'rocketbrain.java.projectStructure.pickDirectory';
const SAVE = 'rocketbrain.java.projectStructure.save';
const FOLDERS = 'rocketbrain.java.projectStructure.folders';
const SDK_CONTENTS = 'rocketbrain.java.projectStructure.sdkContents';
const FILES = 'rocketbrain.java.projectStructure.files';
const ROOT_KINDS = 'rocketbrain.java.projectStructure.rootKinds';
const SOURCE_FOLDERS = 'rocketbrain.java.projectStructure.sourceFolders';
const NEW_DIRECTORY = 'rocketbrain.java.projectStructure.newDirectory';
const MARK_DIRECTORY = 'rocketbrain.java.markDirectory';
const OPEN_MODULE_SETTINGS = 'rocketbrain.java.openModuleSettings';
const ADD_AS_LIBRARY = 'rocketbrain.java.addAsLibrary';
const MARK_FILE = 'rocketbrain.java.markFile';
const PICK_SDK = 'rocketbrain.java.projectStructure.pickSdk';
// What this window chose for language levels: the project's level and the modules with one of their own. '' is no level: isSdkDefault says that SDK
// default was chosen for the project, and '' for a module that it has the project's in spite of the one in its module file.
const LEVELS = 'rocketbrain.java.languageLevels.v1';
const validLevel = value => typeof value === 'string' && /^(?:1\.8|8|9|[1-9]\d)$/.test(value);
const compliance = level => level === '8' ? '1.8' : level;
const shownLevel = value => value === '1.8' ? '8' : value || null;
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
// 'Maven: group:artifact:version' and 'Gradle: …' for what a build tool brought, the file name for a JAR of the project.
function libraryLabel(file) {
  const parts = String(file || '').split(/[\\/]/), name = parts.at(-1);
  const cache = parts.lastIndexOf('files-2.1');
  if (cache >= 0 && parts.length === cache + 6) return `Gradle: ${parts.slice(cache + 1, cache + 4).join(':')}`;
  const repository = parts.lastIndexOf('repository'), [artifact, version] = parts.slice(-3, -1);
  if (repository >= 0 && parts.length >= repository + 5 && name.startsWith(`${artifact}-${version}`)) {
    return `Maven: ${parts.slice(repository + 1, -3).join('.')}:${artifact}:${version}`;
  }
  return name;
}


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

function publicProject(project, workspaceRoots = [], projects = [], { ownLevels = {}, testClasspath } = {}) {
  const ownLevel = ownLevels[project.uri] ?? String(ownFileLevel(project) ?? '');
  const artifactStore = readArtifactStore(project, workspaceRoots);
  let recordedModules = [], recordedModulesProblem = null;
  try {
    const root = physicalWorkspacePath(project.root, workspaceRoots);
    recordedModules = displayedRecordedModules(root, projects);
  } catch (error) { recordedModulesProblem = error.message; }
  return {
    // A module with an IntelliJ IDEA module file is named after that file (docs/desktop-03930-structure-module-file.md).
    id: project.id, uri: project.uri, root: project.root, name: project.moduleFile ? path.basename(project.moduleFile).replace(/\.iml$/iu, '') : project.name,
    tool: project.tool, buildOnly: Boolean(project.buildOnly), jdk: project.jdk || null,
    languageLevel: shownLevel(project.compliance),
    outputRoots: (project.outputRoots || []).map(root => root.path),
    sourceRoots: [...project.sourceRoots.map(root => ({ path: root.path,
      name: root.name || path.relative(project.root, root.path) || '.', scope: root.scope || 'source',
      generated: Boolean(root.generated), unavailable: Boolean(root.unavailable), kind: folderKind(project, root) })),
    // The roots only an IntelliJ IDEA module file names (docs/desktop-03930-structure-module-file.md).
    ...(project.moduleRoots || []).map(root => ({ path: root.path, name: path.relative(project.root, root.path) || '.',
      scope: root.kind === 'test' || root.kind === 'testResource' ? 'test' : 'main', generated: false, unavailable: false, kind: root.kind }))],
    excluded: excludedFolders(project, { outputs: false }),
    testOutputRoots: (project.outputRoots || []).filter(root => root.scopes?.includes('test')).map(root => root.path),
    ownLevel: Boolean(ownLevel && ownLevel === shownLevel(project.compliance)),
    libraries: publicLibraries(project, testClasspath),
    facets: createdSourceFacets(project, workspaceRoots),
    recordedModules, recordedModulesProblem,
    editableSources: editable(project), revision: revision(project),
    artifacts: artifactStore.artifacts, artifactRevision: artifactStore.revision
  };
}

// The classpath without the module's own output. A library only the test classpath has is there for the tests.
function publicLibraries(project, testClasspath = []) {
  const own = (project.outputRoots || []).map(root => root.path), listed = project.libraries || [];
  const entry = (library, scope) => ({ name: library.projectDependency?.name || (library.path ? libraryLabel(library.path) : library.name || 'Library'),
    path: library.path || null, kind: library.kind || null, scope, ...(library.projectDependency && { module: library.projectDependency.id }) });
  const isOwn = file => Boolean(file) && own.some(output => same(output, file));
  return [...listed.filter(library => !isOwn(library.path)).map(library => entry(library, 'Compile')),
    ...testClasspath.filter(file => !isOwn(file) && !listed.some(library => library.path && same(library.path, file)))
      .map(file => entry({ path: file, kind: 'classpath' }, 'Test'))];
}

/** What was chosen in Project Structure for the language level of this module: one of its own, the one of the project, or another one for the project. */
const chosenLevels = (state, uri) => { const saved = state?.get?.(LEVELS), own = saved?.modules?.[uri]; return { isOwn: validLevel(own), isProjectDefault: own === '', isProject: validLevel(saved?.project) || saved?.isSdkDefault === true }; };

function registerProjectStructure(vscode, { getSnapshot, refresh, workspaceRoots, java, output, mainClasses, state }) {
  const levels = () => {
    const saved = state?.get?.(LEVELS);
    return { project: validLevel(saved?.project) ? saved.project : '', isSdkDefault: saved?.isSdkDefault === true,
      modules: Object.fromEntries(Object.entries(saved?.modules || {}).filter(([uri, level]) => typeof uri === 'string' && (level === '' || validLevel(level))).slice(0, 64)) };
  };
  // The level that the modules have from .idea/misc.xml, '' for the one of the SDK. Without it such a module would seem to have it for itself.
  function projectLevel(projects) {
    const sdks = java.projectSdks, sdk = sdks?.list().find(item => same(item.path, sdks.current() || '.'));
    for (const project of projects) {
      const found = projectFileLevel(project, workspaceRoots());
      if (found) return found.isDefault && (found.level === Number(sdk?.major) || sdks?.chosenVersion?.()) ? '' : String(found.level);
    }
    return '';
  }
  // What only the tests see comes from a second classpath; without it every library shows as Compile.
  async function testClasspath(project) {
    if (!vscode.workspace.isTrusted || project.buildOnly) return [];
    try {
      const found = await java.requestWorkspaceCommand('java.project.getClasspaths', [project.uri, { scope: 'test' }]);
      return [...(found?.classpaths || []), ...(found?.modulepaths || [])].filter(file => typeof file === 'string' && path.isAbsolute(file)).slice(0, 2000);
    } catch { return []; }
  }
  const publicModel = async (snapshot, problem = null) => {
    const { project, isSdkDefault, modules } = levels(), sdks = java.projectSdks;
    const projects = [];
    for (const item of snapshot.projects) {
      projects.push(publicProject(item, workspaceRoots(), snapshot.projects, { ownLevels: modules, testClasspath: await testClasspath(item) }));
    }
    const structure = structureModel(snapshot.projects, workspaceRoots());
    for (const project of projects) if (project.editableSources && structure.modules.has(project.uri)) Object.assign(project, structure.modules.get(project.uri));
    // A folder of sources that the engine reads as one project shows the modules in it, as IntelliJ IDEA does.
    for (const { uri, module, project, isOwn } of structure.rows) {
      const whole = projects.find(item => item.uri === project.uri);
      if (isOwn || !whole?.editableSources) continue;
      if (!structure.rows.some(row => row.project === project && row.isOwn)) whole.merged = true;
      projects.push({ id: uri, uri, root: module.dir, name: module.name, tool: 'java', buildOnly: false, jdk: whole.jdk, languageLevel: whole.languageLevel, ownLevel: whole.ownLevel, part: whole.uri, outputRoots: whole.outputRoots, testOutputRoots: whole.testOutputRoots,
        sourceRoots: [], excluded: [], libraries: [], facets: [], recordedModules: [], recordedModulesProblem: null, editableSources: true, revision: whole.revision, artifacts: [], artifactRevision: '', ...structure.modules.get(uri) });
    }
    return { name: vscode.workspace.name || projects[0]?.name || '', projects, libraries: structure.libraries, librariesRevision: structure.librariesRevision, libraryProject: structure.libraryProject, restricted: !vscode.workspace.isTrusted, problem,
      languageLevel: project || (isSdkDefault ? '' : projectLevel(snapshot.projects)), sdks: sdks?.list() || [], projectSdk: sdks?.current() ?? '' };
  };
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
    return publicModel(snapshot, problem);
  }

  // Adds or removes one source root through the Java engine, once the live project still agrees with what was shown.
  async function changeRoot(snapshot, project, action, value) {
    if (typeof value !== 'string') throw Error('Choose a folder of this Java module.');
    physicalWorkspacePath(project.root, workspaceRoots());
    const directory = physicalWorkspacePath(value, workspaceRoots());
    if (!inside(project.root, directory)) throw Error('The source root must remain inside its Java module.');
    if (snapshot.projects.some(other => !same(other.root, project.root) &&
      inside(project.root, other.root) && inside(other.root, directory))) {
      throw Error('The source root belongs to another imported Java module.');
    }
    const known = project.sourceRoots.find(root => !root.unavailable && same(root.path, directory));
    if (action === 'add' && known) throw Error('This directory is already a source root.');
    // A test root only the module file makes a test root is a plain source path to the engine (docs/desktop-03970-mark-directory-kinds.md).
    if (action === 'remove' && (!known || known.generated || known.scope === 'test' && !known.moduleTest)) {
      throw Error('Only a currently observed, ordinary Sources Root can be removed here.');
    }
    const sourceKey = 'org.eclipse.jdt.ls.core.sourcePaths', natureKey = 'org.eclipse.jdt.ls.core.natureIds';
    const live = await java.requestWorkspaceCommand('java.project.getSettings',
      [project.uri, [sourceKey, natureKey]]);
    if (!Array.isArray(live?.[sourceKey]) || hasBuildNature(live?.[natureKey])) {
      throw Error('The Java engine no longer reports an editable general Java source model.');
    }
    const present = live[sourceKey].some(root => same(root, directory));
    if (present !== (action === 'remove')) {
      throw Error('The source root changed in the Java engine. Reopen Project Structure.');
    }
    if (!editable(project)) throw Error('A build model appeared during review. Reopen Project Structure.');
    const command = action === 'add' ? 'java.project.addToSourcePath' : 'java.project.removeFromSourcePath';
    const response = await java.requestWorkspaceCommand(command, [pathToFileURL(directory).href]);
    if (response?.status !== true) throw Error(response?.message || 'The Java engine rejected the source root change.');
    return directory;
  }

  // The folders under a folder of a module, for the tree of the Sources tab.
  async function folders(request) {
    trusted();
    const snapshot = getSnapshot(), project = observed(snapshot, request?.projectUri), row = moduleRows(snapshot.projects, workspaceRoots()).find(item => item.uri === request?.projectUri);
    if (!project && !row || typeof request.directory !== 'string') throw Error('The selected Java module is no longer imported.');
    const directory = physicalWorkspacePath(request.directory, workspaceRoots());
    // A module file can have content roots beside the folder of the module.
    if (!(row ? inside(row.projectDir, directory) : inside(project.root, directory))) throw Error('Choose a folder inside this Java module.');
    const read = folder => fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.isSymbolicLink());
    const hasFolders = folder => { try { return read(folder).length > 0; } catch { return false; } };
    return read(directory).map(entry => entry.name).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })).slice(0, 1000)
      .map(name => ({ name, path: path.join(directory, name), folders: hasFolders(path.join(directory, name)) }));
  }

  // The window chooses files itself: the dialog of Windows shows either files or folders, and a library can have both.
  const files = request => { trusted(); return filesIn(request ?? {}); };
  const kinds = request => { trusted(); return rootKinds(request?.paths); };
  const sourceFolders = request => { trusted(); return sourceFoldersIn(physicalWorkspacePath(request?.directory, workspaceRoots())); };
  function newDirectory(request) {
    trusted();
    const parent = physicalWorkspacePath(request?.directory, workspaceRoots()), name = typeof request.name === 'string' ? request.name.trim() : '';
    if (!name || /[<>:"|?*\0]/u.test(name) || name.split(/[\\/]/u).some(part => !part || part === '.' || part === '..' || /[. ]$/u.test(part))) throw Error('Enter a name for the directory.');
    const directory = path.join(parent, name);
    if (fs.existsSync(directory)) throw Error(`${name} is there already.`);
    fs.mkdirSync(directory, { recursive: true });
    return { directory };
  }

  // Module and library files of the window, then what the Java engine compiles from them.
  async function saveStructure(request, snapshot) {
    const { writes, folders: touched } = planStructure(request, snapshot.projects, workspaceRoots());
    writeAll(writes);
    for (const { file, text } of writes) output?.appendLine(`Project Structure: ${text === null ? 'removed' : 'wrote'} ${file}.`);
    const result = await java.moduleClasspaths?.sync(), isRead = folder => result?.fed.some(item => same(item, folder)) && !result.changed.some(item => same(item.root, folder) && item.taken === false);
    return { snapshot: await refresh(), isConfirmed: touched.every(isRead) };
  }

  const sdkContentsCommand = request => {
    const sdk = java.projectSdks?.inspect(request?.path);
    return sdk ? sdkContents(sdk.path, sdk.version) : { classpath: [], sourcepath: [] };
  };
  async function pickSdk() {
    trusted();
    const picked = (await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      title: 'Select Home Directory for JDK' }))?.[0];
    return picked?.scheme === 'file' || picked && !picked.scheme ? java.projectSdks.inspect(picked.fsPath) : null;
  }

  // Apply and OK: everything the dialog staged. Each part is checked against the model as it is now, and what the Java engine took is
  // read back before it counts. Changing the SDK restarts the engine, so it comes last.
  async function save(request) {
    if (applying || artifactOperation) throw Error('Finish the current Project Structure change before applying another.');
    applying = true;
    try {
      trusted();
      if (!request || typeof request !== 'object') throw Error('Nothing to apply.');
      const modules = Array.isArray(request.modules) ? request.modules.slice(0, 64) : [], artifacts = Array.isArray(request.artifacts) ? request.artifacts.slice(0, 64) : [];
      const removedArtifacts = Array.isArray(request.removedArtifacts) ? request.removedArtifacts.slice(0, 64) : [];
      let snapshot = await current();
      for (const change of modules) {
        const project = observed(snapshot, change?.uri);
        if (!project || !editable(project) || change.revision !== revision(project)) throw Error('The Java project model changed. Reopen Project Structure before applying.');
        if (change.level !== undefined && !validLevel(change.level)) throw Error('Choose a language level from the list.');
        for (const [action, directories] of [['add', change.add], ['remove', change.remove]]) {
          for (const directory of Array.isArray(directories) ? directories : []) await changeRoot(snapshot, project, action, directory);
        }
        if (change.level !== undefined && shownLevel(project.compliance) !== shownLevel(compliance(change.level))) {
          const value = compliance(change.level), prefix = 'org.eclipse.jdt.core.compiler.';
          const response = await java.requestWorkspaceCommand('java.project.updateSettings', [project.uri,
            { [prefix + 'compliance']: value, [prefix + 'source']: value, [prefix + 'codegen.targetPlatform']: value }]);
          if (response && response.status === false) throw Error(response.message || 'The Java engine rejected the language level.');
        }
      }
      if (modules.length) {
        snapshot = await refresh();
        for (const change of modules) {
          const after = observed(snapshot, change.uri), has = directory => after?.sourceRoots.some(root => !root.unavailable && same(root.path, directory));
          if (!after || (change.add || []).some(directory => !has(directory)) || (change.remove || []).some(has) ||
              change.level !== undefined && shownLevel(after.compliance) !== shownLevel(compliance(change.level))) {
            return { status: 'not-confirmed', message: 'The Java engine accepted the change, but the refreshed model did not confirm it.', model: await publicModel(snapshot) };
          }
        }
      }
      let isRead = true;
      if (request.structure) ({ snapshot, isConfirmed: isRead } = await saveStructure(request.structure, snapshot));
      if (request.languageLevel !== undefined || request.ownLevels) {
        const before = levels(), own = { ...before.modules }, project = request.languageLevel ?? before.project;
        for (const [uri, level] of Object.entries(request.ownLevels || {})) {
          const module = observed(snapshot, uri);
          if (validLevel(level)) own[uri] = level; else if (module && ownFileLevel(module)) own[uri] = ''; else delete own[uri];
        }
        const isSdkDefault = request.languageLevel === undefined ? before.isSdkDefault : request.languageLevel === '';
        await state?.update?.(LEVELS, { project: validLevel(project) ? project : '', modules: own, ...(isSdkDefault && { isSdkDefault }) });
      }
      for (const item of removedArtifacts) {
        const project = observed(snapshot, item?.projectUri);
        if (project) removeArtifact(project, workspaceRoots(), item.id);
      }
      const saved = [];
      for (const item of artifacts) {
        const project = observed(snapshot, item?.projectUri);
        if (!project) throw Error('The selected Java module is no longer imported.');
        // Saving one definition changes the file's revision for the next one; the first must match what the dialog showed.
        const first = !saved.some(row => row.projectUri === project.uri) && !removedArtifacts.some(row => row.projectUri === project.uri);
        const result = saveArtifact(project, workspaceRoots(), { projectUri: project.uri, modelRevision: revision(project), artifact: item.artifact,
          artifactRevision: first ? item.artifactRevision : readArtifactStore(project, workspaceRoots()).revision }, revision(project));
        saved.push({ projectUri: project.uri, id: result.artifact.id });
      }
      if (request.sdks) await java.projectSdks?.update(request.sdks);
      if (request.sdk !== undefined) {
        await java.projectSdks.choose(request.sdk);
        // The engine starts again with the new SDK; its projects are read once it has.
        try { snapshot = await refresh(); } catch (error) { output?.appendLine('Project Structure: the projects were not read after the SDK change: ' + error.message); }
      }
      if (!isRead) return { status: 'not-confirmed', message: 'The module files are written, but the Java engine has not confirmed them. It reads them when it starts the next time.', artifacts: saved, model: await publicModel(snapshot) };
      return { status: 'applied', artifacts: saved, model: await publicModel(snapshot) };
    } finally { applying = false; }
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
    // A build always starts over, so Build and Rebuild are the same.
    if (request.action === 'clean') return cleanArtifact(project, workspaceRoots(), artifact);
    const built = await buildArtifact(project, workspaceRoots(), artifact, { projects: snapshot.projects, jarHome: bundledEngine()?.javaHome });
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

  // The folder buttons of an artifact: its output directory and the one for its manifest.
  async function pickDirectory(request) {
    trusted();
    const snapshot = await current(), project = observed(snapshot, request?.projectUri);
    if (!project) throw Error('The selected Java module is no longer imported.');
    const picked = (await vscode.window.showOpenDialog({ title: typeof request.title === 'string' ? request.title.slice(0, 100) : 'Select Path',
      canSelectFiles: false, canSelectFolders: true,
      canSelectMany: false, defaultUri: vscode.Uri.file(project.root) }))?.[0];
    if (!picked) return null;
    const directory = physicalWorkspacePath(picked.fsPath, workspaceRoots());
    if (!inside(project.root, directory)) throw Error('Choose a directory inside this module.');
    return { directory };
  }

  // Mark Directory As of the Project view (docs/desktop-03880-mark-directory.md): one folder of a general Java module, through the same
  // checks as Apply in this window. IntelliJ IDEA 2026.3 said nothing when it was done; the folder only changed its look. The Java engine
  // compiles source, test and generated roots, so they are in its source path and the other kinds are not. A module with an IntelliJ IDEA
  // module file keeps every row there (docs/desktop-03910-iml-layout.md, docs/desktop-03970-mark-directory-kinds.md); without one only
  // Sources Root and Unmark as Sources Root change the engine's source path.
  const MARKS = ['source', 'test', 'resource', 'testResource', 'generated', 'excluded', 'notExcluded', 'unmark'];
  async function markDirectory(as, item) {
    trusted();
    if (as === 'unmarkSource') as = 'unmark';
    if (!MARKS.includes(as)) throw Error('Choose how to mark the directory.');
    const uri = item?.resourceUri;
    if (!uri || uri.scheme && uri.scheme !== 'file') throw Error('Choose a directory of the project.');
    const directory = physicalWorkspacePath(uri.fsPath, workspaceRoots()), snapshot = await current();
    const found = folderRole(snapshot.projects, directory);
    const project = found && moduleAt(snapshot.projects.filter(each => inside(each.root, directory)).sort((a, b) => b.root.length - a.root.length)[0], directory);
    if (!project || !editable(project)) throw Error('The source roots of this module come from its build. Change them in the build files.');
    const engine = project.sourceRoots.find(root => !root.unavailable && same(root.path, directory));
    if (!project.moduleFile) {
      if (as !== 'source' && as !== 'unmark') throw Error('Choose how to mark the directory.');
      if (!found.marks || found.role !== (as === 'source' ? 'plain' : 'source') || found.generated) throw Error('The directory changed. Open the menu again.');
    } else if (!found.kinds || engine?.generated && !java.moduleClasspaths || as === 'notExcluded' && found.role !== 'excluded' || as === 'unmark' && !['source', 'test', 'resource', 'testResource'].includes(found.role)) {
      throw Error('The directory changed. Open the menu again.');
    }
    const compiled = ['source', 'test', 'generated'].includes(as);
    // The engine follows the module file (iml-classpath.js); without that it is told of the compiled roots alone.
    const isFollowed = project.moduleFile && java.moduleClasspaths?.follows(snapshot.projects.find(each => each.uri === project.uri).root);
    const change = as === 'notExcluded' || isFollowed ? null : compiled && !engine ? 'add' : !compiled && engine ? 'remove' : null;
    if (change) {
      const result = await save({ modules: [{ uri: project.uri, revision: revision(project), [change]: [directory] }] });
      if (result?.status !== 'applied') throw Error(result?.message || 'The Java engine did not confirm the change.');
    }
    if (project.moduleFile) {
      try { setFolderInModuleFile(project.moduleFile, directory, as === 'unmark' ? null : as, workspaceRoots()); }
      catch (error) { throw Error(`${change ? 'The source root changed, but ' : ''}${path.basename(project.moduleFile)} could not be written: ${error.message}`); }
      if (isFollowed) await java.moduleClasspaths.sync();
      // The look of the folder comes from the module file, read again with the model.
      try { await refresh(); } catch { /* The next refresh reads it. */ }
    }
    return { status: 'marked', directory };
  }
  // Mark File As of a file in the Project view (docs/desktop-04010-mark-file-excluded.md): IntelliJ IDEA 2026.3 wrote an excludeFolder
  // line for the file in the module file after the other excluded folders, and Cancel Exclusion took it out again.
  async function markFile(as, item) {
    trusted();
    if (as !== 'excluded' && as !== 'notExcluded') throw Error('Choose how to mark the file.');
    const uri = item?.resourceUri;
    if (!uri || uri.scheme && uri.scheme !== 'file') throw Error('Choose a file of the project.');
    const file = physicalWorkspacePath(uri.fsPath, workspaceRoots(), { directory: false }), snapshot = await current(), found = fileRole(snapshot.projects, file);
    const project = found && moduleAt(snapshot.projects.filter(each => inside(each.root, file)).sort((a, b) => b.root.length - a.root.length)[0], file);
    if (!found?.kinds || !project?.moduleFile || found.excluded !== (as === 'notExcluded')) throw Error('The file changed. Open the menu again.');
    try { setFolderInModuleFile(project.moduleFile, file, as, workspaceRoots()); }
    catch (error) { throw Error(`${path.basename(project.moduleFile)} could not be written: ${error.message}`); }
    await java.moduleClasspaths?.sync();
    // The look of the file comes from the module file, read again with the model.
    try { await refresh(); } catch { /* The next refresh reads it. */ }
    return { status: 'marked', file };
  }
  // Open Module Settings of a folder in the Project view: Project Structure at the module whose own folder it is or which has it as a
  // root (docs/desktop-03900-module-settings.md). From F4 (quiet) another folder does nothing, as in IntelliJ IDEA.
  async function openModuleSettings(item, quiet) {
    const fail = message => { if (quiet === true) return undefined; throw Error(message); };
    const uri = item?.resourceUri;
    if (!uri || uri.scheme && uri.scheme !== 'file') return fail('Choose a directory of the project.');
    const directory = physicalWorkspacePath(uri.fsPath, workspaceRoots()), snapshot = await current();
    const found = folderRole(snapshot.projects, directory);
    if (!found || !found.content && !['source', 'test', 'resource', 'testResource'].includes(found.role)) return fail('Choose the folder of a module or a root of it.');
    const whole = snapshot.projects.filter(each => inside(each.root, directory)).sort((a, b) => b.root.length - a.root.length)[0], part = moduleAt(whole, directory);
    const module = part === whole ? whole.uri : pathToFileURL(part.moduleFile).href;
    await vscode.commands.executeCommand('rocketbrain.desktop.projectStructureDialog', { section: 'modules', module });
    return { status: 'opened', module };
  }
  // Add as Library… of a JAR file or a folder of JAR files (docs/desktop-03960-add-as-library.md): Create Library asks for the name,
  // the level and the module; the library goes to the project's files and the Java engine gets its JAR files when they change.
  async function addAsLibrary(item) {
    trusted();
    const uri = item?.resourceUri;
    if (!uri || uri.scheme && uri.scheme !== 'file') throw Error('Choose a JAR file or a directory of the project.');
    // A JAR file is a file: the check of the path is told so, as for Mark File As (installed 0.396.0 refused every JAR file).
    const target = physicalWorkspacePath(uri.fsPath, workspaceRoots(), { directory: !fs.statSync(uri.fsPath, { throwIfNoEntry: false })?.isFile() }),
      place = libraryPlace(target, workspaceRoots());
    if (!place) throw Error('Libraries are added to IntelliJ IDEA module files. This project has none to add to.');
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.createLibraryDialog', { name: place.name, module: place.module,
      modules: place.modules.map(module => ({ name: module.name, names: module.names })), project: place.taken.project });
    if (!answer) return undefined;
    const file = addLibrary(place, answer);
    output?.appendLine(`Add as Library: ${answer.name} written to ${file}.`);
    try { await vscode.commands.executeCommand('rocketbrain.project.refresh'); } catch { /* The Project view reads the change at its next refresh. */ }
    return { status: 'added', file };
  }
  const shown = handler => async (...args) => {
    try { return await handler(...args); }
    catch (error) { void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error)); return undefined; }
  };

  for (const [name, handler] of [[MARK_DIRECTORY, shown(markDirectory)], [MARK_FILE, shown(markFile)], [OPEN_MODULE_SETTINGS, shown(openModuleSettings)], [ADD_AS_LIBRARY, shown(addAsLibrary)], [OPEN, open], [ARTIFACT_BUILD, buildArtifactCommand], [MAIN_CLASSES, mainClassesCommand],
    [PICK_DIRECTORY, pickDirectory], [SAVE, save], [FOLDERS, folders], [FILES, files], [ROOT_KINDS, kinds], [SOURCE_FOLDERS, sourceFolders], [NEW_DIRECTORY, newDirectory], [SDK_CONTENTS, sdkContentsCommand],
    [PICK_SDK, pickSdk]]) {
    subscriptions.push(vscode.commands.registerCommand(name, handler));
  }
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerProjectStructure, chosenLevels, publicProject, revision, libraryLabel };
