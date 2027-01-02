import { CancellationTokenSource } from '../../base/common/cancellation.js';
import { URI } from '../../base/common/uri.js';
import { VSBuffer } from '../../base/common/buffer.js';
import type { IContentWidget } from '../../editor/browser/editorBrowser.js';
import { IBulkEditService, ResourceTextEdit } from '../../editor/browser/services/bulkEditService.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { IModelService } from '../../editor/common/services/model.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../platform/files/common/files.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IWorkspaceContextService } from '../../platform/workspace/common/workspace.js';
import { IEditorService, SIDE_GROUP } from '../services/editor/common/editorService.js';
import { ReplacePattern } from '../services/search/common/replace.js';
import { ISearchService } from '../services/search/common/search.js';
import type { IFileMatch, IFolderQuery, IPatternInfo, ISearchConfiguration, ITextQuery } from '../services/search/common/search.js';
import { createFindWindow, findDirectoryProblem, findWindowLimit, findWindowStorageKey, readFindView, showFindNothing, showFindPopup } from './rocketbrainFindWindow.js';
import { isTypeMigration } from './rocketbrainTypeMigration.js';
import type { FindAnswer, FindEdit, FindFilter, FindGroup, FindHost, FindNothing, FindOwner, FindPlace, FindPreviewPlace, FindQuery, FindRange, FindScope, FindStart, FindUsages } from './rocketbrainFindWindow.js';
import { showGitConfirm } from './rocketbrainGitDialogs.js';
import { previewServices } from './rocketbrainPreviewServices.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN FIND CONNECT
// What ties Find in Files and the Find tool window to the text search, the editors and the files of Code OSS.

