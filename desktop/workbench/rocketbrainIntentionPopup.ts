import { tokenizeToString } from '../../editor/common/languages/textToHtmlTokenizer.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { disabledIntentionsKey, intentionOf } from './rocketbrainIntentionsPage.js';

// BEGIN ROCKETBRAIN INTENTION POPUP
// What Alt+Enter opens (_local/qa-0334/observed.md): the fixes of the problem at the caret with a bulb, below a line the other actions, beside
// them the lines as they will be, and behind ⋮ what can be done with the inspection or the intention. VS Code collects the actions as
// before and runs the chosen one; only its list is another.

interface IntentionRange { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
interface IntentionMarker extends IntentionRange { message: string; severity: number; source?: string; code?: string | { value: string } }
interface IntentionChange { resource?: { toString(): string; path?: string }; textEdit?: { range: IntentionRange; text: string } }
export interface IntentionAction { title: string; kind?: string; disabled?: string; diagnostics?: readonly IntentionMarker[]; edit?: { edits: readonly IntentionChange[] }; command?: { id: string; $ident?: string; arguments?: unknown[] } }
export interface IntentionItem { action: IntentionAction; provider?: { resolveCodeAction?: unknown }; resolve?(token: unknown): Promise<unknown> }
interface IntentionModel { uri: { toString(): string }; getLanguageId(): string; getValue(): string; getOffsetAt(position: { lineNumber: number; column: number }): number; getVersionId?(): number }
interface IntentionDelegate { onSelect(item: IntentionItem, preview?: boolean): unknown; onHide(cancelled?: boolean): void; onFocus?(item: IntentionItem | undefined): void }
interface IntentionWidgets { readonly isVisible: boolean; show(...args: any[]): void }
interface IntentionInspection { id: string; name: string }
interface IntentionDetails { start: number; all: boolean; places: [string, string][] }

export interface IntentionPiece { text: string; mark?: 'new' | 'changed' | 'gone'; from: 'old' | 'new'; line: number; column: number }
export interface IntentionLine { number: number; pieces: IntentionPiece[] }
type IntentionPart = [kind: 'same' | 'new' | 'gone', text: string];

// The words two texts share, in order. Texts that are too long are taken as two.
function intentionDiff(before: string, after: string): IntentionPart[] {
	const words = (text: string) => text.match(/\r?\n|[^\S\n]+|[\p{L}\p{N}_$]+|[^\s\p{L}\p{N}_$]/gu) ?? [], a = words(before), b = words(after), parts: IntentionPart[] = [];
	const add = (kind: IntentionPart[0], text: string) => { if (!text) return; const last = parts.at(-1); if (last?.[0] === kind) last[1] += text; else parts.push([kind, text]); };
	let start = 0, end = 0; while (start < a.length && start < b.length && a[start] === b[start]) start++;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const n = a.length - start - end, m = b.length - start - end; add('same', a.slice(0, start).join(''));
	if (n * m > 4_000_000 || !n || !m) { add('gone', a.slice(start, start + n).join('')); add('new', b.slice(start, start + m).join('')); }
	else {
		const width = m + 1, best = new Uint16Array((n + 1) * width);
		for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i * width + j] = a[start + i] === b[start + j] ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
		for (let i = 0, j = 0; i < n || j < m;) {
			if (i < n && j < m && a[start + i] === b[start + j]) { add('same', a[start + i]); i++; j++; }
			else if (j >= m || i < n && best[(i + 1) * width + j] >= best[i * width + j + 1]) add('gone', a[start + i++]); else add('new', b[start + j++]);
		}
	}
	add('same', a.slice(a.length - end).join('')); return parts;
}

