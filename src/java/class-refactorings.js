'use strict';

// What the refactorings of a class change (docs/desktop-03210-class-refactorings.md): Extract Interface, Extract Superclass, Pull
// Members Up, Push Members Down and Encapsulate Fields. Text only. Every plan also says what would no longer fit together.

const M = require('./class-members');
const { isName } = require('./introduce');

const OF_OBJECT = new Set(['toString', 'equals', 'hashCode', 'clone', 'finalize']);
const quoted = item => `'${item.name}'`, capital = text => /^\p{Ll}\p{Lu}/u.test(text) ? text : text.slice(0, 1).toUpperCase() + text.slice(1);
const same = (a, b) => a.kind === b.kind && a.name === b.name && (a.kind !== 'method' || a.parameters.length === b.parameters.length && a.parameters.every((item, index) => M.simpleName(item.type) === M.simpleName(b.parameters[index].type)));
const isType = member => ['class', 'interface'].includes(member.kind);

/** The type parameters of a class one by one: {name, text}. */
function typeParameters(own) {
  const inner = own.head.generics.slice(1, -1), found = []; let depth = 0, from = 0;
  for (let index = 0; index <= inner.length; index++) {
    const sign = inner[index];
    if (sign === '<' || sign === '(') depth++; else if (sign === '>' || sign === ')') depth--;
    else if ((sign === ',' || sign === undefined) && !depth) { const text = inner.slice(from, index).trim(); from = index + 1; if (text) found.push({ text, name: /[\p{L}_$][\p{L}\p{N}_$]*/u.exec(text.replace(/@[\p{L}_$][\p{L}\p{N}_$.]*\s*/gu, ''))?.[0] }); }
  }
  return found;
}
/** The type parameters that some text needs, with those that their own bounds name. */
function usedParameters(own, texts) {
  const all = typeParameters(own), used = new Set(), names = text => new Set(text.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []); let queue = texts;
  while (queue.length) { const words = new Set(queue.flatMap(text => [...names(text)])); queue = []; for (const item of all) if (words.has(item.name) && !used.has(item)) { used.add(item); queue.push(item.text.slice(item.text.indexOf(item.name) + item.name.length)); } }
  return all.filter(item => used.has(item));
}
/** The head of a method in the file: from its type to the end of what it throws. */
const signatureOf = (own, member) => [member.typeAt, member.node.body?.start ?? member.stop];
/** What a member names in its class and what stays behind. */
const left = (own, members, staying = () => true) => members.flatMap(member => M.membersUsed(own, member).filter(other => !members.includes(other) && staying(other)).map(other => ({ member, other })));
const usedByRest = (own, moved) => new Set(own.members.filter(item => !moved.includes(item)).flatMap(item => M.membersUsed(own, item)).filter(item => moved.includes(item)));
const visible = { private: 0, package: 1, protected: 2, public: 3 };
const atLeast = (member, word) => visible[member.visibility] >= visible[word] ? undefined : word;

/** The edit of the words before a member. */
function headChange(own, member, words) {
  const { text } = own.file, from = member.start, to = member.typeAt ?? member.node.start, next = M.headWords(text, member, words);
  return next === text.slice(from, to) ? [] : [{ start: from, end: to, text: next }];
}
const overrideLine = (own, member) => member.isOverriding ? [] : [{ start: member.start, end: member.start, text: `@Override${M.eolOf(own.file.text)}${/^[ \t]*/u.exec(own.file.text.slice(own.file.text.lastIndexOf('\n', member.start - 1) + 1))[0]}` }];
/** Edits of the same place become one, in the order they were made. */
function merged(edits) {
  const list = [];
  for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = list.at(-1);
    if (last && last.start === last.end && last.start === edit.start) { last.end = edit.end; last.text += edit.text; } else list.push({ ...edit });
  }
  return list;
}
/** A member left as a head in its class: "abstract int twice(int value);". */
function emptied(own, member) {
  const { text } = own.file;
  if (!member.node.body) return [];
  const before = /\s*$/u.exec(text.slice(0, member.node.body.start))[0].length;
  return [{ start: member.node.body.start - before, end: member.node.body.end, text: ';' }];
}

/**
 * A new type above a class.
 * kind: 'interface' or 'superclass'. members: what goes there (shownMembers). abstracts: the methods of them that stay and get only a
 * head above. docs: 'as-is', 'copy' or 'move' for the comments of those. Answers the text of the new file and the edits of the old one.
 * isParentAbstract: whether the class that the old one extends leaves something open. apart: members that are no longer found through the old class: static methods of an interface.
 */
