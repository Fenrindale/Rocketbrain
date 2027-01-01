'use strict';

// Introduce Variable, Constant, Field, Parameter and Extract Method of the desktop build: the name is written in the editor first,
// and the same key once more opens the window (docs/desktop-03200-refactoring-windows.md).

const { changed, constantNames, declarationAt, delegateEdit, expressionsAt, fieldEdits, givenName, isName, methodAround, methodEdits, methodNames, moved, movedPlaces, namePlaces, needsOf, replacedPlaces, signatureText, smallChange, splitType, staticNeeds, valueNames } = require('./introduce');
const { javaFile } = require('./java-syntax');
const { CHANGED, DESKTOP, Hint } = require('./refactoring-flows');
const { separateCalls, duplicateEdits } = require('./method-duplicates');
const { tidy } = require('./signature-window');
const { takenAt } = require('./taken-names');
const { selectIn, writeStep } = require('../one-step-edit');

const TITLES = { variable: 'Introduce Variable', constant: 'Introduce Constant', field: 'Introduce Field', parameter: 'Introduce Parameter', method: 'Extract Method' };
const PLACES = { method: 'Current method', declaration: 'Field declaration', constructor: 'Class constructors' };
const VISIBILITY = [{ id: 'private', label: 'Private' }, { id: 'package', label: 'Package local' }, { id: 'protected', label: 'Protected' }, { id: 'public', label: 'Public' }];
const REFUSED = {
  variable: 'This can\'t become a variable. Choose a whole expression that has a value.', constant: 'This can\'t become a constant, because it needs something that is only known while the program runs.',
  field: 'This can\'t become a field. Choose a whole expression that has a value.', parameter: 'This can\'t become a parameter. Choose a whole expression inside a method.', method: 'This can\'t become a method. Choose whole statements or one expression.'
};
const word = visibility => visibility === 'package' ? '' : visibility;
/** The line of a new parameter in the description of its method, which the engine writes with its own name. */
const describedPlaces = (text, was, name) => was === name ? [] : [...text.matchAll(new RegExp(`(@param[ \\t]+)${was.replaceAll('$', '\\$')}(?![\\p{L}\\p{N}_$])(?:[ \\t]+TODO\\b)?`, 'gu'))].map(match => ({ start: match.index + match[1].length, end: match.index + match[0].length, text: name }));
const described = (text, was, name) => changed(text, describedPlaces(text, was, name));
const badName = name => isName(name) ? undefined : name ? `'${name}' can't be a name in Java.` : 'A name is missing.';

