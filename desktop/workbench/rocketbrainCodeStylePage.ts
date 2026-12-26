// BEGIN ROCKETBRAIN CODE STYLE PAGE
// Editor > Code Style and Editor > Code Style > Other File Types as recorded in DataGrip and IntelliJ IDEA 2026.3
// (orig-dg/settings-code-style-general-0243.png, -formatter-0243.png, settings-code-style-other-0243.png and
// code-style-combos-0243.json; orig-idea/ has the same shots). Both pages start with the Scheme row and the Indents Detection
// warning that Code Style > SQL > General also shows. Code Style has a General and a Formatter tab; IntelliJ IDEA adds
// Enable EditorConfig support. Other File Types sets the indents of text files and file types without their own style.
// Rows with Rocketbrain behavior are wired to the editor settings that do the same thing; the others show the recorded
// value and are disabled.

interface CodeStyleHeaderContext {
	schemeModified(): boolean; detectIndentation(): boolean; disableDetection(): void;
}
// Scheme with its actions and the Indents Detection warning, shared by the Code Style pages.
export function codeStyleHeader(host: any, ctx: CodeStyleHeaderContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const schemeRow = element('div', 'rb-sql-scheme-row');
	const schemeLabel = element('span', 'rb-sql-scheme-label'); schemeLabel.textContent = 'Scheme:';
	const scheme = element('button', 'rb-sql-scheme'); scheme.type = 'button'; scheme.disabled = true;
	scheme.setAttribute('aria-label', 'Scheme:');
	// The original lists Project and Default; Rocketbrain keeps one set of settings, the Default (IDE) scheme.
	scheme.title = 'Project, Default';
	const schemeName = element('span', `rb-sql-scheme-name${ctx.schemeModified() ? ' rb-sql-scheme-modified' : ''}`);
	schemeName.textContent = 'Default';
	const schemeKind = element('span', 'rb-sql-scheme-kind'); schemeKind.textContent = 'IDE';
	const chevron = element('span', 'codicon codicon-chevron-down');
	scheme.append(schemeName, schemeKind, chevron);
	const actions = element('button', 'rb-sql-scheme-actions codicon codicon-gear'); actions.type = 'button'; actions.disabled = true;
	actions.title = 'Show Scheme Actions'; actions.setAttribute('aria-label', 'Show Scheme Actions');
	schemeRow.append(schemeLabel, scheme, actions);
	let warning: HTMLElement | undefined;
	if (ctx.detectIndentation()) {
		warning = element('div', 'rb-sql-indents-warning');
		const icon = element('span', 'codicon codicon-warning');
		const text = element('span', ''); text.textContent = 'Indents found in the file can take the place of these';
		const disable = element('button', 'rb-settings-link'); disable.type = 'button'; disable.textContent = 'Disable';
		// As in the original, the link turns detection off at once, without Apply.
		disable.addEventListener('click', () => ctx.disableDetection());
		warning.append(icon, text, disable);
	}
	const refresh = () => { schemeName.className = `rb-sql-scheme-name${ctx.schemeModified() ? ' rb-sql-scheme-modified' : ''}`; };
	return { schemeRow, actions, warning, refresh };
}

// The tabs of a Code Style page. Show Hidden Tabs lists the tabs the strip cannot show, as the originals do; settle takes the button away
// when all of them fit and is called once the strip is on the page.
export function codeStyleTabStrip(host: any, tabs: { names: readonly string[]; selected: string; label: string; disabled?: boolean; select(name: string): void }) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const strip = element('div', 'rb-sql-tab-row');
	const list = element('div', 'rb-sql-tabs'); list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', tabs.label);
	const buttons = new Map<string, HTMLElement>();
	let close: (() => void) | undefined;
	const pick = (name: string) => { close?.(); tabs.select(name); };
	for (const name of tabs.names) {
		const chosen = name === tabs.selected;
		const button = element('button', `rb-sql-tab${chosen ? ' rb-sql-tab-selected' : ''}`); button.type = 'button';
		button.textContent = name; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(chosen));
		button.tabIndex = chosen ? 0 : -1; button.disabled = Boolean(tabs.disabled);
		button.addEventListener('click', () => pick(name));
		buttons.set(name, button); list.append(button);
	}
	const hidden = element('button', 'rb-sql-hidden-tabs codicon codicon-chevron-down'); hidden.type = 'button';
	hidden.title = 'Show Hidden Tabs'; hidden.setAttribute('aria-label', 'Show Hidden Tabs');
	hidden.addEventListener('click', () => {
		if (close) { close(); return; }
		const box = list.getBoundingClientRect?.();
		const names = tabs.names.filter(name => {
			const rect = buttons.get(name)!.getBoundingClientRect?.();
			return box && rect && box.width > 0 && (rect.left < box.left - 1 || rect.right > box.right + 1);
		});
		if (!names.length) return;
		const menu = element('div', 'rb-sql-hidden-tabs-menu'); menu.setAttribute('role', 'menu');
		for (const name of names) {
			const item = element('button', 'rb-sql-hidden-tabs-item'); item.type = 'button'; item.textContent = name; item.disabled = Boolean(tabs.disabled);
			item.setAttribute('role', 'menuitem'); item.addEventListener('click', () => pick(name)); menu.append(item);
		}
		menu.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close?.(); hidden.focus(); }
		});
		strip.append(menu);
		close = () => { menu.remove(); close = undefined; };
		(menu.firstElementChild as HTMLElement | null)?.focus();
	});
	strip.append(list, hidden);
	const current = buttons.get(tabs.selected)!;
	const settle = () => {
		if (list.clientWidth > 0 && list.scrollWidth <= list.clientWidth + hidden.offsetWidth) hidden.hidden = true;
		current.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	};
	return { element: strip, current, settle, close: () => close?.() };
}

