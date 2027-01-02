import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { createGitTree, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { drawnStructure } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import { showFileStructure } from './rocketbrainTreeSearch.js';
import type { FileStructureRow } from './rocketbrainTreeSearch.js';

// BEGIN ROCKETBRAIN STRUCTURE WINDOW
// The Structure tool window and the File Structure popup (Ctrl+F12) of a Java file, as IntelliJ IDEA 2026.3 shows them
// (docs/desktop-06010-tool-windows.md). src/java/structure-members-vscode.js knows what a file holds; here it is sorted, grouped and
// drawn. Every other file keeps the outline of Code OSS, in whose view this tree stands.

type StructurePlace = readonly [line: number, character: number];
export interface StructureMember {
	kind: string; name: string; text: string; type?: string; visibility?: string; parameters?: string[]; isStatic?: boolean; isFinal?: boolean; isAbstract?: boolean; isOld?: boolean;
	at?: StructurePlace; from?: StructurePlace; to?: StructurePlace; rows?: StructureMember[];
	/** The classes without a name and the lambdas in the code of a member. */
	unnamed?: StructureMember[];
	/** What a class has from the classes above it: each tells the class it is of. */
	inherited?: StructureMember[]; isInherited?: boolean; of?: string; uri?: string;
	/** The class above with the method that this one stands for. */
	over?: { name: string; isInterface: boolean };
}
export interface StructureModel { version: number; rows: StructureMember[]; isWhole: boolean; hasEngine?: boolean }
export interface StructureChoice { alphabetically: boolean; kind: boolean; visibility: boolean; anonymous: boolean; fields: boolean; inherited: boolean; lambdas: boolean; nonPublic: boolean; defining: boolean; properties: boolean }
const firstStructureChoice: StructureChoice = { alphabetically: false, kind: false, visibility: false, anonymous: false, fields: true, inherited: false, lambdas: false, nonPublic: true, defining: false, properties: false };
// Before 0.601.0 the outline showed Java too, with one sort for every language (rocketbrainTitlebar.ts). It counts for Java until something is chosen here.
const earlierSort = (sort: string | null): Partial<StructureChoice> => sort === 'name' ? { alphabetically: true } : sort === 'kind' ? { kind: true } : {};
const structureChoiceKey = 'rocketbrain.workbench.javaStructure.v1', structurePopupKey = 'rocketbrain.workbench.javaFileStructure.v1';

const structureKinds: Record<string, [icon: string, color: string, weight: number]> = {
	class: ['symbol-class', 'class', 10], record: ['symbol-class', 'class', 10], interface: ['symbol-interface', 'interface', 10], annotation: ['symbol-interface', 'interface', 10], enum: ['symbol-enum', 'enumerator', 10],
	initializer: ['symbol-namespace', 'namespace', 15], super: ['type-hierarchy-super', 'interface', 20], constructor: ['symbol-method', 'method', 30] as [string, string, number], method: ['symbol-method', 'method', 35], property: ['symbol-property', 'property', 40],
	field: ['symbol-field', 'field', 50], constant: ['symbol-enum-member', 'enumeratorMember', 50], anonymous: ['symbol-class', 'class', 55], lambda: ['symbol-function', 'function', 60] };
const structureVisibilities = ['public', 'protected', 'package', 'private'];
const isType = (row: StructureMember) => ['class', 'record', 'interface', 'annotation', 'enum'].includes(row.kind);

/** The name of the property that a field, a getter or a setter belongs to, with its type; nothing for any other member. */
export function structureProperty(row: StructureMember): { name: string; type: string; isField: boolean } | undefined {
	if (row.kind === 'field') return { name: row.name, type: row.type ?? '', isField: true };
	if (row.kind !== 'method') return undefined;
	const [, word, rest] = /^(get|is|set)([^a-z].*)$/u.exec(row.name) ?? []; if (!rest) return undefined;
	const name = /^.[A-Z]/u.test(rest) ? rest : rest[0].toLowerCase() + rest.slice(1), count = row.parameters?.length ?? 0;
	if (word === 'set') return count === 1 && row.type === 'void' ? { name, type: row.parameters![0], isField: false } : undefined;
	return count || !row.type || row.type === 'void' || word === 'is' && !/^(?:boolean|Boolean)$/u.test(row.type) ? undefined : { name, type: row.type, isField: false };
}

/** The rows of the tree for what was chosen in View Options. isPopup: File Structure puts the types behind the members when it goes by kind. */
export function structureRows(classes: readonly StructureMember[], choice: StructureChoice, isPopup = false): GitTreeRow[] {
	type Node = { member: StructureMember; below?: StructureMember[]; text: string; tail?: string; group?: string };
	const weight = (node: Node) => isPopup && isType(node.member) ? 70 : structureKinds[node.member.kind]?.[2] ?? 60, seen = (node: Node) => { const at = structureVisibilities.indexOf(node.member.visibility ?? ''); return at < 0 ? structureVisibilities.length : at; };
	const order = (a: Node, b: Node) => (choice.kind ? weight(a) - weight(b) : 0) || (choice.visibility ? seen(a) - seen(b) : 0) ||
		(choice.alphabetically ? a.member.name.localeCompare(b.member.name, 'en', { sensitivity: 'base' }) || a.text.localeCompare(b.text, 'en') : 0);
	const single = (member: StructureMember): Node => ({ member, text: member.text, tail: member.over ? `↑${member.over.name}` : member.isInherited ? `→${member.of}` : undefined });
	// The groups stand where their first member stood.
	const grouped = (list: StructureMember[]): Node[] => {
		const nodes: Node[] = [], groups = new Map<string, Node>(), properties = new Map<string, StructureMember[]>(), keyOf = (row: StructureMember) => { const own = choice.properties && !(choice.defining && (row.over || row.isInherited)) ? structureProperty(row) : undefined; return own && `${own.name}: ${own.type}|${!!row.isStatic}`; };
		for (const row of list) { const key = keyOf(row); if (key) properties.set(key, [...properties.get(key) ?? [], row]); }
		const into = (key: string, make: () => Node, row: StructureMember) => { let group = groups.get(key); if (!group) { group = make(); groups.set(key, group); nodes.push(group); } group.below!.push(row); };
		for (const row of list) {
			const above = choice.defining ? row.over?.name ?? (row.isInherited ? row.of : undefined) : undefined, key = above ? undefined : keyOf(row);
			if (above) into(`${row.over ? 'over' : 'from'}:${above}`, () => ({ member: { kind: 'super', name: above, text: above }, text: above, below: [], group: `${row.over ? 'over' : 'from'}:${above}` }), row);
			else if (key && properties.get(key)!.some(item => item.kind === 'method')) { const text = key.slice(0, key.lastIndexOf('|')); into(`property:${key}`, () => ({ member: { kind: 'property', name: text.split(':')[0], text, at: row.at, isInherited: row.isInherited, uri: row.uri }, text, below: [], group: `property:${key}` }), row); }
			else nodes.push(single(row));
		}
		return nodes;
	};
	const isShown = (row: StructureMember) => (choice.fields || !['field', 'constant'].includes(row.kind)) && (choice.nonPublic || row.visibility === 'public');
	const members = (row: StructureMember) => [...row.rows ?? [], ...choice.inherited ? row.inherited ?? [] : []].filter(isShown);
	const draw = (nodes: Node[], parent: string): GitTreeRow[] => {
		const keys = new Map<string, number>();
		return nodes.sort(order).map(node => {
			const { member } = node, base = `${parent}/${node.group ?? `${member.isInherited ? `${member.of}.` : ''}${member.kind}:${node.text}`}`, count = keys.get(base) ?? 0; keys.set(base, count + 1);
			const key = count ? `${base}#${count}` : base, [icon, color] = structureKinds[member.kind] ?? structureKinds.method;
			const unnamed = (member.unnamed ?? []).filter(row => row.kind === 'anonymous' ? choice.anonymous : choice.lambdas), isHeld = isType(member) || member.kind === 'anonymous';
			const below = node.below ? draw(node.below.map(single), key) : isHeld && !member.isInherited ? draw(grouped(members(member)), key) : draw(unnamed.map(single), key);
			const word = (member.kind === 'anonymous' || member.kind === 'lambda') && member.type ? ` (${member.type})` : '', tail = `${word}${node.tail ? ` ${node.tail}` : ''}`;
			return { key, text: node.text, icon, color: `var(--vscode-symbolIcon-${color}Foreground)`, data: member, ...member.visibility && member.kind !== 'initializer' ? { badge: member.visibility } : {},
				className: ['rb-sw-row', member.isInherited && !node.below && 'rb-sw-inherited', member.isStatic && member.kind !== 'enum' && 'rb-sw-static', member.isFinal && member.kind !== 'enum' && 'rb-sw-final', member.isAbstract && 'rb-sw-abstract', member.isOld && 'rb-sw-old', node.group?.startsWith('over:') && 'rb-sw-over'].filter(Boolean).join(' '),
				pieces: [{ text: node.text, className: 'rb-sw-name' }, ...tail ? [{ text: tail, className: 'rb-sw-tail' }] : []], ...below.length ? { rows: below } : {} };
		});
	};
	return draw(classes.map(single).filter(node => choice.nonPublic || node.member.visibility === 'public' || classes.length === 1), '');
}
/** The innermost row of the tree whose member holds a place. */
export function structureRowAt(rows: readonly GitTreeRow[], line: number, character: number): GitTreeRow | undefined {
	const isIn = ({ from, to, isInherited }: StructureMember) => !!from && !!to && !isInherited && (from[0] < line || from[0] === line && from[1] <= character) && (line < to[0] || line === to[0] && character <= to[1]);
	let best: GitTreeRow | undefined, size = Infinity;
	const walk = (list: readonly GitTreeRow[]) => { for (const row of list) { const member = row.data as StructureMember; if (isIn(member)) { const own = (member.to![0] - member.from![0]) * 1e5 + member.to![1] - member.from![1]; if (own <= size) { best = row; size = own; } } walk(row.rows ?? []); } };
	walk(rows); return best;
}
const choiceFrom = <T extends object>(text: string | null, first: T): T => {
	const choice = { ...first } as Record<string, unknown>; try { const saved = JSON.parse(text ?? '{}') as Record<string, unknown>; for (const key of Object.keys(first)) if (typeof saved?.[key] === 'boolean') choice[key] = saved[key]; } catch { /* The first choice. */ }
	return choice as T;
};

export interface StructureWorkbench {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void; read(key: string): string | null; write(key: string, value: string): void;
	/** The body of the view that holds the outline, while it is shown. */
	pane(): HTMLElement | undefined;
	/** Gives the editor the focus. */
	editor(): void;
	/** Always Select Opened Element and Navigate with Single Click of the Options menu. */
	followsCaret(): boolean; goesWithClick(): boolean;
	/** Tells when another editor came to the front or the window was shown or hidden. */
	onDidChangeEditor(run: () => void): { dispose(): void };
}
export function connectStructure(host: StructureWorkbench, wait = { typed: 450, moved: 120, again: [2500, 5000, 10000, 20000, 40000] }) {
	const document = host.root.ownerDocument, view = document.defaultView!, node = gitPart(document, 'div', 'rb-sw'), drops: { dispose(): void }[] = [];
	let choice = choiceFrom(host.read(structureChoiceKey), { ...firstStructureChoice, ...earlierSort(host.read('rocketbrain.workbench.structureSort')) }), service: ICodeEditorService | undefined, pane: HTMLElement | undefined;
	// What is shown: the file, its members, the rows that were closed and those that were seen before, so that a new one comes closed.
	interface Shown { uri: string; model: StructureModel; rows: GitTreeRow[]; picked: string; closed: Set<string>; seen: Set<string>; tries: number }
	let shown: Shown | undefined, turn = 0, timer = 0, moving = 0, editor: ICodeEditor | undefined, watching: { dispose(): void }[] = [], wantsFocus = false;
	const files = new Map<string, Shown>(), closed = new Set<string>();

	const memberOf = (row: GitTreeRow | undefined) => row?.data as StructureMember | undefined;
	/** Goes to the member of a row: the caret of the editor, or the file of a class above. */
	const go = (row: GitTreeRow | undefined, focus = true) => {
		const member = memberOf(row), at = member?.at; if (!member) return;
		if (member.isInherited) { if (member.uri) void host.run('rocketbrain.java.structure.open', member.uri, at, { focus, name: member.text }).catch(host.say); return; }
		if (!at || !editor) return;
		const place = { lineNumber: at[0] + 1, column: at[1] + 1 }; editor.setPosition(place); editor.revealPositionInCenterIfOutsideViewport(place); if (focus) editor.focus();
	};
	const memberKeys = ['Shift+F6', 'F6', 'Ctrl+F6', 'Ctrl+Shift+F6', 'Ctrl+Alt+N', 'Alt+Delete', 'Ctrl+Alt+Shift+T', 'Ctrl+Alt+F7', 'Ctrl+H', 'Ctrl+Alt+H', 'Ctrl+Shift+I', 'F11', 'Ctrl+F11', 'Alt+F7', 'Ctrl+Q'];
	const keyed = (event: KeyboardEvent, [row]: GitTreeRow[]) => {
		const name = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.key.length === 1 ? event.key.toUpperCase() : event.key}`;
		if (name === 'Escape') host.editor(); else if (['Enter', 'F4', 'Ctrl+B'].includes(name)) go(row); else if (name === 'Alt+F1') void host.run('rocketbrain.desktop.structure.selectIn').catch(host.say);
		else if (event.ctrlKey && ['NumpadAdd', 'Equal'].includes(event.code)) expand(true); else if (event.ctrlKey && ['NumpadSubtract', 'Minus'].includes(event.code)) expand(false);
		// The editor's own keys, with the caret at the member.
		else if (row && memberKeys.includes(name) && !memberOf(row)!.isInherited) void host.run('rocketbrain.desktop.structure.key', name.toLowerCase()).catch(host.say); else return false;
		return true;
	};
	const tree = createGitTree(document, { label: 'Structure', closed, openAny: true, key: keyed, open: row => go(row), empty: 'Structure is empty',
		select: ([row], isUser) => { if (shown && row) shown.picked = row.key; if (isUser && row && host.goesWithClick() && isPress) go(row, false); } });
	// Only a press goes to the member, not the arrow keys.
	let isPress = false; tree.node.addEventListener('mousedown', event => { isPress = event.button === 0 && !(event.target as HTMLElement).closest('.rb-gitw-twisty'); view.setTimeout(() => { isPress = false; }); }, true);
	node.append(tree.node);

	const all = (rows: readonly GitTreeRow[], level = 0): { row: GitTreeRow; level: number }[] => rows.flatMap(row => [{ row, level }, ...all(row.rows ?? [], level + 1)]);
	const draw = () => {
		if (!shown) return; shown.rows = structureRows(shown.model.rows, choice);
		for (const { row, level } of all(shown.rows)) if (row.rows && !shown.seen.has(row.key)) { shown.seen.add(row.key); if (level) closed.add(row.key); }
		const { picked } = shown; tree.show(shown.rows); if (picked && tree.rows().some(row => row.key === picked)) { if (tree.picked()[0]?.key !== picked) tree.select(picked); } else follow(true);
	};
	const expand = (isOpen: boolean) => { tree.setAll(isOpen); if (!isOpen && shown) { for (const row of shown.rows) closed.delete(row.key); tree.show(shown.rows); } };
	/** Chooses the member at the caret. */
	const follow = (isFirst = false) => {
		const place = editor?.getPosition(); if (!shown || !place || !isFirst && !host.followsCaret()) return;
		const row = structureRowAt(shown.rows, place.lineNumber - 1, place.column - 1); if (!row) { if (!tree.picked().length && shown.rows[0]) tree.select(shown.rows[0].key); return; }
		// A member in a closed class is shown when the caret asks for it.
		const path = (rows: readonly GitTreeRow[], above: GitTreeRow[] = []): GitTreeRow[] | undefined => { for (const item of rows) { if (item === row) return above; const found = path(item.rows ?? [], [...above, item]); if (found) return found; } return undefined; };
		let isOpened = false; for (const item of path(shown.rows) ?? []) isOpened = closed.delete(item.key) || isOpened; if (isOpened) tree.show(shown.rows);
		shown.picked = row.key; if (tree.picked()[0]?.key !== row.key) tree.select(row.key);
	};
	const isJava = () => editor?.getModel()?.getLanguageId() === 'java';
	const isAlive = (now: number) => now === turn && !!pane;
	/** Asks for the members: those of the text at once, then with what the engine knows of the classes above. */
	const fill = async (isFirst: boolean) => {
		const now = ++turn, model = editor?.getModel(), uri = model?.uri.toString(); view.clearTimeout(timer); if (!uri || !pane) return;
		const ask = (quick: boolean) => host.run<StructureModel>('rocketbrain.java.structure.model', uri, { inherited: choice.inherited || choice.defining, lambdas: choice.lambdas, quick }).catch(() => undefined);
		const take = (answer: StructureModel) => {
			if (!shown || shown.uri !== uri) {
				if (shown) { shown.closed = new Set(closed); files.delete(shown.uri); files.set(shown.uri, shown); if (files.size > 30) files.delete(files.keys().next().value!); }
				shown = files.get(uri) ?? { uri, model: answer, rows: [], picked: '', closed: new Set(), seen: new Set(), tries: 0 }; closed.clear(); for (const key of shown.closed) closed.add(key); shown.picked = ''; tree.clear();
			}
			shown.model = answer; draw();
		};
		if (isFirst) { const quick = await ask(true); if (!isAlive(now)) return; if (quick) take(quick); }
		const answer = await ask(false); if (!isAlive(now)) return;
		if (answer && (answer.isWhole || !shown || shown.uri !== uri || !shown.model.isWhole || shown.model.version !== answer.version)) take(answer);
		// The engine may still be starting. Then the arrows and the members of the classes above come later.
		if (shown?.uri === uri) { if (answer?.isWhole) shown.tries = 0; else if (shown.tries < wait.again.length) timer = view.setTimeout(() => void fill(false), wait.again[shown.tries++]); }
	};
	const leave = () => { turn++; view.clearTimeout(timer); view.clearTimeout(moving); for (const item of watching.splice(0)) item.dispose(); editor = undefined; };
	const hide = () => { leave(); if (pane) pane.classList.remove('rb-sw-on'); pane = undefined; node.remove(); };
	/** Takes the place of the outline while a Java file is in front, and gives it back for any other one. */
	const update = () => {
		const body = host.pane(), next = service?.getActiveCodeEditor() ?? undefined, isWanted = !!body?.isConnected && !!next && next.getModel()?.getLanguageId() === 'java' && !(next as unknown as { isSimpleWidget?: boolean }).isSimpleWidget;
		// The focus in the window itself leaves the file in front as it was.
		if (!next && body && pane === body && editor?.getModel()) return;
		if (!isWanted) { if (pane) hide(); return; }
		if (pane !== body) { if (pane) hide(); pane = body; pane!.classList.add('rb-sw-on'); pane!.append(node); } else if (node.parentElement !== body) body!.append(node);
		const isSame = editor === next && shown?.uri === next!.getModel()!.uri.toString(); if (isSame) { if (wantsFocus) focus(); return; }
		leave(); editor = next!;
		watching.push(editor.onDidChangeModel(() => { update(); if (editor && isJava()) void fill(true); }), editor.onDidChangeModelLanguage(() => update()),
			editor.onDidChangeModelContent(() => { turn++; if (shown) shown.tries = 0; view.clearTimeout(timer); timer = view.setTimeout(() => void fill(false), wait.typed); }),
			editor.onDidChangeCursorPosition(() => { view.clearTimeout(moving); moving = view.setTimeout(() => { if (!node.contains(document.activeElement)) follow(); }, wait.moved); }));
		void fill(true).then(() => { if (wantsFocus) focus(); });
	};
	const focus = () => { if (pane && shown) { wantsFocus = false; tree.node.focus({ preventScroll: true }); if (!tree.picked().length) follow(true); return true; } wantsFocus = !!pane; return !!pane; };

	// ----- Ctrl+F12
	interface PopupChoice { inherited: boolean; anonymous: boolean; lambdas: boolean; kind: boolean; visibility: boolean; alphabetically: boolean; narrow: boolean }
	let inPopup = choiceFrom<PopupChoice>(host.read(structurePopupKey), { inherited: false, anonymous: false, lambdas: false, kind: true, visibility: false, alphabetically: true, narrow: true }), closePopup: (() => void) | undefined;
	const popup = async (value: unknown) => {
		const target = service?.getActiveCodeEditor(), model = target?.getModel(), uri = model?.uri.toString(); if (!target || !model || typeof value !== 'string' || !uri) return undefined;
		const ask = (quick: boolean) => host.run<StructureModel>('rocketbrain.java.structure.model', uri, { inherited: true, lambdas: true, quick }).catch(() => undefined); let found = await ask(true); if (!found) return undefined;
		const save = () => host.write(structurePopupKey, JSON.stringify(inPopup)), members: StructureMember[] = [], place = target.getPosition();
		const rowsNow = (): FileStructureRow[] => {
			const rows = structureRows(found!.rows, { ...firstStructureChoice, ...inPopup }, true); members.length = 0;
			return all(rows).map(({ row, level }) => { members.push(row.data as StructureMember); return { depth: level, label: row.text, id: row.key, tree: row, detail: row.pieces?.[1]?.text.trim() }; });
		};
		const first = rowsNow(), chosen = place && structureRowAt(first.map(row => row.tree!).filter((_, index) => first[index].depth === 0), place.lineNumber - 1, place.column - 1); let refresh: (() => void) | undefined;
		closePopup?.();
		const answer = new Promise<number | undefined>(resolve => {
			closePopup = showFileStructure(host.root, { title: model.uri.path.split('/').at(-1) ?? '', isSearched: true, isWide: true, rows: first, selected: Math.max(0, first.findIndex(row => row.tree === chosen)),
				boxes: [{ label: 'Inherited members (Ctrl+F12)', key: 'f12', checked: inPopup.inherited }, { label: 'Anonymous classes (Ctrl+I)', key: 'i', checked: inPopup.anonymous }, { label: 'Lambdas (Ctrl+L)', key: 'l', checked: inPopup.lambdas }],
				remake: boxes => { inPopup = { ...inPopup, inherited: boxes[0], anonymous: boxes[1], lambdas: boxes[2] }; save(); return rowsNow(); }, isNarrow: () => inPopup.narrow, connect: draw => { refresh = draw; },
				options: (point, changed) => { const toggle = (title: string, key: keyof PopupChoice) => ({ title, checked: inPopup[key], stay: true, run: () => { inPopup = { ...inPopup, [key]: !inPopup[key] }; save(); changed(); } });
					host.menu(point, 'File Structure Options', [toggle('By Kind', 'kind'), toggle('By Visibility', 'visibility'), toggle('Alphabetically', 'alphabetically'), '-', toggle('Narrow down on typing', 'narrow')]); } },
				picked => { closePopup = undefined; resolve(picked && 'row' in picked ? picked.row : undefined); }, () => target.focus());
		});
		void ask(false).then(whole => { if (whole && closePopup) { found = whole; refresh?.(); } });
		// The command is done as soon as the popup stands, so that the extension doesn't show one of its own.
		void answer.then(index => { const member = index === undefined ? undefined : members[index]; if (!member) return; const before = editor; editor = target; go({ key: '', text: '', data: member }); editor = before; });
		return true;
	};

	drawnStructure.choice = () => choice as unknown as Record<string, boolean>;
	drawnStructure.choose = key => { choice = { ...choice, [key]: !choice[key as keyof StructureChoice] }; host.write(structureChoiceKey, JSON.stringify(choice)); if (shown) draw(); if (['inherited', 'lambdas', 'defining'].includes(key) && choice[key as keyof StructureChoice]) void fill(false); };
	drawnStructure.expand = isOpen => { if (!pane) return false; expand(isOpen); return true; };
	drawnStructure.focus = focus;
	drawnStructure.range = () => { const at = pane && node.contains(document.activeElement) ? memberOf(tree.picked()[0]) : undefined; return at?.at && !at.isInherited ? { startLineNumber: at.at[0] + 1, startColumn: at.at[1] + 1, endLineNumber: at.at[0] + 1, endColumn: at.at[1] + 1 } : undefined; };
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.structure.connect', (accessor: ServicesAccessor) => { service = accessor.get(ICodeEditorService); update(); }), host.onDidChangeEditor(update), host.command('rocketbrain.desktop.javaFileStructure', popup),
		host.command('rocketbrain.desktop.structure.expandAll', async () => { if (!drawnStructure.expand!(true)) await host.run('outline.expand'); }), host.command('rocketbrain.desktop.structure.collapseAll', async () => { if (!drawnStructure.expand!(false)) await host.run('outline.collapse'); }));
	void host.run('rocketbrain.desktop.structure.connect').catch(() => undefined);
	return { update, focus, dispose() { closePopup?.(); hide(); drawnStructure.choice = drawnStructure.choose = drawnStructure.expand = drawnStructure.focus = drawnStructure.range = undefined; for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN STRUCTURE WINDOW
