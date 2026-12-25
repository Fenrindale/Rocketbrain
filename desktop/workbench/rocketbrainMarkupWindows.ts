import { gitBrowse, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { httpTry } from './rocketbrainHttpToolbar.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN MARKUP WINDOWS
// Find by XPath, the windows of Tools > XML Actions, the list of custom folding regions and the encoding of special characters, as
// IntelliJ IDEA 2026.3 has them (docs/desktop-03310-json-and-xml.md). The texts are our own.

export interface MarkupDialogHost extends GitDialogHost {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void;
	read(key: string): string | null; write(key: string, value: string): void;
}
type XPathPlace = 'project' | 'module' | 'directory' | 'scope';
export interface XPathQuery { expression: string; each?: boolean; kind?: XPathPlace; module?: string; directory?: string; recursive?: boolean; scope?: { id: string; label: string }; newTab?: boolean }

const markupGroup = (document: Document, title: string, ...rows: HTMLElement[]) => { const group = gitPart(document, 'div', 'rb-mk-group'), head = gitPart(document, 'div', 'rb-mk-head', title); group.setAttribute('role', 'group'); group.setAttribute('aria-label', title); group.append(head, ...rows); return group; };
const markupSelect = (document: Document, label: string, rows: readonly (readonly [value: string, text: string])[], value = rows[0]?.[0]) => {
	const select = gitPart(document, 'select', 'rb-dialog-input'); select.setAttribute('aria-label', label); for (const [id, text] of rows) { const option = gitPart(document, 'option', '', text); option.value = id; select.append(option); } if (value !== undefined) select.value = value; return select;
};
// A field with a list of its own below it.
const markupCombo = (document: Document, host: MarkupDialogHost, input: HTMLInputElement, label: string, rows: () => readonly string[], then: () => void) => {
	const box = gitPart(document, 'div', 'rb-gitd-browse'), open = () => { const at = input.getBoundingClientRect(), list = rows(); host.menu({ x: at.left, y: at.bottom + 2 }, label, list.length ? list.map(title => ({ title, run: () => { input.value = title; then(); input.focus(); } })) : [{ title: 'Nothing to choose from' }]); };
	input.addEventListener('keydown', event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); open(); } }); box.append(input, gitButton(document, 'chevron-down', label, open)); return box;
};

