import { editorFontName, fontAvailable, fontChoices } from './rocketbrainSystemSettingsPages.js';

// BEGIN ROCKETBRAIN FORMAT SAMPLE
// Settings > Database > Data Editor and Viewer: beside each pattern of numbers, dates and times stands what it gives, as DataGrip 2026.3 shows it.
// The extension that draws the grids reads the patterns (src/db/grid-formats.js), so the page asks it and knows none of their rules.
export type FormatKind = 'number' | 'date' | 'time' | 'timeZone' | 'datetime' | 'datetimeZone';
interface FormatField { key: string; label: string; requires?: string; sample?: FormatKind }
interface FormatCommands { executeCommand<T>(id: string, ...args: unknown[]): Promise<T | undefined> }
type Staged = (key: string) => unknown;

const formatKeys = 'rocketbrain.database.dataEditor.';
const formatSeparators = ['decimalSeparator', 'groupingSeparatorEnabled', 'groupingSeparator'].map(name => formatKeys + name);

async function askFormat(commands: FormatCommands, staged: Staged, kind: FormatKind, pattern: unknown) {
	try {
		return await commands.executeCommand<{ text?: string; problem?: string }>('rocketbrain.results.formatSample', { kind, pattern: String(pattern ?? ''),
			decimal: staged(formatSeparators[0]), group: staged(formatSeparators[1]) === true ? staged(formatSeparators[2]) : '' });
	} catch { return undefined; }
}

/** Fills the text behind the field and keeps it right while the pattern or a separator changes. */
export function showFormatSample(field: FormatField, into: HTMLElement, commands: FormatCommands, staged: Staged,
	previews: Map<string, (value: string) => void>): void {
	const kind = field.sample!;
	let asked = 0;
	const show = async () => {
		const own = ++asked, answer = await askFormat(commands, staged, kind, staged(field.key));
		if (own !== asked) return;
		into.textContent = answer?.text ?? answer?.problem ?? '';
		into.dataset.problem = String(answer?.problem !== undefined);
	};
	into.setAttribute('role', 'status'); into.style.color = 'var(--vscode-descriptionForeground)'; into.style.marginLeft = '8px';
	for (const key of [field.key, ...kind === 'number' ? formatSeparators : []]) previews.set(key, () => { void show(); });
	void show();
}

/** Why the changes cannot be saved: a date pattern in use that cannot be read. A number pattern may be wrong, as in the original; the numbers stay plain then. */
export async function formatProblem(drafts: Iterable<{ field: FormatField }>, commands: FormatCommands, staged: Staged): Promise<string | undefined> {
	const fields = new Map([...drafts].flatMap(({ field }) => field.sample && field.sample !== 'number' ? [[field.key, field] as const] : []));
	for (const field of fields.values()) {
		if (field.requires && staged(field.requires) !== true) continue;
		const problem = (await askFormat(commands, staged, field.sample!, staged(field.key)))?.problem;
		if (problem) return `Cannot save ${field.label}. ${problem}`;
	}
	return undefined;
}

/** The fonts of a grid. The empty value is the font of the editor. */
export function gridFontChoices(document: Document, editorFont: unknown): { value: string; label: string; disabled?: boolean }[] {
	const own = editorFontName(editorFont);
	return fontChoices(own, family => fontAvailable(document, family)).map(name => ({ value: name === own ? '' : name, label: name }));
}
// END ROCKETBRAIN FORMAT SAMPLE
