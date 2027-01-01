import { gitBrowse, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart, type GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN SSH CONFIGURATIONS
// Tools > SSH Configurations, and the window of the same name behind the button of the page SSH/SSL of a data source (docs/desktop-05780-ssh-tunnels.md).
// The list and its tools stand as recorded in orig-dg/sweep-0287/tools-ssh-configurations.png; the fields were not observed. The extension keeps the
// configurations (src/remote/ssh-configurations.js). A password goes to it and never comes back: a row only says that one is kept.

export type SshAuthentication = 'password' | 'key' | 'agent';
export interface SshConfiguration {
	id: string; name: string; host: string; port: number; user: string; authentication: SshAuthentication; privateKeyPath?: string; projectOnly: boolean; savePassword: boolean;
	hasSecret?: boolean; hostKey?: string; label?: string;
	/** A remote workspace of the setting rocketbrain.sshWorkspace.profiles. */
	isWorkspace?: boolean; workspace?: string; knownHostsPath?: string; root?: string;
}
type SshAnswer = { failed?: string; id?: string; rows?: SshConfiguration[]; restricted?: boolean; message?: string } | undefined;
interface SshEditorContext { run(request: Record<string, unknown>): Promise<unknown>; pickFile(title: string): Promise<string | undefined>; changed(): void }

const sshAuthentications: readonly { value: SshAuthentication; label: string }[] = [{ value: 'password', label: 'Password' }, { value: 'key', label: 'Key pair' }, { value: 'agent', label: 'OpenSSH config and authentication agent' }];
const sshAddress = ({ host, port }: SshConfiguration) => `${host.includes(':') ? `[${host}]` : host}:${port}`;
const sshLabel = (row: SshConfiguration) => row.name || (row.host || row.user ? `${row.user || '<user>'}@${row.host ? sshAddress(row) : '<host>'}` : 'New configuration');
/** What a password or a passphrase was typed for. The extension does not use a kept one for anything else. */
const sshTarget = (row: SshConfiguration) => JSON.stringify([row.host.trim().toLowerCase(), row.port, row.user.trim(), row.authentication, row.authentication === 'key' ? row.privateKeyPath ?? '' : '']);
const sshCopy = (rows: readonly SshConfiguration[]) => JSON.parse(JSON.stringify(rows)) as SshConfiguration[];

export function createSshConfigurationsEditor(document: Document, context: SshEditorContext) {
	let saved: SshConfiguration[] | undefined, rows: SshConfiguration[] = [], chosen = '', renaming = '', isRestricted = false, problem = '', turn = 0;
	const typed = new Map<string, string>(), known = new Set<string>();
	// The test that runs, and what the last one of a configuration said.
	let testing: { id: string; testId: string } | undefined, told: { id: string; text: string; isWrong: boolean } | undefined;
	const element = gitPart(document, 'div', 'rb-sshc'), side = gitPart(document, 'div', 'rb-sshc-side'), tools = gitPart(document, 'div', 'rb-sshc-tools'), list = gitPart(document, 'div', 'rb-sshc-list'), form = gitPart(document, 'div', 'rb-sshc-form');
	list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'SSH configurations');
	const current = () => rows.find(row => row.id === chosen), plain = (list: readonly SshConfiguration[]) => JSON.stringify(list.map(({ label: _label, hostKey: _key, hasSecret: _secret, ...row }) => row));
	const changed = () => !!saved && (typed.size > 0 || plain(saved) !== plain(rows));
	const touched = () => { problem = ''; drawList(); context.changed(); };
	const add = gitButton(document, 'add', 'Add', () => create()), remove = gitButton(document, 'remove', 'Remove', () => drop()), duplicate = gitButton(document, 'copy', 'Duplicate', () => copy()), rename = gitButton(document, 'edit', 'Edit', () => beginRename());
	tools.append(add, remove, duplicate, rename); side.append(tools, list); element.append(side, form);

	function create(from?: SshConfiguration) {
		if (isRestricted || !saved) return;
		const row: SshConfiguration = from ?? { id: crypto.randomUUID(), name: '', host: '', port: 22, user: '', authentication: 'password', privateKeyPath: '', projectOnly: false, savePassword: true };
		// The own ones stand before the remote workspaces, as they do after Apply.
		const at = rows.findIndex(item => item.isWorkspace); rows.splice(at < 0 ? rows.length : at, 0, row); choose(row.id); touched(); (form.querySelector('input[aria-label="Host"]') as HTMLElement | null)?.focus();
	}
	function copy() {
		const from = current(); if (!from) return;
		const id = crypto.randomUUID(), secret = typed.get(from.id);
		if (secret !== undefined) typed.set(id, secret);
		// A copy is a configuration of its own. That of a remote workspace has no folder and finds its server by the key that is accepted here.
		create({ id, name: from.name ? `${from.name} [2]` : '', host: from.host, port: from.port, user: from.user, authentication: from.authentication, privateKeyPath: from.privateKeyPath ?? '', projectOnly: from.projectOnly, savePassword: from.savePassword });
	}
	function drop() {
		const at = rows.findIndex(row => row.id === chosen); if (at < 0 || rows[at].isWorkspace || isRestricted) return;
		const [gone] = rows.splice(at, 1); typed.delete(gone.id);
		choose(rows[Math.min(at, rows.length - 1)]?.id ?? ''); touched(); list.focus();
	}
	function beginRename() { const row = current(); if (!row || row.isWorkspace || isRestricted) return; renaming = row.id; drawList(); const field = list.querySelector('input'); field?.focus(); field?.select?.(); }
	function choose(id: string) { chosen = rows.some(row => row.id === id) ? id : rows[0]?.id ?? ''; renaming = ''; draw(); }

	function drawList() {
		const row = current(); add.disabled = isRestricted || !saved; remove.disabled = isRestricted || !row || row.isWorkspace === true; duplicate.disabled = isRestricted || !row; rename.disabled = isRestricted || !row || row.isWorkspace === true;
		remove.title = row?.isWorkspace ? 'This is the connection of a remote workspace. Remove it in the setting rocketbrain.sshWorkspace.profiles.' : 'Remove';
		if (!rows.length) { list.replaceChildren(gitPart(document, 'div', 'rb-sshc-none', saved ? 'Nothing to show' : 'Loading…')); list.removeAttribute('aria-activedescendant'); return; }
		list.replaceChildren(...rows.map(item => {
			const line = gitPart(document, 'div', 'rb-sshc-row', renaming === item.id ? '' : sshLabel(item));
			line.id = `rb-sshc-${item.id.replace(/[^\w-]/gu, '-')}`; line.title = item.isWorkspace ? `${sshLabel(item)}, remote workspace ${item.workspace}` : sshLabel(item);
			line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(item.id === chosen)); if (item.id === chosen) list.setAttribute('aria-activedescendant', line.id);
			line.addEventListener('mousedown', () => { if (item.id !== chosen) choose(item.id); });
			if (renaming === item.id) line.append(renameField(item));
			return line;
		}));
	}
	function renameField(item: SshConfiguration) {
		const field = gitInput(document, item.name, 'Name'); field.placeholder = sshLabel({ ...item, name: '' });
		const end = (isKept: boolean) => { if (renaming !== item.id) return; renaming = ''; if (isKept && field.value.trim() !== item.name) { item.name = field.value.trim().slice(0, 120); touched(); } else drawList(); list.focus(); };
		field.addEventListener('keydown', event => { if (event.key !== 'Enter' && event.key !== 'Escape') { event.stopPropagation(); return; } event.preventDefault(); event.stopPropagation(); end(event.key === 'Enter'); });
		field.addEventListener('blur', () => end(true)); return field;
	}
	list.addEventListener('keydown', event => {
		if (renaming) return;
		const at = rows.findIndex(row => row.id === chosen), to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : undefined;
		if (event.key === 'Delete') drop(); else if (event.key === 'Insert') create(); else if (event.key === 'F2') beginRename();
		else if (to !== undefined) { const row = rows[Math.max(0, Math.min(rows.length - 1, to))]; if (row && row.id !== chosen) choose(row.id); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});

	const secretHint = (row: SshConfiguration) => { const old = saved?.find(item => item.id === row.id); return old?.hasSecret && sshTarget(old) === sshTarget(row) ? '<hidden>' : ''; };
	function drawForm() {
		const row = current();
		if (!row) {
			const button = gitPart(document, 'button', 'rb-sshc-add', isRestricted ? 'Trust this project to use SSH configurations.' : 'Add SSH configuration');
			button.type = 'button'; button.disabled = isRestricted || !saved; button.addEventListener('click', () => create()); form.replaceChildren(gitPart(document, 'p', 'rb-sshc-problem', problem), button); return;
		}
		const isOwn = !row.isWorkspace, hint = () => { const field = form.querySelector<HTMLInputElement>('input[type=password]'); if (field) field.placeholder = secretHint(row); };
		const text = (label: string, value: string, put: (value: string) => void) => { const input = gitInput(document, value, label); input.disabled = isRestricted; input.addEventListener('input', () => { put(input.value); told = undefined; drawTest(); hint(); touched(); }); return input; };
		const file = (label: string, title: string, value: string, put: (value: string) => void) => { const input = text(label, value, put), box = gitBrowse(document, input, () => context.pickFile(title), () => { put(input.value); hint(); touched(); }); (box.querySelector('button') as HTMLButtonElement).disabled = isRestricted; return gitField(document, `${label}:`, box); };
		const tick = (label: string, checked: boolean, put: (on: boolean) => void, isOff = false) => { const { row: line, input } = gitChoice(document, 'checkbox', label, checked); input.disabled = isRestricted || isOff; input.setAttribute('aria-label', label); input.addEventListener('change', () => { put(input.checked); touched(); }); return line; };
		const host = gitPart(document, 'div', 'rb-sshc-host'), port = text('Port', String(row.port), value => { row.port = Number(value); });
		port.inputMode = 'numeric'; host.append(gitField(document, 'Host:', text('Host', row.host, value => { row.host = value.trim(); })), gitField(document, 'Port:', port));
		const type = gitPart(document, 'select', 'rb-dialog-input'); type.setAttribute('aria-label', 'Authentication type'); type.disabled = isRestricted;
		// The remote workspaces sign in with the ssh program, which is given no password.
		for (const { value, label } of sshAuthentications) if (isOwn || value !== 'password') { const item = gitPart(document, 'option', '', label); item.value = value; item.setAttribute('value', value); type.append(item); }
		type.value = row.authentication;
		type.addEventListener('change', () => { row.authentication = type.value as SshAuthentication; typed.delete(row.id); told = undefined; touched(); drawForm(); (form.querySelector('select') as HTMLElement | null)?.focus(); });
		const parts: HTMLElement[] = [host, gitField(document, 'Username:', text('Username', row.user, value => { row.user = value; })), gitField(document, 'Authentication type:', type)];
		if (row.authentication === 'key') parts.push(file('Private key file', 'Select Private Key File', row.privateKeyPath ?? '', value => { row.privateKeyPath = value.trim(); }));
		if (isOwn && row.authentication !== 'agent') {
			const label = row.authentication === 'password' ? 'Password' : 'Passphrase', secret = gitInput(document, typed.get(row.id) ?? '', label);
			secret.type = 'password'; secret.placeholder = secretHint(row); secret.disabled = isRestricted; secret.autocomplete = 'off';
			secret.addEventListener('input', () => { if (secret.value || secretHint(row)) typed.set(row.id, secret.value); else typed.delete(row.id); told = undefined; drawTest(); touched(); });
			const line = gitField(document, `${label}:`, secret); parts.push(line, tick(`Save ${label.toLowerCase()}`, row.savePassword, on => { row.savePassword = on; }));
		}
		if (!isOwn) parts.push(file('Known hosts file', 'Select Known Hosts File', row.knownHostsPath ?? '', value => { row.knownHostsPath = value.trim(); }),
			gitPart(document, 'p', 'rb-sshc-note', `The remote workspace ${row.workspace} connects with this${row.root ? ` and opens ${row.root}` : ''}. The setting rocketbrain.sshWorkspace.profiles keeps it.`));
		if (row.authentication === 'agent') parts.push(gitPart(document, 'p', 'rb-sshc-note', 'The ssh program of this computer signs in with the keys of its agent. It cannot ask for a password.'));
		if (isOwn && row.hostKey) {
			const line = gitPart(document, 'div', 'rb-sshc-host-key'), forget = gitPart(document, 'button', 'rb-dialog-button', 'Forget Host Key');
			forget.type = 'button'; forget.disabled = isRestricted; forget.title = 'The next connection asks for the key of this server again';
			forget.addEventListener('click', () => { forget.disabled = true; void ask({ action: 'forgetHostKey', host: saved?.find(item => item.id === row.id)?.host ?? row.host, port: saved?.find(item => item.id === row.id)?.port ?? row.port }).then(answer => { for (const item of rows) item.hostKey = answer?.rows?.find(other => other.id === item.id)?.hostKey ?? ''; drawForm(); }, (error: Error) => { say(row.id, error.message, true); }); });
			line.append(gitPart(document, 'span', '', 'Accepted host key:'), gitPart(document, 'code', '', row.hostKey), forget); parts.push(line);
		}
		if (isOwn) parts.push(tick('Visible only for this project', row.projectOnly, on => { row.projectOnly = on; }));
		const test = gitPart(document, 'div', 'rb-sshc-test'); form.replaceChildren(...problem ? [gitPart(document, 'p', 'rb-sshc-problem', problem)] : [], ...parts, test); drawTest();
	}
	function drawTest() {
		const place = form.querySelector('.rb-sshc-test'), row = current(); if (!place || !row) return;
		const isRunning = testing?.id === row.id, button = gitPart(document, 'button', 'rb-dialog-button', isRunning ? 'Cancel Test' : 'Test Connection'), text = gitPart(document, 'span', `rb-sshc-said${told?.isWrong ? ' rb-sshc-wrong' : ''}`, isRunning ? 'Connecting…' : told?.id === row.id ? told.text : '');
		button.type = 'button'; button.disabled = isRestricted || !!testing && !isRunning; text.setAttribute('role', 'status'); button.addEventListener('click', () => { if (isRunning) void context.run({ action: 'cancelTest', testId: testing!.testId }); else void test(row); });
		const had = place.contains(document.activeElement); place.replaceChildren(button, text); if (had) button.focus();
	}
	const say = (id: string, text: string, isWrong: boolean) => { told = { id, text, isWrong }; if (chosen === id) drawTest(); };
	async function ask(request: Record<string, unknown>) {
		const answer = await context.run(request) as SshAnswer;
		if (!answer || answer.failed) throw Object.assign(new Error(answer?.failed ?? 'The SSH configurations did not answer.'), { configurationId: answer?.id });
		return answer;
	}
	async function test(row: SshConfiguration) {
		const testId = crypto.randomUUID(); testing = { id: row.id, testId }; told = undefined; drawTest();
		try {
			const answer = await ask({ action: 'test', testId, row: sshCopy([row])[0], ...typed.has(row.id) && { secret: typed.get(row.id) } }); testing = undefined; say(row.id, answer.message ?? 'Connected.', false);
			// The key of the server may have been accepted just now.
			const now = await ask({ action: 'list' }); for (const item of rows) item.hostKey = now.rows?.find(other => other.id === item.id)?.hostKey ?? item.hostKey;
			// What is typed meanwhile keeps its field.
			const isTest = !!document.activeElement?.closest('.rb-sshc-test'); if (chosen !== row.id || form.contains(document.activeElement) && !isTest) return;
			drawForm(); if (isTest) form.querySelector<HTMLElement>('.rb-sshc-test button')?.focus();
		} catch (error) { testing = undefined; say(row.id, (error as Error).message, true); }
	}
	const draw = () => { drawList(); drawForm(); };
	function receive(answer: SshAnswer) {
		saved = sshCopy(answer?.rows ?? []); rows = sshCopy(saved); isRestricted = answer?.restricted === true; typed.clear(); known.clear(); for (const { id } of saved) known.add(id);
	}
	return {
		element, list, changed, add: () => create(), choose, get chosen() { return chosen; }, get isLoaded() { return !!saved; }, redraw: draw,
		/** Reads the configurations, unless they are here already. */
		async load(isAgain = false) {
			if (saved && !isAgain) { draw(); return; }
			const own = ++turn; draw();
			try { const answer = await ask({ action: 'list' }); if (own !== turn) return; problem = ''; receive(answer); } catch (error) { if (own !== turn) return; problem = (error as Error).message; }
			choose(chosen);
		},
		reset() { if (saved) rows = sshCopy(saved); typed.clear(); problem = ''; told = undefined; choose(chosen); },
		/** Keeps what was changed. Throws a sentence, and shows the configuration it is about. */
		async apply() {
			try { receive(await ask({ action: 'apply', rows: sshCopy(rows), secrets: Object.fromEntries(typed), known: [...known] })); problem = ''; choose(chosen); }
			catch (error) { const { configurationId, message } = error as Error & { configurationId?: string }; if (configurationId) chosen = configurationId; problem = message; draw(); throw error; }
		},
		/** A test that still runs is of no use to anybody when the window goes. */
		close() { turn++; if (testing) void context.run({ action: 'cancelTest', testId: testing.testId }); typed.clear(); }
	};
}

