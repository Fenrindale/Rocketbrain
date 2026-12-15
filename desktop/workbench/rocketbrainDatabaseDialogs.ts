import { gitChoice, gitDialog, gitField, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN DATABASE DIALOGS
// The small windows behind File > New of the Database mode, laid out as DataGrip 2026.3 shows them (orig-dg/pages-0309): a data
// source from a URL, from a path or from a file, and a query file. A source is only drafted here; Data Sources and Drivers opens
// with it, and nothing is kept before OK or Apply there.

export interface DatabaseDialogsWorkbench {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack'>;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	command(id: string, run: (request?: unknown) => unknown): void;
	fail(error: unknown): void;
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

/** `preview(name)` gives the statements for a new name. */
export interface ObjectRenameRequest { kind: string; name: string }
export function showObjectRename(host: GitDialogHost, request: ObjectRenameRequest, preview: (name: string) => Promise<string>): Promise<{ name: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ name: string }>(host, { title: 'Rename', width: 427, ok: 'Refactor', help: true }, (body, frame) => {
		const name = gitInput(document, request.name, 'New name'), options = gitPart(document, 'div', 'rb-dbd-rename-options'), statements = previewText(document, 'Preview'), later = gitPart(document, 'button', 'rb-dialog-button', 'Preview');
		body.classList.add('rb-dbd-rename');
		// The definitions of other objects and the text of files are not searched, so these say what is done and cannot be changed.
		const loaded = gitChoice(document, 'checkbox', 'Search in loaded sources', false), comments = gitChoice(document, 'checkbox', 'Search in comments and strings', false), occurrences = gitChoice(document, 'checkbox', 'Search for text occurrences', false);
		for (const box of [loaded, comments, occurrences]) box.input.disabled = true;
		options.append(loaded.row, occurrences.row, comments.row);
		const scope = gitPart(document, 'select', 'rb-dialog-input'), files = gitPart(document, 'option', '', 'Project Files');
		scope.append(files); scope.disabled = true; scope.setAttribute('aria-label', 'Scope');
		const place = gitPart(document, 'div', 'rb-pd-scope'), more = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…'), field = gitField(document, `Rename ${request.kind} '${request.name}' and its usages to:`, name);
		place.append(gitPart(document, 'span', '', 'Scope:')); more.type = 'button'; more.disabled = true; more.setAttribute('aria-label', 'Choose a scope'); field.classList.add('rb-dbd-stacked');
		later.type = 'button'; later.disabled = true; frame.accept.after(later);
		let asked = 0;
		const check = async () => {
			const now = ++asked, next = name.value.trim(), same = !next || next === request.name;
			frame.accept.disabled = true;
			frame.say(same ? 'Nothing to rename' : undefined);
			if (same) { statements.value = ''; return; }
			let text = '', problem: string | undefined;
			try { text = await preview(next); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
			// An answer for a name that was typed over is too late.
			if (now !== asked) return;
			statements.value = text; frame.say(problem); frame.accept.disabled = Boolean(problem) || !text;
		};
		name.addEventListener('input', () => { void check(); });
		void check();
		body.append(field, options, place, line(document, scope, more), previewPart(document, statements, false), statements);
		return { focus: name, read: () => ({ name: name.value.trim() }) };
	});
}

export function connectDatabaseDialogs(workbench: DatabaseDialogsWorkbench): void {
	const { dialogs } = workbench, text = (value: unknown) => typeof value === 'string' ? value : undefined;
	const host: GitDialogHost = { root: dialogs.root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: dialogs.focusBack, menu: () => undefined,
		pickFile: file => workbench.run('rocketbrain.desktop.pickPath', { open: file, title: 'Select Database Location' }).then(text), pickFolder: folder => workbench.run('rocketbrain.desktop.pickPath', { folder }).then(text) };
	const open = (options: Record<string, unknown>) => workbench.run('rocketbrain.desktop.dataSourcesDialog', options);
	const place = async () => text(await workbench.run('rocketbrain.db.files.placeFolder')) ?? '';
	const task = (id: string, run: () => Promise<unknown>) => workbench.command(`rocketbrain.desktop.${id}`, async () => {
		if (dialogs.closeDialog) return;
		try { await run(); } catch (error) { workbench.fail(error); }
	});
	task('newSourceFromUrl', async () => { const made = await showSourceFromUrl(host); if (made) await open(made); });
	task('newSourceInPath', async () => { const made = await showSourceInPath(host, { folder: await place() }); if (made) await open(made); });
	task('newSourceFromFile', async () => {
		const file = await host.pickFile(await place()); if (!file) return;
		// The kind of the file is read from its first bytes; one that says nothing is asked for.
		const engine = text(await workbench.run('rocketbrain.db.files.kindOfDatabase', file));
		if (engine) await open({ engine, file }); else { const made = await showSourceInPath(host, { folder: file.replace(/[\\/][^\\/]*$/u, '') }); if (made) await open(made); }
	});
	task('newQueryFile', async () => { const made = await showQueryFile(host, { folder: await place() }); if (made) await workbench.run('rocketbrain.db.files.newQueryFile', made); });
	// A question of the extension in a window of the workbench: true for its first button.
	workbench.command('rocketbrain.desktop.question', async request => {
		const { title, message, ok = 'Yes', cancel = 'No' } = (request ?? {}) as Record<string, unknown>;
		if (dialogs.closeDialog || !text(title)) return false;
		return !!await showGitConfirm(host, { title: text(title)!, text: text(message) ?? '', ok: text(ok), cancel: text(cancel) });
	});
	const record = (value: unknown) => (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
	workbench.command('rocketbrain.desktop.statements', async request => {
		const { title, qualify, boxes, reformat, texts } = record(request);
		if (dialogs.closeDialog || !text(title)) return undefined;
		return showStatements(host, { title: text(title)!, qualify: qualify === true, boxes: Array.isArray(boxes) ? boxes.filter((item): item is string => typeof item === 'string') : [], reformat: reformat === true, texts: record(texts) as Record<string, string> });
	});
	// `preview` names the command of the extension that writes the statements for a name.
	workbench.command('rocketbrain.desktop.renameObject', async request => {
		const { kind, name, preview } = record(request);
		if (dialogs.closeDialog || !text(kind) || !text(name) || !text(preview)) return undefined;
		return showObjectRename(host, { kind: text(kind)!, name: text(name)! }, async next => {
			const answer = record(await workbench.run(text(preview)!, next));
			if (text(answer.error)) throw Error(text(answer.error));
			return text(answer.text) ?? '';
		});
	});
	task('newDriver', () => open({ section: 'Drivers', addDriver: true }));
	task('dataSourceTemplates', () => open({ section: 'Data Source Templates' }));
}
// END ROCKETBRAIN DATABASE DIALOGS
