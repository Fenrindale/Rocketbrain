'use strict';

// The Quick Documentation page of a Java name in the order IntelliJ IDEA 2026.3 shows it: the owner, the declaration, the text of the
// comment and the table of its tags (docs/desktop-04540-java-documentation-page.md). Text only: a link keeps the place of its name, and
// the Java engine is asked what stands there when the link is followed.
//
// A page is made of the nodes of doc-comment.js. In a declaration a node also has k, the kind of its word.

const { classesOf, memberOf, source } = require('./class-members');
const { documentationOf, flat, isBlank, namesOf, node, pathOf, trimmed } = require('./doc-comment');

const MODIFIERS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed']);
const TYPES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double', 'void', 'var']), NOT_TYPES = new Set(['throw', 'else', 'yield', 'assert', 'do', 'import', 'package', 'when', 'permits', 'break', 'continue']);
const KEYWORDS = new Set([...MODIFIERS, ...TYPES, 'class', 'interface', 'enum', 'extends', 'implements', 'throws', 'super', 'new', 'this', 'null', 'true', 'false', 'instanceof', 'return', 'switch', 'case', 'import', 'package', 'if', 'else', 'for', 'while', 'do', 'try', 'catch', 'finally', 'throw', 'break', 'continue', 'assert']);
/** The annotations of the JDK that have @Documented; a declaration shows only those that have it. */
const DOCUMENTED = new Set(['Deprecated', 'FunctionalInterface', 'SafeVarargs', 'Documented', 'Inherited', 'Repeatable', 'Retention', 'Target']), UNDOCUMENTED = new Set(['Override', 'SuppressWarnings', 'Native']);
/** Words of a declaration that the page leaves out. */
const LEFT_OUT = new Set(['synchronized', 'default']);
/** A declaration longer than this has its value in a line of its own. */
const LINE = 80;

const isName = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
const isClosing = value => /^>+$/u.test(value);
const between = ({ tokens }, from, to) => tokens.filter(token => token.start >= from && token.end <= to);

// ----- What stands around a name

