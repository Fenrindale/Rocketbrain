import { breakpointAction, breakpointClass, breakpointKindNames, breakpointSight, breakpointTold, debugLogMessage, fieldWatchpoint } from './rocketbrainBreakpointLook.js';
import type { BreakpointTold } from './rocketbrainBreakpointLook.js';
import { debugInside } from './rocketbrainDebugText.js';
import { createDebugTree } from './rocketbrainDebugTree.js';
import type { DebugNode } from './rocketbrainDebugTree.js';
import { debugShown, readDebugViews } from './rocketbrainDebugViews.js';
import type { DebugWatch, DebugWindowHost } from './rocketbrainDebugWindow.js';
import { createGitTree, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import type { IBreakpoint, IDataBreakpoint, IDebugService, IExpression, IFunctionBreakpoint } from '../contrib/debug/common/debug.js';

import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
// BEGIN ROCKETBRAIN DEBUG DIALOGS
// The windows that the Run and Debug tool windows open: Evaluate, Inspect, View Text, Breakpoints and the questions about a
// running program, laid out as IntelliJ IDEA 2026.3 shows them (docs/desktop-02960-debug-window.md).

export interface DebugExpressionHost extends GitDialogHost { history(text?: string): readonly string[] }
/** An editor of SQL in the place of the text field (rocketbrainSqlField.ts). `console`: the address of the console it belongs to; `over`: where its lists hang. */
export interface SqlFieldOptions { value: string; label: string; console: string; over: HTMLElement; enter(): void }
export interface SqlField { readonly box: HTMLElement; text(): string; show(text: string): void; grow(on: boolean): void; focus(): void; dispose(): void }
// An expression with the button that makes room for several lines and the list of the last ones.
function debugExpression(host: DebugExpressionHost, label: string, value = '', options: { enter?(): void; change?(): void } = {}) {
	const document = host.root.ownerDocument, box = gitPart(document, 'div', 'rb-dbgd-expression'), input = gitPart(document, 'textarea', 'rb-dbgd-code');
	input.rows = 1; input.value = value; input.spellcheck = false; input.setAttribute('aria-label', label);
	const expand = gitButton(document, 'screen-full', 'Expand', () => { const open = box.classList.toggle('rb-dbgd-open'); input.rows = open ? 5 : 1; input.focus(); });
	const recent = gitButton(document, 'chevron-down', 'Recent Expressions', () => {
		const list = host.history(), at = box.getBoundingClientRect();
		if (list.length) host.menu({ x: at.left, y: at.bottom + 2 }, 'Recent Expressions', list.map(text => ({ title: text, run: () => { input.value = text; input.focus(); options.change?.(); } })));
	});
	input.addEventListener('keydown', event => { if (event.key !== 'Enter' || event.shiftKey || box.classList.contains('rb-dbgd-open') && !event.ctrlKey) return; event.preventDefault(); if (options.enter) { event.stopPropagation(); options.enter(); } else options.change?.(); });
	input.addEventListener('change', () => options.change?.());
	box.append(input, expand, recent);
	return { box, input, disable(off: boolean) { for (const item of [input, expand, recent]) item.disabled = off; box.classList.toggle('rb-dbgd-off', off); } };
}

// The same with an editor of SQL. Where there is none, the text field stays.
function sqlExpression(host: DebugExpressionHost, label: string, value: string, over: HTMLElement | null, enter: () => void, sql?: { console: string; make(options: SqlFieldOptions): SqlField }) {
	const document = host.root.ownerDocument; let own: SqlField | undefined;
	try { if (sql && over) own = sql.make({ value, label, console: sql.console, over, enter }); } catch { /* The text field is as good for what is evaluated. */ }
	if (!own) { const plain = debugExpression(host, label, value, { enter }); plain.input.setSelectionRange(0, value.length); return { box: plain.box, focus: plain.input as HTMLElement, text: () => plain.input.value, dispose: () => undefined }; }
	const field = own, box = gitPart(document, 'div', 'rb-dbgd-expression'), expand = gitButton(document, 'screen-full', 'Expand', () => { field.grow(box.classList.toggle('rb-dbgd-open')); field.focus(); });
	const recent = gitButton(document, 'chevron-down', 'Recent Expressions', () => {
		const list = host.history(), at = box.getBoundingClientRect(); if (list.length) host.menu({ x: at.left, y: at.bottom + 2 }, 'Recent Expressions', list.map(text => ({ title: text, run: () => { field.show(text); field.focus(); } })));
	});
	box.append(field.box, expand, recent); return { box, focus: field.box, text: () => field.text(), dispose: () => field.dispose() };
}

// Return Value and Exception To Throw: one expression.
export function showDebugAsk(host: DebugExpressionHost, title: string): Promise<string | undefined> {
	return gitDialog(host, { title, width: 260 }, (body, frame) => {
		const read = () => field.input.value.trim() || undefined, field = debugExpression(host, 'Expression', '', { enter: () => { const value = read(); if (value) frame.finish(value); } });
		body.append(gitField(host.root.ownerDocument, 'Expression:', field.box)); body.classList.add('rb-dbgd-stacked');
		return { focus: field.input, read: () => { const value = read(); if (value) host.history(value); return value; } };
	});
}
// Add Stepping Filter: the class of the frame, or a pattern made of it.
export function showDebugFilter(host: GitDialogHost, type: string): Promise<string | undefined> {
	return gitDialog(host, { title: 'Add Stepping Filter', width: 360 }, (body, frame) => {
		const input = gitInput(host.root.ownerDocument, type, 'Class or pattern not to step into'); body.append(input); input.select();
		return { focus: input, read: () => { const value = input.value.trim(); if (/^(?:\*\.?)?[\p{L}_$][\p{L}\p{N}_$.]*(?:\.?\*)?$/u.test(value) && value.length <= 240) return value; frame.say('Enter a class name, or one that starts or ends with *.'); return undefined; } };
	});
}
// Settings > Debugger: a breakpoint somebody wrote something into is asked about before it goes.
export function showDebugRemoval(host: GitDialogHost, { condition, log }: { condition?: string; log?: string }): Promise<{ again: boolean } | undefined> {
	return gitDialog(host, { title: 'Confirm Removal', width: 400, ok: 'Remove', mark: 'question', text: [...condition ? [`Condition: ${condition}`] : [], ...log ? [`Logs: ${log}`] : []].join('\n') }, body => {
		const box = gitChoice(host.root.ownerDocument, 'checkbox', "Don't ask again", false); body.append(box.row);
		return { read: () => ({ again: !box.input.checked }) };
	});
}
export function showDebugTerminate(host: GitDialogHost, name: string): Promise<{ how: 'terminate' | 'disconnect'; again: boolean } | undefined> {
	return gitDialog(host, { title: `Process '${name}' Is Running`, width: 440, ok: 'Terminate', mark: 'warning', text: `Do you want to terminate the process '${name}'?` }, (body, frame) => {
		const document = host.root.ownerDocument, box = gitChoice(document, 'checkbox', "Don't ask again", false), leave = gitPart(document, 'button', 'rb-dialog-button', 'Disconnect');
		leave.type = 'button'; leave.addEventListener('click', () => frame.finish({ how: 'disconnect', again: !box.input.checked })); body.append(box.row); frame.accept.after(leave);
		return { read: () => ({ how: 'terminate' as const, again: !box.input.checked }) };
	});
}
export function showDebugParallel(host: GitDialogHost, name: string): Promise<{ again: boolean } | undefined> {
	return gitDialog(host, { title: `Process '${name}' Is Running`, width: 370, ok: 'Stop and Rerun', mark: 'question', text: `'${name}' is not allowed to run in parallel.\nWould you like to stop the running one?` }, body => {
		const box = gitChoice(host.root.ownerDocument, 'checkbox', 'Do not show this dialog in the future', false); body.append(box.row);
		return { read: () => ({ again: !box.input.checked }) };
	});
}
// After a build: whether the programs that are debugged get the new classes.
export async function showDebugReload(host: GitDialogHost, names: readonly string[]): Promise<{ reload: boolean; again: boolean }> {
	let box: ReturnType<typeof gitChoice> | undefined;
	const reload = await gitDialog<true>(host, { title: `Reload Changed Classes for ${names.join(', ')}`, width: 420, ok: 'Reload', mark: 'question', text: 'The build has compiled classes that the running program does not have yet.' }, body => {
		box = gitChoice(host.root.ownerDocument, 'checkbox', 'Do not show this dialog in the future', false); body.append(box.row); return { read: () => true as const };
	});
	return { reload: reload === true, again: !box?.input.checked };
}
export function showDebugText(host: GitDialogHost, text: string): void {
	void gitDialog<string>(host, { title: 'View Text', width: 340, height: 306, ok: 'Close', cancel: null }, (body, frame) => {
		const area = gitPart(host.root.ownerDocument, 'textarea', 'rb-dbgd-text'); area.readOnly = true; area.value = text; area.setAttribute('aria-label', 'Value'); body.append(area); frame.accept.classList.remove('rb-dialog-primary');
		return { focus: area, read: () => text };
	});
}
const debugResult = (name: string, value: IExpression, icon: DebugNode['icon'], failed = false, setting?: (key: string) => unknown): DebugNode => {
	const views = setting && readDebugViews(setting);
	const walk = (key: string, item: IExpression, label: string, kind: DebugNode['icon']): DebugNode => ({ key, name: label, icon: kind, expression: item, value: item.value, type: item.type, ...views && { shown: debugShown(item, views) },
		...item.hasChildren && !failed ? { children: async () => (await item.getChildren()).map(child => walk(`${key}/${child.name}`, child, child.name, debugInside(child))) } : {} });
	return { ...walk('value', value, name, icon), failed };
};
// `known`: the row it was opened from, whose own rows look as they do there.
export function showDebugInspect(host: GitDialogHost, name: string, value: IExpression, known?: DebugNode): void {
	void gitDialog<never>(host, { title: `Inspect '${name}'`, width: 320, height: 600 }, (body, frame) => {
		const document = host.root.ownerDocument, bar = gitPart(document, 'div', 'rb-dbgd-bar'), tree = createDebugTree(document, { label: name }); frame.dialog.classList.add('rb-dbg-free'); frame.footer.hidden = true;
		for (const [icon, title] of [['folder-active', 'Set Value…'], ['arrow-left', 'Back'], ['arrow-right', 'Forward']]) { const button = gitButton(document, icon, title, () => undefined); button.disabled = true; bar.append(button); }
		const item: DebugNode = known ? { ...known, key: 'value', name, icon: 'watch' } : debugResult(name, value, 'watch'); tree.show([item]); if (item.children) tree.toggle(item, true); tree.choose('value'); body.append(bar, tree.node);
		return { focus: tree.node, read: () => undefined };
	});
}
// Evaluate stays beside the editor while expressions are tried in the frame that has the focus.
export function showDebugEvaluate(host: DebugWindowHost & DebugExpressionHost, expression: string): void {
	void gitDialog<never>(host, { title: 'Evaluate', width: 500, height: 350, ok: 'Evaluate', cancel: 'Close', help: true }, (body, frame) => {
		const document = host.root.ownerDocument, result = createDebugTree(document, { label: 'Result' }), empty = gitPart(document, 'div', 'rb-dbgd-empty', 'Nothing to show'), holder = gitPart(document, 'div', 'rb-dbgd-result'); let turn = 0;
		const evaluate = async () => {
			const text = field.input.value.trim(), now = ++turn; if (!text) return;
			host.history(text); const value: DebugWatch = host.expression(text), at = host.debug.getViewModel().focusedStackFrame; await value.evaluate(at?.thread.session ?? host.debug.getViewModel().focusedSession, at, 'watch').catch(() => undefined); if (now !== turn) return;
			const failed = value.available === false; field.box.classList.toggle('rb-dbgd-wrong', failed); const item = debugResult('result', value, 'result', failed, host.setting); result.clearState(); result.show([item]); if (item.children) result.toggle(item, true); holder.replaceChildren(result.node);
		};
		const field = debugExpression(host, 'Expression', expression, { enter: () => void evaluate() }), note = gitPart(document, 'div', 'rb-dbgd-hint', 'Use Ctrl+Shift+Enter to add to Watches');
		field.input.addEventListener('keydown', event => { if (event.key === 'Enter' && event.ctrlKey && event.shiftKey && field.input.value.trim()) { event.preventDefault(); event.stopPropagation(); host.debug.addWatchExpression(field.input.value.trim()); } }, true);
		field.input.addEventListener('input', () => field.box.classList.remove('rb-dbgd-wrong')); frame.dialog.classList.add('rb-dbg-free', 'rb-dbgd-evaluate'); holder.append(empty);
		body.append(gitPart(document, 'div', 'rb-dbgd-label', 'Expression:'), field.box, note, gitPart(document, 'div', 'rb-dbgd-label', 'Result:'), holder); field.input.setSelectionRange(0, field.input.value.length);
		return { focus: field.input, read: () => { void evaluate(); return undefined; } };
	});
}
// Evaluate Expression… of a console (docs/desktop-04780-evaluate-expression.md): the same window as DataGrip 2026.3 shows it, whose Evaluate
// runs what the field holds in the session of the console. `evaluate` answers the rows of Result, or throws what went wrong.
// `more`: only the first rows were read, and the note is a link that has them counted by `count`.
export interface SqlEvaluation { key: string; icon: DebugNode['icon']; name: string; note?: string; more?: boolean; value?: string; valueType?: string; open?: boolean; children?: SqlEvaluation[] }
export function showSqlEvaluate(host: DebugExpressionHost, expression: string, evaluate: (text: string) => Promise<SqlEvaluation[]>, count: (text: string) => Promise<number>, sql?: { console: string; make(options: SqlFieldOptions): SqlField }): void {
	let leave = () => undefined as void;
	void gitDialog<never>(host, { title: 'Evaluate', width: 500, height: 350, ok: 'Evaluate', cancel: 'Close', help: true }, (body, frame) => {
		const document = host.root.ownerDocument, result = createDebugTree(document, { label: 'Result' }), empty = gitPart(document, 'div', 'rb-dbgd-empty', 'Nothing to show'), holder = gitPart(document, 'div', 'rb-dbgd-result'); let turn = 0;
		const node = (item: SqlEvaluation): DebugNode => ({ key: item.key, icon: item.icon, name: item.name, ...item.note !== undefined && { note: item.note }, ...item.value !== undefined && { value: item.value, valueType: item.valueType ?? '' },
			...item.children && { children: () => Promise.resolve(item.children!.map(node)) } });
		const run = async () => {
			const text = field.text().trim(), now = ++turn; if (!text) return;
			host.history(text); field.box.classList.remove('rb-dbgd-wrong');
			let items: SqlEvaluation[];
			try { items = await evaluate(text); } catch (error) { items = [{ key: 'error', icon: 'error', name: error instanceof Error ? error.message : String(error) }]; field.box.classList.add('rb-dbgd-wrong'); }
			if (now !== turn) return;
			// Counting puts the number of all rows in the place of the link; what is open stays open.
			const counted = (item: SqlEvaluation): DebugNode => { const made = node(item); if (item.more) made.link = () => {
				made.link = undefined; void count(text).then(rows => ({ note: `(${rows} rows)` }), error => ({ note: error instanceof Error ? error.message : String(error) })).then(({ note }) => { if (now === turn) { made.note = note; result.show(shown); } });
			}; return made; };
			const shown = items.map(counted); result.clearState(); result.show(shown);
			items.forEach((item, at) => { if (item.open) result.toggle(shown[at], true); }); if (shown[0] && shown[0].icon !== 'error') result.choose(shown[0].key); holder.replaceChildren(result.node);
		};
		const field = sqlExpression(host, 'Expression', expression, frame.dialog.parentElement, () => void run(), sql); leave = field.dispose;
		frame.dialog.classList.add('rb-dbg-free', 'rb-dbgd-evaluate'); holder.append(empty);
		body.append(gitPart(document, 'div', 'rb-dbgd-label', 'Expression:'), field.box, gitPart(document, 'div', 'rb-dbgd-label', 'Result:'), holder);
		return { focus: field.focus, read: () => { void run(); return undefined; } };
	}).finally(() => leave());
}
// Quick Evaluate Expression of a console (docs/desktop-04800-quick-evaluate.md): the answer in a popup under the caret, as DataGrip 2026.3
// shows it. One value stands behind its type and a long one is cut; ten rows are shown, and a link brings the others that were read. The
// caret stays in the editor: a key or a click elsewhere closes the popup.
export interface SqlQuickAnswer { error?: string; value?: { type: string; text: string }; columns?: { name: string; type: string }[]; rows?: string[][]; more?: boolean }
const quickRows = 10, quickText = 120;
export function showSqlQuickEvaluate(root: HTMLElement, anchor: { x: number; y: number; top: number }, answer: SqlQuickAnswer, actions: { count(): Promise<number>; closed(): void }): { close(): void } {
	const document = root.ownerDocument, view = document.defaultView!, box = gitPart(document, 'div', `rb-qe${answer.error === undefined ? '' : ' rb-qe-error'}`); let text: HTMLElement | undefined, done = false;
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Quick Evaluate Expression');
	const link = (name: string, run: () => void) => { const made = gitPart(document, 'button', 'rb-qe-link', name); made.type = 'button'; made.tabIndex = -1; made.addEventListener('mousedown', event => event.preventDefault()); made.addEventListener('click', run); return made; };
	const inside = (target: EventTarget | null) => box.contains(target as Node) || text?.contains(target as Node) === true;
	const close = () => { if (done) return; done = true; for (const [name, run] of heard) document.removeEventListener(name, run, true); text?.remove(); box.remove(); actions.closed(); };
	const heard: [string, (event: Event) => void][] = [
		['keydown', event => {
			const { key } = event as KeyboardEvent; if (['Shift', 'Control', 'Alt', 'Meta'].includes(key)) return;
			if (key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); if (text) { text.remove(); text = undefined; } else close(); return; }
			if (!inside(event.target)) close();
		}],
		['pointerdown', event => { if (!inside(event.target)) close(); }], ['wheel', event => { if (!inside(event.target)) close(); }],
	];
	// The whole text in a read-only field of its own.
	const whole = (value: string) => {
		text?.remove(); const had = document.activeElement as HTMLElement | null, area = gitPart(document, 'textarea', 'rb-qe-text'); area.readOnly = true; area.value = value; area.setAttribute('aria-label', 'Value'); text = area; root.append(area);
		const at = box.getBoundingClientRect(); area.style.left = `${Math.max(4, Math.min(at.left, view.innerWidth - area.offsetWidth - 4))}px`; area.style.top = `${Math.max(4, Math.min(at.bottom, view.innerHeight - area.offsetHeight - 4))}px`; endWithFocus(area, close, () => had?.focus()); area.focus();
	};
	if (answer.error !== undefined) box.append(gitPart(document, 'span', 'codicon codicon-error'), gitPart(document, 'span', '', answer.error));
	else if (answer.value) {
		const value = answer.value.text, long = value.length > quickText, line = gitPart(document, 'div', 'rb-qe-value');
		line.append(gitPart(document, 'span', 'rb-qe-type', `{${answer.value.type}}`), gitPart(document, 'span', '', (long ? `${value.slice(0, quickText - 3)}...` : value).replace(/\r?\n/gu, '\\n')));
		if (long) line.append(link('… View', () => whole(value))); box.append(line);
	} else {
		const { columns = [], rows = [] } = answer, table = gitPart(document, 'table', 'rb-qe-table'), head = gitPart(document, 'tr', ''), line = (cells: readonly string[]) => { const row = gitPart(document, 'tr', ''); row.append(...cells.map(cell => gitPart(document, 'td', '', cell))); return row; };
		head.append(...columns.map(({ name, type }) => gitPart(document, 'th', '', `${name}: ${type}`))); table.append(head, ...rows.slice(0, quickRows).map(line));
		const scroll = gitPart(document, 'div', 'rb-qe-rows'); scroll.append(table);
		if (rows.length > quickRows || answer.more) {
			const total = gitPart(document, 'div', 'rb-qe-total', 'Rows: '), number = (count: number) => gitPart(document, 'b', '', String(count));
			const some: HTMLElement = answer.more ? link(`${rows.length}+`, () => { void actions.count().then(count => { some.replaceWith(number(count)); }, error => { some.title = error instanceof Error ? error.message : String(error); }); }) : number(rows.length);
			total.append(some); box.append(total);
		}
		box.append(scroll);
		if (rows.length > quickRows) { const rest = link('More…', () => { box.style.width = `${box.offsetWidth}px`; box.style.height = `${box.offsetHeight}px`; rest.remove(); table.append(...rows.slice(quickRows).map(line));
			// The scroll bar gets room of its own, so that the columns still fit.
			box.style.width = `${box.offsetWidth + scroll.offsetWidth - scroll.clientWidth}px`; }); box.append(rest); }
	}
	root.append(box);
	const { offsetWidth: width, offsetHeight: height } = box; box.style.left = `${Math.max(4, Math.min(anchor.x, view.innerWidth - width - 4))}px`; box.style.top = `${anchor.y + height <= view.innerHeight - 4 ? anchor.y : Math.max(4, anchor.top - height)}px`;
	for (const [name, run] of heard) document.addEventListener(name, run, true);
	return { close };
}

