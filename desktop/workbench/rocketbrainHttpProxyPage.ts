// BEGIN ROCKETBRAIN HTTP PROXY PAGE
// Appearance & Behavior > System Settings > HTTP Proxy as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-idea/settings-http-proxy-0265.png and .json, the same page with Manual proxy configuration and with Auto-detect proxy
// settings chosen in -manual-0265.png and .json and -auto-0265.png, orig-dg/settings-http-proxy-0265.png and .json).
// Three choices in a column. Auto-detect proxy settings has the system settings link at the right of its line and, under it,
// the proxy configuration file box with its address field and Clear Passwords. Manual proxy configuration has HTTP and SOCKS,
// Host name, Port number and No proxy for with an example under it, then Proxy authentication with Login, Password and
// Remember. Check Connection ends the page. The controls under a choice are on only while it is chosen.
// The choices and the manual rows are the editor's proxy settings: No proxy turns the proxy off for extensions
// (http.proxySupport off) and clears http.proxy; Auto-detect leaves both to the system; Manual writes http.proxy as
// scheme://host:port and http.noProxy as a list. The configuration file, the passwords, the authentication rows, the system
// settings link and Check Connection have no Rocketbrain behavior and stay off.
export type ProxyMode = 'none' | 'auto' | 'manual';
export interface ProxyAddress { scheme: 'http' | 'socks'; host: string; port: number }
interface HttpProxyContext {
	content: HTMLElement; java: boolean;
	// The value with the dialog's pending change, and the value saved in the settings.
	value(key: string): unknown; saved(key: string): unknown;
	stage(key: string, value: unknown): void;
}

