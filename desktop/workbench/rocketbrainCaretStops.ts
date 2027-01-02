import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { Position } from '../../editor/common/core/position.js';
import { Range } from '../../editor/common/core/range.js';
import type { ITextModel } from '../../editor/common/model.js';
import { wordParts } from '../../editor/contrib/smartSelect/browser/wordSelections.js';
import { wordStops } from '../../editor/contrib/wordOperations/browser/wordOperations.js';
import { caretHumpsKey, humpAround, isHumpEdge } from './rocketbrainSmartKeysJava.js';

// BEGIN ROCKETBRAIN CARET STOPS
// Settings > Editor > General > Caret Movement: where Ctrl+Left and Ctrl+Right stop, and what Ctrl+Backspace and Ctrl+Delete take, as
// IntelliJ IDEA 2026.3 does it (_local/qa-0582/observed.md). Words are letters, digits, "_" and "$"; signs are told apart as the
// language reads them, so ");" has a stop inside and "))" has none. desktop/editor-settings.cjs lets the commands of Code OSS ask here.
// Settings > Editor > General > Smart Keys, Use "CamelHumps" words: the parts of a name are stops too (_local/qa-0598/observed.md).

export const caretWordsKey = 'rocketbrain.editor.caretStopWords', caretLinesKey = 'rocketbrain.editor.caretStopLines';
/** Stops at the starts, at the ends. */
interface CaretStop { readonly start: boolean; readonly end: boolean }
interface CaretStops { readonly words: CaretStop; readonly lines: CaretStop; readonly hasHumps?: boolean }
const stopNone: CaretStop = { start: false, end: false }, stopStart: CaretStop = { start: true, end: false }, stopEnd: CaretStop = { start: false, end: true }, stopBoth: CaretStop = { start: true, end: true };
/** What a choice of the lists means on the way back and on the way forward. */
const caretChoices: Record<string, readonly [CaretStop, CaretStop]> = {
	current: [stopStart, stopEnd], neighbor: [stopEnd, stopStart], start: [stopStart, stopStart], end: [stopEnd, stopEnd], both: [stopBoth, stopBoth], none: [stopNone, stopNone],
};
export function caretStopsOf(words: unknown, lines: unknown, isLeft: boolean, hasHumps = false): CaretStops {
	const way = isLeft ? 0 : 1, choice = (name: unknown, usual: string) => (caretChoices[String(name)] ?? caretChoices[usual])[way];
	return { words: choice(words, 'current'), lines: choice(lines, 'neighbor'), hasHumps };
}


/** A line as the stops need it: its text, and what each of its characters belongs to. */
export interface CaretLine {
	readonly text: string;
	/** 0 code, 1 comment, 2 string, for each character. */
	readonly kinds: ArrayLike<number>;
	/** The string at the start of the line began on a line before, and the one at its end goes on. */
	readonly isInside?: boolean;
	readonly isOpen?: boolean;
}
export interface CaretText { readonly language: string; readonly count: number; line(number: number): CaretLine }

const caretWord = /[\p{L}\p{Nl}\p{Nd}\p{Mn}\p{Mc}\p{Pc}\p{Sc}\p{Cf}]/u, isCaretSpace = (sign: string | undefined) => sign === undefined || /\s/u.test(sign);
/** Signs of several characters that are read as one, the longest first. */
const caretSigns: Record<string, readonly string[]> = Object.fromEntries(Object.entries({
	java: '>>>= <<= >>= ... -> :: ++ -- && || == != <= >= += -= *= /= &= |= ^= %= << >>',
	sql: '->> #>> || :: <> != <= >= := -> #> @> <@ !~* !~ ~* =>',
	other: '>>>= === !== **= ??= <!-- --> ... <<= >>= => -> :: ++ -- && || ?? ?. == != <= >= += -= *= /= %= &= |= ^= ** </ /> := <> << >>',
}).map(([name, signs]) => [name, signs.split(' ').sort((a, b) => b.length - a.length)]));
const caretSql = /^(?:sql|duckdb-sql|rocketbrain-[a-z]+)$/u;

