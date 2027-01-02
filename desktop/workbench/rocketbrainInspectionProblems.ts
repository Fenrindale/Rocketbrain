import { URI } from '../../base/common/uri.js';
import { IModelService } from '../../editor/common/services/model.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IMarkerService } from '../../platform/markers/common/markers.js';
import { problemRows } from '../contrib/markers/browser/markersModel.js';

// BEGIN ROCKETBRAIN INSPECTION PROBLEMS
// What the inspection profile does to the problems of the tools (Settings > Editor > Inspections). Every problem passes through the marker
// service before the editor, the Problems window and the analysis widget show it. There a problem that belongs to an inspection loses its
// place when the inspection is off for the file, and otherwise gets the severity the profile gives it. src/inspections sends the table.

type ProblemLevel = 'error' | 'warning' | 'info' | 'none';
// How much of a file is examined (the summary of the analysis widget): nothing, only whether the text can be read, or everything.
export type HighlightLevel = 'none' | 'syntax' | 'all';
interface ProblemState { readonly on: boolean; readonly shown: ProblemLevel; readonly look: string }
interface ProblemRow extends ProblemState { readonly name: string; readonly scopes?: readonly (ProblemState & { readonly name: string })[] }
export interface ProblemTable {
	// The inspection of each problem: "java:268435844", "script:6133", "import:6133", "sql:sql.name.table" …
	readonly problems: Readonly<Record<string, string>>;
	readonly rows: Readonly<Record<string, ProblemRow>>;
	readonly scoped: boolean;
}
interface ProblemMarker { code?: string | { value: string }; severity: number; source?: string; tags?: number[]; startLineNumber: number; [key: string]: unknown }
interface ProblemMarkers {
	changeOne(owner: string, resource: URI, data: ProblemMarker[], options?: unknown): void;
	changeAll(owner: string, data: { resource: URI; marker: ProblemMarker }[]): void;
	read(filter?: object): (ProblemMarker & { owner: string; resource: URI })[];
}
interface ProblemContext {
	// The text of a line of an open file.
	line(resource: URI, line: number): string | undefined;
	// The scopes each file is in, by address.
	scopes(addresses: string[]): Promise<Record<string, string[]> | undefined>;
}

const problemSeverity: Readonly<Record<ProblemLevel, number>> = { error: 8, warning: 4, info: 2, none: 1 };
const problemFamilies: readonly (readonly [RegExp, string])[] = [[/^Java$/u, 'java'], [/^(?:ts|js)$/u, 'script'], [/^(?:css|scss|less)$/u, 'css'], [/^jsonc?$/u, 'json'],
	[/^Rocketbrain SQL/u, 'sql'], [/^Rocketbrain$/u, 'own']];
const problemCode = (marker: Pick<ProblemMarker, 'code'>): string => typeof marker.code === 'object' && marker.code ? marker.code.value : marker.code ?? '';
// The Markdown tools do not say their name; their codes begin with "link.".
export const problemFamily = (marker: Pick<ProblemMarker, 'code' | 'source'>): string | undefined => marker.source === undefined ? /^link\./u.test(problemCode(marker)) ? 'markdown' : undefined
	: problemFamilies.find(([test]) => test.test(marker.source!))?.[1];

// Whether a line is part of an import: it starts one, or stands in the braces of one that began further up.
export function inImport(line: (number: number) => string | undefined, at: number): boolean {
	for (let number = at; number > 0 && at - number < 200; number--) {
		const text = line(number);
		if (text === undefined) return false;
		if (/^\s*import\b(?!\s*\()/u.test(text)) return number === at || !/\bfrom\b|;\s*$/u.test(text);
		if (number < at && /[;)}]|\bfrom\b/u.test(text)) return false;
	}
	return false;
}

// An error in the text itself, which no inspection finds.
export function syntaxError(marker: Pick<ProblemMarker, 'code' | 'source' | 'severity'>, inspection: boolean): boolean {
	const family = problemFamily(marker), code = Number(problemCode(marker));
	// Both compilers number their syntax errors apart.
	return marker.severity === 8 && !inspection && (family === 'java' ? (code & 0x40000000) !== 0 : family === 'script' ? code >= 1000 && code < 2000 : true);
}

