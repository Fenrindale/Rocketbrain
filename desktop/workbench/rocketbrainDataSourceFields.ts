import type { DataSourceDialogState } from './rocketbrainDataSourceDialogState.js';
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
