'use strict';

// What stands around a place of a Java file: which kind of code can be written there, and which variables are seen from it.
// Only the code before the place has to be readable, since the rest may still be missing while one types. Fields are read from
// the whole file.

const { classAt, source } = require('../java/class-members');
const { partsAround } = require('../java/java-syntax');

const WORD = /^[\p{L}\p{Nl}_$]/u;
const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double']);
const KEYWORDS = new Set(('abstract assert break case catch class continue default do else enum extends final finally for goto if implements import instanceof interface '
  + 'native new package private protected public return static strictfp super switch synchronized this throw throws transient try void volatile while true false null').split(' '));
const MODIFIERS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed']);
const TYPE_WORDS = new Set(['class', 'interface', 'enum', 'record']);
const CODE = new Set(['method', 'initializer', 'lambda', 'block', 'switch']);
const OPENING = { __proto__: null, ')': '(', ']': '[', '}': '{' };
const isName = token => token && WORD.test(token.value) && !KEYWORDS.has(token.value) && !PRIMITIVES.has(token.value);

const tidy = text => text.replace(/\s+/gu, ' ').replace(/\s*([<>[\].?&])\s*/gu, (_, sign) => sign === '&' ? ' & ' : sign === '?' ? '?' : sign).replace(/\s*,\s*/gu, ', ').replace(/\?(extends|super)\b/gu, '? $1').trim();

/** What a loop over a value gives: the part of an array, or what stands between the brackets of a collection. */
function componentOf(type) {
  if (type.endsWith('[]')) return type.slice(0, -2);
  const [first] = argumentsOf(type); return first ? bare(first) : undefined;
}
/** "? extends Shape" stands for Shape, "? super Shape" and "?" for anything. */
const bare = type => /^\?\s*extends\s+/u.test(type) ? type.replace(/^\?\s*extends\s+/u, '') : type.startsWith('?') ? 'Object' : type;
/** The types between the brackets: "String" and "List<Integer>" of "Map<String, List<Integer>>". */
function argumentsOf(type) {
  const from = type.indexOf('<'); if (from < 0 || !type.endsWith('>')) return [];
  const found = []; let depth = 0, start = from + 1;
  for (let at = from + 1; at < type.length; at++) { const sign = type[at]; if (sign === '<') depth++; else if (sign === ',' && !depth || at === type.length - 1) { found.push(type.slice(start, at).trim()); start = at + 1; } else if (sign === '>') depth--; }
  return found.filter(Boolean);
}

/** The token behind a type, or nothing when there is none at a place. */
function afterType(tokens, at, until = tokens.length) {
  const first = tokens[at]; if (at >= until || !first || !(PRIMITIVES.has(first.value) || isName(first))) return undefined;
  let next = at + 1;
  const generics = () => {
    if (tokens[next]?.value !== '<') return true;
    let depth = 0;
    for (; next < until; next++) {
      const { value } = tokens[next];
      if (value === '<') depth++; else if (/^>+$/u.test(value)) { depth -= value.length; if (depth <= 0) { next++; return depth === 0; } } else if (!WORD.test(value) && !['.', ',', '?', '&', '[', ']', '@'].includes(value)) return false;
    }
    return false;
  };
  if (!generics()) return undefined;
  while (next + 1 < until && tokens[next].value === '.' && isName(tokens[next + 1])) { next += 2; if (!generics()) return undefined; }
  while (next + 1 < until && tokens[next].value === '[' && tokens[next + 1].value === ']') next += 2;
  return next;
}
/** The words before a declaration that aren't its type: annotations and modifiers. */
function afterWords(tokens, at, until) {
  for (;;) {
    if (tokens[at]?.value === '@' && tokens[at + 1]?.value !== 'interface') {
      at += 2; while (tokens[at]?.value === '.') at += 2;
      if (tokens[at]?.value === '(') { let depth = 0; do { if (tokens[at].value === '(') depth++; else if (tokens[at].value === ')') depth--; at++; } while (depth && at < until); }
    } else if (MODIFIERS.has(tokens[at]?.value)) at++;
    else return at;
  }
}

