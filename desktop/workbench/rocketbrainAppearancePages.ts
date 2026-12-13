// BEGIN ROCKETBRAIN APPEARANCE PAGES
// Appearance & Behavior > Required Plugins, Trusted Locations and Path Variables as recorded in DataGrip and IntelliJ IDEA 2026.3
// (orig-dg/settings-{required-plugins,trusted-locations,path-variables}-0274.png and .json, orig-idea the same; the page starts at 251 in
// DataGrip and 265 in IntelliJ IDEA with the same layout, 625 and 611 wide, and New Trusted Location in orig-dg/trusted-locations-new-0274). Rocketbrain has
// no required plugins and no path variables, so those pages keep an empty list and are disabled. Trusted Locations lists the folders
// Rocketbrain's workspace trust trusts: Add opens New Trusted Location, Remove, Up and Down change the list, and Apply saves it.

const appearanceTools: Record<string, string> = { Add: 'add', Remove: 'remove', Edit: 'edit', Up: 'arrow-up', Down: 'arrow-down' };

// Tops and lefts from the top left of the page area under its title (y 85 and the page's left edge in the recordings).
export function createAppearanceListPage(host: any, ctx: { content: HTMLElement; title: string; className: string; java: boolean;
	kind: 'required-plugins' | 'path-variables' }) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const text = (className: string, value: string) => { const item = element('span', className); item.textContent = value; return item; };
	const page = { controls: new Map<string, HTMLElement>(), render: () => render() };
	const render = () => {
		ctx.content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = ctx.title;
		const root = element('div', `rb-appearance-page ${ctx.className}`); root.dataset.mode = ctx.java ? 'java' : 'database';
		const frame = element('div', 'rb-appearance-frame');
		const tools = element('div', 'rb-appearance-tools'); tools.setAttribute('role', 'toolbar');
		for (const name of ['Add', 'Remove', 'Edit']) {
			const tool = element('button', `rb-appearance-tool codicon codicon-${appearanceTools[name]}`);
			tool.type = 'button'; tool.disabled = true; tool.title = name; tool.setAttribute('aria-label', name);
			tools.append(tool);
		}
		frame.append(tools);
		if (ctx.kind === 'required-plugins') {
			// Two lines of Rocketbrain's own over the list, as the original has two.
			root.append(text('rb-appearance-intro rb-appearance-intro-first', 'List the plugins this project relies on.'),
				text('rb-appearance-intro rb-appearance-intro-second', 'Rocketbrain lets you know when one of them is missing or out of date.'));
			const list = element('div', 'rb-appearance-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-disabled', 'true');
			list.setAttribute('aria-label', 'Required plugins');
			frame.append(list);
			root.append(frame, text('rb-appearance-empty', 'Nothing to show'));
		} else {
			const header = element('div', 'rb-appearance-header');
			header.append(text('rb-appearance-column', 'Name'), text('rb-appearance-column', 'Value'));
			const table = element('div', 'rb-appearance-list'); table.setAttribute('role', 'table'); table.setAttribute('aria-disabled', 'true');
			table.setAttribute('aria-label', 'Path variables');
			frame.append(header, table);
			const label = text('rb-appearance-name', 'Ignored Variables:');
			const field = element('input', 'rb-settings-input rb-appearance-field'); field.type = 'text'; field.disabled = true;
			field.setAttribute('aria-label', 'Ignored Variables:');
			root.append(frame, label, field, text('rb-appearance-comment', 'Separate the names with ;'));
		}
		ctx.content.append(heading, root);
	};
	return page;
}

