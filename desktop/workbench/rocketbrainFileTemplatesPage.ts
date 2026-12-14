import { newElementIcon } from './rocketbrainNewElement.js';

// BEGIN ROCKETBRAIN FILE TEMPLATES PAGE
// Editor > File and Code Templates as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea and orig-dg/pages-0292/templates, and
// templates-act for what the buttons do). Scheme with a line under it, the tabs Files, Includes, Code and Other (DataGrip: no Other,
// and Code is disabled), then a list with Create Template, Create Child Template File, Remove, Copy and Revert to Original beside the
// chosen template's text, its two check boxes and a description.
// New (Alt+Insert) makes its files from these templates. The texts come from src/file-code-templates.js and are Rocketbrain's own.
// A template Rocketbrain makes nothing from, and every one on Code and Other, can be read here but not changed.
// Default templates are kept with the user's settings and Project ones with the workspace's.

export const fileTemplatesKey = 'rocketbrain.fileTemplates';
export const fileTemplateSchemeKey = 'rocketbrain.fileTemplateScheme';
type FileTemplateGroup = 'files' | 'includes' | 'code' | 'other';
export interface BuiltinFileTemplate {
	name: string; extension: string; text: string; group: FileTemplateGroup; live: boolean; reformat: boolean; used: boolean;
	database?: boolean; folder?: string;
}
// One entry of rocketbrain.fileTemplates: a changed built-in template, or one the user added.
export interface StoredFileTemplate {
	name: string; extension: string; text: string; group?: 'includes'; liveTemplates?: true; reformat?: false; fileName?: string; parent?: string;
}
export interface FileTemplateRow {
	name: string; extension: string; fileName: string; text: string; live: boolean; reformat: boolean; group: FileTemplateGroup;
	builtin?: BuiltinFileTemplate; parent?: FileTemplateRow;
}
export interface FileTemplatesContext {
	content: HTMLElement; java: boolean; layer(): HTMLElement; project: boolean;
	load(): Promise<unknown>;
	// The page is the one on screen: the built-in templates may arrive after another page was opened.
	shown(): boolean;
	value(key: string, project: boolean): unknown; stage(key: string, project: boolean, value: unknown): void;
}

const fileTemplateKey = (row: { group?: string; name: string; extension: string }) => `${row.group ?? 'files'}/${row.name}.${row.extension}`;
const templateOrder = (a: FileTemplateRow, b: FileTemplateRow) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
export const fileTemplateChanged = (row: FileTemplateRow): boolean => !row.builtin || row.text !== row.builtin.text || row.live !== row.builtin.live || row.reformat !== row.builtin.reformat;

// The rows of a scheme, and the stored entries this mode does not show (DataGrip has none of IntelliJ IDEA's Java templates).
export function fileTemplateRows(builtin: readonly BuiltinFileTemplate[], stored: unknown, java: boolean): { rows: FileTemplateRow[]; hidden: StoredFileTemplate[] } {
	const entries = (Array.isArray(stored) ? stored : []).filter((item): item is StoredFileTemplate => Boolean(item) && typeof item === 'object' &&
		typeof item.name === 'string' && typeof item.text === 'string' && (item.group === undefined || item.group === 'files' || item.group === 'includes'))
		.map(item => ({ ...item, extension: typeof item.extension === 'string' ? item.extension : '' }));
	const changed = new Map(entries.map(item => [fileTemplateKey(item), item]));
	const rows: FileTemplateRow[] = [], hidden: StoredFileTemplate[] = [];
	for (const template of builtin) {
		const own = changed.get(fileTemplateKey(template));
		changed.delete(fileTemplateKey(template));
		if (!java && !template.database) { if (own) hidden.push(own); continue; }
		rows.push({ name: template.name, extension: template.extension, fileName: '', group: template.group, builtin: template, text: own ? own.text.replace(/\r\n?/g, '\n') : template.text,
			live: own ? own.liveTemplates === true : template.live, reformat: own ? own.reformat !== false : template.reformat });
	}
	const added = [...changed.values()].map(item => ({ item, row: { name: item.name, extension: item.extension, fileName: typeof item.fileName === 'string' ? item.fileName : '',
		group: item.group ?? 'files', text: item.text.replace(/\r\n?/g, '\n'), live: item.liveTemplates === true, reformat: item.reformat !== false } as FileTemplateRow }));
	const children = new Map<FileTemplateRow, FileTemplateRow[]>();
	for (const { item, row } of added) {
		if (!item.parent) { rows.push(row); continue; }
		const parent = added.find(other => !other.item.parent && other.row.group === 'files' && `${other.row.name}.${other.row.extension}` === item.parent)?.row;
		if (parent) { row.parent = parent; children.set(parent, [...children.get(parent) ?? [], row]); }
	}
	return { hidden, rows: (['files', 'includes', 'code', 'other'] as const).flatMap(group => {
		const own = rows.filter(row => row.group === group);
		return (group === 'other' ? own : own.sort(templateOrder)).flatMap(row => [row, ...children.get(row) ?? []]);
	}) };
}

