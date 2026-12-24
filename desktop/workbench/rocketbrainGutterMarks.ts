import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import type { IEditorDecorationsCollection } from '../../editor/common/editorCommon.js';
import type { IModelDeltaDecoration } from '../../editor/common/model.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { codeFoldCarriedClass, codeFoldLineOf, onCodeFoldLines } from './rocketbrainCodeFolds.js';
import { showTargetList } from './rocketbrainTargetList.js';
import type { TargetRow } from './rocketbrainTargetList.js';

// BEGIN ROCKETBRAIN GUTTER MARKS
// The marks IntelliJ IDEA 2026.3 draws beside Java text for inheritance and for a method that calls itself
// (_local/qa-0165-claude/orig-idea/pages-0494/observed.md): the one that points up in the left column, the one that points down and the
// round arrow of a recursive call in the right one. src/java/inheritance-marks-vscode.js tells which lines have one, what the tooltip
// says and where a click leads. The marks stand in the glyph margin beside the arrows of Run and the breakpoints.

export type GutterMarkKind = 'implementing' | 'overriding' | 'implemented' | 'overridden' | 'recursive';
export interface GutterMark { readonly line: number; readonly kind: GutterMarkKind }
interface GutterMarkPiece { readonly text: string; readonly look?: string }
export interface GutterMarkTip { readonly lines: readonly (readonly GutterMarkPiece[])[]; readonly foot?: { readonly text: string; readonly command: string } }
interface GutterMarkAnswer { readonly status?: string; readonly title?: string; readonly rows?: TargetRow[] }
type GutterMarkRequest = { uri: string; version: number; line: number; kind: GutterMarkKind; row?: number; find?: boolean };
/** What the marks need of the workbench. */
export interface GutterMarkHost {
	/** The editors of the files on screen. */
	editors(): readonly ICodeEditor[];
	/** False while the window is not that of Java. */
	shown(): boolean;
	describe(request: GutterMarkRequest): Promise<GutterMarkTip | undefined>;
	navigate(request: GutterMarkRequest): Promise<GutterMarkAnswer | undefined>;
	/** The line that shows a line of the text: another one while a method of one line is folded. onLines tells when that has changed. */
	lineOf?(editor: ICodeEditor, line: number): number;
	onLines?(listener: (editor: object) => void): { dispose(): void };
	/** The key of a command as the keymap shows it. */
	key(command: string): string | undefined;
	/** How long the pointer rests on a mark before its tooltip comes. */
	readonly rest?: number;
}

export const gutterMarkKinds: readonly GutterMarkKind[] = ['implementing', 'overriding', 'implemented', 'overridden', 'recursive'];
// Settings > Editor > General > Gutter Icons: the rows of these marks, each with its setting.
export const gutterMarkSettings: readonly (readonly [string, string])[] = [['Implemented method', 'rocketbrain.editor.gutterImplementedMethod'], ['Implementing method', 'rocketbrain.editor.gutterImplementingMethod'],
	['Overridden method', 'rocketbrain.editor.gutterOverriddenMethod'], ['Overriding method', 'rocketbrain.editor.gutterOverridingMethod'], ['Recursive call', 'rocketbrain.editor.gutterRecursiveCall']];
const gutterMarkClass = 'codicon-rocketbrain-mark-', gutterMarkDescription = 'Rocketbrain gutter mark';
// An empty place beside a mark covers what the debugger offers there, or has another lane than its offer: so it offers the breakpoint itself,
// with the glyph of Code OSS (breakpointEditorContribution.ts), while the pointer is on it. The text comes with that offer in the right lane.
const gutterMarkBlank = `${gutterMarkClass}blank codicon-debug-hint`, gutterMarkOffer = { value: 'Click to add a breakpoint' };
// The lanes of the glyph margin as Code OSS numbers them. A line shows only the lanes it uses, from the left.
const gutterMarkLeft = 1, gutterMarkCenter = 2, gutterMarkRight = 3;
// Above the faint dot that offers a breakpoint (0), below a breakpoint itself (9999); the arrow of Run has the same.
const gutterMarkDepth = 1;
const gutterMarkPointsUp = (kind: GutterMarkKind): boolean => kind === 'implementing' || kind === 'overriding';

