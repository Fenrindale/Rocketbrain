import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { EditorOption, type IEditorOptions } from '../../editor/common/config/editorOptions.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { readerModeKeys } from './rocketbrainSystemSettingsPages.js';

// BEGIN ROCKETBRAIN READER MODE
// The Reader mode of IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-05620-rendered-comments.md): the source of a library and a file that
// cannot be written are shown in a form that is easier to read. Settings > Editor > Reader Mode chooses what that is, and the button at the
// top right of such a file, beside the count of its problems, turns the mode on and off for all of them.

type ReaderModePart = keyof typeof readerModeKeys;
// Without a choice the ligatures are those of the editor.
const readerModeUsual: Readonly<Record<ReaderModePart, boolean | null>> = { enabled: true, documentation: true, highlighting: false, ligatures: null, lineHeight: false, codeVision: false };
const readerModeDescriptions: Readonly<Record<ReaderModePart, string>> = {
	enabled: 'Editor | Reader Mode: shows the source of libraries and files that cannot be written in a form that is easier to read.',
	documentation: 'Reader mode draws the documentation comments in place of their text.', highlighting: 'Reader mode marks errors and warnings and counts them.',
	ligatures: 'Reader mode draws ligatures. Without a value it does what the editor does.', lineHeight: 'Reader mode sets the lines further apart.', codeVision: 'Reader mode shows the usages, inheritors and authors beside the declarations.',
};
// The schemes of the texts that come out of a library.
const readerModeLibraries: ReadonlySet<string> = new Set(['jdt']);
// What Code OSS makes of a line height of 0, and what Increased line height makes of any.
const readerModeUsualHeight = 1.35, readerModeTaller = 1.2;

export interface ReaderModeHost {
	readonly root: HTMLElement;
	/** The text editors of the files shown in the window. */
	editors(): readonly ICodeEditor[];
	readonly configuration: {
		getValue?(key: string, of?: object): unknown;
		updateValue(key: string, value: unknown, target: number): Promise<unknown>;
		readonly onDidChangeConfiguration?: (listener: (event: { affectsConfiguration(key: string): boolean }) => void) => { dispose(): void };
	};
	say(error: unknown): void;
	/** Opens Settings > Editor > Reader Mode. */
	configure(): void;
}
export type ReaderMode = ReturnType<typeof connectReaderMode>;

