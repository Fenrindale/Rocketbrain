'use strict';

// Puts one more member into an object of a JSON text without changing the rest of it.

// The objects of a text with the places of their members; throws when the text is no JSON.
function readJson(text) {
  JSON.parse(text); let at = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
  const blank = () => { while (/\s/u.test(text[at] ?? '')) at++; };
  const word = () => { const start = at; at++; while (text[at] !== '"') at += text[at] === '\\' ? 2 : 1; at++; return JSON.parse(text.slice(start, at)); };
  const value = () => {
    blank(); const start = at;
    if (text[at] === '"') word();
    else if (text[at] === '{' || text[at] === '[') {
      const open = text[at++], members = [], close = open === '{' ? '}' : ']';
      for (blank(); text[at] !== close; blank()) {
        if (text[at] === ',') { at++; continue; }
        const key = open === '{' ? word() : undefined; if (open === '{') { blank(); at++; }
        members.push({ key, value: value() });
      }
      at++; return { start, end: at, ...(open === '{' && { members }) };
    } else while (at < text.length && !/[\s,\]}]/u.test(text[at])) at++;
    return { start, end: at };
  };
  return value();
}
const quoted = key => JSON.stringify(key).replace(/[\\$}]/gu, '\\$&');

// Where a snippet goes: at the end of the object that `keys` lead to. Objects on the way that are missing are made around it.
function insertion(text, keys, snippet) {
  let node = readJson(text), depth = 0; if (!node.members) throw Error('The file does not hold an object');
  while (depth < keys.length) { const next = node.members.findLast(member => member.key === keys[depth])?.value; if (!next) break; if (!next.members) throw Error(`${keys[depth]} is no object`); node = next; depth++; }
  const inside = text => text.split('\n').join('\n  '), body = keys.slice(depth).reduceRight((inner, key) => `${quoted(key)}: {\n  ${inside(inner)}\n}`, snippet), last = node.members.at(-1);
  return last ? { start: last.value.end, end: last.value.end, snippet: `,\n${body}` } : { start: node.start, end: node.end, snippet: `{\n  ${inside(body)}\n\\}` };
}

module.exports = { insertion, readJson };
