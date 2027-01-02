import { elementDocument, endWithFocus, speedSearchRanges } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT DIALOGS
// The tree and the dialogs of the Git tool window and of the Branches popup, laid out as IntelliJ IDEA and DataGrip 2026.3 show
// them (docs/desktop-02950-git-window.md). They only ask; rocketbrainGitWindow.ts runs what was chosen.

export interface GitDialogHost {
	readonly root: HTMLElement;
	/** Where a dialog hangs that must not stand in the root. */
	readonly layer?: HTMLElement;
	closeDialog: (() => void) | undefined;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	pickFile(file: string): Promise<string | undefined>;
	pickFolder(folder: string): Promise<string | undefined>;
	// Where the focus goes when the dialog closes; what had it before when this is missing.
	focusBack?(previous: HTMLElement | null): void;
}
export interface GitFile { status: string; path: string; previous?: string; merged?: boolean }
export interface GitTreeRow {
	key: string; text: string; icon?: string; color?: string; file?: string; detail?: string; right?: string;
	parts?: { text: string; color: string }[]; arrow?: boolean; gap?: boolean; rows?: GitTreeRow[]; data?: unknown;
	// The text in parts of their own look, and a class of the row.
	pieces?: readonly { text: string; className?: string; color?: string }[]; className?: string;
	/** Who can see a class or a member: a small sign behind the icon. */
	badge?: string;
	/** False for a row without a box in a tree with boxes. */
	check?: boolean;
	/** Only some of the rows below it are on. */
	isMixed?: boolean;
	/** A link after the text, as Resolve after Merge Conflicts in the Commit tool window. */
	link?: { readonly text: string; run(): void };
	/** What stands at the right end, as the keys of an action. */
	end?(): HTMLElement;
}
export const gitPart = <K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
	const element = elementDocument(document).createElement(tag);
	if (className) element.className = className;
	if (text) element.textContent = text;
	return element;
};
export const gitButton = (document: Document, icon: string, label: string, run: (button: HTMLButtonElement) => void, className = '') => {
	const button = gitPart(document, 'button', `rb-gitw-tool codicon codicon-${icon}${className ? ' ' + className : ''}`);
	button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
	button.addEventListener('click', () => run(button));
	return button;
};
// The buttons of a side bar that don't fit go into a menu behind a last button.
export function gitFoldBar(document: Document, bar: HTMLElement, menu: (point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]) => void) {
	const isRow = (item: Element): item is HTMLButtonElement => item !== more && item.tagName === 'BUTTON' && !(item as HTMLElement).hidden;
	const more: HTMLButtonElement = gitButton(document, 'chevron-right', 'Show More', button => {
		const at = button.getBoundingClientRect(), items = [...bar.children].filter(isRow).filter(item => item.classList.contains('rb-gitw-folded'));
		menu({ x: at.right + 2, y: at.top }, 'Show More', items.map(item => ({ title: item.title, ...item.hasAttribute('aria-pressed') ? { checked: item.getAttribute('aria-pressed') === 'true' } : {}, ...item.disabled ? {} : { run: () => item.click() } })));
	});
	more.hidden = true; bar.append(more);
	const fit = () => {
		const items = [...bar.children].filter((item): item is HTMLElement => item !== more); for (const item of items) item.classList.remove('rb-gitw-folded');
		more.hidden = true; if (!bar.clientHeight || bar.scrollHeight <= bar.clientHeight + 1) return; more.hidden = false;
		const end = bar.getBoundingClientRect().bottom - more.offsetHeight - 2; let isOver = false; for (const item of items) { isOver ||= item.getBoundingClientRect().bottom > end; if (isOver) item.classList.add('rb-gitw-folded'); }
	};
	const Observer = (document.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver, watcher = Observer ? new Observer(fit) : undefined; watcher?.observe(bar);
	return { fit, dispose: () => watcher?.disconnect() };
}
// The classes the file icon theme reads, as Code OSS builds them for its own labels: the name and every run of its extensions as they
// are, and the language of the file. The themes draw many files by their language only, Java files among them; without a language
// service here the language comes from the extension or the name, as Code OSS's languages register them.
const gitFileLanguages: Record<string, string> = { java: 'java', kt: 'kotlin', kts: 'kotlin', groovy: 'groovy', gradle: 'groovy', scala: 'scala', sql: 'sql',
	dsql: 'sql', ddl: 'sql', fnc: 'sql', pck: 'sql', pkb: 'sql', pks: 'sql', pls: 'sql', prc: 'sql', tpb: 'sql', tps: 'sql', trg: 'sql', vw: 'sql',
	xml: 'xml', xsd: 'xml', xsl: 'xml', svg: 'xml', json: 'json', jsonc: 'jsonc', md: 'markdown', js: 'javascript', mjs: 'javascript', cjs: 'javascript',
	ts: 'typescript', mts: 'typescript', cts: 'typescript', jsx: 'javascriptreact', tsx: 'typescriptreact', html: 'html', htm: 'html', css: 'css', scss: 'scss',
	less: 'less', properties: 'properties', yml: 'yaml', yaml: 'yaml', py: 'python', sh: 'shellscript', bash: 'shellscript', bat: 'bat', cmd: 'bat',
	ps1: 'powershell', txt: 'plaintext', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', php: 'php', rb: 'ruby', swift: 'swift',
	ini: 'ini', http: 'rocketbrain-http', rest: 'rocketbrain-http', sbt: 'scala', jpql: 'rocketbrain-jpql', hql: 'rocketbrain-jpql', vue: 'vue',
	'duckdb.sql': 'duckdb-sql', 'sqlite.sql': 'rocketbrain-sqlite', 'jdbc.sql': 'rocketbrain-jdbc' };
const gitNameLanguages: Record<string, string> = { dockerfile: 'dockerfile', makefile: 'makefile', '.gitignore': 'ignore', 'pom.xml': 'xml' };
export function gitFileIcon(name: string): string {
	const clean = name.toLowerCase().replace(/\s/g, '/'), parts = clean.split('.');
	const language = gitNameLanguages[clean] ?? (parts.length > 2 ? gitFileLanguages[parts.slice(-2).join('.')] : undefined) ?? (parts.length > 1 ? gitFileLanguages[parts.at(-1)!] : undefined);
	return ['monaco-icon-label', 'file-icon', `${clean}-name-file-icon`, 'name-file-icon',
		...clean.length <= 255 ? parts.slice(1).map((_, index) => `${parts.slice(index + 1).join('.')}-ext-file-icon`) : [], 'ext-file-icon',
		...language ? [`${language}-lang-file-icon`] : []].join(' ');
}
export const gitShortId = (id: string) => /^[0-9a-f]{40,64}$/.test(id) ? id.slice(0, 8) : id;
export const gitCount = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;

// Speed Search: a letter or Ctrl+F in a tree opens a box over its top left corner, as in IntelliJ IDEA and DataGrip. The tree keeps the
// focus, the next row with the text is chosen, Down and Up go on from there. Escape, Enter or leaving the tree closes the box.
const treeSearches = new WeakMap<Element, () => void>();
/** Opens the search of the tree that a tool window holds, if it is one of these. */
export function openTreeSearch(host: Element | null | undefined): boolean {
	const document = host?.ownerDocument, active = document?.activeElement, node = active && host!.contains(active) && active.closest('.rb-gitw-tree') || host?.querySelector('.rb-gitw-tree');
	const open = node && treeSearches.get(node); if (!open) return false;
	open(); return true;
}
function createTreeSearch(node: HTMLElement, rows: () => readonly { key: string; text: string }[], lead: () => string, choose: (key: string) => void) {
	const document = node.ownerDocument, name = 'rb-problems-speed-search';
	let box: HTMLElement | undefined, input: HTMLElement | undefined, text = '';
	const view = () => node.ownerDocument.defaultView as unknown as { CSS?: { highlights?: Map<string, unknown> }; Highlight?: new (...ranges: Range[]) => unknown } | null;
	const fits = (row: { text: string }) => !!text && !!speedSearchRanges(row.text, text);
	const mark = () => {
		if (!box) return; box.classList.toggle('rb-no-match', !!text && !rows().some(fits));
		const marks = view()?.CSS?.highlights, Highlight = view()?.Highlight; if (!marks || !Highlight) return;
		const ranges: Range[] = [];
		for (const row of text ? node.querySelectorAll('.rb-gitw-text') : []) {
			const walker = document.createTreeWalker(row, 4 /* Text */);
			for (let part = walker.nextNode(); part; part = walker.nextNode()) { const found = speedSearchRanges(part.textContent!, text); if (!found) continue; for (const [from, to] of found) { const range = document.createRange(); range.setStart(part, from); range.setEnd(part, to); ranges.push(range); } break; }
		}
		if (ranges.length) marks.set(name, new Highlight(...ranges)); else marks.delete(name);
	};
	const go = (step: 0 | 1 | -1) => {
		const list = rows(), at = Math.max(0, list.findIndex(row => row.key === lead()));
		for (let offset = step ? 1 : 0; offset <= list.length; offset++) { const row = list[(at + (step < 0 ? -offset : offset) + list.length * 2) % list.length]; if (row && fits(row)) { if (row.key !== lead()) choose(row.key); break; } }
		mark();
	};
	const close = () => { box?.remove(); box = input = undefined; text = ''; view()?.CSS?.highlights?.delete(name); };
	const open = (letter = '') => {
		if (!box) {
			box = gitPart(document, 'div', name); input = gitPart(document, 'span', `${name}-text`); box.setAttribute('role', 'search'); input.setAttribute('role', 'textbox'); input.setAttribute('aria-label', 'Search for');
			box.append(gitPart(document, 'span', 'codicon codicon-search'), input); node.after(box);
			// Placed with fixed coordinates; an ancestor that is moved itself, such as a dialog, is taken off again.
			const from = node.getBoundingClientRect(); box.style.left = `${from.left}px`; box.style.top = `${Math.max(0, from.top - 30)}px`;
			const now = box.getBoundingClientRect(); box.style.left = `${2 * from.left - now.left}px`; box.style.top = `${2 * Math.max(0, from.top - 30) - now.top}px`;
		}
		text += letter; input!.textContent = text; go(0);
	};
	treeSearches.set(node, () => { node.focus(); open(); });
	node.addEventListener('focusout', event => { if (box && !node.contains(event.relatedTarget as Node | null)) close(); });
	return {
		mark, get open() { return !!box; },
		key(event: KeyboardEvent) {
			if (event.isComposing || event.metaKey || event.altKey) return false;
			if (event.ctrlKey) { if (event.code !== 'KeyF' || event.shiftKey) return false; open(); }
			else if (event.key.length === 1 && (box || event.key !== ' ')) open(event.key);
			else if (!box) return false;
			else if (event.key === 'Backspace') { text = text.slice(0, -1); input!.textContent = text; mark(); }
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') go(event.key === 'ArrowDown' ? 1 : -1);
			else if (event.key === 'Escape') close();
			else { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) close(); return false; }
			return true;
		},
	};
}

// The tab that the menu of a tool window's tab was opened on. A right click leaves the chosen tab as it is.
export function createTabAim<T>(document: Document) {
	let aimed: T | undefined;
	const clear = (event: Event) => { if (event.type === 'keydown' ? (event as KeyboardEvent).key === 'Escape' : !(event.target as HTMLElement | null)?.closest?.('.rb-tool-window-context-menu')) aimed = undefined; };
	for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, clear, true);
	const at = (tabs: readonly T[], active: T | undefined) => aimed !== undefined && tabs.includes(aimed) ? aimed : active;
	return {
		at, watch(item: HTMLElement, tab: T) { item.addEventListener('mousedown', event => { if (event.button === 2) aimed = tab; }); },
		// For a chosen row: the next command, such as one from a key, is about the chosen tab again.
		take(tabs: readonly T[], active: T | undefined) { const tab = at(tabs, active); aimed = undefined; return tab; },
		dispose() { for (const type of ['pointerdown', 'keydown']) document.removeEventListener(type, clear, true); },
	};
}

// A tree of rows: branches, changed files, paths of the filter.
const gitBadges: Record<string, string> = { public: 'unlock', protected: 'key', private: 'lock', package: 'circle-small' };
/** The rows without rows below them, in the order of the tree; closed rows count too. */
export function gitTreeLeaves(rows: readonly GitTreeRow[]): GitTreeRow[] { return rows.flatMap(row => row.rows ? gitTreeLeaves(row.rows) : [row]); }
/**
 * What to ask for a comparison that goes through several files (Compare Next File, Alt+Shift+Right, and Compare Previous File, Alt+Shift+Left): the
 * first chosen file, with the chosen ones behind it, or with every file of the list when one is chosen. each: several are chosen, so that a program
 * of External Diff Tools starts for each of them.
 */
