import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DATABASE CHANGES WINDOW
// The Database Changes tool window of DataGrip 2026.3 (docs/desktop-04270-database-changes-window.md). DataGrip opened it in the
// lower area with an empty list and "No differences" beside a toolbar of four buttons, three of them off; that is what this draws.
// Rocketbrain keeps the changes of a grid in the grid until they are submitted, so nothing is listed here.
export interface DatabaseChangesHost {
	readonly root: HTMLElement;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
}
const groupKey = 'rocketbrain.workbench.databaseChanges.groupByDirectory';

/** The Group By list behind the eye: one row, marked as DataGrip first showed it. */
export function databaseChangesGroupRows(byDirectory: boolean, toggle: () => void): RecordedMenuEntry[] {
	return [{ caption: 'Group By' }, { title: 'Directory', key: 'Ctrl+Alt+P', checked: byDirectory, stay: true, run: toggle }];
}

export function createDatabaseChangesWindow(host: DatabaseChangesHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-dbc');
	let byDirectory = host.read(groupKey) !== 'false', visible = false;
	const below = (button: HTMLElement) => { const box = button.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2 }; };
	const off = (icon: string, label: string) => { const button = gitButton(document, icon, label, () => undefined); button.disabled = true; return button; };
	const bar = gitPart(document, 'div', 'rb-dbc-bar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('aria-label', 'Database Changes actions');
	const group = gitButton(document, 'eye', 'Group By', button => host.menu(below(button), 'Group By', databaseChangesGroupRows(byDirectory, () => {
		byDirectory = !byDirectory; host.write(groupKey, String(byDirectory));
	})));
	group.setAttribute('aria-haspopup', 'menu');
	bar.append(off('diff', 'Show Diff (Ctrl+D)'), gitPart(document, 'div', 'rb-dbc-separator'), group, gitPart(document, 'div', 'rb-dbc-separator'),
		off('expand-all', 'Expand All (Ctrl+NumPad +)'), off('collapse-all', 'Collapse All (Ctrl+NumPad -)'));
	const tree = gitPart(document, 'div', 'rb-dbc-tree'); tree.tabIndex = 0; tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Changes');
	tree.append(gitPart(document, 'div', 'rb-dbc-empty', 'No differences'));
	node.append(bar, tree);
	return {
		node, get groupedByDirectory() { return byDirectory; },
		// Runs whenever the tool window headers are drawn; the window takes its pane while it is the one shown there. As in DataGrip,
		// the list gets the focus when the window comes up.
		update(shown: boolean, pane: () => HTMLElement | undefined) {
			const own = shown ? pane() : undefined, opened = !!own && !visible; visible = !!own;
			if (own && node.parentElement !== own) { own.classList.add('rb-gitw-body'); own.append(node); }
			if (opened) setTimeout(() => { if (visible) tree.focus({ preventScroll: true }); });
		},
		focus() { tree.focus({ preventScroll: true }); },
		dispose() { node.remove(); },
	};
}
// END ROCKETBRAIN DATABASE CHANGES WINDOW
