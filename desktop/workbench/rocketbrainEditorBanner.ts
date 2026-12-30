import { gitButton, gitDialog, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import { createDialectPage, validDialectDraft } from './rocketbrainDatabaseMiscPages.js';
import type { SqlDialectDraft, SqlDialectRun } from './rocketbrainDatabaseMiscPages.js';

// BEGIN ROCKETBRAIN EDITOR BANNER
// The banner IntelliJ IDEA 2026.3 shows above a Java file of a project without a JDK, "Project JDK is not defined"
// with Setup SDK at its right end, and what Setup SDK opens: a list of the JDKs found, Download JDK… and Add JDK from
// disk…, and the Download JDK dialog (research/captures/original-dialogs-20261211, idea-no-jdk-frame.png,
// idea-setup-sdk-popup.png, idea-download-jdk.png).
// The banner DataGrip 2026.3 shows above an SQL file of the project with neither a dialect nor a data source, its "Change dialect to…"
// dialog, SQL Dialects, and the list behind its gear (docs/desktop-04130-sql-dialect-banner.md).

export interface EditorBannerHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}
// more: the links after the first one; gear: the button with the options at the right end.
export interface EditorBannerSpec { readonly state: 'jdk' | 'conflict' | 'dialect' | 'schema'; readonly text: string; readonly link: string; readonly more?: readonly string[]; readonly gear?: boolean }
export interface SdkPopupJdk { readonly label: string; readonly path: string }
export type SdkPopupChoice = { readonly kind: 'jdk'; readonly path: string } | { readonly kind: 'download' } | { readonly kind: 'disk' };
export interface DownloadJdkInfo { readonly version: string; readonly vendor: string; readonly location: string }

// The Java extension publishes 'jdk' while no JDK is chosen or found.
export const javaSdkBannerKey = 'rocketbrain.java.sdkBanner';
export const editorBannerHeight = 32;

export function javaSdkBannerSpec(state: unknown): EditorBannerSpec | undefined {
	if (state === 'jdk') return { state, text: 'Project JDK is not defined', link: 'Setup SDK' };
	return undefined;
}

// The banner above a file that a Git merge left unmerged, in both modes (docs/desktop-03830-git-merge-state.md). The extension
// keeps the paths of those files, as the paths of their URIs in lower case.
export const gitConflictFilesKey = 'rocketbrain.git.conflictFiles';
export const gitConflictBanner: EditorBannerSpec = { state: 'conflict', text: 'File has unresolved merge conflicts', link: 'Resolve conflicts…' };
export function gitConflictBannerApplies(path: unknown, files: unknown): boolean {
	return typeof path === 'string' && Array.isArray(files) && files.includes(path.toLowerCase());
}

