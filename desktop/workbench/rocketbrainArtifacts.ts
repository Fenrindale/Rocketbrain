import type { ICommandService } from '../../platform/commands/common/commands.js';
import type { INotificationService } from '../../platform/notification/common/notification.js';
import type { IQuickInputService } from '../../platform/quickinput/common/quickInput.js';

// BEGIN ROCKETBRAIN ARTIFACTS UI
export interface RocketbrainArtifact {
	id: string; name: string; moduleUri: string; mainClass: string;
	libraryMode: 'copy' | 'extract'; includeTests: boolean;
	manifestDirectory: string; outputDirectory: string;
}
export interface RocketbrainArtifactProject {
	uri: string; root: string; name: string; revision: string; artifactRevision: string;
	libraries: { name: string; path: string | null }[]; artifacts: RocketbrainArtifact[];
}

export function createArtifactPanel(host: any, dialog: HTMLElement, commands: ICommandService,
	getProjects: () => RocketbrainArtifactProject[], getRestricted: () => boolean,
	updateModel: (model: any) => void, notify: (message: string, error?: boolean) => void,
	renderParent: () => void) {
	let selectedId = '';
	let draft: RocketbrainArtifact | undefined;
	let wizard: HTMLElement | undefined;
	let menu: HTMLElement | undefined;
	let busy = false;
	const element = (tag: string, className: string) => host.element(tag, className) as HTMLElement;
	const button = (label: string, action: () => void, primary = false) => {
		const control = element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : '')) as HTMLButtonElement;
		control.type = 'button'; control.textContent = label; control.addEventListener('click', action); return control;
	};
	const note = (value: string) => { const text = element('p', 'rb-project-structure-note'); text.textContent = value; return text; };
	const field = (label: string, control: HTMLElement) => {
		const row = element('label', 'rb-jar-field');
		const caption = element('span', 'rb-project-structure-field-label'); caption.textContent = label;
		control.setAttribute('aria-label', label); row.append(caption, control); return row;
	};
	const closeMenu = () => { menu?.remove(); menu = undefined; };
	const closeWizard = () => { wizard?.remove(); wizard = undefined; };
	const item = () => getProjects().flatMap(project => (project.artifacts || []).map(artifact => ({ project, artifact })))
		.find(row => row.artifact.id === selectedId);
	const outputFor = (project: RocketbrainArtifactProject, name: string) =>
		project.root.replace(/[\\/]$/, '') + '\\out\\artifacts\\' + name;
	const showWizard = (initial?: RocketbrainArtifact) => {
		if (busy || getRestricted()) return;
		closeMenu(); closeWizard();
		const projects = getProjects();
		if (!projects.length) { notify('Import a Java module before creating a JAR artifact.', true); return; }
		const selected = initial && projects.find(project => project.uri === initial.moduleUri) || projects[0];
		const values: RocketbrainArtifact = initial ? { ...initial } : {
			id: '', name: selected.name, moduleUri: selected.uri, mainClass: '', libraryMode: 'copy',
			includeTests: false, manifestDirectory: selected.root, outputDirectory: outputFor(selected, selected.name)
		};
		let nameEdited = Boolean(initial);
		const overlay = element('div', 'rb-jar-wizard-backdrop');
		const panel = element('section', 'rb-jar-wizard');
		panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
		panel.setAttribute('aria-label', 'Create JAR from Modules');
		const title = element('h3', 'rb-jar-wizard-title'); title.textContent = 'Create JAR from Modules';
		const form = element('div', 'rb-jar-wizard-form');
		const status = element('div', 'rb-clone-status'); status.setAttribute('role', 'status');
		const actions = element('div', 'rb-clone-actions');
		const module = element('select', 'rb-jar-input') as HTMLSelectElement;
		for (const project of projects) {
			const choice = element('option', '') as HTMLOptionElement;
			choice.value = project.uri; choice.textContent = project.name; module.append(choice);
		}
		module.value = values.moduleUri;
		module.disabled = Boolean(initial);
		const name = element('input', 'rb-jar-input') as HTMLInputElement;
		name.value = values.name; name.placeholder = 'Artifact name';
		const main = element('input', 'rb-jar-input') as HTMLInputElement;
		main.value = values.mainClass; main.placeholder = 'Fully qualified main class (optional)';
		const browseMain = button('Browse…', () => { void (async () => {
			status.textContent = 'Finding Java main classes…';
			try {
				const classes = await commands.executeCommand<string[]>('rocketbrain.java.projectStructure.mainClasses',
					{ projectUri: module.value });
				if (!wizard || wizard !== overlay) return;
				const list = element('div', 'rb-jar-main-classes'); list.setAttribute('aria-label', 'Main classes');
				if (!classes?.length) list.append(note('No main class was reported by the Java engine.'));
				for (const qualified of classes || []) list.append(button(qualified, () => {
					main.value = qualified; list.remove(); status.textContent = '';
				}));
				form.querySelector('.rb-jar-main-classes')?.remove(); form.append(list); status.textContent = '';
			} catch (error) { status.textContent = String(error); }
		})() });
		const mainRow = element('div', 'rb-jar-inline'); mainRow.append(main, browseMain);
		const libraries = element('select', 'rb-jar-input') as HTMLSelectElement;
		for (const [value, label] of [['copy', 'Copy to the output directory and link via manifest'],
			['extract', 'Extract to the target JAR']] as const) {
			const choice = element('option', '') as HTMLOptionElement;
			choice.value = value; choice.textContent = label; libraries.append(choice);
		}
		libraries.value = values.libraryMode;
		const manifest = element('input', 'rb-jar-input') as HTMLInputElement;
		manifest.value = values.manifestDirectory;
		const browseManifest = button('Browse…', () => { void (async () => {
			try {
				const picked = await commands.executeCommand<{ directory: string } | null>(
					'rocketbrain.java.projectStructure.pickManifestDirectory', { projectUri: module.value });
				if (picked?.directory && wizard === overlay) manifest.value = picked.directory;
			} catch (error) { status.textContent = String(error); }
		})() });
		const manifestRow = element('div', 'rb-jar-inline'); manifestRow.append(manifest, browseManifest);
		const tests = element('input', '') as HTMLInputElement; tests.type = 'checkbox'; tests.checked = values.includeTests;
		const testsLabel = element('label', 'rb-jar-checkbox');
		const testsText = element('span', ''); testsText.textContent = 'Include tests'; testsLabel.append(tests, testsText);
		module.addEventListener('change', () => {
			const project = projects.find(row => row.uri === module.value)!;
			values.moduleUri = project.uri;
			if (!nameEdited) { name.value = project.name; values.name = project.name; }
			manifest.value = project.root; values.manifestDirectory = project.root;
			values.outputDirectory = outputFor(project, name.value);
		});
		name.addEventListener('input', () => { nameEdited = true; });
		form.append(field('Module', module), field('Artifact name', name), field('Main class', mainRow),
			field('JAR files from libraries', libraries), field('Directory for META-INF/MANIFEST.MF', manifestRow), testsLabel);
		const support = note('The manifest is generated at build time. This build supports copied libraries and main output only.');
		const updateSupport = () => { support.textContent = libraries.value === 'extract' || tests.checked
			? 'This choice can be saved, but Build Artifact is unavailable for extracted libraries or included tests.'
			: 'The manifest is generated at build time. This build supports copied libraries and main output only.'; };
		libraries.addEventListener('change', updateSupport); tests.addEventListener('change', updateSupport);
		form.append(support);
		if (initial) form.append(note('To use another module, create a new artifact from +.'));
		form.append(note('The selected manifest directory is stored with the definition. The build writes its manifest into the artifact output, not into this project directory.'));
		updateSupport();
		actions.append(button('OK', () => {
			const project = projects.find(row => row.uri === module.value)!;
			const chosen = name.value.trim();
			if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(chosen)) {
				status.textContent = 'Use a short artifact name without spaces or path separators.'; return;
			}
			if (!/^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)*[A-Za-z_$][A-Za-z0-9_$]*$/.test(main.value.trim()) && main.value.trim()) {
				status.textContent = 'Enter a fully qualified Java main class or leave it empty.'; return;
			}
			const outputDirectory = initial && chosen === initial.name && project.uri === initial.moduleUri
				? values.outputDirectory : outputFor(project, chosen);
			draft = { ...values, name: chosen, moduleUri: project.uri, mainClass: main.value.trim(),
				libraryMode: libraries.value as 'copy' | 'extract', manifestDirectory: manifest.value.trim(),
				includeTests: tests.checked, outputDirectory };
			selectedId = draft.id; closeWizard(); renderParent();
		}, true), button('Cancel', closeWizard));
		panel.append(title, form, status, actions); overlay.append(panel); dialog.append(overlay);
		overlay.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeWizard(); }
			else if (event.key === 'Tab') {
				const focusable = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && dialog.ownerDocument.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && dialog.ownerDocument.activeElement === last) { event.preventDefault(); first?.focus(); }
				event.stopPropagation();
			}
		});
		overlay.addEventListener('click', event => { if (event.target === overlay) closeWizard(); });
		wizard = overlay; module.focus();
	};
	const showAddMenu = (anchor: HTMLElement) => {
		closeMenu();
		const popover = element('div', 'rb-jar-add-menu'); popover.setAttribute('role', 'menu');
		const jar = button('JAR ▸', () => {
			popover.replaceChildren(button('From modules with dependencies…', () => showWizard()));
			popover.querySelector<HTMLButtonElement>('button')?.focus();
		});
		popover.append(jar); anchor.parentElement?.append(popover); menu = popover; jar.focus();
	};
	const render = (content: HTMLElement) => {
		const projects = getProjects();
		const shell = element('div', 'rb-jar-artifacts');
		const sidebar = element('div', 'rb-jar-artifact-list');
		const toolbar = element('div', 'rb-jar-artifact-toolbar');
		const add = button('+', () => showAddMenu(add)); add.setAttribute('aria-label', 'Add artifact');
		add.disabled = getRestricted() || busy || !projects.length;
		toolbar.append(add); sidebar.append(toolbar);
		const all = projects.flatMap(project => (project.artifacts || []).map(artifact => ({ project, artifact })));
		for (const row of all) {
			const entry = button(row.artifact.name, () => { selectedId = row.artifact.id; draft = undefined; renderParent(); });
			entry.className = 'rb-project-structure-tree-item' + (selectedId === row.artifact.id ? ' rb-project-structure-selected' : '');
			entry.title = row.project.name + ' · ' + row.artifact.name; sidebar.append(entry);
		}
		if (draft && !draft.id) {
			const entry = button(draft.name + ' (pending)', () => { selectedId = ''; renderParent(); });
			entry.className = 'rb-project-structure-tree-item rb-project-structure-selected'; sidebar.append(entry);
		}
		const details = element('div', 'rb-jar-artifact-details');
		const selected = draft || item()?.artifact;
		if (!selected) details.append(note('Select an artifact, or click + → JAR → From modules with dependencies…'));
		else {
			const project = projects.find(row => row.uri === selected.moduleUri);
			const heading = element('h4', 'rb-project-structure-heading'); heading.textContent = selected.name; details.append(heading);
			const line = (label: string, value: string) => {
				const row = element('div', 'rb-project-structure-field');
				const caption = element('span', 'rb-project-structure-field-label'); caption.textContent = label;
				const text = element('span', 'rb-project-structure-field-value'); text.textContent = value;
				row.append(caption, text); details.append(row);
			};
			line('Type', 'JAR'); line('Module', project?.name || selected.moduleUri);
			line('Main class', selected.mainClass || 'None');
			line('Libraries', selected.libraryMode === 'copy' ? 'Copy to output and link via manifest' : 'Extract to target JAR');
			line('Manifest directory', selected.manifestDirectory);
			line('Include tests', selected.includeTests ? 'Yes' : 'No');
			line('Output directory', selected.outputDirectory);
			const controls = element('div', 'rb-project-structure-source-actions');
			controls.append(button('Edit…', () => showWizard(selected)));
			if (draft) controls.append(button('Discard Change', () => { draft = undefined; renderParent(); }));
			else {
				const build = button('Build Artifact', () => { void (async () => {
				if (busy) return; busy = true; renderParent();
				try {
					const built = await commands.executeCommand<{ file: string }>('rocketbrain.java.projectStructure.buildArtifact',
						{ projectUri: selected.moduleUri, artifactId: selected.id });
					notify('Built JAR artifact: ' + built.file);
				} catch (error) { notify(String(error), true); }
				finally { busy = false; renderParent(); }
				})() });
				build.disabled = busy || selected.libraryMode === 'extract' || selected.includeTests || getRestricted();
				controls.append(build);
				if (selected.libraryMode === 'extract' || selected.includeTests)
					details.append(note('Build Artifact is unavailable for extracted libraries or included tests.'));
			}
			details.append(controls);
			if (draft) details.append(note('This artifact is staged. Choose Apply or OK in Project Structure to save it.'));
		}
		shell.append(sidebar, details); content.append(shell);
	};
	const apply = async () => {
		if (!draft || busy) return false;
		const project = getProjects().find(row => row.uri === draft!.moduleUri);
		if (!project) { notify('The selected module changed. Reopen Project Structure.', true); return false; }
		busy = true; renderParent();
		try {
			const result = await commands.executeCommand<{ status: string; artifact: RocketbrainArtifact; model: any }>(
				'rocketbrain.java.projectStructure.saveArtifact', { projectUri: project.uri,
					modelRevision: project.revision, artifactRevision: project.artifactRevision, artifact: draft });
			if (result?.status !== 'applied') throw Error('The JAR artifact was not saved.');
			selectedId = result.artifact.id; draft = undefined; updateModel(result.model);
			notify('JAR artifact saved.'); return true;
		} catch (error) { notify(String(error), true); return false; }
		finally { busy = false; renderParent(); }
	};
	return { render, apply, hasPending: () => Boolean(draft), dispose: () => { closeMenu(); closeWizard(); draft = undefined; } };
}

