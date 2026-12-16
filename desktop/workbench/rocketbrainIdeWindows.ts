import { URI } from '../../base/common/uri.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { ILoggerService } from '../../platform/log/common/log.js';
import type { LogLevel } from '../../platform/log/common/log.js';
import { NotificationText } from '../../platform/notification/common/notificationMessage.js';
import { IProcessService } from '../../platform/process/common/process.js';
import { IWorkbenchEnvironmentService } from '../services/environment/common/environmentService.js';
import { fileTemplateRows, fileTemplatesKey, fileTemplatesProblem, fileTemplateVariables, storedFileTemplates } from './rocketbrainFileTemplatesPage.js';
import type { BuiltinFileTemplate, FileTemplateRow } from './rocketbrainFileTemplatesPage.js';
import { gitBrowse, gitChoice, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN IDE WINDOWS
// File > Manage IDE Settings, File > Save File as Template… and the Help menu's windows about the application itself. The positions
// are those of orig-idea/pages-0325. src/diagnostics.js and src/own-settings.js read and write the files.

export const diagnosticLink = 'command:rocketbrain.desktop.diagnosticFile?';
// What a balloon says: text, or text with links in it.
export type BalloonText = string | readonly (string | { label: string; href: string })[];
export const balloonMessage = (message: BalloonText): string | NotificationText => typeof message === 'string' ? message : NotificationText.concat(...message.map(part => typeof part === 'string' ? part : NotificationText.link(part.label, part.href, part.label)));
export interface IdeWindowsHost {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>;
	java(): boolean;
	// The folder of the open project.
	folder(): string | undefined;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	// The message may hold a link: [text](command:id?argument).
	say(severity: 1 | 2 | 3, message: BalloonText): void;
	fail(error: unknown): void;
	copy(text: string): void;
	reveal(path: string): unknown;
	reload(): unknown;
	restart(): unknown;
	// A row of the main menu has another title.
	renamed(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	command(id: string, run: (accessor: ServicesAccessor, ...args: any[]) => unknown): void;
}

// What the application knows about its own places; Code OSS gives more in a desktop window than its interface names.
export interface IdePlaces {
	execPath?: string; appRoot?: string; userDataPath?: string; extensionsPath?: string;
	tmpDir?: URI; logsHome?: URI; logFile?: URI; userRoamingDataHome?: URI;
}
const ownPath = (first: string, ...rest: string[]) => { const slash = first.includes('\\') ? '\\' : '/'; return [first.replace(/[\\/]+$/, ''), ...rest.map(part => part.replace(/\//g, slash))].join(slash); };
const folderOf = (file: string) => file.replace(/[\\/][^\\/]*$/, '');
// The original writes the drive in capitals.
const shownPath = (path: string) => path.replace(/^[a-z](?=:)/, letter => letter.toUpperCase());
const reasonOf = (error: unknown) => error instanceof Error ? error.message : String(error);

// Special Files and Folders: the rows of the original with the places Rocketbrain has for them.
export function specialPlaces(places: IdePlaces, project?: string): (readonly [string, string])[] {
	const { execPath, appRoot, userDataPath } = places, user = places.userRoamingDataHome?.fsPath ?? (userDataPath && ownPath(userDataPath, 'User'));
	const rows: (readonly [string, string | undefined])[] = [
		['Bin directory', execPath && folderOf(execPath)], ['Config directory', user], ['IDE Installation home', execPath && folderOf(execPath)],
		['IDE Runtime', appRoot && ownPath(appRoot, 'extensions/rocketbrain/java-engine/jdk')], ['LOGS folder', places.logsHome?.fsPath], ['LOGS frontend log', places.logFile?.fsPath],
		['Lib directory', appRoot && ownPath(appRoot, 'out')], ['MISC Temp directory', places.tmpDir?.fsPath], ['Options directory', user],
		['PLUGINS Main directory', places.extensionsPath], ['PLUGINS PreInstalled directory', appRoot && ownPath(appRoot, 'extensions')], ['PROJECT BasePath', project], ['System directory', userDataPath],
	];
	return rows.filter((row): row is readonly [string, string] => !!row[1]).map(([name, path]) => [name, shownPath(path)] as const);
}
export function showSpecialPlaces(host: GitDialogHost, rows: readonly (readonly [string, string])[], actions: { copy(text: string): void; reveal(path: string): unknown }): Promise<true | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<true>(host, { title: 'Special Files and Folders', width: 1140, height: 606 }, (body, frame) => {
		const box = gitPart(document, 'div', 'rb-ide-places'), table = gitPart(document, 'table'), top = gitPart(document, 'thead'), head = gitPart(document, 'tr'), list = gitPart(document, 'tbody');
		box.tabIndex = 0; box.setAttribute('aria-label', 'Special files and folders');
		head.append(gitPart(document, 'th', '', 'Description'), gitPart(document, 'th', '', 'Path')); top.append(head); table.append(top, list); box.append(table);
		let chosen = -1;
		const choose = (index: number) => {
			chosen = Math.max(0, Math.min(rows.length - 1, index));
			[...list.children].forEach((row, at) => row.setAttribute('aria-selected', String(at === chosen)));
			list.children[chosen]?.scrollIntoView({ block: 'nearest' });
		};
		rows.forEach(([name, path], index) => {
			const row = gitPart(document, 'tr'), place = gitPart(document, 'td', '', path); place.title = path;
			row.append(gitPart(document, 'td', '', name), place);
			row.addEventListener('mousedown', () => choose(index)); row.addEventListener('dblclick', () => { void actions.reveal(path); });
			list.append(row);
		});
		box.addEventListener('keydown', event => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			choose(chosen + (event.key === 'ArrowDown' ? 1 : -1)); event.preventDefault(); event.stopPropagation();
		});
		const copy = gitPart(document, 'button', 'rb-dialog-button', 'Copy All to Clipboard');
		copy.type = 'button'; copy.addEventListener('click', () => actions.copy(rows.map(row => row.join('\t')).join('\n')));
		frame.footer.prepend(copy); body.append(box);
		return { read: () => true };
	});
}

// Debug Log Settings: a log name on each line, with :trace or :all for everything the log can write.
const debugLogKey = 'rocketbrain.debugLog.v1', traceLogs = 1 as LogLevel, debugLogs = 2 as LogLevel;
export function debugLogLevels(text: string): { name: string; level: LogLevel }[] {
	const found = new Map<string, LogLevel>();
	for (const line of text.split(/\r?\n/)) {
		const [, name = '', ends = ''] = /^\s*#?(.*?)((?::+(?:trace|all|debug|separate))*)\s*$/i.exec(line) ?? [];
		if (name.trim()) found.set(name.trim().toLowerCase(), /:(?:trace|all)/i.test(ends) ? traceLogs : debugLogs);
	}
	return [...found].map(([name, level]) => ({ name, level }));
}
interface NamedLog { resource: URI; id: string; name?: string; extensionId?: string }
export interface LogLevels { getRegisteredLoggers(): Iterable<NamedLog>; getLogLevel(resource?: URI): LogLevel; setLogLevel(resource: URI, level: LogLevel): void }
// A name stands for a log, for all logs of an extension, or for the names below it. `before` keeps the levels to go back to.
export function applyDebugLogs(service: LogLevels, text: string, before: Map<string, LogLevel>): void {
	const wanted = debugLogLevels(text), fits = (value: string | undefined, name: string) => !!value && (value.toLowerCase() === name || value.toLowerCase().startsWith(`${name}.`));
	for (const log of [...service.getRegisteredLoggers()]) {
		const key = log.resource.toString(), level = wanted.findLast(item => fits(log.name, item.name) || fits(log.id, item.name) || fits(log.extensionId, item.name))?.level, now = service.getLogLevel(log.resource);
		if (level !== undefined) { if (!before.has(key)) before.set(key, now); if (now !== level) service.setLogLevel(log.resource, level); }
		else if (before.has(key)) { const old = before.get(key)!; before.delete(key); if (now !== old) service.setLogLevel(log.resource, old); }
	}
}
export function showDebugLogs(host: GitDialogHost, text: string): Promise<{ text: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Custom Debug Log Configuration', width: 594, height: 388 }, body => {
		const area = gitPart(document, 'textarea', 'rb-dialog-input rb-ide-text'); area.value = text; area.spellcheck = false; area.setAttribute('aria-label', 'Log names');
		body.append(gitPart(document, 'p', 'rb-gitd-text', ['Logs named here also write their debug messages. Give each name its own line.', 'The names are those in the list of the Output window, or the id of an extension.',
			'End a name with :trace or :all to write everything the log has.', 'Each log has its own file already, so :separate makes no difference.', 'The list stays in force after a restart.'].join('\n')), area);
		return { focus: area, read: () => ({ text: area.value }) };
	});
}

// Memory Settings: the Java engine in the Java mode, the process of the database drivers in the Database mode.
export interface MemorySetting { key: string; what: string; least: number; most: number; read(value: unknown): number; write(value: unknown, size: number): unknown }
const heapOption = /(^|\s)-Xmx(\d+)([kKmMgG]?)(?=\s|$)/;
export const engineMemory: MemorySetting = {
	key: 'rocketbrain.java.maven.importerVmOptions', what: 'the Java engine', least: 256, most: 65536,
	read(value) {
		const found = typeof value === 'string' ? heapOption.exec(value) : null;
		if (!found) return 1024;
		const unit = found[3].toLowerCase(); return Math.round(Number(found[2]) * (unit === 'g' ? 1024 : unit === 'm' ? 1 : unit === 'k' ? 1 / 1024 : 1 / 1048576));
	},
	write(value, size) {
		const text = typeof value === 'string' ? value.trim() : '', option = `-Xmx${size}m`;
		return heapOption.test(text) ? text.replace(heapOption, (_, before: string) => before + option) : text ? `${option} ${text}` : option;
	},
};
export const driverMemory: MemorySetting = {
	key: 'rocketbrain.database.jdbcMemory', what: 'the database drivers', least: 128, most: 65536,
	read: value => typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 768, write: (_, size) => size,
};
export function showMemorySettings(host: GitDialogHost, request: { setting: MemorySetting; value: number; file: string }): Promise<{ size: number; restart: boolean } | undefined> {
	const document = host.root.ownerDocument, { setting } = request;
	return gitDialog<{ size: number; restart: boolean }>(host, { title: 'Memory Settings', width: 509, ok: 'Save and Restart' }, (body, frame) => {
		const input = gitInput(document, String(request.value), 'Maximum Heap Size'), row = gitPart(document, 'div', 'rb-ide-memory'), note = gitPart(document, 'div', 'rb-ide-saved');
		const now = gitPart(document, 'span', '', 'MiB '); now.append(gitPart(document, 'i', '', `(current value: ${request.value})`));
		row.append(gitPart(document, 'span', '', 'Maximum Heap Size:'), input, now);
		const place = gitPart(document, 'div', 'rb-ide-path', request.file), words = gitPart(document, 'div'); place.title = request.file;
		words.append(gitPart(document, 'b', '', 'Changes will be saved to'), place); note.append(gitPart(document, 'span', 'codicon codicon-info'), words);
		body.append(gitPart(document, 'p', 'rb-gitd-text', `How much memory ${setting.what} may take. A new value counts after a restart.`), row, note);
		const save = gitPart(document, 'button', 'rb-dialog-button', 'Save'); save.type = 'button'; frame.accept.classList.remove('rb-dialog-primary'); frame.accept.after(save);
		const size = () => /^\d+$/.test(input.value.trim()) ? Number(input.value.trim()) : NaN;
		const check = () => { const value = size(), fits = value >= setting.least && value <= setting.most; save.disabled = frame.accept.disabled = !fits; frame.say(fits ? undefined : `Enter a number from ${setting.least} to ${setting.most}.`); return fits; };
		input.addEventListener('input', check); save.addEventListener('click', () => { if (check()) frame.finish({ size: size(), restart: false }); });
		// No button answers Enter, as in the original.
		input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); } });
		return { focus: input, read: () => check() ? { size: size(), restart: true } : undefined };
	});
}