/** The lines that an action changes, as they will be; what only goes is still shown. Each group of lines that stand together is one part. */
export function intentionPreview(text: string, edits: readonly { start: number; end: number; text: string }[], most = 40): IntentionLine[][] {
	let parts: IntentionPart[] = [], at = 0; const add = (kind: IntentionPart[0], value: string) => { if (!value) return; const last = parts.at(-1); if (last?.[0] === kind) last[1] += value; else parts.push([kind, value]); };
	for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) { if (edit.start < at) continue; add('same', text.slice(at, edit.start)); for (const [kind, value] of intentionDiff(text.slice(edit.start, edit.end), edit.text)) add(kind, value); at = edit.end; }
	add('same', text.slice(at)); parts = parts.map(([kind, value]) => [kind, value.replaceAll('\r', '')]);
	// Whole lines rather than the end of one and the beginning of the next.
	for (let i = 1; i < parts.length; i++) {
		const [kind, value] = parts[i], before = parts[i - 1]; if (kind === 'same' || before[0] !== 'same') continue; let moved = 0; while (moved < value.length - 1 && /[ \t]/u.test(value[value.length - 1 - moved]) && before[1].at(-1 - moved) === value[value.length - 1 - moved]) moved++;
		if (!moved || parts[i + 1] && parts[i + 1][0] !== 'same' || value[value.length - 1 - moved] !== '\n') continue; const space = value.slice(value.length - moved); before[1] = before[1].slice(0, -moved); parts[i][1] = space + value.slice(0, -moved); if (parts[i + 1]) parts[i + 1][1] = space + parts[i + 1][1]; else parts.push(['same', space]);
	}
	const isLess = !parts.some(([kind, value]) => kind === 'new' && value.trim());
	// A change is what goes and what comes at one place, with the signs between two of them.
	const changed: { kind: 'same' | 'new' | 'changed' | 'gone'; text: string }[] = [];
	for (let i = 0; i < parts.length;) {
		if (parts[i][0] === 'same') { changed.push({ kind: 'same', text: parts[i++][1] }); continue; }
		let gone = '', fresh = '', first = i; for (; i < parts.length; i++) { const [kind, value] = parts[i]; if (kind === 'gone') gone += value; else if (kind === 'new') fresh += value; else if (!isLess && i > first && parts[i + 1] && /^[^\s\p{L}\p{N}_$]$/u.test(value)) { gone += value; fresh += value; } else break; }
		if (isLess) { changed.push({ kind: 'gone', text: gone }); if (fresh) changed.push({ kind: 'new', text: fresh }); } else { if (fresh) changed.push({ kind: gone.trim() ? 'changed' : 'new', text: fresh }); else changed.push({ kind: 'changed', text: '' }); if (gone) changed.push({ kind: 'gone', text: gone }); }
	}
	const lines: (IntentionLine & { touched: boolean; index: number })[] = []; let old = 1, next = 1, oldColumn = 0, column = 0, line = { number: 1, pieces: [] as IntentionPiece[], touched: false, index: 0 };
	const close = (number: number) => { if (line.touched) lines.push(line); line = { number, pieces: [], touched: false, index: line.index + 1 }; };
	for (const { kind, text: value } of changed) {
		const rows = value.split('\n'), shows = kind !== 'gone' || isLess;
		for (const [index, row] of rows.entries()) {
			if (index) { if (kind !== 'new' && kind !== 'changed') { old++; oldColumn = 0; } if (kind !== 'gone') { next++; column = 0; } if (shows) { if (kind !== 'same') line.touched = true; close(isLess ? old : next); } }
			if (kind !== 'same' && (row || !index)) line.touched = true;
			// The space before a line that stays is no part of what goes.
			if (row && shows) line.pieces.push({ text: row, ...kind === 'same' || kind === 'gone' && !line.pieces.length && !row.trim() ? {} : { mark: kind }, ...kind === 'gone' ? { from: 'old' as const, line: old, column: oldColumn } : { from: 'new' as const, line: next, column } });
			if (kind !== 'new' && kind !== 'changed') oldColumn += row.length; if (kind !== 'gone') column += row.length;
		}
	}
	close(0);
	const shown = lines.filter(item => item.pieces.some(piece => piece.text.trim())).slice(0, most), indent = Math.min(...shown.map(item => /^[ \t]*/u.exec(item.pieces.map(piece => piece.text).join(''))![0].length)), groups: IntentionLine[][] = []; let last = -2;
	for (const item of shown) {
		let rest = indent; const pieces = item.pieces.flatMap(piece => { const cut = Math.min(rest, piece.text.length); rest -= cut; return piece.text.length > cut ? [{ ...piece, text: piece.text.slice(cut), column: piece.column + cut }] : []; });
		if (item.index !== last + 1) groups.push([]); last = item.index; groups.at(-1)!.push({ number: item.number, pieces });
	}
	// Where more than one line changes, only what goes is marked; a new line needs no mark either.
	const isOne = groups.length === 1 && groups[0].length === 1 && !groups[0][0].pieces.every(piece => piece.mark && piece.mark !== 'gone' || !piece.text.trim());
	if (!isOne) for (const item of groups.flat()) for (const piece of item.pieces) if (piece.mark !== 'gone') delete piece.mark;
	for (const item of groups.flat()) item.pieces = item.pieces.filter(piece => piece.text);
	return groups;
}

interface IntentionSub { title: string; icon?: string; run?(): unknown }
export interface IntentionRow {
	title: string; kind: 'error' | 'fix' | 'options' | 'intention';
	run?(): unknown;
	/** What the window beside it shows; nothing when there is nothing to see. */
	preview?(): Promise<IntentionShown | undefined>;
	sub?: { title?: string; rows(): Promise<IntentionSub[]> };
	focus?(): void;
}
export interface IntentionShown { groups: IntentionLine[][]; files?: string[]; note?: string; look?(piece: IntentionPiece): { text: string; classes: string }[] }
export interface IntentionPopup { close(cancelled?: boolean): void; togglePreview(): void; readonly element: HTMLElement }