// http.proxy as the manual rows show it; a value that is no address of a host gives nothing.
export function parseProxy(value: unknown): ProxyAddress | undefined {
	const text = typeof value === 'string' ? value.trim() : '';
	if (!text) return undefined;
	const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(?:[^@/]*@)?(\[[^\]]+\]|[^:/?#]+)(?::(\d{1,5}))?\/?$/i.exec(text);
	if (!match) return undefined;
	const scheme = /^socks/i.test(match[1] ?? '') ? 'socks' : 'http';
	const port = match[3] === undefined ? (scheme === 'socks' ? 1080 : 80) : Number(match[3]);
	return port <= 65535 ? { scheme, host: match[2], port } : undefined;
}
export function proxyUrl(address: ProxyAddress): string {
	return `${address.scheme === 'socks' ? 'socks5' : 'http'}://${address.host.trim()}:${address.port}`;
}
export function proxyMode(support: unknown, proxy: unknown): ProxyMode {
	if (support === 'off') return 'none';
	return parseProxy(proxy) ? 'manual' : 'auto';
}
export function noProxyList(text: string): string[] {
	return [...new Set(text.split(/[,;]/).map(item => item.trim()).filter(Boolean))];
}

export function createHttpProxyPage(host: any, ctx: HttpProxyContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	// The choice and the manual rows as typed while the dialog is open; Manual stays chosen while its host name is empty.
	let chosen: ProxyMode | undefined;
	let address: ProxyAddress | undefined;
	let noProxyText: string | undefined;
	const mode = (): ProxyMode => chosen ?? proxyMode(ctx.value('http.proxySupport'), ctx.value('http.proxy'));
	const typed = (): ProxyAddress => address ??= parseProxy(ctx.value('http.proxy')) ?? { scheme: 'http', host: '', port: 80 };
	const exceptions = (): string => noProxyText ??= (Array.isArray(ctx.value('http.noProxy')) ?
		(ctx.value('http.noProxy') as unknown[]).map(String).join(', ') : '');
	const commit = () => {
		const now = mode(), saved = String(ctx.saved('http.proxySupport') ?? 'override');
		ctx.stage('http.proxySupport', now === 'none' ? 'off' : saved === 'off' ? '' : saved);
		const where = typed();
		ctx.stage('http.proxy', now === 'manual' && where.host.trim() ? proxyUrl(where) : '');
		const savedList = ctx.saved('http.noProxy');
		ctx.stage('http.noProxy', now === 'manual' ? noProxyList(exceptions()) : Array.isArray(savedList) ? savedList : []);
	};
	const page = {
		controls: new Map<string, HTMLElement>(),
		render: () => render(),
		// Revert changes and Apply read the settings again.
		reset: () => { chosen = undefined; address = undefined; noProxyText = undefined; },
		// A choice other than the saved one is a change of the page even before a row is typed (Manual proxy configuration in
		// orig-idea/settings-http-proxy-manual-0265.png has Revert changes by the title).
		changed: () => chosen !== undefined && chosen !== proxyMode(ctx.saved('http.proxySupport'), ctx.saved('http.proxy')),
	};
	const radio = (group: string, value: string, label: string, checked: boolean, enabled: boolean, onPick: () => void) => {
		const line = element('label', 'rb-proxy-choice'); line.dataset.choice = value;
		const input = element('input', ''); input.type = 'radio'; input.name = group; input.value = value;
		input.checked = checked; input.disabled = !enabled;
		input.addEventListener('change', () => { if (input.checked) onPick(); });
		const text = element('span', 'rb-proxy-name'); text.textContent = label;
		line.append(input, text);
		return line;
	};
	const check = (className: string, label: string) => {
		const line = element('label', `rb-proxy-check ${className}`);
		const input = element('input', ''); input.type = 'checkbox'; input.disabled = true;
		const text = element('span', 'rb-proxy-name'); text.textContent = label;
		line.append(input, text);
		return line;
	};
	const field = (className: string, label: string, kind: 'text' | 'number' | 'password', value: string, enabled: boolean,
		onInput?: (value: string) => void) => {
		const name = element('span', `rb-proxy-label ${className}-label`); name.textContent = label;
		const input = element('input', `rb-settings-input rb-proxy-field ${className}`); input.type = kind;
		input.value = value; input.disabled = !enabled; input.setAttribute('aria-label', label.replace(/:$/, ''));
		if (kind === 'number') { input.min = '0'; input.max = '65535'; input.step = '1'; }
		if (onInput) input.addEventListener('input', () => onInput(input.value));
		return [name, input] as const;
	};
	const button = (className: string, label: string) => {
		const item = element('button', `rb-clone-button rb-proxy-button ${className}`); item.type = 'button';
		item.textContent = label; item.disabled = true;
		return item;
	};
	const comment = (className: string, text: string) => {
		const item = element('div', `rb-proxy-comment ${className}`); item.textContent = text;
		return item;
	};
	const render = () => {
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading');
		heading.textContent = 'Appearance & Behavior › System Settings › HTTP Proxy';
		content.append(heading);
		const root = element('div', 'rb-proxy-page'); root.dataset.mode = ctx.java ? 'java' : 'database';
		root.setAttribute('role', 'group'); root.setAttribute('aria-label', 'HTTP Proxy');
		const now = mode(), manual = now === 'manual', where = typed();
		// Drawn first, so that the pending change finds the new title for Revert changes.
		const pick = (next: ProxyMode) => () => { chosen = next; render(); commit(); };
		const none = radio('rb-proxy-mode', 'none', 'No proxy', now === 'none', true, pick('none'));
		const auto = radio('rb-proxy-mode', 'auto', 'Auto-detect proxy settings', now === 'auto', true, pick('auto'));
		// Opens the system's proxy settings in the originals; Rocketbrain has no such link.
		const system = element('button', 'rb-settings-link rb-proxy-system'); system.type = 'button';
		system.textContent = 'System proxy settings…'; system.disabled = true;
		const pac = check('rb-proxy-pac', 'Automatic proxy configuration URL:');
		const [, pacField] = field('rb-proxy-pac-url', 'Automatic proxy configuration URL:', 'text', '', false);
		pacField.setAttribute('aria-label', 'Proxy configuration file address');
		const pacComment = comment('rb-proxy-pac-comment', 'Like https://example.com/wpad.pac');
		const clear = button('rb-proxy-clear', 'Clear Passwords');
		const manualChoice = radio('rb-proxy-mode', 'manual', 'Manual proxy configuration', manual, true, pick('manual'));
		const kind = (scheme: ProxyAddress['scheme']) => () => { typed().scheme = scheme; render(); commit(); };
		const http = radio('rb-proxy-kind', 'http', 'HTTP', where.scheme === 'http', manual, kind('http'));
		const socks = radio('rb-proxy-kind', 'socks', 'SOCKS', where.scheme === 'socks', manual, kind('socks'));
		http.classList.add('rb-proxy-http'); socks.classList.add('rb-proxy-socks');
		const hostRow = field('rb-proxy-host', 'Host name:', 'text', where.host, manual, value => { typed().host = value; commit(); });
		const portRow = field('rb-proxy-port', 'Port number:', 'number', String(where.port), manual, value => {
			const port = Number(value);
			if (/^\d{1,5}$/.test(value.trim()) && port <= 65535) { typed().port = port; commit(); }
		});
		const exceptionRow = field('rb-proxy-exceptions', 'No proxy for:', 'text', exceptions(), manual,
			value => { noProxyText = value; commit(); });
		const exceptionComment = comment('rb-proxy-exceptions-comment', 'Like *.example.com, 192.168.*');
		const authentication = check('rb-proxy-authentication', 'Proxy authentication');
		const login = field('rb-proxy-login', 'Login:', 'text', '', false);
		const password = field('rb-proxy-password', 'Password:', 'password', '', false);
		const remember = check('rb-proxy-remember', 'Remember');
		const connection = button('rb-proxy-connection', 'Check Connection');
		// A search result for one of the proxy settings opens the page on its control.
		page.controls.set('http.proxySupport', [none, auto, manualChoice][['none', 'auto', 'manual'].indexOf(now)].querySelector('input')!);
		page.controls.set('http.proxy', hostRow[1]); page.controls.set('http.noProxy', exceptionRow[1]);
		auto.classList.add('rb-proxy-auto'); none.classList.add('rb-proxy-none'); manualChoice.classList.add('rb-proxy-manual');
		root.append(none, auto, system, pac, pacField, pacComment, clear, manualChoice, http, socks, ...hostRow, ...portRow,
			...exceptionRow, exceptionComment, authentication, ...login, ...password, remember, connection);
		content.append(root);
	};
	return page;
}
// END ROCKETBRAIN HTTP PROXY PAGE
