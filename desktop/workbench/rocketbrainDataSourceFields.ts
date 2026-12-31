import type { DataSourceDialogState, DataSourceOptions } from './rocketbrainDataSourceDialogState.js';
import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN DATA SOURCE FIELDS
// Fields that the pages of several engines share in Data Sources and Drivers: the rows of General, the Save box, and what SSH/SSL offers for the
// connection to a server on another computer.

export interface DataSourcePage {
	readonly document: Document;
	readonly state: DataSourceDialogState;
	/** A field of the window: `changed` gets what is typed or chosen. */
	field(label: string, value: string, changed: (value: string) => void, type?: 'text' | 'password' | 'number', options?: { value: string; label: string; disabled?: boolean }[]): HTMLElement;
	/** A field of the data source itself. */
	own(label: string, key: string): HTMLElement;
	button(label: string, run: () => void, primary?: boolean, disabled?: boolean): HTMLButtonElement;
	edit(values: Record<string, unknown>): void;
	/** What was typed or chosen and is not sent yet. */
	readonly pending: Record<string, unknown>;
	/** Says that something was typed. */
	touched(): void;
	/** What the Save box says, also when it was only just chosen. */
	readonly policy: string;
	keep(policy: string): void;
	pickFile(title: string): Promise<string | undefined>;
}

const policyLabels: Record<string, string> = { never: 'Never', forSession: 'For session', untilRestart: 'Until restart', forever: 'Forever' };
const dataSourceControl = (field: HTMLElement) => field.children[1] as HTMLInputElement | HTMLSelectElement;
const dataSourceNote = (document: Document, text: string) => gitPart(document, 'p', 'rb-datasources-note', text);

export function dataSourceRows(document: Document) {
	const general = gitPart(document, 'div', 'rb-datasources-general');
	return { general, row(first: HTMLElement, second?: HTMLElement) {
		const line = gitPart(document, 'div', 'rb-datasources-general-row');
		line.append(first);
		if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
		general.append(line); return line;
	} };
}

/** A box with one choice only. */
export function dataSourceOnly(page: DataSourcePage, label: string, value: string, text = value): HTMLElement {
	const field = page.field(label, value, () => {}, 'text', [{ value, label: text }]);
	(dataSourceControl(field) as HTMLSelectElement).disabled = true; return field;
}

/** The URL that the other fields make. */
export function dataSourceUrl(page: DataSourcePage): HTMLElement {
	const field = page.field('URL', String(page.state.selected?.profile.jdbcUrl || ''), () => {});
	(dataSourceControl(field) as HTMLInputElement).readOnly = true; return field;
}

/** How long the password is kept. An engine whose passwords are not kept, or that has none, only says Never. */
export function dataSourceSaveBox(page: DataSourcePage): HTMLElement {
	const policies = page.state.passwordPolicies;
	if (policies.filter(policy => policy.enabled).length < 2) return dataSourceOnly(page, 'Save', 'never', 'Never');
	return page.field('Save', page.policy, value => page.keep(value), 'text', policies.map(policy => ({ value: policy.id, label: policyLabels[policy.id] ?? policy.id, disabled: !policy.enabled })));
}

/** Says on General what others can see of the connection, unless the server is checked. */
export function dataSourceWarnings(page: DataSourcePage): HTMLElement[] {
	const protection = page.state.selected?.protection;
	if (!protection || protection.level === 'checked') return [];
	const note = dataSourceNote(page.document, protection.text);
	note.classList.add('rb-datasources-protection'); note.setAttribute('role', 'status'); note.style.color = 'var(--vscode-editorWarning-foreground)';
	return [note];
}

/** The same on SSH/SSL, where a checked server is told as well. */
function sslNote(page: DataSourcePage, unchosen: string): HTMLElement {
	return dataSourceWarnings(page)[0] ?? dataSourceNote(page.document, page.state.selected?.protection?.text ?? unchosen);
}

function dataSourceCheck(page: DataSourcePage, label: string, checked: boolean, changed: (checked: boolean) => void, disabled = false): HTMLElement {
	const row = gitPart(page.document, 'label', 'rb-datasources-check'), box = gitPart(page.document, 'input');
	box.type = 'checkbox'; box.checked = checked; box.disabled = disabled || page.state.restricted; box.setAttribute('aria-label', label);
	row.style.display = 'flex'; row.style.alignItems = 'center'; row.style.gap = '6px';
	box.addEventListener('change', () => changed(box.checked));
	row.append(box, gitPart(page.document, 'span', '', label)); return row;
}