function createIntroduce(tools, shown) {
  const { engine, textAfter, ask, choose, settings, keep, baseOf, methodLabel } = tools;

  /** What is introduced: the selection, or one of the expressions around the caret. */
  async function expression(at, kind) {
    const { text } = at;
    let { start, end } = at;
    if (start !== end) {
      while (start < end && /\s/u.test(text[start])) start++;
      while (end > start && (/\s/u.test(text[end - 1]) || !['method', 'function'].includes(kind) && text[end - 1] === ';')) end--;
      if (start < end) return [start, end];
    }
    const list = expressionsAt(text, at.caret);
    if (!list.length) throw new Hint(kind === 'method' ? 'Select the code that should become a method.' : 'There is no expression at the caret.');
    const index = list.length === 1 ? 0 : await choose('Expressions', list.map(item => ({ label: item.label, keep: [[item.start, item.end]] })));
    return index === undefined ? undefined : [list[index].start, list[index].end];
  }

  /** Names that are not taken around a place. */
  function free(names, kind, at, range, fallback) {
    const { parts, tokens } = javaFile(at.text), method = kind === 'variable' || kind === 'parameter' ? methodAround(parts, range[0]) : undefined;
    const taken = new Set(tokens.filter((token, index) => (!method || token.start >= method.start && token.end <= method.end) && (kind === 'method') === (tokens[index + 1]?.value === '(') && !['.', '::'].includes(tokens[index - 1]?.value)).map(token => token.value));
    // A variable gets a number behind a name that is taken, as in the original: `int i1 = i;`.
    const numbered = name => { let word = name; for (let count = 1; taken.has(word); count++) word = `${name}${count}`; return word; }, list = method ? [...new Set(names.map(numbered))] : names.filter(name => !taken.has(name));
    return list.length ? list : [fallback];
  }

  const COMMANDS = { variable: state => state.all ? 'extractVariableAllOccurrence' : 'extractVariable', constant: () => 'extractConstant', field: () => 'extractField', parameter: () => 'introduceParameter', method: () => 'extractMethod' };
  const answerOf = async (kind, at, range, state) => {
    if (state.functional) return state.functional.answer(state);
    if (kind !== 'parameter') return textAfter(at, await engine(COMMANDS[kind](state), at, range, kind === 'field' ? [PLACES[state.place]] : []));
    if (state.base) return byHead(at, range, state.base);
    const answer = await engine('introduceParameter', at, range).then(found => textAfter(at, found)).catch(error => { if (error instanceof Hint) return undefined; throw error; });
    return answer?.name ? answer : byHead(at, range);
  };
  /** The change that gives a method one more parameter, and each call its value. file: what changes in the file itself. */
  async function withParameter(at, head, { type, name, value }) {
    const context = tools.context(head.uri, head.text, head.offset, head.offset), info = await tools.request('java/getChangeSignatureInfo', context); if (info?.errorMessage || !info?.methodIdentifier) throw new Hint(info?.errorMessage || REFUSED.parameter);
    const parameters = info.parameters.map((item, index) => ({ type: item.type, name: item.name, defaultValue: '', originalIndex: index }));
    // Any number of values can only stand at the end.
    parameters.splice(parameters.at(-1)?.type.endsWith('...') ? -1 : parameters.length, 0, { type, name, defaultValue: value, originalIndex: -1 });
    const result = await tools.request('java/getRefactorEdit', { command: 'changeSignature', context, options: at.options, commandArguments: [info.methodIdentifier, false, info.methodName, info.modifier, info.returnType, parameters, info.exceptions ?? [], false] });
    if (result?.errorMessage) throw new Hint(result.errorMessage);
    const plan = tidy(await tools.planOf(result?.edit), at.uri.toString(), [], at.options); return { plan, file: plan.files.find(item => item.uri.toString() === at.uri.toString()) };
  }
  /**
   * A new parameter through the head of the method. The engine has no answer of its own when the method is overridden, overrides
   * another one, or when the value uses the other parameters.
   */
  async function byHead(at, range, base) {
    const method = methodAround(javaFile(at.text).parts, range[0]), guess = await textAfter(at, await engine('extractVariable', at, range)); if (!method || !guess?.name) return undefined;
    const type = declarationAt(guess.after, namePlaces(at.text, guess.after, smallChange(at.text, guess.after), guess.name, guess.near)[0]?.[0] ?? guess.near)?.type; if (!type) return undefined;
    const taken = takenAt(at.text, range[0]), selected = at.text.slice(...range); let { name } = guess;
    for (let count = 2; taken.has(name); count++) name = `${guess.name}${count}`;
    const { plan, file } = await withParameter(at, base ?? { uri: at.uri, text: at.text, offset: method.name[0] }, { type, name, value: selected }); if (!file) return undefined;
    const start = moved(range[0], file.edits), end = start + selected.length; if (file.after.slice(start, end) !== selected) return undefined;
    const after = changed(file.after, [{ start, end, text: name }]);
    return { plan: { ...plan, files: plan.files.map(item => item === file ? { ...file, after, edits: smallChange(file.before, after).edits } : item) }, after, name, near: start };
  }

  /**
   * The text with the new thing in it, as the engine writes it and as the state asks for it.
   * names: the places of the name; declared: the number of the one that declares it; used: the one at the selection.
   */
  async function make(kind, at, range, state) {
    const answer = await answerOf(kind, at, range, state);
    if (!answer?.name) throw new Hint(REFUSED[kind]);
    const { plan, near } = answer, selected = at.text.slice(...range);
    let { after } = answer, places = namePlaces(at.text, after, smallChange(at.text, after), answer.name, near, kind === 'method');
    const step = (edits, name = after.slice(...places[0])) => { const next = movedPlaces(places, name, edits); after = changed(after, [...edits, ...name === after.slice(...places[0]) ? [] : places.map(([start, end]) => ({ start, end, text: name }))]); places = next; };
    const wanted = { variable: 'local', constant: 'field', field: 'field', parameter: 'parameter', method: 'method' }[kind];
    const declaredIndex = () => Math.max(0, places.findIndex(([start]) => { const found = declarationAt(after, start); return found?.kind === wanted && found.name?.[0] === start; }));
    const type = declarationAt(after, places[declaredIndex()][0])?.type ?? '';
    const names = kind === 'constant' ? constantNames(selected, type) : kind === 'method' ? methodNames(selected, type, givenName(at.text, range[0])) : valueNames(state.functional ? '' : selected, type);
    const choices = free(names, kind, at, range, answer.name), name = state.name ?? choices[0];

    if (kind === 'constant' && !state.all) {
      // The engine takes every place with the same value.
      const index = declaredIndex(), uses = places.filter((_, one) => one !== index), old = replacedPlaces(at.text, after, selected, uses, declarationAt(after, places[index][0]));
      if (!old && uses.length > 1) throw new Hint('These places can\'t be told apart here. Replace all of them instead.');
      const others = uses.flatMap(([start, end], one) => old && old[one][0] !== range[0] ? [{ start, end, text: at.text.slice(...old[one]) }] : []);
      if (others.length && others.length < uses.length) { after = changed(after, others); places = namePlaces(at.text, after, smallChange(at.text, after), answer.name); }
    }
    if (kind === 'constant' || kind === 'field') step(fieldEdits(after, places[declaredIndex()][0], { visibility: word(state.visibility), isFinal: kind === 'constant' || state.final === true && state.place !== 'method' }));
    if (kind === 'method' && (state.visibility || state.isStatic || state.parameters)) {
      const at0 = places[declaredIndex()][0], needs = state.isStatic ? staticNeeds(after, at0) ?? [] : [], first = declarationAt(after, at0).node.parameters.map((item, from) => ({ from, name: after.slice(...item.name), type: item.type, on: true }));
      step(methodEdits(after, at0, { callEnds: new Set(places.map(([, end]) => end)), visibility: word(state.visibility ?? 'private'), ...state.isStatic ? { isStatic: true } : {}, parameters: state.parameters?.(first, needs) ?? [...first, ...needs.map(item => ({ from: -1, on: true, value: item.name, ...item }))] }));
    }
    if (name !== answer.name) {
      const was = answer.name; step([], name);
      if (kind === 'parameter') step(describedPlaces(after, was, name));
    }
    let files = plan.files.filter(file => file.uri.toString() !== at.uri.toString());
    if (kind === 'parameter') {
      if (state.delegate) {
        // The callers keep what they call: only the method itself changes.
        const method = methodAround(javaFile(at.text).parts, range[0]), change = smallChange(at.text, after);
        after = changed(at.text, change.edits.filter(edit => edit.start >= method.start && edit.end <= method.end)); files = [];
        places = namePlaces(at.text, after, smallChange(at.text, after), name);
        step([...state.functional?.imports ?? [], delegateEdit(at.text, method, state.functional?.delegated ?? selected)]);
      }
      if (state.final) { const item = declarationAt(after, places[declaredIndex()][0]); step([{ start: item.start, end: item.start, text: 'final ' }]); }
      files = files.map(file => { const here = namePlaces(file.before, file.after, smallChange(file.before, file.after), answer.name), next = described(changed(file.after, here.map(([start, end]) => ({ start, end, text: name }))), answer.name, name); return { ...file, after: next, ...smallChange(file.before, next) }; });
    }
    let duplicates;
    if (kind === 'method' && places.length > 2) {
      const split = separateCalls(at.text, after, range, places, declaredIndex());
      if (!split) throw new Hint('The extracted calls cannot be matched to the original code. Try selecting a smaller fragment.');
      ({ after, places, duplicates } = split);
    }
    const { edits } = smallChange(at.text, after), declared = declaredIndex(), spot = moved(range[0], edits), rest = places.map((place, index) => ({ place, index })).filter(item => item.index !== declared);
    const used = rest.sort((a, b) => Math.abs(a.place[0] - spot) - Math.abs(b.place[0] - spot))[0]?.index;
    return { after, edits, names: places, name, choices, type, declared, used, duplicates, declaration: declarationAt(after, places[declared][0]), files, selected, conflicts: answer.conflicts ?? [] };
  }

  const startState = (kind, at, range) => {
    const own = settings()[kind] ?? {}, needs = needsOf(at.text, ...range);
    if (kind === 'constant') {
      const name = [...needs.variables, ...needs.parameters, ...needs.own][0];
      if (name) throw new Hint(`The value uses '${name}', so it can't become a constant.`);
      return { visibility: own.visibility ?? 'public' };
    }
    if (kind === 'field') return { visibility: own.visibility ?? 'private', place: 'method', final: false, needs };
    if (kind === 'method') return { visibility: own.visibility ?? 'private', isStatic: false };
    if (kind === 'parameter') {
      if (needs.variables.length) throw new Hint(`The value uses the variable '${needs.variables[0]}', which the callers don't have.`);
      // Callers don't have the other parameters either, so the old head of the method has to stay.
      return { delegate: needs.parameters.length > 0, always: needs.parameters.length > 0, final: own.final === true };
    }
    return { final: own.final === true, isVar: own.isVar === true };
  };

  /** How often the same value stands there, when more than one place could be meant. */
  async function occurrences(kind, at, range, state) {
    if (kind !== 'variable' && kind !== 'constant') return true;
    const all = await answerOf(kind, at, range, { ...state, all: true });
    if (!all?.name) { if (kind === 'variable') return true; throw new Hint(REFUSED[kind]); }
    const names = namePlaces(at.text, all.after, smallChange(at.text, all.after), all.name, all.near), found = names.map(([start]) => declarationAt(all.after, start)), own = found.findIndex((item, index) => item?.name?.[0] === names[index][0]);
    const uses = names.filter((_, index) => index !== own);
    if (own < 0 || uses.length < 2) { state.all = true; return true; }
    const same = replacedPlaces(at.text, all.after, at.text.slice(...range), uses, found[own]);
    const index = await choose('Multiple occurrences found', [{ label: 'Replace this occurrence only', keep: [range] }, { label: `Replace all ${uses.length} occurrences`, keep: same ?? [range] }]);
    if (index === undefined) return false;
    state.all = index === 1;
    return true;
  }
  /** A method that overrides another one gets the parameter together with that one: the engine can't change it alone. */
  async function overridden(at, range, state) {
    const method = methodAround(javaFile(at.text).parts, range[0]), base = method?.name && !method.isConstructor && await baseOf({ uri: at.uri, text: at.text, offset: method.name[0] });
    if (!base) return true;
    if (base.isLibrary) throw new Hint('This method overrides one of a library and can\'t get a parameter.');
    if (state.always) throw new Hint('The value uses parameters of the method, and the callers of the overridden one don\'t know them.');
    if (await choose('Choose Method to Add Parameter', [{ label: methodLabel(at.text, method.name[0]).label, keep: [method.name] }], { label: 'Refactor super method', on: true, off: true }) === undefined) return false;
    Object.assign(state, { base, delegate: false }); return true;
  }
  /** Whether a value says too little for 'var'. */
  const needsType = value => /^(?:null|\{|\(?[^()]*\)?\s*->)|::/u.test(value) || /^new\b[^(]*<\s*>/u.test(value);
  function request(kind, at, state, made) {
    const { edits, names, choices, declared, used, declaration } = made, primary = kind === 'variable' ? declared : used ?? declared;
    const base = { uri: at.uri.toString(), kind, edits, names, primary, choices: [made.name, ...choices.filter(name => name !== made.name)], ...used === undefined ? {} : { caret: used } };
    if (state.functional && kind === 'variable') return base;
    if (kind === 'variable') {
      const { typeStart: start, typeEnd: end } = declaration, value = made.selected;
      return { ...base, sign: 'gear', hint: 'Alt+Shift+O opens the options', options: [{ id: 'final', label: 'Declare final', on: state.final, start, end: start, text: 'final ' },
        { id: 'isVar', label: 'Declare var type', on: state.isVar, off: needsType(value), start, end, text: 'var' }] };
    }
    if (kind === 'constant') return { ...base, window: true, balloon: [declaration.start, declaration.end], hint: 'Ctrl+Alt+C opens the window with more choices', options: [{ id: 'move', label: 'Move to another class', off: true }] };
    if (kind === 'field') return { ...base, window: true, balloon: [declaration.start, declaration.end], hint: 'Ctrl+Alt+F opens the window with more choices' };
    if (kind === 'parameter') return { ...base, window: !state.functional, back: true, sign: 'delegate', marks: [[declaration.start, declaration.end]], hint: `Alt+Shift+O keeps the old method as well${state.functional ? '' : ', Ctrl+Alt+P opens the window'}`, options: [{ id: 'delegate', label: 'Delegate', on: state.delegate, off: state.always || !!state.base, again: true }] };
    return { ...base, window: true, sign: 'gear', marks: [[declaration.start, declaration.end]], link: { label: 'More options', key: 'Ctrl+Alt+M' }, options: [staticOption(state, made)] };
  }
  const staticOption = (state, made) => {
    const needs = state.needs ??= { list: staticNeeds(made.after, made.names[made.declared][0]) };
    return { id: 'static', label: needs.list?.length ? 'Make static and pass fields' : 'Make static', on: state.isStatic, off: !needs.list || made.declaration.modifiers.includes('static') && !state.isStatic, again: true };
  };
  const planWith = (at, made) => ({ files: [...made.edits.length ? [{ uri: at.uri, before: at.text, after: made.after, edits: made.edits }] : [], ...made.files], resources: [] });

  // ----- The windows
  const nameField = (made, width) => ({ kind: 'field', id: 'name', label: 'Name:', value: made.name, names: made.choices, width });
  const visibilities = (value, extra = []) => ({ kind: 'radio', id: 'visibility', label: 'Visibility', value, options: [...extra, ...VISIBILITY] });
  async function constantWindow(at, range, state, made) {
    const owner = javaFile(at.text).parts.filter(node => node.type === 'type' && node.start <= range[0] && range[1] <= node.end).map(node => at.text.slice(...node.name)), name = /^[ \t]*package\s+([\w.]+)/mu.exec(at.text)?.[1];
    const answer = await ask({ title: TITLES.constant, width: 269, ok: 'OK', focus: 'name', items: [{ kind: 'label', text: `Constant (static final field) of type:  ${made.type}` }, nameField(made),
      { kind: 'field', id: 'owner', label: 'Extract to class (fully qualified name):', value: [name, ...owner].filter(Boolean).join('.'), off: true, more: true }, { kind: 'check', id: 'enum', label: 'Extract as enum constant', off: true },
      visibilities(state.visibility, [{ id: 'escalate', label: 'Escalate', off: true }])] }, ({ name: value }) => ({ error: badName(value), block: !!badName(value) }));
    return answer && { visibility: answer.values.visibility, name: answer.values.name };
  }
  async function fieldWindow(at, range, state, made) {
    const { needs } = state, bound = needs.variables.length > 0 || needs.parameters.length > 0, inMethod = !!methodAround(javaFile(at.text).parts, range[0]);
    const answer = await ask({ title: TITLES.field, width: 346, ok: 'OK', focus: 'name', items: [{ kind: 'list', id: 'type', label: 'Field of type:', value: made.type, options: [{ id: made.type, label: made.type }] }, nameField(made),
      { kind: 'row', items: [{ kind: 'radio', id: 'place', label: 'Initialize in', value: state.place, options: [{ id: 'method', label: 'Current method', off: !inMethod }, { id: 'declaration', label: 'Field declaration', off: bound }, { id: 'constructor', label: 'Class constructor(s)', off: bound }] }, visibilities(state.visibility)] },
      { kind: 'check', id: 'final', label: 'Declare final', on: state.final }] }, ({ name, place }) => ({ error: badName(name), block: !!badName(name), off: place === 'method' ? ['final'] : [] }));
    return answer && { visibility: answer.values.visibility, name: answer.values.name, place: answer.values.place, final: answer.values.final && answer.values.place !== 'method' };
  }
  async function parameterWindow(at, range, state, made) {
    const answer = await ask({ title: TITLES.parameter, width: 314, focus: 'name', preview: true, items: [{ kind: 'label', text: `Parameter of type: ${made.type}` }, nameField(made), { kind: 'check', id: 'final', label: 'Declare final', on: state.final },
      { kind: 'check', id: 'delegate', label: 'Delegate via overloading method', on: state.delegate, off: state.always || !!state.base }] }, ({ name }) => ({ error: badName(name), block: !!badName(name) }));
    return answer && { name: answer.values.name, final: answer.values.final, delegate: state.always || answer.values.delegate, preview: answer.action === 'preview' };
  }
  async function methodWindow(at, range, state, made) {
    // The window starts from the engine's own method, whatever was chosen beside the name.
    const plain = await make('method', at, range, { name: made.name }), node = plain.declaration.node, text = plain.after, needs = staticNeeds(text, plain.names[plain.declared][0]), isStatic = plain.declaration.modifiers.includes('static');
    const slots = node.parameters.map((item, from) => ({ from, type: item.type, name: text.slice(...item.name), on: true })), throwing = /^\s*throws\s+([^{]+)/u.exec(text.slice(text.indexOf(')', node.parameters.at(-1)?.name[1] ?? node.name[1]) + 1, node.body.start))?.[1].trim().split(/\s*,\s*/u) ?? [];
    const { type, generics } = splitType(plain.declaration.type);
    const answer = await ask({ title: TITLES.method, width: 540, focus: 'name', items: [{ kind: 'row', items: [{ kind: 'list', id: 'visibility', label: 'Visibility:', value: state.visibility, options: VISIBILITY.map(({ id }) => ({ id, label: id === 'package' ? 'package local' : id })), width: 137 }, nameField(made)] },
      { kind: 'check', id: 'static', label: needs?.length ? 'Declare static (pass fields as params)' : 'Declare static', on: state.isStatic || isStatic, off: !needs || isStatic }, { kind: 'line', text: 'Parameters' }, { kind: 'slots', id: 'slots', rows: slots, height: 150 }, { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 100 }] },
    values => {
      const list = values.slots.filter(item => item.on), names = [...values.slots.map(item => item.name), ...values.static && needs ? needs.map(item => item.name) : []], wrong = badName(values.name) ?? values.slots.map(item => badName(item.name)).find(Boolean) ?? (new Set(names).size !== names.length ? 'Two parameters have the same name.' : undefined);
      return { code: signatureText({ visibility: word(values.visibility), isStatic: values.static || isStatic, generics, type, name: values.name, parameters: [...list, ...values.static && !isStatic && needs ? needs : []], throwing }), error: wrong, block: !!wrong };
    });
    return answer && { name: answer.values.name, visibility: answer.values.visibility, isStatic: answer.values.static && !isStatic, parameters: (first, fields) => [...answer.values.slots.map(item => ({ from: item.from, name: item.name, type: item.type, on: item.on })), ...fields.map(item => ({ from: -1, on: true, value: item.name, ...item }))] };
  }
  /** For those who specify the options of a refactoring in windows: in the editor the options stand beside the name. */
  async function variableWindow(at, range, state, made) {
    const answer = await ask({ title: TITLES.variable, width: 314, ok: 'OK', focus: 'name', items: [{ kind: 'label', text: `Variable of type: ${made.type}` }, nameField(made), { kind: 'check', id: 'final', label: 'Declare final', on: state.final },
      { kind: 'check', id: 'isVar', label: 'Declare \'var\' type', on: state.isVar && !needsType(made.selected), off: needsType(made.selected) }] }, ({ name }) => ({ error: badName(name), block: !!badName(name) }));
    return answer && { name: answer.values.name, final: answer.values.final, isVar: answer.values.isVar };
  }
  /** What the editor writes for the options of a variable, once the name is there. */
  function withOptions(at, made, state) {
    const { typeStart: start, typeEnd: end } = made.declaration, text = `${state.final ? 'final ' : ''}${state.isVar && !needsType(made.selected) ? 'var' : made.after.slice(start, end)}`, edit = { start, end, text }, after = changed(made.after, [edit]);
    return { ...made, after, names: movedPlaces(made.names, made.after.slice(...made.names[0]), [edit]), ...smallChange(at.text, after) };
  }
  const WINDOWS = { variable: variableWindow, constant: constantWindow, field: fieldWindow, parameter: parameterWindow, method: methodWindow };

  async function review(at, made, name, written) {
    if (!made.duplicates?.length || !isName(name)) return;
    const { document, editor } = at, { vscode } = tools, version = document.version;
    const pending = duplicateEdits(made, name, written);
    const current = () => !document.isClosed && document.version === version && vscode.window.activeTextEditor === editor &&
      editor.document === document && document.getText() === pending.after;
    if (!pending || !current()) return;
    const ranges = pending.edits.map(({ start, end }) => [start, end]);
    const chosen = await tools.execute(`${DESKTOP}duplicates`, { uri: String(at.uri), version, ranges });
    if (!Array.isArray(chosen) || !chosen.length || !current()) return;
    const included = new Set(chosen);
    const edits = pending.edits.filter((_, i) => included.has(i));
    if (edits.length === chosen.length) await writeStep(vscode, editor, edits, undefined, { text: pending.after, version, stopBefore: false, isJoined: true });
  }

  async function finish(kind, at, range, state) {
    const plain = await make(kind, at, range, state), made = kind === 'variable' && !state.functional ? withOptions(at, plain, state) : plain, plan = planWith(at, made);
    if (state.preview) {
      const method = methodAround(javaFile(at.text).parts, range[0]), label = `${at.text.slice(...method.name)}(${method.parameters.map(item => item.type).join(', ')})`, usages = state.delegate ? [] : state.base ? await tools.references(state.base.uri, state.base.text, state.base.offset) : await tools.references(at.uri, at.text, method.name[0]);
      return tools.preview({ caption: 'Method that gets the parameter', name: label, icon: 'symbol-method', heading: 'Calls to be changed', places: shown ? await shown(usages, 'method') : usages.map(item => tools.pointOf(item)) }, left => tools.write(plan, { left, calls: usages, label: TITLES[kind] }));
    }
    if (state.functional && !state.delegate && !await state.functional.agreed(made.conflicts)) return undefined;
    const written = (await tools.write(plan, { label: state.functional?.title ?? TITLES[kind], isNew: true }))?.(at.uri);
    const editor = tools.vscode.window.activeTextEditor, place = made.used === undefined ? undefined : made.names[made.used][0], spot = place === undefined ? undefined : written?.placeOf(place) ?? place;
    if (spot !== undefined && editor?.document === at.document) await selectIn(tools.vscode, editor, written?.after ?? made.after, [spot, spot]);
    if (kind === 'method' && written) await review(at, made, made.name, written);
    return undefined;
  }
  const remember = (kind, state) => state.functional ? undefined : kind === 'variable' ? keep(kind, { final: state.final, isVar: state.isVar }) : kind === 'parameter' ? keep(kind, { final: state.final }) : keep(kind, { visibility: state.visibility });

  /**
   * spot: the code it is for, where that is not the selected one: { text, start, end }. isJoined: the last step of undo is a part of this one.
   * Answers true when something was written, or is asked about in the preview.
   */
  async function run(kind, spot) {
    const at = tools.place(); if (spot) { if (spot.text !== at.text) throw new Hint(CHANGED); Object.assign(at, { start: spot.start, end: spot.end, caret: spot.end, isJoined: spot.isJoined }); } const range = await expression(at, kind);
    if (!range) return;
    const state = startState(kind, at, range);
    if (kind === 'parameter' && !await overridden(at, range, state)) return;
    if (!await occurrences(kind, at, range, state)) return;
    return named(kind, at, range, state);
  }
  /** Lets the name be written in the editor, with the choices beside it, until it is done. */
  async function named(kind, at, range, state) {
    for (;;) {
      const made = await make(kind, at, range, state), answer = tools.inWindows?.() && !state.functional ? { action: 'more', name: state.name ?? made.name, options: ['final', 'isVar'].filter(id => state[id]) } : await tools.inplace(at, { ...request(kind, at, state, made), ...at.isJoined ? { isJoined: true } : {} });
      if (!answer) throw new Hint('Click into the code and try again.');
      if (answer.action === 'cancel') return;
      if (isName(answer.name)) state.name = answer.name;
      if (kind === 'variable') for (const id of ['final', 'isVar']) state[id] = answer.options.includes(id);
      if (answer.action === 'option') { if (answer.changed === 'static') state.isStatic = !state.isStatic; else if (answer.changed === 'delegate') state.delegate = !state.delegate; continue; }
      if (answer.action === 'more') {
        // The window goes on with the name that was typed.
        const values = await WINDOWS[kind](at, range, state, { ...made, name: state.name ?? made.name });
        if (!values) return;
        Object.assign(state, values);
        await remember(kind, state);
        await finish(kind, at, range, state);
        return true;
      }
      await remember(kind, state);
      if (kind === 'parameter') await finish(kind, at, range, state);
      if (kind === 'method') await review(at, made, answer.name);
      return true;
    }
  }
  return { run, make, expression, named, overridden, startState, request, withParameter };
}

module.exports = { createIntroduce, TITLES };