// Activity Monitor: the processes of Rocketbrain by their use of the processor.
interface ProcessUse { name: string; load: number; pid?: number; children?: ProcessUse[] }
export function activityText(roots: readonly unknown[], names: readonly (readonly [number, string])[] = []): string {
	const known = new Map(names), rows: { name: string; load: number }[] = [];
	const visit = (item: ProcessUse) => {
		if (!item || typeof item.load !== 'number') return;
		const [, program] = /([^\\/"]+?)(?:\.exe)?"?$/i.exec(item.name.trim()) ?? [];
		rows.push({ name: known.get(item.pid ?? -1) || program || item.name, load: item.load }); item.children?.forEach(visit);
	};
	roots.forEach(root => visit(root as ProcessUse));
	const line = (load: number, name: string) => `${load.toFixed(1).padStart(5)}  ${name}`;
	const busy = rows.filter(row => row.load >= 0.05).sort((a, b) => b.load - a.load || a.name.localeCompare(b.name));
	return [' %CPU  Subsystem', '', line(rows.reduce((sum, row) => sum + row.load, 0), '<all processes of Rocketbrain>'), ...busy.map(row => line(row.load, row.name))].join('\n');
}
export function showActivity(host: GitDialogHost, read: () => Promise<string>, every = 2000): Promise<true | undefined> {
	const document = host.root.ownerDocument, view = document.defaultView!;
	return gitDialog<true>(host, { title: 'Activity Monitor', width: 740, height: 310, cancel: null }, (body, frame) => {
		const area = gitPart(document, 'textarea', 'rb-dialog-input rb-ide-text');
		area.readOnly = true; area.spellcheck = false; area.wrap = 'off'; area.setAttribute('aria-label', 'Activity'); area.value = ' %CPU  Subsystem'; body.append(area);
		const next = async () => {
			try {
				const text = await read(), from = area.selectionStart, to = area.selectionEnd, top = area.scrollTop;
				if (!frame.dialog.isConnected) return;
				if (area.value !== text) { area.value = text; area.setSelectionRange(from, to); area.scrollTop = top; }
				frame.say(undefined);
			} catch (error) { if (!frame.dialog.isConnected) return; frame.say(`The processes could not be read: ${reasonOf(error)}`); }
			view.setTimeout(() => { if (frame.dialog.isConnected) void next(); }, every);
		};
		view.setTimeout(() => { void next(); }, 0);
		return { read: () => true };
	});
}

// Export Settings: the parts to export, and the file they go to.
export interface SettingsPart { id: string; label: string; note?: string }
// The buttons beside OK: all parts, none of them, or the others.
function partButtons(document: Document, boxes: readonly { input: HTMLInputElement }[], changed: () => void): HTMLElement[] {
	const set = (label: string, on: (checked: boolean) => boolean) => {
		const button = gitPart(document, 'button', 'rb-dialog-button', label);
		button.type = 'button'; button.addEventListener('click', () => { for (const { input } of boxes) if (!input.disabled) input.checked = on(input.checked); changed(); });
		return button;
	};
	return [set('Select All', () => true), set('Select None', () => false), set('Invert', on => !on), gitPart(document, 'span', 'rb-ide-gap')];
}
export function showExportSettings(host: GitDialogHost, request: { parts: readonly SettingsPart[]; file: string }): Promise<{ ids: string[]; file: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Export Settings', width: 505, height: 349 }, (body, frame) => {
		const list = gitPart(document, 'div', 'rb-ide-parts'); list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Settings to export');
		const boxes = request.parts.map(part => { const item = gitChoice(document, 'checkbox', part.label, true); if (part.note) item.row.title = part.note; list.append(item.row); return { ...item, id: part.id }; });
		const file = gitInput(document, request.file, 'Export settings to'), chosen = () => boxes.filter(box => box.input.checked).map(box => box.id);
		const check = () => { frame.accept.disabled = !chosen().length || !file.value.trim(); };
		body.append(gitPart(document, 'div', 'rb-gitd-caption', 'Please check the settings to export:'), list, gitPart(document, 'div', 'rb-gitd-caption', 'Export settings to:'),
			gitBrowse(document, file, value => host.pickFile(value), check));
		frame.footer.prepend(...partButtons(document, boxes, check));
		list.addEventListener('change', check); file.addEventListener('input', check); check();
		return { focus: file, read: () => ({ ids: chosen(), file: file.value.trim() }) };
	});
}