/** The annotations, words, type parameters and type before a name. */
function headOf(file, start, end) {
  const list = between(file, start, end), found = { annotations: [], modifiers: [] }; let at = 0;
  const skip = (open, close) => { let depth = 0; do { const { value } = list[at++]; if (value === open) depth++; else if (value === close) depth--; else if (close === '>' && isClosing(value)) depth -= value.length; } while (depth > 0 && at < list.length); };
  for (; at < list.length;) {
    const { value } = list[at], next = list[at + 1]?.value;
    if (value === '@' && next !== 'interface') {
      const from = at; at += 2; while (list[at]?.value === '.') at += 2;
      const word = list[at - 1]; if (list[at]?.value === '(') skip('(', ')');
      if (word) found.annotations.push({ name: word.value, nameAt: word.start, argumentsAt: word.end, end: list[at - 1]?.end ?? word.end, start: list[from].start });
    } else if (MODIFIERS.has(value)) { found.modifiers.push(value); at++; } else if (value === 'non' && next === '-') { found.modifiers.push('non-sealed'); at += 3; } else break;
  }
  if (list[at]?.value === '<') { const { start: from } = list[at]; skip('<', '>'); found.generics = [from, list[at - 1].end]; }
  if (list[at]) found.type = [list[at].start, list.at(-1).end];
  return found;
}
/** The parts of a list between brackets, each as [start, end]. */
function partsOf(list) {
  const found = []; let depth = 0, from;
  for (const { value, start, end } of list) {
    if (!depth && value === ',') { from = undefined; continue; }
    if ('(<[{'.includes(value)) depth++; else if (')]}'.includes(value)) depth--; else if (isClosing(value)) depth -= value.length;
    if (from === undefined) { from = start; found.push([start, end]); } else found.at(-1)[1] = end;
  }
  return found;
}
/** The type parameters between < and >: the name of each and what it extends. */
function typeParametersOf(file, range) {
  if (!range) return [];
  return partsOf(between(file, range[0] + 1, range[1] - 1)).flatMap(([from, to]) => {
    const list = between(file, from, to), at = list.findIndex(token => token.value === 'extends'), name = (at < 0 ? list : list.slice(0, at)).at(-1);
    return name ? [{ name: name.value, nameAt: [name.start, name.end], ...at >= 0 && list[at + 1] ? { bounds: [list[at + 1].start, to] } : {} }] : [];
  });
}
/** The value behind a name: from behind = to the end of the declaration. */
function valueBehind({ tokens }, end) {
  let at = tokens.findIndex(token => token.start >= end); while (tokens[at]?.value === '[' && tokens[at + 1]?.value === ']') at += 2;
  if (tokens[at]?.value !== '=') return undefined;
  let depth = 0, last;
  for (const { value, end: stop } of tokens.slice(at + 1)) { if ('({['.includes(value)) depth++; else if (')}]'.includes(value) && --depth < 0) break; if (!depth && (value === ';' || value === ',')) break; last = stop; }
  return last === undefined ? undefined : [tokens[at + 1].start, last];
}
/** The type before the name of a variable; undefined for one that has none there. */
function typeBefore({ tokens }, nameAt) {
  const name = tokens.findIndex(token => token.start === nameAt[0]); let index = name - 1, depth = 0; if (['.', '|'].includes(tokens[index]?.value)) return undefined;
  for (; index >= 0; index--) {
    const { value } = tokens[index], isWord = isName(value) && (TYPES.has(value) || !KEYWORDS.has(value) && !NOT_TYPES.has(value));
    if (isClosing(value)) depth += value.length; else if (value === '<') depth--;
    else if (!depth && !isWord && !['.', '...', '[', ']', '|'].includes(value)) return undefined;
    if (depth < 0) return undefined;
    if (!depth && isWord && !['.', '|'].includes(tokens[index - 1]?.value)) return [tokens[index].start, tokens[name - 1].end];
  }
  return undefined;
}
/** The names and types in the head of a record. */
function componentsOf(file, own) {
  if (own.kind !== 'record') return [];
  const list = between(file, own.node.name[1], own.node.body.start), from = list.findIndex(token => token.value === '('); if (from < 0) return [];
  let depth = 0, to = from; do { if (list[to].value === '(') depth++; else if (list[to].value === ')') depth--; to++; } while (depth && to < list.length);
  return partsOf(list.slice(from + 1, to - 1)).flatMap(([start, end]) => { const name = between(file, start, end).at(-1); return name && name.start > start ? [{ name: name.value, nameAt: [name.start, name.end], type: headOf(file, start, name.start).type }] : []; });
}
/** The documentation comment above a declaration; blank lines may stand between them. */
function commentAbove({ text, tokens }, start, before = tokens.findLast(token => token.end <= start)?.end ?? 0) {
  const found = [...text.slice(before, start).matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu)].findLast(match => /^\/\*\*[^/]/u.test(match[0]));
  return found && [before + found.index, before + found.index + found[0].length];
}
/** What a method says it throws. */
function throwsOf(file, member) {
  const to = member.node.body?.start ?? member.node.end, list = between(file, member.nameAt[1], to), from = list.findIndex(token => token.value === 'throws'); if (from < 0) return [];
  return partsOf(list.slice(from + 1).filter(token => token.value !== ';')).map(range => { const last = between(file, ...range).at(-1); return { range, name: last.value, at: last.start }; });
}

// ----- The declaration at a place

