'use strict';

// The order of the completion list of Java as IntelliJ IDEA 2026.3 shows it (docs/desktop-04880-java-completion.md). The Java engine
// gives its proposals with a number for how well each fits; they are put into the groups of the original here: what fits the expected
// type, variables, members of the class, keywords, what every object has, primitive types, classes, and at the end what is deprecated.

const { lexJava } = require('../spring/java');
const { textAround } = require('./closing-keys');

/** What every object has and what is seldom meant. */
const COMMON = new Set(['getClass', 'notify', 'notifyAll', 'wait', 'finalize']);
const OBJECT = new Set(['clone', 'equals', 'hashCode', 'toString']);
const PRIMITIVES = new Set(['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void']);
/** The number the engine gives a proposal of each kind that fits nothing in particular; a smaller one fits better. */
const EXPECTED = 300, USUAL = { Variable: 9161, Field: 9162, Constant: 9162, EnumMember: 9162, Method: 9163, Constructor: 9163, Class: 9164, Interface: 9164, Enum: 9164, Struct: 9164 };
/** Behind new the engine calls every class a constructor. */
const TYPES = new Set(['Class', 'Interface', 'Enum', 'Struct', 'Constructor']), VALUES = new Set(['Field', 'Constant', 'EnumMember', 'Property']);

/**
 * Where the caret stands: behind a dot, in an import or a package, at an annotation, behind new, or anywhere else. receiver: the name before
 * the dot. wanted: the type of the variable that gets the new object. within: the string or the comment around it, as textAround names it, where
 * no code is written.
 */
function completionPlace(text, offset) {
  let start = offset; while (start > 0 && /[\p{L}\p{N}_$]/u.test(text[start - 1])) start--;
  const prefix = text.slice(start, offset); let before = start; while (before > 0 && /\s/u.test(text[before - 1])) before--;
  const line = text.slice(text.lastIndexOf('\n', start - 1) + 1, start), sign = text[before - 1];
  const kind = /^\s*(?:import|package)\b/u.test(line) ? 'import' : sign === '.' || text.slice(before - 2, before) === '::' ? 'member' : sign === '@' ? 'annotation' : /(?:^|[^\p{L}\p{N}_$])new$/u.test(text.slice(Math.max(0, before - 4), before)) ? 'new' : 'code';
  const receiver = kind === 'member' && sign === '.' ? /([\p{L}_$][\p{L}\p{N}_$]*)\s*$/u.exec(text.slice(Math.max(0, before - 200), before - 1))?.[1] : undefined;
  // The name of the declared type in `Comparator<String> order = new`.
  const wanted = kind === 'new' ? /([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^;(){}=]*>)?(?:\s*\[\s*\])*\s+[\p{L}_$][\p{L}\p{N}_$]*\s*=\s*new$/u.exec(text.slice(Math.max(0, before - 300), before))?.[1] : undefined;
  const within = textAround(text, offset); return { start, prefix, kind, ...receiver ? { receiver } : {}, ...wanted ? { wanted } : {}, ...within ? { within } : {} };
}

/** The package and the imports of a source, which tell the classes that are near. */
function nearTypes(text) {
  const { tokens } = lexJava(text.slice(0, 200000)), names = { own: '', types: new Set(), packages: new Set(), classes: [] };
  for (let at = 0; at < tokens.length; at++) {
    const { text: word } = tokens[at]; if (['class', 'interface', 'enum', 'record'].includes(word) && tokens[at + 1]?.kind === 'id' && tokens[at - 1]?.text !== '.') names.classes.push(tokens[at + 1].text);
    if (word !== 'import' && word !== 'package' || names.classes.length) continue;
    let name = ''; const isStatic = tokens[at + 1]?.text === 'static'; if (isStatic) at++;
    for (at++; at < tokens.length && tokens[at].text !== ';'; at++) name += tokens[at].text;
    if (word === 'package') names.own = name; else if (name.endsWith('.*')) names.packages.add(name.slice(0, -2)); else names.types.add(name);
  }
  return names;
}

/** How near a package is: the project, java.lang, java.util, other libraries, then what the JDK has for windows, tools and itself. */
function packageRank(name, near) {
  if (name === near.own || name.startsWith(`${near.own}.`) && near.own) return 0;
  if (name === 'java.lang') return 1; if (near.packages.has(name)) return 2; if (name === 'java.util') return 3;
  if (/^java\.(?:lang|util)\./u.test(name)) return 4; if (/^java\.(?:io|nio|time|text|math|net|sql)(?:\.|$)/u.test(name)) return 5;
  if (/^(?:com\.)?sun\.|^com\.oracle\.|^jdk\.internal/u.test(name)) return 11; if (/^org\.(?:w3c|xml|ietf|jcp)\./u.test(name) || /^jdk\./u.test(name)) return 10;
  if (/^javax\./u.test(name)) return 9; if (/^java\./u.test(name)) return 8; return 6;
}

/**
 * How near a class is that stands in `pack`: its package, or the class it is nested in. A nested class of a library that is not imported is seldom
 * meant: java.util.Formatter.BigDecimalLayoutForm stood above java.math.BigDecimal.
 */
function holderRank(pack, name, near) {
  const top = pack.replace(/(?:^|\.)\p{Lu}.*$/u, ''), rank = packageRank(pack, near);
  return top === pack || !rank || near.packages.has(pack) || near.types.has(pack) || near.types.has(`${pack}.${name}`) ? rank : Math.max(5, packageRank(top, near)) + 0.5;
}

