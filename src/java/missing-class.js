'use strict';

// Where a class that the Java engine doesn't know could come from (docs/desktop-05770-build-files.md): another module of the project, a library that
// another module has, or an artifact of this computer. Answers what each quick fix would write; missing-class-vscode.js shows and writes it.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { gradleSettings } = require('./dependency-builds');
const { readLibraries } = require('./iml-modules');
const { packageOf } = require('./import-hint-vscode');
const { wantedClass } = require('./jar-classes');
const { buildFileOf } = require('./module-reload');
const { moduleRows, planStructure } = require('./project-structure-modules');
const { libraryLabel } = require('./project-structure-vscode');

const same = (a, b) => path.relative(a, b) === '';
const inside = (folder, file) => { const way = path.relative(folder, file); return way === '' || !way.startsWith('..') && !path.isAbsolute(way); };
const longest = (list, file, folderOf) => list.filter(item => inside(folderOf(item), file)).sort((a, b) => folderOf(b).length - folderOf(a).length)[0];
const digest = value => createHash('sha256').update(value).digest('hex');
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Whether a source makes this class for everybody: a top class with the word public. */
const isPublic = (text, name) => new RegExp(`(?:^|[\\n;}\\s])public\\s+(?:(?:abstract|final|sealed|non-sealed|strictfp)\\s+)*(?:class|interface|enum|record|@interface)\\s+${escaped(name)}(?![\\p{L}\\p{N}_$])`, 'u').test(text);
/** The one class that an import of the file names for this short name. */
const importedAs = (text, name) => new RegExp(`^[ \\t]*import\\s+([\\p{L}\\p{N}_$.]+\\.${escaped(name)})\\s*;`, 'mu').exec(text)?.[1];

/** What the coordinates of a JAR are, by its place in the repository of Maven or in the cache of Gradle. */
function coordinatesOf(file) {
  const label = libraryLabel(file), [, tool, group, artifact, version] = /^(Maven|Gradle): ([^:]+):([^:]+):([^:]+)$/u.exec(label) ?? [];
  if (!group) return undefined;
  // A classifier stands between the version and the ending.
  const [, classifier] = new RegExp(`^${escaped(`${artifact}-${version}`)}-(.+)\\.jar$`, 'iu').exec(path.basename(file)) ?? [];
  return { tool, group, artifact, version, ...classifier && !/^\d{8}\.\d{6}-\d+$/u.test(classifier) && { classifier } };
}
/** The paths of the Gradle build that a folder belongs to, as { file, projects }: the settings above it name them. */
function gradleBuildOf(folder, roots) {
  for (let now = folder; roots.some(root => inside(root, now)); now = path.dirname(now)) {
    for (const name of ['settings.gradle.kts', 'settings.gradle']) {
      const file = path.join(now, name); let text; try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      return { file, projects: gradleSettings({ path: file, text }).projects };
    }
    if (path.dirname(now) === now) break;
  }
  return undefined;
}

/**
 * java: the Java features with workbench.getSnapshot(). roots(): the folders of the project. read(file): the text of a file as the editor has it.
 * filesNamed(name): the files of the project with this name. classes: jar-classes.js. model(file): the POM with its parents.
 */
