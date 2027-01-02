import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { tabMarks } from '../../editor/browser/viewParts/whitespace/whitespace.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { linePastes } from '../../editor/common/cursor/cursorTypeEditOperations.js';
import type { ITextModel } from '../../editor/common/model.js';
import { signNames } from '../../editor/common/viewLayout/viewLineRenderer.js';

// BEGIN ROCKETBRAIN EDITOR EXTRAS
// The rows of Settings > Advanced Settings > Editor that Code OSS has no option for, as IntelliJ IDEA 2026.3 shows them
// (docs/desktop-05940-advanced-settings.md): the mark of a tab, the names of signs that cannot be seen, where a line goes that was copied
// without a selection, the size of the line numbers, the box with the font size, files with very long lines, and the caret after a line
// comment. rocketbrainEditorSettings.ts gives the values, and desktop/editor-settings.cjs holds the places in Code OSS that ask here.

export const editorExtraKeys = {
	paste: 'rocketbrain.editor.pasteCopiedLine', zoomBox: 'rocketbrain.editor.showZoomIndicator', tabs: 'rocketbrain.editor.tabCharacter', numbers: 'rocketbrain.editor.lineNumberFontDelta',
	longLines: 'rocketbrain.editor.softWrapLinesLongerThan', longBanner: 'rocketbrain.editor.showLongLinesBanner', comment: 'rocketbrain.editor.moveCaretAfterLineComment',
} as const;
export type TabCharacter = 'line' | 'arrow' | 'chevron';

// ----- Signs that cannot be seen, by the short names of Unicode

const signNamesBelow = 'NUL SOH STX ETX EOT ENQ ACK BEL BS HT LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FS GS RS US'.split(' ');
const signNamesAbove = 'DEL PAD HOP BPH NBH IND NEL SSA ESA HTS HTJ VTS PLD PLU RI SS2 SS3 DCS PU1 PU2 STS CCH MW SPA EPA SOS SGC SCI CSI ST OSC PM APC NBSP'.split(' ');
// The joiners U+200C and U+200D belong to words and to pictures made of several, and have no name here.
const signNamesFar = new Map<number, string>([[0xAD, 'SHY'], [0x61C, 'ALM'], [0x180E, 'MVS'], [0x200B, 'ZWSP'], [0x200E, 'LRM'], [0x200F, 'RLM'], [0x2028, 'LSEP'], [0x2029, 'PSEP'], [0x202A, 'LRE'], [0x202B, 'RLE'], [0x202C, 'PDF'], [0x202D, 'LRO'], [0x202E, 'RLO'],
	[0x202F, 'NNBSP'], [0x205F, 'MMSP'], [0x2060, 'WJ'], [0x2066, 'LRI'], [0x2067, 'RLI'], [0x2068, 'FSI'], [0x2069, 'PDI'], [0xFEFF, 'ZWNBSP']]);
export function signNameOf(charCode: number): string | undefined {
	if (charCode < 32) return charCode === 9 ? undefined : signNamesBelow[charCode];
	return charCode < 127 ? undefined : charCode <= 0xA0 ? signNamesAbove[charCode - 127] : signNamesFar.get(charCode);
}

// ----- A tab, where whitespace shows. The path is filled, so a line is a thin box.

export function tabPath(kind: TabCharacter, height: number, space: number, left: number, width: number): string {
	const thick = Math.max(1, space / 8), half = thick / 2, middle = height / 2, from = left + space * 0.15, to = Math.max(from + space * 0.5, left + width - space * 0.35), put = (...points: [number, number][]) => `M ${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L ')} Z `;
	if (kind === 'line') return put([from, middle - half], [to, middle - half], [to, middle + half], [from, middle + half]);
	const size = space * 0.38, tip = kind === 'arrow' ? to : left + space * 0.75, slant = thick * 0.75;
	const head = put([tip - size - slant, middle - size], [tip - size + slant, middle - size], [tip + slant, middle], [tip - size + slant, middle + size], [tip - size - slant, middle + size], [tip - slant, middle]);
	return kind === 'arrow' ? put([from, middle - half], [tip, middle - half], [tip, middle + half], [from, middle + half]) + head : head;
}

/** Gives Code OSS the values. */
export function applyEditorExtras(read: (key: string) => unknown): void {
	const paste = read(editorExtraKeys.paste), tabs = read(editorExtraKeys.tabs), kind: TabCharacter = tabs === 'arrow' || tabs === 'chevron' ? tabs : 'line';
	linePastes.mode = paste === 'caret' || paste === 'trim' ? paste : 'above'; signNames.of = signNameOf;
	tabMarks.draw = (height, space, left, width) => tabPath(kind, height, space, left, width);
}
/** The numbers of the lines are drawn by so much larger or smaller than the text. */
export function sizeLineNumbers(editor: ICodeEditor, delta: unknown): void {
	const by = typeof delta === 'number' && Number.isFinite(delta) ? Math.max(-20, Math.min(20, delta)) : -1; editor.getContainerDomNode().style.setProperty('--rb-line-number-delta', `${by}px`);
}

