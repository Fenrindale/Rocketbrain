import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { gitChoice, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { endWithFocus, projectOptionRows, showRecordedMenu, treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry, RecordedMenuRow } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN TREE KEYS
/** What the Project window's Options say about themselves, as the extension answers. */
export interface ProjectOptions { viewMode: string; groups: Record<'behavior' | 'appearance' | 'sortBy', { id: string; label: string; checked: boolean; enabled: boolean }[]> }
export interface TreeKeysHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	views(): readonly { id: string; label: string }[];
	view(): string;
	nesting(): void;
	/** Over which a window stands. */
	dialogs?(): Pick<GitDialogHost, 'root' | 'closeDialog'>;
}
const quickDigits = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The rows with the digit or the letter that chooses each, in order. */
export function numberedEntries(entries: RecordedMenuEntry[]): RecordedMenuEntry[] {
	let count = 0;
	return entries.map(entry => entry === '-' || 'caption' in entry ? entry : { ...entry, number: quickDigits[count++], ...entry.rows ? { rows: numberedEntries(entry.rows) } : {} });
}
const quickLabel = (group: string, title: string) => group === 'sortBy' && title !== 'Folders Always on Top' ? `Sort by ${title}` :
	group === 'appearance' && ['Members', 'Excluded Files', 'Visibility Icons', 'Scratches and Consoles'].includes(title) ? `Show ${title}` : title;
/** The Quick Actions popup of the Project view (Ctrl+Alt+Enter): the view and the options of the window (docs/desktop-04910-project-row-keys.md). */
export function projectQuickActions(options: ProjectOptions, views: readonly { id: string; label: string }[], view: string,
	act: { view(id: string): void; option(group: string, id: string, checked: boolean): void; nesting(): void; scopes(): void }): RecordedMenuEntry[] {
	const rows = (group: 'behavior' | 'appearance' | 'sortBy'): RecordedMenuEntry[] => projectOptionRows[group].map((title): RecordedMenuEntry => {
		if (typeof title !== 'string' || title === '-') return '-';
		if (title === 'File Nesting…') return { title, run: act.nesting };
		const found = options.groups[group]?.find(option => option.label === title), row: RecordedMenuRow = { title: quickLabel(group, title) };
		// A row the window has no option for stays off, as in its Options menu.
		return found ? { ...row, checked: found.checked, ...found.enabled ? { run: () => act.option(group, found.id, found.checked) } : {} } : row;
	});
	return numberedEntries([{ title: 'Change View', rows: views.map(item => ({ title: item.label, checked: item.id === view, run: () => act.view(item.id) })) }, '-', { title: 'Behavior', rows: rows('behavior') },
		{ title: 'Appearance', rows: [{ caption: 'Show' }, ...rows('appearance')] }, { title: 'Sort By', rows: rows('sortBy') }, { title: 'Edit Scopes…', run: act.scopes }]);
}
/** Whether a row of Database Explorer is a table or a view whose rows can be opened, by its kind (contextValue). One of a DDL data source has none. */
export const databaseRowHasData = (kind?: string): boolean => /^rocketbrain\.(?:(?:table|view)(?!Column)|jdbcObject(?:Table|View)|(?!ddl|catalog|schemaCatalog)\w+Object(?!ReadOnly))/u.test(kind ?? '');
export type DatabaseRowKind = 'folder' | 'source' | 'schema' | 'group' | 'object' | 'part';
/** What the chosen row of Database Explorer is, from the context keys `rocketbrain.databaseTreeRow` and `rocketbrain.databaseTreePlace`. */
export function databaseRowKind(row: unknown, place: unknown): DatabaseRowKind | undefined {
	if (row === 'folder' || row === 'source') return row;
	const name = /^\w+\.(\w+)/u.exec(String(place ?? ''))?.[1]; if (row !== 'other' || !name) return undefined;
	return name === 'schema' ? 'schema' : /^(?:table|view|routine)$/u.test(name) ? 'object' : /^(?:column|key|foreignKey|index|check|trigger)$/u.test(name) ? 'part' : 'group';
}
/** The Quick Actions popup of Database Explorer (Ctrl+Alt+Enter), as DataGrip has it for each kind of row (docs/desktop-04920-explorer-row-keys.md).
 *  `hasData`: Edit Data works on the row. `isConnected`: Deactivate has something to end (`rocketbrain.databaseSourceConnected`). Rows Rocketbrain has nothing for stay off. */