class Walk {
  constructor(text, tokens, offset) {
    this.text = text; this.tokens = tokens.filter(token => token.end <= offset); this.offset = offset;
    this.frames = [{ kind: 'file', vars: [] }];
    for (let at = 0; at < this.tokens.length; at++) this.read(at);
  }
  get top() { return this.frames.at(-1); }
  value(at) { return this.tokens[at]?.value; }
  type(from, to) { return tidy(this.text.slice(this.tokens[from].start, this.tokens[to - 1].end)); }

  /** The variables a piece of code declares: "int a = 1, b", or one parameter. */
  declared(from, to) {
    const { tokens } = this, at = afterWords(tokens, from, to), behind = afterType(tokens, at, to); if (behind === undefined) return [];
    const isMany = tokens[behind]?.value === '...', name = behind + (isMany ? 1 : 0);
    if (name >= to || !isName(tokens[name]) || !['=', ',', ':', ';', '[', undefined].includes(name + 1 < to ? tokens[name + 1].value : undefined)) return [];
    const type = this.type(at, behind) + (isMany ? '[]' : ''), found = []; let depth = 0;
    for (let index = name; index < to; index++) {
      const { value } = tokens[index];
      if (index === name || !depth && tokens[index - 1].value === ',' && isName(tokens[index])) {
        let dims = ''; for (let next = index + 1; tokens[next]?.value === '[' && tokens[next + 1]?.value === ']'; next += 2) dims += '[]';
        found.push({ name: value, type: type === 'var' ? this.valueType(index + 1, to) : type + dims, kind: 'local' });
      }
      if ('({['.includes(value) || value === '<') depth++; else if (')}]'.includes(value) || /^>+$/u.test(value)) depth = Math.max(0, depth - value.length);
    }
    return found;
  }
  /** What "var" stands for, as far as the value tells it without knowing other classes. */
  valueType(from, to) {
    const { tokens } = this; if (tokens[from]?.value !== '=') return '';
    const at = from + 1, first = tokens[at]; if (at >= to || !first) return '';
    if (first.value === 'new') { const behind = afterType(tokens, at + 1, to); if (behind === undefined) return ''; let type = this.type(at + 1, behind); if (tokens[behind]?.value === '[') { type += '[]'; } return type.replace(/<>$/u, ''); }
    if (first.value === '(' && tokens[at + 1]) { const behind = afterType(tokens, at + 1, to); if (behind !== undefined && tokens[behind]?.value === ')' && tokens[behind + 1]) return this.type(at + 1, behind); }
    if (at + 1 < to && tokens[at + 1].value !== ';') return '';
    if (first.value.startsWith('"')) return 'String'; if (first.value.startsWith("'")) return 'char';
    if (/^\d/u.test(first.value)) return /l$/iu.test(first.value) ? 'long' : /^0x/iu.test(first.value) ? 'int' : /f$/iu.test(first.value) ? 'float' : /[.ed]/iu.test(first.value) ? 'double' : 'int';
    if (first.value === 'true' || first.value === 'false') return 'boolean';
    return isName(first) ? this.variable(first.value)?.type ?? '' : '';
  }
  parameters(open, close) {
    const found = []; let depth = 0, from = open + 1;
    for (let at = open + 1; at <= close; at++) {
      const value = this.value(at);
      if (at === close || value === ',' && !depth) { if (at > from) { const some = this.declared(from, at); if (some.length) found.push(...some); else if (at === from + 1 && isName(this.tokens[from])) found.push({ name: this.value(from), type: '', kind: 'local' }); } from = at + 1; }
      else if ('({['.includes(value) || value === '<') depth++; else if (')}]'.includes(value) || /^>+$/u.test(value)) depth -= value.length;
    }
    return found;
  }
  /** A variable declared in the code around, the nearest one first. */
  variable(name) { for (const frame of [...this.frames].reverse()) { const found = [...frame.params ?? [], ...frame.extra ?? [], ...frame.vars].findLast(item => item.name === name); if (found) return found; } return undefined; }

