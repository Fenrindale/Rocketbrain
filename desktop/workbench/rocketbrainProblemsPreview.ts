import type { ProblemsFollow, ProblemsViewLike } from './rocketbrainFilesHeader.js';
import { findSplitter } from './rocketbrainFindWindow.js';
import type { FindHost, FindPreviewPlace } from './rocketbrainFindWindow.js';
import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN PROBLEMS PREVIEW
// What the chosen row of Problems shows, as in IntelliJ IDEA 2026.3 (docs/desktop-05910-problems-preview.md): an editor beside the tree, or its
// place in the editor above by a single click. One click opens it in the preview tab while that is on, which Project and Settings share.

/** Where something is opened. Without a line the file opens where it was left. */
export interface ProblemsPlace { uri: string; line?: number; column?: number; endLine?: number; endColumn?: number }
export interface ProblemsHost {
	/** The project, which keeps its own choices. */
	readonly project: string;
	mode(): 'java' | 'database';
	run(command: string, ...args: unknown[]): unknown;
	say(error: unknown): void;
	command(id: string, run: (request?: unknown) => unknown): { dispose(): void };
	read(key: string): string | null;
	write(key: string, value: string): void;
	preview(box: HTMLElement): ReturnType<FindHost['preview']>;
	/** Settings > Editor > General > Editor Tabs > Enable preview tab. A value changes it. */
	previewTab(value?: boolean): boolean;
	/** keep: the focus stays where it is. */
	open(place: ProblemsPlace, preview: boolean, keep: boolean): unknown;
}

const problemsStorageKey = 'rocketbrain.problems.view', problemsProjects = 40;
// severity, name and grouped: Sort By and Group by Inspection of View Options.
interface ProblemsLook { single: boolean; preview: boolean; share: number; severity: boolean; name: boolean; grouped: boolean }
const problemsOrder = ['severity', 'name', 'grouped'] as const;
type ProblemsKept = Record<string, Partial<ProblemsLook>>;
function readProblemsKept(text: string | null): ProblemsKept {
	try { const all: unknown = JSON.parse(text ?? '{}'); return all && typeof all === 'object' && !Array.isArray(all) ? all as ProblemsKept : {}; } catch { return {}; }
}

/** The place of a problem or of what belongs to it. The row of a file has none. */
export function problemPlace(element: unknown): FindPreviewPlace | undefined {
	type Spot = { resource?: { toString(): string }; startLineNumber?: number; startColumn?: number; endLineNumber?: number; endColumn?: number };
	const row = element as { marker?: Spot; raw?: Spot } | null | undefined, spot = row?.raw ?? row?.marker;
	if (!spot?.resource || !spot.startLineNumber) return undefined;
	const line = spot.startLineNumber, column = spot.startColumn ?? 1;
	return { uri: spot.resource.toString(), line, column, endLine: spot.endLineNumber ?? line, endColumn: spot.endColumn ?? column };
}
const problemFile = (element: unknown): string | undefined => { const row = element as { resource?: { toString(): string }; marker?: unknown; raw?: unknown } | null | undefined; return row && !row.marker && !row.raw ? row.resource?.toString() : undefined; };

