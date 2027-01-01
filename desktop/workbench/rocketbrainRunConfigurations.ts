import { showStructurePopup } from './rocketbrainStructureControls.js';
import type { StructureRow } from './rocketbrainStructureControls.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { TerminalVariables } from './rocketbrainTerminalEnvironment.js';

// BEGIN ROCKETBRAIN RUN CONFIGURATIONS DIALOG
// Run | Edit Configurations… and Edit configuration templates…: the Run/Debug Configurations dialog laid out as IntelliJ IDEA 2026.3
// shows it (_local/qa-0165-claude/orig-idea/pages-0300). The dialog keeps its drafts until OK, Apply or Run; the Java extension checks,
// stores and runs them (rocketbrain.java.runConfigDialog.*, src/java/run-configuration-dialog-vscode.js). Kinds and options without a
// Rocketbrain run stay where the original has them, unavailable.

export interface RunConfigurationsHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}
export interface RunConfigurationsActions {
	execute<T>(command: string, request?: unknown): Promise<T>;
	// A file or a folder chosen in the system's dialog.
	pick(request: { title: string; folder?: boolean; path?: string }): Promise<string | undefined>;
	// The run widget and the menus read the configurations again.
	changed(): void;
	fail(message: string): void;
	// The external tools of the settings, by the name the file of a configuration has for them.
	tools?: { name(action: string): string; choose(action?: string): Promise<string | undefined> };
}
export type RunConfigurationValues = Record<string, unknown>;
export interface RunConfigurationRow { id: string; type: string; name: string; folder?: string; shared?: string | null; temporary?: boolean; values: RunConfigurationValues }
export interface RunConfigurationProject { uri: string; name: string; tool: string; jdk: string | null; root: string; buildOnly: boolean }
export interface RunConfigurationModel {
	sessionId: string; restricted: boolean; selectedId: string | null; configurations: RunConfigurationRow[]; templates: Record<string, RunConfigurationValues>;
	projects: RunConfigurationProject[]; jdks: { path: string; version: string; name: string }[]; root: string;
	covers?: boolean; modes?: Record<string, 'run' | 'debug' | 'coverage'>;
	/** Those of the other mode, which are not shown here. A compound may start one of them. */
	others?: { id: string; type: string; name: string }[];
}
export interface RunConfigurationStep { kind: string; id?: string; url?: string; command?: string; workingDirectory?: string; packageJson?: string; script?: string; scriptArgs?: string; name?: string; tool?: string }
// `database`: the Add list of DataGrip, as the Database mode shows it.
/** newProjects shows the templates of File > New Projects Setup alone. edit shows the form of one configuration alone, and copy a new one like it.
 * modify is edit as More Run/Debug > Modify Run Configuration… opens it: the title names the configuration. */
// create: a configuration that is made only by OK, in "Create Run Configuration" (docs/desktop-04090-modify-test-configuration.md).
export interface RunConfigurationsOptions { selectedId?: string; edit?: boolean; modify?: boolean; copy?: boolean; run?: boolean; debug?: boolean; coverage?: boolean; database?: boolean; newProjects?: boolean;
	create?: { type: string; name: string; values: RunConfigurationValues } }

const runcCommands = { open: 'rocketbrain.java.runConfigDialog.open', action: 'rocketbrain.java.runConfigDialog.action' };

interface RuncKind { id: string; label: string; icon: string; live?: boolean; rows?: RuncKind[] }
// The Add New Configuration list of the original, in its order. The groups of the tree follow it too.
export const runcKinds: readonly RuncKind[] = [
	{ id: 'application', label: 'Application', icon: 'window', live: true }, { id: 'node-attach', label: 'Attach to Node.js/Chrome', icon: 'debug-disconnect' },
	{ id: 'compound', label: 'Compound', icon: 'layers', live: true }, { id: 'cypress', label: 'Cypress', icon: 'beaker' },
	{ id: 'docker', label: 'Docker', icon: 'package', rows: [{ id: 'dockerfile', label: 'Dockerfile', icon: 'file' }, { id: 'docker-image', label: 'Docker Image', icon: 'file-binary' }, { id: 'docker-compose', label: 'Docker Compose', icon: 'files' }] },
	{ id: 'gradle', label: 'Gradle', icon: 'tools', live: true }, { id: 'groovy', label: 'Groovy', icon: 'symbol-misc' }, { id: 'grunt', label: 'Grunt.js', icon: 'symbol-event' },
	{ id: 'gulp', label: 'Gulp.js', icon: 'symbol-event' }, { id: 'http', label: 'HTTP Request', icon: 'globe', live: true }, { id: 'jar', label: 'JAR Application', icon: 'file-zip', live: true },
	{ id: 'scratch', label: 'Java Scratch', icon: 'note' }, { id: 'js-debug', label: 'JavaScript Debug', icon: 'debug-alt' }, { id: 'junit', label: 'JUnit', icon: 'beaker', live: true },
	{ id: 'kotlin', label: 'Kotlin', icon: 'symbol-keyword' }, { id: 'kotlin-script', label: 'Kotlin script', icon: 'symbol-keyword' }, { id: 'ktor', label: 'Ktor', icon: 'server' },
	{ id: 'maven', label: 'Maven', icon: 'symbol-namespace', live: true }, { id: 'npm', label: 'npm', icon: 'package', live: true }, { id: 'nwjs', label: 'NW.js', icon: 'window' },
	{ id: 'openapi', label: 'OpenAPI/Swagger Code Generator', icon: 'symbol-interface' }, { id: 'remote', label: 'Remote JVM Debug', icon: 'remote', live: true },
	{ id: 'shell', label: 'Shell Script', icon: 'terminal', live: true }, { id: 'spring-boot', label: 'Spring Boot', icon: 'symbol-event', live: true },
	{ id: 'testng', label: 'TestNG', icon: 'beaker', live: true }, { id: 'xslt', label: 'XSLT', icon: 'code' }];
// The Add New Configuration list of DataGrip 2026.3 (_local/qa-0165-claude/orig-dg/pages-0301).
export const runcDatabaseKinds: readonly RuncKind[] = [
	{ id: 'compound', label: 'Compound', icon: 'layers', live: true }, { id: 'database-script', label: 'Database Script', icon: 'database', live: true },
	{ id: 'tsqlt', label: 'tSQLt Test', icon: 'beaker' }, { id: 'utplsql', label: 'utPLSQL Test', icon: 'beaker' }, { id: 'xslt', label: 'XSLT', icon: 'code' }];
// The kinds of the tree: those of the Add list, and the kind of a configuration that was opened by its name from the other mode.
export const runcKindsFor = (database: boolean, used: readonly string[] = []): RuncKind[] => { const first = database ? runcDatabaseKinds : runcKinds, rest = database ? runcKinds : runcDatabaseKinds;
	return [...first, ...rest.filter(kind => used.includes(kind.id) && !first.some(item => item.id === kind.id))]; };
export const runcKindOf = (type: string) => runcKinds.find(kind => kind.id === type) ?? runcDatabaseKinds.find(kind => kind.id === type);
interface RuncSource { id: string; name: string; namespace: string }
interface RuncTarget { id: string; namespace?: string }
const runcLabel = (type: string) => runcKindOf(type)?.label ?? type;
// The kinds with the newer form: fields without labels, Modify options and chips.
const runcNewForm = new Set(['application', 'spring-boot', 'junit', 'maven', 'gradle']);
const runcBuildKinds = new Set(['build', 'buildProject', 'buildNoCheck']);

const runcText = (value: unknown): string => typeof value === 'string' ? value : '';
const runcList = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const runcMap = (value: unknown): Record<string, string> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};
const runcMessage = (error: unknown): string => error instanceof Error ? error.message : String(error || 'The configurations could not be read.');
export function runcUniqueName(base: string, taken: readonly string[]): string {
	if (!taken.includes(base)) return base;
	for (let count = 1; ; count++) if (!taken.includes(`${base} (${count})`)) return `${base} (${count})`;
}
// The environment field: the .env files, then NAME=value, with ; between them.
export function runcEnvText(env: Record<string, string>, files: readonly string[]): string {
	return [...files, ...Object.entries(env).map(([name, value]) => `${name}=${value.replace(/[;\\]/g, found => `\\${found}`)}`)].join(';');
}
export function runcEnvParse(text: string): { env: Record<string, string>; envFiles: string[] } {
	const env: Record<string, string> = {}, envFiles: string[] = [];
	for (const part of text.split(/(?<!\\);/)) {
		const item = part.trim(), at = item.indexOf('=');
		if (!item) continue;
		if (at > 0) env[item.slice(0, at).trim()] = item.slice(at + 1).replace(/\\([;\\])/g, '$1');
		else envFiles.push(item);
	}
	return { env, envFiles };
}
// What the program to debug is started with, for the JDK chosen.
export function runcRemoteArguments(jdk: string, port: string): string {
	const options = `transport=dt_socket,server=y,suspend=n,address=${jdk === '9' ? `*:${port}` : port}`;
	return jdk === '9' || jdk === '5' ? `-agentlib:jdwp=${options}` : jdk === '1.4' ? `-Xdebug -Xrunjdwp:${options}` : `-Xnoagent -Djava.compiler=NONE -Xdebug -Xrunjdwp:${options}`;
}
export function runcStepLabel(step: RunConfigurationStep, name: (id: string) => string, tool: (action: string) => string = action => action): string {
	switch (step.kind) {
		case 'build': return 'Build';
		case 'buildProject': return 'Build Project';
		case 'buildNoCheck': return 'Build, no error check';
		case 'configuration': return `Run '${name(step.id ?? '')}'`;
		case 'browser': return `Launch Web Browser: ${step.url ?? ''}`;
		case 'external': return `External tool '${tool(step.tool ?? '')}'`;
		case 'npm': return `Run npm script '${step.script ?? ''}'`;
		case 'maven': return `Run Maven Goal '${step.command ?? ''}'`;
		case 'gradle': return `Run Gradle task '${step.command ?? ''}'`;
		default: return `Build '${step.name ?? ''}' artifact`;
	}
}
const runcStepIcon = (kind: string) => ({ configuration: 'play', browser: 'globe', npm: 'package', maven: 'symbol-namespace', gradle: 'tools' } as Record<string, string>)[kind] ?? 'tools';

// One row of Add Run Options. `row` shows a part of the form, `flag` is a value turned on or off, `choice` a value from a list; `build` and
// `before` are the Before launch tasks. A row with none of them has no Rocketbrain function: `mark` is its recorded check mark and
// `chip` says that the original shows it as a chip.
interface RuncOption {
	id: string; label: string; about: string; keys?: string; detail?: string; row?: string; flag?: string; choice?: { key: string; rows: [string, string][] };
	build?: boolean; before?: boolean; mark?: boolean; chip?: boolean; arrow?: boolean;
}
const runcOption = (id: string, label: string, about: string, more: Partial<RuncOption> = {}): RuncOption => ({ id, label, about, ...more });
const runcFixed = (option: RuncOption, mark = false, chip = false): RuncOption => ({ id: option.id, label: option.label, about: option.about, keys: option.keys, detail: option.detail, mark, chip });
const runcMultiple = runcOption('allowMultiple', 'Allow multiple instances', 'Starts one more copy while another runs, instead of stopping the first.', { keys: 'Alt+U', flag: 'allowMultiple' });
const runcEnvironment = runcOption('env', 'Environment variables', 'Variables the program starts with, and .env files to read more from.', { keys: 'Alt+E', row: 'env' });
const runcRedirect = runcOption('redirect', 'Redirect input', 'The program reads its standard input from a file.', { row: 'redirect' });
const runcWorkingDirectory = runcOption('workingDirectory', 'Working directory', 'The folder the program starts in.', { keys: 'Alt+W', row: 'workingDirectory' });
const runcNoBuild = runcOption('noBuild', 'Do not build before run', 'Starts without building the project first.', { build: true });
const runcModule = runcOption('module', 'Use classpath of module', 'The classes and libraries of the chosen module make the class path.', { keys: 'Alt+O', mark: true });
const runcClasspath = runcOption('classpath', 'Modify classpath', 'Puts more entries on the class path, or leaves some out.', { row: 'classpath' });
const runcProvided = runcOption('provided', 'Add dependencies with “provided” scope to classpath', 'Libraries the build marks as provided are on the class path too.');
const runcImplicit = runcOption('implicit', 'Implicitly declared class', 'Runs a source file whose class has no declaration.');
const runcModulePath = runcOption('noModulePath', 'Do not use --module-path option', 'Modules go on the class path instead of the module path.', { flag: 'noModulePath' });
const runcShorten = runcOption('shorten', 'Shorten command line', 'How a class path too long for the command line is handed over.', { row: 'shorten' });
const runcVm = runcOption('vmArgs', 'Add VM options', 'Options for the Java virtual machine.', { keys: 'Alt+V', row: 'vmArgs' });
const runcLogs = [runcOption('logs', 'Specify logs to be shown in the console', 'Shows log files in tabs beside the console.'),
	runcOption('saveOutput', 'Save console output to file', 'Writes what the console shows to a file as well.', { row: 'saveOutput' }),
	runcOption('showStdout', 'Show console when a message is printed to stdout', 'Brings the console to the front when the program writes to its output.', { flag: 'showStdout' }),
	runcOption('showStderr', 'Show console when a message is printed to stderr', 'Brings the console to the front when the program writes an error.', { flag: 'showStderr' })];
const runcCoverage = [runcOption('coverageInclude', 'Specify classes and packages', 'Measures coverage for these classes and packages only.', { row: 'coverageInclude' }),
	runcOption('coverageExclude', 'Exclude classes and packages', 'Leaves these classes and packages out of the coverage.', { row: 'coverageExclude' })];
const runcAddBefore = runcOption('before', 'Add before launch task', 'Things done before the start, such as a build or another configuration.', { before: true });
const runcBeforeRows = [runcOption('activate', 'Open run/debug tool window when started', 'Shows the Run or Debug tool window when it starts.', { flag: 'activate' }),
	runcOption('focus', 'Focus run/debug tool window when started', 'Moves the keyboard focus to that tool window when it starts.', { flag: 'focus' }),
	runcOption('showSettings', 'Show the run/debug configuration settings before start', 'Opens this dialog before every start.', { flag: 'showSettings' })];

