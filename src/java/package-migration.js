'use strict';

// Refactor > Migrate Packages and Classes: the names of packages and classes of a library become those of its next version
// (docs/desktop-03270-types.md). Only the text is read, so the old library needn't be there any more.

const M = require('./class-members');
const { isName } = require('./introduce');

/** The maps that Rocketbrain brings. They can't be changed, only copied. */
const BUILTIN = [
  { name: 'JavaFX (8 -> 9)', description: 'Two packages of JavaFX 8 that only its own code was meant to use are open to everyone since version 9, under other names.',
    rules: [{ kind: 'package', from: 'com.sun.javafx.scene.control.skin', to: 'javafx.scene.control.skin' }, { kind: 'package', from: 'com.sun.javafx.css', to: 'javafx.css' }] },
  { name: 'JUnit (4.x -> 5.0)', description: 'Puts the annotations of JUnit 5 in place of those of JUnit 4. Assertions, rules and runners stay as they are, so some tests may need work by hand afterwards.',
    rules: [['Before', 'BeforeEach'], ['BeforeClass', 'BeforeAll'], ['After', 'AfterEach'], ['AfterClass', 'AfterAll'], ['Test', 'Test'], ['Ignore', 'Disabled']].map(([from, to]) => ({ kind: 'class', from: `org.junit.${from}`, to: `org.junit.jupiter.api.${to}` })) }
];
const isQualified = name => typeof name === 'string' && name.length < 1000 && name.split('.').every(isName);
/** The maps of the setting that can be used, each name once. */
function ownMaps(value) {
  const names = new Set(BUILTIN.map(item => item.name)), list = [];
  for (const item of Array.isArray(value) ? value.slice(0, 200) : []) {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''; if (!name || names.has(name)) continue; names.add(name);
    const rules = (Array.isArray(item.rules) ? item.rules : []).filter(rule => ['package', 'class'].includes(rule?.kind) && isQualified(rule.from) && isQualified(rule.to)).map(({ kind, from, to }) => ({ kind, from, to }));
    list.push({ name, description: typeof item.description === 'string' ? item.description : '', rules, isOwn: true });
  }
  return list;
}

const lastOf = name => name.slice(name.lastIndexOf('.') + 1), ownerOf = name => name.slice(0, Math.max(0, name.lastIndexOf('.')));
/** What a full name becomes. A rule for a class goes before one for its package; of two packages the longer one fits better. */
function renamedBy(rules, name) {
  const fits = rules.filter(rule => name === rule.from && rule.kind === 'class' || name.startsWith(`${rule.from}.`)).sort((a, b) => (b.kind === 'class') - (a.kind === 'class') || b.from.length - a.from.length)[0];
  return fits ? fits.to + name.slice(fits.from.length) : undefined;
}
/** Whether a file can have anything to do with the rules, without reading it as Java. */
const mayConcern = (text, rules) => rules.some(rule => text.includes(lastOf(rule.from)));

/**
 * The edits of a file. siblings: the types in the folder of the file, which hide what comes with an import of a whole package.
 */
