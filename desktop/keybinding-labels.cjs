'use strict';

const crypto = require('node:crypto');

// Shortcuts in menus, tooltips and lists are written the way IntelliJ IDEA and DataGrip 2026.3 write them on Windows
// and Linux, as seen in their menus: Ctrl+Alt+Shift order, chord strokes joined with a comma, and these key names.
// Other keys keep the Code OSS label, which already matches (Enter, Tab, Home, F2, '/', '[', '.', '`' and so on).
const sourcePath = 'src/vs/base/common/keybindingLabels.ts';
const sourceSha256 = '47ca50a2fa0d1c11c0d09bffb7818092991ce2e6ea014f93b171a04b43a128db';
const keyNames = {
  Del: 'Delete', UpArrow: 'Up', DownArrow: 'Down', LeftArrow: 'Left', RightArrow: 'Right', PageUp: 'Page Up', PageDown: 'Page Down',
  ContextMenu: 'Context Menu', "'": 'Quote', NumPad_Add: 'NumPad +', NumPad_Subtract: 'NumPad -', NumPad_Multiply: 'NumPad *',
  NumPad_Divide: 'NumPad /', NumPad_Decimal: 'NumPad .',
};
const anchor = '/**\n * A label provider that prints modifiers in a suitable format for ARIA.\n */';

const quote = text => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

function patchKeybindingLabels(source) {
  const text = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(text).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  const at = text.indexOf(anchor);
  if (at < 0 || text.indexOf(anchor, at + anchor.length) >= 0) throw new Error('Pinned key label anchor is missing or repeated.');
  const names = Object.entries(keyNames).map(([key, name]) => `${quote(key)}: ${quote(name)}`).join(', ');
  const patch = `// BEGIN ROCKETBRAIN KEY LABELS
const rocketbrainKeyNames: Record<string, string> = { ${names} };
const rocketbrainUILabel = UILabelProvider.toLabel.bind(UILabelProvider);
UILabelProvider.toLabel = <T extends Modifiers>(OS: OperatingSystem, chords: readonly T[], keyLabelProvider: KeyLabelProvider<T>): string | null => {
	if (OS === OperatingSystem.Macintosh || chords.length === 0) {
		return rocketbrainUILabel(OS, chords, keyLabelProvider);
	}
	const labels = UILabelProvider.modifierLabels[OS];
	const result: string[] = [];
	let keys = false;
	for (const chord of chords) {
		const key = keyLabelProvider(chord);
		if (key === null) {
			return null;
		}
		keys ||= key !== '';
		result.push([chord.ctrlKey && labels.ctrlKey, chord.altKey && labels.altKey, chord.shiftKey && labels.shiftKey,
			chord.metaKey && labels.metaKey, rocketbrainKeyNames[key] ?? key].filter(part => !!part).join(labels.separator));
	}
	// A double press of a modifier reads Shift Shift; other chords read Ctrl+K, Ctrl+C.
	return result.join(keys ? ', ' : ' ');
};
// END ROCKETBRAIN KEY LABELS

`;
  return text.slice(0, at) + patch + text.slice(at);
}

module.exports = { sourcePath, sourceSha256, keyNames, patchKeybindingLabels };
