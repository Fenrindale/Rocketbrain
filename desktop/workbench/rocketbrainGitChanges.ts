import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN GIT CHANGES
// The Changes tool window of IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-03780-git-changes-window.md): Show All Affected Files of
// History for Selection and of a History tab opens the files of one commit there. A new one takes the place of the tab that is
// open, and the window goes away with its last tab. Compare with Revision… and Compare with Branch or Tag… of a folder open the files
// that differ there (docs/desktop-03870-git-folder-rows.md).

export interface GitChangesContent {
	readonly node: HTMLElement;
	show(rows: readonly { id: string }[], again?: boolean): Promise<void>;
	choose(path: string): void;
	focus(): void;
	historyOf(run: (path: string, id: string) => void): void;
}
export interface GitChangesHost {
	readonly root: HTMLElement;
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
export type GitChangesRequest = { kind: 'changes' | 'paths'; id: string; path?: string } | { kind: 'difference'; left: string; under: string; title: string };

export function createGitChangesWindow(host: GitChangesHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-gitch');
	let tab: { title: string; content: GitChangesContent } | undefined, strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, wantsFocus = false;
	const focus = () => { if (tab && node.isConnected) { wantsFocus = false; tab.content.focus(); } else wantsFocus = true; };
	const drawTabs = () => {
		if (!strip) return;
		if (!tab) { strip.replaceChildren(); return; }
		const item = gitPart(document, 'div', 'rb-terminal-tab rb-selected'), shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'), text = tab.title;
		shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${text}`);
		item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', 'true'); item.setAttribute('aria-label', text); item.title = text;
		item.append(gitPart(document, 'span', 'rb-terminal-tab-label', text), shut);
		shut.addEventListener('click', event => { event.stopPropagation(); close(); });
		item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(); } });
		strip.replaceChildren(item);
	};
	const close = () => { if (!tab) return; tab.content.node.remove(); tab = undefined; drawTabs(); host.opened(false); host.hide(); };
	const open = async (request: GitChangesRequest) => {
		const content = request.kind === 'difference' ? host.difference(request.left, request.under) : host.make(request.kind);
		content.historyOf((path, id) => host.history(path, id));
		tab?.content.node.remove(); tab = { title: request.kind === 'difference' ? request.title : request.kind === 'changes' ? `Changes in ${request.id.slice(0, 8)}` : `Paths Affected by Commit ${request.id.slice(0, 8)}`, content };
		node.replaceChildren(content.node); drawTabs(); host.opened(true);
		await host.show(); await content.show(request.kind === 'difference' ? [] : [{ id: request.id }]);
		if (tab?.content !== content) return;
		if (request.kind !== 'difference' && request.path) content.choose(request.path);
		focus();
	};
	return {
		open, closeAll: close, get filled() { return !!tab; },
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); if (wantsFocus) focus(); },
		// The tab stands in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Changes'); }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { tab = undefined; strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN GIT CHANGES