export function runcOptionGroups(type: string): [string, RuncOption[]][] {
	const before = [runcAddBefore, ...runcBeforeRows];
	switch (type) {
		case 'application': return [['Operating System', [runcMultiple, runcEnvironment, runcRedirect]],
			['Java', [runcNoBuild, runcModule, runcClasspath, runcFixed(runcProvided), runcFixed(runcImplicit), runcModulePath, runcShorten, runcVm]],
			['Logs', runcLogs], ['Code Coverage', runcCoverage], ['Before Launch', before]];
		case 'spring-boot': return [['Spring', [runcOption('profiles', 'Active profiles', 'The Spring profiles the application starts with.', { row: 'profiles' }),
			runcOption('debugOutput', 'Enable debug output', 'Spring Boot reports how it configured itself.', { keys: 'Alt+D', detail: '-Ddebug', flag: 'debugOutput' }),
			runcOption('hideBanner', 'Hide banner', 'The application starts without its banner.', { keys: 'Alt+H', detail: '-Dspring.main.banner-mode=OFF', flag: 'hideBanner' }),
			runcFixed(runcOption('scheduled', 'Enable Scheduled Debugger', 'Debugs scheduled tasks one at a time.', { keys: 'Alt+S', detail: '-agentpath:…/libshared.so' })),
			runcOption('noOptimization', 'Disable launch optimization', 'Starts the JVM without the options that make it start faster.', { keys: 'Alt+Z', detail: '-XX:TieredStopAtLevel=1 -noverify', flag: 'noOptimization' }),
			runcOption('properties', 'Override configuration properties', 'Values that replace those of the application properties.', { keys: 'Alt+P', row: 'properties' })]],
			['Operating System', [runcMultiple, runcWorkingDirectory, runcEnvironment]],
			['Java', [runcNoBuild, runcModule, runcClasspath, runcVm, runcOption('args', 'Program arguments', 'Arguments handed to the main method.', { keys: 'Alt+R', row: 'args' }), runcFixed(runcProvided, true, true), runcShorten]],
			['Logs', runcLogs], ['Code Coverage', runcCoverage], ['Before Launch', before]];
		case 'junit': return [['Operating System', [runcMultiple, runcEnvironment]],
			['Java', [runcNoBuild, runcModule, runcFixed(runcClasspath), runcFixed(runcShorten), runcFixed(runcModulePath), runcVm]],
			['Tests', [{ ...runcOption('search', 'Search for tests', 'Where tests of the chosen kind are looked for.', { detail: 'In single module', arrow: true }), chip: true },
				runcOption('repeat', 'Repeat', 'How often the tests run.', { detail: 'Once', arrow: true }), runcOption('fork', 'Fork mode', 'Whether the tests run in more than one JVM.', { detail: 'None', arrow: true }),
				runcFixed(runcOption('async', 'Print async stack trace for exceptions', 'Adds where an asynchronous call came from to stack traces.'), true, true)]],
			['Logs', runcLogs.map(option => runcFixed(option))], ['Code Coverage', runcCoverage], ['Before Launch', before]];
		case 'maven': return [['Operating System', [runcMultiple]],
			['Maven', [runcOption('userSettings', 'User settings', 'The settings.xml Maven reads.', { keys: 'Alt+R', row: 'userSettings' }),
				runcOption('localRepository', 'Local repository', 'The folder Maven keeps downloaded artifacts in.', { keys: 'Alt+L', row: 'localRepository' }),
				runcOption('threads', 'Thread count', 'How many modules Maven builds at once.', { keys: 'Alt+T', row: 'threads' }),
				runcOption('multiModule', 'Multi Module Directory', 'The folder of the parent project.', { keys: 'Alt+M', row: 'multiModule' }),
				runcOption('stackTraces', 'Print exception stack traces', 'Maven shows the stack trace of an error.', { keys: 'Alt+E', flag: 'stackTraces' }),
				runcOption('updateSnapshots', 'Always update snapshots', 'Maven downloads snapshot versions again.', { keys: 'Alt+S', flag: 'updateSnapshots' }),
				runcOption('nonRecursive', 'Execute goals non recursively', 'The goals run for this project and not its modules.', { keys: 'Alt+G', flag: 'nonRecursive' }),
				runcOption('offline', 'Work offline', 'Maven does not download anything.', { keys: 'Alt+O', flag: 'offline' }),
				runcOption('checksum', 'Checksum policy', 'What happens when a checksum does not match.', { choice: { key: 'checksum', rows: [['', 'No Global Policy'], ['fail', 'Fail'], ['warn', 'Warn']] } }),
				runcOption('failPolicy', 'Multi-project build fail policy', 'What happens when a module fails.', { choice: { key: 'failPolicy', rows: [['', 'Default'], ['fast', 'Fail Fast'], ['end', 'Fail At End'], ['never', 'Never Fail']] } })]],
			['Java', [runcOption('jre', 'JRE', 'The JDK Maven runs with.', { keys: 'Alt+J', row: 'jre' }), runcEnvironment, runcVm,
				runcOption('properties', 'Properties', 'Values handed to Maven with -D.', { keys: 'Alt+R', row: 'properties' }),
				runcOption('skipTests', 'Skip Tests', 'Maven does not run the tests.', { keys: 'Alt+T', flag: 'skipTests' }),
				runcFixed(runcOption('workspace', 'Resolve Workspace artifacts', 'Modules of the project are taken from their folders.', { keys: 'Alt+W' }))]],
			['Logs', runcLogs], ['Before Launch', before]];
		case 'gradle': return [['Operating System', [runcMultiple]], ['Java', [runcVm]], ['Logs', runcLogs], ['Code Coverage', runcCoverage.map(option => runcFixed(option))],
			['Gradle', [runcFixed(runcOption('debugScripts', 'Debug Gradle scripts', 'Stops at breakpoints in the build scripts.'), true, true),
				...[['Debug forked Gradle tasks in separate debug tabs', 'Each forked task gets its own tab.'], ['Debug all Gradle tasks on the execution graph', 'Every task of the build can be debugged.'],
					['Run as test', 'The tasks are shown as tests.'], ['Debugging disabled', 'The tasks run without the debugger.'], ['Profiling disabled', 'The tasks run without the profiler.'],
					['Coverage disabled', 'The tasks run without coverage.']].map(([label, about], index) => runcOption(`gradle${index}`, label, about))]],
			['Before Launch', [...runcBeforeRows, runcAddBefore]]];
		default: return [];
	}
}
const runcOptionsOf = (type: string) => runcOptionGroups(type).flatMap(([, rows]) => rows);
// Rows of the form that a new configuration of a kind shows.
const runcDefaultRows: Record<string, string[]> = { application: ['env'], 'spring-boot': ['profiles'], junit: ['env', 'vmArgs'], maven: ['jre'] };
// What a row of the form is back to when Add Run Options takes it away.
const runcReset: Record<string, RunConfigurationValues> = {
	vmArgs: { vmArgs: '' }, args: { args: '' }, env: { env: {}, envFiles: [], parentEnv: true }, redirect: { redirect: false, input: '' }, workingDirectory: { workingDirectory: '' },
	classpath: { changeClasspath: false, classpath: [] }, shorten: { shorten: '' }, saveOutput: { saveOutput: false, outputFile: '' }, profiles: { profiles: '' }, properties: { properties: [] },
	userSettings: { userSettings: '' }, localRepository: { localRepository: '' }, threads: { threads: '' }, multiModule: { multiModule: '' }, jre: { jre: '' },
	coverageInclude: { coverageInclude: [] }, coverageExclude: { coverageExclude: [] } };
const runcShows: Record<string, (values: RunConfigurationValues) => boolean> = {
	vmArgs: values => Boolean(values.vmArgs), args: values => Boolean(values.args), redirect: values => values.redirect === true, workingDirectory: values => Boolean(values.workingDirectory),
	env: values => Object.keys(runcMap(values.env)).length > 0 || runcList(values.envFiles).length > 0 || values.parentEnv === false,
	classpath: values => values.changeClasspath === true || runcList(values.classpath).length > 0, shorten: values => Boolean(values.shorten), saveOutput: values => values.saveOutput === true,
	profiles: values => Boolean(values.profiles), properties: values => runcList(values.properties).length > 0, userSettings: values => Boolean(values.userSettings),
	localRepository: values => Boolean(values.localRepository), threads: values => Boolean(values.threads), multiModule: values => Boolean(values.multiModule), jre: values => Boolean(values.jre),
	coverageInclude: values => runcList(values.coverageInclude).length > 0, coverageExclude: values => runcList(values.coverageExclude).length > 0 };
const runcShownRows = (type: string, values: RunConfigurationValues) => new Set([...runcDefaultRows[type] ?? [],
	...runcOptionsOf(type).filter(option => option.row && runcShows[option.row]?.(values)).map(option => option.row!)]);
// The chips stand in the order they were turned on; Open run/debug tool window comes first, as in the original.
const runcChipsOf = (type: string, values: RunConfigurationValues): string[] => {
	const on = runcOptionsOf(type).filter(option => option.chip || option.flag && values[option.flag] === true || option.choice && values[option.choice.key]);
	return [...on.filter(option => option.id === 'activate'), ...on.filter(option => option.id !== 'activate')].map(option => option.id);
};

interface RuncDraft {
	key: string; id?: string; type: string; name: string; folder: string; temporary: boolean; values: RunConfigurationValues;
	store: boolean; shared: string | null; place: string; changed: boolean; shown: Set<string>; before: boolean; chips: string[];
}
const runcDraft = (row: RunConfigurationRow, key = row.id): RuncDraft => {
	const values = structuredClone(row.values ?? {});
	return { key, id: row.id || undefined, type: row.type, name: row.name, folder: row.folder ?? '', temporary: row.temporary === true, values, store: Boolean(row.shared), shared: row.shared ?? null,
		place: '', changed: false, shown: runcShownRows(row.type, values), before: runcList<RunConfigurationStep>(values.steps).some(step => step.kind !== 'build'), chips: runcChipsOf(row.type, values) };
};
const runcSteps = (draft: RuncDraft) => runcList<RunConfigurationStep>(draft.values.steps);
const runcFileName = (name: string) => name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') || 'configuration';

export interface RunMacro { name: string; about: string; asks?: boolean; preview: string }
type RuncMode = 'run' | 'debug' | 'coverage';
interface RuncClass { name: string; projectName?: string; module?: string; projectUri?: string }
interface RuncChoice { label: string; detail?: string; right?: string; value: string; data?: unknown }

