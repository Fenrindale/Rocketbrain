import { gitChoice, gitDialog, gitInput, gitPart, showGitAsk } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN PROJECT WIZARD
// New Project and New Module as IntelliJ IDEA 2026.3 shows them (docs/desktop-03370-new-project.md): the kinds on the left with a
// search field above them, the page of the chosen kind on the right, and Create below. The extension writes the files
// (src/java/new-project-vscode.js, src/java/new-module-vscode.js); the window only asks and tells what is wrong with a field.

export type WizardBuild = 'intellij' | 'maven' | 'gradle';
export interface WizardJdk { name: string; detail: string; path: string; release?: number }
export interface WizardParent { id: string; tool: 'maven' | 'gradle'; name: string }
export interface WizardTemplate { id: string; name: string; description?: string }
export interface WizardFacts {
	jdks: WizardJdk[]; groovy: [string, number][]; gradle: [string, number][]; buildSystem: WizardBuild; gradleDsl: 'kotlin' | 'groovy'; groupId: string;
	addSampleCode: boolean; createGitRepository: boolean; kind?: string; gradleVersion?: string; endpoint?: string; parent: string; templates?: WizardTemplate[];
	root?: string; parents?: WizardParent[]; under?: string; projectJdk?: string;
}
export interface WizardMade { status: string; location?: string; message?: string; problem?: string; code?: string }
interface WizardNamed { id: string; name: string }
export interface SpringMetadata {
	endpoint?: string; bootVersion?: string; defaults: Record<string, string>; types: WizardNamed[]; bootVersions: WizardNamed[]; javaVersions: WizardNamed[]; languages: WizardNamed[]; packaging: WizardNamed[];
	configurationFormats: WizardNamed[]; dependencies: (WizardNamed & { description?: string; group?: string })[];
}
export interface ProjectWizardHost extends GitDialogHost {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	downloadJdk(): Promise<string | undefined>;
}
type WizardKind = { id: string; label: string; icon: string; group: string; off?: boolean; template?: WizardTemplate };
export type WizardAnswer = { request: Record<string, unknown>; made: WizardMade };

// The kinds of IntelliJ IDEA Ultimate's list. Those without a page here keep their place and are dimmed.
const wizardLanguages: [string, string, string][] = [['java', 'Java', 'coffee'], ['kotlin', 'Kotlin', 'symbol-misc'], ['groovy', 'Groovy', 'symbol-constant']];
const wizardGenerators: [string, string, string][] = [['archetype', 'Maven Archetype', 'package'], ['spring', 'Spring Boot', 'rocket'], ['javafx', 'JavaFX', 'window'], ['quarkus', 'Quarkus', 'symbol-event'],
	['micronaut', 'Micronaut', 'symbol-event'], ['jakarta', 'Jakarta EE', 'symbol-namespace'], ['ktor', 'Ktor', 'symbol-interface'], ['html', 'HTML', 'code'], ['react', 'React', 'symbol-color'],
	['express', 'Express', 'server'], ['angular', 'Angular CLI', 'symbol-structure'], ['vue', 'Vue.js', 'symbol-property'], ['vite', 'Vite', 'zap'], ['nuxt', 'Nuxt', 'symbol-property']];

