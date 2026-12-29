'use strict';

// The windows of the refactorings that make objects of their own, and what they ask the Java engine
// (docs/desktop-03260-object-refactorings.md).

const path = require('node:path');
const M = require('./class-members');
const O = require('./object-refactorings');
const { cleaned, getterName, merged, setterName, typeNameProblem, typeParameters } = require('./class-refactorings');
const { javaPackageName, javaPackages, javaSourceRoot } = require('./copy-class');
const { languageRelease } = require('./editor-statements-vscode');
const { isName, methodAround, smallChange, splitType, staticNeeds } = require('./introduce');
const { javaFile } = require('./java-syntax');
const { startOfParameter } = require('./method-refactorings');
const { Hint } = require('./refactoring-flows');
const { offsetAt } = require('./usage-target');

const RANK = { private: 0, package: 1, protected: 2, public: 3 };
const VISIBILITY = [{ id: 'private', label: 'private' }, { id: 'protected', label: 'protected' }, { id: 'package', label: 'package local' }, { id: 'public', label: 'public' }];
/** A name that the engine gives to a new method, so that it can be found again. */
const MADE = 'madeByRocketbrain';
const badName = (name, what = 'A name') => name ? isName(name) ? undefined : `'${name}' can't be a name in Java.` : `${what} is missing.`;

