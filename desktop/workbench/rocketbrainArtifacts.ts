import type { ICommandService } from '../../platform/commands/common/commands.js';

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
// END ROCKETBRAIN ARTIFACTS UI
