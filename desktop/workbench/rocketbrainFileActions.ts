import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN FILE ACTIONS
// Reformat File (Ctrl+Alt+Shift+L) and File Path (Ctrl+Alt+F12), laid out as IntelliJ IDEA and DataGrip 2026.3 show
// them (research/captures/original-dialogs-20261211).

export type ReformatFileScope = 'changes' | 'selection' | 'file';
export interface ReformatFileChoice {
	scope: ReformatFileScope;
	optimizeImports: boolean; rearrangeCode: boolean; codeCleanup?: boolean; doNotKeepLineBreaks?: boolean;
}
export interface ReformatFileRequest {
	fileName: string;
	mode: 'java' | 'database';
	hasSelection: boolean;
	underVersionControl: boolean;
}
export interface FileActionsHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}

export const reformatFileStorageKey = 'rocketbrain.workbench.reformatFile.v1';

// Options the originals offer. Rocketbrain runs Optimize imports, Code cleanup and Rearrange code for Java, and lays Java and SQL out without the line breaks
// that they have (docs/desktop-05030-java-layout.md, docs/desktop-05020-sql-layout.md); the others stay in place, unavailable.
const reformatFileOptionRows = (mode: 'java' | 'database') => mode === 'java'
	? [{ name: 'optimizeImports', label: 'Optimize imports' }, { name: 'rearrangeCode', label: 'Rearrange code' },
		{ name: 'codeCleanup', label: 'Code cleanup' }, { name: 'doNotKeepLineBreaks', label: 'Do not keep line breaks' }]
	: [{ name: 'codeCleanup', label: 'Code cleanup' }, { name: 'doNotKeepLineBreaks', label: 'Do not keep line breaks' }];

const dropLineBreaksCommands = ['rocketbrain.java.dropLineBreaks', 'rocketbrain.sql.dropLineBreaks'];

export function reformatFileCommands(choice: ReformatFileChoice, mode: 'java' | 'database', fileName = ''): string[] {
	const commands: string[] = [];
	if (mode === 'java' && choice.optimizeImports) commands.push('editor.action.organizeImports');
	// The cleanup knows the selection and the file, and so does rearranging.
	if (mode === 'java' && choice.codeCleanup && choice.scope !== 'changes' && /\.java$/iu.test(fileName)) commands.push('rocketbrain.java.inspections.cleanUpOpen');
	// Rearranging knows the selection and the file, not the lines that changed.
	if (mode === 'java' && choice.rearrangeCode && choice.scope !== 'changes') commands.push('rocketbrain.java.rearrangeCode');
	// The formatter of the extension leaves the line breaks out in the layout that comes next.
	if (choice.doNotKeepLineBreaks) commands.push(dropLineBreaksCommands[/\.java$/iu.test(fileName) ? 0 : 1]);
	commands.push(choice.scope === 'selection' ? 'editor.action.formatSelection'
		: choice.scope === 'changes' ? 'editor.action.formatChanges' : 'editor.action.formatDocument');
	return commands;
}

export async function reformatFile(commands: readonly string[], run: (id: string, ...args: unknown[]) => Promise<unknown>): Promise<void> {
	// Without a formatter of the extension nobody knows about line breaks, and the layout comes all the same.
	const isDrop = (id: string) => dropLineBreaksCommands.includes(id), drop = (id: string, isWanted: boolean) => run(id, isWanted).catch(() => undefined);
	try { for (const id of commands) await (isDrop(id) ? drop(id, true) : run(id)); }
	// The formatter is asked for nothing when no line has changed, and the next layout of the file is another matter.
	finally { for (const id of commands.filter(isDrop)) await drop(id, false); }
}

