// BEGIN ROCKETBRAIN TOOL WINDOW MODES
// View Mode of the tool windows: Dock Pinned, Dock Unpinned, Undock, Float and Window (docs/desktop-06020-tool-windows-apart.md). A window that is
// not docked takes the whole composite that Code OSS made for it, its views with their state, into a frame of its own: above the editor of the main
// window, or in a window of its own. The service of the views asks here (desktop/tool-window-places.cjs), so a command, a key or an extension that
// opens, closes or asks for the window finds it where it is.
import type { ToolWindowViewMode } from './rocketbrainToolWindowLayouts.js';

type ApartMode = 'undock' | 'float' | 'window';
export interface ApartBounds { x: number; y: number; width: number; height: number }
interface ApartAction { readonly id: string; readonly label: string; readonly tooltip?: string; readonly class?: string; readonly enabled?: boolean; readonly checked?: boolean; readonly actions?: readonly ApartAction[]; run?(): unknown }
/** What a tool window is for Code OSS: its container with the views in it. */
export interface ApartComposite {
	getContainer?(): HTMLElement | undefined;
	setVisible(visible: boolean): void;
	focus(): void;
	openView?(id: string, focus?: boolean): unknown;
	getViewPaneContainer?(): unknown;
	getActions?(): readonly ApartAction[];
	onTitleAreaUpdate?(listener: () => void): { dispose(): void };
}
/** A window of the system. Its dispose closes it at once. */
export interface ApartWindow {
	readonly container: HTMLElement; readonly window: Window;
	readonly whenStylesHaveLoaded?: Promise<unknown>;
	createState(): { bounds?: Partial<ApartBounds> };
	onBeforeUnload(listener: () => void): { dispose(): void }; onUnload(listener: () => void): { dispose(): void }; onDidLayout?(listener: () => void): { dispose(): void };
	dispose(): void;
}
export interface ToolWindowModesHost {
	readonly root: HTMLElement;
	readonly storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void } | undefined;
	mode(): 'java' | 'database';
	tools(): Iterable<{ id: string; label: string; kind: 'view' | 'container' }>;
	/** The container that a tool window stands in now. */
	containerOf(id: string): string | undefined;
	/** The side of the main window where it is docked, as Code OSS names its part. */
	partOf(id: string): string | undefined;
	/** Opens it alone at its side, closes it again and gives what Code OSS made for it. */
	take(id: string): Promise<ApartComposite | undefined>;
	/** Opens it at its side, or closes it there. */
	dock(id: string): Promise<unknown>; undock(id: string): Promise<unknown>;
	isDocked(id: string): boolean;
	/** Whether the focus is in the window at its side. */
	hasFocus(id: string): boolean;
	layOut(composite: ApartComposite, width: number, height: number): void;
	/** The size that the window has while it is docked. */
	size(part: string): { width: number; height: number };
	isRight(part: string): boolean;
	open(options: { bounds: Partial<ApartBounds>; mode: 'float' | 'window'; label: string }): Promise<ApartWindow>;
	readonly styles: string;
	menu(options: HTMLButtonElement, id: string, point?: { x: number; y: number }, place?: 'header' | 'tab' | 'fixedTab'): void;
	actions(anchor: HTMLElement, rows: readonly { title: string; run(): void; disabled?: boolean }[]): void;
	/** True while the app closes: its windows go with it and come back with it. */
	isEnding(): boolean;
	isMenuOpen(): boolean;
	/** A window that came, went or has the focus now. */
	changed(): void; focused(frame: HTMLElement): void; moved?(id: string): void;
	keep(): void;
	/** Back to the editor. */
	editor(): void;
	say(error: unknown): void;
}
interface SavedMode { mode: ToolWindowViewMode; open?: boolean; bounds?: ApartBounds }
export type SavedModes = Record<string, SavedMode>;
interface ApartFrame { id: string; mode: ApartMode; workspace: 'java' | 'database'; root: HTMLElement; body: HTMLElement; title: HTMLElement; options: HTMLButtonElement; composite: ApartComposite; box: HTMLElement; part: string; own?: ApartWindow; end: (() => void)[] }

