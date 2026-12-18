import { createGitTree, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN FULL TEXT SEARCH
// Full-text Search as DataGrip 2026.3 shows it (docs/desktop-03380-full-text-search.md): the tables to search on the left, how to
// search on the right and the statements that would run below. The extension writes and runs them (src/db/full-text-search-vscode.js).

export interface FullTextTable { name: string; kind: 'table' | 'view' }
export interface FullTextSource { id: string; name: string; dialect: string; engine: string; family: string; schemas: { name: string; tables: FullTextTable[] }[] }
export interface FullTextFacts { token: string; text: string; mode: string; columns: string; limit: number; sources: FullTextSource[]; chosen: { source: string; schema?: string; table?: string }[] }
export interface FullTextPick { source: string; schema?: string; table?: string }
export interface FullTextRequest { token: string; picked: FullTextPick[]; text: string; mode: string; columns: string; limit: number }
export interface FullTextHost extends GitDialogHost { run<T>(command: string, ...args: unknown[]): Promise<T | undefined> }

export const fullTextModes: readonly (readonly [string, string])[] = [['contains', 'Contains'], ['startsWith', 'Starts with'], ['endsWith', 'Ends with'], ['matches', 'Matches'], ['likePattern', 'LIKE pattern']];
export const fullTextColumnChoices: readonly (readonly [string, string])[] = [['text', 'Text columns'], ['index', 'Only columns with full-text search indexes'], ['numeric', 'Numeric columns'], ['all', 'All columns']];
const fullTextKeywords = new Set(['select', 'from', 'where', 'or', 'and', 'like', 'limit', 'match', 'against', 'in', 'natural', 'language', 'mode', 'top', 'fetch', 'first', 'rows', 'only', 'cast', 'as', 'to_char']);

/** The statements in pieces of their own look: words of SQL, strings and numbers. */
export function fullTextPieces(sql: string): { text: string; className?: string }[] {
	const out: { text: string; className?: string }[] = [];
	const pattern = /('(?:[^']|'')*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([^'A-Za-z0-9_]+|.)/gsu;
	for (const [all, text, number, word] of sql.matchAll(pattern)) {
		const className = text !== undefined ? 'rb-fts-string' : number !== undefined ? 'rb-fts-number' : word !== undefined && fullTextKeywords.has(word.toLowerCase()) ? 'rb-fts-keyword' : undefined;
		const last = out[out.length - 1];
		if (last && last.className === className) last.text += all; else out.push({ text: all, ...className ? { className } : {} });
	}
	return out;
}

const fullTextKey = (pick: FullTextPick) => [pick.source, pick.schema, pick.table].filter(part => part !== undefined).join('\0');

export function showFullTextSearch(host: FullTextHost, facts: FullTextFacts): Promise<FullTextRequest | undefined> {
	const document = host.root.ownerDocument, view = document.defaultView!;
	return gitDialog<FullTextRequest>(host, { title: 'Full-text Search', width: 825, height: 608, ok: 'Search', cancel: 'Cancel', help: true }, (body, frame) => {
		frame.dialog.classList.add('rb-fts-window'); body.classList.add('rb-fts');
		// The statements follow every change, as the original's preview does.
		let timer = 0, turn = 0, draw = async () => { /* set below */ };
		const later = () => { view.clearTimeout(timer); timer = view.setTimeout(() => void draw(), 120); };
		// The sources and what of them was chosen: a schema or a table chosen in Database Explorer is all of its source the tree has.
		const rows: GitTreeRow[] = facts.sources.map(source => ({ key: fullTextKey({ source: source.id }), text: source.name, icon: 'database', data: { source: source.id },
			rows: source.schemas.map(schema => ({ key: fullTextKey({ source: source.id, schema: schema.name }), text: schema.name, icon: 'symbol-namespace', data: { source: source.id, schema: schema.name },
				rows: schema.tables.map(table => ({ key: fullTextKey({ source: source.id, schema: schema.name, table: table.name }), text: table.name, icon: table.kind === 'view' ? 'eye' : 'table',
					data: { source: source.id, schema: schema.name, table: table.name } })) })) }));
		const tree = createGitTree(document, { label: 'Data sources', many: true, select: () => later() });
		const left = gitPart(document, 'div', 'rb-fts-left'); left.append(tree.node); tree.show(rows); tree.choose(facts.chosen.map(fullTextKey));

		const select = (label: string, choices: readonly (readonly [string, string])[], value: string, className: string) => {
			const made = gitPart(document, 'select', `rb-dialog-input ${className}`); made.setAttribute('aria-label', label);
			for (const [id, text] of choices) { const option = gitPart(document, 'option', '', text); option.value = id; made.append(option); }
			made.value = choices.some(([id]) => id === value) ? value : choices[0][0]; made.addEventListener('change', () => later()); return made;
		};
		const mode = select('Match', fullTextModes, facts.mode, 'rb-fts-mode'), text = gitInput(document, facts.text, 'Text to find'); text.classList.add('rb-fts-text');
		// Neither SQLite nor MariaDB let the case be chosen there; the box stays as DataGrip shows it.
		const caseBox = gitChoice(document, 'checkbox', 'Match case', true); caseBox.input.disabled = true; caseBox.row.classList.add('rb-fts-case');
		const first = gitPart(document, 'div', 'rb-fts-line'); first.append(mode, text, caseBox.row);
		const columns = select('Search in:', fullTextColumnChoices, facts.columns, 'rb-fts-columns'), where = gitPart(document, 'div', 'rb-fts-line');
		const whereLabel = gitPart(document, 'label', 'rb-fts-label'); whereLabel.append(gitPart(document, 'u', '', 'S'), 'earch in:'); where.append(whereLabel, columns);
		const limit = gitInput(document, String(facts.limit), 'Show first'); limit.classList.add('rb-fts-limit'); limit.inputMode = 'numeric';
		const count = gitPart(document, 'div', 'rb-fts-line'); count.append(gitPart(document, 'span', 'rb-fts-label', 'Show first'), limit, gitPart(document, 'span', 'rb-fts-after', 'matches per table/view'));
		let open = true;
		const fold = gitPart(document, 'button', 'rb-fts-fold'), title = gitPart(document, 'span', 'rb-fts-fold-title', 'Preview'), chevron = gitPart(document, 'span', 'codicon codicon-chevron-down');
		fold.type = 'button'; fold.setAttribute('aria-expanded', 'true'); fold.append(chevron, title, gitPart(document, 'span', 'rb-fts-fold-line'));
		const preview = gitPart(document, 'pre', 'rb-fts-preview'); preview.tabIndex = 0; preview.setAttribute('aria-label', 'Preview');
		fold.addEventListener('click', () => { open = !open; fold.setAttribute('aria-expanded', String(open)); chevron.className = `codicon codicon-chevron-${open ? 'down' : 'right'}`; preview.hidden = !open; });
		const right = gitPart(document, 'div', 'rb-fts-right'); right.append(first, where, count, fold, preview);
		body.append(left, right);
		text.addEventListener('input', () => later()); limit.addEventListener('input', () => later());

		const picked = (): FullTextPick[] => tree.picked().map(row => row.data as FullTextPick).filter(Boolean);
		const number = () => /^\d+$/u.test(limit.value.trim()) ? Number(limit.value.trim()) : NaN;
		const request = (): FullTextRequest => ({ token: facts.token, picked: picked(), text: text.value, mode: mode.value, columns: columns.value, limit: Number.isInteger(number()) && number() > 0 ? number() : facts.limit });
		draw = async () => {
			const own = ++turn, answer = await host.run<{ title: string; text: string }>('rocketbrain.db.fullText.preview', request()).catch(() => undefined);
			if (own !== turn || !preview.isConnected) return;
			title.textContent = answer?.title ?? 'Preview'; preview.replaceChildren(...fullTextPieces(answer?.text ?? '').map(piece => piece.className ? gitPart(document, 'span', piece.className, piece.text) : document.createTextNode(piece.text)));
		};
		void draw();
		view.requestAnimationFrame(() => text.select());
		return {
			focus: text,
			read: () => {
				const value = number();
				if (!picked().length) { frame.say('Choose what to search in.'); tree.node.focus(); return undefined; }
				if (!text.value.length) { frame.say('Enter the text to search for.'); text.focus(); return undefined; }
				if (!Number.isInteger(value) || value < 1 || value > 100000) { frame.say('The number of matches must be between 1 and 100000.'); limit.focus(); return undefined; }
				return request();
			},
		};
	});
}

export interface FullTextConnect {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	menu: GitDialogHost['menu'];
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
}
// The extension asks with what the window starts and gets what is to be searched, or nothing after Cancel.
export function connectFullTextSearch(host: FullTextConnect): { dispose(): void } {
	const dialogs: FullTextHost = Object.assign(host.dialogs, { menu: host.menu, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined), run: host.run });
	const item = host.command('rocketbrain.desktop.fullTextSearchWindow', async (facts: unknown) => {
		const shown = facts as FullTextFacts | undefined;
		if (!shown || !Array.isArray(shown.sources) || dialogs.closeDialog) return undefined;
		return showFullTextSearch(dialogs, shown);
	});
	return { dispose: () => item.dispose() };
}
// END ROCKETBRAIN FULL TEXT SEARCH
