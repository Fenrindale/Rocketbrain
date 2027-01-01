import type { ICommandService } from '../../platform/commands/common/commands.js';

// BEGIN ROCKETBRAIN FILE TYPES UI
// Editor > File Types as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-file-types-0262.png and .json,
// orig-dg/settings-file-types-0262.png and .json; every file type with its file name and hashbang patterns in
// -0262-patterns.json; the Ignored Files and Folders tab in -0262-ignored.png and .json; the Add Wildcard and Edit Wildcard
// dialogs in orig-idea/file-types-add-wildcard-0262.* and -edit-wildcard-0262.*; Add on the ignored list opening an empty line
// at its top in orig-idea/settings-file-types-ignored-after-0262.png).
// Two tabs. Recognized File Types: the file types on the left, and for the selected one its file name patterns and hashbang
// patterns on the right, with Associate File Types under them. Ignored Files and Folders: one list of patterns and a comment.
// The file types and patterns are the recorded ones. A file type that matches a way Rocketbrain opens files (a language of the
// editor, text with the type found from the content, or the system's application) also lists the patterns Rocketbrain was
// told to open that way, and only those can be added, edited and removed (rocketbrain.project.fileTypesState and
// fileTypesReplace). The ignored list is the editor's files.exclude.
export interface RocketbrainFileTypeEntry { pattern: string; mode: 'text' | 'ide' | 'external'; language?: string }
export type RecordedFileType = readonly [name: string, patterns: readonly string[], hashbang?: readonly string[]];
// files.exclude: the user value, the defaults under it, and the place to write the user value.
export interface FileTypesExclude {
	user(): Readonly<Record<string, unknown>> | undefined;
	defaults(): Readonly<Record<string, unknown>>;
	write(next: Record<string, unknown>): Promise<void>;
}

// Override File Type (docs/desktop-03980-override-file-type.md): IntelliJ IDEA 2026.3 listed its file types by name in "Choose File Type",
// sorted without regard to case and the first one chosen. Rocketbrain lists the languages of its editor the same way; a file can open
// only as one of them. The installed 0.398.0 also listed the chat files of Code OSS (Agent, Instructions, Prompt, Skill), Search Result,
// Code Snippets and the languages Rocketbrain keeps for its own windows, and named SQL "MS SQL" after the first alias Code OSS gives it.
// Those are left out, and SQL is named as IntelliJ IDEA names the type.
const hiddenFileTypes = new Set(['chatagent', 'instructions', 'prompt', 'skill', 'search-result', 'snippets', 'rocketbrain-jdbc', 'rocketbrain-java-regex',
	'rocketbrain-answer-json', 'rocketbrain-answer-xml', 'rocketbrain-answer-html']);
