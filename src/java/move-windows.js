'use strict';

// Move, Safe Delete and Refactor This of the desktop build (docs/desktop-03210-class-refactorings.md).

const fs = require('node:fs/promises');
const path = require('node:path');
const M = require('./class-members');
const R = require('./class-refactorings');
const { idOf } = require('./class-windows');
const { deletionOf, placeAt } = require('./command-completion');
const { javaPackageName, javaPackages, javaSourceRoot } = require('./copy-class');
const { changed, declarationAt } = require('./introduce');
const { partsAround } = require('./java-syntax');
const { canNest, identity, makeInnerClass, targetProblem } = require('./make-inner-class');
const { moveInnerUpper } = require('./move-inner-upper');
const { moveInstanceMethod } = require('./move-method-window');
const { CHANGED, Hint } = require('./refactoring-flows');
const { offsetAt, pointAt } = require('./usage-target');

const VISIBILITY = [{ id: 'escalate', label: 'Escalate' }, { id: 'as-is', label: 'As is' }, { id: 'private', label: 'Private' }, { id: 'package', label: 'Package local' }, { id: 'protected', label: 'Protected' }, { id: 'public', label: 'Public' }];
const isJavaFile = uri => /\.java$/iu.test(uri.path), RANK = { private: 0, package: 1, protected: 2, public: 3 };
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const inRange = (item, offset) => item.start <= offset && offset < (item.stop ?? item.end);

/**
 * Static members in another class. source: the class after the names in what moves were completed; target: the other class.
 * visibility: 'escalate' for as much as is needed, 'as-is' or a word. needed: how far each must be seen then.
 */
function staticsInto(own, target, { members, visibility, needed, siblings, options }) {
  const conflicts = [], indent = target.indent + M.stepOf(target, options), eol = M.eolOf(target.file.text), isSame = own.file === target.file;
  const texts = members.map(item => {
    const wanted = visibility === 'as-is' ? undefined : visibility === 'escalate' ? RANK[needed(item)] > RANK[item.visibility] ? needed(item) : undefined : visibility;
    return { kind: item.kind, text: M.memberText(own, item, { indent, eol, visibility: target.isInterface ? '' : wanted === undefined ? undefined : wanted === 'package' ? '' : wanted, drop: target.isInterface && item.kind === 'field' ? ['static', 'final'] : [] }) };
  });
  const { add, conflicts: names } = isSame ? { add: [], conflicts: [] } : M.importsFor(own, members.map(item => [item.start, item.stop]), { file: target.file, siblings, moved: new Set(members.map(item => item.name)) });
  for (const word of names) conflicts.push(`'${word}' means another type in '${target.name}'.`);
  return { edits: [...M.insertions(target, texts, options), ...M.importEdits(target.file, add.filter(item => item.name !== target.fullName))], conflicts };
}

