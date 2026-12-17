'use strict';

const os = require('node:os');
const path = require('node:path');

// What a dependency analysis knows: the files, the classes of the libraries, and who uses whom. Nothing here asks the editor.

const MOST_CYCLES = 100;

/** The shortest way over the links from one of the starts to the end, both included, or nothing. */
function shortestWay(next, starts, end) {
  const before = new Map(starts.map(item => [item, undefined])), waiting = [...before.keys()];
  for (let at = 0; at < waiting.length; at++) {
    for (const item of next(waiting[at]) ?? []) {
      if (item === end) { const way = [end]; for (let back = waiting[at]; back !== undefined; back = before.get(back)) way.unshift(back); return way; }
      if (!before.has(item)) { before.set(item, waiting[at]); waiting.push(item); }
    }
  }
  return undefined;
}
/** The circles an item is a part of: for everything it uses directly the shortest way back. Each begins with the item. */
function cyclesOf(next, item) {
  const found = new Map();
  for (const first of next(item) ?? []) {
    if (found.size >= MOST_CYCLES) break; if (first === item) continue;
    const way = shortestWay(next, [first], item); if (way) found.set(way.join('\0'), [item, ...way.slice(0, -1)]);
  }
  return [...found.values()];
}

/** nodes: what a row can stand for, by its number. uses: from a node to the nodes it uses, with the places. */
function createDependencies() {
  const nodes = [], numbers = new Map(), uses = new Map();
  return {
    nodes, uses,
    /** The number of a file or a class. What is known later is added to what was known before. */
    node(key, make) { if (!numbers.has(key)) { numbers.set(key, nodes.length); nodes.push({ key, ...make() }); } return numbers.get(key); },
    find: key => numbers.get(key),
    use(from, to, place) { if (from === to) return; if (!uses.has(from)) uses.set(from, new Map()); const own = uses.get(from); if (!own.has(to)) own.set(to, []); own.get(to).push(place); },
    usedBy: from => [...uses.get(from)?.keys() ?? []],
    links() { return [...uses].flatMap(([from, own]) => [...own.keys()].map(to => [from, to])); },
  };
}

/** The way from one of the chosen files to a file they use through others. */
const chainBetween = (facts, starts, end) => shortestWay(facts.usedBy, starts, end);

/** The packages of the own files that use one another: { name, next: { package: [files] } }. */
function packageLinks(facts, files) {
  const packages = new Map(), own = new Set(files), entry = name => { if (!packages.has(name)) packages.set(name, new Map()); return packages.get(name); };
  for (const file of files) {
    const { package: from } = facts.nodes[file]; if (from === undefined) continue; const links = entry(from);
    for (const to of facts.usedBy(file)) { const name = facts.nodes[to].package; if (!own.has(to) || name === undefined || name === from) continue; if (!links.has(name)) links.set(name, new Set()); links.get(name).add(file); }
  }
  return packages;
}
/** What the window of cyclic dependencies shows: every package, and the circles it is a part of with the files that use the next one. */
function packageCycles(facts, files) {
  const packages = packageLinks(facts, files), next = name => [...packages.get(name)?.keys() ?? []].sort();
  return [...packages.keys()].sort().map(name => ({ name, cycles: cyclesOf(next, name).map(circle => circle.map((item, index) => ({ name: item, files: [...packages.get(item).get(circle[(index + 1) % circle.length])] }))) }));
}

/** A rule: { deny, of, in }. It names scopes; `holds(scope, node)` says whether a file belongs to one. */
function illegalLinks(facts, { rules = [], skipImports = false } = {}, holds) {
  if (!rules.length) return [];
  const isBroken = (from, to) => rules.some(rule => rule.deny ? holds(rule.in, from) && holds(rule.of, to) : holds(rule.of, to) && !holds(rule.in, from));
  return facts.links().filter(([from, to]) => (!skipImports || facts.uses.get(from).get(to).some(place => place.kind !== 'import')) && isBroken(facts.nodes[from], facts.nodes[to]));
}

const escaped = text => text.replace(/[&<>"]/gu, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]);
/** The text of Export to Text File: every file of the analysis and what it uses (or what uses it). */
function exportText(facts, files, { isBackward = false, folder = '' } = {}) {
  const below = (from, file, name) => { const own = from && path.relative(from, file); return own && !own.startsWith('..') && !path.isAbsolute(own) ? `${name}/${own}` : undefined; };
  const place = node => { const file = node.path ?? node.origin; return file ? (below(folder, file, '$PROJECT_DIR$') ?? below(os.homedir(), file, '$USER_HOME$') ?? file).replaceAll('\\', '/') : node.address ?? node.key; };
  const back = new Map(); if (isBackward) for (const [from, to] of facts.links()) { if (!back.has(to)) back.set(to, []); back.get(to).push(from); }
  const others = file => isBackward ? back.get(file) ?? [] : facts.usedBy(file), lines = [`<root isBackward="${isBackward}">`];
  for (const file of files) {
    const own = others(file); if (!own.length) continue;
    lines.push(`  <file path="${escaped(place(facts.nodes[file]))}">`, ...own.map(item => `    <dependency path="${escaped(place(facts.nodes[item]))}" />`), '  </file>');
  }
  return [...lines, '</root>'].join('\n');
}

/** The modules and what they depend on, for the Module Dependencies window. */
function moduleLinks(modules) {
  const names = new Set(modules.map(item => item.name)), next = tests => name => (modules.find(item => item.name === name)?.uses ?? []).filter(item => names.has(item.name) && (tests || !item.test)).map(item => item.name);
  return modules.map(({ name, folder, uses }) => ({ name, folder, uses: uses.filter(item => names.has(item.name)), cycles: cyclesOf(next(false), name), testCycles: cyclesOf(next(true), name) }));
}

module.exports = { chainBetween, createDependencies, cyclesOf, exportText, illegalLinks, moduleLinks, packageCycles, shortestWay };
