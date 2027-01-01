import { createGitTree, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN PROJECT DIALOGS
// Rename, Delete, Move and Copy of the Project tool window, the questions about folders and packages, Conflicts Detected of a safe
// delete, and the Copy Path/Reference popup, laid out as IntelliJ IDEA 2026.3 shows them (orig-idea/pages-0306). They only ask;
// src/project-files-vscode.js does what was chosen. Options Rocketbrain has nothing behind stay in place, unavailable.

export interface ProjectDialogHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	pickFolder(folder: string): Promise<string | undefined>;
	destination?(request: DestinationRequest): Promise<unknown>;
	focusBack?(previous: HTMLElement | null): void;
}
// wide: alone in its line.
// hint: gray words below the label.
// under: the box that has to be ticked for this one to be there.
export interface ProjectCheck { id: string; label: string; checked?: boolean; off?: boolean; wide?: boolean; hint?: string; under?: string }
// at: the module, package, class and method a usage stands in.
export interface ProjectConflict { at: { text: string; icon?: string }[]; detail?: string; file: string; text: string; line: number; from: number; to: number; source: string[]; first: number }
export interface ProjectDialogRequest {
	kind: 'form' | 'question' | 'conflicts' | 'paths' | 'reformat';
	title: string; width?: number; ok?: string;
	// A form shows Help at the left unless this is false, as Reformat Files has none.
	help?: boolean;
	// Reformat Code of a directory: its options, then Filters with Scope and File mask(s), whose mask starts as given.
	mask?: { value: string };
	// A form: the bold heading or the plain label, then the fields that are there, in this order.
	heading?: string; label?: string;
	// Find Usages: the kind and the name of what is looked for, the words above the boxes, the places to look in, and whether a new tab can be asked for.
	subject?: { kind: string; name: string }; caption?: string; scopes?: { value: string; list: { id: string; label: string; off?: boolean }[] }; tab?: 'on' | 'off';
	name?: { value: string; stem?: number; caption?: string };
	// caption: a field of its own, as in Copy Class; without it the two targets of Move.
	package?: { value: string; names: string[]; caption?: string };
	inner?: boolean;
	// under: a list below its caption; pick: a list beside it.
	folder?: { value: string; choices: string[]; caption: string; under?: boolean; pick?: boolean; hint?: boolean };
	checks?: ProjectCheck[]; columns?: number; scope?: boolean; preview?: 'on' | 'off'; open?: boolean;
	// A question: its text and its buttons, the main one first. A plain question has no question mark, as Rename of a folder of data sources.
	text?: string; buttons?: { id: string; label: string }[]; plain?: boolean;
	conflicts?: ProjectConflict[];
	// The usages can go to the Find tool window, which answers with 'find'.
	find?: boolean;
	paths?: { id: string; label: string; shortcut?: string; detail: string; separator?: boolean }[];
}
export interface ProjectDialogAnswer { action: string; name?: string; package?: string; inner?: string; folder?: string; checks: string[]; open?: boolean; scope?: string; tab?: boolean; mask?: string }

const projectText = (value: unknown, limit = 8192): value is string => typeof value === 'string' && value.length <= limit;
const projectTexts = (value: unknown, count: number): value is string[] => Array.isArray(value) && value.length <= count && value.every(item => projectText(item));
export function validProjectDialog(request: ProjectDialogRequest): boolean {
	return Boolean(request) && ['form', 'question', 'conflicts', 'paths', 'reformat'].includes(request.kind) && projectText(request.title, 200) &&
		(request.help === undefined || typeof request.help === 'boolean') && (request.kind !== 'reformat' || Boolean(request.mask) && projectText(request.mask!.value, 400)) &&
		[request.heading, request.label, request.text, request.ok, request.caption].every(value => value === undefined || projectText(value)) &&
		(!request.name || projectText(request.name.value, 1024)) && (!request.package || projectText(request.package.value, 1024) && projectTexts(request.package.names, 2000) && (request.package.caption === undefined || projectText(request.package.caption, 120))) &&
		(request.inner === undefined || request.inner === true && request.kind === 'form' && !!request.package && !request.package.caption && request.folder?.under === true) &&
		(!request.folder || projectText(request.folder.value) && projectText(request.folder.caption, 120) && projectTexts(request.folder.choices, 200)) &&
		(!request.checks || Array.isArray(request.checks) && request.checks.length <= 12 && request.checks.every(item => item && projectText(item.id, 40) && projectText(item.label, 120) && (item.hint === undefined || projectText(item.hint, 400)))) &&
		(!request.subject || projectText(request.subject.kind, 120) && projectText(request.subject.name)) &&
		(!request.scopes || projectText(request.scopes.value, 400) && Array.isArray(request.scopes.list) && request.scopes.list.length <= 1000 && request.scopes.list.every(item => item && projectText(item.id, 400) && projectText(item.label, 1024))) &&
		(request.kind !== 'question' || Array.isArray(request.buttons) && request.buttons.length > 0 && request.buttons.length <= 4 && request.buttons.every(item => item && projectText(item.id, 40) && projectText(item.label, 120))) &&
		(request.kind !== 'conflicts' || Array.isArray(request.conflicts) && request.conflicts.length > 0 && request.conflicts.length <= 500 &&
			request.conflicts.every(item => item && Array.isArray(item.at) && item.at.length > 0 && item.at.length <= 8 && [item.file, item.text, ...item.at.map(level => level?.text)].every(value => projectText(value)) && projectTexts(item.source, 200))) &&
		(request.kind !== 'paths' || Array.isArray(request.paths) && request.paths.length > 0 && request.paths.length <= 20 && request.paths.every(item => item && projectText(item.id, 40) && projectText(item.label, 120) && projectText(item.detail)));
}

