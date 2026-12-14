'use strict';

// Which of a language server's inlay hints show, by the options of Settings > Editor > Inlay Hints. The rules were recorded in
// IntelliJ IDEA 2026.3 with one call of every kind (docs/desktop-02940-inlay-hints.md): a parameter name stands before a literal, a
// negative number and an expression with an operator, and always before variable arguments; a name, a call, a cast, a conditional
// or a lambda has one only with "Complex expressions as arguments".

const { positions } = require('./format-edits');
const { lexJava } = require('../spring/java');

const NOT_CALLS = new Set(['if', 'for', 'while', 'switch', 'catch', 'synchronized', 'try', 'return', 'assert', 'throw', 'yield', 'when', 'case', 'do', 'else']);
const LITERALS = new Set(['true', 'false', 'null']);
const labelText = label => typeof label === 'string' ? label : Array.isArray(label) ? label.map(part => part?.value).join('') : '';

function lineStarts(text) {
  const starts = [0];
  for (const match of text.matchAll(/\r?\n/g)) starts.push(match.index + match[0].length);
  return starts;
}
function positionAt(starts, offset) {
  let low = 0, high = starts.length - 1;
  while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; }
  return { line: low, character: offset - starts[low] };
}

// The index behind the type arguments that start at tokens[at], or `at` when "<" is an operator.
function behindTypeArguments(tokens, at) {
  let depth = 0;
  for (let i = at; i < tokens.length; i++) {
    const { text, kind } = tokens[i];
    if (text === '<') depth++;
    else if (text === '>') { if (!--depth) return i + 1; }
    else if (kind !== 'id' && !['.', ',', '?', '&', '[', ']', '@'].includes(text)) return at;
  }
  return at;
}
function closing(tokens, open) {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if ('({['.includes(tokens[i].text)) depth++;
    else if (')}]'.includes(tokens[i].text) && !--depth) return i;
  }
  return -1;
}
// "<" opens type arguments behind the name of a type or a constructor call, and behind the dot of an explicit method call.
const opensTypes = (tokens, at) => tokens[at].text === '<' && (tokens[at - 1]?.text === '.' || tokens[at - 1]?.kind === 'id' && /^\p{Lu}/u.test(tokens[at - 1].text));

function argumentKind(tokens) {
  const [first, second] = tokens;
  if (tokens.length === 1) return ['string', 'char', 'number', 'text-block'].includes(first.kind) || LITERALS.has(first.text) ? 'literal' : 'other';
  if (tokens.length === 2 && first.text === '-' && second.kind === 'number') return 'literal';
  let depth = 0, operator = false;
  for (let i = 0; i < tokens.length; i++) {
    const { text } = tokens[i];
    if ('({['.includes(text)) { depth++; continue; }
    if (')}]'.includes(text)) { depth--; continue; }
    if (depth) continue;
    if (opensTypes(tokens, i)) { const behind = behindTypeArguments(tokens, i); if (behind > i) { i = behind - 1; continue; } }
    if (text === '?' || text === '-' && tokens[i + 1]?.text === '>' || text === ':' && tokens[i + 1]?.text === ':') return 'other';
    const before = tokens[i - 1];
    const operand = before && (before.kind !== 'symbol' || ')]'.includes(before.text));
    if (operand && '+-*/%&|^<>'.includes(text)) operator = true;
    if (operand && (text === '=' || text === '!') && tokens[i + 1]?.text === '=') operator = true;
  }
  return operator ? 'binary' : 'other';
}

