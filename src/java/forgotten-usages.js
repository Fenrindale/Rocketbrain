'use strict';

// The engine keeps its index of words between two starts and reads a file again only when the file is newer than the index.
// A file that was put back with an older date (from a backup or an archive) keeps the words of the file before it, and the
// engine then answers that nothing uses a name although the same file does. The engine's own "go to declaration" doesn't need
// the index, so it can tell: a word that leads to the declaration and that no answer named is a usage the index has forgotten.

const fs = require('node:fs/promises');
const { offsetAt, pointAt } = require('./usage-target');
const { javaFile, partsAround } = require('./java-syntax');

const TRIES = 8;

/** Whether the file itself uses the name that stands at the point, while the answer names no place in this file. */
async function isForgotten({ id, text, point, found, define, idOf = value => value }) {
  if (!Array.isArray(found) || found.some(item => idOf(item.uri) === id)) return false;
  const offset = offsetAt(text, point), { tokens } = javaFile(text), own = tokens.find(token => token.start <= offset && offset < token.end);
  if (!own || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(text.slice(own.start, own.end))) return false;
  const name = text.slice(own.start, own.end), others = tokens.filter(token => token !== own && text.slice(token.start, token.end) === name);
  for (const token of others.slice(0, TRIES)) {
    const places = await define(pointAt(text, token.start));
    for (const item of Array.isArray(places) ? places : places ? [places] : []) {
      const range = item.targetSelectionRange ?? item.range;
      if (idOf(item.targetUri ?? item.uri) === id && range && offsetAt(text, range.start) === own.start) return true;
    }
  }
  return false;
}

/**
 * Has the engine read one file again and asks until the answer names the file, or gives nothing after the last pause. The engine looks
 * at the date of the file only, so the file has today's date while it is read and gets its own date back afterwards.
 */
async function readAgain({ file, tell, ask, isFound, isStopped = () => false, pauses = [150, 300, 600, 1200] }) {
  if (isStopped()) return;
  const before = await fs.stat(file), now = new Date(); await fs.utimes(file, now, now);
  try {
    await tell();
    for (const pause of pauses) {
      await new Promise(resolve => setTimeout(resolve, pause)); if (isStopped()) return;
      const answer = await ask(); if (isStopped()) return; if (isFound(answer)) return answer;
    }
  } finally {
    // A file that was saved in the meantime keeps its new date.
    const after = await fs.stat(file).catch(() => undefined);
    if (after && Math.abs(after.mtimeMs - now.getTime()) < 2) await fs.utimes(file, before.atime, before.mtime).then(() => isStopped() ? undefined : tell()).catch(() => {});
  }
}

/**
 * Whether only code around it can use a name: a local variable, a parameter, and what a class within a method or an anonymous class declares.
 * offset: where the name is declared.
 */
function isInner(text, offset) {
  return partsAround(javaFile(text).parts, offset).some(node => node.name?.[0] !== offset && (node.type === 'block' || node.type === 'lambda'
    || node.type === 'class-body' && ['creation', 'constant'].includes(node.parent?.type) || node.type === 'method' && node.parameters.some(item => item.name?.[0] === offset)));
}

/**
 * All places of such a name, with its declaration, or nothing for any other name. The engine's search doesn't see the values of fields and the
 * initializers of anonymous classes, and finds no field of an anonymous class at all; what it marks in the editor is complete.
 * define(point) and mark(point) ask the engine. Answers {offset of the declaration, ranges}.
 */
async function innerUsages({ id, text, point, define, mark, idOf = value => value }) {
  const answer = await define(point), [target] = Array.isArray(answer) ? answer : answer ? [answer] : [], range = target?.targetSelectionRange ?? target?.range;
  if (!range || idOf(target.targetUri ?? target.uri) !== id) return undefined;
  const offset = offsetAt(text, range.start), { tokens } = javaFile(text), name = tokens.find(token => token.start === offset)?.value; if (!name || !isInner(text, offset)) return undefined;
  const marked = await mark(point), ranges = (Array.isArray(marked) ? marked : []).map(item => item.range).filter(item => text.slice(offsetAt(text, item.start), offsetAt(text, item.end)) === name);
  return ranges.some(item => offsetAt(text, item.start) === offset) ? { offset, name, ranges } : undefined;
}

module.exports = { innerUsages, isForgotten, isInner, readAgain };