export interface ProjectClipboard<T> { writeResources(files: T[]): Promise<void>; readResources(): Promise<T[]> }
export interface ProjectClipboardRequest<T> { action: 'write' | 'read' | 'clear'; files?: T[]; cut?: boolean }
// The files Cut or Copy took, in the list the other file views use. Whether they were cut is known in this window only.
export function createProjectClipboard<T extends { toString(): string }>() {
	let cut = '';
	const words = (files: readonly T[]) => files.map(String).join('\n');
	return async (clipboard: ProjectClipboard<T>, request: ProjectClipboardRequest<T>): Promise<{ files: T[]; cut: boolean } | undefined> => {
		if (request?.action === 'read') { const files = await clipboard.readResources(); return { files, cut: files.length > 0 && cut === words(files) }; }
		const files = request?.action === 'write' && Array.isArray(request.files) ? request.files.slice(0, 1000) : [];
		if (request?.action !== 'clear' && !files.length) return undefined;
		await clipboard.writeResources(files); cut = files.length && request.cut === true ? words(files) : '';
		return undefined;
	};
}

export function connectProjectDialogs<T extends { toString(): string }>(workbench: { dialogs: Pick<ProjectDialogHost, 'root' | 'closeDialog' | 'focusBack'>; run(command: string, ...args: unknown[]): Promise<unknown>;
	command(id: string, run: (request: unknown, clipboard: ProjectClipboard<T>) => unknown): void }): void {
	const { dialogs } = workbench, clipboard = createProjectClipboard<T>();
	const host: ProjectDialogHost = { root: dialogs.root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: dialogs.focusBack,
		pickFolder: folder => workbench.run('rocketbrain.desktop.pickPath', { folder }).then(value => typeof value === 'string' ? value : undefined),
		destination: request => workbench.run('rocketbrain.project.javaDestination', request) };
	workbench.command('rocketbrain.desktop.projectItemDialog', request => {
		if (!validProjectDialog(request as ProjectDialogRequest)) throw new Error('Choose a file of the project.');
		return showProjectDialog(host, request as ProjectDialogRequest);
	});
	// Copy of one file: F5 and Save As… of DataGrip, and F5 in the editor of IntelliJ IDEA. A directory, as Refactor > Copy
	// Directory… of DataGrip's Files window shows it, says so in its first line and leaves Open in editor off.
	workbench.command('rocketbrain.desktop.copyProjectFileDialog', request => {
		const { name, directory, destinations, isDirectory, source } = (request ?? {}) as { name?: string; directory?: string; destinations?: { path: string }[]; isDirectory?: boolean; source?: string };
		if (!projectText(name, 1024) || !projectText(directory) || !Array.isArray(destinations) || destinations.length > 100 || !destinations.every(row => projectText(row?.path)) || source !== undefined && !projectText(source)) throw new Error('Choose a project file to copy.');
		const named = (path: string) => path.replace(/^[a-z]:/u, drive => drive.toUpperCase()), folder = named(directory.replace(/[\\/]+$/u, '')), slash = directory.includes('\\') || !directory.includes('/') ? '\\' : '/';
		const dot = isDirectory === true ? -1 : name.lastIndexOf('.');
		return showProjectDialog(host, { kind: 'form', title: 'Copy', ok: 'OK', width: 516, heading: `Copy ${isDirectory === true ? 'directory' : 'file'} ${source === undefined ? `${folder}${slash}${name}` : named(source)}`, name: { value: name, stem: dot > 0 ? dot : name.length, caption: 'New name:' },
			folder: { value: named(directory), choices: destinations.map(row => named(row.path)), caption: 'To directory:', hint: true }, open: isDirectory !== true })
			.then(answer => answer && { action: 'copy', values: { newName: answer.name, directory: [directory, ...destinations.map(row => row.path)].find(path => named(path) === answer.folder) ?? answer.folder, openInEditor: answer.open === true } });
	});
	workbench.command('rocketbrain.desktop.fileClipboard', (request, files) => clipboard(files, request as ProjectClipboardRequest<T>));
	// Asks for a class of the project, for what isn't a field of a dialog: the scope Class Hierarchy of a search.
	workbench.command('rocketbrain.desktop.chooseClassDialog', request => {
		const { title, value } = (request ?? {}) as { title?: string; value?: string }; if (!projectText(title, 200)) throw new Error('Name what the class is for.');
		return showChooseClass(host, projectText(value) ? value : '', title);
	});
	workbench.command('rocketbrain.desktop.createLibraryDialog', request => {
		if (!validCreateLibrary(request)) throw new Error('Choose a JAR file or a directory of the project.');
		return showCreateLibraryDialog(host, request);
	});
}

