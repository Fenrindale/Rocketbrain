import { gitButton, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN MIGRATION MAPS
// Refactor > Migrate Packages and Classes: what a map is run on, and the windows that make one. The positions are those of
// orig-idea/pages-0326 (migrun1, newmig, newmig-add). src/java/migration-windows.js reads and writes the maps.

export interface MigrationRule { kind: 'package' | 'class'; from: string; to: string }
export interface MigrationMap { name: string; description: string; rules: MigrationRule[]; isOwn?: boolean }
export interface MigrationRunRequest { name: string; description: string; isOwn?: boolean; scopes: { id: string; label: string; off?: boolean }[] }
export interface MigrationRunAnswer { action: 'run' | 'copy' | 'edit' | 'remove'; scope?: string }
export interface MigrationMapRequest { title: string; map?: MigrationMap; maps: MigrationMap[]; taken: string[] }
export interface MigrationMapsHost { dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>; command(id: string, run: (request: any) => unknown): void }

const migrationName = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*(?:\.[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*)*$/u;
const migrationKinds = { package: 'Package', class: 'Class' } as const;
const migrationLink = (document: Document, label: string, run: () => void) => {
	const link = gitPart(document, 'button', 'rb-migration-link', label); link.type = 'button'; link.addEventListener('click', run); return link;
};
const migrationLine = (document: Document, label: string, control: HTMLElement, className: string) => {
	const line = gitPart(document, 'label', `rb-migration-line ${className}`); line.append(gitPart(document, 'span', '', label), control); return line;
};

/** The names of one's own maps for the menu, each once. */
export function ownMigrationNames(value: unknown): string[] {
	return [...new Set<string>((Array.isArray(value) ? value : []).map(item => typeof item?.name === 'string' ? item.name.trim() : '').filter(Boolean))];
}

export function showMigrationRun(host: MigrationMapsHost['dialogs'], request: MigrationRunRequest): Promise<MigrationRunAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<MigrationRunAnswer>(host, { title: 'Package and Class Migration', width: 533, ok: 'Run', help: true }, (body, frame) => {
		const head = gitPart(document, 'div', 'rb-migration-head'), links = gitPart(document, 'span', 'rb-migration-links'), scope = gitPart(document, 'select', 'rb-dialog-input');
		if (request.isOwn) links.append(migrationLink(document, 'Edit…', () => frame.finish({ action: 'edit' })), migrationLink(document, 'Remove', () => frame.finish({ action: 'remove' })));
		links.append(migrationLink(document, 'Duplicate and edit…', () => frame.finish({ action: 'copy' }))); head.append(gitPart(document, 'span', 'rb-migration-name', request.name), links);
		for (const item of request.scopes) { const option = gitPart(document, 'option', '', item.label); option.value = item.id; option.disabled = item.off === true; scope.append(option); }
		scope.setAttribute('aria-label', 'Scope'); body.append(head, migrationLine(document, 'Scope:', scope, 'rb-migration-scope'), gitPart(document, 'p', 'rb-migration-text', request.description));
		return { focus: scope, read: () => ({ action: 'run', scope: scope.value }) };
	});
}

function askMigrationRule(host: MigrationMapsHost['dialogs'], rule?: MigrationRule): Promise<MigrationRule | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<MigrationRule>(host, { title: 'Edit Class/Package Migration Rule', width: 403 }, (body, frame) => {
		const kinds = gitPart(document, 'div', 'rb-migration-kinds'), forPackage = gitChoice(document, 'radio', 'Package', rule?.kind !== 'class', 'rb-migration-kind'), forClass = gitChoice(document, 'radio', 'Class', rule?.kind === 'class', 'rb-migration-kind');
		const from = gitInput(document, rule?.from, 'Old name'), to = gitInput(document, rule?.to, 'New name');
		kinds.setAttribute('role', 'radiogroup'); kinds.append(forPackage.row, forClass.row); body.append(kinds, migrationLine(document, 'Old name:', from, 'rb-migration-rule'), migrationLine(document, 'New name:', to, 'rb-migration-rule'));
		const names = () => [from.value.trim(), to.value.trim()], check = () => { frame.accept.disabled = !names().every(name => name.length < 1000 && migrationName.test(name)); };
		for (const input of [from, to]) input.addEventListener('input', check); check();
		return { focus: from, read: () => ({ kind: forClass.input.checked ? 'class' : 'package', from: names()[0], to: names()[1] }) };
	});
}

