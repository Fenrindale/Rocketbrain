import { dependencyGroup, dependencyList, dependencyMore } from './rocketbrainDependencyWindow.js';
import type { DependencyScope } from './rocketbrainDependencyWindow.js';
import { findMasks } from './rocketbrainFindWindow.js';
import { gitBrowse, gitButton, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { inspectionOptionRows } from './rocketbrainInspectionOptions.js';
import type { InspectionPanel, InspectionValues } from './rocketbrainInspectionOptions.js';
import { inspectionFound } from './rocketbrainInspectionsPage.js';

// BEGIN ROCKETBRAIN INSPECTION RUNS
// What is asked before code is inspected, as IntelliJ IDEA 2026.3 asks it (docs/desktop-03330-inspect-code.md): the scope of Inspect Code…
// and Code Cleanup…, the name for Run Inspection by Name… with its options, and the folder for an export. The texts are our own.

// kind: "one" runs a single inspection by name, "again" runs it from the results of another run.
export interface InspectedAsked {
	kind: 'inspect' | 'cleanup' | 'one' | 'again'; project: string; module?: string; place?: DependencyScope & { label: string }; changes?: boolean; scopes?: { id: string; label: string; off?: boolean }[];
	profiles: { key: string; name: string; project: boolean }[]; profile: string; inspection?: { id: string; name: string }; options?: InspectionPanel & { values: InspectionValues }; before?: InspectedChoice; isDatabase?: boolean;
}
export interface InspectedChoice { scope: DependencyScope; tests: boolean; profile: string; mask?: string; options?: InspectionValues; configure?: boolean }
export interface InspectedName { id: string; name: string; group: string; language: string; help?: string }

/** What the rows of a scope are made of: the project, the module and the place the command was used at, and the scopes with a name. */
export interface ScopeAsked { project: string; module?: string; place?: DependencyScope & { label: string }; changes?: boolean; scopes?: { id: string; label: string; off?: boolean }[]; scope?: DependencyScope }
/** The rows that choose a scope: `rows` stand below each other, `focus` is the one that is on first. usual: the place in front is it. */
export function scopeChoices(document: Document, name: string, asked: ScopeAsked, usual: boolean, editScopes: () => void) {
	const { module, place, scope: before } = asked, scopes = asked.scopes ?? [{ id: 'project', label: 'Project Files' }];
	const choices: { row: HTMLElement; input: HTMLInputElement; scope: () => DependencyScope }[] = [], add = (text: string, scope: () => DependencyScope) => { const made = { ...gitChoice(document, 'radio', text, false, name), scope }; choices.push(made); return made; };
	add('Whole project', () => ({ kind: 'project' })); if (module !== undefined) add(`Module '${module}'`, () => ({ kind: 'module', name: module })); if (asked.changes) add('Uncommitted files', () => ({ kind: 'changes' }));
	if (place) add(`${place.kind === 'file' ? 'File' : 'Directory'} '${place.label}'`, () => place);
	const list = dependencyList(document, 'Custom scope', scopes, before?.kind === 'scope' ? before.id : 'all'), more = dependencyMore(document, 'Edit Scopes', editScopes), custom = add('Custom scope:', () => ({ kind: 'scope', id: list.value, label: list.selectedOptions[0]?.textContent ?? '' }));
	const first = before && choices.find(item => item === custom ? before.kind === 'scope' : sameScope(item.scope(), before)) || (usual && place ? choices.at(-2)! : choices[0]), line = gitPart(document, 'div', 'rb-mk-line'); first.input.checked = true; line.append(custom.row, list, more);
	const ready = () => { list.disabled = more.disabled = !custom.input.checked; }; for (const { input } of choices) input.addEventListener('change', ready); ready();
	return { rows: [...choices.slice(0, -1).map(item => item.row), line], focus: first.input, scope: () => choices.find(item => item.input.checked)!.scope() };
}
const sameScope = (a: DependencyScope, b: DependencyScope) => a.kind === b.kind && (a as { id?: string }).id === (b as { id?: string }).id;
/** Asks what to inspect. configure: the answer wants the profiles to be changed first. settings shows a page of the settings instead of the window. */
export function showInspectionScope(host: GitDialogHost, asked: InspectedAsked, settings: (page: string) => void): Promise<InspectedChoice | undefined> {
	const document = host.root.ownerDocument, { kind, before } = asked, isOne = kind === 'one';
	const title = isOne ? `Run '${asked.inspection?.name ?? ''}'` : kind === 'cleanup' ? 'Specify Code Cleanup Scope' : 'Specify Inspection Scope', caption = kind === 'cleanup' ? 'Code Cleanup Scope' : 'Inspection Scope';
	return gitDialog<InspectedChoice>(host, { title, width: 513, ok: isOne ? 'OK' : 'Analyze', help: kind === 'inspect' || kind === 'cleanup' }, (body, frame) => {
		const leave = (page: string) => { frame.finish(); settings(page); };
		// The place in front is the usual choice, except where one inspection goes over other code than the one it was chosen at.
		const { rows, focus, scope } = scopeChoices(document, 'rb-inspection-scope', { ...asked, scope: before?.scope }, kind !== 'again', () => leave('Appearance & Behavior > Scopes'));
		const tests = gitChoice(document, 'checkbox', 'Include test sources', before?.tests ?? true), inner = gitChoice(document, 'checkbox', 'Inspect injected code', false), boxes = gitPart(document, 'div', 'rb-ir-boxes');
		// Code inside of strings isn't inspected yet. A project of Database mode has no sources for tests.
		inner.input.disabled = true; boxes.append(...asked.isDatabase ? [] : [tests.row], ...kind === 'again' ? [] : [inner.row]); body.classList.add('rb-dv-ask'); body.append(dependencyGroup(document, caption, ...rows, ...boxes.childElementCount ? [boxes] : []));
		const read = (more: Partial<InspectedChoice> = {}): InspectedChoice => ({ scope: scope(), tests: tests.input.checked, profile: asked.profile, ...more });
		if (isOne) {
			const usual = findMasks[asked.isDatabase ? 'database' : 'java'], masked = gitChoice(document, 'checkbox', 'File mask(s):', before?.mask !== undefined), mask = gitInput(document, before?.mask ?? usual[0], 'File masks'), masks = gitButton(document, 'chevron-down', 'Known File Masks', button => { const at = button.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'File masks', usual.map(text => ({ title: text, run: () => { mask.value = text; } }))); }), row = gitPart(document, 'div', 'rb-mk-line rb-ir-mask'), masking = () => { mask.disabled = masks.disabled = !masked.input.checked; };
			row.append(masked.row, mask, masks); masked.input.addEventListener('change', () => { masking(); if (masked.input.checked) mask.focus(); }); masking(); body.append(dependencyGroup(document, 'File Name Filter', row));
			let options = before?.options ?? asked.options?.values; if (asked.options) { const box = gitPart(document, 'div', 'rb-ir-options'); box.append(...inspectionOptionRows(document, asked.options, options ?? {}, { enabled: true, change: next => { options = next; }, openPage: leave })); body.append(dependencyGroup(document, 'Inspection Options', box)); }
			return { focus, read: () => read({ ...masked.input.checked && mask.value.trim() ? { mask: mask.value.trim() } : {}, ...options ? { options } : {} }) };
		}
		if (kind === 'again') return { focus, read: () => read() };
		const profiles = dependencyList(document, 'Inspection profile', asked.profiles.map(({ key, name, project }) => ({ id: key, label: `${name}\u00a0\u00a0${project ? 'Project' : 'IDE'}` })), before?.profile ?? asked.profile), configure = gitPart(document, 'button', 'rb-ir-link', 'Configure…'), below = gitPart(document, 'div', 'rb-mk-line rb-ir-profile');
		const whole = () => read({ profile: profiles.value }); configure.type = 'button'; configure.addEventListener('click', () => frame.finish({ ...whole(), configure: true })); below.append(gitPart(document, 'span', 'rb-gitd-label', 'Inspection profile:'), profiles, configure); body.append(below);
		return { focus, read: whole };
	});
}