/** A tick box that only tells how it is. */
export function dataSourceFixedCheck(page: DataSourcePage, label: string, checked: boolean, why: string): HTMLElement {
	const row = dataSourceCheck(page, label, checked, () => {}, true); row.title = why; return row;
}

const isolationNames = [['', 'Database Default'], ['READ UNCOMMITTED', 'Read Uncommitted'], ['READ COMMITTED', 'Read Committed'], ['REPEATABLE READ', 'Repeatable Read'], ['SERIALIZABLE', 'Serializable']] as const;
const notYet = 'This option is not available yet.';

/** Transaction control: the mode and the isolation level in one list, as in the console. */
function transactionControl(page: DataSourcePage, options: DataSourceOptions, set: (values: Partial<DataSourceOptions>) => void): HTMLElement {
	const { document } = page, row = gitPart(document, 'div', 'rb-datasources-field'), mode = options.transaction === 'manual' ? 'Manual' : 'Auto';
	const button = gitPart(document, 'button', 'rb-datasources-input rb-datasources-choice', options.isolation ? `${mode}, ${isolationNames.find(([value]) => value === options.isolation)?.[1]}` : mode);
	button.type = 'button'; button.disabled = page.state.restricted; button.setAttribute('aria-label', 'Transaction control'); button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false');
	const box = gitPart(document, 'div', 'rb-datasources-choice-box'); box.append(button);
	let menu: HTMLElement | undefined;
	const beside = (event: Event) => { if (!box.contains(event.target as Node)) close(false); };
	const close = (focus = true) => { menu?.remove(); menu = undefined; document.removeEventListener('pointerdown', beside, true); button.setAttribute('aria-expanded', 'false'); if (focus) button.focus(); };
	const open = () => {
		menu = gitPart(document, 'div', 'rb-datasources-choice-menu'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Transaction control');
		const items: HTMLButtonElement[] = [], heading = (text: string) => menu!.append(gitPart(document, 'div', 'rb-datasources-choice-heading', text));
		const item = (label: string, checked: boolean, values: Partial<DataSourceOptions>) => {
			const own = gitPart(document, 'button', 'rb-datasources-choice-item', label);
			own.type = 'button'; own.setAttribute('role', 'menuitemradio'); own.setAttribute('aria-checked', String(checked));
			own.addEventListener('click', () => { close(); if (!checked) set(values); }); items.push(own); menu!.append(own);
		};
		heading('Transaction Mode');
		item('Auto', options.transaction !== 'manual', { transaction: 'auto' }); item('Manual', options.transaction === 'manual', { transaction: 'manual' });
		if (page.state.selected?.optionTraits?.isolation !== false) {
			heading('Transaction Isolation');
			for (const [value, label] of isolationNames) if (value !== 'READ UNCOMMITTED' || page.state.selected?.engine !== 'postgresql') item(label, options.isolation === value, { isolation: value });
		}
		menu.append(gitPart(document, 'div', 'rb-datasources-choice-note', 'New query consoles begin with these.'));
		menu.addEventListener('keydown', event => {
			const at = items.indexOf(document.activeElement as HTMLButtonElement);
			if (event.key === 'Escape') close();
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
			else if (event.key === 'Enter' || event.key === ' ') items[at]?.click();
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		menu.addEventListener('focusout', event => { if (menu && event.relatedTarget && event.relatedTarget !== button && !menu.contains(event.relatedTarget as Node)) close(false); });
		box.append(menu); document.addEventListener('pointerdown', beside, true); button.setAttribute('aria-expanded', 'true');
		(items.find(own => own.getAttribute('aria-checked') === 'true') ?? items[0]).focus();
	};
	button.addEventListener('click', () => { if (menu) close(); else open(); });
	row.append(gitPart(document, 'span', 'rb-datasources-field-label', 'Transaction control'), box); return row;
}

/** Options: how the connections of a data source are, in the order of the original. `shared`: Session control and Default level of MySQL and MariaDB. */
export function dataSourceOptionsPage(page: DataSourcePage, shared?: { session: HTMLElement; level?: HTMLElement }): HTMLElement[] {
	const { document, state } = page, selected = state.selected!, traits = selected.optionTraits;
	if (!selected.options) return [dataSourceNote(document, 'This data source has no connection options.')];
	const options: DataSourceOptions = { ...selected.options, ...page.pending.options as Partial<DataSourceOptions> };
	// What is typed waits for the next choice, another page or Apply.
	const keep = (values: Partial<DataSourceOptions>) => { page.pending.options = { ...page.pending.options as object, ...values }; page.touched(); };
	const set = (values: Partial<DataSourceOptions>) => { keep(values); page.edit({}); };
	const part = (title: string) => {
		const { general, row } = dataSourceRows(document); general.classList.add('rb-datasources-options');
		general.append(gitPart(document, 'h3', 'rb-datasources-heading', title)); return { general, row };
	};
	const seconds = (label: string, on: 'keepAlive' | 'autoDisconnect', key: 'keepAliveSeconds' | 'autoDisconnectSeconds') => {
		const line = gitPart(document, 'div', 'rb-datasources-seconds'), field = page.field(`${label} seconds`, String(options[key]), value => keep({ [key]: Number(value) }), 'number');
		const input = dataSourceControl(field) as HTMLInputElement; input.min = '1'; input.max = '86400'; input.disabled = !options[on] || state.restricted;
		line.append(dataSourceCheck(page, label, options[on], checked => set({ [on]: checked })), input, gitPart(document, 'span', '', 'sec.')); return line;
	};
	const connection = part('Connection'), locked = (selected.profile.writeProtection as { connectionReadOnly?: boolean } | undefined)?.connectionReadOnly === true;
	const readOnly = dataSourceCheck(page, 'Read-only', locked || options.readOnly, checked => set({ readOnly: checked }), locked);
	if (locked) readOnly.title = 'Write protection keeps this data source read-only.';
	connection.row(readOnly);
	connection.row(transactionControl(page, options, set));
	const switching = dataSourceOnly(page, 'Switch schema', 'manual', 'Manual'); switching.title = notYet; connection.row(switching);
	const zone = page.field('Time zone', options.timeZone, value => keep({ timeZone: value.trim() })), zoneInput = dataSourceControl(zone) as HTMLInputElement;
	zoneInput.disabled = !traits?.timeZone || state.restricted;
	if (traits?.timeZone) {
		const list = gitPart(document, 'datalist'); list.id = 'rb-datasources-time-zones'; zoneInput.setAttribute('list', list.id);
		for (const name of ['UTC', ...(Intl as unknown as { supportedValuesOf?(key: string): string[] }).supportedValuesOf?.('timeZone') ?? []]) { const item = gitPart(document, 'option'); item.value = name; list.append(item); }
		zone.append(list);
	}
	connection.row(zone);
	connection.row(seconds('Run keep-alive query each', 'keepAlive', 'keepAliveSeconds'));
	connection.row(seconds('Auto-disconnect after', 'autoDisconnect', 'autoDisconnectSeconds'));
	connection.row(dataSourceFixedCheck(page, 'Single database mode', false, notYet));
	connection.row(shared?.session ?? dataSourceOnly(page, 'Session control', 'dedicated', 'Dedicated sessions'));
	const script = gitPart(document, 'label', 'rb-datasources-field'), text = gitPart(document, 'textarea', 'rb-datasources-input rb-datasources-script');
	text.rows = 2; text.spellcheck = false; text.value = options.startupScript; text.disabled = state.restricted; text.setAttribute('aria-label', 'Startup script');
	text.addEventListener('input', () => keep({ startupScript: text.value }));
	script.append(gitPart(document, 'span', 'rb-datasources-field-label', 'Startup script'), text); connection.row(script);
	const introspection = part('Introspection');
	introspection.row(dataSourceCheck(page, 'Auto sync', options.autoSync, checked => set({ autoSync: checked })));
	if (shared?.level) introspection.row(shared.level);
	const template = dataSourceOnly(page, 'Use session template', '', 'None'); template.title = notYet; introspection.row(template);
	for (const label of ['Warn when editing outdated DDL', 'Track databases/schemas creation and deletion']) introspection.row(dataSourceFixedCheck(page, label, false, notYet));
	return [connection.general, introspection.general];
}

const sslModes = [{ value: 'require', label: 'Require' }, { value: 'verify-ca', label: 'Verify CA' }, { value: 'verify-full', label: 'Full Verification' }];

/** Use SSL with its file and its mode, for the engines of the PostgreSQL driver. `key` is the field of the data source that keeps the mode. */
function sslChoices(page: DataSourcePage, key: string): HTMLElement[] {
	const { document } = page, { profile, protection, urlFields = [] } = page.state.selected!, { general, row } = dataSourceRows(document);
	const mode = String(profile[key] || 'loopback'), uses = mode !== 'loopback' && mode !== 'disable', inUrl = urlFields.includes(key);
	// Without SSL nothing is chosen for this computer, so that another host asks again.
	row(dataSourceCheck(page, 'Use SSL', uses, on => page.edit({ [key]: on ? 'require' : protection ? 'disable' : 'loopback' }), inUrl));
	const checks = mode === 'verify-ca' || mode === 'verify-full', ca = page.own('CA file', 'ca'), fixed = !uses || urlFields.includes('ca');
	(dataSourceControl(ca) as HTMLInputElement).disabled = fixed;
	if (checks) (dataSourceControl(ca) as HTMLInputElement).placeholder = 'Certificates of the Java runtime';
	row(ca, page.button('Choose File…', () => { void page.pickFile('Select CA File').then(file => { if (file) page.edit({ ca: file }); }); }, false, fixed || page.state.restricted));
	// Only a URL can ask for the two modes in which the server decides.
	const modes = uses && !sslModes.some(item => item.value === mode) ? [{ value: mode, label: mode }, ...sslModes] : sslModes;
	const choice = page.field('Mode', uses ? mode : 'require', value => page.edit({ [key]: value }), 'text', modes);
	(dataSourceControl(choice) as HTMLSelectElement).disabled = !uses || inUrl; row(choice);
	general.append(sslNote(page, 'The server is on this computer. The connection to it does not go over a network.'));
	if (protection?.level === 'choose') row(page.button('Connect Without SSL', () => page.edit({ [key]: 'disable' }), false, page.state.restricted));
	if (urlFields.length) general.append(dataSourceNote(document, 'The JDBC URL on General sets what cannot be changed here.'));
	return [general];
}

const sshUnavailable: Record<string, string> = {
	'custom-jdbc': 'SSH and TLS settings for this JDBC source are unavailable here.',
	'dynamodb-local': 'DynamoDB Local is restricted to this computer. SSH and TLS are unavailable in this route.',
	duckdb: 'This local DuckDB file does not use a network tunnel or TLS.', sqlite: 'This local SQLite file does not use a network tunnel or TLS.',
	localdb: 'LocalDB uses a Windows local named pipe. SSH and remote TLS do not apply to this setup preview.',
	h2: 'H2 SSH and TLS settings are unavailable in this connection route.', hsqldb: 'HSQLDB SSH and TLS settings are unavailable in this connection route.',
	derby: 'Apache Derby SSH and TLS settings are unavailable in this connection route.', firebird: 'Firebird SSH and TLS settings are unavailable in this connection route.',
	clickhouse: 'ClickHouse SSH and TLS settings are unavailable in this connection route.', oracle: 'Oracle SSH and SSL connection settings are unavailable.'
};

/** The page SSH/SSL of an engine with an own driver, or undefined for MySQL and MariaDB, whose page is another one. */
export function dataSourceSslPage(page: DataSourcePage): HTMLElement[] | undefined {
	const selected = page.state.selected!, { document } = page;
	if (selected.engine === 'postgresql') return [...sslChoices(page, 'postgresqlTls'), dataSourceNote(document, 'SSH tunnels and client certificates are unavailable here.')];
	if (selected.engine === 'cockroach') return [...sslChoices(page, 'tlsMode'), dataSourceNote(document, 'SSH tunnels, client certificates and Serverless cluster options are unavailable.')];
	if (selected.engine === 'sqlserver') {
		const { general, row } = dataSourceRows(document);
		row(dataSourceCheck(page, 'Trust server certificate', selected.profile.trustServerCertificate === true, on => page.edit({ trustServerCertificate: on })));
		general.append(sslNote(page, 'The connection is encrypted. Unless you trust the certificate of the server here, the server has to show one that the Java runtime vouches for, also on this computer.'),
			dataSourceNote(document, 'Custom trust stores and SSH tunnels are unavailable here.'));
		return [general];
	}
	const text = sshUnavailable[selected.engine];
	return text ? [dataSourceNote(document, text), ...dataSourceWarnings(page)] : undefined;
}
// END ROCKETBRAIN DATA SOURCE FIELDS
