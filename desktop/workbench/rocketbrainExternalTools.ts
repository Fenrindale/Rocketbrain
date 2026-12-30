import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget } from '../../platform/configuration/common/configuration.js';
import type { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ContextKeyExpr } from '../../platform/contextkey/common/contextkey.js';
import { createGitTree, gitChoice, gitDialog, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { expandRunField, showRunMacros } from './rocketbrainRunConfigurations.js';
import type { RunConfigurationsHost, RunMacro } from './rocketbrainRunConfigurations.js';
import { nameExternalTools } from './rocketbrainTitlebarMenu.js';

// BEGIN ROCKETBRAIN EXTERNAL TOOLS
// Settings > Tools > External Tools: programs of one's own in groups. Each is an action with a row in the menus; the extension runs it
// (src/java/external-tools-vscode.js). Notes of the original: docs/desktop-05500-external-tools.md

export interface ExternalTool {
	id: string; name: string; group: string; description: string; program: string; arguments: string; workingDirectory: string; filters: string[];
	enabled: boolean; synchronize: boolean; console: boolean; stdout: boolean; stderr: boolean;
}
export interface ExternalToolGroup { name: string; tools: ExternalTool[] }
export interface ExternalToolsHost {
	/** Asked for with the first window: the workbench is not ready before. */
	dialogs(): GitDialogHost;
	readonly configuration: Pick<IConfigurationService, 'inspect' | 'updateValue' | 'onDidChangeConfiguration'>;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	/** The main menu reads its rows again. */
	changed(): void;
}
export const externalToolsKey = 'rocketbrain.externalTools';
const usualGroup = 'External Tools', runCommand = 'rocketbrain.externalTools.run', limits = { tools: 500, filters: 50, text: 32768 };
export const externalToolCommand = (id: string): string => `externalTool.${id}`;
/** How a run configuration names a tool in its file. */
export const externalToolAction = (tool: Pick<ExternalTool, 'group' | 'name'>): string => `Tool_${tool.group}_${tool.name}`;

// ----- What the setting holds. The extension reads it the same way (src/java/external-tools.js).
export function readExternalTools(value: unknown): ExternalTool[] {
	const ids = new Set<string>(), text = (item: unknown) => typeof item === 'string' && item.length <= limits.text && !item.includes('\0') ? item : '', flag = (item: unknown, usual: boolean) => typeof item === 'boolean' ? item : usual;
	return (Array.isArray(value) ? value as Partial<ExternalTool>[] : []).slice(0, limits.tools).flatMap(item => {
		const name = text(item?.name).trim(); if (!name || typeof item.id !== 'string' || !/^[a-z0-9]{4,40}$/.test(item.id) || ids.has(item.id)) return [];
		ids.add(item.id);
		return [{ id: item.id, name, group: text(item.group).trim() || usualGroup, description: text(item.description), program: text(item.program), arguments: text(item.arguments), workingDirectory: text(item.workingDirectory),
			filters: (Array.isArray(item.filters) ? item.filters : []).slice(0, limits.filters).map(text).filter(Boolean), enabled: flag(item.enabled, true), synchronize: flag(item.synchronize, true), console: flag(item.console, true), stdout: flag(item.stdout, false), stderr: flag(item.stderr, false) }];
	});
}
/** The groups in their order, each with its tools. */
export function externalToolGroups(tools: readonly ExternalTool[]): ExternalToolGroup[] {
	const groups = new Map<string, ExternalTool[]>();
	for (const tool of tools) { const own = groups.get(tool.group); if (own) own.push(tool); else groups.set(tool.group, [tool]); }
	return [...groups].map(([name, own]) => ({ name, tools: own }));
}
/** What goes into the settings: group by group, without the values that are the usual ones. */
export const writeExternalTools = (tools: readonly ExternalTool[]): Partial<ExternalTool>[] => externalToolGroups(tools).flatMap(group => group.tools).map(tool => ({ id: tool.id, name: tool.name, group: tool.group, program: tool.program,
	...tool.description && { description: tool.description }, ...tool.arguments && { arguments: tool.arguments }, ...tool.workingDirectory && { workingDirectory: tool.workingDirectory }, ...tool.filters.length && { filters: tool.filters },
	...!tool.enabled && { enabled: false }, ...!tool.synchronize && { synchronize: false }, ...!tool.console && { console: false }, ...tool.stdout && { stdout: true }, ...tool.stderr && { stderr: true } }));
/** One place up or down: a tool in its group, a group with its tools. Undefined where there is no such place. */
export function movedExternalTools(tools: readonly ExternalTool[], row: { group?: string; id?: string }, by: 1 | -1): ExternalTool[] | undefined {
	const groups = externalToolGroups(tools), swap = <T>(list: T[], at: number) => { if (at < 0 || !(at + by in list)) return false; [list[at], list[at + by]] = [list[at + by], list[at]]; return true; };
	const isMoved = row.id === undefined ? swap(groups, groups.findIndex(group => group.name === row.group)) : groups.some(group => swap(group.tools, group.tools.findIndex(tool => tool.id === row.id)));
	return isMoved ? groups.flatMap(group => group.tools) : undefined;
}
/** A tool in its own place, or at the end of its group when it is new there. */
export function placedExternalTool(tools: readonly ExternalTool[], tool: ExternalTool): ExternalTool[] {
	return tools.some(item => item.id === tool.id && item.group === tool.group) ? tools.map(item => item.id === tool.id ? tool : item) : [...tools.filter(item => item.id !== tool.id), tool];
}
const newId = (tools: readonly ExternalTool[]): string => { for (;;) { const id = Math.random().toString(36).slice(2, 12); if (id.length > 5 && !tools.some(tool => tool.id === id)) return id; } };

// The windows that this shares with Run/Debug Configurations make their parts through their host.
const runDialogs = (dialogs: GitDialogHost): RunConfigurationsHost => ({ root: dialogs.root, element: (tag, className) => gitPart(dialogs.root.ownerDocument, tag, className),
	get closeDialog() { return dialogs.closeDialog; }, set closeDialog(close) { dialogs.closeDialog = close; } });

// ----- Create Tool, Edit Tool and Copy Tool
export function showExternalTool(host: ExternalToolsHost, title: string, tool: ExternalTool, groups: readonly string[]): Promise<ExternalTool | undefined> {
	const dialogs = host.dialogs(), document = dialogs.root.ownerDocument, next = { ...tool, filters: [...tool.filters] };
	return gitDialog<ExternalTool>(dialogs, { title, width: 660, help: true }, (body, frame) => {
		const button = (label: string, icon: string, run: () => void) => {
			const item = gitPart(document, 'button', 'rb-ps-tool rb-runc-field-icon'); item.type = 'button'; item.title = label; item.setAttribute('aria-label', label); item.append(gitPart(document, 'span', `codicon codicon-${icon}`)); item.addEventListener('click', run); return item;
		};
		const put = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new (document.defaultView!.Event)('input')); input.focus(); };
		const field = (label: string, key: 'name' | 'group' | 'description' | 'program' | 'arguments' | 'workingDirectory', icons: (input: HTMLInputElement) => HTMLElement[] = () => []) => {
			const box = gitPart(document, 'div', 'rb-runc-field'), input = gitPart(document, 'input', 'rb-ps-input'), signs = icons(input); box.dataset.key = key;
			input.type = 'text'; input.value = next[key]; input.spellcheck = false; input.maxLength = limits.text; input.setAttribute('aria-label', label); input.addEventListener('input', () => { next[key] = input.value; });
			box.append(input); if (signs.length) { const end = gitPart(document, 'span', 'rb-runc-field-icons'); end.append(...signs); box.append(end); box.style.setProperty('--rb-runc-icons', String(signs.length)); }
			return { box, input, row: [gitPart(document, 'span', 'rb-runc-label', `${label}:`), box] };
		};
		// The macro goes to where the caret was in the field.
		const macros = (input: HTMLInputElement) => button('Insert Macros', 'add', () => void showRunMacros(runDialogs(dialogs), () => host.run<RunMacro[]>('rocketbrain.externalTools.macros').then(found => found ?? [])).then(value => {
			if (!value) return; const from = input.selectionStart ?? input.value.length, to = input.selectionEnd ?? from; put(input, input.value.slice(0, from) + value + input.value.slice(to)); input.setSelectionRange(from + value.length, from + value.length);
		}));
		const browse = (label: string, isFolder: boolean) => (input: HTMLInputElement) => button('Browse…', 'folder', () => void host.run<string>('rocketbrain.desktop.pickPath', isFolder ? { folder: input.value || true, title: label } : { open: input.value, title: label }).then(value => { if (value) put(input, value); }));

		const name = field('Name', 'name'), group = field('Group', 'group', input => [button('Groups', 'chevron-down', () => openGroups(input))]), about = field('Description', 'description');
		const openGroups = (input: HTMLInputElement) => { const box = group.box.getBoundingClientRect(); dialogs.menu({ x: box.left, y: box.bottom + 2 }, 'Groups', [...new Set([...groups, usualGroup])].map(title => ({ title, run: () => put(input, title) }))); };
		group.input.setAttribute('role', 'combobox'); group.input.setAttribute('aria-haspopup', 'menu'); group.input.addEventListener('keydown', event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); openGroups(group.input); } });
		const head = gitPart(document, 'div', 'rb-external-tool-head'), names = gitPart(document, 'div', 'rb-external-tool-names'); names.append(name.box, ...group.row); head.append(name.row[0], names, ...about.row);

		const section = (title: string) => { const line = gitPart(document, 'div', 'rb-runc-section-head'); line.append(gitPart(document, 'span', 'rb-runc-section-title', title), gitPart(document, 'span', 'rb-runc-section-line')); return line; };
		const settings = gitPart(document, 'div', 'rb-external-tool-settings');
		settings.append(...field('Program', 'program', input => [macros(input), browse('Program', false)(input)]).row, ...field('Arguments', 'arguments', input => [macros(input), button('Expand', 'screen-full', () => expandRunField(runDialogs(dialogs), input))]).row,
			...field('Working directory', 'workingDirectory', input => [macros(input), browse('Working directory', true)(input)]).row);

		const more = gitPart(document, 'button', 'rb-external-tool-more'), sign = gitPart(document, 'span', 'codicon codicon-chevron-right'), options = gitPart(document, 'div', 'rb-external-tool-options');
		more.type = 'button'; more.append(sign, gitPart(document, 'span', '', 'Advanced Options'), gitPart(document, 'span', 'rb-runc-section-line')); more.setAttribute('aria-expanded', 'false'); options.hidden = true;
		more.addEventListener('click', () => { options.hidden = !options.hidden; sign.className = `codicon codicon-chevron-${options.hidden ? 'right' : 'down'}`; more.setAttribute('aria-expanded', String(!options.hidden)); });
		const choice = (label: string, key: 'synchronize' | 'console' | 'stdout' | 'stderr') => { const made = gitChoice(document, 'checkbox', label, next[key]); made.input.addEventListener('change', () => { next[key] = made.input.checked; show(); }); return made; };
		const files = choice('Synchronize files after execution', 'synchronize'), console = choice('Open console for tool output', 'console'), out = choice('Make console active on message in stdout', 'stdout'), err = choice('Make console active on message in stderr', 'stderr');
		out.row.classList.add('rb-external-tool-under'); err.row.classList.add('rb-external-tool-under');
		const show = () => { out.input.disabled = err.input.disabled = !next.console; };
		const caption = gitPart(document, 'label', 'rb-external-tool-filters', 'Output filters:'), filters = gitPart(document, 'textarea', 'rb-ps-input'); filters.rows = 3; filters.spellcheck = false; filters.wrap = 'off'; filters.value = next.filters.join('\n'); filters.setAttribute('aria-label', 'Output filters');
		filters.addEventListener('input', () => { next.filters = filters.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, limits.filters); frame.say(); });
		caption.append(filters); options.append(files.row, console.row, out.row, err.row, caption, gitPart(document, 'div', 'rb-runc-hint', 'One regular expression a line. $FILE_PATH$, $LINE$ and $COLUMN$ stand for the parts that make a link.'));
		body.classList.add('rb-external-tool'); body.append(head, section('Tool Settings'), settings, more, options); show();

		// The name is asked for when OK is pressed without one.
		const mark = (isWrong: boolean) => { name.box.classList.toggle('rb-runc-wrong', isWrong); frame.accept.disabled = isWrong; frame.say(isWrong ? 'Enter a name for the tool.' : undefined); };
		name.input.addEventListener('input', () => mark(!name.input.value.trim()));
		return { focus: name.input, read: () => {
			if (!next.name.trim()) { mark(true); name.input.focus(); return undefined; }
			const wrong = next.filters.find(filter => { try { new RegExp(filter.replace(/\$(?:FILE_PATH|LINE|COLUMN)\$/g, 'x')); return false; } catch { return true; } });
			if (wrong) { if (options.hidden) more.click(); frame.say(`This output filter is no regular expression: ${wrong}`); filters.focus(); return undefined; }
			return { ...next, name: next.name.trim(), group: next.group.trim() || usualGroup };
		} };
	});
}

