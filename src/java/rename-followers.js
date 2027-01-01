'use strict';

// The names that follow the new name of a class: those of its tests, of the classes below it and of the variables of its type
// (docs/desktop-05860-rename-and-delete.md). Each kind has a window of its own, in which nothing is chosen at first.
const { javaFile, partsAround } = require('./java-syntax');
const { isName } = require('./introduce');
const { wordsOf: wordsBetween } = require('./rename-guard');
const { wordsOf } = require('./test-finder');
const { offsetAt, pointAt } = require('./usage-target');

const WORD = /^[\p{L}\p{Nl}_$]/u, UPPER = /^\p{Lu}/u, CAPITALS = /^[\p{Lu}\p{N}_$]*\p{Lu}[\p{Lu}\p{N}_$]*$/u;
/** The types of the library, and those named like them, that hold many of something. */
const COLLECTION = /(?:^Collection|List|Set|Queue|Deque|^Vector|^Stack)$/u;
/** Words before a class name that say it is no type of a variable, and those that may stand behind the name of a type without being a name. */
const NO_TYPE = new Set(['extends', 'implements', 'throws', 'new', 'super', 'permits', '&', '?']), NO_VARIABLE = new Set(['permits', 'instanceof', 'extends', 'implements', 'throws', 'super', 'when', 'default']);
const MOST_BELOW = 500, MOST_ROWS = 300, AROUND = 40;

const lowered = words => words.map((word, index) => index ? word : word.toLowerCase()).join('');
const manyOf = word => /(?:s|x|z|ch|sh)$/iu.test(word) ? `${word}es` : /[^aeiou]y$/iu.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
/** The words of a name in capital letters, as those of a constant. */
const constantOf = name => wordsOf(name).filter(word => !/^[_$]+$/u.test(word)).join('_').toUpperCase();

/**
 * The new name for one that holds the name of the class. All words of the class have to stand in it beside each other; undefined when they do not.
 * isMany: the name of several, which may end with the plural of the class.
 */
function nameAfter(name, old, next, { isMany = false } = {}) {
  if (CAPITALS.test(name) && !CAPITALS.test(old) || CAPITALS.test(name) && name.includes('_')) {
    const from = constantOf(old), to = constantOf(next), many = isMany && name.endsWith(manyOf(from).toUpperCase()) && manyOf(from).toUpperCase();
    if (many && /(?:^|[_$])$/u.test(name.slice(0, -many.length))) return name.slice(0, -many.length) + manyOf(to).toUpperCase();
    const at = `_${name}_`.search(new RegExp(`(?<=[_$])${from.replaceAll('$', '\\$')}(?=[_$\\d])`, 'u')) - 1; return at < 0 ? undefined : name.slice(0, at) + to + name.slice(at + from.length);
  }
  const own = wordsOf(name), words = wordsOf(old), plural = isMany ? wordsOf(manyOf(old)) : undefined;
  const fits = (wanted, from) => from + wanted.length <= own.length && wanted.every((word, index) => { const mine = own[from + index]; return index || from ? mine === word : mine.toLowerCase() === word.toLowerCase(); });
  // The words "Boxs" and "Boxes" both mean several.
  const manyWays = plural ? [plural, wordsOf(`${old}s`)] : [];
  for (let from = 0; from < own.length; from++) {
    const isLow = from === 0 && !UPPER.test(own[0]), written = text => isLow ? lowered(wordsOf(text)) : text, before = own.slice(0, from).join('');
    const many = manyWays.find(way => fits(way, from) && from + way.length === own.length); if (many) return before + written(manyOf(next));
    if (fits(words, from)) return before + written(next) + own.slice(from + words.length).join('');
  }
  return undefined;
}

