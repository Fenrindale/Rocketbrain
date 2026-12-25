import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { ContextKeyExpr, IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { gitButton, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN MACROS
// Edit > Macros. A macro is what was typed and the actions that were run by a key, a menu or a toolbar button. The mouse in
// the editor is not recorded, as in IntelliJ IDEA. Notes of the original: docs/desktop-03170-build-window.md

export type MacroStep = { command: string; args?: unknown } | { text: string } | { key: string; code?: string; keyCode?: number; ctrl?: true; shift?: true; alt?: true };
export interface Macro { name: string; steps: MacroStep[] }
export interface MacrosHost {
	readonly root: HTMLElement;
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack'>;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(severity: 1 | 2 | 3, message: string): void;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	// The sign in the status bar while a macro is recorded.
	sign(shown: boolean): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
}
const macroStorageKey = 'rocketbrain.workbench.macros.v1', macroLimits = { macros: 200, steps: 5000, text: 100000 };
export const savedMacroPrefix = 'rocketbrain.desktop.macro.saved.';
// The name of a macro as a part of a command. Two names never give one command.
export const macroCommand = (name: string): string => savedMacroPrefix + [...name].map(char => /[A-Za-z0-9-]/.test(char) ? char : `_${char.codePointAt(0)!.toString(16)}_`).join('');

const plain = (value: unknown): unknown => { try { const text = JSON.stringify(value); return text === undefined || text.length > 20000 ? undefined : JSON.parse(text); } catch { return undefined; } };
export function readSteps(value: unknown): MacroStep[] {
	return !Array.isArray(value) ? [] : value.slice(0, macroLimits.steps).flatMap((step): MacroStep[] => {
		if (!step || typeof step !== 'object') return [];
		if (typeof step.command === 'string' && step.command.length < 300) return [{ command: step.command, ...step.args === undefined ? {} : { args: step.args } }];
		if (typeof step.text === 'string' && step.text) return [{ text: step.text.slice(0, macroLimits.text) }];
		return typeof step.key === 'string' ? [{ key: step.key, ...typeof step.code === 'string' ? { code: step.code } : {}, ...typeof step.keyCode === 'number' ? { keyCode: step.keyCode } : {}, ...step.ctrl ? { ctrl: true } : {}, ...step.shift ? { shift: true } : {}, ...step.alt ? { alt: true } : {} }] : [];
	});
}
export function readMacros(text: string | null): { saved: Macro[]; last?: MacroStep[] } {
	try {
		const value = JSON.parse(text ?? '{}'), names = new Set<string>(), last = readSteps(value?.last);
		const saved = (Array.isArray(value?.saved) ? value.saved as unknown[] : []).slice(0, macroLimits.macros).flatMap((item): Macro[] => {
			const { name, steps } = (item ?? {}) as Partial<Macro>; if (typeof name !== 'string' || !name.trim() || names.has(name)) return [];
			names.add(name); return [{ name, steps: readSteps(steps) }];
		});
		return { saved, ...last.length ? { last } : {} };
	} catch { return { saved: [] }; }
}
// Typed text grows the step before it. A composed letter (Korean, Japanese, an accent) takes the place of its earlier shape.
export function addTyped(steps: MacroStep[], text: string, replaced = 0): void {
	const last = steps.at(-1);
	if (last && 'text' in last) { last.text = last.text.slice(0, Math.max(0, last.text.length - replaced)) + text; if (!last.text) steps.pop(); } else if (text) steps.push({ text });
}
export function stepText(step: MacroStep, title: (command: string) => string | undefined): string {
	if ('command' in step) return `Action: ${title(step.command) ?? step.command}`;
	if ('text' in step) return `Type: ${step.text.replace(/\n/g, '↵').replace(/\t/g, '⇥')}`;
	return `Key: ${[step.ctrl && 'Ctrl', step.alt && 'Alt', step.shift && 'Shift', step.key].filter(Boolean).join('+')}`;
}

// The name of a new macro. An empty name is an answer too: the macro stays the last one until another is recorded.
export function askMacroName(host: GitDialogHost): Promise<{ name: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Enter Macro Name', width: 450 }, body => {
		const input = gitInput(document, '', 'Name of the macro'); body.classList.add('rb-gitd-asking');
		body.append(gitPart(document, 'span', 'rb-gitd-mark codicon codicon-question'), gitPart(document, 'div', 'rb-gitd-caption', 'Name the macro to keep it. Without a name it lasts until the next recording.'), input);
		return { focus: input, read: () => ({ name: input.value.trim() }) };
	});
}