/** Where a project or module with this name would go: "…\untitled" with the start of a long path left out. */
export function wizardPlace(parent: string, name: string): string {
	const slash = parent.includes('\\') || !parent.includes('/') ? '\\' : '/', whole = parent.replace(/[\\/]+$/u, '') + slash + name;
	if (whole.length <= 44) return whole;
	const parts = whole.split(/[\\/]/u);
	let tail = parts.slice(-1);
	for (let at = parts.length - 2; at > 0 && [...tail, parts[at]].join(slash).length < 30; at--) tail = [parts[at], ...tail];
	return `${parts[0]}${slash}${parts[1]}…${slash}${tail.join(slash)}`;
}
/** The tip of a field: red when it has to be changed, yellow when it may stay. */
export function wizardNameProblem(name: string, build: WizardBuild | 'empty', module: boolean): string | undefined {
	if (!name.trim()) return 'Field must be set';
	if (/[<>:"/\\|?*\u0000-\u001f]/u.test(name) || /[. ]$/u.test(name)) return 'The name can\'t be the name of a folder';
	if (build === 'maven' && !/^[A-Za-z0-9_.\- ]+$/u.test(name)) return 'Only Latin characters, digits, \'_\', \'-\' and \'.\' are allowed here';
	if (module && build === 'gradle' && !/^[A-Za-z0-9_.\- ]+$/u.test(name)) return 'Only Latin characters, digits, \'_\', \'-\' and \'.\' are allowed here';
	return undefined;
}
/** The versions that run on a JDK of this release, the newest first. */
export const wizardVersionsFor = (versions: readonly [string, number][], release: number | undefined) => versions.filter(([, oldest]) => !release || release >= oldest).map(([version]) => version);

export function showProjectWizard(host: ProjectWizardHost, facts: WizardFacts, module: boolean): Promise<WizardAnswer | undefined> {
	const document = host.root.ownerDocument, view = document.defaultView!, noun = module ? 'Module' : 'Project';
	const kinds: WizardKind[] = [...wizardLanguages.map(([id, label, icon]) => ({ id, label, icon, group: `New ${noun}` })), ...module ? [] : [{ id: 'empty', label: 'Empty Project', icon: 'folder', group: 'New Project' }],
		...wizardGenerators.map(([id, label, icon]) => ({ id, label, icon, group: 'Generators', ...id === 'spring' ? {} : { off: true } })),
		...module ? [] : (facts.templates ?? []).map(template => ({ id: `template:${template.id}`, label: template.name, icon: 'repo-clone', group: 'Templates', template }))];
	const state = {
		kind: kinds.find(item => item.id === facts.kind && !item.off)?.id ?? 'java', name: 'untitled', parent: facts.parent, placeEdited: false, git: facts.createGitRepository,
		build: facts.buildSystem, dsl: facts.gradleDsl, jdk: module ? 'project' : facts.jdks[0]?.path ?? '', groovy: '', sample: facts.addSampleCode, compact: true, open: false,
		groupId: facts.groupId, artifactId: '', artifactEdited: false, moduleName: '', moduleNameEdited: false, contentRoot: '', moduleFolder: '', autoGradle: !facts.gradleVersion, gradle: facts.gradleVersion ?? '', keepGradle: true,
		under: facts.under ?? '', search: '', page: 1, spring: undefined as SpringMetadata | undefined, springAsk: '', springFailed: '', springLanguage: '', springType: '', springJava: '', springPackaging: '', springFormat: '',
		springGroup: '', springArtifact: '', springPackage: '', springPackageEdited: false, springBoot: '', springAdded: [] as string[], springChosen: '', endpoint: facts.endpoint || 'https://start.spring.io/',
		looked: '' as '' | 'missing' | 'empty' | 'full' | 'file', busy: false,
	};
	const jdks = [...facts.jdks];
	const chosenJdk = () => state.jdk === 'project' ? jdks.find(item => item.path === facts.projectJdk) : jdks.find(item => item.path === state.jdk);
	const kind = () => kinds.find(item => item.id === state.kind)!;
		return gitDialog<WizardAnswer>(host, { title: `New ${noun}`, width: 784, height: 709, ok: 'Create', help: true }, (body, frame) => {
		frame.dialog.classList.add('rb-pw-window');
		body.classList.add('rb-pw');
		const side = gitPart(document, 'div', 'rb-pw-side'), find = gitPart(document, 'div', 'rb-pw-search'), search = gitInput(document, '', 'Search');
		search.classList.add('rb-pw-search-input');
		find.append(gitPart(document, 'span', 'codicon codicon-search'), search);
		const list = gitPart(document, 'div', 'rb-pw-list'), more = gitPart(document, 'button', 'rb-pw-more', 'More via plugins…'), page = gitPart(document, 'div', 'rb-pw-page');
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', `${noun} kinds`); list.tabIndex = 0; more.type = 'button'; more.disabled = true;
		side.append(find, list, more); body.append(side, page);
		const previous = gitPart(document, 'button', 'rb-dialog-button rb-pw-previous', 'Previous'); previous.type = 'button'; previous.hidden = true;
		frame.footer.insertBefore(previous, frame.accept);
		let tips: { field: HTMLElement; text: string; level: 'error' | 'warning' }[] = [];
		const tip = gitPart(document, 'div', 'rb-pw-tip'); tip.hidden = true; tip.setAttribute('role', 'tooltip'); frame.dialog.append(tip);
		const showTip = (field: HTMLElement | null) => {
			const found = tips.find(item => item.field === field || item.field.contains(field));
			tip.hidden = !found; if (!found) return;
			tip.textContent = found.text; tip.classList.toggle('rb-pw-tip-warning', found.level === 'warning');
			const box = found.field.getBoundingClientRect(), outer = frame.dialog.getBoundingClientRect();
			tip.style.left = `${box.left - outer.left - frame.dialog.clientLeft}px`; tip.style.top = `${box.bottom - outer.top - frame.dialog.clientTop + 4}px`;
		};
		frame.dialog.addEventListener('focusin', event => showTip(event.target as HTMLElement));
		frame.dialog.addEventListener('focusout', () => view.setTimeout(() => { if (!frame.dialog.contains(document.activeElement)) tip.hidden = true; }));

		// The list on the left.
		const visible = () => {
			const words = state.search.trim().toLowerCase();
			return kinds.filter(item => !words || item.label.toLowerCase().includes(words));
		};
		const drawList = () => {
			list.replaceChildren();
			const shown = visible(), words = state.search.trim();
			if (words && shown.length && !shown.some(item => item.id === state.kind && !item.off)) { const first = shown.find(item => !item.off); if (first) { state.kind = first.id; drawPage(); } }
			let group = '';
			for (const item of shown) {
				if (!words && item.group !== group) { group = item.group; list.append(gitPart(document, 'div', 'rb-pw-caption', group)); }
				const row = gitPart(document, 'div', `rb-pw-row${item.id === state.kind ? ' rb-pw-chosen' : ''}${item.off ? ' rb-pw-off' : ''}`);
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(item.id === state.kind)); if (item.off) row.setAttribute('aria-disabled', 'true');
				row.dataset.kind = item.id;
				row.append(gitPart(document, 'span', `codicon codicon-${item.icon}`), gitPart(document, 'span', 'rb-pw-row-label', item.label));
				row.addEventListener('mousedown', event => { event.preventDefault(); choose(item.id); list.focus(); });
				list.append(row);
			}
			if (!shown.length) list.append(gitPart(document, 'div', 'rb-pw-nothing', 'Nothing found'));
		};
		const choose = (id: string) => {
			const item = kinds.find(entry => entry.id === id); if (!item || item.off || id === state.kind) return;
			state.kind = id;
			drawList(); drawPage();
		};
		const step = (by: number) => {
			const rows = visible().filter(item => !item.off), at = rows.findIndex(item => item.id === state.kind);
			const next = rows[Math.max(0, Math.min(rows.length - 1, at + by))]; if (next) choose(next.id);
		};
		list.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { step(event.key === 'ArrowDown' ? 1 : -1); event.preventDefault(); event.stopPropagation(); }
		});
		search.addEventListener('input', () => { state.search = search.value; drawList(); });
		search.addEventListener('keydown', event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { step(event.key === 'ArrowDown' ? 1 : -1); event.preventDefault(); event.stopPropagation(); } });

		// Parts of a page.
		const line = (label: string, ...parts: HTMLElement[]) => {
			// The question mark of a field stands right after its name, as in the original.
			const made = gitPart(document, 'div', 'rb-pw-line'), name = gitPart(document, 'span', 'rb-pw-label', label), marks = parts.filter(part => part.classList.contains('rb-pw-help'));
			name.append(...marks); made.append(name, ...parts.filter(part => !marks.includes(part))); return made;
		};
		const help = (text: string) => { const mark = gitPart(document, 'span', 'rb-pw-help codicon codicon-question'); mark.title = text; return mark; };
		const field = (value: string, label: string, change: (value: string) => void, className = '') => {
			const input = gitInput(document, value, label); input.classList.add('rb-pw-field'); if (className) input.classList.add(className);
			input.addEventListener('input', () => { change(input.value); check(); }); return input;
		};
		const box = (label: string, checked: boolean, change: (checked: boolean) => void, note?: string) => {
			const made = gitChoice(document, 'checkbox', label, checked); made.row.classList.add('rb-pw-box');
			if (note) made.row.append(help(note));
			made.input.addEventListener('change', () => change(made.input.checked)); return made;
		};
		const segments = <T extends string>(label: string, values: readonly [T, string, boolean?][], chosen: T, change: (value: T) => void) => {
			const group = gitPart(document, 'div', 'rb-pw-seg'); group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', label);
			for (const [value, text, off] of values) {
				const button = gitPart(document, 'button', `rb-pw-seg-button${value === chosen ? ' rb-pw-seg-on' : ''}`, text);
				button.type = 'button'; button.setAttribute('role', 'radio'); button.setAttribute('aria-checked', String(value === chosen)); button.disabled = !!off;
				button.addEventListener('click', () => { if (value !== chosen) change(value); });
				group.append(button);
			}
			group.addEventListener('keydown', event => {
				if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
				const open = values.filter(([, , off]) => !off), at = open.findIndex(([value]) => value === chosen), next = open[at + (event.key === 'ArrowRight' ? 1 : -1)];
				if (next) change(next[0]); event.preventDefault(); event.stopPropagation();
			});
			return group;
		};
		const combo = (label: string, value: () => HTMLElement[], entries: () => ({ caption: string } | '-' | { text: string; detail?: string; chosen?: boolean; run(): void })[], className = '') => {
			const button = gitPart(document, 'button', `rb-pw-combo${className ? ' ' + className : ''}`); button.type = 'button'; button.setAttribute('aria-label', label); button.setAttribute('aria-haspopup', 'listbox');
			const fill = () => button.replaceChildren(...value(), gitPart(document, 'span', 'rb-pw-combo-arrow codicon codicon-chevron-down'));
			fill();
			button.addEventListener('click', () => openList(button, entries()));
			button.addEventListener('keydown', event => { if (event.altKey && event.key === 'ArrowDown') { openList(button, entries()); event.preventDefault(); event.stopPropagation(); } });
			return { button, fill };
		};
		let closeList: (() => void) | undefined;
		const openList = (under: HTMLElement, entries: ({ caption: string } | '-' | { text: string; detail?: string; chosen?: boolean; run(): void })[]) => {
			closeList?.();
			const pop = gitPart(document, 'div', 'rb-pw-pop'); pop.setAttribute('role', 'listbox'); pop.tabIndex = -1;
			const rows: HTMLElement[] = [];
			for (const entry of entries) {
				if (entry === '-') { pop.append(gitPart(document, 'div', 'rb-pw-pop-line')); continue; }
				if ('caption' in entry) { pop.append(gitPart(document, 'div', 'rb-pw-pop-caption', entry.caption)); continue; }
				const row = gitPart(document, 'div', `rb-pw-pop-row${entry.chosen ? ' rb-pw-pop-chosen' : ''}`); row.setAttribute('role', 'option');
				row.append(gitPart(document, 'span', 'rb-pw-pop-text', entry.text)); if (entry.detail) row.append(gitPart(document, 'span', 'rb-pw-pop-detail', entry.detail));
				row.addEventListener('mousedown', event => { event.preventDefault(); close(); entry.run(); });
				row.addEventListener('mousemove', () => mark(rows.indexOf(row)));
				rows.push(row); pop.append(row);
			}
			const outer = frame.dialog.getBoundingClientRect(), box = under.getBoundingClientRect();
			pop.style.left = `${box.left - outer.left - frame.dialog.clientLeft}px`; pop.style.top = `${box.bottom - outer.top - frame.dialog.clientTop + 2}px`; pop.style.minWidth = `${box.width}px`;
			frame.dialog.append(pop);
			let at = Math.max(0, rows.findIndex(row => row.classList.contains('rb-pw-pop-chosen')));
			const mark = (index: number) => { at = index; rows.forEach((row, place) => row.classList.toggle('rb-pw-pop-on', place === at)); rows[at]?.scrollIntoView?.({ block: 'nearest' }); };
			mark(at);
			const keys = (event: KeyboardEvent) => {
				if (event.key === 'ArrowDown' || event.key === 'ArrowUp') mark(Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))));
				else if (event.key === 'Enter') rows[at]?.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
				else if (event.key === 'Escape' || event.key === 'Tab') close();
				else return;
				event.preventDefault(); event.stopPropagation();
			};
			const away = (event: MouseEvent) => { if (!pop.contains(event.target as Node) && event.target !== under && !under.contains(event.target as Node)) close(); };
			const close = () => { pop.remove(); under.removeEventListener('keydown', keys, true); document.removeEventListener('mousedown', away, true); if (closeList === close) closeList = undefined; under.focus(); };
			under.addEventListener('keydown', keys, true); document.addEventListener('mousedown', away, true);
			closeList = close; under.focus();
		};
		const pickFolder = (value: string) => host.run<string>('rocketbrain.desktop.pickPath', { folder: value || true, title: 'Select Base Directory' });
		const browse = (input: HTMLInputElement, then: (value: string) => void) => {
			const made = gitPart(document, 'div', 'rb-gitd-browse rb-pw-browse'), button = gitPart(document, 'button', 'rb-gitw-tool codicon codicon-folder');
			button.type = 'button'; button.setAttribute('aria-label', 'Browse');
			button.addEventListener('click', () => { void pickFolder(input.value).then(value => { if (value) { input.value = value; then(value); check(); } }); });
			made.append(input, button); return made;
		};
		const advanced = (...rows: HTMLElement[]) => {
			const made = gitPart(document, 'div', 'rb-pw-advanced'), head = gitPart(document, 'button', 'rb-pw-fold'), inner = gitPart(document, 'div', 'rb-pw-advanced-rows');
			head.type = 'button'; head.setAttribute('aria-expanded', String(state.open));
			head.append(gitPart(document, 'span', `codicon codicon-chevron-${state.open ? 'down' : 'right'}`), gitPart(document, 'span', 'rb-pw-fold-title', 'Advanced Settings'), gitPart(document, 'span', 'rb-pw-fold-line'));
			head.addEventListener('click', () => { state.open = !state.open; drawPage(); page.querySelector<HTMLElement>('.rb-pw-fold')?.focus(); });
			inner.hidden = !state.open; inner.append(...rows); made.append(head, inner);
			// The names of these fields take as much room as the longest of them needs.
			const fit = () => {
				if (inner.hidden || !inner.isConnected) return;
				const labels = [...inner.querySelectorAll<HTMLElement>(':scope > .rb-pw-line > .rb-pw-label')];
				for (const item of labels) item.style.flexBasis = 'auto';
				inner.style.setProperty('--rb-pw-label', `${Math.ceil(Math.max(0, ...labels.map(item => item.getBoundingClientRect().width))) + 12}px`);
				for (const item of labels) item.style.flexBasis = '';
			};
			requestAnimationFrame(fit); return made;
		};

		// The JDK combo: the project's JDK for a module, the registered ones, and the two ways to get another.
		const jdkCombo = () => combo('JDK:', () => {
			const jdk = chosenJdk(), parts = [gitPart(document, 'span', 'rb-pw-jdk-icon codicon codicon-folder')];
			if (state.jdk === 'project') parts.push(gitPart(document, 'span', '', 'Project JDK'), gitPart(document, 'span', 'rb-pw-grey', jdk?.name ?? '<No SDK>'));
			else if (jdk) parts.push(gitPart(document, 'span', '', jdk.name), gitPart(document, 'span', 'rb-pw-grey', jdk.detail));
			else parts.push(gitPart(document, 'span', 'rb-pw-red', '<No SDK>'));
			return parts;
		}, () => [...module ? [{ text: 'Project JDK', detail: chosenJdk() && state.jdk === 'project' ? chosenJdk()!.name : jdks.find(item => item.path === facts.projectJdk)?.name ?? '<No SDK>', chosen: state.jdk === 'project', run: () => setJdk('project') }] : [],
			{ caption: 'Registered JDKs' }, ...jdks.map(item => ({ text: item.name, detail: item.detail, chosen: item.path === state.jdk, run: () => setJdk(item.path) })), '-',
			{ text: 'Download JDK…', run: () => { void host.downloadJdk().then(home => { if (home) void added(home); }); } },
			{ text: 'Add JDK from Disk…', run: () => { void host.run<WizardJdk>('rocketbrain.java.newProject.pickJdk').then(item => { if (item) { if (!jdks.some(known => known.path === item.path)) jdks.push(item); setJdk(item.path); } }, error => frame.say(String(error))); } }], 'rb-pw-jdk');
		const added = async (home: string) => {
			const facts2 = await host.run<WizardFacts>(module ? 'rocketbrain.java.newModule.start' : 'rocketbrain.java.newProject.start');
			for (const item of facts2?.jdks ?? []) if (!jdks.some(known => known.path === item.path)) jdks.push(item);
			setJdk(jdks.find(item => item.path === home)?.path ?? home);
		};
		const setJdk = (value: string) => { state.jdk = value; drawPage(); };
		const release = () => chosenJdk()?.release;

		// The pages.
		// The fields of a page that follow the name and the place until they are typed in.
		let follow = () => { /* None on this page. */ };
		const nameLines = (hint = true) => {
			follow = () => { /* None on this page. */ };
			const name = field(state.name, 'Name:', value => {
				state.name = value;
				if (!state.artifactEdited) state.artifactId = ''; if (!state.moduleNameEdited) state.moduleName = '';
				placeHint.textContent = `${noun} will be created in: ${wizardPlace(state.parent, state.name)}`;
				follow(); void lookAgain();
			}, 'rb-pw-name');
			const place = field(state.parent, 'Location:', value => { state.parent = value; state.placeEdited = true; placeHint.textContent = `${noun} will be created in: ${wizardPlace(state.parent, state.name)}`; follow(); void lookAgain(); }, 'rb-pw-place');
			const placeHint = gitPart(document, 'div', 'rb-pw-hint', `${noun} will be created in: ${wizardPlace(state.parent, state.name)}`);
			// As in the original, a long place shows its end while the field isn't being edited.
			const toEnd = () => { if (document.activeElement !== place) place.scrollLeft = place.scrollWidth; };
			place.addEventListener('blur', () => requestAnimationFrame(toEnd)); requestAnimationFrame(toEnd);
			const rows = [line('Name:', name), line('Location:', browse(place, value => { state.parent = value; placeHint.textContent = `${noun} will be created in: ${wizardPlace(state.parent, state.name)}`; follow(); void lookAgain(); }))];
			if (hint) rows.push(placeHint);
			return { rows, name, place };
		};
		const gitBox = () => box('Create Git repository', state.git, checked => { state.git = checked; }).row;
		let nameInput: HTMLInputElement | undefined, placeInput: HTMLInputElement | undefined, groupInput: HTMLInputElement | undefined, artifactInput: HTMLInputElement | undefined;
		const artifactOf = () => state.artifactEdited ? state.artifactId : state.name.trim();
		const languagePage = () => {
			const names = nameLines(); nameInput = names.name; placeInput = names.place;
			const own = state.build === 'intellij' && state.kind !== 'java' ? 'maven' : state.build;
			if (own !== state.build) state.build = own;
			const rows: HTMLElement[] = [...names.rows];
			if (!module) rows.push(gitBox());
			// The engine compiles Java alone: an IntelliJ build of Kotlin or Groovy can't be read.
			rows.push(line('Build system:', segments<WizardBuild>('Build system', [['intellij', 'IntelliJ', state.kind !== 'java'], ['maven', 'Maven'], ['gradle', 'Gradle']], state.build, value => { state.build = value; drawPage(); })));
			rows.push(line('JDK:', jdkCombo().button));
			if (state.kind === 'groovy') {
				const versions = wizardVersionsFor(facts.groovy, release()); if (!versions.includes(state.groovy)) state.groovy = versions[0] ?? '';
				rows.push(line('Groovy SDK:', combo('Groovy SDK:', () => [gitPart(document, 'span', '', state.groovy || '<None>')], () => versions.map(version => ({ text: version, chosen: version === state.groovy, run: () => { state.groovy = version; drawPage(); } })), 'rb-pw-short').button));
			}
			if (state.build === 'gradle') rows.push(line('Gradle DSL:', segments<'kotlin' | 'groovy'>('Gradle DSL', [['kotlin', 'Kotlin'], ['groovy', 'Groovy']], state.dsl, value => { state.dsl = value; drawPage(); })));
			rows.push(box('Add sample code', state.sample, checked => { state.sample = checked; }).row);
			if (state.kind === 'kotlin') rows.push(box('Use compact project structure', state.compact, checked => { state.compact = checked; }, 'Sources lie in src and tests in test, without main and kotlin folders.').row);
			const more: HTMLElement[] = [];
			if (module && state.build !== 'intellij' && (facts.parents ?? []).some(item => item.tool === state.build)) {
				const parents = (facts.parents ?? []).filter(item => item.tool === state.build), chosen = parents.find(item => item.id === state.under);
				more.push(line('Parent:', combo('Parent:', () => [gitPart(document, 'span', chosen ? 'rb-pw-parent' : 'rb-pw-grey', chosen?.name ?? '<None>')], () => [{ text: '<None>', chosen: !chosen, run: () => setParent('') },
					...parents.map(item => ({ text: item.name, chosen: item.id === state.under, run: () => setParent(item.id) }))]).button));
			} else if (module && state.build === 'intellij') state.under = '';
			if (state.build === 'intellij') {
				const moduleName = field(state.moduleNameEdited ? state.moduleName : state.name.trim(), 'Module name:', value => { state.moduleName = value; state.moduleNameEdited = true; });
				const content = field(state.contentRoot || target(), 'Content root:', value => { state.contentRoot = value; }), file = field(state.moduleFolder || target(), 'Module file location:', value => { state.moduleFolder = value; });
				// A new project's module lies in its folder.
				if (!module) { content.disabled = true; file.disabled = true; }
				follow = () => { if (!state.moduleNameEdited) moduleName.value = state.name.trim(); if (!state.contentRoot) content.value = target(); if (!state.moduleFolder) file.value = target(); };
				more.push(line('Module name:', moduleName), line('Content root:', browse(content, value => { state.contentRoot = value; })), line('Module file location:', browse(file, value => { state.moduleFolder = value; })));
			} else {
				if (state.build === 'gradle') {
					const versions = wizardVersionsFor(facts.gradle, release()); if (!versions.includes(state.gradle)) state.gradle = versions[0] ?? '';
					const version = combo('Gradle version:', () => [gitPart(document, 'span', '', state.gradle)], () => versions.map(item => ({ text: item, chosen: item === state.gradle, run: () => { state.gradle = item; drawPage(); } })), 'rb-pw-short');
					version.button.disabled = state.autoGradle;
					more.push(line('Gradle distribution:', combo('Gradle distribution:', () => [gitPart(document, 'span', '', 'Wrapper')], () => [{ text: 'Wrapper', chosen: true, run: () => undefined }], 'rb-pw-short').button),
						line('Gradle version:', version.button, box('Auto-select', state.autoGradle, checked => { state.autoGradle = checked; drawPage(); }).row),
						box('Use these settings for future projects', state.keepGradle, checked => { state.keepGradle = checked; }).row);
				}
				groupInput = field(state.groupId, 'GroupId:', value => { state.groupId = value; }); artifactInput = field(artifactOf(), 'ArtifactId:', value => { state.artifactId = value; state.artifactEdited = true; });
				more.push(line('GroupId:', groupInput, help('The group of the build: usually the reversed domain of who makes it.')), line('ArtifactId:', artifactInput, help('The name of what the build makes. It is the name of the project when left as it is.')));
				const artifact = artifactInput; follow = () => { if (!state.artifactEdited) artifact.value = state.name.trim(); };
			}
			rows.push(advanced(...more));
			return rows;
		};
		const setParent = (id: string) => {
			state.under = id;
			// A module under a parent lies in the parent's folder, until a place is typed.
			if (!state.placeEdited) state.parent = id || facts.root || facts.parent;
			drawPage(); void lookAgain();
		};
		const emptyPage = () => { const names = nameLines(); nameInput = names.name; placeInput = names.place; return [gitPart(document, 'div', 'rb-pw-about', 'A project with no build system and no source folders.'), ...names.rows, gitBox()]; };
		const templatePage = (template: WizardTemplate) => {
			const names = nameLines(); nameInput = names.name; placeInput = names.place;
			return [gitPart(document, 'div', 'rb-pw-about', template.description || 'A project made from one that was saved as a template.'), ...names.rows];
		};

		// Spring Boot: the service at the Server URL says what it can make; nothing is asked before this page is opened.
		const springLoad = async (bootVersion?: string) => {
			const asked = state.springAsk = `${state.endpoint} ${bootVersion ?? ''}`; state.springFailed = '';
			const answer = await host.run<{ metadata?: SpringMetadata; message?: string }>('rocketbrain.java.newProject.spring', { endpoint: state.endpoint, ...bootVersion ? { bootVersion } : {} }).catch((error): { metadata?: SpringMetadata; message?: string } => ({ message: String(error) }));
			if (asked !== state.springAsk) return;
			if (!answer?.metadata) { state.springFailed = answer?.message || 'The service did not answer.'; drawPage(); return; }
			const metadata = state.spring = answer.metadata, d = metadata.defaults, have = (list: WizardNamed[], value: string, usual: string | undefined) => list.some(item => item.id === value) ? value : usual ?? list[0]?.id ?? '';
			state.springLanguage = have(metadata.languages, state.springLanguage, d.language); state.springType = have(metadata.types, state.springType, d.type); state.springJava = have(metadata.javaVersions, state.springJava, d.javaVersion);
			state.springPackaging = have(metadata.packaging, state.springPackaging, d.packaging); state.springFormat = have(metadata.configurationFormats, state.springFormat, d.configurationFileFormat);
			state.springBoot = metadata.bootVersion ?? have(metadata.bootVersions, state.springBoot, undefined); state.springGroup ||= d.groupId ?? 'com.example';
			state.springAdded = state.springAdded.filter(id => metadata.dependencies.some(item => item.id === id));
			drawPage();
		};
		const springPackageOf = () => state.springPackageEdited ? state.springPackage : `${state.springGroup}.${(state.springArtifact || state.name).toLowerCase().replace(/[^a-z0-9_]+/gu, '')}`.replace(/\.$/u, '');
		const springFirst = () => {
			const server = gitPart(document, 'div', 'rb-pw-server'), url = gitPart(document, 'button', 'rb-pw-link', new URL(state.endpoint).host + new URL(state.endpoint).pathname.replace(/\/$/u, '')), gear = gitPart(document, 'button', 'rb-pw-gear codicon codicon-gear');
			url.type = gear.type = 'button'; gear.setAttribute('aria-label', 'Server URL settings');
			const edit = () => { void showGitAsk(host, { title: 'Server URL', caption: 'Server URL:', width: 420, taken: [] }).then(value => { if (!value) return; try { state.endpoint = new URL(value).href; } catch { frame.say('This is not an address.'); return; } void host.run('rocketbrain.java.newProject.spring', { saveEndpoint: state.endpoint }); state.spring = undefined; drawPage(); }); };
			url.addEventListener('click', edit); gear.addEventListener('click', edit); server.append(url, gear);
			const names = nameLines(); nameInput = names.name; placeInput = names.place;
			const rows: HTMLElement[] = [line('Server URL:', server), ...names.rows, gitBox()];
			const metadata = state.spring;
			if (!metadata) {
				if (state.springFailed) { const retry = gitPart(document, 'button', 'rb-pw-link', 'Retry'); retry.type = 'button'; retry.addEventListener('click', () => { state.springAsk = ''; void springLoad(); drawPage(); }); const failed = gitPart(document, 'div', 'rb-pw-failed', state.springFailed + ' '); failed.append(retry); rows.push(failed); }
				else { rows.push(gitPart(document, 'div', 'rb-pw-hint rb-pw-loading', 'Loading…')); if (!state.springAsk) void springLoad(); }
				return rows;
			}
			const named = (list: WizardNamed[]) => list.map(item => [item.id, item.name] as [string, string]);
			groupInput = field(state.springGroup, 'Group:', value => { state.springGroup = value; if (!state.springPackageEdited) packageInput.value = springPackageOf(); });
			artifactInput = field(state.springArtifact || state.name, 'Artifact:', value => { state.springArtifact = value; if (!state.springPackageEdited) packageInput.value = springPackageOf(); });
			const packageInput = field(springPackageOf(), 'Package name:', value => { state.springPackage = value; state.springPackageEdited = true; });
			const artifact = artifactInput; follow = () => { if (!state.springArtifact) artifact.value = state.name; if (!state.springPackageEdited) packageInput.value = springPackageOf(); };
			rows.push(line('Language:', segments('Language', named(metadata.languages), state.springLanguage, value => { state.springLanguage = value; drawPage(); })),
				line('Type:', segments('Type', named(metadata.types), state.springType, value => { state.springType = value; drawPage(); })),
				line('Group:', groupInput, help('The group of the build: usually the reversed domain of who makes it.')), line('Artifact:', artifactInput, help('The name of what the build makes.')), line('Package name:', packageInput),
				line('JDK:', jdkCombo().button),
				line('Java:', combo('Java:', () => [gitPart(document, 'span', '', state.springJava)], () => metadata.javaVersions.map(item => ({ text: item.name, chosen: item.id === state.springJava, run: () => { state.springJava = item.id; drawPage(); } })), 'rb-pw-tiny').button),
				line('Packaging:', segments('Packaging', named(metadata.packaging), state.springPackaging, value => { state.springPackaging = value; drawPage(); })));
			if (metadata.configurationFormats.length) rows.push(line('Configuration:', segments('Configuration', named(metadata.configurationFormats), state.springFormat, value => { state.springFormat = value; drawPage(); })));
			return rows;
		};
		const springSecond = () => {
			const metadata = state.spring!, wrap = gitPart(document, 'div', 'rb-pw-deps'), top = line('Spring Boot:', combo('Spring Boot:', () => [gitPart(document, 'span', '', state.springBoot)], () => metadata.bootVersions.map(item => ({ text: item.name, chosen: item.id === state.springBoot, run: () => { state.springBoot = item.id; state.spring = { ...metadata }; void springLoad(item.id); } })), 'rb-pw-short').button);
			const left = gitPart(document, 'div', 'rb-pw-deps-left'), filter = gitInput(document, '', 'Search dependencies'), tree = gitPart(document, 'div', 'rb-pw-deps-tree'), right = gitPart(document, 'div', 'rb-pw-deps-right');
			filter.classList.add('rb-pw-field'); tree.setAttribute('role', 'tree'); tree.tabIndex = 0;
			const about = gitPart(document, 'div', 'rb-pw-deps-about'), addedList = gitPart(document, 'div', 'rb-pw-deps-added');
			const groups = [...new Set(metadata.dependencies.map(item => item.group ?? ''))], openGroups = new Set<string>();
			const drawTree = () => {
				tree.replaceChildren(); const words = filter.value.trim().toLowerCase();
				for (const group of groups) {
					const items = metadata.dependencies.filter(item => (item.group ?? '') === group && (!words || item.name.toLowerCase().includes(words) || (item.description ?? '').toLowerCase().includes(words)));
					if (!items.length) continue;
					const open = !!words || openGroups.has(group), head = gitPart(document, 'div', 'rb-pw-dep-group'); head.setAttribute('role', 'treeitem'); head.setAttribute('aria-expanded', String(open));
					head.append(gitPart(document, 'span', `codicon codicon-chevron-${open ? 'down' : 'right'}`), gitPart(document, 'span', '', group));
					head.addEventListener('click', () => { if (openGroups.has(group)) openGroups.delete(group); else openGroups.add(group); drawTree(); });
					tree.append(head); if (!open) continue;
					for (const item of items) {
						const row = gitPart(document, 'label', `rb-pw-dep${item.id === state.springChosen ? ' rb-pw-dep-on' : ''}`), tick = gitPart(document, 'input', ''); tick.type = 'checkbox'; tick.checked = state.springAdded.includes(item.id);
						row.setAttribute('role', 'treeitem'); row.append(tick, gitPart(document, 'span', '', item.name));
						tick.addEventListener('change', () => { state.springAdded = tick.checked ? [...state.springAdded, item.id] : state.springAdded.filter(id => id !== item.id); state.springChosen = item.id; drawRight(); drawTree(); });
						row.addEventListener('mousedown', () => { state.springChosen = item.id; drawRight(); for (const other of tree.querySelectorAll('.rb-pw-dep-on')) other.classList.remove('rb-pw-dep-on'); row.classList.add('rb-pw-dep-on'); });
						tree.append(row);
					}
				}
			};
			const drawRight = () => {
				const chosen = metadata.dependencies.find(item => item.id === state.springChosen);
				about.replaceChildren(...chosen ? [gitPart(document, 'div', 'rb-pw-dep-name', chosen.name), gitPart(document, 'div', 'rb-pw-dep-text', chosen.description ?? '')] : []);
				addedList.replaceChildren(...state.springAdded.map(id => {
					const item = metadata.dependencies.find(entry => entry.id === id), row = gitPart(document, 'div', 'rb-pw-added'), drop = gitPart(document, 'button', 'rb-pw-drop codicon codicon-close');
					drop.type = 'button'; drop.setAttribute('aria-label', `Remove ${item?.name ?? id}`); drop.addEventListener('click', () => { state.springAdded = state.springAdded.filter(other => other !== id); drawRight(); drawTree(); });
					row.append(gitPart(document, 'span', '', item?.name ?? id), drop); return row;
				}));
			};
			filter.addEventListener('input', drawTree);
			left.append(gitPart(document, 'div', 'rb-pw-label', 'Dependencies:'), filter, tree); right.append(about, gitPart(document, 'div', 'rb-pw-label', 'Added dependencies:'), addedList);
			const columns = gitPart(document, 'div', 'rb-pw-deps-columns'); columns.append(left, right); wrap.append(top, columns);
			drawTree(); drawRight();
			return [wrap];
		};

		// Each change of a field shows its tip again.
		let lookTicket = 0;
		const target = () => `${state.parent.replace(/[\\/]+$/u, '')}${state.parent.includes('/') && !state.parent.includes('\\') ? '/' : '\\'}${state.name.trim()}`;
		const lookAgain = async () => {
			const ticket = ++lookTicket, place = target();
			const found = state.parent.trim() && state.name.trim() ? await host.run<'missing' | 'empty' | 'full' | 'file'>('rocketbrain.java.newProject.look', place).catch(() => undefined) : undefined;
			if (ticket !== lookTicket) return; state.looked = found ?? ''; check();
		};
		const check = () => {
			tips = [];
			const build = state.kind === 'empty' || state.kind.startsWith('template:') ? 'empty' : state.kind === 'spring' ? 'maven' : state.build;
			const name = nameInput && wizardNameProblem(state.name, build, module);
			if (nameInput && name) tips.push({ field: nameInput, text: name, level: 'error' });
			if (placeInput && !state.parent.trim()) tips.push({ field: placeInput, text: 'Field must be set', level: 'error' });
			else if (nameInput && !name && state.looked === 'full') tips.push({ field: nameInput, text: `Directory ${state.name.trim()} is not empty in this location`, level: 'warning' });
			else if (nameInput && !name && state.looked === 'file') tips.push({ field: nameInput, text: `${state.name.trim()} is a file in this location`, level: 'error' });
			if (groupInput?.isConnected && !groupInput.value.trim()) tips.push({ field: groupInput, text: 'Field must be set', level: 'error' });
			if (artifactInput?.isConnected) { const value = artifactInput.value.trim(); if (!value) tips.push({ field: artifactInput, text: 'Field must be set', level: 'error' }); else if (!/^[A-Za-z0-9_.-]+$/u.test(value)) tips.push({ field: artifactInput, text: 'Only Latin characters, digits, \'_\', \'-\' and \'.\' are allowed here', level: 'error' }); }
			for (const input of page.querySelectorAll<HTMLElement>('.rb-pw-field')) { const found = tips.find(item => item.field === input); input.classList.toggle('rb-pw-wrong', found?.level === 'error'); input.classList.toggle('rb-pw-doubt', found?.level === 'warning'); }
			if (frame.dialog.contains(document.activeElement)) showTip(document.activeElement as HTMLElement);
			return !tips.some(item => item.level === 'error');
		};
		const drawPage = () => {
			closeList?.(); nameInput = placeInput = groupInput = artifactInput = undefined;
			const second = state.kind === 'spring' && state.page === 2 && !!state.spring;
			side.hidden = second; body.classList.toggle('rb-pw-whole', second); previous.hidden = !second;
			frame.accept.textContent = state.kind === 'spring' && !second ? 'Next' : 'Create';
			const item = kind();
			page.replaceChildren(...item.template ? templatePage(item.template) : state.kind === 'empty' ? emptyPage() : state.kind === 'spring' ? second ? springSecond() : springFirst() : languagePage());
			check();
		};
		previous.addEventListener('click', () => { state.page = 1; drawPage(); });

		const request = (): Record<string, unknown> => {
			const item = kind(), base = { name: state.name.trim(), parent: state.parent.trim(), createGitRepository: !module && state.git };
			if (item.template) return { kind: 'template', templateId: item.template.id, name: base.name, parent: base.parent };
			if (state.kind === 'empty') return { kind: 'empty', ...base };
			const jdk = chosenJdk();
			if (state.kind === 'spring') {
				const m = state.spring!;
				return { kind: 'spring', ...base, endpoint: state.endpoint, jdkHome: jdk?.path ?? '', selection: { type: state.springType, bootVersion: state.springBoot, javaVersion: state.springJava, language: state.springLanguage, packaging: state.springPackaging,
					...state.springFormat ? { configurationFileFormat: state.springFormat } : {}, groupId: state.springGroup.trim(), artifactId: (state.springArtifact || state.name).trim(), name: base.name, description: m.defaults.description ?? '', packageName: springPackageOf(),
					version: m.defaults.version ?? '0.0.1-SNAPSHOT', dependencies: state.springAdded } };
			}
			return { kind: state.kind, ...base, buildSystem: state.build, ...state.build === 'gradle' ? { gradleDsl: state.dsl, ...state.autoGradle ? {} : { gradleVersion: state.gradle }, keepGradle: state.keepGradle } : {},
				jdkHome: jdk?.path ?? '', sdk: jdk?.name ?? '', groupId: state.groupId.trim(), artifactId: artifactOf().trim(), addSampleCode: state.sample, compact: state.compact,
				...state.kind === 'groovy' && state.groovy ? { groovyVersion: state.groovy } : {}, ...state.build === 'intellij' ? { moduleName: (state.moduleNameEdited ? state.moduleName : state.name).trim() } : {},
				...module ? { under: state.under || undefined, ownSdk: state.jdk !== 'project', ...state.build === 'intellij' ? { ...state.contentRoot ? { contentRoot: state.contentRoot } : {}, ...state.moduleFolder ? { moduleFolder: state.moduleFolder } : {} } : {} } : {} };
		};
		// Create stays on, as in the original: a wrong field is shown with its tip instead.
		let made: WizardAnswer | undefined;
		const create = async () => {
			if (state.busy) return;
			if (!check()) { const first = tips.find(item => item.level === 'error'); if (first && !first.field.isConnected) state.open = true; first?.field.focus(); return; }
			if (state.kind !== 'empty' && !kind().template && !chosenJdk()) { frame.say('Choose a JDK.'); return; }
			if (state.kind === 'spring' && state.page === 1) { if (state.spring) { state.page = 2; drawPage(); } return; }
			const asked = request();
			state.busy = true; frame.say(''); body.inert = true; frame.accept.disabled = true;
			const answer = await host.run<WizardMade>(module ? 'rocketbrain.java.newModule.create' : 'rocketbrain.java.newProject.create', asked).catch(error => ({ status: 'failed', message: String(error) }));
			state.busy = false; body.inert = false; frame.accept.disabled = false;
			if (answer?.status === 'created') { made = { request: asked, made: answer }; frame.finish(made); return; }
			if (answer?.status !== 'cancelled') frame.say(answer?.message || `The ${noun.toLowerCase()} could not be created.`);
		};
		drawList(); drawPage(); void lookAgain();
		return {
			focus: nameInput ?? search,
			// Create, Next and Enter come here: the window closes only after the extension has made the files.
			read: () => { if (!made) void create(); return made; },
			leave: async () => { if (state.busy) { await host.run(module ? 'rocketbrain.java.newModule.cancel' : 'rocketbrain.java.newProject.cancel'); return false; } return true; },
		};
	});
}

