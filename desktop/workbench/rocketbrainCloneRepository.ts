import { isWindows } from '../../base/common/platform.js';
import { URI } from '../../base/common/uri.js';
import type { ICommandService } from '../../platform/commands/common/commands.js';
import type { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { INotificationService } from '../../platform/notification/common/notification.js';
import type { IWorkspaceTrustManagementService } from '../../platform/workspace/common/workspaceTrust.js';
import { layerOf } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN CLONE REPOSITORY
type CloneProvider = 'url' | 'github' | 'githubEnterprise' | 'gitlab';
type CloneCommandResult = { status: string; code?: string; message?: string; destination?: string; accountLabel?: string;
	repositories?: { name: string; url: string }[];
	accountId?: string;
	reason?: string; expectedJavaRoots?: number; observedJavaRoots?: number; unobservedJavaRoots?: number;
	completeness?: 'partial';
	reviewedModules?: number; observedModules?: number; unobservedReviewedModules?: number; noNewJdtComponent?: boolean;
	accounts?: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string;
		id?: string; defaultForProject?: boolean }[];
	phase?: string; percent?: number; truncated?: boolean; searched?: boolean; requiresContinuation?: boolean;
	page?: number; nextPage?: number;
	model?: string; safeMode?: boolean; projectKind?: 'folder' | 'default' | 'none';
	diagnostic?: { phase?: string; category?: string; httpStatus?: number; exitCode?: number; code?: string } };

const cloneFailureStages: Record<string, string> = {
	'account-validation': 'Account setup',
	'account-credential': 'Account credentials',
	'account-identity': 'Account sign-in',
	'account-persistence': 'Save account',
	'account-list': 'Saved accounts',
	'repository-credential': 'Repository credentials',
	'repository-list': 'Repository list',
	'repository-search': 'Repository search',
	'credential-preparation': 'Clone credentials',
	'git-clone': 'Git clone',
	'publish': 'Place cloned folder',
	'datagrip-open': 'Open DataGrip project',
	'project-open': 'Open project',
	'java-project-import': 'Import Java project'
};

const cloneFailureReasons: Record<string, string> = {
	'authentication': 'Authentication failed. Reconnect the account or check its token.',
	'sso-authorization': 'Authorize the selected token or SSH key for the organization in GitHub SSO, then retry.',
	'authorization-or-rate-limit': 'Access was denied or an API limit was reached. Check permissions and rate limits.',
	'transport': 'The server could not be reached. Check network and proxy settings.',
	'server': 'The server did not complete the request.',
	'credential-store': 'Saved credentials could not be read.',
	'account-state': 'Account details could not be saved.',
	'invalid-input': 'Check the account server and token.',
	'invalid-response': 'The server did not return usable account details.',
	'repository-access': 'The repository was not found or this account cannot access it.',
	'certificate': 'The Git server certificate could not be verified.',
	'submodule': 'A required submodule could not be cloned.',
	'filesystem': 'The cloned folder could not be placed at its destination.',
	'import-error': 'The Java project import did not complete. Review Java Projects.',
	'unexpected-result': 'The next step did not return a usable result.',
	'unexpected': 'This step could not be completed.',
	'unknown': 'This step could not be completed.'
};

const cloneSafeValidationMessages = new Set([
	'Choose a repository source.',
	'Enter a valid repository URL.',
	'Use a supported repository URL without embedded credentials.',
	'Use an HTTPS, SSH, or local repository path.',
	'Choose an absolute destination folder.',
	'Choose a project folder below a drive root.',
	'Shallow history must be 1 to 1000000 commits.',
	'Choose whether to clone submodules.',
	'Enter the GitHub Enterprise server.',
	'Use GitHub Enterprise for a custom GitHub server.',
	'Use an HTTPS or SSH repository URL on the selected account server.',
	'A token can only be used with HTTPS on its selected account server.',
	'Use an HTTPS server address without credentials or a path.',
	'Account tokens require an HTTPS repository URL.',
	'Choose a Git executable file.',
	'Choose the Git executable in WSL.',
	'Choose a valid WSL Git executable path.',
	'Choose a destination in the selected WSL distribution.'
]);

function cloneFailureText(result: CloneCommandResult, fallback: string): string {
	const phase = result.diagnostic?.phase;
	if (phase && Object.hasOwn(cloneFailureStages, phase)) {
		const category = result.diagnostic?.category;
		const reason = category && Object.hasOwn(cloneFailureReasons, category) ?
			cloneFailureReasons[category] : 'This step could not be completed.';
		return `${cloneFailureStages[phase]}: ${reason}`;
	}
	if (result.message && cloneSafeValidationMessages.has(result.message)) return result.message;
	const simpleFailures: Record<string, string> = {
		'authentication-required': 'Connect the account before browsing or cloning its repositories.',
		'account-identity-mismatch': 'This token belongs to another account. Enter a token for the selected account or choose Add account.',
		'token-required': 'Enter an access token for this account server.',
		'browser-auth-unavailable': 'Browser sign-in is unavailable. Use a personal access token.',
		'destination-exists': 'The destination already exists. Choose another folder.',
		'git-unavailable': 'Git could not start. Check Settings > Version Control > Git.',
		'invalid-git-path': 'Choose and test a Git executable in Settings > Version Control > Git.',
		'wsl-destination-required': 'Choose a destination in the selected WSL distribution.',
		'invalid-request': 'Check the repository URL, account server, and destination.'
	};
	return result.code && Object.hasOwn(simpleFailures, result.code) ? simpleFailures[result.code] : fallback;
}

// What the Clone Repository dialog needs from the workbench that opens it.
export interface CloneRepositoryHost {
	readonly root: HTMLElement;
	readonly disposed: boolean;
	closeDialog: (() => void) | undefined;
	readonly notifications: INotificationService;
	readonly commands: ICommandService;
	readonly context: IContextKeyService;
	readonly configuration: IConfigurationService;
	readonly workspaceTrust: IWorkspaceTrustManagementService;
	currentMode(): 'java' | 'database';
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}

