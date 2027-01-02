import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN ACTIONS ON SAVE PAGE
// Tools > Actions on Save as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-actions-on-save-0244.png with the
// row under the mouse (settings-actions-on-save-hover-0244.png), the All file types list
// (actions-on-save-file-types-popup-0244.png), Configure autosave options… (settings-autosave-link-click-0244.png) and
// Configure scope… (settings-configure-scope-press-0244.png, Editor > Code Style on its Formatter tab); orig-idea/ has the
// IntelliJ IDEA rows and their links (settings-actions-on-save-0244.png, -hover-cleanup-0244.png, -hover-copyright-0244.png).
// A table lists the actions with the saves that run them; the links of a row show while the mouse is over it, and a list link
// (with an arrow) shows all the time. Reformat code, Optimize imports, Rearrange code, Run code cleanup and Build project run
// Rocketbrain's own; the other rows keep their recorded state and are disabled. The lists of file types and profiles are those of
// docs/desktop-05980-typing-and-saving.md.

type SaveCheck = 'format' | 'imports' | 'rearrange' | 'cleanup' | 'build' | 'none';
type SaveLink = readonly [text: string, kind: 'link' | 'list' | 'scope' | 'inspections' | 'compiler' | 'profile'];
export type SaveAction = readonly [name: string, check: SaveCheck, links: readonly SaveLink[], hint?: string, activated?: string];

const anySave = 'Any save';
const reformat: SaveAction = ['Reformat code', 'format', [['Configure scope…', 'scope'], ['All file types', 'list']]];
export const actionsOnSaveRows: Record<'java' | 'database', readonly SaveAction[]> = {
	database: [reformat],
	java: [
		reformat,
		['Optimize imports', 'imports', [['All file types', 'list']]],
		['Rearrange code', 'rearrange', [['Configure arrangement rules…', 'link']]],
		['Run code cleanup', 'cleanup', [['Configure inspections…', 'inspections'], ['Project Profile', 'profile']],
			'Fixes what the code cleanup inspections find'],
		['Run stylelint --fix', 'none', [['Enable Stylelint…', 'link']], 'Stylelint integration disabled'],
		['Run eslint --fix', 'none', [['Enable ESLint…', 'link']], 'ESLint integration disabled'],
		['Run Prettier', 'none', [['Configure…', 'link']], 'Prettier integration disabled'],
		['Build project', 'build', [['Compiler settings…', 'compiler']], 'Not triggered while running/debugging',
			'Any save and\nexternal change'],
		['Update copyright notice', 'none', [['Configure…', 'link']], 'No copyright is configured'],
	],
};

// editor.codeActionsOnSave may be an object of code action kinds or an older list of them.
const organizeImports = 'source.organizeImports', rearrangeCode = 'source.rearrangeCode', codeCleanup = 'source.codeCleanup';
export function importsOnSave(value: unknown, kind = organizeImports): boolean {
	if (Array.isArray(value)) return value.includes(kind);
	const setting = (value as Record<string, unknown> | undefined)?.[kind];
	return setting === true || setting === 'always' || setting === 'explicit';
}
// "Any save" includes the saves Rocketbrain makes on its own when the window or editor loses focus, so the cleanup runs always.
export function withImportsOnSave(value: unknown, on: boolean, kind = organizeImports): unknown {
	if (Array.isArray(value)) return on ? [...value.filter(item => item !== kind), kind] : value.filter(item => item !== kind);
	const next: Record<string, unknown> = { ...(value && typeof value === 'object' ? value as Record<string, unknown> : {}) };
	if (on) next[kind] = 'always'; else delete next[kind];
	return next;
}

