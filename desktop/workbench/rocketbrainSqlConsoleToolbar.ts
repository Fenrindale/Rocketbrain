// BEGIN ROCKETBRAIN SQL CONSOLE TOOLBAR
interface SqlConsoleToolbarOptions {
	root: HTMLElement;
	window: Window;
	editorPart: HTMLElement | undefined;
	mode(): string;
	context(key: string): unknown;
	activeResource(): { toString(): string } | undefined;
	globalExecute(): HTMLButtonElement | undefined;
	onEditorChange(listener: () => void): { dispose(): void } | undefined;
	execute<T = unknown>(command: string, ...args: unknown[]): Promise<T>;
	error(error: unknown): void;
}

export function createSqlConsoleToolbar(options: SqlConsoleToolbarOptions): { refresh(): void; dispose(): void } {
	const { root, window } = options;
	let toolbar: HTMLElement | undefined;
	let host: HTMLElement | undefined;
	let executeButton: HTMLButtonElement | undefined;
	let explainButton: HTMLButtonElement | undefined;
	let transactionButton: HTMLButtonElement | undefined;
	let resultsButton: HTMLButtonElement | undefined;
	let cancelButton: HTMLButtonElement | undefined;
	let closeMenu: (() => void) | undefined;
	const element = <T extends HTMLElement>(tag: string, className: string): T => {
		const item = root.ownerDocument.createElement(tag) as T;
		item.className = className;
		return item;
	};
	const invoke = (id: string) => {
		void options.execute(id, options.activeResource()).catch(options.error);
	};
	const discard = () => {
		closeMenu?.();
		toolbar?.remove();
		host?.classList.remove('rb-sql-console-host');
		toolbar = host = undefined;
		executeButton = explainButton = transactionButton = resultsButton = cancelButton = undefined;
	};
	const refresh = () => {
		const managed = options.mode() === 'database' && options.context('rocketbrain.dbFiles.managedConsoleActive') === true;
		const activeGroup = managed ? root.querySelector<HTMLElement>('.part.editor .editor-group-container.active') : undefined;
		const row = activeGroup?.querySelector<HTMLElement>('.breadcrumbs-below-tabs');
		const globalExecute = options.globalExecute();
		if (globalExecute) globalExecute.hidden = Boolean(row);
		if (host !== row) discard();
		if (!row) return;
		if (!toolbar) {
			toolbar = element('div', 'rb-sql-console-toolbar');
			toolbar.setAttribute('role', 'toolbar');
			toolbar.setAttribute('aria-label', 'SQL Console');
			const action = (label: string, icon: string, run: () => void): HTMLButtonElement => {
				const button = element<HTMLButtonElement>('button', 'rb-sql-console-action');
				button.type = 'button';
				button.title = label;
				button.setAttribute('aria-label', label);
				const symbol = element('span', `codicon codicon-${icon}`);
				symbol.setAttribute('aria-hidden', 'true');
				button.append(symbol);
				button.addEventListener('click', run);
				toolbar!.append(button);
				return button;
			};
			executeButton = action('Execute Ctrl+Enter', 'play', () => invoke('rocketbrain.runQuery'));
			executeButton.setAttribute('aria-keyshortcuts', 'Control+Enter');
			explainButton = action('Explain', 'graph', () => openExplainMenu(explainButton!));
			explainButton.setAttribute('aria-haspopup', 'menu');
			const history = action('Browse Query History Ctrl+Alt+E', 'history', () => invoke('rocketbrain.sql.queryHistory'));
			history.setAttribute('aria-keyshortcuts', 'Control+Alt+E');
			resultsButton = action('In-Editor Results', 'layout-panel', () => {
				invoke(options.context('rocketbrain.sqlInEditorResults') === true
					? 'rocketbrain.results.disableInEditorForFile' : 'rocketbrain.results.enableInEditorForFile');
			});
			transactionButton = action('Tx Auto', 'chevron-down', () => void openTransactionMenu(transactionButton!));
			transactionButton.setAttribute('aria-haspopup', 'menu');
			const modeLabel = element('span', 'rb-sql-console-mode-label');
			modeLabel.textContent = 'Tx Auto';
			transactionButton.append(modeLabel);
			cancelButton = action('Cancel Running Statements Ctrl+F2', 'debug-stop', () => invoke('rocketbrain.cancelQuery'));
			cancelButton.setAttribute('aria-keyshortcuts', 'Control+F2');
			toolbar.append(element('span', 'rb-sql-console-spacer'));
			row.classList.add('rb-sql-console-host');
			row.prepend(toolbar);
			host = row;
		}
		const ready = options.context('rocketbrain.sqlToolbarRunnable') === true;
		const auto = options.context('rocketbrain.sqlToolbarAutocommit') === true;
		executeButton!.disabled = !ready;
		explainButton!.disabled = !ready || options.context('isWorkspaceTrusted') !== true;
		transactionButton!.disabled = !ready;
		const transactionLabel = auto ? 'Tx Auto' : 'Tx Manual';
		transactionButton!.title = transactionLabel;
		transactionButton!.setAttribute('aria-label', transactionLabel);
		if (transactionButton!.lastElementChild!.textContent !== transactionLabel)
			transactionButton!.lastElementChild!.textContent = transactionLabel;
		cancelButton!.disabled = options.context('rocketbrain.sqlToolbarCanCancel') !== true;
		resultsButton!.setAttribute('aria-pressed', String(options.context('rocketbrain.sqlInEditorResults') === true));
	};
	const openExplainMenu = (opener: HTMLButtonElement): void => {
		closeMenu?.();
		if (opener.disabled || options.context('rocketbrain.dbFiles.managedConsoleActive') !== true) return;
		const resource = options.activeResource();
		const resourceKey = resource?.toString();
		if (!resourceKey) return;
		const menu = element('div', 'rb-sql-console-menu rb-sql-console-explain-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', 'Explain');
		const bounds = opener.getBoundingClientRect();
		menu.style.left = `${Math.max(0, Math.min(bounds.left, (root.ownerDocument.defaultView?.innerWidth ?? 1440) - 188))}px`;
		menu.style.top = `${bounds.bottom}px`;
		const close = () => {
			menu.remove();
			opener.setAttribute('aria-expanded', 'false');
			root.ownerDocument.removeEventListener('pointerdown', outside, true);
			root.ownerDocument.removeEventListener('keydown', escape, true);
			if (closeMenu === close) closeMenu = undefined;
		};
		const outside = (event: Event) => { if (!menu.contains(event.target as Node) && event.target !== opener) close(); };
		const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close(); opener.focus(); } };
		const item = (label: string, command: string, enabled: boolean, reason?: string) => {
			const button = element<HTMLButtonElement>('button', 'rb-sql-console-menu-item');
			button.type = 'button';
			button.textContent = label;
			button.setAttribute('role', 'menuitem');
			button.disabled = !enabled;
			if (reason) button.title = reason;
			button.addEventListener('click', () => {
				close();
				if (!enabled || options.activeResource()?.toString() !== resourceKey ||
					options.context('rocketbrain.dbFiles.managedConsoleActive') !== true) return;
				void options.execute(command, resource).catch(options.error);
			});
			menu.append(button);
		};
		item('Explain Plan', 'rocketbrain.sql.explainVisual', true);
		item('Explain Analyse', 'rocketbrain.sql.measurePlan', false,
			'Unavailable for a dedicated console until reviewed query measurement supports its profile session.');
		root.append(menu);
		opener.setAttribute('aria-expanded', 'true');
		root.ownerDocument.addEventListener('pointerdown', outside, true);
		root.ownerDocument.addEventListener('keydown', escape, true);
		closeMenu = close;
		menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
	};
	const openTransactionMenu = async (opener: HTMLButtonElement): Promise<void> => {
		closeMenu?.();
		const resource = options.activeResource();
		const resourceKey = resource?.toString();
		const observed = await options.execute<{
			id: string; connectionEpoch: number; connectionId: number | string | null;
			autocommit: boolean; transactionIsolation: string;
			transactionIsolationSelection: 'database-default' | 'explicit' | 'unknown'; inTransaction: boolean;
			outcomeUnknown: boolean; needsReconnect: boolean;
		}>('rocketbrain.consoleToolbar.transactionState', resource);
		if (!observed || transactionButton !== opener || options.activeResource()?.toString() !== resourceKey ||
			options.context('rocketbrain.dbFiles.managedConsoleActive') !== true) return;
		const menu = element('div', 'rb-sql-console-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', 'Transaction settings');
		const bounds = opener.getBoundingClientRect();
		menu.style.left = `${Math.max(0, Math.min(bounds.left, (root.ownerDocument.defaultView?.innerWidth ?? 1440) - 188))}px`;
		menu.style.top = `${bounds.bottom}px`;
		const close = () => {
			menu.remove();
			opener.setAttribute('aria-expanded', 'false');
			root.ownerDocument.removeEventListener('pointerdown', outside, true);
			root.ownerDocument.removeEventListener('keydown', escape, true);
			if (closeMenu === close) closeMenu = undefined;
		};
		const outside = (event: Event) => { if (!menu.contains(event.target as Node) && event.target !== opener) close(); };
		const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close(); opener.focus(); } };
		const heading = (label: string, separated = false) => {
			const item = element('div', separated
				? 'rb-sql-console-heading rb-sql-console-heading-separated' : 'rb-sql-console-heading');
			item.textContent = label; menu.append(item);
		};
		const item = (label: string, checked: boolean, enabled: boolean, command: string, argument: object) => {
			const button = element<HTMLButtonElement>('button', 'rb-sql-console-menu-item');
			button.type = 'button'; button.textContent = label;
			button.setAttribute('role', 'menuitemradio');
			button.setAttribute('aria-checked', String(checked));
			if (label === 'Database Default') button.title = `Effective server isolation: ${observed.transactionIsolation}`;
			button.disabled = !enabled;
			button.addEventListener('click', () => {
				close();
				void options.execute(command, { resource, observed, ...argument }).then(refresh).catch(options.error);
			});
			menu.append(button);
		};
		const changeable = !observed.inTransaction && !observed.outcomeUnknown && !observed.needsReconnect;
		heading('Transaction Mode');
		item('Auto', observed.autocommit, changeable, 'rocketbrain.consoleToolbar.setAutocommit', { enabled: true });
		item('Manual', !observed.autocommit, changeable, 'rocketbrain.consoleToolbar.setAutocommit', { enabled: false });
		heading('Transaction Isolation', true);
		for (const [label, level] of [
			['Database Default', 'DATABASE DEFAULT'], ['Read Uncommitted', 'READ UNCOMMITTED'],
			['Read Committed', 'READ COMMITTED'], ['Repeatable Read', 'REPEATABLE READ'],
			['Serializable', 'SERIALIZABLE']
		] as const) {
			item(label, level === 'DATABASE DEFAULT'
				? observed.transactionIsolationSelection === 'database-default'
				: observed.transactionIsolationSelection === 'explicit' && observed.transactionIsolation === level, changeable,
				'rocketbrain.consoleToolbar.setIsolation', { level });
		}
		const description = element('div', 'rb-sql-console-description');
		description.textContent = observed.autocommit
			? 'Changes submitted to the database are auto-committed'
			: 'Changes remain pending until you commit or roll back';
		menu.append(description);
		root.append(menu);
		opener.setAttribute('aria-expanded', 'true');
		root.ownerDocument.addEventListener('pointerdown', outside, true);
		root.ownerDocument.addEventListener('keydown', escape, true);
		closeMenu = close;
		menu.querySelector<HTMLButtonElement>('button[aria-checked="true"]:not(:disabled)')?.focus();
	};
	const editorChange = options.onEditorChange(() => window.setTimeout(refresh, 0));
	let observer: MutationObserver | undefined;
	if (options.editorPart && typeof MutationObserver !== 'undefined') {
		observer = new MutationObserver(refresh);
		observer.observe(options.editorPart, { childList: true, subtree: true });
	}
	window.setTimeout(refresh, 0);
	return { refresh, dispose() { editorChange?.dispose(); observer?.disconnect(); discard(); } };
}
// END ROCKETBRAIN SQL CONSOLE TOOLBAR
