'use strict';

const { CHECKS, problemTable } = require('./checks');
const { SEVERITIES, shownInspections, toolState } = require('./profile');

// What an inspection of a scope found (Inspect Code…), kept so that its places follow the text: the problems of each file with their
// fixes, the declarations they stand in, and the edits for a fix or for @SuppressWarnings. No part of this needs VS Code.

const ANNOTATOR = 'Annotator';
// How a tree counts the problems of a level: "3 warnings", "1 weak warning".
const LEVEL_WORDS = Object.freeze({ ERROR: ['error', 'errors'], WARNING: ['warning', 'warnings'], TODO: ['TODO', 'TODOs'], DEBUGGER_SUGGESTION: ['debugger suggestion', 'debugger suggestions'], 'WEAK WARNING': ['weak warning', 'weak warnings'],
  'SERVER PROBLEM': ['server problem', 'server problems'], GRAMMAR_ERROR: ['grammar error', 'grammar errors'], TYPO: ['typo', 'typos'], STYLE_SUGGESTION: ['style suggestion', 'style suggestions'], 'TEXT ATTRIBUTES': ['text attribute', 'text attributes'], INFO: ['info', 'info'] });
const NAMES = problemTable(), ORDER = new Map(SEVERITIES.map(([name], index) => [name, index]));

// The tool a problem of an open file comes from, as desktop/workbench/rocketbrainInspectionProblems.ts tells it.
const FAMILIES = [[/^Java$/u, 'java'], [/^(?:ts|js)$/u, 'script'], [/^(?:css|scss|less)$/u, 'css'], [/^jsonc?$/u, 'json'], [/^Rocketbrain SQL/u, 'sql'], [/^Rocketbrain$/u, 'own']];
function inspectionOf({ source, code, line }) {
  const value = typeof code === 'object' && code ? code.value : code ?? '', family = source === undefined ? /^link\./u.test(String(value)) ? 'markdown' : undefined : FAMILIES.find(([test]) => test.test(source))?.[1];
  if (!family) return undefined;
  // A problem that looks the same whatever the profile says has a word for that behind its inspection (OWN_LEVELS).
  if (family === 'sql') return NAMES[`sql:${String(value).split(':')[0]}`];
  return family === 'script' && /^\s*import\b(?!\s*\()/u.test(line ?? '') && NAMES[`import:${value}`] || NAMES[`${family}:${value}`];
}

/** The state of an inspection for a file: the first of its scopes the file is in, or everywhere else. */
function stateIn(tool, order, scopes = []) {
  if (!tool) return { on: true, level: 'ERROR' };
  const at = name => { const index = order.indexOf(name); return index < 0 ? order.length : index; };
  const own = tool.scopes.length && [...tool.scopes].sort((a, b) => at(a.name) - at(b.name) || (a.name < b.name ? -1 : 1)).find(scope => scopes.includes(scope.name));
  return own ? { on: own.on, level: own.level } : { on: tool.on && (!tool.scopes.length || tool.rest), level: tool.level };
}
/** The inspections a profile switches on and Rocketbrain has a check for. */
function wantedTools(profile, mode, { only, cleanup = false } = {}) {
  const tools = {};
  for (const row of shownInspections(mode)) {
    if (!CHECKS[row.id] || only && row.id !== only || cleanup && !row.cleanup) continue;
    const tool = { ...toolState(profile, row) }; if (only) { tool.on = true; tool.rest = true; tool.scopes = []; if (tool.level === 'INFORMATION') tool.level = row.level === 'INFORMATION' ? 'WARNING' : row.level; }
    if (tool.on) tools[row.id] = tool;
  }
  return { tools, order: only ? [] : profile.order ?? [] };
}

/** The fixes of a problem, each { fix, edits }: the first stands with the problem, the others behind it. waysIn puts them there. */
const waysOf = item => [item, ...item.more ?? []].filter(way => way.edits).map(({ fix, edits }) => ({ fix, edits }));
const waysIn = ([first, ...more]) => ({ ...first, ...more.length ? { more } : {} });

// A text that changed: the places after the change move, the ones it touches are marked.
function shifted([start, end], from, to, by) {
  if (start === end ? start < from || start === from && to > from : end <= from) return [start, end];
  if (start >= to) return [start + by, end + by];
  return undefined;
}
class InspectedFile {
  constructor(path, text) { this.path = path; this.text = text; this.problems = []; this.owners = []; }
  /** Replaces a part of the text. A problem whose own place changed keeps its line, but its fix is gone. */
  change(from, to, text) {
    const by = text.length - (to - from); if (from === to && !text) return; this.text = this.text.slice(0, from) + text + this.text.slice(to);
    const near = value => value <= from ? value : value >= to ? value + by : from;
    for (const item of this.problems) {
      const place = shifted([item.start, item.end], from, to, by); if (place) [item.start, item.end] = place; else { [item.start, item.end] = [near(item.start), Math.max(near(item.start), near(item.end))]; item.isTouched = true; }
      const moved = edits => { const now = item.isTouched ? [undefined] : edits.map(([a, b, words]) => { const at = shifted([a, b], from, to, by); return at && [...at, words]; }); return now.includes(undefined) ? undefined : now; };
      const ways = waysOf(item).map(way => ({ fix: way.fix, edits: moved(way.edits) })).filter(way => way.edits); delete item.fix; delete item.edits; delete item.more; Object.assign(item, waysIn(ways));
    }
    for (const owner of this.owners) { owner.from = near(owner.from); owner.start = near(owner.start); owner.end = near(owner.end); }
  }
  /** Follows a text that changed without anybody telling where. */
  follow(text) {
    const old = this.text; if (old === text) return; let start = 0; const most = Math.min(old.length, text.length); while (start < most && old[start] === text[start]) start++;
    let end = 0; while (end < most - start && old[old.length - 1 - end] === text[text.length - 1 - end]) end++;
    this.change(start, old.length - end, text.slice(start, text.length - end));
  }
  lines() { const starts = [0]; for (let at = this.text.indexOf('\n'); at >= 0; at = this.text.indexOf('\n', at + 1)) starts.push(at + 1); return starts; }
  place({ start, end }, starts = this.lines()) {
    const point = offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return [low + 1, offset - starts[low] + 1]; };
    const [line, column] = point(start), [endLine, endColumn] = point(end); return { line, column, endLine, endColumn };
  }
}

