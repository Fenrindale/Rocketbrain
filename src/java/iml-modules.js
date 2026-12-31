'use strict';

// The module files (.iml) and project libraries (.idea/libraries) of an IntelliJ IDEA project, read and written for the pages Modules and
// Libraries of Project Structure (docs/desktop-05730-module-dependencies.md). What was not changed keeps its text: only the lines of a
// changed content root, dependency or library are written anew, with the attributes in the order IntelliJ IDEA 2026.3 gives them.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { elements, imlLayout } = require('./iml-layout');
const { addressPath, moduleFiles } = require('./iml-libraries');

const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const inside = (parent, child) => { const relative = path.relative(parent, child); return !relative.startsWith('..') && !path.isAbsolute(relative); };
const slashes = file => file.split(path.sep).join('/');
const xml = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ENTITIES = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };
const plain = value => value.replace(/&(?:(quot|amp|lt|gt|apos)|#(\d+)|#x([\da-f]+));/giu, (_, name, ten, hex) => name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(ten ? Number(ten) : parseInt(hex, 16)));

const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/gu;
/** The elements of a text that is known to be well-formed, each with the place it has in the text. */
function parse(text) {
  const root = { name: '', attrs: [], children: [] }, stack = [root];
  for (const found of text.matchAll(TAG)) {
    const [all, closes, name, attributes, empty] = found;
    if (!name) continue;
    if (closes) { const node = stack.pop(); if (node.name !== name) return null; node.end = found.index + all.length; node.closeStart = found.index; continue; }
    const node = { name, attrs: [...attributes.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)].map(([, key, double, single]) => [key, plain(double ?? single)]), children: [], start: found.index, opened: found.index + all.length };
    stack.at(-1).children.push(node);
    if (empty) node.end = node.opened; else stack.push(node);
  }
  return stack.length === 1 && root.children.length === 1 ? root.children[0] : null;
}
const attr = (node, name) => node.attrs.find(([key]) => key === name)?.[1];
const make = (name, attrs = [], children = []) => ({ name, attrs: attrs.filter(([, value]) => value !== undefined), children });
function print(node, indent, eol) {
  const open = `${indent}<${node.name}${node.attrs.map(([key, value]) => ` ${key}="${xml(value)}"`).join('')}`;
  return node.children.length ? [`${open}>`, ...node.children.map(child => print(child, `${indent}  `, eol)), `${indent}</${node.name}>`].join(eol) : `${open} />`;
}
/** The text and the elements of a module or library file, null for a file that is none (elements checks its size and form). */
function load(file) {
  if (!elements(file)) return null;
  const text = fs.readFileSync(file, 'utf8'), root = parse(text);
  return root && { text, root };
}

// The address of a file: under $MODULE_DIR$ also for what lies beside the module in its project, as IntelliJ IDEA 2026.3 wrote it.
function addressOf(file, { moduleDir, projectDir, home = os.homedir() }) {
  const under = (mark, base) => { const relative = slashes(path.relative(base, file)); return `$${mark}$${relative ? `/${relative}` : ''}`; };
  const maven = path.join(home, '.m2', 'repository');
  const where = moduleDir && (inside(moduleDir, file) || projectDir && inside(projectDir, file)) ? under('MODULE_DIR', moduleDir)
    : projectDir && inside(projectDir, file) ? under('PROJECT_DIR', projectDir)
      : inside(maven, file) ? under('MAVEN_REPOSITORY', maven) : inside(home, file) ? under('USER_HOME', home) : slashes(file);
  return /\.(?:jar|zip|war|jmod)$/iu.test(file) && !isFolder(file) ? `jar://${where}!/` : `file://${where}`;
}
const isFolder = folder => { try { return fs.statSync(folder).isDirectory(); } catch { return false; } };

const TYPES = { 'java-source': 'source', 'java-resource': 'resource', 'java-test-resource': 'testResource' };
const LIBRARY_KINDS = { ANNOTATIONS: 'annotations', CLASSES: 'classes', JAVADOC: 'javadoc', NATIVE: 'native', SOURCES: 'sources' };
const SCOPES = ['Compile', 'Test', 'Runtime', 'Provided'];

const rootKind = node => { const kind = TYPES[attr(node, 'type') ?? 'java-source']; return kind === 'source' && attr(node, 'isTestSource') === 'true' ? 'test' : kind; };
function readContent(node, places) {
  const at = child => addressPath(attr(child, 'url'), places), named = name => node.children.filter(child => child.name === name);
  return { path: at(node), roots: named('sourceFolder').filter(child => rootKind(child) && at(child)).map(child => ({ path: at(child), kind: rootKind(child), generated: attr(child, 'generated') === 'true',
    ...(attr(child, 'packagePrefix') && { prefix: attr(child, 'packagePrefix') }), ...(attr(child, 'relativeOutputPath') && { output: attr(child, 'relativeOutputPath') }) })),
  excluded: named('excludeFolder').map(at).filter(Boolean), patterns: named('excludePattern').map(child => attr(child, 'pattern')).filter(Boolean) };
}
/** One <library>: its roots by kind, and the folders whose JAR files are all taken. A root that is no local file, as an address of the web, has no path. */
function readLibrary(node, places) {
  const roots = node.children.flatMap(group => LIBRARY_KINDS[group.name] ? group.children.filter(child => child.name === 'root' && attr(child, 'url'))
    .map(child => ({ kind: LIBRARY_KINDS[group.name], url: attr(child, 'url'), path: addressPath(attr(child, 'url'), places) })) : []);
  const folders = node.children.filter(child => child.name === 'jarDirectory' && attr(child, 'url'));
  // The folder stands among the class roots as well; the window shows it once, as a folder of JAR files.
  const jars = folders.map(child => ({ kind: attr(child, 'type') === 'SOURCES' ? 'sourceJars' : 'jars', url: attr(child, 'url'), path: addressPath(attr(child, 'url'), places), ...(attr(child, 'recursive') === 'true' && { recursive: true }) }));
  return { name: attr(node, 'name'), roots: [...roots.filter(root => !jars.some(item => item.url === root.url && root.kind === (item.kind === 'jars' ? 'classes' : 'sources'))), ...jars] };
}
const scopeOf = node => SCOPES.find(scope => scope.toUpperCase() === attr(node, 'scope')) ?? 'Compile';
function readEntry(node, ref, places) {
  const type = attr(node, 'type'), given = { ref, scope: scopeOf(node), exported: attr(node, 'exported') !== undefined };
  if (type === 'inheritedJdk') return { ref, type: 'sdk' };
  if (type === 'jdk') return { ref, type: 'sdk', name: attr(node, 'jdkName') };
  if (type === 'sourceFolder') return { ref, type: 'source' };
  if (type === 'module' && attr(node, 'module-name')) return { ...given, type: 'module', name: attr(node, 'module-name') };
  if (type === 'library' && attr(node, 'name')) return { ...given, type: 'library', name: attr(node, 'name'), level: attr(node, 'level') ?? 'project' };
  const library = type === 'module-library' && node.children.find(child => child.name === 'library');
  if (library) { const { name, roots } = readLibrary(library, places); return { ...given, type: 'jars', ...(name !== undefined && { name }), roots }; }
  // Another kind of line stays in the file and is not shown.
  return { ref, type: 'other' };
}
const managerOf = root => root?.name === 'module' ? root.children.find(child => child.name === 'component' && attr(child, 'name') === 'NewModuleRootManager') : undefined;

/** The content roots and dependencies of a module file, null for a file that has none to read. */
function readModule(file, projectDir = path.dirname(file)) {
  const loaded = load(file), manager = managerOf(loaded?.root);
  if (!manager) return null;
  const dir = path.dirname(file), places = { moduleDir: dir, projectDir };
  return { file, dir, projectDir, name: path.basename(file).replace(/\.iml$/iu, ''), text: loaded.text, inheritsOutput: attr(manager, 'inherit-compiler-output') === 'true',
    contents: manager.children.filter(child => child.name === 'content').map(child => readContent(child, places)).filter(content => content.path),
    entries: manager.children.filter(child => child.name === 'orderEntry').map((child, ref) => readEntry(child, ref, places)) };
}

/** The project libraries, each with the file that holds it. */
function readLibraries(projectDir) {
  const folder = path.join(projectDir, '.idea', 'libraries'), found = [];
  let names; try { names = fs.readdirSync(folder).filter(name => /\.xml$/iu.test(name)).sort().slice(0, 256); } catch { return []; }
  for (const name of names) {
    const file = path.join(folder, name), root = load(file)?.root;
    if (root?.name !== 'component' || attr(root, 'name') !== 'libraryTable') continue;
    for (const node of root.children) {
      const library = node.name === 'library' && readLibrary(node, { moduleDir: projectDir, projectDir });
      if (library?.name && !found.some(item => item.name === library.name)) found.push({ id: `${name}|${library.name}`, file, ...library });
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

// The attributes of a root for its kind, in the order of IntelliJ IDEA; a prefix or output path stays with the kinds that have it.
function rootNode(root, url) {
  const java = root.kind === 'source' || root.kind === 'test';
  return make('sourceFolder', [['url', url], ...(java ? [['isTestSource', String(root.kind === 'test')], ['packagePrefix', root.prefix || undefined]]
    : [['type', root.kind === 'resource' ? 'java-resource' : 'java-test-resource'], ['relativeOutputPath', root.output || undefined]]), ['generated', root.generated ? 'true' : undefined]]);
}
function contentNode(old, before, wanted, places) {
  const node = make('content', old ? old.attrs : [['url', addressOf(wanted.path, places)]]), at = child => addressPath(attr(child, 'url'), places);
  const kept = old?.children ?? [], used = new Set(), rows = [];
  for (const child of kept.filter(child => child.name === 'sourceFolder')) {
    const known = rootKind(child) && at(child), root = known && wanted.roots.find(item => same(item.path, known)), was = known && before.roots.find(item => same(item.path, known));
    if (known && !root) continue;
    if (root) used.add(root);
    rows.push(!root || root.kind === was.kind && Boolean(root.generated) === was.generated ? child : rootNode({ prefix: was.prefix, output: was.output, ...root }, attr(child, 'url')));
  }
  rows.push(...wanted.roots.filter(root => !used.has(root)).map(root => rootNode(root, addressOf(root.path, places))));
  const excluded = [...kept.filter(child => child.name === 'excludeFolder' && (!at(child) || wanted.excluded.some(folder => same(folder, at(child))))),
    ...wanted.excluded.filter(folder => !before?.excluded.some(item => same(item, folder))).map(folder => make('excludeFolder', [['url', addressOf(folder, places).replace(/^jar:(.*)!\/$/u, 'file:$1')]]))];
  // IntelliJ IDEA 2026.3 kept the excluded folders in the order of their addresses.
  if (excluded.length !== (before?.excluded.length ?? 0) || excluded.some(child => !kept.includes(child))) excluded.sort((a, b) => attr(a, 'url') < attr(b, 'url') ? -1 : 1);
  node.children = [...rows, ...excluded, ...wanted.patterns.map(pattern => make('excludePattern', [['pattern', pattern]])),
    ...kept.filter(child => !['sourceFolder', 'excludeFolder', 'excludePattern'].includes(child.name))];
  return node;
}
/** The lines of a library with these roots; what else its element holds stays. */
function libraryNode(old, { name, roots }, places) {
  const url = root => root.url ?? addressOf(root.path, places), groups = ['ANNOTATIONS', 'CLASSES', 'JAVADOC', 'NATIVE', 'SOURCES'].flatMap(group => {
    const kind = LIBRARY_KINDS[group], own = roots.filter(root => root.kind === kind || kind === 'classes' && root.kind === 'jars' || kind === 'sources' && root.kind === 'sourceJars');
    return own.length || ['CLASSES', 'JAVADOC', 'SOURCES'].includes(group) ? [make(group, [], own.map(root => make('root', [['url', url(root)]])))] : [];
  });
  const folders = roots.filter(root => root.kind === 'jars' || root.kind === 'sourceJars').map(root => make('jarDirectory', [['url', url(root)], ['recursive', String(Boolean(root.recursive))], ['type', root.kind === 'sourceJars' ? 'SOURCES' : undefined]]));
  const others = (old?.children ?? []).filter(child => !LIBRARY_KINDS[child.name] && child.name !== 'jarDirectory');
  return make('library', [['name', name || undefined], ...(old?.attrs ?? []).filter(([key]) => key !== 'name')], [...others.filter(child => child.name !== 'excluded'), ...groups, ...others.filter(child => child.name === 'excluded'), ...folders]);
}
function entryNode(old, wanted, places) {
  const mark = [['exported', wanted.exported ? '' : undefined], ['scope', wanted.scope && wanted.scope !== 'Compile' ? wanted.scope.toUpperCase() : undefined]], known = ['type', 'module-name', 'name', 'level', 'exported', 'scope', 'jdkName', 'jdkType'];
  const others = (old?.attrs ?? []).filter(([key]) => !known.includes(key));
  if (wanted.type === 'sdk') return wanted.name ? make('orderEntry', [['type', 'jdk'], ['jdkName', wanted.name], ['jdkType', 'JavaSDK']]) : make('orderEntry', [['type', 'inheritedJdk']]);
  if (wanted.type === 'module') return make('orderEntry', [['type', 'module'], ['module-name', wanted.name], ...mark, ...others]);
  if (wanted.type === 'library') return make('orderEntry', [['type', 'library'], ...mark, ['name', wanted.name], ['level', wanted.level ?? 'project'], ...others]);
  if (wanted.type === 'jars') return make('orderEntry', [['type', 'module-library'], ...mark, ...others], [libraryNode(old?.children.find(child => child.name === 'library'), wanted, places)]);
  return old;
}
/** A folder of sources that the engine reads as one project can hold several modules: what each of their files says about its folders. */
function applyModuleParts(project, workspaceRoots = []) {
  if (project?.tool !== 'java' || !project.root) return project;
  const parts = moduleFiles(project.root).filter(file => !project.moduleFile || !same(file, project.moduleFile)).map(file => ({ dir: path.dirname(file), ...imlLayout(path.dirname(file), workspaceRoots) }))
    .filter(part => part.file && !part.described && !same(part.dir, project.root));
  if (parts.length) project.moduleParts = parts;
  return project;
}

const rootsKey = roots => JSON.stringify((roots ?? []).map(root => [root.kind, root.url ?? root.path, Boolean(root.recursive)]));
const isSameEntry = (a, b) => a.type === b.type && (a.name ?? '') === (b.name ?? '') && (a.level ?? 'project') === (b.level ?? 'project') && (a.scope ?? 'Compile') === (b.scope ?? 'Compile') && Boolean(a.exported) === Boolean(b.exported) && rootsKey(a.roots) === rootsKey(b.roots);
const isSameContent = (a, b) => JSON.stringify([a.roots.map(root => [root.path, root.kind, Boolean(root.generated)]), a.excluded, a.patterns]) === JSON.stringify([b.roots.map(root => [root.path, root.kind, Boolean(root.generated)]), b.excluded, b.patterns]);

/** The text of a module file with other content roots or dependencies. `entries` names a line that stays by its ref. */
function changedModule(module, { contents, entries }) {
  const { text } = module, root = parse(text), manager = managerOf(root), places = { moduleDir: module.dir, projectDir: module.projectDir }, eol = text.includes('\r\n') ? '\r\n' : '\n';
  const rowOf = at => text.slice(text.lastIndexOf('\n', at - 1) + 1, at), indent = /^[ \t]*/u.exec(rowOf(manager.start))[0], child = `${indent}  `;
  const raw = node => ({ text: `${child}${text.slice(node.start, node.end)}` }), fresh = node => ({ text: print(node, child, eol) });
  const contentNodes = manager.children.filter(node => node.name === 'content'), entryNodes = manager.children.filter(node => node.name === 'orderEntry');
  const before = module.contents, olds = contentNodes.map(node => ({ node, content: readContent(node, places) }));
  const contentRows = !contents ? contentNodes.map(raw) : [...olds.filter(old => !old.content.path).map(old => raw(old.node)), ...contents.map(wanted => {
    const old = olds.find(item => item.content.path && same(item.content.path, wanted.path)), was = old && before.find(item => same(item.path, wanted.path));
    return old && was && isSameContent(was, wanted) ? raw(old.node) : fresh(contentNode(old?.node, was, wanted, places));
  })];
  let entryRows = entryNodes.map(raw);
  if (entries) {
    const rows = entries.map(wanted => { const old = module.entries.find(item => item.ref === wanted.ref); return { ref: wanted.ref, row: old && isSameEntry(old, wanted) ? raw(entryNodes[wanted.ref]) : fresh(entryNode(entryNodes[wanted.ref], wanted, places)) }; });
    // The lines that are not shown follow the line they followed before.
    for (const other of module.entries.filter(item => item.type === 'other')) { const at = rows.findIndex(item => item.ref === other.ref - 1); rows.splice(at < 0 ? rows.length : at + 1, 0, { ref: other.ref, row: raw(entryNodes[other.ref]) }); }
    entryRows = rows.map(item => item.row);
  }
  const first = manager.children.findIndex(node => node.name === 'content' || node.name === 'orderEntry'), rest = manager.children.filter(node => node.name !== 'content' && node.name !== 'orderEntry');
  const isBefore = node => first < 0 || manager.children.indexOf(node) < first;
  const rows = [...rest.filter(isBefore).map(raw), ...contentRows, ...entryRows, ...rest.filter(node => !isBefore(node)).map(raw)].map(row => row.text);
  const opening = text.slice(manager.start, manager.opened).replace(/\s*\/>$/u, '>');
  return `${text.slice(0, manager.start)}${rows.length ? `${opening}${eol}${rows.join(eol)}${eol}${indent}</component>` : `${opening}</component>`}${text.slice(manager.end)}`;
}

/** The name of the file of a project library: `gam two` was kept in gam_two.xml. */
const libraryFileName = name => name.replace(/[^\p{L}\p{N}_]/gu, '_');
/** The text of a new or changed library file. A file with several libraries keeps the others. */
function changedLibrary(projectDir, old, wanted) {
  const places = { projectDir }, loaded = old && load(old.file), node = loaded?.root.children.find(child => child.name === 'library' && attr(child, 'name') === old.name), eol = loaded?.text.includes('\r\n') ? '\r\n' : '\n';
  const made = libraryNode(node, wanted, places), others = loaded ? loaded.root.children.filter(child => child.name === 'library' && child !== node) : [];
  return { shared: others.length > 0, text: [print(make('component', [['name', 'libraryTable']], loaded ? loaded.root.children.map(child => child === node ? made : child) : [made]), '', eol)].join(eol) };
}
/** The text of a library file without one of its libraries, null when it held no other. */
function withoutLibrary(old) {
  const loaded = load(old.file), eol = loaded?.text.includes('\r\n') ? '\r\n' : '\n', others = (loaded?.root.children ?? []).filter(child => !(child.name === 'library' && attr(child, 'name') === old.name));
  return others.length ? print(make('component', [['name', 'libraryTable']], others), '', eol) : null;
}

module.exports = { SCOPES, addressOf, applyModuleParts, attr, changedLibrary, changedModule, libraryFileName, parse, readLibraries, readModule, withoutLibrary };
