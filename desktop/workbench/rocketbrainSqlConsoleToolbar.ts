// BEGIN ROCKETBRAIN SQL CONSOLE TOOLBAR
/** endWithFocus of rocketbrainToolWindowLayouts.ts for the lists of the bar and of the caret. connectAskWindows hands it over: this file is read by itself too, so it has no imports. */
export const sqlToolbarLists: { endWithFocus?(popup: HTMLElement, ended: () => void, back: () => void, isOwn?: (place: Element) => boolean): void } = {};
interface SqlConsoleToolbarOptions {
	root: HTMLElement;
	window: Window;
	styles: string;
	openParametersWindow(bounds: { width: number; height: number }): Promise<{
		container: HTMLElement;
		window: Window;
		whenStylesHaveLoaded: Promise<void>;
		onBeforeUnload(listener: (event: { veto(reason: string): void }) => void): { dispose(): void };
		onUnload(listener: () => void): { dispose(): void };
		dispose(): void;
	}>;
	editorPart: HTMLElement | undefined;
	mode(): string;
	context(key: string): unknown;
	activeResource(): { scheme?: string; path?: string; query?: string; toString(): string } | undefined;
	// The row the toolbar stands in and the console it serves, or none once it is gone: the color of the console's data source.
	paint?(row: HTMLElement | undefined, resource: string | undefined): void;
	onUnread?(): void;
	globalExecute(): HTMLButtonElement | undefined;
	onEditorChange(listener: () => void): { dispose(): void } | undefined;
	execute<T = unknown>(command: string, ...args: unknown[]): Promise<T | undefined>;
	error(error: unknown): void;
	caretAnchor?(): { x: number; y: number; top: number } | undefined;
	highlight?(start: number, end: number): { dispose(): void } | undefined;
	preview?(keep: CaretChoiceRange[], gone: CaretChoiceRange[]): { dispose(): void } | undefined;
	focusEditor?(): void;
}

type CaretChoiceRange = [number, number];
interface SqlConsoleStatementRequest { statements?: { label?: unknown; start?: unknown; end?: unknown }[]; selected?: unknown }
interface CaretChoiceRequest { name?: string; isWide?: boolean; foot?: { label?: unknown; on?: boolean; off?: boolean }; choices?: { label?: unknown; keep?: CaretChoiceRange[]; gone?: CaretChoiceRange[]; sign?: unknown; key?: unknown; head?: unknown; line?: unknown }[] }
/** What a row of the popup at the caret can have besides its label: a sign in front, the key that takes the row at once, a head above it, and a line above that. */
interface CaretChoiceSign { sign?: string; key?: string; head?: string; line: boolean }

interface SqlConsoleParameterRow { key: string; name: string; context: string; displayValue: string }
interface SqlConsoleParameterReview { reviewId: string; rows: SqlConsoleParameterRow[] }
interface SqlConsoleSchemaState {
	id: string; connectionId: number; database: string; introspected: string;
	available: string[]; profileId: string; connectionEpoch: number;
}
type SqlConsoleParameterRequest = { toString(): string } | {
	resource: { toString(): string }; sql?: string; purpose?: 'execute'
};