const isBlank = text => !/\S/u.test(text);
/** The edits for the fixes of some problems: those that would touch each other wait for another turn. A line that becomes empty goes. */
function fixEdits(file, problems) {
  const taken = [], done = [], left = [];
  for (const problem of problems) {
    if (!problem.edits) { left.push(problem); continue; }
    const own = problem.edits.map(([start, end, text]) => {
      if (text || start === end) return [start, end, text];
      const from = file.text.lastIndexOf('\n', start - 1) + 1, to = file.text.indexOf('\n', end), rest = to < 0 ? file.text.length : to + 1;
      return from < start || file.text[end - 1] !== '\n' ? isBlank(file.text.slice(from, start)) && file.text[end - 1] !== '\n' && isBlank(file.text.slice(end, rest)) ? [from, rest, ''] : [start, end, text] : [start, end, text];
    });
    // Two fixes may change the imports in the same way, or be the same change.
    const fresh = own.filter(([a, b, text]) => !taken.some(([c, d, words]) => a === c && b === d && text === words));
    if (fresh.some(([a, b]) => taken.some(([c, d]) => a === b && c === d ? false : a === b ? c < a && a < d : c === d ? a < c && c < b : a < d && c < b))) { left.push(problem); continue; }
    taken.push(...fresh); done.push(problem);
  }
  return { edits: taken.sort((a, b) => a[0] - b[0] || a[1] - b[1]), done, left };
}