// Import Settings: what to take from the chosen file. A part Rocketbrain has nothing for is shown and stays off.
export interface ImportPart { id: string; label: string; supported: boolean; note: string }
interface ImportPreview { token: string; source: string; own?: boolean; components: ImportPart[] }
export interface ImportResult { count: number; own?: boolean; skipped?: number; sources?: number; drivers?: number; requiresCredentials?: boolean }
export function importedText(source: string, { own, count, skipped, sources, drivers, requiresCredentials }: ImportResult): string {
	if (own) return `Imported from ${source}. Settings: ${count}.${sources ? ` Global data sources: ${sources}. Enter their passwords before you connect.` : ''}${skipped ? ` Not accepted: ${skipped}.` : ''}`;
	if (sources === undefined && drivers === undefined) return `Imported from ${source}. Editor settings: ${count}.`;
	return `Imported from ${source}. Global data sources: ${sources ?? 0}.${drivers ? ` Driver descriptions: ${drivers}, not shown in Data Sources and Drivers yet.` : ''}${requiresCredentials ? ' Enter the passwords here and use Test Connection.' : ''} Driver JARs were not imported.`;
}
export function showImportSettings(host: GitDialogHost, parts: readonly ImportPart[], own: boolean): Promise<string[] | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Select Components to Import', width: 505, height: 349 }, (body, frame) => {
		const list = gitPart(document, 'div', 'rb-ide-parts'); list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Settings to import');
		const database = parts.some(part => part.supported && part.id !== 'code-style'), alone = !own && database && parts.some(part => part.supported && part.id === 'code-style');
		const boxes = parts.map(part => {
			const item = gitChoice(document, 'checkbox', part.supported ? part.label : `${part.label} (not supported)`, part.supported && !(alone && part.id === 'code-style'));
			item.input.disabled = !part.supported; if (part.note) item.row.title = part.note; list.append(item.row); return { ...item, id: part.id };
		});
		const chosen = () => boxes.filter(box => box.input.checked).map(box => box.id);
		// The code style of a JetBrains file is written apart from its data sources, so that a failure can be taken back.
		const check = (last?: EventTarget | null) => {
			if (alone && chosen().length > 1) for (const box of boxes) if (box.input.checked && (box.id === 'code-style') !== (last === boxes.find(item => item.id === 'code-style')?.input)) box.input.checked = false;
			frame.accept.disabled = !chosen().length;
		};
		body.append(gitPart(document, 'div', 'rb-gitd-caption', parts.length ? 'Please check the settings to import:' : 'The file holds no settings.'), list);
		if (alone) body.append(gitPart(document, 'div', 'rb-gitd-caption', 'Code Style is imported on its own.'));
		frame.footer.prepend(...partButtons(document, boxes, check));
		list.addEventListener('change', event => check(event.target)); check();
		return { focus: boxes.find(box => !box.input.disabled)?.input, read: chosen };
	});
}

