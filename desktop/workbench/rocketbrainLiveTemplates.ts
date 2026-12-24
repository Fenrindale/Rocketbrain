import type { ICodeEditor, IContentWidget } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { gitPart } from './rocketbrainGitDialogs.js';
import { chooseNumbered } from './rocketbrainRefactoring.js';

// BEGIN ROCKETBRAIN LIVE TEMPLATES
// Live templates in the editor as IntelliJ IDEA and DataGrip 2026.3 write them (_local/qa-0324): an abbreviation and Tab, a box around
// every variable, Tab and Enter to the next one, Shift+Tab back, Escape to the end. src/live-templates finds and fills the templates;
// here the text is kept: where every variable stands, what was written into it and what follows from it.

export interface TemplateRow { text: string; detail?: string }
export interface TemplateState { values: Record<string, string>; stops: string[]; rows: Record<string, TemplateRow[]>; completes: string[] }
export interface TemplateEdit { start: number; end: number; text: string }
export interface TemplateRequest extends TemplateState { id: number; uri: string; start: number; end: number; pieces: { text?: string; name?: string }[]; edits: TemplateEdit[] }
type TemplateRange = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
export interface TemplateListRow { label: string; detail?: string; icon?: string }

/** The list at the caret: values of a variable, or templates to insert. The editor keeps the keyboard. */
export function showTemplateList(editor: ICodeEditor, options: { label: string; rows: readonly TemplateListRow[]; className?: string; chosen: number; at(): { lineNumber: number; column: number } | null; take(index: number): void }) {
	const document = editor.getDomNode()!.ownerDocument, node = gitPart(document, 'div', `rb-template-list${options.className ? ` ${options.className}` : ''}`), rows = gitPart(document, 'div', 'rb-template-rows');
	node.setAttribute('role', 'listbox'); node.setAttribute('aria-label', options.label); node.append(rows); node.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); });
	let shown = options.rows.map((_, index) => index), chosen = options.chosen;
	const widget: IContentWidget = { allowEditorOverflow: true, suppressMouseDown: true, getId: () => `rocketbrain.template.${options.label}`, getDomNode: () => node, getPosition: () => { const position = options.at(); return position ? { position, preference: [2, 1] } as ReturnType<IContentWidget['getPosition']> : null; } };
	const draw = () => {
		rows.replaceChildren(...shown.map(index => {
			const { label, detail, icon } = options.rows[index], row = gitPart(document, 'div', `rb-template-row${index === chosen ? ' rb-selected' : ''}`), name = gitPart(document, 'span', 'rb-template-name', label);
			row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === chosen));
			if (icon) { const sign = gitPart(document, 'span', `rb-template-sign codicon codicon-${icon}`); sign.setAttribute('aria-hidden', 'true'); row.append(sign); }
			row.append(name); if (detail) row.append(gitPart(document, 'span', 'rb-template-detail', detail)); row.addEventListener('click', () => options.take(index)); return row;
		}));
		rows.querySelector<HTMLElement>('.rb-selected')?.scrollIntoView?.({ block: 'nearest' }); editor.layoutContentWidget(widget);
	};
	editor.addContentWidget(widget); draw();
	return {
		get chosen() { return shown.includes(chosen) ? chosen : -1; },
		/** Only the rows that begin with what is written. Answers whether one is left. */
		filter(typed: string): boolean { const low = typed.toLowerCase(); shown = options.rows.flatMap((row, index) => row.label.toLowerCase().startsWith(low) ? [index] : []); if (!shown.includes(chosen)) chosen = shown[0] ?? -1; draw(); return shown.length > 0; },
		move(step: number) { if (!shown.length) return; const at = shown.indexOf(chosen); chosen = shown[at < 0 ? step > 0 ? 0 : shown.length - 1 : (at + step + shown.length) % shown.length]; draw(); },
		page(step: number) { if (!shown.length) return; const at = shown.indexOf(chosen); chosen = shown[Math.max(0, Math.min(shown.length - 1, at + step * 10))]; draw(); },
		dispose() { editor.removeContentWidget(widget); node.remove(); },
	};
}
type TemplateList = ReturnType<typeof showTemplateList>;