// The keys of an option table: the arrows move, Left and Right fold and unfold a group, Left on a row goes to its group.
export function optionKeys(event: KeyboardEvent, entries: readonly { id: string; group: string; folds: boolean }[], selected: string,
	folded: Set<string>, choose: (id: string) => void, redraw: (id: string) => void): void {
	if (event.ctrlKey || event.altKey || event.metaKey || !entries.length) return;
	const at = Math.max(0, entries.findIndex(entry => entry.id === selected)), current = entries[at];
	switch (event.key) {
		case 'ArrowDown': choose(entries[Math.min(entries.length - 1, at + 1)].id); break;
		case 'ArrowUp': choose(entries[Math.max(0, at - 1)].id); break;
		case 'Home': choose(entries[0].id); break;
		case 'End': choose(entries[entries.length - 1].id); break;
		case 'ArrowLeft':
			if (current.folds && !folded.has(current.id)) { folded.add(current.id); redraw(current.id); }
			else if (current.group) choose(current.group);
			break;
		case 'ArrowRight':
			if (current.folds && folded.has(current.id)) { folded.delete(current.id); redraw(current.id); }
			else if (current.folds && entries[at + 1]?.group === current.id) choose(entries[at + 1].id);
			break;
		default: return;
	}
	event.preventDefault(); event.stopPropagation();
}

// Line separator: the original's choices with the files.eol values. Classic Mac OS has no Rocketbrain behavior.
export const lineSeparatorChoices: readonly (readonly [label: string, value: string | undefined])[] = [
	['System-Dependent', 'auto'], ['Unix and macOS (\\n)', '\n'], ['Windows (\\r\\n)', '\r\n'], ['Classic Mac OS (\\r)', undefined],
];
// The original draws the hard wrap column as the right margin line and each visual guide beside it; Rocketbrain keeps them as
// editor.rulers with the hard wrap column first, and the column itself in editor.wordWrapColumn.
export function visualGuides(rulers: unknown, hardWrap: number): number[] {
	const columns = Array.isArray(rulers) ? rulers.map(ruler => typeof ruler === 'number' ? ruler : Number(ruler?.column)) : [];
	return (columns[0] === hardWrap ? columns.slice(1) : columns).filter(column => Number.isInteger(column) && column > 0);
}
// "80, 120" as the original reads it: whole numbers above zero, separated by commas or spaces.
export function parseVisualGuides(text: string): number[] | undefined {
	const parts = text.split(/[\s,]+/).filter(Boolean);
	if (!parts.every(part => /^\d+$/.test(part) && Number(part) > 0)) return undefined;
	return parts.map(Number);
}

interface CodeStyleContext extends CodeStyleHeaderContext {
	content: HTMLElement; java: boolean;
	value(key: string): unknown; stage(key: string, value: unknown): void;
}

