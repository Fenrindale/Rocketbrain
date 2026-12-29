'use strict';

// Extract Interface, Extract Superclass, Pull Members Up, Push Members Down, Encapsulate Fields and Move Static Members of the desktop
// build: their windows, what they ask the Java engine, and the change that is written (docs/desktop-03210-class-refactorings.md).

const fs = require('node:fs/promises');
const path = require('node:path');
const M = require('./class-members');
const R = require('./class-refactorings');
const { javaPackageName, javaPackages, javaSourceRoot } = require('./copy-class');
const { changed } = require('./introduce');
const { Hint } = require('./refactoring-flows');
const { declaredAt, offsetAt, pointAt } = require('./usage-target');

const ICONS = { implements: 'symbol-interface', interface: 'symbol-interface', class: 'symbol-class', method: 'symbol-method', field: 'symbol-field' };
const DOCS = { kind: 'radio', id: 'docs', value: 'as-is', options: [{ id: 'as-is', label: 'As is' }, { id: 'copy', label: 'Copy' }, { id: 'move', label: 'Move' }] };
const VISIBLE = [{ id: 'private', label: 'Private' }, { id: 'package', label: 'Package local' }, { id: 'protected', label: 'Protected' }, { id: 'public', label: 'Public' }];
const isJavaFile = uri => /\.java$/iu.test(uri.path), idOf = item => item.kind === 'implements' ? `implements ${item.name}` : `${item.kind} ${item.nameAt[0]}`;
const rowOf = (item, more = {}) => ({ id: idOf(item), icon: ICONS[item.kind], visibility: item.visibility, label: item.label, ...item.isStatic && item.kind !== 'field' ? { isStatic: true } : {}, ...item.isOverriding ? { isOverriding: true } : {}, ...more });
const isHeadless = item => item.kind === 'method' && !item.isStatic;

