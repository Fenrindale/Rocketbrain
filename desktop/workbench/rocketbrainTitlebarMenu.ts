// BEGIN ROCKETBRAIN TITLEBAR MENU
export function installCompactMainMenu(root: HTMLElement, left: HTMLElement | null | undefined, homeTitle: HTMLElement) {
	const document = root.ownerDocument;
	let scope: 'home' | 'java' | 'database' | undefined;
	let expanded = false;
	let nativePopupWasOpen = false;
	const render = () => {
		root.classList.toggle('rb-home-compact-menu', !!scope);
		root.classList.toggle('rb-home-menu-expanded', !!scope && expanded);
	};
	const close = () => {
		expanded = false;
		nativePopupWasOpen = false;
		render();
	};
	const outside = (event: MouseEvent) => {
		if (!expanded) return;
		const target = event.target as HTMLElement | null;
		if (!target?.closest?.('.rb-home-title-controls, .menubar, .context-view, .monaco-menu-container')) close();
	};
	const escape = (event: KeyboardEvent) => { if (expanded && event.key === 'Escape') close(); };
	document.addEventListener('click', outside, true);
	document.addEventListener('keyup', escape, true);
	// A menu command or a second click on its title can close the native popup without a document click outside.
	const Observer = document.defaultView?.MutationObserver;
	const observer = left && Observer ? new Observer(() => {
		if (!expanded) return;
		const open = !!left.querySelector('.menubar-menu-button.open');
		if (!open && nativePopupWasOpen) close();
		else nativePopupWasOpen = open;
	}) : undefined;
	if (left) observer?.observe(left, { attributes: true, attributeFilter: ['class'], subtree: true });
	return {
		get compact() { return !!scope; },
		update(next: typeof scope, home: boolean) {
			if (scope !== next) { expanded = false; nativePopupWasOpen = false; }
			scope = next;
			homeTitle.hidden = !home;
			render();
		},
		openFile() {
			if (!scope) return;
			expanded = true;
			render();
			const file = left?.querySelector<HTMLElement>('.menubar')?.querySelector<HTMLElement>('.menubar-menu-button');
			const Mouse = document.defaultView?.MouseEvent;
			if (file && Mouse && typeof file.dispatchEvent === 'function') {
				file.dispatchEvent(new Mouse('mousedown', { bubbles: true, cancelable: true, button: 0 }));
				file.dispatchEvent(new Mouse('mouseup', { bubbles: true, cancelable: true, button: 0 }));
			} else file?.click();
		},
		dispose() {
			observer?.disconnect();
			document.removeEventListener('click', outside, true);
			document.removeEventListener('keyup', escape, true);
		},
	};
}
// END ROCKETBRAIN TITLEBAR MENU
