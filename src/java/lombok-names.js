'use strict';

// Lombok makes names from other names: the methods of a builder, "with" and a field, accessors with a prefix. The engine does not change them with
// the name they come from, and the next build calls them otherwise. Whoever renamed something is told when uses of the old ones are left.

const { isInner } = require('./forgotten-usages');
const { javaFile, partsAround } = require('./java-syntax');

const upper = text => text.charAt(0).toUpperCase() + text.slice(1), lower = text => text.charAt(0).toLowerCase() + text.slice(1);
const plain = text => text.replace(/\$/gu, '\\$'), IS_TEXT = /^["']/u;
/** The code of a file with one blank between its words and signs, without comments and without what stands in quotes. */
const codeOf = tokens => ` ${tokens.map(token => IS_TEXT.test(token.value) ? '""' : token.value).join(' ')} `;

/** What stands in the brackets behind an annotation, for each time it is there. */
const annotations = (text, name) => [...text.matchAll(new RegExp(`@\\s*(?:[\\w$]+\\s*\\.\\s*)*${name}\\b\\s*(?:\\(([^)]*)\\))?`, 'gu'))].map(([, inner = '']) => inner);

/**
 * How the uses of names look that Lombok makes from the one at a place of a file. The words are for a first look at a text; owner is the class
 * that has to be named in a file where only a common method name would tell. Nothing where no such name is made.
 */
function madeNames(text, offset) {
  if (!/\blombok\b/u.test(text)) return undefined;
  const { parts, tokens } = javaFile(text), name = tokens.find(token => token.start === offset)?.value, around = partsAround(parts, offset); if (!name) return undefined;
  const has = kind => annotations(text, kind).length > 0, isBuilt = has('(?:Super)?Builder'), found = [], add = (word, pattern, isCommon = false) => found.push({ word, pattern: new RegExp(pattern, 'u'), isCommon });
  const type = around.find(node => node.type === 'type'), owner = type && text.slice(...type.name), call = word => ` \\. ${plain(word)} \\( `;
  if (type?.name[0] === offset) { if (isBuilt) add(`${name}Builder`, ` ${plain(name)}Builder `); } else {
    const method = around.find(node => node.type === 'method');
    if (method?.name?.[0] === offset) return undefined;
    // A parameter counts when the builder is made from its method.
    if (isInner(text, offset) && !(method?.parameters.some(item => item.name[0] === offset) && /@\s*(?:lombok\s*\.\s*)?Builder\b/u.test(text.slice(method.start, method.name?.[0])))) return undefined;
    if (isBuilt) for (const word of [name, `clear${upper(name)}`, ...has('Singular') && /[^s]s$/u.test(name) ? [name.slice(0, -1)] : []]) add(word, `${call(word)}${word.startsWith('clear') ? '' : '(?!\\) )'}`, true);
    if (has('With')) for (const word of new Set([name, name.replace(/^is(?=\P{Ll})/u, '')])) add(`with${upper(word)}`, call(`with${upper(word)}`));
    if (has('FieldNameConstants')) add(name, ` Fields \\. ${plain(name)} `);
    for (const inner of annotations(text, 'Accessors')) {
      const own = [...(/\bprefix\s*=\s*(\{[^}]*\}|"[^"]*")/u.exec(inner)?.[1] ?? '').matchAll(/"([^"]+)"/gu)].map(([, item]) => item).find(item => name.startsWith(item) && !/^\p{Ll}/u.test(name.slice(item.length))), base = own ? name.slice(own.length) : name;
      if (/\bfluent\s*=\s*true\b/u.test(inner)) add(lower(base), call(lower(base)), true);
      else if (own) for (const kind of ['get', 'set', 'is']) add(kind + base, call(kind + base), true);
    }
  }
  return found.length ? { owner, found } : undefined;
}
/** Whether a file uses such a name. */
function usesMade(text, { owner, found }) {
  const near = found.filter(item => text.includes(item.word)); if (!near.length) return false;
  const code = codeOf(javaFile(text).tokens), isNamed = code.includes(` ${owner} `);
  return near.some(item => (!item.isCommon || isNamed) && item.pattern.test(code));
}

module.exports = { madeNames, usesMade };