export function createTrustedLocationsPage(host: any, ctx: {
	content: HTMLElement;
	java: boolean;
	layer: () => HTMLElement;
	trusted: () => string[];
	browse: () => Promise<string | undefined>;
	save: (paths: string[]) => Promise<void>;
	update: () => void;
}) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const text = (className: string, value: string) => { const item = element('span', className); item.textContent = value; return item; };
	const button = (className: string, label: string) => { const item = element('button', className); item.type = 'button'; item.textContent = label; return item; };
	let draft: string[] | undefined;
	let selected = -1;
	let closeChild: (() => void) | undefined;
	// The list drawn last; selection and changes draw the page again and give it the focus back.
	let listElement: HTMLElement | undefined;
	const focusList = () => listElement?.focus();
	const rows = () => draft ?? ctx.trusted();
	const same = (left: string[], right: string[]) => left.length === right.length && left.every((path, index) => path === right[index]);
	const change = (next: string[], select: number) => {
		draft = same(next, ctx.trusted()) ? undefined : next; selected = select; render(); ctx.update();
		focusList();
	};
	const move = (by: number) => {
		const list = [...rows()], to = selected + by;
		if (selected < 0 || to < 0 || to >= list.length) return;
		[list[selected], list[to]] = [list[to], list[selected]];
		change(list, to);
	};
	const remove = () => {
		if (selected < 0) return;
		const list = rows().filter((_, index) => index !== selected);
		change(list, Math.min(selected, list.length - 1));
	};
	// New Trusted Location: one path with a folder browser in the field; OK adds an absolute path that is not listed yet.
	const add = () => {
		closeChild?.();
		const backdrop = element('div', 'rb-clone-backdrop rb-issue-backdrop');
		const box = element('div', 'rb-clone-dialog rb-issue-dialog rb-trust-dialog');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'New Trusted Location');
		const heading = element('h3', 'rb-settings-heading rb-issue-title'); heading.textContent = 'New Trusted Location';
		const field = element('input', 'rb-settings-input rb-trust-path'); field.type = 'text'; field.setAttribute('aria-label', 'Trusted location');
		const browse = element('button', 'rb-trust-browse codicon codicon-folder'); browse.type = 'button';
		browse.title = 'Browse… (Shift+Enter)'; browse.setAttribute('aria-label', 'Browse…');
		const status = element('div', 'rb-issue-status rb-trust-status'); status.setAttribute('role', 'status');
		const ok = button('rb-clone-button rb-clone-primary rb-issue-ok rb-trust-ok', 'OK');
		const cancel = button('rb-clone-button rb-issue-cancel rb-trust-cancel', 'Cancel');
		const close = () => { backdrop.remove(); closeChild = undefined; focusList(); };
		const pick = async () => { const path = await ctx.browse(); if (path) { field.value = path; field.focus(); } };
		const done = () => {
			const path = field.value.trim();
			// A refused path keeps the focus in the field (the installed 0.274.0 lost it to the page after OK).
			if (!/^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(path)) { status.textContent = 'Enter the full path of a local folder.'; field.focus(); return; }
			const list = rows();
			if (list.some(item => item.toLowerCase() === path.toLowerCase())) { status.textContent = 'This folder is already trusted.'; field.focus(); return; }
			close(); change([...list, path], list.length);
		};
		browse.addEventListener('click', () => void pick());
		ok.addEventListener('click', done);
		cancel.addEventListener('click', close);
		box.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
			else if (event.key === 'Enter' && event.shiftKey && event.target === field) { event.preventDefault(); void pick(); }
			else if (event.key === 'Enter' && event.target === field) { event.preventDefault(); done(); }
		});
		box.append(heading, field, browse, status, ok, cancel);
		backdrop.append(box);
		ctx.layer().append(backdrop);
		closeChild = close;
		field.focus();
	};
	const page = {
		controls: new Map<string, HTMLElement>(),
		render: () => render(),
		changed: () => draft !== undefined,
		reset: () => { draft = undefined; selected = -1; closeChild?.(); },
		apply: async () => { if (!draft) return; await ctx.save(draft); draft = undefined; },
	};
	const render = () => {
		ctx.content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Appearance & Behavior › Trusted Locations';
		const root = element('div', 'rb-appearance-page rb-trust-page'); root.dataset.mode = ctx.java ? 'java' : 'database';
		root.append(text('rb-appearance-intro rb-trust-intro', 'Rocketbrain trusts every project and file inside the folders below'));
		const frame = element('div', 'rb-appearance-frame rb-trust-frame');
		const tools = element('div', 'rb-appearance-tools'); tools.setAttribute('role', 'toolbar');
		const list = rows();
		const actions: [string, () => void, boolean][] = [['Add', add, true], ['Remove', remove, selected >= 0],
			['Up', () => move(-1), selected > 0], ['Down', () => move(1), selected >= 0 && selected < list.length - 1]];
		for (const [name, run, enabled] of actions) {
			const tool = element('button', `rb-appearance-tool codicon codicon-${appearanceTools[name]}`);
			tool.type = 'button'; tool.disabled = !enabled; tool.title = name; tool.setAttribute('aria-label', name);
			tool.addEventListener('click', run);
			tools.append(tool);
		}
		const box = element('div', 'rb-appearance-list rb-trust-list'); box.tabIndex = 0;
		listElement = box;
		box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Trusted locations');
		list.forEach((path, index) => {
			const row = text('rb-trust-row', path); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selected));
			row.title = path;
			// The row is drawn again on selection, so the press must not move the focus itself (the installed 0.274.0 lost the list focus and
			// Delete did nothing); the list takes it.
			row.addEventListener('mousedown', event => { event.preventDefault(); selected = index; render(); focusList(); });
			box.append(row);
		});
		box.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const next = Math.max(0, Math.min(list.length - 1, selected + (event.key === 'ArrowDown' ? 1 : -1)));
				if (next !== selected) { selected = next; render(); focusList(); }
			} else if (event.key === 'Delete') { event.preventDefault(); remove(); }
			else if (event.key === 'Insert' && event.altKey) { event.preventDefault(); add(); }
		});
		frame.append(tools, box);
		root.append(frame);
		page.controls.set('fixed:trustedLocations.list', box);
		ctx.content.append(heading, root);
	};
	return page;
}
// END ROCKETBRAIN APPEARANCE PAGES
