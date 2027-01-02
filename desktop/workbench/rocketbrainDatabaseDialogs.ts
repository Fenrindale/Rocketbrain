import { gitChoice, gitDialog, gitField, gitInput, gitPart, showGitChoice, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { showSqlEvaluate } from './rocketbrainDebugDialogs.js';
import type { SqlField, SqlFieldOptions } from './rocketbrainDebugDialogs.js';
import type { SqlEvaluation } from './rocketbrainDebugDialogs.js';
import type { DdlSourceState } from './rocketbrainDataSourceDialogState.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DATABASE DIALOGS
// The small windows behind File > New of the Database mode, laid out as DataGrip 2026.3 shows them (orig-dg/pages-0309): a data
// source from a URL, from a path or from a file, and a query file. A source is only drafted here; Data Sources and Drivers opens
// with it, and nothing is kept before OK or Apply there.

export interface DatabaseDialogsWorkbench {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack'>;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	command(id: string, run: (request?: unknown) => unknown): void;
	fail(error: unknown): void;
	menu?: GitDialogHost['menu'];
}

// The drivers Rocketbrain can set up from a URL, with how their URLs begin. CockroachDB also answers to a PostgreSQL URL.
export const urlDrivers: readonly { name: string; starts: readonly string[] }[] = [
	{ name: 'Apache Derby', starts: ['jdbc:derby:'] }, { name: 'ClickHouse', starts: ['jdbc:clickhouse:', 'jdbc:ch:'] }, { name: 'CockroachDB', starts: ['jdbc:cockroachdb:'] },
	{ name: 'DuckDB', starts: ['jdbc:duckdb:'] }, { name: 'Firebird', starts: ['jdbc:firebirdsql:', 'jdbc:firebird:'] }, { name: 'H2', starts: ['jdbc:h2:'] }, { name: 'HSQLDB', starts: ['jdbc:hsqldb:'] },
	{ name: 'MariaDB', starts: ['jdbc:mariadb:', 'mariadb:'] }, { name: 'Microsoft SQL Server', starts: ['jdbc:sqlserver:'] }, { name: 'MySQL', starts: ['jdbc:mysql:', 'mysql:'] },
	{ name: 'Oracle', starts: ['jdbc:oracle:'] }, { name: 'PostgreSQL', starts: ['jdbc:postgresql:', 'postgresql:', 'postgres:'] }, { name: 'SQLite', starts: ['jdbc:sqlite:'] }
];
export const fileDrivers: readonly string[] = ['Apache Derby', 'DuckDB', 'H2', 'HSQLDB', 'SQLite'];
export const driverOfUrl = (url: string): string | undefined => urlDrivers.find(driver => driver.starts.some(start => url.trim().toLowerCase().startsWith(start)))?.name;

const driverList = (document: Document, names: readonly string[], chosen?: string) => {
	const list = gitPart(document, 'select', 'rb-dialog-input');
	list.setAttribute('aria-label', 'Driver');
	list.append(...names.map(name => { const option = gitPart(document, 'option', '', name); option.value = name; return option; }));
	list.value = chosen ?? ''; return list;
};
// Up and Down in the field go through the drivers, as the arrows beside it say.
const kindArrows = (document: Document, input: HTMLInputElement, list: HTMLSelectElement, changed: () => void) => {
	const mark = gitPart(document, 'span', 'rb-dbd-kind codicon codicon-arrow-swap');
	mark.title = 'Up and Down in the field change the driver';
	input.addEventListener('keydown', event => {
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault(); event.stopPropagation();
		list.selectedIndex = Math.max(0, Math.min(list.options.length - 1, list.selectedIndex + (event.key === 'ArrowDown' ? 1 : -1))); changed();
	});
	return mark;
};
const line = (document: Document, ...parts: HTMLElement[]) => { const box = gitPart(document, 'div', 'rb-pd-browse'); box.append(...parts); return box; };

export function showSourceFromUrl(host: GitDialogHost): Promise<{ engine: string; url: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'New Data Source from URL', width: 382 }, (body, frame) => {
		const url = gitInput(document, '', 'URL'), driver = driverList(document, urlDrivers.map(item => item.name), urlDrivers[0].name);
		url.maxLength = 2048; body.classList.add('rb-dbd-source');
		const clear = () => frame.say();
		url.addEventListener('input', () => { const found = driverOfUrl(url.value); if (found) driver.value = found; clear(); });
		driver.addEventListener('change', clear);
		body.append(gitField(document, 'URL:', line(document, url, kindArrows(document, url, driver, clear))), gitField(document, 'Driver:', driver));
		return { focus: url, read: () => {
			const text = url.value.trim(), found = driverOfUrl(text), engine = driver.value;
			if (!text) { frame.say('Enter the URL of a database.'); return undefined; }
			if (!found || found !== engine && !(engine === 'CockroachDB' && found === 'PostgreSQL') && !(['MySQL', 'MariaDB'].includes(engine) && ['MySQL', 'MariaDB'].includes(found))) { frame.say(`This URL does not belong to ${engine}.`); return undefined; }
			return { engine, url: text };
		} };
	});
}

