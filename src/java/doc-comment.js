'use strict';

// Reads a documentation comment of a Java file into nodes that a view can draw (docs/desktop-04540-java-documentation-page.md).
//
// A node is a text, or { t: tag, c: nodes } with to (the place in the file whose name a link leads to) or href (an address).
// Only the tags of TAGS come through; every other tag is left out and its text stays.

const { classesOf, importsOf } = require('./class-members');

const ENTITIES = { __proto__: null, lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  times: '×', divide: '÷', le: '≤', ge: '≥', ne: '≠', larr: '←', rarr: '→', uarr: '↑', darr: '↓', infin: '∞', middot: '·', bull: '•', sect: '§', para: '¶', deg: '°', plusmn: '±', minus: '−', micro: 'µ', pi: 'π', sum: '∑', radic: '√', isin: '∈', sup2: '²', sup3: '³', frac12: '½', eacute: 'é', ouml: 'ö', uuml: 'ü', auml: 'ä' };
const TAGS = { __proto__: null, p: 'p', b: 'b', strong: 'b', i: 'i', em: 'i', cite: 'i', dfn: 'i', var: 'i', code: 'code', tt: 'code', kbd: 'code', samp: 'code', u: 'u', ins: 'u', s: 's', strike: 's', del: 's', sub: 'sub', sup: 'sup', small: 'small', ul: 'ul', ol: 'ol', li: 'li', dl: 'dl', dt: 'dt', dd: 'dd',
  blockquote: 'blockquote', table: 'table', thead: 'thead', tbody: 'tbody', tfoot: 'tfoot', tr: 'tr', td: 'td', th: 'th', caption: 'caption', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6', div: 'div', center: 'div', section: 'div', hr: 'hr', br: 'br', a: 'a' };
/** The tags that end a paragraph, and the ones a paragraph stands in. */
const BLOCKS = new Set(['p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'hr', 'pre', 'block']);
const AROUND = ['li', 'td', 'th', 'dd', 'blockquote', 'div'];
/** What a tag closes when it opens, and what it doesn't look behind. */
const CLOSES = { __proto__: null, li: [['li'], ['ul', 'ol']], dt: [['dt', 'dd'], ['dl']], dd: [['dt', 'dd'], ['dl']], td: [['td', 'th'], ['tr', 'table']], th: [['td', 'th'], ['tr', 'table']], tr: [['tr'], ['table']],
  thead: [['thead', 'tbody', 'tfoot'], ['table']], tbody: [['thead', 'tbody', 'tfoot'], ['table']], tfoot: [['thead', 'tbody', 'tfoot'], ['table']] };
const TAG = /^<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[^<>"']*(?:"[^"]*"|'[^']*')?)*)\s*\/?>/u;

/** The types of java.lang that JDK declarations name without an import; IntelliJ IDEA leaves these short in a library. */
const LANG = new Set(('AbstractMethodError Appendable ArithmeticException ArrayIndexOutOfBoundsException ArrayStoreException AssertionError AutoCloseable Boolean Byte CharSequence Character Class ' +
  'ClassCastException ClassLoader ClassNotFoundException CloneNotSupportedException Cloneable Comparable Deprecated Double Enum Error Exception Float FunctionalInterface IllegalAccessException ' +
  'IllegalArgumentException IllegalStateException IndexOutOfBoundsException InstantiationException Integer InterruptedException Iterable LinkageError Long Math Module NegativeArraySizeException ' +
  'NoSuchFieldException NoSuchMethodException NullPointerException Number NumberFormatException Object OutOfMemoryError Override Package Process ProcessBuilder ProcessHandle Readable Record ' +
  'ReflectiveOperationException Runnable Runtime RuntimeException SafeVarargs SecurityException Short StackTraceElement StrictMath String StringBuffer StringBuilder StringIndexOutOfBoundsException ' +
  'SuppressWarnings System Thread ThreadGroup ThreadLocal Throwable UnsupportedOperationException Void').split(' '));

const node = (t, c, more) => ({ t, c: [c].flat(), ...more });
/** The text of nodes. */
const flat = nodes => nodes.map(item => typeof item === 'string' ? item : item.t === 'br' ? '\n' : flat(item.c)).join('');
const isBlank = nodes => !flat(nodes).trim() && !nodes.some(item => typeof item !== 'string' && item.t === 'hr');
/** Nodes without the blanks at both ends. */
function trimmed(nodes) {
  const list = [...nodes];
  while (typeof list[0] === 'string' && !list[0].trim()) list.shift();
  while (typeof list.at(-1) === 'string' && !list.at(-1).trim()) list.pop();
  if (typeof list[0] === 'string') list[0] = list[0].trimStart();
  if (typeof list.at(-1) === 'string') list[list.length - 1] = list.at(-1).trimEnd();
  return list;
}

/** The text of a comment without its stars, and where each letter stands in the file. */
function commentText(text, [begin, end]) {
  const from = begin + 3, to = text.startsWith('*/', end - 2) && end - 2 >= from ? end - 2 : end, at = []; let out = '';
  for (let start = from, isFirst = true; start <= to; isFirst = false) {
    let stop = text.indexOf('\n', start); if (stop < 0 || stop > to) stop = to;
    const line = text.slice(start, stop), skip = isFirst ? 0 : /^\s*\*+/u.exec(line)?.[0].length ?? 0;
    for (let index = skip; index < line.length; index++) if (line[index] !== '\r') { out += line[index]; at.push(start + index); }
    if (stop < to) { out += '\n'; at.push(stop); }
    start = stop + 1;
  }
  at.push(to);
  return { text: out, at };
}
/** The place behind the } that closes the { at a place; -1 without one. */
function closing(text, from, to = text.length) {
  let depth = 0;
  for (let index = from; index < to; index++) { if (text[index] === '{') depth++; else if (text[index] === '}' && !--depth) return index + 1; }
  return -1;
}
/** The text before the first tag, and the tags. An @ inside {@code …} is no tag. */
function tagsOf({ text }) {
  const list = [{ name: '', from: 0 }]; let isStart = true;
  for (let index = 0; index < text.length;) {
    const end = text.startsWith('{@', index) ? closing(text, index) : -1;
    if (end > 0) { index = end; isStart = false; continue; }
    const tag = isStart && text[index] === '@' ? /^@([\p{L}\p{N}_.:-]+)/u.exec(text.slice(index, index + 80)) : undefined;
    if (tag) { list.at(-1).to = index; list.push({ name: tag[1], from: index + tag[0].length }); index += tag[0].length; isStart = false; continue; }
    isStart = text[index] === '\n' || isStart && /\s/u.test(text[index]); index++;
  }
  list.at(-1).to = text.length;
  return list;
}
const decoded = text => text.replace(/&(?:#(\d+)|#[xX]([\da-fA-F]+)|([A-Za-z]\w*));/gu, (whole, decimal, hex, name) => {
  if (name) return ENTITIES[name] ?? whole;
  const code = decimal ? Number(decimal) : Number.parseInt(hex, 16); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
/** Code without the blank lines around it and without the blanks that all its lines begin with. */
function dedented(code) {
  const lines = code.replace(/\t/gu, '    ').split('\n').map(line => line.trimEnd());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();
  const indent = Math.min(...lines.filter(Boolean).map(line => /^ */u.exec(line)[0].length));
  return lines.map(line => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n');
}
/** The code of {@snippet : …} without the marks of the snippet. */
function snippet(body) {
  const colon = /^[^\n]*?:[ \t]*(?:\n|$)/u.exec(body); if (!colon) return '';
  return dedented(body.slice(colon[0].length).split('\n').filter(line => !/^\s*\/\/\s*@(?:start|end)\b/u.test(line)).map(line => line.replace(/\s*\/\/\s*@(?:highlight|replace|link|start|end)\b.*$/u, '')).join('\n'));
}

/** A name with its package as the two: java.util.Map.Entry is java.util and Map.Entry. */
function splitName(name) {
  const words = name.split('.'), first = words.findIndex(word => /^\p{Lu}/u.test(word));
  return first < 1 ? ['', name] : [words.slice(0, first).join('.'), words.slice(first).join('.')];
}
/** The name of a class with the classes around it; a class within a method stands alone. */
function pathOf({ file, node: own }) {
  const names = []; for (let item = own; item?.type === 'type' || item?.type === 'class-body'; item = item.parent) if (item.type === 'type') names.unshift(file.text.slice(...item.name));
  return names.join('.');
}
/** How a page shows the types a file names. uri: where the file is, for the links. In a library every type but those of java.lang keeps its package. */
function namesOf(file, uri, isLibrary = false) {
  const imports = importsOf(file).filter(item => !item.isStatic), classes = classesOf(file), own = new Map(classes.map(item => [item.name, pathOf(item)])), locals = new Set(classes.filter(item => pathOf(item) !== item.path).map(item => item.name)), hasStar = imports.some(item => item.simple === '*');
  const packages = new Set([file.package, ...imports.filter(item => item.simple === '*').map(item => item.name.slice(0, -2))]), single = new Map(imports.filter(item => item.simple !== '*').map(item => [item.simple, item.name]));
  const short = name => {
    const [before, path] = splitName(name), top = /^[^.[]*/u.exec(path)[0], more = path.slice(top.length);
    if (before) return before === 'java.lang' || (isLibrary ? before === file.package && own.get(top) === top : packages.has(before) || single.get(top) === `${before}.${top}`) ? path : name;
    if (own.has(top)) return own.get(top) + more;
    if (single.has(top)) { const [there, inside] = splitName(single.get(top)); return (isLibrary && there !== 'java.lang' ? single.get(top) : inside) + more; }
    return isLibrary && /^\p{Lu}/u.test(top) && file.package && file.package !== 'java.lang' && !hasStar && !LANG.has(top) ? `${file.package}.${name}` : name;
  };
  return { uri, short, isLibrary, isLocal: name => locals.has(name) };
}
/** What a link names: Type, Type#member(Types), #member, and the text behind it. */
function referenceAt({ text, at }, from, to, names) {
  while (from < to && /\s/u.test(text[from])) from++;
  let end = from;
  for (let depth = 0; end < to && (depth || !/\s/u.test(text[end])); end++) { if ('(<'.includes(text[end])) depth++; else if (')>'.includes(text[end])) depth--; }
  const word = text.slice(from, end), parts = /^(?:[\p{L}\p{N}_.$-]+\/)?([\p{L}\p{N}_.$]*)(?:<[^#]*>)?(?:#{1,2}([\p{L}\p{N}_$<>-]+)?(?:\(([^)]*)\))?)?$/u.exec(word);
  if (!parts || !parts[1] && !parts[2]) return undefined;
  const [, type, own, parameters] = parts, hash = word.indexOf('#'), member = word.includes('##') ? undefined : own, types = parameters?.split(',').map(item => item.trim().split(/\s+/u)[0]).filter(Boolean) ?? [];
  const shown = [type && names.short(type), member && member + (parameters === undefined ? '' : `(${types.map(names.short).join(', ')})`)].filter(Boolean).join('.');
  const place = member ? from + hash + 1 : from + (hash < 0 ? word : word.slice(0, hash)).replace(/<[\s\S]*$/u, '').search(/[^./]*$/u);
  return { shown, label: text.slice(end, to).replace(/\s+/gu, ' ').trim(), end, to: { uri: names.uri, at: at[place], name: member ?? type.split('.').at(-1), ...parameters === undefined ? {} : { count: types.length } } };
}
const linkOf = ({ label, shown, to }, isCode, text = decoded(label) || shown) => node('a', isCode ? node('code', text) : text, { to });

/** The nodes of a part of a comment. valueOf: what {@value} shows for a name, or for the constant itself. */
function nodesOf(comment, from, to, names, valueOf) {
  const { text } = comment, root = node('root', []), open = [root];
  const put = item => {
    const list = open.at(-1).c;
    if (typeof item === 'string' && typeof list.at(-1) === 'string') list[list.length - 1] += item; else if (item) list.push(item);
  };
  const close = (tags, stops = []) => {
    for (let index = open.length - 1; index > 0 && !stops.includes(open[index].t); index--) if (tags.includes(open[index].t)) { open.length = index; return; }
  };
  const start = (tag, more) => {
    if (BLOCKS.has(tag)) close(['p'], AROUND);
    if (CLOSES[tag]) close(...CLOSES[tag]);
    const item = node(tag, [], more); put(item);
    if (tag !== 'br' && tag !== 'hr') open.push(item);
  };
  const inline = (name, begin, end) => {
    while (begin < end && /\s/u.test(text[begin])) begin++;
    const body = text.slice(begin, end);
    if (name === 'code') return [node('code', body)];
    if (name === 'literal') return [body];
    if (name === 'link' || name === 'linkplain') { const found = referenceAt(comment, begin, end, names); return [found ? linkOf(found, name === 'link') : body]; }
    if (name === 'value') {
      const found = body.trim() ? referenceAt(comment, begin, end, names) : undefined, value = body.trim() && !found ? undefined : valueOf?.(found);
      return value ? [value.to ? node('a', value.text, { to: value.to }) : value.text] : [found ? linkOf(found, true) : body];
    }
    if (name === 'inheritDoc') return [node('inherit', [])];
    if (name === 'snippet') { const code = snippet(body); return code ? [node('block', code)] : []; }
    if (name === 'return') return [node('returns', nodesOf(comment, begin, end, names, valueOf))];
    if (name === 'docRoot') return ['..'];
    if (name === 'index') return [/^"([^"]*)"/u.exec(body)?.[1] ?? /^\S*/u.exec(body)[0]];
    if (name === 'systemProperty') return [node('code', body.trim())];
    return [...name === 'summary' ? [] : [`@${name} `], ...nodesOf(comment, begin, end, names, valueOf)];
  };
  for (let index = from; index < to;) {
    if (text.startsWith('{@', index)) {
      const end = closing(text, index, to), name = /^\{@([\p{L}\p{N}_.-]+)/u.exec(text.slice(index, index + 80))?.[1];
      if (end > 0 && name) { for (const item of inline(name, index + 2 + name.length, end - 1)) put(item); index = end; continue; }
    }
    if (text.startsWith('<!--', index)) { const end = text.indexOf('-->', index); index = end < 0 || end > to ? to : end + 3; continue; }
    const tag = text[index] === '<' ? TAG.exec(text.slice(index, Math.min(to, index + 2000))) : undefined;
    if (tag) {
      const [whole, isEnd, word, attributes] = tag, name = word.toLowerCase(), known = TAGS[name]; index += whole.length;
      if (['pre', 'script', 'style'].includes(name) && !isEnd) {
        const rest = text.slice(index, to), end = new RegExp(`</${name}\\s*>`, 'iu').exec(rest), stop = end ? index + end.index : to;
        if (name === 'pre') {
          const inner = nodesOf(comment, index, stop, names, valueOf); close(['p'], AROUND);
          put(/^\s*(?:\{@code\b|<code\b)/iu.test(rest) || open.at(-1).t === 'blockquote' ? node('block', dedented(flat(inner))) : node('pre', inner));
        }
        index = end ? stop + end[0].length : to;
      } else if (known && isEnd) close([known]);
      else if (known) {
        const href = known === 'a' ? /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/iu.exec(attributes) : undefined, address = decoded(href?.[1] ?? href?.[2] ?? '');
        start(known, /^https?:\/\//iu.test(address) ? { href: address } : undefined);
      }
      continue;
    }
    let next = index + 1; while (next < to && text[next] !== '<' && text[next] !== '{') next++;
    put(decoded(text.slice(index, next))); index = next;
  }
  return root.c.map(tidy);
}
/** A quotation around nothing but code is that code. */
function tidy(item) {
  if (typeof item === 'string') return item;
  const own = { ...item, c: item.c.map(tidy) }, inside = own.c.filter(child => typeof child !== 'string' || child.trim());
  return own.t === 'blockquote' && inside.length === 1 && ['block', 'pre'].includes(inside[0].t) ? node('block', dedented(flat(inside[0].c))) : own;
}

/** The parts of a comment: its text and what its tags say. */
function documentationOf(file, range, names, valueOf) {
  if (!range) return undefined;
  const comment = commentText(file.text, range), nodes = (from, to) => nodesOf(comment, from, to, names, valueOf), [main, ...tags] = tagsOf(comment);
  const found = { main: nodes(main.from, main.to), params: new Map(), typeParams: new Map(), throws: [], see: [], since: [], version: [], authors: [], custom: [] };
  // {@return …} is the text and what the method returns at once.
  const short = found.main.findIndex(item => item.t === 'returns');
  if (short >= 0) { found.returns = found.main[short].c; found.main.splice(short, 1, 'Returns ', ...found.returns, '.'); }
  for (const { name, from, to } of tags) {
    const word = /^\s*(<?)([\p{L}\p{N}_$]+)>?/u.exec(comment.text.slice(from, to)), reference = () => referenceAt(comment, from, to, names);
    if (name === 'param') { if (word) (word[1] ? found.typeParams : found.params).set(word[2], nodes(from + word[0].length, to)); }
    else if (name === 'return' || name === 'returns') found.returns ??= nodes(from, to);
    else if (name === 'throws' || name === 'exception') { const type = reference(); if (type) found.throws.push({ name: type.to.name, link: linkOf(type, true, type.shown), text: nodes(type.end, to) }); }
    else if (name === 'see') {
      const body = comment.text.slice(from, to).trim(), place = /^["<]/u.test(body) ? undefined : reference();
      found.see.push(place ? linkOf(place, true) : body.startsWith('"') ? decoded(body) : node('span', trimmed(nodes(from, to))));
    } else if (name === 'since' || name === 'version') found[name].push(nodes(from, to));
    else if (name === 'author') found.authors.push(nodes(from, to));
    else if (['deprecated', 'apiNote', 'implSpec', 'implNote'].includes(name)) found[name] ??= nodes(from, to);
    else if (!/^(?:serial(?:Data|Field)?|hidden)$/u.test(name)) found.custom.push([name, nodes(from, to)]);
  }
  return found;
}

module.exports = { documentationOf, flat, isBlank, namesOf, node, pathOf, trimmed };