const xpathKey = 'rocketbrain.workbench.xpath.v1';
/** Find by XPath. Answers what to look for; a wrong expression keeps the window open. */
export function showFindXPath(host: MarkupDialogHost, request: { start?: XPathQuery; folder: string; tabs: boolean; modules: Promise<readonly string[]>; scopes: Promise<readonly { id: string; label: string; off?: boolean; group?: string }[]>; editScopes(): void }): Promise<XPathQuery | undefined> {
	const document = host.root.ownerDocument, start = request.start, saved = (() => { try { const value = JSON.parse(host.read(xpathKey) ?? '{}') as { history?: unknown; advanced?: unknown }; return { history: (Array.isArray(value?.history) ? value.history : []).filter((item): item is string => typeof item === 'string').slice(0, 30), advanced: value?.advanced === true }; } catch { return { history: [] as string[], advanced: false }; } })();
	let advanced = start?.each === true || saved.advanced, at = -1, own = '';
	const keep = () => host.write(xpathKey, JSON.stringify({ history: saved.history, advanced }));
	return gitDialog<XPathQuery>(host, { title: 'Find by XPath Expression', width: 499, ok: 'Find' }, (body, frame) => {
		const label = 'XPath expression', one = gitInput(document, start?.expression ?? '', label), many = gitPart(document, 'textarea', 'rb-dialog-input rb-mk-expression'), state = () => { frame.accept.disabled = !field().value.trim(); frame.say(); }, field = () => advanced ? many : one;
		many.value = one.value; many.spellcheck = false; many.setAttribute('aria-label', label);
		const simple = markupCombo(document, host, one, 'Expressions History', () => saved.history, state), large = gitPart(document, 'div', 'rb-mk-large'), arrows = gitPart(document, 'div', 'rb-mk-arrows');
		// Up goes back to older expressions, down to what was typed.
		const older = gitButton(document, 'arrow-up', 'Previous Expression', () => step(1)), newer = gitButton(document, 'arrow-down', 'Next Expression', () => step(-1)), step = (by: 1 | -1) => { if (at < 0) own = many.value; at = Math.max(-1, Math.min(saved.history.length - 1, at + by)); many.value = at < 0 ? own : saved.history[at]; state(); ready(); };
		const ready = () => { older.disabled = at >= saved.history.length - 1; newer.disabled = at < 0; }; arrows.append(older, newer); large.append(many, arrows);
		const context = gitPart(document, 'button', 'rb-dialog-button rb-mk-context', 'Edit Context…'); context.type = 'button'; context.disabled = true;
		const whole = gitChoice(document, 'radio', 'Evaluate expression on document', start?.each !== true, 'rb-xpath-match'), each = gitChoice(document, 'radio', 'Match pattern on each node', start?.each === true, 'rb-xpath-match'), match = markupGroup(document, 'Match Options', whole.row, each.row);
		const kind = start?.kind ?? 'project', choice = (id: XPathPlace, text: string) => gitChoice(document, 'radio', text, kind === id, 'rb-xpath-scope'), project = choice('project', 'Whole Project'), module = choice('module', 'Module:'), directory = choice('directory', 'Directory:'), custom = choice('scope', 'Custom:');
		const modules = markupSelect(document, 'Module', start?.module ? [[start.module, start.module]] : []), folder = gitInput(document, start?.directory ?? '', 'Directory'), recursive = gitChoice(document, 'checkbox', 'Recursively', start?.recursive !== false), scopes = markupSelect(document, 'Custom scope', start?.scope ? [[start.scope.id, start.scope.label]] : []);
		const browse = gitBrowse(document, folder, value => host.pickFolder(value || request.folder), () => state()), edit = gitPart(document, 'button', 'rb-dialog-button rb-mk-more', '...'); edit.type = 'button'; edit.setAttribute('aria-label', 'Edit Scopes'); edit.addEventListener('click', () => { frame.finish(); request.editScopes(); });
		const line = (left: { row: HTMLElement }, ...right: HTMLElement[]) => { const row = gitPart(document, 'div', 'rb-mk-line'); row.append(left.row, ...right); return row; };
		recursive.row.classList.add('rb-mk-inner'); const scope = markupGroup(document, 'Scope', project.row, line(module, modules), line(directory, browse), recursive.row, line(custom, scopes, edit));
		const tab = gitChoice(document, 'checkbox', 'Open in new tab', request.tabs && start?.newTab === true); tab.input.disabled = !request.tabs; tab.row.classList.add('rb-mk-tab');
		const parts = () => { modules.disabled = !module.input.checked; folder.disabled = browse.querySelector('button')!.disabled = recursive.input.disabled = !directory.input.checked; scopes.disabled = edit.disabled = !custom.input.checked; };
		for (const { input } of [project, module, directory, custom]) input.addEventListener('change', parts); for (const input of [one, many]) input.addEventListener('input', () => { at = -1; ready(); state(); });
		const fill = (select: HTMLSelectElement, rows: readonly (readonly [string, string, boolean?])[], chosen?: string) => { select.replaceChildren(...rows.map(([id, text, off]) => { const option = gitPart(document, 'option', '', text); option.value = id; option.disabled = off === true; return option; })); if (chosen !== undefined && rows.some(([id]) => id === chosen)) select.value = chosen; };
		void request.modules.then(list => { fill(modules, list.map(name => [name, name]), start?.module); if (!list.length) module.input.disabled = true; }, () => undefined); void request.scopes.then(list => fill(scopes, list.map(item => [item.id, item.label, item.off]), start?.scope?.id), () => undefined);
		const turn = gitPart(document, 'button', 'rb-dialog-button'); turn.type = 'button'; frame.footer.append(turn);
		const dress = () => { turn.textContent = advanced ? 'Simple' : 'Advanced'; simple.hidden = advanced; large.hidden = context.hidden = match.hidden = !advanced; };
		turn.addEventListener('click', () => { const from = field(); advanced = !advanced; const to = field(); to.value = advanced ? from.value : from.value.replace(/\s*\n\s*/gu, ' '); keep(); dress(); to.focus(); });
		const ask = gitPart(document, 'div', 'rb-mk-ask'), column = gitPart(document, 'div', 'rb-mk-column'); column.append(gitPart(document, 'div', 'rb-gitd-label', 'Enter an XPath expression:'), simple, large, context); ask.append(gitPart(document, 'span', 'rb-gitd-mark codicon codicon-question'), column);
		body.classList.add('rb-mk'); body.append(ask, match, scope, tab.row); dress(); parts(); ready(); state();
		const read = (): XPathQuery => {
			const place: XPathPlace = module.input.checked ? 'module' : directory.input.checked ? 'directory' : custom.input.checked ? 'scope' : 'project';
			return { expression: field().value.trim(), kind: place, ...advanced && each.input.checked ? { each: true } : {}, ...place === 'module' ? { module: modules.value } : place === 'directory' ? { directory: folder.value.trim(), recursive: recursive.input.checked } : place === 'scope' ? { scope: { id: scopes.value, label: scopes.selectedOptions[0]?.textContent ?? '' } } : {}, ...tab.input.checked ? { newTab: true } : {} };
		};
		return { focus: field(), read: () => {
			const query = read(); if (query.kind === 'directory' && !query.directory) { frame.say('Enter a folder.'); folder.focus(); return undefined; }
			frame.accept.disabled = true; void host.run<string>('rocketbrain.markup.checkXPath', query.expression).then(problem => {
				if (problem) { state(); frame.say(problem); field().focus(); return; } saved.history = [query.expression, ...saved.history.filter(item => item !== query.expression)].slice(0, 30); keep(); frame.finish(query);
			}, error => { state(); frame.say(String(error?.message ?? error)); });
			return undefined;
		} };
	});
}