// Create Library of Add as Library… (IntelliJ IDEA 2026.3, docs/desktop-03960-add-as-library.md): the name, the level and the module.
// Rocketbrain keeps no global libraries, so Global Library stays in the list, unavailable. A name the level already has is refused.
export interface CreateLibraryRequest { name: string; module: string; modules: { name: string; names: string[] }[]; project: string[] }
export interface CreateLibraryAnswer { name: string; level: 'project' | 'module'; module: string }
export function validCreateLibrary(request: unknown): request is CreateLibraryRequest {
	const value = request as CreateLibraryRequest;
	return Boolean(value) && projectText(value.name, 200) && projectText(value.module, 200) && projectTexts(value.project, 2000) && Array.isArray(value.modules) && value.modules.length > 0 &&
		value.modules.length <= 200 && value.modules.every(item => item && projectText(item.name, 200) && projectTexts(item.names, 2000)) && value.modules.some(item => item.name === value.module);
}
export function showCreateLibraryDialog(outer: ProjectDialogHost, request: CreateLibraryRequest): Promise<CreateLibraryAnswer | undefined> {
	if (outer.closeDialog) return Promise.resolve(undefined);
	const host: GitDialogHost = { root: outer.root, get closeDialog() { return outer.closeDialog; }, set closeDialog(value) { outer.closeDialog = value; }, focusBack: outer.focusBack,
		menu: () => undefined, pickFile: () => Promise.resolve(undefined), pickFolder: folder => outer.pickFolder(folder) };
	const document = host.root.ownerDocument;
	return gitDialog<CreateLibraryAnswer>(host, { title: 'Create Library', width: 416 }, (body, frame) => {
		const name = gitInput(document, request.name, 'Name:'), level = gitPart(document, 'select', 'rb-dialog-input rb-gitd-short'), module = gitPart(document, 'select', 'rb-dialog-input rb-gitd-short');
		name.maxLength = 200;
		for (const [value, label] of [['global', 'Global Library'], ['project', 'Project Library'], ['module', 'Module Library']]) {
			const option = gitPart(document, 'option', '', label); option.value = value; option.disabled = value === 'global'; level.append(option);
		}
		level.value = 'project'; level.setAttribute('aria-label', 'Level:');
		module.append(...request.modules.map(item => { const option = gitPart(document, 'option', '', item.name); option.value = item.name; return option; }));
		module.value = request.module; module.setAttribute('aria-label', 'Add to module:');
		body.append(gitField(document, 'Name:', name), gitField(document, 'Level:', level), gitField(document, 'Add to module:', module));
		const check = () => { frame.accept.disabled = !name.value.trim(); frame.say(); };
		for (const control of [name, level, module]) control.addEventListener(control === name ? 'input' : 'change', check);
		check();
		document.defaultView!.setTimeout(() => name.select());
		return { focus: name, read: () => {
			const chosen = name.value.trim(), kind = level.value === 'module' ? 'module' : 'project';
			const taken = kind === 'project' ? request.project : request.modules.find(item => item.name === module.value)?.names ?? [];
			if (taken.includes(chosen)) { frame.say(kind === 'project' ? `A library named ${chosen} is already in the project.` : `A library named ${chosen} is already in ${module.value}.`); return undefined; }
			return { name: chosen, level: kind, module: module.value };
		} };
	});
}

// Find in Files lies open below it and holds the place of the dialog in front meanwhile.
function showChooseClass(outer: ProjectDialogHost, value: string, title: string): Promise<string | undefined> {
	const host: GitDialogHost = { root: outer.root, get closeDialog() { return outer.closeDialog; }, set closeDialog(value) { outer.closeDialog = value; }, focusBack: outer.focusBack,
		menu: () => undefined, pickFile: () => Promise.resolve(undefined), pickFolder: folder => outer.pickFolder(folder) };
	return chooseClass(host, value, [], outer.destination, title);
}

export function showProjectDialog(outer: ProjectDialogHost, request: ProjectDialogRequest): Promise<ProjectDialogAnswer | undefined> {
	if (outer.closeDialog) return Promise.resolve(undefined);
	const host: GitDialogHost = { root: outer.root, get closeDialog() { return outer.closeDialog; }, set closeDialog(value) { outer.closeDialog = value; }, focusBack: outer.focusBack,
		menu: () => undefined, pickFile: () => Promise.resolve(undefined), pickFolder: folder => outer.pickFolder(folder) };
	return request.kind === 'form' ? projectForm(host, request, outer.destination) : request.kind === 'reformat' ? projectReformat(host, request) : request.kind === 'question' ? projectQuestion(host, request)
		: request.kind === 'conflicts' ? projectConflicts(host, request) : projectPaths(outer, request);
}

type DestinationRequest = { action: 'packages'; root: string } | { action: 'create'; root: string; parent: string; name: string } | { action: 'classes' };
type Destination = ProjectDialogHost['destination'];

// A package is selectable even if it only contains other packages. A class
// and a package of the same name have distinct keys in the Project tab.
function destinationTree(names: readonly string[], classes: boolean) {
	const top: GitTreeRow = { key: 'p:', text: classes ? 'Project' : '<default>', icon: classes ? 'root-folder' : 'package', rows: [] };
	const packages = new Map([['', top]]);
	for (const name of [...new Set(names)].sort((a, b) => a.localeCompare(b))) {
		if (!name || name.length > 1024 || name.split('.').some(part => !part)) continue;
		const parts = name.split('.'), type = classes ? parts.pop() : undefined;
		let node = top, path = '';
		for (const part of parts) {
			path = path ? `${path}.${part}` : part;
			let child = packages.get(path);
			if (!child) {
				child = { key: `p:${path}`, text: part, icon: 'package' };
				(node.rows ??= []).push(child); packages.set(path, child);
			}
			node = child;
		}
		if (type) (node.rows ??= []).push({ key: `c:${name}`, text: type, icon: 'symbol-class' });
	}
	return { top, packages };
}

function newPackage(host: GitDialogHost, create: (name: string) => Promise<unknown>) {
	const document = host.root.ownerDocument;
	return gitDialog<string>(host, { title: 'New Package', width: 376 }, (body, frame) => {
		const input = gitInput(document, '', 'Package name');
		frame.dialog.style.minHeight = '162px';
		let busy = false;
		const check = () => { frame.accept.disabled = busy || !input.value.trim(); };
		body.append(gitPart(document, 'span', 'rb-pd-label', 'Enter a new package name:'), input);
		input.maxLength = 1024; input.addEventListener('input', check); check();
		return { focus: input, leave: async () => !busy, read: () => {
			const name = input.value.trim();
			if (busy || !name) return;
			busy = true; input.disabled = true; check();
			void create(name).catch(() => undefined).then(answer => {
				const result = answer as { done?: boolean; error?: string } | undefined;
				if (result?.done === true) { frame.finish(name); return; }
				busy = false; input.disabled = false; check(); input.focus();
				frame.say(result?.error || 'The package could not be created.');
			});
			return undefined;
		} };
	});
}