/** The inspections a text finds: first the names that begin with it, then those with a word that does, then the others. */
export function inspectedNames(rows: readonly InspectedName[], text: string): InspectedName[] {
	const words = text.trim().toLowerCase().split(/\s+/u).filter(Boolean); if (!words.length) return [];
	const rank = ({ name }: InspectedName) => { const own = name.toLowerCase(); return own.startsWith(words.join(' ')) ? 0 : own.split(/[^\p{L}\p{N}]+/u).some(word => word.startsWith(words[0])) ? 1 : 2; };
	return rows.filter(row => words.every(word => row.name.toLowerCase().includes(word))).map(row => ({ row, rank: rank(row) })).sort((a, b) => a.rank - b.rank || a.row.name.localeCompare(b.row.name)).map(item => item.row);
}
/** The small window of Run Inspection by Name…. Answers the id of the chosen inspection. */
export function showInspectionNames(host: GitDialogHost, rows: readonly InspectedName[]): Promise<string | undefined> {
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, cover = gitPart(document, 'div', 'rb-ir-cover'), box = gitPart(document, 'div', 'rb-ir-names'), field = gitInput(document, '', 'Enter inspection name'), list = gitPart(document, 'div', 'rb-ir-list');
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Run Inspection by Name'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Inspections'); list.hidden = true; field.placeholder = '';
	box.append(gitPart(document, 'div', 'rb-ir-names-title', 'Enter inspection name:'), field); cover.append(box, list); let found: InspectedName[] = [], at = 0;
	return new Promise(resolve => {
		let done = false; const outer = host.closeDialog, finish = (id?: string) => { if (done) return; done = true; if (host.closeDialog === close) host.closeDialog = outer; cover.remove(); previous?.focus?.(); resolve(id); }, close = () => finish(), take = (row?: InspectedName) => { if (row?.help !== undefined) finish(row.id); };
		const mark = () => { [...list.children].forEach((row, index) => row.setAttribute('aria-selected', String(index === at))); list.children[at]?.scrollIntoView({ block: 'nearest' }); };
		const draw = () => {
			found = inspectedNames(rows, field.value).slice(0, 200); at = Math.max(0, found.findIndex(row => row.help)); list.hidden = !field.value.trim(); const words = field.value.trim().split(/\s+/u);
			list.replaceChildren(...found.length ? found.map(row => {
				const line = gitPart(document, 'div', `rb-ir-name${row.help === undefined ? ' rb-ir-off' : ''}`), name = gitPart(document, 'span', 'rb-ir-name-text'), parts = row.group.split(' > '); line.setAttribute('role', 'option'); if (row.help === undefined) { line.setAttribute('aria-disabled', 'true'); line.title = 'Rocketbrain has no check for this inspection yet.'; }
				name.append(...inspectionFound(row.name, words).map(([text, isFound]) => gitPart(document, 'span', isFound ? 'rb-ir-found' : '', text))); line.append(name, gitPart(document, 'span', 'rb-ir-name-group', parts.length > 2 ? `${parts[0]} | … | ${parts.at(-1)}` : parts.join(' | ')));
				line.addEventListener('mousedown', event => { event.preventDefault(); at = found.indexOf(row); mark(); take(row); }); return line;
			}) : [gitPart(document, 'div', 'rb-gitw-empty', 'Nothing found')]); mark();
		};
		field.addEventListener('input', draw); cover.addEventListener('mousedown', event => { if (event.target === cover) close(); });
		box.addEventListener('keydown', event => {
			const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 } as Record<string, number>)[event.key];
			if (step && found.length) { at = Math.abs(step) === 1 ? (at + step + found.length) % found.length : Math.max(0, Math.min(found.length - 1, at + step)); mark(); } else if (event.key === 'Enter') take(found[at]); else if (event.key === 'Escape') close(); else { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		host.closeDialog = close; host.root.append(cover); field.focus();
	});
}

/** Where the results are saved. */
export function showInspectionExport(host: GitDialogHost, asked: { format: string; title: string; folder: string }, browse: (folder: string) => Promise<string | undefined>): Promise<{ folder: string; open?: boolean } | undefined> {
	const document = host.root.ownerDocument, isPage = asked.format === 'html';
	return gitDialog(host, { title: 'Inspection Results Export', width: isPage ? 541 : 537, ok: 'Save' }, (body, frame) => {
		const folder = gitInput(document, asked.folder, 'Output directory'), open = gitChoice(document, 'checkbox', 'Open generated HTML in browser', false), ready = () => { frame.accept.disabled = !folder.value.trim(); }; folder.addEventListener('input', ready); ready();
		body.classList.add('rb-dv-ask'); body.append(gitPart(document, 'div', 'rb-ir-export', asked.title), gitPart(document, 'label', 'rb-gitd-label', 'Output directory:'), gitBrowse(document, folder, browse, ready), ...isPage ? [open.row] : []);
		return { focus: frame.accept, read: () => ({ folder: folder.value.trim(), ...isPage && open.input.checked ? { open: true } : {} }) };
	});
}
// END ROCKETBRAIN INSPECTION RUNS
