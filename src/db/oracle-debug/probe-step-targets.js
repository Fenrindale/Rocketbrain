'use strict';

const { identifier } = require('./probe-transport');

const delimiter = new Map([['[', ']'], ['{', '}'], ['(', ')'], ['<', '>']]);
const lexicalToken = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|n?q'[^\s]|'(?:''|[^'])*(?:'|$)|"(?:""|[^"])*(?:"|$)|[a-z][a-z0-9_$#]*|\s+|./giu;

function oracleSourceTokens(source, lastLine = Infinity) {
  const tokens = [];
  const scanner = new RegExp(lexicalToken);
  let line = 1, lineOffset = 0;
  for (let match; (match = scanner.exec(source));) {
    let raw = match[0];
    if (/^n?q'[^\s]$/iu.test(raw)) {
      const opening = raw.at(-1);
      const closer = (delimiter.get(opening) || opening) + "'";
      const end = source.indexOf(closer, scanner.lastIndex);
      scanner.lastIndex = end < 0 ? source.length : end + closer.length;
      raw = source.slice(match.index, scanner.lastIndex);
    } else if (!/^(?:\s|--|\/\*)/u.test(raw)) {
      tokens.push({ text: raw.toUpperCase(), line, column: match.index - lineOffset + 1 });
    }
    for (let offset = raw.indexOf('\n'); offset >= 0; offset = raw.indexOf('\n', offset + 1)) {
      line++;
      lineOffset = match.index + offset + 1;
    }
    if (line > lastLine + 1) break;
  }
  return tokens;
}

function stepTargets(source, owner, activeLine) {
  const tokens = oracleSourceTokens(source, activeLine);
  const occurrences = new Map();
  for (let i = 0; i + 1 < tokens.length; i++) {
    const current = tokens[i];
    if (current.line === activeLine && identifier.test(current.text) && tokens[i + 1].text === '(') {
      occurrences.set(current.text, (occurrences.get(current.text) || 0) + 1);
    }
  }
  const candidates = [];
  // An owned standalone call must be explicitly qualified. Probe reports a
  // program unit and line, so repeated calls to that unit cannot be separated.
  for (let i = 0; i + 3 < tokens.length; i++) {
    const [schema, dot, name, open] = tokens.slice(i, i + 4);
    if (schema.line !== activeLine || schema.text !== owner || dot.text !== '.' || occurrences.get(name.text) !== 1 ||
        open.text !== '(' || name.line !== activeLine || tokens[i - 1]?.text === '.' || tokens[i - 1]?.text === '@') continue;
    candidates.push({ name: name.text, column: name.column });
  }
  return candidates.slice(0, 8);
}

module.exports = { oracleSourceTokens, stepTargets };
