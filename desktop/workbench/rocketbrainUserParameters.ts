import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN USER PARAMETERS
// Settings > Database > Query Execution > User Parameters: the patterns by which a run finds what it asks a value for. The extension reads
// the same setting (src/db/parameter-patterns.js); test/parameter-patterns.test.js holds the two against each other. Notes of the original:
// docs/desktop-05570-user-parameters.md

export interface UserParameterPattern { pattern: string; /** In consoles and SQL files. */ scripts: boolean; /** In the literals of another language. */ literals: boolean; /** Undefined: all of them. */ languages?: string[] }
export const userParameterPatternsKey = 'rocketbrain.database.userParameters.patterns';
const userParameterLimits = { patterns: 100, length: 500 };
/** The languages whose literals may hold SQL, and the dialects under SQL. */
export const userParameterHosts: readonly (readonly [id: string, name: string])[] = [['go', 'Go'], ['groovy', 'Groovy'], ['java', 'Java'], ['javascript', 'JavaScript'], ['kotlin', 'Kotlin'], ['php', 'PHP'], ['python', 'Python'], ['ruby', 'Ruby'], ['scala', 'Scala'], ['typescript', 'TypeScript'], ['xml', 'XML']];
export const userParameterDialects: readonly (readonly [id: string, name: string])[] = [['derby', 'Apache Derby'], ['clickhouse', 'ClickHouse'], ['cockroach', 'CockroachDB'], ['duckdb', 'DuckDB'], ['firebird', 'Firebird'], ['generic', 'Generic SQL'], ['h2', 'H2'], ['hsqldb', 'HSQLDB'], ['mariadb', 'MariaDB'], ['sqlserver', 'Microsoft SQL Server'], ['mysql', 'MySQL'], ['oracle', 'Oracle'], ['postgresql', 'PostgreSQL'], ['sqlite', 'SQLite']];
const userParameterHostIds = userParameterHosts.map(([id]) => id);

/** The patterns that are there at first, with the example that stands for each in the list. They stay as they are; only their boxes and places change. */
export const userParameterStandard: readonly { pattern: string; example: string; languages?: string[] }[] = [
	{ pattern: '#(\\w+)#', example: '"#name#"', languages: ['xml'] },
	{ pattern: '(?<=\\W|\\A)\\$(\\d+|[a-zA-Z_](?:\\w|\\.)*)\\$?(?=\\W|\\z)', example: '"$a.b.c$?"', languages: userParameterHostIds },
	{ pattern: '(?<=\\W|\\A)#(\\d+|[a-zA-Z_](?:\\w|\\.)*)#?(?=\\W|\\z)', example: '"#a.b.c#?"', languages: userParameterHostIds },
	{ pattern: '%\\((\\w+)\\)s', example: '"%(name)s"', languages: ['python'] },
	{ pattern: '%\\w+', example: '"%name"', languages: ['java', 'php', 'python'] },
	{ pattern: ':\'(\\w+)\'', example: '":\'name\'"', languages: ['postgresql'] },
	{ pattern: '\\$\\{([^${}]*)\\}', example: '"${name}"' },
	{ pattern: '\\$\\(([^)]+)\\)', example: '"$(name)"' },
];
const isSameList = (one: readonly string[] | undefined, other: readonly string[] | undefined) => one === other || !!one && !!other && one.length === other.length && one.every(item => other.includes(item));
const standardUserParameter = (row: UserParameterPattern) => userParameterStandard.find(item => item.pattern === row.pattern && isSameList(item.languages, row.languages));

// ----- What the setting holds
export function readUserParameterPatterns(value: unknown): UserParameterPattern[] {
	if (!Array.isArray(value)) return userParameterStandard.map(({ pattern, languages }) => ({ pattern, scripts: true, literals: true, ...languages ? { languages: [...languages] } : {} }));
	const isKnown = (name: unknown) => name === 'sql' || [...userParameterHosts, ...userParameterDialects].some(([id]) => id === name);
	return (value as Partial<UserParameterPattern>[]).slice(0, userParameterLimits.patterns).flatMap((item): UserParameterPattern[] => {
		if (typeof item?.pattern !== 'string' || !item.pattern || item.pattern.length > userParameterLimits.length || item.pattern.includes('\0')) return [];
		return [{ pattern: item.pattern, scripts: item.scripts !== false, literals: item.literals !== false, ...Array.isArray(item.languages) ? { languages: [...new Set(item.languages.filter(isKnown))] } : {} }];
	});
}
/** What goes into the settings; nothing while the patterns are those of the start. One without a text is not kept. */
export function writeUserParameterPatterns(rows: readonly UserParameterPattern[]): UserParameterPattern[] | undefined {
	const kept = rows.filter(row => row.pattern).map(({ pattern, scripts, literals, languages }) => ({ pattern, scripts, literals, ...languages ? { languages } : {} }));
	return JSON.stringify(kept) === JSON.stringify(readUserParameterPatterns(undefined)) ? undefined : kept;
}

