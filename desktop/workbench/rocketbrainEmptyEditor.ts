import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';

// BEGIN ROCKETBRAIN EMPTY EDITOR
// The editor area of the Java mode without a file, as in orig-idea/pages-0325/empty-java2.png: the name and the keys of four
// actions and a line about dropping files, 39 px apart. Code OSS draws a picture there. The Database mode has a page of its own.

interface EmptyEditorKey { command: string | null; commandArgs?: unknown; resolvedKeybinding?: { getLabel(): string | null } }
export interface EmptyEditorHint { text: string; key?: string }
const emptyEditorActions: readonly (readonly [text: string, command: string, tab?: string])[] = [
	['Search Everywhere', 'rocketbrain.searchEverywhere'], ['Go to File', 'rocketbrain.desktop.searchEverywhereDialog', 'files'],
	['Recent Files', 'rocketbrain.desktop.homeRecentFiles'], ['Navigation Bar', 'rocketbrain.desktop.focusNavigationBar']];

// The keys are those of the keymap now; an action without keys has nothing to tell. A later row of the keymap wins.
export function emptyEditorHints(rows: readonly EmptyEditorKey[]): EmptyEditorHint[] {
	const keyOf = (command: string, tab?: string) => rows.findLast(row => row.command === command && (tab === undefined || (row.commandArgs as { tab?: string } | undefined)?.tab === tab))?.resolvedKeybinding?.getLabel()?.replace(/(?<=\w), (?=\w)/g, ' ');
	return [...emptyEditorActions.flatMap(([text, command, tab]) => { const key = keyOf(command, tab); return key ? [{ text, key }] : []; }), { text: 'Drop files here to open them' }];
}

export interface EmptyEditorHost {
	groups: { readonly groups?: readonly unknown[]; onDidAddGroup?(listener: (group: unknown) => void): { dispose(): void } };
	command(id: string, run: (accessor: ServicesAccessor) => unknown): void;
}
export function connectEmptyEditor(host: EmptyEditorHost): { dispose(): void } {
	const drops: { dispose(): void }[] = [], places = new Set<HTMLElement>();
	const fill = (place: HTMLElement, hints: readonly EmptyEditorHint[]) => {
		const document = place.ownerDocument;
		place.replaceChildren(...hints.map(hint => {
			const row = document.createElement('div'), name = document.createElement('span'); row.className = 'rb-empty-row'; name.textContent = hint.text; row.append(name);
			if (hint.key) { const key = document.createElement('span'); key.className = 'rb-empty-key'; key.textContent = hint.key; row.append(key); }
			return row;
		}));
	};
	host.command('rocketbrain.desktop.emptyEditor.connect', accessor => {
		if (drops.length || !host.groups.groups?.length) return;
		const keys = accessor.get(IKeybindingService), hints = () => emptyEditorHints(keys.getKeybindings() as readonly EmptyEditorKey[]);
		const add = (group: unknown) => {
			const wrapper = (group as { element?: HTMLElement }).element?.querySelector<HTMLElement>('.editor-group-watermark-wrapper');
			if (!wrapper || wrapper.querySelector('.rb-empty-editor')) return;
			const place = wrapper.ownerDocument.createElement('div'); place.className = 'rb-empty-editor'; fill(place, hints()); wrapper.append(place); places.add(place);
		};
		host.groups.groups.forEach(add);
		if (host.groups.onDidAddGroup) drops.push(host.groups.onDidAddGroup(add));
		drops.push(keys.onDidUpdateKeybindings(() => { const now = hints(); for (const place of [...places]) if (place.isConnected) fill(place, now); else places.delete(place); }));
	});
	return { dispose() { for (const drop of drops.splice(0)) drop.dispose(); for (const place of places) place.remove(); places.clear(); } };
}
// END ROCKETBRAIN EMPTY EDITOR
