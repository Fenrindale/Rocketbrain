'use strict';

// Generate, Override Methods, Implement Methods and Delegate Methods of the desktop build: the popup, the windows in which members are
// chosen, what is asked of the Java engine, and where the code goes (docs/desktop-03230-generate.md).

const M = require('./class-members');
const G = require('./generate');
const { languageRelease } = require('./editor-statements-vscode');
const { changed, smallChange } = require('./introduce');
const { selectIn } = require('../one-step-edit');
const { Hint } = require('./refactoring-flows');
const { offsetAt, pointAt } = require('./usage-target');

const WIDTH = 750, HEIGHT = 525, OBJECT = 'java.lang.Object', OBJECT_ORDER = ['hashCode', 'equals', 'clone', 'toString', 'finalize'];
const ACCESSORS = { get: { title: 'Select Fields to Generate Getters', none: 'There is no field without a getter here.' }, set: { title: 'Select Fields to Generate Setters', none: 'There is no field without a setter here.' }, both: { title: 'Select Fields to Generate Getters and Setters', none: 'There is no field without a getter or a setter here.' } };
const GETTERS = [{ id: 'default', label: 'IntelliJ Default' }, { id: 'records', label: 'Records style' }], SETTERS = [{ id: 'default', label: 'IntelliJ Default' }, { id: 'builder', label: 'Builder' }];
const EQUALS = [{ id: 'default', label: 'IntelliJ Default' }, { id: 'lang', label: 'Apache Commons Lang EqualsBuilder and HashCodeBuilder', off: true }, { id: 'lang3', label: 'Apache Commons Lang 3 EqualsBuilder and HashCodeBuilder', off: true },
  { id: 'guava', label: 'Guava Objects.equal() and hashCode()', off: true }, { id: 'objects', label: 'java.util.Objects.equals() and hash() (Java 7 and higher)' }];
const STRINGS = [{ id: 'concat', label: 'String concat (+)' }, { id: 'super', label: 'String concat (+) and super.toString()' }, { id: 'buffer', label: 'StringBuffer' }, { id: 'builder', label: 'StringBuilder (JDK 1.5)' },
  { id: 'lang', label: 'ToStringBuilder (Apache commons-lang)', off: true }, { id: 'lang3', label: 'ToStringBuilder (Apache commons-lang 3)', off: true }, { id: 'guava', label: 'Objects.toStringHelper (Guava)', off: true }, { id: 'guava18', label: 'MoreObjects.toStringHelper (Guava 18+)', off: true },
  { id: 'joiner', label: 'StringJoiner (JDK 1.8)' }, { id: 'groovy', label: 'Groovy: String concat (+)', off: true }, { id: 'groovySuper', label: 'Groovy: String concat (+) and super.toString()', off: true }];
/** Types of the Java library that are no enums, so that nobody has to be asked. */
const KNOWN = new Set(['String', 'Object', 'Integer', 'Long', 'Short', 'Byte', 'Character', 'Boolean', 'Float', 'Double', 'BigDecimal', 'BigInteger', 'LocalDate', 'LocalDateTime', 'Instant', 'Duration', 'UUID', 'Path', 'File', 'Date']);
const ICONS = { class: 'symbol-class', record: 'symbol-class', enum: 'symbol-enum', interface: 'symbol-interface', '@interface': 'symbol-interface' };
const plainName = name => String(name ?? '').replace(/<[\s\S]*$/u, '').replaceAll('$', '.'), idOf = (kind, item) => `${kind} ${item.nameAt?.[0] ?? item.name}`;
const valid = (options, value, other) => options.some(item => item.id === value && !item.off) ? value : other;
const isObject = type => !/^(?:boolean|byte|short|int|long|char|float|double)$/u.test(type) && !/\]\s*$/u.test(type);
const soon = (work, time) => Promise.race([work.catch(() => undefined), new Promise(resolve => { setTimeout(resolve, time); })]);