export const toolWindowModesStorageKey = 'rocketbrain.workbench.toolWindowViewModes.v1';
const modeNames = new Set<string>(['dock-pinned', 'dock-unpinned', 'undock', 'float', 'window']);
export const isApartMode = (mode: string | undefined): mode is ApartMode => mode === 'undock' || mode === 'float' || mode === 'window';
const wholeBounds = (value: Partial<ApartBounds> | undefined): ApartBounds | undefined => value && [value.x, value.y, value.width, value.height].every(Number.isFinite) && value.width! >= 100 && value.height! >= 80 ? { x: value.x!, y: value.y!, width: value.width!, height: value.height! } : undefined;
export function readSavedModes(value: unknown): SavedModes {
	const made: SavedModes = {}; if (!value || typeof value !== 'object' || Array.isArray(value)) return made;
	for (const [id, saved] of Object.entries(value as Record<string, Partial<SavedMode> | null>)) {
		if (id.length > 200 || !saved || !modeNames.has(saved.mode as string)) continue; const bounds = wholeBounds(saved.bounds);
		made[id] = { mode: saved.mode!, ...saved.open === true ? { open: true } : {}, ...bounds ? { bounds } : {} };
	}
	return made;
}

/** The button of a window of its own that puts it back to its side. */
export function dockButton(document: Document, className: string, dock: () => void): HTMLButtonElement {
	const button = document.createElement('button'); button.type = 'button'; button.className = className + ' codicon codicon-screen-normal'; button.title = 'Dock'; button.setAttribute('aria-label', 'Dock');
	button.addEventListener('click', event => { event.stopPropagation?.(); dock(); }); return button;
}

/** A choice that each tool window has for itself in both modes. */
export function createToolMarks(storage: ToolWindowModesHost['storage'], key: string, mode: () => 'java' | 'database') {
	const marks: Record<'java' | 'database', Set<string>> = { java: new Set(), database: new Set() };
	try { const value = JSON.parse(storage?.getItem(key) ?? '{}') as Record<string, unknown> | null; for (const own of ['java', 'database'] as const) { const list = value?.[own]; if (Array.isArray(list)) for (const id of list.slice(0, 200)) if (typeof id === 'string' && id.length <= 200) marks[own].add(id); } } catch { /* None is marked. */ }
	const save = () => { try { storage?.setItem(key, JSON.stringify({ java: [...marks.java], database: [...marks.database] })); } catch { /* This window still has them. */ } };
	return {
		has: (id: string) => marks[mode()].has(id),
		set(id: string, isOn: boolean) { const own = marks[mode()]; if (own.has(id) === isOn) return; if (isOn) own.add(id); else own.delete(id); save(); },
		clear() { const own = marks[mode()]; if (own.size) { own.clear(); save(); } },
	};
}

