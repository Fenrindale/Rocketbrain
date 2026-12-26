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

// Rows the originals mark as applied to the current project only, recorded with every group unfolded by its arrow so that no
// page was opened (orig-dg/settings-tree-mark-paths-0248.json, orig-idea/settings-tree-mark-paths-0248.json, from the shots
// settings-tree-fresh-*-0248.png). The originals drop the mark of a few rows once their page has been opened in the dialog
// (settings-tree-marks-*-0248.png, settings-tree-visited-*-0248.png).
const projectMarks: Record<'java' | 'database', ReadonlySet<string>> = {
	java: new Set([
		'Appearance & Behavior > System Settings', 'Appearance & Behavior > File Colors', 'Appearance & Behavior > Scopes',
		'Appearance & Behavior > Required Plugins', 'Appearance & Behavior > Path Variables', 'Editor > General > Auto Import',
		'Editor > Inspections', 'Editor > File and Code Templates', 'Editor > File Encodings', 'Editor > Copyright',
		'Editor > Copyright > Copyright Profiles', 'Editor > Copyright > Formatting', 'Editor > Copyright > Formatting > CSS',
		'Editor > Copyright > Formatting > DTD', 'Editor > Copyright > Formatting > Groovy',
		'Editor > Copyright > Formatting > HTML', 'Editor > Copyright > Formatting > Java',
		'Editor > Copyright > Formatting > JavaScript', 'Editor > Copyright > Formatting > Kotlin',
		'Editor > Copyright > Formatting > Properties', 'Editor > Copyright > Formatting > Shell Script',
		'Editor > Copyright > Formatting > SPI', 'Editor > Copyright > Formatting > SVG',
		'Editor > Copyright > Formatting > TypeScript', 'Editor > Copyright > Formatting > XHTML',
		'Editor > Copyright > Formatting > XML', 'Editor > Inlay Hints', 'Editor > Language Injections',
		'Editor > Language Injections > Advanced', 'Editor > Natural Languages > Spelling', 'Editor > Reader Mode',
		'Version Control', 'Version Control > Changelists', 'Version Control > Commit', 'Version Control > Confirmation',
		'Version Control > Directory Mappings', 'Version Control > Issue Navigation', 'Version Control > Shelf',
		'Version Control > Git', 'Version Control > GitHub', 'Version Control > GitLab',
		'Build, Execution, Deployment > Build Tools', 'Build, Execution, Deployment > Build Tools > Maven',
		'Build, Execution, Deployment > Build Tools > Maven > Archetype Catalogs',
		'Build, Execution, Deployment > Build Tools > Maven > Ignored Files',
		'Build, Execution, Deployment > Build Tools > Maven > Importing',
		'Build, Execution, Deployment > Build Tools > Maven > Repositories',
		'Build, Execution, Deployment > Build Tools > Maven > Runner',
		'Build, Execution, Deployment > Build Tools > Maven > Running Tests', 'Build, Execution, Deployment > Build Tools > Gradle',
		'Build, Execution, Deployment > Build Tools > Gant', 'Build, Execution, Deployment > Compiler',
		'Build, Execution, Deployment > Compiler > Annotation Processors', 'Build, Execution, Deployment > Compiler > Excludes',
		'Build, Execution, Deployment > Compiler > Groovy Compiler', 'Build, Execution, Deployment > Compiler > Java Compiler',
		'Build, Execution, Deployment > Compiler > Kotlin Compiler', 'Build, Execution, Deployment > Compiler > RMI Compiler',
		'Build, Execution, Deployment > Compiler > Validation', 'Build, Execution, Deployment > Coverage',
		'Build, Execution, Deployment > Debugger > Async Stack Traces', 'Build, Execution, Deployment > Docker',
		'Build, Execution, Deployment > Remote Jar Repositories', 'Languages & Frameworks > JavaScript',
		'Languages & Frameworks > JavaScript > Code Quality Tools',
		'Languages & Frameworks > JavaScript > Code Quality Tools > ESLint',
		'Languages & Frameworks > JavaScript > Code Quality Tools > JSHint', 'Languages & Frameworks > JavaScript > Libraries',
		'Languages & Frameworks > JavaScript > Prettier', 'Languages & Frameworks > JavaScript > Storybook',
		'Languages & Frameworks > JavaScript > Vite', 'Languages & Frameworks > JavaScript > Webpack',
		'Languages & Frameworks > JavaScript Runtime', 'Languages & Frameworks > JVM Logging',
		'Languages & Frameworks > Kotlin > Kotlin Scripting', 'Languages & Frameworks > Ktor',
		'Languages & Frameworks > Language Servers', 'Languages & Frameworks > Lombok', 'Languages & Frameworks > Markdown',
		'Languages & Frameworks > OpenAPI Specifications', 'Languages & Frameworks > Schemas and DTDs',
		'Languages & Frameworks > Schemas and DTDs > Default XML Schemas',
		'Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings',
		'Languages & Frameworks > Schemas and DTDs > Remote JSON Schemas', 'Languages & Frameworks > Schemas and DTDs > XML Catalog',
		'Languages & Frameworks > Style Sheets', 'Languages & Frameworks > Style Sheets > Stylelint',
		'Languages & Frameworks > Template Data Languages', 'Languages & Frameworks > TypeScript',
		'Languages & Frameworks > TypeScript > TSLint', 'Languages & Frameworks > XSLT File Associations', 'AI > Air > Chat',
		'AI > Air > Commit Message', 'AI > Skills', 'Tools > Actions on Save', 'Tools > HTTP Client', 'Tools > Qodana',
		'Tools > Shared Indexes', 'Tools > Startup Tasks', 'Tools > Terminal',
	]),
	database: new Set([
		'Database > Database Explorer', 'Database > SQL Dialects', 'Database > SQL Resolution Scopes',
		'Appearance & Behavior > System Settings', 'Appearance & Behavior > File Colors', 'Appearance & Behavior > Scopes',
		'Appearance & Behavior > Required Plugins', 'Appearance & Behavior > Path Variables', 'Editor > General > Auto Import',
		'Editor > Inspections', 'Editor > File and Code Templates', 'Editor > File Encodings', 'Editor > Inlay Hints',
		'Editor > Language Injections', 'Editor > Natural Languages > Spelling', 'Editor > Reader Mode', 'Version Control',
		'Version Control > Changelists', 'Version Control > Commit', 'Version Control > Confirmation',
		'Version Control > Directory Mappings', 'Version Control > Issue Navigation', 'Version Control > Shelf',
		'Version Control > Git', 'Languages > Markdown', 'Languages > Schemas and DTDs',
		'Languages > Schemas and DTDs > Default XML Schemas', 'Languages > Schemas and DTDs > JSON Schema Mappings',
		'Languages > Schemas and DTDs > Remote JSON Schemas', 'Languages > Schemas and DTDs > XML Catalog',
		'Languages > XSLT File Associations', 'AI > Air > Chat', 'AI > Air > Commit Message', 'AI > Skills', 'Tools > Build Tools',
		'Tools > Actions on Save', 'Tools > Coverage', 'Tools > SSH Configurations', 'Tools > Terminal',
	]),
};
const projectMarksUntilOpened: ReadonlySet<string> = new Set([
	'Editor > General > Auto Import', 'Editor > File and Code Templates', 'Editor > Inlay Hints', 'Languages > Markdown',
	'Languages & Frameworks > Markdown', 'Tools > Shared Indexes',
]);
export const projectMarkTooltip =
	'Settings marked with this icon are only applied to the current project. Non-marked settings are applied to all projects.';

