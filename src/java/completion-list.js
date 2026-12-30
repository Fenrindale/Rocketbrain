'use strict';

// The completion list of the Java engine made into that of IntelliJ IDEA 2026.3 (docs/desktop-04880-java-completion.md): what the
// original leaves out goes, keywords the engine forgets come in, the order and the inserted text follow the original.

const { arrangeCompletions, completionPlace } = require('./completion-order');
const { codeBefore, completedText, isWord, missingKeywords } = require('./completion-text');
const { FILL, anonymousClasses, creationAt } = require('./anonymous-class');
const { isExcluded, isShownStatic, staticMembers } = require('./auto-import');
const { excludedNames } = require('./auto-import-vscode');

/** Packages of the JDK that are not for other code. */
const CLOSED = /^(?:sun|java\.awt\.peer|jdk\.dynalink)(?:\.|$)|^(?:jdk|com\.sun)\.(?:.*\.)?internal(?:\.|$)|^com\.sun\.(?!source(?:\.|$)|jdi(?:\.|$)|management(?:\.|$)|net\.httpserver|nio\.sctp|security\.|tools\.attach)/u;
/** The numbers of the engine for members of an instance, and for static ones behind it; a type that fits takes 480 or 320 off. */
const OF_INSTANCE = /^\d{5}(?:903[45]|855[45]|871[45])$/u, STATIC = /^\d{5}(?:921[013]|873[01]|889[01])$/u;
const TYPES = new Set(['Class', 'Interface', 'Enum', 'Struct', 'Constructor']), LONGEST = 2 * 1024 * 1024, KEPT = 300, NO_STATICS = { shown: [], left: [] };

const nameOf = item => typeof item.label === 'string' ? item.label : item.label?.label ?? '', describedOf = item => typeof item.label === 'string' ? '' : item.label?.description ?? '', argumentsOf = item => typeof item.label === 'string' ? '' : item.label?.detail ?? '';
const textOf = item => typeof item.insertText === 'string' ? item.insertText : item.insertText?.value ?? nameOf(item);
/** What tells a proposal from the others, to find it again: the class and the arguments of a method, the full name of a class. */
const keyOf = item => (item.detail ? String(item.detail).split(' : ')[0] : `${describedOf(item)} ${nameOf(item)}${argumentsOf(item)}`).slice(0, 300);