function createMissingClass({ java, roots, read, filesNamed, classes, model }) {
  const projects = () => java.workbench?.getSnapshot?.()?.projects ?? [];
  const isTestFile = (project, file, contents = []) => {
    const marked = longest(contents.flatMap(content => content.roots), file, root => root.path); if (marked) return marked.kind === 'test' || marked.kind === 'testResource';
    const root = longest((project.sourceRoots ?? []).filter(item => !item.unavailable), file, item => item.path); return root?.scope === 'test' || root?.moduleTest === true;
  };
  /** The module of a file: a project of Maven or Gradle, or a module with a module file. */
  function moduleOf(file) {
    const project = longest(projects().filter(item => !item.buildOnly), file, item => item.root); if (!project) return undefined;
    if (project.tool === 'maven' || project.tool === 'gradle') return { kind: project.tool, name: project.name, project, root: project.root, isTest: isTestFile(project, file) };
    const rows = moduleRows(projects(), roots()), holding = rows.map(row => ({ row, content: longest(row.module.contents, file, item => item.path) })).filter(item => item.content).sort((a, b) => b.content.path.length - a.content.path.length)[0];
    return holding && { kind: 'iml', name: holding.row.module.name, project: holding.row.project, row: holding.row, rows, root: holding.row.module.dir, isTest: isTestFile(holding.row.project, file, holding.row.module.contents) };
  }

  /** The modules of the project with a class of this name in their sources, as [{ module, names }]. */
  async function inModules(own, name, wanted) {
    const found = new Map();
    for (const file of await filesNamed(`${name}.java`)) {
      const other = moduleOf(file); if (!other || other.kind !== own.kind || same(other.root, own.root) && other.name === own.name || other.isTest) continue;
      const text = await read(file); if (text === undefined || !isPublic(text, name)) continue;
      const owner = packageOf(text), full = owner ? `${owner}.${name}` : name; if (wanted ? full !== wanted : !owner) continue;
      const key = `${other.root}|${other.name}`; if (!found.has(key)) found.set(key, { module: other, names: [] }); found.get(key).names.push(full);
    }
    return [...found.values()];
  }

  /** JAR → what brings it, for every library that another module has and this one has not. */
  async function librariesAround(own) {
    const found = new Map(), key = file => path.normalize(file).toLowerCase();
    if (own.kind === 'iml') {
      const { row, rows } = own, tables = new Map(), table = folder => { if (!tables.has(folder)) tables.set(folder, readLibraries(folder)); return tables.get(folder); };
      const filesOf = list => list.filter(root => root.path).flatMap(root => { if (root.kind === 'classes') return /\.(?:jar|zip)$/iu.test(root.path) ? [root.path] : []; if (root.kind !== 'jars') return []; try { return fs.readdirSync(root.path).filter(name => /\.jar$/iu.test(name)).map(name => path.join(root.path, name)); } catch { return []; } });
      const entries = item => item.module.entries.flatMap(entry => { const library = entry.type === 'library' && entry.level === 'project' ? table(item.projectDir).find(one => one.name === entry.name) : undefined; return library ? [{ entry, library, files: filesOf(library.roots) }] : entry.type === 'jars' ? [{ entry, files: filesOf(entry.roots) }] : []; });
      const has = new Set(entries(row).flatMap(item => item.files).map(key));
      for (const other of rows) if (other !== row && other.projectDir === row.projectDir) for (const { entry, library, files } of entries(other)) for (const file of files) {
        if (has.has(key(file)) || found.has(key(file))) continue;
        found.set(key(file), { file, label: library?.name ?? entry.name ?? path.basename(file), entry: library ? { type: 'library', library: `${row.projectDir}|${library.id}` } : { type: 'jars', ...entry.name && { name: entry.name }, roots: entry.roots.filter(root => root.path).map(({ kind, path: at, recursive }) => ({ kind, path: at, ...recursive && { recursive } })) } });
      }
      return found;
    }
    const pathsOf = async project => {
      const tested = await Promise.resolve(java.requestWorkspaceCommand?.('java.project.getClasspaths', [project.uri, { scope: 'test' }])).catch(() => undefined);
      return [...(project.libraries ?? []).map(item => item.path), ...tested?.classpaths ?? [], ...tested?.modulepaths ?? []].filter(file => typeof file === 'string' && /\.jar$/iu.test(file));
    };
    const has = new Set((await pathsOf(own.project)).map(key));
    for (const other of projects()) if (other !== own.project && other.tool === own.kind && !other.buildOnly) for (const file of await pathsOf(other)) {
      const wanted = !has.has(key(file)) && !found.has(key(file)) && coordinatesOf(file); if (wanted) found.set(key(file), { file, label: libraryLabel(file), wanted });
    }
    return found;
  }

  /**
   * The quick fixes for a class: [{ id, kind, label, names }]. names: the qualified names it could mean. `search` is always there where the
   * build file can take an artifact. text: the source that lacks it, and wanted the whole name when that is known.
   */
  async function fixes({ file, text, name, wanted = importedAs(text, name) }) {
    const own = moduleOf(file); if (!own) return [];
    const found = [], canWrite = own.kind === 'iml' || buildFileOf(own.project, roots());
    if (!canWrite) return [];
    if (own.kind !== 'iml' || !own.row.isJoined) for (const { module, names } of await inModules(own, name, wanted)) {
      if (own.kind === 'iml' && (module.row.projectDir !== own.row.projectDir || !module.row.isOwn || module.row.isJoined)) continue;
      found.push({ id: `module ${module.root} ${module.name}`, kind: 'module', label: `Add dependency on module '${module.name}'`, names, own, module });
    }
    const around = await librariesAround(own), hits = new Map(), asked = wantedClass(wanted ?? name, { isWhole: true });
    if (asked) await classes.find([...around.values()].map(item => item.file), asked, (jar, names) => { hits.set(jar, names); });
    const labels = new Set();
    for (const item of around.values()) { const names = hits.get(item.file); if (!names || labels.has(item.label)) continue; labels.add(item.label); found.push({ id: `library ${item.label}`, kind: 'library', label: `Add '${item.label}' to classpath`, names, own, library: item }); }
    return found;
  }
  const searchFix = file => { const own = moduleOf(file); return own && own.kind !== 'iml' && buildFileOf(own.project, roots()) ? { id: 'search', kind: 'search', label: `Add ${own.kind === 'maven' ? 'Maven' : 'Gradle'} dependency…`, names: [], own } : undefined; };

  // ----- What a fix writes

  /** The module as an artifact, by its own pom.xml. */
  async function artifactOf(module) {
    const file = buildFileOf(module.project, roots()), found = file && await model(file); if (!found) throw Error(`The pom.xml of ${module.name} can't be read.`);
    const { group, artifact, version, packaging } = found.own; if (!group || !artifact || !version) throw Error(`The pom.xml of ${module.name} doesn't name its coordinates.`);
    if (packaging === 'pom') throw Error(`${module.name} only holds other modules. It has no classes of its own to depend on.`);
    return { group, artifact, version };
  }
  /** The files that change: { file, dependency, configuration } for a build file, or { writes } for module files. */
  async function changeOf(fix, chosen) {
    const { own } = fix;
    if (own.kind === 'iml') {
      const { row } = own, scope = own.isTest ? 'Test' : 'Compile', entry = fix.kind === 'module' ? { type: 'module', name: fix.module.name } : fix.library.entry;
      const entries = [...row.module.entries.filter(item => item.type !== 'other'), { ...entry, scope, exported: false }];
      return { writes: planStructure({ modules: [{ uri: row.uri, revision: digest(row.module.text), entries }] }, projects(), roots()).writes };
    }
    const file = buildFileOf(own.project, roots()); if (!file) throw Error(`${own.name} has no build file that can be changed.`);
    if (own.kind === 'gradle') {
      const configuration = own.isTest ? 'testImplementation' : 'implementation'; if (fix.kind !== 'module') return { file, configuration, dependency: chosen ?? fix.library.wanted };
      const build = gradleBuildOf(own.root, roots()), [project] = [...build?.projects ?? []].find(([, folder]) => same(folder, fix.module.root)) ?? [];
      if (!project || project === ':') throw Error(`The settings of this Gradle build don't name ${fix.module.name} in a way that can be read without Gradle.`);
      return { file, configuration, dependency: { project } };
    }
    const dependency = chosen ?? (fix.kind === 'module' ? await artifactOf(fix.module) : fix.library.wanted), managed = (await model(file))?.managed;
    return { file, dependency: { ...dependency, version: managed?.has(`${dependency.group}:${dependency.artifact}:jar${dependency.classifier ? `:${dependency.classifier}` : ''}`) ? '' : dependency.version, scope: own.isTest ? 'test' : 'compile' } };
  }
  return { changeOf, fixes, moduleOf, searchFix };
}

module.exports = { coordinatesOf, createMissingClass, gradleBuildOf, importedAs, isPublic };
