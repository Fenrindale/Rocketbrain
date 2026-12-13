// BEGIN ROCKETBRAIN TEMPLATE FIELD
// A Settings text field that holds a template, as recorded in DataGrip 2026.3 Database > Query Files and Consoles
// (orig-dg/settings-query-files-0258.png and .json; -chip-0258 and -chips-0258 after pressing the word buttons, -reset-0258 after
// Reset). A Reset link follows the value, buttons under it put their word in at the caret, and a preview shows what the template
// gives. The preview's sample values are Rocketbrain's own. The extension sends the editor tab names that the template gives to
// query consoles and query files, and the workbench checks them here before the editor label service shows them.

export interface TemplateFieldHost { element(tag: string, className: string): HTMLElement }
export interface TemplateFieldSpec { label: string; reset?: string; variables?: readonly string[]; help?: string }

const tabNameSample: Record<string, string> = { NAME: 'query.sql', DATASOURCE: 'MySQL', SEARCH_PATH: 'inventory',
	DATABASE: 'inventory', SCHEMA: 'inventory' };

export function editorTabNamePreview(template: string): string {
	return template.replace(/\$(NAME|DATASOURCE|SEARCH_PATH|DATABASE|SCHEMA)\$/g, (_, name: string) => tabNameSample[name]);
}

// [resource, name] pairs from the extension, or undefined when the list is not one: at most 512 names of one line each.
export function editorTabNameEntries(payload: unknown): [string, string][] | undefined {
	if (!Array.isArray(payload) || payload.length > 512) return undefined;
	const names: [string, string][] = [];
	for (const entry of payload) {
		if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || entry[0].length > 8192 ||
			typeof entry[1] !== 'string' || !entry[1].trim() || entry[1].length > 512 || /[\r\n]/.test(entry[1])) return undefined;
		names.push([entry[0], entry[1]]);
	}
	return names;
}

// The editor tab name the template gives, beside a data source icon (Preview: query.sql [MySQL]).
export function createTemplatePreview(host: TemplateFieldHost, template: string) {
	const chip = host.element('span', 'rb-settings-preview'); chip.setAttribute('role', 'status');
	const name = host.element('span', '');
	chip.append(host.element('span', 'codicon codicon-database'), name);
	const show = (value: string) => { name.textContent = editorTabNamePreview(value); };
	show(template);
	return { chip, show };
}

// Reset puts the original value back; each button under the value puts its word in at the caret. put sets the value, stages it
// and, given a caret, moves the caret there.
export function createTemplateFieldParts(host: TemplateFieldHost, field: TemplateFieldSpec, control: HTMLInputElement,
	put: (value: string, caret?: number) => void) {
	let reset: HTMLElement | undefined, variables: HTMLElement | undefined;
	if (field.reset !== undefined) {
		const value = field.reset;
		reset = host.element('span', 'rb-settings-link rb-settings-reset');
		reset.textContent = 'Reset'; reset.setAttribute('role', 'button'); reset.tabIndex = 0;
		reset.setAttribute('aria-label', `Reset ${field.label.replace(/:$/, '')}`);
		const press = (event: Event) => { event.preventDefault(); if (!control.disabled) put(value); };
		reset.addEventListener('click', press);
		reset.addEventListener('keydown', event => { if ((event as KeyboardEvent).key === 'Enter' || (event as KeyboardEvent).key === ' ') press(event); });
	}
	if (field.variables) {
		variables = host.element('div', 'rb-settings-variables');
		for (const word of field.variables) {
			const button = host.element('button', 'rb-settings-variable') as HTMLButtonElement;
			button.type = 'button'; button.textContent = word; button.title = `Use ${word}`; button.disabled = control.disabled;
			button.addEventListener('mousedown', event => event.preventDefault());
			button.addEventListener('click', () => {
				const start = control.selectionStart ?? control.value.length, end = control.selectionEnd ?? start;
				put(control.value.slice(0, start) + word + control.value.slice(end), start + word.length);
			});
			variables.append(button);
		}
		if (field.help) {
			const mark = host.element('span', 'rb-settings-help codicon codicon-question');
			mark.title = field.help; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', field.help); variables.append(mark);
		}
	}
	return { reset, variables };
}
// END ROCKETBRAIN TEMPLATE FIELD
