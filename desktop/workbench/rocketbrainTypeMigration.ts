import { createGitTree, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import type { FindAction, FindHost, FindRange, FindUsages } from './rocketbrainFindWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN TYPE MIGRATION
// The preview of Type Migration: a tab of its own in the Find tool window, laid out as IntelliJ IDEA 2026.3 shows it (orig-idea/pages-0326).
// Left what gets another type, each row below the one that asks for it, beside it the places that ask, below both what doesn't fit, and then the
// buttons. src/java/type-windows.js sends it.

// name: what changes. where: "of demo.Types". at: where it stands. places: what asks for the change.
export interface TypeMigrationRow { key: string; parent?: string; name: string; where: string; icon?: string; at: FindRange; places: FindUsages['places']; conflicts: FindUsages['places'] }
// The actions get the keys of the rows that were left out behind their own arguments.
export interface TypeMigrationRequest { id: string; title: { text: string; isStrong?: boolean }[]; rows: TypeMigrationRow[]; actions: FindAction[] }
export interface TypeMigrationPart { node: HTMLElement; show(): void; next(step: 1 | -1): void; dispose(): void }
interface TypeMigrationParts {
	// A list of usages with an editor, as in the other tabs.
	usages(usages: FindUsages): TypeMigrationPart;
	splitter(document: Document, upright: boolean, box: () => HTMLElement, move: (share: number) => void): HTMLElement;
	close(): void;
}

export const isTypeMigration = (request: unknown): request is TypeMigrationRequest => {
	const asked = request as Partial<TypeMigrationRequest> | undefined; return typeof asked?.id === 'string' && Array.isArray(asked.title) && Array.isArray(asked.rows) && asked.rows.length > 0 && Array.isArray(asked.actions);
};

export function createTypeMigrationTab(host: FindHost, request: TypeMigrationRequest, parts: TypeMigrationParts) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-fw-tab rb-tm'), upper = gitPart(document, 'div', 'rb-tm-upper'), left = gitPart(document, 'div', 'rb-tm-tree'), right = gitPart(document, 'div', 'rb-tm-part'), lower = gitPart(document, 'div', 'rb-tm-part rb-tm-lower'), foot = gitPart(document, 'div', 'rb-fw-foot'), out = new Set<string>(), closed = new Set<string>();
	let reasons: TypeMigrationPart | undefined, conflicts: TypeMigrationPart | undefined, chosen: string | undefined;
	const byKey = new Map(request.rows.map(row => [row.key, row])), below = (key: string): string[] => request.rows.filter(row => row.parent === key).flatMap(row => [row.key, ...below(row.key)]);
	const treeOf = (parent: string | undefined): GitTreeRow[] => request.rows.filter(row => row.parent === parent).map(row => {
		const rows = treeOf(row.key), pieces = [{ text: row.name, className: 'rb-tm-name' }, { text: ` ${row.where}`, className: 'rb-tm-where' }];
		return { key: row.key, text: `${row.name} ${row.where}`, icon: row.icon, pieces, className: out.has(row.key) ? 'rb-tm-out' : undefined, data: row, ...rows.length ? { rows } : {} };
	});
	const draw = () => tree.show(treeOf(undefined));
	const picked = () => tree.picked().map(row => row.data as TypeMigrationRow);
	// A row that is left out takes those with it that only it asks for.
	const exclude = () => { for (const row of picked()) for (const key of [row.key, ...below(row.key)]) out.add(key); draw(); };
	const include = () => { for (const row of picked()) { for (const key of [row.key, ...below(row.key)]) out.delete(key); for (let next = row.parent; next !== undefined; next = byKey.get(next)?.parent) out.delete(next); } draw(); };
	const open = () => { const [row] = picked(); if (row) void host.fill([row.at]).then(([place]) => place && host.open(place)).catch(host.say); };
	const entries = (): RecordedMenuEntry[] => [{ title: 'Exclude', key: 'Delete', run: exclude }, { title: 'Include', key: 'Insert', run: include }, '-', { title: 'Jump to Source', key: 'F4', run: open }, { title: 'Local History' }, { title: 'Git' }];
	const keys: Record<string, () => void> = { Delete: exclude, Insert: include, F4: open };
	const blank = (text: string) => gitPart(document, 'div', 'rb-gitw-blank', text);
	const listed = (heading: string, places: FindUsages['places']) => parts.usages({ id: `${request.id}:${heading}`, title: heading, caption: '', name: '', where: '', heading, places, actions: [] });
	const choose = (row: TypeMigrationRow | undefined) => {
		if (chosen === row?.key) return; chosen = row?.key; reasons?.dispose(); conflicts?.dispose(); reasons = row?.places.length ? listed('Found reasons to migrate', row.places) : undefined; conflicts = row?.conflicts.length ? listed('Found migration conflicts', row.conflicts) : undefined;
		right.replaceChildren(reasons?.node ?? blank(row && row.parent === undefined ? 'The migration starts here. The rows below it say why they change.' : 'Choose a row to see why its type changes.'));
		lower.replaceChildren(conflicts?.node ?? blank(row ? 'No conflicts here' : 'Choose a row to see its conflicts.'));
	};
	const tree = createGitTree(document, { label: 'Types to migrate', many: true, closed, openAny: true, open, select: rows => choose(rows[0]?.data as TypeMigrationRow | undefined), menu: (_rows, point) => host.menu(point, 'Type to migrate', entries()),
		key: event => { const run = event.ctrlKey || event.altKey || event.shiftKey ? undefined : keys[event.key]; run?.(); return !!run; } });
	const upright = parts.splitter(document, true, () => upper, share => { left.style.flex = `0 0 ${Math.round(share * 100)}%`; }), flat = parts.splitter(document, false, () => main, share => { upper.style.flex = `0 0 ${Math.round(share * 100)}%`; });
	const main = gitPart(document, 'div', 'rb-tm-main'); left.append(tree.node); upper.append(left, upright, right); main.append(upper, flat, lower);
	const buttons = [...request.actions, { label: 'Help' }].map(action => {
		const button = gitPart(document, 'button', 'rb-dialog-button', action.label), run = action as FindAction; button.type = 'button'; button.disabled = action.label === 'Help';
		button.addEventListener('click', () => { const left = [...out]; parts.close(); if (run.command) void host.act({ ...run, args: [...run.args ?? [], left] }, []).catch(host.say); }); return button;
	});
	foot.append(...buttons); node.append(main, foot); draw(); chosen = ''; choose(undefined);
	return {
		node, title: () => request.title.map(piece => piece.text).join(''), pieces: () => request.title, show: () => { reasons?.show(); conflicts?.show(); }, focus: () => buttons[0].focus(),
		next: (step: 1 | -1) => reasons?.next(step), rerun: async () => undefined, settings: () => undefined, same: () => undefined, dispose: () => { reasons?.dispose(); conflicts?.dispose(); reasons = conflicts = undefined; },
	};
}
// END ROCKETBRAIN TYPE MIGRATION
