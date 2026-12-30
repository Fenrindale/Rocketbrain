import type { Position } from '../../editor/common/core/position.js';
import type { ISingleEditOperation } from '../../editor/common/core/editOperation.js';
import type { ITextModel } from '../../editor/common/model.js';
import { ICommandService } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { ITextFileService } from '../services/textfile/common/textfiles.js';
import type { ITextFileEditorModel } from '../services/textfile/common/textfiles.js';

// BEGIN ROCKETBRAIN TRAILING SPACES
// Settings > Editor > General > On Save, "Remove trailing spaces on": IntelliJ IDEA 2026.3 takes the spaces off the lines that were
// changed since the file was last saved, and leaves the line where the caret stands in or behind them. Such a line loses them with the
// next save, also when nothing was typed in between. Code OSS removes them on every line; desktop/trailing-spaces.cjs asks here first.

export const trailingSpacesLinesKey = 'rocketbrain.editor.trailingSpacesLines';
export const trailingSpacesCaretKey = 'rocketbrain.editor.keepTrailingSpacesOnCaretLine';
/** The commands that save on demand. The saves of the editor itself pass over a file without changes. */
const trailingSpacesSaves = new Set(['workbench.action.files.save', 'workbench.action.files.saveFiles', 'workbench.action.files.saveAll']);

/** Lines from the first to the last one, both counted. */
export type TrailingSpacesLines = readonly (readonly [number, number])[];
interface TrailingSpacesChange { readonly range: { readonly startLineNumber: number; readonly endLineNumber: number }; readonly text: string }

/** The changed lines after an edit: those it touched, and the earlier ones at their new places. */
export function trailingSpacesAfter(lines: TrailingSpacesLines, changes: readonly TrailingSpacesChange[]): [number, number][] {
	const made: [number, number][] = [];
	const add = (from: number, to: number) => {
		const last = made.at(-1);
		if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else made.push([from, to]);
	};
	const edits = changes.map(change => ({ from: change.range.startLineNumber, to: change.range.endLineNumber, breaks: change.text.split(/\r\n|\r|\n/).length - 1 }))
		.sort((a, b) => a.from - b.from || a.to - b.to);
	let at = 0, moved = 0, rest = lines[0] && [...lines[0]] as [number, number];
	const next = () => { at++; rest = lines[at] && [...lines[at]] as [number, number]; };
	for (const edit of edits) {
		while (rest && rest[0] < edit.from) {
			if (rest[1] < edit.from) { add(rest[0] + moved, rest[1] + moved); next(); }
			else { add(rest[0] + moved, edit.from - 1 + moved); rest = [edit.from, rest[1]]; }
		}
		while (rest && rest[0] <= edit.to) if (rest[1] <= edit.to) next(); else rest = [edit.to + 1, rest[1]];
		add(edit.from + moved, edit.from + moved + edit.breaks);
		moved += edit.breaks - (edit.to - edit.from);
	}
	while (rest) { add(rest[0] + moved, rest[1] + moved); next(); }
	return made;
}

const trailingSpacesHas = (lines: TrailingSpacesLines, line: number) => {
	let low = 0, high = lines.length - 1;
	while (low <= high) { const middle = (low + high) >> 1; if (lines[middle][1] < line) low = middle + 1; else if (lines[middle][0] > line) high = middle - 1; else return true; }
	return false;
};

/** What the tracker needs of the workbench. */
export interface TrailingSpacesHost {
	readonly files: Pick<ITextFileService['files'], 'models' | 'onDidResolve' | 'onDidSave' | 'onDidRevert'>;
	/** Whether spaces are removed from a file at all. */
	removes(model: ITextFileEditorModel): boolean;
	/** True for the changed lines, false for every line. */
	changedOnly(): boolean;
	/** Whether the line of the caret keeps its spaces. */
	keepsCaret(): boolean;
	onSaveCommand(listener: () => void): unknown;
	/** Removes the spaces of a file that has none to save but lines that kept theirs. */
	remove(model: ITextFileEditorModel): void;
}