function createClassWindows(tools, shown) {
  const { vscode, place, ask, preview, pointOf, references, request, settings, keep, write } = tools;

  /** The files that a refactoring reads, each once, so that two classes of one file have the same one. */
  function reader() {
    const files = new Map();
    return async uri => { const id = uri.toString(); if (!files.has(id)) files.set(id, M.source(await tools.read(uri))); return files.get(id); };
  }
  function start(kinds, message) {
    const at = place(), file = M.source(at.text), own = M.classAt(at.text, at.caret, file);
    if (!own) throw new Hint('There is no class at the caret.');
    if (kinds && !kinds.includes(own.kind)) throw new Hint(message);
    return { at, file, own, read: async uri => uri.toString() === at.uri.toString() ? file : undefined };
  }
  const readFor = at => { const read = reader(); return async (uri, file) => uri.toString() === at.at.uri.toString() ? at.file : file ?? read(uri); };
  const typesIn = async folder => new Set((await fs.readdir(folder).catch(() => [])).flatMap(name => /^([\p{L}_$][\p{L}\p{N}_$]*)\.java$/iu.exec(name)?.slice(1) ?? []));
  const under = (own, caret) => own.members.find(item => item.at <= caret && caret <= item.end && item.kind !== 'initializer' && item.kind !== 'constructor');

  /** The types of the project above or below one, near ones first. */
  async function related(session, own, relation, isDeep) {
    const { at } = session, read = readFor(session), point = pointAt(at.text, own.node.name[0]), [first] = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: at.uri.toString() }, position: point }) ?? [];
    const found = [], seen = new Set(), queue = first ? [first] : [];
    while (queue.length && found.length < 200) {
      const item = queue.shift();
      for (const other of await request(`typeHierarchy/${relation}`, { item }) ?? []) {
        const uri = vscode.Uri.parse(other.uri), key = `${other.uri}#${other.selectionRange?.start.line}:${other.selectionRange?.start.character}`;
        if (seen.has(key)) continue; seen.add(key);
        if (uri.scheme !== 'file' || !isJavaFile(uri) || !vscode.workspace.getWorkspaceFolder(uri)) continue;
        const file = await read(uri).catch(() => undefined), type = file && M.classAt(file.text, offsetAt(file.text, other.selectionRange.start), file);
        if (type) found.push({ uri, type });
        if (isDeep) queue.push(other);
      }
      if (!isDeep) break;
    }
    return found;
  }
  /** Says what would no longer fit together and asks whether to go on. */
  async function agreed(conflicts) {
    if (!conflicts.length) return true;
    const answer = await vscode.window.showWarningMessage('Problems Detected', { modal: true, detail: conflicts.slice(0, 12).join('\n') + (conflicts.length > 12 ? `\nand ${conflicts.length - 12} more` : '') }, 'Continue');
    return answer === 'Continue';
  }
  const fileOf = (uri, text, edits) => ({ uri, before: text, after: changed(text, edits), edits });
  /** Writes a change, or shows first which places it touches. */
  async function finish(answer, plan, label, view) {
    if (answer.action !== 'preview') return write(plan, { label });
    const places = view.places ?? plan.files.flatMap(file => file.edits.map(edit => pointOf({ uri: file.uri, range: { start: pointAt(file.before, edit.start), end: pointAt(file.before, edit.end) } })));
    return preview({ heading: 'Places to be changed', ...view, places }, left => write(view.without ? view.without(left) : plan, { label }));
  }

  /** The places that name members through a class that no longer has them. */
  async function renamedOwners(session, own, members, next, { skip = () => false, conflicts, isHere = () => false }) {
    const { at } = session, read = readFor(session), files = new Map(), simple = next.slice(next.lastIndexOf('.') + 1), nextPackage = next.slice(0, Math.max(0, next.lastIndexOf('.')));
    for (const member of members) {
      for (const { uri, range } of await references(at.uri, at.text, member.nameAt[0])) {
        if (!isJavaFile(uri)) continue;
        const file = await read(uri), offset = offsetAt(file.text, range.start), { tokens, text } = file, index = tokens.findIndex(token => token.start === offset);
        if (index < 0 || skip(uri, offset)) continue;
        const list = files.get(uri.toString()) ?? files.set(uri.toString(), { uri, file, edits: [], needs: false }).get(uri.toString());
        const isQualified = tokens[index - 1]?.value === '.' || tokens[index - 1]?.value === '::';
        if (!isQualified) {
          if (!isHere(uri, offset) && !M.importsOf(file).some(item => item.isStatic && item.simple === member.name)) { list.edits.push({ start: offset, end: offset, text: `${simple}.` }); list.needs = true; }
          continue;
        }
        let first = index - 2; while (tokens[first - 1]?.value === '.' && /^[\p{L}_$]/u.test(tokens[first - 2]?.value ?? '')) first -= 2;
        const owner = text.slice(tokens[first].start, tokens[index - 1].start), isImport = M.importsOf(file).some(item => item.start <= offset && offset < item.end);
        // Inside of the class itself the name alone says enough.
        if (tokens[index - 1].value === '.' && !isImport && isHere(uri, offset) && [own.fullName, own.path, own.name].includes(owner.replace(/\s/gu, ''))) { list.edits.push({ start: tokens[first].start, end: offset, text: '' }); continue; }
        if (owner.replace(/\s/gu, '') === own.fullName && own.fullName !== own.name || isImport) list.edits.push({ start: tokens[first].start, end: tokens[index - 1].start, text: next });
        else if (owner.replace(/\s/gu, '') === own.path || owner === own.name) { list.edits.push({ start: tokens[first].start, end: tokens[index - 1].start, text: simple }); list.needs = true; }
        else conflicts.push(`'${member.name}' is used through '${owner}' in line ${text.slice(0, offset).split('\n').length} of ${path.basename(uri.fsPath)}.`);
      }
    }
    return [...files.values()].filter(item => item.edits.length).map(item => ({ ...item, edits: [...item.edits, ...item.needs && item.file.package !== nextPackage && nextPackage ? M.importEdits(item.file, [{ name: next, isStatic: false }]) : []] }));
  }
  /** One list of files from several: the edits of the same file come together. */
  function joined(lists) {
    const files = new Map();
    for (const { uri, text, edits } of lists) { const id = uri.toString(), file = files.get(id) ?? files.set(id, { uri, text, edits: [] }).get(id); file.edits.push(...edits); }
    return [...files.values()].filter(file => file.edits.length).map(file => fileOf(file.uri, file.text, R.merged(file.edits)));
  }
  /**
   * The members that don't fit what is chosen: those a chosen one needs and, going down, those that need a chosen one.
   * They are shown from the first change on, as in the original.
   */
  function signsFor(own, { isDown = false, isOpen = () => false } = {}) {
    let first, isChanged = false;
    return value => {
      const now = JSON.stringify([value.on, value.second]), { members, second } = chosen(own, value), signs = {}, goes = members.filter(item => item.node && !second.has(item) && !isOpen(item)); first ??= now; if (now !== first) isChanged = true;
      if (!isChanged) return signs;
      if (isDown) for (const item of own.members) if (!members.includes(item)) { const used = M.membersUsed(own, item).find(other => goes.includes(other)); if (used) signs[idOf2(item)] = { sign: 'error', note: `Uses '${used.name}'` }; }
      for (const item of goes) for (const other of M.membersUsed(own, item)) if (!members.includes(other)) signs[idOf2(other)] ??= { sign: other.isStatic ? 'warning' : 'error', note: `Used by '${item.name}'` };
      return signs;
    };
  }
  const idOf2 = item => item.nameAt ? idOf(item) : '';
  const rows = (own, caret, more = () => ({})) => { const here = under(own, caret); return M.shownMembers(own).map(item => rowOf(item, { on: item === here, ...more(item) })); };
  const chosen = (own, value, list = M.shownMembers(own)) => ({ members: list.filter(item => value.on.includes(idOf(item))), second: new Set(list.filter(item => value.second?.includes(idOf(item)))) });

  async function extract(kind) {
    const isInterface = kind === 'interface', title = isInterface ? 'Extract Interface' : 'Extract Superclass', word = isInterface ? 'interface' : 'superclass';
    const session = start(isInterface ? ['class', 'interface', 'enum', 'record'] : ['class'], 'A superclass can only be made for a class.'), { at, own, file } = session, folder = path.dirname(at.uri.fsPath), root = javaSourceRoot(at.uri.fsPath, file.package), siblings = await typesIn(folder);
    if (!isInterface && own.modifiers.includes('static') === false && own.node.parent && own.node.parent.parent?.word === 'class' && own.members.some(() => true) && !own.isInterface && own.path.includes('.')) throw new Hint('An inner class can\'t get a superclass in a file of its own.');
    const packages = root ? await javaPackages(root, file.package) : [file.package], problem = async values => {
      const name = values.name.trim(), next = values.package.trim(), target = root && path.join(root, ...next.split('.').filter(Boolean)), taken = next === file.package ? siblings : target ? await typesIn(target) : new Set();
      return next && !javaPackageName(next) ? `'${next}' can't be a package.` : R.typeNameProblem(name, taken);
    };
    const signs = signsFor(own, { isOpen: item => isInterface && isHeadless(item) });
    const answer = await ask({ title, width: isInterface ? 530 : 582, preview: true, focus: 'name', items: [{ kind: 'field', id: 'from', label: `Extract ${word} from:`, value: own.fullName, fixed: true },
      { kind: 'radio', id: 'mode', value: 'extract', row: true, options: [{ id: 'extract', label: `Extract ${word}` }, { id: 'rename', label: `Rename original class and use ${word} where possible`, off: true }] },
      { kind: 'field', id: 'name', label: `${isInterface ? 'Interface' : 'Superclass'} name:`, value: own.name }, { kind: 'field', id: 'package', label: `Package for new ${word}:`, value: file.package, names: packages.filter(Boolean), more: true, off: !root, packageRoot: root },
      { kind: 'list', id: 'folder', label: 'Target destination directory:', value: 'same', options: [{ id: 'same', label: 'Leave in same source root' }], more: true },
      { kind: 'row', items: [{ kind: 'group', title: `Members To Form ${isInterface ? 'Interface' : 'Superclass'}`, width: 402, items: [{ kind: 'members', id: 'members', height: isInterface ? 224 : 308, second: 'Make Abstract', rows: rows(own, -1, item => isHeadless(item) ? { second: isInterface || item.isAbstract, secondOff: isInterface || item.isAbstract } : {})
        .filter((row, index) => !isInterface || M.shownMembers(own, { isConstant: true }).some(item => idOf(item) === row.id)) }] }, { kind: 'group', title: 'JavaDoc', items: [DOCS] }] }] }, async values => { const wrong = await problem(values), isOwn = values.name.trim() === own.name; return { error: isOwn ? undefined : wrong, block: !!wrong, signs: signs(values.members) }; });
    if (!answer) return;
    const { values } = answer, name = values.name.trim(), toPackage = values.package.trim(), { members, second } = chosen(own, values.members), created = path.join(root ?? folder, ...root ? toPackage.split('.').filter(Boolean) : [], `${name}.java`);
    const parent = !isInterface && own.head.extends ? (await related(session, own, 'supertypes', false)).find(item => !item.type.isInterface) : undefined;
    const made = R.extractType(own, { kind, name, toPackage, isParentAbstract: parent?.type.isAbstract ?? true, members, abstracts: isInterface ? new Set() : second, docs: values.docs, siblings, options: at.options }), next = [toPackage, name].filter(Boolean).join('.');
    const uses = made.apart.length ? await renamedOwners(session, own, made.apart, next, { conflicts: made.conflicts, skip: (uri, offset) => uri.toString() === at.uri.toString() && members.some(item => item.node && !(isHeadless(item) && isInterface) && item.start <= offset && offset < item.stop),
      isHere: (uri, offset) => !isInterface && uri.toString() === at.uri.toString() && own.start <= offset && offset < own.end }) : [];
    if (!await agreed(made.conflicts)) return;
    const plan = { files: joined([{ uri: at.uri, text: at.text, edits: made.edits }, ...uses.map(item => ({ uri: item.uri, text: item.file.text, edits: item.edits }))]), resources: [], created: [{ uri: vscode.Uri.file(created), text: made.created }] };
    await finish(answer, plan, title, { caption: `${isInterface ? 'Interface' : 'Superclass'} to be extracted`, name, detail: toPackage ? `of ${toPackage}` : undefined, icon: isInterface ? 'symbol-interface' : 'symbol-class' });
  }

  async function pullUp() {
    const session = start(), { at, own } = session, targets = await related(session, own, 'supertypes', true);
    if (!targets.length) throw new Hint(`'${own.name}' has no superclass or interface in this project.`);
    const pick = M.shownMembers(own); if (!pick.length) throw new Hint(`'${own.name}' has no members that can be moved.`);
    const signs = signsFor(own, { isOpen: item => item.isAbstract });
    const answer = await ask({ title: 'Pull Members Up', width: 582, preview: true, focus: 'ok', items: [{ kind: 'list', id: 'target', label: `Pull up members of ${own.fullName} to:`, value: '0', options: targets.map(({ type }, index) => ({ id: String(index), label: type.fullName })) },
      { kind: 'row', items: [{ kind: 'group', title: 'Members to be pulled up', width: 402, items: [{ kind: 'members', id: 'members', height: Math.min(308, 28 * pick.length + 30), second: 'Make Abstract', rows: rows(own, at.caret, item => isHeadless(item) ? { second: item.isAbstract, secondOff: item.isAbstract } : {}) }] }, { kind: 'group', title: 'JavaDoc for abstracts', items: [DOCS] }] }] },
    values => ({ block: !values.members.on.length, off: values.members.second.length || targets[Number(values.target)]?.type.isInterface ? [] : ['docs'], signs: signs(values.members) }));
    if (!answer) return;
    const target = targets[Number(answer.values.target)], { members, second } = chosen(own, answer.values.members), made = R.pullUp(own, target.type, { members, abstracts: second, docs: answer.values.docs, siblings: await typesIn(path.dirname(at.uri.fsPath)), options: at.options });
    if (!await agreed(made.conflicts)) return;
    await finish(answer, { files: joined([{ uri: at.uri, text: at.text, edits: made.edits }, { uri: target.uri, text: target.type.file.text, edits: made.there }]), resources: [] }, 'Pull Members Up', { caption: 'Members to be pulled up', name: own.name, detail: `to ${target.type.fullName}`, icon: 'symbol-class' });
  }

  async function pushDown() {
    const session = start(['class', 'interface'], 'Only members of a class or an interface can be pushed down.'), { at, own } = session, targets = await related(session, own, 'subtypes', false);
    if (!targets.length) throw new Hint(`'${own.name}' has no subclass in this project.`);
    const pick = M.shownMembers(own); if (!pick.length) throw new Hint(`'${own.name}' has no members that can be moved.`);
    const signs = signsFor(own, { isDown: true });
    const answer = await ask({ title: 'Push Members Down', width: 582, preview: true, focus: 'ok', items: [{ kind: 'label', text: `Push members from ${own.fullName} down` }, { kind: 'row', items: [{ kind: 'group', title: 'Members to Be Pushed Down', width: 402, items: [{ kind: 'members', id: 'members', height: Math.min(308, 28 * pick.length + 30), second: 'Keep abstract',
      rows: rows(own, at.caret, item => isHeadless(item) ? { second: item.isAbstract, secondOff: item.isAbstract } : {}) }] }, { kind: 'group', title: 'JavaDoc for abstracts', items: [DOCS] }] }] },
    values => ({ block: !values.members.on.length, signs: signs(values.members) }));
    if (!answer) return;
    const { members, second } = chosen(own, answer.values.members), made = R.pushDown(own, targets.map(item => item.type), { members, keeps: second, docs: answer.values.docs, siblings: await typesIn(path.dirname(at.uri.fsPath)), options: at.options });
    // A class of which a method stays open can't be made any more.
    if (second.size && !own.isAbstract) for (const { uri, range } of await references(at.uri, at.text, own.node.name[0])) {
      const file = isJavaFile(uri) && await readFor(session)(uri), index = file ? file.tokens.findIndex(token => token.start === offsetAt(file.text, range.start)) : -1;
      if (index > 0 && file.tokens[index - 1].value === 'new') { made.conflicts.push(`'${own.name}' becomes abstract, but line ${range.start.line + 1} of ${path.basename(uri.fsPath)} makes an object of it.`); break; }
    }
    // Other files that use what is moved through this class.
    for (const item of members) if (item.node && !second.has(item)) for (const { uri, range } of await references(at.uri, at.text, item.nameAt[0])) {
      const isOwn = uri.toString() === at.uri.toString() && own.start <= offsetAt(at.text, range.start) && offsetAt(at.text, range.start) < own.end, isBelow = targets.some(({ uri: other, type }) => { const offset = offsetAt(type.file.text, range.start); return other.toString() === uri.toString() && type.start <= offset && offset < type.end; });
      if (!isOwn && !isBelow) { made.conflicts.push(`'${item.name}' is used in line ${range.start.line + 1} of ${path.basename(uri.fsPath)}.`); break; }
    }
    if (!await agreed([...new Set(made.conflicts)])) return;
    await finish(answer, { files: joined([{ uri: at.uri, text: at.text, edits: made.edits }, ...targets.map((item, index) => ({ uri: item.uri, text: item.type.file.text, edits: made.places[index] }))]), resources: [] }, 'Push Members Down', { caption: 'Members to be pushed down', name: own.name, detail: `to ${targets.length} ${targets.length === 1 ? 'class' : 'classes'}`, icon: 'symbol-class' });
  }

  async function encapsulate() {
    const session = start(['class', 'enum'], 'Only fields of a class can get a getter and a setter.'), { at, own } = session, fields = own.members.filter(item => item.kind === 'field'), here = under(own, at.caret), read = readFor(session);
    if (!fields.length) throw new Hint(`'${own.name}' has no fields.`);
    const saved = settings().encapsulate ?? {};
    const answer = await ask({ title: `Encapsulate Fields - ${own.fullName}`, width: 592, preview: true, items: [{ kind: 'group', title: 'Fields to Encapsulate', items: [{ kind: 'accessors', id: 'fields', height: Math.min(224, 28 * fields.length + 30), rows: fields.map(item => rowOf(item, { on: item === here, getter: R.getterName(item), setter: R.setterName(item), setterOff: item.isFinal })) }] },
      { kind: 'group', title: 'Encapsulate', items: [{ kind: 'check', id: 'get', label: 'Get access', on: saved.get !== false }, { kind: 'check', id: 'set', label: 'Set access', on: saved.set !== false }, { kind: 'check', id: 'always', label: 'Use accessors even when field is accessible', on: saved.always !== false }] },
      { kind: 'row', items: [{ kind: 'group', title: 'Encapsulated Fields\' Visibility', width: 278, items: [{ kind: 'radio', id: 'field', value: saved.field ?? 'private', options: [...VISIBLE.slice(0, 3), { id: 'as-is', label: 'As is' }] }] }, { kind: 'group', title: 'Accessors\' Visibility', items: [{ kind: 'radio', id: 'method', value: saved.method ?? 'public', options: [VISIBLE[3], VISIBLE[2], VISIBLE[1], VISIBLE[0]] }] }] }] },
    values => {
      const on = values.fields.filter(item => item.on), wrong = on.flatMap(item => [values.get && item.getter, values.set && item.setter].filter(Boolean)).find(name => R.typeNameProblem(name));
      return { block: !on.length || !values.get && !values.set || wrong !== undefined, error: wrong === undefined ? undefined : `'${wrong}' can't be a name in Java.` };
    });
    if (!answer) return;
    const { values } = answer, used = new Map(), visibility = values.field;
    await keep('encapsulate', { get: values.get, set: values.set, always: values.always, field: values.field, method: values.method });
    const list = values.fields.filter(item => item.on).map(item => ({ member: fields.find(field => idOf(field) === item.id), getter: item.getter.trim(), setter: item.setter.trim() }));
    const top = [...own.file.parts.filter(node => node.type === 'type' && !node.parent)].find(node => node.start <= own.node.start && own.end <= node.end) ?? own.node;
    for (const { member } of list) {
      const near = { private: 0, package: 1, protected: 1, public: 2 }[visibility === 'as-is' ? member.visibility : visibility], places = [];
      for (const { uri, range } of await references(at.uri, at.text, member.nameAt[0])) {
        if (!isJavaFile(uri)) continue;
        const file = await read(uri), offset = offsetAt(file.text, range.start), isOwn = uri.toString() === at.uri.toString();
        if (isOwn && offset === member.nameAt[0]) continue;
        const isNear = reach => reach === 2 || isOwn && top.start <= offset && offset < top.end || reach === 1 && file.package === own.file.package;
        places.push({ uri: uri.toString(), file, offset, range, isInside: isNear(near), isSeen: isNear({ private: 0, package: 1, protected: 1, public: 2 }[values.method]) });
      }
      used.set(member, places);
    }
    const build = (left = []) => {
      const isLeft = item => left.some(other => other.uri === item.uri && other.line === item.range.start.line + 1 && other.column === item.range.start.character + 1);
      const made = R.encapsulate(own, { fields: list, get: values.get, set: values.set, useAlways: values.always, fieldVisibility: visibility, methodVisibility: values.method, usages: member => used.get(member).filter(item => !isLeft(item)), options: at.options });
      return { conflicts: made.conflicts, plan: { files: joined([{ uri: at.uri, text: at.text, edits: made.edits }, ...made.files.map(item => ({ uri: vscode.Uri.parse(item.uri), text: item.file.text, edits: item.edits }))]), resources: [] } };
    };
    const { conflicts, plan } = build();
    if (!await agreed(conflicts)) return;
    const places = list.flatMap(({ member }) => used.get(member)).filter(item => values.always || !item.isInside).map(item => ({ uri: vscode.Uri.parse(item.uri), range: item.range }));
    await finish(answer, plan, 'Encapsulate Fields', { caption: list.length === 1 ? 'Field to encapsulate' : 'Fields to encapsulate', name: list[0].member.name, detail: `of ${own.fullName}`, also: list.slice(1).map(({ member }) => ({ name: member.name, detail: `of ${own.fullName}` })), icon: 'symbol-field', heading: 'References to be changed', places: await shown(places, 'field'), without: left => build(left).plan });
  }

  return { extractInterface: () => extract('interface'), extractSuperclass: () => extract('superclass'), pullUp, pushDown, encapsulate, agreed, joined, related, renamedOwners, start, typesIn, under, rows, chosen, finish, readFor };
}

module.exports = { createClassWindows, idOf };