// ----- The tree of the groups and their tools with its toolbar, on the page and in the window over Run/Debug Configurations
interface ToolsState { tools: ExternalTool[]; key?: string; readonly closed: Set<string> }
type ToolsRow = { group: string; id?: string };
export function createExternalTools(host: ExternalToolsHost, state: ToolsState, options: { usable: boolean; changed(): void; chosen?(tool: ExternalTool | undefined): void }) {
	const dialogs = host.dialogs(), document = dialogs.root.ownerDocument, node = gitPart(document, 'div', 'rb-external-tools'), bar = gitPart(document, 'div', 'rb-settings-list-tools'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'External Tools');
	const button = (label: string, icon: string, run: () => void) => { const item = gitPart(document, 'button', `rb-file-colors-tool codicon codicon-${icon}`); item.type = 'button'; item.title = label; item.setAttribute('aria-label', label); item.addEventListener('click', run); bar.append(item); return item; };
	const row = () => tree.picked()[0]?.data as ToolsRow | undefined, chosen = () => { const id = row()?.id; return id === undefined ? undefined : state.tools.find(tool => tool.id === id); };
	const moved = (by: 1 | -1) => { const at = row(); return at && movedExternalTools(state.tools, at.id === undefined ? { group: at.group } : { id: at.id }, by); };
	const keyOf = (at: ToolsRow) => at.id === undefined ? `group:${at.group}` : `tool:${at.id}`;

	const draw = (key?: string) => {
		tree.checked.clear();
		tree.show(externalToolGroups(state.tools).map(({ name, tools }): GitTreeRow => {
			const on = tools.filter(tool => tool.enabled); if (on.length === tools.length) tree.checked.add(`group:${name}`); for (const tool of on) tree.checked.add(`tool:${tool.id}`);
			return { key: `group:${name}`, text: name, isMixed: on.length > 0 && on.length < tools.length, data: { group: name }, rows: tools.map(tool => ({ key: `tool:${tool.id}`, text: tool.name, data: { group: name, id: tool.id } })) };
		}));
		tree.choose(key ? [key] : []);
	};
	const put = (tools: ExternalTool[], key?: string) => { state.tools = tools; draw(key); options.changed(); };
	const change = async (title: string, tool: ExternalTool) => {
		const answer = await showExternalTool(host, title, tool, externalToolGroups(state.tools).map(group => group.name)); if (!answer) return;
		state.closed.delete(`group:${answer.group}`); put(placedExternalTool(state.tools, answer), `tool:${answer.id}`);
	};
	const add = () => { if (options.usable) void change('Create Tool', { id: newId(state.tools), name: '', group: row()?.group ?? usualGroup, description: '', program: '', arguments: '', workingDirectory: '', filters: [], enabled: true, synchronize: true, console: true, stdout: false, stderr: false }); };
	const edit = () => { const tool = chosen(); if (tool && options.usable) void change('Edit Tool', tool); };
	const copy = () => { const tool = chosen(); if (tool && options.usable) void change('Copy Tool', { ...tool, id: newId(state.tools) }); };
	const remove = async () => {
		const at = row(); if (!at || !options.usable) return; const count = state.tools.filter(tool => tool.group === at.group).length;
		const text = at.id !== undefined ? `Remove the tool '${chosen()?.name}'?` : `Remove the group '${at.group}' with ${count === 1 ? 'its tool' : `its ${count} tools`}?`;
		if (await showGitConfirm(dialogs, { title: 'Delete Tool', text, ok: 'Yes', cancel: 'No' })) put(state.tools.filter(tool => at.id !== undefined ? tool.id !== at.id : tool.group !== at.group));
	};
	const move = (by: 1 | -1) => { const at = row(), tools = options.usable ? moved(by) : undefined; if (at && tools) put(tools, keyOf(at)); };
	const addTool = button('Add', 'add', add), removeTool = button('Remove', 'remove', () => void remove()), editTool = button('Edit', 'edit', edit), up = button('Up', 'arrow-up', () => move(-1)), down = button('Down', 'arrow-down', () => move(1)), copyTool = button('Copy', 'copy', copy);
	const tree = createGitTree(document, { label: 'External Tools', checks: true, closed: state.closed, empty: 'No external tools configured', open: edit,
		select: () => {
			const at = row(), tool = chosen(), can = options.usable; state.key = at && keyOf(at); addTool.disabled = !can; removeTool.disabled = !can || !at; editTool.disabled = copyTool.disabled = !can || !tool; up.disabled = !can || !moved(-1); down.disabled = !can || !moved(1); options.chosen?.(tool);
		},
		// The box of a group turns all of its tools on, or all of them off when they are on.
		check: at => {
			const { group, id } = at!.data as ToolsRow, isOn = tree.checked.has(at!.key); if (!options.usable) { draw(state.key); return; }
			put(state.tools.map(tool => (id === undefined ? tool.group === group : tool.id === id) ? { ...tool, enabled: isOn } : tool), state.key);
		},
		key: event => {
			const run = event.altKey && !event.ctrlKey ? { Insert: add, ArrowUp: () => move(-1), ArrowDown: () => move(1) }[event.key] : event.key === 'Delete' && !event.ctrlKey && !event.shiftKey ? () => void remove() : undefined;
			run?.(); return !!run;
		} });
	node.append(bar, tree.node); draw(state.key);
	return { node, tree: tree.node, chosen };
}