// Project Structure and Build Artifacts, opened by the workbench (rocketbrainTitlebar.ts) with itself as the host.
export interface ProjectStructureHost {
	closeDialog: (() => void) | undefined;
	readonly disposed: boolean;
	readonly root: HTMLElement;
	readonly commands: ICommandService;
	readonly notifications: INotificationService;
	readonly quickInput: IQuickInputService;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
	openProjectStructure(): void;
}
export interface ProjectStructureDialogState {
	projects: { id: string; uri: string; root: string; name: string; tool: string; buildOnly: boolean;
		jdk: string | null; languageLevel: string | null; outputRoots: string[];
		sourceRoots: { path: string; name: string; scope: string; generated: boolean; unavailable: boolean }[];
		libraries: { name: string; path: string | null; kind: string | null }[];
		facets?: { id: string; name: string; files: { relative: string; kind: string }[];
			scanIncomplete: boolean }[];
		recordedModules?: { file: string; name: string; contentRoots: string[];
			sourceRoots: { path: string; scope: 'main' | 'test' }[];
			state: 'descriptor-current' | 'descriptor-changed' | 'descriptor-unavailable';
			indexedByJavaEngine: boolean }[];
		recordedModulesProblem?: string | null;
		editableSources: boolean; revision: string; artifactRevision: string; artifacts: RocketbrainArtifact[] }[];
	restricted: boolean; problem: string | null;
}