export function showSourceInPath(host: GitDialogHost, request: { folder: string }): Promise<{ engine: string; file: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'New Data Source', width: 353 }, (body, frame) => {
		// No driver is chosen at first: OK asks for one.
		const path = gitInput(document, 'new_file', 'Path'), driver = driverList(document, fileDrivers), more = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…');
		driver.selectedIndex = -1; path.maxLength = 4096; body.classList.add('rb-dbd-source');
		const clear = () => frame.say();
		more.type = 'button'; more.setAttribute('aria-label', 'Browse');
		more.addEventListener('click', () => { void host.pickFile(absolute(request.folder, path.value)).then(value => { if (value) { path.value = value; path.focus(); clear(); } }); });
		path.addEventListener('input', clear); driver.addEventListener('change', clear);
		body.append(gitField(document, 'Path:', line(document, path, more, kindArrows(document, path, driver, clear))), gitField(document, 'Driver:', driver));
		return { focus: path, read: () => {
			if (!path.value.trim()) { frame.say('Enter the path of a database file.'); return undefined; }
			if (!driver.value) { frame.say('Choose a driver.'); return undefined; }
			return { engine: driver.value, file: absolute(request.folder, path.value) };
		} };
	});
}
const absolute = (folder: string, path: string) => { const text = path.trim(); return !folder || /^(?:[a-z]:)?[\\/]/iu.test(text) ? text : `${folder.replace(/[\\/]+$/u, '')}${folder.includes('\\') ? '\\' : '/'}${text}`; };

export function showQueryFile(host: GitDialogHost, request: { folder: string }): Promise<{ name: string; folder: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'New Query File', width: 424 }, (body, frame) => {
		const name = gitInput(document, 'Query', 'Name'), folder = gitInput(document, request.folder, 'Location'), more = gitPart(document, 'button', 'rb-dialog-button rb-pd-more codicon codicon-folder');
		name.maxLength = 255; body.classList.add('rb-dbd-query'); more.type = 'button'; more.setAttribute('aria-label', 'Browse'); more.title = 'Browse… (Shift+Enter)';
		more.addEventListener('click', () => { void host.pickFolder(folder.value).then(value => { if (value) { folder.value = value; folder.focus(); check(); } }); });
		folder.addEventListener('keydown', event => { if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); more.click(); } });
		const check = () => { frame.accept.disabled = !name.value.trim() || !folder.value.trim() || /[\\/:*?"<>|]/u.test(name.value); };
		for (const input of [name, folder]) input.addEventListener('input', check);
		body.append(gitField(document, 'Name:', name), gitField(document, 'Location:', line(document, folder, more)));
		return { focus: name, read: () => ({ name: name.value.trim(), folder: folder.value.trim() }) };
	});
}

// Confirm Drop, Truncate Table and Rename of a row in Database Explorer, as DataGrip 2026.3 shows them (orig-dg/pages-0313).

/** The heading of the statements a window will run, which folds them, with a button at its right end. */
const previewPart = (document: Document, content: HTMLElement, open: boolean, more?: HTMLElement) => {
	const head = gitPart(document, 'div', 'rb-dbd-preview-head'), fold = gitPart(document, 'button', 'rb-dbd-preview-fold'), arrow = gitPart(document, 'span', '');
	const show = (shown: boolean) => { content.hidden = !shown; fold.setAttribute('aria-expanded', String(shown)); arrow.className = `codicon codicon-chevron-${shown ? 'down' : 'right'}`; };
	fold.type = 'button'; fold.append(arrow, gitPart(document, 'span', '', 'Preview')); show(open);
	fold.addEventListener('click', () => show(Boolean(content.hidden)));
	head.append(fold, gitPart(document, 'span', 'rb-dbd-preview-line'), ...more ? [more] : []);
	return head;
};
const previewText = (document: Document, label: string) => {
	const text = gitPart(document, 'textarea', 'rb-dbd-preview');
	text.readOnly = true; text.spellcheck = false; text.setAttribute('aria-label', label);
	return text;
};

/**
 * `texts` holds the statements for every choice. Its key is the way names are written (auto, never or always, with `qualify`) and 1 or 0 for each box,
 * with dots between them. `reformat` adds the box that writes a statement over several lines.
 */
