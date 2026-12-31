'use strict';

// What a pom.xml means together with its parents (docs/desktop-05770-build-files.md): properties, managed versions and coordinates, read from the
// files of the project and of the local repository. Maven itself is not started. Where a file is missing the answer says so, and nobody
// calls something unknown that may stand there.

const path = require('node:path');
const { at, child, children, pathOf, readXml, valueOf, wordIn } = require('./pom-text');

const MOST_PARENTS = 16, MOST_IMPORTS = 64, DEPTH = 12;
const keyOf = ({ group, artifact, type, classifier }) => `${group}:${artifact}:${type || 'jar'}${classifier ? `:${classifier}` : ''}`;
const PLUGINS = 'org.apache.maven.plugins';
/** Where dependencies and plugins of a POM can stand, also those of its profiles. */
const parted = project => [project, ...children(child(project, 'profiles'), 'profile')];

/** What an element of a dependency, a plugin or a parent names, as it is written. */
function coordinates(document, node, isPlugin = false) {
  const word = name => wordIn(document, node, name);
  return { group: word('groupId') || (isPlugin ? PLUGINS : ''), artifact: word('artifactId'), version: word('version'), type: word('type'), classifier: word('classifier'), scope: word('scope'), node };
}

/**
 * read(file): the text of a file, undefined when it is not there or must not be read. repository(): the local repository of Maven, undefined when
 * it must not be read. moduleOf(group, artifact): the pom.xml of a module of the project.
 */