export function openProjectStructureDialog(host: ProjectStructureHost): void {
	if (host.closeDialog || host.disposed) return;
	const document = host.root.ownerDocument;
	const previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-clone-backdrop');
	const dialog = host.element('div', 'rb-clone-dialog rb-project-structure-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', 'Project Structure');
	const header = host.element('div', 'rb-clone-header');
	const title = host.element('h2', 'rb-clone-title'); title.textContent = 'Project Structure';
	const close = host.element('button', 'rb-clone-close');
	close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
	header.append(title, close);
	const body = host.element('div', 'rb-clone-body');
	const navigation = host.element('nav', 'rb-project-structure-navigation');
	navigation.setAttribute('aria-label', 'Project Structure sections');
	const content = host.element('div', 'rb-project-structure-content');
	body.append(navigation, content);
	const footer = host.element('div', 'rb-clone-footer');
	const status = host.element('div', 'rb-clone-status');
	status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
	const actions = host.element('div', 'rb-clone-actions'); footer.append(status, actions);
	dialog.append(header, body, footer); backdrop.append(dialog); host.root.append(backdrop);
	let state: ProjectStructureDialogState | undefined;
	let selectedUri = '', selectedSource = '';
	let selectedLibraryIndex = -1;
	let section: 'project' | 'modules' | 'libraries' | 'facets' | 'artifacts' = 'project';
	let moduleTab: 'Sources' | 'Dependencies' | 'Paths' = 'Sources';
	let pending: { action: 'add' | 'remove'; directory: string; projectUri: string; revision: string } | undefined;
	let closed = false, working = false, error = '', message = '';
	const finish = () => {
		if (closed) return;
		closed = true; artifactPanel.dispose(); host.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
	};
	const button = (label: string, onClick: () => void, primary = false) => {
		const control = host.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
		control.type = 'button'; control.textContent = label; control.addEventListener('click', onClick);
		return control;
	};
	const note = (value: string) => {
		const paragraph = host.element('p', 'rb-project-structure-note'); paragraph.textContent = value; return paragraph;
	};
	const field = (label: string, value: string) => {
		const row = host.element('div', 'rb-project-structure-field');
		const caption = host.element('span', 'rb-project-structure-field-label'); caption.textContent = label;
		const text = host.element('span', 'rb-project-structure-field-value'); text.textContent = value;
		row.append(caption, text); return row;
	};
	const current = () => state?.projects.find(project => project.uri === selectedUri) || state?.projects[0];
	const artifactPanel = createArtifactPanel(host, dialog, host.commands,
		() => state?.projects || [], () => Boolean(state?.restricted || working || pending),
		model => { state = model; }, (value, failed) => { if (failed) error = value; else { error = ''; message = value; } },
		() => { if (!closed) render(); });
	const render = () => {
		navigation.replaceChildren(); content.replaceChildren(); actions.replaceChildren();
		const project = current();
		const treeHeading = host.element('div', 'rb-project-structure-tree-heading');
		treeHeading.textContent = 'Project Settings'; navigation.append(treeHeading);
		for (const [id, label] of [['project', 'Project'], ['modules', 'Modules'],
			['libraries', 'Libraries'], ['facets', 'Facets'], ['artifacts', 'Artifacts']] as const) {
			const row = button(label, () => { section = id; error = ''; render(); });
			row.className = 'rb-project-structure-tree-item' + (section === id ? ' rb-project-structure-selected' : '');
			row.setAttribute('aria-current', section === id ? 'page' : 'false'); navigation.append(row);
		}
		if (section === 'modules') {
			for (const module of state?.projects || []) {
				const row = button(module.name, () => { selectedUri = module.uri; selectedSource = ''; selectedLibraryIndex = -1; render(); });
				row.className = 'rb-project-structure-tree-item rb-project-structure-module' +
					(selectedUri === module.uri ? ' rb-project-structure-selected' : '');
				row.title = module.root; row.disabled = Boolean(pending && pending.projectUri !== module.uri);
				navigation.append(row);
			}
		}
		if (!state) content.append(note(error || 'Loading project structure…'));
		else if (!project) content.append(note(state.problem || 'No Java project is open. Open or import a project, then return here.'));
		else {
			const heading = host.element('h3', 'rb-project-structure-heading');
			heading.textContent = section === 'project' ? 'Project' : section === 'modules' ? project.name :
				section[0].toUpperCase() + section.slice(1); content.append(heading);
			if (section === 'project') {
				content.append(field('Project SDK', project.jdk || 'Not reported by the Java engine'),
					field('Language level', project.languageLevel || 'Not reported by the Java engine'),
					field('Compiler output', project.outputRoots.join(', ') || 'Not reported by the Java engine'));
				content.append(note('These values come from the imported Java project model. Change a Maven or Gradle project in its build files and reimport it.'));
			} else if (section === 'modules') {
				content.append(field('Module', project.root), field('Project model', project.tool));
				const tabs = host.element('div', 'rb-project-structure-tabs');
				for (const name of ['Sources', 'Dependencies', 'Paths'] as const) {
					const tab = button(name, () => { moduleTab = name; render(); });
					tab.className = 'rb-project-structure-tab' + (moduleTab === name ? ' rb-project-structure-selected' : '');
					tab.setAttribute('aria-selected', String(moduleTab === name)); tabs.append(tab);
				}
				content.append(tabs);
				if (moduleTab === 'Sources') {
					const list = host.element('div', 'rb-project-structure-sources');
					for (const root of project.sourceRoots) {
						const row = button(root.name + (root.scope === 'test' ? ' · Test' : root.generated ? ' · Generated' : ''),
							() => { selectedSource = root.path; render(); });
						row.className = 'rb-project-structure-source' + (selectedSource === root.path ? ' rb-project-structure-selected' : '');
						row.title = root.path; row.disabled = root.unavailable; list.append(row);
					}
					content.append(list);
					const controls = host.element('div', 'rb-project-structure-source-actions');
					const add = button('Add Sources Root…', () => { void chooseSourceRoot(); });
					const remove = button('Remove Sources Root', () => {
						if (!selectedSource) return;
						pending = { action: 'remove', directory: selectedSource, projectUri: project.uri, revision: project.revision };
						message = 'Source files will remain on disk.'; render();
					});
					const root = project.sourceRoots.find(item => item.path === selectedSource);
					add.disabled = remove.disabled = !project.editableSources || state.restricted || working || artifactPanel.hasPending();
					remove.disabled = remove.disabled || !root || root.generated || root.scope === 'test';
					controls.append(add, remove); content.append(controls);
					if (!project.editableSources) content.append(note('Build-managed source roots are read only here. Change the Maven or Gradle build file, then reimport.'));
					if (project.recordedModulesProblem) content.append(note('Recorded .iml modules: ' + project.recordedModulesProblem));
					if (project.recordedModules?.length) {
						content.append(note('Modules imported from .iml'));
						for (const module of project.recordedModules) {
							content.append(field(module.name + (module.state === 'descriptor-current' ? '' : ' · ' + module.state) +
								(module.indexedByJavaEngine ? ' · Java engine indexed' : ' · Java engine not confirmed'),
								module.file));
						}
					}
				} else if (moduleTab === 'Dependencies') {
					content.append(field('Module SDK', project.jdk || 'Not reported by the Java engine'));
					const list = host.element('div', 'rb-project-structure-dependencies');
					list.setAttribute('aria-label', 'Observed module dependencies');
					if (!project.libraries.length) list.append(note('No runtime classpath entries were reported by the Java engine.'));
					for (const [index, library] of project.libraries.entries()) {
						const entry = library.kind === 'modulepath' ? 'Module path' : 'Class path';
						const row = button(`${index + 1}. ${library.name} · ${entry}`, () => { selectedLibraryIndex = index; render(); });
						row.className = 'rb-project-structure-dependency' + (selectedLibraryIndex === index ? ' rb-project-structure-selected' : '');
						row.setAttribute('aria-current', selectedLibraryIndex === index ? 'true' : 'false');
						row.title = library.path || library.name; list.append(row);
					}
					content.append(list);
					const selected = project.libraries[selectedLibraryIndex];
					if (selected) content.append(field('Selected entry', selected.name),
						field('Java engine path', selected.path || 'Unavailable in the imported model'),
						field('Entry type', selected.kind === 'modulepath' ? 'Module path' : 'Class path'));
					content.append(note('These are observed runtime classpath entries. Dependency scope and editing are not available from this imported model; change Maven or Gradle dependencies in the build file.'));
				} else content.append(field('Compiler output', project.outputRoots.join(', ') || 'Not reported by the Java engine'));
			} else if (section === 'libraries') {
				content.append(note('Libraries observed in the imported Java model. Edit build-managed dependencies in the build file.'));
				for (const library of project.libraries) content.append(field(library.name, library.path || library.kind || 'Observed library'));
			} else if (section === 'facets') {
				if (!project.facets?.length) content.append(note('No created-source framework metadata is available for this project.'));
				for (const facet of project.facets || []) {
					content.append(field('Framework', facet.name));
					for (const file of facet.files) content.append(field(
						file.kind === 'spring-beans-xml' ? 'Spring XML at import' : 'Java configuration at import',
						file.relative));
					if (facet.scanIncomplete) content.append(note('The framework scan reached its review limit.'));
				}
			} else artifactPanel.render(content);
		}
		if (pending) {
			const staged = host.element('div', 'rb-project-structure-pending');
			staged.append(note(`${pending.action === 'add' ? 'Mark' : 'Unmark'} ${pending.directory} as Sources Root on Apply.`),
				button('Discard Change', () => { pending = undefined; message = ''; render(); }));
			content.append(staged);
		}
		const apply = button('Apply', () => { void applyChange(false); });
		apply.disabled = (!pending && !artifactPanel.hasPending()) || working || Boolean(state?.restricted);
		const ok = button('OK', () => { void applyChange(true); }, true);
		ok.disabled = working;
		const cancel = button('Cancel', finish); cancel.disabled = working;
		actions.append(apply, ok, cancel);
		status.textContent = error || state?.problem || (state?.restricted ? 'Trust the workspace to edit source roots.' : message);
		status.classList.toggle('rb-clone-error', Boolean(error || state?.problem));
	};
	const chooseSourceRoot = async () => {
		const project = current(); if (!project || working) return;
		working = true; error = ''; render();
		try {
			const picked = await host.commands.executeCommand<{ directory: string } | null>(
				'rocketbrain.java.projectStructure.pickSourceRoot', { projectUri: project.uri, revision: project.revision });
			if (closed) return;
			if (picked?.directory) { pending = { action: 'add', directory: picked.directory,
				projectUri: project.uri, revision: project.revision }; message = 'Source files will remain on disk.'; }
		} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
		finally { working = false; if (!closed) render(); }
	};
	const applyChange = async (closeAfter: boolean) => {
		if (closed || working) return;
		if (!pending && artifactPanel.hasPending()) {
			const applied = await artifactPanel.apply();
			if (applied && closeAfter) finish();
			return;
		}
		if (!pending) { if (closeAfter) finish(); return; }
		working = true; error = ''; render();
		try {
			const result = await host.commands.executeCommand<{ status: string; message?: string; model?: ProjectStructureDialogState }>(
				'rocketbrain.java.projectStructure.apply', pending);
			if (closed) return;
			if (result?.status !== 'applied' || !result.model) {
				pending = undefined; error = result?.message || 'The source root change could not be confirmed. Reopen Project Structure.';
			} else { state = result.model; pending = undefined; selectedSource = ''; message = 'Project structure updated.';
				if (closeAfter) { finish(); return; } }
		} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
		finally { working = false; if (!closed) render(); }
	};
	host.closeDialog = () => { if (!working) finish(); };
	close.addEventListener('click', () => { if (!working) finish(); });
	backdrop.addEventListener('click', event => { if (event.target === backdrop && !working) finish(); });
	dialog.addEventListener('keydown', event => {
		if (event.key === 'Escape' && !working) { event.preventDefault(); event.stopPropagation(); finish(); }
		else if (event.key === 'Tab') {
			const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled])')];
			const first = focusable[0], last = focusable.at(-1);
			if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
		}
	});
	render();
	void host.commands.executeCommand<ProjectStructureDialogState>('rocketbrain.java.projectStructure.open')
		.then(result => {
			if (closed) return;
			if (!result || !Array.isArray(result.projects)) throw Error('Project Structure did not return a Java project model.');
			state = result; selectedUri = result.projects[0]?.uri || ''; render();
			document.defaultView?.requestAnimationFrame(() => navigation.querySelector<HTMLElement>('.rb-project-structure-tree-item')?.focus() || close.focus());
		}).catch(failure => { if (!closed) { error = failure instanceof Error ? failure.message : String(failure); render(); } });
}

