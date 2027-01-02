// BEGIN ROCKETBRAIN TOOL WINDOW HALVES
// IntelliJ IDEA 2026.3 and DataGrip 2026.3 have six places for tool windows: each side has two, and what stands in one stays open beside what
// stands in the other (docs/desktop-05550-tool-window-places.md). A side of Code OSS shows one view container at a time. The window of the
// second place joins the container of the first one with its view, and goes back to a container of its own when it is left alone.
export type ToolSide = 'left' | 'right' | 'bottom';
export type ToolPlaceName = 'Left Top' | 'Left Bottom' | 'Bottom Left' | 'Bottom Right' | 'Right Bottom' | 'Right Top';
export const toolPlaces: Readonly<Record<ToolPlaceName, readonly [side: ToolSide, isSecond: boolean]>> = {
	'Left Top': ['left', false], 'Left Bottom': ['left', true], 'Bottom Left': ['bottom', false], 'Bottom Right': ['bottom', true], 'Right Bottom': ['right', true], 'Right Top': ['right', false],
};
export const placeName = (side: ToolSide, isSecond: boolean): ToolPlaceName => (Object.keys(toolPlaces) as ToolPlaceName[]).find(name => toolPlaces[name][0] === side && toolPlaces[name][1] === isSecond)!;

type HalvesMode = 'java' | 'database';
/** Where the originals have a window in the second place of its side before anyone moved it. */
const secondAtFirst: Record<HalvesMode, readonly string[]> = {
	java: ['outline', 'rocketbrain.bookmarks.view', 'workbench.view.extension.rocketbrain-java-documentation', 'workbench.view.extension.rocketbrain-coverage'],
	database: ['outline', 'rocketbrain.bookmarks.view', 'workbench.view.extension.rocketbrain-db-documentation', 'workbench.view.extension.rocketbrain-db-notifications'],
};
/** The side of a window that Code OSS has in a container of others until it opens for the first time: below Project in IntelliJ IDEA and below Files in DataGrip. */
const usualSides: Record<HalvesMode, Readonly<Record<string, ToolSide>>> = { java: { outline: 'left' }, database: { outline: 'right' } };
interface SavedHalves { second: Record<string, boolean>; shares: Partial<Record<ToolSide, number>> }
const halvesStorageKey = 'rocketbrain.workbench.toolWindowHalves';
const least = 0.1;

export interface ToolWindowOfHalves { id: string; kind: 'view' | 'container' }
export interface HalvesHost {
	readonly storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
	mode(): HalvesMode;
	/** The tool windows of the bars, by the id of their container, or of their view. */
	tools(): Iterable<ToolWindowOfHalves>;
	/** The views a container was registered with, in their order, wherever they stand now. */
	registered(container: string): readonly string[];
	/** The views of a container that are to be seen now. */
	active(container: string): readonly string[];
	containerOf(view: string): string | undefined;
	defaultContainerOf(view: string): string | undefined;
	sideOf(container: string): ToolSide | undefined;
	/** The side that a container has before anyone moves it. */
	usualSideOf(container: string): ToolSide | undefined;
	/** The container that a side shows, or nothing while the side is hidden. */
	shown(side: ToolSide): string | undefined;
	join(view: string, container: string): void;
	/** Gives a view a container of its own at a side. */
	alone(view: string, side: ToolSide): void;
	moveContainer(container: string, side: ToolSide): void;
	/** The part of the room that the last view of a container has, and how to set it. */
	share(container: string): number | undefined;
	setShare(container: string, share: number): void;
	open(view: string): unknown;
	/** Whether a window leaves the main one (rocketbrainToolWindowModes.ts): it does not come along with another one of its side. */
	isApart?(id: string): boolean;
}

/** The container of Explorer holds other views than the outline: that one never goes back into it. */
const sharedContainers = new Set(['workbench.view.explorer']);

