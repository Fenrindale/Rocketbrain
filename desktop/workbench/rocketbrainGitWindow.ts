import { createGitTree, gitButton, gitCount, gitFileRows, gitPart, gitShortId, gitThrough, gitTreeLeaves, showGitConfirm, showGitPaths, showGitPeriod } from './rocketbrainGitDialogs.js';
import type { GitFile, GitTreeRow } from './rocketbrainGitDialogs.js';
import { createGitActions } from './rocketbrainGitMenus.js';
import type { GitCommit, GitMark, GitPlace, GitRepo, GitWindowHost } from './rocketbrainGitMenus.js';
import { historySettingRows } from './rocketbrainLocalHistory.js';
import type { HistoryDiffOptions, HistorySide } from './rocketbrainLocalHistory.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT WINDOW
// The Git tool window as IntelliJ IDEA and DataGrip 2026.3 lay it out: tabs in the header, and in a Log tab the branches with their
// toolbar, the commits with their graph and filters, the changed files and the details of the selected commits
// (docs/desktop-02950-git-window.md). src/vcs/git-window-vscode.js answers its questions.

interface GitLine { a: number; b?: number; arrow?: 'up' | 'down'; color: number; dotted?: boolean; starts?: boolean; ends?: boolean }
interface GitRow extends GitCommit { row: number; place: number; color: number; width: number; lines: GitLine[]; email: string; committer: string; date: string; committed: string; faded: boolean; links?: { text: string; url?: string }[] }
// What Git says of the signature of a commit, by the letter of %G?.
interface GitSignature { state: string; signer: string; key: string }
interface GitFilters { text?: string; regex?: boolean; matchCase?: boolean; branches?: string[]; users?: string[]; after?: string; before?: string; period?: string; paths?: string[] }
interface GitDetails extends GitCommit { email: string; authored: string; committer: string; committerEmail: string; committed: string; message: string; issues: { text: string; url?: string }[] | null; files: GitFile[]; parentFiles: { parent: string; files: GitFile[] }[] | null; parentIds: string[] }
interface GitViewOptions { compact: boolean; tagNames: boolean; longEdges: boolean; timestamp: boolean; left: boolean; author: boolean; hash: boolean; date: boolean; mine: boolean; merges: boolean; current: boolean; cherry: boolean;
	sort: 'date' | 'topo'; firstParent: boolean; noMerges: boolean; click: 'filter' | 'navigate' | ''; folders: boolean; tags: boolean; directory: boolean; module: boolean; details: boolean; branches: boolean; toParents: boolean;
	signed: boolean; historySigned: boolean; historyDetails: boolean; historyDetailsSize: number; historyTimestamp: boolean; historyAuthor: boolean; historyHash: boolean; historyDate: boolean; historyPreview: boolean; historyPreviewBottom: boolean; historyPreviewSize: number; preview: boolean; previewSize: number;
	widths: { branches: number; files: number; details: number }; softWrap: boolean; scrollToEnd: boolean; searches: string[]; people: string[]; update?: unknown; dropQuietly?: unknown; repository?: string }
const gitViewDefaults: GitViewOptions = { compact: true, tagNames: false, longEdges: false, timestamp: false, left: false, author: true, hash: false, date: true, mine: true, merges: true, current: true, cherry: false,
	sort: 'date', firstParent: false, noMerges: false, click: '', folders: true, tags: true, directory: true, module: true, details: true, branches: true, toParents: false,
	signed: false, historySigned: false, historyDetails: false, historyDetailsSize: 180, historyTimestamp: false, historyAuthor: true, historyHash: false, historyDate: true, historyPreview: true, historyPreviewBottom: false, historyPreviewSize: 390, preview: false, previewSize: 390,
	widths: { branches: 378, files: 266, details: 250 }, softWrap: false, scrollToEnd: true, searches: [], people: [] };
export const gitWindowStorageKey = 'rocketbrain.workbench.gitWindow.v1';
const gitRowHeight = 26;
const gitColors = { head: '#e8bf6a', local: '#57a64a', remote: '#a571e6', tag: '#8c8f94' };

export function readGitView(raw: string | null): GitViewOptions {
	let saved: Partial<GitViewOptions> = {};
	try { const value = JSON.parse(raw ?? '{}'); if (value && typeof value === 'object' && !Array.isArray(value)) saved = value; } catch { /* Start again with the usual view. */ }
	const view = { ...gitViewDefaults, ...Object.fromEntries(Object.entries(saved).filter(([key, value]) => !(key in gitViewDefaults) || typeof value === typeof gitViewDefaults[key as keyof GitViewOptions] && Array.isArray(value) === Array.isArray(gitViewDefaults[key as keyof GitViewOptions]))) } as GitViewOptions;
	const width = (value: unknown, usual: number) => typeof value === 'number' && value >= 80 && value <= 2000 ? value : usual;
	view.widths = { branches: width(view.widths?.branches, 378), files: width(view.widths?.files, 266), details: width(view.widths?.details, 250) };
	return view;
}
// Today and Yesterday have their word, the last hour its minutes, other days their date.
export function gitWhen(iso: string, now = new Date(), locale?: string): string {
	const date = new Date(iso), minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
	if (Number.isNaN(date.getTime())) return '';
	if (minutes >= 0 && minutes < 60) return minutes < 1 ? 'Moments ago' : minutes === 1 ? 'A minute ago' : `${minutes} minutes ago`;
	const time = gitTime(date, locale), day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime(), days = Math.round((day(now) - day(date)) / 864e5);
	return days === 0 ? `Today ${time}` : days === 1 ? `Yesterday ${time}` : `${gitDay(date)} ${time}`;
}
const gitTime = (date: Date, locale?: string) => new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date);
const gitDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const gitLineColor = (line: number) => `hsl(${(line * 137 + 163) % 360} 42% 52%)`;
// The name of a Log tab tells its filters.
export function gitLogTitle(filters: GitFilters): string {
	const rest = [...filters.branches ?? [], ...filters.users ?? [], ...filters.period ? [filters.period] : filters.after || filters.before ? [[filters.after?.slice(0, 10), filters.before?.slice(0, 10)].join('..')] : [], ...filters.paths?.map(path => path.split('/').at(-1)!) ?? []], text = filters.text?.trim();
	if (text && filters.users?.length && rest.length === filters.users.length) return `Log: containing "${text}" by ${filters.users.join(', ')}`;
	const parts = [...text ? [`"${text}"`] : [], ...rest];
	return parts.length ? `Log: ${parts.join(', ')}` : 'Log';
}
// The label beside a commit's marks. A local branch and its remote one at the same commit share a label.
export function gitMarkLabels(marks: readonly GitMark[], tagNames: boolean): string[] {
	const labels: string[] = [], used = new Set<string>();
	for (const mark of marks.filter(item => item.kind === 'local')) {
		const remote = marks.find(item => item.kind === 'remote' && (item.name === mark.upstream || item.name.slice(item.name.indexOf('/') + 1) === mark.name));
		if (remote) used.add(remote.name);
		labels.push(remote ? `${remote.name.slice(0, remote.name.indexOf('/'))} & ${mark.name}` : mark.name);
	}
	for (const mark of marks) if (mark.kind === 'remote' && !used.has(mark.name)) labels.push(mark.name);
	if (marks.some(mark => mark.kind === 'head') && !marks.some(mark => mark.kind === 'local' && mark.current)) labels.unshift('HEAD');
	if (tagNames) labels.push(...marks.filter(mark => mark.kind === 'tag').map(mark => mark.name));
	return labels;
}
const gitMarkOrder = ['tag', 'remote', 'local', 'head'];
function gitMarkIcons(document: Document, marks: readonly GitMark[]): HTMLElement[] {
	const all = marks.some(mark => mark.current) ? [...marks, { kind: 'head' as const, name: 'HEAD' }] : [...marks];
	return all.sort((a, b) => gitMarkOrder.indexOf(a.kind) - gitMarkOrder.indexOf(b.kind)).map(mark => { const icon = gitPart(document, 'span', 'rb-gitw-mark codicon codicon-tag'); icon.style.color = gitColors[mark.kind]; icon.title = mark.name; return icon; });
}

// The branch tree: HEAD, Local, Remote and Tags. Favorites stand first, then folders, then the rest by name.
export function gitBranchRows(repo: GitRepo, options: { folders: boolean; tags: boolean; query?: string; mine?: ReadonlySet<string> | null; recent?: boolean; right?: boolean }): GitTreeRow[] {
	const { refs, favorites } = repo, query = options.query?.trim().toLowerCase() ?? '', stars = new Set(favorites);
	const fits = (name: string) => !query || name.toLowerCase().includes(query);
	const leaf = (mark: GitMark, text: string): GitTreeRow => {
		const local = mark.kind === 'local' ? refs.local.find(item => item.name === mark.name) : undefined, here = !!local?.current;
		const parts = [...local?.behind ? [{ text: `↙${local.behind}`, color: 'var(--vscode-textLink-foreground)' }] : [], ...local?.ahead ? [{ text: `↗${local.ahead}`, color: gitColors.local }] : []];
		return { key: `${mark.kind}:${mark.name}`, text, icon: mark.kind === 'tag' || here ? 'tag' : stars.has(mark.name) ? 'star-full' : 'git-branch', color: here ? gitColors.head : mark.kind !== 'tag' && stars.has(mark.name) ? gitColors.head : undefined,
			parts: parts.length ? parts : undefined, data: mark, ...options.right ? { right: local?.upstream ?? undefined, arrow: true } : {} };
	};
	const tree = (marks: GitMark[], cut: (mark: GitMark) => string, id: string): GitTreeRow[] => {
		const first = (mark: GitMark) => mark.current ? 0 : stars.has(mark.name) && mark.kind !== 'tag' ? 1 : 2, sort = (list: GitMark[]) => list.sort((a, b) => first(a) - first(b) || cut(a).localeCompare(cut(b)));
		const build = (list: GitMark[], at: string): GitTreeRow[] => {
			const folders = new Map<string, GitMark[]>(), own: GitMark[] = [];
			for (const mark of list) { const rest = cut(mark).slice(at.length), slash = options.folders ? rest.indexOf('/') : -1; if (slash < 0) own.push(mark); else folders.set(rest.slice(0, slash), [...folders.get(rest.slice(0, slash)) ?? [], mark]); }
			const rows = sort(own).map(mark => ({ mark, row: leaf(mark, cut(mark).slice(at.length)) })), loved = rows.filter(item => first(item.mark) < 2), others = rows.filter(item => first(item.mark) === 2);
			return [...loved.map(item => item.row), ...[...folders].sort(([a], [b]) => a.localeCompare(b)).map(([name, inside]) => ({ key: `${id}${at}${name}/`, text: name, icon: 'folder', rows: build(inside, `${at}${name}/`), data: { folder: true } })), ...others.map(item => item.row)];
		};
		return build(marks, '');
	};
	const wanted = (mark: GitMark) => fits(mark.name) && (!options.mine || options.mine.has(`${mark.kind}:${mark.name}`));
	const local = refs.local.map(item => ({ kind: 'local' as const, name: item.name, current: item.current })).filter(wanted), remote = refs.remote.map(item => ({ kind: 'remote' as const, name: item.name, remote: item.remote })).filter(wanted), tags = options.tags ? refs.tags.map(item => ({ kind: 'tag' as const, name: item.name })).filter(wanted) : [];
	const owners = [...new Set(remote.map(item => item.remote))].sort(), recent = options.recent ? repo.recent.map(name => local.find(item => item.name === name)).filter((item): item is typeof local[number] => !!item) : [];
	const group = (key: string, text: string, rows: GitTreeRow[]): GitTreeRow[] => rows.length ? [{ key, text, rows, data: { group: key } }] : [];
	return [...!options.right && refs.head && !options.mine && fits('HEAD (Current Branch)') ? [{ key: 'head', text: 'HEAD (Current Branch)', data: { kind: 'head', name: 'HEAD' } satisfies GitMark }] : [],
		...group('recent', 'Recent', tree(recent, mark => mark.name, 'recent/').map(row => gitRekey(row, 'recent|'))), ...group('local', 'Local', tree(local, mark => mark.name, 'local/')),
		...group('remote', 'Remote', owners.map(owner => ({ key: `remote/${owner}`, text: owner, icon: 'folder', data: { remote: owner }, rows: tree(remote.filter(item => item.remote === owner), mark => mark.name.slice(owner.length + 1), `remote/${owner}/`) }))),
		...group('tags', 'Tags', tree(tags, mark => mark.name, 'tags/'))];
}
const gitRekey = (row: GitTreeRow, prefix: string): GitTreeRow => ({ ...row, key: prefix + row.key, ...row.rows ? { rows: row.rows.map(item => gitRekey(item, prefix)) } : {} });
const isGitMark = (data: unknown): data is GitMark => !!data && typeof (data as GitMark).kind === 'string';

