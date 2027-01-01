'use strict';

// What the Java engine compiles is what the IntelliJ IDEA module files say (docs/desktop-05730-module-dependencies.md): the source and test
// roots without the excluded folders, the libraries with their scope and in their order, and the modules. The engine takes a classpath from a
// .classpath file only. For a folder of sources it keeps that file in its own storage and never in the project; a module that Rocketbrain has
// described to it (iml-engine-files.js) has it beside the module file. Its own commands know neither an order, a scope nor an excluded folder.
const fs = require('node:fs');
const path = require('node:path');
const { OUTPUT, isDescribed } = require('./iml-layout');
const { moduleFiles } = require('./iml-libraries');
const { parse, readLibraries, readModule } = require('./iml-modules');
const { patternsFor } = require('./build-settings');
const { changedClasspath, folderOf, putProcessing, readClasspath, storedFolder } = require('./engine-classpaths');

const TEST_OUTPUT = '.rocketbrain-jdt-out-tests', GENERATED = '.rocketbrain-jdt-out-generated/', JRE = 'org.eclipse.jdt.launching.JRE_CONTAINER';
const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts'], FOLDER_JARS = 512;
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const inside = (parent, child) => { const relative = path.relative(parent, child); return !relative.startsWith('..') && !path.isAbsolute(relative); };
const slashes = file => file.split(path.sep).join('/');
const xml = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stat = file => { try { return fs.statSync(file); } catch { return undefined; } };
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; } };
const jarsIn = (folder, deep) => { let list; try { list = fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  return list.flatMap(entry => entry.isFile() && /\.jar$/iu.test(entry.name) ? [path.join(folder, entry.name)] : deep && entry.isDirectory() ? jarsIn(path.join(folder, entry.name), deep) : []).slice(0, FOLDER_JARS); };

const projectNameIn = folder => /<name>([^<]+)<\/name>/u.exec(read(path.join(folder, '.project')) ?? '')?.[1];

/** The class files of a library with their sources: a single source root serves every class root, others go to the JAR file of their name. */
function libraryRoots(roots) {
  const of = (kind, folderKind) => [...new Set(roots.flatMap(root => root.kind === kind && root.path && stat(root.path) ? [root.path] : root.kind === folderKind && root.path ? jarsIn(root.path, root.recursive) : []))];
  const classes = of('classes', 'jars'), sources = of('sources', 'sourceJars'), stem = file => path.basename(file).replace(/\.(?:jar|zip)$/iu, '').toLowerCase();
  const javadoc = roots.find(root => root.kind === 'javadoc' && (!root.path || stat(root.path)));
  return classes.map(file => ({ path: file, source: sources.length === 1 ? sources[0] : sources.find(item => stem(item) === `${stem(file)}-sources` || stem(item) === stem(file) && !same(item, file)),
    javadoc: javadoc && (javadoc.path ? stat(javadoc.path).isDirectory() ? `file:/${slashes(javadoc.path)}/` : `jar:file:/${slashes(javadoc.path)}!/` : javadoc.url) }));
}

/**
 * The .classpath of one project of the engine for these modules. `prefix` is what the engine calls the folder `base` ('_/' for its own link to
 * a folder of sources), `outputs` the folders for the classes of the sources and of the tests, `projectOf` the project of a module that another
 * one needs, and `jreOf` the container of a JDK that a module names. A JAR file or folder that is not there would keep the engine from
 * compiling, so it is left out and named in `missing`. `excludes` is what a build leaves out, and processing(jars) what the annotation processors
 * need when there are any: the folders of their sources as the engine calls them and as the disk has them.
 */
function classpathOf(modules, { base, prefix = '', outputs, libraries, projectOf = () => undefined, jreOf = () => undefined, excludes = [], processing = () => undefined }) {
  const sourceLines = [], lines = [], gone = [], missing = [], libraryLines = new Map(), roots = modules.flatMap(module => module.contents.flatMap(content => content.roots.map(root => ({ ...root, content }))));
  const excluded = modules.flatMap(module => module.contents.flatMap(content => content.excluded)), taken = new Set();
  const attributes = list => list.length ? `<attributes>${list.map(([name, value]) => `<attribute name="${name}" value="${xml(value)}"/>`).join('')}</attributes>` : '';
  let hasJre = false, made;
  const addSources = module => {
    for (const { path: folder, kind, content } of roots.filter(root => module.contents.includes(root.content) && (root.kind === 'source' || root.kind === 'test'))) {
      const key = folder.toLowerCase();
      if (taken.has(key) || !inside(base, folder) || excluded.some(item => same(item, folder))) continue;
      if (!stat(folder)?.isDirectory()) { gone.push(folder); continue; }
      taken.add(key);
      const below = item => !same(item, folder) && inside(folder, item), relative = item => slashes(path.relative(folder, item));
      // A root inside this one is one of its own, whatever its kind is.
      const without = [...new Set([...patternsFor(folder, excludes), ...[...excluded, ...roots.map(root => root.path), ...made?.folders ?? []].filter(below).map(item => `${relative(item)}${stat(item)?.isFile() ? '' : '/'}`),
        ...content.patterns.flatMap(pattern => [`**/${pattern}`, `**/${pattern}/`])])];
      const at = slashes(path.relative(base, folder));
      sourceLines.push(`<classpathentry${without.length ? ` excluding="${xml(without.join('|'))}"` : ''} kind="src"${kind === 'test' ? ` output="${outputs.tests}"` : ''} path="${xml(`${prefix}${at}`.replace(/\/$/u, ''))}">${attributes(kind === 'test' ? [['test', 'true']] : [])}</classpathentry>`);
    }
  };
  const addLibrary = (library, { scope, exported }) => {
    for (const root of library.roots) if ((root.kind === 'classes' || root.kind === 'jars') && root.path && !stat(root.path)) missing.push(root.path);
    for (const file of libraryRoots(library.roots)) {
      const key = file.path.toLowerCase(), known = libraryLines.get(key);
      // The first line of a JAR file decides its place; another one can only make it visible to more.
      if (known) { if (known.scope !== scope && known.scope !== 'Compile') known.scope = [known.scope, scope].includes('Compile') ? 'Compile' : known.scope === 'Test' ? scope : known.scope; known.exported ||= exported; continue; }
      const line = { ...file, scope, exported }; libraryLines.set(key, line); lines.push(line);
    }
  };
  // The compiler of the engine takes a class of the module before one of a library, wherever its sources stand, and its editor would not: they
  // come first for both. The order counts among the libraries and modules.
  for (const module of modules) {
    for (const entry of module.entries) {
      if (entry.type === 'sdk' && !hasJre) { hasJre = true; lines.push(`<classpathentry kind="con" path="${xml(entry.name && jreOf(entry.name) || JRE)}"/>`); }
      else if (entry.type === 'jars') addLibrary(entry, entry);
      else if (entry.type === 'library' && entry.level === 'project') { const library = libraries.find(item => item.name === entry.name); if (library) addLibrary(library, entry); }
      else if (entry.type === 'module') {
        const name = projectOf(entry.name);
        if (name) lines.push(`<classpathentry combineaccessrules="false"${entry.exported ? ' exported="true"' : ''} kind="src" path="/${xml(name)}">${rules(entry.scope)}${attributes(entry.scope === 'Test' ? [['test', 'true']] : [])}</classpathentry>`);
      }
    }
  }
  if (!hasJre) lines.push(`<classpathentry kind="con" path="${JRE}"/>`);
  made = processing([...libraryLines.values()].map(line => line.path)); for (const module of modules) addSources(module);
  if (made) for (const [at, isTest] of [[made.main, false], [made.test, true]]) sourceLines.push(`<classpathentry kind="src"${isTest ? ` output="${outputs.tests}"` : ''} path="${xml(at)}">${attributes([['optional', 'true'], ...isTest ? [['test', 'true']] : []])}</classpathentry>`);
  const text = line => typeof line === 'string' ? line : `<classpathentry${line.exported ? ' exported="true"' : ''} kind="lib" path="${xml(slashes(line.path))}"${line.source ? ` sourcepath="${xml(slashes(line.source))}"` : ''}>${rules(line.scope)}${
    attributes([...(line.scope === 'Test' ? [['test', 'true']] : []), ...(line.javadoc ? [['javadoc_location', line.javadoc]] : [])])}</classpathentry>`;
  const provided = [...libraryLines.values()].filter(line => line.scope === 'Provided').map(line => line.path), hasRuntime = modules.some(module => module.entries.some(entry => entry.scope === 'Runtime'));
  return { missing: [...new Set([...gone, ...missing])], provided, hasRuntime, made, text: ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>', ...[...sourceLines, ...lines].map(line => `  ${text(line)}`), `  <classpathentry kind="output" path="${outputs.main}"/>`, '</classpath>', ''].join('\n') };
}
// Runtime: there when the program runs, and refused in the sources.
const rules = scope => scope === 'Runtime' ? '<accessrules><accessrule kind="nonaccessible" pattern="**"/></accessrules>' : '';

/** What a .classpath says, whoever wrote it: the engine writes the attributes and lines of a file in its own way. */
function meaningOf(text) {
  const root = text && parse(text); if (!root) return undefined;
  const key = node => [node.name, node.attrs.filter(([name, value]) => !(name === 'exported' && value === 'false') && !(name === 'excluding' && !value)).map(pair => pair.join('=')).sort(),
    node.children.filter(child => child.children.length || child.name !== 'attributes' && child.name !== 'accessrules').map(key).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)];
  return JSON.stringify([root.name, root.children.filter(node => !(node.name === 'classpathentry' && node.attrs.some(([name, value]) => name === 'kind' && value === 'output'))).map(key), root.children.filter(node => node.attrs.some(([name, value]) => name === 'kind' && value === 'output')).map(key)]);
}

/** The folder in the storage of the engine with the .project and .classpath of a folder of sources that it reads by itself. */
function engineFolder(data, root) {
  const projects = path.join(data, '.metadata', '.plugins', 'org.eclipse.core.resources', '.projects');
  let names; try { names = fs.readdirSync(projects); } catch { return undefined; }
  return names.map(name => path.join(projects, name)).find(folder => {
    const [, at] = /<link>\s*<name>_<\/name>\s*<type>2<\/type>\s*<location>([^<]+)<\/location>/u.exec(read(path.join(folder, '.project')) ?? '') ?? [];
    return at && same(path.resolve(at.replace(/&amp;/gu, '&')), root) && stat(path.join(folder, '.classpath'));
  });
}

/** The modules of a project folder without a build tool, apart for those that have a project of their own in the engine. */
function modulesOf(root) {
  const read = moduleFiles(root).map(file => readModule(file, root)).filter(Boolean).filter(module => !BUILD_FILES.some(name => stat(path.join(module.dir, name))));
  return { described: read.filter(module => isDescribed(module.dir)), merged: read.filter(module => !['.project', '.classpath'].some(name => stat(path.join(module.dir, name)))) };
}

/**
 * Brings what the engine compiles in line with the module files. Answers the projects of the engine that follow them (`fed`, by their folder),
 * those whose .classpath had to be written (`changed`), what a run has to know of each (`projects`) and what is not on the disk. settingsOf(root)
 * says what the compiler settings leave out there and which annotation processors its modules have; `maven` are the folders of the modules of
 * Maven, whose class path the engine makes. `processing` has the processors of each project that has some.
 */
function syncClasspaths({ data, roots, jreOf, maven = [], settingsOf = () => undefined }) {
  const fed = [], changed = [], missing = [], projects = [], processing = [], problems = [];
  /** What the processors of these modules need, for a project of the engine that calls the folder base prefix and keeps what is generated in store. */
  const plan = (settings, names, { base, prefix, store, near, content }) => jars => {
    const found = settings?.processing(names, jars); if (!found) return undefined; problems.push(...found.problems); if (!found.jars.length) return undefined; const { profile } = found, first = profile.main || 'generated', second = profile.test && profile.test !== first ? profile.test : `${first}_tests`;
    const [main, test] = [first, second].map(name => { const at = slashes(path.normalize(name)).replace(/\/$/u, ''); return profile.toRoot ? { name: `${prefix}${slashes(path.join(path.relative(base, content), at))}`, folder: path.join(content, at) } : { name: near + at, folder: path.join(store, near, at) }; });
    return { main: main.name, test: test.name, folders: [main.folder, test.folder], jars: found.jars, options: profile.options };
  };
  const give = (root, folder, made, ownOf) => { const isNew = folder && fs.existsSync(folder) ? putProcessing(folder, made, ownOf) : false; if (made) processing.push({ root, mark: JSON.stringify([made.main, made.test, made.jars, made.options]) }); return isNew; };
  const keptIn = store => name => name.startsWith('_/') ? undefined : path.join(store, name);
  const put = (file, { text, provided, hasRuntime, missing: absent, made }, { root, name, classes, ownOf }) => {
    fed.push(root); missing.push(...absent); projects.push({ root, name, classes, provided, hasRuntime });
    const isNew = give(root, data && name && folderOf(data, name), made, ownOf);
    if (meaningOf(read(file)) === meaningOf(text)) { if (isNew) changed.push({ root, file }); return; }
    fs.writeFileSync(file, text); changed.push({ root, file });
  };
  for (const root of roots) {
    const { described, merged } = modulesOf(root), libraries = described.length || merged.length ? readLibraries(root) : [];
    const names = new Map(described.map(module => [module.name, projectNameIn(module.dir)])), settings = settingsOf(root);
    for (const module of described) {
      const file = path.join(module.dir, '.classpath'), [, container] = new RegExp(`path="(${JRE.replace(/\./gu, '\\.')}/[^"]+)"`, 'u').exec(read(file) ?? '') ?? [];
      // A JDK that nobody has listed yet: New Module has named the one it was made with.
      put(file, classpathOf([module], { base: module.dir, excludes: settings?.excludes, processing: plan(settings, [module.name], { base: module.dir, prefix: '', store: module.dir, near: GENERATED, content: module.dir }), outputs: { main: OUTPUT, tests: TEST_OUTPUT }, libraries, jreOf: name => jreOf?.(name) ?? container, projectOf: name => names.get(name) }), { root: module.dir, name: names.get(module.name), classes: path.join(module.dir, OUTPUT), ownOf: name => name.startsWith(GENERATED) ? path.join(module.dir, name) : undefined });
    }
    const folder = merged.length && data ? engineFolder(data, root) : undefined;
    // The module of the project folder itself comes first; without one the order is that of modules.xml.
    const store = folder && path.join(data, path.basename(folder)), ordered = [...merged.filter(module => same(module.dir, root)), ...merged.filter(module => !same(module.dir, root))];
    if (folder) put(path.join(folder, '.classpath'), classpathOf(ordered, { base: root, prefix: '_/', excludes: settings?.excludes, processing: plan(settings, ordered.map(module => module.name), { base: root, prefix: '_/', store, near: '', content: ordered[0].dir }), outputs: { main: 'bin', tests: 'bin-tests' }, libraries, jreOf }),
      { root, name: path.basename(folder), classes: path.join(store, 'bin'), ownOf: keptIn(store) });
    // A folder of sources without module files. The engine finds its source folders and libraries by itself.
    if (settings && !folder && !described.length && data) {
      const own = engineFolder(data, root), at = own && path.join(own, '.classpath'), text = at && read(at); if (!text) continue; const found = readClasspath(text), made = plan(settings, [path.basename(root)], { base: root, prefix: '_/', store: path.join(data, path.basename(own)), near: '', content: root })(found.jars);
      const next = changedClasspath(text, { folderOf: name => name === '_' ? root : name.startsWith('_/') ? path.join(root, name.slice(2)) : undefined, excludes: settings.excludes, generated: made ? [{ path: made.main }, { path: made.test, isTest: true, output: found.testOutput ?? 'bin-tests' }] : [] });
      const isNew = give(root, own, made, keptIn(path.join(data, path.basename(own)))), isOther = meaningOf(next) !== meaningOf(text); if (isOther) fs.writeFileSync(at, next); if (isNew || isOther) changed.push({ root, file: at });
    }
  }
  for (const root of maven) {
    const settings = settingsOf(root), folder = settings && data && storedFolder(data, root), at = folder && path.join(folder, '.classpath'), text = at && read(at); if (!text) continue;
    const next = changedClasspath(text, { folderOf: name => path.isAbsolute(name) ? name : path.join(root, name), excludes: settings.excludes }); if (meaningOf(next) !== meaningOf(text)) { fs.writeFileSync(at, next); changed.push({ root, file: at, isWatched: true }); }
  }
  return { fed, changed, projects, processing, problems: [...new Set(problems)], missing: [...new Set(missing)] };
}

module.exports = { OUTPUT, TEST_OUTPUT, classpathOf, engineFolder, isDescribed, meaningOf, modulesOf, syncClasspaths };