export function createTrailingSpaces(host: TrailingSpacesHost) {
	const changed = new WeakMap<ITextModel, TrailingSpacesLines>();
	const watch = (model: ITextFileEditorModel) => {
		const text = model.textEditorModel;
		if (!text || changed.has(text)) return;
		changed.set(text, []);
		text.onDidChangeContent(event => { changed.set(text, trailingSpacesAfter(changed.get(text) ?? [], event.changes)); });
	};
	/** The changed lines that still end with spaces. */
	const left = (text: ITextModel): TrailingSpacesLines => {
		const kept: [number, number][] = [];
		for (const [from, to] of changed.get(text) ?? []) for (let line = from; line <= Math.min(to, text.getLineCount()); line++) if (/[ \t]$/u.test(text.getLineContent(line))) kept.push([line, line]);
		return kept;
	};
	for (const model of host.files.models) watch(model);
	// The text comes from the disk: nothing of it was changed here.
	host.files.onDidResolve(({ model }) => { const text = model.textEditorModel; if (!text) return; if (changed.has(text)) changed.set(text, []); else watch(model); });
	host.files.onDidRevert(model => { if (model.textEditorModel) changed.set(model.textEditorModel, []); });
	// What was typed while the file was written waits for the next save.
	host.files.onDidSave(({ model }) => { const text = model.textEditorModel; if (text && !model.isDirty()) changed.set(text, host.removes(model) ? left(text) : []); });
	host.onSaveCommand(() => {
		for (const model of host.files.models) if (model.textEditorModel && !model.isDirty() && !model.isReadonly() && host.removes(model) && left(model.textEditorModel).length) host.remove(model);
	});
	return {
		/** The edits among those that would clear every line. A save by itself never moves the caret. */
		chosen(text: ITextModel, edits: readonly ISingleEditOperation[], carets: readonly Position[], itself = false): ISingleEditOperation[] {
			const lines = host.changedOnly() ? changed.get(text) ?? [] : undefined, held = new Map<number, number>();
			if (itself || host.keepsCaret()) for (const caret of carets) held.set(caret.lineNumber, Math.max(held.get(caret.lineNumber) ?? 0, caret.column));
			return edits.filter(({ range }) => (!lines || trailingSpacesHas(lines, range.startLineNumber)) && (held.get(range.startLineNumber) ?? 0) <= range.startColumn);
		},
		/** The changed lines, for the tests. */
		lines: (text: ITextModel): TrailingSpacesLines => changed.get(text) ?? [],
	};
}

export type TrailingSpaces = ReturnType<typeof createTrailingSpaces>;
let trailingSpaces: TrailingSpaces | undefined;
/** The tracker of this window; it begins with the part of the workbench that clears the spaces. */
export function trailingSpacesOf(accessor: ServicesAccessor, remove: (model: ITextFileEditorModel) => void): TrailingSpaces {
	if (trailingSpaces) return trailingSpaces;
	Registry.as<{ registerConfiguration(node: { id: string; properties: Record<string, { type: string; default: unknown; scope: number; enum?: string[]; description: string }> }): unknown }>('base.contributions.configuration').registerConfiguration({ id: 'rocketbrainTrailingSpaces', properties: {
		[trailingSpacesLinesKey]: { type: 'string', default: 'changed', enum: ['changed', 'all'], scope: 1 /* the application, as the other rows of On Save */, description: 'The lines that lose their trailing spaces when a file is saved with "files.trimTrailingWhitespace": those changed since the last save, or all of them.' },
		[trailingSpacesCaretKey]: { type: 'boolean', default: true, scope: 1, description: 'Leaves the trailing spaces of the line where the caret stands in or behind them.' },
	} });
	const configuration = accessor.get(IConfigurationService), files = accessor.get(ITextFileService).files, commands = accessor.get(ICommandService);
	return trailingSpaces = createTrailingSpaces({
		files, remove,
		removes: model => configuration.getValue('files.trimTrailingWhitespace', { overrideIdentifier: model.textEditorModel?.getLanguageId(), resource: model.resource }) === true,
		changedOnly: () => configuration.getValue(trailingSpacesLinesKey) !== 'all',
		keepsCaret: () => configuration.getValue(trailingSpacesCaretKey) !== false,
		onSaveCommand: listener => commands.onWillExecuteCommand(event => { if (trailingSpacesSaves.has(event.commandId)) listener(); }),
	});
}
// END ROCKETBRAIN TRAILING SPACES
