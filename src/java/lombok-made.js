'use strict';

// Which names Lombok makes from the name of a field, a parameter of a builder, a part of a record or a class. A rename changes the name, the
// next build makes the others anew, and whoever used the old ones no longer compiles (docs/desktop-04980-lombok-rename.md). The rules are those
// that Lombok 1.18.48 was seen to follow. Text only: whether a name in the code is such a one is asked of the engine in lombok-rename.js.

const path = require('node:path');
const { javaFile, partsAround } = require('./java-syntax');

const upper = text => text.charAt(0).toUpperCase() + text.slice(1), isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
const isLower = sign => /^\p{Ll}/u.test(sign ?? ''), isSameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// ----- lombok.config

/** The lines of a lombok.config that say something: { how: '=', '+=', '-=', 'clear' or 'import', key, value }. */
function configLines(text) {
  return text.split(/\r\n|\r|\n/u).map(line => line.trim()).filter(line => line && !line.startsWith('#')).flatMap(line => {
    const [, word, rest] = /^(clear|import)\s+(.+)$/iu.exec(line) ?? []; if (word) return [word.toLowerCase() === 'clear' ? { how: 'clear', key: rest.toLowerCase() } : { how: 'import', value: rest }];
    const [, key, how, value] = /^([\w.]+)\s*([+-]?=)\s*(.*)$/u.exec(line) ?? []; return key ? [{ how, key: key.toLowerCase(), value }] : [];
  });
}
/** What a file says, with the files that it imports before it. */
async function configFile(file, read, seen = new Set()) {
  if (seen.has(file)) return []; seen.add(file);
  const text = await read(file); if (typeof text !== 'string') return [];
  const lines = configLines(text), imported = [];
  // One in a jar, or below a folder that a variable names, is not looked for.
  for (const { how, value } of lines) if (how === 'import' && !/[!<~]/u.test(value)) imported.push(...await configFile(path.resolve(path.dirname(file), value), read, seen));
  return [...imported, ...lines.filter(line => line.how !== 'import')];
}
/** The settings of Lombok for a Java file: those of its folder and of every folder above it, the closest first. `read(file)` answers a text or nothing. */
async function configFor(file, read) {
  const chain = [], value = (lines, key) => lines.findLast(line => line.key === key);
  for (let folder = path.dirname(file); ; folder = path.dirname(folder)) {
    const lines = await configFile(path.join(folder, 'lombok.config'), read); chain.push(lines);
    if (/^true$/iu.test(value(lines, 'config.stopbubbling')?.value ?? '') || path.dirname(folder) === folder) break;
  }
  const one = key => { for (const lines of chain) { const found = value(lines, key); if (found) return found.how === 'clear' ? undefined : found.value; } return undefined; }, is = key => /^true$/iu.test(one(key) ?? '');
  let prefixes = [];
  for (const { how, value: item } of chain.toReversed().flat().filter(line => line.key === 'lombok.accessors.prefix')) prefixes = how === 'clear' ? [] : [...prefixes.filter(own => own !== item), ...how === '-=' ? [] : [item]];
  return { prefixes, isFluent: is('lombok.accessors.fluent'), isBean: /^beanspec$/iu.test(one('lombok.accessors.capitalization') ?? ''), hasNoIs: is('lombok.getter.noisprefix'), constants: one('lombok.fieldnameconstants.innertypename') || 'Fields',
    isUpper: is('lombok.fieldnameconstants.uppercase'), builder: one('lombok.builder.classname') || '*Builder' };
}

// ----- What stands in the source