/** Whether the original leaves a proposal out: templates of the engine, closed packages, static members behind an instance or of a class far away. */
function isLeftOut(item, kind, place, isInstance, statics = NO_STATICS, excluded = []) {
  if (kind === 'Snippet') return true;
  if (excluded.length && TYPES.has(kind) && isExcluded(String(item.detail ?? ''), excluded)) return true;
  if (TYPES.has(kind) || kind === 'Module') { const holder = kind === 'Module' ? nameOf(item) : /^[\p{L}\p{N}_$.]+$/u.test(item.detail ?? '') && item.detail.includes('.') ? item.detail.slice(0, item.detail.lastIndexOf('.')) : describedOf(item); return CLOSED.test(holder); }
  // Static members that are not imported have the package of their class with them; the original names them on the second Ctrl+Space. Behind the dot
  // of a class that is not imported they are meant. Behind a variable that is only being declared, as in `int count.c`, the engine lists them too.
  if ((place.kind === 'code' || place.kind === 'member' && /^[^\p{Lu}]/u.test(place.receiver ?? '')) && ['Method', 'Field', 'Constant', 'EnumMember'].includes(kind) && /^\p{Ll}[\p{L}\p{N}_$]*\.[\p{L}\p{N}_$.]+\.[\p{L}\p{N}_$]+(?:\(| :)/u.test(item.detail ?? '')) {
    // Those of the list in Editor | General | Auto Import come at once.
    const member = item.detail.split(/\(| :/u, 1)[0]; return place.kind !== 'code' || !isShownStatic(member, statics) || isExcluded(member, excluded);
  }
  return isInstance && place.kind === 'member' && STATIC.test(item.sortText ?? '');
}

/** Editor | General | Code Completion: which letters have to be written as in the name, and how the list is made. */
function completionOptions(vscode) {
  const settings = vscode.workspace.getConfiguration('rocketbrain.editor.completion'); return { statics: staticMembers(vscode.workspace.getConfiguration('rocketbrain.java')?.get?.('staticImport.favorites')), excluded: excludedNames(vscode), letters: settings.get('matchCase', true) === false ? 'none' : settings.get('matchCaseLetters', 'first'), isAlphabetical: settings.get('sortAlphabetically', false) === true, brackets: settings.get('insertParentheses', true) !== false };
}
/** Whether a name fits the letters that were typed: one that begins with the first letter has it as it is written, or all of them are. */
function fitsCase(name, prefix, letters) {
  if (!prefix || letters === 'none') return true; if (letters !== 'all') return name[0] === prefix[0] || name[0]?.toLowerCase() !== prefix[0].toLowerCase();
  let at = 0; for (const letter of name) if (letter === prefix[at]) at++; return at >= prefix.length;
}

/**
 * What is typed for a row: its name, and no more. The engine compares the letters with all that it writes and says: `concat(String str) : String`
 * fits `concat(Str`, `ArrayList<>(${0})` fits `ArrayList<>(0`, `List;` the semicolon that ends an import. The row stayed in the list while the
 * argument was typed, nobody was asked about that, and Enter wrote the name over the call. Any sign that is no part of the name closes the list now.
 * A package keeps the dot behind it. The braces of an anonymous class are listed in the brackets that are there, and begin with the first of them.
 */
const typedFor = (text, kind) => kind === 'Keyword' ? text.trimEnd() : /^(?:@?(?:[\p{L}\p{N}_.]|\$(?!\{))+|\()/u.exec(text)?.[0] ?? text;

/** The packages and names in front of the typed letters, as "java.util." in `import java.util.Li`. */
const outerOf = (text, start) => /(?:[\p{L}\p{N}_$]+\s*\.\s*)+$/u.exec(text.slice(Math.max(0, start - 300), start))?.[0].replace(/\s+/gu, '') ?? '';
/**
 * The engine calls a package by its whole name and writes all of it again, but in an import a class behind the same dot by its own name. The
 * letters behind the dot are compared with the rest of the name of the package then, and only that is written: with the whole name
 * `java.util.Li` fitted java.util.logging better than List. In code it writes a class with its package too, and `java.util.reg` fitted
 * GregorianCalendar better than the package. A row without a place of its own is written over the word at the caret.
 */
function shortenName(vscode, document, item, { outer, start }) {
  const text = textOf(item), { inserting, replacing } = item.range?.inserting ? item.range : { inserting: item.range, replacing: item.range };
  if (!text.startsWith(outer) || inserting && document.getText().slice(document.offsetAt(inserting.start), document.offsetAt(start)).replace(/\s+/gu, '') !== outer) return;
  item.insertText = new vscode.SnippetString(text.slice(outer.length)); if (inserting) item.range = { inserting: new vscode.Range(start, inserting.end), replacing: new vscode.Range(start, replacing.end) };
  item.filterText = item.filterText?.startsWith(outer) ? item.filterText.slice(outer.length) : nameOf(item).slice(outer.length);
}

/**
 * The list of the engine at a place, changed where it stands. `recent` holds the keys of what was chosen, the last one first. `more`: rows of our
 * own for the place (chained-completion.js), which come as they are.
 */
function shapeCompletions(vscode, document, position, result, { recent = [], letters = 'first', isAlphabetical = false, brackets = true, more = [], statics = NO_STATICS, excluded = [] } = {}) {
  const items = Array.isArray(result) ? result : result?.items, text = document.getText(); if (!Array.isArray(items) || text.length > LONGEST) return result;
  const offset = document.offsetAt(position), place = completionPlace(text, offset); let end = offset; while (isWord(text[end])) end++;
  // Letters that were typed since the engine was asked stand behind the caret here. They are no part of a range: the window adds what came since
  // to each of them, and Enter left a semicolon there that belongs to the completed text. The engine tells where the word ended when it was asked.
  const last = items.reduce((found, { range }) => range?.replacing?.end.line === position.line ? Math.min(found, Math.max(offset, document.offsetAt(range.replacing.end))) : found, end);
  const line = text.indexOf('\n', end), blankBelow = new Set(), anonymous = new Map(), rest = text.slice(end, line < 0 ? text.length : line).replace(/\r$/u, ''), below = line < 0 ? '' : text.slice(line + 1).split('\n', 1)[0], kindOf = item => vscode.CompletionItemKind[item.kind], facts = place.kind === 'code' && !place.within ? codeBefore(text, place.start) : { follows: [] };
  const site = !place.within && place.kind === 'member' && creationAt(text, place.start);
  const insertion = site ? completionPlace(text, site.start) : place;
  const classOf = place.kind === 'new' || site ? anonymousClasses(text, place.start, rest, site || undefined) : undefined;
  const isInstance = place.kind === 'member' && items.some(item => OF_INSTANCE.test(item.sortText ?? '')), kept = [], seen = new Set(), outer = ['import', 'member'].includes(place.kind) ? outerOf(text, place.start) : '', isInside = item => outer !== '' && kindOf(item) === 'Module' && nameOf(item).startsWith(outer);
  for (const item of items) {
    const kind = kindOf(item), key = `${nameOf(item)}${argumentsOf(item)}#${TYPES.has(kind) ? item.detail ?? describedOf(item) : kind === 'Keyword' ? '' : item.detail ?? ''}`; if (isLeftOut(item, kind, place, isInstance, statics, excluded) || seen.has(key) || !fitsCase(isInside(item) ? nameOf(item).slice(outer.length) : nameOf(item), place.prefix, letters)) continue; seen.add(key); kept.push(item);
  }
  // Java has no word to add in a string or a comment, which Enter would write there.
  const start = document.positionAt(place.start);
  const there = new Set(kept.filter(item => kindOf(item) === 'Keyword').map(nameOf)), isImport = place.kind === 'import' && /(?:^|\n)[ \t]*import[ \t]+$/u.test(text.slice(0, place.start));
  for (const word of place.within ? [] : place.kind === 'code' ? missingKeywords({ facts, prefix: place.prefix, there }) : isImport && 'static'.startsWith(place.prefix) && !there.has('static') ? ['static'] : []) {
    // As the names of the engine: where it had none, as for a class that is not imported, `new ArrayList<Str` had `short` as its only row.
    if (!fitsCase(word, place.prefix, letters)) continue;
    const item = new vscode.CompletionItem(word, vscode.CompletionItemKind.Keyword); item.isOwn = true; item.range = { inserting: new vscode.Range(start, position), replacing: new vscode.Range(start, document.positionAt(last)) }; item.insertText = new vscode.SnippetString(word); kept.push(item);
  }
  for (const item of kept) {
    if (item.filterText) item.filterText = typedFor(item.filterText, kindOf(item));
    // In a comment the engine writes a name as it is named there. Only a tag gets its blank.
    const proposal = classOf?.(textOf(item), item);
    const own = place.within && kindOf(item) !== 'Keyword' ? undefined : completedText({ name: nameOf(item), kind: kindOf(item), text: textOf(item), place: insertion, facts, rest, isWanted: /^\d{5}8/u.test(item.sortText ?? ''), anonymous: proposal }); if (!own) continue;
    if (own.isMember && !rest.trim() && /^\s*[^\s}]/u.test(below)) blankBelow.add(item); if (own.isAnonymous) anonymous.set(item, proposal.simple);
    // JDT can include the qualifier in the replacement range as well as in its text.
    if (site && own.isAnonymous && document.offsetAt((item.range?.inserting ?? item.range)?.start ?? start) === site.start) {
      own.text = text.slice(site.start, place.start).replace(/[\\$}]/gu, sign => `\\${sign}`) + own.text;
    }
    item.insertText = new vscode.SnippetString(own.text);
    const { inserting, replacing } = item.range?.inserting ? item.range : { inserting: item.range, replacing: item.range };
    if (!inserting || inserting.start.line !== position.line || !own.swallow && !proposal && insertion.kind !== 'new') continue;
    // JDT's shared insert range can extend past the caret by the length of
    // the call, even in the middle of a name. Only Tab consumes that suffix.
    const after = document.positionAt(last + own.swallow);
    item.range = { inserting: new vscode.Range(inserting.start, last === offset ? after : position), replacing: new vscode.Range(replacing.start, after) };
  }
  for (const item of kept) if (isInside(item) || outer && TYPES.has(kindOf(item)) && item.filterText?.startsWith(outer)) shortenName(vscode, document, item, { outer, start });
  // A package goes on with a dot in code as well as in an import. A typed one takes its place (rocketbrainCompletionKeys.ts). Letters that were
  // typed since the question are part of its name, others behind the caret are not. The name of a module ends without a dot.
  if (place.kind !== 'import' && !place.within && last === offset && text[end] !== '.' && !/^\s*(?:exports|opens)\b/u.test(text.slice(text.lastIndexOf('\n', place.start - 1) + 1, place.start)))
    for (const item of kept) if (kindOf(item) === 'Module' && !/^\(module\)/u.test(item.detail ?? '') && !textOf(item).endsWith('.')) item.insertText = new vscode.SnippetString(`${textOf(item)}.`);
  if (!brackets) for (const item of kept) if (kindOf(item) === 'Method' && facts.isMember !== true) item.insertText = new vscode.SnippetString(textOf(item).replace(/\([\s\S]*$/u, ''));
  const added = new Map(more.filter(({ name }) => fitsCase(name, place.prefix, letters)).map(row => [row.item, row])); kept.push(...added.keys());
  const order = new Map(recent.slice(0, KEPT).map((key, index) => [key, index + 1])); arrangeCompletions(kept, { text, offset, place, kindOf, isAlphabetical, more: added, recent: item => order.get(keyOf(item)) });
  // The command that runs behind a completed name learns what was chosen, whether a call needs its brackets, and that a new object has empty ones.
  const isNew = item => place.kind === 'new' && !anonymous.has(item) && /[^\n]\(\)$/u.test(textOf(item)) && !textOf(item).endsWith('<$0>()');
  for (const item of kept) if (item.command?.arguments) item.command.arguments[1] = { key: keyOf(item), ...isNew(item) ? { isNew: true } : {}, ...brackets && ['Method', 'Constructor'].includes(kindOf(item)) && argumentsOf(item) ? { call: argumentsOf(item) !== '()' } : {}, ...blankBelow.has(item) ? { blankAt: position.line + 1 } : {} };
  // An anonymous class gets its methods behind the completion, before what the engine wanted to run there (anonymous-class.js).
  for (const [item, name] of anonymous) if (item.command?.arguments) item.command.arguments[0] = {
    title: 'Implement Methods', command: FILL, arguments: [item.command.arguments[0] ?? null, name, document.uri?.scheme ? document.uri.toString() : undefined]
  };
  // The engine names no classes at an empty place; the first letter asks again.
  const isIncomplete = Boolean(result.isIncomplete) || place.kind === 'code' && !place.prefix && !place.within; return Array.isArray(result) && !isIncomplete ? kept : new vscode.CompletionList(kept, isIncomplete);
}

/** The line of a documentation comment up to the name of a class or a member behind its tag, or up to a type in the brackets of such a name. */
const NAMED_IN_DOC = /@(?:link|linkplain|see|throws|exception|value|uses|provides)\s+[^\s{}()]*(?:\([^{}()]*)?$/u;
/**
 * Whether a typed sign opens no list, though the engine wants to be asked at it: a blank anywhere but behind new, the star, which only brings a
 * template of the engine that is left out, and any sign in a string or a comment. A documentation comment has tags behind @, and names behind
 * the dot and the # of a tag that takes one: the dot that ends a sentence brings nothing.
 */
function opensNoList(text, offset, sign) {
  if (!sign || text.length > LONGEST) return false; const { kind, within } = completionPlace(text, offset); if (sign === '*') return true;
  if (within === 'doc') return sign !== '@' && (sign === ' ' || !NAMED_IN_DOC.test(text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset)));
  return within !== undefined || sign === ' ' && kind !== 'new';
}

/** The keys of what was chosen with one more in front. */
const chosen = (recent, key) => [key, ...recent.filter(other => other !== key)].slice(0, KEPT);

/** Where the caret goes when a call was completed before brackets or letters that were there already: { insert?, move? }. */
function bracketsAfter(text, at, hasArguments) {
  if (text[at] === '(') return { move: text[at + 1] === ')' && !hasArguments ? 2 : 1 };
  return isWord(text[at]) ? { insert: '()', move: hasArguments ? 1 : 2 } : undefined;
}

module.exports = { completionOptions, bracketsAfter, chosen, isLeftOut, keyOf, opensNoList, shapeCompletions };