const isMethod = item => item.kind === 'method' || item.kind === 'constructor';
/** What the name at a place declares: a class, a member, a parameter, a type parameter or a variable. */
function declarationAt(file, offset) {
  const isAt = range => range && range[0] <= offset && offset <= range[1], classes = classesOf(file), known = new Set(classes.flatMap(own => own.members.map(member => member.node)));
  for (const own of classes) if (isAt(own.node.name)) return { kind: 'class', own, name: own.name, nameAt: own.node.name, doc: commentAbove(file, own.start) };
  // The members of a class without a name stand alone.
  const members = [...classes.flatMap(own => own.members.map(member => ({ own, member }))), ...file.parts.filter(part => ['method', 'field'].includes(part.type) && !known.has(part)).flatMap(part => memberOf(file, part).map(member => ({ member })))].filter(({ member }) => member.nameAt);
  for (const { own, member } of members) if ((isMethod(member) || member.kind === 'field') && isAt(member.nameAt)) return { kind: member.kind, own, member, name: member.name, nameAt: member.nameAt, doc: commentAbove(file, member.start) };
  const parameter = (own, item, doc) => ({ kind: 'type-parameter', own, name: item.name, nameAt: item.nameAt, bounds: item.bounds, ownerDoc: doc });
  for (const own of classes) {
    for (const [order, constant] of file.parts.filter(part => part.type === 'constant' && part.parent === own.node.body).sort((a, b) => a.start - b.start).entries())
      if (isAt(constant.name)) return { kind: 'constant', own, name: file.text.slice(...constant.name), nameAt: constant.name, order, doc: commentAbove(file, constant.start, file.tokens.findLast(token => token.end <= constant.start && [',', '{'].includes(token.value)).end) };
    for (const item of componentsOf(file, own)) if (isAt(item.nameAt)) return { kind: 'component', own, name: item.name, nameAt: item.nameAt, type: item.type, ownerDoc: commentAbove(file, own.start) };
    for (const item of typeParametersOf(file, own.head.genericsAt)) if (isAt(item.nameAt)) return parameter(own, item, commentAbove(file, own.start));
  }
  for (const { own, member } of members) if (isMethod(member)) {
    for (const item of typeParametersOf(file, headOf(file, member.start, member.nameAt[0]).generics)) if (isAt(item.nameAt)) return parameter(own, item, commentAbove(file, member.start));
    for (const item of member.parameters) if (isAt(item.name)) return { kind: 'parameter', own, member, name: file.text.slice(...item.name), nameAt: item.name, type: typeBefore(file, item.name), ownerDoc: commentAbove(file, member.start) };
  }
  const token = file.tokens.find(item => item.start <= offset && offset <= item.end && isName(item.value) && !KEYWORDS.has(item.value));
  return token && { kind: 'variable', name: token.value, nameAt: [token.start, token.end], type: typeBefore(file, [token.start, token.end]) };
}
/**
 * The name at a place that Quick Documentation is about. A reserved word before the name of a class or a member, such as static, class or
 * int, is about that declaration. In a documentation comment it is a name that the comment refers to. Undefined on anything else.
 */
