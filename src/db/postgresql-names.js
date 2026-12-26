'use strict';

const { quoteName } = require('./grid-statements');

/**
 * Whether a PostgreSQL server can hold this as the name of a schema, a table or a column. It keeps 63 bytes of a name, and how many of them a
 * letter takes depends on the encoding of the database. So this only refuses what is too long everywhere; the server compares the whole name.
 */
const isName = value => typeof value === 'string' && value !== '' && !value.includes('\0') && value.isWellFormed() && [...value].length <= 63;

/** The name as a statement takes it. Nothing in it can end the quotation marks. */
function quoted(name) {
  if (!isName(name)) throw Error('A PostgreSQL name has 1 to 63 characters.');
  return '"' + name.replaceAll('"', '""') + '"';
}

// What begins and what continues a name without quotation marks. To the server every character outside of ASCII is a letter, also a wide blank.
const START = 'A-Za-z_\\u0080-\\u{10ffff}', PART = START + '0-9$';

/** The name that stands for these letters without quotation marks: only A to Z become small ones. */
const folded = text => text.replace(/[A-Z]+/gu, letters => letters.toLowerCase());

/** Whether it depends on the encoding of the database what `folded` leaves of these letters: one with a byte for each letter makes small ones of all. */
const dependsOnEncoding = text => folded(text) !== text.toLowerCase();

// pg_get_keywords() of PostgreSQL 18: the words that stand for no column and no table without quotation marks, unless a dot is before them.
const WORDS = new Set(('all analyse analyze and any array as asc asymmetric authorization binary both case cast check collate collation column concurrently constraint create cross current_catalog current_date ' +
  'current_role current_schema current_time current_timestamp current_user default deferrable desc distinct do else end except false fetch for foreign freeze from full grant group having ilike in initially ' +
  'inner intersect into is isnull join lateral leading left like limit localtime localtimestamp natural not notnull null offset on only or order outer overlaps placing primary references returning right ' +
  'select session_user similar some symmetric system_user table tablesample then to trailing true union unique user using variadic verbose when where window with').split(' '));
const isWord = name => WORDS.has(name);

/** A text with everything that would break or turn its line as an escape. */
const oneLine = text => text.replace(/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, sign => '\\u' + sign.charCodeAt(0).toString(16).padStart(4, '0'));
/** The name for a message or a window, with quotation marks where a statement needs them. */
const shown = name => oneLine(quoteName(name, 'postgresql'));

module.exports = { isName, quoted, shown, oneLine, folded, dependsOnEncoding, isWord, START, PART };
