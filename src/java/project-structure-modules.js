'use strict';

// The pages Modules and Libraries of Project Structure for modules with an IntelliJ IDEA module file (docs/desktop-05730-module-dependencies.md):
// their content roots, dependencies and project libraries as the window shows them, and what Apply writes. All files of one Apply are written
// or none. What the Java engine makes of them is the business of iml-classpath.js.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const yauzl = require('yauzl');
const { modulesOf } = require('./iml-classpath');
const { SCOPES, changedLibrary, changedModule, libraryFileName, readLibraries, withoutLibrary } = require('./iml-modules');
const { packageName, physicalWorkspacePath } = require('./workbench-model');

const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const inside = (parent, child) => { const relative = path.relative(parent, child); return !relative.startsWith('..') && !path.isAbsolute(relative); };
const digest = value => createHash('sha256').update(value).digest('hex');
const exists = file => { try { return Boolean(fs.statSync(file)); } catch { return false; } };
const isFolder = file => { try { return fs.statSync(file).isDirectory(); } catch { return false; } };
const KINDS = ['source', 'test', 'resource', 'testResource'], ROOT_KINDS = ['classes', 'sources', 'javadoc', 'annotations', 'native', 'jars', 'sourceJars'];
const LIMITS = { contents: 64, roots: 256, entries: 512, libraries: 512, patterns: 64 };

/** The modules of the open folders with the project of the engine each belongs to; `isJoined` when that project holds other modules too. */
function moduleRows(projects, workspaceRoots) {
  const rows = [];
  for (const root of workspaceRoots) {
    const { described, merged } = modulesOf(root), at = folder => projects.find(project => same(project.root, folder));
    for (const module of described) { const project = at(module.dir); if (project?.described) rows.push({ uri: project.uri, module, project, projectDir: root, base: module.dir, isOwn: true, isJoined: false }); }
    const project = at(root);
    if (project?.tool !== 'java' || project.buildOnly) continue;
    for (const module of merged) {
      const isOwn = Boolean(project.moduleFile) && same(project.moduleFile, module.file);
      rows.push({ uri: isOwn ? project.uri : pathToFileURL(module.file).href, module, project, projectDir: root, base: root, isOwn, isJoined: merged.length > 1 });
    }
  }
  return rows;
}
const shownRoot = root => ({ kind: root.kind, path: root.path, url: root.url, ...(root.recursive && { recursive: true }), ...(root.path && !exists(root.path) && { missing: true }) });
const libraryId = (projectDir, library) => `${projectDir}|${library.id}`;
const librariesRevision = libraries => digest(JSON.stringify(libraries.map(library => [library.file, library.name, library.roots])));

/** What the window shows of them: a part for each module, by its address, and the project libraries. */
function structureModel(projects, workspaceRoots) {
  const rows = moduleRows(projects, workspaceRoots), folders = [...new Set(rows.map(row => row.projectDir))];
  const tables = new Map(folders.map(folder => [folder, readLibraries(folder)]));
  const modules = new Map(rows.map(row => {
    const { module, projectDir } = row, libraries = tables.get(projectDir), others = rows.filter(item => item !== row && item.projectDir === projectDir && item.isOwn && !item.isJoined);
    return [row.uri, { file: module.file, fileRevision: digest(module.text), project: projectDir,
      // A module that shares its project of the engine with others sees them without a line here.
      canDependOn: row.isJoined ? [] : others.map(item => item.module.name),
      contents: module.contents.map(content => ({ ...content, roots: content.roots.map(root => ({ ...root, ...(!exists(root.path) && { missing: true }) })) })),
      entries: module.entries.filter(entry => entry.type !== 'other').map(entry => {
        const library = entry.type === 'library' && entry.level === 'project' ? libraries.find(item => item.name === entry.name) : undefined;
        return { ...entry, id: String(entry.ref), ...(entry.roots && { roots: entry.roots.map(shownRoot) }), ...(library && { library: libraryId(projectDir, library) }),
          ...((entry.type === 'library' && entry.level === 'project' && !library || entry.type === 'module' && !rows.some(item => item.projectDir === projectDir && item.module.name === entry.name)) && { missing: true }) };
      }) }];
  }));
  return { rows, modules, libraryProject: folders[0], libraries: folders.flatMap(folder => tables.get(folder).map(library => ({ id: libraryId(folder, library), project: folder, name: library.name, roots: library.roots.map(shownRoot) }))),
    librariesRevision: librariesRevision(folders.flatMap(folder => tables.get(folder))) };
}

