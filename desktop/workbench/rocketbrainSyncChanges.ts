import type { ICodeEditor, IOverlayWidget } from '../../editor/browser/editorBrowser.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { connectAutoTestBar } from './rocketbrainAutoTests.js';

// BEGIN ROCKETBRAIN SYNC CHANGES
// The small bar at the top right of every text editor while a build file says something else than what the projects were loaded from, as
// IntelliJ IDEA has it: one button loads the projects again, the other puts the bar away until the next change
// (docs/desktop-05010-sync-changes.md). The extension says which build tools it is about, as "Maven", "Gradle" or both.

export const syncChangesKey = 'rocketbrain.java.syncChanges';
const hideSyncChanges = 'rocketbrain.java.hideSyncChanges', connectSync = 'rocketbrain.desktop.syncChanges.connect';

export interface SyncChangesHost {
	readonly root: HTMLElement;
	// The text editors of the files shown in the window.
	editors(): readonly ICodeEditor[];
	tools(): unknown;
	run(command: string, ...args: unknown[]): Promise<unknown>;
}

export function connectSyncChanges(host: SyncChangesHost) {
	const document = host.root.ownerDocument, bars = new Map<ICodeEditor, { readonly tools: string; dispose(): void }>();
	let keyOf = (_command: string): string | undefined => undefined;
	// The other small bar of that corner has the same editors.
	const tests = connectAutoTestBar(host);
	const button = (icon: string, label: string, command: string) => {
		const element = document.createElement('button'), key = keyOf(command); element.type = 'button'; element.tabIndex = -1;
		element.className = `rb-sync-button codicon codicon-${icon}`; element.title = key ? `${label} (${key})` : label; element.setAttribute('aria-label', label);
		// The caret stays in the text.
		element.addEventListener('mousedown', event => event.preventDefault());
		element.addEventListener('click', () => void host.run(command).catch(() => undefined));
		return element;
	};
	const add = (editor: ICodeEditor, tools: string) => {
		const node = document.createElement('div'); node.className = 'rb-sync-changes'; node.setAttribute('role', 'toolbar'); node.setAttribute('aria-label', `Sync ${tools} Changes`);
		node.append(button('sync', `Sync ${tools} Changes`, syncChangesKey), button('close', 'Hide This Notification', hideSyncChanges));
		const widget: IOverlayWidget = { getId: () => 'rocketbrain.syncChanges', getDomNode: () => node, getPosition: () => ({ preference: 0 }) }; // TOP_RIGHT_CORNER
		let gone = false;
		const listener = editor.onDidDispose(() => { gone = true; bars.get(editor)?.dispose(); });
		editor.addOverlayWidget(widget);
		return { tools, dispose: () => { bars.delete(editor); listener.dispose(); if (!gone) editor.removeOverlayWidget(widget); } };
	};
	const update = () => {
		tests.update();
		const tools = host.tools(), shown = new Set(typeof tools === 'string' && tools ? host.editors() : []);
		for (const [editor, bar] of [...bars]) if (!shown.has(editor) || bar.tools !== tools) bar.dispose();
		for (const editor of shown) if (!bars.has(editor)) bars.set(editor, add(editor, String(tools)));
	};
	const command = CommandsRegistry.registerCommand(connectSync, (accessor: ServicesAccessor) => { const keys = accessor.get(IKeybindingService); keyOf = id => keys.lookupKeybinding(id)?.getLabel() ?? undefined; });
	void host.run(connectSync).catch(() => undefined);
	return { update, dispose() { command.dispose(); tests.dispose(); for (const bar of [...bars.values()]) bar.dispose(); } };
}
// END ROCKETBRAIN SYNC CHANGES