function createGenerateWindows(tools, classes, methods) {
  const { vscode, java, place, ask, request, settings, keep, write, execute } = tools;

  /** isInmost: a class without a name counts as well, and not the class around it. */
  function start({ kinds, message, isInmost = false } = {}) {
    const at = place(), file = M.source(at.text), own = isInmost && M.unnamedAt(at.text, at.caret, file) || M.classAt(at.text, at.caret, file), point = pointAt(at.text, at.caret);
    if (!own) throw new Hint('There is no class at the caret.');
    if (kinds && !kinds.includes(own.kind)) throw new Hint(message);
    return { at, file, own, step: M.stepOf(own, at.options), release: languageRelease(java, at.uri.fsPath), context: { textDocument: { uri: at.uri.toString() }, range: { start: point, end: point }, context: { diagnostics: [] } } };
  }
  const groupOf = (own, rows) => ({ id: 'own', label: own.fullName, icon: ICONS[own.kind] ?? 'symbol-class', rows });
  const fieldRow = field => ({ id: idOf('field', field), label: field.label, icon: 'symbol-field', visibility: field.visibility, ...field.isStatic ? { isStatic: true } : {} });
  const kept = () => settings().generate ?? {};
  /** A window with a tree of members that fills it. */
  const choosing = (title, items, more = {}) => ask({ title, width: WIDTH, height: HEIGHT, ok: 'OK', help: false, focus: items.at(-1).id, items, ...more });

  /** Writes the members into the class and puts the caret there. removed: members that go away first. caretOf: the range to select. isBelow: the caret goes to the empty line behind them. */
  async function finish(session, texts, { imports = [], removed = [], label, caretOf, isBelow = false }) {
    if (!texts.length) return;
    const { at } = session; let { own } = session, { caret } = at, before = at.text;
    if (removed.length) {
      const edits = M.removals(own, removed); before = changed(at.text, edits);
      for (const edit of edits) caret += edit.end <= at.caret ? edit.text.length - (edit.end - edit.start) : edit.start < at.caret ? edit.start - at.caret : 0;
      own = M.classNamed(before, own.path);
    }
    const { edits, placeOf } = G.composed(own, caret, texts, { imports, options: at.options }), made = changed(before, edits);
    const behind = text => { const end = text.lastIndexOf('{\n') + 1; return [end, end]; }, [first, last] = (caretOf ?? behind)(texts[0].text);
    const written = await write({ files: [{ uri: at.uri, before: at.text, after: made, edits: smallChange(at.text, made).edits }], resources: [] }, { label, isNew: true, isOwn: true, caret: isBelow ? undefined : placeOf(0, last) }), { after, placeOf: moved } = written?.(at.uri) ?? { after: made, placeOf: offset => offset };
    const editor = vscode.window.activeTextEditor; if (editor?.document.uri.toString() !== at.uri.toString()) return;
    const point = offset => { const { line, character } = pointAt(after, offset); return new vscode.Position(line, character); };
    /** Nothing is chosen, and nothing scrolls, where a key came before it. */
    const choose = async (...places) => { const [from, to, top] = places.map(moved); if (await selectIn(vscode, editor, after, [from, to])) editor.revealRange?.(new vscode.Range(point(top), point(to))); };
    if (isBelow) { const end = placeOf(0, texts[0].text.length), below = end + (/^[ \t]*\r?\n(?=[ \t]*\r?\n)/u.exec(made.slice(end))?.[0].length ?? 0); return choose(below, below, below); }
    await choose(placeOf(0, first), placeOf(0, last), placeOf(0, 0));
  }

  // ----- What the engine writes, as members of our own

  /** The members that an answer of the engine adds to the class, and the imports they need. Nothing is written. */
  async function madeBy(session, method, params) {
    const edit = await request(method, params), plan = edit && await tools.planOf(edit), file = plan?.files.find(item => item.uri.toString() === session.at.uri.toString()); if (!file) return { made: [], imports: [] };
    const was = new Set(M.importsOf(session.file).map(item => `${item.isStatic} ${item.name}`));
    return { made: G.madeMembers(session.at.text, file.after, session.own.path), imports: M.importsOf(M.source(file.after)).filter(item => !item.isStatic && !was.has(`false ${item.name}`)).map(item => item.name) };
  }
  /** Which of the new members stands for which of the methods that were asked for. */
  function paired(list, made) {
    const left = [...made], typesOf = item => G.signatureOf({ name: '', parameters: item.parameters.map(type => ({ type })) });
    const found = list.map(item => { const at = left.findIndex(other => G.signatureOf({ ...other, name: '' }) === typesOf(item) && (other.kind === 'constructor' || other.name === item.name)); return at < 0 ? undefined : left.splice(at, 1)[0]; });
    return found.every(Boolean) || made.length !== list.length ? found : made;
  }
  const overrides = (session, list) => list.length ? madeBy(session, 'java/addOverridableMethods', { context: session.context, overridableMethods: list }) : { made: [], imports: [] };
  const beginnings = (session, list) => list.length ? madeBy(session, 'java/generateConstructors', { context: session.context, constructors: list, fields: [] }) : { made: [], imports: [] };
  const superConstructors = async session => (await request('java/checkConstructorsStatus', session.context).catch(() => undefined))?.constructors ?? [];
  const inheritable = async session => (await request('java/listOverridableMethods', session.context))?.methods ?? [];
  const isOwn = (own, made) => own.members.some(item => item.kind === made.kind && G.signatureOf({ ...item, name: '' }) === G.signatureOf({ ...made, name: '' }) && (made.kind === 'constructor' || item.name === made.name));
  const supersOf = async (session, isDeep) => session.own.isUnnamed ? supersOfUnnamed(session) : session.own.head.extends || session.own.head.implements ? classes.related(session, session.own, 'supertypes', isDeep) : [];
  /** What a class without a name is made of comes first: the enum of a constant, or the type behind `new`, for which the engine answers at that name. */
  async function supersOfUnnamed(session) {
    const { at, file, own } = session; let above = own.isConstant ? { uri: at.uri, type: M.classAt(at.text, own.start, file) } : undefined;
    if (!above) {
      const [item] = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: at.uri.toString() }, position: pointAt(at.text, own.node.name[0]) }).catch(() => undefined) ?? [], uri = item && vscode.Uri.parse(item.uri); if (uri?.scheme !== 'file' || !vscode.workspace.getWorkspaceFolder(uri)) return [];
      const text = uri.toString() === at.uri.toString() ? at.text : await Promise.resolve(vscode.workspace.openTextDocument(uri)).then(document => document.getText().replace(/\r\n/gu, '\n')).catch(() => ''), type = text && M.classAt(text, offsetAt(text, item.selectionRange.start)); if (!type) return [];
      above = { uri, type };
    }
    return [above, ...above.type.head.extends || above.type.head.implements ? await classes.related({ ...session, file: above.type.file, at: { ...at, uri: above.uri, text: above.type.file.text } }, above.type, 'supertypes', true) : []];
  }
  /** The class right above, when it belongs to the project. */
  const above = (supers, own) => { const name = own.kind === 'class' && own.head.extends?.items[0]?.text; return name ? supers.find(({ type }) => !type.isInterface && type.name === M.simpleName(name)) : undefined; };
  function constructorAbove(parent, parameters) {
    const same = parent?.type.members.filter(item => item.kind === 'constructor' && item.parameters.length === parameters.length) ?? [];
    return same.find(item => item.parameters.every((part, index) => M.simpleName(part.type) === M.simpleName(parameters[index]))) ?? same[0];
  }
  const methodAbove = (from, made) => { const same = from?.type.members.filter(item => item.kind === 'method' && item.name === made.name) ?? []; return same.find(item => G.signatureOf(item) === G.signatureOf(made)) ?? same.find(item => item.parameters.length === made.list.length); };
  const labelOf = (made, name = made.name) => { const names = G.parameterNames(made.list); return `${name}(${made.list.map((item, index) => `${names[index]}: ${item.type}`).join(', ')})${made.kind === 'constructor' ? '' : `: ${made.type}`}`; };

  /** Methods from above, each with its owner and with the member of the project that it is. */
  async function entriesOf(session, list, supers) {
    return paired(list, (await overrides(session, list)).made).flatMap((made, index) => {
      if (!made) return [];
      const method = list[index], owner = plainName(method.declaringClass), from = supers.find(({ type }) => type.fullName === owner);
      return [{ id: `method ${index}`, made, method, owner, from, member: methodAbove(from, made), isInterface: method.declaringClassType === 'interface', isMissing: method.unimplemented }];
    });
  }
  /** The methods that a class has from above and doesn't write itself, as rows: {name, label, visibility}. Those of Object are left out. */
  async function inherited(at, file, own) {
    const point = pointAt(at.text, own.node.name[0]), session = { at, file, own, context: { textDocument: { uri: at.uri.toString() }, range: { start: point, end: point }, context: { diagnostics: [] } } };
    const list = (await inheritable(session)).filter(item => plainName(item.declaringClass) !== OBJECT), entries = list.length ? await entriesOf(session, list, await supersOf(session, true)) : [];
    return entries.map(({ made, member, isInterface }) => ({ name: made.name, label: member?.label ?? labelOf(made), visibility: member?.visibility ?? (isInterface ? 'public' : M.visibilityIn(made.modifiers)) }));
  }

  // ----- Override Methods and Implement Methods

  async function inherit(kind) {
    const session = start({ kinds: ['class', 'enum', 'record', 'interface'], message: 'An annotation has no methods to override.', isInmost: true }), { own } = session, isImplement = kind === 'implement', none = isImplement ? 'There is no method to implement here.' : 'There is no method to override here.';
    const list = (await inheritable(session)).filter(item => !isImplement || item.unimplemented || item.declaringClassType === 'interface' || plainName(item.declaringClass) === 'java.lang.Record');
    // A class without a name can't have a constructor.
    const constructors = !isImplement && own.kind === 'class' && !own.isUnnamed ? await superConstructors(session) : [];
    if (!list.length && !constructors.length) throw new Hint(none);
    const supers = await supersOf(session, true), parent = above(supers, own), parentName = own.head.extends?.items[0]?.text;
    const entries = await entriesOf(session, list, supers);
    const library = parentName ? entries.find(item => !item.isInterface && M.simpleName(item.owner) === M.simpleName(parentName))?.owner ?? M.simpleName(parentName) : OBJECT;
    const starts = paired(constructors, (await beginnings(session, constructors)).made).flatMap((made, index) => made && !isOwn(own, made) ? [{ id: `constructor ${index}`, made, begin: constructors[index], owner: parent?.type.fullName ?? library, from: parent, member: constructorAbove(parent, constructors[index].parameters) }] : []);
    const all = [...starts, ...entries]; if (!all.length) throw new Hint(none);
    // Classes of the project first, then those of libraries, java.lang.Object, and the interfaces of libraries.
    const rank = owner => { const index = supers.findIndex(({ type }) => type.fullName === owner), first = all.findIndex(item => item.owner === owner); return index >= 0 ? (supers[index].type.isInterface ? 1000 : 0) + index : (owner === OBJECT ? 4000 : all[first].isInterface ? 5000 : 3000) + first; };
    const orderOf = item => item.begin ? -1 : item.member ? item.member.start : item.owner === OBJECT ? OBJECT_ORDER.indexOf(item.made.name) : all.indexOf(item);
    const isOld = item => item.member?.modifiers.includes('Deprecated') || item.owner === OBJECT && item.made.name === 'finalize';
    const groups = [...new Set(all.map(item => item.owner))].sort((a, b) => rank(a) - rank(b)).map(owner => {
      const rows = all.filter(item => item.owner === owner).sort((a, b) => orderOf(a) - orderOf(b));
      return { id: `class ${owner}`, label: owner, icon: rows[0].isInterface ? 'symbol-interface' : 'symbol-class', rows: rows.map(item => ({ id: item.id, label: item.member?.label ?? labelOf(item.made, item.begin ? M.simpleName(owner) : item.made.name), icon: 'symbol-method', visibility: item.member?.visibility ?? M.visibilityIn(item.made.modifiers), ...item.isMissing ? { isMissing: true } : {}, ...isOld(item) ? { isOld: true } : {} })) };
    });
    const rows = groups.flatMap(group => group.rows), missing = rows.filter(item => item.isMissing).map(item => item.id), { withOverride = true, copyDoc = false, newDoc = false } = kept();
    const answer = await choosing(isImplement ? 'Select Methods to Implement' : 'Select Methods to Override/Implement', [{ kind: 'tree', id: 'methods', label: 'Methods', groups, many: true, classes: true, ...isImplement ? {} : { missing: true }, chosen: isImplement && missing.length ? missing : [rows[0].id] }],
      { feet: [{ id: 'copyDoc', label: 'Copy JavaDoc', on: copyDoc }, { id: 'newDoc', label: 'Generate missing JavaDoc', on: newDoc }, { id: 'withOverride', label: 'Insert @Override', on: withOverride }] });
    if (!answer) return;
    const { values } = answer, chosen = values.methods.map(id => all.find(item => item.id === id)).filter(Boolean); void keep('generate', { withOverride: values.withOverride, copyDoc: values.copyDoc, newDoc: values.newDoc });
    // Only what was chosen, for the imports it needs.
    const methodsChosen = chosen.filter(item => item.method), startsChosen = chosen.filter(item => item.begin), made = await overrides(session, methodsChosen.map(item => item.method)), begun = await beginnings(session, startsChosen.map(item => item.begin)), imports = [...made.imports, ...begun.imports];
    const last = new Map([...paired(methodsChosen.map(item => item.method), made.made).map((item, index) => [methodsChosen[index], item]), ...paired(startsChosen.map(item => item.begin), begun.made).map((item, index) => [startsChosen[index], item])]);
    const docs = values.copyDoc ? await docsAbove(session, chosen) : new Map();
    const texts = chosen.map(item => { const one = last.get(item) ?? item.made; return G.inheritedText(own, one, { isMissing: item.isMissing === true, withOverride: values.withOverride, doc: docs.has(item) ? values.newDoc ? G.fullDoc(docs.get(item), G.parameterNames(one.list)) : docs.get(item) : values.newDoc ? G.emptyDoc(one) : '', base: item.member?.visibility, release: session.release, step: session.step }); });
    await finish(session, texts, { imports: [...imports, ...texts.flatMap(item => item.imports)], label: isImplement ? 'Implement Methods' : 'Override Methods', caretOf: () => { const [first, end] = texts[0].body; return [first, chosen[0].isMissing ? end : first]; } });
  }
  /** The comments of methods above, also of a library whose source is there. */
  async function docsAbove(session, chosen) {
    const docs = new Map(), uris = new Map(), { at, own } = session, outside = chosen.filter(item => !item.from);
    for (const item of chosen) if (item.from && item.member?.doc) docs.set(item, G.docOf(item.from.type, item.member));
    if (!outside.length) return docs;
    const [first] = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: at.uri.toString() }, position: pointAt(at.text, own.node.name[0]) }).catch(() => undefined) ?? [], queue = first ? [first] : [];
    // For a class without a name that is the type it is made of, and no class of its own.
    if (first && own.isUnnamed) uris.set(M.simpleName(first.name ?? ''), first.uri);
    while (queue.length && uris.size < 60) {
      const item = queue.shift();
      for (const other of await request('typeHierarchy/supertypes', { item }).catch(() => undefined) ?? []) { const name = M.simpleName(other.name ?? ''); if (!uris.has(name)) { uris.set(name, other.uri); queue.push(other); } }
    }
    for (const item of outside) {
      const name = M.simpleName(item.owner), uri = uris.get(name); if (!uri) continue;
      const text = await Promise.resolve(vscode.workspace.openTextDocument(vscode.Uri.parse(uri))).then(document => document.getText().replace(/\r\n/gu, '\n')).catch(() => ''), type = text && M.classNamed(text, name);
      const member = type && type.members.find(other => other.doc && other.kind === item.made.kind && (other.kind === 'constructor' || other.name === item.made.name) && other.parameters.length === item.made.list.length); if (member) docs.set(item, G.docOf(type, member));
    }
    return docs;
  }

  // ----- Constructor

  /** What a constructor that begins with one of those above takes and throws. */
  const baseOf = made => { const names = G.parameterNames(made.list); return { parameters: made.list.map((part, index) => ({ type: part.type, name: names[index] })), throws: made.throws }; };
  async function constructor() {
    const session = start({ kinds: ['class', 'enum', 'record'], message: 'An interface has no constructor.' }), { own, step } = session;
    if (own.kind === 'record') return recordConstructor(session);
    let bases = [], imports = [];
    if (own.kind === 'class' && own.head.extends) {
      const list = await superConstructors(session), parent = list.length ? above(await supersOf(session, false), own) : undefined, name = M.simpleName(own.head.extends.items[0].text);
      bases = paired(list, (await beginnings(session, list)).made).flatMap((made, index) => made ? [{ id: `constructor ${index}`, made, begin: list[index], member: constructorAbove(parent, list[index].parameters) }] : []);
      if (bases.length > 1) {
        const rows = bases.map(item => ({ id: item.id, label: item.member?.label ?? labelOf(item.made, name), icon: 'symbol-method', visibility: item.member?.visibility ?? 'public' }));
        const answer = await choosing('Choose Super Class Constructor', [{ kind: 'tree', id: 'constructors', label: 'Constructors', many: true, chosen: [rows[0].id], groups: [{ id: 'parent', label: parent?.type.fullName ?? name, icon: 'symbol-class', rows }] }], { feet: [{ id: 'copyDoc', label: 'Copy JavaDoc', on: kept().copyDoc === true }] });
        if (!answer) return;
        bases = bases.filter(item => answer.values.constructors.includes(item.id)); if (answer.values.copyDoc) for (const item of bases) if (item.member?.doc) item.doc = G.docOf(parent.type, item.member);
      }
      ({ imports } = await beginnings(session, bases.map(item => item.begin)));
    }
    const offered = G.constructorFields(own); let fields = [];
    if (offered.length) {
      const needed = offered.filter(G.isNeeded), answer = await choosing('Choose Fields to Initialize by Constructor', [{ kind: 'tree', id: 'fields', label: 'Fields', many: true, empty: true, groups: [groupOf(own, offered.map(fieldRow))], chosen: (needed.length ? needed : offered.slice(0, 1)).map(item => idOf('field', item)) }], { none: true });
      if (!answer) return;
      fields = offered.filter(item => answer.values.fields.includes(idOf('field', item)));
    }
    const typesOf = list => G.signatureOf({ name: '', parameters: list }), texts = (bases.length ? bases : [undefined]).map(item => {
      const base = item && baseOf(item.made);
      return { types: typesOf([...base?.parameters ?? [], ...fields]), text: `${item?.doc ? `${item.doc}\n` : ''}${G.constructorText(own, fields, { step, base })}` };
    });
    if (texts.some(({ types }) => own.members.some(item => item.kind === 'constructor' && typesOf(item.parameters) === types))) throw new Hint('The class already has a constructor with these parameters.');
    await finish(session, texts, { imports, label: 'Constructor' });
  }
  /** The constructor for every field, or the one for none, without a window (Generate 'All-Args Constructor' of command completion). The caret goes to the empty line below. */
  async function constructorAtOnce(isAll) {
    const session = start({ kinds: ['class', 'enum'], message: 'Only classes and enums get this constructor.' }), { own, step } = session, fields = isAll ? G.constructorFields(own) : [], typesOf = list => G.signatureOf({ name: '', parameters: list }); let base, imports = [];
    // A class above that can't be made without values gets those of its shortest constructor.
    const parents = own.kind === 'class' && own.head.extends ? await superConstructors(session) : [];
    if (parents.length && parents.every(item => item.parameters.length)) {
      const shortest = parents.reduce((found, item) => item.parameters.length < found.parameters.length ? item : found), begun = await beginnings(session, [shortest]), [made] = paired([shortest], begun.made);
      if (made) { ({ imports } = begun); base = baseOf(made); }
    }
    if (own.members.some(item => item.kind === 'constructor' && typesOf(item.parameters) === typesOf([...base?.parameters ?? [], ...fields]))) throw new Hint('The class already has a constructor with these parameters.');
    await finish(session, [{ text: G.constructorText(own, fields, { step, base }) }], { imports, label: 'Constructor', isBelow: true });
  }
  async function recordConstructor(session) {
    const { own, step } = session, parts = G.componentsOf(own), typesOf = list => G.signatureOf({ name: '', parameters: list });
    if (own.members.some(item => item.kind === 'constructor' && (typesOf(item.parameters) === typesOf(parts) || /^\s*\{/u.test(own.file.text.slice(item.nameAt[1]))))) throw new Hint('The record already has this constructor.');
    const answer = await ask({ title: 'Generate Records Constructor', width: 260, ok: 'Generate', help: false, items: [{ kind: 'radio', id: 'kind', value: 'compact', options: [{ id: 'compact', label: 'Compact constructor' }, { id: 'canonical', label: 'Canonical constructor' }, { id: 'custom', label: 'Custom…', off: true }] }] });
    if (answer) await finish(session, [{ text: answer.values.kind === 'canonical' ? G.constructorText(own, parts, { step }) : G.compactText(own) }], { label: 'Constructor' });
  }

  // ----- Getter, Setter, Getter and Setter

  async function accessors(kind) {
    const session = start(), { own, step } = session, { title, none } = ACCESSORS[kind], offered = G.accessorFields(own, kind), isBoth = kind === 'both'; if (!offered.length) throw new Hint(none);
    const template = (id, label, options) => ({ kind: 'list', id, label: isBoth ? label : 'Template:', value: valid(options, kept()[id], 'default'), options, more: true, beside: isBoth ? 92 : 62 });
    // The window is about the field the caret stands in: the commands at a field's type come here. Elsewhere the first field is chosen.
    const { caret } = session.at, holds = (from, to) => from <= caret && caret < to, first = offered.find(field => holds(...field.nameAt)) ?? offered.find(field => field.node && holds(field.node.start, field.stop ?? field.node.end)) ?? offered[0];
    const answer = await choosing(title, [...kind !== 'set' ? [template('getter', 'Getter template:', GETTERS)] : [], ...kind !== 'get' ? [template('setter', 'Setter template:', SETTERS)] : [], { kind: 'tree', id: 'fields', label: 'Fields', many: true, groups: [groupOf(own, offered.map(fieldRow))], chosen: [idOf('field', first)] }], { help: true, feet: [{ id: 'annotations', label: 'Copy all annotations', off: true }] });
    if (!answer) return;
    const { values } = answer, lacks = { get: G.accessorFields(own, 'get').map(item => item.name), set: G.accessorFields(own, 'set').map(item => item.name) }; void keep('generate', { ...values.getter ? { getter: values.getter } : {}, ...values.setter ? { setter: values.setter } : {} });
    const texts = offered.filter(item => values.fields.includes(idOf('field', item))).flatMap(field => [...kind !== 'set' && lacks.get.includes(field.name) ? [{ text: G.getterText(own, field, { template: values.getter, step }) }] : [], ...kind !== 'get' && lacks.set.includes(field.name) ? [{ text: G.setterText(own, field, { template: values.setter, step }) }] : []]);
    await finish(session, texts, { label: isBoth ? 'Getter and Setter' : kind === 'get' ? 'Getter' : 'Setter' });
  }

  // ----- equals() and hashCode(), toString()

  const methodOf = (own, name, types) => own.members.find(item => item.kind === 'method' && G.signatureOf(item) === `${name}(${types})`);
  /** The names of the fields whose type is an enum: these are compared with ==. */
  async function enumsOf(session, fields) {
    const found = new Set(), known = new Map(), read = classes.readFor(session);
    for (const field of fields) {
      if (!isObject(field.type) || field.type.includes('<') || KNOWN.has(M.simpleName(field.type)) || field.typeAt === undefined) continue;
      if (!known.has(field.type)) { const type = await methods.meaningOf({ ...session, read }, session.at.uri, session.at.text, field.typeAt + field.type.lastIndexOf('.') + 1).catch(() => undefined); known.set(field.type, type?.isType === true && type.type.kind === 'enum'); }
      if (known.get(field.type)) found.add(field.name);
    }
    return found;
  }
  async function equals() {
    const session = start({ kinds: ['class', 'record'], message: 'equals() and hashCode() are only written for classes and records.' }), { own, step } = session, title = 'Generate equals() and hashCode()', fields = G.instanceFields(own);
    if (!fields.length) throw new Hint('There is no field here that equals() and hashCode() could compare.');
    const removed = [methodOf(own, 'equals', 'Object'), methodOf(own, 'hashCode', '')].filter(Boolean);
    if (removed.length && (await vscode.window.showWarningMessage(title, { modal: true, detail: `${own.fullName} already has ${removed.map(item => `${item.name}()`).join(' and ')}. Delete ${removed.length > 1 ? 'them' : 'it'} and write new ones?` }, { title: 'Yes' }, { title: 'No', isCloseAffordance: true }))?.title !== 'Yes') return;
    const isFilled = field => field.isFinal && field.value !== undefined && field.value !== 'null' || field.start !== undefined && /@(?:[\w$]+\.)*(?:NotNull|NonNull|Nonnull)\b/u.test(own.file.text.slice(field.start, field.typeAt));
    const before = kept(); let values = { template: valid(EQUALS, before.equals, 'objects'), compare: before.compare === 'instanceof' ? 'instanceof' : 'class', useGetters: before.useGetters === true }, page = 1;
    const chosen = { equals: fields, hash: fields, nonNull: fields.filter(isFilled) };
    const listFor = id => id === 'equals' ? fields : id === 'hash' ? chosen.equals : chosen.equals.filter(field => isObject(field.type));
    const HEADS = { equals: 'Choose fields to be included in equals()', hash: 'Choose fields to be included in hashCode()', nonNull: 'Select all non-null fields' };
    for (;;) {
      if (page === 1) {
        const answer = await ask({ title, width: 442, height: 322, ok: 'Next', focus: 'ok', items: [{ kind: 'list', id: 'template', label: 'Template:', value: values.template, options: EQUALS, more: true, beside: 62 },
          { kind: 'radio', id: 'compare', label: 'For class type comparison in equals() method generate:', value: values.compare, options: [{ id: 'instanceof', label: 'instanceof expression' }, { id: 'class', label: 'getClass() comparison expression' }] }, { kind: 'check', id: 'useGetters', label: 'Use getters when available', on: values.useGetters }] });
        if (!answer) return; ({ values } = answer); page = 2; continue;
      }
      // Which fields are never null only matters to the older template.
      const pages = ['equals', 'hash', ...values.template === 'default' && listFor('nonNull').length ? ['nonNull'] : []], id = pages[page - 2]; if (!id) break;
      const list = listFor(id), answer = await ask({ title, width: 442, height: 322, ok: page === pages.length + 1 && id !== 'equals' ? 'Create' : 'Next', back: true, focus: id, items: [{ kind: 'line', text: HEADS[id] }, { kind: 'members', id, rows: list.map(field => ({ ...fieldRow(field), on: chosen[id].includes(field) })), height: 192 }] });
      if (!answer) return;
      chosen[id] = list.filter(field => answer.values[id].on.includes(idOf('field', field))); if (id === 'equals') chosen.hash = chosen.equals;
      page += answer.action === 'back' ? -1 : 1;
    }
    void keep('generate', { equals: values.template, compare: values.compare, useGetters: values.useGetters });
    const hasParent = own.kind === 'class' && own.head.extends !== undefined, listed = hasParent ? await inheritable(session).catch(() => []) : [], supers = hasParent && removed.length ? await supersOf(session, true) : [];
    // A method that goes away hides the one above it from the engine's list.
    const isAbove = (name, types) => removed.some(item => item.name === name) ? supers.some(({ type }) => !type.isInterface && methodOf(type, name, types)) : listed.some(item => item.name === name && item.parameters.join() === types && !item.unimplemented && plainName(item.declaringClass) !== OBJECT);
    const given = { template: values.template, useGetters: values.useGetters, nonNull: new Set(chosen.nonNull.map(item => item.name)), release: session.release, step };
    const texts = [G.equalsText(own, chosen.equals, { ...given, byInstance: values.compare === 'instanceof', enums: await enumsOf(session, chosen.equals), above: isAbove('equals', 'Object') }), G.hashText(own, chosen.hash, { ...given, above: isAbove('hashCode', '') })];
    await finish(session, texts, { imports: texts.flatMap(item => item.imports), removed, label: 'equals() and hashCode()' });
  }
  async function string() {
    const session = start({ kinds: ['class', 'enum', 'record'], message: 'toString() is only written for classes, enums and records.' }), { own, step } = session, fields = G.instanceFields(own), supers = own.kind === 'class' && own.head.extends ? await supersOf(session, true) : [];
    const isSeen = (type, field) => ['public', 'protected'].includes(field.visibility) || field.visibility === 'package' && type.file.package === own.file.package;
    const outer = supers.filter(({ type }) => !type.isInterface).flatMap(({ type }, index) => { const list = G.instanceFields(type).filter(field => isSeen(type, field)).map(field => ({ field, row: { ...fieldRow(field), id: `${index} ${idOf('field', field)}` } })); return list.length ? [{ type, list }] : []; });
    const answer = await choosing('Generate toString()', [{ kind: 'list', id: 'template', label: 'Template:', value: valid(STRINGS, kept().string, 'concat'), options: STRINGS, more: 'Settings…', beside: 62 },
      { kind: 'tree', id: 'fields', label: 'Fields', many: true, empty: true, groups: [groupOf(own, fields.map(fieldRow)), ...outer.map(({ type, list }) => ({ id: `class ${type.fullName}`, label: type.fullName, icon: 'symbol-class', rows: list.map(item => item.row) }))], chosen: fields.map(field => idOf('field', field)) }], { help: true, none: true, feet: [{ id: 'withOverride', label: 'Insert @Override', on: kept().withOverride !== false }] });
    if (!answer) return;
    const { values } = answer, old = methodOf(own, 'toString', ''); void keep('generate', { string: values.template, withOverride: values.withOverride });
    if (old && await vscode.window.showWarningMessage('Method Already Exists', { modal: true, detail: 'This class already has toString(). Replace it?' }, 'Yes') !== 'Yes') return;
    const chosen = [...fields.filter(field => values.fields.includes(idOf('field', field))), ...outer.flatMap(({ list }) => list.filter(item => values.fields.includes(item.row.id)).map(item => item.field))], made = G.stringText(own, chosen, { template: values.template, withOverride: values.withOverride, step });
    await finish(session, [made], { imports: made.imports, removed: old ? [old] : [], label: 'toString()', caretOf: text => { const at = text.indexOf('toString('); return [at, at]; } });
  }

  // ----- Delegate Methods

  async function delegate() {
    const session = start({ kinds: ['class', 'enum', 'record'], message: 'An interface can\'t pass calls on.' }), { own, step, context } = session, found = (await request('java/checkDelegateMethodsStatus', context).catch(() => undefined))?.delegateFields ?? [];
    const targets = own.members.filter(item => item.kind === 'field').flatMap(field => { const item = found.find(other => other.field?.name === field.name); return item?.delegateMethods?.length ? [{ ...item, name: field.name, row: fieldRow(field), type: field.type }] : []; }); if (!targets.length) throw new Hint('There is no field here whose methods could be called.');
    const first = await choosing('Select Target to Generate Delegates for', [{ kind: 'tree', id: 'target', label: 'Targets', groups: [groupOf(own, targets.map(item => item.row))], chosen: [targets[0].row.id] }]); if (!first) return;
    const target = targets.find(item => item.row.id === first.values.target[0]), passed = list => madeBy(session, 'java/generateDelegateMethods', { context, delegateEntries: list.map(method => ({ field: target.field, delegateMethod: method })) });
    const ownerOf = method => plainName(/^L([^;<]+)/u.exec(method.bindingKey ?? '')?.[1]?.replaceAll('/', '.') ?? M.simpleName(target.type));
    const entries = paired(target.delegateMethods, (await passed(target.delegateMethods)).made).flatMap((made, index) => made && !isOwn(own, made) ? [{ id: `method ${index}`, made, method: target.delegateMethods[index], owner: ownerOf(target.delegateMethods[index]) }] : []); if (!entries.length) throw new Hint('The class already has all methods of this field.');
    const groups = [...new Set(entries.map(item => item.owner))].map(owner => ({ id: `class ${owner}`, label: owner, icon: 'symbol-class', rows: entries.filter(item => item.owner === owner).map(item => ({ id: item.id, label: labelOf(item.made), icon: 'symbol-method', visibility: 'public' })) }));
    const answer = await choosing('Select Methods to Generate Delegates for', [{ kind: 'tree', id: 'methods', label: 'Methods', many: true, classes: true, groups, chosen: entries.map(item => item.id) }], { feet: [{ id: 'copyDoc', label: 'Copy JavaDoc', off: true }] }); if (!answer) return;
    const chosen = answer.values.methods.map(id => entries.find(item => item.id === id)).filter(Boolean), { made, imports } = await passed(chosen.map(item => item.method)), last = paired(chosen.map(item => item.method), made);
    // A parameter must not hide the field.
    const texts = chosen.map((item, index) => { const one = last[index] ?? item.made; return G.inheritedText(own, one, { withOverride: false, step, names: G.parameterNames(one.list, [target.name]) }); });
    await finish(session, texts, { imports, label: 'Delegate Methods' });
  }

  // ----- Generate

  /** The rows that fit the place of the caret. Answers what was chosen, to be run when the popup is done. */
  async function choose() {
    const at = place(), own = M.classAt(at.text, at.caret), isUnnamed = M.unnamedAt(at.text, at.caret) !== undefined, isInside = own !== undefined && own.at <= at.caret && at.caret <= own.end, rows = [], add = (label, run, more = {}) => rows.push({ ...more, label, run });
    if (isInside && ['class', 'enum', 'record'].includes(own.kind)) {
      const canSet = G.accessorFields(own, 'set').length > 0, hasParents = isUnnamed || own.kind === 'record' || own.kind === 'class' && (own.head.extends ?? own.head.implements) !== undefined;
      // The popup doesn't wait long for what there is to implement.
      const listed = hasParents ? await soon(inheritable(start({ isInmost: true })), 700) : [];
      add('Constructor', constructor);
      if (G.accessorFields(own, 'get').length) add('Getter', () => accessors('get'));
      if (canSet) { add('Setter', () => accessors('set')); add('Getter and Setter', () => accessors('both')); }
      if (own.kind !== 'enum' && G.instanceFields(own).length) add('equals() and hashCode()', equals);
      add('toString()', string);
      add('Override Methods…', () => inherit('override'), { key: 'Ctrl+O', line: true });
      if (own.kind === 'record' && !isUnnamed || !listed || listed.some(item => item.unimplemented || item.declaringClassType === 'interface')) add('Implement Methods…', () => inherit('implement'), { key: 'Ctrl+I' });
      if (own.members.some(item => item.kind === 'field' && isObject(item.type))) add('Delegate Methods…', delegate);
    }
    if (isInside) add('Test…', () => execute('rocketbrain.java.createTest'));
    add('Copyright', undefined, { off: true, line: rows.length > 0 });
    const chosen = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Generate', plain: true, rows: rows.map(({ run, ...row }) => row) });
    return rows[chosen]?.run;
  }

  // Command completion starts each of them by its name (command-completion-vscode.js).
  const named = { all: () => constructorAtOnce(true), none: () => constructorAtOnce(false), constructor, getter: () => accessors('get'), setter: () => accessors('set'), accessors: () => accessors('both'), equals, string };
  java.generateMember = kind => tools.command('generateMember', async () => named[kind]?.())();

  return { choose, constructor, getter: () => accessors('get'), setter: () => accessors('set'), accessors: () => accessors('both'), equals, string, override: () => inherit('override'), implement: () => inherit('implement'), delegate, inherited };
}

module.exports = { createGenerateWindows };