function createMoveWindows(tools, shown, classes, { usages, withoutParameter }) {
  const { vscode, place, ask, preview, pointOf, references, request, symbol, write } = tools, { agreed, joined, renamedOwners, start, typesIn, under, finish, readFor } = classes;

  /** The class of the project with a full name. */
  async function classByName(session, name) {
    if (!name || !javaPackageName(name)) return;
    const parts = name.split('.').filter(Boolean), read = readFor(session);
    for (let count = parts.length; count > 0; count--) {
      const file = parts.slice(0, count).join('/'), inner = parts.slice(count - 1).join('.');
      const files = await vscode.workspace.findFiles(`**/${file}.java`, '**/{node_modules,target,build,out,bin,.git}/**', 21);
      if (files.length > 20) return;
      let match;
      for (const uri of files) {
        const source = await read(uri).catch(() => undefined), type = source && source.package === parts.slice(0, count - 1).join('.') && M.classNamed(source.text, inner, source);
        if (!type) continue;
        if (match) return; // More than one module declares this qualified name.
        match = { uri, type };
      }
      if (match) return match;
    }
    return undefined;
  }

  async function moveStatic(session, here) {
    const { at, own, file } = session, read = readFor(session), list = M.shownMembers(own).filter(item => item.isStatic && item.node && item.kind !== 'interface' || item.kind === 'interface'), siblings = await typesIn(path.dirname(at.uri.fsPath));
    const answer = await ask({ title: 'Move Static Members', width: 573, preview: true, focus: 'to', foot: { id: 'open', label: 'Open in editor' }, items: [{ kind: 'field', id: 'from', label: 'Move members from:', value: own.fullName, fixed: true },
      { kind: 'field', id: 'to', label: 'To (fully qualified name):', value: '', names: [...siblings].filter(name => name !== own.name).map(name => [file.package, name].filter(Boolean).join('.')), more: true, chooseClass: true },
      { kind: 'row', items: [{ kind: 'group', title: 'Members to be moved (static only)', width: 402, items: [{ kind: 'members', id: 'members', height: 164, rows: list.map(item => ({ id: idOf(item), icon: `symbol-${item.kind}`, visibility: item.visibility, label: item.label, isStatic: true, on: item === here })) }] },
        { kind: 'group', title: 'Visibility', items: [{ kind: 'radio', id: 'visibility', value: 'escalate', options: VISIBILITY }] }] }] }, async values => {
      const name = values.to.trim(), found = name && name !== own.fullName ? await classByName(session, name) : undefined;
      return { block: !found || !values.members.on.length, error: !name || found ? undefined : name === own.fullName ? 'The members are in this class already.' : `There is no class '${name}' in this project.` };
    });
    if (!answer) return;
    const { values } = answer, target = await classByName(session, values.to.trim());
    if (!target || target.type.fullName === own.fullName) throw new Hint(`Choose a unique destination class other than '${own.fullName}'.`);
    const members = list.filter(item => values.members.on.includes(idOf(item))), conflicts = [], id = at.uri.toString(), isMoved = offset => members.some(item => inRange(item, offset));
    for (const item of members) if (target.type.members.some(other => other.kind === item.kind && other.name === item.name && (item.kind !== 'method' || other.parameters.map(one => M.simpleName(one.type)).join() === item.parameters.map(one => M.simpleName(one.type)).join()))) conflicts.push(`'${target.type.name}' already has '${item.name}'.`);
    if (target.type.isInterface) for (const item of members) if (item.kind === 'field' && !item.isFinal) conflicts.push(`The field '${item.name}' can't stand in an interface.`);
    const uses = await renamedOwners(session, own, members, target.type.fullName, { conflicts, isHere: (uri, offset) => uri.toString() === id && isMoved(offset) || uri.toString() === target.uri.toString() && inRange(target.type, offset) });
    const mine = uses.find(item => item.uri.toString() === id)?.edits ?? [], inside = mine.filter(edit => isMoved(edit.start)), outside = mine.filter(edit => !isMoved(edit.start));
    // What stays behind is named with its class from now on.
    const staying = new Map();
    for (const item of members) for (const other of M.membersUsed(own, item)) {
      if (members.includes(other)) continue;
      if (!other.isStatic) { conflicts.push(`'${item.name}' uses '${other.name}', which belongs to an object of '${own.name}'.`); continue; }
      staying.set(other, [...staying.get(other) ?? [], item]);
      if (['class', 'interface'].includes(other.kind)) continue;
      const hidden = M.localsIn(file, item.start, item.stop);
      for (const name of M.namesIn(file, item.start, item.stop)) if (name.name === other.name && !name.isOwn && !hidden.has(name.name) && name.isCall === (other.kind === 'method')) inside.push({ start: name.start, end: name.start, text: `${own.name}.` });
    }
    const inPackage = file.package === target.type.file.package, raised = [...staying.keys()].filter(item => RANK[item.visibility] < (inPackage ? 1 : 3));
    const text = changed(at.text, inside), isSameFile = target.uri.toString() === id, after = M.source(text), own2 = M.classNamed(text, own.path, after), moved = members.map(item => own2.members[own.members.indexOf(item)]);
    const usedOutside = new Map(); for (const item of members) { let need = 'private'; for (const { uri, range } of await references(at.uri, at.text, item.nameAt[0])) { const other = isJavaFile(uri) && await read(uri), offset = other && offsetAt(other.text, range.start); if (other && !(uri.toString() === id && isMoved(offset) || uri.toString() === target.uri.toString() && inRange(target.type, offset))) need = other.package !== target.type.file.package ? 'public' : RANK[need] < 1 ? 'package' : need; } usedOutside.set(item.name, need); }
    const made = staticsInto(own2, isSameFile ? { ...target.type } : target.type, { members: moved, visibility: values.visibility, needed: item => usedOutside.get(item.name) ?? 'private', siblings, options: at.options });
    conflicts.push(...made.conflicts);
    if (!await agreed([...new Set(conflicts)])) return;
    const raise = raised.flatMap(item => { const from = item.start, to = item.typeAt ?? item.node.start, next = M.headWords(at.text, item, { visibility: inPackage ? '' : 'public' }); return next === at.text.slice(from, to) ? [] : [{ start: from, end: to, text: next }]; });
    const needsOwn = staying.size && !inPackage ? M.importEdits(target.type.file, [{ name: own.fullName, isStatic: false }]) : [];
    const plan = { resources: [], files: joined([{ uri: at.uri, text: at.text, edits: [...M.removals(own, members), ...outside, ...raise] }, { uri: target.uri, text: target.type.file.text, edits: [...made.edits, ...needsOwn] }, ...uses.filter(item => item.uri.toString() !== id).map(item => ({ uri: item.uri, text: item.file.text, edits: item.edits }))]) };
    const places = [];
    if (answer.action === 'preview') for (const item of members) places.push(...(await references(at.uri, at.text, item.nameAt[0])).filter(one => !(one.uri.toString() === id && isMoved(offsetAt(at.text, one.range.start)))));
    await finish(answer, plan, 'Move Static Members', { caption: members.length === 1 ? 'Member to be moved' : 'Members to be moved', name: members[0].label, detail: `to ${target.type.fullName}`, also: members.slice(1).map(item => ({ name: item.label })), icon: 'symbol-method', heading: 'References to be changed', places: await shown(places, 'method') });
    if (values.open && answer.action !== 'preview') await vscode.window.showTextDocument(target.uri, { preview: false });
  }

  async function destination(session, value) {
    const name = value.trim(), found = name && name !== session.own.fullName ? await classByName(session, name) : undefined;
    return { found, error: targetProblem(session, found) };
  }

  // Project F6 keeps its existing directory list and package move. Bind the
  // nested alternative to the selected file before showing that dialog.
  async function nesting(uri, text, sourceRoot, current, refresh) {
    const { workspace } = vscode, root = workspace.getWorkspaceFolder(uri)?.uri.fsPath;
    if (!root || !workspace.isTrusted) return;
    const before = text.replace(/^\uFEFF/u, ''), name = path.basename(uri.fsPath, '.java');
    const own = M.classNamed(before, name), file = own?.file;
    const open = workspace.textDocuments.find(document => !document.isClosed && document.uri.toString() === uri.toString());
    if (!own || javaSourceRoot(uri.fsPath, file.package) !== sourceRoot || !canNest({ at: { uri, document: open ?? {} }, own, file })) return;
    const stamp = await identity(workspace, root, uri, before).catch(() => undefined);
    if (!stamp) return;
    return tools.command('move', async answer => {
      if (!await current() || await identity(workspace, root, uri, before) !== stamp) throw new Hint(CHANGED);
      const document = await workspace.openTextDocument(uri);
      if (document.languageId !== 'java' || document.getText() !== before || document.isDirty || document.uri.toString() !== uri.toString()) throw new Hint(CHANGED);
      const options = vscode.window.visibleTextEditors?.find(editor => editor.document === document)?.options ?? {};
      const session = { at: { document, uri, version: document.version, text: before, options }, file, own };
      const { found, error } = await destination(session, answer.values.inner);
      if (error) throw new Hint(error);
      return makeInnerClass(tools, session, found, answer, { usages, shown, selection: { current, refresh, stamp } });
    });
  }

  async function moveClass(session) {
    const { at, own, file } = session, root = javaSourceRoot(at.uri.fsPath, file.package), name = path.basename(at.uri.fsPath), folder = path.dirname(at.uri.fsPath), workspace = vscode.workspace.getWorkspaceFolder(at.uri);
    if (!root) throw new Hint('This file doesn\'t stand in the folder of its package.');
    if (`${own.name}.java` !== name) throw new Hint(`'${own.name}' has no file of its own and can't be moved.`);
    const packages = (await javaPackages(root, file.package)).filter(Boolean), shownFolder = target => `[${workspace?.name ?? ''}] …${path.sep}${path.relative(workspace?.uri.fsPath ?? root, target)}`;
    const inner = canNest(session);
    const answer = await ask({ title: 'Move', width: 440, preview: true, focus: 'package', foot: { id: 'open', label: 'Open in editor' }, items: [{ kind: 'label', strong: true, text: `Move ${own.kind === 'class' ? 'class' : own.kind} ${own.fullName}` },
      { kind: 'radio', id: 'target', value: 'package', options: [{ id: 'package', label: 'To package', beside: { kind: 'field', id: 'package', value: file.package, names: packages, more: true, packageRoot: root } }, { id: 'inner', label: 'Make inner class of', off: !inner, beside: { kind: 'field', id: 'inner', value: '', off: !inner, chooseClass: true, more: true } }] },
      { kind: 'row', gap: 10, items: [{ kind: 'check', id: 'comments', label: 'Search in comments and strings', on: true }, { kind: 'check', id: 'texts', label: 'Search for text occurrences', on: true }] },
      { kind: 'list', id: 'folder', label: 'Target destination directory:', value: 'same', options: [{ id: 'same', label: shownFolder(root) }], more: true }] }, async values => {
      if (values.target === 'inner') {
        if (!inner) return { block: true, error: 'Choose a saved top-level class in a file of its own.' };
        const { error } = await destination(session, values.inner);
        return { off: ['package', 'folder'], block: !!error, error: values.inner.trim() ? error : undefined };
      }
      const next = values.package.trim(), target = path.join(root, ...next.split('.').filter(Boolean)), wrong = next && !javaPackageName(next) ? `'${next}' can't be a package.` : next !== file.package && (await typesIn(target)).has(own.name) ? `'${next}' already has a class '${own.name}'.` : undefined;
      return { off: ['inner'], error: wrong, block: !!wrong || next === file.package };
    });
    if (!answer) return;
    const { values } = answer, next = values.package.trim();
    if (values.target === 'inner') {
      if (!inner) throw new Hint(CHANGED);
      const { found, error } = await destination(session, values.inner);
      if (error) throw new Hint(error);
      return makeInnerClass(tools, session, found, answer, { usages, shown });
    }
    if (next === file.package || !javaPackageName(next)) throw new Hint('Choose a different Java package.');
    const uri = vscode.Uri.file(path.join(root, ...next.split('.').filter(Boolean), name)), full = [next, own.name].filter(Boolean).join('.');
    const { places, uses, hidden } = await usesOf(session), siblings = await typesIn(folder), made = R.moveFile(file, { toPackage: next, uses, siblings, taken: await typesIn(path.dirname(uri.fsPath)), hidden });
    if (!await agreed(made.conflicts)) return;
    const plan = { files: joined([{ uri: at.uri, text: at.text, edits: made.edits }, ...made.files.map(item => ({ uri: vscode.Uri.parse(item.uri), text: item.file.text, edits: item.edits }))]), resources: [{ kind: 'rename', oldUri: at.uri.toString(), newUri: uri.toString() }] };
    const words = (values.comments || values.texts) && file.package ? await usages.words(own.fullName, at.uri, { comments: values.comments, texts: values.texts }) : [];
    for (const item of words) {
      const id = item.uri.toString(); let found = plan.files.find(other => other.uri.toString() === id);
      if (!found) plan.files.push(found = { uri: item.uri, before: await tools.read(item.uri), edits: [] });
      const start = offsetAt(found.before, item.range.start), end = offsetAt(found.before, item.range.end);
      if (!found.edits.some(one => one.start < end && start < one.end)) found.edits.push({ start, end, text: full });
    }
    const label = 'Move';
    const apply = async left => { await write(plan, { left, label }); if (values.open) await vscode.window.showTextDocument(uri, { preview: false }); };
    if (answer.action !== 'preview' && !words.length) return apply([]);
    return preview({ caption: `Class to be moved to ${next || 'the default package'}`, name: own.name, detail: file.package && `of ${file.package}`, icon: 'symbol-class', heading: 'References to be changed', places: [...await shown(places, 'type'), ...words.map(item => pointOf(item, undefined, true))] }, apply);
  }

  /** Where the types of a file are named outside of it, and what would be out of sight in another package. */
  async function usesOf({ at, file, ...session }) {
    const read = readFor({ at, file, ...session }), id = at.uri.toString(), places = [], uses = [], hidden = [];
    for (const node of file.parts.filter(item => item.type === 'type' && !item.parent)) {
      const type = M.classNamed(at.text, at.text.slice(...node.name), file), outside = (await references(at.uri, at.text, node.name[0])).filter(item => item.uri.toString() !== id);
      for (const item of outside) { places.push(item); if (!isJavaFile(item.uri)) continue; const other = await read(item.uri); uses.push({ uri: item.uri.toString(), file: other, offset: offsetAt(other.text, item.range.start), name: type.name }); }
      if (type.visibility !== 'public' && outside.length) hidden.push(`'${type.name}' isn't public and can only be used in its own package.`);
      for (const member of type.members.filter(item => item.visibility === 'package' && item.nameAt)) {
        const user = (await references(at.uri, at.text, member.nameAt[0])).find(item => item.uri.toString() !== id); if (user) hidden.push(`'${member.name}' isn't public and is used in line ${user.range.start.line + 1} of ${path.basename(user.uri.fsPath)}.`);
      }
    }
    return { places, uses, hidden };
  }

  async function move() {
    const session = start(), { at, own } = session, here = under(own, at.caret), isNested = own.path.includes('.') && at.caret < own.node.body.start;
    if (isNested) {
      const outer = M.classNamed(at.text, own.path.slice(0, own.path.lastIndexOf('.')), session.file), item = outer?.members.find(one => one.node === own.node);
      if (own.kind === 'class' && item && !item.isStatic) return moveInnerUpper(tools, session, { usages, shown, receiver: outer });
      const answer = await ask({ title: 'Select Refactoring', width: 283, ok: 'OK', items: [{ kind: 'radio', id: 'what', label: 'What would you like to do?', value: 'upper', options: [{ id: 'upper', label: `Move inner class ${own.name} to upper level` }, { id: 'other', label: `Move inner class ${own.name} to another class` }] }] });
      if (!answer) return undefined;
      if (answer.values.what === 'upper') return own.modifiers.includes('static') && own.kind === 'class'
        ? moveInnerUpper(tools, session, { usages, shown }) : tools.execute('rocketbrain.java.moveInnerClass');
      if (!item?.isStatic) throw new Hint('Only a static inner class can be moved to another class.');
      return moveStatic({ ...session, own: outer }, item);
    }
    if (here?.isStatic && at.caret >= here.start && (here.kind !== 'class' && here.kind !== 'interface')) return moveStatic(session, here);
    if (here?.kind === 'method' && at.caret >= here.start && at.caret <= here.nameAt[1]) return moveInstanceMethod(tools, session, here, classByName);
    const top = M.classAt(at.text, at.caret, { ...session.file, parts: session.file.parts }), own_ = own.path.includes('.') ? M.classNamed(at.text, own.path.split('.')[0], session.file) : top;
    return moveClass({ ...session, own: own_ });
  }

  // ----- Safe Delete

  /** What stands at the caret and can go away: its name, where it is named and the edit that takes it out. */
  async function doomed(at) {
    const found = await symbol(at).catch(() => undefined);
    if (!found || found.target.isLibrary) throw new Hint('Put the caret on a class, a method, a field or a variable of this project.');
    const { target, text, uri, offset } = found, file = M.source(text), own = M.classAt(text, offset, file), isType = ['class', 'interface', 'enum', 'record', 'annotation'].includes(target.kind);
    if (isType) {
      const type = file.parts.filter(node => node.type === 'type').map(node => M.classNamed(text, pathOf(file, node), file)).find(item => item?.node.name[0] === offset); if (!type) throw new Hint('This type can\'t be deleted here.');
      const tops = file.parts.filter(node => node.type === 'type' && !node.parent), isAlone = !type.path.includes('.') && tops.length === 1;
      return { ...found, kind: type.kind, name: type.name, range: [type.at, type.end], isFile: isAlone, edits: isAlone ? undefined : [M.removal(text, type.at, type.end)] };
    }
    const member = own?.members.find(item => item.nameAt?.[0] === offset);
    if (member) return { ...found, kind: member.kind, name: member.kind === 'method' || member.kind === 'constructor' ? `${member.name}(${member.parameters.map(item => item.type).join(', ')})` : member.name, range: [member.start, member.stop], edits: M.removals(own, [member]), member };
    // A constant of an enum is no member with an end of its own: it goes with its comma, as with Delete element.
    const constant = file.parts.find(node => node.type === 'constant' && node.name[0] === offset);
    if (constant) {
      const there = placeAt(text, constant.name[1]); if (!there) throw new Hint('This constant can\'t be deleted.');
      const [start, end, comma] = deletionOf(text, there); return { ...found, kind: 'enum constant', name: target.name, range: [constant.start, constant.end], edits: [...comma ? [{ start: comma[0], end: comma[1], text: '' }] : [], { start, end, text: '' }], member: { kind: 'field', isStatic: true, visibility: 'public' } };
    }
    if (target.kind === 'parameter') {
      const method = file.parts.find(node => node.type === 'method' && node.name?.[0] === target.method); if (!method) throw new Hint('This parameter can\'t be deleted.');
      const declaration = declarationAt(text, offset);
      return { ...found, kind: 'parameter', name: target.name, range: [declaration?.start ?? offset, declaration?.end ?? offset + target.name.length], plan: () => withoutParameter(found, at.options) };
    }
    const declaration = declarationAt(text, offset), list = declaration && partsAround(file.parts, offset).find(node => node.start <= declaration.start && /;\s*$/u.test(text.slice(node.start, node.end)));
    if (!declaration || declaration.name?.[0] !== offset || !list) throw new Hint('This variable can\'t be deleted.');
    const value = text.slice(declaration.name[1], declaration.end), isEffect = /\(|\+\+|--/u.test(value);
    return { ...found, kind: 'variable', name: target.name, range: [declaration.start, declaration.end], edits: [isEffect && /^\s*=\s*/u.test(value) ? { start: declaration.start, end: declaration.name[1] + /^\s*=\s*/u.exec(value)[0].length, text: '' } : M.removal(text, declaration.start, declaration.end)] };
  }
  const pathOf = (file, node) => { const names = []; for (let at = node; at; at = at.parent) if (at.type === 'type') names.unshift(file.text.slice(...at.name)); return names.join('.'); };

  async function safeDelete() {
    const at = place(), item = await doomed(at), saved = tools.settings().safeDelete ?? {}, title = 'Safe Delete';
    const answer = await ask({ title, width: 449, ok: 'OK', focus: 'ok', items: [{ kind: 'label', text: `Search for usages and delete ${item.kind} "${item.name}"?` }, { kind: 'row', gap: 10, items: [{ kind: 'check', id: 'comments', label: 'Search in comments and strings', on: saved.comments === true }, { kind: 'check', id: 'texts', label: 'Search for text occurrences', on: saved.texts !== false }] }] });
    if (!answer) return;
    await tools.keep('safeDelete', answer.values);
    const id = item.uri.toString(), plain = item.name.replace(/\(.*$/u, ''), isInside = (uri, range) => uri.toString() === id && item.range[0] <= offsetAt(item.text, range.start) && offsetAt(item.text, range.start) < item.range[1];
    const places = (await references(item.uri, item.text, item.offset)).filter(one => !isInside(one.uri, one.range)), words = answer.values.comments || answer.values.texts ? (await usages.words(plain, item.uri, answer.values)).filter(one => !isInside(one.uri, one.range)) : [];
    const below = item.member && ['method'].includes(item.member.kind) && !item.member.isStatic && item.member.visibility !== 'private' ? (await tools.java.navigationLocations('implementation', { textDocument: { uri: id }, position: pointAt(item.text, item.offset) }).catch(() => [])).filter(one => one.uri !== id || offsetAt(item.text, one.range.start) !== item.offset).map(one => ({ uri: vscode.Uri.parse(one.uri), range: one.range })) : [];
    const plan = item.plan ? await item.plan() : item.isFile ? { files: [], resources: [], deleted: [item.uri] } : { files: [{ uri: item.uri, before: item.text, after: changed(item.text, item.edits), edits: item.edits }], resources: [] }, apply = () => write(plan, { label: title });
    const count = places.length + below.length; if (!count && !words.length) return apply();
    const all = [...places, ...below], next = await ask({ title: 'Usages Detected', width: 449, ok: 'View Usages', preview: 'Delete Anyway', items: [{ kind: 'label', text: count ? `${capital(item.kind)} "${item.name}" has ${count} ${count === 1 ? 'usage that is' : 'usages that are'} not safe to delete.` : `${item.kind} "${item.name}" isn't used in code, but its name stands in ${words.length} other ${words.length === 1 ? 'place' : 'places'}.` }] });
    if (!next) return;
    if (next.action === 'preview') return apply();
    await preview({ caption: `${capital(item.kind)} to be deleted`, name: item.name, detail: item.target.detail, icon: item.member ? `symbol-${item.member.kind === 'constructor' ? 'method' : item.member.kind}` : 'symbol-class', heading: 'Usages that are not safe to delete', button: 'Delete Anyway', places: [...await shown(all, item.member?.kind === 'field' ? 'field' : item.member ? 'method' : 'type'), ...words.map(one => pointOf(one, undefined, true))] }, apply);
  }

  return { classByName, move, nesting, safeDelete };
}

module.exports = { createMoveWindows, staticsInto };
