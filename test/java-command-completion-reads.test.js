'use strict';

// How often command completion reads a whole Java file (src/java/command-completion.js). Reading takes the longest of all it does, so a
// text is read once, whatever is asked about it afterwards. The reader is counted before the modules load it, which is why these tests
// stand in a file of their own.

const assert = require('node:assert/strict');
const test = require('node:test');
const syntax = require('../src/java/java-syntax');

let reads = 0; const { javaFile } = syntax; syntax.javaFile = text => { reads++; return javaFile(text); };
const C = require('../src/java/command-completion');

const USES = 30, ledger = `package shop;\n\nclass Ledger {\n    int total;\n    String owner;\n\n    int add(int amount, String note) {\n${'        total += amount + note.length();\n'.repeat(USES)}        book(total, amount, note);\n    }\n\n    void book(int sum, int part, String text) {\n    }\n    \n}\n`;
/** What the reader was asked for while something ran, and what that answered. */
const counted = run => { reads = 0; const result = run(); return [reads, result]; };

test('a statement goes into a Runnable without another reading for each of its names', () => {
  const at = ledger.indexOf('book(total, amount, note);') + 'book(total, amount, note);'.length, [first, place] = counted(() => C.placeAt(ledger, at)); assert.deepEqual([first, place.kind], [1, 'statement']);
  const [more, made] = counted(() => C.surroundOf(ledger, place, 'runnable')); assert.equal(more, 0, `${USES} lines use the names before it`);
  // The two parameters it reads are held, the field that changes is not.
  assert.deepEqual(made.edits.filter(([, , words]) => words === 'final ').map(([start]) => ledger.slice(start, start + 10)), ['int amount', 'String not']);
  assert.equal(counted(() => [C.surroundOf(ledger, place, 'if'), C.commentOf(ledger, place, false), C.deletionOf(ledger, place), C.commandsFor(ledger, place)])[0], 0);
});

test('the Generate commands of a class are made from the file that was read for the place', () => {
  const journal = ledger.replace('class Ledger', 'class Journal'), at = journal.lastIndexOf('    \n') + 4, [first, place] = counted(() => C.placeAt(journal, at)); assert.deepEqual([first, place.kind], [1, 'classBlank']);
  const [more, generated] = counted(() => C.generatedAt(journal, at)); assert.equal(more, 0); assert.match(generated['generate:all'], /^public Journal\(int total, String owner\) \{\n/u);
  assert.equal(counted(() => C.commandsFor(journal, place, { generated }))[0], 0); assert.equal(counted(() => C.placeAt(`${journal}\n`, at))[0], 1, 'another text is read');
});
