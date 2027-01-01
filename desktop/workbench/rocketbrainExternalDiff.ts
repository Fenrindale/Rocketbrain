import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import { createDatabaseMiscPage } from './rocketbrainDatabaseMiscPages.js';
import type { MiscLiveTable, MiscRow } from './rocketbrainDatabaseMiscPages.js';
import { recordedFileTypeOf, recordedFileTypes } from './rocketbrainFileTypes.js';
import type { RocketbrainFileTypeEntry } from './rocketbrainFileTypes.js';
import { createGitTree, gitChoice, gitDialog, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { recordedSettingsPages } from './rocketbrainRecordedPages.js';
import type { RecordedPageContext } from './rocketbrainRecordedPages.js';

// BEGIN ROCKETBRAIN EXTERNAL DIFF
// Settings > Tools > Diff & Merge > External Diff Tools: programs that compare or merge files in place of the comparison tab and the merge
// window. Here is what decides which of them a file goes to, the page and the window of a tool; the extension runs them
// (src/external-diff-vscode.js). Notes of the original: docs/desktop-05900-external-diff-tools.md

export type ExternalDiffKind = 'diff' | 'merge';
export interface ExternalDiffTool { name: string; kind: ExternalDiffKind; program: string; arguments: string; trustExitCode: boolean }
/** The tools of a file type. The first one is for the files of all the others, and an empty name is the window of Rocketbrain. */
export interface ExternalDiffPlace { type: string; diff: string; merge: string }
export interface ExternalDiffHost {
	/** Asked for with the first window: the workbench is not ready before. */
	dialogs(): GitDialogHost;
	readonly configuration: Pick<IConfigurationService, 'inspect'>;
	mode(): 'java' | 'database';
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
}
export const externalDiffKeys = { enabled: 'rocketbrain.externalDiff.enabled', tools: 'rocketbrain.externalDiff.tools', places: 'rocketbrain.externalDiff.associations' } as const;
const externalDiffRequest = 'rocketbrain.externalDiff.request', externalDiffPath = 'Tools > Diff & Merge > External Diff Tools', everyType = 'Default', ownWindow = 'Built-in', mostTools = 200;
const externalDiffGroups: Readonly<Record<ExternalDiffKind, { title: string; usual: string }>> = { diff: { title: 'Diff tool', usual: '%1 %2 %3' }, merge: { title: 'Merge tool', usual: '%1 %2 %3 %4' } };
const externalDiffKinds: readonly ExternalDiffKind[] = ['diff', 'merge'];

// ----- What the settings hold. The extension reads the tools the same way (src/external-diff.js).
export function readExternalDiffTools(value: unknown): ExternalDiffTool[] {
	const seen = new Set<string>(), text = (item: unknown) => typeof item === 'string' && item.length <= 32768 && !item.includes('\0') ? item : '';
	return (Array.isArray(value) ? value as Partial<ExternalDiffTool>[] : []).slice(0, mostTools).flatMap(item => {
		const name = text(item?.name).trim(), kind = item?.kind; if (!name || !kind || !externalDiffKinds.includes(kind) || seen.has(`${kind} ${name}`)) return [];
		seen.add(`${kind} ${name}`); return [{ name, kind, program: text(item.program), arguments: typeof item.arguments === 'string' ? text(item.arguments) : externalDiffGroups[kind].usual, trustExitCode: kind === 'merge' && item.trustExitCode === true }];
	});
}
export function readExternalDiffPlaces(value: unknown): ExternalDiffPlace[] {
	const text = (item: unknown) => typeof item === 'string' ? item.slice(0, 1000) : '', read = (Array.isArray(value) ? value as Partial<ExternalDiffPlace>[] : []).slice(0, mostTools).flatMap(item => text(item?.type) ? [{ type: text(item.type), diff: text(item.diff), merge: text(item.merge) }] : []);
	return [read.find(item => item.type === everyType) ?? { type: everyType, diff: '', merge: '' }, ...read.filter(item => item.type !== everyType)];
}
const writeExternalDiffTools = (tools: readonly ExternalDiffTool[]): Partial<ExternalDiffTool>[] => tools.map(({ trustExitCode, ...tool }) => ({ ...tool, ...trustExitCode && { trustExitCode } }));
const writeExternalDiffPlaces = (places: readonly ExternalDiffPlace[]): Partial<ExternalDiffPlace>[] => places.filter(place => place.type !== everyType || place.diff || place.merge).map(({ type, diff, merge }) => ({ type, ...diff && { diff }, ...merge && { merge } }));
/** The tool that a file goes to: that of its type, or else that of every type. Nothing where the window of Rocketbrain shows it. */
export function externalDiffTool(kind: ExternalDiffKind, type: string | undefined, tools: readonly ExternalDiffTool[], places: readonly ExternalDiffPlace[]): string | undefined {
	const place = type && places.find(item => item.type === type) || places[0], name = place?.[kind];
	return name && tools.some(tool => tool.kind === kind && tool.name === name) ? name : undefined;
}

// ----- A merge in another program
interface StartedMerge { id: number; trust: boolean }
/** Whether the merge is resolved. The exit code says so for a trusted tool, unless the file is still as Git left it. Else somebody says so, while the program still runs. */
async function askExternalMerge(host: ExternalDiffHost, { id, trust }: StartedMerge): Promise<boolean> {
	if (trust) { const ended = await host.run<{ code: number; isLeft: boolean }>(externalDiffRequest, { op: 'wait', id }); if (!ended || ended.code !== 0) return false; if (!ended.isLeft) return true; }
	const text = trust ? 'The program ended, but the file is still as it was. Is the conflict resolved in another window?' : 'Press Mark as Resolved when the merge is done and saved in the other program. Revert gives the file back as it was.';
	return !!await showGitConfirm(host.dialogs(), { title: 'Merge In External Tool', text, ok: 'Mark as Resolved', cancel: 'Revert' });
}

// ----- Add An External Tool and Edit An External Tool
export function showExternalDiffTool(host: ExternalDiffHost, tool: ExternalDiffTool | undefined, tools: readonly ExternalDiffTool[]): Promise<ExternalDiffTool | undefined> {
	const dialogs = host.dialogs(), document = dialogs.root.ownerDocument, next: ExternalDiffTool = tool ? { ...tool } : { name: '', kind: 'diff', program: '', arguments: externalDiffGroups.diff.usual, trustExitCode: false };
	return gitDialog<ExternalDiffTool>(dialogs, { title: tool ? 'Edit An External Tool' : 'Add An External Tool', width: 466, height: tool ? 540 : 575 }, (body, frame) => {
		body.classList.add('rb-extdiff-tool'); let isOpen = true, isTesting = false;
		const grid = gitPart(document, 'div', 'rb-external-tool-head'), row = (label: string, control: HTMLElement) => { const caption = gitPart(document, 'span', 'rb-runc-label', label); grid.append(caption, control); return caption; };
		const field = (label: string, key: 'program' | 'name' | 'arguments') => { const input = gitPart(document, 'input', 'rb-ps-input'); input.type = 'text'; input.spellcheck = false; input.maxLength = 32768; input.value = next[key]; input.setAttribute('aria-label', label); input.addEventListener('input', () => { next[key] = input.value; frame.say(); }); return input; };
		const group = gitPart(document, 'select', 'rb-dialog-input rb-extdiff-group'); group.setAttribute('aria-label', 'Tool group'); for (const kind of externalDiffKinds) { const option = gitPart(document, 'option', '', externalDiffGroups[kind].title); option.value = kind; group.append(option); } group.value = next.kind;
		if (!tool) row('Tool group', group);
		const program = field('Program path', 'program'), name = field('Tool name', 'name'), pattern = field('Argument pattern', 'arguments');
		// The name follows the program as long as nobody has written one.
		let made = ''; const follow = () => { if (name.value !== made) return; const file = program.value.trim().replace(/^"|"$/g, '').split(/[\\/]/).at(-1) ?? ''; made = file.charAt(0).toUpperCase() + file.slice(1); next.name = name.value = made; };
		if (!tool) program.addEventListener('input', follow);
		const place = gitPart(document, 'div', 'rb-runc-field'), browse = gitPart(document, 'button', 'rb-ps-tool rb-runc-field-icon'), icons = gitPart(document, 'span', 'rb-runc-field-icons'); browse.type = 'button'; browse.title = 'Browse…'; browse.setAttribute('aria-label', 'Browse…'); browse.append(gitPart(document, 'span', 'codicon codicon-folder')); icons.append(browse); place.append(program, icons); place.style.setProperty('--rb-runc-icons', '1');
		browse.addEventListener('click', () => void host.run<string>('rocketbrain.desktop.pickPath', { open: program.value, title: 'Program path' }).then(value => { if (value && isOpen) { program.value = value; program.dispatchEvent(new (document.defaultView!.Event)('input')); program.focus(); } }));
		row('Program path', place); row('Tool name', name); row('Argument pattern', pattern);
		const trust = gitChoice(document, 'checkbox', 'Trust process exit code', next.trustExitCode); trust.input.addEventListener('change', () => { next.trustExitCode = trust.input.checked; });
		const about = gitPart(document, 'div', 'rb-runc-hint rb-extdiff-about'), tests = gitPart(document, 'div', 'rb-extdiff-tests'), output = gitPart(document, 'pre', 'rb-extdiff-output'); output.tabIndex = 0; output.setAttribute('aria-label', 'Output'); output.setAttribute('role', 'log');
		const test = async (shape: 'diff' | 'three' | 'merge') => {
			if (isTesting) return; isTesting = true; for (const button of tests.children) (button as HTMLButtonElement).disabled = true; output.textContent = ''; frame.say();
			try {
				const answer = await host.run<{ output: string; id?: number; trust?: boolean }>(externalDiffRequest, { op: 'test', shape, tool: { ...next } }); if (!answer) return; output.textContent = answer.output;
				if (answer.id === undefined) return; const { id } = answer; let isResolved = false, told: { text: string; output: string } | undefined;
				try { isResolved = await askExternalMerge(host, { id, trust: answer.trust === true }); told = await host.run(externalDiffRequest, { op: 'tested', id }); } finally { await host.run(externalDiffRequest, { op: 'end', id, revert: false }); }
				if (told) output.textContent = told.output; if (isOpen) await showGitConfirm(dialogs, { title: 'Test Complete', text: isResolved ? `The merge is resolved. The file holds:\n${told?.text ?? ''}` : 'The merge was not resolved.', ok: 'OK', cancel: 'Close' });
			} catch (error) { if (isOpen) frame.say(error instanceof Error ? error.message : String(error)); }
			finally { isTesting = false; for (const button of tests.children) (button as HTMLButtonElement).disabled = false; }
		};
		const shaped = () => {
			trust.row.hidden = next.kind !== 'merge'; const button = (label: string, shape: 'diff' | 'three' | 'merge') => { const made = gitPart(document, 'button', 'rb-dialog-button', label); made.type = 'button'; made.addEventListener('click', () => void test(shape)); return made; };
			tests.replaceChildren(...next.kind === 'diff' ? [button('Test Diff', 'diff'), button('Test Three-Side Diff', 'three')] : [button('Test Merge', 'merge')]);
			about.replaceChildren('What each program wants, and in which order, differs. These stand for the files:', ...[['%1', 'left (local changes)'], ['%2', 'right (what comes from the other side)'], ['%3', 'base (the version both come from)'], ...next.kind === 'merge' ? [['%4', 'output (the result of the merge)']] : []].map(([mark, text]) => { const line = gitPart(document, 'div'); line.append(gitPart(document, 'b', '', mark), ` - ${text}`); return line; }));
		};
		group.addEventListener('change', () => { const had = externalDiffGroups[next.kind].usual; next.kind = group.value as ExternalDiffKind; if (next.arguments === had) next.arguments = pattern.value = externalDiffGroups[next.kind].usual; shaped(); frame.say(); });
		shaped(); body.append(grid, trust.row, about, tests, output);
		return { focus: tool ? program : group, leave: async () => { isOpen = false; return true; }, read: () => {
			const wrong = (input: HTMLInputElement, text: string) => { frame.say(text); input.focus(); return undefined; }, own = next.name.trim();
			if (!next.program.trim()) return wrong(program, 'Choose the program.'); if (!own) return wrong(name, 'Enter a name for the tool.');
			if (own === ownWindow || tools.some(item => item.kind === next.kind && item.name === own && item.name !== tool?.name)) return wrong(name, own === ownWindow ? `${ownWindow} is the name of Rocketbrain's own window.` : `There is another ${externalDiffGroups[next.kind].title.toLowerCase()} ${own}.`);
			isOpen = false; return { ...next, name: own, program: next.program.trim() };
		} };
	});
}

// ----- The page
export function createExternalDiffPage(host: ExternalDiffHost, ctx: { content: HTMLElement; settings: RecordedPageContext; saved(key: string): unknown; openPage(path: string): void }) {
	// The groups are closed when the page is opened, as in the original.
	const document = ctx.content.ownerDocument, closed = new Set<string>(externalDiffKinds), recorded = recordedSettingsPages.find(page => page.path === externalDiffPath)!, placesLabel = 'Tools of file types';
	let chosenTool: string | undefined, chosenPlace = -1;
	const { settings } = ctx, tools = () => readExternalDiffTools(settings.value(externalDiffKeys.tools)), places = () => readExternalDiffPlaces(settings.value(externalDiffKeys.places)), isOn = () => settings.value(externalDiffKeys.enabled) === true;
	const stageTools = (next: readonly ExternalDiffTool[]) => settings.stage(externalDiffKeys.tools, writeExternalDiffTools(next)), stagePlaces = (next: readonly ExternalDiffPlace[]) => settings.stage(externalDiffKeys.places, writeExternalDiffPlaces(next));
	const keyOf = (tool: ExternalDiffTool) => `${tool.kind} ${tool.name}`, types = () => [...new Set(recordedFileTypes[host.mode()].map(([name]) => name))].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
	const redraw = (label: string) => { settings.redraw(); ctx.content.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus(); };

	/** The tools in their two groups. A group is there as soon as it has a tool. */
	const toolTree = (width: number, height: number): HTMLElement => {
		const usable = isOn(), list = tools(), node = gitPart(document, 'div', `rb-dbmisc-frame rb-extdiff-tools${usable ? '' : ' rb-extdiff-off'}`), bar = gitPart(document, 'div', 'rb-dbmisc-tools'); node.style.width = `${width}px`; node.style.height = `${height}px`; bar.setAttribute('role', 'toolbar');
		const button = (label: string, icon: string, run: () => void) => { const item = gitPart(document, 'button', `rb-dbmisc-tool codicon codicon-${icon}`); item.type = 'button'; item.title = label; item.setAttribute('aria-label', label); item.addEventListener('click', run); bar.append(item); return item; };
		const chosen = () => list.find(tool => keyOf(tool) === tree.picked()[0]?.key);
		const add = async () => { if (!usable) return; const made = await showExternalDiffTool(host, undefined, list); if (!made) return; closed.delete(made.kind); chosenTool = keyOf(made); stageTools([...list, made]); redraw('External diff tools'); };
		const change = async () => {
			const tool = chosen(); if (!tool || !usable) return; const made = await showExternalDiffTool(host, tool, list); if (!made) return;
			// The file types go on with the tool under its new name.
			if (made.name !== tool.name) stagePlaces(places().map(place => place[tool.kind] === tool.name ? { ...place, [tool.kind]: made.name } : place)); chosenTool = keyOf(made); stageTools(list.map(item => item === tool ? made : item)); redraw('External diff tools');
		};
		const remove = async () => {
			const tool = chosen(); if (!tool || !usable) return;
			if (places().some(place => place[tool.kind] === tool.name)) { await showGitConfirm(host.dialogs(), { title: 'Unable to Delete Selected Tool', text: `${tool.name} is the tool of a file type. Choose another one in the table below first.`, ok: 'OK', cancel: 'Close', mark: 'warning' }); return; }
			chosenTool = undefined; stageTools(list.filter(item => item !== tool)); redraw('External diff tools');
		};
		const adding = button('Add', 'add', () => void add()), removing = button('Remove', 'remove', () => void remove()), editing = button('Edit', 'edit', () => void change()); adding.disabled = !usable;
		const tree = createGitTree(document, { label: 'External diff tools', closed, empty: 'Nothing to show', open: () => void change(), select: () => { const tool = chosen(); if (tool) chosenTool = keyOf(tool); removing.disabled = editing.disabled = !usable || !tool; },
			key: event => { const run = event.altKey && event.key === 'Insert' ? add : (event.altKey || !event.ctrlKey) && event.key === 'Delete' ? remove : undefined; if (run) void run(); return !!run; } });
		tree.show(externalDiffKinds.flatMap(kind => { const own = list.filter(tool => tool.kind === kind); return own.length ? [{ key: kind, text: externalDiffGroups[kind].title, rows: own.map(tool => ({ key: keyOf(tool), text: tool.name })) }] : []; }));
		tree.choose(chosenTool && list.some(tool => keyOf(tool) === chosenTool) ? [chosenTool] : []); if (!usable) { tree.node.tabIndex = -1; tree.node.setAttribute('aria-disabled', 'true'); } node.append(bar, tree.node); return node;
	};

	/** A cell that is a list, as each of the table is. */
	const list = (label: string, value: string, options: readonly { value: string; text: string }[], change: (value: string) => void, index: number): HTMLElement => {
		const select = gitPart(document, 'select', 'rb-jcp-cell rb-jcp-level'); select.setAttribute('aria-label', label); for (const { value, text } of options) { const option = gitPart(document, 'option', '', text); option.value = value; select.append(option); } select.value = value; select.disabled = !isOn();
		// The row is marked without being drawn again, or the list would close.
		for (const type of ['click', 'dblclick', 'keydown']) select.addEventListener(type, event => { if (!(event instanceof (document.defaultView!.KeyboardEvent)) || !['Escape', 'Tab'].includes(event.key)) event.stopPropagation(); }); select.addEventListener('focus', () => mark(index)); select.addEventListener('change', () => change(select.value)); return select;
	};
	const mark = (index: number) => {
		chosenPlace = index; const table = ctx.content.querySelector<HTMLElement>(`.rb-dbmisc-table[aria-label="${placesLabel}"]`); if (!table) return;
		Array.from(table.querySelectorAll('.rb-dbmisc-row')).forEach((row, at) => { row.classList.toggle('rb-dbmisc-selected', at === index); row.setAttribute('aria-selected', String(at === index)); });
		const remove = table.parentElement?.querySelector<HTMLButtonElement>('.rb-dbmisc-tool[aria-label="Remove"]'); if (remove) remove.disabled = !isOn() || index < 1;
	};
	const placeTable = (): Partial<Extract<MiscRow, { kind: 'table' }>> => {
		const rows = places(), all = tools(), change = (index: number, part: Partial<ExternalDiffPlace>) => stagePlaces(places().map((place, at) => at === index ? { ...place, ...part } : place)); if (chosenPlace >= rows.length) chosenPlace = rows.length - 1;
		const nameOf = (kind: ExternalDiffKind, name: string) => name && all.some(tool => tool.kind === kind && tool.name === name) ? name : '', cells = rows.map(place => [place.type, nameOf('diff', place.diff) || ownWindow, nameOf('merge', place.merge) || ownWindow]);
		const choice = (kind: ExternalDiffKind, index: number) => list(`${externalDiffGroups[kind].title} of ${rows[index].type}`, nameOf(kind, rows[index][kind]), [{ value: '', text: ownWindow }, ...all.filter(tool => tool.kind === kind).map(({ name }) => ({ value: name, text: name }))], value => change(index, { [kind]: value }), index);
		if (!isOn()) return { rows: cells };
		return { rows: cells, scroll: true, selected: chosenPlace, live: { label: placesLabel, select: index => { chosenPlace = index; }, open: () => undefined,
			first: index => {
				if (!index) return gitPart(document, 'span', 'rb-dbmisc-cell rb-extdiff-every', everyType); const used = new Set(rows.map(place => place.type)), own = rows[index].type, offered = types(); if (!offered.includes(own)) offered.unshift(own);
				return list(`File type ${own}`, own, offered.filter(type => type === own || !used.has(type)).map(type => ({ value: type, text: type })), value => { change(index, { type: value }); settings.redraw(); }, index);
			},
			cell: (index, column) => choice(column === 1 ? 'diff' : 'merge', index),
			// A tool that is chosen in a list does not draw the rows again, so they are read anew.
			tools: { Add: () => { const now = places(), used = new Set(now.map(place => place.type)), type = types().find(name => !used.has(name)); if (!type) return; chosenPlace = now.length; stagePlaces([...now, { type, diff: '', merge: '' }]); redraw(placesLabel); },
				Remove: () => { if (chosenPlace < 1) return; const index = chosenPlace, now = places(); chosenPlace = Math.min(index, now.length - 2); stagePlaces(now.filter((_, at) => at !== index)); redraw(placesLabel); } },
		} satisfies MiscLiveTable };
	};
	const rows = (): MiscRow[] => recorded.rows(host.mode() === 'java' ? 611 : 625, settings).map((row): MiscRow => row.kind !== 'table' ? row : row.columns.length ? { ...row, ...placeTable() } : { kind: 'own', top: row.top, left: row.left ?? 24, width: row.width, height: row.height, make: () => toolTree(row.width!, row.height!) });
	const page = createDatabaseMiscPage({ element: (tag: keyof HTMLElementTagNameMap, className: string) => gitPart(document, tag, className) }, { content: ctx.content, title: externalDiffPath.replaceAll(' > ', ' › '), className: 'rb-dbmisc-recorded rb-extdiff', height: recorded.height, rows, value: settings.value, stage: settings.stage, saved: ctx.saved, openPage: ctx.openPage });
	return { id: `recorded:${externalDiffPath}`, controls: page.controls, render() { page.render(); if (isOn()) for (const text of ctx.content.querySelectorAll<HTMLElement>('.rb-extdiff > :is(.rb-dbmisc-text, .rb-dbmisc-note)')) text.classList.add('rb-dbmisc-live'); mark(chosenPlace); } };
}

// ----- What goes to a program
const externalDiffSides = new Set(['file', 'git', 'untitled', 'clipboardCompare', 'rocketbrain-no-revision', 'rocketbrain-shelf', 'rocketbrain-patched', 'rocketbrain-java-test-result-diff', 'rocketbrain-debug-text']);
type DiffSide = { scheme?: string; path?: string } | undefined;
export function connectExternalDiff(host: ExternalDiffHost) {
	const { configuration } = host, read = (key: string) => configuration.inspect<unknown>(key)?.userValue, isWanted = () => read(externalDiffKeys.enabled) === true;
	const toolFor = async (kind: ExternalDiffKind, name: string): Promise<string | undefined> => {
		if (!isWanted()) return undefined; const tools = readExternalDiffTools(read(externalDiffKeys.tools)), places = readExternalDiffPlaces(read(externalDiffKeys.places)); if (!tools.length) return undefined;
		// Only a table with file types needs to know what the File Types page says.
		const entries = places.length > 1 ? (await host.run<{ entries?: RocketbrainFileTypeEntry[] }>('rocketbrain.project.fileTypesState').catch(() => undefined))?.entries : undefined;
		return externalDiffTool(kind, places.length > 1 ? recordedFileTypeOf(name, host.mode(), entries ?? []) : undefined, tools, places);
	};
	const commands = [
		// The extension asks which of several chosen files go to a program: it starts one for each.
		CommandsRegistry.registerCommand('rocketbrain.desktop.externalDiffTool', (_, kind: unknown, name: unknown) => (kind === 'diff' || kind === 'merge') && typeof name === 'string' ? toolFor(kind, name) : undefined),
		/** A merge in a program instead of the merge window: whether it is resolved, or nothing when the merge window is to show it. */
		CommandsRegistry.registerCommand('rocketbrain.desktop.externalMerge', async (_, request: { path: string; files(): Promise<{ files: string[]; folder: string }> }): Promise<boolean | undefined> => {
			const tool = await toolFor('merge', request.path); if (!tool) return undefined;
			const started = await host.run<StartedMerge>(externalDiffRequest, { op: 'merge', tool, ...await request.files() }); if (!started) return undefined;
			let isResolved = false; try { isResolved = await askExternalMerge(host, started); } finally { await host.run(externalDiffRequest, { op: 'end', id: started.id, revert: !isResolved }); } return isResolved;
		}),
	];
	// Every comparison that a command of Code OSS or of Rocketbrain opens in a tab comes through this one. What Rocketbrain shows for a review of its own,
	// such as the preview of a refactoring, stays in its tab.
	const diffCommand = '_workbench.diff', own = CommandsRegistry.getCommand?.(diffCommand);
	if (own) commands.push(CommandsRegistry.registerCommand(diffCommand, async (accessor, left: DiffSide, right: DiffSide, ...rest: unknown[]) => {
		const instantiation = accessor.get(IInstantiationService), isOutside = isWanted() && [left, right].every(side => side?.scheme && externalDiffSides.has(side.scheme));
		const tool = isOutside ? await toolFor('diff', right?.path || left?.path || '') : undefined;
		if (tool && await host.run<boolean>(externalDiffRequest, { op: 'diff', tool, left, right })) return;
		return instantiation.invokeFunction(own.handler, left, right, ...rest);
	}));
	return { toolFor, dispose() { for (const item of commands) item.dispose(); } };
}
// END ROCKETBRAIN EXTERNAL DIFF
