'use strict';

// The libraries an IntelliJ IDEA project without a build file gives its modules, as the JAR files the Java engine puts on the classpath
// of a folder of sources (docs/desktop-03950-iml-libraries.md): the project libraries in .idea/libraries that a module file names and
// the libraries a module file holds itself. The engine finds the JAR files under lib by itself and keeps doing so.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { elements } = require('./iml-layout');

const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', '.project', '.classpath'];
const MODULES = 64, LIBRARY_FILES = 256, JARS = 2000, FOLDER_JARS = 512;
const DEFAULT = 'lib/**/*.jar';

const inside = (parent, child) => { const relative = path.relative(parent, child); return !relative.startsWith('..') && !path.isAbsolute(relative); };
const isFile = file => { try { const stat = fs.statSync(file); return stat.isFile(); } catch { return false; } };
const isFolder = folder => { try { return fs.statSync(folder).isDirectory(); } catch { return false; } };

// An address of a module or library file to a path: file:// or jar://…!/ under $MODULE_DIR$, $PROJECT_DIR$, $MAVEN_REPOSITORY$ or
// $USER_HOME$, the path variables IntelliJ IDEA writes there by itself, or a whole local path. Other path variables are not known here.
function addressPath(url, { moduleDir, projectDir, home = os.homedir() }) {
  if (typeof url !== 'string' || url.includes('\0') || url.length > 4096) return null;
  const [, scheme, rest] = /^(file|jar):\/\/(.*)$/u.exec(url) ?? [];
  if (!scheme) return null;
  const value = scheme === 'jar' ? rest.replace(/!\/?$/u, '') : rest;
  const [, mark, tail] = /^\$(MODULE_DIR|PROJECT_DIR|MAVEN_REPOSITORY|USER_HOME)\$(.*)$/u.exec(value) ?? [];
  if (!mark) return /^(?:[A-Za-z]:)?\//u.test(value) && !value.includes('$') ? path.resolve(value.replace(/[\\/]+/g, path.sep)) : null;
  const base = { MODULE_DIR: moduleDir, PROJECT_DIR: projectDir, MAVEN_REPOSITORY: path.join(home, '.m2', 'repository'), USER_HOME: home }[mark];
  return base ? path.resolve(base, `.${tail.replace(/[\\/]+/g, path.sep)}`) : null;
}

// The class roots and source roots of one <library> element, and its JAR folders.
function libraryOf(list, start, places) {
  const library = { classes: [], sources: [], folders: [] }, depth = list[start].depth;
  for (let index = start + 1; index < list.length && list[index].depth > depth; index++) {
    const item = list[index];
    if (item.name === 'root' && (item.parent === 'CLASSES' || item.parent === 'SOURCES')) {
      const at = addressPath(item.attributes.url, places);
      if (at) library[item.parent === 'CLASSES' ? 'classes' : 'sources'].push(at);
    }
    if (item.name === 'jarDirectory' && item.depth === depth + 1) {
      const at = addressPath(item.attributes.url, places);
      if (at) library.folders.push({ path: at, recursive: item.attributes.recursive === 'true' });
    }
  }
  return library;
}

// The project libraries by name, from the files in .idea/libraries.
function projectLibraries(projectDir) {
  const folder = path.join(projectDir, '.idea', 'libraries'), found = new Map();
  let names = [];
  try { names = fs.readdirSync(folder).filter(name => /\.xml$/iu.test(name)).sort().slice(0, LIBRARY_FILES); } catch { return found; }
  for (const name of names) {
    const list = elements(path.join(folder, name));
    if (!list || list[0]?.name !== 'component' || list[0].attributes.name !== 'libraryTable') continue;
    list.forEach((item, index) => {
      if (item.name === 'library' && item.depth === 1 && typeof item.attributes.name === 'string' && !found.has(item.attributes.name)) {
        found.set(item.attributes.name, libraryOf(list, index, { moduleDir: projectDir, projectDir }));
      }
    });
  }
  return found;
}

// The module files of a project: those .idea/modules.xml names, or the one module file in the project folder.
function moduleFiles(projectDir) {
  const list = elements(path.join(projectDir, '.idea', 'modules.xml'));
  const named = (list ?? []).filter(item => item.component === 'ProjectModuleManager' && item.name === 'module')
    .map(item => addressPath(`file://${item.attributes.filepath ?? ''}`, { moduleDir: projectDir, projectDir }))
    .filter(file => file && /\.iml$/iu.test(file) && inside(projectDir, file) && isFile(file));
  if (named.length) return [...new Set(named)].slice(0, MODULES);
  let own = [];
  try { own = fs.readdirSync(projectDir).filter(name => /\.iml$/iu.test(name)); } catch { /* None. */ }
  return own.length === 1 ? [path.join(projectDir, own[0])] : [];
}