  /** A statement, a member or an element begins behind this token. */
  fresh(frame) { frame.head = undefined; frame.extra = undefined; frame.given = undefined; }
  read(at) {
    const { tokens } = this, { value } = tokens[at], { top } = this;
    if (top.head === undefined) top.head = at;
    if (value === '(') {
      const before = this.value(at - 1), isMember = top.kind === 'class' || top.kind === 'file';
      const of = isMember ? this.value(at - 2) === '@' || this.value(at - 2) === '.' ? 'args' : 'params' : ['for', 'catch', 'try', 'if', 'while', 'switch', 'synchronized'].includes(before) ? before : 'args';
      this.frames.push({ kind: 'paren', of, vars: [], open: at }); return;
    }
    if (value === '[') { this.frames.push({ kind: 'bracket', vars: [], open: at }); return; }
    if (value === '{') { this.open(at); return; }
    if (value === ')' || value === ']' || value === '}') { this.close(at); return; }
    if (value === ';') {
      const isHead = top.kind === 'paren' && ['for', 'try'].includes(top.of);
      if (!isHead) while (['paren', 'bracket', 'array'].includes(this.top.kind)) this.frames.pop();
      const frame = this.top; if (isHead || CODE.has(frame.kind)) frame.vars.push(...this.declared(frame.head ?? at, at));
      frame.ended = frame.after; frame.after = undefined; frame.waiting = undefined; this.fresh(frame); return;
    }
    if (value === ',') { if (top.kind === 'paren') { top.extra = undefined; top.part = at + 1; } return; }
    if (value === '->') { this.arrow(at); return; }
    if (value === ':') {
      const head = this.value(top.head);
      if (top.kind === 'switch' && (head === 'case' || head === 'default') || CODE.has(top.kind) && top.head === at - 1 && isName(tokens[at - 1])) this.fresh(top);
      else if (top.kind === 'paren' && top.of === 'for') { const each = this.declared(top.head, at); if (each.length) { top.vars.push(...each); top.each = at; } }
      return;
    }
    if (['else', 'do'].includes(value) && top.head === at) { top.after = value; this.fresh(top); return; }
    if (value !== 'instanceof' && isName(tokens[at]) && top.pattern !== undefined) {
      const behind = afterType(tokens, top.pattern, at);
      if (behind === at) { (top.kind === 'paren' && ['if', 'while'].includes(top.of) ? top.vars : (top.extra ??= [])).push({ name: value, type: this.type(top.pattern, at), kind: 'local' }); top.pattern = undefined; }
      return;
    }
    if (value === 'instanceof') { top.pattern = afterWords(tokens, at + 1, tokens.length); return; }
    if (top.pattern !== undefined && !['.', '<', '>', ',', '?', '[', ']'].includes(value) && !PRIMITIVES.has(value)) top.pattern = undefined;
  }
  arrow(at) {
    const { top, tokens } = this;
    if (top.kind === 'switch' && ['case', 'default'].includes(this.value(top.head))) { top.extra = undefined; top.head = undefined; top.isArrow = true; return; }
    const made = this.value(at - 1) === ')' && top.last ? this.parameters(top.last.open, at - 1) : isName(tokens[at - 1]) ? [{ name: this.value(at - 1), type: '', kind: 'local' }] : [];
    top.lambda = made; top.extra = [...top.extra ?? [], ...made]; top.part = at + 1;
  }
  open(at) {
    // The words of the statement before the brace. Between the rows of a table and between brackets nobody reads them, and a long table is one statement.
    const { top } = this, before = this.value(at - 1), head = top.head ?? at, words = ['array', 'paren', 'bracket'].includes(top.kind) ? [] : this.tokens.slice(head, at).map(token => token.value), frame = { vars: [], open: at };
    const typeAt = words.findIndex((word, index) => TYPE_WORDS.has(word) && words[index - 1] !== '.' && isName(this.tokens[head + index + 1])), isNew = before === ')' && top.last && this.isNew(top.last.open);
    if (['file', 'class'].includes(top.kind) || CODE.has(top.kind)) {
      if (typeAt >= 0 && !isNew && (typeAt === 0 || words.slice(0, typeAt).every((word, index) => MODIFIERS.has(word) || word === '@' || words.slice(0, typeAt).includes('@') || ['non', '-'].includes(word) || index < 0))) Object.assign(frame, { kind: 'class', name: words[typeAt + 1], word: words[typeAt] });
    }
    if (frame.kind) { /* a type */ }
    else if (before === '->') Object.assign(frame, { kind: 'lambda', vars: [...top.lambda ?? []] });
    else if (isNew) Object.assign(frame, { kind: 'class', name: '', word: 'class' });
    else if (top.waiting === 'switch') frame.kind = 'switch';
    else if (['=', ']', ','].includes(before) || top.kind === 'array' || ['paren', 'bracket'].includes(top.kind)) frame.kind = 'array';
    else if (top.kind === 'class' || top.kind === 'file') {
      if (top.given) Object.assign(frame, { kind: 'method', params: top.given, ...this.signature(head, top.givenOpen) });
      else if (top.word === 'record' && words.at(-1) === top.name) Object.assign(frame, { kind: 'method', params: [], name: top.name, returns: '', isStatic: false });
      else if (!words.length || words.length === 1 && words[0] === 'static') Object.assign(frame, { kind: 'initializer', isStatic: words[0] === 'static' });
      else Object.assign(frame, { kind: 'class', name: '', word: 'class' });
    } else Object.assign(frame, { kind: 'block', vars: [...top.pending ?? []], of: top.after ?? (words[0] && !isName(this.tokens[head]) ? words[0] : undefined) });
    top.given = undefined; top.pending = undefined; top.waiting = undefined;
    this.frames.push(frame);
  }
  isNew(open) { let at = open - 1; if (/^>+$/u.test(this.value(at) ?? '')) { let depth = 0; do { const value = this.value(at); if (/^>+$/u.test(value)) depth += value.length; else if (value === '<') depth--; at--; } while (depth > 0 && at > 0); } while (isName(this.tokens[at]) && this.value(at - 1) === '.') at -= 2; return isName(this.tokens[at]) && this.value(at - 1) === 'new'; }
  signature(head, open) {
    const name = open - 1; let at = afterWords(this.tokens, head, open);
    if (this.value(at) === '<') { let depth = 0; do { const value = this.value(at); if (value === '<') depth++; else if (/^>+$/u.test(value)) depth -= value.length; at++; } while (depth > 0 && at < open); }
    const words = this.tokens.slice(head, at).map(token => token.value);
    return { name: this.value(name) ?? '', returns: at < name ? this.type(at, name) : '', isStatic: words.includes('static') };
  }
  close(at) {
    const opening = OPENING[this.value(at)], kinds = opening === '(' ? ['paren'] : opening === '[' ? ['bracket'] : ['class', 'method', 'initializer', 'lambda', 'block', 'switch', 'array'];
    let index = this.frames.length - 1; while (index > 0 && !kinds.includes(this.frames[index].kind)) index--;
    if (index <= 0) return;
    const closed = this.frames[index]; this.frames.length = index; const { top } = this;
    if (closed.kind === 'paren') {
      top.last = { open: closed.open, close: at };
      if (closed.of === 'params') { top.given = this.parameters(closed.open, at); top.givenOpen = closed.open; return; }
      if (closed.of === 'for' || closed.of === 'try' || closed.of === 'catch') { const from = closed.head ?? at; if (closed.each && !closed.vars.at(-1)?.type && at === closed.each + 2) { const list = this.variable(this.value(at - 1))?.type; if (list && closed.vars.length) closed.vars.at(-1).type = componentOf(list) ?? ''; }
        closed.vars.push(...closed.each ? [] : closed.of === 'catch' ? this.caught(from, at) : this.declared(from, at)); }
      if (['for', 'catch', 'try', 'if', 'while'].includes(closed.of)) { top.pending = closed.vars; top.after = closed.of; this.fresh(top); top.pending = closed.vars; top.extra = closed.vars; }
      else if (['switch', 'synchronized'].includes(closed.of)) top.waiting = closed.of;
      return;
    }
    if (closed.kind === 'bracket' || closed.kind === 'array' || closed.kind === 'lambda' || closed.kind === 'class' && !closed.name && CODE.has(top.kind)) return;
    if (closed.kind === 'switch' && this.value(top.head) !== 'switch') return;
    top.ended = closed.kind === 'block' ? closed.of : undefined; top.after = undefined; this.fresh(top); top.endedAt = at;
  }
  // "catch (IOException | SQLException e)"
  caught(from, to) { const name = this.tokens[to - 1], at = afterWords(this.tokens, from, to); if (!isName(name) || to - 1 <= at) return []; const type = this.type(at, to - 1); return [{ name: name.value, type: type.includes('|') ? 'Exception' : type, kind: 'local' }]; }
}

