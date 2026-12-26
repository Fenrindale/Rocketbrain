'use strict';

// Reads a whole SQL script into trees, in any dialect and with the bodies of its routines, for the inspections (src/inspections/sql). It is
// the larger sister of sql-tree.js, which the intentions use. Nothing is sent anywhere and nothing is guessed: a statement with a part that
// is not known has no tree, and in the body of a routine such a statement alone is an `unknown` node.
// The kinds of nodes and what they hold are listed at the head of expressions.js, queries.js, definitions.js and routines.js.

const { dialectOf, tokenize } = require('./tokens');
const { Node, childrenOf, walk } = require('./reader');
const { Routines } = require('./routines');

/**
 * { text, dialect, tokens, comments: [{ start, end }], open, statements: [{ start, end, from, to, tree }] }. from and to are the numbers of its
 * tokens, without the semicolon. open: a quoted text or a comment has no end, so nothing is read. Every node knows its parent.
 */
function parseScript(text, options) { const steps = parseSteps(text, options); for (;;) { const { done, value } = steps.next(); if (done) return value; } }
/** The same with a pause behind each statement, which it gives: a generator that gives the script at its end. */
function* parseSteps(text, { dialect, ansiQuotes = false, plainBackslash = false } = {}) {
  const own = dialectOf(dialect), { tokens, comments, open } = tokenize(text, own, { ansiQuotes, plainBackslash });
  const read = { text, dialect: own, tokens, comments, open, statements: [] }; if (open) return read;
  const known = comments.length;
  for (const statement of new Routines(text, tokens, { dialect: own, comments }).statementsOf()) {
    if (statement.tree) walk(statement.tree, node => { for (const child of childrenOf(node)) child.parent = node; }); read.statements.push(statement); yield statement;
  }
  // Those in the bodies of PostgreSQL were found later than the text behind them.
  if (comments.length > known) comments.sort((a, b) => a.start - b.start); return read;
}

module.exports = { Node, childrenOf, dialectOf, parseScript, parseSteps, walk };
