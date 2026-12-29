'use strict';
// Which places of a Java file IntelliJ IDEA shows folded when the file is opened. They are found from the text alone in
// one pass over its tokens: no syntax tree is built, so a file of many thousand lines costs a few milliseconds.
// Lines and characters count from 0. A fold of whole lines hides the lines after `startLine` up to and including `endLine`;
// the folds of a body (oneLineMethod, methodBody, innerClass, anonymousClass) end on the line of the closing brace. They start on
// the line of the opening one, but for a one-line method whose brace stands alone below its header: that starts on the header.
// A label replaces text from startCharacter to endCharacter, or through the end of a multiline fold.

// A comment, a text block, a string, a character, a word, a number or one other character.
const TOKEN = /(\/\/[^\n]*)|(\/\*[\s\S]*?(?:\*\/|$))|("""(?:\\[\s\S]|[^\\])*?(?:"""|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|([\p{L}_$][\p{L}\p{N}_$]*)|(\d[\p{L}\p{N}_.]*)|(\S)/gu;
const CONTROL = new Set(['if', 'for', 'while', 'switch', 'catch', 'synchronized', 'try']);
// A body whose only statement starts with one of these keeps its lines.
const KEEPS_LINES = new Set(['if', 'for', 'while', 'do', 'switch', 'try', 'synchronized']);
const REGION_START = /^\/\/\s*(?:region\b|<editor-fold\b)/, REGION_END = /^\/\/\s*(?:endregion\b|<\/editor-fold>)/;
const DEFAULTS = { imports: true, fileHeader: true, annotations: false, oneLineMethods: true, genericParameters: true, suppressWarnings: true, documentationComments: false,
  methodBodies: false, innerClasses: false, anonymousClasses: false, propertyAccessors: false, closures: true,
  customRegions: false, multilineComments: false, lineComments: false };
const SINGLE_METHOD = new Map([['Runnable', 'run'], ['Comparator', 'compare'], ['Callable', 'call'], ['ActionListener', 'actionPerformed']]);
// Type arguments this short are not worth a placeholder.
const SHORT_ARGUMENTS = 5;

function defaultFolds(text, options = {}, labels) {
  const on = { ...DEFAULTS, ...options };
  const margin = on.rightMargin > 0 ? on.rightMargin : 120, tabSize = on.tabSize > 0 ? on.tabSize : 4;
  const lineStarts = [0];
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) lineStarts.push(at + 1);
  const lineText = line => text.slice(lineStarts[line], line + 1 < lineStarts.length ? lineStarts[line + 1] - 1 : text.length).replace(/\r$/, '');

  // The tokens: kind, start, end, first line and last line of each.
  const K = [], S = [], E = [], L = [], M = [];
  TOKEN.lastIndex = 0;
  for (let match, line = 0; (match = TOKEN.exec(text));) {
    const start = match.index, end = TOKEN.lastIndex;
    while (line + 1 < lineStarts.length && lineStarts[line + 1] <= start) line++;
    let last = line;
    if (match[2] !== undefined || match[3] !== undefined) while (last + 1 < lineStarts.length && lineStarts[last + 1] < end) last++;
    K.push(match[1] !== undefined ? 'c' : match[2] !== undefined ? 'b' : match[3] !== undefined ? 's' : match[4] !== undefined ? 'w' : match[5] !== undefined ? 'n' : 'p');
    S.push(start); E.push(end); L.push(line); M.push(last);
  }
  const count = K.length, folds = [];
  const word = at => K[at] === 'w' ? text.slice(S[at], E[at]) : '', sign = at => K[at] === 'p' ? text[S[at]] : '';
  const firstOnLine = at => at === 0 || M[at - 1] < L[at], lastOnLine = at => at === count - 1 || L[at + 1] > M[at];
  const column = at => S[at] - lineStarts[L[at]];
  const whole = (kind, from, to) => { if (to > from) folds.push({ kind, startLine: from, endLine: to }); };
  const width = line => { let cells = 0; for (const letter of line) cells = letter === '\t' ? cells + tabSize - cells % tabSize : cells + 1; return cells; };

  let header = [], parens = 0;   // the tokens of the statement so far, and how many of its brackets are open
  let code = false;              // a token of code was met; a plain comment before it is the header of the file
  let run = null;                // line comments on lines in a row
  const blocks = [], imports = [], regions = [];
  const isType = block => block.kind === 'type' || block.kind === 'enum' || block.kind === 'anonymous' || block.kind === 'constant';
  // The same ranges can be folded manually. Supply their labels even when
  // the corresponding "Fold by default" checkbox is clear.
  let labelCount = 0;
  const labelled = (kind, from, to, placeholder, enabled) => {
    if (labelCount++ >= 2000) return;
    const fold = { kind, startLine: L[from], endLine: M[to], startCharacter: column(from), placeholder };
    labels?.push(fold);
    if (enabled) folds.push(fold);
  };
  const endRun = () => {
    if (run && run.from === 0 && run.to > 0) labelled('fileHeader', 0, run.to, '/.../', on.fileHeader);
    else if (run && !run.header && on.lineComments) whole('lineComments', L[run.from], L[run.to]);
    run = null;
  };
  // Only literal lists have a reliable summary; constants, comments and
  // incomplete expressions keep the original spelling.
  const warningNames = (open, close) => {
    let at = open + 1;
    if (word(at) === 'value' && sign(at + 1) === '=') at += 2;
    const array = sign(at) === '{';
    if (array) at++;
    const names = [];
    for (; at < close;) {
      if (K[at] !== 's' || text[S[at]] !== '"' || text.startsWith('"""', S[at]) || text[E[at] - 1] !== '"' || E[at] - S[at] < 2) break;
      names.push(text.slice(S[at] + 1, E[at] - 1));
      at++;
      if (!array || sign(at) !== ',') break;
      at++;
    }
    if (array && sign(at++) !== '}') return;
    if (names.length && at === close) {
      const label = `/${names.join(', ')}/`;
      if (label.length <= 256 && !/[\r\n\u2028\u2029]/.test(label)) return label;
    }
  };
  const annotation = at => {
    let name = at + 1;
    if (!word(name) || word(name) === 'interface') return -1;
    while (name - at < 64 && sign(name + 1) === '.' && word(name + 2)) name += 2;
    const open = name + 1;
    if (sign(open) !== '(' || L[open] !== L[at]) return -1;
    const brackets = [')'];
    for (let end = open + 1; end < count && end - at <= 2048 && E[end] - S[at] <= 16384 && L[end] - L[at] <= 256; end++) {
      const mark = sign(end);
      if (mark === ';' || brackets.length > 64) break;
      if (mark === '(' || mark === '{' || mark === '[') brackets.push(mark === '(' ? ')' : mark === '{' ? '}' : ']');
      if (mark !== ')' && mark !== '}' && mark !== ']') continue;
      if (brackets.pop() !== mark) break;
      if (brackets.length) continue;
      if (text.slice(S[at], E[end]).includes('\\u')) return end;
      const warnings = word(name) === 'SuppressWarnings' && (name === at + 1 || text.slice(S[at], E[name]) === '@java.lang.SuppressWarnings') &&
        on.suppressWarnings && warningNames(open, end);
      if (L[at] === L[end]) {
        if (warnings) folds.push({ kind: 'suppressWarnings', startLine: L[at], endLine: L[at], startCharacter: column(at), endCharacter: column(end) + 1, placeholder: warnings });
      } else if (firstOnLine(at) && lastOnLine(end)) {
        if (warnings) labelled('suppressWarnings', at, end, warnings, true);
        else labelled('annotation', open, end, '(...)', on.annotations);
      }
      return end;
    }
    return -1;
  };

  // The index in the header of the bracket that pairs with the one at `at`, walking back.
  const pairBefore = (at, open, close) => {
    for (let level = 0; at >= 0; at--) { const mark = sign(header[at]); if (mark === close) level++; else if (mark === open && --level === 0) return at; }
    return -1;
  };
  const spell = (from, to) => { let out = ''; for (let at = from; at <= to; at++) out += text.slice(S[header[at]], E[header[at]]); return out; };
  // `Type<A, B> name = new Other<A, B>(`: the arguments of the constructor repeat those of the declared type. The statement of a
  // long table is asked at each of its rows, so a search goes on where the last one in the same header stopped.
  const repeatedArguments = () => {
    if (!on.genericParameters) return;
    let at = header.searched ?? 2;
    for (; at + 3 < header.length; at++) {
      if (sign(header[at]) !== '=' || word(header[at + 1]) !== 'new' || K[header[at - 1]] !== 'w' || sign(header[at - 2]) !== '>') continue;
      const declared = pairBefore(at - 2, '<', '>');
      let from = at + 2;
      while (K[header[from]] === 'w' && sign(header[from + 1]) === '.') from += 2;
      if (declared < 0 || K[header[from]] !== 'w' || sign(header[from + 1]) !== '<') continue;
      let to = ++from;
      for (let level = 0; to < header.length; to++) { const mark = sign(header[to]); if (mark === '<') level++; else if (mark === '>' && --level === 0) break; }
      if (to + 1 >= header.length) break;   // a block inside the arguments: the next search sees the rest of them
      if (sign(header[to + 1]) !== '(') continue;
      const first = header[from], last = header[to];
      if (L[first] !== L[last] || E[last] - S[first] <= SHORT_ARGUMENTS || spell(declared, at - 2) !== spell(from, to)) continue;
      folds.push({ kind: 'genericParameters', startLine: L[first], endLine: L[first], startCharacter: column(first), endCharacter: column(last) + 1, placeholder: '<~>' });
    }
    header.searched = at;
  };

  // What the brace that follows the header opens.
  const kindOf = () => {
    const size = header.length;
    if (!size) return 'other';
    const mark = sign(header[size - 1]);
    if (mark === '>' && size > 1 && sign(header[size - 2]) === '-' && E[header[size - 2]] === S[header[size - 1]]) return 'lambda';
    if (mark === '=' || mark === '(' || mark === ',' || mark === ']') return 'array';
    // What the header says is read once, however often its statement goes on behind a block.
    const read = header.read ??= { at: 0, depth: 0, type: '', assigned: false, throwsAt: -1 };
    for (; read.at < size; read.at++) {
      const at = read.at, sort = sign(header[at]);
      if (sort === '(' || sort === '[') read.depth++;
      else if (sort === ')' || sort === ']') read.depth--;
      else if (read.depth === 0 && sort === '=') read.assigned = true;
      else if (read.depth === 0 && K[header[at]] === 'w') {
        const name = word(header[at]);
        if ((name === 'class' || name === 'interface' || name === 'enum') && sign(header[at - 1]) !== '.') read.type ||= name;
        else if (name === 'record' && K[header[at + 1]] === 'w' && (sign(header[at + 2]) === '(' || sign(header[at + 2]) === '<')) read.type ||= name;
        else if (name === 'throws') read.throwsAt = at;
      }
    }
    const { type, assigned, throwsAt } = read;
    if (type && !assigned) return type === 'enum' ? 'enum' : 'type';
    const top = blocks.at(-1);
    if (top?.kind === 'enum' && top.constants && parens === 0) return 'constant';
    const close = mark === ')' ? size - 1 : throwsAt > 0 && sign(header[throwsAt - 1]) === ')' ? throwsAt - 1 : -1;
    const open = close < 0 ? -1 : pairBefore(close, '(', ')');
    if (open < 1) return 'other';
    let name = open - 1;
    if (CONTROL.has(word(header[name]))) return 'control';
    if (sign(header[name]) === '>') name = pairBefore(name, '<', '>') - 1;
    while (name > 1 && K[header[name]] === 'w' && sign(header[name - 1]) === '.') name -= 2;
    if (name > 0 && K[header[name]] === 'w' && word(header[name - 1]) === 'new') return 'anonymous';
    return top && isType(top) && parens === 0 && !assigned ? 'method' : 'other';
  };

  // The line a one-line method starts on: that of its opening brace, or the one above it when the header ends there and nothing but
  // the brace stands on its own line.
  const firstLine = ({ at, header: head }) => {
    const end = head.at(-1);
    return end !== undefined && firstOnLine(at) && lastOnLine(end) && M[end] === L[at] - 1 ? M[end] : L[at];
  };
  // One statement on a line of its own between the braces, short enough to stand beside them on the line `line`.
  const oneLine = (open, close, line) => {
    if (L[close] !== L[open] + 2 || !lastOnLine(close)) return false;
    let first = -1, last = -1, ends = 0;
    for (let at = open + 1; at < close; at++) {
      if (L[at] !== L[open] + 1 || K[at] === 'b' || K[at] === 's' && M[at] !== L[at]) return false;
      if (K[at] === 'c') continue;   // a comment at the end of the line stays with its statement
      const mark = sign(at);
      if (mark === '{' || mark === '}') return false;
      if (first < 0) first = at;
      last = at;
      if (mark === ';') ends++;
    }
    if (first < 0 || ends !== 1 || sign(last) !== ';' || KEEPS_LINES.has(word(first))) return false;
    // Behind a header above the brace " {" is added to its line.
    return width(lineText(line).trimEnd()) + (line < L[open] ? 2 : 0) + 1 + lineText(L[open] + 1).trim().length + 2 <= margin;
  };
  // Match the complete statement. In particular, a boolean expression isn't
  // a field read, and a setter must assign the actual parameter unchanged.
  const property = ({ header: head, at }, close) => {
    if (close - at > 8 || sign(close - 1) !== ';' || sign(head.at(-1)) !== ')') return false;
    const left = head.findLastIndex(token => sign(token) === '(');
    if (left < 2) return false;
    const name = word(head[left - 1]), type = word(head[left - 2]);
    const field = (first, end) => {
      if (end - first === 3 && sign(first + 1) === '.' && (word(first) === 'this' || /^[$_\p{Lu}]/u.test(word(first)))) first += 2;
      return first + 1 === end && !!word(first) && !/^(?:this|super|null|true|false|class)$/.test(word(first));
    };
    if (left === head.length - 2 && type !== 'void' && (/^get[\p{Lu}_$]/u.test(name) || type === 'boolean' && /^is[\p{Lu}_$]/u.test(name)))
      return word(at + 1) === 'return' && field(at + 2, close - 1);
    const parameter = word(head.at(-2));
    return /^set[\p{Lu}_$]/u.test(name) && type === 'void' && left < head.length - 3 && !!parameter &&
      !head.slice(left + 1).some(token => sign(token) === ',') && word(close - 2) === parameter &&
      sign(close - 3) === '=' && field(at + 1, close - 3) && word(at + 1) !== parameter;
  };

  // An anonymous class is still the original Java text. Fold the two parts of
  // its wrapper around the visible body, or put a single short statement between
  // the boxes. A field, another method or a comment in the wrapper rules it out.
  const closures = on.beforeJava8 === true && on.closures && !text.includes('\\u');
  const closureLines = new Map(), localMethods = new Map();
  const closure = (block, end) => {
    const { at, method, creation } = block;
    if (!method || creation === undefined || labelCount >= 1999 || L[end] - L[at] > 512) return false;
    const { at: start, end: stop } = method;
    if (end !== stop + 1 || start - at > 128 || stop <= start + 1 || L[start] <= L[at] || L[stop] >= L[end] ||
      L[creation] !== L[at] || !lastOnLine(stop) || E[start] - S[creation] > 2048 || sign(at - 1) !== ')' || sign(at - 2) !== '(') return false;
    const type = word(creation + 1);
    if (!type || sign(creation + 2) === '.' || !['=', '(', ','].includes(sign(creation - 1))) return false;
    for (let i = creation; i < start; i++) if (['b', 'c', 's'].includes(K[i]) || [';', '{', '}'].includes(sign(i)) && i !== at) return false;
    let first = at + 1;
    if (sign(first) === '@' && word(first + 1) === 'Override') first += 2;
    if (word(first++) !== 'public') return false;
    let open = first;
    while (open < start && sign(open) !== '(') open++;
    if (open < first + 2 || open >= start || sign(start - 1) !== ')') return false;
    const name = word(open - 1);
    if (!name || (type === 'Object' ? !['toString', 'equals', 'hashCode'].includes(name) :
      (localMethods.has(type) ? localMethods.get(type) : SINGLE_METHOD.get(type)) !== name)) return false;
    const params = [];
    for (let i = open + 1, part = i; i < start; i++) {
      if (sign(i) === ')' && i === open + 1) break;
      if (sign(i) === ',' || sign(i) === ')') {
        if (i - part < 2 || !word(i - 1) || params.length >= 16) return false;
        params.push(word(i - 1)); part = i + 1;
      } else if (!word(i) && !['.', '[', ']'].includes(sign(i))) return false;
    }
    const cast = sign(creation - 1) === '=' ? '' : `(${type}) `;
    const placeholder = `${cast}${type === 'Object' ? name : ''}(${params.join(', ')}) → {`;
    if (placeholder.length > 256) return false;
    const head = { kind: 'closure', startLine: L[creation], endLine: L[start], startCharacter: column(creation), placeholder };
    const tail = { kind: 'closureEnd', startLine: L[stop], endLine: L[end], startCharacter: column(stop), placeholder: '}' };
    const body = start + 1;
    const short = L[body] === L[stop - 1] && M[stop - 1] === L[body] && sign(stop - 1) === ';' &&
      !KEEPS_LINES.has(word(body)) && !K.slice(body, stop - 1).some((kind, i) => kind === 'p' && /[;{}]/.test(sign(body + i))) &&
      width(lineText(L[creation]).slice(0, column(creation))) + placeholder.length + E[stop - 1] - S[body] + 3 + lineText(L[end]).length - column(end) - 1 <= margin;
    let ranges;
    if (short) {
      ranges = [{ ...head, endLine: L[end], statement: { line: L[body], from: column(body), to: column(stop - 1) + 1 } }];
    } else {
      if (!lastOnLine(start) || !firstOnLine(stop)) return false;
      ranges = [{ ...head, partner: tail.startLine }, { ...tail, partner: head.startLine }];
    }
    labelCount += ranges.length;
    labels?.push(...ranges);
    folds.push(...ranges);
    closureLines.set(head.startLine, head.startCharacter);
    return true;
  };
  const foldBlock = (block, close) => {
    const open = block.at, from = L[open], to = L[close];
    const parent = blocks.at(-1);
    if (closures && block.kind === 'method' && parent?.kind === 'anonymous') parent.method = { at: open, end: close };
    if (closures && block.kind === 'type' && word(open - 2) === 'interface' && word(open - 1)) {
      const left = block.declaration;
      localMethods.set(word(open - 1), left && sign(close - 1) === ';' && left[0] === open + 1 && left.at(-1) === close - 2 ?
        word(left[left.findIndex(token => sign(token) === '(') - 1]) : '');
    }
    if (to === from || !lastOnLine(open) || !firstOnLine(close)) return;
    if (block.kind === 'method') {
      const line = firstLine(block);
      const simple = on.propertyAccessors && property(block, close);
      if (on.oneLineMethods && oneLine(open, close, line)) folds.push({ kind: 'oneLineMethod', startLine: line, endLine: to });
      else if (simple) whole('propertyAccessor', from, to);
      else if (on.methodBodies && to > from + 1) whole('methodBody', from, to);
      if (parent?.method?.at === open && folds.at(-1)?.endLine === to) parent.method.fold = folds.at(-1);
    } else if (block.kind === 'anonymous') {
      if (closures && closure(block, close)) {
        if (block.method.fold) block.method.fold.replaced = true;
      } else if (on.anonymousClasses && to > from + 1) whole('anonymousClass', from, to);
    } else if ((block.kind === 'type' || block.kind === 'enum') && block.inner && on.innerClasses && to > from + 1) whole('innerClass', from, to);
  };

  for (let at = 0; at < count; at++) {
    const kind = K[at];
    if (kind === 'c') {
      const comment = text.slice(S[at], E[at]);
      if (!firstOnLine(at)) endRun();
      else if (REGION_START.test(comment)) { endRun(); regions.push(L[at]); }
      else if (REGION_END.test(comment)) { endRun(); const from = regions.pop(); if (from !== undefined && on.customRegions) whole('customRegion', from, L[at]); }
      else if (run && L[run.to] === L[at] - 1) run.to = at;
      else { endRun(); run = { from: at, to: at, header: !code }; }
      continue;
    }
    endRun();
    if (kind === 'b') {
      const documentation = text.startsWith('/**', S[at]) && E[at] - S[at] > 4;
      if (at === 0 && !documentation && M[at] > L[at] && lastOnLine(at) && text.slice(E[at] - 2, E[at]) === '*/') labelled('fileHeader', at, at, '/.../', on.fileHeader);
      else if (firstOnLine(at) && (documentation ? on.documentationComments : code && on.multilineComments)) whole(documentation ? 'docComment' : 'blockComment', L[at], M[at]);
      continue;
    }
    code = true;
    const mark = sign(at);
    if (mark === '@') { const end = annotation(at); if (end > 0) { at = end; continue; } }
    if (mark === ';' && parens === 0) {
      if (!blocks.length && word(header[0]) === 'import') imports.push([L[header[0]], L[at]]);
      repeatedArguments();
      const top = blocks.at(-1);
      if (closures && top?.kind === 'type' && word(top.at - 2) === 'interface') top.declaration = header;
      if (top?.constants) top.constants = false;
      header = [];
    } else if (mark === '{') {
      repeatedArguments();
      const sort = kindOf();
      const creation = closures && sort === 'anonymous' ? header.findLast(token => word(token) === 'new') : undefined;
      blocks.push({ kind: sort, at, header, parens, creation, inner: blocks.some(isType), constants: sort === 'enum' });
      header = []; parens = 0;
    } else if (mark === '}') {
      const block = blocks.pop();
      if (block) foldBlock(block, at);
      // An anonymous class, a lambda and an array stand inside a statement that goes on behind them.
      const goesOn = !!block && (block.parens > 0 || block.kind === 'anonymous' || block.kind === 'lambda' || block.kind === 'array');
      header = goesOn ? block.header : []; parens = goesOn ? block.parens : 0;
    } else {
      if (mark === '(' || mark === '[') parens++;
      else if (mark === ')' || mark === ']') parens = Math.max(0, parens - 1);
      header.push(at);
    }
  }
  endRun();
  if (on.imports && imports.length > 1 && imports.at(-1)[1] > imports[0][0]) whole('imports', imports[0][0], imports.at(-1)[1]);

  // A statement that goes on behind an anonymous class is read twice.
  const seen = new Set();
  return folds.filter(fold => {
    if (fold.replaced || fold.kind === 'genericParameters' && closureLines.get(fold.startLine) <= fold.startCharacter) return false;
    const key = `${fold.kind}:${fold.startLine}:${fold.startCharacter ?? ''}`;
    return !seen.has(key) && seen.add(key);
  })
    .sort((left, right) => left.startLine - right.startLine || (left.startCharacter ?? -1) - (right.startCharacter ?? -1));
}

module.exports = { defaultFolds, DEFAULT_FOLDS: Object.freeze({ ...DEFAULTS }), DEFAULT_FOLD_KINDS: Object.keys(DEFAULTS) };
