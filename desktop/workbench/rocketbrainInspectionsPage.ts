import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN INSPECTIONS PAGE
// Settings > Editor > Inspections: the profile and its menu, the tree of the inspections with its search and filters, and on the right what an
// inspection reports, where, how strongly and with which options. src/inspections reads and writes the profiles and says which inspections
// Rocketbrain runs; the others keep the mark they have in the profile and cannot be changed.

export interface InspectionRow {
	readonly group: string; readonly name: string; readonly id: string; readonly on: boolean; readonly level: string; readonly highlight: string;
	readonly cleanup: boolean; readonly language: string;
}
export interface InspectionPlace { on: boolean; level: string; highlight: string }
export interface InspectionTool extends InspectionPlace { rest: boolean; scopes: (InspectionPlace & { name: string })[]; options?: Record<string, boolean> }
export interface InspectionProfile {
	readonly key: string; name: string; readonly project: boolean; description: string; order: string[]; tools: Record<string, InspectionTool>;
}
type InspectionOption = readonly [label: string, value: boolean | null | { choice?: string; field?: boolean; list?: number }, name?: string];
export interface InspectionState {
	readonly mode: 'java' | 'database'; readonly revision: string; readonly hasProject: boolean; readonly current: string;
	readonly profiles: InspectionProfile[]; readonly rows: readonly InspectionRow[]; readonly checks: Readonly<Record<string, string>>;
	readonly options: Readonly<Record<string, readonly InspectionOption[]>>; readonly scopes: readonly { readonly name: string; readonly pattern: string }[];
}
export interface InspectionsContext {
	readonly content: HTMLElement;
	layer(): HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	// The pages "Edit Scopes…" and "Edit Highlighting…" lead to.
	open(page: 'scopes' | 'colors'): void;
	update(): void;
	// The inspection to show when the page opens.
	readonly first?: string;
}
export interface InspectionNode {
	readonly id: string; readonly label: string; readonly depth: number; readonly parent?: InspectionNode; readonly children: InspectionNode[]; readonly row?: InspectionRow;
	// The inspections below a group, or the one of the row.
	readonly rows: InspectionRow[];
}

// The severities in the order of the menus: the name in the profile file, the label, the icon and the highlighting that goes with it.
// One without a name in the file cannot be chosen.
export const inspectionSeverities: readonly (readonly [level: string, label: string, icon: string, highlight: string])[] = [
	['', 'Agent Suggestion', 'sparkle', ''], ['ERROR', 'Error', 'error', 'ERRORS_ATTRIBUTES'], ['WARNING', 'Warning', 'warning', 'WARNING_ATTRIBUTES'],
	['DEBUGGER_SUGGESTION', 'Debugger Suggestion', 'debug', ''], ['WEAK WARNING', 'Weak Warning', 'warning', 'INFO_ATTRIBUTES'],
	['SERVER PROBLEM', 'Server Problem', 'server', 'GENERIC_SERVER_ERROR_OR_WARNING'], ['GRAMMAR_ERROR', 'Grammar Error', 'whole-word', 'GRAMMAR_ERROR'],
	['TYPO', 'Typo', 'whole-word', 'TYPO'], ['STYLE_SUGGESTION', 'Style Suggestion', 'whole-word', 'TEXT_STYLE_SUGGESTION'],
	['TEXT ATTRIBUTES', 'Consideration', 'lightbulb', 'CONSIDERATION_ATTRIBUTES'],
];
const inspectionFixOnly = 'No highlighting (fix available)';
const inspectionHighlights: readonly (readonly [name: string, label: string])[] = [
	['ERRORS_ATTRIBUTES', 'Error'], ['WRONG_REFERENCES_ATTRIBUTES', 'Unknown symbol'], ['WARNING_ATTRIBUTES', 'Warning'], ['INFO_ATTRIBUTES', 'Weak Warning'],
	['NOT_USED_ELEMENT_ATTRIBUTES', 'Unused code'], ['DEPRECATED_ATTRIBUTES', 'Deprecated symbol'], ['MARKED_FOR_REMOVAL_ATTRIBUTES', 'Deprecated symbol marked for removal'],
	['', 'Duplicate from server'], ['GENERIC_SERVER_ERROR_OR_WARNING', 'Problem from server'], ['RUNTIME_ERROR', 'Runtime problem'],
	['REASSIGNED_LOCAL_VARIABLE_ATTRIBUTES', 'Reassigned local variable'], ['TYPO', 'Typo'], ['TEXT_STYLE_SUGGESTION', 'Text style suggestion'], ['GRAMMAR_ERROR', 'Grammar error'],
	['', 'Debugger suggestion attributes'], ['', 'Spec agent suggestion attributes'],
];
// The languages of the filter, with the names the inspections give them.
const inspectionLanguages: readonly (readonly [label: string, ...names: string[]])[] = [
	['.ignore (IgnoreLang)', 'IgnoreLang'], ['CSS', 'CSS'], ['Dockerfile', 'Dockerfile'], ['ECMAScript 6', 'ECMAScript 6'], ['EL', 'EL'], ['EditorConfig', 'EditorConfig'],
	['Flow JS', 'Flow JS'], ['Gradle Declarative Configuration', 'Declarative'], ['Groovy', 'Groovy'], ['HTML', 'HTML', 'HtmlCompatible'], ['HTTP Request', 'HTTP Request'],
	['JSON', 'JSON'], ['JSON5', 'JSON5'], ['JSONPath', 'JSONPath'], ['Java', 'JAVA', 'UAST', 'JVM'], ['JavaScript', 'JavaScript'], ['Kotlin', 'kotlin', 'UAST', 'JVM'],
	['Manifest', 'Manifest'], ['Markdown', 'Markdown'], ['Mermaid', 'Mermaid'], ['MongoJS', 'MongoJS'], ['MySQL', 'MySQL', 'MySQL based'], ['Oracle', 'Oracle'],
	['Properties', 'Properties'], ['RegExp', 'RegExp'], ['SQL', 'SQL', 'SQLDateTime'], ['Shell Script', 'Shell Script'], ['TOML', 'TOML'], ['TypeScript', 'TypeScript'], ['XML', 'XML'],
	['XPath', 'XPath'], ['YAML', 'yaml'],
];
const inspectionNoLanguage = 'Language is not specified';