// The extension keeps the paths of the open SQL files of the project that have neither a dialect nor a data source, in lower case.
// Cancel takes the banner away from a file until the window closes, as DataGrip 2026.3 kept it away after the file was opened again.
export const sqlDialectBannerKey = 'rocketbrain.db.dialectBannerFiles';
export const sqlDialectBanner: EditorBannerSpec = { state: 'dialect', text: 'SQL dialect is not configured.', link: 'Change dialect to…', more: ['Cancel'], gear: true };
export function sqlDialectBannerApplies(path: unknown, files: unknown, mode: string, cancelled: ReadonlySet<string>): boolean {
	if (mode !== 'database' || typeof path !== 'string' || !Array.isArray(files)) return false;
	const key = path.toLowerCase();
	return files.includes(key) && !cancelled.has(key);
}
// Above a query console, or a file with a data source, that stands in a schema nobody read. The toolbar knows when, and puts itself under it
// (rocketbrainSqlConsoleToolbar.ts).
export const sqlSchemaBanner: EditorBannerSpec = { state: 'schema', text: 'Current schema is not introspected.', link: 'Introspect schema' };
// The rows behind the gear, as DataGrip 2026.3 listed them for its inspection about the dialect. act: what a row does; one without it is off.
// A comment above a statement does nothing to this inspection, in the original either, since it is about the whole file.
export interface BannerOption { readonly label: string; readonly icon?: string; readonly act?: 'settings' | 'run' | 'quiet' | 'disable' | 'suppress' }
export const sqlDialectOptionRows: readonly BannerOption[] = [
	{ label: 'Edit inspection profile setting', icon: 'gear', act: 'settings' }, { label: 'Run inspection on…', act: 'run' }, { label: 'Disable highlighting, keep fix', act: 'quiet' },
	{ label: 'Disable inspection', icon: 'close', act: 'disable' }, { label: 'Suppress for file', act: 'suppress' }, { label: 'Suppress for statement' },
];
/** Does what a row says about the file of the banner. True when that opened a window, which has the focus then. */
export async function runSqlDialectOption(act: BannerOption['act'], uri: string, run: (command: string, argument: object) => Promise<unknown>): Promise<boolean> {
	const inspection = 'SqlDialectInspection';
	if (act === 'settings') await run('rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections', inspection });
	else if (act === 'run') await run('rocketbrain.java.runInspection', { inspection });
	else if (act) await run('rocketbrain.java.inspections.live', { do: act, uri, id: inspection, ...act === 'suppress' ? { start: 0, where: 'file' } : {} });
	return act === 'settings' || act === 'run';
}
/** What a press on the SQL dialect banner does (docs/desktop-04130-sql-dialect-banner.md): Change dialect to… opens SQL Dialects with the file first,
 * Cancel takes the banner away from the file until the window closes, and the gear lists the options of the inspection. True as in runSqlDialectOption. */
export async function runSqlDialectBanner(host: EditorBannerHost, press: { link: HTMLElement; banner: HTMLElement; index: number; uri: string }, act: {
	cancel(): void; focus(): void; gone(): boolean; run(command: string, argument: unknown): Promise<unknown> }): Promise<boolean | void> {
	const { link, banner, index, uri } = press;
	if (index === 1) { act.cancel(); return; }
	if (index !== -1) { await act.run('rocketbrain.db.sqlDialects.dialog', uri); return; }
	const gear = link.getBoundingClientRect(), box = banner.getBoundingClientRect();
	const row = await showBannerOptions(host, sqlDialectOptionRows, { right: Math.round(gear.right), y: Math.round(box.bottom + 1) });
	if (!row || act.gone()) return;
	act.focus();
	return runSqlDialectOption(row.act, uri, act.run);
}

// The originals show it on Java files only, and only in an IntelliJ IDEA window.
export function javaSdkBannerApplies(path: unknown, mode: string): boolean {
	return mode === 'java' && typeof path === 'string' && /\.java$/i.test(path);
}

// What stands beside the text of an editor, the banner above it or the annotations at its left, takes the room from the editor: it is
// laid out that much smaller, so no line and no column hides under it. Both can be there at once.
interface EditorInsetTarget { getContainerDomNode(): HTMLElement; getLayoutInfo(): { readonly width: number; readonly height: number }; layout(dimension?: EditorInsetSize, postponeRendering?: boolean): void }
type EditorInsetSize = { width: number; height: number };
const editorInsets = new WeakMap<object, { top: number; left: number; outer?: EditorInsetSize; restore(): void }>();
export function setEditorInset(editor: object, side: 'top' | 'left', size: number): void {
	const target = editor as EditorInsetTarget, container = target.getContainerDomNode();
	let inset = editorInsets.get(editor);
	if (!inset) {
		if (!size) return;
		const ownLayout = Object.prototype.hasOwnProperty.call(target, 'layout'), original = target.layout, created = { top: 0, left: 0, outer: undefined as EditorInsetSize | undefined, restore: () => { } };
		const layout: EditorInsetTarget['layout'] = (dimension, postponeRendering) => {
			// Without a size the editor measures its container, which includes what stands beside it.
			const measured = dimension ?? (container.clientHeight > 0 ? { width: container.clientWidth, height: container.clientHeight } : undefined);
			if (measured) created.outer = { width: measured.width, height: measured.height };
			original.call(editor, measured && { width: Math.max(0, measured.width - created.left), height: Math.max(0, measured.height - created.top) }, postponeRendering);
		};
		target.layout = layout;
		created.restore = () => {
			if (target.layout !== layout) return;
			if (ownLayout) target.layout = original;
			else delete (target as { layout?: unknown }).layout;
		};
		const current = target.getLayoutInfo();
		if (current.height > 0) created.outer = { width: current.width, height: current.height };
		editorInsets.set(editor, inset = created);
	}
	if (inset[side] === size) return;
	inset[side] = size;
	container.style.setProperty(`--rb-editor-${side}`, `${size}px`);
	container.classList.toggle(`rb-editor-inset-${side}`, size > 0);
	if (!inset.top && !inset.left) { inset.restore(); editorInsets.delete(editor); }
	if (inset.outer) target.layout(inset.outer);
}

