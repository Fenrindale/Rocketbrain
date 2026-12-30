import { toolPlaces } from './rocketbrainToolWindowHalves.js';
import type { ToolSide, ToolWindowHalves } from './rocketbrainToolWindowHalves.js';

// BEGIN ROCKETBRAIN TOOL WINDOW SIZES
// Appearance > Tool Windows of IntelliJ IDEA 2026.3 and DataGrip 2026.3 (docs/desktop-05590-tool-window-sizes.md). Side by side, the window of the
// first place stands left and the one of the second place right, each with a width of its own, and the side is as wide as both. With Remember
// size each window comes back with the size it had, else the windows of a place share one. Code OSS knows one size for each side.
export const toolWindowSettings = { left: 'rocketbrain.toolWindows.sideBySideLeft', right: 'rocketbrain.toolWindows.sideBySideRight', widescreen: 'rocketbrain.toolWindows.widescreen', remember: 'rocketbrain.toolWindows.rememberSize' } as const;
export interface ToolWindowSizeOptions { readonly left: boolean; readonly right: boolean; readonly remember: boolean }

type SizesMode = 'java' | 'database';
interface KeptSizes { places: Record<string, number>; windows: Record<string, number> }
const sizesStorageKey = 'rocketbrain.workbench.toolWindowSizes', allSides: readonly ToolSide[] = ['left', 'right', 'bottom'];
/** The width of a second window that was never beside another one, and what a size can be at all. */
const usualWidth = 340, smallest = 60, largest = 10000;

export interface ToolWindowSizesHost {
	readonly storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
	mode(): SizesMode;
	options(): ToolWindowSizeOptions;
	/** The container that a side shows, or nothing while the side is hidden. */
	shown(side: ToolSide): string | undefined;
	/** The width of a side, or the height of the lower one. A maximized one has the size that it goes back to. */
	size(side: ToolSide): number | undefined;
	setSize(side: ToolSide, size: number): void;
	/** The part of the width that the last window of a container has, and how to set it. */
	share(container: string): number | undefined;
	setShare(container: string, share: number): void;
	/** Draws a container again, whose windows stand otherwise now. */
	layOut(container: string): void;
}

