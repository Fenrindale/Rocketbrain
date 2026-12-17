'use strict';

// An XML document as a tree whose nodes know where they stand in the text. Only well-formed documents are read; what is wrong is
// told with its place. Entities of a DTD inside the document are known, files named by it are not fetched.

const start = /[\p{L}_:]/u, spaces = /[ \t\r\n]/u;
const named = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

class XmlProblem extends Error { constructor(message, at) { super(message); this.name = 'XmlProblem'; this.at = at; } }

function readXml(text) {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0, count = 0; const entities = new Map();
  const fail = (message, place = at) => { throw new XmlProblem(message, place); };
  const blank = () => { const from = at; while (at < text.length && spaces.test(text[at])) at++; return at > from; };
  const name = what => {
    const from = at; if (at >= text.length || !start.test(String.fromCodePoint(text.codePointAt(at)))) fail(`${what} is missing here`);
    const found = /^[\p{L}\p{N}\p{M}_:.·-]+/u.exec(text.slice(at, at + 1000)); at += found[0].length; return { name: found[0], from, to: at };
  };
  const until = (end, what) => { const found = text.indexOf(end, at); if (found < 0) fail(`${what} has no end`); const value = text.slice(at, found); at = found + end.length; return value; };
  const decode = (value, from, depth = 0) => value.replace(/&([^;\s&<]*)(;?)/gu, (whole, code, end, offset) => {
    const place = from + offset; if (!end || !code) fail('"&" begins an entity and must be written as &amp; here', place);
    if (code[0] === '#') { const number = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)); if (!Number.isInteger(number) || number < 1 || number > 0x10ffff) fail(`The character &${code}; does not exist`, place); return String.fromCodePoint(number); }
    if (Object.hasOwn(named, code)) return named[code];
    const own = entities.get(code); if (own === undefined) fail(`The entity &${code}; is not declared`, place);
    return own === null || depth > 8 ? '' : decode(own, place, depth + 1);
  });
  const root = { type: 'document', name: '', local: '', uri: '', value: '', from: 0, to: text.length, children: [], attributes: [], scope: { xml: 'http://www.w3.org/XML/1998/namespace' } };
  const add = (parent, node) => { node.parent = parent; node.order = ++count; parent.children.push(node); return node; };
  const qualify = (node, scope, plain) => {
    const cut = node.name.indexOf(':'), prefix = cut < 0 ? '' : node.name.slice(0, cut); node.prefix = prefix; node.local = cut < 0 ? node.name : node.name.slice(cut + 1);
    node.uri = prefix ? scope[prefix] ?? fail(`The namespace prefix "${prefix}" is not declared`, node.nameFrom ?? node.from) : plain ? '' : scope[''] ?? '';
  };
  const doctype = () => {
    const from = at; at += 9; if (!blank()) fail('A blank is missing after DOCTYPE'); const { name: own } = name('The name of the root element'); let inner = '', innerFrom = -1;
    while (at < text.length && text[at] !== '>' && text[at] !== '[') { if (text[at] === '"' || text[at] === "'") { const quote = text[at++]; until(quote, 'The address of the DTD'); } else at++; }
    if (text[at] === '[') {
      innerFrom = ++at;
      while (text[at] !== ']') { if (at >= text.length) fail('The declarations have no end', from); if (text.startsWith('<!--', at)) { at += 4; until('-->', 'A comment'); } else if (text[at] === '"' || text[at] === "'") { const quote = text[at++]; until(quote, 'A quoted text'); } else at++; }
      inner = text.slice(innerFrom, at++); blank();
    }
    if (text[at++] !== '>') fail('The DOCTYPE has no end', from);
    for (const found of inner.matchAll(/<!ENTITY\s+([^\s%]+)\s+(?:"([^"]*)"|'([^']*)'|(?:SYSTEM|PUBLIC)\b[^>]*)\s*>/gu)) if (!entities.has(found[1])) entities.set(found[1], found[2] ?? found[3] ?? null);
    root.doctype = { name: own, from, to: at, inner, innerFrom };
  };
  let parent = root, textNode;
  const word = (value, from, to) => {
    if (!value) return; if (textNode) { textNode.value += value; textNode.to = to; return; }
    if (parent === root) { if (value.trim()) fail('Text can only stand inside the root element', from); return; }
    textNode = add(parent, { type: 'text', name: '#text', local: '', uri: '', value, from, to });
  };
  while (at < text.length) {
    const from = at;
    if (text[at] !== '<') {
      const next = text.indexOf('<', at), to = next < 0 ? text.length : next, raw = text.slice(at, to), wrong = raw.indexOf(']]>'); if (wrong >= 0) fail('"]]>" cannot stand in a text', at + wrong);
      at = to; word(parent === root ? raw : decode(raw, from), from, to); continue;
    }
    if (text.startsWith('<![CDATA[', at)) { at += 9; const value = until(']]>', 'A CDATA section'); if (parent === root) fail('A CDATA section can only stand inside the root element', from); word(value, from, at); continue; }
    if (text.startsWith('<!--', at)) { at += 4; const value = until('--', 'A comment'); if (text[at++] !== '>') fail('"--" cannot stand in a comment', at - 3); textNode = undefined; add(parent, { type: 'comment', name: '#comment', local: '', uri: '', value, from, to: at }); continue; }
    if (text.startsWith('<?', at)) {
      at += 2; const target = name('The name of the instruction').name, value = until('?>', 'The instruction').trim(); textNode = undefined;
      if (target.toLowerCase() === 'xml') { if (from > 1 || from === 1 && text.charCodeAt(0) !== 0xfeff) fail('The XML declaration must stand at the start', from); root.declaration = { from, to: at }; }
      else add(parent, { type: 'instruction', name: target, local: target, uri: '', value, from, to: at }); continue;
    }
    if (text.startsWith('<!DOCTYPE', at)) { if (parent !== root || root.doctype || root.children.some(node => node.type === 'element')) fail('The DOCTYPE must stand before the root element'); doctype(); continue; }
    textNode = undefined;
    if (text[at + 1] === '/') {
      at += 2; const own = name('The name of the element'); blank(); if (parent === root) fail(`</${own.name}> closes nothing`, from);
      if (own.name !== parent.name) fail(`</${own.name}> stands where </${parent.name}> is expected`, from); if (text[at++] !== '>') fail('">" is missing here', at - 1);
      parent.closeFrom = from; parent.to = at; parent = parent.parent; continue;
    }
    at++; const own = name('The name of an element'), node = { type: 'element', name: own.name, from, nameFrom: own.from, nameTo: own.to, to: 0, children: [], attributes: [], value: '' };
    if (parent === root && root.children.some(item => item.type === 'element')) fail('A document has only one root element', from);
    add(parent, node); let scope = parent.scope;
    for (;;) {
      const space = blank(); if (at >= text.length) fail(`<${node.name}> has no end`, from);
      if (text[at] === '>' || text.startsWith('/>', at)) break; if (!space) fail('A blank is missing before the attribute');
      const key = name('The name of an attribute'); blank(); if (text[at] !== '=') fail(`The attribute ${key.name} has no value`, key.from); at++; blank();
      const quote = text[at]; if (quote !== '"' && quote !== "'") fail(`The value of ${key.name} must stand in quotes`); const valueFrom = ++at, raw = until(quote, `The value of ${key.name}`), less = raw.indexOf('<'); if (less >= 0) fail('"<" cannot stand in a value', valueFrom + less);
      if (node.attributes.some(item => item.name === key.name)) fail(`The attribute ${key.name} stands here twice`, key.from);
      node.attributes.push({ type: 'attribute', name: key.name, value: decode(raw.replace(/[\t\r\n]/gu, ' '), valueFrom), from: key.from, to: at, valueFrom, valueTo: at - 1, parent: node, order: ++count });
    }
    const declared = node.attributes.filter(item => item.name === 'xmlns' || item.name.startsWith('xmlns:')); if (declared.length) scope = { ...scope, ...Object.fromEntries(declared.map(item => [item.name.slice(6), item.value])) };
    node.scope = scope; qualify(node, scope, false); node.attributes = node.attributes.filter(item => { if (declared.includes(item)) return false; qualify(item, scope, true); return true; }); if (declared.length) node.declared = declared;
    node.openTo = at + (text[at] === '/' ? 2 : 1); if (text[at] === '/') { at += 2; node.to = at; node.empty = true; } else { at++; parent = node; }
  }
  if (parent !== root) fail(`<${parent.name}> has no end`, parent.from);
  root.root = root.children.find(node => node.type === 'element'); if (!root.root) fail('The document has no root element', text.length);
  return root;
}

// The line and column of an offset, both from 1.
function placesIn(text) {
  const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return { line: low + 1, column: offset - starts[low] + 1 }; };
}

module.exports = { XmlProblem, placesIn, readXml };
