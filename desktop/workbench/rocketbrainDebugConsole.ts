import { debugAnsi, debugConsoleParts, debugLinks } from './rocketbrainDebugText.js';
import type { DebugLink } from './rocketbrainDebugText.js';
import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DEBUG CONSOLE
// The console of a run: the text of the program with a caret in it, its links, and what is typed at its end. The strip on the left
// has the originals' six buttons (docs/desktop-02960-debug-window.md).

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
const debugConsoleLines = 10000, debugChunkLines = 200;

export function createDebugConsole(host: DebugConsoleHost, options: { fold: boolean; label: string }) {
	const { document } = host, node = gitPart(document, 'div', 'rb-dbg-console'), strip = gitPart(document, 'div', 'rb-dbg-strip'), box = gitPart(document, 'div', 'rb-dbg-scroll'), text = gitPart(document, 'div', 'rb-dbg-text');
	const typed = gitPart(document, 'span', 'rb-dbg-typed', debugBlank), clean = (value: string) => value.replaceAll(debugBlank, '');
	text.setAttribute('role', 'textbox'); text.setAttribute('aria-multiline', 'true'); text.setAttribute('aria-label', options.label); text.setAttribute('contenteditable', 'true'); text.spellcheck = false; text.tabIndex = 0;
	let consumed: { id: string; before?: string; value: string } | undefined, count = 0, chunk: HTMLElement | undefined, line: HTMLElement | undefined, plain = '', ansi = { classes: [] as string[] };
	let paused = false, at = -1, waiting: readonly DebugConsoleElement[] | undefined, folded = options.fold;

	const links = () => [...text.querySelectorAll<HTMLElement>('.rb-dbg-link[data-frame]')];
	const up = gitButton(document, 'arrow-up', 'Up the Stack Trace', () => step(-1), 'rb-dbg-button'), down = gitButton(document, 'arrow-down', 'Down the Stack Trace', () => step(1), 'rb-dbg-button');
	const wrap = gitButton(document, 'word-wrap', 'Soft-Wrap', () => { host.softWrap(!host.softWrap()); refresh(); }, 'rb-dbg-button');
	const end = gitButton(document, 'fold-down', 'Scroll to End', () => { stick = true; toEnd(); }, 'rb-dbg-button'), print = gitButton(document, 'blank', 'Print…', () => undefined, 'rb-dbg-button rb-dbg-print');
	const clear = gitButton(document, 'trash', 'Clear All', () => host.clear(), 'rb-dbg-button');
	up.title += ' Ctrl+Alt+Up'; down.title += ' Ctrl+Alt+Down'; print.disabled = true;
	strip.append(up, down, wrap, end, print, clear); box.append(text); node.append(strip, box);

	let stick = true;
	const toEnd = () => { box.scrollTop = box.scrollHeight; box.scrollLeft = 0; };
	const refresh = () => {
		const any = !!text.querySelector('.rb-dbg-link[data-frame]'); up.disabled = down.disabled = !any;
		text.classList.toggle('rb-dbg-wrap', host.softWrap()); wrap.setAttribute('aria-pressed', String(host.softWrap()));
	};
	const step = (by: number) => {
		const all = links(); if (!all.length) return;
		at = at < 0 ? (by > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, at + by));
		for (const [index, item] of all.entries()) item.classList.toggle('rb-dbg-link-here', index === at);
		all[at].scrollIntoView?.({ block: 'nearest' }); all[at].click();
	};

	// The text, line by line. A line gets its links when it is complete.
	const newLine = () => {
		if (!chunk || chunk.childElementCount >= debugChunkLines) { chunk = gitPart(document, 'div', 'rb-dbg-chunk'); text.append(chunk); }
		line = gitPart(document, 'div', 'rb-dbg-line'); chunk.append(line); plain = ''; count++;
		while (count > debugConsoleLines && text.childElementCount > 1) { const first = text.firstElementChild as HTMLElement; count -= first.childElementCount; first.remove(); }
	};
	const finishLine = () => {
		if (!line) return;
		if (!plain) line.append(document.createElement('br'));
		for (const link of debugLinks(plain).reverse()) mark(line, link);
	};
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
			part.addEventListener('click', event => { event.preventDefault(); if (link.kind === 'frame') { at = links().indexOf(part); } if (link.kind === 'exception') return; const alike = [...text.querySelectorAll(`.rb-dbg-link[data-kind="${link.kind}"]`)]; host.open(link, alike.length - 1 - alike.indexOf(part)); });
			piece.node.replaceWith(...value.slice(0, start) ? [document.createTextNode(value.slice(0, start))] : [], part, ...value.slice(stop) ? [document.createTextNode(value.slice(stop))] : []);
			if (link.kind === 'exception' && index === inside.length - 1 && host.breakpoint) {
				const button = gitPart(document, 'button', 'rb-dbg-chip', 'Create breakpoint'); button.type = 'button'; button.setAttribute('contenteditable', 'false'); button.addEventListener('click', () => host.breakpoint?.(link.type!)); part.after(button);
			}
		}
	};
	const write = (value: string, look: string) => {
		for (const part of debugConsoleParts(value)) {
			if (part.kind === 'command' && folded) {
				// Only the program of the command line is shown until it is clicked.
				const program = /^"[^"]*"|^\S+/u.exec(part.text)?.[0].replaceAll('"', '') ?? part.text, fold = gitPart(document, 'span', 'rb-dbg-fold', `${program} ...`), full = part.text;
				if (!line) newLine();
				fold.title = 'Click to expand'; fold.addEventListener('click', () => { folded = false; fold.replaceWith(document.createTextNode(full)); });
				line!.append(fold); plain += ' '.repeat(fold.textContent!.length); continue;
			}
			for (const piece of debugAnsi(part.text, ansi)) {
				const rows = piece.text.replaceAll('\r\n', '\n').split('\n');
				for (const [index, row] of rows.entries()) {
					if (index) { if (!line) newLine(); finishLine(); newLine(); }
					// A carriage return writes the line again.
					const back = row.lastIndexOf('\r'), shown = back < 0 ? row : row.slice(back + 1);
					if (back >= 0 && shown) { line?.replaceChildren(); plain = ''; }
					if (!shown) continue;
					if (!line) newLine();
					const classes = [look, part.kind === 'input' ? 'rb-dbg-input' : '', ...piece.classes.map(name => `rb-dbg-${name}`)].filter(Boolean).join(' ');
					line!.append(classes ? gitPart(document, 'span', classes, shown) : document.createTextNode(shown)); plain += part.kind === 'command' ? ' '.repeat(shown.length) : shown; // Nothing in the command line is a link.
				}
			}
		}
	};
	const reset = () => { text.replaceChildren(); chunk = line = undefined; plain = ''; count = 0; at = -1; ansi = { classes: [] }; consumed = undefined; };
	const place = () => { if (!host.input || !host.running()) { typed.remove(); typed.textContent = debugBlank; if (!line) newLine(); return; } if (!line) newLine(); line!.append(typed); };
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
	const selection = () => (document.getSelection?.() ?? null), chosen = () => { const now = selection(); return now && !now.isCollapsed && text.contains(now.anchorNode) ? clean(now.toString()) : ''; };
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
	box.addEventListener('scroll', () => { stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 4; });
	box.addEventListener('mousedown', event => { if (event.target === box) { event.preventDefault(); text.focus(); caretToEnd(); } });
	text.addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation();
		const said = chosen(); host.menu({ x: event.clientX, y: event.clientY }, 'Console', [
			...said ? [{ title: 'Copy', key: 'Ctrl+C', run: () => host.copy(said) }, '-' as const, { title: 'Create Scratch File', key: 'Ctrl+Alt+Shift+Insert', run: () => host.scratch(said) }, { title: 'Compare with Clipboard', run: () => host.compare(said) },
				{ title: 'Search with Google', run: () => host.search(said) }] : [{ title: 'Compare with Clipboard', run: () => host.compare(clean(text.innerText)) }],
			{ title: 'Fold Lines Like This' }, ...host.running() ? [{ title: 'Pause Output', checked: paused, run: () => pause(!paused) }] : [], '-', { title: 'Clear All', run: () => host.clear() }]);
	});
	const pause = (value: boolean) => { paused = value; if (!paused && waiting) { const elements = waiting; waiting = undefined; sync(elements); } };
	refresh();
	return {
		node, sync, refresh,
		// The end of the program takes away what can be typed and goes on with what was held back.
		ended() { if (paused) pause(false); place(); refresh(); },
		focus() { text.focus(); caretToEnd(); },
		shown() { if (stick) toEnd(); },
		get text() { return clean(text.innerText); },
	};
}
export type DebugConsole = ReturnType<typeof createDebugConsole>;
// END ROCKETBRAIN DEBUG CONSOLE
