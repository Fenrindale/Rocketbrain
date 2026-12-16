// BEGIN ROCKETBRAIN ACTIONS ON SAVE PAGE
// Tools > Actions on Save as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-actions-on-save-0244.png with the
// row under the mouse (settings-actions-on-save-hover-0244.png), the All file types list
// (actions-on-save-file-types-popup-0244.png), Configure autosave options… (settings-autosave-link-click-0244.png) and
// Configure scope… (settings-configure-scope-press-0244.png, Editor > Code Style on its Formatter tab); orig-idea/ has the
// IntelliJ IDEA rows and their links (settings-actions-on-save-0244.png, -hover-cleanup-0244.png, -hover-copyright-0244.png).
// A table lists the actions with the saves that run them; the links of a row show while the mouse is over it, and a list link
// (with an arrow) shows all the time. Reformat code, Optimize imports and Rearrange code run Rocketbrain's own;
// the other rows keep their recorded state and are disabled.

type SaveCheck = 'format' | 'imports' | 'rearrange' | 'off' | 'none';
type SaveLink = readonly [text: string, kind: 'link' | 'list' | 'scope'];
export type SaveAction = readonly [name: string, check: SaveCheck, links: readonly SaveLink[], hint?: string, activated?: string];

const anySave = 'Any save';
const reformat: SaveAction = ['Reformat code', 'format', [['Configure scope…', 'scope'], ['All file types', 'list']]];
export const actionsOnSaveRows: Record<'java' | 'database', readonly SaveAction[]> = {
	database: [reformat],
	java: [
		reformat,
		['Optimize imports', 'imports', [['All file types', 'list']]],
		['Rearrange code', 'rearrange', [['Configure arrangement rules…', 'link']]],
		['Run code cleanup', 'off', [['Configure inspections…', 'link'], ['Project Profile', 'list']],
			'Fixes what the code cleanup inspections find'],
		['Run stylelint --fix', 'none', [['Enable Stylelint…', 'link']], 'Stylelint integration disabled'],
		['Run eslint --fix', 'none', [['Enable ESLint…', 'link']], 'ESLint integration disabled'],
		['Run Prettier', 'none', [['Configure…', 'link']], 'Prettier integration disabled'],
		['Build project', 'off', [['Compiler settings…', 'link']], 'Not triggered while running/debugging',
			'Any save and\nexternal change'],
		['Update copyright notice', 'none', [['Configure…', 'link']], 'No copyright is configured'],
	],
};

// editor.codeActionsOnSave may be an object of code action kinds or an older list of them.
const organizeImports = 'source.organizeImports', rearrangeCode = 'source.rearrangeCode';
export function importsOnSave(value: unknown, kind = organizeImports): boolean {
	if (Array.isArray(value)) return value.includes(kind);
	const setting = (value as Record<string, unknown> | undefined)?.[kind];
	return setting === true || setting === 'always' || setting === 'explicit';
}
// "Any save" includes the saves Rocketbrain makes on its own when the window or editor loses focus, so the cleanup runs always.
export function withImportsOnSave(value: unknown, on: boolean, kind = organizeImports): unknown {
	if (Array.isArray(value)) return on ? [...value.filter(item => item !== kind), kind] : value.filter(item => item !== kind);
	const next: Record<string, unknown> = { ...(value && typeof value === 'object' ? value as Record<string, unknown> : {}) };
	if (on) next[kind] = 'always'; else delete next[kind];
	return next;
}

interface ActionsOnSaveContext {
	content: HTMLElement; java: boolean;
	value(key: string): unknown; stage(key: string, value: unknown): void;
	configureScope(): void; configureAutosave(): void;
}

export function createActionsOnSavePage(host: any, ctx: ActionsOnSaveContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const page = { render: () => render(), controls: new Map<string, HTMLElement>() };
	const render = () => {
		const content = ctx.content;
		content.replaceChildren();
		page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Tools › Actions on Save';
		content.append(heading);
		const root = element('div', 'rb-actions-on-save');
		const rows = actionsOnSaveRows[ctx.java ? 'java' : 'database'];
		const table = element('div', `rb-aos-table${rows.some(row => row[3]) ? ' rb-aos-tall' : ''}`);
		table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Actions on Save');
		const header = element('div', 'rb-aos-header'); header.setAttribute('role', 'row');
		for (const name of ['Action', 'Activated On']) {
			const cell = element('span', 'rb-aos-column'); cell.textContent = name; cell.setAttribute('role', 'columnheader');
			header.append(cell);
		}
		table.append(header);
		for (const [name, check, links, hint, activated] of rows) {
			const row = element('div', 'rb-aos-row'); row.setAttribute('role', 'row');
			const action = element('div', 'rb-aos-action'); action.setAttribute('role', 'gridcell');
			const line = element('div', 'rb-aos-line');
			if (check === 'none') {
				const text = element('span', 'rb-aos-name rb-aos-name-plain'); text.textContent = name; line.append(text);
			} else {
				const label = element('label', 'rb-aos-check');
				const box = element('input', ''); box.type = 'checkbox'; box.setAttribute('aria-label', name);
				const text = element('span', 'rb-aos-name'); text.textContent = name;
				label.append(box, text); line.append(label);
				if (check === 'format') {
					box.checked = ctx.value('editor.formatOnSave') === true;
					box.addEventListener('change', () => ctx.stage('editor.formatOnSave', box.checked));
					page.controls.set('editor.formatOnSave', box);
				} else if (check === 'imports' || check === 'rearrange') {
					const kind = check === 'imports' ? organizeImports : rearrangeCode;
					box.checked = importsOnSave(ctx.value('editor.codeActionsOnSave'), kind);
					box.addEventListener('change', () =>
						ctx.stage('editor.codeActionsOnSave', withImportsOnSave(ctx.value('editor.codeActionsOnSave'), box.checked, kind)));
					if (check === 'imports') page.controls.set('editor.codeActionsOnSave', box);
				} else box.disabled = true;
			}
			const linkCell = element('span', 'rb-aos-links');
			for (const [text, kind] of links) {
				const link = element('button', `rb-settings-link rb-aos-link${kind === 'list' ? ' rb-aos-list' : ' rb-aos-hover'}`);
				link.type = 'button'; link.textContent = text;
				if (kind === 'list') link.append(element('span', 'codicon codicon-chevron-down'));
				// Configure scope… opens Editor > Code Style on its Formatter tab, as in the originals. The other pages and the file
				// type lists have no Rocketbrain counterpart.
				if (kind === 'scope') link.addEventListener('click', () => ctx.configureScope());
				else link.disabled = true;
				linkCell.append(link);
			}
			line.append(linkCell);
			action.append(line);
			if (hint) { const note = element('div', 'rb-aos-hint'); note.textContent = hint; action.append(note); }
			const on = element('div', 'rb-aos-activated'); on.setAttribute('role', 'gridcell'); on.textContent = activated ?? anySave;
			row.append(action, on);
			table.append(row);
		}
		root.append(table);
		const autosave = element('button', 'rb-settings-link rb-aos-autosave'); autosave.type = 'button';
		autosave.textContent = 'Configure autosave options…';
		// The original opens Appearance & Behavior > System Settings, where the autosave rows are, with focus on its tree row.
		autosave.addEventListener('click', () => ctx.configureAutosave());
		root.append(autosave);
		content.append(root);
	};
	return page;
}
// END ROCKETBRAIN ACTIONS ON SAVE PAGE