/**
 * The lanes of a line with marks. Alone they fill two columns: left the mark that points up, right the one that points down, and an
 * empty place where one of them is missing, so that the columns stay and nothing else moves in when the pointer comes. An arrow of
 * Run keeps the left lane and a breakpoint the right one; the marks take what is left beside them.
 */
export function gutterMarkCells(up: GutterMarkKind | undefined, down: GutterMarkKind | undefined, taken: { readonly left: boolean; readonly right: boolean }): { lane: number; kind: GutterMarkKind | 'blank' }[] {
	if (!taken.left && !taken.right) return [{ lane: gutterMarkLeft, kind: up ?? 'blank' }, { lane: gutterMarkRight, kind: down ?? 'blank' }];
	if (!taken.left) return up && down ? [{ lane: gutterMarkLeft, kind: up }, { lane: gutterMarkCenter, kind: down }] : [{ lane: gutterMarkLeft, kind: (up ?? down)! }];
	if (!taken.right) return up && down ? [{ lane: gutterMarkCenter, kind: up }, { lane: gutterMarkRight, kind: down }] : [{ lane: gutterMarkRight, kind: (up ?? down)! }];
	return [{ lane: gutterMarkCenter, kind: (up ?? down)! }];
}

// Own drawings: a ring with a bar in it for what is implemented, an empty ring for what is overridden, each with an arrow that points
// to the other side of the inheritance, and an arrow that runs round for a call of the method itself.
function gutterMarkPicture(kind: GutterMarkKind, isDark: boolean): string {
	const green = isDark ? '#6aab73' : '#3f8f4b', blue = isDark ? '#6c9df2' : '#3574f0', color = kind === 'overriding' || kind === 'overridden' ? blue : green;
	const arrow = gutterMarkPointsUp(kind) ? 'M13.5 12.5V4.5M11.3 6.7l2.2-2.2 2.2 2.2' : 'M13.5 3.5v8M11.3 9.3l2.2 2.2 2.2-2.2', bar = kind === 'implementing' || kind === 'implemented' ? 'M6.5 5.8v4.4' : '';
	const shape = kind === 'recursive' ? '<path d="M12.5 8a4.5 4.5 0 1 1-2.25-3.9M9.4 1.7l.85 2.4-2.55.45"/>' : `<circle cx="6.5" cy="8" r="4.5"/><path d="${bar}${arrow}"/>`;
	return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`)}")`;
}
function gutterMarkStyle(): string {
	const glyph = (kind: string) => `.glyph-margin-widgets .cgmr.${gutterMarkClass}${kind}`, tip = '.rb-gutter-tip';
	return [`.monaco-editor ${glyph('blank')}:not(:hover)::before, ${gutterMarkKinds.map(kind => `.monaco-editor ${glyph(kind)}::before`).join(', ')} { content: ''; }`,
		`${gutterMarkKinds.map(kind => `.monaco-editor ${glyph(kind)}`).join(', ')} { background-position: center; background-size: 16px 16px; background-repeat: no-repeat; cursor: pointer; }`,
		...gutterMarkKinds.flatMap(kind => [`.monaco-editor ${glyph(kind)} { background-image: ${gutterMarkPicture(kind, false)}; }`, `.vs-dark ${glyph(kind)}, .hc-black ${glyph(kind)} { background-image: ${gutterMarkPicture(kind, true)}; }`]),
		`${tip} { position: fixed; z-index: 10000; box-sizing: border-box; max-width: 760px; padding: 12px 20px 14px; border: 1px solid var(--vscode-editorHoverWidget-border, transparent); border-radius: 8px; background: var(--vscode-editorHoverWidget-background); color: var(--vscode-editorHoverWidget-foreground); box-shadow: 0 4px 14px rgba(0, 0, 0, .3); font-size: 13px; line-height: 20px; pointer-events: none; }`,
		`${tip}-head, ${tip}-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px; }`, `${tip}-row { margin-top: 9px; padding-left: 22px; }`,
		`${tip}-chip { padding: 0 4px; border-radius: 3px; background: rgba(128, 128, 128, .2); font-family: var(--rb-gutter-tip-code, monospace); font-size: 12px; }`,
		`${tip}-field, ${tip}-constant { color: #871094; }`, `.vs-dark ${tip}-field, .vs-dark ${tip}-constant, .hc-black ${tip}-field, .hc-black ${tip}-constant { color: #c77dbb; }`, `${tip}-constant { font-style: italic; }`,
		`${tip}-place, ${tip}-foot { color: var(--vscode-descriptionForeground); }`, `${tip}-foot { margin-top: 14px; }`].join('\n');
}