// ----- The words of a row
/** `everywhere`, or where else the pattern is used. */
export const userParameterPlace = ({ scripts, literals }: UserParameterPattern) => scripts && literals ? 'everywhere' : scripts ? 'in scripts' : literals ? 'in literals' : 'disabled';
export function userParameterLanguages({ languages }: UserParameterPattern): string {
	if (!languages) return 'All languages';
	if (isSameList(languages, userParameterHostIds)) return 'All excl. SQL';
	const names = [...userParameterHosts, ...languages.includes('sql') ? [['sql', 'SQL'] as const] : userParameterDialects].filter(([id]) => languages.includes(id)).map(([, name]) => name);
	return names.join(', ') || 'No languages';
}
/** The parts of an expression that the list colors: groups and signs on their own, and what stands for itself. */
export function userParameterParts(pattern: string): { text: string; kind: 'text' | 'sign' | 'escape' }[] {
	const parts: { text: string; kind: 'text' | 'sign' | 'escape' }[] = [];
	for (const [text] of pattern.matchAll(/\\[^]|\(\?(?:[:=!]|<[=!])|[()[\]{}|*+?^$.]|[^\\()[\]{}|*+?^$.]+|\\/gu)) parts.push({ text, kind: text[0] === '\\' && text.length > 1 ? 'escape' : /^[()[\]{}|*+?^$.]/u.test(text) ? 'sign' : 'text' });
	return parts;
}
/** What is wrong with an expression, as far as it can be used here. The ends of a text are written \A and \z, as in Java. */
function userParameterProblem(pattern: string): string | undefined {
	if (!pattern) return undefined;
	try { new RegExp(pattern.replace(/\\Q[^]*?(?:\\E|$)|\\[^]/gu, part => /^\\[AzZ]$/u.test(part) || part.startsWith('\\Q') ? '' : part), 'g'); return undefined; } catch (error) { return error instanceof Error ? error.message.replace(/^Invalid regular expression: /u, '') : String(error); }
}

// ----- The languages of a pattern: a tree of boxes under the link
type UserParameterLanguageRow = { id: string; name: string; level: number; ids: readonly string[] };
const userParameterAll = [...userParameterHostIds, 'sql'];
const userParameterTree: readonly UserParameterLanguageRow[] = [{ id: 'languages', name: 'Languages', level: 1, ids: userParameterAll }, ...[...userParameterHosts, ['sql', 'SQL'] as const].sort(([, one], [, other]) => one.localeCompare(other)).flatMap(([id, name]): UserParameterLanguageRow[] =>
	[{ id, name, level: 2, ids: [id] }, ...id === 'sql' ? userParameterDialects.map(([dialect, title]) => ({ id: dialect, name: title, level: 3, ids: [dialect] })) : []])];
/** The languages after a box was pressed. All of them are written as none, and all dialects as SQL. */
export function toggleUserParameterLanguage(languages: readonly string[] | undefined, id: string): string[] | undefined {
	const dialects = userParameterDialects.map(([dialect]) => dialect), chosen = new Set(languages ?? userParameterAll);
	if (chosen.delete('sql')) dialects.forEach(dialect => chosen.add(dialect));
	const under = id === 'languages' ? [...userParameterHostIds, ...dialects] : id === 'sql' ? dialects : [id], isOn = under.every(one => chosen.has(one));
	for (const one of under) if (isOn) chosen.delete(one); else chosen.add(one);
	const isAllSql = dialects.every(dialect => chosen.has(dialect));
	if (isAllSql && userParameterHostIds.every(host => chosen.has(host))) return undefined;
	return [...userParameterHostIds.filter(host => chosen.has(host)), ...isAllSql ? ['sql'] : dialects.filter(dialect => chosen.has(dialect))];
}
function showUserParameterLanguages(link: HTMLElement, read: () => readonly string[] | undefined, set: (languages: string[] | undefined) => void): () => void {
	const document = link.ownerDocument, view = document.defaultView!, popup = gitPart(document, 'div', 'rb-parameter-languages'), tree = gitPart(document, 'div', 'rb-parameter-language-tree'), closed = new Set<string>(), box = link.getBoundingClientRect(); let at = 0;
	tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Languages'); tree.tabIndex = 0; popup.append(tree);
	const isOn = (row: UserParameterLanguageRow): boolean | undefined => {
		const languages = read(), has = (id: string) => !languages || languages.includes(id) || languages.includes('sql') && userParameterDialects.some(([dialect]) => dialect === id);
		const under = row.id === 'languages' ? [...userParameterHostIds, ...userParameterDialects.map(([id]) => id)] : row.id === 'sql' ? userParameterDialects.map(([id]) => id) : [row.id], count = under.filter(has).length;
		return count === under.length ? true : count ? undefined : false;
	};
	const shown = () => userParameterTree.filter(row => row.level === 1 || !closed.has('languages') && (row.level === 2 || !closed.has('sql')));
	const press = (row: UserParameterLanguageRow) => { set(toggleUserParameterLanguage(read(), row.id)); draw(); };
	const fold = (row: UserParameterLanguageRow, isOpen: boolean) => { if (isOpen) closed.delete(row.id); else closed.add(row.id); draw(); };
	const draw = () => {
		const rows = shown(), top = tree.scrollTop; at = Math.min(at, rows.length - 1);
		tree.replaceChildren(...rows.map((row, index) => {
			const line = gitPart(document, 'div', 'rb-parameter-language'), state = isOn(row), canFold = row.id === 'languages' || row.id === 'sql', arrow = gitPart(document, 'span', `rb-parameter-language-arrow${canFold ? ` codicon codicon-chevron-${closed.has(row.id) ? 'right' : 'down'}` : ''}`), check = gitPart(document, 'span', `rb-parameter-language-box${state === false ? '' : ` codicon codicon-${state ? 'check' : 'dash'}`}`);
			line.id = `rb-parameter-language-${row.id}`; line.style.paddingLeft = `${(row.level - 1) * 20 + 6}px`; line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(row.level)); line.setAttribute('aria-label', row.name); line.setAttribute('aria-checked', state === undefined ? 'mixed' : String(state)); line.setAttribute('aria-selected', String(index === at)); if (canFold) line.setAttribute('aria-expanded', String(!closed.has(row.id)));
			arrow.addEventListener('click', event => { if (!canFold) return; event.stopPropagation(); at = index; fold(row, closed.has(row.id)); });
			check.addEventListener('click', event => { event.stopPropagation(); at = index; press(row); });
			line.addEventListener('click', () => { at = index; draw(); }); line.addEventListener('dblclick', () => press(row)); line.append(arrow, check, gitPart(document, 'span', '', row.name)); return line;
		}));
		tree.scrollTop = top; tree.setAttribute('aria-activedescendant', `rb-parameter-language-${rows[at].id}`); tree.children[at].scrollIntoView({ block: 'nearest' });
	};
	const close = () => { document.removeEventListener('pointerdown', outside, true); popup.remove(); link.setAttribute('aria-expanded', 'false'); if (link.isConnected) link.focus(); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	tree.addEventListener('keydown', event => {
		if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); close(); return; }
		const rows = shown(), row = rows[at], step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 15, PageUp: -15, Home: -rows.length, End: rows.length } as Record<string, number | undefined>)[event.key], canFold = row.id === 'languages' || row.id === 'sql';
		const run = step !== undefined ? () => { at = Math.max(0, Math.min(rows.length - 1, at + step)); draw(); } : event.key === ' ' ? () => press(row) : event.key === 'Enter' || event.key === 'Escape' ? close
			: event.key === 'ArrowRight' ? () => { if (canFold && closed.has(row.id)) fold(row, true); else if (canFold) { at++; draw(); } } : event.key === 'ArrowLeft' ? () => { if (canFold && !closed.has(row.id)) fold(row, false); else { at = Math.max(0, rows.findLastIndex((one, index) => index < at && one.level < row.level)); draw(); } } : undefined;
		if (run) { event.preventDefault(); event.stopPropagation(); run(); }
	});
	const height = Math.min(502, view.innerHeight - 16), isBelow = view.innerHeight - box.bottom - 10 >= height, top = isBelow ? box.bottom + 2 : Math.max(8, Math.min(box.top - height - 2, view.innerHeight - height - 8));
	popup.style.height = `${height}px`; popup.style.left = `${Math.max(8, Math.min(box.left, view.innerWidth - 247))}px`; popup.style.top = `${top}px`;
	// In the dialog, whose keys and focus do not reach beyond it.
	(link.closest('.rb-settings-backdrop') ?? document.body).append(popup); link.setAttribute('aria-expanded', 'true'); draw(); tree.focus(); document.addEventListener('pointerdown', outside, true); return close;
}

