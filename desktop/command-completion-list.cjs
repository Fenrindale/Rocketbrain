'use strict';

const crypto = require('node:crypto');
const { sourceSha256: acceptanceSha256, jdtCommand, patchJavaCompletionAcceptance } = require('./java-completion-acceptance.cjs');

// Command completion of IntelliJ IDEA 2026.3 in the suggestion list of Code OSS (docs/desktop-04930-command-completion.md): the commands stand
// behind the ordinary rows below the head "Commands", with a bulb in front and the key at the right, and a window beside the list shows
// what a command is about. The extension marks a command by its sortText; a list without such a row stays what it was. A block of code in the
// text of a command names the line it begins at behind its language: "java:12" is code the command works on, "java:+12" code it makes.

const folder = 'src/vs/editor/contrib/suggest/browser/';

/** Room for the head above the first command, in pixels. Its rule in rocketbrainWorkbench.css has the same height. */
const headHeight = 28;
/** The list is this wide when it has commands, unless the user made it another size. */
const listWidth = 542;
/** The engine is asked about a row that the letters chose once it has been the chosen one for so long, in ms. */
const chosenTime = 250;
/** The window beside the list is this wide for words. With code it is as wide as the code, between the other two. */
const wordsWidth = 320, codeWidth = [300, 500];