function migrated(text, rules, { siblings = new Set() } = {}) {
  const file = M.source(text), { tokens, parts } = file, imports = M.importsOf(file), edits = [], added = [], head = imports.at(-1)?.end ?? 0;
  const declared = new Set(parts.filter(node => node.type === 'type' && node.name).map(node => text.slice(...node.name))), kept = new Set(imports.filter(item => !item.isStatic && !item.name.endsWith('.*') && renamedBy(rules, item.name) === undefined).map(item => item.simple));
  const change = (start, end, to) => { if (text.slice(start, end) !== to) edits.push({ start, end, text: to }); };
  // The classes that a single name means here, and how they are written afterwards.
  const simple = new Map(), given = new Set(imports.filter(item => !item.isStatic).map(item => item.name)), isTaken = name => declared.has(name) || kept.has(name);
  for (const item of imports) {
    const isAll = item.name.endsWith('.*'), name = isAll ? item.name.slice(0, -2) : item.name, next = renamedBy(rules, name) ?? (isAll ? rules.find(rule => rule.kind === 'package' && rule.from === name)?.to : undefined); if (next === undefined) continue;
    const to = isAll ? `${next}.*` : next;
    if (item.isStatic || isAll) { nameEdit(item, to); continue; }
    simple.set(item.simple, isTaken(lastOf(next)) && lastOf(next) !== item.simple && !given.has(next) ? next : lastOf(next));
    // Two classes can't be imported under one name, and nothing is imported twice.
    if (simple.get(item.simple) === next && next.includes('.') || given.has(next)) { const cut = M.removal(text, item.start, item.end); edits.push(cut); } else { given.add(next); nameEdit(item, to); }
  }
  function nameEdit(item, to) {
    const from = tokens.findIndex(token => token.start === item.start), first = tokens[from + (item.isStatic ? 2 : 1)], semicolon = tokens.find(token => token.start >= first.start && token.value === ';'); change(first.start, tokens[tokens.indexOf(semicolon) - 1].end, to);
  }
  // A class that comes with the import of its whole package, or that stands in the package of this file.
  for (const rule of rules) {
    if (rule.kind !== 'class') continue; const name = lastOf(rule.from), owner = ownerOf(rule.from); if (simple.has(name) || declared.has(name) || kept.has(name)) continue;
    if (file.package === owner || imports.some(item => item.name === `${owner}.*` && !item.isStatic) && !siblings.has(name)) simple.set(name, isTaken(lastOf(rule.to)) && lastOf(rule.to) !== name && !given.has(rule.to) ? rule.to : { name: lastOf(rule.to), full: rule.to });
  }
  const locals = new Set(M.localPlaces(file, head, text.length).map(item => item.name)), isWord = token => token && isName(token.value);
  for (let index = tokens.findIndex(token => token.start >= head); index >= 0 && index < tokens.length; index++) {
    const token = tokens[index]; if (!isWord(token) || ['.', '::'].includes(tokens[index - 1]?.value)) continue;
    if (tokens[index - 1]?.value === 'package') { while (tokens[index] && tokens[index].value !== ';') index++; continue; }
    // "org.junit.Test" in the code itself.
    let last = index; while (tokens[last + 1]?.value === '.' && isWord(tokens[last + 2])) last += 2;
    if (last > index && !locals.has(token.value) && !declared.has(token.value) && !kept.has(token.value) && !simple.has(token.value)) {
      const words = []; for (let at = index; at <= last; at += 2) words.push(tokens[at]);
      for (let count = words.length; count > 1; count--) {
        const name = words.slice(0, count).map(item => item.value).join('.'), rule = rules.find(item => item.kind === 'class' && item.from === name) ?? rules.find(item => item.kind === 'package' && item.from === name && count < words.length);
        if (rule) { change(token.start, words[count - 1].end, rule.to); index = last; break; }
      }
      continue;
    }
    if (!simple.has(token.value)) continue;
    const next = tokens[index + 1]?.value, before = tokens[index - 1]?.value;
    // A method, a variable or a label of the same name is something else.
    if (next === '(' && !['@', 'new'].includes(before) || locals.has(token.value) && !['new', '@', 'instanceof', 'extends', 'implements'].includes(before) && !isWord(tokens[index + 1])) continue;
    const to = simple.get(token.value); if (typeof to === 'object') { change(token.start, token.end, to.name); if (!given.has(to.full)) { given.add(to.full); added.push({ name: to.full, isStatic: false }); } } else change(token.start, token.end, to);
  }
  // Full names in the comments that belong to declarations, and the short ones behind a link.
  for (const comment of text.matchAll(/\/\*\*[\s\S]*?\*\//gu)) for (const found of comment[0].matchAll(/(\{@link(?:plain)?\s+|@(?:see|throws|exception)\s+)?([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)/gu)) {
    const [, link, name] = found, start = comment.index + found.index + (link?.length ?? 0), short = link && simple.get(name), next = name.includes('.') ? renamedBy(rules, name) : typeof short === 'object' ? short.name : short;
    if (next !== undefined && !tokens.some(token => token.start <= start && start < token.end)) change(start, start + name.length, next);
  }
  edits.push(...M.importEdits(file, added)); edits.sort((a, b) => a.start - b.start || a.end - b.end);
  return { edits, places: edits.filter(edit => edit.end > edit.start) };
}

module.exports = { BUILTIN, isQualified, mayConcern, migrated, ownMaps, renamedBy };
