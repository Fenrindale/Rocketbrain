import { moveStructureFocus, showStructureAsk, showStructureChild, showStructureChoice, showStructureFiles, showStructureLibrary, showStructurePopup, showStructureRootProperties, showStructureText, chooseStructureRoots, structureButton, structureCheck, structureCombo, structureField, structureIcon, structureLine, structurePath, structureRelative, structureRootsEditor, structureSame, structureShortPath } from './rocketbrainStructureControls.js';
import type { StructureHost, StructureLibraryRoot, StructureRow } from './rocketbrainStructureControls.js';

// BEGIN ROCKETBRAIN PROJECT STRUCTURE
// File > Project Structure… (Ctrl+Alt+Shift+S), its Create JAR from Modules and Select Main Class dialogs and the Build Artifact popup, laid
// out as IntelliJ IDEA 2026.3 shows them (_local/qa-0165-claude/orig-idea/pages-0293). What the Java engine can change is live: the SDKs, the
// project's SDK, language levels and source folders of plain Java projects, the content roots, dependencies and project libraries of modules
// with a module file (docs/desktop-05730-module-dependencies.md), and JAR artifacts. A Maven or Gradle module shows what its build file says,
// and a control without a Rocketbrain function shows the recorded state and is disabled.

export interface StructureArtifact {
	id: string; name: string; jarName?: string; moduleUri: string; allModules?: boolean; mainClass: string;
	libraryMode: 'copy' | 'extract'; includeTests: boolean; manifestDirectory: string; outputDirectory: string;
}
export type StructureFolderKind = 'source' | 'test' | 'resource' | 'testResource';
export interface StructureLibrary { name: string; path: string | null; scope?: string; module?: string }
export interface StructureRoot { path: string; kind: StructureFolderKind; generated?: boolean; prefix?: string; output?: string; missing?: boolean }
export interface StructureContent { path: string; roots: StructureRoot[]; excluded: string[]; patterns: string[] }
// A line of the Dependencies tab in the order of the module file. One with a `ref` is in the file already.
export interface StructureEntry {
	id: string; ref?: number; type: 'sdk' | 'source' | 'module' | 'library' | 'jars'; name?: string; library?: string; level?: string; scope?: string;
	exported?: boolean; roots?: StructureLibraryRoot[]; missing?: boolean;
}
export interface StructureProjectLibrary { id: string; project?: string; name: string; roots: StructureLibraryRoot[]; isNew?: boolean }
export interface StructureModule {
	id: string; uri: string; root: string; name: string; tool: string; jdk: string | null; languageLevel: string | null; ownLevel?: boolean;
	outputRoots: string[]; testOutputRoots?: string[]; excluded?: string[];
	sourceRoots: { path: string; name: string; scope: string; generated: boolean; unavailable: boolean; kind?: StructureFolderKind }[];
	libraries: StructureLibrary[]; facets?: { id: string; name: string }[];
	editableSources: boolean; revision: string; artifactRevision: string; artifacts: StructureArtifact[];
	// Of a module with a module file. The Java engine reads some modules together as one project: each is a `part` of it, and it is `merged`.
	file?: string; fileRevision?: string; project?: string; canDependOn?: string[]; contents?: StructureContent[]; entries?: StructureEntry[]; part?: string; merged?: boolean;
}
export interface StructureSdk { name: string; detail: string; path: string; major: number }
export interface StructureModel {
	name?: string; projects: StructureModule[]; restricted: boolean; problem: string | null; languageLevel?: string;
	sdks?: StructureSdk[]; projectSdk?: string; libraries?: StructureProjectLibrary[]; librariesRevision?: string; libraryProject?: string;
}
export interface StructureActions {
	execute<T>(command: string, request?: unknown): Promise<T>;
	downloadJdk(): Promise<StructureSdk | undefined>;
	refuse(title: string, detail: string): Promise<void>;
	// New Module and Import Module of the + list on the Modules page.
	createModule(id: 'new' | 'import'): void;
}

type StructureSection = 'project' | 'modules' | 'libraries' | 'facets' | 'artifacts' | 'sdks' | 'global' | 'problems';
// The categories of the left pane: name, center and height of its row as recorded.
const structureSections: readonly [StructureSection, string, number, number][] = [['project', 'Project', 110, 20], ['modules', 'Modules', 132, 24], ['libraries', 'Libraries', 156, 24],
	['facets', 'Facets', 180, 24], ['artifacts', 'Artifacts', 204, 24], ['sdks', 'SDKs', 245, 20], ['global', 'Global Libraries', 267, 24], ['problems', 'Problems', 308, 20]];

// The language levels of the original's list. Those without `true` are ones the Java engine has no option for: levels before 8, previews of a
// version that is not its newest, and the experimental one.
export const structureLevels: readonly [string, string, boolean][] = [
	['27', 'No new language features', true], ['27 (Preview)', 'Primitive types in patterns (5th preview)', false],
	['26', 'No new language features', true], ['26 (Preview)', 'Primitive types in patterns (4th preview)', false],
	['25', 'Compact source files, module imports', true], ['25 (Preview)', 'Primitive types in patterns (3rd preview)', false],
	['24', 'No new language features', true], ['24 (Preview)', 'Flexible constructor bodies, simple source files', false],
	['23', 'Markdown in documentation comments', true], ['23 (Preview)', 'Primitive types in patterns, implicit classes', false],
	['22', 'Unnamed variables and patterns', true], ['22 (Preview)', 'Statements before super(), string templates', false],
	['21', 'Record patterns, patterns in switch', true], ['21 (Preview)', 'String templates, unnamed classes', false],
	['20', 'No new language features', true], ['19', 'No new language features', true], ['18', 'Snippets in JavaDoc', true],
	['17', 'Sealed classes, strict floating point', true], ['16', 'Records, instanceof patterns', true], ['15', 'Text blocks', true],
	['14', 'Switch expressions', true], ['13', 'No new language features', true], ['12', 'No new language features', true],
	['11', 'var in lambda parameters', true], ['10', 'var for local variables', true], ['9', 'Modules, private interface methods', true],
	['8', 'Lambdas, type annotations', true], ['7', 'Diamonds, try-with-resources', false], ['6', '@Override for interface methods', false],
	['5', 'Generics, enums, autoboxing', false], ['1.4', 'assert', false], ['1.3', 'Plain old Java', false], ['X', 'Experimental features', false],
	...['20', '19', '18', '17'].map((level): [string, string, boolean] => [`${level} (Preview)`, 'Unsupported', false])];
const structureLevelGroups: Record<string, string> = { '27': 'Supported Versions', X: 'Experimental Versions', '20 (Preview)': 'Unsupported Versions' };
// The versions with long-term support stand out in the list.
const structureLongTerm = new Set(['25', '21', '17', '11', '8']);
const structureLevelText = (level: string): string => {
	const row = structureLevels.find(([name]) => name === level);
	return row ? `${row[0]} - ${row[1]}` : level;
};

// 'demo:jar', then 'demo:jar2': the names the original gives new JAR artifacts.
export function structureArtifactName(module: string, taken: readonly string[]): string {
	const used = new Set(taken.map(name => name.toLowerCase()));
	for (let count = 1; ; count++) {
		const name = `${module}:jar${count > 1 ? count : ''}`;
		if (!used.has(name.toLowerCase())) return name;
	}
}
const structureFileName = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[._-]+/, '') || 'project';
export function newStructureArtifact(module: StructureModule, name: string, values: { mainClass: string; extract: boolean; tests: boolean; manifest: string; all: boolean; project: string }): StructureArtifact {
	return { id: '', name, jarName: `${structureFileName(values.all ? values.project : module.name).slice(0, 80)}.jar`, moduleUri: module.uri, ...(values.all && { allModules: true }),
		mainClass: values.mainClass, libraryMode: values.extract ? 'extract' : 'copy', includeTests: values.tests, manifestDirectory: values.manifest || module.root,
		outputDirectory: `${module.root.replace(/[\\/]+$/, '')}\\out\\artifacts\\${name.replace(/[^\p{L}\p{N}]/gu, '_')}` };
}

interface StructureMainClass { name: string; module: string }
// Select Main Class: the classes with a main method, narrowed by what is typed.
function showStructureMainClass(host: StructureHost, classes: () => Promise<StructureMainClass[]>, current: string): Promise<string | undefined> {
	return showStructureChild<string>(host, { title: 'Select Main Class', width: 525, height: 447 }, (body, ok, finish) => {
		const tabs = host.element('div', 'rb-ps-tabs rb-ps-class-tabs'), byName = host.element('button', 'rb-ps-tab'), tree = host.element('button', 'rb-ps-tab');
		byName.type = tree.type = 'button'; byName.textContent = 'Search by Name'; tree.textContent = 'Project'; tree.disabled = true; byName.setAttribute('aria-selected', 'true');
		tabs.append(byName, tree);
		const outside = structureCheck(host, 'Include non-project items', false);
		outside.row.classList.add('rb-ps-class-outside');
		const search = structureField(host, 'Search by Name', '', { onInput: () => render() });
		search.box.classList.add('rb-ps-class-search'); search.box.prepend(structureIcon(host, 'search'));
		const list = host.element('div', 'rb-ps-class-list');
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Main classes');
		body.append(tabs, outside.row, search.box, list);
		let all: StructureMainClass[] = [], shown: StructureMainClass[] = [], selected = 0;
		const render = () => {
			const text = search.input.value.trim().toLowerCase();
			shown = all.filter(item => !text || item.name.toLowerCase().includes(text) || item.name.split('.').pop()!.toLowerCase().includes(text));
			selected = Math.max(0, Math.min(selected, shown.length - 1));
			list.replaceChildren(...shown.map((item, index) => {
				const row = host.element('div', 'rb-ps-class-row'), parts = item.name.split('.'), simple = parts.pop()!;
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selected));
				row.append(structureIcon(host, 'symbol-class/blue'), structureLine(host, 'rb-ps-class-name', parts.length ? `${simple} of ${parts.join('.')}` : simple), structureLine(host, 'rb-ps-class-module', item.module), structureIcon(host, 'folder-library'));
				row.addEventListener('mousedown', event => { event.preventDefault(); selected = index; render(); });
				row.addEventListener('dblclick', () => finish(item.name));
				return row;
			}));
			ok.disabled = !shown.length;
		};
		search.input.addEventListener('keydown', event => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' || !shown.length) return;
			selected = (selected + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
			event.preventDefault(); render();
			(list.children[selected] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
		});
		render();
		void classes().then(found => { all = found; selected = Math.max(0, found.findIndex(item => item.name === current)); render(); }, () => undefined);
		return { focus: search.input, read: () => shown[selected]?.name };
	});
}