export function editMacros(host: GitDialogHost, macros: readonly Macro[], title: (command: string) => string | undefined): Promise<Macro[] | undefined> {
	const document = host.root.ownerDocument, draft = macros.map(macro => ({ name: macro.name, steps: [...macro.steps] }));
	return gitDialog(host, { title: 'Edit Macros', width: 247 }, (body, frame) => {
		let macro = 0, step = 0; body.classList.add('rb-macros');
		const column = (label: string, pick: (index: number) => void, keys: (event: KeyboardEvent) => void, ...buttons: HTMLElement[]) => {
			const node = gitPart(document, 'div', 'rb-macros-column'), bar = gitPart(document, 'div', 'rb-macros-bar'), list = gitPart(document, 'div', 'rb-macros-list'); bar.append(...buttons);
			list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label); node.append(bar, list); body.append(node);
			list.addEventListener('keydown', event => {
				const by = { ArrowDown: 1, ArrowUp: -1 }[event.key], all = [...list.children], at = all.findIndex(item => item.getAttribute('aria-selected') === 'true');
				if (by && all[at + by]) pick(at + by); else if (!by) { keys(event); return; } event.preventDefault(); event.stopPropagation();
			});
			return { list, fill(texts: string[], chosen: number) {
				list.replaceChildren(...texts.map((text, index) => {
					const row = gitPart(document, 'div', 'rb-macros-row', text); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === chosen)); row.title = text;
					row.addEventListener('mousedown', () => pick(index)); return row;
				}));
				list.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
			} };
		};
		const removeMacro = gitButton(document, 'remove', 'Remove', () => { draft.splice(macro, 1); macro = Math.max(0, Math.min(macro, draft.length - 1)); step = 0; show(); names.list.focus(); }), rename = gitButton(document, 'edit', 'Rename', () => edit());
		const removeStep = gitButton(document, 'remove', 'Remove', () => { draft[macro].steps.splice(step, 1); step = Math.max(0, Math.min(step, draft[macro].steps.length - 1)); show(); actions.list.focus(); });
		const onDelete = (button: HTMLButtonElement) => (event: KeyboardEvent) => { if (event.key === 'F2') edit(); else if (event.key === 'Delete') button.click(); else return; event.preventDefault(); event.stopPropagation(); };
		const names = column('Macros', index => { macro = index; step = 0; show(); }, onDelete(removeMacro), removeMacro, rename), actions = column('Steps of the macro', index => { step = index; show(); }, onDelete(removeStep), removeStep);
		const show = () => {
			names.fill(draft.map(item => item.name), macro); actions.fill((draft[macro]?.steps ?? []).map(item => stepText(item, title)), step);
			removeMacro.disabled = rename.disabled = !draft[macro]; removeStep.disabled = !draft[macro]?.steps.length;
		};
		// The name is changed in its row.
		const edit = () => {
			const row = names.list.children[macro]; if (!row) return; const input = gitInput(document, draft[macro].name, 'Name of the macro'); let over = false;
			const end = (keep: boolean) => {
				if (over) return; const value = input.value.trim(), taken = draft.some((item, index) => index !== macro && item.name === value);
				if (keep && value && taken) { frame.say(`There is already a macro '${value}'.`); input.focus(); return; }
				over = true; frame.say(); if (keep && value) draft[macro].name = value; show(); names.list.focus();
			};
			input.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); end(event.key === 'Enter'); } event.stopPropagation(); });
			input.addEventListener('mousedown', event => event.stopPropagation()); input.addEventListener('blur', () => { if (!over) { over = true; const value = input.value.trim(); if (value && !draft.some((item, index) => index !== macro && item.name === value)) draft[macro].name = value; frame.say(); show(); } });
			row.replaceChildren(input); input.focus(); input.select();
		};
		show(); return { focus: names.list, read: () => draft.filter(item => item.steps.length) };
	});
}