export function createCodeStylePage(host: any, ctx: CodeStyleContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let tab: 'General' | 'Formatter' = 'General';
	let controlIds = 0;
	let focusTab = false;
	let refreshScheme: (() => void) | undefined;
	// The control of each setting, for opening Settings at that setting.
	const page = { render: () => render(), controls: new Map<string, HTMLElement>(), get tab() { return tab; },
		// Tools > Actions on Save > Configure scope… opens the page on this tab with focus on it.
		formatter() { tab = 'Formatter'; focusTab = true; } };
	// Staged changes repaint the scheme name, as the Disable link does.
	const stage = (key: string, value: unknown) => { ctx.stage(key, value); refreshScheme?.(); };
	const row = (className = 'rb-code-style-row') => element('div', className);
	const label = (text: string, control?: HTMLElement) => {
		const name = element('label', 'rb-code-style-label'); name.textContent = text;
		if (control) { const id = `rb-code-style-${++controlIds}`; control.id = id; name.htmlFor = id; }
		return name;
	};
	const hint = (text: string) => { const note = element('div', 'rb-code-style-hint'); note.textContent = text; return note; };
	const check = (text: string, checked: boolean, disabled: boolean) => {
		const wrap = element('label', 'rb-code-style-check');
		const box = element('input', ''); box.type = 'checkbox'; box.checked = checked; box.disabled = disabled;
		box.setAttribute('aria-label', text);
		const name = element('span', ''); name.textContent = text;
		wrap.append(box, name);
		return { wrap, box };
	};
	const unit = () => { const text = element('span', 'rb-code-style-unit'); text.textContent = 'columns'; return text; };

	const renderGeneral = (body: HTMLElement) => {
		const eol = String(ctx.value('files.eol') ?? 'auto');
		const separatorRow = row();
		const separator = element('select', 'rb-clone-select rb-code-style-select'); separator.setAttribute('aria-label', 'Line separator:');
		for (const [text, value] of lineSeparatorChoices) {
			const option = element('option', ''); option.textContent = text; option.value = value ?? ''; option.disabled = value === undefined;
			separator.append(option);
		}
		separator.value = eol;
		separator.addEventListener('change', () => { if (separator.value) stage('files.eol', separator.value); });
		separatorRow.append(label('Line separator:', separator), separator);
		body.append(separatorRow, hint('Applied to new files'));

		const wrapRow = row();
		let wrapColumn = Number(ctx.value('editor.wordWrapColumn') ?? 120);
		let guideColumns = visualGuides(ctx.value('editor.rulers'), wrapColumn);
		const hardWrap = element('input', 'rb-settings-input rb-code-style-number'); hardWrap.type = 'text';
		hardWrap.setAttribute('aria-label', 'Hard wrap at:'); hardWrap.value = String(wrapColumn);
		hardWrap.addEventListener('input', () => {
			const valid = /^\d+$/.test(hardWrap.value.trim()) && Number(hardWrap.value) > 0;
			hardWrap.classList.toggle('rb-code-style-invalid', !valid);
			if (!valid) return;
			wrapColumn = Number(hardWrap.value);
			ctx.stage('editor.wordWrapColumn', wrapColumn); stage('editor.rulers', [wrapColumn, ...guideColumns]);
		});
		const wrapOnTyping = check('Wrap on typing', false, true);
		wrapRow.append(label('Hard wrap at:', hardWrap), hardWrap, unit(), wrapOnTyping.wrap);
		body.append(wrapRow);

		const guidesRow = row();
		const guides = element('input', 'rb-settings-input rb-code-style-number'); guides.type = 'text'; guides.placeholder = 'Optional';
		guides.setAttribute('aria-label', 'Visual guides:');
		guides.value = guideColumns.join(', ');
		guides.addEventListener('input', () => {
			const parsed = parseVisualGuides(guides.value);
			guides.classList.toggle('rb-code-style-invalid', !parsed);
			if (!parsed) return;
			guideColumns = parsed; stage('editor.rulers', [wrapColumn, ...guideColumns]);
		});
		guidesRow.append(label('Visual guides:', guides), guides, unit());
		body.append(guidesRow, hint('One column (80) or several, separated by commas (80, 120)'));

		const detect = check('Detect and use existing file indents for editing', ctx.value('editor.detectIndentation') !== false, false);
		detect.wrap.className = 'rb-code-style-check rb-code-style-section';
		detect.box.addEventListener('change', () => stage('editor.detectIndentation', detect.box.checked));
		body.append(detect.wrap);
		page.controls.set('files.eol', separator).set('editor.wordWrapColumn', hardWrap).set('editor.rulers', guides)
			.set('editor.detectIndentation', detect.box);
		if (ctx.java) {
			// IntelliJ IDEA only. Rocketbrain's Java formatter always reads .editorconfig files.
			const editorConfig = check('Enable EditorConfig support', true, true);
			body.append(editorConfig.wrap, hint('An .editorconfig file can take the place of these settings'));
		}
	};

	const renderFormatter = (body: HTMLElement) => {
		const skipRow = row();
		const skip = element('input', 'rb-settings-input rb-code-style-wide'); skip.type = 'text'; skip.disabled = true;
		skip.setAttribute('aria-label', 'Do not format:');
		const expand = element('button', 'rb-code-style-expand codicon codicon-screen-full'); expand.type = 'button'; expand.disabled = true;
		expand.title = 'Expand (Shift+Enter)'; expand.setAttribute('aria-label', 'Expand (Shift+Enter)');
		skipRow.append(label('Do not format:', skip), skip, expand);
		body.append(skipRow, hint('Files and folders are given as glob patterns'));
		const markers = check('Turn formatter on/off with markers in code comments', true, true);
		markers.wrap.className = 'rb-code-style-check rb-code-style-section';
		body.append(markers.wrap);
		for (const [name, value] of [['Off:', '@formatter:off'], ['On:', '@formatter:on']]) {
			const markerRow = row('rb-code-style-row rb-code-style-indent');
			const input = element('input', 'rb-settings-input rb-code-style-marker'); input.type = 'text'; input.value = value; input.disabled = true;
			input.setAttribute('aria-label', name);
			markerRow.append(label(name, input), input); body.append(markerRow);
		}
		const regex = check('Enable regular expressions in formatter markers', false, true);
		regex.wrap.className = 'rb-code-style-check rb-code-style-indent';
		body.append(regex.wrap);
	};

	const render = () => {
		const content = ctx.content;
		content.replaceChildren();
		page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › Code Style';
		content.append(heading);
		const root = element('div', 'rb-code-style');
		const header = codeStyleHeader(host, ctx);
		refreshScheme = header.refresh;
		root.append(header.schemeRow);
		if (header.warning) root.append(header.warning);
		const tabs = element('div', 'rb-code-style-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Code Style');
		let current: HTMLElement | undefined;
		for (const name of ['General', 'Formatter'] as const) {
			const button = element('button', `rb-sql-tab${name === tab ? ' rb-sql-tab-selected' : ''}`); button.type = 'button';
			button.textContent = name; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(name === tab));
			button.tabIndex = name === tab ? 0 : -1;
			button.addEventListener('click', () => { tab = name; focusTab = true; render(); });
			if (name === tab) current = button;
			tabs.append(button);
		}
		root.append(tabs);
		const body = element('div', `rb-code-style-body rb-code-style-${tab.toLowerCase()}`); body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-label', tab);
		if (tab === 'General') renderGeneral(body); else renderFormatter(body);
		root.append(body);
		content.append(root);
		if (focusTab) { focusTab = false; current?.focus(); }
	};
	return page;
}

