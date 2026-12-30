'use strict';

// The page that Code OSS puts around every web view.

const crypto = require('node:crypto');
const { family, files, fontFiles } = require('./bundled-font.cjs');

// The frame of a web view hands every key on to the window. For Ctrl+A and its like the window answers with a command that the frame then
// carries out on the page. In a text field that answer is too late: the browser has selected the text already, and what has been typed
// since is selected a second time, or undone, and the next letter takes its place. The window need only be busy for a moment. So a text
// field does its own editing keys, at once, and the window does not hear of them.
const sourcePath = 'src/vs/workbench/contrib/webview/browser/pre/index.html';
const sourceSha256 = '0aa945c4f62d0099d1c38ffb30a201422eae53ca9f1e922d09c2b05ca73b437c';

/** Whether the browser itself does what this key asks for in the text field that has it. */
function rocketbrainFieldKey(event) {
  const field = event.composedPath()[0], name = field?.localName;
  const text = name === 'textarea' || field?.isContentEditable ||
    name === 'input' && !['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'].includes(field.type);
  if (!text || event.altKey || event.metaKey) return false;
  // Ctrl with Insert, A, C, V, X, Y, Z; Ctrl+Shift+Z; Shift with Insert, Delete.
  if (event.ctrlKey) return (event.shiftKey ? [90] : [45, 65, 67, 86, 88, 89, 90]).includes(event.keyCode);
  return event.shiftKey && [45, 46].includes(event.keyCode);
}

// A popup of the window that ends gives the focus back to the frame that had it. This page around the web view has it then, and the web view
// hears no key: neither the arrows of a grid nor the Escape that closes a popup of its own. So the focus goes on to the web view, unless
// something else in the window has taken it by then.
const passFocus = `		// The focus that comes to this page belongs to the web view in it.
		window.addEventListener('focus', () => setTimeout(() => {
			const view = getActiveFrame();
			if (view?.contentWindow && document.hasFocus() && document.activeElement !== view) {
				view.contentWindow.focus();
			}
		}, 50));`;

// The editor font that the app brings along (bundled-font.cjs) isn't installed on the computer, and a web view may neither fetch a file nor see
// the fonts of the window. So this page has the two upright faces, and each document that it makes gets them before its own text is written.
const withFonts = `		/** @type {{ weight: string, style: string, data: string | Uint8Array }[]} */
		const rocketbrainFonts = ${JSON.stringify(fontFiles(files.filter(file => file.style === 'normal')))};
		function rocketbrainAddFonts(contentDocument) {
			const { FontFace } = contentDocument.defaultView;
			for (const font of rocketbrainFonts) {
				if (typeof font.data === 'string') {
					font.data = Uint8Array.from(atob(font.data), letter => letter.charCodeAt(0));
				}
				contentDocument.fonts.add(new FontFace('${family}', font.data, { weight: font.weight, style: font.style }));
			}
		}`;

const indented = text => text.split('\n').map(line => line.replace(/^( {2})*/u, spaces => '\t'.repeat(2 + spaces.length / 2))).join('\n');
// The scroll bars of a web view are thin and dim without arrows, as those of our windows (rocketbrainWorkbench.css). Chromium draws arrows
// with the standard scrollbar-color and passes over ::-webkit-scrollbar.
const scrollBars = [
  // Without that colour a page that sets scrollbar-width gets the light bar of the system in a dark theme. Ours does not, but one of another
  // extension may: such a page keeps the rule, and with it the bars of Code OSS.
  ['\t\t\thtml {\n\t\t\t\tscrollbar-color: var(--vscode-scrollbarSlider-background) var(--vscode-editor-background);\n\t\t\t}\n\n',
    "\t\t\t${/^(?:rocketbrain-local|vscode)\\./.test(searchParams.get('extensionId') || 'vscode.') ? '' : 'html { scrollbar-color: var(--vscode-scrollbarSlider-background) var(--vscode-editor-background); }'}\n\n"],
  ['\t\t\t::-webkit-scrollbar {\n\t\t\t\twidth: 10px;\n\t\t\t\theight: 10px;\n\t\t\t}\n',
    '\t\t\t::-webkit-scrollbar {\n\t\t\t\twidth: 8px;\n\t\t\t\theight: 8px;\n\t\t\t\tbackground: transparent;\n\t\t\t}\n\n\t\t\t::-webkit-scrollbar-button {\n\t\t\t\tdisplay: none;\n\t\t\t}\n'],
  ['\t\t\t::-webkit-scrollbar-corner {\n\t\t\t\tbackground-color: var(--vscode-editor-background);\n', '\t\t\t::-webkit-scrollbar-corner {\n\t\t\t\tbackground: transparent;\n'],
  ['\t\t\t::-webkit-scrollbar-thumb {\n', '\t\t\t::-webkit-scrollbar-thumb {\n\t\t\t\tborder: 1px solid transparent;\n\t\t\t\tborder-radius: 4px;\n\t\t\t\tbackground-clip: padding-box;\n'],
];

const edits = [
  ...scrollBars,
  ['\t\tconst handleInnerKeydown = (e) => {\n',
    '\t\tconst handleInnerKeydown = (e) => {\n\t\t\tif (rocketbrainFieldKey(e)) {\n\t\t\t\treturn;\n\t\t\t}\n\n'],
  ['\t\t\t\t\t\tcontentDocument.open();\n', '\t\t\t\t\t\tcontentDocument.open();\n\t\t\t\t\t\trocketbrainAddFonts(contentDocument);\n'],
  ["\t\t/**\n\t\t * @param {'did-keydown' | 'did-keyup'} channel\n",
    `${indented(rocketbrainFieldKey.toString())}\n\n${passFocus}\n\n${withFonts}\n\n\t\t/**\n\t\t * @param {'did-keydown' | 'did-keyup'} channel\n`],
];

function replaceOnce(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + 1) >= 0) throw new Error('A pinned anchor of the web view frame is missing or repeated.');
  return source.slice(0, first) + after + source.slice(first + before.length);
}

/** The page allows the one script that it carries by the hash of its text. */
function scriptHash(source) {
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gu)];
  if (scripts.length !== 1) throw new Error('The web view frame does not carry one script.');
  return `'sha256-${crypto.createHash('sha256').update(scripts[0][1]).digest('base64')}'`;
}

function patchText(source) {
  const patched = edits.reduce((text, [before, after]) => replaceOnce(text, before, after), source);
  return replaceOnce(patched, scriptHash(source), scriptHash(patched));
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, scrollBars, rocketbrainFieldKey, scriptHash, patchText, patchSource };