interface StructureJarValues { module: StructureModule; all: boolean; mainClass: string; extract: boolean; manifest: string; tests: boolean }
function showStructureJarDialog(host: StructureHost, modules: readonly StructureModule[], actions: StructureActions, classes: (modules: readonly StructureModule[]) => Promise<StructureMainClass[]>): Promise<StructureJarValues | undefined> {
	return showStructureChild<StructureJarValues>(host, { title: 'Create JAR from Modules', width: 495, height: 365, help: true }, (body, ok) => {
		const values: StructureJarValues = { module: modules[0], all: modules.length > 1, mainClass: '', extract: true, manifest: '', tests: false };
		const place = (className: string, ...children: HTMLElement[]) => { const row = host.element('div', `rb-ps-jar-row ${className}`); row.append(...children); body.append(row); return row; };
		const moduleRow = place('rb-ps-jar-module'), mainRow = place('rb-ps-jar-main');
		const main = structureField(host, 'Main Class', '', { onInput: value => { values.mainClass = value.trim(); update(); }, browse: () => { void showStructureMainClass(host, () => classes(values.all ? modules : [values.module]), values.mainClass)
			.then(name => { if (name) { main.input.value = values.mainClass = name; update(); } }); } });
		mainRow.append(structureLine(host, 'rb-ps-label', 'Main Class:'), main.box);
		const heading = structureLine(host, 'rb-ps-section', 'JAR files from libraries');
		body.append(heading);
		const extract = structureCheck(host, 'extract to the target JAR', true, () => { values.extract = true; update(); }, 'radio');
		const copy = structureCheck(host, 'copy to the output directory and link via manifest', false, () => { values.extract = false; update(); }, 'radio');
		extract.input.name = copy.input.name = 'rb-ps-jar-libraries';
		place('rb-ps-jar-choice', extract.row); place('rb-ps-jar-choice', copy.row);
		const manifestLabel = place('rb-ps-jar-manifest-label', structureLine(host, 'rb-ps-label', 'Directory for META-INF/MANIFEST.MF:'));
		const manifest = structureField(host, 'Directory for META-INF/MANIFEST.MF', '', { onInput: value => { values.manifest = value.trim(); }, browse: () => { void actions.execute<{ directory: string } | null>('rocketbrain.java.projectStructure.pickDirectory',
			{ projectUri: values.module.uri, title: 'Select Path to Save MANIFEST.MF' }).then(picked => { if (picked?.directory) manifest.input.value = values.manifest = structurePath(picked.directory); }, error => actions.refuse('Cannot use this folder', String((error as Error)?.message ?? error))); } });
		place('rb-ps-jar-manifest', manifest.box);
		const tests = structureCheck(host, 'Include tests', false, checked => { values.tests = checked; });
		place('rb-ps-jar-tests', tests.row);
		const renderModule = () => {
			const combo = structureCombo(host, 'Module', values.all ? { text: '<All Modules>' } : { text: values.module.name, icon: 'folder-library' }, anchor => {
				void showStructurePopup(host, [...(modules.length > 1 ? [{ id: '', label: '<All Modules>' }] : []), ...modules.map(module => ({ id: module.uri, label: module.name, icon: 'folder-library' }))], anchor, { label: 'Module', selected: values.all ? '' : values.module.uri })
					.then(uri => { if (uri === undefined) return; values.all = uri === ''; values.module = modules.find(module => module.uri === uri) ?? modules[0]; renderModule(); moduleRow.querySelector('button')?.focus(); });
			});
			moduleRow.replaceChildren(structureLine(host, 'rb-ps-label', 'Module:'), combo);
		};
		// The manifest has something to hold once there is a main class or a class path.
		const update = () => {
			const needed = !values.extract || Boolean(values.mainClass);
			manifest.input.disabled = !needed; (manifest.box.querySelector('button') as HTMLButtonElement).disabled = !needed; manifestLabel.classList.toggle('rb-ps-off', !needed);
			ok.disabled = Boolean(values.mainClass) && !/^(?:[A-Za-z_$][\w$]*\.)*[A-Za-z_$][\w$]*$/.test(values.mainClass);
			if (needed && !manifest.input.value) manifest.input.value = values.manifest = structurePath(values.module.root);
		};
		renderModule(); update();
		return { focus: ok, read: () => values };
	});
}

interface StructureModuleDraft { level?: string; add: string[]; remove: string[]; contents?: StructureContent[]; entries?: StructureEntry[] }
const structureScopes: readonly string[] = ['Compile', 'Test', 'Runtime', 'Provided'];
const structureFixedLine = (entry: StructureEntry | undefined): boolean => entry?.type === 'sdk' || entry?.type === 'source';
// What Apply sends of a line, a content root and a library; the same text means nothing was changed.
const sentStructureRoots = (roots: readonly StructureLibraryRoot[]) => roots.map(root => ({ kind: root.kind, ...(root.path && { path: root.path }), ...(root.url && { url: root.url }), ...(root.recursive && { recursive: true }) }));
const sentStructureEntry = (entry: StructureEntry) => ({ ...(entry.ref !== undefined && { ref: entry.ref }), type: entry.type, ...(!structureFixedLine(entry) && { ...(entry.type !== 'library' && entry.name && { name: entry.name }), ...(entry.library && { library: entry.library }),
	scope: entry.scope ?? 'Compile', exported: entry.exported === true, ...(entry.type === 'jars' && { roots: sentStructureRoots(entry.roots ?? []) }) }) });
const sentStructureContent = (content: StructureContent) => ({ path: content.path, roots: content.roots.map(root => ({ path: root.path, kind: root.kind, generated: root.generated === true })), excluded: content.excluded, patterns: content.patterns });
const isStructureChange = (now: unknown, before: unknown): boolean => JSON.stringify(now) !== JSON.stringify(before);
/** Marks a folder of a content root, or takes its mark away. A source root that changes its kind stays a generated one. */
export function markStructureFolder(content: StructureContent, path: string, kind: StructureFolderKind | 'excluded' | undefined): StructureContent {
	const root = content.roots.find(item => structureSame(item.path, path)), roots = content.roots.filter(item => item !== root), excluded = content.excluded.filter(item => !structureSame(item, path));
	if (kind === 'excluded') return { ...content, roots, excluded: [...excluded, path] };
	if (!kind) return { ...content, roots, excluded };
	return { ...content, roots: root ? content.roots.map(item => item === root ? { ...item, kind } : item) : [...roots, { path, kind }], excluded };
}
interface StructureDraftArtifact extends StructureArtifact { key: string; changed?: boolean }
// The page that was open comes back the next time, as in the original.
let lastStructureSection: StructureSection = 'project';