let showsIntentionPreview = true;
/** root: the window; at: the place below the caret, and the height of its line. */
export function showIntentionPopup(root: HTMLElement, at: { x: number; y: number; line: number }, rows: readonly IntentionRow[], hidden: (cancelled: boolean) => void): IntentionPopup {
	const document = root.ownerDocument, window = document.defaultView!, element = (className: string, text?: string, tag = 'div') => { const item = document.createElement(tag); item.className = className; if (text !== undefined) item.textContent = text; return item; };
	const box = element('rb-intents'), search = element('rb-intents-search'), typed = element('rb-intents-typed'), clear = element('rb-intents-clear codicon codicon-close'), list = element('rb-intents-list'), blank = element('rb-intents-blank', 'Nothing to show'), hint = element('rb-intents-hint', 'Press Ctrl+Q to toggle preview');
	const icons = rows.some(row => row.kind === 'fix' || row.kind === 'error'), size = { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight }; box.tabIndex = -1; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Context Actions'); box.classList.toggle('rb-intents-icons', icons);
	search.append(element('codicon codicon-search'), typed, clear); search.hidden = true; blank.hidden = true; box.append(search, list, blank, hint); root.append(box);
	let words = '', visible: { row: IntentionRow; element: HTMLElement }[] = [], chosen: IntentionRow | undefined, isClosed = false, aside: HTMLElement | undefined, sub: { element: HTMLElement; rows: IntentionSub[]; items: HTMLElement[]; at: number } | undefined, turn = 0, timer: number | undefined;

	const beside = (panel: HTMLElement, top: number) => { const own = box.getBoundingClientRect(), base = root.getBoundingClientRect(), width = panel.offsetWidth, right = own.right - base.left + 5; panel.style.left = `${right + width <= size.width ? right : Math.max(0, own.left - base.left - 5 - width)}px`; panel.style.top = `${Math.max(0, Math.min(top, size.height - panel.offsetHeight))}px`; };
	const topOf = (item: HTMLElement) => item.getBoundingClientRect().top - root.getBoundingClientRect().top;
	const hideAside = () => { turn++; window.clearTimeout(timer); aside?.remove(); aside = undefined; }, hideSub = () => { if (!sub) return; sub.element.remove(); sub = undefined; showAside(); };
	function close(cancelled = true): void {
		if (isClosed) return; isClosed = true; hideAside(); sub?.element.remove(); sub = undefined; box.remove(); document.removeEventListener('mousedown', outside, true); window.removeEventListener('blur', lost); window.removeEventListener('resize', changed); hidden(cancelled);
	}
	const lost = () => { if (!document.hasFocus()) close(); }, changed = () => { if (root.clientWidth !== size.width || root.clientHeight !== size.height) close(); }, outside = (event: MouseEvent) => { const target = event.target as Node; if ([box, aside, sub?.element].some(item => item?.contains(target))) event.preventDefault(); else close(); }; // The list keeps the keys, wherever in it the mouse is pressed.
	const run = (action: (() => unknown) | undefined) => { if (!action) return; close(false); void action(); };

	// The chosen row decides what stands beside the list. An answer that comes late is for another row.
	function showAside(): void {
		hideAside(); if (!showsIntentionPreview || sub || !chosen?.preview) return; const own = turn, ask = chosen.preview;
		timer = window.setTimeout(() => void ask().then(shown => {
			if (own !== turn || isClosed || !shown || !shown.groups.length && !shown.files?.length && !shown.note) return; const panel = aside = element('rb-intents rb-intents-preview');
			if (shown.note) panel.append(element('rb-intents-note', shown.note));
			for (const lines of shown.groups) {
				const part = element('rb-intents-part');
				for (const line of lines) { const row = element('rb-intents-code'), code = element('rb-intents-words', undefined, 'span'); for (const piece of line.pieces) { const word = element(piece.mark ? `rb-intents-${piece.mark}` : '', undefined, 'span'); for (const token of shown.look?.(piece) ?? [{ text: piece.text, classes: '' }]) word.append(token.classes ? element(token.classes, token.text, 'span') : token.text); code.append(word); } row.append(element('rb-intents-number', String(line.number), 'span'), code); part.append(row); }
				panel.append(part);
			}
			if (shown.files?.length) { const part = element('rb-intents-part rb-intents-files'); for (const file of shown.files) part.append(element('rb-intents-file', file)); panel.append(part); }
			root.append(panel); beside(panel, topOf(box));
		}, () => undefined), 40);
	}
	function choose(row: IntentionRow | undefined, shows = true): void {
		hideSub(); const isOther = chosen !== row; chosen = row;
		for (const item of visible) { const own = item.row === row; item.element.classList.toggle('rb-intents-chosen', own); item.element.setAttribute('aria-selected', String(own)); if (own && shows) item.element.scrollIntoView?.({ block: 'nearest' }); }
		if (isOther) { row?.focus?.(); showAside(); }
	}
	async function openSub(row: IntentionRow): Promise<void> {
		if (!row.sub || sub) return; choose(row); const own = turn, answer = await row.sub.rows(); if (isClosed || chosen !== row || own !== turn && sub) return; hideAside();
		const panel = element('rb-intents rb-intents-sub'), items = answer.map(item => {
			const line = element('rb-intents-row'); line.setAttribute('role', 'option'); line.classList.toggle('rb-intents-off', !item.run); line.append(element(`rb-intents-icon${item.icon ? ` codicon codicon-${item.icon}` : ''}`, undefined, 'span'), element('rb-intents-text', item.title, 'span'));
			line.addEventListener('mousemove', () => mark(items.indexOf(line))); line.addEventListener('click', () => run(item.run)); return line;
		});
		panel.classList.toggle('rb-intents-icons', answer.some(item => item.icon)); if (row.sub.title) panel.append(element('rb-intents-head', row.sub.title)); panel.append(...items); root.append(panel); sub = { element: panel, rows: answer, items, at: -1 };
		mark(answer.findIndex(item => item.run)); beside(panel, topOf(visible.find(item => item.row === row)!.element) - 8);
	}
	function mark(index: number): void { if (!sub) return; sub.at = index; for (const [own, item] of sub.items.entries()) item.classList.toggle('rb-intents-chosen', own === index); }
	const act = (row: IntentionRow | undefined) => { if (!row) return; if (row.run) run(row.run); else void openSub(row); };

	function draw(): void {
		const asked = words.toLowerCase().split(/\s+/u).filter(Boolean), fits = rows.filter(row => asked.every(word => row.title.toLowerCase().includes(word))); let last: IntentionRow | undefined; visible = []; list.replaceChildren();
		for (const row of fits) {
			if (last && last.kind !== 'intention' && row.kind === 'intention') list.append(element('rb-intents-line')); last = row;
			const line = element('rb-intents-row'), more = row.sub ? element(`rb-intents-more codicon codicon-${row.run ? 'kebab-vertical' : 'chevron-right'}`, undefined, 'span') : undefined; line.setAttribute('role', 'option'); if (more) line.setAttribute('aria-haspopup', 'true'); more?.classList.toggle('rb-intents-only', !row.run);
			line.append(element(`rb-intents-icon${row.kind === 'fix' || row.kind === 'error' ? ` codicon codicon-lightbulb rb-intents-${row.kind}` : ''}`, undefined, 'span'), element('rb-intents-text', row.title, 'span')); if (more) line.append(more);
			line.addEventListener('mousemove', () => { if (chosen !== row) choose(row, false); }); line.addEventListener('click', event => { if (more && event.target === more) void openSub(row); else act(row); }); list.append(line); visible.push({ row, element: line });
		}
		search.hidden = !words; typed.textContent = words; search.classList.toggle('rb-intents-nothing', !fits.length); blank.hidden = fits.length > 0; list.hidden = !fits.length; if (!fits.length) { hideSub(); hideAside(); chosen = undefined; } else choose(chosen && fits.includes(chosen) ? chosen : fits[0]);
	}
	const type = (value: string) => { if (value === words) return; hideSub(); words = value; draw(); };
	function togglePreview(): void { showsIntentionPreview = !showsIntentionPreview; if (showsIntentionPreview) showAside(); else hideAside(); }
	function step(by: number): void {
		if (sub) { const { rows: all } = sub; if (!all.some(item => item.run)) return; let next = sub.at; do { next = (next + by + all.length) % all.length; } while (!all[next].run); mark(next); return; }
		if (!visible.length) return; const now = visible.findIndex(item => item.row === chosen), far = Math.abs(by) > 1; choose(visible[far ? Math.max(0, Math.min(visible.length - 1, now + by)) : (now + by + visible.length) % visible.length].row);
	}
	const keys: Record<string, () => void> = { ArrowDown: () => step(1), ArrowUp: () => step(-1), PageDown: () => step(10), PageUp: () => step(-10), Home: () => { if (!sub) choose(visible[0]?.row); }, End: () => { if (!sub) choose(visible.at(-1)?.row); },
		ArrowRight: () => { if (!sub && chosen) void openSub(chosen); }, ArrowLeft: () => hideSub(), Enter: () => { if (sub) run(sub.rows[sub.at]?.run); else act(chosen); }, Escape: () => { if (sub) hideSub(); else if (words) type(''); else close(); }, Backspace: () => type(words.slice(0, -1)), Tab: () => undefined };
	box.addEventListener('keydown', event => {
		event.stopPropagation(); const { key } = event; if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return;
		if (event.ctrlKey && !event.altKey && key.toLowerCase() === 'q') { event.preventDefault(); togglePreview(); return; }
		if (Object.hasOwn(keys, key) && !event.ctrlKey && !event.altKey && !event.metaKey) { event.preventDefault(); keys[key](); return; }
		if ([...key].length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) { event.preventDefault(); if (key !== ' ' || words) type(words + key); }
	});
	for (const name of ['keyup', 'keypress'] as const) box.addEventListener(name, event => event.stopPropagation());
	clear.addEventListener('click', () => type(''));

	draw();
	// Below the line of the caret, or above it where there is more room.
	const height = box.offsetHeight, below = size.height - at.y - 4, isBelow = height <= below || below >= at.y - at.line; box.style.left = `${Math.max(0, Math.min(at.x, size.width - box.offsetWidth - 4))}px`; box.style.maxHeight = `${Math.max(120, isBelow ? below : at.y - at.line - 4)}px`;
	box.style.top = `${isBelow ? at.y : Math.max(4, at.y - at.line - Math.min(height, at.y - at.line - 4))}px`; if (box.offsetWidth) { box.style.width = `${Math.ceil(box.getBoundingClientRect().width)}px`; box.style.height = `${box.offsetHeight}px`; }
	document.addEventListener('mousedown', outside, true); window.addEventListener('blur', lost); window.addEventListener('resize', changed); box.focus({ preventScroll: true });
	return { close, togglePreview, element: box };
}

