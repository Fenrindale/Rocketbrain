'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const test = require('node:test');
const { files, patchText, patchSource } = require('../desktop/detected-indent.cjs');

const [guesser, model] = files;

test('the indentation patch refuses a changed file, and a missing or repeated anchor', () => {
  for (const file of files) {
    assert.throws(() => patchSource(file, 'changed'), /Unexpected original/);
    const source = file.edits.map(([before]) => before).join('\n// between\n');
    const patched = patchText(file, source);
    for (const [before, after] of file.edits) { assert.ok(patched.includes(after)); assert.notEqual(before, after); }
    assert.throws(() => patchText(file, source.replace(file.edits[0][0], '')), /missing or repeated/);
    assert.throws(() => patchText(file, source + file.edits[0][0]), /missing or repeated/);
  }
});

test('a file without indentation keeps the indent of its language; a found one still sets both', () => {
  // The patched expressions as the text model evaluates them.
  const guess = after => new Function('guessedIndentation', 'options', 'defaultIndentSize', `return {${after.replace(/\/\/.*$/gm, '')}}.indentSize`);
  const creation = guess(model.edits[0][1]), detection = guess(model.edits[2][1]);
  assert.equal(creation({ found: false, tabSize: 4 }, { indentSize: 2 }), 2);
  assert.equal(creation({ found: true, tabSize: 8 }, { indentSize: 2 }), 'tabSize');
  assert.equal(detection({ found: false, tabSize: 4 }, undefined, 2), 2);
  assert.equal(detection({ found: true, tabSize: 8 }, undefined, 2), 8);
  // Callers without an indent get the tab size, as before.
  assert.match(stripTypeScriptTypes(`class Model {${model.edits[1][1]}}}`), /defaultTabSize\s+, defaultIndentSize\s+= defaultTabSize/);
});

test('tabs or a repeated width count as found indentation', () => {
  assert.match(guesser.edits[1][1], /found = !insertSpaces && linesIndentedWithTabsCount > 0/);
  assert.match(guesser.edits[2][1], /tabSize = possibleTabSize;\s+found = true/);
});

test('the status bar names the indentation as the original does', () => {
  const [before, after] = files[3].edits[0];
  const text = new Function('modelOpts', 'localize', `return (modelOpts.insertSpaces\n${after})`);
  const localize = (_key, message, ...values) => message.replace(/\{(\d)\}/g, (_whole, index) => values[index]);
  assert.equal(text({ insertSpaces: true, indentSize: 2, tabSize: 4 }, localize), '2 spaces');
  assert.equal(text({ insertSpaces: true, indentSize: 1, tabSize: 1 }, localize), '1 space');
  assert.equal(text({ insertSpaces: false, indentSize: 4, tabSize: 4 }, localize), 'Tab');
  assert.match(before, /Spaces: \{0\}/);
});

test('the source build applies the indentation patch and lists its files', () => {
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /patchDetectedIndentSource\(file, fs\.readFileSync/);
  assert.match(patcher, /for \(const \{ name, text \} of detectedIndents\) fs\.writeFileSync\(name, text\);/);
  const manifest = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'source-patch-manifest.cjs'), 'utf8');
  for (const file of files) assert.ok(manifest.includes(file.sourcePath), file.sourcePath);
});
