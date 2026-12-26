import { inspectionSeverities } from './rocketbrainInspectionsPage.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN COMMIT PAGE
// Version Control > Commit as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-commit-0266.png and .json,
// orig-dg/settings-vcs-commit-0266.png and .json, the options of Limit body line and Limit subject line in
// orig-dg/settings-vcs-commit-body-0266.png and -subject-0266.png with their .json). From the top: Clear initial commit message;
// the commit message inspections, a list of three with a box on each row and the options of the selected one at its right
// (off until its box is on); Commit Checks (six rows in IntelliJ IDEA, two in DataGrip); Advanced Commit Checks with a line
// before the last row and a comment under it.
// The two limits are the Git commit message checks of the Source Control input: Limit body line turns them on
// (git.inputValidation) with its right margin as the line limit (git.inputValidationLength); Limit subject line gives the first
// line a limit of its own (git.inputValidationSubjectLength), and without it the first line follows the body limit. The rest of the
// message part is rocketbrain.vcs.commit.* and acts in the Commit tool window (docs/desktop-04990-git-and-execute.md), and so do the
// checks (src/vcs/commit-checks-vscode.js). Check malicious dependencies, Update copyright and Run Configuration have no Rocketbrain
// behavior yet and keep the recorded values, off.
export type CommitInspection = 'blank' | 'body' | 'subject';
interface CommitPageContext {
	content: HTMLElement; java: boolean;
	value(key: string): unknown; stage(key: string, value: unknown): void;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	// What the links of Cleanup, Analyze code and Check TODO choose from.
	choices(): Promise<CommitChoices>;
}
interface CommitChoices { profiles: { key: string; name: string; current: boolean }[]; filters: string[] }
export const commitKeys = { clear: 'rocketbrain.vcs.commit.clearMessage', blank: 'rocketbrain.vcs.commit.blankLine', show: 'rocketbrain.vcs.commit.showMargin', wrap: 'rocketbrain.vcs.commit.wrap', severity: 'rocketbrain.vcs.commit.severity', reformat: 'rocketbrain.vcs.commit.reformat', rearrange: 'rocketbrain.vcs.commit.rearrange', imports: 'rocketbrain.vcs.commit.optimizeImports', cleanup: 'rocketbrain.vcs.commit.cleanup', cleanupProfile: 'rocketbrain.vcs.commit.cleanupProfile',
	analyze: 'rocketbrain.vcs.commit.analyze', analyzeProfile: 'rocketbrain.vcs.commit.analyzeProfile', todo: 'rocketbrain.vcs.commit.todo', todoFilter: 'rocketbrain.vcs.commit.todoFilter', after: 'rocketbrain.vcs.commit.afterCommit', check: 'git.inputValidation', body: 'git.inputValidationLength', subject: 'git.inputValidationSubjectLength' };
// A right margin as typed: whole numbers from 1, anything else is not staged.
export function marginValue(text: string): number | undefined {
	const value = /^\s*(\d{1,4})\s*$/.exec(text)?.[1];
	return value !== undefined && Number(value) > 0 ? Number(value) : undefined;
}