/** from: the lines of the text whose marks stand on another line, by "line kind" of where they stand. */
interface GutterMarkBound { readonly collection: IEditorDecorationsCollection; shape: string; from: ReadonlyMap<string, number>; timer?: ReturnType<typeof setTimeout>; readonly drops: { dispose(): void }[] }

/** Draws the marks in the editors on screen and answers the pointer. set() takes the marks of a text as its version has them. */
export function createGutterMarks(host: GutterMarkHost): { set(uri: string, version: number, marks: readonly GutterMark[]): void; sync(): void; dispose(): void } {
	const sets = new Map<string, { version: number; marks: readonly GutterMark[] }>(), bound = new Map<ICodeEditor, GutterMarkBound>();
	type Hovered = { readonly editor: ICodeEditor; readonly line: number; readonly kind: GutterMarkKind; timer?: ReturnType<typeof setTimeout> };
	let tip: { readonly box: HTMLElement; readonly editor: ICodeEditor } | undefined, hovered: Hovered | undefined, list: { close(focus?: boolean): void } | undefined, presses = 0;
	const kindOf = (target: EventTarget | null): GutterMarkKind | undefined => { const classes = (target as Element | null)?.classList; return classes?.contains('cgmr') ? gutterMarkKinds.find(kind => classes.contains(gutterMarkClass + kind)) : undefined; };
	const rootOf = (node: HTMLElement): HTMLElement => node.closest<HTMLElement>('.monaco-workbench') ?? node.ownerDocument.body;
	const hideTip = () => { if (hovered?.timer !== undefined) clearTimeout(hovered.timer); hovered = undefined; tip?.box.remove(); tip = undefined; };

	// ---- The marks of an editor ---------------------------------------------------------------------------------------------
	/** What else stands in the glyph margin of a line: the arrow of Run at the left, a breakpoint or the line the debugger stopped at at the right. */
	const takenAt = (editor: ICodeEditor, line: number) => {
		let left = false, right = false;
		for (const { options } of editor.getLineDecorations(line) ?? []) {
			if (!options.glyphMarginClassName || options.description === gutterMarkDescription) continue;
			const lane = options.glyphMargin?.position ?? gutterMarkCenter; left ||= lane === gutterMarkLeft; right ||= lane === gutterMarkRight && (options.zIndex ?? 0) > gutterMarkDepth;
		}
		return { left, right };
	};
	const apply = (editor: ICodeEditor) => {
		const own = bound.get(editor), model = editor.getModel(), found = model && host.shown() ? sets.get(model.uri.toString()) : undefined; if (!own) return;
		if (!model || !found) { if (own.shape) { own.shape = ''; own.collection.clear(); } return; }
		// Marks of an earlier text stay where the editor has moved them until those of this text arrive.
		if (found.version !== model.getVersionId()) return;
		const lines = new Map<number, { up?: GutterMarkKind; down?: GutterMarkKind }>(), from = new Map<string, number>();
		for (const { line, kind } of found.marks) {
			if (line >= model.getLineCount()) continue;
			// The statement of a folded method stands behind its head, and so do its marks. Those of the head itself, which come first, keep their place.
			const own = line + 1, place = host.lineOf?.(editor, own) ?? own, at = lines.get(place) ?? {}, side = gutterMarkPointsUp(kind) ? 'up' : 'down'; if (at[side]) continue;
			at[side] = kind; lines.set(place, at); if (place !== own) from.set(`${place} ${kind}`, own);
		}
		own.from = from;
		const decorations: IModelDeltaDecoration[] = [...lines].flatMap(([line, { up, down }]) => gutterMarkCells(up, down, takenAt(editor, line)).map(({ lane, kind }) => ({ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
			options: { description: gutterMarkDescription, glyphMarginClassName: kind === 'blank' ? gutterMarkBlank : gutterMarkClass + kind + (kind === 'recursive' && from.has(`${line} ${kind}`) ? ` ${codeFoldCarriedClass}` : ''),
				glyphMarginHoverMessage: kind === 'blank' && lane === gutterMarkLeft ? gutterMarkOffer : undefined, glyphMargin: { position: lane }, zIndex: gutterMarkDepth, stickiness: 1 /* moves with its line, never grows */ } })));
		const shape = `${model.uri} ${found.version} ${decorations.map(item => `${item.range.startLineNumber}:${item.options.glyphMargin!.position}:${item.options.glyphMarginClassName}`).join(' ')}`;
		if (shape !== own.shape) { own.shape = shape; own.collection.set(decorations); }
	};
	const applySoon = (editor: ICodeEditor) => { const own = bound.get(editor); if (!own || own.timer !== undefined) return; own.timer = setTimeout(() => { own.timer = undefined; apply(editor); }, 0); };

	// ---- The pointer --------------------------------------------------------------------------------------------------------
	/** The line of the text a mark stands for, when that is another one than the line it is beside. */
	const hiddenLine = (editor: ICodeEditor, line: number, kind: GutterMarkKind) => bound.get(editor)?.from.get(`${line} ${kind}`);
	const requestAt = (editor: ICodeEditor, line: number, kind: GutterMarkKind): GutterMarkRequest | undefined => {
		const model = editor.getModel(), found = model && sets.get(model.uri.toString());
		return model && found && found.version === model.getVersionId() ? { uri: model.uri.toString(), version: found.version, line: (hiddenLine(editor, line, kind) ?? line) - 1, kind } : undefined;
	};
	const showTip = (editor: ICodeEditor, glyph: HTMLElement, model: GutterMarkTip) => {
		const document = glyph.ownerDocument, view = document.defaultView!, root = rootOf(glyph), place = glyph.getBoundingClientRect(), box = document.createElement('div');
		const make = (className: string, text?: string) => { const part = document.createElement(text === undefined ? 'div' : 'span'); part.className = className; if (text !== undefined) part.textContent = text; return part; };
		box.className = 'rb-gutter-tip'; box.setAttribute('role', 'tooltip');
		box.style.setProperty('--rb-gutter-tip-code', view.getComputedStyle(editor.getContainerDomNode().querySelector('.view-lines') ?? editor.getContainerDomNode()).fontFamily);
		for (const [index, pieces] of model.lines.entries()) { const row = make(index ? 'rb-gutter-tip-row' : 'rb-gutter-tip-head'); row.append(...pieces.map(piece => make(!piece.look ? 'rb-gutter-tip-text' : piece.look === 'chip' ? 'rb-gutter-tip-chip' : `rb-gutter-tip-chip rb-gutter-tip-${piece.look}`, piece.text))); box.append(row); }
		if (model.foot) { const foot = make('rb-gutter-tip-foot'); foot.textContent = `Press ${host.key(model.foot.command) ?? model.foot.text} to navigate`; box.append(foot); }
		root.append(box); tip = { box, editor };
		// Beside the mark, its first line level with the line of the mark; inside the window.
		const size = box.getBoundingClientRect();
		box.style.left = `${Math.max(4, Math.min(place.right + 6, view.innerWidth - size.width - 4))}px`; box.style.top = `${Math.max(4, Math.min(place.top - 12, view.innerHeight - size.height - 4))}px`;
	};
	const moved = (editor: ICodeEditor, event: MouseEvent) => {
		const kind = kindOf(event.target), line = kind && editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position?.lineNumber;
		// Over a list that is open no tooltip comes.
		if (!kind || !line || list) { hideTip(); return; }
		if (hovered && hovered.editor === editor && hovered.line === line && hovered.kind === kind) return;
		hideTip(); const glyph = event.target as HTMLElement, own: Hovered = { editor, line, kind }; hovered = own;
		own.timer = setTimeout(async () => {
			own.timer = undefined; const request = requestAt(editor, line, kind), model = request && await host.describe(request).catch(() => undefined);
			if (model?.lines?.length && hovered === own && glyph.isConnected) showTip(editor, glyph, model);
		}, host.rest ?? 500);
	};
	const pressed = (editor: ICodeEditor, event: MouseEvent) => {
		hideTip(); const press = ++presses, kind = kindOf(event.target), line = kind && event.button === 0 ? editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position?.lineNumber : undefined; if (!kind || !line) return;
		// A round arrow leads nowhere. One of a hidden statement is left to the folds, which open the method, as for the other marks beside it.
		if (kind === 'recursive' && hiddenLine(editor, line, kind) !== undefined) return;
		// The click belongs to the mark: the editor neither moves its caret nor sets a breakpoint for it.
		event.preventDefault(); event.stopPropagation();
		const glyph = event.target as HTMLElement, root = rootOf(glyph), place = glyph.getBoundingClientRect(), request = requestAt(editor, line, kind); if (!request) return;
		list?.close(false); list = undefined;
		void (async () => {
			const answer = await host.navigate(request); if (answer?.status !== 'several' || typeof answer.title !== 'string' || !Array.isArray(answer.rows)) return;
			// A press since then has called this answer off, and so has another text in the editor.
			const now = press === presses && bound.has(editor) ? requestAt(editor, line, kind) : undefined; if (now?.uri !== request.uri || now.version !== request.version) return;
			// Several targets: their list opens beside the mark, in the place of a tooltip that has come meanwhile.
			hideTip(); const made = list = showTargetList(root, { left: place.left, top: place.top, bottom: place.bottom }, { title: answer.title, rows: answer.rows }), chosen = await made.answer; if (list === made) list = undefined;
			if (chosen && 'row' in chosen) await host.navigate({ ...request, row: chosen.row }); else if (chosen && 'find' in chosen) await host.navigate({ ...request, find: true });
		})().catch(() => undefined);
	};

	const meet = (editor: ICodeEditor) => {
		const node = editor.getContainerDomNode(), document = node.ownerDocument, press = (event: MouseEvent) => pressed(editor, event), move = (event: MouseEvent) => moved(editor, event);
		if (!document.getElementById('rb-gutter-marks-style')) { const style = document.createElement('style'); style.id = 'rb-gutter-marks-style'; style.textContent = gutterMarkStyle(); document.head.append(style); }
		// Before the editor hears of a click.
		node.addEventListener('mousedown', press, true); node.addEventListener('mousemove', move); node.addEventListener('mouseleave', hideTip);
		// The editor takes the marks off a text that leaves it. A breakpoint or an arrow of Run that comes or goes changes the lanes.
		const collection = editor.createDecorationsCollection(), own: GutterMarkBound = { collection, shape: '', from: new Map(), drops: [editor.onDidChangeModel(() => { hideTip(); own.shape = ''; apply(editor); }), editor.onDidScrollChange(hideTip),
			collection.onDidChange(event => { if (event.affectsGlyphMargin) applySoon(editor); }),
			{ dispose: () => { node.removeEventListener('mousedown', press, true); node.removeEventListener('mousemove', move); node.removeEventListener('mouseleave', hideTip); } }] };
		bound.set(editor, own); apply(editor);
	};
	const part = (editor: ICodeEditor) => {
		const own = bound.get(editor); if (!own) return; bound.delete(editor); if (tip?.editor === editor || hovered?.editor === editor) hideTip();
		if (own.timer !== undefined) clearTimeout(own.timer); for (const drop of own.drops) drop.dispose(); own.collection.clear();
	};
	const lines = host.onLines?.(changed => { for (const editor of bound.keys()) if (editor === changed) { hideTip(); apply(editor); } });
	/** Takes the editors that are on screen now, and draws anew: the window may have become that of the database or of Java. */
	const sync = () => { const now = new Set(host.editors()); for (const editor of [...bound.keys()]) if (!now.has(editor)) part(editor); for (const editor of now) if (bound.has(editor)) apply(editor); else meet(editor); };
	return {
		set(uri, version, marks) { if (marks.length) sets.set(uri, { version, marks }); else sets.delete(uri); for (const editor of bound.keys()) if (editor.getModel()?.uri.toString() === uri) apply(editor); },
		sync,
		dispose() { presses++; lines?.dispose(); hideTip(); list?.close(false); for (const editor of [...bound.keys()]) part(editor); sets.clear(); },
	};
}

