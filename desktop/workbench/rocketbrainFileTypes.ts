import type { ICommandService } from '../../platform/commands/common/commands.js';

// BEGIN ROCKETBRAIN FILE TYPES UI
interface RocketbrainFileTypeEntry { pattern: string; mode: 'text' | 'ide' | 'external'; language?: string }

export function createFileTypesSettingsController(host: any, content: HTMLElement,
	commands: ICommandService, onChange: () => void, rerender: () => void) {
	let saved: RocketbrainFileTypeEntry[] | undefined;
	let draft: RocketbrainFileTypeEntry[] | undefined;
	let selected = -1;
	let loading = false;
	let attempted = false;
	let disposed = false;
	let generation = 0;
	let problem = '';
	const element = (tag: string, className: string): HTMLElement => host.element(tag, className);
	const clone = (value: RocketbrainFileTypeEntry[]) => value.map(row => ({ ...row }));
	const dirty = () => Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
	const load = () => {
		if (loading || draft || disposed) return;
		attempted = true;
		loading = true;
		const request = ++generation;
		void commands.executeCommand<{ entries: RocketbrainFileTypeEntry[] }>('rocketbrain.project.fileTypesState')
			.then(result => {
				if (disposed || request !== generation) return;
				if (!Array.isArray(result?.entries)) throw new Error('File type associations are unavailable.');
				saved = clone(result.entries); draft = clone(result.entries); problem = '';
			}).catch(error => { if (!disposed && request === generation) problem = String(error); })
			.finally(() => { if (!disposed && request === generation) { loading = false; rerender(); } });
	};
	const field = (label: string, control: HTMLElement) => {
		const wrapper = element('label', 'rb-file-types-field');
		const caption = element('span', 'rb-settings-label'); caption.textContent = label;
		control.setAttribute('aria-label', label);
		wrapper.append(caption, control); return wrapper;
	};
	const render = () => {
		content.replaceChildren();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › File Types';
		content.append(heading);
		if (!draft) {
			if (!attempted) load();
			const note = element('p', 'rb-settings-note');
			note.textContent = loading ? 'Loading file type associations…' : problem;
			content.append(note); return;
		}
		const note = element('p', 'rb-settings-note');
		note.textContent = 'Choose a file type and edit its file name patterns. Apply saves the changes.';
		content.append(note);
		const layout = element('div', 'rb-file-types-layout');
		const listSide = element('div', 'rb-file-types-list');
		const listLabel = element('label', 'rb-settings-label'); listLabel.textContent = 'Recognized File Types';
		const list = element('select', 'rb-clone-select rb-file-types-select') as HTMLSelectElement;
		list.size = Math.max(5, Math.min(14, draft.length + 1));
		for (const [index, row] of draft.entries()) {
			const option = element('option', '') as HTMLOptionElement;
			option.value = String(index); option.textContent = `${row.mode === 'ide' ? row.language : row.mode}  ·  ${row.pattern}`;
			list.append(option);
		}
		list.selectedIndex = selected >= 0 && selected < draft.length ? selected : -1;
		listSide.append(listLabel, list);
		const form = element('div', 'rb-file-types-form');
		const pattern = element('input', 'rb-settings-input') as HTMLInputElement;
		pattern.type = 'text'; pattern.maxLength = 255; pattern.placeholder = '*.extension or file.extension';
		const mode = element('select', 'rb-clone-select') as HTMLSelectElement;
		for (const [value, label] of [
			['ide', 'Open matching files in Rocketbrain'],
			['text', 'Open as text and detect supported content'],
			['external', 'Open in associated application']
		]) {
			const option = element('option', '') as HTMLOptionElement; option.value = value; option.textContent = label;
			mode.append(option);
		}
		const language = element('input', 'rb-settings-input') as HTMLInputElement;
		language.type = 'text'; language.placeholder = 'Installed file type ID'; language.maxLength = 64;
		const chosen = draft[selected];
		pattern.value = chosen?.pattern || ''; mode.value = chosen?.mode || 'ide';
		language.value = chosen?.language || 'plaintext'; language.disabled = mode.value !== 'ide';
		mode.addEventListener('change', () => { language.disabled = mode.value !== 'ide'; });
		list.addEventListener('change', () => {
			selected = Number(list.value);
			const row = draft![selected];
			pattern.value = row?.pattern || ''; mode.value = row?.mode || 'ide';
			language.value = row?.language || 'plaintext'; language.disabled = mode.value !== 'ide';
		});
		const actions = element('div', 'rb-file-types-actions');
		const button = (label: string, action: () => void) => {
			const control = element('button', 'rb-clone-button') as HTMLButtonElement;
			control.type = 'button'; control.textContent = label; control.addEventListener('click', action);
			actions.append(control); return control;
		};
		const status = element('p', 'rb-settings-note'); status.setAttribute('role', 'status'); status.textContent = problem;
		const validate = (): RocketbrainFileTypeEntry | undefined => {
			const name = pattern.value.trim();
			if (!name || name.length > 255 || /[\\/\x00-\x1f]/u.test(name) ||
				(name.startsWith('*.') ? !/^\*\.[^*?\[\]{}]+$/u.test(name) : /[*?\[\]{}]/u.test(name))) {
				problem = 'Enter a file name or pattern such as *.extension.'; status.textContent = problem; return;
			}
			if (mode.value === 'ide' && !/^[a-z][a-z0-9_-]{0,63}$/iu.test(language.value.trim())) {
				problem = 'Enter a recognized editor file type.'; status.textContent = problem; return;
			}
			return { pattern: name, mode: mode.value as RocketbrainFileTypeEntry['mode'],
				...(mode.value === 'ide' ? { language: language.value.trim() } : {}) };
		};
		button('Add', () => {
			const row = validate(); if (!row || !draft) return;
			if (draft.length >= 100 || draft.some(item => item.pattern.toLowerCase() === row.pattern.toLowerCase())) {
				problem = 'This file name pattern already exists or the list is full.'; status.textContent = problem; return;
			}
			draft.push(row); selected = draft.length - 1; problem = ''; onChange(); render();
		});
		const edit = button('Edit', () => {
			const row = validate(); if (!row || !draft || selected < 0 || selected >= draft.length) return;
			if (draft.some((item, index) => index !== selected && item.pattern.toLowerCase() === row.pattern.toLowerCase())) {
				problem = 'This file name pattern already exists.'; status.textContent = problem; return;
			}
			draft[selected] = row; problem = ''; onChange(); render();
		});
		const remove = button('Remove', () => {
			if (!draft || selected < 0 || selected >= draft.length) return;
			draft.splice(selected, 1); selected = Math.min(selected, draft.length - 1);
			problem = ''; onChange(); render();
		});
		edit.disabled = selected < 0; remove.disabled = selected < 0;
		form.append(field('File name pattern', pattern), field('Open matching files', mode),
			field('File type', language), actions, status);
		layout.append(listSide, form); content.append(layout);
	};
	const apply = async () => {
		if (!dirty() || !draft || !saved) return false;
		const result = await commands.executeCommand<{ status: string; entries: RocketbrainFileTypeEntry[] }>(
			'rocketbrain.project.fileTypesReplace', { expected: saved, entries: draft });
		if (result?.status !== 'saved' || !Array.isArray(result.entries)) {
			throw new Error('File type associations were not saved.');
		}
		saved = clone(result.entries); draft = clone(result.entries); problem = ''; onChange();
		return true;
	};
	const revert = () => { if (saved) draft = clone(saved); selected = -1; problem = ''; };
	return { get dirty() { return dirty(); }, render, apply, revert,
		dispose() { disposed = true; generation++; saved = undefined; draft = undefined; } };
}
// END ROCKETBRAIN FILE TYPES UI
