'use strict';

const crypto = require('node:crypto');
const { sourceSha256: acceptanceSha256, patchJavaCompletionAcceptance } = require('./java-completion-acceptance.cjs');

// Command completion of IntelliJ IDEA 2026.3 in the suggestion list of Code OSS (docs/desktop-04930-command-completion.md): the commands stand
// behind the ordinary rows below the head "Commands", with a bulb in front and the key at the right, and a window beside the list shows
// what a command is about. The extension marks a command by its sortText; a list without such a row stays what it was. A block of code in the
// text of a command names the line it begins at behind its language: "java:12" is code the command works on, "java:+12" code it makes.

const folder = 'src/vs/editor/contrib/suggest/browser/';

/** Room for the head above the first command, in pixels. Its rule in rocketbrainWorkbench.css has the same height. */
const headHeight = 28;
/** The list is this wide when it has commands, unless the user made it another size. */
const listWidth = 542;
/** The window beside the list is this wide for words. With code it is as wide as the code, between the other two. */
const wordsWidth = 320, codeWidth = [300, 500];

const helpers = `/** Rocketbrain: what the suggestion list has to know of a row to tell a command from an ordinary suggestion. */
export interface IRocketbrainRow { readonly completion: { readonly sortText?: string; readonly filterText?: string; readonly label?: string | { readonly detail?: string } }; readonly word?: string }

/** Rocketbrain: the place of a command among the commands and whether it fixes a warning. Undefined for every other row. */
export function rocketbrainCommand(row: IRocketbrainRow | undefined): { readonly order: number; readonly isFix: boolean } | undefined {
	const mark = row?.completion.sortText; if (!mark?.startsWith('~~')) { return undefined; }
	const found = /^~~command:(\\d{4})(!?)$/.exec(mark); return found ? { order: Number(found[1]), isFix: found[2] === '!' } : undefined;
}

/**
 * Rocketbrain: the command that has the head "Commands" above it. A command that was asked for by the whole of its other name, which its
 * row then shows as a tag, stands above the head; a list of such rows alone has no head.
 */
export function rocketbrainHeadRow<T extends IRocketbrainRow>(rows: readonly T[]): T | undefined {
	const isNamed = ({ word, completion: { label, filterText } }: T) => !!word && typeof label === 'object' && !!label.detail?.startsWith(' Tag: ') && filterText?.toLowerCase() === word.toLowerCase();
	return rows.find(row => !!rocketbrainCommand(row) && !isNamed(row));
}

/**
 * Rocketbrain: what the window of a command says, for a screen reader: its code without the lines around it that name the language, its words
 * without the marks that keep them from being read as Markdown.
 */
export function rocketbrainSaid(text: string): string {
	const words = (part: string) => part.replace(/&nbsp;/g, ' ').replace(/\\\\([\\\\\\x60*_{}[\\]()#+\\-!~>])/g, '$1');
	return text.split(/^(\\x60{3,})[^\\n]*\\n([^]*?)\\n\\1[ \\t]*$/m).map((part, index) => index % 3 === 0 ? words(part) : index % 3 === 2 ? part : '').join('').trim();
}

/** Rocketbrain: whether a word in the names of a command, or of a template behind the commands, begins with what was typed. Other letters of a word find members only. */
function rocketbrainFits({ word, completion: { filterText } }: IRocketbrainRow): boolean {
	if (!word || filterText === undefined) { return true; }
	const names = filterText.toLowerCase(), typed = word.toLowerCase(), isLetter = (sign: string | undefined) => !!sign && /[\\p{L}\\p{N}_$]/u.test(sign); if (/^\\s/.test(typed)) { return false; }
	for (let at = names.indexOf(typed); at >= 0; at = names.indexOf(typed, at + 1)) { if (!isLetter(names[at - 1]) || !isLetter(names[at])) { return true; } }
	return false;
}

/**
 * Rocketbrain: the commands go behind the ordinary rows and keep their own order whatever was typed; the templates marked as such go behind
 * the commands. While a command fits a filter of several words, rows that start at its last word are about something else.
 */
export function rocketbrainCommandsBehind<T extends IRocketbrainRow>(rows: T[]): T[] {
	if (!rows.some(row => row.completion.sortText?.startsWith('~~'))) { return rows; }
	const before: T[] = [], commands: { row: T; order: number }[] = [], behind: T[] = [];
	for (const row of rows) {
		const command = rocketbrainCommand(row), isTemplate = /^~~postfix:\\d{4}$/.test(row.completion.sortText ?? ''); if ((command || isTemplate) && !rocketbrainFits(row)) { continue; }
		if (command) { commands.push({ row, order: command.order }); } else { (isTemplate ? behind : before).push(row); }
	}
	commands.sort((a, b) => a.order - b.order);
	const hasBlank = (row: T) => /\\s/.test(row.word ?? ''), isWords = commands.some(({ row }) => hasBlank(row));
	const fitting = (list: T[]) => isWords ? list.filter(hasBlank) : list;
	return [...fitting(before), ...commands.map(({ row }) => row), ...fitting(behind)];
}

`;