export function createSqlConsoleToolbar(options: SqlConsoleToolbarOptions): {
	refresh(): void; introspect(): Promise<void>; isUnread(resource?: { toString(): string }): boolean; showParameters(request?: SqlConsoleParameterRequest): Promise<boolean>;
	chooseStatement(request?: SqlConsoleStatementRequest): Promise<number | undefined>;
	chooseUnwrap(request?: CaretChoiceRequest): Promise<number | undefined>;
	chooseRecentUsages(request?: CaretChoiceRequest): Promise<number | undefined>;
	showError(request?: { resource?: string; message?: string }): void; dispose(): void
} {
	const { root, window } = options;
	let toolbar: HTMLElement | undefined;
	let host: HTMLElement | undefined;
	let executeButton: HTMLButtonElement | undefined;
	let explainButton: HTMLButtonElement | undefined;
	let parametersButton: HTMLButtonElement | undefined;
	let transactionButton: HTMLButtonElement | undefined;
	let resultsButton: HTMLButtonElement | undefined;
	let commitButton: HTMLButtonElement | undefined;
	let rollbackButton: HTMLButtonElement | undefined;
	let cancelButton: HTMLButtonElement | undefined;
	let errorBar: HTMLElement | undefined;
	const consoleErrors = new Map<string, { message: string; isHeld: boolean; canSuppress: boolean }>();
	let resolveButton: HTMLButtonElement | undefined;
	let schemaButton: HTMLButtonElement | undefined;
	let sourceButton: HTMLButtonElement | undefined;
	// The console, or the file with a data source, whose schema nobody read. The editor shows its banner (rocketbrainEditorBanner.ts).
	let unread: string | undefined;
	// The consoles whose schema is being read: the banner of the next one is free all the same.
	const introspecting = new Set<string>();
	let ddlToolbar: HTMLElement | undefined;
	let ddlHost: HTMLElement | undefined;
	let ddlView: string | undefined;
	let fileToolbar: HTMLElement | undefined;
	let fileExecuteButton: HTMLButtonElement | undefined;
	let fileHost: HTMLElement | undefined;
	let notice: { node: HTMLElement; editor: HTMLElement; row: HTMLElement; bar: HTMLElement } | undefined;
	let fileDialectButton: HTMLButtonElement | undefined;
	let fileSourceButton: HTMLButtonElement | undefined;
	let fileModeButton: HTMLButtonElement | undefined;
	let fileMenu: { resource: string; mode: string; close(): void } | undefined;
	let closeMenu: (() => void) | undefined;
	let consoleOverflow: ReturnType<typeof overflowRow> | undefined;
	let fileOverflow: ReturnType<typeof overflowRow> | undefined;
	let closeParametersDialog: (() => void) | undefined;
	const element = <T extends HTMLElement>(tag: string, className: string): T => {
		const item = root.ownerDocument.createElement(tag) as T;
		item.className = className;
		return item;
	};
	const invoke = (id: string) => {
		void options.execute(id, options.activeResource()).catch(options.error);
	};
	// A list opened by a press takes the focus once the press is over: the editor group takes it back while the click goes up through it,
	// which left the File Resolve Mode list of the installed 0.418.0 without a row in focus (docs/desktop-04190-run-waits-for-indexing.md).
	const focusSoon = (item: HTMLElement | null | undefined) => { window.setTimeout(() => { if (item?.isConnected) item.focus(); }); };
	// Back to the action that opened a list. The bar may have been drawn anew since then, or hide the action behind ">".
	const backTo = (opener: HTMLElement) => () => { opener.focus(); if (root.ownerDocument.activeElement !== opener) options.focusEditor?.(); };
	// A bar too narrow for its left part hides the actions that do not fit behind ">" at the right end of that part. ">" opens the whole
	// left part in a row of its own, as DataGrip 2026.3 did above intent.sql (docs/desktop-04300-toolbar-overflow.md). The actions move into
	// that row while it is open, so their lists open under them. The row lies over the bar from its left edge on. It opens as soon as the mouse
	// is over ">" and closes when the mouse leaves it, on Escape or on a press outside it; an action in it leaves it open.
	// The right part keeps its width until the left part is gone.
	const overflowRow = (bar: HTMLElement): { layout(): void; close(): void; dispose(): void } => {
		const more = element<HTMLButtonElement>('button', 'rb-sql-console-action rb-sql-console-more');
		more.type = 'button'; more.title = 'More'; more.setAttribute('aria-label', 'More');
		more.setAttribute('aria-haspopup', 'true'); more.setAttribute('aria-expanded', 'false'); more.hidden = true;
		const symbol = element('span', 'codicon codicon-chevron-right'); symbol.setAttribute('aria-hidden', 'true'); more.append(symbol);
		bar.insertBefore(more, bar.querySelector(':scope > .rb-sql-console-spacer'));
		const hidden = 'rb-sql-console-overflowed', squeezed = 'rb-sql-console-squeezed';
		const left = () => { const items: HTMLElement[] = []; for (let item = bar.firstElementChild; item && item !== more; item = item.nextElementSibling) items.push(item as HTMLElement); return items; };
		const tight = () => bar.scrollWidth > bar.clientWidth + 1;
		let row: HTMLElement | undefined, moved: HTMLElement[] = [], leaving: number | undefined, rested = '';
		// A mouse that rests on ">" comes into it once more when the row over it is gone. Only one that has moved opens the row.
		const hasMoved = (event: PointerEvent): boolean => { const place = `${event.screenX} ${event.screenY}`, last = rested; rested = place; return place !== last; };
		const layout = () => {
			if (row) return;
			const items = left(), isHeld = root.ownerDocument.activeElement === more;
			for (const item of items) item.classList.remove(hidden);
			bar.classList.remove(squeezed); more.hidden = true;
			if (!tight()) return;
			more.hidden = false;
			for (let index = items.length - 1; index >= 0 && tight(); index--) items[index].classList.add(hidden);
			if (tight()) bar.classList.add(squeezed);
			// Hidden for the measuring it lost the focus, which it has after Escape in the row.
			if (isHeld) more.focus();
		};
		const close = () => {
			window.clearTimeout(leaving);
			if (!row) return;
			for (const item of moved) bar.insertBefore(item, more);
			moved = []; row.remove(); row = undefined; more.setAttribute('aria-expanded', 'false');
			root.ownerDocument.removeEventListener('pointerdown', outside, true);
			root.ownerDocument.removeEventListener('keydown', onKey, true);
			layout();
		};
		const outside = (event: Event) => { const target = event.target as Node; if (row && !row.contains(target) && !more.contains(target)) close(); };
		const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); more.focus(); } };
		const open = (byMouse: boolean) => {
			if (row) return;
			const opened = Date.now();
			row = element('div', 'rb-sql-console-toolbar rb-sql-console-overflow');
			for (const type of ['pointerenter', 'pointermove', 'pointerleave'] as const) row.addEventListener(type, hasMoved);
			row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', bar.getAttribute('aria-label') ?? 'Toolbar');
			moved = left();
			for (const item of moved) { item.classList.remove(hidden); row.append(item); }
			if (byMouse) {
				// The press that was meant for ">" does not reach the action that lies there now.
				row.addEventListener('click', event => { if (event.detail && Date.now() - opened < 350) { event.preventDefault(); event.stopPropagation(); } }, true);
				row.addEventListener('pointerenter', () => window.clearTimeout(leaving));
				// A list of one of its actions holds it open.
				row.addEventListener('pointerleave', () => { window.clearTimeout(leaving); leaving = window.setTimeout(() => { if (!root.querySelector('.rb-sql-console-menu')) close(); }, 250); });
			}
			const box = bar.getBoundingClientRect(), width = window.innerWidth;
			root.append(row);
			row.style.left = `${Math.round(Math.max(4, Math.min(box.left, width - row.getBoundingClientRect().width - 4)))}px`;
			row.style.top = `${Math.round(box.top)}px`;
			more.setAttribute('aria-expanded', 'true');
			// A list of one of its actions belongs to the row, and so does the editor, which has the focus while nothing in the row was pressed.
			sqlToolbarLists.endWithFocus?.(row, close, backTo(more), place => !!place.closest('.rb-sql-console-menu') || !!options.editorPart?.contains(place));
			root.ownerDocument.addEventListener('pointerdown', outside, true);
			root.ownerDocument.addEventListener('keydown', onKey, true);
		};
		more.addEventListener('pointerenter', event => { if (hasMoved(event) && event.pointerType === 'mouse') open(true); });
		more.addEventListener('pointerleave', hasMoved);
		more.addEventListener('click', event => { open(false); if (!event.detail) row?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(); });
		const Observer = (window as Window & Partial<typeof globalThis>).ResizeObserver, watch = Observer ? new Observer(() => layout()) : undefined;
		watch?.observe(bar);
		return { layout, close, dispose() { close(); watch?.disconnect(); more.remove(); } };
	};
	// Both IDEs show this bar above a query console. DataGrip shows it above a project SQL file with a data source too, with that data
	// source on a button at the right end, as DataGrip 2026.3 showed it above intent.sql (docs/desktop-04150-attached-file-toolbar.md).
	const attachedSource = (): string | undefined => {
		const name = options.context('rocketbrain.sqlToolbarDataSource');
		return options.mode() === 'database' && typeof name === 'string' && name ? name : undefined;
	};
	const managedActive = () => options.context('rocketbrain.dbFiles.managedConsoleActive') === true ||
		['Playground', 'Script'].includes(String(options.context('rocketbrain.sqlToolbarResolveMode'))) || attachedSource() !== undefined;
	const managedDdlActive = () => {
		const resource = options.activeResource();
		return options.mode() === 'database' && (resource?.scheme === 'rocketbrain-object-source' || resource?.scheme === 'rocketbrain-object-edit') &&
			resource.query?.startsWith('rbDdlProfile=') &&
			/^\/Database\/[^/]+\/[^/]+\/(?:tables|views|triggers|routines|sequences|types|synonyms|constants|packages|rules|users)\/[^/]+$/.test(resource.path ?? '');
	};
	// The extension names the open SQL files of the project that have no data source, by the path of their URI in lower case, with
	// the name of their dialect (src/db/sql-dialects-vscode.js).
	const fileDialect = (): string | undefined => {
		const resource = options.activeResource(), files = options.context('rocketbrain.db.sqlFileToolbar');
		if (options.mode() !== 'database' || resource?.scheme !== 'file' || !files || typeof files !== 'object') return undefined;
		const name = (files as Record<string, unknown>)[String(resource.path ?? '').toLowerCase()];
		return typeof name === 'string' && name ? name : undefined;
	};
	const activeBreadcrumbRow = (): HTMLElement | undefined => {
		const activeGroup = root.querySelector<HTMLElement>('.part.editor .editor-group-container.active') ??
			options.editorPart?.querySelector<HTMLElement>('.editor-group-container.active');
		const activeRow = activeGroup?.querySelector<HTMLElement>('.breadcrumbs-below-tabs');
		if (activeRow) return activeRow;
		// A single editor group remains the destination even while focus is in a tool window.
		const rows = options.editorPart?.querySelectorAll<HTMLElement>('.editor-group-container .breadcrumbs-below-tabs');
		return rows?.length === 1 ? rows[0] : undefined;
	};
	const discard = () => {
		closeMenu?.();
		closeParametersDialog?.();
		restoreRow();
		consoleOverflow?.dispose(); consoleOverflow = undefined;
		toolbar?.remove();
		errorBar?.remove(); errorBar = undefined;
		host?.classList.remove('rb-sql-console-host');
		if (host) options.paint?.(undefined, undefined);
		toolbar = host = undefined;
		executeButton = explainButton = parametersButton = transactionButton = commitButton = rollbackButton = resultsButton = cancelButton =
			resolveButton = schemaButton = sourceButton = undefined;
	};
	// An SQL editor has two places above its text: the existing header row and, when the dialect
	// is missing or the schema was not read, the space setEditorInset has reserved. Keep the notification
	// first. Both controls keep their listeners and the editor continues to own the notification's lifetime.
	const restoreRow = () => {
		if (!notice) return;
		const { node, editor, row, bar } = notice;
		notice = undefined;
		if (node.parentElement === row) editor.prepend(node);
		row.prepend(bar);
	};
	const orderRow = (row: HTMLElement, bar: HTMLElement) => {
		const group = row.closest?.('.editor-group-container');
		const top = group && !row.classList.contains('rb-breadcrumbs-bottom');
		if (notice) {
			const { node, editor } = notice;
			if (top && notice.row === row && notice.bar === bar && node.parentElement === row && bar.parentElement === editor && editor.classList.contains('rb-editor-inset-top') &&
				editor.closest('.editor-group-container') === group && editor.getClientRects().length) return;
			restoreRow();
		}
		if (!group || !top || !row.getClientRects().length) return;
		const notices = group.querySelectorAll<HTMLElement>('.rb-editor-inset-top > .rb-editor-banner:is([data-state="dialect"], [data-state="schema"])');
		const node = Array.from(notices).find(item => item.closest('.editor-group-container') === group && item.getClientRects().length);
		const editor = node?.parentElement;
		if (!node || !editor || !editor.getClientRects().length) return;
		notice = { node, editor, row, bar };
		node.replaceWith(bar);
		row.prepend(node);
	};
	const discardFile = () => {
		fileMenu?.close();
		restoreRow();
		fileOverflow?.dispose(); fileOverflow = undefined;
		fileToolbar?.remove();
		fileHost?.classList.remove('rb-sql-console-host');
		fileToolbar = fileHost = fileDialectButton = fileSourceButton = fileExecuteButton = fileModeButton = undefined;
	};
	const fileMode = () => {
		const files = options.context('rocketbrain.db.sqlFilePlaygrounds');
		return Array.isArray(files) && files.includes(options.activeResource()?.path?.toLowerCase()) ? 'Playground' : 'Script';
	};
	// A project SQL file without a data source in DataGrip mode: Execute, the execution settings, Script and the assistant on the left,
	// its dialect and "<data source>" on the right, as DataGrip 2026.3 showed them above cte.sql and notes.sql
	// (docs/desktop-04140-sql-file-toolbar.md). Execute asks for a data source under the caret and runs on the chosen one
	// (docs/desktop-04160-execute-asks-data-source.md). File Resolve Mode shares the console's list but keeps a choice per file.
	const drawFile = (row: HTMLElement, dialect: string) => {
		if (!fileToolbar) {
			const bar = element('div', 'rb-sql-console-toolbar rb-sql-file-toolbar');
			bar.setAttribute('role', 'toolbar');
			bar.setAttribute('aria-label', 'SQL File');
			const action = (label: string, icon: string | undefined, run?: (button: HTMLButtonElement) => void, text?: string): HTMLButtonElement => {
				const button = element<HTMLButtonElement>('button', `rb-sql-console-action${text === undefined ? '' : ' rb-sql-file-choice'}`);
				button.type = 'button';
				button.title = label;
				button.setAttribute('aria-label', label);
				const part = (className: string, words?: string) => {
					const node = element('span', className);
					if (words === undefined) node.setAttribute('aria-hidden', 'true'); else node.textContent = words;
					button.append(node);
				};
				if (icon) part(`codicon codicon-${icon}`);
				if (text !== undefined) { part('rb-sql-file-label', text); part('codicon codicon-chevron-down rb-sql-file-more'); }
				if (run) button.addEventListener('click', () => run(button)); else button.disabled = true;
				bar.append(button);
				return button;
			};
			const separator = () => bar.append(element('span', 'rb-sql-console-separator'));
			// The list of each button opens under it, at its left edge, as the original lists did.
			const open = (command: string) => (button: HTMLButtonElement) => {
				const resource = options.activeResource();
				if (!resource || button.disabled) return;
				const box = button.getBoundingClientRect();
				button.setAttribute('aria-expanded', 'true');
				void options.execute(command, { resource: resource.toString(), at: { x: Math.round(box.left), y: Math.round(box.bottom) } })
					.catch(options.error).finally(() => button.setAttribute('aria-expanded', 'false'));
			};
			fileExecuteButton = action('Execute Ctrl+Enter', 'play', button => {
				const resource = options.activeResource();
				if (!resource || button.disabled) return;
				void options.execute('rocketbrain.db.sqlFileToolbar.execute', { resource: resource.toString() }).catch(options.error);
			});
			fileExecuteButton.setAttribute('aria-keyshortcuts', 'Control+Enter');
			separator();
			action('Query Execution Settings', 'gear', () => {
				void options.execute('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }).catch(options.error);
			});
			separator();
			fileModeButton = action('Script', undefined, button => openResolveMenu(button), 'Script');
			fileModeButton.setAttribute('aria-haspopup', 'menu'); fileModeButton.setAttribute('aria-expanded', 'false');
			action('Write, Explain, or Improve SQL with AI (Double Ctrl)', 'sparkle');
			bar.append(element('span', 'rb-sql-console-spacer'));
			fileDialectButton = action(dialect, undefined, open('rocketbrain.db.sqlFileToolbar.dialect'), dialect);
			fileSourceButton = action('<data source>', 'database', open('rocketbrain.db.sqlFileToolbar.dataSource'), '<data source>');
			for (const button of [fileDialectButton, fileSourceButton]) { button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false'); }
			row.classList.add('rb-sql-console-host');
			row.prepend(bar);
			fileToolbar = bar;
			fileHost = row;
			fileOverflow = overflowRow(bar);
		}
		const dialectButton = fileDialectButton!, label = dialectButton.querySelector<HTMLElement>('.rb-sql-file-label')!;
		if (label.textContent !== dialect) { label.textContent = dialect; dialectButton.title = dialect; dialectButton.setAttribute('aria-label', dialect); }
		dialectButton.disabled = fileSourceButton!.disabled = fileExecuteButton!.disabled = options.context('isWorkspaceTrusted') !== true;
		const mode = fileMode(), button = fileModeButton!;
		button.disabled = dialectButton.disabled;
		if (fileMenu && (button.disabled || fileMenu.resource !== options.activeResource()?.toString() || fileMenu.mode !== mode)) fileMenu.close();
		if (button.title !== mode) {
			button.title = mode; button.setAttribute('aria-label', mode);
			button.querySelector<HTMLElement>('.rb-sql-file-label')!.textContent = mode;
		}
		orderRow(row, fileToolbar);
		fileOverflow?.layout();
	};
	/** The answer of the server to a statement it refused, in a bar under the editor, until it is closed or the text changes. */
	const drawError = (row: HTMLElement) => {
		const key = options.activeResource()?.toString(), { message, isHeld, canSuppress } = (key === undefined ? undefined : consoleErrors.get(key)) ?? { message: undefined, isHeld: false, canSuppress: false };
		const editor = row.closest<HTMLElement>('.editor-group-container')?.querySelector<HTMLElement>(':scope > .editor-container') ?? undefined;
		if (!message || !editor) { errorBar?.remove(); errorBar = undefined; return; }
		if (errorBar?.parentElement === editor && errorBar.dataset.message === message) return;
		errorBar?.remove();
		const bar = element('div', `rb-sql-console-error${isHeld ? ' held' : ''}`);
		bar.setAttribute('role', 'alert'); bar.dataset.message = message;
		const text = element('span', 'rb-sql-console-error-text'); text.textContent = message; text.title = message;
		const copy = element<HTMLButtonElement>('button', 'rb-sql-console-error-copy');
		copy.type = 'button'; copy.textContent = 'Copy';
		copy.addEventListener('click', () => void options.execute('rocketbrain.desktop.copyConsoleError', message).catch(options.error));
		const close = element<HTMLButtonElement>('button', 'rb-sql-console-error-close codicon codicon-close');
		close.type = 'button'; close.title = 'Close'; close.setAttribute('aria-label', 'Close');
		close.addEventListener('click', () => { consoleErrors.delete(key!); drawError(row); options.focusEditor?.(); });
		bar.append(text);
		// A statement that was not sent: the data source is read-only, or the statement changes every row. The bar goes when it runs.
		if (isHeld) {
			for (const suppress of canSuppress ? [false, true] : [false]) {
				const execute = element<HTMLButtonElement>('button', 'rb-sql-console-error-copy');
				execute.type = 'button'; execute.textContent = suppress ? 'Execute and Suppress' : 'Execute';
				execute.addEventListener('click', () => { options.focusEditor?.(); void options.execute('rocketbrain.sql.executeHeldStatement', { resource: key, ...(suppress && { suppress }) }).catch(options.error); });
				bar.append(execute);
			}
		}
		bar.append(copy, close); editor.append(bar); errorBar = bar;
	};
	const showError = (request?: { resource?: string; message?: string; isHeld?: boolean; canSuppress?: boolean }) => {
		if (typeof request?.resource !== 'string') return;
		if (typeof request.message === 'string' && request.message) consoleErrors.set(request.resource, { message: request.message.slice(0, 4000), isHeld: request.isHeld === true, canSuppress: request.canSuppress === true });
		else consoleErrors.delete(request.resource);
		if (host) drawError(host);
	};
	const readSchema = (isConsole: boolean) => {
		const schema = options.context('rocketbrain.sqlToolbarSchema'), introspected = options.context('rocketbrain.sqlToolbarIntrospectedSchema');
		const next = isConsole && typeof introspected === 'string' && typeof schema === 'string' && schema !== introspected ? options.activeResource()?.toString() : undefined;
		if (next === unread) return;
		unread = next; options.onUnread?.();
	};
	const refresh = () => {
		const ddlRow = managedDdlActive() ? activeBreadcrumbRow() : undefined;
		const definition = options.activeResource(), folder = /\/(views|triggers|routines|sequences|types|synonyms|constants|packages|rules|users)\/[^/]+$/.exec(definition?.path ?? '')?.[1];
		// PostgreSQL keeps no text of a trigger, a sequence or a type, and the others none of a synonym or a constant, and so there is nothing to submit. The triggers of the other engines have one.
		const view = folder === 'views' || folder === 'routines' || folder === 'triggers' && definition?.scheme === 'rocketbrain-object-edit', hasRows = folder === undefined || view, kind = folder && `${folder}${view}`;
		if (ddlHost !== ddlRow || ddlView !== kind) {
			ddlView = kind;
			ddlToolbar?.remove(); ddlHost?.classList.remove('rb-ddl-source-host');
			ddlToolbar = ddlHost = undefined;
		}
		if (ddlRow && !ddlToolbar) {
			ddlToolbar = element('div', 'rb-ddl-source-toolbar');
			ddlToolbar.setAttribute('role', 'toolbar');
			ddlToolbar.setAttribute('aria-label', 'Database Object Definition');
			for (const [label, icon, command] of [
				...view ? [['Submit', 'arrow-up', 'rocketbrain.db.submitObjectSource']] as const : [],
				['Refresh', 'refresh', 'rocketbrain.db.refreshObjectSource'],
				...view ? [['Roll back', 'discard', 'rocketbrain.db.rollbackObjectSource'], ['Compare', 'diff', 'rocketbrain.db.compareObjectSource']] as const : [],
				...!hasRows ? [] : [['Edit Data', 'table', 'rocketbrain.db.openDdlTableData']] as const,
			] as const) {
				const button = element<HTMLButtonElement>('button', 'rb-ddl-source-action');
				button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
				const symbol = element('span', `codicon codicon-${icon}`);
				symbol.setAttribute('aria-hidden', 'true'); button.append(symbol);
				if (label !== 'Refresh' && label !== 'Edit Data') button.dataset.needsChange = '';
				button.addEventListener('click', () => invoke(command));
				ddlToolbar.append(button);
			}
			ddlRow.classList.add('rb-ddl-source-host'); ddlRow.prepend(ddlToolbar); ddlHost = ddlRow;
		}
		const changed = options.activeResource()?.scheme === 'rocketbrain-object-edit' && options.context('rocketbrain.db.objectChanged') === true;
		// Show Query Console Toolbar of Database Explorer: off, consoles and SQL files have no toolbar. That of a definition stays.
		const isHidden = options.context('rocketbrain.database.showsConsoleToolbar') === false;
		for (const child of ddlToolbar?.children ?? []) (child as HTMLButtonElement).disabled =
			((child as HTMLElement).dataset.needsChange !== undefined && !changed) || options.context('isWorkspaceTrusted') !== true;
		const row = ddlRow || isHidden ? undefined : managedActive() ? activeBreadcrumbRow() : undefined;
		const fileName = ddlRow || row || isHidden ? undefined : fileDialect();
		const fileRow = fileName === undefined ? undefined : activeBreadcrumbRow();
		const globalExecute = options.globalExecute();
		if (globalExecute) globalExecute.hidden = Boolean(row || ddlRow || fileRow);
		if (fileHost !== fileRow) discardFile();
		if (host !== row) discard();
		if (fileRow) drawFile(fileRow, fileName!);
		readSchema(Boolean(row));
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
			const separator = () => toolbar!.append(element('span', 'rb-sql-console-separator'));
			executeButton = action('Execute Ctrl+Enter', 'play', () => invoke('rocketbrain.runQuery'));
			executeButton.setAttribute('aria-keyshortcuts', 'Control+Enter');
			explainButton = action('Explain', 'graph', () => openExplainMenu(explainButton!));
			explainButton.setAttribute('aria-haspopup', 'menu');
			separator();
			const history = action('Browse Query History Ctrl+Alt+E', 'history', () => invoke('rocketbrain.sql.queryHistory'));
			history.setAttribute('aria-keyshortcuts', 'Control+Alt+E');
			parametersButton = action('View Parameters', 'symbol-parameter', () => {
				void showParameters().catch(options.error);
			});
			action('Query Execution Settings', 'gear', () => {
				void options.execute('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }).catch(options.error);
			});
			separator();
			resultsButton = action('In-Editor Results', 'layout-panel', () => {
				invoke(options.context('rocketbrain.sqlInEditorResults') === true
					? 'rocketbrain.results.disableInEditorForFile' : 'rocketbrain.results.enableInEditorForFile');
			});
			separator();
			transactionButton = action('Tx: Auto', 'chevron-down', () => void openTransactionMenu(transactionButton!));
			transactionButton.setAttribute('aria-haspopup', 'menu');
			const modeLabel = element('span', 'rb-sql-console-mode-label');
			modeLabel.textContent = 'Tx: Auto';
			transactionButton.append(modeLabel);
			commitButton = action('Commit Ctrl+Alt+Shift+Enter', 'check', () => invoke('rocketbrain.commit'));
			commitButton.classList.add('rb-sql-console-commit');
			rollbackButton = action('Roll back', 'discard', () => invoke('rocketbrain.rollback'));
			rollbackButton.classList.add('rb-sql-console-rollback');
			separator();
			cancelButton = action('Cancel Running Statements Ctrl+F2', 'debug-stop', () => invoke('rocketbrain.cancelQuery'));
			cancelButton.setAttribute('aria-keyshortcuts', 'Control+F2');
			separator();
			resolveButton = action('Playground', 'chevron-down', () => openResolveMenu(resolveButton!));
			resolveButton.classList.add('rb-sql-console-resolve');
			resolveButton.setAttribute('aria-haspopup', 'menu');
			const resolveLabel = element('span', 'rb-sql-console-resolve-label');
			resolveLabel.textContent = 'Playground'; resolveButton.append(resolveLabel);
			const ai = action('Write, Explain, or Improve SQL with AI (Double Ctrl)', 'sparkle', () => {});
			ai.disabled = true;
			toolbar.append(element('span', 'rb-sql-console-spacer'));
			schemaButton = action('<schema>', 'database', () => { void openSchemaMenu(schemaButton!).catch(options.error); });
			schemaButton.classList.add('rb-sql-console-schema');
			schemaButton.setAttribute('aria-haspopup', 'menu');
			const schemaLabel = element('span', 'rb-sql-console-schema-label');
			schemaLabel.textContent = '<schema>'; schemaButton.append(schemaLabel);
			// Its list opens under it at its left edge, as the original list did above intent.sql.
			sourceButton = action('<data source>', 'database', () => {
				const resource = options.activeResource(), button = sourceButton!;
				if (!resource || button.disabled) return;
				const box = button.getBoundingClientRect();
				button.setAttribute('aria-expanded', 'true');
				void options.execute('rocketbrain.db.sqlFileToolbar.dataSource', { resource: resource.toString(), at: { x: Math.round(box.left), y: Math.round(box.bottom) } })
					.catch(options.error).finally(() => button.setAttribute('aria-expanded', 'false'));
			});
			sourceButton.classList.add('rb-sql-console-schema', 'rb-sql-console-source');
			sourceButton.setAttribute('aria-haspopup', 'listbox'); sourceButton.setAttribute('aria-expanded', 'false');
			const sourceLabel = element('span', 'rb-sql-console-schema-label');
			sourceLabel.textContent = '<data source>'; sourceButton.append(sourceLabel);
			row.classList.add('rb-sql-console-host');
			row.prepend(toolbar);
			host = row;
			consoleOverflow = overflowRow(toolbar);
		}
		const ready = options.context('rocketbrain.sqlToolbarRunnable') === true;
		const auto = options.context('rocketbrain.sqlToolbarAutocommit') === true;
		executeButton!.disabled = !ready;
		explainButton!.hidden = options.context('rocketbrain.sqlToolbarExplainHidden') === true;
		if (options.context('rocketbrain.sqlToolbarAnalysable') === false) explainButton!.removeAttribute('aria-haspopup'); else explainButton!.setAttribute('aria-haspopup', 'menu');
		explainButton!.disabled = !ready || options.context('isWorkspaceTrusted') !== true ||
			options.context('rocketbrain.sqlToolbarExplainable') === false;
		parametersButton!.disabled = !ready || options.context('isWorkspaceTrusted') !== true;
		// The mode changes only between transactions. Commit and Roll back stand beside it in Manual mode.
		const pending = options.context('rocketbrain.sqlToolbarPendingTransaction') === true;
		transactionButton!.disabled = !ready || pending;
		for (const button of [commitButton!, rollbackButton!]) { button.hidden = auto; button.disabled = !pending; }
		drawError(row);
		orderRow(row, toolbar);
		options.paint?.(toolbar.parentElement ?? row, options.activeResource()?.toString());
		const transactionLabel = auto ? 'Tx: Auto' : 'Tx: Manual';
		transactionButton!.title = transactionLabel;
		transactionButton!.setAttribute('aria-label', transactionLabel);
		if (transactionButton!.lastElementChild!.textContent !== transactionLabel)
			transactionButton!.lastElementChild!.textContent = transactionLabel;
		cancelButton!.disabled = options.context('rocketbrain.sqlToolbarCanCancel') !== true;
		const storedResolve = options.context('rocketbrain.sqlToolbarResolveMode');
		const resolveLabel = storedResolve === 'Script' ? 'Script' : 'Playground';
		// Script resolution is a console's; a file with a data source shows Playground, which is how its statements resolve here.
		const source = attachedSource();
		resolveButton!.disabled = source !== undefined && storedResolve === undefined;
		resolveButton!.title = resolveLabel;
		resolveButton!.setAttribute('aria-label', resolveLabel);
		if (resolveButton!.lastElementChild!.textContent !== resolveLabel)
			resolveButton!.lastElementChild!.textContent = resolveLabel;
		const currentSchema = options.context('rocketbrain.sqlToolbarSchema');
		const schemaLabel = typeof currentSchema === 'string' && currentSchema ? currentSchema : '<schema>';
		schemaButton!.title = schemaLabel;
		schemaButton!.setAttribute('aria-label', schemaLabel);
		if (schemaButton!.lastElementChild!.textContent !== schemaLabel)
			schemaButton!.lastElementChild!.textContent = schemaLabel;
		schemaButton!.disabled = !ready || options.context('isWorkspaceTrusted') !== true;
		sourceButton!.hidden = source === undefined;
		sourceButton!.disabled = options.context('isWorkspaceTrusted') !== true;
		const sourceLabel = source ?? '<data source>';
		if (sourceButton!.lastElementChild!.textContent !== sourceLabel) {
			sourceButton!.lastElementChild!.textContent = sourceLabel; sourceButton!.title = sourceLabel; sourceButton!.setAttribute('aria-label', sourceLabel);
		}
		consoleOverflow?.layout();
		for (const button of row.closest?.('.editor-group-container')?.querySelectorAll<HTMLButtonElement>('.rb-editor-banner[data-state="schema"] > button') ?? [])
			button.disabled = introspecting.has(options.activeResource()?.toString() ?? '');
		resultsButton!.setAttribute('aria-pressed', String(options.context('rocketbrain.sqlInEditorResults') === true));
	};
	/** Reads the schema the console stands in, and shows it in Database Explorer from then on. The banner goes once it was read. */
	const introspect = async (): Promise<void> => {
		const resource = options.activeResource(), key = resource?.toString();
		if (!key || introspecting.has(key)) return;
		introspecting.add(key); refresh();
		try {
			const observed = await options.execute<SqlConsoleSchemaState>('rocketbrain.consoleToolbar.schemaState', resource);
			if (observed) await options.execute('rocketbrain.schemaCatalog.introspectSchema', { profileId: observed.profileId, schema: observed.database });
		} catch (error) { options.error(error); } finally { introspecting.delete(key); refresh(); }
	};
	const positionMenu = (opener: HTMLButtonElement, menu: HTMLElement, width = 180, right = false) => {
		const bounds = opener.getBoundingClientRect();
		const viewWidth = root.ownerDocument.defaultView?.innerWidth ?? 1440;
		menu.style.left = `${Math.max(0, Math.min(right ? bounds.right - width : bounds.left, viewWidth - width))}px`;
		menu.style.top = `${bounds.bottom}px`;
	};
	const openResolveMenu = (opener: HTMLButtonElement): void => {
		closeMenu?.();
		const resourceKey = options.activeResource()?.toString();
		if (!resourceKey || opener.disabled) return;
		const file = opener === fileModeButton;
		const current = file ? fileMode() : options.context('rocketbrain.sqlToolbarResolveMode') === 'Script' ? 'Script' : 'Playground';
		const menu = element('div', 'rb-sql-console-menu rb-sql-console-resolve-menu');
		menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'File Resolve Mode');
		positionMenu(opener, menu);
		const close = () => {
			menu.remove(); opener.setAttribute('aria-expanded', 'false');
			if (fileMenu?.close === close) { fileMenu = undefined; fileOverflow?.close(); }
			root.ownerDocument.removeEventListener('pointerdown', outside, true);
			root.ownerDocument.removeEventListener('keydown', onKey, true);
			if (closeMenu === close) closeMenu = undefined;
		};
		const outside = (event: Event) => { if (!menu.contains(event.target as Node) && event.target !== opener) close(); };
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') { event.preventDefault(); close(); if (file && options.focusEditor) options.focusEditor(); else opener.focus(); }
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const focused = items.indexOf(root.ownerDocument.activeElement as HTMLButtonElement);
				items[(focused + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
			}
		};
		const heading = element('div', 'rb-sql-console-heading'); heading.textContent = 'File Resolve Mode'; menu.append(heading);
		const items: HTMLButtonElement[] = [];
		// The line under the rows tells what the row in focus means, as DataGrip 2026.3 changed it with the row.
		const description = element('div', 'rb-sql-console-description');
		const meaning = { Script: 'Each statement may use what the ones above it made', Playground: 'Each statement is read on its own' } as const;
		for (const mode of ['Script', 'Playground'] as const) {
			const button = element<HTMLButtonElement>('button', 'rb-sql-console-menu-item');
			button.type = 'button'; button.textContent = mode; button.setAttribute('role', 'menuitemradio');
			button.setAttribute('aria-checked', String(current === mode));
			button.addEventListener('click', () => {
				if (file && (fileMenu?.close !== close || fileMode() !== current || opener.disabled)) return;
				close();
				if (options.activeResource()?.toString() !== resourceKey) return;
				if (file) {
					options.focusEditor?.();
					void options.execute('rocketbrain.db.sqlFileToolbar.setResolveMode',
						{ resource: resourceKey, mode, expectedMode: current }).then(refresh).catch(options.error);
					return;
				}
				void options.execute('rocketbrain.consoleToolbar.setResolveMode',
					{ resource: options.activeResource(), mode, expectedMode: current }).then(refresh).catch(options.error);
			});
			button.addEventListener('focus', () => { description.textContent = meaning[mode]; });
			items.push(button); menu.append(button);
		}
		description.textContent = meaning.Script;
		menu.append(description);
		root.append(menu); opener.setAttribute('aria-expanded', 'true');
		sqlToolbarLists.endWithFocus?.(menu, close, backTo(opener));
		root.ownerDocument.addEventListener('pointerdown', outside, true);
		root.ownerDocument.addEventListener('keydown', onKey, true);
		if (file) fileMenu = { resource: resourceKey, mode: current, close };
		closeMenu = close; focusSoon(items[0]);
	};
	const openSchemaMenu = async (opener: HTMLButtonElement): Promise<void> => {
		closeMenu?.();
		const resource = options.activeResource(), resourceKey = resource?.toString();
		if (!resourceKey || opener.disabled) return;
		const observed = await options.execute<SqlConsoleSchemaState>('rocketbrain.consoleToolbar.schemaState', resource);
		const read = new Set(observed && await options.execute<string[]>('rocketbrain.schemaCatalog.introspectedSchemas', { profileId: observed.profileId }));
		if (!observed || schemaButton !== opener || options.activeResource()?.toString() !== resourceKey ||
			!managedActive()) return;
		const menu = element('div', 'rb-sql-console-menu rb-sql-console-schema-menu');
		menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Current schema');
		positionMenu(opener, menu, 188, true);
		const close = () => {
			menu.remove(); opener.setAttribute('aria-expanded', 'false');
			root.ownerDocument.removeEventListener('pointerdown', outside, true);
			root.ownerDocument.removeEventListener('keydown', onKey, true);
			if (closeMenu === close) closeMenu = undefined;
		};
		const outside = (event: Event) => { if (!menu.contains(event.target as Node) && event.target !== opener) close(); };
		const entries: HTMLButtonElement[] = [];
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') { event.preventDefault(); close(); opener.focus(); }
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const focused = entries.indexOf(root.ownerDocument.activeElement as HTMLButtonElement);
				entries[(focused + (event.key === 'ArrowDown' ? 1 : entries.length - 1)) % entries.length]?.focus();
			}
		};
		const option = (schema: string) => {
			const button = element<HTMLButtonElement>('button', 'rb-sql-console-menu-item');
			button.type = 'button'; button.textContent = schema; button.setAttribute('role', 'menuitemradio');
			button.setAttribute('aria-checked', String(observed.database === schema));
			button.addEventListener('click', () => {
				close();
				if (options.activeResource()?.toString() !== resourceKey) return;
				void options.execute('rocketbrain.consoleToolbar.setSchema',
					{ resource, observed, schema }).then(refresh).catch(options.error);
			});
			entries.push(button); menu.append(button);
		};
		option(observed.introspected);
		const others = observed.available.filter(schema => schema !== observed.introspected && !read.has(schema));
		for (const schema of observed.available) if (schema !== observed.introspected && read.has(schema)) option(schema);
		if (others.length) {
			const heading = element('div', 'rb-sql-console-heading rb-sql-console-heading-separated');
			heading.textContent = 'Non-Introspected'; menu.append(heading);
			for (const schema of others) option(schema);
		}
		root.append(menu); opener.setAttribute('aria-expanded', 'true');
		sqlToolbarLists.endWithFocus?.(menu, close, backTo(opener));
		root.ownerDocument.addEventListener('pointerdown', outside, true);
		root.ownerDocument.addEventListener('keydown', onKey, true);
		closeMenu = close; entries[0]?.focus();
	};
	const showParameters = async (request?: SqlConsoleParameterRequest): Promise<boolean> => {
		if (closeParametersDialog || !managedActive() ||
			options.context('isWorkspaceTrusted') !== true) return false;
		closeMenu?.();
		const resource = request && 'resource' in request ? request.resource : request ?? options.activeResource();
		const executeOnConfirm = Boolean(request && 'purpose' in request && request.purpose === 'execute');
		const resourceKey = resource?.toString();
		if (!resourceKey) return false;
		const review = await options.execute<SqlConsoleParameterReview | null>('rocketbrain.sql.inspectParameters', request ?? resource);
		if (!review?.reviewId || !review.rows.length) return false;
		if (options.activeResource()?.toString() !== resourceKey || !managedActive()) {
			await options.execute('rocketbrain.sql.cancelParameters', { reviewId: review.reviewId });
			return false;
		}
		const previous = root.ownerDocument.activeElement as HTMLElement | null;
		let cancelledWhileOpening = false;
		let reviewCancelled = false;
		const cancelReview = async () => {
			if (reviewCancelled) return;
			reviewCancelled = true;
			try { await options.execute('rocketbrain.sql.cancelParameters', { reviewId: review.reviewId }); }
			catch (error) { options.error(error); }
		};
		const cancelOpening = () => { cancelledWhileOpening = true; void cancelReview(); };
		closeParametersDialog = cancelOpening;
		let auxiliary: Awaited<ReturnType<typeof options.openParametersWindow>>;
		try {
			const availableHeight = window.screen?.availHeight ?? window.innerHeight;
			auxiliary = await options.openParametersWindow({ width: 440,
				height: Math.min(Math.max(134, 107 + review.rows.length * 27), 520, Math.max(134, availableHeight - 32)) });
		} catch (error) {
			if (closeParametersDialog === cancelOpening) closeParametersDialog = undefined;
			await cancelReview();
			throw error;
		}
		if (cancelledWhileOpening || options.activeResource()?.toString() !== resourceKey || !managedActive()) {
			auxiliary.dispose();
			if (closeParametersDialog === cancelOpening) closeParametersDialog = undefined;
			await cancelReview();
			return false;
		}
		const previousInert = root.inert;
		const blocker = element('div', 'rb-sql-parameters-main-blocker');
		blocker.setAttribute('aria-hidden', 'true');
		root.append(blocker);
		root.inert = true;
		auxiliary.container.classList.add('monaco-workbench', 'rb-workbench', 'rb-sql-parameters-window');
		const style = element('style', 'rb-workbench-style');
		style.textContent = options.styles;
		auxiliary.container.append(style);
		const backdrop = element('div', 'rb-sql-parameters-backdrop');
		const dialog = element('div', 'rb-sql-parameters-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Parameters');
		dialog.tabIndex = -1;
		const header = element('div', 'rb-sql-parameters-header');
		const title = element('span', 'rb-sql-parameters-title');
		title.textContent = 'Parameters';
		const close = element<HTMLButtonElement>('button', 'rb-sql-parameters-close');
		close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close Parameters');
		header.append(title, close);
		const list = element('div', 'rb-sql-parameters-list');
		const changes = new Map<string, string | null>();
		let activeEdit: { key: string; original: string | null; input: HTMLInputElement; cell: HTMLElement; isTyped?: boolean } | undefined;
		const stopEdit = (save: boolean) => {
			if (!activeEdit) return;
			const { key, original, input, cell, isTyped } = activeEdit;
			activeEdit = undefined;
			// A field without a value that was only passed keeps none.
			const isKept = save && (original !== null || !!isTyped || input.value !== ''), value = isKept ? input.value : original;
			if (isKept) changes.set(key, value);
			cell.textContent = value === null ? '<null>' : value;
			cell.focus(); syncOk();
		};
		// Execute waits until every parameter has a value.
		const valueOf = (row: SqlConsoleParameterRow) => activeEdit?.key === row.key ? activeEdit.input.value
			: changes.has(row.key) ? changes.get(row.key) : row.displayValue === '<null>' ? null : row.displayValue;
		const syncOk = () => { ok.disabled = executeOnConfirm && review.rows.some(row => !valueOf(row)); };
		const ok = element<HTMLButtonElement>('button', 'rb-sql-parameters-ok');
		let editFirst: (() => void) | undefined;
		const edits: (() => void)[] = [];
		for (const row of review.rows) {
			const line = element('div', 'rb-sql-parameters-row');
			const name = element('span', 'rb-sql-parameters-name'); name.textContent = row.name;
			const kind = element('span', 'rb-sql-parameters-kind'); kind.textContent = row.context;
			const value = element('button', 'rb-sql-parameters-value');
			value.setAttribute('type', 'button'); value.setAttribute('aria-label', `Value for ${row.name}`);
			value.textContent = row.displayValue;
			const edit = () => {
				if (activeEdit?.cell === value) return;
				stopEdit(true);
				const original = changes.has(row.key) ? changes.get(row.key)! : row.displayValue === '<null>' ? null : row.displayValue;
				const input = element<HTMLInputElement>('input', 'rb-sql-parameters-value-input');
				input.type = 'text'; input.value = original ?? '';
				input.setAttribute('aria-label', `Edit value for ${row.name}`);
				value.textContent = ''; value.append(input);
				activeEdit = { key: row.key, original, input, cell: value };
				input.addEventListener('keydown', event => {
					if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stopEdit(false); }
					if (event.key === 'Enter') { event.preventDefault(); stopEdit(true); }
					if (event.key === 'Tab') {
						// Tab ends the edit and opens the next value. Behind the last one, and before the first, the focus goes on from the value itself.
						stopEdit(true);
						const next = edits[edits.indexOf(edit) + (event.shiftKey ? -1 : 1)]; if (next) { event.preventDefault(); next(); }
					}
				});
				input.addEventListener('input', () => { if (activeEdit?.input === input) activeEdit.isTyped = true; syncOk(); });
				input.focus(); input.select?.();
			};
			if (row.displayValue === '<null>') editFirst ??= edit;
			value.addEventListener('click', edit); edits.push(edit);
			// A letter typed on a value goes into its field, in place of what stood there. Space presses the value, as a click does.
			value.addEventListener('keydown', event => { if (event.target === value && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey && !event.metaKey) edit(); });
			line.append(name, kind, value); list.append(line);
		}
		const footer = element('div', 'rb-sql-parameters-footer');
		const status = element('span', 'rb-sql-parameters-status'); status.setAttribute('role', 'status');
		ok.type = 'button'; ok.textContent = executeOnConfirm ? 'Execute' : 'OK'; footer.append(status, ok); syncOk();
		const dismiss = executeOnConfirm ? element<HTMLButtonElement>('button', 'rb-sql-parameters-dismiss') : undefined;
		if (dismiss) { dismiss.type = 'button'; dismiss.textContent = 'Close'; footer.append(dismiss); }
		dialog.append(header, list, footer); backdrop.append(dialog); auxiliary.container.append(backdrop);
		return new Promise<boolean>(resolve => {
			let completed = false, busy = false, windowUnloaded = false;
			let beforeUnloadListener: { dispose(): void } | undefined;
			let unloadListener: { dispose(): void } | undefined;
			const finish = (accepted: boolean) => {
				if (completed) return;
				completed = true;
				auxiliary.window.removeEventListener('keydown', onKey, true);
				beforeUnloadListener?.dispose(); unloadListener?.dispose();
				backdrop.remove(); style.remove();
				root.inert = previousInert; blocker.remove();
				if (closeParametersDialog === cancel) closeParametersDialog = undefined;
				if (!windowUnloaded) auxiliary.dispose();
				if (previous?.isConnected) previous.focus();
				resolve(accepted);
			};
			const cancel = () => {
				if (completed || busy) return;
				void cancelReview().finally(() => finish(false));
			};
			const onKey = (event: KeyboardEvent) => {
				// The field has its own keys while the focus is in it. An open one that lost the focus must not keep the window open.
				if (completed || activeEdit && event.target === activeEdit.input) return;
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
				// While a value is missing Enter opens the value it is pressed on. On Close it closes.
				if (event.key === 'Enter' && event.target !== close && event.target !== dismiss && !(ok.disabled && (event.target as HTMLElement | null)?.classList?.contains('rb-sql-parameters-value'))) { event.preventDefault(); event.stopPropagation(); ok.click(); }
			};
			close.addEventListener('click', cancel);
			dismiss?.addEventListener('click', cancel);
			backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) cancel(); });
			ok.addEventListener('click', () => {
				if (completed || busy) return;
				stopEdit(true); busy = true; ok.disabled = true; status.textContent = '';
				void (async () => {
					for (const [key, value] of changes) {
						const saved = await options.execute<boolean>('rocketbrain.sql.setParameterValue',
							{ reviewId: review.reviewId, key, value });
						if (saved !== true) throw Error('The parameter value was not accepted. Review it and try again.');
					}
					const accepted = await options.execute<boolean>('rocketbrain.sql.confirmParameters',
						{ reviewId: review.reviewId });
					if (accepted !== true) throw Error('The SQL source or parameter values changed. Open Parameters again.');
					finish(true);
				})().catch(error => {
					status.textContent = error instanceof Error ? error.message : String(error);
					busy = false; ok.disabled = false;
				});
			});
			beforeUnloadListener = auxiliary.onBeforeUnload(event => {
				if (busy) event.veto('The parameter value is being confirmed. Wait for it to finish.');
			});
			unloadListener = auxiliary.onUnload(() => { windowUnloaded = true; if (!busy) cancel(); });
			auxiliary.window.addEventListener('keydown', onKey, true);
			closeParametersDialog = cancel;
			void auxiliary.whenStylesHaveLoaded.then(() => {
				if (completed) return;
				auxiliary.window.focus(); dialog.focus();
				if (executeOnConfirm) editFirst?.();
			}).catch(error => { options.error(error); cancel(); });
		});
	};
	const openExplainMenu = (opener: HTMLButtonElement): void => {
		closeMenu?.();
		if (opener.disabled || !managedActive()) return;
		const resource = options.activeResource();
		const resourceKey = resource?.toString();
		if (!resourceKey) return;
		// An engine that cannot measure a plan has no list: SQLite explains at once.
		if (options.context('rocketbrain.sqlToolbarAnalysable') === false) { void options.execute('rocketbrain.sql.explainVisual', resource).catch(options.error); return; }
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
				if (!enabled || options.activeResource()?.toString() !== resourceKey || !managedActive()) return;
				void options.execute(command, resource).catch(options.error);
			});
			menu.append(button);
		};
		item('Explain Plan', 'rocketbrain.sql.explainVisual', true);
		item('Explain Analyse', 'rocketbrain.sql.measurePlan', true);
		root.append(menu);
		opener.setAttribute('aria-expanded', 'true');
		sqlToolbarLists.endWithFocus?.(menu, close, backTo(opener));
		root.ownerDocument.addEventListener('pointerdown', outside, true);
		root.ownerDocument.addEventListener('keydown', escape, true);
		closeMenu = close;
		focusSoon(menu.querySelector<HTMLButtonElement>('button:not(:disabled)'));
	};
	const openTransactionMenu = async (opener: HTMLButtonElement): Promise<void> => {
		closeMenu?.();
		const resource = options.activeResource();
		const resourceKey = resource?.toString();
		const observed = await options.execute<{
			id: string; connectionEpoch: number; connectionId: number | string | null;
			autocommit: boolean; transactionIsolation: string;
			transactionIsolationSelection: 'database-default' | 'explicit' | 'unknown'; inTransaction: boolean;
			outcomeUnknown: boolean; needsReconnect: boolean; isolationLevels?: boolean;
		}>('rocketbrain.consoleToolbar.transactionState', resource);
		if (!observed || transactionButton !== opener || options.activeResource()?.toString() !== resourceKey ||
			!managedActive()) return;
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
		// SQLite has one isolation level, so its list holds the mode alone.
		if (observed.isolationLevels !== false) heading('Transaction Isolation', true);
		for (const [label, level] of observed.isolationLevels === false ? [] : [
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
		sqlToolbarLists.endWithFocus?.(menu, close, backTo(opener));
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
	// DataGrip's Statements popup under the caret: the smallest query first, then the whole statement, and all of the text last where it has
	// more than one statement. The statement is the row that is `selected` at first. Up and Down move, Enter or a click runs the row, Escape
	// cancels, and the editor marks the statement of the selected row.
	let closeStatements: (() => void) | undefined;
	const chooseStatement = (request?: SqlConsoleStatementRequest): Promise<number | undefined> => {
		const rows = (Array.isArray(request?.statements) ? request!.statements : []).filter(item =>
			typeof item?.label === 'string' && Number.isInteger(item.start) && Number.isInteger(item.end)).slice(0, 100);
		const selected = Number(request?.selected ?? rows.length - 1);
		return chooseAtCaret({ name: 'Statements', labels: rows.map(row => String(row.label)), first: rows[selected] ? selected : rows.length - 1, customize: true,
			mark: index => options.highlight?.(Number(rows[index].start), Number(rows[index].end)) });
	};
	// What can be taken away around the caret, the closest part first. The editor shows what goes and what stays.
	const chooseUnwrap = (request?: CaretChoiceRequest): Promise<number | undefined> => {
		const rows = (Array.isArray(request?.choices) ? request!.choices : []).filter(item => typeof item?.label === 'string');
		// Rows with signs, heads or lines make the list of Surround With: numbered rows in groups, each taken by the key of its sign.
		const word = (value: unknown) => typeof value === 'string' && value ? value : undefined, signs: CaretChoiceSign[] = rows.map(row => ({ sign: word(row.sign), key: word(row.key)?.[0], head: word(row.head), line: row.line === true }));
		return chooseAtCaret({ name: typeof request?.name === 'string' && request.name ? request.name : 'Unwrap or remove a part', labels: rows.map(row => String(row.label)), first: 0, customize: false, className: `rb-unwrap-chooser${request?.isWide === true ? ' rb-wide-chooser' : ''}`, foot: typeof request?.foot?.label === 'string' ? { label: request.foot.label, on: request.foot.on === true, off: request.foot.off === true } : undefined,
			signs: signs.some(item => item.sign || item.head || item.line) ? signs : undefined, mark: index => options.preview?.(rows[index].keep ?? [], rows[index].gone ?? []) });
	};
	// The searches of Find Usages made in this window, the last one first.
	const chooseRecentUsages = (request?: CaretChoiceRequest): Promise<number | undefined> => {
		const rows = (Array.isArray(request?.choices) ? request!.choices : []).filter(item => typeof item?.label === 'string');
		return chooseAtCaret({ name: 'Recent Find Usages', labels: rows.map(row => String(row.label)), first: 0, customize: false, className: 'rb-recent-usages', mark: () => undefined });
	};
	const chooseAtCaret = ({ name, labels, first, customize: hasCustomize, className, foot, signs, mark }: {
		name: string; labels: string[]; first: number; customize: boolean; className?: string; foot?: { label: string; on: boolean; off: boolean }; signs?: CaretChoiceSign[]; mark(index: number): { dispose(): void } | undefined;
	}): Promise<number | undefined> => {
		closeStatements?.();
		closeMenu?.();
		if (!labels.length) return Promise.resolve(undefined);
		return new Promise(resolve => {
			// A list with signs looks like the other numbered lists: the title in the middle, groups under a grey head.
			const popup = element<HTMLDivElement>('div', signs ? 'rb-numbered rb-numbered-plain' : `rb-sql-statement-chooser${className ? ` ${className}` : ''}`);
			popup.setAttribute('role', 'dialog');
			popup.setAttribute('aria-label', name);
			const title = element('div', signs ? 'rb-numbered-head' : 'rb-sql-statement-title');
			title.textContent = name;
			const list = element<HTMLDivElement>('div', signs ? 'rb-numbered-list' : 'rb-sql-statement-list');
			list.setAttribute('role', 'listbox');
			list.setAttribute('aria-label', name);
			list.tabIndex = 0;
			const customize = element<HTMLButtonElement>('button', 'rb-sql-statement-customize');
			customize.type = 'button';
			customize.textContent = 'Customize';
			let selected = first, marked: { dispose(): void } | undefined, done = false;
			const finish = (index: number | undefined, isBack = true) => {
				if (done) return;
				done = true;
				marked?.dispose();
				popup.remove();
				root.ownerDocument.removeEventListener('pointerdown', outside, true);
				closeStatements = undefined;
				if (isBack) options.focusEditor?.();
				resolve(index);
			};
			const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(undefined); };
			const items = labels.map((label, index) => {
				const own = signs?.[index];
				if (own?.line) list.append(element('div', 'rb-numbered-line'));
				if (own?.head) { const head = element('div', 'rb-numbered-title'); head.textContent = own.head; list.append(head); }
				const item = element<HTMLDivElement>('div', signs ? 'rb-numbered-row' : 'rb-sql-statement-row');
				item.setAttribute('role', 'option');
				item.id = `rb-sql-statement-${index}`;
				if (own?.sign) {
					// The first character of a sign is underlined where it is the key of the row. Without a key the sign is only read.
					const key = element('span', ''), rest = element('span', 'rb-numbered-label'), isKey = own.key?.toLowerCase() === own.sign[0].toLowerCase();
					key.textContent = own.sign[0]; key.style.textDecoration = 'underline'; rest.textContent = `${isKey ? own.sign.slice(1) : own.sign} ${label}`;
					item.append(...isKey ? [key] : [], rest);
				} else item.textContent = label;
				if (!signs) item.title = label;
				item.addEventListener('mousemove', () => { if (selected !== index) select(index); });
				item.addEventListener('click', () => finish(index));
				list.append(item);
				return item;
			});
			const select = (index: number) => {
				selected = index;
				items.forEach((item, at) => item.setAttribute('aria-selected', String(at === index)));
				list.setAttribute('aria-activedescendant', items[index].id);
				items[index].scrollIntoView?.({ block: 'nearest' });
				marked?.dispose();
				marked = mark(index);
			};
			list.addEventListener('keydown', event => {
				if (event.key === 'ArrowDown' || event.key === 'ArrowUp') select((selected + (event.key === 'ArrowDown' ? 1 : -1) + labels.length) % labels.length);
				else if (event.key === 'Home') select(0);
				else if (event.key === 'End') select(labels.length - 1);
				else if (event.key === 'Enter') finish(selected);
				else if (event.key === 'Escape') finish(undefined);
				else if (signs && event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
					const index = signs.findIndex(item => item.key?.toLowerCase() === event.key.toLowerCase());
					if (index < 0) return;
					finish(index);
				} else return;
				event.preventDefault();
				event.stopPropagation();
			});
			// The button and the check box below the list leave Escape to the popup.
			popup.addEventListener('keydown', event => { if (event.key !== 'Escape') return; finish(undefined); event.preventDefault(); event.stopPropagation(); });
			customize.addEventListener('click', () => {
				finish(undefined);
				void options.execute('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }).catch(options.error);
			});
			popup.append(title, list, ...hasCustomize ? [customize] : []);
			if (foot) {
				const row = element<HTMLLabelElement>('label', 'rb-sql-statement-foot'), box = element<HTMLInputElement>('input', ''), text = element('span', '');
				box.type = 'checkbox'; box.checked = foot.on; box.disabled = foot.off; text.textContent = foot.label; row.append(box, text); popup.append(row);
			}
			root.append(popup);
			const view = root.ownerDocument.defaultView, anchor = options.caretAnchor?.();
			const width = popup.offsetWidth, height = popup.offsetHeight;
			const below = anchor?.y ?? 120;
			popup.style.left = `${Math.max(4, Math.min(anchor?.x ?? 240, (view?.innerWidth ?? 1400) - width - 4))}px`;
			popup.style.top = `${below + height <= (view?.innerHeight ?? 900) - 4 ? below : Math.max(4, (anchor?.top ?? below) - height)}px`;
			root.ownerDocument.addEventListener('pointerdown', outside, true);
			sqlToolbarLists.endWithFocus?.(popup, () => finish(undefined, false), () => options.focusEditor?.());
			closeStatements = () => finish(undefined);
			select(selected);
			list.focus();
		});
	};
	return { refresh, introspect, isUnread: (resource?: { toString(): string }) => unread !== undefined && resource?.toString() === unread, showParameters, chooseStatement, chooseUnwrap, chooseRecentUsages, showError, dispose() {
		closeStatements?.();
		editorChange?.dispose(); observer?.disconnect(); discard(); discardFile();
		ddlToolbar?.remove(); ddlHost?.classList.remove('rb-ddl-source-host');
	} };
}
// END ROCKETBRAIN SQL CONSOLE TOOLBAR