// ----- Files with very long lines

const longTexts = new WeakMap<ITextModel, boolean>(), hiddenLongTexts = new WeakSet<ITextModel>();
/** Whether a text had a line of more signs when it was first shown. What is typed later does not change it, as in the original. */
export function hasLongLines(model: ITextModel, limit: unknown): boolean {
	const known = longTexts.get(model); if (known !== undefined) return known;
	const most = typeof limit === 'number' && limit > 0 ? limit : Infinity; let isLong = false;
	if (Number.isFinite(most) && model.getValueLength?.() > most) for (let line = 1, count = model.getLineCount(); line <= count && !isLong; line++) isLong = model.getLineLength(line) > most;
	longTexts.set(model, isLong); return isLong;
}
export const longLinesBannerShows = (model: ITextModel | null | undefined, wants: unknown, limit: unknown) => !!model && hasLongLines(model, limit) && wants !== false && !hiddenLongTexts.has(model);
export const hideLongLinesBanner = (model: ITextModel | null | undefined): void => { if (model) hiddenLongTexts.add(model); };

// ----- The caret after Comment with Line Comment

/** Without a selection the caret goes on to the next line, so the next press comments that one. */
export function afterLineComment(editor: ICodeEditor): void {
	const model = editor.getModel(), selections = editor.getSelections(), converter = editor._getViewModel()?.coordinatesConverter;
	if (!model || !converter || !selections?.length || selections.some(item => !item.isEmpty()) || editor.getOption(EditorOption.readOnly) || selections.some(item => item.positionLineNumber >= model.getLineCount())) return;
	// A wrapped line has several rows. Several carets go down one row each, or a line where all lines are one row.
	const { positionLineNumber: line, positionColumn: column } = selections[0], first = converter.getViewLineNumberOfModelPosition(line, 1), row = converter.convertModelPositionToViewPosition({ lineNumber: line, column } as Parameters<typeof converter.convertModelPositionToViewPosition>[0]).lineNumber;
	editor.trigger('rocketbrain', 'cursorMove', { to: 'down', by: 'wrappedLine', value: selections.length > 1 ? 1 : Math.max(1, first + converter.getModelLineViewLineCount(line) - row) });
}

// ----- The box with the font size

const zoomBoxes = new WeakMap<ICodeEditor, () => void>();
/** At the bottom in the middle of the editor, for a while: its font size, a link that puts back the usual one, and a button to the settings. */
export function showZoomBox(editor: ICodeEditor, size: number, usual: number, act: { reset(): void; settings(): void }, time = 2500): void {
	zoomBoxes.get(editor)?.();
	const node = editor.getContainerDomNode(), document = node.ownerDocument, view = document.defaultView ?? globalThis, make = <K extends 'div' | 'button' | 'span'>(tag: K, name: string, text = '') => { const made = document.createElement(tag); made.className = name; made.textContent = text; return made; };
	const written = (value: number) => `${Math.round(value * 10) / 10}pt`, box = make('div', 'rb-zoom-box'), reset = make('button', 'rb-zoom-reset', `Reset to ${written(usual)}`), gear = make('button', 'rb-zoom-settings codicon codicon-gear');
	let timer = 0; const drops: { dispose(): void }[] = [];
	const close = () => { view.clearTimeout(timer); for (const drop of drops.splice(0)) drop.dispose(); box.remove(); if (zoomBoxes.get(editor) === close) zoomBoxes.delete(editor); };
	const wait = () => { view.clearTimeout(timer); timer = view.setTimeout(close, time) as unknown as number; };
	box.setAttribute('role', 'status'); reset.type = gear.type = 'button'; gear.title = 'Open settings'; gear.setAttribute('aria-label', 'Open settings');
	box.append(make('span', 'rb-zoom-size', `Font size: ${written(size)}`), ...Math.abs(size - usual) > 0.05 ? [reset] : [], gear);
	for (const [button, work] of [[reset, act.reset], [gear, act.settings]] as const) { button.addEventListener('mousedown', event => event.preventDefault()); button.addEventListener('click', () => { close(); work(); }); }
	box.addEventListener('mouseenter', () => view.clearTimeout(timer)); box.addEventListener('mouseleave', wait);
	drops.push(editor.onDidDispose(close), editor.onDidChangeModel(close)); zoomBoxes.set(editor, close); node.append(box); wait();
}
// END ROCKETBRAIN EDITOR EXTRAS
