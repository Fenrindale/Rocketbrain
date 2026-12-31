'use strict';

// The list of completion in a pom.xml (docs/desktop-05770-build-files.md): elements, coordinates, words and properties. It knows nothing of the
// editor: a row is { label, kind, insert, isSnippet, start, end, extra, detail, description, order, again }, where extra are changes at other places
// that are made with it, and again opens the list once more for what comes next.

const path = require('node:path');
const { child, eolOf, indentAt, lineStart, pathOf, placeAt, valueOf, wordIn, xml } = require('./pom-text');
const { PLUGINS, coordinates, keyOf } = require('./pom-model');
const { elementsIn, valuesOf } = require('./pom-schema');

const OWNERS = new Set(['dependency', 'exclusion', 'plugin', 'extension', 'parent']);
const MOST = 400;
const isPlugin = artifact => /(?:^maven-.+-plugin$|-maven-plugin$)/u.test(artifact);
/** What an element with these names gets at once when it is chosen. */
const FILLED = { dependency: ['groupId', 'artifactId'], plugin: ['groupId', 'artifactId'], parent: ['groupId', 'artifactId', 'version'], exclusion: ['groupId', 'artifactId'], extension: ['groupId', 'artifactId', 'version'], execution: ['goals'], repository: ['id', 'url'], pluginRepository: ['id', 'url'], profile: ['id'] };
const LISTS = { goals: 'goal' };
const literal = text => text.replace(/[\\$}]/gu, '\\$&');

function elementRows(document, place) {
  const { node, start, end, hasBracket } = place, names = pathOf(node), known = elementsIn(names); if (!known) return [];
  const { text } = document, there = new Set(node.children.filter(item => item.start !== start - 1).map(item => item.name)), hasEnd = hasBracket && text[end] === '>', open = hasBracket ? '' : '<';
  return known.filter(item => item.isMany || !there.has(item.name)).map(({ name, isText }, order) => {
    // Behind the caret the rest of the tag stands already: only the name is written.
    if (hasEnd) return { label: name, kind: 'element', insert: name, start, end, order };
    const inner = FILLED[name], leaf = item => LISTS[item] ? `<${item}>\n\t\t<${LISTS[item]}>$0</${LISTS[item]}>\n\t</${item}>` : undefined;
    const body = isText ? '$0' : inner ? `\n${inner.map((item, index) => `\t${leaf(item) ?? `<${item}>$${index + 1}</${item}>`}`).join('\n')}\n` : '\n\t$0\n';
    return { label: name, kind: 'element', insert: `${open}${name}>${body}</${name}>`, isSnippet: true, start, end, order, again: isText && Boolean(valuesOf([...names, name]) || OWNERS.has(node.name)) || Boolean(inner && OWNERS.has(name)) };
  });
}

/** The element around a value whose coordinates it is a part of: a dependency, a plugin, a parent, or the project itself. */
const ownerOf = node => OWNERS.has(node.name) ? node : undefined;
/** The changes that fill in what the coordinates still lack. `own` is the element that is written by the row itself. */
function filled(document, owner, own, wanted) {
  const { text } = document, eol = eolOf(text), changes = [], after = []; let first;
  for (const [name, value] of Object.entries(wanted)) {
    if (name === own.name || !value) continue;
    const there = child(owner, name);
    if (there) { if (there.isClosed && !there.isEmpty && !valueOf(document, there)) changes.push({ start: there.open, end: there.close, text: xml(value) }); continue; }
    if (name === 'groupId') first = `<groupId>${xml(value)}</groupId>`; else after.push(`<${name}>${xml(value)}</${name}>`);
  }
  const isOwnLine = !text.slice(lineStart(text, own.start), own.start).trim(), join = isOwnLine ? eol + indentAt(text, own.start) : '';
  if (first) changes.push({ start: own.start, end: own.start, text: first + join });
  // An element that is not closed yet has no end to write behind.
  if (after.length && own.isClosed) changes.push({ start: own.end, end: own.end, text: after.map(line => join + line).join('') });
  return changes;
}

/**
 * sources: { model, artifacts, modules, goals }. model: the POM with its parents (pom-model.js). artifacts: what is on this computer
 * (local-artifacts.js), undefined when it must not be read. modules: [{ group, artifact, version, packaging, file }] of the project.
 */
