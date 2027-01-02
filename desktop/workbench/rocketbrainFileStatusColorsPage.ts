// BEGIN ROCKETBRAIN FILE STATUS COLORS PAGE
// Version Control > File Status Colors as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-file-status-colors-0268.png
// and .json; the right side for a status with a color in -added-0268.png and .json and for one without in -hijacked-0268.png and
// .json; the color of every status in -values-0268.txt; orig-dg/settings-vcs-file-status-colors-0268.png and -added-0268.png, the
// same list). The statuses on the left, each in its color with a mark before the ones whose color was changed and a note under
// the list; for the selected status the File Status Color box with the color beside it and Restore Default under them.
// Six statuses are Git's file colors in the editor (gitDecoration.*ResourceForeground). They show the theme's color; a color
// picked here goes to workbench.colorCustomizations and Restore Default takes it out again. Without the box a status has no color
// of its own: its names get the color of other text, written with the transparency fe, which cannot be seen and tells it from a
// picked color (docs/desktop-05990-git-details.md). The other statuses keep the recorded colors and their controls stay off.
export type FileStatusRow = readonly [name: string, recorded: string | undefined, key?: string];
export const fileStatusRows: readonly FileStatusRow[] = [
	['Added', '73BD79', 'gitDecoration.addedResourceForeground'],
	['Added in not active changelist', '73BD79'],
	['Changelist conflict', 'DE6A66'],
	['Deleted', '6F737A', 'gitDecoration.deletedResourceForeground'],
	['Deleted from file system', '6F737A'],
	['Have changed descendants', '70AEFF'],
	['Have immediate changed children', '70AEFF'],
	['Hijacked', undefined],
	['Ignored', 'D69A6B', 'gitDecoration.ignoredResourceForeground'],
	['Merged', 'CF84CF'],
	['Merged with conflicts', 'DE6A66', 'gitDecoration.conflictingResourceForeground'],
	['Merged with property conflicts', 'DE6A66'],
	['Merged with text and property conflicts', 'DE6A66'],
	['Modified', '70AEFF', 'gitDecoration.modifiedResourceForeground'],
	['Modified in not active changelist', '70AEFF'],
	['Obsolete', undefined],
	['Suppressed', undefined],
	['Switched', undefined],
	['Unknown', 'E88F89', 'gitDecoration.untrackedResourceForeground'],
	['Up to date', undefined],
];
const customizationsKey = 'workbench.colorCustomizations';
const plainStatusMark = 'FE';
// A CSS color as the originals write it: six (or eight, with transparency) upper-case hex digits without #.
export function hexText(color: string): string | undefined {
	const text = color.trim();
	const hex = /^#([0-9a-f]{3,8})$/i.exec(text)?.[1];
	if (hex) {
		const full = hex.length <= 4 ? [...hex].map(digit => digit + digit).join('') : hex;
		return [6, 8].includes(full.length) ? full.toUpperCase() : undefined;
	}
	const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(text);
	if (!rgb) return undefined;
	const part = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
	const alpha = rgb[4] === undefined ? '' : part((rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])) * 255);
	return (part(+rgb[1]) + part(+rgb[2]) + part(+rgb[3]) + (alpha === 'ff' ? '' : alpha)).toUpperCase();
}
interface FileStatusColorsContext {
	content: HTMLElement;
	// The user's workbench.colorCustomizations with the dialog's pending change, and the place to stage a new one.
	value(key: string): unknown; stage(key: string, value: unknown): void;
	// The color the theme gives a color key now.
	themeColor(key: string): string;
	// The applied value of a setting, before any change waiting for Apply.
	saved?(key: string): unknown;
}