// Fields outside of the editor take typed text and a few keys; what else a key does there is up to its listeners.
function playKey(target: HTMLElement, step: Extract<MacroStep, { key: string }>): void {
	const document = target.ownerDocument, view = document.defaultView!, init = { key: step.key, code: step.code ?? step.key, keyCode: step.keyCode ?? 0, which: step.keyCode ?? 0, ctrlKey: !!step.ctrl, shiftKey: !!step.shift, altKey: !!step.alt, bubbles: true, cancelable: true, composed: true };
	const free = target.dispatchEvent(new view.KeyboardEvent('keydown', init)), field = target as HTMLInputElement;
	if (free && step.key === 'Backspace') document.execCommand('delete'); else if (free && step.key === 'Delete') document.execCommand('forwardDelete');
	else if (free && typeof field.setSelectionRange === 'function' && !step.ctrl && !step.shift && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(step.key)) {
		const { selectionStart: from, selectionEnd: to, value } = field, left = step.key === 'ArrowLeft';
		const at = step.key === 'Home' ? 0 : step.key === 'End' ? value.length : from !== to ? (left ? from! : to!) : Math.max(0, Math.min(value.length, from! + (left ? -1 : 1))); field.setSelectionRange(at, at);
	}
	(document.activeElement ?? target).dispatchEvent(new view.KeyboardEvent('keyup', init));
}
const editorField = (target: Element | null | undefined) => !!target?.closest?.('.monaco-editor') && !!target.matches('.inputarea, .native-edit-context, .native-edit-context-textarea');
const otherField = (target: Element | null | undefined) => !editorField(target) && !!target?.matches?.('input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable="true"]');
const fieldKeys = new Set(['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
// What a click lets an action start from. The sign and the rows of this menu are not part of a macro.
const starters = '[role^="menuitem"], .monaco-menu .action-item, .monaco-action-bar .action-label, .rb-workbench-button, .monaco-button', notStarters = '.menubar, .rb-home-title-controls';
// Commands that the parts of the app run for themselves, which can come between a click and its action.
const inner = /^(?:_|setContext$|vscode\.)|Snapshot$/;

export function connectMacros(host: MacrosHost) {
	const document = host.root.ownerDocument, view = document.defaultView!, drops: { dispose(): void }[] = [], own = new Map<string, { dispose(): void }>();
	let { saved, last } = readMacros(host.read(macroStorageKey)), recording: MacroStep[] | undefined, playing = false, clicked = 0, shown: (() => void) | undefined, title: (command: string) => string | undefined = () => undefined;
	const mine = (command: string) => command.startsWith('rocketbrain.desktop.macro.');
	const keep = () => { host.write(macroStorageKey, JSON.stringify({ saved, ...last ? { last } : {} })); register(); shown?.(); };
	const add = (step: MacroStep) => { if (recording && recording.length < macroLimits.steps) recording.push(step); };

	const play = async (steps: readonly MacroStep[]) => {
		if (playing || recording) return;
		playing = true; shown?.();
		try {
			for (const step of steps) {
				if ('command' in step) await host.run(step.command, ...step.args === undefined ? [] : [step.args]);
				else if ('key' in step) playKey((document.activeElement ?? host.root) as HTMLElement, step);
				else if (otherField(document.activeElement)) document.execCommand('insertText', false, step.text);
				else for (const text of step.text) await host.run('type', { text });
				// What the step shows, such as a field, comes before the next step.
				await new Promise(done => view.setTimeout(done));
			}
		} catch (error) { host.say(3, `The macro stopped: ${error instanceof Error ? error.message : String(error)}`); } finally { playing = false; shown?.(); }
	};
	const toggle = async () => {
		if (playing) return;
		if (!recording) { recording = []; clicked = 0; host.sign(true); shown?.(); return; }
		const steps = recording; recording = undefined; host.sign(false); shown?.(); if (!steps.length) return;
		const answer = await askMacroName(host.dialogs as GitDialogHost); if (!answer) return;
		if (answer.name && saved.some(macro => macro.name === answer.name) && !await showGitConfirm(host.dialogs as GitDialogHost, { title: 'Macro Exists', text: `There is already a macro '${answer.name}'. Put the new one in its place?`, ok: 'Replace', cancel: 'Cancel', mark: 'warning' })) return;
		last = steps; if (answer.name) saved = [...saved.filter(macro => macro.name !== answer.name), { name: answer.name, steps }];
		keep();
	};
	const choose = () => {
		const box = (document.querySelector<HTMLElement>('.part.editor') ?? host.root).getBoundingClientRect();
		host.menu({ x: Math.round(box.left + box.width / 2 - 70), y: Math.round(box.top + box.height / 3) }, 'Play Saved Macros', [{ caption: 'Play Saved Macros' }, ...saved.map(macro => ({ title: macro.name, run: () => void play(macro.steps) }))]);
	};
	const edit = async () => { const answer = await editMacros(host.dialogs as GitDialogHost, saved, title); if (answer) { saved = answer; keep(); } };
	// A saved macro is an action: Keymap lists it under Macros, and it can get a key.
	const register = () => {
		const wanted = new Map(saved.map(macro => [macroCommand(macro.name), macro.name]));
		for (const [id, entry] of own) { entry.dispose(); own.delete(id); }
		for (const [id, name] of wanted) {
			const command = CommandsRegistry.registerCommand(id, () => play(saved.find(macro => macro.name === name)?.steps ?? [])), row = MenuRegistry.addCommand({ id, title: name }); own.set(id, { dispose() { command.dispose(); row.dispose(); } });
		}
	};

	const start = (accessor: ServicesAccessor) => {
		if (shown) return;
		const contexts = accessor.get(IContextKeyService), keys = accessor.get(IKeybindingService), commands = accessor.get(ICommandService);
		const state = contexts.createKey<string>('rocketbrain.macro.state', 'idle'), count = contexts.createKey<number>('rocketbrain.macro.saved', 0), recent = contexts.createKey<boolean>('rocketbrain.macro.last', false);
		shown = () => { state.set(recording ? 'recording' : playing ? 'playing' : 'idle'); count.set(saved.length); recent.set(!!last); };
		title = command => { const found = MenuRegistry.getCommand(command)?.title ?? CommandsRegistry.getCommand(command)?.metadata?.description; return typeof found === 'string' ? found : found?.value; };
		const on = (id: string, name: string, run: () => unknown, when: string) => drops.push(CommandsRegistry.registerCommand(id, run), MenuRegistry.addCommand({ id, title: name, precondition: ContextKeyExpr.deserialize(when) }));
		on('rocketbrain.desktop.macro.record', 'Start or Stop Macro Recording', toggle, 'rocketbrain.macro.state == recording || editorIsOpen && rocketbrain.macro.state == idle');
		on('rocketbrain.desktop.macro.playLast', 'Play Back Last Macro', () => play(last ?? []), 'rocketbrain.macro.last && rocketbrain.macro.state == idle');
		on('rocketbrain.desktop.macro.edit', 'Edit Macros', edit, 'rocketbrain.macro.saved > 0');
		on('rocketbrain.desktop.macro.play', 'Play Saved Macros…', choose, 'rocketbrain.macro.saved > 0 && rocketbrain.macro.state == idle');
		const listen = (type: string, run: (event: any) => void) => { view.addEventListener(type, run, true); drops.push({ dispose: () => view.removeEventListener(type, run, true) }); };
		listen('keydown', (event: KeyboardEvent) => {
			if (!recording || event.isComposing || ['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest?.('[role="menu"], .monaco-menu')) { if (event.key === 'Enter' || event.key === ' ') clicked = Date.now(); return; }
			const found = keys.softDispatch(new StandardKeyboardEvent(event), target ?? host.root) as { kind: number; commandId?: string | null; commandArgs?: unknown };
			if (found.commandId) { if (!mine(found.commandId)) { const args = plain(found.commandArgs); add({ command: found.commandId, ...args === undefined || args === null ? {} : { args } }); } return; }
			// The first key of two, or a key of a field.
			if (found.kind === 0 && otherField(target) && fieldKeys.has(event.key)) add({ key: event.key, code: event.code, keyCode: event.keyCode, ...event.ctrlKey ? { ctrl: true } : {}, ...event.shiftKey ? { shift: true } : {}, ...event.altKey ? { alt: true } : {} });
		});
		listen('input', (event: InputEvent) => { if (recording && !event.isComposing && event.inputType === 'insertText' && event.data && otherField(event.target as Element)) addTyped(recording, event.data); });
		listen('compositionend', (event: CompositionEvent) => { if (recording && event.data && otherField(event.target as Element)) addTyped(recording, event.data); });
		listen('click', event => { const target = event.target as HTMLElement | null; if (recording && target?.closest?.(starters) && !target.closest(notStarters)) clicked = Date.now(); });
		// Menus run their row when the button goes up, before the click.
		listen('mouseup', event => { if (recording && (event.target as HTMLElement | null)?.closest?.('[role="menu"], .monaco-menu')) clicked = Date.now(); });
		drops.push(commands.onWillExecuteCommand(({ commandId, args }) => {
			if (!recording) return;
			const typed = args?.[0] as { text?: string; replacePrevCharCnt?: number; replaceCharCnt?: number } | undefined;
			if (commandId === 'type' || commandId === 'compositionType' || commandId === 'replacePreviousChar') { if (typeof typed?.text === 'string') addTyped(recording, typed.text, typed.replacePrevCharCnt ?? typed.replaceCharCnt ?? 0); return; }
			if (!clicked || Date.now() - clicked > 400 || inner.test(commandId)) return;
			clicked = 0; if (mine(commandId)) return; const given = plain(args?.[0]); add({ command: commandId, ...given === undefined || given === null || typeof given === 'object' && !Object.keys(given as object).length ? {} : { args: given } });
		}));
		register(); shown();
	};
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.macro.connect', start));
	void host.run('rocketbrain.desktop.macro.connect').catch(() => undefined);
	return {
		get recording() { return !!recording; },
		dispose() { if (recording) host.sign(false); recording = undefined; shown = undefined; for (const drop of [...drops.splice(0), ...own.values()]) drop.dispose(); own.clear(); },
	};
}
// END ROCKETBRAIN MACROS
