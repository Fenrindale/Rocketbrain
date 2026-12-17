'use strict';

// Empty sections of Java code, which the Java engine only reports without saying what kind they are: catch, finally, and the bodies of
// if, else and loops that are an empty block. An empty statement, as in "if (late);", comes from the engine.

const { lexJava } = require('../spring/java');

const LIMIT = 1024 * 1024;

// What stands between two offsets is only space, or also a comment.
function emptyBlocks(text, { catchComments = true, emptyBodies = true, bodyComments = false } = {}) {
  if (typeof text !== 'string' || text.length > LIMIT) return [];
  const { tokens } = lexJava(text), found = [], closing = new Map(), open = [];
  tokens.forEach((token, index) => {
    if (token.kind !== 'symbol') return;
    if (token.text === '(') open.push(index);
    else if (token.text === ')' && open.length) closing.set(open.pop(), index);
  });
  const add = (rule, token, body, commentsCount) => {
    const first = tokens[body], last = tokens[body + 1];
    if (first?.text !== '{' || last?.text !== '}' || commentsCount && text.slice(first.end, last.start).trim()) return;
    found.push({ rule, start: token.start, end: token.end });
  };
  tokens.forEach((token, index) => {
    if (token.kind !== 'id' || tokens[index - 1]?.text === '.') return;
    const after = tokens[index + 1]?.text === '(' ? closing.get(index + 1) : undefined;
    // A name that says so means that the exception is of no interest.
    if (token.text === 'catch' && after !== undefined) { if (!/^(?:ignored?|_)$/u.test(tokens[after - 1].text)) add('emptyCatch', token, after + 1, catchComments); }
    else if (token.text === 'finally') add('emptyFinally', token, index + 1, false);
    else if (!emptyBodies) return;
    else if (['if', 'for', 'while'].includes(token.text) && after !== undefined) add('emptyIf', token, after + 1, bodyComments);
    else if (token.text === 'else' || token.text === 'do') add('emptyIf', token, index + 1, bodyComments);
  });
  return found;
}

module.exports = { emptyBlocks };