export function gitThrough<T>(chosen: readonly T[], all: readonly T[], ask: (file: T) => object): object | undefined {
	const first = chosen[0] ?? all[0]; if (first === undefined) return undefined;
	const list = chosen.length > 1 ? chosen : all, at = list.indexOf(first), from = Math.max(0, at - 500), among = list.slice(from, at + 500).map(ask);
	return { ...ask(first), ...at >= 0 && among.length > 1 ? { among, at: at - from, ...chosen.length > 1 ? { each: true } : {} } : {} };
}
export function createGitTree(document: Document, options: {
	label: string; many?: boolean; checks?: boolean; closed?: Set<string>; empty?: string;
	select?(rows: GitTreeRow[], user: boolean): void; open?(row: GitTreeRow): void; check?(row?: GitTreeRow): void;
	menu?(rows: GitTreeRow[], point: { x: number; y: number }): void; key?(event: KeyboardEvent, rows: GitTreeRow[]): boolean;
	load?(row: GitTreeRow): Promise<GitTreeRow[] | undefined>;
	// A row with known rows below it was opened.
	opened?(row: GitTreeRow): void;
	// A double click opens every row, not only one without rows below it.
	openAny?: boolean;
	// A right click beside the rows gives the menu of the chosen ones.
	menuBeside?: boolean;
	// What the chosen rows are when the mouse drags them: the words beside the pointer, and what a drop on a row of the first level, or on
	// one below it, does. Rows that take nothing give undefined.
	drag?(rows: GitTreeRow[]): { text: string; onto(top: GitTreeRow): (() => void) | undefined } | undefined;
}) {
	const node = gitPart(document, 'div', 'rb-gitw-tree show-file-icons');
	node.tabIndex = 0; node.setAttribute('role', 'tree'); node.setAttribute('aria-label', options.label);
	if (options.many) node.setAttribute('aria-multiselectable', 'true');
	const closed = options.closed ?? new Set<string>(), checked = new Set<string>();
	let rows: GitTreeRow[] = [], shown: { row: GitTreeRow; level: number; parent?: GitTreeRow }[] = [], chosen = new Set<string>(), lead = '', anchor = '';
	const picked = () => shown.filter(item => chosen.has(item.row.key)).map(item => item.row);
	const tell = (user: boolean) => options.select?.(picked(), user);
	const search = createTreeSearch(node, () => shown.map(item => item.row), () => lead, key => pick(key));
	let editing: HTMLInputElement | undefined;
	const draw = () => {
		// Rows that come while a name is edited are drawn when it is done.
		if (editing) return;
		shown = [];
		const walk = (list: GitTreeRow[], level: number, parent?: GitTreeRow) => {
			for (const row of list) { shown.push({ row, level, parent }); if (row.rows && !closed.has(row.key)) walk(row.rows, level + 1, row); }
		};
		walk(rows, 0);
		const visible = new Set(shown.map(item => item.row.key));
		for (const key of chosen) if (!visible.has(key)) chosen.delete(key);
		const top = node.scrollTop;
		node.replaceChildren(...shown.map(({ row, level }) => {
			const line = gitPart(document, 'div', `rb-gitw-row${row.gap ? ' rb-gitw-gap' : ''}${row.className ? ' ' + row.className : ''}`);
			line.dataset.key = row.key; line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(level + 1));
			line.setAttribute('aria-selected', String(chosen.has(row.key))); line.style.paddingLeft = `${6 + 19 * level}px`;
			const twisty = gitPart(document, 'span', 'rb-gitw-twisty');
			if (row.rows) { twisty.classList.add('codicon', closed.has(row.key) ? 'codicon-chevron-right' : 'codicon-chevron-down'); line.setAttribute('aria-expanded', String(!closed.has(row.key))); }
			line.append(twisty);
			if (options.checks && row.check !== false) {
				const box = gitPart(document, 'input', 'rb-gitw-check');
				box.type = 'checkbox'; box.tabIndex = -1; box.checked = checked.has(row.key); box.indeterminate = row.isMixed === true; box.setAttribute('aria-label', row.text);
				box.addEventListener('change', () => { if (box.checked) checked.add(row.key); else checked.delete(row.key); options.check?.(row); });
				line.append(box);
			}
			if (row.icon) { const icon = gitPart(document, 'span', `rb-gitw-icon codicon codicon-${row.icon}`); if (row.color) icon.style.color = row.color; line.append(icon); }
			if (row.badge) { const sign = gitPart(document, 'span', `rb-gitw-badge codicon codicon-${gitBadges[row.badge] ?? gitBadges.package}`); sign.title = row.badge; line.append(sign); }
			const text = gitPart(document, 'span', row.file === undefined ? 'rb-gitw-text' : `rb-gitw-text ${gitFileIcon(row.file)}`);
			const name = gitPart(document, 'span', '', row.pieces ? '' : row.text);
			if (row.pieces) name.append(...row.pieces.map(piece => { const part = gitPart(document, 'span', piece.className, piece.text); if (piece.color) part.style.color = piece.color; return part; }));
			if (row.file !== undefined && row.color) name.style.color = row.color;
			text.append(name); line.append(text);
			if (row.detail) line.append(gitPart(document, 'span', 'rb-gitw-detail', row.detail));
			for (const part of row.parts ?? []) { const item = gitPart(document, 'span', 'rb-gitw-detail', part.text); item.style.color = part.color; line.append(item); }
			if (row.link) {
				const link = gitPart(document, 'button', 'rb-gitc-link rb-gitw-link', row.link.text), run = row.link.run;
				link.type = 'button'; link.tabIndex = -1;
				link.addEventListener('mousedown', event => event.stopPropagation());
				link.addEventListener('dblclick', event => event.stopPropagation());
				link.addEventListener('click', event => { event.stopPropagation(); run(); });
				line.append(link);
			}
			if (row.right || row.arrow) line.append(gitPart(document, 'span', 'rb-gitw-right-text', row.right));
			if (row.arrow) line.append(gitPart(document, 'span', 'codicon codicon-chevron-right rb-gitw-more'));
			if (row.end) line.append(row.end());
			return line;
		}));
		if (!shown.length && options.empty) node.append(gitPart(document, 'div', 'rb-gitw-empty', options.empty));
		node.scrollTop = top; search.mark();
	};
	const indexOf = (key: string) => shown.findIndex(item => item.row.key === key);
	// The keys hold characters that no selector can name.
	const reveal = () => [...node.querySelectorAll<HTMLElement>('.rb-gitw-row')].find(line => line.dataset.key === lead)?.scrollIntoView({ block: 'nearest' });
	const pick = (key: string, event?: { ctrlKey: boolean; shiftKey: boolean }, user = true) => {
		const before = [...chosen].join('\0');
		if (options.many && event?.shiftKey && indexOf(anchor) >= 0) {
			const [a, b] = [indexOf(anchor), indexOf(key)].sort((x, y) => x - y);
			chosen = new Set(shown.slice(a, b + 1).map(item => item.row.key));
		} else if (options.many && event?.ctrlKey) { if (!chosen.delete(key)) chosen.add(key); anchor = key; }
		else { chosen = new Set([key]); anchor = key; }
		lead = key;
		if (before !== [...chosen].join('\0')) for (const line of node.querySelectorAll<HTMLElement>('.rb-gitw-row')) line.setAttribute('aria-selected', String(chosen.has(line.dataset.key!)));
		reveal(); tell(user);
	};
	// A row that goes away with the one above it leaves its choice there.
	const drawClosed = () => {
		const was = shown, kept = [...chosen], [from, start] = [lead, anchor], up = (key: string) => { let item = was.find(item => item.row.key === key); while (item && indexOf(item.row.key) < 0) { const { parent } = item; item = was.find(other => other.row === parent); } return item?.row.key ?? key; };
		draw(); const lifted = new Set(kept.map(up)); if (kept.every(key => lifted.has(key))) return;
		chosen = lifted; lead = up(from); anchor = up(start); draw(); tell(true);
	};
	const toggle = async (row: GitTreeRow, open = closed.has(row.key)) => {
		if (!row.rows || open !== closed.has(row.key)) return;
		const known = open && row.rows.length > 0;
		if (open) { closed.delete(row.key); if (!known && options.load) row.rows = await options.load(row); } else { closed.add(row.key); drawClosed(); return; }
		draw(); if (known) options.opened?.(row);
	};
	// The name of a row in a field of its own: Enter, or a press elsewhere, takes the new name, Escape the old one. Undefined when nothing changed.
	const edit = (key: string) => new Promise<string | undefined>(resolve => {
		const row = shown[indexOf(key)]?.row, text = [...node.querySelectorAll<HTMLElement>('.rb-gitw-row')].find(line => line.dataset.key === key)?.querySelector<HTMLElement>('.rb-gitw-text');
		if (!row || !text || editing) { resolve(undefined); return; }
		const input = editing = gitPart(document, 'input', 'rb-dialog-input rb-gitw-edit');
		input.type = 'text'; input.value = row.text; input.spellcheck = false; input.setAttribute('aria-label', 'Name');
		const end = (isKept: boolean) => {
			if (editing !== input) return; editing = undefined;
			const value = input.value.trim(), isHere = document.activeElement === input;
			draw(); if (isHere) node.focus({ preventScroll: true }); resolve(isKept && value && value !== row.text ? value : undefined);
		};
		for (const type of ['mousedown', 'dblclick', 'contextmenu', 'keyup']) input.addEventListener(type, event => event.stopPropagation());
		input.addEventListener('keydown', event => { event.stopPropagation(); if (event.isComposing || event.key !== 'Enter' && event.key !== 'Escape') return; event.preventDefault(); end(event.key === 'Enter'); });
		// Another window in front leaves the field as it is.
		input.addEventListener('blur', () => { if (document.activeElement !== input) end(true); });
		text.replaceChildren(input); input.focus(); input.select();
	});
	const at = (event: Event) => (event.target as HTMLElement).closest<HTMLElement>('.rb-gitw-row');
	const found = (line: HTMLElement | null) => shown[line ? indexOf(line.dataset.key!) : -1]?.row;
	// The rows go with the mouse from a few pixels on, until the button is let go; Escape leaves them where they were. A press on one of
	// several chosen rows chooses that one alone only when no drag comes of it.
	const drag = (from: MouseEvent, still: () => void) => {
		let load: ReturnType<NonNullable<typeof options.drag>>, words: HTMLElement | undefined, run: (() => void) | undefined;
		const view = document.defaultView!, mark = (key?: string) => { for (const line of node.querySelectorAll<HTMLElement>('.rb-gitw-row')) line.classList.toggle('rb-gitw-drop', line.dataset.key === key); };
		const move = (event: MouseEvent) => {
			if (!event.buttons) { end(); return; }
			if (!words) {
				if (Math.abs(event.clientX - from.clientX) + Math.abs(event.clientY - from.clientY) < 6) return;
				if (!(load = options.drag?.(picked()))) { end(); return; }
				words = gitPart(document, 'div', 'rb-gitw-dragged', load.text); (node.closest('.monaco-workbench') ?? document.body).append(words);
			}
			const box = node.getBoundingClientRect(); if (event.clientY < box.top + 12) node.scrollTop -= 12; else if (event.clientY > box.bottom - 12) node.scrollTop += 12;
			words.style.left = `${event.clientX + 14}px`; words.style.top = `${event.clientY + 14}px`;
			const line = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.rb-gitw-row'); let index = line && node.contains(line) ? indexOf(line.dataset.key!) : -1;
			while (index >= 0 && shown[index].level) index--;
			const top = shown[index]?.row; run = top && load!.onto(top); mark(run && top.key); words.classList.toggle('rb-gitw-dragged-no', !run);
		};
		const up = () => { const drop = run, dragged = !!words; end(); if (drop) drop(); else if (!dragged) still(); };
		const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && words) { event.preventDefault(); event.stopPropagation(); end(); } };
		const end = () => { document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true); document.removeEventListener('keydown', key, true); view.removeEventListener('blur', end); words?.remove(); mark(); };
		document.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, true); document.addEventListener('keydown', key, true); view.addEventListener('blur', end);
	};
	node.addEventListener('mousedown', event => {
		const line = at(event), row = found(line);
		if (!row || (event.target as HTMLElement).matches('.rb-gitw-check')) return;
		// Drawing the rows again takes the pressed one away, and the focus with it.
		event.preventDefault(); node.focus({ preventScroll: true });
		if ((event.target as HTMLElement).matches('.rb-gitw-twisty') && row.rows) { void toggle(row); return; }
		if (event.button === 2 && chosen.has(row.key)) return;
		const plain = event.button === 0 && !event.ctrlKey && !event.shiftKey && !!options.drag, several = plain && chosen.size > 1 && chosen.has(row.key);
		if (!several) pick(row.key, event.button === 0 ? event : undefined);
		if (plain) drag(event, () => { if (several) pick(row.key); });
	});
	node.addEventListener('dblclick', event => {
		const row = found(at(event));
		if (!row || (event.target as HTMLElement).matches('.rb-gitw-twisty, .rb-gitw-check')) return;
		if (row.rows && !options.openAny) void toggle(row); else options.open?.(row);
	});
	node.addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation();
		const row = found(at(event));
		if ((row || options.menuBeside && chosen.size) && options.menu) options.menu(picked(), { x: event.clientX, y: event.clientY });
	});
	node.addEventListener('keydown', event => {
		if (search.open && search.key(event) || options.key?.(event, picked()) || search.key(event)) { event.preventDefault(); event.stopPropagation(); return; }
		const index = indexOf(lead), current = shown[index], page = Math.max(1, Math.floor(node.clientHeight / 24) - 1);
		const go = (to: number) => { const item = shown[Math.max(0, Math.min(shown.length - 1, to))]; if (item) pick(item.row.key, event.shiftKey ? event : undefined); };
		const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page } as Record<string, number>)[event.key];
		if (event.altKey || event.metaKey) return;
		if (step) go(index < 0 ? 0 : index + step);
		else if (event.key === 'Home') go(0);
		else if (event.key === 'End') go(shown.length - 1);
		else if (event.key === 'ArrowRight' && current?.row.rows) { if (closed.has(current.row.key)) void toggle(current.row, true); else go(index + 1); }
		else if (event.key === 'ArrowLeft' && current) { if (current.row.rows && !closed.has(current.row.key)) void toggle(current.row, false); else if (current.parent) pick(current.parent.key); }
		else if (event.key === 'Enter' && current) { if (current.row.rows) void toggle(current.row); else options.open?.(current.row); }
		else if (event.key === ' ' && options.checks && current && current.row.check !== false) { if (!checked.delete(current.row.key)) checked.add(current.row.key); draw(); options.check?.(current.row); }
		else if (event.key === 'ContextMenu' && current && options.menu) { const box = node.querySelector(`[data-key="${CSS.escape(lead)}"]`)!.getBoundingClientRect(); options.menu(picked(), { x: box.left + 40, y: box.bottom }); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	return {
		node, picked, checked, closed, toggle, edit,
		show(list: GitTreeRow[]) { rows = list; draw(); },
		select(key: string) { if (indexOf(key) >= 0) pick(key, undefined, false); },
		clear() { chosen = new Set(); draw(); },
		// Several rows at once, the first of them as the one the keys start from.
		choose(keys: readonly string[]) { chosen = new Set(keys); lead = anchor = keys[0] ?? ''; draw(); if (lead) reveal(); tell(false); },
		setAll(open: boolean) {
			const walk = (list: GitTreeRow[]) => { for (const row of list) if (row.rows) { if (open) closed.delete(row.key); else closed.add(row.key); walk(row.rows); } };
			walk(rows); if (open) draw(); else drawClosed();
		},
		rows: () => shown.map(item => item.row),
	};
}
const gitStatusColors: Record<string, string> = { A: 'var(--vscode-gitDecoration-addedResourceForeground)', M: 'var(--vscode-gitDecoration-modifiedResourceForeground)',
	T: 'var(--vscode-gitDecoration-modifiedResourceForeground)', D: 'var(--vscode-disabledForeground)', R: 'var(--vscode-gitDecoration-renamedResourceForeground)', C: 'var(--vscode-gitDecoration-addedResourceForeground)' };
