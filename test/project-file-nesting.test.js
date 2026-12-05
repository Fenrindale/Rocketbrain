'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {normalizeFileNesting, groupFileNames} = require('../src/project-file-nesting');

test('File Nesting accepts bounded exact suffix rules and rejects wildcard, path and duplicate inputs', () => {
  assert.deepEqual(normalizeFileNesting().rules,
    [{parentSuffix: '.ts', childSuffixes: ['.js', '.js.map']}]);
  for (const parentSuffix of ['*.ts', '../ts', '', '.']) {
    assert.throws(() => normalizeFileNesting({enabled: true,
      rules: [{parentSuffix, childSuffixes: ['.js']}]}), /suffix/);
  }
  assert.throws(() => normalizeFileNesting({enabled: true,
    rules: [{parentSuffix: '.ts', childSuffixes: ['.js', '.js']}]}), /distinct/);
  assert.throws(() => normalizeFileNesting({enabled: true,
    rules: Array.from({length: 33}, (_, index) =>
      ({parentSuffix: `.type${index}`, childSuffixes: ['.js']}))}), /rules/);
});

test('File Nesting groups one directory by exact stem and flattens transitive children', () => {
  const settings = normalizeFileNesting({enabled: true, rules: [
    {parentSuffix: '.ts', childSuffixes: ['.js']},
    {parentSuffix: '.js', childSuffixes: ['.js.map']},
  ]});
  const names = ['other.js', 'file.js.map', 'file.ts', 'file.js', 'File.js'];
  assert.deepEqual([...groupFileNames(names, settings)], [['file.ts', ['file.js.map', 'file.js']]]);
  assert.equal(groupFileNames(names, {...settings, enabled: false}).size, 0);
  assert.equal(groupFileNames(['file.ts', 'file.js.map'], settings).size, 0,
    'the child of a missing intermediate file remains visible at the top level');
});

test('File Nesting leaves cyclic rules ungrouped', () => {
  const settings = normalizeFileNesting({enabled: true, rules: [
    {parentSuffix: '.one', childSuffixes: ['.two']},
    {parentSuffix: '.two', childSuffixes: ['.one']},
  ]});
  assert.equal(groupFileNames(['same.one', 'same.two'], settings).size, 0);
});
