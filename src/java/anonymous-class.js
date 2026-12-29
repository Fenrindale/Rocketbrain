'use strict';

// Choosing an interface or an abstract class behind `new` writes the anonymous class with all the methods it has to implement, as
// IntelliJ IDEA 2026.3 does in basic and in smart completion (docs/desktop-04880-java-completion.md). The completion writes the name
// with empty braces; the Java engine then tells the methods and their types, and the braces are filled here in the form of the
// original: @Override, the method, and in it an empty line or its default result.

const G = require('./generate');
const M = require('./class-members');
const { changedPiece, codeOf, partners } = require('./closing-keys');
const { positions } = require('./format-edits');
const { writeStep } = require('../one-step-edit');
const { isRocketbrainDesktop } = require('../workspace-mode');

const FILL = 'rocketbrain.java.implementAnonymousClass', UNSEEN = 'rocketbrain.desktop.unseenText', LONGEST = 1024 * 1024, OBJECT = 'java.lang.Object';
/**
 * How long the import of a completed type may take, how often the engine is asked in that time, and how long after a change it mostly has not
 * read the text yet: nobody has looked at the empty braces before that either. HEARD: how long the extension waits for a key that the window had first.
 * COMPOSED: how long methods that are known wait for the end of a letter that is being composed: the last one of a Korean word is that until the next key.
 */
const PATIENCE = 5000, PAUSE = 100, SETTLING = 1000, HEARD = 10, COMPOSED = 60000;
const MODIFIERS = new Set(['public', 'protected', 'private', 'abstract', 'static', 'final', 'synchronized', 'native', 'strictfp', 'default']);
const isWord = char => char !== undefined && /[\p{L}\p{N}_$]/u.test(char), blanksOf = line => /^[ \t]*/u.exec(line)[0];
/** The parts of a list between angle brackets: "<String, List<Part>>" has two. */
const listed = generics => { const parts = []; let depth = 0, part = ''; for (const char of generics.trim().slice(1, -1)) { if (char === ',' && !depth) { parts.push(part.trim()); part = ''; continue; } if (char === '<') depth++; else if (char === '>') depth--; part += char; } return part.trim() ? [...parts, part.trim()] : parts; };
/** The types that a class is created with: a wildcard can't be one of them and gives way to its bound, or to Object. */
const withoutWildcards = generics => { const parts = listed(generics); return parts.some(part => part.startsWith('?')) ? `<${parts.map(part => part.startsWith('?') ? part.replace(/^\?\s*(?:(?:extends|super)\b\s*)?/u, '') || 'Object' : part).join(', ')}>` : generics; };
/** The names of the type parameters that a list declares: T of "<T extends Part>". */
const declaredNames = generics => listed(generics || '<>').map(part => /^(?:@[\p{L}\p{N}_$.]+(?:\([^)]*\))?\s+)*([\p{L}\p{N}_$]+)/u.exec(part)?.[1]).filter(Boolean);

/**
 * What the engine proposes for an anonymous class: a name, perhaps with types, brackets and empty braces. isOpen: its types are only
 * the names of the type's own parameters, or left to the compiler. isStray: whether a name means nothing in the file (strayNames).
 */
function anonymousProposal(text, isStray = () => false) {
  const found = /^((?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*)\s*(<[\s\S]*>)?\s*\([\s\S]*\)\s*\{\s*\$\{?0\}?\s*\};?$/u.exec(text); if (!found) return undefined;
  const given = found[2] ?? '', generics = given.replace(/\$\{\d+:([^}]*)\}/gu, '$1').replace(/\$\d+/gu, '');
  return { name: found[1], generics, isOpen: generics !== given || /^<\s*>$/u.test(generics) || codeOf(generics).some((token, index, code) => token.kind === 'word' && code[index - 1]?.value !== '.' && isStray(token.value)) };
}

/** The type of the variable that a `new` before a place gives its value to, as it is written: "List<String> all = new " has List and <String>. */
function variableBefore(text, at) {
  let from = at; for (let lines = 0; from > 0 && lines < 6; lines++) from = text.lastIndexOf('\n', from - 2) + 1;
  const piece = text.slice(from, at), code = codeOf(piece), last = code.length - 1; let open = last - 3;
  if (code[last]?.value !== 'new' || code[last - 1]?.value !== '=' || code[last - 2]?.kind !== 'word') return undefined; if (code[open]?.kind === 'word') return { name: code[open].value, generics: '' }; if (code[open]?.value !== '>') return undefined;
  for (let depth = 0; open >= 0; open--) { if (code[open].value === '>') depth++; else if (code[open].value === '<' && !--depth) break; }
  return open > 0 && code[open - 1].kind === 'word' ? { name: code[open - 1].value, generics: piece.slice(code[open].start, code[last - 3].end) } : undefined;
}

/**
 * The name of a proposed anonymous class with its types: those of the variable when the engine left them open and they fit. Where types
 * stand behind the name already the engine names none; then they stay, unless the variable has its own.
 */
function anonymousHead(proposal, declared, behind = '') {
  const { name, generics, isOpen } = proposal, isSame = declared?.name === simpleOf(name);
  if (!generics) return name + withoutWildcards(isSame && declared.generics || behind);
  if (!isOpen) return name + withoutWildcards(generics.replace(/\s*,\s*/gu, ', '));
  const count = listed(generics).length; return name + (isSame || declared && count && count === listed(declared.generics).length ? withoutWildcards(declared.generics) : behind || '<>');
}

/**
 * How much of the line belongs to the name: its types, or the types and empty brackets.
 * Only a proposed anonymous class needs the contents of an existing constructor call.
 */
function behindName(rest, withCall = false) {
  let types = 0, at = /^\s*/u.exec(rest)[0].length;
  if (rest[at] === '<') for (let depth = 0; at < rest.length && !';(){}'.includes(rest[at]); at++) if (rest[at] === '<') depth++; else if (rest[at] === '>' && !--depth) { types = at + 1; break; }
  const all = types + (/^\s*\(\s*\)/u.exec(rest.slice(types))?.[0].length ?? 0);
  if (!withCall) return { types, all };
  const open = types + /^\s*/u.exec(rest.slice(types))[0].length;
  if (rest[open] !== '(') return { types, all, call: '()' };
  // Parentheses inside literals, comments and nested calls belong to the argument.
  const code = codeOf(rest.slice(open)), close = partners(code).get(0);
  if (close === undefined) return { types, all, incomplete: true };
  const end = open + code[close].end;
  return { types, all: end, call: all === types ? rest.slice(open, end) : '()', hasBody: code[close + 1]?.value === '{' };
}