const helpers = `/** Rocketbrain: what the suggestion list has to know of a row to tell a command from an ordinary suggestion. */
export interface IRocketbrainRow { readonly completion: { readonly sortText?: string; readonly filterText?: string; readonly label?: string | { readonly label?: string; readonly detail?: string } }; readonly word?: string }

/** Rocketbrain: the place of a command among the commands and whether it fixes a warning. Undefined for every other row. */
export function rocketbrainCommand(row: IRocketbrainRow | undefined): { readonly order: number; readonly isFix: boolean } | undefined {
	const mark = row?.completion.sortText; if (!mark?.startsWith('~~')) { return undefined; }
	const found = /^~~command:(\\d{4})(!?)$/.exec(mark); return found ? { order: Number(found[1]), isFix: found[2] === '!' } : undefined;
}

/**
 * Rocketbrain: whether every letter behind the last dots of a line asks for the commands again: behind two dots, and behind one where
 * nothing has members. The rows are then those of the letters, and rows of fewer letters have to be narrowed as the extension does it.
 */
export function rocketbrainAsks(before: string): boolean {
	return /(?:(?:^|[^.])\\.|^|[\\s;{}])\\.[^.]*$/.test(before);
}

/** Rocketbrain: the name and the other name of a command that was listed before a letter was typed. The row of a later answer has what is left of one of them. */
function rocketbrainNames({ completion: { label, filterText } }: IRocketbrainRow): readonly [string, string] | undefined {
	const name = typeof label === 'object' ? label.label : label; return name && filterText?.startsWith(\`\${name} \`) ? [name, filterText.slice(name.length + 1)] : undefined;
}

/** Rocketbrain: whether the whole of the other name was typed. */
function rocketbrainIsWhole(row: IRocketbrainRow): boolean {
	return !!row.word && rocketbrainNames(row)?.[1].toLowerCase() === row.word.toLowerCase();
}

/** Rocketbrain: how many more letters are typed than the other name that a row of an answer shows as its tag. Undefined where the letters are not that name or there is no tag. */
function rocketbrainBehindTag({ word, completion: { label } }: IRocketbrainRow): number | undefined {
	const tag = typeof label === 'object' ? /^ Tag: '(.+)'$/.exec(label.detail ?? '')?.[1] : undefined;
	return word && tag && word.toLowerCase().startsWith(tag.toLowerCase()) ? word.length - tag.length : undefined;
}

/**
 * Rocketbrain: the command that has the head "Commands" above it. A command that was asked for by the whole of its other name, which its
 * row then shows as a tag, stands above the head, also while more is typed behind that name; a list of such rows alone has no head.
 * isAsked: whether the letters ask for the commands again (rocketbrainAsks).
 */
export function rocketbrainHeadRow<T extends IRocketbrainRow>(rows: readonly T[], isAsked = false): T | undefined {
	return rows.find(row => !!rocketbrainCommand(row) && rocketbrainBehindTag(row) === undefined && !(isAsked && rocketbrainIsWhole(row)));
}

/**
 * Rocketbrain: what the window of a command says, for a screen reader: its code without the lines around it that name the language, its words
 * without the marks that keep them from being read as Markdown.
 */
export function rocketbrainSaid(text: string): string {
	const words = (part: string) => part.replace(/&nbsp;/g, ' ').replace(/\\\\([\\\\\\x60*_{}[\\]()#+\\-!~>])/g, '$1');
	return text.split(/^(\\x60{3,})[^\\n]*\\n([^]*?)\\n\\1[ \\t]*$/m).map((part, index) => index % 3 === 0 ? words(part) : index % 3 === 2 ? part : '').join('').trim();
}

/** Rocketbrain: whether a word of a name begins with what was typed. */
function rocketbrainBegins(name: string, typed: string): boolean {
	const letters = name.toLowerCase(), wanted = typed.toLowerCase(), isLetter = (sign: string | undefined) => !!sign && /[\\p{L}\\p{N}_$]/u.test(sign);
	for (let at = letters.indexOf(wanted); at >= 0; at = letters.indexOf(wanted, at + 1)) { if (!isLetter(letters[at - 1]) || !isLetter(letters[at])) { return true; } }
	return false;
}

/**
 * Rocketbrain: whether a word in the names of a command, or of a template behind the commands, begins with what was typed. Other letters of
 * a word find members only. Where the letters ask for the commands again this finds what matchOf in src/java/command-completion.js finds:
 * one of the two names, and the first two letters of the other name may be exchanged.
 */
export function rocketbrainFits(row: IRocketbrainRow, isAsked = false): boolean {
	const { word, completion: { filterText } } = row; if (!word || filterText === undefined) { return true; } if (/^\\s/.test(word)) { return false; }
	const names = isAsked && rocketbrainCommand(row) ? rocketbrainNames(row) : undefined; if (!names) { return rocketbrainBegins(filterText, word); }
	return names.some(name => rocketbrainBegins(name, word)) || word.length > 1 && rocketbrainBegins(names[1], word[1] + word[0] + word.slice(2));
}

/**
 * Rocketbrain: the commands go behind the ordinary rows and keep their own order whatever was typed; the templates marked as such go behind
 * the commands. While a command fits a filter of several words, rows that start at its last word are about something else. Where the letters
 * ask for the commands again, one that is asked for by the whole of its other name is the first. An answer to that name has it there, and
 * says nothing of where it stands otherwise. Behind more letters it goes behind the rest: only repairs and intentions still fit then, and
 * those stand before every command.
 */
export function rocketbrainCommandsBehind<T extends IRocketbrainRow>(rows: T[], isAsked = false): T[] {
	if (!rows.some(row => row.completion.sortText?.startsWith('~~'))) { return rows; }
	const before: T[] = [], commands: { row: T; order: number }[] = [], behind: T[] = [], moved = (row: T) => rocketbrainIsWhole(row) ? -1e4 : (rocketbrainBehindTag(row) ?? 0) > 0 ? 1e4 : 0;
	for (const row of rows) {
		const command = rocketbrainCommand(row), isTemplate = /^~~postfix:\\d{4}$/.test(row.completion.sortText ?? ''); if ((command || isTemplate) && !rocketbrainFits(row, isAsked)) { continue; }
		if (command) { commands.push({ row, order: command.order + (isAsked ? moved(row) : 0) }); } else { (isTemplate ? behind : before).push(row); }
	}
	commands.sort((a, b) => a.order - b.order);
	const hasBlank = (row: T) => /\\s/.test(row.word ?? ''), isWords = commands.some(({ row }) => hasBlank(row));
	const fitting = (list: T[]) => isWords ? list.filter(hasBlank) : list;
	return [...fitting(before), ...commands.map(({ row }) => row), ...fitting(behind)];
}

/** Rocketbrain: whether the caret stands in front of a letter or a dot. Commands are listed at the end of what was typed only. */
export function rocketbrainIsInside(after: string): boolean {
	return /^[\\p{L}\\p{N}_$.]/u.test(after);
}

/**
 * Rocketbrain: the filter of the commands that a caret stands behind: what was typed behind two dots, with blanks as the names of the
 * commands have them. before, after: the line of the caret on both sides of it. dotsAt in src/java/command-completion.js reads the same.
 */
export function rocketbrainFilter(before: string, after: string): string | undefined {
	return rocketbrainIsInside(after) ? undefined : /(?:^|[^.])\\.\\.([\\p{L}\\p{N}_]+|[\\p{L}{'][\\p{L}\\p{N}_ '{}-]*)$/u.exec(before)?.[1];
}

/** Rocketbrain: where a row stands in another list, -1 when it is not there. A command is found by its name and another row by all it says: the places in a list go with the letters. */
export function rocketbrainPlace<T extends IRocketbrainRow & { readonly textLabel: string }>(rows: readonly T[], row: T): number {
	const isCommand = !!rocketbrainCommand(row), at = rows.indexOf(row), said = JSON.stringify(row.completion.label);
	return at >= 0 ? at : rows.findIndex(other => other.textLabel === row.textLabel && !!rocketbrainCommand(other) === isCommand && (isCommand || JSON.stringify(other.completion.label) === said));
}

/**
 * Rocketbrain: whether the rows of a list go on with the letters while they are asked for again: those with commands, and every list in Java and
 * SQL. One that is whole is asked for again at a dot, where the names of packages go on, and Enter took a row of the letters before the dot.
 */
export function rocketbrainGoesOn(rows: { readonly isAskedAgain: boolean } | undefined, language: string | undefined): boolean {
	return !!rows && (rows.isAskedAgain || language === 'java' || language === 'sql');
}

/** Rocketbrain: the name that the letters of a row are typed for: a package behind the one that it is in has only the rest of its name there. */
function rocketbrainTypedName({ textLabel, completion: { filterText } }: IRocketbrainRow & { readonly textLabel: string }): string {
	const rest = filterText?.replace(/\\.$/, ''); return rest && textLabel.endsWith('.' + rest) ? rest : textLabel;
}

/**
 * Rocketbrain: whether a sign that was typed in Java begins another list. Code OSS goes on with the rows that fit the word with the sign, and
 * those are wrong ones: a dot fits what stands in the brackets of format(Object... args), a blank what stands in those of print(int value).
 * Rows go on whose own name has the dot, as that of a package, and the commands, whose names have blanks.
 */
export function rocketbrainBeginsAnew(rows: readonly (IRocketbrainRow & { readonly textLabel: string })[], sign: string, language: string | undefined): boolean {
	return language === 'java' && (sign === '.' ? !rows.some(row => !!row.word && row.word.length > 1 && rocketbrainTypedName(row).startsWith(row.word)) : sign === ' ' && !rows.some(rocketbrainCommand));
}

/**
 * Rocketbrain: whether a name has the typed letters as they were typed, its first letter or all of them. fitsCase in src/java/completion-list.js answers
 * the same. Of names with dots the one behind the last dot is typed: util.L is no beginning of util.logging.
 */
export function rocketbrainFitsCase(name: string, typed: string, letters: 'first' | 'all'): boolean {
	const dots = typed.split('.').length - 1; if (dots) { return rocketbrainFitsCase(name.split('.').slice(dots).join('.'), typed.slice(typed.lastIndexOf('.') + 1), letters); }
	if (!typed || letters === 'first') { return !typed || name[0] === typed[0] || name[0]?.toLowerCase() !== typed[0].toLowerCase(); }
	let at = 0; for (const letter of name) { if (letter === typed[at]) { at++; } } return at >= typed.length;
}

`;

