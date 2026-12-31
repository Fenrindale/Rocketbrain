'use strict';

// The text of a pom.xml while somebody writes it (docs/desktop-05770-build-files.md): its elements with their places, also when some are not
// closed yet, and what stands at the caret. pomTree of dependency-builds.js reads finished files alone and says no to all others.

const PART = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<![^>]*(?:>|$)|<(\/?)([\p{L}_][\p{L}\p{N}_:.-]*)((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/gu;
const ENTITIES = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };
const plain = value => value.replace(/&(?:(quot|amp|lt|gt|apos)|#(\d{1,7})|#x([\da-f]{1,6}));/giu, (whole, name, ten, hex) => {
  if (name) return ENTITIES[name.toLowerCase()];
  const code = ten ? Number(ten) : parseInt(hex, 16); return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
const xml = value => String(value).replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const MOST = 20_000;

/**
 * The elements of a text: { name, start, open, close, end, children, parent, isClosed }. open: where its content begins, close: where that
 * ends. An element without its closing tag ends where the one around it does.
 */
function readXml(text) {
  const root = { name: '', start: 0, open: 0, close: text.length, end: text.length, children: [], isClosed: true }, quiet = []; let now = root, count = 0;
  for (const found of text.matchAll(PART)) {
    const [all, closes, name, rest] = found, at = found.index, end = at + all.length;
    if (!name) { quiet.push([at, end, all.startsWith('<![CDATA[')]); continue; }
    if (closes) {
      let node = now; while (node !== root && node.name !== name) node = node.parent;
      if (node === root) continue;
      for (; now !== node; now = now.parent) { now.close = now.end = at; now.isClosed = false; }
      node.close = at; node.end = end; now = node.parent; continue;
    }
    if (++count > MOST) break;
    const isEmpty = /\/\s*$/u.test(rest), node = { name, start: at, open: end, close: end, end, children: [], parent: now, isClosed: true, ...isEmpty && { isEmpty } };
    now.children.push(node); if (!isEmpty) now = node;
  }
  for (; now !== root; now = now.parent) { now.close = now.end = text.length; now.isClosed = false; }
  return { root, quiet, text };
}
const child = (node, name) => node?.children.find(item => item.name === name);
const children = (node, name) => node?.children.filter(item => item.name === name) ?? [];
const at = (node, ...names) => names.reduce(child, node);
const pathOf = node => { const names = []; for (let now = node; now?.parent; now = now.parent) names.unshift(now.name); return names; };

/** What an element without others in it says: without comments, with the text of CDATA. '' for one that has elements or is not there. */
function valueOf(document, node) {
  if (!node || node.children.length && node.isClosed) return '';
  let value = '', from = node.open;
  for (const [start, end, isData] of document.quiet) {
    if (start < node.open || end > node.close) continue;
    value += plain(document.text.slice(from, start)); if (isData) value += document.text.slice(start + 9, end).replace(/\]\]>$/u, ''); from = end;
  }
  // An element that is not closed yet says what stands in its line.
  const rest = document.text.slice(from, node.close); return (value + plain(node.isClosed ? rest : /^[^\r\n<]*/u.exec(rest)[0])).trim();
}
const wordIn = (document, node, name) => valueOf(document, child(node, name));

/**
 * What stands at a place, undefined in a comment and where nothing can be completed.
 * { kind: 'tag', node, start, end, hasBracket } the name of a new element in `node`; { kind: 'close', node, start, end } the name behind </;
 * { kind: 'value', node, start, end, before } the text of an element, with what stands before the caret.
 */
function placeAt(document, offset) {
  const { text, root, quiet } = document;
  if (quiet.some(([start, end, isData]) => start < offset && (offset < end || !isData && offset === end && !/>$/u.test(text.slice(start, end))))) return undefined;
  const bracket = text.lastIndexOf('<', offset - 1), isIn = bracket >= 0 && !text.slice(bracket, offset).includes('>');
  let node = root;
  const limit = isIn ? bracket : offset;
  for (let next; (next = node.children.find(item => !item.isEmpty && item.open <= limit && limit <= item.close)); node = next);
  if (isIn) {
    const typed = /^<(\/?)([\p{L}_][\p{L}\p{N}_:.-]*)?$/u.exec(text.slice(bracket, offset)); if (!typed) return undefined;
    const rest = /^[\p{L}\p{N}_:.-]*/u.exec(text.slice(offset))[0], start = bracket + 1 + typed[1].length;
    if (typed[1]) return { kind: 'close', node, start, end: offset + rest.length, before: typed[2] ?? '' };
    return { kind: 'tag', node, start, end: offset + rest.length, before: typed[2] ?? '', hasBracket: true };
  }
  if (node === root) return undefined;
  // Behind an element that is not closed yet the next ones are no part of it.
  if (node.isClosed ? node.children.length : !/^[^\r\n<]*$/u.test(text.slice(node.open, offset))) {
    const before = /[\p{L}][\p{L}\p{N}.-]*$/u.exec(text.slice(node.open, offset))?.[0] ?? '';
    return { kind: 'tag', node, start: offset - before.length, end: offset, before, hasBracket: false };
  }
  // A comment before the word stays where it is.
  const first = Math.max(node.open, ...quiet.filter(([, end]) => end > node.open && end <= offset).map(([, end]) => end)), start = first + /^\s*/u.exec(text.slice(first, offset))[0].length;
  const rest = (node.isClosed ? /^[^<]*/u : /^[^\r\n<]*/u).exec(text.slice(offset))[0], end = offset + rest.trimEnd().length;
  return { kind: 'value', node, start, end, before: text.slice(start, offset) };
}

const lineStart = (text, offset) => text.lastIndexOf('\n', offset - 1) + 1, eolOf = text => text.includes('\r\n') ? '\r\n' : '\n';
const indentAt = (text, offset) => /^[ \t]*/u.exec(text.slice(lineStart(text, offset)))[0];

module.exports = { at, child, children, eolOf, indentAt, lineStart, pathOf, placeAt, readXml, valueOf, wordIn, xml };
