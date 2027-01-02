import { gitPart } from './rocketbrainGitDialogs.js';
import type { UserParametersContext } from './rocketbrainUserParameters.js';

// BEGIN ROCKETBRAIN ALIAS TABLE
// Editor > General > Code Completion > Popup, SQL: the aliases somebody has set for tables. Completion reads the same setting (freeAlias in src/db/sql-suggest.js), by the name of
// the table. Notes of the original: docs/desktop-06000-sql-editor.md

const aliasLimits = { rows: 1000, length: 128 };
/** An alias that needs no quotes. Another one would be written into no statement. */
export const isPlainAlias = (alias: string): boolean => /^[\p{L}_][\p{L}\p{N}_$]*$/u.test(alias);
export function readAliases(value: unknown): [table: string, alias: string][] {
	return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).filter((row): row is [string, string] => typeof row[1] === 'string').slice(0, aliasLimits.rows) : [];
}
/** What goes into the settings: nothing without a whole row. Of two rows for one table the last one counts. */
export function writeAliases(rows: readonly (readonly [table: string, alias: string])[]): Record<string, string> | undefined {
	const kept = rows.map(([table, alias]) => [table.trim(), alias.trim()] as const).filter(([table, alias]) => table && alias), last = new Map(kept.map(([table, alias]) => [table.toLowerCase(), [table, alias] as const]));
	return last.size ? Object.fromEntries(last.values()) : undefined;
}

export function createAliasTable(document: Document, _state: object, ctx: UserParametersContext): HTMLElement {
	const page = gitPart(document, 'div', 'rb-alias-page'), rows = readAliases(ctx.value()); let at: number | undefined;
	const staged = () => ctx.stage(writeAliases(rows));
	const add = () => { rows.push(['', '']); at = rows.length - 1; render(); [...page.querySelectorAll<HTMLInputElement>('input')][at * 2]?.focus(); };
	const remove = () => { if (at === undefined) return; rows.splice(at, 1); at = rows.length ? Math.min(at, rows.length - 1) : undefined; render(); staged(); if (at === undefined) page.querySelector<HTMLElement>('.rb-csv-tool')?.focus(); else [...page.querySelectorAll<HTMLInputElement>('input')][at * 2]?.focus(); };
	const choose = (index: number) => { at = index; page.querySelectorAll('.rb-alias-row').forEach((row, one) => row.setAttribute('aria-selected', String(one === index))); const tool = page.querySelectorAll<HTMLButtonElement>('.rb-csv-tool')[1]; if (tool) tool.disabled = !ctx.usable; };
	const cell = (row: [string, string], index: number, part: 0 | 1) => {
		const box = gitPart(document, 'span', 'rb-alias-cell'), input = gitPart(document, 'input', 'rb-alias-input'), label = part ? 'Custom alias' : 'Table name'; box.setAttribute('role', 'gridcell');
		const check = () => { const isWrong = part === 1 && !!input.value.trim() && !isPlainAlias(input.value.trim()); input.classList.toggle('rb-parameter-wrong', isWrong); input.title = isWrong ? 'An alias is one word of letters, digits and _, so this one is not used.' : ''; if (isWrong) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
		input.type = 'text'; input.value = row[part]; input.maxLength = aliasLimits.length; input.spellcheck = false; input.disabled = !ctx.usable; input.setAttribute('aria-label', label); check();
		input.addEventListener('focus', () => choose(index)); input.addEventListener('input', () => { row[part] = input.value; check(); staged(); });
		input.addEventListener('keydown', event => {
			const all = [...page.querySelectorAll<HTMLInputElement>('input')], own = all.indexOf(input), isPlain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
			const run = event.altKey && event.key === 'Insert' ? add : event.altKey && event.key === 'Delete' ? remove : !isPlain ? undefined : event.key === 'ArrowDown' ? () => all[own + 2]?.focus() : event.key === 'ArrowUp' ? () => all[own - 2]?.focus() : event.key === 'Enter' ? () => all[own + 1]?.focus() : undefined;
			if (run) { event.preventDefault(); event.stopPropagation(); run(); }
		});
		box.append(input); return box;
	};
	const render = () => {
		const frame = gitPart(document, 'div', 'rb-csv-frame rb-alias-frame'), bar = gitPart(document, 'div', 'rb-csv-band rb-parameter-tools'), grid = gitPart(document, 'div', 'rb-alias-grid'), head = gitPart(document, 'div', 'rb-alias-head'); bar.setAttribute('role', 'toolbar');
		for (const [name, key, icon, run] of [['Add alias', 'Alt+Insert', 'add', rows.length < aliasLimits.rows ? add : undefined], ['Remove alias', 'Alt+Delete', 'remove', remove]] as const) {
			const tool = gitPart(document, 'button', `rb-csv-tool codicon codicon-${icon}`); tool.type = 'button'; tool.title = `${name} (${key})`; tool.setAttribute('aria-label', name); tool.disabled = !ctx.usable || !run || name === 'Remove alias' && at === undefined; if (run) tool.addEventListener('click', run); bar.append(tool);
		}
		grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', 'Custom aliases'); if (!ctx.usable) grid.setAttribute('aria-disabled', 'true'); head.setAttribute('role', 'row');
		for (const name of ['Table name', 'Custom alias']) { const title = gitPart(document, 'span', 'rb-alias-title', name); title.setAttribute('role', 'columnheader'); head.append(title); }
		grid.append(head); rows.forEach((row, index) => { const line = gitPart(document, 'div', 'rb-alias-row'); line.setAttribute('role', 'row'); line.setAttribute('aria-selected', String(index === at)); line.append(cell(row, index, 0), cell(row, index, 1)); grid.append(line); });
		if (!rows.length) grid.append(gitPart(document, 'div', 'rb-alias-empty', 'No custom aliases'));
		frame.append(bar, grid); page.replaceChildren(frame);
	};
	render(); return page;
}
// END ROCKETBRAIN ALIAS TABLE
