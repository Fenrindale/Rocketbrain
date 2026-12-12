// BEGIN ROCKETBRAIN SETTINGS TREE
// The Settings tree as recorded in DataGrip 2026.3 (orig-dg/settings-tree-group-database-0241.png, -expanded-0241.png,
// -appearance-0241.png, -editor-0241.png, settings-tree-link-todo-0241.png, settings-tree-reopen-todo-0241.png):
// top rows in bold, groups that fold and unfold with the arrow, Right and Left, a group row that opens a page with a
// short description and links to its children, and only the path to the selected row unfolded when Settings opens.

export interface SettingsTreeNode {
	id: string; label: string; path: string[]; depth: number; page: boolean;
	children: SettingsTreeNode[]; parent?: SettingsTreeNode;
}
export const settingsGroupPrefix = 'group:';

export function buildSettingsTree(pages: readonly { id: string; path: readonly string[] }[]) {
	const roots: SettingsTreeNode[] = [];
	const byPath = new Map<string, SettingsTreeNode>();
	for (const page of pages) {
		let siblings = roots;
		let parent: SettingsTreeNode | undefined;
		page.path.forEach((label, index) => {
			const path = page.path.slice(0, index + 1), key = path.join('\u0000');
			let node = byPath.get(key);
			if (!node) {
				node = { id: settingsGroupPrefix + path.join(' › '), label, path, depth: index + 1, page: false, children: [], parent };
				byPath.set(key, node); siblings.push(node);
			}
			if (index === page.path.length - 1 && !node.page) { node.id = page.id; node.page = true; }
			parent = node; siblings = node.children;
		});
	}
	const byId = new Map<string, SettingsTreeNode>();
	const index = (nodes: SettingsTreeNode[]) => { for (const node of nodes) { byId.set(node.id, node); index(node.children); } };
	index(roots);
	return { roots, byId };
}

// The originals describe each group above its links; these are Rocketbrain's own words for the pages it has.
const groupDescriptions: Record<string, string> = {
	'Database': 'Set how queries run, how their results are shown, and how table data is edited.',
	'Appearance & Behavior': 'Change how the IDE looks and behaves.',
	'Editor': 'Set how the code editor looks and works.',
	'Editor › General': 'General settings of the code editor.',
	'Editor › Code Style › SQL': 'Code styles for SQL: the general style, and the dialects that can change it.',
	'Version Control': 'Set the folders under version control and the accounts for remote repositories.',
	'Build, Execution, Deployment': 'Set how projects are imported, built and run.',
	'Build, Execution, Deployment › Build Tools': 'Set how Maven and Gradle projects are imported and run.',
	'Tools': 'Set what runs when files are saved.',
};

export function createSettingsTree(host: any, ctx: {
	tree: HTMLElement; items: Map<string, HTMLElement>;
	selected(): string; select(id: string): void;
}) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const expanded = new Set<string>();
	let model = buildSettingsTree([]);
	let filtering = false;
	const open = (node: SettingsTreeNode) => node.children.length > 0 && (filtering || expanded.has(node.id));
	const focusSelected = () => { ctx.items.get(ctx.selected())?.focus(); };
	const choose = (id: string) => { ctx.select(id); focusSelected(); };
	const render = () => {
		for (let node = model.byId.get(ctx.selected())?.parent; node; node = node.parent) expanded.add(node.id);
		ctx.tree.replaceChildren(); ctx.items.clear();
		const add = (nodes: SettingsTreeNode[]) => {
			for (const node of nodes) {
				const unfolded = open(node), selected = node.id === ctx.selected();
				const row = element('button', node.depth === 1 ? 'rb-settings-page rb-settings-page-top' : 'rb-settings-page');
				row.type = 'button'; row.textContent = node.label; row.tabIndex = selected ? 0 : -1;
				row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(node.depth));
				row.setAttribute('aria-label', node.path.join(' > '));
				if (node.children.length) row.setAttribute('aria-expanded', String(unfolded));
				row.setAttribute('aria-selected', String(selected));
				row.classList.toggle('rb-settings-page-selected', selected);
				row.style.paddingLeft = `${12 + (node.depth - 1) * 16}px`;
				const twisty = element('span', node.children.length
					? `rb-settings-twisty codicon codicon-chevron-${unfolded ? 'down' : 'right'}` : 'rb-settings-twisty');
				twisty.setAttribute('aria-hidden', 'true');
				if (node.children.length && !filtering) twisty.addEventListener('click', (event?: MouseEvent) => {
					event?.stopPropagation(); event?.preventDefault(); toggle(node);
				});
				row.prepend(twisty);
				row.addEventListener('click', () => choose(node.id));
				ctx.items.set(node.id, row); ctx.tree.append(row);
				if (unfolded) add(node.children);
			}
		};
		add(model.roots);
	};
	// Folding a group that holds the selected row selects the group, as a tree does.
	const toggle = (node: SettingsTreeNode) => {
		if (expanded.has(node.id)) {
			expanded.delete(node.id);
			for (let inner = model.byId.get(ctx.selected())?.parent; inner; inner = inner.parent) {
				if (inner === node) { choose(node.id); return; }
			}
		} else expanded.add(node.id);
		render(); focusSelected();
	};
	ctx.tree.addEventListener('keydown', event => {
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		const rows = [...ctx.items.keys()];
		const at = rows.indexOf(ctx.selected()), node = model.byId.get(ctx.selected());
		let next: string | undefined;
		if (event.key === 'ArrowDown') next = rows[Math.min(rows.length - 1, at + 1)];
		else if (event.key === 'ArrowUp') next = rows[Math.max(0, at - 1)];
		else if (event.key === 'Home') next = rows[0];
		else if (event.key === 'End') next = rows[rows.length - 1];
		else if (event.key === 'ArrowRight' && node?.children.length) {
			if (!open(node)) { event.preventDefault(); event.stopPropagation(); toggle(node); return; }
			next = node.children[0].id;
		} else if (event.key === 'ArrowLeft' && node) {
			if (open(node) && !filtering) { event.preventDefault(); event.stopPropagation(); toggle(node); return; }
			next = node.parent?.id;
		} else return;
		event.preventDefault(); event.stopPropagation();
		if (next && next !== ctx.selected()) choose(next); else focusSelected();
	});
	return {
		build(pages: readonly { id: string; path: readonly string[] }[], filter: boolean) { model = buildSettingsTree(pages); filtering = filter; },
		has: (id: string) => model.byId.has(id),
		render, focusSelected,
		// A group row opens a page with the group name, a description and a link to each child; a link selects that row.
		renderGroupPage(content: HTMLElement, id: string) {
			const node = model.byId.get(id);
			if (!node) return;
			const heading = element('h3', 'rb-settings-heading'); heading.textContent = node.path.join(' › ');
			content.append(heading);
			const description = groupDescriptions[node.path.join(' › ')];
			if (description) { const text = element('p', 'rb-settings-group-intro'); text.textContent = description; content.append(text); }
			const links = element('div', 'rb-settings-group-links');
			for (const child of node.children) {
				const link = element('button', 'rb-settings-group-link'); link.type = 'button'; link.textContent = child.label;
				link.addEventListener('click', () => choose(child.id));
				links.append(link);
			}
			content.append(links);
		},
	};
}
// END ROCKETBRAIN SETTINGS TREE