const files = [
  {
    sourcePath: `${folder}completionModel.ts`,
    sourceSha256: '943c88a124075585b69a82c5afff9536e0b453df38b9103362397df55dec40b5',
    edits: [
      ['/**\n * Sorted, filtered completion view model\n * */\n', `${helpers}/**\n * Sorted, filtered completion view model\n * */\n`],
      ['\tprivate _filteredItems?: StrictCompletionItem[];\n', '\tprivate _filteredItems?: StrictCompletionItem[];\n\tprivate _firstCommand?: CompletionItem;\n\tprivate _commandHead?: CompletionItem;\n'],
      ['\tgetItemsByProvider(): ReadonlyMap<', '\t/** Rocketbrain: the first command of the list. */\n\tget firstCommand(): CompletionItem | undefined {\n\t\tthis._ensureCachedState();\n\t\treturn this._firstCommand;\n\t}\n\n\t/** Rocketbrain: the row that has the head of the commands above it. */\n\tget commandHead(): CompletionItem | undefined {\n\t\tthis._ensureCachedState();\n\t\treturn this._commandHead;\n\t}\n\n\tgetItemsByProvider(): ReadonlyMap<'],
      ['\t\tthis._filteredItems = target.sort(this._snippetCompareFn);\n',
        '\t\tthis._filteredItems = rocketbrainCommandsBehind(target.sort(this._snippetCompareFn));\n\t\tthis._firstCommand = this._filteredItems.find(rocketbrainCommand);\n\t\tthis._commandHead = rocketbrainHeadRow(this._filteredItems);\n'],
    ],
  },
  {
    // With "Insert selected suggestion by pressing space, dot, …" on, the second of two dots would insert the chosen member.
    sourcePath: `${folder}suggestCommitCharacters.ts`,
    sourceSha256: '6a2660a3ba30ae166088e2f0d18cc65f2f8ac999ab0fa2b4ad8feb3d4af1cea1',
    edits: [
      ["\t\t\t\tconst ch = text.charCodeAt(text.length - 1);\n",
        "\t\t\t\tconst ch = text.charCodeAt(text.length - 1);\n" +
        "\t\t\t\t// Rocketbrain: the second dot asks for the commands only.\n" +
        "\t\t\t\tconst caret = editor.getPosition();\n" +
        "\t\t\t\tif (text === '.' && caret && this._active.item.model.firstCommand && editor.getModel()?.getLineContent(caret.lineNumber)[caret.column - 2] === '.') {\n\t\t\t\t\treturn;\n\t\t\t\t}\n"],
    ],
  },
  {
    sourcePath: `${folder}suggestWidgetRenderer.ts`,
    sourceSha256: 'b79f987691df6538df0912664128a2bc5f86d06273ee4dc9b1b355bd1e36397b',
    edits: [
      ["import { CompletionItem } from './suggest.js';\n", "import { rocketbrainCommand } from './completionModel.js';\nimport { CompletionItem } from './suggest.js';\n"],
      ["\treadonly templateId = 'suggestion';\n", "\treadonly templateId = 'suggestion';\n\n\t/** Rocketbrain: whether the head of the commands stands above a row. */\n\tisFirstCommand: (element: CompletionItem) => boolean = () => false;\n"],
      ['\t\tif (completion.tags && completion.tags.indexOf(CompletionItemTag.Deprecated) >= 0) {\n',
        '\t\t// Rocketbrain: a command has a bulb, a yellow one when it fixes a warning. Rows are used again for other suggestions.\n' +
        '\t\tconst command = rocketbrainCommand(element), isFirst = !!command && this.isFirstCommand(element);\n' +
        "\t\tdata.root.classList.toggle('rocketbrain-command', !!command);\n" +
        "\t\tdata.root.classList.toggle('rocketbrain-first-command', isFirst);\n" +
        "\t\tfor (const head of [...data.root.children].filter(child => child.classList.contains('rocketbrain-command-head'))) {\n\t\t\thead.remove();\n\t\t}\n" +
        '\t\tif (command) {\n' +
        "\t\t\tdata.icon.className = 'icon hide';\n" +
        "\t\t\tdata.iconContainer.className = '';\n" +
        "\t\t\tdata.iconContainer.classList.add('suggest-icon', 'rocketbrain-command-bulb', ...ThemeIcon.asClassNameArray(Codicon.lightbulb));\n" +
        "\t\t\tdata.iconContainer.classList.toggle('rocketbrain-command-fix', command.isFix);\n" +
        '\t\t\tlabelOptions.extraClasses = undefined;\n' +
        '\t\t}\n' +
        '\t\tif (isFirst) {\n' +
        "\t\t\tappend(data.root, $('.rocketbrain-command-head', { 'aria-hidden': 'true' })).textContent = nls.localize('rocketbrainCommands', \"Commands\");\n" +
        '\t\t}\n\n' +
        '\t\tif (completion.tags && completion.tags.indexOf(CompletionItemTag.Deprecated) >= 0) {\n'],
    ],
  },
  {
    // The window of a command is as wide and as high as what it shows, and is not drawn again while it shows the same.
    sourcePath: `${folder}suggestWidgetDetails.ts`,
    sourceSha256: '161dcfdc499924d4ef5f19a6a0c41a9092168e3b26e124ae8721749f4d577484',
    edits: [
      ["import { CompletionItem } from './suggest.js';\n", "import { rocketbrainCommand } from './completionModel.js';\nimport { CompletionItem } from './suggest.js';\n"],
      ['\tprivate _size = new dom.Dimension(330, 0);\n', '\tprivate _size = new dom.Dimension(330, 0);\n\tprivate _shownCommand: string | undefined;\n\tprivate _ordinaryWidth: number | undefined;\n'],
      ["\trenderLoading(): void {\n", '\trenderLoading(): void {\n\t\tthis._shownCommand = undefined;\n'],
      ['\trenderItem(item: CompletionItem, explainMode: boolean): void {\n\t\tthis._renderDisposeable.clear();\n\n\t\tlet { detail, documentation } = item.completion;\n',
        '\t/** Rocketbrain: whether a command is what the window shows. */\n' +
        "\tget isCommand(): boolean {\n\t\treturn this.domNode.classList.contains('rocketbrain-command');\n\t}\n\n" +
        '\t/** Rocketbrain: as wide as the code of a command. Another row gets the width back that it had before. */\n' +
        '\tprivate _contentWidth(): number {\n' +
        '\t\tif (!this.isCommand && this._ordinaryWidth === undefined) {\n\t\t\treturn this._size.width;\n\t\t}\n' +
        '\t\t// eslint-disable-next-line no-restricted-syntax\n' +
        "\t\tconst code = [...this._docs.querySelectorAll<HTMLElement>('div[data-code], .rocketbrain-command-code')].map(element => element.offsetWidth + 14);\n" +
        `\t\tconst width = this.isCommand ? Math.min(${codeWidth[1]}, Math.max(code.length ? ${codeWidth[0]} : ${wordsWidth}, ...code)) : this._ordinaryWidth!;\n` +
        '\t\tthis._ordinaryWidth = this.isCommand ? this._ordinaryWidth ?? this._size.width : undefined;\n' +
        '\t\t// The height is asked next, and words take more lines in a narrower window.\n\t\tthis.domNode.style.width = `${width}px`;\n\t\treturn width;\n\t}\n\n' +
        '\t/** Rocketbrain: the numbers of the lines in front of the code of a command. */\n' +
        '\tprivate _numberLines(text: string): void {\n' +
        "\t\t// eslint-disable-next-line no-restricted-syntax\n\t\tconst found = /^(```+)\\w+:(\\+?)(\\d+)\\n([^]*?)\\n\\1$/m.exec(text), code = found && this._docs.querySelector<HTMLElement>('div[data-code]');\n" +
        '\t\tif (!code) {\n\t\t\treturn;\n\t\t}\n' +
        "\t\tconst numbered = dom.$('.rocketbrain-command-code'), lines = dom.append(numbered, dom.$('.rocketbrain-command-lines', { 'aria-hidden': 'true' }));\n" +
        "\t\tnumbered.classList.toggle('rocketbrain-command-made', !!found[2]);\n" +
        "\t\tlines.textContent = found[4].split('\\n').map((_, index) => Number(found[3]) + index).join('\\n');\n\t\tthis._editor.applyFontInfo(lines);\n" +
        '\t\tcode.parentElement!.insertBefore(numbered, code);\n\t\tnumbered.appendChild(code);\n\t}\n\n' +
        '\trenderItem(item: CompletionItem, explainMode: boolean): void {\n' +
        '\t\tlet { detail, documentation } = item.completion;\n\n' +
        "\t\tconst shown = !explainMode && rocketbrainCommand(item) ? `${detail ?? ''}\\n${typeof documentation === 'string' ? documentation : documentation?.value ?? ''}` : undefined;\n" +
        '\t\tif (shown !== undefined && shown === this._shownCommand && !this.isEmpty) {\n\t\t\treturn;\n\t\t}\n' +
        '\t\tthis._shownCommand = shown;\n' +
        "\t\tthis.domNode.classList.toggle('rocketbrain-command', shown !== undefined);\n" +
        '\t\tthis._renderDisposeable.clear();\n'],
      ['\t\t\t\t\tthis.layout(this._size.width, this._type.clientHeight + this._docs.clientHeight);\n\t\t\t\t\tthis._onDidChangeContents.fire(this);\n',
        '\t\t\t\t\tthis.layout(this._contentWidth(), this._type.clientHeight + this._docs.clientHeight);\n\t\t\t\t\tthis._onDidChangeContents.fire(this);\n'],
      ['\t\t\tthis._renderDisposeable.add(renderedContents);\n', "\t\t\tthis._renderDisposeable.add(renderedContents);\n\t\t\tthis._numberLines(shown === undefined ? '' : documentation.value);\n"],
      ['\t\tthis._body.scrollTop = 0;\n\n\t\tthis.layout(this._size.width, this._type.clientHeight + this._docs.clientHeight);\n',
        '\t\tthis._body.scrollTop = 0;\n\n\t\tthis.layout(this._contentWidth(), this._type.clientHeight + this._docs.clientHeight);\n'],
      ['\t\tconst defaultMinSize = new dom.Dimension(220, 2 * info.lineHeight);\n', '\t\tconst defaultMinSize = new dom.Dimension(220, (this.widget.isCommand ? 1 : 2) * info.lineHeight);\n'],
    ],
  },
  {
    sourcePath: `${folder}suggestWidget.ts`,
    sourceSha256: '6d78df45cd6c9c4bd3b7fc2e3a237c3ace416d9fb7c8774d9797a2a4906b614d',
    edits: [
      ["import { CompletionModel } from './completionModel.js';\n", "import { CompletionModel, rocketbrainCommand, rocketbrainSaid } from './completionModel.js';\n"],
      ['\tprivate _explainMode: boolean = false;\n',
        '\tprivate _explainMode: boolean = false;\n\t/** Rocketbrain: whether a command opened the window beside the list, whether the user closed it while this list is open, and whether that took it from every row. */\n\tprivate _isCommandDetails: boolean = false;\n\tprivate _isCommandDetailsOff: boolean = false;\n\tprivate _isCommandWantedOff: boolean = false;\n'],
      ['\t\tconst renderer = instantiationService.createInstance(ItemRenderer, this.editor);\n',
        '\t\tconst renderer = instantiationService.createInstance(ItemRenderer, this.editor);\n\t\trenderer.isFirstCommand = element => element === this._completionModel?.commandHead;\n'],
      ['\t\t\tgetHeight: (_element: CompletionItem): number => this.getLayoutInfo().itemHeight,\n',
        `\t\t\tgetHeight: (element: CompletionItem): number => this.getLayoutInfo().itemHeight + (element === this._completionModel?.commandHead ? ${headHeight} : 0),\n`],
      ['\t\t\t\t\tconst kindLabel = CompletionItemKinds.toLabel(item.completion.kind);\n',
        "\t\t\t\t\tconst kindLabel = rocketbrainCommand(item) ? nls.localize('rocketbrainCommand', \"Command\") : CompletionItemKinds.toLabel(item.completion.kind);\n"],
      ["label = nls.localize('label.desc', '{0}, {1}, {2}', label, description, kindLabel);\n\t\t\t\t\t\t}\n",
        "label = nls.localize('label.desc', '{0}, {1}, {2}', label, description, kindLabel);\n" +
        "\t\t\t\t\t\t} else if (rocketbrainCommand(item)) {\n\t\t\t\t\t\t\tlabel = nls.localize('label', '{0}, {1}', label, kindLabel);\n\t\t\t\t\t\t}\n"],
      // The label of a row is made while the row is drawn, and no row is chosen then: the question is about the row itself.
      ['\t\t\t\t\tif (!item.isResolved || !this._isDetailsVisible()) {\n', '\t\t\t\t\tif (!item.isResolved || !this._isDetailsVisible(item)) {\n'],
      ["\t\t\t\t\treturn nls.localize('ariaCurrenttSuggestionReadDetails', \"{0}, docs: {1}\", label, docs);\n",
        '\t\t\t\t\t// Rocketbrain: a command is read in plain words, and one whose window says nothing by its name alone.\n' +
        '\t\t\t\t\tconst said = rocketbrainCommand(item) ? rocketbrainSaid(docs) : undefined;\n' +
        "\t\t\t\t\treturn said === '' ? label : nls.localize('ariaCurrenttSuggestionReadDetails', \"{0}, docs: {1}\", label, said ?? docs);\n"],
      ['\t\te.browserEvent.stopPropagation();\n\n\t\tthis._select(e.element, e.index);\n',
        '\t\te.browserEvent.stopPropagation();\n\n' +
        '\t\t// Rocketbrain: the head above the first command is part of its row but chooses nothing. A tap names the element it began on.\n' +
        "\t\tconst target = (e.browserEvent as { readonly initialTarget?: EventTarget }).initialTarget ?? e.browserEvent.target;\n" +
        "\t\tif (dom.isHTMLElement(target) && target.classList.contains('rocketbrain-command-head')) {\n\t\t\treturn;\n\t\t}\n\n" +
        '\t\tthis._select(e.element, e.index);\n'],
      ['\t\t\tthis._focusedItem = item;\n\n\t\t\tthis._list.reveal(index);\n', '\t\t\tthis._focusedItem = item;\n\t\t\tthis._leaveCommandDetails();\n\n\t\t\tthis._list.reveal(index);\n'],
      ['\t\t\t\tthis._cappedHeight = undefined;\n\t\t\t\tthis._explainMode = false;\n',
        '\t\t\t\tthis._cappedHeight = undefined;\n\t\t\t\tthis._explainMode = false;\n\t\t\t\tthis._leaveCommandDetails();\n\t\t\t\tthis._isCommandDetailsOff = this._isCommandWantedOff = false;\n'],
      ['\t\t\tthis._list.setFocus(noFocus ? [] : [selectionIndex]);\n\t\t} finally {\n', '\t\t\tthis._list.setFocus(noFocus ? [] : [selectionIndex]);\n\t\t\tthis._leaveCommandDetails();\n\t\t} finally {\n'],
      ['\t\tif (this._isDetailsVisible()) {\n\t\t\t// hide details widget\n\t\t\tthis._pendingShowDetails.clear();\n\t\t\tthis._ctxSuggestWidgetDetailsVisible.set(false);\n\t\t\tthis._setDetailsVisible(false);\n',
        '\t\t// Rocketbrain: closing what a command opened by itself, and opening it again, says nothing about the other rows.\n' +
        '\t\tconst isCommand = !!rocketbrainCommand(this._list.getFocusedElements()[0]);\n' +
        '\t\tif (this._isDetailsVisible()) {\n\t\t\t// hide details widget\n\t\t\tthis._pendingShowDetails.clear();\n\t\t\tthis._ctxSuggestWidgetDetailsVisible.set(false);\n' +
        '\t\t\t// With the window on for every row the key takes it from every row, on a command too. The next press gives it back, also on a command.\n' +
        '\t\t\tthis._isCommandWantedOff = isCommand && this._isDetailsWanted();\n' +
        '\t\t\tif (!isCommand || this._isCommandWantedOff) {\n\t\t\t\tthis._setDetailsVisible(false);\n\t\t\t}\n' +
        '\t\t\tthis._isCommandDetailsOff = isCommand;\n\t\t\tthis._isCommandDetails = false;\n'],
      ['\t\t\tthis._ctxSuggestWidgetDetailsVisible.set(true);\n\t\t\tthis._setDetailsVisible(true);\n',
        '\t\t\tthis._ctxSuggestWidgetDetailsVisible.set(true);\n\t\t\tif (!isCommand || this._isCommandWantedOff) {\n\t\t\t\tthis._setDetailsVisible(true);\n\t\t\t}\n\t\t\tthis._isCommandDetailsOff = this._isCommandWantedOff = false;\n'],
      ['\tprivate _showDetails(loading: boolean, focused: boolean): void {\n',
        '\t/** Rocketbrain: the window that a command opened by itself goes with it, unless the user wants it for every row. */\n' +
        '\tprivate _leaveCommandDetails(): void {\n' +
        '\t\tif (!this._isCommandDetails || this._isDetailsVisible()) {\n\t\t\treturn;\n\t\t}\n' +
        '\t\tthis._isCommandDetails = false;\n\t\tthis._pendingShowDetails.clear();\n\t\tthis._ctxSuggestWidgetDetailsVisible.set(false);\n' +
        "\t\tthis._details.hide();\n\t\tthis._details.widget.clearContents();\n\t\tthis.element.domNode.classList.remove('shows-details');\n\t}\n\n" +
        '\tprivate _showDetails(loading: boolean, focused: boolean): void {\n\t\tif (!this._isDetailsWanted()) {\n\t\t\tthis._isCommandDetails = true;\n\t\t}\n'],
      // PageDown takes the focus away for a moment, and the window has nothing to show then.
      ['\t\t\tthis._pendingShowDetails.clear();\n\t\t\tthis._details.show();\n', '\t\t\tthis._pendingShowDetails.clear();\n\t\t\tif (!this._list.getFocusedElements().length) {\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tthis._details.show();\n'],
      ['\t\t\tlet preferredWidth = this._completionModel ? this._completionModel.stats.pLabelLen * info.typicalHalfwidthCharacterWidth : width;\n',
        '\t\t\tlet preferredWidth = this._completionModel ? this._completionModel.stats.pLabelLen * info.typicalHalfwidthCharacterWidth : width;\n\n' +
        '\t\t\t// Rocketbrain: the name of a command and its key stand in one line.\n' +
        '\t\t\tif (this._completionModel?.firstCommand && !this._persistedSize.restore()) {\n' +
        `\t\t\t\twidth = Math.max(width, Math.min(maxWidth, ${listWidth}));\n\t\t\t\tpreferredWidth = Math.max(preferredWidth, width);\n\t\t\t}\n`],
      ["\tprivate _isDetailsVisible(): boolean {\n",
        '\t/** Rocketbrain: whether the window shows for a row, the chosen one unless another is given: for every row where the user wants that, else for a command. */\n' +
        '\tprivate _isDetailsVisible(row: CompletionItem | undefined = this._list.getFocusedElements()[0]): boolean {\n\t\treturn this._isDetailsWanted() || !this._isCommandDetailsOff && !!rocketbrainCommand(row);\n\t}\n\n' +
        '\t/** Rocketbrain: what the user chose for every row. */\n\tprivate _isDetailsWanted(): boolean {\n'],
    ],
  },
  {
    // A row takes what was put behind the caret since the list was asked for: a quote or a bracket that the editor closed. Code OSS counts
    // that from the newest request, but the first letter of a new word asks again and keeps every row it has. A command kept so left the
    // closed sign behind, and took it away afterwards in an undo step of its own. Now it counts from the request it came with.
    sourcePath: `${folder}suggestController.ts`,
    sourceSha256: acceptanceSha256,
    // The build writes what desktop/java-completion-acceptance.cjs makes of this file first and the files of this list after it, so the
    // text from here has both.
    also: patchJavaCompletionAcceptance,
    edits: [
      ["import { DisposableStore, dispose, IDisposable, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';\n",
        "import { DisposableMap, DisposableStore, dispose, IDisposable, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';\n"],
      ["import { CompletionItem, Context as SuggestContext, ISuggestItemPreselector, suggestWidgetStatusbarMenu } from './suggest.js';\n",
        "import { rocketbrainCommand } from './completionModel.js';\nimport { CompletionItem, Context as SuggestContext, ISuggestItemPreselector, suggestWidgetStatusbarMenu } from './suggest.js';\n"],
      ['\tprivate readonly _lineSuffix = new MutableDisposable<LineSuffix>();\n',
        '\tprivate readonly _lineSuffix = new MutableDisposable<LineSuffix>();\n' +
        '\t/** Rocketbrain: what stood behind the caret at each request of the open list, by the place of the request. */\n' +
        '\tprivate readonly _requestSuffixes = new DisposableMap<string, LineSuffix>();\n'],
      ['\t\t\tthis._lineSuffix.value = new LineSuffix(this.editor.getModel()!, e.position);\n',
        '\t\t\tthis._lineSuffix.value = new LineSuffix(this.editor.getModel()!, e.position);\n' +
        '\t\t\tthis._requestSuffixes.set(`${e.position.lineNumber}:${e.position.column}`, new LineSuffix(this.editor.getModel()!, e.position));\n'],
      ['\t\t\tif (!e.retrigger) {\n\t\t\t\tthis.widget.value.hideWidget();\n\t\t\t}\n',
        '\t\t\tif (!e.retrigger) {\n\t\t\t\tthis.widget.value.hideWidget();\n\t\t\t\tthis._requestSuffixes.clearAndDisposeAll();\n\t\t\t}\n'],
      ['\t\tthis._lineSuffix.dispose();\n', '\t\tthis._lineSuffix.dispose();\n\t\tthis._requestSuffixes.dispose();\n'],
      ['\t\tconst suffixDelta = this._lineSuffix.value ? this._lineSuffix.value.delta(this.editor.getPosition()) : 0;\n',
        '\t\t// Rocketbrain: a command counts from its own request, every other row as before.\n' +
        '\t\tconst suffix = (rocketbrainCommand(item) && this._requestSuffixes.get(`${item.position.lineNumber}:${item.position.column}`)) || this._lineSuffix.value;\n' +
        '\t\tconst suffixDelta = suffix ? suffix.delta(this.editor.getPosition()) : 0;\n'],
    ],
  },
];

function patchText(file, source) {
  return file.edits.reduce((text, [before, after]) => {
    const first = text.indexOf(before);
    if (first < 0 || text.indexOf(before, first + before.length) >= 0) {
      throw new Error(`Pinned suggestion list anchor is missing or repeated in ${file.sourcePath}.`);
    }
    return text.slice(0, first) + after + text.slice(first + before.length);
  }, source);
}

function patchSource(file, source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== file.sourceSha256) throw new Error(`Unexpected original ${file.sourcePath} (SHA-256 ${received}).`);
  const patched = patchText(file, normalized); return file.also ? file.also(patched) : patched;
}

module.exports = { files, headHeight, helpers, listWidth, patchSource, patchText };