interface OtherFileTypesContext extends CodeStyleHeaderContext {
	content: HTMLElement; value(key: string): unknown; stage(key: string, value: unknown): void;
}

export function createOtherFileTypesPage(host: any, ctx: OtherFileTypesContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const page = { render: () => render(), controls: new Map<string, HTMLElement>() };
	const render = () => {
		const content = ctx.content;
		content.replaceChildren();
		page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › Code Style › Other File Types';
		content.append(heading);
		const root = element('div', 'rb-code-style');
		const header = codeStyleHeader(host, ctx);
		root.append(header.schemeRow);
		if (header.warning) root.append(header.warning);
		const body = element('div', 'rb-code-style-other');
		const caption = element('div', 'rb-code-style-caption'); caption.textContent = 'Text files and unsupported file types:';
		body.append(caption);
		root.append(body);
		const box = (text: string, checked: boolean, disabled: boolean, indent = false) => {
			const wrap = element('label', `rb-code-style-check${indent ? ' rb-code-style-indent' : ''}`);
			const input = element('input', ''); input.type = 'checkbox'; input.checked = checked; input.disabled = disabled;
			input.setAttribute('aria-label', text);
			const name = element('span', ''); name.textContent = text;
			wrap.append(input, name); body.append(wrap);
			return input;
		};
		const useTab = box('Use tab character', ctx.value('editor.insertSpaces') === false, false);
		box('Smart tabs', false, true, true);
		useTab.addEventListener('change', () => { ctx.stage('editor.insertSpaces', !useTab.checked); header.refresh(); });
		const tabSize = Number(ctx.value('editor.tabSize') ?? 4);
		const indentValue = ctx.value('editor.indentSize');
		for (const [name, key, value] of [['Tab size:', 'editor.tabSize', tabSize],
			['Indent:', 'editor.indentSize', typeof indentValue === 'number' ? indentValue : tabSize]] as const) {
			const line = element('div', 'rb-code-style-row');
			const text = element('label', 'rb-code-style-label rb-code-style-short'); text.textContent = name;
			const input = element('input', 'rb-settings-input rb-code-style-small'); input.type = 'text'; input.value = String(value);
			input.setAttribute('aria-label', name);
			input.addEventListener('input', () => {
				const valid = /^\d+$/.test(input.value.trim()) && Number(input.value) > 0;
				input.classList.toggle('rb-code-style-invalid', !valid);
				if (valid) { ctx.stage(key, Number(input.value)); header.refresh(); }
			});
			page.controls.set(key, input);
			line.append(text, input); body.append(line);
		}
		page.controls.set('editor.insertSpaces', useTab);
		content.append(root);
	};
	return page;
}
// END ROCKETBRAIN CODE STYLE PAGE