// Save File as Template: the package and the name of the file become the names New fills in.
export interface TemplateDraft { name: string; extension: string; fileName: string; text: string; reformat: boolean; live: boolean }
export function templateOf(file: { name: string; text: string; java: boolean }): TemplateDraft {
	const dot = file.name.lastIndexOf('.'), name = dot > 0 ? file.name.slice(0, dot) : file.name, extension = dot > 0 ? file.name.slice(dot + 1) : '';
	// What the template language would read as its own stays text.
	let text = file.text.replace(/\r\n?/g, '\n').replace(/\$(?=[A-Za-z_{!])|#(?=[A-Za-z_{#*[|@])/g, sign => sign === '$' ? '${DS}' : '#[[#]]#');
	if (file.java && extension.toLowerCase() === 'java') {
		text = text.replace(/^(\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/.*\n\s*)*package\s+)[\w.]+(\s*;)/, (_, before: string, after: string) => `${before}\${PACKAGE_NAME}${after}`);
		if (/^[A-Za-z_]\w*$/.test(name)) text = text.replace(new RegExp(`(?<![\\w.$])${name}(?![\\w$])`, 'g'), () => '${NAME}');
	}
	return { name, extension, fileName: '', text, reformat: true, live: false };
}
export function withTemplate(builtin: readonly BuiltinFileTemplate[], stored: unknown, java: boolean, draft: TemplateDraft): { stored: unknown[] } | { problem: string } {
	const { rows, hidden } = fileTemplateRows(builtin, stored, java), same = (row: FileTemplateRow) => row.group === 'files' && !row.parent && row.name === draft.name && row.extension === draft.extension;
	if (rows.some(row => same(row) && row.builtin)) return { problem: `Rocketbrain brings a template named '${draft.name}.${draft.extension}' already. Choose another name.` };
	const old = rows.find(same), row: FileTemplateRow = { name: draft.name, extension: draft.extension, fileName: draft.fileName, text: draft.text, live: draft.live, reformat: draft.reformat, group: 'files' };
	const next = old ? rows.map(item => item === old ? row : item.parent === old ? { ...item, parent: row } : item) : [...rows, row], problem = fileTemplatesProblem(next);
	return problem ? { problem } : { stored: storedFileTemplates(next, hidden) };
}
export function showSaveAsTemplate(host: GitDialogHost, draft: TemplateDraft, save: (draft: TemplateDraft) => Promise<string | undefined>): Promise<true | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<true>(host, { title: 'Save File as Template', width: 440, height: 406, help: true }, (body, frame) => {
		const name = gitInput(document, draft.name, 'Name'), extension = gitInput(document, draft.extension, 'Extension'), fileName = gitInput(document, draft.fileName, 'File name'), area = gitPart(document, 'textarea', 'rb-dialog-input rb-ide-text');
		fileName.placeholder = 'Name and path of the file to make'; area.value = draft.text; area.spellcheck = false; area.wrap = 'off'; area.setAttribute('aria-label', 'Template text');
		const fields = gitPart(document, 'div', 'rb-ide-template'), part = (text: string) => gitPart(document, 'span', '', text);
		fields.append(part('Name:'), name, part('Extension:'), extension, part('File name:'), fileName);
		const reformat = gitChoice(document, 'checkbox', 'Reformat according to style', draft.reformat), live = gitChoice(document, 'checkbox', 'Enable Live Templates', draft.live), boxes = gitPart(document, 'div', 'rb-ide-boxes');
		boxes.append(reformat.row, live.row);
		const words = gitPart(document, 'div', 'rb-ide-description'); words.tabIndex = 0; words.setAttribute('aria-label', 'Description');
		words.append(gitPart(document, 'p', '', 'New starts a file with this text. These names are filled in when the file is made:'));
		const list = gitPart(document, 'dl', 'rb-ft-variables'); for (const [key, meaning] of fileTemplateVariables) list.append(gitPart(document, 'dt', '', `\${${key}}`), gitPart(document, 'dd', '', meaning));
		words.append(list); body.append(fields, area, boxes, gitPart(document, 'div', 'rb-gitd-caption', 'Description:'), words);
		const apply = gitPart(document, 'button', 'rb-dialog-button', 'Apply'); apply.type = 'button'; frame.footer.append(apply);
		const read = (): TemplateDraft => ({ name: name.value.trim(), extension: extension.value.trim().replace(/^\./, ''), fileName: fileName.value.trim(), text: area.value, reformat: reformat.input.checked, live: live.input.checked });
		const changed = () => { frame.accept.disabled = !name.value.trim(); apply.disabled = frame.accept.disabled; frame.say(undefined); };
		for (const input of [name, extension, fileName, area, reformat.input, live.input]) input.addEventListener('input', changed);
		let saving = false;
		const keep = async (close: boolean) => {
			if (saving) return;
			saving = true;
			try { const problem = await save(read()); frame.say(problem); if (!problem) { apply.disabled = true; if (close) frame.finish(true); } }
			catch (error) { frame.say(`The template could not be saved: ${reasonOf(error)}`); }
			finally { saving = false; }
		};
		apply.addEventListener('click', () => { void keep(false); });
		changed(); apply.disabled = true;
		return { focus: name, read: () => { void keep(true); return undefined; } };
	});
}

