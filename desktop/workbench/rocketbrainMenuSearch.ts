import { speedSearchRanges } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN MENU SEARCH
// Typing in the list of More Tool Windows of IntelliJ IDEA 2026.3 and DataGrip 2026.3 (docs/desktop-05590-tool-window-sizes.md): a field opens above
// the rows, the rows with the letters stay and the one that starts with them is chosen. The list keeps its size. Escape takes the letters away first.
export interface MenuSearchRow { readonly element: HTMLElement; readonly label: string; readonly isUsable: boolean }

/** choose: takes the row with this number, or nothing when none has the letters. Answers whether the key belongs to the search. */
export function createMenuSearch(menu: HTMLElement, rows: readonly MenuSearchRow[], choose: (index: number | undefined) => void): (event: KeyboardEvent) => boolean {
	const document = menu.ownerDocument, part = (tag: string, name: string) => { const element = document.createElement(tag); element.className = name; return element; };
	const field = part('div', 'rb-menu-search'), letters = part('span', 'rb-menu-search-text'), cross = part('span', 'rb-menu-search-clear codicon codicon-close'), none = part('div', 'rb-menu-search-none'); let typed = '';
	field.setAttribute('role', 'status'); field.append(part('span', 'codicon codicon-search'), letters, cross); cross.setAttribute('role', 'button'); cross.setAttribute('aria-label', 'Clear'); none.textContent = 'Nothing to show';
	const draw = () => {
		const found = rows.map(({ label }) => !!speedSearchRanges(label, typed)), usable = rows.flatMap((row, at) => found[at] && row.isUsable ? [at] : []);
		if (typed && !field.isConnected) { const height = menu.offsetHeight; if (height) menu.style.height = `${height}px`; menu.prepend(field); }
		if (!typed) { field.remove(); menu.style.height = ''; }
		letters.textContent = typed; const isEmpty = !found.includes(true); field.classList.toggle('rb-none', isEmpty); if (isEmpty) menu.append(none); else none.remove();
		// The chosen row has the focus, so it is there before the others go.
		rows.forEach((row, at) => { if (found[at]) row.element.hidden = false; });
		choose(usable.find(at => rows[at].label.toLowerCase().startsWith(typed.toLowerCase())) ?? usable[0]);
		rows.forEach((row, at) => { if (!found[at]) row.element.hidden = true; });
	};
	const type = (next: string) => { typed = next; draw(); };
	cross.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); type(''); });
	return event => {
		if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false;
		if (typed && event.key === 'Escape') type('');
		else if (typed && event.key === 'Backspace') type([...typed].slice(0, -1).join(''));
		else if ([...event.key].length === 1 && (typed || event.key !== ' ')) type(typed + event.key);
		else return false;
		event.preventDefault(); event.stopPropagation(); return true;
	};
}
// END ROCKETBRAIN MENU SEARCH