// ----- The list with its buttons
export interface UserParametersContext { value(): unknown; stage(next: unknown): void; usable: boolean }
/** `state.at` keeps the chosen row while the dialog draws its page anew. */
export function createUserParameters(document: Document, state: { at?: number }, ctx: UserParametersContext): HTMLElement {
	const page = gitPart(document, 'div', 'rb-parameter-page'), rows = readUserParameterPatterns(ctx.value()), text = (className: string, value: string) => gitPart(document, 'span', className, value); let closePopup: (() => void) | undefined;
	if (state.at !== undefined && !rows[state.at]) state.at = undefined;
	const staged = () => ctx.stage(writeUserParameterPatterns(rows)), focus = (selector: string) => page.querySelector<HTMLElement>(selector)?.focus();
	const choose = (at: number | undefined) => { state.at = at; render(); };
	const add = () => { rows.push({ pattern: '', scripts: false, literals: true }); state.at = rows.length - 1; render(); staged(); focus('.rb-parameter-pattern'); };
	const canRemove = () => state.at !== undefined && !standardUserParameter(rows[state.at]);
	const remove = () => { if (!canRemove()) return; rows.splice(state.at!, 1); state.at = rows.length ? Math.min(state.at!, rows.length - 1) : undefined; render(); staged(); focus('.rb-csv-list'); };
	const move = (by: 1 | -1) => { const { at } = state; if (at === undefined || !rows[at + by]) return; [rows[at], rows[at + by]] = [rows[at + by], rows[at]]; state.at = at + by; render(); staged(); focus('.rb-csv-list'); };
	const closed = (row: UserParameterPattern) => {
		const line = gitPart(document, 'div', 'rb-csv-list-row'), standard = standardUserParameter(row), name = gitPart(document, 'span', 'rb-parameter-name');
		if (standard) name.textContent = standard.example; else name.append(...userParameterParts(row.pattern).map(part => text(`rb-parameter-${part.kind}`, part.text)));
		if (!standard && userParameterProblem(row.pattern)) name.classList.add('rb-parameter-wrong');
		line.append(name, text('rb-parameter-hint', userParameterPlace(row))); if (row.languages) line.append(text('rb-parameter-hint', userParameterLanguages(row)));
		return line;
	};
	/** The chosen row: its expression, where it is used, and the languages. Of those that are there at first only the boxes are open. */
	const opened = (row: UserParameterPattern) => {
		const line = gitPart(document, 'div', 'rb-csv-list-row rb-parameter-fields'), top = gitPart(document, 'label', 'rb-parameter-line'), under = gitPart(document, 'div', 'rb-parameter-line'), input = gitPart(document, 'input', 'rb-parameter-pattern'), isFixed = !!standardUserParameter(row), link = gitPart(document, 'button', 'rb-parameter-link', userParameterLanguages(row));
		const check = () => { const problem = userParameterProblem(input.value); input.classList.toggle('rb-parameter-wrong', !!problem); if (problem) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); input.title = problem ?? (isFixed ? 'Predefined' : ''); };
		input.type = 'text'; input.value = row.pattern; input.maxLength = userParameterLimits.length; input.spellcheck = false; input.readOnly = isFixed; input.disabled = !ctx.usable; input.setAttribute('aria-label', 'Pattern:'); check();
		input.addEventListener('input', () => { row.pattern = input.value; check(); staged(); }); input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); focus('.rb-csv-list'); } }); top.append(text('', 'Pattern:'), input);
		for (const [label, key] of [['In scripts', 'scripts'], ['In literals', 'literals']] as const) {
			const cell = gitPart(document, 'label', 'rb-parameter-box'), box = gitPart(document, 'input'); box.type = 'checkbox'; box.checked = row[key]; box.disabled = !ctx.usable; box.setAttribute('aria-label', label);
			box.addEventListener('change', () => { row[key] = box.checked; staged(); }); cell.append(box, text('', label)); under.append(cell);
		}
		link.type = 'button'; link.disabled = isFixed || !ctx.usable; link.title = isFixed ? 'Predefined' : ''; link.setAttribute('aria-haspopup', 'tree'); link.setAttribute('aria-expanded', 'false'); link.setAttribute('aria-label', `Languages: ${link.textContent}`);
		link.addEventListener('click', () => { closePopup?.(); closePopup = showUserParameterLanguages(link, () => row.languages, languages => { if (languages) row.languages = languages; else delete row.languages; link.textContent = userParameterLanguages(row); link.setAttribute('aria-label', `Languages: ${link.textContent}`); staged(); }); });
		under.append(link); line.append(top, under); return line;
	};
	const render = () => {
		const { at } = state, box = gitPart(document, 'div', 'rb-csv-frame rb-parameter-frame'), bar = gitPart(document, 'div', 'rb-csv-band rb-parameter-tools'), list = gitPart(document, 'div', 'rb-csv-list'), top = page.querySelector('.rb-csv-list')?.scrollTop ?? 0; bar.setAttribute('role', 'toolbar');
		for (const [name, icon, run] of [['Add', 'add', rows.length < userParameterLimits.patterns ? add : undefined], ['Remove', 'remove', canRemove() ? remove : undefined], ['Up', 'arrow-up', at ? () => move(-1) : undefined], ['Down', 'arrow-down', at !== undefined && at < rows.length - 1 ? () => move(1) : undefined]] as const) {
			const tool = gitPart(document, 'button', `rb-csv-tool codicon codicon-${icon}`); tool.type = 'button'; tool.title = { Add: 'Add (Alt+Insert)', Remove: 'Remove (Alt+Delete)', Up: 'Up (Alt+Up)', Down: 'Down (Alt+Down)' }[name]; tool.setAttribute('aria-label', name); tool.disabled = !ctx.usable || !run; if (run) tool.addEventListener('click', run); bar.append(tool);
		}
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Parameter patterns:'); list.tabIndex = 0;
		rows.forEach((row, index) => {
			const line = index === at ? opened(row) : closed(row); line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(index === at)); if (index !== at) line.addEventListener('click', () => { choose(index); focus('.rb-csv-list'); }); list.append(line);
		});
		list.addEventListener('keydown', event => {
			const isInside = event.target !== list, by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0; if (event.ctrlKey || event.shiftKey || event.metaKey) return;
			const run = event.altKey ? ctx.usable && (by ? () => move(by) : event.key === 'Insert' ? add : event.key === 'Delete' ? remove : undefined)
				: !isInside && (by ? () => { const next = at === undefined ? by > 0 ? 0 : rows.length - 1 : at + by; if (rows[next]) { choose(next); focus('.rb-csv-list'); } } : (event.key === 'Enter' || event.key === 'F2') && at !== undefined ? () => focus('.rb-parameter-pattern') : undefined);
			if (run) { event.preventDefault(); event.stopPropagation(); run(); }
		});
		// The button that was pressed keeps the focus while the list is made anew.
		const pressed = page.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') : undefined; box.append(bar, list); page.replaceChildren(text('rb-parameter-label', 'Parameter patterns:'), box); list.scrollTop = top; page.querySelector('.rb-parameter-fields')?.scrollIntoView?.({ block: 'nearest' });
		if (pressed && document.activeElement === document.body) [...page.querySelectorAll<HTMLButtonElement>('button')].find(button => !button.disabled && button.getAttribute('aria-label') === pressed)?.focus();
	};
	render(); return page;
}
// END ROCKETBRAIN USER PARAMETERS
