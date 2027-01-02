import { URI } from '../../base/common/uri.js';
import { createDependencyViewer, createModuleWindow, showDependencyRules, showDependencyScope } from './rocketbrainDependencyWindow.js';
import type { DependencyAsked, DependencyHost, DependencyKind, DependencyModules, DependencyReport, DependencyRules } from './rocketbrainDependencyWindow.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { projectMenuRows, showHierarchyExport } from './rocketbrainHierarchyWindow.js';
import type { MarkupHost } from './rocketbrainMessagesWindow.js';

// BEGIN ROCKETBRAIN DEPENDENCY CONNECT
// Puts the windows of rocketbrainDependencyWindow.ts into the workbench, with the commands the extension calls. IntelliJ IDEA has them
// and DataGrip has not, so they belong to Java mode.
interface DependencyTool { show(): Promise<unknown>; hide(): void; pane(): HTMLElement | undefined }
export interface DependencyConnectHost extends Omit<MarkupHost, 'editor'> {
	mode(): 'java' | 'database';
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
	editor(): void;
	// The folder of the project, with a separator at its end.
	folder(): string;
	resource(uri: string): unknown; rowKeys?(uri: string): (key: string) => unknown;
	readonly part: DependencyHost['part'];
	readonly viewer: DependencyTool; readonly modules: DependencyTool;
}
export function connectDependencies(host: DependencyConnectHost) {
	const drops: { dispose(): void }[] = [], outer = { root: host.root, run: host.run, menu: host.menu, say: host.say, copy: host.copy, read: host.read, write: host.write, editor: host.editor };
	const dialogs: GitDialogHost = Object.assign(host.dialogs, { menu: host.menu, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) });
	const act: DependencyHost['act'] = request => host.run('rocketbrain.java.dependencies.act', request), editScopes = () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'Appearance & Behavior > Scopes' }).catch(host.say);
	const rows: DependencyHost['rows'] = (title, uri) => projectMenuRows(title, uri, host);
	// The menu of a row in a page of the extension. The page is a frame and has the focus; `more` names a submenu that has the rows of Project.
	interface PageRow { title?: string; key?: string; more?: string; command?: string; args?: unknown[] }
	drops.push(host.command('rocketbrain.desktop.pageMenu', request => {
		const { x, y, label, uri, rows: asked } = request as { x: number; y: number; label: string; uri?: string; rows: readonly ('-' | PageRow)[] }, frame = host.root.ownerDocument.activeElement, box = frame?.tagName === 'IFRAME' ? frame.getBoundingClientRect() : undefined;
		host.menu({ x: x + (box?.left ?? 0), y: y + (box?.top ?? 0) }, label, asked.map(row => row === '-' ? '-' : row.more ? { title: row.more, rows: projectMenuRows(row.more, uri, host) }
			: { title: row.title ?? '', ...row.key ? { key: row.key } : {}, ...row.command ? { run: () => void host.run(row.command!, ...row.args ?? []).catch(host.say) } : {} }));
	}));
	let path = '';
	const editRules = async () => { if (dialogs.closeDialog) return; const known = await act<DependencyRules>({ do: 'rules' }), next = known && await showDependencyRules(dialogs, known, editScopes); if (next) await act({ do: 'saveRules', ...next }); };
	const exportText = async (text: string) => { if (dialogs.closeDialog) return; const answer = await showHierarchyExport(dialogs, { path, text, copy: host.copy, browse: file => host.run<string>('rocketbrain.java.hierarchy.browse', file) }); if (answer) { path = answer.path; await host.run('rocketbrain.java.hierarchy.save', answer); } };
	const viewer = createDependencyViewer({ ...outer, act, part: host.part, rows, editRules, exportText, show: () => host.viewer.show(), hide: () => host.viewer.hide() });
	const modules = createModuleWindow({ ...outer, show: () => host.modules.show(), hide: () => host.modules.hide(), settings: () => void host.run('rocketbrain.desktop.projectStructureDialog').catch(host.say), analyze: (kind, folder) => host.run(`rocketbrain.java.dependencies.${kind}`, ...folder ? [{ resourceUri: URI.file(folder) }] : []) });
	const kinds: readonly DependencyKind[] = ['forward', 'backward', 'cyclic', 'modules'], isAsked = (value: unknown): value is DependencyAsked => kinds.includes((value as DependencyAsked | undefined)?.kind!) && typeof (value as DependencyAsked).project === 'string';
	const commands: Record<string, (...args: unknown[]) => unknown> = {
		ask: asked => isAsked(asked) && !dialogs.closeDialog ? showDependencyScope(dialogs, asked, editScopes) : undefined, show: report => viewer.take(report as DependencyReport), modules: told => modules.take(told as DependencyModules),
		update: told => { const { id, illegal } = told as { id: string; illegal: [number, number][] }; viewer.illegal(id, illegal); }, closeAll: () => viewer.closeAll(), closeModules: () => modules.closeAll(),
	};
	for (const [name, run] of Object.entries(commands)) drops.push(host.command(`rocketbrain.desktop.dependencies.${name}`, async (...args) => { if (host.mode() !== 'java' && !name.startsWith('close')) return undefined; try { return await run(...args); } catch (error) { host.say(error); return undefined; } }));
	const body = (tool: DependencyTool) => () => tool.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined;
	return {
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown?: 'viewer' | 'modules') { viewer.update(button, shown === 'viewer', body(host.viewer)); modules.update(button, shown === 'modules', body(host.modules)); },
		dispose() { for (const drop of drops.splice(0)) drop.dispose(); viewer.dispose(); modules.dispose(); },
	};
}
// END ROCKETBRAIN DEPENDENCY CONNECT
