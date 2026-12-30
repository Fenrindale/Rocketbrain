import { consoleFoldIsWhole, consoleFoldText, consoleFolding, consoleSettings, createConsoleFolder, readConsoleRules, withConsoleFold } from './rocketbrainConsoleFolds.js';
import type { ConsoleFold, ConsoleFolded } from './rocketbrainConsoleFolds.js';
import { debugAnsi, debugConsoleParts, debugFilteredLinks } from './rocketbrainDebugText.js';
import type { DebugLink } from './rocketbrainDebugText.js';
import { gitButton, gitPart, showGitAsk } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DEBUG CONSOLE
// The console of a run: the text of the program with a caret in it, its links, and what is typed at its end. The strip on the left
// has the originals' six buttons (docs/desktop-02960-debug-window.md). Lines that are folded stay on the page and are hidden, so links,
// selections and copies go on over them (docs/desktop-04980-console-folding.md).

export interface DebugConsoleElement { getId(): string; readonly value?: string; readonly severity?: number; readonly count?: number; toString(): string }
export interface DebugConsoleHost {
	readonly document: Document;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	// Typed text goes to the program; undefined when it takes none.
	input?(text: string): void;
	endInput?(): void;
	running(): boolean;
	copy(text: string): void;
	// after: how many links of the same kind stand below this one; a comparison is found by it.
	open(link: DebugLink, after?: number): void;
	// The chip after the name of an exception; the console of a test has none (orig-idea/pages-0302/run-calc.png).
	breakpoint?(type: string): void;
	scratch(text: string): void;
	search(text: string): void;
	compare(text: string): void;
	clear(): void;
	softWrap(value?: boolean): boolean;
}
// Keeps the caret inside the place for typed text while nothing is typed; a browser puts it before an empty element.
const debugBlank = '\u200b';
// The settings say how many characters are kept. A page with more lines than this is slow, however short they are.
const debugConsoleLines = 100000, debugChunkLines = 200;

// plain: the text in which links and folds are looked for; whole: what a copy takes where that is something else, as for the command line.
// starts: the folds that begin here; arrows: those that were opened and are closed by the arrow of this line.
interface DebugConsoleRow { readonly node: HTMLElement; plain: string; whole?: string; in?: ConsoleFolded<DebugConsoleRow>; starts?: DebugConsoleFold[]; arrows?: DebugConsoleFold[] }
interface DebugConsoleChunk { readonly node: HTMLElement; readonly rows: DebugConsoleRow[]; size: number }
type DebugConsoleFold = ConsoleFold<DebugConsoleRow>;