export interface MarkupSource { path: string; folder: string; name: string; base: string; schema?: boolean; elements?: string[]; problem?: string }
interface MarkupMade { exists?: string; file?: string }
// Writes the file and closes the window. A file that is there already is replaced only when that is wanted.
const markupMake = (host: MarkupDialogHost, title: string, command: string, request: object) => async () => {
	const made = await host.run<MarkupMade>(command, request); if (!made?.exists) return;
	if (!await showGitConfirm(host, { title, text: `${made.exists} exists already. Replace it?`, ok: 'Replace', mark: 'question' })) throw Error(`${made.exists} exists already.`); await host.run(command, { ...request, replace: true });
};
// The line above the buttons that says what keeps the window open.
const markupStatus = (document: Document, frame: { say(text?: string): void }) => { const line = gitPart(document, 'div', 'rb-mk-status', 'Status'); line.setAttribute('role', 'status'); return { line, frame: { ...frame, say: (text?: string) => { line.textContent = text ? `Status: ${text}` : 'Status'; line.classList.toggle('rb-mk-wrong', !!text); } } }; };
const markupField = (document: Document, label: string, control: HTMLElement) => { const row = gitField(document, label, control); row.classList.add('rb-mk-field'); return row; };
const pickDocument = (host: MarkupDialogHost, title: string) => (file: string) => host.run<string>('rocketbrain.desktop.pickPath', { open: file, title }).then(value => value ?? undefined);
// The last part of a path, without or with its ending.
const lastName = (path: string) => path.trim().split(/[\\/]/u).at(-1) ?? '';

