import type { DataSourceDialogState } from './rocketbrainDataSourceDialogState.js';

type Test = NonNullable<DataSourceDialogState['selected']>['test'];
type Problem = NonNullable<DataSourceDialogState['problem']>;
interface FeedbackSource {
	id: string | null;
	engine: string;
	family: unknown;
	declaredVersion: string;
	test: Test;
	problem?: string;
}
interface FeedbackView {
	source?: FeedbackSource;
	test?: Test;
	sourceProblems: Problem[];
	driverTest?: NonNullable<DataSourceDialogState['selectedDriver']>['test'];
	problem: Problem | null;
	lastApply: DataSourceDialogState['lastApply'];
	restricted: boolean;
	localError: string;
	showTest: boolean;
	disableTest: boolean;
}
interface FeedbackOptions {
	window: Window;
	dialog: HTMLElement;
	testAction: HTMLElement;
	status: HTMLElement;
	sidebar: HTMLElement;
	element: <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => HTMLElementTagNameMap[K];
	makeButton: (label: string, callback: () => void, primary?: boolean, disabled?: boolean) => HTMLButtonElement;
	copy: (report: string) => Promise<unknown>;
	openLink: (url: string) => Promise<unknown>;
	saveVersion: (version: string) => Promise<boolean>;
	runTest: () => Promise<unknown>;
	isClosed: () => boolean;
}