/** `actions` holds the condition of an exception breakpoint and what it does, by the class; '' is any exception. */
export interface DebugExceptionState { any: boolean; caught: boolean; uncaught: boolean; types: { name: string; enabled: boolean }[]; filter: string; actions?: Record<string, { mode?: string; condition?: string }> }
export interface DebugPoints {
	java(): boolean;
	exceptions(): DebugExceptionState;
	keep(state: DebugExceptionState): void;
	// `once` removes a breakpoint at its first hit, `stay` leaves it on after the breakpoint it waits for was hit.
	option(id: string, name: 'once' | 'stay', value?: boolean): boolean;
	locate(point: { class: string; member: string }): Promise<{ uri: IBreakpoint['uri']; line: number } | undefined>;
	// `look` gives the classes of the mark, which change while the window is open.
	preview(box: HTMLElement, uri: IBreakpoint['uri'], line: number, look: () => string): () => void;
	// One on the line with the name of a method stops at the method.
	kind?(point: IBreakpoint): 'line' | 'method';
}
type DebugPointKind = 'line' | 'field' | 'method' | 'exception' | 'script';
/** `told` is what the debugger was told of it, `acts` whether that debugger knows more than either to stop or to log, `look` the classes of its mark. */
interface DebugPointRow { id: string; kind: DebugPointKind; group: string; text: string; title: string; enabled: boolean; told: BreakpointTold & { condition?: string }; acts: boolean; look: string; fixed?: boolean; line?: IBreakpoint; field?: IDataBreakpoint; method?: IFunctionBreakpoint; type?: string }
const debugLineGroups: Record<string, string> = { java: 'Java Line Breakpoints', groovy: 'Java Line Breakpoints', kt: 'Kotlin Line Breakpoints', kts: 'Kotlin Line Breakpoints', js: 'JavaScript Line Breakpoints', mjs: 'JavaScript Line Breakpoints', cjs: 'JavaScript Line Breakpoints', jsx: 'JavaScript Line Breakpoints', ts: 'JavaScript Line Breakpoints', tsx: 'JavaScript Line Breakpoints', py: 'Python Line Breakpoints', sql: 'SQL Breakpoints' };
const debugExceptionGroup = 'Java Exception Breakpoints', debugScriptGroup = 'JavaScript Exception Breakpoints';
// Lines that the Java debugger stops at. The debuggers of the others know a log message and no more.
const debugActingFiles = /\.(?:java|class|groovy|kts?)$/iu;
export function debugPointRows(debug: IDebugService, state: DebugExceptionState, java: boolean, kindOf?: DebugPoints['kind']): DebugPointRow[] {
	const model = debug.getModel(), short = (name: string) => name.slice(name.lastIndexOf('.') + 1), programs = model.getSessions(), active = model.areBreakpointsActivated();
	const look = (kind: 'line' | 'method' | 'field', point: IBreakpoint | IFunctionBreakpoint | IDataBreakpoint) => breakpointClass(breakpointSight(kind, point, programs, active));
	const thrown = (name: string, enabled: boolean) => { const told = state.actions?.[name] ?? {}; return { told, acts: true, look: breakpointClass({ kind: 'exception', enabled, muted: !active, condition: !!told.condition, free: breakpointAction(told).suspend === 'none' }) }; };
	const lines = [...model.getBreakpoints()].reverse().map(point => { const file = point.uri.path.slice(point.uri.path.lastIndexOf('/') + 1), text = `${file}:${point.lineNumber}`, kind = kindOf?.(point) ?? 'line'; return { id: point.getId(), kind: 'line' as const, group: debugLineGroups[file.slice(file.lastIndexOf('.') + 1).toLowerCase()] ?? 'Line Breakpoints', text, title: `${text}, ${breakpointKindNames[kind]}`, enabled: point.enabled, told: point, acts: debugActingFiles.test(file), look: look(kind, point), line: point }; });
	const fields = model.getDataBreakpoints().map(point => { const [type, member] = point.description.split('#'), text = member ? `${short(type)}.${member}` : point.description; return { id: point.getId(), kind: 'field' as const, group: 'Java Field Watchpoints', text, title: `${text}, Field watchpoint`, enabled: point.enabled, told: point, acts: true, look: look('field', point), field: point }; });
	const methods = model.getFunctionBreakpoints().map(point => { const text = point.name.replace('#', '.'); return { id: point.getId(), kind: 'method' as const, group: 'Java Method Breakpoints', text, title: `${text}, Method breakpoint`, enabled: point.enabled, told: point, acts: true, look: look('method', point), method: point }; });
	return [...lines, ...fields, ...methods, ...java ? [{ id: 'exception:', kind: 'exception' as const, group: debugExceptionGroup, text: 'Any exception', title: 'Any exception breakpoint', enabled: state.any, ...thrown('', state.any), fixed: true },
		...state.types.map(type => ({ id: `exception:${type.name}`, kind: 'exception' as const, group: debugExceptionGroup, text: type.name, title: `'${type.name}', Exception breakpoint`, enabled: type.enabled, ...thrown(type.name, type.enabled), type: type.name })),
		{ id: 'script:', kind: 'script' as const, group: debugScriptGroup, text: 'Any exception', title: 'Any exception breakpoint', enabled: false, told: {}, acts: false, look: breakpointClass({ kind: 'exception', enabled: false }), fixed: true }] : []];
}