function createObjectWindows(tools, shown, classes, methods, { classByName, introduce }) {
  const { vscode, place, ask, symbol, java } = tools, { agreed, joined, typesIn, finish } = classes, { asPlace, familyOf, fromBase, here, isLeft } = methods;

  // ----- Where a new class goes

  /** The fields for the package and the folder of a new class, and what is wrong with what they say. */
  async function newClass({ at, file }) {
    const folder = path.dirname(at.uri.fsPath), root = javaSourceRoot(at.uri.fsPath, file.package), siblings = await typesIn(folder), packages = root ? await javaPackages(root, file.package) : [file.package];
    const folderOf = next => path.join(root ?? folder, ...root ? next.split('.').filter(Boolean) : []);
    return { root, siblings, items: ({ label = 'Package name:', beside } = {}) => [{ kind: 'field', id: 'package', label, value: file.package, names: packages.filter(Boolean), more: true, off: !root, packageRoot: root, ...beside ? { beside } : {} }, { kind: 'list', id: 'folder', label: 'Target destination directory:', value: 'same', options: [{ id: 'same', label: 'Leave in same source root' }], more: true, ...beside ? { beside } : {} }],
      problem: async (name, next) => next && !javaPackageName(next) ? `'${next}' can't be a package.` : typeNameProblem(name, next === file.package ? siblings : root ? await typesIn(folderOf(next)) : new Set()),
      uriOf: (name, next) => vscode.Uri.file(path.join(folderOf(next), `${name}.java`)) };
  }
  /** The files of a change with the edits of each once, and without the imports that nothing uses any more. */
  const tidy = files => joined(files).map(file => { const edits = cleaned(file.before, file.edits); return { ...file, edits, after: M.changed(file.before, edits) }; });
  const listed = files => files.map(item => ({ uri: vscode.Uri.parse(String(item.uri)), text: item.file.text, edits: item.edits }));

  // ----- Introduce Parameter Object

  /** The method whose name or head the caret stands in, or the one that is called there. */
  async function methodHere() {
    const at = place(), message = 'Put the caret on the name of a method.'; let found = await symbol(at).catch(() => undefined);
    if (!['method', 'constructor'].includes(found?.target.kind)) {
      const own = M.classAt(at.text, at.caret), member = own?.members.find(item => ['method', 'constructor'].includes(item.kind) && item.nameAt && item.start <= at.caret && at.caret <= (item.node.body?.start ?? item.stop));
      found = member && await symbol(at, member.nameAt[0]).catch(() => undefined);
    }
    if (!['method', 'constructor'].includes(found?.target.kind)) throw new Hint(message);
    if (found.target.isLibrary) throw new Hint('This method belongs to a library and can\'t be changed.');
    return { at, found };
  }
  async function parameterObject() {
    const { at: from, found: first } = await methodHere(); let session = here(from, first);
    if (!session.member || session.own.kind === 'record' && session.member.kind === 'constructor') throw new Hint('The parameters of this method can\'t be put into an object.');
    if (!session.member.parameters.length) throw new Hint('The method has no parameters.');
    const found = session.member.kind === 'method' ? await fromBase(first, 'This method overrides one of a library and can\'t be changed.') : first; if (!found) return;
    if (found !== first) session = here(from, found);
    const { at, own, member, file } = session, family = await familyOf(session), target = await newClass(session), release = languageRelease(java, at.uri.fsPath);
    const declarations = family.declarations.map(item => { const type = M.classAt(item.file.text, item.offset, item.file); return { uri: item.uri, file: item.file, own: type, member: type?.members.find(one => one.nameAt?.[0] === item.offset) }; }), lost = declarations.filter(item => !item.member);
    const readable = declarations.filter(item => item.member), written = new Set(readable.flatMap(item => [...O.writtenParameters(item)])), parameters = member.parameters.map((item, index) => ({ from: index, type: item.type, name: at.text.slice(...item.name), isWritten: written.has(index) }));
    const taken = new Set(own.members.filter(item => ['class', 'interface'].includes(item.kind)).map(item => item.name)), known = new Map(), existing = async name => { if (!known.has(name)) known.set(name, await classByName(session, name)); return known.get(name); };
    const chosen = values => values.slots.filter(item => item.on).map(item => ({ ...parameters[item.from], name: item.name.trim() }));
    const reach = (type, fields, values) => O.existingObject(type, fields, { makes: values.accessors, isNear: readable.every(item => item.file.package === type.file.package), written: new Set(fields.filter(item => item.isWritten)), options: at.options });
    const fieldsProblem = fields => {
      if (!fields.length) return 'Choose a parameter.';
      const wrong = fields.find(item => !isName(item.name)); if (wrong) return wrong.name ? `'${wrong.name}' can't be a name in Java.` : 'A name is missing.';
      if (new Set(fields.map(item => item.name)).size < fields.length) return 'Two of the names are the same.';
      return fields.slice(0, -1).some(item => /\.\.\.$/u.test(item.type)) ? 'A parameter that takes any number of values has to be the last one.' : undefined;
    };
    const problem = async values => {
      const fields = chosen(values), name = values[{ new: 'name', inner: 'innerName', existing: 'existingName' }[values.where]].trim();
      if (values.where === 'existing') {
        if (!name) return 'A name is missing.'; const type = (await existing(name))?.type; if (!type) return `There is no class '${name}' in this project.`;
        return type.head.generics ? `'${name}' has type parameters.` : fieldsProblem(fields) ?? reach(type, fields, values).problem;
      }
      return (values.where === 'inner' ? typeNameProblem(name) ?? (taken.has(name) ? `'${own.name}' already has a class '${name}'.` : undefined) : await target.problem(name, values.package.trim())) ?? fieldsProblem(fields);
    };
    const classNames = [...target.siblings].filter(name => name !== own.name).map(name => [file.package, name].filter(Boolean).join('.'));
    const answer = await ask({ title: 'Introduce Parameter Object', width: 440, preview: true, focus: 'name', items: [
      { kind: 'group', title: 'Method to extract parameters from', items: [{ kind: 'field', id: 'method', value: `${own.name}.${member.name}()`, fixed: true }, { kind: 'check', id: 'delegate', label: 'Keep method as delegate' }] },
      { kind: 'group', title: 'Parameter Class', items: [{ kind: 'radio', id: 'where', value: 'new', options: [{ id: 'new', label: 'Create new class', below: [{ kind: 'field', id: 'name', label: 'Name', value: '', beside: 162 }, ...target.items({ label: 'Package name', beside: 162 }).map(item => item.kind === 'list' ? { ...item, beside: undefined } : item)] },
        { id: 'inner', label: 'Create inner class', below: [{ kind: 'field', id: 'innerName', label: 'Name', value: '', beside: 44 }] },
        { id: 'existing', label: 'Use existing class', below: [{ kind: 'field', id: 'existingName', label: 'Name', value: '', names: classNames, more: true, chooseClass: true, beside: 44 }, { kind: 'check', id: 'escalate', label: 'Escalate visibility', on: true }, { kind: 'check', id: 'accessors', label: 'Generate accessors', on: true }] }] }] },
      { kind: 'group', title: 'Parameters to Extract', items: [{ kind: 'slots', id: 'slots', height: 228, rows: parameters.map(item => ({ from: item.from, type: item.type, name: item.name, on: true })) }] }] }, async values => {
      const error = await problem(values), off = { new: ['name', 'package', 'folder'], inner: ['innerName'], existing: ['existingName', 'escalate', 'accessors'] };
      return { error, block: !!error, off: Object.entries(off).flatMap(([id, list]) => id === values.where ? id === 'new' && !target.root ? ['package'] : [] : list) };
    });
    if (!answer) return;
    known.clear(); // A module may have added or removed a target since the last field check.
    const { values } = answer, wrong = await problem(values); if (wrong) throw new Hint(wrong);
    const picked = chosen(values), isNested = values.where === 'inner', name = values[{ new: 'name', inner: 'innerName', existing: 'existingName' }[values.where]].trim(), type = values.where === 'existing' ? await existing(name) : undefined, toPackage = values.package.trim();
    const generics = O.genericsOf(session, picked.map(item => item.type)), isRecord = !type && release >= 16 && !picked.some(item => item.isWritten), ready = type && reach(type.type, picked, values), fields = ready?.order ?? picked, at_ = field => fields.indexOf(field);
    const fullName = type ? type.type.fullName : isNested ? `${own.fullName}.${name}` : [toPackage, name].filter(Boolean).join('.');
    const object = { name: type ? type.type.name : name, fullName, generics: type ? '' : generics.names, home: isNested ? own : undefined, ...type ? { read: field => ready.reads[at_(field)], write: (field, value) => ready.writes[at_(field)]?.(value) }
      : { read: field => isRecord ? `.${field.name}()` : `.${getterName({ ...field, type: O.fieldType(field.type) })}()`, write: (field, value) => isRecord ? undefined : `.${setterName({ ...field, type: O.fieldType(field.type) })}(${value})` } };
    const build = (left = []) => {
      const calls = family.usages.filter(item => !isLeft(left, item)), made = O.introduceObject({ declarations: readable, calls, fields, object, isDelegated: values.delegate, options: at.options }), conflicts = [...made.conflicts], plan = { resources: [], created: [] };
      for (const item of lost) conflicts.push(`The method can't be changed in line ${item.file.text.slice(0, item.offset).split('\n').length} of ${path.basename(vscode.Uri.parse(item.uri).fsPath)}.`);
      if (family.lambdas.length || family.references.length) conflicts.push(`'${member.name}' is written as a lambda or a method reference, which doesn't take the object.`);
      const files = listed(made.files), step = M.stepOf(own, at.options), text = !type && O.objectText({ isRecord, name, generics: generics.declared, isNested, fields, docs: made.docs, step, indent: isNested ? own.indent + step : '', eol: M.eolOf(at.text) });
      if (isNested) files.push({ uri: at.uri, text: at.text, edits: M.insertions(own, [{ kind: 'class', text }], at.options) });
      else if (text) {
        const ranges = [...fields.map(item => [startOfParameter(file, member, item.from), member.parameters[item.from].name[0]]), ...generics.declared ? [...member.generics ? [[member.start, member.typeAt ?? member.nameAt[0]]] : [], ...own.head.genericsAt ? [own.head.genericsAt] : []] : []], created = O.newFile(own, text, ranges, { toPackage, siblings: target.siblings });
        conflicts.push(...created.conflicts); plan.created.push({ uri: target.uriOf(name, toPackage), text: created.text });
      } else {
        const used = values.delegate ? readable : [...readable, ...calls], isFar = used.some(item => item.file.package !== type.type.file.package), need = isFar ? 'public' : 'package', maker = ready.maker;
        if (RANK[type.type.visibility ?? 'public'] < RANK[need] && !(type.type.visibility === 'private' && type.type.file === file)) conflicts.push(`'${type.type.name}' can't be seen from every place that needs it.`);
        const edits = [...ready.edits]; if (maker && RANK[maker.visibility] < RANK[need]) { if (values.escalate) edits.push({ start: maker.start, end: maker.typeAt ?? maker.nameAt[0], text: M.headWords(type.type.file.text, maker, { visibility: need === 'public' ? 'public' : '' }) }); else conflicts.push(`The constructor of '${type.type.name}' can't be seen from every place that needs it.`); }
        if (edits.length) files.push({ uri: type.uri, text: type.type.file.text, edits });
      }
      plan.files = tidy(files); return { plan, conflicts: [...new Set(conflicts)] };
    };
    const { plan, conflicts } = build(); if (!await agreed(conflicts)) return;
    await finish(answer, plan, 'Introduce Parameter Object', { caption: 'Method whose parameters are to be replaced', name: `${member.name}(${member.parameters.map(item => item.type).join(', ')})`, detail: `of ${own.fullName}`, icon: 'symbol-method', heading: 'Calls to be changed', places: await shown(family.usages.map(asPlace), 'method'), without: left => build(left).plan });
  }

  // ----- Extract Method Object

  /** The selected code, and the class and the method around it. */
  async function selection() {
    const at = place(); if (at.start === at.end) throw new Hint('Select whole statements or an expression first.');
    const range = await introduce.expression(at, 'method'), file = M.source(at.text), own = M.classAt(at.text, range[0], file), method = methodAround(file.parts, range[0]), member = own?.members.find(item => item.node === method);
    if (method && !member) throw new Hint('Code of an anonymous class can\'t be taken apart here.');
    return { at, range, file, own, member };
  }
  async function methodObject() {
    const { at, range: [from, to], own, member } = await selection(), found = member?.node.body && O.valuesOf(own, member, from, to), isSeveral = found?.outputs.length > 1;
    if (isSeveral && found.problem) throw new Hint(found.problem);
    const isStatic = member ? member.isStatic : false, made = isSeveral ? undefined : await introduce.make('method', at, [from, to], { name: MADE }), declared = made?.names[made.declared][0], needs = made ? staticNeeds(made.after, declared) : O.needsObject(own, member, from, to) ? undefined : [], isBound = isStatic || own.isInterface || made?.declaration.modifiers.includes('static');
    const first = isSeveral ? found.inputs.map((item, index) => ({ from: index, type: item.type, name: item.name })) : made.declaration.node.parameters.map((item, index) => ({ from: index, type: item.type, name: made.after.slice(...item.name) })), { type } = splitType(made?.type ?? '');
    const passed = values => [...values.slots.filter(item => item.on), ...values.static && !isBound && needs ? needs : []], taken = new Set(own.members.filter(item => ['class', 'interface'].includes(item.kind)).map(item => item.name));
    const problem = values => {
      const name = (values.where === 'inner' ? values.className : values.methodName).trim(), names = [...values.slots, ...passed(values).filter(item => item.from === undefined)].map(item => item.name.trim()), error = badName(name) ?? (values.where === 'inner' && taken.has(name) ? `'${own.name}' already has a class '${name}'.` : undefined) ?? names.map(item => badName(item)).find(Boolean) ?? (new Set(names).size < names.length ? 'Two parameters have the same name.' : undefined);
      return error ?? (isSeveral && values.slots.some(item => !item.on) ? 'Every parameter is needed when the code leaves several values behind.' : undefined);
    };
    const signature = values => {
      const list = passed(values).map(item => `${item.type} ${item.name}`).join(', '), word = values.visibility === 'package' ? '' : `${values.visibility} `;
      return values.where === 'inner' ? `${word}${values.static || isBound ? 'static ' : ''}class ${values.className} {\n    public ${values.className}(${list}){}\n}` : `new Object(){\n    private ${type} ${values.methodName}(${list}){}\n}.${values.methodName}(${passed(values).map(item => first[item.from]?.name ?? item.name).join(', ')})`;
    };
    const answer = await ask({ title: 'Extract Method Object', width: 540, ok: 'OK', focus: 'className', items: [{ kind: 'radio', id: 'where', value: 'inner', options: [{ id: 'inner', label: 'Create inner class', below: [{ kind: 'field', id: 'className', label: 'Class name:', value: '', beside: 82 }, { kind: 'radio', id: 'visibility', label: 'Visibility:', value: own.isInterface ? 'public' : 'private', row: true, options: VISIBILITY.map(item => ({ ...item, off: own.isInterface && item.id !== 'public' })) },
        { kind: 'check', id: 'static', label: 'Make static', indent: 383, on: isBound, off: isBound || !needs }] }, { id: 'anonymous', label: 'Create anonymous class', off: isSeveral, below: [{ kind: 'field', id: 'methodName', label: 'Method name:', value: '', off: isSeveral, beside: 82 }] }] },
      { kind: 'group', title: 'Parameters', items: [{ kind: 'slots', id: 'slots', height: 192, rows: first.map(item => ({ ...item, on: true })) }] }, { kind: 'group', title: 'Signature preview', items: [{ kind: 'code', id: 'code', height: 94 }] }] },
    values => { const error = problem(values), isInner = values.where === 'inner'; return { code: signature(values), error, block: !!error, off: isInner ? ['methodName'] : ['className', 'visibility', 'static'] }; });
    if (!answer) return;
    const { values } = answer, wrong = problem(values); if (wrong) throw new Hint(wrong);
    const isInner = values.where === 'inner', name = (isInner ? values.className : values.methodName).trim(), asStatic = isInner && values.static && !isBound; let after;
    if (isSeveral) {
      const ordered = { ...found, inputs: values.slots.map(item => ({ ...found.inputs[item.from], as: item.name.trim() })) };
      after = M.changed(at.text, O.statementsToObject(own, member, { from, to, values: ordered, name, visibility: values.visibility, isStatic: isBound || asStatic, options: at.options }));
    } else {
      const next = await introduce.make('method', at, [from, to], { name: MADE, visibility: 'private', isStatic: asStatic, parameters: (_, fields) => [...values.slots.map(item => ({ from: item.from, name: item.name.trim(), type: item.type, on: item.on })), ...fields.map(item => ({ from: -1, on: true, value: item.name, ...item }))] });
      after = O.methodToObject(next.after, next.names[next.declared][0], { name, isAnonymous: !isInner, visibility: values.visibility, options: at.options });
    }
    if (after === undefined) throw new Hint('This code can\'t become an object.');
    await tools.write({ files: [{ uri: at.uri, before: at.text, after, edits: smallChange(at.text, after).edits }], resources: [] }, { label: 'Extract Method Object', isNew: true });
  }

  return { methodObject, parameterObject, newClass, tidy, listed };
}

module.exports = { createObjectWindows };
