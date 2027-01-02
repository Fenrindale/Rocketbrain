import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN GIT CHANGES
// The Changes tool window of IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-03780-git-changes-window.md): Show All Affected Files of
// History for Selection and of a History tab opens the files of one commit there. A new one takes the place of the tab that is
// open, and the window goes away with its last tab. Compare with Revision… and Compare with Branch or Tag… of a folder open the files
// that differ there (docs/desktop-03870-git-folder-rows.md).
// The Repositories tool window of Show Repository at Revision is made the same way, but keeps a tab for each commit (docs/desktop-05990-git-details.md).

export interface GitChangesContent {
	readonly node: HTMLElement;
	show(rows: readonly { id: string }[], again?: boolean): Promise<void>;
	choose(path: string): void;
	focus(): void;
	historyOf(run: (path: string, id: string) => void): void;
}
export interface GitChangesHost {
	readonly root: HTMLElement;
	// Repositories keeps its tabs beside each other.
	readonly label?: 'Repositories';
	project?(): string;
	repository?(id: string): GitChangesContent;
	make(kind: 'changes' | 'paths'): GitChangesContent;
	// The files below a folder ('' for the root) that differ between a revision and the working tree.
	difference(left: string, under: string): GitChangesContent;
	// History Up to Here opens a History tab of the Git tool window.
	history(path: string, id: string): void;
	show(): Promise<unknown>;
	hide(): void;
	// Whether the window has a tab: its button stands on the bar only then.
	opened(open: boolean): void;
}
export type GitChangesRequest = { kind: 'changes' | 'paths'; id: string; path?: string } | { kind: 'difference'; left: string; under: string; title: string } | { kind: 'repository'; id: string };

export function createGitChangesWindow(host: GitChangesHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-gitch');
	type GitChangesTab = { title: string; content: GitChangesContent };
	let tab: GitChangesTab | undefined, tabs: GitChangesTab[] = [], strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, wantsFocus = false;
	const focus = () => { if (tab && node.isConnected) { wantsFocus = false; tab.content.focus(); } else wantsFocus = true; };
	const drawTabs = () => {
		if (!strip) return;
		strip.replaceChildren(...tabs.map(drawTab));
	};
	const drawTab = (tab: GitChangesTab) => {
		const isShown = tab === current(), item = gitPart(document, 'div', `rb-terminal-tab${isShown ? ' rb-selected' : ''}`), shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'), text = tab.title;
		shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${text}`);
		item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(isShown)); item.setAttribute('aria-label', text); item.title = text;
		item.append(gitPart(document, 'span', 'rb-terminal-tab-label', text), shut);
		shut.addEventListener('click', event => { event.stopPropagation(); close(tab); });
		item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } else if (!event.button && !shut.contains(event.target as Node) && !isShown) { event.preventDefault(); select(tab); focus(); } });
		return item;
	};
	const current = () => tab;
	const select = (next: GitChangesTab) => { tab = next; node.replaceChildren(next.content.node); drawTabs(); };
	const close = (which: GitChangesTab) => {
		const at = tabs.indexOf(which); if (at < 0) return; tabs = tabs.filter(item => item !== which); which.content.node.remove();
		if (tabs.length) { if (tab === which) select(tabs[Math.min(at, tabs.length - 1)]); else drawTabs(); return; }
		tab = undefined; drawTabs(); host.opened(false); host.hide();
	};
	const closeAll = () => { for (const item of [...tabs]) close(item); };
	const titleOf = (request: GitChangesRequest) => request.kind === 'difference' ? request.title : request.kind === 'changes' ? `Changes in ${request.id.slice(0, 8)}`
		: request.kind === 'repository' ? `${host.project?.() || 'Repository'} at ${request.id.slice(0, 8)}` : `Paths Affected by Commit ${request.id.slice(0, 8)}`;
	const open = async (request: GitChangesRequest) => {
		// The same commit again: its tab comes to the front.
		const title = titleOf(request), there = host.label && tabs.find(item => item.title === title); if (there) { select(there); await host.show(); focus(); return; }
		const content = request.kind === 'repository' ? host.repository!(request.id) : request.kind === 'difference' ? host.difference(request.left, request.under) : host.make(request.kind);
		content.historyOf((path, id) => host.history(path, id));
		const made = { title, content }; tabs = host.label ? [...tabs, made] : [made]; select(made); host.opened(true);
		await host.show(); await content.show(request.kind === 'difference' || request.kind === 'repository' ? [] : [{ id: request.id }]);
		if (tab?.content !== content) return;
		if (request.kind !== 'difference' && request.kind !== 'repository' && request.path) content.choose(request.path);
		focus();
	};
	return {
		open, closeAll, get filled() { return !!tab; },
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); if (wantsFocus) focus(); },
		// The tab stands in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', host.label ?? 'Changes'); }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { tab = undefined; tabs = []; strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN GIT CHANGES