export function connectIdeWindows(host: IdeWindowsHost): { profiling(): boolean; dispose(): void } {
	const own = host.dialogs as GitDialogHost, files: string[] = [], levels = new Map<string, LogLevel>(), drops: { dispose(): void }[] = [];
	const places = (accessor: ServicesAccessor) => accessor.get(IWorkbenchEnvironmentService) as unknown as IdePlaces;
	let profiling = false, busy = false;
	// A link in a balloon names its file by number, so that it holds no path.
	const link = (text: string, file: string) => { files.push(file); return { label: text, href: `${diagnosticLink}${files.length - 1}` }; };
	const folder = (accessor: ServicesAccessor) => { const found = places(accessor).userDataPath; if (!found) throw Error('The folder of Rocketbrain is unknown.'); return ownPath(found, 'snapshots'); };
	const working = async (action: () => Promise<unknown>) => { if (busy) return; busy = true; try { await action(); } catch (error) { host.fail(error); } finally { busy = false; } };
	const settingsFile = (accessor: ServicesAccessor) => { const user = places(accessor).userRoamingDataHome?.fsPath; return user ? shownPath(ownPath(user, 'settings.json')) : 'settings.json'; };
	const saved = async (command: string, request: object, message: (file: string) => BalloonText) => { const done = await host.run<{ file: string }>(`rocketbrain.diagnostics.${command}`, request); if (done?.file) host.say(1, message(done.file)); return done; };

	host.command('rocketbrain.desktop.diagnosticFile', (_, index: unknown) => {
		const file = files[Number(index)];
		return file && (file.endsWith('.txt') ? host.run('vscode.open', URI.file(file)) : host.reveal(file));
	});
	host.command('rocketbrain.desktop.specialFiles', accessor => showSpecialPlaces(own, specialPlaces(places(accessor), host.folder()), { copy: host.copy, reveal: host.reveal }));
	host.command('rocketbrain.desktop.activityMonitor', accessor => {
		const processes = accessor.get(IProcessService);
		return showActivity(own, async () => { const found = await processes.resolveProcesses(); return activityText(found.processes.map(item => item.rootProcess), found.pidToNames); });
	});
	host.command('rocketbrain.desktop.dumpThreads', accessor => { const to = folder(accessor); return working(() => saved('dumpThreads', { folder: to }, file => ['The thread dump is ', link('taken', file), '.'])); });
	host.command('rocketbrain.desktop.memorySnapshot', accessor => { const to = folder(accessor); return working(() => saved('memorySnapshot', { folder: to }, file => ['The memory snapshot is ', link('saved', file), '.'])); });
	host.command('rocketbrain.desktop.cpuProfiling', accessor => { const to = folder(accessor); return working(async () => {
		if (!profiling) {
			await host.run('rocketbrain.diagnostics.startProfile'); profiling = true; host.renamed();
			host.say(1, 'CPU usage is being recorded. Stop CPU Usage Profiling in the Help menu ends it.');
			return;
		}
		try { if (!await saved('stopProfile', { folder: to }, file => ['The CPU profile is ', link('saved', file), '.'])) host.say(1, 'There was no CPU usage to save.'); }
		finally { profiling = false; host.renamed(); }
	}); });
	host.command('rocketbrain.desktop.collectLogs', accessor => {
		const to = folder(accessor), logs = places(accessor).logsHome?.fsPath;
		return working(() => saved('collectLogs', { logs, folder: to, about: { mode: host.java() ? 'Java' : 'Database' } }, file => ['The logs are collected in one file. ', link('Show in Explorer', file)]));
	});

	// The list is applied at the start, after each change and to every log that comes later.
	host.command('rocketbrain.desktop.debugLogs.apply', accessor => {
		if (!drops.length && !host.read(debugLogKey)) return;
		const service = accessor.get(ILoggerService), apply = () => applyDebugLogs(service as unknown as LogLevels, host.read(debugLogKey) ?? '', levels);
		if (!drops.length) drops.push(service.onDidChangeLoggers(apply));
		apply();
	});
	host.command('rocketbrain.desktop.debugLogSettings', async () => {
		const answer = await showDebugLogs(own, host.read(debugLogKey) ?? '');
		if (!answer) return;
		host.write(debugLogKey, answer.text.trim() ? answer.text : ''); await host.run('rocketbrain.desktop.debugLogs.apply');
	});

	host.command('rocketbrain.desktop.memorySettings', async accessor => {
		const settings = accessor.get(IConfigurationService), setting = host.java() ? engineMemory : driverMemory, value = settings.getValue(setting.key), now = setting.read(value);
		const answer = await showMemorySettings(own, { setting, value: now, file: settingsFile(accessor) });
		if (!answer) return;
		try {
			if (answer.size !== now) await settings.updateValue(setting.key, setting.write(value, answer.size), ConfigurationTarget.USER);
			if (answer.restart) await host.reload();
		} catch (error) { host.fail(error); }
	});

	host.command('rocketbrain.desktop.exportSettings', async accessor => {
		const picker = accessor.get(IFileDialogService);
		const dialogs: GitDialogHost = { root: own.root, get closeDialog() { return own.closeDialog; }, set closeDialog(value) { own.closeDialog = value; },
			menu: (point, label, entries) => own.menu(point, label, entries), pickFolder: () => Promise.resolve(undefined), focusBack: previous => own.focusBack?.(previous),
			pickFile: async file => (await picker.showSaveDialog({ title: 'Export settings to', defaultUri: file ? URI.file(file) : undefined, filters: [{ name: 'ZIP', extensions: ['zip'] }] }))?.fsPath };
		try {
			const found = await host.run<{ components: SettingsPart[]; file: string }>('rocketbrain.settingsFile.components');
			if (!found) return;
			const answer = await showExportSettings(dialogs, { parts: found.components, file: shownPath(found.file) });
			if (!answer) return;
			if (await host.run<boolean>('rocketbrain.settingsFile.exists', { file: answer.file }) && !await showGitConfirm(own, { title: 'File Already Exists', text: `Replace ${answer.file}?`, ok: 'Replace', mark: 'warning' })) return;
			await host.run('rocketbrain.settingsFile.export', answer);
			host.say(1, ['The settings are exported. ', link('Show in Explorer', answer.file)]);
		} catch (error) { host.fail(error); }
	});
	host.command('rocketbrain.desktop.importSettings', async () => {
		const call = 'rocketbrain.desktop.jetbrainsCodeStyle';
		try {
			const found = await host.run<ImportPreview>(`${call}.chooseArchiveComponentsAndPreview`);
			if (!found) return;
			if (typeof found.token !== 'string' || !Array.isArray(found.components)) throw Error('The settings file could not be read.');
			const ids = await showImportSettings(own, found.components, !!found.own);
			if (!ids) { await host.run(`${call}.cancel`, found.token); return; }
			host.say(1, importedText(found.source, await host.run<ImportResult>(`${call}.applyArchiveComponents`, found.token, ids) ?? { count: 0 }));
		} catch (error) { host.fail(error); }
	});
	host.command('rocketbrain.desktop.restoreDefaultSettings', async () => {
		try {
			const backup = await host.run<string>('rocketbrain.settingsFile.backupFolder');
			if (!backup || !await showGitConfirm(own, { title: 'Restore Default IDE Settings?', text: `What you have set until now is moved to\n${shownPath(backup)}`, ok: 'Restore and Restart', mark: 'warning' })) return;
			await host.run('rocketbrain.settingsFile.restore', { folder: backup }); await host.restart();
		} catch (error) { host.fail(error); }
	});

	host.command('rocketbrain.desktop.saveFileAsTemplate', async accessor => {
		const editors = accessor.get(ICodeEditorService), settings = accessor.get(IConfigurationService), model = (editors.getFocusedCodeEditor() ?? editors.getActiveCodeEditor())?.getModel();
		if (!model) return;
		const draft = templateOf({ name: model.uri.path.split('/').pop() || 'Template', text: model.getValue(), java: host.java() });
		try {
			const builtin = await host.run<BuiltinFileTemplate[]>('rocketbrain.project.builtinTemplates') ?? [];
			await showSaveAsTemplate(own, draft, async given => {
				const next = withTemplate(builtin, settings.inspect(fileTemplatesKey).userValue, host.java(), given);
				if ('problem' in next) return next.problem;
				await settings.updateValue(fileTemplatesKey, next.stored, ConfigurationTarget.USER);
				return undefined;
			});
		} catch (error) { host.fail(error); }
	});
	return { profiling: () => profiling, dispose() { for (const item of drops) item.dispose(); } };
}
// END ROCKETBRAIN IDE WINDOWS