export function createInspectionProblems(markers: ProblemMarkers, ctx: ProblemContext) {
	interface Raw { owner: string; resource: URI; data: ProblemMarker[]; options?: unknown }
	const raw = new Map<string, Raw>(), scopes = new Map<string, ReadonlySet<string> | undefined>(), levels = new Map<string, HighlightLevel>(), taken = new Set<string>();
	const changeOne = markers.changeOne.bind(markers), changeAll = markers.changeAll.bind(markers);
	let table: ProblemTable | undefined, asking = false;
	const keyOf = (owner: string, resource: URI) => `${owner}\n${resource.toString()}`;
	const known = (data: readonly ProblemMarker[]) => data.some(marker => problemFamily(marker) !== undefined);
	const kept = (resource: URI, data: readonly ProblemMarker[]) => data.length > 0 && levels.has(resource.toString()) || known(data);

	const idOf = (marker: ProblemMarker, resource: URI): string | undefined => {
		const family = problemFamily(marker), code = problemCode(marker);
		if (!table || !family) return undefined;
		const imported = family === 'script' ? table.problems[`import:${code}`] : undefined;
		return imported && inImport(number => ctx.line(resource, number), marker.startLineNumber) ? imported : table.problems[`${family}:${code}`];
	};
	const rowOf = (marker: ProblemMarker, resource: URI): ProblemRow | undefined => { const id = idOf(marker, resource); return id === undefined ? undefined : table!.rows[id]; };
	// The first scope in the order of the profile that the file is in, or everywhere else.
	const stateOf = (row: ProblemRow, resource: URI): ProblemState => {
		if (!row.scopes) return row;
		const address = resource.toString(), found = scopes.get(address);
		if (found === undefined) { if (!scopes.has(address)) { scopes.set(address, undefined); ask(); } return row; }
		return row.scopes.find(scope => found.has(scope.name)) ?? row;
	};
	const shown = (resource: URI, data: readonly ProblemMarker[]): ProblemMarker[] => levels.get(resource.toString()) === 'none' ? [] : data.flatMap(marker => {
		const row = rowOf(marker, resource);
		if (levels.get(resource.toString()) === 'syntax' && !syntaxError(marker, row !== undefined)) return [];
		if (!row) return [marker];
		if (problemFamily(marker) === 'java' && taken.has(resource.toString())) return [];
		const state = stateOf(row, resource);
		if (!state.on || state.shown === 'none') return [];
		// What was read from a saved copy of the schema is never more than a hint.
		const severity = /cached metadata/u.test(marker.source ?? '') ? Math.min(marker.severity, problemSeverity[state.shown]) : problemSeverity[state.shown];
		const tags = !state.look ? marker.tags : state.look === 'NOT_USED_ELEMENT_ATTRIBUTES' ? [1] : /^(?:DEPRECATED|MARKED_FOR_REMOVAL)_ATTRIBUTES$/u.test(state.look) ? [2] : undefined;
		return [{ ...marker, severity, tags }];
	});
	const show = ({ owner, resource, data, options }: Raw) => changeOne(owner, resource, shown(resource, data), options);

	// Files come in bursts, so they are asked for together.
	function ask(): void {
		if (asking) return;
		asking = true;
		void Promise.resolve().then(async () => {
			asking = false;
			const asked = table, wanted = [...scopes].filter(([, found]) => found === undefined).map(([address]) => address).slice(0, 500);
			let answer: Record<string, string[]> | undefined;
			try { answer = await ctx.scopes(wanted); } catch { /* Everywhere else applies. */ }
			if (asked !== table) return;
			const answered = new Set(wanted);
			for (const address of wanted) scopes.set(address, new Set(answer?.[address] ?? []));
			for (const item of [...raw.values()]) if (answered.has(item.resource.toString())) show(item);
			if ([...scopes.values()].includes(undefined)) ask();
		});
	}

	// Code OSS gives out a stand-in for the service, which keeps the functions that somebody used before. So each function goes to the
	// service, where its own calls find it, and to the stand-in, where everybody else does.
	const replace = <K extends 'changeOne' | 'changeAll'>(name: K, value: ProblemMarkers[K]) => { markers[name] = value; Object.defineProperty(markers, name, { value, configurable: true, writable: true }); };
	replace('changeOne', (owner, resource, data, options) => {
		const key = keyOf(owner, resource);
		if (!kept(resource, data)) { raw.delete(key); changeOne(owner, resource, data, options); return; }
		const item = { owner, resource, data, options };
		raw.set(key, item); show(item);
	});
	replace('changeAll', (owner, data) => {
		for (const [key, item] of raw) if (item.owner === owner) raw.delete(key);
		const own = new Map<string, Raw>();
		for (const { resource, marker } of data) {
			const key = keyOf(owner, resource), item = own.get(key) ?? { owner, resource, data: [] };
			item.data.push(marker); own.set(key, item);
		}
		for (const [key, item] of own) if (kept(item.resource, item.data)) raw.set(key, item);
		changeAll(owner, [...own.values()].flatMap(item => shown(item.resource, item.data).map(marker => ({ resource: item.resource, marker }))));
	});
	// What was there before the first profile arrived.
	for (const marker of markers.read()) {
		const key = keyOf(marker.owner, marker.resource), item = raw.get(key) ?? { owner: marker.owner, resource: marker.resource, data: [] };
		item.data.push(marker); raw.set(key, item);
	}
	for (const [key, item] of raw) if (!known(item.data)) raw.delete(key);

	return {
		use(next: ProblemTable): void {
			table = next; scopes.clear();
			for (const item of [...raw.values()]) show(item);
		},
		level: (resource: URI): HighlightLevel => levels.get(resource.toString()) ?? 'all',
		// The level of a file from an earlier session, before its problems arrive.
		keepLevel(address: string, level: HighlightLevel): void { levels.set(address, level); for (const item of [...raw.values()]) if (item.resource.toString() === address) show(item); },
		setLevel(resource: URI, level: HighlightLevel): void {
			const address = resource.toString();
			// The problems that no inspection has are only looked after while a level can hold them back.
			if (level !== 'all' && !levels.has(address)) {
				const held = new Set(raw.keys());
				for (const marker of markers.read({ resource })) {
					const key = keyOf(marker.owner, resource); if (held.has(key)) continue;
					const item = raw.get(key) ?? { owner: marker.owner, resource, data: [] }; item.data.push(marker); raw.set(key, item);
				}
			}
			if (level === 'all') levels.delete(address); else levels.set(address, level);
			for (const [key, item] of [...raw]) if (item.resource.toString() === address) { show(item); if (!kept(resource, item.data)) raw.delete(key); }
		},
		// Rocketbrain looks after the inspections of an open Java file itself (src/inspections/java-live.js): what the Java engine says about them would stand there twice.
		take(address: string, isTaken: boolean): void { if (taken.has(address) === isTaken) return; if (isTaken) taken.add(address); else taken.delete(address); for (const item of [...raw.values()]) if (item.resource.toString() === address) show(item); },
		// A problem with a look of its own has a word for that behind its inspection, which the profile and the page do not know.
		of: (marker: ProblemMarker, resource: URI): { id: string; name: string } | undefined => { const id = idOf(marker, resource)?.split(':')[0], row = rowOf(marker, resource); return id && row ? { id, name: row.name } : undefined; },
		// The inspection of a problem and its name in the list, for the menus that lead to the page.
		inspection: (marker: ProblemMarker, resource: URI) => rowOf(marker, resource)?.name,
	};
}