/** Each colored piece of each line of a text that Code OSS colored. */
export function intentionColors(html: string): { text: string; classes: string }[][] {
	const lines: { text: string; classes: string }[][] = [[]], signs: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': '\'', '&#00;': '\0', '&#160;': ' ', '&#8203;': '​' };
	for (const [whole, classes, text] of html.matchAll(/<span class="([^"]*)">([^<]*)<\/span>|<br\/>/gu)) if (whole === '<br/>') lines.push([]); else if (text) lines.at(-1)!.push({ text: text.replace(/&(?:lt|gt|amp|quot|#39|#00|#160|#8203);/gu, sign => signs[sign]), classes });
	return lines;
}
const intentionLook = (old: ReturnType<typeof intentionColors>, next: ReturnType<typeof intentionColors>) => (piece: IntentionPiece) => {
	const found: { text: string; classes: string }[] = []; let at = 0; const end = piece.column + piece.text.length;
	for (const { text, classes } of (piece.from === 'old' ? old : next)[piece.line - 1] ?? []) { const from = Math.max(at, piece.column), to = Math.min(at + text.length, end); if (from < to) found.push({ text: text.slice(from - at, to - at), classes }); at += text.length; }
	return found.map(item => item.text).join('') === piece.text ? found : [{ text: piece.text, classes: '' }];
};

