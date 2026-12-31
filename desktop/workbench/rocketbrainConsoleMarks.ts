import { IModelService } from '../../editor/common/services/model.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';

// BEGIN ROCKETBRAIN CONSOLE MARKS
// The check mark or the error mark of a statement that ran, and the warning of one that a read-only data source was not sent, to the right of the number of its line as in DataGrip 2026.3. An extension can
// draw beside the text only to the left of the numbers, so src/db/console-run-marks.js says here which lines have one.
export interface ConsoleMarks { readonly resource?: unknown; readonly done?: unknown; readonly failed?: unknown; readonly held?: unknown }
const consoleMarkLines = (lines: unknown, count: number): number[] => [...new Set(Array.isArray(lines) ? lines : [])].filter((line): line is number => Number.isInteger(line) && line >= 0 && line < count);
/** What a text of this many lines is drawn with. Lines count from 0. */
export const consoleMarkDecorations = ({ done, failed, held }: ConsoleMarks, count: number) => [['done', done], ['failed', failed], ['held', held]].flatMap(([kind, lines]) => consoleMarkLines(lines, count).map(line => ({
	range: { startLineNumber: line + 1, startColumn: 1, endLineNumber: line + 1, endColumn: 1 },
	options: { description: 'rocketbrain-console-mark', stickiness: 1 /* never grows at its edges */, linesDecorationsClassName: `rb-console-mark rb-console-mark-${kind}` } })));
const consoleMarksDrawn = new WeakMap<object, string[]>();
CommandsRegistry.registerCommand('rocketbrain.desktop.consoleMarks', (accessor: ServicesAccessor, request?: ConsoleMarks): boolean => {
	// The marks belong to the text, so every editor of it shows them; a text that is closed takes them away with it.
	const model = accessor.get(IModelService).getModels().find(item => item.uri.toString() === request?.resource); if (!model || !request) return false;
	consoleMarksDrawn.set(model, model.deltaDecorations(consoleMarksDrawn.get(model) ?? [], consoleMarkDecorations(request, model.getLineCount())));
	return true;
});
// END ROCKETBRAIN CONSOLE MARKS