let inspectionProblems: ReturnType<typeof createInspectionProblems> | undefined;
export function inspectionProblemsOf(accessor: ServicesAccessor): ReturnType<typeof createInspectionProblems> {
	const models = accessor.get(IModelService), commands = accessor.get(ICommandService);
	return inspectionProblems ??= createInspectionProblems(accessor.get(IMarkerService) as unknown as ProblemMarkers, {
		line: (resource, line) => { const model = models.getModel(resource); return model && line <= model.getLineCount() ? model.getLineContent(line) : undefined; },
		scopes: addresses => commands.executeCommand<Record<string, string[]>>('rocketbrain.inspections.scopes', addresses),
	});
}
CommandsRegistry.registerCommand('rocketbrain.desktop.inspections.use', (accessor, table: ProblemTable) => {
	if (table && typeof table === 'object' && table.problems && table.rows) inspectionProblemsOf(accessor).use(table);
});
// The extension writes addresses as Code OSS does in its own process; both go through the same form.
CommandsRegistry.registerCommand('rocketbrain.desktop.inspections.live', (accessor, address: string, isTaken: boolean) => inspectionProblemsOf(accessor).take(URI.parse(address).toString(), isTaken === true));
CommandsRegistry.registerCommand('rocketbrain.desktop.inspections.of', (accessor, address: string, markers: (ProblemMarker | undefined)[]) => { const problems = inspectionProblemsOf(accessor), resource = URI.parse(address); return markers.map(marker => marker && problems.of(marker, resource)); });
// How Problems orders the problems of a file, and whether those of one inspection stand together (View Options; desktop/problem-rows.cjs). By name
// means by their text. What is alike stands by its place.
CommandsRegistry.registerCommand('rocketbrain.desktop.problems.rows', (accessor, look: { severity?: boolean; name?: boolean; grouped?: boolean }) => {
	const problems = inspectionProblemsOf(accessor), { severity, name, grouped } = look; problemRows.turn++;
	problemRows.compare = severity && !name ? undefined : (a, b) => (severity ? b.severity - a.severity : 0) || (name ? a.message.localeCompare(b.message) : 0);
	problemRows.groupOf = grouped ? marker => problems.of(marker as unknown as ProblemMarker, marker.resource)?.name : undefined;
});
// END ROCKETBRAIN INSPECTION PROBLEMS