export function storedFileTemplates(rows: readonly FileTemplateRow[], hidden: readonly StoredFileTemplate[]): StoredFileTemplate[] {
	const counts = new Map<FileTemplateRow, number>();
	return [...hidden, ...rows.filter(fileTemplateChanged).map((row): StoredFileTemplate => {
		const count = row.parent ? counts.get(row.parent) ?? 0 : 0;
		if (row.parent) counts.set(row.parent, count + 1);
		return { name: row.parent ? `${row.parent.name}.child.${count}` : row.name, extension: row.extension, text: row.text,
			...(row.group === 'includes' && { group: 'includes' as const }), ...(row.live && { liveTemplates: true as const }), ...(!row.reformat && { reformat: false as const }),
			...(row.fileName.trim() && { fileName: row.fileName.trim() }), ...(row.parent && { parent: `${row.parent.name}.${row.parent.extension}` }) };
	})];
}

// Why the templates cannot be saved, or undefined. src/file-code-templates.js leaves out entries that break these rules.
export function fileTemplatesProblem(rows: readonly FileTemplateRow[]): string | undefined {
	const seen = new Set<string>();
	for (const row of rows) {
		const shown = row.parent ? row.fileName || row.parent.name : row.name;
		if (!row.parent && (!row.name || row.name.trim() !== row.name || row.name.length > 110 || /[<>:"/\\|?*\x00-\x1f]/.test(row.name))) return row.name.trim() ? `'${row.name}' cannot be the name of a template.` : 'Give every template a name.';
		if (row.extension.length > 40 || !/^[\w.+-]*$/.test(row.extension)) return `'${row.extension}' cannot be the extension of '${shown}'.`;
		if (row.parent && !row.fileName.trim()) return `Give the child file of '${row.parent.name}' a file name.`;
		if (row.fileName.length > 400) return `The file name of '${shown}' is too long.`;
		if (row.text.length > 65536 || new TextEncoder().encode(row.text).length > 65536) return `The text of '${shown}' is too long.`;
		if (row.parent) continue;
		const key = fileTemplateKey(row);
		if (seen.has(key)) return `There are two templates named '${row.name}${row.extension ? `.${row.extension}` : ''}'.`;
		seen.add(key);
	}
	return undefined;
}

// What New puts in place of each name (predefinedVariables in src/file-code-templates.js).
export const fileTemplateVariables: readonly (readonly [string, string])[] = [
	['NAME', 'the name typed in New'], ['PACKAGE_NAME', 'the package the file goes into'], ['FILE_NAME', 'the name of the file with its extension'],
	['DIR_PATH', 'the directory of the file, from the project directory'], ['PROJECT_NAME', 'the name of the project directory'], ['PRODUCT_NAME', 'the name of this application'],
	['USER', 'the name you are signed in to this computer with'], ['DATE', 'today, as your system writes dates'], ['TIME', 'the time, as your system writes it'],
	['YEAR', 'the year'], ['MONTH', 'the month as two digits'], ['MONTH_NAME_SHORT', 'the month, shortened'], ['MONTH_NAME_FULL', 'the month'],
	['DAY', 'the day of the month'], ['HOUR', 'the hour'], ['MINUTE', 'the minute'], ['SECOND', 'the second'], ['DS', 'a dollar sign'],
];

const fileTemplateIcons: Record<string, string> = {
	java: 'coffee/amber', kt: 'symbol-misc/violet', kts: 'symbol-misc/violet', groovy: 'symbol-method/green', gradle: 'symbol-method/green', gant: 'symbol-method/green', md: 'markdown/blue',
	css: 'symbol-color/blue', less: 'symbol-color/blue', scss: 'symbol-color/blue', html: 'code/amber', xhtml: 'code/amber', xml: 'code/amber', fxml: 'code/amber', json: 'json/violet',
	js: 'symbol-event/amber', mjs: 'symbol-event/amber', jsx: 'symbol-event/blue', ts: 'symbol-event/blue', tsx: 'symbol-event/blue', yaml: 'symbol-file/red', yml: 'symbol-file/red',
	sql: 'database/blue', sh: 'terminal/green', properties: 'gear', toml: 'gear', http: 'globe/blue', dockerfile: 'package/blue',
};
const fileTemplateTabs: readonly (readonly [FileTemplateGroup, string])[] = [['files', 'Files'], ['includes', 'Includes'], ['code', 'Code'], ['other', 'Other']];

export function createFileTemplatesPage(host: any, ctx: FileTemplatesContext) {
	type Scheme = 'Default' | 'Project';
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	let builtin: BuiltinFileTemplate[] | undefined, failure = '', loading = false;
	let tab: FileTemplateGroup = 'files', closeChild: (() => void) | undefined;
	const open = new Set<string>(['JavaFX']);
	const models = new Map<Scheme, { rows: FileTemplateRow[]; hidden: StoredFileTemplate[] }>();
	// The chosen row of each tab; on Other a folder can be chosen too.
	const chosen = new Map<string, FileTemplateRow | string>();
	const scheme = (): Scheme => ctx.project && ctx.value(fileTemplateSchemeKey, true) === 'Project' ? 'Project' : 'Default';
	const model = (which = scheme()) => {
		if (!builtin) return { rows: [], hidden: [] };
		let found = models.get(which);
		if (!found) models.set(which, found = fileTemplateRows(builtin, ctx.value(fileTemplatesKey, which === 'Project'), ctx.java));
		return found;
	};
	const editable = (row: FileTemplateRow) => row.group === 'files' || row.group === 'includes' ? !row.builtin || row.builtin.used : false;
	const save = () => {
		const { rows, hidden } = model(), stored = storedFileTemplates(rows, hidden);
		ctx.stage(fileTemplatesKey, scheme() === 'Project', stored.length ? stored : undefined);
	};
	const page = {
		controls: new Map<string, HTMLElement>(), render: () => render(),
		project: () => scheme() === 'Project',
		problem: (): string | undefined => {
			for (const [which, { rows }] of models) {
				const problem = fileTemplatesProblem(rows);
				if (problem) return which === 'Project' ? `${problem} (Project)` : problem;
			}
			return undefined;
		},
		reset: () => { models.clear(); chosen.clear(); closeChild?.(); },
	};
	const load = () => {
		if (builtin || loading) return;
		loading = true; failure = '';
		Promise.resolve().then(() => ctx.load()).then(value => {
			if (!Array.isArray(value)) throw new Error('no list came back');
			builtin = value as BuiltinFileTemplate[]; models.clear();
		}).catch(error => { failure = `The templates could not be read: ${error instanceof Error ? error.message : String(error)}`; })
			.then(() => { loading = false; if (ctx.shown()) render(); });
	};

	// Revert to Original Template asks first.
	const askReset = (done: () => void) => {
		closeChild?.();
		const layer = ctx.layer(), previous = layer.ownerDocument?.activeElement as HTMLElement | null;
		const backdrop = element('div', 'rb-dialog-backdrop rb-new-refusal-backdrop'), dialog = element('div', 'rb-dialog rb-new-refusal');
		dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'Reset Template');
		dialog.style.width = '370px';
		const mark = element('span', 'rb-new-refusal-mark rb-ft-question codicon codicon-question'), text = element('div', 'rb-new-refusal-text');
		const heading = element('div', 'rb-new-refusal-title'), reason = element('div', 'rb-new-refusal-reason');
		heading.textContent = 'Reset Template'; reason.textContent = 'Go back to the text this template came with?'; text.append(heading, reason);
		const footer = element('div', 'rb-dialog-actions'), reset = element('button', 'rb-dialog-button rb-dialog-primary'), cancel = element('button', 'rb-dialog-button');
		reset.type = cancel.type = 'button'; reset.textContent = 'Reset'; cancel.textContent = 'Cancel';
		footer.append(reset, cancel); dialog.append(mark, text, footer); backdrop.append(dialog); layer.append(backdrop);
		const close = () => { backdrop.remove(); closeChild = undefined; previous?.focus?.(); };
		reset.addEventListener('click', () => { close(); done(); }); cancel.addEventListener('click', close);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
			else if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); (layer.ownerDocument?.activeElement === reset ? cancel : reset).focus(); }
		});
		closeChild = close; reset.focus();
	};

	const description = (row: FileTemplateRow | undefined): HTMLElement => {
		const box = element('div', 'rb-ft-description'); box.tabIndex = 0; box.setAttribute('role', 'document'); box.setAttribute('aria-label', 'Description');
		const line = (text: string) => { const item = element('p', ''); item.textContent = text; box.append(item); };
		if (row && !editable(row)) line('This text can be read here. Rocketbrain makes no file from it.');
		if (tab === 'code' || tab === 'other' || !ctx.java && row?.builtin) { line('The text is written in the template language of Apache Velocity.'); return box; }
		if (tab === 'includes') {
			line('Text that several file templates share, such as the lines at the top of a file. A file template takes it in with #parse("Name.extension").');
		} else {
			line('New starts a file with this text. A name in the form ${NAME} is replaced when the file is made, and a name that is not in the list below is asked for first.');
			line('#parse("Name.extension") takes in a template from Includes. #if, #else, #end and #set work as in Apache Velocity, and text between #[[ and ]]# is left as it is.');
			if (!row?.builtin) line('File name can hold the same names and a path, such as web/${NAME}View. Child files are made together with their template.');
			line('With Enable Live Templates, $NAME$ is a field to fill in after the file opens and $END$ is where the caret ends.');
		}
		const list = element('dl', 'rb-ft-variables');
		for (const [name, meaning] of fileTemplateVariables) {
			const term = element('dt', ''), detail = element('dd', ''); term.textContent = `\${${name}}`; detail.textContent = meaning; list.append(term, detail);
		}
		box.append(list);
		return box;
	};

	const render = () => {
		load();
		const content = ctx.content, which = scheme(), rows = model().rows.filter(row => row.group === tab);
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › File and Code Templates';
		const root = element('div', 'rb-ft-page'); root.dataset.mode = ctx.java ? 'java' : 'database';

		const schemeRow = element('div', 'rb-ft-scheme'), schemeLabel = element('label', ''), select = element('select', 'rb-clone-select');
		schemeLabel.textContent = 'Scheme:'; select.setAttribute('aria-label', 'Scheme:');
		for (const name of ctx.project ? ['Default', 'Project'] : ['Default']) { const option = element('option', ''); option.value = option.textContent = name; select.append(option); }
		select.value = which;
		select.addEventListener('change', () => {
			// The same template stays chosen in the other scheme when it has one.
			const kept = [...chosen];
			ctx.stage(fileTemplateSchemeKey, true, select.value === 'Project' ? 'Project' : undefined);
			chosen.clear();
			for (const [group, item] of kept) {
				const found = typeof item === 'string' ? item : model().rows.find(row => !row.parent && !item.parent && fileTemplateKey(row) === fileTemplateKey(item));
				if (found) chosen.set(group, found);
			}
			render(); (content.querySelector('.rb-ft-scheme > select') as HTMLElement | null)?.focus();
		});
		schemeRow.append(schemeLabel, select);

		const strip = element('div', 'rb-sql-tab-row'), tabs = element('div', 'rb-sql-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Template kinds');
		for (const [group, name] of fileTemplateTabs) {
			if (group === 'other' && !ctx.java) continue;
			const button = element('button', `rb-sql-tab${group === tab ? ' rb-sql-tab-selected' : ''}`); button.type = 'button'; button.textContent = name;
			button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(group === tab)); button.tabIndex = group === tab ? 0 : -1;
			button.disabled = group === 'code' && !ctx.java;
			button.addEventListener('click', () => { tab = group; render(); (content.querySelector('.rb-ft-list') as HTMLElement | null)?.focus(); });
			tabs.append(button);
		}
		strip.append(tabs);

		const body = element('div', 'rb-ft-body'), side = element('div', 'rb-ft-side'), tools = element('div', 'rb-ft-tools'); tools.setAttribute('role', 'toolbar');
		const list = element('div', 'rb-ft-list'), pane = element('div', 'rb-ft-pane');
		list.tabIndex = 0; list.setAttribute('aria-label', 'Templates'); list.setAttribute('role', tab === 'other' ? 'tree' : 'listbox');
		type Entry = { row?: FileTemplateRow; folder?: string; item: HTMLElement; name: HTMLElement };
		const entries: Entry[] = [];
		const current = () => chosen.get(tab);
		const currentRow = (): FileTemplateRow | undefined => { const item = current(); return typeof item === 'object' && rows.includes(item) ? item : undefined; };
		const addEntry = (entry: { row?: FileTemplateRow; folder?: string }, label: string, icon: string, depth: number) => {
			const item = element('div', `rb-ft-row${depth ? ' rb-ft-child' : ''}`), name = element('span', 'rb-ft-name'); name.textContent = label;
			item.setAttribute('role', tab === 'other' ? 'treeitem' : 'option');
			if (entry.folder) {
				item.setAttribute('aria-expanded', String(open.has(entry.folder)));
				item.append(element('span', `rb-ft-twistie codicon codicon-chevron-${open.has(entry.folder) ? 'down' : 'right'}`));
			}
			item.append(newElementIcon(host, icon), name);
			item.addEventListener('mousedown', event => {
				const folder = entry.folder;
				if (folder && ((event.target as HTMLElement).classList?.contains('rb-ft-twistie') || event.detail === 2)) { if (!open.delete(folder)) open.add(folder); chosen.set(tab, folder); render(); (content.querySelector('.rb-ft-list') as HTMLElement | null)?.focus(); event.preventDefault(); return; }
				choose(entries.findIndex(other => other.item === item)); list.focus(); event.preventDefault();
			});
			list.append(item); entries.push({ ...entry, item, name });
		};
		const labelOf = (row: FileTemplateRow) => row.parent ? row.fileName.trim() ? `${row.fileName}${row.extension ? `.${row.extension}` : ''}` : '<empty file name>' : tab === 'other' ? `${row.name}.${row.extension}` : row.name;
		const iconOf = (row: FileTemplateRow) => fileTemplateIcons[(row.extension || row.name).toLowerCase().split('.').pop()!] ?? 'file';
		if (tab === 'other') {
			for (const folder of [...new Set(rows.map(row => row.builtin?.folder ?? ''))]) {
				addEntry({ folder }, folder, 'folder/blue', 0);
				if (open.has(folder)) for (const row of rows.filter(item => item.builtin?.folder === folder)) addEntry({ row }, labelOf(row), iconOf(row), 1);
			}
		} else for (const row of rows) addEntry({ row }, labelOf(row), iconOf(row), row.parent ? 1 : 0);
		if (!rows.length) { const empty = element('div', 'rb-ft-empty'); empty.textContent = failure || (loading ? 'Reading the templates…' : 'No templates'); list.append(empty); }
		if (!entries.some(entry => entry.row ? entry.row === current() : entry.folder === current()) && entries.length) chosen.set(tab, entries[0].row ?? entries[0].folder!);

		const tool = (label: string, icon: string, press: () => void) => {
			const button = element('button', `rb-ft-tool codicon codicon-${icon}`); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
			button.addEventListener('click', press); tools.append(button); return button;
		};
		// A new row goes to the end; the next time the page is opened it is in its place by name.
		const insert = (row: FileTemplateRow, focus: 'name' | 'file' | 'list') => {
			const all = model().rows;
			let at = all.length;
			if (row.parent) { at = all.indexOf(row.parent) + 1; while (all[at]?.parent === row.parent) at++; }
			all.splice(at, 0, row); chosen.set(tab, row); save(); render();
			const field = content.querySelector(focus === 'name' ? '.rb-ft-name-field' : focus === 'file' ? '.rb-ft-file-field' : '.rb-ft-list') as HTMLInputElement | null;
			field?.focus(); field?.select?.();
		};
		const taken = (name: string) => rows.some(row => !row.parent && row.name === name);
		const freeName = (name: string) => { let wanted = name; for (let index = 1; taken(wanted); index++) wanted = `${name} (${index})`; return wanted; };
		const create = tool('Create Template', 'add', () => {
			insert({ name: freeName('Unnamed'), extension: ctx.java ? 'java' : 'sql', fileName: '', text: '', live: false, reformat: true, group: tab }, 'name');
		});
		const child = tool('Create Child Template File', 'new-file', () => {
			const parent = currentRow(); if (parent) insert({ name: '', extension: parent.extension, fileName: '', text: '', live: false, reformat: true, group: tab, parent }, 'file');
		});
		const remove = tool('Remove Template', 'remove', () => {
			const row = currentRow(); if (!row) return;
			const all = model().rows, at = entries.findIndex(entry => entry.row === row), gone = new Set([row, ...all.filter(item => item.parent === row)]);
			const left = entries.filter(entry => !gone.has(entry.row!));
			model().rows = all.filter(item => !gone.has(item));
			const next = left[Math.min(at, left.length - 1)]?.row;
			if (next) chosen.set(tab, next); else chosen.delete(tab);
			save(); render(); (content.querySelector('.rb-ft-list') as HTMLElement | null)?.focus();
		});
		const copy = tool('Copy Template', 'copy', () => {
			const row = currentRow(); if (!row) return;
			if (row.parent) insert({ ...row }, 'list');
			else insert({ name: freeName(`Copy of ${row.name}`), extension: row.extension, fileName: row.fileName, text: row.text, live: row.live, reformat: row.reformat, group: tab }, 'list');
		});
		const revert = tool('Revert to Original Template', 'discard', () => {
			const row = currentRow(); if (!row?.builtin) return;
			const original = row.builtin;
			askReset(() => { row.text = original.text; row.live = original.live; row.reformat = original.reformat; save(); render(); (content.querySelector('.rb-ft-list') as HTMLElement | null)?.focus(); });
		});
		const ready = Boolean(builtin) && (tab === 'files' || tab === 'includes');
		const sync = () => {
			const row = currentRow();
			create.disabled = !ready; copy.disabled = !ready || !row; remove.disabled = !ready || !row || Boolean(row.builtin);
			child.disabled = !ready || tab !== 'files' || !row || Boolean(row.builtin || row.parent);
			revert.disabled = !ready || !row?.builtin || !fileTemplateChanged(row);
			entries.forEach((entry, index) => {
				const on = entry.row ? entry.row === current() : entry.folder === current();
				entry.item.setAttribute('aria-selected', String(on));
				if (on) { list.dataset.at = String(index); entry.item.scrollIntoView?.({ block: 'nearest' }); }
				if (entry.row) { entry.name.textContent = labelOf(entry.row); entry.item.classList.toggle('rb-ft-changed', fileTemplateChanged(entry.row)); }
			});
		};

		const drawPane = () => {
			const row = currentRow(), change = () => { save(); sync(); };
			const editing = Boolean(row) && editable(row!);
			pane.replaceChildren();
			const field = (className: string, label: string, value: string, put: (text: string) => void, placeholder = '') => {
				const name = element('label', 'rb-ft-label'), input = element('input', `rb-settings-input ${className}`); name.textContent = label;
				input.type = 'text'; input.value = value; input.placeholder = placeholder; input.disabled = !editing; input.spellcheck = false; input.setAttribute('aria-label', label);
				input.addEventListener('input', () => { put(input.value); change(); });
				return [name, input] as const;
			};
			// A built-in template keeps its name; one of the user's has fields for it, and a child file only for its file and extension.
			if (!row?.builtin) {
				const names = element('div', 'rb-ft-fields');
				const extension = field('rb-ft-extension-field', 'Extension:', row?.extension ?? '', text => { row!.extension = text.trim().replace(/^\./, ''); });
				const file = field('rb-ft-file-field', 'File name:', row?.fileName ?? '', text => { row!.fileName = text; }, 'Pattern for the name and path of the file');
				if (row?.parent) { names.classList.add('rb-ft-child-fields'); names.append(...file, ...extension); }
				else {
					names.append(...field('rb-ft-name-field', 'Name:', row?.name ?? '', text => { row!.name = text; }), ...extension);
					if (row) names.append(...file);
				}
				pane.append(names);
			}
			const text = element('textarea', 'rb-ft-text'); text.value = row?.text ?? ''; text.spellcheck = false; text.wrap = 'off'; text.setAttribute('aria-label', 'Template text');
			text.readOnly = !editing; text.addEventListener('input', () => { row!.text = text.value; change(); });
			const checks = element('div', 'rb-ft-checks');
			const check = (label: string, on: boolean, usable: boolean, put: (value: boolean) => void) => {
				const wrap = element('label', 'rb-ft-check'), box = element('input', ''), name = element('span', ''); box.type = 'checkbox'; box.checked = on; box.disabled = !usable;
				box.setAttribute('aria-label', label); name.textContent = label; box.addEventListener('change', () => { put(box.checked); change(); });
				wrap.append(box, name); checks.append(wrap);
			};
			check('Reformat according to style', row?.reformat ?? false, editing && tab === 'files', value => { row!.reformat = value; });
			check('Enable Live Templates', row?.live ?? false, editing, value => { row!.live = value; });
			const label = element('div', 'rb-ft-description-label'); label.textContent = 'Description:';
			pane.append(text, checks, label, description(row));
			page.controls.set(fileTemplatesKey, text);
		};
		const choose = (index: number) => {
			const entry = entries[index]; if (!entry) return;
			chosen.set(tab, entry.row ?? entry.folder!); sync(); drawPane();
		};
		list.addEventListener('keydown', event => {
			if (event.ctrlKey || event.altKey || event.metaKey || !entries.length) return;
			const at = Number(list.dataset.at ?? 0), entry = entries[at], steps: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1,
				PageDown: at + Math.max(1, Math.floor(list.clientHeight / 24) - 1), PageUp: at - Math.max(1, Math.floor(list.clientHeight / 24) - 1) };
			if (Object.hasOwn(steps, event.key)) choose(Math.max(0, Math.min(entries.length - 1, steps[event.key])));
			else if (tab === 'other' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
				const folder = entry.folder ?? entry.row?.builtin?.folder ?? '', opened = event.key === 'ArrowRight';
				if (entry.folder && open.has(folder) !== opened) { if (opened) open.add(folder); else open.delete(folder); render(); (content.querySelector('.rb-ft-list') as HTMLElement | null)?.focus(); }
				else if (entry.folder && opened) choose(at + 1);
				else if (!entry.folder && !opened) choose(entries.findIndex(other => other.folder === folder));
			} else return;
			event.preventDefault();
		});
		side.append(tools, list); body.append(side, pane); root.append(schemeRow, strip, body); content.append(heading, root);
		page.controls.set(fileTemplateSchemeKey, select);
		sync(); drawPane();
	};
	return page;
}
// END ROCKETBRAIN FILE TEMPLATES PAGE