export function createToolWindowHalves(host: HalvesHost) {
	const read = (): Record<HalvesMode, SavedHalves> => {
		const empty = (): SavedHalves => ({ second: {}, shares: {} });
		try {
			const value = JSON.parse(host.storage?.getItem(halvesStorageKey) ?? '{}') as Partial<Record<HalvesMode, Partial<SavedHalves>>> | null, take = (mode: HalvesMode): SavedHalves => {
				const own = value?.[mode], made = empty(); if (!own || typeof own !== 'object') return made;
				for (const [id, isSecond] of Object.entries(own.second ?? {})) if (typeof isSecond === 'boolean' && id.length < 200) made.second[id] = isSecond;
				for (const side of ['left', 'right', 'bottom'] as const) { const share = own.shares?.[side]; if (typeof share === 'number' && share >= least && share <= 1 - least) made.shares[side] = share; }
				return made;
			};
			return { java: take('java'), database: take('database') };
		} catch { return { java: empty(), database: empty() }; }
	};
	const saved = read(), save = () => { try { host.storage?.setItem(halvesStorageKey, JSON.stringify(saved)); } catch { /* This window still has it. */ } };
	const tools = () => [...host.tools()], toolWith = (id: string) => tools().find(tool => tool.id === id);
	/** The view that a tool window is. One with several views has none: it never joins another one, and as the second one it opens over the whole side. */
	const viewOf = (tool: ToolWindowOfHalves): string | undefined => {
		if (tool.kind === 'view') return tool.id;
		const views = host.registered(tool.id), here = views.filter(view => host.containerOf(view) !== tool.id); if (here.length === 1) return here[0];
		const active = host.active(tool.id).filter(view => views.includes(view)); return active.length === 1 ? active[0] : views.length === 1 ? views[0] : undefined;
	};
	const isSecond = (id: string) => { const own = saved[host.mode()].second[id]; return own ?? secondAtFirst[host.mode()].includes(id); };
	/** The container that is a window's own: where it stands when it stands alone. */
	const ownContainer = (tool: ToolWindowOfHalves): string | undefined => { if (tool.kind === 'container') return tool.id; const container = host.defaultContainerOf(tool.id); return container && !sharedContainers.has(container) ? container : undefined; };
	/** The tool window that a container belongs to, and the one that joined it. */
	const inside = (container: string): { first?: ToolWindowOfHalves; second?: ToolWindowOfHalves } => {
		const all = tools(), here = (tool: ToolWindowOfHalves) => { const view = viewOf(tool); return !!view && host.containerOf(view) === container && host.active(container).includes(view); };
		const guest = all.find(tool => here(tool) && ownContainer(tool) !== container && host.active(container).length > 1), first = all.find(tool => tool !== guest && (tool.id === container || here(tool)));
		return { ...first ? { first } : {}, ...guest && first ? { second: guest } : {} };
	};
	/** Where a window that joined another one stands. */
	const joined = (tool: ToolWindowOfHalves): string | undefined => { const view = viewOf(tool), container = view && host.containerOf(view); return container && inside(container).second?.id === tool.id ? container : undefined; };
	const sideOf = (tool: ToolWindowOfHalves): ToolSide | undefined => { const view = viewOf(tool), container = joined(tool) ?? (tool.kind === 'container' ? tool.id : view && host.containerOf(view)); return !container ? undefined : sharedContainers.has(container) ? usualSides[host.mode()][tool.id] ?? host.sideOf(container) : host.sideOf(container); };
	const keepShare = (container: string) => { const side = host.sideOf(container), share = host.share(container); if (side && share !== undefined && share >= least && share <= 1 - least) { saved[host.mode()].shares[side] = Math.round(share * 1000) / 1000; save(); } };
	const leave = (tool: ToolWindowOfHalves) => {
		const view = viewOf(tool), container = joined(tool); if (!view || !container) return;
		const side = host.sideOf(container), own = ownContainer(tool); if (host.shown(side!) === container) keepShare(container); if (!side) return;
		if (own) { if (host.sideOf(own) !== side) host.moveContainer(own, side); host.join(view, own); } else host.alone(view, side);
	};
	const enter = (tool: ToolWindowOfHalves, container: string) => {
		const view = viewOf(tool); if (!view || host.containerOf(view) === container) return;
		host.join(view, container);
	};
	const settleShare = (container: string) => { const side = host.sideOf(container); if (side) host.setShare(container, saved[host.mode()].shares[side] ?? 0.5); };
	const toolOf = (kind: 'view' | 'container', id: string) => kind === 'container' ? toolWith(id) : toolWith(id) ?? tools().find(tool => tool.kind === 'container' && viewOf(tool) === id);
	/** The windows of the second place that open alone, as the one of the first place closes. */
	const staying = new Set<string>();

	return {
		isSecond, joined: (id: string) => { const tool = toolWith(id); return tool && joined(tool); }, viewOf: (id: string) => { const tool = toolWith(id); return tool && viewOf(tool); },
		place(id: string): ToolPlaceName | undefined { const tool = toolWith(id), side = tool && sideOf(tool); return side && placeName(side, isSecond(id)); },
		/** The two windows of a container, by their ids. */
		inside(container: string): { first?: string; second?: string } { const { first, second } = inside(container); return { ...first ? { first: first.id } : {}, ...second ? { second: second.id } : {} }; },
		/**
		 * Before a window opens. Tells the view to open where the window has joined, or will join, another one, and what is to be done once it is open:
		 * the window of the second place that was there comes along.
		 */
		opening(kind: 'view' | 'container', id: string): { view?: string; then?(): void } {
			const tool = toolOf(kind, id), view = tool && viewOf(tool); if (!tool || staying.has(tool.id) || !view && (tool.kind === 'view' || isSecond(tool.id))) return {};
			const at = joined(tool), side = sideOf(tool); if (!side) return {};
			const shown = host.shown(side), there = shown ? inside(shown) : {}, inOther = () => { const container = view && host.containerOf(view); return container && container !== tool.id ? { view } : {}; };
			if (shown && (at === shown || there.first?.id === tool.id)) return inOther();
			if (at) leave(tool);
			if (view && isSecond(tool.id) && shown && there.first && !isSecond(there.first.id)) { if (there.second) leave(there.second); enter(tool, shown); return { view, then: () => settleShare(shown) }; }
			if (view && sharedContainers.has(host.containerOf(view) ?? '')) host.alone(view, side);
			if (view && isSecond(tool.id)) return inOther();
			// What stood in the second place of this window the last time is gone since.
			const own = view ? host.containerOf(view) : tool.id, old = own ? inside(own).second : undefined, kept = [there.second, there.first && isSecond(there.first.id) ? there.first : undefined].find(other => other && !host.isApart?.(other.id));
			if (old && old.id !== kept?.id) leave(old);
			if (!kept || !viewOf(kept) || !own) return inOther();
			return { ...inOther(), then: () => { if (joined(kept)) leave(kept); enter(kept, own); settleShare(own); } };
		},
		/** Opens a window over its whole side, also where the other one of the side would stay. */
		async openAlone(id: string, open: () => Promise<unknown>): Promise<void> {
			const tool = toolWith(id), view = tool && viewOf(tool); if (!tool) return; if (joined(tool)) leave(tool);
			const side = sideOf(tool), own = view ? host.containerOf(view) : tool.id, other = own && inside(own).second; if (other && other.id !== id) leave(other);
			if (view && side && sharedContainers.has(own ?? '')) host.alone(view, side); const isNew = !staying.has(id); staying.add(id);
			try { await open(); } finally { if (isNew) staying.delete(id); }
		},
		/** Whether another window stands beside this one once it is open. */
		accompanied(id: string): boolean {
			const tool = toolWith(id), side = tool && sideOf(tool), shown = side && host.shown(side); if (!tool || !shown) return false;
			const { first, second } = inside(shown), other = second ?? first; if (first?.id === tool.id || second?.id === tool.id) return !!second;
			return !!other && isSecond(other.id) !== isSecond(tool.id) && !!viewOf(isSecond(tool.id) ? tool : other);
		},
		/**
		 * A window that a mode has at another side goes back to where Code OSS had it, when a mode comes with its usual layout. One that was
		 * dragged into the container of another window stays there.
		 */
		goHome() {
			for (const [id, side] of Object.entries(usualSides[host.mode()])) {
				const tool = toolWith(id), container = tool && host.containerOf(id), home = tool && host.defaultContainerOf(id);
				if (tool && container && home && container !== home && sideOf(tool) !== side && (joined(tool) || !tools().some(other => other.kind === 'container' && other.id === container))) host.join(id, home);
			}
		},
		/** The usual layout of a mode: every window with a container of its own goes back into it, and with it to the side where that one is at first. */
		bringBack() {
			for (const tool of tools()) {
				if (joined(tool)) leave(tool);
				const own = ownContainer(tool), side = own && host.usualSideOf(own), view = viewOf(tool); if (!own || !side) continue;
				if (host.sideOf(own) !== side) host.moveContainer(own, side); if (view && host.containerOf(view) !== own) host.join(view, own);
			}
		},
		/** Before a window closes. True when it is done: the other one of the side stays open. */
		closing(kind: 'view' | 'container', id: string): boolean {
			const tool = toolOf(kind, id), at = tool && joined(tool); if (!tool) return false;
			if (at) { leave(tool); return true; }
			const view = viewOf(tool), container = tool.kind === 'container' && !view ? tool.id : view && host.containerOf(view), side = container && host.sideOf(container), other = container && side && host.shown(side) === container ? inside(container).second : undefined;
			if (!other) return false;
			leave(other); staying.add(other.id); void Promise.resolve(host.open(viewOf(other)!)).catch(() => undefined).then(() => staying.delete(other.id)); return true;
		},
		/** Puts a window into another place. True when its side is another one now. */
		move(id: string, name: ToolPlaceName): boolean {
			const tool = toolWith(id), [side, second] = toolPlaces[name]; if (!tool) return false;
			const before = sideOf(tool), view = viewOf(tool), at = joined(tool), container = at ?? (view && host.containerOf(view)) ?? tool.id, other = at ? undefined : inside(container).second;
			if (at) leave(tool); else if (other) leave(other);
			saved[host.mode()].second[id] = second; save();
			if (before === side && !sharedContainers.has(view && host.containerOf(view) || '')) return false;
			const own = ownContainer(tool); if (own) { host.moveContainer(own, side); if (view && host.containerOf(view) !== own) host.join(view, own); } else if (view) host.alone(view, side);
			return true;
		},
		/** The side of the window that a view or a container belongs to. */
		sideFor(kind: 'view' | 'container', id: string): ToolSide | undefined { const tool = toolOf(kind, id); return tool && sideOf(tool); },
		/** Whether a window opens only because the other one of its side has closed. */
		stays(kind: 'view' | 'container', id: string): boolean { return staying.has(toolOf(kind, id)?.id ?? ''); },
		/** The room of the two windows of a side, when the user has changed it. */
		keepShare,
		settleShare,
		/** Each window goes back into a container of its own, before a layout comes back. */
		separate() { for (const tool of tools()) if (joined(tool)) leave(tool); },
		/** What a layout with a name keeps, and how it comes back. */
		snapshot: (): SavedHalves => ({ second: { ...saved[host.mode()].second }, shares: { ...saved[host.mode()].shares } }),
		restore(value: Partial<SavedHalves> | undefined, mode = host.mode()) { if (!value?.second) return; saved[mode] = { second: { ...value.second }, shares: { ...value.shares } }; save(); },
		reset(mode = host.mode()) { saved[mode] = { second: {}, shares: {} }; save(); },
	};
}
export type ToolWindowHalves = ReturnType<typeof createToolWindowHalves>;