export async function showGenerateXsd(host: MarkupDialogHost, source: MarkupSource): Promise<void> {
	const document = host.root.ownerDocument, title = 'Generate Schema From Instance Document';
	await gitDialog<true>(host, { title, width: 362, help: true }, (body, frame) => {
		const path = gitInput(document, source.path, 'Instance document path'), name = gitInput(document, `${source.base}.xsd`, 'Result schema file name'), limit = gitInput(document, '10', 'Detect enumerations limit'), status = markupStatus(document, frame); let named = false;
		const design = markupSelect(document, 'Design type', [['types', 'local elements/global complex types'], ['nested', 'local elements/types'], ['elements', 'global elements/local types']]), simple = markupSelect(document, 'Detect simple content type', [['string', 'string'], ['smart', 'smart']]);
		const state = () => { frame.accept.disabled = !path.value.trim() || !name.value.trim() || !/^\d{1,4}$/u.test(limit.value.trim()); status.frame.say(); }, moved = () => { if (!named) name.value = `${lastName(path.value).replace(/\.[^.]*$/u, '')}.xsd`; state(); };
		name.addEventListener('input', () => { named = true; state(); }); path.addEventListener('input', moved); limit.addEventListener('input', state); body.classList.add('rb-mk');
		body.append(markupField(document, 'Instance document path:', gitBrowse(document, path, pickDocument(host, 'XML Document'), moved)), markupField(document, 'Result schema file name:', name), markupField(document, 'Design type:', design), markupField(document, 'Detect simple content type:', simple), markupField(document, 'Detect enumerations limit:', limit), status.line); body.classList.add('rb-mk-wide'); state(); if (source.problem) status.frame.say(source.problem);
		return { read: () => httpTry({ ...status.frame, accept: frame.accept, finish: frame.finish }, path, state, markupMake(host, title, 'rocketbrain.markup.generateXsd', { path: path.value.trim(), name: name.value.trim(), design: design.value, smart: simple.value === 'smart', limit: Number(limit.value) })()) };
	});
}

export async function showGenerateXml(host: MarkupDialogHost, source: MarkupSource): Promise<void> {
	const document = host.root.ownerDocument, title = 'Generate Instance Document From Schema';
	await gitDialog<true>(host, { title, width: 342, help: true }, (body, frame) => {
		let elements = source.elements ?? [], named = false, turn = 0;
		const path = gitInput(document, source.path, 'Schema path'), name = gitInput(document, `${source.name}.xml`, 'Instance document name'), element = gitInput(document, elements[0] ?? '', 'Element name'), status = markupStatus(document, frame), restriction = gitChoice(document, 'checkbox', 'Enable restriction check', true), unique = gitChoice(document, 'checkbox', 'Enable unique check', true);
		const state = () => { frame.accept.disabled = !path.value.trim() || !name.value.trim() || !element.value.trim(); status.frame.say(); };
		// Another schema has other elements.
		const moved = () => { if (!named) name.value = `${lastName(path.value)}.xml`; state(); const own = ++turn; void host.run<MarkupSource>('rocketbrain.markup.about', path.value.trim()).then(found => { if (own !== turn) return; elements = found?.elements ?? []; element.value = elements[0] ?? ''; state(); if (found?.problem || !elements.length) status.frame.say(found?.problem ?? 'The file is not an XML Schema.'); }, error => { if (own === turn) { elements = []; status.frame.say(String(error?.message ?? error)); } }); };
		name.addEventListener('input', () => { named = true; state(); }); path.addEventListener('change', moved); path.addEventListener('input', state); element.addEventListener('input', state); body.classList.add('rb-mk');
		body.append(markupField(document, 'Schema path:', gitBrowse(document, path, pickDocument(host, 'XML Schema'), moved)), markupField(document, 'Instance document name:', name), markupField(document, 'Element name:', markupCombo(document, host, element, 'Elements', () => elements, state)), restriction.row, unique.row, status.line); state(); if (source.problem) status.frame.say(source.problem);
		return { read: () => httpTry({ ...status.frame, accept: frame.accept, finish: frame.finish }, path, state, markupMake(host, title, 'rocketbrain.markup.generateXml', { path: path.value.trim(), name: name.value.trim(), element: element.value.trim(), restriction: restriction.input.checked, unique: unique.input.checked })()) };
	});
}