// onLink gets the place of the link: 0 for the first one, then the ones of more, and -1 for the gear.
export function createEditorBanner(host: EditorBannerHost, spec: EditorBannerSpec, onLink: (link: HTMLButtonElement, index: number) => void): HTMLElement {
	const banner = host.element('div', 'rb-editor-banner');
	banner.setAttribute('role', 'status');
	banner.setAttribute('data-state', spec.state);
	const icon = host.element('span', 'codicon codicon-warning rb-editor-banner-icon');
	icon.setAttribute('aria-hidden', 'true');
	const text = host.element('span', 'rb-editor-banner-text');
	text.textContent = spec.text;
	banner.append(icon, text);
	[spec.link, ...spec.more ?? []].forEach((label, index) => {
		const link = host.element('button', 'rb-editor-banner-link');
		link.type = 'button';
		link.textContent = label;
		link.addEventListener('click', () => onLink(link, index));
		banner.append(link);
	});
	if (spec.gear) {
		const gear = host.element('button', 'rb-editor-banner-gear codicon codicon-gear');
		gear.type = 'button';
		gear.setAttribute('aria-label', 'Options');
		gear.setAttribute('aria-haspopup', 'listbox');
		gear.addEventListener('click', () => onLink(gear, -1));
		banner.append(gear);
	}
	return banner;
}

export function sdkPopupRows(jdks: readonly SdkPopupJdk[]): { label: string; icon: string; separator: boolean; choice: SdkPopupChoice }[] {
	const found = jdks.filter(jdk => typeof jdk?.label === 'string' && typeof jdk.path === 'string').slice(0, 30)
		.map(jdk => ({ label: jdk.label.slice(0, 200), icon: 'folder-library', separator: false, choice: { kind: 'jdk', path: jdk.path } as SdkPopupChoice }));
	return [...found,
		{ label: 'Download JDK…', icon: 'cloud-download', separator: found.length > 0, choice: { kind: 'download' } },
		{ label: 'Add JDK from disk…', icon: 'folder-opened', separator: false, choice: { kind: 'disk' } }];
}

