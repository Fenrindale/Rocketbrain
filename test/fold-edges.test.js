'use strict';

// What is written behind a folded method stays outside its fold (desktop/fold-edges.cjs). How the patched sources behave together with the
// folds of opening is tested in code-folds-editor.test.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const test = require('node:test');
const { files, patchText, patchSource } = require('../desktop/fold-edges.cjs');

const [decorations, lines, view, folding, model] = files;
const names = ['COLLAPSED', 'COLLAPSED_HIGHLIGHTED', 'MANUALLY_COLLAPSED', 'MANUALLY_COLLAPSED_HIGHLIGHTED', 'MANUALLY_EXPANDED', 'MANUALLY_EXPANDED_AUTO_HIDE'].map(name => [`${name}_VISUAL_DECORATION`, `folding-${name.toLowerCase().replaceAll('_', '-')}-visual-decoration`])
  .concat(['NO_CONTROLS_COLLAPSED', 'NO_CONTROLS_COLLAPSED_HIGHLIGHTED', 'NO_CONTROLS_EXPANDED'].map(name => [`${name}_RANGE_DECORATION`, 'folding-no-controls-range-decoration']));
const register = ([name, description], stickiness) => `\tprivate static readonly ${name} = ModelDecorationOptions.register({\n\t\tdescription: '${description}',\n\t\tstickiness: TrackedRangeStickiness.${stickiness},\n\t\tisWholeLine: true,\n\t});\n`;
// An open range of a language never grew at its edges and stays as it is.
const provider = register(['EXPANDED_VISUAL_DECORATION', 'folding-expanded-visual-decoration'], 'NeverGrowsWhenTypingAtEdges');
const fixture = `export class FoldingDecorationProvider {\n${provider}${names.map(name => register(name, 'AlwaysGrowsWhenTypingAtEdges')).join('\n')}}\n`;

test('a range of our own ends where it ended, whatever is typed behind it', () => {
  assert.equal(decorations.sourcePath, 'src/vs/editor/contrib/folding/browser/foldingDecorations.ts');
  assert.equal(patchText(decorations, fixture), `export class FoldingDecorationProvider {\n${provider}${names.map(name => register(name, 'GrowsOnlyWhenTypingBefore')).join('\n')}}\n`);
});

test('the view asks the hidden ranges about a line behind the last hidden one', () => {
  assert.deepEqual([lines.sourcePath, view.sourcePath], ['src/vs/editor/common/viewModel/viewModelLines.ts', 'src/vs/editor/common/viewModel/viewModelImpl.ts']);
  const source = lines.edits.map(([before]) => before).join('\n'), patched = patchText(lines, source);
  assert.equal(patched, lines.edits.map(([, after]) => after).join('\n'));
  assert.match(patchText(view, view.edits[0][0]), /insertedLineBreaks, change\.fromLineNumberPostEdit\);\n$/);
  // The condition itself, on lines that are hidden (0) or not (1): a line is inserted as line `at`, which is line `last` when the whole edit
  // is done; the hidden range ends at line `end` then.
  const [, inserted] = lines.edits[2], ask = new Function('fromLineNumber', 'fromLineNumberPostEdit', inserted.replaceAll('\t', '') + 'return isInHiddenArea;');
  const hidden = (shown, at, end, last = at) => ask.call({ modelLineProjections: [...shown].map(sign => ({ isVisible: () => sign === '1' })), getHiddenAreas: () => [{ startLineNumber: 3, endLineNumber: end }] }, at, last);
  assert.deepEqual([hidden('11001', 5, 4), hidden('1100', 5, 4)], [false, false], 'written behind the closing brace, also at the end of the text');
  assert.deepEqual([hidden('11001', 5, 5), hidden('11001', 5, 7, 7), hidden('11001', 5, 6, 7)], [true, true, false], 'written in front of it, below two other new lines, or behind it');
  assert.deepEqual([hidden('11001', 4, 5), hidden('11001', 3, 4), hidden('11001', 6, 4), hidden('11', 1, 4)], [true, false, false, false]);
});