export interface FindWorkbench {
	readonly root: HTMLElement;
	dialogs: { closeDialog: (() => void) | undefined };
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	prompt(severity: number, message: string, choices: { label: string; run(): void }[]): void;
	mode(): 'java' | 'database';
	pane(): HTMLElement | undefined;
	// The button of the Find tool window in the stripe.
	button(): HTMLElement | undefined;
	// The tool window got its first results.
	changed(): void;
	hide(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	setting?(key: string): unknown;
}

// File masks such as *.java, !Test*.java: what to look in, and what to leave out.
export function readFindMask(value: string): { include: string[]; exclude: string[] } {
	const parts = value.split(',').map(part => part.trim()).filter(Boolean);
	if (parts.length > 40 || parts.some(part => part.length > 120 || part === '!' || /[\\/{}\p{Cc}]/u.test(part))) throw new Error('A file mask is a list of file names such as *.java, !Test*.java.');
	return { include: parts.filter(part => !part.startsWith('!')), exclude: parts.filter(part => part.startsWith('!')).map(part => part.slice(1).trim()) };
}

interface FindLanguage { line: readonly string[]; block: readonly (readonly [string, string])[]; quotes: string; long?: string; doubled?: boolean; tags?: boolean }
const findLanguages: readonly (readonly [RegExp, FindLanguage])[] = [
	[/\.(?:java|kts?|groovy|gradle|scala|swift)$/iu, { line: ['//'], block: [['/*', '*/']], quotes: '"\'', long: '"""' }],
	[/\.(?:[cm]?[jt]sx?|go|cs|c|h|cc|cpp|hpp|rs|php|dart|scss|less|jsonc)$/iu, { line: ['//'], block: [['/*', '*/']], quotes: '"\'`' }],
	[/\.json$/iu, { line: [], block: [], quotes: '"' }], [/\.css$/iu, { line: [], block: [['/*', '*/']], quotes: '"\'' }],
	[/\.(?:sql|ddl|fnc|prc|trg|vw|pk[bs]|pck|tp[bs]|pls)$/iu, { line: ['--'], block: [['/*', '*/']], quotes: '\'', doubled: true }],
	[/\.(?:xml|html?|xhtml|jspx?|iml|svg|vue|fxml|xsd|xsl)$/iu, { line: [], block: [['<!--', '-->'], ['<%--', '--%>']], quotes: '"\'', tags: true }],
	[/\.(?:py|rb)$/iu, { line: ['#'], block: [], quotes: '"\'', long: '"""' }], [/(?:\.(?:ya?ml|toml|sh|bash|conf)|dockerfile|\.gitignore)$/iu, { line: ['#'], block: [], quotes: '"\'' }],
	[/\.properties$/iu, { line: ['#', '!'], block: [], quotes: '' }],
];
// The comments and the string literals of a text, in order.
export function findContexts(text: string, name: string): [number, number, 'comment' | 'string'][] {
	const language = findLanguages.find(([pattern]) => pattern.test(name))?.[1], found: [number, number, 'comment' | 'string'][] = []; if (!language) return found;
	let at = 0, tag = false; const properties = language.line.includes('!');
	while (at < text.length) {
		const block = language.block.find(([open]) => text.startsWith(open, at)), line = language.line.find(open => text.startsWith(open, at) && (!properties || /(?:^|\n)[^\S\n]*$/u.test(text.slice(Math.max(0, at - 200), at)))), char = text[at];
		if (block || line) { const close = block ? text.indexOf(block[1], at + block[0].length) : text.indexOf('\n', at), end = close < 0 ? text.length : block ? close + block[1].length : close; found.push([at, end, 'comment']); at = end; continue; }
		if (language.tags) { if (char === '<') tag = true; else if (char === '>') tag = false; }
		if (language.long && text.startsWith(language.long, at)) { const close = text.indexOf(language.long, at + 3), end = close < 0 ? text.length : close + 3; found.push([at, end, 'string']); at = end; continue; }
		if (language.quotes.includes(char) && (!language.tags || tag)) {
			const many = char === '`' || language.doubled || language.tags; let end = at + 1;
			while (end < text.length && (many || text[end] !== '\n')) { if (text[end] === '\\' && !language.doubled && !language.tags) end++; else if (text[end] === char) { if (language.doubled && text[end + 1] === char) end++; else break; } end++; }
			end = Math.min(text.length, text[end] === char ? end + 1 : end); found.push([at, end, 'string']); at = end; continue;
		}
		at++;
	}
	return found;
}
export function findFilterFits(filter: FindFilter, kind: 'comment' | 'string' | undefined): boolean {
	return filter === 'anywhere' || (filter === 'comments' ? kind === 'comment' : filter === 'strings' ? kind === 'string' : filter === 'exceptComments' ? kind !== 'comment' : filter === 'exceptStrings' ? kind !== 'string' : kind === undefined);
}
// The shown part of a line: without its indent, around what was found.
export function findShownLine(line: string, from: number, to: number): { text: string; from: number; to: number } {
	const clean = line.replace(/\r$/u, ''), indent = Math.min(from, clean.length - clean.trimStart().length), cut = from - indent > 300 ? from - 100 : indent;
	return { text: clean.slice(cut, cut + 1000), from: Math.min(1000, from - cut), to: Math.max(0, Math.min(1000, Math.min(to, clean.length) - cut)) };
}
export const findPattern = (query: FindQuery): IPatternInfo => ({ pattern: query.text, isRegExp: query.regex, isWordMatch: query.words, isCaseSensitive: query.matchCase, ...query.text.includes('\n') || query.regex && /\\n|\\s|\[\^/u.test(query.text) ? { isMultiline: true } : {} });
// Where the project keeps its own settings. The originals leave these files out of a search.
const findSettings = { '**/.idea': true, '**/*.iml': true, '**/*.ipr': true, '**/*.iws': true };
// The texts of the libraries stand in archives (src/java/library-texts.js).
const findLibraryScheme = 'rocketbrain-library';
interface FindScopePlaces { folders?: string[]; files?: string[]; filter?: boolean; lines?: Record<string, [number, number][]>; beside?: string[]; libraries?: boolean }
interface FindWhere { folders: IFolderQuery<URI>[]; only?: readonly string[]; filter?: (files: string[]) => Promise<string[]>; lines?: Map<string, [number, number][]>; direct?: URI; all?: boolean; libraries?: boolean }
const findGlobName = (name: string) => name.replace(/[[\]{}*?]/gu, '[$&]');
const findPath = (value: string) => value.replace(/[\\/]+$/u, '').toLowerCase().replaceAll('\\', '/');

export function connectFind(workbench: FindWorkbench) {
	let window: ReturnType<typeof createFindWindow> | undefined, librarySearches = 0, closePopup: { kind: string; close(): void } | undefined, closeNothing: (() => void) | undefined, previous: string[] = [];
	const view = readFindView(workbench.read(findWindowStorageKey), workbench.setting?.('rocketbrain.find.keepScope') === true), drops: (() => void)[] = [];
	const say = (error: unknown) => { const text = error instanceof Error ? error.message : String(error); if (text && text !== 'Canceled') workbench.prompt(3, text, []); };

	// Runs once, with the services of the workbench.
	let previewOf: FindHost['preview'] | undefined;
	const start = (accessor: ServicesAccessor) => {
		if (window) return;
		const searching = accessor.get(ISearchService), settings = accessor.get(IConfigurationService), workspace = accessor.get(IWorkspaceContextService), texts = accessor.get(ITextModelService), models = accessor.get(IModelService), files = accessor.get(IFileService), editors = accessor.get(IEditorService), codeEditors = accessor.get(ICodeEditorService), bulk = accessor.get(IBulkEditService), pick = accessor.get(IFileDialogService), make = accessor.get(IInstantiationService);
		const folders = () => workspace.getWorkspace().folders.filter(folder => folder.uri.scheme === 'file');
		// As in the originals a file that Git ignores is a file of the project. What a build writes, and other folders the project leaves out, are not searched: `left`.
		const folderQuery = (folder: URI, more: Partial<IFolderQuery<URI>> = {}, left: readonly string[] = []): IFolderQuery<URI> => {
			// SearchService does not add these settings of the folder.
			const config = settings.getValue<ISearchConfiguration>({ resource: folder }), at = findPath(folder.fsPath) + '/', excluded = { ...config?.files?.exclude, ...config?.search?.exclude, ...Object.fromEntries(left.filter(path => (findPath(path) + '/').startsWith(at) && findPath(path) + '/' !== at).map(path => [path.replaceAll('\\', '/').slice(at.length).split('/').map(findGlobName).join('/'), true])) };
			return { folder, ...Object.keys(excluded).length ? { excludePattern: [{ pattern: excluded }] } : {}, fileEncoding: config?.files?.encoding, disregardIgnoreFiles: true, disregardGlobalIgnoreFiles: true, disregardParentIgnoreFiles: true, ignoreSymlinks: !config?.search?.followSymlinks, ...more };
		};
		const textOf = async (uri: URI): Promise<string> => {
			const open = models.getModel(uri); if (open) return open.getValue();
			if (files.hasProvider(uri)) return (await files.readFile(uri, { limits: { size: 8 * 1024 * 1024 } })).value.toString();
			// The definitions that a data source keeps are no files: the extension tells their text.
			const told = await texts.createModelReference(uri); try { return told.object.textEditorModel.getValue(); } finally { told.dispose(); }
		};
		const oneOf = async (paths: readonly string[]) => { const places = new Map<string, Record<string, boolean>>(); for (const path of paths) { const uri = URI.file(path), folder = URI.joinPath(uri, '..').toString(), names = places.get(folder) ?? {}; names[findGlobName(uri.path.split('/').at(-1)!)] = true; places.set(folder, names); } return [...places].map(([folder, includePattern]) => folderQuery(URI.parse(folder), { includePattern })); };

		// Where the query looks. The filter picks the files of a named scope from what was found.
		const places = async (query: FindQuery): Promise<FindWhere> => {
			const left = await workbench.run<string[]>('rocketbrain.project.excludedFolders').catch(() => undefined) ?? [], whole = () => folders().map(folder => folderQuery(folder.uri, {}, left));
			if (query.kind === 'directory') {
				const path = query.directory.trim(); if (!path) throw new Error(findDirectoryProblem(path));
				const uri = /^(?:[a-z]:[\\/]|[\\/])/iu.test(path) ? URI.file(path) : URI.joinPath(folders()[0]?.uri ?? URI.file('/'), path.replaceAll('\\', '/')), stat = await files.stat(uri).catch(() => undefined);
				if (!stat?.isDirectory) throw new Error(findDirectoryProblem(path)); return { folders: [folderQuery(uri, {}, left)], all: /[\\/]\.idea(?:[\\/]|$)/iu.test(uri.fsPath), ...query.recursive ? {} : { direct: uri } };
			}
			if (!folders().length) throw new Error('Open a project folder to search its files.');
			const id = query.kind === 'module' ? `module:${query.module}` : query.kind === 'scope' ? query.scope || 'project' : 'project';
			if (id === 'project') return { folders: whole() };
			if (id === 'previous') return { folders: await oneOf(previous), only: previous, all: true };
			const found = await workbench.run<FindScopePlaces>('rocketbrain.project.findScope', { id, ...id === 'hierarchy' ? { base: query.base } : {} });
			if (found?.files) return { folders: await oneOf(found.files), only: found.files, all: true, ...found.lines ? { lines: new Map(Object.entries(found.lines).map(([path, lines]) => [findPath(path), lines])) } : {} };
			if (found?.folders) return { folders: found.folders.map(folder => folderQuery(URI.file(folder), {}, left)) };
			return { folders: [...whole(), ...(found?.beside ?? []).map(folder => folderQuery(URI.file(folder)))], ...found?.libraries && query.replace === undefined ? { libraries: true } : {}, ...found?.filter ? { filter: async paths => await workbench.run<string[]>('rocketbrain.project.findScope', { id, files: paths }) ?? [] } : {} };
		};
		// The texts of the libraries come after the files. The window has shown those by then: a JDK takes some seconds.
		const inLibraries = async (query: FindQuery, limit: number, stop: AbortSignal): Promise<FindAnswer> => {
			const id = `find-${++librarySearches}`, mask = query.masked ? readFindMask(query.mask) : { include: [], exclude: [] }, halt = () => void workbench.run('rocketbrain.project.findInLibraries.stop', id).catch(() => undefined); if (stop.aborted) return { places: [], more: false };
			stop.addEventListener('abort', halt);
			try {
				const found = await workbench.run<FindAnswer>('rocketbrain.project.findInLibraries', { id, text: query.text, regex: query.regex, words: query.words, matchCase: query.matchCase, ...mask, limit });
				return { places: (found?.places ?? []).map(place => ({ ...place, ...findShownLine(place.text, place.from, place.to) })), more: found?.more === true };
			} finally { stop.removeEventListener('abort', halt); }
		};
		const inContexts = async (found: FindPlace[], query: FindQuery, stop: AbortSignal): Promise<FindPlace[]> => {
			if (query.filter === 'anywhere') return found; const contexts = new Map<string, { starts: number[]; list: ReturnType<typeof findContexts> }>();
			for (const uri of new Set(found.map(place => place.uri))) { const text = await textOf(URI.parse(uri)).catch(() => ''), starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1); contexts.set(uri, { starts, list: findContexts(text, uri) }); if (stop.aborted) return []; }
			return found.filter(place => { const { starts, list } = contexts.get(place.uri)!, at = (starts[place.line - 1] ?? 0) + place.column - 1; return findFilterFits(query.filter, list.find(([from, to]) => from <= at && at < to)?.[2]); });
		};
		const search = async (query: FindQuery, limit: number, stop: AbortSignal, tell?: (answer: FindAnswer) => void): Promise<FindAnswer> => {
			const { libraries, answer } = await inFiles(query, limit, stop); if (!libraries || stop.aborted || answer.places.length >= limit) return { ...answer, more: answer.more || libraries && answer.places.length >= limit };
			tell?.({ ...answer, more: true }); const isSifted = query.filter !== 'anywhere', found = await inLibraries(query, isSifted ? findWindowLimit : limit - answer.places.length, stop), fits = await inContexts(found.places, query, stop); if (stop.aborted) return { places: [], more: false };
			return { ...answer, places: [...answer.places, ...fits].slice(0, limit), more: answer.more || found.more || answer.places.length + fits.length > limit };
		};
		const inFiles = async (query: FindQuery, limit: number, stop: AbortSignal): Promise<{ answer: FindAnswer; libraries: boolean }> => {
			const where = await places(query); return { answer: stop.aborted ? { places: [], more: false } : await onDisk(where, query, limit, stop), libraries: where.libraries === true };
		};
		const onDisk = async (where: FindWhere, query: FindQuery, limit: number, stop: AbortSignal): Promise<FindAnswer> => {
			if (query.text.length > 2000) throw new Error('The text to find can have up to 2000 characters.');
			const mask = query.masked ? readFindMask(query.mask) : { include: [], exclude: [] }; if (stop.aborted || !where.folders.length) return { places: [], more: false };
			const sifted = !!where.filter || !!where.lines || query.filter !== 'anywhere', cancel = new CancellationTokenSource(), halt = () => cancel.cancel(); stop.addEventListener('abort', halt);
			const all = query.settings === true || where.all === true, globs = (names: string[], deep = true) => Object.fromEntries(names.map(name => [deep ? `**/${name}` : name, true])), include = mask.include.length ? globs(mask.include, !where.direct) : where.direct ? { '*': true } : undefined;
			const asked: ITextQuery = { type: 2, folderQueries: where.folders, contentPattern: findPattern(query), maxResults: sifted ? findWindowLimit : limit + 1, onlyFileScheme: true, previewOptions: { matchLines: 1, charsPerLine: 1000 }, ...include ? { includePattern: include } : {}, ...mask.exclude.length || !all ? { excludePattern: { ...globs(mask.exclude), ...all ? {} : findSettings } } : {} };
			const matches = new Map<string, IFileMatch[]>();
			try {
				// What is open and changed is told first; the same file on the disk is then left out.
				const answer = await searching.textSearch(asked, cancel.token, item => { if (!('resource' in item) || !item.resource || item.resource.scheme !== 'file') return; const key = item.resource.toString(), list = matches.get(key); if (list) list.push(item as IFileMatch); else matches.set(key, [item as IFileMatch]); });
				if (stop.aborted) return { places: [], more: false };
				let found: FindPlace[] = [];
				for (const [uri, list] of matches) {
					if (where.direct && URI.joinPath(URI.parse(uri), '..').toString() !== where.direct.toString() && findPath(URI.joinPath(URI.parse(uri), '..').fsPath) !== findPath(where.direct.fsPath)) continue;
					for (const item of list) for (const result of item.results ?? []) if ('rangeLocations' in result) {
						const lines = result.previewText.split('\n');
						for (const { source, preview } of result.rangeLocations) { const line = lines[preview.startLineNumber] ?? ''; found.push({ uri, line: source.startLineNumber + 1, column: source.startColumn + 1, endLine: source.endLineNumber + 1, endColumn: source.endColumn + 1, ...findShownLine(line, preview.startColumn, preview.endLineNumber > preview.startLineNumber ? line.length : preview.endColumn) }); }
					}
				}
				// Of a file that is open the search looks at the folder only, and not at the name that was asked for.
				if (where.only) { const only = new Set(where.only.map(findPath)); found = found.filter(place => only.has(findPath(URI.parse(place.uri).fsPath))); }
				if (where.filter) { const fits = new Set(await where.filter([...new Set(found.map(place => URI.parse(place.uri).fsPath))])); found = found.filter(place => fits.has(URI.parse(place.uri).fsPath)); }
				if (where.lines) { const { lines } = where; found = found.filter(place => lines.get(findPath(URI.parse(place.uri).fsPath))?.some(([from, to]) => place.line <= to && place.endLine >= from)); }
				found = await inContexts(found, query, stop); if (stop.aborted) return { places: [], more: false };
				const names = new Map(found.map(place => [place.uri, URI.parse(place.uri).path.toLowerCase()])), folder = (uri: string) => names.get(uri)!.slice(0, names.get(uri)!.lastIndexOf('/'));
				found.sort((a, b) => a.uri === b.uri ? a.line - b.line || a.column - b.column : folder(a.uri).localeCompare(folder(b.uri)) || names.get(a.uri)!.localeCompare(names.get(b.uri)!));
				const more = found.length > limit || !!answer.limitHit; found = found.slice(0, limit);
				// The window says when the settings files hold the text too.
				const hidden = all || limit !== findWindowLimit || where.filter || where.direct || where.libraries ? undefined : await searching.textSearch({ ...asked, maxResults: 1, includePattern: mask.include.length ? Object.fromEntries(mask.include.map(name => [`**/.idea/**/${name}`, true])) : Object.fromEntries(Object.keys(findSettings).map(name => [name === '**/.idea' ? '**/.idea/**' : name, true])), excludePattern: globs(mask.exclude) }, cancel.token);
				return { places: found, more, ...hidden?.results.length ? { skipped: true } : {} };
			} finally { stop.removeEventListener('abort', halt); cancel.dispose(); }
		};
		const fill = async (ranges: readonly FindRange[]): Promise<FindPlace[]> => {
			const lines = new Map<string, string[]>(); for (const uri of new Set(ranges.map(range => range.uri))) lines.set(uri, (await textOf(URI.parse(uri)).catch(() => '')).split('\n'));
			return ranges.flatMap(range => { const line = lines.get(range.uri)![range.line - 1]; return line === undefined ? [] : [{ ...range, ...findShownLine(line, range.column - 1, range.endLine > range.line ? line.length : range.endColumn - 1) }]; });
		};
		const replace = async (list: readonly FindPlace[], query: FindQuery): Promise<FindEdit[]> => {
			const pattern = new ReplacePattern(query.replace ?? '', findPattern(query)), byFile = new Map<string, FindPlace[]>(), edits: FindEdit[] = [], changes: ResourceTextEdit[] = [], held: { dispose(): void }[] = []; let left = 0;
			for (const place of list) { const own = byFile.get(place.uri); if (own) own.push(place); else byFile.set(place.uri, [place]); }
			try {
				for (const [uri, own] of byFile) {
					const found = await texts.createModelReference(URI.parse(uri)); held.push(found); const model = found.object.textEditorModel;
					for (const place of own) {
						const range = { startLineNumber: place.line, startColumn: place.column, endLineNumber: place.endLine, endColumn: place.endColumn }, before = model.getValueInRange(range, 1 /* LF */), after = pattern.getReplaceString(before, query.preserveCase);
						// Text that changed since the search stays as it is.
						if (after === null || !before) { left++; continue; }
						edits.push({ uri, line: place.line, column: place.column, endLine: place.endLine, endColumn: place.endColumn, text: after }); changes.push(new ResourceTextEdit(model.uri, { range, text: after }, model.getVersionId()));
					}
				}
				if (changes.length && !(await bulk.apply(changes, { label: 'Replace in Files', code: 'undoredo.replaceInFiles', respectAutoSaveConfig: true })).isApplied) throw new Error('The files could not be changed.');
			} finally { for (const item of held) item.dispose(); }
			if (left) workbench.prompt(2, `${left} ${left === 1 ? 'occurrence has' : 'occurrences have'} changed since the search and ${left === 1 ? 'was' : 'were'} not replaced.`, []);
			return edits;
		};

		const host: FindHost = {
			root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, mode: workbench.mode, menu: workbench.menu, say,
			// The path of a folder keeps the drive letter as it was given, so the texts of the URIs are compared.
			file: uri => { const own = URI.parse(uri), parts = own.path.split('/'), name = parts.at(-1)!;
				// A text of a library: the archive and the folder in it. What stands right in the archive is named with it.
				if (own.scheme === findLibraryScheme) { const [, archive = '', inside = ''] = /^.*?([^/]+\.(?:jar|zip)!)\/(.*)$/iu.exec(own.path) ?? []; return { name: inside.includes('/') ? name : `${archive}/${name}`, path: own.path.slice(1), folder: inside.includes('/') ? `${archive}/${inside.slice(0, inside.lastIndexOf('/'))}` : '' }; }
				const folder = folders().filter(item => { const at = item.uri.toString().replace(/\/$/u, ''), text = own.toString(); return text === at || text.startsWith(at + '/'); }).sort((a, b) => b.uri.path.length - a.uri.path.length)[0]; // A file outside the project, as a console of a data source, is under its whole folder.
				return { name, path: own.fsPath, folder: !folder && own.scheme === 'file' ? own.fsPath.slice(0, own.fsPath.length - name.length - 1) : parts.slice(0, -1).join('/').slice(folder ? folder.uri.path.replace(/\/$/u, '').length + 1 : 0) }; },
			search, fill, replace,
			preview: (box, plain) => {
				let services: IInstantiationService | undefined, editor: CodeEditorWidget | undefined, held: { uri: string; dispose(): void } | undefined, turn = 0, gone = false;
				const marks = (place: FindPreviewPlace, all: readonly FindPreviewPlace[], around?: number) => { const range = (item: FindPreviewPlace) => ({ startLineNumber: item.line, startColumn: item.column, endLineNumber: item.endLine, endColumn: item.endColumn }); decorations?.clear(); if (!plain) decorations = editor!.createDecorationsCollection(all.map(item => ({ range: range(item), options: { description: 'rocketbrain-find', className: item === place || item.line === place.line && item.column === place.column ? 'rb-fd-here' : 'rb-fd-there' } }))); editor!.setPosition({ lineNumber: place.line, column: place.column }); apart(all, around); editor!.revealRangeInCenter(range(place)); tell(place); };
				// The lines between the places are left out, with a wave where they were.
				let waves: string[] = []; const apart = (all: readonly FindPreviewPlace[], around?: number) => {
					const last = editor!.getModel()?.getLineCount() ?? 0, hidden: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }[] = []; let next = 1;
					if (around !== undefined) { for (const item of [...all].sort((a, b) => a.line - b.line)) { const from = Math.max(1, item.line - around); if (from > next) hidden.push({ startLineNumber: next, startColumn: 1, endLineNumber: from - 1, endColumn: 1 }); next = Math.max(next, Math.min(last, item.endLine + around) + 1); } if (next <= last) hidden.push({ startLineNumber: next, startColumn: 1, endLineNumber: last, endColumn: 1 }); }
					editor!.setHiddenAreas(hidden); editor!.changeViewZones(zones => { for (const id of waves) zones.removeZone(id); waves = hidden.filter(area => area.startLineNumber > 1 && area.endLineNumber < last).map(area => { const domNode = box.ownerDocument.createElement('div'); domNode.className = 'rb-ir-gap'; return zones.addZone({ afterLineNumber: area.startLineNumber - 1, heightInPx: 12, domNode, showInHiddenAreas: true }); }); });
				};
				// What is said about a place stands below it, as a balloon.
				let said: IContentWidget | undefined; const quiet = () => { if (said) editor?.removeContentWidget(said); said = undefined; };
				const tell = (place: FindPreviewPlace) => { quiet(); if (!place.note) return; const balloon = box.ownerDocument.createElement('div'); balloon.className = 'rb-fw-why'; balloon.textContent = place.note; balloon.setAttribute('role', 'note'); const own = said = { allowEditorOverflow: true, getId: () => 'rocketbrain.find.why', getDomNode: () => balloon, getPosition: () => ({ position: { lineNumber: place.line, column: place.column }, preference: [2 /* below */, 1 /* above */] }) }; editor!.addContentWidget(own); };
				let decorations: ReturnType<CodeEditorWidget['createDecorationsCollection']> | undefined;
				return {
					show: (place, all, around) => {
						const own = ++turn; if (!place) { quiet(); decorations?.clear(); editor?.setModel(null); held?.dispose(); held = undefined; return; }
						if (held?.uri === place.uri) { marks(place, all, around); return; }
						void texts.createModelReference(URI.parse(place.uri)).then(found => {
							if (gone || own !== turn) { found.dispose(); return; }
							editor ??= (services ??= previewServices(make)).createInstance(CodeEditorWidget, box, { minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, lineNumbersMinChars: 4, folding: plain === true, codeLens: false, inlayHints: { enabled: 'off' }, overviewRulerLanes: 0, stickyScroll: { enabled: false }, fixedOverflowWidgets: true }, {});
							quiet(); decorations?.clear(); editor.setModel(found.object.textEditorModel); held?.dispose(); held = { uri: place.uri, dispose: () => found.dispose() }; waves = []; marks(place, all, around);
						}).catch(() => { if (!gone && own === turn) { editor?.setModel(null); held?.dispose(); held = undefined; } });
					},
					dispose: () => { gone = true; quiet(); decorations?.clear(); editor?.setModel(null); editor?.dispose(); services?.dispose(); held?.dispose(); held = undefined; },
				};
			},
			// A table of Full-text Search opens its rows, the others their file.
			open: (place, how) => place.table ? workbench.run(place.table.command, ...place.table.args ?? []) : place.uri.startsWith(`${findLibraryScheme}:`) ? workbench.run('rocketbrain.project.openLibraryText', { uri: place.uri, line: place.line, column: place.column, endLine: place.endLine, endColumn: place.endColumn, keep: how?.keep === true, beside: how?.split === true }) : editors.openEditor({ resource: URI.parse(place.uri), options: { selection: { startLineNumber: place.line, startColumn: place.column, endLineNumber: place.endLine, endColumn: place.endColumn }, preserveFocus: how?.keep === true, pinned: true } }, how?.split ? SIDE_GROUP : undefined),
			// The whole project can be searched before the extension answers.
			modules: async () => (await workbench.run<{ name: string }[]>('rocketbrain.project.findModules').catch(() => undefined) ?? []).map(module => module.name),
			scopes: async () => (await workbench.run<FindScope[]>('rocketbrain.project.findScopes').catch(() => undefined) ?? [{ id: 'project', label: 'Project Files' }]).map(scope => scope.id === 'previous' && !previous.length ? { ...scope, off: true } : scope),
			chooseClass: before => workbench.run<string>('rocketbrain.desktop.chooseClassDialog', { title: 'Choose Class of the Hierarchy', value: before ?? '' }),
			editScopes: () => void workbench.run('rocketbrain.desktop.settingsDialog', { page: 'Appearance & Behavior > Scopes' }).catch(say),
			pickFolder: async folder => (await pick.showOpenDialog({ title: 'Select Directory', canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: folder ? URI.file(folder) : folders()[0]?.uri }))?.[0]?.fsPath,
			owners: async places => {
				const files = new Map<string, number[]>(); places.forEach(({ uri }, index) => { if (/\.java$/iu.test(uri)) files.set(uri, [...files.get(uri) ?? [], index]); }); if (!files.size) return [];
				const answer = await workbench.run<Record<string, (FindOwner[] | undefined)[]>>('rocketbrain.project.findOwners', Object.fromEntries([...files].map(([uri, list]) => [uri, list.map(index => [places[index].line, places[index].column])]))) ?? {}, owners: (FindOwner[] | undefined)[] = [];
				for (const [uri, list] of files) list.forEach((index, at) => { owners[index] = answer[uri]?.[at]; }); return owners;
			},
			groups: async uris => { const paths = new Map(uris.map(uri => [URI.parse(uri).fsPath, uri])), found = await workbench.run<Record<string, FindGroup>>('rocketbrain.project.findGroups', [...paths.keys()]) ?? {}; return Object.fromEntries(Object.entries(found).map(([path, group]) => [paths.get(path) ?? path, group])); },
			confirm: async request => !!await showGitConfirm({ root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, menu: workbench.menu, pickFile: async () => undefined, pickFolder: async () => undefined }, { ...request, mark: 'question' }),
			save: async (name, text) => { const target = await pick.showSaveDialog({ title: 'Export to Text File', defaultUri: URI.joinPath(await pick.defaultFilePath(), name) }); if (target) await files.writeFile(target, VSBuffer.fromString(text)); },
			usagesAgain: (usages, scope) => workbench.run(scope ? usages.settings ?? 'rocketbrain.java.findUsages.options' : usages.again ?? 'rocketbrain.java.findUsages.rerun', { id: usages.id }),
			hideWindow: () => { if (workbench.pane()?.getClientRects().length) workbench.hide(); },
			usagesClosed: (id, usages) => void workbench.run(usages?.closed ?? 'rocketbrain.java.findUsages.close', { id }).catch(() => undefined),
			act: (action, left, checks) => workbench.run(action.command!, ...Array.isArray(action.args) ? action.args : [], ...left.length || checks ? [left] : [], ...checks ? [checks] : []),
			showWindow: () => workbench.run('rocketbrain.java.findResults.focus').then(() => { workbench.changed(); setTimeout(() => { if (window) workbench.changed(); }, 300); }),
			limit: () => { const value = settings.getValue<number>('rocketbrain.workbench.findPreviewMaxResults'); return Number.isInteger(value) && value >= 1 && value <= 10000 ? value : 100; },
			readState: () => workbench.read(findWindowStorageKey), writeState: value => workbench.write(findWindowStorageKey, value),
		};
		const made = window = createFindWindow(host, view, asked => popup(asked)); previewOf = host.preview;
		// The files of the last results, for the scope Files in previous search result.
		const show = async (query: FindQuery, newTab: boolean) => { await made.show(query, newTab); }, inner = host.search;
		host.search = async (query, limit, stop, tell) => { const answer = await inner(query, limit, stop, tell); if (limit === findWindowLimit && !(query.kind === 'scope' && query.scope === 'previous') && !stop.aborted) previous = [...new Set(answer.places.map(place => URI.parse(place.uri)).filter(uri => uri.scheme === 'file').map(uri => uri.fsPath))]; return answer; };
		const popup = (asked: FindStart) => {
			const kind = asked.replace ? 'replace' : 'find';
			if (closePopup && workbench.root.querySelector('.rb-fd')) { if (closePopup.kind === kind && !asked.query && !asked.directory) { workbench.root.querySelector<HTMLElement>('.rb-fd textarea')?.focus(); return; } closePopup.close(); }
			if (workbench.dialogs.closeDialog) return;
			closePopup = { kind, close: showFindPopup(host, view, asked, { show }) };
		};
		const asked = (replacing: boolean) => (_: ServicesAccessor, request?: { directory?: string; text?: string }) => {
			const editor = request?.directory ? undefined : codeEditors.getFocusedCodeEditor() ?? codeEditors.getActiveCodeEditor(), selection = editor?.getSelection(), picked = editor && selection && !selection.isEmpty() ? editor.getModel()?.getValueInRange(selection, 1 /* LF */) : undefined;
			popup({ replace: replacing, text: typeof request?.text === 'string' ? request.text : picked && picked.length <= 2000 ? picked : undefined, directory: typeof request?.directory === 'string' ? request.directory : undefined });
		};
		const commands: Record<string, (accessor: ServicesAccessor, ...args: never[]) => unknown> = {
			findInFilesDialog: asked(false), replaceInFilesDialog: asked(true),
			findUsagesWindow: (_, usages: FindUsages, newTab?: boolean) => usages && typeof usages.id === 'string' && Array.isArray(usages.places) ? made.usages(usages, newTab === true) : undefined,
			typeMigrationWindow: (_, request: unknown) => isTypeMigration(request) ? made.migration(request) : undefined,
			findNothing: (_, request: FindNothing) => {
				if (typeof request?.heading !== 'string' || typeof request.where !== 'string') return; closeNothing?.();
				closeNothing = showFindNothing(workbench.root, workbench.button(), request, () => void workbench.run(request.options?.command ?? 'rocketbrain.java.findUsages.settings', ...request.options?.args ?? []).catch(say));
			},
			// A search given by another window, such as the text of Search Everywhere.
			'findWindow.show': (_, asked?: { text?: string; matchCase?: boolean; words?: boolean; regex?: boolean; mask?: string }) => {
				if (!asked?.text) return; const query: FindQuery = { ...readFindView(null).query, text: asked.text, matchCase: !!asked.matchCase, words: !!asked.words, regex: !!asked.regex, ...asked.mask ? { masked: true, mask: asked.mask } : {}, ...workbench.mode() === 'database' ? { kind: 'scope', scope: 'project' } : {} };
				return show(query, view.newTab);
			},
			'findWindow.next': () => made.next(1), 'findWindow.previous': () => made.next(-1), 'findWindow.rerun': () => made.rerun(), 'findWindow.settings': () => made.settings(),
			...Object.fromEntries((['next', 'previous', 'close', 'closeAll', 'closeOthers', 'pin'] as const).map(name => [`findTab.${name}`, () => made.tab(name)])),
			...Object.fromEntries((['singleClick', 'sortMembers', 'usagesInNewTab'] as const).map(name => [`findTab.${name}`, () => made.toggle(name)])), 'findTab.target': () => made.target(),
		};
		for (const [name, action] of Object.entries(commands)) { const item = CommandsRegistry.registerCommand(`rocketbrain.desktop.${name}`, action as (accessor: ServicesAccessor, ...args: unknown[]) => unknown); drops.push(() => item.dispose()); }
		workbench.changed();
	};
	const opened = CommandsRegistry.registerCommand('rocketbrain.desktop.find.connect', start); drops.push(() => opened.dispose());
	void workbench.run('rocketbrain.desktop.find.connect').catch(say);
	return {
		get filled() { return window?.filled === true; },
		// What the menus of the window mark and show.
		option: (name: string) => window?.option(name) === true,
		// The usages that the Dependency Viewer shows below its trees.
		part: (usages: FindUsages) => window?.part(usages),
		// The same preview beside the results of an inspection.
		preview: (box: HTMLElement, plain?: boolean) => previewOf?.(box, plain) ?? { show: () => undefined, dispose: () => undefined },
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { if (!window) return; window.header(button, shown); if (shown) window.attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { closePopup?.close(); for (const drop of drops.splice(0)) drop(); window?.dispose(); window = undefined; },
	};
}
// END ROCKETBRAIN FIND CONNECT