const inspectionUserGroups = ['User defined', 'User defined > RegExp', 'User defined > Structural search'];
// The groups in the order of the list, with the two for patterns of one's own first.
// The text in pieces, with those that one of the words matches marked.
export function inspectionFound(text: string, words: string[]): [string, boolean][] {
	const parts: [string, boolean][] = [], low = text.toLowerCase();
	let from = 0;
	while (from < text.length) {
		let at = -1, end = -1;
		for (const word of words) { const place = low.indexOf(word, from); if (place >= 0 && (at < 0 || place < at || place === at && place + word.length > end)) { at = place; end = place + word.length; } }
		if (at < 0) { parts.push([text.slice(from), false]); break; }
		if (at > from) parts.push([text.slice(from, at), false]);
		parts.push([text.slice(at, end), true]); from = end;
	}
	return parts;
}

export function inspectionTree(rows: readonly InspectionRow[], userGroups = true): InspectionNode[] {
	const roots: InspectionNode[] = [], groups = new Map<string, InspectionNode>();
	const group = (path: string): InspectionNode => {
		const known = groups.get(path);
		if (known) return known;
		const cut = path.lastIndexOf(' > '), parent = cut < 0 ? undefined : group(path.slice(0, cut));
		const node: InspectionNode = { id: path, label: path.slice(cut < 0 ? 0 : cut + 3), depth: parent ? parent.depth + 1 : 0, ...parent && { parent }, children: [], rows: [] };
		groups.set(path, node); (parent?.children ?? roots).push(node);
		return node;
	};
	if (userGroups) inspectionUserGroups.forEach(group);
	for (const row of rows) {
		const parent = group(row.group);
		parent.children.push({ id: `${row.group}\n${row.id}`, label: row.name, depth: parent.depth + 1, parent, children: [], row, rows: [row] });
		for (let at: InspectionNode | undefined = parent; at; at = at.parent) at.rows.push(row);
	}
	return roots;
}
export const inspectionHighlightOf = (row: Pick<InspectionRow, 'level' | 'highlight'>, place: InspectionPlace): string => place.highlight ||
	(place.level === row.level && row.highlight) || (inspectionSeverities.find(([level]) => level === place.level)?.[3] ?? '');
const inspectionDefault = (row: InspectionRow): InspectionTool => ({ on: row.on, level: row.level, highlight: '', rest: row.on, scopes: [] });
// The state with a severity; the highlighting of a severity goes with it and is only written down when the inspection has its own.
export function withInspectionLevel<T extends InspectionPlace>(row: InspectionRow, place: T, level: string): T {
	const usual = inspectionSeverities.find(([name]) => name === level)?.[3] ?? '';
	return { ...place, level, highlight: row.highlight && level === row.level ? usual : '' };
}
export function withInspectionHighlight<T extends InspectionPlace>(row: InspectionRow, place: T, highlight: string): T {
	return { ...place, highlight: highlight === inspectionHighlightOf(row, { ...place, highlight: '' }) ? '' : highlight };
}
export const inspectionMark = (tool: InspectionTool): 'on' | 'off' | 'some' => {
	const marks = tool.scopes.length ? [...tool.scopes.map(scope => scope.on), tool.rest] : [tool.on];
	return marks.every(Boolean) ? 'on' : marks.some(Boolean) ? 'some' : 'off';
};
const inspectionEverywhere = (tool: InspectionTool, on: boolean): InspectionTool => ({ ...tool, on, rest: on, scopes: tool.scopes.map(scope => ({ ...scope, on })) });
export const inspectionIsDefault = (row: InspectionRow, tool: InspectionTool | undefined, options: readonly InspectionOption[] = []): boolean => !tool ||
	tool.on === row.on && tool.level === row.level && !tool.scopes.length && (!tool.highlight || tool.highlight === row.highlight) &&
	options.every(([, value, name]) => !name || (tool.options?.[name] ?? value) === value);

export interface InspectionFilter { text: string; state?: 'on' | 'off' | 'changed'; levels: Set<string>; languages: Set<string>; cleanup: boolean }
export const noInspectionFilter = (): InspectionFilter => ({ text: '', levels: new Set(), languages: new Set(), cleanup: false });
export const inspectionFiltered = (filter: InspectionFilter): boolean => Boolean(filter.state || filter.levels.size || filter.languages.size || filter.cleanup);
// The inspections the search and the filters leave. The words of the search are looked for in the name, the group and the description.
export function filterInspections(state: Pick<InspectionState, 'rows' | 'checks' | 'options'>, profile: Pick<InspectionProfile, 'tools'>, filter: InspectionFilter): InspectionRow[] {
	const words = filter.text.toLowerCase().split(/\s+/u).filter(Boolean);
	const languages = new Set(inspectionLanguages.filter(([label]) => filter.languages.has(label)).flatMap(([, ...names]) => names));
	if (filter.languages.has(inspectionNoLanguage)) languages.add('');
	return state.rows.filter(row => {
		const tool = profile.tools[row.id] ?? inspectionDefault(row);
		if (filter.state === 'on' && inspectionMark(tool) === 'off' || filter.state === 'off' && inspectionMark(tool) !== 'off') return false;
		if (filter.state === 'changed' && inspectionIsDefault(row, profile.tools[row.id], state.options[row.id])) return false;
		if (filter.levels.size && ![tool, ...tool.scopes].some(place => filter.levels.has(place.level))) return false;
		if (filter.languages.size && !languages.has(row.language) || filter.cleanup && !row.cleanup) return false;
		if (!words.length) return true;
		const text = `${row.name}\n${row.group}\n${state.checks[row.id] ?? ''}\n${row.id}`.toLowerCase();
		return words.every(word => text.includes(word));
	});
}
// What a search in the window's own field can find on this page.
export const inspectionsText = (): string => 'Profile:\nDisable new inspections by default\nScope:\nSeverity:\nHighlighting in editor:\nInspections';

