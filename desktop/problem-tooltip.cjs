'use strict';

const crypto = require('node:crypto');

// The tooltip of a problem in IntelliJ IDEA and DataGrip has the message, and below it the first fix with Alt+Shift+Enter and More actions…
// with Alt+Enter; without a fix there is nothing below. Code OSS adds the source and the number of the problem, View Problem, which opens its
// own box in the text, Quick Fix… and a line that says there is no fix. The pinned file is the only place that draws it.
const sourcePath = 'src/vs/editor/contrib/hover/browser/markerHoverParticipant.ts';
const sourceSha256 = '4234b2e6f87e63f485b59869b89071f18833d7a034a23e71c9198773be94dc49';
// The choice of the first fix, for this tooltip and for the popup under the mouse (rocketbrainDocumentation.ts).
const problemFix = `// The actions at the place of a problem can be those of another one that overlaps it. A fix of this one names it, or names no problem; one for
// it alone goes before one for several, which cannot be told apart. A problem that nothing fixes has only the options of its inspection.
export function problemFix(actions: CodeActionSet['validActions'], marker: IMarker): CodeActionSet['validActions'][number] | undefined {
	// A problem that takes a whole line begins at the first word there (markerDecorationsService.ts), its fix still names the line.
	const isIt = (item: IMarkerData) => item.message === marker.message && item.startLineNumber === marker.startLineNumber && item.endLineNumber === marker.endLineNumber && item.endColumn === marker.endColumn
		&& (item.startColumn === marker.startColumn || item.endColumn === Number.MAX_VALUE);
	// The two imports of Rocketbrain ask for more before they do anything, and the list of Alt+Enter leaves them out (rocketbrainIntentionPopup.ts).
	const listed = actions.filter(({ action }) => !/^Add Java (?:Type|Static Member) Import…$/u.test(action.title));
	const alone = listed.filter(({ action }) => action.diagnostics?.length && action.diagnostics.every(isIt)), own = alone.length ? alone : listed.filter(({ action }) => !action.diagnostics?.length || action.diagnostics.some(isIt));
	// A command with arguments stays with the extension: here it has a number, and its name in $ident.
	const isOptions = ({ action: { title, command } }: CodeActionSet['validActions'][number]) => /^Inspection '.*' options$/u.test(title) && ((command as { $ident?: string } | undefined)?.$ident ?? command?.id ?? '').split(' ')[0] === 'rocketbrain.java.inspections.live';
	const fixes = own.filter(item => !isOptions(item));
	return fixes.find(({ action }) => action.isPreferred) ?? fixes[0];
}
`;
const edits = [
  ['const $ = dom.$;\n', `const $ = dom.$;

// The fix in the tooltip that is open, for Alt+Shift+Enter (rocketbrainInspectionWidget.ts).
export const shownProblemFix: { run?: () => void } = {};
const showProblemSource: boolean = false;
${problemFix}`],
  ['\t\tif (source || code) {\n', '\t\tif (showProblemSource && (source || code)) {\n'],
  ['\t\tif (markerHover.marker.severity === MarkerSeverity.Error || markerHover.marker.severity === MarkerSeverity.Warning || markerHover.marker.severity === MarkerSeverity.Info) {\n',
    '\t\tif (showProblemSource) {\n'],
  ["\t\t\tconst quickfixPlaceholderElement = context.statusBar.append($('div'));\n",
    "\t\t\tconst quickfixPlaceholderElement = context.statusBar.append($('div'));\n\t\t\tquickfixPlaceholderElement.style.display = 'none';\n"],
  // Of several problems at one place, the worst first, the first that has a fix gives the rows below the messages, as in the popup under the mouse.
  ['\t\tconst disposables = this._renderMarkerStatusbar(context, markerHoverForStatusbar);\n',
    '\t\tconst disposables = this._renderMarkerStatusbar(context, markerHoverForStatusbar, hoverParts.map(({ marker }) => marker));\n'],
  ['\tprivate _renderMarkerStatusbar(context: IEditorHoverRenderContext, markerHover: MarkerHover): IDisposable {\n',
    '\tprivate _renderMarkerStatusbar(context: IEditorHoverRenderContext, markerHover: MarkerHover, markers: IMarker[]): IDisposable {\n'],
  ['\t\t\tconst codeActionsPromise = this.getCodeActions(markerHover.marker);\n', '\t\t\tconst codeActionsPromise = this.getCodeActions(markers);\n'],
  ['\t\t\tcodeActionsPromise.then(actions => {\n', '\t\t\tcodeActionsPromise.then(({ actions, firstFix }) => {\n'],
  [`				this.recentMarkerCodeActionsInfo = { marker: markerHover.marker, hasCodeActions: actions.validActions.length > 0 };

				if (!this.recentMarkerCodeActionsInfo.hasCodeActions) {
`, `				this.recentMarkerCodeActionsInfo = { marker: markerHover.marker, hasCodeActions: !!firstFix };

				if (!firstFix) {
`],
  ['\t\t\t\tcontext.statusBar.addAction({\n\t\t\t\t\tlabel: nls.localize(\'quick fixes\', "Quick Fix..."),\n', `\t\t\t\tconst runFirstFix = () => {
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
  [`	private getCodeActions(marker: IMarker): CancelablePromise<CodeActionSet> {
		return createCancelablePromise(cancellationToken => {
			return getCodeActions(
				this._languageFeaturesService.codeActionProvider,
				this._editor.getModel()!,
				new Range(marker.startLineNumber, marker.startColumn, marker.endLineNumber, marker.endColumn),
				markerCodeActionTrigger,
				Progress.None,
				cancellationToken);
		});
	}
`, `	// The actions of the first problem that has a fix, or of the last one. What comes when the tooltip is gone is let go by the promise.
	private getCodeActions(markers: IMarker[]): CancelablePromise<{ actions: CodeActionSet; firstFix: ReturnType<typeof problemFix>; dispose(): void }> {
		const model = this._editor.getModel()!;
		return createCancelablePromise(async cancellationToken => {
			for (let at = 0; ; at++) {
				const marker = markers[at], actions = await getCodeActions(
					this._languageFeaturesService.codeActionProvider,
					model,
					new Range(marker.startLineNumber, marker.startColumn, marker.endLineNumber, marker.endColumn),
					markerCodeActionTrigger,
					Progress.None,
					cancellationToken), firstFix = problemFix(actions.validActions, marker);
				if (firstFix || at === markers.length - 1 || cancellationToken.isCancellationRequested) {
					return { actions, firstFix, dispose: () => actions.dispose() };
				}
				actions.dispose();
			}
		});
	}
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

module.exports = { sourcePath, sourceSha256, problemFix, edits, patchText, patchSource };
