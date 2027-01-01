import { dataSourceCheck, dataSourceFixedCheck, dataSourceNote, dataSourceOnly, dataSourceRows, dataSourceWarnings, type DataSourcePage } from './rocketbrainDataSourceFields.js';
import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import { showSshConfigurations } from './rocketbrainSshConfigurations.js';

// BEGIN ROCKETBRAIN DATA SOURCE NETWORK
// The page SSH/SSL of Data Sources and Drivers: one form for every engine, in the order of orig-dg/pages-0497c/*-ssl*.png. What belongs to a box is off
// while the box is. The extension says what an engine and its driver can do (src/db/data-source-network-page.js, docs/desktop-05780-ssh-tunnels.md).

const withoutNetwork: Record<string, string> = {
	'dynamodb-local': 'DynamoDB Local runs on this computer only. It needs no SSH tunnel and no SSL.', duckdb: 'DuckDB opens a file of this computer. It needs no SSH tunnel and no SSL.',
	sqlite: 'SQLite opens a file of this computer. It needs no SSH tunnel and no SSL.', localdb: 'LocalDB uses a named pipe of this computer. It needs no SSH tunnel and no SSL.'
};
const createSsh = '<create configuration>', truststores = 'The certificates of the Java runtime are used unless a CA file is chosen. This cannot be changed yet.';

/** The data sources whose settings can be taken over, in a list at the button. */
function networkCopies(document: Document, button: HTMLButtonElement, label: string, sources: readonly { id: string; name: string }[], copy: (id: string) => void): HTMLElement {
	const box = gitPart(document, 'div', 'rb-datasources-choice-box rb-datasources-copies'); let menu: HTMLElement | undefined;
	const beside = (event: Event) => { if (!box.contains(event.target as Node)) close(false); };
	const close = (isBack = true) => { menu?.remove(); menu = undefined; document.removeEventListener('pointerdown', beside, true); button.setAttribute('aria-expanded', 'false'); if (isBack) button.focus(); };
	button.disabled ||= !sources.length; button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false'); box.append(button);
	button.addEventListener('click', () => {
		if (menu) { close(); return; }
		menu = gitPart(document, 'div', 'rb-datasources-choice-menu'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', label);
		const items = sources.map(({ id, name }) => { const item = gitPart(document, 'button', 'rb-datasources-choice-item', name); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.addEventListener('click', () => { close(); copy(id); }); return item; });
		menu.append(...items);
		menu.addEventListener('keydown', event => {
			const at = items.indexOf(document.activeElement as HTMLButtonElement);
			if (event.key === 'Escape') close(); else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); else if (event.key === 'Enter' || event.key === ' ') items[at]?.click(); else return;
			event.preventDefault(); event.stopPropagation();
		});
		box.append(menu); document.addEventListener('pointerdown', beside, true); button.setAttribute('aria-expanded', 'true'); items[0]?.focus();
	});
	return box;
}