// The list opens under the banner, starting a little left of Setup SDK, with the first row selected.
export function showSdkPopup(host: EditorBannerHost, jdks: readonly SdkPopupJdk[], anchor: { x: number; y: number }): Promise<SdkPopupChoice | undefined> {
	const document = host.root.ownerDocument;
	const view = document.defaultView;
	const previous = document.activeElement as HTMLElement | null;
	const rows = sdkPopupRows(jdks);
	const popup = host.element('div', 'rb-sdk-popup');
	popup.setAttribute('role', 'listbox');
	popup.setAttribute('aria-label', 'Setup SDK');
	popup.tabIndex = 0;
	const items = rows.map((row, index) => {
		if (row.separator) {
			const line = host.element('div', 'rb-sdk-popup-separator');
			line.setAttribute('role', 'separator');
			popup.append(line);
		}
		const item = host.element('div', 'rb-sdk-popup-row');
		item.setAttribute('role', 'option');
		item.id = `rb-sdk-popup-row-${index}`;
		const icon = host.element('span', `codicon codicon-${row.icon}`);
		icon.setAttribute('aria-hidden', 'true');
		const label = host.element('span', 'rb-sdk-popup-label');
		label.textContent = row.label;
		item.append(icon, label);
		popup.append(item);
		return item;
	});
	host.root.append(popup);
	const width = view?.innerWidth ?? 1024, height = view?.innerHeight ?? 768;
	popup.style.left = `${Math.max(4, Math.min(anchor.x, width - 220))}px`;
	popup.style.top = `${Math.max(4, Math.min(anchor.y, height - 16 - rows.length * 26))}px`;
	let selected = 0;
	const select = (index: number) => {
		selected = Math.max(0, Math.min(items.length - 1, index));
		items.forEach((item, position) => item.setAttribute('aria-selected', String(position === selected)));
		popup.setAttribute('aria-activedescendant', items[selected].id);
	};
	select(0);
	return new Promise(resolve => {
		let finished = false;
		const finish = (choice?: SdkPopupChoice, isBack = !choice) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			popup.remove();
			if (isBack) previous?.focus?.();
			resolve(choice);
		};
		const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.());
		items.forEach((item, index) => {
			item.addEventListener('mousemove', () => { if (selected !== index) select(index); });
			item.addEventListener('click', () => finish(rows[index].choice));
		});
		popup.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? selected + 1 : event.key === 'ArrowUp' ? selected - 1
				: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
			if (move !== undefined) select(move);
			else if (event.key === 'Enter') finish(rows[selected].choice);
			else if (event.key === 'Escape') finish();
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		popup.focus();
	});
}

