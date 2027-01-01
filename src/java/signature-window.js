'use strict';

// Change Signature and Inline of the desktop build (docs/desktop-03200-refactoring-windows.md). The engine makes the changes, but for
// those of a class, which are in class-signature-window.js.

const { changed, declarationAt, isName, methodAround, signatureText, smallChange, together, withoutMember } = require('./introduce');
const { javaFile, partsAround } = require('./java-syntax');
const { Hint } = require('./refactoring-flows');
const { declaredAt, offsetAt, pointAt } = require('./usage-target');

const VISIBILITY = [{ id: 'public', label: 'public' }, { id: 'protected', label: 'protected' }, { id: 'package', label: 'package local' }, { id: 'private', label: 'private' }];
const visibilityOf = word => ['public', 'protected', 'private'].includes(word) ? word : 'package', wordOf = id => id === 'package' ? '' : id;
const simple = type => type.replace(/(?:[\p{L}_$][\p{L}\p{N}_$]*\.)+(?=[\p{L}_$])/gu, '');
/** Stands in the calls for a value that was not given, until the text is written. */
const BLANK = 'rocketbrainBlankValue', BLANKS = new RegExp(`\\b${BLANK}\\d*`, 'gu');
const rangeIn = (text, { start, end }) => [offsetAt(text, start), offsetAt(text, end)];

/** Whether the words of a type can be one: balanced and without signs that no type has. */
function isType(text) {
  let open = 0;
  for (const sign of text) { if (sign === '<') open++; if (sign === '>' && --open < 0) return false; }
  const plain = text.replace(/\.\.\.$/u, '').trim();
  return open === 0 && /^@?[\p{L}_$][\s.<>,?&[\]\p{L}\p{N}_$@]*$/u.test(plain) && !/[,.&?]$/u.test(plain) && !/[\p{L}\p{N}_$]\s+[\p{L}_$]/u.test(plain.replace(/\b(?:extends|super)\b/gu, '&'));
}
/** What is wrong with the values of the window. */
function signatureProblem({ name, type, parameters, exceptions }, isConstructor) {
  const names = parameters.map(item => item.name);
  if (!isConstructor && !isName(name)) return 'This can\'t be the name of a method.';
  if (!isConstructor && !isType(type)) return 'The return type isn\'t complete.';
  if (parameters.some(item => !item.type)) return 'A parameter has no type.';
  if (parameters.some(item => !isType(item.type))) return 'The type of a parameter isn\'t complete.';
  if (parameters.some(item => !isName(item.name))) return 'This can\'t be the name of a parameter.';
  if (new Set(names).size !== names.length) return 'Two parameters have the same name.';
  if (parameters.slice(0, -1).some(item => item.type.endsWith('...'))) return 'Only the last parameter can take any number of values.';
  return exceptions.some(item => !isType(item)) ? 'The name of an exception isn\'t complete.' : undefined;
}

/** The engine writes new lines with tabs. */
const spaced = (edits, { insertSpaces, tabSize }) => insertSpaces ? edits.map(edit => ({ ...edit, text: edit.text.replace(/(^|\n)\t+/gu, (tabs, line) => line + ' '.repeat((tabs.length - line.length) * tabSize)) })) : edits;

/**
 * Empty places instead of the marks for them, and an old head without the note that the engine adds to it.
 * kept: the calls that stay as they are, because the old head is still there.
 */