export interface StatementsRequest { title: string; qualify?: boolean; boxes?: readonly string[]; reformat?: boolean; texts: Readonly<Record<string, string>> }
export interface StatementsChoice { key: string; text: string; console: boolean }
export function showStatements(host: GitDialogHost, request: StatementsRequest): Promise<StatementsChoice | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<StatementsChoice>(host, { title: request.title, width: 340 }, (body, frame) => {
		const names = gitPart(document, 'select', 'rb-dialog-input'), boxes = (request.boxes ?? []).map(label => gitChoice(document, 'checkbox', label, false)), reformat = gitChoice(document, 'checkbox', 'Reformat generated code', true);
		names.setAttribute('aria-label', 'Qualify objects with schema names');
		names.append(...['Auto', 'Never', 'Always'].map(label => { const option = gitPart(document, 'option', '', label); option.value = label.toLowerCase(); return option; }));
		names.value = 'auto'; body.classList.add('rb-dbd-statements');
		const preview = previewText(document, 'Preview'), open = gitPart(document, 'button', 'rb-dbd-preview-open codicon codicon-link-external');
		open.type = 'button'; open.title = 'Open query in console'; open.setAttribute('aria-label', open.title);
		const key = () => [...request.qualify ? [names.value] : [], ...boxes.map(box => box.input.checked ? 1 : 0)].join('.');
		const read = () => ({ key: key(), text: preview.value, console: false });
		const write = () => { const text = request.texts[key()] ?? ''; preview.value = request.reformat && !reformat.input.checked ? text.replace(/([^\n])\n +/gu, '$1 ') : text; };
		for (const control of [names, reformat.input, ...boxes.map(box => box.input)]) control.addEventListener('change', write);
		open.addEventListener('click', () => frame.finish({ ...read(), console: true }));
		write();
		body.append(...request.qualify ? [gitField(document, 'Qualify objects with schema names:', names)] : [], ...boxes.map(box => box.row), ...request.reformat ? [reformat.row] : [], previewPart(document, preview, true, open), preview);
		return { focus: frame.accept, read };
	});
}

interface MigrationChoice { text: string; console: boolean }
function showObjectMigration(host: GitDialogHost, sql: string): Promise<MigrationChoice | undefined> {
	const document = host.root.ownerDocument;
	const width = Math.max(633, Math.min(1060, 100 + sql.split('\n').reduce((size, row) => Math.max(size, row.length * 8), 0)));
	return gitDialog<MigrationChoice>(host, { title: 'Object Migration', width, help: false }, (body, frame) => {
		body.classList.add('rb-dbd-migration');
		const preview = previewText(document, 'Preview');
		preview.readOnly = false; preview.value = sql; preview.wrap = 'off';
		const answer = (console: boolean) => ({ text: preview.value, console });
		const actions = gitPart(document, 'div', 'rb-dbd-migration-actions');
		for (const [icon, label] of [['settings-gear', 'Settings'], ['link-external', 'Open query in console']]) {
			const button = gitPart(document, 'button', `rb-dbd-preview-open codicon codicon-${icon}`);
			button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
			if (icon === 'settings-gear') button.disabled = true;
			else button.addEventListener('click', () => frame.finish(answer(true)));
			actions.append(button);
		}
		preview.addEventListener('input', () => { frame.accept.disabled = !preview.value.trim(); });
		body.append(previewPart(document, preview, true, actions), preview);
		return { focus: frame.accept, read: () => answer(false) };
	});
}

/** `preview(name)` gives the statements for a new name. */
interface RenameScope { id: string; label: string; off?: boolean }
interface RenameSearch { loaded?: boolean; comments?: boolean; text?: boolean }
interface RenameAnswer extends RenameSearch { name: string; scope?: string; preview?: boolean }
export interface ObjectRenameRequest { kind: string; name: string; source?: string; scopes?: RenameScope[]; search?: RenameSearch }
export function showObjectRename(host: GitDialogHost, request: ObjectRenameRequest, preview: (name: string) => Promise<string>): Promise<RenameAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<RenameAnswer>(host, { title: request.source ? `Rename [${request.source}]` : 'Rename', width: 427, ok: 'Refactor', help: true }, (body, frame) => {
		const name = gitInput(document, request.name, 'New name'), options = gitPart(document, 'div', 'rb-dbd-rename-options'), statements = previewText(document, 'Preview'), later = gitPart(document, 'button', 'rb-dialog-button', 'Preview');
		body.classList.add('rb-dbd-rename');
		const search = !!request.scopes?.length;
		const loaded = gitChoice(document, 'checkbox', 'Search in loaded sources', search && request.search?.loaded === true), comments = gitChoice(document, 'checkbox', 'Search in comments and strings', search && request.search?.comments !== false), occurrences = gitChoice(document, 'checkbox', 'Search for text occurrences', search && request.search?.text !== false);
		loaded.input.disabled = comments.input.disabled = occurrences.input.disabled = !search;
		options.append(loaded.row, occurrences.row, comments.row);
		const scope = gitPart(document, 'select', 'rb-dialog-input');
		for (const item of request.scopes ?? [{ id: 'project', label: 'Project Files' }]) {
			const option = gitPart(document, 'option', '', item.label);
			option.value = item.id; option.disabled = item.off === true; option.selected = item.id === 'project'; scope.append(option);
		}
		scope.disabled = !search; scope.setAttribute('aria-label', 'Scope');
		const place = gitPart(document, 'div', 'rb-pd-scope'), more = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…'), field = gitField(document, `Rename ${request.kind} '${request.name}' and its usages to:`, name);
		place.append(gitPart(document, 'span', '', 'Scope:')); more.type = 'button'; more.disabled = true; more.setAttribute('aria-label', 'Choose a scope'); field.classList.add('rb-dbd-stacked');
		later.type = 'button'; later.disabled = true; frame.accept.after(later);
		const read = (): RenameAnswer => ({ name: name.value.trim(), ...search ? { scope: scope.value, loaded: loaded.input.checked, comments: comments.input.checked, text: occurrences.input.checked } : {} });
		later.addEventListener('click', () => { if (search && !later.disabled) frame.finish({ ...read(), preview: true }); });
		let asked = 0;
		const check = async () => {
			const now = ++asked, next = name.value.trim(), same = !next || next === request.name;
			frame.accept.disabled = later.disabled = true;
			frame.say(same ? 'Nothing to rename' : undefined);
			if (same) { statements.value = ''; return; }
			let text = '', problem: string | undefined;
			try { text = await preview(next); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
			// An answer for a name that was typed over is too late.
			if (now !== asked) return;
			statements.value = text; frame.say(problem); frame.accept.disabled = Boolean(problem) || !text;
			later.disabled = !search || frame.accept.disabled;
		};
		name.addEventListener('input', () => { void check(); });
		void check();
		body.append(field, options, place, line(document, scope, more), previewPart(document, statements, false), statements);
		return { focus: name, read };
	});
}

