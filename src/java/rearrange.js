'use strict';

// Rearrange Code of the desktop build: the members of each class in the order that IntelliJ IDEA has set for Java, seen on classes of our
// own (docs/desktop-03220-more-refactorings.md). Text only.

const M = require('./class-members');
const { smallChange } = require('./introduce');

// The rules as the Arrangement tab of the code style lists them: what a member is, and the words it must have.
const VISIBLE = ['public', 'protected', 'package', 'private'];
const fields = (...words) => VISIBLE.map(visibility => ({ kind: 'field', visibility, words }));
const RULES = [...fields('static', 'final'), ...fields('static'), { kind: 'initializer', words: ['static'] }, ...fields('final'), ...fields(), { kind: 'field', words: [] }, { kind: 'initializer', words: [] }, { kind: 'constructor', words: [] },
  { kind: 'method', words: ['static'] }, { kind: 'method', words: [] }, { kind: 'enum', words: [] }, { kind: 'interface', words: [] }, { kind: 'class', words: ['static'] }, { kind: 'class', words: [] }];

const capital = text => text.slice(0, 1).toUpperCase() + text.slice(1);
/** The fields and methods of one statement together: "int a, b;" is one entry. */
function entriesOf(own) {
  const entries = [];
  for (const member of own.members) {
    const last = entries.at(-1); if (member.kind === 'field' && last?.node === member.node) { last.names.push(member.name); continue; }
    const isStatic = member.kind === 'initializer' ? isStaticBlock(own.file, member) : member.isStatic === true, words = new Set([...isStatic ? ['static'] : [], ...member.isFinal ? ['final'] : []]);
    const kind = member.node.type === 'type' && member.node.word === 'enum' ? 'enum' : member.node.type === 'type' && member.node.word === '@interface' ? 'interface' : member.kind;
    const rule = RULES.findIndex(item => item.kind === kind && (!item.visibility || item.visibility === member.visibility) && item.words.every(word => words.has(word)));
    // A comment that stands alone goes with the member behind it, so that nothing between two members gets lost.
    const { text } = own.file, start = last ? last.end + /^\s*/u.exec(text.slice(last.end))[0].length : member.at;
    entries.push({ member, node: member.node, names: member.name ? [member.name] : [], isStatic, kind, rule: rule < 0 ? RULES.length : rule, at: entries.length, start, end: member.end, isLoose: start < member.at });
  }
  return entries;
}
const isStaticBlock = ({ tokens }, member) => tokens.find(token => token.start >= member.start)?.value === 'static';

/** What has to stand before an entry, because the class is filled from the top: the fields it reads, and what was written before it. */
function needsOf(own, entries) {
  const { file } = own, isFilled = item => item.kind === 'field' || item.kind === 'initializer', needs = new Map(), names = new Set(entries.filter(item => item.kind === 'field').flatMap(item => item.names));
  for (const item of entries) {
    if (!isFilled(item)) continue;
    const words = new Set(M.namesIn(file, item.node.start, item.node.end).filter(one => !one.isCall).map(one => one.name)), list = [];
    for (const other of entries) {
      if (other === item || !isFilled(other) || other.isStatic !== item.isStatic || other.at > item.at) continue;
      const reads = other.names.some(name => words.has(name) && !item.names.includes(name)), isRead = other.kind === 'initializer' && M.namesIn(file, other.node.start, other.node.end).some(one => item.names.includes(one.name) || words.has(one.name) && names.has(one.name));
      if (reads || isRead || item.kind === 'initializer' && other.kind === 'initializer') list.push(other);
    }
    needs.set(item, list);
  }
  return needs;
}
/** The entries in their new order. */
function arranged(own, entries) {
  const needs = needsOf(own, entries), wanted = [...entries].sort((a, b) => a.rule - b.rule || a.at - b.at), order = [], placed = new Set();
  // One that has to wait comes right after what it waits for.
  const isReady = item => (needs.get(item) ?? []).every(other => placed.has(other));
  const put = item => { if (placed.has(item)) return; order.push(item); placed.add(item); for (const other of wanted) if (waiting.has(other) && isReady(other)) { waiting.delete(other); put(other); } }, waiting = new Set();
  for (const item of wanted) if (isReady(item)) put(item); else waiting.add(item);
  for (const item of waiting) put(item);
  // A setter stands behind its getter.
  for (const item of [...order]) {
    const { member } = item, property = member.kind === 'method' && !member.parameters.length && /^(?:get|is)(\p{Lu}.*)$/u.exec(member.name)?.[1]; if (!property) continue;
    const setter = order.find(other => other.member.kind === 'method' && other.member.name === `set${capital(property)}` && other.member.parameters.length === 1 && other.isStatic === item.isStatic); if (!setter) continue;
    order.splice(order.indexOf(setter), 1); order.splice(order.indexOf(item) + 1, 0, setter);
  }
  return order;
}

/** A class with its members in order. from, to: only the members that stand in there. */
function arrangedClass(text, path, range) {
  const own = M.classNamed(text, path), all = own ? entriesOf(own) : [], entries = range ? all.filter(item => item.start < range[1] && item.end > range[0]) : all;
  if (entries.length < 2 || entries.some((item, index) => index && item.at !== entries[index - 1].at + 1)) return text;
  const order = arranged(own, entries); if (order.every((item, index) => item === entries[index])) return text;
  const eol = M.eolOf(text), { start } = entries[0], { end } = entries.at(-1), indent = /[^\n]*$/u.exec(text.slice(0, start))[0].replace(/\S[\s\S]*$/u, '');
  // What stays in its place keeps the lines before it. Behind something else fields stand line by line; a method, a class and a comment that stands
  // alone get an empty line before them.
  const gap = (before, item) => before.at === item.at - 1 && order[item.at] === item ? text.slice(before.end, item.start) : `${before.kind === 'field' && item.kind === 'field' && !item.isLoose ? eol : eol + eol}${indent}`;
  const made = order.map((item, index) => `${index ? gap(order[index - 1], item) : ''}${text.slice(item.start, item.end)}`).join('');
  return text.slice(0, start) + made + text.slice(end);
}
/** The whole file, inner classes first. range: only the members in a selection. */
function rearranged(text, range) {
  const file = M.source(text), paths = file.parts.filter(node => node.type === 'type' && node.body && ['class', 'interface', 'enum', 'record', '@interface'].includes(node.word)).map(node => {
    const names = []; for (let at = node; at; at = at.parent) if (at.type === 'type') names.unshift(text.slice(...at.name)); else if (at.type !== 'class-body') return undefined;
    return names.join('.');
  }).filter(Boolean).sort((a, b) => b.split('.').length - a.split('.').length);
  let now = text, [from, to] = range ?? [];
  for (const path of paths) {
    const next = arrangedClass(now, path, range && [from, to]);
    if (range) to += next.length - now.length; now = next;
  }
  return now;
}
/** The edits that put a file in order. */
const rearrangeEdits = (text, range) => { const after = rearranged(text, range); return after === text ? [] : smallChange(text, after).edits; };

module.exports = { RULES, rearrangeEdits, rearranged };
