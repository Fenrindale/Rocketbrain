'use strict';

// What the IntelliJ IDEA module file (.iml) of a module says about its folders when the Java engine reads that module as a plain
// folder of sources: its source, test and resource roots and the folders it excludes, the compiler output among them
// (docs/desktop-03910-iml-layout.md). Sources Root and Unmark as Sources Root write one sourceFolder line, as IntelliJ IDEA does.
const fs = require('node:fs');
const path = require('node:path');
const { SaxesParser } = require('saxes');

const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', '.project', '.classpath'];
const SIZE = 256 * 1024, NODES = 4096, DEPTH = 32;

const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return !relative.startsWith('..') && !path.isAbsolute(relative);
};

// Rocketbrain describes a module to the Java engine with a .project and a .classpath beside the module file (iml-engine-files.js,
// iml-jdt-bridge.js); its name for the folder of the classes tells them from the files of an Eclipse project.
const OUTPUT = '.rocketbrain-jdt-out', DESCRIBED = /<classpathentry\s+kind="output"\s+path="\.rocketbrain-jdt-out"\s*\/>/u;
const isDescription = classpath => DESCRIBED.test(classpath);
/** Whether the .project and .classpath of a folder are such a description of the module file in it. */
function isDescribed(folder) {
  let names;
  try { names = fs.readdirSync(folder); } catch { return false; }
  if (!names.includes('.project') || !names.includes('.classpath') || !names.some(name => /\.iml$/iu.test(name)) || BUILD_FILES.slice(0, 5).some(name => names.includes(name))) return false;
  try { return isDescription(fs.readFileSync(path.join(folder, '.classpath'), 'utf8')); } catch { return false; }
}

// The elements of a small XML file with the component each one is in, or null when the file is not one to read.
function elements(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > SIZE) return null;
  } catch { return null; }
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('�') || /<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) return null;
  const list = [], stack = [], parser = new SaxesParser();
  let component = null;
  parser.on('opentag', tag => {
    if (list.length >= NODES || stack.length >= DEPTH) throw Error('The file is too large to read.');
    if (stack.length === 1 && tag.name === 'component') component = tag.attributes.name ?? null;
    list.push({ name: tag.name, attributes: tag.attributes, depth: stack.length, parent: stack.at(-1), component });
    stack.push(tag.name);
  });
  parser.on('closetag', () => { stack.pop(); if (stack.length === 1) component = null; });
  try { parser.write(text).close(); } catch { return null; }
  return list;
}

// A file:// address of the module file to a path. Only addresses under $MODULE_DIR$ or $PROJECT_DIR$ count.
function urlPath(url, moduleDir, projectDir) {
  if (typeof url !== 'string' || !url.startsWith('file://') || url.includes('\0')) return null;
  const value = url.slice('file://'.length), [, mark, rest] = /^\$(MODULE_DIR|PROJECT_DIR)\$(.*)$/u.exec(value) ?? [];
  const base = mark === 'MODULE_DIR' ? moduleDir : mark === 'PROJECT_DIR' ? projectDir : null;
  return base ? path.resolve(base, `.${rest.replace(/[\\/]+/g, path.sep)}`) : null;
}

