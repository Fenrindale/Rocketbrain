import { dependencyGroup, dependencyList } from './rocketbrainDependencyWindow.js';
import type { DependencyScope } from './rocketbrainDependencyWindow.js';
import { gitBrowse, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { scopeChoices } from './rocketbrainInspectionRuns.js';
import type { ScopeAsked } from './rocketbrainInspectionRuns.js';

// BEGIN ROCKETBRAIN CODE TOOLS
// The windows of tools that go over the Java code of a project, as IntelliJ IDEA 2026.3 asks for them (docs/desktop-03360-java-rows.md):
// Generate JavaDoc.

export interface JavadocOptions {
	tests: boolean; libraries: boolean; output: string; level: string; tree: boolean; bar: boolean; index: boolean; split: boolean; use: boolean; author: boolean; version: boolean; deprecated: boolean; deprecatedList: boolean;
	locale: string; args: string; heap: string; open: boolean;
}
export type JavadocAnswer = JavadocOptions & { scope: DependencyScope };
export function showJavadocWindow(host: GitDialogHost, asked: ScopeAsked & JavadocOptions, editScopes: () => void): Promise<JavadocAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<JavadocAnswer>(host, { title: 'Generate JavaDoc', width: 513, ok: 'Generate', help: true }, (body, frame) => {
		const places = scopeChoices(document, 'rb-javadoc-scope', asked, true, () => { frame.finish(); editScopes(); }), box = (text: string, checked: boolean) => gitChoice(document, 'checkbox', text, checked), tests = box('Include test sources', asked.tests);
		const libraries = box('Include JDK and library sources in -sourcepath', asked.libraries), link = box('Link to JDK documentation (use -link option)', false), output = gitInput(document, asked.output, 'Output directory:');
		// A JDK has no address of its documentation here.
		link.input.disabled = true;
		const line = (text: string, className: string, ...parts: (HTMLElement | string)[]) => { const made = gitPart(document, 'div', `rb-mk-line ${className}`); made.append(gitPart(document, 'span', 'rb-jd-label', text), ...parts); return made; };
		const level = dependencyList(document, 'Visibility level:', ['public', 'protected', 'package', 'private'].map(name => ({ id: name, label: name })), asked.level);
		const boxes = { tree: box('Generate hierarchy tree', asked.tree), bar: box('Generate navigation bar', asked.bar), index: box('Generate index', asked.index), split: box('Separate index per letter', asked.split), use: box('@use', asked.use), author: box('@author', asked.author),
			version: box('@version', asked.version), deprecated: box('@deprecated', asked.deprecated), deprecatedList: box('Deprecated list', asked.deprecatedList) }, columns = gitPart(document, 'div', 'rb-jd-columns'), { split, deprecatedList, ...others } = boxes;
		for (const [names, inner] of [[['tree', 'bar', 'index'], split], [['use', 'author', 'version', 'deprecated'], deprecatedList]] as const) { const column = gitPart(document, 'div', 'rb-jd-column'); inner.row.classList.add('rb-jd-inner'); column.append(...names.map(name => others[name as keyof typeof others].row), inner.row); columns.append(column); }
		const field = (value: string, label: string) => gitInput(document, value, label), locale = field(asked.locale, 'Locale:'), args = field(asked.args, 'Command line arguments:'), heap = field(asked.heap, 'Maximum heap size:'), open = box('Open generated documentation in browser', asked.open);
		const state = () => { split.input.disabled = !boxes.index.input.checked; deprecatedList.input.disabled = !boxes.deprecated.input.checked; frame.accept.disabled = !output.value.trim(); };
		for (const item of [boxes.index.input, boxes.deprecated.input]) item.addEventListener('change', state); output.addEventListener('input', state); state();
		body.classList.add('rb-dv-ask', 'rb-jd'); body.append(dependencyGroup(document, 'JavaDoc Scope', ...places.rows, tests.row),
			dependencyGroup(document, 'JavaDoc Options', libraries.row, link.row, line('Output directory:', 'rb-jd-output', gitBrowse(document, output, folder => host.pickFolder(folder), state)), line('Visibility level:', 'rb-jd-level', level), columns,
				line('Locale:', 'rb-jd-first', locale), line('Command line arguments:', 'rb-jd-text', args), line('Maximum heap size:', 'rb-jd-text rb-jd-heap', heap, 'megabytes'), open.row));
		return { focus: places.focus, read: () => ({ scope: places.scope(), tests: tests.input.checked, libraries: libraries.input.checked, output: output.value.trim(), level: level.value, locale: locale.value.trim(), args: args.value.trim(), heap: heap.value.trim(), open: open.input.checked,
			...Object.fromEntries(Object.entries(boxes).map(([name, item]) => [name, item.input.checked])) as Pick<JavadocOptions, 'tree' | 'bar' | 'index' | 'split' | 'use' | 'author' | 'version' | 'deprecated' | 'deprecatedList'> }) };
	});
}

export interface CodeToolsHost {
	mode(): 'java' | 'database';
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	menu: GitDialogHost['menu'];
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
}
export function connectCodeTools(host: CodeToolsHost): { dispose(): void } {
	const dialogs: GitDialogHost = Object.assign(host.dialogs, { menu: host.menu, pickFile: () => Promise.resolve(undefined), pickFolder: (folder: string) => host.run<string>('rocketbrain.desktop.pickPath', { folder: folder || true, title: 'Output Directory' }).then(value => value ?? undefined) });
	const editScopes = () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'Appearance & Behavior > Scopes' }).catch(host.say);
	return host.command('rocketbrain.desktop.codeTools.javadoc', asked => host.mode() === 'java' && !dialogs.closeDialog ? showJavadocWindow(dialogs, asked as ScopeAsked & JavadocOptions, editScopes) : undefined);
}
// END ROCKETBRAIN CODE TOOLS