// Every call with arguments: its name, whether it makes an object or an enum constant, and where its arguments stand.
function javaCalls(text) {
  const { tokens } = lexJava(text), calls = [], constants = new Set();
  for (let i = 0; i < tokens.length; i++) if (tokens[i].text === 'enum' && tokens[i + 1]?.kind === 'id') {
    let at = i + 2;
    while (at < tokens.length && tokens[at].text !== '{') at++;
    for (let depth = 0, k = at + 1; k < tokens.length; k++) {
      const { text: value } = tokens[k];
      if (!depth && (value === ';' || value === '}')) break;
      if (!depth && tokens[k].kind === 'id' && tokens[k + 1]?.text === '(') constants.add(k);
      if ('({['.includes(value)) depth++; else if (')}]'.includes(value)) depth--;
    }
  }
  for (let open = 1; open < tokens.length; open++) {
    if (tokens[open].text !== '(') continue;
    let name = open - 1;
    if (tokens[name].text === '>') {
      for (let depth = 0; name >= 0; name--) { if (tokens[name].text === '>') depth++; else if (tokens[name].text === '<' && !--depth) break; }
      name--;
    }
    if (tokens[name]?.kind !== 'id' || NOT_CALLS.has(tokens[name].text)) continue;
    let start = name;
    while (tokens[start - 1]?.text === '.' && tokens[start - 2]?.kind === 'id') start -= 2;
    const before = tokens[start - 1], close = closing(tokens, open);
    if (before?.text === '@' || close < 0 || close === open + 1) continue;
    const made = before?.text === 'new' || ['this', 'super'].includes(tokens[name].text) && start === name;
    // A declaration or a record pattern: "Type name(", or a body behind the parentheses.
    const typed = before?.kind === 'id' && !NOT_CALLS.has(before.text) || before?.text === ']' || before?.text === '>' && !(tokens[start - 2]?.text === '-') ;
    if (!made && !constants.has(name) && (typed || ['{', 'throws'].includes(tokens[close + 1]?.text) || ['case', 'instanceof'].includes(before?.text))) continue;
    const args = [];
    let from = open + 1;
    for (let i = open + 1; i <= close; i++) {
      if (i < close && '({['.includes(tokens[i].text)) { i = closing(tokens, i); if (i < 0) break; continue; }
      if (i < close && opensTypes(tokens, i)) { const behind = behindTypeArguments(tokens, i); if (behind > i) { i = behind - 1; continue; } }
      if (i !== close && tokens[i].text !== ',') continue;
      if (i > from) args.push({ start: tokens[from].start, kind: argumentKind(tokens.slice(from, i)) });
      from = i + 1;
    }
    calls.push({ name: tokens[name].text, at: tokens[name].start, made, constant: constants.has(name), args });
  }
  return { tokens, calls };
}

const withoutTypes = value => { let text = value, before; do { before = text; text = text.replace(/<[^<>]*>/g, match => ' '.repeat(match.length)); } while (text !== before); return text; };
// The declaration in the documentation of a library method, which names the parameters the signature only numbers.
function documentedNames(documentation, name, count) {
  const plain = documentation.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\\([<>[\]_*])/g, '$1');
  for (const line of plain.split(/\r?\n/)) {
    const at = line.indexOf(`${name}(`), close = line.indexOf(')', at);
    if (at < 0 || close < 0 || !/(?:^|[\s.])$/.test(line.slice(0, at))) continue;
    const inner = line.slice(at + name.length + 1, close), types = withoutTypes(inner), names = types.split(',').map(part => part.trim().split(/\s+/).at(-1));
    if (names.length === count && names.every(item => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(item))) return names;
  }
  return undefined;
}
// A hover: "<T> Type package.Owner.name(Type name, Type... name) throws …", then the documentation.
function javaSignature(value) {
  let text = String(value ?? '').split(/\r?\n/)[0].trim();
  if (text.startsWith('<')) { const plain = withoutTypes(text); text = text.slice(plain.length - plain.trimStart().length); }
  const plain = withoutTypes(text), open = plain.indexOf('('), close = plain.indexOf(')', open);
  if (open < 0 || close < 0) return undefined;
  const head = plain.slice(0, open).trimEnd(), space = head.search(/\S+$/);
  const segments = head.slice(space).split('.').map(part => part.trim()), constructor = segments.length > 1 && segments.at(-1) === segments.at(-2);
  if (!segments.every(part => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(part))) return undefined;
  const parameters = [];
  let from = open + 1;
  for (let i = open + 1; i <= close; i++) if (i === close || plain[i] === ',') {
    const part = text.slice(from, i).trim(), at = part.lastIndexOf(' ');
    if (at > 0) parameters.push({ type: part.slice(0, at).trim(), name: part.slice(at + 1) });
    from = i + 1;
  }
  if (parameters.some(({ name }) => /^arg\d+$/.test(name))) {
    const names = documentedNames(String(value).split(/\r?\n/).slice(1).join('\n'), segments.at(-1), parameters.length);
    names?.forEach((name, index) => { parameters[index].name = name; });
  }
  return { qualified: (constructor ? segments.slice(0, -1) : segments).join('.'), constructor, parameters,
    type: constructor ? text.slice(space, open).replace(/^.*?([^.<]+(?:<.*)?)$/s, '$1').trim() : text.slice(0, space).trim() };
}