/** Where the type begins in `new Outer.Inner` or `new p.Outer.Inner`. */
function creationAt(text, start) {
  const from = text.lastIndexOf('\n', start - 1) + 1, line = text.slice(from, start);
  if (!line.includes('new')) return undefined;
  const code = codeOf(line); let at = code.length - 1;
  while (code[at]?.value === '.' && code[at - 1]?.kind === 'word') at -= 2;
  if (code[at]?.value !== 'new') return undefined;
  const qualifier = code.slice(at + 1).map(token => token.value).join('');
  return { qualifier, start: qualifier ? from + code[at + 1].start : start };
}

/**
 * The anonymous class whose braces are the nearest around a place: where its `new` and its braces are, its type as written, whether
 * nothing stands in the braces, not even a comment, and the word or sign before the `new`.
 */
function anonymousAt(text, offset, code = codeOf(text), pairs = partners(code)) {
  let brace;
  for (let index = 0; index < code.length && code[index].end <= offset; index++) { const close = pairs.get(index); if (code[index].kind === 'sign' && code[index].value === '{' && (close === undefined || code[close].start >= offset)) brace = index; }
  const call = brace !== undefined && code[brace - 1]?.value === ')' ? pairs.get(brace - 1) : undefined, close = pairs.get(brace); if (call === undefined || close === undefined) return undefined;
  let at = call - 1;
  for (let depth = 0; at >= 0; at--) { const { kind, value } = code[at]; if (value === '>') depth++; else if (value === '<') depth--; else if (depth) continue; else if (kind === 'word' && value === 'new') break; else if (kind !== 'word' && value !== '.') return undefined; }
  if (at < 0 || at === call - 1) return undefined;
  return { index: brace, start: code[at].start, type: text.slice(code[at + 1].start, code[call - 1].end).replace(/\s+/gu, ''), open: code[brace].start, close: code[close].end, isEmpty: !text.slice(code[brace].end, code[close].start).trim(), before: code[at - 1]?.value };
}

/** Whether an anonymous class is the end of a statement or of a field that has no semicolon yet. */
function isUnended(text, own, code, pairs) {
  const next = code[pairs.get(own.index) + 1]; if (['{', ','].includes(own.before) || next && next.value !== '}' && !(text.slice(own.close, next.start).includes('\n') && (next.kind === 'word' || '@{'.includes(next.value)))) return false;
  let at = code.findIndex(token => token.start === own.start) - 1; for (; at >= 0; at--) { const from = pairs.get(at); if (from < at) at = from; else if (code[at].kind === 'sign' && '([{'.includes(code[at].value)) break; }
  return code[at]?.value === '{';
}

/** The methods between the braces of a class, as the engine wrote them: what the head of each says. */
function methodsIn(text, code, pairs, brace) {
  const close = pairs.get(brace), found = [], written = (from, to) => text.slice(code[from].start, code[to].end).replace(/\s+/gu, ' ');
  const headOf = (from, to) => {
    const words = []; let at = from, generics = '';
    for (; at < to; ) {
      if (code[at].value === '@') { at += 2; while (code[at]?.value === '.') at += 2; if (code[at]?.value === '(') at = (pairs.get(at) ?? at) + 1; }
      else if (code[at].kind === 'word' && MODIFIERS.has(code[at].value)) words.push(code[at++].value); else break;
    }
    if (code[at]?.value === '<') { const start = at; for (let depth = 0; at < to; at++) { if (code[at].value === '<') depth++; else if (code[at].value === '>' && !--depth) break; } generics = at < to ? written(start, at++) : ''; }
    let open = at; for (let depth = 0; open < to && (depth || code[open].value !== '('); open++) { if (code[open].value === '<') depth++; else if (code[open].value === '>') depth--; }
    const shut = pairs.get(open); if (open >= to || shut === undefined || shut >= to || open - at < 2 || code[open - 1].kind !== 'word') return undefined;
    const parameters = [];
    for (let start = open + 1, index = start, depth = 0; index <= shut; index++) {
      const { value } = code[index]; if (value === '<') depth++; else if (value === '>') depth--; if (index < shut && (value !== ',' || depth)) continue;
      let first = start; for (; first < index; ) { if (code[first].value === '@') { first += 2; while (code[first]?.value === '.') first += 2; if (code[first]?.value === '(') first = (pairs.get(first) ?? first) + 1; } else if (code[first].value === 'final') first++; else break; }
      if (index - 1 > first && code[index - 1].kind === 'word') parameters.push({ type: written(first, index - 2), name: code[index - 1].value }); else if (index > start) return undefined;
      start = index + 1;
    }
    return { visibility: words.find(word => word === 'public' || word === 'protected') ?? '', generics, type: written(at, open - 2), name: code[open - 1].value, parameters, throws: code[shut + 1]?.value === 'throws' && shut + 2 < to ? written(shut + 2, to - 1) : '' };
  };
  for (let at = brace + 1; close !== undefined && at < close;) {
    let end = at; while (end < close && code[end].value !== '{' && code[end].value !== ';') end = (code[end].value === '(' ? pairs.get(end) ?? end : end) + 1;
    const last = code[end]?.value === '{' ? pairs.get(end) : end; if (end >= close || last === undefined) break;
    const method = code[end].value === '{' ? headOf(at, end) : undefined; if (method) found.push(method);
    at = last + 1;
  }
  return found;
}