export async function showConvertSchema(host: MarkupDialogHost, source: MarkupSource): Promise<void> {
	const document = host.root.ownerDocument, title = 'Convert Schema File';
	await gitDialog<true>(host, { title, width: 516 }, (body, frame) => {
		const kinds = ([['rng', 'RELAX NG - XML Syntax'], ['rnc', 'RELAX NG - Compact Syntax'], ['xsd', 'W3C XML Schema'], ['dtd', 'DTD']] as const).map(([id, text], index) => ({ id, ...gitChoice(document, 'radio', text, index === 0, 'rb-convert-kind') })), kind = () => kinds.find(({ input }) => input.checked)!.id;
		const encoding = markupSelect(document, 'Encoding', ['UTF-8', 'UTF-16', 'ISO-8859-1', 'US-ASCII'].map(name => [name, name] as const)), indent = gitInput(document, '4', 'Indent'), width = gitInput(document, '120', 'Line Length'), folder = gitInput(document, source.folder, 'Output Destination'), number = (input: HTMLInputElement, least: number, most: number) => /^\d{1,4}$/u.test(input.value.trim()) && Number(input.value) >= least && Number(input.value) <= most;
		const state = () => { width.disabled = kind() !== 'rnc'; frame.accept.disabled = !folder.value.trim() || !number(indent, 0, 16) || !width.disabled && !number(width, 20, 1000); frame.say(); }; for (const { input } of kinds) input.addEventListener('change', state); for (const input of [indent, width, folder]) input.addEventListener('input', state);
		const more = gitPart(document, 'button', 'rb-dialog-button rb-mk-advanced', 'Advanced…'); more.type = 'button'; more.disabled = true; frame.footer.prepend(more); const halves = gitPart(document, 'div', 'rb-mk-halves');
		halves.append(markupGroup(document, 'Output Type', ...kinds.map(({ row }) => row)), markupGroup(document, 'Output Options', markupField(document, 'Encoding:', encoding), markupField(document, 'Indent:', indent), markupField(document, 'Line Length:', width)));
		const browse = gitBrowse(document, folder, value => host.pickFolder(value), state); browse.classList.add('rb-mk-place'); body.classList.add('rb-mk'); body.append(halves, markupGroup(document, 'Output Destination', browse)); state(); if (source.problem) frame.say(source.problem);
		return { focus: folder, read: () => httpTry(frame, folder, state, markupMake(host, title, 'rocketbrain.markup.convert', { path: source.path, kind: kind(), encoding: encoding.value, indent: Number(indent.value), width: Number(width.value), folder: folder.value.trim() })()) };
	});
}