// Types inside the type arguments of a type argument are left out: Stream<List<…>>.
function foldedType(type) {
  let depth = 0, result = '';
  for (const char of type) {
    if (char === '<' && ++depth === 2) { result += '<...>'; continue; }
    if (char === '>' && depth-- >= 2) continue;
    if (depth < 2) result += char;
  }
  return result.replace(/,(?=\S)/g, ', ');
}

const words = name => name.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}_$]+|\p{L}|\d+/gu)?.map(word => word.toLowerCase()) ?? [];
// "applyColor" says what its "color" is.
function namedAfter(method, parameter) {
  const all = words(method), own = words(parameter);
  return own.length > 0 && all.some((_, at) => own.every((word, index) => all[at + index] === word));
}
const numbered = names => names.length > 1 && names.every(name => /^[\p{L}_]\d+$/u.test(name));

// raw: the hints of the Java language server. signature(offset): the text of its hover for the method named there.
async function javaInlayHints(raw, { text, range, options, excluded, signature }) {
  const offset = positions(text), starts = lineStarts(text), from = offset(range.start), to = offset(range.end);
  const result = [], given = new Map();
  const known = new Map();
  const signatureAt = at => { if (!known.has(at)) known.set(at, Promise.resolve(signature(at)).then(javaSignature, () => undefined)); return known.get(at); };
  const add = (at, label, kind) => result.push({ at, label, kind });
  for (const hint of Array.isArray(raw) ? raw.slice(0, 3000) : []) {
    let at;
    try { at = offset(hint?.position); } catch { continue; }
    const label = labelText(hint.label).trim();
    if (at < from || at > to || !label || label.length > 400 || /[\x00-\x1f\x7f]/.test(label)) continue;
    if (/^(?:\.\.\.)?[\p{L}_$][\p{L}\p{N}_$]*:$/u.test(label)) given.set(at, label.slice(0, -1));
    else if (label.startsWith(':') ? options['types.java.var'] : options['types.java.lambda']) add(at, foldedType(label), 1);
  }
  const { tokens, calls } = javaCalls(text);
  if (options['params.java']) await Promise.all(calls.map(async call => {
    const first = call.args[0].start, last = call.args.at(-1).start;
    if (last < from || first > to || call.made && !options['params.java.new'] || call.constant && !options['params.java.enum']) return;
    const names = call.args.map(({ start }) => given.get(start));
    const plain = call.args.filter(({ kind }) => kind === 'other');
    const wanted = (index, name) => options['params.java.complex'] || call.args[index].kind !== 'other' || name?.startsWith('...');
    const several = options['params.java.multiple'] && plain.length > 1;
    // A method of a library has no names from the language server; only its signature tells them.
    if (!call.args.some((_, index) => wanted(index, names[index])) && !several) return;
    if (!call.constant && !call.made && excluded.early(call.name, call.args.length)) return;
    const found = call.constant ? undefined : await signatureAt(call.at);
    if (found) for (let index = 0; index < call.args.length; index++) {
      const variable = found.parameters.length && found.parameters.at(-1).type.endsWith('...') && index >= found.parameters.length - 1;
      const parameter = variable ? index === found.parameters.length - 1 ? found.parameters.at(-1) : undefined : found.parameters[index];
      if (parameter && !/^arg\d+$/.test(parameter.name)) names[index] ??= (variable ? '...' : '') + parameter.name;
    }
    const all = found ? found.parameters.map(({ name }) => name) : names.filter(Boolean).map(name => name.replace(/^\.\.\./, ''));
    if (!all.length || excluded.test({ qualified: found?.qualified ?? call.name, names: all })) return;
    if (!options['params.java.sameName'] && !call.made && all.length === 1 && namedAfter(call.name, all[0])) return;
    if (!options['params.java.numbered'] && numbered(all)) return;
    const same = new Map();
    if (several && found) call.args.forEach(({ kind }, index) => {
      const type = kind === 'other' ? found.parameters[index]?.type : undefined;
      if (type) same.set(type, [...same.get(type) ?? [], index]);
    });
    const alike = new Set([...same.values()].filter(list => list.length > 1).flat());
    call.args.forEach(({ start }, index) => {
      if (names[index] && start >= from && start <= to && (wanted(index, names[index]) || alike.has(index))) add(start, `${names[index]}:`, 2);
    });
  }));
  if (options['types.java.chains']) await Promise.all(methodChains(tokens, starts).map(async chain => {
    if (chain.at(-1).end < from || chain[0].end > to) return;
    const types = await Promise.all(chain.map(async ({ at }) => foldedType((await signatureAt(at))?.type ?? '')));
    if (new Set(types.filter(Boolean)).size < options['types.java.chains.unique']) return;
    chain.forEach(({ end }, index) => { if (types[index] && types[index] !== types[index - 1] && end >= from && end <= to) add(end, types[index], 1); });
  }));
  return result.sort((a, b) => a.at - b.at || a.kind - b.kind).map(({ at, label, kind }) => ({ label, kind, position: positionAt(starts, at) }));
}