const fileTypeNames: Readonly<Record<string, string>> = { sql: 'SQL' };
export function fileTypeChoiceRows(languages: readonly { languageName: string; languageId: string }[]): { id: string; label: string; icon: string }[] {
	const seen = new Set<string>();
	return languages.filter(item => typeof item?.languageName === 'string' && item.languageName.trim() && typeof item.languageId === 'string' &&
		/^[A-Za-z0-9][\w.+#-]{0,79}$/.test(item.languageId) && !hiddenFileTypes.has(item.languageId) && !seen.has(item.languageId) && seen.add(item.languageId))
		.map(item => ({ id: item.languageId, label: (fileTypeNames[item.languageId] ?? item.languageName.trim()).slice(0, 200), icon: 'file' }))
		.sort((a, b) => a.label.toLowerCase() < b.label.toLowerCase() ? -1 : a.label.toLowerCase() > b.label.toLowerCase() ? 1 : a.label < b.label ? -1 : a.label > b.label ? 1 : 0)
		.slice(0, 200);
}

export const recordedFileTypes: Record<'java' | 'database', readonly RecordedFileType[]> = {
	// orig-idea/settings-file-types-0262-patterns.json: 79 file types.
	java: [
		['.dockerignore (DockerIgnore)', ['*.dockerignore']],
		['.gitignore (GitIgnore)', ['*.gitignore']],
		['.ignore (IgnoreLang)', ['*.ignore']],
		['Air session archive', ['*.airsession']],
		['Analysis ignore', ['.analysisignore']],
		['Archive', ['*.ane', '*.apk', '*.ear', '*.egg', '*.jar', '*.klib', '*.swc', '*.war', '*.zip']],
		['AspectJ (syntax highlighting only)', ['*.aj']],
		['C#', ['*.cs']],
		['C/C++', []],
		['Cascading style sheet', ['*.css']],
		['Cookie storage file', ['http-client.cookies']],
		['CSV/TSV data', ['*.csv', '*.tsv']],
		['Definitions file for Kotlin/Native C interoperability', ['*.def']],
		['Diagram', ['*.uml']],
		['Docker Compose configuration', []],
		['Dockerfile', ['*.dockerfile', 'Containerfile', 'Dockerfile', 'Dockerfile.fast-jar', 'Dockerfile.jlink', 'Dockerfile.jvm',
			'Dockerfile.legacy-jar', 'Dockerfile.native', 'Dockerfile.native-distroless', 'Dockerfile.native-micro']],
		['Eclipse project', ['.classpath', '.project']],
		['exclude (GitExclude)', ['exclude']],
		['File containing settings for editor', ['.editorconfig']],
		['File type auto-detected by file content', []],
		['Files opened in associated applications', ['*.doc', '*.docx', '*.hlp', '*.mdb', '*.odt', '*.pdf', '*.ppt', '*.pptx', '*.vsd']],
		['Flow JS', ['*.js.flow']],
		['Gradle Declarative Build DSL', ['*.dcl']],
		['Groovy', ['*.gant', '*.groovy', '*.gy'], ['#!*groovy*']],
		['Groovy extension module descriptor file', ['org.codehaus.groovy.runtime.ExtensionModule']],
		['Groovy Gradle DSL configuration', ['*.gradle']],
		['Groovy Logback DSL configuration', ['logback.groovy']],
		['Haskell', ['*.hs']],
		['HTML', ['*.htm', '*.html', '*.sht', '*.shtm', '*.shtml']],
		['HTTP requests', ['*.http', '*.rest']],
		['IDL', ['*.idl']],
		['Image', ['*.bigtiff', '*.bmp', '*.dcx', '*.gif', '*.icns', '*.ico', '*.jbig2', '*.jpeg', '*.jpg', '*.pam', '*.pbm', '*.pcx',
			'*.pgm', '*.png', '*.pnm', '*.ppm', '*.psd', '*.rgbe', '*.tga', '*.tif', '*.tiff', '*.wbmp', '*.webp', '*.xbm', '*.xpm']],
		['IntelliJ Groovy DSL configuration', ['*.gdsl']],
		['JaCoCo Coverage Report', ['*.exec']],
		['Java', ['*.java'], ['#!*java*']],
		['Java class', ['*.class']],
		['Java module', ['module-info.java']],
		['JavaFX', ['*.fx']],
		['JavaScript', ['*.cjs', '*.es6', '*.js', '*.mjs']],
		['JavaScript testing snapshot (Jest)', ['*.snap']],
		['JPA query language', ['*.jpql']],
		['JShell snippet', ['*.snippet']],
		['JSHint configuration', ['*.jshintrc', 'jshint.json']],
		['JSON', ['*.har', '*.jsb2', '*.jsb3', '*.json', '*.jsonc', '*.postman_collection', '*.postman_collection.json',
			'*.postman_environment', '*.postman_environment.json', '.babelrc', '.eslintrc', '.prettierrc', '.stylelintrc', '.ws-context',
			'jest.config']],
		['JSON lines', ['*.jsonl', '*.jsonlines', '*.ldjson', '*.ndjson']],
		['JSON5', ['*.json5']],
		['JSP (syntax highlighting only)', ['*.jsf', '*.jsp', '*.jspf', '*.tag', '*.tagf']],
		['JSX', ['*.jsx']],
		['Kotlin', ['*.kt', '*.kts']],
		['Lombok config file', ['lombok.config']],
		['Manifest', ['manifest.mf']],
		['Markdown', ['*.markdown', '*.md', '*.mdc']],
		['Maven project configuration', ['maven.config']],
		['Mermaid', ['*.mermaid', '*.mmd']],
		['Patch', ['*.diff', '*.patch']],
		['Perl', ['*.pl', '*.pm']],
		['PHP (syntax highlighting only)', []],
		['Properties', ['*.properties']],
		['Regular expression', ['*.regexp']],
		['RELAX NG compact syntax', ['*.rnc']],
		['Scalable Vector Graphics', ['*.svg']],
		['Service Provider Interface', []],
		['Shell script', ['*.bash', '*.sh', '*.zsh'], ['#!*bash*', '#!*sh*', '#!*zsh*']],
		['SourceMap', ['*.map']],
		['Spell checker dictionary', ['*.dic']],
		['SQL (syntax highlighting only)', ['*.sql']],
		['Static analysis results interchange format', ['*.sarif', '*.sarif*.json', '*.sarif.json']],
		['Tabular data file', []],
		['Text', ['*.log', '*.txt']],
		['TOML', ['*.toml', 'Cargo.lock', 'Cargo.toml.orig', 'Gopkg.lock', 'Pipfile', 'pdm.lock', 'poetry.lock', 'uv.lock']],
		['TypeScript', ['*.ats', '*.cts', '*.mts', '*.ts']],
		['TypeScript config', ['tsconfig.app.json', 'tsconfig.base.json', 'tsconfig.e2e.json', 'tsconfig.editor.json', 'tsconfig.json',
			'tsconfig.lib.json', 'tsconfig.spec.json', 'tsconfig.test.json']],
		['TypeScript JSX', ['*.tsx']],
		['XHTML', ['*.xhtml']],
		['XML', ['*.ant', '*.fxml', '*.jhm', '*.jnlp', '*.jrxml', '*.pom', '*.rng', '*.tld', '*.wsdl', '*.xml', '*.xsd', '*.xsl',
			'*.xslt', '*.xul']],
		['XML Document Type Definition', ['*.dtd', '*.elt', '*.ent', '*.mod']],
		['XPath', ['*.xpath']],
		['XPath2', ['*.xpath2']],
		['YAML', ['*.yaml', '*.yml']],
	],
	// orig-dg/settings-file-types-0262-patterns.json: 34 file types.
	database: [
		['.gitignore (GitIgnore)', ['*.gitignore']],
		['.ignore (IgnoreLang)', ['*.ignore']],
		['Air session archive', ['*.airsession']],
		['Analysis ignore', ['.analysisignore']],
		['Archive', ['*.ane', '*.apk', '*.ear', '*.egg', '*.jar', '*.swc', '*.war', '*.zip']],
		['CassandraQL', ['*.cql']],
		['CSV/TSV data', ['*.csv', '*.tsv']],
		['Diagram', ['*.uml']],
		['exclude (GitExclude)', ['exclude']],
		['File type auto-detected by file content', []],
		['Files opened in associated applications', ['*.doc', '*.docx', '*.hlp', '*.mdb', '*.odt', '*.pdf', '*.ppt', '*.pptx', '*.vsd']],
		['HiveQL', ['*.hql']],
		['HTML', ['*.htm', '*.html', '*.sht', '*.shtm', '*.shtml']],
		['Image', ['*.bigtiff', '*.bmp', '*.dcx', '*.gif', '*.icns', '*.ico', '*.jbig2', '*.jpeg', '*.jpg', '*.pam', '*.pbm', '*.pcx',
			'*.pgm', '*.png', '*.pnm', '*.ppm', '*.psd', '*.rgbe', '*.tga', '*.tif', '*.tiff', '*.wbmp', '*.xbm', '*.xpm']],
		['JSON', ['*.har', '*.json', '*.jsonc']],
		['JSON lines', ['*.jsonl', '*.jsonlines', '*.ldjson', '*.ndjson']],
		['JSON5', ['*.json5']],
		['Markdown', ['*.markdown', '*.md', '*.mdc']],
		['Mermaid', ['*.mermaid', '*.mmd']],
		['Patch', ['*.diff', '*.patch']],
		['Redis', ['*.redis']],
		['Regular expression', ['*.regexp']],
		['RELAX NG compact syntax', ['*.rnc']],
		['Scalable Vector Graphics', ['*.svg']],
		['Spell checker dictionary', ['*.dic']],
		['SQL', ['*.ddl', '*.fnc', '*.pck', '*.pkb', '*.pks', '*.pls', '*.prc', '*.sql', '*.tpb', '*.tps', '*.trg', '*.vw']],
		['Tabular data file', []],
		['Text', ['*.log', '*.txt']],
		['XHTML', ['*.xhtml']],
		['XML', ['*.ant', '*.fxml', '*.jhm', '*.jnlp', '*.jrxml', '*.rng', '*.tld', '*.wsdl', '*.xml', '*.xsd', '*.xsl', '*.xslt',
			'*.xul']],
		['XML Document Type Definition', ['*.dtd', '*.elt', '*.ent', '*.mod']],
		['XPath', ['*.xpath']],
		['XPath2', ['*.xpath2']],
		['YAML', ['*.yaml', '*.yml']],
	],
};

// The recorded file types that match a way Rocketbrain opens files: a language of the editor, text with the file type found from
// the content, or the system's application.
const fileTypeTargets: Readonly<Record<string, Readonly<{ mode: RocketbrainFileTypeEntry['mode']; language?: string }>>> = {
	'Text': { mode: 'ide', language: 'plaintext' }, 'File type auto-detected by file content': { mode: 'text' },
	'Files opened in associated applications': { mode: 'external' }, '.gitignore (GitIgnore)': { mode: 'ide', language: 'ignore' },
	'C#': { mode: 'ide', language: 'csharp' }, 'C/C++': { mode: 'ide', language: 'cpp' },
	'Cascading style sheet': { mode: 'ide', language: 'css' }, 'Dockerfile': { mode: 'ide', language: 'dockerfile' },
	'Groovy': { mode: 'ide', language: 'groovy' }, 'HTML': { mode: 'ide', language: 'html' }, 'Java': { mode: 'ide', language: 'java' },
	'JavaScript': { mode: 'ide', language: 'javascript' }, 'JSON': { mode: 'ide', language: 'json' },
	'JSON lines': { mode: 'ide', language: 'jsonl' }, 'JSX': { mode: 'ide', language: 'javascriptreact' },
	'Markdown': { mode: 'ide', language: 'markdown' }, 'Patch': { mode: 'ide', language: 'diff' }, 'Perl': { mode: 'ide', language: 'perl' },
	'PHP (syntax highlighting only)': { mode: 'ide', language: 'php' }, 'Properties': { mode: 'ide', language: 'properties' },
	'Shell script': { mode: 'ide', language: 'shellscript' }, 'SQL': { mode: 'ide', language: 'sql' },
	'SQL (syntax highlighting only)': { mode: 'ide', language: 'sql' }, 'TypeScript': { mode: 'ide', language: 'typescript' },
	'TypeScript JSX': { mode: 'ide', language: 'typescriptreact' }, 'XML': { mode: 'ide', language: 'xml' },
	'YAML': { mode: 'ide', language: 'yaml' },
};
/**
 * The file type of a file, by the name that the page shows. A whole file name counts before an ending, a long ending before a short one, and what the
 * user has chosen before what was recorded. Nothing for a file that no type knows.
 */
export function recordedFileTypeOf(file: string, mode: 'java' | 'database', entries: readonly RocketbrainFileTypeEntry[]): string | undefined {
	const name = file.split(/[\\/]/).at(-1)!.toLowerCase(), types = recordedFileTypes[mode];
	const weight = (pattern: string) => { const own = pattern.toLowerCase(); return own.startsWith('*.') ? name.endsWith(own.slice(1)) ? own.length : 0 : own === name ? 1000 : 0; };
	const best = <T>(list: readonly T[], of: (item: T) => number): T | undefined => { let found: T | undefined, most = 0; for (const item of list) { const now = of(item); if (now > most) { most = now; found = item; } } return found; };
	const entry = best(entries, item => weight(item.pattern));
	if (entry) return types.find(([type]) => { const target = fileTypeTargets[type]; return target?.mode === entry.mode && target.language === (entry.mode === 'ide' ? entry.language : undefined); })?.[0];
	return best(types, ([, patterns]) => Math.max(0, ...patterns.map(weight)))?.[0];
}
// The patterns Rocketbrain opens files by: *.extension or a whole file name (src/project-file-types.js).
export const fileTypePatternValid = (value: string) => value.length > 0 && value.length <= 255 && !/[\\/\x00-\x1f]/u.test(value) &&
	(value.startsWith('*.') ? /^\*\.[^*?\[\]{}]+$/u.test(value) : !/[*?\[\]{}]/u.test(value));
// An ignored name of the list, as the files.exclude pattern it stands for, and back.
const excludeKey = (name: string) => name.includes('/') ? name : `**/${name}`;
const excludeName = (key: string) => key.startsWith('**/') ? key.slice(3) : key;

export function createFileTypesSettingsController(host: any, content: HTMLElement, commands: ICommandService,
	onChange: () => void, rerender: () => void, mode: () => 'java' | 'database', exclude: FileTypesExclude) {
	let saved: RocketbrainFileTypeEntry[] | undefined;
	let draft: RocketbrainFileTypeEntry[] | undefined;
	let languages: string[] = [];
	let ignoredDraft: string[] | undefined;
	let tab: 'recognized' | 'ignored' = 'recognized';
	let typeIndex = 0, patternIndex = 0, ignoredIndex = -1;
	// The ignored line being written: -1 for a new line at the top, or the index of the line being edited.
	let editing: number | undefined;
	// Where each list was scrolled, and the lists of the page being drawn, to put back once the page is in the dialog.
	const scrolls = new Map<string, number>();
	let drawn: HTMLElement[] = [];
	let loading = false, attempted = false, disposed = false, generation = 0;
	let problem = '';
	let closeChild: (() => void) | undefined;
	// The control to focus once the page is in the dialog.
	let pendingFocus: HTMLElement | undefined;
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const clone = (value: RocketbrainFileTypeEntry[]) => value.map(row => ({ ...row }));
	const ignoredSaved = () => {
		const merged: Record<string, unknown> = { ...exclude.defaults(), ...(exclude.user() ?? {}) };
		return Object.keys(merged).filter(key => merged[key] === true).map(excludeName);
	};
	const ignored = () => ignoredDraft ?? ignoredSaved();
	const dirtyTypes = () => Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
	const dirtyIgnored = () => Boolean(ignoredDraft && JSON.stringify(ignoredDraft) !== JSON.stringify(ignoredSaved()));
	const dirty = () => dirtyTypes() || dirtyIgnored();
	const load = () => {
		if (loading || draft || disposed) return;
		attempted = true; loading = true;
		const request = ++generation;
		void commands.executeCommand<{ entries: RocketbrainFileTypeEntry[]; languages?: string[] }>('rocketbrain.project.fileTypesState')
			.then(result => {
				if (disposed || request !== generation) return;
				if (!Array.isArray(result?.entries)) throw new Error('File type associations are unavailable.');
				saved = clone(result.entries); draft = clone(result.entries); problem = '';
				languages = Array.isArray(result.languages) ? result.languages.filter((value): value is string => typeof value === 'string') : [];
			}).catch(error => { if (!disposed && request === generation) problem = String(error instanceof Error ? error.message : error); })
			.finally(() => { if (!disposed && request === generation) { loading = false; rerender(); } });
	};
	const types = () => recordedFileTypes[mode()];
	// The way Rocketbrain opens the files of a recorded type, when it has one.
	const target = (name: string) => {
		const found = fileTypeTargets[name];
		return found && (found.mode !== 'ide' || languages.includes(found.language!)) ? found : undefined;
	};
	const owns = (name: string, entry: RocketbrainFileTypeEntry) => {
		const found = target(name);
		return Boolean(found && entry.mode === found.mode && (found.mode !== 'ide' || entry.language === found.language));
	};
	// The patterns of a type in the order the originals show them, each with the Rocketbrain entry it comes from.
	const patternsOf = (index: number) => {
		const [name, recorded] = types()[index] ?? ['', []];
		const own = (draft ?? []).map((entry, at) => ({ entry, at })).filter(({ entry }) => owns(name, entry));
		const ownNames = new Set(own.map(({ entry }) => entry.pattern.toLowerCase()));
		return [...recorded.filter(pattern => !ownNames.has(pattern.toLowerCase())).map(pattern => ({ pattern, at: -1 })),
			...own.map(({ entry, at }) => ({ pattern: entry.pattern, at }))]
			.sort((left, right) => left.pattern.localeCompare(right.pattern, 'en', { sensitivity: 'base' }));
	};

	const tool = (label: string, icon: string, enabled: boolean, action?: () => void) => {
		const button = element('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button';
		button.title = label; button.setAttribute('aria-label', label); button.disabled = !enabled;
		if (action) button.addEventListener('click', () => { if (!button.disabled) action(); });
		return button;
	};
	const toolbar = (...buttons: HTMLButtonElement[]) => {
		const tools = element('div', 'rb-settings-list-tools'); tools.setAttribute('role', 'toolbar'); tools.append(...buttons); return tools;
	};
	// A list of the originals' form: rows 24 px high, Up, Down, Home and End move the selection.
	const list = (label: string, rows: readonly { text: string; muted?: boolean }[], selected: number, choose: (index: number) => void,
		empty?: string) => {
		const box = element('div', 'rb-file-types-list'); box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', label);
		box.tabIndex = 0; drawn.push(box);
		box.addEventListener('scroll', () => scrolls.set(label, box.scrollTop));
		rows.forEach((row, index) => {
			const item = element('div', 'rb-file-types-row'); item.setAttribute('role', 'option');
			item.setAttribute('aria-selected', String(index === selected)); item.textContent = row.text;
			if (row.muted) item.classList.add('rb-file-types-recorded');
			item.addEventListener('mousedown', () => choose(index));
			box.append(item);
		});
		if (!rows.length && empty) { const note = element('div', 'rb-file-types-empty'); note.textContent = empty; box.append(note); }
		box.addEventListener('keydown', event => {
			const next = event.key === 'ArrowDown' ? Math.min(selected + 1, rows.length - 1) : event.key === 'ArrowUp' ? Math.max(selected - 1, 0) :
				event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : -1;
			if (next < 0 || next === selected) return;
			event.preventDefault(); choose(next);
		});
		return box;
	};
	const focusList = (label: string) => {
		drawn.find(item => item.getAttribute('aria-label') === label)?.focus();
	};

	// Add Wildcard and Edit Wildcard: one line with the pattern, then OK and Cancel (orig-idea/file-types-add-wildcard-0262.json).
	const wildcard = (title: string, value: string, accept: (pattern: string) => string | undefined) => {
		if (closeChild) return;
		const backdrop = element('div', 'rb-clone-backdrop rb-file-types-child-backdrop');
		const dialog = element('div', 'rb-clone-dialog rb-file-types-wildcard'); dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', title);
		const heading = element('div', 'rb-file-types-wildcard-title'); heading.textContent = title;
		const line = element('label', 'rb-file-types-wildcard-line');
		const caption = element('span', ''); caption.textContent = 'New pattern (* and ? allowed):';
		const input = element('input', 'rb-settings-input'); input.type = 'text'; input.value = value; input.maxLength = 255;
		input.setAttribute('aria-label', 'File name pattern');
		line.append(caption, input);
		const status = element('div', 'rb-settings-status'); status.setAttribute('role', 'status');
		const actions = element('div', 'rb-clone-actions rb-file-types-wildcard-actions');
		const ok = element('button', 'rb-clone-button rb-clone-primary'); ok.type = 'button'; ok.textContent = 'OK';
		const cancel = element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		actions.append(ok, cancel);
		const valid = () => { ok.disabled = !fileTypePatternValid(input.value.trim()); };
		input.addEventListener('input', () => { status.textContent = ''; valid(); });
		const close = () => { backdrop.remove(); closeChild = undefined; };
		closeChild = close;
		cancel.addEventListener('click', close);
		ok.addEventListener('click', () => {
			if (ok.disabled) return;
			const failure = accept(input.value.trim());
			if (failure) { status.textContent = failure; return; }
			close(); problem = ''; onChange(); render(); focusList('File name patterns');
		});
		backdrop.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
			else if (event.key === 'Enter' && document.activeElement !== cancel) { event.preventDefault(); event.stopPropagation(); ok.click(); }
		});
		dialog.append(heading, line, status, actions); backdrop.append(dialog); host.root.append(backdrop);
		valid(); input.focus(); input.select?.();
	};
	const duplicate = (pattern: string, except: number) => (draft ?? []).some((entry, at) => at !== except &&
		entry.pattern.toLowerCase() === pattern.toLowerCase());

	const renderRecognized = (page: HTMLElement) => {
		const all = types();
		typeIndex = Math.min(Math.max(typeIndex, 0), all.length - 1);
		const split = element('div', 'rb-file-types-split');
		const left = element('div', 'rb-file-types-panel rb-file-types-types');
		const typeList = list('Recognized file types', all.map(([name]) => ({ text: name })), typeIndex, index => {
			typeIndex = index; patternIndex = 0; render(); focusList('Recognized file types');
		});
		left.append(toolbar(tool('Add', 'add', false), tool('Remove', 'remove', false), tool('Edit', 'edit', false)), typeList);
		const divider = element('div', 'rb-file-types-divider');
		const right = element('div', 'rb-file-types-patterns');
		const [name, , hashbang = []] = all[typeIndex];
		const live = Boolean(target(name) && draft);
		const patterns = patternsOf(typeIndex);
		patternIndex = Math.min(patternIndex, patterns.length - 1);
		const chosen = patterns[patternIndex];
		const own = Boolean(chosen && chosen.at >= 0);
		const add = () => {
			const found = target(name);
			if (!found || !draft) return;
			wildcard('Add Wildcard', '', pattern => {
				if (duplicate(pattern, -1) || draft!.length >= 100) return 'Rocketbrain already opens files with this pattern another way.';
				draft!.push({ pattern, mode: found.mode, ...(found.mode === 'ide' ? { language: found.language } : {}) });
				patternIndex = patternsOf(typeIndex).findIndex(row => row.pattern === pattern);
				return undefined;
			});
		};
		const edit = () => {
			if (!own || !draft) return;
			wildcard('Edit Wildcard', chosen.pattern, pattern => {
				if (duplicate(pattern, chosen.at)) return 'Rocketbrain already opens files with this pattern another way.';
				draft![chosen.at] = { ...draft![chosen.at], pattern };
				patternIndex = patternsOf(typeIndex).findIndex(row => row.pattern === pattern);
				return undefined;
			});
		};
		const remove = () => {
			if (!own || !draft) return;
			draft.splice(chosen.at, 1); patternIndex = Math.max(0, patternIndex - 1); problem = ''; onChange(); render();
			focusList('File name patterns');
		};
		const section = (label: string, tools: HTMLElement, box: HTMLElement, className: string) => {
			const part = element('div', `rb-file-types-panel ${className}`);
			const caption = element('div', 'rb-file-types-caption'); caption.textContent = label;
			part.append(caption, tools, box); return part;
		};
		const patternList = list('File name patterns', patterns.map(row => ({ text: row.pattern, muted: live && row.at < 0 })), patternIndex,
			index => { patternIndex = index; render(); focusList('File name patterns'); }, 'No registered file patterns');
		patternList.addEventListener('keydown', event => {
			if (event.key === 'Insert' && live) { event.preventDefault(); add(); }
			else if (event.key === 'Delete' && own) { event.preventDefault(); remove(); }
			else if (event.key === 'Enter' && own) { event.preventDefault(); edit(); }
		});
		const hashbangList = list('HashBang patterns', hashbang.map(text => ({ text })), hashbang.length ? 0 : -1, () => undefined,
			'No registered file patterns');
		right.append(
			section('File name patterns:', toolbar(tool('Add', 'add', live, add), tool('Remove', 'remove', own, remove), tool('Edit', 'edit', own, edit)),
				patternList, 'rb-file-types-names'),
			section('HashBang patterns:', toolbar(tool('Add', 'add', false), tool('Remove', 'remove', false), tool('Edit', 'edit', false)),
				hashbangList, 'rb-file-types-hashbang'));
		split.append(left, divider, right);
		const associate = element('div', 'rb-file-types-associate');
		const button = element('button', 'rb-clone-button'); button.type = 'button'; button.disabled = true;
		button.textContent = 'Associate File Types with Rocketbrain…';
		const help = element('span', 'rb-file-types-help codicon codicon-question'); help.setAttribute('role', 'img');
		help.setAttribute('aria-label', 'Rocketbrain does not register itself with the system as the program for these files.');
		help.title = help.getAttribute('aria-label')!;
		associate.append(button, help);
		page.append(split, associate);
		if (problem) { const status = element('div', 'rb-settings-status'); status.setAttribute('role', 'status'); status.textContent = problem; page.append(status); }
	};

	const renderIgnored = (page: HTMLElement) => {
		const rows = ignored();
		ignoredIndex = Math.min(ignoredIndex, rows.length - 1);
		const stage = (next: string[]) => { ignoredDraft = next; problem = ''; onChange(); };
		const startAdd = () => { editing = -1; render(); };
		const startEdit = () => { if (ignoredIndex >= 0) { editing = ignoredIndex; render(); } };
		const remove = () => {
			if (ignoredIndex < 0) return;
			const next = [...rows]; next.splice(ignoredIndex, 1); ignoredIndex = Math.min(ignoredIndex, next.length - 1);
			stage(next); render(); focusList('Ignored files and folders');
		};
		const panel = element('div', 'rb-file-types-panel rb-file-types-ignored');
		const box = list('Ignored files and folders', rows.map(text => ({ text })), ignoredIndex, index => {
			ignoredIndex = index; render(); focusList('Ignored files and folders');
		});
		box.addEventListener('keydown', event => {
			if (event.key === 'Insert') { event.preventDefault(); startAdd(); }
			else if (event.key === 'Delete' && ignoredIndex >= 0) { event.preventDefault(); remove(); }
			else if (event.key === 'Enter' && ignoredIndex >= 0) { event.preventDefault(); startEdit(); }
		});
		if (editing !== undefined) {
			// The line being written: at the top for a new name, in place of the line for an edited one, the rest dimmed.
			const at = editing;
			const input = element('input', 'rb-file-types-line-editor'); input.type = 'text'; input.maxLength = 255;
			input.setAttribute('aria-label', 'Ignored file or folder'); input.value = at >= 0 ? rows[at] : '';
			const finish = (keep: boolean) => {
				if (editing === undefined) return;
				editing = undefined;
				const value = input.value.trim();
				if (keep && value && !/[\x00-\x1f]/u.test(value)) {
					const next = [...rows];
					if (at >= 0) next[at] = value; else next.unshift(value);
					ignoredIndex = at >= 0 ? at : 0;
					stage([...new Set(next)]);
				}
				render(); focusList('Ignored files and folders');
			};
			input.addEventListener('keydown', event => {
				if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); finish(true); }
				else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
			});
			input.addEventListener('blur', () => finish(true));
			box.classList.add('rb-file-types-list-editing');
			const rowsShown = [...box.children] as HTMLElement[];
			if (at >= 0 && rowsShown[at]) rowsShown[at].replaceChildren(input); else box.prepend(input);
			pendingFocus = input;
		}
		panel.append(toolbar(tool('Add', 'add', true, startAdd), tool('Remove', 'remove', ignoredIndex >= 0, remove),
			tool('Edit', 'edit', ignoredIndex >= 0, startEdit)), box);
		const comment = element('div', 'rb-file-types-comment');
		comment.textContent = 'Files and folders that match are left out of the Project view and of the search for files.';
		page.append(panel, comment);
	};

	const render = () => {
		content.replaceChildren(); drawn = [];
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › File Types';
		content.append(heading);
		const page = element('div', `rb-file-types-page rb-file-types-${tab}`); page.dataset.mode = mode();
		const tabs = element('div', 'rb-file-types-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'File Types');
		for (const [id, label] of [['recognized', 'Recognized File Types'], ['ignored', 'Ignored Files and Folders']] as const) {
			const button = element('button', 'rb-file-types-tab'); button.type = 'button'; button.textContent = label;
			button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(tab === id));
			button.addEventListener('click', () => { tab = id; editing = undefined; render(); });
			tabs.append(button);
		}
		page.append(tabs);
		if (tab === 'ignored') renderIgnored(page);
		else if (!draft) {
			if (!attempted) load();
			const note = element('div', 'rb-file-types-loading'); note.setAttribute('role', 'status');
			note.textContent = loading ? 'Loading file types…' : problem;
			page.append(note);
		} else renderRecognized(page);
		content.append(page);
		// Each list where it was, with its selected row in view.
		for (const box of drawn) {
			box.scrollTop = scrolls.get(box.getAttribute('aria-label') ?? '') ?? 0;
			(box.querySelector?.('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
		}
		const focus = pendingFocus; pendingFocus = undefined; focus?.focus();
	};
	const apply = async () => {
		if (!dirty()) return false;
		if (dirtyTypes() && draft && saved) {
			const result = await commands.executeCommand<{ status: string; entries: RocketbrainFileTypeEntry[] }>(
				'rocketbrain.project.fileTypesReplace', { expected: saved, entries: draft });
			if (result?.status !== 'saved' || !Array.isArray(result.entries)) throw new Error('File type associations were not saved.');
			saved = clone(result.entries); draft = clone(result.entries);
		}
		if (dirtyIgnored() && ignoredDraft) {
			// The user value keeps its other keys; a default left out is turned off, a name added is turned on.
			const defaults = exclude.defaults(), next: Record<string, unknown> = { ...(exclude.user() ?? {}) };
			const wanted = new Set(ignoredDraft.map(excludeKey));
			for (const key of new Set([...Object.keys(defaults), ...Object.keys(next)])) {
				if (wanted.has(key)) continue;
				if (defaults[key] === true) next[key] = false; else if (next[key] === true) delete next[key];
			}
			for (const key of wanted) if (defaults[key] === true) delete next[key]; else next[key] = true;
			await exclude.write(next);
			ignoredDraft = undefined;
		}
		problem = ''; onChange();
		return true;
	};
	const revert = () => { if (saved) draft = clone(saved); ignoredDraft = undefined; editing = undefined; patternIndex = 0; problem = ''; closeChild?.(); };
	return { get dirty() { return dirty(); }, render, apply, revert,
		dispose() { disposed = true; generation++; saved = undefined; draft = undefined; ignoredDraft = undefined; closeChild?.(); } };
}
// END ROCKETBRAIN FILE TYPES UI