function choosePackage(host: GitDialogHost, value: string, names: readonly string[], root: string | undefined, run: Destination) {
	const document = host.root.ownerDocument;
	return gitDialog<string>(host, { title: 'Choose Destination Package', width: 540, height: 443 }, (body, frame) => {
		const line = gitPart(document, 'div', 'rb-pd-package-name'), input = gitInput(document, value, 'Package name');
		const closed = new Set<string>();
		let selected = value, source = names, rows = destinationTree(names, false), touched = false;
		const tree = createGitTree(document, {
			label: 'Packages', closed,
			select: ([row], user) => { if (user && row) { touched = true; input.value = selected = row.key.slice(2); } },
			key: (event, [row]) => event.key === 'Enter' && !!row && !row.rows,
			open: row => frame.finish(row.key.slice(2))
		});
		const show = (name: string, reset = false) => {
			if (reset) for (const [path, row] of rows.packages) if (path && row.rows) closed.add(row.key);
			let path = name;
			while (!rows.packages.has(path)) path = path.slice(0, Math.max(0, path.lastIndexOf('.')));
			selected = path;
			while (path) { path = path.slice(0, Math.max(0, path.lastIndexOf('.'))); closed.delete(`p:${path}`); }
			tree.show([rows.top]); tree.select(`p:${selected}`);
		};
		const add = gitButton(document, 'new-folder', 'New Package…', () => {
			if (!root || !run) return;
			const parent = selected;
			void newPackage(host, name => run({ action: 'create', root, parent, name })).then(name => {
				if (!name || !body.isConnected) return;
				input.value = parent ? `${parent}.${name}` : name;
				source = [...source, input.value]; rows = destinationTree(source, false);
				show(input.value); tree.node.focus();
			});
		});
		add.disabled = true;
		input.maxLength = 1024;
		input.addEventListener('input', () => { touched = true; if (rows.packages.has(input.value.trim())) show(input.value.trim()); });
		line.append(add, input); body.classList.add('rb-pd-destination'); body.append(line, tree.node);
		show(value, true);
		queueMicrotask(() => { if (body.isConnected) tree.select(`p:${selected}`); });
		if (root && run) void run({ action: 'packages', root }).then(answer => {
			const fresh = (answer as { names?: string[] } | undefined)?.names;
			if (!body.isConnected || !projectTexts(fresh, 2000)) return;
			source = fresh; rows = destinationTree(source, false);
			const typed = input.value.trim();
			show(touched && !rows.packages.has(typed) ? selected : typed, !touched); add.disabled = false;
		}, () => undefined);
		return { focus: tree.node, read: () => selected };
	});
}