// Version, Vendor and Location as the original dialog lays them out. Rocketbrain installs one JDK build, so the
// choices show it and stay fixed; Download starts the managed installation.
export function showDownloadJdkDialog(host: EditorBannerHost, info: DownloadJdkInfo): Promise<boolean> {
	if (host.closeDialog) return Promise.resolve(false);
	const document = host.root.ownerDocument;
	const previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-dialog-backdrop');
	const dialog = host.element('div', 'rb-dialog rb-download-jdk-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', 'Download JDK');
	const heading = host.element('h2', 'rb-dialog-title');
	heading.textContent = 'Download JDK';
	const form = host.element('div', 'rb-download-jdk-form');
	const row = (caption: string, control: HTMLElement, ...extra: HTMLElement[]) => {
		const label = host.element('label', 'rb-download-jdk-label');
		label.textContent = caption;
		const field = host.element('div', 'rb-download-jdk-field');
		field.append(control, ...extra);
		form.append(label, field);
	};
	const select = (caption: string, value: string) => {
		const control = host.element('select', 'rb-dialog-input');
		control.setAttribute('aria-label', caption);
		const option = host.element('option', '');
		option.value = value; option.textContent = value;
		control.append(option);
		control.disabled = true;
		return control;
	};
	row('Version:', select('Version', String(info.version).slice(0, 40)));
	row('Vendor:', select('Vendor', String(info.vendor).slice(0, 80)));
	const location = host.element('input', 'rb-dialog-input');
	location.type = 'text'; location.readOnly = true;
	// Code OSS gives storage paths a lower-case drive letter; Windows and the originals write it in upper case.
	location.value = String(info.location).slice(0, 4096).replace(/^[a-z]:/, drive => drive.toUpperCase());
	location.setAttribute('aria-label', 'Location');
	const browse = host.element('button', 'rb-dialog-button rb-download-jdk-browse');
	browse.type = 'button'; browse.disabled = true; browse.setAttribute('aria-label', 'Browse…');
	browse.append(host.element('span', 'codicon codicon-folder'));
	row('Location:', location, browse);
	const footer = host.element('div', 'rb-dialog-actions');
	const download = host.element('button', 'rb-dialog-button rb-dialog-primary');
	download.type = 'button'; download.textContent = 'Download';
	const cancel = host.element('button', 'rb-dialog-button');
	cancel.type = 'button'; cancel.textContent = 'Cancel';
	footer.append(download, cancel);
	dialog.append(heading, form, footer);
	backdrop.append(dialog);
	host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (accepted: boolean) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove();
			previous?.focus?.();
			resolve(accepted);
		};
		const close = () => finish(false);
		host.closeDialog = close;
		download.addEventListener('click', () => finish(true));
		cancel.addEventListener('click', () => finish(false));
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
			else if (event.key === 'Enter' && event.target !== cancel) { event.preventDefault(); event.stopPropagation(); finish(true); }
			else if (event.key === 'Tab') {
				event.preventDefault();
				(document.activeElement === download ? cancel : download).focus();
			}
		});
		download.focus();
	});
}
// The list under the gear of the SQL dialect banner, its right edge under the gear's, with the first row selected. Answers the chosen row.
export function showBannerOptions(host: EditorBannerHost, rows: readonly BannerOption[], anchor: { right: number; y: number }): Promise<BannerOption | undefined> {
	const document = host.root.ownerDocument, view = document.defaultView, previous = document.activeElement as HTMLElement | null;
	const popup = host.element('div', 'rb-sdk-popup rb-banner-options');
	popup.setAttribute('role', 'listbox');
	popup.setAttribute('aria-label', 'Options');
	popup.tabIndex = 0;
	const items = rows.map((row, index) => {
		const item = host.element('div', 'rb-sdk-popup-row rb-banner-option');
		item.setAttribute('role', 'option');
		item.setAttribute('aria-disabled', String(!row.act));
		item.id = `rb-banner-option-${index}`;
		const icon = host.element('span', row.icon ? `codicon codicon-${row.icon}` : 'rb-banner-option-blank');
		icon.setAttribute('aria-hidden', 'true');
		const label = host.element('span', 'rb-sdk-popup-label');
		label.textContent = row.label;
		item.append(icon, label);
		popup.append(item);
		return item;
	});
	host.root.append(popup);
	const width = view?.innerWidth ?? 1024, height = view?.innerHeight ?? 768, box = popup.getBoundingClientRect();
	popup.style.left = `${Math.max(4, Math.min(anchor.right - (box.width || 210), width - (box.width || 210) - 4))}px`;
	popup.style.top = `${Math.max(4, Math.min(anchor.y, height - 16 - rows.length * 24))}px`;
	let selected = 0;
	const select = (index: number) => {
		selected = Math.max(0, Math.min(items.length - 1, index));
		items.forEach((item, position) => item.setAttribute('aria-selected', String(position === selected)));
		if (items[selected]) popup.setAttribute('aria-activedescendant', items[selected].id);
	};
	select(0);
	return new Promise(resolve => {
		let finished = false;
		const finish = (isBack = true, row?: BannerOption) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			popup.remove();
			if (isBack) previous?.focus?.();
			resolve(row);
		};
		const choose = (index: number) => { if (rows[index]?.act) finish(true, rows[index]); };
		const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(false), () => previous?.focus?.());
		items.forEach((item, index) => { item.addEventListener('mousemove', () => { if (selected !== index) select(index); }); item.addEventListener('click', () => choose(index)); });
		popup.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? (selected + 1) % items.length : event.key === 'ArrowUp' ? (selected + items.length - 1) % items.length
				: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
			if (move !== undefined) select(move);
			else if (event.key === 'Escape') finish();
			else if (event.key === 'Enter') choose(selected);
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		popup.focus();
	});
}

