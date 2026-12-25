import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
// BEGIN ROCKETBRAIN ISSUE NAVIGATION PAGE
// Version Control > Issue Navigation as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-issue-navigation-0268.png
// and .json, orig-dg the same page; the Add… menu in -add-0268.png and .json; its three dialogs in -link-0268, -youtrack-0268 and
// -jira-0268 with their .json). A line about the patterns, then a frame with Add…, Edit and Remove above an Issue | Link table.
// Add… opens a menu of three: Add YouTrack Pattern and Add JIRA Pattern ask for the tracker's address, Add Issue Navigation Link
// asks for the pattern and the link with an example under them that shows the link for a sample ID.
// The rows are rocketbrain.vcs.issueNavigation: Rocketbrain's Git log turns matching text of commit messages into links.
export interface IssueLink { issueRegexp: string; linkRegexp: string }
export const issueNavigationKey = 'rocketbrain.vcs.issueNavigation';
// The pattern the two tracker entries add: a project key in capitals, a dash and a number.
export const trackerPattern = '\\b[A-Z][A-Z0-9_]+-\\d+\\b';
export function issueLinks(value: unknown): IssueLink[] {
	return Array.isArray(value) ? value.flatMap(item => item && typeof item === 'object' &&
		typeof (item as IssueLink).issueRegexp === 'string' && typeof (item as IssueLink).linkRegexp === 'string'
		? [{ issueRegexp: (item as IssueLink).issueRegexp, linkRegexp: (item as IssueLink).linkRegexp }] : []) : [];
}
export function issuePattern(text: string): RegExp | undefined {
	if (!text || text.length > 500) return undefined;
	try { return new RegExp(text, 'u'); } catch { return undefined; }
}
// The link for the first match of the pattern in a text, with $0 for the whole match and $1 to $9 for its groups.
export function issueTarget(link: IssueLink, text: string): string | undefined {
	const match = issuePattern(link.issueRegexp)?.exec(text);
	return match ? link.linkRegexp.replace(/\$(\d)/g, (_, group: string) => match[Number(group)] ?? '') : undefined;
}
// A tracker address as typed: http or https only, without a trailing slash.
export function trackerAddress(text: string): string | undefined {
	try {
		const url = new URL(text.trim());
		return /^https?:$/.test(url.protocol) && url.hostname ? url.href.replace(/\/+$/, '') : undefined;
	} catch { return undefined; }
}
interface IssueNavigationContext {
	content: HTMLElement; java: boolean; layer(): HTMLElement;
	value(key: string): unknown; stage(key: string, value: unknown): void;
}