// ----- The file types of an action: nothing in the setting means all of them
export const saveTypesKey = 'rocketbrain.actionsOnSave.fileTypes', cleanupProfileKey = 'rocketbrain.java.cleanupOnSaveProfile';
export type SaveTypeAction = 'reformat' | 'imports';
/** What Rocketbrain can lay out, and order the imports of. isJava: not in Database mode, which has no engine for them. */
const saveTypes: readonly { id: string; label: string; languages: readonly string[]; isJava?: boolean; hasImports?: boolean }[] = [
	{ id: 'css', label: 'CSS', languages: ['css'] }, { id: 'html', label: 'HTML', languages: ['html'] }, { id: 'java', label: 'Java', languages: ['java'], isJava: true, hasImports: true },
	{ id: 'javascript', label: 'JavaScript', languages: ['javascript', 'javascriptreact'], hasImports: true }, { id: 'json', label: 'JSON', languages: ['json', 'jsonc', 'jsonl'] }, { id: 'kotlin', label: 'Kotlin', languages: ['kotlin'], isJava: true },
	{ id: 'less', label: 'Less', languages: ['less'] }, { id: 'scala', label: 'Scala', languages: ['scala'], isJava: true }, { id: 'scss', label: 'SCSS', languages: ['scss'] }, { id: 'sql', label: 'SQL', languages: ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'] },
	{ id: 'typescript', label: 'TypeScript', languages: ['typescript', 'typescriptreact'], hasImports: true },
];
const typesOf = (action: SaveTypeAction, isJava = true) => saveTypes.filter(type => (isJava || !type.isJava) && (action === 'reformat' || type.hasImports));
/** The chosen types of an action, or nothing for all of them. */
export function chosenTypes(value: unknown, action: SaveTypeAction): string[] | undefined {
	const list = (value as Record<string, unknown> | undefined)?.[action]; return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : undefined;
}
/** The setting with the types switched on or off. Those that the mode of the window does not show stay as they are. */
export function withTypes(value: unknown, action: SaveTypeAction, ids: readonly string[], on: boolean): Record<string, string[]> {
	const all = typesOf(action).map(type => type.id), own = chosenTypes(value, action) ?? all, list = all.filter(id => ids.includes(id) ? on : own.includes(id));
	const { [action]: _, ...rest } = (value && typeof value === 'object' ? value : {}) as Record<string, string[]>; return list.length === all.length ? rest : { ...rest, [action]: list };
}
/** What the link says: All file types, Files: Java, Files: CSS, 3 more, or Select file types. */
export function typesText(value: unknown, action: SaveTypeAction, isJava: boolean): string {
	const shown = typesOf(action, isJava), own = chosenTypes(value, action), names = shown.filter(type => !own || own.includes(type.id)).map(type => type.label);
	return names.length === shown.length ? 'All file types' : !names.length ? 'Select file types' : `Files: ${names[0]}${names.length > 1 ? `, ${names.length - 1} more` : ''}`;
}
/** The languages that an action leaves out, as defaults of their own: Code OSS asks for its settings of a save with the language of the file. onSave: editor.codeActionsOnSave, whose older form is a list. */
export function saveTypeDefaults(value: unknown, languages: readonly string[], onSave?: unknown): { overrides: Record<string, Record<string, unknown>> }[] {
	const reformat = chosenTypes(value, 'reformat'), imports = chosenTypes(value, 'imports'), overrides: Record<string, Record<string, unknown>> = {}; if (!reformat && !imports) return [];
	const holds = (list: readonly string[] | undefined, language: string) => !list || saveTypes.some(type => type.languages.includes(language) && list.includes(type.id));
	for (const language of languages) {
		const own = { ...holds(reformat, language) ? {} : { 'editor.formatOnSave': false }, ...holds(imports, language) ? {} : { 'editor.codeActionsOnSave': Array.isArray(onSave) ? onSave.filter(kind => kind !== organizeImports) : { [organizeImports]: 'never' } } };
		if (Object.keys(own).length) overrides[`[${language}]`] = own;
	}
	return [{ overrides }];
}

/** The list under the link: All file types with the types below it. Every mark counts at once; Escape and a click beside it end it. */
function showSaveTypes(layer: HTMLElement, link: HTMLElement, types: readonly { id: string; label: string }[], isOn: (id: string) => boolean, turn: (ids: string[], on: boolean) => void, ended: () => void): () => void {
	const document = layer.ownerDocument, make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => { const made = document.createElement(tag); made.className = name; return made; };
	const box = make('div', 'rb-tool-window-context-menu rb-aos-types'); box.setAttribute('role', 'tree'); box.setAttribute('aria-label', 'File types'); box.tabIndex = -1;
	let at = 0; const rows = [{ id: '', label: 'All file types' }, ...types].map((type, index) => {
		const row = make('div', `rb-aos-type${index ? '' : ' rb-aos-type-all'}`), check = make('input', ''), name = make('span', 'rb-aos-type-name'); row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', index ? '2' : '1');
		check.type = 'checkbox'; check.tabIndex = -1; check.setAttribute('aria-label', type.label); name.textContent = type.label; row.append(check, name);
		row.addEventListener('mousedown', event => { event.preventDefault(); choose(index); }); row.addEventListener('click', event => { event.preventDefault(); toggle(index); }); box.append(row); return { ...type, row, check };
	});
	const draw = () => rows.forEach(({ id, row, check }, index) => {
		const on = types.filter(type => isOn(type.id)).length; check.checked = index ? isOn(id) : on === types.length; check.indeterminate = !index && on > 0 && on < types.length;
		row.classList.toggle('rb-aos-type-chosen', index === at); row.setAttribute('aria-selected', String(index === at)); row.setAttribute('aria-checked', check.indeterminate ? 'mixed' : String(check.checked));
	});
	const choose = (index: number) => { at = Math.max(0, Math.min(rows.length - 1, index)); draw(); rows[at].row.scrollIntoView?.({ block: 'nearest' }); };
	const toggle = (index: number) => { const ids = index ? [rows[index].id] : types.map(type => type.id); turn(ids, index ? !isOn(ids[0]) : !ids.every(isOn)); draw(); };
	const beside = (event: Event) => { if (!box.contains(event.target as Node) && !link.contains(event.target as Node)) close(false); };
	const close = (isBack = true) => { document.removeEventListener('pointerdown', beside, true); if (!box.isConnected) return; box.remove(); ended(); if (isBack) link.focus(); };
	box.addEventListener('keydown', event => {
		if (event.key === 'Escape' || event.key === 'Enter') close(); else if (event.key === ' ') toggle(at); else if (event.key === 'ArrowDown') choose(at + 1); else if (event.key === 'ArrowUp') choose(at - 1); else if (event.key === 'Home') choose(0); else if (event.key === 'End') choose(rows.length - 1); else return;
		event.preventDefault(); event.stopPropagation();
	});
	layer.append(box); draw(); const from = link.getBoundingClientRect(), size = box.getBoundingClientRect(), page = document.defaultView!;
	box.style.left = `${Math.max(4, Math.min(from.left, page.innerWidth - size.width - 4))}px`; box.style.top = `${Math.max(4, from.bottom + size.height + 6 > page.innerHeight ? from.top - size.height - 2 : from.bottom + 2)}px`;
	document.addEventListener('pointerdown', beside, true); endWithFocus(box, () => close(false), () => link.focus()); box.focus(); return () => close(false);
}

interface SaveProfile { key: string; name: string; project: boolean }
interface ActionsOnSaveContext {
	content: HTMLElement; java: boolean;
	/** Where a list stands over the window. */
	layer(): HTMLElement;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	openPage(path: string): void;
	profiles(): Promise<{ current: string; list: SaveProfile[] } | undefined>;
	/** Build project automatically of the page Compiler, which has the same value: nothing until it was read. */
	build: { value(): boolean | undefined; set(on: boolean): void; load(): Promise<unknown> };
	value(key: string): unknown; stage(key: string, value: unknown): void;
	configureScope(): void; configureAutosave(): void;
}

export function createActionsOnSavePage(host: any, ctx: ActionsOnSaveContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const page = { render: () => render(), controls: new Map<string, HTMLElement>() };
	let endList: (() => void) | undefined, openOf: HTMLElement | undefined, known: { current: string; list: SaveProfile[] } | undefined, asked: HTMLElement | undefined, wasAsked = false;
	const isShown = (root: HTMLElement) => ctx.content.contains(root);
	/** The profiles of the project and of the IDE behind each other; the first row follows the project. */
	const showProfiles = async (link: HTMLButtonElement, say: (text: string) => void) => {
		const found = await ctx.profiles().catch(() => undefined); if (!found || !isShown(link)) return; known = found;
		const own = String(ctx.value(cleanupProfileKey) ?? ''), row = (title: string, key: string): RecordedMenuEntry => ({ title, checked: own === key, run: () => { ctx.stage(cleanupProfileKey, key); say(profileText()); link.focus(); } });
		const part = (caption: string, isProject: boolean): RecordedMenuEntry[] => { const list = found.list.filter(one => one.project === isProject); return list.length ? [{ caption }, ...list.map(one => row(one.name, one.key))] : []; };
		const place = link.getBoundingClientRect(); ctx.menu({ x: place.left, y: place.bottom + 2 }, 'Cleanup profile', [row('Project Profile', ''), ...part('Stored in Project', true), ...part('Stored in IDE', false)]);
	};
	const profileText = () => { const own = String(ctx.value(cleanupProfileKey) ?? ''); return own ? known?.list.find(one => one.key === own)?.name ?? own.replace(/^[a-z]+:/u, '') : 'Project Profile'; };
	const render = () => {
		const content = ctx.content;
		endList?.(); content.replaceChildren();
		page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Tools › Actions on Save';
		content.append(heading);
		const root = element('div', 'rb-actions-on-save');
		const rows = actionsOnSaveRows[ctx.java ? 'java' : 'database'];
		const table = element('div', `rb-aos-table${rows.some(row => row[3]) ? ' rb-aos-tall' : ''}`);
		table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Actions on Save');
		const header = element('div', 'rb-aos-header'); header.setAttribute('role', 'row');
		for (const name of ['Action', 'Activated On']) {
			const cell = element('span', 'rb-aos-column'); cell.textContent = name; cell.setAttribute('role', 'columnheader');
			header.append(cell);
		}
		table.append(header);
		for (const [name, check, links, hint, activated] of rows) {
			const row = element('div', 'rb-aos-row'); row.setAttribute('role', 'row');
			const action = element('div', 'rb-aos-action'); action.setAttribute('role', 'gridcell');
			const line = element('div', 'rb-aos-line');
			if (check === 'none') {
				const text = element('span', 'rb-aos-name rb-aos-name-plain'); text.textContent = name; line.append(text);
			} else {
				const label = element('label', 'rb-aos-check');
				const box = element('input', ''); box.type = 'checkbox'; box.setAttribute('aria-label', name);
				const text = element('span', 'rb-aos-name'); text.textContent = name;
				label.append(box, text); line.append(label);
				if (check === 'format') {
					box.checked = ctx.value('editor.formatOnSave') === true;
					box.addEventListener('change', () => ctx.stage('editor.formatOnSave', box.checked));
					page.controls.set('editor.formatOnSave', box);
				} else if (check === 'build') {
					const value = ctx.build.value(); box.checked = value === true; box.disabled = value === undefined;
					box.addEventListener('change', () => ctx.build.set(box.checked));
				} else {
					const kind = check === 'imports' ? organizeImports : check === 'cleanup' ? codeCleanup : rearrangeCode;
					box.checked = importsOnSave(ctx.value('editor.codeActionsOnSave'), kind);
					box.addEventListener('change', () =>
						ctx.stage('editor.codeActionsOnSave', withImportsOnSave(ctx.value('editor.codeActionsOnSave'), box.checked, kind)));
					if (check === 'imports') page.controls.set('editor.codeActionsOnSave', box);
				}
			}
			const linkCell = element('span', 'rb-aos-links');
			for (const [text, kind] of links) {
				const isList = kind === 'list' || kind === 'profile', link = element('button', `rb-settings-link rb-aos-link${isList ? ' rb-aos-list' : ' rb-aos-hover'}`);
				const action: SaveTypeAction = check === 'imports' ? 'imports' : 'reformat', name = () => typesText(ctx.value(saveTypesKey), action, ctx.java);
				const say = (words: string) => { link.textContent = words; if (isList) link.append(element('span', 'codicon codicon-chevron-down')); };
				link.type = 'button'; say(kind === 'list' ? name() : kind === 'profile' ? profileText() : text); if (isList) link.setAttribute('aria-haspopup', 'true');
				// Configure scope… opens Editor > Code Style on its Formatter tab, as in the originals. The pages of the other links
				// have no Rocketbrain counterpart.
				if (kind === 'scope') link.addEventListener('click', () => ctx.configureScope());
				else if (kind === 'inspections') link.addEventListener('click', () => ctx.openPage('Editor > Inspections'));
				else if (kind === 'compiler') link.addEventListener('click', () => ctx.openPage('Build, Execution, Deployment > Compiler'));
				else if (kind === 'profile') link.addEventListener('click', () => void showProfiles(link, say));
				else if (kind === 'list') {
					if (action === 'reformat') page.controls.set(saveTypesKey, link);
					link.addEventListener('click', () => {
						// Its own link ends the list as well.
						const isOwn = openOf === link; endList?.(); if (isOwn) return; const types = typesOf(action, ctx.java); openOf = link;
						endList = showSaveTypes(ctx.layer(), link, types, id => chosenTypes(ctx.value(saveTypesKey), action)?.includes(id) ?? true, (ids, on) => { ctx.stage(saveTypesKey, withTypes(ctx.value(saveTypesKey), action, ids, on)); say(name()); },
							() => { endList = undefined; openOf = undefined; });
					});
				} else link.disabled = true;
				linkCell.append(link);
			}
			line.append(linkCell);
			action.append(line);
			if (hint) { const note = element('div', 'rb-aos-hint'); note.textContent = hint; action.append(note); }
			const on = element('div', 'rb-aos-activated'); on.setAttribute('role', 'gridcell'); on.textContent = activated ?? anySave;
			row.append(action, on);
			table.append(row);
		}
		root.append(table); asked = root;
		const autosave = element('button', 'rb-settings-link rb-aos-autosave'); autosave.type = 'button';
		autosave.textContent = 'Configure autosave options…';
		// The original opens Appearance & Behavior > System Settings, where the autosave rows are, with focus on its tree row.
		autosave.addEventListener('click', () => ctx.configureAutosave());
		root.append(autosave);
		content.append(root);
		// What the project says about the build and how a chosen profile is called come later.
		const again = () => { if (asked === root && isShown(root)) render(); };
		if (ctx.java && ctx.build.value() === undefined && !wasAsked) { wasAsked = true; void ctx.build.load().then(() => { if (ctx.build.value() !== undefined) again(); }, () => undefined); }
		if (ctx.java && ctx.value(cleanupProfileKey) && !known) void ctx.profiles().then(found => { if (found) { known = found; again(); } }, () => undefined);
	};
	return page;
}
// END ROCKETBRAIN ACTIONS ON SAVE PAGE