/**
 * What this window wrote into the storage of its profile. Code OSS tells every window of a change there, a moment later also the one that made
 * it. When that one has changed the same value again by then, the old value would come back as if another window had chosen it, and with it the
 * tool windows would go back to where they were.
 */
export function createOwnWrites(now: () => number = () => Date.now()) {
	const lateFor = 10_000;
	let written: { value: string; at: number }[] = [];
	return {
		wrote(value: string): void { written = [...written.filter(entry => now() - entry.at < lateFor), { value, at: now() }]; },
		/** Whether a value that comes from outside is only an earlier one of this window. */
		isLate(value: string): boolean { return written.some(entry => entry.value === value && now() - entry.at < lateFor); },
		/** Another window has made a change: from here on its values count. */
		forget(): void { written = []; },
	};
}
// The service of the views asks here (desktop/tool-window-places.cjs). Before the workbench is there, nobody has a place.
type PlacesInUse = ToolWindowHalves & { beside?(container: string): boolean };
let placesInUse: PlacesInUse | undefined;
export const toolWindowPlaces = () => placesInUse;
export function useToolWindowPlaces(places: PlacesInUse): { dispose(): void } { placesInUse = places; return { dispose: () => { if (placesInUse === places) placesInUse = undefined; } }; }
// END ROCKETBRAIN TOOL WINDOW HALVES
