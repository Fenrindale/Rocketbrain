'use strict';

const crypto = require('node:crypto');

// A folded method ends on the line of its closing brace (workbench/rocketbrainCodeFolds.ts), so a method written behind the brace, as
// Generate does, touches the end of the fold above it. Code OSS made it a part of that fold twice, and it was gone from the screen.
const range = (name, description) => `\tprivate static readonly ${name} = ModelDecorationOptions.register({\n\t\tdescription: '${description}',\n\t\tstickiness: TrackedRangeStickiness.`;
// The new method of the folding. An edge of a range stands at the end of its line; one that is somewhere else in the new text was among the
// replaced lines. A range a language named is given up less easily, since the language names its end anew: only when it began among them,
// and not on the first of them, as with imports that were sorted.
const dropReplacedRanges = `
	private dropReplacedRanges(e: IModelContentChangedEvent): void {
		const model = this.editor.getModel(), foldingModel = this.foldingModel, lost: string[] = [];
		if (!model || !foldingModel) {
			return;
		}
		let shift = 0;
		for (const { range, rangeOffset, rangeLength, text } of [...e.changes].sort((a, b) => a.rangeOffset - b.rangeOffset)) {
			const start = rangeOffset + shift;
			shift += text.length - rangeLength;
			if (range.startLineNumber === range.endLineNumber) {
				continue;
			}
			const from = model.getPositionAt(start), to = model.getPositionAt(start + text.length);
			const isMoved = (at: Position) => at.column < model.getLineMaxColumn(at.lineNumber) && (from.isBefore(at) ? at.isBeforeOrEqual(to) : at.equals(from) && at.column === 1);
			for (const { id, range: marked, options } of this.editor.getDecorationsInRange(Range.fromPositions(from, to)) ?? []) {
				const isNamed = /^folding-(?:collapsed|expanded)-/.test(options.description);
				if (options.description.startsWith('folding-') && (isMoved(marked.getStartPosition()) ? !isNamed || marked.startLineNumber > from.lineNumber : !isNamed && isMoved(marked.getEndPosition()))) {
					lost.push(id);
				}
			}
		}
		if (!lost.length) {
			return;
		}
		// The folding keeps no range without its decoration. Its lines are shown at once if it was folded.
		const count = () => foldingModel.getMemento()?.length ?? 0, before = count();
		const hasImports = () => Array.from({ length: foldingModel.regions.length }, (_, i) => i).some(i => foldingModel.regions.isCollapsed(i) && foldingModel.regions.getType(i) === FoldingRangeKind.Imports.value);
		const hadImports = hasImports();
		this.foldingDecorationProvider.removeDecorations(lost);
		if (count() < before) {
			foldingModel.update(FoldingRegions.fromFoldRanges([]));
			this._hasOldLines = false;
			// Folded imports are folded again when the language names the new ones.
			this._currentModelHasFoldedImports &&= !hadImports || hasImports();
		}
	}
`;
const moveImportsToFirstLine = `	private moveImportsToFirstLine(newRegions: FoldingRegions, ranges: FoldRange[], selection?: SelectedLines): void {
		let isMoved = false;
		for (const range of ranges) {
			const index = range.type === FoldingRangeKind.Imports.value && range.source !== FoldSource.userDefined ? newRegions.findRange(range.startLineNumber) : -1;
			const start = index >= 0 && newRegions.getType(index) === range.type ? newRegions.getStartLineNumber(index) : range.startLineNumber;
			if (start < range.startLineNumber) {
				range.isCollapsed = range.isCollapsed && !selection?.startsInside(start + 1, range.startLineNumber);
				range.startLineNumber = start;
				isMoved = true;
			}
		}
		if (isMoved) {
			ranges.sort((a, b) => a.startLineNumber - b.startLineNumber);
		}
	}
`;
const files = [
  {
    // A range the folding keeps itself is a decoration, which grew over whatever was typed at its end. It now ends where it ended; an
    // Enter behind the opening brace still belongs to it. A folded range of a language is kept that way too, until the language names it
    // anew. Without arrows in the gutter three decorations mark both kinds of ranges.
    sourcePath: 'src/vs/editor/contrib/folding/browser/foldingDecorations.ts',
    sourceSha256: 'd1451e6134ad865d033617323c2c77d8a05f1a28d8ceffb8661c128ce1011c2f',
    edits: [
      ['COLLAPSED_VISUAL_DECORATION', 'folding-collapsed-visual-decoration'],
      ['COLLAPSED_HIGHLIGHTED_VISUAL_DECORATION', 'folding-collapsed-highlighted-visual-decoration'],
      ['MANUALLY_COLLAPSED_VISUAL_DECORATION', 'folding-manually-collapsed-visual-decoration'],
      ['MANUALLY_COLLAPSED_HIGHLIGHTED_VISUAL_DECORATION', 'folding-manually-collapsed-highlighted-visual-decoration'],
      ['MANUALLY_EXPANDED_VISUAL_DECORATION', 'folding-manually-expanded-visual-decoration'],
      ['MANUALLY_EXPANDED_AUTO_HIDE_VISUAL_DECORATION', 'folding-manually-expanded-auto-hide-visual-decoration'],
      ['NO_CONTROLS_COLLAPSED_RANGE_DECORATION', 'folding-no-controls-range-decoration'],
      ['NO_CONTROLS_COLLAPSED_HIGHLIGHTED_RANGE_DECORATION', 'folding-no-controls-range-decoration'],
      ['NO_CONTROLS_EXPANDED_RANGE_DECORATION', 'folding-no-controls-range-decoration'],
    ].map(names => [`${range(...names)}AlwaysGrowsWhenTypingAtEdges,\n`, `${range(...names)}GrowsOnlyWhenTypingBefore,\n`]),
  },
  {
    // The view hid every line inserted behind a hidden one, and since the hidden ranges were the same as before, nothing showed it again.
    // Behind the last hidden line the ranges now say whether a line is one of theirs. They have seen the whole edit already, so they are
    // asked with the number the line has behind it, which the caller knows.
    sourcePath: 'src/vs/editor/common/viewModel/viewModelLines.ts',
    sourceSha256: '3c0f8b593b3909b725c41d189066c8f4ac9ba7d34b910787153463ef1b499ad5',
    edits: [
      ['\tonModelLinesInserted(versionId: number | null, fromLineNumber: number, toLineNumber: number, lineBreaks: (ModelLineProjectionData | null)[]): viewEvents',
        '\tonModelLinesInserted(versionId: number | null, fromLineNumber: number, toLineNumber: number, lineBreaks: (ModelLineProjectionData | null)[], fromLineNumberPostEdit?: number): viewEvents'],
      ['\tpublic onModelLinesInserted(versionId: number | null, fromLineNumber: number, _toLineNumber: number, lineBreaks: (ModelLineProjectionData | null)[]): viewEvents',
        '\tpublic onModelLinesInserted(versionId: number | null, fromLineNumber: number, _toLineNumber: number, lineBreaks: (ModelLineProjectionData | null)[], fromLineNumberPostEdit = fromLineNumber): viewEvents'],
      ['\t\tconst isInHiddenArea = (fromLineNumber > 2 && !this.modelLineProjections[fromLineNumber - 2].isVisible());\n',
        '\t\tconst isInHiddenArea = (fromLineNumber > 2 && !this.modelLineProjections[fromLineNumber - 2].isVisible()) && (this.modelLineProjections[fromLineNumber - 1]?.isVisible() === false ||\n' +
        '\t\t\tthis.getHiddenAreas().some(area => area.startLineNumber <= fromLineNumberPostEdit && fromLineNumberPostEdit <= area.endLineNumber));\n'],
    ],
  },
  {
    sourcePath: 'src/vs/editor/common/viewModel/viewModelImpl.ts',
    sourceSha256: '3689f786022e48730d6b449514d3d816ff1f34acbc85af2205f5885029f34e23',
    edits: [
      ['this._lines.onModelLinesInserted(versionId, change.fromLineNumber, change.toLineNumber, insertedLineBreaks);\n',
        'this._lines.onModelLinesInserted(versionId, change.fromLineNumber, change.toLineNumber, insertedLineBreaks, change.fromLineNumberPostEdit);\n'],
    ],
  },
  {
    // Imports are folded once, when a language first names them, with the caret in them or not: a jump to an import ended on the first one.
    // They now stay open around a caret, for good, as the folds of opening of a Java file do.
    // The other edits are about the lines of the ranges while a language is asked anew. A state of the tab was put on top of the lines from
    // before the edit, which moved folds to other lines. And where many lines are replaced as one piece, as when a file has changed on
    // disk, every fold that began or ended among them hid whatever stood at its old place: such a fold is given up.
    sourcePath: 'src/vs/editor/contrib/folding/browser/folding.ts',
    sourceSha256: '42cd6850f3272b25a1c71ffe73465eb121523cd5a8255a7abd1ef868dc463115',
    edits: [
      ['\t\t\t\t\t\t\tif (hasChanges) {\n\t\t\t\t\t\t\t\tscrollState = StableEditorScrollState.capture(this.editor);\n',
        '\t\t\t\t\t\t\tif (hasChanges) {\n\t\t\t\t\t\t\t\tconst selected = toSelectedLines(this.editor.getSelections());\n' +
        '\t\t\t\t\t\t\t\tfor (let i = 0; i < foldingRanges.length; i++) {\n' +
        '\t\t\t\t\t\t\t\t\tif (foldingRanges.getType(i) === FoldingRangeKind.Imports.value && selected.startsInside(foldingRanges.getStartLineNumber(i) + 1, foldingRanges.getEndLineNumber(i))) {\n' +
        '\t\t\t\t\t\t\t\t\t\tfoldingRanges.setCollapsed(i, false);\n\t\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\t}\n' +
        '\t\t\t\t\t\t\t\tscrollState = StableEditorScrollState.capture(this.editor);\n'],
      ["import { IPosition } from '../../../common/core/position.js';\nimport { IRange } from '../../../common/core/range.js';\n",
        "import { IPosition, Position } from '../../../common/core/position.js';\nimport { IRange, Range } from '../../../common/core/range.js';\n"],
      ['\tprivate _currentModelHasFoldedImports: boolean;\n', '\tprivate _currentModelHasFoldedImports: boolean;\n\tprivate _hasOldLines = false;\n'],
      ['\t\t\t\t\t\tfoldingModel.update(foldingRanges, toSelectedLines(selections));\n',
        '\t\t\t\t\t\tfoldingModel.update(foldingRanges, toSelectedLines(selections));\n\t\t\t\t\t\tthis._hasOldLines = false;\n'],
      ['\t\t\t\tthis.foldingModel.applyMemento(state.collapsedRegions);\n',
        '\t\t\t\tif (this._hasOldLines) {\n\t\t\t\t\t// The kept ranges with the lines of now; the language names the others soon.\n' +
        '\t\t\t\t\tthis.foldingModel.update(FoldingRegions.fromFoldRanges([]));\n\t\t\t\t\tthis._hasOldLines = false;\n\t\t\t\t}\n' +
        '\t\t\t\tthis.foldingModel.applyMemento(state.collapsedRegions);\n'],
      ['\t\tthis.hiddenRangeModel?.notifyChangeModelContent(e);\n\t\tthis.triggerFoldingModelChanged();\n\t}\n',
        '\t\tthis.hiddenRangeModel?.notifyChangeModelContent(e);\n\t\tthis._hasOldLines = true;\n\t\tthis.dropReplacedRanges(e);\n\t\tthis.triggerFoldingModelChanged();\n\t}\n' + dropReplacedRanges],
    ],
  },
  {
    // An import that comes in front of the folded ones, by completion or by Undo, moves their fold down with its first line. The language
    // names the range with the new line, and since the two began on different lines, the old one stayed folded inside the new one, which was
    // open: "import ..." stood below an import. The fold now begins where the language says, unless the caret is in what that would hide.
    sourcePath: 'src/vs/editor/contrib/folding/browser/foldingModel.ts',
    sourceSha256: '30759ad0a8bd0153be03e5ccdb79649505be46e7588b3925468c10b53c0dd064',
    edits: [
      ["import { IModelDecorationOptions, IModelDecorationsChangeAccessor, ", "import { FoldingRangeKind } from '../../../common/languages.js';\nimport { IModelDecorationOptions, IModelDecorationsChangeAccessor, "],
      ['\t\tconst foldedOrManualRanges = this._currentFoldedOrManualRanges(selection);\n',
        '\t\tconst foldedOrManualRanges = this._currentFoldedOrManualRanges(selection);\n\t\tthis.moveImportsToFirstLine(newRegions, foldedOrManualRanges, selection);\n'],
      ['\tpublic updatePost(newRegions: FoldingRegions) {\n', moveImportsToFirstLine + '\n\tpublic updatePost(newRegions: FoldingRegions) {\n'],
    ],
  },
];

function patchText(file, source) {
  return file.edits.reduce((text, [before, after]) => {
    const first = text.indexOf(before);
    if (first < 0 || text.indexOf(before, first + before.length) >= 0) throw new Error(`Pinned fold anchor is missing or repeated in ${file.sourcePath}.`);
    return text.slice(0, first) + after + text.slice(first + before.length);
  }, source);
}

function patchSource(file, source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== file.sourceSha256) throw new Error(`Unexpected original ${file.sourcePath} (SHA-256 ${received}).`);
  return patchText(file, normalized);
}

module.exports = { files, patchText, patchSource };