/** A Java file as it is looked at here. */
const sourceOf = text => ({ text, ...javaFile(text) });
/** The tokens between two places. */
const between = ({ tokens }, from, to) => tokens.filter(token => token.start >= from && token.end <= to);
/** The parts that signs outside of all brackets separate. */
function split(tokens, sign = ',') {
  const list = [[]]; let depth = 0;
  for (const token of tokens) {
    if (['(', '[', '{', '<'].includes(token.value)) depth++; else if ([')', ']', '}'].includes(token.value)) depth--; else if (/^>+$/u.test(token.value)) depth -= token.value.length;
    if (depth === 0 && token.value === sign) list.push([]); else list.at(-1).push(token);
  }
  return list.filter(item => item.length);
}
/** The annotations among some tokens: { name, start, args }, args with the tokens of every value. */
function annotationsIn(tokens) {
  const list = [];
  for (let at = 0; at < tokens.length; at++) {
    if (tokens[at].value !== '@' || !isWord(tokens[at + 1]?.value) || tokens[at + 1].value === 'interface') continue;
    const { start } = tokens[at]; let name = tokens[++at].value; while (tokens[at + 1]?.value === '.') { name += '.' + tokens[at + 2]?.value; at += 2; }
    const args = new Map();
    if (tokens[at + 1]?.value === '(') {
      const from = at += 2; for (let depth = 1; at < tokens.length; at++) { if (tokens[at].value === '(') depth++; else if (tokens[at].value === ')' && --depth === 0) break; }
      for (const item of split(tokens.slice(from, at))) if (item[1]?.value === '=') args.set(item[0].value, item.slice(2)); else args.set('value', item);
    }
    list.push({ name, start, args });
  }
  return list;
}
const texts = value => (value ?? []).filter(token => token.value.startsWith('"')).map(token => token.value.slice(1, -1));
const flag = value => value?.[0]?.value === 'true' ? true : value?.[0]?.value === 'false' ? false : undefined;

const PLAIN = /^(?:Builder|Data|EqualsAndHashCode|Getter|Locked|Setter|Singular|SuperBuilder|Synchronized|ToString|Value|With)(?:\.|$)/u, EXPERIMENTAL = /^(?:Accessors|FieldDefaults|FieldNameConstants|NonFinal|SuperBuilder|UtilityClass|WithBy|Wither)(?:\.|$)/u;
/** What an annotation is called in Lombok, "Builder.Default" with the one that it stands in. Nothing for the annotations of others. */
function lombokName({ tokens }, name) {
  const own = value => /^lombok\.(?:experimental\.)?(.+)$/u.exec(value)?.[1]; if (name.startsWith('lombok.')) return own(name);
  const [first] = name.split('.'), stars = [];
  for (let at = 0; at < tokens.length; at++) {
    if (tokens[at].value !== 'import' || tokens[at + 1]?.value === 'static') { if (['class', 'interface', 'enum', '{'].includes(tokens[at].value)) break; continue; }
    let all = ''; while (++at < tokens.length && tokens[at].value !== ';') all += tokens[at].value;
    if (all.endsWith('.*')) stars.push(all.slice(0, -2)); else if (all.endsWith('.' + first)) { const from = own(all); return from && from + name.slice(first.length); }
  }
  if (stars.includes('lombok') && PLAIN.test(name) || stars.includes('lombok.experimental') && EXPERIMENTAL.test(name)) return name;
  return stars.includes('lombok.Builder') && /^(?:Default|ObtainVia)$/u.test(name) ? 'Builder.' + name : undefined;
}
const named = (source, tokens) => annotationsIn(tokens).flatMap(item => { const name = lombokName(source, item.name); return name ? [{ ...item, name }] : []; });
/** The annotations of Lombok before a type. Its part begins at the word class. */
function onType(source, node) {
  const end = source.tokens.findIndex(token => token.start === node.start); let from = end;
  for (let depth = 0; from > 0; from--) { const { value } = source.tokens[from - 1]; if (value === ')') depth++; else if (value === '(') depth--; else if (depth === 0 && [';', '{', '}'].includes(value)) break; }
  return named(source, source.tokens.slice(from, end));
}
const nameOf = ({ text }, node) => node?.name && text.slice(...node.name);
const membersOf = node => node?.body?.members ?? [];
const onMember = (source, node) => named(source, between(source, node.start, node.name?.[0] ?? node.names?.[0]?.[0] ?? node.end));
/** The type that a part stands in. Nothing in an anonymous class: Lombok makes nothing there. */
function typeAround(node) { for (let now = node?.parent; now; now = now.parent) { if (now.type === 'type') return now; if (now.type === 'creation' || now.type === 'constant') return undefined; } return undefined; }
/** The parts of a record, or the parameters of a method, as { name: [start, end], type, tokens }. from: where the bracket opens. */
function listed(source, from) {
  const first = source.tokens.findIndex(token => token.start >= from && token.value === '('), list = []; if (first < 0) return list;
  let end = first; for (let depth = 0; end < source.tokens.length; end++) { if (source.tokens[end].value === '(') depth++; else if (source.tokens[end].value === ')' && --depth === 0) break; }
  for (const tokens of split(source.tokens.slice(first + 1, end))) { const at = tokens.findLastIndex(token => isWord(token.value)); if (at > 0) list.push({ name: [tokens[at].start, tokens[at].end], type: tokens[at - 1].value, tokens: tokens.slice(0, at) }); }
  return list;
}
const componentsOf = (source, type) => type.word === 'record' ? listed(source, type.name[1]) : [];