export function openStructureDialog(host: StructureHost, actions: StructureActions, start?: { section?: StructureSection; artifact?: string; module?: string }): void {
	if (host.closeDialog) return;
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-dialog-backdrop rb-ps-backdrop'), dialog = host.element('div', 'rb-ps-dialog rb-ps-main');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'Project Structure');
	const body = host.element('div', 'rb-ps-body'), left = host.element('nav', 'rb-ps-left'), middle = host.element('div', 'rb-ps-middle'), details = host.element('div', 'rb-ps-details');
	const footer = host.element('div', 'rb-ps-footer'), shut = structureButton(host, 'Close', 'close', () => finish(), 'rb-ps-close');
	left.setAttribute('aria-label', 'Project structure categories');
	body.append(left, middle, details); dialog.append(structureLine(host, 'rb-ps-title', 'Project Structure'), shut, body, footer); backdrop.append(dialog); host.root.append(backdrop);
	const control = (text: string, className: string, run: () => void) => { const item = host.element('button', `rb-ps-button ${className}`); item.type = 'button'; item.textContent = text; item.addEventListener('click', run); return item; };
	const ok = control('OK', 'rb-ps-primary', () => { void apply(true); }), cancel = control('Cancel', '', () => finish()), applyButton = control('Apply', '', () => { void apply(false); });
	footer.append(structureButton(host, 'Help', 'question', undefined, 'rb-ps-help'), ok, cancel, applyButton);

	let model: StructureModel | undefined, section: StructureSection = start?.section ?? lastStructureSection, closed = false, busy = false, problem = '';
	const picked = new Map<StructureSection, string>(), trail: StructureSection[] = [], ahead: StructureSection[] = [];
	let moduleTab: 'Sources' | 'Paths' | 'Dependencies' = 'Sources', sdkTab = 'Classpath', folder = '', opened = new Set<string>(), layoutRow = '';
	// Modules and libraries whose rows are unfolded.
	const unfolded = new Set<string>();
	const folders = new Map<string, { name: string; path: string; folders: boolean }[]>(), contents = new Map<string, { classpath: string[]; sourcepath: string[] }>();
	let projectSdk: string | undefined, projectLevel: string | undefined, modules = new Map<string, StructureModuleDraft>(), addedSdks: StructureSdk[] = [], removedSdks: string[] = [];
	let artifacts: StructureDraftArtifact[] = [], removedArtifacts: { projectUri: string; id: string }[] = [], madeArtifacts = 0;
	// The project libraries as they are to be, the chosen line of the Dependencies tab, and the content root whose folders are shown.
	let libraries: StructureProjectLibrary[] = [], line = '', madeLines = 0, isApplied = false;
	const contentAt = new Map<string, string>(), libraryState = { row: '', closed: new Set<string>() };

	const finish = () => {
		if (closed || busy) return;
		closed = true; lastStructureSection = section;
		if (host.closeDialog === finish) host.closeDialog = undefined;
		backdrop.remove(); previous?.focus?.();
	};
	host.closeDialog = finish;

	const take = (next: StructureModel) => {
		model = next; projectSdk = projectLevel = undefined; modules = new Map(); addedSdks = []; removedSdks = []; removedArtifacts = [];
		artifacts = next.projects.flatMap(project => (project.artifacts ?? []).map(artifact => ({ ...artifact, key: `${project.uri}|${artifact.id}` })));
		libraries = (next.libraries ?? []).map(library => ({ ...library }));
		folders.clear();
	};
	const projects = () => model?.projects ?? [];
	// The modules of the Modules page, and the projects of the Java engine that artifacts are made of.
	const shownModules = () => projects().filter(module => !module.merged), builtProjects = () => projects().filter(module => !module.part);
	const sdks = () => [...(model?.sdks ?? []).filter(sdk => !removedSdks.some(path => structureSame(path, sdk.path))), ...addedSdks];
	const currentSdk = () => projectSdk ?? model?.projectSdk ?? '';
	const sdkAt = (path: string | null | undefined) => path ? sdks().find(sdk => structureSame(sdk.path, path)) : undefined;
	const levelOf = (sdk: StructureSdk | undefined) => sdk ? String(sdk.major) : '';
	// 'SDK default' is the version of the SDK itself.
	const resolvedLevel = () => (projectLevel ?? model?.languageLevel ?? '') || levelOf(sdkAt(currentSdk()));
	const savedLevel = () => (model?.languageLevel ?? '') || levelOf((model?.sdks ?? []).find(sdk => structureSame(sdk.path, model?.projectSdk ?? '')));
	const shownLevel = (module: StructureModule) => {
		const own = modules.get(module.uri)?.level;
		if (own !== undefined) return own;
		return module.editableSources && !module.ownLevel && module.languageLevel === savedLevel() ? '' : module.languageLevel ?? '';
	};
	const draftOf = (module: StructureModule) => { let draft = modules.get(module.uri); if (!draft) { draft = { add: [], remove: [] }; modules.set(module.uri, draft); } return draft; };
	const contentsOf = (module: StructureModule) => modules.get(module.uri)?.contents ?? module.contents ?? [];
	const entriesOf = (module: StructureModule) => modules.get(module.uri)?.entries ?? module.entries ?? [];
	const libraryOf = (entry: StructureEntry | undefined) => entry?.type === 'library' ? libraries.find(library => library.id === entry.library) : undefined;
	const structureRequest = () => {
		const changedModules = shownModules().filter(module => module.fileRevision).map(module => {
			const contents = contentsOf(module).map(sentStructureContent), entries = entriesOf(module).map(sentStructureEntry);
			return { uri: module.uri, revision: module.fileRevision, ...(isStructureChange(contents, (module.contents ?? []).map(sentStructureContent)) && { contents }), ...(isStructureChange(entries, (module.entries ?? []).map(sentStructureEntry)) && { entries }) };
		}).filter(change => 'contents' in change || 'entries' in change);
		const before = model?.libraries ?? [], sent = (library: StructureProjectLibrary) => ({ name: library.name.trim(), roots: sentStructureRoots(library.roots) });
		const changed = libraries.filter(library => { const old = before.find(item => item.id === library.id); return !old || isStructureChange(sent(library), sent(old)); })
			.map(library => ({ ...(library.isNew ? { key: library.id } : { id: library.id }), ...(library.project && { project: library.project }), ...sent(library) }));
		const removed = before.filter(library => !libraries.some(item => item.id === library.id)).map(library => library.id), hasLibraries = changed.length > 0 || removed.length > 0;
		return changedModules.length || hasLibraries ? { modules: changedModules, ...(hasLibraries && { libraries: { revision: model?.librariesRevision, changed, removed } }) } : undefined;
	};
	const sourceFolders = (module: StructureModule) => {
		const draft = modules.get(module.uri), kept = module.sourceRoots.filter(root => !root.unavailable && !draft?.remove.some(path => structureSame(path, root.path)));
		return [...kept.map(root => ({ path: root.path, kind: root.kind ?? (root.scope === 'test' ? 'test' : 'source') as StructureFolderKind, fixed: root.generated || root.scope === 'test' })),
			...(draft?.add ?? []).map(path => ({ path, kind: 'source' as StructureFolderKind, fixed: false }))];
	};
	const request = () => {
		const structure = structureRequest(), changes = builtProjects().filter(module => module.editableSources).map(module => {
			const draft = modules.get(module.uri), level = shownLevel(module) || resolvedLevel();
			return { uri: module.uri, revision: module.revision, add: draft?.add ?? [], remove: draft?.remove ?? [], ...(level && level !== module.languageLevel && { level }) };
		}).filter(change => change.add.length || change.remove.length || 'level' in change);
		const own = Object.fromEntries([...modules].filter(([uri, draft]) => draft.level !== undefined && (draft.level || projects().find(module => module.uri === uri)?.ownLevel)).map(([uri, draft]) => [uri, draft.level || null]));
		const changed = artifacts.filter(artifact => artifact.changed);
		const removed = removedSdks.filter(path => (model?.sdks ?? []).some(sdk => structureSame(sdk.path, path)));
		return { ...(changes.length && { modules: changes }), ...(structure && { structure }), ...(Object.keys(own).length && { ownLevels: own }),
			...(projectLevel !== undefined && projectLevel !== (model?.languageLevel ?? '') && { languageLevel: projectLevel }),
			...(projectSdk !== undefined && !structureSame(projectSdk, model?.projectSdk ?? '') && { sdk: projectSdk }),
			...((addedSdks.length || removed.length) && { sdks: { added: addedSdks.map(sdk => sdk.path), removed } }),
			...(removedArtifacts.length && { removedArtifacts }),
			...(changed.length && { artifacts: changed.map(({ key, changed: _, ...artifact }) => ({ projectUri: artifact.moduleUri, artifactRevision: projects().find(project => project.uri === artifact.moduleUri)?.artifactRevision, artifact })) }) };
	};
	const updateButtons = () => {
		const dirty = Boolean(model) && !model!.restricted && Object.keys(request()).length > 0;
		applyButton.disabled = busy || !dirty; ok.disabled = cancel.disabled = shut.disabled = busy;
		// There is nothing to cancel right after an Apply.
		cancel.textContent = isApplied && !dirty ? 'Close' : 'Cancel';
	};
	const refuse = (title: string, error: unknown) => actions.refuse(title, String((error as Error)?.message ?? error));
	async function apply(close: boolean): Promise<void> {
		if (busy || closed) return;
		const wanted = model && !model.restricted ? request() : {};
		if (!Object.keys(wanted).length) { if (close) finish(); return; }
		busy = true; updateButtons();
		try {
			const result = await actions.execute<{ status: string; message?: string; model?: StructureModel }>('rocketbrain.java.projectStructure.save', wanted);
			busy = false;
			if (closed) return;
			// New lines and libraries have another id in the answer: the chosen one stays by its place and by its name.
			const module = shownModules().find(item => item.uri === picked.get('modules')), place = module ? entriesOf(module).findIndex(entry => entry.id === line) : -1, library = libraries.find(item => item.id === picked.get('libraries'));
			if (result?.model) {
				take(result.model); isApplied = result.status === 'applied';
				line = shownModules().find(item => item.uri === module?.uri)?.entries?.[place]?.id ?? '';
				const same = library && libraries.find(item => item.project === library.project && item.name === library.name.trim());
				if (same) picked.set('libraries', same.id);
			}
			if (result?.status !== 'applied') await refuse('Cannot apply the changes', result?.message ?? 'The Java engine did not confirm the change.');
			else if (close) { finish(); return; }
		} catch (error) { busy = false; await refuse('Cannot apply the changes', error); }
		if (!closed) render();
	}

	const show = (next: StructureSection, remember = true) => {
		if (next === section) return;
		if (remember) { trail.push(section); ahead.length = 0; }
		section = next; render();
	};
	const step = (from: StructureSection[], to: StructureSection[]) => { const next = from.pop(); if (next) { to.push(section); show(next, false); } };
	const label = (text: string, className = '') => structureLine(host, `rb-ps-label ${className}`.trim(), text);
	const at = (className: string, ...children: (HTMLElement | undefined)[]) => { const row = host.element('div', className); row.append(...children.filter((item): item is HTMLElement => Boolean(item))); return row; };
	const empty = (text: string, className = 'rb-ps-empty') => structureLine(host, className, text);
	const tabs = (names: readonly string[], current: string, choose: (name: string) => void, className = '') => {
		const bar = host.element('div', `rb-ps-tabs ${className}`.trim());
		bar.setAttribute('role', 'tablist');
		for (const name of names) {
			const tab = host.element('button', 'rb-ps-tab');
			tab.type = 'button'; tab.textContent = name; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(name === current));
			tab.addEventListener('click', () => { choose(name); render(); [...details.querySelectorAll<HTMLElement>('[role="tab"]')].find(item => item.textContent === name)?.focus(); });
			bar.append(tab);
		}
		return bar;
	};

	// SDK lists: the project's combo box and the + of the SDKs page.
	const jdkRows: StructureRow[] = [{ id: 'download', label: 'Download JDK…', icon: 'cloud-download' }, { id: 'disk', label: 'Add JDK from disk…', icon: 'folder-opened' }];
	const addSdk = async (kind: string): Promise<StructureSdk | undefined> => {
		try {
			let sdk: StructureSdk | null | undefined;
			if (kind === 'disk') sdk = await actions.execute<StructureSdk | null>('rocketbrain.java.projectStructure.pickSdk');
			else sdk = await actions.downloadJdk();
			if (!sdk || closed) return undefined;
			const known = sdkAt(sdk.path);
			if (known) return known;
			removedSdks = removedSdks.filter(path => !structureSame(path, sdk!.path));
			const back = sdkAt(sdk.path);
			if (!back) addedSdks.push(sdk);
			return back ?? sdk;
		} catch (error) { if (!closed) await refuse('Cannot add this JDK', error); return undefined; }
	};
	const editSdk = (path: string | null) => { const sdk = sdkAt(path); if (sdk) picked.set('sdks', sdk.path); show('sdks'); };

	function renderLeft(): void {
		left.replaceChildren(at('rb-ps-history', structureButton(host, 'Back', 'arrow-left', trail.length ? () => step(trail, ahead) : undefined), structureButton(host, 'Forward', 'arrow-right', ahead.length ? () => step(ahead, trail) : undefined)),
			structureLine(host, 'rb-ps-heading rb-ps-heading-project', 'Project Settings'), structureLine(host, 'rb-ps-heading rb-ps-heading-platform', 'Platform Settings'), host.element('div', 'rb-ps-left-line'));
		for (const [id, name, center, height] of structureSections) {
			const row = host.element('div', 'rb-ps-category');
			row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(id === section)); row.textContent = name; row.tabIndex = id === section ? 0 : -1;
			// The body starts under the 41 px title bar.
			row.style.top = `${center - height / 2 - 41}px`; row.style.height = `${height}px`;
			row.addEventListener('click', () => { show(id); left.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(); });
			row.addEventListener('keydown', event => {
				const move = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0, next = structureSections[structureSections.findIndex(item => item[0] === id) + move];
				if (!move || !next) return;
				event.preventDefault(); show(next[0]); left.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
			});
			left.append(row);
		}
	}

	// The middle column: its toolbar and the rows of the page.
	interface Entry { id: string; name: string; icon?: string; level?: number; chevron?: boolean; line?: boolean }
	const unfold = (id: string) => { if (unfolded.has(id)) unfolded.delete(id); else unfolded.add(id); render(); };
	const renderMiddle = (tools: HTMLElement[], entries: Entry[], none = 'Nothing to show', menu?: (at: { x: number; y: number }) => void) => {
		const bar = at('rb-ps-tools', ...tools), list = host.element('div', 'rb-ps-list');
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', structureSections.find(item => item[0] === section)![1]); list.tabIndex = entries.length ? 0 : -1;
		if (!entries.length) list.append(empty(none, 'rb-ps-empty rb-ps-list-empty'));
		const current = picked.get(section);
		if (entries.length && !entries.some(entry => entry.id === current)) picked.set(section, entries[0].id);
		const choose = (id: string) => { if (picked.get(section) === id) return; picked.set(section, id); folder = ''; layoutRow = ''; line = ''; libraryState.row = ''; render(); middle.querySelector<HTMLElement>('.rb-ps-list')?.focus(); };
		if (menu && entries.length) list.addEventListener('contextmenu', event => { event.preventDefault(); menu({ x: event.clientX, y: event.clientY }); });
		for (const entry of entries) {
			const row = host.element('div', `rb-ps-row${entry.line ? ' rb-ps-row-line' : ''}`);
			row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(entry.id === picked.get(section))); row.title = entry.name;
			row.style.paddingLeft = `${4 + (entry.level ?? 0) * 18}px`;
			if (entry.chevron !== undefined) {
				const chevron = host.element('span', `rb-ps-chevron codicon codicon-chevron-${entry.chevron ? 'down' : 'right'}`);
				chevron.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); unfold(entry.id); });
				row.setAttribute('aria-expanded', String(entry.chevron)); row.addEventListener('dblclick', () => unfold(entry.id)); row.append(chevron);
			}
			if (entry.icon) row.append(structureIcon(host, entry.icon));
			row.append(structureLine(host, 'rb-ps-row-text', entry.name));
			row.addEventListener('mousedown', event => { event.preventDefault(); choose(entry.id); middle.querySelector<HTMLElement>('.rb-ps-list')?.focus(); });
			list.append(row);
		}
		list.addEventListener('keydown', event => {
			const index = entries.findIndex(entry => entry.id === picked.get(section));
			if ((event.key === 'ArrowRight' && entries[index]?.chevron === false) || (event.key === 'ArrowLeft' && entries[index]?.chevron)) { event.preventDefault(); unfold(entries[index].id); middle.querySelector<HTMLElement>('.rb-ps-list')?.focus(); return; }
			const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : undefined;
			if (next === undefined) return;
			event.preventDefault();
			if (entries[next]) choose(entries[next].id);
		});
		middle.replaceChildren(bar, list);
	};
	// The button that opens a + list, under itself.
	const plus = (rows: () => StructureRow[], title: string | undefined, chosen: (id: string) => void, name = 'Add') => {
		const button = structureButton(host, name, 'add', () => {
			const box = button.getBoundingClientRect();
			void showStructurePopup(host, rows(), { x: box.left, y: box.bottom }, { title, label: name }).then(id => { if (id !== undefined && !closed) chosen(id); });
		});
		return button;
	};

	function renderProject(): void {
		const sdk = sdkAt(currentSdk()), plain = projects().some(module => module.editableSources), output = projects()[0]?.outputRoots[0];
		const combo = structureCombo(host, 'SDK', sdk ? { text: sdk.name, detail: sdk.detail, icon: 'folder-library' } : { text: '<No SDK>', tone: 'error' }, model?.restricted ? undefined : anchor => {
			const rows: StructureRow[] = [{ id: '', label: '<No SDK>', icon: 'circle-slash', tone: 'error' }, ...sdks().map(item => ({ id: item.path, label: item.name, detail: item.detail, icon: 'folder-library' })), ...jdkRows.map((row, index) => ({ ...row, separator: index === 0 }))];
			void showStructurePopup(host, rows, anchor, { label: 'SDK', selected: sdk?.path ?? '' }).then(async id => {
				if (id === undefined || closed) return;
				const chosen = id === 'download' || id === 'disk' ? (await addSdk(id))?.path : id;
				if (chosen === undefined || closed) return;
				projectSdk = chosen; render(); details.querySelector<HTMLElement>('.rb-ps-combo')?.focus();
			});
		});
		const edit = control('Edit', 'rb-ps-edit', () => editSdk(currentSdk()));
		edit.disabled = !sdk;
		const level = projectLevel ?? model?.languageLevel ?? '';
		const levels = structureCombo(host, 'Language level', { text: level ? structureLevelText(level) : 'SDK default' }, plain && !model?.restricted ? anchor => {
			void chooseLevel('SDK default', level, anchor).then(id => { if (id === undefined) return; projectLevel = id; render(); details.querySelectorAll<HTMLElement>('.rb-ps-combo')[1]?.focus(); });
		} : undefined);
		const name = structureField(host, 'Name', model?.name ?? ''), compiler = structureField(host, 'Compiler output', output ? structurePath(output) : '', { browse: null });
		details.replaceChildren(structureLine(host, 'rb-ps-project-title', 'Project'), structureLine(host, 'rb-ps-hint rb-ps-project-note', 'Every module starts with these values. A module can have its own on the Modules page.'),
			at('rb-ps-project-row rb-ps-project-name', label('Name:'), name.box), at('rb-ps-project-row rb-ps-project-sdk', label('SDK:'), combo, edit), at('rb-ps-project-row rb-ps-project-level', label('Language level:'), levels),
			at('rb-ps-project-row rb-ps-project-output', label('Compiler output:'), compiler.box), structureLine(host, 'rb-ps-hint rb-ps-project-output-note', 'Where the modules put their compiled classes.'));
	}
	const chooseLevel = (first: string, selected: string, anchor: { x: number; y: number; width: number; above: number }) => showStructurePopup(host, [{ id: '', label: first },
		...structureLevels.map(([id, text, live]): StructureRow => ({ id, label: structureLevelText(id), disabled: !live, bold: structureLongTerm.has(id), ...(text === 'Unsupported' && { tone: 'error' }),
			...(structureLevelGroups[id] && { separator: true, heading: structureLevelGroups[id] }) }))], anchor, { label: 'Language level', selected });

	function renderModules(): void {
		// Facets are rows under their module, so then every module leaves room for the arrow.
		const tree = shownModules().some(module => module.facets?.length) ? 1 : 0;
		const entries: Entry[] = shownModules().flatMap(module => {
			const facets = module.facets ?? [], open = unfolded.has(module.uri);
			return [{ id: module.uri, name: module.name, icon: 'folder-library', level: facets.length ? 0 : tree, ...(facets.length && { chevron: open }) },
				...(open ? facets.map(facet => ({ id: `${module.uri}#${facet.id}`, name: facet.name, icon: 'extensions', level: tree + 1 })) : [])];
		});
		const dirty = Object.keys(request()).length > 0;
		renderMiddle([plus(() => [{ id: 'new', label: 'New Module', icon: 'folder-library', disabled: dirty || model?.restricted }, { id: 'import', label: 'Import Module', icon: 'sign-in', disabled: dirty || model?.restricted },
			{ id: 'groovy', label: 'Groovy', icon: 'extensions', separator: true, heading: 'Framework', disabled: true }, { id: 'kotlin', label: 'Kotlin', icon: 'extensions', disabled: true }], 'Add', id => { finish(); actions.createModule(id as 'new' | 'import'); }),
		structureButton(host, 'Remove Module', 'remove', undefined), structureButton(host, 'Copy', 'copy', undefined)], entries);
		const module = shownModules().find(item => picked.get('modules')?.split('#')[0] === item.uri);
		if (!module) { details.replaceChildren(); return; }
		const parts = moduleTab === 'Sources' ? sourcesTab(module) : moduleTab === 'Paths' ? pathsTab(module) : dependenciesTab(module);
		details.replaceChildren(at('rb-ps-name', label('Name:'), structureField(host, 'Name', module.name).box), tabs(['Sources', 'Paths', 'Dependencies'], moduleTab, name => { moduleTab = name as typeof moduleTab; }), ...parts);
	}

	const kindIcon: Record<StructureFolderKind | 'excluded', string> = { source: 'folder/blue', test: 'folder/green', resource: 'folder/purple', testResource: 'folder/olive', excluded: 'folder/orange' };
	function sourcesTab(module: StructureModule): HTMLElement[] {
		const level = shownLevel(module), live = module.editableSources && !model?.restricted, roots = sourceFolders(module), excluded = module.excluded ?? [];
		// Modules that the Java engine reads as one project have one language level.
		const levels = structureCombo(host, 'Language level', { text: level ? structureLevelText(level) : 'Project default' }, live && !module.part ? anchor => {
			void chooseLevel('Project default', level, anchor).then(id => { if (id === undefined) return; draftOf(module).level = id; render(); details.querySelector<HTMLElement>('.rb-ps-combo')?.focus(); });
		} : undefined);
		if (module.contents) return contentTab(module, levels, live);
		const root = module.root.replace(/[\\/]+$/, ''), chosen = roots.find(item => structureSame(item.path, folder)), selectedKind = chosen?.kind ?? (excluded.some(path => structureSame(path, folder)) ? 'excluded' : undefined);
		const unmark = (path: string) => { const draft = draftOf(module), added = draft.add.findIndex(item => structureSame(item, path)); if (added >= 0) draft.add.splice(added, 1); else draft.remove.push(path); render(); };
		const mark = (path: string) => { const draft = draftOf(module), back = draft.remove.findIndex(item => structureSame(item, path)); if (back >= 0) draft.remove.splice(back, 1); else draft.add.push(path); render(); };
		const marks = at('rb-ps-marks', label('Mark as:'));
		for (const [kind, name] of [['source', 'Sources'], ['test', 'Tests'], ['resource', 'Resources'], ['testResource', 'Test Resources'], ['excluded', 'Excluded']] as const) {
			const can = live && kind === 'source' && Boolean(folder) && !chosen?.fixed && (selectedKind === undefined || selectedKind === 'source');
			const button = host.element('button', 'rb-ps-mark');
			button.type = 'button'; button.disabled = !can; button.setAttribute('aria-pressed', String(Boolean(folder) && selectedKind === kind));
			button.append(structureIcon(host, folder ? kindIcon[kind] : 'folder'), structureLine(host, '', name));
			if (can) button.addEventListener('click', () => { if (chosen) unmark(folder); else mark(folder); details.querySelector<HTMLElement>('.rb-ps-folders')?.focus(); });
			marks.append(button);
		}
		const tree = folderTree(module, root, path => roots.find(item => structureSame(item.path, path))?.kind ?? (excluded.some(item => structureSame(item, path)) ? 'excluded' : undefined));
		const side = at('rb-ps-roots', addRootButton(),
			at('rb-ps-root-title', structureLine(host, 'rb-ps-root-path', structureShortPath(root)), structureButton(host, 'Remove content entry', 'close', undefined, 'rb-ps-mini')));
		for (const [kind, name] of rootGroups) {
			const rows = roots.filter(item => item.kind === kind);
			if (!rows.length) continue;
			side.append(structureLine(host, `rb-ps-root-group rb-ps-${kind}`, name), ...rows.map(item => at(`rb-ps-root-row rb-ps-${kind}`, structureLine(host, 'rb-ps-root-folder', structureRelative(root, item.path)), host.element('span', 'rb-ps-dots'),
				structureButton(host, 'Edit properties', 'edit', undefined, 'rb-ps-mini'), structureButton(host, unmarkTips[kind], 'close', live && kind === 'source' && !item.fixed ? () => unmark(item.path) : undefined, 'rb-ps-mini'))));
		}
		if (excluded.length) side.append(structureLine(host, 'rb-ps-root-group rb-ps-excluded', 'Excluded Folders'), ...excluded.map(path => at('rb-ps-root-row rb-ps-excluded', structureLine(host, 'rb-ps-root-folder', structureRelative(root, path)), host.element('span', 'rb-ps-dots'), structureButton(host, 'Include', 'close', undefined, 'rb-ps-mini'))));
		return [at('rb-ps-line rb-ps-level', label('Language level:'), levels), marks, at('rb-ps-sources', at('rb-ps-sources-left', tree,
			at('rb-ps-exclude', label('Exclude files:'), structureField(host, 'Exclude files', '').box), structureLine(host, 'rb-ps-hint rb-ps-exclude-note', excludeNote)), side)];
	}
	const excludeNote = 'Name patterns with ; between them: * stands for any characters, ? for one.';
	const rootGroups = [['source', 'Source Folders'], ['test', 'Test Source Folders'], ['resource', 'Resource Folders'], ['testResource', 'Test Resource Folders']] as const;
	// The tips of the root rows as IntelliJ IDEA 2026.3 showed them; the one of a test resource root was not seen (docs/desktop-03930-structure-module-file.md).
	const unmarkTips = { source: 'Unmark Source', test: 'Unmark Tests', resource: 'Unmark Resource', testResource: 'Unmark Test Resource' } as const;
	const addRootButton = (run?: () => void) => {
		const button = host.element('button', 'rb-ps-add-root');
		button.type = 'button'; button.disabled = !run; button.append(structureIcon(host, 'add'), structureLine(host, '', 'Add Content Root'));
		if (run) button.addEventListener('click', run);
		return button;
	};
	const kindNames = [['source', 'Sources'], ['test', 'Tests'], ['resource', 'Resources'], ['testResource', 'Test Resources'], ['excluded', 'Excluded']] as const;

	// The Sources tab of a module with a module file: its content roots with every kind of folder. The folders of the chosen content root are on
	// the left, and what is marked in each of them on the right.
	function contentTab(module: StructureModule, levels: HTMLElement, live: boolean): HTMLElement[] {
		const contents = contentsOf(module), current = contents.find(content => structureSame(content.path, contentAt.get(module.uri) ?? '')) ?? contents[0];
		const focusTree = () => details.querySelector<HTMLElement>('.rb-ps-folders')?.focus();
		// Typing in Exclude files changes the draft without drawing the page again, so a change always starts from the draft.
		const change = (path: string, next: (content: StructureContent) => StructureContent) => { draftOf(module).contents = contentsOf(module).map(content => structureSame(content.path, path) ? next(content) : content); };
		const mark = (kind: StructureFolderKind | 'excluded' | undefined, content = current, path = folder) => { change(content.path, item => markStructureFolder(item, path, kind)); render(); focusTree(); };
		const kindOf = (path: string) => current?.roots.find(root => structureSame(root.path, path))?.kind ?? (current?.excluded.some(item => structureSame(item, path)) ? 'excluded' : undefined);
		const chosen = folder ? kindOf(folder) : undefined, canMark = (kind: string) => live && Boolean(current && folder) && !(kind === 'excluded' && structureSame(folder, current.path));
		const marks = at('rb-ps-marks', label('Mark as:'));
		for (const [kind, name] of kindNames) {
			const button = host.element('button', 'rb-ps-mark');
			button.type = 'button'; button.disabled = !canMark(kind); button.setAttribute('aria-pressed', String(chosen === kind));
			button.append(structureIcon(host, folder ? kindIcon[kind] : 'folder'), structureLine(host, '', name));
			button.addEventListener('click', () => mark(chosen === kind ? undefined : kind));
			marks.append(button);
		}
		const newDirectory = async () => {
			const parent = folder, name = await showStructureText(host, { title: 'New Directory', label: 'Name', value: '' });
			if (!name || closed) return;
			const made = await actions.execute<{ directory: string }>('rocketbrain.java.projectStructure.newDirectory', { directory: parent, name });
			folders.clear(); opened.add(parent); folder = made.directory; render(); focusTree();
		};
		const menu = (place: { x: number; y: number }) => {
			void showStructurePopup(host, [...kindNames.map(([kind, name]): StructureRow => ({ id: kind, label: name, icon: kindIcon[kind], disabled: !canMark(kind) })), { id: 'new', label: 'New Directory…', separator: true, disabled: !live || !folder },
				{ id: 'view', label: 'Select Directory in Project View', detail: 'F4', disabled: true }], place, { label: 'Folder' }).then(id => {
				if (id === undefined || closed) return;
				if (id === 'new') { newDirectory().catch(error => refuse('Cannot make this directory', error)); return; }
				const kind = id as StructureFolderKind | 'excluded';
				mark(chosen === kind ? undefined : kind);
			});
		};
		const addContent = async () => {
			const [directory] = await showStructureFiles(host, actions, { title: 'Select Content Root Directory', note: 'Source folders in it are found and marked.', start: current?.path ?? module.root }) ?? [];
			if (!directory || closed) return;
			if (contentsOf(module).some(content => structureSame(content.path, directory))) throw Error(`${structurePath(directory)} is a content root of this module already.`);
			const found = await actions.execute<StructureRoot[]>('rocketbrain.java.projectStructure.sourceFolders', { directory });
			draftOf(module).contents = [...contentsOf(module), { path: directory, roots: found.map(({ path, kind }) => ({ path, kind })), excluded: [], patterns: [] }];
			contentAt.set(module.uri, directory); folder = ''; render(); focusTree();
		};
		const removeContent = async (content: StructureContent) => {
			if (!await showStructureAsk(host, { title: 'Remove Content Root', text: `Take ${structurePath(content.path)} out of the module ${module.name}? Its files stay on the disk.`, ok: 'Yes', cancel: 'No' }) || closed) return;
			draftOf(module).contents = contentsOf(module).filter(item => !structureSame(item.path, content.path)); contentAt.delete(module.uri); folder = ''; render();
		};
		const edit = async (content: StructureContent, root: StructureRoot) => {
			const values = await showStructureRootProperties(host, { isResource: root.kind === 'resource' || root.kind === 'testResource', value: root.prefix ?? root.output ?? '', generated: root.generated === true });
			if (values && !closed) { change(content.path, item => ({ ...item, roots: item.roots.map(one => structureSame(one.path, root.path) ? { ...one, generated: values.generated } : one) })); render(); }
		};
		const side = at('rb-ps-roots', addRootButton(live ? () => { addContent().catch(error => refuse('Cannot add this content root', error)); } : undefined));
		for (const content of contents) {
			const title = at('rb-ps-root-title', structureLine(host, 'rb-ps-root-path', structureShortPath(content.path)), structureButton(host, 'Remove content entry', 'close', live ? () => { void removeContent(content); } : undefined, 'rb-ps-mini')), part = at(content === current ? 'rb-ps-content' : 'rb-ps-content rb-ps-off', title);
			title.title = structurePath(content.path);
			title.addEventListener('mousedown', event => { if ((event.target as Element).closest('button') || content === current) return; event.preventDefault(); contentAt.set(module.uri, content.path); folder = ''; render(); focusTree(); });
			const row = (kind: StructureFolderKind | 'excluded', path: string, tip: string, root?: StructureRoot) => at(`rb-ps-root-row rb-ps-${root?.missing ? 'error' : kind}`, structureLine(host, 'rb-ps-root-folder', `${structureSame(path, content.path) ? '.' : structureRelative(content.path, path)}${root?.generated ? ' [generated]' : ''}`), host.element('span', 'rb-ps-dots'),
				...(root ? [structureButton(host, 'Edit properties', 'edit', live ? () => { void edit(content, root); } : undefined, 'rb-ps-mini')] : []), structureButton(host, tip, 'close', live ? () => mark(undefined, content, path) : undefined, 'rb-ps-mini'));
			for (const [kind, name] of rootGroups) {
				const rows = content.roots.filter(root => root.kind === kind);
				if (rows.length) part.append(structureLine(host, `rb-ps-root-group rb-ps-${kind}`, name), ...rows.map(root => row(kind, root.path, unmarkTips[kind], root)));
			}
			if (content.excluded.length) part.append(structureLine(host, 'rb-ps-root-group rb-ps-excluded', 'Excluded Folders'), ...content.excluded.map(path => row('excluded', path, 'Include')));
			side.append(part);
		}
		const tree = current ? folderTree(module, current.path.replace(/(?<!:)[\\/]+$/, ''), kindOf, menu) : at('rb-ps-folders', empty('Nothing to show'));
		const patterns = structureField(host, 'Exclude files', current?.patterns.join(';') ?? '', live && current ? { onInput: value => { change(current.path, content => ({ ...content, patterns: value.split(';').map(item => item.trim()).filter(Boolean) })); updateButtons(); } } : {});
		return [at('rb-ps-line rb-ps-level', label('Language level:'), levels), marks, at('rb-ps-sources', at('rb-ps-sources-left', tree, at('rb-ps-exclude', label('Exclude files:'), patterns.box), structureLine(host, 'rb-ps-hint rb-ps-exclude-note', excludeNote)), side)];
	}

	function folderTree(module: StructureModule, root: string, kindOf: (path: string) => StructureFolderKind | 'excluded' | undefined, menu?: (at: { x: number; y: number }) => void): HTMLElement {
		const tree = host.element('div', 'rb-ps-folders');
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Content root'); tree.tabIndex = 0;
		if (!opened.has(root)) opened.add(root);
		const load = (path: string) => {
			if (folders.has(path)) return;
			folders.set(path, []);
			void actions.execute<{ name: string; path: string; folders: boolean }[]>('rocketbrain.java.projectStructure.folders', { projectUri: module.uri, directory: path }).then(found => {
				if (closed || !Array.isArray(found)) return;
				folders.set(path, found);
				if (section === 'modules' && moduleTab === 'Sources') render();
			}, () => undefined);
		};
		const rows: { path: string; level: number; more: boolean }[] = [];
		const add = (name: string, path: string, level: number, more: boolean) => {
			const open = more && opened.has(path), kind = kindOf(path), row = host.element('div', 'rb-ps-folder');
			row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(level + 1)); row.setAttribute('aria-selected', String(Boolean(folder) && structureSame(folder, path)));
			if (more) row.setAttribute('aria-expanded', String(open));
			row.style.paddingLeft = `${1 + level * 19}px`;
			const chevron = host.element('span', `rb-ps-chevron${more ? ` codicon codicon-chevron-${open ? 'down' : 'right'}` : ''}`);
			row.append(chevron, structureIcon(host, kind ? kindIcon[kind] : 'folder'), structureLine(host, 'rb-ps-folder-name', name));
			chevron.addEventListener('mousedown', event => { if (!more) return; event.preventDefault(); event.stopPropagation(); toggle(path); });
			row.addEventListener('mousedown', event => { event.preventDefault(); folder = path; render(); details.querySelector<HTMLElement>('.rb-ps-folders')?.focus(); });
			row.addEventListener('dblclick', () => { if (more) toggle(path); });
			rows.push({ path, level, more }); tree.append(row);
			if (!open) return;
			load(path);
			for (const child of folders.get(path) ?? []) add(child.name, child.path, level + 1, child.folders);
		};
		const toggle = (path: string) => { if (opened.has(path)) opened.delete(path); else opened.add(path); render(); details.querySelector<HTMLElement>('.rb-ps-folders')?.focus(); };
		add(structurePath(root), root, 0, true);
		if (menu) tree.addEventListener('contextmenu', event => { event.preventDefault(); menu({ x: event.clientX, y: event.clientY }); });
		tree.addEventListener('keydown', event => {
			const index = rows.findIndex(row => folder && structureSame(row.path, folder)), row = rows[index];
			let next = index;
			if (event.key === 'ArrowDown') next = index + 1;
			else if (event.key === 'ArrowUp') next = index - 1;
			else if (event.key === 'Home') next = 0;
			else if (event.key === 'End') next = rows.length - 1;
			else if (event.key === 'ArrowRight' && row?.more && !opened.has(row.path)) { event.preventDefault(); toggle(row.path); return; }
			else if (event.key === 'ArrowRight' && row?.more) next = index + 1;
			else if (event.key === 'ArrowLeft' && row?.more && opened.has(row.path)) { event.preventDefault(); toggle(row.path); return; }
			else if (event.key === 'ArrowLeft' && row) { while (next > 0 && rows[next].level >= row.level) next--; }
			else return;
			event.preventDefault();
			if (!rows[next] || next === index) return;
			folder = rows[next].path; render();
			const focused = details.querySelector<HTMLElement>('.rb-ps-folders');
			focused?.focus(); focused?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
		});
		return tree;
	}

	const note = (text: string, className = '') => structureLine(host, `rb-ps-hint ${className}`.trim(), text);
	function pathsTab(module: StructureModule): HTMLElement[] {
		const own = module.tool !== 'java', main = module.outputRoots.find(path => !module.testOutputRoots?.includes(path)) ?? '', tests = module.testOutputRoots?.[0] ?? main;
		const inherit = structureCheck(host, 'Inherit project compile output path', !own, undefined, 'radio'), use = structureCheck(host, 'Use module compile output path', own, undefined, 'radio');
		const list = (name: string, tools: [string, string][]) => at('rb-ps-box', at('rb-ps-tools', ...tools.map(([text, icon]) => structureButton(host, `${text} ${name}`, icon, undefined))), empty('Nothing to show'));
		return [at('rb-ps-paths', structureLine(host, 'rb-ps-section', 'Compiler Output'), at('rb-ps-path-choice', inherit.row), at('rb-ps-path-choice', use.row),
			at('rb-ps-path-row', label('Output path:'), structureField(host, 'Output path', main ? structurePath(main) : '', { browse: null }).box), at('rb-ps-path-row', label('Test output path:'), structureField(host, 'Test output path', tests ? structurePath(tests) : '', { browse: null }).box),
			at('rb-ps-path-exclude', structureCheck(host, 'Exclude output paths', !own).row), label('JavaDoc:', 'rb-ps-box-label'), list('JavaDoc', [['Add', 'add'], ['Specify URL of', 'link'], ['Remove', 'remove']]),
			note('JavaDoc kept outside the module. It is shown before the comments in the sources.'), label('External Annotations:', 'rb-ps-box-label'), list('External Annotations', [['Add', 'add'], ['Remove', 'remove']]), note('Annotations for the module that are kept outside its sources.'))];
	}

	function dependenciesTab(module: StructureModule): HTMLElement[] {
		const sdk = sdkAt(module.jdk) ?? (module.jdk ? undefined : sdkAt(currentSdk())), inherited = Boolean(sdk && structureSame(sdk.path, model?.projectSdk ?? ''));
		// A changed project SDK counts for the modules that follow it.
		const shown = inherited || !sdk ? sdkAt(currentSdk()) ?? sdk : sdk;
		const combo = structureCombo(host, 'Module SDK', shown ? inherited || !module.jdk ? { text: 'Project SDK', detail: shown.name, icon: 'folder-library' } : { text: shown.name, detail: shown.detail, icon: 'folder-library' } : { text: '<No SDK>', tone: 'error' });
		const edit = control('Edit', 'rb-ps-edit', () => editSdk(shown?.path ?? null));
		edit.disabled = !shown;
		const sdkRow = at('rb-ps-line rb-ps-module-sdk', label('Module SDK:'), combo, edit), storage = at('rb-ps-line rb-ps-storage', label('Dependencies storage format:'), structureCombo(host, 'Dependencies storage format', { text: 'IntelliJ IDEA (.iml)' }));
		if (module.entries) return [sdkRow, dependencyTable(module, shown), storage];
		const table = host.element('div', 'rb-ps-dependencies');
		table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Dependencies');
		const head = at('rb-ps-dependency rb-ps-dependency-head', structureLine(host, '', 'Export'), structureLine(host, '', ''), structureLine(host, '', 'Scope'));
		const fixed = (icon: string, text: HTMLElement[]) => at('rb-ps-dependency', structureLine(host, '', ''), at('rb-ps-dependency-name', structureIcon(host, icon), ...text), structureLine(host, '', ''));
		table.append(head, ...(shown ? [fixed('folder-library', [structureLine(host, '', shown.name), structureLine(host, 'rb-ps-dim', `(${shown.detail})`)])] : [fixed('circle-slash', [structureLine(host, 'rb-ps-error', '<No SDK>')])]),
			fixed('folder-active', [structureLine(host, 'rb-ps-link', '<Module source>')]));
		for (const library of module.libraries) {
			const check = host.element('input', 'rb-ps-check-input');
			check.type = 'checkbox'; check.disabled = true; check.setAttribute('aria-label', `Export ${library.name}`);
			const row = at('rb-ps-dependency', at('rb-ps-dependency-export', check), at('rb-ps-dependency-name', structureIcon(host, library.module ? 'folder-library' : 'library'), structureLine(host, '', library.name)),
				at('rb-ps-dependency-scope', structureLine(host, '', library.scope ?? 'Compile'), structureIcon(host, 'chevron-down')));
			row.title = library.path ? structurePath(library.path) : library.name;
			table.append(row);
		}
		const add: StructureRow[] = [{ id: 'jar', label: '1  JARs or Directories…', icon: 'file-zip', disabled: true }, { id: 'library', label: '2  Library…', icon: 'library', disabled: true }, { id: 'module', label: '3  Module Dependency…', icon: 'folder-library', disabled: true }];
		return [sdkRow, at('rb-ps-box rb-ps-dependency-box', at('rb-ps-tools', plus(() => add, undefined, () => undefined), structureButton(host, 'Remove', 'remove', undefined), structureButton(host, 'Up', 'arrow-up', undefined),
			structureButton(host, 'Down', 'arrow-down', undefined), structureButton(host, 'Edit', 'edit', undefined)), table), storage];
	}

	const fileName = (path: string) => path.split(/[\\/]/).pop()!;
	const newLine = (values: Partial<StructureEntry> & { type: StructureEntry['type'] }): StructureEntry => ({ id: `new|${++madeLines}`, scope: 'Compile', exported: false, ...values });
	// The Dependencies tab of a module with a module file. The order of the lines is the order of the classpath.
	function dependencyTable(module: StructureModule, sdk: StructureSdk | undefined): HTMLElement {
		const live = !model?.restricted, entries = entriesOf(module), index = Math.max(0, entries.findIndex(entry => entry.id === line)), current: StructureEntry | undefined = entries[index], project = libraryOf(current);
		const focusTable = () => details.querySelector<HTMLElement>('.rb-ps-dependencies')?.focus();
		const change = (next: StructureEntry[], id = line) => { line = id; draftOf(module).entries = next; render(); focusTable(); };
		const replace = (entry: StructureEntry, values: Partial<StructureEntry>) => change(entries.map(item => item === entry ? { ...item, ...values } : item), entry.id);
		const canRemove = live && Boolean(current) && !structureFixedLine(current), canEdit = live && (current?.type === 'jars' || Boolean(project));
		const remove = () => { if (!canRemove) return; const next = entries.filter(entry => entry !== current); change(next, (next[index] ?? next[index - 1])?.id); };
		const move = (step: 1 | -1) => { if (!live || !entries[index + step]) return; const next = [...entries]; next.splice(index + step, 0, ...next.splice(index, 1)); change(next, current.id); };
		// What is added comes under the chosen line.
		const insert = (made: StructureEntry[]) => { if (made.length) change([...entries.slice(0, index + 1), ...made, ...entries.slice(index + 1)], made[0].id); };
		const failed = (error: unknown) => refuse('Cannot change the dependencies', error);
		const edit = async () => {
			if (!canEdit) return;
			const library = project ?? current, values = await showStructureLibrary(host, actions, { title: `Configure ${project ? 'Project' : 'Module'} Library`, name: library.name ?? '', roots: library.roots ?? [], level: project ? 'project' : 'module', start: module.root, check: name => project && libraryProblem(name, project), refuse: failed });
			if (!values || closed) return;
			if (project) { project.name = values.name; project.roots = values.roots; render(); focusTable(); } else replace(current, { name: values.name, roots: values.roots });
		};
		const navigate = () => {
			if (current?.type === 'sdk') editSdk(sdk?.path ?? null);
			else if (project) { picked.set('libraries', project.id); show('libraries'); }
			else if (current?.type === 'module') { const target = shownModules().find(item => item.project === module.project && item.name === current.name); if (target) { picked.set('modules', target.uri); line = ''; render(); focusTable(); } }
		};
		const canNavigate = current?.type === 'sdk' && Boolean(sdk) || Boolean(project) || current?.type === 'module' && !current.missing;
		const others = (module.canDependOn ?? []).filter(name => !entries.some(entry => entry.type === 'module' && entry.name === name)), unused = libraries.filter(library => library.project === module.project && !entries.some(entry => entry.library === library.id));
		const newLibrary = async () => {
			const box = details.querySelector('.rb-ps-dependency-box .rb-ps-tool')!.getBoundingClientRect();
			if (await showStructurePopup(host, libraryRows(live), { x: box.left, y: box.bottom }, { title: 'Select Library Type', label: 'Select Library Type' }) !== 'java') return;
			const roots = await chooseStructureRoots(host, actions, { title: 'Select Library Files', start: module.root });
			if (!roots || closed) return;
			const values = await showStructureLibrary(host, actions, { title: 'Configure Library', name: freeLibraryName(libraryNameOf(roots), module.project), roots, level: 'project', isNew: true, start: module.root,
				check: (name, level) => level === 'project' ? libraryProblem(name, { project: module.project }) : undefined, refuse: failed });
			if (!values || closed) return;
			insert([values.level === 'project' ? newLine({ type: 'library', library: makeLibrary(values.name, values.roots, module.project).id }) : newLine({ type: 'jars', ...(values.name && { name: values.name }), roots: values.roots })]);
		};
		const add = async (kind: string) => {
			if (kind === 'jar') {
				const roots = await chooseStructureRoots(host, actions, { title: 'Attach Files or Directories', start: module.root });
				if (!roots || closed) return;
				// Classes make a line each; with sources or documentation among them all belong to one library.
				insert((roots.every(root => root.kind === 'classes' || root.kind === 'jars') ? roots.map(root => [root]) : [roots]).map(own => newLine({ type: 'jars', roots: own })));
			} else if (kind === 'module') {
				const found = await showStructureChoice(host, { title: 'Choose Modules', label: 'Modules', many: true, rows: others.map(name => ({ id: name, label: name, icon: 'folder-library' })) });
				if (found && !closed) insert(found.ids.map(name => newLine({ type: 'module', name })));
			} else {
				const found = unused.length ? await showStructureChoice(host, { title: 'Choose Libraries', label: 'Libraries', many: true, ok: 'Add Selected', extra: 'New Library…', rows: unused.map((library, at) => ({ id: library.id, label: library.name, icon: 'library', ...(!at && { heading: 'Project Libraries' }) })) }) : { ids: [], isExtra: true };
				if (!found || closed) return;
				if (found.isExtra) await newLibrary(); else insert(found.ids.map(id => newLine({ type: 'library', library: id })));
			}
		};
		const addButton = plus(() => [{ id: 'jar', label: '1  JARs or Directories…', icon: 'file-zip', disabled: !live }, { id: 'library', label: '2  Library…', icon: 'library', disabled: !live }, { id: 'module', label: '3  Module Dependency…', icon: 'folder-library', disabled: !live || !others.length }], undefined, id => { add(id).catch(failed); });
		const table = host.element('div', 'rb-ps-dependencies');
		table.setAttribute('role', 'grid'); table.setAttribute('aria-label', 'Dependencies'); table.tabIndex = 0;
		table.append(at('rb-ps-dependency rb-ps-dependency-head', structureLine(host, '', 'Export'), structureLine(host, '', ''), structureLine(host, '', 'Scope')));
		for (const entry of entries) {
			const library = libraryOf(entry), roots = library?.roots ?? entry.roots ?? [], main = roots.find(root => root.kind === 'classes' || root.kind === 'jars') ?? roots[0], isGone = entry.missing || Boolean(main?.missing), path = main?.path ? structurePath(main.path) : main?.url ?? '';
			const name = library?.name || entry.name || (!path ? 'Empty library' : /\.(?:jar|zip)$/i.test(path) ? fileName(path) : path), text = entry.type === 'sdk' ? sdk ? [structureLine(host, '', sdk.name), structureLine(host, 'rb-ps-dim', `(${sdk.detail})`)] : [structureLine(host, 'rb-ps-error', '<No SDK>')]
				: entry.type === 'source' ? [structureLine(host, 'rb-ps-link', '<Module source>')] : [structureLine(host, isGone ? 'rb-ps-error' : '', name), ...(entry.type === 'jars' && !entry.name && name !== path && path ? [structureLine(host, 'rb-ps-dim', `(${path.replace(/[\\/][^\\/]*$/, '')})`)] : [])];
			const icon = entry.type === 'sdk' ? sdk ? 'folder-library' : 'circle-slash' : entry.type === 'source' ? 'folder-active' : entry.type === 'module' ? 'folder-library' : 'library', row = at('rb-ps-dependency');
			row.setAttribute('role', 'row'); row.setAttribute('aria-selected', String(entry === current));
			if (!structureFixedLine(entry)) row.title = path || name;
			const exported = structureCheck(host, '', entry.exported === true, live ? isOn => replace(entry, { exported: isOn }) : undefined).input, scope = host.element('button', 'rb-ps-scope');
			exported.setAttribute('aria-label', `Export ${name}`); scope.type = 'button'; scope.disabled = !live; scope.setAttribute('aria-label', `Scope of ${name}`); scope.setAttribute('aria-haspopup', 'listbox'); scope.append(structureLine(host, '', entry.scope ?? 'Compile'), structureIcon(host, 'chevron-down'));
			scope.addEventListener('click', () => { const box = scope.getBoundingClientRect(); void showStructurePopup(host, structureScopes.map(id => ({ id, label: id })), { x: box.left, y: box.bottom, width: box.width, above: box.top }, { label: 'Scope', selected: entry.scope ?? 'Compile' }).then(id => { if (id && !closed) replace(entry, { scope: id }); }); });
			for (const part of [exported, scope]) part.addEventListener('mousedown', event => event.stopPropagation());
			row.append(...(structureFixedLine(entry) ? [structureLine(host, '', ''), at('rb-ps-dependency-name', structureIcon(host, icon), ...text), structureLine(host, '', '')] : [at('rb-ps-dependency-export', exported), at('rb-ps-dependency-name', structureIcon(host, icon), ...text), scope]));
			row.addEventListener('mousedown', event => { event.preventDefault(); if (entry !== current) { line = entry.id; render(); } focusTable(); });
			row.addEventListener('dblclick', () => { edit().catch(failed); });
			table.append(row);
		}
		table.addEventListener('contextmenu', event => {
			event.preventDefault();
			void showStructurePopup(host, [{ id: 'edit', label: 'Edit…', disabled: !canEdit }, { id: 'remove', label: 'Remove', detail: 'Alt+Delete', disabled: !canRemove }, { id: 'navigate', label: 'Navigate', detail: 'F4', disabled: !canNavigate, separator: true }, { id: 'usages', label: 'Find Usages', detail: 'Alt+F7', disabled: true },
				{ id: 'analyze', label: 'Analyze This Dependency', disabled: true }, { id: 'copy', label: 'Copy to Module Libraries…', disabled: true }], { x: event.clientX, y: event.clientY }, { label: 'Dependency' })
				.then(id => { if (closed) return; if (id === 'edit') edit().catch(failed); else if (id === 'remove') remove(); else if (id === 'navigate') navigate(); });
		});
		const box = at('rb-ps-box rb-ps-dependency-box', at('rb-ps-tools', addButton, structureButton(host, 'Remove', 'remove', canRemove ? remove : undefined), structureButton(host, 'Up', 'arrow-up', live && index > 0 ? () => move(-1) : undefined),
			structureButton(host, 'Down', 'arrow-down', live && entries[index + 1] ? () => move(1) : undefined), structureButton(host, 'Edit', 'edit', canEdit ? () => { edit().catch(failed); } : undefined)), table);
		// The keys with Alt and F4 work from the buttons as well: the focus is there after a dialog of theirs.
		box.addEventListener('keydown', event => {
			const next = event.target !== table ? undefined : event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : undefined;
			if (event.altKey && event.key === 'Delete') remove();
			else if (event.altKey && event.key === 'Insert') addButton.click();
			else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) move(event.key === 'ArrowUp' ? -1 : 1);
			else if (event.key === 'F4') navigate();
			else if (next === undefined) return;
			else if (entries[next]) { line = entries[next].id; render(); focusTable(); details.querySelector('.rb-ps-dependency[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }
			event.preventDefault(); event.stopPropagation();
		});
		return box;
	}

	const libraryRows = (live: boolean): StructureRow[] => [{ id: 'java', label: 'Java', icon: 'library', disabled: !live }, { id: 'kotlin', label: 'Kotlin/JS', icon: 'library', disabled: true }, { id: 'maven', label: 'From Maven…', icon: 'library', disabled: true }];
	const isLibraryName = (name: string, project: string | undefined, except?: string) => libraries.some(library => library.id !== except && library.project === project && library.name.trim() === name);
	const libraryProblem = (name: string, library: { id?: string; project?: string }) => isLibraryName(name, library.project, library.id) ? `A library named ${name} is already in the project.` : undefined;
	// 'alpha', then 'alpha2': a library is named after the first file of its classes.
	const freeLibraryName = (name: string, project: string | undefined) => { let free = name; for (let count = 2; isLibraryName(free, project); count++) free = `${name}${count}`; return free; };
	const libraryNameOf = (roots: readonly StructureLibraryRoot[]) => fileName((roots.find(root => root.kind === 'classes') ?? roots[0])?.path?.replace(/[\\/]+$/, '') ?? '').replace(/\.(?:jar|zip)$/i, '') || 'library';
	const makeLibrary = (name: string, roots: StructureLibraryRoot[], project: string | undefined) => { const library: StructureProjectLibrary = { id: `new|${++madeLines}`, name, roots, isNew: true, ...(project && { project }) }; libraries.push(library); return library; };
	// Library lines go to the end of the chosen modules.
	const addToModules = async (library: StructureProjectLibrary) => {
		const without = shownModules().filter(module => module.entries && module.project === library.project && !entriesOf(module).some(entry => entry.library === library.id));
		if (!without.length) return;
		const found = await showStructureChoice(host, { title: 'Choose Modules', note: `The chosen modules get the library '${library.name}'.`, label: 'Modules', many: true, rows: without.map(module => ({ id: module.uri, label: module.name, icon: 'folder-library' })) });
		if (!closed) for (const module of without.filter(item => found?.ids.includes(item.uri))) draftOf(module).entries = [...entriesOf(module), newLine({ type: 'library', library: library.id })];
	};
	function renderLibraries(global: boolean): void {
		const live = !global && !model?.restricted && Boolean(model?.libraryProject), own = global ? [] : libraries, found = new Map<string, StructureLibrary>();
		// The libraries of a build tool, and of a folder without module files, are what the Java engine reports.
		if (!global) for (const library of builtProjects().filter(module => !module.entries && !module.merged).flatMap(module => module.libraries)) if (library.path && !library.module && !found.has(library.path.toLowerCase())) found.set(library.path.toLowerCase(), library);
		const chosen = own.find(library => library.id === picked.get(section)), start = model?.libraryProject ?? '', failed = (error: unknown) => refuse('Cannot change the libraries', error);
		const focusList = () => middle.querySelector<HTMLElement>('.rb-ps-list')?.focus();
		const create = async () => {
			const roots = await chooseStructureRoots(host, actions, { title: 'Select Library Files', start });
			if (!roots || closed) return;
			const library = makeLibrary(freeLibraryName(libraryNameOf(roots), start), roots, start);
			picked.set('libraries', library.id); libraryState.row = ''; render();
			await addToModules(library);
			if (!closed) { render(); focusList(); }
		};
		const remove = async (library: StructureProjectLibrary) => {
			const users = shownModules().filter(module => entriesOf(module).some(entry => entry.library === library.id));
			if (users.length && !await showStructureAsk(host, { title: 'Remove Library', text: `'${library.name}' is a dependency of ${users.map(module => module.name).join(', ')}. Remove it from there as well?`, ok: 'OK', cancel: 'Cancel' }) || closed) return;
			for (const module of users) draftOf(module).entries = entriesOf(module).filter(entry => entry.library !== library.id);
			const index = rows.findIndex(row => row.id === library.id), next = rows[index + 1] ?? rows[index - 1];
			libraries = libraries.filter(item => item !== library); libraryState.row = '';
			if (next) picked.set('libraries', next.id); else picked.delete('libraries');
			render(); focusList();
		};
		const copy = async (library: StructureProjectLibrary) => {
			const name = await showStructureText(host, { title: 'Copy Library', label: 'Name', value: freeLibraryName(library.name.trim(), library.project), check: value => libraryProblem(value, { project: library.project }) });
			if (!name || closed) return;
			picked.set('libraries', makeLibrary(name, library.roots.map(({ url: _, ...root }) => root.path ? root : { ...root, url: _ }), library.project).id); render(); focusList();
		};
		const run = (work: Promise<void>) => { work.catch(failed); };
		const rows = [...own.map(library => ({ id: library.id, name: library.name })), ...[...found.values()].map(library => ({ id: library.path!, name: library.name }))].sort((a, b) => a.name.localeCompare(b.name)).map(row => ({ ...row, icon: 'library' }));
		const menu = (place: { x: number; y: number }) => {
			const library = live ? libraries.find(item => item.id === picked.get(section)) : undefined, off = !library;
			void showStructurePopup(host, [{ id: 'new', label: 'New Project Library', rows: libraryRows(live), title: 'New Project Library', disabled: !live }, { id: 'delete', label: 'Delete', detail: 'Alt+Delete', disabled: off }, { id: 'copy', label: 'Copy…', disabled: off },
				{ id: 'global', label: 'Move to Global Libraries…', disabled: true, separator: true }, { id: 'modules', label: 'Add to Modules…', disabled: off }, { id: 'refresh', label: 'Refresh Library Roots', disabled: true }, { id: 'convert', label: 'Convert to Repository Library…', disabled: true }, { id: 'usages', label: 'Find Usages', detail: 'Alt+F7', disabled: true }], place, { label: 'Library' })
				.then(id => { if (closed) return; if (id === 'java') run(create()); else if (library && id === 'delete') run(remove(library)); else if (library && id === 'copy') run(copy(library)); else if (library && id === 'modules') run(addToModules(library).then(() => { if (!closed) { render(); focusList(); } })); });
		};
		renderMiddle([plus(() => libraryRows(live), global ? 'New Global Library' : 'New Project Library', () => run(create())), structureButton(host, 'Delete', 'remove', live && chosen ? () => run(remove(chosen)) : undefined), structureButton(host, 'Copy', 'copy', live && chosen ? () => run(copy(chosen)) : undefined)], rows, undefined, global ? undefined : menu);
		const list = middle.querySelector<HTMLElement>('.rb-ps-list'), current = own.find(item => item.id === picked.get(section));
		list?.addEventListener('keydown', event => { if (!live || !current || !event.altKey || event.key !== 'Delete') return; event.preventDefault(); event.stopPropagation(); run(remove(current)); });
		if (current) {
			// The first library of the list is chosen by the list itself, after its tools were made.
			if (!chosen && live) { renderLibraries(global); return; }
			const name = structureField(host, 'Name', current.name, live ? { onInput: value => { current.name = value; const text = middle.querySelector('[aria-selected="true"] .rb-ps-row-text'); if (text) text.textContent = value; updateButtons(); } } : {});
			details.replaceChildren(at('rb-ps-name', label('Name:'), name.box), ...structureRootsEditor(host, actions, { title: () => `Attach Files or Directories to Library '${current.name}'`, start: current.project ?? start, live, roots: () => current.roots, change: roots => { current.roots = roots; updateButtons(); }, refuse: failed, state: libraryState }));
			return;
		}
		const library = [...found.values()].find(item => item.path === picked.get(section));
		if (!library) { details.replaceChildren(empty('Select a library to view or edit its details here', 'rb-ps-empty rb-ps-details-empty')); return; }
		const tree = host.element('div', 'rb-ps-library'), leaf = (className: string, ...children: HTMLElement[]) => { const row = at(`rb-ps-folder ${className}`, ...children); row.setAttribute('role', 'treeitem'); tree.append(row); };
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Library roots');
		leaf('', structureLine(host, 'rb-ps-chevron codicon codicon-chevron-down', ''), structureIcon(host, 'folder/green'), structureLine(host, 'rb-ps-folder-name', 'Classes'));
		leaf('rb-ps-folder-child', structureIcon(host, 'file-zip'), structureLine(host, 'rb-ps-folder-name', structurePath(library.path!)));
		details.replaceChildren(at('rb-ps-name', label('Name:'), structureField(host, 'Name', library.name).box), at('rb-ps-tools rb-ps-library-tools', structureButton(host, 'Add', 'add', undefined), structureButton(host, 'Specify Documentation URL', 'link', undefined),
			structureButton(host, 'Exclude', 'new-folder', undefined), structureButton(host, 'Remove', 'remove', undefined)), tree);
	}

	function renderFacets(): void {
		const facets = shownModules().flatMap(module => (module.facets ?? []).map(facet => ({ ...facet, module })));
		const groups = [...new Set(facets.map(facet => facet.name))].sort();
		renderMiddle([plus(() => [{ id: 'kotlin', label: 'Kotlin', icon: 'extensions', disabled: true }], 'Add', () => undefined), structureButton(host, 'Delete', 'remove', undefined)], [
			...(groups.length ? groups.flatMap(name => [{ id: name, name }, ...facets.filter(facet => facet.name === name).map(facet => ({ id: `${facet.module.uri}#${facet.id}`, name: `${facet.name} (${facet.module.name})`, icon: 'extensions', level: 1 }))]) : [{ id: 'none', name: 'No facets are configured' }]),
			{ id: 'detection', name: 'Detection', line: true }]);
		const current = picked.get('facets');
		if (current === 'none') details.replaceChildren(structureLine(host, 'rb-ps-facets-hint', 'The \'+\' button adds a facet'));
		else if (current === 'detection') details.replaceChildren(at('rb-ps-detection', structureCheck(host, 'Enable framework detection', true).row), label('Exclude from detection:', 'rb-ps-detection-label'),
			at('rb-ps-tools rb-ps-detection-tools', structureButton(host, 'Add', 'add', undefined), structureButton(host, 'Remove', 'remove', undefined)), empty('Nothing to show', 'rb-ps-empty rb-ps-detection-empty'));
		else details.replaceChildren();
	}

	const mainClasses = async (wanted: readonly StructureModule[]): Promise<StructureMainClass[]> => {
		const found = await Promise.all(wanted.map(async module => {
			const names = await actions.execute<string[]>('rocketbrain.java.projectStructure.mainClasses', { projectUri: module.uri }).catch(() => []);
			return (Array.isArray(names) ? names : []).map(name => ({ name, module: module.name }));
		}));
		return found.flat();
	};
	const changeArtifact = (artifact: StructureDraftArtifact, values: Partial<StructureArtifact>) => { Object.assign(artifact, values, { changed: true }); updateButtons(); };
	function renderArtifacts(): void {
		const jar: StructureRow = { id: 'jar', label: 'JAR', icon: 'package', rows: [{ id: 'empty', label: 'Empty', disabled: true }, { id: 'modules', label: 'From modules with dependencies…', separator: true, disabled: model?.restricted || !builtProjects().length }] };
		const others = [['JLink', 'Run-time image (JLink)', false], ['javafx', 'JavaFx application', true], ['platform', 'Platform specific package', true], ['preloader', 'JavaFx preloader', false], ['other', 'Other', false]] as const;
		const remove = () => {
			const index = artifacts.findIndex(item => item.key === picked.get('artifacts')), artifact = artifacts[index];
			if (!artifact) return;
			artifacts.splice(index, 1);
			if (artifact.id) removedArtifacts.push({ projectUri: artifact.moduleUri, id: artifact.id });
			picked.delete('artifacts'); render();
		};
		renderMiddle([plus(() => [jar, ...others.map(([id, name, more]) => ({ id, label: name, icon: 'package', disabled: true, ...(more && { rows: [] }) }))], 'Add', id => {
			if (id !== 'modules') return;
			void showStructureJarDialog(host, builtProjects(), actions, mainClasses).then(values => {
				if (!values || closed) return;
				const project = model?.name || builtProjects()[0].name, name = structureArtifactName(values.all ? project : values.module.name, artifacts.map(item => item.name));
				const artifact = newStructureArtifact(values.module, name, { mainClass: values.mainClass, extract: values.extract, tests: values.tests, manifest: values.manifest, all: values.all, project });
				const key = `new|${++madeArtifacts}`;
				artifacts.push({ ...artifact, key, changed: true }); picked.set('artifacts', key); render();
			});
		}), structureButton(host, 'Remove', 'remove', artifacts.length && !model?.restricted ? remove : undefined), structureButton(host, 'Copy', 'copy', undefined)], artifacts.map(item => ({ id: item.key, name: item.name, icon: 'package' })));
		const artifact = artifacts.find(item => item.key === picked.get('artifacts'));
		if (!artifact) { details.replaceChildren(); return; }
		const live = !model?.restricted, owner = projects().find(module => module.uri === artifact.moduleUri), file = artifact.jarName || `${artifact.name}.jar`;
		const name = structureField(host, 'Name', artifact.name, live ? { onInput: value => { changeArtifact(artifact, { name: value }); const row = middle.querySelector('[aria-selected="true"] .rb-ps-row-text'); if (row) row.textContent = value; } } : {});
		const output = structureField(host, 'Output directory', structurePath(artifact.outputDirectory), live ? { onInput: value => changeArtifact(artifact, { outputDirectory: value.trim() }), browse: () => { void actions.execute<{ directory: string } | null>('rocketbrain.java.projectStructure.pickDirectory',
			{ projectUri: artifact.moduleUri, title: 'Output Directory' }).then(found => { if (found?.directory) { changeArtifact(artifact, { outputDirectory: found.directory }); render(); } }, error => refuse('Cannot use this folder', error)); } } : { browse: null });
		// What the build puts where: one JAR with everything inside, or the JAR with a lib folder beside it.
		const sources = artifact.allModules ? builtProjects() : moduleClosure(owner), libraries = [...new Map(sources.flatMap(module => module.libraries).filter(library => library.path && !library.module && (library.scope !== 'Test' || artifact.includeTests)).map(library => [library.path!.toLowerCase(), library.path!])).values()];
		const copy = artifact.libraryMode === 'copy' && libraries.length > 0, base = copy ? 1 : 0, tree = host.element('div', 'rb-ps-layout-tree');
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Output Layout'); tree.tabIndex = 0;
		const row = (id: string, level: number, icon: string, text: string, detail?: string) => {
			const item = at('rb-ps-folder', structureIcon(host, icon), structureLine(host, 'rb-ps-folder-name', text), detail ? structureLine(host, 'rb-ps-dim', detail) : undefined);
			item.setAttribute('role', 'treeitem'); item.setAttribute('aria-selected', String(layoutRow === id)); item.style.paddingLeft = `${4 + level * 18}px`;
			item.addEventListener('mousedown', event => { event.preventDefault(); layoutRow = id; render(); details.querySelector<HTMLElement>('.rb-ps-layout-tree')?.focus(); });
			tree.append(item);
		};
		const simple = (path: string) => path.split(/[\\/]/).pop()!;
		if (copy) row('root', 0, 'output', '<output root>');
		row('jar', base, 'file-zip', file);
		if (artifact.libraryMode === 'extract') for (const path of libraries) row(path, base + 1, 'folder-library', `Extracted '${simple(path)}/'`, `(${structurePath(path.replace(/[\\/][^\\/]*$/, '')).replace(/\\/g, '/')})`);
		for (const module of sources) {
			row(module.uri, base + 1, 'folder-library', `'${module.name}' compile output`);
			if (artifact.includeTests) row(`${module.uri}#test`, base + 1, 'folder-library', `'${module.name}' test compile output`);
		}
		if (copy) { row('lib', base, 'folder', 'lib'); for (const path of libraries) row(path, base + 1, 'library', simple(path), `(${structurePath(path.replace(/[\\/][^\\/]*$/, '')).replace(/\\/g, '/')})`); }
		const available = host.element('div', 'rb-ps-available');
		available.setAttribute('role', 'tree'); available.setAttribute('aria-label', 'Available Elements');
		for (const module of builtProjects()) {
			const own = module.libraries.filter(library => library.path && !library.module), open = unfolded.has(`element|${module.uri}`), item = at('rb-ps-folder', structureLine(host, `rb-ps-chevron codicon codicon-chevron-${open ? 'down' : 'right'}`, ''), structureIcon(host, 'folder-library'), structureLine(host, 'rb-ps-folder-name', module.name));
			item.setAttribute('role', 'treeitem'); item.setAttribute('aria-expanded', String(open));
			item.addEventListener('mousedown', event => { event.preventDefault(); unfold(`element|${module.uri}`); });
			available.append(item);
			if (open) for (const library of own) { const child = at('rb-ps-folder', structureIcon(host, 'library'), structureLine(host, 'rb-ps-folder-name', library.name), structureLine(host, 'rb-ps-dim', '(Project Library)')); child.style.paddingLeft = '40px'; child.setAttribute('role', 'treeitem'); available.append(child); }
		}
		const manifest = layoutRow === 'jar' ? at('rb-ps-manifest', label(`'${file}' manifest properties:`)) : undefined;
		if (manifest) {
			const main = structureField(host, 'Main Class', artifact.mainClass, live ? { onInput: value => changeArtifact(artifact, { mainClass: value.trim() }), browse: () => { void showStructureMainClass(host, () => mainClasses(sources), artifact.mainClass).then(value => { if (value) { changeArtifact(artifact, { mainClass: value }); render(); } }); } } : { browse: null });
			manifest.append(at('rb-ps-manifest-row', label('Manifest File:'), structureField(host, 'Manifest File', `${structurePath(artifact.manifestDirectory).replace(/[\\/]+$/, '')}\\META-INF\\MANIFEST.MF`, { browse: null }).box), at('rb-ps-manifest-row', label('Main Class:'), main.box),
				at('rb-ps-manifest-row', label('Class Path:'), structureField(host, 'Class Path', copy ? libraries.map(path => `lib/${simple(path)}`).join(' ') : '', { browse: null }).box));
		}
		const layoutTools = at('rb-ps-tools rb-ps-layout-tools', ...([['Create Directory', 'new-folder'], ['Create Archive', 'file-zip'], ['Add Copy of', 'add'], ['Remove', 'remove'], ['Sort Elements by Names and Types', 'list-ordered'], ['Move Up', 'arrow-up'], ['Move Down', 'arrow-down']] as const).map(([text, icon]) => structureButton(host, text, icon, undefined)));
		layoutTools.children[4].setAttribute('aria-pressed', 'true');
		const more = control('...', 'rb-ps-more', () => undefined);
		more.disabled = true; more.setAttribute('aria-label', 'Options for the shown elements');
		details.replaceChildren(at('rb-ps-artifact-name', label('Name:'), name.box, label('Type:'), structureCombo(host, 'Type', { text: 'JAR', icon: 'package' })), at('rb-ps-artifact-output', label('Output directory:'), output.box),
			at('rb-ps-artifact-build', structureCheck(host, 'Include in project build', false).row), tabs(['Output Layout'], 'Output Layout', () => undefined, 'rb-ps-artifact-tabs'),
			at('rb-ps-layout', at('rb-ps-layout-left', layoutTools, tree, manifest), at('rb-ps-layout-right', at('rb-ps-available-title', structureLine(host, '', 'Available Elements'), structureIcon(host, 'question')), available)),
			at('rb-ps-layout-foot', structureCheck(host, 'Show content of elements', false).row, more));
	}
	// The module with the modules it depends on, as the build collects them.
	const moduleClosure = (module: StructureModule | undefined): StructureModule[] => {
		const found = module ? [module] : [];
		for (const item of found) for (const library of item.libraries) { const needed = library.module && projects().find(other => other.id === library.module); if (needed && !found.includes(needed)) found.push(needed); }
		return found;
	};

	function renderSdks(): void {
		const list = sdks(), remove = () => {
			const path = picked.get('sdks'), index = list.findIndex(sdk => sdk.path === path);
			if (index < 0) return;
			const added = addedSdks.findIndex(sdk => sdk.path === path);
			if (added >= 0) addedSdks.splice(added, 1); else removedSdks.push(path!);
			const next = list[index + 1] ?? list[index - 1];
			if (next) picked.set('sdks', next.path); else picked.delete('sdks');
			// A project whose SDK is gone has none.
			if (structureSame(currentSdk(), path!)) projectSdk = '';
			render();
		};
		renderMiddle([plus(() => jdkRows, undefined, id => { void addSdk(id).then(sdk => { if (sdk && !closed) { picked.set('sdks', sdk.path); render(); } }); }, 'Add New SDK'), structureButton(host, 'Remove SDK', 'remove', list.length && !model?.restricted ? remove : undefined)],
			list.map(sdk => ({ id: sdk.path, name: sdk.name, icon: 'folder-library' })));
		const sdk = list.find(item => item.path === picked.get('sdks'));
		if (!sdk) { details.replaceChildren(); return; }
		if (!contents.has(sdk.path)) {
			contents.set(sdk.path, { classpath: [], sourcepath: [] });
			void actions.execute<{ classpath: string[]; sourcepath: string[] }>('rocketbrain.java.projectStructure.sdkContents', { path: sdk.path }).then(found => { if (found && !closed) { contents.set(sdk.path, found); if (section === 'sdks') render(); } }, () => undefined);
		}
		const found = contents.get(sdk.path)!, rows = sdkTab === 'Classpath' ? found.classpath : sdkTab === 'Sourcepath' ? found.sourcepath : [], items = host.element('div', 'rb-ps-sdk-list');
		items.setAttribute('role', 'listbox'); items.setAttribute('aria-label', sdkTab); items.tabIndex = 0;
		if (!rows.length) items.append(empty('Nothing to show'));
		for (const path of rows) { const row = at('rb-ps-sdk-row', structureIcon(host, sdkTab === 'Classpath' && path.includes('!') ? 'folder-library' : 'file-zip'), structureLine(host, '', structurePath(path))); row.setAttribute('role', 'option'); items.append(row); }
		details.replaceChildren(at('rb-ps-name', label('Name:'), structureField(host, 'Name', sdk.name).box), at('rb-ps-name rb-ps-sdk-home', label('JDK home path:'), structureField(host, 'JDK home path', structurePath(sdk.path), { readonly: true }).box),
			tabs(['Classpath', 'Sourcepath', 'Annotations', 'Documentation Paths'], sdkTab, name => { sdkTab = name; }, 'rb-ps-sdk-tabs'), at('rb-ps-tools rb-ps-sdk-tools', structureButton(host, 'Add', 'add', undefined), structureButton(host, 'Remove', 'remove', undefined),
				...(sdkTab === 'Documentation Paths' ? [structureButton(host, 'Specify URL', 'link', undefined)] : [])), items);
	}

	function render(): void {
		if (closed) return;
		// The same control keeps the focus when its part is drawn again.
		const focused = document.activeElement as HTMLElement | null, place = [left, middle, details].find(item => focused && item.contains(focused));
		const stops = () => [...(place?.querySelectorAll<HTMLElement>('button, input, [tabindex]') ?? [])], name = focused?.getAttribute('aria-label'), order = stops().indexOf(focused!);
		const scroll = new Map([...dialog.querySelectorAll<HTMLElement>('.rb-ps-folders, .rb-ps-list, .rb-ps-sdk-list, .rb-ps-roots, .rb-ps-dependencies')].map(item => [item.className, item.scrollTop]));
		renderLeft();
		const wide = section === 'project' || section === 'problems';
		middle.hidden = wide; details.className = `rb-ps-details rb-ps-details-${section}`;
		if (!model) { middle.replaceChildren(); details.replaceChildren(problem ? empty(problem, 'rb-ps-empty rb-ps-details-empty') : host.element('span', '')); }
		else if (section === 'project') renderProject();
		else if (section === 'modules') renderModules();
		else if (section === 'libraries' || section === 'global') renderLibraries(section === 'global');
		else if (section === 'facets') renderFacets();
		else if (section === 'artifacts') renderArtifacts();
		else if (section === 'sdks') renderSdks();
		// What kept the projects from loading belongs on the page for problems.
		else details.replaceChildren(...(model.problem ? [structureLine(host, 'rb-ps-problem', model.problem)] : []));
		// The end of a long path says more than its start.
		for (const input of details.querySelectorAll<HTMLInputElement>('.rb-ps-field-browse > .rb-ps-input')) input.scrollLeft = input.scrollWidth;
		for (const item of dialog.querySelectorAll<HTMLElement>('.rb-ps-folders, .rb-ps-list, .rb-ps-sdk-list, .rb-ps-roots, .rb-ps-dependencies')) item.scrollTop = scroll.get(item.className) ?? 0;
		if (place === left) left.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
		else if (place && !place.contains(document.activeElement)) (stops().find(item => name && item.getAttribute('aria-label') === name) ?? stops()[order])?.focus();
		updateButtons();
	}
	const markKeys: Record<string, number> = { KeyS: 0, KeyT: 1, KeyE: 4 };
	dialog.addEventListener('keydown', event => {
		const mark = event.altKey && !event.ctrlKey && !event.shiftKey ? details.querySelectorAll<HTMLButtonElement>('.rb-ps-mark')[markKeys[event.code]] : undefined;
		if (mark) mark.click();
		else if (event.key === 'Escape') finish();
		else if (event.key === 'Tab') moveStructureFocus(dialog, event.shiftKey);
		else if (event.key === 'Enter' && (event.target as HTMLElement).tagName !== 'BUTTON') void apply(true);
		else { event.stopPropagation(); return; }
		event.preventDefault(); event.stopPropagation();
	});
	render();
	left.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
	void actions.execute<StructureModel>('rocketbrain.java.projectStructure.open').then(next => {
		if (closed) return;
		if (!next || !Array.isArray(next.projects)) throw Error('The Java projects could not be read.');
		take(next);
		const artifact = start?.artifact && artifacts.find(item => item.id === start.artifact);
		if (artifact) picked.set('artifacts', artifact.key);
		if (start?.module && shownModules().some(item => item.uri === start.module)) { picked.set('modules', start.module); moduleTab = 'Sources'; }
		render();
	}).catch(error => { if (!closed) { problem = String((error as Error)?.message ?? error); render(); } });
}

