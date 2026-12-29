'use strict';

const { dialectOf, tokenize } = require('./syntax/tokens');

// Work on the original token spelling. A conversion to Number would lose large integers and leading zeroes.
function sqlNumberFolds(text, dialect, sqlMode = []) {
  if (text.length > 256 * 1024 || !/\d{6}|0x[\da-fA-F]{6}/.test(text)) return [];
  const modes = { ansiQuotes: sqlMode?.some(mode => /^ANSI(?:_QUOTES)?$/iu.test(mode)), plainBackslash: sqlMode?.includes('NO_BACKSLASH_ESCAPES') };
  const { tokens, open } = tokenize(text, dialectOf(dialect), modes);
  if (open) return [];
  let line = 0, lineStart = 0, nextLine = text.indexOf('\n');
  const folds = [];
  for (const { kind, start, end, value, isData } of tokens) {
    if (kind !== 'number' || isData || value.length > 256 || /[\p{L}\p{N}_$]/u.test(text[end] ?? '')) continue;
    const hex = /^0x[\da-fA-F]{6,}$/.test(value);
    if (!hex && !/^\d{6,}$/.test(value)) continue;
    const digits = hex ? value.slice(2) : value, width = hex ? 4 : 3;
    let i = digits.length % width || width, placeholder = (hex ? '0x' : '') + digits.slice(0, i);
    for (; i < digits.length; i += width) placeholder += '_' + digits.slice(i, i + width);
    while (nextLine >= 0 && nextLine < start) {
      line++;
      lineStart = nextLine + 1;
      nextLine = text.indexOf('\n', lineStart);
    }
    folds.push({ kind: 'numericUnderscores', startLine: line, endLine: line, startCharacter: start - lineStart, endCharacter: end - lineStart, placeholder });
    if (folds.length === 2000) break;
  }
  return folds;
}

module.exports = { sqlNumberFolds };
