import { createDatabaseMiscPage } from './rocketbrainDatabaseMiscPages.js';
import type { MiscLiveTable, MiscRow, MiscSetting } from './rocketbrainDatabaseMiscPages.js';
import { gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { recordedSettingsPages } from './rocketbrainRecordedPages.js';
import type { RecordedPageContext } from './rocketbrainRecordedPages.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN JAVA BUILD PAGES
// Settings | Build, Execution, Deployment | Compiler with its pages Annotation Processors, Excludes and Validation as IntelliJ IDEA 2026.3 has them (docs/desktop-05870-build-settings.md). What they show is
// kept in .idea, where src/java/build-settings-vscode.js reads and writes it: the four pages have one draft of it, and Apply sends the draft back. The rows are those of rocketbrainRecordedPages.ts; what
// Rocketbrain has nothing for shows what the file says and is off.
interface BuildPlace { path: string; isFolder: boolean; deep: boolean }
interface BuildProfile {
	name: string; isDefault: boolean; enabled: boolean; procOnly: boolean; main: string; test: string; toRoot: boolean; fromClasspath: boolean; asModules: boolean;
	path: string[]; processors: string[]; options: { name: string; value: string }[]; modules: string[];
}
export interface BuildSettingsState {
	clear: boolean; auto?: boolean; patterns: string[]; excludes: BuildPlace[]; validation: BuildPlace[]; profiles: BuildProfile[];
	told: { notNull: boolean; follows: boolean; parallel: string; heap: string; options: string; ownHeap: string; ownOptions: string };
}
interface BuildModule { name: string; tool: '' | 'maven' | 'gradle' }
export interface BuildSettingsAnswer { token: string; root: string; state: BuildSettingsState; fresh: BuildProfile; modules: BuildModule[] }

const buildSettingsCommand = 'rocketbrain.java.compiler.build', compilerPath = 'Build, Execution, Deployment > Compiler';
type BuildPageName = 'compiler' | 'processors' | 'excludes' | 'validation';
const buildPages: Record<BuildPageName, { path: string; keys: (keyof BuildSettingsState)[] }> = {
	compiler: { path: compilerPath, keys: ['clear', 'auto', 'patterns'] }, processors: { path: `${compilerPath} > Annotation Processors`, keys: ['profiles'] },
	excludes: { path: `${compilerPath} > Excludes`, keys: ['excludes'] }, validation: { path: `${compilerPath} > Validation`, keys: ['validation'] },
};
const buildPageNames = Object.keys(buildPages) as BuildPageName[], buildKey = 'java.build:';
/** The modules whose build file names the processors stand below a profile of their own, which nobody can change here. */
const toolProfiles = {
	maven: { name: 'Maven default annotation processors profile', main: 'target/generated-sources/annotations', test: 'target/generated-test-sources/test-annotations' },
	gradle: { name: 'Gradle Imported', main: 'build/generated/sources/annotationProcessor/java/main', test: 'build/generated/sources/annotationProcessor/java/test' },
};
const listed = (value: unknown, holds: (row: Record<string, unknown>) => boolean) => Array.isArray(value) && value.every(row => row && holds(row)), isTexts = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');
const isBuildProfile = (one: Record<string, unknown> | undefined) => !!one && [one.name, one.main, one.test].every(text => typeof text === 'string') && isTexts(one.path) && isTexts(one.processors) && isTexts(one.modules) && listed(one.options, row => typeof row.name === 'string' && typeof row.value === 'string');
const validBuildAnswer = (value: unknown): value is BuildSettingsAnswer => {
	const data = value as BuildSettingsAnswer, state = data?.state, places = (rows: unknown) => listed(rows, row => typeof row.path === 'string');
	return !!state && typeof data.token === 'string' && typeof data.root === 'string' && listed(data.modules, row => typeof row.name === 'string') && isBuildProfile(data.fresh as unknown as Record<string, unknown>) && isTexts(state.patterns) && places(state.excludes) && places(state.validation) && !!state.told
		&& listed(state.profiles, isBuildProfile) && !!state.profiles[0]?.isDefault;
};
const buildProblem = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^(?:\w*Error: )+/u, '');
const listOf = (text: string) => text.split(';').map(one => one.trim()).filter(Boolean);
/** What is sent: a row of a table that nobody has filled is none. */
const tidyBuild = (state: BuildSettingsState): BuildSettingsState => ({ ...state, profiles: state.profiles.map(one => ({ ...one, processors: one.processors.map(name => name.trim()).filter(Boolean), options: one.options.filter(row => row.name.trim()) })) });