export interface ProjectWizardConnect {
	mode(): 'java' | 'database';
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	menu: GitDialogHost['menu'];
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
	downloadJdk(): Promise<string | undefined>;
	// After Create: the folder is trusted, as the user made it, and opened here or in a new window.
	openProject(folder: string, newWindow: boolean): Promise<unknown>;
	trust(folder: string): Promise<unknown>;
	folderCount(): number;
	openIn(): 'ask' | 'newWindow' | 'thisWindow';
}
export function connectProjectWizard(host: ProjectWizardConnect): { dispose(): void } {
	const dialogs: ProjectWizardHost = Object.assign(host.dialogs, { menu: host.menu, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined), run: host.run, downloadJdk: host.downloadJdk });
	const project = async () => {
		if (dialogs.closeDialog) return undefined;
		if (host.mode() === 'database') return host.run('rocketbrain.db.project.new');
		const facts = await host.run<WizardFacts>('rocketbrain.java.newProject.start'); if (!facts || dialogs.closeDialog) return undefined;
		const answer = await showProjectWizard(dialogs, facts, false); const folder = answer?.made.location; if (!folder) return undefined;
		if (answer.made.problem) host.say(new Error(`The project was created, but its Git repository was not: ${answer.made.problem}`));
		await host.trust(folder);
		let newWindow = host.openIn() === 'newWindow';
		if (host.folderCount() > 0 && host.openIn() === 'ask') {
			const choice = await new Promise<'this' | 'new' | undefined>(resolve => {
				void gitDialog<'this' | 'new'>(dialogs, { title: 'Open Project', width: 420, ok: 'This Window', cancel: 'Cancel', mark: 'question', text: 'Open the new project in this window, or in a window of its own?' }, (_body, frame) => {
					const other = gitPart(frame.dialog.ownerDocument, 'button', 'rb-dialog-button', 'New Window'); other.type = 'button'; frame.footer.insertBefore(other, frame.accept.nextSibling);
					other.addEventListener('click', () => frame.finish('new'));
					return { read: () => 'this' };
				}).then(resolve);
			});
			if (!choice) return answer;
			newWindow = choice === 'new';
		}
		await host.openProject(folder, newWindow && host.folderCount() > 0);
		return answer;
	};
	const module = async (folder?: unknown) => {
		if (dialogs.closeDialog || host.mode() !== 'java') return undefined;
		const facts = await host.run<WizardFacts>('rocketbrain.java.newModule.start', typeof folder === 'string' ? folder : undefined); if (!facts || dialogs.closeDialog) return undefined;
		return showProjectWizard(dialogs, facts, true);
	};
	const fail = (run: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => run(...args).catch(error => { host.say(error); return undefined; });
	const items = [host.command('rocketbrain.desktop.newProjectDialog', fail(project)), host.command('rocketbrain.desktop.newModuleDialog', fail(module))];
	return { dispose: () => { for (const item of items) item.dispose(); } };
}
// END ROCKETBRAIN PROJECT WIZARD