// ----- The tools as actions, their rows in the menus, the page and the window
export function connectExternalTools(host: ExternalToolsHost) {
	const { configuration } = host, closed = new Set<string>(), commands: { dispose(): void }[] = []; let tools: ExternalTool[] = [], key: string | undefined;
	const stored = () => configuration.inspect<unknown>(externalToolsKey)?.userValue, isUsable = () => configuration.inspect<unknown>(externalToolsKey)?.policyValue === undefined;
	const read = () => {
		const had = tools.length > 0; tools = readExternalTools(stored()); for (const item of commands.splice(0)) item.dispose();
		// The place where the menu was opened goes to the extension as it came.
		for (const { id, name, enabled } of tools) commands.push(CommandsRegistry.registerCommand(externalToolCommand(id), (_, ...args: unknown[]) => enabled ? host.run(runCommand, id, ...args) : undefined),
			MenuRegistry.addCommand({ id: externalToolCommand(id), title: name, ...enabled ? {} : { precondition: ContextKeyExpr.false() } }));
		// The first read comes while the workbench is made. Without a tool there is no row to draw.
		if (had || tools.length) host.changed();
	};
	const listener = configuration.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration(externalToolsKey)) read(); });
	nameExternalTools(() => externalToolGroups(tools)); read();
	return {
		/** The tools that can be run, for Find Action: DataGrip mode has them in no main menu. */
		actions: () => externalToolGroups(tools).flatMap(group => group.tools.filter(tool => tool.enabled).map(tool => ({ label: tool.name, command: externalToolCommand(tool.id), path: [usualGroup, group.name] }))),
		/** Settings > Tools > External Tools. The dialog keeps what is staged until Apply. */
		page(ctx: { value(): unknown; stage(next: unknown): void }): HTMLElement {
			const state: ToolsState = { tools: readExternalTools(ctx.value()), key, closed };
			return createExternalTools(host, state, { usable: isUsable(), changed: () => ctx.stage(writeExternalTools(state.tools)), chosen: () => { key = state.key; } }).node;
		},
		/** The window over Run/Debug Configurations. Answers the chosen tool as the file of a configuration names it. */
		choose(action?: string): Promise<string | undefined> {
			const old = tools.find(tool => externalToolAction(tool) === action), state: ToolsState = { tools, key: old && `tool:${old.id}`, closed: new Set() };
			return gitDialog<string>(host.dialogs(), { title: 'External Tools', width: 460, height: 420 }, (body, frame) => {
				const made = createExternalTools(host, state, { usable: isUsable(), changed: () => undefined, chosen: tool => { frame.accept.disabled = !tool; } }); body.classList.add('rb-external-tools-window'); body.append(made.node);
				let isWriting = false;
				return { focus: made.tree, read: () => {
					const tool = made.chosen(); if (!tool || isWriting) return undefined; if (state.tools === tools) return externalToolAction(tool);
					// What was changed in the tree is kept with OK.
					isWriting = true; void configuration.updateValue(externalToolsKey, writeExternalTools(state.tools), ConfigurationTarget.USER).then(() => frame.finish(externalToolAction(tool)), error => { isWriting = false; frame.say(error instanceof Error ? error.message : String(error)); });
					return undefined;
				} };
			});
		},
		/** The name of a Before launch task: the group and the tool. */
		name(action: string): string { const tool = tools.find(item => externalToolAction(item) === action); return tool ? `${tool.group}/${tool.name}` : action.replace(/^Tool_/, ''); },
		dispose() { listener?.dispose(); nameExternalTools(() => []); for (const item of commands.splice(0)) item.dispose(); },
	};
}
// END ROCKETBRAIN EXTERNAL TOOLS
