import type { FindPreview, FindRange } from './rocketbrainFindWindow.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { createInspectionResults } from './rocketbrainInspectionResults.js';
import type { InspectedReport } from './rocketbrainInspectionResults.js';
import { showInspectionExport, showInspectionNames, showInspectionScope } from './rocketbrainInspectionRuns.js';
import type { InspectedAsked, InspectedName } from './rocketbrainInspectionRuns.js';
import type { MarkupHost } from './rocketbrainMessagesWindow.js';

// BEGIN ROCKETBRAIN INSPECTION CONNECT
// Puts the windows of Inspect Code… and its sisters into the workbench, with the commands the extension calls. Database mode reaches them from
// the Files window, a fix and the banner of a file without a dialect: DataGrip 2026.3 has none of them in its main menu.
export interface InspectionConnectHost extends Omit<MarkupHost, 'editor'> {
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
	editor(): void; changed(): void; show(): Promise<unknown>;
	preview(box: HTMLElement): FindPreview; open(place: FindRange, stay: boolean): Promise<unknown>;
}
export function connectInspections(host: InspectionConnectHost) {
	const drops: { dispose(): void }[] = [], dialogs: GitDialogHost = Object.assign(host.dialogs, { menu: host.menu, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) });
	const settings = (more: object) => host.run('rocketbrain.desktop.settingsDialog', more), browse = (folder: string) => host.run<string>('rocketbrain.desktop.pickPath', { folder: true, title: 'Select Output Directory', open: folder });
	// Many names are SQL, and a file type can be chosen by hand: the language of the file that was just opened says whose usages are meant.
	let pane: { getControl?(): { getModel?(): { getLanguageId?(): string } | null } | undefined } | undefined;
	const languageOf = async (uri: string) => pane?.getControl?.()?.getModel?.()?.getLanguageId?.() ?? await host.run<string>('rocketbrain.desktop.usualFileType', uri);
	const results = createInspectionResults({
		root: host.root, run: host.run, menu: host.menu, say: host.say, copy: host.copy, read: host.read, write: host.write, editor: host.editor, show: host.show, changed: host.changed, preview: host.preview, open: async (place, stay) => { pane = await host.open(place, stay) as typeof pane; },
		act: request => host.run('rocketbrain.java.inspections.act', request), usages: async uri => host.run(await languageOf(uri) === 'sql' ? 'rocketbrain.sql.findUsages' : 'rocketbrain.java.findUsages'), settings: inspection => void settings({ page: 'Editor > Inspections', ...inspection ? { inspection } : {} }).catch(host.say),
	});
	const closed = () => new Promise<void>(resolve => { const view = host.root.ownerDocument.defaultView!, look = () => { if (dialogs.closeDialog) view.setTimeout(look, 200); else resolve(); }; view.setTimeout(look, 200); });
	const isAsked = (value: unknown): value is InspectedAsked => ['inspect', 'cleanup', 'one', 'again'].includes((value as InspectedAsked | undefined)?.kind!) && Array.isArray((value as InspectedAsked).profiles);
	const commands: Record<string, (...args: unknown[]) => unknown> = {
		// "Configure…" opens the settings; the window comes back when they are closed.
		ask: async asked => { if (!isAsked(asked) || dialogs.closeDialog) return undefined; const answer = await showInspectionScope(dialogs, asked, page => void settings({ page }).catch(host.say)); if (answer?.configure) { await settings({ page: 'Editor > Inspections' }); await closed(); } return answer; },
		find: rows => Array.isArray(rows) && !dialogs.closeDialog ? showInspectionNames(dialogs, rows as InspectedName[]) : undefined,
		export: asked => dialogs.closeDialog ? undefined : showInspectionExport(dialogs, asked as { format: string; title: string; folder: string }, browse),
		show: report => results.take(report as InspectedReport), closeAll: () => results.closeAll(),
	};
	for (const [name, run] of Object.entries(commands)) drops.push(host.command(`rocketbrain.desktop.inspections.${name}`, async (...args) => { try { return await run(...args); } catch (error) { host.say(error); return undefined; } }));
	return { extra: results.extra, dispose() { for (const drop of drops.splice(0)) drop.dispose(); results.dispose(); } };
}
// END ROCKETBRAIN INSPECTION CONNECT