export function createIssueNavigationPage(host: any, ctx: IssueNavigationContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let selected = -1;
	let closeChild: (() => void) | undefined;
	const page = {
		controls: new Map<string, HTMLElement>(), render: () => render(),
		reset: () => { selected = -1; closeChild?.(); },
	};
	const links = () => issueLinks(ctx.value(issueNavigationKey));
	const save = (next: IssueLink[]) => { ctx.stage(issueNavigationKey, next); render(); };
	const button = (className: string, text: string) => {
		const item = element('button', className); item.type = 'button'; item.textContent = text; return item;
	};
	const label = (className: string, text: string) => { const item = element('span', className); item.textContent = text; item.title = text; return item; };
	const input = (className: string, name: string, value: string) => {
		const item = element('input', `rb-settings-input ${className}`); item.type = 'text'; item.value = value;
		item.setAttribute('aria-label', name); return item;
	};
	// A dialog over the Settings dialog; Escape and Cancel close it, OK runs done and closes it when done returns true.
	const dialog = (className: string, title: string, build: (box: HTMLElement) => () => boolean) => {
		closeChild?.();
		const backdrop = element('div', 'rb-clone-backdrop rb-issue-backdrop');
		const box = element('div', `rb-clone-dialog rb-issue-dialog ${className}`);
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
		const heading = element('h3', 'rb-settings-heading rb-issue-title'); heading.textContent = title;
		box.append(heading);
		const done = build(box);
		// Help has no Rocketbrain page to open, so it keeps its place and does nothing.
		// The icon is its own element: the button's font would hide the icon font (the installed 0.270.0 showed an empty box).
		const help = button('rb-clone-button rb-issue-help', ''); help.disabled = true; help.setAttribute('aria-label', 'Help');
		help.append(element('span', 'codicon codicon-question'));
		const ok = button('rb-clone-button rb-clone-primary rb-issue-ok', 'OK');
		const cancel = button('rb-clone-button rb-issue-cancel', 'Cancel');
		const close = () => { backdrop.remove(); closeChild = undefined; (ctx.content.querySelector('.rb-issue-table') as HTMLElement | null)?.focus(); };
		ok.addEventListener('click', () => { if (done()) close(); });
		cancel.addEventListener('click', close);
		box.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
			else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') { event.preventDefault(); ok.click(); }
		});
		if (className === 'rb-issue-link-dialog') box.append(help);
		box.append(ok, cancel);
		backdrop.append(box);
		ctx.layer().append(backdrop);
		// Rocketbrain's font is wider than the originals' (the installed 0.271.0 cut Issue link (replacement expression): and Issue link:),
		// so a name wider than the room before its field gets a smaller font; the ellipsis stays for anything narrower.
		for (const name of box.querySelectorAll<HTMLElement>('.rb-issue-label')) {
			const needed = name.scrollWidth, room = name.clientWidth;
			if (needed > room && room > 0) name.style.fontSize = `${Math.max(11, Math.floor(13 * room / needed * 10) / 10)}px`;
		}
		closeChild = close;
		(box.querySelector('input') as HTMLInputElement | null)?.focus();
		(box.querySelector('input') as HTMLInputElement | null)?.select?.();
	};
	const linkDialog = (index: number) => {
		const editing = index >= 0, current = editing ? links()[index] : undefined;
		dialog('rb-issue-link-dialog', editing ? 'Edit Issue Navigation Link' : 'Add Issue Navigation Link', box => {
			const issue = input('rb-issue-pattern', 'Issue ID (regular expression):', current?.issueRegexp ?? 'RB-(\\d+)');
			const target = input('rb-issue-target', 'Issue link (replacement expression):', current?.linkRegexp ?? 'https://issues.example.com/RB-$1');
			const sample = input('rb-issue-sample', 'Issue ID:', editing ? '' : 'RB-128');
			const result = input('rb-issue-result', 'Issue link:', ''); result.readOnly = true;
			const status = element('div', 'rb-settings-status rb-issue-status'); status.setAttribute('role', 'status');
			const example = element('div', 'rb-issue-example');
			example.append(label('', 'Example'), element('span', 'rb-issue-example-line'));
			const update = () => { result.value = issueTarget({ issueRegexp: issue.value, linkRegexp: target.value }, sample.value) ?? ''; };
			for (const field of [issue, target, sample]) field.addEventListener('input', update);
			update();
			box.append(label('rb-issue-label rb-issue-pattern-label', 'Issue ID (regular expression):'), issue,
				label('rb-issue-label rb-issue-target-label', 'Issue link (replacement expression):'), target, example,
				label('rb-issue-label rb-issue-sample-label', 'Issue ID:'), sample, label('rb-issue-label rb-issue-result-label', 'Issue link:'),
				result, status);
			return () => {
				if (!issuePattern(issue.value.trim())) { status.textContent = 'Enter a valid regular expression of up to 500 characters.'; return false; }
				if (!target.value.trim()) { status.textContent = 'Enter the link the pattern leads to.'; return false; }
				const next = links(), row = { issueRegexp: issue.value.trim(), linkRegexp: target.value.trim() };
				if (editing) next[index] = row; else { next.push(row); selected = next.length - 1; }
				save(next);
				return true;
			};
		});
	};
	const trackerDialog = (tracker: 'YouTrack' | 'JIRA') => {
		dialog('rb-issue-tracker-dialog', `Add ${tracker} Issue Navigation Pattern`, box => {
			const icon = element('span', 'rb-issue-question codicon codicon-question');
			const address = input('rb-issue-address', `Enter ${tracker} installation URL:`, '');
			const status = element('div', 'rb-settings-status rb-issue-status'); status.setAttribute('role', 'status');
			box.append(icon, label('rb-issue-label rb-issue-address-label', `Enter ${tracker} installation URL:`), address, status);
			return () => {
				const url = trackerAddress(address.value);
				if (!url) { status.textContent = 'Enter the http or https address of the tracker.'; return false; }
				const next = links();
				next.push({ issueRegexp: trackerPattern, linkRegexp: `${url}/${tracker === 'JIRA' ? 'browse' : 'issue'}/$0` });
				selected = next.length - 1;
				save(next);
				return true;
			};
		});
	};
	const openMenu = (anchor: HTMLElement) => {
		closeChild?.();
		const layer = ctx.layer(), doc = layer.ownerDocument;
		const menu = element('div', 'rb-issue-menu'); menu.setAttribute('role', 'menu'); menu.tabIndex = -1;
		const at = anchor.getBoundingClientRect();
		menu.style.left = `${at.left + 2}px`; menu.style.top = `${at.bottom}px`;
		const items: [string, () => void][] = [['Add YouTrack Pattern', () => trackerDialog('YouTrack')],
			['Add JIRA Pattern', () => trackerDialog('JIRA')], ['Add Issue Navigation Link', () => linkDialog(-1)]];
		let active = 0;
		const close = () => { menu.remove(); doc?.removeEventListener('mousedown', outside, true); closeChild = undefined; };
		const outside = (event: Event) => { if (!menu.contains(event.target as Node)) close(); };
		const rows = items.map(([text, run], index) => {
			const row = element('div', 'rb-issue-menu-item'); row.setAttribute('role', 'menuitem'); row.textContent = text;
			row.addEventListener('mouseenter', () => { active = index; mark(); });
			row.addEventListener('click', () => { close(); run(); });
			return row;
		});
		const mark = () => rows.forEach((row, index) => row.classList.toggle('rb-issue-menu-active', index === active));
		menu.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); active = (active + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; mark();
			} else if (event.key === 'Enter') { event.preventDefault(); close(); items[active][1](); }
			else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); anchor.focus(); }
		});
		menu.append(...rows); mark();
		layer.append(menu);
		doc?.addEventListener('mousedown', outside, true); endWithFocus(menu, close, () => anchor.focus());
		closeChild = close;
		menu.focus();
	};
	const render = () => {
		const content = ctx.content, list = links();
		if (selected >= list.length) selected = list.length - 1;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Version Control › Issue Navigation';
		const root = element('div', 'rb-issue-page'); root.dataset.mode = ctx.java ? 'java' : 'database';
		const intro = element('div', 'rb-issue-intro');
		intro.textContent = 'Text in commit messages that matches a pattern below becomes a link to that issue in your tracker';
		const frame = element('div', 'rb-issue-frame');
		const tools = element('div', 'rb-issue-tools'); tools.setAttribute('role', 'toolbar');
		const add = button('rb-issue-tool rb-issue-add codicon codicon-add', ''); add.setAttribute('aria-label', 'Add…'); add.title = 'Add…';
		const edit = button('rb-issue-tool codicon codicon-edit', ''); edit.setAttribute('aria-label', 'Edit'); edit.title = 'Edit';
		const remove = button('rb-issue-tool codicon codicon-remove', ''); remove.setAttribute('aria-label', 'Remove'); remove.title = 'Remove';
		edit.disabled = remove.disabled = selected < 0;
		add.addEventListener('click', () => openMenu(add));
		edit.addEventListener('click', () => { if (selected >= 0) linkDialog(selected); });
		remove.addEventListener('click', () => {
			if (selected < 0) return;
			const next = links(); next.splice(selected, 1); selected = Math.min(selected, next.length - 1); save(next);
		});
		tools.append(add, edit, remove);
		const header = element('div', 'rb-issue-header');
		header.append(label('rb-issue-column', 'Issue'), label('rb-issue-column', 'Link'));
		const table = element('div', 'rb-issue-table'); table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', 'Issue navigation patterns');
		table.tabIndex = 0;
		list.forEach((link, index) => {
			const row = element('div', 'rb-issue-row'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selected));
			row.append(label('rb-issue-cell', link.issueRegexp), label('rb-issue-cell', link.linkRegexp));
			row.addEventListener('mousedown', () => { selected = index; render(); (ctx.content.querySelector('.rb-issue-table') as HTMLElement | null)?.focus(); });
			row.addEventListener('dblclick', () => linkDialog(index));
			table.append(row);
		});
		if (!list.length) table.append(label('rb-issue-empty', 'No patterns added'));
		table.addEventListener('keydown', event => {
			if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && list.length) {
				event.preventDefault();
				selected = Math.max(0, Math.min(list.length - 1, selected + (event.key === 'ArrowDown' ? 1 : -1)));
				render(); (ctx.content.querySelector('.rb-issue-table') as HTMLElement | null)?.focus();
			} else if (event.key === 'Enter' && selected >= 0) { event.preventDefault(); linkDialog(selected); }
			else if (event.key === 'Delete' && selected >= 0) { event.preventDefault(); remove.click(); }
		});
		frame.append(tools, header, table);
		root.append(intro, frame);
		content.append(heading, root);
		page.controls.set(issueNavigationKey, table);
	};
	return page;
}
// END ROCKETBRAIN ISSUE NAVIGATION PAGE