export function connectReaderMode(host: ReaderModeHost) {
	const { configuration } = host, document = host.root.ownerDocument, view = document.defaultView!;
	const listeners = new Set<(editor: ICodeEditor) => void>(), drops: { dispose(): void }[] = [];
	// The editors on screen: dressed holds the options that the mode has given one, until it takes them back.
	interface Own { dressed?: string; readonly drops: { dispose(): void }[] }
	const owns = new Map<ICodeEditor, Own>(), buttons = new Map<ICodeEditor, HTMLButtonElement>();
	Registry.as<{ registerConfiguration?(node: object): unknown } | undefined>('base.contributions.configuration')?.registerConfiguration?.({ id: 'rocketbrainReaderMode', properties: Object.fromEntries((Object.keys(readerModeKeys) as ReaderModePart[]).map(part =>
		[readerModeKeys[part], { type: part === 'ligatures' ? ['boolean', 'null'] : 'boolean', default: readerModeUsual[part], scope: 1 /* the application */, description: readerModeDescriptions[part] }])) });
	const value = (part: ReaderModePart): boolean | null => { const own = configuration.getValue?.(readerModeKeys[part]); return typeof own === 'boolean' ? own : readerModeUsual[part]; };

	/** Whether the mode is for the file of an editor. */
	const applies = (editor: ICodeEditor): boolean => { const model = editor.getModel(); return !!model && (readerModeLibraries.has(model.uri.scheme) || model.uri.scheme === 'file' && editor.getOption(EditorOption.readOnly)); };
	const isOn = (editor: ICodeEditor): boolean => value('enabled') === true && applies(editor);
	/** Whether an editor shows a part: outside the mode it does. */
	const shows = (editor: ICodeEditor, part: 'highlighting' | 'codeVision'): boolean => !isOn(editor) || value(part) === true;
	const drawsComments = (editor: ICodeEditor): boolean => isOn(editor) && value('documentation') === true;

	// ----- The options of the editor
	const optionsOf = (editor: ICodeEditor, isDressed: boolean): IEditorOptions => {
		const model = editor.getModel()!, of = { resource: model.uri, overrideIdentifier: model.getLanguageId() }, read = (key: string) => configuration.getValue?.(key, of);
		const height = Number(read('editor.lineHeight')) || 0, ligatures = (read('editor.fontLigatures') ?? false) as boolean | string, marks = read('problems.visibility') === false ? 'off' : 'on', own = value('ligatures');
		if (!isDressed) return { lineHeight: height, fontLigatures: ligatures, renderValidationDecorations: marks };
		return { lineHeight: value('lineHeight') ? (height || readerModeUsualHeight) * readerModeTaller : height, fontLigatures: own ?? ligatures, renderValidationDecorations: value('highlighting') ? marks : 'off' };
	};
	const dress = (editor: ICodeEditor) => {
		const own = owns.get(editor); if (!own || !editor.getModel()) return;
		const isDressed = isOn(editor); if (!isDressed && own.dressed === undefined) return;
		const options = optionsOf(editor, isDressed), look = JSON.stringify(options); if (isDressed && own.dressed === look) return;
		own.dressed = isDressed ? look : undefined; editor.updateOptions(options);
	};

	// ----- The button, and what the pointer on it tells
	let tip: { readonly editor: ICodeEditor; readonly element: HTMLElement } | undefined, timer: number | undefined;
	const part = (tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const later = (run: () => void, wait: number) => { view.clearTimeout(timer); timer = view.setTimeout(run, wait); };
	const hide = () => { view.clearTimeout(timer); tip?.element.remove(); tip = undefined; };
	const toggle = () => { hide(); void Promise.resolve(configuration.updateValue(readerModeKeys.enabled, value('enabled') !== true, 2 /* the user */)).catch(host.say); };
	const show = (editor: ICodeEditor, anchor: HTMLElement) => {
		hide(); if (!anchor.isConnected || !applies(editor)) return;
		const element = part('div', 'rb-inspections-popup rb-reader-popup'), foot = part('div', 'rb-inspections-popup-foot'), link = part('button', 'rb-inspections-link', 'Configure…') as HTMLButtonElement, box = anchor.getBoundingClientRect(), on = isOn(editor);
		element.setAttribute('role', 'dialog'); element.setAttribute('aria-label', 'Reader Mode'); link.type = 'button'; link.tabIndex = -1;
		link.addEventListener('mousedown', event => event.preventDefault()); link.addEventListener('click', () => { hide(); host.configure(); });
		foot.append(link); element.append(part('div', 'rb-reader-popup-title', on ? 'Exit Reader Mode' : 'Enter Reader Mode'),
			part('div', 'rb-reader-popup-text', on ? 'You cannot edit this file, so its text is laid out for reading.' : 'Lays out the text of library sources and of files you cannot edit for reading.'), foot);
		element.addEventListener('mouseenter', () => view.clearTimeout(timer)); element.addEventListener('mouseleave', () => later(hide, 250));
		host.root.append(element); tip = { editor, element };
		element.style.top = `${box.bottom + 6}px`; element.style.left = `${Math.max(8, Math.min(box.right + 6, view.innerWidth - 8) - element.offsetWidth)}px`;
	};
	const paint = (editor: ICodeEditor) => {
		const button = buttons.get(editor); if (!button) return;
		const state = !applies(editor) ? '' : isOn(editor) ? 'on' : 'off'; if (button.dataset.state === state) return;
		button.dataset.state = state; button.hidden = !state; if (tip?.editor === editor) hide();
		button.setAttribute('aria-pressed', String(state === 'on'));
		button.replaceChildren(...state === 'on' ? [part('span', 'rb-reader-close codicon codicon-close'), part('span', 'rb-reader-name', 'Reader Mode')] : state ? [part('span', 'codicon codicon-book')] : []);
	};
	/** The button of an editor, which stands left of the count of its problems. */
	const button = (editor: ICodeEditor): HTMLButtonElement => {
		const made = part('button', 'rb-reader') as HTMLButtonElement; made.type = 'button'; made.tabIndex = -1; made.hidden = true; made.setAttribute('aria-label', 'Reader Mode');
		// The caret stays in the text.
		made.addEventListener('mousedown', event => event.preventDefault()); made.addEventListener('click', toggle);
		made.addEventListener('mouseenter', () => { if (tip?.editor === editor) view.clearTimeout(timer); else later(() => show(editor, made), 300); });
		made.addEventListener('mouseleave', () => { if (tip) later(hide, 250); else view.clearTimeout(timer); });
		buttons.set(editor, made); paint(editor); return made;
	};

	// ----- What changes the mode of an editor
	const tell = (editor: ICodeEditor) => { if (!owns.has(editor)) return; dress(editor); paint(editor); for (const listener of [...listeners]) listener(editor); };
	const part_ = (editor: ICodeEditor) => { const own = owns.get(editor); if (!own) return; owns.delete(editor); buttons.delete(editor); if (tip?.editor === editor) hide(); for (const drop of own.drops) drop.dispose(); };
	const meet = (editor: ICodeEditor) => {
		// A file that opens in the editor tells whether it can be written a moment after its text is there.
		let isWaiting = false; const soon = () => { if (isWaiting) return; isWaiting = true; queueMicrotask(() => { isWaiting = false; tell(editor); }); };
		owns.set(editor, { drops: [editor.onDidChangeModel(soon), editor.onDidChangeConfiguration(event => { if (event.hasChanged(EditorOption.readOnly)) soon(); }), editor.onDidDispose(() => part_(editor))] });
		dress(editor); paint(editor);
	};
	/** Other editors are on screen. */
	const update = () => { const now = new Set(host.editors().filter(editor => typeof editor.createDecorationsCollection === 'function' && typeof editor.onDidChangeModelContent === 'function')); for (const editor of [...owns.keys()]) if (!now.has(editor)) part_(editor); for (const editor of now) if (!owns.has(editor)) meet(editor); };
	const watched = [...Object.values(readerModeKeys), 'editor.lineHeight', 'editor.fontLigatures', 'problems.visibility'];
	// The editors take a setting of their own first.
	const settings = configuration.onDidChangeConfiguration?.(event => { if (watched.some(key => event.affectsConfiguration(key))) view.setTimeout(() => { for (const editor of [...owns.keys()]) tell(editor); }, 0); });
	if (settings) drops.push(settings);
	update();
	return {
		applies, isOn, shows, drawsComments, button, toggle, update,
		/** Hears of an editor whose mode, or what the mode shows, may have changed. */
		onChange(listener: (editor: ICodeEditor) => void): { dispose(): void } { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
		dispose() { hide(); for (const editor of [...owns.keys()]) part_(editor); for (const drop of drops.splice(0)) drop.dispose(); listeners.clear(); },
	};
}
// END ROCKETBRAIN READER MODE
