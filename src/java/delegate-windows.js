'use strict';

// The windows of Extract Delegate and Replace Inheritance with Delegation, and what they ask the Java engine
// (docs/desktop-03260-object-refactorings.md).

const path = require('node:path');
const M = require('./class-members');
const D = require('./delegate-refactorings');
const { typeNameProblem } = require('./class-refactorings');
const { languageRelease } = require('./editor-statements-vscode');
const { isName, valueNames } = require('./introduce');
const { objectNames } = require('./method-refactorings');
const { Hint } = require('./refactoring-flows');

const VISIBILITY = [{ id: 'escalate', label: 'Escalate' }, { id: 'as-is', label: 'As is' }, { id: 'private', label: 'Private' }, { id: 'package', label: 'Package local' }, { id: 'protected', label: 'Protected' }, { id: 'public', label: 'Public' }];

function createDelegateWindows(tools, shown, classes, methods, { newClass, tidy, listed }) {
  const { ask, java } = tools, { agreed, start, chosen, finish, rows, readFor, typesIn } = classes, { below, fromAbove, meaningOf, overriding, placesOf } = methods;

  /** The places that name a member, without the one that declares it. */
  async function usesOf(session, member) {
    const { at } = session, list = member.nameAt ? await placesOf(session, { uri: at.uri, text: at.text, offset: member.nameAt[0] }) : [];
    // The engine counts a getter as a use of its field.
    return list.filter(item => item.file.text.startsWith(member.name, item.offset) && !(item.file === session.file && item.offset === member.nameAt[0]));
  }
  async function extractDelegate() {
    const session = start(['class'], 'Only members of a class can go into a class of their own.'), { at, own, file } = session; own.uri = at.uri.toString(); session.read = readFor(session);
    const list = M.shownMembers(own).filter(item => item.kind !== 'implements' && !item.isAbstract); if (!list.length) throw new Hint(`'${own.name}' has nothing that could go into another class.`);
    const target = await newClass(session), taken = new Set(own.members.filter(item => ['class', 'interface'].includes(item.kind)).map(item => item.name));
    const problem = async values => {
      const name = values.name.trim(); if (!chosen(own, values.members, list).members.length) return 'Choose the members that should go.';
      return values.nested ? typeNameProblem(name) ?? (taken.has(name) ? `'${own.name}' already has a class '${name}'.` : undefined) : target.problem(name, values.package.trim());
    };
    const answer = await ask({ title: 'Extract Delegate', width: 573, preview: true, focus: 'name', items: [{ kind: 'label', text: `Extract delegate from ${own.fullName}`, strong: true }, { kind: 'field', id: 'name', label: 'Name for new class:', value: '', beside: 162 }, { kind: 'check', id: 'nested', label: 'Create nested class', indent: 169 }, ...target.items({ beside: 162 }),
      { kind: 'row', items: [{ kind: 'group', title: 'Members to Extract', width: 402, items: [{ kind: 'members', id: 'members', height: 201, second: 'As Enum', rows: rows(own, undefined, () => ({ secondOff: true, on: false })).filter((_, index) => list.includes(M.shownMembers(own)[index])) }, { kind: 'check', id: 'accessors', label: 'Generate accessors' }] },
        { kind: 'group', title: 'Visibility', items: [{ kind: 'radio', id: 'visibility', value: 'escalate', options: VISIBILITY }] }] }] }, async values => { const error = await problem(values); return { error, block: !!error, off: values.nested || !target.root ? ['package', ...values.nested ? ['folder'] : []] : [] }; });
    if (!answer) return; const { values } = answer, wrong = await problem(values); if (wrong) throw new Hint(wrong);
    const picked = chosen(own, values.members, list).members, members = own.members.filter(item => picked.includes(item)), uses = new Map(), bound = new Set(), overridden = new Set(), inherited = new Set(), heirs = await below(session);
    for (const member of members) {
      uses.set(member, await usesOf(session, member)); const { open } = objectNames(own, member); for (const item of (await fromAbove({ ...session, member }, open)).inherited) inherited.add(item.start);
      if (member.kind !== 'method' || member.isStatic || member.visibility === 'private') continue;
      if (overriding(heirs, member).length) { overridden.add(member); bound.add(member); } else if (member.isOverriding || await tools.baseOf({ uri: at.uri, text: at.text, offset: member.nameAt[0] })) bound.add(member);
    }
    const name = values.name.trim(), toPackage = values.nested ? file.package : values.package.trim(), made = D.extractDelegate(own, { members, name, toPackage, isNested: values.nested, visibility: values.visibility, accessors: values.accessors, uses, bound, overridden, inherited, siblings: target.siblings, release: languageRelease(java, at.uri.fsPath), options: at.options });
    if (!await agreed(made.conflicts)) return;
    await finish(answer, { files: tidy(listed(made.files)), resources: [], created: made.created === undefined ? [] : [{ uri: target.uriOf(name, toPackage), text: made.created }] }, 'Extract Delegate', { caption: 'Class that hands members over', name: own.name, detail: own.file.package, icon: 'symbol-class' });
  }

  /** What a name behind extends or implements stands for. */
  async function typeAt(session, uri, file, item) {
    const bare = item.text.replace(/<[\s\S]*$/u, '').trimEnd(), found = await meaningOf(session, uri, file.text, item.start + bare.lastIndexOf('.') + 1); if (!found?.isType) return undefined;
    // What stands beside a class of a library isn't known: every type without an import is taken for a neighbour.
    return { uri: found.uri, own: found.type, isLibrary: found.uri.scheme !== 'file', siblings: found.uri.scheme === 'file' ? await typesIn(path.dirname(found.uri.fsPath)) : { has: name => /^\p{Lu}.*\p{Ll}/u.test(name) } };
  }
  async function chainOf(session, own, uri) {
    const list = []; let now = { uri, own };
    while (now.own.head.extends?.items.length && list.length < 30) { const next = await typeAt(session, now.uri, now.own.file, now.own.head.extends.items[0]); if (!next || next.own.fullName === 'java.lang.Object' || list.some(item => item.own.fullName === next.own.fullName)) break; list.push(next); now = next; }
    return list;
  }
  /** The methods of an interface and of those above it. */
  async function methodsOf(session, uri, file, item, seen = new Set()) {
    const found = await typeAt(session, uri, file, item); if (!found || seen.has(found.own.fullName)) return []; seen.add(found.own.fullName);
    const above = []; for (const next of found.own.head.extends?.items ?? []) above.push(...await methodsOf(session, found.uri, found.own.file, next, seen)); return [...found.own.members.filter(one => one.kind === 'method' && !one.isStatic), ...above];
  }
  const same = (a, b) => a.name === b.name && a.parameters.length === b.parameters.length;
  async function delegation() {
    const session = start(['class'], 'Only a class can keep an object instead of extending its class.'), { at, own, file } = session; own.uri = at.uri.toString(); session.read = readFor(session);
    const [given] = own.head.extends?.items ?? []; if (!given) throw new Hint(`'${own.name}' doesn't extend a class.`);
    const chain = await chainOf(session, own, at.uri); if (!chain.length) throw new Hint(`The class '${given.text}' can't be found.`);
    const [{ own: base }] = chain, seen = [], table = chain.flatMap((item, index) => {
      const shown_ = M.shownMembers(item.own), lines = rows(item.own); return shown_.flatMap((member, at_) => {
        if (member.kind !== 'implements' && (member.kind !== 'method' || member.isStatic || member.visibility === 'private' || seen.some(other => same(other, member))) || index && member.kind === 'implements') return []; if (member.kind === 'method') seen.push(member);
        return [{ ...item, member, row: { ...lines[at_], id: `${index} ${lines[at_].id}`, on: false } }];
      });
    });
    const hasInner = D.replacing(own, chain).length > 0 || base.isAbstract, taken = new Set(own.members.map(item => item.name)), free = list => list.filter(name => !taken.has(name)), fields = free(valueNames('', given.text.replace(/<[\s\S]*$/u, ''))), inners = free([`My${base.name}`]);
    const problem = values => {
      const name = values.field.trim(), inner = values.inner?.trim(); if (!isName(name)) return name ? `'${name}' can't be a name in Java.` : 'A name is missing.';
      if (own.members.some(item => item.kind === 'field' && item.name === name)) return `'${own.name}' already has a field '${name}'.`;
      return hasInner ? typeNameProblem(inner) ?? (own.members.some(item => ['class', 'interface'].includes(item.kind) && item.name === inner) ? `'${own.name}' already has a class '${inner}'.` : undefined) : undefined;
    };
    const answer = await ask({ title: 'Replace Inheritance With Delegation', width: 446, preview: true, focus: 'field', items: [{ kind: 'list', id: 'base', label: 'Replace with delegation inheritance from:', value: base.fullName, options: [{ id: base.fullName, label: base.fullName }] }, { kind: 'field', id: 'field', label: 'Field name:', value: fields[0] ?? '', names: fields, beside: 96 },
      ...hasInner ? [{ kind: 'field', id: 'inner', label: 'Inner class name:', value: inners[0] ?? '', names: inners, beside: 100 }] : [], { kind: 'group', title: 'Delegate members', items: [{ kind: 'members', id: 'members', height: 168, rows: table.map(item => item.row) }, { kind: 'check', id: 'getter', label: 'Generate getter for delegated component', indent: 10 }] }] },
    values => { const error = problem(values); return { error, block: !!error }; });
    if (!answer) return; const { values } = answer, wrong = problem(values); if (wrong) throw new Hint(wrong);
    const picked = table.filter(item => values.members.on.includes(item.row.id)), heads = picked.filter(item => item.member.kind === 'implements').map(item => ({ ...item, item: item.member.item })), members = picked.filter(item => item.member.kind === 'method'), inherited = new Set(), still = new Set(), conflicts = [];
    for (const member of own.members) { const { open } = objectNames(own, member); for (const item of (await fromAbove({ ...session, member }, open)).inherited) inherited.add(item.start); }
    for (const [uri, from, item] of [...(own.head.implements?.items ?? []).map(one => [at.uri, file, one]), ...heads.map(one => [one.uri, one.own.file, one.item])]) for (const method of await methodsOf(session, uri, from, item)) {
      for (const member of own.members) if (member.kind === 'method' && same(member, method)) still.add(member);
      if (method.isAbstract && ![...own.members.filter(one => one.kind === 'method'), ...members.map(one => one.member)].some(one => same(one, method))) conflicts.push(`'${method.name}' of '${item.text}' is no longer there. Choose it to be handed on.`);
    }
    const heirs = (await below(session)).map(item => item.type.name), uses = await placesOf(session, { uri: at.uri, text: at.text, offset: own.node.name[0] });
    const made = D.replaceInheritance(own, { chain, inherited, members, heads, field: values.field.trim(), inner: values.inner?.trim(), still, uses, getter: values.getter, heirs, options: at.options });
    if (!await agreed([...new Set([...conflicts, ...made.conflicts])])) return;
    await finish(answer, { files: tidy(listed(made.files)), resources: [] }, 'Replace Inheritance With Delegation', { caption: 'Class that no longer extends another one', name: own.name, detail: file.package, icon: 'symbol-class' });
  }
  return { extractDelegate, delegation };
}

module.exports = { createDelegateWindows };