export function createToolWindowSizes(halves: ToolWindowHalves, host: ToolWindowSizesHost) {
	const read = (): Record<SizesMode, KeptSizes> => {
		const take = (value: unknown): KeptSizes => {
			const sizes = (from: unknown) => Object.fromEntries(Object.entries(from && typeof from === 'object' ? from : {}).filter(([id, size]) => id.length < 200 && typeof size === 'number' && size >= smallest && size <= largest).slice(0, 200)) as Record<string, number>;
			const own = value as Partial<KeptSizes> | null | undefined; return { places: sizes(own?.places), windows: sizes(own?.windows) };
		};
		try { const value = JSON.parse(host.storage?.getItem(sizesStorageKey) ?? '{}') as Partial<Record<SizesMode, unknown>> | null; return { java: take(value?.java), database: take(value?.database) }; } catch { return { java: take(undefined), database: take(undefined) }; }
	};
	const saved = read(), save = () => { try { host.storage?.setItem(sizesStorageKey, JSON.stringify(saved)); } catch { /* This window still has them. */ } };
	let options = host.options(), arranging = 0;
	const isBeside = (side: ToolSide, container: string) => side !== 'bottom' && options[side] && !!halves.inside(container).second;
	const placeKey = (side: ToolSide, id: string) => `${side} ${halves.isSecond(id) ? 'second' : 'first'}`;
	const keep = (side: ToolSide, id: string, size: number) => {
		if (!(size >= smallest && size <= largest)) return;
		const own = saved[host.mode()]; own.places[placeKey(side, id)] = Math.round(size); if (options.remember) own.windows[id] = Math.round(size); else own.windows = {};
	};
	const wanted = (side: ToolSide, id: string): number | undefined => { const own = saved[host.mode()]; return (options.remember ? own.windows[id] : undefined) ?? own.places[placeKey(side, id)]; };
	/** Takes the sizes that the windows of a side have now. */
	const measure = (side: ToolSide) => {
		const container = arranging ? undefined : host.shown(side), total = container && host.size(side); if (!container || !total) return;
		const { first, second } = halves.inside(container), share = isBeside(side, container) ? host.share(container) : undefined; if (!first) return;
		// Of two windows one above the other, the first one has the width.
		if (second && share !== undefined) keep(side, second, total * share);
		keep(side, first, second && share !== undefined ? total * (1 - share) : total); save();
	};
	/** Gives the windows of a side the sizes that they had. */
	const settle = (side: ToolSide, isTurned = false) => {
		const container = arranging ? undefined : host.shown(side); if (!container) return;
		const { first, second } = halves.inside(container), beside = isBeside(side, container); if (!first) return;
		if (!isTurned && !options.remember && (side === 'bottom' || !options[side])) return;
		const now = host.size(side) ?? 0, one = wanted(side, first) ?? now, other = beside ? wanted(side, second!) ?? usualWidth : 0;
		if (Math.abs(one + other - now) > 1) host.setSize(side, one + other);
		if (beside || isTurned) host.layOut(container);
		if (beside) host.setShare(container, other / (one + other)); else if (isTurned && second) halves.settleShare(container);
	};
	/** The side keeps its size, and its two windows have their parts of it. */
	const divide = (side: ToolSide) => {
		const container = host.shown(side); if (!container || !isBeside(side, container)) return;
		const { first, second } = halves.inside(container), one = wanted(side, first!) ?? usualWidth, other = wanted(side, second!) ?? usualWidth;
		host.layOut(container); host.setShare(container, other / (one + other));
	};
	const measureAll = () => { for (const side of allSides) measure(side); };
	return {
		/** The places of the windows, with the sizes that come along as one opens or closes. The service of the views asks these. */
		places: {
			...halves,
			opening(kind: 'view' | 'container', id: string): ReturnType<ToolWindowHalves['opening']> {
				const side = halves.sideFor(kind, id); if (side && !halves.stays(kind, id)) measure(side);
				const place = halves.opening(kind, id); return side ? { ...place, then: () => { place.then?.(); settle(side); } } : place;
			},
			closing(kind: 'view' | 'container', id: string): boolean {
				const side = halves.sideFor(kind, id); if (side) measure(side);
				const isDone = halves.closing(kind, id); if (isDone && side) settle(side); return isDone;
			},
			move(id: string, name: keyof typeof toolPlaces): boolean { measureAll(); return halves.move(id, name); },
			reset(mode = host.mode()) { halves.reset(mode); saved[mode] = { places: {}, windows: {} }; save(); },
			beside: (container: string) => allSides.some(side => host.shown(side) === container && isBeside(side, container)),
		},
		/** The user has given a side another size. */
		measured: measureAll,
		/** A layout comes with the sizes of its sides. */
		async arrange<T>(work: () => Promise<T>): Promise<T> {
			arranging++;
			try { return await work(); } finally { arranging--; if (!arranging) { for (const side of allSides) divide(side); measureAll(); } }
		},
		/** The settings have changed. */
		changed() {
			const next = host.options(), before = options; if (next.left === before.left && next.right === before.right && next.remember === before.remember) return;
			measureAll(); options = next;
			for (const side of ['left', 'right'] as const) if (next[side] !== before[side]) settle(side, true);
		},
		/** Tells when the edge of a side was dragged. */
		watch(document: Document): { dispose(): void } {
			let isEdge = false;
			const down = (event: Event) => { isEdge = !!(event.target as Element | null)?.closest?.('.monaco-sash'); }, up = () => { if (isEdge) { isEdge = false; document.defaultView?.setTimeout(measureAll, 0); } };
			document.addEventListener('pointerdown', down, true); document.addEventListener('pointerup', up, true);
			return { dispose: () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); } };
		},
	};
}
export type ToolWindowSizes = ReturnType<typeof createToolWindowSizes>;
// END ROCKETBRAIN TOOL WINDOW SIZES