export function databaseQuickActions(kind: DatabaseRowKind, creates: RecordedMenuEntry[], options: RecordedMenuEntry[], hasData: boolean, run: (command: string) => void, isConnected = true): RecordedMenuEntry[] {
	const row = (title: string, key?: string, command?: string): RecordedMenuRow => ({ title, ...key ? { key } : {}, ...command ? { run: () => run(command) } : {} }), isThing = kind === 'object' || kind === 'part';
	const jump = row('Jump to Query Console…', 'Ctrl+Shift+F10', 'rocketbrain.db.tree.key.jump'), ddl = row('Go to DDL', 'Ctrl+B', isThing ? 'rocketbrain.db.tree.goToDdl' : undefined);
	const compare = row(isThing || kind === 'schema' ? 'Compare Schema Structure With…' : 'Compare Schema Structure', 'Ctrl+D');
	return numberedEntries([{ title: 'New', rows: creates }, ...kind === 'source' ? [row('Properties', 'Ctrl+Alt+Shift+S', 'rocketbrain.db.tree.key.properties')] : [], '-',
		...kind === 'folder' ? [] : [row('Refresh', 'Ctrl+F5', 'rocketbrain.db.tree.refresh'), ...kind === 'source' ? [row('Deactivate', 'Ctrl+F2', isConnected ? 'rocketbrain.db.explorer.disconnectSource' : undefined)] : [], '-' as const, jump],
		...isThing ? [row('Edit Data', 'F4', hasData ? 'rocketbrain.db.tree.editData' : undefined)] : [], ...isThing || kind === 'schema' ? [ddl] : [], compare, '-', { title: 'View Options', rows: options }, row('Ask AIR')]);
}
export interface BookmarkKeysRequest { isRow?: boolean; used?: string[]; current?: string; description?: string }
export interface BookmarkKeysAnswer { key: string; description: string }
const bookmarkRows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', '']], bookmarkLetters = ['ABCDEFG', 'HIJKLMN', 'OPQRSTU', ' VWXYZ '];
/** Add Mnemonic Bookmark (Ctrl+F11): the digits and the letters as keys, and a description (docs/desktop-04910-project-row-keys.md). A typed or
 *  double-clicked key answers at once; a chosen one with Enter in the description. */
