import { inspectionSeverities } from './rocketbrainInspectionsPage.js';
import type { RecordedMenuEntry } from './rocketbrainTitlebarMenu.js';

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
// message part is rocketbrain.vcs.commit.* and acts in the Commit tool window (docs/desktop-05010-git-and-execute.md). The checks have
// no Rocketbrain behavior yet and keep the recorded values, off.
export type CommitInspection = 'blank' | 'body' | 'subject';
interface CommitPageContext {
	content: HTMLElement; java: boolean;
	value(key: string): unknown; stage(key: string, value: unknown): void;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
}
export const commitKeys = { clear: 'rocketbrain.vcs.commit.clearMessage', blank: 'rocketbrain.vcs.commit.blankLine', show: 'rocketbrain.vcs.commit.showMargin', wrap: 'rocketbrain.vcs.commit.wrap', severity: 'rocketbrain.vcs.commit.severity', check: 'git.inputValidation', body: 'git.inputValidationLength', subject: 'git.inputValidationSubjectLength' };
// A right margin as typed: whole numbers from 1, anything else is not staged.
export function marginValue(text: string): number | undefined {
	const value = /^\s*(\d{1,4})\s*$/.exec(text)?.[1];
	return value !== undefined && Number(value) > 0 ? Number(value) : undefined;
}

export function createCommitPage(host: any, ctx: CommitPageContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let selected: CommitInspection = 'blank';
	const page = { controls: new Map<string, HTMLElement>(), render: () => render(), reset: () => { selected = 'blank'; } };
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
		const rows: HTMLElement[] = [];
		const add = (name: string, checked: boolean, className: string, after?: string) => {
			const row = check(name, checked, `rb-commit-check ${className}`).label;
			rows.push(row);
			if (after) { const next = link(after); next.classList.add(`${className}-link`); rows.push(next); }
		};
		const names = ctx.java ? ['Reformat code', 'Rearrange code', 'Optimize imports', 'Cleanup', 'Check malicious dependencies', 'Update copyright']
			: ['Reformat code', 'Cleanup'];
		names.forEach((name, index) => add(name, false, `rb-commit-check-${index + 1}`, name === 'Cleanup' ? 'Choose profile' : undefined));
		const advanced = heading('Advanced Commit Checks', 'rb-commit-advanced');
		const extra: HTMLElement[] = [];
		const more = (name: string, checked: boolean, className: string, after: string) => {
			extra.push(check(name, checked, `rb-commit-check ${className}`).label);
			const next = link(after); next.classList.add(`${className}-link`); extra.push(next);
		};
		more('Analyze code', true, 'rb-commit-analyze', 'Choose profile');
		more('Check TODO', true, 'rb-commit-todo', 'Configure');
		more('Run Configuration', false, 'rb-commit-run', 'Choose configuration');
		const line = element('div', 'rb-commit-line');
		const after = check('Run advanced checks after a commit is done', true, 'rb-commit-check rb-commit-after').label;
		const comment = element('div', 'rb-commit-comment'); comment.textContent = 'A check that fails here does not stop the commit';
		root.append(caption, list, options, checks, ...rows, advanced, ...extra, line, after, comment);
		content.append(title, root);
	};
	return page;
}
// END ROCKETBRAIN COMMIT PAGE