function pomSources({ model, artifacts, modules = [] }) {
  const resolve = value => model?.resolve(value) ?? value, others = modules.filter(item => item.file !== model?.file);
  const managed = isForPlugins => isForPlugins ? model?.managedPlugins : model?.managed;
  /** [{ group, artifact, version, from }] of everything that can stand here, what is nearest first. */
  function all(kind) {
    const found = new Map(), add = (group, artifact, version, from) => { const key = `${group}:${artifact}`; if (group && artifact && !found.has(key)) found.set(key, { group, artifact, version, from }); };
    if (kind === 'plugin') { for (const one of model?.managedPlugins.values() ?? []) add(one.group, one.artifact, '', 'managed'); }
    else {
      for (const one of others) if (kind !== 'parent' || one.packaging === 'pom') add(resolve(one.group), one.artifact, resolve(one.version), 'module');
      if (kind !== 'parent') for (const one of model?.managed.values() ?? []) add(one.group, one.artifact, '', 'managed');
    }
    for (const { group, artifact, versions } of artifacts?.all() ?? []) {
      if ((kind === 'plugin') !== isPlugin(artifact)) continue;
      if (kind === 'parent' && ![...versions.values()].some(entry => !entry.jar)) continue;
      add(group, artifact, artifacts.newestOf(group, artifact), 'repository');
    }
    return [...found.values()];
  }
  /** The version a chosen artifact gets: none when something manages it. */
  const versionFor = (kind, { group, artifact, version }) => kind === 'exclusion' ? '' : managed(kind === 'plugin')?.has(kind === 'plugin' ? `${group}:${artifact}` : keyOf({ group, artifact })) ? '' : version ?? '';
  const versionsOf = (group, artifact) => [...new Set([...others.filter(one => resolve(one.group) === group && one.artifact === artifact).map(one => resolve(one.version)), ...artifacts?.versionsOf(group, artifact) ?? []].filter(Boolean))];
  return { all, versionFor, versionsOf };
}

const DETAIL = { module: 'module of this project', managed: 'managed version', repository: '' };
function coordinateRows(document, place, sources, isManagedList) {
  const { node, start, end, before } = place, owner = ownerOf(node.parent), kind = owner.name, from = pomSources(sources), resolve = value => sources.model?.resolve(value) ?? value;
  const now = coordinates(document, owner), group = resolve(node.name === 'groupId' ? '' : now.group), artifact = resolve(node.name === 'artifactId' ? '' : now.artifact), typed = before.toLowerCase();
  const rest = one => ({ groupId: one.group, artifactId: one.artifact, ...kind !== 'exclusion' && { version: isManagedList && kind === 'dependency' ? one.version : from.versionFor(kind, one) } });
  if (node.name === 'version') {
    const own = group || (kind === 'plugin' ? PLUGINS : ''), named = !own && artifact ? from.all(kind).find(one => one.artifact === artifact)?.group : own;
    return from.versionsOf(named, artifact).map((version, order) => ({ label: version, kind: 'version', insert: xml(version), start, end, order }));
  }
  const all = from.all(kind).filter(one => (!group || one.group === group) && (!artifact || one.artifact === artifact));
  if (node.name === 'artifactId') {
    const fits = all.filter(one => `${one.group}:${one.artifact}`.toLowerCase().includes(typed));
    return Object.assign(fits.slice(0, MOST).map((one, order) => ({ label: one.artifact, description: one.group, detail: DETAIL[one.from], kind: 'artifact', insert: xml(one.artifact), filter: `${one.artifact} ${one.group}:${one.artifact}`, start, end, order, extra: filled(document, owner, node, rest(one)) })), { isCut: fits.length > MOST });
  }
  const groups = [...new Set(all.map(one => one.group))], rows = groups.map((name, order) => ({ label: name, kind: 'group', insert: xml(name), start, end, order }));
  // With the artifact not named yet a whole coordinate can be chosen at once.
  const whole = artifact ? [] : all.filter(one => typed && `${one.group}:${one.artifact}`.toLowerCase().includes(typed));
  return Object.assign([...rows, ...whole.slice(0, MOST).map((one, order) => ({ label: `${one.group}:${one.artifact}`, detail: DETAIL[one.from], kind: 'artifact', insert: xml(one.group), filter: `${one.group}:${one.artifact} ${one.artifact}`, start, end, order: groups.length + order, extra: filled(document, owner, node, rest(one)) }))], { isCut: whole.length > MOST });
}
/** A dependency that holds a word and no element: the coordinates of what is chosen are written in the place of the word. */
function wholeRows(document, node, start, end, before, sources, isManagedList) {
  const from = pomSources(sources), typed = before.toLowerCase(), kind = node.name, eol = '\n';
  const fits = from.all(kind).filter(one => `${one.group}:${one.artifact}`.toLowerCase().includes(typed)), isOneLine = !document.text.slice(node.open, start).includes('\n');
  return Object.assign(fits.slice(0, MOST).map((one, order) => {
    const version = isManagedList && kind === 'dependency' ? one.version : from.versionFor(kind, one), lines = [`<groupId>${xml(one.group)}</groupId>`, `<artifactId>${xml(one.artifact)}</artifactId>`, ...version ? [`<version>${xml(version)}</version>`] : []];
    return { label: `${one.group}:${one.artifact}`, detail: version || DETAIL[one.from], kind: 'artifact', filter: `${one.artifact} ${one.group}:${one.artifact}`, insert: literal(isOneLine ? `${eol}\t${lines.join(`${eol}\t`)}${eol}` : lines.join(eol)), isSnippet: true, start, end, order };
  }), { isCut: fits.length > MOST });
}