function extractType(own, { kind, name, toPackage, members, abstracts = new Set(), docs = 'as-is', siblings, isParentAbstract = true, options }) {
  const { file } = own, { text } = file, eol = M.eolOf(text), isInterface = kind === 'interface', step = M.stepOf(own, options), conflicts = [], edits = [];
  const heads = members.filter(item => item.kind === 'implements'), own_ = members.filter(item => item.kind !== 'implements'), isHead = item => item.kind === 'method' && !item.isStatic && (isInterface || abstracts.has(item) || item.isAbstract);
  const moved = own_.filter(item => !isHead(item) || item.isAbstract), kept = own_.filter(item => isHead(item) && !item.isAbstract), goes = moved.filter(item => !(isInterface && own.isInterface === false && isHead(item)));
  const parent = !isInterface ? own.head.extends?.items[0] : undefined, inPackage = toPackage === file.package;
  const still = usedByRest(own, goes);

  for (const item of own_) if (item.kind === 'field' && isInterface && !(item.isStatic && item.isFinal && item.value !== undefined)) conflicts.push(`The field ${quoted(item)} can't stand in an interface.`);
  for (const { member, other } of left(own, goes.filter(item => !isHead(item)), other => !kept.includes(other))) conflicts.push(`${quoted(member)} uses ${quoted(other)}, which stays in '${own.name}'.`);
  for (const item of goes) if (item.kind === 'field' && item.isFinal && item.value === undefined) conflicts.push(`The field ${quoted(item)} gets its value in a constructor of '${own.name}'.`);
  if (parent && own.members.some(item => item.kind === 'constructor' && /^\{\s*super\s*\((?!\s*\))/u.test(text.slice(item.node.body?.start ?? item.stop)))) conflicts.push(`The constructors of '${own.name}' hand values to '${parent.text}', and '${name}' has no constructor that takes them.`);

  const overrides = item => !!parent || heads.length > 0 && item.isOverriding || OF_OBJECT.has(item.name), indent = step;
  const ranges = [], texts = own_.map(item => {
    const onlyHead = isHead(item), withDoc = !onlyHead || item.isAbstract && goes.includes(item) || docs !== 'as-is', drop = [];
    if (item.isOverriding && (onlyHead && isInterface ? !heads.length : !overrides(item))) drop.push('@Override');
    ranges.push(onlyHead ? signatureOf(own, item) : [item.start, item.stop]);
    if (onlyHead) ranges.push([item.start, item.typeAt]);
    if (isInterface) return { kind: item.kind, text: M.memberText(own, item, { indent, visibility: '', drop: [...drop, 'abstract', ...item.kind === 'field' ? ['static', 'final'] : isType(item) ? ['static'] : []], isAbstract: onlyHead, withDoc }) };
    const visibility = onlyHead && item.visibility === 'private' ? 'protected' : still.has(item) ? atLeast(item, inPackage ? item.visibility === 'private' ? 'protected' : 'private' : 'protected') : undefined;
    return { kind: item.kind, text: M.memberText(own, item, { indent, visibility, drop, add: onlyHead && !item.modifiers.includes('abstract') ? ['abstract'] : [], isAbstract: onlyHead, withDoc }) };
  });

  for (const item of heads) ranges.push([item.item.start, item.item.end]);
  if (parent) ranges.push([parent.start, parent.end]);
  const parameters = usedParameters(own, ranges.map(range => text.slice(...range))), args = parameters.length ? `<${parameters.map(item => item.name).join(', ')}>` : '', declared = parameters.length ? `<${parameters.map(item => item.text).join(', ')}>` : '';
  for (const item of parameters) { const at = text.indexOf(item.text, own.head.genericsAt[0]); ranges.push([at, at + item.text.length]); }
  const target = { package: toPackage, text: '', tokens: [] }, { add, conflicts: names } = M.importsFor(own, ranges, { file: target, siblings, moved: new Set(goes.map(item => item.name)) });
  for (const word of names) conflicts.push(`'${word}' has no package and can't be named in '${toPackage || name}'.`);
  const order = { field: 0, method: 1, class: 2, interface: 2 }, inOrder = [...texts].sort((a, b) => order[a.kind] - order[b.kind]);
  const body = inOrder.reduce((now, item, index) => now + (index ? item.kind === 'field' && inOrder[index - 1].kind === 'field' ? eol : `${eol}${eol}` : '') + indent + item.text, '');
  const isAbstract = !isInterface && (own_.some(isHead) || (heads.length > 0 || !!parent && isParentAbstract) && own.members.some(item => item.isOverriding && !OF_OBJECT.has(item.name) && !own_.includes(item))), bases = heads.map(item => item.item.text), over = isInterface ? bases.length ? ` extends ${bases.join(', ')}` : '' : `${parent ? ` extends ${parent.text}` : ''}${bases.length ? ` implements ${bases.join(', ')}` : ''}`;
  const lines = [toPackage && `package ${toPackage};`, add.length && add.sort((a, b) => Number(a.isStatic) - Number(b.isStatic) || (a.name < b.name ? -1 : 1)).map(item => `import ${item.isStatic ? 'static ' : ''}${item.name};`).join(eol), `public ${isAbstract ? 'abstract ' : ''}${isInterface ? 'interface' : 'class'} ${name}${declared}${over} {${eol}${body}${body ? eol : ''}}`];
  const created = `${lines.filter(Boolean).join(`${eol}${eol}`)}${eol}`;

  // The class itself: what went away is gone, what stays as the body of a head is said to be one.
  edits.push(...M.removals(own, goes));
  for (const item of own_) {
    if (goes.includes(item)) continue;
    const doc = docs === 'move' && item.doc && !item.isAbstract ? [{ start: item.doc[0], end: item.start, text: '' }] : [];
    if (item.isAbstract && isInterface && own.isInterface === false) { edits.push(...doc, ...overrideLine(own, item), ...headChange(own, item, { visibility: 'public' })); continue; }
    edits.push(...doc, ...overrideLine(own, item), ...own.isInterface ? [] : headChange(own, item, { visibility: isInterface ? 'public' : item.visibility === 'private' ? 'protected' : undefined }));
  }
  const list = own.isInterface ? 'extends' : 'implements', label = `${name}${args}`;
  edits.push(...M.headRemovals(own, list, heads.map(item => item.item)));
  if (isInterface) {
    const part = own.head[list], all = heads.length && heads.length === part?.items.length;
    // All that stood there went up: the new name takes the place.
    if (all) { const index = edits.findIndex(edit => edit.start <= part.at && edit.end >= part.items.at(-1).end); edits[index] = { ...edits[index], text: ` ${list} ${label}` }; }
    else if (heads.length) { const rest = part.items.findLast(item => !heads.some(head => head.item === item)); edits.push({ start: rest.end, end: rest.end, text: `, ${label}` }); }
    else edits.push(M.headEdit(own, list, label));
  } else if (parent) edits.push({ start: parent.start, end: parent.end, text: label });
  else edits.push(M.headEdit(own, 'extends', label));
  if (!inPackage) edits.push(...M.importEdits(file, [{ name: `${toPackage}.${name}`, isStatic: false }]));
  return { created, edits: cleaned(text, merged(edits)), conflicts: [...new Set(conflicts)], apart: goes.filter(item => isInterface && item.kind === 'method' && item.isStatic || isType(item)) };
}
/** The edits of a file together with the imports that nothing uses after them. */
function cleaned(text, edits) {
  const after = M.changed(text, edits), unused = M.unusedImports(text, after); if (!unused.length) return edits;
  // Imports stand before everything else that was changed, so their places are those of the old text.
  const gone = unused.map(item => after.slice(item.start, item.end)), imports = M.importsOf(M.source(text)), lines = imports.map(item => importLine(text, item)).filter(line => gone.includes(text.slice(line.start, line.end)));
  // A new import is written behind the last one. When that one goes, the new one takes its line.
  const within = line => edits.filter(edit => edit.start === edit.end && edit.start > line.start && edit.start < line.end), taken = new Set(lines.flatMap(within)), isAll = lines.length === imports.length && !taken.size;
  const list = lines.map(line => ({ ...line, text: within(line).map(edit => edit.text.replace(/^\r?\n/u, '') + M.eolOf(text)).join('') })); if (isAll) list.at(-1).end += blankAfter(text, list.at(-1).end);
  const others = edits.filter(edit => !taken.has(edit)); return list.some(item => others.some(edit => edit.start < item.end && item.start < edit.end)) ? edits : merged([...others, ...list]);
}
/** The whole line of an import, and the empty line behind a place. */
const importLine = (text, { start, end }) => ({ start: text.lastIndexOf('\n', start - 1) + 1, end: end + (/^[ \t]*\r?\n/u.exec(text.slice(end))?.[0].length ?? 0), text: '' });
const blankAfter = (text, at) => /^[ \t]*\r?\n/u.exec(text.slice(at))?.[0].length ?? 0;

/** Members put into a class that exists already. files: the edits by the text they belong to. */
function arrive(target, own, texts, ranges, { siblings, moved, conflicts, options }) {
  const { add, conflicts: names } = target.file === own.file ? { add: [], conflicts: [] } : M.importsFor(own, ranges, { file: target.file, siblings, moved });
  for (const word of names) conflicts.push(`'${word}' means another type in '${target.name}'.`);
  return [...M.insertions(target, texts, options), ...M.importEdits(target.file, add)];
}

/**
 * Members moved into a type above their class. abstracts: the methods of which only a head goes up.
 * Answers the edits of both files; when the two types stand in one file, all of them are in edits.
 */
function pullUp(own, target, { members, abstracts = new Set(), docs = 'as-is', siblings, options }) {
  const conflicts = [], heads = members.filter(item => item.kind === 'implements'), list = members.filter(item => item.kind !== 'implements'), toInterface = target.isInterface, { text } = own.file;
  const isHead = item => item.kind === 'method' && !item.isStatic && (toInterface || abstracts.has(item) || item.isAbstract), goes = list.filter(item => !isHead(item) || item.isAbstract), still = usedByRest(own, goes), inPackage = own.file.package === target.file.package;
  for (const item of list) {
    const there = target.members.find(other => same(other, item));
    if (there && !(there.isAbstract && !isHead(item))) conflicts.push(`'${target.name}' already has ${item.kind === 'method' ? 'a method' : isType(item) ? 'a type' : 'a field'} '${item.kind === 'method' ? `${item.name}(${item.parameters.map(one => one.type).join(', ')})` : item.name}'.`);
    if (item.kind === 'field' && toInterface && !(item.isStatic && item.isFinal && item.value !== undefined)) conflicts.push(`The field ${quoted(item)} can't stand in an interface.`);
    if (item.kind === 'field' && item.isFinal && item.value === undefined) conflicts.push(`The field ${quoted(item)} gets its value in a constructor of '${own.name}'.`);
  }
  for (const { member, other } of left(own, goes.filter(item => !isHead(item)), other => !list.includes(other) && !target.members.some(there => there.name === other.name && there.kind === other.kind))) conflicts.push(`${quoted(member)} uses ${quoted(other)}, which stays in '${own.name}'.`);
  const replaced = list.flatMap(item => target.members.filter(other => same(other, item) && other.isAbstract && !isHead(item))), ranges = [];
  const texts = list.map(item => {
    const onlyHead = isHead(item), withDoc = !onlyHead || item.isAbstract || docs !== 'as-is';
    ranges.push(...onlyHead ? [signatureOf(own, item), [item.start, item.typeAt]] : [[item.start, item.stop]]);
    const drop = item.isOverriding && !OF_OBJECT.has(item.name) ? ['@Override'] : [];
    if (toInterface) return { kind: item.kind, text: M.memberText(own, item, { indent: target.indent + M.stepOf(target, options), visibility: '', drop: [...drop, 'abstract', ...item.kind === 'field' ? ['static', 'final'] : isType(item) ? ['static'] : []], isAbstract: onlyHead, withDoc, eol: M.eolOf(target.file.text) }) };
    const visibility = onlyHead && item.visibility === 'private' || still.has(item) && item.visibility === 'private' || !inPackage && item.visibility === 'package' ? 'protected' : undefined;
    return { kind: item.kind, text: M.memberText(own, item, { indent: target.indent + M.stepOf(target, options), visibility, drop, add: onlyHead && !item.modifiers.includes('abstract') ? ['abstract'] : [], isAbstract: onlyHead, withDoc, eol: M.eolOf(target.file.text) }) };
  });
  for (const item of heads) ranges.push([item.item.start, item.item.end]);
  const source = [...M.removals(own, goes), ...M.headRemovals(own, own.isInterface ? 'extends' : 'implements', heads.map(item => item.item)), ...list.filter(item => !goes.includes(item)).flatMap(item => [...docs === 'move' && item.doc ? [{ start: item.doc[0], end: item.start, text: '' }] : [],
    ...overrideLine(own, item), ...headChange(own, item, { visibility: toInterface ? 'public' : item.visibility === 'private' ? 'protected' : undefined })])];
  const there = [...arrive(target, own, texts, ranges, { siblings, moved: new Set(list.map(item => item.name)), conflicts, options }), ...M.removals(target, replaced), ...heads.length ? [headsEdit(target, heads)] : [],
    ...!toInterface && !target.isAbstract && list.some(isHead) ? abstractEdit(target) : []];
  return finished(own, target, source, there, conflicts);
}
const headsEdit = (target, heads) => M.headEdit(target, target.isInterface ? 'extends' : 'implements', heads.map(item => item.item.text).join(', '));
/** The word abstract before a class. */
function abstractEdit(target) {
  const { text } = target.file, from = target.start, to = target.node.start, next = `${text.slice(from, to).replace(/(^|\s)final\s+/u, '$1')}abstract `;
  return [{ start: from, end: to, text: next }];
}
function finished(own, target, source, there, conflicts) {
  const isSameFile = own.file === target.file;
  return { edits: isSameFile ? merged([...source, ...there]) : cleaned(own.file.text, merged(source)), there: isSameFile ? [] : merged(there), conflicts: [...new Set(conflicts)] };
}

/**
 * Members moved into every type right below their class. keeps: the methods of which the head stays as an abstract one.
 * targets: classOf of each with its siblings; each gets its own edits in the order of the targets.
 */
function pushDown(own, targets, { members, keeps = new Set(), docs = 'as-is', siblings, options }) {
  const conflicts = [], heads = members.filter(item => item.kind === 'implements'), list = members.filter(item => item.kind !== 'implements'), { text } = own.file, gone = list.filter(item => !keeps.has(item)), still = usedByRest(own, gone);
  // A member that a class below has already doesn't go there.
  const goesTo = target => list.filter(item => !target.members.some(other => same(other, item)));
  for (const item of still) conflicts.push(`${quoted(item)} is used in '${own.name}'.`);
  if (!targets.length) conflicts.push(`'${own.name}' has no subclass.`);
  const raised = new Set(left(own, list, other => other.visibility === 'private').map(item => item.other));
  const places = targets.map(target => {
    const indent = target.indent + M.stepOf(target, options), eol = M.eolOf(target.file.text);
    const ranges = [...goesTo(target).map(item => [item.start, item.stop]), ...heads.map(item => [item.item.start, item.item.end])], texts = goesTo(target).map(item => {
      const text = M.memberText(own, item, { indent, eol, withDoc: docs !== 'as-is' || !keeps.has(item) }), [comment] = /^(?:\/\*[\s\S]*?\*\/\s*)?/u.exec(text);
      return { kind: item.kind, text: keeps.has(item) && !item.isOverriding ? `${comment}@Override${eol}${indent}${text.slice(comment.length)}` : text };
    });
    // What was said to override the method that went down does so no longer.
    const free = gone.filter(item => item.kind === 'method' && !item.isOverriding && !item.isStatic).flatMap(item => target.members.filter(other => same(other, item) && other.isOverriding && !own.head.extends && !own.head.implements)).flatMap(item => headChange(target, item, { drop: ['@Override'] }));
    for (const item of list) for (const other of target.members) if (same(other, item) && item.kind === 'method' && new RegExp(`\\bsuper\\s*\\.\\s*${item.name}\\s*\\(`, 'u').test(target.file.text.slice(other.start, other.stop))) conflicts.push(`${quoted(item)} in '${target.name}' calls the one of '${own.name}'.`);
    return [...arrive(target, own, texts, ranges, { siblings, moved: new Set(gone.map(item => item.name)), conflicts, options }), ...free, ...heads.length ? [headsEdit(target, heads)] : []];
  });
  const source = [...M.removals(own, gone), ...M.headRemovals(own, own.isInterface ? 'extends' : 'implements', heads.map(item => item.item)), ...[...raised].flatMap(item => headChange(own, item, { visibility: 'protected' })),
    ...list.filter(item => keeps.has(item)).flatMap(item => [...docs === 'move' && item.doc ? [{ start: item.doc[0], end: item.start, text: '' }] : [], ...headChange(own, item, { visibility: item.visibility === 'private' ? 'protected' : undefined, drop: ['synchronized', 'native', 'strictfp', 'final', 'default'], add: own.isInterface ? [] : ['abstract'] }), ...emptied(own, item)]),
    ...!own.isAbstract && list.some(item => keeps.has(item)) ? abstractEdit(own) : []];
  const isHere = target => target.file === own.file;
  const edits = merged([...source, ...targets.flatMap((target, index) => isHere(target) ? places[index] : [])]);
  return { edits: targets.some(isHere) ? edits : cleaned(text, edits), places: targets.map((target, index) => isHere(target) ? [] : merged(places[index])), conflicts: [...new Set(conflicts)] };
}

// ----- Encapsulate Fields

const getterName = field => `${field.type === 'boolean' ? 'is' : 'get'}${capital(field.type === 'boolean' && /^is\p{Lu}/u.test(field.name) ? field.name.slice(2) : field.name)}`;
const setterName = field => `set${capital(field.type === 'boolean' && /^is\p{Lu}/u.test(field.name) ? field.name.slice(2) : field.name)}`;
/** A use of a field: what stands before its name, and how it is read or changed. */
function usageOf(file, offset) {
  const { text, tokens } = file, at = tokens.findIndex(token => token.start === offset); if (at < 0) return undefined;
  let first = at;
  // The whole of what the field is taken from: "a.b(c)[0].field".
  for (;;) {
    if (tokens[first - 1]?.value !== '.') break;
    let before = first - 2;
    while ([')', ']'].includes(tokens[before]?.value)) { const open = tokens[before].value === ')' ? '(' : '[', close = tokens[before].value; let depth = 0; do { if (tokens[before].value === close) depth++; else if (tokens[before].value === open) depth--; before--; } while (depth && before >= 0); }
    if (!/^[\p{L}\p{Nl}_$]/u.test(tokens[before]?.value ?? '')) { before++; }
    if (tokens[before - 1]?.value === 'new') before--;
    first = before;
  }
  const { start } = tokens[first], target = text.slice(start, tokens[at].start), next = tokens[at + 1], previous = tokens[first - 1];
  const isForHead = previous?.value === '(' && tokens[first - 2]?.value === 'for';
  const isStatement = isForHead || previous && [';', '{', '}', ')', 'else', 'do', '->', ':'].includes(previous.value) && !(previous.value === ')' && isCast(tokens, first - 1));
  if (['++', '--'].includes(next?.value)) return { kind: 'step', start, end: next.end, target, sign: next.value[0], isAlone: isStatement && [';', ')'].includes(tokens[at + 2]?.value) };
  if (['++', '--'].includes(previous?.value) && !/^[\p{L}\p{N}_$)\]]/u.test(tokens[first - 2]?.value ?? '')) { const around = tokens[first - 2]; return { kind: 'step', start: previous.start, end: tokens[at].end, target, sign: previous.value[0], isAlone: (!around || [';', '{', '}', ')', 'else', 'do', '->', ':'].includes(around.value)) && [';', ')'].includes(next?.value) }; }
  if (next && /^(?:=|[+\-*/%&|^]=|<<=|>>=|>>>=)$/u.test(next.value)) {
    const value = file.parts.filter(node => node.start === tokens[at + 2]?.start && node.end > node.start && !['type', 'class-body', 'method', 'field', 'block'].includes(node.type)).sort((a, b) => b.end - a.end)[0], end = value ? endOfValue(tokens, at + 2) : undefined;
    return { kind: 'write', start, end, target, sign: next.value === '=' ? '' : next.value.slice(0, -1), value: end && text.slice(tokens[at + 2].start, end), isAlone: isStatement && !!end && [';', ')'].includes(tokens.find(token => token.start >= end)?.value) };
  }
  return { kind: 'read', start, end: tokens[at].end, target };
}
function isCast(tokens, close) { let depth = 0, at = close; do { if (tokens[at].value === ')') depth++; else if (tokens[at].value === '(') depth--; at--; } while (depth && at >= 0); return !['if', 'for', 'while'].includes(tokens[at]?.value); }
/** Where the value of an assignment ends: before the next ; , or ) around it. */
function endOfValue(tokens, at) {
  let depth = 0;
  for (let index = at; index < tokens.length; index++) { const { value } = tokens[index]; if ('([{'.includes(value)) depth++; else if (')]}'.includes(value)) { if (!depth) return tokens[index - 1].end; depth--; } else if (!depth && [';', ','].includes(value)) return tokens[index - 1].end; }
  return undefined;
}
/**
 * Fields behind a getter and a setter. fields: {member, getter, setter}[]. usages: {text, offset, isInside}[] of each field in the order
 * of the files, files: Map of the text of every file. useAlways: the methods are used where the field could be seen too.
 */