export const gitStatusColor = (status: string): string | undefined => gitStatusColors[status];
// Changed files as a tree: a row for the repository, folders joined while they hold one folder only, then the files. Without Directory
// the files stand in one list with their folder beside them.
export function gitFileRows(files: readonly GitFile[], options: { module?: string; directory: boolean; id?: string }): GitTreeRow[] {
	const id = options.id ?? '', name = (file: GitFile) => file.path.split('/').at(-1)!;
	const row = (file: GitFile, detail?: string): GitTreeRow => ({ key: `${id}file:${file.path}`, text: name(file), file: name(file), color: gitStatusColors[file.status], data: file,
		detail: file.previous && file.previous.split('/').at(-1) !== name(file) ? `- renamed from ${file.previous.split('/').at(-1)}` : detail });
	const sorted = [...files].sort((a, b) => name(a).localeCompare(name(b)));
	const folder = (list: GitFile[], at: string): GitTreeRow[] => {
		const groups = new Map<string, GitFile[]>(), own: GitFile[] = [];
		for (const file of list) { const rest = file.path.slice(at.length), cut = rest.indexOf('/'); if (cut < 0) own.push(file); else groups.set(rest.slice(0, cut), [...(groups.get(rest.slice(0, cut)) ?? []), file]); }
		return [...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([first, inside]) => {
			let path = `${at}${first}/`, rows = folder(inside, path), text = first;
			while (rows.length === 1 && rows[0].rows) { text += `\\${rows[0].text}`; path = rows[0].key.slice(id.length + 7); rows = rows[0].rows!; }
			return { key: `${id}folder:${path}`, text, icon: 'folder', detail: gitCount(inside.length, 'file'), rows };
		}), ...own.map(file => row(file))];
	};
	const rows = options.directory ? folder(sorted, '') : sorted.map(file => row(file, file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')).replace(/\//g, '\\') : undefined));
	return options.module && files.length ? [{ key: `${id}module`, text: options.module, icon: 'root-folder', detail: `${gitCount(files.length, 'file')}  ${options.module}`, rows }] : rows;
}

/**
 * Group By of the windows with changes (Rollback Changes, Shelve Changes, Unshelve Changes, Apply Patch and the Stash tab): Directory (Ctrl+Alt+P) and,
 * in IntelliJ IDEA's mode, Module (Ctrl+Alt+M). Both are on at first. option keeps them, one choice for all of these windows.
 */
export function gitGroupBy(host: Pick<GitDialogHost, 'root' | 'menu'>, module: string | undefined | (() => string | undefined), option: ((name: string, value?: unknown) => unknown) | undefined, changed: () => void, icon = 'eye') {
	type Name = 'groupDirectory' | 'groupModule'; const own = new Map<string, unknown>(), keep = option ?? ((name: string, ...value: unknown[]) => { if (value.length) own.set(name, value[0]); return own.get(name); });
	const named = () => typeof module === 'function' ? module() : module, isOn = (name: Name) => keep(name) !== false, turn = (name: Name) => { keep(name, !isOn(name)); changed(); }, flag = (title: string, name: Name, key: string) => ({ title, key, checked: isOn(name), stay: true, run: () => turn(name) });
	return {
		button: gitButton(host.root.ownerDocument, icon, 'Group By', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Group By', [flag('Directory', 'groupDirectory', 'Ctrl+Alt+P'), ...named() ? [flag('Module', 'groupModule', 'Ctrl+Alt+M')] : []]); }),
		shape: () => ({ directory: isOn('groupDirectory'), module: isOn('groupModule') ? named() : undefined }),
		key(event: KeyboardEvent): boolean {
			if (!event.ctrlKey || !event.altKey || event.shiftKey || event.metaKey || event.code !== 'KeyP' && (event.code !== 'KeyM' || !named())) return false;
			turn(event.code === 'KeyP' ? 'groupDirectory' : 'groupModule'); return true;
		},
	};
}

interface GitDialogFrame<T> { readonly dialog: HTMLElement; readonly accept: HTMLButtonElement; readonly footer: HTMLElement; finish(value?: T): void; say(text?: string): void }
// The frame of every dialog: a title, the body, Help at the left when the original has it, then the buttons. Enter presses the
// main button and Escape closes; a second dialog can stand on top of the first.
/** A press beside the controls of a dialog, or beside the dialog, leaves the focus where it is, so that Escape still closes it. */
export function keepDialogFocus(root: HTMLElement): { dispose(): void } {
	const press = (event: MouseEvent) => {
		const target = event.target as HTMLElement, backdrop = target.closest?.('.rb-dialog-backdrop'), control = target.closest?.('button, input, select, textarea, a, label, [tabindex], [contenteditable=true]');
		if (backdrop && !(control && control !== backdrop && backdrop.contains(control))) event.preventDefault();
	};
	const document = root.ownerDocument;
	// A button that is switched off while it has the focus, or is pressed while it is off, leaves the focus nowhere. Escape still belongs to the dialog that had it.
	let kept: HTMLElement | null = null;
	const focused = (event: Event) => { kept = (event.target as HTMLElement).closest?.('.rb-dialog-backdrop, .rb-clone-backdrop') ?? null; };
	const escape = (event: KeyboardEvent) => {
		// The one that is sent on below passes here too, with the dialog as its target.
		if (event.key !== 'Escape' || !kept?.isConnected || kept.contains(event.target as HTMLElement) || document.activeElement && document.activeElement !== document.body) return;
		const Key = document.defaultView!.KeyboardEvent;
		event.preventDefault(); event.stopImmediatePropagation();
		(kept.querySelector('.rb-dialog') ?? kept.querySelector('[role="dialog"], [role="alertdialog"]') ?? kept).dispatchEvent(new Key('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
	};
	// The window behind a modal dialog has no keys. One that the dialog leaves alone would go on to the keybindings: Select All and Undo work on the editor
	// behind it when no field has the focus, and Alt+1 opens a tool window there. A field needs no keybinding to copy or undo; an editor in a dialog does.
	// Letters, arrows, Enter and Escape go on as before. The messages of Code OSS let Select All through themselves, so they are held to the same.
	// A list of such a dialog stands beside it in its layer, or in the window after that layer, and has no more keys than the dialog.
	const modal = '[aria-modal="true"]', layers = '.rb-dialog-backdrop, .rb-clone-backdrop, .monaco-dialog-modal-block';
	const isOver = (place: HTMLElement) => Array.from(root.querySelectorAll?.(layers) ?? []).some(layer => layer.querySelector(modal) && (layer.contains(place) || layer.compareDocumentPosition(place) & 4));
	const shortcut = (event: KeyboardEvent) => {
		const target = event.target as HTMLElement;
		if ((event.ctrlKey || event.altKey || event.metaKey || /^F\d+$/u.test(event.key)) && (target.closest?.(modal)?.closest(layers) || isOver(target)) && !target.closest('.monaco-editor, .quick-input-widget')) event.stopPropagation();
	};
	document.addEventListener('mousedown', press); document.addEventListener('focusin', focused); document.addEventListener('keydown', escape, true); root.addEventListener('keydown', shortcut);
	return { dispose: () => { document.removeEventListener('mousedown', press); document.removeEventListener('focusin', focused); document.removeEventListener('keydown', escape, true); root.removeEventListener('keydown', shortcut); } };
}
/** The window or the popup that a place belongs to, as it hangs in the root. What is in it may be drawn again while it stays. */
export function layerOf(root: HTMLElement, place: HTMLElement | null): HTMLElement | null {
	let layer = place;
	while (layer?.parentElement && layer.parentElement !== root) layer = layer.parentElement;
	return layer;
}
export function gitDialog<T>(host: Pick<GitDialogHost, 'root' | 'layer' | 'closeDialog' | 'focusBack'>, options: { title: string; width: number; height?: number; ok?: string; cancel?: string | null; help?: boolean; mark?: 'question' | 'warning' | 'info'; text?: string; label?: string; free?: boolean },
	build: (body: HTMLElement, frame: GitDialogFrame<T>) => { focus?: HTMLElement; read(): T | undefined; leave?(): Promise<boolean> }): Promise<T | undefined> {
	// A free dialog leaves the window behind it usable, and others can be opened beside it.
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, under = layerOf(host.root, previous), outer = host.closeDialog;
	const backdrop = gitPart(document, 'div', 'rb-dialog-backdrop rb-gitd-backdrop'), dialog = gitPart(document, 'div', `rb-dialog rb-gitd${options.mark ? ' rb-gitd-message' : ''}`);
	dialog.setAttribute('role', options.mark ? 'alertdialog' : 'dialog'); dialog.setAttribute('aria-modal', String(!options.free)); dialog.setAttribute('aria-label', options.title);
	if (options.free) { dialog.classList.add('rb-dbg-free'); backdrop.classList.add('rb-gitd-free'); }
	dialog.style.width = `${options.width}px`;
	if (options.height) dialog.style.height = `${options.height}px`;
	const heading = gitPart(document, 'h2', 'rb-dialog-title', options.title), body = gitPart(document, 'div', 'rb-gitd-body'), error = gitPart(document, 'div', 'rb-gitd-error');
	error.setAttribute('role', 'alert'); error.hidden = true;
	const footer = gitPart(document, 'div', `rb-dialog-actions${options.help ? ' rb-dialog-actions-with-help' : ''}`);
	const help = gitPart(document, 'button', 'rb-dialog-button rb-dialog-help', '?'), accept = gitPart(document, 'button', 'rb-dialog-button rb-dialog-primary', options.ok ?? 'OK'), cancel = gitPart(document, 'button', 'rb-dialog-button', options.cancel ?? 'Cancel');
	help.type = accept.type = cancel.type = 'button'; help.disabled = true; help.setAttribute('aria-label', 'Help');
	footer.append(...options.help ? [help] : [], accept, ...options.cancel === null ? [] : [cancel]);
	if (options.mark) {
		const shut = gitPart(document, 'button', 'rb-gitd-shut codicon codicon-close');
		shut.type = 'button'; shut.setAttribute('aria-label', 'Close'); shut.addEventListener('click', () => finish());
		dialog.append(gitPart(document, 'span', `rb-gitd-mark codicon codicon-${options.mark === 'warning' ? 'warning' : options.mark === 'info' ? 'info' : 'question'}`), shut);
	}
	dialog.append(heading); if (options.text) dialog.append(gitPart(document, 'p', 'rb-gitd-text', options.text));
	dialog.append(body, error, footer); backdrop.append(dialog);
	let settle!: (value?: T) => void, finished = false, below: (() => void) | undefined;
	const finish = (value?: T) => {
		if (finished) return;
		finished = true;
		// A press in this dialog may have closed the popup under it. Its closer would keep every later popup from opening.
		if (host.closeDialog === close) host.closeDialog = under?.isConnected === false ? undefined : below;
		const inside = previous?.isConnected && previous.closest?.('.rb-dialog-backdrop');
		// The window under it may have drawn the control anew that had the focus. The window itself has the keys then, or Escape would not close it.
		const other = previous?.isConnected === false && under?.isConnected ? under.querySelector<HTMLElement>('[aria-modal="true"]') : null;
		backdrop.remove(); if (other) { if (!other.hasAttribute('tabindex')) other.tabIndex = -1; other.focus(); } else if (host.focusBack && !outer && !inside) host.focusBack(previous); else previous?.focus?.(); settle(value);
	};
	let asking = false;
	const close = () => {
		if (!built.leave) { finish(); return; }
		if (asking) return;
		asking = true; void built.leave().then(gone => { asking = false; if (gone) finish(); }, () => { asking = false; });
	};
	const built = build(body, { dialog, accept, footer, finish, say: text => { error.textContent = text ?? ''; error.hidden = !text; } });
	const answer = () => { if (accept.disabled) return; const value = built.read(); if (value !== undefined) finish(value); };
	accept.addEventListener('click', answer); cancel.addEventListener('click', close);
	dialog.addEventListener('keydown', event => {
		const target = event.target as HTMLElement;
		if (event.key === 'Escape') close();
		else if (event.key === 'Enter' && !(target.matches('button, a, textarea, [role=tree]') && !event.ctrlKey)) answer();
		else if (event.key === 'Tab') {
			const stops = [...dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex="0"]')].filter(item => !(item as HTMLButtonElement).disabled && item.tabIndex >= 0 && item.getClientRects().length);
			const edge = event.shiftKey ? stops[0] : stops.at(-1);
			if (document.activeElement !== edge && document.activeElement !== dialog) { event.stopPropagation(); return; }
			(event.shiftKey ? stops.at(-1) : stops[0])?.focus();
		} else { event.stopPropagation(); return; }
		event.preventDefault(); event.stopPropagation();
	});
	moveDialog(heading, dialog);
	if (options.free) {
		// The one that was pressed last stands before the others.
		dialog.addEventListener('mousedown', () => { for (const other of host.root.querySelectorAll<HTMLElement>('.rb-dialog-backdrop.rb-gitd-first')) other.classList.remove('rb-gitd-first'); backdrop.classList.add('rb-gitd-first'); }, true);
	}
	(host.layer ?? host.root).append(backdrop); (built.focus ?? accept).focus();
	// A popup under it, over which a key opened this dialog, has ended with the focus, and is no window to go back to.
	below = host.closeDialog; if (!options.free) host.closeDialog = close;
	if (built.focus instanceof document.defaultView!.HTMLInputElement) built.focus.select();
	return new Promise(resolve => { settle = resolve; });
}
// A dialog is moved by its title, as a window is.
function moveDialog(heading: HTMLElement, dialog: HTMLElement): void {
	let left = 0, top = 0;
	heading.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		const view = heading.ownerDocument.defaultView!, box = dialog.getBoundingClientRect(), from = { x: event.clientX - left, y: event.clientY - top }, free = { left: left - box.left, top: top - box.top };
		heading.setPointerCapture?.(event.pointerId);
		const move = (next: PointerEvent) => {
			// Some of the title stays in the window, so that the dialog can be taken back.
			left = Math.max(free.left + 60 - box.width, Math.min(view.innerWidth - 60 + free.left, next.clientX - from.x)); top = Math.max(free.top, Math.min(view.innerHeight - 40 + free.top, next.clientY - from.y));
			dialog.style.translate = `${left}px ${top}px`;
		};
		const end = () => { heading.removeEventListener('pointermove', move); heading.removeEventListener('pointerup', end); heading.removeEventListener('pointercancel', end); };
		heading.addEventListener('pointermove', move); heading.addEventListener('pointerup', end); heading.addEventListener('pointercancel', end);
	});
}
export const gitField = (document: Document, label: string, control: HTMLElement) => {
	const row = gitPart(document, 'label', 'rb-gitd-field');
	row.append(gitPart(document, 'span', 'rb-gitd-label', label), control);
	return row;
};
export const gitInput = (document: Document, value = '', label = '') => {
	const input = gitPart(document, 'input', 'rb-dialog-input');
	input.type = 'text'; input.value = value; input.spellcheck = false; if (label) input.setAttribute('aria-label', label);
	return input;
};
export const gitChoice = (document: Document, type: 'checkbox' | 'radio', label: string, checked: boolean, name = '', note = '') => {
	const row = gitPart(document, 'label', 'rb-dialog-choice'), input = gitPart(document, 'input', 'rb-dialog-choice-input'), text = gitPart(document, 'span', 'rb-dialog-choice-label', label);
	input.type = type; input.checked = checked; if (name) input.name = name;
	row.append(input, text); if (note) { row.classList.add('rb-gitd-noted'); text.append(gitPart(document, 'span', 'rb-gitd-note', note)); }
	return { row, input };
};
export const gitBrowse = (document: Document, input: HTMLInputElement, pick: (value: string) => Promise<string | undefined>, then?: () => void) => {
	const box = gitPart(document, 'div', 'rb-gitd-browse');
	box.append(input, gitButton(document, 'folder', 'Browse', () => { void pick(input.value).then(value => { if (value) { input.value = value; then?.(); } }); }));
	return box;
};

/** The name of a branch without the signs that Git refuses. What stands for them comes from Advanced Settings, and several in a row are one. */
export function gitCleanBranchName(name: string, symbol: string): string {
	const stands = /^[^\s~^:?*[\]\\\p{Cc}]*$/u.test(symbol) ? symbol : '-', own = stands && `(?:${stands.replace(/[.+(){}|$]/gu, '\\$&')})*`;
	// The sign that is there already counts: a name is cleaned after every key.
	return name.replace(new RegExp(`${own}(?:[\\s~^:?*[\\\\\\p{Cc}]|\\.\\.+|@\\{)+${own}`, 'gu'), () => stands).replace(/\/{2,}/gu, '/').replace(/^[-/]+/u, '');
}
/** Cleans the name while it is typed; the caret stays behind what was typed. */
const cleanGitBranchName = (field: HTMLInputElement, symbol: string) => {
	const text = field.value, clean = gitCleanBranchName(text, symbol); if (clean === text) return;
	const at = gitCleanBranchName(text.slice(0, field.selectionStart ?? text.length), symbol).length; field.value = clean; field.setSelectionRange(at, at);
};
// Create Branch from X, and Create New Branch when there is no X.
export function showGitNewBranch(host: GitDialogHost, request: { from?: string; name: string; existing: readonly string[]; symbol?: string }): Promise<{ name: string; checkout: boolean; overwrite: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: request.from ? `Create Branch from ${request.from}` : 'Create New Branch', width: 418, ok: 'Create' }, (body, frame) => {
		const name = gitInput(document, request.name), checkout = gitChoice(document, 'checkbox', 'Checkout branch', true), overwrite = gitChoice(document, 'checkbox', 'Overwrite existing branch', false);
		const line = gitPart(document, 'div', 'rb-gitd-line rb-gitd-indent');
		line.append(checkout.row, overwrite.row); body.append(gitField(document, 'Branch Name:', name), line);
		const check = () => {
			const taken = request.existing.includes(name.value.trim()) && !overwrite.input.checked;
			frame.accept.disabled = !name.value.trim() || taken;
			frame.say(taken ? `'${name.value.trim()}' is already a branch. Choose another name or overwrite it.` : undefined);
		};
		const first = () => { frame.accept.disabled = !name.value.trim(); };
		name.addEventListener('input', () => { cleanGitBranchName(name, request.symbol ?? '-'); check(); }); overwrite.input.addEventListener('change', check); first();
		return { focus: name, read: () => { check(); return frame.accept.disabled ? undefined : { name: name.value.trim(), checkout: checkout.input.checked, overwrite: overwrite.input.checked }; } };
	});
}
export function showGitRenameBranch(host: GitDialogHost, request: { name: string; existing: readonly string[]; upstream: boolean; symbol?: string }): Promise<{ to: string; unsetUpstream: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: `Rename Branch ${request.name}`, width: 360, ok: 'Rename' }, (body, frame) => {
		const name = gitInput(document, request.name), unset = gitChoice(document, 'checkbox', 'Unset upstream branch', false), line = gitPart(document, 'div', 'rb-gitd-line rb-gitd-indent');
		unset.input.disabled = !request.upstream; line.append(unset.row); body.append(gitField(document, 'Branch Name:', name), line);
		const check = () => {
			const value = name.value.trim(), taken = value !== request.name && request.existing.includes(value);
			frame.accept.disabled = !value || taken; frame.say(taken ? `'${value}' is already a branch.` : undefined);
		};
		name.addEventListener('input', () => { cleanGitBranchName(name, request.symbol ?? '-'); check(); });
		return { focus: name, read: () => { check(); return frame.accept.disabled ? undefined : { to: name.value.trim(), unsetUpstream: unset.input.checked }; } };
	});
}
// One line of text under a caption: New Tag, Checkout Tag or Revision, and Rename Project with the current name chosen.
export function showGitAsk(host: GitDialogHost, request: { title: string; caption: string; width: number; mark?: boolean; needed?: boolean; taken?: readonly string[]; value?: string }): Promise<string | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: request.title, width: request.width }, (body, frame) => {
		const input = gitInput(document, request.value ?? '', request.caption), caption = gitPart(document, 'div', 'rb-gitd-caption', request.caption);
		if (request.mark) body.classList.add('rb-gitd-asking');
		if (request.mark) body.append(gitPart(document, 'span', 'rb-gitd-mark codicon codicon-question'));
		body.append(caption, input);
		const check = () => {
			const value = input.value.trim(), taken = request.taken?.includes(value);
			frame.accept.disabled = !!request.needed && !value || !!taken; frame.say(taken ? `There is already a tag '${value}'.` : undefined);
		};
		input.addEventListener('input', check); check();
		return { focus: input, read: () => input.value.trim() || undefined };
	});
}
// Git Checkout Problem and Git Merge Problem: changed files are in the way (labels of IntelliJ IDEA 2026.3; docs/desktop-04990-git-and-execute.md).
export function showGitBlocked(host: GitDialogHost, request: { operation: 'Checkout' | 'Merge'; files: readonly string[] }): Promise<'smart' | 'force' | undefined> {
	const document = host.root.ownerDocument, { operation, files } = request, isCheckout = operation === 'Checkout';
	return gitDialog<'smart' | 'force'>(host, { title: `Git ${operation} Problem`, width: 560, ok: `Smart ${operation}`, cancel: `Don't ${operation}` }, (body, frame) => {
		const list = gitPart(document, 'div', 'rb-gitd-blocked'); list.setAttribute('role', 'list'); list.setAttribute('aria-label', 'Files'); list.tabIndex = 0;
		list.append(...files.map(file => { const row = gitPart(document, 'div', '', file); row.setAttribute('role', 'listitem'); row.title = file; return row; }));
		body.append(gitPart(document, 'p', 'rb-gitd-text', `The ${isCheckout ? 'checkout' : 'merge'} would overwrite changes in these files. Rocketbrain can stash the changes, ${isCheckout ? 'check out' : 'merge'} and put them back afterwards.`), list);
		if (isCheckout) { const force = gitPart(document, 'button', 'rb-dialog-button', 'Force Checkout'); force.type = 'button'; force.title = 'Check out and overwrite the local changes'; force.addEventListener('click', () => frame.finish('force')); frame.accept.after(force); }
		return { focus: frame.accept, read: () => 'smart' };
	});
}
export type GitResetMode = 'soft' | 'mixed' | 'hard' | 'keep';
export function showGitReset(host: GitDialogHost, request: { head: string; target: string; subject: string; author: string }): Promise<GitResetMode | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Git Reset', width: 478, ok: 'Reset', help: true }, body => {
		const line = gitPart(document, 'div', 'rb-gitd-reset');
		line.append(gitPart(document, 'b', '', 'HEAD'), ' (', gitPart(document, 'b', '', request.head.slice(0, 8)), ') -> ', gitPart(document, 'b', '', request.target.slice(0, 8)), ` "${request.subject}" by ${request.author}`);
		body.append(line, gitPart(document, 'p', 'rb-gitd-text', 'The branch will point to the selected commit. Choose what happens to the files and to the index:'));
		const modes = ([['soft', 'Soft', 'The files stay as they are. What differs is staged.'], ['mixed', 'Mixed', 'The files stay as they are. Nothing is staged.'],
			['hard', 'Hard', 'The files become those of the selected commit. Local changes are lost.'], ['keep', 'Keep', 'The files become those of the selected commit. Local changes stay.']] as const)
			.map(([mode, label, note]) => ({ mode, ...gitChoice(document, 'radio', label, mode === 'mixed', 'rb-gitd-reset', note) }));
		body.append(...modes.map(item => item.row));
		return { focus: modes[1].input, read: () => modes.find(item => item.input.checked)?.mode };
	});
}
// A question with two buttons, and the box that stops it from being asked again.
export function showGitConfirm(host: GitDialogHost, request: { title: string; text: string; ok?: string; cancel?: string; mark?: 'question' | 'warning'; again?: boolean; help?: boolean }): Promise<{ again: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: request.title, width: request.again ? 370 : 366, ok: request.ok, cancel: request.cancel, mark: request.mark ?? 'question', text: request.text, help: request.help }, body => {
		const box = request.again ? gitChoice(document, 'checkbox', "Don't ask again", false) : undefined;
		if (box) body.append(box.row);
		return { read: () => ({ again: !box?.input.checked }) };
	});
}
// The same where No is an answer to remember as well (Add File to Git, IntelliJ IDEA 2026.3). Escape and the cross answer nothing.
export function showGitChoice(host: GitDialogHost, request: { title: string; text: string; ok?: string; cancel?: string; width?: number }): Promise<{ isAccepted: boolean; again: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: request.title, width: request.width ?? 440, ok: request.ok, cancel: request.cancel, mark: 'question', text: request.text }, (body, frame) => {
		const box = gitChoice(document, 'checkbox', "Don't ask again", false), read = (isAccepted: boolean) => ({ isAccepted, again: !box.input.checked }); body.append(box.row);
		frame.accept.nextElementSibling?.addEventListener('click', () => frame.finish(read(false))); return { read: () => read(true) };
	});
}
// Line Separators Warning (IntelliJ IDEA 2026.3): text files with CRLF are about to go into the repository as they are.
export function showGitLineSeparators(host: GitDialogHost, request: { files: readonly string[]; count: number }): Promise<{ fix: boolean; isLast: boolean } | undefined> {
	const document = host.root.ownerDocument, { files, count } = request, rest = count - files.length;
	return gitDialog(host, { title: 'Line Separators Warning', width: 634, ok: 'Fix and Commit', mark: 'warning',
		text: `${count === 1 ? 'A text file of this commit has' : `${count} text files of this commit have`} CRLF line separators, and Git would keep them in the repository: ${files.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.` }, (body, frame) => {
		const box = gitChoice(document, 'checkbox', "Don't warn again", false), as = gitPart(document, 'button', 'rb-dialog-button', 'Commit As Is'); as.type = 'button';
		const read = (fix: boolean) => ({ fix, isLast: box.input.checked }); as.addEventListener('click', () => frame.finish(read(false))); frame.accept.after(as);
		body.append(gitPart(document, 'p', 'rb-gitd-text', 'Fix and Commit runs git config --global core.autocrlf true, so that Git keeps LF in every repository of yours. Commit As Is changes no setting.'), box.row);
		return { focus: frame.accept, read: () => read(true) };
	});
}
// Changes Excluded from Merge Commit (IntelliJ IDEA 2026.3): a merge is about to be committed without some of the changed files.
export function showGitExcluded(host: GitDialogHost, request: { files: readonly GitFile[]; module?: string; option?(name: string, value?: unknown): unknown }): Promise<true | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<true>(host, { title: 'Changes Excluded from Merge Commit', width: 480, height: 400, ok: 'Commit Anyway' }, body => {
		const group = gitGroupBy(host, request.module, request.option, () => draw()), tree = createGitTree(document, { label: 'Excluded changes', key: event => group.key(event) }), tools = gitPart(document, 'div', 'rb-gitd-tools'), box = gitPart(document, 'div', 'rb-gitd-rollback-tree');
		const draw = () => tree.show(gitFileRows(request.files, group.shape()));
		tools.append(group.button, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
		box.append(tools, tree.node); draw(); body.classList.add('rb-gitd-rollback');
		body.append(gitPart(document, 'p', 'rb-gitd-text', `The merge has changes in ${request.files.length === 1 ? 'a file that is' : 'files that are'} not checked. A merge commit without them leaves the other branch's version behind. Commit the merge without ${request.files.length === 1 ? 'it' : 'them'}?`), box);
		return { read: () => true };
	});
}
// Abort… of the merge window of a patch: everything goes back, or this file only, or the window stays.
export function showGitPatchAbort(host: GitDialogHost, file: string): Promise<'back' | 'skip' | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<'back' | 'skip'>(host, { title: 'Abort Patch', width: 420, mark: 'question', ok: 'Abort and Rollback', cancel: 'Continue Resolve', text: `The conflicts of ${file} are not resolved. Abort and Rollback takes the whole patch back, Skip leaves this file as it was before the patch.` }, (_body, frame) => {
		const skip = gitPart(document, 'button', 'rb-dialog-button', 'Skip'); skip.type = 'button'; skip.addEventListener('click', () => frame.finish('skip')); frame.accept.after(skip);
		return { read: () => 'back' };
	});
}
// Push Rejected: the branch of the remote has commits that are not here.
export function showGitRejected(host: GitDialogHost, branch: string): Promise<{ how: 'merge' | 'rebase'; isLast: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Push Rejected', width: 370, ok: 'Merge', mark: 'warning', text: `The remote branch has commits that '${branch}' does not have. Bring them in, and push again?` }, (body, frame) => {
		const box = gitChoice(document, 'checkbox', 'Remember this answer and update without asking. Settings > Version Control > Git changes it.', false), onto = gitPart(document, 'button', 'rb-dialog-button', 'Rebase'); onto.type = 'button';
		const read = (how: 'merge' | 'rebase') => ({ how, isLast: box.input.checked }); onto.addEventListener('click', () => frame.finish(read('rebase'))); frame.accept.after(onto); body.append(box.row);
		return { focus: frame.accept, read: () => read('merge') };
	});
}
export function showGitMessage(host: GitDialogHost, request: { title: string; caption: string; message: string }): Promise<string | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: request.title, width: 560 }, (body, frame) => {
		const area = gitPart(document, 'textarea', 'rb-dialog-input rb-gitd-message-text');
		area.value = request.message; area.rows = 7; area.setAttribute('aria-label', 'Commit message');
		body.append(gitPart(document, 'div', 'rb-gitd-caption', request.caption), area);
		area.addEventListener('input', () => { frame.accept.disabled = !area.value.trim(); });
		return { focus: area, read: () => area.value.trim() ? area.value : undefined };
	});
}
export interface GitRemote { name: string; url: string }
export function showGitDefineRemote(host: GitDialogHost, remote: GitRemote | undefined, existing: readonly string[]): Promise<GitRemote & { fetch: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Define Remote', width: 418 }, (body, frame) => {
		const name = gitInput(document, remote?.name ?? (existing.includes('origin') ? '' : 'origin')), url = gitInput(document, remote?.url), fetch = gitChoice(document, 'checkbox', 'Fetch remote', true);
		body.append(gitField(document, 'Name:', name), gitField(document, 'URL:', url), fetch.row);
		const check = () => { const taken = name.value.trim() !== remote?.name && existing.includes(name.value.trim()); frame.accept.disabled = !name.value.trim() || !url.value.trim() || taken; frame.say(taken ? `There is already a remote '${name.value.trim()}'.` : undefined); };
		name.addEventListener('input', check); url.addEventListener('input', check); check();
		return { focus: url, read: () => ({ name: name.value.trim(), url: url.value.trim(), fetch: fetch.input.checked }) };
	});
}
// Git Remotes: the list with Add, Remove and Edit. Every change is made at once, as in the original.
export function showGitRemotes(host: GitDialogHost, actions: { read(): Promise<GitRemote[]>; add(remote: GitRemote & { fetch: boolean }): Promise<unknown>; edit(name: string, remote: GitRemote & { fetch: boolean }): Promise<unknown>; remove(name: string): Promise<unknown> }): Promise<true | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<true>(host, { title: 'Git Remotes', width: 608, cancel: null }, (body, frame) => {
		const box = gitPart(document, 'div', 'rb-gitd-remotes'), tools = gitPart(document, 'div', 'rb-gitd-tools'), table = gitPart(document, 'div', 'rb-gitd-table');
		table.tabIndex = 0; table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Remotes');
		let remotes: GitRemote[] = [], selected = -1;
		const run = async (work: () => Promise<unknown>) => { try { frame.say(); await work(); } catch (error) { frame.say((error as Error).message); } remotes = await actions.read().catch(() => remotes); selected = Math.min(selected, remotes.length - 1); draw(); };
		const names = () => remotes.map(item => item.name);
		const add = gitButton(document, 'add', 'Add', () => void showGitDefineRemote(host, undefined, names()).then(remote => remote && run(() => actions.add(remote))));
		const remove = gitButton(document, 'remove', 'Remove', () => { const remote = remotes[selected]; void confirmGitRemove(host, remote).then(yes => yes && run(() => actions.remove(remote.name))); });
		const edit = gitButton(document, 'edit', 'Edit', () => { const remote = remotes[selected]; if (remote) void showGitDefineRemote(host, remote, names()).then(next => next && run(() => actions.edit(remote.name, next))); });
		const draw = () => {
			remove.disabled = edit.disabled = selected < 0;
			const line = (cells: string[], className: string) => { const row = gitPart(document, 'div', className); row.setAttribute('role', 'row'); row.append(...cells.map(text => { const cell = gitPart(document, 'span', '', text); cell.title = text; return cell; })); return row; };
			table.replaceChildren(line(['Name', 'URL'], 'rb-gitd-head'), ...remotes.map((remote, index) => {
				const row = line([remote.name, remote.url], 'rb-gitd-row');
				row.setAttribute('aria-selected', String(index === selected));
				row.addEventListener('mousedown', event => { event.preventDefault(); table.focus(); selected = index; draw(); }); row.addEventListener('dblclick', () => edit.click());
				return row;
			}));
		};
		table.addEventListener('keydown', event => { const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]; if (!step || !remotes.length) return; selected = Math.max(0, Math.min(remotes.length - 1, selected + step)); draw(); event.preventDefault(); event.stopPropagation(); });
		tools.append(add, remove, edit); box.append(tools, table); body.append(box); draw(); void run(async () => undefined);
		return { focus: table, read: () => true };
	});
}
export const confirmGitRemove = (host: GitDialogHost, remote: GitRemote) => showGitConfirm(host, { title: 'Remove Remote', text: `Remove the remote ${remote.name} '${remote.url}'?`, ok: 'Yes', cancel: 'No' });