// The method behind the parameter names of a call, as a line of the exclude list names it. at: where one of its arguments starts.
// The constructor behind an enum constant is not offered.
async function hintedMethod(text, at, signature) {
  const call = javaCalls(text).calls.filter(({ args }) => args.some(({ start }) => start === at)).at(-1);
  if (!call || call.constant) return undefined;
  const found = javaSignature(await signature(call.at));
  return { name: call.name, pattern: `${found?.qualified ?? `*.${call.name}`}${found ? `(${found.parameters.map(({ name }) => name).join(', ')})` : ''}` };
}

// The calls that end a line of a chain which goes on in the next line.
function methodChains(tokens, starts) {
  const line = offset => positionAt(starts, offset).line, seen = new Set(), chains = [];
  const ends = close => tokens[close]?.text === ')' && tokens[close + 1]?.text === '.' && line(tokens[close + 1].start) > line(tokens[close].start);
  const call = close => {
    let open = close;
    for (let depth = 0; open >= 0; open--) { if (')}]'.includes(tokens[open].text)) depth++; else if ('({['.includes(tokens[open].text) && !--depth) break; }
    let name = open - 1;
    if (tokens[name]?.text === '>') { for (let depth = 0; name >= 0; name--) { if (tokens[name].text === '>') depth++; else if (tokens[name].text === '<' && !--depth) break; } name--; }
    return tokens[name]?.kind === 'id' ? { at: tokens[name].start, end: tokens[close].end } : undefined;
  };
  for (let first = 0; first < tokens.length; first++) {
    if (seen.has(first) || !ends(first)) continue;
    const chain = [];
    for (let at = first; at >= 0;) {
      seen.add(at);
      const found = call(at);
      if (found) chain.push(found);
      let k = at + 1, next = -1;
      while (tokens[k]?.text === '.') {
        k++;
        if (tokens[k]?.text === '<') k = behindTypeArguments(tokens, k);
        if (tokens[k]?.kind !== 'id') break;
        k++;
        if (tokens[k]?.text !== '(') continue;
        const close = closing(tokens, k);
        if (close < 0) break;
        if (ends(close)) { next = close; break; }
        k = close + 1;
      }
      at = next;
    }
    if (chain.length) chains.push(chain);
  }
  return chains;
}