function encapsulate(own, { fields, get = true, set = true, useAlways = true, fieldVisibility = 'private', methodVisibility = 'public', usages, options }) {
  const { text } = own.file, eol = M.eolOf(text), indent = own.indent + M.stepOf(own, options), step = M.stepOf(own, options), conflicts = [], added = [], edits = [], files = new Map(), word = value => value === 'package' ? '' : value;
  const isMade = (name, count) => own.members.find(item => item.kind === 'method' && item.name === name && item.parameters.length === count);
  for (const { member, getter, setter } of fields) {
    const visibility = word(methodVisibility), head = `${visibility ? `${visibility} ` : ''}${member.isStatic ? 'static ' : ''}`, own_ = member.isStatic ? own.name : 'this';
    const property = setterName(member).slice(3), given = /^\p{Lu}{2}/u.test(property) ? property : property.slice(0, 1).toLowerCase() + property.slice(1), parameter = isName(given) ? given : member.name;
    const oldGetter = isMade(getter, 0), oldSetter = isMade(setter, 1), withSetter = set && !member.isFinal;
    if (get && !oldGetter) added.push({ kind: 'method', text: `${head}${member.type} ${getter}() {${eol}${indent}${step}return ${member.name};${eol}${indent}}` });
    if (withSetter && !oldSetter) added.push({ kind: 'method', text: `${head}void ${setter}(${member.type} ${parameter}) {${eol}${indent}${step}${parameter === member.name ? `${own_}.` : ''}${member.name} = ${parameter};${eol}${indent}}` });
    if (fieldVisibility !== 'as-is' && member.index === 0) edits.push(...headChange(own, member, { visibility: word(fieldVisibility) }));
    for (const { uri, file, offset, isInside, isSeen = true } of usages(member)) {
      if ([oldGetter, oldSetter].some(item => item && file.text === text && item.start <= offset && offset < item.stop) || isInside && !useAlways) continue;
      const use = usageOf(file, offset), list = files.get(uri) ?? files.set(uri, { uri, file, edits: [] }).get(uri), say = what => conflicts.push(`${quoted(member)} ${what} in line ${file.text.slice(0, offset).split('\n').length} of ${decodeURIComponent(uri.replace(/^.*\//u, ''))}.`);
      if (!use) { say('is used in a way that can\'t be read'); continue; }
      if (!isSeen) say(`can't be reached through ${use.kind === 'read' ? getter : setter}()`);
      const target = use.target.replace(/^this\s*\.\s*$/u, '');
      if (use.kind === 'read') { if (get) list.edits.push({ start: offset, end: offset + member.name.length, text: `${getter}()` }); continue; }
      if (!set) continue;
      if (member.isFinal) continue;
      if (!use.isAlone) { say('is changed inside of a longer expression'); continue; }
      const before = `${target}${get ? `${getter}()` : member.name}`;
      if (use.sign && target && /\(/u.test(target)) { say('is changed through a call that would run twice'); continue; }
      const short = /^(?:byte|short|char)$/u.test(member.type), wrap = value => short ? `(${member.type}) (${value})` : value;
      if (use.kind === 'step') { list.edits.push({ start: use.start, end: use.end, text: `${target}${setter}(${wrap(`${before} ${use.sign} 1`)})` }); continue; }
      const value = /[\s?:=]|->|[+\-*/%&|^<>]/u.test(use.value) && use.sign && !/^[\p{L}\p{N}_$.]*\([^()]*\)$/u.test(use.value) ? `(${use.value})` : use.value;
      list.edits.push({ start: use.start, end: use.end, text: `${target}${setter}(${use.sign ? wrap(`${before} ${use.sign} ${value}`) : value})`, value: [file.text.indexOf(use.value, offset), use] });
    }
  }
  if (added.length) edits.push(...M.insertions(own, added, options));
  // A value that is assigned may read a field that is encapsulated too.
  for (const list of files.values()) list.edits = nestedEdits(list.file.text, list.edits);
  return { edits, files: [...files.values()], conflicts: [...new Set(conflicts)] };
}
/** Edits that stand in the value of another one are made in its text. */
function nestedEdits(text, edits) {
  const order = [...edits].sort((a, b) => a.start - b.start || b.end - a.end), out = [];
  for (const edit of order) {
    const around = out.findLast(item => item.start <= edit.start && edit.end <= item.end && item.value);
    if (!around) { out.push({ ...edit, inner: [] }); continue; }
    around.inner.push(edit);
  }
  return out.map(({ start, end, text: next, value, inner }) => {
    if (!inner.length) return { start, end, text: next };
    const [from, use] = value, list = inner.filter(item => item.start >= from).map(item => ({ start: item.start - from, end: item.end - from, text: item.text })), at = next.lastIndexOf(use.value);
    return { start, end, text: next.slice(0, at) + M.changed(use.value, nestedEdits(use.value, list)) + next.slice(at + use.value.length) };
  });
}

// ----- Move

/**
 * A file that goes to another package. uses: {uri, file, offset, name} of every place that names one of its types outside of it.
 * siblings: the types of the package it leaves; taken: the names of those of the other one. Answers its own edits and those of the others.
 */
function moveFile(file, { toPackage, uses, siblings = new Set(), taken = new Set(), hidden = [] }) {
  const { text, tokens } = file, eol = M.eolOf(text), from = file.package, edits = [], conflicts = [...hidden], full = name => [toPackage, name].filter(Boolean).join('.');
  const at = tokens.findIndex(token => token.value === 'package'), end = tokens.findIndex((token, index) => index > at && token.value === ';'), isHead = at >= 0 && text.slice(tokens[at].end, tokens[end].start).replace(/\s/gu, '') === from;
  if (isHead && toPackage) edits.push({ start: tokens[at + 1].start, end: tokens[end - 1].end, text: toPackage });
  else if (isHead) { const line = importLine(text, { start: tokens[at].start, end: tokens[end].end }); edits.push({ ...line, end: line.end + blankAfter(text, line.end) }); }
  else if (toPackage) edits.push({ start: 0, end: 0, text: `package ${toPackage};${eol}${eol}` });

  // What it names of the package it leaves has to be imported now.
  const imports = M.importsOf(file), own = new Set(file.parts.filter(node => node.type === 'type').map(node => text.slice(...node.name))), body = imports.at(-1)?.end ?? (isHead ? tokens[end].end : 0);
  const names = new Set(M.namesIn(file, body, text.length).map(item => item.name)), needed = [...names].filter(name => siblings.has(name) && !own.has(name) && !imports.some(item => item.simple === name));
  if (from) edits.push(...M.importEdits(file, needed.map(name => ({ name: `${from}.${name}`, isStatic: false })))); else for (const name of needed) conflicts.push(`'${name}' has no package and can't be named in '${toPackage}'.`);
  for (const name of own) if (taken.has(name) && file.parts.some(node => node.type === 'type' && !node.parent && text.slice(...node.name) === name)) conflicts.push(`The package already has a type '${name}'.`);

  const files = new Map();
  for (const { uri, file: other, offset, name } of uses) {
    const list = files.get(uri) ?? files.set(uri, { uri, file: other, edits: [], names: new Set(), places: [] }).get(uri), index = other.tokens.findIndex(token => token.start === offset), there = M.importsOf(other), inside = there.find(item => item.start <= offset && offset < item.end);
    if (index < 0) continue;
    let first = index; while (other.tokens[first - 1]?.value === '.' && isName(other.tokens[first - 2]?.value ?? '')) first -= 2;
    const before = other.text.slice(other.tokens[first].start, offset).replace(/\s/gu, '').replace(/\.$/u, '');
    list.places.push(offset);
    if (first < index) {
      if (before !== from) continue;
      if (inside && !inside.isStatic && other.package === toPackage && inside.simple === name) { const line = importLine(other.text, inside); list.edits.push({ ...line, end: line.end + (there.length === 1 ? blankAfter(other.text, line.end) : 0), offset }); continue; }
      if (!toPackage) { conflicts.push(`'${name}' would have no package and can't be named in '${other.package}'.`); continue; }
      list.edits.push({ start: other.tokens[first].start, end: other.tokens[index - 2].end, text: toPackage, offset });
    } else if (other.package !== toPackage && !there.some(item => item.name === `${from}.${name}` && !item.isStatic)) { if (toPackage) list.names.add(name); else conflicts.push(`'${name}' would have no package and can't be named in '${other.package}'.`); }
  }
  for (const list of files.values()) list.edits.push(...M.importEdits(list.file, [...list.names].map(name => ({ name: full(name), isStatic: false }))));
  return { edits: merged(edits), files: [...files.values()].filter(item => item.edits.length), conflicts: [...new Set(conflicts)] };
}

/** Whether a name can be given to a new type. */
const typeNameProblem = (name, taken = new Set()) => !name ? 'A name is missing.' : !isName(name) ? `'${name}' can't be a name in Java.` : taken.has(name) ? `There is already a type '${name}' in this package.` : undefined;

module.exports = { cleaned, encapsulate, extractType, getterName, merged, moveFile, pullUp, pushDown, setterName, typeNameProblem, typeParameters, usageOf, usedParameters };