// What the Java engine calls otherwise than the original's list does.
const intentionWords: readonly (readonly [RegExp, string])[] = [[/^Add cast to '(.+)'$/u, "Cast expression to '$1'"], [/^Add throws declaration$/u, 'Add exception to method signature'], [/^Join variable declaration$/u, 'Join declaration and assignment'],
	[/^Extract to local variable$/u, 'Introduce local variable'], [/^Convert anonymous to nested class$/u, 'Convert to named inner class'],
	[/^Convert to enhanced 'for' loop$/u, "Replace with enhanced 'for'"], [/^Create Test$/u, 'Create test'], [/^Add final modifier for '(.+)'$/u, "Make '$1' 'final'"], [/^Create member (class|interface|enum|record) '(.+)'$/u, "Create inner $1 '$2'"],
	
	[/^Convert 'switch' to 'if-else'(?: \(keep NPE .*\))?$/u, "Replace 'switch' with 'if'"], [/^Convert 'if-else' to 'switch'(?: \(handle .*\))?$/u, "Replace 'if' with 'switch'"]];
// Refactorings that the original has in its Refactor, Generate and Surround With menus, not in this list; names from the inside of the JDK;
// and what Rocketbrain's own actions do at the places where the original does it.
const notIntentions = /^(?:Replace catch clause with throws|Use separate catch blocks|Change modifier for '.*'|Assign parameter to new field|Assign all parameters to new fields|Add Java (?:Type|Static Member) Import…|Add final modifier for '.*'|Change type of '.*' to 'var'|Inline (?:Java Method Call|Java Constructor|Constant|local variable)|Assign statement to new (?:field|local variable)|Change body expression to block|Invert (?:conditions|equals|'if' statement|conditional expression)|Use '(?:StringBuilder|String\.format|MessageFormat)' for string concatenation|Generate (?:Getters|Setters|Getters and Setters|toString\(\)|hashCode\(\) and equals\(\)|Constructors|Delegate Methods)(?:\.\.\.|…)?|Add (?:'var'|inferred) lambda parameter types|Remove lambda parameter types|Replace lambda parameter types with 'var'|Extract lambda body to method|Clean up lambda expression|Convert to (?:method reference|switch expression|lambda expression|anonymous class creation|anonymous class)|Change body block to expression|Convert to static import(?: \(replace all occurrences\))?|Create '.*' in super type '.*'|Organize imports|Add Javadoc (?:for '.*'|comment)|Split variable declaration|Change to '.*' \((?:com\.sun|sun|jdk)\..*\)|Extract to (?:field|constant|local variable \(replace all occurrences\))|Extract Java Constant…|Introduce Parameter\.\.\.|Change signature for '.*'|Inline Method|Invert local variable|Make Static|Convert To Instance Method|Sort Members for '.*'|Surround with (?:if|if \/ else|while|for|do \/ while|synchronized|try \/ catch|try \/ finally|try \/ catch \/ finally|Braces))$/u;
// The original makes the accessors of a field only when nothing uses it.
const accessorWords = /^Generate (Getter and Setter|Getter|Setter) for '(.+)'$/u;
// The actions without a problem stand by their names; what is wanted often comes before them, what is wanted seldom behind.
const oftenWanted = /^(?:Introduce local variable|Inline .*)$/u, seldomWanted = /^(?:Add Javadoc|Convert to (?:'ThreadLocal'|atomic)|Convert record to class|Create switch statement|Generate overloaded .*|Put .* on (?:separate lines|one line))$/u;
const wantedRank = (title: string): number => oftenWanted.test(title) ? 0 : seldomWanted.test(title) ? 2 : 1;
/** Whether a place is in the body of an anonymous class, where the class itself isn't meant any more. */
const inAnonymousBody = (text: string, at: number): boolean => { for (let i = at - 1, open = 0; i >= 0; i--) if (text[i] === '}') open++; else if (text[i] === '{' && open-- === 0) return /\bnew\s+[\w.$<>,?\s[\]]+\([^{}]*\)\s*$/u.test(text.slice(Math.max(0, i - 400), i)); return false; };
const shortLiteral = (text: string, at: number): string | undefined => { const literal = /[\w.]*$/u.exec(text.slice(Math.max(0, at - 200), at))![0] + /^[\w.]*/u.exec(text.slice(at, at + 200))![0]; return literal.includes('_') ? `Replace '${literal}' with '${literal.replaceAll('_', '')}'` : undefined; };
const fixRank = (title: string): number => /^Create (?:getter|setter) /u.test(title) ? 0 : /^Make '.*' 'final'$/u.test(title) ? 1 : title === 'Cleanup code' ? 3 : 2;
// What can be made for an unknown name, in the order of the original.
const created = ['local variable', 'type parameter', 'field', 'parameter', 'class', 'interface', 'enum', 'record', 'annotation'], createdRank = (title: string): number => { const at = created.findIndex(word => title.startsWith(`Create ${word} `)); return at < 0 ? created.length : at; };
export const intentionTitle = (language: string, title: string): string => { const found = language === 'java' ? intentionWords.find(([test]) => test.test(title)) : undefined; return found ? title.replace(found[0], found[1]) : title; };