/** The names of the type parameters that the classes and methods between two places of the code declare. */
function typeNamesIn(text, code, pairs, from, to) {
  const found = [], isDeclared = at => {
    const before = code[at - 1]; if (!before || before.kind === 'sign' && ';{}'.includes(before.value) || before.kind === 'word' && MODIFIERS.has(before.value) || ['class', 'interface', 'record'].includes(code[at - 2]?.value)) return true;
    let name = before.value === ')' ? (pairs.get(at - 1) ?? 0) - 1 : at - 1; while (code[name - 1]?.value === '.') name -= 2; return code[name - 1]?.value === '@';
  };
  for (let at = from; at < to; at++) {
    if (code[at].value !== '<' || !isDeclared(at)) continue;
    let end = at; for (let depth = 0; end < to; end++) if (code[end].value === '<') depth++; else if (code[end].value === '>' && !--depth) break;
    if (end < to) { found.push(...declaredNames(text.slice(code[at].start, code[end].end))); at = end; }
  }
  return found;
}
/** Those that the classes and methods around a place declare. */
function typeNamesAround(text, place, code, pairs) {
  const found = new Set();
  code.forEach((token, brace) => {
    const close = pairs.get(brace); if (token.kind !== 'sign' || token.value !== '{' || token.start >= place || close !== undefined && code[close].start < place) return;
    let from = brace; while (from && !(code[from - 1].kind === 'sign' && ';{}'.includes(code[from - 1].value))) from--; for (const name of typeNamesIn(text, code, pairs, from, brace)) found.add(name);
  });
  return found;
}

const simpleOf = name => name.slice(name.lastIndexOf('.') + 1), NOTHING = { text: 'null', imports: [] };
/** Whether a type is written in a file. */
const isWrittenIn = (code, simple) => code.some((token, index) => token.kind === 'word' && ['class', 'interface', 'enum', 'record'].includes(token.value) && code[index + 1]?.value === simple);
/**
 * Tells of a short name in capitals, such as T or K2, whether it means nothing at a place of a file. Where the engine doesn't know the
 * types that are wanted it writes the names that the proposed type gave its own parameters, and those are unknown here. A class with such
 * a name is written, imported or used somewhere in the file.
 */
function strayNames(text, place) {
  const code = codeOf(text), pairs = partners(code), around = typeNamesAround(text, place, code, pairs), declared = new Set(typeNamesIn(text, code, pairs, 0, code.length)), imported = new Set(M.importsOf(M.source(text)).filter(item => !item.isStatic).map(item => item.simple));
  const isUsed = name => code.some((token, index) => { const before = code[index - 1]?.value, next = code[index + 1]; return token.value === name && (next?.kind === 'word' || '<,'.includes(before) && next?.value === '>' || before === '<' && next?.value === ','); });
  return name => /^\p{Lu}{1,2}\p{N}?$/u.test(name) && !around.has(name) && !imported.has(name) && !isWrittenIn(code, name) && (declared.has(name) || !isUsed(name));
}
/** Takes its class from a type parameter: the engine writes the T of a class as Kettle.T, which is no type. */
function plainParameters(text, place, generics) {
  if (!generics.includes('.')) return generics; const code = codeOf(text), around = typeNamesAround(text, place, code, partners(code));
  return generics.replace(/(?:([\p{L}_$][\p{L}\p{N}_$]*)\.)+([\p{L}_$][\p{L}\p{N}_$]*)/gu, (whole, owner, name) => around.has(name) && isWrittenIn(code, owner) && !isWrittenIn(code, name) ? name : whole);
}
/** Tells by the full name of a type whether a file means another one by its simple name: one that it imports, or one of its own. */
function takenIn(text) {
  const code = codeOf(text), there = M.importsOf(M.source(text)).filter(item => !item.isStatic);
  return name => !there.some(item => item.name === name) && (there.some(item => item.simple === simpleOf(name)) || isWrittenIn(code, simpleOf(name)));
}

/**
 * The result that a method gives back until it is written; nothing for one without a result. variables: the type parameters of the
 * code around the class; isTaken: whether the simple name of a type means another one in the file.
 */
function defaultResult(method, { release, variables = new Set(), isTaken = () => false }) {
  if (!method.type || method.type === 'void') return undefined;
  const bare = method.type.replace(/<[\s\S]*>/u, ''), element = bare.replace(/(?:\[\s*\]\s*)+$/u, '').trim();
  // An array of a type parameter can't be made.
  if (/\]\s*$/u.test(bare) && (variables.has(element) || declaredNames(method.generics).includes(element))) return NOTHING;
  const result = G.emptyValue(method.type, release), full = result?.imports[0]; if (!full) return result;
  // The type and the class of its result stand in one package. A type that only has the name of one of these has no such result.
  const type = full.slice(0, full.lastIndexOf('.') + 1) + simpleOf(element); if (element.includes('.') ? element !== type : isTaken(type)) return NOTHING;
  return element === full || isTaken(full) ? { text: full + result.text.slice(simpleOf(full).length), imports: [] } : result;
}

/**
 * The names of the parameters. A name of one letter stood for a type parameter where its type is one of the types the class was given:
 * it is found again for that type, as a name that the engine doesn't know is.
 */
const parameterNames = (method, types) => G.parameterNames(method.parameters.map((item, index) => ({ type: item.type, name: /^\p{L}$/u.test(item.name) && types.includes(item.type.replace(/\s+/gu, '')) ? `arg${index}` : item.name })));

/**
 * The braces of an anonymous class with its methods. select: what is selected afterwards, from the {: the result of the first method,
 * or the empty line of one that has none. imports: the types that the default results name. types: those that the class was given,
 * without blanks; release, variables, isTaken: for the default results.
 */
function classBody(methods, { indent = '', step = '    ', eol = '\n', types = [], ...about } = {}) {
  const deep = indent + step, deeper = deep + step, imports = new Set(); let text = '{', select;
  methods.forEach((method, index) => {
    const names = parameterNames(method, types), result = defaultResult(method, about); for (const name of result?.imports ?? []) imports.add(name);
    const head = `${[method.visibility, method.generics, method.type].filter(Boolean).join(' ')} ${method.name}(${method.parameters.map((item, at) => `${item.type} ${names[at]}`).join(', ')})${method.throws ? ` throws ${method.throws}` : ''}`;
    // The caret waits on an indented line; the other empty lines have nothing on them.
    const line = result ? `${deeper}return ${result.text};` : index ? '' : deeper; text += `${index ? eol : ''}${eol}${deep}@Override${eol}${deep}${head} {${eol}`;
    if (!index) select = [text.length + (result ? deeper.length : line.length), text.length + line.length];
    text += `${line}${eol}${deep}}`;
  });
  return { text: `${text}${eol}${indent}}`, select, imports: [...imports] };
}