function chooseClass(host: GitDialogHost, value: string, names: readonly string[], run: Destination, title: string) {
	const document = host.root.ownerDocument;
	return gitDialog<string>(host, { title, width: 541, height: 437 }, (body, frame) => {
		const strip = gitPart(document, 'div', 'rb-rf-strip'), input = gitInput(document, value, 'Class name');
		const pane = gitPart(document, 'div', 'rb-pd-class-search'), list = gitPart(document, 'div', 'rb-pd-class-list');
		strip.setAttribute('role', 'tablist'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Matching classes');
		let all: string[] = [], matches: string[] = [], at = -1, project = false;
		const closed = new Set<string>();
		const tree = createGitTree(document, {
			label: 'Project', closed, select: () => check(), open: row => { if (row.key.startsWith('c:')) frame.finish(row.key.slice(2)); }
		});
		const selected = () => {
			if (!project) return matches[at];
			const key = tree.picked()[0]?.key;
			return key?.startsWith('c:') ? key.slice(2) : undefined;
		};
		const check = () => { frame.accept.disabled = !selected(); };
		const pick = (index: number) => {
			list.children[at]?.setAttribute('aria-selected', 'false');
			at = Math.min(matches.length - 1, Math.max(0, index));
			list.children[at]?.setAttribute('aria-selected', 'true');
			list.children[at]?.scrollIntoView({ block: 'nearest' }); check();
		};
		const filter = (keep = false) => {
			const query = input.value.trim().toLowerCase(), previous = keep ? matches[at] : undefined;
			const rank = (name: string) => {
				const lower = name.toLowerCase(), simple = lower.slice(lower.lastIndexOf('.') + 1);
				return simple === query || lower === query ? 0 : simple.startsWith(query) ? 1 : simple.includes(query) ? 2 : lower.includes(query) ? 3 : 4;
			};
			matches = query ? all.filter(name => rank(name) < 4).sort((a, b) => rank(a) - rank(b)).slice(0, 500) : [];
			list.replaceChildren(...matches.map((name, index) => {
				const row = gitPart(document, 'div', 'rb-gitw-row'), dot = name.lastIndexOf('.');
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', 'false');
				row.append(gitPart(document, 'span', 'rb-gitw-icon codicon codicon-symbol-class'), gitPart(document, 'span', '', name.slice(dot + 1)));
				if (dot >= 0) row.append(gitPart(document, 'span', 'rb-gitw-detail', `(${name.slice(0, dot)})`));
				row.addEventListener('mousedown', event => { event.preventDefault(); pick(index); });
				row.addEventListener('dblclick', () => frame.finish(name));
				return row;
			}));
			pick(previous ? matches.indexOf(previous) : 0);
		};
		input.addEventListener('input', () => filter());
		input.addEventListener('keydown', event => {
			if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
			event.preventDefault(); event.stopPropagation(); pick(at + (event.key === 'ArrowDown' ? 1 : -1));
		});
		const tabs = ['Search by Name', 'Project'].map((name, index) => {
			const button = gitPart(document, 'button', 'rb-rf-tab', name);
			button.type = 'button'; button.setAttribute('role', 'tab');
			button.addEventListener('click', () => show(index === 1));
			button.addEventListener('keydown', event => {
				if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
				event.preventDefault(); show(!project); tabs[Number(project)].focus();
			});
			return button;
		});
		const show = (next: boolean) => {
			project = next;
			tabs.forEach((tab, i) => tab.setAttribute('aria-selected', String(i === Number(project))));
			pane.hidden = project; tree.node.hidden = !project; check();
			(project ? tree.node : input).focus();
		};
		const load = (found: readonly string[]) => {
			all = [...new Set([...names, ...found])].sort((a, b) => a.localeCompare(b)); filter(true);
			const { top, packages } = destinationTree(all, true);
			for (const [key, row] of packages) if (key && row.rows) closed.add(row.key);
			tree.show([top]); check();
		};
		body.classList.add('rb-pd-destination'); strip.append(...tabs); pane.append(input, list); body.append(strip, pane, tree.node);
		load([]); show(false);
		if (run) void run({ action: 'classes' }).then(answer => {
			const fresh = (answer as { names?: string[] } | undefined)?.names;
			if (body.isConnected && projectTexts(fresh, 5000)) load(fresh);
		}, () => undefined);
		return { focus: input, read: selected };
	});
}

export function destinationField(host: GitDialogHost, input: HTMLInputElement, names: readonly string[], run: Destination,
	options: { root?: () => string | undefined; classes?: boolean; inner?: boolean }) {
	const document = input.ownerDocument, box = gitPart(document, 'div', 'rb-pd-browse'), button = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…');
	button.type = 'button'; button.title = 'Shift+Enter'; button.disabled = input.disabled || input.readOnly;
	const title = options.inner ? 'Choose Class' : options.classes ? 'Choose Destination Class' : 'Choose Destination Package';
	button.setAttribute('aria-label', title);
	button.addEventListener('click', () => {
		if (input.disabled || !input.isConnected) return;
		const root = options.root?.(), previous = input.value;
		const question = options.classes ? chooseClass(host, previous, names, run, title) : choosePackage(host, previous, names, root, run);
		void question.then(value => {
			if (!input.isConnected || input.disabled || input.value !== previous || options.root?.() !== root) return;
			input.focus();
			if (value === undefined || value === input.value) return;
			input.value = value; input.dispatchEvent(new document.defaultView!.Event('input', { bubbles: true }));
		});
	});
	input.addEventListener('keydown', event => {
		if (event.key === 'Enter' && event.shiftKey && !button.disabled) { event.preventDefault(); event.stopPropagation(); button.click(); }
	});
	box.append(input, button);
	return { box, button };
}

function projectForm(host: GitDialogHost, request: ProjectDialogRequest, run: Destination): Promise<ProjectDialogAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<ProjectDialogAnswer>(host, { title: request.title, width: request.width ?? 427, ok: request.ok ?? 'OK', help: request.help !== false }, (body, frame) => {
		const made: { name?: HTMLInputElement; pack?: HTMLInputElement; folder?: HTMLInputElement | HTMLSelectElement; open?: HTMLInputElement; preview?: HTMLButtonElement } = {};
		let nested: HTMLInputElement | undefined;
		const words = (id: string, values: readonly string[]) => {
			const list = gitPart(document, 'datalist'); list.id = `rb-pd-${id}`;
			list.append(...values.map(value => { const option = gitPart(document, 'option'); option.value = value; return option; }));
			body.append(list); return list.id;
		};
		const browse = (input: HTMLInputElement | HTMLSelectElement, off = false) => {
			const box = gitPart(document, 'div', 'rb-pd-browse'), button = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…');
			button.type = 'button'; button.disabled = off; button.setAttribute('aria-label', 'Browse');
			button.addEventListener('click', () => { void host.pickFolder(input.value).then(value => {
				if (!value || input.disabled || !input.isConnected) return;
				if (input instanceof document.defaultView!.HTMLSelectElement && ![...input.options].some(option => option.value === value)) { const option = gitPart(document, 'option', '', value); option.value = value; input.append(option); }
				input.value = value; input.focus(); check();
			}); });
			// Shift+Enter presses the button, as in the originals.
			(input as HTMLElement).addEventListener('keydown', event => { if (event.key === 'Enter' && event.shiftKey && !off) { event.preventDefault(); event.stopPropagation(); button.click(); } });
			box.append(input, button); return box;
		};
		const check = () => {
			frame.accept.disabled = nested ? !nested.value.trim() : Boolean(made.name && !made.name.value.trim() || made.folder && !made.folder.value.trim());
			if (made.preview && request.inner) made.preview.disabled = !nested || frame.accept.disabled;
		};
		frame.dialog.style.minWidth = `${request.width ?? 427}px`; frame.dialog.style.width = 'max-content'; body.classList.add('rb-pd-form');
		if (request.heading) body.append(gitPart(document, 'div', 'rb-pd-heading', request.heading));
		if (request.label) body.append(gitPart(document, 'div', 'rb-pd-label', request.label));
		if (request.subject) { const line = gitPart(document, 'div', 'rb-pd-label rb-pd-subject', `${request.subject.kind} `); line.append(gitPart(document, 'strong', '', request.subject.name)); body.append(line); }
		if (request.name) {
			made.name = gitInput(document, request.name.value, request.name.caption ?? request.label ?? 'New name'); made.name.maxLength = 1024;
			body.append(request.name.caption ? gitField(document, request.name.caption, made.name) : made.name);
		}
		if (request.package) {
			made.pack = gitInput(document, request.package.value, request.package.caption ?? 'To package'); made.pack.setAttribute('list', words('packages', request.package.names));
		}
		const packages = made.pack && destinationField(host, made.pack, request.package!.names, run, { root: () => made.folder?.value });
		if (request.package?.caption) body.append(gitField(document, request.package.caption, packages!.box));
		else if (packages) {
			const to = gitChoice(document, 'radio', 'To package', true, 'rb-pd-target'), inner = gitChoice(document, 'radio', 'Make inner class of', false, 'rb-pd-target');
			inner.input.disabled = !request.inner;
			const line = gitPart(document, 'div', 'rb-pd-target'), other = gitPart(document, 'div', 'rb-pd-target');
			const owner = gitInput(document, '', 'Destination class'); owner.disabled = true; owner.maxLength = 1024;
			const pick = destinationField(host, owner, [], run, { classes: true, inner: true });
			line.append(to.row, packages.box); other.append(inner.row, pick.box); body.append(line, other);
			if (request.inner) {
				const select = () => {
					const active = inner.input.checked;
					nested = active ? owner : undefined;
					owner.disabled = pick.button.disabled = !active;
					made.pack!.disabled = packages.button.disabled = active;
					if (made.folder) {
						made.folder.disabled = active;
						const browse = made.folder.parentElement?.querySelector('button');
						if (browse) browse.disabled = active;
					}
					for (const item of checks) item.input.disabled = !active;
					check(); (nested ?? made.pack!).focus();
				};
				to.input.addEventListener('change', select); inner.input.addEventListener('change', select);
				owner.addEventListener('input', check);
			}
		}
		if (request.package?.caption) body.classList.add('rb-pd-fields');
		const checks = (request.checks ?? []).map(item => {
			const made = gitChoice(document, 'checkbox', item.label, request.inner || item.checked === true, '', item.hint ?? ''); made.input.disabled = item.off === true; if (item.wide) made.row.classList.add('rb-pd-wide'); return { ...made, id: item.id };
		});
		for (const [index, { off, under }] of (request.checks ?? []).entries()) {
			const above = under === undefined ? undefined : checks.find(item => item.id === under)?.input; if (!above) continue;
			const follow = () => { checks[index].input.disabled = off === true || !above.checked; };
			above.addEventListener('change', follow); follow();
		}
		const grid = gitPart(document, 'div', `rb-pd-checks${request.columns === 2 ? ' rb-pd-two' : ''}`);
		grid.append(...checks.map(item => item.row));
		const folder = () => {
			if (!request.folder) return;
			const { value, choices, caption, under, pick, hint } = request.folder, all = [...new Set([value, ...choices])];
			if (under || pick) {
				made.folder = gitPart(document, 'select', 'rb-dialog-input'); made.folder.setAttribute('aria-label', caption);
				made.folder.append(...all.map(choice => { const option = gitPart(document, 'option', '', choice); option.value = choice; return option; }));
				if (pick) body.append(gitField(document, caption, browse(made.folder))); else body.append(gitPart(document, 'div', 'rb-pd-label', caption), browse(made.folder));
			} else {
				made.folder = gitInput(document, value, caption); made.folder.setAttribute('list', words('folders', all));
				body.append(gitField(document, caption, browse(made.folder)));
				if (hint) body.append(gitPart(document, 'div', 'rb-pd-hint', 'A path, or a directory chosen with …'));
			}
		};
		// A folder under its own caption comes after the options, as in Move of a class.
		if (!request.folder?.under) folder();
		if (request.caption) body.append(gitPart(document, 'div', 'rb-pd-label', request.caption));
		if (checks.length) body.append(grid);
		if (request.folder?.under) folder();
		if (request.scope && !request.scopes) {
			const scope = gitPart(document, 'select', 'rb-dialog-input'), option = gitPart(document, 'option', '', 'Project Files');
			scope.append(option); scope.disabled = true; scope.setAttribute('aria-label', 'Scope');
			body.append(gitPart(document, 'div', 'rb-pd-scope', 'Scope:'), browse(scope, true));
		}
		const scopes = request.scopes && gitPart(document, 'select', 'rb-dialog-input'), tab = request.tab && gitChoice(document, 'checkbox', 'Open results in new tab', false);
		if (scopes) {
			scopes.setAttribute('aria-label', 'Scope'); scopes.append(...request.scopes!.list.map(item => { const option = gitPart(document, 'option', '', item.label); option.value = item.id; option.disabled = item.off === true; return option; })); scopes.value = request.scopes!.value;
			body.append(gitPart(document, 'div', request.scope ? 'rb-pd-scope' : 'rb-pd-label', 'Scope:'), browse(scopes, true));
		}
		if (tab) { tab.input.disabled = request.tab === 'off'; body.append(tab.row); }
		if (request.subject) body.classList.add('rb-pd-usages');
		const answer = (action: string): ProjectDialogAnswer => ({ action, checks: checks.filter(item => item.input.checked && !item.input.disabled).map(item => item.id),
			...made.name ? { name: made.name.value.trim() } : {}, ...nested ? { inner: nested.value.trim() } : {
				...made.pack ? { package: made.pack.value.trim() } : {}, ...made.folder ? { folder: made.folder.value.trim() } : {}
			}, ...made.open ? { open: made.open.checked } : {}, ...scopes ? { scope: scopes.value } : {}, ...tab ? { tab: tab.input.checked } : {} });
		if (request.preview) {
			const preview = gitPart(document, 'button', 'rb-dialog-button', 'Preview'); preview.type = 'button'; preview.disabled = request.preview === 'off';
			made.preview = preview;
			preview.addEventListener('click', () => { if (!frame.accept.disabled) frame.finish(answer('preview')); });
			frame.accept.after(preview);
		}
		if (request.open !== undefined) { const open = gitChoice(document, 'checkbox', 'Open in editor', request.open); made.open = open.input; open.row.classList.add('rb-pd-open'); frame.accept.before(open.row); }
		for (const input of [made.name, made.folder]) input?.addEventListener('input', check);
		check();
		const focus = made.name ?? made.pack ?? made.folder ?? scopes ?? (request.subject ? checks.at(-1)?.input : undefined);
		// The stem of a file name is chosen, so typing keeps the extension.
		if (request.name?.stem !== undefined) document.defaultView!.setTimeout(() => made.name?.setSelectionRange(0, request.name!.stem!));
		return { focus, read: () => answer('ok') };
	});
}