test('imports with a caret in them are not folded with the others', () => {
  assert.equal(folding.sourcePath, 'src/vs/editor/contrib/folding/browser/folding.ts');
  const patched = patchText({ ...folding, edits: [folding.edits[0]] }, folding.edits[0][0]).replaceAll('\t', ''), seen = [];
  assert.match(patched, /^if \(hasChanges\) \{\n[\s\S]*\nscrollState = StableEditorScrollState\.capture\(this\.editor\);\n$/);
  const ranges = [['imports', 3, 5], ['imports', 8, 9], ['comment', 4, 5]], foldingRanges = { length: 3, getType: at => ranges[at][0], getStartLineNumber: at => ranges[at][1], getEndLineNumber: at => ranges[at][2], setCollapsed: (at, isCollapsed) => seen.push([at, isCollapsed]) };
  const run = caret => { seen.length = 0; new Function('hasChanges', 'foldingRanges', 'FoldingRangeKind', 'toSelectedLines', 'StableEditorScrollState', 'scrollState', `${patched}}`)
    .call({ editor: { getSelections: () => caret } }, true, foldingRanges, { Imports: { value: 'imports' } }, line => ({ startsInside: (from, to) => line >= from && line <= to }), { capture: () => ({}) }); return [...seen]; };
  assert.deepEqual([run(5), run(3), run(9), run(20)], [[[0, false]], [], [[1, false]], []]);
});

test('the fold of the imports begins where the language says when an import has come in front of them', () => {
  assert.equal(model.sourcePath, 'src/vs/editor/contrib/folding/browser/foldingModel.ts');
  const source = model.edits.map(([before]) => before).join(''), patched = patchText(model, source);
  assert.match(patched, /_currentFoldedOrManualRanges\(selection\);\n\t\tthis\.moveImportsToFirstLine\(newRegions, foldedOrManualRanges, selection\);\n/u, 'before the two are put together');
  const method = patched.slice(patched.indexOf('\tprivate moveImportsToFirstLine('), patched.indexOf('\tpublic updatePost(')), { code } = esbuild.transformSync(`class Model {\n${method}}`, { loader: 'ts', target: 'es2022' });
  const { Model } = new Function('FoldingRangeKind', 'FoldSource', `${code}\nreturn { Model };`)({ Imports: { value: 'imports' } }, { provider: 0, userDefined: 1, recovered: 2 });
  // What the language names now: the imports from line 3 to 6 and a comment.
  const now = [['imports', 3, 6], ['comment', 9, 12]], regions = { findRange: line => now.findIndex(([, from, to]) => from <= line && line <= to), getType: at => now[at][0], getStartLineNumber: at => now[at][1] };
  const move = (ranges, caret) => { new Model().moveImportsToFirstLine(regions, ranges, caret && { startsInside: (from, to) => from <= caret && caret <= to }); return ranges.map(range => `${range.isCollapsed ? '+' : '-'}${range.startLineNumber}-${range.endLineNumber}`).join(' '); };
  const range = (startLineNumber, endLineNumber, { type = 'imports', source = 0, isCollapsed = true } = {}) => ({ startLineNumber, endLineNumber, type, source, isCollapsed });
  assert.deepEqual([move([range(4, 6)]), move([range(4, 6, { source: 2 })]), move([range(3, 6)]), move([range(4, 6, { isCollapsed: false, source: 2 })])], ['+3-6', '+3-6', '+3-6', '-3-6']);
  assert.deepEqual([move([range(4, 6)], 4), move([range(4, 6)], 3), move([range(4, 6)], 9)], ['-3-6', '+3-6', '+3-6'], 'a caret in the lines that would be hidden');
  // A fold somebody made, one of another kind, and one that is no longer among the imports keep their lines; the ranges stay in their order.
  assert.deepEqual([move([range(4, 6, { source: 1 })]), move([range(4, 5, { type: 'comment' })]), move([range(10, 12)])], ['+4-6', '+4-5', '+10-12']);
  assert.equal(move([range(4, 5, { source: 1, type: undefined }), range(5, 6)]), '+3-6 +4-5');
});

test('a fold that began or ended among replaced lines is given up', () => {
  const after = folding.edits.at(-1)[1], method = after.indexOf('\tprivate dropReplacedRanges('), { code } = esbuild.transformSync(`class Folding {\n${after.slice(method)}}`, { loader: 'ts', target: 'es2022' });
  assert.match(after.slice(0, method), /this\._hasOldLines = true;\n\t\tthis\.dropReplacedRanges\(e\);\n\t\tthis\.triggerFoldingModelChanged\(\);\n\t\}\n\n$/, 'before the language is asked anew');
  // The text behind the edit, whose lines 3 to 8 are new, and what was folded, each at the place where the edit has left it.
  const lines = ['class A {', '    int a;', '    int b;', '', '    int f() {', '        return 1;', '    }', '', '    int g() {', '        return 2;', '    }', '}'], text = lines.join('\n');
  class At { constructor(line, column) { this.lineNumber = line; this.column = column; } isBefore(other) { return this.lineNumber < other.lineNumber || this.lineNumber === other.lineNumber && this.column < other.column; }
    equals(other) { return this.lineNumber === other.lineNumber && this.column === other.column; } isBeforeOrEqual(other) { return this.isBefore(other) || this.equals(other); } }
  const at = (line, column = lines[line - 1].length + 1) => new At(line, column), offset = line => lines.slice(0, line - 1).join('\n').length + 1;
  const drop = (marks, change = {}) => {
    const seen = { removed: [], updates: 0 }, left = () => marks.filter(({ id }) => !seen.removed.includes(id));
    const foldingModel = { getMemento: () => left(), regions: { get length() { return left().length; }, isCollapsed: () => true, getType: index => left()[index].type }, update: () => { seen.updates++; } };
    const { Folding } = new Function('Range', 'FoldingRegions', 'FoldingRangeKind', `${code}\nreturn { Folding };`)({ fromPositions: (from, to) => [from, to] }, { fromFoldRanges: ranges => ranges }, { Imports: { value: 'imports' } });
    const page = Object.assign(new Folding(), { foldingModel, _currentModelHasFoldedImports: true, foldingDecorationProvider: { removeDecorations: ids => { seen.removed.push(...ids); } }, editor: {
      getModel: () => ({ getLineMaxColumn: line => lines[line - 1].length + 1, getPositionAt: place => { const up = text.slice(0, place).split('\n'); return new At(up.length, up.at(-1).length + 1); } }),
      getDecorationsInRange: () => marks.map(({ id, from, to, kind = 'folding-manually-collapsed-visual-decoration' }) => ({ id, options: { description: kind }, range: { startLineNumber: from.lineNumber, getStartPosition: () => from, getEndPosition: () => to } })) } });
    page.dropReplacedRanges({ changes: [{ range: { startLineNumber: 3, endLineNumber: 6 }, rangeOffset: offset(3), rangeLength: 40, text: lines.slice(2, 8).join('\n') + '\n', ...change }] });
    return [seen.removed.join(''), seen.updates, page._currentModelHasFoldedImports];
  };
  const kept = { id: 'k', from: at(5), to: at(7) }, below = { id: 'b', from: at(9), to: at(11) }, around = { id: 'a', from: at(1), to: at(12) }, language = 'folding-collapsed-visual-decoration';
  assert.deepEqual(drop([kept, below, around]), ['', 0, true], 'ends of lines, and folds outside the edit');
  assert.deepEqual(drop([{ id: 's', from: at(5, 6), to: at(7) }, { id: 'e', from: at(2), to: at(6, 3) }, { id: 'c', from: at(1), to: at(9, 1) }, below]), ['sec', 1, true]);
  assert.deepEqual(drop([{ id: 's', from: at(5, 6), to: at(7) }], { range: { startLineNumber: 3, endLineNumber: 3 } }), ['', 0, true], 'an edit inside a line moves no fold off its line');
  // A range of a language: its end is named anew, and its start is taken for the same one on the first of the new lines only.
  assert.deepEqual(drop([{ id: 'e', from: at(2), to: at(6, 3), kind: language }, { id: 'f', from: at(3, 5), to: at(7, 2), kind: language }, { id: 's', from: at(6, 5), to: at(7, 2), kind: language }]), ['s', 1, true]);
  assert.deepEqual(drop([{ id: 's', from: at(6, 5), to: at(7, 2), kind: language, type: 'imports' }]), ['s', 1, false], 'the new imports are folded when they are named');
  assert.deepEqual(drop([{ id: 'x', from: at(6, 5), to: at(7, 2), kind: 'something-else' }]), ['', 0, true]);
});