// Set Color > Custom of a data source: "Set Custom Hue" as DataGrip 2026.3 shows it (orig-dg/pages-0338/c5.png; _local/qa-0351/observed.md).
// A slider over the hues from 0 to 360 with a mark every 10 and a number every 60, the Hue field, a preview of a folder, a data source
// and a selected data source in that hue, and the Recent caption. OK and Apply give the hue to apply; Apply keeps the window open.
export interface CustomHueRequest { hue: number; apply(hue: number): Promise<void> }
export function showCustomHue(host: GitDialogHost, request: CustomHueRequest): Promise<{ hue: number } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ hue: number }>(host, { title: 'Set Custom Hue', width: 540 }, (body, frame) => {
		const start = Math.max(0, Math.min(360, Math.round(request.hue))) || 0;
		body.classList.add('rb-dbd-hue');
		const slider = gitPart(document, 'input', 'rb-dbd-hue-slider');
		slider.type = 'range'; slider.min = '0'; slider.max = '360'; slider.step = '1'; slider.value = String(start); slider.setAttribute('aria-label', 'Hue');
		const scale = gitPart(document, 'div', 'rb-dbd-hue-scale');
		for (let mark = 0; mark <= 360; mark += 10) {
			const tick = gitPart(document, 'span', mark % 60 ? 'rb-dbd-hue-tick' : 'rb-dbd-hue-tick rb-dbd-hue-major');
			tick.style.left = `${mark / 3.6}%`;
			if (mark % 60 === 0) tick.append(gitPart(document, 'span', 'rb-dbd-hue-number', String(mark)));
			scale.append(tick);
		}
		const field = gitInput(document, String(start), 'Hue');
		field.classList.add('rb-dbd-hue-field'); field.inputMode = 'numeric'; field.maxLength = 3;
		const hueLine = gitPart(document, 'div', 'rb-dbd-hue-line');
		hueLine.append(gitPart(document, 'span', '', 'Hue:'), field, gitPart(document, 'span', 'rb-dbd-hue-hint', 'Folder and data source colors are made from this hue.'));
		const preview = gitPart(document, 'div', 'rb-dbd-hue-preview');
		preview.setAttribute('aria-label', 'Preview');
		const row = (icon: string, label: string, className: string) => {
			const line = gitPart(document, 'div', `rb-dbd-hue-row ${className}`);
			line.append(gitPart(document, 'span', `codicon codicon-${icon}`), gitPart(document, 'span', '', label));
			return line;
		};
		preview.append(row('folder', 'Folder', 'rb-dbd-hue-folder'), row('database', 'Data Source', 'rb-dbd-hue-source'), row('database', 'Selected Data Source', 'rb-dbd-hue-selected'));
		const apply = gitPart(document, 'button', 'rb-dialog-button', 'Apply');
		apply.type = 'button'; frame.accept.after(apply);
		let applied = start, busy = false;
		const read = () => /^\d{1,3}$/u.test(field.value.trim()) && Number(field.value) <= 360 ? Number(field.value) : undefined;
		const show = (hue: number | undefined) => {
			if (hue !== undefined) { body.style.setProperty('--rb-custom-hue', String(hue)); slider.value = String(hue); }
			frame.accept.disabled = hue === undefined; apply.disabled = busy || hue === undefined || hue === applied;
		};
		slider.addEventListener('input', () => { field.value = slider.value; show(Number(slider.value)); });
		field.addEventListener('input', () => show(read()));
		apply.addEventListener('click', () => {
			const hue = read(); if (hue === undefined || busy) return;
			busy = true; show(hue);
			void request.apply(hue).then(() => { applied = hue; frame.say(undefined); }, error => frame.say(error instanceof Error ? error.message : String(error)))
				.finally(() => { busy = false; show(read()); });
		});
		show(start);
		body.append(slider, scale, hueLine, gitPart(document, 'div', 'rb-dbd-hue-caption', 'Preview:'), preview, gitPart(document, 'div', 'rb-dbd-hue-caption', 'Recent:'), gitPart(document, 'div', 'rb-dbd-hue-recent'));
		return { focus: slider, read: () => { const hue = read(); return hue === undefined ? undefined : { hue }; } };
	});
}

