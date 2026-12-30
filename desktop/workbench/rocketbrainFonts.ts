import { onDidRegisterWindow } from '../../base/browser/dom.js';
import { mainWindow } from '../../base/browser/window.js';
import { decodeBase64 } from '../../base/common/buffer.js';
import { FontMeasurements } from '../../editor/browser/config/fontMeasurements.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { ownFont } from './rocketbrainFontPage.js';

// BEGIN ROCKETBRAIN FONTS
// The originals bring their editor font along: JetBrains Mono at 13 with a line height of 1.2 (Editor > Font of
// orig-idea/settings-editor-font-0245.png). So does Rocketbrain (desktop/bundled-font.cjs). The faces are made from bytes that are here
// already, so they are there before the first editor measures its letters, and nothing is installed on the computer.
interface FontFile { weight: string; style: string; data: string }
const fontFiles: readonly FontFile[] = []; // ROCKETBRAIN FONT FILES
const faces = fontFiles.map(({ weight, style, data }) => ({ weight, style, data: decodeBase64(data).buffer.slice() }));

type FontWindow = Window & typeof globalThis;
const facesOf = (target: FontWindow) => target.document.fonts as unknown as Set<FontFace>;

// Every window has fonts of its own, also one that an editor was dragged into.
ownFont.addTo = (target: FontWindow) => {
	for (const { weight, style, data } of faces) facesOf(target).add(new target.FontFace(ownFont.family, data, { weight, style }));
	// The faces above stand before a whole family that is installed on the computer. Its other weights are still wanted then.
	const others = [['100', 'Thin'], ['200', 'ExtraLight'], ['300', 'Light'], ['500', 'Medium'], ['600', 'SemiBold'], ['800', 'ExtraBold']].flatMap(([weight, name]) =>
		[['normal', name], ['italic', `${name} Italic`]].map(([style, face]) => new target.FontFace(ownFont.family, `local('${ownFont.family} ${face}')`, { weight, style }).load()));
	void Promise.allSettled(others).then(found => {
		const installed = found.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
		for (const face of installed) facesOf(target).add(face);
		// An editor in one of these weights has measured the nearest face above.
		if (installed.length) FontMeasurements.clearAllFontInfos();
	});
};
ownFont.addTo(mainWindow);
onDidRegisterWindow(({ window }) => ownFont.addTo(window));

// Lines of this font at 13 are 18 pixels high by themselves; 1.2 times that makes the 22 pixels of the originals, which the setting takes
// as a factor of the font size (rocketbrainFontPage.ts). Their terminal has the same font and size, with lines of 18 pixels. Ours measures 17
// for the font and cuts what is behind the point.
Registry.as<{ registerDefaultConfigurations(defaults: { overrides: Record<string, unknown> }[]): void }>('base.contributions.configuration')
	.registerDefaultConfigurations([{ overrides: {
		'editor.fontFamily': `'${ownFont.family}', monospace`, 'editor.fontSize': 13, 'editor.lineHeight': 1.6923,
		'terminal.integrated.fontSize': 13, 'terminal.integrated.lineHeight': 1.06, 'debug.console.fontSize': 13,
	} }]);
// END ROCKETBRAIN FONTS