export interface LiveTemplatesHost {
	readonly root: HTMLElement; run(command: string, ...args: unknown[]): Promise<unknown>; say?(error: unknown): void;
	/** Runs a command of the editor: typing, the suggestions. */
	trigger?(editor: ICodeEditor, command: string, payload: unknown): void;
	/** Opens the window of a new template. */
	save?(seed: { text: string; contexts: string[] }): Promise<void>;
}

/** One template while its variables are written. */
class TemplateSession {
	private readonly model; private readonly whole; private readonly boxes; private readonly drops: { dispose(): void }[] = [];
	/** The text of every piece as it stands in the editor. */
	private now: string[]; private values: Record<string, string>; private stops: string[]; private rows: TemplateState['rows']; private completes: string[];
	private active = -1; private name = ''; private list: TemplateList | undefined; private loud: Record<string, unknown> | undefined;
	private serial = 0; private answered = 0; private waiting: Promise<void> | undefined; private timer: ReturnType<typeof setTimeout> | undefined;
	private readonly edited = new Set<string>(); private readonly past = new Map<number, { now: string[]; values: Record<string, string>; stops: string[]; rows: TemplateState['rows']; name: string; active: number }>();
	ended = false;

	constructor(private readonly keeper: EditorTemplates, private readonly editor: ICodeEditor, private readonly request: TemplateRequest) {
		this.model = editor.getModel()!; this.values = { ...request.values }; this.stops = request.stops; this.rows = request.rows; this.completes = request.completes;
		this.now = request.pieces.map(piece => piece.text ?? this.values[piece.name!] ?? '');
		const text = this.now.join(''), start = request.start + request.edits.filter(edit => edit.end <= request.start).reduce((sum, edit) => sum + edit.text.length - (edit.end - edit.start), 0);
		editor.pushUndoStop(); this.keeper.write([...request.edits, { start: request.start, end: request.end, text }]);
		this.whole = editor.createDecorationsCollection([{ range: this.range(start, start + text.length), options: { description: 'rocketbrain-template', stickiness: 0 } }]);
		this.boxes = editor.createDecorationsCollection([]);
		this.drops.push({ dispose: () => { this.whole.clear(); this.boxes.clear(); } });
	}
	private range(start: number, end: number): TemplateRange { const from = this.model.getPositionAt(start), to = this.model.getPositionAt(end); return { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }; }
	/** Where the template begins, and its text. */
	private place() { const range = this.whole.getRange(0); return range ? { start: this.model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn }), text: this.model.getValueInRange(range) } : undefined; }
	private placeOf(index: number) { const start = (this.place()?.start ?? 0) + this.now.slice(0, index).reduce((sum, text) => sum + text.length, 0); return { start, end: start + this.now[index].length }; }
	private get version() { return this.model.getAlternativeVersionId(); }
	private keep() { this.past.set(this.version, { now: [...this.now], values: { ...this.values }, stops: this.stops, rows: this.rows, name: this.name, active: this.active }); }
	/** Whether a place of the file belongs to the variable that is written. */
	holds(start: number, end = start) { if (this.active < 0) return false; const place = this.placeOf(this.active); return start >= place.start && end <= place.end; }
	holdsCaret() { const selection = this.editor.getSelection(); return !!selection && this.holds(this.model.getOffsetAt(selection.getStartPosition()), this.model.getOffsetAt(selection.getEndPosition())); }

	begin() { if (!this.stops.length) { void this.finish(); return; } this.keep(); this.activate(this.stops[0]); }
	private activate(name: string) {
		this.closeList(); this.name = name; this.active = this.request.pieces.findIndex(piece => piece.name === name); if (this.active < 0) { void this.finish(); return; }
		this.editor.pushUndoStop(); const place = this.placeOf(this.active), range = this.range(place.start, place.end);
		this.editor.setSelection(range); this.editor.revealRangeInCenterIfOutsideViewport?.(range as Parameters<ICodeEditor['revealRangeInCenterIfOutsideViewport']>[0]); this.draw(); this.keep();
		const rows = this.rows[name] ?? [], value = this.values[name] ?? '';
		// The first value is chosen when none is written yet, also over a default that isn't among them (an alias).
		if (rows.length) this.openList(rows, Math.max(rows.findIndex(row => row.text === value), this.edited.has(name) ? -1 : 0)); else if (this.completes.includes(name)) this.keeper.trigger('editor.action.triggerSuggest', {});
	}
	private draw() {
		const seen = new Set<string>();
		this.boxes.set(this.request.pieces.flatMap((piece, index) => { if (!piece.name || seen.has(piece.name) || !this.stops.includes(piece.name)) return []; seen.add(piece.name); const { start, end } = this.placeOf(index); return [{ range: this.range(start, end), options: { description: 'rocketbrain-template-variable', className: index === this.active ? 'rb-template-active' : 'rb-template-other', showIfCollapsed: true, stickiness: 0 } }]; }) as Parameters<typeof this.boxes.set>[0]);
	}

	// ----- The values that are offered
	private openList(rows: readonly TemplateRow[], chosen: number) {
		// What the options were is copied: the editor writes a new value into the object of the old one.
		const quiet = { quickSuggestions: false, suggestOnTriggerCharacters: false, wordBasedSuggestions: 'off' } as const, raw = (this.editor.getRawOptions?.() ?? {}) as Record<string, unknown>;
		this.loud = Object.fromEntries(Object.keys(quiet).map(key => [key, structuredClone(raw[key]) ?? (key === 'wordBasedSuggestions' ? 'matchingDocuments' : true)])); this.editor.updateOptions(quiet as Parameters<ICodeEditor['updateOptions']>[0]);
		this.list = showTemplateList(this.editor, { label: 'Values', rows: rows.map(row => ({ label: row.text, detail: row.detail })), chosen, at: () => { if (this.active < 0) return null; return this.model.getPositionAt(this.placeOf(this.active).start); }, take: index => void this.take(rows[index].text) });
	}
	private closeList() { if (!this.list) return; this.list.dispose(); this.list = undefined; if (this.loud) this.editor.updateOptions(this.loud as Parameters<ICodeEditor['updateOptions']>[0]); this.loud = undefined; }
	private async take(text: string) { this.closeList(); this.put(text); this.editor.focus(); await this.next(); }
	/** Writes a value where the caret is. */
	private put(text: string) { const place = this.placeOf(this.active); if (this.now[this.active] !== text) this.keeper.write([{ ...place, text }]); this.now[this.active] = text; this.follow(); }

	// ----- Typing
	/** What was written goes to the other places of the variable, then to the values that depend on it. */
	private follow() {
		if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined; }
		if (this.active < 0) return; const value = this.now[this.active]; if (this.values[this.name] === value && this.settled()) return;
		this.values[this.name] = value; this.edited.add(this.name); this.spread(); this.ask();
	}
	private settled() { return this.request.pieces.every((piece, index) => !piece.name || piece.name === 'END' || this.now[index] === (this.values[piece.name] ?? '')); }
	private spread(more: readonly TemplateEdit[] = []) {
		const edits: TemplateEdit[] = this.request.pieces.flatMap((piece, index) => { if (!piece.name || piece.name === 'END') return []; const text = this.values[piece.name] ?? ''; return this.now[index] === text ? [] : [{ ...this.placeOf(index), text }]; });
		this.keeper.write([...edits, ...more]); this.now = this.request.pieces.map((piece, index) => piece.name && piece.name !== 'END' ? this.values[piece.name] ?? '' : this.now[index]); this.draw(); this.keep();
	}
	private ask() {
		const serial = ++this.serial, version = this.version;
		this.waiting = this.keeper.host.run('rocketbrain.liveTemplates.change', { id: this.request.id, values: { ...this.values }, edited: [...this.edited] }).then(answer => {
			if (this.ended || serial !== this.serial) return; this.answered = serial; const state = answer as TemplateState & { edits?: TemplateEdit[] } | undefined; if (!state?.values) return;
			if (version !== this.version) { this.ask(); return; }
			for (const [name, value] of Object.entries(state.values)) if (!this.edited.has(name)) this.values[name] = value;
			this.stops = state.stops; this.rows = state.rows; this.completes = state.completes; this.spread(state.edits ?? []);
		}, () => { this.answered = serial; });
	}
	/** Everything that follows from what was written stands in the text. */
	async ready() { this.follow(); for (let round = 0; round < 20 && !this.ended && this.answered !== this.serial; round++) await this.waiting; }
	changed(event: { isFlush: boolean; isUndoing: boolean; isRedoing: boolean }) {
		if (this.ended) return; const place = this.place(); if (event.isFlush || !place) { this.leave(); return; }
		if (event.isUndoing || event.isRedoing) {
			const past = this.past.get(this.version); if (!past || past.now.join('') !== place.text) { this.leave(); return; }
			this.serial++; this.answered = this.serial; this.now = [...past.now]; this.values = { ...past.values }; this.stops = past.stops; this.rows = past.rows; this.closeList();
			if (past.name !== this.name) { this.name = past.name || this.stops[0]; this.active = this.request.pieces.findIndex(piece => piece.name === this.name); } this.draw(); return;
		}
		const before = this.now.slice(0, this.active).join(''), after = this.now.slice(this.active + 1).join('');
		if (place.text.length < before.length + after.length || !place.text.startsWith(before) || !place.text.endsWith(after)) { this.leave(); return; }
		const value = place.text.slice(before.length, place.text.length - after.length);
		// What is typed elsewhere in the file ends the template.
		if (value === this.now[this.active]) { if (!this.keeper.isNested(this) && !this.holdsCaret()) this.leave(); return; }
		this.now[this.active] = value;
		if (this.list && !this.list.filter(value)) { this.closeList(); this.keeper.trigger('editor.action.triggerSuggest', {}); }
		if (this.timer !== undefined) clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = undefined; if (!this.ended) this.follow(); }, 0);
	}
	/** A template inside this one has ended. */
	resume() { if (this.ended) return; this.changed({ isFlush: false, isUndoing: false, isRedoing: false }); }

	// ----- Keys
	/** Whether the key was for the template. */
	key(key: string, shift: boolean): Promise<void> | boolean {
		if (this.list) {
			if (!shift && (key === 'ArrowDown' || key === 'ArrowUp')) { this.list.move(key === 'ArrowDown' ? 1 : -1); return true; }
			if (!shift && (key === 'PageDown' || key === 'PageUp')) { this.list.page(key === 'PageDown' ? 1 : -1); return true; }
			if (key === 'Escape') { this.closeList(); return true; }
			if (!shift && (key === 'Enter' || key === 'Tab') && this.list.chosen >= 0) return this.take((this.rows[this.name] ?? [])[this.list.chosen]?.text ?? this.now[this.active]);
		}
		if (key === 'Escape') { if (this.keeper.suggestion()) return false; this.leave(); return true; }
		if (!['Tab', 'Enter'].includes(key) || !this.holdsCaret() || shift && key === 'Enter') return false;
		if (shift) return this.previous();
		const suggestion = this.keeper.suggestion();
		if (suggestion) {
			// A template or a method with parameters that was taken from the suggestions goes first. The extension host gives a command with
			// arguments an id of its own and keeps the name in $ident.
			const command = suggestion.item?.completion?.command; this.keeper.accept(key); if ((command?.$ident ?? command?.id)?.split(' ')[0] === 'rocketbrain.desktop.liveTemplates.expand') return true;
			return new Promise<void>(resolve => setTimeout(resolve, 0)).then(() => this.keeper.inSnippet() ? undefined : this.next());
		}
		return this.next();
	}
	async next() { await this.ready(); if (this.ended) return; const at = this.stops.indexOf(this.name), order = this.request.stops, name = at >= 0 ? this.stops[at + 1] : this.stops.find(item => order.indexOf(item) > order.indexOf(this.name)); if (name) this.activate(name); else await this.finish(); }
	async previous() { await this.ready(); if (this.ended) return; const at = this.stops.indexOf(this.name); if (at > 0) this.activate(this.stops[at - 1]); }
	/** Ends it where it is. */
	leave() { if (this.ended) return; if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined; } this.close(); void this.keeper.host.run('rocketbrain.liveTemplates.finish', { id: this.request.id }).catch(() => undefined); this.keeper.over(this); }
	private async finish() {
		if (this.ended) return; const end = this.request.pieces.findIndex(piece => piece.name === 'END'), place = this.place(), caret = this.placeOf(end).start, text = this.now.join('');
		this.close(); if (!place) { this.keeper.over(this); return; }
		const position = this.model.getPositionAt(caret); this.editor.setPosition(position); this.editor.revealPositionInCenterIfOutsideViewport?.(position); this.editor.pushUndoStop(); const version = this.version;
		// Keys wait for the layout of the code, but not for long.
		const edits = await Promise.race([this.keeper.host.run('rocketbrain.liveTemplates.finish', { id: this.request.id, start: place.start, end: place.start + text.length, caret, format: /\n/u.test(text) && !this.keeper.isInside(this) }).catch(() => []), new Promise(resolve => setTimeout(() => resolve([]), 500))]) as TemplateEdit[];
		if (Array.isArray(edits) && edits.length && this.version === version && this.editor.getModel() === this.model) { this.keeper.write(edits); this.editor.pushUndoStop(); }
		this.keeper.over(this);
	}
	private close() { this.ended = true; this.closeList(); for (const drop of this.drops.splice(0)) drop.dispose(); }
}