// Custom… of the page sizes of a grid (docs/desktop-04970-grid-typing.md). `size` is 0 for a grid without a limit, and `standard` stands in the field then.
export function showPageSize(host: GitDialogHost, request: { size: number; standard: number }): Promise<{ size: number } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ size: number }>(host, { title: 'Change Page Size', width: 257 }, (body, frame) => {
		const limit = gitChoice(document, 'checkbox', 'Limit page size to', request.size > 0), field = gitInput(document, String(request.size || request.standard), 'Limit page size to');
		const row = gitPart(document, 'div', 'rb-dbd-page-size'); row.append(limit.row, field);
		row.style.cssText = 'display:flex;align-items:center;gap:12px'; limit.row.style.whiteSpace = 'nowrap'; field.style.cssText = 'flex:none;width:78px;min-width:0'; field.inputMode = 'numeric';
		const read = () => { const size = /^\d{1,10}$/u.test(field.value.trim()) ? Number(field.value) : 0; return size >= 1 && size <= 2147483647 ? size : undefined; };
		const show = () => {
			const isWrong = limit.input.checked && read() === undefined;
			field.disabled = !limit.input.checked; field.setAttribute('aria-invalid', String(isWrong)); frame.accept.disabled = isWrong;
			field.style.borderColor = field.style.outlineColor = isWrong ? 'var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground))' : '';
		};
		field.addEventListener('input', show); limit.input.addEventListener('change', show);
		show(); body.append(row);
		return { focus: limit.input.checked ? field : limit.input, read: () => { const size = limit.input.checked ? read() : 0; return size === undefined ? undefined : { size }; } };
	});
}