// base: the folder that the names in the patch count from, when it is not the one the window came with. encoding: the one of the file, when it is not
// UTF-8, by the names of Code OSS.
export interface GitPatchChoice { clipboard: boolean; file: string; reverse: boolean; base?: string; encoding?: string }
const gitEncodings = [['utf8', 'UTF-8'], ['utf8bom', 'UTF-8 with BOM'], ['utf16le', 'UTF-16LE'], ['utf16be', 'UTF-16BE'], ['big5hkscs', 'Big5-HKSCS'], ['eucjp', 'EUC-JP'], ['euckr', 'EUC-KR'], ['gb18030', 'GB18030'], ['gbk', 'GBK'],
	['iso88591', 'ISO-8859-1'], ['iso88592', 'ISO-8859-2'], ['iso88595', 'ISO-8859-5'], ['iso88597', 'ISO-8859-7'], ['iso88599', 'ISO-8859-9'], ['iso885915', 'ISO-8859-15'], ['koi8r', 'KOI8-R'], ['shiftjis', 'Shift_JIS'],
	['windows1250', 'windows-1250'], ['windows1251', 'windows-1251'], ['windows1252', 'windows-1252'], ['windows1254', 'windows-1254']] as const;
export function showGitPatch(host: GitDialogHost, request: { file: string; base: string }): Promise<GitPatchChoice | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Patch File Settings', width: 508, help: true }, (body, frame) => {
		const toFile = gitChoice(document, 'radio', 'To file:', true, 'rb-gitd-patch'), toClipboard = gitChoice(document, 'radio', 'To clipboard', false, 'rb-gitd-patch'), reverse = gitChoice(document, 'checkbox', 'Reverse patch', false);
		const file = gitInput(document, request.file, 'File of the patch'), base = gitInput(document, request.base), encoding = gitPart(document, 'select', 'rb-dialog-input rb-gitd-encoding');
		encoding.append(...gitEncodings.map(([value, text]) => { const option = gitPart(document, 'option', '', text); option.value = value; return option; }));
		const first = gitPart(document, 'div', 'rb-gitd-field'), browse = gitBrowse(document, file, value => host.pickFile(value));
		first.append(toFile.row, browse); body.append(first, toClipboard.row, gitField(document, 'Base path:', gitBrowse(document, base, value => host.pickFolder(value))), reverse.row, gitField(document, 'Encoding:', encoding));
		// The clipboard holds text, which has no encoding.
		const check = () => { file.disabled = encoding.disabled = toClipboard.input.checked; frame.accept.disabled = toFile.input.checked && !file.value.trim() || !base.value.trim(); };
		for (const input of [toFile.input, toClipboard.input, file, base]) input.addEventListener('input', check);
		return { focus: file, read: () => ({ clipboard: toClipboard.input.checked, file: file.value.trim(), reverse: reverse.input.checked, ...base.value.trim() === request.base ? {} : { base: base.value.trim() },
			...toClipboard.input.checked || encoding.value === 'utf8' ? {} : { encoding: encoding.value } }) };
	});
}
export function showGitUpdate(host: GitDialogHost, rebase: boolean): Promise<{ how: 'merge' | 'rebase' | 'reset'; again: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Update Project', width: 577, help: true }, (body, frame) => {
		const merge = gitChoice(document, 'radio', 'Merge incoming changes into the current branch', !rebase, 'rb-gitd-update'), onto = gitChoice(document, 'radio', 'Rebase the current branch on top of incoming changes', rebase, 'rb-gitd-update');
		const again = gitChoice(document, 'checkbox', "Don't show again", false), reset = gitPart(document, 'button', 'rb-dialog-button', 'Reset to the Remote Branch');
		reset.type = 'button'; reset.addEventListener('click', () => frame.finish({ how: 'reset', again: true }));
		again.row.classList.add('rb-gitd-again'); body.append(merge.row, onto.row); frame.accept.before(again.row, reset);
		return { focus: merge.input, read: () => ({ how: onto.input.checked ? 'rebase' : 'merge', again: !again.input.checked }) };
	});
}
export function showGitWorktree(host: GitDialogHost, request: { from: string; branches: readonly string[]; used: readonly string[]; project: string; folder: string }): Promise<{ from: string; branch?: string; folder: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'New Worktree', width: 565, ok: 'Create and Open Worktree', help: true }, (body, frame) => {
		const from = gitPart(document, 'select', 'rb-dialog-input'), busy = gitPart(document, 'div', 'rb-gitd-note rb-gitd-under'), fresh = gitChoice(document, 'checkbox', 'New branch:', false), branch = gitInput(document, '', 'Name of the new branch');
		from.append(...request.branches.map(name => { const option = gitPart(document, 'option', '', name); option.value = name; option.selected = name === request.from; return option; }));
		const proposed = () => `${request.project}-${(fresh.input.checked && branch.value.trim() || from.value).split('/').at(-1)}`;
		const name = gitInput(document, ''), folder = gitInput(document, request.folder), place = gitPart(document, 'div', 'rb-gitd-note rb-gitd-under');
		let own = false;
		const target = () => `${folder.value.trim().replace(/[\\/]+$/, '')}\\${name.value.trim()}`.replace(/\//g, '\\');
		const check = () => {
			if (!own) name.value = proposed();
			branch.disabled = !fresh.input.checked;
			const taken = !fresh.input.checked && request.used.includes(from.value);
			busy.textContent = taken ? 'This branch is checked out in another worktree' : ''; place.textContent = `The worktree goes to ${target()}`;
			frame.accept.disabled = taken || !name.value.trim() || !folder.value.trim() || fresh.input.checked && !branch.value.trim();
		};
		const line = gitPart(document, 'div', 'rb-gitd-field'); line.append(fresh.row, branch);
		const setup = gitPart(document, 'div', 'rb-gitd-setup', 'Copy local project setup');
		body.append(gitField(document, 'From branch:', from), busy, line, gitField(document, 'Project name:', name), gitField(document, 'Location:', gitBrowse(document, folder, value => host.pickFolder(value), check)), place, setup);
		name.addEventListener('input', () => { own = true; check(); });
		for (const input of [from, fresh.input, branch, folder]) input.addEventListener('input', check);
		check();
		return { focus: from, read: () => ({ from: from.value, ...(fresh.input.checked ? { branch: branch.value.trim() } : {}), folder: target() }) };
	});
}
// Select Period of the Date filter.
export function showGitPeriod(host: GitDialogHost, period: { after?: string; before?: string }): Promise<{ after?: string; before?: string } | undefined> {
	const document = host.root.ownerDocument, today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
	return gitDialog(host, { title: 'Select Period', width: 514, cancel: null }, body => {
		const part = (label: string, value?: string) => {
			const box = gitChoice(document, 'checkbox', label, !!value), date = gitPart(document, 'input', 'rb-dialog-input rb-gitd-date');
			date.type = 'date'; date.value = value ?? iso; date.disabled = !value; date.setAttribute('aria-label', label);
			box.input.addEventListener('change', () => { date.disabled = !box.input.checked; if (!date.disabled) date.focus(); });
			return { box, date, value: () => box.input.checked && date.value || undefined };
		};
		const after = part('After', period.after), before = part('Before', period.before), line = gitPart(document, 'div', 'rb-gitd-line');
		line.append(after.box.row, after.date, before.box.row, before.date); body.append(line);
		return { focus: after.box.input, read: () => ({ after: after.value(), before: before.value() }) };
	});
}
// Select Paths to Filter by: the folders and files of the working tree with boxes.
export function showGitPaths(host: GitDialogHost, read: (folder: string) => Promise<{ name: string; folder: boolean }[]>): Promise<string[] | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Select Paths to Filter by', width: 440, height: 406 }, (body, frame) => {
		const closed = new Set<string>();
		const load = async (folder: string): Promise<GitTreeRow[]> => (await read(folder)).map(entry => {
			const key = folder ? `${folder}/${entry.name}` : entry.name;
			if (entry.folder) closed.add(key);
			return entry.folder ? { key, text: entry.name, icon: 'folder', rows: [] } : { key, text: entry.name, file: entry.name };
		});
		const tree = createGitTree(document, { label: 'Paths', checks: true, closed, load: row => load(row.key), check: () => { frame.accept.disabled = !tree.checked.size; } });
		tree.node.classList.add('rb-gitd-paths'); body.append(tree.node); frame.accept.disabled = true;
		void load('').then(rows => tree.show(rows), error => frame.say(error.message));
		// A folder stands for everything inside it.
		return { focus: tree.node, read: () => { const all = [...tree.checked]; return all.filter(path => !all.some(other => path.startsWith(other + '/'))).sort(); } };
	});
}