/** The templates of one editor: those that run, one inside the other, and the keys. */
class EditorTemplates {
	private readonly sessions: TemplateSession[] = []; private readonly drops: { dispose(): void }[] = []; private own = 0;
	/** Keys that are pressed while a template is looked up wait for it. */
	private held: (() => unknown)[] | undefined; private list: { list: TemplateList; start: number; rows: readonly TemplateListRow[]; take(index: number): void } | undefined;

	constructor(readonly editor: ICodeEditor, readonly host: LiveTemplatesHost, private readonly names: () => Record<string, string[]>, private readonly tell: () => void) {
		this.drops.push(editor.onKeyDown(event => {
			const { key, altKey, shiftKey, ctrlKey, metaKey, isComposing } = event.browserEvent; if (isComposing || key === 'Process') return;
			if (this.press(key, shiftKey, altKey || ctrlKey || metaKey)) { event.preventDefault(); event.stopPropagation(); }
		}));
		this.drops.push(editor.onDidChangeModelContent(event => { if (this.own) return; this.narrow(); this.top?.changed(event); }));
		this.drops.push(editor.onDidChangeModel(() => { this.closeList(); for (const session of [...this.sessions].reverse()) session.leave(); }));
		this.drops.push(editor.onMouseDown(() => this.closeList()));
	}
	get top(): TemplateSession | undefined { return this.sessions.findLast(session => !session.ended); }
	isNested(session: TemplateSession) { return this.sessions.indexOf(session) < this.sessions.length - 1; }
	isInside(session: TemplateSession) { return this.sessions.indexOf(session) > 0; }
	write(edits: readonly TemplateEdit[]) {
		const model = this.editor.getModel(); if (!edits.length || !model) return; this.own++;
		try { this.editor.executeEdits('rocketbrain.template', edits.map(({ start, end, text }) => { const from = model.getPositionAt(start), to = model.getPositionAt(end); return { range: { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }, text, forceMoveMarkers: false }; })); } finally { this.own--; }
	}
	trigger(command: string, payload: unknown) { if (this.host.trigger) this.host.trigger(this.editor, command, payload); else this.editor.trigger('rocketbrain.template', command, payload); }
	/** The row that is chosen in the suggestions of the editor. */
	suggestion(): { item?: { completion?: { command?: { id: string; $ident?: string } } } } | undefined { const suggest = this.editor.getContribution?.('editor.contrib.suggestController') as unknown as { widget?: { value?: { getFocusedItem?(): never } } } | null | undefined; try { return suggest?.widget?.value?.getFocusedItem?.(); } catch { return undefined; } }
	/** Takes the chosen suggestion as the key does without templates: Tab replaces the name behind the caret, Enter leaves it. */
	accept(key: string): void { this.trigger(key === 'Tab' ? 'rocketbrain.java.acceptSuggestionByTab' : 'acceptSelectedSuggestion', {}); }
	inSnippet(): boolean { const snippets = this.editor.getContribution?.('snippetController2') as unknown as { isInSnippet?(): boolean } | null | undefined; return snippets?.isInSnippet?.() === true; }