/** Whether a place stands in a comment or in a text. */
function hiddenPlace(text, tokens, offset) {
  const inside = tokens.find(token => token.start < offset && offset < token.end || token.end === offset && /^["']/u.test(token.value) && (token.value.length === 1 || !token.value.endsWith(token.value[0])));
  if (inside) return /^["']/u.test(inside.value) ? 'string' : 'word';
  const before = tokens.findLast(token => token.end <= offset), gap = text.slice(before?.end ?? 0, offset); let at = 0;
  for (;;) {
    const match = /\/\*|\/\//u.exec(gap.slice(at)); if (!match) return undefined;
    const start = at + match.index, end = match[0] === '/*' ? gap.indexOf('*/', start + 2) : gap.indexOf('\n', start); if (end < 0) return 'comment'; at = end + (match[0] === '/*' ? 2 : 1);
  }
}

/** Signs behind which a value is wanted. */
const WANTS = /^(?:[=+\-*/%&|^<!~?:,([]|[=!<>+\-*/%&|^]=|&&|\|\||<<|>>=?|>>>=?|<<=|->|return|throw|case|yield|assert|in)$/u;

/**
 * What stands around an offset. text: the file without the word that is replaced. release: the Java version of the file.
 * contexts: the kinds of code that can be written there. variables: what is seen from there, the nearest first.
 */
function scopeAt(text, offset, { release = 25 } = {}) {
  const file = source(text), { tokens, parts } = file, hidden = hiddenPlace(text, tokens, offset), contexts = new Set();
  const walk = new Walk(text, tokens, offset), { frames, top } = walk, method = frames.findLast(frame => frame.kind === 'method'), before = walk.tokens.at(-1), start = top.head === undefined;
  const inClass = frames.findLastIndex(frame => frame.kind === 'class'), isInCode = CODE.has(top.kind);
  if (hidden === 'comment') contexts.add('java.comment'); else if (hidden === 'string') contexts.add('java.string');
  else if (!hidden) {
    if (top.kind === 'class' && !top.isEnumHead || top.kind === 'file') {
      if (start || afterWords(tokens, top.head, walk.tokens.length) >= walk.tokens.length) {
        if (top.kind === 'class') contexts.add('java.declaration');
        if (start) contexts.add(release >= 25 ? top.kind === 'file' ? 'java.main.compact' : 'java.main.instance' : 'java.main');
      } else if (top.kind === 'class' && before?.value === '=') { contexts.add('java.expression'); contexts.add('java.consumer'); }
    } else if (isInCode && (start || top.kind === 'block' && !walk.tokens.length)) {
      if (top.kind !== 'switch' || top.isArrow || frames.length && walk.value(walk.tokens.length - 1) === ':' || top.vars.length || before?.value === ';' || before?.value === '}') { contexts.add('java.statement'); contexts.add('java.expression'); if (release >= 25) contexts.add('java.io'); }
      if (top.ended === 'if' && (before?.value === '}' || before?.value === ';')) contexts.add('java.else');
    } else if (before && WANTS.test(before.value)) {
      contexts.add('java.expression');
      if (['(', ','].includes(before.value) && top.kind === 'paren' && top.of === 'args' || before.value === '=') contexts.add('java.consumer');
    }
  }
  // Nearest first: locals backwards, then the parameters in their order, then the fields.
  const variables = [], add = item => { if (item.name && !variables.some(other => other.name === item.name)) variables.push(item); };
  for (const frame of [...frames].reverse()) { for (const item of [...frame.extra ?? []].reverse()) add(item); for (const item of [...frame.vars].reverse()) add(item); for (const item of frame.params ?? []) add({ ...item, kind: 'parameter' }); }
  const around = partsAround(parts, offset).filter(node => node.type === 'class-body'), isStatic = Boolean(frames.slice(inClass + 1).some(frame => frame.isStatic)); let own;
  for (const [index, body] of around.entries()) {
    const type = parts.find(node => node.type === 'type' && node.body === body); if (type) own ??= classAt(text, type.name[0], file);
    for (const node of body.members.filter(member => member.type === 'field')) {
      const words = node.modifiers ?? [], isOwnStatic = words.includes('static') || type?.word === 'interface', at = tokens.findIndex(token => token.start === node.start), typeAt = afterWords(tokens, at, tokens.length), behind = afterType(tokens, typeAt);
      if (behind === undefined || isStatic && !isOwnStatic && !index) continue;
      const said = tidy(text.slice(tokens[typeAt].start, tokens[behind - 1].end));
      for (const range of node.names) { const name = text.slice(...range), next = tokens.findIndex(token => token.start === range[0]) + 1; let dims = ''; for (let dim = next; tokens[dim]?.value === '[' && tokens[dim + 1]?.value === ']'; dim += 2) dims += '[]'; add({ name, type: said + dims, kind: 'field' }); }
    }
  }
  const names = frames.filter(frame => frame.kind === 'class' && frame.name).map(frame => frame.name), packageName = file.package ?? '';
  return { contexts, variables, isStatic, className: names.at(-1) ?? own?.name ?? '', qualifiedName: names.length ? [packageName, ...names].filter(Boolean).join('.') : own?.fullName ?? '', packageName, own,
    method: method && { name: method.name, returns: method.returns, parameters: method.params.map(({ name, type }) => ({ name, type })) }, wanted: hidden ? '' : wanted(walk) };
}

/** The type a value is given to where the code ends: "String[] a = ", "a = ", "return ". */
function wanted(walk) {
  const frame = walk.frames.findLast(item => CODE.has(item.kind) || item.kind === 'class'), head = frame?.head, last = walk.tokens.length - 1;
  if (head === undefined || walk.top !== frame) return '';
  if (walk.value(last) === 'return' && last === head) return walk.frames.findLast(item => ['method', 'lambda'].includes(item.kind))?.returns ?? '';
  if (walk.value(last) !== '=') return '';
  const declared = walk.declared(head, last + 1).at(-1); if (declared) return declared.type;
  return last === head + 1 ? walk.variable(walk.value(head))?.type ?? '' : '';
}

module.exports = { argumentsOf, bare, componentOf, scopeAt };