export function createCommitPage(host: any, ctx: CommitPageContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let selected: CommitInspection = 'blank', choices: Promise<CommitChoices> | undefined;
	const page = { controls: new Map<string, HTMLElement>(), render: () => render(), reset: () => { selected = 'blank'; choices = undefined; } };
	const on = (inspection: CommitInspection) => inspection === 'body' ? ctx.value(commitKeys.check) === true
		: inspection === 'subject' ? typeof ctx.value(commitKeys.subject) === 'number' : ctx.value(commitKeys.blank) === true;
	// The severity of each inspection, by its name in the profiles of the inspections; only what differs from Warning is kept.
	const severities = () => { const kept = ctx.value(commitKeys.severity); return kept && typeof kept === 'object' ? kept as Partial<Record<CommitInspection, string>> : {}; };
	const severityOf = (inspection: CommitInspection) => inspectionSeverities.find(([level]) => level && level === severities()[inspection])?.[0] ?? 'WARNING';
	const margin = (inspection: CommitInspection) => {
		const value = ctx.value(inspection === 'subject' ? commitKeys.subject : commitKeys.body);
		return typeof value === 'number' ? value : Number(ctx.value(commitKeys.body) ?? 72) || 72;
	};
	const toggle = (inspection: CommitInspection, checked: boolean) => {
		if (inspection === 'body') ctx.stage(commitKeys.check, checked);
		else if (inspection === 'subject') ctx.stage(commitKeys.subject, checked ? margin('subject') : null);
		else ctx.stage(commitKeys.blank, checked);
		render();
	};
	const check = (name: string, checked: boolean, className = 'rb-commit-check') => {
		const label = element('label', className);
		const box = element('input', ''); box.type = 'checkbox'; box.checked = checked; box.disabled = true;
		const text = element('span', ''); text.textContent = name;
		label.append(box, text);
		return { label, box };
	};
	// A box that is a setting.
	const set = (name: string, key: string, className: string, usable = true) => {
		const made = check(name, ctx.value(key) === true, className); made.box.disabled = !usable; made.box.addEventListener('change', () => ctx.stage(key, made.box.checked)); page.controls.set(key, made.box);
		return made.label;
	};
	const link = (name: string) => {
		const button = element('button', 'rb-settings-link rb-commit-link'); button.type = 'button'; button.textContent = name; button.disabled = true;
		return button;
	};
	// The link behind a box chooses a profile or a filter; the box says which one it is, and the link stands behind these words.
	const choose = (button: HTMLButtonElement, label: HTMLElement, key: string, words: (chosen: string) => string) => {
		const rows = async () => { const { profiles, filters } = await (choices ??= ctx.choices()); return key === commitKeys.todoFilter ? [{ key: '', title: 'Show All' }, ...filters.map(filter => ({ key: filter, title: filter }))] : profiles.map(profile => ({ key: profile.current ? '' : profile.key, title: profile.name })); };
		const now = () => String(ctx.value(key) ?? ''), failed = () => { choices = undefined; };
		button.disabled = false; page.controls.set(key, button);
		if (now()) void rows().then(list => {
			const chosen = list.find(row => row.key === now()); if (!chosen) return;
			label.children[1].textContent = words(chosen.title); if (label.offsetWidth) button.style.left = `${label.offsetLeft + label.offsetWidth + 9}px`;
		}, failed);
		button.addEventListener('click', () => void rows().then(list => {
			const box = button.getBoundingClientRect(), chosen = list.some(row => row.key === now()) ? now() : '';
			ctx.menu({ x: box.left, y: box.bottom + 2 }, button.textContent!, list.map(row => ({ title: row.title, checked: row.key === chosen, run: () => { ctx.stage(key, row.key); render(); } })));
		}, failed));
	};
	const heading = (name: string, className: string) => {
		const row = element('div', `rb-commit-heading ${className}`);
		const text = element('span', ''); text.textContent = name;
		row.append(text, element('span', 'rb-commit-heading-line'));
		return row;
	};
	const inspections: readonly [CommitInspection, string][] = [
		['blank', 'Blank line between subject and body'], ['body', 'Limit body line'], ['subject', 'Limit subject line']];
	const render = () => {
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const title = element('h3', 'rb-settings-heading'); title.textContent = 'Version Control › Commit';
		const root = element('div', `rb-commit-page ${ctx.java ? 'rb-commit-java' : 'rb-commit-datagrip'}`);
		root.append(set('Clear initial commit message', commitKeys.clear, 'rb-commit-check rb-commit-clear'));
		const caption = element('div', 'rb-commit-caption'); caption.textContent = 'Commit message inspections:';
		const list = element('div', 'rb-commit-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Commit message inspections');
		list.tabIndex = 0;
		for (const [id, name] of inspections) {
			const row = element('div', 'rb-commit-row'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(id === selected));
			const text = element('span', 'rb-commit-row-name'); text.textContent = name;
			const box = element('input', 'rb-commit-row-box'); box.type = 'checkbox'; box.checked = on(id);
			box.setAttribute('aria-label', name);
			box.addEventListener('change', () => { selected = id; toggle(id, box.checked); });
			row.addEventListener('mousedown', event => {
				if (event.target === box || selected === id) return;
				selected = id; render(); (ctx.content.querySelector('.rb-commit-list') as HTMLElement | null)?.focus();
			});
			row.append(text, box);
			list.append(row);
			page.controls.set(id === 'body' ? commitKeys.check : id === 'subject' ? commitKeys.subject : commitKeys.blank, box);
		}
		list.addEventListener('keydown', event => {
			const index = inspections.findIndex(([id]) => id === selected);
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				selected = inspections[Math.max(0, Math.min(inspections.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))][0];
				render(); (ctx.content.querySelector('.rb-commit-list') as HTMLElement | null)?.focus();
			} else if (event.key === ' ') {
				event.preventDefault(); toggle(selected, !on(selected)); (ctx.content.querySelector('.rb-commit-list') as HTMLElement | null)?.focus();
			}
		});
		// The options of the selected inspection, off until its box is on.
		const options = element('div', `rb-commit-options rb-commit-options-${selected}`);
		const active = on(selected);
		const severity = element('span', 'rb-commit-option-name rb-commit-severity-name'); severity.textContent = 'Severity:';
		const level = element('button', 'rb-commit-severity'); level.type = 'button'; level.textContent = inspectionSeverities.find(([name]) => name === severityOf(selected))![1]; level.disabled = !active; level.setAttribute('aria-label', 'Severity:'); level.setAttribute('aria-haspopup', 'listbox');
		level.addEventListener('click', () => {
			const box = level.getBoundingClientRect(), { [selected]: _, ...others } = severities(), choose = (name: string) => { ctx.stage(commitKeys.severity, name === 'WARNING' ? others : { ...others, [selected]: name }); render(); };
			ctx.menu({ x: box.left, y: box.bottom + 2 }, 'Severity', inspectionSeverities.map(([name, title]) => ({ title, checked: !!name && name === severityOf(selected), ...name && { run: () => choose(name) } })));
		});
		options.append(severity, level);
		if (selected !== 'blank') {
			const name = element('label', 'rb-commit-option-name rb-commit-margin-name'); name.textContent = 'Right margin:';
			const field = element('input', 'rb-settings-input rb-commit-margin'); field.type = 'number'; field.min = '1';
			field.value = String(margin(selected)); field.disabled = !active; field.setAttribute('aria-label', 'Right margin:');
			const key = selected === 'subject' ? commitKeys.subject : commitKeys.body;
			field.addEventListener('input', () => {
				const value = marginValue(field.value);
				field.classList.toggle('rb-settings-invalid', value === undefined);
				if (value !== undefined) ctx.stage(key, value);
			});
			options.append(name, field);
			page.controls.set(key, field);
			if (selected === 'body') {
				options.append(set('Show right margin', commitKeys.show, 'rb-commit-check rb-commit-show', active), set('Wrap when typing reaches right margin', commitKeys.wrap, 'rb-commit-check rb-commit-wrap', active));
			}
		}
		for (const item of Array.from(options.children)) if (!active) item.classList.add('rb-commit-off');
		const checks = heading('Commit Checks', 'rb-commit-checks');
		// The links look for their place once the page stands.
		const rows: HTMLElement[] = [], choosing: (() => void)[] = [];
		const add = (name: string, className: string, key?: string) => {
			const row = key ? set(name, key, `rb-commit-check ${className}`) : check(name, false, `rb-commit-check ${className}`).label;
			rows.push(row);
			if (key === commitKeys.cleanup) { const next = link('Choose profile'); next.classList.add(`${className}-link`); rows.push(next); choosing.push(() => choose(next, row, commitKeys.cleanupProfile, chosen => `Cleanup with '${chosen}' profile`)); }
		};
		const names: [string, string?][] = ctx.java ? [['Reformat code', commitKeys.reformat], ['Rearrange code', commitKeys.rearrange], ['Optimize imports', commitKeys.imports], ['Cleanup', commitKeys.cleanup], ['Check malicious dependencies'], ['Update copyright']]
			: [['Reformat code', commitKeys.reformat], ['Cleanup', commitKeys.cleanup]];
		names.forEach(([name, key], index) => add(name, `rb-commit-check-${index + 1}`, key));
		const advanced = heading('Advanced Commit Checks', 'rb-commit-advanced');
		const extra: HTMLElement[] = [];
		const more = (name: string, className: string, after: string, key?: string, choice?: string, words: (chosen: string) => string = () => name) => {
			const row = key ? set(name, key, `rb-commit-check ${className}`) : check(name, false, `rb-commit-check ${className}`).label;
			const next = link(after); next.classList.add(`${className}-link`); extra.push(row, next); if (choice) choosing.push(() => choose(next, row, choice, words));
		};
		more('Analyze code', 'rb-commit-analyze', 'Choose profile', commitKeys.analyze, commitKeys.analyzeProfile, chosen => `Analyze code with '${chosen}' profile`);
		more('Check TODO', 'rb-commit-todo', 'Configure', commitKeys.todo, commitKeys.todoFilter, chosen => `Check TODO (${chosen})`);
		more('Run Configuration', 'rb-commit-run', 'Choose configuration');
		const line = element('div', 'rb-commit-line');
		const after = set('Run advanced checks after a commit is done', commitKeys.after, 'rb-commit-check rb-commit-after');
		const comment = element('div', 'rb-commit-comment'); comment.textContent = 'A check that fails here does not stop the commit';
		root.append(caption, list, options, checks, ...rows, advanced, ...extra, line, after, comment);
		content.append(title, root); for (const work of choosing) work();
	};
	return page;
}
// END ROCKETBRAIN COMMIT PAGE
