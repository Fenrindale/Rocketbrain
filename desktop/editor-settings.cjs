'use strict';

// Where the editor of Code OSS asks for the rows of Editor > General and Editor > Code Editing that it has no option for. The values and the
// rules are in desktop/workbench/rocketbrainEditorSettings.ts and rocketbrainCaretStops.ts; without them each place works as before.
module.exports = { files: [{
  // Ctrl+Left, Ctrl+Right, Ctrl+Backspace and Ctrl+Delete stop where the original does.
  sourcePath: 'src/vs/editor/contrib/wordOperations/browser/wordOperations.ts',
  sourceSha256: '6b5770a41581b0fa14124b712db6f7ac091974bea9a7bfbd6911c28046898f70',
  edits: [
    ['export interface MoveWordOptions extends ICommandOptions {\n',
      '/** Rocketbrain: another place for a command to go to, or another text to delete. Nothing leaves it to the rules below. */\n' +
      'export const wordStops: { move?(command: string, editor: ICodeEditor, from: Position): Position | undefined; cut?(command: string, editor: ICodeEditor, from: Position): Range | undefined } = {};\n\n' +
      'export interface MoveWordOptions extends ICommandOptions {\n'],
    ['\t\t\tconst outPosition = this._move(wordSeparators, model, inPosition, this._wordNavigationType, hasMulticursor);\n',
      '\t\t\tconst outPosition = wordStops.move?.(this.id, editor, inPosition) ?? this._move(wordSeparators, model, inPosition, this._wordNavigationType, hasMulticursor);\n'],
    ['\t\t\tconst deleteRange = this._delete({\n', '\t\t\tconst deleteRange = (sel.isEmpty() ? wordStops.cut?.(this.id, editor, sel.getPosition()) : undefined) ?? this._delete({\n'],
  ],
}, {
  // The offsets and the jumps of the canvas, and where it puts a place that was gone to.
  sourcePath: 'src/vs/editor/browser/viewParts/viewLines/viewLines.ts',
  sourceSha256: 'b312dba68bbf6ebfd33f90ad2c2d6ea403f595d80bc25f82999328153517df5a',
  edits: [
    ['class LastRenderedData {\n',
      '/** Rocketbrain: how the canvas follows the caret. Jumps in lines and signs, and whether a place that is seen already is brought to a third of the view. */\n' +
      'export const caretScrolling = { isOn: false, jump: 0, columns: 3, columnJump: 0, keepsPlace: true };\n\nclass LastRenderedData {\n'],
    ['\t\tlet paddingTop: number = 0;\n\t\tlet paddingBottom: number = 0;\n',
      '\t\tconst isOwn = caretScrolling.isOn && !this._context.configuration.isSimpleWidget;\n\t\tlet paddingTop: number = 0;\n\t\tlet paddingBottom: number = 0;\n'],
    ['\t\t\tconst context = Math.min(maxLinesInViewport / 2, surroundingLines);\n\t\t\tpaddingTop = context * this._lineHeight;\n\t\t\tpaddingBottom = Math.max(0, (context - 1)) * this._lineHeight;\n',
      '\t\t\t// More lines than fit leave the caret in the middle. The sticky lines only cover the top.\n' +
      '\t\t\tconst context = Math.min(isOwn ? Math.max(0, (maxLinesInViewport - 1) / 2) : maxLinesInViewport / 2, surroundingLines);\n\t\t\tpaddingTop = context * this._lineHeight;\n' +
      '\t\t\tpaddingBottom = (isOwn ? Math.min(context, this._cursorSurroundingLines) - 1 : Math.max(0, (context - 1))) * this._lineHeight;\n'],
    ['\t\tboxStartY -= paddingTop;\n\t\tboxEndY += paddingBottom;\n\t\tlet newScrollTop: number;\n\n\t\tif (boxEndY - boxStartY > viewportHeight) {\n',
      '\t\tconst lineY = boxStartY;\n\t\tif (isOwn) { paddingBottom = Math.max(0, paddingBottom); }\n\t\tboxStartY -= paddingTop;\n\t\tboxEndY += paddingBottom;\n\t\tlet newScrollTop: number;\n\n' +
      '\t\tif (isOwn && verticalType !== viewEvents.VerticalRevealType.Simple && verticalType !== viewEvents.VerticalRevealType.Top && verticalType !== viewEvents.VerticalRevealType.Bottom) {\n' +
      '\t\t\tconst staysSeen = verticalType === viewEvents.VerticalRevealType.CenterIfOutsideViewport || !caretScrolling.keepsPlace;\n' +
      '\t\t\tif (staysSeen && viewportStartY <= boxStartY && boxEndY <= viewportEndY) {\n\t\t\t\treturn viewportStartY;\n\t\t\t}\n' +
      '\t\t\treturn Math.max(0, Math.min(boxStartY, Math.max(boxEndY - viewportHeight, lineY - (viewportHeight + 2 * this._lineHeight) / 3)));\n\t\t}\n\n' +
      '\t\tif (boxEndY - boxStartY > viewportHeight) {\n'],
    ['verticalType === viewEvents.VerticalRevealType.Bottom);\n\t\t}\n\n\t\treturn newScrollTop;\n',
      'verticalType === viewEvents.VerticalRevealType.Bottom);\n' +
      '\t\t\t// A jump goes further than needed, but not so far that the caret comes too near to the other edge.\n' +
      '\t\t\tconst further = isOwn && !shouldIgnoreScrollOff && verticalType === viewEvents.VerticalRevealType.Simple ? Math.max(0, caretScrolling.jump - 1) * this._lineHeight : 0;\n' +
      '\t\t\tif (further && newScrollTop > viewportStartY) {\n\t\t\t\tnewScrollTop = Math.max(newScrollTop, Math.min(newScrollTop + further, boxStartY));\n' +
      '\t\t\t} else if (further && newScrollTop < viewportStartY) {\n\t\t\t\tnewScrollTop = Math.max(0, Math.min(newScrollTop, Math.max(newScrollTop - further, boxEndY - viewportHeight)));\n\t\t\t}\n' +
      '\t\t}\n\n\t\treturn newScrollTop;\n'],
    ['\t\tif (!horizontalRevealRequest.minimalReveal) {\n\t\t\tboxStartX = Math.max(0, boxStartX - ViewLines.HORIZONTAL_EXTRA_PX);\n',
      '\t\tconst isOwn = caretScrolling.isOn && !this._context.configuration.isSimpleWidget, signWidth = this._context.configuration.options.get(EditorOption.fontInfo).typicalHalfwidthCharacterWidth;\n' +
      '\t\tif (isOwn && !horizontalRevealRequest.minimalReveal) {\n' +
      '\t\t\tconst beside = Math.min(caretScrolling.columns * signWidth, Math.max(0, (viewportEndX - viewportStartX - (boxEndX - boxStartX)) / 2 - 1));\n' +
      '\t\t\tboxStartX = Math.max(0, boxStartX - beside);\n\t\t\tboxEndX += beside;\n' +
      '\t\t} else if (!horizontalRevealRequest.minimalReveal) {\n\t\t\tboxStartX = Math.max(0, boxStartX - ViewLines.HORIZONTAL_EXTRA_PX);\n'],
    ['\t\tconst newScrollLeft = this._computeMinimumScrolling(viewportStartX, viewportEndX, boxStartX, boxEndX);\n',
      '\t\tlet newScrollLeft = this._computeMinimumScrolling(viewportStartX, viewportEndX, boxStartX, boxEndX);\n' +
      '\t\tconst atOnce = isOwn && !horizontalRevealRequest.minimalReveal ? caretScrolling.columnJump * signWidth : 0;\n' +
      '\t\tif (atOnce && newScrollLeft > viewportStartX) {\n\t\t\tnewScrollLeft = Math.max(newScrollLeft, Math.min(viewportStartX + atOnce, boxStartX));\n' +
      '\t\t} else if (atOnce && newScrollLeft < viewportStartX) {\n\t\t\tnewScrollLeft = Math.max(0, Math.min(newScrollLeft, Math.max(viewportStartX - atOnce, boxEndX - (viewportEndX - viewportStartX))));\n\t\t}\n'],
  ],
}, {
  // The continued rows of a wrapped line leave a column for the sign, and more where the settings say so.
  sourcePath: 'src/vs/editor/common/viewModel/monospaceLineBreaksComputer.ts',
  sourceSha256: 'e722e6cbb7e0997e0f8a9bae7c2e5c182bfd2951977a89f04824a58b13f30c2e',
  edits: [
    ['export class MonospaceLineBreaksComputerFactory implements ILineBreaksComputerFactory {\n\tpublic static create(options: IComputedEditorOptions): MonospaceLineBreaksComputerFactory {\n\t\treturn new MonospaceLineBreaksComputerFactory(\n',
      '/** Rocketbrain: columns before a continued row besides the indent of its line. */\nexport const wrapIndents = { isOn: false, additional: 0 };\n/** Those of the editor whose lines are broken now, or -1. */\nlet wrapIndentNow = -1;\n\n' +
      'export class MonospaceLineBreaksComputerFactory implements ILineBreaksComputerFactory {\n\tprivate hasWrapSigns = false;\n\n' +
      '\tpublic static create(options: IComputedEditorOptions, hasWrapSigns = false): MonospaceLineBreaksComputerFactory {\n\t\tconst made = new MonospaceLineBreaksComputerFactory(\n'],
    ['\t\t\toptions.get(EditorOption.wordWrapBreakAfterCharacters)\n\t\t);\n', '\t\t\toptions.get(EditorOption.wordWrapBreakAfterCharacters)\n\t\t);\n\t\tmade.hasWrapSigns = hasWrapSigns;\n\t\treturn made;\n'],
    ['\t\t\tfinalize: () => {\n', '\t\t\tfinalize: () => {\n\t\t\t\twrapIndentNow = this.hasWrapSigns && wrapIndents.isOn ? wrapIndents.additional : -1;\n'],
    ['\t\t}\n\t}\n\treturn wrappedTextIndentLength;\n}',
      '\t\t}\n\t}\n\tif (wrapIndentNow >= 0) {\n\t\t// The additional indent counts from the indent of the line, so without that one it does not count.\n' +
      '\t\tconst indent = wrappedTextIndentLength + (wrappingIndent === WrappingIndent.None ? 0 : wrapIndentNow) + 1;\n' +
      '\t\treturn indent + columnsForFullWidthChar <= firstLineBreakColumn ? indent : 1 + columnsForFullWidthChar <= firstLineBreakColumn ? 1 : 0;\n\t}\n\treturn wrappedTextIndentLength;\n}'],
  ],
}, {
  // Soft-Wrap belongs to one editor, and the patterns decide until it is used.
  sourcePath: 'src/vs/workbench/contrib/codeEditor/browser/toggleWordWrap.ts',
  sourceSha256: '7a90af516f996a26e1156b005295ca5dc14ff623c80cdd1c18a5af30f864120c',
  edits: [
    ['const TOGGLE_WORD_WRAP_ID = \'editor.action.toggleWordWrap\';\n',
      '/** Rocketbrain: turns the wraps of one editor, and tells what an editor has. Nothing leaves it to the state of the text. */\n' +
      'export const softWraps: { toggle?(editor: ICodeEditor): boolean; stateOf?(editor: ICodeEditor): IWordWrapTransientState | null | undefined } = {};\n\n' +
      'const TOGGLE_WORD_WRAP_ID = \'editor.action.toggleWordWrap\';\n'],
    ['\t\tconst model = editor.getModel();\n\n\t\t// Read the current state\n',
      '\t\tif (softWraps.toggle?.(editor)) {\n\t\t\treturn;\n\t\t}\n\n\t\tconst model = editor.getModel();\n\n\t\t// Read the current state\n'],
    ['\t\t\tconst transientState = readTransientState(this._editor.getModel(), this._codeEditorService);\n\n\t\t\t// Apply the state\n',
      '\t\t\tconst own = softWraps.stateOf?.(this._editor);\n\t\t\tconst transientState = own === undefined ? readTransientState(this._editor.getModel(), this._codeEditorService) : own;\n\n\t\t\t// Apply the state\n'],
  ],
}, {
  // The least height of a mark beside the scroll bar.
  sourcePath: 'src/vs/editor/browser/viewParts/overviewRuler/decorationsOverviewRuler.ts',
  sourceSha256: 'a7421635199f80773a480072538d629f311ad9efdaf7305d2db580bbb148e01e',
  edits: [
    ['const enum Constants {\n\tMIN_DECORATION_HEIGHT = 6\n}\n', 'const enum Constants {\n\tMIN_DECORATION_HEIGHT = 6\n}\n\n/** Rocketbrain: the least height of a mark in pixels, where the settings give one. */\nexport const stripeMarks: { height?: number } = {};\n'],
    ['\t\tconst minDecorationHeight = (Constants.MIN_DECORATION_HEIGHT * this._settings.pixelRatio) | 0;\n', '\t\tconst minDecorationHeight = Math.max(1, ((stripeMarks.height ?? Constants.MIN_DECORATION_HEIGHT) * this._settings.pixelRatio) | 0);\n'],
    ['\t\t\t\t\ty2 = yCenter + halfMinDecorationHeight;\n', '\t\t\t\t\ty2 = y1 + minDecorationHeight;\n'],
  ],
}] };