function tidy(plan, declaredIn, kept, options) {
  const files = plan.files.map(file => {
    const { parts } = javaFile(file.before), calls = kept.filter(item => item.uri.toString() === file.uri.toString()).map(item => {
      const [start, end] = rangeIn(file.before, item.range);
      return partsAround(parts, start).find(node => (node.type === 'call' || node.type === 'creation') && node.name[1] >= end) ?? { start, end };
    });
    let edits = file.edits.filter(edit => !calls.some(call => edit.start >= call.start && edit.end <= call.end));
    if (file.uri.toString() === declaredIn) edits = edits.map(edit => {
      const text = edit.text.replace(/\/\*\*(?:(?!\*\/)[^])*?@deprecated(?:(?!\*\/)[^])*?\*\/[ \t]*\r?\n[ \t]*/gu, '');
      return { ...edit, text: text.replace(/(@(?:param|throws|exception)[ \t]+\S+)[ \t]+TODO\b/gu, '$1') };
    });
    const after = changed(file.before, spaced(edits, options)).replace(BLANKS, '');
    return { uri: file.uri, before: file.before, after, edits: smallChange(file.before, after).edits };
  });
  return { files: files.filter(file => file.edits.length), resources: plan.resources };
}

const AROUND = new Set(['chain', 'unary', 'cast', 'instanceof', 'ternary']), LOOSE = new Set(['chain', 'ternary', 'assignment', 'lambda', 'instanceof', 'cast', 'unary', 'switch']);
/** One usage of a variable with the value of the variable in its place. Nothing when it gets its value later. */
function inlineOnce(text, declaration, [start, end]) {
  const { parts } = javaFile(text), value = parts.filter(node => node.start > declaration && /^[\p{L}\p{N}_$[\]\s]*=\s*$/u.test(text.slice(declaration, node.start))).sort((a, b) => b.end - a.end)[0];
  if (!value) return undefined;
  const node = partsAround(parts, start).find(item => item.start === start && item.end === end), inner = text.slice(value.start, value.end);
  const isOpen = LOOSE.has(value.type) && (AROUND.has(node?.parent?.type) || /^\s*(?:\.|\[|::)/u.test(text.slice(end)));
  return [{ start, end, text: isOpen ? `(${inner})` : inner }];
}
/** The calls of a method that a plan leaves as they are. */
const missed = (plan, calls) => calls.filter(item => !plan.files.some(file => file.uri.toString() === item.uri.toString() && file.edits.some(edit => { const [start, end] = rangeIn(file.before, item.range); return edit.start < end && start < edit.end; })));
/** The edits of a plan with the member that goes away as one of them. A word of it can look like one of a caller. */
function partMember(plan, uri, member) {
  return { ...plan, files: plan.files.map(file => {
    const parted = file.uri.toString() === uri && withoutMember(file, member);
    return parted ? { ...file, edits: [...parted.others, parted.removal].sort((a, b) => a.start - b.start) } : file;
  }) };
}
/** A plan that leaves a member where it is. */
function keepMember(plan, uri, member) {
  return { ...plan, files: plan.files.map(file => {
    if (file.uri.toString() !== uri) return file;
    const edits = file.edits.filter(edit => edit.start >= member.end || edit.end <= member.start);
    return { ...file, edits, after: changed(file.before, edits) };
  }).filter(file => file.edits.length) };
}

/** changeClass(at, found): what Change Signature does with the name of a class. */
function createSignatureWindows(tools, shown, changeClass) {
  const { place, symbol, references, planOf, write, ask, preview, choose, settings, keep, request, baseOf, methodLabel } = tools;

  async function changeSignature() {
    const at = place(); let found = await symbol(at); const kind = found?.target.kind;
    if (['class', 'interface'].includes(kind)) { await changeClass(at, found); return; }
    if (!['method', 'constructor', 'parameter'].includes(kind)) throw new Hint('Put the caret on the name of a method or a class.');
    if (found.target.isLibrary) throw new Hint('This method belongs to a library and can\'t be changed.');
    let offset = kind === 'parameter' ? found.target.method : found.offset; const base = kind === 'constructor' ? undefined : await baseOf({ ...found, offset });
    if (base) {
      if (base.isLibrary) throw new Hint('This method overrides one of a library and can\'t be changed.');
      // The engine changes a method together with all that override it, so the method can't be changed alone.
      if (!await ask({ title: 'Super Method Found', width: 441, ok: 'Base Method', preview: 'Current Method', previewOff: true, focus: 'ok', items: [{ kind: 'label', text: `${methodLabel(found.text, offset).label} overrides a method of ${base.isInterface ? 'interface' : 'class'} ${base.owner}.` },
        { kind: 'label', text: 'Change the base method and everything that overrides it?' }] })) return;
      found = { ...found, ...base }; ({ offset } = base);
    }
    const method = javaFile(found.text).parts.find(node => node.type === 'method' && node.name?.[0] === offset);
    const context = tools.context(found.uri, found.text, offset, offset), info = method && await request('java/getChangeSignatureInfo', context);
    if (!info?.methodIdentifier) throw new Hint('The signature of this method can\'t be changed.');
    const known = info.exceptions ?? [], { isConstructor } = method, isStatic = method.modifiers.includes('static'), generics = /^<[^>]*>/u.exec(declarationAt(found.text, offset)?.type ?? '')?.[0] ?? '';
    const answer = await ask({ title: 'Change Signature', width: 593, preview: true, focus: 'parameters', items: [
      { kind: 'row', items: [{ kind: 'list', id: 'visibility', label: 'Visibility:', value: visibilityOf(info.modifier), options: VISIBILITY, width: 137 }, { kind: 'field', id: 'type', label: 'Return type:', value: isConstructor ? '' : info.returnType, code: true, off: isConstructor, width: 200 },
        { kind: 'field', id: 'name', label: 'Name:', value: info.methodName, code: true, off: isConstructor, width: 200 }] },
      { kind: 'tabs', height: 170, tabs: [{ label: 'Parameters', items: [{ kind: 'parameters', id: 'parameters', rows: info.parameters.map((item, from) => ({ from, type: item.type, name: item.name })) }] },
        { label: 'Exceptions', items: [{ kind: 'types', id: 'exceptions', label: 'Type:', rows: known.map(item => simple(item.type)) }] }] },
      { kind: 'row', items: [{ kind: 'label', text: 'Method calls:' }, { kind: 'radio', id: 'calls', value: 'change', row: true, options: [{ id: 'change', label: 'Modify' }, { id: 'delegate', label: 'Delegate via overloading method' }] }] },
      { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 90 }] }, values => {
      const { parameters } = values, wrong = signatureProblem(values, isConstructor), isBlank = parameters.some(item => item.from < 0 && !item.value?.trim());
      return { code: signatureText({ visibility: wordOf(values.visibility), isStatic, generics, type: isConstructor ? '' : values.type, name: values.name, parameters, throwing: values.exceptions }), block: !!wrong,
        error: wrong ?? (isBlank ? 'A new parameter has no value. The calls get an empty place there.' : undefined) };
    });
    if (!answer) return;
    const { values } = answer, isDelegate = values.calls === 'delegate';
    const result = await request('java/getRefactorEdit', { command: 'changeSignature', context, options: at.options, commandArguments: [info.methodIdentifier, isDelegate, values.name, wordOf(values.visibility), isConstructor ? info.returnType : values.type,
      values.parameters.map((item, index) => ({ type: item.type, name: item.name, defaultValue: item.from < 0 ? item.value?.trim() || `${BLANK}${index}` : '', originalIndex: item.from })),
      values.exceptions.map(type => known.find(item => simple(item.type) === type) ?? { type, typeHandleIdentifier: null }), false] });
    if (result?.errorMessage) throw new Hint(result.errorMessage);
    const raw = await planOf(result?.edit);
    if (!raw.files.length) { if (isSame(info, values, known)) return; throw new Hint('The method can\'t be changed this way. Check the types and the values.'); }
    const calls = await references(found.uri, found.text, offset), plan = tidy(raw, found.uri.toString(), isDelegate ? calls : [], at.options);
    if (answer.action === 'refactor') { await write(plan, { label: 'Change Signature', isNew: true }); return; }
    const name = `${info.methodName}(${info.parameters.map(item => item.type).join(', ')})`, { detail } = declaredAt(found.text, offset) ?? {};
    await preview({ caption: 'Method to change signature', name, detail, icon: 'symbol-method', heading: 'References to be changed', places: await shown(isDelegate ? [] : calls, 'method') },
      left => write(plan, { left, calls, name: values.name, label: 'Change Signature', isNew: true }));
  }
  const isSame = (info, values, known) => values.name === info.methodName && visibilityOf(info.modifier) === values.visibility && values.type === (info.returnType ?? values.type) && values.parameters.length === info.parameters.length &&
    values.parameters.every((item, index) => item.from === index && item.name === info.parameters[index].name && item.type === info.parameters[index].type) && values.exceptions.join() === known.map(item => simple(item.type)).join();

  /** What the engine makes of inlining at a place. */
  async function inlined(uri, text, offset, options) {
    const actions = await request('textDocument/codeAction', tools.context(uri, text, offset, offset, ['refactor.inline'])) ?? [], found = actions.find(item => item.kind === 'refactor.inline' && /^Inline\b/u.test(item.title));
    if (!found) return undefined;
    const { edit } = found.edit ? found : await request('codeAction/resolve', found) ?? {}, plan = edit && await planOf(edit);
    if (!plan?.files.length) return undefined;
    return { ...plan, files: plan.files.map(file => { const edits = spaced(file.edits, options); return { ...file, edits, after: changed(file.before, edits) }; }) };
  }
  async function inline() {
    const at = place(), found = await symbol(at), kind = found?.target.kind;
    if (!found || !['symbol', 'local', 'field', 'method'].includes(kind) || found.target.isLibrary) throw new Hint('Only variables, fields and methods of this project can be inlined.');
    const { target } = found, calls = (await references(found.uri, found.text, found.offset)).filter(item => item.uri.toString() !== found.uri.toString() || offsetAt(found.text, item.range.start) !== found.offset);
    const own = calls.filter(item => item.uri.toString() === at.uri.toString()).map(item => rangeIn(at.text, item.range)), here = own.find(([start, end]) => start <= at.caret && at.caret <= end);
    if (!calls.length) throw new Hint(`'${target.name}' is never used.`);
    if (kind === 'symbol' || kind === 'local') {
      const index = here && own.length > 1 && tools.asksForLocals() ? await choose('Inline Variable', [{ label: 'This reference only', keep: [here] }, { label: `All ${own.length} references and remove the variable`, keep: own }]) : 1;
      if (index === undefined) return;
      const once = index === 0 && inlineOnce(at.text, found.offset, here);
      if (index === 0 && !once) throw new Hint(`'${target.name}' gets its value later, so a single use can't be replaced.`);
      const plan = once ? { files: [{ uri: at.uri, before: at.text, after: changed(at.text, once), edits: once }], resources: [] } : await inlined(at.uri, at.text, found.offset, at.options);
      if (!plan) throw new Hint(`'${target.name}' can't be replaced by its value, because it has none or is changed later.`);
      await write(plan, { label: 'Inline Variable' });
      return;
    }
    const member = kind === 'method' ? methodAround(javaFile(found.text).parts, found.offset) : declarationAt(found.text, found.offset), made = await inlined(found.uri, found.text, found.offset, at.options), all = made && partMember(made, found.uri.toString(), member), whole = all && !missed(all, calls).length ? all : undefined, one = here && await inlined(at.uri, at.text, at.caret, at.options);
    if (!whole && !one) throw new Hint(kind === 'field' ? 'Only fields that are static and final can be replaced by their value.' : `'${target.name}' can't be put into its callers. Its code doesn't fit into at least one of them.`);
    const title = kind === 'field' ? 'Inline Field' : 'Inline Method';
    const options = [{ id: 'all', label: `Inline all usages, remove the ${kind}`, off: !whole }, { id: 'keep', label: `Inline all usages, keep the ${kind}`, off: !whole }, { id: 'one', label: `Inline this usage only, keep the ${kind}`, off: !one }], open = options.filter(item => !item.off);
    const answer = await ask({ title, width: 427, preview: true, focus: 'scope', items: [{ kind: 'label', text: `Inline ${kind} '${target.name}' with ${calls.length} ${calls.length === 1 ? 'usage' : 'usages'}:` },
      { kind: 'radio', id: 'scope', value: (open.find(item => item.id === settings().inline?.[kind]) ?? open[0]).id, options }, { kind: 'check', id: 'comments', label: 'Search in comments and strings', off: true }, { kind: 'check', id: 'texts', label: 'Search for text occurrences', off: true }] });
    if (!answer) return;
    const { scope } = answer.values, uri = found.uri.toString(), plan = scope === 'one' ? one : scope === 'keep' ? keepMember(whole, uri, member) : whole;
    await keep('inline', { [kind]: scope });
    if (answer.action === 'refactor') { await write(plan, { label: title }); return; }
    const places = scope === 'one' ? calls.filter(item => item.uri.toString() === at.uri.toString() && rangeIn(at.text, item.range)[0] === here[0]) : calls;
    // With some of them left out, the others are made one by one. The method stays, because what was left out needs it.
    const some = async left => {
      const files = new Map();
      for (const item of places) {
        const id = item.uri.toString(), before = files.get(id)?.before ?? await tools.read(item.uri), [start, end] = rangeIn(before, item.range), point = pointAt(before, start);
        if (left.some(other => other.uri === id && other.line === point.line + 1 && other.column === point.character + 1)) continue;
        const made = await inlined(item.uri, before, start, at.options), file = made?.files.find(other => other.uri.toString() === id), others = places.filter(other => other !== item && other.uri.toString() === id).map(other => rangeIn(before, other.range));
        if (!file || made.files.length > 1 || file.before !== before || file.edits.some(one => others.some(other => one.start < other[1] && other[0] < one.end)) || !file.edits.some(one => one.start < end && start < one.end)) throw new Hint(`Nothing was changed: '${target.name}' can't be replaced in only some of these places.`);
        files.set(id, { uri: item.uri, before, afters: [...files.get(id)?.afters ?? [], file.after] });
      }
      return { resources: [], files: [...files.values()].map(({ uri: place, before, afters }) => {
        const after = together(before, afters); if (after === undefined) throw new Hint(`Nothing was changed: the code of '${target.name}' can't stand in only some of these places.`);
        return { uri: place, before, after, edits: smallChange(before, after).edits };
      }) };
    };
    await preview({ caption: `${kind === 'field' ? 'Field' : 'Method'} to inline`, name: target.name, detail: target.detail, icon: `symbol-${kind}`, heading: kind === 'field' ? 'References to be inlined' : 'Invocations to be inlined', places: await shown(places, kind) },
      async left => write(left.length ? await some(left) : plan, { label: title }));
  }
  /** What taking a parameter away changes: the head, the calls and the comment. */
  async function withoutParameter(found, options) {
    const offset = found.target.method, context = tools.context(found.uri, found.text, offset, offset), info = await request('java/getChangeSignatureInfo', context);
    if (!info?.methodIdentifier || found.target.isLibrary) throw new Hint('This parameter can\'t be deleted.');
    const result = await request('java/getRefactorEdit', { command: 'changeSignature', context, options, commandArguments: [info.methodIdentifier, false, info.methodName, info.modifier, info.returnType,
      info.parameters.flatMap((item, index) => index === found.target.index ? [] : [{ type: item.type, name: item.name, defaultValue: '', originalIndex: index }]), info.exceptions ?? [], false] });
    if (result?.errorMessage) throw new Hint(result.errorMessage);
    const plan = await planOf(result?.edit); if (!plan.files.length) throw new Hint('This parameter can\'t be deleted.');
    return tidy(plan, found.uri.toString(), [], options);
  }
  return { changeSignature, inline, withoutParameter };
}

module.exports = { BLANK, createSignatureWindows, inlineOnce, isType, keepMember, missed, signatureProblem, spaced, tidy };