/** The variables of a text whose type is the class, an array of it or a collection of it. places: where the text names the class. */
function variablesIn(text, places, old) {
  const { parts, tokens } = javaFile(text), indexes = new Map(tokens.map((token, index) => [token.start, index])), value = index => tokens[index]?.value, found = new Map();
  const isWord = index => WORD.test(value(index) ?? '') && !NO_VARIABLE.has(value(index));
  const qualified = index => { let at = index; while (value(at - 1) === '.' && WORD.test(value(at - 2) ?? '')) at -= 2; return at; };
  const fields = parts.filter(node => node.type === 'field'), parameters = new Set(parts.filter(node => node.type === 'method').flatMap(node => node.parameters.map(item => item.name?.[0])));
  const typeName = node => { let up = node.parent; while (up && up.type !== 'type') up = up.parent; return up ? text.slice(...up.name) : ''; };
  const add = (index, about) => { const { start, end } = tokens[index]; found.set(start, { ...about, name: text.slice(start, end), start, end }); };
  for (const place of places) {
    const at = indexes.get(place); if (at === undefined || value(at) !== old) continue;
    let left = qualified(at), right = at + 1, isMany = false;
    const skip = () => { if (value(right) !== '<') return; let open = 0; do { if (value(right) === '<') open++; else if (value(right) === '>') open--; right++; } while (open > 0 && right < tokens.length); };
    skip();
    if (value(left - 1) === '<' && value(right) === '>' && COLLECTION.test(value(left - 2) ?? '')) { left = qualified(left - 2); right++; isMany = true; }
    while (value(right) === '[' && value(right + 1) === ']') { right += 2; isMany = true; }
    if (value(right) === '...') { right++; isMany = true; }
    if (NO_TYPE.has(value(left - 1)) || !isWord(right) || value(right + 1) === '(') continue;
    const { start } = tokens[right], field = fields.find(node => node.names.some(range => range[0] === start));
    if (field) { for (const [first] of field.names) if (indexes.has(first)) add(indexes.get(first), { kind: 'field', owner: typeName(field), isMany }); continue; }
    // The names in the round brackets behind the name of a record are its fields.
    const record = parts.find(node => node.type === 'type' && node.word === 'record' && node.name[1] <= start && start < node.body.start);
    if (record) { add(right, { kind: 'field', owner: text.slice(...record.name), isMany }); continue; }
    const isParameter = parameters.has(start) || lambdaAt(right);
    add(right, { kind: isParameter ? 'parameter' : 'local variable', owner: '', isMany }); if (isParameter) continue;
    // Shelf one = first(), two;
    for (let next = right + 1, open = 0; next < tokens.length && !(open === 0 && [';', ':', ')', '->', '}'].includes(value(next))); next++) {
      if (['(', '[', '{'].includes(value(next))) open++; else if ([')', ']', '}'].includes(value(next))) open--;
      else if (open === 0 && value(next) === ',' && isWord(next + 1) && ['=', ',', ';', '['].includes(value(next + 2))) add(next + 1, { kind: 'local variable', owner: '', isMany });
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
  /** Whether a name stands in the brackets of a lambda: (Shelf one, Shelf two) -> … */
  function lambdaAt(index) {
    let at = index, open = 0; for (; at < tokens.length; at++) { if (value(at) === '(') open++; else if (value(at) === ')' && open-- === 0) break; else if ([';', '{', '}'].includes(value(at))) return false; }
    return value(at + 1) === '->';
  }
}

/**
 * Whether a variable or a field with a new name would meet another one with it in a method: the engine changes the name all the same, and then the code
 * doesn't build or means the other one. places: where the new name comes to stand in the text. planned: the words that other new names put at places of it.
 */
function isMet(text, places, next, planned = new Map()) {
  const { parts, tokens } = javaFile(text), own = new Set(places), value = index => tokens[index]?.value;
  // this.crate, Room::crate and crate() are no uses of a name by itself.
  const isBare = index => value(index - 1) !== '.' && value(index - 1) !== '::' && !(value(index - 1) === ':' && value(index - 2) === ':') && value(index + 1) !== '(';
  const methods = new Set(tokens.flatMap((token, index) => own.has(token.start) && isBare(index) ? [partsAround(parts, token.start).find(node => node.type === 'method')] : [])); methods.delete(undefined);
  return methods.size > 0 && tokens.some((token, index) => !own.has(token.start) && (planned.get(token.start) ?? token.value) === next && isBare(index) && [...methods].some(node => node.start <= token.start && token.end <= node.end));
}
/** Whether the class around a field has another one with the new name, or the file another class with it. */
function isBeside(text, { start, word }, next, planned) {
  const { parts } = javaFile(text), isOther = ([from, to]) => from !== start && (planned.get(from) ?? text.slice(from, to)) === next;
  if (word === 'field') return partsAround(parts, start).find(node => node.type === 'class-body')?.members.some(node => node.type === 'field' && node.names.some(isOther)) ?? false;
  return !['parameter', 'local variable'].includes(word) && parts.some(node => node.type === 'type' && isOther(node.name));
}

const inOrder = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : a.start - b.start;
/** The part of a file around a name, for the preview below the table. */
function excerpt(text, { start, end }) {
  let from = start, to = end; for (let line = 0; line <= AROUND && from > 0; line++) from = text.lastIndexOf('\n', from - 1); from = from <= 0 ? 0 : from + 1;
  for (let line = 0; line <= AROUND && to >= 0 && to < text.length; line++) { const next = text.indexOf('\n', to + (line ? 1 : 0)); to = next < 0 ? text.length : next; }
  return { first: pointAt(text, from).line + 1, text: text.slice(from, to), start: start - from, end: end - from };
}

const KINDS = {
  tests: { title: 'Rename Tests', label: 'Rename tests with the following names to:', head: 'Test name' },
  inheritors: { title: 'Rename Inheritors', label: 'Rename inheritors with the following names to:', head: 'Inheritor name' },
  variables: { title: 'Rename Variables', label: 'Rename variables with the following names to:', head: 'Variable name' }
};

/**
 * request: asks the Java engine. read(uri): the text of a file. ask: shows a window. finder: the tests of a class (test-finder.js). isOwn(uri): whether a file belongs to the project.
 * exists(uri): whether a file is there. patiently(title, work): long work that can be stopped. accept(unsure): what Lombok leaves unclear. tell(title, text): asks whether to go on without some names.
 */
function createRenameFollowers({ request, read, ask, finder, isOwn, exists, patiently, accept, tell }) {
  async function testsOf({ old, next, packageName, uri }) {
    const found = await finder.testsOf(old, packageName).catch(() => []);
    return Promise.all(found.map(async item => { const text = await read(item.uri.toString()), start = offsetAt(text, item.at); return { uri: item.uri.toString(), text, start, end: start + item.name.length, name: item.name, word: item.kind === 'interface' ? 'interface' : 'class', shown: [item.package, item.path ?? item.name].filter(Boolean).join('.'), next: nameAfter(item.name, old, next) }; }))
      .then(rows => rows.filter(row => isOwn(row.uri) && !(row.uri === uri && row.name === old)));
  }
  async function inheritorsOf({ old, next, uri, position }, token) {
    const top = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri }, position }), queue = [...top ?? []], seen = new Set(queue.map(item => item.uri + item.name)), rows = [];
    for (let asked = 0; queue.length && asked < MOST_BELOW && !token?.isCancellationRequested; asked++) {
      for (const item of await request('typeHierarchy/subtypes', { item: queue.shift() }) ?? []) {
        const key = item.uri + item.name + JSON.stringify(item.selectionRange); if (seen.has(key)) continue; seen.add(key); queue.push(item); if (!isOwn(item.uri)) continue;
        const text = await read(item.uri), at = offsetAt(text, item.selectionRange.start), name = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*/u.exec(text.slice(at))?.[0], node = name && javaFile(text).parts.find(part => part.type === 'type' && part.name[0] === at);
        if (node) rows.push({ uri: item.uri, text, start: at, end: at + name.length, name, word: node.word === '@interface' ? 'annotation' : node.word, shown: fullName(text, node), next: nameAfter(name, old, next) });
      }
    }
    return rows;
  }
  async function variablesOf({ old, next, places }) {
    const rows = [];
    for (const [uri, starts] of places) {
      if (!isOwn(uri) || !/\.java$/iu.test(uri)) continue; const text = await read(uri);
      for (const item of variablesIn(text, starts, old)) rows.push({ uri, text, start: item.start, end: item.end, name: item.name, word: item.kind, shown: item.owner ? `${item.owner}.${item.name}` : item.name, next: nameAfter(item.name, old, next, item) });
    }
    return rows;
  }
  /** One window. The answer: the chosen rows with their new names. */
  async function choose(kind, rows) {
    const { title, label, head } = KINDS[kind], shown = rows.slice(0, MOST_ROWS);
    const answer = await ask({ title, width: 750, height: 525, ok: 'OK', focus: 'names', help: false, items: [{ kind: 'label', text: label }, { kind: 'renames', id: 'names', head, height: 156,
      rows: shown.map((row, index) => ({ id: String(index), word: row.word, name: row.shown, next: row.next, file: fileName(row.uri), ...excerpt(row.text, row) })) }] },
    values => { const wrong = values.names.find(item => !isName(item.next)); return wrong ? { error: wrong.next ? `'${wrong.next}' can't be a name in Java.` : 'A name is missing.', block: true } : {}; });
    return (answer?.values.names ?? []).map(({ id, next }) => ({ ...shown[Number(id)], next })).filter(row => row.next !== row.name);
  }

  /**
   * target: { uri, position, old, next, packageName, places } with places as [uri, starts][], where the class is named in code. checks: the kinds that are looked for.
   * Answers { edits: Map of uri to { range, newText }[], moves: { oldUri, newUri }[], declared: Set of uri, rows }; undefined when everything was stopped.
   */
  async function follow(target, checks) {
    const nothing = { edits: new Map(), moves: [], declared: new Set(), rows: [] }, kinds = Object.keys(KINDS).filter(kind => checks.includes(kind)); if (!kinds.length) return nothing;
    const lists = await patiently('Looking for names that follow the class', async token => {
      const out = {}, looks = { tests: testsOf, inheritors: inheritorsOf, variables: variablesOf };
      // Without an answer about one of them the class gets its name all the same.
      for (const kind of kinds) out[kind] = (await looks[kind](target, token).catch(() => [])).filter(row => row.next && row.next !== row.name).sort(inOrder);
      return out;
    });
    if (!lists) return undefined;
    // A test may stand below the class as well. It is asked about once.
    const taken = new Set(), chosen = [];
    for (const kind of kinds) { const rows = lists[kind].filter(row => !taken.has(`${row.uri} ${row.start}`)); for (const row of rows) taken.add(`${row.uri} ${row.start}`); if (rows.length) chosen.push(...await choose(kind, rows)); }
    if (!chosen.length) return nothing;
    const plan = await patiently(`Renaming ${chosen.length === 1 ? `'${chosen[0].name}'` : `${chosen.length} names`}`, token => planOf(chosen, token)); if (!plan) return undefined;
    if (plan.left.length && !await tell('Names That Stay', `${plan.left.length === 1 ? 'This name' : 'These names'} cannot be changed:\n\n${plan.left.slice(0, 8).map(({ row, reason }) => `${row.word} ${row.shown}: ${reason}`).join('\n')}${plan.left.length > 8 ? `\nand ${plan.left.length - 8} more` : ''}\n\nRename the rest?`)) return undefined;
    return await accept(plan.unsure) ? plan : undefined;
  }
  async function planOf(chosen, token) {
    const plan = { edits: new Map(), moves: [], declared: new Set(), rows: [], left: [], unsure: [] }, { engineEdits } = require('../project-files');
    for (const row of chosen) {
      if (token?.isCancellationRequested) return undefined;
      try {
        const answer = await request('textDocument/rename', { textDocument: { uri: row.uri }, position: pointAt(row.text, row.start), newName: row.next }), { texts, renames } = engineEdits(answer);
        if (!texts.size) throw Error('the Java engine has no answer for it');
        for (const { oldUri, newUri } of renames) if (oldUri.toLowerCase() !== newUri.toLowerCase() && (await exists(newUri) || plan.moves.some(other => other.newUri.toLowerCase() === newUri.toLowerCase()))) throw Error(`'${fileName(newUri)}' is already there`);
        const own = await inWords(texts, read); if (row.word === 'field') await withoutAccessors(own, row, read); const clash = [...own].some(([uri, edits]) => (plan.edits.get(uri) ?? []).some(one => edits.some(edit => isOver(one.range, edit.range) && !isSame(one, edit)))); if (clash) throw Error('another new name changes the same place');
        const isVariable = ['field', 'parameter', 'local variable'].includes(row.word);
        for (const [uri, edits] of own) {
          if (!/\.java$/iu.test(uri)) continue; const text = await read(uri), planned = new Map((plan.edits.get(uri) ?? []).map(edit => [offsetAt(text, edit.range.start), edit.newText]));
          if (uri === row.uri && isBeside(text, row, row.next, planned)) throw Error(`there is already ${row.word === 'field' ? 'a field' : 'a class'} '${row.next}'`);
          if (isVariable && isMet(text, edits.filter(edit => edit.newText === row.next).map(edit => offsetAt(text, edit.range.start)), row.next, planned)) throw Error(`a method that uses it has another '${row.next}'`);
        }
        for (const [uri, edits] of own) { const list = plan.edits.get(uri) ?? []; plan.edits.set(uri, [...list, ...edits.filter(edit => !list.some(one => isSame(one, edit)))]); }
        plan.moves.push(...renames); plan.declared.add(row.uri); plan.rows.push(row); plan.unsure.push(...answer?.lombok?.unsure ?? []);
      } catch (error) { plan.left.push({ row, reason: String(error.message).replace(/\.\s*$/u, '') }); }
    }
    return plan;
  }
  return { follow };
}