// A small popup at a button: text to enter, several values or one.
function showGitPopup(host: GitWindowHost, anchor: HTMLElement, options: { label: string; caption?: string; note?: string; value?: string; area?: boolean; width: number }, done: (value: string) => Promise<boolean> | boolean): void {
	const document = host.root.ownerDocument, popup = gitPart(document, 'div', 'rb-gitw-popup'), box = anchor.getBoundingClientRect(), input = gitPart(document, options.area ? 'textarea' : 'input', 'rb-dialog-input') as HTMLInputElement | HTMLTextAreaElement;
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', options.label); popup.style.width = `${options.width}px`;
	input.value = options.value ?? ''; input.setAttribute('aria-label', options.label); input.spellcheck = false;
	popup.append(...options.caption ? [gitPart(document, 'div', 'rb-gitw-popup-caption', options.caption)] : [], input, ...options.note ? [gitPart(document, 'div', 'rb-gitw-popup-note', options.note)] : []);
	const close = () => { popup.remove(); document.removeEventListener('pointerdown', outside, true); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	input.addEventListener('keydown', event => {
		const key = event as KeyboardEvent; key.stopPropagation();
		if (key.key === 'Escape') { key.preventDefault(); close(); anchor.focus(); }
		else if (key.key === 'Enter' && (!options.area || key.ctrlKey)) { key.preventDefault(); void Promise.resolve(done(input.value)).then(good => { if (good) close(); else input.classList.add('rb-gitw-wrong'); }); }
	});
	input.addEventListener('input', () => input.classList.remove('rb-gitw-wrong'));
	host.root.append(popup);
	const view = document.defaultView!;
	popup.style.left = `${Math.max(8, Math.min(box.left, view.innerWidth - options.width - 12))}px`; popup.style.top = `${Math.min(box.bottom + 4, view.innerHeight - popup.offsetHeight - 8)}px`;
	document.addEventListener('pointerdown', outside, true); endWithFocus(popup, close, () => anchor.focus()); input.focus(); input.select();
}
// The line between two panes.
export function gitSash(document: Document, vertical: boolean, start: () => number, move: (size: number) => void, end: () => void, back = false): HTMLElement {
	const sash = gitPart(document, 'div', `rb-gitw-sash${vertical ? '' : ' rb-gitw-sash-flat'}`);
	sash.setAttribute('role', 'separator'); sash.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
	sash.addEventListener('pointerdown', event => {
		if (event.button) return;
		event.preventDefault(); sash.setPointerCapture(event.pointerId);
		const at = vertical ? event.clientX : event.clientY, size = start();
		const moving = (next: PointerEvent) => move(size + ((vertical ? next.clientX : next.clientY) - at) * (back ? -1 : 1));
		const stop = () => { sash.removeEventListener('pointermove', moving); sash.removeEventListener('pointerup', stop); sash.removeEventListener('pointercancel', stop); end(); };
		sash.addEventListener('pointermove', moving); sash.addEventListener('pointerup', stop); sash.addEventListener('pointercancel', stop);
	});
	return sash;
}

// The signs of the GPG Signature column.
const gitSignatures: Record<string, [icon: string, color: string, text: string]> = { G: ['verified-filled', 'var(--vscode-charts-green, #57a64a)', 'Good signature'], U: ['verified', 'var(--vscode-charts-green, #57a64a)', 'Good signature by a key that is not trusted'],
	X: ['warning', 'var(--vscode-charts-yellow, #e8bf6a)', 'Good signature that has expired'], Y: ['warning', 'var(--vscode-charts-yellow, #e8bf6a)', 'Good signature by a key that has expired'], R: ['error', 'var(--vscode-charts-red, #f75464)', 'Good signature by a key that was revoked'],
	B: ['error', 'var(--vscode-charts-red, #f75464)', 'Bad signature'], E: ['unverified', 'var(--vscode-descriptionForeground)', 'The signature could not be checked'] };
type GitShared = { host: GitWindowHost; view: GitViewOptions; actions: ReturnType<typeof createGitActions>; repo(): GitRepo | undefined; ask<T>(op: string, details?: object): Promise<T>; save(): void; redraw(): void };

// The list of commits. Only the rows in sight exist; the graph is one drawing over them.
function createGitTable(shared: GitShared, options: { id: string; label: string; history?: boolean; none?: string; empty?(box: HTMLElement): void; select(rows: GitRow[]): void; open?(row: GitRow): void; text?(): GitFilters; fold?(row: GitRow): void; linear?(): boolean; expand?(): Promise<void> }) {
	const { host, view } = shared, document = host.root.ownerDocument;
	const node = gitPart(document, 'div', `rb-gitw-table${options.history ? ' rb-gitw-history' : ''}`), space = gitPart(document, 'div', 'rb-gitw-space'), rows = gitPart(document, 'div', 'rb-gitw-rows'), blank = gitPart(document, 'div', 'rb-gitw-blank');
	const graph = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); graph.setAttribute('class', 'rb-gitw-graph'); graph.setAttribute('aria-hidden', 'true');
	node.tabIndex = 0; node.setAttribute('role', 'listbox'); node.setAttribute('aria-label', options.label); node.setAttribute('aria-multiselectable', 'true'); blank.hidden = true;
	space.append(rows, graph); node.append(space, blank);
	let known = new Map<number, GitRow>(), count = 0, usual = 1, head = -1, chosen = new Set<string>(), lead = -1, anchor = -1, ticket = 0, frame = 0, loaded = false, failure = '', pressed: string | undefined, isSigning = false;
	// The links of the titles that are drawn, and the signatures that Git told of.
	const links = new Map<string, () => void>(), signatures = new Map<string, GitSignature | undefined>(), isSigned = () => options.history ? view.historySigned : view.signed;
	const sign = (row: GitRow) => {
		const box = gitPart(document, 'span', 'rb-gitw-signed'), found = signatures.get(row.id), look = found && (gitSignatures[found.state] ?? gitSignatures.E); if (!look) return box;
		const icon = gitPart(document, 'span', `codicon codicon-${look[0]}`); icon.style.color = look[1]; icon.setAttribute('aria-label', look[2]); box.title = [look[2], found.signer, found.key].filter(Boolean).join('\n'); box.append(icon); return box;
	};
	// Git starts a program for each signed commit, so only the rows in sight ask.
	const askSignatures = (ids: string[]) => {
		if (isSigning || !ids.length) return; isSigning = true;
		void shared.ask<Record<string, GitSignature>>('signatures', { ids }).catch((): Record<string, GitSignature> => ({})).then(found => { for (const id of ids) signatures.set(id, found[id]); isSigning = false; later(); });
	};
	const fetch = async (from: number, to: number) => {
		const wanted: Promise<GitRow[]>[] = [], now = ticket;
		for (let at = Math.floor(Math.max(0, from) / 100) * 100; at <= Math.min(to, count - 1); at += 100) if (!known.has(at)) wanted.push(shared.ask<GitRow[]>('rows', { tab: options.id, from: at, to: at + 99, longEdges: view.longEdges }));
		if (!wanted.length) return false;
		for (const list of await Promise.all(wanted)) if (now === ticket) for (const row of list) known.set(row.row, row);
		return now === ticket;
	};
	const mark = (text: string): Node[] => {
		const filters = options.text?.(), find = filters?.text?.trim(); if (!find) return [document.createTextNode(text)];
		let test: RegExp; try { test = new RegExp(filters!.regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), filters!.matchCase ? 'g' : 'gi'); } catch { return [document.createTextNode(text)]; }
		const nodes: Node[] = []; let at = 0;
		for (const found of text.matchAll(test)) { if (!found[0]) break; nodes.push(document.createTextNode(text.slice(at, found.index)), gitPart(document, 'mark', '', found[0])); at = found.index + found[0].length; }
		nodes.push(document.createTextNode(text.slice(at))); return nodes;
	};
	// The title with its links: the issues of Settings > Version Control > Issue Navigation, and the word of a commit that folds into another one.
	const titled = (row: GitRow): Node[] => {
		const fold = options.fold && /^(?:fixup|squash|amend)!/u.exec(row.subject)?.[0], [first, ...rest] = row.links ?? [{ text: row.subject }];
		const parts: { text: string; url?: string; isFold?: boolean }[] = fold && !first.url && first.text.startsWith(fold) ? [{ text: fold, isFold: true }, { text: first.text.slice(fold.length) }, ...rest] : [first, ...rest];
		return parts.flatMap((part, index) => {
			if (!part.url && !part.isFold) return mark(part.text);
			const link = gitPart(document, 'span', 'rb-gitw-title-link'), key = `${row.id}|${index}`; link.dataset.link = key; link.append(...mark(part.text)); link.title = part.url ?? 'Go to the commit that this one is for';
			links.set(key, part.isFold ? () => options.fold!(row) : () => void shared.ask('openIssue', { url: part.url }).catch(error => host.notify('error', 'The link could not be opened', (error as Error).message))); return [link];
		});
	};
	const labels = (row: GitRow) => {
		const box = gitPart(document, 'span', 'rb-gitw-refs'); if (!row.refs.length) return box;
		const names = gitMarkLabels(row.refs, view.tagNames), icons = gitPart(document, 'span', 'rb-gitw-marks'); icons.append(...gitMarkIcons(document, row.refs)); box.append(icons);
		if (names.length) box.append(gitPart(document, 'span', 'rb-gitw-ref-name', view.compact ? names[0] : names.join(', ')));
		box.title = row.refs.map(item => item.name).join('\n'); return box;
	};
	const draw = () => {
		frame = 0;
		const height = node.clientHeight, from = Math.max(0, Math.floor(node.scrollTop / gitRowHeight) - 4), to = Math.min(count - 1, Math.ceil((node.scrollTop + height) / gitRowHeight) + 4), now = new Date(), me = shared.repo()?.user;
		space.style.height = `${count * gitRowHeight}px`; rows.style.top = graph.style.top = `${from * gitRowHeight}px`;
		const list: HTMLElement[] = [], parts: SVGElement[] = [], shape = (tag: 'path' | 'circle', values: Record<string, string | number>) => { const item = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [name, value] of Object.entries(values)) item.setAttribute(name, String(value)); parts.push(item); }, path = (d: string, stroke: string, more: Record<string, string> = {}) => shape('path', { d, stroke, ...more }); let widest = 1, hole = false; const unsigned: string[] = []; links.clear();
		for (let index = from; index <= to; index++) {
			const row = known.get(index), line = gitPart(document, 'div', 'rb-gitw-commit');
			line.dataset.row = String(index); list.push(line); if (!row) { hole = true; continue; }
			line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(chosen.has(row.id))); line.setAttribute('aria-label', `${row.subject}, ${row.author}`);
			line.classList.toggle('rb-gitw-here', view.current && row.current); line.classList.toggle('rb-gitw-merge', view.merges && row.parents > 1 || row.faded);
			line.classList.toggle('rb-gitw-mine', view.mine && !!me && (row.email === me.email && !!me.email || row.author === me.name));
			const subject = gitPart(document, 'span', 'rb-gitw-subject'), title = gitPart(document, 'span', 'rb-gitw-title'), marks = labels(row), author = gitPart(document, 'span', 'rb-gitw-author', row.author + (row.committer !== row.author ? '*' : '')), when = gitPart(document, 'span', 'rb-gitw-date', gitWhen((options.history ? view.historyTimestamp : view.timestamp) ? row.committed : row.date, now));
			if (isSigned() && !signatures.has(row.id)) unsigned.push(row.id); title.append(...titled(row)); title.title = row.subject; author.title = `${row.author} <${row.email}>`;
			if (options.history) { subject.append(title, marks); line.append(...view.historyAuthor ? [author] : [], ...view.historyHash ? [gitPart(document, 'span', 'rb-gitw-hash', gitShortId(row.id))] : [], ...view.historyDate ? [when] : [], subject, ...view.historySigned ? [sign(row)] : []); }
			else {
				subject.style.paddingLeft = `${10 + 19 * Math.max(row.width, usual)}px`; subject.append(...view.left ? [marks, title] : [title, marks]);
				line.append(subject, ...view.author ? [author] : [], ...view.hash ? [gitPart(document, 'span', 'rb-gitw-hash', gitShortId(row.id))] : [], ...view.date ? [when] : [], ...view.signed ? [sign(row)] : []);
			}
			const x = (place: number) => 18 + 17 * place, y = (index - from) * gitRowHeight + 13, color = gitLineColor(row.color);
			if (!options.history) for (const { a, b, arrow, color: own, dotted, starts, ends } of row.lines) {
				widest = Math.max(widest, a + 1, (b ?? 0) + 1); const tint = gitLineColor(own);
				if (arrow) { const tip = arrow === 'down' ? y + 10 : y - 10, wing = arrow === 'down' ? tip - 7 : tip + 7; path(`M${x(a)} ${y}V${tip}M${x(a) - 5} ${wing}L${x(a)} ${tip}L${x(a) + 5} ${wing}`, tint); }
				else if (dotted) { if (starts) path(`M${x(a)} ${y + 4}v5`, tint); if (ends) path(`M${x(b!)} ${y + gitRowHeight - 9}v5`, tint); if (!starts && !ends) path(`M${x(a)} ${y}L${x(b!)} ${y + gitRowHeight}`, tint, { 'stroke-dasharray': '2 3' }); }
				else path(`M${x(a)} ${y}L${x(b!)} ${y + gitRowHeight}`, tint);
			}
			const at = row.place;
			if (row.head && !options.history) { shape('circle', { class: 'rb-gitw-ring', cx: x(at), cy: y, r: 6, stroke: color }); shape('circle', { cx: x(at), cy: y, r: 3, fill: color }); }
			else if (!options.history) shape('circle', { cx: x(at), cy: y, r: 4.5, fill: color });
		}
		rows.replaceChildren(...list); graph.setAttribute('width', String(18 + 17 * widest)); graph.setAttribute('height', String(Math.max(0, to - from + 1) * gitRowHeight)); graph.replaceChildren(...parts);
		blank.hidden = count > 0 || !loaded; if (!blank.hidden) { blank.replaceChildren(); if (failure) blank.append(gitPart(document, 'div', '', failure)); else if (options.empty) options.empty(blank); else blank.append(gitPart(document, 'div', '', options.none ?? 'No commits')); }
		if (hole) void fetch(from, to).then(done => done && later(), () => undefined); askSignatures(unsigned);
	};
	const later = () => { frame ||= document.defaultView!.requestAnimationFrame(draw); };
	const picked = () => [...known.values()].filter(row => chosen.has(row.id)).sort((a, b) => a.row - b.row);
	const reveal = (row: number, middle = false) => {
		const top = row * gitRowHeight, height = node.clientHeight;
		if (middle && (top < node.scrollTop || top + gitRowHeight > node.scrollTop + height)) node.scrollTop = Math.max(0, top - height / 2 + gitRowHeight); else if (top < node.scrollTop) node.scrollTop = top; else if (top + gitRowHeight > node.scrollTop + height) node.scrollTop = top + gitRowHeight - height;
	};
	const choose = async (row: number, event?: { ctrlKey: boolean; shiftKey: boolean }, middle = false) => {
		if (row < 0 || row >= count) return;
		if (event?.shiftKey && anchor >= 0) {
			const [a, b] = [anchor, row].sort((x, y) => x - y), end = Math.min(b, a + 999); await fetch(a, end);
			chosen = new Set(); for (let index = a; index <= end; index++) { const item = known.get(index); if (item) chosen.add(item.id); }
		} else {
			await fetch(row, row); const item = known.get(row); if (!item) return;
			if (event?.ctrlKey) { if (!chosen.delete(item.id)) chosen.add(item.id); } else chosen = new Set([item.id]); anchor = row;
		}
		lead = row; reveal(row, middle); draw(); options.select(picked());
	};
	const walk = async (to: 'parent' | 'child') => { const { row } = await shared.ask<{ row: number }>('step', { tab: options.id, row: lead, to }); if (row >= 0) await choose(row, undefined, true); };
	const menu = (point: { x: number; y: number }) => { const list = picked(); if (list.length) host.menu(point, 'Commit', shared.actions.commitMenu(list, list.length === 1 ? { child: lead > 0 ? () => void walk('child') : undefined, parent: list[0].parents ? () => void walk('parent') : undefined } : {})); };
	const rowOf = (event: Event) => Number((event.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row ?? -1);
	node.addEventListener('scroll', later, { passive: true });
	// Drawing the rows again takes the pressed one away, and the focus with it.
	const linkOf = (event: Event) => (event.target as HTMLElement).closest<HTMLElement>('[data-link]')?.dataset.link;
	rows.addEventListener('mousedown', event => { const row = rowOf(event), item = known.get(row); pressed = event.button || event.ctrlKey || event.shiftKey ? undefined : linkOf(event); event.preventDefault(); node.focus({ preventScroll: true }); if (row < 0 || event.button === 2 && item && chosen.has(item.id)) return; void choose(row, event.button === 0 ? event : undefined); });
	// The press draws the rows again, so the link is found by its key.
	rows.addEventListener('mouseup', event => { const key = pressed; pressed = undefined; if (key && linkOf(event) === key) links.get(key)?.(); });
	rows.addEventListener('dblclick', event => { const item = known.get(rowOf(event)); if (item) options.open?.(item); });
	node.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); const row = rowOf(event); if (row >= 0) void Promise.resolve(known.get(row) && chosen.has(known.get(row)!.id) ? undefined : choose(row)).then(() => menu({ x: event.clientX, y: event.clientY })); });
	node.addEventListener('keydown', event => {
		const page = Math.max(1, Math.floor(node.clientHeight / gitRowHeight) - 1), step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page } as Record<string, number>)[event.key], list = picked(), one = list.length === 1 ? list[0] : undefined;
		if (event.altKey && event.ctrlKey && event.shiftKey && event.code === 'KeyC' && list.length) shared.actions.copyRevision(list);
		else if (event.altKey && event.ctrlKey && !event.shiftKey && event.code === 'KeyN' && one) void shared.actions.newBranch(one.id, gitShortId(one.id));
		else if (event.altKey || event.metaKey) return;
		else if (step) void choose(Math.max(0, Math.min(count - 1, lead < 0 ? 0 : lead + step)), event.shiftKey ? event : undefined);
		else if (event.key === 'Home') void choose(0, event.shiftKey ? event : undefined); else if (event.key === 'End') void choose(count - 1, event.shiftKey ? event : undefined);
		else if (event.key === 'ArrowLeft' && one) void walk('child'); else if (event.key === 'ArrowRight' && one) void walk('parent');
		else if ((event.key === 'F2' || event.shiftKey && event.key === 'F6') && one && (one.open || one.head)) void shared.actions.reword(one);
		else if (event.key === 'Enter' && one && options.open) options.open(one);
		else if (event.key === 'ContextMenu') { const box = node.getBoundingClientRect(); menu({ x: box.left + 60, y: box.top + (lead + 1) * gitRowHeight - node.scrollTop }); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	const Observer = (document.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver, watcher = Observer ? new Observer(later) : undefined; watcher?.observe(node);
	let reading: Promise<void> | undefined;
	const read = async (filters: GitFilters) => {
			const now = ++ticket;
			try {
				const other = view.cherry ? shared.repo()?.refs.local.find(item => !item.current && filters.branches?.includes(item.name))?.name ?? filters.branches?.[0] : undefined;
				const result = await shared.ask<{ count: number; usual: number; head: number }>('log', { tab: options.id, filters: { ...filters, period: undefined }, options: { sort: view.sort, firstParent: view.firstParent, noMerges: view.noMerges, cherry: other, history: !!options.history, linear: options.linear?.() === true } });
				if (now !== ticket) return;
				const keep = picked().map(row => row.id); known = new Map(); ({ count, usual, head } = result); failure = ''; loaded = true;
				await fetch(Math.floor(node.scrollTop / gitRowHeight), Math.ceil((node.scrollTop + node.clientHeight) / gitRowHeight));
				if (now !== ticket) return;
				const found = new Set<string>(); lead = anchor = -1;
				for (const id of keep.slice(0, 50)) { const { row } = await shared.ask<{ row: number }>('find', { tab: options.id, revision: id }); if (row >= 0) { await fetch(row, row); found.add(id); lead = anchor = row; } }
				if (now !== ticket) return;
				chosen = found; draw(); options.select(picked());
			} catch (error) { if (now === ticket) { count = 0; known = new Map(); loaded = true; failure = (error as Error).message; draw(); } }
	};
	return {
		node, picked, choose, redraw: later, count: () => count,
		load(filters: GitFilters): Promise<void> { const own: Promise<void> = read(filters).finally(() => { if (reading === own) reading = undefined; }); return reading = own; },
		// The list that is being read would take away what is chosen before it is there.
		async go(revision: string): Promise<boolean> { while (reading) await reading;
			const find = () => shared.ask<{ row: number; isHidden?: boolean }>('find', { tab: options.id, revision }); let { row, isHidden } = await find();
			// It is inside of a collapsed branch.
			if (isHidden && options.expand) { await options.expand(); ({ row } = await find()); }
			if (row < 0) return false; await choose(row, undefined, true); return true;
		},
		head: () => head, dispose() { ticket++; watcher?.disconnect(); if (frame) document.defaultView!.cancelAnimationFrame(frame); void shared.ask('close', { tab: options.id }).catch(() => undefined); },
	};
}

// Changed files and commit details at the right of a log.
// kind: a tab of the Changes tool window, with the message alone ('changes', from History for Selection) or the whole details ('paths'); 'about' has
// the details without the files (Show Details of a History tab).
function createGitDetails(shared: GitShared, kind?: 'changes' | 'paths' | 'about') {
	const { host, view, actions } = shared, document = host.root.ownerDocument;
	const node = gitPart(document, 'div', 'rb-gitw-right'), tools = gitPart(document, 'div', 'rb-gitw-tools'), files = gitPart(document, 'div', 'rb-gitw-files'), note = gitPart(document, 'div', 'rb-gitw-blank'), details = gitPart(document, 'div', 'rb-gitw-details');
	details.tabIndex = 0; details.setAttribute('role', 'region'); details.setAttribute('aria-label', 'Commit details'); if (kind) node.classList.add(`rb-gitw-${kind}`);
	let commits: GitDetails[] = [], drawn: GitTreeRow[] = [], ticket = 0, opened = new Set<string>(); const sides = new Map<string, { file: GitFile; id: string; left?: string }>(), closed = new Set<string>();
	const picked = () => tree.picked().filter(row => sides.has(row.key)).map(row => sides.get(row.key)!);
	const diff = (list = picked()) => actions.throughDiff(gitThrough(list, gitTreeLeaves(drawn).flatMap(row => sides.get(row.key) ?? []), item => ({ file: item.file, left: item.left ?? `${item.id}^`, right: item.id })));
	const tree = createGitTree(document, { label: 'Changed files', many: true, closed, select: () => tell(), open: row => { const item = sides.get(row.key); if (item) diff([item]); },
		menu: (rows, point) => { const list = rows.filter(row => sides.has(row.key)).map(row => sides.get(row.key)!); if (list.length) host.menu(point, 'Changed files', actions.fileMenu(list.map(item => item.file), { id: list[0].id, left: list[0].left, single: commits.length === 1 && commits[0].parents < 2, open: commits.length === 1 && shared.repo()?.during === null && openOf(commits[0].id), changes: !!kind, diff: () => diff(list) })); },
		key: event => {
			if (event.ctrlKey && !event.shiftKey && !event.altKey && event.code === 'KeyD') { diff(); return true; }
			const [item] = picked(); if (!kind || event.key !== 'F4' || event.ctrlKey || event.shiftKey || event.altKey || !item || item.file.status === 'D') return false;
			void shared.ask('openLocal', { path: item.file.path }).catch(error => host.notify('error', 'The file could not be opened', (error as Error).message)); return true;
		} });
	const show = gitButton(document, 'diff', 'Show Diff', () => diff()), revert = gitButton(document, 'discard', 'Revert Selected Changes', () => { const list = picked(); if (list.length) void actions.take('revert', list.map(item => item.file), list[0].id, 'Revert Selected Changes'); });
	const history = gitButton(document, 'history', 'History Up to Here', () => { const [item] = picked(); if (item) shared.repo() && historyOf(item.file.path, item.id); }), expand = gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), collapse = gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false));
	const toggle = (title: string, name: 'directory' | 'module' | 'details' | 'preview', key?: string) => ({ title, key, checked: view[name], run: () => { view[name] = !view[name]; shared.save(); shared.redraw(); } });
	const group = [{ caption: 'Group By' }, toggle('Directory', 'directory', 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [toggle('Module', 'module', 'Ctrl+Alt+M')] : []];
	const options = kind ? gitButton(document, 'eye', 'Group By', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Group By', group); }) : gitButton(document, 'eye', 'View Options', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Group By' }, toggle('Directory', 'directory', 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [toggle('Module', 'module', 'Ctrl+Alt+M')] : [], '-', { caption: 'Layout' }, toggle('Show Details', 'details'), choose && host.diff ? toggle('Show Diff Preview', 'preview') : { title: 'Show Diff Preview', checked: false }]); });
	let historyOf: (path: string, id: string) => void = () => undefined, openOf: (id: string) => boolean = () => false, choose: ((item: GitPreviewed | undefined) => void) | undefined;
	const tell = () => { const list = picked(); show.disabled = !sides.size; revert.disabled = !list.length || commits.length !== 1 || commits[0].parents > 1; history.hidden = !commits.length; history.disabled = list.length !== 1; expand.disabled = collapse.disabled = !sides.size && !tree.rows().length; choose?.(current()); };
	// The first of the chosen files, for the preview.
	const current = (): GitPreviewed | undefined => {
		const [item] = picked(), commit = item && commits.find(one => one.id === item.id); if (!item || !commit) return undefined; const left = item.left ?? `${item.id}^`, before = commits.find(one => left === `${one.id}^`);
		return { file: item.file, id: item.id, left, parent: before ? before.parentIds[0] : left, title: `[${gitShortId(item.id)}] ${commit.message.split('\n')[0]} by ${commit.author} on ${gitDay(new Date(commit.authored))}` };
	};
	tools.append(show, revert, history, options, gitPart(document, 'span', 'rb-gitw-fill'), expand, collapse); files.append(tree.node, note);
	const sash = gitSash(document, false, () => details.offsetHeight, size => { view.widths.details = Math.max(80, Math.min(node.offsetHeight - 120, size)); details.style.height = `${view.widths.details}px`; }, shared.save, true);
	node.append(tools, files, sash, details);
	const module = () => host.mode() === 'java' && view.module ? shared.repo()?.name : undefined;
	const link = (text: string, run: () => void, label = text) => { const button = gitPart(document, 'button', 'rb-gitd-link', text); button.type = 'button'; button.setAttribute('aria-label', label); button.addEventListener('click', run); return button; };
	const drawFiles = () => {
		sides.clear(); const rows: GitTreeRow[] = [];
		const add = (list: GitFile[], id: string, left: string | undefined, prefix = '') => { for (const file of list) sides.set(`${prefix}file:${file.path}`, { file, id, left }); return gitFileRows(list, { module: module(), directory: view.directory, id: prefix }); };
		note.replaceChildren(); const [one] = commits;
		if (!commits.length) note.append(gitPart(document, 'div', '', 'Select commit to view changes'));
		else if (commits.length === 1 && one.parents > 1) {
			if (one.parentFiles) {
				rows.push(...one.files.length ? add(one.files, one.id, undefined) : [{ key: 'none', text: 'No merged conflicts' }]);
				one.parentFiles.forEach((side, index) => { const key = `parent${index}|`; if (!opened.has(key)) { opened.add(key); closed.add(key); } rows.push({ key, text: `Changes to ${gitShortId(side.parent)}`, detail: gitCount(side.files.length, 'file'), rows: add(side.files, one.id, side.parent, key) }); });
			} else if (one.files.length) rows.push(...add(one.files, one.id, undefined));
			else note.append(gitPart(document, 'div', '', 'No merged conflicts.'), link('Show changes to parents', () => { view.toParents = true; shared.save(); shared.redraw(); }));
		} else {
			// Several commits: every file once, from before the oldest of them to after the newest.
			const all = new Map<string, { file: GitFile; id: string; left: string }>();
			for (const commit of commits) for (const file of commit.files) { const known = all.get(file.path); if (known) { known.left = `${commit.id}^`; if (file.status === 'A') known.file = { ...known.file, status: 'A' }; } else all.set(file.path, { file, id: commit.id, left: `${commit.id}^` }); }
			rows.push(...gitFileRows([...all.values()].map(item => item.file), { module: module(), directory: view.directory })); for (const [path, item] of all) sides.set(`file:${path}`, item);
			if (!all.size) note.append(gitPart(document, 'div', '', 'No changed files'));
		}
		tree.show(drawn = rows); note.hidden = !note.childElementCount; tree.node.hidden = !note.hidden; tell();
	};
	const drawDetails = () => {
		details.hidden = sash.hidden = !kind && !view.details; details.style.height = `${view.widths.details}px`;
		if (!commits.length) { details.replaceChildren(gitPart(document, 'div', 'rb-gitw-blank', 'No commits selected')); return; }
		details.replaceChildren(...commits.slice(0, 50).map(commit => {
			const box = gitPart(document, 'article', 'rb-gitw-detail-commit'), message = gitPart(document, 'div', 'rb-gitw-message'), [first, ...rest] = commit.message.split('\n'), meta = gitPart(document, 'div', 'rb-gitw-meta'), marks = gitPart(document, 'div', 'rb-gitw-detail-refs'), inside = gitPart(document, 'div', 'rb-gitw-inside');
			const written = (text: string, at: number): Node[] => { if (!commit.issues) return [document.createTextNode(text)]; const nodes: Node[] = []; let place = 0; for (const part of commit.issues) { const from = Math.max(place, at), to = Math.min(place + part.text.length, at + text.length); if (to > from) nodes.push(part.url ? link(commit.message.slice(from, to), () => void shared.ask('openIssue', { url: part.url })) : document.createTextNode(commit.message.slice(from, to))); place += part.text.length; } return nodes; };
			if (kind === 'changes') { message.append(...written(commit.message, 0)); box.append(message); return box; }
			const title = gitPart(document, 'b'); title.append(...written(first, 0)); message.append(title); if (rest.length) message.append('\n', ...written(rest.join('\n'), first.length + 1));
			const when = (iso: string) => ` on ${gitDay(new Date(iso))} at ${gitTime(new Date(iso))}`;
			meta.append(`${gitShortId(commit.id)} ${commit.author} `, link(`<${commit.email}>`, () => void shared.ask('openIssue', { url: `mailto:${commit.email}` }), `Write to ${commit.author}`), when(commit.authored));
			if (commit.committer !== commit.author) meta.append(`, committed by ${commit.committer} `, link(`<${commit.committerEmail}>`, () => void shared.ask('openIssue', { url: `mailto:${commit.committerEmail}` }), `Write to ${commit.committer}`), when(commit.committed));
			for (const mark of [...commit.refs].sort((a, b) => gitMarkOrder.indexOf(b.kind) - gitMarkOrder.indexOf(a.kind))) { const item = gitPart(document, 'span', 'rb-gitw-detail-ref'); item.append(...gitMarkIcons(document, [{ ...mark, current: false }]), mark.name); marks.append(item); }
			box.append(message, meta, ...commit.refs.length ? [marks] : [], inside);
			void shared.ask<{ names: string[]; head: boolean }>('containing', { id: commit.id }).then(({ names, head }) => {
				const all = [...head ? ['HEAD'] : [], ...names]; let open = false; if (!all.length) return;
				const fill = () => { const text = `In ${all.length === 1 ? '1 branch' : `${all.length} branches`}: `, more = all.join(', ').length > 18; inside.replaceChildren(text, ...open ? [link('Hide', flip), ...all.map(name => gitPart(document, 'div', '', name))] : more ? [gitPart(document, 'span', 'rb-gitw-some', all.join(', ')), ' ', link('Show all', flip)] : [all.join(', ')]); };
				const flip = () => { open = !open; fill(); }; fill();
			}, () => undefined);
			return box;
		}));
	};
	return {
		node, historyOf: (run: (path: string, id: string) => void) => { historyOf = run; }, rewritable: (run: (id: string) => boolean) => { openOf = run; }, redraw: () => { drawFiles(); drawDetails(); }, current, previewed: (run: (item: GitPreviewed | undefined) => void) => { choose = run; },
		// The file that the Changes tool window opens with.
		choose(path: string) { const key = [...sides.keys()].find(item => sides.get(item)!.file.path === path); if (key) tree.select(key); }, focus: () => tree.node.focus(),
		async show(rows: readonly { id: string }[], again = false) {
			const now = ++ticket, ids = rows.map(row => row.id);
			if (!again && ids.join() === commits.map(commit => commit.id).join()) return;
			if (!ids.length) { commits = []; drawFiles(); drawDetails(); return; }
			try {
				const list = await shared.ask<(Omit<GitDetails, 'parents'> & { parents: string[] })[]>('details', { ids, toParents: view.toParents }); if (now !== ticket) return;
				commits = list.map(item => ({ ...item, parentIds: item.parents, parents: item.parents.length } as GitDetails)); opened = new Set(); drawFiles(); drawDetails();
			} catch (error) { if (now === ticket) { commits = []; drawFiles(); details.replaceChildren(gitPart(document, 'div', 'rb-gitw-blank', (error as Error).message)); } }
		},
	};
}