/**
 * The declaration at a place whose name others are made from: { kind, name, offset, type, isFlag, own, isStatic, isFixed, maker }.
 * kind: type, field, component or parameter. type: the type that it stands in, itself for a type. own: the annotations on it. isFlag: a boolean.
 * isFixed: a final field with a value, that nobody can set. maker: the method or constructor of a parameter.
 */
function subjectAt(source, offset) {
  const { text, parts } = source, around = partsAround(parts, offset), [first] = around; if (!first) return undefined;
  const type = first.type === 'type' ? first : typeAround(first) ?? around.find(node => node.type === 'type');
  if (first.type === 'type') {
    if (first.name[0] === offset) return { kind: 'type', name: nameOf(source, first), offset, type: first, own: onType(source, first) };
    const part = componentsOf(source, first).find(({ name }) => name[0] === offset);
    return part && { kind: 'component', name: text.slice(...part.name), offset, type: first, own: named(source, part.tokens), isFlag: part.type === 'boolean' };
  }
  const field = around.find(node => node.type === 'field'), at = field?.names.findIndex(([start]) => start === offset) ?? -1;
  if (at >= 0) {
    if (typeAround(field) !== type || !type) return undefined;
    const own = onMember(source, field), before = between(source, field.start, field.names[0][0]).at(-1)?.value, isFinal = field.modifiers.includes('final') || onType(source, type).some(item => item.name === 'Value') && !own.some(item => item.name === 'NonFinal');
    const behind = source.tokens.find(token => token.start >= field.names[at][1])?.value;
    return { kind: 'field', name: text.slice(offset, field.names[at][1]), offset, type, own, isFlag: before === 'boolean' && behind !== '[', isStatic: field.modifiers.includes('static'), isFixed: isFinal && behind === '=' };
  }
  const maker = around.find(node => node.type === 'method'), parameter = maker?.name && listed(source, maker.name[1]).find(({ name }) => name[0] === offset);
  return parameter && typeAround(maker) ? { kind: 'parameter', name: text.slice(...parameter.name), offset, type: typeAround(maker), own: named(source, parameter.tokens), isFlag: parameter.type === 'boolean', maker } : undefined;
}

// ----- The names

/** Endings that become singular. An ending with a capital letter counts as a whole word only, one with "-" needs something before it. "!": Lombok doesn't guess. */
const SINGULARS = `quizzes quiz,matrices matrix,indices index,vertices vertex,statuses status,aliases alias,alias !,species !,Axes !,-axes axe,sexes sex,Testes testis,movies movie,octopodes octopus,buses bus,Mice mouse,Lice louse,News !,Men man,Women woman,
minutiae minutia,shoes shoe,synopses synopsis,prognoses prognosis,theses thesis,diagnoses diagnosis,bases base,analyses analysis,Crises crisis,children child,moves move,zombies zombie,-quies quy,-us !,-is !,series !,-ies y,-oes o,hives hive,-tives tive,
-sses ss,-ches ch,-xes x,-shes sh,-lves lf,-rves rf,saves save,Leaves leaf,-ves !,-ss !,-s `.split(/,\s*/u).map(item => item.split(' '));
/** The name for one of many, or nothing when Lombok wants to be told. */
function singularOf(name) {
  for (const [many, one] of SINGULARS) {
    const isEnd = many[0] === '-', end = isEnd ? many.slice(1) : many, at = name.length - end.length;
    if (at < (isEnd ? 1 : 0) || !isSameName(name.slice(at), end) || /^\p{Lu}/u.test(many) && at > 0 && !/^\p{Lu}/u.test(name.slice(at))) continue;
    return one === '!' ? undefined : name.slice(0, at) + (/^\p{Lu}/u.test(name.slice(at)) ? upper(one) : one);
  }
  return undefined;
}
/** A name without its prefix. Nothing when it has none of them: no accessor is made for such a field. */
function withoutPrefix(name, prefixes) {
  if (!prefixes.length) return name;
  for (const prefix of prefixes) {
    if (!prefix) return name; if (name.length <= prefix.length || !name.startsWith(prefix)) continue;
    const rest = name.slice(prefix.length); if (/\p{L}$/u.test(prefix) && isLower(rest)) continue;
    return rest.charAt(0).toLowerCase() + rest.slice(1);
  }
  return undefined;
}
/** Two words as one name: get and size. */
const joined = (word, name, { isBean }) => word + (isBean && /^\p{Ll}[\p{Lu}\p{Lt}]/u.test(name) ? name : upper(name));
/** ownerSize as OWNER_SIZE: a sign before every capital letter. */
const constantOf = name => name.replace(/(?<=.)\p{Lu}/gu, sign => '_' + sign).toUpperCase();