// Reformat Code of a directory in the Project tree (IntelliJ IDEA 2026.3, orig-idea/pages-0355/r1.png): the directory, the Options, and
// Filters with Scope and File mask(s). Run is off while the mask is chosen and empty.
function projectReformat(host: GitDialogHost, request: ProjectDialogRequest): Promise<ProjectDialogAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<ProjectDialogAnswer>(host, { title: request.title, width: request.width ?? 585, ok: request.ok ?? 'Run', help: true }, (body, frame) => {
		body.classList.add('rb-pd-form', 'rb-pd-reformat');
		if (request.label) body.append(gitPart(document, 'div', 'rb-pd-label', request.label));
		const checks = (request.checks ?? []).map(item => {
			const made = gitChoice(document, 'checkbox', item.label, item.checked === true); made.input.disabled = item.off === true; return { ...made, id: item.id };
		});
		const grid = gitPart(document, 'div', 'rb-pd-checks rb-pd-indent');
		grid.append(...checks.map(item => item.row));
		const scope = gitChoice(document, 'checkbox', 'Scope', false), scopes = gitPart(document, 'select', 'rb-dialog-input'), more = gitPart(document, 'button', 'rb-dialog-button rb-pd-more', '…');
		scope.input.disabled = true; scopes.append(gitPart(document, 'option', '', 'Project Files')); scopes.disabled = true; scopes.setAttribute('aria-label', 'Scope');
		more.type = 'button'; more.disabled = true; more.setAttribute('aria-label', 'Edit Scopes');
		const masked = gitChoice(document, 'checkbox', 'File mask(s)', false), mask = gitInput(document, request.mask?.value ?? '', 'File mask(s)');
		mask.maxLength = 400; mask.disabled = true;
		const line = (choice: { row: HTMLElement }, ...rest: HTMLElement[]) => { const row = gitPart(document, 'div', 'rb-pd-filter'); row.append(choice.row, ...rest); return row; };
		const filters = gitPart(document, 'div', 'rb-pd-indent');
		filters.append(line(scope, scopes, more), line(masked, mask));
		body.append(gitPart(document, 'div', 'rb-pd-scope', 'Options'), grid, gitPart(document, 'div', 'rb-pd-scope', 'Filters'), filters);
		const check = () => { mask.disabled = !masked.input.checked; frame.accept.disabled = masked.input.checked && !mask.value.trim(); };
		masked.input.addEventListener('change', () => { check(); if (masked.input.checked) mask.focus(); });
		mask.addEventListener('input', check);
		check();
		return { focus: frame.accept, read: () => ({ action: 'ok', checks: checks.filter(item => item.input.checked && !item.input.disabled).map(item => item.id),
			...masked.input.checked ? { mask: mask.value.trim() } : {} }) };
	});
}