const intentionLive = 'rocketbrain.java.inspections.live', mostColored = 200_000;
interface IntentionHost {
	root: HTMLElement; widgets: IntentionWidgets; mode(): 'java' | 'database';
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	/** The text of the editor in front. */
	model(): IntentionModel | undefined;
	/** Where the caret stands, when nothing is selected. */
	caret?(): { lineNumber: number; column: number } | undefined;
	/** VS Code's own list is open. */
	isOpen(): boolean;
	/** A window without a folder has no project to inspect. */
	hasProject?(): boolean;
	value(key: string): unknown; update(key: string, value: unknown): unknown;
}
/** What is known about another part of the line counts only when it is an error. */
const isAwayFromCaret = ({ action }: IntentionItem, caret: { lineNumber: number; column: number } | undefined): boolean => {
	const all = /^quickfix\b/u.test(action.kind ?? '') ? action.diagnostics ?? [] : []; return caret !== undefined && all.length > 0 && all.every(({ severity, startLineNumber, startColumn, endLineNumber, endColumn }) => severity !== 8 && (caret.lineNumber < startLineNumber || caret.lineNumber > endLineNumber || caret.lineNumber === startLineNumber && caret.column < startColumn || caret.lineNumber === endLineNumber && caret.column > endColumn));
};
type IntentionText = Pick<IntentionModel, 'getLanguageId' | 'getValue' | 'getOffsetAt'>;
/** Whether the list has a place for an action. isUnused: whether the fix of a field that nobody uses stands beside its accessors. */
const isListedIntention = (item: IntentionItem, model: IntentionText, caret: { lineNumber: number; column: number } | undefined, isUnused: (field: string) => boolean): boolean => {
	if (isAwayFromCaret(item, caret)) return false; if (model.getLanguageId() !== 'java') return true;
	const { title } = item.action, accessor = accessorWords.exec(title);
	return accessor ? isUnused(accessor[2]) : !notIntentions.test(title) && (title !== 'Extract to local variable' || !caret) && !(caret && title === 'Convert anonymous to nested class' && inAnonymousBody(model.getValue(), model.getOffsetAt(caret)));
};
/** Whether the list would show anything of these. The accessors of a field need its fix, which counts for itself. */
export const listsIntentions = (items: readonly IntentionItem[], model: IntentionText, caret?: { lineNumber: number; column: number }): boolean => items.some(item => isListedIntention(item, model, caret, () => false));

