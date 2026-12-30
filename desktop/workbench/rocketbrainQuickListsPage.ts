// BEGIN ROCKETBRAIN QUICK LISTS PAGE
// Appearance & Behavior > Quick Lists as recorded in DataGrip 2026.3 (orig-dg/settings-quick-lists-0235.png,
// -add-0235.png, -add-actions-0235.png): the lists on the left, the selected list's name, description and actions
// on the right, and the Add Actions to Quick List window. The Settings dialog keeps the saved lists and applies them.

interface QuickListsPageItem { command?: string; separator?: true }
interface QuickListsPageList { id: string; name: string; description: string; items: QuickListsPageItem[] }
interface QuickListsPageContext {
	saved(): QuickListsPageList[];
	content: HTMLElement; backdrop: HTMLElement;
	rerender(): void; changed(): void; edited(): void;
	commands(): string[]; actionLabel(command: string): string; category(command: string): string; categories: readonly string[];
	number(index: number): string; prefix: string;
	/** Find Shortcut below the button: the commands that have the shortcut, or undefined when none is asked for. */
	byShortcut(button: HTMLElement, changed: (commands: ReadonlySet<string> | undefined) => void): () => void;
}

export function createQuickListsPage(host: any, ctx: QuickListsPageContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const page = {
		draft: undefined as QuickListsPageList[] | undefined,
		selectedId: undefined as string | undefined,
		selectedItem: -1,
		focusName: false,
		closePicker: undefined as (() => void) | undefined,
		render: () => render(),
	};
	const render = () => {
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Appearance & Behavior › Quick Lists';
		ctx.content.append(heading);
		const state = page.draft ?? ctx.saved();
		const clone = () => {
			if (!page.draft) page.draft = ctx.saved().map(list => ({ ...list,
				items: list.items.map(item => ({ ...item })) }));
			return page.draft;
		};
		if (!page.selectedId || !state.some(list => list.id === page.selectedId)) {
			page.selectedId = state[0]?.id; page.selectedItem = -1;
		}
		const selected = state.find(list => list.id === page.selectedId);
		const tool = (label: string, icon: string) => {
			const button = element('button', 'rb-actions-tool rb-actions-tool-icon'); button.type = 'button';
			button.textContent = label; button.title = label; button.setAttribute('aria-label', label);
			const glyph = element('span', `codicon codicon-${icon}`); glyph.setAttribute('aria-hidden', 'true');
			button.prepend(glyph);
			return button;
		};
		let focusTarget: HTMLElement | undefined;
		const columns = element('div', 'rb-settings-quick-lists');
		const left = element('div', 'rb-settings-quick-list-names');
		const listTools = element('div', 'rb-settings-quick-list-toolbar');
		const addList = tool('Add Quick List', 'add'); addList.disabled = state.length >= 32;
		addList.addEventListener('click', () => {
			const next = clone();
			let id: string;
			do { id = `ql-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
			while (next.some(list => list.id === id));
			next.push({ id, name: '', description: '', items: [] });
			page.selectedId = id; page.selectedItem = -1; page.focusName = true;
			ctx.changed();
		});
		const removeList = tool('Remove Quick List', 'remove'); removeList.disabled = !selected;
		removeList.addEventListener('click', () => {
			if (!selected) return;
			const next = clone(); next.splice(next.findIndex(list => list.id === selected.id), 1);
			page.selectedId = next[0]?.id; page.selectedItem = -1;
			ctx.changed();
		});
		listTools.append(addList, removeList);
		const names = element('div', 'rb-settings-quick-list-box');
		names.setAttribute('role', 'listbox'); names.setAttribute('aria-label', 'Quick Lists');
		let selectedRow: HTMLElement | undefined;
		for (const list of state) {
			const row = element('button', 'rb-settings-quick-list-row'); row.type = 'button';
			row.textContent = list.name; row.setAttribute('role', 'option');
			if (!list.name) row.setAttribute('aria-label', 'Unnamed Quick List');
			row.setAttribute('aria-selected', String(list.id === page.selectedId));
			if (list.id === page.selectedId) selectedRow = row;
			row.addEventListener('click', () => { page.selectedId = list.id; page.selectedItem = -1; ctx.rerender(); });
			names.append(row);
		}
		if (!state.length) {
			const empty = element('div', 'rb-settings-quick-list-empty'); empty.textContent = 'No quick lists';
			names.append(empty);
		}
		left.append(listTools, names);
		left.addEventListener('keydown', event => {
			if (!event.altKey) return;
			if (event.key === 'Insert') { event.preventDefault(); addList.click(); }
			else if (event.key === 'Delete') { event.preventDefault(); removeList.click(); }
		});
		const right = element('div', 'rb-settings-quick-list-detail');
		if (selected) {
			const field = (labelText: string, value: string, save: (value: string) => void) => {
				const label = element('label', 'rb-settings-quick-list-field');
				const name = element('span', 'rb-settings-field-name'); name.textContent = `${labelText}:`;
				const input = element('input', 'rb-settings-input'); input.type = 'text'; input.value = value;
				input.setAttribute('aria-label', labelText);
				input.addEventListener('input', () => { save(input.value); ctx.edited(); });
				label.append(name, input); right.append(label);
				return input;
			};
			const nameInput = field('Display name', selected.name, value => {
				clone().find(list => list.id === selected.id)!.name = value;
				if (selectedRow) {
					selectedRow.textContent = value;
					if (value) selectedRow.removeAttribute('aria-label'); else selectedRow.setAttribute('aria-label', 'Unnamed Quick List');
				}
			});
			field('Description', selected.description, value => { clone().find(list => list.id === selected.id)!.description = value; });
			if (page.focusName) { focusTarget = nameInput; page.focusName = false; }
			const actionBox = element('div', 'rb-settings-quick-list-actions');
			const tools = element('div', 'rb-settings-quick-list-toolbar');
			const items = element('div', 'rb-settings-quick-list-box rb-settings-quick-list-items');
			items.setAttribute('role', 'listbox'); items.setAttribute('aria-label', 'Quick List actions');
			let number = 0;
			for (const [index, item] of selected.items.entries()) {
				const row = element('button', 'rb-settings-quick-list-row'); row.type = 'button';
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === page.selectedItem));
				row.textContent = item.separator ? '──────── Separator' :
					`${ctx.number(number++)}  ${ctx.actionLabel(item.command!)}`;
				row.addEventListener('click', () => { page.selectedItem = index; ctx.rerender(); });
				items.append(row);
			}
			if (!selected.items.length) {
				const empty = element('div', 'rb-settings-quick-list-empty'); empty.textContent = 'No actions';
				items.append(empty);
			}
			const addActions = tool('Add Actions…', 'add'); addActions.disabled = selected.items.length >= 36;
			addActions.addEventListener('click', () => {
				const chooserBackdrop = element('div', 'rb-clone-backdrop rb-quick-list-action-backdrop');
				const chooser = element('div', 'rb-clone-dialog rb-quick-list-action-dialog');
				chooser.setAttribute('role', 'dialog'); chooser.setAttribute('aria-modal', 'true');
				chooser.setAttribute('aria-label', 'Add Actions to Quick List');
				const title = element('h3', 'rb-settings-heading'); title.textContent = 'Add Actions to Quick List';
				const bar = element('div', 'rb-quick-list-action-toolbar');
				const expandAll = tool('Expand All', 'expand-all'), collapseAll = tool('Collapse All', 'collapse-all');
				const filter = element('input', 'rb-settings-input rb-quick-list-action-filter'); filter.type = 'search';
				filter.setAttribute('aria-label', 'Search actions');
				const byShortcut = tool('Find Actions by Shortcut', 'record-keys'); let withShortcut: ReadonlySet<string> | undefined, closeFind: (() => void) | undefined;
				byShortcut.addEventListener('click', () => { closeFind?.(); closeFind = ctx.byShortcut(byShortcut, commands => { withShortcut = commands; byShortcut.setAttribute('aria-pressed', String(!!commands)); renderTree(); }); });
				bar.append(expandAll, collapseAll, filter, byShortcut);
				const tree = element('div', 'rb-actions-tree rb-quick-list-action-tree');
				tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Actions');
				tree.setAttribute('aria-multiselectable', 'true');
				const chosen = new Set<string>(), open = new Set<string>();
				const catalog = ctx.commands()
					.filter(command => /^[A-Za-z0-9_.-]{1,180}$/.test(command) &&
						!command.startsWith(ctx.prefix) && !command.startsWith('_'))
					.map(command => ({ command, label: ctx.actionLabel(command), category: ctx.category(command) }))
					.sort((a, b) => a.label.localeCompare(b.label));
				const controls = element('div', 'rb-clone-actions');
				const ok = element('button', 'rb-clone-button rb-clone-primary'); ok.type = 'button';
				ok.textContent = 'OK'; ok.disabled = true;
				const cancelChooser = element('button', 'rb-clone-button'); cancelChooser.type = 'button';
				cancelChooser.textContent = 'Cancel';
				const actionRows = new Map<string, HTMLElement>();
				let cursor: string | undefined;
				const focusRow = (key: string | undefined) => {
					cursor = key;
					([...tree.children] as HTMLElement[]).find(row => row.dataset.key === key)?.focus();
				};
				const showChosen = () => {
					for (const [command, row] of actionRows) row.setAttribute('aria-selected', String(chosen.has(command)));
					ok.disabled = !chosen.size;
				};
				const renderTree = () => {
					tree.replaceChildren(); actionRows.clear();
					const query = filter.value.trim().toLocaleLowerCase();
					for (const category of ctx.categories) {
						const actions = catalog.filter(row => row.category === category &&
							(!query || (row.label + ' ' + row.command).toLocaleLowerCase().includes(query)) && (!withShortcut || withShortcut.has(row.command)));
						const isFiltered = Boolean(query) || !!withShortcut; if (isFiltered && !actions.length) continue;
						const expanded = actions.length > 0 && (isFiltered || open.has(category));
						const row = element('button', 'rb-actions-tree-row'); row.type = 'button';
						row.textContent = category; row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', '1');
						row.dataset.key = `c:${category}`;
						if (actions.length) row.setAttribute('aria-expanded', String(expanded));
						row.style.paddingLeft = '4px';
						const icon = element('span', 'rb-actions-tree-icon codicon codicon-folder'); icon.setAttribute('aria-hidden', 'true');
						const twisty = element('span', actions.length
							? `rb-actions-tree-twisty codicon codicon-chevron-${expanded ? 'down' : 'right'}` : 'rb-actions-tree-twisty');
						twisty.setAttribute('aria-hidden', 'true');
						row.prepend(twisty, icon);
						row.addEventListener('click', () => {
							cursor = row.dataset.key;
							if (!actions.length || isFiltered) return;
							if (open.has(category)) open.delete(category); else open.add(category);
							renderTree(); focusRow(cursor);
						});
						tree.append(row);
						if (!expanded) continue;
						for (const action of actions) {
							const child = element('button', 'rb-actions-tree-row'); child.type = 'button';
							child.textContent = action.label; child.title = action.command;
							child.setAttribute('role', 'treeitem'); child.setAttribute('aria-level', '2');
							child.dataset.command = action.command; child.dataset.key = `a:${action.command}`;
							child.style.paddingLeft = '24px';
							child.addEventListener('click', (event?: MouseEvent) => {
								cursor = child.dataset.key;
								if (event?.ctrlKey || event?.metaKey) {
									if (chosen.has(action.command)) chosen.delete(action.command); else chosen.add(action.command);
								} else { chosen.clear(); chosen.add(action.command); }
								showChosen();
							});
							actionRows.set(action.command, child); tree.append(child);
						}
					}
					showChosen();
				};
				const closeChooser = () => { closeFind?.(); chooserBackdrop.remove(); page.closePicker = undefined; };
				page.closePicker = closeChooser;
				cancelChooser.addEventListener('click', closeChooser);
				expandAll.addEventListener('click', () => { for (const category of ctx.categories) open.add(category); renderTree(); });
				collapseAll.addEventListener('click', () => { open.clear(); renderTree(); });
				ok.addEventListener('click', () => {
					if (!chosen.size) return;
					const list = clone().find(entry => entry.id === selected.id);
					if (!list) { closeChooser(); return; }
					const at = page.selectedItem < 0 ? list.items.length : page.selectedItem + 1;
					const order = catalog.map(row => row.command).filter(command => chosen.has(command));
					const actions = order.slice(0, 36 - list.items.length).map(command => ({ command }));
					list.items.splice(at, 0, ...actions); page.selectedItem = at + actions.length - 1;
					closeChooser(); ctx.changed();
				});
				filter.addEventListener('input', renderTree);
				// The tree moves like the Keymap tree: arrows select, Right opens, Left closes or goes to the category.
				tree.addEventListener('keydown', event => {
					const rows = [...tree.children] as HTMLElement[];
					const index = rows.findIndex(row => row.dataset.key === cursor);
					const row = rows[index];
					const select = (next: HTMLElement | undefined) => {
						if (!next) return;
						const command = next.dataset.command;
						if (command) { chosen.clear(); chosen.add(command); showChosen(); }
						focusRow(next.dataset.key);
					};
					if (event.key === 'ArrowDown') select(rows[index + 1] ?? (index < 0 ? rows[0] : undefined));
					else if (event.key === 'ArrowUp') select(rows[Math.max(0, index - 1)]);
					else if (event.key === 'ArrowRight' && row?.getAttribute('aria-expanded') === 'false') {
						open.add(row.dataset.key!.slice(2)); renderTree(); focusRow(cursor);
					} else if (event.key === 'ArrowRight' && row?.getAttribute('aria-expanded') === 'true') select(rows[index + 1]);
					else if (event.key === 'ArrowLeft' && row?.getAttribute('aria-expanded') === 'true' && !filter.value.trim()) {
						open.delete(row.dataset.key!.slice(2)); renderTree(); focusRow(cursor);
					} else if (event.key === 'ArrowLeft' && row?.dataset.command) {
						select(rows.slice(0, index).reverse().find(candidate => candidate.getAttribute('aria-level') === '1'));
					} else if (event.key === 'Enter' && chosen.size) ok.click();
					else return;
					event.preventDefault(); event.stopPropagation();
				});
				chooserBackdrop.addEventListener('keydown', event => {
					if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeChooser(); }
				});
				controls.append(ok, cancelChooser); chooser.append(title, bar, tree, controls);
				chooserBackdrop.append(chooser); ctx.backdrop.append(chooserBackdrop); renderTree(); filter.focus();
			});
			const addSeparator = tool('Add Separator', 'dash'); addSeparator.disabled = selected.items.length >= 36;
			addSeparator.addEventListener('click', () => {
				const list = clone().find(entry => entry.id === selected.id)!;
				const at = page.selectedItem < 0 ? list.items.length : page.selectedItem + 1;
				list.items.splice(at, 0, { separator: true });
				page.selectedItem = at; ctx.changed();
			});
			const removeItem = tool('Remove Action', 'remove'); removeItem.disabled = page.selectedItem < 0;
			removeItem.addEventListener('click', () => {
				const list = clone().find(entry => entry.id === selected.id)!;
				list.items.splice(page.selectedItem, 1); page.selectedItem = Math.min(page.selectedItem, list.items.length - 1);
				ctx.changed();
			});
			const move = (offset: number) => {
				const list = clone().find(entry => entry.id === selected.id)!;
				const index = page.selectedItem, next = index + offset;
				if (index < 0 || next < 0 || next >= list.items.length) return;
				[list.items[index], list.items[next]] = [list.items[next], list.items[index]];
				page.selectedItem = next; ctx.changed();
			};
			const up = tool('Move Up', 'arrow-up'); up.disabled = page.selectedItem <= 0;
			up.addEventListener('click', () => move(-1));
			const down = tool('Move Down', 'arrow-down');
			down.disabled = page.selectedItem < 0 || page.selectedItem >= selected.items.length - 1;
			down.addEventListener('click', () => move(1));
			tools.append(addActions, addSeparator, removeItem, up, down);
			items.addEventListener('keydown', event => {
				if (!event.altKey) return;
				const action = event.key === 'Insert' ? addActions : event.key === 'Delete' ? removeItem :
					event.key.toLocaleLowerCase() === 'u' ? up : event.key.toLocaleLowerCase() === 'd' ? down : undefined;
				if (action) { event.preventDefault(); action.click(); }
			});
			actionBox.append(tools, items); right.append(actionBox);
		} else {
			const intro = element('p', 'rb-settings-quick-list-intro');
			intro.textContent = 'Quick Lists put actions you use together, such as refactoring or VCS actions, in one popup ' +
				'that a keyboard shortcut opens.';
			right.append(intro);
		}
		columns.append(left, right); ctx.content.append(columns);
		focusTarget?.focus();
	};
	return page;
}
// END ROCKETBRAIN QUICK LISTS PAGE