/** Create new profile: its name, which no other has. */
function askProfileName(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, taken: readonly string[]): Promise<string | undefined> {
	return gitDialog<string>(host, { title: 'Create new profile', width: 380 }, (body, frame) => {
		const field = gitInput(body.ownerDocument, '', 'Profile name'), label = gitPart(body.ownerDocument, 'label', 'rb-jcp-name', 'Profile name:'); field.maxLength = 200; label.append(field); body.append(label);
		const check = () => { const name = field.value.trim(); frame.accept.disabled = !name || taken.includes(name); frame.say(taken.includes(name) ? 'There is a profile with this name.' : undefined); }; field.addEventListener('input', check); check();
		return { focus: field, read: () => field.value.trim() };
	});
}

export function createJavaBuildPages(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, ctx: {
	content: HTMLElement; width: number; settings: RecordedPageContext; saved(key: string): unknown; openPage(path: string): void; run(command: string, request: object): Promise<unknown>; shown(): string | undefined; update(message?: string): void; accept(): void;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
}) {
	let saved: BuildSettingsAnswer | undefined, draft: BuildSettingsState | undefined, loading = false, turn = 0;
	type TableName = 'processors' | 'options' | 'excludes' | 'validation';
	const chosen: Record<TableName, number> = { processors: -1, options: -1, excludes: -1, validation: -1 }, labels: Record<TableName, string> = { processors: 'Annotation processors', options: 'Annotation processor options', excludes: 'Excluded from compilation', validation: 'Excluded from validation' }, treeLabel = 'Annotation processing profiles';
	// The row of the tree: a module, or else a profile. That of a build tool has the name of the tool.
	let at: { profile: string; module?: string } = { profile: '' };
	const idOf = (name: BuildPageName) => `recorded:${buildPages[name].path}`, nameOf = (id: string | undefined) => buildPageNames.find(name => idOf(name) === id);
	const isShown = (name: BuildPageName) => ctx.shown() === idOf(name), tableOf = (label: string) => ctx.content.querySelector<HTMLElement>(`.rb-dbmisc-table[aria-label="${label}"]`);
	const copy = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;
	const reset = (names: readonly BuildPageName[]) => {
		if (!saved) return; const fresh = copy(saved.state); draft ??= fresh; for (const name of names) for (const key of buildPages[name].keys) if (fresh[key] === undefined) delete draft[key]; else Object.assign(draft, { [key]: fresh[key] });
		chosen.processors = chosen.options = chosen.excludes = chosen.validation = -1;
	};
	const receive = (value: unknown) => { if (!validBuildAnswer(value)) throw new Error('The build settings of the project did not arrive.'); saved = value; draft = undefined; reset(buildPageNames); };
	const isChanged = (name: BuildPageName) => { if (!saved || !draft) return false; const now = tidyBuild(draft), then = saved.state; return buildPages[name].keys.some(key => JSON.stringify(now[key]) !== JSON.stringify(then[key])); };

	// ----- The tree of the profiles
	interface TreeRow { profile: string; level: number; label: string; own?: BuildProfile; tool?: 'maven' | 'gradle'; module?: BuildModule }
	const namedBy = (data: BuildSettingsState, module: BuildModule) => data.profiles.find(one => !one.isDefault && one.modules.includes(module.name));
	/** Gradle has its processors from its build file whatever a profile says, and Maven as long as none names the module. */
	const homeOf = (data: BuildSettingsState, module: BuildModule): BuildProfile | 'maven' | 'gradle' => module.tool === 'gradle' ? 'gradle' : namedBy(data, module) ?? (module.tool || data.profiles[0]);
	const treeOf = (data: BuildSettingsState): TreeRow[] => {
		const modules = saved?.modules ?? [], below = (home: BuildProfile | 'maven' | 'gradle', row: TreeRow) => [row, ...modules.filter(module => homeOf(data, module) === home).map((module): TreeRow => ({ ...row, level: 1, label: module.name, module }))];
		return [...data.profiles.flatMap(own => below(own, { profile: own.name, level: 0, label: own.name, own })), ...(['maven', 'gradle'] as const).flatMap(tool => { const rows = below(tool, { profile: `(${tool})`, level: 0, label: toolProfiles[tool].name, tool }); return rows.length > 1 ? rows : []; })];
	};
	const treeIndex = (rows: TreeRow[]) => { const found = rows.findIndex(row => at.module !== undefined ? row.module?.name === at.module : !row.module && row.profile === at.profile); return found < 0 ? 0 : found; };
	const choose = (row: TreeRow) => { at = { profile: row.profile, ...row.module && { module: row.module.name } }; chosen.processors = chosen.options = -1; };

	// ----- Drawing
	const redraw = (label?: string) => { const name = nameOf(ctx.shown()); if (!name) return; pages[name].render(); if (label) { const table = tableOf(label); table?.focus(); table?.querySelector<HTMLElement>('.rb-dbmisc-selected')?.scrollIntoView?.({ block: 'nearest' }); } };
	const edited = (label?: string) => { redraw(label); ctx.update(''); };
	/** A row that is chosen by its own field is not drawn again: the field would lose the focus. */
	const mark = (kind: TableName, index: number) => {
		chosen[kind] = index; const table = tableOf(labels[kind]); if (!table) return;
		Array.from(table.querySelectorAll('.rb-dbmisc-row')).forEach((row, each) => { row.classList.toggle('rb-dbmisc-selected', each === index); row.setAttribute('aria-selected', String(each === index)); });
		const remove = table.parentElement?.querySelector<HTMLButtonElement>('.rb-dbmisc-tool[aria-label="Remove"]'); if (remove) remove.disabled = index < 0;
	};
	const dropRow = (kind: TableName, rows: unknown[]) => { if (chosen[kind] < 0) return; rows.splice(chosen[kind], 1); chosen[kind] = Math.min(chosen[kind], rows.length - 1); edited(labels[kind]); };
	const cellsOf = (kind: TableName, index: number) => tableOf(labels[kind])?.querySelectorAll('.rb-dbmisc-row')[index]?.querySelectorAll<HTMLInputElement>('input');
	/** A cell that is always a field. Enter ends it and not the window; a row without a name goes. */
	const textCell = (kind: 'processors' | 'options', index: number, label: string, value: string, isBlank: () => boolean, write: (text: string) => void, rows: unknown[]) => {
		const field = gitPart(ctx.content.ownerDocument, 'input', 'rb-jcp-cell'); field.type = 'text'; field.value = value; field.maxLength = 4096; field.spellcheck = false; field.setAttribute('aria-label', label);
		for (const type of ['click', 'dblclick']) field.addEventListener(type, event => event.stopPropagation());
		field.addEventListener('focus', () => mark(kind, index)); field.addEventListener('input', () => { write(field.value); ctx.update(''); });
		field.addEventListener('keydown', event => {
			if (event.key === 'Tab') return; event.stopPropagation(); if (event.key !== 'Enter' && event.key !== 'Escape') return;
			event.preventDefault(); if (isBlank()) { chosen[kind] = index; dropRow(kind, rows); } else redraw(labels[kind]);
		});
		return field;
	};
	const processorTable = (own: BuildProfile): MiscLiveTable => ({
		label: labels.processors, select: index => { chosen.processors = index; }, open: index => cellsOf('processors', index)?.[0]?.focus(), editCell: index => { const field = cellsOf('processors', index)?.[0]; field?.focus(); field?.select(); }, accept: ctx.accept,
		tools: { Add: () => { own.processors.push(''); chosen.processors = own.processors.length - 1; redraw(); cellsOf('processors', chosen.processors)?.[0]?.focus(); }, Remove: () => dropRow('processors', own.processors) },
		first: index => textCell('processors', index, `Processor ${index + 1}`, own.processors[index], () => !own.processors[index].trim(), text => { own.processors[index] = text; }, own.processors),
	});
	const optionTable = (own: BuildProfile): MiscLiveTable => {
		const cell = (index: number, key: 'name' | 'value') => textCell('options', index, key === 'name' ? `Option ${index + 1}` : `Value of option ${index + 1}`, own.options[index][key], () => !own.options[index].name.trim() && !own.options[index].value, text => { own.options[index][key] = text; }, own.options);
		return {
			label: labels.options, select: index => { chosen.options = index; }, open: index => cellsOf('options', index)?.[1]?.focus(), editCell: index => { const field = cellsOf('options', index)?.[1]; field?.focus(); field?.select(); }, accept: ctx.accept,
			tools: { Add: () => { own.options.push({ name: '', value: '' }); chosen.options = own.options.length - 1; redraw(); cellsOf('options', chosen.options)?.[0]?.focus(); }, Remove: () => dropRow('options', own.options) },
			first: index => cell(index, 'name'), cell: index => cell(index, 'value'),
		};
	};
	/** The rows as they were recorded with what is live here, by the text of a row or the number of a table. */
	const recordedWith = (name: BuildPageName, live: Record<string, object>): MiscRow[] => {
		let tables = 0; const rows = recordedSettingsPages.find(page => page.path === buildPages[name].path)!.rows(ctx.width, ctx.settings);
		return rows.map(row => { const key = row.kind === 'table' ? `table ${tables++}` : 'text' in row ? 'aria' in row && row.aria || row.text : ''; return Object.hasOwn(live, key) ? { ...row, ...live[key] } as MiscRow : row; });
	};
	const box = (key: string, redraws = false): { setting: MiscSetting } => ({ setting: { key: buildKey + key, redraws } }), field = (key: string, read: () => string) => ({ setting: { key: buildKey + key, read, write: (text: string) => text } });

	const compilerRows = (): MiscRow[] => {
		const data = draft; if (!data) return recordedWith('compiler', {}); const { told } = data;
		return recordedWith('compiler', {
			'Resource patterns:': field('patterns', () => data.patterns.join(';')), 'Clear output directory on rebuild': box('clear'), 'Build project automatically': box('auto'),
			'Add runtime assertions for notnull-annotated methods and parameters': { checked: told.notNull }, 'Rebuild module on dependency change': { checked: told.follows }, 'Compile independent modules in parallel:': { value: told.parallel },
			'Shared heap size:': { value: told.heap }, 'Shared VM options:': { value: told.options }, 'User-local heap size:': { value: told.ownHeap }, 'User-local VM options:': { value: told.ownOptions },
		});
	};
	const processorRows = (): MiscRow[] => {
		const data = draft; if (!data || !saved) return recordedWith('processors', {});
		const tree = treeOf(data), selected = treeIndex(tree), row = tree[selected], { own, module } = row, view: BuildProfile = own ?? { ...saved.fresh, enabled: true, toRoot: true, ...toolProfiles[row.tool!] }, isOn = !!own && own.enabled, onPath = isOn && !view.fromClasspath;
		const when = (isLive: boolean, live: object) => isLive ? live : {}, radio = (key: string, on: string) => ({ setting: { key: buildKey + key, on } }), named = own ? {} : { empty: 'The build file of a module says which run' };
		const removable = own && !own.isDefault && !module;
		return recordedWith('processors', {
			'table 0': { rows: tree.map(one => [one.label]), levels: tree.map(one => one.level), selected, scroll: true, live: {
				label: treeLabel, select: index => choose(tree[index]), open: () => undefined, accept: ctx.accept,
				tools: { Add: () => void addProfile(data), Remove: removable ? () => { data.profiles.splice(data.profiles.indexOf(own), 1); at = { profile: data.profiles[0].name }; edited(treeLabel); } : undefined, 'Move to': module && module.tool !== 'gradle' && data.profiles.length > 1 ? tool => moveTo(data, module, tool) : undefined },
			} satisfies MiscLiveTable },
			'Enable annotation processing': { checked: view.enabled, ...when(!!own, box('enabled', true)) },
			'Obtain processors from project classpath': { checked: view.fromClasspath, ...when(isOn, radio('way', 'classpath')) }, 'Processor path:': { checked: !view.fromClasspath, ...when(isOn, radio('way', 'path')) },
			'Processor path': { value: view.path.join(';'), icons: onPath ? [] : ['folder'], ...when(onPath, field('path', () => view.path.join(';'))) }, 'Use --processor-module-path compiler option (for Java 9 and later)': { checked: view.asModules },
			'Module output directory': { checked: !view.toRoot, ...when(isOn, radio('place', 'output')) }, 'Module content root': { checked: view.toRoot, ...when(isOn, radio('place', 'root')) },
			'Production sources directory:': { value: view.main, ...when(isOn, field('main', () => view.main)) }, 'Test sources directory:': { value: view.test, ...when(isOn, field('test', () => view.test)) },
			'Run processors in a separate step before compiling java (-proc:only mode)': { checked: view.procOnly },
			'table 1': { rows: view.processors.map(name => [name]), selected: chosen.processors, scroll: true, ...named, ...when(isOn, { live: processorTable(view) }) },
			'table 2': { rows: view.options.map(one => [one.name, one.value || ' ']), selected: chosen.options, scroll: true, ...named, ...when(isOn, { live: optionTable(view) }) },
		}).concat(onPath ? [{ kind: 'tool', icon: 'folder', label: 'Browse…', top: 104, left: ctx.width - 29, size: 20, run: () => void addToPath(view) }] : []);
	};
	const placeRows = (name: 'excludes' | 'validation'): MiscRow[] => {
		const data = draft; if (!data) return recordedWith(name, {}); const list = data[name], doc = ctx.content.ownerDocument;
		return recordedWith(name, { [name === 'excludes' ? 'table 0' : 'table 1']: { rows: list.map(one => [one.path, one.isFolder ? ' ' : '']), selected: chosen[name], scroll: true, live: {
			label: labels[name], select: index => { chosen[name] = index; }, open: () => undefined, accept: ctx.accept, editCell: index => cellsOf(name, index)?.[0]?.click(),
			tools: { Add: tool => askPlace(data, name, tool), Remove: () => dropRow(name, list) },
			first: index => { const cell = gitPart(doc, 'span', 'rb-dbmisc-cell', list[index].path); cell.title = list[index].path; return cell; },
			cell: index => {
				const cell = gitPart(doc, 'span', 'rb-dbmisc-cell rb-jcp-deep'), field = gitPart(doc, 'input', 'rb-dbmisc-check'); field.type = 'checkbox'; field.checked = list[index].deep; field.setAttribute('aria-label', `Recursively: ${list[index].path}`);
				for (const type of ['click', 'dblclick']) field.addEventListener(type, event => event.stopPropagation()); field.addEventListener('change', () => { list[index].deep = field.checked; mark(name, index); ctx.update(''); }); cell.append(field); return cell;
			},
		} satisfies MiscLiveTable } });
	};

	// ----- What asks somebody
	const addProfile = async (data: BuildSettingsState) => {
		const name = await askProfileName(host, data.profiles.map(one => one.name)); if (!name || !saved || data !== draft || !isShown('processors')) return;
		data.profiles.push({ ...copy(saved.fresh), name }); at = { profile: name }; chosen.processors = chosen.options = -1; edited(treeLabel);
	};
	/** The other profiles for a module, and for one of Maven its POM. */
	const moveTo = (data: BuildSettingsState, module: BuildModule, tool: HTMLElement | undefined) => {
		const home = homeOf(data, module), move = (to: BuildProfile | undefined) => () => { for (const one of data.profiles) one.modules = one.modules.filter(name => name !== module.name); to?.modules.push(module.name); edited(treeLabel); };
		const entries: RecordedMenuEntry[] = data.profiles.filter(one => one !== home && !(module.tool && one.isDefault)).map(one => ({ title: one.name, run: move(one.isDefault ? undefined : one) })); if (module.tool && home !== module.tool) entries.push({ title: toolProfiles.maven.name, run: move(undefined) });
		openMenu(tool, 'Move to', entries);
	};
	const openMenu = (tool: HTMLElement | undefined, label: string, entries: RecordedMenuEntry[]) => { const place = (tool ?? ctx.content).getBoundingClientRect(); ctx.menu({ x: place.left, y: place.bottom }, label, entries); };
	const pick = async (isFolder: boolean, title: string): Promise<string | undefined> => { const value = await ctx.run('rocketbrain.desktop.pickPath', isFolder ? { folder: saved?.root ?? '', title } : { open: saved?.root ?? '', title }).catch(() => undefined); return typeof value === 'string' && value ? value : undefined; };
	const addToPath = async (own: BuildProfile) => { const data = draft, file = await pick(false, 'Processor Path'); if (!file || data !== draft || !isShown('processors')) return; if (!own.path.includes(file)) own.path.push(file); edited(); ctx.content.querySelector<HTMLElement>('.rb-dbmisc-field[aria-label="Processor path"]')?.focus(); };
	const addPlace = async (data: BuildSettingsState, name: 'excludes' | 'validation', isFolder: boolean) => {
		const file = await pick(isFolder, 'Select Path'); if (!file || data !== draft || !isShown(name)) return; const list = data[name], known = list.findIndex(one => one.path.toLowerCase() === file.toLowerCase());
		if (known < 0) list.push({ path: file, isFolder, deep: isFolder }); chosen[name] = known < 0 ? list.length - 1 : known; edited(labels[name]);
	};
	const askPlace = (data: BuildSettingsState, name: 'excludes' | 'validation', tool: HTMLElement | undefined) => openMenu(tool, 'Add', [{ title: 'File…', run: () => void addPlace(data, name, false) }, { title: 'Folder…', run: () => void addPlace(data, name, true) }]);

	// ----- The pages
	const ownProfile = () => draft && treeOf(draft)[treeIndex(treeOf(draft))].own;
	const valueOf = (key: string): unknown => {
		if (!key.startsWith(buildKey)) return ctx.settings.value(key); const name = key.slice(buildKey.length), own = ownProfile();
		return name === 'clear' ? draft?.clear : name === 'auto' ? draft?.auto !== false : name === 'enabled' ? own?.enabled : name === 'way' ? own?.fromClasspath ? 'classpath' : 'path' : name === 'place' ? own?.toRoot ? 'root' : 'output' : undefined;
	};
	const stage = (key: string, value: unknown) => {
		if (!key.startsWith(buildKey)) { ctx.settings.stage(key, value); return; } const data = draft, own = ownProfile(); if (!data) return;
		switch (key.slice(buildKey.length)) {
			case 'clear': data.clear = value === true; break;
			// The engine builds by itself as long as nobody has chosen, and a box that was clicked twice has chosen nothing.
			case 'auto': if (value === true && saved && saved.state.auto === undefined) delete data.auto; else data.auto = value === true; break;
			case 'patterns': data.patterns = listOf(String(value)); break;
			case 'enabled': if (own) own.enabled = value === true; break;
			case 'way': if (own) { own.fromClasspath = value === 'classpath'; redraw(); pages.processors.controls.get(key)?.focus(); } break;
			case 'place': if (own) own.toRoot = value === 'root'; break;
			case 'path': if (own) own.path = listOf(String(value)); break;
			case 'main': if (own) own.main = String(value).trim(); break;
			case 'test': if (own) own.test = String(value).trim(); break;
		}
		ctx.update('');
	};
	const rowsOf: Record<BuildPageName, () => MiscRow[]> = { compiler: compilerRows, processors: processorRows, excludes: () => placeRows('excludes'), validation: () => placeRows('validation') };
	const pageOf = (name: BuildPageName) => {
		const { path } = buildPages[name], inner = createDatabaseMiscPage({ element: (tag: keyof HTMLElementTagNameMap, className: string) => gitPart(ctx.content.ownerDocument, tag, className) }, {
			content: ctx.content, title: path.replaceAll(' > ', ' › '), className: 'rb-dbmisc-recorded rb-jcp', height: recordedSettingsPages.find(page => page.path === path)!.height, rows: rowsOf[name], value: valueOf, stage, saved: key => key.startsWith(buildKey) ? undefined : ctx.saved(key), openPage: ctx.openPage });
		return { controls: inner.controls, render() { inner.render(); const isOn = name === 'validation' ? !!draft : name === 'processors' && !!ownProfile()?.enabled; for (const text of ctx.content.querySelectorAll<HTMLElement>('.rb-jcp > .rb-dbmisc-text')) if (isOn && text.textContent !== 'Validators:') text.classList.add('rb-dbmisc-live'); for (const kind of Object.keys(chosen) as TableName[]) mark(kind, chosen[kind]); void load(); } };
	};
	const load = async () => {
		if (draft || loading) return; loading = true; const own = ++turn;
		try { const value = await ctx.run(buildSettingsCommand, { action: 'read' }); if (own !== turn) return; receive(value); redraw(); }
		catch (error) { if (own === turn && nameOf(ctx.shown())) ctx.update(`Compiler: ${buildProblem(error)}`); }
		finally { if (own === turn) loading = false; }
	};
	const pages = Object.fromEntries(buildPageNames.map(name => [name, pageOf(name)])) as Record<BuildPageName, ReturnType<typeof pageOf>>;
	return {
		/** The pages by their ids. */
		pages: Object.fromEntries(buildPageNames.map(name => [idOf(name), pages[name]])),
		/** Whether a page, or any of them, has something to apply. */
		changed(id?: string) { const name = nameOf(id); return id === undefined ? buildPageNames.some(isChanged) : !!name && isChanged(name); },
		reset(id: string) { const name = nameOf(id); if (name) reset([name]); },
		/** Build project automatically, which Tools > Actions on Save shows as well. */
		auto: { value: (): boolean | undefined => draft && draft.auto !== false, set: (on: boolean) => stage(`${buildKey}auto`, on), load },
		/** The project of the window is another one now. */
		invalidate() { if (!saved && !loading) return; turn++; loading = false; saved = draft = undefined; at = { profile: '' }; redraw(); },
		async apply(): Promise<void> {
			if (!saved || !draft) return; const own = turn, { told: _, ...state } = tidyBuild(draft), value = await ctx.run(buildSettingsCommand, { action: 'apply', token: saved.token, state }).catch(error => { throw new Error(buildProblem(error)); });
			if (own !== turn) throw new Error('The project changed.'); const before = { ...chosen }; receive(value); if (draft) { const now = ownProfile(); Object.assign(chosen, { ...before, processors: Math.min(before.processors, (now?.processors.length ?? 0) - 1), options: Math.min(before.options, (now?.options.length ?? 0) - 1) }); } redraw();
		},
	};
}
// END ROCKETBRAIN JAVA BUILD PAGES