// The link of fixup!, squash! and amend!: to the commit that the one of the row is for.
const foldedInto = (shared: GitShared, row: GitRow, go: (id: string) => unknown) => void shared.ask<{ id: string | null }>('foldTarget', { id: row.id }).then(({ id }) => id ? go(id) : shared.host.notify('info', 'The commit that this one is for is not in the history', row.subject),
	error => shared.host.notify('error', 'The commit could not be found', (error as Error).message));
// What a diff preview compares: a file of a commit with what it was in `left`; `parent` is the name of that side.
interface GitPreviewed { file: GitFile; id: string; left: string; parent?: string; title: string }
interface GitTab { readonly id: string; readonly fixed?: boolean; readonly node: HTMLElement; title(): string; show(): void; redraw(): void; stale(): void; focus(): void; dispose(): void; go?(revision: string): Promise<boolean> }
let gitTabNumber = 0;

function createGitLogTab(shared: GitShared, tools: { fixed: boolean; filters?: GitFilters; name?: string; renamed(): void; reload(): Promise<void>; open(tab: { file: string; id: string }): void }): GitTab {
	const { host, view, actions } = shared, document = host.root.ownerDocument, id = `log-${++gitTabNumber}`;
	const outer = gitPart(document, 'div', 'rb-gitw-history-tab'), node = gitPart(document, 'div', 'rb-gitw-log rb-gitw-panes'); outer.append(node); let filters: GitFilters = { ...tools.filters }, stale = true, shown = false, query = '', mine: Set<string> | null = null, isLinear = false;
	const setLinear = (on: boolean) => { isLinear = on; return table.load(filters); };
	const closed = new Set<string>();
	// Branches.
	const side = gitPart(document, 'div', 'rb-gitw-side'), strip = gitPart(document, 'button', 'rb-gitw-strip'), branches = gitPart(document, 'div', 'rb-gitw-branches'), search = gitPart(document, 'input', 'rb-gitw-search');
	strip.type = 'button'; strip.title = 'Show Git Branches'; strip.setAttribute('aria-label', 'Show Git Branches'); strip.append(gitPart(document, 'span', 'codicon codicon-chevron-right'), gitPart(document, 'span', 'rb-gitw-strip-text', 'Branches'));
	const showBranches = (on: boolean) => { view.branches = on; shared.save(); shared.redraw(); }; strip.addEventListener('click', () => showBranches(true));
	search.type = 'text'; search.placeholder = 'Branch or tag'; search.setAttribute('aria-label', 'Branch or tag'); search.spellcheck = false;
	const marks = () => tree.picked().map(row => row.data).filter(isGitMark), nameOf = (mark: GitMark) => mark.name;
	const navigate = async (mark: GitMark) => { const name = nameOf(mark); if (!await table.go(name) && filters.branches?.length) { apply({ branches: undefined }); await table.load(filters); await table.go(name); } };
	const tree = createGitTree(document, { label: 'Git branches', many: true, closed,
		select: (_, user) => { tell(); const list = marks(); if (!user || !list.length || !view.click) return; if (view.click === 'filter') apply({ branches: list.map(nameOf) }); else void navigate(list[0]); },
		open: row => { if (isGitMark(row.data)) apply({ branches: [row.data.name] }); },
		menu: (rows, point) => {
			const data = rows.map(row => row.data), list = data.filter(isGitMark), [first] = data as { group?: string; remote?: string }[];
			host.menu(point, 'Branches', list.length && list.length === rows.length ? actions.refsMenu(list) : rows.length === 1 && first?.remote ? actions.remoteMenu(first.remote) : rows.length === 1 && first?.group === 'remote' ? actions.remoteGroupMenu() : [{ title: 'Nothing here' }]);
		},
		key: (event, rows) => {
			const list = rows.map(row => row.data).filter(isGitMark), local = list.length === 1 && list[0].kind !== 'remote' && list[0].kind !== 'tag' ? list[0].kind === 'head' ? shared.repo()?.refs.branch : list[0].name : undefined;
			if (event.key === 'Delete' && actions.deletable(list).length === list.length && list.length) void actions.remove(list); else if ((event.key === 'F2' || event.shiftKey && event.key === 'F6') && local) void actions.rename(local); else return false; return true;
		} });
	const left = (icon: string, label: string, run: () => void) => gitButton(document, icon, label, run);
	const hide = left('chevron-left', 'Hide Git Branches', () => showBranches(false)), fresh = left('add', 'New Branch', () => { const [mark] = marks(); void actions.newBranch(mark && mark.kind !== 'head' ? mark.name : undefined); });
	const update = left('repo-pull', 'Update Selected', () => void actions.update(actions.updatable(marks()))), remove = left('trash', 'Delete Branch', () => void actions.remove(marks())), compare = left('diff', 'Compare with Current', () => { const [mark] = marks(); if (mark) openCompare(mark.name, actions.current()); });
	const own = left('search', 'Show My Branches', () => { if (mine) { mine = null; drawTree(); } else void shared.ask<string[]>('mine').then(list => { mine = new Set(list); drawTree(); }, error => host.notify('error', 'The branches could not be read', error.message)); }), fetch = left('repo-fetch', 'Fetch', () => void actions.fetch());
	const star = left('star-full', 'Mark/Unmark As Favorite', () => { const repo = shared.repo(), list = marks().filter(mark => mark.kind === 'local' || mark.kind === 'remote').map(nameOf); if (repo && list.length) void shared.ask<string[]>('favorite', { names: list, on: !list.every(name => repo.favorites.includes(name)) }).then(all => { repo.favorites = all; drawTree(); }); });
	const target = left('target', 'Navigate Log to Selected Branch Head', () => { const [mark] = marks(); if (mark) void navigate(mark); });
	const once = (title: string, name: 'filter' | 'navigate') => ({ title, checked: view.click === name, run: () => { view.click = view.click === name ? '' : name; shared.save(); } });
	const gear = gitButton(document, 'gear', 'Branches Pane Settings', button => menuAt(button, 'Branches Pane Settings', [{ caption: 'On Single Click' }, once('Update Branch Filter', 'filter'), once('Navigate Log to Branch Head', 'navigate'), '-', flag('Group by Directory', 'folders'), flag('Show Tags', 'tags')]));
	side.append(hide, gitPart(document, 'hr'), fresh, update, remove, compare, own, fetch, star, target, gitPart(document, 'hr'), gear, left('expand-all', 'Expand All', () => tree.setAll(true)), left('collapse-all', 'Collapse All', () => tree.setAll(false)));
	const searching = gitPart(document, 'div', 'rb-gitw-searching'); searching.append(gitPart(document, 'span', 'codicon codicon-search'), search); branches.append(searching, tree.node);
	search.addEventListener('input', () => { query = search.value; drawTree(); }); search.addEventListener('keydown', event => { if (event.key === 'Escape' && search.value) { search.value = query = ''; drawTree(); } else if (event.key === 'ArrowDown' || event.key === 'Enter') { const row = tree.rows().find(item => isGitMark(item.data)); if (row) { tree.node.focus(); tree.select(row.key); } } else return; event.preventDefault(); event.stopPropagation(); });
	const drawTree = () => { const repo = shared.repo(); if (repo) tree.show(gitBranchRows(repo, { folders: view.folders, tags: view.tags, query, mine })); own.setAttribute('aria-pressed', String(!!mine)); tell(); };
	const tell = () => {
		const repo = shared.repo(), list = marks(), [one] = list; if (!repo) return;
		update.hidden = !repo.refs.remotes.length; fetch.disabled = !repo.refs.remotes.length; fresh.disabled = !repo.refs.head || list.length > 1; update.disabled = !list.length || actions.updatable(list).length !== list.length; remove.disabled = !list.length || actions.deletable(list).length !== list.length;
		compare.disabled = list.length !== 1 || !repo.refs.branch || one.kind === 'head' || one.kind === 'tag' || one.name === repo.refs.branch; star.disabled = !list.some(mark => mark.kind === 'local' || mark.kind === 'remote'); target.disabled = list.length !== 1;
	};
	// Commits with their filters.
	const main = gitPart(document, 'div', 'rb-gitw-main'), bar = gitPart(document, 'div', 'rb-gitw-tools rb-gitw-bar-log'), box = gitPart(document, 'div', 'rb-gitw-text-filter'), input = gitPart(document, 'input', ''), chips = gitPart(document, 'div', 'rb-gitw-chips');
	input.type = 'text'; input.placeholder = 'Text or hash'; input.setAttribute('aria-label', 'Text or hash'); input.spellcheck = false; input.value = filters.text ?? '';
	const menuAt = (button: HTMLElement, label: string, entries: RecordedMenuEntry[]) => { const place = button.getBoundingClientRect(); host.menu({ x: place.left, y: place.bottom + 2 }, label, entries); };
	const flag = (title: string, name: 'compact' | 'tagNames' | 'longEdges' | 'timestamp' | 'left' | 'author' | 'hash' | 'date' | 'mine' | 'merges' | 'current' | 'cherry' | 'firstParent' | 'noMerges' | 'folders' | 'tags' | 'signed', again = false) => ({ title, checked: view[name], run: () => { view[name] = !view[name]; shared.save(); if (again) void table.load(filters); shared.redraw(); } });
	const recall = gitButton(document, 'search', 'Search History', button => { if (view.searches.length) menuAt(button, 'Search History', view.searches.map(text => ({ title: text, run: () => { input.value = text; apply({ text }); } }))); });
	const wipe = gitButton(document, 'close', 'Clear', () => { input.value = ''; apply({ text: undefined }); input.focus(); }), regex = gitButton(document, 'regex', 'Regex', () => { filters.regex = !filters.regex; apply({}); }), words = gitButton(document, 'case-sensitive', 'Match Case', () => { filters.matchCase = !filters.matchCase; apply({}); });
	box.append(recall, input, wipe, regex, words);
	input.addEventListener('keydown', event => {
		if (event.key === 'Enter') { const text = input.value.trim(); if (text) { view.searches = [text, ...view.searches.filter(item => item !== text)].slice(0, 10); shared.save(); } apply({ text: text || undefined }); }
		else if (event.key === 'Escape' && input.value) { input.value = ''; apply({ text: undefined }); } else if (event.key === 'ArrowDown') { table.node.focus(); if (!table.picked().length) void table.choose(0); } else return;
		event.preventDefault(); event.stopPropagation();
	});
	input.addEventListener('input', () => { wipe.hidden = !input.value; if (!input.value && filters.text) apply({ text: undefined }); });
	const listText = (anchor: HTMLElement, label: string, value: string[] | undefined, set: (list: string[]) => void) => showGitPopup(host, anchor, { label, value: value?.join('\n'), area: true, width: 435, note: 'One per line. Ctrl+Enter applies them.' }, text => { set(text.split(/[\n|]/).map(item => item.trim()).filter(Boolean)); return true; });
	type Chip = { name: string; value(): string | undefined; rows(anchor: HTMLElement): RecordedMenuEntry[]; clear(): void };
	const list: Chip[] = [
		{ name: 'Branch', value: () => filters.branches?.join(', '), clear: () => apply({ branches: undefined }), rows: anchor => {
			const repo = shared.repo(); if (!repo) return []; const pick = (name: string) => ({ title: name, run: () => apply({ branches: [name] }) }), { refs } = repo;
			return [{ title: 'Select…', run: () => listText(anchor, 'Branches', filters.branches, names => apply({ branches: names.length ? names : undefined })) }, { caption: 'Favorites' }, pick('HEAD'), ...repo.favorites.map(pick), '-', ...refs.local.length ? [{ title: 'Local', rows: refs.local.map(item => pick(item.name)) }] : [],
				...refs.remotes.filter(remote => refs.remote.some(item => item.remote === remote)).map(remote => ({ title: `${remote}/…`, rows: refs.remote.filter(item => item.remote === remote).map(item => pick(item.name)) })), ...view.tags && refs.tags.length ? [{ title: 'Tags', rows: refs.tags.slice(0, 100).map(item => pick(item.name)) }] : []];
		} },
		{ name: 'User', value: () => filters.users?.join(', '), clear: () => apply({ users: undefined }), rows: anchor => {
			const set = (users: string[]) => { if (users.length) { view.people = [...users, ...view.people.filter(name => !users.includes(name))].slice(0, 5); shared.save(); } apply({ users: users.length ? users : undefined }); }, me = shared.repo()?.user.name;
			return [{ title: 'Select…', run: () => listText(anchor, 'Users', filters.users, set) }, ...me ? [{ title: 'me', run: () => set([me]) }] : [], ...view.people.length ? ['-' as const, { caption: 'Recent' }, ...view.people.map(name => ({ title: name, run: () => set([name]) }))] : []];
		} },
		{ name: 'Date', value: () => filters.period ?? (filters.after || filters.before ? [filters.after && `After ${gitDay(new Date(filters.after))}`, filters.before && `Before ${gitDay(new Date(filters.before))}`].filter(Boolean).join(', ') : undefined), clear: () => apply({ after: undefined, before: undefined, period: undefined }), rows: () => {
			const last = (period: string, days: number) => ({ title: period, run: () => apply({ after: new Date(Date.now() - days * 864e5).toISOString(), before: undefined, period }) });
			return [{ title: 'Select…', run: () => void showGitPeriod(host, filters.period ? {} : { after: filters.after && gitDay(new Date(filters.after)), before: filters.before && gitDay(new Date(filters.before)) }).then(value => value && apply({ period: undefined, after: value.after && new Date(`${value.after}T00:00:00`).toISOString(), before: value.before && new Date(`${value.before}T23:59:59`).toISOString() })) }, last('Last 24 hours', 1), last('Last 7 days', 7)];
		} },
		{ name: 'Paths', value: () => filters.paths?.map(path => path.split('/').at(-1)).join(', '), clear: () => apply({ paths: undefined }), rows: anchor => [{ title: 'Select…', run: () => listText(anchor, 'Paths', filters.paths, paths => apply({ paths: paths.length ? paths.map(path => path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')) : undefined })) },
			{ title: 'Select in Tree…', run: () => void showGitPaths(host, path => shared.ask('folder', { path })).then(paths => paths?.length && apply({ paths })) }] },
	];
	const drawChips = () => {
		chips.replaceChildren(...list.map(chip => {
			const value = chip.value(), button = gitPart(document, 'button', 'rb-gitw-chip'); button.type = 'button'; button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-label', value ? `${chip.name}: ${value}` : chip.name); button.title = value ? `${chip.name}: ${value}` : chip.name;
			button.append(gitPart(document, 'span', 'rb-gitw-chip-name', value ? `${chip.name}: ` : chip.name), ...value ? [gitPart(document, 'span', 'rb-gitw-chip-value', value)] : []); const end = gitPart(document, 'span', `codicon codicon-${value ? 'close' : 'chevron-down'}`); button.append(end);
			button.addEventListener('click', event => { if (value && event.target === end) chip.clear(); else menuAt(button, chip.name, chip.rows(button)); }); button.addEventListener('keydown', event => { if (event.key === 'Delete' && value) { chip.clear(); event.preventDefault(); } });
			return button;
		})); fit();
	};
	// Filters that do not fit wait behind an arrow.
	const more = gitButton(document, 'chevron-right', 'More filters', button => menuAt(button, 'Filters', [...chips.children].flatMap((item, index) => (item as HTMLElement).hidden ? [{ title: list[index].value() ? `${list[index].name}: ${list[index].value()}` : list[index].name, rows: [...list[index].rows(button), ...list[index].value() ? ['-' as const, { title: 'Clear', run: () => list[index].clear() }] : []] }] : []).concat(sort.hidden ? [{ title: 'Sort', rows: sortRows() }] : [])));
	const sortRows = (): RecordedMenuEntry[] => { const by = (title: string, name: 'date' | 'topo') => ({ title, checked: view.sort === name, run: () => { view.sort = name; shared.save(); void table.load(filters); } }); return [{ caption: 'Sort' }, by('By Commit Date', 'date'), by('Topologically', 'topo'), '-', { caption: 'Options' }, flag('First Parent', 'firstParent', true), flag('No Merges', 'noMerges', true), '-', { caption: 'Branch Actions' }, { title: 'Collapse Linear Branches', run: () => void setLinear(true) }, { title: 'Expand Linear Branches', run: () => void setLinear(false) }]; };
	const sort = gitButton(document, 'sort-precedence', 'Sort', button => menuAt(button, 'Sort', sortRows()));
	const pick = gitButton(document, 'git-commit', 'Cherry-Pick', () => void actions.cherryPick(table.picked().filter(row => !row.current)));
	const eye = gitButton(document, 'eye', 'View Options', button => menuAt(button, 'View Options', [{ caption: 'Show' }, flag('Compact References View', 'compact'), flag('Tag Names', 'tagNames'), flag('Long Edges', 'longEdges', true), flag('Commit Timestamp', 'timestamp'), flag('References on the Left', 'left'), { title: 'Columns', rows: [flag('Author', 'author'), flag('Hash', 'hash'), flag('Date', 'date'), flag('GPG Signature', 'signed')] }, '-',
		{ caption: 'Highlight' }, flag('My Commits', 'mine'), flag('Merge Commits', 'merges'), flag('Current Branch', 'current'), flag('Not Cherry-Picked Commits', 'cherry', true)]));
	const jump = gitButton(document, 'search', 'Go to Hash/Branch/Tag', button => showGitPopup(host, button, { label: 'Go to Hash/Branch/Tag', caption: 'Enter hash or branch/tag name:', width: 189 }, async text => { if (!text.trim()) return true; const found = await table.go(text.trim()); if (found) table.node.focus(); return found; }));
	const refresh = gitButton(document, 'refresh', 'Refresh', () => void tools.reload()), where = gitPart(document, 'button', 'rb-gitw-chip rb-gitw-repository'); where.type = 'button';
	where.addEventListener('click', () => menuAt(where, 'Repository', shared.repo()!.repositories.map(item => ({ title: item.name, checked: item.key === shared.repo()!.key, run: () => { view.repository = item.key; shared.save(); filters = {}; input.value = ''; void tools.reload(); } }))));
	bar.append(box, where, chips, more, sort, gitPart(document, 'span', 'rb-gitw-fill'), refresh, pick, eye, jump);
	const fit = () => {
		const items = [...chips.children] as HTMLElement[]; for (const item of items) item.hidden = false; sort.hidden = false; more.hidden = true; if (!bar.clientWidth) return;
		const over = () => bar.scrollWidth > bar.clientWidth + 1; if (!over()) return; more.hidden = false; sort.hidden = true; for (const item of [...items].reverse()) { if (!over()) break; item.hidden = true; }
	};
	const table = createGitTable(shared, { id, label: 'Git log', text: () => filters, linear: () => isLinear, expand: () => setLinear(false), fold: row => foldedInto(shared, row, target => tab.go!(target)), select: rows => { pick.disabled = !rows.some(row => !row.current) || !shared.repo()?.refs.head; void right.show(rows); }, empty: blank => {
		const link = gitPart(document, 'button', 'rb-gitd-link', 'Reset filters'); link.type = 'button'; link.addEventListener('click', () => { input.value = ''; filters = {}; apply({}); });
		blank.append(gitPart(document, 'div', '', active() ? 'No commits matching filters' : 'No commits yet'), ...active() ? [link] : []);
	} });
	const active = () => !!(filters.text || filters.branches?.length || filters.users?.length || filters.after || filters.before || filters.paths?.length);
	const right = createGitDetails(shared); right.historyOf((file, commit) => tools.open({ file, id: commit })); right.rewritable(commit => table.picked().some(row => row.id === commit && (row.open || row.head))); main.append(bar, table.node);
	const apply = (change: GitFilters) => { filters = { ...filters, ...change }; wipe.hidden = !input.value; regex.setAttribute('aria-pressed', String(!!filters.regex)); words.setAttribute('aria-pressed', String(!!filters.matchCase)); drawChips(); tools.renamed(); void table.load(filters); };
	const openCompare = (a: string, b: string) => shared.actions && compareWith(a, b); let compareWith: (a: string, b: string) => void = () => undefined;
	const width = (name: 'branches' | 'files', element: HTMLElement) => (size: number) => { view.widths[name] = Math.round(Math.max(120, Math.min(node.clientWidth - 420, size))); element.style.width = `${view.widths[name]}px`; fit(); };
	const first = gitSash(document, true, () => branches.offsetWidth, width('branches', branches), shared.save), second = gitSash(document, true, () => right.node.offsetWidth, width('files', right.node), shared.save, true);
	node.append(strip, side, branches, first, main, second, right.node); regex.setAttribute('aria-pressed', 'false'); words.setAttribute('aria-pressed', 'false'); wipe.hidden = !input.value;
	const Observer = (document.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver, watcher = Observer ? new Observer(fit) : undefined; watcher?.observe(bar);
	// Show Diff Preview of the View Options over the files: what is chosen there stands beside the log. The location is the one of the History tabs
	// (docs/desktop-04990-git-and-execute.md).
	const preview = gitPreviewIn(shared, outer, () => view.preview, 'previewSize', () => right.current()); right.previewed(() => preview.renew());
	let toParents = view.toParents;
	const redraw = () => {
		strip.hidden = view.branches; side.hidden = branches.hidden = first.hidden = !view.branches; branches.style.width = `${view.widths.branches}px`; right.node.style.width = `${view.widths.files}px`;
		const repo = shared.repo(); where.hidden = (repo?.repositories.length ?? 0) < 2; where.textContent = repo ? `Repository: ${repo.name}` : ''; drawTree(); drawChips(); table.redraw(); if (toParents !== view.toParents) { toParents = view.toParents; void right.show(table.picked(), true); } else right.redraw();
		preview.place();
	};
	// Ctrl+L goes to the text filter from anywhere in the log, as in both keymaps.
	node.addEventListener('keydown', event => { if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.code !== 'KeyL') return; event.preventDefault(); event.stopPropagation(); input.focus(); input.select(); });
	const tab: GitTab & { compare(run: (a: string, b: string) => void): void } = { id, fixed: tools.fixed, node: outer, title: () => tools.name && JSON.stringify(filters) === JSON.stringify({ ...tools.filters }) ? tools.name : gitLogTitle(filters), redraw, focus: () => table.node.focus(),
		show() { shown = true; redraw(); if (stale) { stale = false; void table.load(filters); } }, stale() { stale = true; if (shown && node.isConnected) tab.show(); },
		async go(revision) { if (stale) { stale = false; await table.load(filters); } if (await table.go(revision)) return true; if (!active()) return false; input.value = ''; filters = {}; drawChips(); tools.renamed(); await table.load(filters); return table.go(revision); },
		dispose() { watcher?.disconnect(); table.dispose(); preview.dispose(); }, compare: run => { compareWith = run; } };
	return tab;
}

// Compare: A and B. What only one of two branches has, above and below.
function createGitCompareTab(shared: GitShared, a: string, b: string, open: (tab: { file: string; id: string }) => void): GitTab {
	const { host } = shared, document = host.root.ownerDocument, number = ++gitTabNumber, node = gitPart(document, 'div', 'rb-gitw-log rb-gitw-compare'), main = gitPart(document, 'div', 'rb-gitw-main'), right = createGitDetails(shared); right.historyOf((file, id) => open({ file, id }));
	const part = (one: string, other: string, name: string) => {
		const box = gitPart(document, 'div', 'rb-gitw-half'), banner = gitPart(document, 'div', 'rb-gitw-banner'), table = createGitTable(shared, { id: `compare-${number}-${name}`, label: `Commits of ${one}`, none: `${other} contains all commits from ${one}`, select: rows => { if (rows.length) void right.show(rows); } });
		banner.append('Commits in ', gitPart(document, 'b', '', one), ' that are not in ', gitPart(document, 'b', '', other)); box.append(banner, table.node); return { box, table, load: () => table.load({ branches: [`${other}..${one}`] }) };
	};
	const parts = [part(a, b, 'a'), part(b, a, 'b')]; let stale = true; right.node.style.width = `${shared.view.widths.files}px`;
	main.append(parts[0].box, parts[1].box); node.append(main, gitSash(document, true, () => right.node.offsetWidth, size => { shared.view.widths.files = Math.max(160, Math.min(node.clientWidth - 300, size)); right.node.style.width = `${shared.view.widths.files}px`; }, shared.save, true), right.node);
	const tab: GitTab = { id: `compare-${number}`, node, title: () => `Compare: ${a} and ${b}`, focus: () => parts[0].table.node.focus(), redraw: () => { for (const item of parts) item.table.redraw(); right.redraw(); },
		show() { tab.redraw(); if (stale) { stale = false; for (const item of parts) void item.load(); } }, stale() { stale = true; if (node.isConnected) tab.show(); }, dispose() { for (const item of parts) item.table.dispose(); } };
	return tab;
}
// The files that differ between a revision and the working tree, or between two revisions.
function createGitChangesTab(shared: GitShared, left: string, right: string | null): GitTab {
	const { host, view, actions } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-changes'), text = gitPart(document, 'div', 'rb-gitw-changes-text'), bar = gitPart(document, 'div', 'rb-gitw-tools'), note = gitPart(document, 'div', 'rb-gitw-blank');
	let files: GitFile[] = [], from = left, to = right, swapped = false, stale = true; const closed = new Set<string>(), name = (value: string) => gitShortId(value);
	const shownRows = () => gitFileRows(files, { module: host.mode() === 'java' && view.module ? shared.repo()?.name : undefined, directory: view.directory });
	const diff = (list: GitFile[]) => actions.throughDiff(gitThrough(list, gitTreeLeaves(shownRows()).flatMap(row => row.data ? [row.data as GitFile] : []), file => right !== null ? { file: swapped ? back(file) : file, left: swapped ? to : from, right: swapped ? from : to } : actions.localRequest(file, from)));
	const back = (file: GitFile): GitFile => ({ ...file, status: file.status === 'A' ? 'D' : file.status === 'D' ? 'A' : file.status, path: file.previous ?? file.path, previous: file.previous ? file.path : undefined });
	const picked = () => tree.picked().map(row => row.data as GitFile | undefined).filter((file): file is GitFile => !!file);
	const tree = createGitTree(document, { label: 'Changed files', many: true, closed, select: () => tell(), open: row => row.data && diff([row.data as GitFile]), key: event => { if (event.ctrlKey && !event.shiftKey && event.code === 'KeyD') { diff(picked()); return true; } return false; } });
	const show = gitButton(document, 'diff', 'Show Diff', () => diff(picked().length ? picked() : files.slice(0, 1))), get = gitButton(document, 'desktop-download', 'Get from Branch', () => void actions.take('get', picked(), from, 'Get from Branch'));
	const eye = gitButton(document, 'eye', 'View Options', button => { const box = button.getBoundingClientRect(), flag = (title: string, option: 'directory' | 'module') => ({ title, checked: view[option], run: () => { view[option] = !view[option]; shared.save(); shared.redraw(); } }); host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Group By' }, flag('Directory', 'directory'), ...host.mode() === 'java' ? [flag('Module', 'module')] : []]); });
	const tell = () => { show.disabled = !files.length; get.hidden = right !== null; get.disabled = !picked().length; };
	const draw = () => {
		const bold = (value: string) => gitPart(document, 'b', '', value), swap = gitPart(document, 'button', 'rb-gitd-link', 'Swap branches'); swap.type = 'button'; swap.addEventListener('click', () => { swapped = !swapped; draw(); });
		const tree_ = [document.createTextNode('the working tree on '), bold(actions.current())], other = [document.createTextNode('the files in '), bold(name(from))], sides = right === null ? swapped ? [other, tree_] : [tree_, other] : [[bold(name(swapped ? to! : from))], [bold(name(swapped ? from : to!))]];
		text.replaceChildren('What differs between ', ...sides[0], ' and ', ...sides[1], '. ', swap); tree.show(shownRows()); note.hidden = files.length > 0; tell();
	};
	const load = async () => { try { const result = await shared.ask<{ left: string; right: string | null; files: GitFile[] }>('compare', { left, right }); files = result.files; from = result.left; to = result.right; note.textContent = 'No differences'; } catch (error) { files = []; note.textContent = (error as Error).message; } draw(); };
	bar.append(show, get, eye, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false))); const body = gitPart(document, 'div', 'rb-gitw-files'); body.append(tree.node, note); node.append(text, bar, body); note.hidden = true;
	const title = right === null ? `Changes Between ${name(left)} and Current Working Tree` : `Changes Between ${name(left)} and ${name(right)}`;
	const tab: GitTab = { id: `changes-${++gitTabNumber}`, node, title: () => title, focus: () => tree.node.focus(), redraw: draw, show() { draw(); if (stale) { stale = false; void load(); } }, stale() { stale = true; if (node.isConnected) tab.show(); }, dispose() { /* Nothing is kept outside. */ } };
	return tab;
}
// A tab of the Changes tool window from Compare with Revision… and Compare with Branch or Tag… of a folder: the files below the folder
// that differ between the revision and the working tree (docs/desktop-03870-git-folder-rows.md). Its tool bar is the one IntelliJ IDEA
// 2026.3 showed there: Refresh, Show Diff, Get, Group By, Expand All and Collapse All.
function createGitDifference(shared: GitShared, left: string, under: string) {
	const { host, view, actions } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-right rb-gitw-difference');
	const tools = gitPart(document, 'div', 'rb-gitw-tools'), box = gitPart(document, 'div', 'rb-gitw-files'), note = gitPart(document, 'div', 'rb-gitw-blank');
	let files: GitFile[] = [], from = left, ticket = 0; const closed = new Set<string>();
	const picked = () => tree.picked().map(row => row.data as GitFile | undefined).filter((file): file is GitFile => !!file);
	const shownRows = () => gitFileRows(files, { module: host.mode() === 'java' && view.module ? shared.repo()?.name : undefined, directory: view.directory });
	const diff = (list: GitFile[]) => actions.throughDiff(gitThrough(list, gitTreeLeaves(shownRows()).flatMap(row => row.data ? [row.data as GitFile] : []), file => ({ file, left: from, local: true, title: file.path.split('/').at(-1) })));
	const tree = createGitTree(document, { label: 'Changed files', many: true, closed, select: () => tell(), open: row => row.data && diff([row.data as GitFile]),
		key: event => { if (!event.ctrlKey || event.shiftKey || event.altKey || event.code !== 'KeyD') return false; diff(picked().length ? picked() : files.slice(0, 1)); return true; } });
	const refresh = gitButton(document, 'refresh', 'Refresh', () => void load()), show = gitButton(document, 'diff', 'Show Diff', () => diff(picked().length ? picked() : files.slice(0, 1)));
	const get = gitButton(document, 'desktop-download', 'Get', () => { const list = picked(); if (list.length) void actions.take('get', list, from, 'Get').then(() => load()); });
	const toggle = (title: string, name: 'directory' | 'module', key: string) => ({ title, key, checked: view[name], run: () => { view[name] = !view[name]; shared.save(); shared.redraw(); draw(); } });
	const group = gitButton(document, 'eye', 'Group By', button => { const place = button.getBoundingClientRect(); host.menu({ x: place.left, y: place.bottom + 2 }, 'Group By', [{ caption: 'Group By' }, toggle('Directory', 'directory', 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [toggle('Module', 'module', 'Ctrl+Alt+M')] : []]); });
	const expand = gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), collapse = gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false));
	const tell = () => { show.disabled = !files.length; get.disabled = !picked().length; expand.disabled = collapse.disabled = !files.length; };
	const draw = () => { tree.show(shownRows()); note.hidden = !!files.length; tell(); };
	const load = async () => {
		const now = ++ticket;
		try { const result = await shared.ask<{ left: string; files: GitFile[] }>('compare', { left, right: null, under }); if (now !== ticket) return; files = result.files; from = result.left; note.textContent = 'No differences'; }
		catch (error) { if (now !== ticket) return; files = []; note.textContent = (error as Error).message; }
		draw();
	};
	tools.append(refresh, show, get, group, gitPart(document, 'span', 'rb-gitw-fill'), expand, collapse); box.append(tree.node, note); node.append(tools, box); tell();
	return { node, show: () => load(), choose: (_path: string) => undefined, focus: () => tree.node.focus(), historyOf: (_run: (path: string, id: string) => void) => undefined };
}
// Show Repository at Revision: the project as a commit has it, folder by folder. A file opens as it was then, read only.
function createGitRepository(shared: GitShared, id: string) {
	interface Entry { path: string; name: string; folder: boolean; module: boolean }
	const { host, actions } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-right rb-gitw-repository-at'), box = gitPart(document, 'div', 'rb-gitw-files'), note = gitPart(document, 'div', 'rb-gitw-blank'), closed = new Set<string>();
	const failed = (error: unknown) => host.notify('error', 'The commit could not be read', (error as Error).message);
	const read = async (path: string): Promise<GitTreeRow[]> => (await shared.ask<Entry[]>('revisionTree', { id, path })).map(entry => {
		if (entry.folder) closed.add(entry.path);
		return { key: entry.path, text: entry.name, data: entry, ...entry.folder ? { icon: 'folder', rows: [] } : entry.module ? { icon: 'repo' } : { file: entry.name } };
	});
	const file = (row: GitTreeRow | undefined) => { const entry = row?.data as Entry | undefined; return entry && !entry.folder && !entry.module ? entry : undefined; };
	const open = (row: GitTreeRow | undefined) => { const entry = file(row); if (entry) void shared.ask('openRevision', { file: { path: entry.path }, id }).catch(failed); };
	const tree = createGitTree(document, { label: 'Repository at Revision', closed, load: row => read(row.key).catch(error => { failed(error); return []; }), open,
		key: event => { if (event.key !== 'F4' || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return false; open(tree.picked()[0]); return true; },
		menu: ([row], point) => { const entry = file(row); host.menu(point, 'Repository at Revision', [...row && (row.data as Entry).folder ? [] : [{ title: 'Jump to Source', key: 'F4', ...entry ? { run: () => open(row) } : {} }], { title: 'Compare with Local', ...entry ? { run: () => actions.local({ status: 'M', path: entry.path }, id) } : {} }]); } });
	box.append(tree.node, note); node.append(box); note.hidden = true;
	return { node, async show() { try { const rows = await read(''); tree.show(rows); note.hidden = rows.length > 0; note.textContent = 'The commit has no files'; if (rows[0]) tree.select(rows[0].key); } catch (error) { note.hidden = false; note.textContent = (error as Error).message; } }, choose: (_path: string) => undefined, focus: () => tree.node.focus(), historyOf: (_run: (path: string, id: string) => void) => undefined };
}
// The settings of the diff preview of History tabs stay while the IDE runs. IntelliJ IDEA 2026.3 showed it unified with the unchanged
// fragments folded (_local/qa-0351/observed.md).
const gitPreviewView = { options: { columns: 1, folded: true, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false } as HistoryDiffOptions };
// The diff preview of a History tab and of the Log: the file as the chosen commit left it beside the file of its parent (docs/desktop-03790-git-history-preview.md).
function createGitPreview(shared: GitShared) {
	const { host } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-preview'); let turn = 0, oneSided = false, shownPath = '';
	const tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run), bar = () => gitPart(document, 'span', 'rb-gitw-bar');
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => diff.step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => diff.step(1));
	const jump = tool('edit', 'Jump to Source (F4)', () => void shared.ask('openLocal', { path: shownPath, line: diff.line() }).catch(error => host.notify('error', 'The file could not be opened', (error as Error).message)));
	const fold = tool('fold', 'Collapse Unchanged Fragments', () => { gitPreviewView.options.folded = !gitPreviewView.options.folded; apply(); }), differences = gitPart(document, 'span', 'rb-lh-differences');
	const side = tool('split-horizontal', 'Side-by-side viewer', () => { gitPreviewView.options.columns = 2; apply(); }), single = tool('primitive-square', 'Unified viewer', () => { gitPreviewView.options.columns = 1; apply(); });
	const settings = tool('gear', 'Settings', () => { const box = settings.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Settings', historySettingRows(gitPreviewView, apply)); });
	const kinds = gitPart(document, 'span', 'rb-lh-kinds'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'); kinds.append(side, single);
	tools.append(previous, next, bar(), jump, bar(), fold, gitPart(document, 'span', 'rb-gitw-fill'), differences, kinds, settings);
	const title = (label: string) => { const box = gitPart(document, 'div', 'rb-lh-title'), text = gitPart(document, 'span', 'rb-lh-what'), where = gitPart(document, 'span', 'rb-gitw-preview-path'); box.setAttribute('aria-label', label); box.append(gitPart(document, 'span', 'codicon codicon-lock'), text, where); return { box, text, where }; };
	const titles = gitPart(document, 'div', 'rb-lh-titles'), left = title('Left side'), right = title('Right side'); titles.append(left.box, right.box);
	const content = gitPart(document, 'div', 'rb-lh-diff'), blank = gitPart(document, 'div', 'rb-gitw-empty rb-lh-blank', 'Nothing to show');
	node.append(tools, titles, content, blank);
	const counted = () => { const count = diff.count(); differences.textContent = count === undefined || oneSided ? '' : count ? `${count} difference${count === 1 ? '' : 's'}` : 'No differences'; previous.disabled = next.disabled = !count || oneSided; };
	const diff = host.diff!(content, counted);
	const apply = () => {
		side.setAttribute('aria-pressed', String(gitPreviewView.options.columns === 2)); single.setAttribute('aria-pressed', String(gitPreviewView.options.columns === 1)); fold.setAttribute('aria-pressed', String(gitPreviewView.options.folded));
		content.classList.toggle('rb-lh-lines', gitPreviewView.options.words === 'lines' || gitPreviewView.options.words === 'none'); content.classList.toggle('rb-lh-plain', gitPreviewView.options.words === 'none');
		titles.classList.toggle('rb-lh-stacked', gitPreviewView.options.columns === 1 && !oneSided); diff.options({ ...gitPreviewView.options, columns: oneSided ? 1 : gitPreviewView.options.columns }); diff.layout();
	};
	const empty = () => { turn++; diff.clear(); content.hidden = titles.hidden = true; blank.hidden = false; differences.textContent = ''; for (const button of [previous, next, jump, fold, side, single, settings]) button.disabled = true; };
	const text = (id: string, path: string) => shared.ask<HistorySide>('revisionText', { id, path }).catch((): HistorySide => ({ state: 'lost' }));
	const compare = async (item: GitPreviewed | undefined) => {
		if (!item) { empty(); return; }
		const mine = ++turn, { file: changed, id } = item, before = changed.previous ?? changed.path;
		const [one, other] = await Promise.all([changed.status === 'A' ? { state: 'none' as const } : text(item.left, before), changed.status === 'D' ? { state: 'none' as const } : text(id, changed.path)]); if (mine !== turn) return;
		const name = changed.path.split('/').at(-1); shownPath = changed.path;
		oneSided = one.state === 'none' || other.state === 'none'; content.hidden = titles.hidden = false; blank.hidden = true;
		for (const button of [fold, settings]) button.disabled = false; side.disabled = single.disabled = oneSided; jump.disabled = other.state === 'none';
		left.box.hidden = one.state === 'none'; right.box.hidden = other.state === 'none';
		left.text.textContent = item.parent ? gitShortId(item.parent) : ''; left.where.textContent = before; right.text.textContent = gitShortId(id); right.where.textContent = '';
		left.box.title = `${before} (${item.left === `${id}^` ? `parent of ${gitShortId(id)}` : left.text.textContent})`; right.box.title = item.title;
		apply(); await diff.show({ ...one, name }, { ...other, name }); if (mine === turn) counted();
	};
	apply(); empty();
	// A commit of the history of one file.
	const show = async (row: GitRow | undefined, file: string) => {
		if (!row) { empty(); return; }
		const mine = ++turn, [commit] = await shared.ask<{ files: GitFile[]; parents: string[] }[]>('details', { ids: [row.id] }).catch(() => [{ files: [] as GitFile[], parents: [] as string[] }]); if (mine !== turn) return;
		await compare({ file: commit?.files.find(item => item.path === file || item.previous === file) ?? { status: 'M', path: file }, id: row.id, left: `${row.id}^`, parent: commit?.parents[0], title: `[${gitShortId(row.id)}] ${row.subject} by ${row.author} on ${row.date}` });
	};
	return { node, show, compare, layout: () => diff.layout(), step: (by: 1 | -1) => diff.step(by), dispose: () => { turn++; diff.dispose(); } };
}
// The preview stands at the right or at the bottom of `node`; the line between moves it, and its place stays with the window's settings. It is
// made when it is shown first, which waits for the diff editor of the workbench (host.diff). current: what it compares; a History tab shows its commits itself.
function gitPreviewIn(shared: GitShared, node: HTMLElement, isShown: () => boolean, size: 'historyPreviewSize' | 'previewSize', current?: () => GitPreviewed | undefined) {
	const { view } = shared, document = node.ownerDocument; let preview: ReturnType<typeof createGitPreview> | undefined, sash: HTMLElement | undefined, key: string | undefined;
	const renew = () => {
		if (!current || !isShown()) return; if (!preview) { place(); return; } const item = current(), next = item && [item.id, item.left, item.file.status, item.file.path].join('|'); if (key === next) return;
		key = next; void preview.compare(item);
	};
	const place = () => {
		const shown = isShown(), bottom = view.historyPreviewBottom; if (!preview && !(shown && shared.host.diff)) return; preview ??= createGitPreview(shared); node.classList.toggle('rb-gitw-preview-bottom', bottom);
		if (sash?.dataset.bottom !== String(bottom)) {
			const fresh = gitSash(document, !bottom, () => view[size], next => { const most = (bottom ? node.offsetHeight : node.offsetWidth) - 120; view[size] = Math.max(120, Math.min(most, next)); place(); }, shared.save, true);
			fresh.dataset.bottom = String(bottom); if (sash) sash.replaceWith(fresh); sash = fresh;
		}
		preview.node.style.flexBasis = `${view[size]}px`; sash.hidden = preview.node.hidden = !shown;
		if (sash.parentElement !== node) node.append(sash, preview.node); preview.layout(); renew();
	};
	node.addEventListener('keydown', event => { if (!preview || !isShown() || event.key !== 'F7' || event.ctrlKey || event.altKey) return; event.preventDefault(); preview.step(event.shiftKey ? -1 : 1); });
	return { place, renew, show: (row: GitRow | undefined, file: string) => preview?.show(row, file), layout: () => preview?.layout(), dispose: () => preview?.dispose() };
}
// History: the commits of one file.
function createGitHistoryTab(shared: GitShared, file: string, id: string | null, inLog: (id: string) => void): GitTab {
	const { host, actions, view } = shared, document = host.root.ownerDocument, number = ++gitTabNumber, node = gitPart(document, 'div', 'rb-gitw-history-tab'), list = gitPart(document, 'div', 'rb-gitw-main'), bar = gitPart(document, 'div', 'rb-gitw-tools'); let stale = true, branch: string[] | undefined = id ? undefined : ['HEAD'];
	const diff = (row: GitRow) => void shared.ask<{ files: GitFile[]; parents: string[] }[]>('details', { ids: [row.id] }).then(([commit]) => actions.fileDiff(commit.files.find(item => item.path === file) ?? { status: 'M', path: file }, row.id), error => host.notify('error', 'The file could not be compared', error.message));
	const table = createGitTable(shared, { id: `history-${number}`, label: `History of ${file}`, history: true, none: 'No commits of this file', fold: row => foldedInto(shared, row, inLog), select: rows => { show.disabled = affected.disabled = log.disabled = rows.length !== 1; if (view.historyDetails) void about.show(rows); void preview?.show(rows.length === 1 ? rows[0] : undefined, file); }, open: diff }), load = () => table.load({ paths: [file], branches: branch ?? (id ? [id] : ['HEAD']) });
	const show = gitButton(document, 'diff', 'Show Diff', () => { const [row] = table.picked(); if (row) diff(row); }), chip = gitPart(document, 'button', 'rb-gitw-chip'); show.disabled = true; chip.type = 'button';
	const label = () => { chip.replaceChildren(gitPart(document, 'span', 'rb-gitw-chip-name', branch ? 'Branch: ' : 'Branch'), ...branch ? [gitPart(document, 'span', 'rb-gitw-chip-value', branch[0])] : [], gitPart(document, 'span', `codicon codicon-${branch ? 'close' : 'chevron-down'}`)); };
	chip.addEventListener('click', event => { if (branch && (event.target as HTMLElement).matches('.codicon')) { branch = undefined; label(); void load(); return; } const box = chip.getBoundingClientRect(), repo = shared.repo(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Branch', ['HEAD', ...repo?.refs.local.map(item => item.name) ?? [], ...repo?.refs.remote.map(item => item.name) ?? []].map(name => ({ title: name, run: () => { branch = [name]; label(); void load(); } }))); });
	const affected = gitButton(document, 'list-flat', 'Show All Affected Files', () => { const [row] = table.picked(); if (row) host.affected?.({ kind: 'paths', id: row.id, path: file }); });
	const log = gitButton(document, 'git-commit', 'Show in Git Log', () => { const [row] = table.picked(); if (row) inLog(row.id); }); affected.disabled = log.disabled = true;
	// The rows of the original's View Options (docs/desktop-03790-git-history-preview.md). Show Details puts the details of the commit below the list, and
	// the preview stands beside both (docs/desktop-05990-git-details.md).
	const flag = (title: string, name: 'historyTimestamp' | 'historyAuthor' | 'historyHash' | 'historyDate' | 'historySigned' | 'historyDetails' | 'historyPreview') => ({ title, checked: view[name], run: () => { view[name] = !view[name]; shared.save(); table.redraw(); place(); if (name === 'historyDetails') detail(); if (name === 'historyPreview') { const rows = table.picked(); void preview?.show(rows.length === 1 ? rows[0] : undefined, file); } } });
	const where = (title: string, bottom: boolean) => ({ title, checked: view.historyPreviewBottom === bottom, run: () => { view.historyPreviewBottom = bottom; shared.save(); place(); } });
	const eye = gitButton(document, 'eye', 'View Options', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Show' }, flag('Commit Timestamp', 'historyTimestamp'), { caption: 'Columns' }, flag('Author', 'historyAuthor'), flag('Hash', 'historyHash'), flag('Date', 'historyDate'), flag('GPG Signature', 'historySigned'),
		{ caption: 'Layout' }, flag('Show Details', 'historyDetails'), ...preview ? [flag('Show Diff Preview', 'historyPreview'), { title: 'Diff Preview Location', rows: [where('Bottom', true), where('Right', false)] }] : [{ title: 'Show Diff Preview', checked: false }, { title: 'Diff Preview Location', rows: [{ title: 'Bottom', checked: false }, { title: 'Right', checked: false }] }]]); });
	label(); bar.append(chip, gitButton(document, 'refresh', 'Refresh', () => void load()), show, affected, eye, gitPart(document, 'span', 'rb-gitw-fill'), log); const about = createGitDetails(shared, 'about'), line = gitSash(document, false, () => about.node.offsetHeight, size => { view.historyDetailsSize = Math.max(60, Math.min(list.offsetHeight - 120, size)); about.node.style.height = `${view.historyDetailsSize}px`; }, shared.save, true);
	const detail = () => { about.node.hidden = line.hidden = !view.historyDetails; about.node.style.height = `${view.historyDetailsSize}px`; if (view.historyDetails) void about.show(table.picked()); };
	list.append(bar, table.node, line, about.node); node.append(list); detail();
	const preview = host.diff ? gitPreviewIn(shared, node, () => view.historyPreview, 'historyPreviewSize') : undefined, place = () => preview?.place();
	place();
	// Show All Affected Files has the key Alt+Shift+A in both keymaps.
	node.addEventListener('keydown', event => { if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.code !== 'KeyA' || affected.disabled) return; event.preventDefault(); event.stopPropagation(); affected.click(); });
	const name = file.split('/').at(-1)!, tab: GitTab = { id: `history-${number}`, node, title: () => `History: ${name}${id ? ` (${gitShortId(id)})` : ''}`, focus: () => table.node.focus(), redraw: () => table.redraw(), show() { table.redraw(); preview?.layout(); if (stale) { stale = false; void load().then(() => { if (!table.picked().length) void table.choose(0); }); } }, stale() { stale = true; if (node.isConnected) tab.show(); }, dispose: () => { table.dispose(); preview?.dispose(); } };
	return tab;
}
interface GitConsoleEntry { time: string; root: string; args: string[]; output: string; failed: boolean }
// Console: every command that the window ran, with what Git answered.
function createGitConsoleTab(shared: GitShared): GitTab & { refresh(): void } {
	const { host, view } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-console'), side = gitPart(document, 'div', 'rb-gitw-side'), text = gitPart(document, 'div', 'rb-gitw-console-text'); text.tabIndex = 0; text.setAttribute('role', 'log'); text.setAttribute('aria-label', 'Git console');
	const press = () => { wrap.setAttribute('aria-pressed', String(view.softWrap)); end.setAttribute('aria-pressed', String(view.scrollToEnd)); text.classList.toggle('rb-gitw-wrapped', view.softWrap); };
	const wrap = gitButton(document, 'word-wrap', 'Soft-Wrap', () => { view.softWrap = !view.softWrap; shared.save(); press(); }), end = gitButton(document, 'arrow-circle-down', 'Scroll to End', () => { view.scrollToEnd = !view.scrollToEnd; shared.save(); press(); if (view.scrollToEnd) text.scrollTop = text.scrollHeight; });
	const draw = (entries: GitConsoleEntry[]) => {
		text.replaceChildren(...entries.flatMap(entry => {
			const line = gitPart(document, 'div', 'rb-gitw-command', `${entry.time}: [${entry.root.split(/[\\/]/).at(-1)}] git `), cut = entry.args.findIndex((value, index) => value !== '-c' && entry.args[index - 1] !== '-c'), setup = entry.args.slice(0, Math.max(0, cut)).join(' ');
			if (setup) { const fold = gitPart(document, 'button', 'rb-gitw-fold', '-c ...'); fold.type = 'button'; fold.title = setup; fold.setAttribute('aria-expanded', 'false'); fold.addEventListener('click', () => { const open = fold.getAttribute('aria-expanded') !== 'true'; fold.setAttribute('aria-expanded', String(open)); fold.textContent = open ? setup : '-c ...'; }); line.append(fold, ' '); }
			line.append(entry.args.slice(Math.max(0, cut)).map(value => /\s/.test(value) ? JSON.stringify(value) : value).join(' ')); return [line, ...entry.output ? [gitPart(document, 'div', entry.failed ? 'rb-gitw-failed' : 'rb-gitw-output', entry.output)] : []];
		})); if (view.scrollToEnd) text.scrollTop = text.scrollHeight;
	};
	const refresh = () => void host.request<GitConsoleEntry[]>('console').then(draw, () => undefined);
	side.append(wrap, end, gitButton(document, 'clear-all', 'Clear All', () => void host.request<GitConsoleEntry[]>('clearConsole').then(draw))); node.append(side, text);
	return { id: 'console', node, title: () => 'Console', focus: () => text.focus(), redraw: press, show() { press(); refresh(); }, stale() { /* It has its own event. */ }, refresh: () => { if (node.isConnected) refresh(); }, dispose() { /* Nothing is kept outside. */ } };
}

// Worktrees (Git > Worktrees…): the worktrees of the repository with the current one marked; New Worktree…, Refresh, Delete…, Prune
// and Help stand at the left (docs/desktop-03811-git-worktrees.md).
interface GitWorktree { folder: string; name: string; head: string | null; branch: string | null; detached: boolean; bare: boolean; locked: boolean; prunable: boolean; main: boolean; current: boolean }
function createGitWorktreesTab(shared: GitShared): GitTab {
	const { host, actions, ask } = shared, document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw-worktrees'), side = gitPart(document, 'div', 'rb-gitw-side');
	let list: GitWorktree[] = [], turn = 0, first = true;
	const chosen = () => { const key = tree.picked()[0]?.key; return list.find(item => item.folder === key); };
	const fixed = (one: GitWorktree) => one.main || one.current;
	const act = async (name: string, args: object, failed: string) => { try { await ask('action', { name, args }); } catch (error) { host.notify('error', failed, (error as Error).message); } await load(); };
	const remove = async () => {
		const one = chosen(); if (!one || fixed(one)) return;
		if (await showGitConfirm(host, { title: 'Delete Worktree', text: `Delete the worktree ${one.name} in ${one.folder}?`, ok: 'Delete', cancel: 'Cancel', mark: 'warning' }))
			await act('removeWorktree', { folder: one.folder }, `Couldn't delete the worktree ${one.name}`);
	};
	const menu = (point: { x: number; y: number }) => {
		const one = chosen(); if (!one) return;
		host.menu(point, 'Worktree', [{ title: 'Open Worktree', ...one.current ? {} : { run: () => host.openFolder(one.folder) } },
			{ title: one.locked ? 'Unlock' : 'Lock', ...fixed(one) ? {} : { run: () => void act('lockWorktree', { folder: one.folder, lock: !one.locked }, `Couldn't ${one.locked ? 'unlock' : 'lock'} the worktree ${one.name}`) } }, '-',
			{ title: 'Delete…', key: 'Delete', ...fixed(one) ? {} : { run: () => void remove() } }]);
	};
	const ready = () => { const one = chosen(); del.disabled = !one || fixed(one); prune.disabled = !list.some(item => item.prunable); };
	const tree = createGitTree(document, { label: 'Worktrees', select: () => ready(), menu: (_rows, point) => menu(point),
		key: event => { if (event.key !== 'Delete' || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return false; void remove(); return true; } });
	const create = gitButton(document, 'add', 'New Worktree…', () => void actions.worktree(actions.current())), refresh = gitButton(document, 'refresh', 'Refresh', () => void load());
	const del = gitButton(document, 'trash', 'Delete…', () => void remove()), prune = gitButton(document, 'clear-all', 'Prune', () => void act('pruneWorktrees', {}, "Couldn't prune the worktrees"));
	const help = gitButton(document, 'question', 'Help', () => {}); help.disabled = true;
	side.append(create, refresh, del, prune, gitPart(document, 'hr'), help); node.append(side, tree.node);
	const draw = () => {
		const before = tree.picked()[0]?.key;
		tree.show(list.map(item => ({ key: item.folder, text: item.name, ...item.locked ? { pieces: [{ text: item.name }, { text: '', className: 'codicon codicon-lock rb-gitw-lock' }] } : {}, icon: item.current ? 'check' : 'blank', detail: item.branch ?? (item.head ? gitShortId(item.head) : ''),
			className: `rb-gitw-worktree${item.prunable ? ' rb-gitw-prunable' : ''}${item.locked ? ' rb-gitw-locked' : ''}`, data: item })));
		const keep = list.find(item => item.folder === before) ?? (first ? list.find(item => item.current) : undefined); first = false;
		if (keep) tree.select(keep.folder); ready();
	};
	const load = async () => {
		const mine = ++turn;
		try { const found = await ask<GitWorktree[]>('action', { name: 'worktrees' }); if (mine !== turn) return; list = found; draw(); }
		catch (error) { if (mine === turn) host.notify('error', 'The worktrees could not be read', (error as Error).message); }
	};
	return { id: 'worktrees', node, title: () => 'Worktrees', focus: () => tree.node.focus(), redraw: () => ready(), show: () => void load(), stale: () => { if (node.isConnected) void load(); }, dispose() { turn++; } };
}

export function createGitWindow(host: GitWindowHost) {
	const document = host.root.ownerDocument, view = readGitView(host.readState()), node = gitPart(document, 'div', 'rb-gitw'), message = gitPart(document, 'div', 'rb-gitw-blank');
	let repo: GitRepo | undefined, tabs: GitTab[] = [], active: GitTab | undefined, strip: HTMLElement | undefined, options: HTMLButtonElement | undefined, reading: Promise<void> | undefined, again = false, waiting = 0, disposed = false;
	const save = () => host.writeState(JSON.stringify(view)), redraw = () => active?.redraw();
	const ask = <T>(op: string, details: object = {}) => host.request<T>(op, { key: repo?.key, ...details });
	// Compare Branches is a tab of the editor, and a comparison with the working tree one of the Changes tool window (IntelliJ IDEA 2026.3). Without the
	// place for it, it is a tab here.
	const editors = new Map<GitTab, () => void>();
	const openEditor = async (tab: GitTab) => {
		editors.set(tab, () => undefined);
		const close = await host.run('rocketbrain.desktop.gitEditor', { title: tab.title(), icon: 'git-branch', node: tab.node, show: () => tab.show(), focus: () => tab.focus(), dispose: () => { editors.delete(tab); tab.dispose(); } }).catch(() => undefined);
		if (typeof close === 'function') { if (editors.has(tab)) editors.set(tab, close as () => void); return; }
		editors.delete(tab); open(tab);
	};
	const place: GitPlace = { repo: () => repo, reload: () => reload(), compare: (a, b) => void openEditor(createGitCompareTab(shared, a, b, showHistory)),
		changes: (left, right) => { if (right === null && host.affected) host.affected({ kind: 'difference', left, under: '', title: `Changes Between ${gitShortId(left)} and Current Working Tree` }); else open(createGitChangesTab(shared, left, right)); },
		...host.affected ? { browse: (id: string) => host.affected!({ kind: 'repository', id }) } : {}, show: id => void showCommit({ commit: id }), history: (file, id) => showHistory({ file, id }), log: (range, name) => { if (repo) open(newLog(false, { branches: [range] }, name)); },
		option: (name, ...value) => { const store = view as unknown as Record<string, unknown>; if (value.length) { store[name] = value[0]; save(); redraw(); } return store[name]; } };
	const actions = createGitActions(host, place), shared: GitShared = { host, view, actions, repo: () => repo, ask, save, redraw };
	const showHistory = ({ file, id }: { file: string; id: string | null }) => open(createGitHistoryTab(shared, file, id, commit => void showCommit({ commit })));
	const newLog = (fixed: boolean, filters?: GitFilters, name?: string) => { const tab = createGitLogTab(shared, { fixed, filters, name, renamed: () => drawTabs(), reload: () => reload(), open: showHistory }) as GitTab & { compare(run: (a: string, b: string) => void): void }; tab.compare(place.compare); return tab; };
	const select = (tab: GitTab | undefined) => { active = tab; if (tab && tab.node.parentElement !== node) node.replaceChildren(tab.node); if (!tab || !repo) { message.hidden = false; node.replaceChildren(message); } else tab.show(); drawTabs(); };
	const open = (tab: GitTab) => { tabs.push(tab); select(tab); tab.focus(); };
	const close = (tab: GitTab) => { const index = tabs.indexOf(tab); if (index < 0 || tab.fixed) return; tabs.splice(index, 1); tab.dispose(); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else drawTabs(); };
	const console_ = createGitConsoleTab(shared); tabs = [newLog(true), console_]; active = tabs[0]; message.textContent = 'Loading…'; node.append(message);
	const drawTabs = () => {
		if (!strip) return; const element = (className: string, label: string) => { const button = gitPart(document, 'button', className); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); return button; };
		const add = element('rb-terminal-new codicon codicon-add', 'Open New Git Log Tab'), lists = element('rb-terminal-sessions codicon codicon-chevron-down', 'Show List of Tabs'); add.disabled = !repo;
		add.addEventListener('click', () => open(newLog(false))); lists.addEventListener('click', () => listTabs());
		strip.replaceChildren(...tabs.map(tab => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`), name = gitPart(document, 'span', 'rb-terminal-tab-label', tab.title()); item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', tab.title()); item.title = tab.title(); item.append(name);
			if (!tab.fixed) { const shut = element('rb-terminal-tab-close codicon codicon-close', 'Close Tab'); shut.addEventListener('click', event => { event.stopPropagation(); close(tab); }); item.append(shut); }
			item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } else if (event.button === 2 && tab !== active) select(tab); }); item.addEventListener('click', event => { if (!(event.target as HTMLElement).matches('button') && tab !== active) { select(tab); tab.focus(); } }); return item;
		}), add, lists);
	};
	const listTabs = () => { const box = strip?.getBoundingClientRect(); if (box) host.menu({ x: box.left, y: box.bottom + 2 }, 'Tabs', tabs.map(tab => ({ title: tab.title(), checked: tab === active, run: () => { select(tab); tab.focus(); } }))); };
	// Update Project and Drop Commits kept their answers with this view until 0.581.0. They are settings now, and go there once.
	const moveAnswers = async () => {
		const { update, dropQuietly } = view, old = update as { how?: string; quiet?: boolean } | undefined; if (update === undefined && dropQuietly === undefined) return;
		const changes = { ...old?.how === 'rebase' ? { updateMethod: 'rebase' } : {}, ...old?.quiet ? { confirmUpdate: false } : {}, ...dropQuietly === true ? { confirmDrop: false } : {} };
		if (Object.keys(changes).length) await host.request('gitOptions', { changes }); delete view.update; delete view.dropQuietly; save();
	};
	const read = async () => {
		try {
			await moveAnswers().catch(error => host.notify('error', 'The answers of the Git window could not be kept', (error as Error).message));
			const found = await host.request<GitRepo & { trusted?: boolean }>('open', { key: view.repository }); if (disposed) return;
			const before = repo; repo = found.key ? found : undefined;
			if (!repo) { message.textContent = found.trusted === false ? 'Trust the project to use Git.' : 'This project has no Git repository.'; select(active); return; }
			if (before && before.key !== repo.key) { for (const tab of tabs.filter(item => !item.fixed && item !== console_)) { tab.dispose(); tabs.splice(tabs.indexOf(tab), 1); } if (!tabs.includes(active!)) active = tabs[0]; for (const shut of [...editors.values()]) shut(); }
			for (const tab of [...tabs, ...editors.keys()]) tab.stale(); select(active);
		} catch (error) { if (!disposed) { message.textContent = (error as Error).message; repo = undefined; select(active); } }
	};
	// One reading at a time; what changes meanwhile brings one more.
	const reload = (): Promise<void> => { if (reading) { again = true; return reading; } reading = read().finally(() => { reading = undefined; if (again && !disposed) { again = false; void reload(); } }); return reading; };
	const showCommit = async ({ root, commit }: { root?: string; commit: string }) => {
		await (reading ?? (repo ? undefined : reload()));
		// A commit of another repository of the project: the window goes there first.
		const other = root && root !== repo?.root ? repo?.repositories.find(item => item.root === root) : undefined; if (other) { view.repository = other.key; save(); await reload(); }
		const tab = tabs[0]; select(tab); if (!await tab.go!(commit)) host.notify('warning', 'The commit is not in the log', gitShortId(commit)); else tab.focus(); };
	return {
		actions, repo: () => repo, reload, option: place.option,
		// A tab of the Changes tool window.
		details: (kind: 'changes' | 'paths') => createGitDetails(shared, kind), difference: (left: string, under: string) => createGitDifference(shared, left, under),
		// Show Repository at Revision: a tab of the tool window Repositories.
		repository: (id: string) => createGitRepository(shared, id),
		// Show History of a folder: a Log tab of HEAD with the folder as its path, named for them as IntelliJ IDEA 2026.3 named it.
		openLog(filters: GitFilters, name: string) { if (repo) open(newLog(false, filters, name)); },
		attach(body: HTMLElement | undefined) { if (!body || node.parentElement === body) return; body.classList.add('rb-gitw-body'); body.append(node); if (repo) select(active); else void reload(); },
		// The tabs stand in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (options === button) { strip?.remove(); strip = options = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Git'); }
			options = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		// Changed settings come with the event; the repository is read a moment later.
		changed(event?: { what?: string; settings?: GitRepo['settings'] }) { if (event?.settings && repo) repo.settings = event.settings; if (event?.what === 'console') { if (!tabs.includes(console_)) { tabs.splice(1, 0, console_); drawTabs(); } console_.refresh(); return; } if (!repo && !node.isConnected) return; document.defaultView!.clearTimeout(waiting); waiting = document.defaultView!.setTimeout(() => void reload(), 250); },
		// Git > Worktrees…: the Worktrees tab, made once and chosen again.
		worktrees() { if (!repo) return; const found = tabs.find(item => item.id === 'worktrees'); if (found) { select(found); found.focus(); } else open(createGitWorktreesTab(shared)); },
		showCommit, showHistory, tab(name: 'next' | 'previous' | 'list' | 'close' | 'closeAll' | 'closeOthers' | 'new') {
			const index = tabs.indexOf(active!);
			if (name === 'next' || name === 'previous') { const tab = tabs[(index + (name === 'next' ? 1 : tabs.length - 1)) % tabs.length]; select(tab); tab.focus(); } else if (name === 'list') listTabs(); else if (name === 'new') { if (repo) open(newLog(false)); } else if (name === 'close') { if (active) close(active); }
			else for (const tab of [...tabs]) if (name === 'closeAll' || tab !== active) close(tab);
		},
		focus: () => active?.focus(), dispose() { disposed = true; document.defaultView!.clearTimeout(waiting); for (const shut of [...editors.values()]) shut(); for (const tab of tabs) tab.dispose(); strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN GIT WINDOW