/** What a breakpoint was told to do. */
export interface DebugPointData { condition?: string; hitCondition?: string; logMessage?: string; mode?: string }
/**
 * The popup of one breakpoint below its mark in the gutter, from a right click there and from Ctrl+Shift+F8 on its line (IntelliJ IDEA
 * 2026.3, docs/desktop-04870-breakpoint-popup.md). Everything counts at once; without Suspend the parts that log come up and stay, and none of
 * them has to be ticked. The debuggers of other languages either stop or log.
 */
export function showDebugPointPopup(host: DebugWindowHost & DebugExpressionHost, points: DebugPoints, id: string, at: { x: number; y: number }, back: () => void, earlier?: DebugPointData): { close(): void } | undefined {
	const document = host.root.ownerDocument, view = document.defaultView!, { debug } = host, model = debug.getModel(), rowNow = () => debugPointRows(debug, points.exceptions(), points.java(), points.kind).find(row => row.id === id), first = rowNow(); if (!first?.line) return undefined;
	const fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(error => host.say(error)); }, uri = first.line.originalUri, where = first.text, { acts } = first, told = breakpointAction(first.told), name = breakpointKindNames[points.kind?.(first.line) ?? 'line'];
	const update = (data: DebugPointData) => fail(debug.updateBreakpoints(uri, new Map([[id, data]]), false));
	const box = gitPart(document, 'div', 'rb-dbgd-popup'), line = (name: string, ...parts: (string | HTMLElement)[]) => { const own = gitPart(document, 'div', `rb-dbgd-line ${name}`); own.append(...parts); return own; };
	const tick = (label: string, checked: boolean, changed?: (on: boolean) => void) => { const item = gitChoice(document, 'checkbox', label, checked); item.input.disabled = !changed; item.input.addEventListener('change', () => changed?.(item.input.checked)); return item; };
	const enabled = tick('Enabled', first.enabled, on => { const row = rowNow(); if (row?.line) fail(debug.enableOrDisableBreakpoints(on, row.line)); });
	const write = () => {
		const log = logged.input.value.trim(); if (!acts) suspend.input.checked = !hit.input.checked && !log;
		update(acts ? breakpointTold(where, { suspend: !suspend.input.checked ? 'none' : thread.input.checked ? 'thread' : 'all', hit: hit.input.checked, stack: stack.input.checked, log, once: once.input.checked }) : { logMessage: debugLogMessage(where, hit.input.checked, log) }); whom(); grow();
	};
	const suspend = tick('Suspend:', told.suspend !== 'none', on => { if (!acts) { hit.input.checked = !on; if (on) logged.input.value = ''; } write(); }), all = gitChoice(document, 'radio', 'All', told.suspend !== 'thread', 'rb-dbgd-popup-suspend'), thread = gitChoice(document, 'radio', 'Thread', told.suspend === 'thread', 'rb-dbgd-popup-suspend');
	const whom = () => { all.input.disabled = thread.input.disabled = !acts || !suspend.input.checked; }; whom(); for (const item of [all, thread]) item.input.addEventListener('change', () => write());
	const condition = debugExpression(host, 'Condition:', first.line.condition ?? '', { change: () => { const text = condition.input.value.trim(); if (text) host.history(text); update({ condition: text || undefined }); }, enter: () => done() });
	const hit = tick('"Breakpoint hit" message', told.hit, () => write()), stack = tick('Stack trace', told.stack, acts ? () => write() : undefined), logged = debugExpression(host, 'Evaluate and log:', told.log, { change: () => { const text = logged.input.value.trim(); if (text) host.history(text); write(); }, enter: () => done() });
	const once = tick('Remove once hit', told.once || points.option(id, 'once'), on => { points.option(id, 'once', on && !acts); if (acts) write(); }), label = (text: string) => gitPart(document, 'div', 'rb-dbgd-label', text);
	const more = gitPart(document, 'button', 'rb-dbgd-popup-more', 'More (Ctrl+Shift+F8)'), accept = gitPart(document, 'button', 'rb-dialog-button', 'Done'), logs = gitPart(document, 'div', 'rb-dbgd-popup-logs'); more.type = accept.type = 'button'; logs.append(line('', 'Log:', hit.row, stack.row), label('Evaluate and log:'), logged.box, once.row); logs.hidden = true;
	const grow = () => { if (!suspend.input.checked || [hit, stack, once].some(item => item.input.checked) || logged.input.value) logs.hidden = false; place(); };
	const place = () => { const size = box.getBoundingClientRect(), left = Math.max(8, Math.min(at.x - size.width / 2, view.innerWidth - size.width - 8)); box.style.left = `${left}px`; box.style.top = `${Math.max(8, Math.min(at.y + 9, view.innerHeight - size.height - 8))}px`; box.style.setProperty('--rb-dbgd-arrow', `${at.x - left - 8}px`); };
	let isOpen = true;
	const close = (toEditor = true) => { if (!isOpen) return; isOpen = false; const field = document.activeElement; if (field instanceof view.HTMLElement && box.contains(field)) field.blur(); document.removeEventListener('pointerdown', outside, true); listener.dispose(); box.remove(); if (toEditor) back(); };
	const done = () => close(), all_ = () => { close(false); showDebugBreakpoints(host, points, id); };
	// The list of earlier expressions belongs to the popup.
	const outside = (event: Event) => { const target = event.target as Element | null; if (!box.contains(target) && !target?.closest?.('.rb-tool-window-context-menu')) close(false); };
	const listener = model.onDidChangeBreakpoints(() => { const row = rowNow(); if (!row) close(); else enabled.input.checked = row.enabled; });
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', name); const title = gitPart(document, 'h3', 'rb-dbgd-title', name);
	// A breakpoint that was removed from this line can come back as it was.
	if (earlier) { const restore = gitPart(document, 'button', 'rb-dbgd-popup-more', 'Restore previous breakpoint'); restore.type = 'button'; restore.addEventListener('click', () => { update({ condition: undefined, logMessage: undefined, mode: undefined, ...earlier }); close(); }); title.append(restore); }
	box.append(title, enabled.row, line('rb-dbgd-suspend', suspend.row, all.row, thread.row), label('Condition:'), condition.box, logs, line('rb-dbgd-popup-foot', more, accept));
	box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } else if (event.key === 'F8' && event.ctrlKey && event.shiftKey) { event.preventDefault(); event.stopPropagation(); all_(); } });
	more.addEventListener('click', all_); accept.addEventListener('click', done); endWithFocus(box, () => close(false), back, place => !!place.closest('.rb-tool-window-context-menu')); document.addEventListener('pointerdown', outside, true); host.root.append(box); grow(); condition.input.focus(); return { close };
}