export function connectIntentions(host: IntentionHost) {
	const { root, widgets, run } = host, show = widgets.show; let open: IntentionPopup | undefined, request = 0;
	// A command with arguments stays with the extension: here it has a number, and its name in $ident.
	const isLive = ({ command }: IntentionAction) => (command?.$ident ?? command?.id ?? '').split(' ')[0] === intentionLive, isNamed = (action: IntentionAction) => /^Inspection '.*' options$/u.test(action.title) && isLive(action);

	// What the window beside the list shows for an action.
	const preview = (item: IntentionItem, model: IntentionModel) => async (): Promise<IntentionShown | undefined> => {
		const { action } = item; if (isNamed(action)) return { groups: [], note: 'Nothing can fix this problem by itself. The options lead to its settings and to the ways to keep it quiet.' };
		if (!action.edit && item.provider?.resolveCodeAction) try { await item.resolve?.({ isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* Nobody cancels it. */ } }) }); } catch { return undefined; }
		// An action that asks for more before it writes, such as for a name, is no edit; the extension knows its lines.
		const asked = !action.edit && isLive(action) ? await run<IntentionChange['textEdit'][]>(intentionLive, { do: 'preview', uri: model.uri.toString(), title: action.title }).catch(() => undefined) : undefined;
		const edits = action.edit?.edits.filter(edit => edit.textEdit) ?? asked?.map((textEdit): IntentionChange => ({ resource: model.uri, textEdit })) ?? [], own = edits.filter(edit => edit.resource?.toString() === model.uri.toString()), text = model.getValue();
		const changes = own.map(({ textEdit }) => ({ start: model.getOffsetAt({ lineNumber: textEdit!.range.startLineNumber, column: textEdit!.range.startColumn }), end: model.getOffsetAt({ lineNumber: textEdit!.range.endLineNumber, column: textEdit!.range.endColumn }), text: textEdit!.text.replace(/\r?\n/gu, text.includes('\r\n') ? '\r\n' : '\n') })), groups = intentionPreview(text, changes);
		const files = [...new Set((action.edit?.edits ?? []).filter(edit => !own.includes(edit)).map(edit => (edit.resource ?? (edit as { newResource?: { path?: string } }).newResource)?.path?.split('/').at(-1)).filter((name): name is string => Boolean(name)))];
		if (!groups.length || text.length > mostColored) return { groups, files };
		const after = [...changes].sort((a, b) => b.start - a.start || b.end - a.end).reduce((value, edit) => value.slice(0, edit.start) + edit.text + value.slice(edit.end), text), color = async (value: string) => intentionColors(await run<string>('rocketbrain.desktop.intentions.color', value, model.getLanguageId()) ?? '');
		try { const [old, next] = await Promise.all([groups.flat().some(line => line.pieces.some(piece => piece.from === 'old')) ? color(text) : [], color(after)]); return { groups, files, look: intentionLook(old, next) }; } catch { return { groups, files }; }
	};
	const settings = (value: object) => run('rocketbrain.desktop.settingsDialog', value);
	// What can be done with an inspection; where it can be kept quiet depends on the place. The inspections of Java and SQL files are Rocketbrain's own, which knows more about them.
	function inspectionRows(found: IntentionInspection, marker: IntentionMarker, model: IntentionModel, hasFix: boolean) {
		return async (): Promise<IntentionSub[]> => {
			const uri = model.uri.toString(), act = (value: object) => () => run(intentionLive, { uri, id: found.id, ...value }), isOurs = ['java', 'sql'].includes(model.getLanguageId()), about = isOurs ? await run<IntentionDetails>(intentionLive, { do: 'about', uri, id: found.id, line: marker.startLineNumber - 1, column: marker.startColumn - 1 }).catch(() => undefined) : undefined;
			return [{ title: 'Edit inspection profile setting', icon: 'gear', run: () => settings({ page: 'Editor > Inspections', inspection: found.id }) }, ...about?.all ? [{ title: `Fix all '${found.name}' problems in file`, run: act({ do: 'fixAll' }) }] : [],
				...isOurs ? [{ title: 'Run inspection on…', ...host.hasProject?.() === false ? {} : { run: () => run('rocketbrain.java.runInspection', { inspection: found.id }) } }] : [], ...hasFix ? [{ title: 'Disable highlighting, keep fix', run: act({ do: 'quiet' }) }] : [], { title: 'Disable inspection', icon: 'close', run: act({ do: 'disable' }) },
				...(about?.places ?? []).map(([where, title]) => ({ title, run: act({ do: 'suppress', start: about!.start, where }) }))];
		};
	}
	function intentionRows(action: IntentionAction, model: IntentionModel) {
		const id = intentionOf(model.getLanguageId(), action.title), name = id?.split(' > ').at(-1);
		return id === undefined ? undefined : { rows: async (): Promise<IntentionSub[]> => [{ title: 'Edit intention settings', run: () => settings({ page: 'Editor > Intentions', intention: id }) },
			{ title: `Disable '${name}'`, run: () => { const before = host.value(disabledIntentionsKey); return host.update(disabledIntentionsKey, [...new Set([...Array.isArray(before) ? before : [], id])].sort()); } }, { title: 'Assign shortcut…' }] };
	}

	async function showRows(items: readonly IntentionItem[], delegate: IntentionDelegate, anchor: { x: number; y: number; height?: number }, model: IntentionModel): Promise<void> {
		const own = ++request, problems = await run<(IntentionInspection | undefined)[]>('rocketbrain.desktop.inspections.of', model.uri.toString(), items.map(item => item.action.diagnostics?.[0])).catch(() => undefined) ?? [];
		if (own !== request) return; const order = { error: 0, fix: 1, options: 2, intention: 3 }, isJava = model.getLanguageId() === 'java', caret = host.caret?.(), isUnused = (name: string) => items.findIndex((item, index) => item.action.title === `Remove field '${name}'` && problems[index] && !isAwayFromCaret(item, caret)),
			wanted = items.filter(item => isListedIntention(item, model, caret, name => isUnused(name) >= 0)), ours = new Set<IntentionRow>();
		// The original shows nothing at all where it has nothing to offer.
		open?.close(); if (!wanted.length) { delegate.onHide(true); return; }
		const rows = wanted.map((item): IntentionRow => {
			const { action } = item, accessor = isJava ? accessorWords.exec(action.title) : null, about = accessor ? isUnused(accessor[2]) : items.indexOf(item), marker = items[about]?.action.diagnostics?.[0], found = problems[about] ?? undefined, isFix = marker && accessor || marker && /^quickfix\b/u.test(action.kind ?? ''), kind = isNamed(action) ? 'options' : !isFix ? 'intention' : !found && marker.severity === 8 ? 'error' : 'fix', isCleanup = action.command?.id === 'rocketbrain.java.codeCleanup';
			const sub = found && marker && kind !== 'intention' && !isCleanup ? { title: found.name, rows: inspectionRows(found, marker, model, kind !== 'options') } : kind === 'intention' ? intentionRows(action, model) : undefined;
			const row: IntentionRow = { title: accessor ? `Create ${accessor[1].toLowerCase()} for '${accessor[2]}'` : caret && action.title === 'Remove underscores from literal' ? shortLiteral(model.getValue(), model.getOffsetAt(caret)) ?? action.title : intentionTitle(model.getLanguageId(), action.title), kind, ...kind === 'options' ? {} : { run: () => delegate.onSelect(item) }, ...sub ? { sub } : {}, focus: () => delegate.onFocus?.(item), preview: preview(item, model) }; if (row.title === action.title) ours.add(row); return row;
		}).sort((a, b) => order[a.kind] - order[b.kind] || (isJava && a.kind === 'error' ? createdRank(a.title) - createdRank(b.title) : isJava && a.kind === 'fix' ? fixRank(a.title) - fixRank(b.title) : isJava && a.kind === 'intention' ? wantedRank(a.title) - wantedRank(b.title) || (a.title < b.title ? -1 : a.title > b.title ? 1 : Number(ours.has(b)) - Number(ours.has(a))) : 0)).filter((row, at, all) => all.findIndex(other => other.title === row.title) === at); // The Java engine offers some fixes and actions as well.
		const base = root.getBoundingClientRect();
		const popup = open = showIntentionPopup(root, { x: anchor.x - base.left, y: anchor.y - base.top, line: anchor.height || 20 }, rows, cancelled => { if (open === popup) open = undefined; delegate.onHide(cancelled); });
	}

	const own = (...args: unknown[]) => {
		const [id, , entries, delegate, anchor] = args as [string, boolean, { item?: IntentionItem; disabled?: boolean }[], IntentionDelegate, { x: number; y: number; height?: number }], model = host.model();
		const items = id === 'codeActionWidget' && model && typeof anchor?.x === 'number' ? entries.filter(entry => entry.item?.action && !entry.disabled).map(entry => entry.item!) : []; if (!items.length) { show.apply(widgets, args as never); return; }
		void showRows(items, delegate, anchor, model!).catch(host.say);
	};
	// The service stands behind a proxy that keeps the functions once read from it; only a property put on the proxy itself comes before them.
	const kept = Object.getOwnPropertyDescriptor(widgets, 'show'); Object.defineProperty(widgets, 'show', { configurable: true, enumerable: true, writable: true, value: own });
	// While the popup is open VS Code keeps the actions it shows.
	const before = Object.getOwnPropertyDescriptor(widgets, 'isVisible'); Object.defineProperty(widgets, 'isVisible', { configurable: true, enumerable: true, get: () => open !== undefined || host.isOpen() });
	return {
		toggle(): boolean { if (!open) return false; open.togglePreview(); return true; },
		get popup() { return open; },
		dispose(): void { open?.close(); if (widgets.show === own as unknown) { if (kept) Object.defineProperty(widgets, 'show', kept); else delete (widgets as { show?: unknown }).show; } if (before) Object.defineProperty(widgets, 'isVisible', before); else delete (widgets as { isVisible?: boolean }).isVisible; },
	};
}
CommandsRegistry.registerCommand('rocketbrain.desktop.intentions.color', (accessor, text: string, language: string) => tokenizeToString(accessor.get(ILanguageService), text, language));
// END ROCKETBRAIN INTENTION POPUP