/** The page in Settings. */
export function createSshConfigurationsPage(context: { content: HTMLElement; run(request: Record<string, unknown>): Promise<unknown>; pickFile(title: string): Promise<string | undefined>; update(): void }) {
	const document = context.content.ownerDocument, editor = createSshConfigurationsEditor(document, { run: context.run, pickFile: context.pickFile, changed: context.update });
	return {
		id: 'recorded:database:Tools > SSH Configurations', controls: new Map<string, HTMLElement>(), changed: editor.changed, reset: editor.reset, apply: editor.apply, close: editor.close,
		render() { context.content.replaceChildren(gitPart(document, 'h3', 'rb-settings-heading', 'Tools › SSH Configurations'), editor.element); void editor.load(); }
	};
}

/** The window. Resolves to the configuration that is chosen in it, '' where there is none, and undefined after Cancel. */
export function showSshConfigurations(host: Pick<GitDialogHost, 'root' | 'closeDialog'>, context: { run: SshEditorContext['run']; pickFile: SshEditorContext['pickFile']; chosen?: string; isNew?: boolean }): Promise<string | undefined> {
	const editor = createSshConfigurationsEditor(host.root.ownerDocument, { run: context.run, pickFile: context.pickFile, changed: () => {} });
	let isApplying = false;
	return gitDialog<string>(host, { title: 'SSH Configurations', width: 780, height: 540, help: true }, (body, frame) => {
		body.append(editor.element);
		void editor.load().then(() => { if (context.isNew) editor.add(); else editor.choose(context.chosen ?? ''); });
		return { focus: editor.list, read() {
			if (isApplying || !editor.isLoaded) return undefined;
			if (!editor.changed()) return editor.chosen;
			isApplying = true; frame.accept.disabled = true;
			void editor.apply().then(() => frame.finish(editor.chosen), () => { isApplying = false; frame.accept.disabled = false; });
			return undefined;
		} };
	}).finally(() => editor.close());
}
// END ROCKETBRAIN SSH CONFIGURATIONS
