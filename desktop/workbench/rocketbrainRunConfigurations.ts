import type { ICommandService } from '../../platform/commands/common/commands.js';

// BEGIN ROCKETBRAIN RUN CONFIGURATIONS DIALOG
// Run | Edit Configurations: the Run/Debug Configurations dialog over the configurations the Java extension keeps
// (rocketbrain.java.runConfigDialog.*). Moved out of rocketbrainTitlebar.ts unchanged; the workbench is its host.

export interface RunConfigurationsHost {
	closeDialog: (() => void) | undefined;
	readonly disposed: boolean;
	readonly root: HTMLElement;
	readonly commands: ICommandService;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
	refreshHeaderWidgets(): void;
}

export interface RunConfigurationDialogState {
	sessionId: string; selectedId: string | null; restricted: boolean; busy: boolean;
	configurations: { id: string; name: string; type: string; dirty: boolean; created: boolean; temporary?: boolean; invalid: boolean }[];
	selected: { id: string; type: string; name: string; projectUri: string; mainClass: string;
		projectName: string; javaHome: string; args: string[]; vmArgs: string[]; created: boolean; temporary?: boolean;
		testKind: string; className: string; methodName: string; packageName: string; taskName: string;
		buildTaskChoices: { id: string; name: string; tool: string }[];
		springProfiles: string[]; springProfileSource: string;
		environmentKeys: string[]; beforeLaunch: { tool?: string; name?: string } | null; beforeLaunchTaskId: string | null;
		beforeLaunchChoices: { id: string; name: string; tool: string }[] } | null;
	templates: { id: string; label: string; create: boolean; reason?: string }[];
	projects: { uri: string; name: string; tool: string; jdk: string | null; buildOnly: boolean }[];
	problem: { step: string; message: string } | null;
	lastApply: { attempted: number; applied: number; partial: boolean } | null;
	actions: { add: boolean; apply: boolean; ok: boolean; run: boolean; debug: boolean; saveTemporary?: boolean; cancel: boolean };
}

