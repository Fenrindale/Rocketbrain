'use strict';

// The functions a variable of a live template can be filled with. The names and what they answer follow the list IntelliJ IDEA and
// DataGrip offer in Edit Template Variables; a function that needs more than the open file is listed as unavailable.
// A function answers { text, rows } or nothing: text is written, rows are offered in the popup. Nothing means "not known", so the
// default value of the variable is written instead.

const { valueNames, isName } = require('../java/introduce');
const { argumentsOf, bare, componentOf } = require('./java-scope');

const upper = text => text.charAt(0).toUpperCase() + text.slice(1), lower = text => text.charAt(0).toLowerCase() + text.slice(1);
const plain = type => type.replace(/<.*>/gsu, '').replace(/^.*\./u, '');
const said = value => value === undefined || value === '' ? undefined : { text: String(value) };
const words = text => text.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const camel = text => words(text).map((word, index) => index ? upper(word.toLowerCase()) : word.toLowerCase()).join('');

// ----- Values in Java

const COLLECTIONS = new Set(['Collection', 'List', 'Set', 'Queue', 'Deque', 'SortedSet', 'NavigableSet', 'SequencedCollection', 'SequencedSet', 'ArrayList', 'LinkedList', 'HashSet', 'LinkedHashSet', 'TreeSet', 'ArrayDeque',
  'PriorityQueue', 'Vector', 'Stack', 'EnumSet', 'CopyOnWriteArrayList', 'CopyOnWriteArraySet', 'ConcurrentLinkedQueue', 'BlockingQueue', 'LinkedBlockingQueue', 'ArrayBlockingQueue', 'AbstractCollection', 'AbstractList', 'AbstractSet']);
const LISTS = new Set(['List', 'ArrayList', 'LinkedList', 'Vector', 'Stack', 'CopyOnWriteArrayList', 'AbstractList']);
const MAPS = new Set(['Map', 'HashMap', 'LinkedHashMap', 'TreeMap', 'SortedMap', 'NavigableMap', 'SequencedMap', 'ConcurrentMap', 'ConcurrentHashMap', 'ConcurrentSkipListMap', 'WeakHashMap', 'IdentityHashMap', 'Hashtable', 'EnumMap', 'AbstractMap']);
const LOCKS = new Set(['ReadWriteLock', 'ReentrantReadWriteLock']);
const NUMBERS = new Set(['byte', 'short', 'int', 'long', 'char', 'float', 'double', 'Byte', 'Short', 'Integer', 'Long', 'Character', 'Float', 'Double']);
const FAMILY = { __proto__: null, Collection: COLLECTIONS, List: LISTS, Map: MAPS, ReadWriteLock: LOCKS, Iterable: new Set([...COLLECTIONS, 'Iterable']), double: NUMBERS, number: NUMBERS };
const isArray = type => type.endsWith('[]');
const fits = (type, wanted) => { const name = plain(wanted); return !name || name === 'Object' ? true : isArray(type) ? isArray(wanted) && plain(type) === name : plain(type) === name || Boolean(FAMILY[name]?.has(plain(type))); };
const row = ({ name, type }) => ({ text: name, detail: type });
const chosen = list => list.length ? { text: list[0].text, rows: list } : undefined;