export function createInspectionsPage(host: any, ctx: InspectionsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
		const item = host.element(tag, className); if (text !== undefined) item.textContent = text; return item;
	};
	const rowHeight = 21;
	let state: InspectionState | undefined, saved = '', problem = '', loading: Promise<void> | undefined, profiles: InspectionProfile[] = [], current = '';
	let filter = noInspectionFilter(), selected: string | undefined, scroll = 0, sideScroll = 0, made = 0, closeChild: (() => void) | undefined;
	let naming: { text: string; hint?: string; done(value: string): void } | undefined, first = ctx.first;
	const open = new Set<string>();
	const profile = () => profiles.find(item => item.key === current) ?? profiles[0];
	const live = (row: InspectionRow) => Object.hasOwn(state!.checks, row.id);
	const toolOf = (row: InspectionRow): InspectionTool => profile().tools[row.id] ?? inspectionDefault(row);
	const changedRow = (row: InspectionRow) => !inspectionIsDefault(row, profile().tools[row.id], state!.options[row.id]);
	const snapshot = () => JSON.stringify([current, profiles]);
	const setTool = (row: InspectionRow, tool: InspectionTool) => {
		const next = { ...tool, on: tool.scopes.length ? tool.rest || tool.scopes.some(scope => scope.on) : tool.on, rest: tool.scopes.length ? tool.rest : tool.on };
		const before = (JSON.parse(saved) as [string, InspectionProfile[]])[1].find(item => item.key === profile().key)?.tools[row.id];
		if (!before && inspectionIsDefault(row, next, state!.options[row.id])) delete profile().tools[row.id];
		else profile().tools[row.id] = next;
	};
	const take = (next: InspectionState) => {
		state = next; profiles = structuredClone(next.profiles); current = next.current; problem = ''; saved = snapshot();
	};
	const load = (): Promise<void> => loading ??= ctx.run<InspectionState>('rocketbrain.inspections.state').then(next => { if (next) take(next); else problem = 'The inspections are not ready yet.'; },
		error => { problem = String(error instanceof Error ? error.message : error); }).finally(() => { loading = undefined; });

	const button = (className: string, title: string, icon: string, run: ((event: MouseEvent) => void) | undefined) => {
		const item = element('button', `rb-insp-tool ${className}`); item.type = 'button'; item.title = title; item.setAttribute('aria-label', title);
		const image = element('span', `codicon codicon-${icon}`); image.setAttribute('aria-hidden', 'true'); item.append(image);
		item.disabled = !run; if (run) item.addEventListener('click', run);
		return item;
	};
	const below = (item: HTMLElement) => { const box = item.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2 }; };
	const severityIcon = (level: string) => {
		const [, label, icon] = inspectionSeverities.find(([name]) => name === level) ?? ['', level, 'info'];
		const image = element('span', `rb-insp-level codicon codicon-${icon}`); image.dataset.level = level; image.setAttribute('aria-hidden', 'true'); image.title = label;
		return image;
	};
	const severityName = (level: string) => level === 'INFORMATION' ? inspectionFixOnly : inspectionSeverities.find(([name]) => name === level)?.[1] ?? level;
	const highlightName = (name: string, level: string) => inspectionHighlights.find(([own]) => own && own === name)?.[1] ??
		(name || (level === 'DEBUGGER_SUGGESTION' ? 'Debugger suggestion attributes' : severityName(level)));
	const severityRows = (chosen: string | undefined, run: (level: string) => void): RecordedMenuEntry[] =>
		inspectionSeverities.map(([level, title]) => ({ title, checked: Boolean(level) && level === chosen, ...level && { run: () => run(level) } }));

	const dialog = (title: string, className: string, focus: HTMLElement, fill: (box: HTMLElement, close: () => void) => (() => void) | undefined) => {
		closeChild?.();
		const backdrop = element('div', 'rb-clone-backdrop rb-issue-backdrop'), box = element('div', `rb-clone-dialog rb-insp-dialog ${className}`), body = element('div', 'rb-insp-dialog-body');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
		const close = () => { backdrop.remove(); closeChild = undefined; if (focus.isConnected) focus.focus(); };
		const accept = fill(body, close), ok = element('button', 'rb-clone-button rb-clone-primary', 'OK'), cancel = element('button', 'rb-clone-button', 'Cancel'), buttons = element('div', 'rb-hints-exclude-buttons');
		ok.type = cancel.type = 'button';
		ok.addEventListener('click', () => { close(); accept?.(); }); cancel.addEventListener('click', close);
		buttons.append(ok, cancel);
		box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
		box.append(element('h3', 'rb-hints-exclude-title', title), body, buttons); backdrop.append(box); ctx.layer().append(backdrop);
		closeChild = close; ok.focus();
	};
	// The order in which the scopes of the profile are tried.
	const scopesOrder = (focus: HTMLElement) => dialog('Scopes Order', 'rb-insp-order', focus, (box, close) => {
		// The scopes every project has come first; one of the user's has a pattern.
		const known = state!.scopes, own = (name: string) => Number(known.some(scope => scope.name === name && scope.pattern !== name)), names = [...profile().order, ...known.map(scope => scope.name).filter(name => !profile().order.includes(name)).sort((left, right) => own(left) - own(right) || (left < right ? -1 : 1))];
		let at = -1;
		const bar = element('div', 'rb-insp-strip'), table = element('div', 'rb-insp-order-table'); table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', 'Scopes'); table.tabIndex = 0;
		const move = (step: number) => { const [name] = names.splice(at, 1); at += step; names.splice(at, 0, name); draw(); };
		const up = button('', 'Up', 'arrow-up', () => move(-1)), down = button('', 'Down', 'arrow-down', () => move(1));
		bar.append(up, down, button('', 'Edit Scopes…', 'edit', () => { close(); ctx.open('scopes'); }));
		const draw = () => {
			const head = element('div', 'rb-insp-order-row rb-insp-order-head'); head.append(element('span', ''), element('span', '', 'Name'), element('span', '', 'Pattern'));
			table.replaceChildren(head, ...names.map((name, index) => {
				const row = element('div', 'rb-insp-order-row'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === at));
				row.append(element('span', 'codicon codicon-files'), element('span', '', name), element('span', '', known.find(scope => scope.name === name)?.pattern ?? ''));
				row.addEventListener('mousedown', () => { at = index; draw(); });
				return row;
			}));
			up.disabled = at < 1; down.disabled = at < 0 || at >= names.length - 1;
		};
		table.addEventListener('keydown', event => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			at = Math.max(0, Math.min(names.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))); draw(); event.preventDefault();
		});
		const help = element('div', 'rb-insp-order-help');
		help.append(element('div', '', 'All inspections of the profile use this order.'), element('div', '', 'The first scope a file is in decides how an inspection works there.'));
		box.append(bar, table, help); draw();
		return () => { profile().order = names; touched(); };
	});
	const severitiesEditor = (focus: HTMLElement) => dialog('Severities Editor', 'rb-insp-severities', focus, (box, close) => {
		const left = element('div', 'rb-insp-severity-list'), bar = element('div', 'rb-insp-strip'), list = element('div', 'rb-insp-severity-rows'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Severities');
		bar.append(button('', 'Add', 'add', undefined), button('', 'Remove', 'remove', undefined), button('', 'Rename', 'edit', undefined));
		const rows = inspectionSeverities.map(([, label], index) => {
			const row = element('div', 'rb-insp-severity-row', label); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === 1));
			row.addEventListener('mousedown', () => rows.forEach(other => other.setAttribute('aria-selected', String(other === row))));
			return row;
		});
		list.append(...rows); left.append(bar, list);
		const right = element('div', 'rb-insp-severity-side'), link = element('button', 'rb-clone-button', 'Edit Settings | Colors & Fonts'); link.type = 'button';
		link.addEventListener('click', () => { close(); ctx.open('colors'); }); right.append(link);
		box.append(left, right);
		return undefined;
	});

	// Set by render(): draws the page again after a change of the profile.
	let touched = (): void => { };
	const unique = (name: string, project: boolean, but?: InspectionProfile) => !profiles.some(item => item !== but && item.project === project && item.name === name);
	const addProfile = (name: string, project: boolean, from: Pick<InspectionProfile, 'description' | 'order' | 'tools'>) => {
		let own = name; for (let count = 1; !unique(own, project); count++) own = `${name} (${count})`;
		const item: InspectionProfile = { key: `new:${++made}`, name: own, project, description: from.description, order: [...from.order], tools: structuredClone(from.tools) };
		profiles.push(item); current = item.key;
	};
	const gearRows = (): RecordedMenuEntry[] => {
		const own = profile(), usual = own.name === (own.project ? 'Project Default' : 'Default'), moved = !own.project;
		const same = profiles.length < 200;
		return [
			{ title: moved ? 'Copy to Project…' : 'Copy to IDE…', ...same && (state!.hasProject || own.project) && { run: () => { naming = { text: own.name, done: name => addProfile(name, !own.project, own) }; render(); } } }, '-',
			{ title: 'Duplicate…', ...same && { run: () => { naming = { text: `${own.name} copy`, done: name => addProfile(name, own.project, own) }; render(); } } },
			{ title: 'Rename…', run: () => { naming = { text: own.name, done: name => { if (unique(name, own.project, own)) own.name = name; } }; render(); } },
			{ title: own.description ? 'Edit Description…' : 'Add Description…', run: () => { naming = { text: own.description, hint: 'description', done: value => { own.description = value; } }; render(); } },
			{ title: 'Restore Defaults', ...Object.keys(own.tools).length && { run: () => { own.tools = {}; touched(); } } },
			{ title: 'Delete…', ...!usual && { run: () => { profiles = profiles.filter(item => item !== own); current = (profiles.find(item => item.project === own.project) ?? profiles[0]).key; render(); ctx.update(); } } },
			{ title: 'Export…', run: () => { void ctx.run('rocketbrain.inspections.export', own).catch(error => { problem = String(error instanceof Error ? error.message : error); render(); }); } }, '-',
			{ title: 'Import Profile…', run: () => {
				void ctx.run<InspectionProfile>('rocketbrain.inspections.import').then(item => { if (item && state) { addProfile(item.name, false, item); render(); ctx.update(); } },
					error => { problem = String(error instanceof Error ? error.message : error); render(); });
			} },
		];
	};

	const page = {
		controls: new Map<string, HTMLElement>(), render: () => render(),
		changed: (): boolean => Boolean(state) && snapshot() !== saved,
		// Whether the profile shown belongs to the project: the mark beside the title.
		project: (): boolean => Boolean(state && profile().project),
		reset: (): void => { closeChild?.(); state = undefined; saved = ''; problem = ''; profiles = []; naming = undefined; filter = noInspectionFilter(); selected = undefined; scroll = sideScroll = 0; open.clear(); },
		revert: (): void => { closeChild?.(); naming = undefined; if (state) take(state); },
		async apply(): Promise<void> {
			const own = profile(), name = `${own.project ? 'project' : 'ide'}:${own.name}`;
			const next = await ctx.run<InspectionState>('rocketbrain.inspections.save', { revision: state!.revision, current: name, profiles });
			if (!next) throw Error('The inspection profiles were not saved.');
			take(next);
		},
	};
	function render(): void {
		page.controls.clear();
		const root = element('div', 'rb-insp'), heading = element('h3', 'rb-settings-heading', 'Editor › Inspections');
		ctx.content.replaceChildren(heading, root);
		if (!state) {
			const status = element('div', 'rb-settings-status', problem || 'Loading inspections…'); status.setAttribute('role', 'status'); root.append(status);
			if (!problem) void load().then(() => { if (root.isConnected) render(); });
			return;
		}
		const at = state;
		// The profile, its menu, and the field that names one.
		const head = element('div', 'rb-insp-head'), choose = element('select', 'rb-clone-select rb-insp-profile'); choose.setAttribute('aria-label', 'Profile:');
		for (const [label, project] of [['Stored in Project', true], ['Stored in IDE', false]] as const) {
			const own = profiles.filter(item => item.project === project);
			if (!own.length) continue;
			const group = element('optgroup', ''); group.label = label;
			for (const item of own) { const option = element('option', '', `${item.name}  ${project ? 'Project' : 'IDE'}`); option.value = item.key; group.append(option); }
			choose.append(group);
		}
		choose.value = profile().key;
		choose.addEventListener('change', () => { current = choose.value; render(); ctx.update(); });
		const gear = button('rb-insp-gear', 'Show Scheme Actions', 'gear', () => ctx.menu(below(gear), 'Show Scheme Actions', gearRows()));
		head.append(element('span', 'rb-insp-label', 'Profile:'));
		if (naming) {
			const asked = naming, field = element('input', 'rb-settings-input rb-insp-name'), hint = element('span', 'rb-insp-name-hint', 'Enter to save, Esc to cancel');
			field.value = asked.text; field.maxLength = asked.hint ? 10000 : 200; field.setAttribute('aria-label', asked.hint ? 'Description' : 'Profile name');
			const end = (save: boolean) => {
				if (naming !== asked) return;
				const value = field.value.trim(); naming = undefined;
				if (save && (value || asked.hint)) asked.done(value);
				render(); ctx.update();
			};
			field.addEventListener('keydown', event => {
				if (event.key !== 'Enter' && event.key !== 'Escape') return;
				event.preventDefault(); event.stopPropagation(); end(event.key === 'Enter');
			});
			field.addEventListener('blur', () => end(false));
			if (asked.hint) {
				const wide = element('span', 'rb-insp-described'); wide.append(hint, field); head.append(choose, gear, wide);
			} else head.append(field, hint);
			queueMicrotask(() => { field.focus(); field.select(); });
		} else head.append(choose, gear);
		if (problem) { const status = element('span', 'rb-settings-status rb-insp-problem', problem); status.setAttribute('role', 'status'); head.append(status); }

		const bar = element('div', 'rb-insp-bar'), find = element('span', 'rb-insp-find'), search = element('input', 'rb-settings-input rb-insp-search'); search.type = 'text';
		search.value = filter.text; search.setAttribute('aria-label', 'Search inspections'); find.append(element('span', 'codicon codicon-search'), search);
		const body = element('div', 'rb-insp-body'), tree = element('div', 'rb-insp-tree'), space = element('div', 'rb-insp-space'), side = element('div', 'rb-insp-side');
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Inspections'); tree.tabIndex = 0; tree.append(space);
		page.controls.set('inspections', tree);

		let roots: InspectionNode[] = [], visible: InspectionNode[] = [], words: string[] = [];
		const narrowed = () => Boolean(filter.text.trim()) || inspectionFiltered(filter);
		// With a search or a filter everything that is left stands open.
		const build = () => {
			words = filter.text.toLowerCase().split(/\s+/u).filter(Boolean);
			roots = inspectionTree(narrowed() ? filterInspections(at, profile(), filter) : at.rows, !words.length);
			if (narrowed()) { const add = (node: InspectionNode) => { if (node.children.length) open.add(node.id); node.children.forEach(add); }; roots.forEach(add); }
			flatten();
		};
		const flatten = () => {
			visible = [];
			const add = (node: InspectionNode) => { visible.push(node); if (open.has(node.id)) node.children.forEach(add); };
			roots.forEach(add);
			space.style.height = `${visible.length * rowHeight}px`;
			if (!visible.some(node => node.id === selected)) selected = undefined;
			draw();
		};
		const markOf = (node: InspectionNode) => {
			if (!node.rows.length) return 'off';
			const marks = new Set(node.rows.map(row => inspectionMark(toolOf(row))));
			return marks.size > 1 ? 'some' : [...marks][0];
		};
		const toggle = (node: InspectionNode) => {
			const own = node.rows.filter(live);
			if (!own.length) return;
			const on = !own.every(row => inspectionMark(toolOf(row)) === 'on');
			for (const row of own) setTool(row, inspectionEverywhere(toolOf(row), on));
			touched();
		};
		// What the search found, in the names and in the text beside them.
		const marked = (text: string) => inspectionFound(text, words).map(([part, found]) => found ? element('mark', 'rb-insp-found', part) : part);
		const named = (label: string) => {
			const name = element('span', 'rb-insp-name-text'); name.append(...marked(label));
			return name;
		};
		// Only the rows in view are drawn: there are about two thousand.
		const draw = () => {
			const first = Math.max(0, Math.floor(tree.scrollTop / rowHeight) - 4), last = Math.min(visible.length, first + Math.ceil((tree.clientHeight || 430) / rowHeight) + 9);
			space.replaceChildren(...visible.slice(first, last).map((node, index) => {
				const line = element('div', `rb-insp-row${node.row ? '' : ' rb-insp-group'}`), shown = open.has(node.id), mark = markOf(node), usable = node.rows.some(live);
				line.style.top = `${(first + index) * rowHeight}px`; line.style.paddingLeft = `${8 + node.depth * 19}px`;
				line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(node.depth + 1)); line.setAttribute('aria-label', node.label); line.title = node.label;
				line.setAttribute('aria-selected', String(node.id === selected)); line.dataset.id = node.id;
				line.classList.toggle('rb-insp-changed', node.rows.some(changedRow));
				const twisty = element('span', `rb-hints-twisty${node.children.length ? ` codicon codicon-chevron-${shown ? 'down' : 'right'}` : ''}`); twisty.setAttribute('aria-hidden', 'true');
				if (node.children.length) {
					line.setAttribute('aria-expanded', String(shown));
					twisty.addEventListener('click', () => { if (shown) open.delete(node.id); else open.add(node.id); flatten(); });
				}
				line.append(twisty, named(node.label));
				if (node.row) {
					const tool = toolOf(node.row), icon = severityIcon(tool.level);
					icon.classList.toggle('rb-insp-none', mark === 'off' || tool.level === 'INFORMATION'); line.append(icon);
				}
				const box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.tabIndex = -1; box.setAttribute('aria-label', node.label);
				box.checked = mark === 'on'; box.indeterminate = mark === 'some'; box.disabled = !usable;
				box.addEventListener('change', () => { selected = node.id; toggle(node); });
				line.append(box);
				// The box answers the click itself; a row drawn anew under the mouse would lose it.
				line.addEventListener('mousedown', event => { if (event.target !== box) select(node.id); });
				line.addEventListener('dblclick', event => { if (node.children.length && event.target !== box && event.target !== twisty) twisty.click(); });
				line.addEventListener('contextmenu', event => {
					event.preventDefault(); select(node.id);
					if (usable) ctx.menu({ x: event.clientX, y: event.clientY }, 'Severity', severityRows(undefined, level => setLevel(node, level)));
				});
				return line;
			}));
		};
		const select = (id: string | undefined) => {
			if (id !== selected) sideScroll = 0;
			selected = id;
			for (const line of space.children) line.setAttribute('aria-selected', String((line as HTMLElement).dataset.id === id));
			showSide();
		};
		const setLevel = (node: InspectionNode, level: string) => {
			for (const row of node.rows.filter(live)) setTool(row, withInspectionLevel(row, toolOf(row), level));
			touched();
		};

		const combo = (label: string, text: string, className: string, icon: HTMLElement | undefined, enabled: boolean, rows: () => RecordedMenuEntry[], title: string) => {
			const cell = element('div', `rb-insp-combo-cell ${className}`), item = element('button', 'rb-insp-combo'); item.type = 'button'; item.disabled = !enabled; item.setAttribute('aria-label', label); item.setAttribute('aria-haspopup', 'menu');
			if (icon) item.append(icon);
			item.append(element('span', 'rb-insp-combo-text', text), element('span', 'codicon codicon-triangle-down'));
			item.addEventListener('click', () => ctx.menu(below(item), title, rows()));
			if (label) cell.append(element('span', 'rb-insp-combo-label', label));
			cell.append(item);
			return cell;
		};
		const scopeRows = (node: InspectionNode, focus: () => HTMLElement): RecordedMenuEntry[] => {
			const own = node.rows.filter(live), used = new Set(own.length === 1 ? toolOf(own[0]).scopes.map(scope => scope.name) : []);
			return [{ caption: 'Select a Scope to Change Its Settings' }, ...at.scopes.filter(scope => !used.has(scope.name)).map(({ name }): RecordedMenuEntry => ({ title: name, run: () => {
				for (const row of own) {
					const tool = toolOf(row);
					if (!tool.scopes.some(scope => scope.name === name)) setTool(row, { ...tool, rest: tool.scopes.length ? tool.rest : tool.on, scopes: [...tool.scopes, { name, on: tool.on, level: tool.level, highlight: tool.highlight }] });
				}
				touched();
			} })), '-', { title: 'Edit Scopes Order…', run: () => scopesOrder(focus()) }];
		};
		const highlightRows = (node: InspectionNode, chosen: string | undefined, set: (name: string) => void): RecordedMenuEntry[] => [
			...inspectionHighlights.map(([name, title]): RecordedMenuEntry => ({ title, checked: Boolean(name) && name === chosen, ...name && { run: () => set(name) } })), '-',
			{ title: 'Edit Highlighting…', run: () => ctx.open('colors') }];
		// One inspection with scopes: a table with a row for each and one for everywhere else.
		const scopeTable = (node: InspectionNode, row: InspectionRow, usable: boolean) => {
			const tool = toolOf(row), table = element('div', 'rb-insp-scopes'), strip = element('div', 'rb-insp-scope-strip'), grid = element('div', 'rb-insp-scope-grid');
			let chosen = 0;
			const add = button('', 'Add Scope', 'add', usable ? () => ctx.menu(below(add), 'Add Scope', scopeRows(node, () => tree)) : undefined);
			const remove = button('', 'Remove Scope', 'remove', usable ? () => {
				const scopes = tool.scopes.filter((_, index) => index !== chosen);
				setTool(row, { ...tool, scopes, on: scopes.length ? tool.on : tool.rest }); touched();
			} : undefined);
			const order = button('', 'Edit Scopes Order…', 'gear', usable ? () => scopesOrder(order) : undefined);
			strip.append(add, remove, order);
			const line = element('div', 'rb-insp-scope-row rb-insp-scope-head'); line.append(element('span', ''), element('span', '', 'Scope'), element('span', '', 'Severity'), element('span', '', 'Highlighting in editor'));
			const places = [...tool.scopes.map((scope, index) => ({ name: scope.name, place: scope as InspectionPlace, set: (place: InspectionPlace) => ({ ...tool, scopes: tool.scopes.map((item, number) => number === index ? { ...item, ...place } : item) }) })),
				{ name: 'Everywhere else', place: { on: tool.rest, level: tool.level, highlight: tool.highlight }, set: (place: InspectionPlace) => ({ ...tool, rest: place.on, level: place.level, highlight: place.highlight }) }];
			const rows = places.map(({ name, place, set }, index) => {
				const item = element('div', 'rb-insp-scope-row'), box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.checked = place.on; box.disabled = !usable; box.setAttribute('aria-label', name);
				const store = (next: InspectionPlace) => { setTool(row, set({ on: next.on, level: next.level, highlight: next.highlight })); touched(); };
				box.addEventListener('change', () => store({ ...place, on: box.checked }));
				const highlight = inspectionHighlightOf(row, place);
				item.append(box, element('span', 'rb-insp-scope-name', name),
					combo('', severityName(place.level), 'rb-insp-scope-cell', place.level === 'INFORMATION' ? undefined : severityIcon(place.level), usable && place.on,
						() => [...severityRows(place.level, level => store(withInspectionLevel(row, place, level))), '-', { title: 'Edit Severities…', run: () => severitiesEditor(tree) }], 'Severity'),
					combo('', highlightName(highlight, place.level), 'rb-insp-scope-cell', undefined, usable && place.on, () => highlightRows(node, highlight, next => store(withInspectionHighlight(row, place, next))), 'Highlighting in editor'));
				item.addEventListener('mousedown', () => { chosen = index; mark(); });
				return item;
			});
			const mark = () => { rows.forEach((item, index) => item.setAttribute('aria-selected', String(index === chosen))); remove.disabled = !usable || chosen === places.length - 1; };
			grid.append(line, ...rows); table.append(strip, grid); mark();
			return table;
		};
		const optionRows = (row: InspectionRow, usable: boolean) => {
			const list = at.options[row.id];
			if (!list?.length) return [];
			const tool = toolOf(row), lines: HTMLElement[] = [element('div', 'rb-insp-options-title', 'Options')];
			for (const [label, value, name] of list) {
				if (typeof value === 'boolean') {
					const item = element('label', 'rb-insp-option'), box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.checked = name ? tool.options?.[name] ?? value : value; box.disabled = !name || !usable;
					box.addEventListener('change', () => { setTool(row, { ...toolOf(row), options: { ...toolOf(row).options, [name!]: box.checked } }); touched(); });
					item.append(box, element('span', '', label)); lines.push(item);
				} else if (value === null) lines.push(element('div', 'rb-insp-option rb-insp-option-label', label));
				else if (value.choice) {
					const select = element('select', 'rb-clone-select rb-insp-option-choice'); select.disabled = true; select.append(element('option', '', value.choice)); lines.push(select);
				} else if (value.field) { const field = element('input', 'rb-settings-input rb-insp-option-field'); field.disabled = true; lines.push(field); }
				else { const box = element('div', 'rb-insp-option-list'); box.style.height = `${value.list}px`; box.setAttribute('aria-disabled', 'true'); lines.push(box); }
			}
			return lines;
		};
		const showSide = () => {
			const node = visible.find(item => item.id === selected), row = node?.row, own = node?.rows.filter(live) ?? [], tools = node?.rows.map(toolOf) ?? [];
			const scoped = Boolean(row && toolOf(row).scopes.length);
			body.classList.toggle('rb-insp-narrow', Boolean(node?.rows.length) && !scoped);
			side.replaceChildren();
			if (!node) { side.append(element('div', 'rb-insp-about')); return; }
			const about = element('div', 'rb-insp-about');
			const help = element('div', 'rb-insp-help'); help.append(...marked(row && at.checks[row.id] || ''));
			if (row) about.append(at.checks[row.id] ? help : element('div', 'rb-insp-help', 'Rocketbrain does not run this inspection yet. The profile keeps its settings.'), element('div', 'rb-insp-id', `Inspection ID: ${row.id}`));
			else if (node.rows.length) about.append(element('div', 'rb-insp-help', 'These settings apply to every inspection of the group.'));
			side.append(about);
			if (!node.rows.length) return;
			const lower = element('div', 'rb-insp-lower');
			const usable = own.length > 0, on = usable && own.some(item => inspectionMark(toolOf(item)) !== 'off');
			if (row && scoped) lower.append(scopeTable(node, row, usable));
			else {
				const levels = new Set(tools.map(tool => tool.level)), looks = new Set(node.rows.map((item, index) => inspectionHighlightOf(item, tools[index]) || tools[index].level));
				const level = levels.size === 1 ? tools[0].level : undefined, look = looks.size === 1 ? inspectionHighlightOf(node.rows[0], tools[0]) : undefined;
				const mixed = element('span', 'rb-insp-level codicon codicon-warning'); mixed.dataset.level = 'mixed';
				const combos = element('div', 'rb-insp-combos');
				combos.append(combo('Scope:', tools.some(tool => tool.scopes.length) ? 'Mixed' : 'In All Scopes', 'rb-insp-combo-scope', undefined, on, () => scopeRows(node, () => tree), 'Scope'),
					combo('Severity:', level === undefined ? 'Mixed' : severityName(level), 'rb-insp-combo-severity', level === undefined ? mixed : level === 'INFORMATION' ? undefined : severityIcon(level), on,
						() => [...severityRows(level, next => setLevel(node, next)), '-', { title: 'Edit Severities…', run: () => severitiesEditor(tree) }], 'Severity'));
				// A fix without a highlight has nothing to choose a highlighting for.
				if (level !== 'INFORMATION' || look) combos.append(combo('Highlighting in editor:', looks.size > 1 ? 'Mixed' : highlightName(look ?? '', level ?? ''), 'rb-insp-combo-look', undefined, on,
					() => highlightRows(node, look, name => { for (const item of own) setTool(item, withInspectionHighlight(item, toolOf(item), name)); touched(); }), 'Highlighting in editor'));
				lower.append(combos);
			}
			if (row) lower.append(...optionRows(row, usable && on));
			side.append(lower); lower.scrollTop = sideScroll;
			lower.addEventListener('scroll', () => { sideScroll = lower.scrollTop; });
		};
		touched = () => { if (filter.state || filter.levels.size) build(); else draw(); showSide(); ctx.update(); };

		const refilter = () => { selected = undefined; tree.scrollTop = scroll = 0; if (!narrowed()) open.clear(); build(); showSide(); funnel.setAttribute('aria-pressed', String(inspectionFiltered(filter))); };
		const onOff = <T>(set: Set<T>, value: T) => { if (!set.delete(value)) set.add(value); };
		const filterRows = (): RecordedMenuEntry[] => {
			const only = (title: string, value: InspectionFilter['state']): RecordedMenuEntry => ({ title, checked: filter.state === value, run: () => { filter.state = filter.state === value ? undefined : value; refilter(); } });
			const own = new Set(at.rows.map(row => row.language));
			const language = (title: string): RecordedMenuEntry => ({ title, checked: filter.languages.has(title), run: () => { onOff(filter.languages, title); refilter(); } });
			return [{ title: 'Reset Filter', ...inspectionFiltered(filter) && { run: () => { filter = { ...noInspectionFilter(), text: filter.text }; refilter(); } } }, '-',
				{ title: 'Show New Inspections', checked: false }, '-', only('Show only enabled', 'on'), only('Show only disabled', 'off'), only('Show only modified inspections', 'changed'), '-',
				...[...inspectionSeverities, ['INFORMATION', inspectionFixOnly] as const].map(([level, title]): RecordedMenuEntry => ({ title, checked: filter.levels.has(level), ...level && { run: () => { onOff(filter.levels, level); refilter(); } } })), '-',
				{ title: 'Filter by Language', rows: [{ title: 'Any', checked: !filter.languages.size, run: () => { filter.languages.clear(); refilter(); } },
					...inspectionLanguages.filter(([, ...names]) => own.has(names[0])).map(([label]) => language(label)), language(inspectionNoLanguage)] }, '-',
				{ title: 'Show only batch-mode inspections', checked: false }, { title: 'Show only cleanup inspections', checked: filter.cleanup, run: () => { filter.cleanup = !filter.cleanup; refilter(); } }];
		};
		const funnel = button('rb-insp-filter', 'Filter Inspections', 'filter', () => ctx.menu(below(funnel), 'Filter Inspections', filterRows()));
		funnel.setAttribute('aria-pressed', String(inspectionFiltered(filter)));
		const plus = button('', 'Add Inspection', 'add', () => ctx.menu(below(plus), 'Add Inspection', [{ title: 'Add RegExp Search Inspection…' }, { title: 'Add RegExp Replace Inspection…' },
			{ title: 'Add Structural Search Inspection…' }, { title: 'Add Structural Replace Inspection…' }]));
		const everyGroup = (nodes: InspectionNode[]): string[] => nodes.flatMap(node => node.children.length ? [node.id, ...everyGroup(node.children)] : []);
		const line = element('span', 'rb-insp-bar-line'); line.setAttribute('aria-hidden', 'true');
		bar.append(find, funnel, line, button('', 'Expand All', 'unfold', () => { for (const id of everyGroup(roots)) open.add(id); flatten(); }),
			button('', 'Collapse All', 'fold', () => { open.clear(); tree.scrollTop = 0; flatten(); showSide(); }),
			button('', 'Reset to Empty', 'diff-removed', () => { for (const row of at.rows) if (live(row)) setTool(row, inspectionEverywhere(toolOf(row), false)); touched(); }),
			plus, button('', 'Remove Custom Inspection', 'remove', undefined));
		const clear = button('rb-insp-clear', 'Clear search', 'close', () => { search.value = ''; filter.text = ''; refilter(); clear.hidden = true; search.focus(); });
		clear.hidden = !search.value; find.append(clear);
		search.addEventListener('input', () => { filter.text = search.value; clear.hidden = !search.value; refilter(); });
		search.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown') { event.preventDefault(); tree.focus(); if (!selected && visible[0]) select(visible[0].id); }
			else if (event.key === 'Escape' && search.value) { event.preventDefault(); event.stopPropagation(); clear.click(); }
		});

		const reveal = (index: number) => {
			const top = index * rowHeight;
			if (top < tree.scrollTop) tree.scrollTop = top; else if (top + rowHeight > tree.scrollTop + tree.clientHeight) tree.scrollTop = top + rowHeight - tree.clientHeight;
		};
		tree.addEventListener('keydown', event => {
			const index = visible.findIndex(node => node.id === selected), node = visible[index], pages = Math.max(1, Math.floor(tree.clientHeight / rowHeight) - 1);
			const go = (next: number) => { const place = Math.max(0, Math.min(visible.length - 1, next)); if (visible[place]) { reveal(place); draw(); select(visible[place].id); } };
			if (event.key === ' ' && node) toggle(node);
			else if (event.key === 'ArrowDown') go(index + 1);
			else if (event.key === 'ArrowUp') go(index < 0 ? 0 : index - 1);
			else if (event.key === 'PageDown') go(Math.max(0, index) + pages);
			else if (event.key === 'PageUp') go(index - pages);
			else if (event.key === 'Home') go(0);
			else if (event.key === 'End') go(visible.length - 1);
			else if (event.key === 'ArrowRight' && node) { if (node.children.length && !open.has(node.id)) { open.add(node.id); flatten(); } else if (node.children.length) go(index + 1); }
			else if (event.key === 'ArrowLeft' && node) { if (open.has(node.id)) { open.delete(node.id); flatten(); } else if (node.parent) go(visible.indexOf(node.parent)); }
			else return;
			event.preventDefault();
		});
		tree.addEventListener('scroll', () => { scroll = tree.scrollTop; draw(); });
		const later = element('label', 'rb-insp-later'), box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.disabled = true; later.append(box, element('span', '', 'Disable new inspections by default'));
		body.append(tree, side); root.append(head, bar, body, later);
		const wanted = first && at.rows.find(row => row.id === first); first = undefined;
		if (wanted) { const parts = wanted.group.split(' > '); parts.forEach((_, index) => open.add(parts.slice(0, index + 1).join(' > '))); selected = `${wanted.group}\n${wanted.id}`; }
		build(); tree.scrollTop = scroll; draw(); if (wanted) { reveal(visible.findIndex(node => node.id === selected)); draw(); } showSide();
	}
	return page;
}
// END ROCKETBRAIN INSPECTIONS PAGE