/**
 * The JAR files the libraries of the modules of the projects in these workspace folders hold, with the source JAR of each JAR whose
 * library has one class JAR and one source JAR. A module with a build file is left to its build tool. Only files that exist count.
 */
function imlLibraryJars(workspaceRoots = []) {
  const jars = new Set(), sources = {};
  for (const root of workspaceRoots) {
    if (!isFolder(path.join(root, '.idea'))) continue;
    let libraries;
    for (const file of moduleFiles(root)) {
      const moduleDir = path.dirname(file);
      if (BUILD_FILES.some(name => fs.existsSync(path.join(moduleDir, name)))) continue;
      const list = elements(file);
      if (!list || list[0]?.name !== 'module') continue;
      list.forEach((item, index) => {
        if (item.name !== 'orderEntry' || item.component !== 'NewModuleRootManager' || item.parent !== 'component') return;
        let library;
        if (item.attributes.type === 'library' && item.attributes.level === 'project') {
          libraries ??= projectLibraries(root);
          library = libraries.get(item.attributes.name);
        } else if (item.attributes.type === 'module-library') {
          const own = list.findIndex((entry, at) => at > index && entry.name === 'library' && entry.depth === item.depth + 1);
          if (own > index && list.slice(index + 1, own).every(entry => entry.depth > item.depth)) library = libraryOf(list, own, { moduleDir, projectDir: root });
        }
        if (!library) return;
        const classes = library.classes.filter(jar => /\.jar$/iu.test(jar) && isFile(jar));
        for (const folder of library.folders) {
          if (!isFolder(folder.path)) continue;
          const walk = (at, deep) => {
            let entries = [];
            try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { return; }
            for (const entry of entries) {
              if (classes.length >= FOLDER_JARS) return;
              if (entry.isFile() && /\.jar$/iu.test(entry.name)) classes.push(path.join(at, entry.name));
              else if (deep && entry.isDirectory()) walk(path.join(at, entry.name), deep);
            }
          };
          walk(folder.path, folder.recursive);
        }
        const sourceJars = library.sources.filter(jar => /\.jar$/iu.test(jar) && isFile(jar));
        if (classes.length === 1 && sourceJars.length === 1) sources[classes[0]] = sourceJars[0];
        for (const jar of classes) if (jars.size < JARS) jars.add(jar);
      });
    }
  }
  return { jars: [...jars], sources };
}