export function openRunConfigurationsDialog(host: RunConfigurationsHost, options?: { selectedId?: string }): void {
	if (host.closeDialog || host.disposed) return;
	const document = host.root.ownerDocument;
	const previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-clone-backdrop');
	const dialog = host.element('div', 'rb-clone-dialog rb-run-config-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', 'Run/Debug Configurations');
	const header = host.element('div', 'rb-clone-header');
	const title = host.element('h2', 'rb-clone-title'); title.textContent = 'Run/Debug Configurations';
	const closeButton = host.element('button', 'rb-clone-close');
	closeButton.type = 'button'; closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
	header.append(title, closeButton);
	const body = host.element('div', 'rb-clone-body');
	const sidebar = host.element('div', 'rb-run-config-sidebar');
	const content = host.element('div', 'rb-run-config-content');
	body.append(sidebar, content);
	const footer = host.element('div', 'rb-clone-footer');
	const status = host.element('div', 'rb-clone-status');
	status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
	const actions = host.element('div', 'rb-clone-actions');
	footer.append(status, actions); dialog.append(header, body, footer);
	backdrop.append(dialog); host.root.append(backdrop);
	let state: RunConfigurationDialogState | undefined;
	let closed = false, working = false, error = '', choosingTemplate = false;
	let fields: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | undefined;
	const finish = () => {
		if (closed) return;
		closed = true; host.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		void host.refreshHeaderWidgets();
	};
	const command = async (action: string, extra: Record<string, unknown> = {}) => {
		if (!state) throw Error('Run configurations are still loading.');
		return host.commands.executeCommand<RunConfigurationDialogState | { closed: true }>(
			'rocketbrain.java.runConfigDialog.action', { sessionId: state.sessionId, action, ...extra });
	};
	const button = (label: string, onClick: () => void, primary = false) => {
		const control = host.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
		control.type = 'button'; control.textContent = label; control.addEventListener('click', onClick);
		return control;
	};
	const statusMessage = () => {
		const message = error || state?.problem?.message || (state?.lastApply?.partial
			? 'Some changes were applied. Review the remaining edits before continuing.'
			: state?.restricted ? 'Trust this workspace before editing run configurations.' : '');
		status.textContent = message;
		status.classList.toggle('rb-clone-error', Boolean(error || state?.problem));
	};
	const flushFields = async () => {
		if (!state?.selected || !fields) return;
		const selected = state.selected;
		if (['junit', 'testng', 'maven', 'gradle'].includes(selected.type)) {
			const values = ['junit', 'testng'].includes(selected.type)
				? { name: fields.name.value, projectUri: fields.projectUri.value,
					testKind: fields.testKind.value, className: fields.className.value,
					methodName: fields.methodName.value, packageName: fields.packageName.value }
				: { name: fields.name.value, projectUri: fields.projectUri.value, taskName: fields.taskName.value };
			const old = ['junit', 'testng'].includes(selected.type)
				? { name: selected.name, projectUri: selected.projectUri, testKind: selected.testKind,
					className: selected.className, methodName: selected.methodName, packageName: selected.packageName }
				: { name: selected.name, projectUri: selected.projectUri, taskName: selected.taskName };
			if (JSON.stringify(values) !== JSON.stringify(old)) {
				const result = await command('edit', { values });
				if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
			}
			return;
		}
		const values: Record<string, string | string[]> = {
			name: fields.name.value, javaHome: fields.javaHome.value,
			args: fields.args.value.split(/\r?\n/).filter(value => value.length > 0),
			vmArgs: fields.vmArgs.value.split(/\r?\n/).filter(value => value.length > 0),
		};
		if (selected.type !== 'spring-boot' || selected.created) {
			values.projectUri = fields.projectUri.value;
			values.mainClass = fields.mainClass.value;
			values.projectName = fields.projectName.value;
		}
		const old = { name: selected.name, javaHome: selected.javaHome,
			args: selected.args, vmArgs: selected.vmArgs,
			...(selected.type === 'spring-boot' && !selected.created ? {} : { projectUri: selected.projectUri,
				mainClass: selected.mainClass, projectName: selected.projectName }) };
		if (JSON.stringify(values) !== JSON.stringify(old)) {
			const result = await command('edit', { values });
			if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
		}
		if (selected.type === 'spring-boot' && selected.created && fields.springProfiles && fields.springProfileSource) {
			const profiles = fields.springProfiles.value.split(',').map(value => value.trim()).filter(Boolean);
			const profileSource = fields.springProfileSource.value;
			if (JSON.stringify(profiles) !== JSON.stringify(selected.springProfiles) || profileSource !== selected.springProfileSource) {
				const result = await command('setSpringProfiles', { profiles, profileSource });
				if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
			}
		}
	};
	const perform = async (action: string, extra: Record<string, unknown> = {}, flush = true) => {
		if (closed || working || !state) return;
		working = true; error = ''; statusMessage();
		try {
			if (flush) await flushFields();
			const result = await command(action, extra);
			if (closed) return;
			if (result && 'closed' in result) { finish(); return; }
			if (result) state = { ...result, sessionId: state.sessionId };
		} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
		finally { working = false; if (!closed) render(); }
	};
	const cancel = async () => {
		if (closed || working) return;
		if (state) {
			try { await command('cancel'); }
			catch { /* Closing the local view is still safe if its session expired. */ }
		}
		finish();
	};
	host.closeDialog = () => { void cancel(); };
	const row = (label: string, control: HTMLElement) => {
		const wrapper = host.element('label', 'rb-run-config-field');
		const caption = host.element('span', 'rb-run-config-label'); caption.textContent = label;
		wrapper.append(caption, control); return wrapper;
	};
	const input = (name: string, value: string, tag: 'input' | 'textarea' = 'input') => {
		const control = host.element(tag, 'rb-run-config-input');
		control.value = value || ''; control.setAttribute('aria-label', name);
		return control;
	};
	const showTemplates = async () => {
		if (!state || working || !state.actions.add) return;
		working = true; error = '';
		try { await flushFields(); choosingTemplate = true; }
		catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
		finally {
			working = false; render();
			if (choosingTemplate) document.defaultView?.requestAnimationFrame(() =>
				sidebar.querySelector<HTMLElement>('.rb-run-config-template-chooser button:not([disabled])')?.focus());
		}
	};
	const render = () => {
		sidebar.replaceChildren(); content.replaceChildren(); actions.replaceChildren(); fields = undefined;
		if (!state) { const loading = host.element('p', 'rb-run-config-note'); loading.textContent = 'Loading configurations…'; content.append(loading); statusMessage(); return; }
		const tools = host.element('div', 'rb-run-config-tools');
		const add = button('+', () => { void showTemplates(); });
		add.title = 'Add configuration'; add.setAttribute('aria-label', 'Add configuration'); add.disabled = !state.actions.add;
		const duplicate = button('⧉', () => { void perform('duplicate'); });
		duplicate.title = 'Duplicate'; duplicate.setAttribute('aria-label', 'Duplicate'); duplicate.disabled = !state.selected || state.restricted;
		const remove = button('−', () => { void perform('remove'); });
		remove.title = 'Remove'; remove.setAttribute('aria-label', 'Remove'); remove.disabled = !state.selected || state.restricted;
		duplicate.disabled = !state.selected || Boolean(state.selected.temporary) || state.restricted;
		tools.append(add, duplicate, remove); sidebar.append(tools);
		if (choosingTemplate) {
			const chooser = host.element('div', 'rb-run-config-template-chooser');
			for (const template of state.templates || []) {
				const choice = button(template.label, () => { choosingTemplate = false; void perform('add', { template: template.id }, false); });
				choice.className = 'rb-run-config-tree-item'; choice.disabled = !template.create;
				choice.title = template.reason || template.label; choice.setAttribute('aria-label', `Add ${template.label}`);
				chooser.append(choice);
			}
			sidebar.append(chooser);
		}
		const application = host.element('div', 'rb-run-config-tree-heading'); application.textContent = 'Application'; sidebar.append(application);
		for (const configuration of state.configurations.filter(item => item.type === 'application' && !item.temporary)) {
			const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
				void perform('select', { id: configuration.id });
			});
			item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
			item.setAttribute('aria-label', configuration.name);
			sidebar.append(item);
		}
		const spring = state.configurations.filter(item => item.type === 'spring-boot');
		if (spring.length) {
			const springHeading = host.element('div', 'rb-run-config-tree-heading'); springHeading.textContent = 'Spring Boot'; sidebar.append(springHeading);
			for (const configuration of spring) {
				const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
					void perform('select', { id: configuration.id });
				});
				item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
				item.setAttribute('aria-label', configuration.name); sidebar.append(item);
			}
		}
		for (const [kind, label] of [['junit', 'JUnit'], ['testng', 'TestNG'],
			['maven', 'Maven'], ['gradle', 'Gradle']] as const) {
			const configured = state.configurations.filter(item => item.type === kind);
			if (!configured.length) continue;
			const group = host.element('div', 'rb-run-config-tree-heading'); group.textContent = label; sidebar.append(group);
			for (const configuration of configured) {
				const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
					void perform('select', { id: configuration.id });
				});
				item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
				item.setAttribute('aria-label', configuration.name); sidebar.append(item);
			}
		}
		const temporary = state.configurations.filter(item => item.temporary);
		if (temporary.length) {
			const temporaryHeading = host.element('div', 'rb-run-config-tree-heading'); temporaryHeading.textContent = 'Temporary'; sidebar.append(temporaryHeading);
			for (const configuration of temporary) {
				const item = button(configuration.name, () => { choosingTemplate = false; void perform('select', { id: configuration.id }, false); });
				item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
				item.setAttribute('aria-label', `Temporary ${configuration.name}`); sidebar.append(item);
			}
		}
		const selection = state.selected;
		if (selection?.temporary) {
			const heading = host.element('h3', 'rb-run-config-heading'); heading.textContent = `Temporary · ${selection.name}`; content.append(heading);
			const note = host.element('p', 'rb-run-config-note'); note.textContent = `${selection.mainClass} · A temporary configuration makes way for newer ones. Save it to keep it.`; content.append(note);
			const save = button('Save configuration', () => { void perform('saveTemporary', {}, false); }, true);
			save.disabled = !state.actions.saveTemporary; content.append(save);
		} else if (selection && ['junit', 'testng', 'maven', 'gradle'].includes(selection.type)) {
			const heading = host.element('h3', 'rb-run-config-heading');
			heading.textContent = selection.type === 'testng' ? 'TestNG' :
				selection.type === 'junit' ? 'JUnit' : selection.type === 'maven' ? 'Maven' : 'Gradle';
			content.append(heading);
			const controls: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = {};
			const name = input('Name', selection.name) as HTMLInputElement;
			name.disabled = state.restricted; controls.name = name; content.append(row('Name', name));
			const project = host.element('select', 'rb-run-config-input');
			project.setAttribute('aria-label', 'Project'); project.disabled = state.restricted;
			for (const candidate of state.projects.filter(candidate =>
				['junit', 'testng'].includes(selection.type) ? !candidate.buildOnly : candidate.tool === selection.type)) {
				const option = host.element('option', ''); option.value = candidate.uri;
				option.textContent = candidate.name; project.append(option);
			}
			project.value = selection.projectUri; controls.projectUri = project; content.append(row('Project', project));
			if (['junit', 'testng'].includes(selection.type)) {
				const kind = host.element('select', 'rb-run-config-input'); kind.setAttribute('aria-label', 'Test kind');
				for (const [value, label] of [['package', 'All in package'],
					['class', 'Class'], ['method', 'Method']] as const) {
					const option = host.element('option', ''); option.value = value; option.textContent = label; kind.append(option);
				}
				kind.value = selection.testKind; kind.disabled = state.restricted;
				controls.testKind = kind; content.append(row('Test kind', kind));
				for (const [key, label] of [['packageName', 'Package'], ['className', 'Class'],
					['methodName', 'Method']] as const) {
					const field = input(label, selection[key]) as HTMLInputElement;
					field.disabled = state.restricted; controls[key] = field; content.append(row(label, field));
				}
				const note = host.element('p', 'rb-run-config-note');
				note.textContent = selection.type === 'junit'
					? 'Uses the imported project JDK and discovered classpath. Directory, Pattern, Category, Tags and UniqueId are not available here.'
					: 'Uses the imported project JDK and discovered classpath. Pattern, Group and Suite are not available here.';
				content.append(note);
			} else {
				const task = host.element('select', 'rb-run-config-input');
				task.setAttribute('aria-label', selection.type === 'maven' ? 'Run goal' : 'Run task');
				const empty = host.element('option', ''); empty.value = ''; empty.textContent = 'Choose an observed task'; task.append(empty);
				if (selection.taskName && !selection.buildTaskChoices.some(item => item.name === selection.taskName)) {
					const current = host.element('option', ''); current.value = selection.taskName;
					current.textContent = selection.taskName + ' (saved; discover to review)'; task.append(current);
				}
				for (const choice of selection.buildTaskChoices) {
					const option = host.element('option', ''); option.value = choice.name;
					option.textContent = choice.name; task.append(option);
				}
				task.value = selection.taskName; task.disabled = state.restricted;
				controls.taskName = task; content.append(row(selection.type === 'maven' ? 'Run goal' : 'Run task', task));
				const discover = button('Discover tasks and goals', () => { void perform('listBuildTasks'); });
				discover.disabled = state.restricted; content.append(discover);
				const note = host.element('p', 'rb-run-config-note');
				note.textContent = 'Runs one observed task in the imported project. Additional arguments, profiles, remote targets and build-script debugging are not available here.';
				content.append(note);
			}
			fields = controls;
		} else if (selection) {
			const heading = host.element('h3', 'rb-run-config-heading'); heading.textContent = selection.type === 'spring-boot' ? 'Spring Boot' : 'Application';
			content.append(heading);
			const controls: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = {};
			for (const [name, label, value] of [
				['name', 'Name', selection.name], ['mainClass', 'Main class', selection.mainClass],
				['projectName', 'Module', selection.projectName], ['javaHome', 'JRE', selection.javaHome]
			]) {
				const field = input(label, value); field.disabled = state.restricted || selection.type === 'spring-boot' && !selection.created && (name === 'mainClass' || name === 'projectName');
				controls[name] = field; content.append(row(label, field));
			}
			const project = host.element('select', 'rb-run-config-input');
			project.setAttribute('aria-label', 'Project'); project.disabled = state.restricted || selection.type === 'spring-boot' && !selection.created;
			for (const candidate of state.projects) {
				const option = host.element('option', ''); option.value = candidate.uri;
				option.textContent = candidate.name + (candidate.buildOnly ? ' (build only)' : ''); option.disabled = candidate.buildOnly;
				project.append(option);
			}
			project.value = selection.projectUri; controls.projectUri = project;
				content.insertBefore(row('Project', project), content.children[2] || null);
			for (const [name, label, values] of [
				['args', 'Program arguments (one per line)', selection.args],
				['vmArgs', 'VM options (one per line)', selection.vmArgs]
			] as const) {
				const field = input(label, values.join('\n'), 'textarea'); field.disabled = state.restricted;
				controls[name] = field; content.append(row(label, field));
			}
			fields = controls;
			if (selection.type === 'spring-boot' && selection.created) {
				const profiles = input('Active profiles (comma separated)', selection.springProfiles.join(', '));
				profiles.disabled = state.restricted; controls.springProfiles = profiles;
				content.append(row('Active profiles', profiles));
				const source = host.element('select', 'rb-run-config-input'); source.setAttribute('aria-label', 'Profile source');
				for (const [value, label] of [['environment', 'Environment'], ['jvm', 'VM options'], ['arguments', 'Program arguments']] as const) {
					const option = host.element('option', ''); option.value = value; option.textContent = label; source.append(option);
				}
				source.value = selection.springProfileSource; source.disabled = state.restricted;
				controls.springProfileSource = source; content.append(row('Profile source', source));
			}
			const before = host.element('section', 'rb-run-config-section');
			const beforeHeading = host.element('h4', ''); beforeHeading.textContent = 'Before launch'; before.append(beforeHeading);
			const beforeText = host.element('p', 'rb-run-config-note');
			const currentBefore = selection.beforeLaunch;
			beforeText.textContent = currentBefore?.name ? `${currentBefore.tool || 'Build'} · ${currentBefore.name}` : 'No task selected.';
			before.append(beforeText);
			const beforeChoices = host.element('select', 'rb-run-config-input');
			beforeChoices.setAttribute('aria-label', 'Before launch task');
			const none = host.element('option', ''); none.value = ''; none.textContent = 'None'; beforeChoices.append(none);
			for (const choice of selection.beforeLaunchChoices) {
				const option = host.element('option', ''); option.value = choice.id;
				option.textContent = `${choice.tool} · ${choice.name}`; beforeChoices.append(option);
			}
			beforeChoices.value = selection.beforeLaunchTaskId || '';
			beforeChoices.disabled = state.restricted;
			beforeChoices.addEventListener('change', () => { void perform('setBeforeLaunch', { taskId: beforeChoices.value || null }); });
			const discover = button('Discover build tasks', () => { void perform('listBeforeLaunch'); });
			discover.disabled = state.restricted;
			before.append(beforeChoices, discover); content.append(before);
			const environment = host.element('section', 'rb-run-config-section');
			const environmentHeading = host.element('h4', ''); environmentHeading.textContent = 'Environment variables'; environment.append(environmentHeading);
			const keys = host.element('p', 'rb-run-config-note');
			keys.textContent = selection.environmentKeys.length ? `Saved names: ${selection.environmentKeys.join(', ')}. Values are hidden.` : 'No variables saved.';
			environment.append(keys);
			const editEnvironment = button('Replace values…', () => {
				const editor = host.element('div', 'rb-run-config-environment-editor');
				const pairs: { key: HTMLInputElement; value: HTMLInputElement }[] = [];
				const addPair = () => {
					const pair = host.element('div', 'rb-run-config-environment-pair');
					const key = input('Variable name', '') as HTMLInputElement;
					const value = input('Variable value', '') as HTMLInputElement; value.type = 'password';
					pairs.push({ key, value }); pair.append(key, value); editor.append(pair);
				};
				addPair();
				const addVariable = button('Add variable', addPair);
				const replace = button('Replace all', () => {
					const values: Record<string, string> = Object.create(null);
					for (const pair of pairs) if (pair.key.value.trim()) values[pair.key.value.trim()] = pair.value.value;
					void perform('setEnvironment', { values });
					for (const pair of pairs) pair.value.value = '';
				});
				editor.append(addVariable, replace); environment.append(editor); editEnvironment.disabled = true;
			});
			editEnvironment.disabled = state.restricted; environment.append(editEnvironment); content.append(environment);
		} else {
			const empty = host.element('p', 'rb-run-config-note'); empty.textContent = 'Select a configuration or add one from a template.'; content.append(empty);
		}
		const run = button('Run', () => { void perform('run', { debug: false }); }, true);
		const debug = button('Debug', () => { void perform('run', { debug: true }); });
		const apply = button('Apply', () => { void perform('apply'); });
		const ok = button('OK', () => { void perform('ok'); }, true);
		const cancelButton = button('Cancel', () => { void cancel(); });
		run.disabled = !state.actions.run; debug.disabled = !state.actions.debug;
		apply.disabled = ok.disabled = state.restricted;
		actions.append(run, debug, apply, ok, cancelButton); statusMessage();
	};
	closeButton.addEventListener('click', () => { void cancel(); });
	dialog.addEventListener('keydown', event => {
		if (event.altKey && event.key === 'Insert' && state?.actions.add) {
			event.preventDefault(); event.stopPropagation(); void showTemplates();
		} else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (choosingTemplate) { choosingTemplate = false; render(); } else void cancel(); }
		else if (event.key === 'Tab') {
			const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')];
			const first = focusable[0], last = focusable.at(-1);
			if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
		}
	});
	render();
	void host.commands.executeCommand<RunConfigurationDialogState>('rocketbrain.java.runConfigDialog.open', options)
		.then(result => {
			if (closed) {
				if (result?.sessionId) void host.commands.executeCommand('rocketbrain.java.runConfigDialog.action',
					{ sessionId: result.sessionId, action: 'cancel' }).catch(() => {});
				return;
			}
			if (!result?.sessionId) throw Error('Run configuration dialog did not return a session.');
			state = result; render();
			document.defaultView?.requestAnimationFrame(() => sidebar.querySelector<HTMLElement>('.rb-run-config-tree-item')?.focus() || closeButton.focus());
		})
		.catch(failure => { if (!closed) { error = failure instanceof Error ? failure.message : String(failure); render(); } });
}
// END ROCKETBRAIN RUN CONFIGURATIONS DIALOG