// Build > Build Artifacts…: the artifacts, each with Build, Rebuild, Clean and Edit… behind it. With one artifact its actions are open at once.
export async function showBuildArtifacts(host: StructureHost, actions: StructureActions, report: (message: string) => void): Promise<void> {
	if (host.closeDialog) return;
	const model = await actions.execute<StructureModel>('rocketbrain.java.projectStructure.open');
	const artifacts = (model?.projects ?? []).flatMap(project => (project.artifacts ?? []).map(artifact => ({ projectUri: project.uri, artifact })));
	if (!artifacts.length) { openStructureDialog(host, actions, { section: 'artifacts' }); return; }
	const view = host.root.ownerDocument.defaultView;
	const work = (id: string): StructureRow[] => [{ id: `build|${id}`, label: 'Build' }, { id: `rebuild|${id}`, label: 'Rebuild' }, { id: `clean|${id}`, label: 'Clean' }, { id: `edit|${id}`, label: 'Edit…' }];
	const rows: StructureRow[] = [...(artifacts.length > 1 ? [{ id: 'all', label: 'All Artifacts', title: 'Action', rows: work('') }] : []),
		...artifacts.map(({ artifact }) => ({ id: artifact.id, label: artifact.name, icon: 'package', title: 'Action', rows: work(artifact.id) }))];
	const chosen = await showStructurePopup(host, rows, { x: (view?.innerWidth ?? 1024) / 2, y: (view?.innerHeight ?? 768) / 2, center: true }, { title: 'Build Artifact', label: 'Build Artifact', open: artifacts.length === 1 });
	if (!chosen) return;
	const [action, id] = chosen.split('|');
	if (action === 'edit') { openStructureDialog(host, actions, { section: 'artifacts', artifact: id }); return; }
	for (const { projectUri, artifact } of artifacts.filter(item => !id || item.artifact.id === id)) {
		try {
			const result = await actions.execute<{ file?: string }>('rocketbrain.java.projectStructure.buildArtifact', { projectUri, artifactId: artifact.id, action });
			report(result?.file ? `Built ${structurePath(result.file)}` : `Cleaned ${artifact.name}`);
		} catch (error) { await actions.refuse(`Cannot ${action} '${artifact.name}'`, String((error as Error)?.message ?? error)); return; }
	}
}
// END ROCKETBRAIN PROJECT STRUCTURE
