'use strict';

// The value of a sum, actions typed with a slip and the settings of Search Everywhere (docs/desktop-05840-search-everywhere-sources.md).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');

const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainSearchSources.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { searchCalculation, searchSlips, searchWithSlips, searchEverywhereChoices, searchEverywhereSettings, searchGitParts } = module_.exports;

test('a sum has a value, and what is none has not', () => {
  for (const [text, value] of [['12*3', '36'], ['sqrt(16)+1/3', '4.333333333'], ['1 + 2 * 3', '7'], ['(1+2)*3', '9'], ['2^3^2', '512'], ['-2^2', '-4'], ['2^-1', '0.5'], ['10-4-3', '3'], ['.5+.25', '0.75'], ['0.1+0.2', '0.3'], ['sin(30)', '0.5'], ['1000000*1000000', '1000000000000'], ['2--3', '5'], ['3-3', '0'], ['cos(90)', '0'], ['1e3', undefined]]) assert.equal(searchCalculation(text), value, text);
  for (const text of ['', '12', '1.0', '-5', '(7)', 'shelf', 'shelf-1.0', '1/0', '0/0', 'sqrt(-1)', '12*', '*3', '(1+2', '1+2)', '1 2+3x', 'constructor(3)', 'sqrt 4', '1.2.3+1', '='.repeat(5), `${'('.repeat(150)}1${')'.repeat(150)}`]) assert.equal(searchCalculation(text), undefined, text);
  assert.equal(searchCalculation(`1+${'('.repeat(90)}1${')'.repeat(90)}`), '2'); assert.equal(searchCalculation('1+'.repeat(120) + '1'), undefined);
});

test('a slip is a letter put in, left out, changed or swapped', () => {
  for (const [one, other, slips] of [['commit', 'commit', 0], ['comit', 'commit', 1], ['commmit', 'commit', 1], ['cimmit', 'commit', 1], ['ocmmit', 'commit', 1], ['cmomti', 'commit', 2], ['shelf', 'table', 3], ['', 'ab', 2]]) { assert.equal(searchSlips(one, other, 2), slips, `${one} ${other}`); assert.equal(searchSlips(other, one, 2), slips, `${other} ${one}`); }
});

test('actions are found with one slip from four letters on and two from eight, the nearest first', () => {
  const names = ['Commit…', 'Compare with Clipboard', 'Commit and Push…', 'Reformat Code', 'Terminal', 'New Terminal Tab', 'Git Log', 'Command Line Launcher'], find = query => searchWithSlips(names, query, name => name);
  assert.deepEqual(find('comit'), ['Commit…', 'Commit and Push…']); assert.deepEqual(find('refromat'), ['Reformat Code']); assert.deepEqual(find('refrmoat code'), ['Reformat Code']); assert.deepEqual(find('trminal'), ['Terminal', 'New Terminal Tab']);
  assert.deepEqual(find('tabb terminal'), ['New Terminal Tab']); assert.deepEqual(find('lgo'), []); assert.deepEqual(find('shelves'), []); assert.deepEqual(find(''), []);
  // The start of a longer word, as while it is typed.
  assert.deepEqual(find('refrom'), ['Reformat Code']);
});

test('the settings fall back to what the originals start with', () => {
  assert.deepEqual(searchEverywhereChoices(() => undefined), { waitForAll: true, showNotifications: true, waitTimeout: 2000, recentFilesFirst: true, showText: true, typoTolerant: true, showGitTab: false });
  const values = { [searchEverywhereSettings.waitForAll[0]]: false, [searchEverywhereSettings.waitTimeout[0]]: 1e9, [searchEverywhereSettings.showGitTab[0]]: 'yes', [searchEverywhereSettings.showText[0]]: false }, made = searchEverywhereChoices(key => values[key]);
  assert.deepEqual([made.waitForAll, made.waitTimeout, made.showGitTab, made.showText], [false, 60000, false, false]);
  assert.equal(searchEverywhereChoices(key => key === searchEverywhereSettings.waitTimeout[0] ? Number.NaN : undefined).waitTimeout, 2000);
});

test('a commit shows eight letters of its hash, a branch and a tag only their name', () => {
  assert.deepEqual(searchGitParts({ kind: 'message', name: 'First shelf', commit: '2fc2c20cffffffffffffffffffffffffffffffff', repository: 'a' }), { icon: 'git-commit', label: 'First shelf', right: '2fc2c20c' });
  assert.deepEqual(searchGitParts({ kind: 'local', name: 'shelf-fix', commit: '2fc2c20cffffffffffffffffffffffffffffffff', repository: 'a' }), { icon: 'tag', label: 'shelf-fix', right: '' });
});
