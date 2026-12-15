'use strict';

const crypto = require('node:crypto');

// The tooltip of a problem in IntelliJ IDEA and DataGrip has the message, and below it the first fix with Alt+Shift+Enter and More actions…
// with Alt+Enter; without a fix there is nothing below. Code OSS adds the source and the number of the problem, View Problem, which opens its
// own box in the text, Quick Fix… and a line that says there is no fix. The pinned file is the only place that draws it.
const sourcePath = 'src/vs/editor/contrib/hover/browser/markerHoverParticipant.ts';
const sourceSha256 = '4234b2e6f87e63f485b59869b89071f18833d7a034a23e71c9198773be94dc49';
const edits = [
  ['const $ = dom.$;\n', `const $ = dom.$;

// The fix in the tooltip that is open, for Alt+Shift+Enter (rocketbrainInspectionWidget.ts).
export const shownProblemFix: { run?: () => void } = {};
const showProblemSource: boolean = false;
`],
  ['\t\tif (source || code) {\n', '\t\tif (showProblemSource && (source || code)) {\n'],
  ['\t\tif (markerHover.marker.severity === MarkerSeverity.Error || markerHover.marker.severity === MarkerSeverity.Warning || markerHover.marker.severity === MarkerSeverity.Info) {\n',
    '\t\tif (showProblemSource) {\n'],
  ["\t\t\tconst quickfixPlaceholderElement = context.statusBar.append($('div'));\n",
    "\t\t\tconst quickfixPlaceholderElement = context.statusBar.append($('div'));\n\t\t\tquickfixPlaceholderElement.style.display = 'none';\n"],
  ['\t\t\t\tcontext.statusBar.addAction({\n\t\t\t\t\tlabel: nls.localize(\'quick fixes\', "Quick Fix..."),\n', `\t\t\t\tconst firstFix = actions.validActions.find(item => item.action.isPreferred) ?? actions.validActions[0];
				const runFirstFix = () => {
					// The actions are still needed when the tooltip is gone.
					showing = true;
					context.hide();
					void CodeActionController.get(this._editor)?.applyCodeAction(firstFix, false, false, ApplyCodeActionReason.FromProblemsHover).finally(() => actions.dispose());
					this._editor.focus();
				};
				context.statusBar.addAction({ label: firstFix.action.title, commandId: 'rocketbrain.desktop.applyShownFix', run: runFirstFix });
				shownProblemFix.run = runFirstFix;
				disposables.add(toDisposable(() => { if (shownProblemFix.run === runFirstFix) { shownProblemFix.run = undefined; } }));
				context.statusBar.addAction({
					label: nls.localize('more actions', "More actions…"),
`],
];

function patchText(source) {
  for (const [before, after] of edits) {
    const first = source.indexOf(before);
    if (first < 0 || source.indexOf(before, first + before.length) >= 0) throw new Error(`Pinned problem tooltip anchor is missing or repeated: ${before.trim().slice(0, 60)}`);
    source = source.slice(0, first) + after + source.slice(first + before.length);
  }
  return source;
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, edits, patchText, patchSource };