export function openCloneRepositoryDialog(host: CloneRepositoryHost): void {
	if (host.closeDialog || host.disposed) return;
	const cloneMode = host.currentMode();
	const document = host.root.ownerDocument;
	let previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-clone-backdrop');
	const dialog = host.element('div', 'rb-clone-dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-label', 'Clone Repository');
	dialog.tabIndex = -1;
	const header = host.element('div', 'rb-clone-header');
	const title = host.element('h2', 'rb-clone-title');
	title.textContent = 'Clone Repository';
	const closeButton = host.element('button', 'rb-clone-close');
	closeButton.type = 'button';
	closeButton.textContent = '×';
	closeButton.setAttribute('aria-label', 'Close');
	header.append(title, closeButton);
	const body = host.element('div', 'rb-clone-body');
	const tabs = host.element('nav', 'rb-clone-tabs');
	tabs.setAttribute('role', 'tablist');
	tabs.setAttribute('aria-label', 'Repository provider');
	const content = host.element('div', 'rb-clone-content');
	body.append(tabs, content);
	const footer = host.element('div', 'rb-clone-footer');
	const status = host.element('div', 'rb-clone-status');
	status.setAttribute('role', 'status');
	status.setAttribute('aria-live', 'polite');
	const actions = host.element('div', 'rb-clone-actions');
	footer.append(status, actions);
	dialog.append(header, body, footer);
	backdrop.append(dialog);
	// A press beside the controls leaves the focus where it is, as in the other dialogs. A list under this one that closes at the press gives it to the window behind.
	backdrop.addEventListener('mousedown', event => { if ((event.target as HTMLElement).closest('button, input, select, label')) return; event.preventDefault(); if (!dialog.contains(document.activeElement)) dialog.focus(); });
	host.root.append(backdrop);

	const state = {
		provider: 'url' as CloneProvider,
		enterpriseGitMode: false, enterpriseGitRemote: '',
		stage: 'form' as 'form' | 'cloning' | 'confirmOpen' | 'trust' | 'windowChoice' | 'opening',
		url: '', destination: '', parent: '', destinationEdited: false, parentPicked: false,
		urlByProvider: {} as Partial<Record<CloneProvider, string>>,
		shallow: false, depth: 1, recurseSubmodules: host.configuration.getValue?.('rocketbrain.git.cloneSubmodules') !== false, server: '', token: '', rememberToken: true,
		serverByProvider: {} as Partial<Record<CloneProvider, string>>,
		knownAccounts: [] as { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }[],
		pendingTrust: 'trust' as 'trust' | 'safeMode',
		accountLabels: {} as Partial<Record<CloneProvider, string>>,
		accountServers: {} as Partial<Record<CloneProvider, string>>,
		selectedAccountIds: {} as Partial<Record<CloneProvider, string>>,
		connectedAccountIds: {} as Partial<Record<CloneProvider, string>>,
		repositories: {} as Partial<Record<CloneProvider, { name: string; url: string }[]>>,
		repositoryListTruncated: {} as Partial<Record<CloneProvider, boolean>>,
		repositoryNextPage: {} as Partial<Record<CloneProvider, number>>,
		repositoryPageBusy: {} as Partial<Record<CloneProvider, boolean>>,
		repositoryPageError: {} as Partial<Record<CloneProvider, string>>,
		repositorySearchQuery: {} as Partial<Record<CloneProvider, string>>,
		repositorySearchResults: {} as Partial<Record<CloneProvider, { name: string; url: string }[]>>,
		repositorySearchTruncated: {} as Partial<Record<CloneProvider, boolean>>,
		repositorySearchBusy: {} as Partial<Record<CloneProvider, boolean>>,
		repositorySearchError: {} as Partial<Record<CloneProvider, string>>,
		selectedRepository: {} as Partial<Record<CloneProvider, string>>,
		authMode: 'browser' as 'browser' | 'token',
		busy: false, authenticating: false, error: '', info: '', clonedPath: '', progress: ''
	};
	let closed = false;
	let pollTimer: number | undefined;
	let repositorySearchTimer: number | undefined;
	let repositorySearchGeneration = 0;
	let accountRequestGeneration = 0;
	let placementLookupPending = false;
	const accountSelectionTouched = new Set<CloneProvider>();
	const win = document.defaultView;
	const enterpriseServerUrl = (): URL | undefined => {
		try {
			const raw = state.server.trim();
			if (!raw) return undefined;
			const server = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
			if (server.protocol !== 'https:' || server.username || server.password || server.search || server.hash ||
				server.pathname !== '/' && server.pathname !== '') return undefined;
			return server;
		} catch { return undefined; }
	};
	const accountServer = (provider: CloneProvider) =>
		provider === 'github' ? 'https://github.com' :
			provider === 'githubEnterprise' ? enterpriseServerUrl()?.origin ?? state.server.trim() : state.server.trim();
	const usingEnterpriseGit = () => state.provider === 'githubEnterprise' && state.enterpriseGitMode;
	const enterpriseGitServer = (): string | undefined => {
		const remote = state.enterpriseGitRemote.trim();
		const allowedSshUser = (username: string, hostname: string) => {
			const tenant = /^([a-z0-9-]+)\.ghe\.com$/i.exec(hostname)?.[1];
			return tenant ? username.toLowerCase() === tenant.toLowerCase() : !username || username === 'git';
		};
		try {
			const url = new URL(remote);
			if ((url.protocol === 'ssh:' ? !allowedSshUser(url.username, url.hostname) :
				Boolean(url.username)) ||
				url.password || url.search || url.hash || !url.hostname || url.pathname === '/') return undefined;
			if (url.protocol === 'https:') return url.origin;
			if (url.protocol === 'ssh:') return new URL(`https://${url.hostname}`).origin;
		} catch { /* SCP-style Git remotes are parsed below. */ }
		const scp = /^([^@\s]+)@([^:\s]+):([^\s?#]+)$/.exec(remote);
		if (scp && allowedSshUser(scp[1], scp[2])) {
			try { return new URL(`https://${scp[2]}`).origin; } catch { return undefined; }
		}
		return undefined;
	};
	const connectedAccount = (provider: CloneProvider) =>
		Boolean(state.accountLabels[provider] && state.accountServers[provider] === accountServer(provider) &&
			state.connectedAccountIds[provider] === state.selectedAccountIds[provider]);
	const sameKnownAccount = (left: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string },
		right: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }) =>
		left.provider === right.provider && left.server === right.server &&
			(left.accountId && right.accountId ? left.accountId === right.accountId :
				left.accountLabel === right.accountLabel);
	const knownAccountFor = (provider: CloneProvider, server: string, accountId?: string) =>
		state.knownAccounts.find(account => account.provider === provider && account.server === server &&
			(accountId ? account.accountId === accountId : !account.accountId));
	const invalidateAccountRequest = () => {
		accountRequestGeneration++;
		state.repositoryPageBusy = {};
		if (state.authenticating) {
			void host.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
		}
		state.authenticating = false;
		state.busy = false;
	};
	const clearRepositorySearch = (provider?: CloneProvider) => {
		if (repositorySearchTimer !== undefined) win?.clearTimeout(repositorySearchTimer);
		repositorySearchTimer = undefined;
		repositorySearchGeneration++;
		if (provider) {
			state.repositorySearchQuery[provider] = '';
			state.repositorySearchResults[provider] = undefined;
			state.repositorySearchTruncated[provider] = false;
			state.repositorySearchBusy[provider] = false;
			state.repositorySearchError[provider] = '';
		}
	};
	const stopPolling = () => {
		if (pollTimer !== undefined) win?.clearTimeout(pollTimer);
		pollTimer = undefined;
	};
	const isLost = () => !document.activeElement || document.activeElement === document.body;
	const hasFocus = () => isLost() || dialog.contains(document.activeElement);
	// What stood in the window when the dialog came back over it after an import, and how to close that.
	let under: HTMLElement | null = null, below: (() => void) | undefined;
	/** Takes the dialog out of the page. Who went to another place of the window meanwhile stays there. */
	const leave = () => {
		if (host.closeDialog === finish) host.closeDialog = under?.isConnected ? below : undefined;
		if (!backdrop.parentElement) return;
		const isBack = hasFocus();
		backdrop.remove();
		if (isBack) previous?.focus?.();
	};
	const finish = () => {
		if (closed) return;
		closed = true;
		stopPolling();
		clearRepositorySearch();
		accountRequestGeneration++;
		if (state.authenticating) {
			void host.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
		}
		state.token = '';
		leave();
	};
	host.closeDialog = finish;
	const command = async (name: string, payload?: unknown): Promise<CloneCommandResult> => {
		try {
			return await host.commands.executeCommand<CloneCommandResult>(name, payload) ??
				{ status: 'failed', code: 'command-error' };
		} catch {
			return { status: 'failed', code: 'command-error' };
		}
	};
	const setError = (message: string) => {
		state.error = message;
		state.info = '';
		renderStatus();
	};
	const pathName = (url: string) => {
		const last = url.trim().replace(/[\\/]+$/, '').split(/[\\/:]/).at(-1) ?? '';
		return last.replace(/\.git$/i, '').replace(/[<>:"|?*]/g, '').replace(/[. ]+$/, '').slice(0, 120);
	};
	const destinationFrom = (parent: string, url: string) => {
		const name = pathName(url);
		if (!parent || !name) return parent;
		return parent.replace(/[\\/]+$/, '') + (parent.includes('\\') ? '\\' : '/') + name;
	};
	const updateDestination = () => {
		if (!state.destinationEdited && state.parent) state.destination =
			destinationFrom(state.parent, usingEnterpriseGit() ? state.enterpriseGitRemote : state.url);
	};
	const makeButton = (label: string, action: () => void, primary = false, disabled = false) => {
		const button = host.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
		button.type = 'button';
		button.textContent = label;
		button.disabled = disabled;
		button.addEventListener('click', action);
		return button;
	};
	const setBrowseIcon = (button: HTMLButtonElement) => {
		const icon = host.element('span', 'codicon codicon-folder');
		icon.setAttribute('aria-hidden', 'true');
		button.replaceChildren(icon);
	};
	const makeInput = (value: string, label: string, onInput: (value: string) => void, type = 'text') => {
		const input = host.element('input', 'rb-clone-input');
		input.type = type;
		input.value = value;
		input.setAttribute('aria-label', label);
		input.addEventListener('input', () => onInput(input.value));
		return input;
	};
	const makeRow = (label: string, control: HTMLElement) => {
		const row = host.element('div', 'rb-clone-row');
		const caption = host.element('span', 'rb-clone-label');
		caption.textContent = label;
		row.append(caption, control);
		return row;
	};
	const makeSubmoduleOption = () => {
		const option = host.element('label', 'rb-clone-submodules');
		const checkbox = host.element('input', '');
		checkbox.type = 'checkbox';
		checkbox.setAttribute('aria-label', 'Clone submodules');
		checkbox.checked = state.recurseSubmodules;
		checkbox.addEventListener('change', () => { state.recurseSubmodules = checkbox.checked; });
		const caption = host.element('span', '');
		caption.textContent = 'Clone submodules';
		option.append(checkbox, caption);
		return option;
	};
	const renderStatus = () => {
		status.classList.toggle('rb-clone-error', Boolean(state.error));
		status.textContent = state.error || state.info || state.progress;
	};
	const validDestination = () => /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(state.destination.trim());
	const validClone = () => !state.busy &&
		Boolean((usingEnterpriseGit() ? state.enterpriseGitRemote : state.url).trim()) &&
		(!usingEnterpriseGit() || Boolean(enterpriseGitServer())) && validDestination() &&
		(state.provider === 'url' || usingEnterpriseGit() || Boolean(connectedAccount(state.provider) &&
			state.selectedRepository[state.provider] === state.url)) &&
		(!state.shallow || Number.isInteger(state.depth) && state.depth >= 1 && state.depth <= 1000000);
	const pollStatus = async () => {
		if (closed || state.stage !== 'cloning') return;
		const result = await command('rocketbrain.cloneStatus');
		if (closed || state.stage !== 'cloning') return;
		const progressPhases: Record<string, string> = { starting: 'Starting', connecting: 'Connecting',
			receiving: 'Receiving objects', resolving: 'Resolving deltas', checkout: 'Checking out files',
			submodules: 'Fetching submodules', publish: 'Finishing clone…' };
		if (result.status !== 'failed' && result.phase && Object.hasOwn(progressPhases, result.phase)) {
			const percentage = Number.isInteger(result.percent) && result.percent! >= 0 && result.percent! <= 100 ?
				` · ${result.percent}%` : '';
			if (state.info === 'Cloning repository…') state.info = '';
			state.progress = `${progressPhases[result.phase]}${percentage}`;
			renderStatus();
		}
		pollTimer = win?.setTimeout(() => { void pollStatus(); }, 700);
	};
	const cancelClone = async () => {
		state.info = 'Cancelling clone…';
		renderStatus();
		const result = await command('rocketbrain.cancelClone');
	if (result.status === 'failed') setError(cloneFailureText(result, 'Could not cancel the clone.'));
	};
	const startClone = async () => {
		if (state.busy || !validClone()) return;
		state.busy = true;
		state.stage = 'cloning';
		state.error = '';
		state.info = 'Cloning repository…';
		state.progress = '';
		render();
		void pollStatus();
		const directEnterpriseGit = usingEnterpriseGit();
		const result = await command('rocketbrain.cloneRepository', {
			provider: state.provider,
			url: (directEnterpriseGit ? state.enterpriseGitRemote : state.url).trim(),
			destination: state.destination.trim(),
			shallow: state.shallow, depth: state.depth, recurseSubmodules: state.recurseSubmodules,
			server: directEnterpriseGit ? enterpriseGitServer() : accountServer(state.provider) || undefined,
			...(directEnterpriseGit || state.provider !== 'url' && /^(?:git@|ssh:\/\/)/i.test(state.url) ?
				{ credentialMode: 'git' } : state.provider !== 'url' && { credentialMode: 'account',
				accountId: state.selectedAccountIds[state.provider] }),
			openAfterClone: false
		});
		stopPolling();
		if (closed) return;
		state.busy = false;
		state.progress = '';
		if (result.status === 'cloned' && result.destination) {
			state.clonedPath = result.destination;
			if (cloneMode === 'database') {
				await command('rocketbrain.db.project.noteClonedDirectory', { path: result.destination });
			}
			state.stage = 'confirmOpen';
			state.info = '';
		} else {
			state.stage = 'form';
			state.info = result.status === 'cancelled' ? 'Clone cancelled.' : '';
			state.error = result.status === 'cancelled' ? '' :
				cloneFailureText(result, 'The repository could not be cloned.');
		}
		render();
	};
	const reloadRepositories = async (provider: CloneProvider) => {
		if (state.busy) return;
		clearRepositorySearch(provider);
		const server = accountServer(provider);
		const accountId = state.selectedAccountIds[provider];
		const generation = ++accountRequestGeneration;
		state.repositories[provider] = [];
		state.repositoryListTruncated[provider] = false;
		state.repositoryNextPage[provider] = undefined;
		state.repositoryPageBusy[provider] = false;
		state.repositoryPageError[provider] = '';
		state.busy = true;
		state.error = '';
		state.info = 'Loading repositories…';
		render();
		const listed = await command('rocketbrain.cloneListRepositories',
			{ provider, server: server || undefined, accountId });
		if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
			accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId) return;
		state.busy = false;
		state.info = '';
		if (listed.status === 'listed') {
			state.repositories[provider] = listed.repositories ?? [];
			state.repositoryListTruncated[provider] = listed.truncated === true;
			state.repositoryNextPage[provider] = listed.nextPage;
			const known = knownAccountFor(provider, server, accountId);
			if (known) {
				state.accountLabels[provider] = known.accountLabel;
				state.accountServers[provider] = server;
				state.connectedAccountIds[provider] = accountId;
			}
		}
		else if (listed.status === 'cancelled') state.info = 'Repository listing cancelled.';
		else {
			state.error = cloneFailureText(listed, 'Repository list could not be loaded.');
			if (listed.code === 'authentication-required' || listed.code === 'authentication-failed') {
				state.accountLabels[provider] = undefined;
				state.accountServers[provider] = undefined;
				state.connectedAccountIds[provider] = undefined;
			}
		}
		render();
	};
	const loadMoreRepositories = async (provider: CloneProvider) => {
		const page = state.repositoryNextPage[provider];
		if (!page || state.repositoryPageBusy[provider] || !connectedAccount(provider)) return;
		const server = accountServer(provider);
		const accountId = state.selectedAccountIds[provider];
		const generation = accountRequestGeneration;
		state.repositoryPageBusy[provider] = true;
		state.repositoryPageError[provider] = '';
		render();
		const listed = await command('rocketbrain.cloneListRepositories',
			{ provider, server: server || undefined, accountId, page });
		if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
			accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId ||
			state.repositoryNextPage[provider] !== page) return;
		state.repositoryPageBusy[provider] = false;
		if (listed.status === 'listed' && listed.page === page) {
			const existing = new Set((state.repositories[provider] ?? []).map(item => item.url));
			const additions = (listed.repositories ?? []).filter(item => !existing.has(item.url) && existing.add(item.url));
			state.repositories[provider] = [...(state.repositories[provider] ?? []), ...additions];
			state.repositoryListTruncated[provider] = listed.truncated === true;
			state.repositoryNextPage[provider] = listed.nextPage;
		} else {
			state.repositoryPageError[provider] = listed.status === 'cancelled' ?
				'Repository loading was cancelled.' : cloneFailureText(listed, 'More repositories could not be loaded.');
		}
		render();
	};
	const searchRepositories = async (provider: CloneProvider, server: string, accountId: string | undefined,
		query: string, generation: number) => {
		const result = await command('rocketbrain.cloneListRepositories',
			{ provider, server: server || undefined, accountId, query });
		if (closed || generation !== repositorySearchGeneration || state.provider !== provider ||
			accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId ||
			state.repositorySearchQuery[provider]?.trim() !== query) return;
		state.repositorySearchBusy[provider] = false;
		if (result.status === 'listed') {
			state.repositorySearchResults[provider] = result.repositories ?? [];
			state.repositorySearchTruncated[provider] = result.truncated === true;
			state.repositorySearchError[provider] = '';
		} else {
			state.repositorySearchError[provider] = result.status === 'cancelled' ? '' :
				cloneFailureText(result, 'Server repository search failed.');
		}
		render();
	};
	const selectSavedAccount = (provider: CloneProvider,
		account: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }) => {
		accountSelectionTouched.add(provider);
		invalidateAccountRequest();
		clearRepositorySearch(provider);
		state.selectedAccountIds[provider] = account.accountId;
		state.connectedAccountIds[provider] = undefined;
		state.accountLabels[provider] = undefined;
		state.accountServers[provider] = undefined;
		state.server = account.server;
		state.serverByProvider[provider] = account.server;
		state.selectedRepository[provider] = undefined;
		state.url = '';
		updateDestination();
		void reloadRepositories(provider);
	};
	const switchProvider = (provider: CloneProvider) => {
		invalidateAccountRequest();
		clearRepositorySearch(state.provider);
		state.urlByProvider[state.provider] = state.url;
		state.serverByProvider[state.provider] = state.server;
		state.provider = provider;
		const known = state.knownAccounts.find(saved => saved.provider === provider &&
			saved.accountId === state.selectedAccountIds[provider]) ??
			state.knownAccounts.find(saved => saved.provider === provider);
		state.selectedAccountIds[provider] = known?.accountId;
		state.server = known?.server ?? state.serverByProvider[provider] ??
			(provider === 'gitlab' ? 'https://gitlab.com' : '');
		state.url = state.urlByProvider[provider] ?? state.selectedRepository[provider] ?? '';
		if (provider !== 'url' && !connectedAccount(provider)) {
			state.selectedRepository[provider] = undefined;
			state.url = '';
		}
		updateDestination();
		state.token = '';
		state.error = ''; state.info = ''; render();
		if (provider !== 'url' && known && !connectedAccount(provider) && !usingEnterpriseGit())
			void reloadRepositories(provider);
	};
	const switchEnterpriseGitMode = (enabled: boolean) => {
		if (state.provider !== 'githubEnterprise' || state.enterpriseGitMode === enabled || state.busy) return;
		invalidateAccountRequest();
		clearRepositorySearch('githubEnterprise');
		state.enterpriseGitMode = enabled;
		state.error = ''; state.info = '';
		updateDestination();
		render();
		if (!enabled && state.knownAccounts.some(account => account.provider === 'githubEnterprise') &&
			!connectedAccount('githubEnterprise')) void reloadRepositories('githubEnterprise');
	};
	const authenticate = async (source: 'token' | 'cli' = 'token') => {
		if (state.busy) return;
		if (state.provider !== 'github' && !state.server.trim()) {
			setError('Enter a server address.');
			return;
		}
		const provider = state.provider;
		// The observed Enterprise form has one Log In action. When its token field
		// is empty, use the already signed-in GitHub CLI account for that server.
		const useCli = source === 'cli' || provider === 'githubEnterprise' && !state.token.trim();
		const token = useCli ? '' : state.token;
		state.token = '';
		const server = accountServer(provider);
		const selectedIdentity = provider === 'githubEnterprise' ?
			state.knownAccounts.find(account => account.provider === provider && account.server === server &&
				account.accountId === state.selectedAccountIds[provider]) : undefined;
		const generation = ++accountRequestGeneration;
		state.busy = true;
		state.authenticating = true;
		state.error = '';
		state.info = 'Connecting account…';
		render();
		const result = await command('rocketbrain.cloneAuthenticate', {
			provider, server: server || undefined,
			...(selectedIdentity?.accountId && { accountId: selectedIdentity.accountId }),
			token: token || undefined, rememberToken: !useCli && state.rememberToken,
			...(useCli ? { authSource: 'cli' } : {})
		});
		if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
			accountServer(provider) !== server) return;
		if (result.status === 'connected') {
			accountSelectionTouched.add(provider);
			const knownResult = await command('rocketbrain.cloneKnownAccounts');
			if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
				accountServer(provider) !== server) return;
			if (knownResult.status === 'listed' && Array.isArray(knownResult.accounts) && knownResult.accounts.length) {
				state.knownAccounts = knownResult.accounts.filter(account => account &&
					['github', 'githubEnterprise', 'gitlab'].includes(account.provider) &&
					typeof account.server === 'string' && /^https:\/\//i.test(account.server) &&
					typeof account.accountLabel === 'string' && account.accountLabel.length > 0 &&
					(account.accountId === undefined || /^[a-f0-9]{64}$/.test(account.accountId)));
			}
			const accountLabel = result.accountLabel || 'Connected';
			const found = state.knownAccounts.find(account => account.provider === provider &&
				account.server === server && account.accountLabel === accountLabel);
			const accountId = result.accountId ?? found?.accountId;
			state.selectedAccountIds[provider] = accountId;
			state.connectedAccountIds[provider] = accountId;
			state.accountLabels[provider] = accountLabel;
			state.accountServers[provider] = server;
			if (!found) state.knownAccounts.push({ provider, server, accountLabel, accountId });
			state.authenticating = false;
			state.busy = false;
			state.info = '';
			state.error = '';
			await reloadRepositories(provider);
			return;
		} else {
			state.authenticating = false;
			state.busy = false;
			if (result.status === 'cancelled') state.info = 'Account sign-in cancelled.';
			else state.error = cloneFailureText(result, 'Account connection failed.');
			if (result.code === 'browser-auth-unavailable') state.authMode = 'token';
		}
		render();
	};
	const openCloned = async (trust: 'trust' | 'safeMode', openInNewWindow: boolean,
		placement?: 'attach') => {
		state.stage = 'opening';
		state.error = '';
		state.info = 'Checking project trust…';
		render();
		try {
			const cloned = URI.file(state.clonedPath);
			// The clone command answers with the path as it resolved it: without blanks around what was typed, without dots, and with a drive.
			const plain = (path: string) => {
				const full = URI.file(path).fsPath, isShare = isWindows && /^[\\/]{2}/.test(full), parts: string[] = [];
				for (const part of full.split(isWindows ? /[\\/]+/ : /\/+/)) {
					// Dots lead no higher than the drive, or than the share of another computer.
					if (part === '..') { if (parts.length > (isShare ? 3 : 1)) parts.pop(); }
					else if (part !== '.' && (part || !parts.length)) parts.push(part);
				}
				const resolved = parts.join('/');
				// The name of another computer keeps both of its strokes.
				return isWindows ? (isShare ? '/' : '') + resolved.toLowerCase() : resolved;
			};
			const requested = plain(state.destination.trim()), made = plain(state.clonedPath);
			if (!state.clonedPath || requested !== made && !(isWindows && /^\/[^/]/.test(requested) && requested === made.slice(2))) {
				throw new Error('The cloned location differs from the selected destination.');
			}
			const expected = trust === 'trust';
			await host.workspaceTrust.setUrisTrust([cloned], expected);
			const actual = await host.workspaceTrust.getUriTrustInfo(cloned);
			if (actual.trusted !== expected) {
				throw new Error(expected ? 'Project trust could not be confirmed.' :
					'Safe Mode is unavailable because this folder is already trusted through a parent location.');
			}
		} catch (error) {
			if (closed) return;
			state.stage = 'trust';
				const message = error instanceof Error ? error.message : '';
				setError(['The cloned location differs from the selected destination.',
					'Project trust could not be confirmed.',
					'Safe Mode is unavailable because this folder is already trusted through a parent location.']
					.includes(message) ? message : 'Project trust could not be confirmed.');
			render();
			return;
		}
		state.info = 'Opening project…';
		renderStatus();
		// Java's first import opens its own model and build-settings dialogs in
		// this workbench. Release the Clone modal while that command runs, then
		// restore it only if the importer needs the user to retry. A layer that is
		// only hidden still keeps the keys from every list and dialog after it.
		if (cloneMode !== 'database') leave();
		const result = await command('rocketbrain.openClonedProject', { path: state.clonedPath,
			openInNewWindow, safeMode: trust === 'safeMode',
			...(placement && { placement }),
			productMode: cloneMode === 'database' ? 'datagrip' : 'intellij' });
		if (closed) return;
		if (result.status === 'opening' || result.status === 'attached' || result.status === 'imported' ||
			result.status === 'review-required' || result.status === 'source-indexed' ||
			result.status === 'observed-sources' || result.status === 'observed-in-parent') {
			if (result.status === 'attached' && result.model === 'datagrip') {
				host.notifications.info('Cloned directory attached to the current DataGrip project.');
			} else if (result.model === 'datagrip') {
				host.notifications.info(result.safeMode ?
					'DataGrip project opened in Safe Mode. Trust it before using Git and database tools.' :
					'DataGrip project opened. Its Files and Git directory mapping can be reviewed in Settings.');
			} else if (result.status === 'imported') {
				host.notifications.info(result.completeness === 'partial'
					? 'Java project components are available, but the full Gradle model is unverified. Review Java Projects.'
					: 'Java project imported. Review its components in Java Projects.');
			} else if (result.status === 'source-indexed') {
				host.notifications.info('Java source index attached. Gradle model import remains incomplete; source navigation is available in Java Projects.');
			} else if (result.status === 'observed-sources') {
				host.notifications.info('Java sources recognized in the cloned project. Review their source roots in Java Projects.');
			} else if (result.status === 'observed-in-parent') {
				host.notifications.info('Java sources recognized in an existing parent project. Review that project and its source roots in Java Projects.');
			} else if (result.status === 'review-required') {
				const reviewedRoots = result.reason === 'source-roots-unobserved' &&
					Number.isSafeInteger(result.expectedJavaRoots) && result.expectedJavaRoots! > 0 &&
					Number.isSafeInteger(result.observedJavaRoots) && result.observedJavaRoots! >= 0 &&
					result.observedJavaRoots! < result.expectedJavaRoots! &&
					result.unobservedJavaRoots === result.expectedJavaRoots! - result.observedJavaRoots!;
				const reviewedModules = reviewedRoots && Number.isSafeInteger(result.reviewedModules) &&
					result.reviewedModules! > 0 && Number.isSafeInteger(result.observedModules) &&
					result.observedModules! >= 0 && result.observedModules! <= result.reviewedModules! &&
					result.unobservedReviewedModules === result.reviewedModules! - result.observedModules!;
				const modules = reviewedModules
					? `${result.observedModules}/${result.reviewedModules} reviewed Java modules and ` : '';
				const roots = reviewedRoots
					? `JDT reported ${modules}${result.observedJavaRoots}/${result.expectedJavaRoots} reviewed Java source roots. ` : '';
				const noNew = result.noNewJdtComponent === true
					? 'No new JDT project component was observed during this import attempt. ' : '';
				host.notifications.info(`Repository cloned. ${roots}${noNew}Java import needs review in Java Projects.`);
			} else if (result.requiresContinuation) {
				host.notifications.info('Project folder opened. Java import continues in the opened window; check Java Projects for its result.');
			} else if (result.model === 'folder') {
				host.notifications.info('Project folder opened. Select its build file with Import Project to configure Java.');
			} else if (result.safeMode) {
				host.notifications.info('Project opened in Safe Mode. Trust it before importing Java.');
			}
			finish();
		}
		else {
			state.stage = 'trust';
			if (!backdrop.parentElement) {
				// It covers the window again, so the keys are its own, wherever they went meanwhile.
				if (!isLost()) previous = document.activeElement as HTMLElement;
				under = layerOf(host.root, previous);
				host.root.append(backdrop);
				dialog.focus();
				// A list that ended with the focus is no window to go back to. Another one stands under this dialog until it closes.
				below = host.closeDialog; host.closeDialog = finish;
			}
			const nextStep: Record<string, string> = {
				'cancelled': 'Opening the project was cancelled. You can try again.',
				'setup-needed': 'The Java engine did not start. Choose how to open the project again.',
				'trust-needed': 'The project is waiting for workspace trust. Review the trust choice and try again.',
				'engine-not-ready': 'The Java engine is not ready. Start it and try opening the project again.',
				'not-discovered': 'The Java engine did not recognize this source folder. Review Java Projects or Java output, then retry.',
				'model-ambiguous': 'Choose a project model in the import review, then try again.',
				'descriptor-ambiguous': 'The project descriptor needs review before it can be opened.'
			};
			setError(nextStep[result.status] || cloneFailureText(result, 'The project could not be opened.'));
			render();
		}
	};
	const finishWithoutOpening = () => {
		if (cloneMode === 'database') host.notifications.info(
			Number(host.context.getContextKeyValue('workspaceFolderCount')) > 0 ?
				'Clone complete. Use Files > Attach Directory to Project, then Settings > Version Control > Directory Mappings.' :
				'Clone complete. Open the cloned directory as a DataGrip project when you are ready.');
		finish();
	};
	let shownStage: typeof state.stage | undefined;
	/** The first control of a step has the keys: the address of the form, else the main button. While it clones the dialog itself has them, so that a second Enter does not cancel. */
	const focusStep = () => {
		const first = state.stage === 'form' ? content.querySelector<HTMLElement>('.rb-clone-input') ?? tabs.querySelector<HTMLElement>('.rb-clone-tab-selected') :
			actions.querySelector<HTMLElement>('.rb-clone-primary');
		(first ?? dialog).focus();
	};
	const nameOf = (control: Element) => control.getAttribute('aria-label') ?? control.querySelector('.rb-clone-tab-text')?.textContent ?? control.textContent;
	const render = () => {
		// Every control is made anew, and the focus goes with the old ones.
		const isOwn = hasFocus(), had = shownStage === state.stage && dialog.contains(document.activeElement) ? document.activeElement as HTMLInputElement : undefined;
		const name = had && nameOf(had), start = had?.selectionStart, end = had?.selectionEnd ?? null;
		shownStage = state.stage;
		draw();
		if (!isOwn || !backdrop.parentElement) return;
		// A list that arrives leaves the keys to the control that had them.
		const same = had && [...dialog.querySelectorAll<HTMLInputElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')].find(control => control.tagName === had.tagName && nameOf(control) === name);
		if (!same) { focusStep(); return; }
		same.focus();
		if (typeof start === 'number') same.setSelectionRange(start, end);
	};
	const draw = () => {
		tabs.replaceChildren();
		content.replaceChildren();
		actions.replaceChildren();
		const followup = state.stage === 'confirmOpen' || state.stage === 'trust' ||
			state.stage === 'windowChoice' || state.stage === 'opening';
		dialog.classList.toggle('rb-clone-followup', followup);
		tabs.hidden = followup;
		if (state.stage === 'confirmOpen') {
			const question = host.element('p', 'rb-clone-question');
			question.textContent = 'Would you like to create a project from the cloned sources?';
			content.append(question);
			actions.append(makeButton('Yes', () => { state.stage = 'trust'; render(); }, true),
				makeButton('No', finishWithoutOpening));
		} else if (state.stage === 'trust') {
			const question = host.element('p', 'rb-clone-question');
			question.textContent = 'Trust this project?';
			content.append(question);
			const chooseTrust = async (trust: 'trust' | 'safeMode') => {
				if (placementLookupPending) return;
				placementLookupPending = true;
				try {
					const hasOpenProject = Number(host.context.getContextKeyValue('workspaceFolderCount')) > 0;
					const projectWindowPolicy = host.configuration.getValue<string>(cloneMode === 'database' ?
						'rocketbrain.datagrip.openProjectIn' : 'rocketbrain.java.openProjectIn');
					let defaultProject = false;
					if (cloneMode === 'database' && !hasOpenProject) {
						const current = await command('rocketbrain.db.project.currentKind');
						if (closed || state.stage !== 'trust') return;
						if (current.status !== 'listed' || !['default', 'none'].includes(current.projectKind ?? '')) {
							setError('The current DataGrip project could not be determined. Try again.');
							return;
						}
						defaultProject = current.projectKind === 'default';
					}
					if (defaultProject || (hasOpenProject && projectWindowPolicy !== 'newWindow' &&
						projectWindowPolicy !== 'thisWindow')) {
						state.pendingTrust = trust;
						state.stage = 'windowChoice';
						render();
					} else void openCloned(trust, hasOpenProject && projectWindowPolicy === 'newWindow');
				} finally { placementLookupPending = false; }
			};
			actions.append(makeButton('Trust Project', () => { void chooseTrust('trust'); }, true),
				makeButton('Preview in Safe Mode', () => { void chooseTrust('safeMode'); }),
				makeButton("Don't Open", finishWithoutOpening));
		} else if (state.stage === 'windowChoice') {
			const question = host.element('p', 'rb-clone-question');
			question.textContent = 'Where would you like to open the cloned project?';
			content.append(question);
			actions.append(...(cloneMode === 'database' ? [makeButton('Attach', () => {
				void openCloned(state.pendingTrust, false, 'attach');
			})] : []), makeButton('This Window', () => { void openCloned(state.pendingTrust, false); }, true),
				makeButton('New Window', () => { void openCloned(state.pendingTrust, true); }),
				makeButton('Cancel', () => { state.stage = 'trust'; render(); }));
		} else if (state.stage === 'opening') {
			const message = host.element('p', 'rb-clone-question');
			message.textContent = 'Opening project…';
			content.append(message);
		} else if (state.stage === 'cloning') {
			const message = host.element('p', 'rb-clone-question');
			message.textContent = 'Cloning repository…';
			content.append(message);
			actions.append(makeButton('Cancel', () => { void cancelClone(); }));
		} else {
			const tabItems: { provider: CloneProvider; label: string; icon: string }[] = [
				{ provider: 'url', label: 'Repository URL', icon: 'repo' },
				{ provider: 'github', label: 'GitHub', icon: 'github' },
				{ provider: 'githubEnterprise', label: 'GitHub Enterprise', icon: 'github' },
				{ provider: 'gitlab', label: 'GitLab', icon: 'repo' }
			];
			for (const item of tabItems) {
				const button = host.element('button', 'rb-clone-tab');
				button.type = 'button';
				button.setAttribute('role', 'tab');
				button.setAttribute('aria-selected', String(state.provider === item.provider));
				button.classList.toggle('rb-clone-tab-selected', state.provider === item.provider);
				const icon = host.element('span', `codicon codicon-${item.icon}`);
				icon.setAttribute('aria-hidden', 'true');
				const text = host.element('span', 'rb-clone-tab-text');
				text.textContent = item.label;
				button.append(icon, text);
				if (item.provider !== 'url') {
					const account = host.element('span', 'rb-clone-account');
					const knownCount = state.knownAccounts.filter(saved => saved.provider === item.provider).length;
					account.textContent = (item.provider === state.provider &&
						!(item.provider === 'githubEnterprise' && state.enterpriseGitMode) && connectedAccount(item.provider)
						? state.accountLabels[item.provider] : undefined) ||
						(knownCount ? `${knownCount} saved account${knownCount === 1 ? '' : 's'}` : 'No accounts');
					button.append(account);
				}
				button.addEventListener('click', () => switchProvider(item.provider));
				tabs.append(button);
			}
			const cloneButton = makeButton('Clone', () => { void startClone(); }, true, true);
			if (state.provider === 'url' || usingEnterpriseGit()) {
				const directEnterpriseGit = usingEnterpriseGit();
				if (directEnterpriseGit) {
					const heading = host.element('h3', 'rb-clone-provider-heading');
					heading.textContent = 'Clone with Git credentials or SSH';
					content.append(heading);
					const hint = host.element('p', 'rb-clone-hint');
					hint.textContent = 'Enter a repository URL on your GitHub Enterprise server. HTTPS uses your existing Git credentials; SSH uses your configured key.';
					content.append(hint);
					const useAccount = makeButton('Use account login…', () => switchEnterpriseGitMode(false));
					useAccount.classList.add('rb-clone-link'); content.append(useAccount);
				} else {
					const version = host.element('div', 'rb-clone-version');
					const versionLabel = host.element('span', '');
					versionLabel.textContent = 'Version control:';
					const git = host.element('select', 'rb-clone-select');
					const option = host.element('option', '');
					option.value = 'git'; option.textContent = 'Git'; git.append(option);
					const plugins = makeButton('More via plugins…', () =>
						setError('Additional version control providers are not available yet.'));
					plugins.classList.add('rb-clone-link');
					version.append(versionLabel, git, plugins);
					content.append(version);
				}
				const urlLabel = directEnterpriseGit ? 'Enterprise repository URL' : 'URL';
				const urlInput = makeInput(directEnterpriseGit ? state.enterpriseGitRemote : state.url, urlLabel, value => {
					if (directEnterpriseGit) state.enterpriseGitRemote = value;
					else state.url = value;
					updateDestination();
					destinationInput.value = state.destination;
					cloneButton.disabled = !validClone();
				});
				urlInput.setAttribute('autocomplete', 'url');
				content.append(makeRow(`${urlLabel}:`, urlInput));
				const destinationRow = host.element('div', 'rb-clone-destination');
				const destinationInput = makeInput(state.destination, 'Clone into', value => {
					state.destination = value;
					state.destinationEdited = true;
					cloneButton.disabled = !validClone();
				});
				const browse = makeButton('Browse', () => { void (async () => {
					const parent = await host.commands.executeCommand<string | undefined>('rocketbrain.pickCloneDestination',
						{ productMode: cloneMode === 'database' ? 'datagrip' : 'intellij', currentParent: state.parent });
					if (!closed && parent) { state.parent = parent; state.parentPicked = true; state.destinationEdited = false; updateDestination(); destinationInput.value = state.destination; cloneButton.disabled = !validClone(); }
				})().catch(() => setError('Could not choose a destination folder.')); });
				browse.classList.add('rb-clone-browse');
				setBrowseIcon(browse);
				browse.setAttribute('aria-label', 'Choose parent folder');
				destinationRow.append(destinationInput, browse);
				content.append(makeRow('Clone into:', destinationRow));
				const shallow = host.element('label', 'rb-clone-shallow');
				const checkbox = host.element('input', '');
				checkbox.type = 'checkbox'; checkbox.checked = state.shallow;
				checkbox.addEventListener('change', () => { state.shallow = checkbox.checked; depth.disabled = !state.shallow; cloneButton.disabled = !validClone(); });
				const shallowText = host.element('span', ''); shallowText.textContent = 'Shallow clone with a history truncated to';
				const depth = makeInput(String(state.depth), 'Commits to clone', value => { state.depth = Number(value); cloneButton.disabled = !validClone(); }, 'number');
				depth.min = '1'; depth.max = '1000000'; depth.disabled = !state.shallow;
				const commits = host.element('span', ''); commits.textContent = 'commits';
				shallow.append(checkbox, shallowText, depth, commits);
				content.append(shallow);
				content.append(makeSubmoduleOption());
				cloneButton.disabled = !validClone();
				actions.append(cloneButton, makeButton('Cancel', finish));
			} else if (!connectedAccount(state.provider)) {
				const heading = host.element('h3', 'rb-clone-provider-heading');
				heading.textContent = `Log In to ${tabItems.find(item => item.provider === state.provider)?.label}`;
				content.append(heading);
				const savedAccounts = state.knownAccounts.filter(account => account.provider === state.provider);
				if (savedAccounts.length) {
					const saved = host.element('select', 'rb-clone-select rb-clone-saved-account');
					for (const [index, account] of savedAccounts.entries()) {
						const option = host.element('option', '');
						option.value = account.accountId ?? `legacy-${index}`;
						option.textContent = `${account.accountLabel} · ${account.server}`;
						saved.append(option);
					}
					const selectedSaved = savedAccounts.find(account => account.accountId &&
						account.accountId === state.selectedAccountIds[state.provider]) ??
						savedAccounts.find(account => account.server === state.server) ?? savedAccounts[0];
					saved.value = selectedSaved.accountId ?? `legacy-${savedAccounts.indexOf(selectedSaved)}`;
					saved.setAttribute('aria-label', 'Account');
					const useSaved = makeButton('Use saved account', () => {
						const selected = savedAccounts.find((account, index) =>
							(account.accountId ?? `legacy-${index}`) === saved.value);
						if (selected) selectSavedAccount(state.provider, selected);
					});
					const savedRow = host.element('div', 'rb-clone-saved-accounts');
					savedRow.append(saved, useSaved);
					content.append(savedRow);
				}
				if (state.provider !== 'github') {
					const serverInput = makeInput(state.server, 'Server', value => {
						if (state.server !== value) {
							invalidateAccountRequest();
							state.server = value;
							accountSelectionTouched.add(state.provider);
							state.token = '';
							state.accountLabels[state.provider] = undefined;
							state.accountServers[state.provider] = undefined;
							state.selectedAccountIds[state.provider] = undefined;
							state.connectedAccountIds[state.provider] = undefined;
							state.selectedRepository[state.provider] = undefined;
							state.url = '';
							tokenInput.value = '';
							state.info = '';
							renderStatus();
							login.disabled = false;
						}
					generate.disabled = state.provider === 'githubEnterprise' ? !enterpriseServerUrl() :
						!/^https:\/\//i.test(value.trim());
					});
					const serverRow = makeRow('Server:', serverInput);
					content.append(serverRow);
					const tokenInput = makeInput(state.token, 'Token', value => { state.token = value; }, 'password');
					const tokenRow = host.element('div', 'rb-clone-token-row');
					const generate = makeButton('Generate…', () => {
						try {
						const target = state.provider === 'githubEnterprise' ? enterpriseServerUrl() : new URL(state.server.trim());
						if (!target || target.protocol !== 'https:') throw new Error('Use an HTTPS server address.');
							const path = state.provider === 'githubEnterprise' ? '/settings/tokens/new' : '/-/user_settings/personal_access_tokens';
							void host.commands.executeCommand('vscode.open', URI.parse(new URL(path, target).toString())).catch(() =>
								setError('Could not open the token settings page.'));
						} catch { setError('Use an HTTPS server address.'); }
					}, false, state.provider === 'githubEnterprise' ? !enterpriseServerUrl() :
						!/^https:\/\//i.test(state.server.trim()));
					generate.classList.add('rb-clone-generate');
					tokenRow.append(tokenInput, generate);
					content.append(makeRow('Token:', tokenRow));
					if (state.provider === 'githubEnterprise') {
						const hint = host.element('p', 'rb-clone-hint');
						hint.textContent = 'The following scopes must be granted to the access token: [repo, gist, read:org, workflow, read:user, user:email]';
						content.append(hint);
					}
				} else if (state.authMode === 'token') {
					const tokenInput = makeInput(state.token, 'Token', value => { state.token = value; }, 'password');
					content.append(makeRow('Token:', tokenInput));
				}
				const login = makeButton('Log In', () => { void authenticate(); }, false, state.busy);
				login.classList.add('rb-clone-login');
				content.append(login);
				if (state.provider === 'githubEnterprise') {
					const byGit = makeButton('Use existing Git credentials or SSH…', () => switchEnterpriseGitMode(true));
					byGit.classList.add('rb-clone-link'); content.append(byGit);
				}
				if (state.provider === 'github' && state.authMode === 'browser') {
					const tokenOption = makeButton('Use a token', () => { state.authMode = 'token'; state.token = ''; state.error = ''; render(); });
					tokenOption.classList.add('rb-clone-link');
					content.append(tokenOption);
				}
				if (state.provider === 'gitlab' || state.provider === 'github' && state.authMode === 'token') {
					const remember = host.element('label', 'rb-clone-remember-token');
					const checkbox = host.element('input', ''); checkbox.type = 'checkbox';
					checkbox.checked = state.rememberToken;
					checkbox.addEventListener('change', () => { state.rememberToken = checkbox.checked; });
					const caption = host.element('span', ''); caption.textContent = 'Remember entered token in this app';
					remember.append(checkbox, caption); content.append(remember);
					const policy = host.element('p', 'rb-clone-hint');
					policy.textContent = 'Clear this option to use the token for this session only.';
					content.append(policy);
				}
				cloneButton.disabled = !validClone();
				actions.append(cloneButton, makeButton('Cancel', finish));
			} else {
				const heading = host.element('h3', 'rb-clone-provider-heading');
				heading.textContent = `Repositories · ${state.accountLabels[state.provider]}`;
				content.append(heading);
				const accounts = state.knownAccounts.filter(account => account.provider === state.provider);
				if (accounts.length > 1) {
					const accountSelect = host.element('select', 'rb-clone-select rb-clone-saved-account');
					for (const [index, account] of accounts.entries()) {
						const option = host.element('option', '');
						option.value = account.accountId ?? `legacy-${index}`;
						option.textContent = `${account.accountLabel} · ${account.server}`;
						accountSelect.append(option);
					}
					const selectedSaved = accounts.find(account => account.accountId &&
						account.accountId === state.selectedAccountIds[state.provider]) ??
						accounts.find(account => account.server === state.server) ?? accounts[0];
					accountSelect.value = selectedSaved.accountId ?? `legacy-${accounts.indexOf(selectedSaved)}`;
					accountSelect.setAttribute('aria-label', 'Account');
					accountSelect.addEventListener('change', () => {
						const selected = accounts.find((account, index) =>
							(account.accountId ?? `legacy-${index}`) === accountSelect.value);
						if (selected) selectSavedAccount(state.provider, selected);
					});
					content.append(accountSelect);
				}
				const addAccount = makeButton('Add account…', () => {
					accountSelectionTouched.add(state.provider);
					invalidateAccountRequest();
					clearRepositorySearch(state.provider);
					state.accountLabels[state.provider] = undefined;
					state.accountServers[state.provider] = undefined;
					state.selectedAccountIds[state.provider] = undefined;
					state.connectedAccountIds[state.provider] = undefined;
					state.server = state.provider === 'gitlab' ? 'https://gitlab.com' : '';
					state.token = '';
					state.selectedRepository[state.provider] = undefined;
					render();
				});
				addAccount.classList.add('rb-clone-add-account');
				content.append(addAccount);
				if (state.provider === 'githubEnterprise') {
					const selectedId = state.selectedAccountIds.githubEnterprise;
					if (selectedId && state.knownAccounts.some(account => account.provider === 'githubEnterprise' &&
						account.server === accountServer('githubEnterprise') && account.accountId === selectedId)) {
						const replaceToken = makeButton('Replace token…', () => {
							invalidateAccountRequest();
							state.connectedAccountIds.githubEnterprise = undefined;
							state.token = '';
							state.error = '';
							state.info = 'Enter a new token for the selected account.';
							render();
						});
						replaceToken.classList.add('rb-clone-link'); content.append(replaceToken);
					}
					const byGit = makeButton('Use existing Git credentials or SSH…', () => switchEnterpriseGitMode(true));
					byGit.classList.add('rb-clone-link'); content.append(byGit);
					const byUrl = makeButton('Use Repository URL…', () => switchProvider('url'));
					byUrl.classList.add('rb-clone-link'); content.append(byUrl);
				}
				if (state.error) {
					const retry = makeButton('Retry', () => { void reloadRepositories(state.provider); });
					retry.classList.add('rb-clone-retry');
					content.append(retry);
				}
				const search = makeInput(state.repositorySearchQuery[state.provider] ?? '', 'Search repositories', value => {
					const provider = state.provider;
					state.repositorySearchQuery[provider] = value;
					state.repositorySearchResults[provider] = undefined;
					state.repositorySearchTruncated[provider] = false;
					state.repositorySearchError[provider] = '';
					if (repositorySearchTimer !== undefined) win?.clearTimeout(repositorySearchTimer);
					repositorySearchTimer = undefined;
					const generation = ++repositorySearchGeneration;
					const query = value.trim();
					state.repositorySearchBusy[provider] = query.length >= 2;
					renderRepositories(value);
					if (query.length >= 2) {
						const server = accountServer(provider);
						const accountId = state.selectedAccountIds[provider];
						repositorySearchTimer = win?.setTimeout(() => {
							repositorySearchTimer = undefined;
							void searchRepositories(provider, server, accountId, query, generation);
						}, 350);
					}
				});
				search.classList.add('rb-clone-repository-search');
				search.placeholder = 'Search repositories';
				content.append(search);
				if (state.repositoryListTruncated[state.provider]) {
					const warning = host.element('p', 'rb-clone-hint rb-clone-repository-truncated');
					warning.textContent = 'More repositories are available. Load more, type at least two characters to search this server, or use Repository URL.';
					content.append(warning);
				}
				const searchInfo = host.element('p', 'rb-clone-hint rb-clone-repository-search-info');
				searchInfo.setAttribute('aria-live', 'polite');
				content.append(searchInfo);
				const list = host.element('div', 'rb-clone-repository-list');
				content.append(list);
				const renderRepositories = (query: string) => {
					list.replaceChildren();
					const provider = state.provider;
					const serverResults = query.trim().length >= 2 ? state.repositorySearchResults[provider] : undefined;
					const entries = serverResults ?? state.repositories[provider] ?? [];
					searchInfo.textContent = state.repositorySearchBusy[provider] ? 'Searching server…' :
						state.repositorySearchError[provider] ||
						(state.repositorySearchTruncated[provider] ? 'Server search returned an incomplete list. Narrow the search or use Repository URL.' : '');
					for (const repository of entries.filter(item => item.name.toLowerCase().includes(query.toLowerCase()))) {
						const item = makeButton(repository.name, () => {
							state.selectedRepository[state.provider] = repository.url;
							state.url = repository.url;
							updateDestination();
							render();
						});
						item.classList.toggle('rb-clone-repository-selected', state.selectedRepository[state.provider] === repository.url);
						list.append(item);
					}
					if (!list.childElementCount) {
						const empty = host.element('p', 'rb-clone-empty');
						empty.textContent = state.busy ? 'Loading repositories…' :
							serverResults ? 'No accessible repositories found.' : 'No repositories found.';
						list.append(empty);
					}
					if (query.trim().length < 2 && state.repositoryNextPage[provider]) {
						const loadMore = makeButton(state.repositoryPageBusy[provider] ? 'Loading more…' : 'Load more',
							() => { void loadMoreRepositories(provider); }, false, state.repositoryPageBusy[provider] === true);
						loadMore.classList.add('rb-clone-load-more');
						list.append(loadMore);
					}
					if (state.repositoryPageError[provider] && query.trim().length < 2) {
						const error = host.element('p', 'rb-clone-hint rb-clone-error');
						error.textContent = state.repositoryPageError[provider]!;
						list.append(error);
					}
				};
				renderRepositories(search.value);
				const destinationInput = makeInput(state.destination, 'Clone into', value => { state.destination = value; state.destinationEdited = true; cloneButton.disabled = !validClone(); });
				const destinationRow = host.element('div', 'rb-clone-destination');
				const browse = makeButton('Browse', () => { void (async () => {
					const parent = await host.commands.executeCommand<string | undefined>('rocketbrain.pickCloneDestination',
						{ productMode: cloneMode === 'database' ? 'datagrip' : 'intellij', currentParent: state.parent });
					if (!closed && parent) { state.parent = parent; state.parentPicked = true; state.destinationEdited = false; updateDestination(); destinationInput.value = state.destination; cloneButton.disabled = !validClone(); }
				})().catch(() => setError('Could not choose a destination folder.')); });
				browse.classList.add('rb-clone-browse');
				setBrowseIcon(browse);
				browse.setAttribute('aria-label', 'Choose parent folder');
				destinationRow.append(destinationInput, browse);
				content.append(makeRow('Clone into:', destinationRow));
				const shallow = host.element('label', 'rb-clone-shallow');
				const checkbox = host.element('input', ''); checkbox.type = 'checkbox'; checkbox.checked = state.shallow;
				const depth = makeInput(String(state.depth), 'Commits to clone', value => { state.depth = Number(value); cloneButton.disabled = !validClone(); }, 'number');
				depth.min = '1'; depth.max = '1000000'; depth.disabled = !state.shallow;
				checkbox.addEventListener('change', () => { state.shallow = checkbox.checked; depth.disabled = !state.shallow; cloneButton.disabled = !validClone(); });
				const text = host.element('span', ''); text.textContent = 'Shallow clone with a history truncated to';
				const commits = host.element('span', ''); commits.textContent = 'commits';
				shallow.append(checkbox, text, depth, commits);
				content.append(shallow);
				content.append(makeSubmoduleOption());
				cloneButton.disabled = !validClone();
				actions.append(cloneButton, makeButton('Cancel', finish));
			}
		}
		renderStatus();
	};
	closeButton.addEventListener('click', () => { if (state.stage === 'cloning') void cancelClone(); else finish(); });
	dialog.addEventListener('keydown', event => {
		// A held Enter would answer every question on its way, the one about trust too.
		if (event.key === 'Enter' && event.repeat) event.preventDefault();
		else if (event.key === 'Escape') {
			event.preventDefault(); event.stopPropagation();
			// A held one that has cancelled the clone leaves the form with what was typed.
			if (event.repeat) return;
			if (state.stage === 'cloning') void cancelClone(); else if (state.stage !== 'opening') finish();
		} else if (event.key === 'Tab') {
			const focusable = [...dialog.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')];
			const first = focusable[0], last = focusable.at(-1);
			if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last?.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
		}
	});
	render();
	focusStep();
	void Promise.all([command('rocketbrain.cloneKnownAccounts'),
		command('rocketbrain.cloneAccountsDetailed')]).then(([result, detailed]) => {
		if (closed || result.status !== 'listed' || !Array.isArray(result.accounts)) return;
		const accounts = result.accounts.filter(account =>
			account && ['github', 'githubEnterprise', 'gitlab'].includes(account.provider) &&
			typeof account.server === 'string' && /^https:\/\//i.test(account.server) &&
			typeof account.accountLabel === 'string' && account.accountLabel.length > 0 &&
			(account.accountId === undefined || /^[a-f0-9]{64}$/.test(account.accountId)));
		for (const account of accounts) {
			const existingIndex = state.knownAccounts.findIndex(existing => sameKnownAccount(existing, account));
			if (existingIndex < 0) {
				state.knownAccounts.push(account);
			} else if (!state.knownAccounts[existingIndex].accountId && account.accountId) {
				state.knownAccounts[existingIndex] = account;
			}
			state.serverByProvider[account.provider] ??= account.server;
			state.selectedAccountIds[account.provider] ??= account.accountId;
		}
		const preferred = detailed.status === 'listed' && Array.isArray(detailed.accounts) ?
			detailed.accounts.find(account => account.defaultForProject === true &&
				typeof account.id === 'string' && /^[a-f0-9]{64}$/.test(account.id)) : undefined;
		if (preferred && !accountSelectionTouched.has(preferred.provider)) {
			const known = state.knownAccounts.find(account => account.provider === preferred.provider &&
				account.server === preferred.server && account.accountId === preferred.id);
			if (known) {
				state.selectedAccountIds[known.provider] = known.accountId;
				state.serverByProvider[known.provider] = known.server;
			}
		}
		if (state.provider !== 'url' && (!state.server || state.server === 'https://gitlab.com') &&
			state.serverByProvider[state.provider] && !state.token)
			state.server = state.serverByProvider[state.provider]!;
		if (state.provider === 'url') {
			for (const [index, provider] of (['github', 'githubEnterprise', 'gitlab'] as const).entries()) {
				const account = tabs.querySelectorAll<HTMLElement>('.rb-clone-account')[index];
				const count = state.knownAccounts.filter(saved => saved.provider === provider).length;
				if (account) account.textContent = count ? `${count} saved account${count === 1 ? '' : 's'}` : 'No accounts';
			}
		} else render();
		if (state.provider !== 'url' && !usingEnterpriseGit() && !connectedAccount(state.provider) && !state.busy &&
			state.knownAccounts.some(account => account.provider === state.provider)) {
			void reloadRepositories(state.provider);
		}
	});
	void host.commands.executeCommand<string | undefined>('rocketbrain.cloneDefaultParent',
		{ productMode: cloneMode === 'database' ? 'datagrip' : 'intellij' }).then(parent => {
		if (closed || !parent || state.destinationEdited || state.parentPicked) return;
		state.parent = parent;
		updateDestination();
		if (state.stage === 'form') {
			const destination = content.querySelector<HTMLInputElement>('.rb-clone-destination .rb-clone-input');
			if (destination) destination.value = state.destination;
			const clone = actions.querySelector<HTMLButtonElement>('.rb-clone-primary');
			if (clone) clone.disabled = !validClone();
		}
	}).catch(() => { /* The destination can still be chosen manually. */ });
	// A menu that opened the dialog may give the focus back to what had it before, a moment later.
	win?.requestAnimationFrame(() => { if (!closed && !dialog.contains(document.activeElement)) focusStep(); });
}
// END ROCKETBRAIN CLONE REPOSITORY