// isProtected: the branch of the remote takes no forced push (Settings > Version Control > Git, Protected branches).
export interface GitPushInfo { branch: string | null; source: string; base: string | null; remotes: string[]; remote: string | null; target: string | null; isNew: boolean; isProtected?: boolean; commits: { id: string; subject: string }[]; files: GitFile[] }
export interface GitPushChoice { remote: string; target: string; force: boolean; tags: 'all' | 'branch' | null }
// Push Commits: the branch and its commits at the left, their files at the right.
export function showGitPush(host: GitDialogHost, request: { project: string; module?: string; info: GitPushInfo }, actions: {
	read(remote: string | null, target: string | null): Promise<GitPushInfo>; files(id: string): Promise<GitFile[]>; diff(file: GitFile, id: string | undefined): void; addRemote(): Promise<boolean>; }): Promise<GitPushChoice | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<GitPushChoice>(host, { title: `Push Commits to ${request.project}`, width: 816, height: 549, ok: 'Push', help: true }, (body, frame) => {
		let info = request.info, shown: string | undefined, details = true;
		const list = gitPart(document, 'div', 'rb-gitd-push-list'), side = gitPart(document, 'div', 'rb-gitd-push-side'), tools = gitPart(document, 'div', 'rb-gitd-tools');
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Commits to push');
		const tree = createGitTree(document, { label: 'Changed files', empty: 'No commits selected', open: row => actions.diff(row.data as GitFile, shown) });
		const ready = () => { frame.accept.disabled = !info.remote || !info.target || !info.isNew && !info.commits.length && !tags.input.checked; force.disabled = frame.accept.disabled; };
		const show = async (id?: string) => {
			shown = id; for (const row of list.children) row.setAttribute('aria-selected', String((row as HTMLElement).dataset.id === (id ?? '')));
			const files = id ? await actions.files(id).catch(() => []) : info.files;
			if (shown === id) tree.show(gitFileRows(files, { module: request.module, directory: true }));
		};
		const reload = async (remote: string | null, target: string | null) => { try { frame.say(); info = await actions.read(remote, target); draw(); await show(); } catch (error) { frame.say((error as Error).message); } };
		const draw = () => {
			const head = gitPart(document, 'div', 'rb-gitd-push-head'), link = (text: string, label: string, run: (button: HTMLElement) => void) => { const button = gitPart(document, 'button', 'rb-gitd-link', text); button.type = 'button'; button.setAttribute('aria-label', label); button.addEventListener('click', event => { event.stopPropagation(); run(button); }); return button; };
			head.dataset.id = '';
			head.append(`${info.branch ?? info.source.slice(0, 8)} → `, info.remote ? link(info.remote, 'Remote', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Remotes', info.remotes.map(name => ({ title: name, run: () => void reload(name, info.target) }))); })
				: link('Define remote', 'Define remote', () => void actions.addRemote().then(done => { if (done) void reload(null, info.target); })));
			if (info.remote) head.append(' : ', link(info.target ?? '', 'Target branch', button => {
				const input = gitInput(document, info.target ?? '', 'Target branch'); input.className = 'rb-gitd-target'; button.replaceWith(input); input.focus(); input.select();
				const leave = (keep: boolean) => { if (!input.isConnected) return; if (keep && input.value.trim() && input.value.trim() !== info.target) void reload(info.remote, input.value.trim()); else draw(); };
				input.addEventListener('keydown', event => { if (event.key !== 'Enter' && event.key !== 'Escape') return; event.preventDefault(); event.stopPropagation(); leave(event.key === 'Enter'); }); input.addEventListener('blur', () => leave(true));
			}));
			if (info.remote && info.isNew) head.append(gitPart(document, 'span', 'rb-gitd-new', 'New'));
			list.replaceChildren(head, ...info.commits.map(commit => { const row = gitPart(document, 'div', 'rb-gitd-push-row', commit.subject); row.dataset.id = commit.id; row.title = commit.subject; return row; }));
			if (!info.commits.length) list.append(gitPart(document, 'div', 'rb-gitd-push-none', 'No commits to push'));
			for (const row of list.children) row.setAttribute('role', 'option');
			ready();
		};
		list.addEventListener('mousedown', event => { const row = (event.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (row && !(event.target as HTMLElement).closest('button, input')) { event.preventDefault(); list.focus(); void show(row.dataset.id || undefined); } });
		list.addEventListener('keydown', event => { const rows = [...list.querySelectorAll<HTMLElement>('[data-id]')], step = { ArrowDown: 1, ArrowUp: -1 }[event.key]; if (!step || event.target !== list) return; const next = rows[Math.max(0, Math.min(rows.length - 1, rows.findIndex(row => row.getAttribute('aria-selected') === 'true') + step))]; void show(next.dataset.id || undefined); event.preventDefault(); event.stopPropagation(); });
		const preview = gitButton(document, 'output', 'Show Details', () => { details = !details; preview.setAttribute('aria-pressed', String(details)); tree.node.hidden = !details; });
		preview.setAttribute('aria-pressed', 'true');
		const edit = gitButton(document, 'edit', 'Edit Source', () => undefined); edit.disabled = true;
		tools.append(gitButton(document, 'diff', 'Show Diff', () => { const row = tree.picked()[0] ?? tree.rows().find(item => item.file !== undefined); if (row?.data) actions.diff(row.data as GitFile, shown); }), edit, preview,
			gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
		side.append(tools, tree.node); body.classList.add('rb-gitd-push'); body.append(list, side);
		const tags = gitChoice(document, 'checkbox', 'Push tags:', false), which = gitPart(document, 'select', 'rb-dialog-input rb-gitd-short');
		for (const [value, text] of [['all', 'All'], ['branch', 'Current Branch']]) { const option = gitPart(document, 'option', '', text); option.value = value; which.append(option); }
		which.disabled = true; which.setAttribute('aria-label', 'Tags to push'); tags.input.addEventListener('change', () => { which.disabled = !tags.input.checked; ready(); });
		tags.row.classList.add('rb-gitd-again'); frame.accept.before(tags.row, which);
		const choice = (hard: boolean): GitPushChoice => ({ remote: info.remote!, target: info.target!, force: hard, tags: tags.input.checked ? which.value as 'all' | 'branch' : null });
		const force = gitButton(document, 'chevron-down', 'More push actions', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.right - 180, y: box.bottom + 2 }, 'Push', [{ title: 'Push', run: () => frame.finish(choice(false)) }, { title: 'Force Push', ...info.isProtected ? {} : { run: () => frame.finish(choice(true)) } }]); }, 'rb-gitd-split');
		frame.accept.after(force); draw(); void show();
		return { focus: list, read: () => choice(false) };
	});
}

