'use strict';

// Introduce Functional Variable and Introduce Functional Parameter: a piece of code becomes a lambda that is kept in a variable or
// handed in by the callers (docs/desktop-03260-object-refactorings.md). The Java engine says what the code needs, by making a method of it.

const path = require('node:path');
const M = require('./class-members');
const { functionalTypes, lambdaText, needsNumber } = require('./functional-types');
const { changed, isName, methodAround, smallChange, splitType, staticNeeds } = require('./introduce');
const { partsAround } = require('./java-syntax');
const { callAt, placeName, thisAt } = require('./method-refactorings');
const { needsObject, throwsOf, variableAt } = require('./object-refactorings');
const { Hint } = require('./refactoring-flows');

/** Names that stand nowhere else: of the method that the engine makes, and of the value that it gives to the callers. */
const MADE = 'madeByRocketbrain', VALUE = 'valueOfRocketbrain';
const REFUSED = 'This can\'t become a function. Choose whole statements or one expression inside a method.';

function createFunctionalWindows(tools, classes, methods, introduce) {
  const { ask, choose, place } = tools, { agreed, typesIn } = classes;

  /** The selected code as a method of its own: its text, class and member, and the call that stands in its place. */
  async function methodOf(at, range, isBound) {
    const made = await introduce.make('method', at, range, { name: MADE, ...isBound ? { isStatic: true } : {} }).catch(error => { throw error instanceof Hint ? new Hint(REFUSED) : error; });
    const { after: text } = made, offset = made.names[made.declared][0], file = M.source(text), own = M.classAt(text, offset, file), member = own.members.find(item => item.nameAt?.[0] === offset), calls = file.parts.filter(node => node.type === 'call' && text.slice(...node.name) === MADE);
    if (!member || calls.length !== 1) throw new Hint(REFUSED);
    const throwing = throwsOf(text, member); if (throwing) throw new Hint(`The code can throw ${throwing}, which no functional interface of the JDK lets through.`);
    return { text, file, own, member, call: calls[0], type: splitType(made.type).type, values: calls[0].args.map(item => text.slice(item.start, item.end)), needs: staticNeeds(text, offset) };
  }
  async function code() {
    const at = place(), range = await introduce.expression(at, 'function'); if (!range) return undefined;
    const file = M.source(at.text), own = M.classAt(at.text, range[0], file), node = methodAround(file.parts, range[0]); if (!node || !own) throw new Hint(REFUSED);
    return { at, range, file, own, node, found: await methodOf(at, range) };
  }
  const signature = (types, result) => `(${types.join(', ')}) -> ${result}`;
  async function interfaceFor(types, result) {
    const list = functionalTypes(types, result); if (!list.length) throw new Hint(`No functional interface of the JDK fits ${signature(types, result)}.`);
    const index = list.length === 1 ? 0 : await choose(`Choose Applicable Functional Interface: ${signature(types, result)}`, list.map(item => ({ label: `${item.name} (of ${item.package})`, keep: [] })), undefined, { isWide: true });
    return list[index];
  }
  /** The type as the file can write it, and the import for it. */
  function typeIn(file, item) {
    const full = `${item.package}.${item.name}`, there = M.importsOf(file), isOther = there.some(one => !one.isStatic && one.simple === item.name && one.name !== full) || file.parts.some(node => node.type === 'type' && node.name && file.text.slice(...node.name) === item.name);
    return isOther ? { type: `${item.package}.${item.type}`, imports: [] } : { type: item.type, imports: item.package === 'java.lang' || there.some(one => one.name === full || one.name === `${item.package}.*`) ? [] : [{ name: full, isStatic: false }] };
  }
  /** The call of the function in place of the call of the method. */
  function callText({ file, call, values }, item, order) {
    const from = file.tokens.findIndex(token => token.start === call.start), to = file.tokens.findIndex(token => token.end === call.end), words = `${MADE}.${item.method}(${order.map(index => values[index]).join(', ')})`;
    return item.isBoxed && needsNumber(file, from, to) ? `(${item.result}) ${words}` : words;
  }
  /** The statement around a place that stands directly in a block. */
  const statementAt = (file, offset) => partsAround(file.parts, offset).find(node => node.parent?.statements?.includes(node));
  const lineAt = (text, offset) => /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', offset - 1) + 1))[0];
  const namesAround = (file, offset) => { const node = partsAround(file.parts, offset).findLast(item => ['method', 'initializer', 'field'].includes(item.type)); return node ? M.localsIn(file, node.start, node.end) : new Set(); };

  async function functionalVariable() {
    const chosen = await code(); if (!chosen) return undefined;
    const { at, range, file, node, found } = chosen, rows = found.member.parameters.map((item, index) => ({ from: index, type: item.type, name: found.text.slice(...item.name), on: true })), home = statementAt(file, range[0]); if (!home || /^(?:this|super)\s*\(/u.test(at.text.slice(home.start))) throw new Hint(REFUSED);
    const problem = values => {
      const names = [...values.slots.filter(item => item.on), ...values.fields ? found.needs : []].map(item => item.name.trim()), wrong = names.find(name => !isName(name)); if (wrong !== undefined) return wrong ? `'${wrong}' can't be a name in Java.` : 'A name is missing.';
      if (new Set(names).size < names.length) return 'Two parameters have the same name.';
      for (const item of values.slots.filter(one => !one.on)) { const variable = variableAt(file, node, found.values[item.from], range[0]); if (!variable || variable.start > home.start) return `'${found.values[item.from]}' isn't known yet where the function is declared.`; if (variable.isChanged) return `'${variable.name}' gets another value, so the function can't take it from around.`; }
      return undefined;
    };
    const typesOf = values => [...values.slots.filter(item => item.on), ...values.fields ? found.needs : []].map(item => item.type);
    const answer = await ask({ title: 'Introduce Functional Variable', width: 540, focus: 'slots', items: [{ kind: 'check', id: 'fields', label: 'Pass fields as params', off: !found.needs?.length }, { kind: 'line', text: 'Parameters' }, { kind: 'slots', id: 'slots', rows, height: 170 }, { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 100 }] },
      values => { const error = problem(values); return { code: signature(typesOf(values), found.type), error, block: !!error }; });
    if (!answer) return undefined;
    const { values } = answer, error = problem(values); if (error) throw new Hint(error);
    const item = await interfaceFor(typesOf(values), found.type); if (!item) return undefined;
    const now = values.fields ? await methodOf(at, range, true) : found, extra = now.member.parameters.slice(rows.length).map((_, index) => rows.length + index), order = [...values.slots.filter(one => one.on).map(one => one.from), ...extra], { text, own, member, call } = now, { start } = statementAt(now.file, call.start), line = lineAt(text, start);
    const parameters = now.member.parameters.map((one, index) => { const slot = values.slots.find(other => other.from === index); return slot ? slot.on ? { name: slot.name.trim() } : { value: now.values[index] } : { name: text.slice(...one.name) }; }), boxed = []; order.forEach((index, at_) => { boxed[index] = item.boxed[at_]; });
    const { type, imports } = typeIn(now.file, item), lambda = lambdaText(own, member, { parameters, boxed, order, taken: namesAround(now.file, call.start), line }), use = callText(now, { ...item, result: now.type }, order);
    const edits = [...M.importEdits(now.file, imports), ...M.removals(own, [member]), { start, end: start, text: `${type} ${MADE} = ${lambda};${M.eolOf(text)}${line}` }, { start: call.start, end: call.end, text: use }].sort((a, b) => a.start - b.start || a.end - b.end), after = changed(text, edits), near = after.indexOf(`${MADE}.${item.method}(`);
    return introduce.named('variable', at, range, { functional: { type: item.type, title: 'Introduce Functional Variable', answer: () => ({ plan: { files: [], resources: [] }, after, name: MADE, near }) } });
  }

  async function functionalParameter() {
    const chosen = await code(); if (!chosen) return undefined;
    const { at, range, file, node, found } = chosen, { own, member, text, call } = found, item = await interfaceFor(member.parameters.map(one => one.type), found.type); if (!item) return undefined;
    const state = { delegate: false, always: false, final: false }; if (!await introduce.overridden(at, range, state)) return undefined;
    const order = member.parameters.map((_, index) => index), parameters = member.parameters.map(one => ({ name: text.slice(...one.name) })), { body } = member.node, isBound = needsObject(own, member, body.start, body.end), siblings = await typesIn(path.dirname(at.uri.fsPath));
    // Things of the class that don't need an object: other classes have to say whose they are.
    const locals = M.localsIn(found.file, member.start, member.stop), ours = M.namesIn(found.file, body.start, body.end).filter(one => !one.isOwn && !locals.has(one.name)).flatMap(one => { const other = own.members.find(two => two !== member && two.name === one.name && two.isStatic && (two.kind === 'method') === one.isCall); return other ? [{ ...one, other }] : []; });
    const lambda = (taken, line, more = []) => lambdaText(own, member, { parameters, boxed: item.boxed, order, taken, line, more });
    const changes = smallChange(at.text, changed(text, [...M.removals(own, [member]), { start: call.start, end: call.end, text: callText(found, { ...item, result: found.type }, order) }].sort((a, b) => a.start - b.start))).edits;
    const here = typeIn(file, item), imports = M.importEdits(file, here.imports);
    /** The function for a caller, and what doesn't fit there. */
    function valueFor(source, uri, offset, conflicts, needed) {
      const line = lineAt(source.text, offset), site = partsAround(source.parts, offset).find(one => one.type === 'call' || one.type === 'creation'), taken = namesAround(source, offset), where = placeName({ uri, file: source, offset }), home = uri === at.uri.toString() ? M.classNamed(source.text, chosen.own.path, source) : undefined, isHome = home?.node.start <= offset && offset < home.node.end;
      const written = site?.type === 'call' ? callAt(source, site.name[1] - /[\p{L}\p{N}_$]+$/u.exec(source.text.slice(...site.name))[0].length) : undefined, before = written?.qualifier ? source.text.slice(...written.qualifier) : '';
      if (isBound && !(isHome && ['', 'this'].includes(before) && thisAt(source, offset, home))) conflicts.push(`The function uses the object it is written in, which is another one in ${where}.`);
      if (isHome) return lambda(taken, line);
      for (const one of ours) if (one.other.visibility === 'private') conflicts.push(`'${one.name}' can't be seen in ${where}.`);
      const { add, conflicts: unclear } = M.importsFor(own, [[body.start, body.end]], { file: source, siblings }); needed.push(...add, ...ours.length && source.package !== file.package ? [{ name: own.fullName, isStatic: false }] : []); for (const name of unclear) conflicts.push(`'${name}' means something else in ${where}.`);
      return lambda(taken, line, ours.map(one => ({ start: one.start, end: one.start, text: `${own.path}.` })));
    }
    /** A method reference has no place for the function. */
    async function referenced(found) {
      const session = methods.here(at, found), family = await methods.familyOf(session);
      return family.references.length || family.usages.some(one => callAt(one.file, one.offset)?.isReference) ? [`'${session.member.name}' is written as a method reference, which doesn't hand the function in.`] : [];
    }
    async function answer() {
      const { plan, file: mine } = await introduce.withParameter(at, state.base ?? { uri: at.uri, text: at.text, offset: node.name[0] }, { type: `${item.package}.${item.type}`, name: MADE, value: VALUE }); if (!mine) return undefined;
      const conflicts = [], files = plan.files.map(one => {
        const source = M.source(one.before), needed = [], edits = one.edits.map(change => ({ ...change, text: change.text.replaceAll(VALUE, () => valueFor(source, one.uri.toString(), change.start, conflicts, needed)) }));
        if (one === mine) { if (changes.some(a => edits.some(b => a.start < b.end && b.start < a.end))) throw new Hint('The code calls the method that it stands in, so it can\'t be handed in.'); edits.push(...changes); }
        const list = [...edits, ...M.importEdits(source, needed)].sort((a, b) => a.start - b.start || a.end - b.end), after = changed(one.before, list); return { ...one, after, edits: smallChange(one.before, after).edits };
      }), own_ = files[plan.files.indexOf(mine)];
      return { plan: { ...plan, files }, after: own_.after, name: MADE, near: own_.after.indexOf(`${MADE}.${item.method}(`), conflicts: [...new Set(conflicts)] };
    }
    // The old head hands the function over itself.
    const delegated = lambda(new Set(node.parameters.map(one => at.text.slice(...one.name))), lineAt(at.text, node.start) + M.stepOf(chosen.own, at.options));
    return introduce.named('parameter', at, range, Object.assign(state, { functional: { type: item.type, title: 'Introduce Functional Parameter', answer, delegated, imports,
      agreed: async conflicts => agreed([...conflicts, ...await referenced(state.base ?? { uri: at.uri, text: at.text, offset: node.name[0] })]) } }));
  }

  return { functionalVariable, functionalParameter };
}

module.exports = { createFunctionalWindows };
