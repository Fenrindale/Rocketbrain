'use strict';

// Extract Delegate and Replace Inheritance with Delegation as changes of texts (docs/desktop-03260-object-refactorings.md).
// What the engine knows, the places that name a member and the names that come from above, is handed in.

const M = require('./class-members');
const { getterName, setterName, typeParameters, usageOf, usedParameters } = require('./class-refactorings');
const { partsAround } = require('./java-syntax');
const { callAt, composed, filesOf, objectNames, placeName } = require('./method-refactorings');
const { lowerFirst, newFile } = require('./object-refactorings');

const free = (name, taken) => { let next = name, count = 1; while (taken.has(next)) next = `${name}${++count}`; return next; };
const RANK = { private: 0, package: 1, protected: 2, public: 3 }, isType = member => ['class', 'interface'].includes(member.kind);
const wordOf = visibility => visibility === 'package' ? '' : visibility, isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
const words = text => new Set(text.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []);
const names = list => list.length ? `<${list.map(item => item.name).join(', ')}>` : '', declared = list => list.length ? `<${list.map(item => item.text).join(', ')}>` : '';
/** The edit of the words before a member, or none when they stay as they are. */
function headEdit(own, member, change) {
  const { text } = own.file, to = member.typeAt ?? member.node.start, next = M.headWords(text, member, change); return next === text.slice(member.start, to) ? [] : [{ start: member.start, end: to, text: next }];
}
/** The body of a method that only calls another object. */
const handing = (own, member, object, options, from = own) => { const eol = M.eolOf(own.file.text), step = M.stepOf(own, options), indent = own.indent + step; return `{${eol}${indent}${step}${member.type === 'void' ? '' : 'return '}${object}.${member.name}(${parametersOf(from, member)});${eol}${indent}}`; };
/** Where a qualified name begins: "demo.Refs" of "demo.Refs.add". */
function ownerAt({ tokens, text }, index) {
  if (!['.', '::'].includes(tokens[index - 1]?.value)) return undefined; let first = index - 2;
  if (!isWord(tokens[first]?.value)) return { start: undefined, end: tokens[index - 1].start, text: '' };
  while (tokens[first - 1]?.value === '.' && isWord(tokens[first - 2]?.value)) first -= 2;
  return tokens[first - 1]?.value === '.' ? { start: undefined, end: tokens[index - 1].start, text: '' } : { start: tokens[first].start, end: tokens[index - 1].start, text: text.slice(tokens[first].start, tokens[index - 1].start).replace(/\s/gu, '') };
}

// ----- Extract Delegate

/**
 * Members that go into a class of their own, whose object the old class keeps.
 * members: what goes; uses: Map of each to the places that name it, {uri, file, offset}; bound: the methods that have to stay as a call,
 * because they stand for one above; overridden: those that a class below replaces; inherited: the places of names that come from above.
 * visibility: 'escalate' for what is needed, 'as-is', or the one that all of them get. Answers the files, the text of the new one and
 * what doesn't fit.
 */