	// ----- Keys
	private press(key: string, shift: boolean, modified: boolean): boolean {
		if (this.held) {
			if (modified) return false; if (key.length === 1) this.held.push(() => this.trigger('type', { text: key })); else if (['Tab', 'Enter', 'Escape'].includes(key)) this.held.push(() => this.replay(key, shift)); else if (key === 'Backspace') this.held.push(() => this.trigger('deleteLeft', {})); else return false;
			return true;
		}
		if (modified) return false;
		if (this.list && this.listKey(key, shift)) return true;
		if (!shift && this.expandKey(key)) return true;
		const taken = this.top?.key(key, shift); if (!taken) return false;
		if (taken !== true) void this.hold(taken); return true;
	}
	/** What a key does that had to wait, also when no template wants it. */
	private async replay(key: string, shift: boolean) {
		if (!shift && this.abbreviation(key) !== undefined && await this.expand({ with: key === 'Enter' ? 'enter' : 'tab' })) return;
		const taken = await this.top?.key(key, shift); if (taken !== false && taken !== undefined || this.top) return;
		if (key === 'Tab') this.trigger(shift ? 'outdent' : 'tab', {}); else if (key === 'Enter') this.trigger('type', { text: '\n' });
	}
	private async hold(work: Promise<unknown>) {
		const held: (() => unknown)[] = this.held = []; try { await work; for (let step = held.shift(); step; step = held.shift()) await step(); } catch (error) { this.host.say?.(error); } finally { if (this.held === held) this.held = undefined; }
	}
	private abbreviation(key: string): string | undefined {
		const names = this.names()[key === 'Tab' ? 'tab' : key === ' ' ? 'space' : key === 'Enter' ? 'enter' : ''] ?? [], model = this.editor.getModel(), selection = this.editor.getSelections(); if (!names.length || !model || selection?.length !== 1 || this.editor.getRawOptions?.()?.readOnly) return undefined;
		const [{ startLineNumber, startColumn, endLineNumber, endColumn }] = selection; if (startLineNumber !== endLineNumber || startColumn !== endColumn) return undefined;
		const line = model.getValueInRange({ startLineNumber, startColumn: 1, endLineNumber, endColumn } as Parameters<typeof model.getValueInRange>[0]);
		// Behind a dot the word is a member, or a postfix template as in name.sout.
		return names.find(name => line.endsWith(name) && !(/^[\p{L}\p{N}_]/u.test(name) && /[\p{L}\p{N}_$.]$/u.test(line.slice(0, line.length - name.length))));
	}
	private expandKey(key: string): boolean {
		if (!['Tab', ' ', 'Enter'].includes(key) || this.abbreviation(key) === undefined) return false;
		// Enter first belongs to the suggestions, which hold the template too. Tab and Space always expand.
		if (key === 'Enter' && this.suggestion()) return false;
		void this.hold(this.expand({ with: key === 'Tab' ? 'tab' : key === ' ' ? 'space' : 'enter' }).then(done => {
			if (done) return undefined; if (key === ' ') { this.trigger('type', { text: ' ' }); return undefined; }
			const suggestion = this.suggestion(); if (suggestion && !this.top) { this.accept(key); return undefined; }
			const taken = this.top?.key(key, false); if (taken) return taken === true ? undefined : taken;
			if (key === 'Tab') this.trigger('tab', {}); else this.trigger('type', { text: '\n' }); return undefined;
		}));
		return true;
	}

