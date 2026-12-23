'use strict';

// What IntelliJ IDEA writes behind a declaration (Settings > Editor > Inlay Hints > Code vision): its usages, its inheritors and
// its author. The wording, the places and the counting were recorded in IntelliJ IDEA 2026.3 with a class of every kind
// (docs/desktop-02940-inlay-hints.md).

const KIND = { class: 4, method: 5, field: 7, constructor: 8, enum: 9, interface: 10, function: 11, variable: 12, constant: 13, enumMember: 21 };
const TYPES = new Set([KIND.class, KIND.enum, KIND.interface]);
const JAVA = new Set([...TYPES, KIND.method, KIND.field, KIND.constructor, KIND.constant, KIND.enumMember]);
const SCRIPT = new Set([...TYPES, KIND.method, KIND.constructor, KIND.function, KIND.variable, KIND.constant]);
const MAX_DECLARATIONS = 1000;
const before = (a, b) => a.line < b.line || a.line === b.line && a.character < b.character;

// The line a declaration starts in, behind its documentation comment. Its annotations belong to it.
function startLine(lines, range) {
  let line = range.start.line, text = (lines[line] ?? '').slice(range.start.character), inside = false;
  for (; line <= range.end.line; text = lines[++line] ?? '') {
    for (;;) {
      if (inside) {
        const end = text.indexOf('*/');
        if (end < 0) break;
        text = text.slice(end + 2); inside = false;
      }
      text = text.trimStart();
      if (!text.startsWith('/*')) break;
      text = text.slice(2); inside = true;
    }
    if (!inside && text && !text.startsWith('//')) return line;
  }
  return range.start.line;
}

// TypeScript and JavaScript: functions, classes and their methods, enums; a variable only when it is exported or holds a function.
function scriptDeclaration(symbol, parent, lines) {
  if (!SCRIPT.has(symbol.kind)) return false;
  if (symbol.kind === KIND.method || symbol.kind === KIND.constructor) return parent?.kind === KIND.class;
  if (parent) return false;
  if (symbol.kind !== KIND.variable && symbol.kind !== KIND.constant) return true;
  const line = lines[symbol.range.start.line] ?? '';
  return /^\s*export\b/.test(line) || /^[^=]*=\s*(?:async\s+)?(?:function\b|(?:\([^)]*\)|[\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+)?=>)/u.test(line.slice(symbol.selectionRange.start.character));
}

// The declarations that get a hint, at most one for a line: the outermost, then the first.
function declarations(symbols, text, language) {
  const lines = text.split(/\r?\n/), taken = new Set(), found = [], java = language === 'java';
  const bodyOf = symbol => {
    for (let line = symbol.selectionRange.end.line; line <= symbol.range.end.line; line++) {
      const character = (lines[line] ?? '').indexOf('{', line === symbol.selectionRange.end.line ? symbol.selectionRange.end.character : 0);
      if (character >= 0) return { line, character };
    }
    return symbol.range.end;
  };
  const visit = (list, parent) => {
    const body = java && parent && TYPES.has(parent.kind) ? bodyOf(parent) : undefined;
    for (const symbol of list ?? []) {
      if (found.length >= MAX_DECLARATIONS) return;
      const at = symbol?.selectionRange?.start, range = symbol?.range;
      if (!at || !range?.end) continue;
      const anonymous = java && symbol.kind === KIND.class && /^new\b/.test(symbol.name);
      // The components of a record stand in its header.
      const component = symbol.kind === KIND.field && body && before(at, body);
      if ((java ? JAVA.has(symbol.kind) : scriptDeclaration(symbol, parent, lines)) && !component) {
        const line = startLine(lines, range);
        if (!taken.has(line)) {
          taken.add(line);
          found.push({ line, end: range.end.line, kind: symbol.kind, name: String(symbol.name).replace(/\(.*$/s, ''),
            position: { line: at.line, character: at.character }, head: lines.slice(line, at.line + 1).join('\n').slice(-2000),
            type: TYPES.has(symbol.kind), anonymous, owner: parent?.kind, annotation: java && parent?.kind === KIND.interface && marks(lines, parent) });
        }
      }
      // Local variables and functions inside a script's function have none.
      if (java || TYPES.has(symbol.kind)) visit(symbol.children, symbol);
    }
  };
  const marks = (source, symbol) => /@interface\b/.test(source.slice(symbol.range.start.line, symbol.selectionRange.start.line + 1).join('\n'));
  visit(symbols, undefined);
  return found.sort((a, b) => a.line - b.line);
}

const code = declaration => declaration.head.replace(/"(?:\\.|[^"\\\n])*"/g, '""').replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/.*$/gm, '');
// A method that has a body is overridden; one without is implemented, as interfaces are; classes have inheritors.
const bodiless = declaration => declaration.kind === KIND.interface || /\babstract\b/.test(code(declaration)) ||
  declaration.owner === KIND.interface && !/\b(?:default|static|private)\b/.test(code(declaration));
const inherits = (declaration, language) => language === 'java' && !declaration.anonymous && !declaration.annotation &&
  (declaration.type ? declaration.kind !== KIND.enum && !/\b(?:final|record)\b|@interface\b/.test(code(declaration)) :
    declaration.kind === KIND.method && !/\b(?:final|static|private)\b/.test(code(declaration)));
const authored = declaration => ![KIND.field, KIND.enumMember].includes(declaration.kind) && !(declaration.kind === KIND.constant && declaration.owner !== undefined);

