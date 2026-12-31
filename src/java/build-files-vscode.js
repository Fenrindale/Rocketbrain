'use strict';

// Completion, Generate and problems in pom.xml, and completion in build.gradle and build.gradle.kts (docs/desktop-05770-build-files.md). Everything
// is read from the files of the project and from the repositories of this computer. In a project that is not trusted nothing outside of it is
// read and nothing is written.

const fs = require('node:fs');
const path = require('node:path');
const yauzl = require('yauzl');
const { hearDisk, isWithin, keepList } = require('../disk-events');
const { contained } = require('../project-files');
const { writeStep } = require('../one-step-edit');
const { createArtifactWindow } = require('./artifact-window');
const { dependencyElement, elementEdit, pomDependencyEdit, wholeProject } = require('./build-file-edits');
const { gradleCompletions } = require('./gradle-script');
const { createJarClasses } = require('./jar-classes');
const { createArtifactStore, gradleHome, jarOf, joinArtifacts, mavenRepository } = require('./local-artifacts');
const { gradleBuildOf } = require('./missing-class');
const { goalsIn, pomCompletions } = require('./pom-completion');
const { createPomModel, problemsOf } = require('./pom-model');
const { child, readXml, wordIn } = require('./pom-text');
const model = require('./workbench-model');

const GENERATE_IN_POM = 'rocketbrain.java.generateInPom', CHOOSE = 'rocketbrain.desktop.refactoring.choose';
const LEFT_OUT = ['node_modules', 'target', 'build', 'out', '.git', '.gradle', '.idea'];
const LARGEST = 2 * 1024 * 1024, PATIENCE = 1500, QUIET = 400;
const isPom = document => document?.uri.scheme === 'file' && path.basename(document.uri.fsPath).toLowerCase() === 'pom.xml';
/** What comes in time, undefined for what doesn't. The work goes on, so the next one who asks has it. */
const soon = (work, ms) => { let timer; return Promise.race([Promise.resolve(work).catch(() => undefined), new Promise(resolve => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer)); };

/** META-INF/maven/plugin.xml of a plugin, undefined for a JAR without one. */
const pluginText = file => new Promise(resolve => {
  yauzl.open(file, { lazyEntries: true }, (error, zip) => {
    if (error) { resolve(undefined); return; }
    const end = text => { zip.close(); resolve(text); };
    zip.on('entry', entry => {
      if (entry.fileName !== 'META-INF/maven/plugin.xml') { zip.readEntry(); return; }
      if (entry.uncompressedSize > 4 * LARGEST) { end(undefined); return; }
      zip.openReadStream(entry, (problem, stream) => { if (problem) { end(undefined); return; } const parts = []; stream.on('data', part => parts.push(part)); stream.on('error', () => end(undefined)); stream.on('end', () => end(Buffer.concat(parts).toString('utf8'))); });
    });
    zip.on('end', () => resolve(undefined)); zip.on('error', () => resolve(undefined)); zip.readEntry();
  });
});

function registerBuildFiles(vscode, { output, isActive = () => true, home, patience = PATIENCE, quiet = QUIET, keeps } = {}) {
  const { workspace, languages, commands, window } = vscode, subscriptions = [], trusted = () => workspace.isTrusted === true; let disposed = false;
  const folders = () => (workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath), isOwn = file => folders().some(folder => contained(folder, file));
  const roots = () => { try { return model.workspaceRoots(workspace.workspaceFolders ?? []); } catch { return folders(); } };
  const setting = name => { const value = workspace.getConfiguration('rocketbrain.java').get(name, ''); return typeof value === 'string' ? value.trim() : ''; };

  // ----- What is on this computer

  let repository, repositoryFor;
  /** The local repository. settings.xml is read again when a setting changed or some time has gone. */
  const repositoryOf = () => {
    const configured = setting('maven.localRepository'), userSettings = setting('maven.userSettings'), key = `${configured}\n${userSettings}\n${Math.floor(Date.now() / 10_000)}`;
    if (repositoryFor !== key) { repositoryFor = key; repository = mavenRepository({ configured, userSettings, ...home && { home, env: {} } }); } return repository;
  };
  const maven = createArtifactStore({ roots: () => [{ tool: 'maven', folder: repositoryOf() }], ...keeps && { keeps } });
  const gradle = createArtifactStore({ roots: () => [{ tool: 'gradle', folder: path.join(gradleHome({ configured: setting('gradleUserHome'), ...home && { home, env: {} } }), 'caches', 'modules-2', 'files-2.1') }], ...keeps && { keeps } });
  let joined;
  const both = async () => { const [one, other] = await Promise.all([maven.get(), gradle.get()]); if (joined?.one !== one || joined.other !== other) joined = { one, other, all: joinArtifacts([one, other]) }; return joined.all; };
  const classes = createJarClasses(), artifactsOf = kind => trusted() ? kind === 'maven' ? maven.get() : both() : Promise.resolve(undefined);
  const mavenWindow = createArtifactWindow(vscode, { artifacts: artifactsOf, classes }); subscriptions.push(mavenWindow);

  // ----- The files of the project

  const same = (a, b) => path.relative(a, b) === '', opened = file => workspace.textDocuments.find(document => !document.isClosed && document.uri.scheme === 'file' && same(document.uri.fsPath, file));
  /** A text as the editor has it. Nothing outside of a project that is not trusted. */
  async function read(file) {
    const document = opened(file); if (document) return document.getText(); if (!trusted() && !isOwn(file)) return undefined;
    try { const stat = await fs.promises.stat(file); return stat.isFile() && stat.size <= LARGEST ? (await fs.promises.readFile(file, 'utf8')).replace(/^\ufeff/u, '') : undefined; } catch { return undefined; }
  }
  const pattern = `**/{${LEFT_OUT.join(',')}}/**`, search = async (name, most) => (await workspace.findFiles(name, pattern, most)).filter(uri => uri.scheme === 'file').map(uri => uri.fsPath);
  const disk = hearDisk(vscode, (file, what) => { if (path.basename(file).toLowerCase() === 'pom.xml' ? !isWithin(workspace, file, LEFT_OUT) : what !== 'changed' && !path.extname(file)) { if (what !== 'changed') poms.forget(); checkAll(); } }); subscriptions.push(disk);
  const poms = keepList(disk, () => search('**/pom.xml', 500));
  let modules = new Map();
  const pomModel = createPomModel({ read, repository: () => trusted() ? repositoryOf() : undefined, moduleOf: (group, artifact) => modules.get(`${group}:${artifact}`) });
  /** The modules of the project by what their own pom.xml says. */
  async function modulesOf() {
    const found = [];
    for (const file of await poms.now()) {
      const document = await pomModel.load(file), project = document && child(document.root, 'project'); if (!project) continue; const parent = child(project, 'parent'), word = name => wordIn(document, project, name);
      found.push({ file, group: word('groupId') || wordIn(document, parent, 'groupId'), artifact: word('artifactId'), version: word('version') || wordIn(document, parent, 'version'), packaging: word('packaging') || 'jar', parent: `${wordIn(document, parent, 'groupId')}:${wordIn(document, parent, 'artifactId')}` });
    }
    modules = new Map(found.map(one => [`${one.group}:${one.artifact}`, one.file])); return found;
  }
  /** A POM with its parents, after the modules of the project are known. */
  const effective = async (file, text) => { await modulesOf(); return pomModel.effective(file, text); };

  // ----- Completion

  const { CompletionItemKind: Kind } = vscode, ICONS = { element: Kind.Property, artifact: Kind.Module, group: Kind.Module, version: Kind.Value, property: Kind.Variable, folder: Kind.Folder, goal: Kind.Function, word: Kind.Value, configuration: Kind.Function, plugin: Kind.Module, project: Kind.Folder, block: Kind.Struct };
  function itemsOf(document, position, rows, isIncomplete) {
    const line = document.lineAt(position.line).text.length, from = document.offsetAt(new vscode.Position(position.line, 0)), to = from + line, point = offset => document.positionAt(offset);
    const items = rows.map(row => {
      const item = new vscode.CompletionItem(row.description ? { label: row.label, description: row.description } : row.label, ICONS[row.kind] ?? Kind.Value);
      item.insertText = row.isSnippet ? new vscode.SnippetString(row.insert) : row.insert; item.filterText = row.filter ?? row.label; item.sortText = String(row.order).padStart(5, '0');
      // An item changes one line only.
      item.range = new vscode.Range(point(Math.max(from, row.start)), point(Math.min(to, row.end)));
      if (row.detail) item.detail = String(row.detail);
      if (row.extra?.length) item.additionalTextEdits = row.extra.map(change => vscode.TextEdit.replace(new vscode.Range(point(change.start), point(change.end)), change.text));
      if (row.again) item.command = { title: 'Complete Code', command: 'editor.action.triggerSuggest' };
      return item;
    });
    return { items, isIncomplete };
  }
  const goals = new Map();
  async function goalsOf(group, artifact, version) {
    const entry = trusted() && (await maven.get()).get(group, artifact, version), file = entry && await jarOf(artifact, version, entry); if (!file) return [];
    if (!goals.has(file)) goals.set(file, pluginText(file).then(text => text ? goalsIn(readXml(text)) : [])); return goals.get(file);
  }
  const pomProvider = { async provideCompletionItems(document, position, token) {
    if (!isActive() || !isPom(document)) return undefined;
    const text = document.getText(), [artifacts, facts] = await Promise.all([soon(artifactsOf('maven'), patience), soon(modulesOf().then(async list => ({ list, model: await pomModel.effective(document.uri.fsPath, text) })), patience)]); if (token?.isCancellationRequested) return undefined;
    const rows = await pomCompletions(facts?.model?.document ?? readXml(text), document.offsetAt(position), { model: facts?.model, modules: facts?.list, artifacts, goals: goalsOf });
    return itemsOf(document, position, rows, rows.isCut === true || trusted() && !artifacts || !facts);
  } };
  const gradleProvider = { async provideCompletionItems(document, position, token) {
    if (!isActive()) return undefined;
    const artifacts = await soon(artifactsOf('gradle'), patience); if (token?.isCancellationRequested) return undefined;
    const folder = path.dirname(document.uri.fsPath), build = gradleBuildOf(folder, folders()), own = [...build?.projects ?? []].find(([, at]) => same(at, folder))?.[0];
    const rows = gradleCompletions(document.getText(), document.offsetAt(position), { artifacts, isKotlin: /\.kts$/iu.test(document.uri.fsPath), projects: [...build?.projects.keys() ?? []].filter(name => name !== ':' && name !== own) });
    return itemsOf(document, position, rows, rows.isCut === true || trusted() && !artifacts);
  } };
  subscriptions.push(languages.registerCompletionItemProvider({ scheme: 'file', pattern: '**/pom.xml' }, pomProvider, '<', '/', '$', '{', '.', '-', ':'),
    languages.registerCompletionItemProvider({ scheme: 'file', pattern: '**/{build.gradle,build.gradle.kts}' }, gradleProvider, "'", '"', '.', '-', ':'));

  // ----- Problems

  const problems = languages.createDiagnosticCollection('rocketbrain-maven'), timers = new Map(), shown = new Map(); subscriptions.push(problems);
  const SEVERITY = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning };
  const hasModule = place => { if (!trusted() && !isOwn(place)) return undefined; try { const stat = fs.statSync(place); return stat.isFile() || fs.existsSync(path.join(place, 'pom.xml')); } catch { return false; } };
  /** Maven tells of a version that is missing as well, once the engine has loaded the file. Once is enough. */
  const saidByEngine = (uri, message) => { const [name] = /^[^\s]+/u.exec(message); return languages.getDiagnostics(uri).some(item => item.source !== 'Maven' && item.message.includes('.version') && item.message.includes(name)); };
  function publish(document) {
    const found = shown.get(document.uri.toString()) ?? [];
    problems.set(document.uri, found.filter(item => item.code !== 'no-version' || !saidByEngine(document.uri, item.message)).map(item => { const diagnostic = new vscode.Diagnostic(new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.message, SEVERITY[item.severity]); diagnostic.source = 'Maven'; diagnostic.code = item.code; return diagnostic; }));
  }
  async function check(document) {
    const { version } = document, text = document.getText(); if (disposed || document.isClosed || !isActive()) { problems.delete(document.uri); return; }
    const found = await effective(document.uri.fsPath, text).catch(error => { output?.appendLine(`pom.xml: ${error.message}`); return undefined; });
    // Another check is on its way for a text that was changed meanwhile.
    if (disposed || document.isClosed || document.version !== version) return;
    shown.set(document.uri.toString(), found ? problemsOf(found, { hasModule }) : []); publish(document);
  }
  function soonCheck(document, wait = quiet) { const key = document.uri.toString(); clearTimeout(timers.get(key)); const timer = setTimeout(() => { timers.delete(key); void check(document); }, wait); timer.unref?.(); timers.set(key, timer); }
  function checkAll() { for (const document of workspace.textDocuments) if (isPom(document)) soonCheck(document); }
  subscriptions.push(workspace.onDidOpenTextDocument(document => { if (isPom(document)) soonCheck(document, 0); }),
    // A parent that is open gives its children other properties while it is written.
    workspace.onDidChangeTextDocument(({ document, contentChanges }) => { if (isPom(document) && contentChanges.length) checkAll(); }),
    workspace.onDidCloseTextDocument(document => { if (!isPom(document)) return; const key = document.uri.toString(); clearTimeout(timers.get(key)); timers.delete(key); shown.delete(key); problems.delete(document.uri); }),
    languages.onDidChangeDiagnostics(({ uris }) => { for (const uri of uris) { const document = shown.get(uri.toString())?.some(item => item.code === 'no-version') && opened(uri.fsPath); if (document) republish(document); } }));
  if (workspace.onDidGrantWorkspaceTrust) subscriptions.push(workspace.onDidGrantWorkspaceTrust(checkAll));
  const told = new Map();
  /** Again only when the engine says something else than before: our own problems are told here as well. */
  function republish(document) { const key = document.uri.toString(), now = (shown.get(key) ?? []).filter(item => item.code === 'no-version' && saidByEngine(document.uri, item.message)).length; if (told.get(key) === now) return; told.set(key, now); publish(document); }
  checkAll();

  // ----- Generate in pom.xml

  async function generate() {
    const editor = window.activeTextEditor, document = editor?.document; if (!isPom(document)) throw Error('Open a pom.xml first.');
    if (!trusted()) throw Error('Trust this project before changing its files.');
    const version = document.version, text = document.getText(), caret = document.offsetAt(editor.selection.active); if (!wholeProject(text)) throw Error('Some element of this pom.xml is not closed yet. Finish it first.');
    const found = await effective(document.uri.fsPath, text), list = await modulesOf(), { project, own } = found;
    // A module of this POM can't be its parent.
    const parents = list.filter(one => one.packaging === 'pom' && !same(one.file, document.uri.fsPath) && one.parent !== `${own.group}:${own.artifact}`);
    const managed = [...found.managed.entries()].filter(([key]) => !project.children.some(node => node.name === 'dependencies' && node.children.some(item => `${wordIn(found.document, item, 'groupId')}:${wordIn(found.document, item, 'artifactId')}:${wordIn(found.document, item, 'type') || 'jar'}` === key))).map(([, one]) => one).sort((a, b) => `${a.group}:${a.artifact}` < `${b.group}:${b.artifact}` ? -1 : 1);
    const none = 'It is in this pom.xml already.', template = (names, name, inner) => ({ edit: elementEdit(text, names, [name, inner.map(item => [item, ''])], { near: caret }), again: true });
    const rows = [
      { label: 'Dependency', async run() { const one = await mavenWindow.choose({ from: 'maven' }); if (!one) return undefined; const isManaged = found.managed.has(`${one.group}:${one.artifact}:jar`); return { edit: pomDependencyEdit(text, { ...one, version: isManaged ? '' : one.version }, { near: caret }) ?? none }; } },
      { label: 'Managed Dependency', off: !managed.length, async run() { const one = await mavenWindow.chooseManaged(managed); return one && { edit: pomDependencyEdit(text, { ...one, version: '', scope: '' }, { near: caret }) ?? none }; } },
      { label: 'Dependency Template', line: true, run: () => ({ edit: elementEdit(text, ['dependencies'], dependencyElement({}, { blank: ['groupId', 'artifactId', 'version'] }), { near: caret }), again: true }) },
      { label: 'Plugin Template', run: () => template(['build', 'plugins'], 'plugin', ['groupId', 'artifactId', 'version']) },
      { label: 'Repository Template', run: () => ({ ...template(['repositories'], 'repository', ['id', 'name', 'url']), again: false }) },
      { label: 'Parent', line: true, off: Boolean(child(project, 'parent')) || !parents.length, async run() {
        const row = parents.length === 1 ? 0 : await commands.executeCommand(CHOOSE, { title: 'Choose Parent', plain: true, rows: parents.map(one => ({ label: `${one.group}:${one.artifact}:${one.version}` })) }), one = parents[row]; if (!one) return undefined;
        const way = path.relative(path.dirname(document.uri.fsPath), one.file).split(path.sep).join('/'), first = child(project, 'modelVersion');
        return { edit: elementEdit(text, [], ['parent', [['groupId', one.group], ['artifactId', one.artifact], ['version', one.version], ...way === '../pom.xml' ? [] : [['relativePath', way]]]], { near: first?.end ?? project.open }) };
      } }
    ];
    const chosen = rows[await commands.executeCommand(CHOOSE, { title: 'Generate', plain: true, rows: rows.map(({ label, off, line }) => ({ label, ...off && { off: true }, ...line && { line: true } })) })], made = await chosen?.run(); if (!made?.edit) return false;
    if (typeof made.edit === 'string') { void window.showInformationMessage(made.edit); return false; }
    const { edit } = made; if (!await writeStep(vscode, editor, [edit], [edit.select, edit.select], { text, version })) throw Error('The file changed in the meantime. Start Generate again.');
    if (made.again) await commands.executeCommand('editor.action.triggerSuggest');
    return true;
  }
  subscriptions.push(commands.registerCommand(GENERATE_IN_POM, async () => { try { return await generate(); } catch (error) { if (!disposed) void window.showErrorMessage(error.message); return false; } }));

  return { classes, artifacts: () => artifactsOf('gradle'), effective, filesNamed: name => search(`**/${name}`, 50), read, roots, window: mavenWindow,
    /** What was loaded for the project can have brought new artifacts. */
    forget() { maven.forget(); gradle.forget(); },
    dispose() { if (disposed) return; disposed = true; for (const timer of timers.values()) clearTimeout(timer); for (const item of subscriptions.splice(0)) item?.dispose?.(); } };
}

module.exports = { GENERATE_IN_POM, isPom, registerBuildFiles };