export function createFileStatusColorsPage(host: any, ctx: FileStatusColorsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let selected = 0;
	const customizations = (): Record<string, unknown> => {
		const value = ctx.value(customizationsKey);
		return value && typeof value === 'object' && !Array.isArray(value) ? { ...value as Record<string, unknown> } : {};
	};
	const own = (key: string | undefined) => key ? hexText(String(customizations()[key] ?? '')) : undefined;
	const isPlain = (key: string | undefined) => { const hex = own(key); return hex?.length === 8 && hex.endsWith(plainStatusMark); };
	// The color that a status had before its box was cleared comes back with the box.
	const cleared = new Map<string, string | undefined>();
	const savedOwn = (key: string) => {
		const value = ctx.saved?.(customizationsKey);
		return value && typeof value === 'object' && !Array.isArray(value) ? hexText(String((value as Record<string, unknown>)[key] ?? '')) : undefined;
	};
	// The workbench shows an applied color until the next Apply, so the theme's own color is the one seen while none was applied
	// (the installed 0.268.0 kept the picked color in the box after Restore Default until Apply).
	const themeSeen = new Map<string, string>();
	const theme = (key: string) => {
		const live = hexText(ctx.themeColor(key));
		if (savedOwn(key)) return themeSeen.get(key);
		if (live) themeSeen.set(key, live);
		return live;
	};
	const color = ([, recorded, key]: FileStatusRow) => key ? isPlain(key) ? undefined : own(key) ?? theme(key) ?? recorded : recorded;
	const put = (key: string, hex: string | undefined) => {
		const next = customizations();
		if (hex === undefined) delete next[key]; else next[key] = `#${hex.toLowerCase()}`;
		// The whole object is staged, so colors other pages or the user set stay as they are; an empty one removes the setting.
		ctx.stage(customizationsKey, Object.keys(next).length ? next : '');
		render();
	};
	const statusKeys = fileStatusRows.flatMap(row => row[2] ? [row[2]] : []);
	const page = { controls: new Map<string, HTMLElement>(), render: () => render(), reset: () => { selected = 0; },
		// Editor > Color Scheme stages the same setting, so only this page's own colors count as its changes.
		changed: () => statusKeys.some(key => own(key) !== savedOwn(key)),
		revert: () => { for (const key of statusKeys) if (own(key) !== savedOwn(key)) put(key, savedOwn(key)); } };
	const render = () => {
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Version Control › File Status Colors';
		const root = element('div', 'rb-fsc-page');
		const list = element('div', 'rb-fsc-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'File statuses');
		list.tabIndex = 0;
		fileStatusRows.forEach((row, index) => {
			const item = element('div', 'rb-fsc-row'); item.setAttribute('role', 'option');
			item.setAttribute('aria-selected', String(index === selected));
			const mark = element('span', 'rb-fsc-mark'); mark.textContent = own(row[2]) ? '*' : '';
			const name = element('span', 'rb-fsc-name'); name.textContent = row[0]; name.title = row[0];
			const shown = color(row);
			if (shown) name.style.color = `#${shown}`;
			item.append(mark, name);
			item.addEventListener('mousedown', () => { selected = index; render(); (content.querySelector('.rb-fsc-list') as HTMLElement | null)?.focus(); });
			list.append(item);
		});
		list.addEventListener('keydown', event => {
			const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
			if (!step) return;
			event.preventDefault();
			selected = Math.max(0, Math.min(fileStatusRows.length - 1, selected + step));
			render(); (content.querySelector('.rb-fsc-list') as HTMLElement | null)?.focus();
		});
		const row = fileStatusRows[selected], key = row[2], shown = color(row);
		const check = element('label', 'rb-fsc-check');
		const box = element('input', ''); box.type = 'checkbox'; box.checked = Boolean(shown); box.disabled = !key;
		box.addEventListener('change', () => {
			if (!key) return;
			if (box.checked) { const before = cleared.get(key); cleared.delete(key); put(key, before); }
			else { cleared.set(key, own(key)); put(key, `${(hexText(ctx.themeColor('foreground')) ?? 'CCCCCC').slice(0, 6)}${plainStatusMark}`); }
			(ctx.content.querySelector('.rb-fsc-check input') as HTMLElement | null)?.focus?.();
		});
		const name = element('span', 'rb-fsc-check-name'); name.textContent = 'File Status Color:';
		check.append(box, name);
		const swatch = element('button', 'rb-fsc-swatch'); swatch.type = 'button';
		swatch.textContent = shown ?? ''; swatch.disabled = !key || !shown; swatch.setAttribute('aria-label', 'File status color');
		if (shown) swatch.style.setProperty('--rb-fsc-color', `#${shown.slice(0, 6)}`);
		const picker = element('input', 'rb-fsc-picker'); picker.type = 'color'; picker.tabIndex = -1;
		picker.value = `#${(shown ?? '000000').slice(0, 6).toLowerCase()}`;
		picker.setAttribute('aria-label', 'Pick the file status color');
		swatch.addEventListener('click', () => picker.click());
		picker.addEventListener('input', () => { if (key) put(key, hexText(picker.value)); });
		const restore = element('button', 'rb-clone-button rb-fsc-restore'); restore.type = 'button';
		restore.textContent = 'Restore Default'; restore.disabled = !own(key);
		restore.addEventListener('click', () => { if (key) put(key, undefined); });
		const note = element('div', 'rb-fsc-note'); note.textContent = '* Changed from the theme';
		root.append(list, check, swatch, picker, restore, note);
		content.append(heading, root);
		if (key) page.controls.set(key, swatch);
	};
	return page;
}
// END ROCKETBRAIN FILE STATUS COLORS PAGE