// ----- Custom folding
export interface CustomRegion { name: string; line: number; column: number; level: number }
const regionMarks = [{ from: /^([^\S\n]*)(?:\/\/+|#+|--+|\/\*+|<!--+|;+|%+)[^\S\n]*region\b(.*)$/iu, to: /^[^\S\n]*(?:\/\/+|#+|--+|\/\*+|<!--+|;+|%+)[^\S\n]*end[^\S\n]?region\b/iu, name: (rest: string) => rest.replace(/(?:\*+\/|--+>)\s*$/u, '').trim() || 'region' },
	{ from: /^([^\S\n]*)(?:\/\/+|#+|--+|\/\*+|<!--+|;+|%+)[^\S\n]*<editor-fold\b(.*)$/iu, to: /^[^\S\n]*(?:\/\/+|#+|--+|\/\*+|<!--+|;+|%+)[^\S\n]*<\/editor-fold\b/iu, name: (rest: string) => /\bdesc\s*=\s*"([^"]*)"/iu.exec(rest)?.[1].trim() || 'editor-fold' }];
/** The regions that comments open and close, in the order of the text. A file uses one kind of mark: the first one found. */
export function customRegions(lines: readonly string[]): CustomRegion[] {
	const mark = regionMarks[lines.map(text => regionMarks.findIndex(({ from }) => from.test(text))).find(index => index >= 0) ?? -1]; if (!mark) return [];
	const found: CustomRegion[] = [], open: CustomRegion[] = [], closed = new Set<CustomRegion>();
	lines.forEach((text, index) => { const start = mark.from.exec(text); if (start) { const region = { name: mark.name(start[2]), line: index + 1, column: start[1].length + 1, level: open.length }; open.push(region); found.push(region); } else if (mark.to.test(text)) { const last = open.pop(); if (last) closed.add(last); } });
	return found.filter(region => closed.has(region));
}
/** A list with a title in the middle of the window. Answers the place of the chosen row. back: gives the focus back to the editor. */
export function showRegionList(root: HTMLElement, title: string, rows: readonly { name: string; level: number }[], back: () => void): Promise<number | undefined> {
	const document = root.ownerDocument, popup = gitPart(document, 'div', 'rb-sql-statement-chooser rb-recent-usages rb-mk-regions'), list = gitPart(document, 'div', 'rb-sql-statement-list'); let chosen = 0;
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', title); list.tabIndex = 0; popup.append(gitPart(document, 'div', 'rb-sql-statement-title', title), list);
	return new Promise(resolve => {
		const finish = (index?: number, isBack = true) => { document.removeEventListener('pointerdown', outside, true); if (popup.isConnected) { popup.remove(); if (isBack) back(); resolve(index); } }, outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		const items = rows.map((row, index) => { const item = gitPart(document, 'div', 'rb-sql-statement-row', row.name); item.setAttribute('role', 'option'); item.style.paddingLeft = `${8 + 12 * row.level}px`; item.addEventListener('mousemove', () => { if (chosen !== index) select(index); }); item.addEventListener('click', () => finish(index)); list.append(item); return item; });
		const select = (index: number) => { chosen = index; items.forEach((item, at) => item.setAttribute('aria-selected', String(at === index))); items[index].scrollIntoView({ block: 'nearest' }); };
		list.addEventListener('keydown', event => { const { key } = event; if (key === 'ArrowDown' || key === 'ArrowUp') select((chosen + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length); else if (key === 'Home') select(0); else if (key === 'End') select(rows.length - 1); else if (key === 'Enter') finish(chosen); else if (key === 'Escape') finish(); else return; event.preventDefault(); event.stopPropagation(); });
		root.append(popup); const view = document.defaultView!; popup.style.left = `${Math.max(4, Math.round((view.innerWidth - popup.offsetWidth) / 2))}px`; popup.style.top = `${Math.max(4, Math.round((view.innerHeight - popup.offsetHeight) / 2))}px`; select(0); list.focus(); document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), back);
	});
}

// ----- Encode XML/HTML Special Characters
// The characters with a name in HTML 4: those of Latin-1 from 160 on in their order, then the others with their code.
const latinNames = 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const otherNames = 'OElig 338 oelig 339 Scaron 352 scaron 353 Yuml 376 fnof 402 circ 710 tilde 732 Alpha 913 Beta 914 Gamma 915 Delta 916 Epsilon 917 Zeta 918 Eta 919 Theta 920 Iota 921 Kappa 922 Lambda 923 Mu 924 Nu 925 Xi 926 Omicron 927 Pi 928 Rho 929 Sigma 931 Tau 932 Upsilon 933 Phi 934 Chi 935 Psi 936 Omega 937 alpha 945 beta 946 gamma 947 delta 948 epsilon 949 zeta 950 eta 951 theta 952 iota 953 kappa 954 lambda 955 mu 956 nu 957 xi 958 omicron 959 pi 960 rho 961 sigmaf 962 sigma 963 tau 964 upsilon 965 phi 966 chi 967 psi 968 omega 969 thetasym 977 upsih 978 piv 982 '
	+ 'ensp 8194 emsp 8195 thinsp 8201 zwnj 8204 zwj 8205 lrm 8206 rlm 8207 ndash 8211 mdash 8212 lsquo 8216 rsquo 8217 sbquo 8218 ldquo 8220 rdquo 8221 bdquo 8222 dagger 8224 Dagger 8225 bull 8226 hellip 8230 permil 8240 prime 8242 Prime 8243 lsaquo 8249 rsaquo 8250 oline 8254 frasl 8260 euro 8364 image 8465 weierp 8472 real 8476 trade 8482 alefsym 8501 larr 8592 uarr 8593 rarr 8594 darr 8595 harr 8596 crarr 8629 lArr 8656 uArr 8657 rArr 8658 dArr 8659 hArr 8660 forall 8704 part 8706 exist 8707 empty 8709 nabla 8711 isin 8712 notin 8713 ni 8715 prod 8719 sum 8721 minus 8722 lowast 8727 radic 8730 prop 8733 infin 8734 ang 8736 and 8743 or 8744 cap 8745 cup 8746 int 8747 there4 8756 sim 8764 cong 8773 asymp 8776 ne 8800 equiv 8801 le 8804 ge 8805 sub 8834 sup 8835 nsub 8836 sube 8838 supe 8839 oplus 8853 otimes 8855 perp 8869 sdot 8901 lceil 8968 rceil 8969 lfloor 8970 rfloor 8971 loz 9674 spades 9824 clubs 9827 hearts 9829 diams 9830';
let markupNames: Map<string, string> | undefined;
export const markupCharacterNames = (): Map<string, string> => markupNames ??= new Map([...latinNames.split(' ').map((name, index): [string, string] => [String.fromCharCode(160 + index), name]), ...otherNames.split(' ').flatMap((name, index, all): [string, string][] => index % 2 ? [] : [[String.fromCharCode(Number(all[index + 1])), name]]), ['"', 'quot'], ['<', 'lt'], ['>', 'gt'], ['&', 'amp'], ['\'', 'apos']]);
const encodeText = (text: string) => text.replace(/&(?:#\d+|#x[\da-f]+|[a-z_:][\w:.-]*);|[^\x20!#$%(-;=?-~\s]|[    ]/giu, part => part.length > 1 && part[0] === '&' ? part : markupCharacterNames().has(part) ? `&${markupCharacterNames().get(part)};` : part);
/** A stretch of an XML or HTML text with the special characters of its texts and attribute values written by their names. */
export function encodeMarkup(text: string, from = 0, to = text.length, html = false): string {
	const part = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<![a-z](?:"[^"]*"|'[^']*'|\[[\s\S]*?\]\s*(?=>)|[^"'[>])*>?|<\/[a-z_:][^>]*>?|<[a-z_:](?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^"'>])*>?/giu; let out = '', at = 0;
	const put = (start: number, end: number, change: (value: string) => string) => { const first = Math.max(start, from), last = Math.min(end, to); if (first < last) out += change(text.slice(first, last)); }, same = (value: string) => value;
	for (let found = part.exec(text); found && at < to; found = part.exec(text)) {
		const start = found.index, tag = found[0]; put(at, start, encodeText); at = start + tag.length;
		if (!/^<[a-z_:]/iu.test(tag)) { put(start, at, same); continue; }
		let inside = 0; for (const value of tag.matchAll(/(=\s*)("[^"]*"?|'[^']*'?)/gu)) { const open = value.index + value[1].length + 1, shut = value.index + value[0].length - (value[2].length > 1 && value[2].at(-1) === value[2][0] ? 1 : 0); put(start + inside, start + open, same); put(start + open, start + shut, encodeText); inside = shut; } put(start + inside, at, same);
		// The text of a script or a style sheet is not markup.
		const raw = html && /^<(script|style)\b/iu.exec(tag)?.[1]; if (raw && !tag.endsWith('/>')) { const rest = text.slice(at).search(new RegExp(`</${raw}\\b`, 'iu')), end = rest < 0 ? text.length : at + rest; put(at, end, same); at = part.lastIndex = end; }
	}
	put(at, text.length, encodeText); return out;
}
// END ROCKETBRAIN MARKUP WINDOWS