// The page of a DDL data source in Data Sources and Drivers, as DataGrip 2026.3 lays it out: the name, the tabs, the files with their
// buttons, Auto sync, what is missing, and the dialect (docs/desktop-04820-ddl-data-source.md). New File Layout says how Dump to DDL Data
// Source writes its files (docs/desktop-04840-dump-to-ddl.md). `act` hands a change to the session of the window.
let chosenFile = '', chosenTab = { id: '', tab: 'Sources' };
const layoutChoices: readonly [string, string][] = [['database', 'File per object by schema and database'], ['type', 'File per object by schema and type'], ['schema', 'File per object by schema'], ['order', 'File per object with order'], ['object', 'File per object']];
function ddlLayoutPage(document: Document, source: DdlSourceState, act: (action: string, details?: Record<string, unknown>) => void, off: boolean): HTMLElement {
	const page = gitPart(document, 'div', 'rb-dds-layout'), { layout } = source, change = (values: Record<string, unknown>) => act('ddlEdit', { values: { layout: values } });
	const line = (label: string, ...parts: HTMLElement[]) => { const row = gitPart(document, 'div', 'rb-dds-row'); row.append(gitPart(document, 'span', '', label), ...parts); page.append(row); };
	const pick = (label: string, value: string, choices: readonly (readonly [string, string])[], run?: (value: string) => void) => {
		const field = gitPart(document, 'select', 'rb-dialog-input'); for (const [id, text] of choices) { const option = gitPart(document, 'option', '', text); option.value = id; field.append(option); }
		field.value = value; field.disabled = off || !run; field.setAttribute('aria-label', label); field.addEventListener('change', () => run?.(field.value)); line(`${label}:`, field);
	};
	pick('Layout', layout.files, layoutChoices, files => change({ files }));
	const path = gitInput(document, layout.root, 'Root path'), open = gitPart(document, 'button', 'rb-dds-tool codicon codicon-folder'); path.disabled = open.disabled = off; path.placeholder = source.files[0] ?? '';
	path.addEventListener('change', () => change({ root: path.value.trim() })); open.type = 'button'; open.title = 'Browse'; open.setAttribute('aria-label', 'Browse'); open.addEventListener('click', () => act('ddlRoot')); line('Root path:', path, open);
	pick('Code style', '', [['', 'Default']]);
	pick('Qualify objects with schema names', layout.qualify, [['auto', 'Auto'], ['never', 'Never'], ['always', 'Always']], qualify => change({ qualify }));
	// Only SQLite is written with its constraints in another place, as in SQL Generator.
	pick('Place constraints', source.dialect === 'SQLite' ? layout.place : 'column', [['column', 'Inside column'], ['table', 'Inside table'], ['after', 'After table']], source.dialect === 'SQLite' ? place => change({ place }) : undefined);
	for (const [label, on] of [...source.dialect ? [['Use surrogate (auto-generated) names', false]] as const : [], ['Regenerate database-provided code', false], ['Reformat generated code', true]] as const) { const { row, input } = gitChoice(document, 'checkbox', label, on); input.disabled = true; page.append(row); }
	const schemas = gitPart(document, 'div', 'rb-dds-schemas', 'Nothing to show'); schemas.setAttribute('aria-disabled', 'true'); page.append(gitPart(document, 'div', 'rb-dds-caption', 'Default schemas/databases:'), schemas);
	return page;
}
export function ddlSourcePage(document: Document, source: DdlSourceState, act: (action: string, details?: Record<string, unknown>) => void, off: boolean): HTMLElement {
	const page = gitPart(document, 'div', 'rb-dds'), edit = (values: Record<string, unknown>) => act('ddlEdit', { values });
	const button = (label: string, icon: string, run: () => void, isOff = false) => { const made = gitPart(document, 'button', `rb-dds-tool codicon codicon-${icon}`); made.type = 'button'; made.disabled = off || isOff; made.title = label; made.setAttribute('aria-label', label); made.addEventListener('click', run); return made; };
	const name = gitInput(document, source.name, 'Name'); name.disabled = off; name.addEventListener('change', () => edit({ name: name.value }));
	const tabs = gitPart(document, 'nav', 'rb-datasources-settings-tabs'); tabs.setAttribute('role', 'tablist');
	if (chosenTab.id !== source.id) chosenTab = { id: source.id, tab: 'Sources' };
	for (const label of ['Sources', 'New File Layout']) {
		const isChosen = label === chosenTab.tab, tab = gitPart(document, 'button', `rb-clone-button${isChosen ? ' rb-datasources-selected' : ''}`, label); tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(isChosen));
		tab.addEventListener('click', () => { chosenTab = { id: source.id, tab: label }; page.replaceWith(ddlSourcePage(document, source, act, off)); }); tabs.append(tab);
	}
	const at = source.files.indexOf(chosenFile), tools = gitPart(document, 'div', 'rb-dds-tools'), holder = gitPart(document, 'div', 'rb-dds-files');
	const move = (by: number) => { const files = [...source.files], [file] = files.splice(at, 1); files.splice(at + by, 0, file); edit({ files }); };
	// DataGrip's chooser takes files and directories at once; the one of Windows takes either, so the list has a row for each.
	let menu: HTMLElement | undefined, opener: HTMLElement | undefined;
	const shut = () => { page.ownerDocument.removeEventListener('pointerdown', beside, true); menu?.remove(); menu = undefined; }, beside = (event: Event) => { const target = event.target as HTMLElement; if (!menu?.contains(target) && !target.closest?.('.rb-dds-adds')) shut(); };
	const add = (under: HTMLElement) => {
		if (menu) { shut(); return; }
		const made = menu = gitPart(document, 'div', 'rb-dds-menu'); opener = under; made.setAttribute('role', 'menu');
		for (const [label, folders] of [['DDL Files', false], ['Directories', true], ['Files Scope', undefined]] as const) {
			const row = gitPart(document, 'button', 'rb-dds-menu-row', label); row.type = 'button'; row.setAttribute('role', 'menuitem'); row.disabled = folders === undefined;
			row.addEventListener('click', () => { shut(); act('ddlPick', { folders }); }); made.append(row);
		}
		const box = under.getBoundingClientRect(), base = page.getBoundingClientRect(); made.style.left = `${box.left - base.left}px`; made.style.top = `${box.bottom - base.top + 2}px`;
		page.append(made); page.ownerDocument.addEventListener('pointerdown', beside, true); endWithFocus(made, shut, () => under.focus()); made.querySelector('button')?.focus();
	};
	page.addEventListener('keydown', event => { if (event.key === 'Escape' && menu) { event.stopPropagation(); shut(); opener?.focus(); } });
	const plus = button('Add', 'add', () => add(plus)), dialect = gitPart(document, 'select', 'rb-dialog-input');
	plus.classList.add('rb-dds-adds');
	tools.append(plus, button('Remove', 'remove', () => edit({ files: source.files.filter(file => file !== chosenFile) }), at < 0), button('Up', 'arrow-up', () => move(-1), at < 1), button('Down', 'arrow-down', () => move(1), at < 0 || at === source.files.length - 1),
		button('Configure SQL Dialect', 'edit', () => dialect.focus()));
	if (source.files.length) {
		holder.setAttribute('role', 'listbox'); holder.setAttribute('aria-label', 'Sources');
		for (const file of source.files) {
			const row = gitPart(document, 'button', 'rb-dds-file', file); row.type = 'button'; row.title = file; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(file === chosenFile));
			row.addEventListener('click', () => { chosenFile = file; page.replaceWith(ddlSourcePage(document, source, act, off)); }); holder.append(row);
		}
	} else { const link = gitPart(document, 'button', 'rb-dds-link rb-dds-adds', 'Add directories or DDL files'); link.type = 'button'; link.disabled = off; link.addEventListener('click', () => add(link)); holder.append(link); }
	const sync = gitChoice(document, 'checkbox', 'Auto sync', source.autoSync); sync.input.disabled = off; sync.input.addEventListener('change', () => edit({ autoSync: sync.input.checked }));
	for (const label of ['', ...source.dialects]) { const option = gitPart(document, 'option', '', label || 'UNKNOWN'); option.value = label; dialect.append(option); }
	dialect.value = source.dialect; dialect.disabled = off; dialect.setAttribute('aria-label', 'Dialect'); dialect.addEventListener('change', () => edit({ dialect: dialect.value }));
	const problem = gitPart(document, 'div', 'rb-dds-problem'); problem.hidden = !source.problem; problem.append(gitPart(document, 'span', 'codicon codicon-warning'), gitPart(document, 'b', '', 'Incomplete configuration'), gitPart(document, 'span', '', `: ${source.problem ?? ''}`));
	const foot = gitPart(document, 'div', 'rb-dds-dialect'); foot.append(gitPart(document, 'span', '', 'Dialect:'), dialect);
	const head = gitPart(document, 'div', 'rb-dds-name'); head.append(gitPart(document, 'span', '', 'Name:'), name);
	page.append(head, tabs, ...chosenTab.tab === 'Sources' ? [tools, holder, sync.row] : [ddlLayoutPage(document, source, act, off)], problem, foot);
	return page;
}