/** Changes one after the other as changes of the first text: turns is a list of what fixEdits gives, each in the places of the text that the ones before it made. */
function joinedEdits(length, turns) {
  // The text now: parts of the first one by their places, and words that came.
  let parts = [{ start: 0, end: length }]; const sizeOf = part => part.text === undefined ? part.end - part.start : part.text.length;
  const cut = at => { let from = 0; for (const [index, part] of parts.entries()) { const size = sizeOf(part), own = at - from; if (own <= 0) return index; if (own < size) { parts.splice(index, 1, ...part.text === undefined ? [{ start: part.start, end: part.start + own }, { start: part.start + own, end: part.end }] : [{ text: part.text.slice(0, own) }, { text: part.text.slice(own) }]); return index + 1; } from += size; } return parts.length; };
  for (const edits of turns) for (const [start, end, text] of [...edits].reverse()) { const from = cut(start), to = Math.max(from, cut(end)); parts.splice(from, to - from, ...text ? [{ text }] : []); parts = parts.filter(part => sizeOf(part)); }
  const edits = []; let at = 0, words = ''; for (const part of [...parts, { start: length, end: length }]) { if (part.text !== undefined) { words += part.text; continue; } if (part.start > at || words) edits.push([at, part.start, words]); at = part.end; words = ''; }
  return edits;
}

// What stands in @SuppressWarnings and behind "noinspection" for an inspection where it isn't its own name (Report.java reads them).
const SUPPRESSED_AS = { Deprecation: 'deprecation', MarkedForRemoval: 'removal', UNCHECKED_WARNING: 'unchecked', RawUseOfParameterizedType: 'rawtypes', SerializableHasSerialVersionUIDField: 'serial', FallthruInSwitchStatement: 'fallthrough', FinallyBlockCannotCompleteNormally: 'finally',
  AutoCloseableResource: 'resource', ExtendsObject: 'ClassExplicitlyExtendsObject', TypeParameterExtendsObject: 'TypeParameterExplicitlyExtendsObject', EmptyInitializer: 'EmptyClassInitializer', OctalLiteral: 'OctalInteger', LongLiteralsEndingWithLowercaseL: 'LongLiteralEndingWithLowercaseL',
  SerialVersionUIDNotStaticFinal: 'SerialVersionUIDWithWrongSignature', NonSerializableWithSerialVersionUIDField: 'NonSerializableClassWithSerialVersionUID' };
const MEMBERS = { method: 'method', constructor: 'constructor', field: 'field', constant: 'constant' }, CLASSES = new Set(['class', 'interface', 'enum', 'record', 'annotation']);
/** Where a problem can be kept quiet: the member and the classes around it. */
function suppressPlaces(file, problem) {
  let member, type; for (let owner = file.owners[problem.owner]; owner; owner = file.owners[owner.up]) { if (!type && !member && MEMBERS[owner.kind]) member = owner; else if (CLASSES.has(owner.kind)) { type = owner; break; } }
  return { member, type };
}
/** The edit that puts an inspection into the @SuppressWarnings of a declaration. */
function suppressEdit(file, owner, id) {
  const name = JSON.stringify(id === 'ALL' ? 'ALL' : SUPPRESSED_AS[id] ?? id), head = file.text.slice(owner.from, owner.start), found = /@(?:java\s*\.\s*lang\s*\.\s*)?SuppressWarnings\s*\(\s*(?:value\s*=\s*)?(\{[^}]*\}|"(?:[^"\\]|\\.)*")\s*\)/u.exec(head);
  if (found) {
    const [all, value] = found, at = owner.from + found.index + all.lastIndexOf(value); if (value.includes(name)) return undefined;
    return value.startsWith('{') ? /^\{\s*\}$/u.test(value) ? [at, at + value.length, name] : (place => [place, place, `, ${name}`])(at + value.slice(0, -1).replace(/[\s,]+$/u, '').length) : [at, at + value.length, `{${value}, ${name}}`];
  }
  const line = file.text.lastIndexOf('\n', owner.from - 1) + 1, indent = /^[ \t]*/u.exec(file.text.slice(line))[0], isAlone = isBlank(file.text.slice(line, owner.from));
  return [owner.from, owner.from, `@SuppressWarnings(${name})${isAlone ? `${file.text.includes('\r\n') ? '\r\n' : '\n'}${indent}` : ' '}`];
}

