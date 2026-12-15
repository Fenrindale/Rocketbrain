import { gitDialog, gitField, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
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
	task('newDriver', () => open({ section: 'Drivers', addDriver: true }));
	task('dataSourceTemplates', () => open({ section: 'Data Source Templates' }));
}
// END ROCKETBRAIN DATABASE DIALOGS