export function createToolWindowModes(host: ToolWindowModesHost) {
	const document = host.root.ownerDocument, page = document.defaultView!;
	const saved: Record<'java' | 'database', SavedModes> = { java: {}, database: {} };
	try { const value = JSON.parse(host.storage?.getItem(toolWindowModesStorageKey) ?? '{}') as Record<string, unknown> | null; for (const mode of ['java', 'database'] as const) saved[mode] = readSavedModes(value?.[mode]); } catch { /* Every window is docked. */ }
	const save = () => { try { host.storage?.setItem(toolWindowModesStorageKey, JSON.stringify(saved)); } catch { /* This window still has them. */ } };
	const frames = new Map<string, ApartFrame>(), passing = new Set<string>(); let chain: Promise<unknown> = Promise.resolve(), check: number | undefined;
	const now = () => saved[host.mode()], modeOf = (id: string): ToolWindowViewMode => now()[id]?.mode ?? 'dock-pinned', tool = (id: string) => [...host.tools()].find(item => item.id === id);
	/** The tool window that a container or a view belongs to. */
	const toolOf = (kind: 'view' | 'container', id: string) => tool(id)?.id ?? [...host.tools()].find(item => item.kind === 'view' ? kind === 'container' && host.containerOf(item.id) === id : kind === 'view' && host.containerOf(id) === item.id)?.id;
	const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const next = chain.then(work); chain = next.catch(() => undefined); return next; };
	const keepBounds = (frame: ApartFrame) => { const bounds = wholeBounds(frame.own?.createState().bounds), entry = saved[frame.workspace][frame.id]; if (bounds && entry) { entry.bounds = bounds; save(); } };
	const setOpen = (id: string, open: boolean, workspace = host.mode()) => { const entry = saved[workspace][id]; if (!entry) return; if (open) entry.open = true; else delete entry.open; save(); };

	const layOut = (frame: ApartFrame) => { const box = frame.body.getBoundingClientRect(); if (box.width > 0 && box.height > 0) host.layOut(frame.composite, box.width, box.height); };
	const place = (frame: ApartFrame) => {
		if (frame.mode !== 'undock') return; const isLower = frame.part === 'workbench.parts.panel', size = host.size(frame.part), { style, classList } = frame.root;
		classList.toggle('rb-project-detached-right', !isLower && host.isRight(frame.part)); classList.toggle('rb-project-detached-bottom', isLower);
		style.width = isLower ? '' : Math.max(220, size.width) + 'px'; style.height = isLower ? Math.max(200, size.height) + 'px' : '';
	};
	const focus = (frame: ApartFrame) => { frame.composite.focus(); if (!frame.root.contains(frame.root.ownerDocument.activeElement)) frame.root.focus(); frame.own?.window.focus(); };
	const drawActions = (frame: ApartFrame, place: HTMLElement) => {
		place.replaceChildren(...(frame.composite.getActions?.() ?? []).filter(action => action.label && action.id !== 'vs.actions.separator').map(action => {
			const button = document.createElement('button'); button.type = 'button'; button.className = 'rb-apart-action ' + (action.class || 'codicon codicon-ellipsis'); button.title = action.tooltip || action.label; button.setAttribute('aria-label', action.label); button.disabled = action.enabled === false;
			if (action.checked !== undefined) button.setAttribute('aria-pressed', String(action.checked));
			button.addEventListener('click', () => { if (action.actions?.length) host.actions(button, action.actions.filter(row => row.label && row.id !== 'vs.actions.separator').map(row => ({ title: row.label, disabled: row.enabled === false, run: () => void Promise.resolve(row.run?.()).catch(host.say) }))); else void Promise.resolve(action.run?.()).catch(host.say); });
			return button;
		}));
	};
	/** Takes the views out of their frame. Code OSS finds them as it left them: not to be seen and not on the page. */
	const release = (frame: ApartFrame, isGone = false) => {
		if (frames.get(frame.id) !== frame) return; if (!isGone) keepBounds(frame); frames.delete(frame.id);
		for (const end of frame.end.splice(0)) end();
		try { frame.composite.setVisible(false); } catch (error) { host.say(error); } frame.box.remove(); frame.box.style.display = 'none'; frame.root.remove(); if (!isGone) frame.own?.dispose();
		host.changed();
	};
	const create = async (id: string, mode: ApartMode): Promise<ApartFrame | undefined> => {
		const known = tool(id), workspace = host.mode(); if (!known) return undefined; let composite: ApartComposite | undefined;
		passing.add(id); try { composite = await host.take(id); } finally { passing.delete(id); }
		const box = composite?.getContainer?.(), part = host.partOf(id); if (!composite || !box || !part || host.mode() !== workspace) return undefined;
		const make = (tag: string, className: string) => { const element = document.createElement(tag); element.className = className; return element; };
		// The frame has the looks of a side of Code OSS: the header and the views find the rules that they have there.
		const root = make('section', 'part ' + part.slice(part.lastIndexOf('.') + 1) + ' pane-composite-part rb-project-detached rb-apart rb-project-' + mode + ' rb-tool-window-active'), title = make('div', 'composite title'), name = make('div', 'title-label'), heading = make('h2', ''), actions = make('div', 'title-actions rb-apart-actions'), body = make('div', 'content rb-apart-body');
		root.tabIndex = -1; root.setAttribute('aria-label', known.label + ' tool window'); heading.textContent = known.label; name.append(heading);
		const button = (className: string, label: string) => { const made = make('button', className) as HTMLButtonElement; made.type = 'button'; made.title = label; made.setAttribute('aria-label', label); return made; };
		const options = button('rb-tool-header-options codicon codicon-ellipsis', 'Options for ' + known.label), hide = button('rb-tool-header-hide codicon codicon-remove', 'Hide'); options.setAttribute('aria-haspopup', 'menu');
		title.append(name, actions, ...mode === 'undock' ? [] : [dockButton(document, 'rb-apart-action rb-apart-dock', () => void api.set(id, 'dock-pinned').catch(host.say))], options, hide); root.append(title, body);
		const frame: ApartFrame = { id, mode, workspace, root, body, title, options, composite, box, part, end: [] };
		const away = () => void api.hide(id).catch(host.say);
		options.addEventListener('click', event => { event.stopPropagation(); host.menu(options, id); }); hide.addEventListener('click', event => { event.stopPropagation(); away(); });
		title.addEventListener('contextmenu', event => {
			const target = event.target as HTMLElement | null, tab = target?.closest?.('.rb-terminal-tab, .rb-problems-tab'); if (target?.closest?.('input, textarea')) return;
			event.preventDefault(); event.stopImmediatePropagation(); host.menu(options, id, { x: event.clientX, y: event.clientY }, !tab ? 'header' : tab.querySelector('button') ? 'tab' : 'fixedTab');
		}, true);
		root.addEventListener('keydown', event => { if (event.key !== 'Escape' || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return; event.preventDefault(); event.stopPropagation(); away(); });
		root.addEventListener('focusin', () => host.focused(root));
		if (mode === 'undock') {
			for (const other of [...frames.values()]) if (other.mode === 'undock' && other.part === part) { release(other); setOpen(other.id, false); }
			place(frame);
			// A page of an extension floats above the place of its view, and has to come after that in the page.
			const grid = Array.from(host.root.children).find(child => child.classList.contains('monaco-grid-view')); host.root.insertBefore(root, grid?.nextSibling ?? host.root.firstChild);
			const sized = () => { place(frame); layOut(frame); }; page.addEventListener('resize', sized); frame.end.push(() => page.removeEventListener('resize', sized));
		} else {
			// The first time it is as large as at its side, in the middle of the main window.
			const docked = host.size(part), width = Math.max(300, Math.round(docked.width || 440)), height = Math.max(200, Math.round(docked.height || 320)), x = Math.round(page.screenX + (page.outerWidth - width) / 2), y = Math.round(page.screenY + (page.outerHeight - height) / 2);
			const own = frame.own = await host.open({ mode, label: known.label, bounds: now()[id]?.bounds ?? { width, height, ...Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {} } });
			const closes = (event: KeyboardEvent) => { if (event.key !== 'F4' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return; event.preventDefault(); event.stopImmediatePropagation(); own.dispose(); };
			own.window.addEventListener('keydown', closes, true); frame.end.push(() => own.window.removeEventListener('keydown', closes, true));
			own.container.classList.add('rb-workbench'); own.container.append(root); const style = document.createElement('style'); style.className = 'rb-workbench-style'; style.textContent = host.styles; own.container.append(style); await own.whenStylesHaveLoaded;
			const gone = () => { if (frames.get(id) !== frame) return; keepBounds(frame); if (!host.isEnding()) setOpen(id, false, workspace); release(frame, true); };
			for (const listener of [own.onBeforeUnload(gone), own.onUnload(gone), own.onDidLayout?.(() => layOut(frame))]) if (listener) frame.end.push(() => listener.dispose());
		}
		frames.set(id, frame); body.append(box); box.style.display = ''; drawActions(frame, actions);
		const titled = composite.onTitleAreaUpdate?.(() => drawActions(frame, actions)); if (titled) frame.end.push(() => titled.dispose());
		const Sizes = (root.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver; if (Sizes) { const observer = new Sizes(() => layOut(frame)); observer.observe(body); frame.end.push(() => observer.disconnect()); }
		composite.setVisible(true); layOut(frame); host.moved?.(id); setOpen(id, true); host.changed(); return frame;
	};
	const show = async (id: string, wantsFocus: boolean): Promise<ApartFrame | undefined> => {
		const mode = modeOf(id); if (!isApartMode(mode)) return undefined; let frame = frames.get(id);
		if (frame && frame.mode !== mode) { release(frame); frame = undefined; }
		try { frame ??= await create(id, mode); } catch (error) { now()[id] = { ...now()[id], mode: 'dock-pinned' }; setOpen(id, false); await host.dock(id); throw error; }
		if (frame && wantsFocus) focus(frame); return frame;
	};
	const api = {
		mode: modeOf,
		isOpen: (id: string) => frames.has(id),
		frame: (id: string) => frames.get(id)?.root,
		/** The headers of the windows that are not docked, for those who put tabs into them. */
		seats: () => [...frames.values()].map(({ id, options, part, mode, own }) => ({ id, label: tool(id)?.label ?? '', options, part, mode, ...own ? { window: own } : {} })),
		/** The window that an element stands in. */
		at: (element: Element | null | undefined) => element ? [...frames.values()].find(frame => frame.root.contains(element))?.id : undefined,
		set: (id: string, mode: ToolWindowViewMode) => inTurn(async () => {
			const entry = now()[id], frame = frames.get(id); if (frame?.mode === mode) { focus(frame); return; }
			if (frame) release(frame); now()[id] = { ...entry?.bounds ? { bounds: entry.bounds } : {}, mode }; save();
			if (isApartMode(mode)) await show(id, true); else await host.dock(id);
			host.keep(); host.changed();
		}),
		show: (id: string, wantsFocus = true) => inTurn(() => show(id, wantsFocus)),
		/** Closes the window; isForNow leaves it among those that are open. */
		hide: (id: string, isForNow = false) => inTurn(async () => { const frame = frames.get(id); if (!frame) return; const hadFocus = frame.root.contains(frame.root.ownerDocument.activeElement); release(frame); if (!isForNow) setOpen(id, false); host.keep(); if (hadFocus && !isForNow) host.editor(); }),
		/** For the service of the views: what opens a window that is not docked. */
		opening(kind: 'view' | 'container', id: string): ((wantsFocus?: boolean) => Promise<unknown>) | undefined {
			const own = toolOf(kind, id); if (!own || passing.has(own) || !isApartMode(modeOf(own))) return undefined;
			return async wantsFocus => { const frame = frames.get(own) ?? await inTurn(() => show(own, false)); if (!frame) return null; if (kind === 'container') { if (wantsFocus) focus(frame); return frame.composite; } const view = frame.composite.openView?.(id, wantsFocus) ?? null; if (wantsFocus) frame.own?.window.focus(); return view; };
		},
		closing(kind: 'view' | 'container', id: string): boolean { const own = toolOf(kind, id); if (!own || !frames.has(own)) return false; void api.hide(own).catch(host.say); return true; },
		composite(container: string): ApartComposite | undefined { for (const frame of frames.values()) if (host.containerOf(frame.id) === container) return frame.composite; return undefined; },
		/** The focus went somewhere. Undock covers the editor until the editor or another tool window is used; Dock Unpinned stays only while it is used. */
		left(target: Element | null | undefined) {
			if (host.isMenuOpen()) return;
			if (target?.closest?.('.monaco-editor, .editor-group-container, .part.sidebar, .part.auxiliarybar, .part.panel')) for (const frame of [...frames.values()]) if (frame.mode === 'undock' && !frame.root.contains(target)) void api.hide(frame.id).catch(host.say);
			const loose = Object.entries(now()).filter(([id, entry]) => entry.mode === 'dock-unpinned' && host.isDocked(id)).map(([id]) => id); if (!loose.length) return;
			page.clearTimeout(check); check = page.setTimeout(() => { if (!host.isMenuOpen()) for (const id of loose) if (modeOf(id) === 'dock-unpinned' && host.isDocked(id) && !host.hasFocus(id)) void host.undock(id).catch(host.say); }, 0);
		},
		/** Before the other mode comes, and after it is there. */
		leave: () => inTurn(async () => { for (const frame of [...frames.values()]) release(frame); }),
		enter: () => inTurn(async () => { for (const [id, entry] of Object.entries(now())) if (entry.open && isApartMode(entry.mode) && tool(id) && !frames.has(id)) await show(id, false).catch(host.say); }),
		snapshot: (mode = host.mode()): SavedModes => readSavedModes(saved[mode]),
		restore: (value: unknown, mode = host.mode()) => inTurn(async () => { for (const frame of [...frames.values()]) release(frame); saved[mode] = readSavedModes(value); save(); }),
		/** Code OSS opens the last container of a side without asking, and takes the views out of the frame with it. They come back. */
		strayed() {
			for (const frame of [...frames.values()]) if (!frame.body.contains(frame.box)) {
				frames.delete(frame.id); for (const end of frame.end.splice(0)) end(); frame.root.remove(); frame.own?.dispose(); void api.show(frame.id, false).catch(host.say);
			}
		},
		layout() { for (const frame of frames.values()) { place(frame); layOut(frame); } },
		dispose() { page.clearTimeout(check); for (const frame of [...frames.values()]) release(frame); },
	};
	return api;
}
export type ToolWindowModes = ReturnType<typeof createToolWindowModes>;
// Before the workbench is there, every window is docked.
let modesInUse: ToolWindowModes | undefined;
export const toolWindowModes = () => modesInUse;
export function useToolWindowModes(modes: ToolWindowModes): { dispose(): void } { modesInUse = modes; return { dispose: () => { if (modesInUse === modes) modesInUse = undefined; modes.dispose(); } }; }
// END ROCKETBRAIN TOOL WINDOW MODES