// Kotlin: the names before literal arguments, and the four kinds of inferred types by what stands before them.
const kotlinLiteral = /^[ \t]*(?:-?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:[0-9][0-9_]*(?:\.[0-9_]*)?|\.[0-9][0-9_]*)(?:[eE][+-]?[0-9][0-9_]*)?)[uULfF]{0,2}|true|false|null|"(?:\\.|[^"\\\r\n$])*"|'(?:\\.|[^'\\\r\n])')(?=\s*[,)]|$)/u;
function kotlinType(text, at) {
  const before = text.slice(Math.max(0, at - 2000), at);
  if (/\)\s*$/.test(before)) return 'types.kotlin.return';
  const variable = /(?:^|[\n;{])([ \t]*)(?:[a-z]+[ \t]+)*va[lr][ \t]+(?:<[^>\n]*>[ \t]*)?[\p{L}\p{N}_$.`]+[ \t]*$/u.exec(before);
  if (!variable) return 'types.kotlin.parameter';
  // A variable belongs to a function when the nearest open brace before it is one of a function, a lambda or a control statement.
  let depth = 0, at2 = at;
  while (--at2 >= 0) { if (text[at2] === '}') depth++; else if (text[at2] === '{' && !depth--) break; }
  if (at2 < 0) return 'types.kotlin.property';
  const head = text.slice(Math.max(0, at2 - 1000), at2).split(/[;}\n](?!\s*$)/).at(-1);
  return /\b(?:class|interface|object)\b/.test(head) && !/\bfun\b/.test(head) ? 'types.kotlin.property' : 'types.kotlin.local';
}
function kotlinInlayHints(raw, { text, range, options }) {
  const offset = positions(text, 'Kotlin'), from = offset(range.start), to = offset(range.end), result = [];
  for (const hint of Array.isArray(raw) ? raw.slice(0, 1500) : []) {
    let at;
    try { at = offset(hint?.position); } catch { continue; }
    const label = labelText(hint.label);
    if (at < from || at > to || !label.trim() || label.length > 400 || /[\x00-\x1f\x7f]/.test(label)) continue;
    const kind = hint.kind === 1 || hint.kind === 2 ? hint.kind : hint.kind !== undefined ? 0 : /^[\p{L}_$][\p{L}\p{N}_$]*:\s*$/u.test(label) ? 2 : /^:\s*\S/u.test(label) ? 1 : 0;
    if (kind === 1 ? !options[kotlinType(text, at)] : kind !== 2 || !options['params.kotlin'] || !kotlinLiteral.test(text.slice(at, at + 4096))) continue;
    result.push({ label, kind, position: { line: hint.position.line, character: hint.position.character },
      paddingLeft: hint.paddingLeft === true, paddingRight: hint.paddingRight === true });
  }
  return result;
}

function semanticTokenAt(text,position,legend,data) {
  if(!Array.isArray(legend?.tokenTypes)||!Array.isArray(legend?.tokenModifiers)||
      !Array.isArray(data)&&!(data instanceof Uint32Array)||data.length>1000000||data.length%5)return null;
  const offset=positions(text);
  let anchor;
  try{anchor=offset(position);}catch{return null;}
  let line=0,column=0;
  for(let i=0;i<data.length;i+=5) {
    const [delta,start,length,kind,mask]=data.slice(i,i+5);
    if([delta,start,length,kind,mask].some(value=>!Number.isSafeInteger(value)||value<0)||length===0)return null;
    line+=delta;
    column=delta?start:column+start;
    if(line>position.line||line===position.line&&column>position.character)return null;
    if(line!==position.line||column+length<=position.character)continue;
    try{
      const from=offset({line,character:column}),to=offset({line,character:column+length});
      const type=legend.tokenTypes[kind];
      if(from>anchor||to<=anchor||typeof type!=='string'||!/^[\w.-]{1,80}$/.test(type))return null;
      const modifiers=legend.tokenModifiers.slice(0,32).filter((name,index)=>mask>>>index&1&&typeof name==='string'&&/^[\w.-]{1,80}$/.test(name));
      return {text:text.slice(from,to),type,modifiers,range:{start:{line,character:column},end:{line,character:column+length}}};
    }catch{return null;}
  }
  return null;
}

module.exports={javaInlayHints,hintedMethod,kotlinInlayHints,javaCalls,javaSignature,foldedType,kotlinType,lineStarts,positionAt,semanticTokenAt};