	// ----- Writing a template
	async expand(query: { with?: string; key?: string; typed?: number; selection?: [number, number] }): Promise<boolean> {
		await this.top?.ready(); const model = this.editor.getModel(), position = this.editor.getPosition(); if (!model || !position) return false;
		const offset = model.getOffsetAt(position), version = model.getAlternativeVersionId(), request = { uri: model.uri.toString(), offset, ...query };
		let answer = await this.host.run('rocketbrain.liveTemplates.expand', request) as TemplateRequest | { choices: { key: string; abbreviation: string; description: string }[] } | undefined;
		if (answer && 'choices' in answer) {
			this.trigger('hideSuggestWidget', {}); const { choices } = answer, place = this.point(), chosen = await chooseNumbered(this.host.root, place, 'Select Template', choices.map(item => ({ label: item.abbreviation, key: item.description })), () => this.editor.focus(), true).answer;
			if (chosen === undefined) return true; answer = await this.host.run('rocketbrain.liveTemplates.expand', { ...request, key: choices[chosen].key, typed: choices[chosen].abbreviation.length }) as TemplateRequest | undefined;
		}
		if (!answer || !('pieces' in answer) || this.editor.getModel() !== model || model.getAlternativeVersionId() !== version) return false;
		this.trigger('hideSuggestWidget', {}); this.start(answer); return true;
	}
	start(request: TemplateRequest) {
		// Inside the variable that is written the other template goes on afterwards.
		if (this.top && !this.top.holds(request.start, request.end)) for (const session of [...this.sessions].reverse()) session.leave();
		const session = new TemplateSession(this, this.editor, request); this.sessions.push(session); this.tell(); session.begin();
	}
	over(session: TemplateSession) { const at = this.sessions.indexOf(session); if (at < 0) return; this.sessions.splice(at); this.tell(); this.top?.resume(); }
	step(back: boolean): boolean { const { top } = this; if (!top) return false; void this.hold(back ? top.previous() : top.next()); return true; }
	private point() { const node = this.editor.getDomNode()!, box = node.getBoundingClientRect(), position = this.editor.getPosition()!, spot = this.editor.getScrolledVisiblePosition(position), top = box.top + (spot?.top ?? 40); return { x: box.left + (spot?.left ?? 60), top, y: top + (spot?.height ?? 20) }; }

