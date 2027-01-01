import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { URI } from '../../base/common/uri.js';
import type { ICodeEditor, IOverlayWidget } from '../../editor/browser/editorBrowser.js';
import { Range } from '../../editor/common/core/range.js';
import { ContentHoverController } from '../../editor/contrib/hover/browser/contentHoverController.js';
import { HoverStartMode, HoverStartSource } from '../../editor/contrib/hover/browser/hoverOperation.js';
import { shownProblemFix } from '../../editor/contrib/hover/browser/markerHoverParticipant.js';
import { MessageController } from '../../editor/contrib/message/browser/messageController.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ContextKeyExpr, IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { IMarkerService } from '../../platform/markers/common/markers.js';
import { inspectionProblemsOf, type HighlightLevel } from './rocketbrainInspectionProblems.js';
import type { ReaderMode } from './rocketbrainReaderMode.js';
import { treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN INSPECTION WIDGET
// The count of the problems at the top right of a file, with the arrows to the previous and the next one, as IntelliJ IDEA and DataGrip
// 2026.3 show it (_local/qa-0313/observed.md). The pointer on it opens a summary with the highlighting level of the file, a click the
// Problems window. F2 moves the caret to the next problem and shows what is wrong there.

export interface InspectionWidgetHost {
	readonly root: HTMLElement;
	// The text editors of the files shown in the window.
	editors(): readonly ICodeEditor[];
	active(): ICodeEditor | undefined;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	list(point: { x: number; y: number }, label: string, rows: RecordedMenuEntry[]): void;
	// Opens the Problems window, or closes it when it is open.
	problems(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	// The Reader mode, whose button stands beside the count; it may leave the problems out.
	readonly reader?: Pick<ReaderMode, 'button' | 'shows' | 'onChange'>;
}
interface Problem { readonly severity: number; readonly startLineNumber: number; readonly startColumn: number }
interface Place { readonly lineNumber: number; readonly column: number }

// MarkerSeverity: 8 error, 4 warning, 2 information, which the profile calls a weak warning. A hint is not a problem.
const kinds = [[8, 'error', 'error'], [4, 'warning', 'warning'], [2, 'weak warning', 'info']] as const;
const levels: readonly (readonly [HighlightLevel, string])[] = [['none', 'None'], ['syntax', 'Syntax'], ['all', 'All Problems']];
export const nextProblemKey = 'rocketbrain.workbench.nextProblem';
const levelsKey = 'rocketbrain.workbench.highlightingLevels', powerKey = 'rocketbrain.powerSave';

export function problemCounts(problems: readonly Pick<Problem, 'severity'>[]): { kind: string; icon: string; count: number }[] {
	return kinds.map(([severity, kind, icon]) => ({ kind, icon, count: problems.filter(problem => problem.severity === severity).length })).filter(item => item.count > 0);
}
export function problemSummary(problems: readonly Pick<Problem, 'severity'>[]): string {
	return problemCounts(problems).map(({ kind, count }) => `${count} ${kind}${count === 1 ? '' : 's'}`).join(', ') || 'No problems found';
}
// The next problem after the caret, from the start again after the last one: of the highest severity in the file, or of any.
export function nextProblem<T extends Problem>(problems: readonly T[], caret: Place, backward: boolean, all: boolean): T | undefined {
	const worst = Math.max(...problems.map(problem => problem.severity)), own = problems.filter(problem => problem.severity >= 2 && (all || problem.severity === worst))
		.sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn);
	const away = (problem: T) => problem.startLineNumber - caret.lineNumber || problem.startColumn - caret.column;
	return backward ? own.filter(problem => away(problem) < 0).at(-1) ?? own.at(-1) : own.find(problem => away(problem) > 0) ?? own[0];
}

export function connectInspectionWidget(host: InspectionWidgetHost) {
	const drops: { dispose(): void }[] = [], document = host.root.ownerDocument, view = document.defaultView!;
	let update = () => { };
	let shut = () => { };
	const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
		const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element;
	};
	const button = (className: string, label: string, run: () => void) => {
		const element = create('button', className); element.type = 'button'; element.tabIndex = -1; element.setAttribute('aria-label', label);
		// The caret stays in the text.
		element.addEventListener('mousedown', event => event.preventDefault());
		element.addEventListener('click', run);
		return element;
	};

	const start = (accessor: ServicesAccessor) => {
		const markers = accessor.get(IMarkerService), contexts = accessor.get(IContextKeyService), keys = accessor.get(IKeybindingService), inspections = inspectionProblemsOf(accessor);
		const on = (id: string, title: string, run: () => unknown) => drops.push(CommandsRegistry.registerCommand(id, run), MenuRegistry.addCommand({ id, title, precondition: ContextKeyExpr.deserialize('editorIsOpen') }));
		const problemsOf = (editor: ICodeEditor) => { const model = editor.getModel(); return model && host.reader?.shows(editor, 'highlighting') !== false ? markers.read({ resource: model.uri }).filter(marker => marker.severity >= 2) : []; };
		const power = () => contexts.getContextKeyValue(powerKey) === true;
		const named = (title: string, command: string) => { const key = keys.lookupKeybinding(command)?.getLabel(); return key ? `${title} (${key})` : title; };

		// ----- The level of a file, which stays until it is changed
		const stored = (): Record<string, HighlightLevel> => { try { return JSON.parse(host.read(levelsKey) ?? '{}') ?? {}; } catch { return {}; } };
		for (const [address, level] of Object.entries(stored())) if (level === 'none' || level === 'syntax') inspections.keepLevel(address, level);
		const setLevel = (file: URI, level: HighlightLevel) => {
			const own = stored(), address = file.toString(); delete own[address]; if (level !== 'all') own[address] = level;
			host.write(levelsKey, JSON.stringify(Object.fromEntries(Object.entries(own).slice(-200))));
			inspections.setLevel(file, level); refresh();
		};
		const levelRows = (file: URI | undefined): RecordedMenuEntry[] => {
			const now = file ? inspections.level(file) : 'all';
			return levels.map(([level, title]) => ({ title, checked: level === now, run: () => { if (file) setLevel(file, level); } }));
		};
		const configure = { title: 'Configure Inspections…', run: () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections' }) };
		const chooseLevel = (editor: ICodeEditor, point?: { x: number; y: number }) => {
			const model = editor.getModel(), caret = editor.getPosition(); if (!model) return;
			const box = editor.getContainerDomNode().getBoundingClientRect(), at = caret && editor.getScrolledVisiblePosition(caret), name = `Highlighting Level for ${model.uri.path.split('/').at(-1)}`;
			const inside = at && at.top >= 0 && at.top < box.height;
			host.list(point ?? { x: box.left + (inside ? at.left : box.width / 2 - 90), y: box.top + (inside ? at.top + at.height + 2 : box.height / 2 - 76) }, name, [{ caption: name }, ...levelRows(model.uri), '-', configure]);
		};
		// The same list for a file of a tree, below its row (docs/desktop-04910-project-row-keys.md).
		const chooseRowLevel = (address: string) => {
			const file = URI.parse(address), row = treeRowPlace(host.root), name = `Highlighting Level for ${file.path.split('/').at(-1)}`; if (row) host.list({ x: row.left, y: row.bottom + 2 }, name, [{ caption: name }, ...levelRows(file), '-', configure]);
		};
		const through = (): RecordedMenuEntry => {
			const all = host.read(nextProblemKey) === 'all', key = keys.lookupKeybinding('rocketbrain.desktop.nextProblem')?.getLabel();
			return { title: `'Next Error' Action${key ? ` (${key})` : ''} Goes Through`, rows: [
				{ title: 'Problems with Highest Priority', checked: !all, run: () => host.write(nextProblemKey, 'highest') }, { title: 'All Problems', checked: all, run: () => host.write(nextProblemKey, 'all') }] };
		};

		// ----- F2 and the arrows
		let alone = false;
		const tipClosed = () => { if (alone) { alone = false; host.root.classList.remove('rb-problem-tip'); } };
		const go = (editor: ICodeEditor | undefined, backward: boolean) => {
			const caret = editor?.getPosition(); if (!editor || !caret) return;
			editor.focus();
			const problem = nextProblem(problemsOf(editor), caret, backward, host.read(nextProblemKey) === 'all');
			if (!problem) { MessageController.get(editor)?.showMessage('No errors found in this file', caret); return; }
			const place = { lineNumber: problem.startLineNumber, column: problem.startColumn };
			editor.setPosition(place); editor.revealPositionInCenterIfOutsideViewport(place);
			// What is wrong stands alone; the pointer on the text shows the documentation with it.
			alone = true; host.root.classList.add('rb-problem-tip');
			ContentHoverController.get(editor)?.showContentHover(new Range(place.lineNumber, place.column, place.lineNumber, place.column), HoverStartMode.Immediate, HoverStartSource.Keyboard, false);
		};
		for (const type of ['keydown', 'pointerdown', 'mousemove', 'wheel']) {
			const closed = (event: Event) => {
				// The tooltip keeps its look while the pointer is on it, and while the keys of its rows are pressed.
				if (!alone || (event.target as HTMLElement | null)?.closest?.('.monaco-hover') || event instanceof view.KeyboardEvent && (event.altKey || ['Alt', 'Shift', 'Control'].includes(event.key))) return;
				tipClosed();
			};
			view.addEventListener(type, closed, true); drops.push({ dispose: () => view.removeEventListener(type, closed, true) });
		}
		// Code OSS closes the tooltip on every key before its command runs, so the key of the fix is taken while the tooltip is there.
		const fix = (event: KeyboardEvent) => {
			if (!shownProblemFix.run) return;
			const found = keys.softDispatch(new StandardKeyboardEvent(event), event.target as HTMLElement) as { commandId?: string | null };
			if (found.commandId !== 'rocketbrain.desktop.applyShownFix') return;
			event.preventDefault(); event.stopPropagation(); shownProblemFix.run();
		};
		view.addEventListener('keydown', fix, true); drops.push({ dispose: () => view.removeEventListener('keydown', fix, true) });
		on('rocketbrain.desktop.nextProblem', 'Next Highlighted Error', () => go(host.active(), false));
		on('rocketbrain.desktop.previousProblem', 'Previous Highlighted Error', () => go(host.active(), true));
		on('rocketbrain.desktop.applyShownFix', 'Apply the First Fix', () => shownProblemFix.run?.());
		on('rocketbrain.desktop.fileAnalysis', 'Configure Current File Analysis…', () => { const editor = host.active(); if (editor) chooseLevel(editor); });
		drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.tree.fileAnalysis', (_, address?: string) => { if (typeof address === 'string') chooseRowLevel(address); }));

		// ----- The summary under the count
		let popup: { element: HTMLElement; editor: ICodeEditor; held: boolean } | undefined, timer: ReturnType<typeof setTimeout> | undefined;
		const later = (run: () => void, wait: number) => { clearTimeout(timer); timer = setTimeout(run, wait); };
		const hide = () => { clearTimeout(timer); popup?.element.remove(); popup = undefined; };
		const leave = () => { if (popup && !popup.held) later(hide, 250); };
		const show = (editor: ICodeEditor, anchor: HTMLElement) => {
			const model = editor.getModel(); hide(); if (!model || !anchor.isConnected) return;
			const element = create('div', 'rb-inspections-popup'), head = create('div', 'rb-inspections-popup-head'), foot = create('div', 'rb-inspections-popup-foot'), box = anchor.getBoundingClientRect();
			const own = { element, editor, held: false }, level = inspections.level(model.uri), off = level === 'none' && !power();
			element.setAttribute('role', 'dialog'); element.setAttribute('aria-label', 'Problems of the file');
			// A list that opens from here keeps the summary until the next click or key.
			const below = (from: HTMLElement, rows: RecordedMenuEntry[], label: string) => {
				const at = from.getBoundingClientRect(); own.held = true; host.list({ x: at.left, y: at.bottom + 2 }, label, rows);
				const done = () => { view.removeEventListener('pointerup', done, true); view.removeEventListener('keyup', check, true); own.held = false; if (popup === own) hide(); }, check = (event: KeyboardEvent) => { if (event.key === 'Escape' || event.key === 'Enter') done(); };
				setTimeout(() => { view.addEventListener('pointerup', done, true); view.addEventListener('keyup', check, true); }, 0);
			};
			const more: HTMLButtonElement = button('rb-inspections-more codicon codicon-kebab-vertical', 'More', () => below(more, [configure, through(), '-', { title: 'Show Auto-Import Tooltip', checked: true }, { title: 'Compact View', checked: false }], 'More'));
			head.append(create('div', 'rb-inspections-popup-text', power() ? 'Code analysis is disabled in power save mode' : off ? 'No analysis has been performed' : problemSummary(problemsOf(editor))), more);
			const link: HTMLButtonElement = power() ? button('rb-inspections-link', 'Disable power save mode', () => { hide(); void host.run('rocketbrain.desktop.powerSave'); })
				: button('rb-inspections-link', `Highlight: ${levels.find(([name]) => name === level)![1]}`, () => below(link, levelRows(editor.getModel()?.uri), 'Highlight'));
			link.append(create('span', '', link.getAttribute('aria-label')!)); if (!power()) link.append(create('span', 'codicon codicon-chevron-down'));
			foot.append(link); element.append(head); if (off) element.append(create('div', 'rb-inspections-popup-note', 'Highlighting disabled')); element.append(foot);
			element.addEventListener('mouseenter', () => clearTimeout(timer)); element.addEventListener('mouseleave', leave);
			host.root.append(element); popup = own;
			element.style.top = `${box.bottom + 6}px`; element.style.left = `${Math.max(8, Math.min(box.right + 6, view.innerWidth - 8) - element.offsetWidth)}px`;
		};

		// ----- The count in each editor
		interface Own { readonly widget: IOverlayWidget; readonly status: HTMLButtonElement; readonly steps: HTMLElement; drawn: string; dispose(): void }
		const owns = new Map<ICodeEditor, Own>();
		const draw = (editor: ICodeEditor, own: Own) => {
			const model = editor.getModel(), problems = problemsOf(editor), counts = problemCounts(problems), off = !!model && inspections.level(model.uri) === 'none';
			const look = power() ? 'power' : off ? 'off' : counts.map(({ icon, count }) => `${icon} ${count}`).join() || 'clean';
			own.widget.getDomNode().hidden = !model; if (own.drawn === look) return;
			own.drawn = look;
			own.status.replaceChildren(...power() ? [create('span', 'rb-inspections-icon rb-inspections-battery')] : off ? [create('span', 'rb-inspections-off', 'OFF')]
				: counts.length ? counts.flatMap(({ icon, count }) => [create('span', `rb-inspections-icon rb-${icon} codicon codicon-${icon === 'info' ? 'warning' : icon}`), create('span', 'rb-inspections-count', String(count))])
					: [create('span', 'rb-inspections-icon rb-clean codicon codicon-check')]);
			own.status.setAttribute('aria-label', power() ? 'Power save mode' : off ? 'Highlighting disabled' : problemSummary(problems));
			own.steps.hidden = power() || off || !counts.length;
			editor.layoutOverlayWidget(own.widget);
			if (popup && popup.editor === editor && !popup.held) show(editor, own.status);
		};
		const add = (editor: ICodeEditor): Own => {
			const node = create('div', 'rb-inspections'), steps = create('span', 'rb-inspections-steps'), status = button('rb-inspections-status', '', () => { hide(); host.problems(); });
			node.setAttribute('role', 'group'); node.setAttribute('aria-label', 'Problems of the file');
			status.addEventListener('mouseenter', () => { if (popup?.editor === editor) clearTimeout(timer); else later(() => show(editor, status), 300); });
			status.addEventListener('mouseleave', () => { if (popup) leave(); else clearTimeout(timer); });
			status.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); show(editor, status); });
			for (const [icon, title, command, backward] of [['up', 'Previous Highlighted Error', 'rocketbrain.desktop.previousProblem', true], ['down', 'Next Highlighted Error', 'rocketbrain.desktop.nextProblem', false]] as const) {
				const step = button(`rb-inspections-step codicon codicon-chevron-${icon}`, title, () => go(editor, backward)); step.title = named(title, command); steps.append(step);
			}
			if (host.reader) node.append(host.reader.button(editor));
			node.append(status, steps);
			const widget: IOverlayWidget = { getId: () => 'rocketbrain.inspections', getDomNode: () => node, getPosition: () => ({ preference: 0 }) }; // TOP_RIGHT_CORNER
			// The stripe with the marks of the problems has a menu of its own.
			const container = editor.getContainerDomNode(), stripe = (event: MouseEvent) => {
				if (!(event.target as HTMLElement | null)?.closest?.('.decorationsOverviewRuler, .scrollbar.vertical')) return;
				event.preventDefault(); event.stopPropagation(); const point = { x: event.clientX, y: event.clientY };
				host.list(point, 'Problems', [through(), '-', { title: 'Customize Highlighting Level', run: () => chooseLevel(editor, point) }, '-', { title: 'Show code lens on scrollbar hover', checked: true }]);
			};
			container.addEventListener('contextmenu', stripe, true); editor.addOverlayWidget(widget);
			let gone = false;
			const listeners = [editor.onDidChangeModel(() => { if (popup?.editor === editor) hide(); own.drawn = ''; draw(editor, own); }), editor.onDidDispose(() => { gone = true; own.dispose(); })];
			const own: Own = { widget, status, steps, drawn: '', dispose: () => {
				owns.delete(editor); for (const listener of listeners) listener.dispose(); container.removeEventListener('contextmenu', stripe, true);
				if (popup?.editor === editor) hide(); if (!gone) editor.removeOverlayWidget(widget);
			} };
			return own;
		};
		const refresh = () => { for (const [editor, own] of owns) draw(editor, own); };
		update = () => {
			const shown = new Set(host.editors());
			for (const [editor, own] of [...owns]) if (!shown.has(editor)) own.dispose();
			for (const editor of shown) { if (!owns.has(editor)) owns.set(editor, add(editor)); draw(editor, owns.get(editor)!); }
		};
		drops.push(markers.onMarkerChanged(changed => {
			const addresses = new Set(changed.map(resource => resource.toString()));
			for (const [editor, own] of owns) if (addresses.has(editor.getModel()?.uri.toString() ?? '')) draw(editor, own);
		}), contexts.onDidChangeContext(event => { if (event.affectsSome(new Set([powerKey]))) refresh(); }));
		if (host.reader) drops.push(host.reader.onChange(editor => { const own = owns.get(editor); if (own) draw(editor, own); }));
		shut = () => { hide(); tipClosed(); for (const own of [...owns.values()]) own.dispose(); };
		update();
	};
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.inspectionWidget.connect', start));
	void host.run('rocketbrain.desktop.inspectionWidget.connect').catch(() => undefined);
	return {
		// Other editors are shown.
		update: () => update(),
		dispose() { shut(); update = shut = () => { }; for (const drop of drops.splice(0)) drop.dispose(); },
	};
}
// END ROCKETBRAIN INSPECTION WIDGET