const count = (number, one, many) => number === 1 ? `1 ${one}` : `${number} ${many}`;
function usagesText(number, script = false) {
  if (!number) return 'no usages';
  return script ? 'Show usages' : count(number, 'usage', 'usages');
}
function inheritorsText(number, declaration) {
  if (!number) return '';
  if (declaration.type && declaration.kind !== KIND.interface) return count(number, 'inheritor', 'inheritors');
  return bodiless(declaration) ? count(number, 'implementation', 'implementations') : count(number, 'override', 'overrides');
}

// Nothing in the project has to use these: a main method and its class, and what is marked as deprecated. They say nothing about
// usages when there are none.
const MAIN = /\bstatic\b[^;{}=]*\bvoid\s+main\s*\(/;
function quietWithoutUsages(declaration, text) {
  if (/@(?:java\.lang\.)?Deprecated\b/.test(code(declaration))) return true;
  if (declaration.kind === KIND.method) return declaration.name === 'main' && MAIN.test(`${code(declaration)}main(`.replace(/\bmain\s*main\(/, 'main('));
  return declaration.type && declaration.kind !== KIND.enum && MAIN.test(text.split(/\r?\n/).slice(declaration.line, declaration.end + 1).join('\n'));
}

// The words, signs, texts and comments of Java code, one after the other.
const PIECE = /\s+|\/\/[^\n]*|\/\*(?:[\s\S]*?\*\/|[\s\S]*)|"""(?:(?:\\[\s\S]|[^\\])*?"""|[\s\S]*)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|->|::|[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*|[\s\S]/yu;
/**
 * Whether a lambda or a method reference begins at a place, however long its head is: "(@Min(1) int a, // first" and more lines before
 * the arrow. Nothing is known when the text ends before that is clear.
 */
function isFunctionAt(text, offset = 0) {
  // The brackets that are open, and those of the types of a class: "Map<String, List<X>>::get".
  let depth = 0, types = 0;
  for (let at = offset; at < text.length;) {
    PIECE.lastIndex = at; const [value] = PIECE.exec(text); at += value.length;
    if (/^(?:\s|\/[/*])/u.test(value)) continue;
    if ('([{'.includes(value) && (depth || value !== '{')) depth++;
    else if (depth) { if (')]}'.includes(value)) depth--; }
    else if (value === '->' || value === '::') return true;
    else if (value === '<') types++;
    else if (value === '>') types--;
    // The names, texts and dots in front of a "::". Anything else ends what begins here.
    else if (!/^[\p{L}\p{Nl}_$"'.@]/u.test(value) && !(types > 0 && (value === ',' || value === '?' || value === '&'))) return false;
  }
  return undefined;
}

// A lambda or a method reference is no implementation, and the declaration is none of its own.
function implementations(locations, own, textOf) {
  return locations.filter(({ uri, range }) => {
    if (uri === own.uri && range.start.line === own.position.line && range.start.character === own.position.character) return false;
    const lines = textOf(uri), { line, character } = range.start;
    if (!lines) return true;
    // Most heads end on their own line; of a long one more lines are read.
    for (let count = 2; ; count *= 4) {
      const isFunction = isFunctionAt([(lines[line] ?? '').slice(character), ...lines.slice(line + 1, line + count)].join('\n'));
      if (isFunction !== undefined || line + count >= lines.length) return !isFunction;
    }
  });
}

// `git blame --porcelain`: the commits, and for every line the commit it comes from ('' where nothing is committed).
function parseBlame(output) {
  const commits = new Map(), lines = [], places = [];
  let current, id, place;
  for (const line of output.split('\n')) {
    if (line.startsWith('\t')) { lines[current - 1] = /^0+$/.test(id) ? '' : id; places[current - 1] = place; continue; }
    const head = /^([0-9a-f]{40,64}) (\d+) (\d+)/.exec(line);
    if (head) { id = head[1]; place = Number(head[2]); current = Number(head[3]); if (!commits.has(id)) commits.set(id, { id }); continue; }
    const field = /^(author|author-mail|author-time|committer-time|summary|previous|filename) (.*)$/.exec(line), commit = commits.get(id);
    if (!field || !commit) continue;
    const value = field[2].replace(/\r$/, '');
    if (field[1] === 'author-mail') commit.email = value.replace(/^<|>$/g, '');
    else if (field[1] === 'author-time') commit.time = Number(value);
    else if (field[1] === 'committer-time') commit.committed = Number(value);
    else if (field[1] === 'previous') commit.previous = { id: value.slice(0, value.indexOf(' ')), path: value.slice(value.indexOf(' ') + 1) };
    else commit[field[1]] = value;
  }
  for (const key of commits.keys()) if (/^0+$/.test(key)) commits.delete(key);
  // Where a line stood in its own commit.
  return { commits, lines: Array.from(lines, line => line ?? ''), places: Array.from(places, value => value ?? 0) };
}

// The one who wrote most of the lines, and how many others; "new *" where nothing is committed yet. Changed lines do not count.
function authorText(authors, from, to) {
  const lines = authors.slice(from, to + 1), counts = new Map();
  if (!lines.length) return '';
  for (const author of lines) if (author) counts.set(author, (counts.get(author) ?? 0) + 1);
  if (!counts.size) return 'new *';
  const [[main]] = [...counts].sort((a, b) => b[1] - a[1]);
  return counts.size > 1 ? `${main} +${counts.size - 1}` : main;
}

module.exports = { KIND, declarations, inherits, authored, usagesText, inheritorsText, quietWithoutUsages, implementations, isFunctionAt, parseBlame, authorText };