	// ----- The list of Insert Live Template
	async insert() {
		const model = this.editor.getModel(), position = this.editor.getPosition(), selection = this.editor.getSelection(); if (!model || !position || !selection) return;
		const offset = model.getOffsetAt(position), from = model.getOffsetAt(selection.getStartPosition()), to = model.getOffsetAt(selection.getEndPosition());
		const answer = await this.host.run('rocketbrain.liveTemplates.list', { uri: model.uri.toString(), offset, selection: [from, to] }) as { typed: number; rows: { key: string; abbreviation: string; description: string }[] } | undefined;
		if (!answer || this.editor.getModel() !== model) return; this.closeList(); this.trigger('hideSuggestWidget', {});
		if (!answer.rows.length) { await this.host.run('rocketbrain.desktop.refactoring.hint', { message: 'No live template fits here' }); return; }
		const start = from - answer.typed, rows = answer.rows.map(row => ({ label: row.abbreviation, detail: row.description, icon: 'symbol-snippet' }));
		const take = (index: number) => { const caret = model.getOffsetAt(this.editor.getPosition()!); this.closeList(); this.editor.focus(); void this.hold(this.expand({ key: answer.rows[index].key, ...from === to ? { typed: caret - start } : { selection: [from, to] } })); };
		const list = showTemplateList(this.editor, { label: 'Live templates', rows, className: 'rb-template-choice', chosen: 0, at: () => model.getPositionAt(start), take }); this.list = { list, start, rows, take };
		if (from === to) list.filter(model.getValue().slice(start, from)); this.editor.focus();
	}
	private narrow() { const now = this.list, model = this.editor.getModel(), position = this.editor.getPosition(); if (!now || !model || !position) return; const caret = model.getOffsetAt(position); if (caret < now.start || !now.list.filter(model.getValue().slice(now.start, caret))) this.closeList(); }
	private listKey(key: string, shift: boolean): boolean {
		const { list, take } = this.list!;
		if (key === 'ArrowDown' || key === 'ArrowUp') list.move(key === 'ArrowDown' ? 1 : -1); else if (key === 'PageDown' || key === 'PageUp') list.page(key === 'PageDown' ? 1 : -1); else if (key === 'Escape') this.closeList();
		else if (!shift && (key === 'Enter' || key === 'Tab') && list.chosen >= 0) take(list.chosen); else { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) this.closeList(); return false; }
		return true;
	}
	private closeList() { this.list?.list.dispose(); this.list = undefined; }

	/** The templates that go around the selected code, or around the code of the line. */
	async surround() {
		const model = this.editor.getModel(), selection = this.editor.getSelection(); if (!model || !selection) return;
		let from = model.getOffsetAt(selection.getStartPosition()), to = model.getOffsetAt(selection.getEndPosition()); const text = model.getValue();
		if (from === to) { const start = text.lastIndexOf('\n', from - 1) + 1, next = text.indexOf('\n', from), line = text.slice(start, next < 0 ? text.length : next).replace(/\r$/u, ''); from = start + line.length - line.trimStart().length; to = Math.max(from, start + line.trimEnd().length); }
		// The blanks around the code stay where they are.
		const code = text.slice(from, to); if (code.trim()) { from += code.length - code.trimStart().length; to -= code.length - code.trimEnd().length; }
		const first = model.getPositionAt(from), last = model.getPositionAt(to); this.editor.setSelection({ startLineNumber: first.lineNumber, startColumn: first.column, endLineNumber: last.lineNumber, endColumn: last.column });
		const answer = await this.host.run('rocketbrain.liveTemplates.list', { uri: model.uri.toString(), offset: to, selection: [from, to], surround: true }) as { rows: { key: string; abbreviation: string; description: string }[] } | undefined;
		if (!answer || this.editor.getModel() !== model) return; if (!answer.rows.length) { await this.host.run('rocketbrain.desktop.refactoring.hint', { message: 'No live template goes around this code' }); return; }
		const chosen = await chooseNumbered(this.host.root, this.point(), 'Select Template', answer.rows.map(row => ({ label: `${row.abbreviation}. ${row.description}`, mnemonic: row.abbreviation[0] })), () => this.editor.focus(), true).answer;
		if (chosen !== undefined) await this.hold(this.expand({ key: answer.rows[chosen].key, selection: [from, to] }));
	}
	/** Save as Live Template…: the selected code becomes the text of a new one. As in the original nothing happens without a selection. */
	async save() {
		const model = this.editor.getModel(), selection = this.editor.getSelection(); if (!model || !selection || selection.isEmpty()) return;
		const seed = await this.host.run('rocketbrain.liveTemplates.seed', { uri: model.uri.toString(), selection: [model.getOffsetAt(selection.getStartPosition()), model.getOffsetAt(selection.getEndPosition())] }) as { text: string; contexts: string[] } | undefined;
		if (seed) await this.host.save?.(seed);
	}
	dispose() { this.closeList(); for (const session of [...this.sessions].reverse()) session.leave(); for (const drop of this.drops.splice(0)) drop.dispose(); }
}