const fileName = uri => decodeURIComponent(uri.split('/').at(-1));
const before = (a, b) => a.line - b.line || a.character - b.character, isOver = (a, b) => before(a.start, b.end) < 0 && before(b.start, a.end) < 0, isSame = (a, b) => a.newText === b.newText && !before(a.range.start, b.range.start) && !before(a.range.end, b.range.end);
/** The name of a class with its package and the classes around it. */
function fullName(text, node) {
  const names = []; for (let at = node; at; at = at.parent) if (at.type === 'type') names.unshift(text.slice(...at.name));
  return [/^[ \t]*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/mu.exec(text)?.[1].replace(/\s+/gu, ''), ...names].filter(Boolean).join('.');
}
/** The engine changes the getter and the setter with a field. Those that somebody wrote stay; those that Lombok makes have to follow. */
async function withoutAccessors(own, { text, start, name }, read) {
  const body = partsAround(javaFile(text).parts, start).find(node => node.type === 'class-body'), written = new Set((body?.members ?? []).filter(node => node.type === 'method' && node.name).map(node => text.slice(...node.name))); written.delete(name); if (!written.size) return;
  for (const [uri, edits] of own) { const before = await read(uri), kept = edits.filter(({ range }) => !written.has(before.slice(offsetAt(before, range.start), offsetAt(before, range.end)))); if (kept.length) own.set(uri, kept); else own.delete(uri); }
}
/** The engine gives one large piece from the first change of a file to the last; here each word is an edit of its own. */
async function inWords(texts, read) {
  const out = new Map();
  for (const [uri, edits] of texts) {
    const text = await read(uri), eol = text.includes('\r\n') ? '\r\n' : '\n';
    out.set(uri, edits.flatMap(edit => {
      const one = { start: offsetAt(text, edit.range.start), end: offsetAt(text, edit.range.end), text: edit.newText.replace(/\r\n|\r|\n/gu, eol) }; if (!/\s/u.test(text.slice(one.start, one.end))) return [edit];
      const words = wordsBetween(text, one); if (!words) throw Error('it changes more than names');
      return words.map(part => ({ range: { start: pointAt(text, part.start), end: pointAt(text, part.end) }, newText: part.text }));
    }));
  }
  return out;
}

module.exports = { createRenameFollowers, excerpt, isMet, nameAfter, variablesIn };