export function connectProblems(host: ProblemsHost): ProblemsFollow & { dispose(): void } {
	const own = readProblemsKept(host.read(problemsStorageKey))[host.project] ?? {}, look: ProblemsLook = { single: own.single === true, preview: own.preview === true, share: typeof own.share === 'number' && own.share >= 0.12 && own.share <= 0.88 ? own.share : 0.5,
		severity: own.severity !== false, name: own.name === true, grouped: own.grouped === true };
	let refresh: (() => void) | undefined; const order = async () => { await host.run('rocketbrain.desktop.problems.rows', Object.fromEntries(problemsOrder.map(name => [name, look[name]]))); refresh?.(); };
	const save = () => { const { [host.project]: _, ...others } = readProblemsKept(host.read(problemsStorageKey)); host.write(problemsStorageKey, JSON.stringify(Object.fromEntries([...Object.entries(others).slice(1 - problemsProjects), [host.project, look]]))); };
	const listeners = new Set<() => void>(), drops: { dispose(): void }[] = []; let focused: () => unknown = () => undefined;
	const change = () => { for (const listener of [...listeners]) listener(); };

	const follow: ProblemsFollow = {
		option: name => problemsOrder.includes(name as 'name') ? look[name as 'name'] : name === 'single' ? look.single : name === 'tab' ? host.previewTab() : name === 'preview' ? look.preview : name === 'plain' ? !look.preview : name === 'any' && (look.preview || !!focused()),
		toggle(name) {
			if (name === 'tab') { host.previewTab(!host.previewTab()); return; }
			if (problemsOrder.includes(name as 'name')) { look[name as 'name'] = !look[name as 'name']; save(); void order().catch(host.say); return; }
			if (name === 'single') look.single = !look.single; else if (look.preview || focused()) look.preview = !look.preview; else return;
			save(); change();
		},
		onDidChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
		attach(view: ProblemsViewLike, body: HTMLElement) {
			const document = body.ownerDocument, tree = view.widget, node = tree?.getHTMLElement(); if (!tree || !node) return { dispose: () => undefined };
			refresh = () => view.refreshPanel?.(); if (!look.severity || look.name || look.grouped) void order().catch(host.say);
			let pane: HTMLElement | undefined, line: HTMLElement | undefined, preview: ReturnType<FindHost['preview']> | undefined, shown = '', file = '';
			const own = () => tree.getFocus()[0]; focused = own;
			const size = () => { if (pane) pane.style.flexBasis = `${(1 - look.share) * 100}%`; };
			const show = () => {
				// What is typed in the preview moves the problems. It keeps its text and its caret meanwhile.
				if (!preview || pane?.contains(document.activeElement)) return;
				const element = own(), place = problemPlace(element), whole = problemFile(element), next: FindPreviewPlace | undefined = place ?? (whole && whole !== file ? { uri: whole, line: 1, column: 1, endLine: 1, endColumn: 1 } : undefined);
				// Code OSS chooses another row by itself when the problems change. Only the user's choice moves the preview from a file that still has some.
				if (file && !node.contains(document.activeElement)) { if (tree.getNode().children.some(child => problemFile(child.element) === file)) return; if (!next) { file = shown = ''; preview.show(undefined, []); return; } }
				if (!next) return; const key = JSON.stringify(next); if (key === shown) return; shown = key; file = next.uri; preview.show(next, [next]);
			};
			const draw = () => {
				if (look.preview && !pane) {
					pane = gitPart(document, 'div', 'rb-problems-preview'); pane.setAttribute('role', 'region'); pane.setAttribute('aria-label', 'Editor Preview');
					line = findSplitter(document, true, () => body, share => { look.share = share; size(); save(); }); body.append(line, pane); size(); preview = host.preview(pane); show();
				} else if (!look.preview && pane) { const had = pane.contains(document.activeElement); preview?.dispose(); line?.remove(); pane.remove(); pane = line = preview = undefined; shown = file = ''; if (had) node.focus(); }
			};
			// A plain click or a key that moves the choice. Code OSS itself opens a row by a double-click and by Enter.
			const open = (event: Event) => {
				const { ctrlKey, shiftKey, altKey, metaKey, button, detail, key } = event as MouseEvent & KeyboardEvent, target = event.target as HTMLElement;
				if (look.preview || !look.single && !host.previewTab() || ctrlKey || shiftKey || altKey || metaKey) return;
				if (event.type === 'click' ? button !== 0 || detail > 1 || !target.closest('.monaco-list-row') || target.closest('.monaco-tl-twistie, .actions-container, a') : !/^(?:Arrow(?:Up|Down|Left|Right)|Home|End|Page(?:Up|Down))$/u.test(key)) return;
				const place = problemPlace(own()); if (place) void Promise.resolve(host.open(place, host.previewTab(), true)).catch(host.say);
			};
			node.addEventListener('click', open); node.addEventListener('keyup', open);
			// An empty list says so in our words. Those of a filter that hides everything stay on the File tab, with the link that clears it.
			const box = body.querySelector<HTMLElement>('.message-box-container'), Observer = document.defaultView?.MutationObserver;
			const words = () => {
				if (!box || box.style.display === 'none' || box.querySelector('.rb-problems-none') || !view.filters) return; const isFile = view.filters.activeFile, name = view.editorService?.activeEditor?.getName?.();
				if (isFile ? !name || box.querySelector('.messageAction') : view.countErrors?.()) return;
				const none = gitPart(document, 'div', 'rb-problems-none'); none.append(gitPart(document, 'div', '', isFile ? `${name} has no problems.` : 'The project has no known errors.'));
				if (!isFile && host.mode() === 'java') {
					const link = (text: string, command: string) => { const item = gitPart(document, 'button', 'rb-problems-link', text); item.type = 'button'; item.addEventListener('click', () => void Promise.resolve(host.run(command)).catch(host.say)); return item; }, ways = gitPart(document, 'div', '');
					ways.append(link('Build Project', 'rocketbrain.java.workbench.build'), ' (Ctrl+F9) or ', link('Inspect Code…', 'rocketbrain.java.inspectCode')); none.append(ways);
				}
				box.replaceChildren(none);
			};
			const observer = box && Observer ? new Observer(words) : undefined; if (box) observer?.observe(box, { childList: true }); words();
			const heard = [tree.onDidChangeFocus?.(show), follow.onDidChange(draw)]; draw();
			return { dispose: () => { for (const item of heard) item?.dispose(); observer?.disconnect(); node.removeEventListener('click', open); node.removeEventListener('keyup', open); preview?.dispose(); pane?.remove(); line?.remove(); preview = undefined; if (focused === own) focused = () => undefined; } };
		},
	};
	for (const name of ['single', 'tab', 'preview']) drops.push(host.command(`rocketbrain.desktop.problems.${name}`, () => follow.toggle(name)));
	// The extension opens a file of Project here, since a tab that its own editors ask for is an ordinary one.
	drops.push(host.command('rocketbrain.desktop.openPreviewTab', async request => {
		const { uri, preserveFocus } = (request ?? {}) as { uri?: unknown; preserveFocus?: unknown }; if (typeof uri !== 'string' || !uri) return false; await host.open({ uri }, true, preserveFocus === true); return true;
	}));
	return { ...follow, dispose() { for (const drop of drops.splice(0)) drop.dispose(); listeners.clear(); } };
}
// END ROCKETBRAIN PROBLEMS PREVIEW