function propertyRows(document, place, model) {
  const { text } = document, open = /\$\{([^${}<>]*)$/u.exec(place.before); if (!open || !model) return undefined;
  const start = place.start + open.index + 2, rest = /^[^${}<>\r\n]*/u.exec(text.slice(place.start + place.before.length))[0], end = start + open[1].length + rest.length, tail = text[end] === '}' ? '' : '}';
  const own = [...model.properties].map(([name, value]) => [name, model.resolve(value)]), built = [...model.built].filter(([, value]) => value).map(([name, value]) => [name === 'basedir' ? 'project.basedir' : `project.${name}`, model.resolve(value)]);
  const more = [...model.maybe].filter(name => !model.properties.has(name)).map(name => [name, 'in a profile']);
  // A property is not made from itself.
  const names = pathOf(place.node), self = names.at(-2) === 'properties' ? names.at(-1) : undefined;
  return [...own, ...more, ...built].filter(([name]) => name !== self).map(([name, value], order) => ({ label: name, detail: value, kind: 'property', insert: `${name}${tail}`, start, end, order }));
}
/** The folders with a pom.xml below this one that the list of modules doesn't name yet. */
function moduleRows(document, place, { model, modules = [] }) {
  const folder = path.dirname(model.file), there = new Set(place.node.parent.children.filter(node => node !== place.node).map(node => path.resolve(folder, valueOf(document, node))));
  return modules.map(one => path.dirname(one.file)).filter(at => { const way = path.relative(folder, at); return way && !path.isAbsolute(way) && !there.has(at) && !way.startsWith(`..${path.sep}..`); })
    .map(at => path.relative(folder, at).split(path.sep).join('/')).sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1)).map((name, order) => ({ label: name, kind: 'folder', insert: xml(name), start: place.start, end: place.end, order }));
}

/**
 * The rows for a place of a pom.xml. isCut: there are more than were answered, so the list has to be asked again with the next letter.
 * sources.goals(group, artifact, version): the goals of a plugin with what they do, from its JAR.
 */
async function pomCompletions(document, offset, sources) {
  const place = placeAt(document, offset); if (!place) return [];
  const names = pathOf(place.node), isManagedList = names.includes('dependencyManagement') || names.includes('pluginManagement');
  if (place.kind === 'close') return place.node.name ? [{ label: place.node.name, kind: 'element', insert: place.node.name + (document.text[place.end] === '>' ? '' : '>'), start: place.start, end: place.end, order: 0 }] : [];
  if (place.kind === 'tag') {
    const rows = elementRows(document, place);
    if (place.hasBracket || !place.before || !OWNERS.has(place.node.name) || place.node.children.length) return rows;
    return wholeRows(document, place.node, place.start, place.end, place.before, sources, isManagedList);
  }
  const properties = propertyRows(document, place, sources.model); if (properties) return properties;
  const { node, start, end } = place, name = names.at(-1);
  // An element of others that has nothing in it yet.
  const known = elementsIn(names);
  if (known && !valuesOf(names)) {
    const word = /[\p{L}][\p{L}\p{N}:.-]*$/u.exec(place.before)?.[0] ?? '', at = offset - word.length;
    if (OWNERS.has(name) && word) return wholeRows(document, node, at, offset, word, sources, isManagedList);
    return elementRows(document, { kind: 'tag', node, start: at, end: offset, before: word, hasBracket: false });
  }
  if (ownerOf(node.parent) && ['groupId', 'artifactId', 'version'].includes(name)) return coordinateRows(document, place, sources, isManagedList);
  if (name === 'module' && names.at(-2) === 'modules' && sources.model) return moduleRows(document, place, sources);
  if (name === 'goal' && sources.goals) {
    const plugin = node.parent?.parent?.parent?.parent, one = plugin?.name === 'plugin' ? coordinates(document, plugin, true) : undefined; if (!one?.artifact) return [];
    const resolved = sources.model?.resolved(one) ?? one, version = resolved.version || sources.model?.managedPlugins.get(`${resolved.group}:${resolved.artifact}`)?.version || sources.artifacts?.newestOf(resolved.group, resolved.artifact);
    const there = new Set(node.parent.children.filter(item => item !== node).map(item => valueOf(document, item)));
    return (version ? await sources.goals(resolved.group, resolved.artifact, version) : []).filter(goal => !there.has(goal.name)).map((goal, order) => ({ label: goal.name, detail: goal.phase && `phase ${goal.phase}`, kind: 'goal', insert: goal.name, start, end, order }));
  }
  return (valuesOf(names) ?? []).map((value, order) => ({ label: value, kind: 'word', insert: value, start, end, order }));
}

/** The goals that META-INF/maven/plugin.xml of a plugin names, with the phase each runs in by itself. */
function goalsIn(document) {
  const mojos = child(child(document.root, 'plugin'), 'mojos');
  return (mojos?.children ?? []).map(node => ({ name: wordIn(document, node, 'goal'), phase: wordIn(document, node, 'phase') })).filter(goal => /^[\w.-]+$/u.test(goal.name)).sort((a, b) => a.name < b.name ? -1 : 1);
}

module.exports = { goalsIn, pomCompletions };
