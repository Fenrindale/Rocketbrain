'use strict';

// Editor > General > Auto Import of IntelliJ IDEA 2026.3, the part Java (docs/desktop-05580-auto-import.md), without VS Code: which classes and members are left out, which static
// members the list of completion names, what a copied text means in another file, and which imports nothing needs.

const { javaFile } = require('./java-syntax');
const { importStyle, neededImports, readFacts, readImports } = require('./import-layout');

const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u, ENTRY = /^(?:[\p{L}\p{N}_$*]+\.)*[\p{L}\p{N}_$*]+$/u;
const lastOf = name => name.slice(name.lastIndexOf('.') + 1), homeOf = name => name.slice(0, Math.max(0, name.lastIndexOf('.')));

// ----- What is left out

const patterns = new Map();
/** An entry with a * as an expression. The * stands for anything, packages below as well. */
function patternOf(entry) {
  if (!patterns.has(entry)) { if (patterns.size > 200) patterns.clear(); patterns.set(entry, new RegExp(`^${entry.split('*').map(part => part.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&')).join('.*')}(?:\\.|$)`, 'u')); } return patterns.get(entry);
}
/** Whether the full name of a class or a member is one of the entries, or stands below one: java.awt takes java.awt.event.MouseEvent along. */
const isExcluded = (name, entries) => entries.some(entry => entry.includes('*') ? patternOf(entry).test(name) : name === entry || name.startsWith(`${entry}.`));
/** The entries that would leave a class out, the class first and then the packages around it. The first part of a package alone is none. */
function excludable(name) { const found = [name]; for (let home = homeOf(name); home.includes('.'); home = homeOf(home)) found.push(home); return found; }
const entriesOf = list => [...new Set((Array.isArray(list) ? list : []).filter(entry => typeof entry === 'string').map(entry => entry.trim()).filter(entry => entry.length <= 512 && ENTRY.test(entry)))];

/** What the engine leaves out of completion and of its imports: the inside of the JDK, as ever, and the entries. */
const INNER = ['com.sun.*', 'sun.*', 'jdk.*', 'org.graalvm.*', 'io.micrometer.shaded.*'];
const engineFilters = entries => [...INNER, ...entries.flatMap(entry => entry.endsWith('*') ? [entry] : [entry, `${entry}.*`])];

// ----- Static members in completion

/** Classes whose static members the engine can import when it is asked for a name, whatever the list says. */
const COMMON = ['java.lang.Math.*', 'java.lang.StrictMath.*', 'java.lang.Integer.MAX_VALUE', 'java.util.Collections.*', 'org.junit.Assert.*', 'org.junit.jupiter.api.Assertions.*', 'org.testng.Assert.*'];
/** The list by what it says: shown names classes and members, left those behind a "-". */
function staticMembers(list) {
  const all = (Array.isArray(list) ? list : []).filter(entry => typeof entry === 'string').map(entry => entry.trim()), of = entries => entriesOf(entries).map(entry => entry.replace(/\.\*$/u, ''));
  return { shown: of(all.filter(entry => !entry.startsWith('-'))), left: of(all.filter(entry => entry.startsWith('-')).map(entry => entry.slice(1))) };
}
const isShownStatic = (member, { shown, left }) => isExcluded(member, shown) && !isExcluded(member, left);
/** The same for the engine, which knows only members and classes with a *. The name of a class and that of a constant can't be told apart. Of two members with one name the engine tells the first. */
const MOST_STATIC = 200, engineStatics = ({ shown }) => [...new Set([...shown.flatMap(entry => entry.split('.').length < 2 ? [] : /^\p{Lu}/u.test(lastOf(entry)) ? [`${entry}.*`, ...entry.split('.').length > 2 ? [entry] : []] : entry.split('.').length > 2 ? [entry] : []), ...COMMON])].slice(0, MOST_STATIC);

// ----- Copied code

const inside = ({ start, end }, ranges) => ranges.some(range => range.start <= start && end <= range.end);
/** The short names in a part of a text that no dot stands before: { name: [{ start, end }] }. */
function namesIn(text, ranges) {
  const found = new Map(), { tokens } = javaFile(text);
  for (const [index, { value, start, end }] of tokens.entries()) { if (!NAME.test(value) || !inside({ start, end }, ranges) || tokens[index - 1]?.value === '.' && tokens[index - 2]?.value !== '.') continue; if (!found.has(value)) found.set(value, []); found.get(value).push({ start, end }); }
  return found;
}
/** Which names around an annotation or a call belong to an import line. They mean nothing for the code below. */
const withoutImports = (text, ranges) => { const { imports, head } = readImports(text), end = imports.at(-1)?.end ?? head; return ranges.map(range => ({ start: Math.max(range.start, end), end: range.end })).filter(range => range.start < range.end); };