let gutterMarks: ReturnType<typeof createGutterMarks> | undefined;
/** The marks of this window. The Java part of the extension starts them; then their settings exist, too. */
function gutterMarksOf(accessor: ServicesAccessor): ReturnType<typeof createGutterMarks> {
	if (gutterMarks) return gutterMarks;
	const editors = accessor.get(IEditorService), commands = accessor.get(ICommandService), keys = accessor.get(IKeybindingService), context = accessor.get(IContextKeyService), mode = new Set(['rocketbrain.workspaceMode']);
	Registry.as<{ registerConfiguration(node: { id: string; properties: Record<string, { type: string; default: boolean; scope: number; description: string }> }): unknown }>('base.contributions.configuration').registerConfiguration({ id: 'rocketbrainGutterMarks',
		properties: Object.fromEntries(gutterMarkSettings.map(([label, key]) => [key, { type: 'boolean', default: true, scope: 1 /* the application, as the other settings of the gutter */, description: `Shows the gutter icon "${label}" beside Java code.` }])) });
	const made = gutterMarks = createGutterMarks({
		// A comparison of two texts has no marks.
		editors: () => editors.visibleTextEditorControls.filter((control): control is ICodeEditor => typeof (control as ICodeEditor).createDecorationsCollection === 'function' && typeof (control as ICodeEditor).getContainerDomNode === 'function' && !('getModifiedEditor' in control)),
		shown: () => context.getContextKeyValue('rocketbrain.workspaceMode') !== 'datagrip',
		describe: request => commands.executeCommand<GutterMarkTip>('rocketbrain.java.inheritanceMarks.describe', request),
		navigate: request => commands.executeCommand<GutterMarkAnswer>('rocketbrain.java.inheritanceMarks.navigate', request),
		key: command => keys.lookupKeybinding(command)?.getLabel() ?? undefined,
		lineOf: codeFoldLineOf, onLines: onCodeFoldLines,
	});
	editors.onDidVisibleEditorsChange(() => made.sync());
	// The window has changed between Java and the database: the marks go, or those that are known come back. The extension hears of it a moment later and reads the texts then.
	context.onDidChangeContext(event => { if (event.affectsSome(mode)) made.sync(); });
	made.sync();
	return made;
}
CommandsRegistry.registerCommand('rocketbrain.desktop.gutterMarks.start', accessor => { gutterMarksOf(accessor); return true; });
CommandsRegistry.registerCommand('rocketbrain.desktop.gutterMarks.set', (accessor, request?: { uri?: unknown; version?: unknown; marks?: unknown }) => {
	if (typeof request?.uri !== 'string' || typeof request.version !== 'number' || !Array.isArray(request.marks)) return false;
	const marks = (request.marks as Partial<GutterMark>[]).filter((mark): mark is GutterMark => Number.isInteger(mark?.line) && mark.line! >= 0 && gutterMarkKinds.includes(mark.kind!));
	gutterMarksOf(accessor).set(request.uri, request.version, marks); return true;
});
// END ROCKETBRAIN GUTTER MARKS