/**
 * The edit that names an inspection in the documentation of a declaration, for those who want no annotation: "@noinspection" is read there
 * like @SuppressWarnings. level: the language level of the module; since 23 a line may begin with "///".
 */
function suppressTag(file, owner, id, level = 0) {
  const name = id === 'ALL' ? 'ALL' : SUPPRESSED_AS[id] ?? id, end = file.text.includes('\r\n') ? '\r\n' : '\n', line = file.text.lastIndexOf('\n', owner.from - 1) + 1, indent = /^[ \t]*/u.exec(file.text.slice(line))[0];
  const above = file.text.slice(0, owner.from).trimEnd(), isLines = level >= 23 && /(?:^|\n)[ \t]*\/\/\/[^\n]*$/u.test(above), from = above.endsWith('*/') ? above.lastIndexOf('/*') : isLines ? above.length - /(?:(?:^|\n)[ \t]*\/\/\/[^\n]*)+$/u.exec(above.slice(-20_000))[0].length : -1;
  if (from >= 0 && (isLines || above.startsWith('/**', from) && above.length > from + 4)) {
    const text = above.slice(from), found = /@noinspection\s+([\w \t,]*\w)/u.exec(text);
    if (found) return found[1].split(/[\s,]+/u).includes(name) ? undefined : (at => [at, at, `,${name}`])(from + found.index + found[0].length);
    if (isLines) return [above.length, above.length, `${end}${indent}/// @noinspection ${name}`];
    const last = above.lastIndexOf('\n') + 1; if (last > from && isBlank(above.slice(last, -2))) return [last, last, `${indent} * @noinspection ${name}${end}`];
    const place = above.slice(0, -2).trimEnd().length; return [place, place, `${end}${indent} * @noinspection ${name}`];
  }
  if (!isBlank(file.text.slice(line, owner.from))) return [owner.from, owner.from, `/** @noinspection ${name} */ `];
  return [line, line, `${indent}${level >= 23 ? `/// @noinspection ${name}` : `/** @noinspection ${name} */`}${end}`];
}

/** The edit that keeps an inspection quiet for a statement: a comment above it, or an annotation when it declares a variable. */
function suppressStatement(file, statement, id, comment = false) {
  const line = file.text.lastIndexOf('\n', statement.start - 1) + 1, indent = /^[ \t]*/u.exec(file.text.slice(line))[0], end = file.text.includes('\r\n') ? '\r\n' : '\n', isAlone = isBlank(file.text.slice(line, statement.start));
  if (statement.declares && !comment) return suppressEdit(file, { from: statement.start, start: statement.start + (/^(?:@[\w.]+\s*(?:\([^)]*\))?\s*)+/u.exec(file.text.slice(statement.start))?.[0].length ?? 0) }, id);
  const before = file.text.slice(file.text.lastIndexOf('\n', line - 2) + 1, Math.max(0, line - 1)).replace(/\r$/u, ''), [, names] = /^\s*\/\/\s*noinspection\s+([\w\s,]+)$/u.exec(before) ?? [];
  const name = SUPPRESSED_AS[id] ?? id; if (isAlone && names) return names.split(/[\s,]+/u).includes(name) ? undefined : (at => [at, at, `,${name}`])(file.text.lastIndexOf('\n', line - 2) + 1 + before.trimEnd().length);
  return isAlone ? [line, line, `${indent}//noinspection ${name}${end}`] : [statement.start, statement.start, `${end}${indent}//noinspection ${name}${end}${indent}`];
}

module.exports = { ANNOTATOR, InspectedFile, LEVEL_WORDS, ORDER, fixEdits, inspectionOf, joinedEdits, stateIn, suppressEdit, suppressPlaces, suppressStatement, suppressTag, wantedTools, waysIn, waysOf };