export async function openBuildArtifactsDialog(host: ProjectStructureHost): Promise<void> {
	try {
		const model = await host.commands.executeCommand<ProjectStructureDialogState>('rocketbrain.java.projectStructure.open');
		const artifacts = model?.projects.flatMap(project => (project.artifacts || []).map(artifact => ({
			projectUri: project.uri, name: artifact.name, projectName: project.name, artifactId: artifact.id
		}))) || [];
		if (!artifacts.length) {
			host.openProjectStructure();
			return;
		}
		const selected = await host.quickInput.pick(artifacts.map(artifact => ({
			label: artifact.name, description: artifact.projectName, artifact
		})), { placeHolder: 'Build Artifacts · select a JAR artifact' });
		if (!selected) return;
		const action = await host.quickInput.pick([
			{ label: 'Build', id: 'build' }, { label: 'Edit…', id: 'edit' }
		], { placeHolder: selected.artifact.name });
		if (!action) return;
		if (action.id === 'edit') { host.openProjectStructure(); return; }
		const result = await host.commands.executeCommand<{ file: string }>('rocketbrain.java.projectStructure.buildArtifact', {
			projectUri: selected.artifact.projectUri, artifactId: selected.artifact.artifactId
		});
		if (result?.file) host.notifications.info('Built JAR artifact: ' + result.file);
	} catch (error) { host.notifications.error(error); }
}
// END ROCKETBRAIN ARTIFACTS UI