const list = (value, limit, what) => { if (!Array.isArray(value)) return []; if (value.length > limit) throw Error(`A module can have at most ${limit} ${what}.`); return value; };
function checkedRoots(roots, known = []) {
  return list(roots, LIMITS.roots, 'library roots').map(root => {
    if (!ROOT_KINDS.includes(root?.kind)) throw Error('Choose what the file is to the library.');
    const old = known.find(item => item.url === root.url && item.kind === root.kind);
    if (old) return old;
    if (root.kind === 'javadoc' && /^https?:\/\/[^\s"<>]{1,2000}$/u.test(root.url ?? '')) return { kind: 'javadoc', url: root.url, path: null };
    if (typeof root.path !== 'string' || !path.isAbsolute(root.path) || root.path.length > 4096 || root.path.includes('\0')) throw Error('Choose the files of the library again.');
    return { kind: root.kind, path: path.resolve(root.path), ...(root.recursive && { recursive: true }) };
  });
}
function checkedName(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 200 || /[\0\r\n]/u.test(name)) throw Error('Enter a library name.');
  return name.trim();
}
function checkedContents(contents, row, rows, workspaceRoots) {
  const wanted = list(contents, LIMITS.contents, 'content roots').map(content => {
    if (typeof content?.path !== 'string' || !path.isAbsolute(content.path)) throw Error('Choose a content root of the module.');
    const folder = path.resolve(content.path), old = row.module.contents.find(item => same(item.path, folder));
    // The folder of a new content root has to be there; one that is gone can stay in the file.
    if (!old) physicalWorkspacePath(folder, workspaceRoots);
    if (!old && !inside(row.base, folder)) throw Error(`${folder} is outside ${row.base}. The Java engine reads the sources of this module only from there.`);
    const holder = rows.find(item => item !== row && item.module.contents.some(other => same(other.path, folder)));
    if (!old && holder) throw Error(`${folder} is a content root of the module ${holder.module.name} already.`);
    const within = (file, what) => {
      if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0') || !inside(folder, path.resolve(file))) throw Error(`The ${what} must be inside its content root.`);
      return path.resolve(file);
    };
    const roots = list(content.roots, LIMITS.roots, 'source roots').map(root => {
      if (!KINDS.includes(root?.kind)) throw Error('Choose how to mark the directory.');
      return { path: within(root.path, 'folder'), kind: root.kind, generated: root.generated === true };
    });
    const excluded = list(content.excluded, LIMITS.roots, 'excluded folders').map(file => within(file, 'excluded folder'));
    if (excluded.some(file => roots.some(root => same(root.path, file)))) throw Error('A folder is a source root or excluded, not both.');
    const patterns = [...new Set(list(content.patterns, LIMITS.patterns, 'name patterns').map(pattern => String(pattern).trim()).filter(Boolean))];
    if (patterns.some(pattern => /[\\/|<>:"\0\r\n]/u.test(pattern) || pattern.length > 200)) throw Error('A name pattern can have * for any characters and ? for one, and no folders.');
    return { path: folder, roots, excluded, patterns };
  });
  const paths = wanted.map(content => content.path.toLowerCase()), roots = wanted.flatMap(content => content.roots.map(root => root.path.toLowerCase()));
  if (new Set(paths).size !== paths.length || new Set(roots).size !== roots.length) throw Error('The same folder is in the module twice.');
  return wanted;
}

/** Modules that need each other, as names from one back to itself, or undefined. */
function cycleOf(rows, entriesOf) {
  const at = new Map(rows.map(row => [`${row.projectDir}|${row.module.name}`, row])), done = new Set();
  const walk = (row, trail) => {
    if (trail.includes(row)) return [...trail.slice(trail.indexOf(row)), row].map(item => item.module.name);
    if (done.has(row)) return undefined;
    for (const entry of entriesOf(row)) {
      const next = entry.type === 'module' && at.get(`${row.projectDir}|${entry.name}`), found = next && walk(next, [...trail, row]);
      if (found) return found;
    }
    done.add(row); return undefined;
  };
  for (const row of rows) { const found = walk(row, []); if (found) return found; }
  return undefined;
}

/** The files that Apply writes: { file, text }, or text null for one that goes. Nothing is written here. */
function planStructure({ modules = [], libraries }, projects, workspaceRoots) {
  const rows = moduleRows(projects, workspaceRoots), folders = [...new Set(rows.map(row => row.projectDir))], writes = [], names = new Map(), renamed = [], gone = [], lines = new Map();
  const tables = new Map(folders.map(folder => [folder, readLibraries(folder)])), find = id => folders.flatMap(folder => tables.get(folder).map(library => ({ folder, library }))).find(item => libraryId(item.folder, item.library) === id);
  if (libraries) {
    if (libraries.revision !== librariesRevision(folders.flatMap(folder => tables.get(folder)))) throw Error('The libraries of the project changed. Reopen Project Structure before applying.');
    const removed = list(libraries.removed, LIMITS.libraries, 'libraries').map(find).filter(Boolean), taken = new Set();
    const changed = list(libraries.changed, LIMITS.libraries, 'libraries').map(wanted => {
      const old = wanted.id && find(wanted.id), folder = old?.folder ?? folders.find(item => item === wanted.project) ?? folders[0], name = checkedName(wanted.name);
      if (!folder) throw Error('Libraries are kept in an IntelliJ IDEA project. This one has none.');
      names.set(wanted.id ?? wanted.key, name);
      return { old: old?.library, folder, name, roots: checkedRoots(wanted.roots, old?.library.roots) };
    });
    for (const folder of folders) {
      const kept = tables.get(folder).filter(library => !removed.some(item => item.library === library) && !changed.some(item => item.old === library)).map(library => library.name);
      const all = [...kept, ...changed.filter(item => item.folder === folder).map(item => item.name)], twice = all.find((name, index) => all.indexOf(name) !== index);
      if (twice) throw Error(`A library named ${twice} is already in the project.`);
    }
    for (const { folder, library } of removed) { writes.push({ file: library.file, text: withoutLibrary(library) }); gone.push([folder, library.name]); }
    for (const { old, folder, name, roots } of changed) {
      const { text, shared } = changedLibrary(folder, old, { name, roots });
      if (old && old.name !== name) renamed.push([folder, old.name, name]);
      if (old && (shared || old.name === name)) { writes.push({ file: old.file, text }); continue; }
      if (old) writes.push({ file: old.file, text: null });
      let file; const stem = path.join(folder, '.idea', 'libraries', libraryFileName(name));
      for (let count = 1; !file; count++) { const at = `${stem}${count > 1 ? `_${count}` : ''}.xml`; if (!taken.has(at.toLowerCase()) && (!exists(at) || writes.some(item => item.text === null && same(item.file, at)))) file = at; }
      taken.add(file.toLowerCase()); writes.push({ file, text });
    }
  }
  const wantedRows = list(modules, 64, 'modules').map(change => {
    const row = rows.find(item => item.uri === change?.uri);
    if (!row || change.revision !== digest(row.module.text)) throw Error('The module file changed. Reopen Project Structure before applying.');
    return { row, change };
  });
  for (const row of rows) {
    const change = wantedRows.find(item => item.row === row)?.change, isHere = ([folder]) => folder === row.projectDir;
    const follow = entries => entries.filter(entry => !(entry.type === 'library' && entry.level === 'project' && gone.some(item => isHere(item) && item[1] === entry.name)))
      .map(entry => { const [, , name] = entry.type === 'library' && entry.level === 'project' && renamed.find(item => isHere(item) && item[1] === entry.name) || []; return name ? { ...entry, name } : entry; });
    let entries;
    if (change?.entries) {
      entries = list(change.entries, LIMITS.entries, 'dependencies').map(entry => {
        const old = entry.ref === undefined ? undefined : row.module.entries.find(item => item.ref === entry.ref);
        if (entry.ref !== undefined && !old) throw Error('The dependencies changed. Reopen Project Structure before applying.');
        const type = old?.type ?? entry.type, mark = { scope: SCOPES.includes(entry.scope) ? entry.scope : 'Compile', exported: entry.exported === true };
        if (type === 'sdk' || type === 'source') { if (!old) throw Error('Choose a library or a module.'); return old; }
        if (type === 'module') return { ...(old && { ref: old.ref }), type, name: old?.name ?? checkedModule(entry.name, row, rows), ...mark };
        if (type === 'library') {
          const name = old ? names.get(entry.library) ?? old.name : names.get(entry.library) ?? find(entry.library)?.library.name;
          if (!name) throw Error('Choose a library of the project.');
          return { ...(old && { ref: old.ref }), type, name, level: old?.level ?? 'project', ...mark };
        }
        if (type !== 'jars') throw Error('Choose a library or a module.');
        const name = entry.name === undefined || entry.name === '' ? undefined : checkedName(entry.name);
        return { ...(old && { ref: old.ref }), type, ...(name !== undefined && { name }), roots: checkedRoots(entry.roots, old?.roots), ...mark };
      });
      if (['sdk', 'source'].some(type => row.module.entries.some(entry => entry.type === type) && !entries.some(entry => entry.type === type))) throw Error('The JDK and the sources of a module stay among its dependencies.');
      // An entry of a library that goes with this Apply goes too, whether the window has taken it out or not.
      entries = entries.filter(entry => !(entry.type === 'library' && entry.level === 'project' && gone.some(item => isHere(item) && item[1] === entry.name) && ![...names.values()].includes(entry.name)));
    } else if (renamed.some(isHere) || gone.some(isHere)) entries = follow(row.module.entries.filter(entry => entry.type !== 'other'));
    if (entries) lines.set(row, entries);
    const contents = change?.contents ? checkedContents(change.contents, row, rows, workspaceRoots) : undefined;
    if (!entries && !contents) continue;
    const text = changedModule(row.module, { contents, entries });
    if (text !== row.module.text) writes.push({ file: row.module.file, text });
  }
  // The Java engine builds no modules that need each other. A circle that is in the files already does not keep other changes out.
  const cycle = cycleOf(rows, row => lines.get(row) ?? row.module.entries);
  if (cycle && !cycleOf(rows, row => row.module.entries)) throw Error(`These modules would need each other: ${cycle.join(', ')}. The Java engine cannot build them in a circle.`);
  return { writes, folders: [...new Set([...wantedRows.map(item => item.row.base), ...rows.filter(row => writes.some(item => same(item.file, row.module.file) || inside(row.projectDir, item.file))).map(row => row.base)])] };
}
function checkedModule(name, row, rows) {
  const found = rows.find(item => item !== row && item.projectDir === row.projectDir && item.module.name === name && item.isOwn && !item.isJoined);
  if (!found || row.isJoined) throw Error(`The module ${name} cannot be a dependency of ${row.module.name} here.`);
  return found.module.name;
}

/** Writes the files; when one cannot be written the others get their old text back. */
function writeAll(writes) {
  const done = [];
  try {
    for (const { file, text } of writes) {
      const before = exists(file) ? fs.readFileSync(file) : null; done.push({ file, before });
      if (text === null) { if (before) fs.unlinkSync(file); } else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
    }
  } catch (error) {
    for (const { file, before } of done.reverse()) { try { if (before) fs.writeFileSync(file, before); else if (exists(file)) fs.unlinkSync(file); } catch { /* The error that is told is the first one. */ } }
    throw Error(`Nothing was changed: ${error.message}`);
  }
}

/** The drives, or what is in a folder: folders first, then the files a library can be made of. */
function filesIn({ directory, files }) {
  if (!directory) {
    if (process.platform !== 'win32') return [{ name: '/', path: '/', folder: true }];
    return Array.from('CDEFGHIJKLMNOPQRSTUVWXYZAB', letter => `${letter}:\\`).filter(isFolder).sort().map(drive => ({ name: drive, path: drive, folder: true }));
  }
  if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Choose a folder on this computer.');
  const entries = fs.readdirSync(directory, { withFileTypes: true }).filter(entry => !entry.name.startsWith('$')), order = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  const row = (entry, folder) => ({ name: entry.name, path: path.join(directory, entry.name), folder });
  return [...entries.filter(entry => entry.isDirectory()).sort(order).map(entry => row(entry, true)),
    ...(files ? entries.filter(entry => entry.isFile() && /\.(?:jar|zip)$/iu.test(entry.name)).sort(order).map(entry => row(entry, false)) : [])].slice(0, 20000);
}

const namesInArchive = file => new Promise(resolve => {
  const names = [];
  yauzl.open(file, { lazyEntries: true }, (error, zip) => {
    if (error) { resolve(names); return; }
    zip.on('entry', entry => { names.push(entry.fileName); if (names.length < 4000) zip.readEntry(); else { zip.close(); resolve(names); } });
    zip.on('end', () => resolve(names)); zip.on('error', () => resolve(names)); zip.readEntry();
  });
});
function namesInFolder(folder) {
  const names = [], walk = (at, depth) => {
    let entries; try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) { if (names.length >= 4000) return; if (entry.isFile()) names.push(path.relative(folder, path.join(at, entry.name)).split(path.sep).join('/')); else if (entry.isDirectory() && depth < 12) walk(path.join(at, entry.name), depth + 1); }
  };
  walk(folder, 0); return names;
}
/** What chosen files are to a library, told by what is in them; without a `kind` the window asks. */
async function rootKinds(paths) {
  return Promise.all(list(paths, LIMITS.roots, 'library roots').map(async file => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !exists(file)) throw Error(`${file} is not there.`);
    const folder = isFolder(file), names = folder ? namesInFolder(file) : await namesInArchive(file), has = pattern => names.some(name => pattern.test(name));
    const kind = has(/(?<!(?:^|\/)module-info)\.class$/u) ? 'classes' : has(/\.(?:java|kt|groovy|scala)$/u) ? 'sources' : has(/(?:^|\/)(?:package-list|element-list)$/u) && has(/\.html$/u) ? 'javadoc' : folder && names.some(name => /^[^/]+\.jar$/iu.test(name)) ? 'jars' : undefined;
    return { path: path.resolve(file), folder, ...(kind && { kind }) };
  }));
}

/** The source folders in a new content root, by the package that its Java files name. */
function sourceFoldersIn(directory) {
  const found = []; let seen = 0;
  const walk = (at, depth) => {
    let entries; try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { return; }
    if (depth > 16 || (seen += entries.length) > 20000 || found.some(root => inside(root, at))) return;
    for (const entry of entries.filter(item => item.isFile() && /\.java$/iu.test(item.name))) {
      let name; try { name = packageName(fs.readFileSync(path.join(at, entry.name), 'utf8')); } catch { continue; }
      if (typeof name !== 'string') continue;
      const parts = name ? name.split('.') : [], root = path.resolve(at, ...parts.map(() => '..'));
      if (!inside(directory, root) || parts.length && !same(path.join(root, ...parts), at)) continue;
      found.push(root); return;
    }
    for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith('.') && !['node_modules', 'out', 'target', 'build'].includes(entry.name)) walk(path.join(at, entry.name), depth + 1);
  };
  walk(directory, 0);
  return found.map(root => ({ path: root, kind: /[\\/](?:tests?|src[\\/]test[\\/]\w+)$/iu.test(path.relative(path.dirname(directory), root)) ? 'test' : 'source' }));
}

module.exports = { filesIn, moduleRows, planStructure, rootKinds, sourceFoldersIn, structureModel, writeAll };
