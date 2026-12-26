'use strict';

const WORDS = /--.*|\/\*[^]*?\*\/|'(?:[^'\\]|\\.|'')*'|`(?:[^`]|``)*`|"(?:[^"]|"")*"|\[[^\]]*\]|[\p{L}\p{N}_$]+|\S/gu;
const wordsOf = sql => (sql.match(WORDS) ?? []).filter(word => !/^(?:--|\/\*|')/u.test(word));
const same = (word, ...names) => names.includes(word?.toUpperCase());

/** The last part of a name that may have schemas in front, without its quotes. */
function nameAt(words, at) {
  while (words[at + 1] === '.') at += 2;
  const word = words[at] ?? '';
  return (/^[`"[]/u.test(word) ? word.slice(1, -1).replace(/(["`])\1/gu, '$1') : word).toLowerCase();
}

/**
 * Whether statements that change a data source only make what is not there yet: views, schemas, and tables with their indexes and triggers. Such
 * statements wait for no transaction. A foreign key to a table that was there does, since the server locks that table for it.
 */
function makesOnlyNew(statements) {
  const made = new Set();
  return statements.every(sql => {
    const words = wordsOf(sql);
    // It chooses the schema of the statements behind it and waits for nobody.
    if (same(words[0], 'USE')) return true;
    const kind = words.findIndex(word => same(word, 'TABLE', 'VIEW', 'SCHEMA', 'DATABASE', 'INDEX', 'TRIGGER'));
    if (!same(words[0], 'CREATE') || kind < 0 || words.slice(1, kind).some(word => same(word, 'REPLACE', 'ALTER'))) return false;
    if (same(words[kind], 'INDEX', 'TRIGGER')) {
      const on = words.findIndex((word, at) => at > kind && same(word, 'ON'));
      return on > 0 && made.has(nameAt(words, on + 1));
    }
    if (!same(words[kind], 'TABLE')) return true;
    made.add(nameAt(words, same(words[kind + 1], 'IF') ? kind + 4 : kind + 1));
    return words.every((word, at) => !same(word, 'REFERENCES') || made.has(nameAt(words, at + 1)));
  });
}

module.exports = { makesOnlyNew };