export function showMigrationMap(host: MigrationMapsHost['dialogs'], request: MigrationMapRequest): Promise<MigrationMap | undefined> {
	const document = host.root.ownerDocument; let rules = (request.map?.rules ?? []).map(item => ({ ...item })), at = rules.length ? 0 : -1;
	return gitDialog<MigrationMap>(host, { title: request.title, width: 648, height: 511, ok: 'Save' }, (body, frame) => {
		const name = gitInput(document, request.map?.name, 'Map name'), text = gitPart(document, 'textarea', 'rb-dialog-input'), box = gitPart(document, 'div', 'rb-migration-box'), bar = gitPart(document, 'div', 'rb-migration-tools'), table = gitPart(document, 'div', 'rb-migration-table');
		text.value = request.map?.description ?? ''; text.setAttribute('aria-label', 'Map description'); text.spellcheck = false;
		table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', 'Rules'); table.tabIndex = 0; bar.setAttribute('role', 'toolbar');
		const check = () => {
			const value = name.value.trim(), isTaken = request.taken.includes(value);
			frame.accept.disabled = !value || isTaken || value.length > 200; frame.say(isTaken ? `There is a map '${value}' already.` : undefined);
		};
		const ask = async (index?: number) => {
			const next = await askMigrationRule(host, index === undefined ? undefined : rules[index]);
			if (next && index === undefined) { rules.push(next); at = rules.length - 1; } else if (next) rules[index!] = next;
			draw(); table.focus();
		};
		const shift = (step: number) => { const [row] = rules.splice(at, 1); at += step; rules.splice(at, 0, row); draw(); table.focus(); };
		const drop = () => { rules.splice(at, 1); at = Math.min(at, rules.length - 1); draw(); table.focus(); };
		const add = gitButton(document, 'add', 'Add', () => void ask()), remove = gitButton(document, 'remove', 'Remove', drop), change = gitButton(document, 'edit', 'Edit', () => void ask(at));
		const up = gitButton(document, 'arrow-up', 'Up', () => shift(-1)), down = gitButton(document, 'arrow-down', 'Down', () => shift(1)); bar.append(add, remove, change, up, down);
		const mark = () => {
			remove.disabled = change.disabled = at < 0; up.disabled = at <= 0; down.disabled = at < 0 || at >= rules.length - 1;
			table.querySelectorAll('[role=option]').forEach((line, index) => { line.setAttribute('aria-selected', String(index === at)); if (index === at) line.scrollIntoView?.({ block: 'nearest' }); });
		};
		const cells = (values: readonly string[]) => values.map(value => { const cell = gitPart(document, 'span', 'rb-migration-cell', value); cell.title = value; return cell; });
		const draw = () => {
			table.replaceChildren(...rules.map((rule, index) => {
				const line = gitPart(document, 'div', 'rb-migration-row'); line.setAttribute('role', 'option'); line.append(...cells([migrationKinds[rule.kind], rule.from, rule.to]));
				line.addEventListener('mousedown', () => { at = index; mark(); }); line.addEventListener('dblclick', () => void ask(index)); return line;
			}));
			if (!rules.length) table.append(gitPart(document, 'div', 'rb-migration-empty', 'Nothing to show'));
			mark();
		};
		table.addEventListener('keydown', event => {
			const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
			if (step && rules.length) { at = Math.max(0, Math.min(rules.length - 1, at + step)); mark(); } else if (event.key === 'Delete' && at >= 0) drop(); else if (event.key === 'Insert') void ask(); else return;
			event.preventDefault(); event.stopPropagation();
		});
		// The maps that can be taken over.
		const copy = migrationLink(document, request.map?.name ?? 'Copy an existing', () => {
			const place = copy.getBoundingClientRect(), take = (map: MigrationMap) => {
				copy.textContent = map.name; name.value = map.name; text.value = map.description; rules = map.rules.map(item => ({ ...item })); at = rules.length ? 0 : -1; draw(); check(); name.focus();
			};
			host.menu?.({ x: place.left, y: place.bottom + 2 }, 'Copy an existing', request.maps.map(map => ({ title: map.name, run: () => take(map) })));
		});
		copy.classList.add('rb-migration-copy'); copy.setAttribute('aria-haspopup', 'menu');
		const head = migrationLine(document, 'Map name:', name, 'rb-migration-map'), columns = gitPart(document, 'div', 'rb-migration-columns');
		head.append(copy); columns.append(...cells(['Type', 'Old name', 'New name'])); box.append(bar, columns, table);
		body.append(head, migrationLine(document, 'Map description:', text, 'rb-migration-about'), box); name.addEventListener('input', check); draw(); check();
		return { focus: name, read: () => ({ name: name.value.trim(), description: text.value, rules }) };
	});
}

export function connectMigrationMaps(host: MigrationMapsHost): void {
	host.command('rocketbrain.desktop.migration.run', (request?: MigrationRunRequest) => { if (!request?.name || !Array.isArray(request.scopes)) throw new Error('Choose a migration map.'); return showMigrationRun(host.dialogs, request); });
	host.command('rocketbrain.desktop.migration.map', (request?: MigrationMapRequest) => { if (!Array.isArray(request?.maps) || !Array.isArray(request.taken)) throw new Error('Choose a migration map.'); return showMigrationMap(host.dialogs, request); });
}
// END ROCKETBRAIN MIGRATION MAPS