export function connectLiveTemplates(host: LiveTemplatesHost) {
	const drops: { dispose(): void }[] = [], editors = new Map<ICodeEditor, EditorTemplates>(); let names: Record<string, string[]> = {}, active: { set(value: boolean): void } | undefined, isWatching = false;
	const tell = () => active?.set([...editors.values()].some(item => item.top));
	const templatesOf = (editor: ICodeEditor) => {
		let item = editors.get(editor); if (!item) { item = new EditorTemplates(editor, host, () => names, tell); editors.set(editor, item); editor.onDidDispose?.(() => { editors.get(editor)?.dispose(); editors.delete(editor); tell(); }); } return item;
	};
	const watch = (service: ICodeEditorService) => {
		if (isWatching) return; isWatching = true; const add = (editor: ICodeEditor) => { if (!editor.isSimpleWidget) templatesOf(editor); };
		service.listCodeEditors().forEach(add); drops.push(service.onCodeEditorAdd(add));
	};
	const current = (accessor: ServicesAccessor) => { const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(); return editor?.getModel() ? templatesOf(editor) : undefined; };
	const on = (id: string, run: (accessor: ServicesAccessor, ...args: any[]) => unknown) => drops.push(CommandsRegistry.registerCommand(`rocketbrain.desktop.liveTemplates.${id}`, run));
	on('names', (accessor, value?: Record<string, string[]>) => {
		names = Object.fromEntries(['tab', 'space', 'enter'].map(key => [key, (Array.isArray(value?.[key]) ? value[key] : []).filter(name => typeof name === 'string' && name).sort((a, b) => b.length - a.length)]));
		active ??= accessor.get(IContextKeyService).createKey('rocketbrain.liveTemplateActive', false); watch(accessor.get(ICodeEditorService)); return true;
	});
	// Surround With of the extension names the code that the template goes around.
	on('expand', (accessor, request?: { key?: string; typed?: number; selection?: [number, number] }) => current(accessor)?.expand({ with: request?.key ? undefined : 'tab', key: request?.key, typed: request?.typed, ...Array.isArray(request?.selection) && request.selection.length === 2 ? { selection: [Number(request.selection[0]), Number(request.selection[1])] } : {} }) ?? false);
	on('insert', accessor => current(accessor)?.insert());
	on('surround', accessor => current(accessor)?.surround());
	on('save', accessor => current(accessor)?.save());
	on('next', accessor => current(accessor)?.step(false) ?? false);
	on('previous', accessor => current(accessor)?.step(true) ?? false);
	return { dispose() { for (const item of editors.values()) item.dispose(); editors.clear(); for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN LIVE TEMPLATES