/** The changes that bring some types into a text, where they are not known there by an import, their package or the text itself. */
function importsFor(text, names) {
  const file = M.source(text), there = M.importsOf(file), own = file.package ?? '', code = codeOf(text);
  const needed = names.filter(name => {
    const dot = name.lastIndexOf('.'), owner = name.slice(0, dot), simple = simpleOf(name); if (dot < 1 || owner === 'java.lang' || owner === own) return false;
    return !there.some(item => !item.isStatic && (item.simple === simple || item.name === `${owner}.*`)) && !isWrittenIn(code, simple);
  });
  return M.importEdits(file, needed.map(name => ({ name, isStatic: false })));
}

/** How a type is told apart from one with the same name: without its types, its package and blanks. */
const coreOf = type => String(type).replace(/<[\s\S]*>/u, '').replace(/\.\.\.$/u, '[]').replace(/^[\s\S]*\./u, '').replace(/\s+/gu, '');
/** Where a method stands among those that a list names, by its name and its parameters; nothing when that isn't clear. */
function placeAmong(list, name, types) {
  const same = list.map((item, index) => ({ ...item, index })).filter(item => item.name === name && item.types.length === types.length), exact = same.length > 1 ? same.filter(item => item.types.every((type, at) => coreOf(type) === coreOf(types[at]))) : same;
  return exact.length === 1 ? exact[0].index : undefined;
}
/** A list in the order of the places its items have in another one; as it is when a place is missing or taken twice. */
const arranged = (list, placeOf) => { const places = list.map(placeOf); return places.some(place => place === undefined) || new Set(places).size !== places.length ? list : list.map((item, index) => [places[index], item]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]); };

/**
 * The methods to implement in the order of the original: those of one type as they stand in its text. The engine names them by the
 * alphabet. texts: ways to the text of a type by its full name; a type that none of them reads keeps the order of the engine. In a folder
 * without a build the engine may take that of a package for the root of the sources, and names its types without the package then.
 */
async function inDeclaredOrder(methods, texts) {
  const groups = new Map(), sorted = []; for (const method of methods) { const owner = String(method.declaringClass ?? '').replace(/<[\s\S]*$/u, ''); groups.set(owner, [...groups.get(owner) ?? [], method]); }
  for (const [owner, list] of groups) {
    let declared;
    for (const textOf of list.length > 1 && owner ? texts : []) {
      const text = await Promise.resolve(textOf(owner)).catch(() => undefined), own = typeof text === 'string' && text.length <= LONGEST ? M.classesOf(M.source(text)).find(item => item.fullName === owner || item.path === owner) : undefined;
      if (own) { declared = own.members.filter(item => item.kind === 'method').map(item => ({ name: item.name, types: item.parameters.map(parameter => parameter.type) })); break; }
    }
    sorted.push(...declared ? arranged(list, method => placeAmong(declared, method.name, method.parameters ?? [])) : list);
  }
  return sorted;
}

/** The changes of one file in an answer of the engine, as places in its text. */
function changesOf(answer, text, isSame) {
  const lists = answer?.documentChanges ? answer.documentChanges.filter(item => Array.isArray(item?.edits)).map(item => [item.textDocument?.uri, item.edits]) : Object.entries(answer?.changes ?? {});
  const own = lists.filter(([uri]) => isSame(uri)), offsetOf = positions(text);
  return (own.length || lists.length !== 1 ? own : lists).flatMap(([, edits]) => edits).map(edit => ({ start: offsetOf(edit.range.start), end: offsetOf(edit.range.end), text: String(edit.newText ?? '') }));
}

/** Whether the semicolon behind an anonymous class is the one that was put there for the engine. With the caret behind it, it was typed in the meantime. */
const isEndedAt = (text, own, caret) => text[own.close] === ';' && caret !== own.close + 1;
const stepOf = editor => { const size = [editor.options.indentSize, editor.options.tabSize].find(value => typeof value === 'number') ?? 4; return editor.options.insertSpaces === false ? '\t' : ' '.repeat(size); };
/** The level of Java that the file is written in, as far as the projects tell it. */
const releaseOf = (java, document) => { try { return require('./editor-statements-vscode').languageRelease(java, document.uri.fsPath); } catch { return 25; } };

/** The words that begin a member of a class and no statement. */
const MEMBERS = new Set(['public', 'protected', 'private', 'static', 'native', 'strictfp', 'default', 'void']);
/**
 * What stands between the braces of a class that is to get its methods. The original has written them before the next key counts, so what
 * is typed right behind the completion goes into the first of them. Here the engine has to answer first: the letters stand between the
 * braces by then, stay where they are, and the methods are written around them. Answers the place of the typed lines, without the blanks
 * that the first one begins with; none where nothing was typed; nothing at all where the methods can't go around it now, as beside the braces
 * and while a bracket is open; false where a member of the class is begun: whoever does that writes the methods himself.
 */
function typedInto(text, own, code = codeOf(text), pairs = partners(code)) {
  const from = own.open + 1, to = own.close - 1, inside = text.slice(from, to); if (/^[^\S\n]*(?:\n[^\S\n]*){0,2}$/u.test(inside)) return [];
  const first = /^[^\S\n]*\n[^\S\n]*/u.exec(inside)?.[0].length, last = /\r?\n[^\S\n]*$/u.exec(inside)?.index; if (first === undefined || last === undefined || last < first) return undefined;
  const isInside = index => index !== undefined && code[index].start >= from && code[index].end <= to; let isFirst = true;
  for (const [index, token] of code.entries()) {
    if (!isInside(index)) continue; if (isFirst && (token.value === '@' || token.kind === 'word' && MEMBERS.has(token.value))) return false; isFirst = false;
    if (token.kind === 'sign' && '([{}])'.includes(token.value) && !isInside(pairs.get(index))) return undefined;
  }
  return [from + first, from + last];
}
/** Whether two texts are the same but for what stands between the braces of a class, and for the semicolon behind it that only the engine is to read. */
const isAround = (text, own, other, there) => text.slice(0, own.open) === other.slice(0, there.open) && text.slice(own.close).replace(/^;/u, '') === other.slice(there.close).replace(/^;/u, '');

/**
 * Fills the braces of the anonymous class around a place of a text, while the document still has this text. In the app it may have got more
 * between the braces since then. Answers nothing where the engine doesn't know the type of the class yet. about.from: where the caret was
 * when all this began. about.isHidden tells that the engine doesn't see the class, about.isEnded that a semicolon was put behind it for the
 * engine, which goes here; in the app (about.isApp) it goes with the step that writes the methods. about.isLate: whether what stands between the
 * braces was typed too late to be meant for the first method.
 */
