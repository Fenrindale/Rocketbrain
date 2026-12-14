import type { MiscRow, MiscSetting } from './rocketbrainDatabaseMiscPages.js';
// BEGIN ROCKETBRAIN RECORDED PAGES
// Settings pages drawn from the recordings of IntelliJ IDEA 2026.3 and DataGrip 2026.3 (orig-idea and orig-dg/sweep-0287, every page of
// both Settings trees; pages-0289 for the parts below the fold). The rows stand where the originals place them in a page as wide as their
// own (w), and say the same except for explanations, which are Rocketbrain's words. A row with a Rocketbrain or Code OSS setting behind
// it shows and changes that setting; the others keep the value the original showed and are disabled.
export interface RecordedPageContext {
	content: HTMLElement; layer(): HTMLElement;
	// The setting as it would be after Apply, with the parts of an object setting nobody changed from its default.
	value(key: string): unknown; stage(key: string, value: unknown): void;
	redraw(): void;
	state: { classRow: number; customBrowser: boolean };
}
export interface RecordedPage {
	path: string; mode?: 'java' | 'database'; height: number; rows: (width: number, page: RecordedPageContext) => MiscRow[];
}
// Diagrams and Features Trainer differ between the originals, so a DataGrip page has an id of its own.
export const recordedPageId = (page: RecordedPage): string => `recorded:${page.mode === 'database' ? 'database:' : ''}${page.path}`;
export const mergeSetting = (base: unknown, own: unknown): unknown => {
	const plain = (value: unknown) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
	return plain(base) && plain(own) ? { ...base as object, ...own as object } : own;
};

const showDebugWindow: MiscSetting = { key: 'debug.openDebug', test: value => value !== 'neverOpen', change: (_, checked) => checked ? 'openOnDebugBreak' : 'neverOpen' };
const focusOnBreakpoint: MiscSetting = { key: 'debug.focusWindowOnBreak' };
const inlineValues: MiscSetting = { key: 'debug.inlineValues', test: value => value !== 'off', change: (_, checked) => checked ? 'auto' : 'off' };
// Context lines: how many unchanged lines a comparison keeps around a change when it folds the rest. The last mark, Disable, turns the
// folding off, which Code OSS does with a button of the comparison itself, so the handle stops before it.
export const contextLineSteps = [1, 2, 4, 8];
const contextLines = { key: 'diffEditor.hideUnchangedRegions.contextLineCount', last: 3,
	read: (value: unknown) => { const lines = Number(value) || 0; const at = contextLineSteps.findIndex(step => lines <= step); return at < 0 ? 3 : at; },
	write: (step: number) => contextLineSteps[step] };

// The browser links open in: Code OSS takes a browser's name or path, or nothing for the system's own.
export const externalBrowserKey = 'workbench.externalBrowser';
const firstBrowser = 'chrome';
const browserPathOf = (value: unknown) => typeof value === 'string' && value && value !== firstBrowser ? value : '';
const browserIsCustom = (page: RecordedPageContext) => page.state.customBrowser || Boolean(browserPathOf(page.value(externalBrowserKey)));
const defaultBrowser = (page: RecordedPageContext) => ({ key: externalBrowserKey, choices: ['System default', 'First listed', 'Custom path'],
	read: (value: unknown) => browserIsCustom(page) ? 'Custom path' : value === firstBrowser ? 'First listed' : 'System default',
	write: (choice: string) => {
		page.state.customBrowser = choice === 'Custom path';
		return choice === 'First listed' ? firstBrowser : choice === 'Custom path' ? browserPathOf(page.value(externalBrowserKey)) : '';
	} });
const browserPath = { key: externalBrowserKey, read: browserPathOf, write: (text: string) => text.trim() };

// Debugger > Stepping: the classes and methods Step Into passes over (rocketbrain.java.stepFilters, src/java/debug-step.js).
export const stepFiltersKey = 'rocketbrain.java.stepFilters';
interface StepFilters { skipClasses?: string[]; inactiveClasses?: string[]; useSkipClasses?: boolean }
const stepFiltersOf = (value: unknown): StepFilters => value && typeof value === 'object' && !Array.isArray(value) ? value as StepFilters : {};
const classList = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const stepFilter = (prop: 'skipSynthetics' | 'skipConstructors'): MiscSetting => ({ key: stepFiltersKey, prop });
const skipListedClasses: MiscSetting = { key: stepFiltersKey, redraws: true, test: value => stepFiltersOf(value).useSkipClasses !== false,
	change: (value, checked) => {
		const { useSkipClasses: _, ...rest } = stepFiltersOf(value);
		return checked ? rest : { ...rest, useSkipClasses: false };
	} };
// A class name, or one with a wildcard at its start or end: what src/java/debug-exceptions.js classFilter takes.
export function isClassPattern(text: string): boolean {
	const name = /^[\p{L}_$][\p{L}\p{N}_$]*(\.[\p{L}_$][\p{L}\p{N}_$]*)*$/u;
	if (text.length > 240) return false;
	return name.test(text) || text.startsWith('*') && name.test(text.slice(1).replace(/^\./, '')) || text.endsWith('*') && name.test(text.slice(0, -1).replace(/\.$/, ''));
}
function stepFilterTable(page: RecordedPageContext, box: { top: number; left: number; width: number; height: number }): MiscRow {
	const filters = stepFiltersOf(page.value(stepFiltersKey)), patterns = classList(filters.skipClasses), inactive = new Set(classList(filters.inactiveClasses));
	const on = filters.useSkipClasses !== false, selected = Math.min(page.state.classRow, patterns.length - 1);
	const save = (next: string[], off: Iterable<string>) => {
		const { inactiveClasses: _, ...rest } = filters, listed = [...off].filter(pattern => next.includes(pattern));
		page.stage(stepFiltersKey, { ...rest, skipClasses: next, ...listed.length ? { inactiveClasses: listed } : {} });
		page.redraw();
	};
	return { kind: 'table', ...box, columns: [], rows: patterns.map(pattern => [pattern]), checks: patterns.map(pattern => !inactive.has(pattern)),
		tools: ['Remove', 'Add'], rowHeight: 28, inset: 0, scroll: true, selected: on ? selected : undefined, empty: 'No class patterns configured', emptyTop: box.top + 95,
		live: on ? {
			label: 'Classes not stepped into', select: index => { page.state.classRow = index; }, open: () => undefined,
			check: (index, checked) => {
				const off = new Set(inactive); if (checked) off.delete(patterns[index]); else off.add(patterns[index]);
				save(patterns, off);
			},
			tools: {
				Remove: selected >= 0 ? () => save(patterns.filter((_, index) => index !== selected), inactive) : undefined,
				Add: tool => openClassFilterMenu(page, tool, pattern => {
					if (!patterns.includes(pattern)) { page.state.classRow = patterns.length; save([...patterns, pattern], inactive); }
				}),
			},
		} : undefined };
}
// Add… opens the originals' two choices. Add Class… needs a class chooser inside Settings, which Rocketbrain does not have yet.
function openClassFilterMenu(page: RecordedPageContext, button: HTMLElement | undefined, add: (pattern: string) => void): void {
	if (!button) return;
	const document = page.content.ownerDocument;
	const layer = page.layer(), area = layer.getBoundingClientRect(), at = button.getBoundingClientRect();
	const shade = document.createElement('div'); shade.className = 'rb-recorded-menu-shade';
	const menu = document.createElement('div'); menu.className = 'rb-recorded-menu'; menu.setAttribute('role', 'menu');
	menu.style.left = `${at.left - area.left}px`; menu.style.top = `${at.bottom - area.top}px`;
	const close = () => { shade.remove(); button.focus(); };
	for (const [label, icon, run] of [['Add Class…', 'symbol-class', undefined], ['Add Pattern…', 'regex', () => openClassFilterDialog(page, add)]] as const) {
		const item = document.createElement('button'); item.type = 'button'; item.className = 'rb-recorded-menu-item'; item.disabled = !run; item.setAttribute('role', 'menuitem');
		const glyph = document.createElement('span'); glyph.className = `codicon codicon-${icon}`; glyph.setAttribute('aria-hidden', 'true');
		const text = document.createElement('span'); text.textContent = label; item.append(glyph, text);
		if (run) item.addEventListener('click', () => { close(); run(); });
		menu.append(item);
	}
	shade.append(menu); layer.append(shade);
	shade.addEventListener('mousedown', event => { if (event.target === shade) close(); });
	shade.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
	(menu.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus();
}
// The originals' New Filter dialog (pages-0289/step-new-filter.png): one field for the pattern.
function openClassFilterDialog(page: RecordedPageContext, add: (pattern: string) => void): void {
	const document = page.content.ownerDocument, layer = page.layer();
	const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
		const item = document.createElement(tag); item.className = className; if (text) item.textContent = text; return item;
	};
	const shade = make('div', 'rb-clone-backdrop rb-todo-child-backdrop'), dialog = make('div', 'rb-clone-dialog rb-recorded-filter-dialog');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'New Filter');
	const name = make('label', 'rb-recorded-filter-name', 'Enter the filter pattern:'), input = make('input', 'rb-settings-input'); input.type = 'text';
	name.append(input);
	const status = make('div', 'rb-settings-status'); status.setAttribute('role', 'status');
	const actions = make('div', 'rb-clone-actions'), ok = make('button', 'rb-clone-button rb-clone-primary', 'OK'), cancel = make('button', 'rb-clone-button', 'Cancel');
	ok.type = cancel.type = 'button';
	const close = () => { shade.remove(); (page.content.querySelector('.rb-dbmisc-table[aria-disabled="false"]') as HTMLElement | null)?.focus(); };
	ok.addEventListener('click', () => {
		const pattern = input.value.trim();
		if (!isClassPattern(pattern)) { status.textContent = 'Enter a class name, or one that starts or ends with *.'; input.focus(); return; }
		close(); add(pattern);
	});
	cancel.addEventListener('click', close);
	shade.addEventListener('keydown', event => {
		if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
		else if (event.key === 'Enter' && document.activeElement !== cancel) { event.preventDefault(); event.stopPropagation(); ok.click(); }
	});
	actions.append(ok, cancel); dialog.append(make('h3', 'rb-settings-heading', 'New Filter'), name, status, actions); shade.append(dialog); layer.append(shade);
	input.focus();
}