/**
 * What the names in the copied parts of a file mean: [{ name, full, isStatic }]. lines: what the inspector says about the file; without them the import lines tell what they can. The classes
 * of the file itself are left out, as in the original.
 */
function copiedNames(text, ranges, lines) {
  const names = namesIn(text, withoutImports(text, ranges)), found = [], add = (full, isStatic) => { const name = lastOf(full); if (names.has(name) && !found.some(item => item.full === full && item.isStatic === isStatic)) found.push({ name, full, isStatic }); };
  if (lines) { const facts = readFacts(lines); for (const full of [...facts.classes, ...facts.near]) if (homeOf(full) !== 'java.lang') add(full, false); for (const full of facts.members) add(full, true); }
  else for (const { name, isStatic, isMany, isModule } of readImports(text).imports) if (!isMany && !isModule) add(name, isStatic);
  return found;
}
/**
 * What the pasted part of a text lacks: { imports: [{ name, isStatic }], full: [{ start, end, text }] }. full: names that mean another class here, so that the whole name has to be written.
 * lines: what the inspector says about the text with the pasted part.
 */
function lackedNames(text, ranges, lines, copied) {
  const facts = readFacts(lines), names = namesIn(text, withoutImports(text, ranges)), { own } = readImports(text), known = [...facts.classes, ...facts.near], imports = [], full = [];
  for (const { name, full: meant, isStatic } of copied) {
    const places = names.get(name), lost = facts.lost.get(name); if (!places) continue;
    if (isStatic) { if (lost && ['m', 'v', 'a'].some(kind => lost.has(kind)) && !facts.members.includes(meant)) imports.push({ name: meant, isStatic }); continue; }
    if (known.includes(meant) || homeOf(meant) === own) continue;
    if (known.some(other => lastOf(other) === name)) full.push(...places.map(({ start, end }) => ({ start, end, text: meant }))); else if (lost && (lost.has('t') || lost.has('a'))) imports.push({ name: meant, isStatic });
  }
  // Of two classes with one name only the first can be imported.
  return { imports: imports.filter((item, index) => imports.findIndex(other => other.isStatic === item.isStatic && lastOf(other.name) === lastOf(item.name) && !item.isStatic || other === item) === index), full: full.sort((a, b) => a.start - b.start) };
}

/** Where pasted parts stand after a change of the text: [{ start, end }] by the changes of one event, whose places are those of the text before it. */
function pastedRanges(changes) {
  let by = 0; return [...changes].sort((a, b) => a.rangeOffset - b.rangeOffset).map(({ rangeOffset, rangeLength, text }) => { const start = rangeOffset + by; by += text.length - rangeLength; return { start, end: start + text.length }; });
}
/** The same parts after more changes, as of the indents that a paste brings about. */
function movedRanges(ranges, changes) {
  let now = ranges; for (const { rangeOffset: at, rangeLength, text } of [...changes].sort((a, b) => b.rangeOffset - a.rangeOffset)) { const by = text.length - rangeLength, stop = at + rangeLength; now = now.map(({ start, end }) => ({ start: stop <= start ? start + by : Math.min(start, at), end: at < end || at === end && start < end && rangeLength ? Math.max(end + by, at) : end })); } return now;
}

// ----- Imports that nothing needs

/** Whether Optimize Imports would take one of the imports away because nothing needs it. Others alone in a wrong order are left while one types, as in the original. */
function hasSpareImports(text, lines, codeStyle) {
  const { imports, own, isWhole } = readImports(text); if (!imports.length || !isWhole) return false; const needed = neededImports(imports, readFacts(lines), importStyle(codeStyle), own);
  return imports.some((item, index) => imports.findIndex(other => other.name === item.name && other.isStatic === item.isStatic && other.isMany === item.isMany && other.isModule === item.isModule) !== index
    || !needed.some(other => other.isStatic === item.isStatic && other.isModule === item.isModule && (other.name === item.name && other.isMany === item.isMany || other.isMany && !item.isMany && other.name === homeOf(item.name) || item.isMany && !other.isMany && homeOf(other.name) === item.name)));
}

module.exports = { copiedNames, engineFilters, engineStatics, entriesOf, excludable, hasSpareImports, isExcluded, isShownStatic, lackedNames, movedRanges, pastedRanges, staticMembers };