// The folder of the project the module belongs to: the nearest folder with .idea from the module folder up to the workspace folder.
function projectDirOf(moduleDir, workspaceRoots) {
  for (let current = moduleDir; workspaceRoots.some(root => inside(root, current));) {
    try { if (fs.lstatSync(path.join(current, '.idea')).isDirectory()) return current; } catch { /* Not this folder. */ }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

// The compiler output of the project, from .idea/misc.xml.
function projectOutput(projectDir) {
  if (!projectDir) return null;
  const list = elements(path.join(projectDir, '.idea', 'misc.xml'));
  const output = list?.find(item => item.component === 'ProjectRootManager' && item.depth === 2 && item.name === 'output');
  return output ? urlPath(output.attributes.url, projectDir, projectDir) : null;
}

const KINDS = { 'java-source': 'source', 'java-resource': 'resource', 'java-test-resource': 'testResource' };

/**
 * The layout of the one module file in a module folder without a build file: `roots` are its source folders with their kind (source,
 * test, resource or testResource), `excluded` the folders it excludes by name and `outputs` the compiler output it keeps out.
 * IntelliJ IDEA 2026.3 listed only the first under Excluded Folders of Project Structure (docs/desktop-03930-structure-module-file.md).
 * Null when there is no such file to read.
 */
function imlLayout(moduleDir, workspaceRoots = []) {
  let names;
  try { names = fs.readdirSync(moduleDir).filter(name => /\.iml$/iu.test(name)); } catch { return null; }
  const isOwn = isDescribed(moduleDir);
  if (names.length !== 1 || !isOwn && BUILD_FILES.some(name => fs.existsSync(path.join(moduleDir, name)))) return null;
  const file = path.join(moduleDir, names[0]), list = elements(file);
  if (!list || list[0]?.name !== 'module') return null;
  const projectDir = projectDirOf(moduleDir, workspaceRoots);
  const own = list.filter(item => item.component === 'NewModuleRootManager'), manager = own.find(item => item.depth === 1);
  if (!manager) return null;
  const at = item => urlPath(item.attributes.url, moduleDir, projectDir);
  const contents = own.filter(item => item.name === 'content' && item.parent === 'component').map(at).filter(Boolean);
  const within = folder => folder && contents.some(content => inside(content, folder));
  const roots = own.filter(item => item.name === 'sourceFolder' && item.parent === 'content' && KINDS[item.attributes.type ?? 'java-source'])
    .map(item => {
      const kind = KINDS[item.attributes.type ?? 'java-source'];
      return { path: at(item), kind: kind === 'source' && item.attributes.isTestSource === 'true' ? 'test' : kind, ...(item.attributes.generated === 'true' && { generated: true }) };
    }).filter(root => within(root.path));
  const excluded = own.filter(item => item.name === 'excludeFolder' && item.parent === 'content').map(at).filter(within), outputs = [];
  if (own.some(item => item.name === 'exclude-output' && item.parent === 'component')) {
    outputs.push(...(manager.attributes['inherit-compiler-output'] === 'true' ? [projectOutput(projectDir)]
      : own.filter(item => ['output', 'output-test'].includes(item.name) && item.parent === 'component').map(at)).filter(within));
  }
  const unique = folders => folders.filter((folder, index) => folders.findIndex(other => same(other, folder)) === index);
  return { file, ...(isOwn && { described: true }), roots: roots.filter((root, index) => roots.findIndex(other => same(other.path, root.path)) === index), excluded: unique(excluded),
    outputs: unique(outputs).filter(folder => !excluded.some(other => same(other, folder))) };
}

// The module file's marks on a module the Java engine reads as a plain folder: a source root the engine can't place becomes a test
// root when the module file says so; the roots the engine doesn't have stay in moduleRoots, and the module keeps the module file's
// excluded folders in moduleExcluded and the output it keeps out in moduleOutputs.
function applyImlLayout(project, workspaceRoots = []) {
  if (project?.tool !== 'java' && project?.tool !== 'eclipse' || !project.root) return project;
  const layout = imlLayout(project.root, workspaceRoots);
  // An Eclipse project keeps its own files, also with a module file beside them.
  if (!layout || project.tool === 'eclipse' && !layout.described) return project;
  if (layout.described) project.described = true;
  const engine = (project.sourceRoots || []).filter(root => !root.unavailable && root.path);
  for (const root of engine) {
    if (root.scope === 'unspecified' && layout.roots.some(item => item.kind === 'test' && same(item.path, root.path))) Object.assign(root, { scope: 'test', moduleTest: true });
  }
  project.moduleFile = layout.file;
  project.moduleRoots = layout.roots.filter(item => inside(project.root, item.path) && !engine.some(root => same(root.path, item.path)));
  const own = folder => !same(folder, project.root) && inside(project.root, folder);
  project.moduleExcluded = layout.excluded.filter(own);
  project.moduleOutputs = layout.outputs.filter(own);
  return project;
}

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attribute = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The attributes of a sourceFolder line for each kind of root, as IntelliJ IDEA 2026.3 wrote them (docs/desktop-03970-mark-directory-kinds.md).
const ROOT_ATTRIBUTES = { source: 'isTestSource="false"', test: 'isTestSource="true"', resource: 'type="java-resource"',
  testResource: 'type="java-test-resource"', generated: 'isTestSource="false" generated="true"' };

/**
 * One Mark Directory As row of a folder, written in the module file as IntelliJ IDEA 2026.3 did:
 * - a kind of root (source, test, resource, testResource, generated) changes the folder's sourceFolder line in place, or adds one after
 *   the last sourceFolder of the content that holds the folder, before its excluded folders;
 * - 'excluded' takes the sourceFolder line out and adds an excludeFolder line after the last one of that content;
 * - null (Unmark as … Root) takes the sourceFolder line out, and 'notExcluded' the excludeFolder line.
 * Answers whether the file changed. A file that can't be read as a module file stays as it is.
 */
function setFolderInModuleFile(file, directory, kind, workspaceRoots = []) {
  const moduleDir = path.dirname(file);
  if (kind !== null && kind !== 'excluded' && kind !== 'notExcluded' && !ROOT_ATTRIBUTES[kind]) throw Error('Choose how to mark the directory.');
  if (!elements(file) || !inside(moduleDir, directory)) return false;
  let text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n', original = text;
  const relative = path.relative(moduleDir, directory).split(path.sep).join('/');
  const url = attribute(`file://$MODULE_DIR$${relative ? `/${relative}` : ''}`);
  const lineOf = tag => new RegExp(`^([ \\t]*)<${tag} url="${escape(url)}"[^>]*/>([ \\t]*(?:\\r?\\n|$))`, 'mu');
  const source = lineOf('sourceFolder'), exclude = lineOf('excludeFolder');
  const drop = pattern => { text = text.replace(pattern, ''); };
  if (kind === null || kind === 'notExcluded') {
    drop(kind === null ? source : exclude);
    return write(file, original, text);
  }
  const tag = kind === 'excluded' ? 'excludeFolder' : 'sourceFolder', attrs = kind === 'excluded' ? '' : ` ${ROOT_ATTRIBUTES[kind]}`;
  if (kind !== 'excluded' && source.test(text)) {
    text = text.replace(source, (_, indent, end) => `${indent}<sourceFolder url="${url}"${attrs} />${end}`);
    return write(file, original, text);
  }
  if (kind === 'excluded' && exclude.test(text)) return false;
  drop(kind === 'excluded' ? source : exclude);
  const projectDir = projectDirOf(moduleDir, workspaceRoots);
  const contents = [...text.matchAll(/^([ \t]*)<content url="([^"]*)"\s*(\/?)>/gmu)].map(match => ({ match, at: urlPath(match[2]
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"'), moduleDir, projectDir) })).filter(item => item.at && inside(item.at, directory))
    .sort((a, b) => b.at.length - a.at.length);
  if (!contents.length) return false;
  const { match } = contents[0], indent = match[1], start = match.index, opened = start + match[0].length, line = `<${tag} url="${url}"${attrs} />`;
  if (match[3]) {
    text = `${text.slice(0, start)}${indent}<content url="${match[2]}">${eol}${indent}  ${line}${eol}${indent}</content>${text.slice(opened)}`;
    return write(file, original, text);
  }
  const close = text.indexOf('</content>', opened);
  if (close < 0) return false;
  const inner = text.slice(opened, close), lines = name => [...inner.matchAll(new RegExp(`^([ \\t]*)<${name}\\b[^>]*/>[ \\t]*\\r?\\n`, 'gmu'))];
  const last = (kind === 'excluded' ? lines('excludeFolder').at(-1) : undefined) ?? lines('sourceFolder').at(-1), child = last?.[1] ?? `${indent}  `;
  const at = last ? opened + last.index + last[0].length : opened + (/^[ \t]*\r?\n/u.exec(inner)?.[0].length ?? 0);
  const before = !last && at === opened ? eol : '';
  text = `${text.slice(0, at)}${before}${child}${line}${eol}${text.slice(at)}`;
  return write(file, original, text);
}
function write(file, original, text) {
  if (text === original) return false;
  fs.writeFileSync(file, text);
  return true;
}
// Sources Root (add) and Unmark as Sources Root, as 0.391.0 wrote them.
const markInModuleFile = (file, directory, add, workspaceRoots = []) => setFolderInModuleFile(file, directory, add ? 'source' : null, workspaceRoots);

module.exports = { OUTPUT, isDescribed, isDescription, imlLayout, applyImlLayout, markInModuleFile, setFolderInModuleFile, elements, projectDirOf };