function wordAt(file, offset) {
  const near = file.tokens.filter(item => item.start <= offset && offset <= item.end).reverse(), declares = word => {
    const names = classesOf(file).flatMap(own => [{ start: own.start, nameAt: own.node.name }, ...own.members]).filter(item => item.nameAt && item.start <= word.start && word.end <= item.nameAt[0]);
    return names.sort((a, b) => a.nameAt[0] - b.nameAt[0])[0]?.nameAt[0];
  };
  const name = near.find(item => isName(item.value) && !KEYWORDS.has(item.value) && !(item.value === 'record' && declares(item) !== undefined)); if (name) return { at: name.start };
  const word = near.find(item => MODIFIERS.has(item.value) || TYPES.has(item.value) || ['class', 'interface', 'enum', 'record'].includes(item.value));
  if (word) { const at = declares(word); return at === undefined ? undefined : { at }; }
  if (near.length) return undefined;
  const from = offset - /[\p{L}\p{N}_$]*$/u.exec(file.text.slice(Math.max(0, offset - 200), offset))[0].length, start = file.text.lastIndexOf('/**', from);
  return start >= 0 && file.text.indexOf('*/', start) >= from && isName(file.text[from]) && /(?:\{@(?:link|linkplain|value)|@(?:see|throws|exception))\s+(?:[^\s{}]*[^\p{L}\p{N}_$\s{}])?$/u.test(file.text.slice(Math.max(start, from - 400), from)) ? { at: from } : undefined;
}
/** What the tab of the tool window calls it. */
const labelOf = ({ name, member, kind }) => ['method', 'constructor'].includes(kind) ? `${name}(${member.parameters.map(item => item.type).join(', ')})` : name;

// ----- How a page writes a declaration

/** Neighbouring texts are one text. */
const together = nodes => nodes.reduce((list, item) => { if (typeof item === 'string' && typeof list.at(-1) === 'string') list[list.length - 1] += item; else if (item !== '') list.push(item); return list; }, []);
const word = value => node('span', value, { k: 'keyword' });
const spaced = words => words.filter(value => !LEFT_OUT.has(value)).flatMap(value => [word(value), ' ']);

/** Writes the types and values of a file. */
function writerOf(file, names, { own, member, kind, name: ownName }) {
  const around = own ? classesOf(file).filter(item => item === own || item.node.start < own.node.start && item.node.end > own.node.end) : [];
  const generic = new Set([...around.flatMap(item => typeParametersOf(file, item.head.genericsAt)), ...member?.nameAt ? typeParametersOf(file, headOf(file, member.start, member.nameAt[0]).generics) : []].map(item => item.name));
  if (kind === 'type-parameter') generic.add(ownName);
  return ([from, to], { isType = true, isShort = false, of = file, known } = {}) => {
    const out = [], list = between(of, from, to);
    for (let index = 0; index < list.length; index++) {
      const { value, start } = list[index], before = list[index - 1];
      if (before && (before.value === ',' || start > before.end)) out.push(' ');
      if (value === '@' && isName(list[index + 1]?.value)) out.push(node('span', `@${list[++index].value}`, { k: 'annotation' }));
      else if (KEYWORDS.has(value)) out.push(word(value));
      else if (/^["']/u.test(value)) out.push(node('span', value, { k: 'string' }));
      else if (/^\.?\d/u.test(value)) out.push(node('span', value, { k: 'number' }));
      else if (!isType || !isName(value) || list[index + 1]?.value === '=' || names.isLocal(value)) out.push(value);
      else if (generic.has(value)) out.push(node('span', value, { k: 'parameter' }));
      else {
        let last = index; while (list[last + 1]?.value === '.' && isName(list[last + 2]?.value)) last += 2;
        const written = list.slice(index, last + 1).map(token => token.value).join(''), name = isShort ? written : names.short(known?.name === list[last].value ? known.full : written);
        if (of !== file && known?.name === list[last].value) out.push(node('a', name, { k: 'type', to: known.to }));
        else out.push(of === file ? node('a', name, { k: 'type', to: { at: list[last].start, name: list[last].value } }) : node('span', name, { k: 'type' })); index = last;
      }
    }
    return out;
  };
}
/** The annotations of a declaration. */
function annotationsOf(file, { own, member, kind, nameAt }) {
  const range = kind === 'class' ? [own.start, own.node.start] : kind === 'method' || kind === 'constructor' ? [member.start, nameAt[0]] : kind === 'field' ? [member.start, member.node.names[0][0]] : [0, 0];
  return headOf(file, ...range).annotations;
}
/** Those of them whose @Documented only their own files tell. */
const openAnnotations = (file, declaration) => annotationsOf(file, declaration).filter(item => !DOCUMENTED.has(item.name) && !UNDOCUMENTED.has(item.name));
/** What only the engine can say of a declaration: the type of a variable without one, or the value of a constant that is no literal. */
function valueKind(file, { kind, member, type, nameAt }) {
  if (['variable', 'parameter'].includes(kind) && (!type || file.text.slice(...type) === 'var')) return 'type';
  const isFinal = kind === 'field' ? member.isFinal : kind === 'variable' && file.tokens.findLast(token => token.end <= type[0])?.value === 'final', value = isFinal && valueBehind(file, nameAt[1]);
  const list = value ? between(file, ...value) : []; if (list[0]?.value === '-') list.shift();
  return list.length > 1 || isName(list[0]?.value) && !KEYWORDS.has(list[0].value) ? 'constant' : undefined;
}

/**
 * The declaration of a page. typeText: the type the engine found for a variable that is declared without one, and typeKnown the name of
 * its class with the place of that. constantText: the value it computed. documented: the names of the annotations to show besides those of the JDK.
 */
function definitionOf(file, declaration, names, { typeText, typeKnown, constantText, documented = [] } = {}) {
  const { own, member, kind, name, nameAt } = declaration, { isLibrary } = names, write = writerOf(file, names, declaration);
  const annotations = list => list.filter(item => DOCUMENTED.has(item.name) || documented.includes(item.name)).flatMap(item => [node('span', '@', { k: 'annotation' }), node('a', item.name, { k: 'annotation', to: { at: item.nameAt, name: item.name } }), ...item.end > item.argumentsAt ? write([item.argumentsAt, item.end], { isShort: true }) : [], '\n']);
  const typeParameters = range => { const list = typeParametersOf(file, range); return list.length ? ['<', ...list.flatMap((item, index) => [index ? ', ' : '', node('span', item.name, { k: 'parameter' }), ...item.bounds ? [' ', word('extends'), ' ', ...write(item.bounds)] : []]), '>'] : []; };
  const types = (label, list) => list?.length ? ['\n', word(label), ' ', ...list.flatMap((item, index) => [index ? list.length > 3 ? `,\n${' '.repeat(label.length + 1)}` : ', ' : '', ...item])] : [];
  /** The first line of the value behind what is written before it. */
  const withValue = before => {
    const range = valueBehind(file, nameAt[1]); if (!range) return together(before);
    const text = file.text.slice(...range).replace(/\r/gu, ''), line = /^[^\r\n]*/u.exec(file.text.slice(...range))[0].length, isLong = flat(before).length + 3 + text.length > LINE;
    return together([...before, isLong ? '\n    = ' : ' = ', ...write([range[0], range[0] + line], { isType: false }), text.includes('\n') ? '...' : '', constantText ? node('span', ` = ${constantText}`, { k: 'comment' }) : '']);
  };
  const typeOf = range => {
    if (typeText && (!range || file.text.slice(...range) === 'var')) return [...write([0, typeText.length], { of: source(typeText), known: typeKnown }), ' '];
    return range ? [...write(range), ' '] : [];
  };

  if (kind === 'class') {
    const head = headOf(file, own.start, own.node.start), typesOf = part => part?.items.map(item => write([item.start, item.end])), given = { record: ['java.lang.Record', 'Record'], '@interface': ['java.lang.annotation.Annotation', 'java.lang.annotation.Annotation'] }[own.kind];
    return together([...annotations(head.annotations), ...spaced(head.modifiers), word(own.kind), ' ', node('span', pathOf(own), { k: 'name' }), ...typeParameters(own.head.genericsAt),
      ...types('extends', given ? [[node('a', given[1], { k: 'type', to: { type: given[0] } })]] : typesOf(own.head.extends)), ...types('implements', typesOf(own.head.implements)), ...types('permits', typesOf(own.head.permits))]);
  }
  if (isMethod(declaration)) {
    const head = headOf(file, member.start, nameAt[0]), has = (...words) => head.modifiers.some(item => words.includes(item)), isPlain = isLibrary && own?.isInterface;
    const words = [...isPlain && !has('public', 'private') ? ['public'] : [], ...isPlain && !member.node.body && !has('static', 'default', 'private', 'abstract', 'native') ? ['abstract'] : [], ...kind === 'constructor' && own?.kind === 'enum' && !has('private') ? ['private'] : [], ...head.modifiers];
    const parameters = member.parameters.flatMap((item, index) => { const range = typeBefore(file, item.name); return [index ? ',\n    ' : '\n    ', ...range ? write(range) : [item.type], ' ', file.text.slice(...item.name)]; });
    return together([...annotations(head.annotations), ...spaced(words), ...head.generics ? [...typeParameters(head.generics), ' '] : [], ...kind === 'method' && head.type ? [...write(head.type), ' '] : [],
      node('span', name, { k: 'method' }), '(', ...parameters, parameters.length ? '\n)' : ')', ...throwsOf(file, member).flatMap((item, index) => [index ? ', ' : ['\n', word('throws'), ' '], write(item.range)]).flat()]);
  }
  if (kind === 'field') {
    const head = headOf(file, member.start, member.node.names[0][0]), brackets = /^\s*(?:\[\s*\]\s*)+/u.exec(file.text.slice(nameAt[1]))?.[0].replace(/\s+/gu, '') ?? '';
    return together([...annotations(head.annotations), ...withValue([...spaced(head.modifiers), ...head.type ? write(head.type) : [], `${brackets} `, node('span', name, { k: 'field' })])]);
  }
  if (kind === 'constant') {
    const open = file.tokens.findIndex(token => token.start >= nameAt[1]), given = [];
    if (file.tokens[open]?.value === '(') { let depth = 0, at = open; do { if (file.tokens[at].value === '(') depth++; else if (file.tokens[at].value === ')') depth--; at++; } while (depth && at < file.tokens.length); given.push(...write([file.tokens[open].start, file.tokens[at - 1].end], { isType: false })); }
    return together([node('a', pathOf(own), { k: 'type', to: { at: own.node.name[0], name: own.name } }), ' ', node('span', name, { k: 'field' }), ...given.length ? given : ['()'], '\n', node('span', `// Enum constant ordinal: ${declaration.order}`, { k: 'comment' })]);
  }
  if (kind === 'type-parameter') return together(['<', node('span', name, { k: 'parameter' }), '>', ...declaration.bounds ? ['\n', word('extends'), ' ', ...write(declaration.bounds)] : []]);
  const isFinal = file.tokens.findLast(token => token.end <= (declaration.type ?? nameAt)[0])?.value === 'final', before = [...isFinal ? spaced(['final']) : [], ...typeOf(declaration.type), node('span', name, { k: 'name' })];
  return kind === 'variable' ? withValue(before) : together(before);
}

// ----- The page

const br = () => node('br', []);
const joined = (list, sign) => list.flatMap((item, index) => index ? [...sign, ...item] : item);
const lines = list => joined(list, [br()]);
const listed = list => joined(list.map(trimmed), [', ']);
/** {@inheritDoc} is the text of the method above. */
const inherited = (nodes, above = []) => nodes.flatMap(item => typeof item === 'string' ? [item] : item.t === 'inherit' ? above : [{ ...item, c: inherited(item.c, above) }]);
const named = (name, text = []) => [node('code', name), ...isBlank(text) ? [] : [' – ', ...trimmed(text)]];
const linkTo = (own, uri) => node('a', node('code', own.name), { to: { at: own.nameAt[0], name: own.name, uri } });

/** The value of a constant of the same file, for {@value}. */
function valuesOf(file, declaration, uri) {
  return found => {
    const type = found?.shown.includes('.') ? found.shown.slice(0, found.shown.lastIndexOf('.')) : undefined;
    const item = !found ? declaration.kind === 'field' ? declaration.member : undefined : classesOf(file).filter(own => type ? own.path === type || own.name === type : own === declaration.own || !own.node.parent).flatMap(own => own.members).find(member => member.kind === 'field' && member.name === found.to.name);
    const range = item && valueBehind(file, item.nameAt[1]);
    return range && { text: file.text.slice(...range).replace(/^(-?[\d_]+)[lL]$/u, '$1'), ...found ? { to: { uri, at: item.nameAt[0], name: item.name } } : {} };
  };
}
/** A declaration with what its comment says. uri: the file of it. isLibrary: it comes from a library. */
function documented(file, declaration, uri, isLibrary) {
  const names = namesOf(file, uri, isLibrary), values = valuesOf(file, declaration, uri);
  return { file, declaration, uri, names, doc: documentationOf(file, declaration.doc, names, values), ownerDoc: documentationOf(file, declaration.ownerDoc, names, values) };
}

/**
 * The page of a documented declaration. above: the documented methods it overrides, the closest first. place: the line below the page.
 * The other options are those of definitionOf.
 */
function pageOf(item, { above = [], place, ...options } = {}) {
  const { file, declaration, uri, names, doc, ownerDoc } = item, { own, member, kind, name } = declaration, sections = [];
  const row = (label, ...items) => { const list = items.filter(part => part?.length); if (list.length) sections.push({ label, items: list }); };
  const page = { kind, name, label: labelOf(declaration), definition: definitionOf(file, declaration, names, options), content: [], sections, ...place ? { place } : {} };
  if (own && ['method', 'constructor', 'field', 'constant', 'component'].includes(kind)) page.owner = { icon: 'class', text: [file.package, pathOf(own)].filter(Boolean).join('.') + own.head.generics.replace(/\s+/gu, ' '), to: { at: own.node.name[0], name: own.name } };
  else if (file.package && ['class', 'type-parameter'].includes(kind)) page.owner = { icon: 'package', text: file.package, to: { package: file.package } };

  // The text of a type parameter stands below it without a line between.
  if (kind === 'type-parameter') page.isPlain = true;
  if (ownerDoc) { const text = (kind === 'type-parameter' ? ownerDoc.typeParams : ownerDoc.params).get(name) ?? []; if (!isBlank(text)) page.content = kind === 'parameter' ? named(name, text) : trimmed(text); }
  const first = above.find(other => other.doc && !isBlank(other.doc.main)), see = doc && joined(doc.see.map(part => [part]), [',', br()]);
  if (doc) page.content = trimmed(inherited(doc.main, first?.doc.main));
  if (doc?.deprecated) row('Deprecated', trimmed(doc.deprecated));
  const notes = () => { row('API Note:', trimmed(doc.apiNote ?? [])); row('Implementation\nRequirements:', trimmed(doc.implSpec ?? [])); row('Implementation\nNote:', trimmed(doc.implNote ?? [])); };
  if (['class', 'field', 'constant'].includes(kind) && doc) {
    notes(); row('Since:', listed(doc.since)); row('See Also:', see); row('Version:', listed(doc.version)); row('Author:', listed(doc.authors));
    row('Params:', lines(componentsOf(file, own).filter(part => kind === 'class' && doc.params.has(part.name)).map(part => named(part.name, doc.params.get(part.name)))));
    if (kind === 'class') row('Type parameters:', lines(typeParametersOf(file, own.head.genericsAt).filter(part => doc.typeParams.has(part.name)).map(part => named(`<${part.name}>`, doc.typeParams.get(part.name)))));
  } else if (isMethod(declaration)) {
    const [direct] = above, inClass = other => other.declaration.own ? [linkTo({ name: pathOf(other.declaration.own), nameAt: other.declaration.own.node.name }, other.uri)] : ['an anonymous class'];
    if (first && (!doc || isBlank(doc.main))) row(first.declaration.own?.isInterface ? 'From interface:' : 'From class:', [...inClass(first), br(), ...trimmed(first.doc.main)]);
    if (direct) row(direct.declaration.own?.isInterface && !own?.isInterface ? 'Specified by:' : 'Overrides:', [linkTo(direct.declaration, direct.uri), ` in ${direct.declaration.own?.isInterface ? 'interface' : 'class'} `, ...inClass(direct)]);
    // What a comment leaves out, or says with {@inheritDoc}, comes from the closest method above that has it.
    const from = read => { const mine = doc && read(item), next = above.map(other => other.doc && read(other)).find(text => text && !isBlank(text)); return mine ? inherited(mine, next) : next; };
    row('Params:', lines(member.parameters.flatMap((part, index) => { const text = from(other => { const range = other.declaration.member.parameters[index]?.name; return range && other.doc.params.get(other.file.text.slice(...range)); }); return text ? [named(file.text.slice(...part.name), text)] : []; })));
    const generics = other => typeParametersOf(other.file, headOf(other.file, other.declaration.member.start, other.declaration.nameAt[0]).generics);
    row('Type parameters:', lines(generics(item).flatMap((part, index) => { const text = from(other => other.doc.typeParams.get(generics(other)[index]?.name)); return text ? [named(`<${part.name}>`, text)] : []; })));
    if (kind === 'method' && member.type !== 'void') row('Returns:', trimmed(from(other => other.doc.returns) ?? []));
    const written = doc?.throws ?? [], more = throwsOf(file, member).filter(part => !written.some(other => other.name === part.name)).map(part => ({ link: node('a', node('code', part.name), { to: { at: part.at, name: part.name } }), text: above.flatMap(other => other.doc?.throws ?? []).find(other => other.name === part.name)?.text ?? [] }));
    row('Throws:', ...[...written, ...more].map(part => [part.link, ...isBlank(part.text) ? [] : [' – ', ...trimmed(part.text)]]));
    if (doc) { row('Since:', listed(doc.since)); row('Version:', listed(doc.version)); row('Author:', listed(doc.authors)); notes(); row('See Also:', see); }
  }
  for (const [label, text] of ['class', 'field', 'constant', 'method', 'constructor'].includes(kind) && doc ? doc.custom : []) row(label, trimmed(text));
  return numbered(page, uri);
}
/** Links become numbers of the page's own list, so that a view sends back nothing but a number. */
function numbered(page, uri) {
  const links = [], keep = to => links.push({ ...to, uri: to.uri ?? uri }) - 1;
  const change = item => typeof item === 'string' ? item : { t: item.t, ...item.k ? { k: item.k } : {}, ...item.to ? { to: keep(item.to) } : {}, ...item.href ? { href: item.href } : {}, c: item.c.map(change) };
  const { owner } = page;
  return { ...page, ...owner ? { owner: { ...owner, ...owner.to ? { to: keep(owner.to) } : {} } } : {}, definition: page.definition.map(change), content: page.content.map(change), sections: page.sections.map(({ label, items }) => ({ label, items: items.map(list => list.map(change)) })), links };
}

/** The page of a name the engine doesn't know. */
const noPage = () => ({ kind: 'none', name: '', label: '', definition: [], content: ['No documentation found.'], sections: [], links: [] });
/** The page of a package: the classes in it. */
function packagePage(name, classes) {
  return numbered({ kind: 'package', name, label: name, owner: { icon: 'package', text: name }, definition: [], content: classes.length ? [node('h3', 'Package classes:'), ...classes.map(item => node('div', [node('icon', [], { k: item.kind }), ' ', node('a', node('code', item.name), { to: { uri: item.uri, at: item.at, name: item.name } })]))] : [], sections: [] });
}
/** The package that the package statement names up to the word at a place. */
function packageAt(text, offset) {
  const statement = /^[ \t]*package\s+([\p{L}\p{N}_$.]+)\s*;/mu.exec(text); if (!statement) return undefined;
  const word = statement.index + statement[0].indexOf('package'), from = word + 7 + statement[0].slice(word - statement.index + 7).indexOf(statement[1]);
  if (offset >= word && offset <= word + 7) return statement[1];
  return offset < from || offset > from + statement[1].length ? undefined : statement[1].slice(0, offset - from) + /^[^.]*/u.exec(statement[1].slice(offset - from))[0];
}

module.exports = { annotationsOf, declarationAt, documented, noPage, openAnnotations, packageAt, packagePage, pageOf, valueKind, wordAt };
