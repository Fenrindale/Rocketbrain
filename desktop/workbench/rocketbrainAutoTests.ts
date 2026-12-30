import type { ICodeEditor, IOverlayWidget } from '../../editor/browser/editorBrowser.js';

// BEGIN ROCKETBRAIN AUTO TESTS
// Rerun Automatically of the test runner (src/java/auto-tests.js): what the extension says of it, and the small bar "Auto test on" that
// IntelliJ IDEA 2026.3 shows at the top right of a text editor as soon as the mouse moves over it. Its first button turns Rerun
// Automatically off, the other one only puts the bar away, as "Show Auto-Test Status in the Editor" of the More menu does.

/** The seconds that Set Auto-Test Delay offers. */
export const autoTestDelays = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
/** runs: those whose tests run again by themselves. status: whether the bar may show. */
export interface AutoTests { readonly runs: readonly string[]; readonly delay: number; readonly status: boolean }
let autoTestsKnown: AutoTests = { runs: [], delay: 3, status: true };
const autoTestsHeard = new Set<() => void>();
export const autoTestsNow = () => autoTestsKnown;
export function onAutoTests(listener: () => void): () => void { autoTestsHeard.add(listener); return () => { autoTestsHeard.delete(listener); }; }
/** The extension tells it with the command rocketbrain.desktop.debug.autoTests. */
export function tellAutoTests(told?: { runs?: unknown; delay?: unknown; status?: unknown }): void {
	if (!Array.isArray(told?.runs)) return;
	autoTestsKnown = { runs: told.runs.filter((id): id is string => typeof id === 'string'), delay: autoTestDelays.find(value => value === told.delay) ?? 3, status: told.status !== false };
	for (const listener of [...autoTestsHeard]) listener();
}

export interface AutoTestBarHost {
	readonly root: HTMLElement;
	// The text editors of the files shown in the window.
	editors(): readonly ICodeEditor[];
	run(command: string, ...args: unknown[]): Promise<unknown>;
}

export function connectAutoTestBar(host: AutoTestBarHost) {
	const document = host.root.ownerDocument, bars = new Map<ICodeEditor, { dispose(): void }>();
	const button = (icon: string, label: string, settings: object) => {
		const element = document.createElement('button'); element.type = 'button'; element.tabIndex = -1;
		element.className = `rb-sync-button codicon codicon-${icon}`; element.title = label; element.setAttribute('aria-label', label);
		// The caret stays in the text.
		element.addEventListener('mousedown', event => event.preventDefault());
		element.addEventListener('click', () => void host.run('rocketbrain.java.testRunner.act', { action: 'auto', settings }).catch(() => undefined));
		return element;
	};
	const add = (editor: ICodeEditor) => {
		const node = document.createElement('div'), text = document.createElement('span'), off = button('sync', 'Disable', { on: false });
		node.className = 'rb-sync-changes rb-auto-tests'; node.setAttribute('role', 'toolbar'); node.setAttribute('aria-label', 'Auto test on'); text.className = 'rb-auto-tests-text'; text.textContent = 'Auto test on'; off.setAttribute('aria-pressed', 'true');
		node.append(text, off, button('close', 'Hide', { status: false }));
		const widget: IOverlayWidget = { getId: () => 'rocketbrain.autoTests', getDomNode: () => node, getPosition: () => ({ preference: 0 }) }; // TOP_RIGHT_CORNER
		let gone = false;
		const listeners = [editor.onDidDispose(() => { gone = true; bars.get(editor)?.dispose(); }), editor.onMouseMove(() => node.classList.add('rb-shown'))];
		editor.addOverlayWidget(widget);
		return { dispose: () => { bars.delete(editor); for (const listener of listeners) listener.dispose(); if (!gone) editor.removeOverlayWidget(widget); } };
	};
	const update = () => {
		const shown = new Set(autoTestsKnown.status && autoTestsKnown.runs.length ? host.editors() : []);
		for (const [editor, bar] of [...bars]) if (!shown.has(editor)) bar.dispose();
		for (const editor of shown) if (!bars.has(editor)) bars.set(editor, add(editor));
	};
	const drop = onAutoTests(update);
	return { update, dispose() { drop(); for (const bar of [...bars.values()]) bar.dispose(); } };
}
// END ROCKETBRAIN AUTO TESTS