/** The places between two characters that touch, where one piece of the language ends and another begins. */
export function caretCuts({ text, kinds, isInside, isOpen }: CaretLine, language: string): Set<number> {
	const cuts = new Set<number>(), isSql = caretSql.test(language), signs = caretSigns[isSql ? 'sql' : language === 'java' ? 'java' : 'other'];
	if (language === 'plaintext') return cuts;
	for (let from = 0; from < text.length;) {
		const kind = kinds[from] ?? 0; let to = from + 1;
		while (to < text.length && (kinds[to] ?? 0) === kind) to++;
		cuts.add(from); cuts.add(to);
		if (kind === 2) {
			// Behind the quote that opens and before the one that closes, and around what a backslash begins.
			const first = from === 0 && isInside ? undefined : text[from], last = to === text.length && isOpen ? to : to - 1;
			if (first !== undefined) cuts.add(from + 1);
			if (last > from && !(from === 0 && isInside && !/["'`\]]/u.test(text[last] ?? ''))) cuts.add(last);
			for (let at = from + (first === undefined ? 0 : 1); at < last; at++) {
				if (text[at] === '\\' && !isSql) { const size = /^\\(?:u+[\da-f]{4}|[0-3]?[0-7]{1,2}|.)?/iu.exec(text.slice(at, last))![0].length; cuts.add(at); cuts.add(at + size); at += size - 1; }
				else if (isSql && text[at] === first && first !== undefined) { cuts.add(at); cuts.add(at + 1); }
			}
		} else if (kind === 0 || language === 'java' && /^\s*(?:\/\*\*|\*)/u.test(text)) {
			// The same piece twice is not told apart: "))".
			let before = '', end = -1;
			for (let at = from; at < to;) {
				// The power of a number is a piece of its own in SQL: 1.5|e3.
				if (isSql && kind === 0) { const power = /^\d+(?=e\d)/iu.exec(text.slice(at, to)); if (power && !caretWord.test(text[at - 1] ?? ' ')) cuts.add(at + power[0].length); }
				if (isCaretSpace(text[at]) || caretWord.test(text[at])) { at++; continue; }
				const sign = kind === 1 ? caretDocSign(text, at) : signs.find(item => at + item.length <= to && text.startsWith(item, at)) ?? text[at];
				if (end === at && sign !== before) cuts.add(at);
				before = sign; at += sign.length; end = at;
			}
		}
		from = to;
	}
	return cuts;
}
/** In a comment that documents, only braces and the signs of tags are pieces of their own. */
function caretDocSign(text: string, at: number): string {
	const sign = /^(?:<\/|\/>|\*+\/|\/\*+|[{}<>])/u.exec(text.slice(at)); if (sign) return sign[0];
	let to = at + 1; while (to < text.length && !isCaretSpace(text[to]) && !caretWord.test(text[to]) && !/^(?:<|>|[{}]|\/>)/u.test(text.slice(to))) to++;
	return text.slice(at, to);
}

function isCaretStop({ text }: CaretLine, cuts: Set<number>, at: number, { words, lines, hasHumps }: CaretStops): boolean {
	if (at === 0 && lines.start || at === text.length && lines.end) return true;
	const before = at > 0 ? text[at - 1] : undefined, after = text[at], isEdge = isCaretSpace(before) || isCaretSpace(after) || caretWord.test(before!) !== caretWord.test(after) || cuts.has(at);
	if (!isEdge) return !!hasHumps && (words.start && isHumpEdge(text, at, true) || words.end && isHumpEdge(text, at, false));
	return words.end && !isCaretSpace(before) || words.start && !isCaretSpace(after);
}
/** The next stop from a place, which is a line from 1 and a number of characters before it. */
export function nextCaretStop(source: CaretText, line: number, at: number, stops: CaretStops, isLeft: boolean): [number, number] {
	const step = isLeft ? -1 : 1;
	for (let number = line, place = at + step; ; ) {
		const now = source.line(number), cuts = caretCuts(now, source.language);
		for (; place >= 0 && place <= now.text.length; place += step) if (isCaretStop(now, cuts, place, stops)) return [number, place];
		if (isLeft ? number <= 1 : number >= source.count) return [number, isLeft ? 0 : now.text.length];
		number += step; place = isLeft ? source.line(number).text.length : 0;
	}
}
/** Where a deletion from a place ends. A word in quotes goes with them from outside, on the way back also from behind the spaces after it. */
export function caretCutEnd(source: CaretText, line: number, at: number, isLeft: boolean, hasHumps = false): [number, number] {
	const now = source.line(line), { text, kinds } = now, isSql = caretSql.test(source.language), step = isLeft ? -1 : 1, sign = (place: number) => text[isLeft ? place - 1 : place];
	const kind = (place: number) => kinds[isLeft ? place - 1 : place];
	let outside = at; if (isLeft) while (outside > 0 && isCaretSpace(sign(outside)) && kind(outside) === 0) outside--;
	const quote = sign(outside);
	if (quote !== undefined && /["'`]/u.test(quote) && kind(outside) === 2 && (kind(outside - step) !== 2 || isSql && sign(outside - step) === quote)) {
		let place = outside + step; while (sign(place) !== undefined && caretWord.test(sign(place))) place += step;
		// A quote behind a backslash belongs to the text of the string.
		if (sign(place) === quote && kind(place) === 2 && (isSql || !isLeft || text[place - 2] !== '\\')) return [line, place + step];
	}
	return nextCaretStop(source, line, at, { words: isLeft ? stopStart : stopBoth, lines: stopBoth, hasHumps }, isLeft);
}

/** The text of an editor, line by line as it is asked for. */
export function caretTextOf(model: ITextModel): CaretText {
	const kept = new Map<number, CaretLine>(), tokenization = model.tokenization;
	const kindsOf = (number: number, text: string): Uint8Array => {
		const kinds = new Uint8Array(text.length); if (number < 1 || !text.length) return kinds;
		if (tokenization.isCheapToTokenize(number)) tokenization.forceTokenization(number);
		const tokens = tokenization.getLineTokens(number);
		// StandardTokenType: 1 comment, 2 string, 3 regular expression.
		for (let index = 0; index < tokens.getCount(); index++) { const type = tokens.getStandardTokenType(index); if (type) kinds.fill(type === 1 ? 1 : 2, tokens.getStartOffset(index), tokens.getEndOffset(index)); }
		return kinds;
	};
	const isOpenAt = (number: number): boolean => {
		// Only a string of three quotes goes on over lines, and in SQL any string.
		if (number < 1 || number >= model.getLineCount()) return false;
		const text = model.getLineContent(number), kinds = kindsOf(number, text), next = kindsOf(number + 1, model.getLineContent(number + 1));
		return text.length ? kinds[text.length - 1] === 2 && next[0] === 2 && (!/["'`]$/u.test(text) || /"""\s*$/u.test(text)) : number > 1 && next[0] === 2 && isOpenAt(number - 1);
	};
	return { language: model.getLanguageId(), count: model.getLineCount(), line(number) {
		let line = kept.get(number);
		if (!line) { const text = model.getLineContent(number), kinds = kindsOf(number, text); kept.set(number, line = { text, kinds, isInside: kinds[0] === 2 && isOpenAt(number - 1), isOpen: kinds[text.length - 1] === 2 && isOpenAt(number) }); }
		return line;
	} };
}

const caretMoves: Record<string, boolean> = { cursorWordLeft: true, cursorWordLeftSelect: true, cursorWordStartLeft: true, cursorWordStartLeftSelect: true, cursorWordEndRight: false, cursorWordEndRightSelect: false };
/** Lets the commands of Code OSS stop where the settings say. A line that is folded away is passed as a whole. */
export function connectCaretStops(read: (key: string) => unknown): void {
	const hasHumps = () => read(caretHumpsKey) === true;
	// Extend Selection takes the part of a name first, and only with this setting.
	wordParts.of = (name: string, at: number) => hasHumps() ? humpAround(name, at) : undefined;
	wordStops.move = (command: string, editor: ICodeEditor, from: Position): Position | undefined => {
		const model = editor.getModel(), isLeft = caretMoves[command]; if (!model || isLeft === undefined) return undefined;
		const source = caretTextOf(model), stops = caretStopsOf(read(caretWordsKey), read(caretLinesKey), isLeft, hasHumps());
		const hidden = (editor._getViewModel()?.getHiddenAreas() ?? []) as readonly Range[], foldAt = (line: number) => hidden.find(area => area.startLineNumber <= line && line <= area.endLineNumber);
		let [line, at] = nextCaretStop(source, from.lineNumber, from.column - 1, stops, isLeft);
		if (!foldAt(from.lineNumber)) for (let fold = foldAt(line); fold; fold = foldAt(line)) {
			if (isLeft ? fold.startLineNumber <= 1 : fold.endLineNumber >= source.count) return from;
			line = isLeft ? fold.startLineNumber - 1 : fold.endLineNumber + 1; at = isLeft ? model.getLineLength(line) : 0;
		}
		return model.validatePosition(new Position(line, at + 1));
	};
	wordStops.cut = (command: string, editor: ICodeEditor, from: Position): Range | undefined => {
		const model = editor.getModel(), isLeft = command === 'deleteWordLeft'; if (!model || !isLeft && command !== 'deleteWordRight') return undefined;
		const [line, at] = caretCutEnd(caretTextOf(model), from.lineNumber, from.column - 1, isLeft, hasHumps());
		return Range.fromPositions(from, model.validatePosition(new Position(line, at + 1)));
	};
}
// END ROCKETBRAIN CARET STOPS