// Rollback Changes (docs/desktop-03730-git-revision-rollback.md): the changes in a tree under Changes, all checked, a count of them,
// Delete local copies of added files, then Rollback and Close. A row checks or clears everything below it.
export function gitRollbackCount(files: readonly GitFile[]): string {
	const kinds: [string, (file: GitFile) => boolean][] = [['modified', file => file.status === 'M' || file.status === 'T'], ['renamed', file => file.status === 'R'],
		['added', file => file.status === 'A' || file.status === 'C'], ['deleted', file => file.status === 'D']];
	return kinds.map(([name, test]) => [files.filter(test).length, name] as const).filter(([count]) => count).map(([count, name]) => `${count} ${name}`).join(', ');
}
// checked: the files that start checked, all of them when it is not given. Rollback… of a folder checks the changes below it.
// lists: the changes of every changelist, below its name.
export function showGitRollback(host: GitDialogHost, request: { module?: string; files: readonly GitFile[]; checked?: readonly GitFile[]; lists?: readonly { key: string; name: string; files: readonly GitFile[] }[]; option?(name: string, value?: unknown): unknown }, actions: { diff(file: GitFile): void }): Promise<{ paths: string[]; deleteAdded: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ paths: string[]; deleteAdded: boolean }>(host, { title: 'Rollback Changes', width: 396, height: 571, ok: 'Rollback', cancel: 'Close' }, (body, frame) => {
		const group = gitGroupBy(host, request.module, request.option, () => regroup());
		const make = () => (request.lists ?? [{ key: 'changes', name: 'Changes', files: request.files }]).map(({ key, name, files }): GitTreeRow => ({ key, text: name, icon: 'list-tree', detail: gitCount(files.length, 'file'),
			rows: gitFileRows(files, { ...group.shape(), id: key === 'changes' ? '' : `${key}:` }) }));
		let tops = make();
		const all = (row: GitTreeRow): GitTreeRow[] => [row, ...(row.rows ?? []).flatMap(all)], leaves = (row: GitTreeRow) => all(row).filter(item => !item.rows);
		let rows = tops.flatMap(all), before = new Set(rows.map(row => row.key));
		const remove = gitChoice(document, 'checkbox', 'Delete local copies of added files', false);
		const files = () => rows.filter(row => !row.rows && tree.checked.has(row.key)).map(row => row.data as GitFile);
		// The count under the tree tells the checked changes; IntelliJ IDEA 2026.3 showed none while no change was checked.
		const ready = () => { const chosen = files(); frame.accept.disabled = !chosen.length; remove.input.disabled = !chosen.some(file => file.status === 'A' || file.status === 'C'); count.textContent = gitRollbackCount(chosen); };
		const tree = createGitTree(document, { label: 'Changes', checks: true, key: event => group.key(event), open: row => { if (row.data) actions.diff(row.data as GitFile); }, check: () => {
			const now = tree.checked;
			// The row the user turned decides for the rows below it; a row with rows below it is checked when all of them are.
			for (const row of rows) if (now.has(row.key) !== before.has(row.key)) for (const item of all(row)) if (now.has(row.key)) now.add(item.key); else now.delete(item.key);
			for (const row of [...rows].reverse()) if (row.rows) { if (leaves(row).every(item => now.has(item.key))) now.add(row.key); else now.delete(row.key); }
			before = new Set(now); tree.show(tops); ready();
		} });
		const check = (marked?: ReadonlySet<string>) => {
			tree.checked.clear(); for (const row of rows) if (!marked || !row.rows && marked.has((row.data as GitFile).path)) tree.checked.add(row.key);
			if (marked) for (const row of [...rows].reverse()) if (row.rows?.length && leaves(row).every(item => tree.checked.has(item.key))) tree.checked.add(row.key); before = new Set(tree.checked);
		};
		const regroup = () => { const kept = new Set(files().map(file => file.path)); tops = make(); rows = tops.flatMap(all); check(kept); tree.show(tops); ready(); };
		check(request.checked && new Set(request.checked.map(file => file.path)));
		const tools = gitPart(document, 'div', 'rb-gitd-tools');
		tools.append(gitButton(document, 'diff', 'Show Diff', () => { const row = tree.picked().find(item => item.data) ?? rows.find(item => item.data); if (row) actions.diff(row.data as GitFile); }), group.button,
			gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
		const count = gitPart(document, 'div', 'rb-gitd-rollback-count', gitRollbackCount(request.files));
		const box = gitPart(document, 'div', 'rb-gitd-rollback-tree'); box.append(tools, tree.node);
		body.classList.add('rb-gitd-rollback'); body.append(box, count, remove.row);
		tree.show(tops); const first = rows.find(row => !row.rows); if (first) tree.select(first.key); ready();
		return { focus: tree.node, read: () => {
			const chosen = files(); if (!chosen.length) return undefined;
			return { paths: [...new Set(chosen.flatMap(file => file.previous ? [file.path, file.previous] : [file.path]))], deleteAdded: !remove.input.disabled && remove.input.checked };
		} };
	});
}

// mark and text: what a row starts with, as the commits of --autosquash.
export interface GitRebaseRow { id: string; subject: string; author: string; message: string; mark?: GitRebaseMark; text?: string }
export interface GitRebaseStep { action: 'pick' | 'edit' | 'drop' | 'fixup'; id: string; message?: string }
type GitRebaseMark = 'pick' | 'edit' | 'drop' | 'squash' | 'fixup';
// Turns the rows of Rebasing Commits into the steps Git runs. A commit squashed into the one above it leaves its message there,
// a fixup does not. A message written by hand wins over both.
export function gitRebaseSteps(rows: readonly { id: string; message: string; mark: GitRebaseMark; text?: string }[]): GitRebaseStep[] {
	const steps: GitRebaseStep[] = [];
	for (let index = 0; index < rows.length; index++) {
		const row = rows[index];
		if (row.mark === 'drop') { steps.push({ action: 'drop', id: row.id }); continue; }
		const group = [row];
		const dropped: string[] = [];
		while (rows[index + 1] && ['squash', 'fixup', 'drop'].includes(rows[index + 1].mark)) {
			if (rows[index + 1].mark === 'drop') { if (!rows.slice(index + 2).some((item, at, rest) => ['squash', 'fixup'].includes(item.mark) && rest.slice(0, at).every(other => other.mark === 'drop'))) break; dropped.push(rows[++index].id); }
			else group.push(rows[++index]);
		}
		const message = row.text ?? (group.some(item => item.mark === 'squash') ? [row, ...group.filter(item => item.mark === 'squash')].map(item => item.message.trim()).join('\n\n') : undefined);
		group.forEach((item, at) => steps.push({ action: at ? 'fixup' : row.mark === 'edit' ? 'edit' : 'pick', id: item.id, ...(at === group.length - 1 && message !== undefined ? { message } : {}) }));
		steps.push(...dropped.map(id => ({ action: 'drop' as const, id })));
	}
	return steps;
}
/**
 * The commits as --autosquash orders them: fixup! and squash! go behind the commit that they name, by its title, its hash or the beginning of its title,
 * and amend! also brings the message. The ones that name no earlier commit of the list stay where they are.
 */
