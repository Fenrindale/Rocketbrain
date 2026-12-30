import { createDatabaseMiscPage } from './rocketbrainDatabaseMiscPages.js';
import type { MiscLiveTable, MiscRow } from './rocketbrainDatabaseMiscPages.js';
import { gitDialog, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN JAVA COMPILER PAGE
// Settings | Build, Execution, Deployment | Compiler | Java Compiler as IntelliJ IDEA 2026.3 has it (docs/desktop-05610-java-compiler.md). What it shows is .idea/compiler.xml, which src/java/compiler-settings.js
// reads and writes: the page has a draft of it, and Apply sends the draft back with the mark of the text it was read from.
interface CompilerPart { debug: boolean; deprecation: boolean; noWarnings: boolean; parameters: string; overrides: { name: string; parameters: string }[] }
export interface CompilerSettingsState {
	compiler: string; release: boolean; level: string; levels: { name: string; level: string }[];
	javac: CompilerPart & { ownJdk: boolean }; eclipse: CompilerPart & { proceed: boolean };
}
export interface CompilerSettingsAnswer { token: string; state: CompilerSettingsState; modules: string[] }

export const javaCompilerPageId = 'recorded:Build, Execution, Deployment > Compiler > Java Compiler';
const compilerSettingsCommand = 'rocketbrain.java.compiler.settings', languageLevelChoice = 'Same as language level';
/** The versions that the lists offer, the newest first. */
export const bytecodeLevels = [...Array.from({ length: 23 }, (_, index) => String(27 - index)), '1.4', '1.3', '1.2', '1.1'];
const ecjPathName = 'Path to the ECJ compiler:', compilerNames = ['Javac', 'Eclipse', 'Groovy-Eclipse'];
const usualCompilerPart = (): CompilerPart => ({ debug: true, deprecation: true, noWarnings: false, parameters: '', overrides: [] });
const usualCompilerState = (): CompilerSettingsState => ({ compiler: 'Javac', release: true, level: '', levels: [], javac: { ownJdk: true, ...usualCompilerPart() }, eclipse: { proceed: true, ...usualCompilerPart() } });
const validCompilerAnswer = (value: unknown): value is CompilerSettingsAnswer => {
	const data = value as CompilerSettingsAnswer, named = (rows: unknown) => Array.isArray(rows) && rows.every(row => row && typeof row.name === 'string'), part = (one: CompilerPart | undefined) => !!one && typeof one.parameters === 'string' && named(one.overrides);
	return !!data && typeof data.token === 'string' && Array.isArray(data.modules) && data.modules.every(name => typeof name === 'string') && !!data.state && typeof data.state.compiler === 'string' && typeof data.state.level === 'string' && named(data.state.levels) && part(data.state.javac) && part(data.state.eclipse);
};
const compilerProblem = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^(?:\w*Error: )+/u, '');

/** Choose Module: the modules that a table has no row for yet. Ctrl and Shift choose several. */
export function chooseCompilerModules(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, names: readonly string[]): Promise<string[] | undefined> {
	return gitDialog<string[]>(host, { title: 'Choose Module', width: 380, height: 420 }, (body, frame) => {
		const doc = body.ownerDocument, list = gitPart(doc, 'div', 'rb-jcp-modules'), rows = names.map(name => gitPart(doc, 'div', 'rb-jcp-module', name)), chosen = new Set<number>(names.length ? [0] : []); let at = 0, from = 0;
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Modules'); list.setAttribute('aria-multiselectable', 'true');
		const show = () => { rows.forEach((row, index) => row.setAttribute('aria-selected', String(chosen.has(index)))); frame.accept.disabled = !chosen.size; rows[at]?.scrollIntoView?.({ block: 'nearest' }); };
		const go = (to: number, keeps: boolean, adds: boolean) => {
			if (to < 0 || to >= rows.length) return;
			if (keeps) { if (!adds) chosen.clear(); for (let index = Math.min(from, to); index <= Math.max(from, to); index++) chosen.add(index); }
			else { if (adds) { if (chosen.has(to)) chosen.delete(to); else chosen.add(to); } else { chosen.clear(); chosen.add(to); } from = to; }
			at = to; show();
		};
		rows.forEach((row, index) => {
			row.setAttribute('role', 'option');
			row.addEventListener('mousedown', event => go(index, event.shiftKey, event.ctrlKey)); row.addEventListener('dblclick', () => frame.finish([names[index]]));
		});
		list.addEventListener('keydown', event => {
			const to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : undefined;
			if (to !== undefined) { event.preventDefault(); go(to, event.shiftKey, false); }
			else if (event.key.toLowerCase() === 'a' && event.ctrlKey) { event.preventDefault(); rows.forEach((_, index) => chosen.add(index)); show(); }
		});
		list.append(...rows); if (!rows.length) list.append(gitPart(doc, 'div', 'rb-jcp-none', 'No other modules')); body.append(list); show();
		return { focus: list, read: () => [...chosen].sort((a, b) => a - b).map(index => names[index]) };
	});
}

