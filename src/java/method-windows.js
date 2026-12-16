'use strict';

// Make Static, Convert To Instance Method and Invert Boolean of the desktop build: their windows, what they ask the Java engine, and the
// change that is written (docs/desktop-03220-more-refactorings.md).

const path = require('node:path');
const M = require('./class-members');
const R = require('./method-refactorings');
const { isName } = require('./introduce');
const { partsAround } = require('./java-syntax');
const { Hint } = require('./refactoring-flows');
const { offsetAt, pointAt } = require('./usage-target');

const VISIBILITY = [{ id: 'escalate', label: 'Escalate' }, { id: 'private', label: 'Private' }, { id: 'package', label: 'Package local' }, { id: 'protected', label: 'Protected' }, { id: 'public', label: 'Public' }];
const isJavaFile = uri => /\.java$/iu.test(uri.path), RANK = { private: 0, package: 1, protected: 2, public: 3 };
const lowerFirst = text => { const name = text.slice(0, 1).toLowerCase() + text.slice(1); return isName(name) ? name : `${name}Object`; };
const WORDS = { method: 'method', field: 'field', parameter: 'parameter', local: 'local variable' };

function createMethodWindows(tools, shown, classes) {
  const { vscode, place, ask, references, request, symbol, baseOf } = tools, { agreed, joined, related, typesIn, finish, readFor } = classes;

  /** The method at the caret or the one that is called there, in the file that declares it. */
  async function methodAt(message = 'Put the caret on the name of a method.') {
    const at = place(), found = await symbol(at).catch(() => undefined);
    if (found?.target.kind !== 'method') throw new Hint(message);
    if (found.target.isLibrary) throw new Hint('This method belongs to a library and can\'t be changed.');
    return here(at, found);
  }
  function here(at, found) {
    const file = M.source(found.text), own = M.classAt(found.text, found.offset, file), member = own?.members.find(item => item.nameAt?.[0] === found.offset), session = { at: { ...at, uri: found.uri, text: found.text }, file, own: own && Object.assign(own, { uri: found.uri.toString() }) };
    return { ...session, member, found, read: readFor(session) };
  }
  /** Every place in Java code that names something, with its file. */
  async function placesOf({ read }, { uri, text, offset }) {
    const list = [];
    for (const item of await references(uri, text, offset)) { if (!isJavaFile(item.uri)) continue; const file = await read(item.uri); list.push({ uri: item.uri.toString(), file, offset: offsetAt(file.text, item.range.start), range: item.range }); }
    return list;
  }
  const planOf = files => ({ files: joined(files.map(item => ({ uri: vscode.Uri.parse(String(item.uri)), text: item.file.text, edits: item.edits }))), resources: [] });
  const isLeft = (left, item) => left.some(other => other.uri === item.uri && other.line === item.range.start.line + 1 && other.column === item.range.start.character + 1);
  const below = async session => ['class', 'interface', 'enum', 'annotation'].includes(session.own.kind) ? related(session, session.own, 'subtypes', true) : [];
  /** The methods of the classes below that a method is replaced by. */
  const overriding = (heirs, member) => heirs.flatMap(({ uri, type }) => type.members.filter(item => item.kind === 'method' && !item.isStatic && item.name === member.name && item.parameters.length === member.parameters.length).map(item => ({ uri, type, member: item })));
  const badName = name => name ? isName(name) ? undefined : 'This can\'t be a name in Java.' : 'A name is missing.';

  /** What the engine says a name means: {uri, type, member, isType}. Also in a class of a library, whose ranges begin before the name. */
  async function meaningOf(session, uri, text, offset) {
    const [found] = await request('textDocument/definition', { textDocument: { uri: String(uri) }, position: pointAt(text, offset) }).catch(() => undefined) ?? []; if (!found) return undefined;
    const place = vscode.Uri.parse(found.targetUri ?? found.uri), file = place.scheme === 'file' ? isJavaFile(place) && await session.read(place) : M.source((await vscode.workspace.openTextDocument(place)).getText()); if (!file) return undefined;
    const start = offsetAt(file.text, (found.targetSelectionRange ?? found.range).start), type = M.classAt(file.text, start, file), member = type?.members.find(item => item.nameAt?.[0] === start) ?? type?.members.find(item => item.nameAt && item.start <= start && start < item.nameAt[1] && item.nameAt[0] - start < 400);
    return type && { uri: place, file, offset: start, type, member: type.node.name[0] === start ? undefined : member, isType: type.node.name[0] === start };
  }

  // ----- Make Static

  /** The names that the class of a method has from a class above. outer: those of a class around it, which a static method can't reach. */
  async function fromAbove(session, open) {
    const { at, own, member } = session, inherited = [], outer = []; if (!open.length) return { inherited, outer };
    const known = new Map(); let supers;
    const superNames = async () => {
      const [first] = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: at.uri.toString() }, position: pointAt(at.text, own.node.name[0]) }) ?? [], names = new Set(), queue = first ? [first] : [];
      while (queue.length && names.size < 200) for (const item of await request('typeHierarchy/supertypes', { item: queue.shift() }) ?? []) { const name = M.simpleName(item.name ?? ''); if (names.has(name)) continue; names.add(name); queue.push(item); }
      return names;
    };
    for (const item of open) {
      const key = `${item.name} ${item.isCall}`;
      if (!known.has(key)) known.set(key, await meaningOf(session, at.uri, at.text, item.start));
      const { uri, type, member: other } = known.get(key) ?? {}; if (!other || other.isStatic || other.name !== item.name) continue;
      if (uri.toString() === at.uri.toString() && type.node.start < own.node.start && own.node.end <= type.node.end) { outer.push(item); continue; }
      // In an anonymous class the name can belong to what that one extends.
      const isNested = partsAround(session.file.parts, item.start).find(node => node.type === 'class-body')?.start > member.node.body?.start;
      if (!isNested || type.name !== 'Object' && (supers ??= await superNames()).has(type.name)) inherited.push(item);
    }
    return { inherited, outer };
  }

  async function makeStatic() {
    const session = await methodAt(), { at, own, member, file } = session;
    if (!own || !member) throw new Hint('A method of an anonymous class can\'t be made static.');
    if (member.isStatic) throw new Hint('This method is static already.');
    if (!member.node.body) throw new Hint('A method without code can\'t be made static.');
    if (await baseOf(session.found)) throw new Hint('A method that overrides another one can\'t be made static.');
    const heirs = await below(session); if (member.visibility !== 'private' && overriding(heirs, member).length) throw new Hint('A method that is overridden can\'t be made static.');
    const { known, open } = R.objectNames(own, member), { inherited, outer } = await fromAbove(session, open), calls = await placesOf(session, session.found);
    const locals = M.localsIn(file, member.node.start, member.node.end), names = new Set([...locals, ...member.parameters.map(item => at.text.slice(...item.name))]);
    const isCallOfItself = item => calls.some(call => call.uri === at.uri.toString() && call.offset === item.start), used = [...known, ...inherited].filter(item => !isCallOfItself(item)), usesObject = used.length > 0 || usesThis(session);
    const fields = own.members.filter(item => item.kind === 'field' && !item.isStatic && known.some(one => !one.isCall && one.name === item.name));
    let object = lowerFirst(own.name); while (names.has(object)) object += '1';
    const label = { kind: 'label', text: `Make method ${member.name} static` };
    const answer = usesObject ? await ask({ title: 'Make Method Static', width: 314, preview: true, focus: 'ok', items: [label, { kind: 'check', id: 'object', label: 'Add object as a parameter with name:', on: true }, { kind: 'field', id: 'name', value: object },
      { kind: 'check', id: 'fields', label: 'Add parameters for fields:', off: !fields.length }, { kind: 'slots', id: 'slots', height: 190, rows: fields.map((item, from) => ({ from, type: item.type, name: item.name, on: true })) }, { kind: 'check', id: 'delegate', label: 'Delegate via overloading method' }] }, values => {
      const list = values.fields ? values.slots.filter(item => item.on) : [], all = [...values.object ? [values.name.trim()] : [], ...list.map(item => item.name)];
      const isUsed = name => names.has(name) && !fields.some(item => item.name === name && !locals.has(name)), error = all.map(badName).find(Boolean) ?? (new Set(all).size !== all.length || all.some(isUsed) ? 'This name is used in the method already.' : undefined);
      return { error, block: !!error, off: [...values.object ? [] : ['name'], ...values.fields ? [] : ['slots'], ...all.length ? [] : ['delegate']] };
    }) : await ask({ title: 'Make Method Static', width: 339, preview: true, focus: 'ok', items: [label, { kind: 'check', id: 'owners', label: 'Replace instance qualifiers with class references', on: true }] });
    if (!answer) return;
    const { values } = answer, handed = usesObject && values.fields ? values.slots.filter(item => item.on).map(item => ({ ...fields[item.from], as: item.name })) : [];
    const build = (left = []) => {
      const made = R.makeStatic(own, member, { object: usesObject && values.object ? values.name.trim() : undefined, fields: handed, isDelegated: values.delegate === true, calls: calls.filter(item => !isLeft(left, item)), isOwnerKept: values.owners === false, inherited, heirs: new Set(heirs.map(item => item.type.name)), options: at.options });
      return { conflicts: [...outer.map(item => `'${member.name}' uses '${item.name}' of the class around its own.`), ...made.conflicts], plan: planOf(made.files) };
    };
    const { conflicts, plan } = build(); if (!await agreed([...new Set(conflicts)])) return;
    await finish(answer, plan, 'Make Static', { caption: 'Method to make static', ...nameOf(session), icon: 'symbol-method', heading: 'Calls to be changed', places: await shown(calls.map(asPlace), 'method'), without: left => build(left).plan });
  }
  const asPlace = item => ({ uri: vscode.Uri.parse(item.uri), range: item.range });
  const nameOf = ({ own, member }) => ({ name: `${member.name}(${member.parameters.map(item => item.type).join(', ')})`, detail: `of ${own.fullName}` });
  /** Whether the code of a method names its object, or makes an object that belongs to it. */
  function usesThis({ own, member, file }) {
    const { start, end } = member.node.body, { tokens } = file;
    return tokens.some((token, index) => {
      if (token.start < start || token.end > end) return false;
      if (token.value === 'new') return !own.isInterface && tokens[index - 1]?.value !== '.' && own.members.some(item => item.kind === 'class' && !item.isStatic && item.name === tokens[index + 1]?.value);
      if (!['this', 'super'].includes(token.value)) return false;
      return tokens[index - 1]?.value === '.' ? tokens[index - 2]?.value === own.name : !(partsAround(file.parts, token.start).find(node => node.type === 'class-body')?.start > start);
    });
  }

  // ----- Convert To Instance Method

  async function makeInstance() {
    const session = await methodAt(), { at, own, member, file, read } = session;
    if (!own || !member?.isStatic) throw new Hint('Put the caret on the name of a static method.');
    const document = await vscode.workspace.openTextDocument(at.uri), targets = new Map(), choices = [];
    for (const [index, item] of member.parameters.entries()) {
      // Only a parameter of one class of this project can be the object.
      if (!/^[\p{L}_$][\p{L}\p{N}_$.]*(?:\s*<[\s\S]*>)?$/u.test(item.type)) continue;
      const typeAt = typeName(file, member, index); if (typeAt === undefined) continue;
      const found = await symbol({ ...at, document }, typeAt).catch(() => undefined); if (!found || found.target.isLibrary || !['class', 'interface', 'enum', 'record'].includes(found.target.kind) || !isJavaFile(found.uri)) continue;
      const source = await read(found.uri), type = M.classAt(source.text, found.offset, source); if (!type || type.node.name[0] !== found.offset) continue;
      type.uri = found.uri.toString(); targets.set(index, type); choices.push({ id: String(index), label: `${item.type} ${at.text.slice(...item.name)}`, icon: 'symbol-parameter' });
    }
    const makers = own.members.filter(item => item.kind === 'constructor'), isMade = own.kind === 'class' && !own.isAbstract && (!makers.length || makers.some(item => !item.parameters.length));
    if (isMade) choices.push({ id: 'this', label: `this / new ${own.name}()`, icon: 'symbol-parameter' });
    if (!choices.length) throw new Hint(`No parameter is an object of this project, and '${own.name}' can't be made without values.`);
    const answer = await ask({ title: 'Convert To Instance Method', width: 314, preview: true, focus: 'target', items: [{ kind: 'label', text: 'Select an instance expression:' }, { kind: 'row', gap: 12, items: [{ kind: 'choices', id: 'target', label: 'Instance', value: choices[0].id, options: choices, width: 141, height: 166 },
      { kind: 'group', title: 'Visibility', items: [{ kind: 'radio', id: 'visibility', value: 'escalate', options: VISIBILITY }] }] }] });
    if (!answer) return;
    const { values } = answer, index = values.target === 'this' ? undefined : Number(values.target), home = index === undefined || targets.get(index).node.name[0] === own.node.name[0] && targets.get(index).uri === own.uri ? own : targets.get(index);
    const calls = await placesOf(session, session.found), homeSession = { at: { ...at, uri: vscode.Uri.parse(home.uri), text: home.file.text }, file: home.file, own: home }, heirs = await below({ ...homeSession }), siblings = home === own ? undefined : await typesIn(path.dirname(at.uri.fsPath));
    const topOf = (source, offset) => source.parts.find(node => node.type === 'type' && !node.parent && node.start <= offset && offset < node.end);
    // As much as the farthest call needs.
    const needed = calls.reduce((most, item) => { const word = item.file === home.file && topOf(item.file, item.offset) === topOf(home.file, home.node.name[0]) ? 'private' : item.file.package === home.file.package ? 'package' : 'public'; return RANK[word] > RANK[most] ? word : most; }, 'private');
    const visibility = values.visibility === 'escalate' ? RANK[needed] > RANK[member.visibility] ? wordOf(needed) : undefined : wordOf(values.visibility);
    const build = (left = []) => { const made = R.makeInstance(own, member, { index, visibility, calls: calls.filter(item => !isLeft(left, item)), target: home === own ? undefined : home, siblings, heirs: new Set(heirs.map(item => item.type.name)), options: at.options }); return { conflicts: made.conflicts, plan: planOf(made.files) }; };
    const { conflicts, plan } = build(), far = values.visibility === 'escalate' ? [] : calls.filter(item => RANK[needed] > RANK[values.visibility]).slice(0, 1).map(() => `'${member.name}' is called from places that can't see a ${values.visibility === 'package' ? 'package local' : values.visibility} method.`);
    if (!await agreed([...conflicts, ...far])) return;
    await finish(answer, plan, 'Convert To Instance Method', { caption: 'Method to convert', ...nameOf(session), icon: 'symbol-method', heading: 'Calls to be changed', places: await shown(calls.map(asPlace), 'method'), without: left => build(left).plan });
  }
  const wordOf = id => id === 'package' ? '' : id;
  /** Where the last word of a parameter's type stands: "Entry" in "Map.Entry<K, V> item". */
  function typeName({ tokens }, member, index) {
    const item = member.parameters[index], at = tokens.findIndex(token => token.start === item.name[0]); let last = at - 1, depth = 0;
    do { const { value } = tokens[last]; if (/^>+$/u.test(value)) depth += value.length; else if (value === '<') depth--; if (depth > 0 || value === '<') last--; } while (depth > 0 && last > 0);
    while (tokens[last]?.value === '<') last--;
    return /^[\p{L}_$]/u.test(tokens[last]?.value ?? '') ? tokens[last].start : undefined;
  }

  /** The method that another one overrides, after a question. Answers the same one when it overrides none, nothing when it was called off. */
  async function fromBase(found, refused) {
    const base = await baseOf(found); if (!base) return found; if (base.isLibrary) throw new Hint(refused);
    const { label } = tools.methodLabel(found.text, found.offset);
    return await ask({ title: 'Super Method Found', width: 441, ok: 'Base Method', preview: 'Current Method', previewOff: true, focus: 'ok', items: [{ kind: 'label', text: `${label} overrides a method of ${base.isInterface ? 'interface' : 'class'} ${base.owner}.` }, { kind: 'label', text: 'Change the base method and everything that overrides it?' }] }) && { ...found, uri: base.uri, text: base.text, offset: base.offset };
  }
  /**
   * A method with all that answer for it: {declarations, usages, lambdas, references, isShort}. usages: the places that call one of them.
   */
  async function familyOf(session) {
    const { found, member, file, own } = session, usages = await placesOf(session, found), declarations = [{ uri: found.uri.toString(), file, offset: found.offset }], heirs = own ? await below(session) : [];
    const others = member?.kind === 'method' && member.visibility !== 'private' && !member.isStatic ? await implementations(session, heirs) : { methods: [], lambdas: [] }, named = others.lambdas.length || member?.kind === 'method' && !member.node.body ? await referencesFor(session) : { list: [] };
    for (const item of others.methods) if (!declarations.some(other => other.uri === item.uri && other.offset === item.offset)) declarations.push(item);
    // The places that name an overriding method are found with that one.
    const all = new Map(usages.map(item => [`${item.uri} ${item.offset}`, item]));
    for (const item of declarations.slice(1)) for (const use of await placesOf(session, { uri: vscode.Uri.parse(item.uri), text: item.file.text, offset: item.offset })) all.set(`${use.uri} ${use.offset}`, use);
    for (const item of declarations) all.delete(`${item.uri} ${item.offset}`);
    return { declarations, usages: [...all.values()], lambdas: others.lambdas, references: named.list, isShort: named.isShort === true };
  }

  // ----- Invert Boolean

  async function invert() {
    const at = place(); let found = await symbol(at).catch(() => undefined); const kind = found?.target.kind === 'symbol' ? 'local' : found?.target.kind, message = 'Put the caret on a boolean method, field or variable.';
    if (!WORDS[kind]) throw new Hint(message);
    if (found.target.isLibrary) throw new Hint('This belongs to a library and can\'t be changed.');
    const token = M.source(found.text).tokens.find(item => item.start <= found.offset && found.offset < item.end); if (token) found = { ...found, offset: token.start };
    let session = here(at, found); const name = wordAt(found), type = kind === 'method' ? session.member?.type ?? methodType(session, found.offset) : R.declaredType(session.file, found.offset);
    if (!/^(?:boolean|(?:java\.lang\.)?Boolean)$/u.test(type ?? '')) throw new Hint(message);
    if (kind === 'method') {
      const base = await fromBase(found, 'This method overrides one of a library and can\'t be inverted.'); if (!base) return;
      if (base !== found) { found = base; session = here(at, found); }
    }
    const { own, member, file } = session, isOwn = ['method', 'field'].includes(kind), taken = isOwn && own ? own.members.filter(item => item.kind === kind && (kind === 'field' || item.parameters.map(one => one.type).join() === member?.parameters.map(one => one.type).join())).map(item => item.name) : localNames(file, found.offset);
    const word = WORDS[kind], shownName = `${name}${kind === 'method' ? '()' : ''}`, answer = await ask({ title: 'Invert Boolean', width: kind === 'field' ? 325 : kind === 'local' ? 371 : 355, preview: true, focus: 'name', items: [{ kind: 'label', text: `Invert ${word} ${shownName}${isOwn && own ? ` of class ${own.fullName}` : ''} and its usages` },
      { kind: 'field', id: 'name', label: `Name of inverted ${word}:`, value: name, beside: { method: 160, field: 124, parameter: 155, local: 180 }[kind] }] }, values => { const next = values.name.trim(), error = badName(next) ?? (next !== name && taken.includes(next) ? 'This name is used here already.' : undefined); return { error, block: !!error }; });
    if (!answer) return;
    const next = answer.values.name.trim(), declaration = { uri: found.uri.toString(), file, offset: found.offset }, family = kind === 'method' ? await familyOf(session) : undefined, usages = family?.usages ?? await placesOf(session, found); let build, also = [], calls = [];
    if (kind === 'method') {
      const { declarations, lambdas, references: others, isShort } = family, parameters = member?.parameters.map(item => found.text.slice(...item.name)) ?? []; also = declarations.slice(1);
      build = left => { const made = R.invertMethod({ declarations, usages: usages.filter(item => !isLeft(left, item)), name, next, isStatic: member?.isStatic === true, parameters, lambdas, references: others }); return isShort ? { ...made, conflicts: [...made.conflicts, `Not every method reference was checked for '${name}'.`] } : made; };
    } else if (kind === 'parameter') {
      const method = file.parts.find(node => node.type === 'method' && node.parameters.some(item => item.name?.[0] === found.offset));
      if (!method?.name) throw new Hint('A parameter of a lambda can\'t be inverted.');
      if (!method.body) throw new Hint('The method of this parameter has no code, so the parameter can\'t be inverted.');
      if (method.parameters.at(-1).name?.[0] === found.offset && /\.\.\.$/u.test(method.parameters.at(-1).type)) throw new Hint(message);
      const index = method.parameters.findIndex(item => item.name?.[0] === found.offset), owner = { uri: found.uri, text: found.text, offset: method.name[0] }, base = method.isConstructor ? undefined : await baseOf(owner);
      if (base) throw new Hint('The method of this parameter overrides another one, so the parameter can\'t be inverted.');
      const ownSession = here(at, { ...found, offset: method.name[0] }), heirs = ownSession.own && !method.isConstructor ? await below(ownSession) : [];
      if (ownSession.member && overriding(heirs, ownSession.member).length) throw new Hint('The method of this parameter is overridden, so the parameter can\'t be inverted.');
      calls = await placesOf(session, owner); build = left => R.invertVariable({ declaration, kind, usages: usages.filter(item => !isLeft(left, item)), name, next, calls: calls.filter(item => !isLeft(left, item)), index });
    } else build = left => R.invertVariable({ declaration, kind, usages: usages.filter(item => !isLeft(left, item)), name, next });
    const made = build([]); if (!await agreed(made.conflicts)) return;
    await finish(answer, planOf(made.files), 'Invert Boolean', { caption: `${word[0].toUpperCase()}${word.slice(1)} to invert`, name: shownName, detail: own && isOwn ? `of ${own.fullName}` : undefined, ...also.length ? { also: also.map(item => ({ name: shownName, detail: `of ${M.classAt(item.file.text, item.offset, item.file)?.fullName ?? ''}` })) } : {},
      icon: kind === 'method' ? 'symbol-method' : kind === 'field' ? 'symbol-field' : 'symbol-variable', heading: 'Places to be changed', places: [...await shown(usages.map(asPlace), kind === 'method' ? 'method' : 'field'), ...await shown(calls.map(asPlace), 'method')], without: left => planOf(build(left).files) });
  }
  const wordAt = ({ text, offset }) => /^[\p{L}\p{N}_$]+/u.exec(text.slice(offset))?.[0];
  /** The type of a method that stands in an anonymous class. */
  const methodType = ({ file }, offset) => /([\p{L}_$][\p{L}\p{N}_$.]*)\s*$/u.exec(file.text.slice(0, offset))?.[1];
  function localNames(file, offset) { const method = partsAround(file.parts, offset).find(node => node.type === 'method' || node.type === 'initializer'); return method ? [...M.localsIn(file, method.start, method.end)] : []; }
  /** The methods that answer for a method in the classes below, also in anonymous ones. */
  async function implementations(session, heirs) {
    const { found, member, read } = session, list = [], lambdas = [], add = (uri, file, offset) => { if (!list.some(item => item.uri === String(uri) && item.offset === offset)) list.push({ uri: String(uri), file, offset }); };
    for (const item of await tools.java.navigationLocations('implementation', { textDocument: { uri: found.uri.toString() }, position: pointAt(found.text, found.offset) }) ?? []) {
      const uri = vscode.Uri.parse(item.uri); if (uri.scheme !== 'file' || !isJavaFile(uri)) continue;
      const file = await read(uri), offset = offsetAt(file.text, item.range.start), method = partsAround(file.parts, offset).find(node => node.type === 'method');
      // A lambda that stands for the method is named by its arrow and what is before it.
      if (file.parts.some(node => node.type === 'lambda' && node.start === offset)) { if (!lambdas.some(one => one.uri === String(uri) && one.offset === offset)) lambdas.push({ uri: String(uri), file, offset }); continue; }
      if (method?.name && file.text.slice(...method.name) === member.name) add(uri, file, method.name[0]);
    }
    for (const { uri, type, member: item } of overriding(heirs, member)) {
      if (list.some(one => one.uri === uri.toString() && one.offset === item.nameAt[0])) continue;
      const base = await baseOf({ uri, text: type.file.text, offset: item.nameAt[0] }); if (base && !base.isLibrary) add(uri, type.file, item.nameAt[0]);
    }
    return { methods: list, lambdas };
  }
  /**
   * The method references that stand for the only open method of an interface. The engine doesn't list them, but says for each "::" which
   * method it stands for, so it is asked in the files that name the interface or something that takes it.
   */
  async function referencesFor(session) {
    const { own, member, found, read } = session, list = [], open = own.members.filter(item => item.kind === 'method' && !item.isStatic && !item.node.body); if (!own.isInterface || open.length !== 1 || open[0] !== member) return { list };
    const files = [], takers = new Set([own.name]), word = new RegExp(`(?<![\\p{L}\\p{N}_$])${own.name.replace(/\$/gu, '\\$')}(?![\\p{L}\\p{N}_$])`, 'u');
    for (const uri of await vscode.workspace.findFiles('**/*.java', '**/{node_modules,target,build,out,bin,.git}/**', 20000)) {
      const text = await tools.read(uri).catch(() => ''), isNamed = word.test(text); if (!isNamed && !text.includes('::')) continue; files.push({ uri, text });
      if (!isNamed) continue; const file = M.source(text);
      for (const node of file.parts) if (node.type === 'method' && (node.parameters.some(item => word.test(item.type)) || word.test(text.slice(node.start, node.name?.[0] ?? node.start)))) takers.add(text.slice(...node.name)); else if (node.type === 'field' && word.test(text.slice(node.start, node.names[0][0]))) for (const range of node.names) takers.add(text.slice(...range));
    }
    let asked = 0;
    for (const { uri, text } of files) {
      if (!text.includes('::') || !(text.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []).some(name => takers.has(name))) continue;
      const file = await read(uri);
      for (const [index, token] of file.tokens.entries()) {
        if (token.value !== '::') continue; if (++asked > 2000) return { list, isShort: true };
        const stands = await meaningOf(session, uri, file.text, token.end - 1); if (stands?.uri.toString() !== found.uri.toString() || stands.member?.nameAt[0] !== found.offset) continue;
        const owner = file.tokens[index - 1], [means, before] = await Promise.all([meaningOf(session, uri, file.text, file.tokens[index + 1].start + 1), /^[\p{L}_$]/u.test(owner.value) ? meaningOf(session, uri, file.text, owner.start) : undefined]);
        list.push({ uri: uri.toString(), file, offset: token.start, isStatic: means?.member?.isStatic === true, isByType: before?.isType === true || owner.value === '>' });
      }
    }
    return { list };
  }

  return { invertBoolean: invert, makeInstance, makeStatic, asPlace, below, familyOf, fromAbove, fromBase, here, isLeft, meaningOf, overriding, placesOf, planOf };
}

module.exports = { createMethodWindows };