export function showBookmarkKeys(root: HTMLElement, anchor: { x: number; y: number; top: number }, request: BookmarkKeysRequest, back: () => void): { answer: Promise<BookmarkKeysAnswer | undefined>; close(): void } {
	const document = root.ownerDocument, page = document.defaultView!, used = new Set(request.used ?? []), title = 'Add Mnemonic Bookmark';
	const popup = gitPart(document, 'div', 'rb-numbered rb-bookmark-keys'), board = gitPart(document, 'div', 'rb-bookmark-board'), field = gitPart(document, 'input', 'rb-dialog-input'), legend = gitPart(document, 'div', 'rb-bookmark-legend'), keys = new Map<string, HTMLElement>();
	let settle!: (answer: BookmarkKeysAnswer | undefined) => void, isDone = false, chosen = request.current && /^[0-9A-Z]$/u.test(request.current) ? request.current : '1';
	const answer = new Promise<BookmarkKeysAnswer | undefined>(resolve => { settle = resolve; });
	const finish = (key?: string, isBack = true) => { if (isDone) return; isDone = true; popup.remove(); document.removeEventListener('pointerdown', outside, true); if (isBack) back(); settle(key ? { key, description: field.value.trim() } : undefined); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
	const choose = (key: string) => { chosen = key; for (const [name, item] of keys) item.setAttribute('aria-selected', String(name === key)); board.setAttribute('aria-activedescendant', keys.get(key)!.id); };
	const block = (rows: readonly (readonly string[] | string)[]) => {
		const made = gitPart(document, 'div', 'rb-bookmark-block');
		for (const row of rows) { const line = gitPart(document, 'div', 'rb-bookmark-line'); made.append(line); for (const key of row) {
			const item = gitPart(document, 'span', 'rb-bookmark-key', key.trim()); line.append(item); if (!key.trim()) { item.classList.add('rb-bookmark-gap'); continue; }
			item.id = `rb-bookmark-key-${key}`; item.setAttribute('role', 'option'); if (used.has(key)) item.classList.add('rb-bookmark-used'); if (key === request.current) item.classList.add('rb-bookmark-current');
			item.addEventListener('click', () => choose(key)); item.addEventListener('dblclick', () => finish(key)); keys.set(key, item);
		} }
		return made;
	};
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title); board.setAttribute('role', 'listbox'); board.setAttribute('aria-label', title); board.tabIndex = 0; board.append(block(bookmarkRows), block(bookmarkLetters));
	field.type = 'text'; field.maxLength = 200; field.placeholder = 'Description (Optional)'; field.setAttribute('aria-label', field.placeholder); field.value = request.description ?? '';
	const hint = gitPart(document, 'ul', 'rb-bookmark-hint'); hint.append(...['Type or double-click a key to set it at once', 'For a note, choose a key, write the note and press Enter'].map(text => gitPart(document, 'li', '', text)));
	legend.append(...[['used', 'Already used'], ['current', 'Current']].map(([name, text]) => gitPart(document, 'span', `rb-bookmark-is-${name}`, text)));
	popup.append(gitPart(document, 'div', 'rb-numbered-head', title), hint, board, field, legend); root.append(popup); choose(chosen);
	// The arrows go over the board as it is drawn; a gap leaves the key where it is.
	const move = (across: number, down: number) => {
		const lines = bookmarkRows.map((row, index) => [...row, ...bookmarkLetters[index]].map(key => key.trim())), row = lines.findIndex(line => line.includes(chosen)), column = lines[row].indexOf(chosen);
		for (let y = row + down, x = column + across; lines[y] && x >= 0 && x < lines[y].length; y += down, x += across) if (lines[y][x]) { choose(lines[y][x]); return; }
	};
	popup.addEventListener('keydown', event => {
		const isPlain = !event.ctrlKey && !event.altKey && !event.metaKey, inField = event.target === field, way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
		if (event.key === 'Escape') finish(); else if (event.key === 'Enter') finish(chosen); else if (event.key === 'Tab') (inField ? board : field).focus();
		else if (!inField && way) move(...way); else if (!inField && isPlain && /^[0-9a-z]$/iu.test(event.key)) finish(event.key.toUpperCase()); else { event.stopPropagation(); return; }
		event.preventDefault(); event.stopPropagation();
	});
	const { offsetWidth: width, offsetHeight: height } = popup; popup.style.left = `${Math.max(4, Math.min(anchor.x, page.innerWidth - width - 4))}px`; popup.style.top = `${anchor.y + height <= page.innerHeight - 4 ? anchor.y : Math.max(4, anchor.top - height)}px`;
	document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), back); board.focus(); return { answer, close: () => finish() };
}
export interface BookmarkListRequest { names?: readonly string[] }
/** Create Bookmark List: a name that no other list has, and whether the bookmarks that come from now on go there. */
export function showBookmarkList(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, { names = [] }: BookmarkListRequest): Promise<{ name: string; isDefault: boolean } | undefined> {
	let usual = 'New List'; for (let count = 1; names.includes(usual); count++) usual = `New List (${count})`;
	return gitDialog<{ name: string; isDefault: boolean }>(host, { title: 'Create Bookmark List', width: 362, ok: 'Create' }, (body, frame) => {
		const document = body.ownerDocument, field = gitInput(document, usual, 'Bookmark list'), label = gitPart(document, 'label', 'rb-bookmark-list'), choice = gitChoice(document, 'checkbox', 'Use as default list', false), help = gitPart(document, 'span', 'rb-bookmark-list-help codicon codicon-question');
		help.title = 'New bookmarks go to the default list.'; field.maxLength = 80; label.append(gitPart(document, 'span', '', 'Bookmark list:'), field); choice.row.append(help); body.append(label, choice.row);
		const check = () => { const name = field.value.trim(), isTaken = names.includes(name); frame.accept.disabled = !name || isTaken; frame.say(isTaken ? 'There is a list with this name.' : undefined); };
		field.addEventListener('input', check); field.setSelectionRange?.(0, usual.length); return { focus: field, read: () => ({ name: field.value.trim(), isDefault: choice.input.checked }) };
	});
}
/** Keys on a row of the Project view that only the workbench can answer. */
export function connectTreeKeys(host: TreeKeysHost): { dispose(): void } {
	let close: (() => void) | undefined, board: { close(): void } | undefined;
	// At the row, or at the caret of the editor. An empty answer says that the window was there and nothing was chosen.
	const keys = CommandsRegistry.registerCommand('rocketbrain.desktop.bookmarkKeys', (accessor: ServicesAccessor, request: BookmarkKeysRequest = {}) => {
		board?.close(); const row = request.isRow ? treeRowPlace(host.root) : undefined, service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), caret = editor?.getPosition();
		if (row) { const made = board = showBookmarkKeys(host.root, { x: row.left, y: row.bottom + 2, top: row.top }, request, row.back); return made.answer.then(answer => answer ?? {}); }
		const at = caret && editor!.getScrolledVisiblePosition(caret), box = editor?.getDomNode()?.getBoundingClientRect(); if (!editor || !at || !box) return undefined;
		const made = board = showBookmarkKeys(host.root, { x: box.left + at.left, y: box.top + at.top + at.height, top: box.top + at.top }, request, () => editor.focus()); return made.answer.then(answer => answer ?? {});
	});
	// An empty answer says here too that nothing was chosen.
	const lists = CommandsRegistry.registerCommand('rocketbrain.desktop.bookmarkList', (_, request: BookmarkListRequest = {}) => { const dialogs = host.dialogs?.(); return dialogs && showBookmarkList(dialogs, request).then(answer => answer ?? {}); });
	// A question of the extension with the box that stops it. An empty answer is Cancel.
	const questions = CommandsRegistry.registerCommand('rocketbrain.desktop.confirm', (_, request?: Parameters<typeof showGitConfirm>[1]) => { const dialogs = host.dialogs?.(); return dialogs && request && showGitConfirm(dialogs as GitDialogHost, request).then(answer => answer ?? {}); });
	const command = CommandsRegistry.registerCommand('rocketbrain.desktop.tree.quickActions', async () => {
		const row = treeRowPlace(host.root), options = row && await host.run<ProjectOptions>('rocketbrain.project.optionState'); if (!row || !options?.groups) return;
		const run = (id: string, ...args: unknown[]) => void host.run(id, ...args).then(row.back).catch(host.say); close?.();
		close = showRecordedMenu(host.root, { x: row.left, y: row.bottom + 2 }, 'Quick Actions', projectQuickActions(options, host.views(), host.view(), {
			view: id => run('rocketbrain.project.selectView', id), option: (group, id, checked) => run('rocketbrain.project.applyOption', { group, id, expectedViewMode: options.viewMode, expectedChecked: checked }),
			nesting: host.nesting, scopes: () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' }).catch(host.say) }));
	});
	return { dispose() { close?.(); board?.close(); command.dispose(); keys.dispose(); lists.dispose(); questions.dispose(); } };
}
// END ROCKETBRAIN TREE KEYS