const files = [
  {
    sourcePath: `${folder}completionModel.ts`,
    sourceSha256: '943c88a124075585b69a82c5afff9536e0b453df38b9103362397df55dec40b5',
    edits: [
      ['/**\n * Sorted, filtered completion view model\n * */\n', `${helpers}/**\n * Sorted, filtered completion view model\n * */\n`],
      ['\tprivate _filteredItems?: StrictCompletionItem[];\n', '\tprivate _filteredItems?: StrictCompletionItem[];\n\tprivate _firstCommand?: CompletionItem;\n\tprivate _commandHead?: CompletionItem;\n' +
        "\t/** Rocketbrain: which letters have to be written as they were typed: those of a package behind a dot, and of every row while the list goes on. */\n\tletterCase: 'first' | 'all' | undefined;\n" +
        '\t/** Rocketbrain: whether the list goes on with its rows while they are asked for again. */\n\tisGoingOn = false;\n'],
      ['\tgetItemsByProvider(): ReadonlyMap<', '\t/** Rocketbrain: the first command of the list. */\n\tget firstCommand(): CompletionItem | undefined {\n\t\tthis._ensureCachedState();\n\t\treturn this._firstCommand;\n\t}\n\n\t/** Rocketbrain: the row that has the head of the commands above it. */\n\tget commandHead(): CompletionItem | undefined {\n\t\tthis._ensureCachedState();\n\t\treturn this._commandHead;\n\t}\n\n' +
        '\t/** Rocketbrain: whether the next letter asks for the commands of the list again. */\n\tget isAskedAgain(): boolean {\n\t\treturn this._items.some(item => !!item.container.incomplete && !!rocketbrainCommand(item));\n\t}\n\n' +
        '\t/** Rocketbrain: whether every row of another list is one of this list, whichever of them the letters leave. Rows that nobody asks for again, as the snippets, can come at a word of a filter and say nothing. */\n\tcovers(other: CompletionModel): boolean {\n\t\tconst known = new Set(this._items.map(item => item.textLabel)), asked = other._items.filter(item => item.container.incomplete);\n\t\treturn (asked.length ? asked : other._items).every(item => known.has(item.textLabel));\n\t}\n\n\tgetItemsByProvider(): ReadonlyMap<'],
      // Exchanged letters find a command that the first of them did not find.
      ['this._lineContext.characterCountDelta < value.characterCountDelta && this._filteredItems ? Refilter.Incr', 'this._lineContext.characterCountDelta < value.characterCountDelta && this._filteredItems && !this.isAskedAgain ? Refilter.Incr'],
      ['\t\tconst target: StrictCompletionItem[] = [];\n', '\t\tconst target: StrictCompletionItem[] = [];\n\t\tconst isAsked = this.isAskedAgain && rocketbrainAsks(leadingLineContent);\n'],
      // The Java engine leaves out what is written in another way than the letters, and the rows of before must not bring that back. The list that
      // came with a dot is whole and nobody asks for it again: java.util.Fu would go on with java.util.function, and Enter would write that.
      ['\t\t\titem.word = word;\n', "\t\t\titem.word = word;\n\t\t\tconst typedName = rocketbrainTypedName(item);\n\t\t\tif (this.letterCase && (typedName !== item.textLabel || this.isGoingOn && item.container.incomplete) && !item.completion.sortText?.startsWith('~~') && !rocketbrainFitsCase(typedName, word, this.letterCase)) {\n\t\t\t\tcontinue;\n\t\t\t}\n"],
      ['item.completion.filterText, item.filterTextLow!, 0, this._fuzzyScoreOptions);\n', 'item.completion.filterText, item.filterTextLow!, 0, this._fuzzyScoreOptions) ?? (isAsked && rocketbrainCommand(item) && rocketbrainFits(item, true) ? FuzzyScore.Default : undefined);\n'],
      ['\t\tthis._filteredItems = target.sort(this._snippetCompareFn);\n',
        '\t\tthis._filteredItems = rocketbrainCommandsBehind(target.sort(this._snippetCompareFn), isAsked);\n\t\tthis._firstCommand = this._filteredItems.find(rocketbrainCommand);\n\t\tthis._commandHead = rocketbrainHeadRow(this._filteredItems, isAsked);\n'],
    ],
  },
  {
    // A blank in the filter behind two dots is a sign of the filter. The Java engine has the blank among the signs it wants to be asked at,
    // and Code OSS then asks the engine alone: the question to the commands that was still open was dropped, the engine has no row behind
    // two dots, and letters typed until it had said so asked nobody. That closed the list wherever the answers came later than the keys.
    // A list that stays open must not stay as it was either: the commands are asked for again at every letter, and with the rows of fewer
    // letters still in it Enter ran the first of them. The rows go with the letters at once, and the answer finds the same ones.
    // The lists of Java and SQL that are asked for again at the first letter had the same fault: Enter wrote a name without that letter.
    // A second dot begins a list of its own. The rows of the first one were kept over it where one had dots in it: Enter wrote that one before the
    // commands were there, and every letter closed the list, because none of those rows fits a word with a dot in front.
    sourcePath: `${folder}suggestModel.ts`,
    sourceSha256: '3459e180357186800a4b1b45c12bb95238e71ff298e6fc362069db190f2873fc',
    edits: [
      ["import { CompletionModel } from './completionModel.js';\n", "import { CompletionModel, rocketbrainAsks, rocketbrainBeginsAnew, rocketbrainFilter, rocketbrainGoesOn, rocketbrainIsInside } from './completionModel.js';\n"],
      // Settings | Editor | General | Code Completion | Popup: without "Show suggestions as you type" no sign opens the list, a dot as little as a letter.
      // The list that Ctrl+Space opened for the word before the sign has no rows for what follows it, and nobody asks for others: it closes.
      ['\t\t\tconst supports = supportsByTriggerCharacter.get(lastChar);\n\t\t\tif (supports) {\n',
        '\t\t\tconst supports = supportsByTriggerCharacter.get(lastChar);\n' +
        "\t\t\tif (supports && lastChar === ' ' && this._commandFilter() !== undefined) {\n" +
        '\t\t\t\t// Rocketbrain: the names of the commands have blanks. The list goes on as it does at a letter.\n\t\t\t\treturn;\n\t\t\t}\n' +
        "\t\t\tif (supports && this._configurationService.getValue('editor.quickSuggestions') === false) {\n" +
        '\t\t\t\tif (this._triggerState && rocketbrainBeginsAnew(this._completionModel?.items ?? [], lastChar, this._editor.getModel()?.getLanguageId())) {\n\t\t\t\t\tthis.cancel();\n\t\t\t\t}\n' +
        '\t\t\t\treturn;\n\t\t\t}\n' +
        '\t\t\tif (supports) {\n'],
      ['\t\t\t\t\tretrigger: Boolean(this._completionModel),\n',
        '\t\t\t\t\tretrigger: !!this._completionModel && !rocketbrainBeginsAnew(this._completionModel.items, lastChar, this._editor.getModel()?.getLanguageId()),\n'],
      ['\tprivate _completionModel: CompletionModel | undefined;\n',
        '\tprivate _completionModel: CompletionModel | undefined;\n\t/** Rocketbrain: the rows the list shows while they are asked for again, the column of the question they came with, and the first column where they are all there is. */\n\tprivate _listed: { readonly rows: CompletionModel; readonly column: number; readonly from: number } | undefined;\n\t/** Rocketbrain: the version of the text that the open question was asked for. */\n\tprivate _askedVersion = 0;\n'],
      ['\t\t\tthis._completionModel = undefined;\n\t\t\tthis._context = undefined;\n',
        '\t\t\tthis._listed = retrigger ? this._widestRows() : undefined;\n' +
        '\t\t\tthis._completionModel = undefined;\n\t\t\tthis._context = undefined;\n'],
      ['\t\t// Capture context when request was sent\n\t\tthis._context = ctx;\n', '\t\t// Capture context when request was sent\n\t\tthis._context = ctx;\n\t\tthis._askedVersion = model.getVersionId();\n'],
      ['\t\tconst ctx = new LineContext(model, position, { ...this._triggerState, refilter: true });\n\t\tthis._onNewContext(ctx);\n',
        '\t\tconst ctx = new LineContext(model, position, { ...this._triggerState, refilter: true });\n\t\tthis._onNewContext(ctx);\n\t\tthis._narrowListed(ctx);\n'],
      ['\t\t\t// store containers so that they can be disposed later\n', '\t\t\tthis._completionModel.letterCase = this._letterCase();\n\n\t\t\t// store containers so that they can be disposed later\n'],
      // An answer that came after more letters were typed asks for the commands again, and the list showed nothing of it.
      ['\t\t\tthis._onNewContext(ctx);\n\n\t\t\t// finally report telemetry', '\t\t\tthis._onNewContext(ctx);\n\t\t\tthis._narrowListed(ctx);\n\n\t\t\t// finally report telemetry'],
      ['\tprivate _refilterCompletionItems(): void {\n',
        '\t/** Rocketbrain: the filter of the commands before the caret of a Java editor. The setting is the one of the extension that lists them. */\n' +
        '\tprivate _commandFilter(): string | undefined {\n' +
        '\t\tconst model = this._editor.getModel(), caret = this._editor.getPosition();\n' +
        "\t\tif (!model || !caret || model.getLanguageId() !== 'java' || this._configurationService.getValue('rocketbrain.java.commandCompletion') === false) {\n\t\t\treturn undefined;\n\t\t}\n" +
        '\t\tconst line = model.getLineContent(caret.lineNumber);\n\t\treturn rocketbrainFilter(line.slice(0, caret.column - 1), line.slice(caret.column - 1));\n\t}\n\n' +
        '\t/** Rocketbrain: whether that filter has a blank. */\n\tprivate _isBehindBlank(): boolean {\n\t\treturn !!this._commandFilter()?.includes(\' \');\n\t}\n\n' +
        '\t/** Rocketbrain: whether the list goes with the letters while its rows are asked for again. */\n\tprivate _goesOn(rows: CompletionModel | undefined): boolean {\n\t\treturn rocketbrainGoesOn(rows, this._editor.getModel()?.getLanguageId());\n\t}\n\n' +
        "\t/** Rocketbrain: which letters the Java engine takes as they were typed: Editor | General | Code Completion. */\n\tprivate _letterCase(): 'first' | 'all' | undefined {\n" +
        "\t\tif (this._editor.getModel()?.getLanguageId() !== 'java' || this._configurationService.getValue('rocketbrain.editor.completion.matchCase') === false) {\n\t\t\treturn undefined;\n\t\t}\n" +
        "\t\treturn this._configurationService.getValue('rocketbrain.editor.completion.matchCaseLetters') === 'all' ? 'all' : 'first';\n\t}\n\n" +
        '\t/** Rocketbrain: the rows to go on with while they are asked for again. A later answer has those of its own letters only, so the first one stays until there is one with other rows. */\n' +
        '\tprivate _widestRows(): typeof this._listed {\n' +
        '\t\tconst rows = this._completionModel, known = this._listed;\n\t\tif (!rows || !this._context || !known && !this._goesOn(rows)) {\n\t\t\treturn known;\n\t\t}\n' +
        '\t\tconst { column } = this._context;\n\t\treturn known?.rows.covers(rows) ? known : { rows, column, from: known && rows.covers(known.rows) ? known.from : column };\n\t}\n\n' +
        '\t/**\n\t * Rocketbrain: every letter asks for the commands again, the first one for the names of an empty place, and the answer can come late. The rows\n' +
        '\t * that are there go with the letters at once, so that Enter takes what the letters name. In front of the letters they came for others can stand before them, and the list waits for those.\n' +
        '\t * With the caret back among the letters there are none.\n\t */\n' +
        '\tprivate _narrowListed({ leadingLineContent, lineNumber, column, triggerOptions: { refilter } }: LineContext): void {\n' +
        '\t\tif (!this._listed || !this._goesOn(this._listed.rows) || !this._triggerState || this._completionModel) {\n\t\t\treturn;\n\t\t}\n' +
        "\t\tlet { rows } = this._listed;\n\t\tconst isBefore = column < this._listed.from, after = this._editor.getModel()?.getLineContent(lineNumber).slice(column - 1) ?? '';\n" +
        '\t\tif (rows.isAskedAgain && (isBefore || rocketbrainIsInside(after)) && rocketbrainAsks(leadingLineContent)) {\n' +
        "\t\t\trows = new CompletionModel([], column, { leadingLineContent, characterCountDelta: 0 }, WordDistance.None, this._editor.getOption(EditorOption.suggest), this._editor.getOption(EditorOption.snippetSuggestions));\n" +
        '\t\t\tif (isBefore) {\n\t\t\t\tthis._listed = undefined;\n\t\t\t}\n' +
        '\t\t} else if (!isBefore) {\n\t\t\trows.letterCase = this._letterCase();\n\t\t\trows.isGoingOn = true;\n\t\t\trows.lineContext = { leadingLineContent, characterCountDelta: column - this._listed.column };\n\t\t} else {\n\t\t\treturn;\n\t\t}\n' +
        '\t\t// A list that Ctrl+Space opened would say that there are no suggestions.\n\t\tthis._onDidSuggest.fire({ completionModel: rows, triggerOptions: { ...this._triggerState, auto: this._triggerState.auto || !rows.items.length, refilter }, isFrozen: false });\n\t}\n\n' +
        '\t/** Rocketbrain: whether this is an answer that came after more was typed. No key is left then that would ask for what was typed. */\n' +
        '\tprivate _isTypedSince({ triggerOptions: { refilter } }: LineContext): boolean {\n\t\treturn !refilter && this._editor.getModel()?.getVersionId() !== this._askedVersion;\n\t}\n\n' +
        '\t/** Rocketbrain: whether a row of the list still fits what stands before the caret. */\n' +
        '\tprivate _isFitting({ leadingLineContent, column }: LineContext, rows: CompletionModel, from: LineContext): boolean {\n\t\trows.lineContext = { leadingLineContent, characterCountDelta: column - from.column };\n\t\treturn rows.items.length > 0;\n\t}\n\n' +
        '\t/** Rocketbrain: no row goes on, so the list is over. A letter opens the next one by the rules for a letter where none is open. One that was typed before the answer came opens it now. */\n' +
        '\tprivate _beginAnew(ctx: LineContext): void {\n\t\tconst isTyped = this._isTypedSince(ctx);\n\t\tthis.cancel();\n\t\tif (isTyped) {\n\t\t\tthis._doTriggerQuickSuggest();\n\t\t}\n\t}\n\n' +
        '\t/** Rocketbrain: writes what a completed class brings with it, while more is typed already. That moves the line of the caret and closes the list there, so it is asked for again: no key is left that would. */\n' +
        '\trocketbrainWriteAbove(write: () => void): void {\n\t\tconst open = this._triggerState, isTyped = this._editor.getModel()?.getVersionId() !== this._askedVersion;\n\t\twrite();\n' +
        '\t\t// Behind letters that were typed since the question the rules for a letter say whether there is a list.\n' +
        '\t\tif (!open || this._triggerState || isTyped && !LineContext.shouldAutoTrigger(this._editor)) {\n\t\t\treturn;\n\t\t}\n' +
        '\t\tconst { auto, triggerKind, triggerCharacter } = open;\n\t\tthis.trigger(isTyped ? { auto } : { auto, triggerKind, triggerCharacter });\n\t}\n\n' +
        '\tprivate _refilterCompletionItems(): void {\n'],
      ['\t\t\tif (ctx.leadingWord.word) {\n', '\t\t\t// Rocketbrain: behind a blank of a filter there is no word, and the letters before it still ask for commands.\n\t\t\tif (ctx.leadingWord.word || this._commandFilter() !== undefined) {\n'],
      // A list that Ctrl+Space opened behind two dots says that there are no suggestions, and stays. From the next key on it closes instead.
      ['\t\t\t\tthis.trigger({ auto: this._context.triggerOptions.auto, retrigger: true });\n\t\t\t} else {\n\t\t\t\tthis.cancel();\n', '\t\t\t\tthis.trigger({ auto: this._commandFilter() !== undefined || this._context.triggerOptions.auto, retrigger: true });\n\t\t\t} else {\n\t\t\t\tthis.cancel();\n'],
      // A number begins no word for Code OSS, and the list stood still at one.
      // At a new word Code OSS goes on with the rows it has and asks nobody about the word. That is right for ORDER BY behind `order b`. Where no row
      // fits any more, as behind a bracket or when the answer to the word before came late, there was no list until the next letter, and none behind the last one.
      ['\t\t\tconst shouldAutoTrigger = LineContext.shouldAutoTrigger(this._editor);\n\t\t\tif (shouldAutoTrigger && this._context) {\n',
        '\t\t\tconst isNextWord = this._isBehindBlank(), shouldAutoTrigger = isNextWord || LineContext.shouldAutoTrigger(this._editor);\n' +
        '\t\t\tif (shouldAutoTrigger && this._context && this._commandFilter() === undefined && !this._isFitting(ctx, this._completionModel, this._context)) {\n\t\t\t\tthis._beginAnew(ctx);\n\t\t\t\treturn;\n\t\t\t}\n' +
        '\t\t\tif (shouldAutoTrigger && this._context) {\n'],
      ['\t\t\t\tconst map = this._completionModel.getItemsByProvider();\n\t\t\t\tthis.trigger({\n\t\t\t\t\tauto: this._context.triggerOptions.auto,\n',
        '\t\t\t\t// Rocketbrain: the next word of a filter with blanks asks for the commands again, as every other letter does: a row that is called by\n' +
        '\t\t\t\t// more of its name can look different.\n' +
        '\t\t\t\tconst map = new Map([...this._completionModel.getItemsByProvider()].filter(([, items]) => !isNextWord || !items[0]?.container.incomplete));\n' +
        '\t\t\t\tthis.trigger({\n\t\t\t\t\tauto: this._commandFilter() !== undefined || this._context.triggerOptions.auto,\n'],
      ['\t\t\t\tauto: this._context.triggerOptions.auto,\n\t\t\t\ttriggerKind: CompletionTriggerKind.TriggerForIncompleteCompletions,\n',
        '\t\t\t\tauto: this._commandFilter() !== undefined || this._context.triggerOptions.auto,\n\t\t\t\ttriggerKind: CompletionTriggerKind.TriggerForIncompleteCompletions,\n'],
      ['\t\t\t\tif (!this._context.triggerOptions.auto) {\n\t\t\t\t\t// freeze when IntelliSense was manually requested\n',
        '\t\t\t\tif (ctx.column > this._context.column && !this._completionModel.isAskedAgain && this._commandFilter() !== undefined) {\n' +
        '\t\t\t\t\t// Rocketbrain: no command was found for the letters of the question, and more were typed since. Those can find one.\n' +
        '\t\t\t\t\tthis.trigger({ auto: true, retrigger: true });\n\t\t\t\t\treturn;\n\t\t\t\t}\n\n' +
        '\t\t\t\tif (shouldAutoTrigger && this._commandFilter() === undefined && this._isTypedSince(ctx) && (this._context.triggerOptions.auto || !this._context.leadingWord.word)) {\n' +
        '\t\t\t\t\t// Rocketbrain: more letters were typed before this answer came, and no row of it fits them: the engine knows no class behind `throw new `,\n' +
        '\t\t\t\t\t// and one letter finds less than three. Typed slowly the next letter would have asked.\n' +
        '\t\t\t\t\tif (this._context.triggerOptions.auto) {\n\t\t\t\t\t\tthis._beginAnew(ctx);\n\t\t\t\t\t} else {\n\t\t\t\t\t\tthis.trigger({ auto: false, retrigger: true });\n\t\t\t\t\t}\n\t\t\t\t\treturn;\n\t\t\t\t}\n\n' +
        '\t\t\t\t// Rocketbrain: a list that was asked for again closes when nothing fits, as rocketbrainCompletionKeys.ts closes a frozen one.\n' +
        '\t\t\t\tif (!this._context.triggerOptions.auto && !this._goesOn(this._listed?.rows)) {\n\t\t\t\t\t// freeze when IntelliSense was manually requested\n'],
    ],
  },
  {
    // A chosen row is asked about for its documentation, at each letter once more, and Code OSS takes the text and the command of the answer as
    // well. A second question that began while the first was still out brought the text of the Java engine itself: Enter wrote the whole name of
    // a package behind the part that stood there, and the semicolon that an import does not get. What such a row writes and runs is settled
    // when it is listed, for its range is as well; an answer only tells more of it.
    // Enter waits for the answer to a question that is still out, for that has the import of the row. It is the question of the list, though,
    // which closes at Enter and gave it up, and the import was lost. And a question that was given up at the next letter told nothing, but its
    // row counted as told of from then on, so Enter did not wait at all.
    // The Java engine does one thing after the other, and finishes what was given up as well: up to a second for a row. Each letter gave up the question
    // about a row and asked it again, so ten letters of a class were ten questions, and the list behind the next dot and the import of the class
    // came after all of them. A question that the engine has goes on now and answers for the row whenever it is chosen again, only one is out at a time,
    // and a row that is chosen no more when its turn comes is not asked about. A row that each letter changes is asked about not at all
    // (suggestWidget.ts below); Enter asks at once.
    sourcePath: `${folder}suggest.ts`,
    sourceSha256: 'd128c47ecbfa053d52b2c17e66145dd5780b251ee467d77729bfa15f45986dab',
    edits: [
      ["import { CancellationToken } from '../../../../base/common/cancellation.js';\n", "import { raceTimeout } from '../../../../base/common/async.js';\nimport { CancellationToken, CancellationTokenSource } from '../../../../base/common/cancellation.js';\n"],
      ['export class CompletionItem {\n', '/** Rocketbrain: the question about a row that the Java engine has not answered yet. */\nlet rocketbrainAsked: Promise<void> | undefined;\n\nexport class CompletionItem {\n'],
      ['\tasync resolve(token: CancellationToken) {\n',
        '\t/** Rocketbrain: whether this is a row of the Java engine. Not private: completionModel.ts copies the type of a row member by member, which leaves out what is. */\n\tget rocketbrainIsOfEngine(): boolean {\n' +
        `\t\treturn !!(this.completion.command as { $ident?: string } | undefined)?.$ident?.startsWith('${jdtCommand} /');\n\t}\n\n` +
        '\t/** Rocketbrain: whether the engine would have to be asked to tell of this row. */\n\tget rocketbrainIsToAsk(): boolean {\n\t\treturn !this._resolveCache && this.rocketbrainIsOfEngine;\n\t}\n\n' +
        '\tasync resolve(token: CancellationToken) {\n' +
        '\t\t// A row that was taken waits for nobody: behind the question for the next list the engine has forgotten it, and its import with it.\n\t\twhile (rocketbrainAsked && !this.rocketbrainIsTaken && this.rocketbrainIsToAsk) {\n\t\t\t// One that is never answered holds up nobody for good.\n\t\t\tconst asked = rocketbrainAsked;\n\t\t\tawait raceTimeout(asked, 5000);\n\t\t\tif (rocketbrainAsked === asked) {\n\t\t\t\trocketbrainAsked = undefined;\n\t\t\t}\n\t\t\tif (token.isCancellationRequested) {\n\t\t\t\treturn;\n\t\t\t}\n\t\t}\n'],
      ['\tprivate _resolveCache?: Promise<void>;\n',
        '\tprivate _resolveCache?: Promise<void>;\n\n\t/** Rocketbrain: this row was taken, so the list that closes does not give up the question about it. */\n\trocketbrainIsTaken = false;\n'],
      ['\t\t\tconst sub = token.onCancellationRequested(() => {\n',
        '\t\t\tconst own = new CancellationTokenSource();\n\t\t\tconst sub = token.onCancellationRequested(() => {\n' +
        '\t\t\t\tif (this.rocketbrainIsTaken || settled) {\n\t\t\t\t\treturn;\n\t\t\t\t}\n\t\t\t\town.cancel();\n'],
      ['resolveCompletionItem!(this.completion, token)).then(value => {\n',
        'resolveCompletionItem!(this.completion, own.token)).then(value => {\n' +
        '\t\t\t\t// Rocketbrain: a question that was given up tells nothing.\n\t\t\t\tif (own.token.isCancellationRequested) {\n\t\t\t\t\treturn;\n\t\t\t\t}\n'],
      ['\t\t\t\tsub.dispose();\n', '\t\t\t\tsub.dispose();\n\t\t\t\town.dispose();\n'],
      ['\t\t\tconst sw = new StopWatch(true);\n\t\t\tthis._resolveCache =',
        '\t\t\tconst sw = new StopWatch(true);\n' +
        '\t\t\t// Rocketbrain: the text and the command of a row of the Java engine are those it was listed with, whatever the answer brings.\n' +
        '\t\t\tconst { insertText, insertTextRules, command } = this.completion;\n' +
        '\t\t\tconst settled = this.rocketbrainIsOfEngine ? { insertText, insertTextRules, command } : undefined;\n' +
        '\t\t\tconst asked: Promise<void> = this._resolveCache ='],
      // The answer to a question that was given up says nothing of the one that was asked since.
      ['\t\t\t\tif (isCancellationError(err)) {\n', '\t\t\t\tif (isCancellationError(err) && this._resolveCache === asked) {\n'],
      ['\t\t\t});\n\t\t}\n\t\treturn this._resolveCache;\n',
        '\t\t\t\tif (rocketbrainAsked === asked) {\n\t\t\t\t\trocketbrainAsked = undefined;\n\t\t\t\t}\n\t\t\t});\n\t\t\tif (settled) {\n\t\t\t\trocketbrainAsked = asked;\n\t\t\t}\n\t\t}\n\t\treturn this._resolveCache;\n'],
      ['\t\t\t\tObject.assign(this.completion, value);\n', '\t\t\t\tObject.assign(this.completion, value, settled);\n'],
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
      ['disposableTimeout, TimeoutTimer }', 'disposableTimeout, timeout, TimeoutTimer }'],
      // The engine is asked about a row that the letters chose once it has stayed the chosen one for a while, however many letters come meanwhile. So the
      // import of a class is there at Enter, and the engine is free for the next list. The keys and the mouse ask at once.
      ['\t\t\tthis._currentSuggestionDetails = createCancelablePromise(async token => {\n',
        '\t\t\tif (this._chosen?.item !== item) {\n\t\t\t\tthis._chosen = { item, since: Date.now() };\n\t\t\t}\n' +
        `\t\t\tconst left = this._isListing ? this._chosen.since + ${chosenTime} - Date.now() : 0;\n` +
        '\t\t\tthis._currentSuggestionDetails = createCancelablePromise(async token => {\n\t\t\t\tif (left > 0 && item.rocketbrainIsToAsk) {\n\t\t\t\t\tawait timeout(left, token);\n\t\t\t\t}\n'],
      ['\t\tthis._onDidFocus.pause();\n\t\tthis._onDidSelect.pause();\n\t\ttry {\n\t\t\tthis._list.splice(0,', '\t\tthis._onDidFocus.pause();\n\t\tthis._onDidSelect.pause();\n\t\tthis._isListing = true;\n\t\ttry {\n\t\t\tthis._list.splice(0,'],
      ['\t\t} finally {\n\t\t\tthis._onDidFocus.resume();\n', '\t\t} finally {\n\t\t\tthis._isListing = false;\n\t\t\tthis._onDidFocus.resume();\n'],
      ['\tprivate _explainMode: boolean = false;\n',
        '\tprivate _explainMode: boolean = false;\n\t/** Rocketbrain: whether a command opened the window beside the list, whether the user closed it while this list is open, and whether that took it from every row. */\n\tprivate _isCommandDetails: boolean = false;\n\tprivate _isCommandDetailsOff: boolean = false;\n\tprivate _isCommandWantedOff: boolean = false;\n\t/** Rocketbrain: while the rows are listed: the row that is chosen then was chosen by the letters. */\n\tprivate _isListing: boolean = false;\n\t/** Rocketbrain: the row that was chosen last, and since when. */\n\tprivate _chosen: { readonly item: CompletionItem; readonly since: number } | undefined;\n'],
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
        "import { rocketbrainCommand, rocketbrainGoesOn, rocketbrainPlace } from './completionModel.js';\nimport { CompletionItem, Context as SuggestContext, ISuggestItemPreselector, suggestWidgetStatusbarMenu } from './suggest.js';\n"],
      ['\tprivate readonly _lineSuffix = new MutableDisposable<LineSuffix>();\n',
        '\tprivate readonly _lineSuffix = new MutableDisposable<LineSuffix>();\n' +
        '\t/** Rocketbrain: what stood behind the caret at each request of the open list, by the place of the request. */\n' +
        '\tprivate readonly _requestSuffixes = new DisposableMap<string, LineSuffix>();\n' +
        '\t/** Rocketbrain: how many rows were taken that still wait for something. */\n\tprivate _takenRows = 0;\n'],
      ['\t\t\tthis._lineSuffix.value = new LineSuffix(this.editor.getModel()!, e.position);\n',
        '\t\t\tthis._lineSuffix.value = new LineSuffix(this.editor.getModel()!, e.position);\n' +
        '\t\t\tthis._requestSuffixes.set(`${e.position.lineNumber}:${e.position.column}`, new LineSuffix(this.editor.getModel()!, e.position));\n'],
      ['\t\t\tif (!e.retrigger) {\n\t\t\t\tthis.widget.value.hideWidget();\n\t\t\t}\n',
        '\t\t\tif (!e.retrigger) {\n\t\t\t\tthis.widget.value.hideWidget();\n\t\t\t\tthis._requestSuffixes.clearAndDisposeAll();\n\t\t\t}\n'],
      ['\t\t\tif (index === -1) {\n\t\t\t\tindex = 0;\n\t\t\t}\n\t\t\tif (this.model.state === State.Idle) {\n',
        '\t\t\tif (index === -1) {\n\t\t\t\tindex = 0;\n\t\t\t}\n' +
        '\t\t\t// Rocketbrain: the rows are asked for again while they are there already. A row that was chosen before the answer stays chosen.\n' +
        '\t\t\tconst chosen = e.triggerOptions.retrigger && !e.triggerOptions.refilter ? this.widget.value.getFocusedItem() : undefined;\n' +
        '\t\t\tif (chosen?.index && rocketbrainGoesOn(chosen.model, this.editor.getModel()?.getLanguageId())) {\n\t\t\t\tindex = Math.max(0, rocketbrainPlace(e.completionModel.items, chosen.item));\n\t\t\t}\n' +
        '\t\t\tif (this.model.state === State.Idle) {\n'],
      ['\t\tthis._lineSuffix.dispose();\n', '\t\tthis._lineSuffix.dispose();\n\t\tthis._requestSuffixes.dispose();\n'],
      // Enter leaves the rest of the identifier and its call in the document.
      // Only a replacement takes those arguments into the anonymous class.
      ['\t\tlet { insertText } = item.completion;\n',
        '\t\tlet { insertText } = item.completion;\n' +
        '\t\tif (item.rocketbrainIsOfEngine && info.overwriteAfter === 0 && item.editReplaceEnd.column > item.editInsertEnd.column && insertText.endsWith(\') {\\n\\t$0\\n}\')) {\n' +
        '\t\t\tconst open = insertText.indexOf(\'(\');\n' +
        '\t\t\tif (open > 0) {\n\t\t\t\tinsertText = insertText.slice(0, open) + \'() {\\n\\t$0\\n}\';\n\t\t\t}\n\t\t}\n'],
      ['\t\t\ttasks.push(item.resolve(cts.token).then(() => {\n',
        '\t\t\t// Rocketbrain: the answer to a question that is out already is waited for, also when the list closes.\n' +
        '\t\t\titem.rocketbrainIsTaken = true;\n\t\t\ttasks.push(item.resolve(cts.token).then(() => {\n'],
      ['\t\t\t\tthis.editor.executeEdits(\n\t\t\t\t\t\'suggestController.additionalTextEdits.async\',\n\t\t\t\t\titem.completion.additionalTextEdits.map(edit => EditOperation.replaceMove(Range.lift(edit.range), edit.text))\n\t\t\t\t);\n',
        '\t\t\t\tconst edits = item.completion.additionalTextEdits.map(edit => EditOperation.replaceMove(Range.lift(edit.range), edit.text));\n' +
        '\t\t\t\tthis.model.rocketbrainWriteAbove(() => this.editor.executeEdits(\'suggestController.additionalTextEdits.async\', edits));\n'],
      // An import that is still to come belongs to a name that Ctrl+Z took away again.
      ['\t\t\t\tif (e.isFlush) {\n',
        '\t\t\t\t// Rocketbrain: or the row was taken back.\n\t\t\t\tif (e.isFlush || model.getAlternativeVersionId() <= modelVersionNow) {\n'],
      // What is let go here are the rows of every list since the last time, also of one that was taken from while this row still waited.
      ['\t\tPromise.all(tasks).finally(() => {\n', '\t\tthis._takenRows++;\n\t\tPromise.all(tasks).finally(() => {\n'],
      ['\t\t\tthis.model.clear();\n\t\t\tcts.dispose();\n',
        '\t\t\t// Rocketbrain: another row that was taken still waits for its import, or a new list is open. Their rows go with the next.\n' +
        '\t\t\tthis._takenRows--;\n\t\t\tif (!this._takenRows && this.model.state === State.Idle) {\n\t\t\t\tthis.model.clear();\n\t\t\t}\n\t\t\tcts.dispose();\n'],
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