/** What Reformat Code needs of the text in an editor. */
interface ReformatText { getLanguageId(): string; getVersionId(): number; getLinesContent(): string[]; isDisposed(): boolean }
export interface ReformatCodeHost {
	editor(): { getModel(): ReformatText | null; getSelection(): { isEmpty(): boolean } | null } | null | undefined;
	run(id: string, ...args: unknown[]): Promise<unknown>;
	setting(key: string): unknown;
	/** How many lines are different in two texts, where somebody knows. */
	count(before: readonly string[], after: readonly string[]): Promise<number | undefined>;
	/** Words at the caret, the last line fainter than the others. */
	say(lines: string[]): void;
}
const layoutLanguages = ['java', 'sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'];
/**
 * Reformat Code: it says at the caret how many lines it changed. With "Reformat again to remove custom line breaks" of Smart Keys a second time
 * on the text that it left behind lays Java and SQL out without the line breaks that are there. A moved caret makes no difference.
 */
export function reformatCode(host: ReformatCodeHost): () => Promise<void> {
	let last: { readonly text: ReformatText; readonly version: number } | undefined;
	return async () => {
		const editor = host.editor(), text = editor?.getModel(); if (!editor || !text) return;
		const language = layoutLanguages.indexOf(text.getLanguageId()), canDrop = language >= 0 && host.setting('rocketbrain.editor.smartKeys.reformatAgain') === true;
		const isAgain = canDrop && last?.text === text && last.version === text.getVersionId(), before = text.getLinesContent(); last = undefined;
		await reformatFile([...isAgain ? [dropLineBreaksCommands[language ? 1 : 0]] : [], editor.getSelection()?.isEmpty() === false ? 'editor.action.formatSelection' : 'editor.action.formatDocument'], host.run);
		if (text.isDisposed() || editor.getModel() !== text) return;
		const after = text.getLinesContent(), isSame = before.length === after.length && before.every((line, index) => line === after[index]); if (canDrop && !isAgain) last = { text, version: text.getVersionId() };
		const count = isSame ? 0 : await host.count(before, after).catch(() => undefined); if (!isSame && !count) return;
		host.say([count ? `${count} ${count === 1 ? 'line' : 'lines'} changed` : 'No line had to change', ...canDrop && !isAgain ? ['Once more leaves out your own line breaks'] : [], 'Reformat File: Ctrl+Alt+Shift+L']);
	};
}

function readReformatFileSettings(host: FileActionsHost): { optimizeImports: boolean; rearrangeCode: boolean; codeCleanup: boolean; doNotKeepLineBreaks: boolean; changes: boolean } {
	try {
		const saved = JSON.parse(host.storage?.getItem(reformatFileStorageKey) ?? '{}');
		return { optimizeImports: saved?.optimizeImports === true, rearrangeCode: saved?.rearrangeCode === true, codeCleanup: saved?.codeCleanup === true, doNotKeepLineBreaks: saved?.doNotKeepLineBreaks === true, changes: saved?.changes === true };
	} catch { return { optimizeImports: false, rearrangeCode: false, codeCleanup: false, doNotKeepLineBreaks: false, changes: false }; }
}