function projectQuestion(host: GitDialogHost, request: ProjectDialogRequest): Promise<ProjectDialogAnswer | undefined> {
	const document = host.root.ownerDocument, [main, ...others] = request.buttons!;
	return gitDialog<ProjectDialogAnswer>(host, { title: request.title, width: request.width ?? 440, ok: main.label, mark: request.plain === true ? undefined : 'question', text: request.text }, (body, frame) => {
		frame.accept.after(...others.map(item => {
			const button = gitPart(document, 'button', 'rb-dialog-button', item.label); button.type = 'button';
			button.addEventListener('click', () => frame.finish({ action: item.id, checks: [] })); return button;
		}));
		// A question that takes a name, as Rename… of a data source (DataGrip 2026.3, orig-dg/pages-0338/d7.png): the whole name is
		// chosen, so typing replaces it. OK stays pressable with the field empty, as there.
		const field = request.name && gitInput(document, request.name.value, request.text ?? request.title);
		if (field) { field.maxLength = 1024; body.append(field); document.defaultView!.setTimeout(() => field.select()); }
		return { focus: field, read: () => ({ action: main.id, checks: [], ...field ? { name: field.value.trim() } : {} }) };
	});
}

// The usages a safe delete found, in their classes, with the source of the chosen one below.
function projectConflicts(host: GitDialogHost, request: ProjectDialogRequest): Promise<ProjectDialogAnswer | undefined> {
	const document = host.root.ownerDocument, conflicts = request.conflicts!;
	return gitDialog<ProjectDialogAnswer>(host, { title: request.title, width: 800, height: 600, ok: request.ok ?? 'Refactor Anyway' }, (body, frame) => {
		const level = (found: { conflict: ProjectConflict; index: number }[], depth: number, above: string): GitTreeRow[] => {
			const groups = new Map<string, typeof found>(), own = found.filter(item => item.conflict.at.length <= depth);
			for (const item of found) if (item.conflict.at.length > depth) { const { text } = item.conflict.at[depth]; groups.set(text, [...groups.get(text) ?? [], item]); }
			return [...[...groups].map(([text, list]) => ({ key: `${above}/${text}`, text, icon: list[0].conflict.at[depth].icon, detail: `${list.length} ${list.length === 1 ? 'result' : 'results'}`, rows: level(list, depth + 1, `${above}/${text}`) })),
				...own.map(({ conflict, index }) => ({ key: `use:${index}`, text: conflict.text, detail: conflict.detail, data: conflict }))];
		};
		const rows = level(conflicts.map((conflict, index) => ({ conflict, index })), 0, 'at');
		let at = 0;
		const head = gitPart(document, 'div', 'rb-pd-file'), code = gitPart(document, 'div', 'rb-pd-code');
		const show = (conflict?: ProjectConflict) => {
			head.replaceChildren(); code.replaceChildren();
			if (!conflict) return;
			head.append(gitPart(document, 'span', '', conflict.file.split(/[\\/]/).at(-1)), gitPart(document, 'span', 'rb-pd-dim', conflict.file));
			conflict.source.forEach((text, index) => {
				const number = conflict.first + index, line = gitPart(document, 'div', `rb-pd-line${number === conflict.line ? ' rb-pd-here' : ''}`), source = gitPart(document, 'span');
				if (number === conflict.line) source.append(text.slice(0, conflict.from), gitPart(document, 'mark', '', text.slice(conflict.from, conflict.to)), text.slice(conflict.to)); else source.textContent = text;
				line.append(gitPart(document, 'span', 'rb-pd-number', String(number + 1)), source); code.append(line);
			});
			code.querySelector('.rb-pd-here')?.scrollIntoView?.({ block: 'center' });
		};
		const tree = createGitTree(document, { label: 'Usages', select: chosen => { const conflict = chosen[0]?.data as ProjectConflict | undefined; show(conflict); if (conflict) at = conflicts.indexOf(conflict); } });
		const bar = gitPart(document, 'div', 'rb-pd-bar');
		const go = (step: number) => { at = Math.max(0, Math.min(conflicts.length - 1, at + step)); if (step) tree.setAll(true); tree.select(`use:${at}`); up.disabled = at === 0; down.disabled = at === conflicts.length - 1; };
		const up = gitButton(document, 'arrow-up', 'Previous Occurrence', () => go(-1)), down = gitButton(document, 'arrow-down', 'Next Occurrence', () => go(1)), view = gitButton(document, 'eye', 'View Options', () => undefined);
		view.disabled = true;
		bar.append(up, down, gitPart(document, 'span', 'rb-pd-split'), view, gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)),
			gitPart(document, 'span', 'rb-pd-count', `${conflicts.length} ${conflicts.length === 1 ? 'conflict' : 'conflicts'}`));
		body.classList.add('rb-pd-conflicts'); body.append(bar, tree.node, head, code);
		tree.show(rows); go(0);
		const find = gitPart(document, 'button', 'rb-dialog-button rb-pd-find', 'Open in Find Window'); find.type = 'button'; find.disabled = !request.find; find.addEventListener('click', () => frame.finish({ action: 'find', checks: [] })); frame.accept.before(find);
		return { focus: tree.node, read: () => ({ action: 'ok', checks: [] }) };
	});
}