// Tools > SSH Configurations lists the SSH profiles of the workspace's remote connections.
export const sshProfilesKey = 'rocketbrain.sshWorkspace.profiles';
const sshProfileNames = (page: RecordedPageContext): string[][] => {
	const profiles = page.value(sshProfilesKey);
	return (Array.isArray(profiles) ? profiles : []).slice(0, 64).flatMap(profile => {
		return typeof profile?.host === 'string' && profile.host ? [[`${profile.user ? `${profile.user}@` : ''}${profile.host}:${profile.port ?? 22}`]] : [];
	});
};

export const recordedSettingsPages: readonly RecordedPage[] = [
	{ path: 'Version Control > GitLab', mode: 'java', height: 535, rows: w => [
		{ kind: 'table', top: 2, left: 0, width: w, height: 411, columns: [], rows: [], tools: ['Add', 'Remove', 'Set as Default'], empty: 'No accounts added\nAdd account… (Alt+Insert)', emptyTop: 151 },
		{ kind: 'box', text: 'Automatically mark opened files as viewed', top: 421, left: -4, checked: false },
		{ kind: 'box', text: 'Clone using SSH', top: 450, left: -4, checked: false },
		{ kind: 'heading', text: 'Custom Server OAuth Applications', top: 502, left: -3, width: w + 3, folded: true },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Sync project after changes in the build scripts:', top: -2, left: -4, checked: true },
		{ kind: 'radio', text: 'Any changes', top: 27, left: 20, checked: false },
		{ kind: 'radio', text: 'External changes', top: 56, left: 20, checked: true },
		{ kind: 'comment', text: 'Edits made by version control or by another program.', top: 83, left: 48, width: w - 48 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Archetype Catalogs', mode: 'java', height: 549, rows: w => [
		{ kind: 'text', text: 'Add, remove, and edit your archetype catalogs', top: 2, left: 0 },
		{ kind: 'table', top: 31, left: 0, width: w, height: 509, columns: ['Name', 'Type', 'Location'], rows: [['Internal', 'System'], ['Default Local', 'System', '~/.m2/repository'], ['Maven Central', 'System', 'https://repo.maven.apache.org/maven2']], tools: ['Add', 'Remove', 'Edit'], grid: '141px 72px 1fr', rowHeight: 25 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Ignored Files', mode: 'java', height: 550, rows: w => [
		{ kind: 'note', text: 'Paths to leave out, separated by commas (* and ? allowed):', top: 2, left: 0, width: w },
		{ kind: 'code', top: 23, left: -2, width: w + 2, height: 46, lines: [] },
		{ kind: 'text', text: 'Ignored files:', top: 79, left: 0 },
		{ kind: 'table', top: 102, left: 0, width: w, height: 439, columns: [], rows: [], tools: [], empty: 'Nothing to show', emptyTop: 244 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Repositories', mode: 'java', height: 550, rows: w => [
		{ kind: 'text', text: 'Indexed Maven Repositories:', top: 11, left: 0 },
		{ kind: 'table', top: 30, left: 0, width: w - 88, height: 511, columns: ['URL', 'Type', 'Updated', ''], rows: [['~/.m2/repository', 'Local'], ['https://repo.maven.apache.org/maven2', 'Remote']], tools: [], grid: '1fr 49px 47px 20px', rowHeight: 21 },
		{ kind: 'button', text: 'Update', top: 30, left: w - 78, width: 78 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Running Tests', mode: 'java', height: 200, rows: w => [
		{ kind: 'note', text: 'Settings of the surefire and failsafe plugins that tests run with:', top: 9, left: 0, width: w },
		{ kind: 'box', text: 'argLine', top: 36, left: 0, checked: true },
		{ kind: 'box', text: 'systemPropertyVariables', top: 66, left: 0, checked: true },
		{ kind: 'box', text: 'environmentVariables', top: 96, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Gant', mode: 'java', height: 200, rows: w => [
		{ kind: 'field', text: 'Gant home:', nameLeft: 0, top: 2, at: 67, width: w - 67, icons: ['folder'] },
	] },
	{ path: 'Build, Execution, Deployment > Compiler', mode: 'java', height: 595, rows: w => [
		{ kind: 'field', text: 'Resource patterns:', nameLeft: 0, top: -1, at: 101, width: w - 134, nameDy: 8, value: '!?*.java;!?*.form;!?*.class;!?*.groovy;!?*.scala;!?*.flex;!?*.kt;!?*.clj;!?*.aj', icons: ['screen-full'] },
		{ kind: 'comment', text: 'Put ; between patterns and ! before one to exclude it.', top: 36, left: 104, width: w - 104 },
		{ kind: 'box', text: 'Clear output directory on rebuild', top: 67, left: -4, checked: true },
		{ kind: 'comment', text: 'A rebuild then also deletes everything in the folders that hold generated sources.', top: 94, left: 24, width: 420, lines: 2 },
		{ kind: 'box', text: 'Add runtime assertions for notnull-annotated methods and parameters', top: 134, left: -4, checked: true, room: 424 },
		{ kind: 'text', text: 'Configure annotations…', top: 138, left: 422, link: true },
		{ kind: 'box', text: 'Automatically show first error in editor', top: 163, left: -4, checked: true },
		{ kind: 'box', text: 'Display notification on build completion', top: 192, left: -4, checked: true },
		{ kind: 'box', text: 'Build project automatically', top: 221, left: -4, checked: false },
		{ kind: 'comment', text: 'Waits while a program is running or being debugged', top: 248, left: 24, width: w - 24 },
		{ kind: 'box', text: 'Rebuild module on dependency change', top: 273, left: -4, checked: true },
		{ kind: 'combo', text: 'Compile independent modules in parallel:', nameLeft: 0, top: 303, at: 238, width: 105, value: 'Automatic' },
		{ kind: 'heading', text: 'Build Process', top: 366, width: w - 14 },
		{ kind: 'field', text: 'Shared heap size:', nameLeft: 24, top: 392, at: 150, width: 72, nameDy: 8, value: '700' },
		{ kind: 'text', text: 'Mbytes', top: 400, left: 225 },
		{ kind: 'field', text: 'Shared VM options:', nameLeft: 24, top: 432, at: 150, width: w - 161, nameDy: 7, icons: ['screen-full'] },
		{ kind: 'field', text: 'User-local heap size:', nameLeft: 24, top: 472, at: 150, width: 72, nameDy: 8 },
		{ kind: 'text', text: 'Mbytes', top: 480, left: 225 },
		{ kind: 'comment', text: 'Used instead of the shared size', top: 509, left: 153, width: w - 153 },
		{ kind: 'field', text: 'User-local VM options:', nameLeft: 24, top: 533, at: 150, width: w - 161, nameDy: 7, icons: ['screen-full'] },
		{ kind: 'comment', text: 'Used instead of the shared options', top: 570, left: 153, width: w - 153 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 7, left: w - 23, size: 16 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 312, left: 353, size: 16 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Annotation Processors', mode: 'java', height: 550, rows: w => [
		{ kind: 'box', text: 'Enable annotation processing', top: 2, left: 33, checked: false },
		{ kind: 'table', top: 28, left: 0, width: 20, height: 512, columns: [], rows: [['Default'], ['Maven default annotation processors profile']], tools: [], selected: 0 },
		{ kind: 'radio', text: 'Obtain processors from project classpath', top: 37, left: 33, checked: true },
		{ kind: 'radio', text: 'Processor path:', top: 67, left: 33, checked: false },
		{ kind: 'field', text: '', aria: 'Processor path', top: 97, at: 38, width: w - 38, icons: ['folder'] },
		{ kind: 'box', text: 'Use --processor-module-path compiler option (for Java 9 and later)', top: 133, left: 38, checked: false, room: 392 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 137, left: 432, size: 16 },
		{ kind: 'radio', text: 'Module output directory', top: 173, left: 232, checked: true, room: 201 },
		{ kind: 'radio', text: 'Module content root', top: 173, left: 435, checked: false },
		{ kind: 'text', text: 'Store generated sources relative to:', top: 177, left: 38, room: 192 },
		{ kind: 'field', text: 'Production sources directory:', nameLeft: 38, top: 208, at: 232, width: w - 232, nameDy: 8, value: 'generated' },
		{ kind: 'field', text: 'Test sources directory:', nameLeft: 38, top: 252, at: 232, width: w - 232, nameDy: 8, value: 'generated_tests' },
		{ kind: 'box', text: 'Run processors in a separate step before compiling java (-proc:only mode)', top: 296, left: 38, checked: false },
		{ kind: 'text', text: 'Annotation processors:', top: 330, left: 33 },
		{ kind: 'table', top: 349, left: 33, width: w - 33, height: 79, columns: ['Processor FQ Name'], rows: [], tools: ['Add', 'Remove'], empty: 'Every processor found on the path runs', emptyTop: 404 },
		{ kind: 'text', text: 'Annotation processor options:', top: 442, left: 33 },
		{ kind: 'table', top: 461, left: 33, width: w - 33, height: 79, columns: ['Option Name', 'Value'], rows: [], tools: ['Add', 'Remove'], split: 269, empty: 'No processor has options', emptyTop: 516 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Excludes', mode: 'java', height: 549, rows: w => [
		{ kind: 'table', top: 2, left: 0, width: w, height: 538, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 210 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Groovy Compiler', mode: 'java', height: 549, rows: w => [
		{ kind: 'note', text: 'Groovy-Eclipse can be chosen on the Java Compiler page instead', top: 2, left: 0, width: w, open: 'Build, Execution, Deployment > Compiler > Java Compiler' },
		{ kind: 'field', text: 'Path to configscript:', nameLeft: 0, top: 28, at: 112, width: w - 112, nameDy: 8, icons: ['folder'] },
		{ kind: 'box', text: 'Invoke dynamic support', top: 67, left: -4, checked: false },
		{ kind: 'text', text: 'Exclude from stub generation:', top: 100, left: 0 },
		{ kind: 'table', top: 123, left: 0, width: w, height: 417, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 291 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Java Compiler', mode: 'java', height: 739, rows: w => [
		{ kind: 'combo', text: 'Use compiler:', nameLeft: 0, top: -1, at: 76, width: 131, value: 'Javac' },
		{ kind: 'box', text: 'Use \'--release\' option for cross-compilation (Java 9 and later)', top: 38, left: -4, checked: true },
		{ kind: 'combo', text: 'Project bytecode version:', nameLeft: 0, top: 71, at: 161, width: 178, value: 'Same as language level' },
		{ kind: 'text', text: 'Per-module bytecode version:', top: 111, left: 0 },
		{ kind: 'table', top: 134, left: 0, width: w - 14, height: 150, columns: ['Module', 'Target bytecode version'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 138px', empty: 'Nothing to show', emptyTop: 213 },
		{ kind: 'heading', text: 'Javac Options', top: 310, width: w - 14 },
		{ kind: 'box', text: 'Use compiler from module target JDK when possible', top: 335, left: 20, checked: true },
		{ kind: 'box', text: 'Generate debugging info', top: 364, left: 20, checked: true },
		{ kind: 'box', text: 'Report use of deprecated features', top: 393, left: 20, checked: true },
		{ kind: 'box', text: 'Generate no warnings', top: 422, left: 20, checked: false },
		{ kind: 'text', text: 'Additional command line parameters:', top: 463, left: 24 },
		{ kind: 'field', text: '', aria: 'Additional command line parameters', top: 483, at: 21, width: w - 32, icons: ['screen-full'] },
		{ kind: 'comment', text: 'Write paths with / so they work on every system', top: 520, left: 24, width: w - 24 },
		{ kind: 'text', text: 'Override compiler parameters per-module:', top: 557, left: 24 },
		{ kind: 'table', top: 580, left: 24, width: w - 38, height: 150, columns: ['Module', 'Compilation options'], rows: [], tools: ['Add', 'Remove'], split: 243, empty: 'Every module is compiled with the options above', emptyTop: 659 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Kotlin Compiler', mode: 'java', height: 635, rows: () => [
		{ kind: 'box', text: 'Report compiler warnings', top: -2, left: -4, checked: true },
		{ kind: 'combo', text: 'Kotlin compiler version', nameLeft: 0, top: 28, at: 206, width: 447, value: 'Bundled' },
		{ kind: 'combo', text: 'Language version', nameLeft: 0, top: 68, at: 206, width: 447, value: '2.4' },
		{ kind: 'combo', text: '', aria: 'API version', top: 108, at: 206, width: 447, value: '2.4' },
		{ kind: 'text', text: 'API version', top: 117, left: 0 },
		{ kind: 'field', text: 'Additional command line parameters:', nameLeft: 0, top: 148, at: 206, width: 447, nameDy: 8, icons: ['screen-full'] },
		{ kind: 'box', text: 'Keep compiler process alive between invocations', top: 187, left: -4, checked: true },
		{ kind: 'heading', text: 'Kotlin to JVM', top: 240, width: 650 },
		{ kind: 'box', text: 'Enable incremental compilation', top: 265, left: 20, checked: true },
		{ kind: 'combo', text: 'Target JVM version', nameLeft: 24, top: 295, at: 129, width: 524, value: '1.8' },
		{ kind: 'heading', text: 'Kotlin to JavaScript', top: 358, width: 650 },
		{ kind: 'box', text: 'Enable incremental compilation', top: 383, left: 20, checked: true },
		{ kind: 'box', text: 'Generate source maps', top: 412, left: 20, checked: false },
		{ kind: 'field', text: '', aria: 'Source map prefix', top: 442, at: 228, width: 425 },
		{ kind: 'combo', text: 'Embed source code into source map:', nameLeft: 24, top: 482, at: 228, width: 425, value: 'When inlining a function from other module with embedded sources' },
		{ kind: 'box', text: 'Copy library runtime files', top: 521, left: 20, checked: true },
		{ kind: 'field', text: 'Destination directory', nameLeft: 48, top: 551, at: 228, width: 425, nameDy: 8, value: 'lib', icons: ['folder'] },
		{ kind: 'combo', text: '', aria: 'Module kind', top: 591, at: 228, width: 425, value: 'Plain (put to global scope)' },
		{ kind: 'text', text: 'Module kind:', top: 600, left: 24 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > RMI Compiler', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Enable RMI stubs generation', top: -2, left: -4, checked: false },
		{ kind: 'box', text: 'Generate IIOP stubs', top: 27, left: -4, checked: false },
		{ kind: 'box', text: 'Generate debugging info', top: 56, left: -4, checked: true },
		{ kind: 'box', text: 'Generate no warnings', top: 85, left: -4, checked: false },
		{ kind: 'field', text: 'Additional command line parameters:', nameLeft: 0, top: 115, at: 206, width: w - 206, nameDy: 8, icons: ['screen-full'] },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Validation', mode: 'java', height: 549, rows: w => [
		{ kind: 'box', text: 'Validate on build', top: -2, left: -4, checked: false },
		{ kind: 'text', text: 'Validators:', top: 39, left: 0 },
		{ kind: 'table', top: 62, left: 0, width: w, height: 219, columns: [], rows: [], tools: [], empty: 'No validators available', emptyTop: 131 },
		{ kind: 'text', text: 'Exclude from validation:', top: 299, left: 0 },
		{ kind: 'table', top: 322, left: 0, width: w, height: 218, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 424 },
	] },
	{ path: 'Build, Execution, Deployment > Coverage', mode: 'java', height: 325, rows: w => [
		{ kind: 'heading', text: 'When New Coverage Is Gathered', top: 2, width: w },
		{ kind: 'radio', text: 'Show options before applying coverage to the editor', top: 27, left: 20, checked: true },
		{ kind: 'radio', text: 'Do not apply collected coverage', top: 56, left: 20, checked: false },
		{ kind: 'radio', text: 'Replace active suites with the new one', top: 85, left: 20, checked: false },
		{ kind: 'radio', text: 'Add to the active suites', top: 114, left: 20, checked: false },
		{ kind: 'box', text: 'Activate Coverage View', top: 143, left: 20, checked: true },
		{ kind: 'box', text: 'Show coverage in the project view', top: 172, left: 20, checked: true },
		{ kind: 'heading', text: 'Java Coverage', top: 225, width: w },
		{ kind: 'combo', text: 'Choose coverage runner:', nameLeft: 24, top: 251, at: 161, width: 115, value: 'JaCoCo' },
		{ kind: 'box', text: 'Collect coverage in test folders', top: 290, left: 20, checked: false },
	] },
	{ path: 'Build, Execution, Deployment > Debugger', mode: 'java', height: 550, rows: w => [
		{ kind: 'box', text: 'Show debug window on breakpoint', top: 2, left: 0, checked: true, setting: showDebugWindow },
		{ kind: 'box', text: 'Focus application on breakpoint', top: 31, left: 24, checked: true, setting: focusOnBreakpoint },
		{ kind: 'box', text: 'Hide debug window on process termination', top: 60, left: 0, checked: false },
		{ kind: 'box', text: 'Scroll execution point to center', top: 89, left: 0, checked: false },
		{ kind: 'box', text: 'Click line number to perform run to cursor', top: 118, left: 0, checked: true },
		{ kind: 'text', text: 'Remove breakpoint:', top: 151, left: 4 },
		{ kind: 'radio', text: 'Click with left mouse button', top: 172, left: 24, checked: true },
		{ kind: 'radio', text: 'Drag to the editor or click with middle mouse button', top: 201, left: 24, checked: false },
		{ kind: 'box', text: 'Confirm removal of conditional or logging breakpoints', top: 230, left: 24, checked: false },
		{ kind: 'heading', text: 'Java', top: 274, width: w },
		{ kind: 'text', text: 'Transport:', top: 304, left: 0 },
		{ kind: 'radio', text: 'Socket', top: 300, left: 63, checked: true },
		{ kind: 'radio', text: 'Shared memory', top: 300, left: 137, checked: false },
		{ kind: 'box', text: 'Show alternative source switcher', top: 325, left: 0, checked: true },
		{ kind: 'box', text: 'Kill the debug process immediately', top: 350, left: 0, checked: false },
		{ kind: 'box', text: 'Attach memory agent', top: 375, left: 0, checked: false },
		{ kind: 'heading', text: 'Kotlin', top: 417, width: w },
		{ kind: 'box', text: 'Attach coroutine agent', top: 443, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Async Stack Traces', mode: 'java', height: 200, rows: () => [
		{ kind: 'button', text: 'Configure Annotations…', top: 2, left: 293, width: 165 },
		{ kind: 'box', text: 'Instrumenting agent (requires debugger restart)', top: 6, left: 0, checked: true, room: 291 },
		{ kind: 'box', text: 'Throttle async stack traces on significant overhead', top: 41, left: 10, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views', mode: 'java', height: 230, rows: w => [
		{ kind: 'box', text: 'Sort values alphabetically', top: -4, left: -4, checked: false },
		{ kind: 'box', text: 'Enable auto expressions in Variables view', top: 25, left: -4, checked: true },
		{ kind: 'heading', text: 'Editor', top: 78, width: w },
		{ kind: 'box', text: 'Show values inline', top: 103, left: 20, checked: true, setting: inlineValues },
		{ kind: 'field', text: 'Value tooltip delay (ms):', nameLeft: 158, top: 133, at: 293, width: 50, nameDy: 8, value: '700' },
		{ kind: 'box', text: 'Show value tooltip.', top: 137, left: 20, checked: true, room: 136 },
		{ kind: 'comment', text: 'Hold Alt to show or hide a value when this is off', top: 170, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show value tooltip on code selection', top: 195, left: 20, checked: false },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > Java', mode: 'java', height: 594, rows: () => [
		{ kind: 'box', text: 'Autoscroll to new local variables', top: 4, left: 0, checked: true },
		{ kind: 'box', text: 'Predict condition values and exceptions based on data flow analysis', top: 33, left: 0, checked: true },
		{ kind: 'box', text: 'Gray out blocks of code that are predicted to be unreachable', top: 62, left: 0, checked: true },
		{ kind: 'heading', text: 'Show', top: 98, width: 580 },
		{ kind: 'box', text: 'Declared type', top: 124, left: 20, checked: false, room: 110 },
		{ kind: 'box', text: 'Synthetic fields', top: 124, left: 132, checked: true, room: 118 },
		{ kind: 'box', text: '$val fields as local variables', top: 124, left: 252, checked: true, room: 184 },
		{ kind: 'box', text: 'Fully qualified names', top: 124, left: 438, checked: false },
		{ kind: 'box', text: 'Object id', top: 153, left: 20, checked: true },
		{ kind: 'box', text: 'Static fields', top: 153, left: 132, checked: false },
		{ kind: 'box', text: 'Static final fields', top: 153, left: 252, checked: false },
		{ kind: 'box', text: 'Show type for strings', top: 188, left: 0, checked: false },
		{ kind: 'box', text: 'Show hex value for primitives', top: 217, left: 0, checked: false },
		{ kind: 'box', text: 'Hide null elements in arrays and collections', top: 246, left: 0, checked: true },
		{ kind: 'box', text: 'Auto populate Throwable object\'s stack trace', top: 275, left: 0, checked: true },
		{ kind: 'box', text: 'Enable alternative view for Collections classes', top: 304, left: 0, checked: true },
		{ kind: 'box', text: 'Enable \'toString()\' object view:', top: 333, left: 0, checked: true },
		{ kind: 'radio', text: 'For all classes that override \'toString()\' method', top: 358, left: 12, checked: true },
		{ kind: 'radio', text: 'For classes from the list:', top: 383, left: 12, checked: false },
		{ kind: 'table', top: 408, left: 12, width: 568, height: 177, columns: [], rows: [], tools: ['Remove', 'Add'], empty: 'No class patterns configured', emptyTop: 479 },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > Java Type Renderers', mode: 'java', height: 549, rows: () => [
		{ kind: 'table', top: 0, left: 0, width: 169, height: 540, columns: [], rows: [], tools: ['Add', 'Remove', 'Up', 'Down', 'Duplicate'], empty: 'No renderers', emptyTop: 192 },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > JavaScript', mode: 'java', height: 265, rows: w => [
		{ kind: 'box', text: 'Show the following properties for an object node:', top: -4, left: -4, checked: false },
		{ kind: 'table', top: 29, left: 0, width: w, height: 227, columns: [], rows: [['id'], ['name']], tools: ['Add', 'Remove'] },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > HotSwap', mode: 'java', height: 550, rows: w => [
		{ kind: 'heading', text: 'Java', top: 2, width: w },
		{ kind: 'box', text: 'Build project before reloading classes', top: 28, left: 0, checked: true },
		{ kind: 'box', text: 'Enable \'JVM will hang\' warning', top: 57, left: 0, checked: false },
		{ kind: 'box', text: 'Suggest HotSwap in the editor when code is modified', top: 86, left: 0, checked: true },
		{ kind: 'radio', text: 'Always', top: 115, left: 191, checked: false },
		{ kind: 'radio', text: 'Never', top: 115, left: 268, checked: false },
		{ kind: 'radio', text: 'Ask', top: 115, left: 339, checked: true },
		{ kind: 'text', text: 'Reload classes after compilation:', top: 119, left: 4, room: 185 },
		{ kind: 'heading', text: 'Groovy', top: 161, width: w },
		{ kind: 'box', text: 'Enable hot-swap agent for Groovy code', top: 187, left: 0, checked: true },
		{ kind: 'comment', text: 'The program being debugged may then have trouble with serialized objects', top: 214, left: 28, width: w - 28 },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Stepping', mode: 'java', height: 702, rows: (w, page) => [
		{ kind: 'heading', text: 'Java', top: 0, width: w - 14 },
		{ kind: 'box', text: 'Always do smart step into', top: 26, left: 0, checked: true },
		{ kind: 'box', text: 'Skip synthetic methods', top: 59, left: 0, checked: true, setting: stepFilter('skipSynthetics') },
		{ kind: 'box', text: 'Skip constructors', top: 84, left: 0, checked: false, setting: stepFilter('skipConstructors') },
		{ kind: 'box', text: 'Skip class loaders', top: 109, left: 0, checked: true },
		{ kind: 'box', text: 'Skip simple getters', top: 134, left: 0, checked: false },
		{ kind: 'box', text: 'Do not step into the classes', top: 167, left: 0, checked: true, setting: skipListedClasses },
		stepFilterTable(page, { top: 192, left: 5, width: w - 19, height: 237 }),
		{ kind: 'box', text: 'Hide stack frames using stepping filters', top: 437, left: 0, checked: true },
		{ kind: 'text', text: 'Evaluate finally blocks on pop frame and early return:', top: 470, left: 4, room: 296 },
		{ kind: 'radio', text: 'Always', top: 466, left: 302, checked: false },
		{ kind: 'radio', text: 'Never', top: 466, left: 377, checked: false },
		{ kind: 'radio', text: 'Ask', top: 466, left: 446, checked: true },
		{ kind: 'box', text: 'Resume only the current thread', top: 491, left: 0, checked: false },
		{ kind: 'heading', text: 'Kotlin', top: 533, width: w - 14 },
		{ kind: 'box', text: 'Do not step into Kotlin runtime library implementation classes', top: 559, left: 0, checked: true },
		{ kind: 'box', text: 'Always do smart step into', top: 589, left: 0, checked: true },
		{ kind: 'heading', text: 'Groovy', top: 631, width: w - 14 },
		{ kind: 'box', text: 'Do not step into specific Groovy classes', top: 657, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -10, left: -16, width: 120, height: 567, columns: [], rows: [], tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'note', text: 'Press + to set up a Docker connection', top: 265, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Console', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Fold previous sessions in the Log console', top: -4, left: -4, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Docker Compose', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Detect Docker Compose files by content', top: -4, left: -4, checked: true },
		{ kind: 'comment', text: 'When off, only files with a usual name such as compose.yaml or docker-compose.yml are treated as Docker Compose files.', top: 23, left: 24, width: 420, lines: 2 },
		{ kind: 'box', text: 'Enable Docker Compose service completion', top: 76, left: -4, checked: true },
		{ kind: 'box', text: 'Show popup on basic completion invocation', top: 105, left: 20, checked: true },
		{ kind: 'box', text: 'Show inline service completion hint', top: 134, left: 20, checked: true },
		{ kind: 'heading', text: '', top: 58, width: w },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Docker Registry', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -12, left: -16, width: 120, height: 569, columns: [], rows: [], tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 190 },
		{ kind: 'note', text: 'Press + to set up a registry', top: 264, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Build, Execution, Deployment > Remote Jar Repositories', mode: 'java', height: 553, rows: w => [
		{ kind: 'text', text: 'Maven Jar Repositories:', top: 2, left: 0 },
		{ kind: 'button', text: 'Add', top: 28, left: w - 113, width: 116 },
		{ kind: 'table', top: 31, left: 0, width: w - 126, height: 269, columns: [], rows: [['https://repo.maven.apache.org/maven2'], ['https://repo1.maven.org/maven2'], ['https://repository.jboss.org/nexus/content/repositories/public/']], tools: [], inset: 6, rowHeight: 24, gap: 17 },
		{ kind: 'button', text: 'Edit', top: 68, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Remove', top: 108, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Reset Defaults', top: 268, left: w - 113, width: 116 },
		{ kind: 'text', text: 'Artifactory or Nexus Service URLs:', top: 311, left: 0 },
		{ kind: 'button', text: 'Add', top: 337, left: w - 113, width: 116 },
		{ kind: 'table', top: 340, left: 0, width: w - 126, height: 201, columns: [], rows: [['https://oss.sonatype.org/service/local/'], ['https://repository.jboss.org/nexus/service/local/']], tools: [], inset: 6, rowHeight: 24, gap: 17 },
		{ kind: 'button', text: 'Edit', top: 377, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Remove', top: 417, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Test', top: 457, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Reset Defaults', top: 509, left: w - 113, width: 116 },
	] },
	{ path: 'Tools > Build Tools', mode: 'database', height: 200, rows: w => [
		{ kind: 'box', text: 'Sync project after changes in the build scripts:', top: -2, left: -4, checked: true },
		{ kind: 'radio', text: 'Any changes', top: 27, left: 20, checked: false },
		{ kind: 'radio', text: 'External changes', top: 56, left: 20, checked: true },
		{ kind: 'comment', text: 'Edits made by version control or by another program.', top: 83, left: 48, width: w - 48 },
	] },
	{ path: 'Tools > Compose Resources', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Emmet-Like Templates', top: 0, width: w },
		{ kind: 'combo', text: 'Expand the Compose resources abbreviation with:', nameLeft: 24, top: 26, at: 296, width: 103, value: 'Tab' },
	] },
	{ path: 'Tools > Coverage', mode: 'database', height: 207, rows: w => [
		{ kind: 'heading', text: 'When New Coverage Is Gathered', top: 2, width: w },
		{ kind: 'radio', text: 'Show options before applying coverage to the editor', top: 27, left: 20, checked: true },
		{ kind: 'radio', text: 'Do not apply collected coverage', top: 56, left: 20, checked: false },
		{ kind: 'radio', text: 'Replace active suites with the new one', top: 85, left: 20, checked: false },
		{ kind: 'radio', text: 'Add to the active suites', top: 114, left: 20, checked: false },
		{ kind: 'box', text: 'Activate Coverage View', top: 143, left: 20, checked: true },
		{ kind: 'box', text: 'Show coverage in the project view', top: 172, left: 20, checked: true },
	] },
	{ path: 'Tools > Debugger', mode: 'database', height: 265, rows: () => [
		{ kind: 'box', text: 'Show debug window on breakpoint', top: 2, left: 0, checked: true, setting: showDebugWindow },
		{ kind: 'box', text: 'Focus application on breakpoint', top: 31, left: 24, checked: true, setting: focusOnBreakpoint },
		{ kind: 'box', text: 'Hide debug window on process termination', top: 60, left: 0, checked: false },
		{ kind: 'box', text: 'Scroll execution point to center', top: 89, left: 0, checked: false },
		{ kind: 'box', text: 'Click line number to perform run to cursor', top: 118, left: 0, checked: true },
		{ kind: 'text', text: 'Remove breakpoint:', top: 151, left: 4 },
		{ kind: 'radio', text: 'Click with left mouse button', top: 172, left: 24, checked: true },
		{ kind: 'radio', text: 'Drag to the editor or click with middle mouse button', top: 201, left: 24, checked: false },
		{ kind: 'box', text: 'Confirm removal of conditional or logging breakpoints', top: 230, left: 24, checked: false },
	] },
	{ path: 'Tools > Debugger > Data Views', mode: 'database', height: 230, rows: w => [
		{ kind: 'box', text: 'Sort values alphabetically', top: -4, left: -4, checked: false },
		{ kind: 'box', text: 'Enable auto expressions in Variables view', top: 25, left: -4, checked: true },
		{ kind: 'heading', text: 'Editor', top: 78, width: w },
		{ kind: 'box', text: 'Show values inline', top: 103, left: 20, checked: true, setting: inlineValues },
		{ kind: 'field', text: 'Value tooltip delay (ms):', nameLeft: 158, top: 133, at: 293, width: 50, nameDy: 8, value: '700' },
		{ kind: 'box', text: 'Show value tooltip.', top: 137, left: 20, checked: true, room: 136 },
		{ kind: 'comment', text: 'Hold Alt to show or hide a value when this is off', top: 170, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show value tooltip on code selection', top: 195, left: 20, checked: false },
	] },
	{ path: 'Tools > Debugger > Stepping', mode: 'database', height: 200, rows: w => [
		{ kind: 'combo', text: 'Stepping mode:', nameLeft: 5, top: 31, at: 91, width: 93, value: 'Graceful' },
		{ kind: 'box', text: '', aria: 'Pause at begin', top: 65, left: 91, checked: false },
		{ kind: 'text', text: 'Pause at begin:', top: 68, left: 5, room: 84 },
		{ kind: 'heading', text: 'Oracle', top: 0, width: w },
	] },
	{ path: 'Tools > Diagrams', mode: 'java', height: 556, rows: () => [
		{ kind: 'text', text: 'Select categories that will be enabled on showing the diagram', top: 0, left: 0 },
		{ kind: 'table', top: 23, left: 0, width: 261, height: 524, columns: [], rows: [], tools: [], empty: 'Nothing to show', emptyTop: 193 },
		{ kind: 'combo', text: 'Default scope:', nameLeft: 271, top: 26, at: 351, width: 220, value: 'All' },
		{ kind: 'heading', text: 'Appearance', top: 77, left: 271, width: 297 },
		{ kind: 'combo', text: 'Node item style:', nameLeft: 295, top: 103, at: 463, width: 108, value: 'With types aligned' },
		{ kind: 'field', text: 'Shorten node items on length:', nameLeft: 295, top: 143, at: 463, width: 108, nameDy: 8, value: '60' },
		{ kind: 'box', text: 'Show grid by default', top: 182, left: 291, checked: true },
		{ kind: 'box', text: 'Enable animations', top: 211, left: 291, checked: true },
		{ kind: 'box', text: 'Enable node items syntax highlighting', top: 240, left: 291, checked: true },
		{ kind: 'heading', text: 'Layout', top: 293, left: 271, width: 297 },
		{ kind: 'combo', text: 'Default layout:', nameLeft: 295, top: 319, at: 444, width: 127, value: 'Hierarchic Compact' },
		{ kind: 'combo', text: 'Layout on category switch:', nameLeft: 295, top: 359, at: 444, width: 127, value: 'With light layouter' },
		{ kind: 'field', text: 'Layout animation duration:', nameLeft: 295, top: 399, at: 444, width: 127, nameDy: 8, value: '1500' },
		{ kind: 'box', text: 'Fit content after layout', top: 438, left: 291, checked: true },
		{ kind: 'box', text: 'Do relayout when new elements were added', top: 467, left: 291, checked: true },
	] },
	{ path: 'Tools > Diagrams', mode: 'database', height: 556, rows: () => [
		{ kind: 'text', text: 'Select categories that will be enabled on showing the diagram', top: 0, left: 0 },
		{ kind: 'table', top: 23, left: 0, width: 242, height: 524, columns: [], rows: [['Show Difference'], ['Details'], ['Database Schema Diagram'], ['Key columns'], ['Columns'], ['Virtual foreign keys'], ['Comments'], ['Graphical Explain Plan'], ['Attributes']], tools: [], checks: [true, true, true, true, true, true, true, true, true], levels: [0, 1, 0, 1, 1, 1, 1, 0, 1], inset: 4 },
		{ kind: 'combo', text: 'Default scope:', nameLeft: 252, top: 26, at: 332, width: 220, value: 'All' },
		{ kind: 'heading', text: 'Appearance', top: 77, left: 252, width: 297 },
		{ kind: 'combo', text: 'Node item style:', nameLeft: 276, top: 103, at: 444, width: 108, value: 'With types aligned' },
		{ kind: 'field', text: 'Shorten node items on length:', nameLeft: 276, top: 143, at: 444, width: 108, nameDy: 8, value: '60' },
		{ kind: 'box', text: 'Show grid by default', top: 182, left: 272, checked: true },
		{ kind: 'box', text: 'Enable animations', top: 211, left: 272, checked: true },
		{ kind: 'box', text: 'Enable node items syntax highlighting', top: 240, left: 272, checked: true },
		{ kind: 'heading', text: 'Layout', top: 293, left: 252, width: 297 },
		{ kind: 'combo', text: 'Default layout:', nameLeft: 276, top: 319, at: 425, width: 127, value: 'Hierarchic Compact' },
		{ kind: 'combo', text: 'Layout on category switch:', nameLeft: 276, top: 359, at: 425, width: 127, value: 'With light layouter' },
		{ kind: 'field', text: 'Layout animation duration:', nameLeft: 276, top: 399, at: 425, width: 127, nameDy: 8, value: '1500' },
		{ kind: 'box', text: 'Fit content after layout', top: 438, left: 272, checked: true },
		{ kind: 'box', text: 'Do relayout when new elements were added', top: 467, left: 272, checked: true },
	] },
	{ path: 'Tools > Diff & Merge', height: 296, rows: w => [
		{ kind: 'heading', text: 'Diff', top: 0, width: w },
		{ kind: 'slider', text: '', aria: 'Context lines', top: 29, at: 103, width: 200, ticks: ['1', '2', '4', '8', 'Disable'], value: 2, setting: contextLines },
		{ kind: 'text', text: 'Context lines:', top: 32, left: 24 },
		{ kind: 'box', text: 'Go to the next file after reaching last change', top: 85, left: 20, checked: true },
		{ kind: 'combo', text: 'Include diffs in navigation history:', nameLeft: 24, top: 115, at: 220, width: 170, value: 'Until the diff is closed' },
		{ kind: 'heading', text: 'Merge', top: 178, width: w },
		{ kind: 'box', text: 'Automatically apply non-conflicting changes', top: 203, left: 20, checked: false },
		{ kind: 'box', text: 'Automatically resolve conflicts in import statements', top: 232, left: 20, checked: false },
		{ kind: 'box', text: 'Highlight modified lines in gutter', top: 261, left: 20, checked: true },
	] },
	{ path: 'Tools > Diff & Merge > External Diff Tools', height: 575, rows: w => [
		{ kind: 'box', text: 'Enable external tools', top: -4, left: -4, checked: false },
		{ kind: 'text', text: 'Configure external tools:', top: 29, left: 24 },
		{ kind: 'table', top: 52, left: 24, width: w - 38, height: 239, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit'], empty: 'Nothing to show', emptyTop: 144 },
		{ kind: 'note', text: 'Configure external diff/merge tools associated with a file type:', top: 323, left: 24, width: w - 24 },
		{ kind: 'table', top: 346, left: 24, width: w - 38, height: 220, columns: ['File Type', 'Diff Tool', 'Merge Tool'], rows: [['Default', 'Built-in', 'Built-in']], tools: ['Add', 'Remove'], grid: '1fr 1fr 1fr', rowHeight: 21 },
	] },
	{ path: 'Tools > External Tools', height: 549, rows: w => [
		{ kind: 'table', top: 0, left: 0, width: w, height: 540, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit', 'Up', 'Down', 'Duplicate'], empty: 'No external tools configured', emptyTop: 192 },
	] },
	{ path: 'Tools > Features Suggester', height: 425, rows: w => [
		{ kind: 'note', text: 'The actions below are pointed out when one of them would be quicker than the steps just taken.', top: 0, left: 0, width: w, lines: 2 },
		{ kind: 'box', text: 'Show suggestions for the following actions:', top: 42, left: -4, checked: false },
		{ kind: 'box', text: 'Comment with line comments', top: 71, left: 20, checked: false },
		{ kind: 'box', text: 'Introduce variables', top: 100, left: 20, checked: false },
		{ kind: 'box', text: 'Paste from history', top: 129, left: 20, checked: false },
		{ kind: 'box', text: 'Quick Evaluate', top: 158, left: 20, checked: false },
		{ kind: 'box', text: 'Surround with', top: 187, left: 20, checked: false },
		{ kind: 'box', text: 'Unwrap', top: 216, left: 20, checked: false },
		{ kind: 'box', text: 'File structure', top: 245, left: 20, checked: false },
		{ kind: 'box', text: 'Show the completion popup', top: 274, left: 20, checked: false },
		{ kind: 'box', text: 'Choose a lookup item and replace', top: 303, left: 20, checked: false },
		{ kind: 'box', text: 'Run to cursor', top: 332, left: 20, checked: false },
		{ kind: 'box', text: 'Edit a breakpoint', top: 361, left: 20, checked: false },
		{ kind: 'box', text: 'Mute breakpoints', top: 390, left: 20, checked: false },
	] },
	{ path: 'Tools > Features Trainer', mode: 'java', height: 200, rows: () => [
		{ kind: 'combo', text: 'Learning main programming language', nameLeft: 0, top: -3, at: 211, width: 92, value: 'Java' },
		{ kind: 'button', text: 'Reset Lessons Progress', top: 37, left: -3, width: 156 },
		{ kind: 'box', text: 'Show notifications on new lessons', top: 76, left: -4, checked: true },
	] },
	{ path: 'Tools > Features Trainer', mode: 'database', height: 200, rows: () => [
		{ kind: 'combo', text: 'Learning main programming language', nameLeft: 0, top: -3, at: 211, width: 92, value: 'SQL' },
		{ kind: 'button', text: 'Reset Lessons Progress', top: 37, left: -3, width: 156 },
		{ kind: 'box', text: 'Show notifications on new lessons', top: 76, left: -4, checked: true },
	] },
	{ path: 'Tools > HTTP Client', mode: 'java', height: 200, rows: w => [
		{ kind: 'field', text: 'Custom HTTP methods:', nameLeft: 0, top: -1, at: 131, width: w - 131, nameDy: 8, icons: ['screen-full'] },
		{ kind: 'comment', text: 'More methods, separated by commas', top: 36, left: 134, width: w - 134 },
	] },
	{ path: 'Tools > Qodana', mode: 'java', height: 589, rows: w => [
		{ kind: 'text', text: 'Log in to Qodana', top: 4, left: 0 },
		{ kind: 'button', text: 'Log In', top: 35, left: 0, width: 78 },
		{ kind: 'field', text: 'Qodana URL:', nameLeft: 0, top: 78, at: 73, width: 336, nameDy: 8, value: 'qodana.cloud' },
		{ kind: 'note', text: 'Qodana runs code inspections on a CI server and reports what they find.', top: 202, left: 0, width: w, lines: 3 },
		{ kind: 'text', text: 'Explore Qodana', top: 265, left: 0, link: true },
		{ kind: 'heading', text: '', top: 113, width: w },
	] },
	{ path: 'Tools > Rsync', mode: 'database', height: 244, rows: w => [
		{ kind: 'field', text: 'Rsync executable path:', nameLeft: 0, top: -3, at: 126, width: w - 126, nameDy: 8, value: 'rsync', icons: ['folder'] },
		{ kind: 'field', text: 'Rsync options:', nameLeft: 0, top: 37, at: 126, width: w - 218, nameDy: 8, value: '-zar', icons: ['screen-full'] },
		{ kind: 'text', text: 'Restore Defaults', top: 45, left: w - 89, link: true, room: 89 },
		{ kind: 'text', text: 'Rsync Options List', top: 74, left: 129, link: true },
		{ kind: 'field', text: 'Shell executable path:', nameLeft: 0, top: 100, at: 126, width: w - 126, nameDy: 8, value: 'ssh', icons: ['folder'] },
		{ kind: 'comment', text: 'The program rsync connects over SSH with', top: 137, left: 129, width: w - 129 },
		{ kind: 'button', text: 'Test Connection', top: 161, left: -3, width: 121 },
		{ kind: 'tool', icon: 'info', label: 'Note', top: 204, left: 0, size: 16 },
		{ kind: 'comment', text: 'On Windows, use the rsync and OpenSSH of Cygwin.\nGive their full paths.', top: 204, left: 22, width: 530, lines: 2 },
	] },
	{ path: 'Tools > SSH Configurations', mode: 'database', height: 550, rows: (w, page) => [
		{ kind: 'table', top: 1, left: 0, width: 110, height: 540, columns: [], rows: sshProfileNames(page), tools: ['Add', 'Remove', 'Duplicate', 'Edit'], side: true, empty: 'Nothing to show', emptyTop: 193 },
		{ kind: 'note', text: 'Press + to add an SSH connection', top: 262, left: 111, width: w - 111, center: true },
	] },
	{ path: 'Tools > Shared Indexes', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Project Shared Indexes', top: 0, width: w },
		{ kind: 'note', text: 'No shared indexes are set up for this project.', top: 29, left: 24, width: w - 24 },
	] },
	{ path: 'Tools > Startup Tasks', mode: 'java', height: 549, rows: w => [
		{ kind: 'text', text: 'To be started on project opening:', top: 2, left: 0 },
		{ kind: 'note', text: 'Run tasks and tools via run configurations', top: 2, left: 0, width: w, end: true },
		{ kind: 'table', top: 23, left: 0, width: w, height: 517, columns: ['Run Configuration', 'Shared'], rows: [], tools: ['Add', 'Remove', 'Edit'], grid: '1fr 56px', empty: 'Nothing runs when the project opens', emptyTop: 224 },
	] },
	{ path: 'Tools > Web Browsers and Preview', height: 665, rows: (w, page) => [
		{ kind: 'table', top: 0, left: 0, width: w - 14, height: 248, columns: ['', 'Name', 'Family', 'Path'], rows: [['Chrome', 'Chrome', 'chrome'], ['Firefox', 'Firefox', 'firefox'], ['Safari', 'Safari', 'safari'], ['Opera', 'Chrome', 'opera'], ['Internet Explorer', 'Internet Explorer', 'iexplore'], ['Edge', 'Chrome', 'msedge']], checks: [true, true, false, false, false, true], tools: ['Add', 'Remove', 'Edit', 'Up', 'Down', 'Duplicate'], grid: '29px 1fr 1fr 1fr', checkColumn: true, rowHeight: 28, inset: 1 },
		{ kind: 'combo', text: 'Default Browser:', nameLeft: 0, top: 257, at: 91, width: 132, value: 'System default', setting: defaultBrowser(page) },
		{ kind: 'field', text: '', aria: 'Path to the default browser', top: 257, at: 233, width: w - 244, icons: ['folder'], setting: browserPath, enabledBy: () => browserIsCustom(page) },
		{ kind: 'heading', text: 'Show browser popup in the editor', top: 320, width: w - 14 },
		{ kind: 'box', text: 'For HTML files', top: 345, left: 20, checked: true },
		{ kind: 'box', text: 'For XML files', top: 374, left: 20, checked: false },
		{ kind: 'heading', text: 'Reload behavior', top: 427, width: w - 14 },
		{ kind: 'combo', text: 'Reload page in browser:', nameLeft: 24, top: 453, at: 198, width: 113, value: 'On Save' },
		{ kind: 'combo', text: 'Reload page in built-in preview:', nameLeft: 24, top: 493, at: 198, width: 113, value: 'On Save' },
		{ kind: 'heading', text: 'Built-in Server', top: 536, width: w - 14 },
		{ kind: 'field', text: 'Port:', nameLeft: 24, top: 563, at: 55, width: 93, nameDy: 7, value: '63342', spinner: true },
		{ kind: 'box', text: 'Can accept external connections', top: 601, left: 20, checked: false },
		{ kind: 'box', text: 'Allow unsigned requests', top: 630, left: 20, checked: false },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 572, left: 162, size: 16 },
	] },
	{ path: 'Tools > XPath Viewer', height: 275, rows: w => [
		{ kind: 'heading', text: 'Settings', top: 0, width: w },
		{ kind: 'box', text: 'Scroll first hit into visible area', top: 25, left: 20, checked: true },
		{ kind: 'box', text: 'Use node at cursor as context node', top: 54, left: 20, checked: true },
		{ kind: 'box', text: 'Highlight only start tag instead of whole tag content', top: 83, left: 20, checked: true },
		{ kind: 'box', text: 'Add error stripe markers for each result', top: 112, left: 20, checked: true },
		{ kind: 'heading', text: 'Colors', top: 165, width: w },
		{ kind: 'field', text: 'Highlight color:', nameLeft: 24, top: 191, at: 134, width: 69, nameDy: 8, value: 'FFD578', color: true },
		{ kind: 'field', text: 'Context node color:', nameLeft: 24, top: 231, at: 134, width: 69, nameDy: 8, value: 'C2FFD4', color: true },
	] },
	{ path: 'Backup and Sync', height: 200, rows: w => [
		{ kind: 'note', text: 'Keep settings, keymaps, plugins and tools the same on every computer.', top: 0, left: 0, width: w },
		{ kind: 'button', text: 'Log in with JetBrains Account…', top: 26, left: -3, width: 203 },
	] },
];
// The names of a page's rows, for the search field of Settings.
export function recordedPageText(page: RecordedPage): string {
	const nothing = { value: () => undefined, state: { classRow: -1, customBrowser: false } } as unknown as RecordedPageContext;
	return page.rows(600, nothing).flatMap(row => 'text' in row && row.kind !== 'comment' && row.kind !== 'note' ? [row.text] : row.kind === 'table' ? row.columns : []).join('\n');
}
// The settings behind a page's rows, for its own Apply and Revert changes.
export const recordedPageSettings: Readonly<Record<string, readonly { key: string; label: string }[]>> = {
	'Build, Execution, Deployment > Debugger': [{ key: 'debug.openDebug', label: 'Show debug window on breakpoint' }, { key: 'debug.focusWindowOnBreak', label: 'Focus application on breakpoint' }],
	'Build, Execution, Deployment > Debugger > Data Views': [{ key: 'debug.inlineValues', label: 'Show values inline' }],
	'Build, Execution, Deployment > Debugger > Stepping': [{ key: stepFiltersKey, label: 'Do not step into the classes' }],
	'Tools > Debugger': [{ key: 'debug.openDebug', label: 'Show debug window on breakpoint' }, { key: 'debug.focusWindowOnBreak', label: 'Focus application on breakpoint' }],
	'Tools > Debugger > Data Views': [{ key: 'debug.inlineValues', label: 'Show values inline' }],
	'Tools > Diff & Merge': [{ key: contextLines.key, label: 'Context lines' }],
	'Tools > Web Browsers and Preview': [{ key: externalBrowserKey, label: 'Default Browser' }],
};
// END ROCKETBRAIN RECORDED PAGES