/** How the accessors of a field are called: what it says itself, then its type, the types around that one, and lombok.config. */
function accessorsOf(source, { own, type }, config) {
  const levels = [own]; for (let now = type; now; now = typeAround(now)) levels.push(onType(source, now));
  const all = levels.flatMap(list => list.filter(item => item.name === 'Accessors')), prefix = all.find(item => item.args.has('prefix')), fluent = all.find(item => flag(item.args.get('fluent')) !== undefined);
  return { ...config, prefixes: prefix ? texts(prefix.args.get('prefix')) : config.prefixes, isFluent: fluent ? flag(fluent.args.get('fluent')) : config.isFluent };
}
/** The name of the class that builds a type, or what a method makes. */
const builderNamed = (builder, name, config) => (texts(builder.args.get('builderClassName'))[0] || config.builder).replaceAll('*', upper(name));
/** The type that a method with a builder makes, by its simple name. */
function madeBy(source, maker) {
  if (maker.isConstructor) return undefined;
  const tokens = between(source, maker.start, maker.name[0]); let at = tokens.length - 1; while (['[', ']'].includes(tokens[at]?.value)) at--;
  for (let depth = 0; at >= 0; at--) { const { value } = tokens[at]; if (/^>+$/u.test(value)) depth += value.length; else if (value === '<') depth--; else if (depth === 0) break; }
  return isWord(tokens[at]?.value) ? { name: tokens[at].value === 'void' ? 'Void' : upper(tokens[at].value), start: tokens[at].start } : undefined;
}
/** Where a class stands in the source that Lombok only adds to: the builder that somebody wrote a part of. */
const handWritten = (source, type, name) => membersOf(type).find(node => node.type === 'type' && nameOf(source, node) === name);

/**
 * The names that are made from one: { role, word, kind, by, args }. word is missing where Lombok makes none from this name.
 * kind: method, type, constant (inner: the class of the constants) or part, the field of a builder that somebody wrote by hand.
 * by: where the annotations stand that make it; the engine shows a made member there. args: 0 or 1 where a method without a value has a twin with one.
 */
function namesFrom(source, subject, name, config) {
  const { kind, type, own, isFlag, isStatic, isFixed, maker } = subject, list = [], above = onType(source, type);
  // What stands on the class is not for static fields and for those with a $ before their name.
  const isDollar = name.startsWith('$'), at = (...names) => [...own, ...isStatic || isDollar ? [] : above].filter(item => names.includes(item.name)).map(item => item.start), add = (role, word, by, more) => { if (by.length) list.push({ role, word, by, kind: 'method', ...more }); };
  if (kind === 'type') {
    const makers = [...own.filter(item => ['Builder', 'SuperBuilder'].includes(item.name)), ...membersOf(type).filter(node => node.type === 'method' && node.isConstructor && node.name).flatMap(node => onMember(source, node).filter(item => item.name === 'Builder'))];
    for (const item of makers) for (const end of item.name === 'SuperBuilder' ? ['', 'Impl'] : ['']) if (/\*/u.test(texts(item.args.get('builderClassName'))[0] || config.builder)) add(`builder class${end} ${item.start}`, builderNamed(item, name, config) + end, [item.start], { kind: 'type', type });
    return list;
  }
  const how = accessorsOf(source, subject, config), base = withoutPrefix(name, how.prefixes), isBare = isFlag && !how.hasNoIs;
  // isOpen of a boolean is called open, but not with fluent.
  const plain = base !== undefined && isBare && /^is\P{Ll}/u.test(base) ? base.slice(2) : base, word = (sign, fluent) => base === undefined ? undefined : fluent && how.isFluent ? base : joined(sign, plain, how);
  if (kind !== 'parameter') {
    if (kind === 'field') { add('getter', word(isBare ? 'is' : 'get', true), at('Getter', 'Data', 'Value'), { args: 0 }); if (!isFixed) add('setter', word('set', true), at('Setter', 'Data'), { args: 1 }); }
    if (!isFixed && !isStatic) { add('with', word('with'), at('With', 'Wither')); add('withBy', word('with') && word('with') + 'By', at('WithBy')); }
    if (!isStatic && !isDollar) for (const item of above.filter(one => one.name === 'FieldNameConstants')) {
      const isLeftOut = own.some(one => one.name === 'FieldNameConstants.Exclude') || flag(item.args.get('onlyExplicitlyIncluded')) && !own.some(one => one.name === 'FieldNameConstants.Include');
      if (!isLeftOut) add('constant', config.isUpper ? constantOf(name) : name, [item.start], { kind: 'constant', inner: texts(item.args.get('innerTypeName'))[0] || config.constants });
    }
  }
  if (isStatic || isDollar) return list;
  const isDefault = own.some(item => item.name === 'Builder.Default'), singular = own.find(item => item.name === 'Singular'), part = base ?? name;
  for (const item of kind === 'parameter' ? onMember(source, maker).filter(one => one.name === 'Builder') : isFixed && !isDefault ? [] : above.filter(one => ['Builder', 'SuperBuilder'].includes(one.name))) {
    const sign = texts(item.args.get('setterPrefix'))[0] ?? '', call = value => value && (sign ? joined(sign, value, how) : value), more = { builder: { item, name: builderNamed(item, maker ? madeBy(source, maker)?.name ?? nameOf(source, type) : nameOf(source, type), config) } }, one = singular && (texts(singular.args.get('value'))[0] || singularOf(part));
    add('build', call(part), [item.start], more);
    if (singular) { add('build one', call(one), [item.start], more); add('clear', joined('clear', part, how), [item.start], more); }
    for (const end of ['', '$value', '$set', '$key']) add(`part${end}`, part + end, [item.start], { ...more, kind: 'part' });
  }
  return list;
}
/** The class of a builder that somebody wrote a part of, for a name of a member. */
const builderOf = (source, { type }, { builder }) => builder && handWritten(source, type, builder.name);

