'use strict';

// Whether a word that stands alone at a place of a Java file would mean a variable, a parameter or a field that is written near it. A rename that
// puts this word there says something else than before, and often still compiles. Fields that come from a class above are not looked for.

const { partsAround } = require('./java-syntax');

const NO_TYPE = new Set(['return', 'new', 'throw', 'case', 'else', 'assert', 'yield', 'instanceof', 'do']), BEHIND = new Set(['=', ';', ',', '[', ':', ')', '->', '&&', '||', '?']);
/** Whether a variable of this name is declared between two places: it stands behind its type, or behind the comma after another one. depth: how many brackets are open there. */
function declares(tokens, from, to, name, depth = 0) {
  let open = 0;
  return tokens.some(({ value, start, end }, at) => {
    if (start < from || end > to) return false; if (/^[([{]$/u.test(value)) open++; else if (/^[)\]}]$/u.test(value)) open--;
    if (value !== name || !BEHIND.has(tokens[at + 1]?.value)) return false; const before = tokens[at - 1]?.value ?? '';
    return before === ',' ? open === depth : ['>', ']', '...'].includes(before) || /^[\p{L}\p{Nl}_$]/u.test(before) && !NO_TYPE.has(before);
  });
}
/**
 * What a word means at a place, when it is not a field of `owner`: 'variable' for a variable or a parameter, 'field' for a field of a type around
 * the place. owner: the type whose own members don't count, nor what stands around it.
 */
function meaningAt({ tokens, parts, text }, offset, name, owner) {
  if (!tokens.some(token => token.value === name)) return undefined; const headerOf = (node, end) => declares(tokens, node.start, end, name, 1);
  for (const node of partsAround(parts, offset)) {
    if (node === owner) return undefined;
    const isIt = node.type === 'method' ? node.parameters.some(item => text.slice(...item.name) === name)
      : node.type === 'lambda' ? node.body.start <= offset && tokens.some(token => token.value === name && token.start >= node.start && token.end <= node.body.start)
      : ['for', 'catch'].includes(node.type) ? headerOf(node, node.body.start) : node.type === 'try' ? offset < node.body.end && headerOf(node, node.body.start)
      : ['block', 'case'].includes(node.type) ? (node.type === 'case' && headerOf(node, node.bodyStart)) || (node.statements ?? []).some(item => item.type === 'declaration' && item.start < offset && declares(tokens, item.start, item.end, name)) : false;
    if (isIt) return 'variable';
    // The name behind "instanceof" goes on behind the brackets and even behind the statement.
    if (node.type === 'method' && parts.some(item => item.type === 'instanceof' && item.start >= node.start && item.end <= offset && text.slice(item.start, item.end).endsWith(name) && declares(tokens, item.start, item.end, name))) return 'variable';
    if (node.type === 'class-body' && node.parent !== owner && node.members.some(item => item.type === 'field' && item.names.some(own => text.slice(...own) === name))) return 'field';
  }
  return undefined;
}

module.exports = { meaningAt };
