// BEGIN ROCKETBRAIN MENUS AND TOOLBARS UI
// Appearance & Behavior > Menus and Toolbars: one action tree, as in IntelliJ IDEA and DataGrip.
// Main Menu, the right part of Main Toolbar and Quick Actions Popup Toolbar are editable; the other
// groups keep their observed place and are disabled until Rocketbrain owns those actions.

type ToolbarSection = 'java' | 'database' | 'common';
interface ActionTreeNode {
	id: string; label: string; children: ActionTreeNode[]; disabled?: boolean; icon?: string; expandId?: string;
	menuGroup?: boolean; menuSection?: string; menuIndex?: number; menuChild?: string; menuKey?: string;
	toolbarGroup?: boolean; toolbarPart?: boolean; toolbarSection?: ToolbarSection; toolbarIndex?: number;
	quickGroup?: boolean; quickKey?: string;
}

const groupsByMode: Record<'java' | 'database', string[]> = {
	java: ['Main Menu', 'Main Toolbar', 'Editor Popup Menu', 'Editor Gutter Popup Menu', 'Editor Tab Popup Menu',
		'Project View Popup Menu', 'Scope View Popup Menu', 'Navigation Bar Popup Menu', 'Navigation Bar Toolbar',
		'Debug Header More Popup', 'Debug Header Toolbar', 'Debug Watches Toolbar', 'File History Toolbar',
		'Floating Code Toolbar', 'Floating Code Toolbar Web', 'Manage Columns Popup', 'Markdown Editor Floating Toolbar',
		'Quick Actions Popup Toolbar', 'Run Tool Window Header More Popup', 'Run Tool Window Header Toolbar',
		'VCS Local Changes Toolbar'],
	database: ['Main Menu', 'Main Toolbar', 'Editor Popup Menu', 'Editor Gutter Popup Menu', 'Editor Tab Popup Menu',
		'Project View Popup Menu', 'Scope View Popup Menu', 'Navigation Bar Popup Menu', 'Navigation Bar Toolbar',
		'Debug Header More Popup', 'Debug Header Toolbar', 'Debug Watches Toolbar', 'Explain Plan', 'File History Toolbar',
		'Floating Code Toolbar', 'Manage Columns Popup', 'Markdown Editor Floating Toolbar', 'Quick Actions Popup Toolbar',
		'Run Tool Window Header More Popup', 'Run Tool Window Header Toolbar', 'SQL Floating Toolbar'],
};
const fileNameWidget = 'File Name Widget (when editor tabs are hidden or “Always show full path” is enabled)';
const separatorLabel = '──────── Separator';