function extractDelegate(own, { members, name, toPackage, isNested = false, visibility = 'escalate', accessors = false, uses, bound = new Set(), overridden = new Set(), inherited = new Set(), siblings, release = 25, options }) {
  const { file } = own, { text, tokens } = file, eol = M.eolOf(text), step = M.stepOf(own, options), conflicts = [], say = line => { if (!conflicts.includes(line)) conflicts.push(line); }, files = filesOf(), mine = files.of({ uri: own.uri, file }), isNear = isNested || toPackage === file.package;
  const goes = offset => members.find(item => item.at <= offset && offset < item.stop), isOwn = place => place.file === file && own.node.start <= place.offset && place.offset < own.node.end, places = new Map(members.flatMap(member => (uses.get(member) ?? []).filter(place => place.file === file).map(place => [place.offset, member])));
  const fullName = isNested ? `${own.fullName}.${name}` : [toPackage, name].filter(Boolean).join('.'), quoted = member => `'${member.name}'`;
  const qualifierOf = place => { const call = callAt(place.file, place.offset); return call?.qualifier ? { text: place.file.text.slice(...call.qualifier), isReference: call.isReference === true } : undefined; };
  // Methods that are called from elsewhere stay, and hand over what they get.
  const stays = new Set(members.filter(member => member.kind === 'method' && !member.isStatic && (bound.has(member) || (uses.get(member) ?? []).some(place => { const before = qualifierOf(place); return !isOwn(place) || before?.isReference || before && before.text !== 'this' && !!goes(place.offset); }))));
  // The names that stay in the class can't be the name of the new field.
  const leaves = ({ start }) => places.has(start) || members.some(item => (stays.has(item) ? item.node.body.start : item.at) <= start && start < item.stop);
  const field = free(lowerFirst(name), new Set(tokens.filter((token, index) => tokens[index + 1]?.value !== '(' && !leaves(token)).map(token => token.value)));
  const gone = members.filter(member => !stays.has(member)), needs = new Map(), need = (member, word) => { if (RANK[word] > RANK[needs.get(member) ?? 'private']) needs.set(member, word); }, near = isNear ? 'package' : 'public', raised = new Map(), raise = (member, word) => { if (RANK[member.visibility] < RANK[word] && RANK[word] > RANK[raised.get(member) ?? 'private']) raised.set(member, word); };
  for (const member of stays) need(member, near);

  // ----- What the moved code names
  const inner = [], made = new Set(); let needsBack = false, outside; const inside = new Set([...members.map(item => item.name)]), codeNames = words(members.map(item => text.slice(item.start, item.stop)).join('\n')), back = isNested ? `${own.name}.this` : free(lowerFirst(own.name), new Set([...codeNames, ...inside]));
  const point = member => { needsBack = true; if (member.kind === 'field' && !made.has(member)) { made.add(member); say(`The value of ${quoted(member)} needs the object of '${own.name}', which isn't there yet when it is made.`); } };
  const reached = item => own.members.filter(other => other.name === item.name && !['class', 'interface', 'constructor', 'initializer'].includes(other.kind) && (other.kind === 'method') === item.isCall && !(members.includes(other) && !stays.has(other)));
  for (const member of members) {
    const { known, open } = objectNames(own, member), from = member.node.body?.start ?? member.start, done = new Set();
    for (const item of [...known, ...open.filter(one => inherited.has(one.start))]) {
      if (places.has(item.start) || item.isOwn) continue; point(member); done.add(item.start);
      if (!isNested || inside.has(item.name)) inner.push({ start: item.start, end: item.start, text: `${back}.` }); if (!isNested) for (const other of reached(item)) raise(other, near);
    }
    const hidden = M.localsIn(file, member.start, member.stop);
    if (!isNested) for (const item of M.namesIn(file, from, member.stop)) {
      if (done.has(item.start) || places.has(item.start) || item.isOwn || !item.isCall && hidden.has(item.name)) continue; const other = own.members.find(one => one.isStatic && one.name === item.name && !isType(one) && (one.kind === 'method') === item.isCall); if (!other || other.nameAt[0] === item.start) continue;
      inner.push({ start: item.start, end: item.start, text: `${own.name}.` }); raise(other, near);
    }
    for (const [index, token] of tokens.entries()) {
      if (token.start < from || token.end > member.stop) continue;
      if (!isNested && token.value === 'new' && tokens[index - 1]?.value !== '.' && own.members.some(item => item.kind === 'class' && !item.isStatic && !members.includes(item) && item.name === tokens[index + 1]?.value)) { point(member); inner.push({ start: token.start, end: token.start, text: `${back}.` }); continue; }
      if (token.value !== 'this' && token.value !== 'super') continue;
      const isNamed = tokens[index - 1]?.value === '.', body = partsAround(file.parts, token.start).find(node => node.type === 'class-body'); if (isNamed ? tokens[index - 2]?.value !== own.name : body !== own.node.body) continue;
      const start = isNamed ? tokens[index - 2].start : token.start, next = tokens[index + 1]?.value === '.' ? tokens[index + 2] : undefined;
      if (token.value === 'super') { if (!isNested) say(`'${member.name}' calls what '${own.name}' has from the class above it.`); else { inner.push({ start, end: token.end, text: `${own.name}.super` }); needsBack = true; } continue; }
      if (next && places.has(next.start)) { if (isNamed) inner.push({ start, end: token.end, text: `${name}.this` }); continue; }
      point(member); inner.push({ start, end: token.end, text: back }); const other = next && own.members.find(one => one.name === next.value && !isType(one)); if (other && !isNested) raise(other, near);
    }
    if (member.kind === 'class' && !member.isStatic) point(member);
  }

  // ----- The places that name what went
  const getters = new Map(), setters = new Map(), { edits } = mine;
  for (const member of members) for (const place of uses.get(member) ?? []) {
    const { file: source, offset } = place, at = source.tokens.findIndex(token => token.start === offset); if (at < 0) continue;
    const around = source === file ? goes(offset) : undefined, put = edit => around ? inner.push(edit) : files.of(place).edits.push(edit), isHere = isOwn(place), imported = M.importsOf(source).find(item => item.start <= offset && offset < item.end);
    if (member.isStatic || isType(member)) {
      const owner = ownerAt(source, at), other = isNear && (source.package === file.package) ? 'package' : 'public';
      if (imported) { if (owner) put({ start: owner.start, end: owner.end, text: fullName }); need(member, other); continue; }
      if (!around) need(member, isNested && isHere ? 'private' : isHere ? near : isNested ? source.package === file.package ? 'package' : 'public' : source.package === toPackage ? 'package' : 'public');
      if (isNested && !isHere) { const word = source.package === file.package ? 'package' : 'public'; if (RANK[word] > RANK[outside ?? 'private']) outside = word; }
      if (around && !owner) continue;
      if (owner && owner.start === undefined) { say(`${quoted(member)} is used through an object in ${placeName(place)}.`); continue; }
      if (source !== file && M.importsOf(source).some(item => item.isStatic && item.simple === member.name) && !owner) continue;
      const isShort = isHere || around || !isNested; put(owner ? { start: owner.start, end: owner.end, text: isShort ? name : `${own.name}.${name}` } : { start: offset, end: offset, text: `${isShort ? name : `${own.name}.${name}`}.` });
      if (!isHere && !around && !isNested && source.package !== toPackage) files.use(place, fullName); continue;
    }
    if (member.kind === 'method') {
      if (stays.has(member) || around) { if (around && overridden.has(member) && !qualifierOf(place)) say(`${quoted(around)} calls ${quoted(member)}, and a class below '${own.name}' that replaces it is no longer asked.`); continue; }
      need(member, isNested ? 'private' : near); put({ start: offset, end: offset, text: `${field}.` }); continue;
    }
    const use = usageOf(source, offset), target = use?.target.replace(/\s/gu, '') ?? '', isPlain = target === '' || target === 'this.' || target === `${own.name}.this.`; if (around && isPlain) continue;
    if (!isHere || around && !isNested) { say(`${quoted(member)} is used in ${placeName(place)}, where the new object can't be reached.`); continue; }
    const getter = getterName(member), setter = setterName(member);
    if (accessors && use && (use.kind === 'read' || use.isAlone && !(use.sign && /\(/u.test(use.target)))) {
      if (use.kind === 'read') { getters.set(member, getter); put({ start: offset, end: offset + member.name.length, text: `${field}.${getter}()` }); continue; }
      setters.set(member, setter); if (use.sign) getters.set(member, getter);
      const before = use.target.trim() + field, short = /^(?:byte|short|char)$/u.test(member.type), wrap = value => short && use.sign ? `(${member.type}) (${value})` : value;
      if (use.kind === 'step') { put({ start: use.start, end: use.end, text: `${before}.${setter}(${wrap(`${before}.${getter}() ${use.sign} 1`)})` }); continue; }
      const from = source.text.indexOf(use.value, offset + member.name.length); put({ start: use.start, end: use.end, build: part => { const value = part(from, from + use.value.length); return `${before}.${setter}(${use.sign ? wrap(`${before}.${getter}() ${use.sign} ${/[\s?:=]|->/u.test(value) ? `(${value})` : value}`) : value})`; } }); continue;
    }
    need(member, isNested ? 'private' : near); put({ start: offset, end: offset, text: `${field}.` });
  }

  // ----- The new class
  for (const member of members) if (member.kind === 'field' && !member.isStatic && member.isFinal && member.value === undefined) say(`${quoted(member)} can no longer be final, because '${own.name}' gives it its value.`);
  if (isNested && needsBack && release < 16 && members.some(member => member.isStatic || isType(member))) say('A class that needs its object can only have static members from Java 16 on.');
  const now = M.classNamed(M.changed(text, composed(text, inner)), own.path), indent = isNested ? own.indent + step : '', deep = indent + step, hasField = members.some(member => !member.isStatic && !isType(member)) || members.some(member => member.kind === 'class' && !member.isStatic);
  const seen = member => { const word = needs.get(member) ?? 'private'; if (visibility === 'escalate') return RANK[member.visibility] < RANK[word] ? word : member.visibility; const next = visibility === 'as-is' ? member.visibility : visibility; if (RANK[next] < RANK[word]) say(`${quoted(member)} can't be seen where it is needed.`); return next; };
  const textOf = member => M.memberText(now, now.members[own.members.indexOf(member)], { indent: deep, visibility: seen(member) === member.visibility ? undefined : wordOf(seen(member)), drop: ['@Override', ...member.kind === 'field' && !member.isStatic && member.isFinal && member.value === undefined ? ['final'] : []], eol });
  const fields = members.filter(item => item.kind === 'field'), rest = members.filter(item => item.kind !== 'field' && !isType(item)), types = members.filter(isType), all = typeParameters(own), outer = needsBack && !isNested;
  const generics = isNested && needsBack ? [] : outer ? all : usedParameters(own, members.map(item => text.slice(item.start, item.stop))), opens = word => word ? `${word} ` : '', reach = wordOf(visibility === 'escalate' || visibility === 'as-is' ? near : visibility);
  const accessor = (member, isGetter) => { const word = isGetter ? getters.get(member) : setters.get(member); if (!word || rest.some(item => item.name === word && item.parameters.length === (isGetter ? 0 : 1))) return []; return [`${opens(reach)}${isGetter ? member.type : 'void'} ${word}(${isGetter ? '' : `${member.type} ${member.name}`}) {${eol}${deep}${step}${isGetter ? `return ${member.name}` : `this.${member.name} = ${member.name}`};${eol}${deep}}`]; };
  const parts = [[...outer ? [`private final ${own.name}${names(all)} ${back};`] : [], ...fields.map(textOf)].map(item => deep + item).join(eol), ...outer ? [`${deep}public ${name}(${own.name}${names(all)} ${back}) {${eol}${deep}${step}this.${back} = ${back};${eol}${deep}}`] : [],
    ...fields.flatMap(member => [...accessor(member, true), ...accessor(member, false)]).map(item => deep + item), ...[...rest, ...types].map(member => deep + textOf(member))].filter(Boolean);
  const home = isNested ? `${opens(wordOf(outside ?? 'private'))}${needsBack ? '' : 'static '}` : 'public ', body = `${home}class ${name}${declared(generics)} {${eol}${parts.join(`${eol}${eol}`)}${eol}${indent}}`;

  // ----- The old class
  edits.push(...M.removals(own, gone), ...[...stays].map(member => ({ start: member.node.body.start, end: member.node.body.end, text: handing(own, member, field, options) })));
  // Fields that are declared together are raised together.
  const heads = new Map(); for (const [member, word] of raised) if (RANK[word] > RANK[heads.get(member.start)?.word ?? 'private']) heads.set(member.start, { member, word });
  for (const { member, word } of heads.values()) if (visibility === 'as-is') say(`${quoted(member)} stays in '${own.name}' and can't be seen from '${name}'.`); else if (!gone.includes(member)) edits.push(...headEdit(own, member, { visibility: wordOf(word) }));
  const left = own.members.filter(item => !gone.includes(item)), line = `private final ${name}${names(generics)} ${field} = new ${name}${generics.length ? '<>' : ''}(${outer ? 'this' : ''});`, first = hasField ? left.find(item => ['field', 'initializer'].includes(item.kind) && !item.isStatic && mine.edits.some(edit => item.start <= edit.start && edit.end <= item.stop && edit.text.includes(`${field}.`))) : undefined;
  if (first) edits.push({ start: first.at, end: first.at, text: `${line}${eol}${own.indent}${step}` });
  edits.push(...M.insertions({ ...own, members: left }, [...hasField && !first ? [{ kind: 'field', text: line }] : [], ...isNested ? [{ kind: 'class', text: body }] : []], options));
  if (!isNested && toPackage !== file.package) files.use({ uri: own.uri, file }, fullName);
  if (isNested) return { files: files.done(), conflicts, field, stays };
  const created = newFile(own, body, [...members.map(item => [item.start, item.stop]), ...generics.map(item => { const at = text.indexOf(item.text, own.head.genericsAt[0]); return [at, at + item.text.length]; })], { toPackage, siblings, moved: new Set(types.map(item => item.name)) }); for (const problem of created.conflicts) say(problem);
  const isNamed = outer || inner.some(edit => edit.text === `${own.name}.`), added = isNamed && (toPackage !== file.package || own.path.includes('.')) ? M.importEdits(M.source(created.text), [{ name: own.fullName, isStatic: false }]) : [];
  return { files: files.done(), created: M.changed(created.text, added), conflicts, field, stays };
}

// ----- Replace Inheritance with Delegation

const capital = text => text.slice(0, 1).toUpperCase() + text.slice(1);
const startOf = (text, node) => /^(?:this|super)\s*\(/u.exec(text.slice(node?.start ?? text.length))?.[0];
/** The words of a class above as the class below says them: T of "Box<T>" is String below "extends Box<String>". */
function givenTypes(base, given) {
  const all = typeParameters(base), inner = /<([\s\S]*)>\s*$/u.exec(given)?.[1], list = []; let depth = 0, from = 0;
  if (!all.length || inner === undefined) return new Map();
  for (let at = 0; at <= inner.length; at++) { if (inner[at] === '<') depth++; else if (inner[at] === '>') depth--; else if ((inner[at] === ',' || at === inner.length) && !depth) { list.push(inner.slice(from, at).trim()); from = at + 1; } }
  return list.length === all.length ? new Map(all.map((item, index) => [item.name, list[index]])) : new Map();
}
const withTypes = (text, types) => types.size ? text.replace(/(?<![\p{L}\p{N}_$.])[\p{L}_$][\p{L}\p{N}_$]*/gu, word => types.get(word) ?? word) : text;
/** The head of a method without its body, ready for another one. */
const headOf = (own, member, indent, types = new Map()) => withTypes(M.memberText(own, member, { indent, isAbstract: true, withDoc: false, drop: ['@Override', 'abstract'] }), types).replace(/;\s*$/u, ' ');
const parametersOf = (own, member) => member.parameters.map(item => own.file.text.slice(...item.name)).join(', ');

/** The methods of a class that stand for one of the classes above. chain: the class above and those above that one, {own, siblings}[]. */
function replacing(own, chain) {
  const above = chain.flatMap(item => item.own.members.filter(member => member.kind === 'method' && !member.isStatic && member.visibility !== 'private'));
  return own.members.filter(item => item.kind === 'method' && !item.isStatic && above.some(other => other.name === item.name && other.parameters.length === item.parameters.length));
}
/**
 * A class that keeps an object of the class above it instead of being one.
 * chain: the class above and those above that one, the closest first; inherited: the places of names that come from there and that no
 * word stands before. members: the methods that are handed on, {own, siblings, member}[]; heads: the interfaces that the class says itself
 * from now on, {own, siblings, item}[]. inner: the name of the class inside that hands the replaced methods back, when there are any.
 * still: the methods that stand for one of an interface all the same. uses: the places that name the class. getter: whether the object
 * can be asked for. heirs: the names of the classes below.
 */
function replaceInheritance(own, { chain, inherited, members = [], heads = [], field, inner, still = new Set(), uses = [], getter = false, heirs = [], options }) {
  const { file } = own, { text, tokens } = file, eol = M.eolOf(text), step = M.stepOf(own, options), indent = own.indent + step, deep = indent + step, files = filesOf(), mine = files.of({ uri: own.uri, file }), { edits } = mine, conflicts = [], say = line => { if (!conflicts.includes(line)) conflicts.push(line); };
  const [{ own: base }] = chain, given = own.head.extends.items[0], bare = given.text.replace(/<[\s\S]*$/u, ''), replaced = replacing(own, chain), hasInner = replaced.length > 0 || base.isAbstract, type = hasInner ? inner : given.text, maker = hasInner ? inner : `${bare}${/</u.test(given.text) ? '<>' : ''}`, bridges = new Set();
  const named = (name, isCall) => { for (const item of chain) { const member = item.own.members.find(one => one.name === name && one.kind !== 'constructor' && (one.kind === 'method') === isCall && one.visibility !== 'private'); if (member) return { ...item, member }; } return undefined; };
  const isMine = (name, isCall) => own.members.some(one => one.name === name && (one.kind === 'method') === isCall && one.kind !== 'constructor'), far = item => item.member.visibility === 'protected' && item.own.file.package !== file.package;
  const reach = (item, at) => { if (far(item)) say(`'${item.member.name}' is protected in '${item.own.name}' and can't be reached any more in ${placeName({ uri: own.uri, file, offset: at })}.`); };
  edits.push(...M.headRemovals(own, 'extends', own.head.extends.items));

  // ----- What the class has from above
  const within = token => own.node.body.start < token.start && token.end < own.node.body.end, makers = own.members.filter(item => item.kind === 'constructor'), calls = new Map(makers.map(item => [item, startOf(text, item.node.body.statements?.[0])]));
  const firsts = new Set(makers.filter(item => calls.get(item)).map(item => item.node.body.statements[0].start)); let early;
  for (const [index, token] of tokens.entries()) {
    if (!within(token) || !isWord(token.value)) continue;
    const before = tokens[index - 1]?.value, isCall = tokens[index + 1]?.value === '(', around = partsAround(file.parts, token.start).find(node => node.type === 'class-body'), isNamed = tokens[index - 2]?.value === '.' && tokens[index - 3]?.value === own.name;
    const mark = () => { const holder = own.members.find(item => ['field', 'initializer'].includes(item.kind) && !item.isStatic && item.start <= token.start && token.start < item.stop); if (holder && (!early || holder.start < early.start)) early = holder; };
    if (['super', 'this'].includes(token.value) && ['.', '::'].includes(tokens[index + 1]?.value) && (before === '.' ? tokens[index - 2]?.value === own.name : around === own.node.body)) {
      const word = tokens[index + 2], isMethod = tokens[index + 3]?.value === '(' || tokens[index + 1].value === '::', found = word && named(word.value, isMethod); if (!found || token.value === 'this' && isMine(word.value, isMethod)) continue;
      reach(found, token.start); mark();
      if (found.member.isStatic) { edits.push({ start: before === '.' ? tokens[index - 2].start : token.start, end: token.end, text: found.own === base ? bare : found.own.name }); continue; }
      if (token.value === 'this') { edits.push({ start: token.end, end: token.end, text: `.${field}` }); continue; }
      const own_ = replaced.find(item => item.name === word.value); edits.push({ start: token.start, end: token.end, text: before === '.' ? `this.${field}` : field }); if (own_ && isMethod) { bridges.add(own_); edits.push({ start: word.start, end: word.end, text: `super${capital(word.value)}` }); } continue;
    }
    if (['.', '::', '@'].includes(before) || isNamed || isMine(token.value, isCall)) continue;
    const found = named(token.value, isCall); if (!found) continue;
    if (inherited.has(token.start)) { reach(found, token.start); mark(); edits.push({ start: token.start, end: token.start, text: `${field}.` }); continue; }
    // Static ones and types are named with their class.
    if (!(found.member.isStatic || isType(found.member)) || !isCall && M.localsIn(file, ...around_(own, token.start)).has(token.value) || M.importsOf(file).some(item => item.simple === token.value) || before === 'new' && !isType(found.member)) continue;
    if (tokens[index - 1]?.value && M.localPlaces(file, token.start, token.end).length) continue;
    edits.push({ start: token.start, end: token.start, text: `${found.own === base ? bare : found.own.name}.` });
  }

  // ----- The object itself
  const hasValues = makers.some(item => /^super/u.test(calls.get(item) ?? '') && file.parts.some(node => node.type === 'call' && node.start === item.node.body.statements[0].start && node.args.length > 0)), made = [];
  if (!hasValues) {
    made.push({ kind: 'field', text: `private final ${type} ${field} = new ${maker}();` });
    for (const item of makers) if (/^super/u.test(calls.get(item) ?? '')) { const [first] = item.node.body.statements; edits.push(M.removal(text, first.start, first.end)); }
  } else {
    made.push({ kind: 'field', text: `private final ${type} ${field};` }); if (early) say(`'${early.name || 'An initializer'}' needs '${field}' before a constructor gives it its value.`);
    for (const item of makers) {
      const call = calls.get(item), { body } = item.node; if (/^this/u.test(call ?? '')) continue;
      if (call) edits.push({ start: body.statements[0].start, end: body.statements[0].start + 'super'.length, text: `${item.parameters.some(one => text.slice(...one.name) === field) ? 'this.' : ''}${field} = new ${maker}` });
      else edits.push({ start: body.start + 1, end: body.start + 1, text: `${eol}${deep}${field} = new ${maker}();` });
    }
  }
  const needed = new Map(), take = (from, siblings, ranges) => { const { add, conflicts: unclear } = M.importsFor(from, ranges, { file, siblings }); for (const item of add) needed.set(item.name, item); for (const word of unclear) say(`'${word}' means something else in '${own.name}'.`); };
  for (const { own: from, siblings, member } of members) {
    if (own.members.some(item => item.kind === 'method' && item.name === member.name && item.parameters.length === member.parameters.length)) continue;
    reach({ own: from, member }, own.node.name[0]); if (from.file !== file) take(from, siblings, [[member.start, member.node.body?.start ?? member.stop]]);
    made.push({ kind: 'method', text: `${headOf(from, member, indent, from === base ? givenTypes(base, given.text) : new Map())}${handing(own, member, field, options, from)}`.replaceAll(/\r?\n/gu, eol) });
  }
  if (getter) made.push({ kind: 'method', text: `public ${given.text} get${capital(field)}() {${eol}${deep}return ${field};${eol}${indent}}` });
  if (hasInner) {
    // Only the constructors that this class calls are needed.
    const counts = new Set(makers.flatMap(item => /^super/u.test(calls.get(item) ?? '') ? file.parts.filter(node => node.type === 'call' && node.start === item.node.body.statements[0].start).map(node => node.args.length) : [0])), fits = item => item.parameters.some(one => one.isVariable ?? /\.\.\./u.test(base.file.text.slice(item.start, one.name[0]))) || counts.has(item.parameters.length);
    const types = givenTypes(base, given.text), parts = base.members.filter(item => item.kind === 'constructor' && item.visibility !== 'private' && item.parameters.length && fits(item)).map(item => { if (base.file !== file) take(base, chain[0].siblings, [[item.start, item.node.body.start]]); return `${deep}${withTypes(M.memberText(base, item, { indent: deep, isAbstract: true, withDoc: false, visibility: '' }), types).replace(/;\s*$/u, ' ').replace(new RegExp(`(^|\\s)${base.name}(?=\\s*\\()`, 'u'), `$1${inner}`)}{${eol}${deep}${step}super(${parametersOf(base, item)});${eol}${deep}}`; });
    if (parts.length && counts.has(0) && base.members.some(item => item.kind === 'constructor' && !item.parameters.length)) parts.unshift(`${deep}${inner}() {${eol}${deep}}`);
    const call = (member, target, name) => `{${eol}${deep}${step}${member.type === 'void' ? '' : 'return '}${target}.${name}(${parametersOf(own, member)});${eol}${deep}}`;
    for (const member of replaced) parts.push(`${deep}@Override${eol}${deep}${headOf(own, member, deep)}${call(member, `${own.name}.this`, member.name)}`);
    for (const member of bridges) parts.push(`${deep}${headOf(own, member, deep).replace(/^(?:(?:public|protected|private)\s+)?/u, '').replace(new RegExp(`(^|\\s)${member.name}(?=\\s*\\()`, 'u'), `$1super${capital(member.name)}`)}${call(member, 'super', member.name)}`);
    made.push({ kind: 'class', text: `private class ${inner} extends ${given.text} {${eol}${parts.join(`${eol}${eol}`)}${eol}${indent}}` });
  }
  for (const member of replaced) if (member.isOverriding && !still.has(member)) edits.push(...headEdit(own, member, { drop: ['@Override'] }));
  const there = new Set((own.head.implements?.items ?? []).map(item => item.text.replace(/\s/gu, ''))), said = heads.filter(({ item }) => !there.has(item.text.replace(/\s/gu, '')));
  if (said.length) { const line = said.map(({ own: from, siblings, item }) => { if (from.file !== file) take(from, siblings, [[item.start, item.end]]); return withTypes(item.text, from === base ? givenTypes(base, given.text) : new Map()); }).join(', '), edit = M.headEdit(own, 'implements', line); edits.push(own.head.implements ? edit : { ...edit, start: own.head.extends.items[0].end, end: own.head.extends.items[0].end }); }
  if (early && !hasValues) { const [first, ...rest] = made; edits.push({ start: early.at, end: early.at, text: `${first.text}${eol}${indent}` }, ...M.insertions(own, rest, options)); } else edits.push(...M.insertions(own, made, options));
  edits.push(...M.importEdits(file, [...needed.values()]));

  // ----- Where the class is used as the one above it
  const handed = new Set(members.map(item => item.member.name)), above = new Set(chain.map(item => item.own.name));
  if (heirs.length) say(`${heirs.map(name => `'${name}'`).join(', ')} ${heirs.length === 1 ? 'extends' : 'extend'} '${own.name}' and no longer ${heirs.length === 1 ? 'has' : 'have'} what comes from '${base.name}'.`);
  const lost = (place, source, at) => { const word = source.tokens[at], isCall = source.tokens[at + 1]?.value === '(', found = word && isWord(word.value) && !isMine(word.value, isCall) && named(word.value, isCall); if (found && !(isCall && handed.has(word.value))) say(`'${word.value}' comes from '${found.own.name}' and is used through '${own.name}' in ${placeName({ ...place, offset: word.start })}.`); };
  for (const place of uses) {
    const { file: source, offset } = place, at = source.tokens.findIndex(token => token.start === offset); if (at < 0 || source === file && own.node.start <= offset && offset < own.node.name[1]) continue;
    const creation = source.parts.find(node => node.type === 'creation' && node.name[0] <= offset && offset < node.name[1]);
    if (creation) {
      const next = source.tokens.findIndex(token => token.start >= creation.end), first = source.tokens.findIndex(token => token.start === creation.start); if (source.tokens[next]?.value === '.') { lost(place, source, next + 1); continue; }
      let type_ = first - 3; if (source.tokens[type_]?.value === '>') { let depth = 0; do { const { value } = source.tokens[type_]; if (value === '<') depth--; else if (/^>+$/u.test(value)) depth += value.length; type_--; } while (depth > 0 && type_ >= 0); }
      if (source.tokens[first - 1]?.value === '=' && isWord(source.tokens[first - 2]?.value) && above.has(source.tokens[type_]?.value)) { if (getter) files.of(place).edits.push({ start: creation.end, end: creation.end, text: `.get${capital(field)}()` }); else say(`An object of '${own.name}' is kept as '${source.tokens[type_].value}' in ${placeName(place)}.`); }
      continue;
    }
    if (source.tokens[at + 1]?.value === '.' || source.tokens[at + 1]?.value === '::') { lost(place, source, at + 2); continue; }
    const name = source.tokens[at + 1]; if (!isWord(name?.value)) continue; const scope = partsAround(source.parts, name.start).find(node => ['method', 'lambda', 'class-body'].includes(node.type));
    if (scope) for (const [index, token] of source.tokens.entries()) if (token.value === name.value && token.start > name.start && token.end <= scope.end && source.tokens[index + 1]?.value === '.' && !['.', '::'].includes(source.tokens[index - 1]?.value)) lost(place, source, index + 2);
  }
  return { files: files.done(), conflicts, hasInner };
}
/** The member around a place, from where to where. */
const around_ = (own, offset) => { const member = own.members.find(item => item.start <= offset && offset < item.stop); return member ? [member.start, member.stop] : [offset, offset]; };

module.exports = { extractDelegate, replaceInheritance, replacing };