async function fillAt(vscode, java, editor, { text, version, place, steps, about }) {
  const { document } = editor; if (text.length > LONGEST) return false; const words = codeOf(text), pairs = partners(words), own = anonymousAt(text, place, words, pairs);
  if (about.name && own && simpleOf(own.type.split('<')[0]) !== about.name) return false;
  about.isHidden = false; if (about.isApp) {
    // A bracket that is typed can hide the class until the other one is there. One that has lost a brace is gone.
    if (!own || own.type !== (about.type ??= own.type)) return about.sides ? undefined : false; about.sides = { before: own.open + 1, behind: text.length - own.close + 1 };
    const typed = typedInto(text, own, words, pairs); if (!typed || typed.length && about.isLate()) return typed === undefined ? undefined : false;
  } else if (!own?.isEmpty || own.type !== (about.type ??= own.type)) return false;
  // A key took the semicolon away. Without it the engine would answer for the class around.
  if (about.isEnded && about.takeBack && text[own.close] !== ';' && isUnended(text, own, words, pairs)) { about.isHidden = true; return undefined; }
  // The place right behind the brace means this class, whatever is typed behind it.
  const request = (method, params) => java.projectFiles.request(method, params), uri = document.uri.toString(), { line, character } = document.positionAt(own.open + 1);
  const context = { textDocument: { uri }, range: { start: { line, character }, end: { line, character } }, context: { diagnostics: [] } };
  // What the class lacks is the same after another letter between its braces.
  let wanted = about.isApp && about.known && isAround(about.known.text, about.known.own, text, own) ? about.known.wanted : undefined;
  if (!wanted) {
    const listing = await request('java/listOverridableMethods', context), answered = listing?.methods ?? [];
    // A class without a name is called Kettle$1, and has the methods of Object at least. Where the semicolon of a statement is missing the
    // engine may read over it: it names no methods, or answers for the class around, whose methods don't belong here.
    about.isHidden = !answered.length || Boolean(listing.type) && !/\$\d+$/u.test(listing.type); if (about.isHidden) return undefined;
    // A class whose type the engine doesn't know has only those of Object.
    const missing = answered.filter(method => method?.unimplemented && typeof method.name === 'string'); if (!missing.length) return simpleOf(own.type) === 'Object' || answered.some(method => method?.declaringClass !== OBJECT) ? false : undefined;
    const sourceOf = async name => {
      const dot = name.lastIndexOf('.'), found = (await request('workspace/symbol', { query: name }) ?? []).find(item => item.name === name.slice(dot + 1) && (item.containerName ?? '') === name.slice(0, Math.max(0, dot)) && item.location?.uri); if (!found) return undefined;
      return /^file:/iu.test(found.location.uri) ? (await vscode.workspace.openTextDocument(vscode.Uri.parse(found.location.uri))).getText() : request('java/classFileContents', { uri: found.location.uri });
    };
    wanted = await inDeclaredOrder(missing, [() => text, sourceOf]); about.known = { text, own, wanted };
  }
  // The text as it is now, with its class: the same one, or in the app one with more between the braces.
  const current = () => {
    const now = { text: document.getText(), version: document.version }; if (now.version === version) return { ...now, own, typed: about.isApp ? typedInto(text, own, words, pairs) : [] }; if (!about.isApp) return undefined;
    const code = codeOf(now.text), sides = partners(code), there = anonymousAt(now.text, own.open + 1, code, sides), typed = there?.type === own.type && isAround(text, own, now.text, there) ? typedInto(now.text, there, code, sides) : undefined; return typed && !(typed.length && about.isLate()) ? { ...now, own: there, typed } : undefined;
  };
  // What is typed meanwhile is kept: the engine answers for one of these texts, and doesn't say for which.
  const texts = about.texts = []; const answer = await request('java/addOverridableMethods', { context, overridableMethods: wanted }); about.texts = undefined; let here = current(); if (!here) return false;
  const eol = document.eol === vscode.EndOfLine?.CRLF ? '\r\n' : '\n', changesIn = base => changesOf(answer, base, other => String(vscode.Uri.parse(String(other))) === String(document.uri)).map(change => ({ ...change, text: change.text.replace(/\r?\n/gu, eol) }));
  // The engine answers with one change from the top of the file, or from its first import, to where the methods go: imports, the code between
  // them as it was, and the methods. So what it wrote is read from the text that this makes. The end of the file stays, and tells which
  // braces are those of the class there.
  const read = (base, { open, close }, isTyped) => {
    const made = M.changed(base, changesIn(base)), code = codeOf(made), sides = partners(code), end = made.length - (base.length - close), brace = made.endsWith(base.slice(close - 1)) ? sides.get(code.findIndex(token => token.end === end)) : undefined; if (brace === undefined) return undefined;
    const head = made.slice(0, code[brace].start); if (!isTyped) { const found = methodsIn(made, code, sides, brace); return found.length === wanted.length ? { found, head } : undefined; }
    // Letters can stand before, behind and around the methods, and the engine may have had fewer of them than the text has now. Between the
    // braces it only puts something in: where more than that is different, or a place is missing, this is not the text that it had.
    const piece = changedPiece(base.slice(open), made.slice(head.length)), only = `{${piece.text}}`, words = codeOf(only), found = piece.start === piece.end ? methodsIn(only, words, partners(words), 0) : []; return found.length === wanted.length && !found.some(method => method.type.includes('@')) ? { found, head } : undefined;
  };
  const isSame = here.text === text && !here.typed.length; let answered; for (const base of isSame ? [text] : new Set([here.text, ...texts.toReversed(), text])) { const there = base === text ? own : anonymousAt(base, own.open + 1); if (there && isAround(text, own, base, there) && (answered = isSame ? read(base, there) : inTry(() => read(base, there, true)))) break; }
  const write = (list, select, { now, isOwn, ...more }) => writeStep(vscode, editor, list, select, { text: now.text, version: now.version, ...isOwn ? { stopBefore: true, stopAfter: true } : { stopBefore: steps.undoStopBefore, stopAfter: steps.undoStopAfter }, ...more }).then(isWritten => { if (isWritten) about.isEnded = false; return isWritten; });
  if (!answered) {
    // Letters that the engine can't read around are there, or have come since it was asked.
    if (!isSame) return undefined; if (!changesIn(text).length) return false;
    // What can't be read as the methods that were asked for stays as the engine wrote it.
    return write([...changesIn(text).map(change => { const piece = changedPiece(text.slice(change.start, change.end), change.text); return { ...piece, start: change.start + piece.start, end: change.start + piece.end }; }), ...endOf(text, own, editor, about)], undefined, { now: here });
  }
  const { found, head } = answered, asked = wanted.map(item => ({ name: item.name, types: item.parameters ?? [] })), methods = arranged(found, method => placeAmong(asked, method.name, method.parameters.map(item => item.type)));
  const step = stepOf(editor), indent = blanksOf(text.slice(text.lastIndexOf('\n', own.open - 1) + 1)), known = head + text.slice(own.open), body = classBody(methods, { indent, step, eol, types: listed(/<[\s\S]*>/u.exec(own.type)?.[0] ?? '<>'), release: releaseOf(java, document), variables: typeNamesAround(text, own.start, words, pairs), isTaken: takenIn(known) });
  // What the engine brings in stands above the class: imports. Ours are put among them, and both come as one change.
  const whole = M.changed(known, importsFor(known, body.imports)), above = changedPiece(text.slice(0, own.open), whole.slice(0, whole.length - (text.length - own.open))), brought = above.text || above.end > above.start ? [above] : [], start = own.open + above.text.length - (above.end - above.start);
  for (let pause = HEARD, end = Date.now() + COMPOSED; here; here = current()) {
    const { own: { open, close }, typed } = here, [from, to] = typed;
    if (typed.length) {
      // The typed lines get the indentation of a method. Every change stands before or behind the letters, so none is touched and the caret stays with them.
      const lines = []; for (let at = here.text.indexOf('\n', from) + 1; at > 0 && at < to; at = here.text.indexOf('\n', at) + 1) if (!'\r\n'.includes(here.text[at])) lines.push({ start: at, end: at, text: step });
      if (await write([...brought, { start: open, end: from, text: body.text.slice(0, body.select[0]) }, ...lines, { start: to, end: close - 1, text: body.text.slice(body.select[1], -1) }], undefined, { now: here, isOwn: true })) return true;
    } else {
      const select = body.select.map(at => start + at), filled = [...brought, { start: open, end: close, text: body.text }];
      if (about.isApp) {
        // What stays of the braces is not written again, so a caret beside one of them stays beside it.
        const piece = changedPiece(here.text.slice(open, close), body.text), inner = { start: open + piece.start, end: open + piece.end, text: piece.text }; if (await write([...brought, inner], select, { now: here, within: emptyLine(here.text, open, close) })) return true;
      }
      else {
        // It was between the braces when this began. Out there somebody moved it, and may be typing, or the editor hasn't told yet where an import
        // above has put it: then it still has the line and the column of the beginning.
        const { line: row, character: column } = editor.selection.active, caret = document.offsetAt(editor.selection.active), isAway = (caret <= open || caret >= close) && (row !== about.from.line || column !== about.from.character), ended = endOf(text, own, editor, about);
        return write([...filled, ...ended], isAway ? undefined : select, { now: here, within: [open, close], ...isAway ? { stopBefore: !ended.length, stopAfter: true } : {} });
      }
    }
    // A key came first, and the extension hears of it in a moment; or a letter is being composed. The engine has read what it was to read.
    if (Date.now() > end || document.isClosed) return false; if (about.isEnded && about.takeBack) { about.isEnded = false; await about.takeBack(); } await new Promise(resolve => { setTimeout(resolve, pause); }); pause = document.version === here.version ? Math.min(PAUSE, pause * 2) : HEARD;
  }
  return false;
}
/**
 * How much of a text stands before the first and behind the last place between two braces after another change, both braces counted with it.
 * A change that touches one of them, as an Undo of the class, leaves nothing to know.
 */