// The folder of the IntelliJ IDEA project a file is in: the nearest folder with .idea from the file up to its workspace folder.
function projectDirOf(file, workspaceRoots) {
  const root = workspaceRoots.filter(folder => inside(folder, file)).sort((a, b) => b.length - a.length)[0];
  for (let current = path.dirname(file); root && inside(root, current);) {
    if (isFolder(path.join(current, '.idea'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

/** Whether a folder holds a JAR file itself, as the folders IntelliJ IDEA 2026.3 offers Add as Library… for. */
function holdsJars(directory) {
  try { return fs.readdirSync(directory, { withFileTypes: true }).some(entry => entry.isFile() && /\.jar$/iu.test(entry.name)); } catch { return false; }
}

/**
 * What Add as Library… of a JAR file or of a folder of JAR files works with (docs/desktop-03960-add-as-library.md): the project, its
 * modules with their module files, the module the file is in, the library names already taken at each level and the name to suggest:
 * the name of the file without .jar or of the folder, with " (2)" and on when taken, as IntelliJ IDEA 2026.3 suggested. Null outside an
 * IntelliJ IDEA project with module files, or for a module with a build file.
 */
function libraryPlace(target, workspaceRoots = []) {
  const projectDir = projectDirOf(target, workspaceRoots);
  if (!projectDir) return null;
  const modules = moduleFiles(projectDir).map(file => {
    const list = elements(file), dir = path.dirname(file);
    if (!list || list[0]?.name !== 'module' || BUILD_FILES.some(name => fs.existsSync(path.join(dir, name)))) return null;
    const contents = list.filter(item => item.component === 'NewModuleRootManager' && item.name === 'content' && item.parent === 'component')
      .map(item => addressPath(item.attributes.url, { moduleDir: dir, projectDir })).filter(Boolean);
    const names = list.filter(item => item.name === 'library' && item.parent === 'orderEntry' && typeof item.attributes.name === 'string').map(item => item.attributes.name);
    return { name: path.basename(file).replace(/\.iml$/iu, ''), file, dir, contents, names };
  }).filter(Boolean);
  if (!modules.length) return null;
  const holder = modules.map(module => ({ module, depth: Math.max(-1, ...module.contents.filter(content => inside(content, target)).map(content => content.length)) }))
    .sort((a, b) => b.depth - a.depth)[0];
  const project = [...projectLibraries(projectDir).keys()];
  const folder = isFolder(target), base = folder ? path.basename(target) : path.basename(target).replace(/\.jar$/iu, '');
  let name = base;
  for (let count = 2; project.includes(name); count++) name = `${base} (${count})`;
  return { projectDir, target, folder, name, module: holder.depth >= 0 ? holder.module.name : modules[0].name,
    modules: modules.map(({ name: moduleName, file, dir, names }) => ({ name: moduleName, file, dir, names })), taken: { project } };
}

const xml = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The address of a file in a module or library file, under the first of these folders it is in, or the whole path.
function address(file, bases, jar) {
  const [mark, base] = bases.find(([, folder]) => folder && inside(folder, file)) ?? [];
  const relative = base ? path.relative(base, file).split(path.sep).join('/') : '';
  const where = base ? `$${mark}$${relative ? `/${relative}` : ''}` : file.split(path.sep).join('/');
  return jar ? `jar://${where}!/` : `file://${where}`;
}
// The lines of a library: its JAR file, or its folder kept as a folder of JAR files.
function libraryLines(place, bases, name, indent, eol) {
  const url = xml(address(place.target, bases, !place.folder)), named = name === undefined ? '' : ` name="${xml(name)}"`;
  return [`<library${named}>`, '  <CLASSES>', `    <root url="${url}" />`, '  </CLASSES>', '  <JAVADOC />', '  <SOURCES />',
    ...place.folder ? [`  <jarDirectory url="${url}" recursive="false" />`] : [], '</library>'].map(line => indent + line).join(eol);
}
// Puts lines after the last orderEntry of the module file, or at the end of its NewModuleRootManager.
function addOrderEntry(file, lines) {
  const text = fs.readFileSync(file, 'utf8'), eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = text.search(/<component\s+name="NewModuleRootManager"/u), end = start < 0 ? -1 : text.indexOf('</component>', start);
  if (end < 0) throw Error(`${path.basename(file)} has no module roots to add the library to.`);
  let last = -1;
  for (const found of text.slice(start, end).matchAll(/<orderEntry\b[^>]*\/>|<\/orderEntry>/gu)) last = start + found.index + found[0].length;
  const lineOf = at => text.lastIndexOf('\n', at - 1) + 1, indentAt = at => /^[ \t]*/u.exec(text.slice(lineOf(at)))[0];
  const next = last >= 0 ? `${text.slice(0, last)}${eol}${lines(indentAt(last - 1), eol)}${text.slice(last)}`
    : `${text.slice(0, lineOf(end))}${lines(`${indentAt(start)}  `, eol)}${eol}${text.slice(lineOf(end))}`;
  fs.writeFileSync(file, next);
}

/**
 * Create Library of Add as Library…: a project library in .idea/libraries that the chosen module names, or a library of the chosen
 * module kept in its module file, written as IntelliJ IDEA keeps them. Answers the library file or the module file written.
 */
function addLibrary(place, { name, level, module }) {
  const chosen = place?.modules.find(item => item.name === module);
  if (typeof name !== 'string' || !name.trim() || name.length > 200) throw Error('Enter a library name.');
  if (!chosen) throw Error('Choose a module of the project.');
  name = name.trim();
  if (level === 'project') {
    if (place.taken.project.includes(name)) throw Error(`A library named ${name} is already in the project.`);
    const folder = path.join(place.projectDir, '.idea', 'libraries'), stem = name.replace(/[^A-Za-z0-9_]/gu, '_');
    let file = path.join(folder, `${stem}.xml`);
    for (let count = 2; fs.existsSync(file); count++) file = path.join(folder, `${stem}_${count}.xml`);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(file, ['<component name="libraryTable">', libraryLines(place, [['PROJECT_DIR', place.projectDir]], name, '  ', '\n'), '</component>', ''].join('\n'));
    addOrderEntry(chosen.file, indent => `${indent}<orderEntry type="library" name="${xml(name)}" level="project" />`);
    return file;
  }
  if (level === 'module') {
    if (chosen.names.includes(name)) throw Error(`A library named ${name} is already in ${chosen.name}.`);
    addOrderEntry(chosen.file, (indent, eol) => [`${indent}<orderEntry type="module-library">`,
      libraryLines(place, [['MODULE_DIR', chosen.dir], ['PROJECT_DIR', place.projectDir]], name, `${indent}  `, eol), `${indent}</orderEntry>`].join(eol));
    return chosen.file;
  }
  throw Error('Rocketbrain keeps no global libraries. Choose Project Library or Module Library.');
}

/** The engine's referencedLibraries setting with those JAR files, or undefined when there are none, so the engine keeps its own. */
function referencedLibraries(found) {
  if (!found?.jars?.length) return undefined;
  const sources = Object.fromEntries(Object.entries(found.sources).filter(([jar]) => found.jars.includes(jar)));
  return { include: [DEFAULT, ...found.jars], exclude: [], sources };
}

module.exports = { addressPath, imlLibraryJars, referencedLibraries, holdsJars, libraryPlace, addLibrary };