export function showReformatFileDialog(host: FileActionsHost, request: ReformatFileRequest): Promise<ReformatFileChoice | undefined> {
	if (host.closeDialog) return Promise.resolve(undefined);
	const document = host.root.ownerDocument;
	const previous = document.activeElement as HTMLElement | null;
	const saved = readReformatFileSettings(host);
	const title = `Reformat File: ${request.fileName.slice(0, 200)}`;
	const backdrop = host.element('div', 'rb-dialog-backdrop');
	const dialog = host.element('div', 'rb-dialog rb-reformat-file-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', title);
	const heading = host.element('h2', 'rb-dialog-title');
	heading.textContent = title;
	const group = (legend: string) => {
		const fieldset = host.element('fieldset', 'rb-dialog-group');
		const caption = host.element('legend', 'rb-dialog-group-title');
		caption.textContent = legend;
		fieldset.append(caption);
		return fieldset;
	};
	const choice = (type: 'radio' | 'checkbox', name: string, value: string, label: string, enabled: boolean) => {
		const row = host.element('label', 'rb-dialog-choice');
		const input = host.element('input', 'rb-dialog-choice-input');
		input.type = type; input.name = name; input.value = value; input.disabled = !enabled;
		const text = host.element('span', 'rb-dialog-choice-label');
		text.textContent = label;
		row.append(input, text);
		row.classList.toggle('rb-dialog-choice-disabled', !enabled);
		return { row, input };
	};
	const scope = group('Scope');
	const changes = choice('radio', 'rb-reformat-scope', 'changes', 'Only changes uncommitted to VCS', request.underVersionControl);
	const selection = choice('radio', 'rb-reformat-scope', 'selection', 'Selected text', request.hasSelection);
	const file = choice('radio', 'rb-reformat-scope', 'file', 'Whole file', true);
	(request.hasSelection ? selection : saved.changes && request.underVersionControl ? changes : file).input.checked = true;
	scope.append(changes.row, selection.row, file.row);
	const options = group('Options');
	const grid = host.element('div', 'rb-dialog-option-grid');
	const optionInputs = new Map<string, HTMLInputElement>(), usable = new Map<string, boolean>([['optimizeImports', saved.optimizeImports], ['rearrangeCode', saved.rearrangeCode], ...(request.mode === 'java' && /\.java$/iu.test(request.fileName) ? [['codeCleanup', saved.codeCleanup] as [string, boolean]] : []), ...(/\.(?:java|sql)$/iu.test(request.fileName) ? [['doNotKeepLineBreaks', saved.doNotKeepLineBreaks] as [string, boolean]] : [])]);
	for (const option of reformatFileOptionRows(request.mode)) {
		const row = choice('checkbox', option.name, 'on', option.label, usable.has(option.name));
		row.input.checked = usable.get(option.name) === true;
		optionInputs.set(option.name, row.input);
		grid.append(row.row);
	}
	options.append(grid);
	const footer = host.element('div', 'rb-dialog-actions rb-dialog-actions-with-help');
	const help = host.element('button', 'rb-dialog-button rb-dialog-help');
	help.type = 'button'; help.textContent = '?'; help.disabled = true; help.setAttribute('aria-label', 'Help');
	const run = host.element('button', 'rb-dialog-button rb-dialog-primary');
	run.type = 'button'; run.textContent = 'Run';
	const cancel = host.element('button', 'rb-dialog-button');
	cancel.type = 'button'; cancel.textContent = 'Cancel';
	footer.append(help, run, cancel);
	dialog.append(heading, scope, options, footer);
	backdrop.append(dialog);
	host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (result?: ReformatFileChoice) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove();
			previous?.focus?.();
			resolve(result);
		};
		const close = () => finish();
		host.closeDialog = close;
		const accept = () => {
			const picked = [changes, selection, file].find(item => item.input.checked && !item.input.disabled)?.input.value as ReformatFileScope | undefined;
			const result: ReformatFileChoice = { scope: picked ?? 'file', optimizeImports: optionInputs.get('optimizeImports')?.checked === true,
				rearrangeCode: optionInputs.get('rearrangeCode')?.checked === true, codeCleanup: optionInputs.get('codeCleanup')?.checked === true, doNotKeepLineBreaks: optionInputs.get('doNotKeepLineBreaks')?.checked === true };
			try {
				host.storage?.setItem(reformatFileStorageKey, JSON.stringify({ optimizeImports: result.optimizeImports, rearrangeCode: result.rearrangeCode, codeCleanup: usable.has('codeCleanup') ? result.codeCleanup : saved.codeCleanup,
					doNotKeepLineBreaks: usable.has('doNotKeepLineBreaks') ? result.doNotKeepLineBreaks : saved.doNotKeepLineBreaks, changes: result.scope === 'changes' || (saved.changes && result.scope === 'selection') }));
			} catch { /* The choice still runs when the profile storage is unavailable. */ }
			finish(result);
		};
		run.addEventListener('click', accept);
		cancel.addEventListener('click', () => finish());
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation(); finish();
			} else if (event.key === 'Enter' && event.target !== cancel) {
				event.preventDefault(); event.stopPropagation(); accept();
			} else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')]
					.filter(item => !item.disabled && (!(item instanceof HTMLInputElement) || item.type !== 'radio' || item.checked));
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		[changes, selection, file].find(item => item.input.checked)?.input.focus();
	});
}

