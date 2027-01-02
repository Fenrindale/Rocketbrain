import type { ITreeView } from '../common/views.js';
import { expandWholeTree } from './rocketbrainFilesHeader.js';
import type { ContextMenuSpec, MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';

// BEGIN ROCKETBRAIN FILES MENU
// The context menus of the rows of Files that are no file and no directory of the project: the folders of the project, Scratches and Consoles and what stands
// below it (DataGrip 2026.3, 2026-12-31; docs/desktop-05790-files-menus.md). They have the rows of the recorded menus of a file and of a directory, so they are
// made of those: what is not named here stays as it is there. A row without a command is off.

type FilesMenuRow = Exclude<MainMenuSpecRow, '-'>;
/** What becomes of a recorded row: another row, several, or none. A row without a rule stays. */
type FilesRules = Record<string, (row: FilesMenuRow) => MainMenuSpecRow | readonly MainMenuSpecRow[] | undefined>;

const offRow = ({ t, k }: FilesMenuRow): FilesMenuRow => ({ t, ...k ? { k } : {} });
const runs = (c: string, more: Partial<FilesMenuRow> = {}) => (row: FilesMenuRow): FilesMenuRow => ({ ...offRow(row), c, ...more });
const goes = (): undefined => undefined;
const within = (rules: FilesRules) => (row: FilesMenuRow): FilesMenuRow => ({ ...row, s: filesRowsBy(row.s ?? [], rules) });

/** The rows with the rules applied. A line that has nothing before it, or another line, goes. */
export function filesRowsBy(rows: readonly MainMenuSpecRow[], rules: FilesRules): MainMenuSpecRow[] {
	const made: MainMenuSpecRow[] = [];
	for (const row of rows) {
		const next = row === '-' ? row : Object.hasOwn(rules, row.t) ? rules[row.t](row) : row;
		for (const item of next === undefined ? [] : next === '-' ? [next] : Array.isArray(next) ? next as readonly MainMenuSpecRow[] : [next as FilesMenuRow]) if (item !== '-' || made.length && made.at(-1) !== '-') made.push(item);
	}
	while (made.at(-1) === '-') made.pop();
	return made;
}

const consoleCommand = (name: string) => `rocketbrain.db.files.${name}`, off = (row: FilesMenuRow) => offRow(row);
// Rocketbrain keeps no history of what is outside the project.
const noHistory = within({ 'Show History…': off });
const newRows = (rows: readonly MainMenuSpecRow[]) => (row: FilesMenuRow): FilesMenuRow => ({ ...row, s: [...rows] });
const scratchFile: MainMenuSpecRow = { t: 'Scratch File', k: 'Ctrl+Alt+Shift+Insert', c: 'rocketbrain.editor.scratchFile' };
// What New holds in the folder of a data source, and at a query console. Only SQL files stand in such a folder.
const sourceNew = newRows([{ t: 'SQL File', c: consoleCommand('newSqlFile') }, '-', { t: 'File' }, scratchFile, { t: 'Directory', c: consoleCommand('newDirectory') }, { t: 'Markdown File' },
	{ t: 'Query Console', k: 'Ctrl+Shift+Q', c: consoleCommand('newConsole') }, { t: 'Query File…', k: 'Ctrl+Alt+Shift+Q', c: 'rocketbrain.desktop.newQueryFile' }]);
const plainNew = newRows([{ t: 'SQL File' }, '-', { t: 'File' }, scratchFile, { t: 'Directory' }, { t: 'Markdown File' }]);

/** A folder of the project: the project itself, or a directory attached to it. The project itself can't be detached. */
const rootRules: FilesRules = {
	'Cut': off, 'Rename…': off, 'Refactor': within({ 'Rename…': off, 'Move Directory…': off }),
	'Delete…': () => ({ t: 'Detach Directory from Project…', c: 'rocketbrain.db.project.detachDirectory', e: 'viewItem != rocketbrain.dbFiles.projectRoot' }), 'Exclude from Project': off
};
/** What all folders below Scratches and Consoles have in common. They are not in the project, so Git and bookmarks know nothing of them. */
const placeRules: FilesRules = {
	'New': plainNew, 'Cut': off, 'Copy': off, 'Paste': off, 'Rename…': off, 'Refactor': within({ 'Rename…': off, 'Move Directory…': off, 'Copy Directory…': off }), 'Bookmarks': within({ 'Add Bookmark': off }),
	'Delete…': off, 'Exclude from Project': goes, 'Local History': noHistory, 'Git': goes
};
const scratchesRules: FilesRules = { ...placeRules, 'New': within({ 'Data Source in Path': goes }), 'Paste': row => row };
const consolesRules: FilesRules = { ...placeRules, 'Delete…': runs(consoleCommand('deleteConsoles')) };
const sourceRules: FilesRules = { ...consolesRules, 'New': sourceNew };
const consoleRules: FilesRules = {
	'New': sourceNew, 'Cut': off, 'Paste': off, 'Rename…': runs(consoleCommand('renameConsole')),
	'Refactor': within({ 'Rename…': runs(consoleCommand('renameConsole')), 'Move File…': runs(consoleCommand('moveConsole')), 'Safe Delete…': runs(consoleCommand('deleteConsole')) }),
	'Bookmarks': within({ 'Add Bookmark': off }), 'Delete…': runs(consoleCommand('deleteConsole')), 'Change Dialect (Generic SQL) to…': goes, 'Override File Type': off, 'Revert File Type Override': goes,
	'Exclude from Project': goes, 'Run Current File': goes, 'More Run/Debug': goes, 'Attach Data Source': goes, 'Local History': noHistory, 'Git': goes, 'Compare File with Editor': goes
};
/** Scratches and Consoles. Its rows were on in DataGrip too, but where they work was not seen: only what needs no place is on here. */
const specialRows = (folder: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => filesRowsBy(folder, {
	...placeRules, 'New': newRows([{ t: 'SQL File' }, '-', scratchFile]), 'Copy Path/Reference…': off, 'Add to Agent Context': goes, 'Find Usages': goes, 'Find in Files…': goes, 'Replace in Files…': goes,
	'Refactor': row => ({ t: row.t, s: [{ t: 'Rename…', k: 'Shift+F6' }, '-', { t: 'Copy…', k: 'F5' }] }), 'Bookmarks': off, 'Reformat Code': goes, 'Delete…': goes, 'Open In': goes, 'Local History': goes,
	'Reload from Disk': goes, 'Compare With…': goes
});

// One condition for all of them: with each further one the list of alternatives that Code OSS writes out is twice as long.
const besideFiles = 'view == rocketbrain.dbFiles && viewItem =~ /^rocketbrain\\.dbFiles\\.(?:projectRoot|attachedRoot|defaultAttachedRoot|special|scratches|console\\w*)$/';
/** `recorded`: the context menus of the Database mode, with those of a file and of a directory of Files. */
export function filesMenus(recorded: readonly ContextMenuSpec[]): ContextMenuSpec[] {
	const rowsOf = (place: string) => recorded.find(spec => spec.place === place)?.items ?? [], file = rowsOf('files-file'), folder = rowsOf('files-directory');
	return ([['root', '(?:projectRoot|attachedRoot|defaultAttachedRoot)', filesRowsBy(folder, rootRules)], ['special', 'special', specialRows(folder)], ['scratches', 'scratches', filesRowsBy(folder, scratchesRules)],
		['consoles', 'consoles', filesRowsBy(folder, consolesRules)], ['source', 'console(?:Source|SourceOrphan|Directory)', filesRowsBy(folder, sourceRules)], ['console', 'console', filesRowsBy(file, consoleRules)]] as const)
		.map(([place, item, items]): ContextMenuSpec => ({ place: `files-${place}`, menu: 'tree', samples: [], whole: besideFiles, scope: `view == rocketbrain.dbFiles && viewItem =~ /^rocketbrain\\.dbFiles\\.${item}$/`, items: [...items] }));
}

// The header of Database Explorer has Scroll from Editor, Expand All and Collapse All before Options, always on (DataGrip 2026.3, 2026-12-31).
// While Autoscroll from Editor is on, the first of them is not there.
export interface DatabaseHeaderActions { tree(): ITreeView | undefined; follows?(): boolean; run(command: string): Promise<unknown>; error(reason: unknown): void }
const databaseHeaders = new WeakMap<HTMLButtonElement, { buttons: readonly HTMLButtonElement[]; follows: boolean; dispose(): void }>();
export function updateDatabaseHeader(options: HTMLButtonElement, isShown: boolean, actions: DatabaseHeaderActions): void {
	const title = options.parentElement, known = databaseHeaders.get(options);
	if (known && isShown && title && known.buttons[0].parentElement === title && known.follows === (actions.follows?.() === true)) return;
	known?.dispose(); databaseHeaders.delete(options);
	if (!isShown || !title) return;
	const follows = actions.follows?.() === true;
	// Expand All reads what was not read yet, which can take a while: Collapse All ends it, and so does a window that is hidden or closed.
	let turn = 0;
	const button = (name: string, icon: string, run: () => Promise<unknown>) => {
		const element = options.ownerDocument.createElement('button');
		element.type = 'button'; element.className = `rb-svc-aim rb-database-header-action codicon codicon-${icon}`; element.title = name; element.setAttribute('aria-label', name);
		element.addEventListener('click', event => { event.stopPropagation(); void run().catch(actions.error); });
		return element;
	};
	const buttons = [...follows ? [] : [button('Scroll from Editor', 'target', () => actions.run('rocketbrain.database.scrollFromEditor'))],
		button('Expand All', 'expand-all', () => { const mine = ++turn; return expandWholeTree(actions.tree, () => mine === turn); }),
		button('Collapse All', 'collapse-all', () => { turn++; return actions.run('workbench.actions.treeView.rocketbrain.databases.collapseAll'); })];
	for (const element of buttons) title.insertBefore(element, options);
	databaseHeaders.set(options, { buttons, follows, dispose() { turn++; for (const element of buttons) element.remove(); } });
}
// END ROCKETBRAIN FILES MENU