function sidesAfter({ before, behind }, was, now) {
  const { start, end } = changedPiece(was, now), to = was.length - behind, grown = now.length - was.length;
  return start >= before && end <= to ? { before, behind } : end < before ? { before: before + grown, behind } : start > to ? { before, behind: behind + grown } : undefined;
}
/** The empty line between two braces, where the completion leaves the caret, or all that stands between them. With the caret beside a brace somebody has moved it there. */
const emptyLine = (text, open, close) => { const from = text.indexOf('\n', open) + 1, to = text.lastIndexOf('\n', close - 1); return from > 0 && from <= to ? [from, to] : [open + 1, close - 1]; };
const inTry = run => { try { return run(); } catch { return undefined; } };
/** The change that takes the semicolon for the engine away, where it is a change of the text like any other. */
const endOf = (text, own, editor, about) => about.isEnded && !about.takeBack && isEndedAt(text, own, editor.document.offsetAt(editor.selection.active)) ? [{ start: own.close, end: own.close + 1, text: '' }] : [];

/**
 * Fills the empty braces of the anonymous class around the caret with the methods it has to implement. The engine lists them and
 * writes them in its own way; from that come the types, the names and the imports. Nothing happens where nothing is missing or the
 * engine doesn't answer. steps: how the change stands in the history of undo; tries: how often the engine is asked about a text that
 * changed in the meantime; patience: how long the import of the type is waited for.
 *
 * A statement that ends with the class and has no semicolon can hide it from the engine. Then it gets one while the engine is asked, and
 * loses it when the methods are written: the original writes none there. In the app it stands in no step of undo, because an arrow key or
 * an import that comes late ends the step in between; a key that does more than move the caret takes it away as well
 * (desktop/workbench/rocketbrainCompletionKeys.ts), and then the engine gets it again. Elsewhere it is a change like any other.
 *
 * In the app what is typed between the braces meanwhile stays, and the methods are written around it (typedInto). at: where the braces are,
 * when the editor may not have told yet that its caret stands there.
 */