// The originals describe each group above its links; these are Rocketbrain's own words for the pages it has.
const groupDescriptions: Record<string, string> = {
	'Database': 'Set how queries run, how their results are shown, and how table data is edited.',
	'Appearance & Behavior': 'Change how the IDE looks and behaves.',
	'Editor': 'Set how the code editor looks and works.',
	'Editor › General': 'General settings of the code editor.',
	'Editor › Code Style › SQL': 'Code styles for SQL: the general style, and the dialects that can change it.',
	'Editor › Code Style › Style Sheets': 'Code styles for style sheets.',
	'Version Control': 'Set the folders under version control and the accounts for remote repositories.',
	'Build, Execution, Deployment': 'Set how projects are imported, built and run.',
	'Build, Execution, Deployment › Build Tools': 'Set how Maven and Gradle projects are imported and run.',
	'Tools': 'Set what runs when files are saved.',
};

export function createSettingsTree(host: any, ctx: {
	tree: HTMLElement; items: Map<string, HTMLElement>; search: HTMLInputElement; sought(): void;
	selected(): string; select(id: string): void; mode(): 'java' | 'database';
	// A page that shows the project's own values at the moment keeps its project mark after it was opened.
	project?(id: string): boolean;
}) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const expanded = new Set<string>();
	let model = buildSettingsTree([]);
	let filtering = false;
	// Pages shown since the dialog opened: a few rows lose their project mark then.
	const opened = new Set<string>();
	const projectLevel = (node: SettingsTreeNode) => {
		const path = node.path.join(' > ');
		return projectMarks[ctx.mode()].has(path) && !(projectMarksUntilOpened.has(path) && opened.has(node.id) && !ctx.project?.(node.id));
	};
	const projectMark = (title: boolean) => {
		const mark = element('span', 'rb-settings-project-mark codicon codicon-window');
		if (title) { mark.title = projectMarkTooltip; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', projectMarkTooltip); }
		else mark.setAttribute('aria-hidden', 'true');
		return mark;
	};
	const open = (node: SettingsTreeNode) => node.children.length > 0 && (filtering || expanded.has(node.id));
	const focusSelected = () => { ctx.items.get(ctx.selected())?.focus(); };
	const choose = (id: string) => { ctx.select(id); focusSelected(); };
	// Up and Down walk the tree while the search field has the focus.
	const walk = (step: number) => { const rows = [...ctx.items.keys()], next = rows[Math.max(0, Math.min(rows.length - 1, rows.indexOf(ctx.selected()) + step))]; if (next && next !== ctx.selected()) ctx.select(next); };
	const render = () => {
		for (let node = model.byId.get(ctx.selected())?.parent; node; node = node.parent) expanded.add(node.id);
		opened.add(ctx.selected());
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
				if (projectLevel(node)) row.append(projectMark(false));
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
		} else {
			// A letter typed in the tree goes into the search field, and the tree keeps the focus.
			const text = ctx.search.value; if (event.isComposing || !(event.key === 'Backspace' && text) && ([...event.key].length !== 1 || event.key === ' ' && !text)) return;
			event.preventDefault(); event.stopPropagation(); ctx.search.value = event.key === 'Backspace' ? [...text].slice(0, -1).join('') : text + event.key; ctx.sought(); (ctx.items.get(ctx.selected()) ?? ctx.search).focus(); return;
		}
		event.preventDefault(); event.stopPropagation();
		if (next && next !== ctx.selected()) choose(next); else focusSelected();
	});
	ctx.search.addEventListener('keydown', event => {
		if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); walk(event.key === 'ArrowDown' ? 1 : -1); }
		// Escape empties the field first; the second one closes the window.
		else if (event.key === 'Escape' && ctx.search.value) { event.preventDefault(); event.stopPropagation(); ctx.search.value = ''; ctx.sought(); }
	});
	return {
		build(pages: readonly { id: string; path: readonly string[] }[], filter: boolean) { model = buildSettingsTree(pages); filtering = filter; },
		has: (id: string) => model.byId.has(id),
		render, focusSelected,
		// The page title of a row with the project mark shows the mark after it, with the original's tooltip.
		markHeading(content: HTMLElement) {
			const node = model.byId.get(ctx.selected()), heading = content.querySelector('.rb-settings-heading');
			if (node && heading && projectLevel(node)) heading.append(projectMark(true));
		},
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