export function createJavaCompilerPage(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, ctx: { content: HTMLElement; width: number; run(command: string, request: object): Promise<unknown>; active(): boolean; update(message?: string): void; accept(): void }) {
	let saved: CompilerSettingsAnswer | undefined, draft: CompilerSettingsState | undefined, loading = false, turn = 0;
	type TableKind = 'levels' | 'overrides';
	const chosen: Record<TableKind, number> = { levels: -1, overrides: -1 }, names: Record<TableKind, string> = { levels: 'Per-module bytecode version', overrides: 'Override compiler parameters per-module' };
	const copy = (state: CompilerSettingsState) => JSON.parse(JSON.stringify(state)) as CompilerSettingsState;
	const reset = () => { chosen.levels = chosen.overrides = -1; draft = saved && copy(saved.state); };
	const receive = (value: unknown) => { if (!validCompilerAnswer(value)) throw new Error('The compiler settings of the project did not arrive.'); saved = value; reset(); };
	const changed = () => !!saved && !!draft && JSON.stringify(draft) !== JSON.stringify(saved.state);
	const isEclipse = (state: CompilerSettingsState) => state.compiler === 'Eclipse', partIn = (state: CompilerSettingsState): CompilerPart => isEclipse(state) ? state.eclipse : state.javac;
	const listIn = (state: CompilerSettingsState, kind: TableKind) => kind === 'levels' ? state.levels : partIn(state).overrides;
	const tableOf = (kind: TableKind) => ctx.content.querySelector<HTMLElement>(`.rb-dbmisc-table[aria-label="${names[kind]}"]`);
	const redraw = (kind?: TableKind) => { if (!ctx.active()) return; page.render(); if (kind) tableOf(kind)?.focus(); };
	/** A row that is chosen by its own field is not drawn again: the list of versions would close as it opens. */
	const mark = (kind: TableKind, index: number) => {
		chosen[kind] = index; const table = tableOf(kind); if (!table) return;
		Array.from(table.querySelectorAll('.rb-dbmisc-row')).forEach((row, at) => { row.classList.toggle('rb-dbmisc-selected', at === index); row.setAttribute('aria-selected', String(at === index)); });
		const remove = table.parentElement?.querySelector<HTMLButtonElement>('.rb-dbmisc-tool[aria-label="Remove"]'); if (remove) remove.disabled = index < 0;
	};
	const add = async (kind: TableKind) => {
		const data = draft; if (!data || !saved) return;
		const there = new Set(listIn(data, kind).map(row => row.name)), found = await chooseCompilerModules(host, saved.modules.filter(name => !there.has(name)));
		if (!found?.length || data !== draft || !ctx.active()) return;
		if (kind === 'levels') { data.levels.push(...found.map(name => ({ name, level: '' }))); data.levels.sort((a, b) => a.name.localeCompare(b.name)); }
		else { const { overrides } = partIn(data); overrides.push(...found.map(name => ({ name, parameters: partIn(data).parameters }))); overrides.sort((a, b) => a.name.localeCompare(b.name)); }
		chosen[kind] = listIn(data, kind).findIndex(row => row.name === found[0]); redraw(kind); ctx.update('');
	};
	const live = (kind: TableKind, data: CompilerSettingsState): MiscLiveTable => ({
		label: names[kind], select: index => { chosen[kind] = index; }, open: index => tableOf(kind)?.querySelectorAll<HTMLElement>('.rb-jcp-cell')[index]?.focus(), accept: ctx.accept,
		editCell: index => { const field = tableOf(kind)?.querySelectorAll<HTMLElement>('.rb-jcp-cell')[index]; field?.focus(); try { (field as HTMLSelectElement | undefined)?.showPicker?.(); } catch { /* The arrows change it too. */ } },
		// The tool to remove is there from the start, and off until a row is chosen.
		tools: { Add: () => void add(kind), Remove: () => { const rows = listIn(data, kind); if (chosen[kind] < 0) return; rows.splice(chosen[kind], 1); chosen[kind] = Math.min(chosen[kind], rows.length - 1); redraw(kind); ctx.update(''); } },
		cell: index => kind === 'levels' ? levelCell(data, index) : parameterCell(data, index)
	});
	const ownKeys = (field: HTMLElement, kind: TableKind) => {
		for (const type of ['click', 'dblclick']) field.addEventListener(type, event => event.stopPropagation());
		// Enter ends the cell and not the window.
		field.addEventListener('keydown', event => { if (event.key === 'Escape' || event.key === 'Tab') return; event.stopPropagation(); if (event.key === 'Enter') { event.preventDefault(); tableOf(kind)?.focus(); } });
	};
	const levelCell = (data: CompilerSettingsState, index: number): HTMLElement => {
		const item = data.levels[index], doc = ctx.content.ownerDocument, field = gitPart(doc, 'select', 'rb-jcp-cell rb-jcp-level');
		field.setAttribute('aria-label', `Target bytecode version: ${item.name}`); const option = (level: string) => { const one = gitPart(doc, 'option', '', level || languageLevelChoice); one.value = level; field.append(one); };
		// A long table fills the list of a row when it is asked for.
		const fill = () => { if (field.children.length > 1) return; field.replaceChildren(); for (const level of ['', ...bytecodeLevels]) option(level); field.value = item.level; };
		if (data.levels.length <= 60) fill(); else { option(item.level); field.addEventListener('pointerdown', fill); }
		field.classList.toggle('rb-jcp-usual', !item.level); ownKeys(field, 'levels');
		field.addEventListener('focus', () => { fill(); mark('levels', index); }); field.addEventListener('change', () => { item.level = field.value; field.classList.toggle('rb-jcp-usual', !item.level); ctx.update(''); });
		return field;
	};
	const parameterCell = (data: CompilerSettingsState, index: number): HTMLElement => {
		const item = partIn(data).overrides[index], field = gitPart(ctx.content.ownerDocument, 'input', 'rb-jcp-cell rb-jcp-parameters'); field.type = 'text'; field.value = item.parameters; field.maxLength = 8192; field.spellcheck = false;
		field.setAttribute('aria-label', `Compilation options: ${item.name}`); ownKeys(field, 'overrides'); field.addEventListener('focus', () => mark('overrides', index)); field.addEventListener('input', () => { item.parameters = field.value; ctx.update(''); });
		return field;
	};

	const rows = (): MiscRow[] => {
		const data = draft ?? usualCompilerState(), isLive = !!draft, w = ctx.width, eclipse = isEclipse(data), part = partIn(data), set = (key: string) => isLive ? { setting: { key } } : {};
		// A list keeps the name of a version that stands in the file and in no list.
		const levelList = { key: 'level', choices: [languageLevelChoice, ...bytecodeLevels], read: () => data.level || languageLevelChoice, write: (choice: string) => choice === languageLevelChoice ? '' : choice };
		const box = (text: string, top: number, key: keyof CompilerPart): MiscRow => ({ kind: 'box', text, top, left: 20, checked: part[key] as boolean, ...set(key) });
		const table = (kind: TableKind, given: Partial<Extract<MiscRow, { kind: 'table' }>>, cells: string[][]): MiscRow => ({ kind: 'table', top: 0, columns: [], tools: ['Add', 'Remove'], rows: cells, selected: chosen[kind], scroll: true, ...isLive ? { live: live(kind, data) } : {}, ...given });
		// The names of the parameters and of what stands below them are 86 px lower where the path of another compiler comes first.
		const down = eclipse ? 86 : 0;
		return [
			{ kind: 'combo', text: 'Use compiler:', nameLeft: 0, top: -1, at: 90, width: 140, value: data.compiler, ...isLive ? { setting: { key: 'compiler', choices: compilerNames, read: () => data.compiler, write: (choice: string) => choice, unavailable: ['Groovy-Eclipse'] } } : {} },
			{ kind: 'box', text: 'Use \'--release\' option for cross-compilation (Java 9 and later)', top: 38, left: -4, checked: data.release, ...set('release') },
			{ kind: 'combo', text: 'Project bytecode version:', nameLeft: 0, top: 71, at: 161, width: 206, value: data.level || languageLevelChoice, ...isLive ? { setting: levelList } : {} },
			{ kind: 'text', text: 'Per-module bytecode version:', top: 111, left: 0 },
			table('levels', { top: 134, left: 0, width: w - 14, height: 150, columns: ['Module', 'Target bytecode version'], grid: '1fr 206px', empty: 'Every module has the version of the project', emptyTop: 213 }, data.levels.map(row => [row.name, row.level || languageLevelChoice])),
			{ kind: 'heading', text: eclipse ? 'Eclipse Options' : 'Javac Options', top: 310, width: w - 14 },
			// The Java engine compiles with its own compiler, whatever the JDK of a module has, and goes on after an error.
			...eclipse ? [box('Generate debugging info', 335, 'debug'), box('Report use of deprecated features', 364, 'deprecation'), box('Generate no warnings', 393, 'noWarnings'), { kind: 'box', text: 'Proceed on errors', top: 422, left: 20, checked: data.eclipse.proceed } as MiscRow,
				{ kind: 'text', text: ecjPathName, top: 463, left: 24 } as MiscRow, { kind: 'field', text: '', aria: 'Path to the ECJ compiler', top: 483, at: 21, width: w - 32, icons: ['folder'] } as MiscRow, { kind: 'comment', text: 'Builds use the compiler of the Java engine', top: 520, left: 24, width: w - 24 } as MiscRow]
				: [{ kind: 'box', text: 'Use compiler from module target JDK when possible', top: 335, left: 20, checked: data.javac.ownJdk } as MiscRow, box('Generate debugging info', 364, 'debug'), box('Report use of deprecated features', 393, 'deprecation'), box('Generate no warnings', 422, 'noWarnings')],
			{ kind: 'text', text: 'Additional command line parameters:', top: 463 + down, left: 24 },
			{ kind: 'field', text: '', aria: 'Additional command line parameters', top: 483 + down, at: 21, width: w - 32, value: part.parameters, ...isLive ? { setting: { key: 'parameters', read: () => part.parameters, write: (text: string) => text } } : {} },
			{ kind: 'comment', text: 'Write paths with / so they work on every system', top: 520 + down, left: 24, width: w - 24 },
			{ kind: 'text', text: 'Override compiler parameters per-module:', top: 557 + down, left: 24 },
			table('overrides', { top: 580 + down, left: 24, width: w - 38, height: 150, columns: ['Module', 'Compilation options'], split: 243, empty: 'Every module is compiled with the options above', emptyTop: 659 + down }, part.overrides.map(row => [row.name, row.parameters || ' '])),
		];
	};
	const valueOf = (key: string): unknown => !draft ? undefined : key === 'release' ? draft.release : (partIn(draft) as unknown as Record<string, unknown>)[key];
	const inner = createDatabaseMiscPage({ element: (tag: keyof HTMLElementTagNameMap, name: string) => gitPart(ctx.content.ownerDocument, tag, name) }, {
		content: ctx.content, title: 'Build, Execution, Deployment › Compiler › Java Compiler', rows, className: 'rb-dbmisc-recorded rb-jcp', height: 739, value: valueOf,
		stage: (key, value) => {
			if (!draft) return;
			if (key === 'compiler' && typeof value === 'string') { draft.compiler = value; chosen.overrides = -1; redraw(); ctx.content.querySelector<HTMLElement>('.rb-dbmisc-combo')?.focus(); }
			else if (key === 'level' && typeof value === 'string') draft.level = value; else if (key === 'release') draft.release = value === true;
			else if (key === 'parameters' && typeof value === 'string') partIn(draft).parameters = value; else if (key === 'debug' || key === 'deprecation' || key === 'noWarnings') partIn(draft)[key] = value === true;
			ctx.update('');
		}
	});
	const page = { controls: inner.controls, render: () => { inner.render(); const root = ctx.content.querySelector<HTMLElement>('.rb-jcp'); if (root && draft) {
			if (isEclipse(draft)) root.style.height = '825px';
			for (const name of root.querySelectorAll<HTMLElement>('.rb-dbmisc-text')) if (name.textContent !== ecjPathName) name.classList.add('rb-dbmisc-live');
		}
		 mark('levels', chosen.levels); mark('overrides', chosen.overrides); } };
	const load = async () => {
		if (draft || loading) return;
		loading = true; const own = ++turn;
		try { const value = await ctx.run(compilerSettingsCommand, { action: 'read' }); if (own !== turn) return; receive(value); redraw(); }
		catch (error) { if (own === turn && ctx.active()) ctx.update(`Java Compiler: ${compilerProblem(error)}`); }
		finally { if (own === turn) loading = false; }
	};
	return {
		id: javaCompilerPageId, controls: page.controls, changed, reset,
		render() { page.render(); void load(); },
		/** The project of the window is another one now. */
		invalidate() { if (!saved && !loading) return; turn++; loading = false; saved = draft = undefined; if (ctx.active()) { page.render(); void load(); } },
		async apply(): Promise<void> {
			if (!saved || !draft) return; const own = turn, value = await ctx.run(compilerSettingsCommand, { action: 'apply', token: saved.token, state: draft }).catch(error => { throw new Error(compilerProblem(error)); });
			if (own !== turn) throw new Error('The project changed.'); const { levels, overrides } = chosen; receive(value); Object.assign(chosen, { levels, overrides }); redraw();
		}
	};
}
// END ROCKETBRAIN JAVA COMPILER PAGE