export interface FilePathRow { label: string; path: string; folder: boolean }

// The file, then each folder above it up to the drive or root, as the File Path popup lists them.
export function filePathRows(fsPath: string): FilePathRow[] {
	if (typeof fsPath !== 'string' || !fsPath || fsPath.length > 32768) return [];
	const windows = /^[a-zA-Z]:[\\/]/.test(fsPath) || fsPath.startsWith('\\\\');
	// Code OSS writes the drive letter in lower case; Windows and the originals show it in upper case.
	if (windows && /^[a-z]:/.test(fsPath)) fsPath = fsPath[0].toUpperCase() + fsPath.slice(1);
	const separator = windows ? '\\' : '/';
	const parts = fsPath.split(/[\\/]+/);
	if (parts.length > 1 && parts.at(-1) === '') parts.pop();
	const rows: FilePathRow[] = [];
	for (let index = parts.length - 1; index >= 0; index--) {
		const head = parts.slice(0, index + 1);
		if (!windows && index === 0) { rows.push({ label: '/', path: '/', folder: true }); break; }
		if (!head.at(-1)) continue;
		const path = windows && index === 0 ? head[0] + separator : head.join(separator);
		rows.push({ label: head.at(-1)!, path, folder: index < parts.length - 1 });
	}
	return rows.slice(0, 200);
}

export function showFilePathPopup(host: FileActionsHost, rows: FilePathRow[], anchor: { x: number; y: number }): Promise<FilePathRow | undefined> {
	if (!rows.length) return Promise.resolve(undefined);
	const document = host.root.ownerDocument;
	const view = document.defaultView;
	const previous = document.activeElement as HTMLElement | null;
	const popup = host.element('div', 'rb-file-path-popup');
	popup.setAttribute('role', 'dialog');
	popup.setAttribute('aria-label', 'Show in Explorer');
	const title = host.element('div', 'rb-file-path-title');
	title.textContent = 'Show in Explorer';
	const list = host.element('div', 'rb-file-path-list');
	list.setAttribute('role', 'listbox');
	list.setAttribute('aria-label', 'Show in Explorer');
	list.tabIndex = 0;
	const items = rows.map((row, index) => {
		const item = host.element('div', 'rb-file-path-row');
		item.setAttribute('role', 'option');
		item.id = `rb-file-path-row-${index}`;
		const icon = host.element('span', `codicon codicon-${row.folder ? 'folder' : 'file'}`);
		const label = host.element('span', 'rb-file-path-label');
		label.textContent = row.label;
		item.append(icon, label);
		list.append(item);
		return item;
	});
	popup.append(title, list);
	host.root.append(popup);
	const width = view?.innerWidth ?? 1024, height = view?.innerHeight ?? 768;
	popup.style.left = `${Math.max(4, Math.min(anchor.x, width - 160))}px`;
	popup.style.top = `${Math.max(4, Math.min(anchor.y, height - 48 - rows.length * 24))}px`;
	let selected = 0;
	const select = (index: number) => {
		selected = Math.max(0, Math.min(items.length - 1, index));
		items.forEach((item, position) => item.setAttribute('aria-selected', String(position === selected)));
		list.setAttribute('aria-activedescendant', items[selected].id);
		items[selected].scrollIntoView?.({ block: 'nearest' });
	};
	select(0);
	return new Promise(resolve => {
		let finished = false;
		const finish = (row?: FilePathRow, isBack = !row) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			popup.remove();
			if (isBack) previous?.focus?.();
			resolve(row);
		};
		const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.());
		items.forEach((item, index) => {
			item.addEventListener('mousemove', () => { if (selected !== index) select(index); });
			item.addEventListener('click', () => finish(rows[index]));
		});
		list.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? selected + 1 : event.key === 'ArrowUp' ? selected - 1
				: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
			if (move !== undefined) select(move);
			else if (event.key === 'Enter') finish(rows[selected]);
			else if (event.key === 'Escape') finish();
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		list.focus();
	});
}
// END ROCKETBRAIN FILE ACTIONS