export function gitRebaseFolded(rows: readonly GitRebaseRow[]): GitRebaseRow[] {
	const groups: GitRebaseRow[][] = [];
	for (const row of rows) {
		const kind = /^(fixup|squash|amend)! /u.exec(row.subject)?.[1], name = row.subject.replace(/^(?:(?:fixup|squash|amend)! )+/u, '').trim();
		const target = kind && (groups.find(([first]) => first.subject === name) ?? (/^[0-9a-f]{4,64}$/u.test(name) ? groups.find(([first]) => first.id.startsWith(name)) : undefined) ?? (name ? groups.find(([first]) => first.subject.startsWith(name)) : undefined));
		if (!target) { groups.push([row]); continue; }
		target.push({ ...row, mark: kind === 'squash' ? 'squash' : 'fixup' });
		const text = kind === 'amend' ? row.message.split('\n').slice(1).join('\n').trim() : ''; if (text) target[0] = { ...target[0], text };
	}
	return groups.flat();
}
// Rebasing Commits, oldest commit first.
export function showGitRebase(host: GitDialogHost, commits: readonly GitRebaseRow[], actions: { files(id: string): Promise<GitFile[]>; diff(file: GitFile, id: string): void; module?: string }): Promise<GitRebaseStep[] | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Rebasing Commits', width: 1016, height: 650, ok: 'Start Rebasing', help: true }, (body, frame) => {
		const rows = commits.map(commit => ({ ...commit, mark: commit.mark ?? 'pick' as GitRebaseMark, text: commit.text }));
		let chosen = new Set<string>(), lead = -1;
		const left = gitPart(document, 'div', 'rb-gitd-rebase-left'), right = gitPart(document, 'div', 'rb-gitd-rebase-right'), tools = gitPart(document, 'div', 'rb-gitd-tools'), list = gitPart(document, 'div', 'rb-gitd-rebase-list'), note = gitPart(document, 'div', 'rb-gitd-rebase-details', 'Commit details');
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-multiselectable', 'true'); list.setAttribute('aria-label', 'Commits');
		const tree = createGitTree(document, { label: 'Changed files', empty: 'No differences', open: row => lead >= 0 && actions.diff(row.data as GitFile, rows[lead].id) });
		const at = () => rows.flatMap((row, index) => chosen.has(row.id) ? [index] : []);
		const word = (className: string, text: string, run: () => void) => { const button = gitPart(document, 'button', `rb-dialog-button rb-gitd-word ${className}`, text); button.type = 'button'; button.addEventListener('click', run); return button; };
		const mark = (kind: GitRebaseMark) => { for (const index of at()) rows[index].mark = kind === 'pick' || index || kind === 'drop' || kind === 'edit' ? kind : 'pick'; draw(); };
		const move = (step: number) => {
			const places = at(), order = step < 0 ? places : [...places].reverse();
			if (step < 0 ? places[0] === 0 : places.at(-1) === rows.length - 1) return;
			const held = rows[lead]; for (const index of order) rows.splice(index + step, 0, ...rows.splice(index, 1));
			if (rows[0] && ['squash', 'fixup'].includes(rows[0].mark)) rows[0].mark = 'pick'; lead = rows.indexOf(held); draw();
		};
		// Several rows join the first of them; a single one joins the row above.
		const squash = (kind: 'squash' | 'fixup') => {
			const places = at(); if (!places.length) return;
			if (places.length > 1) { const [first, ...rest] = places, moved = rest.map(index => rows[index]); for (const row of moved) { rows.splice(rows.indexOf(row), 1); row.mark = kind; } rows.splice(first + 1, 0, ...moved); if (rows[first].mark === 'drop') rows[first].mark = 'pick'; }
			else if (places[0] > 0) rows[places[0]].mark = kind;
			draw();
		};
		const reword = async () => { const row = rows[lead]; if (!row) return; const text = await showGitMessage(host, { title: 'Reword', caption: `Message of ${row.id.slice(0, 8)} by ${row.author}`, message: row.text ?? row.message }); if (text !== undefined) { row.text = text; if (row.mark === 'drop') row.mark = 'pick'; draw(); } };
		const up = gitButton(document, 'arrow-up', 'Move Up', () => move(-1)), down = gitButton(document, 'arrow-down', 'Move Down', () => move(1)), pick = gitButton(document, 'discard', 'Pick', () => { for (const index of at()) rows[index].text = undefined; mark('pick'); }), stop = gitButton(document, 'debug-pause', 'Stop to Edit', () => mark('edit'));
		const rewordButton = word('', 'Reword', () => void reword()), squashButton = word('rb-gitd-word-split', 'Squash', () => squash('squash')), dropButton = word('', 'Drop', () => mark('drop'));
		const more = gitButton(document, 'chevron-down', 'Fixup', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left - 60, y: box.bottom + 2 }, 'Squash', [{ title: 'Squash', run: () => squash('squash') }, { title: 'Fixup', run: () => squash('fixup') }]); }, 'rb-gitd-split');
		tools.append(up, down, pick, stop, gitPart(document, 'span', 'rb-gitw-bar'), rewordButton, squashButton, more, dropButton);
		const show = async () => {
			const row = rows[lead];
			note.replaceChildren(...row ? [gitPart(document, 'div', 'rb-gitw-message', row.text ?? row.message), gitPart(document, 'div', '', `${row.id.slice(0, 8)} ${row.author}`)] : ['Commit details']); note.classList.toggle('rb-gitd-empty', !row);
			const files = row ? await actions.files(row.id).catch(() => []) : []; if (rows[lead] === row) tree.show(gitFileRows(files, { module: actions.module, directory: true }));
		};
		const draw = () => {
			list.replaceChildren(...rows.map(row => {
				const line = gitPart(document, 'div', `rb-gitd-rebase-row rb-gitd-${row.mark}`); line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(chosen.has(row.id))); line.dataset.id = row.id;
				line.append(gitPart(document, 'span', 'rb-gitd-dot'), gitPart(document, 'span', 'rb-gitd-subject', (row.text ?? row.message).split('\n')[0] || row.subject));
				if (row.mark !== 'pick' || row.text !== undefined) line.append(gitPart(document, 'span', 'rb-gitd-kind', row.mark === 'pick' ? 'reword' : row.mark)); return line;
			}));
			const places = at();
			up.disabled = !places.length || places[0] === 0; down.disabled = !places.length || places.at(-1) === rows.length - 1; pick.disabled = !places.some(index => rows[index].mark !== 'pick' || rows[index].text !== undefined);
			stop.disabled = dropButton.disabled = !places.length; rewordButton.disabled = places.length !== 1; squashButton.disabled = more.disabled = !places.length || places.length === 1 && places[0] === 0;
			frame.accept.disabled = rows.every(row => row.mark === 'drop');
		};
		const choose = (index: number, event?: { ctrlKey: boolean; shiftKey: boolean }) => {
			const row = rows[index]; if (!row) return;
			if (event?.shiftKey && lead >= 0) { const [a, b] = [lead, index].sort((x, y) => x - y); chosen = new Set(rows.slice(a, b + 1).map(item => item.id)); }
			else if (event?.ctrlKey) { if (!chosen.delete(row.id)) chosen.add(row.id); lead = index; } else { chosen = new Set([row.id]); lead = index; }
			draw(); void show();
		};
		list.addEventListener('mousedown', event => { const line = (event.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (line) { event.preventDefault(); list.focus(); choose(rows.findIndex(row => row.id === line.dataset.id), event); } });
		list.addEventListener('dblclick', () => void reword());
		list.addEventListener('keydown', event => {
			const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
			if (step && event.altKey) move(step); else if (step) choose(Math.max(0, Math.min(rows.length - 1, lead + step)), event.shiftKey ? event : undefined); else if (event.key === 'F2') void reword(); else if (event.key === 'Delete') mark('drop'); else return;
			event.preventDefault(); event.stopPropagation();
		});
		const sideTools = gitPart(document, 'div', 'rb-gitd-tools');
		sideTools.append(gitButton(document, 'diff', 'Show Diff', () => { const row = tree.picked().find(item => item.data) ?? tree.rows().find(item => item.data); if (row && lead >= 0) actions.diff(row.data as GitFile, rows[lead].id); }), gitPart(document, 'span', 'rb-gitw-fill'),
			gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
		left.append(tools, list); right.append(sideTools, tree.node, note); body.classList.add('rb-gitd-rebase'); body.append(left, right); draw(); void show();
		return { focus: list, read: () => gitRebaseSteps(rows) };
	});
}
// The Pull…, Merge… and Rebase… dialogs of the Git menu: the Git command, what it takes, and the options chosen under "Modify options"
// (docs/desktop-03640-git-menu-dialogs.md, docs/desktop-03660-git-rebase-dialog.md). A chosen option is a tag under the command, or a
// field of its own; an option that does not go with a chosen one is off.
export interface GitRunOption { readonly flag: string; readonly text: string; readonly id?: string; readonly field?: boolean; readonly off?: boolean }
export interface GitRunOptions { readonly title: string; readonly rows: readonly (GitRunOption | '-')[]; readonly apart: readonly (readonly [string, string])[]; readonly message?: string }
export interface GitRunRequest {
	readonly title: string; readonly command: string; readonly ok: string; readonly width: number;
	readonly remotes?: { readonly value: string; readonly branches: Readonly<Record<string, readonly string[]>> };
	readonly branch: { readonly value: string; readonly list: readonly string[]; readonly placeholder?: string };
	readonly options: GitRunOptions;
}
export interface GitRunChoice { remote?: string; branch: string; options: string[]; message?: string }
export function gitRunApart(apart: GitRunOptions['apart'], chosen: readonly string[], flag: string): boolean {
	return !chosen.includes(flag) && apart.some(([one, other]) => one === flag && chosen.includes(other) || other === flag && chosen.includes(one));
}
const gitOptionId = (option: GitRunOption) => option.id ?? option.flag;
// Modify options at the right of ?, its list, and the tags of the chosen options.
function gitRunOptions(document: Document, frame: GitDialogFrame<unknown>, options: GitRunOptions, changed: () => void) {
	const chosen: string[] = [], tags = gitPart(document, 'div', 'rb-gitd-tags'), link = gitPart(document, 'button', 'rb-gitd-run-options', 'Modify options');
	const rows = options.rows.filter((row): row is GitRunOption => row !== '-');
	link.type = 'button'; link.setAttribute('aria-haspopup', 'listbox'); link.setAttribute('aria-expanded', 'false');
	frame.footer.insertBefore(link, frame.accept);
	let popup: HTMLElement | undefined;
	const off = (option: GitRunOption) => !!option.off || gitRunApart(options.apart, chosen, gitOptionId(option));
	const draw = () => {
		tags.replaceChildren(...rows.filter(option => !option.field && chosen.includes(gitOptionId(option))).sort((a, b) => chosen.indexOf(gitOptionId(a)) - chosen.indexOf(gitOptionId(b))).map(option => {
			const tag = gitPart(document, 'span', 'rb-gitd-tag'), drop = gitPart(document, 'button', 'rb-gitd-tag-drop codicon codicon-close');
			drop.type = 'button'; drop.setAttribute('aria-label', `Remove option ${option.flag}`); drop.addEventListener('click', () => toggle(gitOptionId(option)));
			tag.append(gitPart(document, 'span', '', option.flag), drop);
			return tag;
		}));
		tags.hidden = !tags.childElementCount;
		if (popup) for (const row of popup.querySelectorAll<HTMLButtonElement>('[role=option]')) {
			const option = rows.find(item => gitOptionId(item) === row.dataset.flag)!;
			row.setAttribute('aria-checked', String(chosen.includes(gitOptionId(option)))); row.disabled = off(option); row.setAttribute('aria-disabled', String(row.disabled));
		}
		changed();
	};
	function toggle(id: string) {
		const at = chosen.indexOf(id), option = rows.find(item => gitOptionId(item) === id);
		if (at >= 0) chosen.splice(at, 1); else if (option && !off(option)) chosen.push(id);
		draw();
	}
	const shut = (focus = true) => {
		if (!popup) return;
		popup.remove(); popup = undefined; link.setAttribute('aria-expanded', 'false');
		document.removeEventListener('mousedown', away, true);
		if (focus) link.focus();
	};
	const away = (event: MouseEvent) => { if (popup && !popup.contains(event.target as Node) && event.target !== link) shut(); };
	const open = () => {
		if (popup) { shut(); return; }
		popup = gitPart(document, 'div', 'rb-gitd-popup');
		popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', options.title); popup.setAttribute('aria-multiselectable', 'true');
		popup.append(gitPart(document, 'div', 'rb-gitd-popup-title', options.title));
		for (const option of options.rows) {
			if (option === '-') { popup.append(gitPart(document, 'div', 'rb-gitd-popup-line')); continue; }
			const row = gitPart(document, 'button', 'rb-gitd-popup-row');
			row.type = 'button'; row.dataset.flag = gitOptionId(option); row.setAttribute('role', 'option');
			row.append(gitPart(document, 'span', 'rb-gitd-popup-check codicon codicon-check'), gitPart(document, 'span', 'rb-gitd-popup-text', option.text), gitPart(document, 'span', 'rb-gitd-popup-flag', option.flag));
			row.addEventListener('click', () => toggle(gitOptionId(option)));
			popup.append(row);
		}
		popup.addEventListener('keydown', event => {
			const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=option]:not(:disabled)')], at = items.indexOf(document.activeElement as HTMLButtonElement);
			if (event.key === 'Escape') shut();
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
			else if (event.key === 'Enter' || event.key === ' ') { if (at >= 0) toggle(items[at].dataset.flag!); }
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		// Under the link and outside the dialog, as the originals show it.
		const place = link.getBoundingClientRect?.();
		if (place) { popup.style.left = `${place.left}px`; popup.style.top = `${place.bottom + 2}px`; }
		(frame.dialog.parentElement ?? frame.dialog).append(popup); link.setAttribute('aria-expanded', 'true');
		document.addEventListener('mousedown', away, true); endWithFocus(popup, () => shut(false), () => link.focus());
		draw(); popup.querySelector<HTMLButtonElement>('[role=option]:not(:disabled)')?.focus();
	};
	link.addEventListener('click', open);
	return { chosen, tags, draw, shut, has: (id: string) => chosen.includes(id) };
}
// When options change the size of these dialogs, the top left corner stays where it was, as the originals' windows do. The dialog
// stands in the middle of its backdrop, so a margin of the growth keeps that corner.
function gitKeepCorner(dialog: HTMLElement): () => void {
	let first: { width: number; height: number } | undefined;
	dialog.ownerDocument.defaultView?.requestAnimationFrame?.(() => { if (dialog.isConnected) first = { width: dialog.offsetWidth, height: dialog.offsetHeight }; });
	return () => {
		if (!first) return;
		dialog.style.marginTop = dialog.style.marginLeft = '';
		const wider = dialog.offsetWidth - first.width, taller = dialog.offsetHeight - first.height;
		dialog.style.marginTop = taller ? `${taller}px` : ''; dialog.style.marginLeft = wider ? `${wider}px` : '';
	};
}
// An editable field with suggestions, as the originals' combo boxes with completion.
const gitSuggest = (document: Document, value: string, label: string, placeholder: string, list: readonly string[]) => {
	const input = gitInput(document, value, label), names = gitPart(document, 'datalist');
	names.id = `rb-gitd-run-${Math.random().toString(36).slice(2)}`; input.setAttribute('list', names.id); input.placeholder = placeholder;
	const fill = (items: readonly string[]) => names.replaceChildren(...items.map(name => { const option = gitPart(document, 'option'); option.value = name; return option; }));
	fill(list);
	return { input, names, fill };
};
export function showGitRun(host: GitDialogHost, request: GitRunRequest): Promise<GitRunChoice | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<GitRunChoice>(host, { title: request.title, width: request.width, ok: request.ok, help: true }, (body, frame) => {
		const line = gitPart(document, 'div', 'rb-gitd-run'), command = gitPart(document, 'span', 'rb-gitd-run-command', request.command);
		const remote = request.remotes ? gitPart(document, 'select', 'rb-dialog-input rb-gitd-run-remote') : undefined;
		if (remote && request.remotes) {
			remote.setAttribute('aria-label', 'Remote');
			remote.append(...Object.keys(request.remotes.branches).map(name => { const option = gitPart(document, 'option', '', name); option.value = name; option.selected = name === request.remotes!.value; return option; }));
			// A repository without remotes shows None, as DataGrip does.
			if (!remote.options.length) { const none = gitPart(document, 'option', '', 'None'); none.value = ''; remote.append(none); remote.classList.add('rb-gitd-run-none'); }
		}
		const branch = gitSuggest(document, request.branch.value, 'Branch', request.branch.placeholder ?? '', request.branch.list);
		branch.input.classList.add('rb-gitd-run-branch');
		const fill = () => { if (remote && request.remotes) branch.fill(request.remotes.branches[remote.value] ?? []); };
		line.append(command, ...remote ? [remote] : [], branch.input, branch.names);
		const words = gitPart(document, 'div', 'rb-gitd-run-message'), message = gitPart(document, 'textarea', 'rb-dialog-input');
		message.spellcheck = false; message.setAttribute('aria-label', 'Commit message');
		words.append(gitPart(document, 'label', 'rb-gitd-run-caption', 'Commit message:'), message);
		const wants = () => !!request.options.message && options.has(request.options.message), keep = gitKeepCorner(frame.dialog);
		const check = () => {
			words.hidden = !wants();
			frame.accept.disabled = !branch.input.value.trim() || !!remote && !remote.value || wants() && !message.value.trim();
			keep();
		};
		const options = gitRunOptions(document, frame as GitDialogFrame<unknown>, request.options, check);
		body.classList.add('rb-gitd-run-body'); body.append(line, options.tags, words);
		remote?.addEventListener('change', () => { fill(); check(); });
		for (const input of [branch.input, message]) input.addEventListener('input', check);
		fill(); options.draw();
		return { focus: branch.input, read: () => {
			check(); if (frame.accept.disabled) return undefined;
			options.shut(false);
			return { ...remote ? { remote: remote.value } : {}, branch: branch.input.value.trim(), options: [...options.chosen], ...wants() ? { message: message.value.trim() } : {} };
		} };
	});
}
export interface GitRebaseChoice { upstream?: string; onto?: string; branch?: string; options: string[] }
// Rebase…: "Select another branch to rebase" adds the source branch beside the base; --onto puts the new base on the first line and the
// old base with the source branch on a second. --root needs no base.
export function showGitRebaseRun(host: GitDialogHost, request: { branches: readonly string[]; options: GitRunOptions }): Promise<GitRebaseChoice | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<GitRebaseChoice>(host, { title: 'Rebase', width: 495, ok: 'Rebase', help: true }, (body, frame) => {
		const first = gitPart(document, 'div', 'rb-gitd-run'), second = gitPart(document, 'div', 'rb-gitd-run rb-gitd-run-second'), command = gitPart(document, 'span', 'rb-gitd-run-command', 'git rebase');
		const onto = gitPart(document, 'span', 'rb-gitd-run-command rb-gitd-run-onto', '--onto'), mark = gitPart(document, 'span', 'rb-gitd-run-mark codicon codicon-question');
		mark.title = 'The commits after the old base move onto the new base'; onto.append(mark);
		const upstream = gitSuggest(document, '', 'Base', 'branch or hash', request.branches), fresh = gitSuggest(document, '', 'New base', 'new base (branch or hash)', request.branches);
		const source = gitSuggest(document, '', 'Source branch', 'source branch', request.branches);
		for (const field of [upstream, fresh, source]) field.input.classList.add('rb-gitd-run-branch');
		let options: ReturnType<typeof gitRunOptions> | undefined;
		const keep = gitKeepCorner(frame.dialog);
		const check = () => {
			if (!options) return;
			const moving = options.has('--onto'), other = options.has('branch'), root = options.has('--root');
			frame.accept.disabled = !root && !upstream.input.value.trim() || moving && !fresh.input.value.trim() || other && !source.input.value.trim();
			keep();
		};
		// The fields move only when the options change: moving a field while it is typed in would take its focus away.
		const place = () => {
			if (!options) return;
			const moving = options.has('--onto'), other = options.has('branch'), root = options.has('--root');
			upstream.input.placeholder = moving ? 'old base (branch or hash)' : 'branch or hash'; upstream.input.disabled = root;
			first.replaceChildren(command, ...moving ? [onto, fresh.input] : [upstream.input, ...other ? [source.input] : []], upstream.names, fresh.names, source.names);
			second.replaceChildren(...moving ? [upstream.input, ...other ? [source.input] : []] : []); second.hidden = !moving;
			frame.dialog.style.width = `${moving ? 630 : other ? 565 : 495}px`;
			check();
		};
		options = gitRunOptions(document, frame as GitDialogFrame<unknown>, request.options, place);
		body.classList.add('rb-gitd-run-body'); body.append(first, second, options.tags);
		for (const field of [upstream, fresh, source]) field.input.addEventListener('input', check);
		options.draw();
		return { focus: upstream.input, read: () => {
			check(); if (frame.accept.disabled || !options) return undefined;
			options.shut(false);
			const has = options.has, value = (field: typeof upstream) => field.input.value.trim();
			return { ...!has('--root') ? { upstream: value(upstream) } : {}, ...has('--onto') ? { onto: value(fresh) } : {}, ...has('branch') ? { branch: value(source) } : {},
				options: options.chosen.filter(id => id !== 'branch' && id !== '--onto') };
		} };
	});
}
/** Paths affected in commit: what Validate of Reset Head tells of the commit that the text names. */
function showGitCommitPaths(host: GitDialogHost, commit: GitNamedCommit, module?: string): Promise<true | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<true>(host, { title: `Paths affected in commit ${gitShortId(commit.id)}`, width: 560, height: 420, cancel: null }, body => {
		const tree = createGitTree(document, { label: 'Changed files', empty: 'No changed files' }), message = gitPart(document, 'textarea', 'rb-dialog-input rb-gitd-paths-message');
		tree.show(gitFileRows(commit.files, { module, directory: true })); message.readOnly = true; message.value = commit.message.trim(); message.setAttribute('aria-label', 'Commit message');
		body.classList.add('rb-gitd-paths-of'); body.append(tree.node, message); return { focus: tree.node, read: () => true };
	});
}
export interface GitNamedCommit { id: string; message: string; files: GitFile[] }
// Reset HEAD… of the Git menu. validate: the commit that a text names.
export function showGitResetHead(host: GitDialogHost, request: { roots: readonly string[]; root: string; branch: string; module?: string; validate?(text: string): Promise<GitNamedCommit> }): Promise<{ root: string; mode: 'mixed' | 'soft' | 'hard'; commit: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Reset Head', width: 659, ok: 'Reset', help: true }, (body, frame) => {
		const root = gitRoots(document, request.roots, request.root), mode = gitPart(document, 'select', 'rb-dialog-input rb-gitd-reset-type');
		mode.append(...(['Mixed', 'Soft', 'Hard'] as const).map(label => { const option = gitPart(document, 'option', '', label); option.value = label.toLowerCase(); return option; }));
		const commit = gitInput(document, 'HEAD', 'To Commit'), validate = gitPart(document, 'button', 'rb-dialog-button', 'Validate'), box = gitPart(document, 'div', 'rb-gitd-browse');
		validate.type = 'button'; box.append(commit, validate);
		validate.addEventListener('click', () => {
			frame.say(); validate.disabled = true;
			void request.validate?.(commit.value.trim()).then(found => showGitCommitPaths(host, found, request.module), failure => frame.say((failure as Error).message)).finally(check);
		});
		body.classList.add('rb-gitd-wide'); body.append(gitField(document, 'Git Root:', root), gitField(document, 'Current Branch:', gitPart(document, 'span', 'rb-gitd-value', request.branch)),
			gitField(document, 'Reset Type:', mode), gitField(document, 'To Commit:', box));
		const check = () => { frame.accept.disabled = !commit.value.trim(); validate.disabled = frame.accept.disabled || !request.validate; };
		commit.addEventListener('input', () => { frame.say(); check(); }); check();
		return { focus: commit, read: () => commit.value.trim() ? { root: root.value, mode: mode.value as 'mixed' | 'soft' | 'hard', commit: commit.value.trim() } : undefined };
	});
}
// Stash Changes… of the Git menu. messages: those of the commits made here, the newest first, which Commit Message History offers.
export function showGitStash(host: GitDialogHost, request: { roots: readonly string[]; root: string; branch: string; messages?: readonly string[] }): Promise<{ root: string; message: string; keepIndex: boolean; untracked: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Stash', width: 656, ok: 'Create Stash', help: true }, body => {
		const root = gitRoots(document, request.roots, request.root), caption = gitPart(document, 'div', 'rb-gitd-stash-caption'), history = gitButton(document, 'history', 'Commit Message History', button => {
			const place = button.getBoundingClientRect();
			host.menu({ x: place.left, y: place.bottom + 2 }, 'Commit Message History', (request.messages ?? []).map(text => ({ title: text.trim().split(/\r?\n/)[0], run: () => { message.value = text; message.focus(); } })));
		});
		history.disabled = !request.messages?.length; caption.append(gitPart(document, 'span', '', 'Message:'), history);
		const message = gitPart(document, 'textarea', 'rb-dialog-input rb-gitd-stash-message'), keep = gitChoice(document, 'checkbox', 'Keep index', false), untracked = gitChoice(document, 'checkbox', 'Include untracked', false);
		message.spellcheck = false; message.setAttribute('aria-label', 'Message');
		const line = gitPart(document, 'div', 'rb-gitd-line'); line.append(keep.row, untracked.row);
		body.classList.add('rb-gitd-wide'); body.append(gitField(document, 'Git Root:', root), gitField(document, 'Current Branch:', gitPart(document, 'span', 'rb-gitd-value', request.branch)), caption, message, line);
		return { focus: message, read: () => ({ root: root.value, message: message.value.trim(), keepIndex: keep.input.checked, untracked: untracked.input.checked }) };
	});
}
// Unstash… of a stash. A new branch starts where the stash was made, with its index, and Git drops the stash then: the boxes don't count.
export interface GitUnstash { branch?: string; pop: boolean; index: boolean }
export function showGitUnstash(host: GitDialogHost, request: { project: string; branch: string; existing: readonly string[] }): Promise<GitUnstash | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<GitUnstash>(host, { title: `Unstash Changes in ${request.project}`, width: 335, ok: 'Apply Stash' }, (body, frame) => {
		const name = gitInput(document), pop = gitChoice(document, 'checkbox', 'Pop stash', false), index = gitChoice(document, 'checkbox', 'Reinstate index', false);
		pop.row.title = 'Takes the stash out of the list when its changes are back'; index.row.title = 'Stages again what was staged when the stash was made';
		const draw = () => {
			const branch = name.value.trim(), isTaken = request.existing.includes(branch);
			pop.input.disabled = index.input.disabled = !!branch; frame.accept.textContent = branch ? 'Branch' : pop.input.checked ? 'Pop Stash' : 'Apply Stash';
			frame.accept.disabled = isTaken; frame.say(isTaken ? `There is a branch ${branch} already` : undefined);
		};
		name.addEventListener('input', draw); pop.input.addEventListener('change', draw);
		body.classList.add('rb-gitd-unstash'); body.append(gitField(document, 'Current branch:', gitPart(document, 'span', 'rb-gitd-value', request.branch)), gitField(document, 'As new branch:', name), pop.row, index.row);
		return { focus: name, read: () => { const branch = name.value.trim(); return { ...branch ? { branch } : {}, pop: pop.input.checked, index: index.input.checked }; } };
	});
}
const gitRoots = (document: Document, roots: readonly string[], value: string) => {
	const select = gitPart(document, 'select', 'rb-dialog-input');
	select.setAttribute('aria-label', 'Git Root');
	select.append(...roots.map(root => { const option = gitPart(document, 'option', '', root); option.value = root; option.selected = root === value; return option; }));
	return select;
};
// END ROCKETBRAIN GIT DIALOGS
