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
  // Extend Selection takes a part of a name before the whole one only where the setting for it is on.
  sourcePath: 'src/vs/editor/contrib/smartSelect/browser/wordSelections.ts',
  sourceSha256: 'b9a9acefe45675933f0fd56dd3e28b9d904c589f6548ad8ee0dd1e986a2eb4a6',
  edits: [
    ['export class WordSelectionRangeProvider implements SelectionRangeProvider {\n',
      '/** Rocketbrain: the part of a name around a place in it. Nothing takes the whole name at once. */\n' +
      'export const wordParts: { of?(name: string, at: number): [number, number] | undefined } = {};\n\n' +
      'export class WordSelectionRangeProvider implements SelectionRangeProvider {\n'],
    ['\t\t\tif (this.selectSubwords) {\n',
      '\t\t\tif (wordParts.of) {\n\t\t\t\tconst name = model.getWordAtPosition(position), part = name && wordParts.of(name.word, position.column - name.startColumn);\n' +
      '\t\t\t\tif (name && part) {\n\t\t\t\t\tbucket.push({ range: new Range(position.lineNumber, name.startColumn + part[0], position.lineNumber, name.startColumn + part[1]) });\n\t\t\t\t}\n' +
      '\t\t\t} else if (this.selectSubwords) {\n'],
  ],
}, {
  // A click on a name in the breadcrumbs goes there. Its list of names still comes with the keys, and with a click on a folder or a file.
  sourcePath: 'src/vs/workbench/browser/parts/editor/breadcrumbsControl.ts',
  sourceSha256: '960d87593723ac3c110122746f813ca20ac510f5c73d246156afce82655e053e',
  edits: [
    ['\t\tconst group = this._getEditorGroup(event.payload);\n\t\tif (group !== undefined) {\n\t\t\t// reveal the item\n',
      '\t\tconst group = this._getEditorGroup(event.payload) ?? (event.payload instanceof StandardMouseEvent && !(element instanceof FileElement) ? ACTIVE_GROUP : undefined);\n\t\tif (group !== undefined) {\n\t\t\t// reveal the item\n'],
    // The outline knows its own element only, not what the breadcrumbs put around it: Code OSS goes nowhere here.
    ['\t\t\telement.outline.reveal(element, { pinned }, group === SIDE_GROUP, false);\n', '\t\t\telement.outline.reveal(element.element, { pinned }, group === SIDE_GROUP, false);\n'],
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
}, {
  // The mark of a tab (rocketbrainEditorExtras.ts).
  sourcePath: 'src/vs/editor/browser/viewParts/whitespace/whitespace.ts',
  sourceSha256: '9dcce4d4502014a2f85cf0ed559ddd6346c8f40be516d20e9f017f51b7b576c7',
  edits: [
    ['class WhitespaceOptions {\n',
      '/** Rocketbrain: how a tab is drawn. Without a path the arrow below is. */\n' +
      'export const tabMarks: { draw?(lineHeight: number, spaceWidth: number, left: number, width: number): string } = {};\n\nclass WhitespaceOptions {\n'],
    ['\t\t\t\t\tresult += this._renderArrow(lineHeight, spaceWidth, visibleRange.left);\n',
      '\t\t\t\t\tconst tabWidth = tabMarks.draw ? Math.max(spaceWidth, (ctx.visibleRangeForPosition(new Position(lineNumber, charIndex + 2))?.left ?? 0) - visibleRange.left) : spaceWidth;\n' +
      '\t\t\t\t\tmaxLeft = Math.max(maxLeft, visibleRange.left + tabWidth - spaceWidth);\n' +
      '\t\t\t\t\tresult += tabMarks.draw?.(lineHeight, spaceWidth, visibleRange.left, tabWidth) ?? this._renderArrow(lineHeight, spaceWidth, visibleRange.left);\n'],
  ],
}, {
  // The names of signs that cannot be seen.
  sourcePath: 'src/vs/editor/common/viewLayout/viewLineRenderer.ts',
  sourceSha256: '6ddd86b1e0f2181dabcd3d2d139e07d6f4b60a93092e048ce4dc17aa38dbc4fc',
  edits: [
    ['import { InlineDecorationType } from \'../viewModel/inlineDecorations.js\';\n', 'import { InlineDecorationType, injectedTextClass } from \'../viewModel/inlineDecorations.js\';\n'],
    // What the editor writes into a line by itself, such as a hint, has U+00A0 for its blanks. There only the signs count that Code OSS tells.
    ['function isControlCharacter(charCode: number): boolean {\n',
      '/** Rocketbrain: the short name that is drawn for a sign that cannot be seen. */\n' +
      'export const signNames: { of?(charCode: number): string | undefined } = {};\n\n' +
      'function isControlCharacter(charCode: number, isInjected: boolean): boolean {\n\tif (signNames.of && !isInjected) {\n\t\treturn signNames.of(charCode) !== undefined;\n\t}\n'],
    ['\t\ttokens = extractControlCharacters(lineContent, tokens);\n', '\t\ttokens = extractControlCharacters(lineContent, tokens, input.lineDecorations.filter(one => one.className.includes(injectedTextClass)));\n'],
    ['function extractControlCharacters(lineContent: string, tokens: LinePart[]): LinePart[] {\n', 'function extractControlCharacters(lineContent: string, tokens: LinePart[], injected: readonly LineDecoration[]): LinePart[] {\n'],
    ['\t\t\tif (isControlCharacter(charCode)) {\n', '\t\t\tif (isControlCharacter(charCode, injected.some(one => one.startColumn <= charOffset + 1 && charOffset + 1 < one.endColumn))) {\n'],
    // The signs of the text itself were drawn with their names before this place.
    ['renderControlCharacters && isControlCharacter(charCode)) {\n', 'renderControlCharacters && isControlCharacter(charCode, true)) {\n'],
    ['\t\t} else {\n\n\t\t\tsb.appendASCIICharCode(CharCode.GreaterThan);\n',
      '\t\t} else {\n\t\t\tconst hasNames = renderControlCharacters && signNames.of !== undefined && partType.indexOf(\'mtkcontrol\') >= 0;\n\n\t\t\tsb.appendASCIICharCode(CharCode.GreaterThan);\n'],
    ['\t\t\t\tlet producedCharacters = 1;\n\t\t\t\tlet charWidth = 1;\n\n\t\t\t\tswitch (charCode) {\n',
      '\t\t\t\tlet producedCharacters = 1;\n\t\t\t\tlet charWidth = 1;\n\n\t\t\t\tconst signName = hasNames ? signNames.of!(charCode) : undefined;\n' +
      '\t\t\t\tif (signName) {\n\t\t\t\t\tsb.appendString(signName);\n\t\t\t\t\tproducedCharacters = charWidth = signName.length;\n\t\t\t\t} else switch (charCode) {\n'],
  ],
}, {
  // Which pieces of a line the editor wrote there by itself: the names of signs stay out of them.
  sourcePath: 'src/vs/editor/common/viewModel/inlineDecorations.ts',
  sourceSha256: '8567e69c52958cb75cf819a38a407f5c5f79db726b8abef84a3d6200ef4a8d65',
  edits: [
    ['export class InlineDecoration {\n', '/** Rocketbrain: the class of every text that is not in the file. */\nexport const injectedTextClass = \'rb-injected\';\n\nexport class InlineDecoration {\n'],
    ['\t\t\t\t\tif (options.inlineClassName) {\n', '\t\t\t\t\tif (options.inlineClassName || length) {\n'],
    ['new InlineDecoration(range, options.inlineClassName, type)', 'new InlineDecoration(range, length ? `${options.inlineClassName ?? \'\'} ${injectedTextClass}`.trim() : options.inlineClassName!, type)'],
  ],
}, {
  // Where a line goes that was copied without a selection.
  sourcePath: 'src/vs/editor/common/cursor/cursorTypeEditOperations.ts',
  sourceSha256: 'b6911a6b0d560efe6a90fe24bd487b296d08259db003164eca0b9793d5dca30c',
  edits: [
    ['export class PasteOperation {\n',
      '/** Rocketbrain: a line copied without a selection goes above the line of the caret, to the caret, or without its spaces into the line. */\n' +
      'export const linePastes: { mode: \'above\' | \'caret\' | \'trim\' } = { mode: \'above\' };\n\nexport class PasteOperation {\n'],
    ['\t\t\tif (pasteOnNewLine) {\n\t\t\t\t// Paste entire line at the beginning of line\n',
      '\t\t\tif (pasteOnNewLine && (linePastes.mode === \'caret\' || linePastes.mode === \'trim\' && /\\S/.test(model.getLineContent(position.lineNumber).substring(0, position.column - 1)))) {\n' +
      '\t\t\t\tcommands[i] = new ReplaceCommand(selection, linePastes.mode === \'trim\' ? text.trim() : text);\n' +
      '\t\t\t} else if (pasteOnNewLine) {\n\t\t\t\t// Paste entire line at the beginning of line\n'],
  ],
}] };
