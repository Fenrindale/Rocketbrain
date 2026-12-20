import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN ENDPOINTS WINDOW
// The Endpoints tool window of IntelliJ IDEA 2026.3 (docs/desktop-04260-endpoints-window.md). The original lists the HTTP
// endpoints of OpenAPI and AsyncAPI specifications; without them, and without the Spring support of a licensed IDE, it shows the
// same empty window for every project, which is what was observed and what this draws: the filters Module, Type and Framework,
// the view options behind the eye, a search field, what adding a specification would give, and the HTTP Client part below.
export interface EndpointsHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
}
/** The Settings page that "Configure OpenAPI Specifications…" and "Add OpenAPI specifications" open. */
export const endpointsSettingsPage = 'Languages & Frameworks > OpenAPI Specifications';
export type EndpointsFilter = 'Module' | 'Type' | 'Framework';
export interface EndpointsOptions { compact: boolean; byModule: boolean; libraries: boolean; tests: boolean }
const optionsKey = 'rocketbrain.workbench.endpointsWindow.v1';
const defaults: EndpointsOptions = { compact: true, byModule: true, libraries: false, tests: false };

/** The rows of a filter list as recorded: All is chosen, and the rows that would narrow an empty list are off. */
export function endpointsFilterRows(filter: EndpointsFilter, modules: readonly string[]): RecordedMenuEntry[] {
	const own = filter === 'Module' ? ['External', '-', ...modules] : filter === 'Type' ? ['-', 'API Definition'] : ['-', 'AsyncAPI Specification', 'OpenAPI Specification'];
	return [{ title: 'All', checked: true, run: () => undefined }, { title: 'Select...' }, ...own.map(title => title === '-' ? '-' as const : { title })];
}
/** The view options behind the eye button, with the marks the original showed first. */
export function endpointsOptionRows(options: EndpointsOptions, toggle: (name: keyof EndpointsOptions) => void): RecordedMenuEntry[] {
	const row = (title: string, name: keyof EndpointsOptions) => ({ title, checked: options[name], stay: true, run: () => toggle(name) });
	return [{ caption: 'Layout' }, row('Compact List Items', 'compact'), row('Group by Module', 'byModule'),
		{ caption: 'Filter' }, row('Show From Libraries', 'libraries'), row('Show From Tests', 'tests')];
}
function savedOptions(text: string | null): EndpointsOptions {
	try {
		const value = JSON.parse(text ?? '{}');
		return Object.fromEntries(Object.entries(defaults).map(([name, fallback]) => [name, typeof value?.[name] === 'boolean' ? value[name] : fallback])) as unknown as EndpointsOptions;
	} catch { return { ...defaults }; }
}

export function createEndpointsWindow(host: EndpointsHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-ep');
	const options = savedOptions(host.read(optionsKey)), keep = () => host.write(optionsKey, JSON.stringify(options));
	const settings = () => void host.run('rocketbrain.desktop.settingsDialog', { page: endpointsSettingsPage }).catch(host.say);
	const below = (button: HTMLElement) => { const box = button.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2 }; };
	const modules = async () => ((await host.run<{ name: string }[]>('rocketbrain.project.findModules')) ?? []).map(item => item.name).filter(name => typeof name === 'string');

	// The filters, each a button with its name and an arrow that opens its list, and the eye at the right end.
	const bar = gitPart(document, 'div', 'rb-ep-bar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Endpoints filters');
	for (const filter of ['Module', 'Type', 'Framework'] as const) {
		const button = gitPart(document, 'button', 'rb-ep-filter'); button.type = 'button'; button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-label', `${filter}: All`);
		button.append(gitPart(document, 'span', '', filter), gitPart(document, 'span', 'codicon codicon-chevron-down'));
		button.addEventListener('click', () => void (filter === 'Module' ? modules() : Promise.resolve([])).then(names => host.menu(below(button), filter, endpointsFilterRows(filter, names))).catch(host.say));
		bar.append(button);
	}
	const eye = gitButton(document, 'eye', 'Options', button => host.menu(below(button), 'Options', endpointsOptionRows(options, name => { options[name] = !options[name]; keep(); })), 'rb-ep-eye');
	eye.setAttribute('aria-haspopup', 'menu'); bar.append(eye);
	const search = gitPart(document, 'div', 'rb-ep-search'), field = gitPart(document, 'input', 'rb-ep-search-field');
	field.type = 'text'; field.setAttribute('aria-label', 'Search'); search.append(gitPart(document, 'span', 'codicon codicon-search'), field);

	// Without a specification the list is empty and says what one would bring.
	const blank = gitPart(document, 'div', 'rb-ep-blank'), first = gitPart(document, 'div', 'rb-ep-blank-line');
	const add = gitPart(document, 'button', 'rb-ep-link', 'Add OpenAPI specifications'); add.type = 'button'; add.addEventListener('click', settings);
	first.append(add, gitPart(document, 'span', '', '\u00a0to enable:'));
	const gains = ['Search everywhere for URLs', 'Auto-completion for URLs', 'Auto-completion for request body'].map(text => gitPart(document, 'div', 'rb-ep-blank-line rb-ep-gain', `— ${text}`));
	// The help link opens a web page in the original; Rocketbrain has no page of its own for it, so it is shown off.
	const help = gitPart(document, 'div', 'rb-ep-blank-line rb-ep-help'), helpLink = gitPart(document, 'span', 'rb-ep-link rb-ep-off', 'OpenAPI specifications');
	helpLink.setAttribute('aria-disabled', 'true'); help.append(gitPart(document, 'span', 'codicon codicon-question'), helpLink);
	blank.append(first, ...gains, help);
	const list = gitPart(document, 'div', 'rb-ep-list'); list.append(blank);

	// The part below shows the requests of the chosen endpoint; HTTP Client is its first tab and the others are off.
	const lower = gitPart(document, 'div', 'rb-ep-lower'), tabs = gitPart(document, 'div', 'rb-ep-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Endpoint details');
	for (const [index, title] of ['HTTP Client', 'OpenAPI', 'Documentation', 'Examples'].entries()) {
		const tab = gitPart(document, 'button', `rb-ep-tab${index ? '' : ' rb-selected'}`, title); tab.type = 'button'; tab.setAttribute('role', 'tab');
		tab.setAttribute('aria-selected', String(!index)); tab.disabled = index > 0; tabs.append(tab);
	}
	lower.append(tabs, gitPart(document, 'div', 'rb-ep-lower-blank', 'Select HTTP endpoints to view HTTP requests'));
	node.append(bar, search, list, lower);

	let header: HTMLButtonElement | undefined;
	const configure = gitButton(document, 'settings-gear', 'Configure OpenAPI Specifications…', settings, 'rb-ep-configure');
	return {
		node, configure: settings, get options() { return { ...options }; },
		// Runs whenever the tool window headers are drawn with their Options button: the window's own button goes before Options and Hide.
		update(button: HTMLButtonElement, shown: boolean, pane: () => HTMLElement | undefined) {
			const title = button.parentElement;
			if (!shown || !title) { if (header === button) { configure.remove(); header = undefined; } return; }
			header = button; if (configure.nextSibling !== button) title.insertBefore(configure, button);
			const own = pane(); if (own && node.parentElement !== own) { own.classList.add('rb-gitw-body'); own.append(node); }
		},
		dispose() { configure.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN ENDPOINTS WINDOW