export function createDebugConsole(host: DebugConsoleHost, options: { fold: boolean; label: string; filters?: readonly RegExp[] }) {
	const { document } = host, node = gitPart(document, 'div', 'rb-dbg-console'), strip = gitPart(document, 'div', 'rb-dbg-strip'), box = gitPart(document, 'div', 'rb-dbg-scroll'), text = gitPart(document, 'div', 'rb-dbg-text');
	const typed = gitPart(document, 'span', 'rb-dbg-typed', debugBlank), clean = (value: string) => value.replaceAll(debugBlank, '');
	text.setAttribute('role', 'textbox'); text.setAttribute('aria-multiline', 'true'); text.setAttribute('aria-label', options.label); text.setAttribute('contenteditable', 'true'); text.spellcheck = false; text.tabIndex = 0;
	let consumed: { id: string; before?: string; value: string } | undefined, ansi = { classes: [] as string[] };
	// What a piece ends with and the next one goes on with: a carriage return, or the beginning of a color for each kind of text.
	let isBack = false, cut = new Map<string, string>();
	const rows = new WeakMap<Element, DebugConsoleRow>(), newRange = () => text.ownerDocument.createRange();
	let chunks: DebugConsoleChunk[] = [], count = 0, size = 0, line: DebugConsoleRow | undefined;
	let rules = consoleFolding.rules(), folder = createConsoleFolder<DebugConsoleRow>(rules);
	let paused = false, here: HTMLElement | undefined, waiting: readonly DebugConsoleElement[] | undefined, folded = options.fold;

	// The frames that can be seen; those in a fold are passed over.
	const frames = '.rb-dbg-line:not([hidden]) .rb-dbg-link[data-frame]', links = () => [...text.querySelectorAll<HTMLElement>(frames)];
	const up = gitButton(document, 'arrow-up', 'Up the Stack Trace', () => step(-1), 'rb-dbg-button'), down = gitButton(document, 'arrow-down', 'Down the Stack Trace', () => step(1), 'rb-dbg-button');
	const wrap = gitButton(document, 'word-wrap', 'Soft-Wrap', () => { host.softWrap(!host.softWrap()); refresh(); }, 'rb-dbg-button');
	const end = gitButton(document, 'fold-down', 'Scroll to End', () => { stick = true; toEnd(); }, 'rb-dbg-button'), print = gitButton(document, 'blank', 'Print…', () => undefined, 'rb-dbg-button rb-dbg-print');
	const clear = gitButton(document, 'trash', 'Clear All', () => host.clear(), 'rb-dbg-button');
	up.title += ' Ctrl+Alt+Up'; down.title += ' Ctrl+Alt+Down'; print.disabled = true;
	strip.append(up, down, wrap, end, print, clear); box.append(text); node.append(strip, box);

	let stick = true;
	const atEnd = () => box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
	const toEnd = () => { box.scrollTop = box.scrollHeight; box.scrollLeft = 0; };
	const refresh = () => {
		const any = !!text.querySelector(frames); up.disabled = down.disabled = !any;
		text.classList.toggle('rb-dbg-wrap', host.softWrap()); wrap.setAttribute('aria-pressed', String(host.softWrap()));
	};
	const step = (by: number) => {
		const all = links(); if (!all.length) return;
		const from = here ? all.indexOf(here) : -1, last = all.length - 1; let next = from < 0 ? (by > 0 ? 0 : last) : Math.max(0, Math.min(last, from + by)); here?.classList.remove('rb-dbg-link-here');
		// The last one is in a fold that was closed since: the way goes on from its place.
		if (here?.isConnected && from < 0) { const below = all.findIndex(link => here!.compareDocumentPosition(link) & 4 /* it follows */); next = by > 0 ? below < 0 ? last : below : Math.max(0, (below < 0 ? all.length : below) - 1); }
		here = all[next];
		here.classList.add('rb-dbg-link-here'); here.scrollIntoView?.({ block: 'nearest' }); here.click();
	};

	// The text, line by line. A line gets its links when it is complete.
	const newLine = () => {
		let chunk = chunks.at(-1);
		if (!chunk || chunk.rows.length >= debugChunkLines || chunk.size * 16 > rules.buffer) { chunk = { node: gitPart(document, 'div', 'rb-dbg-chunk'), rows: [], size: 0 }; chunks.push(chunk); text.append(chunk.node); }
		line = { node: gitPart(document, 'div', 'rb-dbg-line'), plain: '' }; rows.set(line.node, line); chunk.rows.push(line); chunk.node.append(line.node); count++;
	};
	const finishLine = () => {
		if (!line) return;
		if (!line.plain) line.node.append(document.createElement('br'));
		for (const link of debugFilteredLinks(line.plain, options.filters ?? []).reverse()) mark(line.node, link);
		const taken = (line.whole ?? line.plain).length + 1; chunks.at(-1)!.size += taken; size += taken;
		foldLine(line); forget();
	};
	// The oldest lines make room for new ones.
	const forget = () => {
		while (chunks.length > 1 && (size > rules.buffer || count > debugConsoleLines)) {
			const [{ node: gone, rows: old, size: taken }] = chunks.splice(0, 1), first = chunks[0].rows[0]; count -= old.length; size -= taken; gone.remove();
			// What is left of a fold has a line of its own.
			for (const fold of [first.in?.frames, first.in?.internal]) if (fold && (fold.before || fold.lines[0] !== first)) {
				const open = looks.get(fold)!.open; looks.get(fold)!.place.remove(); looks.delete(fold);
				fold.lines.splice(0, fold.lines.indexOf(first)); fold.before = undefined; lookOf(fold).open = open; drawFold(fold);
			}
			if (first.in?.frames && lookOf(first.in.frames).open) settleFold(first.in.frames);
		}
	};

	// A fold is closed at first. In its place stands how many lines it has, at the end of the line before it or on a line of its own.
	const looks = new WeakMap<DebugConsoleFold, { open: boolean; readonly mark: HTMLElement; readonly place: HTMLElement; arrow?: DebugConsoleRow }>();
	const lookOf = (fold: DebugConsoleFold) => {
		let look = looks.get(fold); if (look) return look;
		const mark = gitPart(document, 'span', 'rb-dbg-fold rb-dbg-folded'), start = fold.before ?? fold.lines[0]; mark.title = 'Click to expand'; mark.setAttribute('contenteditable', 'false'); mark.addEventListener('click', () => turnFold(fold, true));
		look = { open: false, mark, place: fold.before ? mark : gitPart(document, 'div', 'rb-dbg-line rb-dbg-closed') }; if (!fold.before) look.place.append(mark);
		looks.set(fold, look); (start.starts ??= []).push(fold); return look;
	};
	const isClosed = (fold: DebugConsoleFold | undefined): fold is DebugConsoleFold => !!fold && !lookOf(fold).open && !consoleFoldIsWhole(fold);
	const foldOver = (row: DebugConsoleRow) => isClosed(row.in?.frames) ? row.in!.frames : isClosed(row.in?.internal) ? row.in!.internal : undefined;
	const drawFold = (fold: DebugConsoleFold) => {
		const { mark, place } = lookOf(fold), start = fold.before ?? fold.lines[0], closed = isClosed(fold); mark.textContent = consoleFoldText(fold.kind, fold.lines.length);
		if (!closed) place.remove();
		else if (!place.parentNode) { const last = start.node.lastChild; if (!fold.before) start.node.before(place); else if (last?.nodeName === 'BR') last.before(place); else start.node.append(place); }
		if (fold.before) start.node.classList.toggle('rb-dbg-closed', closed); else place.hidden = isClosed(fold.within);
		drawArrow(fold);
	};
	// The arrow that closes lines again stands at the first of them that can be seen: a fold inside of them may begin with them.
	const drawArrow = (fold: DebugConsoleFold) => {
		const look = lookOf(fold), next = look.open ? fold.before ?? fold.lines.find(row => !row.node.hidden) : undefined, last = look.arrow; if (next === last) return; look.arrow = next;
		if (last) { last.arrows = last.arrows?.filter(item => item !== fold); if (!last.arrows?.length) last.node.classList.remove('rb-dbg-opened'); }
		if (next) { (next.arrows ??= []).push(fold); next.node.classList.add('rb-dbg-opened'); }
	};
	const settleFold = (fold: DebugConsoleFold) => {
		drawFold(fold); for (const row of fold.lines) row.node.hidden = !!foldOver(row);
		if (fold.kind === 'frames') for (const inner of new Set(fold.lines.map(row => row.in?.internal))) if (inner) drawFold(inner);
		drawArrow(fold); if (fold.within) drawArrow(fold.within);
	};
	// New text no longer scrolls away from lines that were opened above the end.
	const turnFold = (fold: DebugConsoleFold, open: boolean) => { lookOf(fold).open = open; settleFold(fold); refresh(); stick = atEnd(); };
	const foldLine = (row: DebugConsoleRow) => {
		const { internal, frames } = row.in = folder(row, row.plain); if (!internal && !frames) return;
		if (frames) {
			drawFold(frames);
			// Until now all of these frames were internal lines, which have no fold of their own then.
			const first = frames.lines[0].in!.internal; if (first && first !== internal && first.lines.length === frames.lines.length - 1) settleFold(first);
		}
		if (internal) drawFold(internal);
		row.node.hidden = !!foldOver(row);
	};
	const refold = () => {
		// Folds that were opened stay open when another setting was changed.
		const next = consoleFolding.rules(); if (JSON.stringify(next) === JSON.stringify(rules)) return;
		rules = next; folder = createConsoleFolder(rules);
		for (const { rows: all } of chunks) for (const row of all) {
			for (const fold of row.starts ?? []) looks.get(fold)?.place.remove();
			row.in = row.starts = row.arrows = undefined; row.node.hidden = false; row.node.classList.remove('rb-dbg-closed', 'rb-dbg-opened');
		}
		for (const { rows: all } of chunks) for (const row of all) if (row !== line) foldLine(row);
		forget(); refresh(); if (stick) toEnd();
	};
	// The arrow stands left of the line, outside of its box. Lines that were opened are closed by it again, those inside them, too.
	text.addEventListener('click', event => {
		const node = event.target as HTMLElement; if (!node.matches?.('.rb-dbg-closed, .rb-dbg-opened') || event.clientX >= node.getBoundingClientRect().left) return;
		event.preventDefault();
		if (node.classList.contains('rb-dbg-closed')) node.querySelector<HTMLElement>(':scope > .rb-dbg-folded')?.click();
		else for (const fold of rows.get(node)?.arrows ?? []) turnFold(fold, false);
	});
	// Puts what a link covers into an element of its own.
	const mark = (target: HTMLElement, link: DebugLink) => {
		const pieces: { node: Text; from: number }[] = []; let from = 0;
		const walk = (parent: Node) => { for (const child of Array.from(parent.childNodes)) { if (child.nodeType === 3) { pieces.push({ node: child as Text, from }); from += child.textContent!.length; } else walk(child); } };
		walk(target);
		const inside = pieces.filter(piece => piece.from < link.to && piece.from + piece.node.textContent!.length > link.from);
		for (const [index, piece] of inside.entries()) {
			const value = piece.node.textContent!, start = Math.max(0, link.from - piece.from), stop = Math.min(value.length, link.to - piece.from), part = gitPart(document, 'span', 'rb-dbg-link', value.slice(start, stop));
			part.dataset.kind = link.kind; if (link.kind === 'frame') part.dataset.frame = `${link.type}:${link.line}`;
			if (link.kind === 'frame' && /^(?:javax?|jdk|sun|com\.sun)\./u.test(link.type ?? '')) part.classList.add('rb-dbg-library');
			part.addEventListener('click', event => { event.preventDefault(); if (link.kind === 'frame') here = part; if (link.kind === 'exception') return; const alike = [...text.querySelectorAll(`.rb-dbg-link[data-kind="${link.kind}"]`)]; host.open(link, alike.length - 1 - alike.indexOf(part)); });
			piece.node.replaceWith(...value.slice(0, start) ? [document.createTextNode(value.slice(0, start))] : [], part, ...value.slice(stop) ? [document.createTextNode(value.slice(stop))] : []);
			if (link.kind === 'exception' && index === inside.length - 1 && host.breakpoint) {
				const button = gitPart(document, 'button', 'rb-dbg-chip', 'Create breakpoint'); button.type = 'button'; button.setAttribute('contenteditable', 'false'); button.addEventListener('click', () => host.breakpoint?.(link.type!)); part.after(button);
			}
		}
	};
	const write = (given: string, look: string) => {
		let value = (cut.get(look) ?? '') + given; const rest = /\u001b(?:\[[\d;?]*|\][^\u0007\u001b]{0,1000}\u001b?)?$/u.exec(value)?.[0] ?? ''; cut.set(look, rest); if (rest) value = value.slice(0, -rest.length);
		// Of a text that is longer than the console the end is kept, and it is folded as if nothing had stood before it.
		if (value.length > rules.buffer) value = value.slice(-rules.buffer);
		for (const part of debugConsoleParts(value)) {
			if (part.kind === 'command' && folded) {
				// Only the program of the command line is shown until it is clicked.
				const program = /^"[^"]*"|^\S+/u.exec(part.text)?.[0].replaceAll('"', '') ?? part.text, fold = gitPart(document, 'span', 'rb-dbg-fold', `${program} ...`), full = part.text;
				if (!line) newLine();
				fold.dataset.text = full; fold.title = 'Click to expand'; fold.addEventListener('click', () => { folded = false; fold.replaceWith(document.createTextNode(full)); });
				line!.node.append(fold); line!.whole = (line!.whole ?? line!.plain) + full; line!.plain += ' '.repeat(fold.textContent!.length); continue;
			}
			for (const piece of debugAnsi(part.text, ansi)) {
				const rows = piece.text.replaceAll('\r\n', '\n').split('\n');
				for (const [index, row] of rows.entries()) {
					if (index) { if (!line) newLine(); finishLine(); newLine(); isBack = false; }
					// A carriage return writes the line again, as soon as something follows it in this line.
					const said = row.replace(/\r+$/u, ''), back = said.lastIndexOf('\r'), shown = said.slice(back + 1);
					if (shown && (isBack || back >= 0) && line) { line.node.replaceChildren(); line.plain = ''; line.whole = undefined; }
					if (shown) isBack = false; if (said !== row) isBack = true;
					if (!shown) continue;
					if (!line) newLine();
					const classes = [look, part.kind === 'input' ? 'rb-dbg-input' : '', ...piece.classes.map(name => `rb-dbg-${name}`)].filter(Boolean).join(' ');
					line!.node.append(classes ? gitPart(document, 'span', classes, shown) : document.createTextNode(shown));
					if (part.kind === 'command' || line!.whole !== undefined) line!.whole = (line!.whole ?? line!.plain) + shown;
					line!.plain += part.kind === 'command' ? ' '.repeat(shown.length) : shown; // Nothing in the command line is a link.
				}
			}
		}
	};
	const reset = () => { text.replaceChildren(); chunks = []; line = here = undefined; count = size = 0; folder = createConsoleFolder(rules); ansi = { classes: [] }; consumed = undefined; isBack = false; cut = new Map(); };
	const place = () => { if (!host.input || !host.running()) { typed.remove(); typed.textContent = debugBlank; if (!line) newLine(); return; } if (!line) newLine(); line!.node.append(typed); };
	// The console keeps its text in pieces; an unfinished line comes back as a longer piece.
	const sync = (elements: readonly DebugConsoleElement[]) => {
		if (paused) { waiting = elements; return; }
		const bottom = stick; typed.remove();
		let from = 0;
		if (!elements.length) reset();
		else if (consumed) {
			const last = consumed; let found = -1;
			for (let index = elements.length - 1; index >= 0 && found < 0; index--) if (elements[index].getId() === last.id) found = index;
			if (found >= 0) from = found + 1;
			else {
				const previous = last.before === undefined ? -1 : elements.findIndex(item => item.getId() === last.before), longer = elements[previous + 1];
				if ((last.before === undefined || previous >= 0) && longer?.value?.startsWith(last.value)) { write(longer.value.slice(last.value.length), look(longer)); from = previous + 2; } else reset();
			}
		}
		for (const item of elements.slice(from)) write(value(item), look(item));
		const item = elements.at(-1); consumed = item ? { id: item.getId(), before: elements.at(-2)?.getId(), value: item.value ?? '' } : undefined;
		place(); refresh(); if (bottom) toEnd();
	};
	const value = (item: DebugConsoleElement) => item.value === undefined ? `${item}\n` : (item.count ?? 1) > 1 ? item.value.repeat(item.count!) : item.value;
	const look = (item: DebugConsoleElement) => item.severity === 3 ? 'rb-dbg-err' : '';

	// Whatever is typed goes to the end of the text, also from an input method.
	const selection = () => (text.ownerDocument.getSelection?.() ?? null), chosen = () => { const now = selection(); return now?.rangeCount && !now.isCollapsed && text.contains(now.anchorNode) ? textIn(now.getRangeAt(0)) : ''; };
	const textIn = (range: Range) => {
		const touched = new Map<DebugConsoleFold, boolean>(), taken = chunks.flatMap(({ node, rows: all }) => range.intersectsNode(node) ? all : []).filter(row => {
			const fold = foldOver(row); if (!fold) return range.intersectsNode(row.node);
			// A closed fold is copied whole when the selection takes something of what stands for it.
			if (!touched.has(fold)) { const mark = newRange(); mark.selectNodeContents(lookOf(fold).mark); touched.set(fold, range.compareBoundaryPoints(range.START_TO_END, mark) > 0 && range.compareBoundaryPoints(range.END_TO_START, mark) < 0); }
			return touched.get(fold);
		});
		return taken.map((row, index) => {
			if (row !== line && (row.node.hidden || index && index < taken.length - 1)) return row.whole ?? row.plain;
			const part = newRange(); part.selectNodeContents(row.node);
			if (range.compareBoundaryPoints(range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
			if (range.compareBoundaryPoints(range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
			const copy = part.cloneContents(); for (const item of copy.querySelectorAll<HTMLElement>('.rb-dbg-chip, .rb-dbg-fold')) item.replaceWith(item.dataset.text ?? '');
			return clean(copy.textContent ?? '');
		}).join('\n');
	};
	const allText = () => { const range = newRange(); range.selectNodeContents(text); return textIn(range); };
	text.addEventListener('copy', event => { const said = chosen(); if (!said || !event.clipboardData) return; event.clipboardData.setData('text/plain', said); event.preventDefault(); });
	const inTyped = () => { const now = selection(); return !!now?.anchorNode && typed.contains(now.anchorNode) && typed.contains(now.focusNode); };
	const caretToEnd = () => { const now = selection(); if (!now || !typed.isConnected) return; now.selectAllChildren(typed); now.collapseToEnd(); };
	const send = () => { const said = clean(typed.textContent ?? ''); typed.textContent = debugBlank; caretToEnd(); stick = true; host.input?.(`${said}\n`); };
	text.addEventListener('keydown', event => {
		if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'd') { event.preventDefault(); if (typed.isConnected) { if (clean(typed.textContent ?? '')) send(); host.endInput?.(); } return; }
		if (event.ctrlKey && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); event.stopPropagation(); step(event.key === 'ArrowUp' ? -1 : 1); return; }
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); if (typed.isConnected) send(); return; }
		if (event.key.length === 1 || event.key === 'Process' || event.key === 'Backspace') { event.stopPropagation(); if (!typed.isConnected) { if (event.key.length === 1) event.preventDefault(); } else if (!inTyped()) caretToEnd(); }
	});
	text.addEventListener('beforeinput', event => {
		const { inputType, data } = event as InputEvent;
		if (inputType === 'insertFromPaste' && typed.isConnected) {
			event.preventDefault(); const pasted = (event as InputEvent).dataTransfer?.getData('text/plain') ?? data ?? '', rows = pasted.replaceAll('\r\n', '\n').split('\n');
			for (const [index, row] of rows.entries()) { typed.textContent += row; if (index < rows.length - 1) send(); } caretToEnd(); return;
		}
		if (!inTyped() || !typed.isConnected || inputType === 'insertParagraph' || inputType === 'insertLineBreak' || inputType === 'deleteContentBackward' && !clean(typed.textContent ?? '')) event.preventDefault();
	});
	text.addEventListener('input', () => { if (typed.isConnected && !typed.textContent) { typed.textContent = debugBlank; caretToEnd(); } });
	text.addEventListener('drop', event => event.preventDefault());
	box.addEventListener('scroll', () => { stick = atEnd(); });
	box.addEventListener('mousedown', event => { if (event.target === box) { event.preventDefault(); text.focus(); caretToEnd(); } });
	text.addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation();
		// The selection is offered, or else the line below the pointer.
		const said = chosen(), like = (said || (rows.get((event.target as Element).closest?.('.rb-dbg-line') ?? text)?.plain ?? '')).trim(), ask = like.includes('\n') ? undefined : consoleFolding.ask;
		host.menu({ x: event.clientX, y: event.clientY }, 'Console', [
			...said ? [{ title: 'Copy', key: 'Ctrl+C', run: () => host.copy(said) }, '-' as const, { title: 'Create Scratch File', key: 'Ctrl+Alt+Shift+Insert', run: () => host.scratch(said) }, { title: 'Compare with Clipboard', run: () => host.compare(said) },
				{ title: 'Search with Google', run: () => host.search(said) }] : [{ title: 'Compare with Clipboard', run: () => host.compare(allText()) }],
			{ title: 'Fold Lines Like This', ...like && ask && { run: () => ask(like) } }, ...host.running() ? [{ title: 'Pause Output', checked: paused, run: () => pause(!paused) }] : [], '-', { title: 'Clear All', run: () => host.clear() }]);
	});
	const pause = (value: boolean) => { paused = value; if (!paused && waiting) { const elements = waiting; waiting = undefined; sync(elements); } };
	refresh();
	const made = {
		node, sync, refresh, refold,
		// The end of the program takes away what can be typed and goes on with what was held back.
		ended() { if (paused) pause(false); place(); refresh(); },
		focus() { text.focus(); caretToEnd(); },
		shown() { if (stick) toEnd(); },
		get text() { return allText(); },
	};
	consoleFolding.hear(made); return made;
}
export type DebugConsole = ReturnType<typeof createDebugConsole>;

/** From now on the consoles fold by the settings, and Fold Lines Like This adds to their list. */
export function connectConsoleFolds(host: GitDialogHost, workbench: { mode(): 'java' | 'database'; setting(key: string): unknown; change(key: string, value: unknown): void }): () => void {
	const rules = () => readConsoleRules(workbench.mode(), key => workbench.setting(key));
	return consoleFolding.connect({ rules, ask: text => void showGitAsk(host, { title: 'Fold Lines Like This', caption: 'Fold console lines that contain:', width: 480, needed: true, value: text }).then(added => {
		const { fold } = rules(), next = withConsoleFold(fold, added ?? ''); if (next !== fold) workbench.change(consoleSettings.fold[workbench.mode()], next);
	}) });
}
// END ROCKETBRAIN DEBUG CONSOLE
