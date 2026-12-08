// BEGIN ROCKETBRAIN TOOL WINDOW LAYOUTS
// The saved view state is independent of the fixed Code OSS sidebar/panel grid.
// Keep the serialized shape small and validate profile data before applying it.
export type ToolWindowViewMode = 'dock-pinned' | 'dock-unpinned' | 'undock' | 'float' | 'window';
export type ToolWindowId = 'project' | 'run' | 'database';
export interface DetachedToolWindowBounds { x: number; y: number; width: number; height: number }
export interface ToolWindowLayoutState {
	viewMode: ToolWindowViewMode;
	detachedOpen: boolean;
	detachedBounds?: DetachedToolWindowBounds;
}
export type ToolWindowLayouts = Partial<Record<ToolWindowId, ToolWindowLayoutState>>;
type CaptureInput = readonly [ToolWindowViewMode, boolean, unknown];
export const projectToolWindowViewModes: readonly { id: ToolWindowViewMode; label: string }[] = [
	{ id: 'dock-pinned', label: 'Dock Pinned' },
	{ id: 'dock-unpinned', label: 'Dock Unpinned' },
	{ id: 'undock', label: 'Undock' },
	{ id: 'float', label: 'Float' },
	{ id: 'window', label: 'Window' },
];
const modes = new Set(projectToolWindowViewModes.map(option => option.id));

function validBounds(value: unknown): DetachedToolWindowBounds | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const bounds = value as Partial<DetachedToolWindowBounds>;
	if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
		!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) ||
		bounds.width! < 200 || bounds.height! < 200 || bounds.width! > 10000 || bounds.height! > 10000) return undefined;
	return { x: bounds.x!, y: bounds.y!, width: bounds.width!, height: bounds.height! };
}

function validState(value: unknown): ToolWindowLayoutState | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const state = value as Partial<ToolWindowLayoutState>;
	if (!modes.has(state.viewMode!)) return undefined;
	return {
		viewMode: state.viewMode!,
		detachedOpen: (state.viewMode === 'undock' || state.viewMode === 'float' || state.viewMode === 'window') && state.detachedOpen === true,
		detachedBounds: validBounds(state.detachedBounds),
	};
}

export function captureToolWindowLayouts(mode: 'java' | 'database', input: (id: ToolWindowId) => CaptureInput): ToolWindowLayouts {
	const result: ToolWindowLayouts = {};
	for (const id of mode === 'java' ? ['project', 'run'] as const : ['database'] as const) {
		const [viewMode, detachedOpen, bounds] = input(id);
		result[id] = { viewMode, detachedOpen, detachedBounds: validBounds(bounds) };
	}
	return result;
}

export function readToolWindowLayouts(mode: 'java' | 'database', snapshot: {
	toolWindows?: ToolWindowLayouts;
	projectViewMode?: ToolWindowViewMode;
	projectDetachedOpen?: boolean;
}): ToolWindowLayouts {
	return mode === 'java' ? {
		project: validState(snapshot.toolWindows?.project ?? (snapshot.projectViewMode
			? { viewMode: snapshot.projectViewMode, detachedOpen: snapshot.projectDetachedOpen } : undefined)),
		run: validState(snapshot.toolWindows?.run),
	} : { database: validState(snapshot.toolWindows?.database) };
}
// END ROCKETBRAIN TOOL WINDOW LAYOUTS