export function showDebugBreakpoints(host: DebugWindowHost & DebugExpressionHost, points: DebugPoints, first?: string): void {
	const document = host.root.ownerDocument, { debug } = host, model = debug.getModel(), closed = new Set<string>(), groups = { package: false, file: false, class: false };
	let rows: DebugPointRow[] = [], shown: string | undefined, page: { dispose(): void } | undefined, turn = 0;
	const fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(error => host.say(error)); };
	const state = () => points.exceptions(), change = (next: Partial<DebugExceptionState>) => { points.keep({ ...state(), ...next }); draw(); };
	const enable = (row: DebugPointRow, on: boolean) => {
		if (row.enabled === on || row.kind === 'script') return;
		if (row.kind === 'exception') points.keep(row.type ? { ...state(), types: state().types.map(type => type.name === row.type ? { ...type, enabled: on } : type) } : { ...state(), any: on });
		else fail(debug.enableOrDisableBreakpoints(on, row.line ?? row.field ?? row.method));
	};
	const list = gitPart(document, 'div', 'rb-dbgd-list'), bar = gitPart(document, 'div', 'rb-dbgd-bar'), details = gitPart(document, 'div', 'rb-dbgd-details');
	const rowOf = (key: string) => rows.find(row => row.id === key), leaves = (row: GitTreeRow): DebugPointRow[] => row.rows ? row.rows.flatMap(leaves) : [rowOf(row.key)!];
	const tree = createGitTree(document, { label: 'Breakpoints', checks: true, closed, select: ([row]) => { if (row) show(row.key); }, check: () => {
		for (const row of tree.rows()) { const inside = leaves(row), was = inside.length > 0 && inside.every(item => item.enabled) || row.rows && inside.some(item => item.enabled), on = tree.checked.has(row.key); if (!!was !== on) { for (const item of inside) enable(item, on); break; } } draw();
	}, key: (event, [row]) => { if (event.key === 'Delete' && row && !row.rows) { remove(); return true; } return false; } });
	const draw = () => {
		rows = debugPointRows(debug, state(), points.java(), points.kind); const top: GitTreeRow[] = [];
		const leaf = (row: DebugPointRow): GitTreeRow => ({ key: row.id, text: row.text, icon: 'rocketbrain-breakpoint', className: row.look });
		// A group appears when it tells something apart; files are always named by their whole path.
		const split = (items: DebugPointRow[], prefix: string, levels: (keyof typeof groups)[]): GitTreeRow[] => {
			const [level, ...rest] = levels; if (!level) return items.map(leaf);
			const name = (row: DebugPointRow) => { const path = row.line?.uri.fsPath ?? '', file = path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1), type = (row.method?.name ?? row.field?.description ?? '').split('#')[0];
				return level === 'file' ? path : level === 'class' ? file.replace(/\.\w+$/u, '') || type.slice(type.lastIndexOf('.') + 1) : /[\\/](?:java|src|kotlin|groovy|test)[\\/]((?:[\w$]+[\\/])+)[^\\/]+$/u.exec(path)?.[1].slice(0, -1).replace(/[\\/]/gu, '.') ?? type.slice(0, Math.max(0, type.lastIndexOf('.'))); };
			const parts = new Map<string, DebugPointRow[]>(); for (const row of items) parts.set(name(row), [...parts.get(name(row)) ?? [], row]);
			if (level !== 'file' && parts.size < 2) return split(items, prefix, rest);
			return [...parts].flatMap(([text, inside]) => { const key = `${prefix}/${level}:${text}`; if (!text) return split(inside, prefix, rest); if (!known.has(key)) { known.add(key); closed.add(key); } return [{ key, text, icon: level === 'file' ? 'file-code' : level === 'class' ? 'symbol-class' : 'package', rows: split(inside, key, rest) }]; });
		};
		for (const group of new Set(rows.map(row => row.group))) { const items = rows.filter(row => row.group === group), { kind } = items[0]; top.push({ key: `group:${group}`, text: group, icon: 'rocketbrain-breakpoint', className: breakpointClass({ kind: kind === 'script' ? 'exception' : kind, enabled: true }), rows: kind === 'exception' || kind === 'script' ? items.map(leaf) : split(items, `group:${group}`, (['package', 'file', 'class'] as const).filter(level => groups[level])) }); }
		tree.checked.clear(); const mark = (list: readonly GitTreeRow[]) => { for (const row of list) { if (leaves(row).some(item => item.enabled)) tree.checked.add(row.key); if (row.rows) mark(row.rows); } }; mark(top);
		tree.show(top); for (const box of tree.node.querySelectorAll<HTMLElement>('.rb-gitw-row')) { const row = rowOf(box.dataset.key!); box.classList.toggle('rb-dbgd-disabled', !!row && !row.enabled); if (box.dataset.key?.startsWith('script:') || box.dataset.key === `group:${debugScriptGroup}`) box.querySelector('input')!.disabled = true; }
		if (shown !== undefined && !rowOf(shown) && !shown.startsWith('group:')) { const index = Math.max(0, order.indexOf(shown)); shown = undefined; const next = tree.rows()[Math.min(index, tree.rows().length - 1)]; if (next) { tree.select(next.key); show(next.key); } }
		order = tree.rows().map(row => row.key); buttons();
	};
	const known = new Set<string>(); let order: string[] = [];
	const remove = () => {
		const row = shown === undefined ? undefined : rowOf(shown); if (!row || row.fixed) return;
		if (row.line) fail(debug.removeBreakpoints(row.id)); else if (row.field) fail(debug.removeDataBreakpoints(row.id)); else if (row.method) fail(debug.removeFunctionBreakpoints(row.id)); else { const { [row.type!]: _, ...actions } = state().actions ?? {}; change({ types: state().types.filter(type => type.name !== row.type), actions }); }
	};
	const add = async (kind: 'field' | 'exception' | 'method') => {
		const two = (title: string, width: number, labels: [string, string], needed: RegExp) => gitDialog<[string, string]>(host, { title, width }, (body, frame) => { const inputs = labels.map(label => gitInput(document, '', label)); body.classList.add('rb-dbgd-stacked'); body.append(...inputs.map((input, index) => gitField(document, labels[index], input)));
			const read = (): [string, string] => [inputs[0].value.trim(), inputs[1].value.trim()], check = () => { const [type, member] = read(); frame.accept.disabled = !needed.test(type) || !/^[\w$<>*]+$/u.test(member); }; for (const input of inputs) input.addEventListener('input', check); check(); return { focus: inputs[0], read }; });
		if (kind === 'exception') {
			const name = await gitDialog<string>(host, { title: 'Enter Exception Class', width: 541 }, (body, frame) => { const input = gitInput(document, '', 'Search by Name'); body.classList.add('rb-dbgd-stacked'); body.append(gitField(document, 'Search by Name', input)); const check = () => { frame.accept.disabled = !/^(?:[\w$]+\.)*[\w$]+$/u.test(input.value.trim()); }; input.addEventListener('input', check); check(); return { focus: input, read: () => input.value.trim() }; });
			if (name) { change({ types: [...state().types.filter(type => type.name !== name), { name, enabled: true }] }); pick(`exception:${name}`); } return;
		}
		const answer = kind === 'field' ? await two('Add Field Watchpoint', 260, ['Fully qualified name of a class:', 'Field name:'], /^(?:[\w$]+\.)*[\w$]+$/u) : await two('Add Method Breakpoint', 340, ['Class pattern:', 'Method name:'], /^(?:[\w$*]+\.)*[\w$*]+$/u); if (!answer) return;
		const name = answer.join('#'), before = new Set(rows.map(row => row.id)); if (kind === 'method') debug.addFunctionBreakpoint({ name }); else await debug.addDataBreakpoint(fieldWatchpoint(name));
		draw(); const added = rows.find(row => !before.has(row.id)); if (added) pick(added.id);
	};
	const pick = (key: string) => { tree.select(key); show(key); };
	const plus = gitButton(document, 'add', 'Add Breakpoint', () => { const at = plus.getBoundingClientRect(), java = points.java(), when = (kind: 'field' | 'exception' | 'method') => java ? { run: () => fail(add(kind)) } : {}; host.menu({ x: at.left, y: at.bottom + 2 }, 'Add Breakpoint', [{ title: 'Java Field Watchpoints', ...when('field') }, { title: 'Java Exception Breakpoints', ...when('exception') }, { title: 'Java Method Breakpoints', ...when('method') }, { title: 'JavaScript Exception Breakpoints' }, { title: 'Kotlin Property Watchpoints' }]); });
	const minus = gitButton(document, 'remove', 'Remove Breakpoint', remove), level = (icon: string, title: string, name: keyof typeof groups) => { const button = gitButton(document, icon, title, () => { groups[name] = !groups[name]; button.setAttribute('aria-pressed', String(groups[name])); draw(); }); button.setAttribute('aria-pressed', 'false'); return button; };
	const buttons = () => { const row = shown === undefined ? undefined : rowOf(shown); minus.disabled = !row || !!row.fixed; };
	bar.append(plus, minus, level('package', 'Group by Package', 'package'), level('file-code', 'Group by File', 'file'), level('symbol-class', 'Group by Class', 'class')); list.append(bar, tree.node);

	// The right side: what the chosen breakpoint does.
	const show = (key: string) => {
		if (shown === key && details.childElementCount) { buttons(); return; }
		shown = key; buttons(); page?.dispose(); page = undefined; const row = rowOf(key);
		if (!row) { details.replaceChildren(gitPart(document, 'div', 'rb-dbgd-empty', 'Select a breakpoint')); return; }
		// The pages of fields, methods and exceptions are longer, and the window grows for them.
		if (row.kind !== 'line') details.closest<HTMLElement>('.rb-dialog')!.style.height = '710px';
		page = fill(row);
	};
	const fill = (row: DebugPointRow) => {
		const now = ++turn, undo: (() => void)[] = [], point = row.line ?? row.field ?? row.method, script = row.kind === 'script', { acts } = row, canCondition = !script, canLog = acts || !!row.line;
		const tick = (label: string, checked: boolean, changed?: (on: boolean) => void) => { const item = gitChoice(document, 'checkbox', label, checked); item.input.disabled = !changed; item.input.addEventListener('change', () => changed?.(item.input.checked)); return item; };
		const line = (name: string, ...parts: (string | HTMLElement)[]) => { const box = gitPart(document, 'div', `rb-dbgd-line ${name}`); box.append(...parts); return box; };
		const update = (data: DebugPointData & { triggeredBy?: string }) => { if (row.line) fail(debug.updateBreakpoints(row.line.originalUri, new Map([[row.id, data]]), false)); else if (row.field) fail(debug.updateDataBreakpoint(row.id, data)); else if (row.method) fail(debug.updateFunctionBreakpoint(row.id, { name: row.method.name, condition: row.method.condition, hitCondition: row.method.hitCondition, ...data }));
			else { const { [row.type ?? '']: own, ...others } = state().actions ?? {}, { mode, condition } = { ...own, ...data }; change({ actions: mode || condition ? { ...others, [row.type ?? '']: { mode, condition } } : others }); } };
		const enabled = tick('Enabled', row.enabled, script ? undefined : on => { enable(row, on); draw(); });
		const { condition } = row.told, told = breakpointAction(row.told), where = row.text;
		const write = () => {
			const log = logs.input.checked ? logged.input.value.trim() : ''; if (!acts) suspend.input.checked = !hit.input.checked && !log;
			update(acts ? breakpointTold(where, { suspend: !suspend.input.checked ? 'none' : thread.input.checked ? 'thread' : 'all', hit: hit.input.checked, stack: stack.input.checked, log, once: once.input.checked }) : { logMessage: debugLogMessage(where, hit.input.checked, log) }); whom();
		};
		// The debuggers of other languages go on after they wrote a log, so there a breakpoint either suspends or logs.
		const suspend = tick('Suspend:', told.suspend !== 'none', canLog ? on => { if (!acts) { hit.input.checked = !on; logs.input.checked = false; logged.disable(true); } write(); } : undefined), all = gitChoice(document, 'radio', 'All', told.suspend !== 'thread', 'rb-dbgd-suspend'), thread = gitChoice(document, 'radio', 'Thread', told.suspend === 'thread', 'rb-dbgd-suspend');
		const whom = () => { all.input.disabled = thread.input.disabled = !acts || !suspend.input.checked; }; whom(); for (const item of [all, thread]) item.input.addEventListener('change', () => write());
		const conditions = tick('Condition:', !!condition, canCondition ? on => { expression.disable(!on); if (on) expression.input.focus(); update({ condition: on ? expression.input.value.trim() || undefined : undefined }); } : undefined), expression = debugExpression(host, 'Condition', condition ?? '', { change: () => { if (conditions.input.checked) { if (expression.input.value.trim()) host.history(expression.input.value.trim()); update({ condition: expression.input.value.trim() || undefined }); } } }); expression.disable(!condition);
		const hit = tick('"Breakpoint hit" message', told.hit, canLog ? () => write() : undefined), stack = tick('Stack trace', told.stack, acts ? () => write() : undefined), logs = tick('Evaluate and log:', !!told.log, canLog ? on => { logged.disable(!on); if (on) logged.input.focus(); write(); } : undefined), logged = debugExpression(host, 'Evaluate and log', told.log, { change: () => write() }); logged.disable(!told.log);
		const once = tick('Remove once hit', told.once || points.option(row.id, 'once'), point ? on => { points.option(row.id, 'once', on && !acts); if (acts) write(); } : undefined), waits = gitPart(document, 'select', 'rb-dialog-input rb-dbgd-select'); waits.setAttribute('aria-label', 'Disable until hitting the following breakpoint'); waits.append(new (document.defaultView!.Option)('<None>', ''));
		for (const other of rows) if (other.line && other.id !== row.id) waits.append(new (document.defaultView!.Option)(other.text, other.id, false, row.line?.triggeredBy === other.id)); waits.disabled = !row.line;
		const again = gitChoice(document, 'radio', 'Disable again', !points.option(row.id, 'stay'), 'rb-dbgd-after'), stay = gitChoice(document, 'radio', 'Leave enabled', points.option(row.id, 'stay'), 'rb-dbgd-after'), after = () => { again.input.disabled = stay.input.disabled = !waits.value; }; after(); for (const item of [again, stay]) item.input.addEventListener('change', () => points.option(row.id, 'stay', stay.input.checked));
		waits.addEventListener('change', () => { update({ triggeredBy: waits.value || undefined }); after(); });
		const filter = (label: string, value = '', changed?: (text: string) => void, browse = true) => { const box = tick(label, !!value, changed ? on => { input.disabled = !on; if (on) input.focus(); changed(on ? input.value.trim() : ''); } : undefined), input = gitInput(document, value, label); input.disabled = !value; input.addEventListener('change', () => { if (box.input.checked) changed?.(input.value.trim()); }); const holder = gitPart(document, 'div', 'rb-dbgd-filter'); holder.append(input); if (browse) { const folder = gitButton(document, 'folder', 'Browse', () => undefined); folder.disabled = true; holder.append(folder); } return [box.row, holder]; };
		const count = filter('Pass count:', point?.hitCondition ?? '', point ? text => update({ hitCondition: /^\d+$/u.test(text) && Number(text) > 0 ? text : undefined }) : undefined, false);
		const left = gitPart(document, 'div', 'rb-dbgd-left'), right = gitPart(document, 'div', 'rb-dbgd-right'), columns = gitPart(document, 'div', 'rb-dbgd-columns'), exception = row.kind === 'exception' || script;
		left.append(line('', 'Log:', hit.row, stack.row), logs.row, line('rb-dbgd-indent', logged.box), ...row.line || row.field ? [once.row] : [], gitPart(document, 'div', 'rb-dbgd-label', 'Disable until hitting the following breakpoint:'), line('rb-dbgd-half', waits), line('rb-dbgd-half', 'After hit:', again.row, stay.row));
		right.append(...exception ? filter('Catch class filters:') : [], ...filter('Instance filters:'), ...row.kind === 'exception' ? filter('Class filters:', state().filter, text => points.keep({ ...state(), filter: text })) : filter('Class filters:'), ...count, ...filter('Caller filters:')); columns.append(left, right);
		details.replaceChildren(gitPart(document, 'h3', 'rb-dbgd-title', row.title), enabled.row, line('rb-dbgd-suspend', suspend.row, all.row, thread.row), conditions.row, line('rb-dbgd-indent', expression.box), columns);
		const section = (title: string, ...parts: HTMLElement[]) => { const box = gitPart(document, 'div', 'rb-dbgd-section'); box.append(gitPart(document, 'span', '', title), gitPart(document, 'hr')); details.append(box, ...parts.map(part => line('rb-dbgd-inner', part))); };
		if (exception) section('Notifications', ...(['caught', 'uncaught'] as const).map(name => tick(name === 'caught' ? 'Caught exception' : 'Uncaught exception', script || state()[name], script ? undefined : on => points.keep({ ...state(), [name]: on })).row));
		if (row.field) {
			const { field } = row, access = { read: field.accessType !== 'write', write: field.accessType !== 'read' };
			const set = (name: 'read' | 'write', on: boolean) => { access[name] = on; const accessType = access.read && access.write ? 'readWrite' : access.read ? 'read' : 'write'; if (!access.read && !access.write) { enable(row, false); draw(); return; } if (accessType === field.accessType) return; const key = row.id; shown = undefined; fail(debug.removeDataBreakpoints(key).then(() => debug.addDataBreakpoint({ description: field.description, src: field.src, canPersist: true, accessTypes: ['read', 'write', 'readWrite'], accessType, condition: field.condition, hitCondition: field.hitCondition, mode: field.mode })).then(() => { draw(); const same = rows.find(item => item.field?.description === field.description); if (same) pick(same.id); })); };
			section('Watch', tick('Field access', access.read, on => set('read', on)).row, tick('Field modification', access.write, on => set('write', on)).row);
		}
		if (row.method) section('Watch', tick('Emulated', true).row, tick('Method entry', true).row, tick('Method exit', false).row);
		const code = gitPart(document, 'div', 'rb-dbgd-preview'), place = row.line ? Promise.resolve({ uri: row.line.uri, line: row.line.lineNumber }) : point ? points.locate({ class: (row.method?.name ?? row.field!.description).split('#')[0], member: (row.method?.name ?? row.field!.description).split('#')[1] ?? '' }).catch(() => undefined) : Promise.resolve(undefined);
		void place.then(found => { if (!found || now !== turn) return; details.append(code); undo.push(points.preview(code, found.uri, found.line, () => rowOf(row.id)?.look ?? row.look)); });
		return { dispose() { for (const item of undo) item(); } };
	};

	const listener = model.onDidChangeBreakpoints(() => draw());
	void gitDialog<boolean>(host, { title: 'Breakpoints', width: 897, height: 624, ok: 'Done', cancel: null, help: true }, (body, frame) => {
		frame.dialog.classList.add('rb-dbgd-points'); body.append(list, details); draw(); const start = first && rowOf(first) ? first : rows[0]?.id; if (start) pick(start); else details.append(gitPart(document, 'div', 'rb-dbgd-empty', 'Select a breakpoint'));
		return { focus: tree.node, read: () => true };
	}).then(() => { listener.dispose(); page?.dispose(); turn++; });
}
// END ROCKETBRAIN DEBUG DIALOGS