export function createMenusToolbarsController(host: any, ctx: any) {
	const element = (tag: string, className: string): HTMLElement => host.element(tag, className);
	const expanded = new Set<string>();
	// The original opens the page with Main Menu selected.
	let selected = 'g:Main Menu';
	let filter = '';
	let focusRow = false;
	let focusFilter = false;
	if (typeof ctx.initialGroup === 'string' && groupsByMode.database.concat(groupsByMode.java).includes(ctx.initialGroup)) {
		selected = `g:${ctx.initialGroup}`; expanded.add(selected);
		if (ctx.initialGroup === 'Main Toolbar') expanded.add('t:Right');
	}

	const modeSection = (): 'java' | 'database' => ctx.mode() === 'database' ? 'database' : 'java';
	const menus = ctx.menus;

	const menuTree = (state: any): ActionTreeNode[] => {
		const sections: { key: string; label: string; menu: any }[] = menus.sections();
		const catalog: Map<string, any> = menus.catalog();
		const bySubmenu = new Map<string, { key: string; label: string; menu: any }>();
		for (const section of sections) bySubmenu.set(menus.menuId(section.menu), section);
		const sectionChildren = (sectionKey: string, visited: Set<string>, depth: number): ActionTreeNode[] => {
			const rows: string[] = menus.rows(sectionKey, state);
			return rows.map((key, index) => {
				const id = `mi:${sectionKey}:${index}`;
				if (key.startsWith(menus.separator)) return { id, label: separatorLabel, children: [], menuSection: sectionKey, menuIndex: index, menuKey: key };
				const item = catalog.get(key);
				const savedTitle = state[sectionKey]?.titles?.[key];
				const label = savedTitle && menus.titles()?.get(key)?.has(savedTitle) ? savedTitle : item ? menus.title(item) : key;
				const node: ActionTreeNode = { id, label, children: [], menuSection: sectionKey, menuIndex: index, menuKey: key,
					icon: key.includes('command:') ? state[sectionKey]?.icons?.[key] : undefined };
				const plain = key.replace(/^home:/, '');
				const child = plain.startsWith('submenu:') ? bySubmenu.get(plain.slice('submenu:'.length)) : undefined;
				if (child && !visited.has(child.key) && depth < 6) {
					node.menuChild = child.key; node.expandId = `x:${child.key}`;
					node.children = sectionChildren(child.key, new Set([...visited, child.key]), depth + 1);
				}
				return node;
			});
		};
		const home = ctx.home();
		const top = sections.filter(section => !section.label.includes(' › ')).map(section => {
			const replacement = home ? sections.find(item => item.label === `Home › ${section.label}`) : undefined;
			return { section: replacement ?? section, label: section.label };
		});
		return top.map(({ section, label }) => ({ id: `m:${section.key}`, expandId: `x:${section.key}`, label,
			menuChild: section.key, children: sectionChildren(section.key, new Set([section.key]), 1) }));
	};

	const toolbarTree = (state: any): ActionTreeNode[] => {
		const fixed = (part: string, labels: string[]): ActionTreeNode => ({ id: `t:${part}`, label: part, toolbarPart: false,
			children: labels.map((label, index) => ({ id: `tf:${part}:${index}`, label, children: [], disabled: true })) });
		const section = modeSection();
		const right = ([section, 'common'] as ToolbarSection[]).flatMap(item => (state[item] as string[]).map((label, index) => ({
			id: `ti:${item}:${index}`, label: label === ctx.toolbarSeparator ? separatorLabel : label, children: [],
			icon: label === ctx.toolbarSeparator ? undefined : state.icons[`${item}:${label}`] ?? ctx.toolbarActions(item)
				.find((action: any) => action.label === label)?.icon,
			toolbarSection: item, toolbarIndex: index })));
		return [
			fixed('Left', ['Project Widget', 'VCS Group', 'Air Activity', 'General Actions']),
			fixed('Center', section === 'database' ? ['Single Tool Window Bar', fileNameWidget] : [fileNameWidget]),
			{ id: 't:Right', label: 'Right', toolbarPart: true, toolbarSection: section, children: right },
		];
	};

	const quickFields = (): { key: string; label: string }[] => ctx.quick.fields();
	const quickTree = (): ActionTreeNode[] => [{ id: 'q:load', label: 'Load Full Cell', children: [], disabled: true },
		...quickFields().filter(field => ctx.quick.value(field.key))
			.map(field => ({ id: `q:${field.key}`, label: field.label, children: [], quickKey: field.key }))];

	const build = (): ActionTreeNode[] => {
		const menuState = ctx.menuState();
		const toolbarState = ctx.toolbarState();
		return groupsByMode[modeSection()].map(label => {
			const id = `g:${label}`;
			if (label === 'Main Menu') return { id, label, menuGroup: true, children: menuTree(menuState) };
			if (label === 'Main Toolbar') return { id, label, toolbarGroup: true, children: toolbarTree(toolbarState) };
			if (label === 'Quick Actions Popup Toolbar') return { id, label, quickGroup: true, children: quickTree() };
			return { id, label, children: [], disabled: true };
		});
	};

	const render = (content: HTMLElement) => {
		const heading = element('h3', 'rb-settings-heading');
		heading.textContent = 'Appearance & Behavior › Menus and Toolbars'; content.append(heading);
		const roots = build();
		const query = filter.trim().toLocaleLowerCase();
		const matchCache = new Map<ActionTreeNode, boolean>();
		const matches = (node: ActionTreeNode): boolean => {
			if (!query) return true;
			if (!matchCache.has(node)) matchCache.set(node, node.label.toLocaleLowerCase().includes(query) || node.children.some(matches));
			return matchCache.get(node)!;
		};
		const visible: { node: ActionTreeNode; depth: number; parent?: ActionTreeNode }[] = [];
		const walk = (nodes: ActionTreeNode[], depth: number, parent?: ActionTreeNode) => {
			for (const node of nodes) {
				if (!matches(node)) continue;
				visible.push({ node, depth, parent });
				if (node.children.length && (query || expanded.has(node.expandId ?? node.id))) walk(node.children, depth + 1, node);
			}
		};
		walk(roots, 1);
		const current = visible.find(entry => entry.node.id === selected);
		const node = current?.node;
		const ancestors = (id: string): ActionTreeNode[] => {
			const path: ActionTreeNode[] = [];
			const find = (nodes: ActionTreeNode[]): boolean => nodes.some(item => {
				path.push(item);
				if (item.id === id || find(item.children)) return true;
				path.pop(); return false;
			});
			find(roots); return path;
		};
		const path = node ? ancestors(node.id) : [];
		const inMenu = path[0]?.menuGroup === true, inToolbar = path[0]?.toolbarGroup === true, inQuick = path[0]?.quickGroup === true;

		const rerender = () => ctx.rerender();
		const select = (id: string) => { selected = id; focusRow = true; rerender(); };
		const toggle = (target: ActionTreeNode) => {
			const key = target.expandId ?? target.id;
			if (expanded.has(key)) expanded.delete(key); else expanded.add(key);
			focusRow = true; rerender();
		};

		// Toolbar above the tree, as in the original: Add…, Edit Icon…, Move Up, Move Down | Remove, Restore Actions…, filter.
		const bar = element('div', 'rb-actions-toolbar');
		const tools = element('div', 'rb-actions-toolbar-buttons'); bar.append(tools);
		const popup = (title: string) => {
			const panel = element('div', 'rb-settings-toolbar-popup'); panel.setAttribute('role', 'dialog');
			panel.setAttribute('aria-label', title);
			const caption = element('h4', ''); caption.textContent = title; panel.append(caption);
			const dismiss = element('button', 'rb-clone-button') as HTMLButtonElement; dismiss.type = 'button';
			dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
			// The popup opens over the top of the tree, right under the buttons, instead of below the tree.
			content.insertBefore(panel, content.querySelector('.rb-actions-tree'));
			return { panel, close: dismiss };
		};
		const control = (label: string, icon: string | undefined, enabled: boolean, onClick: () => void) => {
			const button = element('button', icon ? 'rb-actions-tool rb-actions-tool-icon' : 'rb-actions-tool') as HTMLButtonElement;
			button.type = 'button'; button.textContent = label; button.title = label;
			button.setAttribute('aria-label', label);
			if (icon) { const glyph = element('span', `codicon codicon-${icon}`); glyph.setAttribute('aria-hidden', 'true'); button.prepend(glyph); }
			button.disabled = !enabled || ctx.busy(); button.addEventListener('click', onClick); tools.append(button);
		};

		// Main Menu
		const menuState = ctx.menuState();
		const menuRows = (section: string): string[] => menus.rows(section, menuState);
		const cloneMenu = (section: string) => {
			const rows = menuRows(section);
			const next: any = {};
			for (const [key, value] of Object.entries<any>(menuState)) if (value) next[key] = {
				order: [...value.order], hidden: [...value.hidden], icons: { ...value.icons }, titles: { ...value.titles },
			};
			const previous = next[section];
			next[section] = { order: [...rows, ...(previous?.order ?? []).filter((key: string) => !rows.includes(key))],
				hidden: previous?.hidden ?? [], icons: previous?.icons ?? {}, titles: previous?.titles ?? {} };
			return next;
		};
		const menuItem = node?.menuSection !== undefined && node.menuIndex !== undefined;
		const menuTarget = node?.menuChild ?? node?.menuSection;
		const catalog: Map<string, any> = menus.catalog();
		const commandKey = (key?: string) => Boolean(key && (key.startsWith('command:') || key.startsWith('home:command:')) && catalog.has(key));

		// Main Toolbar
		const toolbarState = ctx.toolbarState();
		const cloneToolbar = () => ({ java: [...toolbarState.java], database: [...toolbarState.database],
			common: [...toolbarState.common], icons: { ...toolbarState.icons } });
		const toolbarItem = node?.toolbarSection !== undefined && node.toolbarIndex !== undefined;
		const toolbarTarget: ToolbarSection | undefined = node?.toolbarSection;

		const removedQuick = quickFields().filter(field => !ctx.quick.value(field.key));
		const canAdd = inMenu ? menuTarget !== undefined : inToolbar ? toolbarTarget !== undefined
			: inQuick ? removedQuick.length > 0 && (node?.quickGroup === true || node?.quickKey !== undefined) : false;
		control('Add…', undefined, canAdd, () => {
			if (inMenu && menuTarget) {
				const intoGroup = node?.menuChild !== undefined;
				const section = intoGroup ? node!.menuChild! : node!.menuSection!;
				const rows = menuRows(section);
				const { panel, close } = popup('Add Action');
				panel.classList.add('rb-settings-menu-add-popup');
				const search = element('input', 'rb-settings-input') as HTMLInputElement; search.type = 'search';
				search.setAttribute('aria-label', 'Search menu actions'); search.placeholder = 'Search actions'; panel.append(search);
				const chooser = element('div', 'rb-settings-menu-add-grid'); panel.append(chooser);
				const categories = element('div', 'rb-settings-menu-add-tree'); categories.setAttribute('role', 'tree');
				categories.setAttribute('aria-label', 'Action categories'); chooser.append(categories);
				const actionList = element('div', 'rb-settings-menu-add-actions'); actionList.setAttribute('role', 'listbox');
				actionList.setAttribute('aria-label', 'Available menu actions'); chooser.append(actionList);
				const sources = (menus.sections() as { key: string; label: string; menu: any }[]).flatMap(entry => (menus.items(entry.menu) as any[])
					.filter(item => 'command' in item && !item.command.id.startsWith(menus.unavailable))
					.map(item => ({ key: menus.key(item) as string, item, section: entry }))
					.filter(source => !rows.includes(source.key)));
				const at = intoGroup ? rows.length : node!.menuIndex! + 1;
				const insert = (key: string, title?: string) => {
					const next = cloneMenu(section); const override = next[section];
					override.order.splice(at, 0, key);
					override.hidden = override.hidden.filter((hidden: string) => hidden !== key);
					if (title !== undefined) override.titles[key] = title;
					expanded.add(`x:${section}`); selected = `mi:${section}:${at}`; focusRow = true;
					ctx.stageMenu(next);
				};
				let category = '';
				const renderChoices = () => {
					const text = search.value.trim().toLocaleLowerCase();
					const shown = sources.filter(source => !category || text || source.section.key === category)
						.filter(source => !text || `${menus.title(source.item)} ${source.section.label} ${source.item.command.id}`
							.toLocaleLowerCase().includes(text));
					const categoryRows: HTMLElement[] = [];
					for (const entry of [{ key: '', label: 'All Actions' }, ...(menus.sections() as { key: string; label: string }[])
						.filter(item => sources.some(source => source.section.key === item.key))]) {
						const button = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; button.type = 'button';
						button.textContent = entry.label; button.setAttribute('role', 'treeitem');
						button.setAttribute('aria-selected', String(category === entry.key));
						button.addEventListener('click', () => { category = entry.key; search.value = ''; renderChoices(); });
						categoryRows.push(button);
					}
					categories.replaceChildren(...categoryRows);
					const seen = new Set<string>();
					const choiceRows: HTMLElement[] = [];
					for (const source of shown.sort((a, b) => menus.title(a.item).localeCompare(menus.title(b.item)) ||
						a.section.label.localeCompare(b.section.label))) {
						if (seen.has(source.key)) continue;
						seen.add(source.key);
						const button = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; button.type = 'button';
						button.textContent = menus.title(source.item); button.setAttribute('role', 'option');
						button.setAttribute('title', source.section.label);
						button.addEventListener('click', () => insert(source.key, menus.title(source.item)));
						choiceRows.push(button);
					}
					if (!choiceRows.length) {
						const empty = element('div', 'rb-settings-toolbar-catalog-empty');
						empty.textContent = 'No matching actions'; choiceRows.push(empty);
					}
					actionList.replaceChildren(...choiceRows);
				};
				search.addEventListener('input', renderChoices); renderChoices();
				const separator = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; separator.type = 'button';
				separator.textContent = 'Separator'; separator.addEventListener('click', () => {
					let sequence = 1; while (rows.includes(`${menus.separator}${sequence}`)) sequence++;
					insert(`${menus.separator}${sequence}`);
				});
				panel.append(separator, close);
			} else if (inToolbar && toolbarTarget) {
				const section = toolbarTarget;
				const items: string[] = toolbarState[section];
				const at = toolbarItem ? node!.toolbarIndex! + 1 : items.length;
				const { panel, close } = popup('Add Action');
				const search = element('input', 'rb-settings-input') as HTMLInputElement; search.type = 'search';
				search.setAttribute('aria-label', 'Search toolbar actions');
				search.placeholder = 'Search actions'; panel.append(search);
				const list = element('div', 'rb-settings-toolbar-catalog'); panel.append(list);
				const choices = (ctx.toolbarActions(section) as { label: string; category?: string }[]).filter(action => !items.includes(action.label));
				const insert = (label: string) => {
					const next = cloneToolbar(); next[section].splice(at, 0, label);
					expanded.add('t:Right'); selected = `ti:${section}:${at}`; focusRow = true; ctx.stageToolbar(next);
				};
				const renderCatalog = () => {
					const text = search.value.trim().toLocaleLowerCase();
					const rows: HTMLElement[] = [];
					let group = '';
					for (const action of choices.filter(action => !text ||
						`${action.label} ${action.category ?? ''}`.toLocaleLowerCase().includes(text))
						.sort((a, b) => (a.category ?? 'Main').localeCompare(b.category ?? 'Main') || a.label.localeCompare(b.label))) {
						const name = action.category ?? (section === 'common' ? 'Common' : 'Main');
						if (group !== name) {
							group = name; const caption = element('div', 'rb-settings-toolbar-catalog-heading');
							caption.textContent = name; rows.push(caption);
						}
						const button = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; button.type = 'button';
						button.textContent = action.label; button.addEventListener('click', () => insert(action.label)); rows.push(button);
					}
					if (!rows.length) {
						const empty = element('div', 'rb-settings-toolbar-catalog-empty');
						empty.textContent = 'No matching actions'; rows.push(empty);
					}
					list.replaceChildren(...rows);
				};
				search.addEventListener('input', renderCatalog); renderCatalog();
				const separator = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; separator.type = 'button';
				separator.textContent = 'Separator'; separator.addEventListener('click', () => insert(ctx.toolbarSeparator));
				panel.append(separator, close);
			} else if (inQuick) {
				const { panel, close } = popup('Add Action');
				for (const field of removedQuick) {
					const button = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; button.type = 'button';
					button.textContent = field.label; button.addEventListener('click', () => {
						expanded.add('g:Quick Actions Popup Toolbar'); selected = `q:${field.key}`; focusRow = true;
						ctx.quick.stage(field.key, true);
					}); panel.append(button);
				}
				panel.append(close);
			}
		});
		const canIcon = inMenu ? menuItem && commandKey(node?.menuKey)
			: inToolbar ? toolbarItem && toolbarState[toolbarTarget!][node!.toolbarIndex!] !== ctx.toolbarSeparator : false;
		control('Edit Icon…', 'edit', canIcon, () => {
			const choices: string[] = ctx.iconChoices;
			const select = element('select', 'rb-clone-select') as HTMLSelectElement;
			for (const icon of choices) {
				const option = element('option', '') as HTMLOptionElement; option.value = icon; option.textContent = icon; select.append(option);
			}
			const use = element('button', 'rb-clone-button') as HTMLButtonElement; use.type = 'button'; use.textContent = 'Use Icon';
			if (inMenu) {
				const { panel, close } = popup('Choose Action Icon');
				const section = node!.menuSection!; const key = node!.menuKey!;
				select.setAttribute('aria-label', 'Menu action icon');
				const original = catalog.get(key);
				const sourceIcon = original && 'command' in original && original.command.icon &&
					'id' in original.command.icon ? original.command.icon.id : undefined;
				select.value = menuState[section]?.icons?.[key] || (sourceIcon && choices.includes(sourceIcon) ? sourceIcon : 'tools');
				use.addEventListener('click', () => { const next = cloneMenu(section); next[section].icons[key] = select.value; ctx.stageMenu(next); });
				const reset = element('button', 'rb-clone-button') as HTMLButtonElement; reset.type = 'button'; reset.textContent = 'Use Default Icon';
				reset.addEventListener('click', () => { const next = cloneMenu(section); delete next[section].icons[key]; ctx.stageMenu(next); });
				panel.append(select, use, reset, close);
			} else {
				const { panel, close } = popup('Choose Action Icon');
				const section = toolbarTarget!; const label = toolbarState[section][node!.toolbarIndex!];
				const action = (ctx.toolbarActions(section) as { label: string; icon: string }[]).find(item => item.label === label);
				select.setAttribute('aria-label', 'Action icon');
				select.value = toolbarState.icons[`${section}:${label}`] || action?.icon || 'tools';
				use.addEventListener('click', () => { const next = cloneToolbar(); next.icons[`${section}:${label}`] = select.value; ctx.stageToolbar(next); });
				panel.append(select, use, close);
			}
		});
		const move = (delta: -1 | 1) => {
			if (inMenu && menuItem) {
				const section = node!.menuSection!; const index = node!.menuIndex!;
				const next = cloneMenu(section); const order = next[section].order;
				[order[index + delta], order[index]] = [order[index], order[index + delta]];
				selected = `mi:${section}:${index + delta}`; focusRow = true; ctx.stageMenu(next);
			} else if (inToolbar && toolbarItem) {
				const section = toolbarTarget!; const index = node!.toolbarIndex!;
				const next = cloneToolbar(); const rows = next[section];
				[rows[index + delta], rows[index]] = [rows[index], rows[index + delta]];
				selected = `ti:${section}:${index + delta}`; focusRow = true; ctx.stageToolbar(next);
			}
		};
		const length = inMenu && menuItem ? menuRows(node!.menuSection!).length
			: inToolbar && toolbarItem ? toolbarState[toolbarTarget!].length : 0;
		const index = node?.menuIndex ?? node?.toolbarIndex ?? -1;
		control('Move Up', 'arrow-up', (menuItem || toolbarItem) && index > 0, () => move(-1));
		control('Move Down', 'arrow-down', (menuItem || toolbarItem) && index >= 0 && index < length - 1, () => move(1));
		tools.append(element('span', 'rb-actions-toolbar-separator'));
		control('Remove', 'trash', (inMenu && menuItem) || (inToolbar && toolbarItem) || (inQuick && node?.quickKey !== undefined), () => {
			if (inMenu) {
				const section = node!.menuSection!; const next = cloneMenu(section); const override = next[section];
				const [removed] = override.order.splice(node!.menuIndex!, 1);
				if (!removed.startsWith(menus.separator)) {
					override.hidden.push(removed); delete override.icons[removed]; delete override.titles[removed];
				}
				const remaining = override.order.length;
				selected = remaining ? `mi:${section}:${Math.min(node!.menuIndex!, remaining - 1)}` : '';
				focusRow = true; ctx.stageMenu(next);
			} else if (inToolbar) {
				const section = toolbarTarget!; const next = cloneToolbar();
				const [removed] = next[section].splice(node!.toolbarIndex!, 1);
				if (removed !== ctx.toolbarSeparator) delete next.icons[`${section}:${removed}`];
				selected = next[section].length ? `ti:${section}:${Math.min(node!.toolbarIndex!, next[section].length - 1)}` : 't:Right';
				focusRow = true; ctx.stageToolbar(next);
			} else {
				selected = 'g:Quick Actions Popup Toolbar'; focusRow = true; ctx.quick.stage(node!.quickKey!, false);
			}
		});
		control('Restore Actions…', 'discard', true, () => {
			const { panel, close } = popup('Restore Actions');
			const choice = (label: string, run: () => void) => {
				const button = element('button', 'rb-settings-toolbar-choice') as HTMLButtonElement; button.type = 'button';
				button.textContent = label; button.addEventListener('click', run); panel.append(button);
			};
			if (inMenu) {
				// The selected row's own menu; a top-level menu row restores that menu.
				const restore = node?.menuSection ?? node?.menuChild;
				if (restore) choice('Restore Selected Menu', () => {
					const next = cloneMenu(restore); delete next[restore]; ctx.stageMenu(next);
				});
				choice('Restore All Menus', () => ctx.stageMenu({}));
			} else if (inQuick) {
				choice('Restore Selected Toolbar', () => ctx.quick.restore());
			} else if (inToolbar) {
				choice('Restore Selected Toolbar', () => {
					const next = cloneToolbar();
					for (const section of toolbarTarget ? [toolbarTarget] : [modeSection(), 'common'] as ToolbarSection[]) {
						next[section] = [...ctx.toolbarDefaults[section]];
						for (const key of Object.keys(next.icons)) if (key.startsWith(`${section}:`)) delete next.icons[key];
					}
					ctx.stageToolbar(next);
				});
				choice('Restore All Toolbars', () => ctx.stageToolbar(ctx.defaultToolbarState()));
			} else {
				choice('Restore All Menus', () => ctx.stageMenu({}));
				choice('Restore All Toolbars', () => ctx.stageToolbar(ctx.defaultToolbarState()));
			}
			panel.append(close);
		});
		const search = element('input', 'rb-settings-input rb-actions-filter') as HTMLInputElement; search.type = 'search';
		search.setAttribute('aria-label', 'Filter actions'); search.value = filter;
		search.addEventListener('input', () => { filter = search.value; focusFilter = true; rerender(); });
		bar.append(search);
		content.append(bar);

		const tree = element('div', 'rb-actions-tree'); tree.setAttribute('role', 'tree');
		tree.setAttribute('aria-label', 'Menus and toolbars');
		let selectedRow: HTMLElement | undefined;
		for (const [position, entry] of visible.entries()) {
			const item = entry.node;
			const row = element('button', 'rb-actions-tree-row') as HTMLButtonElement; row.type = 'button';
			row.textContent = item.label; row.setAttribute('role', 'treeitem');
			row.setAttribute('aria-level', String(entry.depth));
			row.setAttribute('aria-selected', String(item.id === selected));
			row.style.paddingLeft = `${4 + (entry.depth - 1) * 20}px`;
			if (item.disabled) row.setAttribute('aria-disabled', 'true');
			row.tabIndex = item.id === selected || (!current && position === 0) ? 0 : -1;
			const open = Boolean(query) || expanded.has(item.expandId ?? item.id);
			if (item.icon) {
				const glyph = element('span', `rb-actions-tree-icon codicon codicon-${item.icon}`); glyph.setAttribute('aria-hidden', 'true');
				row.prepend(glyph);
			}
			const twisty = element('span', item.children.length
				? `rb-actions-tree-twisty codicon codicon-chevron-${open ? 'down' : 'right'}` : 'rb-actions-tree-twisty');
			twisty.setAttribute('aria-hidden', 'true'); row.prepend(twisty);
			if (item.children.length) {
				row.setAttribute('aria-expanded', String(open));
				twisty.addEventListener('click', (event?: Event) => { event?.stopPropagation(); toggle(item); });
				row.addEventListener('dblclick', () => toggle(item));
			}
			row.addEventListener('click', () => select(item.id));
			row.addEventListener('keydown', (event: KeyboardEvent) => {
				const at = visible.indexOf(entry);
				let next: string | undefined;
				if (event.key === 'ArrowDown') next = visible[at + 1]?.node.id;
				else if (event.key === 'ArrowUp') next = visible[at - 1]?.node.id;
				else if (event.key === 'Home') next = visible[0]?.node.id;
				else if (event.key === 'End') next = visible.at(-1)?.node.id;
				else if (event.key === 'ArrowRight' && item.children.length) {
					if (!open) { event.preventDefault(); selected = item.id; toggle(item); return; }
					next = item.children.find(matches)?.id;
				} else if (event.key === 'ArrowLeft') {
					if (item.children.length && open && !query) { event.preventDefault(); selected = item.id; toggle(item); return; }
					next = entry.parent?.id;
				} else return;
				event.preventDefault();
				if (next) select(next);
			});
			if (item.id === selected) selectedRow = row;
			tree.append(row);
		}
		if (!visible.length) {
			const empty = element('div', 'rb-settings-toolbar-catalog-empty'); empty.textContent = 'Nothing to show'; tree.append(empty);
		}
		content.append(tree);
		if (focusFilter) {
			focusFilter = false; search.focus(); search.setSelectionRange?.(search.value.length, search.value.length);
		} else if (focusRow && selectedRow) {
			focusRow = false; selectedRow.focus(); (selectedRow as any).scrollIntoView?.({ block: 'nearest' });
		}
	};

	return { render };
}
// END ROCKETBRAIN MENUS AND TOOLBARS UI