// Copy Path/Reference…: each form of the path with its text at the right.
function projectPaths(host: ProjectDialogHost, request: ProjectDialogRequest): Promise<ProjectDialogAnswer | undefined> {
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, rows = request.paths!;
	const popup = gitPart(document, 'div', 'rb-new-popup rb-pd-paths'), list = gitPart(document, 'div', 'rb-new-list');
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', request.title); popup.style.width = '500px';
	list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', request.title); list.tabIndex = 0;
	popup.append(gitPart(document, 'div', 'rb-new-title', request.title), list);
	return new Promise(resolve => {
		let at = 0, finished = false;
		const finish = (action?: string, isBack = true) => {
			if (finished) return;
			finished = true; document.removeEventListener('pointerdown', outside, true);
			if (host.closeDialog === close) host.closeDialog = undefined;
			popup.remove(); if (isBack) previous?.focus?.(); resolve(action ? { action, checks: [] } : undefined);
		};
		const close = () => finish(), outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
		const lines = rows.map((row, index) => {
			const line = gitPart(document, 'div', 'rb-new-row'); line.setAttribute('role', 'option');
			if (row.separator) list.append(gitPart(document, 'div', 'rb-new-separator'));
			line.append(gitPart(document, 'span', 'rb-new-label', row.label), ...row.shortcut ? [gitPart(document, 'span', 'rb-pd-key', row.shortcut)] : [], gitPart(document, 'span', 'rb-pd-path', row.detail));
			line.addEventListener('mousemove', () => select(index)); line.addEventListener('click', () => finish(row.id));
			list.append(line); return line;
		});
		const select = (index: number) => { at = (index + lines.length) % lines.length; lines.forEach((line, place) => line.setAttribute('aria-selected', String(place === at))); };
		popup.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown') select(at + 1); else if (event.key === 'ArrowUp') select(at - 1); else if (event.key === 'Home') select(0); else if (event.key === 'End') select(-1);
			else if (event.key === 'Enter') finish(rows[at].id); else if (event.key === 'Escape') finish(); else if (event.key !== 'Tab') { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		host.root.append(popup); host.closeDialog = close; document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.()); select(0);
		const view = document.defaultView!, size = popup.getBoundingClientRect();
		popup.style.left = `${Math.max(4, Math.round((view.innerWidth - size.width) / 2))}px`; popup.style.top = `${Math.max(4, Math.round((view.innerHeight - size.height) / 2))}px`;
		list.focus();
	});
}
// END ROCKETBRAIN PROJECT DIALOGS