async function fillAnonymous(vscode, java, editor, { steps = { undoStopBefore: false, undoStopAfter: true }, tries = 3, patience = PATIENCE, at, name } = {}) {
  const document = editor?.document; if (document?.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty) return false;
  const caret = () => document.offsetAt(editor.selection.active), begun = Date.now(), isOver = () => Date.now() - begun >= patience, isApp = isRocketbrainDesktop(vscode); let place = at ?? caret(), text = document.getText(), typedAt = 0;
  const about = { from: editor.selection.active, name, isApp, isLate: () => typedAt - begun > SETTLING };
  // The import of the completed name may come in while the engine answers. Its answer is for the text before, so it is asked again
  // where the braces are now. In another editor than the app, braces that something was typed into are left alone.
  const follow = () => { const now = document.getText(); if (now === text) return; const piece = changedPiece(text, now); place = piece.end <= place ? place + piece.text.length - (piece.end - piece.start) : piece.start >= place ? place : caret(); text = now; };
  const put = (start, end, next, how) => editor.edit(builder => builder.replace(new vscode.Range(document.positionAt(start), document.positionAt(end)), next), how), uri = String(document.uri);
  const end = at => { if (!about.takeBack) return put(at, at, ';', { undoStopBefore: steps.undoStopBefore, undoStopAfter: false }); const { line, character } = document.positionAt(at); return vscode.commands.executeCommand(UNSEEN, uri, document.version, line + 1, character + 1, ';'); };
  if (isApp) about.takeBack = () => vscode.commands.executeCommand(`${UNSEEN}.take`, uri);
  const uncover = async () => { const code = codeOf(text), pairs = partners(code), own = anonymousAt(text, place, code, pairs); if (!own || !(own.isEmpty || isApp && typedInto(text, own, code, pairs)) || !isUnended(text, own, code, pairs) || !await end(own.close)) return false; return about.isEnded = true; };
  // When the first letter between the braces was typed. Each change is followed at once, so that several of them don't look like one.
  const isTyped = () => /^[^\S\n]*[^\s}]/u.test(text.slice(text.lastIndexOf('\n', place - 1) + 1)); if (isTyped()) typedAt = begun;
  const hears = isApp && vscode.workspace?.onDidChangeTextDocument?.(event => { if (event.document !== document) return; const was = text; follow(); if (about.sides &&= sidesAfter(about.sides, was, text)) place = about.sides.before; about.texts?.push(text); if (!typedAt && isTyped()) typedAt = Date.now(); });
  try {
    for (let left = tries, changedAt = begun; ;) {
      follow(); const { version } = document; let failure;
      const isDone = await fillAt(vscode, java, editor, { text, version, place, steps, about }).catch(error => { failure = error; return false; }); if (isDone) return true;
      if (document.version === version) {
        if (failure) throw failure; if (isDone === false || isOver()) return false;
        // The class was completed just now: the engine reads the new text, or the import of its type is still to come. Of a text that rests
        // a busy engine may still have something new to say, so it is asked again less often then.
        const askedAt = Date.now(); if (about.isHidden && (!about.isEnded || about.takeBack) && await uncover()) { changedAt = Date.now(); continue; }
        do await new Promise(resolve => { setTimeout(resolve, PAUSE); }); while (document.version === version && Date.now() - changedAt >= SETTLING && Date.now() - askedAt < SETTLING / 2 && !isOver());
        if (document.version === version) continue;
      // While both braces stand, whatever is typed between them or elsewhere, the class still wants its methods.
      } else if (about.sides ? isOver() : !--left) { if (failure) throw failure; return false; }
      // The key that changed the text took the semicolon away. Without it the engine would be asked in vain.
      else if (about.isEnded && about.takeBack) { follow(); await uncover(); }
      changedAt = Date.now();
    }
  } finally {
    if (hears) hears.dispose();
    // Where nothing was written the semicolon goes by itself.
    if (about.isEnded && about.takeBack) await about.takeBack(); else for (let left = tries; about.isEnded && left--;) { follow(); const own = anonymousAt(text, place); if (!own || !isEndedAt(text, own, caret()) || await put(own.close, own.close + 1, '', steps).then(isDone => isDone, () => true)) about.isEnded = false; }
  }
}

/** The full name of a proposed type, as the engine tells it beside the proposal: the type, or the type and its constructor. */
function qualifiedOf(detail, simple) {
  const names = String(detail ?? '').split('(')[0].trim().split('.'); while (names.length > 2 && names.at(-1) === simple && names.at(-2) === simple) names.pop();
  return names.length > 1 && names.at(-1) === simple && names.every(name => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name)) ? names.join('.') : undefined;
}

/**
 * The class around a class, with its dot, where the file knows only the outer one: the engine names an Entry without the Map before it, and
 * brings no import. A name that stands alone somewhere else in the file is known there, as that of an inherited class is.
 */
function ownerBefore(text, start, full, simple) {
  const owner = full?.slice(0, -simple.length - 1) ?? ''; if (!/^\p{Lu}/u.test(simpleOf(owner)) || !importsFor(text, [full]).length) return '';
  const isAlone = codeOf(text).some((token, index, code) => token.value === simple && token.start !== start && code[index - 1]?.value !== '.'); return isAlone || importsFor(text, [owner]).length || takenIn(text)(owner) ? '' : `${simpleOf(owner)}.`;
}

/**
 * Reads what the engine proposes behind the `new` before a place: of an anonymous class its name with the types it gets there, whether
 * it is the one that is wanted and whether its constructor takes something; nothing of anything else. rest: what stands behind the name
 * in its line. head: what is written; shown: the same without the class around the type.
 */
