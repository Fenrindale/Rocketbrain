// BEGIN ROCKETBRAIN FIRST RUN FOCUS
type FirstRunElement = <K extends keyof HTMLElementTagNameMap>(tag: K, classes: string) => HTMLElementTagNameMap[K];
const MODAL_LAYERS = ['monaco-modal-editor-block', 'monaco-dialog-modal-block', 'rb-clone-backdrop'];

export function createFirstRunFrame(panel: HTMLElement, view: string, element: FirstRunElement) {
	panel.classList.toggle('rb-first-run-review', ['vscode-preview', 'jetbrains-preview'].includes(view));
	panel.replaceChildren();
	const brand = element('div', 'rb-first-run-brand');
	brand.textContent = 'Rocketbrain';
	const main = element('div', 'rb-first-run-main');
	const heading = element('h1', 'rb-first-run-heading');
	heading.textContent = 'Import Settings';
	main.append(heading);
	const actions = element('div', 'rb-first-run-actions');
	const footer = element('div', 'rb-first-run-footer');
	panel.append(brand, main, footer);
	return { main, actions, footer };
}

export function mountFirstRun(root: HTMLElement, element: FirstRunElement,
	buttons: () => readonly HTMLButtonElement[], escape: () => void) {
	const overlay = element('div', 'rb-first-run-backdrop');
	overlay.setAttribute('role', 'dialog');
	overlay.setAttribute('aria-modal', 'true');
	overlay.setAttribute('aria-label', 'Import Settings');
	// A click beside the page gives the focus to the overlay. On the body the keys would pass it by and reach the hidden editor.
	overlay.tabIndex = -1;
	const panel = element('div', 'rb-first-run-panel');
	overlay.append(panel);
	root.append(overlay);
	const underlying = new Map<HTMLElement, boolean>();
	const restore = () => {
		for (const [element, inert] of underlying) element.inert = inert;
		underlying.clear();
	};
	const sync = () => {
		const children = Array.from(root.children) as HTMLElement[];
		// Workspace Trust, project trust and other dialogs opened over the import take input first.
		const modalOpen = children.some(element => element !== overlay && MODAL_LAYERS.some(name => element.classList.contains(name)));
		if (modalOpen) {
			restore();
			overlay.hidden = true;
			overlay.inert = true;
			return;
		}
		const wasHidden = overlay.hidden;
		overlay.hidden = false;
		overlay.inert = false;
		for (const element of children) {
			if (element === overlay || underlying.has(element)) continue;
			underlying.set(element, element.inert);
			element.inert = true;
		}
		if (wasHidden) buttons()[0]?.focus();
	};
	const keydown = (event: KeyboardEvent) => {
		if (overlay.hidden) return;
		if (event.key !== 'Tab' && event.key !== 'Escape') {
			if (event.ctrlKey || event.altKey || event.metaKey || /^F\d{1,2}$/u.test(event.key)) event.stopPropagation();
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.key === 'Escape') { escape(); return; }
		const controls = buttons();
		if (!controls.length) return;
		const active = controls.indexOf(root.ownerDocument.activeElement as HTMLButtonElement);
		const next = event.shiftKey
			? (active <= 0 ? controls.length - 1 : active - 1)
			: (active < 0 || active === controls.length - 1 ? 0 : active + 1);
		controls[next].focus();
	};
	overlay.addEventListener('keydown', keydown);
	const Observer = root.ownerDocument.defaultView?.MutationObserver;
	const observer = Observer && new Observer(sync);
	observer?.observe(root, { childList: true });
	sync();
	return { overlay, panel, dispose() { observer?.disconnect(); overlay.removeEventListener('keydown', keydown); restore(); } };
}
// END ROCKETBRAIN FIRST RUN FOCUS
