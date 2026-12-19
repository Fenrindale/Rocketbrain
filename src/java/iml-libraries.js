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

/** The engine's referencedLibraries setting with those JAR files, or undefined when there are none, so the engine keeps its own. */
function referencedLibraries(found) {
  if (!found?.jars?.length) return undefined;
  const sources = Object.fromEntries(Object.entries(found.sources).filter(([jar]) => found.jars.includes(jar)));
  return { include: [DEFAULT, ...found.jars], exclude: [], sources };
}

module.exports = { addressPath, imlLibraryJars, referencedLibraries };