function anonymousClasses(text, start, rest, site = creationAt(text, start)) {
  const variable = variableBefore(text, site?.start ?? start), tail = behindName(rest, true), behind = rest.slice(0, tail.types).trim(); let stray;
  return (written, { detail, sortText } = {}) => {
    const proposal = anonymousProposal(written, name => (stray ??= strayNames(text, start))(name)); if (!proposal) return undefined; proposal.generics = plainParameters(text, start, proposal.generics);
    const simple = simpleOf(proposal.name), full = qualifiedOf(detail, simple);
    if (site?.qualifier && proposal.name === site.qualifier + simple) proposal.name = simple;
    const shown = anonymousHead(proposal, variable, behind), owner = !site?.qualifier && proposal.name === simple ? ownerBefore(text, start, full, simple) : '';
    // The engine counts a proposal that fits the expected type among the first: its number begins lower. It doesn't know what is expected
    // where the type of the variable has no import yet, or lacks its types; there the name of the variable's type tells.
    const isWanted = /^\d{5}8/u.test(sortText ?? '') || variable?.name === proposal.name && (Boolean(site?.qualifier) || proposal.isOpen || full !== undefined && importsFor(text, [full]).length > 0);
    return { name: owner + proposal.name, simple, full, isWanted, hasArguments: !/\(\s*\)\s*\{/u.test(written), shown, head: owner + shown, tail };
  };
}

/**
 * The anonymous classes that the engine proposes behind a `new` for the type that is expected there, the best first: smart completion
 * lists them before the constructors. Nothing where no `new` stands before the caret.
 */
async function anonymousChoices(java, editor, cancellation) {
  const document = editor?.document; if (document?.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty || typeof java?.completionProposals !== 'function') return [];
  const text = document.getText(), caret = document.offsetAt(editor.selection.active); let start = caret; while (isWord(text[start - 1])) start--;
  if (text.length > LONGEST) return [];
  const site = creationAt(text, start); if (!site) return [];
  let end = caret; while (isWord(text[end])) end++; const below = text.indexOf('\n', end), read = anonymousClasses(text, start, text.slice(end, below < 0 ? text.length : below), site);
  const { line, character } = editor.selection.active, answer = await java.completionProposals({ textDocument: { uri: document.uri.toString() }, position: { line, character } }, cancellation);
  const prefix = text.slice(start, caret).toLowerCase(), found = new Map();
  for (const item of Array.isArray(answer) ? answer : answer?.items ?? []) {
    const written = item?.textEdit?.newText ?? item?.textEditText ?? item?.insertText, proposal = typeof written === 'string' ? read(written, item) : undefined; if (!proposal?.isWanted) continue;
    const { name, simple, head, shown, full } = proposal; if (!simple.toLowerCase().startsWith(prefix) || found.has(head)) continue;
    found.set(head, { id: `anonymous:${head}`, head, label: `${shown}{...}`, description: full ? full.slice(0, full.lastIndexOf('.')) : '', full: site.qualifier || name.includes('.') ? undefined : full, order: String(item.sortText) });
  }
  return [...found.values()].sort((a, b) => a.order < b.order ? -1 : a.order > b.order ? 1 : 0);
}

/**
 * Writes a chosen anonymous class where its name is completed, with what was typed of it and its types and empty brackets replaced, and
 * has its methods written. The value of a variable or of a return gets its semicolon. A class that has its braces already keeps them and
 * only gets another name. All of it is one step of undo.
 */
async function writeAnonymous(vscode, java, editor, choice) {
  const { document } = editor, text = document.getText(), caret = document.offsetAt(editor.selection.active); let start = caret, end = caret; while (isWord(text[start - 1])) start--; while (isWord(text[end])) end++;
  const from = text.lastIndexOf('\n', start - 1) + 1, below = text.indexOf('\n', end), line = text.slice(end, below < 0 ? text.length : below);
  const { types, all, call, hasBody: existing, incomplete } = behindName(line, true), hasBody = Boolean(existing || incomplete);
  const behind = hasBody ? types : all, rest = line.slice(behind), before = codeOf(text.slice(from, creationAt(text, start)?.start ?? start)), eol = document.eol === vscode.EndOfLine?.CRLF ? '\r\n' : '\n';
  const indent = blanksOf(text.slice(from)), opened = hasBody ? choice.head : `${choice.head}${call} {${eol}${indent}${stepOf(editor)}`, isCompared = before.at(-2)?.value === '=' && /[=!<>]/u.test(text[from + before.at(-2).start - 1] ?? ''), isLast = ['=', 'return'].includes(before.at(-2)?.value) && !isCompared && !rest.trim(), imports = choice.full ? importsFor(text, [choice.full]) : [];
  end += behind; const at = start + imports.reduce((sum, change) => sum + change.text.length - (change.end - change.start), 0) + opened.length;
  if (!await writeStep(vscode, editor, [...imports, { start, end, text: hasBody ? opened : `${opened}${eol}${indent}}${isLast ? ';' : ''}` }], [at, at], { text, stopAfter: hasBody })) return false; if (hasBody) return true;
  // Without the engine the braces stay empty; the step of undo ends all the same.
  if (!await fillAnonymous(vscode, java, editor, { steps: { undoStopBefore: false, undoStopAfter: true }, at }).catch(() => false)) await editor.edit(() => {}, { undoStopBefore: false, undoStopAfter: true });
  return true;
}

/** The command that runs behind a completed anonymous class (completion-list.js): the methods, then what the engine wanted to run. */
function registerAnonymousClass(vscode, { java }) {
  // A cursor event can overtake the command that follows a completion. Remember
  // the inserted braces for that document version only. Undo, a second edit,
  // or another editor must never redirect this command to a different class.
  const inserted = new WeakMap();
  const changes = isRocketbrainDesktop(vscode) && vscode.workspace?.onDidChangeTextDocument?.(({ document, contentChanges, reason }) => {
    if (document.languageId !== 'java' || !contentChanges?.length) return;
    inserted.delete(document);
    if (reason || contentChanges.length !== 1 || vscode.window.activeTextEditor?.document !== document) return;
    const [{ text, rangeOffset }] = contentChanges;
    if (!text.endsWith('}') || !Number.isInteger(rangeOffset)) return;
    const blank = /\) \{\r?\n[ \t]*(?=\r?\n[ \t]*\}$)/u.exec(text);
    if (blank) inserted.set(document, { version: document.version, at: rangeOffset + blank.index + blank[0].length, time: Date.now() });
  });
  const command = vscode.commands.registerCommand(FILL, async (original, name, uri) => {
    const editor = vscode.window.activeTextEditor, document = editor?.document, recent = inserted.get(document);
    inserted.delete(document);
    if (document && (!uri || uri === document.uri.toString())) {
      const at = recent && name && document.version === recent.version && Date.now() - recent.time < SETTLING ? recent.at : undefined;
      await fillAnonymous(vscode, java, editor, { at, name }).catch(() => false);
    }
    return typeof original?.command === 'string' ? vscode.commands.executeCommand(original.command, ...Array.isArray(original.arguments) ? original.arguments : []) : undefined;
  });
  return { dispose() { command.dispose(); if (changes) changes.dispose(); } };
}

module.exports = { FILL, anonymousAt, anonymousChoices, anonymousClasses, anonymousHead, anonymousProposal, behindName, classBody, creationAt, fillAnonymous, importsFor, inDeclaredOrder, methodsIn, registerAnonymousClass, variableBefore, writeAnonymous };