test('the patch refuses a changed or repeated anchor and an unpinned file', () => {
  assert.throws(() => patchText(decorations, fixture.replace("'folding-manually-expanded-visual-decoration'", "'folding-other'")), /missing or repeated in .*foldingDecorations\.ts/);
  assert.throws(() => patchText(decorations, fixture + fixture), /missing or repeated/);
  assert.throws(() => patchText(lines, ''), /missing or repeated in .*viewModelLines\.ts/);
  for (const file of files) assert.throws(() => patchSource(file, fixture), new RegExp(`Unexpected original ${file.sourcePath.replaceAll('.', '\\.')} `));
});

test('the source build patches the files after checking them, and names them in its manifest', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), patcher = read('desktop/patch-workbench.cjs'), manifest = read('scripts/source-patch-manifest.cjs');
  assert.match(patcher, /const \{ files: foldEdgeFiles, patchSource: patchFoldEdgeSource \} = require\('\.\/fold-edges\.cjs'\);/);
  const checked = patcher.indexOf('const foldEdges = foldEdgeFiles.map('), written = patcher.indexOf('for (const { name, text } of foldEdges) fs.writeFileSync(name, text);');
  assert.ok(checked > 0 && written > checked && patcher.indexOf('fs.writeFileSync(', checked) <= written);
  assert.equal(patcher.slice(checked, patcher.indexOf(';', checked)).includes('patchFoldEdgeSource(file, fs.readFileSync(path.join(checkout, file.sourcePath)'), true);
  for (const file of files) assert.equal(manifest.split(`'${file.sourcePath}'`).length, 2, file.sourcePath);
});