function createPomModel({ read, repository = () => undefined, moduleOf = () => undefined }) {
  const parsed = new Map();
  async function load(file, text) {
    const now = text ?? await read(file); if (now === undefined) return undefined;
    const old = parsed.get(file); if (old?.text === now) return old.document;
    const document = readXml(now); parsed.delete(file); parsed.set(file, { text: now, document }); if (parsed.size > 400) parsed.delete(parsed.keys().next().value);
    return document;
  }
  const inRepository = ({ group, artifact, version }) => { const root = repository(); return root && [group, artifact, version].every(item => item && !/[${}\\/:*?"<>|]|^\.+$/u.test(item)) ? path.join(root, ...group.split('.'), artifact, version, `${artifact}-${version}.pom`) : undefined; };

  /** The parent of a POM: the file that relativePath names when it is the right one, else the one of the project or of the repository. */
  async function parentOf(file, document, project) {
    const node = child(project, 'parent'); if (!node) return undefined;
    const wanted = coordinates(document, node), way = child(node, 'relativePath'), relative = way ? valueOf(document, way) : '../pom.xml', isIt = (found, root) => (wordIn(found, root, 'groupId') || wordIn(found, child(root, 'parent'), 'groupId')) === wanted.group && wordIn(found, root, 'artifactId') === wanted.artifact;
    const places = [];
    if (relative && !/\$\{/u.test(relative)) { const place = path.resolve(path.dirname(file), relative); places.push(/\.(?:xml|pom)$/iu.test(place) ? place : path.join(place, 'pom.xml')); }
    places.push(moduleOf(wanted.group, wanted.artifact));
    for (const place of places) { const found = place && await load(place), root = found && child(found.root, 'project'); if (root && isIt(found, root)) return { file: place, document: found, project: root }; }
    const place = inRepository(wanted), found = place && await load(place), root = found && child(found.root, 'project');
    return root ? { file: place, document: found, project: root } : { isMissing: true, ...wanted };
  }

  /** The POM with everything it gets from its parents. isWhole: every parent was read. isManagedWhole: also every imported list of versions. */
  async function effective(file, text, trail = []) {
    const document = await load(file, text), project = document && child(document.root, 'project'); if (!project) return undefined;
    const chain = [{ file, document, project }]; let isWhole = true, missing;
    for (let now = chain[0]; ;) {
      const parent = await parentOf(now.file, now.document, now.project); if (!parent) break;
      if (parent.isMissing || chain.length >= MOST_PARENTS || chain.some(item => item.file === parent.file)) { isWhole = false; missing = parent; break; }
      chain.push(parent); now = parent;
    }
    const inherited = name => { for (const item of chain) { const own = wordIn(item.document, item.project, name) || wordIn(item.document, child(item.project, 'parent'), name); if (own) return own; } return ''; };
    // Properties of profiles are known, but only what stands outside of them has a value for sure.
    const properties = new Map(), maybe = new Set();
    for (const item of chain) for (const part of parted(item.project)) for (const node of child(part, 'properties')?.children ?? []) {
      if (part !== item.project) maybe.add(node.name); else if (!properties.has(node.name)) properties.set(node.name, valueOf(item.document, node));
    }
    const own = { group: inherited('groupId'), artifact: wordIn(document, project, 'artifactId'), version: inherited('version'), packaging: wordIn(document, project, 'packaging') || 'jar' };
    const parent = child(project, 'parent'), built = new Map(Object.entries({ groupId: own.group, artifactId: own.artifact, version: own.version, packaging: own.packaging, name: wordIn(document, project, 'name') || own.artifact, description: inherited('description'), url: inherited('url'),
      ...parent && { 'parent.groupId': wordIn(document, parent, 'groupId'), 'parent.artifactId': wordIn(document, parent, 'artifactId'), 'parent.version': wordIn(document, parent, 'version') } }));
    const folder = path.dirname(file), target = path.join(folder, 'target'), builds = { directory: target, outputDirectory: path.join(target, 'classes'), testOutputDirectory: path.join(target, 'test-classes'), sourceDirectory: path.join(folder, 'src', 'main', 'java'), testSourceDirectory: path.join(folder, 'src', 'test', 'java'), finalName: `${own.artifact}-${own.version}` };
    built.set('basedir', folder);
    for (const [name, usual] of Object.entries(builds)) built.set(`build.${name}`, chain.map(item => valueOf(item.document, at(item.project, 'build', name))).find(Boolean) ?? usual);
    /** The value of a property, undefined when nobody gave it one. */
    const property = name => properties.get(name) ?? (name === 'basedir' ? folder : /^(?:project|pom)\./u.test(name) ? built.get(name.replace(/^(?:project|pom)\./u, '')) : undefined);
    const resolve = (value, depth = 0) => depth > DEPTH ? value : String(value ?? '').replace(/\$\{([^${}]+)\}/gu, (whole, name) => { const found = property(name.trim()); return found === undefined ? whole : resolve(found, depth + 1); });
    const resolved = item => ({ ...item, group: resolve(item.group), artifact: resolve(item.artifact), version: resolve(item.version), type: resolve(item.type), classifier: resolve(item.classifier) });

    const managed = new Map(), managedPlugins = new Map(), imports = []; let isManagedWhole = isWhole;
    for (const item of chain) for (const part of parted(item.project)) {
      for (const node of children(at(part, 'dependencyManagement', 'dependencies'), 'dependency')) {
        const one = resolved(coordinates(item.document, node));
        if (one.scope === 'import' && one.type === 'pom') imports.push(one); else if (!managed.has(keyOf(one))) managed.set(keyOf(one), { ...one, node: undefined, file: item.file });
      }
      for (const node of children(at(part, 'build', 'pluginManagement', 'plugins'), 'plugin')) { const one = resolved(coordinates(item.document, node, true)), key = `${one.group}:${one.artifact}`; if (!managedPlugins.has(key)) managedPlugins.set(key, { ...one, node: undefined, file: item.file }); }
    }
    for (const one of imports.slice(0, MOST_IMPORTS)) {
      const place = moduleOf(one.group, one.artifact) ?? inRepository(one), found = place && !trail.includes(place) && trail.length < MOST_PARENTS ? await effective(place, undefined, [...trail, file]) : undefined;
      if (!found?.isManagedWhole) isManagedWhole = false;
      for (const [key, value] of found?.managed ?? []) if (!managed.has(key)) managed.set(key, value);
    }
    if (imports.length > MOST_IMPORTS) isManagedWhole = false;
    return { file, document, project, chain, own: { ...own, group: resolve(own.group), version: resolve(own.version) }, properties, maybe, built, property, resolve, resolved, managed, managedPlugins, isWhole, isManagedWhole, missing };
  }
  return { effective, load };
}

// ----- What is wrong with it, as far as no network is needed

// What Maven, Java and the plugins that everybody has give a value to.
const GIVEN = /^(?:project|pom|parent|env|settings|java|os|user|file|path|line|sun|maven|session|mojo|plugin|repository|reactorProjects|localRepository|executedProject|surefire|failsafe|jacoco|git|buildNumber|build|timestamp|native|awt|jdk)(?:\.|$)|^(?:basedir|rootDirectory|revision|sha1|changelist|argLine|skipTests|skipITs|groupId|artifactId|version|packaging|scmBranch|scmVersion)$/u;
const FREE = new Set(['configuration', 'reporting', 'antRun', 'target']);
const REFERENCE = /\$\{([^${}<>\r\n]+)\}/gu;

/**
 * The problems of a POM: [{ start, end, message, severity, code }]. hasModule(folder or file): whether a module is there, undefined when nobody
 * can tell.
 */
function problemsOf(model, { hasModule = () => undefined } = {}) {
  const { document, project, resolve } = model, found = [], add = (node, code, severity, message) => found.push({ start: node.open < node.close ? node.open : node.start, end: node.open < node.close ? node.close : node.end, code, severity, message });
  // What is being written is no problem yet.
  const isDone = node => { for (let now = node; now?.parent; now = now.parent) if (!now.isClosed) return false; return true; };
  const trimmed = node => { const text = document.text.slice(node.open, node.close), before = /^\s*/u.exec(text)[0].length; return { ...node, open: node.open + before, close: Math.max(node.open + before, node.open + text.trimEnd().length) }; };
  const lists = [];
  for (const part of parted(project)) {
    lists.push({ node: child(part, 'dependencies'), isOwn: true }, { node: at(part, 'dependencyManagement', 'dependencies') });
  }
  for (const { node: list, isOwn } of lists) {
    const seen = new Map();
    for (const node of children(list, 'dependency').filter(isDone)) {
      const one = model.resolved(coordinates(document, node)); if (!one.group || !one.artifact) continue;
      const name = `${one.group}:${one.artifact}`, key = keyOf(one), mark = trimmed(child(node, 'artifactId') ?? node);
      if (seen.has(key)) { add(mark, 'duplicate', 'warning', `${name} is already a dependency in this list. Maven takes the last one.`); if (!seen.get(key).isTold) { seen.get(key).isTold = true; add(seen.get(key).mark, 'duplicate', 'warning', `${name} is in this list more than once. Maven takes the last one.`); } }
      else seen.set(key, { mark });
      // A list of versions that could not be read may have this one.
      if (isOwn && !one.version && !model.managed.has(key) && model.isManagedWhole && !/\$\{/u.test(key)) add(mark, 'no-version', 'error', `${name} has no version here, and nothing manages one.`);
    }
  }
  for (const part of parted(project)) for (const node of children(child(part, 'modules'), 'module').filter(isDone)) {
    const value = resolve(valueOf(document, node)); if (!value || /\$\{/u.test(value)) continue;
    const place = path.resolve(path.dirname(model.file), value); if (hasModule(place) === false) add(trimmed(node), 'no-module', 'error', `There is no pom.xml for the module '${value}'.`);
  }
  // A property that a parent gives a value to can't be known without that parent.
  if (model.isWhole) for (const { index, 0: whole, 1: name } of document.text.matchAll(REFERENCE)) {
    const key = name.trim(); if (GIVEN.test(key) || model.property(key) !== undefined || model.maybe.has(key)) continue;
    if (document.quiet.some(([start, end]) => start <= index && index < end)) continue;
    let node = document.root; for (let next; (next = node.children.find(item => item.open <= index && index < item.close)); node = next);
    // A plugin can give a property its value while Maven builds.
    if (node.children.length || !isDone(node) || pathOf(node).some(item => FREE.has(item))) continue;
    found.push({ start: index, end: index + whole.length, code: 'no-property', severity: 'error', message: `No property '${key}' is defined.` });
  }
  return found.sort((a, b) => a.start - b.start);
}

module.exports = { PLUGINS, coordinates, createPomModel, keyOf, problemsOf };