export function dataSourceNetworkPage(page: DataSourcePage): HTMLElement[] {
	const { document, state } = page, { engine, network, protection } = state.selected!;
	if (!network) return [dataSourceNote(document, withoutNetwork[engine] ?? 'This data source has no SSH and SSL settings.'), ...dataSourceWarnings(page)];
	type Part = 'tunnel' | 'tls';
	const waiting = () => (page.pending.network ?? {}) as Partial<Record<Part, Record<string, unknown>>>, isOff = !network.applies || state.restricted;
	const keep = (part: Part, values: Record<string, unknown>) => { page.pending.network = { ...waiting(), [part]: { ...waiting()[part], ...values } }; page.touched(); };
	const set = (part: Part, values: Record<string, unknown>) => { keep(part, values); page.edit({}); };
	const copy = (part: Part, id: string) => page.edit({ network: { ...waiting(), copy: { id, part } } });
	const tunnel = { on: false, configuration: '', localPort: 0, ...network.tunnel, ...waiting().tunnel }, tls = { on: false, mode: 'require', ca: '', cert: '', key: '', modes: [{ value: 'require', label: 'Require' }], ...network.tls, ...waiting().tls };
	const inputOf = (field: HTMLElement) => field.children[1] as HTMLInputElement | HTMLSelectElement, off = (field: HTMLElement, isDisabled: boolean, why = '') => { inputOf(field).disabled = isDisabled; if (why) field.title = why; return field; };

	const ssh = dataSourceRows(document); ssh.general.classList.add('rb-datasources-ssh');
	const configurations = network.configurations ?? [], first = configurations[0]?.id ?? '';
	ssh.row(dataSourceCheck(page, 'Use SSH tunnel', tunnel.on, on => set('tunnel', { on, ...on && !tunnel.configuration && first && { configuration: first } }), isOff));
	const list = page.field('SSH configuration', tunnel.configuration, value => { if (value) set('tunnel', { configuration: value }); else void configure(true); }, 'text', [{ value: '', label: createSsh }, ...configurations.map(({ id, label }) => ({ value: id, label }))]);
	const configure = async (isNew = false) => {
		const chosen = await showSshConfigurations(page.dialogs, { run: request => page.run('rocketbrain.ssh.configurations', request), pickFile: page.pickFile, chosen: tunnel.configuration, isNew });
		if (chosen && chosen !== tunnel.configuration) set('tunnel', { configuration: chosen, on: true });
		else if (chosen === undefined) inputOf(list).value = tunnel.configuration;
		else page.refresh();
	};
	const more = page.button('…', () => void configure(), false, isOff || !tunnel.on); more.title = 'SSH Configurations'; more.setAttribute('aria-label', 'SSH Configurations'); more.classList.add('rb-datasources-more');
	const copySsh = gitButton(document, 'copy', 'Copy SSH settings from another data source', () => {}); copySsh.disabled = isOff;
	ssh.row(off(list, isOff || !tunnel.on), more).append(networkCopies(document, copySsh, 'Copy SSH settings from', (network.copies ?? []).filter(item => item.tunnel), id => copy('tunnel', id)));
	const port = off(page.field('Local port', tunnel.localPort ? String(tunnel.localPort) : '', value => keep('tunnel', { localPort: value.trim() ? Number(value) : 0 })), isOff || !tunnel.on);
	(inputOf(port) as HTMLInputElement).placeholder = '<Dynamic>'; ssh.row(port).classList.add('rb-datasources-local-port');
	if (tunnel.problem) ssh.general.append(dataSourceNote(document, tunnel.problem));
	if (!network.applies) ssh.general.append(dataSourceNote(document, 'This data source is a database of this computer. It needs no SSH tunnel and no SSL.'));

	const ssl = dataSourceRows(document); ssl.general.classList.add('rb-datasources-ssl');
	const hasTls = Boolean(network.tls) && !isOff, fixed = network.tls?.fixed ?? [], isFixed = (key: string) => !hasTls || !tls.on || fixed.includes(key);
	const head = ssl.row(dataSourceCheck(page, 'Use SSL', tls.on, on => set('tls', { on }), !hasTls || fixed.includes('on'))); head.classList.add('rb-datasources-ssl-head');
	if (tls.on) { const link = gitPart(document, 'button', 'rb-datasources-link', 'Copy from…'); link.type = 'button'; link.disabled = !hasTls; head.append(networkCopies(document, link, 'Copy SSL settings from', (network.copies ?? []).filter(item => item.tls), id => copy('tls', id))); }
	const file = (label: string, key: 'ca' | 'cert' | 'key', title: string, isDisabled: boolean, why = '') => {
		const field = off(page.field(label, tls[key], value => keep('tls', { [key]: value.trim() })), isDisabled, why);
		const pick = gitButton(document, 'folder', title, () => { void page.pickFile(title).then(path => { if (path) set('tls', { [key]: path }); }); }); pick.disabled = isDisabled;
		ssl.row(field, pick).classList.add('rb-datasources-file-row'); return inputOf(field) as HTMLInputElement;
	};
	const authority = file('CA file', 'ca', 'Select CA File', isFixed('ca')); if (tls.on && tls.mode !== 'require') authority.placeholder = engine.startsWith('m') ? 'Certificates of this program' : 'Certificates of the Java runtime';
	const stores = gitPart(document, 'div', 'rb-datasources-stores'); stores.append(gitPart(document, 'span', 'rb-datasources-field-label', 'Use truststore'), ...['IDE', 'Java', 'System'].map(name => dataSourceFixedCheck(page, name, true, truststores))); stores.classList.toggle('rb-datasources-off', !hasTls || !tls.on); ssl.row(stores);
	const takes = network.tls?.takesCertificate === true, noClient = hasTls && !takes ? 'The driver of this engine takes no client certificate as a file.' : '';
	file('Client certificate file', 'cert', 'Select Client Certificate File', isFixed('cert') || !takes, noClient);
	file('Client key file', 'key', 'Select Client Key File', isFixed('key') || !takes, noClient);
	const secret = off(page.field('Client key password', String(waiting().tls?.keyPassword ?? ''), value => keep('tls', { keyPassword: value }), 'password'), isFixed('key') || !takes, noClient);
	(inputOf(secret) as HTMLInputElement).placeholder = network.tls?.hasKeyPassword ? '<hidden>' : ''; (inputOf(secret) as HTMLInputElement).autocomplete = 'off';
	const save = dataSourceOnly(page, 'Save', 'forever', 'Forever'); save.title = 'The secret storage of the system keeps it.'; ssl.row(secret, save).classList.add('rb-datasources-key-password');
	ssl.row(off(page.field('Mode', tls.mode, value => set('tls', { mode: value }), 'text', tls.modes), isFixed('mode'))).classList.add('rb-datasources-ssl-mode');
	if (network.tls?.serverName !== undefined && tls.on) ssl.row(off(page.field('Certificate DNS name', String(tls.serverName ?? ''), value => keep('tls', { serverName: value.trim() })), isFixed('mode'), 'The name on the certificate of the server, which the address in Host is not'));
	for (const text of [network.note, network.tls?.note]) if (text) ssl.general.append(dataSourceNote(document, text));
	if (network.applies) ssl.general.append(dataSourceWarnings(page)[0] ?? dataSourceNote(document, protection?.text ?? 'The server is on this computer. The connection to it does not go over a network.'));
	if (protection?.level === 'choose') ssl.row(page.button('Connect Without SSL', () => set('tls', { on: false }), false, state.restricted));
	return [ssh.general, ssl.general];
}
// END ROCKETBRAIN DATA SOURCE NETWORK