export function connectDatabaseDialogs(workbench: DatabaseDialogsWorkbench): void {
	const { dialogs } = workbench, text = (value: unknown) => typeof value === 'string' ? value : undefined;
	const host: GitDialogHost = { root: dialogs.root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: dialogs.focusBack, menu: (point, label, entries) => workbench.menu?.(point, label, entries),
		pickFile: file => workbench.run('rocketbrain.desktop.pickPath', { open: file, title: 'Select Database Location' }).then(text), pickFolder: folder => workbench.run('rocketbrain.desktop.pickPath', { folder }).then(text) };
	const open = (options: Record<string, unknown>) => workbench.run('rocketbrain.desktop.dataSourcesDialog', options);
	const place = async () => text(await workbench.run('rocketbrain.db.files.placeFolder')) ?? '';
	const task = (id: string, run: () => Promise<unknown>) => workbench.command(`rocketbrain.desktop.${id}`, async () => {
		if (dialogs.closeDialog) return;
		try { await run(); } catch (error) { workbench.fail(error); }
	});
	task('newSourceFromUrl', async () => { const made = await showSourceFromUrl(host); if (made) await open(made); });
	task('newDdlSource', () => open({ ddl: true }));
	task('newSourceInPath', async () => { const made = await showSourceInPath(host, { folder: await place() }); if (made) await open(made); });
	task('newSourceFromFile', async () => {
		const file = await host.pickFile(await place()); if (!file) return;
		// The kind of the file is read from its first bytes; one that says nothing is asked for.
		const engine = text(await workbench.run('rocketbrain.db.files.kindOfDatabase', file));
		if (engine) await open({ engine, file }); else { const made = await showSourceInPath(host, { folder: file.replace(/[\\/][^\\/]*$/u, '') }); if (made) await open(made); }
	});
	task('newQueryFile', async () => { const made = await showQueryFile(host, { folder: await place() }); if (made) await workbench.run('rocketbrain.db.files.newQueryFile', made); });
	// A question of the extension in a window of the workbench: true for its first button. One that need not be asked again says both.
	workbench.command('rocketbrain.desktop.question', async request => {
		const { title, message, ok = 'Yes', cancel = 'No', again, width } = (request ?? {}) as Record<string, unknown>;
		if (dialogs.closeDialog || !text(title)) return false;
		if (again === true) return await showGitChoice(host, { title: text(title)!, text: text(message) ?? '', ok: text(ok), cancel: text(cancel), width: typeof width === 'number' ? width : undefined }) ?? false;
		return !!await showGitConfirm(host, { title: text(title)!, text: text(message) ?? '', ok: text(ok), cancel: text(cancel) });
	});
	const record = (value: unknown) => (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
	workbench.command('rocketbrain.desktop.statements', async request => {
		const { title, qualify, boxes, reformat, texts } = record(request);
		if (dialogs.closeDialog || !text(title)) return undefined;
		return showStatements(host, { title: text(title)!, qualify: qualify === true, boxes: Array.isArray(boxes) ? boxes.filter((item): item is string => typeof item === 'string') : [], reformat: reformat === true, texts: record(texts) as Record<string, string> });
	});
	workbench.command('rocketbrain.desktop.objectMigration', request => {
		const preview = text(record(request).preview);
		if (dialogs.closeDialog || !preview || preview.length > 262144) return undefined;
		return showObjectMigration(host, preview);
	});
	// `preview` names the command of the extension that writes the statements for a name.
	workbench.command('rocketbrain.desktop.renameObject', async request => {
		const { kind, name, preview, source, scopes, search } = record(request);
		if (dialogs.closeDialog || !text(kind) || !text(name) || !text(preview)) return undefined;
		const list = Array.isArray(scopes) ? scopes.filter((item): item is RenameScope => !!text(record(item).id) && !!text(record(item).label)) : undefined;
		const saved = record(search);
		return showObjectRename(host, { kind: text(kind)!, name: text(name)!, source: text(source), scopes: list?.length ? list : undefined,
			search: { loaded: saved.loaded === true, comments: saved.comments !== false, text: saved.text !== false } }, async next => {
			const answer = record(await workbench.run(text(preview)!, next));
			if (text(answer.error)) throw Error(text(answer.error));
			return text(answer.text) ?? '';
		});
	});
	workbench.command('rocketbrain.desktop.renameChanges', () => {
		if (dialogs.closeDialog) return undefined;
		return gitDialog<'rerun' | 'continue'>(host, { title: 'Changes Detected', width: 470, mark: 'warning', ok: 'Rerun Search',
			text: 'Files have changed since the search. Run the search again to review them. Continue will rename the database object and update only unchanged files.' }, (body, frame) => {
			const proceed = gitPart(body.ownerDocument, 'button', 'rb-dialog-button', 'Continue');
			proceed.type = 'button'; frame.accept.after(proceed); proceed.addEventListener('click', () => frame.finish('continue'));
			return { focus: frame.accept, read: () => 'rerun' };
		});
	});
	// Evaluate Expression… of a console: `evaluate` names the command of the extension that answers an expression for the console `uri`.
	// The last expressions are kept while Rocketbrain runs, for the list beside the field.
	let expressions: string[] = [];
	workbench.command('rocketbrain.desktop.sqlEvaluate', async request => {
		const { expression, evaluate, count, uri } = record(request);
		if (dialogs.closeDialog || !text(evaluate) || !text(uri)) return;
		const make = await workbench.run('rocketbrain.desktop.sqlField').catch(() => undefined); if (dialogs.closeDialog) return;
		const history = (value?: string) => { if (value) expressions = [value, ...expressions.filter(item => item !== value)].slice(0, 20); return expressions; };
		showSqlEvaluate({ ...host, history }, text(expression) ?? '', async value => {
			const answer = record(await workbench.run(text(evaluate)!, text(uri), value));
			if (text(answer.error)) throw Error(text(answer.error));
			return Array.isArray(answer.items) ? answer.items as SqlEvaluation[] : [];
		}, async value => {
			const answer = record(text(count) ? await workbench.run(text(count)!, text(uri), value) : undefined);
			if (typeof answer.count !== 'number') throw Error(text(answer.error) ?? 'The rows were not counted.');
			return answer.count;
		}, typeof make === 'function' ? { console: text(uri)!, make: make as (options: SqlFieldOptions) => SqlField } : undefined);
	});
	// Set Color > Custom: `source` is the data source to color, or `target` the row (a data source, a folder of them or a row below a
	// data source, with the ids of the rows above it). OK colors it unless Apply already gave it the same hue.
	workbench.command('rocketbrain.desktop.customHueDialog', async request => {
		const { hue, source, target } = record(request), row = record(target);
		if (dialogs.closeDialog || !text(source)) return undefined;
		const above = Array.isArray(row.above) ? row.above.filter((item): item is string => typeof item === 'string').slice(0, 64) : [];
		const given = row.kind === 'source-folder' && text(row.folderPath) ? { kind: 'source-folder', folderPath: text(row.folderPath) }
			: row.kind === 'row' && text(row.id) ? { kind: 'row', id: text(row.id), above } : { kind: 'profile', profileId: text(row.profileId) ?? text(source) };
		const color = (value: number) => workbench.run('rocketbrain.connections.setColor', `hue:${value}`, given);
		let last: number | undefined;
		const chosen = await showCustomHue(host, { hue: typeof hue === 'number' ? hue : 0, apply: async value => { await color(value); last = value; } });
		if (chosen && chosen.hue !== last) await color(chosen.hue);
		return chosen;
	});
	workbench.command('rocketbrain.desktop.pageSize', async request => {
		const { size, standard } = record(request), isSize = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
		if (dialogs.closeDialog || !isSize(size)) return undefined;
		return showPageSize(host, { size, standard: isSize(standard) && standard ? standard : 500 });
	});
	task('newDriver', () => open({ section: 'Drivers', addDriver: true }));
	task('dataSourceTemplates', () => open({ section: 'Data Source Templates' }));
}
// END ROCKETBRAIN DATABASE DIALOGS