/**
 * The names that a rename changes with it: { role, old, next, kind, by, args, inner, builder, hand }, those that stay the same left out. next is
 * missing where Lombok makes nothing from the new name. hand: where somebody wrote the member that Lombok would have made.
 */
function madeWith(source, subject, next, config) {
  const after = new Map(namesFrom(source, subject, next, config).map(item => [item.role, item.word])), methods = membersOf(subject.type).filter(node => node.type === 'method' && node.name && !node.isConstructor);
  return namesFrom(source, subject, subject.name, config).flatMap(({ word: old, ...item }) => {
    if (old === undefined || old === after.get(item.role)) return [];
    const own = { ...item, old, next: after.get(item.role), hand: [] };
    if (item.kind === 'type') { const node = handWritten(source, subject.type, old); if (node) own.hand = [node, ...membersOf(node).filter(one => one.type === 'method' && one.isConstructor && nameOf(source, one) === old)].map(one => one.name[0]); return [own]; }
    if (item.kind === 'constant') return [own];
    const builder = builderOf(source, subject, item);
    if (item.kind === 'part') { if (!builder) return []; own.within = [builder.start, builder.end]; own.hand = membersOf(builder).flatMap(node => node.type === 'field' ? node.names : []).filter(([start, end]) => source.text.slice(start, end) === old).map(([start]) => start); return [own]; }
    if (item.builder) { own.hand = membersOf(builder).filter(node => node.type === 'method' && node.name && nameOf(source, node) === old).map(node => node.name[0]); return [own]; }
    // Lombok makes no member where one of this name stands, whatever its values are.
    return methods.some(node => isSameName(nameOf(source, node), old)) ? [] : [own];
  });
}
/** The names that a method with a builder makes from the type that it answers, for a file that names this type. */
function madeByMethods(source, old, next, config) {
  return source.parts.filter(node => node.type === 'method' && node.name && !node.isConstructor && typeAround(node)).flatMap(node => {
    const made = madeBy(source, node); if (made?.name !== old) return [];
    return onMember(source, node).filter(item => item.name === 'Builder' && /\*/u.test(texts(item.args.get('builderClassName'))[0] || config.builder)).map(item => {
      const word = builderNamed(item, old, config), type = typeAround(node), hand = handWritten(source, type, word);
      return { role: `builder class ${item.start}`, old: word, next: builderNamed(item, next, config), kind: 'type', by: [item.start], type, start: made.start, hand: hand ? [hand, ...membersOf(hand).filter(one => one.type === 'method' && one.isConstructor && nameOf(source, one) === word)].map(one => one.name[0]) : [] };
    });
  });
}