// SQL Dialects as "Change dialect to…" of DataGrip 2026.3 opened it: Global and Project SQL Dialect at <None>, the files with a dialect
// under Path | SQL Dialect with the file of the banner first, and a comment. The dialect of a row is picked from a list under it.
// A single local project can also edit its defaults and paths. Multiple roots keep their per-file choices.
export interface SqlDialectsRow { readonly key: string; readonly path: string; readonly dialect: string }
export interface SqlDialectsRequest { readonly rows: readonly SqlDialectsRow[]; readonly dialects: readonly string[]; readonly draft?: SqlDialectDraft }
export interface SqlDialectsChange { readonly key: string; readonly dialect: string }
const dialectText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= limit;
export function validSqlDialects(request: SqlDialectsRequest): boolean {
	return Boolean(request) && Array.isArray(request.dialects) && request.dialects.length > 0 && request.dialects.length <= 200 && request.dialects.every(name => dialectText(name, 100)) &&
		Array.isArray(request.rows) && request.rows.length <= 2000 && request.rows.every(row => row && dialectText(row.key, 8192) && dialectText(row.path, 8192) && request.dialects.includes(row.dialect)) &&
		new Set(request.rows.map(row => row.key)).size === request.rows.length && (!request.draft || validDialectDraft(request.draft));
}
export function showSqlDialectsDialog(host: GitDialogHost, request: SqlDialectsRequest, run?: SqlDialectRun) {
	const initial = request.draft;
	if (initial && run) {
		return gitDialog<Pick<SqlDialectDraft, 'token' | 'global' | 'project' | 'rows'>>(host, { title: 'SQL Dialects', width: 468, help: true }, (content, frame) => {
			const page = createDialectPage(host, { initial, run, content, active: () => content.isConnected, update: () => {}, accept: () => frame.accept.click() });
			page.render();
			return { read: page.read, focus: content.querySelector<HTMLElement>('.rb-dbmisc-table') ?? undefined };
		});
	}
	return gitDialog<SqlDialectsChange[]>(host, { title: 'SQL Dialects', width: 468, help: true }, body => {
		const document = host.root.ownerDocument, values = request.rows.map(row => row.dialect);
		body.classList.add('rb-sqld-body');
		for (const name of ['Global SQL Dialect:', 'Project SQL Dialect:']) {
			const line = gitPart(document, 'div', 'rb-sqld-line'), label = gitPart(document, 'span', 'rb-sqld-label', name);
			const combo = gitPart(document, 'button', 'rb-sqld-combo', '<None>');
			combo.type = 'button'; combo.disabled = true; combo.setAttribute('aria-label', name.slice(0, -1));
			combo.append(gitPart(document, 'span', 'codicon codicon-chevron-down'));
			line.append(label, combo); body.append(line);
		}
		const box = gitPart(document, 'div', 'rb-sqld-box'), tools = gitPart(document, 'div', 'rb-sqld-tools');
		const add = gitButton(document, 'add', 'Add', () => undefined), remove = gitButton(document, 'remove', 'Remove', () => undefined);
		const change = gitButton(document, 'edit', 'Edit', () => open());
		add.disabled = remove.disabled = true;
		tools.append(add, remove, change);
		const table = gitPart(document, 'div', 'rb-sqld-table');
		table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'SQL Dialects'); table.tabIndex = 0;
		const head = gitPart(document, 'div', 'rb-sqld-row rb-sqld-head');
		head.setAttribute('role', 'row');
		for (const name of ['Path', 'SQL Dialect']) { const cell = gitPart(document, 'span', 'rb-sqld-cell', name); cell.setAttribute('role', 'columnheader'); head.append(cell); }
		const list = gitPart(document, 'div', 'rb-sqld-rows');
		let selected = -1;
		const lines = request.rows.map((row, index) => {
			const line = gitPart(document, 'div', 'rb-sqld-row'), path = gitPart(document, 'span', 'rb-sqld-cell rb-sqld-path'), dialect = gitPart(document, 'span', 'rb-sqld-cell rb-sqld-dialect', values[index]);
			line.setAttribute('role', 'row'); line.id = `rb-sqld-row-${index}`;
			path.setAttribute('role', 'gridcell'); dialect.setAttribute('role', 'gridcell');
			path.append(gitPart(document, 'span', 'codicon codicon-file-code'), gitPart(document, 'span', 'rb-sqld-name', row.path));
			path.title = row.path;
			line.append(path, dialect);
			line.addEventListener('mousedown', event => { if (event.button === 0) { select(index); table.focus(); } });
			dialect.addEventListener('click', () => open());
			list.append(line);
			return { line, dialect };
		});
		const select = (index: number) => {
			selected = index < 0 || !lines.length ? -1 : Math.min(lines.length - 1, index);
			lines.forEach((item, position) => item.line.setAttribute('aria-selected', String(position === selected)));
			if (selected >= 0) { table.setAttribute('aria-activedescendant', lines[selected].line.id); lines[selected].line.scrollIntoView?.({ block: 'nearest' }); }
			change.disabled = selected < 0;
		};
		select(-1);
		table.append(head, list);
		box.append(tools, table);
		body.append(box, gitPart(document, 'p', 'rb-sqld-comment', 'Pick the SQL dialect for a file, a folder or the whole project, adding its path first if it is not listed. Generic SQL gets less help in the editor than a named dialect.'));
		let picking: (() => void) | undefined;
		// The list of the dialects opens under the dialect of the selected row, with its dialect chosen.
		function open(): void {
			if (selected < 0 || picking) return;
			const index = selected, cell = lines[index].dialect, at = cell.getBoundingClientRect();
			const popup = gitPart(document, 'div', 'rb-sdk-popup rb-sqld-pick');
			popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', 'SQL Dialect'); popup.tabIndex = 0;
			const options = request.dialects.map((name, position) => {
				const option = gitPart(document, 'div', 'rb-sdk-popup-row', name);
				option.setAttribute('role', 'option'); option.id = `rb-sqld-pick-${position}`;
				option.addEventListener('mousemove', () => mark(position));
				option.addEventListener('click', () => done(position));
				popup.append(option);
				return option;
			});
			let chosen = Math.max(0, request.dialects.indexOf(values[index]));
			const mark = (position: number) => {
				chosen = Math.max(0, Math.min(options.length - 1, position));
				options.forEach((option, place) => option.setAttribute('aria-selected', String(place === chosen)));
				popup.setAttribute('aria-activedescendant', options[chosen].id);
				options[chosen].scrollIntoView?.({ block: 'nearest' });
			};
			const view = document.defaultView, room = (view?.innerHeight ?? 768) - at.bottom - 8;
			popup.style.left = `${Math.round(at.left)}px`; popup.style.top = `${Math.round(at.bottom)}px`;
			popup.style.minWidth = `${Math.max(160, Math.round(at.width))}px`; popup.style.maxHeight = `${Math.max(120, Math.min(300, room))}px`;
			const outside = (event: Event) => { if (!popup.contains(event.target as Node)) done(); };
			const done = (position?: number, isBack = true) => {
				document.removeEventListener('pointerdown', outside, true);
				popup.remove(); picking = undefined;
				if (position !== undefined) { values[index] = request.dialects[position]; cell.textContent = values[index]; }
				if (isBack) table.focus();
			};
			popup.addEventListener('keydown', event => {
				const move = event.key === 'ArrowDown' ? chosen + 1 : event.key === 'ArrowUp' ? chosen - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
					: event.key === 'PageDown' ? chosen + 10 : event.key === 'PageUp' ? chosen - 10 : undefined;
				if (move !== undefined) mark(move);
				else if (event.key === 'Enter') done(chosen);
				else if (event.key === 'Escape' || event.key === 'Tab') done();
				else return;
				event.preventDefault(); event.stopPropagation();
			});
			host.root.append(popup);
			picking = () => done();
			document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => done(undefined, false), () => table.focus());
			mark(chosen);
			popup.focus();
		}
		table.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? selected + 1 : event.key === 'ArrowUp' ? Math.max(0, selected - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? lines.length - 1 : undefined;
			if (move !== undefined && lines.length) select(selected < 0 && event.key === 'ArrowDown' ? 0 : move);
			else if (event.key === 'F2' || event.key === ' ') open();
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		return { focus: table, read: () => request.rows.flatMap((row, index) => values[index] !== row.dialect ? [{ key: row.key, dialect: values[index] }] : []) };
	});
}
// END ROCKETBRAIN EDITOR BANNER
