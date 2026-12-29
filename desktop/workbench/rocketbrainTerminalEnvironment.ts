import type { ISecretStorageProvider } from '../../platform/secrets/common/secrets.js';
import type { IWorkspace } from '../../platform/workspace/common/workspace.js';

// BEGIN ROCKETBRAIN TERMINAL ENVIRONMENT
// Only the settings dialog and local shell launcher read these project-specific
// overrides. No settings.json, command argument, launch profile or history entry.
export interface TerminalVariables {
	include: boolean;
	rows: { name: string; value: string }[];
}
interface TerminalProject { key: string; folder: string }
export function terminalProject(workspace: IWorkspace, trusted: boolean): TerminalProject | undefined {
	if (!trusted || workspace.configuration || workspace.folders.length !== 1 || !/^[0-9a-f]{16,64}$/i.test(workspace.id)) return;
	const uri = workspace.folders[0].uri;
	if (uri.scheme !== 'file' || uri.authority || uri.query || uri.fragment) return;
	return { key: `rocketbrain.terminal.variables.v1.${workspace.id}`, folder: uri.toString() };
}
export function validTerminalVariables(input: TerminalVariables): boolean {
	if (typeof input?.include !== 'boolean' || !Array.isArray(input.rows) || input.rows.length > 128) return false;
	const seen = new Set<string>();
	let length = 0;
	for (const row of input.rows) {
		if (typeof row?.name !== 'string' || !/^[a-z_][a-z_0-9.()-]{0,127}$/i.test(row.name) ||
			typeof row.value !== 'string' || /[\0\r\n]/.test(row.value) || row.value.length > 8192) return false;
		const name = row.name.toUpperCase();
		if (seen.has(name) || /^(?:__PROTO__|CONSTRUCTOR|PROTOTYPE|VSCODE_.*|ELECTRON_.*)$/.test(name)) return false;
		seen.add(name);
		length += name.length + row.value.length + 2;
	}
	return length <= 16384;
}
const unavailableVariables = () => new Error('Cannot read or update terminal variables for this project. Reopen Settings and check workspace trust and secret storage.');
export async function readTerminalVariables(store: ISecretStorageProvider, project: TerminalProject, current: () => TerminalProject | undefined) {
	const check = () => {
		const active = current();
		if (project.key !== active?.key || project.folder !== active.folder) throw unavailableVariables();
	};
	const get = async () => {
		check();
		let raw: string | undefined;
		try { raw = await store.get(project.key); } catch { throw unavailableVariables(); }
		check();
		return raw;
	};
	let original = await get();
	let saved: TerminalVariables = { include: true, rows: [] };
	if (original !== undefined) {
		try {
			if (original.length > 128 * 1024 || store.type !== 'persisted') throw unavailableVariables();
			const value = JSON.parse(original);
			if (value.folder !== project.folder || !validTerminalVariables(value)) throw unavailableVariables();
			saved = { include: value.include, rows: value.rows.map(({ name, value }: { name: string; value: string }) => ({ name, value })) };
		} catch { throw unavailableVariables(); }
	}
	return {
		check, get saved() { return saved; },
		async save(next: TerminalVariables) {
			if (!validTerminalVariables(next) || await get() !== original || store.type !== 'persisted') throw unavailableVariables();
			check();
			const raw = next.include && !next.rows.length ? undefined : JSON.stringify({ folder: project.folder, include: next.include, rows: next.rows });
			try {
				if (raw === undefined) await store.delete(project.key);
				else await store.set(project.key, raw);
			} catch { throw unavailableVariables(); }
			check();
			if (await get() !== raw) throw unavailableVariables();
			original = raw;
			saved = next;
		}
	};
}

// Windows environment keys are case-insensitive. Do not expand project values
// through the configuration resolver, or mutate a shared environment object.
export function mergeTerminalVariables(env: Record<string, string | undefined>, variables: TerminalVariables) {
	const keys = new Set(variables.rows.map(row => row.name.toUpperCase()));
	const result = { ...env };
	for (const name of Object.keys(result)) if (keys.has(name.toUpperCase())) delete result[name];
	for (const { name, value } of variables.rows) result[name] = value;
	return result;
}

// One draft belongs to one Settings dialog. Rebuilding the page reattaches
// controls to the same read; closing it invalidates any pending result.
export function terminalVariablesPage(store: ISecretStorageProvider, host: {
	project(): TerminalProject | undefined;
	editable(): boolean;
	edit(initial: TerminalVariables): Promise<TerminalVariables | undefined>;
	child(): (() => void) | undefined;
	status(message: string, redraw?: boolean): void;
}) {
	let draft: TerminalVariables | undefined;
	let state: Awaited<ReturnType<typeof readTerminalVariables>> | undefined;
	let loading: ReturnType<typeof readTerminalVariables> | undefined;
	let editor: (() => void) | undefined;
	let closed = false;
	const project = () => closed ? undefined : host.project();
	const close = () => {
		closed = true;
		draft = undefined; state = undefined; loading = undefined;
		editor?.(); editor = undefined;
	};
	const invalidate = () => {
		if (closed || !loading) return;
		close();
		host.status('Project or trust changed. Reopen Settings to edit terminal variables.', true);
	};
	return {
		close, invalidate,
		get dirty() { return !!draft; },
		reset() { draft = undefined; },
		async save() {
			if (!state || !draft) throw unavailableVariables();
			await state.save(draft);
			draft = undefined;
		},
		attach(summary: HTMLInputElement, edit: HTMLButtonElement, description: string) {
			const refresh = () => {
				const values = draft ?? state?.saved;
				summary.disabled = edit.disabled = !values || !project() || store.type !== 'persisted';
				summary.value = summary.disabled ? '' : values?.rows.map(row => `${row.name}=••••`).join(';') ?? '';
				edit.title = summary.title = summary.disabled ? 'Open one trusted local folder with secure storage available.' : description;
			};
			refresh();
			const owner = project();
			if (owner && !state) {
				const pending = loading ??= readTerminalVariables(store, owner, project);
				void pending.then(result => {
					if (pending !== loading) return;
					state = result; refresh();
				}, () => {
					if (pending === loading) host.status('Could not load terminal variables. Reopen Settings to retry.');
				});
			}
			const open = async () => {
				const record = state;
				if (!record || edit.disabled || !host.editable()) return;
				try {
					record.check();
					const dialog = host.edit(draft ?? record.saved);
					editor = host.child();
					const next = await dialog;
					if (!next || record !== state) return;
					record.check();
					draft = JSON.stringify(next) === JSON.stringify(record.saved) ? undefined : next;
					refresh(); host.status('');
				} catch { invalidate(); }
				finally { editor = undefined; }
			};
			edit.addEventListener('click', () => { void open(); });
			summary.addEventListener('keydown', event => {
				if (event.key !== 'Enter' || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
				event.preventDefault(); event.stopPropagation(); void open();
			});
		}
	};
}
// END ROCKETBRAIN TERMINAL ENVIRONMENT