const nameOf = item => typeof item.label === 'string' ? item.label : item.label?.label ?? '';
/** The class that has a member: String of "String.charAt(int index) : char". */
const ownerOf = detail => /^([\p{L}\p{N}_$.<>?, ]+)\.[\p{L}\p{N}_$]+(?:\(| :|$)/u.exec(detail ?? '')?.[1]?.replace(/<.*$/u, '').split('.').at(-1);

/**
 * The group and the order in it of one proposal, as numbers and words that are compared one after the other. `kindOf` gives the name of
 * the kind; `recent` tells how lately the proposal was chosen (1 is the last one, nothing is never).
 */
function completionRank(item, { place, near, kindOf, recent = () => undefined }) {
  const name = nameOf(item), kind = kindOf(item), detail = item.detail ?? '', owner = ownerOf(detail), value = Number(/^\d{9}$/u.test(item.sortText ?? '') ? item.sortText.slice(-4) : NaN), isOld = Boolean(item.tags?.length);
  const isType = TYPES.has(kind), text = name.toLowerCase(), late = recent(item), fits = value < (USUAL[kind] ?? 9213) - EXPECTED;
  if (kind === 'Snippet') return [90, 0, text];
  if (place.kind === 'member') {
    if (late) return [0, late, text]; if (isOld) return [7, 0, text]; if (kind === 'Module') return [5, 0, text];
    // A method that gives nothing stands behind the others where a value is wanted.
    if (value >= 9100 && value < 9200) return [6, 0, text]; if (value < 8900) return [1, 0, text];
    // A result that says little, a type parameter or any row of characters, comes behind the others.
    const isCommon = COMMON.has(name) || owner === 'Object', isVague = /^(?:\p{Lu}|CharSequence)$/u.test(typeof item.label === 'object' && item.label.description || ''); return [isCommon ? 4 : VALUES.has(kind) && ['this', 'super'].includes(place.receiver) ? 2 : 3, isCommon && !OBJECT.has(name) || isVague ? 1 : 0, text];
  }
  if (isType) {
    const holder = kind === 'Constructor' ? detail : detail || (typeof item.label === 'object' ? item.label.description : ''), pack = holder.includes('.') ? holder.slice(0, holder.lastIndexOf('.')) : typeof item.label === 'object' && item.label.description || '';
    // Behind new those that fit the expected type stand first, and among them what was chosen lately. A class is old there when its
    // constructors are, as those of Integer: it comes behind the others that fit, and before what does not fit at all. Of a type that is not
    // imported yet the engine doesn't know what fits it. The type itself does.
    if ((fits || name === place.wanted) && place.kind === 'new') return [1, late ? late - 1000 : holderRank(pack, name, near) + (isOld ? 100 : 0), text];
    // The class whose value is wanted stands before the other classes, and String before StrictMath and its neighbours.
    const order = place.kind === 'code' && fits ? -1 : name === 'String' && pack === 'java.lang' ? 0.5 : holderRank(pack, name, near);
    return [late ? 2 : isOld ? 12 : 11, late || order, text];
  }
  if (place.kind === 'annotation') return [11, 5, text];
  if (kind === 'Module') return [13, 0, text];
  if (kind === 'Keyword') return PRIMITIVES.has(name) ? [10, 0, text] : [fits ? 1 : 8, 0, text];
  if (fits && !isOld) return [1, kind === 'Variable' ? 0 : VALUES.has(kind) ? 1 : 2, text];
  if (kind === 'Variable') return [2, 0, text];
  if (late) return [2, late, text];
  const isOwn = owner === undefined || near.classes.includes(owner);
  if (VALUES.has(kind)) return [isOwn ? /^[\p{Lu}\p{N}_$]+$/u.test(name) ? 6 : 4 : 6, isOwn ? 0 : 1, text];
  if (OBJECT.has(name) && !isOwn) return [7, 0, text]; if (COMMON.has(name)) return [9, name === 'finalize' ? 1 : 0, text];
  return isOld ? [12, 1, text] : [isOwn ? 5 : 6, isOwn ? 0 : 1, text];
}

const compared = (a, b) => { for (let at = 0; at < a.length; at++) if (a[at] !== b[at]) return a[at] < b[at] ? -1 : 1; return 0; };

/**
 * Puts the proposals in order: their sortText says it, because the editor sorts by it where the typed letters fit equally well. more: rows that
 * are not of the engine (chained-completion.js) with their rank, or with the name of the proposals among which they stand, before them if isFirst.
 */
function arrangeCompletions(items, { text, offset, place = completionPlace(text, offset), kindOf, recent, isAlphabetical = false, more = new Map() }) {
  const near = nearTypes(text), rows = items.map((item, index) => ({ item, index, rank: isAlphabetical ? [nameOf(item).toLowerCase()] : completionRank(item, { place, near, kindOf, recent }) }));
  for (const row of more.size && !isAlphabetical ? rows : []) {
    const own = more.get(row.item); if (!own) continue; const late = recent?.(row.item);
    const among = own.like && rows.filter(({ item }) => !more.has(item) && nameOf(item) === own.like).map(({ rank }) => rank).sort(compared)[0];
    row.rank = late ? [0, late, nameOf(row.item).toLowerCase()] : among ?? own.rank ?? [3, 0, own.like.toLowerCase()]; if (own.isFirst) row.index = -1;
  }
  // Overloads keep the order of the engine: the shorter ones come first.
  rows.sort((a, b) => compared(a.rank, b.rank) || a.index - b.index);
  rows.forEach(({ item }, index) => { item.sortText = String(index).padStart(6, '0'); });
  return place;
}

module.exports = { arrangeCompletions, completionPlace, completionRank, nearTypes, packageRank };
