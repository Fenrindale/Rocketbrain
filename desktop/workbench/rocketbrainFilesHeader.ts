import type { ITreeItem, ITreeView } from '../common/views.js';
import type { IViewsService } from '../services/views/common/viewsService.js';

interface FilesHeaderActions {
	tree: () => ITreeView | undefined;
	run: (command: string) => Promise<unknown>;
	error: (reason: Error) => void;
}

// BEGIN ROCKETBRAIN FILES HEADER
export async function openDatabaseFiles(views: IViewsService, focus = true): Promise<void> {
	if (!await views.openView('rocketbrain.dbFiles', focus)) {
		// The extension may still be activating. The dedicated container is already reachable.
		await views.openViewContainer('workbench.view.extension.rocketbrain-database-files', focus);
	}
}

const filesHeaderState = new WeakMap<HTMLButtonElement, {
	setEnabled(trusted: boolean, selectable: boolean): void;
	dispose(): void;
}>();

export function removeFilesHeader(options: HTMLButtonElement): void {
	filesHeaderState.get(options)?.dispose();
	filesHeaderState.delete(options);
}

export function updateFilesHeader(options: HTMLButtonElement, active: boolean, trusted: boolean,
	selectable: boolean, actions: FilesHeaderActions): void {
	const title = options.parentElement;
	if (!active || !title) { removeFilesHeader(options); return; }
	const existing = filesHeaderState.get(options);
	if (existing) { existing.setEnabled(trusted, selectable); return; }
	let generation = 0;
	const prefix = title.ownerDocument.createElement('div');
	prefix.className = 'rb-files-header-actions';
	const button = (name: string, icon: string, run: () => Promise<unknown>) => {
		const el = title.ownerDocument.createElement('button');
		el.type = 'button'; el.className = 'rb-files-action codicon codicon-' + icon;
		el.title = name; el.setAttribute('aria-label', name);
		el.addEventListener('click', () => { void run().catch(actions.error); });
		return el;
	};
	const attach = button('Attach Directory to Project', 'new-folder', () => actions.run('rocketbrain.db.project.attachDirectory'));
	const select = button('Select Opened File', 'target', () => actions.run('rocketbrain.db.files.selectOpenedFile'));
	const expand = button('Expand All', 'expand-all', async () => {
		// The pinned workbench attaches children to its rendered root. Asking the
		// extension for the root again replaces its handles while the old rows are visible.
		const tree = actions.tree() as (ITreeView & { root?: ITreeItem }) | undefined;
		if (!tree?.root?.children) return;
		const ticket = ++generation;
		const seen = new Set<string>();
		const pending = [...tree.root.children];
		for (let index = 0; index < pending.length; index++) {
			if (generation !== ticket || !tree.visible) return;
			const item = pending[index];
			if (!item.collapsibleState || seen.has(item.handle)) continue;
			seen.add(item.handle);
			await tree.expand(item);
			if (generation !== ticket || !tree.visible) return;
			for (const child of item.children ?? []) pending.push(child);
		}
	});
	const collapse = button('Collapse All', 'collapse-all', () => {
		generation++;
		return actions.run('workbench.actions.treeView.rocketbrain.dbFiles.collapseAll');
	});
	const hide = button('Hide Files', 'remove', () => actions.run('workbench.action.closeAuxiliaryBar'));
	const controls = [attach, select, expand, collapse, options, hide];
	const navigate = (event: KeyboardEvent) => {
		const enabled = controls.filter(control => !control.disabled);
		const index = enabled.indexOf(event.target as HTMLButtonElement);
		if (index === -1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		let next: number;
		switch (event.key) {
			case 'ArrowLeft': next = (index + enabled.length - 1) % enabled.length; break;
			case 'ArrowRight': next = (index + 1) % enabled.length; break;
			case 'Home': next = 0; break;
			case 'End': next = enabled.length - 1; break;
			default: return;
		}
		event.preventDefault();
		event.stopPropagation();
		enabled[next].focus();
	};
	title.addEventListener('keydown', navigate);
	prefix.append(attach, select, expand, collapse);
	title.insertBefore(prefix, options);
	title.append(hide);
	title.classList.add('rb-files-right-header');
	const header = {
		setEnabled(isTrusted: boolean, canSelect: boolean) { attach.disabled = !isTrusted; select.disabled = !canSelect; },
		dispose() {
			generation++;
			title.removeEventListener('keydown', navigate);
			prefix.remove(); hide.remove(); title.classList.remove('rb-files-right-header');
		}
	};
	filesHeaderState.set(options, header);
	header.setEnabled(trusted, selectable);
}
// END ROCKETBRAIN FILES HEADER