// BEGIN ROCKETBRAIN CONNECTION TEST FEEDBACK
export function createConnectionTestFeedback(options: FeedbackOptions) {
	const { window, dialog, testAction, status, sidebar, element, makeButton, copy, openLink, saveVersion, runTest, isClosed } = options;
	let source: FeedbackSource | undefined;
	let failureOwner: string | null = null;
	let failureOpen = false;
	let versionDialog: { dismiss: (restoreFocus: boolean) => void; keydown: (event: KeyboardEvent) => void } | undefined;
	let resultToggle: HTMLButtonElement | undefined;
	let failurePopup: HTMLElement | undefined;
	let testPending = false;
	const appendTestProvider = () => {
		if (!source) return;
		const family = source.family;
		if (family !== 'mysql' && family !== 'mariadb') return;
		const dbms = element('span', 'rb-datasources-test-provider');
		dbms.textContent = family === 'mysql' ? 'MySQL' : 'MariaDB'; testAction.append(dbms);
	};
	const hideFailure = (restoreFocus = false) => {
		failureOpen = false;
		versionDialog?.dismiss(false);
		failurePopup?.remove(); failurePopup = undefined;
		resultToggle?.setAttribute('aria-expanded', 'false');
		if (restoreFocus) resultToggle?.focus();
	};
	const clearFailure = () => {
		hideFailure(); failureOwner = null;
		if (resultToggle?.parentElement) {
			resultToggle.parentElement.remove(); appendTestProvider();
		}
		resultToggle = undefined;
	};
	const positionFailure = () => {
		const popup = failurePopup, anchor = resultToggle;
		if (!popup || !anchor) return;
		const bounds = anchor.getBoundingClientRect();
		const width = popup.getBoundingClientRect().width;
		if (!width || !bounds.width) return;
		const center = bounds.left + bounds.width / 2;
		const left = Math.max(8, Math.min(center - width / 2, window.innerWidth - width - 8));
		popup.style.left = (left - bounds.left) + 'px';
		popup.style.setProperty('--rb-test-arrow-x', (center - left) + 'px');
	};
	window.addEventListener('resize', positionFailure);
	const editVersion = (trigger: HTMLButtonElement, declared: string) => {
		const parent = dialog.parentElement;
		if (versionDialog || !parent || !dialog.contains(trigger)) return;
		const overlay = element('div', 'rb-datasources-template-overlay rb-datasources-version-overlay');
		const box = element('div', 'rb-datasources-version-dialog');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
		box.setAttribute('aria-labelledby', 'rb-datasources-version-title');
		const header = element('div', 'rb-datasources-version-header');
		const title = element('h3', ''); title.id = 'rb-datasources-version-title'; title.textContent = 'Database Version';
		const field = element('label', 'rb-datasources-version-field');
		const label = element('span', ''); label.textContent = 'Enter database version';
		const input = element('input', 'rb-datasources-input');
		input.type = 'text'; input.value = declared; input.maxLength = 19;
		field.append(label, input);
		const error = element('span', 'rb-datasources-error'); error.setAttribute('role', 'status');
		const actions = element('div', 'rb-datasources-version-actions');
		let saving = false;
		const previousInert = dialog.inert;
		const previousHidden = dialog.getAttribute('aria-hidden');
		const dismiss = (restoreFocus: boolean) => {
			overlay.remove(); dialog.inert = previousInert; versionDialog = undefined;
			if (previousHidden === null) dialog.removeAttribute('aria-hidden');
			else dialog.setAttribute('aria-hidden', previousHidden);
			if (restoreFocus && !isClosed()) (dialog.contains(trigger) ? trigger : resultToggle)?.focus();
		};
		const cancel = () => { if (!saving) dismiss(true); };
		const closeButton = makeButton('×', cancel);
		closeButton.setAttribute('aria-label', 'Close Database Version'); closeButton.classList.add('rb-datasources-version-close');
		const cancelButton = makeButton('Cancel', cancel);
		const canSave = () => Boolean(input.value.trim() || declared);
		const save = async () => {
			if (saving || !canSave()) return;
			const value = input.value.trim();
			if (value && !/^\d{1,4}(?:\.\d{1,4}){0,3}$/.test(value)) {
				error.textContent = 'Enter a version such as 8.4.13.'; input.setAttribute('aria-invalid', 'true'); input.focus(); return;
			}
			saving = true; ok.disabled = true; input.readOnly = true; box.setAttribute('aria-busy', 'true');
			let saved = false;
			try { saved = await saveVersion(value); } catch { /* Keep the draft available for retry. */ }
			if (versionDialog?.dismiss !== dismiss) return;
			if (saved) { dismiss(true); return; }
			saving = false; input.readOnly = false; ok.disabled = !canSave(); box.removeAttribute('aria-busy');
			error.textContent = 'The database version could not be changed.'; input.focus();
		};
		const ok = makeButton('OK', () => { void save(); }, true, !canSave());
		input.addEventListener('input', () => {
			ok.disabled = saving || !canSave(); error.textContent = ''; input.removeAttribute('aria-invalid');
		});
		const keydown = (event: KeyboardEvent) => {
			if (event.isComposing) return;
			const active = window.document.activeElement;
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
			else if (event.key === 'Enter' && event.target === input) {
				event.preventDefault(); event.stopPropagation(); void save();
			} else if (event.key === 'Tab' && (event.shiftKey ? active === closeButton : active === cancelButton)) {
				event.preventDefault(); (event.shiftKey ? cancelButton : closeButton).focus();
			}
		};
		overlay.addEventListener('pointerdown', event => {
			if (event.target === overlay) event.preventDefault();
		});
		header.append(title, closeButton); actions.append(error, ok, cancelButton);
		box.append(header, field, actions); overlay.append(box); parent.append(overlay);
		dialog.inert = true; versionDialog = { dismiss, keydown }; input.focus();
		dialog.setAttribute('aria-hidden', 'true');
	};
	const showFailure = () => {
		const toggle = resultToggle;
		if (!source || !toggle?.parentElement || failureOwner !== source.id || source.test?.ok !== false) return;
		const diagnostic = source.test.diagnostics;
		const family = source.family;
		const mysql = family === 'mysql' || family === 'mariadb' || family === 'mysql-family';
		const dbms = diagnostic?.dbms || (mysql ? family === 'mariadb' ? 'MariaDB' : 'MySQL' : source.engine);
		const cause = diagnostic?.message || source.problem || 'Connection failed.';
		const declared = source.declaredVersion;
		const version = declared || diagnostic?.serverVersion || 'no ver.';
		const dbmsLine = 'DBMS: ' + dbms + ' (' + version + ')';
		const observedLine = declared && diagnostic?.serverVersion && declared !== diagnostic.serverVersion
			? 'Observed server version: ' + diagnostic.serverVersion : '';
		const caseLine = family === 'mysql' ? 'Case sensitivity: plain=mixed, delimited=exact' : '';
		const report = [dbmsLine, observedLine, caseLine, diagnostic?.endpoint, diagnostic?.sqlState && 'SQLSTATE ' + diagnostic.sqlState,
			diagnostic?.code, cause].filter(Boolean).join('\n');
		failurePopup?.remove();
		const popup = element('div', 'rb-datasources-test-popup');
		failureOpen = true; failurePopup = popup;
		popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Connection test failed');
		toggle.setAttribute('aria-expanded', 'true');
		const heading = element('div', 'rb-datasources-test-heading');
		const failed = element('strong', 'rb-datasources-error'); failed.textContent = 'Failed';
		const link = (label: string, fn: () => Promise<unknown> | void) => {
			const button = makeButton(label, () => {
				void Promise.resolve().then(fn).catch(() => { status.textContent = label + ' could not be completed.'; });
			});
			button.classList.add('rb-datasources-test-link'); return button;
		};
		const searchError = () => {
			const query = [dbms, diagnostic?.sqlState, diagnostic?.code || 'connection failed'].filter(Boolean).join(' ');
			return openLink('https://www.google.com/search?q=' + encodeURIComponent(query));
		};
		heading.append(failed, link('Copy', () => copy(report)), link('Search Error', searchError),
			link('Troubleshooting', () => openLink('https://www.jetbrains.com/help/datagrip/connectivity-problems.html')));
		const metadata = element('div', 'rb-datasources-test-metadata');
		const dbmsRow = element('div', ''); dbmsRow.textContent = dbmsLine; metadata.append(dbmsRow);
		if (observedLine) dbmsRow.setAttribute('title', observedLine);
		if (caseLine) { const line = element('div', ''); line.textContent = caseLine; metadata.append(line); }
		const message = element('div', 'rb-datasources-test-cause');
		message.textContent = cause;
		popup.append(heading, metadata, message);
		if (mysql) {
			const specify = link('Specify Version', () => editVersion(specify, declared));
			const pencil = link('✎', () => editVersion(pencil, declared)); pencil.setAttribute('aria-label', 'Edit DBMS version');
			specify.setAttribute('aria-haspopup', 'dialog'); pencil.setAttribute('aria-haspopup', 'dialog');
			dbmsRow.append(pencil); popup.append(specify);
		}
		toggle.parentElement.append(popup); positionFailure();
	};
	const outsideClick = (event: PointerEvent) => {
		const target = event.target as HTMLElement | null;
		if (failureOpen && target && !failurePopup?.contains(target) && !resultToggle?.contains(target)) hideFailure();
	};
	dialog.addEventListener('pointerdown', outsideClick, true);
	const render = (data: FeedbackView) => {
		source = data.source;
		const failureAtButton = !!failureOwner && failureOwner === source?.id && source?.test?.ok === false;
		const sourceProblems = (data.sourceProblems).filter(item => !failureAtButton || item.kind !== 'connection');
		const problems = [data.problem, ...sourceProblems,
			data.driverTest?.problem].filter(Boolean) as { kind: string; message: string }[];
		const problemPane = element('div', 'rb-datasources-problems');
		problemPane.setAttribute('aria-label', 'Problems');
		const problemTitle = element('strong', ''); problemTitle.textContent = 'Problems'; problemPane.append(problemTitle);
		for (const item of problems) { const row = element('p', ''); row.textContent = item.message; problemPane.append(row); }
		if (data.lastApply?.partial) {
			const row = element('p', ''); row.textContent =
				`${data.lastApply.applied} of ${data.lastApply.attempted} changes were applied. Review the remaining changes.`;
			problemPane.append(row);
		}
		if (!problems.length && !data.lastApply?.partial && !failureAtButton) {
			const empty = element('p', 'rb-datasources-problems-empty');
			empty.textContent = 'No problems'; problemPane.append(empty);
		}
		sidebar.append(problemPane);
		status.textContent = data.localError || data.problem?.message || sourceProblems[0]?.message ||
			data.driverTest?.problem?.message ||
			(data.lastApply?.connected ? 'Connected and loaded database objects.' : '') ||
			(data.driverTest?.ok ? 'Verified JDBC connection' : '') ||
			(data.test?.ok ? `Verified ${data.test.database || ''} · ${data.test.serverVersion || ''}` :
				data.restricted ? 'Trust this project before managing data sources.' : '');
		status.classList.toggle('rb-datasources-error', Boolean(data.localError || data.problem ||
			sourceProblems.length || data.driverTest?.problem));
		resultToggle = undefined; failurePopup = undefined;
		if (data.showTest) {
			let invokedByKey = false;
			const test = makeButton('Test Connection', () => {
				if (testPending) return; testPending = true;
				void runTest().finally(() => {
					testPending = false;
					if (invokedByKey && !isClosed()) (resultToggle || testAction.querySelector<HTMLButtonElement>('button'))?.focus();
				});
			}, false, data.disableTest);
			test.addEventListener('keydown', event => { invokedByKey = event.key === 'Enter' || event.key === ' '; });
			test.classList.add('rb-datasources-test-link'); testAction.append(test);
			if (source && failureAtButton) {
				const result = element('div', 'rb-datasources-test-result');
				const toggle = makeButton('', () => { if (failureOpen) hideFailure(); else showFailure(); });
				toggle.classList.add('rb-datasources-test-indicator'); toggle.setAttribute('aria-label', 'Show connection test result');
				toggle.setAttribute('aria-haspopup', 'dialog'); toggle.setAttribute('aria-expanded', String(failureOpen));
				const glyph = element('span', 'rb-datasources-test-error-icon'); glyph.textContent = '!';
				const name = element('span', ''); name.textContent = source.test?.diagnostics?.dbms ||
					(source.engine === 'mysql' ? 'MySQL' : source.engine === 'mariadb' ? 'MariaDB' : source.engine);
				toggle.append(glyph, name); result.append(toggle); testAction.append(result); resultToggle = toggle;
				if (failureOpen) showFailure();
			} else appendTestProvider();
		}
	};

	const markFailure = (id: string | null) => { failureOwner = id; failureOpen = true; };
	const escape = () => {
		if (!failureOpen) return false;
		hideFailure(true);
		return true;
	};
	const handleVersionKey = (event: KeyboardEvent) => {
		if (!versionDialog) return false;
		versionDialog.keydown(event); return true;
	};
	const dispose = () => {
		versionDialog?.dismiss(false);
		window.removeEventListener('resize', positionFailure);
		dialog.removeEventListener('pointerdown', outsideClick, true);
	};
	return { clear: clearFailure, markFailure, render, escape, handleVersionKey, dispose };
}
// END ROCKETBRAIN CONNECTION TEST FEEDBACK