// A dialog on top of Run/Debug Configurations: the title, the body, then OK and Cancel.
function runcChild<T>(host: RunConfigurationsHost, options: { title: string; width: number; height?: number; ok?: string; help?: boolean; className?: string },
	build: (body: HTMLElement, ok: HTMLButtonElement, finish: (value?: T) => void) => { focus?: HTMLElement; read: () => T | undefined }): Promise<T | undefined> {
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, outer = host.closeDialog;
	const backdrop = host.element('div', 'rb-dialog-backdrop rb-runc-child-backdrop'), dialog = host.element('div', `rb-ps-dialog rb-runc-child${options.className ? ` ${options.className}` : ''}`);
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', options.title);
	dialog.style.width = `min(${options.width}px, calc(100vw - 16px))`;
	if (options.height) dialog.style.height = `min(${options.height}px, calc(100vh - 16px))`;
	const title = host.element('div', 'rb-ps-title rb-runc-title'), body = host.element('div', 'rb-runc-child-body'), footer = host.element('div', 'rb-ps-footer rb-runc-footer');
	const ok = host.element('button', 'rb-ps-button rb-ps-primary'), cancel = host.element('button', 'rb-ps-button');
	title.textContent = options.title; ok.type = cancel.type = 'button'; ok.textContent = options.ok ?? 'OK'; cancel.textContent = 'Cancel';
	if (options.help) { const help = host.element('button', 'rb-ps-help codicon codicon-question'); help.type = 'button'; help.disabled = true; help.setAttribute('aria-label', 'Help'); footer.append(help); }
	footer.append(ok, cancel);
	dialog.append(title, body, footer); backdrop.append(dialog); host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (value?: T) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = outer;
			backdrop.remove(); previous?.focus?.(); resolve(value);
		};
		const close = () => finish();
		host.closeDialog = close;
		const { focus, read } = build(body, ok, finish);
		const accept = () => { if (ok.disabled) return; const value = read(); if (value !== undefined) finish(value); };
		ok.addEventListener('click', accept); cancel.addEventListener('click', close);
		dialog.addEventListener('keydown', event => {
			const target = event.target as HTMLElement;
			if (event.key === 'Escape') close();
			else if (event.key === 'Enter' && !target.matches('button, textarea')) { event.preventDefault(); accept(); }
			else if (event.key === 'Tab') runcTrap(dialog, event);
			else { event.stopPropagation(); return; }
			event.stopPropagation();
		});
		(focus ?? ok).focus();
	});
}
/** Macros: the macros with what they stand for, and a preview of the chosen one. External Tools opens it too. */
export function showRunMacros(host: RunConfigurationsHost, load: () => Promise<RunMacro[]>): Promise<string | undefined> {
	const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => { const item = host.element(tag, className); if (text) item.textContent = text; return item; };
	return runcChild<string>(host, { title: 'Macros', width: 440, height: 606, ok: 'Insert' }, (inner, ok, finish) => {
		const list = el('div', 'rb-runc-pick-list'), preview = el('div', 'rb-runc-macro-preview');
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Macros');
		inner.append(el('div', 'rb-runc-pick-heading', 'Macros'), list, el('div', 'rb-runc-pick-heading', 'Macro preview'), preview);
		let rows: RunMacro[] = [], chosen = 0;
		const draw = () => {
			list.replaceChildren();
			rows.forEach((row, index) => {
				const item = el('div', 'rb-runc-pick-row');
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen));
				item.append(el('span', '', `${row.name} - ${row.about}`));
				item.addEventListener('mousedown', () => { chosen = index; draw(); });
				item.addEventListener('dblclick', () => finish(`$${row.name}$`));
				list.append(item);
				if (index === chosen) item.scrollIntoView?.({ block: 'nearest' });
			});
			preview.textContent = rows[chosen]?.preview ?? '';
			ok.disabled = !rows[chosen];
		};
		list.addEventListener('keydown', event => { const to = event.key === 'ArrowDown' ? chosen + 1 : event.key === 'ArrowUp' ? chosen - 1 : -1; if (to < 0 || to >= rows.length) return; chosen = to; draw(); event.preventDefault(); event.stopPropagation(); });
		ok.disabled = true;
		void load().then(found => { rows = found; draw(); }, error => { preview.textContent = runcMessage(error); });
		return { focus: list, read: () => rows[chosen] ? `$${rows[chosen].name}$` : undefined };
	});
}
/** The expanded editor of an argument field: one line of the field is one line here. */
export function expandRunField(host: RunConfigurationsHost, input: HTMLInputElement | HTMLTextAreaElement): void {
	const document = host.root.ownerDocument, view = document.defaultView!, area = host.element('textarea', 'rb-ps-input rb-runc-expanded'), box = input.getBoundingClientRect();
	area.value = input.value.split(/ (?=-)/).join('\n'); area.spellcheck = false; area.setAttribute('aria-label', input.getAttribute('aria-label') ?? 'Text');
	area.style.left = `${box.left}px`; area.style.top = `${box.top}px`; area.style.width = `${box.width}px`;
	const finish = (keep: boolean, isBack = true) => {
		document.removeEventListener('pointerdown', outside, true);
		if (keep) { input.value = area.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join(' '); input.dispatchEvent(new view.Event('input')); }
		area.remove(); if (isBack) input.focus();
	};
	const outside = (event: Event) => { if (event.target !== area) finish(true); };
	area.addEventListener('keydown', event => { if (event.key === 'Escape') finish(false); else if (event.key === 'Enter' && event.shiftKey) finish(true); else { event.stopPropagation(); return; } event.preventDefault(); event.stopPropagation(); });
	// Going elsewhere keeps the text, as a press beside it does.
	host.root.append(area); document.addEventListener('pointerdown', outside, true); endWithFocus(area, () => finish(true, false), () => input.focus()); area.focus();
}
// Terminal settings share the Run dialog's child window. A project secret
// stays masked even while editing; the parent process environment isn't read.
export function editTerminalVariables(host: RunConfigurationsHost, initial: TerminalVariables,
	validate: (input: TerminalVariables) => boolean): Promise<TerminalVariables | undefined> {
	const changes = { include: initial.include, rows: initial.rows.map(row => ({ ...row })) };
	const el = host.element.bind(host);
	return runcChild<TerminalVariables>(host, { title: 'Environment Variables', width: 500, height: 500 }, (body, ok) => {
		const bar = el('div', 'rb-runc-list-tools'), table = el('div', 'rb-runc-list-rows rb-runc-env-table');
		const frame = el('div', 'rb-runc-list rb-runc-env'), heading = el('div', 'rb-runc-pick-heading');
		const include = el('input', 'rb-ps-check-input'), label = el('label', 'rb-ps-check rb-runc-check');
		const note = el('div', 'rb-runc-pick-heading');
		note.setAttribute('role', 'status');
		const tool = (label: string, icon: string) => {
			const button = el('button', 'rb-ps-tool');
			button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
			button.append(el('span', `codicon codicon-${icon}`)); bar.append(button);
			return button;
		};
		const add = tool('Add', 'add'), remove = tool('Remove', 'remove');
		tool('Copy', 'copy').disabled = tool('Paste', 'clippy').disabled = true;
		let selected = -1;
		const update = () => {
			ok.disabled = !validate(changes);
			remove.disabled = selected < 0;
			add.disabled = changes.rows.length >= 128;
			note.textContent = ok.disabled ? 'Use unique variable names and single-line values within the size limit.' :
				'New local shells and their child processes can read these values. System values are hidden.';
		};
		const draw = (focus = false) => {
			const header = el('div', 'rb-runc-table-head'), name = el('span', ''), value = el('span', '');
			name.textContent = 'Name'; value.textContent = 'Value';
			header.append(name, value); table.replaceChildren(header);
			const lines: HTMLElement[] = [];
			changes.rows.forEach((row, i) => {
				const line = el('div', 'rb-runc-table-row');
				lines.push(line); table.append(line);
				for (const key of ['name', 'value'] as const) {
					const field = el('input', 'rb-ps-input');
					field.setAttribute('aria-label', `${key === 'name' ? 'Name' : 'Value'} ${i + 1}`);
					field.type = key === 'name' ? 'text' : 'password';
					field.autocomplete = 'off'; field.spellcheck = false;
					field.value = row[key];
					field.addEventListener('input', () => { row[key] = field.value; update(); });
					field.addEventListener('focus', () => {
						selected = i;
						lines.forEach((other, index) => other.setAttribute('aria-selected', String(index === selected)));
						update();
					});
					line.append(field);
				}
			});
			if (!lines.length) {
				const empty = el('div', 'rb-runc-list-empty'); empty.textContent = 'No variables'; table.append(empty);
			}
			update();
			if (focus) (lines[selected]?.querySelector('input') ?? add).focus();
		};
		add.addEventListener('click', () => {
			if (add.disabled) return;
			selected = changes.rows.length; changes.rows.push({ name: '', value: '' }); draw(true);
		});
		remove.addEventListener('click', () => {
			if (selected < 0) return;
			changes.rows.splice(selected, 1); selected = Math.min(selected, changes.rows.length - 1); draw(true);
		});
		heading.textContent = 'User environment variables:';
		include.type = 'checkbox'; include.checked = changes.include;
		include.addEventListener('change', () => { changes.include = include.checked; update(); });
		const text = el('span', ''); text.textContent = 'Include system environment variables:';
		label.append(include, text); frame.append(bar, table);
		body.classList.add('rb-runc-env-body'); body.append(heading, frame, label, note);
		draw();
		return { focus: add, read: () => validate(changes) ? changes : undefined };
	});
}
// Tab goes round inside the dialog.
function runcTrap(dialog: HTMLElement, event: KeyboardEvent): void {
	const stops = [...dialog.querySelectorAll<HTMLElement>('button, input, textarea, [tabindex="0"]')].filter(item => !(item as HTMLButtonElement).disabled && item.tabIndex >= 0 && item.getClientRects().length);
	const edge = event.shiftKey ? stops[0] : stops.at(-1);
	if (!stops.length || dialog.ownerDocument.activeElement !== edge) return;
	event.preventDefault();
	(event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

// Add Run Options: the groups of options with their marks; it stays open while options are turned on and off, and the line at the
// bottom says what the chosen one does.
function runcOptionsPopup(host: RunConfigurationsHost, groups: [string, RuncOption[]][], anchor: { x: number; y: number },
	state: { on(option: RuncOption): boolean; live(option: RuncOption): boolean; detail(option: RuncOption): string | undefined; toggle(option: RuncOption): void; choose(option: RuncOption, value: string): void }): () => void {
	const document = host.root.ownerDocument, view = document.defaultView!, previous = document.activeElement as HTMLElement | null;
	const popup = host.element('div', 'rb-runc-options'), list = host.element('div', 'rb-runc-options-list'), about = host.element('div', 'rb-runc-options-about');
	const title = host.element('div', 'rb-runc-options-title');
	title.textContent = 'Add Run Options';
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Add Run Options'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Add Run Options'); list.tabIndex = 0;
	popup.append(title, list, about);
	let items: { option: RuncOption; row: HTMLElement }[] = [], selected = -1, closed = false, child: Promise<string | undefined> | undefined;
	const draw = () => {
		list.replaceChildren(); items = [];
		groups.forEach(([heading, options], index) => {
			if (index) list.append(host.element('div', 'rb-runc-options-line'));
			const head = host.element('div', 'rb-runc-options-heading'); head.textContent = heading; list.append(head);
			for (const option of options) {
				const row = host.element('div', 'rb-runc-options-row'), mark = host.element('span', 'rb-runc-options-mark codicon codicon-check'), label = host.element('span', 'rb-runc-options-label');
				const live = state.live(option), detail = state.detail(option);
				row.setAttribute('role', 'option'); row.setAttribute('aria-checked', String(state.on(option))); row.setAttribute('aria-disabled', String(!live));
				row.id = `rb-runc-option-${option.id}`; label.textContent = option.label; mark.style.visibility = state.on(option) ? 'visible' : 'hidden';
				row.append(mark, label);
				if (detail) { const text = host.element('span', 'rb-runc-options-detail'); text.textContent = detail; row.append(text); }
				if (option.keys) { const keys = host.element('span', 'rb-runc-options-keys'); keys.textContent = option.keys; row.append(keys); }
				if (option.choice || option.arrow) row.append(host.element('span', 'rb-runc-options-arrow codicon codicon-chevron-right'));
				const index = items.length;
				row.addEventListener('mousemove', () => { if (selected !== index) select(index); });
				row.addEventListener('click', () => { select(index); accept(); });
				items.push({ option, row }); list.append(row);
			}
		});
		select(Math.max(0, selected), false);
	};
	const select = (index: number, scroll = true) => {
		if (!items[index]) return;
		selected = index;
		items.forEach(({ row }, position) => row.setAttribute('aria-selected', String(position === index)));
		list.setAttribute('aria-activedescendant', items[index].row.id);
		about.textContent = items[index].option.about;
		if (scroll) items[index].row.scrollIntoView?.({ block: 'nearest' });
	};
	const accept = () => {
		const item = items[selected];
		if (!item || !state.live(item.option)) return;
		if (item.option.choice) {
			const box = item.row.getBoundingClientRect(), choice = item.option.choice;
			child = showStructurePopup(host, choice.rows.map(([value, label]) => ({ id: value || '-', label })), { x: popup.getBoundingClientRect().right - 2, y: box.top },
				{ label: item.option.label, selected: state.detail(item.option) ? choice.rows.find(([, label]) => label === state.detail(item.option))?.[0] || '-' : '-', submenu: true });
			void child.then(value => { child = undefined; if (value !== undefined && !closed) { state.choose(item.option, value === '-' ? '' : value); draw(); list.focus(); } });
			return;
		}
		state.toggle(item.option); draw();
	};
	const finish = (isBack = true) => {
		if (closed) return;
		closed = true;
		document.removeEventListener('pointerdown', outside, true);
		popup.remove(); if (isBack) previous?.focus?.();
	};
	const outside = (event: Event) => { const target = event.target as Element | null; if (!popup.contains(target) && !target?.closest?.('.rb-ps-popup')) finish(); };
	list.addEventListener('keydown', event => {
		const step = (from: number, by: number) => { let next = from; for (let count = 0; count < items.length; count++) { next = (next + by + items.length) % items.length; if (state.live(items[next].option)) return next; } return from; };
		if (event.key === 'ArrowDown') select(step(selected, 1));
		else if (event.key === 'ArrowUp') select(step(selected, -1));
		else if (event.key === 'Enter' || event.key === 'ArrowRight' && items[selected]?.option.choice) accept();
		else if (event.key === 'Escape' || event.key === 'Tab') finish();
		else if (event.altKey && /^[a-z]$/i.test(event.key)) {
			const found = items.findIndex(({ option }) => option.keys === `Alt+${event.key.toUpperCase()}` && state.live(option));
			if (found < 0) return;
			select(found); accept();
		} else return;
		event.preventDefault(); event.stopPropagation();
	});
	popup.addEventListener('keydown', event => event.stopPropagation());
	host.root.append(popup);
	draw();
	const size = popup.getBoundingClientRect();
	popup.style.left = `${Math.max(4, Math.min(Math.round(anchor.x), view.innerWidth - size.width - 4))}px`;
	popup.style.top = `${Math.max(4, Math.min(Math.round(anchor.y), view.innerHeight - size.height - 4))}px`;
	select(Math.max(0, items.findIndex(({ option }) => state.live(option))));
	document.addEventListener('pointerdown', outside, true);
	endWithFocus(popup, () => finish(false), () => previous?.focus?.(), place => !!place.closest('.rb-ps-popup'));
	list.focus();
	return () => finish();
}

export async function openRunConfigurationsDialog(host: RunConfigurationsHost, actions: RunConfigurationsActions, options: RunConfigurationsOptions = {}): Promise<void> {
	if (host.closeDialog) return;
	let model: RunConfigurationModel;
	try { model = await actions.execute<RunConfigurationModel>(runcCommands.open, { selectedId: options.selectedId, ...(options.newProjects ? { newProjects: true } : {}) }); }
	catch (error) { actions.fail(runcMessage(error)); return; }
	if (!model?.sessionId || !Array.isArray(model.configurations) || host.closeDialog) return;
	const session = model.sessionId;
	const call = <T>(action: string, request: object = {}) => actions.execute<T>(runcCommands.action, { sessionId: session, action, ...request });
	const document = host.root.ownerDocument, view = document.defaultView!, previous = document.activeElement as HTMLElement | null;
	const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
		const item = host.element(tag, className);
		if (text) item.textContent = text;
		return item;
	};
	const icon = (name: string, className = '') => { const item = el('span', `codicon codicon-${name}${className ? ` ${className}` : ''}`); item.setAttribute('aria-hidden', 'true'); return item; };
	const tool = (label: string, name: string, run: () => void, keys = '') => {
		const button = el('button', 'rb-ps-tool');
		button.type = 'button'; button.title = keys ? `${label} (${keys})` : label; button.setAttribute('aria-label', label);
		button.append(icon(name)); button.addEventListener('click', run);
		return button;
	};
	const button = (text: string, run: () => void, className = '') => { const item = el('button', `rb-ps-button${className ? ` ${className}` : ''}`, text); item.type = 'button'; item.addEventListener('click', run); return item; };
	const link = (text: string, run: () => void, className = '') => { const item = el('button', `rb-runc-link${className ? ` ${className}` : ''}`, text); item.type = 'button'; item.addEventListener('click', run); return item; };
	const below = (element: HTMLElement) => { const box = element.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2, width: box.width, above: box.top - 2 }; };
	const popup = (rows: StructureRow[], anchor: { x: number; y: number; width?: number; above?: number }, label: string, selected?: string, title?: string) =>
		showStructurePopup(host, rows, anchor, { label, selected, title });

	let templates: Record<string, RunConfigurationValues> = structuredClone(model.templates ?? {});
	let drafts = model.configurations.map(row => runcDraft(row));
	// Modify Run Configuration… of a test class without a configuration: a new one from the template of its kind, made only by OK.
	const asked = options.create, creating = asked && typeof asked.name === 'string' && asked.name.trim() && asked.name.length <= 200 && Object.hasOwn(templates, asked.type) && asked.values && typeof asked.values === 'object'
		? runcDraft({ id: '', type: asked.type, name: asked.name, values: { ...structuredClone(templates[asked.type]), ...structuredClone(asked.values) } }, 'new:create') : undefined;
	if (creating) { creating.changed = true; drafts.push(creating); }
	let removed: string[] = [], orderChanged = false, problems: Record<string, string> = {}, failure = '', busy = false, closed = false, made = 0;
	let selected = '', checkTimer: number | undefined, closeOptions: (() => void) | undefined;
	// The row chosen in each list of a form and the tab of each older form, by configuration; the Alt shortcuts of the form in front.
	const picks = new Map<string, number>(), tabState = new Map<string, string>();
	// The kinds of the mode. The configurations of the other mode are not here, as two products have it.
	const addKinds = options.database ? runcDatabaseKinds : runcKinds, treeKinds = runcKindsFor(options.database === true, drafts.map(draft => draft.type));
	let others = model.others ?? [];
	// The data sources a Database Script may run on, read once when such a form is shown first.
	let sources: RuncSource[] | undefined, sourcesRead: Promise<void> | undefined;
	let shortcut: ((letter: string) => boolean) | undefined;
	// Folders by kind in the order they stand; a new one stands first. One without configurations is not kept.
	const folders = new Map<string, string[]>();
	for (const draft of drafts) if (draft.folder && !folders.get(draft.type)?.includes(draft.folder)) folders.set(draft.type, [...folders.get(draft.type) ?? [], draft.folder]);
	const opened = new Set<string>(), collapsed = new Set<string>();
	const folderKey = (type: string, name: string) => `folder:${type}\u0000${name}`;

	// "Show this page" opens the form of the configuration alone, without the tree, before it runs.
	// Modify Run Configuration… names the configuration in the title, as IntelliJ IDEA and DataGrip 2026.3 do (docs/desktop-03500-run-current-sql-file.md).
	const alone = options.run === true || options.edit === true || options.modify === true || !!creating, named = options.modify === true && !options.run && model.configurations.find(row => row.id === options.selectedId)?.name;
	const title = creating ? `Create Run Configuration: '${creating.name}'` : named ? `Edit Run Configuration: '${named}'` : alone ? 'Edit Configuration' : 'Run/Debug Configurations';
	const backdrop = el('div', 'rb-dialog-backdrop rb-runc-backdrop'), dialog = el('div', alone ? 'rb-ps-dialog rb-runc rb-runc-edit' : 'rb-ps-dialog rb-runc');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', title);
	const body = el('div', 'rb-runc-body'), left = el('div', 'rb-runc-left'), tools = el('div', 'rb-runc-tools'), tree = el('div', 'rb-runc-tree'), page = el('div', 'rb-runc-page');
	const problemLine = el('div', 'rb-runc-problem'), footer = el('div', 'rb-ps-footer rb-runc-footer');
	tree.tabIndex = 0; tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Run configurations'); tools.setAttribute('role', 'toolbar');
	problemLine.setAttribute('role', 'alert');
	const templatesLink = link('Edit configuration templates…', () => { void openTemplates(); }, 'rb-runc-templates-link');
	const right = el('div', 'rb-runc-right');
	left.append(tools, tree, templatesLink); right.append(page, problemLine); body.append(left, el('div', 'rb-runc-splitter'), right);
	dialog.append(el('div', 'rb-ps-title rb-runc-title', title), body, footer); backdrop.append(dialog);

	interface RuncNode { kind: 'group' | 'folder' | 'row'; type: string; folder: string; draft?: RuncDraft; level: number; key: string }
	const foldersOf = (type: string) => [...folders.get(type) ?? [], ...drafts.filter(draft => draft.type === type && draft.folder).map(draft => draft.folder)].filter((name, index, all) => all.indexOf(name) === index);
	const nodes = (): RuncNode[] => {
		const out: RuncNode[] = [];
		for (const kind of treeKinds) {
			const rows = drafts.filter(draft => draft.type === kind.id), names = foldersOf(kind.id);
			if (!rows.length && !names.length) continue;
			const group = `group:${kind.id}`;
			out.push({ kind: 'group', type: kind.id, folder: '', level: 0, key: group });
			if (!opened.has(group)) continue;
			for (const name of names) {
				const key = folderKey(kind.id, name);
				out.push({ kind: 'folder', type: kind.id, folder: name, level: 1, key });
				if (opened.has(key)) for (const draft of rows.filter(row => row.folder === name)) out.push({ kind: 'row', type: kind.id, folder: name, draft, level: 2, key: draft.key });
			}
			for (const draft of rows.filter(row => !row.folder)) out.push({ kind: 'row', type: kind.id, folder: '', draft, level: 1, key: draft.key });
		}
		return out;
	};
	const current = () => nodes().find(node => node.key === selected);
	const currentDraft = () => drafts.find(draft => draft.key === selected);
	const nameOf = (id: string) => { const draft = drafts.find(item => item.key === id || item.id === id) ?? others.find(item => item.id === id); return draft ? `${runcLabel(draft.type)} '${draft.name}'` : id; };
	const dirty = () => removed.length > 0 || orderChanged || drafts.some(draft => draft.changed);
	const order = () => treeKinds.flatMap(kind => { const rows = drafts.filter(draft => draft.type === kind.id); return [...foldersOf(kind.id).flatMap(name => rows.filter(row => row.folder === name)), ...rows.filter(row => !row.folder)]; }).map(draft => draft.key);
	const open = (draft: RuncDraft) => { opened.add(`group:${draft.type}`); if (draft.folder) opened.add(folderKey(draft.type, draft.folder)); };

	// Every draft is checked by the Java extension a moment after a change.
	const check = () => {
		if (checkTimer !== undefined) view.clearTimeout(checkTimer);
		checkTimer = view.setTimeout(() => {
			checkTimer = undefined;
			void call<Record<string, string>>('check', { rows: drafts.map(draft => ({ key: draft.key, type: draft.type, name: draft.name, values: draft.values })) }).then(found => {
				if (closed) return;
				problems = found ?? {}; renderTree(); markFields(); renderProblem();
			}, () => undefined);
		}, 150);
	};

	// The tree: kinds in bold, their folders and configurations; a temporary configuration is dimmed and one that cannot run has a red mark.
	const renderTree = () => {
		const list = nodes();
		tree.replaceChildren();
		list.forEach((node, index) => {
			const item = el('div', `rb-runc-node rb-runc-level-${node.level}${node.kind === 'group' ? ' rb-runc-group' : ''}${node.draft?.temporary ? ' rb-runc-temporary' : ''}`);
			item.id = `rb-runc-node-${index}`; item.setAttribute('role', 'treeitem'); item.setAttribute('aria-level', String(node.level + 1)); item.setAttribute('aria-selected', String(node.key === selected));
			if (node.kind !== 'row') {
				const twisty = icon(opened.has(node.key) ? 'chevron-down' : 'chevron-right', 'rb-runc-twisty');
				twisty.addEventListener('mousedown', event => { event.stopPropagation(); event.preventDefault(); toggle(node.key); });
				item.setAttribute('aria-expanded', String(opened.has(node.key))); item.append(twisty);
			} else item.append(el('span', 'rb-runc-twisty'));
			const glyph = icon(node.kind === 'folder' ? 'folder' : runcKindOf(node.type)?.icon ?? 'gear', 'rb-runc-node-icon');
			if (node.draft && problems[node.draft.key]) glyph.append(icon('close', 'rb-runc-bad'));
			item.append(glyph, el('span', 'rb-runc-node-text', node.kind === 'group' ? runcLabel(node.type) : node.kind === 'folder' ? node.folder : node.draft!.name));
			item.addEventListener('mousedown', event => { if (event.button === 0) { select(node.key); tree.focus(); } });
			item.addEventListener('dblclick', () => { if (node.kind !== 'row') toggle(node.key); });
			tree.append(item);
			if (node.key === selected) { tree.setAttribute('aria-activedescendant', item.id); item.scrollIntoView?.({ block: 'nearest' }); }
		});
	};
	const toggle = (key: string) => { if (opened.has(key)) opened.delete(key); else opened.add(key); if (!nodes().some(node => node.key === selected)) selected = key; render(); };
	const select = (key: string) => { if (selected === key) return; closeOptions?.(); selected = key; render(); };
	tree.addEventListener('keydown', event => {
		const list = nodes(), index = list.findIndex(node => node.key === selected), node = list[index];
		const go = (to: number) => { const next = list[Math.max(0, Math.min(list.length - 1, to))]; if (next) select(next.key); };
		if (event.key === 'ArrowDown') go(index + 1);
		else if (event.key === 'ArrowUp') go(index - 1);
		else if (event.key === 'Home') go(0);
		else if (event.key === 'End') go(list.length - 1);
		else if (event.key === 'ArrowRight' && node && node.kind !== 'row') { if (opened.has(node.key)) go(index + 1); else toggle(node.key); }
		else if (event.key === 'ArrowLeft' && node) {
			if (node.kind !== 'row' && opened.has(node.key)) toggle(node.key);
			else { const parent = list.slice(0, index).reverse().find(item => item.level < node.level); if (parent) select(parent.key); }
		} else if (event.key === 'Delete' && !event.altKey && !event.ctrlKey) remove();
		else if (event.key === 'Enter' && node && node.kind !== 'row') toggle(node.key);
		else return;
		event.preventDefault(); event.stopPropagation();
	});

	// The toolbar over the tree. Save Configuration stands between Copy and the folder while a temporary configuration is chosen.
	const add = (anchor: { x: number; y: number }) => {
		void popup(addKinds.map(kind => ({ id: kind.id, label: kind.label, icon: kind.icon, disabled: !kind.live && !kind.rows, rows: kind.rows?.map(row => ({ id: row.id, label: row.label, icon: row.icon, disabled: true })) })),
			anchor, 'Add New Configuration', addKinds.some(kind => kind.id === currentDraft()?.type) ? currentDraft()?.type : undefined, 'Add New Configuration').then(type => { if (type && runcKindOf(type)?.live) create(type); });
	};
	const create = (type: string) => {
		const node = current(), folder = node && node.type === type ? node.folder : '', values = structuredClone(templates[type] ?? {});
		const draft = runcDraft({ id: '', type, name: runcUniqueName(type === 'npm' ? 'run' : 'Unnamed', drafts.filter(item => item.type === type).map(item => item.name)), folder, values }, `new:${++made}`);
		draft.changed = true;
		drafts.push(draft);
		opened.clear(); open(draft); selected = draft.key;
		render(); check(); tree.focus();
	};
	const remove = () => {
		const node = current();
		if (!node || node.kind === 'group') return;
		const list = nodes(), index = list.findIndex(item => item.key === node.key);
		if (node.kind === 'folder') {
			for (const draft of drafts) if (draft.type === node.type && draft.folder === node.folder) { draft.folder = ''; draft.changed = true; }
			folders.set(node.type, (folders.get(node.type) ?? []).filter(name => name !== node.folder));
		} else {
			if (node.draft!.id) removed.push(node.draft!.id);
			drafts = drafts.filter(draft => draft !== node.draft);
		}
		const rest = nodes();
		selected = (rest[Math.min(index, rest.length - 1)] ?? rest.at(-1))?.key ?? '';
		if (rest.length && !rest.some(item => item.key === selected)) selected = rest[0].key;
		render(); check();
	};
	const copy = () => {
		const draft = currentDraft();
		if (!draft) return;
		const twin = runcDraft({ id: '', type: draft.type, name: runcUniqueName(draft.name, drafts.filter(item => item.type === draft.type).map(item => item.name)), folder: draft.folder, values: draft.values }, `new:${++made}`);
		twin.changed = true; twin.shown = new Set(draft.shown); twin.before = draft.before; twin.chips = [...draft.chips];
		drafts.splice(drafts.indexOf(draft) + 1, 0, twin);
		selected = twin.key; render(); check();
	};
	const save = () => { const draft = currentDraft(); if (!draft?.temporary) return; draft.temporary = false; draft.changed = true; render(); };
	const newFolder = () => {
		const node = current();
		if (!node) return;
		const name = runcUniqueName('New Folder', foldersOf(node.type));
		folders.set(node.type, [name, ...folders.get(node.type) ?? []]);
		if (node.draft) { node.draft.folder = name; node.draft.changed = true; }
		opened.add(`group:${node.type}`); opened.add(folderKey(node.type, name));
		selected = folderKey(node.type, name); render();
		page.querySelector<HTMLInputElement>('.rb-runc-folder-name input')?.focus();
	};
	const sort = () => {
		const node = current();
		if (!node || node.kind === 'row') return;
		const inside = drafts.filter(draft => draft.type === node.type && (node.kind === 'group' || draft.folder === node.folder));
		const sorted = [...inside].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
		let next = 0;
		drafts = drafts.map(draft => inside.includes(draft) ? sorted[next++] : draft);
		orderChanged = true; render();
	};
	const addButton = tool('Add New Configuration', 'add', () => add(below(addButton)), 'Alt+Insert'), removeButton = tool('Remove Configuration', 'remove', remove, 'Delete');
	const copyButton = tool('Copy Configuration', 'copy', copy, 'Ctrl+D'), saveButton = tool('Save Configuration', 'save', save), folderButton = tool('Move into New Folder / Create New Folder', 'new-folder', newFolder);
	const sortButton = tool('Sort Configurations', 'sort-precedence', sort);
	const renderTools = () => {
		const node = current();
		removeButton.disabled = !node || node.kind === 'group'; copyButton.disabled = node?.kind !== 'row'; folderButton.disabled = !node; sortButton.disabled = !node || node.kind === 'row';
		tools.replaceChildren(addButton, removeButton, copyButton, ...node?.draft?.temporary ? [saveButton] : [], folderButton, sortButton);
	};

	// The right side: a kind, a folder, or the form of a configuration.
	const renderPage = () => {
		const active = document.activeElement as HTMLElement | null, label = active && page.contains(active) ? active.getAttribute('aria-label') : null;
		page.replaceChildren();
		const node = current();
		if (!node || node.kind === 'group') {
			const empty = el('div', 'rb-runc-empty');
			empty.append(link('Add new run configuration…', () => add(below(empty.firstElementChild as HTMLElement))), el('div', 'rb-runc-empty-text', 'or select run configuration to edit'));
			page.append(empty);
		} else if (node.kind === 'folder') {
			const field = el('label', 'rb-runc-folder-name'), input = el('input', 'rb-ps-input');
			input.type = 'text'; input.value = node.folder; input.setAttribute('aria-label', 'Folder name'); input.spellcheck = false;
			input.addEventListener('change', () => renameFolder(node.type, node.folder, input.value.trim()));
			field.append(el('span', 'rb-runc-label', 'Folder name:'), input);
			page.append(field, el('div', 'rb-runc-note', 'A folder without configurations is not kept.'));
		} else page.append(form(node.draft!, false, renderPage));
		if (label) [...page.querySelectorAll<HTMLElement>('[aria-label]')].find(item => item.getAttribute('aria-label') === label)?.focus();
		markFields();
	};
	const renameFolder = (type: string, from: string, to: string) => {
		if (!to || to === from || foldersOf(type).includes(to)) { renderPage(); return; }
		for (const draft of drafts) if (draft.type === type && draft.folder === from) { draft.folder = to; draft.changed = true; }
		folders.set(type, (folders.get(type) ?? []).map(name => name === from ? to : name));
		if (opened.delete(folderKey(type, from))) opened.add(folderKey(type, to));
		selected = folderKey(type, to); render();
	};

	// The form of one configuration, or of a template when `template` is set.
	const form = (draft: RuncDraft, template: boolean, redraw: () => void): HTMLElement => {
		const box = el('div', `rb-runc-form${runcNewForm.has(draft.type) ? ' rb-runc-new' : ' rb-runc-old'}`);
		box.dataset.type = draft.type;
		const values = draft.values, text = (key: string) => runcText(values[key]);
		// A change of a value; `layout` draws the form again for one that adds or takes away a part.
		const changed = (_draft: RuncDraft, layout = false) => {
			draft.changed = true;
			if (layout) redraw();
			if (!template) { renderFooter(); check(); }
		};
		const set = (key: string, value: unknown, layout = false) => { values[key] = value; changed(draft, layout); };
		const pick = (list: string, length: number) => Math.min(length - 1, picks.get(`${draft.key}:${list}`) ?? 0);
		const choosePick = (list: string, index: number) => { picks.set(`${draft.key}:${list}`, index); redraw(); };
		const fieldBox = (label: string, input: HTMLInputElement | HTMLTextAreaElement, icons: [string, string, (input: HTMLInputElement | HTMLTextAreaElement) => void][], key = '') => {
			const field = el('div', 'rb-runc-field');
			field.dataset.hint = label; if (key) field.dataset.key = key;
			field.append(input);
			if (icons.length) {
				const end = el('span', 'rb-runc-field-icons');
				for (const [name, title, run] of icons) { const item = tool(title, name, () => run(input)); item.classList.add('rb-runc-field-icon'); end.append(item); }
				field.append(end); field.style.setProperty('--rb-runc-icons', String(icons.length));
			}
			return field;
		};
		const textInput = (label: string, value: string, change: (value: string) => void, placeholder = '') => {
			const input = el('input', 'rb-ps-input rb-runc-input');
			input.type = 'text'; input.value = value; input.spellcheck = false; input.setAttribute('aria-label', label);
			if (placeholder) input.placeholder = placeholder;
			input.addEventListener('input', () => change(input.value));
			return input;
		};
		type Icon = [string, string, (input: HTMLInputElement | HTMLTextAreaElement) => void];
		const insert = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
			const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
			input.value = `${input.value.slice(0, start)}${value}${input.value.slice(end)}`;
			input.dispatchEvent(new view.Event('input')); input.focus();
		};
		const replace = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => { input.value = value; input.dispatchEvent(new view.Event('input')); input.focus(); };
		const macrosIcon = (old = !runcNewForm.has(draft.type)): Icon => [old ? 'add' : 'list-flat', 'Insert Macros', input => { void macros(draft).then(value => { if (value) insert(input, value); }); }];
		const expandIcon: Icon = ['screen-full', 'Expand', input => expand(input)];
		const folderIcon = (title: string): Icon => ['folder', 'Browse…', input => { void actions.pick({ title, folder: true, path: input.value }).then(value => { if (value) replace(input, value); }); }];
		const fileIcon = (title: string): Icon => ['folder', 'Browse…', input => { void actions.pick({ title, path: input.value }).then(value => { if (value) replace(input, value); }); }];
		const plain = (label: string, key: string, icons: Icon[] = [], placeholder = '') => fieldBox(label, textInput(label, text(key), value => set(key, value), placeholder), icons, key);
		const labeled = (label: string, control: HTMLElement, note = '') => {
			const row = el('div', 'rb-runc-row');
			row.append(el('span', 'rb-runc-label', label), control);
			if (note) row.append(el('span', 'rb-runc-hint', note));
			return row;
		};
		const combo = (label: string, shown: { text: string; detail?: string; icon?: string }, rows: () => StructureRow[] | Promise<StructureRow[]>, choose: (id: string) => void, enabled = true, key = '') => {
			const item = el('button', 'rb-ps-combo rb-runc-combo');
			item.type = 'button'; item.setAttribute('role', 'combobox'); item.setAttribute('aria-label', label); item.setAttribute('aria-haspopup', 'listbox'); item.disabled = !enabled;
			if (key) item.dataset.key = key;
			if (shown.icon) item.append(icon(shown.icon));
			item.append(el('span', 'rb-runc-combo-text', shown.text));
			if (shown.detail) item.append(el('span', 'rb-ps-dim', ` - ${shown.detail}`));
			item.append(icon('chevron-down'));
			const show = () => { void Promise.resolve(rows()).then(list => popup(list, below(item), label, list.find(row => row.label === shown.text)?.id)).then(id => { if (id !== undefined) choose(id); }); };
			item.addEventListener('click', show);
			item.addEventListener('keydown', event => { if (event.key === 'ArrowDown' && event.altKey || event.key === 'F4') { event.preventDefault(); event.stopPropagation(); show(); } });
			return item;
		};
		const tick = (label: string, on: boolean, change?: (on: boolean) => void, type: 'checkbox' | 'radio' = 'checkbox', name = '') => {
			const row = el('label', 'rb-ps-check rb-runc-check'), input = el('input', 'rb-ps-check-input');
			input.type = type; input.checked = on; input.disabled = !change; if (name) input.name = name;
			if (change) input.addEventListener('change', () => change(input.checked));
			row.append(input, el('span', '', label));
			return row;
		};
		const hint = (value: string) => el('div', 'rb-runc-hint', value);
		const project = () => model.projects.find(item => item.uri === values.projectUri);
		const jdkOf = (path: string) => model.jdks.find(item => item.path.toLowerCase() === path.toLowerCase());
		const jre = (label = 'JRE', fallback = 'module not specified') => {
			const own = text('jre'), found = own ? jdkOf(own) : undefined, module = project();
			const shown = own ? { text: found ? found.name : own, detail: found?.version } : module ? { text: module.jdk ? jdkOf(module.jdk)?.name ?? module.jdk : 'Project SDK', detail: `SDK of '${module.name}' module` } : { text: fallback };
			return combo(label, shown, () => [{ id: '', label: module ? `SDK of '${module.name}' module` : fallback }, ...model.jdks.map((jdk, index) => ({ id: String(index), label: jdk.name, detail: jdk.version, icon: 'folder-library', separator: index === 0 })),
				{ id: 'other', label: 'Select alternative JRE…', separator: true }],
			id => { if (id === 'other') void actions.pick({ title: 'Select alternative JRE', folder: true, path: own }).then(path => { if (path) set('jre', path, true); }); else set('jre', id ? model.jdks[Number(id)].path : '', true); });
		};
		const module = (label = 'Use classpath of module', empty = '<no module>', key = 'module') => {
			const found = project();
			return combo(label, { text: found ? (runcNewForm.has(draft.type) ? `-cp ${found.name}` : found.name) : empty }, () => [...model.projects.filter(item => !item.buildOnly).map(item => ({ id: item.uri, label: runcNewForm.has(draft.type) ? `-cp ${item.name}` : item.name, icon: 'folder' })),
				{ id: '', label: empty, separator: model.projects.length > 0 }],
			id => { const chosen = model.projects.find(item => item.uri === id); values.projectUri = chosen?.uri ?? ''; values.module = chosen?.name ?? ''; if ('projectName' in values) values.projectName = chosen?.name ?? ''; changed(draft, true); }, true, key);
		};
		const envField = (label = 'Environment variables', placeholder = 'Environment variables or .env files', withFiles = true) => {
			const input = textInput(label, runcEnvText(runcMap(values.env), runcList<string>(values.envFiles)), value => { const parsed = runcEnvParse(value); values.env = parsed.env; values.envFiles = withFiles ? parsed.envFiles : []; changed(draft); }, placeholder);
			const show = () => { input.value = runcEnvText(runcMap(values.env), runcList<string>(values.envFiles)); changed(draft); };
			const files: Icon = ['folder', 'Browse…', () => { void actions.pick({ title: 'Select .env file' }).then(file => { if (file) { values.envFiles = [...runcList<string>(values.envFiles), file]; show(); } }); }];
			const table: Icon = ['list-flat', 'Edit Environment Variables', () => { void editEnvironment(draft).then(answer => { if (answer) { values.env = answer.env; values.parentEnv = answer.parentEnv; show(); } }); }];
			return fieldBox(label, input, withFiles ? [files, table] : [table], 'env');
		};
		const envHint = () => hint('Put ; between variables: NAME=value; OTHER=value');
		const altHint = () => hint('Hold Alt to see the name of each field');
		const steps = () => runcSteps(draft);
		const setSteps = (list: RunConfigurationStep[], layout = true) => set('steps', list, layout);

		// Name, Allow multiple instances in the older forms, and Store as project file with the place of its file behind the gear.
		if (!template) {
			const top = el('div', 'rb-runc-top'), name = textInput('Name', draft.name, value => { draft.name = value; changed(draft); renderTree(); });
			name.classList.add('rb-runc-name');
			top.append(el('span', 'rb-runc-label', 'Name:'), name, el('span', 'rb-runc-gap'));
			if (!runcNewForm.has(draft.type) && draft.type !== 'compound') top.append(tick('Allow multiple instances', values.allowMultiple === true, on => set('allowMultiple', on)));
			const gear = tool('Store configuration file in', 'gear', () => storePlace(draft, gear));
			gear.disabled = !draft.store;
			top.append(tick('Store as project file', draft.store, on => { draft.store = on; gear.disabled = !on; changed(draft); }), gear);
			box.append(top, el('div', 'rb-runc-rule'));
		}

		// The newer forms: Before launch, Modify options and the chips.
		const options = runcOptionGroups(draft.type);
		const optionOn = (option: RuncOption) => option.row ? draft.shown.has(option.row) : option.flag ? values[option.flag] === true : option.build ? !steps().some(step => runcBuildKinds.has(step.kind))
			: option.before ? draft.before || steps().some(step => step.kind !== 'build') : option.choice ? Boolean(values[option.choice.key]) : option.mark === true;
		const optionLive = (option: RuncOption) => Boolean(option.row || option.flag || option.choice || option.build || option.before);
		const optionDetail = (option: RuncOption) => option.choice ? option.choice.rows.find(([value]) => value === text(option.choice!.key))?.[1] ?? option.choice.rows[0][1] : option.detail;
		const toggleOption = (option: RuncOption) => {
			if (!optionLive(option)) return;
			const on = optionOn(option);
			if (option.row) { if (on) { draft.shown.delete(option.row); Object.assign(values, structuredClone(runcReset[option.row] ?? {})); } else { draft.shown.add(option.row); if (option.row === 'redirect') values.redirect = true; if (option.row === 'saveOutput') values.saveOutput = true; if (option.row === 'classpath') values.changeClasspath = true; } }
			else if (option.flag) values[option.flag] = !on;
			else if (option.build) values.steps = on ? [{ kind: 'build' }, ...steps()] : steps().filter(step => !runcBuildKinds.has(step.kind));
			else if (option.before) { draft.before = !on; if (on) values.steps = steps().filter(step => runcBuildKinds.has(step.kind)); }
			if (option.flag || option.choice) draft.chips = on ? draft.chips.filter(id => id !== option.id) : [...draft.chips.filter(id => id !== option.id), option.id];
			changed(draft, true);
		};
		const chooseOption = (option: RuncOption, value: string) => { values[option.choice!.key] = value; draft.chips = value ? [...draft.chips.filter(id => id !== option.id), option.id] : draft.chips.filter(id => id !== option.id); changed(draft, true); };
		// The Alt shortcuts of Add Run Options turn their option on and off from the form too.
		if (!template) shortcut = letter => {
			const option = options.flatMap(([, rows]) => rows).find(item => item.keys === `Alt+${letter}` && optionLive(item) && !item.choice);
			if (!option) return false;
			toggleOption(option);
			return true;
		};
		const modify = (groups: [string, RuncOption[]][], anchor: HTMLElement) => {
			closeOptions?.();
			const box = anchor.getBoundingClientRect();
			closeOptions = runcOptionsPopup(host, groups, { x: box.left, y: box.bottom + 2 }, { on: optionOn, live: optionLive, detail: optionDetail, toggle: toggleOption, choose: chooseOption });
		};
		const modifyLink = (title: string, groups: [string, RuncOption[]][], keys = '') => {
			const part = el('span', 'rb-runc-modify'), open = link(title, () => modify(groups, open), 'rb-runc-modify-link');
			open.append(icon('chevron-down')); open.setAttribute('aria-label', title); part.append(open);
			if (keys) part.append(el('span', 'rb-runc-keys', keys));
			return part;
		};
		const head = (title: string) => { const row = el('div', 'rb-runc-head'); if (title) row.append(el('span', 'rb-runc-head-title', title)); row.append(modifyLink('Modify options', options, 'Alt+M')); return row; };
		const chips = () => {
			const row = el('div', 'rb-runc-chips'), all = runcOptionsOf(draft.type), on = all.filter(option => option.chip || option.flag && values[option.flag] === true || option.choice && values[option.choice.key]);
			const sorted = [...draft.chips.map(id => on.find(option => option.id === id)).filter((option): option is RuncOption => Boolean(option)), ...on.filter(option => !draft.chips.includes(option.id))];
			for (const option of sorted) {
				const chip = el('span', 'rb-runc-chip');
				chip.append(el('span', 'rb-runc-chip-text', option.choice || option.arrow ? `${option.label}:` : option.label));
				if (option.choice || option.arrow) {
					const value = link(optionDetail(option) ?? '', () => { void popup(option.choice!.rows.map(([id, label]) => ({ id: id || '-', label })), below(value), option.label).then(id => { if (id !== undefined) chooseOption(option, id === '-' ? '' : id); }); }, 'rb-runc-chip-value');
					value.append(icon('chevron-down')); value.disabled = !option.choice; chip.append(value);
				}
				const shut = el('button', 'rb-runc-chip-remove codicon codicon-close');
				shut.type = 'button'; shut.setAttribute('aria-label', `Remove option ${option.label}`); shut.title = 'Remove option'; shut.disabled = !optionLive(option);
				shut.addEventListener('click', () => { if (option.choice) chooseOption(option, ''); else toggleOption(option); });
				chip.append(shut); row.append(chip);
			}
			return row;
		};
		// Before launch: chips in the newer forms, a list with its own toolbar in the older ones.
		const addStep = (anchor: { x: number; y: number }, index = steps().length) => {
			const rows: StructureRow[] = (draft.type === 'database-script' ? [['configuration', 'Run Another Configuration', 'play'], ['browser', 'Launch Web Browser', 'globe'], ['external', 'Run External tool', 'tools', !actions.tools],
				['disconnect', 'Disconnect Data Source', 'debug-disconnect', true]] : [['configuration', 'Run Another Configuration', 'play'], ['browser', 'Launch Web Browser', 'globe'], ['external', 'Run External tool', 'tools', !actions.tools], ['grunt', 'Run Grunt task', 'symbol-event', true],
				['gulp', 'Run gulp task', 'symbol-event', true], ['npm', 'Run npm script', 'package'], ['typescript', 'Compile TypeScript', 'symbol-namespace', true], ['build', 'Build', 'tools'], ['buildProject', 'Build Project', 'tools'],
				['buildNoCheck', 'Build, no error check', 'tools'], ['artifact', 'Build Artifacts', 'package', true], ['maven', 'Run Maven Goal', 'symbol-namespace'], ['gradle', 'Run Gradle task', 'tools']])
				.map(([id, label, glyph, off]) => ({ id: id as string, label: label as string, icon: glyph as string, disabled: off === true }));
			void popup(rows, anchor, 'Add New Task', undefined, 'Add New Task').then(async kind => {
				if (!kind) return;
				const step = runcBuildKinds.has(kind) ? { kind } : await editStep(draft, { kind });
				if (step) { const list = [...steps()]; list.splice(index, 0, step); draft.before = true; setSteps(list); }
			});
		};
		const changeStep = (index: number) => {
			const step = steps()[index];
			if (!step || runcBuildKinds.has(step.kind)) return;
			void editStep(draft, step).then(next => { if (next) setSteps(steps().map((item, at) => at === index ? next : item)); });
		};
		const beforeChips = () => {
			const row = el('div', 'rb-runc-before');
			row.append(el('span', 'rb-runc-label', 'Before launch:'));
			steps().forEach((step, index) => {
				const chip = el('span', 'rb-runc-chip rb-runc-step');
				chip.append(icon(runcStepIcon(step.kind)), el('span', 'rb-runc-chip-text', `${index + 1}. ${runcStepLabel(step, nameOf, actions.tools?.name)}`));
				chip.addEventListener('dblclick', () => changeStep(index));
				const shut = el('button', 'rb-runc-chip-remove codicon codicon-close');
				shut.type = 'button'; shut.setAttribute('aria-label', `Remove task ${index + 1}`);
				shut.addEventListener('click', () => setSteps(steps().filter((_, at) => at !== index)));
				chip.append(shut); row.append(chip);
			});
			const plus = tool('Add', 'add', () => addStep(below(plus)));
			row.append(plus);
			return row;
		};
		const beforeList = () => {
			const section = el('div', 'rb-runc-before-section'), headRow = el('div', 'rb-runc-section-head'), shut = collapsed.has('before');
			const twisty = link('Before launch', () => { if (shut) collapsed.delete('before'); else collapsed.add('before'); redraw(); }, 'rb-runc-section-title');
			twisty.prepend(icon(shut ? 'chevron-right' : 'chevron-down')); twisty.setAttribute('aria-expanded', String(!shut));
			headRow.append(twisty, el('span', 'rb-runc-section-line')); section.append(headRow);
			if (!shut) {
				const frame = el('div', 'rb-runc-list'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows');
				const chosen = pick('step', steps().length);
				list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Before launch');
				const move = (by: number) => { const list = [...steps()], to = chosen + by; if (to < 0 || to >= list.length) return; [list[chosen], list[to]] = [list[to], list[chosen]]; picks.set(`${draft.key}:step`, to); setSteps(list); };
				const plus = tool('Add', 'add', () => addStep(below(plus))), minus = tool('Remove', 'remove', () => { setSteps(steps().filter((_, at) => at !== chosen)); });
				const edit = tool('Edit', 'edit', () => changeStep(chosen)), up = tool('Move Up', 'arrow-up', () => move(-1)), down = tool('Move Down', 'arrow-down', () => move(1));
				minus.disabled = chosen < 0; edit.disabled = chosen < 0 || runcBuildKinds.has(steps()[chosen]?.kind ?? 'build'); up.disabled = chosen <= 0; down.disabled = chosen < 0 || chosen >= steps().length - 1;
				bar.append(plus, minus, edit, up, down);
				if (!steps().length) list.append(el('div', 'rb-runc-list-empty', 'Nothing is done before the start'));
				steps().forEach((step, index) => {
					const item = el('div', 'rb-runc-list-row');
					item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen));
					item.append(icon(runcStepIcon(step.kind)), el('span', '', runcStepLabel(step, nameOf, actions.tools?.name)));
					item.addEventListener('mousedown', () => choosePick('step', index));
					item.addEventListener('dblclick', () => changeStep(index));
					list.append(item);
				});
				frame.append(bar, list); section.append(frame);
			}
			const flags = el('div', 'rb-runc-flags');
			flags.append(tick('Show this page', values.showSettings === true, on => set('showSettings', on)), tick('Activate tool window', values.activate !== false, on => set('activate', on)),
				tick('Focus tool window', values.focus === true, on => set('focus', on)));
			section.append(flags);
			return section;
		};
		const classpathList = () => {
			const frame = el('div', 'rb-runc-list rb-runc-classpath'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows'), entries = runcList<{ path: string; exclude?: boolean }>(values.classpath);
			const chosen = pick('entry', entries.length);
			list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Modify classpath');
			const store = (next: { path: string; exclude?: boolean }[]) => set('classpath', next, true);
			const plus = tool('Add', 'add', () => { void popup([{ id: 'include', label: 'Include', icon: 'add' }, { id: 'exclude', label: 'Exclude', icon: 'remove' }], below(plus), 'Add').then(kind => {
				if (kind) void actions.pick({ title: kind === 'include' ? 'Include in the class path' : 'Leave out of the class path' }).then(path => { if (path) { picks.set(`${draft.key}:entry`, entries.length); store([...entries, { path, ...(kind === 'exclude' && { exclude: true }) }]); } });
			}); });
			const minus = tool('Remove', 'remove', () => store(entries.filter((_, at) => at !== chosen)));
			const move = (by: number) => { const next = [...entries], to = chosen + by; if (to < 0 || to >= next.length) return; [next[chosen], next[to]] = [next[to], next[chosen]]; picks.set(`${draft.key}:entry`, to); store(next); };
			const up = tool('Move Up', 'arrow-up', () => move(-1)), down = tool('Move Down', 'arrow-down', () => move(1));
			minus.disabled = chosen < 0; up.disabled = chosen <= 0; down.disabled = chosen < 0 || chosen >= entries.length - 1;
			bar.append(plus, minus, up, down);
			if (!entries.length) list.append(el('div', 'rb-runc-list-empty', 'Nothing to show'));
			entries.forEach((entry, index) => {
				const item = el('div', 'rb-runc-list-row');
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen));
				item.append(icon(entry.exclude ? 'remove' : 'add'), el('span', '', entry.path));
				item.addEventListener('mousedown', () => choosePick('entry', index));
				list.append(item);
			});
			frame.append(bar, list);
			return labeled('Modify classpath:', frame);
		};
		// The classes and packages whose coverage is measured or left out, each with a check box.
		const coverageTable = (key: 'coverageInclude' | 'coverageExclude') => {
			const label = key === 'coverageInclude' ? 'Packages and classes to include in coverage data' : 'Packages and classes to exclude from coverage data', part = el('div', 'rb-runc-coverage'), title = el('div', 'rb-runc-section-head');
			const frame = el('div', 'rb-runc-list'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows'), rows = runcList<{ name: string; enabled?: boolean }>(values[key]), chosen = pick(key, rows.length);
			title.append(el('span', '', label), el('span', 'rb-runc-section-line'));
			const add = (name: string) => { const at = rows.findIndex(row => row.name === name); picks.set(`${draft.key}:${key}`, at < 0 ? rows.length : at); if (at < 0) set(key, [...rows, { name, enabled: true }], true); else redraw(); };
			const names = () => call<{ classes: string[]; packages: string[] }>('coverageNames'), minus = tool('Remove', 'remove', () => set(key, rows.filter((_, at) => at !== chosen), true));
			const plus = tool('Add', 'add', () => { void popup([{ id: 'class', label: 'Add Class…', icon: 'symbol-class' }, { id: 'package', label: 'Add Package…', icon: 'folder' }], below(plus), 'Add').then(async kind => {
				const row = kind === 'class' ? await choose('Choose Class', async () => (await names()).classes.map(simple)) : kind === 'package' ? await choose('Choose Package', async () => (await names()).packages.map(name => ({ label: name, value: name })), 'folder') : undefined;
				if (row) add(kind === 'package' ? `${row.value}.*` : row.value);
			}); });
			minus.disabled = chosen < 0; bar.append(minus, plus); list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label);
			if (!rows.length) list.append(el('div', 'rb-runc-list-empty', 'No classes or packages here'));
			rows.forEach((row, index) => {
				const item = el('div', 'rb-runc-list-row'), on = el('input', 'rb-ps-check-input'); on.type = 'checkbox'; on.checked = row.enabled !== false; on.setAttribute('aria-label', `Use ${row.name}`);
				on.addEventListener('change', () => set(key, rows.map((other, at) => at === index ? { ...other, enabled: on.checked } : other)));
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen)); item.append(on, el('span', '', row.name));
				item.addEventListener('mousedown', event => { if (event.target !== on) choosePick(key, index); });
				list.append(item);
			});
			frame.append(bar, list); part.append(title, frame);
			return part;
		};
		const coverageTables = () => (['coverageInclude', 'coverageExclude'] as const).filter(key => draft.shown.has(key)).map(coverageTable);
		const coverageSection = () => {
			const tables = coverageTables(); if (!tables.length) return [];
			const section = el('div', 'rb-runc-section rb-runc-coverage-section'), row = el('div', 'rb-runc-section-head'); row.append(el('span', '', 'Code Coverage'), el('span', 'rb-runc-section-line'), modifyLink('Modify', options.filter(([name]) => name === 'Code Coverage')));
			section.append(row, ...tables); return [section];
		};
		const propertiesTable = (label: string) => {
			const frame = el('div', 'rb-runc-list rb-runc-table'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows');
			const rows = runcList<{ key: string; value: string; enabled?: boolean }>(values.properties).map(row => ({ ...row }));
			const store = (layout: boolean) => { values.properties = rows.filter(row => row.key.trim()).map(row => ({ key: row.key.trim(), value: row.value, enabled: row.enabled !== false })); changed(draft, layout); };
			bar.append(tool('Add', 'add', () => { rows.push({ key: '', value: '', enabled: true }); values.properties = rows; redraw(); [...list.querySelectorAll<HTMLInputElement>('input[type="text"]')].at(-2)?.focus(); }));
			const head = el('div', 'rb-runc-table-head'); head.append(el('span', '', ''), el('span', '', 'Name'), el('span', '', 'Value')); list.append(head);
			rows.forEach((row, index) => {
				const line = el('div', 'rb-runc-table-row'), on = el('input', 'rb-ps-check-input'), name = textInput(`Property ${index + 1} name`, row.key, value => { row.key = value; store(false); }), value = textInput(`Property ${index + 1} value`, row.value, text => { row.value = text; store(false); });
				on.type = 'checkbox'; on.checked = row.enabled !== false; on.setAttribute('aria-label', `Use property ${index + 1}`); on.addEventListener('change', () => { row.enabled = on.checked; store(false); });
				const drop = tool('Remove', 'close', () => { rows.splice(index, 1); store(true); });
				line.append(on, name, value, drop); list.append(line);
			});
			if (!rows.length) list.append(el('div', 'rb-runc-list-empty', 'Nothing to show'));
			frame.append(bar, list);
			return labeled(label, frame);
		};
		const saveOutput = () => labeled('Save console output to file:', plain('Save console output to file', 'outputFile', [fileIcon('Save console output to file')]));
		const shorten = () => {
			const rows: [string, string, string, boolean?][] = [['', 'none', 'java [options] className [args]'], ['jarmanifest', 'JAR manifest', 'java -cp classpath.jar className [args]'],
				['classpathfile', 'classpath file', 'java WrapperClass classpath.file className [args]', true], ['argfile', '@argfile (Java 9+)', 'java @argfile className [args]']];
			const now = rows.find(([id]) => id === (text('shorten') === 'none' ? '' : text('shorten'))) ?? rows[0];
			return combo('Shorten command line', { text: now[1], detail: now[2] }, () => rows.map(([id, label, detail, off]) => ({ id: id || 'none', label, detail, disabled: off === true })), id => set('shorten', id === 'none' ? '' : id, true));
		};
		const testKind = (kinds: [string, string, boolean][]) => {
			const kind = text('testKind') || 'class', shown = kinds.find(([id]) => id === (kind === 'all' ? 'package' : kind)) ?? kinds[0];
			return combo('Test kind', { text: shown[1] }, () => kinds.map(([id, label, live]) => ({ id, label, disabled: !live })), id => set('testKind', id === 'package' && !text('packageName') ? 'all' : id, true), true, 'testKind');
		};
		const chooser = (title: string, load: () => Promise<RuncChoice[]>, chosen: (row: RuncChoice) => void, glyph = 'list-flat'): Icon => [glyph, title, () => { void choose(title, load).then(row => { if (row) chosen(row); }); }];
		const testClasses = () => call<{ classes: string[]; methods: Record<string, string[]>; packages: string[] }>('testClasses', { type: draft.type, projectUri: values.projectUri || undefined });
		const simple = (name: string) => ({ label: name.split('.').at(-1)!, detail: name.includes('.') ? `of ${name.split('.').slice(0, -1).join('.')}` : undefined, value: name });
		const testTarget = (old: boolean) => {
			const kind = text('testKind') || 'class', parts: HTMLElement[] = [];
			const className = () => fieldBox('Class', textInput('Class', text('className'), value => set('className', value)), [chooser('Choose Test Class', async () => (await testClasses()).classes.map(simple), row => set('className', row.value, true), old ? 'ellipsis' : 'list-flat')], 'className');
			if (kind === 'class' || kind === 'method') parts.push(className());
			if (kind === 'method') parts.push(fieldBox('Method', textInput('Method', text('methodName'), value => set('methodName', value)), [chooser('Choose Test Method', async () => ((await testClasses()).methods[text('className')] ?? []).map(name => ({ label: name, value: name })), row => set('methodName', row.value, true), old ? 'ellipsis' : 'list-flat')], 'methodName'));
			if (kind === 'package' || kind === 'all') parts.push(fieldBox('Package', textInput('Package', text('packageName'), value => { values.packageName = value; values.testKind = value ? 'package' : 'all'; changed(draft); }), [chooser('Choose Package', async () => (await testClasses()).packages.map(name => ({ label: name, value: name })), row => { values.packageName = row.value; values.testKind = 'package'; changed(draft, true); }, old ? 'ellipsis' : 'list-flat')], 'packageName'));
			return parts;
		};

		if (draft.type === 'application' || draft.type === 'spring-boot') {
			const spring = draft.type === 'spring-boot';
			if (draft.before) box.append(beforeChips());
			// The heading shows once there is more than the main fields: VM options or tasks before launch.
			box.append(head(draft.before || draft.shown.has('vmArgs') ? 'Run' : ''));
			const pair = el('div', 'rb-runc-pair'); pair.append(jre(), module()); box.append(pair);
			if (draft.shown.has('vmArgs')) box.append(plain('VM options', 'vmArgs', [macrosIcon(), expandIcon], 'VM options'));
			box.append(plain('Main class', 'mainClass', [chooser('Choose Main Class', async () => (await call<RuncClass[]>('mainClasses', { projectUri: values.projectUri || undefined })).map(found => ({ ...simple(found.name), right: found.module ?? found.projectName, data: found })),
				row => { const found = row.data as RuncClass | undefined; values.mainClass = row.value; if (found?.projectUri) { values.projectUri = found.projectUri; values.module = found.module ?? ''; values.projectName = found.projectName ?? found.module ?? ''; } changed(draft, true); })], 'Main class'));
			if (!spring || draft.shown.has('args')) box.append(plain('Program arguments', 'args', [macrosIcon(), expandIcon], 'Program arguments'));
			box.append(altHint());
			if (!spring || draft.shown.has('workingDirectory')) box.append(labeled('Working directory:', plain('Working directory', 'workingDirectory', [folderIcon('Working directory'), macrosIcon()])));
			if (draft.shown.has('env')) box.append(labeled('Environment variables:', envField()), envHint());
			if (spring && draft.shown.has('profiles')) box.append(labeled('Active profiles:', plain('Active profiles', 'profiles')), hint('Profiles with , between them'));
			if (spring && draft.shown.has('properties')) box.append(propertiesTable('Override configuration properties:'));
			if (draft.shown.has('redirect')) box.append(labeled('Redirect input from:', plain('Redirect input from', 'input', [macrosIcon(), fileIcon('Redirect input from')])));
			if (draft.shown.has('classpath')) box.append(classpathList());
			if (draft.shown.has('shorten')) box.append(labeled('Shorten command line:', shorten()));
			if (draft.shown.has('saveOutput')) box.append(saveOutput());
			box.append(chips(), ...coverageSection());
		} else if (draft.type === 'junit') {
			if (draft.before) box.append(beforeChips());
			box.append(head(draft.before ? 'Run' : ''));
			const pair = el('div', 'rb-runc-pair'); pair.append(jre(), module()); box.append(pair);
			if (draft.shown.has('vmArgs')) box.append(plain('VM options', 'vmArgs', [macrosIcon(), expandIcon], 'VM options'));
			const target = el('div', 'rb-runc-target');
			target.append(testKind([['package', 'All in package', true], ['directory', 'All in directory', false], ['pattern', 'Pattern', false], ['class', 'Class', true], ['method', 'Method', true],
				['category', 'Category', false], ['tags', 'Tags', false], ['uniqueId', 'UniqueId', false]]), ...testTarget(false));
			box.append(target, altHint(), labeled('Working directory:', plain('Working directory', 'workingDirectory', [folderIcon('Working directory'), macrosIcon()])));
			if (draft.shown.has('env')) box.append(labeled('Environment variables:', envField('Environment variables', 'Environment variables', false)), envHint());
			box.append(chips(), ...coverageSection());
		} else if (draft.type === 'maven') {
			if (draft.before) box.append(beforeChips());
			box.append(head('Run'), plain('Command line', 'command', [macrosIcon()], 'Command line'), altHint(),
				labeled('Working directory:', plain('Working directory', 'workingDirectory', [folderIcon('Working directory')])),
				labeled('Profiles:', plain('Profiles', 'profiles')), hint('Profiles with spaces between them; a - before a name turns it off, as in -test'), chips());
			const section = (title: string, group: string, parts: () => HTMLElement[]) => {
				const wrap = el('div', 'rb-runc-section'), row = el('div', 'rb-runc-section-head'), shut = collapsed.has(group);
				const twisty = link(title, () => { if (shut) collapsed.delete(group); else collapsed.add(group); redraw(); }, 'rb-runc-section-title');
				twisty.prepend(icon(shut ? 'chevron-right' : 'chevron-down')); twisty.setAttribute('aria-expanded', String(!shut));
				row.append(twisty, el('span', 'rb-runc-section-line'), modifyLink('Modify', options.filter(([name]) => name === group)));
				wrap.append(row);
				if (!shut) wrap.append(...parts());
				return wrap;
			};
			const inheritMaven = !text('mavenHome') && (text('outputLevel') || 'info') === 'info' && !draft.shown.has('mavenOwn');
			const levels: [string, string][] = [['debug', 'Debug'], ['info', 'Info'], ['warn', 'Warn'], ['error', 'Error'], ['fatal', 'Fatal'], ['disabled', 'Disabled']];
			box.append(section('Maven', 'Maven', () => [
				tick('Inherit from settings', inheritMaven, on => { if (on) { draft.shown.delete('mavenOwn'); values.mavenHome = ''; values.outputLevel = 'info'; } else draft.shown.add('mavenOwn'); changed(draft, true); }),
				labeled('Maven home:', combo('Maven home', { text: text('mavenHome') || 'Automatic' }, () => [{ id: '', label: 'Automatic' }, ...text('mavenHome') ? [{ id: text('mavenHome'), label: text('mavenHome') }] : [], { id: 'other', label: 'Select…', separator: true }],
					id => { if (id === 'other') void actions.pick({ title: 'Maven home', folder: true, path: text('mavenHome') }).then(path => { if (path) set('mavenHome', path, true); }); else set('mavenHome', id, true); }, !inheritMaven)),
				labeled('Output level:', combo('Output level', { text: levels.find(([id]) => id === (text('outputLevel') || 'info'))![1] }, () => levels.map(([id, label]) => ({ id, label })), id => set('outputLevel', id, true), !inheritMaven)),
				...draft.shown.has('userSettings') ? [labeled('User settings file:', plain('User settings file', 'userSettings', [fileIcon('User settings file')]))] : [],
				...draft.shown.has('localRepository') ? [labeled('Local repository:', plain('Local repository', 'localRepository', [folderIcon('Local repository')]))] : [],
				...draft.shown.has('threads') ? [labeled('Thread count:', plain('Thread count', 'threads'))] : [],
				...draft.shown.has('multiModule') ? [labeled('Multi module directory:', plain('Multi module directory', 'multiModule', [folderIcon('Multi module directory')]))] : []]));
			box.append(section('Java', 'Java', () => [
				...draft.shown.has('jre') ? [tick('Inherit from settings', !text('jre') && !draft.shown.has('jreOwn'), on => { if (on) { draft.shown.delete('jreOwn'); values.jre = ''; } else draft.shown.add('jreOwn'); changed(draft, true); }),
					(() => { const item = labeled('JRE:', jre('JRE', 'Project SDK')); item.querySelector<HTMLButtonElement>('.rb-runc-combo')!.disabled = !text('jre') && !draft.shown.has('jreOwn'); return item; })()] : [],
				...draft.shown.has('env') ? [labeled('Environment variables:', envField('Environment variables', 'Environment variables', false)), envHint()] : [],
				...draft.shown.has('vmArgs') ? [labeled('VM options:', plain('VM options', 'vmArgs', [macrosIcon(), expandIcon]))] : [],
				...draft.shown.has('properties') ? [propertiesTable('Properties:')] : []]));
			if (draft.shown.has('saveOutput')) box.append(saveOutput());
		} else if (draft.type === 'gradle') {
			if (draft.before) box.append(beforeChips());
			box.append(head('Run'), plain('Tasks and arguments', 'command', [macrosIcon()], 'Tasks and arguments'), altHint(),
				labeled('Gradle project:', plain('Gradle project', 'workingDirectory', [folderIcon('Gradle project')])),
				labeled('Environment variables:', envField('Environment variables', 'Environment variables', false)), envHint());
			if (draft.shown.has('vmArgs')) box.append(labeled('VM options:', plain('VM options', 'vmArgs', [macrosIcon(), expandIcon])));
			if (draft.shown.has('saveOutput')) box.append(saveOutput());
			box.append(chips());
		} else if (draft.type === 'compound') {
			const frame = el('div', 'rb-runc-list rb-runc-members'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows'), members = runcList<string>(values.configurations);
			const chosen = pick('member', members.length);
			list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Configurations to run');
			const plus = tool('Add', 'add', () => {
				const others = drafts.filter(item => item !== draft && item.type !== 'compound' && !members.includes(item.id ?? item.key));
				void popup(others.length ? others.map(item => ({ id: item.id ?? item.key, label: item.name, icon: runcKindOf(item.type)?.icon, detail: runcLabel(item.type) })) : [{ id: '', label: 'Nothing to add', disabled: true }], below(plus), 'Add')
					.then(id => { if (id) { picks.set(`${draft.key}:member`, members.length); set('configurations', [...members, id], true); } });
			});
			const minus = tool('Remove', 'remove', () => set('configurations', members.filter((_, at) => at !== chosen), true));
			const edit = tool('Edit', 'edit', () => { const target = drafts.find(item => item.id === members[chosen] || item.key === members[chosen]); if (target) { open(target); select(target.key); } });
			minus.disabled = edit.disabled = chosen < 0;
			bar.append(plus, minus, edit);
			if (!members.length) list.append(el('div', 'rb-runc-list-empty', 'Nothing to show'));
			members.forEach((id, index) => {
				const target = drafts.find(item => item.id === id || item.key === id) ?? others.find(item => item.id === id), item = el('div', 'rb-runc-list-row');
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen));
				item.append(icon(runcKindOf(target?.type ?? '')?.icon ?? 'question'), el('span', '', target ? target.name : id));
				item.addEventListener('mousedown', () => choosePick('member', index));
				list.append(item);
			});
			frame.append(bar, list); box.append(frame);
		} else if (draft.type === 'database-script') {
			// DataGrip's Database Script: the data sources to run on, the SQL as text or as files, then Before launch.
			sourcesRead ??= call<RuncSource[]>('dataSources').then(found => { sources = found; }, () => { sources = []; }).then(() => { if (!closed) redraw(); });
			const targets = runcList<RuncTarget>(values.targets), files = runcList<string>(values.files), mode = text('scriptMode') === 'files' ? 'files' : 'text';
			const listOf = <T>(name: string, label: string, key: string, rows: T[], draw: (row: T) => HTMLElement[], add: (anchor: HTMLElement) => void, empty: string, more: HTMLButtonElement[] = []) => {
				const frame = el('div', 'rb-runc-list rb-runc-db-list'), bar = el('div', 'rb-runc-list-tools'), list = el('div', 'rb-runc-list-rows'), chosen = pick(name, rows.length);
				list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label);
				const move = (by: number) => { const next = [...rows], to = chosen + by; if (to < 0 || to >= next.length) return; [next[chosen], next[to]] = [next[to], next[chosen]]; picks.set(`${draft.key}:${name}`, to); set(key, next, true); };
				const plus = tool('Add', 'add', () => add(plus)), minus = tool('Remove', 'remove', () => set(key, rows.filter((_, at) => at !== chosen), true));
				const up = tool('Move Up', 'arrow-up', () => move(-1)), down = tool('Move Down', 'arrow-down', () => move(1));
				minus.disabled = chosen < 0; up.disabled = chosen <= 0; down.disabled = chosen < 0 || chosen >= rows.length - 1;
				bar.append(plus, minus, up, down, ...more);
				if (!rows.length) list.append(el('div', 'rb-runc-list-empty', empty));
				rows.forEach((row, index) => {
					const item = el('div', 'rb-runc-list-row');
					item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen)); item.append(...draw(row));
					item.addEventListener('mousedown', () => choosePick(name, index));
					list.append(item);
				});
				frame.append(bar, list);
				return frame;
			};
			const addTarget = (found: RuncSource[], anchor: HTMLElement, title?: string) => {
				const free = found.filter(item => !targets.some(target => target.id === item.id));
				void popup(free.length ? free.map(item => ({ id: item.id, label: item.name, icon: 'database', detail: item.namespace })) : [{ id: '', label: 'Nothing to add', disabled: true }], below(anchor), 'Data sources', undefined, title)
					.then(id => { const chosen = free.find(item => item.id === id); if (chosen) { picks.set(`${draft.key}:target`, targets.length); set('targets', [...targets, { id: chosen.id, namespace: chosen.namespace }], true); } });
			};
			const recent: HTMLButtonElement = tool('Recent', 'history', () => {
				const used = drafts.filter(item => item !== draft && item.type === 'database-script').flatMap(item => runcList<RuncTarget>(item.values.targets));
				addTarget((sources ?? []).filter(item => used.some(target => target.id === item.id)), recent, 'Recent');
			});
			const targetRow = (target: RuncTarget) => {
				const found = sources?.find(item => item.id === target.id), schema = el('span', 'rb-runc-target-schema', ` / ${target.namespace || found?.namespace || ''}`);
				const name = el('span', '', found?.name ?? target.id);
				if (target.namespace || found?.namespace) name.append(schema);
				return [icon(found || !sources ? 'database' : 'warning'), name];
			};
			box.append(el('div', 'rb-runc-label rb-runc-db-label', 'Target data source / schema:'),
				listOf('target', 'Target data source / schema', 'targets', targets, targetRow, anchor => addTarget(sources ?? [], anchor), 'Add the data sources to run on', [recent]));
			const execute = el('div', 'rb-runc-inline rb-runc-db-execute'), group = `runc-execute-${draft.key}`;
			execute.append(el('span', 'rb-runc-label', 'Execute:'), tick('Script text', mode === 'text', on => { if (on) set('scriptMode', 'text', true); }, 'radio', group),
				tick('Script files', mode === 'files', on => { if (on) set('scriptMode', 'files', true); }, 'radio', group));
			box.append(execute);
			if (mode === 'text') {
				const area = el('textarea', 'rb-ps-input rb-runc-script rb-runc-db-script');
				area.value = text('scriptText'); area.spellcheck = false; area.placeholder = 'SQL to run'; area.setAttribute('aria-label', 'Script text');
				area.addEventListener('input', () => set('scriptText', area.value));
				box.append(area);
			} else {
				const fileRow = (file: string) => { const name = el('span', 'rb-runc-db-file', file); name.title = file; return [icon('file'), name]; };
				box.append(listOf('file', 'Script files', 'files', files, fileRow, () => {
					void actions.pick({ title: 'Select Path' }).then(file => { if (file && !files.includes(file)) { picks.set(`${draft.key}:file`, files.length); set('files', [...files, file], true); } });
				}, 'Add the SQL files to run'));
			}
			if (!template) box.append(beforeList());
		} else {
			// The older forms: tabs over the fields, then Before launch.
			const tabNames = draft.type === 'npm' ? ['Configuration', 'Browser / Live Edit', 'Stepping'] : draft.type === 'remote' ? ['Configuration', 'Logs'] : draft.type === 'shell' || draft.type === 'http' ? [] : ['Configuration', 'Code Coverage', 'Logs'];
			const grid = el('div', 'rb-runc-grid');
			const row = (label: string, control: HTMLElement) => { grid.append(el('span', 'rb-runc-label', label), control); };
			const live = new Set(['Configuration', 'Logs', ...draft.type === 'testng' && model.covers ? ['Code Coverage'] : []]);
			if (tabNames.length) {
				const tabs = el('div', 'rb-runc-tabs');
				tabs.setAttribute('role', 'tablist');
				for (const name of tabNames) {
					const item = button(name, () => { tabState.set(draft.key, name); redraw(); }, 'rb-runc-tab');
					item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(name === (tabState.get(draft.key) ?? tabNames[0]))); item.disabled = !live.has(name);
					tabs.append(item);
				}
				box.append(tabs);
			}
			const shownTab = tabNames.length ? tabState.get(draft.key) ?? tabNames[0] : 'Configuration';
			if (shownTab === 'Logs') {
				const outputRow = el('div', 'rb-runc-inline');
				outputRow.append(tick('Save console output to file:', values.saveOutput === true, on => set('saveOutput', on, true)), plain('Save console output to file', 'outputFile', [fileIcon('Save console output to file')]));
				(outputRow.lastElementChild as HTMLElement).classList.toggle('rb-runc-off', values.saveOutput !== true);
				grid.classList.add('rb-runc-logs');
				grid.append(outputRow, tick('Show console when a message is printed to standard output stream', values.showStdout === true, on => set('showStdout', on)),
					tick('Show console when a message is printed to standard error stream', values.showStderr === true, on => set('showStderr', on)));
			} else if (shownTab === 'Code Coverage') {
				for (const table of (['coverageInclude', 'coverageExclude'] as const).map(coverageTable)) { table.classList.add('rb-runc-grid-wide'); grid.append(table); }
			} else if (draft.type === 'jar') {
				row('Path to JAR:', plain('Path to JAR', 'jar', [fileIcon('Path to JAR')]));
				row('VM options:', plain('VM options', 'vmArgs', [macrosIcon(), expandIcon]));
				row('Program arguments:', plain('Program arguments', 'args', [macrosIcon(), expandIcon]));
				row('Working directory:', plain('Working directory', 'workingDirectory', [macrosIcon(), folderIcon('Working directory')]));
				row('Environment variables:', envField('Environment variables', 'Environment variables', false));
				const redirect = tick('Redirect input from:', values.redirect === true, on => set('redirect', on, true));
				grid.append(redirect, plain('Redirect input from', 'input', [macrosIcon(), fileIcon('Redirect input from')]));
				row('JRE:', jre('JRE', 'Default (<no JRE> - module not specified)'));
				row('Search sources using module\'s classpath:', module('Search sources using module\'s classpath', '<whole project>'));
			} else if (draft.type === 'remote') {
				const jdk = text('jdk') || '9', jdks: [string, string][] = [['9', 'JDK 9 or later'], ['5', 'JDK 5 - 8'], ['1.4', 'JDK 1.4.x'], ['1.3', 'JDK 1.3.x']];
				const short = (control: HTMLElement) => { const box = el('div', 'rb-runc-short'); box.append(control); return box; };
				row('Debugger mode:', short(combo('Debugger mode', { text: 'Attach to remote JVM' }, () => [{ id: 'attach', label: 'Attach to remote JVM' }, { id: 'listen', label: 'Listen to remote JVM', disabled: true }], () => undefined)));
				row('Transport:', short(combo('Transport', { text: 'Socket' }, () => [{ id: 'socket', label: 'Socket' }, { id: 'memory', label: 'Shared memory', disabled: true }], () => undefined)));
				const place = el('div', 'rb-runc-inline rb-runc-host');
				place.append(plain('Host', 'host'), el('span', 'rb-runc-label', 'Port:'), plain('Port', 'port'));
				row('Host:', place);
				const argsHead = el('div', 'rb-runc-args-head');
				const version = link(jdks.find(([id]) => id === jdk)![1], () => { void popup(jdks.map(([id, label]) => ({ id, label })), below(version), 'JDK of the remote JVM', jdk).then(id => { if (id) set('jdk', id, true); }); }, 'rb-runc-modify-link');
				version.append(icon('chevron-down')); version.setAttribute('aria-label', 'JDK of the remote JVM'); version.setAttribute('aria-haspopup', 'listbox');
				argsHead.append(el('span', '', 'Command line arguments for remote JVM:'), version);
				const args = el('textarea', 'rb-ps-input rb-runc-args');
				args.readOnly = true; args.value = runcRemoteArguments(jdk, text('port') || '5005'); args.setAttribute('aria-label', 'Command line arguments for remote JVM'); args.rows = 2;
				grid.append(argsHead, args, el('span', ''), el('div', 'rb-runc-hint', 'Start the program to debug with these arguments, then attach to it.'));
				row('Use module classpath:', module('Use module classpath', '<no module>'));
			} else if (draft.type === 'testng') {
				row('Test kind:', testKind([['package', 'All in package', true], ['suite', 'Suite', false], ['class', 'Class', true], ['method', 'Method', true], ['group', 'Group', false], ['pattern', 'Pattern', false]]));
				for (const part of testTarget(true)) row(`${part.dataset.hint}:`, part);
				row('Output directory:', fieldBox('Output directory', (() => { const input = textInput('Output directory', '', () => undefined); input.disabled = true; return input; })(), []));
				grid.append(el('span', ''), tick('Async stack trace', true));
				const inner = el('div', 'rb-runc-tabs rb-runc-subtabs');
				for (const name of ['JDK Settings', 'Parameters', 'Listeners']) { const item = button(name, () => undefined, 'rb-runc-tab'); item.setAttribute('aria-selected', String(name === 'JDK Settings')); item.disabled = name !== 'JDK Settings'; inner.append(item); }
				grid.append(inner);
				row('VM options:', plain('VM options', 'vmArgs', [macrosIcon(), expandIcon]));
				row('Test runner params:', fieldBox('Test runner params', (() => { const input = textInput('Test runner params', '', () => undefined); input.disabled = true; return input; })(), []));
				row('Working directory:', plain('Working directory', 'workingDirectory', [macrosIcon(), folderIcon('Working directory')]));
				row('Environment variables:', envField('Environment variables', 'Environment variables', false));
				row('Use classpath of module:', module('Use classpath of module', '<no module>'));
				grid.append(el('span', ''), tick('Use module path', true));
				row('JRE:', jre('JRE', 'Default (<no JRE> - module not specified)'));
			} else if (draft.type === 'shell') {
				const kind = text('scriptKind') || 'file', choice = el('div', 'rb-runc-inline');
				choice.append(tick('Script file', kind === 'file', on => { if (on) set('scriptKind', 'file', true); }, 'radio', `runc-script-${draft.key}`), tick('Script text', kind === 'text', on => { if (on) set('scriptKind', 'text', true); }, 'radio', `runc-script-${draft.key}`));
				row('Execute:', choice);
				if (kind === 'text') {
					const area = el('textarea', 'rb-ps-input rb-runc-script');
					area.value = text('scriptText'); area.spellcheck = false; area.setAttribute('aria-label', 'Script text'); area.rows = 4;
					area.addEventListener('input', () => set('scriptText', area.value));
					row('Script text:', fieldBox('Script text', area, []));
				} else row('Script path:', plain('Script path', 'script', [fileIcon('Script path')]));
				row('Script options:', plain('Script options', 'scriptOptions'));
				row('Working directory:', plain('Working directory', 'workingDirectory', [folderIcon('Working directory')]));
				row('Environment variables:', envField('Environment variables', 'Environment variables', false));
				const heading = el('div', 'rb-runc-section-head rb-runc-grid-wide');
				heading.append(el('span', 'rb-runc-section-title', 'Interpreter'), el('span', 'rb-runc-section-line'));
				grid.append(heading);
				row('Interpreter path:', plain('Interpreter path', 'interpreter', [fileIcon('Interpreter path')], 'powershell.exe'));
				row('Interpreter options:', plain('Interpreter options', 'interpreterOptions'));
				grid.append(el('span', ''), tick('Execute in the terminal', values.terminal !== false, on => set('terminal', on)));
			} else if (draft.type === 'http') {
				const one = text('runType') === 'one', file = text('file'), heading = el('div', 'rb-runc-section-head'), choice = el('div', 'rb-runc-inline rb-runc-grid-wide');
				const told = () => call<{ requests: { name: string; index: string; method: string; url: string }[]; environments: string[] }>('requests', { file }).then(found => found ?? { requests: [], environments: [] });
				heading.append(el('span', 'rb-runc-section-title', 'Configuration'), el('span', 'rb-runc-section-line'));
				for (const [id, label] of [['all', 'Run all in file'], ['one', 'Run single request']] as const) choice.append(tick(label, (id === 'one') === one, on => { if (on) set('runType', id, true); }, 'radio', `runc-requests-${draft.key}`));
				grid.classList.add('rb-runc-grid-plain'); grid.append(heading, choice);
				row('Environment:', combo('Environment', { text: text('environment') || '<No Environment>' }, () => told().then(({ environments }) => [{ id: '-', label: '<No Environment>' }, ...environments.map(name => ({ id: name, label: name }))]), id => set('environment', id === '-' ? '' : id, true), !!file, 'environment'));
				row('File:', fieldBox('File', textInput('File', file, value => set('file', value)), [['folder', 'Browse…', () => void actions.pick({ title: 'File', path: file }).then(picked => { if (picked) set('file', picked, true); })]], 'file'));
				if (one) row('Request:', combo('Request', { text: text('request') || ' ' }, () => told().then(({ requests }) => requests.map((item, at) => ({ id: String(at), label: item.name, detail: `${item.method} ${item.url}` }))), id => { void told().then(({ requests }) => { const found = requests[Number(id)]; if (found) { set('index', found.index); set('request', found.name, true); } }); }, !!file, 'request'));
			} else if (draft.type === 'npm') {
				const packages = () => call<string[]>('packages').then(found => found.map(path => ({ id: path, label: path })));
				const packageRow = el('div', 'rb-runc-inline rb-runc-grow');
				packageRow.append(combo('package.json', { text: text('packageJson') || ' ' }, packages, id => set('packageJson', id, true)), tool('Browse…', 'ellipsis', () => { void actions.pick({ title: 'package.json', path: text('packageJson') }).then(path => { if (path) set('packageJson', path, true); }); }));
				row('package.json:', packageRow);
				const commands = ['run', 'install', 'ci', 'test', 'start', 'update', 'publish', 'pack', 'link'];
				row('Command:', combo('Command', { text: text('command') || 'run' }, () => commands.map(id => ({ id, label: id })), id => set('command', id, true)));
				if (['run', 'run-script'].includes(text('command') || 'run')) row('Scripts:', fieldBox('Scripts', textInput('Scripts', text('scripts'), value => set('scripts', value)), [['chevron-down', 'Scripts', input => {
					void call<string[]>('scripts', { packageJson: text('packageJson') }).then(found => popup(found.length ? found.map(name => ({ id: name, label: name })) : [{ id: '', label: 'No scripts', disabled: true }], below(input as HTMLElement), 'Scripts')).then(name => { if (name) set('scripts', name, true); });
				}]], 'scripts'));
				row('Arguments:', plain('Arguments', 'args', [expandIcon]));
				row('Node interpreter:', plain('Node interpreter', 'node', [fileIcon('Node interpreter')], 'Project node'));
				row('Node options:', plain('Node options', 'nodeOptions', [expandIcon]));
				row('Package manager:', combo('Package manager', { text: text('manager') || 'Project' }, () => [['', 'Project'], ['npm', 'npm'], ['yarn', 'yarn'], ['pnpm', 'pnpm']].map(([id, label]) => ({ id: id || '-', label })), id => set('manager', id === '-' ? '' : id, true)));
				row('Environment:', envField('Environment', 'Environment variables', false));
			}
			box.append(grid);
			if (!template) box.append(beforeList());
		}
		return box;
	};

	const expand = (input: HTMLInputElement | HTMLTextAreaElement) => expandRunField(host, input);
	const macros = (draft: RuncDraft) => showRunMacros(host, () => call<RunMacro[]>('macros', { projectUri: draft.values.projectUri || undefined, jdk: draft.values.jre || undefined }).then(found => found ?? []));
	// Environment Variables: the variables of the configuration, and those of the system it starts with.
	const editEnvironment = (draft: RuncDraft) => runcChild<{ env: Record<string, string>; parentEnv: boolean }>(host, { title: 'Environment Variables', width: 500, height: 500 }, inner => {
		const rows = Object.entries(runcMap(draft.values.env)).map(([name, value]) => ({ name, value }));
		let chosen = -1;
		const userBar = el('div', 'rb-runc-list-tools'), user = el('div', 'rb-runc-list-rows rb-runc-env-table'), frame = el('div', 'rb-runc-list rb-runc-env');
		const draw = () => {
			user.replaceChildren();
			const head = el('div', 'rb-runc-table-head'); head.append(el('span', '', 'Name'), el('span', '', 'Value')); user.append(head);
			rows.forEach((row, index) => {
				const line = el('div', 'rb-runc-table-row'), name = el('input', 'rb-ps-input'), value = el('input', 'rb-ps-input');
				name.type = value.type = 'text'; name.value = row.name; value.value = row.value; name.spellcheck = value.spellcheck = false;
				name.setAttribute('aria-label', `Name ${index + 1}`); value.setAttribute('aria-label', `Value ${index + 1}`); line.setAttribute('aria-selected', String(index === chosen));
				name.addEventListener('input', () => { row.name = name.value; }); value.addEventListener('input', () => { row.value = value.value; });
				for (const input of [name, value]) input.addEventListener('focus', () => { chosen = index; minus.disabled = false; });
				line.append(name, value); user.append(line);
			});
			if (!rows.length) user.append(el('div', 'rb-runc-list-empty', 'No variables'));
			minus.disabled = chosen < 0;
		};
		const plus = tool('Add', 'add', () => { rows.push({ name: '', value: '' }); chosen = rows.length - 1; draw(); [...user.querySelectorAll<HTMLInputElement>('input')].at(-2)?.focus(); });
		const minus = tool('Remove', 'remove', () => { if (chosen >= 0) rows.splice(chosen, 1); chosen = -1; draw(); });
		const copyRows = tool('Copy', 'copy', () => undefined), paste = tool('Paste', 'clippy', () => undefined);
		copyRows.disabled = paste.disabled = true;
		userBar.append(plus, minus, copyRows, paste); frame.append(userBar, user);
		const include = el('input', 'rb-ps-check-input'), includeRow = el('label', 'rb-ps-check rb-runc-check');
		include.type = 'checkbox'; include.checked = draft.values.parentEnv !== false;
		includeRow.append(include, el('span', '', 'Include system environment variables:'));
		const systemFrame = el('div', 'rb-runc-list rb-runc-env'), systemBar = el('div', 'rb-runc-list-tools'), system = el('div', 'rb-runc-list-rows rb-runc-env-table');
		for (const [label, glyph] of [['Copy', 'copy'], ['Paste', 'clippy'], ['Revert', 'discard']]) { const item = tool(label, glyph, () => undefined); item.disabled = true; systemBar.append(item); }
		systemFrame.append(systemBar, system);
		void call<{ name: string; value: string }[]>('environment').then(found => {
			const head = el('div', 'rb-runc-table-head'); head.append(el('span', '', 'Name'), el('span', '', 'Value')); system.append(head);
			for (const row of found ?? []) { const line = el('div', 'rb-runc-table-row rb-runc-table-text'); line.append(el('span', '', row.name), el('span', '', row.value)); system.append(line); }
		}, () => undefined);
		include.addEventListener('change', () => systemFrame.classList.toggle('rb-runc-off', !include.checked));
		systemFrame.classList.toggle('rb-runc-off', !include.checked);
		inner.classList.add('rb-runc-env-body');
		inner.append(el('div', 'rb-runc-pick-heading', 'User environment variables:'), frame, includeRow, systemFrame);
		draw();
		return { focus: plus, read: () => ({ env: Object.fromEntries(rows.filter(row => row.name.trim() && !/[=\0]/.test(row.name)).map(row => [row.name.trim(), row.value])), parentEnv: include.checked }) };
	});
	// Choose Main Class, and the lists of test classes, methods and packages: found by name as it is typed.
	const choose = (title: string, load: () => Promise<RuncChoice[]>, look = 'symbol-class') => runcChild<RuncChoice>(host, { title, width: 541, height: 455 }, (inner, ok, finish) => {
		const tabs = el('div', 'rb-runc-tabs rb-runc-pick-tabs'), byName = button('Search by Name', () => undefined, 'rb-runc-tab'), byTree = button('Project', () => undefined, 'rb-runc-tab');
		byName.setAttribute('aria-selected', 'true'); byTree.disabled = true; tabs.append(byName, byTree);
		const outside = el('label', 'rb-ps-check rb-runc-check rb-runc-pick-outside'), outsideInput = el('input', 'rb-ps-check-input');
		outsideInput.type = 'checkbox'; outsideInput.disabled = true; outside.append(outsideInput, el('span', '', 'Include non-project items'));
		const top = el('div', 'rb-runc-pick-top'); top.append(tabs, outside);
		const search = el('input', 'rb-ps-input rb-runc-pick-search'), list = el('div', 'rb-runc-pick-list');
		search.type = 'text'; search.spellcheck = false; search.setAttribute('aria-label', 'Search by Name');
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', title);
		inner.append(top, search, list);
		let rows: RuncChoice[] = [], shown: RuncChoice[] = [], chosen = 0;
		const draw = () => {
			const wanted = search.value.trim().toLowerCase();
			shown = rows.filter(row => !wanted || row.label.toLowerCase().includes(wanted) || row.value.toLowerCase().includes(wanted));
			chosen = Math.max(0, Math.min(chosen, shown.length - 1));
			list.replaceChildren();
			shown.forEach((row, index) => {
				const item = el('div', 'rb-runc-pick-row');
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen));
				item.append(icon(look), el('span', '', row.label));
				if (row.detail) item.append(el('span', 'rb-ps-dim', ` ${row.detail}`));
				if (row.right) item.append(el('span', 'rb-runc-pick-right', row.right));
				// The rows stay the same ones, so that a double click reaches the row it began on.
				item.addEventListener('mousedown', () => { chosen = index; [...list.children].forEach((other, at) => other.setAttribute('aria-selected', String(at === index))); ok.disabled = false; });
				item.addEventListener('dblclick', () => finish(row));
				list.append(item);
				if (index === chosen) item.scrollIntoView?.({ block: 'nearest' });
			});
			if (!shown.length) list.append(el('div', 'rb-runc-list-empty', rows.length ? 'Nothing found' : 'Searching…'));
			ok.disabled = !shown[chosen];
		};
		search.addEventListener('input', () => { chosen = 0; draw(); });
		search.addEventListener('keydown', event => { const to = event.key === 'ArrowDown' ? chosen + 1 : event.key === 'ArrowUp' ? chosen - 1 : -1; if (to < 0 || to >= shown.length) return; chosen = to; draw(); event.preventDefault(); event.stopPropagation(); });
		ok.disabled = true;
		void load().then(found => { rows = found; draw(); if (!found.length) list.replaceChildren(el('div', 'rb-runc-list-empty', 'Nothing found')); }, error => { list.replaceChildren(el('div', 'rb-runc-list-empty', runcMessage(error))); });
		return { focus: search, read: () => shown[chosen] };
	});
	// The task of Before launch that needs more than its kind.
	const editStep = (draft: RuncDraft, step: RunConfigurationStep): Promise<RunConfigurationStep | undefined> => {
		if (step.kind === 'configuration') return choose('Choose Configuration to Run', async () => drafts.filter(item => item !== draft && item.type !== 'compound').map(item => ({ label: item.name, detail: runcLabel(item.type), value: item.id ?? item.key })))
			.then(row => row ? { kind: 'configuration', id: row.value } : undefined);
		if (step.kind === 'external') return Promise.resolve(actions.tools?.choose(step.tool)).then(tool => tool ? { kind: 'external', tool } : undefined);
		const fields: Record<string, [string, string, string][]> = {
			browser: [['url', 'URL', '']], npm: [['packageJson', 'package.json', 'file'], ['command', 'Command', ''], ['script', 'Scripts', ''], ['scriptArgs', 'Arguments', '']],
			maven: [['workingDirectory', 'Working directory', 'folder'], ['command', 'Command line', '']], gradle: [['workingDirectory', 'Gradle project', 'folder'], ['command', 'Tasks and arguments', '']] };
		const titles: Record<string, string> = { browser: 'Launch Web Browser', npm: 'NPM Script', maven: 'Select Maven Goal', gradle: 'Select Gradle Task' };
		const list = fields[step.kind], needed = ({ browser: 'url', npm: 'packageJson', maven: 'command', gradle: 'command' } as Record<string, keyof RunConfigurationStep>)[step.kind];
		if (!list) return Promise.resolve(undefined);
		return runcChild<RunConfigurationStep>(host, { title: titles[step.kind], width: 520 }, (inner, ok) => {
			const next: RunConfigurationStep = { ...step, ...step.kind === 'npm' && !step.command ? { command: 'run' } : {}, ...(step.kind === 'maven' || step.kind === 'gradle') && !step.workingDirectory ? { workingDirectory: runcText(draft.values.workingDirectory) || model.root } : {} };
			const grid = el('div', 'rb-runc-grid');
			for (const [key, label, browse] of list) {
				const input = el('input', 'rb-ps-input'), field = el('div', 'rb-runc-field');
				input.type = 'text'; input.value = runcText(next[key as keyof RunConfigurationStep]); input.spellcheck = false; input.setAttribute('aria-label', label);
				input.addEventListener('input', () => { (next as unknown as Record<string, string>)[key] = input.value; ok.disabled = !runcText(next[needed]).trim(); });
				field.append(input);
				if (browse) { const end = el('span', 'rb-runc-field-icons'), item = tool('Browse…', 'folder', () => { void actions.pick({ title: label, folder: browse === 'folder', path: input.value }).then(path => { if (path) { input.value = path; input.dispatchEvent(new view.Event('input')); } }); }); end.append(item); field.append(end); field.style.setProperty('--rb-runc-icons', '1'); }
				grid.append(el('span', 'rb-runc-label', `${label}:`), field);
			}
			inner.append(grid);
			const first = grid.querySelector<HTMLInputElement>('input')!;
			first.dispatchEvent(new view.Event('input'));
			return { focus: first, read: () => ok.disabled ? undefined : next };
		});
	};
	// Store as project file: the folder its file goes to, in a balloon under the gear.
	const storePlace = (draft: RuncDraft, gear: HTMLElement) => {
		const balloon = el('div', 'rb-runc-balloon'), field = el('div', 'rb-runc-field'), input = el('input', 'rb-ps-input'), box = gear.getBoundingClientRect();
		const folderOf = draft.place || (draft.shared?.includes('/') ? `${model.root}\\${draft.shared.slice(0, draft.shared.lastIndexOf('/')).replace(/\//g, '\\')}` : `${model.root}\\.run`);
		input.type = 'text'; input.value = folderOf; input.setAttribute('aria-label', 'Store configuration file in'); input.spellcheck = false;
		// The chooser of a folder may stand in this window, and the balloon waits for it.
		let isPicking = false;
		const end = el('span', 'rb-runc-field-icons'); end.append(tool('Browse…', 'folder', () => { isPicking = true; void actions.pick({ title: 'Store configuration file in', folder: true, path: input.value }).then(path => { if (path) input.value = path; }).finally(() => { isPicking = false; }); }));
		field.append(input, end); field.style.setProperty('--rb-runc-icons', '1');
		const finish = (keep: boolean, isBack = true) => { document.removeEventListener('pointerdown', outside, true); balloon.remove(); if (keep && input.value.trim() !== folderOf) { draft.place = input.value.trim(); draft.changed = true; renderFooter(); } if (isBack) gear.focus(); };
		const outside = (event: Event) => { if (!balloon.contains(event.target as Node)) finish(false); };
		balloon.append(el('div', 'rb-runc-balloon-text', 'Store configuration file in:'), field, button('Done', () => finish(true), 'rb-ps-primary'));
		balloon.addEventListener('keydown', event => { if (event.key === 'Escape') finish(false); else if (event.key === 'Enter') finish(true); else { event.stopPropagation(); return; } event.preventDefault(); event.stopPropagation(); });
		host.root.append(balloon);
		const size = balloon.getBoundingClientRect();
		balloon.style.left = `${Math.max(4, Math.min(box.right - size.width + 14, view.innerWidth - size.width - 4))}px`; balloon.style.top = `${box.bottom + 6}px`;
		document.addEventListener('pointerdown', outside, true); endWithFocus(balloon, () => finish(false, false), () => gear.focus(), () => isPicking); input.focus(); input.select();
	};
	const sharedOf = (draft: RuncDraft): string | boolean | null => {
		if (!draft.store) return null;
		if (!draft.place) return draft.shared ?? true;
		const root = model.root.replace(/[\\/]+$/, ''), inside = draft.place.toLowerCase().startsWith(root.toLowerCase()) ? draft.place.slice(root.length).replace(/^[\\/]+/, '') : draft.place;
		return `${inside ? `${inside.replace(/\\/g, '/')}/` : ''}${runcFileName(draft.name)}.run.xml`;
	};

	// A red border on the field the message of the configuration is about.
	const markFields = () => {
		const draft = currentDraft(), message = draft ? problems[draft.key] ?? '' : '';
		const key = /main class|class name/i.test(message) ? 'mainClass' : /module/i.test(message) ? 'module' : /working directory|Gradle project|no folder/i.test(message) ? 'workingDirectory' : /JAR/.test(message) ? 'jar'
			: /test class/i.test(message) ? 'className' : /test method/i.test(message) ? 'methodName' : /package\b(?!\.json)/i.test(message) ? 'packageName' : /package\.json/i.test(message) ? 'packageJson'
			: /host/i.test(message) ? 'host' : /port/i.test(message) ? 'port' : /script/i.test(message) ? 'script' : /input/i.test(message) ? 'input' : /console output/i.test(message) ? 'outputFile' : '';
		let marked = false;
		for (const item of page.querySelectorAll<HTMLElement>('[data-key]')) {
			const wrong = Boolean(key) && item.dataset.key === key;
			item.classList.toggle('rb-runc-wrong', wrong);
			if (wrong) { item.title = message; marked = true; } else item.removeAttribute('title');
		}
		return marked;
	};
	// The newer forms show a problem on its field only; the older ones and problems without a field get the line under the form.
	const newer = (type: string) => ['application', 'spring-boot', 'junit', 'maven', 'gradle'].includes(type);
	const renderProblem = () => {
		const draft = currentDraft(), message = failure || (draft ? problems[draft.key] ?? '' : '') || (model.restricted ? 'Trust this workspace to change its run configurations.' : '');
		problemLine.replaceChildren();
		problemLine.hidden = !message || Boolean(!failure && draft && newer(draft.type) && markFields());
		if (problemLine.hidden) return;
		const prefix = failure || !draft ? '' : newer(draft.type) ? 'Run Configuration Error: ' : 'Error: ';
		const text = el('span', 'rb-runc-problem-text');
		text.append(...prefix ? [el('strong', '', prefix)] : [], message);
		problemLine.append(icon('error', 'rb-runc-problem-icon'), text);
	};

	// The buttons: Run with its list (Debug for Remote JVM Debug, none for Compound), OK, Cancel and Apply.
	const help = el('button', 'rb-ps-help codicon codicon-question'), run = el('button', 'rb-ps-button rb-runc-run'), more = el('button', 'rb-ps-button rb-runc-run-more');
	help.type = run.type = more.type = 'button'; help.disabled = true; help.setAttribute('aria-label', 'Help'); more.setAttribute('aria-label', 'More run options'); more.append(icon('chevron-down'));
	const ok = button(options.run ? (options.coverage ? 'Cover' : options.debug ? 'Debug' : 'Run') : 'OK', () => { void accept(); }, 'rb-ps-primary'), cancel = button('Cancel', () => finish()), applyButton = button('Apply', () => { void apply(); });
	const runPart = el('span', 'rb-runc-run-part'); runPart.append(run, more);
	// The button starts the way the configuration was started last; its list holds the other ways.
	const modeOf = (draft?: RuncDraft) => draft?.type === 'remote' ? 'debug' : draft?.id && model.modes?.[draft.id] || 'run', covers = (draft: RuncDraft) => model.covers === true && ['application', 'spring-boot', 'junit', 'testng'].includes(draft.type);
	run.addEventListener('click', () => { const draft = currentDraft(); if (draft) void start(modeOf(draft)); });
	more.addEventListener('click', () => {
		const draft = currentDraft();
		if (!draft) return;
		void popup([{ id: 'run', label: `Run '${draft.name}'`, icon: 'play', detail: 'Shift+F10' }, { id: 'debug', label: `Debug '${draft.name}'`, icon: 'debug-alt', detail: 'Shift+F9' },
			{ id: 'coverage', label: `Run '${draft.name}' with Coverage`, icon: 'shield', disabled: !covers(draft) }].filter(row => row.id !== modeOf(draft)), below(more), 'Run').then(id => { if (id) void start(id as RuncMode); });
	});
	if (options.run) footer.append(ok, cancel, applyButton); else if (alone) footer.append(help, ok, cancel, applyButton); else footer.append(help, runPart, ok, cancel, applyButton);
	const renderFooter = () => {
		const draft = currentDraft(), remote = draft?.type === 'remote', mode = modeOf(draft);
		runPart.hidden = !draft || draft.type === 'compound' || alone;
		run.replaceChildren(icon(mode === 'debug' ? 'debug-alt' : mode === 'coverage' ? 'shield' : 'play'), el('span', '', mode === 'debug' ? 'Debug' : mode === 'coverage' ? 'Cover' : 'Run'));
		more.hidden = remote;
		run.disabled = more.disabled = busy || model.restricted;
		applyButton.disabled = busy || !dirty() || model.restricted;
		ok.disabled = busy;
	};
	const render = () => { renderTools(); renderTree(); renderPage(); renderProblem(); renderFooter(); };

	// Apply hands every changed draft over at once; the drafts are read back with the ids they got.
	const apply = async (): Promise<boolean> => {
		if (busy) return false;
		if (!dirty()) return true;
		const rows = drafts.filter(draft => draft.changed).map(draft => ({ key: draft.key, ...draft.id ? { id: draft.id } : {}, type: draft.type, name: draft.name.trim(), folder: draft.folder, shared: sharedOf(draft), temporary: draft.temporary, values: draft.values }));
		const was = currentDraft();
		busy = true; failure = ''; renderFooter();
		try {
			const answer = await call<{ ids: Record<string, string>; configurations: RunConfigurationRow[]; others?: { id: string; type: string; name: string }[] }>('apply', { rows, removed, order: order(), selected: currentDraft()?.id ?? currentDraft()?.key });
			if (closed) return true;
			others = answer.others ?? others;
			const before = new Map(drafts.map(draft => [answer.ids[draft.key] ?? draft.id ?? draft.key, draft]));
			drafts = answer.configurations.map(row => { const old = before.get(row.id), next = runcDraft(row); if (old) { next.shown = old.shown; next.before = old.before; next.chips = old.chips; } return next; });
			if (was) selected = answer.ids[was.key] ?? was.id ?? selected;
			for (const [type, names] of folders) folders.set(type, names.filter(name => drafts.some(draft => draft.type === type && draft.folder === name)));
			removed = []; orderChanged = false; problems = {};
			actions.changed();
			return true;
		} catch (error) {
			failure = runcMessage(error);
			return false;
		} finally {
			busy = false;
			if (!closed) { render(); check(); }
		}
	};
	const start = async (mode: RuncMode) => {
		const key = currentDraft()?.key;
		if (!key || !await apply()) return;
		const draft = drafts.find(item => item.key === selected || item.key === key);
		if (!draft?.id) return;
		try { await call('run', { id: draft.id, debug: mode === 'debug', ...mode === 'coverage' && { coverage: true } }); finish(); }
		catch (error) { failure = runcMessage(error); renderProblem(); }
	};
	const accept = async () => {
		if (options.run) { await start(options.coverage ? 'coverage' : options.debug ? 'debug' : 'run'); return; }
		if (await apply()) finish();
	};
	const finish = () => {
		if (closed || busy) return;
		closed = true;
		if (checkTimer !== undefined) view.clearTimeout(checkTimer);
		closeOptions?.();
		if (host.closeDialog === finish) host.closeDialog = undefined;
		view.removeEventListener('blur', blur);
		backdrop.remove(); previous?.focus?.();
		void call('close').catch(() => undefined);
	};

	// Run/Debug Configuration Templates: the kinds on the left, the form of the chosen one without its name.
	const openTemplates = (newProjects = false) => {
		let kind = newProjects ? '' : currentDraft()?.type ?? addKinds.find(item => item.live)!.id;
		const own: Record<string, RuncDraft> = {};
		const draftOf = (type: string) => own[type] ??= runcDraft({ id: '', type, name: '', values: structuredClone(templates[type] ?? {}) }, `template:${type}`);
		return runcChild<boolean>(host, { title: newProjects ? 'Run/Debug Configuration Templates for New Projects' : 'Run/Debug Configuration Templates', width: newProjects ? 816 : 853, height: 700, help: true, className: newProjects ? 'rb-runc-templates rb-runc-new-projects' : 'rb-runc-templates' }, (inner, okButton, done) => {
			const list = el('div', 'rb-runc-tree rb-runc-kinds'), side = el('div', 'rb-runc-page'), split = el('div', 'rb-runc-body');
			list.tabIndex = 0; list.setAttribute('role', 'tree'); list.setAttribute('aria-label', 'Templates');
			const draw = () => {
				list.replaceChildren();
				for (const item of addKinds.filter(entry => entry.live)) {
					const row = el('div', 'rb-runc-node rb-runc-group rb-runc-level-0');
					row.setAttribute('role', 'treeitem'); row.setAttribute('aria-selected', String(item.id === kind));
					row.append(el('span', 'rb-runc-twisty'), icon(item.icon, 'rb-runc-node-icon'), el('span', 'rb-runc-node-text', item.label));
					row.addEventListener('mousedown', () => { kind = item.id; draw(); });
					list.append(row);
				}
				const info = el('div', 'rb-runc-info', newProjects ? 'New projects start with these templates. Projects you have opened before keep their own.' : 'A new configuration of this kind starts with these settings.');
				// The window for new projects begins without a kind, its line stands above both sides.
				if (newProjects) { inner.querySelector(':scope > .rb-runc-info')?.remove(); inner.prepend(info); side.replaceChildren(...kind ? [form(draftOf(kind), true, draw)] : []); }
				else side.replaceChildren(info, form(draftOf(kind), true, draw));
			};
			list.addEventListener('keydown', event => {
				const live = addKinds.filter(entry => entry.live), index = live.findIndex(entry => entry.id === kind), to = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : -1;
				if (to < 0 || to >= live.length) return;
				kind = live[to].id; draw(); event.preventDefault(); event.stopPropagation();
			});
			const store = async () => {
				const next = { ...templates };
				for (const [type, draft] of Object.entries(own)) if (draft.changed) next[type] = structuredClone(draft.values);
				try { await (newProjects ? call('newProjectTemplates', { templates: next }) : call('apply', { rows: [], removed: [], order: [], templates: next })); templates = next; for (const draft of Object.values(own)) draft.changed = false; return true; }
				catch (error) { actions.fail(runcMessage(error)); return false; }
			};
			okButton.parentElement!.append(button('Apply', () => { void store(); }));
			okButton.addEventListener('click', () => { void store().then(stored => { if (stored) done(true); }); });
			split.append(list, el('div', 'rb-runc-splitter'), side); inner.append(split);
			draw();
			return { focus: list, read: () => undefined };
		});
	};

	dialog.addEventListener('keydown', event => {
		const target = event.target as HTMLElement;
		if (event.key === 'Alt') { page.classList.add('rb-runc-hints'); return; }
		if (event.key === 'Escape') finish();
		else if (event.key === 'Enter' && !target.matches('button, textarea, a') && !event.shiftKey) { event.preventDefault(); void accept(); }
		else if (event.key === 'Insert' && event.altKey) add(below(addButton));
		else if (event.key.toLowerCase() === 'd' && event.ctrlKey && !event.altKey && !target.matches('input, textarea')) copy();
		else if (event.key.toLowerCase() === 'm' && event.altKey && !event.ctrlKey && page.querySelector('.rb-runc-head .rb-runc-modify-link')) page.querySelector<HTMLElement>('.rb-runc-head .rb-runc-modify-link')!.click();
		else if (event.key === 'F10' && event.shiftKey) { const draft = currentDraft(); if (!draft || ['compound', 'remote'].includes(draft.type)) return; void start('run'); }
		else if (event.key === 'F9' && event.shiftKey) { const draft = currentDraft(); if (!draft || draft.type === 'compound') return; void start('debug'); }
		else if (event.key === 'Tab') { runcTrap(dialog, event); event.stopPropagation(); return; }
		else if (!(event.altKey && /^[a-z]$/i.test(event.key) && currentDraft() && shortcut?.(event.key.toUpperCase()))) { event.stopPropagation(); return; }
		event.preventDefault(); event.stopPropagation();
	});
	dialog.addEventListener('keyup', event => { if (event.key === 'Alt') page.classList.remove('rb-runc-hints'); });
	const blur = () => page.classList.remove('rb-runc-hints');
	view.addEventListener('blur', blur);

	if (options.newProjects) { await openTemplates(true); closed = true; view.removeEventListener('blur', blur); void call('close').catch(() => undefined); return; }
	// The configuration asked for, or the one chosen in the run widget, is selected and its kind is open.
	const first = creating ?? drafts.find(draft => draft.id === (options.selectedId ?? model.selectedId)) ?? drafts[0];
	if (first) { open(first); selected = first.key; } else selected = '';
	host.root.append(backdrop);
	host.closeDialog = finish;
	if (options.copy && first) copy(); else { render(); check(); }
	const name = alone && !options.run ? page.querySelector<HTMLInputElement>('input.rb-runc-name') : undefined;
	if (name) { name.focus(); name.select(); } else tree.focus();
}
// END ROCKETBRAIN RUN CONFIGURATIONS DIALOG