/** Where the fields of a type and the parts of a record have their names. */
const placesIn = (source, type) => [...componentsOf(source, type).map(item => item.name[0]), ...membersOf(type).flatMap(node => node.type === 'field' ? node.names.map(([start]) => start) : [])];
/** The declaration that the name of a made member comes from: its place in the source. offset: where the engine shows the member. */
function originOf(source, offset, word, config) {
  const { text, parts } = source, isIt = subject => subject && namesFrom(source, subject, subject.name, config).some(item => item.word === word && item.kind !== 'part' && (item.by.includes(offset) || subject.offset === offset));
  if (text[offset] !== '@') { const own = subjectAt(source, offset); return own?.kind === 'component' && own.name === word || isIt(own) ? own : undefined; }
  const type = parts.find(node => node.type === 'type' && onType(source, node).some(item => item.start === offset)), member = type ? undefined : partsAround(parts, offset).find(node => ['field', 'method'].includes(node.type));
  const places = type ? [type.name[0], ...placesIn(source, type)]
    : member?.type === 'field' ? member.names.map(([start]) => start) : member?.name ? [...listed(source, member.name[1]).map(item => item.name[0]), ...member.isConstructor && typeAround(member) ? [typeAround(member).name[0]] : []] : [];
  // Before the parts of a record its annotations belong to them.
  const part = !type && !member ? parts.filter(node => node.type === 'type' && node.word === 'record').flatMap(node => componentsOf(source, node)).find(item => item.tokens.some(token => token.start === offset)) : undefined;
  const found = [...places, ...part ? [part.name[0]] : []].map(place => subjectAt(source, place)).filter(isIt); return found.length === 1 ? found[0] : undefined;
}

/** Where a method names the type that its builder is called after, for the name of this builder. */
function answerOf(source, offset, word, config) {
  const node = partsAround(source.parts, offset).find(item => item.type === 'method'), made = node && madeBy(source, node);
  return made && madeByMethods(source, made.name, made.name, config).find(item => item.old === word && item.by.includes(offset))?.start;
}

/** The texts in annotations that Lombok takes for the name of this field, and nobody else: { start, end, name }. */
function mentionsOf(source, subject) {
  if (!['field', 'component'].includes(subject.kind)) return [];
  const { type, name } = subject, found = (item, ...keys) => keys.flatMap(key => item.args.get(key) ?? []).filter(token => token.value === `"${name}"`).map(({ start, end }) => ({ start, end, name: item.name }));
  const inside = [...onType(source, type), ...named(source, between(source, type.name[1], type.end))].filter(item => typeAt(source, type, item.start));
  return inside.flatMap(item => /^(?:ToString|EqualsAndHashCode)$/u.test(item.name) ? item.start < type.start ? found(item, 'of', 'exclude') : [] : /^(?:Synchronized|Locked(?:\.\w+)?)$/u.test(item.name) ? found(item, 'value') : item.name === 'Builder.ObtainVia' ? found(item, 'field') : []);
}
/** Whether a place belongs to a type itself and not to one inside of it. */
const typeAt = ({ parts }, type, offset) => offset < type.start || partsAround(parts, offset).find(node => node.type === 'type') === type;
/** The parameters or the field that toBuilder() connects with this one by its name alone. */
function partnersOf(source, { kind, name, type, maker, own }) {
  const reads = node => onMember(source, node).some(item => item.name === 'Builder' && flag(item.args.get('toBuilder'))), isFree = list => !list.some(item => item.name === 'Builder.ObtainVia');
  if (kind === 'parameter') return reads(maker) && isFree(own) ? membersOf(type).flatMap(node => node.type === 'field' ? node.names : []).filter(([start, end]) => source.text.slice(start, end) === name).map(([start, end]) => ({ start, end })) : [];
  return kind !== 'field' ? [] : membersOf(type).filter(node => node.type === 'method' && node.name && reads(node)).flatMap(node => listed(source, node.name[1])).filter(item => source.text.slice(...item.name) === name && isFree(named(source, item.tokens))).map(({ name: [start, end] }) => ({ start, end }));
}

module.exports = { accessorsOf, answerOf, between, builderOf, configFor, isSameName, madeByMethods, madeWith, membersOf, mentionsOf, nameOf, namesFrom, onType, originOf, partnersOf, placesIn, singularOf, sourceOf, subjectAt, typeAround };