function variables(env, test, more = []) { return chosen([...env.scope?.variables.filter(item => test(item.type)).map(row) ?? [], ...more]); }
/** Everything a loop can run over: arrays, collections and the three views of a map. */
function iterables(env) {
  const list = env.scope?.variables ?? [], views = list.filter(item => fits(item.type, 'Map')).flatMap(({ name }) => ['keySet()', 'values()', 'entrySet()'].map(view => ({ text: `${name}.${view}` })));
  return chosen([...list.filter(item => isArray(item.type) || fits(item.type, 'Iterable')).map(row), ...views]);
}
/** The type of a short expression: a variable, a view of a map, an element, this, a text or a number. */
function typeOf(env, expression) {
  const text = String(expression ?? '').trim(); if (!text) return undefined;
  const known = env.scope?.variables.find(item => item.name === text.replace(/^this\./u, '')); if (known) return known.type || undefined;
  const view = /^([\p{L}_$][\p{L}\p{N}_$]*)\.(keySet|values|entrySet)\(\)$/u.exec(text), map = view && typeOf(env, view[1]);
  if (map && fits(map, 'Map')) { const [key = 'Object', value = 'Object'] = argumentsOf(map); return view[2] === 'values' ? `Collection<${value}>` : view[2] === 'keySet' ? `Set<${key}>` : `Set<java.util.Map.Entry<${key}, ${value}>>`; }
  const element = /^(.+)\[[^\]]*\]$/su.exec(text); if (element) { const type = typeOf(env, element[1]); return type && isArray(type) ? type.slice(0, -2) : undefined; }
  if (text === 'this') return env.scope?.className || undefined;
  if (/^"/u.test(text)) return 'String'; if (/^'/u.test(text)) return 'char'; if (/^(?:true|false)$/u.test(text)) return 'boolean';
  if (/^-?\d/u.test(text)) return /l$/iu.test(text) ? 'long' : /[.]|[ed]$/iu.test(text) ? 'double' : 'int';
  return /^new\s+([\p{L}\p{N}_$.<>, ?]+?)\s*[({[]/u.exec(text)?.[1];
}
const part = type => { if (!type) return undefined; const found = componentOf(type); return found ?? (fits(type, 'Iterable') ? 'Object' : undefined); };

// ----- Names

const singular = word => /(?:ss|us|is)$/u.test(word) ? undefined : /ies$/u.test(word) && word.length > 4 ? `${word.slice(0, -3)}y` : /(?:sses|xes|zzes|ches|shes)$/u.test(word) && !/caches$/iu.test(word) ? word.slice(0, -2) : /s$/u.test(word) && word.length > 2 ? word.slice(0, -1) : undefined;
/** Types whose values are also named with one letter: "s" before "string". */
const LETTERS = { __proto__: null, String: 's', Object: 'o', Integer: 'i', Long: 'l', Short: 'i', Byte: 'b', Character: 'c', Float: 'v', Double: 'v', Boolean: 'b', CharSequence: 'charSequence' };
const typeNames = type => { const letter = LETTERS[plain(type)], list = valueNames('', type); return letter ? [...new Set([letter, ...list])] : list; };
/** Names for a variable from its type and from what it is given: "name" of names, "key" of entry.getKey(). */
function namesFor(type, value, kind) {
  const names = [], add = name => { if (name && isName(name) && !names.includes(name)) names.push(name); }, text = String(value ?? '').trim(), last = /([\p{L}_$][\p{L}\p{N}_$]*)(?:\(\))?$/u.exec(text)?.[1];
  const element = kind === 'part' ? last : /^([\p{L}_$][\p{L}\p{N}_$.]*)\[[^\]]*\]$/u.exec(text)?.[1]?.replace(/^.*\./u, ''), args = argumentsOf(type).map(item => plain(bare(item))), base = plain(type);
  if (base === 'Entry' && args.length === 2) { add(lower(args[0]) + args[1] + 'Entry'); add(`${lower(args[1])}Entry`); }
  if (element && element !== 'entrySet') add(singular(element));
  if (kind !== 'part' && !element) {
    // A part of a text that is cut up is a plain text first; every other call gives its name.
    const isPart = /\.next[A-Z][\p{L}\p{N}]*\(\)$/u.test(text) && base === 'String'; if (!isPart) for (const name of valueNames(text)) if (/\(\)$/u.test(text)) add(name);
    for (const name of typeNames(type)) add(name);
    if (isPart) for (const name of valueNames(text)) add(name);
  } else for (const name of typeNames(type)) add(name);
  if (['Iterator', 'Enumeration'].includes(base) && args.length) add(lower(args[0]) + base);
  return names;
}
const unused = (env, name) => { const taken = new Set([...env.scope?.variables.map(item => item.name) ?? [], ...env.taken ?? []]); let free = name; for (let count = 1; taken.has(free); count++) free = `${name}${count}`; return free; };

/** What stands before and behind a variable of the template: the type it is declared with and the value it is given. */
function placeOf(env) {
  const before = env.before ?? '', after = env.after ?? '';
  const type = /(?:^|[\s(;{])((?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*(?:<[^;(){}=]*>)?(?:\[\])*)\s+$/u.exec(before)?.[1], loop = /^\s*:\s*([^){]+)\)/u.exec(after)?.[1]?.trim(), given = /^\s*=\s*([^;]+);/u.exec(after)?.[1]?.trim().replace(/^\([\p{L}\p{N}_$.<>[\], ]+\)\s*(?=[\p{L}"])/u, '');
  return { type: type && !['return', 'new', 'throw', 'else', 'case'].includes(type) ? type : '', loop, given };
}

// ----- The functions

const pad = value => String(value).padStart(2, '0');
/** Dates in the letters of Java's SimpleDateFormat. */
function dated(date, format) {
  const day = date.toLocaleDateString('en-US', { weekday: 'long' }), month = date.toLocaleDateString('en-US', { month: 'long' });
  return format.replace(/'((?:[^']|'')*)'|y+|M+|d+|E+|H+|h+|m+|s+|S+|a/gu, (sign, literal) => {
    if (literal !== undefined) return literal.replaceAll("''", "'") || "'";
    const size = sign.length, number = value => String(value).padStart(size, '0');
    switch (sign[0]) {
      case 'y': return size === 2 ? String(date.getFullYear()).slice(-2) : number(date.getFullYear());
      case 'M': return size >= 4 ? month : size === 3 ? month.slice(0, 3) : number(date.getMonth() + 1);
      case 'd': return number(date.getDate()); case 'E': return size >= 4 ? day : day.slice(0, 3);
      case 'H': return number(date.getHours()); case 'h': return number(date.getHours() % 12 || 12); case 'm': return number(date.getMinutes());
      case 's': return number(date.getSeconds()); case 'S': return number(date.getMilliseconds()); default: return date.getHours() < 12 ? 'AM' : 'PM';
    }
  });
}
const COMMENTS = { __proto__: null, java: ['//', '/*', '*/'], sql: ['--', '/*', '*/'], javascript: ['//', '/*', '*/'], typescript: ['//', '/*', '*/'], css: ['', '/*', '*/'], groovy: ['//', '/*', '*/'], kotlin: ['//', '/*', '*/'],
  xml: ['', '<!--', '-->'], html: ['', '<!--', '-->'], markdown: ['', '<!--', '-->'], properties: ['#', '', ''], yaml: ['#', '', ''], shellscript: ['#', '', ''] };
const comment = (env, index) => COMMENTS[env.language]?.[index];
const onText = change => (_, [value = '']) => ({ text: change(String(value)) });

const FUNCTIONS = {
  'arrayVariable()': env => variables(env, isArray),
  'blockCommentEnd()': env => said(comment(env, 2)),
  'blockCommentStart()': env => said(comment(env, 1)),
  'camelCase(String)': onText(camel),
  'capitalize(String)': onText(upper),
  'capitalizeAndUnderscore(String)': onText(text => words(text).join('_').toUpperCase()),
  'castToLeftSideType()': env => said(env.scope?.wanted && `(${env.scope.wanted})`),
  'className()': env => said(env.scope?.className),
  'clipboard()': env => said(env.clipboard),
  'commentEnd()': env => comment(env, 0) === undefined ? undefined : { text: comment(env, 0) ? '' : ` ${comment(env, 2)}` },
  'commentStart()': env => comment(env, 0) === undefined ? undefined : { text: comment(env, 0) || `${comment(env, 1)} ` },
  'complete()': () => ({ complete: true }),
  'completeSmart()': () => ({ complete: true }),
  'componentTypeOf(Array)': (env, [value], [raw]) => said(part(raw?.type ?? typeOf(env, value))),
  'concat(expressions...)': (_, values) => ({ text: values.map(value => value ?? '').join('') }),
  'currentPackage()': env => said(env.scope?.packageName),
  'date()': (env, [format]) => ({ text: format ? dated(env.now ?? new Date(), format) : (env.now ?? new Date()).toLocaleDateString(env.locale) }),
  'decapitalize(String)': onText(lower),
  'enum(...)': (_, values) => chosen(values.filter(value => value !== undefined).map(text => ({ text }))),
  'escapeString(String)': onText(text => text.replace(/[\\"]/gu, '\\$&').replace(/\n/gu, '\\n').replace(/\r/gu, '\\r').replace(/\t/gu, '\\t')),
  'expectedType()': env => env.scope?.wanted ? { text: env.scope.wanted, type: env.scope.wanted } : undefined,
  'expressionType(Expression)': (env, [value]) => { const type = typeOf(env, value); return type ? { text: type, rows: [{ text: type }] } : undefined; },
  'fileName()': env => said(env.file?.name),
  'fileNameWithoutExtension()': env => said(env.file?.name.replace(/\.[^.]*$/u, '')),
  'filePath()': env => said(env.file?.path),
  'fileRelativePath()': env => said(env.file?.relative),
  'firstWord(String)': onText(text => text.trim().split(/\s+/u)[0]),
  'guessElementType(Container)': (env, [value]) => said(part(typeOf(env, value))),
  'iterableComponentType(ArrayOrIterable)': (env, [value]) => said(part(typeOf(env, value))),
  'iterableVariable()': iterables,
  'lineCommentStart()': env => said(comment(env, 0)),
  'lineNumber()': env => said(env.line),
  'lowercaseAndDash(String)': onText(text => words(text).join('-').toLowerCase()),
  'methodName()': env => said(env.scope?.method?.name),
  'methodParameterTypes()': env => env.scope?.method && { text: env.scope.method.parameters.map(item => item.type).join(', ') },
  'methodParameters()': env => env.scope?.method && { text: env.scope.method.parameters.map(item => item.name).join(', ') },
  'methodReturnType()': env => said(env.scope?.method?.returns),
  'qualifiedClassName()': env => said(env.scope?.qualifiedName),
  'regularExpression(String, Pattern, Replacement)': (_, [value = '', pattern = '', to = '']) => { try { return { text: String(value).replace(new RegExp(pattern, 'gu'), to) }; } catch { return undefined; } },
  'rightSideType()': env => { const { given } = placeOf(env); return said(typeOf(env, given)); },
  'snakeCase(String)': onText(text => words(text).join('_').toLowerCase()),
  'spaceSeparated(String)': onText(text => words(text).join(' ')),
  'spacesToUnderscores(String)': onText(text => text.replaceAll(' ', '_')),
  'substringBefore(String, Delimiter)': (_, [value = '', sign = '']) => { const at = sign ? String(value).indexOf(sign) : -1; return { text: at < 0 ? String(value) : String(value).slice(0, at) }; },
  'suggestIndexName()': env => said(['i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't'].find(name => unused(env, name) === name) ?? unused(env, 'i')),
  'suggestVariableName()': env => { const { type, loop, given } = placeOf(env), names = [...new Set(namesFor(type, loop ?? given, loop === undefined ? undefined : 'part').map(name => unused(env, name)))]; return chosen(names.map(text => ({ text }))); },
  'time()': (env, [format]) => ({ text: format ? dated(env.now ?? new Date(), format) : (env.now ?? new Date()).toLocaleTimeString(env.locale, { hour: '2-digit', minute: '2-digit' }) }),
  'typeOfVariable(VAR)': (env, [value]) => said(typeOf(env, value)),
  'typeParameterOf(VAR[,indexOrName])': (env, [value, index = '0']) => { const type = typeOf(env, value), found = type && argumentsOf(type)[Number(index) || 0]; return said(found && bare(found)); },
  'underscoresToCamelCase(String)': onText(text => text.toLowerCase().replace(/_+([\p{L}\p{N}])/gu, (_, letter) => letter.toUpperCase())),
  'underscoresToSpaces(String)': onText(text => text.replaceAll('_', ' ')),
  'user()': env => said(env.user),
  'variableOfType(Type)': (env, [type = '']) => { const made = variables(env, item => fits(item, type), plain(type) === '' ? ['true', 'false'].map(text => ({ text, detail: 'boolean' })).concat(env.scope?.className && !env.scope.isStatic ? [{ text: 'this', detail: env.scope.className }] : []) : []); return made; },
};
// In the list of the originals, but they need more than the open file tells.
const MISSING = ['annotated("annotation qname")', 'annotation("base annotation qname", "include base annotation")', 'descendantClassesEnum(String)', 'groovyScript("groovy code")', 'parameterInfo()', 'showParameterInfo()', 'subtypes(TYPE)'];
// Rocketbrain's own, for its templates.
const OWN = {
  /** Short names for a table: "c" for crate, "oi" for order_items. They are offered; the default word stays until one is taken. */
  'aliasOf(table)': (_, [table = '']) => { const list = words(table.replace(/^.*\./u, '').replace(/["`[\]]/gu, '')); if (!list.length) return undefined; return { rows: [...new Set([list.map(word => word[0]).join('').toLowerCase(), list[0][0].toLowerCase()])].map(text => ({ text })) }; },
  /** "a = " + a + ", b = " + b, arrays written out. */
  'parametersAsText()': env => {
    const list = env.scope?.method?.parameters ?? []; if (!list.length) return { text: '""' };
    return { text: list.map(({ name, type }, index) => `"${index ? ', ' : ''}${name} = " + ${isArray(type) ? `java.util.Arrays.${isArray(type.slice(0, -2)) ? 'deepToString' : 'toString'}(${name})` : name}`).join(' + ') };
  },
};
const nameOf = label => label.slice(0, label.indexOf('('));
const byName = new Map([...Object.entries(FUNCTIONS), ...Object.entries(OWN)].map(([label, run]) => [nameOf(label), run]));
const functionLabels = [...Object.keys(FUNCTIONS), ...MISSING].sort();

// ----- Expressions: concat(capitalize(NAME), "Test")

function parseExpression(text) {
  let at = 0; const source = String(text ?? ''), space = () => { while (/\s/u.test(source[at] ?? '')) at++; }, fail = () => { throw new Error(`The expression can't be read at ${at + 1}.`); };
  const read = () => {
    space();
    if (source[at] === '"') {
      let value = ''; at++;
      while (at < source.length && source[at] !== '"') { if (source[at] === '\\' && at + 1 < source.length) { at++; value += { n: '\n', t: '\t', r: '\r' }[source[at]] ?? source[at]; } else value += source[at]; at++; }
      if (source[at] !== '"') fail(); at++; return { literal: value };
    }
    const word = /^[\p{L}\p{N}_$.]+/u.exec(source.slice(at))?.[0]; if (!word) fail();
    at += word.length; space();
    if (source[at] !== '(') return /^\d+$/u.test(word) ? { literal: word } : { variable: word };
    const args = []; at++; space();
    while (source[at] !== ')') { args.push(read()); space(); if (source[at] === ',') { at++; space(); if (source[at] === ')') fail(); } else if (source[at] !== ')') fail(); }
    at++; return { call: word, args };
  };
  space(); if (at >= source.length) return undefined;
  const node = read(); space(); if (at < source.length) fail(); return node;
}
/** What an expression gives with the values of the other variables. */
function evaluate(node, env) {
  if (!node) return undefined;
  if (node.literal !== undefined) return { text: node.literal };
  if (node.variable !== undefined) return { text: env.values?.[node.variable] ?? '' };
  const run = byName.get(node.call); if (!run) return undefined;
  const given = node.args.map(item => evaluate(item, env));
  return run(env, given.map(item => item?.text), given);
}
/** The variables an expression reads. */
const readsOf = node => !node ? [] : node.variable !== undefined ? [node.variable] : (node.args ?? []).flatMap(readsOf);

module.exports = { componentOf, evaluate, functionLabels, isKnownFunction: name => byName.has(name), missingFunctions: new Set(MISSING), namesFor, parseExpression, readsOf, singular, typeOf };
